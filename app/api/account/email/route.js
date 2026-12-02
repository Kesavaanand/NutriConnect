import { handler, json, requireUser, readBody, HttpError, publicUser } from '@/lib/api';
import { User } from '@/lib/models';
import { sendEmail, emailConfigured, emailChangeCodeEmail, emailChangedNotice } from '@/lib/email';
import { hashValue, newOtp, safeEqual, OTP_TTL_MS, OTP_MAX_ATTEMPTS, RESEND_WAIT_MS } from '@/lib/otp';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const hashFor = (user, email, code) => hashValue(`email-change:${user._id}:${email}:${code}`);

/**
 * Clients and dieticians change their login email in two steps:
 *   POST  { newEmail }  → a 6-digit code is sent to the NEW address
 *   PATCH { code }      → if the code is right, the email is changed (and the old address is told)
 * DELETE cancels a pending change.
 */
export const POST = handler(async (req) => {
  const user = await requireUser(['client', 'provider'], { allowUnapproved: true });
  const { newEmail } = await readBody(req);
  const email = String(newEmail || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Please enter a valid email address.');
  if (email === user.email) throw new HttpError(400, 'This is already your email.');
  if (await User.exists({ email, _id: { $ne: user._id } })) throw new HttpError(409, 'Another account already uses this email.');

  const last = user.emailChange?.sentAt ? new Date(user.emailChange.sentAt).getTime() : 0;
  const wait = last + RESEND_WAIT_MS - Date.now();
  if (wait > 0) throw new HttpError(429, `Please wait ${Math.ceil(wait / 1000)} seconds before asking for a new code.`);

  const code = newOtp();
  user.emailChange = { email, hash: hashFor(user, email, code), expiresAt: new Date(Date.now() + OTP_TTL_MS), attempts: 0, sentAt: new Date() };
  await user.save();
  const name = user.firstName || user.name;
  await sendEmail({ to: email, toName: user.name, ...emailChangeCodeEmail(name, code, email) });
  return json({ ok: true, pendingEmail: email, emailConfigured: emailConfigured() });
});

export const PATCH = handler(async (req) => {
  const user = await requireUser(['client', 'provider'], { allowUnapproved: true });
  const { code } = await readBody(req);
  const ch = user.emailChange;
  if (!ch?.email || !ch.hash) throw new HttpError(400, 'Enter your new email first to get a code.');
  if (new Date(ch.expiresAt).getTime() < Date.now()) throw new HttpError(400, 'This code has expired. Please ask for a new one.');
  if ((ch.attempts || 0) >= OTP_MAX_ATTEMPTS) throw new HttpError(429, 'Too many wrong codes. Please ask for a new one.');
  if (!safeEqual(ch.hash, hashFor(user, ch.email, String(code || '').trim()))) {
    user.emailChange.attempts = (ch.attempts || 0) + 1;
    await user.save();
    const left = OTP_MAX_ATTEMPTS - user.emailChange.attempts;
    throw new HttpError(400, left > 0 ? `Wrong code. ${left} attempt${left > 1 ? 's' : ''} left.` : 'Too many wrong codes. Please ask for a new one.');
  }
  // Someone may have signed up with that email in the meantime
  if (await User.exists({ email: ch.email, _id: { $ne: user._id } })) throw new HttpError(409, 'Another account already uses this email.');

  const oldEmail = user.email;
  user.email = ch.email;
  user.emailVerified = true;
  user.emailChange = undefined;
  user.resetToken = undefined; // old password links stop working
  await user.save();
  const name = user.firstName || user.name;
  await sendEmail({ to: oldEmail, toName: user.name, ...emailChangedNotice(name, user.email) }).catch(() => {});
  return json({ ok: true, user: publicUser(user) });
});

export const DELETE = handler(async () => {
  const user = await requireUser(['client', 'provider'], { allowUnapproved: true });
  user.emailChange = undefined;
  await user.save();
  return json({ ok: true });
});
