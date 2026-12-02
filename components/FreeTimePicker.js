'use client';
import { CheckCircle2 } from 'lucide-react';
import { WORKING_MINUTES, BREAK_LABEL, START_STEP_MINUTES, toHM, toMin, fmtMin, fmtRange } from '@/lib/schedule';

const LABELS = ['Morning', 'Afternoon & evening'];

/**
 * Shows the dietician's day (free vs booked) and lets the client choose their own start time.
 * day = { busy:[[s,e]], free:[[s,e]], starts:[minutes…] } from /api/providers/:id/slots
 */
export default function FreeTimePicker({ day, length, value, onChange, trial }) {
  const starts = day?.starts || [];
  const startSet = new Set(starts);
  const sel = value ? toMin(value) : null;
  const pick = (m) => onChange(toHM(m));
  const usable = (day?.free || []).filter(([s, e]) => e - s >= length);

  // Click on the bar → nearest start time that works
  const clickBar = (e, [rs, re]) => {
    const r = e.currentTarget.getBoundingClientRect();
    const m = rs + ((e.clientX - r.left) / r.width) * (re - rs);
    const best = starts.reduce((a, t) => (a === null || Math.abs(t - m) < Math.abs(a - m) ? t : a), null);
    if (best !== null) pick(best);
  };

  const hours = [...new Set(starts.map((t) => Math.floor(t / 60)))];
  const selHour = sel !== null ? Math.floor(sel / 60) : '';
  const minutes = Array.from({ length: 60 / START_STEP_MINUTES }, (_, i) => i * START_STEP_MINUTES);

  return (
    <div className="space-y-4">
      {/* The day at a glance */}
      <div className="space-y-3 rounded-xl border border-slate-200 p-3">
        {WORKING_MINUTES.map(([rs, re], i) => {
          const pct = (m) => `${((m - rs) / (re - rs)) * 100}%`;
          const ticks = [];
          for (let h = Math.ceil(rs / 60) * 60; h <= re; h += 60) ticks.push(h);
          return (
            <div key={rs}>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{LABELS[i] || ''} · {fmtRange([rs, re])}</p>
              <div className="relative h-9 cursor-pointer overflow-hidden rounded-lg bg-slate-200" onClick={(e) => clickBar(e, [rs, re])}
                title="Grey = booked or closed · Green = free. Click a free part to choose a start time.">
                {(day?.free || []).filter(([s, e]) => e > rs && s < re).map(([s, e]) => (
                  <div key={s} className="absolute inset-y-0 bg-emerald-200" style={{ left: pct(Math.max(s, rs)), width: `calc(${pct(Math.min(e, re))} - ${pct(Math.max(s, rs))})` }} />
                ))}
                {(day?.busy || []).filter(([s, e]) => e > rs && s < re).map(([s, e]) => (
                  <div key={`b${s}`} className="absolute inset-y-0 flex items-center justify-center overflow-hidden border-x border-white bg-slate-300 text-[10px] font-semibold text-slate-600"
                    style={{ left: pct(Math.max(s, rs)), width: `calc(${pct(Math.min(e, re))} - ${pct(Math.max(s, rs))})` }}>Booked</div>
                ))}
                {sel !== null && sel >= rs && sel < re && (
                  <div className="absolute inset-y-1 flex items-center justify-center rounded-md bg-brand-600 text-[11px] font-semibold text-white shadow"
                    style={{ left: pct(sel), width: `calc(${pct(Math.min(sel + length, re))} - ${pct(sel)})`, minWidth: '6px' }}>
                    {length >= 30 ? 'You' : ''}
                  </div>
                )}
              </div>
              <div className="relative mt-1 h-4 text-[10px] text-slate-400">
                {ticks.map((h) => (
                  <span key={h} className={`absolute whitespace-nowrap ${h === rs ? '' : h === re ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: pct(h) }}>{fmtMin(h).replace(':00', '')}</span>
                ))}
              </div>
            </div>
          );
        })}
        <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1"><span className="h-2.5 w-4 rounded bg-emerald-200" />Free</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-4 rounded bg-slate-300" />Booked / closed</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-4 rounded bg-brand-600" />Your session</span>
          <span>{BREAK_LABEL}</span>
        </div>
      </div>

      {/* Free times as text — click one to start there */}
      <div>
        <p className="mb-1.5 text-sm font-medium">Dietician is free</p>
        {usable.length ? (
          <div className="flex flex-wrap gap-2">
            {usable.map(([s, e]) => {
              const first = starts.find((t) => t >= s && t + length <= e);
              return (
                <button type="button" key={s} onClick={() => first !== undefined && pick(first)}
                  className="rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-sm text-emerald-800 hover:bg-emerald-100">
                  {fmtRange([s, e])}
                </button>
              );
            })}
          </div>
        ) : <p className="text-sm text-slate-500">No free time left on this date.</p>}
      </div>

      {/* The client's own start time */}
      <div>
        <p className="mb-1.5 text-sm font-medium">Your start time</p>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input w-28" value={selHour} aria-label="Hour"
            onChange={(e) => { const h = Number(e.target.value); const first = starts.find((t) => Math.floor(t / 60) === h); if (first !== undefined) pick(first); }}>
            <option value="" disabled>Hour</option>
            {hours.map((h) => <option key={h} value={h}>{((h + 11) % 12) + 1} {h >= 12 ? 'PM' : 'AM'}</option>)}
          </select>
          <span className="text-lg font-semibold text-slate-400">:</span>
          <select className="input w-24" value={sel !== null ? sel % 60 : ''} disabled={selHour === ''} aria-label="Minutes"
            onChange={(e) => pick(selHour * 60 + Number(e.target.value))}>
            <option value="" disabled>Min</option>
            {minutes.map((m) => <option key={m} value={m} disabled={!startSet.has(selHour * 60 + m)}>{String(m).padStart(2, '0')}</option>)}
          </select>
          {sel !== null && (
            <span className="flex items-center gap-1.5 rounded-xl bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-800">
              <CheckCircle2 className="h-4 w-4" /> {fmtRange([sel, sel + length])}
            </span>
          )}
        </div>
        <p className="mt-1.5 text-xs text-slate-500">
          {trial ? 'The free trial lasts 10 minutes' : 'The session lasts 1 hour'} and must end by 1:00 PM (before the break) or by 8:00 PM.
          Only start times when the dietician is free for the whole {trial ? '10 minutes' : 'hour'} can be chosen.
          {!trial && ' On the same day, a start time stays bookable until 20 minutes after it.'}
        </p>
      </div>
    </div>
  );
}
