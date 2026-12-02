'use client';
import { useEffect, useState } from 'react';
import { UserCog, KeyRound, MailCheck, Mail } from 'lucide-react';
import { api } from '@/lib/client';
import { PageHeader, Spinner, Alert, StatusBadge } from './ui';
import ChangeEmail from './ChangeEmail';

/** Account page for clients and dieticians: edit details; password changes go through an email link. */
export default function AccountPage({ role }) {
  const [user, setUser] = useState(null);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState(null);
  const [pw, setPw] = useState(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    api('/api/auth/me').then(({ user: u }) => {
      setUser(u);
      setForm({ firstName: u.firstName || u.name?.split(' ')[0] || '', lastName: u.lastName || u.name?.split(' ').slice(1).join(' ') || '', phone: u.phone || '' });
    });
  }, []);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const { user: u } = await api('/api/auth/me', { method: 'PATCH', body: form });
      setUser({ ...user, ...u });
      setMsg({ kind: 'success', text: 'Your details have been saved.' });
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function sendLink() {
    setSending(true);
    setPw(null);
    try {
      const d = await api('/api/account/password-link', { method: 'POST' });
      setPw(d.emailConfigured === false
        ? { kind: 'warn', text: 'Email sending is not set up yet, so the link was printed in the server terminal.' }
        : { kind: 'success', text: `We sent a password-change link to ${d.email}. Open it within 30 minutes to set your new password (check spam too).` });
    } catch (err) {
      setPw({ kind: 'error', text: err.message });
    } finally {
      setSending(false);
    }
  }

  if (!form) return <Spinner />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Account" subtitle="Your personal details and password." />

      <form onSubmit={save} className="card space-y-5 p-6">
        <h2 className="flex items-center gap-2 font-semibold"><UserCog className="h-5 w-5 text-brand-600" /> Personal details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">First name</label><input className="input" required value={form.firstName} onChange={set('firstName')} /></div>
          <div><label className="label">Last name</label><input className="input" required value={form.lastName} onChange={set('lastName')} /></div>
          <div><label className="label">Phone number</label><input className="input" type="tel" required value={form.phone} onChange={set('phone')} placeholder="9876543210" /></div>
          <div>
            <label className="label">Email</label>
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600"><Mail className="h-4 w-4 shrink-0" /><span className="truncate">{user.email}</span></div>
            <p className="hint">Change it in the “Login email” box below.</p>
          </div>
        </div>
        {role === 'provider' && (
          <p className="flex items-center gap-2 text-sm text-slate-600">Account status: <StatusBadge status={user.status} /></p>
        )}
        <Alert kind={msg?.kind}>{msg?.text}</Alert>
        <button className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
      </form>

      <ChangeEmail user={user} onChanged={(u) => setUser({ ...user, ...u, pendingEmail: undefined })} />

      <div className="card space-y-4 p-6">
        <h2 className="flex items-center gap-2 font-semibold"><KeyRound className="h-5 w-5 text-brand-600" /> Password</h2>
        <p className="text-sm text-slate-600">
          For your security, passwords are changed through a link sent to your email (<b>{user.email}</b>). The link works once and expires after 30 minutes.
        </p>
        <Alert kind={pw?.kind}>{pw?.text}</Alert>
        <button onClick={sendLink} disabled={sending} className="btn-secondary"><MailCheck className="h-4 w-4" /> {sending ? 'Sending…' : 'Email me a password-change link'}</button>
      </div>
    </div>
  );
}
