import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCrestDeck,
  createSlideBoard,
  flipSeal,
  getCrestHint,
  getPipeHint,
  getRoundResources,
  getSealHint,
  getSlideHint,
  initialPipeRotations,
  initialSealMask,
  isPipeConnected,
  isSlideSolved,
  pipeSolution,
  rotatePipeMask,
  slideRelic,
} from '../src/lib/anime-puzzle-logic.ts';

test('starter perks modify the round resources', () => {
  const base = getRoundResources('seal-grid', '+1 hint', 180);
  assert.deepEqual(base, { timeSec: 180, moves: 24, hints: 2 });
  assert.deepEqual(getRoundResources('seal-grid', '+2 moves', 180), { timeSec: 180, moves: 26, hints: 1 });
  assert.deepEqual(getRoundResources('seal-grid', 'timer bonus', 180), { timeSec: 210, moves: 24, hints: 1 });
});

test('seal-grid starts unsolved and hints lead to a solution', () => {
  let mask = initialSealMask;
  assert.notEqual(mask, 0);
  for (let move = 0; move < 16 && mask !== 0; move++) {
    const hint = getSealHint(mask);
    assert.notEqual(hint, null);
    mask = flipSeal(mask, hint);
  }
  assert.equal(mask, 0);
});

test('pipe circuit has a valid solved layout and an unsolved start', () => {
  assert.equal(isPipeConnected(initialPipeRotations), false);
  assert.equal(isPipeConnected(Array(9).fill(0)), true);
  const rotations = [...initialPipeRotations];
  for (let index = 0; index < rotations.length; index++) {
    while (rotatePipeMask(pipeSolution[index], rotations[index]) !== pipeSolution[index]) rotations[index] = (rotations[index] + 1) % 4;
  }
  assert.equal(isPipeConnected(rotations), true);
  assert.notEqual(getPipeHint(initialPipeRotations), null);
});

test('crest deck contains eight pairs and a usable hint', () => {
  const deck = createCrestDeck(42);
  assert.equal(deck.length, 16);
  for (let crest = 0; crest < 8; crest++) assert.equal(deck.filter((value) => value === crest).length, 2);
  const pair = getCrestHint(deck, []);
  assert.equal(deck[pair[0]], deck[pair[1]]);
  assert.equal(getCrestHint(deck, deck.map((_, index) => index)), null);
});

test('sliding relic starts solvable and only adjacent moves work', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const board = createSlideBoard(seed);
    assert.equal(isSlideSolved(board), false);
    assert.deepEqual([...board].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const numbered = board.filter(Boolean);
    const inversions = numbered.reduce((count, value, index) => count + numbered.slice(index + 1).filter((other) => other < value).length, 0);
    assert.equal(inversions % 2, 0);
    const hint = getSlideHint(board);
    assert.notEqual(slideRelic(board, hint), null);
    assert.equal(slideRelic(board, board.indexOf(0)), null);
  }
});
