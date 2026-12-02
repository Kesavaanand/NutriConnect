import { handler, json, readBody, requireUser, HttpError } from '@/lib/api';
import { SupportTicket } from '@/lib/models';
import { sendEmail, emailConfigured } from '@/lib/email';

export const dynamic = 'force-dynamic';

// A client or dietician sees their own support messages
export const GET = handler(async () => {
  const user = await requireUser(['client', 'provider'], { allowUnapproved: true });
  const tickets = await SupportTicket.find({ user: user._id }).sort({ createdAt: -1 }).limit(50).lean();
  return json({ tickets });
});

// ...and sends a new one to the admin
export const POST = handler(async (req) => {
  const user = await requireUser(['client', 'provider'], { allowUnapproved: true });
  const { subject, message } = await readBody(req);
  const s = String(subject || '').trim().slice(0, 150);
  const m = String(message || '').trim().slice(0, 3000);
  if (!s || m.length < 10) throw new HttpError(400, 'Please add a subject and describe your question (at least 10 characters).');
  const recent = await SupportTicket.countDocuments({ user: user._id, createdAt: { $gt: new Date(Date.now() - 60 * 60 * 1000) } });
  if (recent >= 5) throw new HttpError(429, 'You have sent several messages in the last hour. Please wait for a reply.');
  const ticket = await SupportTicket.create({ user: user._id, role: user.role, subject: s, message: m });

  // Let the admin know by email (if email is set up)
  const to = process.env.SUPPORT_EMAIL || process.env.EMAIL_FROM;
  if (emailConfigured() && to) {
    sendEmail({
      to,
      subject: `[NutriConnect support] ${s}`,
      text: `From: ${user.name} <${user.email}> (${user.role})\n\n${m}`,
      html: `<p><b>From:</b> ${user.name} &lt;${user.email}&gt; (${user.role})</p><p style="white-space:pre-wrap">${m.replace(/</g, '&lt;')}</p><p>Reply from the admin panel → Support inbox.</p>`,
    }).catch(() => {});
  }
  return json({ ticket }, 201);
});
