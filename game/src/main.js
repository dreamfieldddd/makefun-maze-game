// Tideglass Labyrinth: gather tide shards, dodge ember penalties, chart the maze,
// and escape through the sun gate. Keyboard walks; clicking a corridor pathfinds there.

import { generateMaze, findPath, floodFrom, pickFarCells, makeRng, cellKey, DIRECTIONS } from './maze.js';
import { drawBoard, drawMinimap, boardGeometry, THEMES } from './render.js';
import { sounds, setMuted, isMuted } from './audio.js';

const board = document.getElementById('board');
const minimap = document.getElementById('minimap');
const boardCtx = board.getContext('2d');
const minimapCtx = minimap.getContext('2d');
const el = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

const game = {
  level: Math.max(1, Number(params.get('level')) || 1),
  seedBase: Number(params.get('seed')) || 20261212,
  maze: null,
  theme: THEMES[0],
  explored: new Set(),
  shards: [],
  embers: [],
  gate: { x: 0, y: 0 },
  gateAwake: false,
  player: { x: 0, y: 0, px: 0, py: 0, facing: { dx: 1, dy: 0 } },
  particles: [],
  pathHint: [],
  route: [],
  held: [],
  moving: null,
  state: 'menu', // menu | playing | paused | won
  startedAt: 0,
  elapsedBeforePause: 0,
  penaltySeconds: 0,
  steps: 0,
  score: 0,
  totalScore: 0,
  toastTimer: 0,
};

function levelShape(level) {
  return {
    cols: Math.min(13 + level * 2, 29),
    rows: Math.min(10 + level, 19),
    shardCount: Math.min(2 + level, 5),
    emberCount: Math.min(3 + level * 2, 14),
  };
}

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return minutes + ':' + rest.toFixed(1).padStart(4, '0');
}

function elapsedSeconds(now) {
  if (game.state === 'playing') return game.elapsedBeforePause + (now - game.startedAt) / 1000 + game.penaltySeconds;
  return game.elapsedBeforePause + game.penaltySeconds;
}

function showToast(text) {
  const toast = el('toast');
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(game.toastTimer);
  game.toastTimer = setTimeout(() => { toast.hidden = true; }, 2400);
}

function chartAround(x, y) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > 3) continue;
      const cell = game.maze.at(x + dx, y + dy);
      if (cell) game.explored.add(cellKey(cell.x, cell.y));
    }
  }
}

function burst(cellX, cellY, colour, count) {
  const geo = boardGeometry(board, game.maze);
  const cx = geo.originX + (cellX + 0.5) * geo.cell;
  const cy = geo.originY + (cellY + 0.5) * geo.cell;
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.6 + Math.random() * 2.4;
    game.particles.push({
      x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.7,
      life: 1, size: 2 + Math.random() * 3.4, colour,
    });
  }
}

function startLevel(level, keepScore) {
  const shape = levelShape(level);
  const seed = game.seedBase + level * 7919;
  const rng = makeRng(seed ^ 0x9e3779b9);
  game.level = level;
  game.theme = THEMES[(level - 1) % THEMES.length];
  game.maze = generateMaze(shape.cols, shape.rows, seed);
  const start = game.maze.at(0, shape.rows - 1);
  const { distance } = floodFrom(game.maze, start);
  // The gate sits far by path and far across the board, so the escape crosses the maze.
  let gate = start;
  let gateScore = -1;
  for (const cell of game.maze.cells) {
    const score = (distance.get(cellKey(cell.x, cell.y)) || 0)
      + (Math.abs(cell.x - start.x) + Math.abs(cell.y - start.y)) * 2.2;
    if (score > gateScore) { gateScore = score; gate = cell; }
  }
  game.gate = { x: gate.x, y: gate.y };
  const avoid = new Set([cellKey(start.x, start.y), cellKey(gate.x, gate.y)]);
  game.shards = pickFarCells(game.maze, start, shape.shardCount, rng, avoid)
    .map((c) => ({ x: c.x, y: c.y, taken: false }));
  for (const shard of game.shards) avoid.add(cellKey(shard.x, shard.y));
  game.embers = pickFarCells(game.maze, start, shape.emberCount, rng, avoid)
    .map((c) => ({ x: c.x, y: c.y, spent: false }));
  game.gateAwake = false;
  game.explored = new Set();
  game.player = { x: start.x, y: start.y, px: start.x, py: start.y, facing: { dx: 1, dy: 0 } };
  game.route = [];
  game.pathHint = [];
  game.moving = null;
  game.particles = [];
  game.steps = 0;
  game.penaltySeconds = 0;
  game.elapsedBeforePause = 0;
  if (!keepScore) game.totalScore = 0;
  game.score = game.totalScore;
  chartAround(start.x, start.y);
  el('hudLevel').textContent = String(level);
  el('levelName').textContent = game.theme.name;
  el('objectiveText').textContent =
    'Collect ' + shape.shardCount + ' tide shards to wake the sun gate, then reach it. ' +
    'Embers add 5 seconds. Every corridor you walk is inked onto the chart — ' +
    'finish fast, in few steps, with the chart as full as you dare.';
  updateHud(performance.now());
}

function beginRun() {
  el('overlay').hidden = true;
  game.state = 'playing';
  game.startedAt = performance.now();
  el('pauseButton').textContent = 'Pause';
  sounds.click();
}

function showOverlay(title, body, buttonText) {
  el('overlayTitle').textContent = title;
  el('overlayBody').textContent = body;
  el('overlayButton').textContent = buttonText;
  el('overlay').hidden = false;
}

function shardsHeld() { return game.shards.filter((s) => s.taken).length; }

function updateHud(now) {
  el('hudTime').textContent = formatTime(elapsedSeconds(now));
  el('hudSteps').textContent = String(game.steps);
  el('hudShards').textContent = '◆ ' + shardsHeld() + ' / ' + game.shards.length;
  const charted = Math.round((game.explored.size / game.maze.cells.length) * 100);
  el('hudCharted').textContent = charted + '% charted';
  const live = Math.max(0, game.totalScore + shardsHeld() * 150 + charted * 2 - Math.floor(elapsedSeconds(now)) * 2 - game.steps);
  el('hudScore').textContent = String(game.state === 'won' ? game.score : live);
}

function arriveAt(cell) {
  game.steps++;
  chartAround(cell.x, cell.y);
  const shard = game.shards.find((s) => !s.taken && s.x === cell.x && s.y === cell.y);
  if (shard) {
    shard.taken = true;
    sounds.shard();
    burst(cell.x, cell.y, '#54ffe0', 26);
    if (shardsHeld() === game.shards.length) {
      game.gateAwake = true;
      sounds.gateWakes();
      showToast('☀ The sun gate wakes — run for the gold ring!');
    } else {
      showToast('◆ Tide shard ' + shardsHeld() + ' of ' + game.shards.length);
    }
  }
  const ember = game.embers.find((e) => !e.spent && e.x === cell.x && e.y === cell.y);
  if (ember) {
    ember.spent = true;
    game.penaltySeconds += 5;
    sounds.ember();
    burst(cell.x, cell.y, '#ff8c42', 20);
    showToast('🔥 Ember! +5 seconds');
  }
  if (cell.x === game.gate.x && cell.y === game.gate.y) {
    if (game.gateAwake) winLevel();
    else showToast('🔒 The gate sleeps — it needs every tide shard');
  }
}

function winLevel() {
  const finalSeconds = elapsedSeconds(performance.now());
  game.state = 'won';
  game.elapsedBeforePause = finalSeconds - game.penaltySeconds;
  const charted = Math.round((game.explored.size / game.maze.cells.length) * 100);
  const timeBonus = Math.max(0, 900 - Math.floor(elapsedSeconds(performance.now())) * 6);
  const levelScore = 500 + shardsHeld() * 150 + charted * 4 + timeBonus - game.steps * 2;
  game.score = game.totalScore + Math.max(100, levelScore);
  game.totalScore = game.score;
  sounds.win();
  burst(game.gate.x, game.gate.y, '#ffc857', 70);
  burst(game.gate.x, game.gate.y, '#54ffe0', 40);
  showOverlay(
    '☀ Level ' + game.level + ' escaped!',
    'Time ' + formatTime(elapsedSeconds(performance.now())) + ' · ' + game.steps + ' steps · ' +
    charted + '% of the maze charted\nLevel score ' + Math.max(100, levelScore) +
    ' · total ' + game.score + '\nThe next reef is larger, with more shards and more embers.',
    'Dive to level ' + (game.level + 1),
  );
  updateHud(performance.now());
}

function tryStep(direction) {
  const cell = game.maze.at(game.player.x, game.player.y);
  if (cell.walls[direction.wall]) {
    sounds.bump();
    return false;
  }
  const next = game.maze.at(game.player.x + direction.dx, game.player.y + direction.dy);
  if (!next) return false;
  game.player.facing = { dx: direction.dx, dy: direction.dy };
  game.moving = {
    fromX: game.player.x, fromY: game.player.y,
    toX: next.x, toY: next.y, progress: 0,
  };
  return true;
}

function directionToward(target) {
  return DIRECTIONS.find((d) => game.player.x + d.dx === target.x && game.player.y + d.dy === target.y);
}

function tick(now, dt) {
  if (game.state === 'playing') {
    if (!game.moving) {
      let stepped = false;
      if (game.route.length > 0) {
        const direction = directionToward(game.route[0]);
        if (direction && tryStep(direction)) { game.route.shift(); stepped = true; }
        else game.route = [];
        game.pathHint = game.route.slice();
      }
      if (!stepped && game.held.length > 0) {
        tryStep(game.held[game.held.length - 1]);
      }
    }
    if (game.moving) {
      const hurry = game.held.length > 0 && game.shiftDown ? 1.9 : 1;
      game.moving.progress += dt * 0.011 * hurry;
      const t = Math.min(1, game.moving.progress);
      const ease = t * t * (3 - 2 * t);
      game.player.px = game.moving.fromX + (game.moving.toX - game.moving.fromX) * ease;
      game.player.py = game.moving.fromY + (game.moving.toY - game.moving.fromY) * ease;
      if (t >= 1) {
        game.player.x = game.moving.toX;
        game.player.y = game.moving.toY;
        game.player.px = game.player.x;
        game.player.py = game.player.y;
        game.moving = null;
        sounds.step();
        arriveAt(game.maze.at(game.player.x, game.player.y));
      }
    }
    updateHud(now);
  }
  for (const particle of game.particles) {
    particle.x += particle.vx;
    particle.y += particle.vy;
    particle.vy += 0.03;
    particle.life -= dt * 0.0016;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  drawBoard(boardCtx, board, game, now);
  drawMinimap(minimapCtx, minimap, game, now);
}

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(50, now - lastFrame);
  lastFrame = now;
  tick(now, dt);
  requestAnimationFrame(frame);
}

const KEY_DIRECTIONS = {
  arrowup: DIRECTIONS[0], w: DIRECTIONS[0],
  arrowright: DIRECTIONS[1], d: DIRECTIONS[1],
  arrowdown: DIRECTIONS[2], s: DIRECTIONS[2],
  arrowleft: DIRECTIONS[3], a: DIRECTIONS[3],
};

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'shift') game.shiftDown = true;
  if (KEY_DIRECTIONS[key]) {
    event.preventDefault();
    if (game.state === 'menu' || game.state === 'won') return;
    game.route = [];
    game.pathHint = [];
    if (!game.held.includes(KEY_DIRECTIONS[key])) game.held.push(KEY_DIRECTIONS[key]);
  } else if (key === 'p' || key === 'escape') {
    togglePause();
  } else if (key === 'r') {
    restartLevel();
  } else if (key === 'm') {
    toggleSound();
  } else if ((key === 'enter' || key === ' ') && game.state !== 'playing') {
    overlayAction();
  }
});
window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'shift') game.shiftDown = false;
  if (KEY_DIRECTIONS[key]) game.held = game.held.filter((d) => d !== KEY_DIRECTIONS[key]);
});

function clickToCell(event, canvas, geo) {
  const rect = canvas.getBoundingClientRect();
  const px = (event.clientX - rect.left) * (canvas.width / rect.width);
  const py = (event.clientY - rect.top) * (canvas.height / rect.height);
  const x = Math.floor((px - geo.originX) / geo.cell);
  const y = Math.floor((py - geo.originY) / geo.cell);
  return game.maze.at(x, y);
}

function pathTo(cell) {
  if (!cell || game.state !== 'playing') return;
  const path = findPath(game.maze, game.maze.at(game.player.x, game.player.y), cell);
  if (path && path.length > 0) {
    game.route = path;
    game.pathHint = path.slice();
    sounds.click();
  }
}

board.addEventListener('click', (event) => pathTo(clickToCell(event, board, boardGeometry(board, game.maze))));
minimap.addEventListener('click', (event) => {
  const pad = 10;
  const cell = Math.min((minimap.width - pad * 2) / game.maze.cols, (minimap.height - pad * 2) / game.maze.rows);
  const geo = {
    cell,
    originX: (minimap.width - cell * game.maze.cols) / 2,
    originY: (minimap.height - cell * game.maze.rows) / 2,
  };
  pathTo(clickToCell(event, minimap, geo));
});

function togglePause() {
  if (game.state === 'playing') {
    game.elapsedBeforePause += (performance.now() - game.startedAt) / 1000;
    game.state = 'paused';
    el('pauseButton').textContent = 'Resume';
    showOverlay('Paused', 'The tide holds its breath.\nTime so far: ' + formatTime(elapsedSeconds(performance.now())), 'Resume');
  } else if (game.state === 'paused') {
    beginRun();
  }
}

function restartLevel() {
  const level = game.level;
  const score = game.state === 'won' ? game.totalScore : game.score;
  startLevel(level, true);
  game.totalScore = game.state === 'won' ? score : game.totalScore;
  game.score = game.totalScore;
  beginRun();
  showToast('Level ' + level + ' — a fresh chart');
}

function toggleSound() {
  setMuted(!isMuted());
  el('soundButton').textContent = isMuted() ? 'Sound: off' : 'Sound: on';
}

function overlayAction() {
  if (game.state === 'won') {
    startLevel(game.level + 1, true);
    beginRun();
  } else if (game.state === 'paused') {
    beginRun();
  } else {
    beginRun();
  }
}

el('overlayButton').addEventListener('click', overlayAction);
el('pauseButton').addEventListener('click', togglePause);
el('restartButton').addEventListener('click', restartLevel);
el('soundButton').addEventListener('click', toggleSound);

startLevel(game.level, false);
if (params.get('play') === '1') {
  beginRun();
} else {
  showOverlay(
    'Tideglass Labyrinth',
    'You are the lantern keeper of a drowned maze.\nGather every ◆ tide shard to wake the ☀ sun gate, ' +
    'chart the corridors on your map as you walk, and mind the 🔥 embers — each one adds 5 seconds to your run.',
    'Begin level ' + game.level,
  );
}
requestAnimationFrame(frame);

// A small handle for play-testing: read the state, or send the keeper somewhere.
window.Tideglass = {
  state: () => ({
    level: game.level, state: game.state, steps: game.steps,
    player: { x: game.player.x, y: game.player.y },
    gate: game.gate, gateAwake: game.gateAwake,
    shards: game.shards.map((s) => ({ ...s })),
    charted: game.explored.size, cells: game.maze.cells.length,
    time: elapsedSeconds(performance.now()),
  }),
  goTo: (x, y) => pathTo(game.maze.at(x, y)),
  begin: () => beginRun(),
};
