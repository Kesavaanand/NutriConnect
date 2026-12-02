import { sendEmail, resetEmail, emailConfigured } from './email';
import { hashValue, newResetToken, siteUrl, RESET_TTL_MS, RESEND_WAIT_MS } from './otp';

/**
 * Creates a one-time password link (valid 30 minutes) and emails it to the user.
 * Returns { sent, waitSeconds } — at most one email per minute.
 */
export async function sendResetLink(user, req) {
  const last = user.resetToken?.sentAt ? new Date(user.resetToken.sentAt).getTime() : 0;
  const wait = last + RESEND_WAIT_MS - Date.now();
  if (wait > 0) return { sent: false, waitSeconds: Math.ceil(wait / 1000), emailConfigured: emailConfigured() };

  const token = newResetToken();
  user.resetToken = { hash: hashValue(`${user._id}:${token}`), expiresAt: new Date(Date.now() + RESET_TTL_MS), sentAt: new Date() };
  await user.save();
  const link = `${siteUrl(req)}/reset-password?email=${encodeURIComponent(user.email)}&token=${token}`;
  await sendEmail({ to: user.email, toName: user.name, ...resetEmail(user.firstName || user.name, link) });
  return { sent: true, waitSeconds: 0, emailConfigured: emailConfigured() };
}
