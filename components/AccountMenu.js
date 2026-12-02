'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, UserCog, CalendarCheck, LifeBuoy, FileUp, LogOut, LayoutDashboard } from 'lucide-react';
import { initials } from '@/lib/client';

// Items in the account dropdown, per role
export const ACCOUNT_MENU = {
  client: [
    { href: '/client/account', label: 'Account', icon: UserCog },
    { href: '/client/bookings', label: 'Bookings', icon: CalendarCheck },
    { href: '/client/support', label: 'Support / Contact', icon: LifeBuoy },
  ],
  provider: [
    { href: '/provider/account', label: 'Account', icon: UserCog },
    { href: '/provider/application#document', label: 'Update document', icon: FileUp },
    { href: '/provider/support', label: 'Support / Contact', icon: LifeBuoy },
  ],
  admin: [{ href: '/admin/account', label: 'Account', icon: UserCog }],
};

const ROLE_LABEL = { client: 'Client', provider: 'Dietician', admin: 'Administrator' };

/** [avatar] Dashboard ▾ — the arrow opens Account, Bookings, Support… */
export default function AccountMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <div className="flex items-center rounded-xl border border-slate-200 bg-white shadow-sm">
        <Link href={`/${user.role}`} className="flex items-center gap-2 rounded-l-xl py-1.5 pl-1.5 pr-3 text-sm font-semibold transition hover:bg-brand-50" title="Go to my dashboard">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-100 text-xs font-bold text-brand-700">{initials(user.name) || '?'}</span>
          Dashboard
        </Link>
        <button onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu"
          className={`grid h-11 w-9 place-items-center rounded-r-xl border-l border-slate-200 transition hover:bg-brand-50 ${open ? 'bg-brand-50' : ''}`}>
          <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
            <span className="mt-1.5 inline-block rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">{ROLE_LABEL[user.role]}</span>
          </div>
          <div className="p-1.5">
            <Link href={`/${user.role}`} role="menuitem" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-slate-50"><LayoutDashboard className="h-4 w-4 text-slate-500" />Dashboard</Link>
            {ACCOUNT_MENU[user.role].map((m) => (
              <Link key={m.href} href={m.href} role="menuitem" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-slate-50">
                <m.icon className="h-4 w-4 text-slate-500" />{m.label}
              </Link>
            ))}
          </div>
          <div className="border-t border-slate-100 p-1.5">
            <button onClick={onLogout} role="menuitem" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"><LogOut className="h-4 w-4" />Log out</button>
          </div>
        </div>
      )}
    </div>
  );
}
