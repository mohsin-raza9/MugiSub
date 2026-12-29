'use client';

import { useState } from 'react';
import { Loader2, X } from 'lucide-react';

type SeasonOption = { id: string; number: number; title: string };

export default function TitleStructureModal({ title, animeId, kind, seasons, onClose, onSaved }: {
  title: string;
  animeId: string;
  kind: 'season' | 'episode';
  seasons: SeasonOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [number, setNumber] = useState('1');
  const [name, setName] = useState('');
  const [seasonId, setSeasonId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const response = await fetch(kind === 'season' ? '/api/admin/season' : '/api/admin/episode', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(kind === 'season'
          ? { animeId, number: Number(number), title: name.trim() || null }
          : { animeId, episodeNumber: Number(number), title: name.trim(), seasonId: seasonId || null }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Could not add ${kind}.`);
      onSaved();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `Could not add ${kind}.`);
    } finally {
      setSaving(false);
    }
  };

  const fieldClass = 'mt-1 block min-h-11 w-full rounded-xl border border-[#DED4C8] bg-white px-3 text-sm text-[#2B223A] focus:border-[#745A72] focus:outline-none focus:ring-2 focus:ring-[#745A72]/15';
  return <div className="fixed inset-0 z-[60] grid place-items-center bg-[#21182c]/65 p-3 backdrop-blur-sm" role="presentation">
    <section role="dialog" aria-modal="true" aria-labelledby="structure-heading" className="w-full max-w-lg rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] shadow-2xl">
      <header className="flex items-center justify-between border-b border-[#E6DDD2] px-5 py-4">
        <div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#A65A55]">{title}</p><h2 id="structure-heading" className="mt-1 font-serif text-xl font-semibold text-[#2B223A]">Add {kind}</h2></div>
        <button type="button" onClick={onClose} disabled={saving} aria-label={`Close add ${kind} form`} className="grid size-10 place-items-center rounded-xl text-[#766B7C] hover:bg-[#F1EBE2]"><X size={18} /></button>
      </header>
      <form onSubmit={submit} className="space-y-4 p-5">
        {error && <p role="alert" className="rounded-xl border border-[#E7C8C3] bg-[#FFF0ED] px-3 py-2 text-sm text-[#873F39]">{error}</p>}
        <label className="block text-xs font-semibold text-[#554A5E]">{kind === 'season' ? 'Season number' : 'Episode number'}<input required type="number" min="1" value={number} onChange={(event) => setNumber(event.target.value)} className={fieldClass} /></label>
        <label className="block text-xs font-semibold text-[#554A5E]">{kind === 'season' ? 'Season name (optional)' : 'Episode title'}<input required={kind === 'episode'} maxLength={500} value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} /></label>
        {kind === 'episode' && seasons.length > 0 && <label className="block text-xs font-semibold text-[#554A5E]">Season<select value={seasonId} onChange={(event) => setSeasonId(event.target.value)} className={fieldClass}><option value="">No season</option>{seasons.map((season) => <option key={season.id} value={season.id}>Season {season.number}{season.title ? ` · ${season.title}` : ''}</option>)}</select></label>}
        <div className="flex flex-col-reverse gap-2 border-t border-[#E6DDD2] pt-4 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={saving} className="min-h-11 rounded-xl border border-[#DED4C8] px-4 text-sm font-semibold text-[#554A5E] hover:bg-[#F7F3EB]">Cancel</button>
          <button type="submit" disabled={saving} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#2B223A] px-5 text-sm font-semibold text-white hover:bg-[#44334D] disabled:opacity-60">{saving && <Loader2 size={16} className="animate-spin" />}{saving ? 'Saving…' : `Add ${kind}`}</button>
        </div>
      </form>
    </section>
  </div>;
}
