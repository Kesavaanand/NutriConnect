'use client';
import { useEffect, useState } from 'react';
import { UserCog, KeyRound, ShieldCheck } from 'lucide-react';
import { api, setToken } from '@/lib/client';
import { PageHeader, Spinner, Alert } from '@/components/ui';

// The admin edits name, email and password directly — saved immediately, no email link.
export default function AdminAccountPage() {
  const [form, setForm] = useState(null);
  const [pw, setPw] = useState({ newPassword: '', confirm: '' });
  const [msg, setMsg] = useState(null);
  const [pwMsg, setPwMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/api/auth/me').then(({ user: u }) => setForm({
      firstName: u.firstName || u.name?.split(' ')[0] || '',
      lastName: u.lastName || u.name?.split(' ').slice(1).join(' ') || '',
      email: u.email,
    }));
  }, []);

  async function saveDetails(e) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const d = await api('/api/account/admin', { method: 'PATCH', body: form });
      setToken(d.token);
      setMsg({ kind: 'success', text: 'Details saved. Use the new email next time you log in.' });
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function savePassword(e) {
    e.preventDefault();
    if (pw.newPassword !== pw.confirm) return setPwMsg({ kind: 'error', text: 'The two passwords do not match.' });
    setBusy(true);
    setPwMsg(null);
    try {
      const d = await api('/api/account/admin', { method: 'PATCH', body: { newPassword: pw.newPassword } });
      setToken(d.token);
      setPw({ newPassword: '', confirm: '' });
      setPwMsg({ kind: 'success', text: 'Password changed. Use the new password next time you log in.' });
    } catch (err) {
      setPwMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  if (!form) return <Spinner />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Admin account" subtitle="Change your name, login email and password. Changes apply immediately." />

      <form onSubmit={saveDetails} className="card space-y-5 p-6">
        <h2 className="flex items-center gap-2 font-semibold"><UserCog className="h-5 w-5 text-brand-600" /> Details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">First name</label><input className="input" required value={form.firstName} onChange={set('firstName')} /></div>
          <div><label className="label">Last name</label><input className="input" value={form.lastName} onChange={set('lastName')} /></div>
          <div className="sm:col-span-2"><label className="label">Login email</label><input className="input" type="email" required value={form.email} onChange={set('email')} /></div>
        </div>
        <Alert kind={msg?.kind}>{msg?.text}</Alert>
        <button className="btn-primary" disabled={busy}>Save details</button>
      </form>

      <form onSubmit={savePassword} className="card space-y-5 p-6">
        <h2 className="flex items-center gap-2 font-semibold"><KeyRound className="h-5 w-5 text-brand-600" /> Change password</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">New password</label><input className="input" type="password" required minLength={8} autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} placeholder="At least 8 characters" /></div>
          <div><label className="label">Confirm new password</label><input className="input" type="password" required autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></div>
        </div>
        <Alert kind={pwMsg?.kind}>{pwMsg?.text}</Alert>
        <button className="btn-primary" disabled={busy}>Change password</button>
        <p className="flex items-start gap-2 text-xs text-slate-500"><ShieldCheck className="h-4 w-4 shrink-0" />Use a strong password you don&apos;t use anywhere else — the admin account controls the whole platform.</p>
      </form>
    </div>
  );
}
