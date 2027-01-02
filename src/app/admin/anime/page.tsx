'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, Edit, Trash2, Film, Video, Clapperboard, LayoutList, Loader2, Plus, Search, FileText } from 'lucide-react';
import ConfirmModal from '@/components/admin/ui/ConfirmModal';
import TitleEditorModal from '@/components/admin/ui/TitleEditorModal';
import TitleStructureModal from '@/components/admin/ui/TitleStructureModal';
import EditSeasonModal from '@/components/admin/ui/EditSeasonModal';
import EditEpisodeModal from '@/components/admin/ui/EditEpisodeModal';
import { fetchAllPages } from '@/lib/client-pagination';

type Episode = { id: string, episodeNumber: number, title: string, description: string, _count?: { subtitles: number } };
type Season = { id: string, number: number, title: string, episodes: Episode[] };
type Anime = { id: string, title: string, type: string, category?: string | null, status: string, isPublished: boolean, releaseDate?: string | null, seasons: Season[], episodes: Episode[], _count?: { subtitle: number } };

export default function AnimeAdminPage() {
    const [animeList, setAnimeList] = useState<Anime[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');

    // Confirm modal state
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [confirmConfig, setConfirmConfig] = useState<{
        title: string;
        message: string;
        onConfirm: () => Promise<boolean>;
        confirmText?: string;
        error?: string;
    } | null>(null);
    const [actionError, setActionError] = useState('');

    // Edit modal states
    const [titleEditorOpen, setTitleEditorOpen] = useState(false);
    const [titleEditorId, setTitleEditorId] = useState<string | null>(null);
    const [structureTarget, setStructureTarget] = useState<{ animeId: string; title: string; kind: 'season' | 'episode'; seasons: Season[] } | null>(null);
    const [editSeasonOpen, setEditSeasonOpen] = useState(false);
    const [editSeasonId, setEditSeasonId] = useState<string | null>(null);
    const [editEpisodeOpen, setEditEpisodeOpen] = useState(false);
    const [editEpisodeId, setEditEpisodeId] = useState<string | null>(null);
    const [editEpisodeAnimeId, setEditEpisodeAnimeId] = useState<string | null>(null);

    // Submitting state for delete loading
    const [isDeleting, setIsDeleting] = useState(false);

    const fetchAnime = async (showLoading = true) => {
        if (showLoading) {
            queueMicrotask(() => setLoading(true));
        }
        try {
            const data = await fetchAllPages<Anime>('/api/admin/anime?withSubtitlesOnly=true');
            setAnimeList(data);
            setActionError('');
            return true;
        } catch (error) {
            setActionError(error instanceof Error ? error.message : 'Could not load titles. Please try again.');
            return false;
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const load = async () => {
            await fetchAnime(false);
        };
        void load();
    }, []);

    const subtitleCount = (anime: Anime) =>
        (anime._count?.subtitle || 0) +
        anime.episodes.reduce((total, episode) => total + (episode._count?.subtitles || 0), 0) +
        anime.seasons.reduce((total, season) => total + season.episodes.reduce((sum, episode) => sum + (episode._count?.subtitles || 0), 0), 0);

    const visibleAnime = animeList.filter((anime) => {
        const query = search.trim().toLocaleLowerCase();
        const matchesSearch = !query || [anime.title, anime.category, anime.type].filter(Boolean).some((value) => value!.toLocaleLowerCase().includes(query));
        const matchesStatus = statusFilter === 'all' || (statusFilter === 'published' ? anime.isPublished : !anime.isPublished);
        return matchesSearch && matchesStatus;
    });

    const handleDeleteConfirm = async () => {
        if (confirmConfig?.onConfirm) {
            setIsDeleting(true);
            let completed = false;
            try {
                completed = await confirmConfig.onConfirm();
            } finally {
                setIsDeleting(false);
                if (completed) {
                    setConfirmOpen(false);
                    setConfirmConfig(null);
                }
            }
        }
    };

    const runDeleteRequest = async (url: string) => {
        try {
            const response = await fetch(url, { method: 'DELETE' });
            const result = await response.json().catch(() => null);
            if (!response.ok) throw new Error(typeof result?.error === 'string' ? result.error : `Delete failed (${response.status}).`);
            await fetchAnime(false);
            window.dispatchEvent(new Event('mugisub-catalogue-invalidated'));
            return true;
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Delete failed. Please retry.';
            setConfirmConfig((current) => current ? { ...current, error: message } : current);
            return false;
        }
    };

    const deleteAnime = (id: string) => {
        const targetAnime = animeList.find(a => a.id === id);
        setActionError('');
        setConfirmConfig({
            title: 'DELETE ANIME',
            message: `Delete "${targetAnime?.title || 'this title'}"? The server only allows deletion after the title is unpublished and has no linked seasons, episodes, subtitles, or other related records.`,
            confirmText: 'DELETE ANIME',
            onConfirm: () => runDeleteRequest(`/api/admin/anime/${encodeURIComponent(id)}`),
        });
        setConfirmOpen(true);
    };

    const deleteSeason = (id: string) => {
        setActionError('');
        setConfirmConfig({
            title: 'DELETE SEASON',
            message: 'Are you sure you want to delete this season? All episodes in this season will be unlinked.',
            confirmText: 'DELETE SEASON',
            onConfirm: () => runDeleteRequest(`/api/admin/season/${encodeURIComponent(id)}`),
        });
        setConfirmOpen(true);
    };

    const deleteEpisode = (id: string) => {
        setActionError('');
        setConfirmConfig({
            title: 'DELETE EPISODE',
            message: 'Are you sure you want to delete this episode? This will also delete all associated subtitles.',
            confirmText: 'DELETE EPISODE',
            onConfirm: () => runDeleteRequest(`/api/admin/episode/${encodeURIComponent(id)}`),
        });
        setConfirmOpen(true);
    };

    // ----- Render Components -----
    const EpisodeRow = ({ episode, animeId }: { episode: Episode; animeId: string }) => (
        <div className="flex items-center justify-between py-2 px-4 bg-[#bdbfc3] border border-[#999] shadow-[0_1px_3px_0_rgba(0,0,0,0.4)] hover:bg-[#2c3446] transition-colors ml-12 rounded-sm m-2 border-l-2 group">
            <div className="flex items-center gap-3">
                <Video size={16} className="text-gray-400" />
                <span className="text-sm text-[#3b4358] group-hover:text-gray-100">
                    Episode {episode.episodeNumber} {episode.title ? `- ${episode.title}` : ''}
                </span>
            </div>
            <div className="flex gap-1">
                <button
                    onClick={() => {
                        setEditEpisodeId(episode.id);
                        setEditEpisodeAnimeId(animeId);
                        setEditEpisodeOpen(true);
                    }}
                    className="p-1.5 hover:bg-blue-600/30 text-blue-600 rounded transition-colors cursor-pointer"
                    title="Edit Episode"
                >
                    <Edit size={13} />
                </button>
                <button
                    onClick={() => deleteEpisode(episode.id)}
                    className="p-1.5 hover:bg-red-600/30 text-red-600 rounded transition-colors cursor-pointer"
                    title="Delete Episode"
                >
                    <Trash2 size={13} />
                </button>
            </div>
        </div>
    );

    const SeasonRow = ({ season, animeId }: { season: Season; animeId: string }) => {
        const [expanded, setExpanded] = useState(false);
        return (
            <div className="flex flex-col ml-6 m-2">
                <div
                    className="flex items-center justify-between py-2 px-4 bg-[#bdbfc3] border border-[#999] shadow-[0_1px_3px_0_rgba(0,0,0,0.4)] hover:bg-[#343d52] transition-colors cursor-pointer rounded-sm group"
                    onClick={() => setExpanded(!expanded)}
                >
                    <div className="flex items-center gap-3">
                        {expanded ? <ChevronDown size={18} className="text-gray-400" /> : <ChevronRight size={18} className="text-gray-400" />}
                        <LayoutList size={16} className="text-purple-950/40" />
                        <span className="text-sm font-semibold text-[#3b4358] group-hover:text-gray-100">
                            Season {season.number} {season.title ? `- ${season.title}` : ''}
                        </span>
                        <span className="text-xs bg-purple-950/40 text-purple-300 px-2 py-0.5 rounded-full font-mono">
                            {season.episodes?.length || 0} eps
                        </span>
                    </div>
                    <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                        <button
                            onClick={() => {
                                setEditSeasonId(season.id);
                                setEditSeasonOpen(true);
                            }}
                            className="p-1.5 hover:bg-blue-600/30 text-blue-600 rounded transition-colors cursor-pointer"
                            title="Edit Season"
                        >
                            <Edit size={13} />
                        </button>
                        <button
                            onClick={() => deleteSeason(season.id)}
                            className="p-1.5 hover:bg-red-600/30 text-red-600 rounded transition-colors cursor-pointer"
                            title="Delete Season"
                        >
                            <Trash2 size={13} />
                        </button>
                    </div>
                </div>
                {expanded && (
                    <div className="mt-1">
                        {season.episodes?.map(ep => <EpisodeRow key={ep.id} episode={ep} animeId={animeId} />)}
                        {(!season.episodes || season.episodes.length === 0) && (
                            <div className="ml-12 text-xs text-gray-500 py-3 italic">No episodes in this season yet.</div>
                        )}
                    </div>
                )}
            </div>
        );
    };

    const AnimeRow = ({ anime }: { anime: Anime }) => {
        const [expanded, setExpanded] = useState(false);
        const hasChildren = anime.type === 'TV' || anime.type === 'Drama' || (anime.seasons?.length > 0) || (anime.episodes?.length > 0);
        const isMovie = anime.type === 'Movie';
        const uploadedSubtitles = subtitleCount(anime);

        return (
            <div className="group flex flex-col overflow-hidden rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] shadow-[0_5px_18px_#2b223a0a] transition hover:-translate-y-0.5 hover:shadow-[0_12px_26px_#2b223a12]">
                <div
                    className={`flex items-center justify-between gap-4 border-l-4 bg-[#FFFDF9] px-4 py-4 cursor-pointer transition-colors ${
                        anime.status === 'Airing'
                            ? 'border-[#009135]'
                            : anime.status === 'Upcoming'
                            ? 'border-[#0149a0]'
                            : 'border-[#626d7d]'
                    }`}
                    onClick={() => setExpanded(!expanded)}
                >
                    <div className="flex items-center gap-4">
                        {isMovie ? (
                            <Clapperboard size={20} className="text-purple-400 shrink-0" />
                        ) : hasChildren ? (
                            expanded ? (
                                <ChevronDown size={20} className="text-gray-400 shrink-0" />
                            ) : (
                                <ChevronRight size={20} className="text-gray-400 shrink-0" />
                            )
                        ) : (
                            <Film size={20} className="text-gray-500 shrink-0" />
                        )}
                        <div>
                            <h3 className="truncate text-base font-semibold text-[#2B223A]">{anime.title}</h3>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                                <span className="rounded-full bg-[#2B223A] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#FFFDF9]">
                                    {anime.category || anime.type}
                                </span>
                                {anime.releaseDate && <span className="text-xs text-[#766B7C]">{new Date(anime.releaseDate).getUTCFullYear()}</span>}
                                <span className={`text-xs font-semibold ${anime.isPublished ? 'text-[#28794B]' : 'text-[#8C5D18]'}`}>{anime.isPublished ? 'Published' : 'Draft'}</span>
                                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    anime.status === 'Airing'
                                        ? 'text-[#009135] border-[#009135]/30 bg-[#009135]/10'
                                        : anime.status === 'Upcoming'
                                        ? 'text-[#0149a0] border-[#0149a0]/30 bg-[#0149a0]/10'
                                        : 'text-[#626d7d] border-[#626d7d]/30 bg-[#626d7d]/10'
                                }`}>
                                    {anime.status}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#F1EBE2] px-2 py-0.5 text-[10px] font-semibold text-[#554A5E]"><FileText size={11} /> {uploadedSubtitles} subtitle{uploadedSubtitles === 1 ? '' : 's'}</span>
                                {!isMovie && (
                                    <span className="text-[10px] font-mono text-gray-400 bg-[#3b4358] px-1.5 py-0.5 rounded">
                                        {(anime.seasons?.length || 0) + (anime.episodes?.length || 0)} items
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1" onClick={e => e.stopPropagation()}>
                        <Link href="/admin/subtitles" className="hidden items-center gap-1 rounded-lg border border-[#E6DDD2] px-2.5 py-2 text-xs font-semibold text-[#554A5E] hover:bg-[#F7F3EB] sm:inline-flex" title="Manage uploaded subtitles">
                            <FileText size={14} /> Subtitles
                        </Link>
                        <button
                                onClick={() => {
                                    setTitleEditorId(anime.id);
                                    setTitleEditorOpen(true);
                            }}
                            className="p-2 hover:bg-blue-600/20 text-blue-600 rounded transition-colors cursor-pointer"
                            title="Edit title"
                            aria-label={`Edit ${anime.title}`}
                        >
                            <Edit size={15} />
                        </button>
                        <button
                            onClick={() => deleteAnime(anime.id)}
                            className="p-2 hover:bg-red-600/20 text-red-600 rounded transition-colors cursor-pointer"
                            title="Delete Anime"
                        >
                            <Trash2 size={15} />
                        </button>
                    </div>
                </div>

                {expanded && !isMovie && (
                    <div className="bg-[#bdbfc3] border border-[#999] rounded-b-md">
                        <div className="flex flex-wrap justify-end gap-2 border-b border-[#999] p-3">
                            <button type="button" onClick={() => setStructureTarget({ animeId: anime.id, title: anime.title, kind: 'season', seasons: anime.seasons ?? [] })} className="min-h-9 rounded-lg border border-[#787b80] bg-[#FFFDF9] px-3 text-xs font-semibold text-[#2B223A] hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF665B]">Add season</button>
                            <button type="button" onClick={() => setStructureTarget({ animeId: anime.id, title: anime.title, kind: 'episode', seasons: anime.seasons ?? [] })} className="min-h-9 rounded-lg bg-[#2B223A] px-3 text-xs font-semibold text-white hover:bg-[#44334D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF665B]">Add episode</button>
                        </div>
                        {anime.seasons?.map(s => <SeasonRow key={s.id} season={s} animeId={anime.id} />)}
                        {anime.episodes?.map(ep => <EpisodeRow key={ep.id} episode={ep} animeId={anime.id} />)}
                        {anime.seasons?.length === 0 && anime.episodes?.length === 0 && (
                            <div className="text-xs text-gray-500 p-6 text-center border border-dashed border-gray-700 rounded-sm italic">
                                No seasons or episodes yet. Use the commands in the sidebar to add some!
                            </div>
                        )}
                    </div>
                )}
            </div>
        );
    };

    return (
        <div className="mt-5 flex min-h-[calc(100vh-60px)] flex-col">
            {actionError && <p role="alert" className="mb-3 rounded-xl border border-[#E7C8C3] bg-[#FFF0ED] px-4 py-3 text-sm text-[#873F39]">{actionError}</p>}
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-[#E6DDD2] pb-5">
                <div>
                    <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#E87970]">Catalogue management</p>
                    <h1 className="mt-1 text-3xl font-semibold text-[#2B223A]">Titles</h1>
                    <p className="mt-2 max-w-2xl text-sm text-[#766B7C]">Only titles with an uploaded subtitle appear here. Manage the title structure and jump straight to subtitle management.</p>
                </div>
                <button type="button" onClick={() => { setTitleEditorId(null); setTitleEditorOpen(true); }} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#FF665B] px-4 text-sm font-semibold text-[#2B223A] transition-colors hover:bg-[#FF8178] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFFDF9]">
                    <Plus size={16} className="mr-2" /> Add title
                </button>
            </div>
            <div className="mb-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_auto]">
                <label className="relative block">
                    <span className="sr-only">Search uploaded titles</span>
                    <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8C7B87]" />
                    <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search uploaded titles" className="min-h-11 w-full rounded-xl border border-[#E6DDD2] bg-[#FFFDF9] pl-9 pr-3 text-sm text-[#2B223A] outline-none focus:border-[#2B223A]" />
                </label>
                <label className="block">
                    <span className="sr-only">Filter titles by status</span>
                    <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="min-h-11 w-full rounded-xl border border-[#E6DDD2] bg-[#FFFDF9] px-3 text-sm text-[#2B223A] outline-none focus:border-[#2B223A]">
                        <option value="all">All statuses</option>
                        <option value="published">Published</option>
                        <option value="draft">Drafts</option>
                    </select>
                </label>
                <div className="flex min-h-11 items-center justify-center rounded-xl border border-[#E6DDD2] bg-[#F1EBE2] px-4 text-xs font-semibold text-[#554A5E]">{visibleAnime.length} uploaded title{visibleAnime.length === 1 ? '' : 's'}</div>
            </div>
            <div className="flex-1 overflow-y-auto [scrollbar-width:thin] [scrollbar-color:#2e384d_#1a202c]">
                {loading ? (
                    <div className="flex items-center justify-center h-40">
                        <Loader2 size={24} className="text-gray-500 animate-spin" />
                        <span className="ml-3 text-gray-400 text-sm tracking-widest uppercase">Loading Database...</span>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {visibleAnime.map(anime => <AnimeRow key={anime.id} anime={anime} />)}
                        {visibleAnime.length === 0 && (
                            <div className="mx-auto max-w-xl rounded-2xl border border-dashed border-[#D5C8BC] bg-[#FFFDF9] px-6 py-14 text-center text-[#766B7C]">
                                <FileText size={32} className="mx-auto mb-3 text-[#A65A55]" />
                                <p className="font-semibold text-[#2B223A]">No uploaded subtitles yet</p>
                                <p className="mt-2 text-sm">Create a title and upload its first subtitle from the Subtitles workspace.</p>
                                <Link href="/admin/subtitles?mode=upload" className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#2B223A] px-4 text-sm font-semibold text-white hover:bg-[#44334D]"><Plus size={15} /> Upload subtitles</Link>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Modals */}
            <ConfirmModal
                isOpen={confirmOpen}
                title={confirmConfig?.title || ''}
                message={confirmConfig?.message || ''}
                confirmText={confirmConfig?.confirmText || 'Confirm'}
                error={confirmConfig?.error}
                onConfirm={handleDeleteConfirm}
                onCancel={() => {
                    if (!isDeleting) {
                        setConfirmOpen(false);
                        setConfirmConfig(null);
                    }
                }}
                isLoading={isDeleting}
            />

            {titleEditorOpen && <TitleEditorModal
                key={titleEditorId ?? 'new-title'}
                isOpen={true}
                titleId={titleEditorId}
                onClose={() => {
                    setTitleEditorOpen(false);
                    setTitleEditorId(null);
                }}
                onSaved={() => void fetchAnime()}
            />}

            {structureTarget && <TitleStructureModal
                animeId={structureTarget.animeId}
                title={structureTarget.title}
                kind={structureTarget.kind}
                seasons={structureTarget.seasons}
                onClose={() => setStructureTarget(null)}
                onSaved={fetchAnime}
            />}

            <EditSeasonModal
                isOpen={editSeasonOpen}
                seasonId={editSeasonId}
                onClose={() => {
                    setEditSeasonOpen(false);
                    setEditSeasonId(null);
                }}
                onSaved={fetchAnime}
            />

            <EditEpisodeModal
                isOpen={editEpisodeOpen}
                episodeId={editEpisodeId}
                animeId={editEpisodeAnimeId}
                onClose={() => {
                    setEditEpisodeOpen(false);
                    setEditEpisodeId(null);
                    setEditEpisodeAnimeId(null);
                }}
                onSaved={fetchAnime}
            />

        </div>
    );
}
