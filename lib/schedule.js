// Working hours for EVERY dietician / nutritionist (11 hours a day):
//   8:00 AM – 1:00 PM   (5 hours)
//   1:00 PM – 2:00 PM   break, no appointments
//   2:00 PM – 8:00 PM   (6 hours)
// Clients choose ANY start time (in 5-minute steps) at which the dietician is free, e.g. 8:30 → 8:30–9:30 AM.
// The whole session must fit inside working hours and must not overlap another booking.
// Plain module: used by both the server and the browser.
export const WORKING_RANGES = [['08:00', '13:00'], ['14:00', '20:00']];
export const WORKING_HOURS_LABEL = '8:00 AM – 1:00 PM and 2:00 PM – 8:00 PM';
export const BREAK_LABEL = '1:00 PM – 2:00 PM break';
export const START_STEP_MINUTES = 5;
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
  return opts;
}
