import { handler, json, readBody, requireUser, HttpError } from '@/lib/api';
import { SupportTicket } from '@/lib/models';
import { sendEmail } from '@/lib/email';

// Admin replies to a support message (the user sees it on their Support page and gets an email)
export const PATCH = handler(async (req, { params }) => {
  await requireUser(['admin']);
  const { reply, status } = await readBody(req);
  const ticket = await SupportTicket.findById(params.id).populate('user', 'name email firstName');
  if (!ticket) throw new HttpError(404, 'Message not found.');
  if (reply !== undefined) {
    const r = String(reply).trim().slice(0, 3000);
    if (!r) throw new HttpError(400, 'Reply cannot be empty.');
    ticket.reply = r;
    ticket.repliedAt = new Date();
    ticket.status = 'answered';
    if (ticket.user?.email) {
      sendEmail({
        to: ticket.user.email,
        toName: ticket.user.name,
        subject: `Re: ${ticket.subject} — NutriConnect support`,
        text: `Hi ${ticket.user.firstName || ticket.user.name},\n\n${r}\n\n— NutriConnect support`,
        html: `<p>Hi ${ticket.user.firstName || ticket.user.name},</p><p style="white-space:pre-wrap">${r.replace(/</g, '&lt;')}</p><p>— NutriConnect support</p>`,
      }).catch(() => {});
    }
  }
  if (['open', 'answered', 'closed'].includes(status)) ticket.status = status;
  await ticket.save();
  return json({ ticket });
});
