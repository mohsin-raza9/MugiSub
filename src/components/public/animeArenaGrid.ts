export const GRID_SIZE = 4;
export const EMPTY_TILE = GRID_SIZE * GRID_SIZE - 1;
export const SOLVED_TILES = Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, index) => index);

export function isSolved(tiles: readonly number[]) {
  return tiles.length === SOLVED_TILES.length && tiles.every((tile, index) => tile === index);
}

export function canMove(tiles: readonly number[], index: number) {
  const empty = tiles.indexOf(EMPTY_TILE);
  if (empty < 0 || index < 0 || index >= tiles.length || index === empty) return false;
  return Math.abs(Math.floor(index / GRID_SIZE) - Math.floor(empty / GRID_SIZE))
    + Math.abs(index % GRID_SIZE - empty % GRID_SIZE) === 1;
}

export function moveTile(tiles: readonly number[], index: number) {
  if (!canMove(tiles, index)) return null;
  const next = [...tiles];
  const empty = next.indexOf(EMPTY_TILE);
  [next[index], next[empty]] = [next[empty], next[index]];
  return next;
}

export function shuffleTiles(seed: number) {
  let tiles = [...SOLVED_TILES];
  let previousEmpty = -1;
  for (let step = 0; step < 110; step += 1) {
    const empty = tiles.indexOf(EMPTY_TILE);
    const candidates = tiles.map((_, index) => index)
      .filter((index) => index !== previousEmpty && canMove(tiles, index));
    const next = candidates[(seed * 13 + step * 7 + step * step) % candidates.length];
    tiles = moveTile(tiles, next)!;
    previousEmpty = empty;
  }
  return isSolved(tiles) ? moveTile(tiles, tiles.findIndex((_, index) => canMove(tiles, index)))! : tiles;
}

export function tilePosition(tile: number) {
  const step = 100 / (GRID_SIZE - 1);
  return `${(tile % GRID_SIZE) * step}% ${Math.floor(tile / GRID_SIZE) * step}%`;
}
