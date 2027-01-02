'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Clapperboard, Users, LogOut, Captions } from 'lucide-react';
import { authClient } from '@/lib/auth-client';

const links = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/admin/anime', label: 'Titles', icon: Clapperboard },
  { href: '/admin/subtitles', label: 'Subtitles', icon: Captions },
];

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: session } = authClient.useSession();
  if (!pathname.startsWith('/admin')) return null;
  const role = session?.user?.role;
  const visibleLinks = role === 'Developer' || role === 'SuperAdmin'
    ? role === 'SuperAdmin'
      ? [...links, { href: '/admin/users', label: 'Users', icon: Users }]
      : links
    : [];
  const currentPage = visibleLinks.find(({ href, exact }) => exact ? pathname === href : pathname.startsWith(href));
  const pageLabel = currentPage?.label || 'Workspace';
  return <div className="admin-shell min-h-screen bg-[#F7F3EB] text-[#2B223A] lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
    <aside className="admin-sidebar border-b border-[#E6DDD2] bg-[#FFFDF9] p-5 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-b-0 lg:border-r">
      <Link href="/admin" className="admin-brand mb-8 flex w-full min-w-0 max-w-full flex-nowrap items-center justify-between gap-3" aria-label="MugiSub admin home">
        <img src="/logo-small.svg" alt="MugiSub" className="h-9 w-auto min-w-0 max-w-[calc(100%-4rem)] shrink" />
        <span className="shrink-0 rounded-full bg-[#F7F3EB] px-2.5 py-1 text-[10px] font-semibold tracking-wide text-[#6A606C]">ADMIN</span>
      </Link>
      <p className="mb-3 px-3 text-[10px] font-bold tracking-[.16em] text-[#8C7B87]">WORKSPACE</p>
      <nav className="admin-nav flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible" aria-label="Admin navigation">
        {visibleLinks.map(({ href, label, icon: Icon, exact }) => {
          const active = exact ? pathname === href : pathname.startsWith(href);
          return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${active ? 'bg-[#2B223A] text-[#FFFDF9]' : 'text-[#554A5E] hover:bg-[#F7F3EB] hover:text-[#2B223A]'}`}><Icon size={18} strokeWidth={2.2} />{label}</Link>;
        })}
      </nav>
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#E6DDD2] pt-4 lg:mt-auto">
        <div className="min-w-0"><p className="truncate text-xs font-semibold">{session?.user?.name || 'Admin session'}</p><p className="truncate text-[11px] text-[#766B7C]">{session?.user?.email || 'No email available'}</p><p className="truncate text-[10px] text-[#8C7B87]">{session?.user?.role || 'Administrator'}</p></div>
        <button type="button" onClick={() => void authClient.signOut().then(() => { window.location.href = '/'; })} aria-label="Sign out" className="grid size-9 shrink-0 place-items-center rounded-full border border-[#E6DDD2] text-[#554A5E] transition-colors hover:border-[#2B223A] hover:bg-[#2B223A] hover:text-white"><LogOut size={16} /></button>
      </div>
    </aside>
    <main className="admin-main min-w-0 px-4 pb-8 pt-3 sm:px-7 lg:px-10 lg:pb-10 lg:pt-5">
      <div className="mx-auto w-full max-w-[1500px]">
        <header className="admin-topbar mb-7 flex min-h-12 items-center gap-2 border-b border-[#E6DDD2] pb-4" aria-label="Breadcrumb">
          <div className="flex min-w-0 items-center gap-2 text-xs text-[#766B7C]">
            <Link href="/admin" className="font-medium hover:text-[#2B223A]">Admin</Link><span aria-hidden="true">/</span>
            <span className="truncate font-semibold text-[#2B223A]" aria-current="page">{pageLabel}</span>
          </div>
        </header>
        {children}
      </div>
    </main>
  </div>;
}
