import { Booking, Report, SlotLock } from './models';
import { refundBooking } from './payments';
import { todayLocal, slotStart, sessionWindow, windowLabel, dateLabel, sessionTimeCheck } from './time';
import { HttpError } from './api';
import { PAYMENT_HOLD_MINUTES, START_STEP_MINUTES, lengthFor, toMin, freeRanges, startOptions, extraSlots, wastedMinutes, overlaps } from './schedule';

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
/** Adds the start window (ISO strings) to a booking object for the browser. */
export const withWindow = (b) => {
  const w = sessionWindow(b);
  return { ...b, window: { start: w.start.toISOString(), end: w.end.toISOString(), label: windowLabel(b), dateLabel: dateLabel(b.date), enforced: sessionTimeCheck() } };
};

export const sessionActive = (b, now = new Date()) =>
  b.status === 'accepted' && b.session?.activeEnd && new Date(b.session.activeEnd) > now;

/**
 * When the last session's time is over, the booking becomes "completed" automatically
 * (the client is then asked for mandatory feedback).
 */
/**
 * Handles appointments whose time has come and gone (checked whenever bookings are loaded):
 *  - accepted, but the dietician never started the session inside its window → "missed":
 *    client refunded + automatic high-severity report to the admin (counts towards suspension)
 *  - still waiting for the dietician to accept when the appointment time arrives → cancelled + refunded
 *  - still unpaid when the appointment time arrives → cancelled
 */
export async function processDueBookings(filter = {}) {
  if (!sessionTimeCheck()) return;
  const now = new Date();
  const due = await Booking.find({
    ...filter,
    status: { $in: ['accepted', 'requested', 'pending_payment'] },
    date: { $lte: todayLocal() },
  }).populate('provider', 'name');
  for (const b of due) {
    const win = sessionWindow(b);
    if (b.status === 'accepted' && !(b.session?.used > 0) && win.end <= now) {
      b.status = 'missed';
      b.providerNote = `${b.provider?.name || 'The expert'} did not start this session between ${windowLabel(b)} on ${dateLabel(b.date)}. Your payment is refunded in full.`;
      await refundBooking(b);
      await b.save();
      await Report.create({
        provider: b.provider._id || b.provider,
        client: b.client,
        booking: b._id,
        type: 'missed_session',
        severity: 'high',
        source: 'system',
        details: `Did not start the ${b.type === 'trial' ? 'free trial' : '1-hour'} session booked for ${dateLabel(b.date)}, ${windowLabel(b)}. The client was refunded.`,
      });
    } else if (b.status !== 'accepted' && win.end <= now) {
      b.status = 'cancelled';
      b.providerNote = b.payment?.status === 'paid' || b.payment?.status === 'free'
        ? 'The expert did not accept this request before the appointment time, so it was cancelled and refunded.'
        : 'The appointment time passed before payment was completed.';
      await refundBooking(b);
      await b.save();
    }
  }
}

export async function autoCompleteSessions(filter = {}) {
  await processDueBookings(filter);
  const ended = await Booking.find({ ...filter, status: 'accepted', 'session.activeEnd': { $lt: new Date() } })
    .select('session.used session.total').lean();
  const done = ended.filter((b) => (b.session?.used || 0) >= (b.session?.total || 1)).map((b) => b._id);
  if (done.length) await Booking.updateMany({ _id: { $in: done } }, { $set: { status: 'completed' } });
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

// Bookings in these states occupy the dietician's time
export const BUSY_STATUSES = ['pending_payment', 'requested', 'accepted', 'completed'];

/** Minutes a booking blocks: [start, end] (e.g. 8:30 1-hour → [510, 570]). */
export const bookingInterval = (b) => {
  const s = toMin(b.timeSlot);
  return [s, s + (b.session?.minutes || lengthFor(b.type))];
};

/** { 'YYYY-MM-DD': [[start, end], …] } — the times an expert (or a client) is already booked. */
export async function busyIntervals(filter, from, to) {
  if (filter.provider) {
    await releaseExpiredHolds({ provider: filter.provider });
    await processDueBookings({ provider: filter.provider });
  }
  const rows = await Booking.find({ ...filter, date: { $gte: from, $lte: to }, status: { $in: BUSY_STATUSES } })
    .select('date timeSlot type session.minutes provider').lean();
  const out = {};
  for (const r of rows) (out[r.date] ||= []).push(bookingInterval(r));
  return out;
}

/** Free ranges + valid start times for one day. `earliest` limits today's starts. */
export function dayAvailability(busy, type, earliest = 0) {
  const len = lengthFor(type);
  const starts = startOptions(busy, len, earliest);
  // Extra slots opened by leftover gaps (see lib/schedule.js); free ones are listed with the free time
  const extra = extraSlots(busy).map(([s, e]) => ({ start: s, end: e, booked: busy.some((b) => overlaps(b, [s, e])), open: s >= earliest }));
  return { busy, free: freeRanges(busy, earliest), starts, full: starts.length === 0, earliest, extra, wasted: wastedMinutes(busy) };
}

/**
 * Reserve the minutes of [start, start+len) for a booking id. Returns false if any block is taken.
 * Locks left behind by a booking that is no longer active (older than a minute) are cleaned up and retried.
 */
export async function reserveTime(providerId, date, start, len, bookingId) {
  const blocks = [];
  for (let t = start; t < start + len; t += START_STEP_MINUTES) blocks.push(t / START_STEP_MINUTES);
  const docs = blocks.map((block) => ({ provider: providerId, date, block, booking: bookingId }));
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await SlotLock.insertMany(docs, { ordered: true });
      return true;
    } catch (err) {
      await SlotLock.deleteMany({ booking: bookingId });
      const dup = err?.code === 11000 || err?.writeErrors?.length || /E11000|duplicate/i.test(err?.message || '');
      if (!dup) throw err;
      const clashing = await SlotLock.find({ provider: providerId, date, block: { $in: blocks } }).lean();
      const ids = [...new Set(clashing.map((c) => String(c.booking)))];
      const live = await Booking.countDocuments({ _id: { $in: ids }, status: { $in: BUSY_STATUSES } });
      const recent = clashing.some((c) => Date.now() - new Date(c.createdAt).getTime() < 60 * 1000);
      if (live || recent) return false;
      await SlotLock.deleteMany({ _id: { $in: clashing.map((c) => c._id) } }); // stale → retry once
    }
  }
  return false;
}

export const releaseTime = (bookingId) => SlotLock.deleteMany({ booking: bookingId });

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
