'use client';
import { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Clock, Sparkles } from 'lucide-react';
import { WORKING_MINUTES, BREAK_LABEL, WORKING_HOURS_LABEL, toHM, toMin, fmtMin, fmtRange, overlaps } from '@/lib/schedule';

const LABELS = ['Morning', 'Afternoon & evening'];

/**
 * Understands what the client types: "9:10", "910", "9.10", "9", "0930", "9:10 am", "3:30pm", "15:30".
 * Without AM/PM the time is read inside working hours: 8–11 → AM, 12 → noon, 1–7 → PM.
 * Returns minutes of the day, or null.
 */
export function parseTyped(text) {
  const t = String(text || '').trim().toLowerCase().replace(/\s+/g, '');
  const m = t.match(/^(\d{1,2})(?:[:.]?(\d{2}))?(am|pm|a|p)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (min > 59 || h > 23) return null;
  const ap = m[3]?.[0];
  if (ap) {
    if (h < 1 || h > 12) return null;
    if (ap === 'p' && h !== 12) h += 12;
    if (ap === 'a' && h === 12) h = 0;
  } else if (h >= 1 && h <= 7) {
    h += 12; // 1–7 without AM/PM can only mean the afternoon/evening here
  }
  return h * 60 + min;
}

/**
 * Shows the dietician's day (free vs booked) and lets the client TYPE their own start time.
 * day = { busy:[[s,e]], free:[[s,e]], starts:[minutes…] } from /api/providers/:id/slots
 */
export default function FreeTimePicker({ day, date, length, value, onChange, trial }) {
  const starts = day?.starts || [];
  const startSet = new Set(starts);
  const sel = value ? toMin(value) : null;
  const [text, setText] = useState(value ? fmtMin(toMin(value)) : '');
  const [problem, setProblem] = useState('');
  const extras = day?.extra || [];
  const openExtras = length === 60 ? extras.filter((x) => !x.booked && x.open) : [];
  const usable = [...(day?.free || []).filter(([s, e]) => e - s >= length), ...openExtras.map((x) => [x.start, x.end, 'extra'])];

  // When a time is chosen from the bar or a chip, show it in the box
  useEffect(() => {
    if (value && parseTyped(text) !== toMin(value)) { setText(fmtMin(toMin(value))); setProblem(''); }
    if (!value && !text) setProblem('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  // A new date or booking type: start again
  useEffect(() => { setText(''); setProblem(''); }, [date, length]);
  // Free times refresh every few seconds: re-check what was typed (someone else may have just booked it)
  useEffect(() => { if (text) typed(text); }, [day]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Why a start time can't be booked, in plain words ('' = it can) */
  function whyNot(m) {
    const end = m + length;
    const what = trial ? 'The 10-minute trial' : 'The 1-hour session';
    // Extra slots after working hours (opened by leftover gaps)
    const ex = extras.find((x) => m >= x.start && m < x.end);
    if (ex) {
      if (trial) return 'Extra evening slots are for 1-hour sessions only.';
      if (ex.booked) return `The extra slot ${fmtRange([ex.start, ex.end])} is already booked.`;
      if (m !== ex.start) return `The extra slot starts exactly at ${fmtMin(ex.start)} — please type ${fmtMin(ex.start)}.`;
      if (!ex.open) return 'That time has passed.';
      return startSet.has(m) ? '' : 'This time is not available.';
    }
    if (m < WORKING_MINUTES[0][0]) return `Bookings start from ${fmtMin(WORKING_MINUTES[0][0])}.`;
    if (!WORKING_MINUTES.some(([s, e]) => m >= s && end <= e)) {
      if (WORKING_MINUTES.some(([s, e]) => m >= s && m < e)) return `${what} would end at ${fmtMin(end)}, which is outside working hours (${WORKING_HOURS_LABEL}).`;
      return `${fmtMin(m)} is outside working hours (${WORKING_HOURS_LABEL}; ${BREAK_LABEL}).`;
    }
    if (day?.earliest && m < day.earliest) return `That time has passed. The earliest start today is ${fmtMin(starts[0] ?? day.earliest)}.`;
    const clash = (day?.busy || []).find((b) => overlaps([m, end], b));
    if (clash) return `The dietician is booked ${fmtRange(clash)}, so ${fmtRange([m, end])} is not possible.`;
    return startSet.has(m) ? '' : 'This time is not available.';
  }

  function typed(v) {
    setText(v);
    if (!v.trim()) { setProblem(''); return onChange(''); }
    const m = parseTyped(v);
    if (m === null) { setProblem('Type a time like 9:10, 930 or 3:30 PM.'); return onChange(''); }
    const why = whyNot(m);
    setProblem(why);
    onChange(why ? '' : toHM(m));
  }
  const pick = (m) => { setText(fmtMin(m)); setProblem(''); onChange(toHM(m)); };

  // Click on the bar → nearest start time that works
  const clickBar = (e, [rs, re]) => {
    const r = e.currentTarget.getBoundingClientRect();
    const m = Math.round(rs + ((e.clientX - r.left) / r.width) * (re - rs));
    const best = starts.reduce((a, t) => (a === null || Math.abs(t - m) < Math.abs(a - m) ? t : a), null);
    if (best !== null) pick(best);
  };

  return (
    <div className="space-y-4">
      {/* The dietician's day at a glance */}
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
        {extras.length > 0 && (
          <div>
            <p className="mb-1 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-violet-700"><Sparkles className="h-3.5 w-3.5" />Extra slot{extras.length > 1 ? 's' : ''} · from {day?.wasted || 0} min of leftover gaps</p>
            <div className="flex flex-wrap gap-2">
              {extras.map((x) => (
                <button type="button" key={x.start} disabled={x.booked || !x.open || length !== 60} onClick={() => pick(x.start)}
                  className={`rounded-lg px-3 py-2 text-sm font-medium ${sel === x.start ? 'bg-brand-600 text-white' : x.booked ? 'bg-slate-300 text-slate-600' : !x.open || length !== 60 ? 'bg-slate-100 text-slate-400' : 'bg-violet-100 text-violet-800 hover:bg-violet-200'}`}>
                  {fmtRange([x.start, x.end])}{x.booked ? ' · Booked' : length !== 60 ? ' · 1-hour only' : ''}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1"><span className="h-2.5 w-4 rounded bg-emerald-200" />Free</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-4 rounded bg-slate-300" />Booked / closed</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-4 rounded bg-brand-600" />Your session</span>
          <span>{BREAK_LABEL}</span>
        </div>
      </div>

      {/* Free times as text */}
      <div>
        <p className="mb-1.5 text-sm font-medium">Dietician is free</p>
        {usable.length ? (
          <div className="flex flex-wrap gap-2">
            {usable.map(([s, e, kind]) => {
              const first = starts.find((t) => t >= s && t + length <= e);
              return (
                <button type="button" key={s} onClick={() => first !== undefined && pick(first)}
                  className={`rounded-full border px-3 py-1 text-sm ${kind === 'extra' ? 'border-violet-300 bg-violet-50 text-violet-800 hover:bg-violet-100' : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'}`}>
                  {fmtRange([s, e])}{kind === 'extra' ? ' · extra slot' : ''}
                </button>
              );
            })}
          </div>
        ) : <p className="text-sm text-slate-500">No free time left on this date.</p>}
      </div>

      {/* The client TYPES their own start time */}
      <div>
        <label className="mb-1.5 block text-sm font-medium" htmlFor="start-time">Type your start time</label>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Clock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input id="start-time" className={`input w-44 pl-9 text-base font-semibold ${problem ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
              value={text} onChange={(e) => typed(e.target.value)} placeholder="e.g. 9:10" autoComplete="off" inputMode="text" />
          </div>
          {sel !== null && !problem && (
            <span className="flex items-center gap-1.5 rounded-xl bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-800">
              <CheckCircle2 className="h-4 w-4" /> {fmtRange([sel, sel + length])} · dietician is free
            </span>
          )}
        </div>
        {problem && <p className="mt-1.5 flex items-start gap-1.5 text-sm text-red-600"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{problem}</p>}
        <p className="mt-1.5 text-xs text-slate-500">
          Type any time from 8:00 AM, e.g. <b>9:10</b>, <b>930</b> or <b>3:45 pm</b> (1–7 means PM). {trial ? 'The free trial lasts 10 minutes' : 'The session lasts 1 hour'} and
          must end by 1:00 PM or by 8:00 PM, at a time when the dietician is free.
          {!trial && ' On the same day, a start time stays bookable until 20 minutes after it.'}
          {' '}When short unused gaps on a day add up to 1 hour, an extra 1-hour slot opens after 8:00 PM.
        </p>
      </div>
    </div>
  );
}
