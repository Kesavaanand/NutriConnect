// Working hours for EVERY dietician / nutritionist (11 hours a day):
//   8:00 AM – 1:00 PM   (5 hours)
//   1:00 PM – 2:00 PM   break, no appointments
//   2:00 PM – 8:00 PM   (6 hours)
// Clients TYPE any start time (to the minute) at which the dietician is free, e.g. 9:10 → 9:10–10:10 AM.
// The whole session must fit inside working hours and must not overlap another booking.
// Plain module: used by both the server and the browser.
export const WORKING_RANGES = [['08:00', '13:00'], ['14:00', '20:00']];
export const WORKING_HOURS_LABEL = '8:00 AM – 1:00 PM and 2:00 PM – 8:00 PM';
export const BREAK_LABEL = '1:00 PM – 2:00 PM break';
export const START_STEP_MINUTES = 1;
export const TRIAL_LENGTH = 10;
export const SESSION_LENGTH = 60;
// A 1-hour session can still be booked up to this many minutes after its chosen start (7:00 PM → until 7:20 PM).
// The free 10-minute trial must be booked before it starts.
export const LATE_BOOKING_MINUTES = 20;
// An unpaid booking holds its time for this long, then the time is released for others
export const PAYMENT_HOLD_MINUTES = 15;

/** Minutes the dietician is blocked for a booking type. */
export const lengthFor = (type) => (type === 'trial' ? TRIAL_LENGTH : SESSION_LENGTH);
/** "08:30" → 510 */
export const toMin = (hm) => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + m; };
/** 510 → "08:30" */
export const toHM = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
/** 510 → "8:30 AM" */
export const fmtMin = (min) => { const h = Math.floor(min / 60), m = min % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };
/** [510, 570] → "8:30 – 9:30 AM" style label */
export const fmtRange = ([s, e]) => `${fmtMin(s)} – ${fmtMin(e)}`;
export const WORKING_MINUTES = WORKING_RANGES.map(([s, e]) => [toMin(s), toMin(e)]);
export const DAY_START = WORKING_MINUTES[0][0];
export const DAY_END = WORKING_MINUTES[WORKING_MINUTES.length - 1][1];

/** Does [start, start+len) fit fully inside one working range? */
export const insideWorkingHours = (start, len) => WORKING_MINUTES.some(([s, e]) => start >= s && start + len <= e);

/* ---------- Extra slots from unused gaps ----------
 * Gaps between bookings that are shorter than 1 hour can't be booked for a 1-hour session.
 * Example: 8:30–9:30 and 10:20–11:20 booked → 8:00–8:30 (30 min) and 9:30–10:20 (50 min) are left over = 80 min.
 * When the leftover minutes of a day add up to 60, one extra 1-hour slot opens after working hours (8:00–9:00 PM);
 * at 120 minutes a second one opens (9:00–10:00 PM). Extra slots are for 1-hour sessions and packages. */
export const EXTRA_SLOT_LIMIT = 2;

/** Leftover minutes: free gaps inside working hours that are shorter than 1 hour. */
export function wastedMinutes(busy = []) {
  return freeRanges(busy, 0).reduce((sum, [s, e]) => sum + (e - s < SESSION_LENGTH ? e - s : 0), 0);
}

/** The extra slots open on a day: [[1200,1260], …]. A slot that is already booked always stays. */
export function extraSlots(busy = []) {
  const opened = Math.min(EXTRA_SLOT_LIMIT, Math.floor(wastedMinutes(busy) / SESSION_LENGTH));
  const out = [];
  for (let i = 0; i < EXTRA_SLOT_LIMIT; i++) {
    const slot = [DAY_END + i * SESSION_LENGTH, DAY_END + (i + 1) * SESSION_LENGTH];
    if (i < opened || busy.some((b) => overlaps(b, slot))) out.push(slot);
  }
  return out;
}

/** Can a booking of this type start here? (normal working hours, or exactly at an open extra slot for 1-hour bookings) */
export function allowedStart(start, len, busy = []) {
  if (insideWorkingHours(start, len)) return true;
  return len === SESSION_LENGTH && extraSlots(busy).some(([s]) => s === start);
}
export const overlaps = (a, b) => a[0] < b[1] && b[0] < a[1];

/**
 * Free time of a dietician on one day: working ranges minus busy intervals ([[start,end],…] in minutes),
 * starting no earlier than `from` (used for "today").
 */
export function freeRanges(busy = [], from = 0) {
  const out = [];
  const sorted = [...busy].sort((a, b) => a[0] - b[0]);
  for (const [ws, we] of WORKING_MINUTES) {
    let cur = Math.max(ws, from);
    for (const [bs, be] of sorted) {
      if (be <= cur || bs >= we) continue;
      if (bs > cur) out.push([cur, Math.min(bs, we)]);
      cur = Math.max(cur, be);
    }
    if (cur < we) out.push([cur, we]);
  }
  return out.filter(([s, e]) => e > s);
}

/** All valid start times (minutes) for a session of `len` minutes. */
export function startOptions(busy = [], len = SESSION_LENGTH, earliest = 0) {
  const opts = [];
  for (const [ws, we] of WORKING_MINUTES) {
    for (let t = Math.max(ws, Math.ceil(earliest / START_STEP_MINUTES) * START_STEP_MINUTES); t + len <= we; t += START_STEP_MINUTES) {
      if (!busy.some((b) => overlaps([t, t + len], b))) opts.push(t);
    }
  }
  if (len === SESSION_LENGTH) {
    for (const [s] of extraSlots(busy)) if (s >= earliest && !busy.some((b) => overlaps([s, s + len], b))) opts.push(s);
  }
  return opts;
}
