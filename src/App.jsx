import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import LedgerDataModal from './LedgerDataModal.jsx';
import EmailSignInModal from './EmailSignInModal.jsx';
import { supabase } from './supabaseClient.js';
import {
  canApplyExpenseChanges,
  mergeLedgerSnapshots,
  sameExpenseCollection,
} from './ledgerSync.js';
import {
  Wallet,
  Users,
  UserPlus,
  Plus,
  Trash2,
  ArrowRight,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  AlertTriangle,
  Search,
  X,
  Menu,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Home,
  Plane,
  Coffee,
  Receipt,
  CreditCard,
  Smartphone,
  Building2,
  Banknote,
  Globe,
  Eye,
  Layers,
  Info,
  ShieldCheck,
  UserCheck,
  UserMinus,
  ChevronRight,
  FolderPlus,
  Pencil,
} from 'lucide-react';

/* ============================================================================
   Constants & Configuration
   ============================================================================ */

const STORAGE_KEY_PERSPECTIVE = 'splitease_perspective_v1';
const STORAGE_KEY_NETLIFY_MIGRATED = 'splitease_netlify_migrated_v1';

const CURRENCIES = {
  INR: { code: 'INR', symbol: '₹', label: 'INR ₹', locale: 'en-IN' },
  USD: { code: 'USD', symbol: '$', label: 'USD $', locale: 'en-US' },
  EUR: { code: 'EUR', symbol: '€', label: 'EUR €', locale: 'de-DE' },
  GBP: { code: 'GBP', symbol: '£', label: 'GBP £', locale: 'en-GB' },
};

const CATEGORIES = [
  { id: 'Rent & Housing', label: 'Rent & Housing', color: 'bg-indigo-100 text-indigo-700 border-indigo-200' },
  { id: 'Internet & Wi-Fi', label: 'Internet & Wi-Fi', color: 'bg-cyan-100 text-cyan-700 border-cyan-200' },
  { id: 'Utilities & Bills', label: 'Utilities & Bills', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  { id: 'Groceries', label: 'Groceries', color: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  { id: 'Dining & Drinks', label: 'Dining & Drinks', color: 'bg-rose-100 text-rose-700 border-rose-200' },
  { id: 'Travel & Stay', label: 'Travel & Stay', color: 'bg-sky-100 text-sky-700 border-sky-200' },
  { id: 'General', label: 'General', color: 'bg-slate-100 text-slate-700 border-slate-200' },
];

const GROUP_TYPES = [
  { id: 'Apartment', label: 'Apartment', icon: Home, badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { id: 'Trip', label: 'Trip', icon: Plane, badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  { id: 'Outing', label: 'Outing', icon: Coffee, badge: 'bg-amber-50 text-amber-700 border-amber-200' },
];

const PAYMENT_METHODS = [
  { id: 'UPI / GPay / PhonePe', label: 'UPI / GPay / PhonePe', icon: Smartphone },
  { id: 'Bank Transfer / IMPS', label: 'Bank Transfer / IMPS', icon: Building2 },
  { id: 'Cash', label: 'Cash', icon: Banknote },
  { id: 'Venmo / PayPal', label: 'Venmo / PayPal', icon: CreditCard },
];

const AVATAR_COLORS = [
  'bg-emerald-600 text-white',
  'bg-indigo-600 text-white',
  'bg-amber-500 text-white',
  'bg-rose-600 text-white',
  'bg-cyan-600 text-white',
  'bg-violet-600 text-white',
  'bg-teal-600 text-white',
  'bg-orange-600 text-white',
];

function decodeBase64Url(b64) {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function safeLocalGet(key, fallback = null) {
  try {
    const val = window.localStorage.getItem(key);
    return val !== null ? val : fallback;
  } catch {
    return fallback;
  }
}

function safeLocalSet(key, val) {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

function generateId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/* ============================================================================
   Money & Split Calculation Helpers
   ============================================================================ */

function toCents(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

function formatMoney(cents, currencyCode = 'INR', { showPlus = false, abs = false } = {}) {
  const cfg = CURRENCIES[currencyCode] || CURRENCIES.INR;
  const safeCents = Math.round(Number(cents) || 0);
  const value = (abs ? Math.abs(safeCents) : safeCents) / 100;
  const sign = !abs && safeCents < 0 ? '-' : showPlus && safeCents > 0 ? '+' : '';
  const formatted = Math.abs(value).toLocaleString(cfg.locale, {
    minimumFractionDigits: Math.abs(safeCents) % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${sign}${cfg.symbol}${formatted}`;
}

function formatMoneyExact(cents, currencyCode = 'INR') {
  const cfg = CURRENCIES[currencyCode] || CURRENCIES.INR;
  const safeCents = Math.round(Number(cents) || 0);
  const sign = safeCents < 0 ? '-' : '';
  const formatted = (Math.abs(safeCents) / 100).toLocaleString(cfg.locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${sign}${cfg.symbol}${formatted}`;
}

function splitEquallyCents(totalCents, memberIds) {
  if (!memberIds.length || totalCents <= 0) return {};
  const n = memberIds.length;
  const base = Math.floor(totalCents / n);
  const rem = totalCents - base * n;
  const shares = {};
  memberIds.forEach((id, idx) => {
    shares[id] = base + (idx < rem ? 1 : 0);
  });
  return shares;
}

function allocateByWeights(totalCents, entries) {
  const positive = entries.filter((e) => e.weight > 0);
  const totalWeight = positive.reduce((s, e) => s + e.weight, 0);
  if (totalWeight <= 0 || totalCents <= 0) return {};

  const raw = positive.map((e, idx) => {
    const exact = (totalCents * e.weight) / totalWeight;
    const floor = Math.floor(exact);
    return { memberId: e.memberId, floor, rem: exact - floor, idx };
  });

  const remaining = totalCents - raw.reduce((s, r) => s + r.floor, 0);
  const sorted = [...raw].sort((a, b) => (b.rem - a.rem) || (a.idx - b.idx));

  const shares = {};
  raw.forEach((r) => {
    shares[r.memberId] = r.floor;
  });
  for (let i = 0; i < remaining; i += 1) {
    shares[sorted[i].memberId] += 1;
  }
  return shares;
}

/* ============================================================================
   Debt Simplification & Balance Engine
   ============================================================================ */

function computeLedgerAnalytics(memberIds, expenses, settlements, simplifyDebts) {
  const stats = {};
  const ensureMember = (id) => {
    if (!id) return;
    if (!stats[id]) {
      stats[id] = {
        memberId: id,
        paidCents: 0,
        shareCents: 0,
        settlementsPaidCents: 0,
        settlementsReceivedCents: 0,
        netCents: 0,
      };
    }
  };

  memberIds.forEach(ensureMember);

  let totalSpendCents = 0;
  const pairDebt = {};
  const addPairDebt = (fromId, toId, cents) => {
    if (!fromId || !toId || fromId === toId || cents === 0) return;
    ensureMember(fromId);
    ensureMember(toId);
    if (!pairDebt[fromId]) pairDebt[fromId] = {};
    pairDebt[fromId][toId] = (pairDebt[fromId][toId] || 0) + cents;
  };

  expenses.forEach((exp) => {
    const amt = Math.round(Number(exp.amountCents) || 0);
    if (amt <= 0) return;
    totalSpendCents += amt;
    ensureMember(exp.paidBy);
    stats[exp.paidBy].paidCents += amt;

    Object.entries(exp.shares || {}).forEach(([mId, sCents]) => {
      const share = Math.round(Number(sCents) || 0);
      if (share <= 0) return;
      ensureMember(mId);
      stats[mId].shareCents += share;
      if (mId !== exp.paidBy) {
        addPairDebt(mId, exp.paidBy, share);
      }
    });
  });

  settlements.forEach((stl) => {
    const amt = Math.round(Number(stl.amountCents) || 0);
    if (amt <= 0) return;
    ensureMember(stl.fromId);
    ensureMember(stl.toId);
    stats[stl.fromId].settlementsPaidCents += amt;
    stats[stl.toId].settlementsReceivedCents += amt;
    addPairDebt(stl.toId, stl.fromId, amt);
  });

  Object.values(stats).forEach((st) => {
    st.netCents =
      st.paidCents -
      st.shareCents +
      st.settlementsPaidCents -
      st.settlementsReceivedCents;
  });

  // 1. Greedy Debt Simplification
  const debtors = [];
  const creditors = [];
  Object.values(stats).forEach((st) => {
    if (st.netCents < 0) {
      debtors.push({ id: st.memberId, amount: -st.netCents });
    } else if (st.netCents > 0) {
      creditors.push({ id: st.memberId, amount: st.netCents });
    }
  });

  const simplifiedTransfers = [];
  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
    creditors.sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));

    const debtor = debtors[0];
    const creditor = creditors[0];
    const transferAmt = Math.min(debtor.amount, creditor.amount);

    if (transferAmt > 0) {
      simplifiedTransfers.push({
        from: debtor.id,
        to: creditor.id,
        amountCents: transferAmt,
      });
    }

    debtor.amount -= transferAmt;
    creditor.amount -= transferAmt;
    if (debtor.amount <= 0) debtors.shift();
    if (creditor.amount <= 0) creditors.shift();
  }

  // 2. Unsimplified Pairwise IOUs (only bilateral netting)
  const allIds = Object.keys(stats).sort();
  const unsimplifiedTransfers = [];
  for (let i = 0; i < allIds.length; i += 1) {
    for (let j = i + 1; j < allIds.length; j += 1) {
      const a = allIds[i];
      const b = allIds[j];
      const aOwesB = pairDebt[a]?.[b] || 0;
      const bOwesA = pairDebt[b]?.[a] || 0;
      const net = aOwesB - bOwesA;
      if (net > 0) {
        unsimplifiedTransfers.push({ from: a, to: b, amountCents: net });
      } else if (net < 0) {
        unsimplifiedTransfers.push({ from: b, to: a, amountCents: -net });
      }
    }
  }
  unsimplifiedTransfers.sort((a, b) => b.amountCents - a.amountCents);

  const activeTransfers = simplifyDebts ? simplifiedTransfers : unsimplifiedTransfers;
  const savedCount = Math.max(0, unsimplifiedTransfers.length - simplifiedTransfers.length);

  return {
    stats,
    totalSpendCents,
    simplifiedTransfers,
    unsimplifiedTransfers,
    activeTransfers,
    savedCount,
  };
}

/* ============================================================================
   Initial Ledger State
   ============================================================================ */

function createInitialLedger() {
  return {
    version: 1,
    currency: 'INR',
    simplifyDebts: true,
    members: [
      { id: 'm_you', name: 'Aarav (You)', colorIdx: 0 },
      { id: 'm_priya', name: 'Priya', colorIdx: 1 },
      { id: 'm_rohan', name: 'Rohan', colorIdx: 2 },
      { id: 'm_meera', name: 'Meera', colorIdx: 3 },
    ],
    groups: [
      {
        id: 'g_apt',
        name: 'Indiranagar Flat 4B',
        type: 'Apartment',
        memberIds: ['m_you', 'm_priya', 'm_rohan'],
      },
      {
        id: 'g_goa',
        name: 'Goa Weekend Trip',
        type: 'Trip',
        memberIds: ['m_you', 'm_priya', 'm_rohan', 'm_meera'],
      },
    ],
    expenses: [
      {
        id: 'exp_1',
        title: 'Monthly Flat Rent',
        amountCents: 3600000,
        category: 'Rent & Housing',
        date: todayISO(),
        paidBy: 'm_you',
        splitMode: 'equal',
        shares: { m_you: 1200000, m_priya: 1200000, m_rohan: 1200000 },
        scopeType: 'group',
        groupId: 'g_apt',
        createdAt: Date.now() - 3600000 * 72,
      },
      {
        id: 'exp_2',
        title: 'ACT Fibernet & Electricity',
        amountCents: 360000,
        category: 'Internet & Wi-Fi',
        date: todayISO(),
        paidBy: 'm_priya',
        splitMode: 'equal',
        shares: { m_you: 120000, m_priya: 120000, m_rohan: 120000 },
        scopeType: 'group',
        groupId: 'g_apt',
        createdAt: Date.now() - 3600000 * 48,
      },
      {
        id: 'exp_3',
        title: 'Beachfront Villa & Scooter Rental',
        amountCents: 1200000,
        category: 'Travel & Stay',
        date: todayISO(),
        paidBy: 'm_rohan',
        splitMode: 'equal',
        shares: { m_you: 300000, m_priya: 300000, m_rohan: 300000, m_meera: 300000 },
        scopeType: 'group',
        groupId: 'g_goa',
        createdAt: Date.now() - 3600000 * 24,
      },
      {
        id: 'exp_4',
        title: 'Coffee & Croissants',
        amountCents: 68000,
        category: 'Dining & Drinks',
        date: todayISO(),
        paidBy: 'm_meera',
        splitMode: 'equal',
        shares: { m_you: 34000, m_meera: 34000 },
        scopeType: 'friend',
        friendIds: ['m_you', 'm_meera'],
        createdAt: Date.now() - 3600000 * 12,
      },
    ],
    settlements: [],
    updatedAt: Date.now(),
  };
}

function normalizeLedger(raw) {
  const base = createInitialLedger();
  if (!raw || typeof raw !== 'object') return base;
  const members = Array.isArray(raw.members) && raw.members.length > 0 ? raw.members : base.members;
  const groups = Array.isArray(raw.groups) ? raw.groups : [];
  const expenses = Array.isArray(raw.expenses) ? raw.expenses : [];
  const settlements = Array.isArray(raw.settlements) ? raw.settlements : [];
  return {
    version: 1,
    currency: CURRENCIES[raw.currency] ? raw.currency : 'INR',
    simplifyDebts: typeof raw.simplifyDebts === 'boolean' ? raw.simplifyDebts : true,
    members,
    groups,
    expenses,
    settlements,
    updatedAt: Number(raw.updatedAt) || Date.now(),
  };
}

function hasLedgerData(raw) {
  return Boolean(
    raw &&
      ((Array.isArray(raw.groups) && raw.groups.length > 0) ||
        (Array.isArray(raw.expenses) && raw.expenses.length > 0) ||
        (Array.isArray(raw.settlements) && raw.settlements.length > 0) ||
        (Array.isArray(raw.members) && raw.members.length > 1))
  );
}

/* ============================================================================
   UI Primitive Helpers
   ============================================================================ */

function MemberAvatar({ member, size = 'md' }) {
  const name = member?.name || '?';
  const initials = name
    .replace(/\(You\)/gi, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || '?';
  const color = AVATAR_COLORS[(member?.colorIdx || 0) % AVATAR_COLORS.length];
  const sizeClass =
    size === 'sm'
      ? 'w-7 h-7 text-xs'
      : size === 'lg'
        ? 'w-11 h-11 text-base'
        : 'w-9 h-9 text-sm';

  return (
    <div
      className={`${sizeClass} ${color} rounded-full flex items-center justify-center font-semibold shrink-0 shadow-xs`}
    >
      {initials}
    </div>
  );
}

function getCategoryStyle(categoryId) {
  return (
    CATEGORIES.find((c) => c.id === categoryId)?.color ||
    'bg-slate-100 text-slate-700 border-slate-200'
  );
}

function getGroupMeta(type) {
  return GROUP_TYPES.find((g) => g.id === type) || GROUP_TYPES[0];
}

/* ============================================================================
   Main Application: SplitEase
   ============================================================================ */

export default function App() {
  // Shared links can load a ledger snapshot from the URL.
  const initialHashState = useMemo(() => {
    try {
      const hash = window.location.hash.replace(/^#/, '');
      if (!hash) return {};
      const params = new URLSearchParams(hash);
      const dataB64 = params.get('data') || '';
      let parsedData = null;
      if (dataB64) {
        try {
          parsedData = normalizeLedger(JSON.parse(decodeBase64Url(dataB64)));
        } catch {
          parsedData = null;
        }
      }

      return { parsedData };
    } catch {
      return {};
    }
  }, []);

  const [ledger, setLedger] = useState(() => initialHashState.parsedData || createInitialLedger());
  const [ledgerLoaded, setLedgerLoaded] = useState(false);
  const [storageStatus, setStorageStatus] = useState('loading');
  const [storageError, setStorageError] = useState('');
  const [storageMode, setStorageMode] = useState('local-json');
  const ledgerRef = useRef(ledger);
  ledgerRef.current = ledger;
  const localChangesPendingRef = useRef(false);
  const ledgerSaveQueueRef = useRef(Promise.resolve());
  const broadcastRef = useRef(null);
  const sharedEtagRef = useRef(null);
  const baseLedgerRef = useRef(ledger);
  const suppressNextSuccessToastRef = useRef(false);
  const [authUser, setAuthUser] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [networkRetryCount, setNetworkRetryCount] = useState(0);

  useEffect(() => {
    const retryPendingSave = () => setNetworkRetryCount((count) => count + 1);
    window.addEventListener('online', retryPendingSave);
    return () => window.removeEventListener('online', retryPendingSave);
  }, []);

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setAuthUser(session?.user || null);
    });

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      if (active) setAuthUser(data.session?.user || null);
    }).catch((error) => {
      if (active) setStorageError(error.message || 'Unable to load your sign-in session.');
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const [activeUserId, setActiveUserId] = useState(() => {
    const savedPerspective = safeLocalGet(STORAGE_KEY_PERSPECTIVE);
    return savedPerspective || 'm_you';
  });

  useEffect(() => {
    let cancelled = false;
    const loadLedger = async () => {
      try {
        const response = await fetch('/api/ledger', { cache: 'no-store' });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.error || `Unable to load ledger (HTTP ${response.status}).`);
        }

        const {
          ledger: savedLedger,
          storageMode: loadedStorageMode,
          etag,
        } = await response.json();
        const legacyRaw = safeLocalGet('splitease_ledger_v1');
        let legacyLedger = null;
        if (legacyRaw) {
          try {
            legacyLedger = normalizeLedger(JSON.parse(legacyRaw));
          } catch {
            legacyLedger = null;
          }
        }

        const migrationComplete = safeLocalGet(STORAGE_KEY_NETLIFY_MIGRATED) === 'true';
        const hostedLedgerIsEmpty =
          savedLedger &&
          (!Array.isArray(savedLedger.members) || savedLedger.members.length <= 1) &&
          (!Array.isArray(savedLedger.groups) || savedLedger.groups.length === 0) &&
          (!Array.isArray(savedLedger.expenses) || savedLedger.expenses.length === 0) &&
          (!Array.isArray(savedLedger.settlements) || savedLedger.settlements.length === 0);
        const shouldMigrateLegacy =
          loadedStorageMode === 'netlify-blobs' &&
          !migrationComplete &&
          hasLedgerData(legacyLedger) &&
          (!savedLedger || hostedLedgerIsEmpty);

        const nextLedger = initialHashState.parsedData
          || (shouldMigrateLegacy ? legacyLedger : null)
          || (savedLedger ? normalizeLedger(savedLedger) : null)
          || legacyLedger
          || createInitialLedger();

        if (!cancelled) {
          sharedEtagRef.current = etag || null;
          baseLedgerRef.current = savedLedger ? normalizeLedger(savedLedger) : nextLedger;
          if (initialHashState.parsedData || shouldMigrateLegacy || !savedLedger) {
            localChangesPendingRef.current = true;
          }
          setLedger(nextLedger);
          setStorageMode(loadedStorageMode || 'local-json');
          setLedgerLoaded(true);
          setStorageStatus('saved');
          if (initialHashState.parsedData) {
            window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
          }
        }
      } catch (error) {
        if (!cancelled) {
          setStorageStatus('error');
          setStorageError(error.message || 'Unable to read data/ledger.json.');
        }
      }
    };

    loadLedger();
    return () => {
      cancelled = true;
    };
  }, [initialHashState]);

  useEffect(() => {
    if (!ledgerLoaded) return undefined;
    let cancelled = false;
    const snapshotLedger = ledger;
    const snapshot = JSON.stringify(ledger);
    const expectedEtag = sharedEtagRef.current;
    const baseLedger = baseLedgerRef.current;
    setStorageStatus('saving');
    setStorageError('');

    const timeout = setTimeout(() => {
      ledgerSaveQueueRef.current = ledgerSaveQueueRef.current
        .catch(() => {})
        .then(async () => {
          const headers = { 'Content-Type': 'application/json' };
          if (storageMode === 'netlify-blobs') {
            if (expectedEtag) {
              headers['If-Match'] = expectedEtag;
            } else {
              headers['If-None-Match'] = '*';
            }
          }
          if (supabase) {
            const { data, error } = await supabase.auth.getSession();
            if (error) throw error;
            if (data.session?.access_token) {
              headers.Authorization = `Bearer ${data.session.access_token}`;
            }
          }

          const response = await fetch('/api/ledger', {
            method: 'PUT',
            headers,
            body: snapshot,
          });
          const result = await response.json().catch(() => ({}));

          if (response.status === 409 && storageMode === 'netlify-blobs' && result.ledger) {
            const remoteLedger = normalizeLedger(result.ledger);
            const mergedLedger = mergeLedgerSnapshots(
              baseLedger,
              ledgerRef.current,
              remoteLedger
            );
            const hasLocalChanges = JSON.stringify(mergedLedger) !== JSON.stringify(remoteLedger);
            sharedEtagRef.current = result.etag || null;
            baseLedgerRef.current = remoteLedger;
            localChangesPendingRef.current = hasLocalChanges;
            setLedger(mergedLedger);
            setStorageStatus(hasLocalChanges ? 'saving' : 'saved');
            setStorageError('');
            return;
          }

          if (response.status === 403 && storageMode === 'netlify-blobs' && result.ledger) {
            const remoteLedger = normalizeLedger(result.ledger);
            sharedEtagRef.current = result.etag || null;
            baseLedgerRef.current = remoteLedger;
            localChangesPendingRef.current = false;
            setLedger(remoteLedger);
          }

          if (!response.ok) {
            throw new Error(result.error || `Unable to save ledger (HTTP ${response.status}).`);
          }
          if (storageMode === 'netlify-blobs') {
            sharedEtagRef.current = result.etag || expectedEtag;
            baseLedgerRef.current = snapshotLedger;
          }
          if (!cancelled) {
            setStorageStatus('saved');
            setStorageError('');
            if (JSON.stringify(ledgerRef.current) === snapshot) {
              localChangesPendingRef.current = false;
            }
            try {
              if (storageMode === 'netlify-blobs') {
                window.localStorage.setItem(STORAGE_KEY_NETLIFY_MIGRATED, 'true');
              } else {
                window.localStorage.removeItem('splitease_ledger_v1');
              }
            } catch {
              // API persistence remains authoritative if browser storage is unavailable.
            }
          }
        })
        .catch((error) => {
          if (!cancelled) {
            setStorageStatus('error');
            setStorageError(error.message || 'Unable to write data/ledger.json.');
          }
        });
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [authUser, ledger, ledgerLoaded, networkRetryCount, storageMode]);

  useEffect(() => {
    if (!ledger.members.some((m) => m.id === activeUserId) && ledger.members.length > 0) {
      setActiveUserId(ledger.members[0].id);
    }
  }, [ledger.members, activeUserId]);

  useEffect(() => {
    safeLocalSet(STORAGE_KEY_PERSPECTIVE, activeUserId);
  }, [activeUserId]);

  // 4. Navigation & UI state
  // navScope.type: 'dashboard' | 'all' | 'groups' | 'group' | 'friends' | 'friend'
  const [navScope, setNavScope] = useState({ type: 'dashboard', id: null });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState('ALL');
  const [toast, setToast] = useState(null);

  // Modals
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [settleModalData, setSettleModalData] = useState(null);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [addMemberToGroupId, setAddMemberToGroupId] = useState(null);
  const [deleteGroupConfirmId, setDeleteGroupConfirmId] = useState(null);
  const [friendModalOpen, setFriendModalOpen] = useState(false);
  const [deleteFriendConfirmId, setDeleteFriendConfirmId] = useState(null);
  const [clearExpensesModalOpen, setClearExpensesModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  const showToast = useCallback((message, tone = 'success') => {
    if (tone !== 'error' && suppressNextSuccessToastRef.current) {
      suppressNextSuccessToastRef.current = false;
      return;
    }
    setToast({ id: Date.now(), message, tone });
  }, []);

  const canEditExpense = useCallback(
    (expense) =>
      storageMode !== 'netlify-blobs' ||
      Boolean(authUser && expense.createdBy === authUser.id),
    [authUser, storageMode]
  );

  const openNewExpense = useCallback(() => {
    if (storageMode === 'netlify-blobs' && !authUser) {
      setAuthModalOpen(true);
      return;
    }
    setEditingExpense(null);
    setExpenseModalOpen(true);
  }, [authUser, storageMode]);

  const handleAccountAction = useCallback(async () => {
    if (!authUser) {
      setAuthModalOpen(true);
      return;
    }
    if (!supabase) return;
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        showToast(error.message, 'error');
      } else {
        showToast('Signed out');
      }
    } catch (error) {
      showToast(error.message || 'Unable to sign out.', 'error');
    }
  }, [authUser, showToast]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Keep open tabs in sync with the same application JSON file.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const channel = new BroadcastChannel('splitease_ledger_json');
    broadcastRef.current = channel;
    channel.onmessage = (event) => {
      if (event?.data?.ledger) {
        localChangesPendingRef.current = true;
        setLedger(normalizeLedger(event.data.ledger));
      }
    };
    return () => {
      channel.close();
      broadcastRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ledgerLoaded || storageMode !== 'netlify-blobs') return undefined;
    let cancelled = false;

    const refreshSharedLedger = async () => {
      try {
        const response = await fetch('/api/ledger', { cache: 'no-store' });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.error || `Unable to refresh shared ledger (HTTP ${response.status}).`);
        }

        const result = await response.json();
        if (!localChangesPendingRef.current) {
          sharedEtagRef.current = result.etag || null;
          if (result.ledger) baseLedgerRef.current = normalizeLedger(result.ledger);
        }
        if (
          !cancelled &&
          result.ledger &&
          !localChangesPendingRef.current &&
          JSON.stringify(normalizeLedger(result.ledger)) !== JSON.stringify(ledgerRef.current)
        ) {
          setLedger(normalizeLedger(result.ledger));
        }
      } catch (error) {
        if (!cancelled) {
          setStorageStatus('error');
          setStorageError(error.message || 'Unable to refresh the hosted ledger.');
        }
      }
    };

    const interval = setInterval(refreshSharedLedger, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [ledgerLoaded, storageMode]);

  const updateLedger = useCallback((updater) => {
    const previous = ledgerRef.current;
    const nextRaw = typeof updater === 'function' ? updater(previous) : updater;
    const next = { ...nextRaw, updatedAt: Date.now() };

    if (
      storageMode === 'netlify-blobs' &&
      !sameExpenseCollection(previous.expenses, next.expenses) &&
      !canApplyExpenseChanges(previous.expenses, next.expenses, authUser?.id)
    ) {
      if (!authUser) setAuthModalOpen(true);
      showToast(
        authUser
          ? 'You can only add or change expenses created by your account.'
          : 'Sign in with your email to add or change expenses.',
        'error'
      );
      suppressNextSuccessToastRef.current = true;
      setTimeout(() => {
        suppressNextSuccessToastRef.current = false;
      }, 0);
      return false;
    }

    ledgerRef.current = next;
    localChangesPendingRef.current = true;
    setLedger(next);
    try {
      broadcastRef.current?.postMessage({ ledger: next });
    } catch {
      // The JSON API remains the persistence source if tab messaging is unavailable.
    }
    return true;
  }, [authUser, showToast, storageMode]);

  // Lookup helpers
  const memberMap = useMemo(() => {
    const map = {};
    ledger.members.forEach((m) => {
      map[m.id] = m;
    });
    return map;
  }, [ledger.members]);

  const groupMap = useMemo(() => {
    const map = {};
    ledger.groups.forEach((g) => {
      map[g.id] = g;
    });
    return map;
  }, [ledger.groups]);

  const getMemberName = useCallback(
    (id) => memberMap[id]?.name || 'Former Member',
    [memberMap]
  );

  // Scoped computation for active view
  const activeScopeData = useMemo(() => {
    if (navScope.type === 'group' && navScope.id) {
      const grp = groupMap[navScope.id];
      const expenses = ledger.expenses.filter(
        (e) => e.scopeType === 'group' && e.groupId === navScope.id
      );
      const settlements = ledger.settlements.filter(
        (s) => s.scopeType === 'group' && s.groupId === navScope.id
      );
      const idSet = new Set(grp?.memberIds || []);
      expenses.forEach((e) => {
        idSet.add(e.paidBy);
        Object.keys(e.shares || {}).forEach((id) => idSet.add(id));
      });
      settlements.forEach((s) => {
        idSet.add(s.fromId);
        idSet.add(s.toId);
      });
      return {
        title: grp?.name || 'Group',
        subtitle: `${grp?.type || 'Group'} Ledger`,
        group: grp,
        memberIds: Array.from(idSet),
        expenses,
        settlements,
      };
    }

    if (navScope.type === 'friend' && navScope.id) {
      const friend = memberMap[navScope.id];
      const pairMatch = (ids) =>
        ids.includes(activeUserId) && ids.includes(navScope.id);
      const expenses = ledger.expenses.filter((e) => {
        if (e.scopeType !== 'friend') return false;
        const involved = new Set([e.paidBy, ...Object.keys(e.shares || {})]);
        return pairMatch(Array.from(involved));
      });
      const settlements = ledger.settlements.filter(
        (s) =>
          s.scopeType === 'friend' &&
          ((s.fromId === activeUserId && s.toId === navScope.id) ||
            (s.fromId === navScope.id && s.toId === activeUserId))
      );
      return {
        title: friend?.name || 'Friend',
        subtitle: `1-on-1 Direct Ledger with ${getMemberName(activeUserId)}`,
        friend,
        memberIds: [activeUserId, navScope.id],
        expenses,
        settlements,
      };
    }

    if (navScope.type === 'groups') {
      return {
        title: 'Groups',
        subtitle: 'Manage shared apartments, trips & outings',
        memberIds: ledger.members.map((m) => m.id),
        expenses: ledger.expenses,
        settlements: ledger.settlements,
      };
    }

    if (navScope.type === 'friends') {
      return {
        title: 'Friends',
        subtitle: '1-on-1 ledgers and shared balances',
        memberIds: ledger.members.map((m) => m.id),
        expenses: ledger.expenses,
        settlements: ledger.settlements,
      };
    }

    if (navScope.type === 'all') {
      return {
        title: 'All Expenses',
        subtitle: 'Unified chronological feed across all groups and 1-on-1 bills',
        memberIds: ledger.members.map((m) => m.id),
        expenses: ledger.expenses,
        settlements: ledger.settlements,
      };
    }

    return {
      title: 'Dashboard',
      subtitle: 'Complete shared ledger overview',
      memberIds: ledger.members.map((m) => m.id),
      expenses: ledger.expenses,
      settlements: ledger.settlements,
    };
  }, [navScope, ledger, groupMap, memberMap, activeUserId, getMemberName]);

  const analytics = useMemo(
    () =>
      computeLedgerAnalytics(
        activeScopeData.memberIds,
        activeScopeData.expenses,
        activeScopeData.settlements,
        ledger.simplifyDebts
      ),
    [activeScopeData, ledger.simplifyDebts]
  );

  const globalAnalytics = useMemo(
    () =>
      computeLedgerAnalytics(
        ledger.members.map((m) => m.id),
        ledger.expenses,
        ledger.settlements,
        ledger.simplifyDebts
      ),
    [ledger]
  );

  const groupAnalyticsMap = useMemo(() => {
    const out = {};
    ledger.groups.forEach((grp) => {
      const gExps = ledger.expenses.filter((e) => e.scopeType === 'group' && e.groupId === grp.id);
      const gStls = ledger.settlements.filter((s) => s.scopeType === 'group' && s.groupId === grp.id);
      out[grp.id] = computeLedgerAnalytics(grp.memberIds, gExps, gStls, ledger.simplifyDebts);
    });
    return out;
  }, [ledger]);

  const activeUserMetrics = useMemo(() => {
    const owedToYouCents = analytics.activeTransfers
      .filter((t) => t.to === activeUserId)
      .reduce((s, t) => s + t.amountCents, 0);
    const youOweCents = analytics.activeTransfers
      .filter((t) => t.from === activeUserId)
      .reduce((s, t) => s + t.amountCents, 0);
    const netCents = analytics.stats[activeUserId]?.netCents || 0;
    return {
      totalSpendCents: analytics.totalSpendCents,
      owedToYouCents,
      youOweCents,
      netCents,
    };
  }, [analytics, activeUserId]);

  const timelineItems = useMemo(() => {
    const items = [];
    if (ledgerTypeFilter !== 'settlements') {
      activeScopeData.expenses.forEach((e) => {
        items.push({ kind: 'expense', item: e, sortTime: e.createdAt || 0, date: e.date });
      });
    }
    if (ledgerTypeFilter !== 'expenses' && navScope.type !== 'all') {
      activeScopeData.settlements.forEach((s) => {
        items.push({ kind: 'settlement', item: s, sortTime: s.createdAt || 0, date: s.date });
      });
    }
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter(({ kind, item }) => {
        if (categoryFilter !== 'ALL' && kind === 'expense' && item.category !== categoryFilter) {
          return false;
        }
        if (categoryFilter !== 'ALL' && kind === 'settlement') {
          return false;
        }
        if (!q) return true;
        if (kind === 'expense') {
          const groupName = item.groupId ? groupMap[item.groupId]?.name || '' : '1-on-1';
          const payerName = getMemberName(item.paidBy);
          return (
            item.title.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q) ||
            payerName.toLowerCase().includes(q) ||
            groupName.toLowerCase().includes(q)
          );
        }
        const fromName = getMemberName(item.fromId);
        const toName = getMemberName(item.toId);
        return (
          fromName.toLowerCase().includes(q) ||
          toName.toLowerCase().includes(q) ||
          (item.method || '').toLowerCase().includes(q) ||
          (item.note || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (b.date !== a.date) return (b.date || '').localeCompare(a.date || '');
        return b.sortTime - a.sortTime;
      });
  }, [activeScopeData, ledgerTypeFilter, categoryFilter, searchQuery, navScope.type, groupMap, getMemberName]);

  const friendsList = useMemo(
    () => ledger.members.filter((m) => m.id !== activeUserId),
    [ledger.members, activeUserId]
  );

  const getDirectFriendNetCents = useCallback(
    (friendId) => {
      const exps = ledger.expenses.filter((e) => {
        if (e.scopeType !== 'friend') return false;
        const involved = new Set([e.paidBy, ...Object.keys(e.shares || {})]);
        return involved.has(activeUserId) && involved.has(friendId);
      });
      const stls = ledger.settlements.filter(
        (s) =>
          s.scopeType === 'friend' &&
          ((s.fromId === activeUserId && s.toId === friendId) ||
            (s.fromId === friendId && s.toId === activeUserId))
      );
      const res = computeLedgerAnalytics([activeUserId, friendId], exps, stls, true);
      return res.stats[activeUserId]?.netCents || 0;
    },
    [ledger.expenses, ledger.settlements, activeUserId]
  );

  /* --------------------------------------------------------------------------
     Action Handlers
     -------------------------------------------------------------------------- */

  const handleDeleteExpense = (expenseId) => {
    updateLedger((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== expenseId),
    }));
    showToast('Expense deleted');
  };

  const handleDeleteSettlement = (settlementId) => {
    updateLedger((prev) => ({
      ...prev,
      settlements: prev.settlements.filter((s) => s.id !== settlementId),
    }));
    showToast('Settlement record removed');
  };

  const handleRemoveGroupMember = (groupId, memberId) => {
    const grpStats = groupAnalyticsMap[groupId]?.stats?.[memberId];
    const net = grpStats?.netCents || 0;
    if (Math.abs(net) > 0) {
      showToast(
        `${getMemberName(memberId)} must have a ${formatMoney(0, ledger.currency)} balance in this group before removal.`,
        'error'
      );
      return;
    }
    const grp = groupMap[groupId];
    if (grp && grp.memberIds.length <= 2) {
      showToast('A group needs at least 2 members.', 'error');
      return;
    }
    updateLedger((prev) => ({
      ...prev,
      groups: prev.groups.map((g) =>
        g.id === groupId
          ? { ...g, memberIds: g.memberIds.filter((id) => id !== memberId) }
          : g
      ),
    }));
    showToast(`Removed ${getMemberName(memberId)} from group`);
  };

  const handleConfirmDeleteGroup = (groupId) => {
    updateLedger((prev) => ({
      ...prev,
      groups: prev.groups.filter((g) => g.id !== groupId),
      expenses: prev.expenses.filter((e) => !(e.scopeType === 'group' && e.groupId === groupId)),
      settlements: prev.settlements.filter((s) => !(s.scopeType === 'group' && s.groupId === groupId)),
    }));
    if (navScope.type === 'group' && navScope.id === groupId) {
      setNavScope({ type: 'groups', id: null });
    }
    setDeleteGroupConfirmId(null);
    showToast('Group and its transactions deleted');
  };

  const handleConfirmDeleteFriend = (friendId) => {
    updateLedger((prev) => {
      const remainingMembers = prev.members.filter((m) => m.id !== friendId);
      const updatedGroups = prev.groups.map((g) => ({
        ...g,
        memberIds: g.memberIds.filter((id) => id !== friendId),
      }));
      const remainingExpenses = prev.expenses.filter((e) => {
        if (e.paidBy === friendId) return false;
        if (e.shares && Object.prototype.hasOwnProperty.call(e.shares, friendId)) return false;
        return true;
      });
      const remainingSettlements = prev.settlements.filter(
        (s) => s.fromId !== friendId && s.toId !== friendId
      );
      return {
        ...prev,
        members: remainingMembers,
        groups: updatedGroups,
        expenses: remainingExpenses,
        settlements: remainingSettlements,
      };
    });
    if (navScope.type === 'friend' && navScope.id === friendId) {
      setNavScope({ type: 'friends', id: null });
    }
    setDeleteFriendConfirmId(null);
    showToast('Friend removed globally and cleaned up from groups');
  };

  const handleClearAllExpenses = () => {
    updateLedger((prev) => ({
      ...prev,
      expenses: [],
      settlements: [],
    }));
    setClearExpensesModalOpen(false);
    showToast('All expenses and settlements cleared');
  };

  const handleCreateQuickGroup = (newGrp, newlyCreatedMembers = []) => {
    updateLedger((prev) => ({
      ...prev,
      members: [...prev.members, ...newlyCreatedMembers],
      groups: [...prev.groups, newGrp],
    }));
    showToast(`Created group "${newGrp.name}"`);
  };

  const storageLabel = {
    loading: 'Loading JSON',
    saving: 'Saving JSON',
    saved: 'JSON saved',
    error: 'Save error',
  }[storageStatus] || 'JSON storage';

  /* ==========================================================================
     Sidebar Content (Desktop Docked & Mobile Drawer)
     ========================================================================== */

  const renderSidebarContent = (isMobile = false) => {
    const closeIfMobile = () => {
      if (isMobile) setMobileMenuOpen(false);
    };

    return (
      <div className="flex flex-col h-full bg-slate-900 text-slate-100 select-none">
        {/* Brand Header */}
        <div className="px-5 pt-5 pb-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center shadow-md shadow-emerald-500/20">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white leading-none">SplitEase</h1>
              <p className="text-[11px] text-slate-400 mt-1">Shared Expense Ledger</p>
            </div>
          </div>
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Active Perspective Badge & JSON Storage Indicator */}
        <div className="px-4 py-3 border-b border-slate-800">
          <button
            type="button"
            onClick={() => {
              setShareModalOpen(true);
              closeIfMobile();
            }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/70 transition text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Eye className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                  Viewing As
                </div>
                <div className="text-xs font-semibold text-white truncate">
                  {getMemberName(activeUserId)}
                </div>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                storageStatus === 'saved'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : storageStatus === 'loading' || storageStatus === 'saving'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : storageStatus === 'error'
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                      : 'bg-slate-700 text-slate-300'
              }`}
            >
              {storageStatus === 'error' ? <AlertTriangle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
              {storageLabel}
            </span>
          </button>
        </div>

        {/* Scrollable Nav */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {/* Primary Views */}
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setNavScope({ type: 'dashboard', id: null });
                closeIfMobile();
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                navScope.type === 'dashboard'
                  ? 'bg-emerald-500 text-slate-950 font-semibold shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span>Dashboard</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setNavScope({ type: 'all', id: null });
                closeIfMobile();
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                navScope.type === 'all'
                  ? 'bg-emerald-500 text-slate-950 font-semibold shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <Receipt className="w-4 h-4 shrink-0" />
                <span>All Expenses</span>
              </span>
              <span
                className={`text-xs px-2 py-0.5 rounded-full ${
                  navScope.type === 'all'
                    ? 'bg-slate-950/15 text-slate-950'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {ledger.expenses.length}
              </span>
            </button>
          </div>

          {/* Groups Section */}
          <div>
            <div className="px-3 mb-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setNavScope({ type: 'groups', id: null });
                  closeIfMobile();
                }}
                className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-white flex items-center gap-1"
              >
                Groups ({ledger.groups.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setGroupModalOpen(true);
                  closeIfMobile();
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 px-2 py-1 rounded-lg hover:bg-slate-800"
              >
                <Plus className="w-3.5 h-3.5" /> New
              </button>
            </div>
            <div className="space-y-1">
              {ledger.groups.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setGroupModalOpen(true);
                    closeIfMobile();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-dashed border-slate-700 text-xs text-emerald-400 hover:bg-slate-800/70 flex items-center justify-center gap-1.5"
                >
                  <FolderPlus className="w-3.5 h-3.5" /> Create your first group
                </button>
              ) : (
                ledger.groups.map((grp) => {
                  const isActive = navScope.type === 'group' && navScope.id === grp.id;
                  const gMeta = getGroupMeta(grp.type);
                  const GIcon = gMeta.icon;
                  const myNet = groupAnalyticsMap[grp.id]?.stats?.[activeUserId]?.netCents || 0;
                  return (
                    <div
                      key={grp.id}
                      className={`flex items-center gap-1 rounded-xl pr-1.5 transition ${
                        isActive ? 'bg-slate-800 text-white ring-1 ring-emerald-500/50' : 'text-slate-300 hover:bg-slate-800/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setNavScope({ type: 'group', id: grp.id });
                          closeIfMobile();
                        }}
                        className="flex-1 min-w-0 flex items-center gap-2.5 px-3 py-2 text-left"
                      >
                        <GIcon className={`w-4 h-4 shrink-0 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`} />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium truncate">{grp.name}</div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                            <span>{grp.type}</span>
                            <span>•</span>
                            <span
                              className={
                                myNet > 0
                                  ? 'text-emerald-400 font-medium'
                                  : myNet < 0
                                    ? 'text-rose-400 font-medium'
                                    : 'text-slate-500'
                              }
                            >
                              {myNet === 0
                                ? 'Settled'
                                : myNet > 0
                                  ? `+${formatMoney(myNet, ledger.currency)}`
                                  : formatMoney(myNet, ledger.currency)}
                            </span>
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteGroupConfirmId(grp.id)}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-700/70 shrink-0"
                        title={`Delete group ${grp.name}`}
                        aria-label={`Delete group ${grp.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Friends Section */}
          <div>
            <div className="px-3 mb-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setNavScope({ type: 'friends', id: null });
                  closeIfMobile();
                }}
                className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-white"
              >
                Friends ({friendsList.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFriendModalOpen(true);
                  closeIfMobile();
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 px-2 py-1 rounded-lg hover:bg-slate-800"
              >
                <UserPlus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
            <div className="space-y-1">
              {friendsList.length === 0 ? (
                <p className="px-3 py-2 text-xs text-slate-500">Add a friend for 1-on-1 bills.</p>
              ) : (
                friendsList.map((friend) => {
                  const isActive = navScope.type === 'friend' && navScope.id === friend.id;
                  const directNet = getDirectFriendNetCents(friend.id);
                  return (
                    <div
                      key={friend.id}
                      className={`flex items-center gap-1 rounded-xl pr-1.5 transition ${
                        isActive ? 'bg-slate-800 text-white ring-1 ring-emerald-500/50' : 'text-slate-300 hover:bg-slate-800/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setNavScope({ type: 'friend', id: friend.id });
                          closeIfMobile();
                        }}
                        className="flex-1 min-w-0 flex items-center gap-2.5 px-3 py-2 text-left"
                      >
                        <MemberAvatar member={friend} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium truncate">{friend.name}</div>
                          <div
                            className={`text-[11px] ${
                              directNet > 0
                                ? 'text-emerald-400 font-medium'
                                : directNet < 0
                                  ? 'text-rose-400 font-medium'
                                  : 'text-slate-500'
                            }`}
                          >
                            {directNet === 0
                              ? '1-on-1 settled'
                              : directNet > 0
                                ? `Owes you ${formatMoney(directNet, ledger.currency)}`
                                : `You owe ${formatMoney(Math.abs(directNet), ledger.currency)}`}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteFriendConfirmId(friend.id)}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-700/70 shrink-0"
                        title={`Remove ${friend.name}`}
                        aria-label={`Remove ${friend.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Currency Selector + Sidebar Footer */}
        <div className="p-4 border-t border-slate-800 space-y-3 bg-slate-950/40 pb-safe">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" /> Currency
            </span>
            <select
              value={ledger.currency}
              onChange={(e) => updateLedger((prev) => ({ ...prev, currency: e.target.value }))}
              className="bg-slate-800 border border-slate-700 text-slate-100 text-xs font-medium rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              aria-label="Select currency"
            >
              {Object.values(CURRENCIES).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              setClearExpensesModalOpen(true);
              closeIfMobile();
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 text-xs font-semibold transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear All Expenses
          </button>
        </div>
      </div>
    );
  };

  const maxContributionCents = useMemo(() => {
    let maxVal = 100;
    Object.values(analytics.stats).forEach((st) => {
      if (st.paidCents > maxVal) maxVal = st.paidCents;
      if (st.shareCents > maxVal) maxVal = st.shareCents;
    });
    return maxVal;
  }, [analytics.stats]);

  const showAnalyticsSections =
    navScope.type === 'dashboard' ||
    navScope.type === 'group' ||
    navScope.type === 'friend';

  const showLedgerTable =
    navScope.type === 'dashboard' ||
    navScope.type === 'all' ||
    navScope.type === 'group' ||
    navScope.type === 'friend';

  /* ==========================================================================
     Render Main Layout (Mobile-First App Shell + Desktop Docked Sidebar)
     ========================================================================== */

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Docked Sidebar */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 z-30 shadow-xl">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-80 max-w-[85vw] h-full z-10 shadow-2xl">
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        {/* Sticky Mobile App Top Bar */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200/80 lg:hidden">
          <div className="px-3.5 h-14 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="w-10 h-10 -ml-1 rounded-xl flex items-center justify-center text-slate-700 active:bg-slate-100"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="text-[15px] font-bold text-slate-900 truncate leading-tight">
                  {activeScopeData.title}
                </div>
                <button
                  type="button"
                  onClick={() => setShareModalOpen(true)}
                  className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1 truncate"
                >
                  <span>As {getMemberName(activeUserId)}</span>
                  <span className="text-slate-300">•</span>
                  <span className="text-slate-500 font-normal">Switch</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {storageMode === 'netlify-blobs' && (
                <button
                  type="button"
                  onClick={handleAccountAction}
                  className="w-9 h-9 rounded-xl border border-slate-200 text-slate-700 active:bg-slate-100 flex items-center justify-center"
                  aria-label={authUser ? 'Sign out' : 'Sign in'}
                  title={authUser?.email || 'Sign in'}
                >
                  <UserCheck className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setSettleModalData({
                    fromId: activeUserId,
                    toId: friendsList[0]?.id || '',
                    amountCents: 0,
                    scopeType:
                      navScope.type === 'group'
                        ? 'group'
                        : navScope.type === 'friend'
                          ? 'friend'
                          : 'global',
                    groupId: navScope.type === 'group' ? navScope.id : '',
                  })
                }
                disabled={ledger.members.length < 2}
                className="h-9 px-2.5 rounded-xl bg-emerald-50 active:bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Settle</span>
              </button>
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="w-9 h-9 rounded-xl border border-slate-200 text-slate-700 active:bg-slate-100 flex items-center justify-center relative"
                aria-label="Share and data"
              >
                <Share2 className="w-4 h-4" />
                <span className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                  storageStatus === 'error' ? 'bg-rose-500' : storageStatus === 'saved' ? 'bg-emerald-500' : 'bg-amber-500'
                }`} />
              </button>
            </div>
          </div>
        </header>

        {/* Desktop Header */}
        <header className="hidden lg:block sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-200">
          <div className="max-w-6xl mx-auto px-8 py-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h2 className="text-xl font-bold text-slate-900 truncate">
                  {activeScopeData.title}
                </h2>
                {navScope.type === 'group' && activeScopeData.group && (
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                      getGroupMeta(activeScopeData.group.type).badge
                    }`}
                  >
                    {activeScopeData.group.type}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">{activeScopeData.subtitle}</p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {storageMode === 'netlify-blobs' && (
                <button
                  type="button"
                  onClick={handleAccountAction}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium"
                  title={authUser?.email || 'Sign in with email'}
                >
                  <UserCheck className="w-4 h-4" />
                  <span>{authUser ? 'Sign out' : 'Sign in'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium shadow-2xs transition"
              >
                <Share2 className="w-4 h-4 text-slate-500" />
                <span>Share & Data</span>
                <span className={`w-2 h-2 rounded-full ${
                  storageStatus === 'error' ? 'bg-rose-500' : storageStatus === 'saved' ? 'bg-emerald-500' : 'bg-amber-500'
                }`} title={storageLabel} />
              </button>
              <button
                type="button"
                onClick={() =>
                  setSettleModalData({
                    fromId: activeUserId,
                    toId: friendsList[0]?.id || '',
                    amountCents: 0,
                    scopeType:
                      navScope.type === 'group'
                        ? 'group'
                        : navScope.type === 'friend'
                          ? 'friend'
                          : 'global',
                    groupId: navScope.type === 'group' ? navScope.id : '',
                  })
                }
                disabled={ledger.members.length < 2}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-sm font-semibold transition disabled:opacity-40"
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span>Settle Up</span>
              </button>
              <button
                type="button"
                onClick={openNewExpense}
                disabled={ledger.members.length < 2}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm shadow-emerald-600/20 transition disabled:opacity-40"
              >
                <Plus className="w-4 h-4" />
                <span>Add Expense</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace Container (extra bottom padding for mobile tab bar) */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 lg:pb-8 space-y-5 sm:space-y-6">
          {/* =================================================================
              GROUPS DIRECTORY VIEW (Mobile & Desktop)
             ================================================================= */}
          {navScope.type === 'groups' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900">Your Groups</h3>
                  <p className="text-xs text-slate-500">
                    Tap a group to view balances, add bills, or settle up.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setGroupModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs"
                >
                  <Plus className="w-4 h-4" /> New Group
                </button>
              </div>

              {ledger.groups.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                    <Users className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-900">No shared groups yet</h4>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Create a group for your apartment, road trip, or dinner outing to split expenses and simplify debts.
                  </p>
                  <button
                    type="button"
                    onClick={() => setGroupModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <Plus className="w-4 h-4" /> Create Your First Group
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {ledger.groups.map((grp) => {
                    const gMeta = getGroupMeta(grp.type);
                    const GIcon = gMeta.icon;
                    const gAnalytics = groupAnalyticsMap[grp.id];
                    const myNet = gAnalytics?.stats?.[activeUserId]?.netCents || 0;
                    const totalSpend = gAnalytics?.totalSpendCents || 0;

                    return (
                      <div
                        key={grp.id}
                        className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-col justify-between gap-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setNavScope({ type: 'group', id: grp.id })}
                            className="flex items-start gap-3 text-left flex-1 min-w-0"
                          >
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${gMeta.badge}`}>
                              <GIcon className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-slate-900 truncate">
                                {grp.name}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                {grp.type} • {grp.memberIds.length} members
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteGroupConfirmId(grp.id)}
                            className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            aria-label={`Delete ${grp.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                          <div>
                            <div className="text-[11px] text-slate-500">Total Spend</div>
                            <div className="text-sm font-bold text-slate-900">
                              {formatMoney(totalSpend, ledger.currency)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500">Your Balance</div>
                            <div
                              className={`text-sm font-bold ${
                                myNet > 0
                                  ? 'text-emerald-600'
                                  : myNet < 0
                                    ? 'text-rose-600'
                                    : 'text-slate-600'
                              }`}
                            >
                              {myNet === 0
                                ? 'Settled'
                                : formatMoney(myNet, ledger.currency, { showPlus: true })}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setNavScope({ type: 'group', id: grp.id })}
                          className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1"
                        >
                          <span>Open Group</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* =================================================================
              FRIENDS DIRECTORY VIEW (Mobile & Desktop)
             ================================================================= */}
          {navScope.type === 'friends' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900">Friends</h3>
                  <p className="text-xs text-slate-500">
                    Direct 1-on-1 balances relative to {getMemberName(activeUserId)}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFriendModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs"
                >
                  <UserPlus className="w-4 h-4" /> Add Friend
                </button>
              </div>

              {friendsList.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
                  <p className="text-sm font-bold text-slate-900">No friends added yet</p>
                  <button
                    type="button"
                    onClick={() => setFriendModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                  >
                    <UserPlus className="w-4 h-4" /> Add First Friend
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {friendsList.map((friend) => {
                    const directNet = getDirectFriendNetCents(friend.id);
                    const overallNet = globalAnalytics.stats[friend.id]?.netCents || 0;
                    return (
                      <div
                        key={friend.id}
                        className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setNavScope({ type: 'friend', id: friend.id })}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left"
                          >
                            <MemberAvatar member={friend} size="lg" />
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-slate-900 truncate">
                                {friend.name}
                              </div>
                              <div
                                className={`text-xs font-semibold mt-0.5 ${
                                  directNet > 0
                                    ? 'text-emerald-600'
                                    : directNet < 0
                                      ? 'text-rose-600'
                                      : 'text-slate-500'
                                }`}
                              >
                                {directNet === 0
                                  ? '1-on-1 settled'
                                  : directNet > 0
                                    ? `Owes you ${formatMoney(directNet, ledger.currency)}`
                                    : `You owe ${formatMoney(Math.abs(directNet), ledger.currency)}`}
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteFriendConfirmId(friend.id)}
                            className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            aria-label={`Remove ${friend.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="text-[11px] text-slate-500 flex items-center justify-between bg-slate-50 px-3 py-1.5 rounded-xl">
                          <span>Global Ledger Position</span>
                          <span className="font-semibold text-slate-700">
                            {overallNet === 0
                              ? 'Settled'
                              : formatMoney(overallNet, ledger.currency, { showPlus: true })}
                          </span>
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setNavScope({ type: 'friend', id: friend.id })}
                            className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-semibold"
                          >
                            View 1-on-1
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSettleModalData({
                                fromId: directNet < 0 ? activeUserId : friend.id,
                                toId: directNet < 0 ? friend.id : activeUserId,
                                amountCents: Math.abs(directNet),
                                scopeType: 'friend',
                                groupId: '',
                              })
                            }
                            className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold"
                          >
                            Settle
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Group Member Chips & Management Bar (Single Group Scope) */}
          {navScope.type === 'group' && activeScopeData.group && (
            <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-600" />
                    Group Members ({activeScopeData.group.memberIds.length})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Members with a {formatMoney(0, ledger.currency)} group balance can be removed cleanly.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAddMemberToGroupId(activeScopeData.group.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Add Member
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteGroupConfirmId(activeScopeData.group.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete Group
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {activeScopeData.group.memberIds.map((mId) => {
                  const member = memberMap[mId];
                  const net = groupAnalyticsMap[activeScopeData.group.id]?.stats?.[mId]?.netCents || 0;
                  const canRemove = net === 0 && activeScopeData.group.memberIds.length > 2;
                  return (
                    <div
                      key={mId}
                      className="inline-flex items-center gap-2 pl-2 pr-1.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs"
                    >
                      <MemberAvatar member={member} size="sm" />
                      <div>
                        <div className="font-semibold text-slate-800">{getMemberName(mId)}</div>
                        <div
                          className={`text-[11px] ${
                            net > 0 ? 'text-emerald-600' : net < 0 ? 'text-rose-600' : 'text-slate-500'
                          }`}
                        >
                          {net === 0 ? `${formatMoney(0, ledger.currency)} settled` : formatMoney(net, ledger.currency, { showPlus: true })}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveGroupMember(activeScopeData.group.id, mId)}
                        className={`p-1.5 rounded-lg transition ${
                          canRemove
                            ? 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                            : 'text-slate-300 cursor-not-allowed'
                        }`}
                        title={
                          net !== 0
                            ? `Settle ${formatMoney(Math.abs(net), ledger.currency)} balance before removing`
                            : activeScopeData.group.memberIds.length <= 2
                              ? 'Groups require at least 2 members'
                              : `Remove ${getMemberName(mId)} from group`
                        }
                        aria-label={`Remove ${getMemberName(mId)}`}
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Friend 1-on-1 Summary Bar (Single Friend Scope) */}
          {navScope.type === 'friend' && activeScopeData.friend && (
            <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <MemberAvatar member={activeScopeData.friend} size="lg" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">{activeScopeData.friend.name}</h3>
                  <p className="text-xs text-slate-500">
                    Direct 1-on-1 ledger with {getMemberName(activeUserId)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const directNet = activeUserMetrics.netCents;
                    setSettleModalData({
                      fromId: directNet < 0 ? activeUserId : activeScopeData.friend.id,
                      toId: directNet < 0 ? activeScopeData.friend.id : activeUserId,
                      amountCents: Math.abs(directNet),
                      scopeType: 'friend',
                      groupId: '',
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" /> Settle 1-on-1
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteFriendConfirmId(activeScopeData.friend.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove Friend
                </button>
              </div>
            </section>
          )}

          {/* KPI Summary Cards */}
          {showAnalyticsSections && (
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-5 shadow-2xs">
                <div className="text-[11px] sm:text-xs font-medium text-slate-500">Total Spend</div>
                <div className="text-lg sm:text-2xl font-bold text-slate-900 mt-1 truncate">
                  {formatMoney(activeUserMetrics.totalSpendCents, ledger.currency)}
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-400 mt-1">
                  Across {activeScopeData.expenses.length} bill(s)
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-5 shadow-2xs">
                <div className="text-[11px] sm:text-xs font-medium text-slate-500">Owed To You</div>
                <div className="text-lg sm:text-2xl font-bold text-emerald-600 mt-1 truncate">
                  {formatMoney(activeUserMetrics.owedToYouCents, ledger.currency)}
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-400 mt-1">Incoming transfers</div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-5 shadow-2xs">
                <div className="text-[11px] sm:text-xs font-medium text-slate-500">You Owe</div>
                <div className="text-lg sm:text-2xl font-bold text-rose-600 mt-1 truncate">
                  {formatMoney(activeUserMetrics.youOweCents, ledger.currency)}
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-400 mt-1">Outgoing transfers</div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-5 shadow-2xs">
                <div className="text-[11px] sm:text-xs font-medium text-slate-500">Net Balance</div>
                <div
                  className={`text-lg sm:text-2xl font-bold mt-1 truncate ${
                    activeUserMetrics.netCents > 0
                      ? 'text-emerald-600'
                      : activeUserMetrics.netCents < 0
                        ? 'text-rose-600'
                        : 'text-slate-900'
                  }`}
                >
                  {activeUserMetrics.netCents === 0
                    ? formatMoney(0, ledger.currency)
                    : formatMoney(activeUserMetrics.netCents, ledger.currency, { showPlus: true })}
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-400 mt-1">
                  {activeUserMetrics.netCents > 0
                    ? 'Net creditor'
                    : activeUserMetrics.netCents < 0
                      ? 'Net debtor'
                      : 'All settled up'}
                </div>
              </div>
            </section>
          )}

          {/* Settlement Plan & Member Contributions */}
          {showAnalyticsSections && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
              {/* Settlement Plan */}
              <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-600" />
                      Settlement Plan
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {ledger.simplifyDebts
                        ? 'Greedy simplification minimizes payments'
                        : 'Unsimplified bilateral IOUs'}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={ledger.simplifyDebts}
                    onClick={() =>
                      updateLedger((prev) => ({ ...prev, simplifyDebts: !prev.simplifyDebts }))
                    }
                    className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 px-3 py-2 rounded-xl transition"
                  >
                    <span>Simplify Debts</span>
                    <span
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                        ledger.simplifyDebts ? 'bg-emerald-600 justify-end' : 'bg-slate-300 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                    </span>
                  </button>
                </div>

                {analytics.savedCount > 0 && (
                  <div
                    className={`mb-4 px-3.5 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${
                      ledger.simplifyDebts
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}
                  >
                    <Info className="w-4 h-4 shrink-0" />
                    <span>
                      {ledger.simplifyDebts ? (
                        <>
                          Simplified from <strong>{analytics.unsimplifiedTransfers.length}</strong> pairwise IOUs to{' '}
                          <strong>{analytics.simplifiedTransfers.length}</strong> transfers — saving{' '}
                          <strong>{analytics.savedCount}</strong>{' '}
                          {analytics.savedCount === 1 ? 'payment' : 'payments'}!
                        </>
                      ) : (
                        <>
                          Showing <strong>{analytics.unsimplifiedTransfers.length}</strong> unsimplified IOUs. Turn on{' '}
                          <strong>Simplify Debts</strong> to save <strong>{analytics.savedCount}</strong>{' '}
                          {analytics.savedCount === 1 ? 'payment' : 'payments'}.
                        </>
                      )}
                    </span>
                  </div>
                )}

                {analytics.activeTransfers.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center py-6 text-center">
                    <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-semibold text-slate-800">All settled up!</p>
                    <p className="text-xs text-slate-500 mt-0.5">No pending payments in this ledger view.</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {analytics.activeTransfers.map((tr, idx) => {
                      const involvesMe = tr.from === activeUserId || tr.to === activeUserId;
                      return (
                        <div
                          key={`${tr.from}_${tr.to}_${idx}`}
                          className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 ${
                            involvesMe
                              ? 'bg-emerald-50/40 border-emerald-200/80'
                              : 'bg-slate-50/70 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <MemberAvatar member={memberMap[tr.from]} size="sm" />
                            <div className="flex items-center gap-1.5 text-xs sm:text-sm min-w-0 flex-wrap">
                              <span className="font-semibold text-slate-900 truncate">
                                {getMemberName(tr.from)}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="font-semibold text-slate-900 truncate">
                                {getMemberName(tr.to)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 ml-auto">
                            <span className="text-sm font-bold text-slate-900">
                              {formatMoney(tr.amountCents, ledger.currency)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setSettleModalData({
                                  fromId: tr.from,
                                  toId: tr.to,
                                  amountCents: tr.amountCents,
                                  scopeType:
                                    navScope.type === 'group'
                                      ? 'group'
                                      : navScope.type === 'friend'
                                        ? 'friend'
                                        : 'global',
                                  groupId: navScope.type === 'group' ? navScope.id : '',
                                })
                              }
                              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs transition"
                            >
                              Settle Up
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Member Balances & Contributions */}
              <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                      Member Balances & Contributions
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Paid vs. Fair Share comparison
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 text-[11px] font-medium text-slate-500 shrink-0">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> Paid
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500" /> Share
                    </span>
                  </div>
                </div>

                <div className="space-y-4">
                  {activeScopeData.memberIds.map((mId) => {
                    const st = analytics.stats[mId] || {
                      paidCents: 0,
                      shareCents: 0,
                      netCents: 0,
                    };
                    const paidPct = Math.min(100, Math.round((st.paidCents / maxContributionCents) * 100));
                    const sharePct = Math.min(100, Math.round((st.shareCents / maxContributionCents) * 100));
                    const isMe = mId === activeUserId;

                    return (
                      <div key={mId} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <MemberAvatar member={memberMap[mId]} size="sm" />
                            <span className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                              {getMemberName(mId)}
                            </span>
                            {isMe && (
                              <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] font-semibold">
                                Active
                              </span>
                            )}
                          </div>
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${
                              st.netCents > 0
                                ? 'bg-emerald-50 text-emerald-700'
                                : st.netCents < 0
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {st.netCents === 0
                              ? 'Settled'
                              : formatMoney(st.netCents, ledger.currency, { showPlus: true })}
                          </span>
                        </div>

                        <div className="space-y-1 pl-9">
                          <div className="flex items-center gap-2">
                            <span className="w-10 text-[10px] font-medium text-slate-500">Paid</span>
                            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                                style={{ width: `${paidPct}%` }}
                              />
                            </div>
                            <span className="w-16 text-right text-[11px] font-semibold text-slate-700">
                              {formatMoney(st.paidCents, ledger.currency)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="w-10 text-[10px] font-medium text-slate-500">Share</span>
                            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-indigo-500 rounded-full transition-all duration-300"
                                style={{ width: `${sharePct}%` }}
                              />
                            </div>
                            <span className="w-16 text-right text-[11px] font-semibold text-slate-700">
                              {formatMoney(st.shareCents, ledger.currency)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* Searchable Expense & Settlement Ledger */}
          {showLedgerTable && (
            <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    {navScope.type === 'all' ? 'Unified Expense Feed' : 'Expense & Settlement Ledger'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Showing {timelineItems.length} item{timelineItems.length === 1 ? '' : 's'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 sm:flex-initial min-w-[180px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search title, person, group..."
                      className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    aria-label="Filter by category"
                  >
                    <option value="ALL">All Categories</option>
                    {CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>

                  {navScope.type !== 'all' && (
                    <div className="inline-flex rounded-xl border border-slate-200 p-0.5 bg-slate-50 text-xs">
                      {[
                        { id: 'ALL', label: 'All' },
                        { id: 'expenses', label: 'Bills' },
                        { id: 'settlements', label: 'Settled' },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setLedgerTypeFilter(tab.id)}
                          className={`px-2.5 py-1.5 rounded-lg font-medium transition ${
                            ledgerTypeFilter === tab.id
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {timelineItems.length === 0 ? (
                <div className="py-12 px-4 text-center">
                  <Receipt className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  <p className="text-sm font-semibold text-slate-700">No matching transactions</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Add a new expense or adjust your search and category filters.
                  </p>
                  <button
                    type="button"
                    onClick={openNewExpense}
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <Plus className="w-4 h-4" /> Add Expense
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {timelineItems.map(({ kind, item }) => {
                    if (kind === 'settlement') {
                      return (
                        <div
                          key={item.id}
                          className="p-3.5 sm:px-5 flex items-center justify-between gap-3 bg-emerald-50/30 hover:bg-emerald-50/60 transition"
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                              <CheckCircle2 className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                                <span>{getMemberName(item.fromId)}</span>
                                <span className="text-slate-400 font-normal">paid</span>
                                <span>{getMemberName(item.toId)}</span>
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span>{item.date}</span>
                                <span>•</span>
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100/80 text-emerald-800 font-medium text-[11px]">
                                  {item.method}
                                </span>
                                {item.groupId && groupMap[item.groupId] && (
                                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px]">
                                    {groupMap[item.groupId].name}
                                  </span>
                                )}
                                {item.note && <span className="italic">"{item.note}"</span>}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-bold text-emerald-700">
                              {formatMoney(item.amountCents, ledger.currency)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteSettlement(item.id)}
                              className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                              title="Delete settlement"
                              aria-label="Delete settlement"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    }

                    const payerName = getMemberName(item.paidBy);
                    const myShareCents = item.shares?.[activeUserId] || 0;
                    const iPaid = item.paidBy === activeUserId;
                    const scopeLabel =
                      item.scopeType === 'group'
                        ? groupMap[item.groupId]?.name || 'Group'
                        : '1-on-1 Bill';
                    const splitLabel =
                      item.splitMode === 'equal'
                        ? 'Equally'
                        : item.splitMode === 'exact'
                          ? 'Exact'
                          : item.splitMode === 'percent'
                            ? 'Percent'
                            : 'Shares';

                    return (
                      <div
                        key={item.id}
                        className="p-3.5 sm:px-5 flex items-start sm:items-center justify-between gap-3 hover:bg-slate-50/80 transition"
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <MemberAvatar member={memberMap[item.paidBy]} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold text-slate-900 truncate max-w-full">
                                {item.title}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-medium border ${getCategoryStyle(
                                  item.category
                                )}`}
                              >
                                {item.category}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-medium bg-slate-100 text-slate-600">
                                {scopeLabel}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-medium bg-indigo-50 text-indigo-700">
                                {splitLabel}
                              </span>
                            </div>

                            <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>{item.date}</span>
                              <span>•</span>
                              <span>
                                Paid by <strong className="text-slate-700">{payerName}</strong>
                              </span>
                              <span className="hidden sm:inline">•</span>
                              <span className="w-full sm:w-auto text-[11px] text-slate-400 sm:text-slate-500">
                                Split ({Object.keys(item.shares || {}).length}):{' '}
                                {Object.entries(item.shares || {})
                                  .map(
                                    ([id, sc]) =>
                                      `${getMemberName(id).split(' ')[0]} ${formatMoney(sc, ledger.currency)}`
                                  )
                                  .join(', ')}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-sm font-bold text-slate-900">
                              {formatMoney(item.amountCents, ledger.currency)}
                            </div>
                            <div
                              className={`text-[11px] font-semibold ${
                                iPaid
                                  ? 'text-emerald-600'
                                  : myShareCents > 0
                                    ? 'text-rose-600'
                                    : 'text-slate-400'
                              }`}
                            >
                              {iPaid
                                ? `Lent ${formatMoney(item.amountCents - myShareCents, ledger.currency)}`
                                : myShareCents > 0
                                  ? `Owe ${formatMoney(myShareCents, ledger.currency)}`
                                  : 'Not involved'}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {canEditExpense(item) ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingExpense(item);
                                    setExpenseModalOpen(true);
                                  }}
                                  className="p-2 rounded-xl text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition"
                                  title={`Edit ${item.title}`}
                                  aria-label={`Edit ${item.title}`}
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteExpense(item.id)}
                                  className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                                  title={`Delete ${item.title}`}
                                  aria-label={`Delete ${item.title}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            ) : (
                              <span
                                className="px-2 text-[10px] font-medium text-slate-400"
                                title={item.createdBy ? 'Created by another account' : 'Legacy expense; creator not recorded'}
                              >
                                Read only
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </main>
      </div>

      {/* ======================================================================
          Native Mobile Bottom Navigation Bar (< lg)
         ====================================================================== */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
      >
        <div className="grid grid-cols-5 items-center h-16 px-1">
          <button
            type="button"
            onClick={() => setNavScope({ type: 'dashboard', id: null })}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition ${
              navScope.type === 'dashboard' ? 'text-emerald-600' : 'text-slate-500'
            }`}
          >
            <Layers className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Home</span>
          </button>

          <button
            type="button"
            onClick={() => setNavScope({ type: 'groups', id: null })}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition ${
              navScope.type === 'groups' || navScope.type === 'group'
                ? 'text-emerald-600'
                : 'text-slate-500'
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Groups</span>
          </button>

          {/* Elevated Center Add Expense FAB */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={openNewExpense}
              disabled={ledger.members.length < 2}
              aria-label="Add Expense"
              className="-mt-5 w-13 h-13 rounded-2xl bg-emerald-600 active:scale-95 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-600/35 flex items-center justify-center transition disabled:opacity-40"
            >
              <Plus className="w-6 h-6" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setNavScope({ type: 'friends', id: null })}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition ${
              navScope.type === 'friends' || navScope.type === 'friend'
                ? 'text-emerald-600'
                : 'text-slate-500'
            }`}
          >
            <UserCheck className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Friends</span>
          </button>

          <button
            type="button"
            onClick={() => setNavScope({ type: 'all', id: null })}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition ${
              navScope.type === 'all' ? 'text-emerald-600' : 'text-slate-500'
            }`}
          >
            <Receipt className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Feed</span>
          </button>
        </div>
      </nav>

      {/* ======================================================================
          Modals (Bottom-Sheet on Mobile, Centered Card on Desktop)
         ====================================================================== */}

      {expenseModalOpen && (
        <AddExpenseModal
          ledger={ledger}
          activeUserId={activeUserId}
          defaultScope={navScope}
          editingExpense={editingExpense}
          onCreateGroupInline={handleCreateQuickGroup}
          onClose={() => {
            setExpenseModalOpen(false);
            setEditingExpense(null);
          }}
          onSave={(savedExpense) => {
            const expense = storageMode === 'netlify-blobs'
              ? { ...savedExpense, createdBy: editingExpense?.createdBy || authUser?.id }
              : savedExpense;
            let updated;
            if (editingExpense) {
              updated = updateLedger((prev) => ({
                ...prev,
                expenses: prev.expenses.map((e) =>
                  e.id === expense.id ? expense : e
                ),
              }));
              if (updated) showToast(`Updated "${expense.title}"`);
            } else {
              updated = updateLedger((prev) => ({
                ...prev,
                expenses: [expense, ...prev.expenses],
              }));
              if (updated) showToast(`Added "${expense.title}"`);
            }
            if (!updated) return;
            setExpenseModalOpen(false);
            setEditingExpense(null);
          }}
        />
      )}

      {settleModalData && (
        <SettleUpModal
          ledger={ledger}
          initialData={settleModalData}
          onClose={() => setSettleModalData(null)}
          onSave={(settlement) => {
            updateLedger((prev) => ({
              ...prev,
              settlements: [settlement, ...prev.settlements],
            }));
            setSettleModalData(null);
            showToast('Settlement recorded');
          }}
        />
      )}

      {groupModalOpen && (
        <CreateGroupModal
          members={ledger.members}
          activeUserId={activeUserId}
          onClose={() => setGroupModalOpen(false)}
          onCreate={(grp, newlyCreatedMembers) => {
            handleCreateQuickGroup(grp, newlyCreatedMembers);
            setGroupModalOpen(false);
            setNavScope({ type: 'group', id: grp.id });
          }}
        />
      )}

      {addMemberToGroupId && groupMap[addMemberToGroupId] && (
        <AddGroupMemberModal
          group={groupMap[addMemberToGroupId]}
          allMembers={ledger.members}
          onClose={() => setAddMemberToGroupId(null)}
          onAddExisting={(memberId) => {
            updateLedger((prev) => ({
              ...prev,
              groups: prev.groups.map((g) =>
                g.id === addMemberToGroupId && !g.memberIds.includes(memberId)
                  ? { ...g, memberIds: [...g.memberIds, memberId] }
                  : g
              ),
            }));
            setAddMemberToGroupId(null);
            showToast(`Added ${getMemberName(memberId)} to group`);
          }}
          onCreateAndAdd={(name) => {
            const newMember = {
              id: generateId('m'),
              name: name.trim(),
              colorIdx: ledger.members.length % AVATAR_COLORS.length,
            };
            updateLedger((prev) => ({
              ...prev,
              members: [...prev.members, newMember],
              groups: prev.groups.map((g) =>
                g.id === addMemberToGroupId
                  ? { ...g, memberIds: [...g.memberIds, newMember.id] }
                  : g
              ),
            }));
            setAddMemberToGroupId(null);
            showToast(`Added ${newMember.name} to group`);
          }}
        />
      )}

      {deleteGroupConfirmId && groupMap[deleteGroupConfirmId] && (
        <ConfirmDeleteGroupModal
          group={groupMap[deleteGroupConfirmId]}
          expenseCount={
            ledger.expenses.filter(
              (e) => e.scopeType === 'group' && e.groupId === deleteGroupConfirmId
            ).length
          }
          settlementCount={
            ledger.settlements.filter(
              (s) => s.scopeType === 'group' && s.groupId === deleteGroupConfirmId
            ).length
          }
          onClose={() => setDeleteGroupConfirmId(null)}
          onConfirm={() => handleConfirmDeleteGroup(deleteGroupConfirmId)}
        />
      )}

      {friendModalOpen && (
        <AddFriendModal
          existingMembers={ledger.members}
          onClose={() => setFriendModalOpen(false)}
          onAdd={(name) => {
            const newFriend = {
              id: generateId('m'),
              name: name.trim(),
              colorIdx: ledger.members.length % AVATAR_COLORS.length,
            };
            updateLedger((prev) => ({
              ...prev,
              members: [...prev.members, newFriend],
            }));
            setFriendModalOpen(false);
            setNavScope({ type: 'friend', id: newFriend.id });
            showToast(`Added friend "${newFriend.name}"`);
          }}
        />
      )}

      {deleteFriendConfirmId && memberMap[deleteFriendConfirmId] && (
        <ConfirmDeleteFriendModal
          friend={memberMap[deleteFriendConfirmId]}
          globalNetCents={globalAnalytics.stats[deleteFriendConfirmId]?.netCents || 0}
          currency={ledger.currency}
          affectedGroups={ledger.groups.filter((g) =>
            g.memberIds.includes(deleteFriendConfirmId)
          )}
          affectedTxCount={
            ledger.expenses.filter(
              (e) =>
                e.paidBy === deleteFriendConfirmId ||
                Object.prototype.hasOwnProperty.call(e.shares || {}, deleteFriendConfirmId)
            ).length +
            ledger.settlements.filter(
              (s) => s.fromId === deleteFriendConfirmId || s.toId === deleteFriendConfirmId
            ).length
          }
          onClose={() => setDeleteFriendConfirmId(null)}
          onConfirm={() => handleConfirmDeleteFriend(deleteFriendConfirmId)}
        />
      )}

      {clearExpensesModalOpen && (
        <ConfirmModal
          title="Clear All Expenses?"
          message={`This will permanently remove all ${ledger.expenses.length} expenses and ${ledger.settlements.length} settlements across every group and friend ledger, resetting all balances to ${formatMoney(0, ledger.currency)}. Groups and friends will be kept.`}
          confirmLabel="Clear All Expenses"
          tone="danger"
          onClose={() => setClearExpensesModalOpen(false)}
          onConfirm={handleClearAllExpenses}
        />
      )}

      {shareModalOpen && (
        <LedgerDataModal
          ledger={ledger}
          activeUserId={activeUserId}
          storageStatus={storageStatus}
          storageError={storageError}
          storageMode={storageMode}
          onChangePerspective={(id) => {
            setActiveUserId(id);
            showToast(`Viewing ledger as ${getMemberName(id)}`);
          }}
          onImportSnapshot={(importedLedger) => {
            updateLedger(normalizeLedger(importedLedger));
            showToast('Imported ledger snapshot');
          }}
          onCopyToast={(msg, tone) => showToast(msg, tone)}
          onClose={() => setShareModalOpen(false)}
        />
      )}

      {authModalOpen && storageMode === 'netlify-blobs' && (
        <EmailSignInModal onClose={() => setAuthModalOpen(false)} />
      )}

      {storageStatus === 'loading' && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/40 p-4" role="status">
          <div className="rounded-2xl bg-white px-5 py-4 shadow-xl text-sm font-semibold text-slate-800">
            Loading saved ledger...
          </div>
        </div>
      )}

      {/* Toast Notification (Positioned above mobile bottom tab bar) */}
      {toast && (
        <div
          className={`fixed bottom-20 lg:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2 transition-all ${
            toast.tone === 'error'
              ? 'bg-rose-600 text-white'
              : 'bg-slate-900 text-white'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span className="truncate">{toast.message}</span>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   Add Expense Modal (Always-working Group Tab w/ Inline Group Creation + 4 Splits)
   ============================================================================ */

function AddExpenseModal({
  ledger,
  activeUserId,
  defaultScope,
  editingExpense,
  onCreateGroupInline,
  onClose,
  onSave,
}) {
  const isEditing = Boolean(editingExpense);
  const origParticipants = useMemo(() => {
    if (!editingExpense) return [];
    return Array.from(
      new Set(
        [
          ...(editingExpense.friendIds || []),
          editingExpense.paidBy,
          ...Object.keys(editingExpense.shares || {}),
        ].filter(Boolean)
      )
    );
  }, [editingExpense]);

  const initialScopeType = editingExpense
    ? editingExpense.scopeType === 'friend'
      ? 'friend'
      : 'group'
    : defaultScope.type === 'group' || defaultScope.type === 'groups'
      ? 'group'
      : defaultScope.type === 'friend' || ledger.groups.length === 0
        ? 'friend'
        : 'group';

  const initialGroupId = editingExpense?.groupId
    ? editingExpense.groupId
    : defaultScope.type === 'group' && defaultScope.id
      ? defaultScope.id
      : ledger.groups[0]?.id || '';

  const otherMembers = ledger.members.filter((m) => m.id !== activeUserId);
  const initialFriendId =
    editingExpense?.scopeType === 'friend'
      ? origParticipants.find((id) => id !== activeUserId) || otherMembers[0]?.id || ''
      : defaultScope.type === 'friend' && defaultScope.id && defaultScope.id !== activeUserId
        ? defaultScope.id
        : otherMembers[0]?.id || '';

  const [scopeType, setScopeType] = useState(initialScopeType);
  const [groupId, setGroupId] = useState(initialGroupId);
  const [creatingGroupInline, setCreatingGroupInline] = useState(false);
  const [quickGrpName, setQuickGrpName] = useState('');
  const [quickGrpType, setQuickGrpType] = useState('Apartment');
  const [quickGrpMemberIds, setQuickGrpMemberIds] = useState(() => {
    const base = [activeUserId];
    ledger.members.forEach((m) => {
      if (m.id !== activeUserId && base.length < 3) base.push(m.id);
    });
    return base;
  });

  const [friendId, setFriendId] = useState(initialFriendId);
  const [title, setTitle] = useState(editingExpense?.title || '');
  const [amountInput, setAmountInput] = useState(() => {
    if (!editingExpense) return '';
    const c = Number(editingExpense.amountCents) || 0;
    return c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2);
  });
  const [category, setCategory] = useState(editingExpense?.category || 'General');
  const [date, setDate] = useState(editingExpense?.date || todayISO());
  const [paidBy, setPaidBy] = useState(editingExpense?.paidBy || activeUserId);
  const [splitMode, setSplitMode] = useState(editingExpense?.splitMode || 'equal');

  // If user switches to Group tab and no groups exist yet, open inline group builder automatically
  useEffect(() => {
    if (scopeType === 'group' && ledger.groups.length === 0) {
      setCreatingGroupInline(true);
    } else if (scopeType === 'group' && !groupId && ledger.groups.length > 0) {
      setGroupId(ledger.groups[0].id);
    }
  }, [scopeType, ledger.groups, groupId]);

  const participants = useMemo(() => {
    if (scopeType === 'group') {
      const grp = ledger.groups.find((g) => g.id === groupId);
      if (!grp) return [];
      return grp.memberIds
        .map((id) => ledger.members.find((m) => m.id === id))
        .filter(Boolean);
    }
    const me = ledger.members.find((m) => m.id === activeUserId);
    const fr = ledger.members.find((m) => m.id === friendId);
    return [me, fr].filter(Boolean);
  }, [scopeType, groupId, friendId, ledger.groups, ledger.members, activeUserId]);

  const [selectedEqualIds, setSelectedEqualIds] = useState([]);
  const [exactInputs, setExactInputs] = useState({});
  const [percentInputs, setPercentInputs] = useState({});
  const [shareInputs, setShareInputs] = useState({});
  const [errorMsg, setErrorMsg] = useState('');
  const hydratedEditRef = useRef(false);

  const participantKey = useMemo(
    () => participants.map((p) => p.id).join(','),
    [participants]
  );

  useEffect(() => {
    const ids = participants.map((p) => p.id);

    if (editingExpense && !hydratedEditRef.current && ids.length > 0) {
      hydratedEditRef.current = true;
      const existingShares = editingExpense.shares || {};
      const includedIds = ids.filter((id) => (existingShares[id] || 0) > 0);
      setSelectedEqualIds(includedIds.length > 0 ? includedIds : ids);

      const exactInit = {};
      const pctInit = {};
      const shareInit = {};
      const total = Number(editingExpense.amountCents) || 0;
      const positiveShares = Object.values(existingShares).filter((v) => v > 0);
      const minShare = positiveShares.length > 0 ? Math.min(...positiveShares) : 1;

      ids.forEach((id) => {
        const sc = Number(existingShares[id]) || 0;
        exactInit[id] = sc > 0 ? (sc / 100).toFixed(2) : '0.00';
        pctInit[id] =
          editingExpense.splitMeta?.percentInputs?.[id] ??
          (total > 0 ? ((sc / total) * 100).toFixed(2) : '0');
        shareInit[id] =
          editingExpense.splitMeta?.shareInputs?.[id] ??
          (sc > 0 && minShare > 0 ? String(Number((sc / minShare).toFixed(2))) : '0');
      });

      setExactInputs(exactInit);
      setPercentInputs(pctInit);
      setShareInputs(shareInit);
      setPaidBy(ids.includes(editingExpense.paidBy) ? editingExpense.paidBy : ids[0] || '');
      return;
    }

    setSelectedEqualIds(ids);

    const exactInit = {};
    const pctInit = {};
    const shareInit = {};
    const equalPct = ids.length > 0 ? (100 / ids.length).toFixed(2) : '0';
    ids.forEach((id, idx) => {
      exactInit[id] = '';
      if (ids.length > 0 && idx === ids.length - 1) {
        const sumPrev = Number(equalPct) * (ids.length - 1);
        pctInit[id] = (100 - sumPrev).toFixed(2);
      } else {
        pctInit[id] = equalPct;
      }
      shareInit[id] = '1';
    });
    setExactInputs(exactInit);
    setPercentInputs(pctInit);
    setShareInputs(shareInit);

    setPaidBy((prev) => (ids.includes(prev) ? prev : ids[0] || ''));
  }, [participantKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const totalCents = toCents(amountInput);

  const splitEvaluation = useMemo(() => {
    if (totalCents <= 0) {
      return { valid: false, reason: 'Enter an amount greater than 0.', shares: {} };
    }
    if (participants.length < 2) {
      return { valid: false, reason: 'At least 2 participants are required.', shares: {} };
    }

    if (splitMode === 'equal') {
      if (selectedEqualIds.length === 0) {
        return { valid: false, reason: 'Select at least one person to split with.', shares: {} };
      }
      return {
        valid: true,
        shares: splitEquallyCents(totalCents, selectedEqualIds),
      };
    }

    if (splitMode === 'exact') {
      const shares = {};
      let assignedCents = 0;
      participants.forEach((p) => {
        const c = toCents(exactInputs[p.id] || 0);
        if (c > 0) shares[p.id] = c;
        assignedCents += c;
      });
      const diffCents = totalCents - assignedCents;
      if (diffCents !== 0) {
        const label =
          diffCents > 0
            ? `${formatMoneyExact(diffCents, ledger.currency)} remaining to assign`
            : `${formatMoneyExact(Math.abs(diffCents), ledger.currency)} over-assigned`;
        return { valid: false, reason: label, shares, diffCents };
      }
      return { valid: true, shares, diffCents: 0 };
    }

    if (splitMode === 'percent') {
      const entries = participants.map((p) => ({
        memberId: p.id,
        weight: Math.max(0, Number(percentInputs[p.id]) || 0),
      }));
      const totalPct = entries.reduce((s, e) => s + e.weight, 0);
      const diffPct = 100 - totalPct;
      const shares = allocateByWeights(totalCents, entries);
      if (Math.abs(diffPct) > 0.05) {
        const label =
          diffPct > 0
            ? `${diffPct.toFixed(2)}% remaining`
            : `${Math.abs(diffPct).toFixed(2)}% over 100%`;
        return { valid: false, reason: label, shares, diffPct };
      }
      return { valid: true, shares, diffPct: 0 };
    }

    const entries = participants.map((p) => ({
      memberId: p.id,
      weight: Math.max(0, Number(shareInputs[p.id]) || 0),
    }));
    const totalWeight = entries.reduce((s, e) => s + e.weight, 0);
    if (totalWeight <= 0) {
      return { valid: false, reason: 'Total shares must be greater than 0.', shares: {} };
    }
    return {
      valid: true,
      shares: allocateByWeights(totalCents, entries),
      totalWeight,
    };
  }, [
    totalCents,
    participants,
    splitMode,
    selectedEqualIds,
    exactInputs,
    percentInputs,
    shareInputs,
    ledger.currency,
  ]);

  const handleCreateInlineGroup = () => {
    if (!quickGrpName.trim()) {
      setErrorMsg('Enter a group name first.');
      return;
    }
    if (quickGrpMemberIds.length < 2) {
      setErrorMsg('Select at least 2 members for the group.');
      return;
    }
    const newGrp = {
      id: generateId('g'),
      name: quickGrpName.trim(),
      type: quickGrpType,
      memberIds: quickGrpMemberIds,
    };
    onCreateGroupInline(newGrp, []);
    setGroupId(newGrp.id);
    setCreatingGroupInline(false);
    setQuickGrpName('');
    setErrorMsg('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (scopeType === 'group' && (!groupId || creatingGroupInline)) {
      setErrorMsg('Create or select a group before saving.');
      return;
    }
    if (!title.trim()) {
      setErrorMsg('Please enter an expense description.');
      return;
    }
    if (!splitEvaluation.valid) {
      setErrorMsg(splitEvaluation.reason || 'Fix split values before saving.');
      return;
    }

    onSave({
      id: editingExpense?.id || generateId('exp'),
      title: title.trim(),
      amountCents: totalCents,
      category,
      date,
      paidBy,
      splitMode,
      splitMeta: { percentInputs, shareInputs },
      shares: splitEvaluation.shares,
      scopeType,
      groupId: scopeType === 'group' ? groupId : undefined,
      friendIds: scopeType === 'friend' ? [activeUserId, friendId] : undefined,
      createdAt: editingExpense?.createdAt || Date.now(),
      updatedAt: Date.now(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-xl max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mt-2.5 sm:hidden shrink-0" />
        <div className="px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h3 className="text-base font-bold text-slate-900">
            {isEditing ? 'Edit Shared Expense' : 'Add Shared Expense'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 pb-safe">
          {/* Scope Switcher: Group vs 1-on-1 (NEVER disabled) */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
            <button
              type="button"
              onClick={() => {
                setScopeType('group');
                setErrorMsg('');
              }}
              className={`py-2.5 sm:py-2 rounded-lg text-xs font-semibold transition ${
                scopeType === 'group'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Group Expense
            </button>
            <button
              type="button"
              disabled={otherMembers.length === 0}
              onClick={() => {
                setScopeType('friend');
                setCreatingGroupInline(false);
                setErrorMsg('');
              }}
              className={`py-2.5 sm:py-2 rounded-lg text-xs font-semibold transition ${
                scopeType === 'friend'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 disabled:opacity-40'
              }`}
            >
              1-on-1 Friend Bill
            </button>
          </div>

          {/* Target Group Selector OR Inline Group Creator */}
          {scopeType === 'group' ? (
            creatingGroupInline ? (
              <div className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                    <FolderPlus className="w-4 h-4 text-emerald-600" />
                    Create Group & Split Bill
                  </span>
                  {ledger.groups.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCreatingGroupInline(false)}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  value={quickGrpName}
                  onChange={(e) => {
                    setQuickGrpName(e.target.value);
                    setErrorMsg('');
                  }}
                  placeholder="Group name (e.g. Flatmates, Goa Trip)"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />

                <div className="grid grid-cols-3 gap-2">
                  {GROUP_TYPES.map((gt) => {
                    const Icon = gt.icon;
                    return (
                      <button
                        key={gt.id}
                        type="button"
                        onClick={() => setQuickGrpType(gt.id)}
                        className={`flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-semibold ${
                          quickGrpType === gt.id
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{gt.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {ledger.members.map((m) => {
                    const selected = quickGrpMemberIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setQuickGrpMemberIds((prev) =>
                            prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition ${
                          selected
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3" />}
                        <span>{m.name}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleCreateInlineGroup}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  Create Group & Continue
                </button>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">Group</label>
                  <button
                    type="button"
                    onClick={() => setCreatingGroupInline(true)}
                    className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> New Group
                  </button>
                </div>
                <select
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {ledger.groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.type} • {g.memberIds.length} members)
                    </option>
                  ))}
                </select>
              </div>
            )
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Split With Friend</label>
              <select
                value={friendId}
                onChange={(e) => setFriendId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {otherMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Description & Amount */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="e.g. Dinner, Electricity Bill"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Total Amount ({CURRENCIES[ledger.currency]?.symbol})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="0.00"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>
          </div>

          {/* Paid By, Category, Date */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Paid By</label>
              <select
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {participants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* 4 Split Modes */}
          {participants.length >= 2 && (
            <div className="border border-slate-200 rounded-2xl p-3.5 bg-slate-50/70 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600" /> Split Method
                </span>
                {totalCents > 0 && (
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      splitEvaluation.valid
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {splitEvaluation.valid ? 'Balanced' : splitEvaluation.reason}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { id: 'equal', label: 'Equally' },
                  { id: 'exact', label: 'Exact' },
                  { id: 'percent', label: '%' },
                  { id: 'shares', label: 'Shares (x)' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSplitMode(m.id)}
                    className={`py-2 sm:py-1.5 px-2 rounded-xl text-xs font-semibold transition border ${
                      splitMode === m.id
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {participants.map((p) => {
                  const previewCents = splitEvaluation.shares?.[p.id] || 0;
                  const checked = selectedEqualIds.includes(p.id);

                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 bg-white px-3 py-2.5 rounded-xl border border-slate-200"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {splitMode === 'equal' && (
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedEqualIds((prev) =>
                                prev.includes(p.id)
                                  ? prev.filter((id) => id !== p.id)
                                  : [...prev, p.id]
                              )
                            }
                            className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                          />
                        )}
                        <MemberAvatar member={p} size="sm" />
                        <span className="text-xs font-semibold text-slate-800 truncate">
                          {p.name}
                        </span>
                      </div>

                      {splitMode === 'equal' && (
                        <span className="text-xs font-bold text-slate-700">
                          {checked ? formatMoneyExact(previewCents, ledger.currency) : formatMoneyExact(0, ledger.currency)}
                        </span>
                      )}

                      {splitMode === 'exact' && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-slate-400">
                            {CURRENCIES[ledger.currency]?.symbol}
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            inputMode="decimal"
                            value={exactInputs[p.id] ?? ''}
                            onChange={(e) =>
                              setExactInputs((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            placeholder="0.00"
                            className="w-24 px-2 py-1.5 rounded-lg border border-slate-200 text-base sm:text-xs text-right font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      )}

                      {splitMode === 'percent' && (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-slate-500">
                            {totalCents > 0 ? formatMoneyExact(previewCents, ledger.currency) : ''}
                          </span>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="100"
                              inputMode="decimal"
                              value={percentInputs[p.id] ?? ''}
                              onChange={(e) =>
                                setPercentInputs((prev) => ({ ...prev, [p.id]: e.target.value }))
                              }
                              className="w-16 px-2 py-1.5 rounded-lg border border-slate-200 text-base sm:text-xs text-right font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                            <span className="text-xs text-slate-500">%</span>
                          </div>
                        </div>
                      )}

                      {splitMode === 'shares' && (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-slate-500">
                            {totalCents > 0 ? formatMoneyExact(previewCents, ledger.currency) : ''}
                          </span>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              inputMode="decimal"
                              value={shareInputs[p.id] ?? '1'}
                              onChange={(e) =>
                                setShareInputs((prev) => ({ ...prev, [p.id]: e.target.value }))
                              }
                              className="w-16 px-2 py-1.5 rounded-lg border border-slate-200 text-base sm:text-xs text-right font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                            <span className="text-xs text-slate-500 font-medium">x</span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
            >
              {isEditing ? 'Update Expense' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ============================================================================
   Settle Up Modal
   ============================================================================ */

function SettleUpModal({ ledger, initialData, onClose, onSave }) {
  const [fromId, setFromId] = useState(initialData.fromId || ledger.members[0]?.id || '');
  const [toId, setToId] = useState(
    initialData.toId ||
      ledger.members.find((m) => m.id !== initialData.fromId)?.id ||
      ''
  );
  const [amountInput, setAmountInput] = useState(
    initialData.amountCents > 0 ? (initialData.amountCents / 100).toFixed(2) : ''
  );
  const [method, setMethod] = useState(PAYMENT_METHODS[0].id);
  const [scopeType, setScopeType] = useState(initialData.scopeType || 'global');
  const [groupId, setGroupId] = useState(initialData.groupId || ledger.groups[0]?.id || '');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    const cents = toCents(amountInput);
    if (!fromId || !toId || fromId === toId) {
      setError('Select two different members for the settlement.');
      return;
    }
    if (cents <= 0) {
      setError('Enter a valid settlement amount greater than 0.');
      return;
    }
    onSave({
      id: generateId('stl'),
      fromId,
      toId,
      amountCents: cents,
      method,
      note: note.trim(),
      date,
      scopeType,
      groupId: scopeType === 'group' ? groupId : undefined,
      createdAt: Date.now(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mt-2.5 sm:hidden shrink-0" />
        <div className="px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h3 className="text-base font-bold text-slate-900">Record Settlement</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 pb-safe">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payer (From)</label>
              <select
                value={fromId}
                onChange={(e) => setFromId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {ledger.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Recipient (To)</label>
              <select
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {ledger.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Amount ({CURRENCIES[ledger.currency]?.symbol})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Payment Method</label>
            <div className="grid grid-cols-2 gap-2">
              {PAYMENT_METHODS.map((pm) => {
                const Icon = pm.icon;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setMethod(pm.id)}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium text-left transition ${
                      method === pm.id
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-800 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{pm.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ledger Scope</label>
              <select
                value={scopeType}
                onChange={(e) => setScopeType(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs bg-white"
              >
                <option value="global">Overall Ledger</option>
                {ledger.groups.length > 0 && <option value="group">Specific Group</option>}
                <option value="friend">1-on-1 Direct</option>
              </select>
            </div>
            {scopeType === 'group' && ledger.groups.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Group</label>
                <select
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs bg-white"
                >
                  {ledger.groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Note (Optional)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. GPay ref #4821"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {error && <p className="text-xs font-medium text-rose-600">{error}</p>}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
            >
              Record Payment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ============================================================================
   Create Group, Add Member, Add Friend & Confirmation Modals
   ============================================================================ */

function CreateGroupModal({ members, activeUserId, onClose, onCreate }) {
  const [name, setName] = useState('');
  const [type, setType] = useState('Apartment');
  const [localNewMembers, setLocalNewMembers] = useState([]);
  const [newFriendInput, setNewFriendInput] = useState('');
  const [selectedIds, setSelectedIds] = useState(() => {
    const initial = [];
    if (activeUserId) initial.push(activeUserId);
    members.forEach((m) => {
      if (m.id !== activeUserId && initial.length < 3) initial.push(m.id);
    });
    return initial;
  });
  const [error, setError] = useState('');

  const allDisplayMembers = useMemo(
    () => [...members, ...localNewMembers],
    [members, localNewMembers]
  );

  const handleQuickAddMember = () => {
    const trimmed = newFriendInput.trim();
    if (!trimmed) return;
    if (allDisplayMembers.some((m) => m.name.toLowerCase() === trimmed.toLowerCase())) {
      setError('Member with that name already exists.');
      return;
    }
    const created = {
      id: generateId('m'),
      name: trimmed,
      colorIdx: allDisplayMembers.length % AVATAR_COLORS.length,
    };
    setLocalNewMembers((prev) => [...prev, created]);
    setSelectedIds((prev) => [...prev, created.id]);
    setNewFriendInput('');
    setError('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter a group name.');
      return;
    }
    if (selectedIds.length < 2) {
      setError('Select at least 2 members.');
      return;
    }
    onCreate(
      {
        id: generateId('g'),
        name: name.trim(),
        type,
        memberIds: selectedIds,
      },
      localNewMembers
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mt-2.5 sm:hidden shrink-0" />
        <div className="px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h3 className="text-base font-bold text-slate-900">Create Shared Group</h3>
          <button type="button" onClick={onClose} className="p-2 rounded-xl text-slate-400 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 pb-safe">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Group Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder="e.g. Koramangala Loft, Manali Trip"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Group Type</label>
            <div className="grid grid-cols-3 gap-2">
              {GROUP_TYPES.map((gt) => {
                const Icon = gt.icon;
                return (
                  <button
                    key={gt.id}
                    type="button"
                    onClick={() => setType(gt.id)}
                    className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl border text-xs font-semibold transition ${
                      type === gt.id
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{gt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Select Members ({selectedIds.length} selected)
            </label>
            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {allDisplayMembers.map((m) => {
                const checked = selectedIds.includes(m.id);
                return (
                  <label
                    key={m.id}
                    className="flex items-center justify-between px-3 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <MemberAvatar member={m} size="sm" />
                      <span>{m.name}</span>
                      {m.id === activeUserId && (
                        <span className="text-[10px] text-emerald-600 font-medium">(Active)</span>
                      )}
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedIds((prev) =>
                          prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                        )
                      }
                      className="w-4 h-4 rounded text-emerald-600"
                    />
                  </label>
                );
              })}
            </div>

            {/* Inline Quick-Add Member inside Group Creation */}
            <div className="flex gap-2 mt-2.5">
              <input
                type="text"
                value={newFriendInput}
                onChange={(e) => setNewFriendInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleQuickAddMember();
                  }
                }}
                placeholder="Add another person by name..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={handleQuickAddMember}
                disabled={!newFriendInput.trim()}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold disabled:opacity-40"
              >
                + Add
              </button>
            </div>
          </div>

          {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              Create Group
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AddGroupMemberModal({ group, allMembers, onClose, onAddExisting, onCreateAndAdd }) {
  const available = allMembers.filter((m) => !group.memberIds.includes(m.id));
  const [newName, setNewName] = useState('');

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-md overflow-hidden p-5 space-y-4 pb-safe">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto -mt-2 sm:hidden" />
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Add Member to {group.name}</h3>
          <button type="button" onClick={onClose} className="p-2 rounded-xl text-slate-400 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        {available.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600">Existing Friends</div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {available.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onAddExisting(m.id)}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 transition"
                >
                  <span className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <MemberAvatar member={m} size="sm" />
                    {m.name}
                  </span>
                  <Plus className="w-4 h-4 text-emerald-600" />
                </button>
              ))}
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (newName.trim()) onCreateAndAdd(newName);
          }}
          className="space-y-2 border-t border-slate-200 pt-3"
        >
          <label className="block text-xs font-semibold text-slate-600">Or Create New Member</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Friend's name"
              className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40"
            >
              Add
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AddFriendModal({ existingMembers, onClose, onAdd }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a friend name.');
      return;
    }
    if (existingMembers.some((m) => m.name.toLowerCase() === trimmed.toLowerCase())) {
      setError('A member with this name already exists.');
      return;
    }
    onAdd(trimmed);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden p-5 space-y-4 pb-safe">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto -mt-2 sm:hidden" />
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Add Friend</h3>
          <button type="button" onClick={onClose} className="p-2 rounded-xl text-slate-400 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder="e.g. Kabir Sharma"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              autoFocus
              required
            />
          </div>
          {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              Add Friend
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ConfirmDeleteGroupModal({ group, expenseCount, settlementCount, onClose, onConfirm }) {
  const totalTx = expenseCount + settlementCount;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4 pb-safe">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto -mt-2 sm:hidden" />
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Delete "{group.name}"?</h3>
            <p className="text-xs text-slate-600 mt-1">
              Deleting this group will permanently remove <strong>{expenseCount}</strong> expense(s) and{' '}
              <strong>{settlementCount}</strong> settlement(s) ({totalTx} total affected transaction{totalTx === 1 ? '' : 's'}).
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
          >
            Delete Group ({totalTx} Tx)
          </button>
        </div>
      </div>
    </div>
  );
}

function ConfirmDeleteFriendModal({
  friend,
  globalNetCents,
  currency,
  affectedGroups,
  affectedTxCount,
  onClose,
  onConfirm,
}) {
  const isUnsettled = Math.abs(globalNetCents) > 0;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4 pb-safe">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto -mt-2 sm:hidden" />
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Remove {friend.name} Globally?</h3>
            <p className="text-xs text-slate-600 mt-1">
              They will be removed from all <strong>{affectedGroups.length}</strong> shared group(s) and{' '}
              <strong>{affectedTxCount}</strong> associated transaction(s) will be cleaned up.
            </p>
          </div>
        </div>

        {isUnsettled && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Unsettled Balance Warning:</strong> {friend.name} currently has an unsettled global net balance of{' '}
              <strong>{formatMoney(globalNetCents, currency, { showPlus: true })}</strong>. Consider settling up before removing.
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
          >
            Remove Globally
          </button>
        </div>
      </div>
    </div>
  );
}

function ConfirmModal({ title, message, confirmLabel, tone = 'danger', onClose, onConfirm }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4 pb-safe">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto -mt-2 sm:hidden" />
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            <p className="text-xs text-slate-600 mt-1">{message}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2.5 rounded-xl text-white text-xs font-semibold ${
              tone === 'danger' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
