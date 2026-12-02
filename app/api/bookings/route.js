import { handler, json, readBody, requireUser, HttpError } from '@/lib/api';
import { Booking, Package, ProviderProfile, User } from '@/lib/models';
import { DAY_NAMES, timeSlots, autoCompleteSessions, takenSlots, slotKeyFor, withWindow } from '@/lib/bookings';
import { WORKING_HOURS_LABEL } from '@/lib/schedule';
import { todayLocal, bookingCutoff, LATE_BOOKING_MINUTES, fmt12 } from '@/lib/time';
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
  return json({ bookings: bookings.map(withWindow) });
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
  // A 1-hour slot can be booked until 20 minutes after it starts (7:00 PM → until 7:20 PM); a trial only before it starts
  if (timeSlots().includes(timeSlot) && bookingCutoff(date, timeSlot, type) <= new Date()) {
    throw new HttpError(400, type === 'trial'
      ? 'That time has already started. Free trials must be booked before their start time — please choose a later time.'
      : `The ${fmt12(timeSlot)} slot could only be booked until ${LATE_BOOKING_MINUTES} minutes after it started. Please book the next time slot.`);
  }
  if (!timeSlots().includes(timeSlot)) {
    throw new HttpError(400, `Please pick one of the listed time slots (working hours: ${WORKING_HOURS_LABEL}).`);
  }

  // Is the expert free? Whole day full → ask for another date; this time taken → ask for another time
  const taken = (await takenSlots(provider._id, date, date))[date] || [];
  if (taken.length >= timeSlots().length) {
    throw Object.assign(new HttpError(409, `${provider.name} is fully booked on this date. Please select another date.`), { code: 'DAY_FULL' });
  }
  if (taken.includes(timeSlot)) {
    throw Object.assign(new HttpError(409, `${provider.name} is busy with another appointment at this time. Please choose another time slot.`), { code: 'SLOT_TAKEN' });
  }

  const spec = {
    trial: { title: 'Free 10-minute trial chat', base: 0, minutes: TRIAL_MINUTES, total: 1 },
    session: { title: '1-hour live consultation', base: SESSION_PRICE, minutes: SESSION_MINUTES, total: 1 },
    package: pkg && { title: pkg.title, base: pkg.price, minutes: SESSION_MINUTES, total: 1 }, // one 1-hour session per booking
  }[type];
  const pricing = priceFor(spec.base, offers.firstDiscount);
  const free = pricing.final === 0;

  // The unique slotKey makes this race-safe: if two clients press "Book" at the same moment,
  // only the first save succeeds and the second one gets the "busy" message below.
  let booking;
  try {
  booking = await Booking.create({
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
    if (err?.code === 11000) {
      throw new HttpError(409, `${provider.name} is busy with another appointment at this time — another client booked it just before you. Please choose another time slot.`);
    }
    throw err;
  }
  return json({ booking }, 201);
});
