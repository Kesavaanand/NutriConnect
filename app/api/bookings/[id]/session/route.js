import { handler, json, requireUser, HttpError } from '@/lib/api';
import { Booking } from '@/lib/models';
import { getBookingFor, sessionActive } from '@/lib/bookings';
import { sessionWindow, windowLabel, dateLabel, sessionTimeCheck } from '@/lib/time';

// Only the dietician starts the live chat — and only inside the booked time window:
//   free trial: within the first 10 minutes of the slot (e.g. 8:00–8:10 AM)
//   1-hour session / package: any time within the booked hour (e.g. 8:00–9:00 AM)
// The timer then runs for the full session length from the moment it is started.
export const POST = handler(async (req, { params }) => {
  const user = await requireUser(['client', 'provider']);
  if (user.role !== 'provider') throw new HttpError(403, 'Only your dietician can start the session. It will begin at your booked time.');
  const booking = await getBookingFor(user, params.id, { populate: false });
  if (booking.status === 'missed') throw new HttpError(400, 'This session was missed: its start window has passed and the client has been refunded.');
  if (booking.status !== 'accepted') throw new HttpError(400, 'Accept the booking before starting a session.');
  if (!['paid', 'free'].includes(booking.payment?.status)) throw new HttpError(400, 'Payment is required before the session.');
  if (sessionActive(booking)) throw new HttpError(400, 'This session is already running.');
  const s = booking.session;
  if (s.used >= s.total) throw new HttpError(400, 'All sessions in this booking have been used.');

  const now = new Date();
  if (sessionTimeCheck()) {
    const win = sessionWindow(booking);
    if (now < win.start) {
      throw new HttpError(400, `Too early: you can start this session on ${dateLabel(booking.date)} between ${windowLabel(booking)}.`);
    }
    if (now >= win.end) {
      throw new HttpError(400, `The start window (${windowLabel(booking)}) has passed. This session is marked as missed.`);
    }
  }

  // One live chat at a time: finish (or end) the other session first
  const other = await Booking.findOne({ _id: { $ne: booking._id }, provider: user._id, status: 'accepted', 'session.activeEnd': { $gt: now } })
    .populate('client', 'name');
  if (other) throw new HttpError(409, `You are still in a live session with ${other.client?.name || 'another client'}. End it before starting a new one.`);

  const start = now;
  const end = new Date(start.getTime() + s.minutes * 60 * 1000); // timer counts from the real start
  s.activeStart = start;
  s.activeEnd = end;
  s.used += 1;
  s.startedBy = user.role;
  s.history.push({ start, end });
  booking.set('session.endRequest', { by: null, at: null });
  await booking.save();
  return json({ session: s, serverNow: Date.now() });
});
