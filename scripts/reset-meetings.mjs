/**
 * Clears every UPCOMING / OPEN meeting so all dieticians start with a free calendar.
 *
 *   npm run reset-meetings              → shows what would be removed (nothing is changed)
 *   npm run reset-meetings -- --confirm → removes them
 *
 * Removed: bookings that are waiting for payment, waiting for the dietician, or accepted (not yet completed),
 *          plus their chat messages and time reservations.
 * Kept untouched: completed meetings, declined / cancelled / missed meetings, feedback, reports, users, packages.
 * Earnings: the amounts of removed meetings are carried forward, so the dietician "Earnings" card and the
 *           admin "Revenue collected" card show exactly the same numbers as before.
 */
import mongoose from 'mongoose';

const CONFIRM = process.argv.includes('--confirm');
const OPEN = ['pending_payment', 'requested', 'accepted'];

if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is not set. Run this from the project folder with your .env file in place.');
  process.exit(1);
}
await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection.db;
const col = (n) => db.collection(n);

const open = await col('bookings').find({ status: { $in: OPEN } }).toArray();
const users = new Map((await col('users').find({ _id: { $in: [...new Set(open.flatMap((b) => [b.provider, b.client]).map(String))].map((id) => new mongoose.Types.ObjectId(id)) } }).project({ name: 1 }).toArray()).map((u) => [String(u._id), u.name]));

// Same rules as the dashboards:
//   dietician "Earnings" = payment.amount of accepted + completed bookings
//   admin "Revenue collected" = payment.amount of paid, not refunded bookings
const perProvider = new Map();
let revenue = 0;
for (const b of open) {
  const amt = b.payment?.amount || 0;
  if (b.status === 'accepted' && amt) perProvider.set(String(b.provider), (perProvider.get(String(b.provider)) || 0) + amt);
  if (b.payment?.status === 'paid' && b.payment?.refundStatus !== 'refunded') revenue += amt;
}

console.log(`\nOpen meetings found: ${open.length}`);
for (const s of OPEN) console.log(`  ${s.padEnd(16)} ${open.filter((b) => b.status === s).length}`);
for (const b of open.sort((a, c) => `${a.date}${a.timeSlot}`.localeCompare(`${c.date}${c.timeSlot}`))) {
  console.log(`  - ${b.date} ${b.timeSlot}  ${users.get(String(b.provider)) || '?'} ← ${users.get(String(b.client)) || '?'}  (${b.status}, ₹${b.payment?.amount || 0})`);
}
console.log('\nEarnings carried forward (totals on the dashboards stay the same):');
for (const [p, amt] of perProvider) console.log(`  ${users.get(p) || p}: ₹${amt}`);
console.log(`  Admin revenue: ₹${revenue}`);
console.log(`\nKept: ${await col('bookings').countDocuments({ status: { $nin: OPEN } })} completed / declined / cancelled / missed meetings.`);

if (!CONFIRM) {
  console.log('\nNothing was changed. To remove these meetings, run:\n  npm run reset-meetings -- --confirm\n');
  await mongoose.disconnect();
  process.exit(0);
}

const ids = open.map((b) => b._id);
const now = new Date();
const note = `Meetings cleared on ${now.toISOString().slice(0, 10)}`;
const carries = [...perProvider].map(([p, amt]) => ({ provider: new mongoose.Types.ObjectId(p), earnings: amt, revenue: 0, note, createdAt: now, updatedAt: now }));
if (revenue) carries.push({ provider: null, earnings: 0, revenue, note, createdAt: now, updatedAt: now });
if (carries.length) await col('earningscarries').insertMany(carries);
const msgs = await col('messages').deleteMany({ booking: { $in: ids } });
await col('slotlocks').deleteMany({ booking: { $in: ids } });
const del = await col('bookings').deleteMany({ _id: { $in: ids } });
console.log(`\nDone: removed ${del.deletedCount} meeting(s) and ${msgs.deletedCount} chat message(s). Every dietician's calendar is free again.\n`);
await mongoose.disconnect();
