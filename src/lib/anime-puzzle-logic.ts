import type { AnimePuzzleType, AnimeStarterPerk } from './anime-character-challenge';

const baseMoves: Record<AnimePuzzleType, number> = {
  'seal-grid': 24,
  'pipe-connect': 28,
  'crest-match': 24,
  'relic-slide': 55,
};

export function getRoundResources(type: AnimePuzzleType, perk: AnimeStarterPerk, durationSec: number) {
  return {
    timeSec: durationSec + (perk === 'timer bonus' ? 30 : 0),
    moves: baseMoves[type] + (perk === '+2 moves' ? 2 : 0),
    hints: 1 + (perk === '+1 hint' ? 1 : 0),
  };
}

const sealNeighbors = (index: number) => [index, index - 4, index + 4, index % 4 ? index - 1 : -1, index % 4 < 3 ? index + 1 : -1]
  .filter((neighbor) => neighbor >= 0 && neighbor < 16);

export function flipSeal(mask: number, index: number): number {
  if (!Number.isInteger(index) || index < 0 || index >= 16) return mask;
  return sealNeighbors(index).reduce((next, neighbor) => next ^ (1 << neighbor), mask);
}

export const initialSealMask = [0, 2, 5, 9, 12, 15].reduce(flipSeal, 0);

// Solve the 16-cell Lights Out grid with a small GF(2) elimination.
export function getSealHint(mask: number): number | null {
  if (mask === 0) return null;
  const rows = Array.from({ length: 16 }, (_, tile) => {
    let equation = ((mask >> tile) & 1) << 16;
    for (let move = 0; move < 16; move++) if (sealNeighbors(move).includes(tile)) equation |= 1 << move;
    return equation;
  });
  const pivots: number[] = [];
  for (let column = 0; column < 16; column++) {
    const pivot = rows.findIndex((row, index) => index >= pivots.length && (row & (1 << column)) !== 0);
    if (pivot < 0) continue;
    [rows[pivots.length], rows[pivot]] = [rows[pivot], rows[pivots.length]];
    for (let row = 0; row < 16; row++) if (row !== pivots.length && (rows[row] & (1 << column))) rows[row] ^= rows[pivots.length];
    pivots.push(column);
  }
  if (rows.slice(pivots.length).some((row) => row & (1 << 16))) return null;
  let solution = 0;
  for (let row = pivots.length - 1; row >= 0; row--) {
    const column = pivots[row];
    const otherBits = rows[row] & solution & 0xffff;
    const parity = otherBits.toString(2).replaceAll('0', '').length % 2;
    if (((rows[row] >> 16) & 1) !== parity) solution |= 1 << column;
  }
  return pivots.find((column) => solution & (1 << column)) ?? null;
}

// N/E/S/W bits. Every tile belongs to one continuous path from tile 0 to tile 8.
export const pipeSolution = [2, 10, 12, 6, 10, 9, 3, 10, 8] as const;
export const initialPipeRotations = [2, 1, 1, 2, 1, 2, 1, 1, 2] as const;

export function rotatePipeMask(mask: number, turns: number): number {
  let result = mask;
  for (let turn = 0; turn < ((turns % 4) + 4) % 4; turn++) result = ((result << 1) & 15) | (result >> 3);
  return result;
}

export function isPipeConnected(rotations: readonly number[]): boolean {
  if (rotations.length !== 9) return false;
  const masks = rotations.map((rotation, index) => rotatePipeMask(pipeSolution[index], rotation));
  const directions = [
    { bit: 1, opposite: 4, delta: -3, allowed: (index: number) => index >= 3 },
    { bit: 2, opposite: 8, delta: 1, allowed: (index: number) => index % 3 < 2 },
    { bit: 4, opposite: 1, delta: 3, allowed: (index: number) => index < 6 },
    { bit: 8, opposite: 2, delta: -1, allowed: (index: number) => index % 3 > 0 },
  ];
  for (let index = 0; index < 9; index++) {
    for (const direction of directions) {
      const connected = (masks[index] & direction.bit) !== 0;
      if (!direction.allowed(index)) { if (connected) return false; continue; }
      if (connected !== ((masks[index + direction.delta] & direction.opposite) !== 0)) return false;
    }
  }
  const visited = new Set([0]);
  const queue = [0];
  for (const index of queue) for (const direction of directions) {
    if ((masks[index] & direction.bit) && direction.allowed(index)) {
      const neighbor = index + direction.delta;
      if (!visited.has(neighbor)) { visited.add(neighbor); queue.push(neighbor); }
    }
  }
  return visited.size === 9 && visited.has(8);
}

export function getPipeHint(rotations: readonly number[]): number | null {
  const index = rotations.findIndex((rotation, tile) => rotatePipeMask(pipeSolution[tile], rotation) !== pipeSolution[tile]);
  return index < 0 ? null : index;
}

function nextSeed(seed: number): number {
  let value = seed | 0;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  return value >>> 0;
}

export function createCrestDeck(seed: number): number[] {
  const deck = Array.from({ length: 16 }, (_, index) => index % 8);
  let random = seed || 1;
  for (let index = deck.length - 1; index > 0; index--) {
    random = nextSeed(random);
    const swap = random % (index + 1);
    [deck[index], deck[swap]] = [deck[swap], deck[index]];
  }
  return deck;
}

export function getCrestHint(deck: readonly number[], matched: readonly number[]): [number, number] | null {
  for (let index = 0; index < deck.length; index++) {
    if (matched.includes(index)) continue;
    const pair = deck.findIndex((crest, other) => other > index && !matched.includes(other) && crest === deck[index]);
    if (pair >= 0) return [index, pair];
  }
  return null;
}

export const solvedSlide = [1, 2, 3, 4, 5, 6, 7, 8, 0] as const;

export function adjacentSlideIndices(blank: number): number[] {
  return [blank - 3, blank + 3, blank % 3 ? blank - 1 : -1, blank % 3 < 2 ? blank + 1 : -1]
    .filter((index) => index >= 0 && index < 9);
}

export function slideRelic(board: readonly number[], index: number): number[] | null {
  const blank = board.indexOf(0);
  if (!adjacentSlideIndices(blank).includes(index)) return null;
  const next = [...board];
  [next[blank], next[index]] = [next[index], next[blank]];
  return next;
}

export function isSlideSolved(board: readonly number[]): boolean {
  return board.length === 9 && board.every((value, index) => value === solvedSlide[index]);
}

export function createSlideBoard(seed: number): number[] {
  let board: number[] = [...solvedSlide];
  let previousBlank = -1;
  let random = seed || 1;
  for (let move = 0; move < 26; move++) {
    const blank = board.indexOf(0);
    const options = adjacentSlideIndices(blank).filter((index) => index !== previousBlank);
    random = nextSeed(random);
    const next = slideRelic(board, options[random % options.length]);
    if (next) { board = next; previousBlank = blank; }
  }
  return isSlideSolved(board) ? slideRelic(board, adjacentSlideIndices(board.indexOf(0))[0])! : board;
}

function slideDistance(board: readonly number[]): number {
  return board.reduce((total, value, index) => {
    if (value === 0) return total;
    const goal = value - 1;
    return total + Math.abs(Math.floor(index / 3) - Math.floor(goal / 3)) + Math.abs(index % 3 - goal % 3);
  }, 0);
}

export function getSlideHint(board: readonly number[]): number | null {
  const options = adjacentSlideIndices(board.indexOf(0));
  if (!options.length) return null;
  return options.reduce((best, index) => slideDistance(slideRelic(board, index)!) < slideDistance(slideRelic(board, best)!) ? index : best);
}
