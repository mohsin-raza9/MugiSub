import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_TILE, GRID_SIZE, SOLVED_TILES, canMove, isSolved, moveTile, shuffleTiles, tilePosition } from '../src/components/public/animeArenaGrid.ts';

test('arena uses 4 by 4 tiles and crops each image piece to its solved position', () => {
  assert.equal(GRID_SIZE, 4);
  assert.equal(SOLVED_TILES.length, 16);
  assert.equal(EMPTY_TILE, 15);
  assert.equal(tilePosition(0), '0% 0%');
  assert.equal(tilePosition(5), '33.333333333333336% 33.333333333333336%');
  assert.equal(tilePosition(14), '66.66666666666667% 100%');
});

test('every shuffled board is a non-solved permutation reachable by legal moves', () => {
  for (let seed = 1; seed <= 50; seed += 1) {
    const board = shuffleTiles(seed);
    assert.equal(board.length, 16);
    assert.deepEqual([...board].sort((a, b) => a - b), SOLVED_TILES);
    assert.equal(isSolved(board), false);
    const numbered = board.filter((value) => value !== EMPTY_TILE);
    const inversions = numbered.reduce((count, value, index) => count + numbered.slice(index + 1).filter((other) => other < value).length, 0);
    const blankRowFromBottom = GRID_SIZE - Math.floor(board.indexOf(EMPTY_TILE) / GRID_SIZE);
    assert.equal((inversions + blankRowFromBottom) % 2, 1);
  }
});

test('only a neighbor of the empty cell can slide', () => {
  assert.equal(canMove(SOLVED_TILES, 14), true);
  assert.equal(canMove(SOLVED_TILES, 11), true);
  assert.equal(canMove(SOLVED_TILES, 12), false);
  assert.equal(moveTile(SOLVED_TILES, 12), null);
  const moved = moveTile(SOLVED_TILES, 14);
  assert.equal(moved?.[15], 14);
  assert.equal(moved?.[14], EMPTY_TILE);
  assert.equal(isSolved(moved ?? []), false);
});
