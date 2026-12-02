'use client';
import Link from 'next/link';
import { AlarmClock } from 'lucide-react';

/** Top-bar reminder for dieticians: a session to start now, or one starting within the hour. */
export default function SessionAlert({ alert }) {
  const mins = Math.max(0, Math.round((new Date(alert.start).getTime() - Date.now()) / 60000));
  return (
    <Link href={`/provider/bookings/${alert.bookingId}`}
      title={`${alert.dateLabel}, ${alert.label}. Start it in this window or it is marked as missed.`}
      className={`hidden items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold lg:flex ${alert.open ? 'animate-pulse bg-red-600 text-white' : 'bg-amber-100 text-amber-900'}`}>
      <AlarmClock className="h-4 w-4" />
      {alert.open ? `Start session now: ${alert.client} (${alert.label})` : `Next session in ${mins} min: ${alert.client}, ${alert.label}`}
    </Link>
  );
}
