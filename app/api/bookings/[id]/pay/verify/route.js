import { handler, json, readBody, requireUser, HttpError } from '@/lib/api';
import { getBookingFor } from '@/lib/bookings';
import { razorpayEnabled, verifyRazorpaySignature, refundBooking } from '@/lib/payments';

// Step 2: confirm the payment, then the request goes to the dietician.
export const POST = handler(async (req, { params }) => {
  const user = await requireUser(['client']);
  const booking = await getBookingFor(user, params.id, { populate: false });
  const body = await readBody(req);
  // Rare case: the money arrived after the time slot was released → refund it automatically
  if (booking.status === 'cancelled' && razorpayEnabled() && body.razorpay_payment_id &&
      body.razorpay_order_id === booking.payment.orderId &&
      verifyRazorpaySignature(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature)) {
    booking.payment.method = 'razorpay';
    booking.payment.paymentId = body.razorpay_payment_id;
    booking.payment.status = 'paid';
    booking.payment.paidAt = new Date();
    await refundBooking(booking);
    await booking.save();
    throw new HttpError(400, 'The time slot was released before your payment finished, so your payment has been refunded. Please book again.');
  }
  if (booking.status !== 'pending_payment') {
    throw new HttpError(400, booking.status === 'cancelled' && booking.providerNote ? booking.providerNote : 'This booking is already paid or closed.');
  }

  if (razorpayEnabled()) {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;
    if (!razorpay_order_id || razorpay_order_id !== booking.payment.orderId ||
        !verifyRazorpaySignature(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
      throw new HttpError(400, 'Payment could not be verified. If money was deducted it will be refunded automatically.');
    }
    booking.payment.method = 'razorpay';
    booking.payment.paymentId = razorpay_payment_id;
  } else {
    booking.payment.method = 'demo';
    booking.payment.paymentId = `demo_${Date.now()}`;
  }

  booking.payment.status = 'paid';
  booking.payment.paidAt = new Date();
  booking.status = 'requested';
  await booking.save();
  return json({ booking });
});
