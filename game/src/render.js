// Canvas rendering for Tideglass Labyrinth: the maze board and the chart that fills in.

import { cellKey } from './maze.js';

export const THEMES = [
  { name: 'Shallow Reefs', floor: '#0e3d47', floorAlt: '#0b3540', wall: '#2ee6c8', wallDark: '#14665c', fog: 'rgba(3,16,22,0.78)' },
  { name: 'Kelp Vaults', floor: '#123c2e', floorAlt: '#0f3328', wall: '#7fe07a', wallDark: '#2c6e3e', fog: 'rgba(4,18,12,0.78)' },
  { name: 'Ember Shoals', floor: '#3d2430', floorAlt: '#35202a', wall: '#ffb35c', wallDark: '#8a4d1d', fog: 'rgba(20,8,12,0.78)' },
  { name: 'Violet Deep', floor: '#2a2450', floorAlt: '#241f45', wall: '#b79cff', wallDark: '#55479c', fog: 'rgba(10,8,26,0.78)' },
  { name: 'Sunken Crown', floor: '#3a3418', floorAlt: '#322c14', wall: '#ffd97a', wallDark: '#8a6d1f', fog: 'rgba(18,15,4,0.78)' },
];

export function boardGeometry(canvas, maze) {
  const pad = 26;
  const cell = Math.min((canvas.width - pad * 2) / maze.cols, (canvas.height - pad * 2) / maze.rows);
  const width = cell * maze.cols;
  const height = cell * maze.rows;
  return { cell, originX: (canvas.width - width) / 2, originY: (canvas.height - height) / 2 };
}

function cellCentre(geo, x, y) {
  return { px: geo.originX + (x + 0.5) * geo.cell, py: geo.originY + (y + 0.5) * geo.cell };
}

function drawShard(ctx, px, py, size, now) {
  const bob = Math.sin(now / 320 + px) * size * 0.08;
  ctx.save();
  ctx.translate(px, py + bob);
  ctx.rotate(Math.PI / 4);
  ctx.shadowColor = '#2ee6c8';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#54ffe0';
  ctx.fillRect(-size / 2, -size / 2, size, size);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#eafffb';
  ctx.fillRect(-size / 5, -size / 5, size / 2.5, size / 2.5);
  ctx.restore();
}

function drawEmber(ctx, px, py, size, now) {
  const flicker = 0.85 + Math.sin(now / 130 + px * 2 + py) * 0.15;
  ctx.save();
  ctx.shadowColor = '#ff6b35';
  ctx.shadowBlur = 15;
  ctx.fillStyle = '#ff6b35';
  ctx.beginPath();
  ctx.arc(px, py, size * 0.34 * flicker, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(px, py, size * 0.17 * flicker, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGate(ctx, px, py, size, awake, now) {
  const pulse = awake ? 1 + Math.sin(now / 260) * 0.09 : 1;
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(pulse, pulse);
  ctx.shadowColor = awake ? '#ffc857' : '#5b7a80';
  ctx.shadowBlur = awake ? 30 : 8;
  ctx.strokeStyle = awake ? '#ffc857' : '#7d9aa0';
  ctx.lineWidth = Math.max(3, size * 0.13);
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.38, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = awake ? 'rgba(255,200,87,0.35)' : 'rgba(125,154,160,0.16)';
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = awake ? '#fff3cf' : '#a9c3c8';
  ctx.font = 'bold ' + Math.round(size * 0.42) + 'px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(awake ? '☀' : '🔒', 0, 1);
  ctx.restore();
}

function drawPlayer(ctx, px, py, size, facing, now) {
  const bob = Math.sin(now / 150) * size * 0.04;
  ctx.save();
  ctx.translate(px, py + bob);
  ctx.shadowColor = 'rgba(255,255,255,0.9)';
  ctx.shadowBlur = 18;
  const body = ctx.createRadialGradient(-size * 0.12, -size * 0.16, size * 0.08, 0, 0, size * 0.42);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.55, '#bdf3ff');
  body.addColorStop(1, '#3aa7c9');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  // Lantern the keeper carries, swung toward the way they face.
  const lx = facing.dx * size * 0.42;
  const ly = facing.dy * size * 0.42 + size * 0.1;
  ctx.strokeStyle = '#8a6d1f';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, size * 0.08); ctx.lineTo(lx, ly); ctx.stroke();
  ctx.fillStyle = '#ffc857';
  ctx.shadowColor = '#ffc857';
  ctx.shadowBlur = 16;
  ctx.beginPath(); ctx.arc(lx, ly, size * 0.15, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#07303c';
  const ex = facing.dx * size * 0.12;
  const ey = facing.dy * size * 0.1;
  ctx.beginPath(); ctx.arc(ex - size * 0.11, ey - size * 0.05, size * 0.055, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(ex + size * 0.11, ey - size * 0.05, size * 0.055, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function drawBoard(ctx, canvas, game, now) {
  const { maze, theme, explored, shards, embers, gate, gateAwake, player, particles, pathHint } = game;
  const geo = boardGeometry(canvas, maze);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const backdrop = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, 80, canvas.width / 2, canvas.height / 2, 620);
  backdrop.addColorStop(0, '#10414e');
  backdrop.addColorStop(1, '#051a22');
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Floors: charted corridors glow, the uncharted deep stays dim but readable.
  for (const cell of maze.cells) {
    const seen = explored.has(cellKey(cell.x, cell.y));
    ctx.fillStyle = (cell.x + cell.y) % 2 === 0 ? theme.floor : theme.floorAlt;
    ctx.fillRect(geo.originX + cell.x * geo.cell, geo.originY + cell.y * geo.cell, geo.cell + 1, geo.cell + 1);
    if (!seen) {
      ctx.fillStyle = theme.fog;
      ctx.fillRect(geo.originX + cell.x * geo.cell, geo.originY + cell.y * geo.cell, geo.cell + 1, geo.cell + 1);
    }
  }

  // The clicked route, drawn as a dotted trail of sea-glass.
  if (pathHint && pathHint.length > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,233,176,0.85)';
    for (const step of pathHint) {
      const { px, py } = cellCentre(geo, step.x, step.y);
      ctx.beginPath(); ctx.arc(px, py, Math.max(2.4, geo.cell * 0.09), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  for (const ember of embers) {
    if (!explored.has(cellKey(ember.x, ember.y))) continue;
    const { px, py } = cellCentre(geo, ember.x, ember.y);
    drawEmber(ctx, px, py, geo.cell, now);
  }
  for (const shard of shards) {
    if (shard.taken || !explored.has(cellKey(shard.x, shard.y))) continue;
    const { px, py } = cellCentre(geo, shard.x, shard.y);
    drawShard(ctx, px, py, geo.cell * 0.52, now);
  }
  // The sun gate's beacon always shows: the way out is worth finding, and marked.
  const gatePos = cellCentre(geo, gate.x, gate.y);
  drawGate(ctx, gatePos.px, gatePos.py, geo.cell, gateAwake, now);
  ctx.save();
  ctx.fillStyle = gateAwake ? '#ffe9b0' : '#9fc4bd';
  ctx.font = 'bold 13px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(gateAwake ? 'SUN GATE OPEN' : 'SUN GATE', gatePos.px, gatePos.py - geo.cell * 0.62);
  ctx.restore();

  // Walls as glowing tideglass ridges.
  ctx.save();
  ctx.lineCap = 'round';
  for (const cell of maze.cells) {
    const x0 = geo.originX + cell.x * geo.cell;
    const y0 = geo.originY + cell.y * geo.cell;
    const x1 = x0 + geo.cell;
    const y1 = y0 + geo.cell;
    const seen = explored.has(cellKey(cell.x, cell.y));
    ctx.strokeStyle = seen ? theme.wall : theme.wallDark;
    ctx.lineWidth = Math.max(3, geo.cell * 0.16);
    ctx.shadowColor = seen ? theme.wall : 'transparent';
    ctx.shadowBlur = seen ? 7 : 0;
    ctx.beginPath();
    if (cell.walls.n) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
    if (cell.walls.w) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
    if (cell.x === maze.cols - 1 && cell.walls.e) { ctx.moveTo(x1, y0); ctx.lineTo(x1, y1); }
    if (cell.y === maze.rows - 1 && cell.walls.s) { ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); }
    ctx.stroke();
  }
  ctx.restore();

  // Lantern light around the keeper.
  const playerPos = cellCentre(geo, player.px, player.py);
  const light = ctx.createRadialGradient(playerPos.px, playerPos.py, geo.cell * 0.4, playerPos.px, playerPos.py, geo.cell * 3.4);
  light.addColorStop(0, 'rgba(255,220,150,0.20)');
  light.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawPlayer(ctx, playerPos.px, playerPos.py, geo.cell, player.facing, now);

  for (const particle of particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, particle.life);
    ctx.fillStyle = particle.colour;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  return geo;
}

export function drawMinimap(ctx, canvas, game, now) {
  const { maze, theme, explored, shards, embers, gate, gateAwake, player } = game;
  const pad = 10;
  const cell = Math.min((canvas.width - pad * 2) / maze.cols, (canvas.height - pad * 2) / maze.rows);
  const originX = (canvas.width - cell * maze.cols) / 2;
  const originY = (canvas.height - cell * maze.rows) / 2;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#04141b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Only charted corridors are inked; the rest of the parchment stays blank.
  for (const cellRef of maze.cells) {
    if (!explored.has(cellKey(cellRef.x, cellRef.y))) continue;
    ctx.fillStyle = theme.floor;
    ctx.fillRect(originX + cellRef.x * cell, originY + cellRef.y * cell, cell + 0.5, cell + 0.5);
  }
  ctx.save();
  ctx.strokeStyle = theme.wall;
  ctx.lineWidth = Math.max(1.4, cell * 0.22);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const cellRef of maze.cells) {
    if (!explored.has(cellKey(cellRef.x, cellRef.y))) continue;
    const x0 = originX + cellRef.x * cell;
    const y0 = originY + cellRef.y * cell;
    const x1 = x0 + cell;
    const y1 = y0 + cell;
    if (cellRef.walls.n) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
    if (cellRef.walls.w) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
    if (cellRef.x === maze.cols - 1 && cellRef.walls.e) { ctx.moveTo(x1, y0); ctx.lineTo(x1, y1); }
    if (cellRef.y === maze.rows - 1 && cellRef.walls.s) { ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); }
  }
  ctx.stroke();
  ctx.restore();

  const dot = (x, y, colour, radius) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(originX + (x + 0.5) * cell, originY + (y + 0.5) * cell, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const ember of embers) if (explored.has(cellKey(ember.x, ember.y))) dot(ember.x, ember.y, '#ff6b35', Math.max(2, cell * 0.2));
  for (const shard of shards) if (!shard.taken && explored.has(cellKey(shard.x, shard.y))) dot(shard.x, shard.y, '#54ffe0', Math.max(2.6, cell * 0.26));
  // The gate is marked on the chart from the first step, locked or awake.
  const gatePulse = gateAwake ? 1 + Math.sin(now / 240) * 0.25 : 1;
  ctx.save();
  ctx.shadowColor = '#ffc857';
  ctx.shadowBlur = gateAwake ? 14 : 5;
  dot(gate.x, gate.y, '#ffc857', Math.max(3.4, cell * 0.34) * gatePulse);
  ctx.restore();
  ctx.save();
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = 10;
  dot(player.px, player.py, '#ffffff', Math.max(3.2, cell * 0.32));
  ctx.restore();
  return { cell, originX, originY };
}
