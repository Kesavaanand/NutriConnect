'use client';
import { useState } from 'react';
import { LifeBuoy, Send, MessageSquareReply } from 'lucide-react';
import { api, useLoad, fmtDate } from '@/lib/client';
import { PageHeader, Spinner, Alert, StatusBadge } from './ui';

const TOPICS = {
  client: ['Booking or payment', 'Problem with my dietician', 'Refund', 'Account or login', 'Other'],
  provider: ['My application / documents', 'Suspension or hearing', 'Payments', 'Account or login', 'Other'],
};

/** Support / Contact page for clients and dieticians. Messages go to the admin's Support inbox. */
export default function SupportPage({ role }) {
  const { data, loading, reload } = useLoad('/api/support');
  const [form, setForm] = useState({ topic: TOPICS[role][0], subject: '', message: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  async function send(e) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api('/api/support', { method: 'POST', body: { subject: `${form.topic}: ${form.subject}`, message: form.message } });
      setForm({ ...form, subject: '', message: '' });
      setMsg({ kind: 'success', text: 'Message sent. The NutriConnect team will reply here and by email.' });
      reload();
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Support / Contact" subtitle="Questions, problems or feedback — write to the NutriConnect team." />

      <form onSubmit={send} className="card max-w-2xl space-y-4 p-6">
        <h2 className="flex items-center gap-2 font-semibold"><LifeBuoy className="h-5 w-5 text-brand-600" /> New message</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Topic</label>
            <select className="input" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })}>
              {TOPICS[role].map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div><label className="label">Subject</label><input className="input" required maxLength={120} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Short summary" /></div>
        </div>
        <div><label className="label">Message</label><textarea className="input min-h-[130px]" required minLength={10} maxLength={3000} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Describe your question or problem. Include the booking date if it is about an appointment." /></div>
        <Alert kind={msg?.kind}>{msg?.text}</Alert>
        <button className="btn-primary" disabled={busy}><Send className="h-4 w-4" /> {busy ? 'Sending…' : 'Send message'}</button>
      </form>

      <div className="max-w-2xl">
        <h2 className="mb-3 font-semibold">Your messages</h2>
        {loading ? <Spinner /> : !data?.tickets?.length ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-500">No messages yet.</p>
        ) : (
          <ul className="space-y-3">
            {data.tickets.map((t) => (
              <li key={t._id} className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">{t.subject}</p>
                  <StatusBadge status={t.status === 'answered' ? 'resolved' : t.status === 'closed' ? 'dismissed' : 'pending'} label={{ open: 'Waiting for reply', answered: 'Answered', closed: 'Closed' }[t.status]} />
                </div>
                <p className="mt-1 text-xs text-slate-400">Sent {fmtDate(t.createdAt)}</p>
                <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{t.message}</p>
                {t.reply && (
                  <div className="mt-3 rounded-xl bg-brand-50 p-3 text-sm text-brand-900">
                    <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-700"><MessageSquareReply className="h-3.5 w-3.5" /> NutriConnect team · {fmtDate(t.repliedAt)}</p>
                    <p className="whitespace-pre-line">{t.reply}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
