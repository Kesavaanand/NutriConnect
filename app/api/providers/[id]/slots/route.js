import { handler, json } from '@/lib/api';
import { busyIntervals, dayAvailability } from '@/lib/bookings';
import { WORKING_HOURS_LABEL, WORKING_MINUTES, START_STEP_MINUTES, lengthFor } from '@/lib/schedule';
import { todayLocal, earliestStartToday } from '@/lib/time';

/**
 * GET /api/providers/:id/slots?from=YYYY-MM-DD&to=YYYY-MM-DD&type=session|trial|package
 * For each date: when the dietician is busy, their free time, and every start time the client may choose
 * (5-minute steps; the whole session must fit in working hours and not overlap another booking).
 */
export const GET = handler(async (req, { params }) => {
  const url = new URL(req.url);
  const today = todayLocal();
  const from = url.searchParams.get('from') || today;
  const to = url.searchParams.get('to') || from;
  const type = url.searchParams.get('type') || 'session';
  const busy = await busyIntervals({ provider: params.id }, from, to);
  const days = {};
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`) && Object.keys(days).length < 62; d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10);
    if (date < today) continue;
    days[date] = dayAvailability(busy[date] || [], type, date === today ? earliestStartToday(type) : 0);
  }
  return json({ hours: WORKING_HOURS_LABEL, ranges: WORKING_MINUTES, step: START_STEP_MINUTES, length: lengthFor(type), today, days });
});
