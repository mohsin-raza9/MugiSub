import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, Bell, BookHeart, CircleHelp, Clock3, Download, Gamepad2, Heart, MessageSquare, UserRound } from 'lucide-react';
import DashboardSignOut from '@/components/public/DashboardSignOut';
import { getCurrentSession } from '@/lib/server-auth';
import { prisma } from '@/lib/prisma';
import { loadDashboardData, userActivityWhere } from '@/lib/user-dashboard-query';
import styles from './dashboard.module.css';

export const metadata: Metadata = { title: 'Your dashboard', description: 'Your MugiSub account and recent activity.' };

const dateFormat = new Intl.DateTimeFormat('en', { year: 'numeric', month: 'short', day: 'numeric' });

export default async function ProfilePage() {
  let session;
  try {
    session = await getCurrentSession();
  } catch {
    return <DashboardError />;
  }
  if (!session?.user) redirect('/auth?redirect=%2Fprofile');
  if (session.user.banned) redirect('/');

  const userId = session.user.id;
  const where = userActivityWhere(userId);
  const dashboard = await loadDashboardData({
    profile: () => prisma.profile.findUnique({ where: where.profile, select: { displayName: true, bio: true } }),
    reviews: () => prisma.review.findMany({ where: where.reviews, orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, createdAt: true, title: true, anime: { select: { title: true, slug: true } } } }),
    uploads: () => prisma.subtitle.findMany({ where: where.subtitleUploads, orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, createdAt: true, languageName: true, anime: { select: { title: true, slug: true } }, episode: { select: { anime: { select: { title: true, slug: true } } } } } }),
    updates: () => prisma.newsPost.findMany({ where: { isPublished: true, relatedAnime: { some: {} } }, orderBy: { publishedAt: 'desc' }, take: 3, select: { id: true, title: true, excerpt: true, publishedAt: true, relatedAnime: { take: 1, select: { anime: { select: { title: true, slug: true } } } } } }),
  });

  const activity = [
    ...dashboard.reviews.data.map(item => ({ id: `review-${item.id}`, date: item.createdAt, label: `Reviewed ${item.anime.title}`, detail: item.title, slug: item.anime.slug })),
    ...dashboard.uploads.data.map(item => ({ id: `upload-${item.id}`, date: item.createdAt, label: `Uploaded a ${item.languageName} subtitle`, detail: item.anime?.title ?? item.episode?.anime.title ?? 'Title unavailable', slug: item.anime?.slug ?? item.episode?.anime.slug ?? null })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 5);

  const name = dashboard.profile.data?.displayName || session.user.name || 'MugiSub member';
  const initial = name.trim().charAt(0).toUpperCase() || 'M';
  return <div className={styles.dashboard}>
    <header className={styles.intro}>
      <div><p className={styles.eyebrow}>YOUR MUGISUB SPACE</p><h1>Welcome back, {name}.</h1><p>Keep your favourite stories close and see what is new.</p></div>
      <Link className={styles.textLink} href="/titles">Explore the catalog <ArrowRight size={17} aria-hidden="true" /></Link>
    </header>

    <section className={styles.profileCard} aria-labelledby="profile-heading">
      <span className={styles.avatar} aria-hidden="true">{initial}</span>
      <div className={styles.profileDetails}><p className={styles.eyebrow}>YOUR PROFILE</p><h2 id="profile-heading">{name}</h2><p>{session.user.email}</p>{dashboard.profile.data?.bio && <p className={styles.bio}>{dashboard.profile.data.bio}</p>}{dashboard.profile.error && <QueryNotice />}</div>
    </section>

    <Link className={styles.gameCard} href="/#anime-game-title"><span className={styles.gameIcon}><Gamepad2 size={24} aria-hidden="true" /></span><span className={styles.gameCopy}><span className={styles.eyebrow}>ANIME BREAK</span><span className={styles.gameTitle}>Play Anime Game</span><span>Choose your hero and take on the puzzle challenge.</span></span><ShareArrow /></Link>

    <div className={styles.contentGrid}>
      <section className={`${styles.panel} ${styles.activityPanel}`} aria-labelledby="activity-heading">
        <div className={styles.panelHeading}><Clock3 size={21} aria-hidden="true" /><h2 id="activity-heading">Activity History</h2></div>
        <p className={styles.panelNote}>Your MugiSub activity and saved stories.</p>
        <nav className={styles.activityTabs} aria-label="Dashboard activity sections"><a href="#recent-activity">Recent activity</a><a href="#favorite-titles">Favorites</a><a href="#download-history">Downloads</a><a href="#anime-updates">Anime updates</a></nav>
        <section className={styles.activitySection} id="recent-activity" aria-labelledby="recent-activity-heading"><div className={styles.subheading}><UserRound size={18} aria-hidden="true" /><h3 id="recent-activity-heading">Recent activity</h3></div>{(dashboard.reviews.error || dashboard.uploads.error) && <QueryNotice />}{activity.length ? <ul className={styles.list}>{activity.map(item => <li key={item.id}><span className={styles.listDate}>{dateFormat.format(item.date)}</span><strong>{item.label}</strong><p>{item.detail}</p>{item.slug && <Link href={`/anime/${encodeURIComponent(item.slug)}`}>View title <ArrowRight size={14} aria-hidden="true" /></Link>}</li>)}</ul> : <div className={styles.empty}><UserRound size={26} aria-hidden="true" /><p>No account activity yet.</p><span>Your own reviews and subtitle uploads will appear here when available.</span></div>}</section>
        <section className={styles.activitySection} id="favorite-titles" aria-labelledby="favorite-titles-heading"><div className={styles.subheading}><Heart size={18} aria-hidden="true" /><h3 id="favorite-titles-heading">Favorite titles</h3></div><div className={styles.inlineEmpty}><BookHeart size={20} aria-hidden="true" /><p>MugiSub does not currently store favorite titles for your account.</p><Link href="/titles">Browse titles <ArrowRight size={14} aria-hidden="true" /></Link></div></section>
        <section className={styles.activitySection} id="download-history" aria-labelledby="download-history-heading"><div className={styles.subheading}><Download size={18} aria-hidden="true" /><h3 id="download-history-heading">Download history</h3></div><div className={styles.inlineEmpty}><Download size={20} aria-hidden="true" /><p>Downloads are counted in aggregate, not saved per account.</p><Link href="/titles">Find subtitles <ArrowRight size={14} aria-hidden="true" /></Link></div></section>
        <section className={styles.activitySection} id="anime-updates" aria-labelledby="anime-updates-heading"><div className={styles.subheading}><Bell size={18} aria-hidden="true" /><h3 id="anime-updates-heading">Latest anime updates</h3></div>{dashboard.updates.error ? <QueryNotice /> : dashboard.updates.data.length ? <ul className={styles.list}>{dashboard.updates.data.map(item => <li key={item.id}><span className={styles.listDate}>{item.publishedAt ? dateFormat.format(item.publishedAt) : 'Published update'}</span><strong>{item.title}</strong>{item.excerpt && <p>{item.excerpt}</p>}{item.relatedAnime[0]?.anime.slug && <Link href={`/anime/${encodeURIComponent(item.relatedAnime[0].anime.slug)}`}>View {item.relatedAnime[0].anime.title} <ArrowRight size={14} aria-hidden="true" /></Link>}</li>)}</ul> : <div className={styles.inlineEmpty}><Bell size={20} aria-hidden="true" /><p>No published anime updates yet. Personal notifications are not available.</p></div>}</section>
      </section>
      <aside className={styles.sideStack}>
        <section className={styles.panel} aria-labelledby="quick-actions-heading"><div className={styles.panelHeading}><ArrowRight size={21} aria-hidden="true" /><h2 id="quick-actions-heading">Quick Actions</h2></div><div className={styles.quickActions}><Link href="/titles">Find subtitles <ArrowRight size={16} aria-hidden="true" /></Link><Link href="/titles?category=Anime">Browse anime <ArrowRight size={16} aria-hidden="true" /></Link><Link href="/#anime-game-title">Play Anime Game <Gamepad2 size={16} aria-hidden="true" /></Link><Link href="/contact">Contact MugiSub <MessageSquare size={16} aria-hidden="true" /></Link></div></section>
        <section className={styles.feedbackCard} aria-labelledby="feedback-heading"><div className={styles.feedbackIcon}><MessageSquare size={20} aria-hidden="true" /></div><h2 id="feedback-heading">Help Us Improve</h2><p>Share feedback, report a bug, or suggest a feature.</p><div className={styles.feedbackActions}><Link href="/contact">Send feedback <ShareArrow /></Link><Link href="/contact">Report a bug <ShareArrow /></Link><Link href="/contact">Suggest a feature <ShareArrow /></Link></div><small>The contact page prepares an email draft in your mail app.</small></section>
        <section className={styles.panel} aria-labelledby="account-heading"><div className={styles.panelHeading}><CircleHelp size={21} aria-hidden="true" /><h2 id="account-heading">Account</h2></div><dl className={styles.accountList}><div><dt>Email status</dt><dd>{session.user.emailVerified ? 'Verified' : 'Not verified'}</dd></div></dl><div className={styles.actions}><Link href="/auth">Account details</Link><DashboardSignOut /></div><small>Password reset is available from the sign-in page.</small></section>
      </aside>
    </div>
  </div>;
}

function DashboardError() {
  return <div className={styles.dashboard}><div className={styles.error} role="alert"><h1>Your dashboard could not load.</h1><p>Please try again in a moment.</p><a href="/profile">Retry <ArrowRight size={16} aria-hidden="true" /></a></div></div>;
}

function QueryNotice() {
  return <p className={styles.queryNotice} role="status">This section could not refresh. <a href="/profile">Retry</a></p>;
}

function ShareArrow() {
  return <svg className={styles.shareArrow} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h6v6" /><path d="m20 4-9 9" /><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" /></svg>;
}
