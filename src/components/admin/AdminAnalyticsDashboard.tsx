'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Captions, Users } from 'lucide-react';

type Range = 'daily' | 'weekly' | 'monthly';
type Bucket = { key: string; label: string; count: number };
type Comparison = { current: number; previous: number; changePercent: number | null };
type DashboardData = {
  totalUsers: number;
  totalLoginEvents: number;
  logins: { buckets: Bucket[]; current: Comparison; uniqueUsers: Comparison };
  publishedSubtitles: {
    total: number;
    categories: Record<'Movie' | 'TV Series' | 'Drama' | 'Anime', number>;
    unmapped: number;
  };
  recentUploads: { id: string; name: string; category: string; language: string; createdAt: string; status: string }[];
  trackingNote: string;
};

const ranges: { value: Range; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];
const numberFormat = new Intl.NumberFormat('en');
const dateFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });

function Change({ value }: { value: Comparison }) {
  const direction = value.current > value.previous ? 'up' : value.current < value.previous ? 'down' : 'same';
  const label = value.changePercent === null
    ? 'New activity'
    : `${Math.abs(value.changePercent).toFixed(1)}% ${direction === 'up' ? 'increase' : direction === 'down' ? 'decrease' : 'change'}`;
  const Icon = direction === 'up' ? ArrowUpRight : direction === 'down' ? ArrowDownRight : ArrowRight;
  return <span className={`inline-flex items-center gap-1 text-xs font-semibold ${direction === 'up' ? 'text-[#48745A]' : direction === 'down' ? 'text-[#A34E49]' : 'text-[#766B7C]'}`}>
    <Icon size={14} aria-hidden="true" />{label} <span className="font-normal text-[#766B7C]">vs prior period</span>
  </span>;
}

function LoginChart({ buckets }: { buckets: Bucket[] }) {
  const width = 760;
  const height = 220;
  const left = 30;
  const right = 12;
  const top = 16;
  const bottom = 28;
  const max = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const points = buckets.map((bucket, index) => ({
    ...bucket,
    x: left + (buckets.length < 2 ? 0 : index * (width - left - right) / (buckets.length - 1)),
    y: top + (height - top - bottom) * (1 - bucket.count / max),
  }));
  const line = points.map(({ x, y }, index) => `${index ? 'L' : 'M'}${x},${y}`).join(' ');
  const labelIndexes = [...new Set([0, Math.floor((points.length - 1) / 4), Math.floor((points.length - 1) / 2), Math.floor((3 * (points.length - 1)) / 4), points.length - 1])];

  if (!buckets.some((bucket) => bucket.count > 0)) {
    return <div className="grid h-56 place-items-center rounded-xl bg-[#F7F3EB] text-center text-sm text-[#766B7C]">No recorded login events in this period.</div>;
  }

  return <div className="overflow-x-auto rounded-xl bg-[#F7F3EB] p-3">
    <svg viewBox={`0 0 ${width} ${height}`} className="h-56 min-w-[620px] w-full overflow-visible" role="img" aria-label="Login events over time">
      <title>Recorded login events over time</title>
      {[0, 0.5, 1].map((fraction) => {
        const y = top + (height - top - bottom) * fraction;
        return <g key={fraction}>
          <line x1={left} x2={width - right} y1={y} y2={y} stroke="#DED4C8" strokeDasharray="4 5" />
          <text x={left - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#766B7C">{Math.round(max * (1 - fraction))}</text>
        </g>;
      })}
      <path d={line} fill="none" stroke="#745A72" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {points.map((point) => <circle key={point.key} cx={point.x} cy={point.y} r="4" fill="#FFFDF9" stroke="#745A72" strokeWidth="2" tabIndex={0} aria-label={`${point.label}: ${numberFormat.format(point.count)} login events`}>
        <title>{`${point.label}: ${numberFormat.format(point.count)} login events`}</title>
      </circle>)}
      {labelIndexes.map((index) => {
        const point = points[index];
        return point ? <text key={point.key} x={point.x} y={height - 5} textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'} fontSize="10" fill="#766B7C">{point.label}</text> : null;
      })}
    </svg>
  </div>;
}

function DashboardSkeleton() {
  return <div className="space-y-5" role="status" aria-label="Loading analytics">
    <div className="grid gap-3 sm:grid-cols-3">{[1, 2, 3].map((key) => <div key={key} className="h-28 animate-pulse rounded-2xl bg-[#EDE5DA]" />)}</div>
    <div className="h-80 animate-pulse rounded-2xl bg-[#EDE5DA]" />
    <div className="h-64 animate-pulse rounded-2xl bg-[#EDE5DA]" />
  </div>;
}

export default function AdminAnalyticsDashboard() {
  const [range, setRange] = useState<Range>('daily');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(`/api/admin/analytics?range=${range}`, { cache: 'no-store', signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load dashboard analytics.');
        setData(result as DashboardData);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load dashboard analytics.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [range, refreshKey]);

  return <div className="space-y-7">
    <section aria-labelledby="overview-title">
      <p className="mb-2 text-xs font-semibold uppercase tracking-[.16em] text-[#8C7B87]">Administration</p>
      <h1 id="overview-title">Overview</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-[#766B7C]">A clear view of recorded sign-ins and published subtitle collection activity.</p>
    </section>

    {error ? <section className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-6" role="alert">
      <h2 className="text-xl">Analytics couldn’t load</h2>
      <p className="mt-2 text-sm text-[#766B7C]">{error}</p>
      <button type="button" onClick={() => setRefreshKey((current) => current + 1)} className="mt-4 rounded-xl bg-[#2B223A] px-4 py-2 text-sm font-semibold text-white">Try again</button>
    </section> : loading || !data ? <DashboardSkeleton /> : <>
      <section className="grid gap-3 sm:grid-cols-3" aria-label="Account overview">
        <article className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-5">
          <div className="flex items-center justify-between text-sm text-[#766B7C]"><span>Registered users</span><Users size={18} aria-hidden="true" /></div>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-[#2B223A]">{numberFormat.format(data.totalUsers)}</p>
          <p className="mt-1 text-xs text-[#766B7C]">All accounts</p>
        </article>
        <article className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-5">
          <div className="flex items-center justify-between text-sm text-[#766B7C]"><span>Recorded login events</span><ArrowRight size={18} aria-hidden="true" /></div>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-[#2B223A]">{numberFormat.format(data.totalLoginEvents)}</p>
          <p className="mt-1 text-xs text-[#766B7C]">All time, since event tracking began</p>
        </article>
        <article className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-5">
          <div className="flex items-center justify-between text-sm text-[#766B7C]"><span>Unique users in period</span><Users size={18} aria-hidden="true" /></div>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-[#2B223A]">{numberFormat.format(data.logins.uniqueUsers.current)}</p>
          <div className="mt-2"><Change value={data.logins.uniqueUsers} /></div>
        </article>
      </section>

      <section aria-labelledby="login-heading" className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#8C7B87]">Authentication</p>
            <h2 id="login-heading" className="mt-1">Login activity</h2>
            <p className="mt-2 text-sm text-[#766B7C]">{numberFormat.format(data.logins.current.current)} recorded events in this period</p>
            <div className="mt-2"><Change value={data.logins.current} /></div>
          </div>
          <div className="flex w-fit rounded-xl border border-[#E6DDD2] bg-[#F7F3EB] p-1" role="group" aria-label="Login activity time range">
            {ranges.map((item) => <button key={item.value} type="button" aria-pressed={range === item.value} onClick={() => setRange(item.value)} className={`rounded-lg px-3 py-2 text-sm font-medium ${range === item.value ? 'bg-[#2B223A] text-white' : 'text-[#554A5E] hover:bg-white'}`}>{item.label}</button>)}
          </div>
        </div>
        <div className="mt-5"><LoginChart buckets={data.logins.buckets} /></div>
        <p className="mt-3 text-xs leading-5 text-[#766B7C]">Each event is a recorded session creation. Unique users count each account once per selected period.</p>
      </section>

      <section aria-labelledby="subtitle-heading" className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-[#F1EBE2] text-[#745A72]"><Captions size={19} aria-hidden="true" /></span>
          <div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#8C7B87]">Published collection</p><h2 id="subtitle-heading" className="mt-0.5">Subtitle library</h2></div>
        </div>
        <Link href="/admin/subtitles?mode=upload" className="inline-flex w-fit items-center gap-2 rounded-xl bg-[#2B223A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#44334D]">Upload subtitle <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[
            ['Movie', data.publishedSubtitles.categories.Movie],
            ['TV Series', data.publishedSubtitles.categories['TV Series']],
            ['Drama', data.publishedSubtitles.categories.Drama],
            ['Anime', data.publishedSubtitles.categories.Anime],
            ['Total published', data.publishedSubtitles.total],
          ].map(([label, count]) => <div key={label} className="rounded-xl bg-[#F7F3EB] p-4">
            <p className="text-xs font-semibold text-[#766B7C]">{label}</p>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-[#2B223A]">{numberFormat.format(Number(count))}</p>
          </div>)}
        </div>
        {data.publishedSubtitles.unmapped > 0 && <p className="mt-3 text-xs leading-5 text-[#766B7C]">{numberFormat.format(data.publishedSubtitles.unmapped)} published subtitle{data.publishedSubtitles.unmapped === 1 ? '' : 's'} have no unambiguous category mapping and are included only in the total.</p>}
        <p className="mt-3 text-xs leading-5 text-[#766B7C]">Counts include published subtitles linked to published titles. Explicit title category is used first; legacy records fall back to title type.</p>
      </section>

      <section aria-labelledby="recent-heading" className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-5 sm:p-6">
        <div className="flex items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#8C7B87]">Latest additions</p><h2 id="recent-heading" className="mt-1">Recently uploaded subtitles</h2></div><span className="text-xs text-[#766B7C]">Newest first</span></div>
        {data.recentUploads.length === 0 ? <p className="mt-5 rounded-xl bg-[#F7F3EB] p-5 text-sm text-[#766B7C]">No published subtitles are available yet.</p> : <ul className="mt-4 divide-y divide-[#E6DDD2]">
          {data.recentUploads.map((upload) => <li key={upload.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0"><p className="truncate text-sm font-semibold text-[#2B223A]">{upload.name}</p><p className="mt-1 text-xs text-[#766B7C]">{upload.language}</p></div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-[#F1EBE2] px-2.5 py-1 font-medium text-[#554A5E]">{upload.category}</span>
              <span className="rounded-full bg-[#EAF0E8] px-2.5 py-1 font-medium text-[#48745A]">{upload.status}</span>
              <time className="text-[#766B7C]" dateTime={upload.createdAt}>{dateFormat.format(new Date(upload.createdAt))}</time>
            </div>
          </li>)}
        </ul>}
      </section>

      <p className="text-xs leading-5 text-[#766B7C]">{data.trackingNote} Earlier sign-ins are not reconstructed from current sessions.</p>
    </>}
  </div>;
}
