import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Copy, Download, FileJson, QrCode, Share2, Upload, UserCheck, X } from 'lucide-react';
import QRCode from 'qrcode';

function encodeBase64Url(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export default function LedgerDataModal({
  ledger,
  activeUserId,
  storageStatus,
  storageError,
  storageMode,
  onChangePerspective,
  onImportSnapshot,
  onCopyToast,
  onClose,
}) {
  const [importError, setImportError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');

  const shareableUrl = useMemo(() => {
    try {
      const base = window.location.href.split('#')[0];
      const params = new URLSearchParams();
      params.set('data', encodeBase64Url(JSON.stringify(ledger)));
      return `${base}#${params.toString()}`;
    } catch {
      return '';
    }
  }, [ledger]);

  useEffect(() => {
    let active = true;
    if (!shareableUrl) {
      setQrDataUrl('');
      return undefined;
    }
    QRCode.toDataURL(shareableUrl, {
      width: 200,
      margin: 2,
      errorCorrectionLevel: 'L',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [shareableUrl]);

  const copyToClipboard = async (value, label) => {
    try {
      await navigator.clipboard.writeText(value);
      onCopyToast(`${label} copied to clipboard`);
    } catch {
      onCopyToast('Select and copy manually (clipboard blocked in iframe)', 'error');
    }
  };

  const handleImport = async (file) => {
    if (!file) return;
    setImportError('');
    try {
      const imported = JSON.parse(await file.text());
      if (!imported || !Array.isArray(imported.members)) {
        throw new Error('The selected file is not a SplitEase ledger.');
      }
      onImportSnapshot(imported);
    } catch (error) {
      setImportError(error.message || 'Invalid JSON backup file.');
    }
  };

  const handleDownload = () => {
    const blob = new Blob([JSON.stringify(ledger, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'splitease-ledger-backup.json';
    anchor.click();
    URL.revokeObjectURL(url);
    onCopyToast('Downloaded ledger JSON backup');
  };

  const statusLabel = {
    loading: 'Loading saved ledger',
    saving: storageMode === 'netlify-blobs' ? 'Saving shared ledger' : 'Writing changes',
    saved: storageMode === 'netlify-blobs' ? 'Saved to shared hosted ledger' : 'Saved to JSON file',
    error: storageMode === 'netlify-blobs' ? 'Hosted ledger unavailable' : 'JSON file unavailable',
  }[storageStatus] || 'JSON file';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mt-2.5 sm:hidden shrink-0" />
        <div className="px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Share2 className="w-4 h-4 text-emerald-600" />
              Ledger & Data
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {storageMode === 'netlify-blobs'
                ? 'Your ledger syncs across devices using shared hosted storage.'
                : <>Your changes are stored automatically in the app&apos;s JSON file.</>}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 pb-safe">
          <section className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-emerald-600" />
                Viewing Ledger As
              </h4>
              <span className="text-[11px] text-slate-500">Personalizes your totals</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ledger.members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => onChangePerspective(member.id)}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold transition ${
                    member.id === activeUserId
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {member.name}
                </button>
              ))}
            </div>
          </section>

          <section className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 space-y-3">
            <div className="flex items-start gap-2">
              <FileJson className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-slate-900">
                  {storageMode === 'netlify-blobs' ? 'Hosted shared JSON storage' : 'Application JSON storage'}
                </h4>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {storageMode === 'netlify-blobs'
                    ? 'Ledger data is stored in Netlify Blobs and shared across browsers and deploys.'
                    : <>Ledger data is read from and written to <code>data/ledger.json</code> automatically.</>}
                </p>
                {storageMode === 'netlify-blobs' && (
                  <p className="text-[11px] text-amber-800 mt-1">
                    Anyone can view this ledger and change its shared groups, friends, and settings. Adding expenses requires email sign-in; only the creator can edit or delete them. Older expenses without a recorded creator are read-only.
                  </p>
                )}
                <p className={`text-[11px] font-semibold mt-1 ${
                  storageStatus === 'error' ? 'text-rose-700' : storageStatus === 'saved' ? 'text-emerald-700' : 'text-amber-700'
                }`}>
                  {storageStatus === 'saved' && <CheckCircle2 className="w-3 h-3 inline mr-1" />}
                  {statusLabel}
                </p>
                {storageError && <p className="text-[11px] text-rose-700 mt-1">{storageError}</p>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" /> Download backup
              </button>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Import JSON
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={(event) => handleImport(event.target.files?.[0])}
                  className="hidden"
                />
              </label>
            </div>
            {importError && <p className="text-xs text-rose-600 font-medium">{importError}</p>}
          </section>

          <section className="p-4 rounded-2xl border border-slate-200 space-y-3">
            <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <QrCode className="w-4 h-4 text-emerald-600" />
              Share a ledger snapshot
            </h4>
            <p className="text-[11px] text-slate-500">
              Sharing opens a copy of the current ledger; it does not sync changes between devices.
            </p>
            {qrDataUrl && (
              <div className="flex flex-col sm:flex-row items-center gap-3 bg-white p-3 rounded-2xl border border-slate-200">
                <img src={qrDataUrl} alt="QR code for the ledger snapshot" className="w-32 h-32 rounded-xl" />
                <p className="text-[11px] text-slate-500">Scan the QR code to open this ledger snapshot.</p>
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={shareableUrl}
                onFocus={(event) => event.target.select()}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-white text-[11px] font-mono text-slate-700"
                aria-label="Shareable ledger URL"
              />
              <button
                type="button"
                onClick={() => copyToClipboard(shareableUrl, 'Shareable URL')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold shrink-0"
              >
                <Copy className="w-3.5 h-3.5" /> Copy
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
