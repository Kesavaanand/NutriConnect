import { Booking } from './models';
import { HttpError } from './api';
import { WORKING_SLOTS, PAYMENT_HOLD_MINUTES } from './schedule';

/** Fetches a booking and verifies the user may see it. Providers never receive the client's phone/email. */
export async function getBookingFor(user, id, { populate = true } = {}) {
  await autoCompleteSessions({ _id: id });
  let q = Booking.findById(id);
  if (populate) {
    const clientFields = user.role === 'provider' ? 'name' : 'name email phone';
    q = q
      .populate('client', clientFields)
      .populate('provider', 'name status')
      .populate('package', 'title features durationWeeks sessions');
  }
  const booking = await q;
  if (!booking) throw new HttpError(404, 'Booking not found.');
  const clientId = String(booking.client?._id || booking.client);
  const providerId = String(booking.provider?._id || booking.provider);
  const uid = String(user._id);
  if (user.role === 'admin') return booking;
  if (user.role === 'client' && clientId === uid) return booking;
  if (user.role === 'provider' && providerId === uid) return booking;
  throw new HttpError(403, 'You do not have access to this booking.');
}

/** Is a live chat session running right now? */
export const sessionActive = (b, now = new Date()) =>
  b.status === 'accepted' && b.session?.activeEnd && new Date(b.session.activeEnd) > now;

/**
 * When the last session's time is over, the booking becomes "completed" automatically
 * (the client is then asked for mandatory feedback).
 */
export async function autoCompleteSessions(filter = {}) {
  const ended = await Booking.find({ ...filter, status: 'accepted', 'session.activeEnd': { $lt: new Date() } })
    .select('session.used session.total').lean();
  const done = ended.filter((b) => (b.session?.used || 0) >= (b.session?.total || 1)).map((b) => b._id);
  if (done.length) await Booking.updateMany({ _id: { $in: done } }, { $set: { status: 'completed' } });
}

/** The bookable hours. Every expert works the same fixed hours (see lib/schedule.js). */
export function timeSlots() {
  return [...WORKING_SLOTS];
}

export const slotKeyFor = (providerId, date, time) => `${providerId}|${date}|${time}`;

/** Unpaid bookings older than the hold time give their slot back (marked cancelled). */
export async function releaseExpiredHolds(filter = {}) {
  const cutoff = new Date(Date.now() - PAYMENT_HOLD_MINUTES * 60 * 1000);
  const checkoutCutoff = new Date(Date.now() - 2 * PAYMENT_HOLD_MINUTES * 60 * 1000);
  const stale = await Booking.find({
    ...filter,
    status: 'pending_payment',
    createdAt: { $lt: cutoff },
    // never expire while the client is still inside the payment window
    $or: [{ 'payment.orderCreatedAt': { $exists: false } }, { 'payment.orderCreatedAt': null }, { 'payment.orderCreatedAt': { $lt: checkoutCutoff } }],
  });
  for (const b of stale) {
    b.status = 'cancelled';
    b.providerNote = `Payment was not completed within ${PAYMENT_HOLD_MINUTES} minutes, so the time slot was released. Please book again.`;
    await b.save();
  }
}

/** { 'YYYY-MM-DD': ['08:00', ...] } of times already taken for an expert between two dates. */
export async function takenSlots(providerId, from, to) {
  await releaseExpiredHolds({ provider: providerId });
  const rows = await Booking.find({
    provider: providerId,
    date: { $gte: from, $lte: to },
    status: { $in: ['pending_payment', 'requested', 'accepted'] },
  }).select('date timeSlot').lean();
  const out = {};
  for (const r of rows) (out[r.date] ||= []).push(r.timeSlot);
  return out;
}

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
