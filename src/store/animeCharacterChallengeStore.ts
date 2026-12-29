import { create } from 'zustand';
import {
  animeCharacterRoster,
  getAnimeChallengeCharacter,
  getNextAnimeOpponentId,
} from '@/lib/anime-character-challenge';

export type AnimeChallengePhase = 'invite' | 'playing' | 'won';

interface AnimeCharacterChallengeState {
  phase: AnimeChallengePhase;
  selectedCharacterId: string;
  currentOpponentId: string;
  selectCharacter: (id: string) => boolean;
  startChallenge: () => void;
  markWon: () => void;
  nextOpponentId: () => string | null;
}

const firstCharacterId = animeCharacterRoster[0].id;
const firstOpponentId = getNextAnimeOpponentId(firstCharacterId);

export const useAnimeCharacterChallengeStore = create<AnimeCharacterChallengeState>((set, get) => ({
  phase: 'invite',
  selectedCharacterId: firstCharacterId,
  currentOpponentId: firstOpponentId,

  selectCharacter: (id) => {
    if (get().phase !== 'invite' || !getAnimeChallengeCharacter(id)) return false;
    set({ selectedCharacterId: id, currentOpponentId: getNextAnimeOpponentId(id) });
    return true;
  },

  startChallenge: () => {
    if (get().phase === 'invite') set({ phase: 'playing' });
  },

  markWon: () => {
    if (get().phase === 'playing') set({ phase: 'won' });
  },

  nextOpponentId: () => {
    const state = get();
    if (state.phase !== 'won') return null;

    const id = getNextAnimeOpponentId(state.currentOpponentId, state.selectedCharacterId);
    set({ phase: 'invite', currentOpponentId: id });
    return id;
  },
}));
