'use client';
import { useState } from 'react';
import { Inbox, Send } from 'lucide-react';
import { api, useLoad, fmtDate } from '@/lib/client';
import { PageHeader, Spinner, Alert, Empty, StatusBadge, Avatar } from '@/components/ui';

// Messages from clients and dieticians, with a reply box
export default function AdminSupportPage() {
  const [status, setStatus] = useState('open');
  const { data, loading, error, reload } = useLoad(`/api/admin/support?status=${status}`);
  const [replies, setReplies] = useState({});
  const [msg, setMsg] = useState(null);

  async function update(id, body) {
    setMsg(null);
    try {
      await api(`/api/admin/support/${id}`, { method: 'PATCH', body });
      setReplies({ ...replies, [id]: '' });
      reload();
    } catch (err) {
      setMsg(err.message);
    }
  }

  return (
    <>
      <PageHeader title="Support inbox" subtitle="Questions from clients and dieticians. Your reply appears on their Support page and is emailed to them." />
      <div className="mb-4 inline-flex rounded-xl bg-white p-1 ring-1 ring-slate-200">
        {[['open', 'Waiting'], ['answered', 'Answered'], ['closed', 'Closed'], ['all', 'All']].map(([k, l]) => (
          <button key={k} onClick={() => setStatus(k)} className={`rounded-lg px-3 py-2 text-sm font-semibold ${status === k ? 'bg-brand-600 text-white' : 'text-slate-500'}`}>{l}</button>
        ))}
      </div>
      <Alert>{error || msg}</Alert>
      {loading ? <Spinner /> : !data?.tickets?.length ? <Empty icon={Inbox} title="No messages here" /> : (
        <div className="space-y-3">
          {data.tickets.map((t) => (
            <div key={t._id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Avatar name={t.user?.name || '?'} size="sm" />
                  <div>
                    <p className="font-semibold">{t.subject}</p>
                    <p className="text-xs text-slate-500">{t.user?.name} · {t.user?.email} · {t.role === 'provider' ? 'Dietician' : 'Client'} · {fmtDate(t.createdAt)}</p>
                  </div>
                </div>
                <StatusBadge status={t.status === 'open' ? 'open' : t.status === 'answered' ? 'resolved' : 'dismissed'} label={{ open: 'Waiting', answered: 'Answered', closed: 'Closed' }[t.status]} />
              </div>
              <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{t.message}</p>
              {t.reply && <p className="mt-3 rounded-xl bg-brand-50 p-3 text-sm text-brand-900"><b>Your reply:</b> {t.reply}</p>}
              <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row">
                <textarea rows={1} className="input" placeholder={t.reply ? 'Send another reply…' : 'Write a reply…'} value={replies[t._id] || ''} onChange={(e) => setReplies({ ...replies, [t._id]: e.target.value })} />
                <div className="flex shrink-0 gap-2">
                  <button className="btn-primary btn-sm" disabled={!replies[t._id]?.trim()} onClick={() => update(t._id, { reply: replies[t._id] })}><Send className="h-3.5 w-3.5" /> Reply</button>
                  {t.status !== 'closed'
                    ? <button className="btn-secondary btn-sm" onClick={() => update(t._id, { status: 'closed' })}>Close</button>
                    : <button className="btn-ghost btn-sm" onClick={() => update(t._id, { status: 'open' })}>Re-open</button>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
