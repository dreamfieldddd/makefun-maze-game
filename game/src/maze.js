// Seeded maze generation, distances and pathfinding for Tideglass Labyrinth.
// A maze is a grid of cells; each cell records which of its four walls stand.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state ^= state << 13; state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

export const DIRECTIONS = [
  { name: 'north', dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { name: 'east', dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { name: 'south', dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { name: 'west', dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

export function cellKey(x, y) { return x + ',' + y; }

export function generateMaze(cols, rows, seed) {
  const rng = makeRng(seed);
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
    }
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? null : cells[y * cols + x];

  // Randomized Prim: grow the maze from a frontier, so routes branch often and
  // stay brisk instead of snaking the whole board before the first junction.
  const start = at(0, rows - 1);
  start.visited = true;
  const frontier = [];
  const addFrontier = (cell) => {
    for (const d of DIRECTIONS) {
      const next = at(cell.x + d.dx, cell.y + d.dy);
      if (next && !next.visited) frontier.push({ from: cell, d, next });
    }
  };
  addFrontier(start);
  while (frontier.length > 0) {
    const index = Math.floor(rng() * frontier.length);
    const { from, d, next } = frontier.splice(index, 1)[0];
    if (next.visited) continue;
    from.walls[d.wall] = false;
    next.walls[d.opposite] = false;
    next.visited = true;
    addFrontier(next);
  }

  // Braid a few loops into it: dead ends stay, but a wrong turn can be escaped.
  const braids = Math.floor(cols * rows * 0.13);
  for (let i = 0; i < braids; i++) {
    const cell = cells[Math.floor(rng() * cells.length)];
    const d = DIRECTIONS[Math.floor(rng() * DIRECTIONS.length)];
    const next = at(cell.x + d.dx, cell.y + d.dy);
    if (next && cell.walls[d.wall]) {
      cell.walls[d.wall] = false;
      next.walls[d.opposite] = false;
    }
  }
  for (const cell of cells) delete cell.visited;
  return { cols, rows, cells, at };
}

export function openNeighbours(maze, cell) {
  const result = [];
  for (const d of DIRECTIONS) {
    if (cell.walls[d.wall]) continue;
    const next = maze.at(cell.x + d.dx, cell.y + d.dy);
    if (next) result.push({ cell: next, direction: d });
  }
  return result;
}

// Breadth-first distances from one cell, plus the parent map for pathfinding.
export function floodFrom(maze, start) {
  const distance = new Map([[cellKey(start.x, start.y), 0]]);
  const parent = new Map();
  const queue = [start];
  while (queue.length > 0) {
    const cell = queue.shift();
    const dist = distance.get(cellKey(cell.x, cell.y));
    for (const { cell: next } of openNeighbours(maze, cell)) {
      const key = cellKey(next.x, next.y);
      if (distance.has(key)) continue;
      distance.set(key, dist + 1);
      parent.set(key, cell);
      queue.push(next);
    }
  }
  return { distance, parent };
}

export function findPath(maze, start, goal) {
  if (start.x === goal.x && start.y === goal.y) return [];
  const { parent } = floodFrom(maze, start);
  if (!parent.has(cellKey(goal.x, goal.y))) return null;
  const path = [];
  let cursor = goal;
  while (!(cursor.x === start.x && cursor.y === start.y)) {
    path.unshift({ x: cursor.x, y: cursor.y });
    cursor = parent.get(cellKey(cursor.x, cursor.y));
  }
  return path;
}

// Pick spread-out far cells for shards and embers: far from the start, far from each other.
export function pickFarCells(maze, start, count, rng, avoid) {
  const { distance } = floodFrom(maze, start);
  const ranked = maze.cells
    .filter((c) => !avoid.has(cellKey(c.x, c.y)))
    .sort((a, b) => (distance.get(cellKey(b.x, b.y)) || 0) - (distance.get(cellKey(a.x, a.y)) || 0));
  const picked = [];
  const pool = ranked.slice(0, Math.max(count * 14, 30));
  while (picked.length < count && pool.length > 0) {
    let best = null;
    let bestScore = -1;
    for (const candidate of pool) {
      const spread = picked.length === 0
        ? (distance.get(cellKey(candidate.x, candidate.y)) || 0)
        : Math.min(...picked.map((p) => Math.abs(p.x - candidate.x) + Math.abs(p.y - candidate.y)));
      const score = spread + rng() * 3;
      if (score > bestScore) { bestScore = score; best = candidate; }
    }
    picked.push(best);
    pool.splice(pool.indexOf(best), 1);
  }
  return picked;
}
