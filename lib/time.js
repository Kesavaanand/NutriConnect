import { LATE_BOOKING_MINUTES } from './schedule';
export { LATE_BOOKING_MINUTES };
// Appointment times are Indian Standard Time (UTC+05:30), while Render's servers run on UTC.
// These helpers convert a booking's "YYYY-MM-DD" + "HH:MM" into real moments in time.
// Change TZ_OFFSET_MINUTES only if the clinic is in another time zone (no daylight-saving support needed for India).
export const TZ_OFFSET_MINUTES = Number(process.env.TZ_OFFSET_MINUTES ?? 330);
const OFFSET_MS = TZ_OFFSET_MINUTES * 60 * 1000;

/** Today's date (YYYY-MM-DD) in clinic time. */
export const todayLocal = (now = Date.now()) => new Date(now + OFFSET_MS).toISOString().slice(0, 10);

/** Current clinic time as "HH:MM". */
export const nowLocalTime = (now = Date.now()) => new Date(now + OFFSET_MS).toISOString().slice(11, 16);

/** The real moment a slot starts. */
export function slotStart(date, time) {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, h, mi) - OFFSET_MS);
}

/** Last moment a slot can still be booked: 1-hour session/package → 20 min after it starts; free trial → when it starts. */
export function bookingCutoff(date, time, type) {
  return new Date(slotStart(date, time).getTime() + (type === 'trial' ? 0 : LATE_BOOKING_MINUTES) * 60 * 1000);
}

/** How long the dietician has to START the session: free trial 10 minutes, everything else the whole hour. */
export const startWindowMinutes = (type) => (type === 'trial' ? 10 : 60);

/** Earliest start (minutes of the day) that can still be booked today: now − 20 min for 1-hour sessions, now for trials. */
export function earliestStartToday(type, now = Date.now()) {
  const [h, m] = nowLocalTime(now).split(':').map(Number);
  return h * 60 + m + 1 - (type === 'trial' ? 0 : LATE_BOOKING_MINUTES);
}

/** { start, end } — the time window in which the dietician must start this booking's session. */
export function sessionWindow(booking) {
  const start = slotStart(booking.date, booking.timeSlot);
  return { start, end: new Date(start.getTime() + startWindowMinutes(booking.type) * 60 * 1000) };
}

/** "8:00 AM" */
export function fmt12(time) {
  const [h, m] = time.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** "8:00 AM – 8:10 AM" for a booking's start window */
export function windowLabel(booking) {
  const [h, m] = booking.timeSlot.split(':').map(Number);
  const endMin = h * 60 + m + startWindowMinutes(booking.type);
  const end = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
  return `${fmt12(booking.timeSlot)} – ${fmt12(end)}`;
}

/** "Wed, 2 Dec 2026" (adds "Today, " when it is today) */
export function dateLabel(date) {
  const [y, m, d] = date.split('-').map(Number);
  const label = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return date === todayLocal() ? `Today, ${label}` : label;
}

/** Turned off only for automated tests / local demos (SESSION_TIME_CHECK=off). */
export const sessionTimeCheck = () => process.env.SESSION_TIME_CHECK !== 'off';
