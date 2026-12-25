'use client';

import { useEffect, useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import ImageUpload from '@/components/admin/uploads/ImageUpload';
import { uploadAdminMedia } from '@/utils/admin-media-upload';

type Category = string;
type TitleType = 'Movie' | 'TV' | 'Drama' | 'OVA' | 'ONA' | 'Special';
type TitleData = {
  id: string;
  title: string;
  titleEnglish?: string | null;
  titleJapanese?: string | null;
  category?: Category | null;
  type: TitleType;
  status: 'Airing' | 'Finished' | 'Upcoming';
  isPublished: boolean;
  description?: string | null;
  cardDescription?: string | null;
  releaseDate?: string | null;
  image?: string | null;
  mediaAssets?: { id: string; provider: string }[];
};

const categories: { value: Category; label: string }[] = [
  { value: 'Movies', label: 'Movie' },
  { value: 'Anime', label: 'Anime' },
  { value: 'Dramas', label: 'Drama' },
  { value: 'Series', label: 'TV Series' },
];
const fieldClass = 'mt-1 block min-h-11 w-full rounded-xl border border-[#DED4C8] bg-white px-3 text-sm text-[#2B223A] focus:border-[#745A72] focus:outline-none focus:ring-2 focus:ring-[#745A72]/15';
const labelClass = 'block text-xs font-semibold text-[#554A5E]';

function categoryFor(title: Partial<TitleData>): Category {
  if (title.category) return title.category;
  if (title.type === 'Movie') return 'Movies';
  if (title.type === 'Drama') return 'Dramas';
  if (title.type === 'TV') return 'Series';
  return 'Anime';
}

function typeFor(category: Category, current: TitleType): TitleType {
  if (category === 'Movies') return 'Movie';
  if (category === 'Dramas') return 'Drama';
  if (category === 'Series') return 'TV';
  return ['TV', 'OVA', 'ONA', 'Special'].includes(current) ? current : 'TV';
}

export default function TitleEditorModal({ isOpen, titleId, onClose, onSaved }: {
  isOpen: boolean;
  titleId: string | null;
  onClose: () => void;
  onSaved: (id?: string) => void;
}) {
  const [loading, setLoading] = useState(Boolean(titleId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [posterAssetId, setPosterAssetId] = useState<string | null>(null);
  const [knownCategories, setKnownCategories] = useState<string[]>(categories.map(({ value }) => value));
  const [form, setForm] = useState({
    title: '', titleEnglish: '', titleJapanese: '', category: 'Movies' as Category,
    type: 'Movie' as TitleType, status: 'Upcoming' as TitleData['status'],
    year: '', cardDescription: '', description: '', isPublished: false,
  });

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    let current = true;
    void fetch('/api/admin/anime?select=true', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load categories.');
        return response.json() as Promise<{ category?: string | null }[]>;
      })
      .then(titles => {
        if (!current) return;
        setKnownCategories([...new Set([...categories.map(({ value }) => value), ...titles.map(title => title.category).filter((value): value is string => Boolean(value))])]);
      })
      .catch(reason => {
        if (current && !controller.signal.aborted && !(reason && typeof reason === 'object' && 'name' in reason && reason.name === 'AbortError')) setError('Could not load existing title categories.');
      });
    return () => { current = false; if (!controller.signal.aborted) controller.abort(new DOMException('Category lookup cancelled', 'AbortError')); };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (!titleId) return;

    const controller = new AbortController();
    let current = true;
    void fetch(`/api/admin/anime/${encodeURIComponent(titleId)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!current || controller.signal.aborted) return null;
        if (!response.ok) throw new Error('Could not load this title.');
        return response.json() as Promise<TitleData>;
      })
      .then((title) => {
        if (!title || !current || controller.signal.aborted) return;
        const asset = title.mediaAssets?.[0];
        setPosterAssetId(asset?.id ?? null);
        setPosterUrl(asset ? `/api/media?animeId=${encodeURIComponent(title.id)}&kind=POSTER&slot=0` : title.image ?? null);
        setForm({
          title: title.title ?? '', titleEnglish: title.titleEnglish ?? '', titleJapanese: title.titleJapanese ?? '',
          category: categoryFor(title), type: title.type ?? 'TV', status: title.status ?? 'Upcoming',
          year: title.releaseDate ? String(new Date(title.releaseDate).getUTCFullYear()) : '',
          cardDescription: title.cardDescription ?? '', description: title.description ?? '', isPublished: Boolean(title.isPublished),
        });
      })
      .catch((reason: unknown) => {
        if (current && !controller.signal.aborted && !(reason && typeof reason === 'object' && 'name' in reason && reason.name === 'AbortError')) setError(reason instanceof Error ? reason.message : 'Could not load this title.');
      })
      .finally(() => { if (current && !controller.signal.aborted) setLoading(false); });
    return () => { current = false; if (!controller.signal.aborted) controller.abort(new DOMException('Title editor lookup cancelled', 'AbortError')); };
  }, [isOpen, titleId]);

  if (!isOpen) return null;

  const change = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const payload = {
        title: form.title.trim(), titleEnglish: form.titleEnglish.trim() || null,
        titleJapanese: form.titleJapanese.trim() || null, category: form.category.trim(),
        type: form.type, status: form.status, description: form.description.trim() || null,
        cardDescription: form.cardDescription.trim() || null,
        ...(form.year ? { releaseYear: Number(form.year) } : { releaseDate: null }),
      };
      let id: string;
      const existingId = titleId ?? createdId;
      if (existingId) {
        id = existingId;
      } else {
        const response = await fetch('/api/admin/anime', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, isPublished: false }),
        });
        const result = await response.json();
        if (!response.ok || typeof result.anime?.id !== 'string') throw new Error(result.error || 'Could not create title.');
        id = result.anime.id;
        setCreatedId(id);
      }

      if (posterFile) {
        const asset = await uploadAdminMedia(posterFile, 'posters', id, 0);
        setPosterUrl(asset.url);
        setPosterAssetId(asset.id);
        setPosterFile(null);
      }

      const response = await fetch(`/api/admin/anime/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, isPublished: form.isPublished }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save title.');
      onSaved(id);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save title.');
    } finally {
      setSaving(false);
    }
  };

  return <div className="fixed inset-0 z-50 grid place-items-center bg-[#21182c]/65 p-3 backdrop-blur-sm sm:p-5" role="presentation">
    <section role="dialog" aria-modal="true" aria-labelledby="title-editor-heading" className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] shadow-2xl">
      <header className="flex items-center justify-between border-b border-[#E6DDD2] px-5 py-4 sm:px-6">
        <div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#A65A55]">Catalogue title</p><h2 id="title-editor-heading" className="mt-1 font-serif text-2xl font-semibold text-[#2B223A]">{titleId ? 'Edit title' : 'Add title'}</h2></div>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Close title form" className="grid size-10 place-items-center rounded-xl text-[#766B7C] hover:bg-[#F1EBE2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF665B] disabled:opacity-50"><X size={18} /></button>
      </header>
      {loading ? <div className="grid min-h-48 place-items-center text-sm text-[#766B7C]" role="status"><Loader2 className="mr-2 inline animate-spin" size={18} /> Loading title…</div> : <form onSubmit={handleSubmit} className="min-h-0 space-y-5 overflow-y-auto p-5 sm:p-6">
        {error && <p role="alert" className="rounded-xl border border-[#E7C8C3] bg-[#FFF0ED] px-3 py-2.5 text-sm text-[#873F39]">{error}{createdId && !titleId ? ' This draft is saved; retry to continue.' : ''}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={`${labelClass} sm:col-span-2`}>Title name<input required maxLength={500} value={form.title} onChange={(event) => change('title', event.target.value)} className={fieldClass} /></label>
          <label className={labelClass}>Category<input required list="title-category-options" maxLength={80} value={form.category} onChange={(event) => { const category = event.target.value; change('category', category); change('type', typeFor(category, form.type)); }} className={fieldClass} /><datalist id="title-category-options">{[...new Set([...knownCategories, form.category])].filter(Boolean).map((category) => <option key={category} value={category}>{categories.find(item => item.value === category)?.label || category}</option>)}</datalist></label>
          {categories.some(item => item.value === form.category)
            ? <label className={labelClass}>Format<input readOnly value={form.type === 'Movie' ? 'Movie' : form.type === 'Drama' ? 'Drama' : ['OVA', 'ONA', 'Special'].includes(form.type) ? form.type : 'TV'} className={`${fieldClass} bg-[#F7F3EB]`} /></label>
            : <label className={labelClass}>Content format<select value={form.type} onChange={(event) => change('type', event.target.value as TitleType)} className={fieldClass}><option value="Movie">Movie</option><option value="TV">TV series</option><option value="Drama">Drama</option><option value="OVA">Anime</option></select></label>}
          <label className={labelClass}>Release year<input type="number" min={1000} max={9999} inputMode="numeric" value={form.year} onChange={(event) => change('year', event.target.value)} placeholder="Year, if known" className={fieldClass} /></label>
          <label className={labelClass}>Catalogue status<select value={form.status} onChange={(event) => change('status', event.target.value as TitleData['status'])} className={fieldClass}><option value="Upcoming">Upcoming</option><option value="Airing">Airing</option><option value="Finished">Finished</option></select></label>
          <label className={labelClass}>English title<input maxLength={500} value={form.titleEnglish} onChange={(event) => change('titleEnglish', event.target.value)} className={fieldClass} /></label>
          <label className={labelClass}>Japanese title<input maxLength={500} value={form.titleJapanese} onChange={(event) => change('titleJapanese', event.target.value)} className={fieldClass} /></label>
          <label className={`${labelClass} sm:col-span-2`}>Card description<textarea maxLength={2000} rows={3} value={form.cardDescription} onChange={(event) => change('cardDescription', event.target.value)} className={`${fieldClass} py-2`} /></label>
          <label className={`${labelClass} sm:col-span-2`}>Detail/download page description<textarea maxLength={20000} rows={4} value={form.description} onChange={(event) => change('description', event.target.value)} className={`${fieldClass} py-2`} /></label>
          <label className="flex min-h-11 items-center gap-3 rounded-xl border border-[#E6DDD2] bg-[#FCFAF6] px-3 text-sm font-semibold text-[#554A5E] sm:col-span-2"><input type="checkbox" checked={form.isPublished} onChange={(event) => change('isPublished', event.target.checked)} className="size-4 accent-[#A65A55]" />Publish this title</label>
        </div>
        <div className="rounded-2xl border border-[#E6DDD2] bg-[#FCFAF6] p-4">
          <h3 className="font-semibold text-[#2B223A]">Poster</h3>
          <p className="mt-1 text-xs text-[#766B7C]">Supported image formats and upload limits are enforced by the existing Neon media upload flow.</p>
          <div className="mt-3"><ImageUpload ownerId={titleId ?? createdId ?? undefined} currentUrl={posterUrl} currentAssetId={posterAssetId} onUpload={(url, _id, asset) => { setPosterUrl(url); setPosterAssetId(asset?.assetId ?? null); }} onRemove={() => { setPosterUrl(null); setPosterAssetId(null); }} {...(!titleId && !createdId ? { onFileSelected: setPosterFile } : {})} />
            {posterFile && <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs text-[#554A5E]"><span className="truncate">Selected: {posterFile.name}</span><button type="button" onClick={() => setPosterFile(null)} className="font-semibold text-[#873F39] underline">Remove selected poster</button></div>}
          </div>
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-[#E6DDD2] pt-4 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={saving} className="min-h-11 rounded-xl border border-[#DED4C8] px-4 text-sm font-semibold text-[#554A5E] hover:bg-[#F7F3EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF665B] disabled:opacity-50">Cancel</button>
          <button type="submit" disabled={saving || loading || Boolean(titleId && error && !form.title)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#2B223A] px-5 text-sm font-semibold text-white hover:bg-[#44334D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF665B] disabled:opacity-60">{saving ? <><Loader2 size={16} className="animate-spin" /> Saving…</> : <><Plus size={16} /> {titleId ? 'Save changes' : 'Create title'}</>}</button>
        </div>
      </form>}
    </section>
  </div>;
}
