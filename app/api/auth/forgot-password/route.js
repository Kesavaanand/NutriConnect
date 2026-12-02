import { handler, json, readBody } from '@/lib/api';
import { User } from '@/lib/models';
import { emailConfigured } from '@/lib/email';
import { sendResetLink } from '@/lib/reset';

// Emails a one-time reset link. Always answers the same way, so nobody can test which emails are registered.
export const POST = handler(async (req) => {
  const { email } = await readBody(req);
  const clean = String(email || '').toLowerCase().trim();
  const reply = { ok: true, message: 'If an account exists for this email, a password reset link has been sent. Please check your inbox (and spam folder).', emailConfigured: emailConfigured() };
  const user = await User.findOne({ email: clean });
  if (!user || (user.role === 'provider' && user.status === 'terminated')) return json(reply);
  await sendResetLink(user, req); // quietly limited to one email per minute
  return json(reply);
});
