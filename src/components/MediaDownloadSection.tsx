'use client';

import { useState } from 'react';
import { Download, Captions } from 'lucide-react';

export interface DownloadFile { id: string; format: string; fileUrl: string; subtitleLang?: string; versionLabel?: string | null; fileSizeKb?: number | null; downloads?: number; isVerified?: boolean }
export interface MovieData { title: string; year?: number; duration?: string; files: DownloadFile[]; downloadsCount?: number }
export interface Episode { id: string; episodeNumber: number; title: string; airingDate?: string; files: DownloadFile[]; downloadsCount?: number }
export interface SeasonData { id: string; number: number; title?: string | null; episodes: Episode[] }
export type MediaDownloadProps = { contentType: 'movie'; data: MovieData } | { contentType: 'drama'; episodes: Episode[] } | { contentType: 'series'; seasons: SeasonData[]; episodes?: Episode[] };

function SubtitleRow({ file }: { file: DownloadFile }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [downloads, setDownloads] = useState(file.downloads);
  async function download() {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/subtitles/download?' + new URLSearchParams({ subtitleId: file.id }), { cache: 'no-store' });
      if (!response.ok) throw new Error('The file could not be downloaded. Please try again.');
      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition') || '';
      const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
      const filename = encodedName ? decodeURIComponent(encodedName) : disposition.match(/filename="([^"]+)"/)?.[1] || `subtitle.${file.format.toLowerCase()}`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      // Preserve the existing API's download counter after successful file retrieval.
      try {
        const counter = await fetch('/api/subtitles/download', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subtitleId: file.id }) });
        if (counter.ok) { const result = await counter.json(); if (result.success) setDownloads(result.downloads); }
      } catch { /* File delivery has already succeeded. */ }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Download failed. Please try again.'); }
    finally { setLoading(false); }
  }
  return <div className="ms-subtitle-row"><div className="ms-file-icon"><Captions size={22} /></div><div className="ms-file-info"><strong>{file.subtitleLang || 'Language unspecified'}</strong><div><span className="ms-format">{file.format}</span>{file.versionLabel && <span>{file.versionLabel}</span>}{file.fileSizeKb != null && <span>{file.fileSizeKb.toLocaleString()} KB</span>}{file.isVerified && <span>Verified</span>}</div>{downloads != null && <small>{downloads.toLocaleString()} downloads</small>}{error && <p role="alert" className="ms-error">{error}</p>}</div><button className="ms-button" disabled={loading} onClick={() => void download()} aria-label={`Download ${file.subtitleLang || ''} ${file.format} ${file.versionLabel || ''} subtitle`}><Download size={16} />{loading ? 'Downloading…' : 'Download subtitle'}</button></div>;
}
function Files({ files }: { files: DownloadFile[] }) {
  if (!files.length) return <p className="ms-no-files">No published subtitles available yet.</p>;
  const byLanguage = new Map<string, DownloadFile[]>();
  for (const file of files) {
    const language = file.subtitleLang || 'Language unspecified';
    const group = byLanguage.get(language) || [];
    group.push(file);
    byLanguage.set(language, group);
  }
  return <div className="ms-language-groups">{[...byLanguage].sort(([a], [b]) => a.localeCompare(b)).map(([language, variants]) => <section className="ms-language-group" key={language} aria-label={`${language} subtitle files`}>
    <h4>{language}</h4>
    {[...variants].sort((a, b) => (a.versionLabel || '').localeCompare(b.versionLabel || '') || a.format.localeCompare(b.format)).map(file => <SubtitleRow file={file} key={file.id} />)}
  </section>)}</div>;
}
function Episodes({ episodes }: { episodes: Episode[] }) { return episodes.length ? [...episodes].sort((a, b) => a.episodeNumber - b.episodeNumber).map(ep => <div className="ms-episode" key={ep.id}><h3><span>{String(ep.episodeNumber).padStart(2, '0')}</span>{ep.title || `Episode ${ep.episodeNumber}`}</h3><Files files={ep.files} /></div>) : <p className="ms-no-files">No published episodes available yet.</p>; }
export default function MediaDownloadSection(props: MediaDownloadProps) {
  return <section className="ms-downloads" id="subtitles"><div className="ms-section-heading"><div><p className="ms-eyebrow">READY WHEN YOU ARE</p><h2>Available subtitles<span className="ms-title-dot">.</span></h2><p>Choose the language and release that match your video.</p></div></div>{props.contentType === 'movie' ? <Files files={props.data.files} /> : props.contentType === 'drama' ? <Episodes episodes={props.episodes} /> : props.seasons.length ? [...props.seasons].sort((a, b) => a.number - b.number).map((season, i) => <details key={season.id} className="ms-season" open={i === 0}><summary>{season.title || `Season ${season.number}`}<span>{season.episodes.length} episodes</span></summary><Episodes episodes={season.episodes} /></details>) : <p className="ms-no-files">No published seasons available yet.</p>}{props.contentType === 'series' && !!props.episodes?.length && <div className="ms-season"><h3 className="px-5 py-4 font-semibold">Other episodes</h3><Episodes episodes={props.episodes} /></div>}</section>;
}
