import bcrypt from 'bcryptjs';
import { handler, json, readBody, requireUser, HttpError, publicUser, issueToken } from '@/lib/api';
import { User } from '@/lib/models';

// The admin updates name, email and password directly — no email link needed
export const PATCH = handler(async (req) => {
  const admin = await requireUser(['admin']);
  const { firstName, lastName, email, newPassword } = await readBody(req);

  if (firstName !== undefined || lastName !== undefined) {
    const first = String(firstName ?? admin.firstName ?? '').trim();
    const last = String(lastName ?? admin.lastName ?? '').trim();
    if (!first) throw new HttpError(400, 'Please enter a first name.');
    admin.firstName = first;
    admin.lastName = last;
    admin.name = `${first} ${last}`.trim();
  }
  if (email !== undefined) {
    const clean = String(email).toLowerCase().trim();
    if (!/^\S+@\S+\.\S+$/.test(clean)) throw new HttpError(400, 'Please enter a valid email address.');
    if (clean !== admin.email && (await User.exists({ email: clean }))) throw new HttpError(409, 'Another account already uses this email.');
    admin.email = clean;
  }
  if (newPassword) {
    if (String(newPassword).length < 8) throw new HttpError(400, 'Admin password must be at least 8 characters.');
    admin.password = await bcrypt.hash(String(newPassword), 10);
  }
  admin.emailVerified = true;
  await admin.save();
  // fresh token so the name shown in this tab updates
  return json({ user: publicUser(admin), token: await issueToken(admin) });
});
