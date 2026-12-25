'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, CheckCircle2, CircleAlert, LoaderCircle, Search, Shield, UserRoundX, Users, X } from 'lucide-react';

type Role = 'User' | 'Developer' | 'SEO' | 'SuperAdmin';
type UserRecord = {
  id: string;
  name: string;
  username: string | null;
  email: string;
  emailVerified: boolean;
  role: Role;
  banned: boolean | null;
  banReason: string | null;
  createdAt: string;
};
type StatsData = { totalUsers: number; activeUsers: number; bannedUsers: number };
type Confirmation =
  | { kind: 'role'; user: UserRecord; role: Role }
  | { kind: 'ban'; user: UserRecord; banned: boolean };

const roles: Role[] = ['User', 'Developer', 'SEO', 'SuperAdmin'];
const dateFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });

function roleStyle(role: Role) {
  if (role === 'SuperAdmin') return 'bg-[#FCE8E5] text-[#8E342E]';
  if (role === 'Developer') return 'bg-[#EEE7F3] text-[#5D426D]';
  if (role === 'SEO') return 'bg-[#EAEAF4] text-[#45446F]';
  return 'bg-[#F1EBE2] text-[#554A5E]';
}

function Status({ user }: { user: UserRecord }) {
  return <div className="flex flex-wrap gap-1.5">
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${user.banned ? 'bg-[#FCE8E5] text-[#8E342E]' : 'bg-[#EAF0E8] text-[#3E644B]'}`}>
      <span aria-hidden="true" className={`size-1.5 rounded-full ${user.banned ? 'bg-[#B13935]' : 'bg-[#48745A]'}`} />
      {user.banned ? 'Banned' : 'Active'}
    </span>
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${user.emailVerified ? 'bg-[#EAF0E8] text-[#3E644B]' : 'bg-[#F1EBE2] text-[#685C6A]'}`}>
      {user.emailVerified ? <CheckCircle2 size={12} aria-hidden="true" /> : <CircleAlert size={12} aria-hidden="true" />}
      {user.emailVerified ? 'Verified' : 'Unverified'}
    </span>
  </div>;
}

export default function UserManagementWorkspace({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [stats, setStats] = useState<StatsData>({ totalUsers: 0, activeUsers: 0, bannedUsers: 0 });
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [banReason, setBanReason] = useState('Administrative suspension');
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const fetchUsers = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (roleFilter) params.set('role', roleFilter);
    try {
      const response = await fetch(`/api/admin/users?${params.toString()}`, { cache: 'no-store', signal });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || 'Could not load users. Try again.');
      setUsers(Array.isArray(result?.users) ? result.users : []);
      if (result?.stats) setStats(result.stats);
    } catch (cause) {
      if (signal?.aborted || (cause instanceof Error && cause.name === 'AbortError')) return;
      setError(cause instanceof Error ? cause.message : 'Could not load users. Try again.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [roleFilter, search]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void fetchUsers(controller.signal), search ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort(new DOMException('User list request superseded', 'AbortError'));
    };
  }, [fetchUsers, refreshKey, search]);

  const beginConfirmation = (next: Confirmation) => {
    if (next.kind === 'ban' && next.banned) setBanReason('Administrative suspension');
    setConfirmation(next);
  };

  const submitConfirmation = async () => {
    if (!confirmation) return;
    const { user } = confirmation;
    const payload = confirmation.kind === 'role'
      ? { userId: user.id, role: confirmation.role }
      : { userId: user.id, banned: confirmation.banned, banReason: confirmation.banned ? banReason : null };
    setActionLoading(user.id);
    setNotice(null);
    try {
      const response = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || 'Could not update this account.');
      setConfirmation(null);
      setNotice({
        kind: 'success',
        message: confirmation.kind === 'role'
          ? `${user.name || user.email} is now ${confirmation.role}.`
          : `${user.name || user.email} was ${confirmation.banned ? 'banned' : 'unbanned'}.`,
      });
      setRefreshKey((value) => value + 1);
    } catch (cause) {
      setNotice({ kind: 'error', message: cause instanceof Error ? cause.message : 'Could not update this account.' });
    } finally {
      setActionLoading(null);
    }
  };

  const userActions = (user: UserRecord) => {
    const isSelf = user.id === currentUserId;
    return <div className="flex flex-wrap gap-2">
      <label className="sr-only" htmlFor={`role-${user.id}`}>Role for {user.name || user.email}</label>
      <select
        id={`role-${user.id}`}
        aria-label={`Role for ${user.name || user.email}`}
        className="min-h-11 min-w-28 rounded-lg border border-[#E6DDD2] bg-[#FFFDF9] px-2.5 text-xs font-semibold"
        value={user.role}
        disabled={isSelf || actionLoading === user.id}
        onChange={(event) => beginConfirmation({ kind: 'role', user, role: event.target.value as Role })}
      >
        {roles.map((role) => <option key={role} value={role}>{role}</option>)}
      </select>
      <button
        type="button"
        disabled={isSelf || actionLoading === user.id}
        onClick={() => beginConfirmation({ kind: 'ban', user, banned: !user.banned })}
        className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${user.banned ? 'border border-[#E6DDD2] bg-[#FFFDF9] text-[#554A5E] hover:bg-[#F1EBE2]' : 'bg-[#B13935] text-white hover:bg-[#8E342E]'}`}
        title={isSelf ? 'You cannot change your own account status' : undefined}
      >
        {actionLoading === user.id ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <UserRoundX size={14} aria-hidden="true" />}
        {user.banned ? 'Unban' : 'Ban'}
      </button>
    </div>;
  };

  return <div className="space-y-6">
    <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-[.16em] text-[#8C7B87]">SuperAdmin workspace</p>
        <h1 id="users-title">Users</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[#766B7C]">Search accounts, review access status, and manage roles or suspensions.</p>
      </div>
      <button type="button" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 self-start rounded-xl border border-[#E6DDD2] bg-[#FFFDF9] px-4 text-sm font-semibold text-[#554A5E] transition-colors hover:bg-[#F1EBE2] disabled:opacity-60 sm:self-auto">
        <LoaderCircle size={16} className={loading ? 'animate-spin' : ''} aria-hidden="true" />Refresh
      </button>
    </section>

    {notice && <div className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${notice.kind === 'success' ? 'border-[#D6E3D5] bg-[#EDF4EB] text-[#355A3F]' : 'border-[#F0D1CD] bg-[#FCE8E5] text-[#84352F]'}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
      <span className="flex items-center gap-2">{notice.kind === 'success' ? <Check size={16} /> : <CircleAlert size={16} />}{notice.message}</span>
      <button type="button" className="rounded p-1" aria-label="Dismiss message" onClick={() => setNotice(null)}><X size={16} /></button>
    </div>}

    <section className="grid gap-3 sm:grid-cols-3" aria-label="User account totals">
      {[
        { label: 'Registered accounts', value: stats.totalUsers, icon: Users },
        { label: 'Active accounts', value: stats.activeUsers, icon: CheckCircle2 },
        { label: 'Banned accounts', value: stats.bannedUsers, icon: Shield },
      ].map(({ label, value, icon: Icon }) => <article key={label} className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 text-sm text-[#766B7C]"><span>{label}</span><Icon size={18} aria-hidden="true" /></div>
        <p className="mt-2 text-2xl font-semibold tracking-tight text-[#2B223A]">{new Intl.NumberFormat('en').format(value)}</p>
      </article>)}
    </section>

    <section className="overflow-hidden rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9]" aria-labelledby="user-list-heading">
      <div className="flex flex-col gap-1 border-b border-[#E6DDD2] px-4 py-4 sm:px-5">
        <h2 id="user-list-heading">Account directory</h2>
        <p className="text-xs text-[#766B7C]">{users.length} listed · {stats.totalUsers} registered total. The existing API returns at most 100 matching records.</p>
      </div>
      <div className="grid gap-3 border-b border-[#E6DDD2] bg-[#FAF7F1] p-4 sm:grid-cols-[minmax(0,1fr)_190px] sm:px-5">
        <label className="relative block">
          <span className="sr-only">Search users by name, username, or email</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#766B7C]" aria-hidden="true" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} type="search" maxLength={200} placeholder="Search name, username, or email" className="min-h-11 w-full rounded-xl border border-[#E6DDD2] bg-[#FFFDF9] pl-10 pr-3 text-sm" />
        </label>
        <label className="block">
          <span className="sr-only">Filter by role</span>
          <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)} className="min-h-11 w-full rounded-xl border border-[#E6DDD2] bg-[#FFFDF9] px-3 text-sm font-medium">
            <option value="">All roles</option>{roles.map((role) => <option key={role} value={role}>{role}</option>)}
          </select>
        </label>
      </div>

      {loading ? <div className="grid min-h-56 place-items-center p-8 text-sm text-[#766B7C]" role="status"><span className="flex items-center gap-2"><LoaderCircle size={18} className="animate-spin" aria-hidden="true" />Loading accounts…</span></div>
        : error ? <div className="grid min-h-56 place-items-center p-6 text-center" role="alert"><div><CircleAlert size={24} className="mx-auto text-[#B13935]" aria-hidden="true" /><h3 className="mt-3 font-semibold text-[#2B223A]">Accounts couldn’t load</h3><p className="mt-1 text-sm text-[#766B7C]">{error}</p><button type="button" onClick={() => setRefreshKey((value) => value + 1)} className="mt-4 rounded-xl bg-[#2B223A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#493749]">Try again</button></div></div>
        : users.length === 0 ? <div className="grid min-h-56 place-items-center p-6 text-center"><div><Users size={24} className="mx-auto text-[#8C7B87]" aria-hidden="true" /><h3 className="mt-3 font-semibold text-[#2B223A]">No matching accounts</h3><p className="mt-1 text-sm text-[#766B7C]">Try another search or clear the role filter.</p></div></div>
        : <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead><tr><th className="px-5 py-3">Account</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Created</th><th className="px-4 py-3">Actions</th></tr></thead>
              <tbody>{users.map((user) => <tr key={user.id} className="border-t border-[#E6DDD2] align-middle">
                <td className="max-w-[310px] px-5 py-4"><p className="truncate font-semibold text-[#2B223A]">{user.name || 'Unnamed account'}</p><p className="truncate text-xs text-[#766B7C]">{user.username ? `@${user.username} · ` : ''}{user.email}</p></td>
                <td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${roleStyle(user.role)}`}>{user.role}</span></td>
                <td className="px-4 py-4"><Status user={user} /></td>
                <td className="whitespace-nowrap px-4 py-4 text-xs text-[#766B7C]"><time dateTime={user.createdAt}>{dateFormat.format(new Date(user.createdAt))}</time></td>
                <td className="px-4 py-4">{userActions(user)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <ul className="divide-y divide-[#E6DDD2] md:hidden">
            {users.map((user) => <li key={user.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-semibold text-[#2B223A]">{user.name || 'Unnamed account'}</p><p className="break-all text-xs text-[#766B7C]">{user.username ? `@${user.username} · ` : ''}{user.email}</p></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${roleStyle(user.role)}`}>{user.role}</span></div>
              <Status user={user} />
              <p className="text-xs text-[#766B7C]">Joined <time dateTime={user.createdAt}>{dateFormat.format(new Date(user.createdAt))}</time></p>
              {userActions(user)}
            </li>)}
          </ul>
        </>}
    </section>

    {confirmation && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#211A2B]/55 p-4" onKeyDown={(event) => { if (event.key === 'Escape' && !actionLoading) setConfirmation(null); }}>
      <section className="my-auto w-full max-w-lg rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-5 shadow-2xl sm:p-6" role="dialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-description">
        <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#8C7B87]">Confirm account change</p><h2 id="confirm-title" className="mt-2">{confirmation.kind === 'role' ? 'Change this user’s role?' : confirmation.banned ? 'Ban this account?' : 'Unban this account?'}</h2></div><button type="button" disabled={Boolean(actionLoading)} className="rounded-lg p-2 text-[#766B7C] hover:bg-[#F1EBE2]" aria-label="Close confirmation" onClick={() => setConfirmation(null)}><X size={18} /></button></div>
        <p id="confirm-description" className="mt-3 break-words text-sm leading-6 text-[#766B7C]">{confirmation.kind === 'role' ? <>Change <strong className="text-[#2B223A]">{confirmation.user.name || confirmation.user.email}</strong> from {confirmation.user.role} to {confirmation.role}?</> : <>{confirmation.banned ? 'Suspend' : 'Restore access for'} <strong className="text-[#2B223A]">{confirmation.user.name || confirmation.user.email}</strong>? {confirmation.banned ? 'They will no longer be able to use their account.' : 'They will be able to use their account again.'}</>}</p>
        {confirmation.kind === 'ban' && confirmation.banned && <label className="mt-4 block text-sm font-semibold text-[#554A5E]">Reason<textarea value={banReason} maxLength={500} rows={3} onChange={(event) => setBanReason(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-[#E6DDD2] bg-[#FFFDF9] p-3 text-sm font-normal" /></label>}
        <div className="mt-6 flex flex-col-reverse justify-end gap-2 sm:flex-row"><button type="button" autoFocus disabled={Boolean(actionLoading)} onClick={() => setConfirmation(null)} className="min-h-10 rounded-xl border border-[#E6DDD2] px-4 text-sm font-semibold text-[#554A5E] hover:bg-[#F1EBE2]">Cancel</button><button type="button" disabled={Boolean(actionLoading) || (confirmation.kind === 'ban' && confirmation.banned && !banReason.trim())} onClick={() => void submitConfirmation()} className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-60 ${confirmation.kind === 'ban' && confirmation.banned ? 'bg-[#B13935] hover:bg-[#8E342E]' : 'bg-[#2B223A] hover:bg-[#493749]'}`}>{actionLoading ? <LoaderCircle size={15} className="animate-spin" /> : null}{actionLoading ? 'Saving…' : confirmation.kind === 'role' ? 'Confirm role change' : confirmation.banned ? 'Confirm ban' : 'Confirm unban'}</button></div>
      </section>
    </div>}
  </div>;
}
