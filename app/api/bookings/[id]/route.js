import { handler, json, requireUser } from '@/lib/api';
import { getBookingFor, withWindow } from '@/lib/bookings';
import { razorpayEnabled } from '@/lib/payments';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req, { params }) => {
  const user = await requireUser(['client', 'provider', 'admin']);
  const booking = await getBookingFor(user, params.id);
  return json({ booking: withWindow(booking.toObject()), paymentMode: razorpayEnabled() ? 'razorpay' : 'demo', serverNow: Date.now() });
});
