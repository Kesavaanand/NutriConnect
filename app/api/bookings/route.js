import { handler, json, readBody, requireUser, HttpError } from '@/lib/api';
import { Booking, Package, ProviderProfile, User, EarningsCarry } from '@/lib/models';
import { DAY_NAMES, autoCompleteSessions, busyIntervals, dayAvailability, reserveTime, releaseTime, slotKeyFor, withWindow } from '@/lib/bookings';
import mongoose from 'mongoose';
import { WORKING_HOURS_LABEL, lengthFor, toMin, fmtMin, fmtRange, overlaps, insideWorkingHours, allowedStart, extraSlots } from '@/lib/schedule';
import { todayLocal, bookingCutoff, LATE_BOOKING_MINUTES, earliestStartToday } from '@/lib/time';
import { clientOffers, priceFor, validPrice, SESSION_PRICE, SESSION_MINUTES, TRIAL_MINUTES } from '@/lib/pricing';

export const dynamic = 'force-dynamic';

export const GET = handler(async () => {
  const user = await requireUser(['client', 'provider', 'admin']);
  const filter = user.role === 'client' ? { client: user._id } : user.role === 'provider' ? { provider: user._id } : {};
  await autoCompleteSessions(filter);
  const bookings = await Booking.find(filter)
    .sort({ createdAt: -1 })
    .populate('client', user.role === 'provider' ? 'name' : 'name email')
    .populate('provider', 'name')
    .select('-dietPlan.meals')
    .lean();
  // Earnings kept from meetings that were cleared (see scripts/reset-meetings.mjs)
  const earningsCarried = user.role === 'provider'
    ? (await EarningsCarry.find({ provider: user._id }).select('earnings').lean()).reduce((s, c) => s + (c.earnings || 0), 0)
    : 0;
  return json({ bookings: bookings.map(withWindow), earningsCarried });
});

export const POST = handler(async (req) => {
  const user = await requireUser(['client']);
  const { type = 'package', packageId, providerId, date, timeSlot, goal, healthNotes } = await readBody(req);
  if (!['trial', 'session', 'package'].includes(type)) throw new HttpError(400, 'Unknown booking type.');
  if (!date || !timeSlot) throw new HttpError(400, 'Please choose a date and time.');

  await autoCompleteSessions({ client: user._id });
  const offers = await clientOffers(user._id);
  if (offers.pendingFeedback) {
    throw new HttpError(400, `Please give feedback for your last session with ${offers.pendingFeedback.provider} before booking again.`);
  }

  // Work out what is being booked
  let pkg = null;
  let provId = providerId;
  if (type === 'package') {
    pkg = await Package.findOne({ _id: packageId, active: true });
    if (!pkg || !validPrice(pkg.price)) throw new HttpError(404, 'This package is no longer available.');
    provId = pkg.provider;
  }
  const provider = await User.findOne({ _id: provId, role: 'provider', status: 'approved' });
  if (!provider) throw new HttpError(400, 'This expert is not accepting bookings right now.');
  if (type === 'trial' && !offers.trialAvailable) throw new HttpError(400, 'You have already used your free 10-minute trial session.');

  // Date & time checks against the expert's availability
  const profile = await ProviderProfile.findOne({ user: provider._id });
  // Today is allowed (clinic time, IST) as long as the chosen time hasn't started yet
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayLocal()) throw new HttpError(400, 'Please choose today or a later date.');
  const dayName = DAY_NAMES[new Date(`${date}T00:00:00Z`).getUTCDay()];
  const avail = profile?.availability || {};
  if (avail.days?.length && !avail.days.includes(dayName)) {
    throw new HttpError(400, `${provider.name} is not available on ${dayName}. Available: ${avail.days.join(', ')}.`);
  }
  // The client types their own start time (e.g. 09:10) → 9:10–10:10 (trial: 9:10–9:20)
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(timeSlot))) throw new HttpError(400, 'Please choose a start time.');
  const start = toMin(timeSlot);
  const len = lengthFor(type);
  const what = type === 'trial' ? 'The 10-minute trial' : 'The 1-hour session';
  // Busy times of the expert that day (also decides whether extra slots are open)
  const busy = (await busyIntervals({ provider: provider._id }, date, date))[date] || [];
  if (!allowedStart(start, len, busy)) {
    const extras = extraSlots(busy);
    const extraText = extras.length ? ` An extra slot is also open: ${extras.map(fmtRange).join(', ')} (1-hour sessions only, starting exactly on time).` : '';
    throw new HttpError(400, insideWorkingHours(start, 1) || start < 480
      ? `${what} must fit inside working hours (${WORKING_HOURS_LABEL}). Starting at ${fmtMin(start)} it would end at ${fmtMin(start + len)}.${extraText}`
      : `${fmtMin(start)} is outside working hours (${WORKING_HOURS_LABEL}).${extraText}`);
  }
  // A 1-hour session can be booked until 20 minutes after its start (7:00 PM → until 7:20 PM); a trial only before it starts
  if (bookingCutoff(date, timeSlot, type) <= new Date()) {
    throw new HttpError(400, type === 'trial'
      ? 'That time has already started. Free trials must be booked before their start time — please choose a later time.'
      : `A ${fmtMin(start)} start could only be booked until ${LATE_BOOKING_MINUTES} minutes after it. Please choose a later start time.`);
  }

  // Is the expert free for the whole session? Whole day full → another date; overlap → another time
  const day = dayAvailability(busy, type, date === todayLocal() ? earliestStartToday(type) : 0);
  if (day.full) {
    throw Object.assign(new HttpError(409, `${provider.name} is fully booked on this date. Please select another date.`), { code: 'DAY_FULL' });
  }
  const clash = busy.find((b) => overlaps([start, start + len], b));
  if (clash) {
    const freeText = [...day.free.filter(([s, e]) => e - s >= len), ...(len === 60 ? day.extra.filter((x) => !x.booked && x.open).map((x) => [x.start, x.end]) : [])].map(fmtRange).join(', ') || 'none';
    throw Object.assign(new HttpError(409, `${provider.name} is busy ${fmtRange(clash)}, so ${fmtRange([start, start + len])} is not possible. Free on this day: ${freeText}.`), { code: 'SLOT_TAKEN' });
  }
  // The client can't be in two sessions at once either
  const mine = (await busyIntervals({ client: user._id }, date, date))[date] || [];
  const myClash = mine.find((b) => overlaps([start, start + len], b));
  if (myClash) throw new HttpError(409, `You already have another session ${fmtRange(myClash)} on this day. Please choose a different time.`);

  const spec = {
    trial: { title: 'Free 10-minute trial chat', base: 0, minutes: TRIAL_MINUTES, total: 1 },
    session: { title: '1-hour live consultation', base: SESSION_PRICE, minutes: SESSION_MINUTES, total: 1 },
    package: pkg && { title: pkg.title, base: pkg.price, minutes: SESSION_MINUTES, total: 1 }, // one 1-hour session per booking
  }[type];
  const pricing = priceFor(spec.base, offers.firstDiscount);
  const free = pricing.final === 0;

  // Race-safe: reserve the 5-minute blocks first. If two clients press "Book" for overlapping
  // times at the same moment, only the first reservation succeeds; the other gets the "busy" message.
  const bookingId = new mongoose.Types.ObjectId();
  if (!(await reserveTime(provider._id, date, start, len, bookingId))) {
    throw new HttpError(409, `${provider.name} is busy at this time — another client booked it just before you. Please choose another time.`);
  }
  let booking;
  try {
  booking = await Booking.create({
    _id: bookingId,
    slotKey: slotKeyFor(provider._id, date, timeSlot),
    client: user._id,
    provider: provider._id,
    type,
    package: pkg?._id,
    packageSnapshot: { title: spec.title, price: spec.base, durationWeeks: pkg?.durationWeeks, sessions: spec.total },
    pricing,
    session: { minutes: spec.minutes, total: spec.total, used: 0 },
    date,
    timeSlot,
    goal,
    healthNotes,
    status: free ? 'requested' : 'pending_payment',
    payment: free
      ? { status: 'free', amount: 0, method: 'free', paidAt: new Date() }
      : { status: 'unpaid', amount: pricing.final },
  });
  } catch (err) {
    await releaseTime(bookingId);
    if (err?.code === 11000) {
      throw new HttpError(409, `${provider.name} is busy with another appointment at this time — another client booked it just before you. Please choose another time slot.`);
    }
    throw err;
  }
  return json({ booking: withWindow(booking.toObject()) }, 201);
});
