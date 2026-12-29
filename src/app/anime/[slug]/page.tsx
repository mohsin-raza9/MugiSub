'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowDown } from 'lucide-react';
import MediaDownloadSection, { type DownloadFile, type Episode, type MediaDownloadProps } from '@/components/MediaDownloadSection';
import { Poster, RatingBadge, categoryLabel, titleCategory, type PublicTitle } from '@/components/public/Catalogue';

type ApiSubtitle = { id: string; format: string; fileUrl: string; languageName?: string; language?: string; versionLabel?: string; fileSizeKb?: number; downloads?: number; isVerified?: boolean };
type ApiEpisode = { id: string; episodeNumber: number; title: string; airingDate?: string; subtitles: ApiSubtitle[] };
type ApiFiles = { contentType: 'movie'; data: { title: string; subtitles: ApiSubtitle[] } } | { contentType: 'drama'; episodes: ApiEpisode[] } | { contentType: 'series'; seasons: { id: string; number: number; title?: string; episodes: ApiEpisode[] }[]; episodes?: ApiEpisode[] };
const mapFile = (sub: ApiSubtitle): DownloadFile => ({ ...sub, subtitleLang: sub.languageName || sub.language });
const mapEpisode = (ep: ApiEpisode): Episode => ({ ...ep, files: ep.subtitles.map(mapFile) });
function mapFiles(data: ApiFiles): MediaDownloadProps {
  if (data.contentType === 'movie') return { contentType: 'movie', data: { title: data.data.title, files: data.data.subtitles.map(mapFile) } };
  if (data.contentType === 'drama') return { contentType: 'drama', episodes: data.episodes.map(mapEpisode) };
  return { contentType: 'series', seasons: data.seasons.map(season => ({ ...season, episodes: season.episodes.map(mapEpisode) })), episodes: data.episodes?.map(mapEpisode) };
}
async function fetchAllSubtitlePages(animeId: string, signal: AbortSignal): Promise<ApiFiles> {
  const merged: ApiFiles | null = null;
  let result: ApiFiles | null = merged;
  for (let page = 1; ; page++) {
    const response = await fetch('/api/anime/files?' + new URLSearchParams({ animeId, page: String(page), pageSize: '100' }), { cache: 'no-store', signal });
    if (!response.ok) throw new Error('Subtitles unavailable');
    const next = await response.json() as ApiFiles;
    if (!result || result.contentType !== next.contentType) result = next;
    else if (result.contentType === 'movie' && next.contentType === 'movie') result.data.subtitles.push(...next.data.subtitles);
    else if (result.contentType === 'drama' && next.contentType === 'drama') result.episodes.push(...next.episodes);
    else if (result.contentType === 'series' && next.contentType === 'series') {
      result.episodes = [...(result.episodes ?? []), ...(next.episodes ?? [])];
      for (const season of next.seasons) {
        const existing = result.seasons.find(item => item.id === season.id);
        if (existing) existing.episodes.push(...season.episodes);
        else result.seasons.push(season);
      }
    }
    if (response.headers.get('X-Has-More') !== 'true') return result!;
  }
}
function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError';
}
export default function AnimeDetailsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: id } = use(params);
  const [result, setResult] = useState<{ id: string; title?: PublicTitle; files?: MediaDownloadProps; error?: string; filesError?: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    const isCurrent = () => current && !controller.signal.aborted;
    async function load() {
      try {
        if (!isCurrent()) return;
        const response = await fetch('/api/anime?' + new URLSearchParams({ id }), { cache: 'no-store', signal: controller.signal });
        if (!isCurrent()) return;
        if (!response.ok) throw new Error(response.status === 404 ? 'This title is unavailable.' : 'This title couldn’t load. Please try again.');
        const title: PublicTitle = await response.json();
        if (!isCurrent()) return;
        setResult({ id, title });
        try {
          const files = mapFiles(await fetchAllSubtitlePages(id, controller.signal));
          if (!isCurrent()) return;
          if (isCurrent()) setResult({ id, title, files });
        } catch (error) {
          if (isCurrent() && !isAbortError(error)) setResult({ id, title, filesError: true });
        }
      } catch (error) {
        if (isCurrent() && !isAbortError(error)) setResult({ id, error: error instanceof Error ? error.message : 'Title unavailable.' });
      }
    }
    void load();
    return () => {
      current = false;
      if (!controller.signal.aborted) controller.abort();
    };
  }, [id, attempt]);
  const state = result?.id === id ? result : null;
  if (state?.error) return <div className="ms-empty" role="alert"><h1>{state.error}</h1><button className="ms-button" onClick={() => setAttempt(attempt + 1)}>Try again</button><Link href="/">Back to catalogue</Link></div>;
  if (!state?.title) return <div className="ms-detail-loading" role="status"><div className="ms-skeleton" /><p>Loading title…</p></div>;
  const title = state.title;
  return <article className="ms-detail"><Link className="ms-back" href="/#catalogue"><ArrowLeft size={16} /> Back to catalogue</Link><div className="ms-detail-header"><Poster title={title} priority /><div className="ms-detail-copy"><p className="ms-eyebrow">Catalogue / {categoryLabel(titleCategory(title))}</p><h1>{title.title}</h1><div className="ms-detail-meta">{title.releaseDate && <span>{new Date(title.releaseDate).getUTCFullYear()}</span>}<span>{title.type}</span>{title.status && <span>{title.status}</span>}{title.episodesCount != null && <span>{title.episodesCount} episodes</span>}<RatingBadge title={title} detail /></div>{title.description && <p className="ms-synopsis">{title.description}</p>}<a href="#subtitles" className="ms-button">Browse subtitles <ArrowDown size={16} /></a></div></div><div className="ms-detail-body">{state.files ? <MediaDownloadSection {...state.files} /> : state.filesError ? <div id="subtitles" className="ms-empty" role="alert"><h2>Subtitles couldn’t load.</h2><button className="ms-button" onClick={() => setAttempt(attempt + 1)}>Try again</button></div> : <p id="subtitles" className="ms-empty" role="status">Loading subtitles…</p>}</div></article>;
}
