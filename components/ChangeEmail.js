'use client';
import { useState } from 'react';
import { AtSign, Send, ShieldCheck, X } from 'lucide-react';
import { api } from '@/lib/client';
import { Alert } from './ui';

/**
 * Change of login email for clients and dieticians:
 *  1. enter the new email → a 6-digit code is sent to that NEW address
 *  2. enter the code → the email is changed (the old address gets a notice)
 */
export default function ChangeEmail({ user, onChanged }) {
  const [step, setStep] = useState(user.pendingEmail ? 'code' : 'idle'); // idle | email | code
  const [newEmail, setNewEmail] = useState(user.pendingEmail || '');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState(user.pendingEmail ? { kind: 'info', text: `A code was sent to ${user.pendingEmail}. Enter it below to finish.` } : null);
  const [busy, setBusy] = useState(false);

  async function sendCode(e) {
    e?.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const d = await api('/api/account/email', { method: 'POST', body: { newEmail } });
      setNewEmail(d.pendingEmail);
      setStep('code');
      setCode('');
      setMsg(d.emailConfigured === false
        ? { kind: 'warn', text: 'Email sending is not set up yet, so the code was printed in the server terminal.' }
        : { kind: 'success', text: `We sent a 6-digit code to ${d.pendingEmail}. It expires in 10 minutes (check spam too).` });
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function confirm(e) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const d = await api('/api/account/email', { method: 'PATCH', body: { code } });
      onChanged?.(d.user);
      setStep('idle');
      setCode('');
      setNewEmail('');
      setMsg({ kind: 'success', text: `Done! Your login email is now ${d.user.email}. Use it the next time you log in.` });
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    await api('/api/account/email', { method: 'DELETE' }).catch(() => {});
    setStep('idle');
    setNewEmail('');
    setCode('');
    setMsg(null);
  }

  return (
    <div className="card space-y-4 p-6">
      <h2 className="flex items-center gap-2 font-semibold"><AtSign className="h-5 w-5 text-brand-600" /> Login email</h2>
      <p className="text-sm text-slate-600">Current email: <b>{user.email}</b>. To change it, enter the new email and confirm it with the code we send there.</p>

      {step === 'email' && (
        <form onSubmit={sendCode} className="space-y-3">
          <div>
            <label className="label">New email</label>
            <input className="input" type="email" required autoFocus value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="you@example.com" />
          </div>
          <div className="flex gap-2">
            <button className="btn-primary" disabled={busy}><Send className="h-4 w-4" />{busy ? 'Sending…' : 'Send code'}</button>
            <button type="button" onClick={cancel} className="btn-secondary">Cancel</button>
          </div>
        </form>
      )}

      {step === 'code' && (
        <form onSubmit={confirm} className="space-y-3">
          <div>
            <label className="label">Code sent to {newEmail}</label>
            <input className="input max-w-[14rem] text-center text-lg tracking-[0.4em]" inputMode="numeric" maxLength={6} required autoFocus
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="••••••" />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" disabled={busy || code.length !== 6}><ShieldCheck className="h-4 w-4" />{busy ? 'Checking…' : 'Confirm & change email'}</button>
            <button type="button" onClick={sendCode} disabled={busy} className="btn-secondary">Resend code</button>
            <button type="button" onClick={() => { setStep('email'); setMsg(null); }} className="btn-secondary">Use a different email</button>
            <button type="button" onClick={cancel} className="btn-ghost"><X className="h-4 w-4" />Cancel</button>
          </div>
        </form>
      )}

      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {step === 'idle' && <button onClick={() => { setStep('email'); setMsg(null); }} className="btn-secondary"><AtSign className="h-4 w-4" /> Change email</button>}
    </div>
  );
}
