'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowDown } from 'lucide-react';
import MediaDownloadSection, { type DownloadFile, type Episode, type MediaDownloadProps } from '@/components/MediaDownloadSection';
import { Poster, titleCategory, type PublicTitle } from '@/components/public/Catalogue';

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
export default function AnimeDetailsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: id } = use(params);
  const [result, setResult] = useState<{ id: string; title?: PublicTitle; files?: MediaDownloadProps; error?: string; filesError?: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/anime?' + new URLSearchParams({ id }), { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error(response.status === 404 ? 'This title is unavailable.' : 'This title couldn’t load. Please try again.');
        const title: PublicTitle = await response.json();
        setResult({ id, title });
        try {
          const filesResponse = await fetch('/api/anime/files?' + new URLSearchParams({ animeId: id }), { cache: 'no-store', signal: controller.signal });
          if (!filesResponse.ok) throw new Error('Subtitles unavailable');
          const files = mapFiles(await filesResponse.json());
          if (!controller.signal.aborted) setResult({ id, title, files });
        } catch { if (!controller.signal.aborted) setResult({ id, title, filesError: true }); }
      } catch (error) { if (!controller.signal.aborted) setResult({ id, error: error instanceof Error ? error.message : 'Title unavailable.' }); }
    }
    void load(); return () => controller.abort();
  }, [id, attempt]);
  const state = result?.id === id ? result : null;
  if (state?.error) return <div className="ms-empty" role="alert"><h1>{state.error}</h1><button className="ms-button" onClick={() => setAttempt(attempt + 1)}>Try again</button><Link href="/">Back to catalogue</Link></div>;
  if (!state?.title) return <div className="ms-detail-loading" role="status"><div className="ms-skeleton" /><p>Loading title…</p></div>;
  const title = state.title;
  return <article className="ms-detail"><Link className="ms-back" href="/#catalogue"><ArrowLeft size={16} /> Back to catalogue</Link><div className="ms-detail-header"><Poster title={title} priority /><div className="ms-detail-copy"><p className="ms-eyebrow">{titleCategory(title)} / {title.type}</p><h1>{title.title}</h1><div className="ms-detail-meta">{title.releaseDate && <span>{new Date(title.releaseDate).getUTCFullYear()}</span>}{title.status && <span>{title.status}</span>}{title.episodesCount != null && <span>{title.episodesCount} episodes</span>}</div>{title.description && <p className="ms-synopsis">{title.description}</p>}<a href="#subtitles" className="ms-button">Browse subtitles <ArrowDown size={16} /></a></div></div><div className="ms-detail-body">{state.files ? <MediaDownloadSection {...state.files} /> : state.filesError ? <div id="subtitles" className="ms-empty" role="alert"><h2>Subtitles couldn’t load.</h2><button className="ms-button" onClick={() => setAttempt(attempt + 1)}>Try again</button></div> : <p id="subtitles" className="ms-empty" role="status">Loading subtitles…</p>}{(title.media?.banners?.length || title.media?.thumbnails?.length || title.media?.trailers?.length) ? <section className="ms-media"><h2>More from this title</h2><div className="ms-media-grid">{[...(title.media?.banners || []), ...(title.media?.thumbnails || [])].map((url, i) => (

    <img src={url} alt={`${title.title} artwork ${i + 1}`} key={url} loading="lazy" />))}</div>{title.media?.trailers.map((url, i) => <video key={url} controls preload="none" aria-label={`${title.title} trailer ${i + 1}`}><source src={url} /></video>)}</section> : null}</div></article>;
}
