'use client';

import { useContext, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, Captions, Search, Download, Film, Clapperboard, Tv, Clock3, Star } from 'lucide-react';
import { useAnimeStore, type AnimeItem } from '@/store/animeStore';
import { categories, PublicLanguageContext } from './PublicSiteShell';

export type PublicTitle = AnimeItem & {
  category?: string | null;
  subtitleLanguages?: string[];
  cardDescription?: string | null;
  userRating?: number | null;
  userRatingCount?: number;
};
export function titleCategory(title: PublicTitle) {
  if (title.category) return title.category;
  if (title.type === 'Movie') return 'Movies';
  if (title.type === 'Drama') return 'Dramas';
  return title.type === 'TV' ? 'Series' : 'Anime';
}
export function categoryLabel(category: string) {
  return ({ Movies: 'Movie', Series: 'TV Series', Dramas: 'Drama', Anime: 'Anime' } as Record<string, string>)[category] || category;
}
export function Poster({ title, priority = false }: { title: PublicTitle; priority?: boolean }) {
  return <div className="ms-poster">{title.image ? (

    <img src={title.image} alt={`${title.title} poster`} width="300" height="450" loading={priority ? 'eager' : 'lazy'} decoding="async" />
  ) : <div className="ms-no-poster"><Captions size={36} /><span>Artwork unavailable</span></div>}</div>;
}
function SubtitleLanguages({ title }: { title: PublicTitle }) {
  const languages = title.subtitleLanguages ?? [];
  if (!languages.length) return null;
  return <div className="ms-card-languages" aria-label="Available subtitle languages">
    {languages.slice(0, 3).map(language => <span key={language}>{language}</span>)}
    {languages.length > 3 && <span className="ms-card-languages-more">+{languages.length - 3} more</span>}
  </div>;
}
export function RatingBadge({ title, detail = false }: { title: PublicTitle; detail?: boolean }) {
  const rating = title.userRating;
  const count = title.userRatingCount ?? 0;
  const available = typeof rating === 'number' && count > 0;
  return <span className={`ms-rating-badge${detail ? ' ms-rating-badge-detail' : ''}${available ? '' : ' ms-rating-unavailable'}`} aria-label={available ? `MugiSub user rating ${rating.toFixed(1)} out of 10 from ${count} ratings` : 'No MugiSub user ratings yet'}>
    {available ? <><Star size={13} fill="currentColor" aria-hidden="true" /><span>{rating.toFixed(1)}<small>{detail ? '/10' : '/10 · MugiSub'}</small></span>{detail && <small className="ms-rating-source">{count} {count === 1 ? 'rating' : 'ratings'}</small>}</> : 'Not rated'}
  </span>;
}
function TitleCard({ title, compact = false }: { title: PublicTitle; compact?: boolean }) {
  const languageCount = title.subtitleLanguages?.length ?? 0;
  const releaseDate = title.releaseDate ? new Date(title.releaseDate) : new Date(title.createdAt);
  const displayYear = Number.isNaN(releaseDate.getTime()) ? 'Date unavailable' : String(releaseDate.getUTCFullYear());
  return <Link className={`ms-title-card${compact ? ' ms-title-card-compact' : ''}`} href={`/anime/${title.id}`} aria-label={`Open ${title.title} subtitle details`}>
    <div className="ms-card-art">
      <Poster title={title} />
      {languageCount > 0 && <span className="ms-availability-badge"><Captions size={12} aria-hidden="true" />Subtitles</span>}
      <RatingBadge title={title} />
    </div>
    <h3>{title.title}</h3>
    <div className="ms-card-meta"><span>{displayYear}</span><span>{categoryLabel(titleCategory(title))}</span></div>
    {title.cardDescription && <p className="ms-card-description">{title.cardDescription}</p>}
    <SubtitleLanguages title={title} />
  </Link>;
}

export default function Catalogue() {
  const language = useContext(PublicLanguageContext);
  const ur = language === 'ur';
  const params = useSearchParams();
  const query = params.get('q')?.trim() || '';
  const categoryParam = params.get('category')?.trim() || '';
  const screenGroup = params.get('group') === 'screen';
  const sort = params.get('sort') === 'az' ? 'az' : 'recent';
  const isBrowse = params.get('view') === 'all';
  const pageSize = isBrowse ? 12 : 8;
  const rawPage = Number(params.get('page') || 1);
  const { animes, isLoading, error, hasFetched, fetchAnimes } = useAnimeStore();
  useEffect(() => { if (!hasFetched) void fetchAnimes(); }, [fetchAnimes, hasFetched]);
  const allTitles = animes as PublicTitle[];
  const availableCategories = [...new Set([...categories, ...allTitles.map(title => titleCategory(title))])];
  const category = availableCategories.includes(categoryParam) ? categoryParam : '';
  const titles = allTitles.filter(title => (!category || titleCategory(title) === category) && (!screenGroup || titleCategory(title) !== 'Anime') && title.title.toLocaleLowerCase().includes(query.toLocaleLowerCase())).sort((a, b) => sort === 'az' ? a.title.localeCompare(b.title) : Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const pages = Math.max(1, Math.ceil(titles.length / pageSize));
  const page = Math.min(pages, Math.max(1, Number.isFinite(rawPage) ? Math.floor(rawPage) : 1));
  const href = (changes: Record<string, string>) => { const next = new URLSearchParams(params.toString()); Object.entries(changes).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key)); return `/?${next}#catalogue`; };
  return <>
    <div className="ms-home"><section className="ms-hero">
      <div className="ms-hero-copy"><p className="ms-eyebrow"><span /> EVERY STORY, A LITTLE CLOSER</p><h1>{ur ? 'کہانی سنیں۔' : 'Hear the story.'}<br /><span>{ur ? 'ہر لفظ محسوس کریں۔' : 'Feel every word.'}</span></h1><p className="ms-hero-description">{ur ? 'ایسے سب ٹائٹلز تلاش کریں جو ہر کہانی کو قریب لائیں۔' : 'Find the subtitles that bring every story closer.'}</p><form className="ms-hero-search" action="/"><label className="sr-only" htmlFor="hero-query">Search titles</label><Search size={19} aria-hidden="true" /><input id="hero-query" name="q" type="search" placeholder={ur ? "فلم، ٹی وی سیریز یا اینیمی تلاش کریں..." : "Movie, TV series, or anime title..."} defaultValue={query} maxLength={200} /><button type="submit">{ur ? 'تلاش' : 'Search'} <ArrowRight size={17} /></button></form><nav className="ms-hero-tabs" aria-label="Catalogue type"><Link href="/?group=screen#catalogue" aria-current={category !== 'Anime' ? 'page' : undefined}><Clapperboard size={17} /> {ur ? 'فلمیں اور ٹی وی سیریز' : 'Movies & TV series'}</Link><Link href="/?category=Anime#catalogue" aria-current={category === 'Anime' ? 'page' : undefined}><Captions size={17} /> {ur ? 'اینیمی' : 'Anime'}</Link></nav></div>
    </section>
      <nav className="ms-discovery-strip" aria-label="Discover catalogue"><Link href="/?category=Movies&view=all#catalogue"><Clapperboard size={18} strokeWidth={2.6} /> {ur ? 'فلموں کے سب ٹائٹلز' : 'Movie subtitles'} <ArrowRight className="ms-discovery-arrow" size={16} strokeWidth={2.8} aria-hidden="true" /></Link><Link href="/?category=Series&view=all#catalogue"><Tv size={18} strokeWidth={2.6} /> {ur ? 'ٹی وی سیریز کے سب ٹائٹلز' : 'TV series subtitles'} <ArrowRight className="ms-discovery-arrow" size={16} strokeWidth={2.8} aria-hidden="true" /></Link><Link href="/?category=Dramas&view=all#catalogue"><Captions size={18} strokeWidth={2.6} /> {ur ? 'ڈراموں کے سب ٹائٹلز' : 'Drama subtitles'} <ArrowRight className="ms-discovery-arrow" size={16} strokeWidth={2.8} aria-hidden="true" /></Link><Link href="/?category=Anime&view=all#catalogue"><Captions size={18} strokeWidth={2.6} /> {ur ? 'اینیمی سب ٹائٹلز' : 'Anime subtitles'} <ArrowRight className="ms-discovery-arrow" size={16} strokeWidth={2.8} aria-hidden="true" /></Link></nav>
      {(query || category || screenGroup || isBrowse || sort !== 'recent') ? <section id="catalogue" className={`ms-catalogue${isBrowse ? ' ms-catalogue-page' : ''}`}>
        <div className="ms-section-heading"><div><p className="ms-eyebrow">{!query && !category && sort === 'recent' ? 'FRESH FROM THE COLLECTION' : 'THE COLLECTION'}</p><h2>{query ? `Results for “${query}”` : category || (sort === 'recent' ? 'Latest additions' : 'Find your next story')}<span className="ms-title-dot">.</span></h2><p>{category ? `Explore ${category.toLowerCase()} and their available subtitles.` : 'Browse the catalogue. Your next great watch starts here.'}</p></div><span className="ms-result-count" role="status">{hasFetched && !isLoading ? `${titles.length} ${titles.length === 1 ? 'title' : 'titles'}` : 'Loading…'}</span></div>
        {isBrowse && <nav className="ms-category-tabs" aria-label="Filter titles by category">
          {[['', 'All titles'], ...availableCategories.map(item => [item, categoryLabel(item)] as [string, string])].map(([value, label]) => <Link key={value || 'all'} href={href({ category: value, group: '', view: 'all', page: '' })} aria-current={(value ? category === value : !category && !screenGroup) ? 'page' : undefined}>{label}</Link>)}
        </nav>}
        <form action="/" className={`ms-filter-bar${isBrowse ? ' ms-catalogue-search' : ''}`} role={isBrowse ? 'search' : undefined}>
          {isBrowse && <label className="ms-catalogue-query"><Search size={17} aria-hidden="true" /><span className="sr-only">Search catalogue titles</span><input type="search" name="q" placeholder="Search titles…" defaultValue={query} maxLength={200} /></label>}
          {!isBrowse && query && <input type="hidden" name="q" value={query} />}
          {category && <input type="hidden" name="category" value={category} />}{screenGroup && <input type="hidden" name="group" value="screen" />}{isBrowse && <input type="hidden" name="view" value="all" />}
          <label className="ms-sort">Sort by<select name="sort" defaultValue={sort} key={sort}><option value="recent">Recently added</option><option value="az">Title A–Z</option></select></label><button className="ms-button" type="submit">Apply</button>
        </form>
        {error ? <div className="ms-empty" role="alert"><h3>The catalogue couldn’t load.</h3><p>Please try again in a moment.</p><button className="ms-button" onClick={() => void fetchAnimes()}>Try again</button></div> : isLoading || !hasFetched ? <div className="ms-title-grid" aria-label="Loading titles" role="status">{Array.from({ length: 6 }, (_, i) => <div className="ms-skeleton" key={i} />)}</div> : titles.length ? <div className={`ms-title-grid${isBrowse ? ' ms-title-grid-all' : ''}`}>{titles.slice((page - 1) * pageSize, page * pageSize).map(title => <TitleCard title={title} key={title.id} />)}</div> : <div className="ms-empty"><Film size={32} /><h3>{query ? 'No matching titles' : 'No titles here yet'}</h3><p>{query ? 'Try another title or explore a different category.' : 'Check back as the collection grows.'}</p></div>}
        {pages > 1 && <nav className="ms-pagination" aria-label="Catalogue pages">{page > 1 ? <Link href={href({ page: String(page - 1) })}>← Previous</Link> : <span />}<span>Page {page} of {pages}</span>{page < pages ? <Link href={href({ page: String(page + 1) })}>Next →</Link> : <span />}</nav>}
      </section> : <div id="catalogue" className="ms-home-shelves"><PosterShelf title={ur ? 'تازہ ترین' : 'Latest additions'} items={titles} href="/?sort=recent&view=all#catalogue" ur={ur} loading={isLoading || !hasFetched} error={error} onRetry={() => void fetchAnimes()} tabs /><PosterShelf title={ur ? 'فلمیں اور ٹی وی سیریز' : 'Movies & TV series'} items={titles.filter(title => titleCategory(title) !== 'Anime')} href="/?group=screen&view=all#catalogue" ur={ur} loading={isLoading || !hasFetched} error={error} onRetry={() => void fetchAnimes()} /></div>}
      <section className="ms-how" id="how-it-works"><div><p className="ms-eyebrow">{ur ? "تلاش سے اسکرین تک" : "FROM SEARCH TO SCREEN"}</p><h2>{ur ? "تین آسان مراحل۔" : "Your story, in three steps."}</h2></div>{[{ icon: Search, title: ur ? 'اپنا عنوان تلاش کریں' : 'Find your title', copy: ur ? 'کیٹلاگ دیکھیں یا اپنی پسند تلاش کریں۔' : 'Explore the collection or search for a favourite.' }, { icon: Captions, title: ur ? 'سب ٹائٹل منتخب کریں' : 'Choose your subtitle', copy: ur ? 'قسط، زبان اور ریلیز تلاش کریں۔' : 'Find your episode, language and release.' }, { icon: Download, title: ur ? 'دیکھنا شروع کریں' : 'Make it movie night', copy: ur ? 'فائل ڈاؤن لوڈ کرکے اپنے پلیئر میں کھولیں۔' : 'Download the file and open it in your player.' }].map((step, i) => <div className="ms-step" key={step.title}><span className="ms-step-number">0{i + 1}</span><step.icon size={22} /><h3>{step.title}</h3><p>{step.copy}</p></div>)}</section>
      <section className="ms-faq" id="faq"><div><p className="ms-eyebrow">GOOD TO KNOW</p><h2>A few helpful answers<span className="ms-title-dot">.</span></h2><p>Everything you need to get from discovery to download.</p></div><div className="ms-faq-list"><details><summary>How do I find subtitles for a title?</summary><p>Search or browse the catalogue, open a title, and choose from its available subtitles.</p></details><details><summary>Can I browse by episode?</summary><p>For episodic titles, the title page groups available subtitles by season or episode.</p></details><details><summary>Which subtitle should I download?</summary><p>Choose an available language and file format that matches your video and player.</p></details></div></section>
      <section className="ms-final"><div><p className="ms-eyebrow">YOUR NEXT STORY AWAITS</p><h2>{ur ? 'کچھ نیا دیکھنے کے لیے تیار ہیں؟' : 'Ready to find something new?'}</h2><p>{ur ? 'کیٹلاگ دیکھیں اور اپنی پسندیدہ کہانیوں کے سب ٹائٹلز تلاش کریں۔' : 'Explore the catalogue and find subtitles for the stories you love.'}</p><Link className="dui-btn ms-button" href="/#catalogue">{ur ? 'کیٹلاگ دیکھیں' : 'Explore the catalogue'} <ArrowRight size={16} /></Link></div></section></div>
  </>;
}
function PosterShelf({ title, items, href, ur, loading, error, onRetry, tabs = false }: { title: string; items: PublicTitle[]; href: string; ur: boolean; loading: boolean; error: string | null; onRetry: () => void; tabs?: boolean }) {
  const rail = useRef<HTMLDivElement>(null);
  return <section className="ms-poster-shelf"><div className="ms-shelf-heading"><div><p className="ms-eyebrow">MUGISUB COLLECTION</p><h2>{title}</h2>{tabs && <nav className="ms-shelf-tabs" aria-label="Latest categories"><Link href="/?sort=recent#catalogue">{ur ? 'تمام عنوانات' : 'All titles'}</Link><Link href="/?category=Anime#catalogue">{ur ? 'اینیمی' : 'Anime'}</Link></nav>}</div><div className="ms-shelf-actions"><Link href={href}>{ur ? 'مزید دیکھیں' : 'Show more'} <ArrowRight size={16} /></Link><button type="button" disabled={items.length < 6} aria-label="Scroll posters left" onClick={() => rail.current?.scrollBy({ left: -460, behavior: 'smooth' })}>‹</button><button type="button" disabled={items.length < 6} aria-label="Scroll posters right" onClick={() => rail.current?.scrollBy({ left: 460, behavior: 'smooth' })}>›</button></div></div>{error ? <div className="ms-shelf-empty" role="alert"><p>The catalogue couldn’t load.</p><button className="ms-button" type="button" onClick={onRetry}>Try again</button></div> : loading ? <div className="ms-shelf-empty" role="status">{ur ? 'لوڈ ہو رہا ہے…' : 'Loading titles…'}</div> : items.length ? <div className="ms-shelf-rail" ref={rail}>{items.slice(0, 8).map(item => <TitleCard title={item} compact key={item.id} />)}</div> : <div className="ms-shelf-empty">{ur ? 'ابھی کوئی عنوان دستیاب نہیں۔' : 'No titles available yet.'}</div>}</section>;
}
