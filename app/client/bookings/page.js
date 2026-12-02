'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CalendarX, ChevronRight, Search } from 'lucide-react';
import { useLoad, inr, fmtDate, fmtTime } from '@/lib/client';
import { PageHeader, StatusBadge, Spinner, Empty, Alert, Avatar } from '@/components/ui';

const TABS = [
  ['upcoming', 'Upcoming', (b) => ['pending_payment', 'requested', 'accepted'].includes(b.status)],
  ['past', 'Completed', (b) => b.status === 'completed'],
  ['closed', 'Cancelled / declined / missed', (b) => ['cancelled', 'rejected', 'missed'].includes(b.status)],
  ['all', 'All', () => true],
];

export default function ClientBookingsPage() {
  const { data, loading, error } = useLoad('/api/bookings');
  const [tab, setTab] = useState('upcoming');
  const all = data?.bookings || [];
  const list = all.filter(TABS.find((t) => t[0] === tab)[2]);

  return (
    <>
      <PageHeader title="My bookings" subtitle="All your appointments, payments and prescriptions."
        action={<Link href="/dieticians" className="btn-primary"><Search className="h-4 w-4" /> Book an expert</Link>} />
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-slate-200">
        {TABS.map(([k, l, f]) => (
          <button key={k} onClick={() => setTab(k)} className={`shrink-0 rounded-lg px-3 py-2 text-sm font-semibold ${tab === k ? 'bg-brand-600 text-white' : 'text-slate-500 hover:text-ink'}`}>
            {l} <span className="opacity-70">({all.filter(f).length})</span>
          </button>
        ))}
      </div>
      <Alert>{error}</Alert>
      {loading ? <Spinner /> : list.length === 0 ? (
        <Empty icon={CalendarX} title="No bookings here" text="Find a dietician and book a session." action={<Link href="/dieticians" className="btn-primary">Find an expert</Link>} />
      ) : (
        <ul className="card divide-y divide-slate-100 overflow-hidden">
          {list.map((b) => (
            <li key={b._id}>
              <Link href={`/client/bookings/${b._id}`} className="flex items-center gap-4 px-5 py-4 transition hover:bg-slate-50">
                <Avatar name={b.provider?.name || '?'} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{b.packageSnapshot?.title}</p>
                  <p className="text-sm text-slate-500">with {b.provider?.name} · {fmtDate(b.date)}, {fmtTime(b.timeSlot)}</p>
                </div>
                <div className="hidden text-right sm:block">
                  <StatusBadge status={b.status} />
                  <p className="mt-1 text-xs text-slate-500">{b.payment?.status === 'free' ? 'Free' : inr(b.payment?.amount)}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
