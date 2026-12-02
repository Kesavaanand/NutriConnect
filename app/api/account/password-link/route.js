import { handler, json, requireUser, HttpError } from '@/lib/api';
import { sendResetLink } from '@/lib/reset';

// Clients and dieticians change their password through a link sent to their email
export const POST = handler(async (req) => {
  const user = await requireUser(['client', 'provider'], { allowUnapproved: true });
  const r = await sendResetLink(user, req);
  if (!r.sent) throw new HttpError(429, `A link was sent less than a minute ago. Please wait ${r.waitSeconds} seconds before asking again.`);
  return json({ ok: true, email: user.email, emailConfigured: r.emailConfigured });
});
