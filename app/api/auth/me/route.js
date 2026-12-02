import { handler, json, readBody, getCurrentUser, HttpError, publicUser, normalizePhone } from '@/lib/api';
import { Report, Hearing } from '@/lib/models';
import { clientOffers } from '@/lib/pricing';
import { Booking } from '@/lib/models';
import { processDueBookings } from '@/lib/bookings';
import { sessionWindow, windowLabel, dateLabel, todayLocal } from '@/lib/time';

/** The dietician's next session that must be started now or within the next hour (for the alert in the top bar). */
async function providerSessionAlert(providerId) {
  await processDueBookings({ provider: providerId });
  const now = Date.now();
  const list = await Booking.find({ provider: providerId, status: 'accepted', date: { $gte: todayLocal() }, 'session.used': 0 })
    .populate('client', 'name').select('date timeSlot type client').lean();
  const upcoming = list
    .map((b) => ({ b, w: sessionWindow(b) }))
    .filter(({ w }) => w.end.getTime() > now && w.start.getTime() - now <= 60 * 60 * 1000)
    .sort((x, y) => x.w.start - y.w.start)[0];
  if (!upcoming) return null;
  const { b, w } = upcoming;
  return {
    bookingId: b._id, client: b.client?.name, type: b.type,
    label: windowLabel(b), dateLabel: dateLabel(b.date),
    start: w.start.toISOString(), end: w.end.toISOString(), open: w.start.getTime() <= now,
  };
}

export const dynamic = 'force-dynamic';

export const GET = handler(async () => {
  const user = await getCurrentUser();
  if (!user) return json({ user: null });
  const out = { ...publicUser(user), statusReason: user.statusReason };
  // A pending change of email (code sent to the new address, not yet confirmed)
  if (user.emailChange?.email && new Date(user.emailChange.expiresAt).getTime() > Date.now()) out.pendingEmail = user.emailChange.email;
  if (user.role === 'admin') {
    out.openReports = await Report.countDocuments({ status: 'open' });
    out.hearingsDue = await Hearing.countDocuments({ status: 'scheduled', scheduledAt: { $lte: new Date() } });
  }
  if (user.role === 'client') out.offers = await clientOffers(user._id);
  if (user.role === 'provider' && user.status === 'approved') out.sessionAlert = await providerSessionAlert(user._id);
  return json({ user: out });
});

// Update name / phone (used after Google sign-up to add the phone number)
export const PATCH = handler(async (req) => {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, 'Please log in to continue.');
  const { firstName, lastName, phone } = await readBody(req);
  if (phone !== undefined) {
    const clean = normalizePhone(phone);
    if (!clean) throw new HttpError(400, 'Please enter a valid phone number (10 digits).');
    user.phone = clean;
  }
  if (firstName?.trim()) user.firstName = firstName.trim();
  if (lastName?.trim()) user.lastName = lastName.trim();
  if (firstName || lastName) user.name = `${user.firstName || ''} ${user.lastName || ''}`.trim();
  await user.save();
  return json({ user: publicUser(user) });
});
