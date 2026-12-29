export type AnimePuzzleType = 'seal-grid' | 'pipe-connect' | 'crest-match' | 'relic-slide';
export type AnimeChallengeDifficulty = 'easy' | 'medium' | 'hard';
export type AnimeSummonTag = 'CHALLENGE RECEIVED • RANK S' | 'PARTY INVITE';
export type AnimeStarterPerk = '+1 hint' | '+2 moves' | 'timer bonus';

export interface AnimeChallengeCharacter {
  id: string;
  name: string;
  anime: string;
  puzzleType: AnimePuzzleType;
  summonTag: AnimeSummonTag;
  dialogue: string;
  durationSec: number;
  difficulty: AnimeChallengeDifficulty;
  starterPerk: AnimeStarterPerk;
  artworkPath: string;
}

export const animeCharacterRoster: readonly AnimeChallengeCharacter[] = [
  {
    id: 'naruto-uzumaki', name: 'Naruto Uzumaki', anime: 'Naruto',
    puzzleType: 'seal-grid', summonTag: 'CHALLENGE RECEIVED • RANK S',
    dialogue: 'Turn the right seals, and the path will open.',
    durationSec: 180, difficulty: 'medium', starterPerk: '+1 hint', artworkPath: '/puzzles/naruto-uzumaki.svg',
  },
  {
    id: 'monkey-d-luffy', name: 'Monkey D. Luffy', anime: 'One Piece',
    puzzleType: 'relic-slide', summonTag: 'PARTY INVITE',
    dialogue: 'Move the pieces and see what is waiting at the end.',
    durationSec: 180, difficulty: 'medium', starterPerk: '+2 moves', artworkPath: '/puzzles/monkey-d-luffy.svg',
  },
  {
    id: 'tanjiro-kamado', name: 'Tanjiro Kamado', anime: 'Demon Slayer',
    puzzleType: 'pipe-connect', summonTag: 'PARTY INVITE',
    dialogue: 'Follow the energy until every path connects.',
    durationSec: 150, difficulty: 'easy', starterPerk: 'timer bonus', artworkPath: '/puzzles/tanjiro-kamado.svg',
  },
  {
    id: 'anya-forger', name: 'Anya Forger', anime: 'Spy x Family',
    puzzleType: 'crest-match', summonTag: 'PARTY INVITE',
    dialogue: 'Remember where each crest is hiding.',
    durationSec: 120, difficulty: 'easy', starterPerk: '+1 hint', artworkPath: '/puzzles/anya-forger.svg',
  },
  {
    id: 'satoru-gojo', name: 'Satoru Gojo', anime: 'Jujutsu Kaisen',
    puzzleType: 'seal-grid', summonTag: 'CHALLENGE RECEIVED • RANK S',
    dialogue: 'A little patience will reveal the pattern.',
    durationSec: 240, difficulty: 'hard', starterPerk: 'timer bonus', artworkPath: '/puzzles/satoru-gojo.svg',
  },
  {
    id: 'usagi-tsukino', name: 'Usagi Tsukino', anime: 'Sailor Moon',
    puzzleType: 'crest-match', summonTag: 'PARTY INVITE',
    dialogue: 'Find every pair before the stars fade.',
    durationSec: 150, difficulty: 'medium', starterPerk: '+1 hint', artworkPath: '/puzzles/usagi-tsukino.svg',
  },
  {
    id: 'izuku-midoriya', name: 'Izuku Midoriya', anime: 'My Hero Academia',
    puzzleType: 'pipe-connect', summonTag: 'CHALLENGE RECEIVED • RANK S',
    dialogue: 'Plan each turn and complete the circuit.',
    durationSec: 210, difficulty: 'hard', starterPerk: '+2 moves', artworkPath: '/puzzles/izuku-midoriya.svg',
  },
  {
    id: 'edward-elric', name: 'Edward Elric', anime: 'Fullmetal Alchemist',
    puzzleType: 'relic-slide', summonTag: 'CHALLENGE RECEIVED • RANK S',
    dialogue: 'Every piece has its place in the design.',
    durationSec: 240, difficulty: 'hard', starterPerk: '+1 hint', artworkPath: '/puzzles/edward-elric.svg',
  },
];

export function getAnimeChallengeCharacter(id: string): AnimeChallengeCharacter | undefined {
  return animeCharacterRoster.find((character) => character.id === id);
}

export function getNextAnimeOpponentId(currentOpponentId: string, selectedCharacterId?: string): string {
  if (animeCharacterRoster.length < (selectedCharacterId ? 3 : 2)) {
    throw new Error('The anime challenge roster needs another opponent.');
  }

  const currentIndex = animeCharacterRoster.findIndex((character) => character.id === currentOpponentId);
  for (let offset = 1; offset <= animeCharacterRoster.length; offset++) {
    const candidate = animeCharacterRoster[(currentIndex + offset) % animeCharacterRoster.length];
    if (candidate.id !== currentOpponentId && candidate.id !== selectedCharacterId) return candidate.id;
  }
  throw new Error('No different anime challenge opponent is available.');
}
