'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, PlayCircle } from 'lucide-react';
import { formatLeft, formatUntil } from './SessionPanel';

/** Dietician dashboard: today's confirmed sessions with their start windows and a live status. */
export default function TodaySessions({ bookings = [] }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const today = bookings
    .filter((b) => b.window?.dateLabel?.startsWith('Today') && ['accepted', 'completed', 'missed'].includes(b.status))
    .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
  if (!today.length) return null;

  return (
    <div className="card mb-6 overflow-hidden">
      <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 font-semibold">
        <CalendarClock className="h-4 w-4 text-brand-600" /> Today&apos;s sessions · {today[0].window.dateLabel.replace('Today, ', '')}
      </div>
      <ul className="divide-y divide-slate-100">
        {today.map((b) => {
          const start = new Date(b.window.start).getTime();
          const end = new Date(b.window.end).getTime();
          const running = b.session?.activeEnd && new Date(b.session.activeEnd).getTime() > now;
          let badge;
          if (b.status === 'missed') badge = <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">Missed</span>;
          else if (running) badge = <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">Live now</span>;
          else if (b.status === 'completed' || b.session?.used > 0) badge = <span className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700">Done</span>;
          else if (now >= start && now < end) badge = <Link href={`/provider/bookings/${b._id}`} className="btn-danger btn-sm animate-pulse"><PlayCircle className="h-3.5 w-3.5" />Start now · {formatLeft(end - now)} left</Link>;
          else badge = <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Starts in {formatUntil(start - now)}</span>;
          return (
            <li key={b._id} className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <Link href={`/provider/bookings/${b._id}`} className="min-w-0">
                <p className="font-semibold">{b.window.label} <span className="font-normal text-slate-500">· {b.client?.name} · {b.type === 'trial' ? 'Free 10-min trial' : '1-hour session'}</span></p>
                <p className="text-xs text-slate-500">You must start it within this window — only you can start it.</p>
              </Link>
              {badge}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
