import { handler, json, requireUser } from '@/lib/api';
import { SupportTicket } from '@/lib/models';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  await requireUser(['admin']);
  const status = new URL(req.url).searchParams.get('status') || 'open';
  const tickets = await SupportTicket.find(status === 'all' ? {} : { status })
    .sort({ createdAt: -1 }).limit(200).populate('user', 'name email role').lean();
  return json({ tickets });
});
