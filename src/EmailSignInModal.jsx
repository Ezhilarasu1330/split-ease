import React, { useState } from 'react';
import { CheckCircle2, LoaderCircle, Mail, X } from 'lucide-react';
import { supabase } from './supabaseClient.js';

export default function EmailSignInModal({ onClose }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const sendSignInLink = async (event) => {
    event.preventDefault();
    if (!supabase) {
      setError('Email sign-in is not configured for this deployment.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const { error: signInError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: window.location.origin,
          shouldCreateUser: true,
        },
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }
      setSent(true);
    } catch (signInError) {
      setError(signInError.message || 'Unable to send the sign-in link.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="email-sign-in-title"
        className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-md p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="email-sign-in-title" className="text-lg font-bold text-slate-900">
              Sign in to manage expenses
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Use the same email on your phone and laptop. Only you can edit expenses you create.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-2 -mt-2 rounded-xl text-slate-400 hover:bg-slate-100"
            aria-label="Close sign-in dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {sent ? (
          <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <CheckCircle2 className="w-5 h-5 text-emerald-700" />
            <p className="mt-2 text-sm font-semibold text-emerald-900">Check your email</p>
            <p className="mt-1 text-xs text-emerald-800">
              Open the one-time sign-in link on this device to continue.
            </p>
          </div>
        ) : (
          <form onSubmit={sendSignInLink} className="mt-5 space-y-3">
            <label htmlFor="sign-in-email" className="block text-xs font-semibold text-slate-700">
              Email address
            </label>
            <input
              id="sign-in-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-60"
            >
              {busy ? <LoaderCircle className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
              Send one-time sign-in link
            </button>
            {!supabase && (
              <p className="text-xs text-amber-800">
                Configure the Supabase URL and public anon key in this deployment to enable sign-in.
              </p>
            )}
          </form>
        )}
      </section>
    </div>
  );
}
