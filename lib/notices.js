import { User } from './models';
import { sendEmail } from './email';
import { windowLabel, dateLabel } from './time';

const box = (title, body) => `
<div style="font-family:Arial,Helvetica,sans-serif;background:#f6f5f0;padding:24px">
  <div style="max-width:500px;margin:auto;background:#fff;border-radius:16px;padding:28px;border:1px solid #e5e7eb">
    <p style="margin:0 0 16px;font-size:20px;font-weight:bold;color:#10231b">Nutri<span style="color:#1a7d53">Connect</span></p>
    <h2 style="margin:0 0 12px;font-size:18px;color:#10231b">${title}</h2>${body}
  </div>
</div>`;

/** When a dietician accepts a booking: tell them exactly when they must start, and tell the client when it begins. */
export async function sendSessionNotices(booking) {
  const [provider, client] = await Promise.all([
    User.findById(booking.provider).select('name firstName email'),
    User.findById(booking.client).select('name firstName email'),
  ]);
  const when = `${dateLabel(booking.date)}, ${windowLabel(booking)}`;
  const kind = booking.type === 'trial' ? 'free 10-minute trial' : '1-hour live session';
  const jobs = [];
  if (provider?.email) {
    const text = `You are required to start the ${kind} with ${client?.name || 'your client'} on ${when}. ` +
      `Only you can start it, from the booking page. If you do not start it in this window, the session is marked as missed, ` +
      `the client is refunded and it is reported to the admin — repeated reports lead to suspension for irresponsible behaviour.`;
    jobs.push(sendEmail({
      to: provider.email, toName: provider.name,
      subject: `Session to start: ${when}`,
      text,
      html: box('You have a session to start', `
        <p style="color:#475569">Client: <b>${client?.name || ''}</b> · ${kind}</p>
        <p style="font-size:18px;font-weight:bold;color:#1a7d53;margin:14px 0">${when}</p>
        <p style="color:#475569">Only <b>you</b> can start this chat, from the booking page, inside this time window. The timer counts from the moment you start.</p>
        <p style="background:#fef2f2;color:#991b1b;padding:12px;border-radius:10px">If you do not start it in this window, it is marked as <b>missed</b>, the client is refunded and the admin is notified. Repeated misses lead to <b>suspension</b> for irresponsible behaviour.</p>`),
    }).catch(() => {}));
  }
  if (client?.email) {
    jobs.push(sendEmail({
      to: client.email, toName: client.name,
      subject: `Your session is confirmed: ${when}`,
      text: `${provider?.name || 'Your expert'} confirmed your ${kind} on ${when}. Open your booking at that time — your expert will start the live chat.`,
      html: box('Your session is confirmed', `
        <p style="color:#475569">${provider?.name || 'Your expert'} confirmed your ${kind}.</p>
        <p style="font-size:18px;font-weight:bold;color:#1a7d53;margin:14px 0">${when}</p>
        <p style="color:#475569">Open your booking page at that time — your expert will start the live chat. If they don't, you are refunded automatically.</p>`),
    }).catch(() => {}));
  }
  await Promise.all(jobs);
}
