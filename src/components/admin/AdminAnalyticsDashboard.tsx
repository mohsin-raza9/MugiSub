'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Captions, Clapperboard, LoaderCircle, RefreshCw, Users } from 'lucide-react';
import { authClient } from '@/lib/auth-client';

type PublishedCategory = 'Movie' | 'TV Series' | 'Drama' | 'Anime';
type Comparison = { current: number; previous: number; changePercent: number | null };
type DashboardData = {
  totalUsers: number;
  logins: {
    buckets: { key: string; label: string; count: number; uniqueUsers: number }[];
    current: Comparison;
    uniqueUsers: Comparison;
  };
  newUsers: Comparison;
  publishedSubtitles: { total: number; categories: Record<PublishedCategory, number>; unmapped: number };
  recentUploads: { id: string; name: string; category: string; language: string; createdAt: string; status: string }[];
  trackingNote?: string;
};
type UserPreview = { id: string; name: string | null; username: string | null; role: string; createdAt: string; banned: boolean };
type AnalyticsRange = '7d' | '30d' | '90d';

const numberFormat = new Intl.NumberFormat('en');
const dateFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });
const rangeOptions: { value: AnalyticsRange; label: string }[] = [
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
];

function isAbortError(error: unknown) {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError';
}

function formatDelta(value: number | null) {
  if (value === null) return 'No previous-period baseline';
  if (value === 0) return 'No change vs previous period';
  return `${value > 0 ? '+' : ''}${Math.round(value)}% vs previous period`;
}

function TrendGraph({ data, range, onRangeChange }: { data: DashboardData; range: AnalyticsRange; onRangeChange: (range: AnalyticsRange) => void }) {
  const points = useMemo(() => {
    const buckets = data.logins.buckets;
    const max = Math.max(1, ...buckets.flatMap((bucket) => [bucket.count, bucket.uniqueUsers]));
    const x = (index: number) => 38 + (index * 624) / Math.max(1, buckets.length - 1);
    const y = (value: number) => 206 - (value / max) * 176;
    return {
      events: buckets.map((bucket, index) => `${x(index)},${y(bucket.count)}`).join(' '),
      unique: buckets.map((bucket, index) => `${x(index)},${y(bucket.uniqueUsers)}`).join(' '),
      marks: buckets.filter((_, index) => buckets.length <= 7 || index % Math.ceil(buckets.length / 7) === 0 || index === buckets.length - 1),
      max,
    };
  }, [data.logins.buckets]);
  const buckets = data.logins.buckets;

  return <section aria-labelledby="traffic-heading" className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-5 sm:p-6">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#8C7B87]">Account activity</p><h2 id="traffic-heading" className="mt-1">User traffic and growth</h2><p className="mt-2 text-sm text-[#766B7C]">Login events and distinct users from persisted authentication audit records.</p></div>
      <div className="flex rounded-xl border border-[#E6DDD2] bg-[#F7F3EB] p-1" role="group" aria-label="User trend range">
        {rangeOptions.map((option) => <button key={option.value} type="button" aria-pressed={range === option.value} onClick={() => onRangeChange(option.value)} className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF665B] ${range === option.value ? 'bg-[#2B223A] text-white' : 'text-[#554A5E] hover:bg-[#EDE5DA]'}`}>{option.label}</button>)}
      </div>
    </div>
    {data.logins.current.current === 0 && data.logins.current.previous === 0 ? <p className="mt-5 rounded-xl bg-[#F7F3EB] p-5 text-sm text-[#766B7C]">No persisted login events are available for this period yet. User counts below still use registered account records.</p> : <>
      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#554A5E]" aria-label="Chart legend"><span className="inline-flex items-center gap-2"><span className="h-0.5 w-5 bg-[#E66C5C]" />Login events</span><span className="inline-flex items-center gap-2"><span className="h-0.5 w-5 bg-[#745A72]" />Unique users per day</span></div>
      <div className="mt-2 w-full min-w-0 overflow-x-auto" aria-label="Login activity chart">
        <svg viewBox="0 0 700 245" role="img" aria-labelledby="traffic-chart-title traffic-chart-desc" className="h-auto min-w-[540px] w-full overflow-visible">
          <title id="traffic-chart-title">Login activity over the last {range}</title>
          <desc id="traffic-chart-desc">Two lines show persisted login event totals and unique users for each day. The vertical scale runs from zero to {numberFormat.format(points.max)}.</desc>
          {[0, 1, 2, 3].map((line) => { const y = 30 + line * 58; return <g key={line}><line x1="38" x2="662" y1={y} y2={y} stroke="#E6DDD2" strokeWidth="1" /><text x="30" y={y + 4} textAnchor="end" fill="#8C7B87" fontSize="10">{numberFormat.format(Math.round(points.max * (1 - line / 3)))}</text></g>; })}
          <polyline points={points.events} fill="none" stroke="#E66C5C" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points={points.unique} fill="none" stroke="#745A72" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          {buckets.map((bucket, index) => { const x = 38 + (index * 624) / Math.max(1, buckets.length - 1); const yEvent = 206 - (bucket.count / points.max) * 176; const yUnique = 206 - (bucket.uniqueUsers / points.max) * 176; return <g key={bucket.key}><circle cx={x} cy={yEvent} r="3" fill="#E66C5C"><title>{bucket.label}: {bucket.count} login events</title></circle><circle cx={x} cy={yUnique} r="3" fill="#745A72"><title>{bucket.label}: {bucket.uniqueUsers} unique users</title></circle></g>; })}
          {points.marks.map((bucket) => { const index = buckets.indexOf(bucket); const x = 38 + (index * 624) / Math.max(1, buckets.length - 1); return <text key={bucket.key} x={x} y="232" textAnchor="middle" fill="#766B7C" fontSize="10">{bucket.label}</text>; })}
        </svg>
      </div>
    </>}
  </section>;
}

function DashboardSkeleton() {
  return <div className="space-y-5" role="status" aria-label="Loading admin overview">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{[1, 2, 3, 4, 5].map((key) => <div key={key} className="h-24 animate-pulse rounded-2xl bg-[#EDE5DA]" />)}</div>
    <div className="h-72 animate-pulse rounded-2xl bg-[#EDE5DA]" />
  </div>;
}

export default function AdminAnalyticsDashboard() {
  const { data: session } = authClient.useSession();
  const isSuperAdmin = session?.user?.role === 'SuperAdmin';
  const [data, setData] = useState<DashboardData | null>(null);
  const [users, setUsers] = useState<UserPreview[]>([]);
  const [usersError, setUsersError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<AnalyticsRange>('30d');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    const isCurrent = () => current && !controller.signal.aborted;
    const load = async () => {
      setLoading(true);
      setError(null);
      setUsersError(false);
      try {
        const analyticsResponse = await fetch(`/api/admin/analytics?range=${range}`, { cache: 'no-store', signal: controller.signal });
        const result = await analyticsResponse.json();
        if (!isCurrent()) return;
        if (!analyticsResponse.ok) throw new Error(result.error || 'Could not load the admin overview.');
        setData(result as DashboardData);
        if (isSuperAdmin) {
          try {
            const usersResponse = await fetch('/api/admin/users', { cache: 'no-store', signal: controller.signal });
            const userResult = await usersResponse.json();
            if (!isCurrent()) return;
            if (!usersResponse.ok || !Array.isArray(userResult.users)) setUsersError(true);
            else setUsers(userResult.users.slice(0, 5));
          } catch (cause) {
            if (isCurrent() && !isAbortError(cause)) setUsersError(true);
          }
        } else setUsers([]);
      } catch (cause) {
        if (!isCurrent() || controller.signal.aborted || isAbortError(cause)) return;
        setError(cause instanceof Error ? cause.message : 'Could not load the admin overview.');
      } finally {
        if (isCurrent()) setLoading(false);
      }
    };
    void load();
    return () => {
      current = false;
      if (!controller.signal.aborted) controller.abort();
    };
  }, [isSuperAdmin, range, refreshKey]);

  return <div className="space-y-6">
    <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="mb-2 text-xs font-semibold uppercase tracking-[.16em] text-[#8C7B87]">Administration</p><h1>Admin overview</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-[#766B7C]">User activity and published subtitle totals from current database records.</p></div>
      <div className="flex flex-wrap gap-2">
        <Link href="/admin/anime" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#E6DDD2] bg-[#FFFDF9] px-4 text-sm font-semibold text-[#554A5E] hover:bg-[#F1EBE2]"><Clapperboard size={16} aria-hidden="true" />Manage titles</Link>
        <Link href="/admin/subtitles?mode=upload" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#2B223A] px-4 text-sm font-semibold text-white hover:bg-[#44334D]"><Captions size={16} aria-hidden="true" />Upload subtitle</Link>
      </div>
    </section>

    {error ? <section className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-6" role="alert">
      <h2 className="text-xl">Admin overview couldn’t load</h2><p className="mt-2 text-sm text-[#766B7C]">{error}</p>
      <button type="button" onClick={() => setRefreshKey((current) => current + 1)} className="mt-4 rounded-xl bg-[#2B223A] px-4 py-2 text-sm font-semibold text-white">Try again</button>
    </section> : loading || !data ? <DashboardSkeleton /> : <>
      <section aria-label="User summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Registered users', value: data.totalUsers, note: 'All registered accounts' },
          { label: 'Unique users', value: data.logins.uniqueUsers.current, note: formatDelta(data.logins.uniqueUsers.changePercent) },
          { label: 'New users', value: data.newUsers.current, note: formatDelta(data.newUsers.changePercent) },
          { label: 'Login events', value: data.logins.current.current, note: formatDelta(data.logins.current.changePercent) },
        ].map(({ label, value, note }) => <article key={label} className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-4"><p className="text-xs font-semibold text-[#766B7C]">{label}</p><p className="mt-2 text-2xl font-semibold tracking-tight text-[#2B223A]">{numberFormat.format(value)}</p><p className="mt-1 text-xs text-[#8C7B87]">{note}</p></article>)}
      </section>

      <TrendGraph data={data} range={range} onRangeChange={setRange} />
      {data.trackingNote && <p className="-mt-3 text-xs leading-5 text-[#766B7C]">{data.trackingNote}</p>}

      <section aria-labelledby="user-preview-heading" className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#8C7B87]">Accounts</p><h2 id="user-preview-heading" className="mt-1">Recent users</h2><p className="mt-2 text-sm text-[#766B7C]">New registrations from the existing SuperAdmin user list.</p></div>{isSuperAdmin && <Link href="/admin/users" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#E6DDD2] px-3 text-sm font-semibold text-[#554A5E] hover:bg-[#F1EBE2]"><Users size={15} aria-hidden="true" />Manage users</Link>}</div>
        {!isSuperAdmin ? <p className="mt-4 rounded-xl bg-[#F7F3EB] p-4 text-sm text-[#766B7C]">Recent account details are available to SuperAdmin accounts. Your overview still includes aggregate user counts and login trends.</p> : usersError ? <p className="mt-4 rounded-xl bg-[#F7F3EB] p-4 text-sm text-[#766B7C]" role="status">Recent users are temporarily unavailable.</p> : users.length === 0 ? <p className="mt-4 rounded-xl bg-[#F7F3EB] p-4 text-sm text-[#766B7C]">No user records are available.</p> : <ul className="mt-3 divide-y divide-[#E6DDD2]">{users.map((user) => <li key={user.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-[#2B223A]">{user.name || user.username || 'Unnamed account'}</p><p className="mt-1 text-xs text-[#766B7C]">{user.role}{user.banned ? ' · Suspended' : ''}</p></div><time className="text-xs text-[#766B7C]" dateTime={user.createdAt}>{dateFormat.format(new Date(user.createdAt))}</time></li>)}</ul>}
      </section>

      <section aria-label="Published subtitle totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {([['Movie', data.publishedSubtitles.categories.Movie], ['TV Series', data.publishedSubtitles.categories['TV Series']], ['Drama', data.publishedSubtitles.categories.Drama], ['Anime', data.publishedSubtitles.categories.Anime], ['Total published', data.publishedSubtitles.total]] as const).map(([label, count]) => <article key={label} className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-4"><p className="text-xs font-semibold text-[#766B7C]">{label}</p><p className="mt-2 text-2xl font-semibold tracking-tight text-[#2B223A]">{numberFormat.format(count)}</p></article>)}
      </section>
      {data.publishedSubtitles.unmapped > 0 && <p className="text-xs leading-5 text-[#766B7C]">{numberFormat.format(data.publishedSubtitles.unmapped)} published subtitles have no unambiguous category mapping and are included only in the total.</p>}
      <section aria-labelledby="recent-heading" className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-5 sm:p-6">
        <div className="flex items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#8C7B87]">Latest additions</p><h2 id="recent-heading" className="mt-1">Recently uploaded subtitles</h2></div><button type="button" onClick={() => setRefreshKey((current) => current + 1)} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#E6DDD2] px-3 text-sm font-semibold text-[#554A5E] hover:bg-[#F1EBE2] disabled:opacity-60"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} aria-hidden="true" />Refresh</button></div>
        {data.recentUploads.length === 0 ? <p className="mt-5 rounded-xl bg-[#F7F3EB] p-5 text-sm text-[#766B7C]">No published subtitles are available yet.</p> : <ul className="mt-4 divide-y divide-[#E6DDD2]">{data.recentUploads.map((upload) => <li key={upload.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="truncate text-sm font-semibold text-[#2B223A]">{upload.name}</p><p className="mt-1 text-xs text-[#766B7C]">{upload.language}</p></div><div className="flex flex-wrap items-center gap-2 text-xs"><span className="rounded-full bg-[#F1EBE2] px-2.5 py-1 font-medium text-[#554A5E]">{upload.category}</span><span className="rounded-full bg-[#EAF0E8] px-2.5 py-1 font-medium text-[#48745A]">{upload.status}</span><time className="text-[#766B7C]" dateTime={upload.createdAt}>{dateFormat.format(new Date(upload.createdAt))}</time></div></li>)}</ul>}
      </section>
    </>}
    {loading && data && <p className="sr-only" role="status"><LoaderCircle size={16} />Refreshing overview data</p>}
  </div>;
}
