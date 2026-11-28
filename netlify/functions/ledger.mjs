import { getStore } from '@netlify/blobs';
import { createClient } from '@supabase/supabase-js';
import { prepareLedgerWrite } from '../shared/ledgerAuthorization.mjs';
import { removeBuiltInDemoData } from '../../shared/demoData.js';

const STORE_NAME = 'splitease-ledger';
const LEDGER_KEY = 'ledger.json';
const MAX_BODY_BYTES = 5 * 1024 * 1024;

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function isLedger(value) {
  return (
    value &&
    typeof value === 'object' &&
    Array.isArray(value.members) &&
    Array.isArray(value.groups) &&
    Array.isArray(value.expenses) &&
    value.expenses.every((expense) => expense && typeof expense.id === 'string') &&
    Array.isArray(value.settlements)
  );
}

function readBearerToken(request) {
  const authorization = request.headers.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match?.[1] || null;
}

async function getAuthenticatedUser(request) {
  const token = readBearerToken(request);
  if (!token) return null;

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) return null;

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

async function readCurrentLedger(store) {
  return store.getWithMetadata(LEDGER_KEY, {
    type: 'json',
    consistency: 'strong',
  });
}

async function readCleanLedger(store) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const current = await readCurrentLedger(store);
    if (!current || current.data === null || !isLedger(current.data)) return current;

    const cleaned = removeBuiltInDemoData(current.data);
    if (!cleaned.changed) return current;

    const write = await store.setJSON(LEDGER_KEY, cleaned.ledger, {
      onlyIfMatch: current.etag,
    });
    if (write.modified) return { data: cleaned.ledger, etag: write.etag };
  }

  throw new Error('The ledger kept changing while demo entries were being removed.');
}

async function conflictResponse(store, reason) {
  const current = await readCleanLedger(store);
  return jsonResponse(409, {
    error: 'The shared ledger changed on another device. Your changes are being merged.',
    conflictReason: reason,
    ledger: current?.data || null,
    etag: current?.etag || null,
  });
}

export default async function ledgerHandler(request) {
  if (request.method !== 'GET' && request.method !== 'PUT') {
    return jsonResponse(405, { error: 'Method not allowed.' });
  }

  try {
    const store = getStore(STORE_NAME);

    if (request.method === 'GET') {
      const current = await readCleanLedger(store);
      if (current && current.data !== null && !isLedger(current.data)) {
        return jsonResponse(500, { error: 'The saved hosted ledger has an invalid format.' });
      }
      return jsonResponse(200, {
        ledger: current?.data || null,
        storageMode: 'netlify-blobs',
        etag: current?.etag || null,
      });
    }

    const contentLength = Number(request.headers.get('content-length')) || 0;
    if (contentLength > MAX_BODY_BYTES) {
      return jsonResponse(413, { error: 'Ledger data exceeds the 5 MB limit.' });
    }

    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
      return jsonResponse(413, { error: 'Ledger data exceeds the 5 MB limit.' });
    }

    let proposedLedger;
    try {
      proposedLedger = JSON.parse(rawBody);
    } catch {
      return jsonResponse(400, { error: 'Request body must contain valid JSON.' });
    }
    if (!isLedger(proposedLedger)) {
      return jsonResponse(400, {
        error: 'Ledger must include members, groups, expenses, and settlements arrays.',
      });
    }

    const current = await readCleanLedger(store);
    const ifMatch = request.headers.get('x-ledger-if-match');
    const ifNoneMatch = request.headers.get('x-ledger-if-none-match');
    if (current) {
      if (!ifMatch || ifMatch !== current.etag) return conflictResponse(store, 'etag-mismatch');
    } else if (ifMatch || ifNoneMatch !== '*') {
      return jsonResponse(428, { error: 'The ledger version is missing. Refresh and retry.' });
    }

    let authorization = prepareLedgerWrite(current?.data, proposedLedger, null);
    if (authorization.requiresAuth) {
      const supabaseUrl = process.env.SUPABASE_URL;
      const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
      if (!supabaseUrl || !supabaseAnonKey) {
        return jsonResponse(503, { error: 'Email sign-in is not configured on the server.' });
      }

      const user = await getAuthenticatedUser(request);
      if (!user) {
        return jsonResponse(401, { error: 'Sign in with your email to add or edit expenses.' });
      }
      authorization = prepareLedgerWrite(current?.data, proposedLedger, user.id);
    }

    if (authorization.error) {
      return jsonResponse(403, {
        error: authorization.error,
        ledger: current?.data || null,
        etag: current?.etag || null,
      });
    }

    if (authorization.requiresAuth) {
      return jsonResponse(401, { error: 'Sign in with your email to add or edit expenses.' });
    }

    const writeOptions = current ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
    const write = await store.setJSON(LEDGER_KEY, authorization.ledger, writeOptions);
    if (!write.modified) return conflictResponse(store, 'conditional-write-rejected');

    return jsonResponse(200, { saved: true, etag: write.etag });
  } catch (error) {
    console.error('Unable to access the Netlify Blobs ledger:', error);
    return jsonResponse(500, { error: 'Unable to access the hosted ledger.' });
  }
}
