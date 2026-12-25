'use client';

import { Fragment, useCallback, useEffect, useMemo, useState, type ButtonHTMLAttributes, type FormEvent } from 'react';
import { AlertCircle, Check, CheckCircle2, ChevronDown, FilePlus2, LoaderCircle, Pencil, Plus, RefreshCw, Search, Trash2, UploadCloud, X } from 'lucide-react';
import { uploadAdminMedia } from '@/utils/admin-media-upload';
import TitleEditorModal from '@/components/admin/ui/TitleEditorModal';

type Category = string;
type Episode = { id: string; animeId: string; seasonId: string | null; episodeNumber: number; title: string };
type Season = { id: string; number: number; title: string | null; episodes: Episode[] };
type Title = {
  id: string; title: string; titleEnglish: string | null; titleJapanese: string | null;
  category: string | null; type: string; status: string; isPublished: boolean;
  seasons: Season[]; episodes: Episode[];
};
type Subtitle = {
  id: string; animeId: string | null; episodeId: string | null; language: string; languageName: string;
  format: 'SRT' | 'ASS' | 'VTT'; versionLabel: string | null; fileUrl: string | null; fileSizeKb: number | null;
  isVerified: boolean; isPublished: boolean; createdAt: string;
};
type SubtitleView = Subtitle & { titleName: string; episodeName: string; category: Category | 'Unmapped'; titlePublished: boolean };
type EpisodeGroup = { id: string; label: string; episodes: Episode[] };
type UploadRow = {
  id: string; language: string; languageName: string; versionLabel: string; file: File | null;
  verified: boolean; published: boolean; editing: boolean; subtitleId?: string; uploaded?: boolean;
};

const categories: Category[] = ['Movie', 'TV Series', 'Drama', 'Anime'];
const pageSize = 25;
const numberFormat = new Intl.NumberFormat('en');
const dateFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });

function categoryOf(title: Pick<Title, 'category' | 'type'>): Category | null {
  if (title.category === 'Movies') return 'Movie';
  if (title.category === 'Series') return 'TV Series';
  if (title.category === 'Dramas') return 'Drama';
  if (title.category === 'Anime') return 'Anime';
  if (title.category) return title.category;
  if (title.type === 'Movie') return 'Movie';
  if (title.type === 'TV') return 'TV Series';
  if (title.type === 'Drama') return 'Drama';
  if (['OVA', 'ONA', 'Special'].includes(title.type)) return 'Anime';
  return null;
}

async function readResponse(response: Response) {
  const value = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof value?.error === 'string' ? value.error : `Request failed (${response.status}).`);
  return value;
}

function episodeGroups(title: Title): EpisodeGroup[] {
  const groups = title.seasons.filter((season) => season.episodes.length > 0).map((season) => ({
    id: season.id,
    label: `Season ${season.number}${season.title ? ` · ${season.title}` : ''}`,
    episodes: season.episodes,
  }));
  const standalone = title.episodes.filter((episode) => !episode.seasonId);
  if (standalone.length) groups.unshift({ id: 'standalone', label: 'Episodes without a season', episodes: standalone });
  return groups;
}

function Button({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`rounded-xl border border-[#E6DDD2] bg-[#FFFDF9] px-3 py-2 text-sm font-medium text-[#554A5E] transition-colors hover:bg-[#F7F3EB] disabled:cursor-not-allowed disabled:opacity-50 ${props.className || ''}`}>{children}</button>;
}

function TextField({ label, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className="block text-sm font-medium text-[#554A5E]">{label}<input {...props} className="mt-1.5 block min-h-11 w-full rounded-xl border border-[#E6DDD2] bg-white px-3 py-2 text-sm text-[#2B223A] outline-none focus:border-[#745A72] focus:ring-2 focus:ring-[#745A72]/15 disabled:opacity-60" /></label>;
}

function StepHeading({ number, title, description }: { number: string; title: string; description: string }) {
  return <div className="mb-4 flex items-start gap-3">
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#2B223A] text-xs font-bold text-[#FFFDF9]">{number}</span>
    <div><h3 className="text-base font-semibold tracking-tight text-[#2B223A]">{title}</h3><p className="mt-1 text-xs leading-5 text-[#766B7C]">{description}</p></div>
  </div>;
}

export default function SubtitleWorkspace() {
  const [titles, setTitles] = useState<Title[]>([]);
  const [subtitles, setSubtitles] = useState<SubtitleView[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [languageFilter, setLanguageFilter] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<string | null>(null);
  const [editLanguage, setEditLanguage] = useState('');
  const [editLanguageName, setEditLanguageName] = useState('');
  const [editVersion, setEditVersion] = useState('');
  const [editVerified, setEditVerified] = useState(false);
  const [editPublished, setEditPublished] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SubtitleView | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [titleEditorOpen, setTitleEditorOpen] = useState(false);

  const [category, setCategory] = useState<Category | ''>('');
  const [titleSearch, setTitleSearch] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [selectedTitleId, setSelectedTitleId] = useState('');
  const [seasonGroupId, setSeasonGroupId] = useState('');
  const [selectedEpisodeId, setSelectedEpisodeId] = useState('');
  const [uploadRows, setUploadRows] = useState<UploadRow[]>([{ id: 'subtitle-row-1', language: '', languageName: '', versionLabel: '', file: null, verified: false, published: false, editing: true }]);
  const [nextRowId, setNextRowId] = useState(2);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [removingUploadRow, setRemovingUploadRow] = useState<string | null>(null);

  const selectedTitle = titles.find((title) => title.id === selectedTitleId) || null;
  const groups = selectedTitle ? episodeGroups(selectedTitle) : [];
  const selectedGroup = groups.find((group) => group.id === seasonGroupId) || null;
  const isMovie = selectedTitle?.type === 'Movie';
  const uploadCategories = [...new Set([...categories, ...titles.map(categoryOf).filter((value): value is string => Boolean(value))])];

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [titleResponse, subtitleResponse] = await Promise.all([
        fetch('/api/admin/anime', { cache: 'no-store' }),
        fetch('/api/admin/subtitle', { cache: 'no-store' }),
      ]);
      const [titleData, subtitleData] = await Promise.all([readResponse(titleResponse), readResponse(subtitleResponse)]);
      const loadedTitles = titleData as Title[];
      const loadedSubtitles = subtitleData as Subtitle[];
      const titleById = new Map(loadedTitles.map((title) => [title.id, title]));
      const episodeById = new Map<string, { title: Title; episode: Episode }>();
      for (const title of loadedTitles) {
        for (const episode of [...title.episodes, ...title.seasons.flatMap((season) => season.episodes)]) {
          episodeById.set(episode.id, { title, episode });
        }
      }
      setTitles(loadedTitles);
      setSubtitles(loadedSubtitles.map((subtitle) => {
        const linkedEpisode = subtitle.episodeId ? episodeById.get(subtitle.episodeId) : undefined;
        const title = (subtitle.animeId ? titleById.get(subtitle.animeId) : undefined) || linkedEpisode?.title;
        return {
          ...subtitle,
          titleName: title?.title || 'Title unavailable',
          episodeName: linkedEpisode?.episode.title || '',
          category: title ? categoryOf(title) || 'Unmapped' : 'Unmapped',
          titlePublished: Boolean(title?.isPublished),
        };
      }));
      return loadedTitles;
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load subtitles and catalogue titles.');
      return [] as Title[];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadData);
    if (new URLSearchParams(window.location.search).get('mode') === 'upload') {
      queueMicrotask(() => setShowUpload(true));
    }
  }, [loadData]);

  const languageOptions = useMemo(() => [...new Set(subtitles.map((subtitle) => subtitle.languageName || subtitle.language).filter(Boolean))].sort(), [subtitles]);
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return subtitles.filter((subtitle) =>
      (!categoryFilter || subtitle.category === categoryFilter) &&
      (!languageFilter || (subtitle.languageName || subtitle.language) === languageFilter) &&
      (!query || [subtitle.titleName, subtitle.episodeName, subtitle.language, subtitle.languageName, subtitle.versionLabel]
        .some((value) => value?.toLocaleLowerCase().includes(query))),
    );
  }, [subtitles, search, categoryFilter, languageFilter]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visibleSubtitles = filtered.slice((page - 1) * pageSize, page * pageSize);
  const matchingTitles = titles.filter((title) => categoryOf(title) === category &&
    `${title.title} ${title.titleEnglish || ''} ${title.titleJapanese || ''}`.toLocaleLowerCase().includes(titleSearch.trim().toLocaleLowerCase()));

  function chooseCategory(next: Category | '') {
    setCategory(next);
    setTitleSearch('');
    setSuggestionsOpen(false);
    setSelectedTitleId('');
    setSeasonGroupId('');
    setSelectedEpisodeId('');
  }

  function chooseTitle(id: string) {
    const title = titles.find((candidate) => candidate.id === id);
    const nextGroups = title ? episodeGroups(title) : [];
    setSelectedTitleId(id);
    setTitleSearch(title?.title || '');
    setSuggestionsOpen(false);
    setSeasonGroupId(nextGroups[0]?.id || '');
    setSelectedEpisodeId('');
  }

  function updateUploadRow(id: string, update: Partial<UploadRow>) {
    setUploadRows((rows) => rows.map((row) => row.id === id ? { ...row, ...update } : row));
  }

  function addUploadRow() {
    const id = `subtitle-row-${nextRowId}`;
    setNextRowId((current) => current + 1);
    setUploadRows((rows) => [...rows, { id, language: '', languageName: '', versionLabel: '', file: null, verified: false, published: false, editing: true }]);
  }

  async function removeUploadRow(row: UploadRow) {
    if (row.subtitleId) {
      if (!window.confirm('Delete this saved unpublished subtitle draft?')) return;
      setRemovingUploadRow(row.id);
      try {
        await readResponse(await fetch(`/api/admin/subtitle/${encodeURIComponent(row.subtitleId)}`, { method: 'DELETE' }));
        window.dispatchEvent(new Event('mugisub-catalogue-invalidated'));
        await loadData();
      } catch (error) {
        setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Could not delete the saved subtitle draft.' });
        setRemovingUploadRow(null);
        return;
      }
      setRemovingUploadRow(null);
    }
    setUploadRows((rows) => rows.filter((item) => item.id !== row.id));
  }

  async function handleTitleSaved(id?: string) {
    setTitleEditorOpen(false);
    const refreshedTitles = await loadData();
    const created = id ? refreshedTitles.find((title) => title.id === id) : null;
    if (!created) return;
    const nextCategory = categoryOf(created) || '';
    setCategory(nextCategory);
    setTitleSearch(created.title);
    setSelectedTitleId(created.id);
    setSeasonGroupId(episodeGroups(created)[0]?.id || '');
    setSelectedEpisodeId('');
    setShowUpload(true);
  }

  async function submitUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploading || !selectedTitle || !uploadRows.length) return;
    if (!category) {
      setNotice({ kind: 'error', text: 'Choose a category before uploading subtitles.' });
      return;
    }
    if (!isMovie && groups.length > 0 && (!seasonGroupId || !selectedEpisodeId)) {
      setNotice({ kind: 'error', text: 'Choose an episode for this episodic title.' });
      return;
    }
    const invalidRow = uploadRows.find((row) => !row.language.trim() || !row.languageName.trim() || !row.file || !['SRT', 'ASS', 'VTT'].includes(row.file.name.split('.').pop()?.toUpperCase() || ''));
    if (invalidRow) {
      setNotice({ kind: 'error', text: 'Each subtitle row needs a language code, language name, and a supported SRT, ASS, or VTT file.' });
      return;
    }

    setUploading(true);
    setUploadProgress(null);
    setNotice(null);
    const failedRows: string[] = [];
    const errors: string[] = [];
    let completed = 0;
    try {
      for (const [index, row] of uploadRows.entries()) {
        const format = row.file!.name.split('.').pop()!.toUpperCase();
        let subtitleId = row.subtitleId;
        try {
          if (!subtitleId) {
            const createResponse = await fetch('/api/admin/subtitle', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                animeId: selectedTitle.id,
                episodeId: !isMovie && groups.length > 0 ? selectedEpisodeId : null,
                language: row.language.trim(), languageName: row.languageName.trim(), format,
                fileSizeKb: Math.ceil(row.file!.size / 1024), versionLabel: row.versionLabel.trim() || null,
                isVerified: false, isPublished: false,
              }),
            });
            const created = await readResponse(createResponse);
            subtitleId = created.subtitle?.id;
            if (!subtitleId) throw new Error('Subtitle metadata was created without a record ID.');
            updateUploadRow(row.id, { subtitleId });
          }
          if (!row.uploaded) {
            await uploadAdminMedia(row.file!, 'subtitles', subtitleId, 0, (progress) => setUploadProgress(Math.round(((index + progress / 100) / uploadRows.length) * 100)));
            updateUploadRow(row.id, { uploaded: true });
          }
          await readResponse(await fetch(`/api/admin/subtitle/${subtitleId}`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ language: row.language.trim(), languageName: row.languageName.trim(), versionLabel: row.versionLabel.trim() || null, isVerified: row.verified, isPublished: row.published && selectedTitle.isPublished }),
          }));
          completed++;
        } catch (error) {
          failedRows.push(row.id);
          errors.push(`${row.languageName || row.language || 'Subtitle row'}: ${error instanceof Error ? error.message : 'Upload failed.'}${subtitleId ? ` Record ${subtitleId} remains available for editing.` : ''}`);
        }
      }
      if (failedRows.length) {
        setUploadRows((rows) => rows.filter((row) => failedRows.includes(row.id)));
        setNotice({ kind: 'error', text: `${completed} subtitle row${completed === 1 ? '' : 's'} uploaded; ${errors.join(' ')}` });
      } else {
        setNotice({ kind: 'success', text: `${completed} subtitle row${completed === 1 ? '' : 's'} uploaded successfully.` });
        const id = `subtitle-row-${nextRowId}`;
        setNextRowId((current) => current + 1);
        setUploadRows([{ id, language: '', languageName: '', versionLabel: '', file: null, verified: false, published: false, editing: true }]);
      }
      await loadData();
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Subtitle upload failed.' });
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  }

  function startEdit(subtitle: SubtitleView) {
    setEditing(subtitle.id);
    setEditLanguage(subtitle.language);
    setEditLanguageName(subtitle.languageName);
    setEditVersion(subtitle.versionLabel || '');
    setEditVerified(subtitle.isVerified);
    setEditPublished(subtitle.isPublished);
  }

  async function saveEdit(id: string) {
    setSavingId(id);
    setNotice(null);
    try {
      await readResponse(await fetch(`/api/admin/subtitle/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: editLanguage.trim(), languageName: editLanguageName.trim(), versionLabel: editVersion.trim() || null, isVerified: editVerified, isPublished: editPublished }),
      }));
      setEditing(null);
      setNotice({ kind: 'success', text: 'Subtitle details updated.' });
      await loadData();
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Could not update subtitle.' });
    } finally { setSavingId(null); }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await readResponse(await fetch(`/api/admin/subtitle/${deleteTarget.id}`, { method: 'DELETE' }));
      setNotice({ kind: 'success', text: 'Subtitle record deleted. Any attached Neon file is queued for cleanup.' });
      setDeleteTarget(null);
      window.dispatchEvent(new Event('mugisub-catalogue-invalidated'));
      await loadData();
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Could not delete subtitle.' });
    } finally { setDeleting(false); }
  }

  return <div className="space-y-7">
    <section className="flex flex-col gap-5 border-b border-[#E6DDD2] pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="mb-2 text-xs font-semibold uppercase tracking-[.16em] text-[#8C7B87]">Content workspace</p><h1>Subtitle management</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-[#766B7C]">Upload subtitle files to existing titles and manage language, publication, and verification details.</p></div>
      <div className="flex items-center gap-3">
        {!loading && !loadError && <span className="hidden rounded-full border border-[#E6DDD2] bg-[#FFFDF9] px-3 py-2 text-xs font-medium text-[#766B7C] sm:inline-flex">{numberFormat.format(subtitles.length)} records</span>}
        <button type="button" onClick={() => setShowUpload((value) => !value)} aria-expanded={showUpload} aria-controls="subtitle-upload-form" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#2B223A] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#44334D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF665B]"><FilePlus2 size={16} className="mr-2" />{showUpload ? 'Close upload form' : 'Upload subtitle'}<ChevronDown size={15} className={`ml-2 transition-transform ${showUpload ? 'rotate-180' : ''}`} /></button>
      </div>
    </section>

    {notice && <div role={notice.kind === 'error' ? 'alert' : 'status'} className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 text-sm shadow-sm ${notice.kind === 'error' ? 'border-[#E7C8C3] bg-[#FFF0ED] text-[#873F39]' : 'border-[#D4E2D2] bg-[#EDF5EB] text-[#3D654C]'}`}>
      {notice.kind === 'error' ? <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" /> : <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden="true" />}
      <p>{notice.text}</p>
    </div>}

    {showUpload && <section id="subtitle-upload-form" className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-5 sm:p-6" aria-labelledby="upload-heading">
      <div className="mb-5 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-[#F1EBE2] text-[#745A72]"><UploadCloud size={20} /></span><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#8C7B87]">New upload</p><h2 id="upload-heading">Add a subtitle</h2></div></div>
      <form onSubmit={(event) => void submitUpload(event)} className="space-y-5">
        <div className="rounded-2xl border border-[#E6DDD2] bg-[#FCFAF6] p-4 sm:p-5">
          <StepHeading number="1" title="Choose content" description="Pick a category, then find the existing catalogue title." />
          <div className="grid gap-5 md:grid-cols-2">
          <label className="block text-sm font-medium text-[#554A5E]">Content category
            <select required value={category} onChange={(event) => chooseCategory(event.target.value)} disabled={uploading} className="mt-1.5 block min-h-11 w-full rounded-xl border border-[#E6DDD2] bg-white px-3 text-sm text-[#2B223A] focus:border-[#745A72] focus:outline-none focus:ring-2 focus:ring-[#745A72]/15"><option value="">Choose a category</option>{uploadCategories.map((item) => <option key={item} value={item}>{item}</option>)}</select>
          </label>
          <div>
            <label htmlFor="title-search" className="block text-sm font-medium text-[#554A5E]">Search titles</label>
            <div className="relative mt-1.5"><Search size={16} aria-hidden="true" className="absolute left-3 top-3.5 text-[#8C7B87]" /><input id="title-search" role="combobox" aria-autocomplete="list" aria-expanded={Boolean(suggestionsOpen && titleSearch.trim())} aria-controls="title-suggestions" aria-activedescendant={undefined} value={titleSearch} onFocus={() => setSuggestionsOpen(Boolean(titleSearch.trim()))} onBlur={() => setSuggestionsOpen(false)} onKeyDown={(event) => { if (event.key === 'Escape') setSuggestionsOpen(false); }} onChange={(event) => { const value = event.target.value; setTitleSearch(value); setSuggestionsOpen(Boolean(value.trim())); setSelectedTitleId(''); setSelectedEpisodeId(''); }} disabled={!category || uploading} placeholder={category ? `Search ${category} titles…` : 'Choose a category first'} className="min-h-11 w-full rounded-xl border border-[#E6DDD2] bg-white py-2 pl-9 pr-3 text-sm text-[#2B223A] placeholder:text-[#A0959B] focus:border-[#745A72] focus:outline-none focus:ring-2 focus:ring-[#745A72]/15 disabled:opacity-60" />
              {suggestionsOpen && titleSearch.trim() && <ul id="title-suggestions" role="listbox" aria-label="Matching catalogue titles" className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-[#DED4C8] bg-[#FFFDF9] p-1.5 shadow-lg">
                {matchingTitles.length ? matchingTitles.slice(0, 12).map((title) => <li key={title.id} role="presentation"><button type="button" role="option" aria-selected={selectedTitleId === title.id} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseTitle(title.id)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm text-[#2B223A] hover:bg-[#F1EBE2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF665B]"><span className="min-w-0 truncate font-semibold">{title.title}{title.titleEnglish && title.titleEnglish !== title.title ? ` · ${title.titleEnglish}` : ''}</span><span className="shrink-0 text-[11px] text-[#766B7C]">{title.isPublished ? 'Published' : 'Draft'}</span></button></li>) : <li className="px-3 py-3 text-xs text-[#766B7C]" role="option" aria-selected="false">No matching titles</li>}
              </ul>}
            </div>
            {category && <p className="mt-1 text-xs text-[#766B7C]">{numberFormat.format(matchingTitles.length)} matching catalogue title{matchingTitles.length === 1 ? '' : 's'}{matchingTitles.length > 100 ? '; narrow the search to see more.' : ''}</p>}
            {category && matchingTitles.length === 0 && <p className="mt-2 rounded-lg border border-[#E6DDD2] bg-[#F7F3EB] px-3 py-2 text-xs leading-5 text-[#554A5E]" role="status">No existing {category} titles match{titleSearch.trim() ? ` “${titleSearch.trim()}”` : ' this category yet'}. Try another search or choose a different category. Upload is unavailable until you select an existing title.</p>}
            <button type="button" onClick={() => setTitleEditorOpen(true)} disabled={uploading} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#DED4C8] bg-white px-3 text-sm font-semibold text-[#554A5E] hover:bg-[#F7F3EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF665B]"><Plus size={15} />Create catalogue title</button>
          </div>
        </div>

          {selectedTitle && <div className="mt-5 rounded-xl border border-[#E6DDD2] bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#8C7B87]">Selected title</p><p className="mt-1 font-semibold text-[#2B223A]">{selectedTitle.title}</p>
          {(selectedTitle.titleEnglish || selectedTitle.titleJapanese) && <p className="mt-1 text-sm text-[#766B7C]">{[selectedTitle.titleEnglish, selectedTitle.titleJapanese].filter(Boolean).join(' · ')}</p>}
          <p className="mt-2 text-xs text-[#766B7C]">{categoryOf(selectedTitle) || 'Unmapped'} · {selectedTitle.type} · {selectedTitle.isPublished ? 'Published title' : 'Unpublished title'}</p>
          </div>}
        </div>

        {selectedTitle && !isMovie && groups.length > 0 && <div className="rounded-2xl border border-[#E6DDD2] bg-[#FCFAF6] p-4 sm:p-5">
          <StepHeading number="2" title="Choose episode" description="Select the matching season and episode for this subtitle." />
          <div className="grid gap-4 sm:grid-cols-2">
          {groups.length > 1 && <label className="block text-sm font-medium text-[#554A5E]">Season
            <select required value={seasonGroupId} onChange={(event) => { setSeasonGroupId(event.target.value); setSelectedEpisodeId(''); }} disabled={uploading} className="mt-1.5 block min-h-11 w-full rounded-xl border border-[#E6DDD2] bg-white px-3 text-sm text-[#2B223A]"><option value="">Choose a season</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.label}</option>)}</select>
          </label>}
          <label className="block text-sm font-medium text-[#554A5E]">Episode
            <select required value={selectedEpisodeId} onChange={(event) => setSelectedEpisodeId(event.target.value)} disabled={uploading || !selectedGroup} className="mt-1.5 block min-h-11 w-full rounded-xl border border-[#E6DDD2] bg-white px-3 text-sm text-[#2B223A]"><option value="">Choose an episode</option>{selectedGroup?.episodes.map((episode) => <option key={episode.id} value={episode.id}>Episode {episode.episodeNumber}{episode.title ? ` · ${episode.title}` : ''}</option>)}</select>
          </label>
          </div>
        </div>}
        {selectedTitle && !isMovie && groups.length === 0 && <p className="rounded-xl bg-[#F7F3EB] p-3 text-sm text-[#766B7C]">No episodes are available for this title. The subtitle will be attached to the title.</p>}
        {selectedTitle && isMovie && <p className="rounded-xl bg-[#F7F3EB] p-3 text-sm text-[#766B7C]">Movie subtitles attach directly to the selected title.</p>}

        <div className="rounded-2xl border border-[#E6DDD2] bg-[#FCFAF6] p-4 sm:p-5">
        <StepHeading number={selectedTitle && !isMovie && groups.length > 0 ? '3' : '2'} title="Subtitle languages and files" description="Add one validated subtitle file per language. Files use the existing Neon upload flow." />
        <div className="space-y-3">
          {uploadRows.map((row, index) => <div key={row.id} className="rounded-xl border border-[#E6DDD2] bg-white p-4">
            <div className="mb-3 flex items-center justify-between gap-3"><p className="text-xs font-bold uppercase tracking-[.12em] text-[#8C7B87]">Subtitle {index + 1}</p><div className="flex gap-2"><Button type="button" onClick={() => updateUploadRow(row.id, { editing: !row.editing })} disabled={uploading || removingUploadRow === row.id} aria-label={`${row.editing ? 'Finish editing' : 'Edit'} subtitle row ${index + 1}`}><Pencil size={14} className="mr-1.5" />{row.editing ? 'Done' : 'Edit'}</Button><Button type="button" onClick={() => void removeUploadRow(row)} disabled={uploading || removingUploadRow === row.id} aria-label={`Delete subtitle row ${index + 1}`} className="border-[#E7C8C3] text-[#873F39]"><Trash2 size={14} className="mr-1.5" />{removingUploadRow === row.id ? 'Deleting…' : 'Delete'}</Button></div></div>
            <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)]">
              <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                <TextField label="Language code" value={row.language} onChange={(event) => updateUploadRow(row.id, { language: event.target.value })} maxLength={35} required disabled={uploading || !row.editing} placeholder="en" autoComplete="off" />
                <TextField label="Language name" value={row.languageName} onChange={(event) => updateUploadRow(row.id, { languageName: event.target.value })} maxLength={100} required disabled={uploading || !row.editing} placeholder="English" autoComplete="off" />
                <TextField label="Version label (optional)" value={row.versionLabel} onChange={(event) => updateUploadRow(row.id, { versionLabel: event.target.value })} maxLength={120} disabled={uploading || !row.editing} placeholder="Director’s cut" />
              </div>
              <label className="block min-w-0 text-sm font-medium text-[#554A5E]">Subtitle file
                <input type="file" accept=".srt,.ass,.vtt" required disabled={uploading || !row.editing} onChange={(event) => updateUploadRow(row.id, { file: event.target.files?.[0] || null, uploaded: false })} className="mt-1.5 block min-h-11 w-full min-w-0 rounded-xl border border-[#E6DDD2] bg-[#FCFAF6] p-2 text-xs text-[#554A5E] file:mr-2 file:rounded-lg file:border-0 file:bg-[#F1EBE2] file:px-2 file:py-1 file:text-xs file:font-semibold file:text-[#554A5E]" />
              </label>
            </div>
            {row.file && <p className="mt-3 flex min-w-0 items-center gap-2 rounded-lg bg-[#FCFAF6] px-3 py-2 text-xs text-[#554A5E]"><CheckCircle2 size={15} className="shrink-0 text-[#48745A]" /><span className="min-w-0 truncate">{row.file.name}</span><span className="ml-auto shrink-0 text-[#766B7C]">{numberFormat.format(row.file.size)} bytes · {row.file.name.split('.').pop()?.toUpperCase()}</span></p>}
            {row.subtitleId && <p className="mt-2 text-xs text-[#766B7C]">Draft record {row.subtitleId} is saved. Retrying this row will reuse it.</p>}
            <div className="mt-3 flex flex-col gap-2 rounded-lg bg-[#F7F3EB] p-3 text-xs text-[#554A5E] sm:flex-row sm:gap-5">
              <label className="flex items-start gap-2"><input type="checkbox" checked={row.verified} onChange={(event) => updateUploadRow(row.id, { verified: event.target.checked })} disabled={uploading || !row.editing} className="mt-0.5 accent-[#745A72]" /><span>Mark verified after upload.</span></label>
              <label className="flex items-start gap-2"><input type="checkbox" checked={row.published} onChange={(event) => updateUploadRow(row.id, { published: event.target.checked })} disabled={uploading || !row.editing || !selectedTitle?.isPublished} className="mt-0.5 accent-[#745A72]" /><span>Publish after upload{selectedTitle && !selectedTitle.isPublished ? ' (publish the title first)' : ''}.</span></label>
            </div>
          </div>)}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <Button type="button" onClick={addUploadRow} disabled={uploading} className="border-[#FF665B] bg-[#FF665B] font-semibold text-[#2B223A] hover:bg-[#FF8178]"><Plus size={15} className="mr-1.5" />Add more subtitle</Button>
          <button type="submit" aria-describedby={!selectedTitle ? 'upload-title-required' : undefined} disabled={uploading || !selectedTitle || !uploadRows.length || (Boolean(selectedTitle && !isMovie && groups.length) && !selectedEpisodeId)} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#2B223A] px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#44334D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF665B] disabled:cursor-not-allowed disabled:opacity-50">
            {uploading ? <><LoaderCircle size={17} className="animate-spin" />{uploadProgress === null ? 'Saving details…' : uploadProgress >= 100 ? 'Verifying upload…' : `Uploading ${uploadProgress}%`}</> : <><UploadCloud size={17} />Upload subtitles</>}
          </button>
        </div>
        {!selectedTitle && <p id="upload-title-required" className="text-xs text-[#766B7C]">Select an existing catalogue title before uploading.</p>}
        {uploading && <div className="h-2 overflow-hidden rounded-full bg-[#E6DDD2]" role="progressbar" aria-label="Subtitle upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress ?? 0}><div className="h-full rounded-full bg-[#745A72] transition-[width]" style={{ width: `${uploadProgress ?? 0}%` }} /></div>}
        <p className="mt-4 text-xs leading-5 text-[#766B7C]">SRT, ASS, and VTT files are checked by the existing server and Neon storage validators. The record is created as a draft before file transfer.</p>
        </div>
      </form>
    </section>}

    <TitleEditorModal isOpen={titleEditorOpen} titleId={null} onClose={() => setTitleEditorOpen(false)} onSaved={(id) => void handleTitleSaved(id)} />

    <section aria-labelledby="subtitle-list-heading" className="rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#8C7B87]">Library</p><h2 id="subtitle-list-heading" className="mt-1">Subtitle records</h2><p className="mt-2 text-sm text-[#766B7C]">Search, filter, edit, and remove unpublished records.</p></div><Button type="button" onClick={() => void loadData()} disabled={loading}><RefreshCw size={15} className="mr-2 inline" />Refresh</Button></div>
      <div className="mt-5 grid gap-3 rounded-2xl bg-[#F7F3EB] p-3 sm:grid-cols-[minmax(220px,1.5fr)_1fr_1fr] sm:p-4">
        <label className="relative block text-xs font-semibold text-[#766B7C]"><span className="mb-1.5 block">Find a subtitle</span><Search size={15} aria-hidden="true" className="absolute left-3 top-[37px] text-[#8C7B87]" /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Title, episode, or version…" className="block min-h-11 w-full rounded-xl border border-[#DED4C8] bg-[#FFFDF9] pl-9 pr-3 text-sm font-normal text-[#2B223A] placeholder:text-[#A0959B] focus:border-[#745A72] focus:outline-none focus:ring-2 focus:ring-[#745A72]/15" /></label>
        <label className="block text-xs font-semibold text-[#766B7C]">Category<select value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setPage(1); }} className="mt-1.5 block min-h-11 w-full rounded-xl border border-[#DED4C8] bg-[#FFFDF9] px-3 text-sm font-normal text-[#2B223A] focus:border-[#745A72] focus:outline-none focus:ring-2 focus:ring-[#745A72]/15"><option value="">All categories</option>{uploadCategories.map((item) => <option key={item} value={item}>{item}</option>)}<option value="Unmapped">Unmapped</option></select></label>
        <label className="block text-xs font-semibold text-[#766B7C]">Language<select value={languageFilter} onChange={(event) => { setLanguageFilter(event.target.value); setPage(1); }} className="mt-1.5 block min-h-11 w-full rounded-xl border border-[#DED4C8] bg-[#FFFDF9] px-3 text-sm font-normal text-[#2B223A] focus:border-[#745A72] focus:outline-none focus:ring-2 focus:ring-[#745A72]/15"><option value="">All languages</option>{languageOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      </div>

      {loadError ? <div className="mt-5 flex flex-col items-start gap-3 rounded-2xl border border-[#E7C8C3] bg-[#FFF0ED] p-5 sm:flex-row sm:items-center sm:justify-between" role="alert"><div className="flex items-start gap-3"><AlertCircle size={18} className="mt-0.5 shrink-0 text-[#873F39]" /><div><p className="font-semibold text-[#873F39]">Couldn’t load the subtitle library</p><p className="mt-1 text-sm text-[#873F39]/85">{loadError}</p></div></div><Button type="button" onClick={() => void loadData()} className="border-[#E7C8C3] bg-white">Try again</Button></div> : loading ? <div className="mt-5 space-y-2" role="status" aria-label="Loading subtitle records"><div className="sr-only">Loading catalogue and subtitle records…</div>{Array.from({ length: 5 }, (_, index) => <div key={index} className="grid h-16 grid-cols-3 items-center gap-4 rounded-xl bg-[#F7F3EB] px-4 sm:grid-cols-6"><span className="h-3 rounded-full bg-[#E7DED3]" /><span className="hidden h-3 rounded-full bg-[#E7DED3] sm:block" /><span className="h-3 rounded-full bg-[#E7DED3]" /><span className="hidden h-3 rounded-full bg-[#E7DED3] sm:block" /><span className="hidden h-3 rounded-full bg-[#E7DED3] sm:block" /><span className="h-3 w-16 justify-self-end rounded-full bg-[#E7DED3]" /></div>)}</div> : subtitles.length === 0 ? <div className="mt-5 rounded-2xl border border-dashed border-[#DED4C8] bg-[#FCFAF6] px-5 py-10 text-center"><span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#F1EBE2] text-[#745A72]"><FilePlus2 size={22} /></span><p className="mt-3 font-semibold text-[#2B223A]">Your subtitle library is ready</p><p className="mx-auto mt-1 max-w-sm text-sm text-[#766B7C]">There are no subtitle records yet. Start with a title that already exists in the catalogue.</p><button type="button" onClick={() => setShowUpload(true)} className="mt-4 rounded-xl bg-[#2B223A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#44334D]">Upload the first subtitle</button></div> : filtered.length === 0 ? <div className="mt-5 rounded-2xl border border-dashed border-[#DED4C8] bg-[#FCFAF6] px-5 py-10 text-center"><span className="mx-auto grid size-10 place-items-center rounded-xl bg-[#F1EBE2] text-[#745A72]"><Search size={18} /></span><p className="mt-3 font-semibold text-[#2B223A]">No matching subtitles</p><p className="mt-1 text-sm text-[#766B7C]">Try another title, episode, category, or language.</p><Button type="button" onClick={() => { setSearch(''); setCategoryFilter(''); setLanguageFilter(''); setPage(1); }} className="mt-4">Clear filters</Button></div> : <>
        <div className="mt-5 overflow-x-auto rounded-2xl border border-[#E6DDD2] shadow-sm"><table className="w-full min-w-[900px] text-left text-sm">
          <thead className="sticky top-0 z-10"><tr><th className="px-4 py-3.5">Title / episode</th><th className="px-4 py-3.5">Category</th><th className="px-4 py-3.5">Language</th><th className="px-4 py-3.5">Status</th><th className="px-4 py-3.5">Uploaded</th><th className="px-4 py-3.5 text-right">Actions</th></tr></thead>
          <tbody>{visibleSubtitles.map((subtitle) => <Fragment key={subtitle.id}>
            <tr className="border-t border-[#E6DDD2] align-top transition-colors hover:bg-[#FCFAF6]">
              <td className="px-4 py-4"><p className="font-semibold text-[#2B223A]">{subtitle.titleName}</p>{subtitle.episodeName && <p className="mt-1 text-xs text-[#766B7C]">{subtitle.episodeName}</p>}<p className="mt-1 text-[11px] font-medium tracking-wide text-[#8C7B87]">{subtitle.format}{subtitle.versionLabel ? ` · ${subtitle.versionLabel}` : ''}</p></td>
              <td className="px-4 py-4"><span className="inline-flex rounded-full border border-[#E6DDD2] bg-[#F7F3EB] px-2.5 py-1 text-xs font-semibold text-[#554A5E]">{subtitle.category}</span></td>
              <td className="px-4 py-4"><span className="block font-semibold text-[#2B223A]">{subtitle.languageName || subtitle.language}</span><span className="mt-0.5 block text-xs text-[#766B7C]">{subtitle.language}</span></td>
              <td className="px-4 py-4"><div className="flex flex-col items-start gap-1.5"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${subtitle.isPublished ? 'bg-[#EAF0E8] text-[#48745A]' : 'bg-[#F1EBE2] text-[#766B7C]'}`}><span className={`size-1.5 rounded-full ${subtitle.isPublished ? 'bg-[#48745A]' : 'bg-[#A0959B]'}`} />{subtitle.isPublished ? 'Published' : 'Draft'}</span><span className={`inline-flex items-center gap-1 text-xs ${subtitle.isVerified ? 'font-medium text-[#48745A]' : 'text-[#8C7B87]'}`}>{subtitle.isVerified && <Check size={12} aria-hidden="true" />}{subtitle.isVerified ? 'Verified' : 'Not verified'}</span></div></td>
              <td className="px-4 py-4 text-xs text-[#766B7C]"><time dateTime={subtitle.createdAt}>{dateFormat.format(new Date(subtitle.createdAt))}</time></td>
              <td className="px-4 py-4"><div className="flex flex-col items-end gap-1.5"><div className="flex justify-end gap-2"><Button type="button" onClick={() => startEdit(subtitle)} aria-label={`Edit ${subtitle.titleName} subtitle`} className="px-2.5"><Pencil size={14} className="mr-1.5" />Edit</Button><Button type="button" onClick={() => setDeleteTarget(subtitle)} disabled={subtitle.isPublished} aria-label={`Delete ${subtitle.titleName} subtitle`} title={subtitle.isPublished ? 'Unpublish before deleting' : 'Delete draft'} className="border-[#E7C8C3] px-2.5 text-[#873F39] hover:bg-[#FFF0ED]"><Trash2 size={14} className="mr-1.5" />Delete</Button></div>{subtitle.isPublished && <span className="text-right text-[10px] text-[#766B7C]">Unpublish in Edit first</span>}</div></td>
            </tr>
            {editing === subtitle.id && <tr key={`${subtitle.id}-edit`} className="border-t border-[#E6DDD2] bg-[#F7F3EB]"><td colSpan={6} className="px-4 py-4"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <TextField label="Language code" value={editLanguage} onChange={(event) => setEditLanguage(event.target.value)} maxLength={35} />
              <TextField label="Language name" value={editLanguageName} onChange={(event) => setEditLanguageName(event.target.value)} maxLength={100} />
              <TextField label="Version label" value={editVersion} onChange={(event) => setEditVersion(event.target.value)} maxLength={120} />
              <label className="flex items-center gap-2 pt-5 text-sm text-[#554A5E]"><input type="checkbox" checked={editVerified} onChange={(event) => setEditVerified(event.target.checked)} className="accent-[#745A72]" />Verified</label>
              <label className="flex items-center gap-2 pt-5 text-sm text-[#554A5E]"><input type="checkbox" checked={editPublished} onChange={(event) => setEditPublished(event.target.checked)} disabled={!subtitle.titlePublished} className="accent-[#745A72]" />Published{!subtitle.titlePublished && <span className="text-xs text-[#766B7C]">(publish title first)</span>}</label>
            </div><div className="mt-4 flex justify-end gap-2"><Button type="button" onClick={() => setEditing(null)} disabled={savingId === subtitle.id}><X size={14} className="mr-1 inline" />Cancel</Button><button type="button" onClick={() => void saveEdit(subtitle.id)} disabled={savingId === subtitle.id || !editLanguage.trim() || !editLanguageName.trim()} className="rounded-xl bg-[#2B223A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{savingId === subtitle.id ? 'Saving…' : <><Check size={14} className="mr-1 inline" />Save changes</>}</button></div></td></tr>}
          </Fragment>)}</tbody>
        </table></div>
        <div className="mt-4 flex flex-col gap-3 rounded-xl bg-[#F7F3EB] px-3 py-3 text-sm text-[#766B7C] sm:flex-row sm:items-center sm:justify-between sm:px-4"><p>Showing <span className="font-semibold text-[#2B223A]">{numberFormat.format((page - 1) * pageSize + 1)}–{numberFormat.format(Math.min(page * pageSize, filtered.length))}</span> of {numberFormat.format(filtered.length)} records</p><div className="flex items-center justify-between gap-3 sm:justify-end"><Button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1} className="px-3"><span aria-hidden="true">←</span><span className="ml-1">Previous</span></Button><span className="min-w-20 text-center text-xs font-semibold text-[#554A5E]" aria-live="polite">Page {page} of {pageCount}</span><Button type="button" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={page >= pageCount} className="px-3"><span className="mr-1">Next</span><span aria-hidden="true">→</span></Button></div></div>
      </>}
    </section>

    {deleteTarget && <div className="fixed inset-0 z-50 grid place-items-center bg-[#211B28]/55 p-4 backdrop-blur-[2px]" role="presentation">
      <section role="alertdialog" aria-modal="true" aria-labelledby="delete-subtitle-title" aria-describedby="delete-subtitle-description" className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] shadow-2xl">
        <div className="flex items-start gap-3 border-b border-[#E6DDD2] px-5 py-4"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#FFF0ED] text-[#A34E49]"><Trash2 size={18} /></span><div className="min-w-0 flex-1"><h2 id="delete-subtitle-title" className="text-lg">Delete subtitle record?</h2><p className="mt-1 text-xs text-[#766B7C]">This action cannot be undone.</p></div><button type="button" onClick={() => setDeleteTarget(null)} disabled={deleting} aria-label="Close confirmation" className="grid size-9 place-items-center rounded-lg text-[#766B7C] hover:bg-[#F7F3EB] disabled:opacity-50"><X size={17} /></button></div>
        <div className="px-5 py-4"><p id="delete-subtitle-description" className="text-sm leading-6 text-[#554A5E]">Delete the unpublished subtitle for <span className="font-semibold text-[#2B223A]">“{deleteTarget.titleName}”</span>{deleteTarget.episodeName ? ` · ${deleteTarget.episodeName}` : ''}?</p><p className="mt-3 rounded-lg bg-[#F7F3EB] px-3 py-2 text-xs leading-5 text-[#766B7C]">Only unpublished records can be deleted. Published subtitles must be unpublished first.</p></div>
        <div className="flex justify-end gap-2 border-t border-[#E6DDD2] bg-[#FCFAF6] px-5 py-4"><Button type="button" onClick={() => setDeleteTarget(null)} disabled={deleting}>Keep record</Button><button type="button" onClick={() => void confirmDelete()} disabled={deleting} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#A34E49] px-4 text-sm font-semibold text-white hover:bg-[#873F39] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF665B] disabled:opacity-50">{deleting ? <><LoaderCircle size={15} className="animate-spin" />Deleting…</> : <><Trash2 size={15} />Delete record</>}</button></div>
      </section>
    </div>}
    <p className="text-xs leading-5 text-[#766B7C]">Category matching uses the title’s explicit category first, then its existing type for legacy titles without a category. TV type is shown as TV Series when no explicit category is set.</p>
  </div>;
}
