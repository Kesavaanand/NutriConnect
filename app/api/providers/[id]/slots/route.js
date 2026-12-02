import { handler, json, HttpError } from '@/lib/api';
import { User } from '@/lib/models';
import { takenSlots, timeSlots } from '@/lib/bookings';
import { WORKING_HOURS_LABEL } from '@/lib/schedule';
import { todayLocal, bookingCutoff } from '@/lib/time';

export const dynamic = 'force-dynamic';

// Which time slots are already taken for this expert between ?from=YYYY-MM-DD and ?to=YYYY-MM-DD
export const GET = handler(async (req, { params }) => {
  const url = new URL(req.url);
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to') || from;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new HttpError(400, 'Give from and to dates as YYYY-MM-DD.');
  const provider = await User.exists({ _id: params.id, role: 'provider', status: 'approved' });
  if (!provider) throw new HttpError(404, 'This expert is not available.');
  // Times that can no longer be booked today: 1-hour slots close 20 minutes after they start, trials when they start.
  // ?type=trial|session|package (default session)
  const type = url.searchParams.get('type') || 'session';
  const today = todayLocal();
  const now = new Date();
  const past = { [today]: timeSlots().filter((t) => bookingCutoff(today, t, type) <= now) };
  return json({ slots: timeSlots(), hours: WORKING_HOURS_LABEL, today, taken: await takenSlots(params.id, from, to), past });
});
