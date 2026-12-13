// Banner of Cinders — all Canvas 2D drawing: terrain, unit sprites,
// highlights, turn-order rail, forecast panel, log, and overlay screens.
// Reads the game state object built by main.js; never mutates rules state.
import { CLASSES, GRADE_LINES, GRID_H, GRID_W, MISSIONS, TERRAIN } from './data.js';
import { key, terrainAt, unitById } from './engine.js';
import { tileHash } from './random.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const BX = 28;          // board origin
export const BY = 112;
export const TILE = 62;
export const PANEL_X = 788;    // right panel
export const PANEL_W = 464;

export const tileCenter = (x, y) => ({ cx: BX + x * TILE + TILE / 2, cy: BY + y * TILE + TILE / 2 });
export function tileFromPixel(px, py) {
  const x = Math.floor((px - BX) / TILE);
  const y = Math.floor((py - BY) / TILE);
  return x >= 0 && y >= 0 && x < GRID_W && y < GRID_H ? { x, y } : null;
}

const INK = '#f2e8d5';
const DIM = '#b8a888';
const PANEL = '#241c33';
const PANEL_EDGE = '#55456e';
const EMBER = '#ff9a3c';
const GOLD = '#d9b45b';
const BLUE = '#4da3ff';
const RED = '#ff5a4e';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(ctx, x, y, w, h, fill = PANEL) {
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
function text(ctx, str, x, y, size = 15, color = INK, align = 'left', weight = '600', font = 'system-ui, sans-serif') {
  ctx.font = weight + ' ' + size + 'px ' + font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function bar(ctx, x, y, w, h, frac, color, bg = '#171221') {
  rr(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  if (frac > 0) {
    rr(ctx, x, y, Math.max(h, w * Math.min(1, frac)), h, h / 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
}

// ---- layout shared with input handling ---------------------------------
export function actionButtons(G) {
  const unit = G.current;
  const ability = unit ? CLASSES[unit.kind].ability : null;
  const canAct = G.screen === 'battle' && unit && unit.side === 'player' && !G.busy && !unit.acted;
  const defs = [
    { id: 'attack', label: 'Attack', sub: 'A / click foe', enabled: canAct, active: G.mode === 'attack' },
    {
      id: 'ability', label: ability ? ability.name : 'Ability',
      sub: ability ? (unit.cd > 0 ? 'ready in ' + unit.cd + ' rd' : 'Q — ' + ability.blurb) : '',
      enabled: canAct && unit.cd === 0, active: G.mode === 'ability',
    },
    { id: 'defend', label: 'Defend', sub: 'D — +3 defence', enabled: canAct, active: false },
    { id: 'wait', label: 'Wait', sub: 'Space — end turn', enabled: canAct, active: false },
  ];
  return defs.map((d, i) => ({
    ...d,
    x: PANEL_X + 12 + (i % 2) * 224, y: 300 + Math.floor(i / 2) * 52, w: 216, h: 46,
  }));
}
export function titleCards() {
  return MISSIONS.map((m, i) => ({ x: 292 + i * 240, y: 300, w: 224, h: 150, mission: i }));
}
export function continueButton() { return { x: 520, y: 556, w: 240, h: 52 }; }

// ---- terrain -------------------------------------------------------------
function drawTerrainTile(ctx, G, x, y) {
  const ch = G.battle.mission.map[y][x];
  const px = BX + x * TILE, py = BY + y * TILE;
  const even = (x + y) % 2 === 0;
  const base = {
    '.': even ? '#5f7d46' : '#57733f', '=': '#b39b6d', F: even ? '#46663c' : '#406036',
    H: '#8a7a52', '~': '#2e5f7a', R: '#6f6a5e', '#': '#4c453f', B: '#77603c',
  }[ch] || '#5f7d46';
  ctx.fillStyle = base;
  ctx.fillRect(px, py, TILE, TILE);
  const h1 = tileHash(x, y, 1), h2 = tileHash(x, y, 2), h3 = tileHash(x, y, 3);
  if (ch === '.' || ch === 'F') {
    ctx.strokeStyle = 'rgba(30,50,25,0.35)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const gx = px + 8 + tileHash(x, y, 10 + i) * 46;
      const gy = py + 14 + tileHash(x, y, 20 + i) * 40;
      ctx.beginPath();
      ctx.moveTo(gx, gy); ctx.lineTo(gx - 2, gy - 6);
      ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 5, gy - 7);
      ctx.stroke();
    }
  }
  if (ch === '=') {
    ctx.fillStyle = 'rgba(90,70,45,0.5)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(px + 10 + tileHash(x, y, 30 + i) * 42, py + 10 + tileHash(x, y, 40 + i) * 42, 4, 2.6, 0, 0, 7);
      ctx.fill();
    }
  }
  if (ch === '~') {
    ctx.strokeStyle = 'rgba(150,210,235,0.75)';
    ctx.lineWidth = 2;
    const phase = (G.time / 700 + h1) % 1;
    for (let i = 0; i < 2; i++) {
      const wy = py + 18 + i * 24 + Math.sin(G.time / 600 + x + i * 2) * 2;
      ctx.beginPath();
      ctx.moveTo(px + 8 + phase * 10, wy);
      ctx.quadraticCurveTo(px + 24, wy - 5, px + 38, wy);
      ctx.quadraticCurveTo(px + 48, wy + 4, px + 56, wy - 1);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(20,50,70,0.35)';
    ctx.fillRect(px, py + TILE - 6, TILE, 6);
  }
  if (ch === 'H') {
    ctx.fillStyle = '#9c8a5e';
    ctx.beginPath();
    ctx.ellipse(px + 31, py + 40, 26, 15, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#ab9868';
    ctx.beginPath();
    ctx.ellipse(px + 31, py + 34, 17, 10, 0, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,58,35,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + 20, py + 22); ctx.lineTo(px + 31, py + 14); ctx.lineTo(px + 42, py + 22);
    ctx.stroke();
  }
  if (ch === 'F') {
    const trees = [[18, 34, 1], [40, 26, 0.85], [30, 46, 0.7]];
    for (const [tx, ty, s] of trees) {
      const sway = Math.sin(G.time / 1400 + x * 2 + y + tx) * 1.2;
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(px + tx + 3, py + ty + 12 * s, 11 * s, 4 * s, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#5a4030';
      ctx.fillRect(px + tx - 2, py + ty + 4 * s, 4, 9 * s);
      for (let layer = 0; layer < 3; layer++) {
        const w = (15 - layer * 3.5) * s, top = py + ty - 22 * s + layer * 9 * s;
        ctx.fillStyle = ['#2c4a2e', '#35603a', '#40734a'][layer];
        ctx.beginPath();
        ctx.moveTo(px + tx + sway, top);
        ctx.lineTo(px + tx - w, top + 16 * s);
        ctx.lineTo(px + tx + w, top + 16 * s);
        ctx.closePath(); ctx.fill();
      }
    }
  }
  if (ch === 'R') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(px + 6, py + 46, 50, 8);
    const cols = [[12, 30], [30, 42], [46, 24]];
    for (const [cxOff, chgt] of cols) {
      ctx.fillStyle = '#98917f';
      ctx.fillRect(px + cxOff - 4, py + 52 - chgt, 8, chgt);
      ctx.fillStyle = '#b3ab97';
      ctx.fillRect(px + cxOff - 6, py + 52 - chgt, 12, 5);
      ctx.strokeStyle = 'rgba(60,55,45,0.7)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + cxOff - 4, py + 52 - chgt, 8, chgt);
    }
    ctx.fillStyle = '#7e7768';
    ctx.save();
    ctx.translate(px + 24 + h1 * 16, py + 52);
    ctx.rotate(0.5 + h2);
    ctx.fillRect(-9, -3, 18, 6);
    ctx.restore();
  }
  if (ch === '#') {
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 2; col++) {
        const bx = px + 4 + col * 28 + (row % 2) * 6, by = py + 8 + row * 17;
        ctx.fillStyle = ['#6b6259', '#5d554d', '#756b60'][(row + col) % 3];
        rr(ctx, bx, by, 26, 15, 3); ctx.fill();
        ctx.strokeStyle = 'rgba(30,26,22,0.8)'; ctx.lineWidth = 1.2; ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(255,154,60,0.5)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px + 14 + h3 * 20, py + 8);
    ctx.lineTo(px + 20 + h3 * 16, py + 28);
    ctx.lineTo(px + 12 + h3 * 22, py + 52);
    ctx.stroke();
  }
  if (ch === 'B') {
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(px + 31, py + 31, 24, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(217,180,91,0.45)';
    ctx.beginPath(); ctx.arc(px + 31, py + 31, 17, 0, 7); ctx.stroke();
    if (x === 5 && y === 4) { // the planted banner itself
      ctx.strokeStyle = '#3a2c1c'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(px + 31, py + 56); ctx.lineTo(px + 31, py + 2); ctx.stroke();
      const wave = Math.sin(G.time / 300) * 3;
      ctx.fillStyle = '#b33a2e';
      ctx.beginPath();
      ctx.moveTo(px + 31, py + 3);
      ctx.quadraticCurveTo(px + 46, py + 6 + wave, px + 56, py + 12 + wave);
      ctx.quadraticCurveTo(px + 44, py + 18 + wave, px + 31, py + 22);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = GOLD;
      ctx.beginPath(); ctx.arc(px + 40, py + 12 + wave * 0.5, 4, 0, 7); ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(20,26,18,0.4)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

// ---- unit sprites ----------------------------------------------------------
function drawBust(ctx, kind, cx, cy, s) {
  const c = CLASSES[kind];
  ctx.fillStyle = c.color;
  ctx.beginPath();
  ctx.moveTo(cx - 13 * s, cy + 14 * s);
  ctx.quadraticCurveTo(cx - 11 * s, cy - 2 * s, cx, cy - 3 * s);
  ctx.quadraticCurveTo(cx + 11 * s, cy - 2 * s, cx + 13 * s, cy + 14 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8b98d';
  ctx.beginPath(); ctx.arc(cx, cy - 9 * s, 7.5 * s, 0, 7); ctx.fill();
  drawHeadgear(ctx, kind, cx, cy - 9 * s, s);
}

function drawHeadgear(ctx, kind, cx, cy, s) {
  const c = CLASSES[kind];
  ctx.fillStyle = c.trim;
  if (kind === 'knight') {
    ctx.fillStyle = '#b9c4d4';
    ctx.beginPath(); ctx.arc(cx, cy - 1 * s, 8.4 * s, Math.PI, 0); ctx.fill();
    ctx.fillRect(cx - 8.4 * s, cy - 2 * s, 16.8 * s, 3 * s);
    ctx.fillStyle = '#b33a2e';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 13 * s);
    ctx.quadraticCurveTo(cx + 9 * s, cy - 10 * s, cx + 8 * s, cy - 3 * s);
    ctx.quadraticCurveTo(cx + 3 * s, cy - 7 * s, cx, cy - 8 * s);
    ctx.closePath(); ctx.fill();
  } else if (kind === 'archer' || kind === 'cultarcher') {
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 13 * s);
    ctx.quadraticCurveTo(cx + 10 * s, cy - 6 * s, cx + 8 * s, cy + 5 * s);
    ctx.lineTo(cx - 8 * s, cy + 5 * s);
    ctx.quadraticCurveTo(cx - 10 * s, cy - 6 * s, cx, cy - 13 * s);
    ctx.fill();
    ctx.fillStyle = '#e8b98d';
    ctx.beginPath(); ctx.arc(cx, cy + 1 * s, 6 * s, 0, 7); ctx.fill();
  } else if (kind === 'mage' || kind === 'hexer' || kind === 'captain') {
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.moveTo(cx - 11 * s, cy - 4 * s);
    ctx.lineTo(cx + 11 * s, cy - 4 * s);
    ctx.lineTo(cx + 3 * s, cy - 20 * s);
    ctx.quadraticCurveTo(cx - 2 * s, cy - 14 * s, cx - 6 * s, cy - 12 * s);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.trim;
    ctx.beginPath(); ctx.arc(cx + 3 * s, cy - 20 * s, 2.4 * s, 0, 7); ctx.fill();
  } else if (kind === 'cleric' || kind === 'acolyte') {
    ctx.strokeStyle = c.trim; ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.ellipse(cx, cy - 13 * s, 7 * s, 2.6 * s, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = '#e8dcc0';
    ctx.beginPath(); ctx.arc(cx, cy - 4 * s, 8.6 * s, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  } else if (kind === 'rogue' || kind === 'skirmisher') {
    ctx.fillStyle = c.trim;
    ctx.fillRect(cx - 8 * s, cy - 9 * s, 16 * s, 4.4 * s);
    ctx.beginPath();
    ctx.moveTo(cx + 8 * s, cy - 7 * s);
    ctx.lineTo(cx + 14 * s, cy - 2 * s);
    ctx.lineTo(cx + 8 * s, cy - 3 * s);
    ctx.closePath(); ctx.fill();
  } else if (kind === 'brute') {
    ctx.fillStyle = '#d8cfc0';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + dir * 6 * s, cy - 6 * s);
      ctx.quadraticCurveTo(cx + dir * 14 * s, cy - 12 * s, cx + dir * 13 * s, cy - 18 * s);
      ctx.quadraticCurveTo(cx + dir * 8 * s, cy - 12 * s, cx + dir * 4 * s, cy - 10 * s);
      ctx.closePath(); ctx.fill();
    }
  } else if (kind === 'warden') {
    ctx.fillStyle = '#2a2126';
    ctx.beginPath(); ctx.arc(cx, cy - 2 * s, 9 * s, Math.PI, 0); ctx.fill();
    ctx.fillStyle = EMBER;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 4.4 * s - 2 * s, cy - 9 * s);
      ctx.lineTo(cx + i * 4.4 * s, cy - (16 + (2 - Math.abs(i)) * 3) * s);
      ctx.lineTo(cx + i * 4.4 * s + 2 * s, cy - 9 * s);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#ffcf8a';
    ctx.fillRect(cx - 5 * s, cy - 1 * s, 3 * s, 2 * s);
    ctx.fillRect(cx + 2 * s, cy - 1 * s, 3 * s, 2 * s);
  }
}

function drawWeapon(ctx, kind, cx, cy, s, facing) {
  const c = CLASSES[kind];
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(facing, 1);
  ctx.lineCap = 'round';
  if (kind === 'knight') {
    ctx.strokeStyle = '#dfe6f2'; ctx.lineWidth = 3.4 * s;
    ctx.beginPath(); ctx.moveTo(13 * s, 2 * s); ctx.lineTo(24 * s, -14 * s); ctx.stroke();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.6 * s;
    ctx.beginPath(); ctx.moveTo(9 * s, -2 * s); ctx.lineTo(16 * s, 5 * s); ctx.stroke();
    ctx.fillStyle = '#3f6fb5';
    ctx.beginPath();
    ctx.moveTo(-16 * s, -6 * s); ctx.lineTo(-6 * s, -6 * s); ctx.lineTo(-6 * s, 6 * s);
    ctx.quadraticCurveTo(-11 * s, 14 * s, -16 * s, 6 * s);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 1.8 * s; ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(-11 * s, 1 * s, 2.6 * s, 0, 7); ctx.fill();
  } else if (kind === 'archer' || kind === 'cultarcher') {
    ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 2.8 * s;
    ctx.beginPath(); ctx.arc(12 * s, -2 * s, 15 * s, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,230,210,0.9)'; ctx.lineWidth = 1.2 * s;
    const ex = 12 * s + Math.cos(1.25) * 15 * s, ey = Math.sin(1.25) * 15 * s;
    ctx.beginPath(); ctx.moveTo(ex, -2 * s - ey); ctx.lineTo(6 * s, -2 * s); ctx.lineTo(ex, -2 * s + ey); ctx.stroke();
    ctx.strokeStyle = '#d8cfc0'; ctx.lineWidth = 1.8 * s;
    ctx.beginPath(); ctx.moveTo(4 * s, -2 * s); ctx.lineTo(26 * s, -2 * s); ctx.stroke();
  } else if (kind === 'mage' || kind === 'hexer' || kind === 'captain') {
    ctx.strokeStyle = '#5a4030'; ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.moveTo(13 * s, 12 * s); ctx.lineTo(17 * s, -16 * s); ctx.stroke();
    const glow = ctx.createRadialGradient(17 * s, -19 * s, 1, 17 * s, -19 * s, 10 * s);
    glow.addColorStop(0, c.trim);
    glow.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(17 * s, -19 * s, 10 * s, 0, 7); ctx.fill();
    ctx.fillStyle = c.trim;
    ctx.beginPath(); ctx.arc(17 * s, -19 * s, 4 * s, 0, 7); ctx.fill();
  } else if (kind === 'cleric' || kind === 'acolyte') {
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.moveTo(12 * s, 8 * s); ctx.lineTo(19 * s, -10 * s); ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(20 * s, -13 * s, 5 * s, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath(); ctx.arc(20 * s, -13 * s, 2.4 * s, 0, 7); ctx.fill();
  } else if (kind === 'rogue' || kind === 'skirmisher') {
    ctx.strokeStyle = '#dfe6f2'; ctx.lineWidth = 2.6 * s;
    ctx.beginPath(); ctx.moveTo(11 * s, 4 * s); ctx.lineTo(21 * s, -6 * s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-11 * s, 6 * s); ctx.lineTo(-19 * s, -3 * s); ctx.stroke();
  } else if (kind === 'brute') {
    ctx.strokeStyle = '#5a4030'; ctx.lineWidth = 4 * s;
    ctx.beginPath(); ctx.moveTo(12 * s, 10 * s); ctx.lineTo(20 * s, -12 * s); ctx.stroke();
    ctx.fillStyle = '#6b6259';
    rr(ctx, 13 * s, -22 * s, 15 * s, 12 * s, 3 * s); ctx.fill();
    ctx.strokeStyle = '#3a342e'; ctx.lineWidth = 1.6 * s; ctx.stroke();
  } else if (kind === 'warden') {
    ctx.strokeStyle = '#3a2c1c'; ctx.lineWidth = 4 * s;
    ctx.beginPath(); ctx.moveTo(14 * s, 14 * s); ctx.lineTo(20 * s, -18 * s); ctx.stroke();
    ctx.fillStyle = '#8d99ad';
    ctx.beginPath();
    ctx.moveTo(20 * s, -20 * s);
    ctx.quadraticCurveTo(34 * s, -14 * s, 32 * s, -2 * s);
    ctx.quadraticCurveTo(26 * s, -8 * s, 20 * s, -6 * s);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b33a2e';
    ctx.beginPath();
    ctx.moveTo(20 * s, -18 * s); ctx.lineTo(8 * s, -14 * s); ctx.lineTo(20 * s, -9 * s);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawUnit(ctx, G, unit) {
  const fx = G.unitFx.get(unit.id) || {};
  const { cx, cy } = tileCenter(unit.x, unit.y);
  const bob = unit.alive ? Math.sin(G.time / 480 + unit.id * 1.7) * 1.6 : 0;
  const x = cx + (fx.dx || 0), y = cy + (fx.dy || 0) + bob;
  const big = unit.kind === 'warden' ? 1.32 : unit.kind === 'brute' ? 1.14 : 1;
  const s = big;
  ctx.save();
  if (fx.alpha != null) ctx.globalAlpha = fx.alpha;
  // shadow + team ring
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 24, 19 * s, 6, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = unit.side === 'player' ? BLUE : RED;
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.ellipse(cx, cy + 24, 20 * s, 6.5, 0, 0, 7); ctx.stroke();
  const isCurrent = G.current && G.current.id === unit.id && G.screen === 'battle';
  if (isCurrent) {
    const pulse = 0.6 + Math.sin(G.time / 220) * 0.4;
    ctx.strokeStyle = 'rgba(255,220,120,' + pulse + ')';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, cy + 24, 25 * s, 8.5, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = '#ffdc78';
    const ay = y - 44 * s + Math.sin(G.time / 220) * 3;
    ctx.beginPath();
    ctx.moveTo(x - 7, ay); ctx.lineTo(x + 7, ay); ctx.lineTo(x, ay + 10);
    ctx.closePath(); ctx.fill();
  }
  // cloak body
  const c = CLASSES[unit.kind];
  ctx.fillStyle = c.color;
  ctx.beginPath();
  ctx.moveTo(x - 14 * s, y + 22 * s);
  ctx.quadraticCurveTo(x - 13 * s, y - 4 * s, x - 6 * s, y - 9 * s);
  ctx.lineTo(x + 6 * s, y - 9 * s);
  ctx.quadraticCurveTo(x + 13 * s, y - 4 * s, x + 14 * s, y + 22 * s);
  ctx.quadraticCurveTo(x, y + 26 * s, x - 14 * s, y + 22 * s);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.moveTo(x, y - 9 * s); ctx.lineTo(x + 6 * s, y - 9 * s);
  ctx.quadraticCurveTo(x + 13 * s, y - 4 * s, x + 14 * s, y + 22 * s);
  ctx.quadraticCurveTo(x + 6 * s, y + 25 * s, x, y + 24 * s);
  ctx.closePath(); ctx.fill();
  // sash / trim
  ctx.strokeStyle = c.trim; ctx.lineWidth = 3 * s;
  ctx.beginPath(); ctx.moveTo(x - 8 * s, y + 8 * s); ctx.lineTo(x + 9 * s, y + 2 * s); ctx.stroke();
  // head
  ctx.fillStyle = unit.kind === 'warden' ? '#4a3a40' : '#e8b98d';
  ctx.beginPath(); ctx.arc(x, y - 16 * s, 8.6 * s, 0, 7); ctx.fill();
  drawHeadgear(ctx, unit.kind, x, y - 16 * s, s);
  drawWeapon(ctx, unit.kind, x, y, s, unit.side === 'player' ? 1 : -1);
  if (fx.flash > 0) {
    ctx.globalAlpha = Math.min(0.75, fx.flash) * (fx.alpha ?? 1);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x, y - 4 * s, 20 * s, 0, 7); ctx.fill();
    ctx.globalAlpha = fx.alpha ?? 1;
  }
  if (unit.shield > 0 && unit.alive) {
    ctx.strokeStyle = 'rgba(120,200,255,0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(x, y - 2 * s, 24 * s, Math.PI * 0.15, Math.PI * 1.85); ctx.stroke();
    ctx.fillStyle = 'rgba(120,200,255,0.12)';
    ctx.beginPath(); ctx.arc(x, y - 2 * s, 24 * s, 0, 7); ctx.fill();
  }
  if (unit.burn > 0 && unit.alive) {
    for (let i = 0; i < 3; i++) {
      const fxOff = -10 + i * 10, fh = 9 + Math.sin(G.time / 130 + i * 2 + unit.id) * 3;
      ctx.fillStyle = i === 1 ? '#ffb347' : '#ff7a3c';
      ctx.beginPath();
      ctx.moveTo(x + fxOff - 4, y + 20);
      ctx.quadraticCurveTo(x + fxOff, y + 20 - fh - 6, x + fxOff + 4, y + 20);
      ctx.closePath(); ctx.fill();
    }
  }
  if (unit.stun > 0 && unit.alive) {
    ctx.fillStyle = '#ffe27a';
    for (let i = 0; i < 3; i++) {
      const a = G.time / 350 + i * 2.1;
      const sx = x + Math.cos(a) * 13, sy = y - 30 * s + Math.sin(a) * 3.4;
      ctx.beginPath(); ctx.arc(sx, sy, 2.6, 0, 7); ctx.fill();
    }
  }
  ctx.restore();
  // HP bar + status chips (not bobbing, always crisp)
  if (unit.alive) {
    const bw = 46, bx = cx - bw / 2, by = cy + 28;
    bar(ctx, bx, by, bw, 7, unit.hp / unit.maxHp,
      unit.hp / unit.maxHp > 0.5 ? '#7dc95e' : unit.hp / unit.maxHp > 0.28 ? '#e8b93c' : '#e84c3c');
    text(ctx, unit.hp + '', cx, by + 3.6, 10.5, '#ffffff', 'center', '800');
    const chips = [];
    if (unit.burn > 0) chips.push(['BRN', '#c8551d']);
    if (unit.shield > 0) chips.push(['SHD ' + unit.shield, '#2d6ea3']);
    if (unit.stun > 0) chips.push(['STN', '#8a6d1d']);
    if (unit.defending) chips.push(['DEF', '#4d7a4f']);
    let chipX = cx - (chips.length * 34) / 2;
    for (const [label, color] of chips) {
      rr(ctx, chipX, by + 8, 32, 12, 4);
      ctx.fillStyle = color; ctx.fill();
      text(ctx, label, chipX + 16, by + 14.4, 9, '#ffffff', 'center', '800');
      chipX += 34;
    }
    if (unit.boss) {
      const label = unit.name;
      ctx.font = '800 12.5px system-ui, sans-serif';
      const w = ctx.measureText(label).width + 16;
      rr(ctx, cx - w / 2, cy - 40 * s - 10, w, 20, 9);
      ctx.fillStyle = 'rgba(24,14,10,0.82)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,154,60,0.7)'; ctx.lineWidth = 1.2; ctx.stroke();
      text(ctx, label, cx, cy - 40 * s + 0.5, 12.5, '#ffd9a8', 'center', '800');
    }
  }
}

// ---- board + highlights ----------------------------------------------------
function drawHighlights(ctx, G) {
  const fillTile = (x, y, style) => {
    ctx.fillStyle = style;
    ctx.fillRect(BX + x * TILE + 1, BY + y * TILE + 1, TILE - 2, TILE - 2);
  };
  // Telegraphed danger zones (boss Cinderfall).
  for (const zone of G.battle.danger) {
    for (const t of zone.tiles) {
      fillTile(t.x, t.y, 'rgba(220,40,30,0.5)');
      ctx.strokeStyle = 'rgba(255,170,60,0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(BX + t.x * TILE + 3, BY + t.y * TILE + 3, TILE - 6, TILE - 6);
      ctx.setLineDash([]);
    }
    const c = zone.tiles[Math.floor(zone.tiles.length / 2)];
    const { cx, cy } = tileCenter(c.x, c.y);
    ctx.fillStyle = '#ffcf5e';
    ctx.beginPath(); ctx.arc(cx, cy - 20, 10, 0, 7); ctx.fill();
    text(ctx, '!', cx, cy - 19.4, 15, '#7a2d10', 'center', '900');
  }
  if (G.screen !== 'battle') return;
  // Move tiles (blue) then weapon range (red); overlap reads purple.
  if (G.reach && G.mode !== 'ability') {
    for (const node of G.reach.values()) {
      if (node.cost === 0) continue;
      fillTile(node.x, node.y, 'rgba(77,163,255,0.42)');
      ctx.strokeStyle = 'rgba(160,210,255,0.75)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(BX + node.x * TILE + 2, BY + node.y * TILE + 2, TILE - 4, TILE - 4);
    }
  }
  if (G.rangeSet && (G.mode === 'attack' || G.mode === 'move')) {
    for (const k of G.rangeSet) {
      const [x, y] = k.split(',').map(Number);
      fillTile(x, y, 'rgba(255,70,58,0.44)');
    }
  }
  // Ability targeting preview (fireball 3x3 / heal / pierce / stun targets).
  if (G.mode === 'ability' && G.aoePreview) {
    for (const t of G.aoePreview) {
      fillTile(t.x, t.y, 'rgba(255,160,40,0.55)');
      ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2.4;
      ctx.strokeRect(BX + t.x * TILE + 2, BY + t.y * TILE + 2, TILE - 4, TILE - 4);
    }
  }
  if (G.targetTiles) {
    for (const t of G.targetTiles) {
      ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 3;
      const px = BX + t.x * TILE, py = BY + t.y * TILE;
      ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
    }
  }
  // Path preview with movement cost.
  if (G.pathPreview && G.pathPreview.length > 1) {
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3.4;
    ctx.setLineDash([2, 7]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    G.pathPreview.forEach((p, i) => {
      const { cx, cy } = tileCenter(p.x, p.y);
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    const last = G.pathPreview[G.pathPreview.length - 1];
    const { cx, cy } = tileCenter(last.x, last.y);
    ctx.fillStyle = '#171221';
    ctx.beginPath(); ctx.arc(cx + 18, cy - 18, 11, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, G.pathCost + '', cx + 18, cy - 17.4, 12, '#ffffff', 'center', '800');
  }
  // Hover + keyboard cursor.
  if (G.hover) {
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 2.6;
    ctx.strokeRect(BX + G.hover.x * TILE + 2, BY + G.hover.y * TILE + 2, TILE - 4, TILE - 4);
  }
  if (G.cursor && G.keyboardMode) {
    const px = BX + G.cursor.x * TILE, py = BY + G.cursor.y * TILE;
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3.4;
    for (const [ox, oy, dx, dy] of [[2, 2, 1, 1], [TILE - 2, 2, -1, 1], [2, TILE - 2, 1, -1], [TILE - 2, TILE - 2, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(px + ox + dx * 13, py + oy);
      ctx.lineTo(px + ox, py + oy);
      ctx.lineTo(px + ox, py + oy + dy * 13);
      ctx.stroke();
    }
  }
}

function drawBoard(ctx, G) {
  // Board frame + coordinates.
  rr(ctx, BX - 8, BY - 8, GRID_W * TILE + 16, GRID_H * TILE + 16, 12);
  ctx.fillStyle = '#1d1729'; ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 2; ctx.stroke();
  for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) drawTerrainTile(ctx, G, x, y);
  drawHighlights(ctx, G);
  const units = [...G.battle.units].sort((a, b) => a.y - b.y);
  for (const u of units) if (u.alive || (G.unitFx.get(u.id) || {}).alpha != null) drawUnit(ctx, G, u);
  // Projectiles.
  for (const p of G.projectiles) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(p.vy, p.vx));
    if (p.kind === 'arrow') {
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(11, 0); ctx.stroke();
      ctx.fillStyle = '#dfe6f2';
      ctx.beginPath(); ctx.moveTo(11, -3.4); ctx.lineTo(17, 0); ctx.lineTo(11, 3.4); ctx.closePath(); ctx.fill();
    } else {
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 17);
      glow.addColorStop(0, '#ffe2a8');
      glow.addColorStop(0.45, p.kind === 'hex' ? '#9fe8c9' : '#ff8a3c');
      glow.addColorStop(1, 'rgba(255,110,40,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, 17, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  // Particles.
  for (const p of G.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Floating combat text.
  for (const f of G.floaters) {
    ctx.globalAlpha = Math.min(1, f.life / 350);
    ctx.font = '900 ' + f.size + 'px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,12,8,0.85)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  // Coordinate labels.
  for (let y = 0; y < GRID_H; y++) text(ctx, (y + 1) + '', BX - 17, BY + y * TILE + TILE / 2, 11, DIM, 'center', '700');
}

// ---- chrome: top bar, turn rail, right panel --------------------------------
function drawTopBar(ctx, G) {
  const b = G.battle;
  ctx.fillStyle = 'rgba(24,18,36,0.96)';
  ctx.fillRect(0, 0, VIEW_W, 56);
  ctx.fillStyle = EMBER;
  ctx.fillRect(0, 56, VIEW_W, 2.4);
  text(ctx, 'BANNER OF CINDERS', 28, 29, 21, INK, 'left', '800', 'Georgia, serif');
  text(ctx, b.mission.name, 330, 20, 14.5, GOLD, 'left', '700');
  const enemiesLeft = b.units.filter((u) => u.alive && u.side === 'enemy').length;
  const playersLeft = b.units.filter((u) => u.alive && u.side === 'player').length;
  let objective = 'Objective: ' + b.mission.objective;
  if (b.mission.kind === 'survive') objective += '  (round ' + Math.min(b.round, b.mission.rounds) + '/' + b.mission.rounds + ')';
  text(ctx, objective, 330, 41, 13.5, INK, 'left', '600');
  text(ctx, 'ROUND ' + b.round, 1030, 20, 15, INK, 'right', '800');
  text(ctx, 'Squad ' + playersLeft + '  ·  Foes ' + enemiesLeft, 1030, 41, 13, DIM, 'right', '600');
  text(ctx, (G.muted ? 'M unmute' : 'M mute') + ' · H help · Esc pause', 1252, 29, 12.5, DIM, 'right', '600');
}

function drawTurnRail(ctx, G) {
  const b = G.battle;
  panel(ctx, BX - 8, 64, GRID_W * TILE + 16, 40, 'rgba(36,28,51,0.96)');
  text(ctx, 'TURN ORDER', BX + 2, 84, 11.5, GOLD, 'left', '800');
  const order = [];
  for (let i = b.qIndex; i < b.queue.length; i++) {
    const u = unitById(b, b.queue[i]);
    if (u && u.alive) order.push(u);
  }
  // Wrap into next round's order so the rail always shows what is coming.
  const alive = b.units.filter((u) => u.alive);
  const nextRound = [...alive].sort((a, c) => c.spd - a.spd || (a.side === c.side ? a.id - c.id : a.side === 'player' ? -1 : 1));
  const shown = [...order, ...nextRound].slice(0, 11);
  let x = BX + 92;
  shown.forEach((u, i) => {
    const isCurrent = i === 0 && G.screen === 'battle';
    const w = isCurrent ? 58 : 46;
    rr(ctx, x, 69, w, 30, 7);
    ctx.fillStyle = u.side === 'player' ? '#274a75' : '#6e2f2a';
    ctx.fill();
    ctx.strokeStyle = isCurrent ? '#ffdc78' : 'rgba(255,255,255,0.28)';
    ctx.lineWidth = isCurrent ? 2.6 : 1.2;
    ctx.stroke();
    drawBust(ctx, u.kind, x + 15, 82, 0.78);
    text(ctx, u.spd + '', x + w - 9, 84.5, 11, '#ffffff', 'center', '800');
    if (i === order.length - 1 && order.length < shown.length) {
      text(ctx, 'next round ›', x + w + 34, 84, 10.5, DIM, 'center', '700');
      x += 62;
    }
    x += w + 5;
  });
}

function drawUnitCard(ctx, G) {
  const unit = G.inspect || G.current;
  panel(ctx, PANEL_X, 64, PANEL_W, 224);
  if (!unit) { text(ctx, 'No unit selected', PANEL_X + 16, 100, 15, DIM); return; }
  const c = CLASSES[unit.kind];
  rr(ctx, PANEL_X + 14, 78, 86, 86, 10);
  ctx.fillStyle = unit.side === 'player' ? '#274a75' : '#6e2f2a';
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.stroke();
  drawBust(ctx, unit.kind, PANEL_X + 57, 116, 2.1);
  text(ctx, unit.name, PANEL_X + 114, 90, 19, INK, 'left', '800', 'Georgia, serif');
  text(ctx, c.name + ' · ' + c.weapon + (unit.side === 'player' ? '' : ' · foe'), PANEL_X + 114, 112, 13, DIM);
  bar(ctx, PANEL_X + 114, 126, 330, 15, unit.hp / unit.maxHp,
    unit.hp / unit.maxHp > 0.5 ? '#7dc95e' : unit.hp / unit.maxHp > 0.28 ? '#e8b93c' : '#e84c3c');
  text(ctx, 'HP ' + unit.hp + ' / ' + unit.maxHp + (unit.shield > 0 ? '  + shield ' + unit.shield : ''),
    PANEL_X + 279, 134, 12.5, '#ffffff', 'center', '800');
  const stats = [
    ['ATK', unit.atk], ['DEF', unit.def], ['SPD', unit.spd], ['MOV', unit.mov],
    ['RNG', unit.minR === unit.maxR ? unit.minR : unit.minR + '-' + unit.maxR],
  ];
  stats.forEach(([label, value], i) => {
    const sx = PANEL_X + 14 + i * 90;
    rr(ctx, sx, 176, 82, 44, 8);
    ctx.fillStyle = '#1b1528'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.stroke();
    text(ctx, label, sx + 41, 189, 10.5, DIM, 'center', '800');
    text(ctx, value + '', sx + 41, 207, 18, INK, 'center', '800');
  });
  const status = [];
  if (unit.burn > 0) status.push('Burning ' + unit.burn + ' rd (3 dmg/turn)');
  if (unit.stun > 0) status.push('Stunned — loses next turn');
  if (unit.defending) status.push('Defending (+3 DEF)');
  if (unit.dashCrit) status.push('Dash primed — crit up');
  const terr = terrainAt(G.battle, unit.x, unit.y);
  text(ctx, 'On ' + terr.name + (terr.def ? ' (+' + terr.def + ' DEF' : '') + (terr.evade ? ', ' + terr.evade + '% evade)' : terr.def ? ')' : ''),
    PANEL_X + 14, 238, 13, GOLD);
  text(ctx, status.length ? status.join(' · ') : 'Ability (Q): ' + c.ability.name,
    PANEL_X + 14, 262, 13, status.length ? '#ffb347' : DIM);
  if (G.current && G.current.side === 'player' && G.screen === 'battle') {
    const cur = G.current;
    const ap = (cur.moved ? 'moved' : 'move ready') + ' · ' + (cur.acted ? 'acted' : 'action ready');
    text(ctx, cur.name + "'s turn — " + ap, PANEL_X + PANEL_W - 14, 262, 12.5, '#9fd0ff', 'right', '700');
  }
}

function drawButtons(ctx, G) {
  for (const btn of actionButtons(G)) {
    rr(ctx, btn.x, btn.y, btn.w, btn.h, 9);
    ctx.fillStyle = btn.active ? '#7a4a1d' : btn.enabled ? '#33264d' : '#211a30';
    ctx.fill();
    ctx.strokeStyle = btn.active ? EMBER : btn.enabled ? '#7a68a0' : '#3a3050';
    ctx.lineWidth = btn.active ? 2.4 : 1.4;
    ctx.stroke();
    text(ctx, btn.label, btn.x + 14, btn.y + 16, 15.5, btn.enabled ? INK : '#6f6486', 'left', '800');
    text(ctx, btn.sub, btn.x + 14, btn.y + 34, 10.8, btn.enabled ? DIM : '#554c6b', 'left', '600');
  }
  if (G.canUndo && G.screen === 'battle') {
    rr(ctx, PANEL_X + 12, 406, 150, 30, 8);
    ctx.fillStyle = '#274a75'; ctx.fill();
    ctx.strokeStyle = BLUE; ctx.stroke();
    text(ctx, 'Undo move (U)', PANEL_X + 87, 421.5, 12.5, '#ffffff', 'center', '700');
  }
}

function drawForecast(ctx, G) {
  const y = 444;
  panel(ctx, PANEL_X, y, PANEL_W, 118);
  text(ctx, 'DAMAGE FORECAST', PANEL_X + 14, y + 18, 11.5, GOLD, 'left', '800');
  const f = G.forecastInfo;
  if (!f) {
    text(ctx, G.mode === 'ability' && G.current
      ? CLASSES[G.current.kind].ability.name + ': ' + CLASSES[G.current.kind].ability.blurb
      : 'Hover a foe in range to preview the strike —', PANEL_X + 14, y + 46, 13.5, DIM);
    text(ctx, 'hit, damage, crit and the counter you would take.',
      PANEL_X + 14, y + 68, 13.5, DIM);
    text(ctx, 'Forest/ruins give cover · hills boost ranged ATK · flank for crit.',
      PANEL_X + 14, y + 94, 12.5, '#8d7fa8');
    return;
  }
  const { attacker, defender, fc, label } = f;
  text(ctx, attacker.name + '  →  ' + defender.name + (label ? '  (' + label + ')' : ''),
    PANEL_X + 14, y + 42, 15.5, INK, 'left', '800');
  if (fc.lethal || fc.kill) {
    rr(ctx, PANEL_X + PANEL_W - 92, y + 30, 78, 24, 6);
    ctx.fillStyle = '#b33a2e'; ctx.fill();
    text(ctx, 'LETHAL', PANEL_X + PANEL_W - 53, y + 42.5, 12, '#ffffff', 'center', '900');
  }
  const rows = [
    ['Hit', fc.hit + '%', fc.hit / 100, '#7dc95e'],
    ['Damage', fc.dmgMin + '–' + fc.dmgMax, Math.min(1, fc.base / 18), EMBER],
    ['Crit', fc.crit + '%', fc.crit / 100, '#ffd75e'],
  ];
  rows.forEach(([label2, value, frac, color], i) => {
    const ry = y + 63 + i * 16;
    text(ctx, label2, PANEL_X + 14, ry, 12.5, DIM, 'left', '700');
    bar(ctx, PANEL_X + 82, ry - 5, 240, 10, frac, color);
    text(ctx, value, PANEL_X + 336, ry, 13.5, INK, 'left', '800');
  });
  text(ctx, fc.counter > 0 ? 'Counter if it survives: ~' + fc.counter + ' dmg'
    : 'No counter — out of its reach',
    PANEL_X + 14, y + 63 + 3 * 16, 12.5, fc.counter > 0 ? '#ff9a8a' : '#9fd0a8', 'left', '700');
  if (fc.flanked) text(ctx, 'Flanked! Crit up', PANEL_X + PANEL_W - 14, y + 63 + 3 * 16, 12.5, '#ffd75e', 'right', '800');
}

function drawLogAndLegend(ctx, G) {
  panel(ctx, PANEL_X, 570, PANEL_W, 142);
  text(ctx, 'BATTLE LOG', PANEL_X + 14, 588, 11.5, GOLD, 'left', '800');
  const lines = G.battle.log.slice(-5);
  lines.forEach((line, i) => {
    text(ctx, '· ' + line, PANEL_X + 14, 610 + i * 19, 13, i === lines.length - 1 ? INK : DIM);
  });
  // Legend under the board.
  const ly = 688;
  const items = [
    ['rgba(77,163,255,0.8)', 'move'], ['rgba(255,70,58,0.8)', 'attack range'],
    ['rgba(255,120,40,0.9)', 'danger zone'], ['#3e6b3a', 'forest = cover'],
    ['#8a7a52', 'hill = +ATK/range'], ['#2e5f7a', 'river blocks'],
  ];
  let lx = BX;
  for (const [color, label] of items) {
    ctx.fillStyle = color;
    rr(ctx, lx, ly - 7, 15, 15, 3); ctx.fill();
    text(ctx, label, lx + 20, ly + 0.5, 11.5, DIM);
    lx += 24 + label.length * 6.4;
  }
  text(ctx, 'Click: move / attack · Arrows+Enter · Tab target · Space wait · R restart',
    BX, 708, 11.5, '#8d7fa8');
}

// ---- overlays ----------------------------------------------------------------
function dimBoard(ctx, alpha = 0.62) {
  ctx.fillStyle = 'rgba(14,10,22,' + alpha + ')';
  ctx.fillRect(0, 56, VIEW_W, VIEW_H - 56);
}

function drawTitle(ctx, G) {
  dimBoard(ctx, 0.55);
  panel(ctx, 240, 84, 800, 552, 'rgba(30,23,46,0.97)');
  text(ctx, 'BANNER OF CINDERS', 640, 140, 46, INK, 'center', '800', 'Georgia, serif');
  text(ctx, 'A three-mission turn-based tactics campaign', 640, 178, 17, GOLD, 'center', '600', 'Georgia, serif');
  text(ctx, 'Five heroes. One banner. The ash cult holds the ford, the ruins, and the keep.',
    640, 206, 14.5, DIM, 'center');
  text(ctx, 'Initiative order decides who acts — position, cover and abilities decide who lives.',
    640, 228, 14.5, DIM, 'center');
  for (const card of titleCards()) {
    const m = MISSIONS[card.mission];
    const selected = G.titleMission === card.mission;
    rr(ctx, card.x, card.y, card.w, card.h, 12);
    ctx.fillStyle = selected ? '#3d2c1d' : '#241c33';
    ctx.fill();
    ctx.strokeStyle = selected ? EMBER : PANEL_EDGE;
    ctx.lineWidth = selected ? 3 : 1.6;
    ctx.stroke();
    text(ctx, 'MISSION ' + (card.mission + 1), card.x + card.w / 2, card.y + 24, 12, GOLD, 'center', '800');
    text(ctx, m.short, card.x + card.w / 2, card.y + 50, 18, INK, 'center', '800', 'Georgia, serif');
    const words = m.objective.split(' ');
    let line = '', ly = card.y + 78;
    for (const w of words) {
      if ((line + ' ' + w).length > 26) { text(ctx, line, card.x + card.w / 2, ly, 12.5, DIM, 'center'); ly += 17; line = w; }
      else line = line ? line + ' ' + w : w;
    }
    if (line) text(ctx, line, card.x + card.w / 2, ly, 12.5, DIM, 'center');
    text(ctx, m.enemies.length + ' foes · 12×9 grid', card.x + card.w / 2, card.y + card.h - 18, 11.5, '#8d7fa8', 'center', '700');
  }
  text(ctx, 'Click a mission to begin there — or press Enter for the full campaign from Mission 1.',
    640, 482, 13.5, INK, 'center', '700');
  const controls = [
    'Click blue tile: move · click foe: attack (forecast first)',
    'Q ability · A attack · D defend · Space wait · U undo move',
    'Arrows/WASD + Enter: keyboard cursor · Tab: cycle targets',
    'Esc pause/cancel · H help · M mute · R restart mission',
  ];
  controls.forEach((line, i) => text(ctx, line, 640, 514 + i * 22, 13, DIM, 'center'));
  text(ctx, 'Seed ' + G.seed + ' — add ?seed=N to the address for a repeatable campaign.',
    640, 612, 12, '#8d7fa8', 'center');
}

function drawSummary(ctx, G, kind) {
  dimBoard(ctx, kind === 'victory' ? 0.5 : 0.66);
  panel(ctx, 340, 110, 600, 500, 'rgba(30,23,46,0.97)');
  const b = G.battle;
  if (kind === 'victory') {
    text(ctx, 'CAMPAIGN VICTORY', 640, 168, 38, INK, 'center', '800', 'Georgia, serif');
    text(ctx, 'Dawn breaks over Bannerfall Keep.', 640, 204, 16, GOLD, 'center', '600', 'Georgia, serif');
    // Grade medallion.
    ctx.fillStyle = '#3d2c1d';
    ctx.beginPath(); ctx.arc(640, 292, 58, 0, 7); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3.4; ctx.stroke();
    ctx.strokeStyle = 'rgba(217,180,91,0.4)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(640, 292, 49, 0, 7); ctx.stroke();
    text(ctx, G.grade, 640, 296, 62, '#ffd75e', 'center', '900', 'Georgia, serif');
    text(ctx, GRADE_LINES[G.grade], 640, 372, 15, DIM, 'center', '600', 'Georgia, serif');
  } else if (kind === 'defeat') {
    text(ctx, 'THE BANNER FALLS', 640, 190, 38, '#ff9a8a', 'center', '800', 'Georgia, serif');
    text(ctx, 'The squad is scattered in the ash of ' + b.mission.short + '.', 640, 232, 16, DIM, 'center');
    text(ctx, 'Use cover, focus fire, and mend before it is too late.', 640, 262, 14.5, DIM, 'center');
  } else {
    text(ctx, 'MISSION COMPLETE', 640, 168, 34, INK, 'center', '800', 'Georgia, serif');
    text(ctx, b.mission.name + ' — ' + b.mission.objective, 640, 204, 15, GOLD, 'center', '700');
    text(ctx, 'The squad catches its breath. Wounds carry on; the fallen return at half strength.',
      640, 234, 13.5, DIM, 'center');
  }
  const rows = kind === 'summary'
    ? [['Rounds', b.round], ['Foes felled', b.stats.kills], ['Damage dealt', b.stats.dmgDealt],
       ['Damage taken', b.stats.dmgTaken], ['Healing done', b.stats.heals], ['Critical hits', b.stats.crits]]
    : [['Total rounds', G.campaign.rounds], ['Foes felled', G.campaign.kills],
       ['Heroes fallen', G.campaign.deaths], ['Damage dealt', G.campaign.dmgDealt],
       ['Healing done', G.campaign.heals], ['Critical hits', G.campaign.crits]];
  rows.forEach(([label, value], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 420 + col * 250, y = (kind === 'victory' ? 404 : 300) + row * 40;
    text(ctx, label, x, y, 14, DIM, 'left', '600');
    text(ctx, value + '', x + 190, y, 17, INK, 'right', '800');
  });
  const btn = continueButton();
  rr(ctx, btn.x, btn.y, btn.w, btn.h, 11);
  ctx.fillStyle = '#7a4a1d'; ctx.fill();
  ctx.strokeStyle = EMBER; ctx.lineWidth = 2.4; ctx.stroke();
  text(ctx, kind === 'summary' ? 'Next mission ›' : kind === 'victory' ? 'Play again' : 'Try again',
    btn.x + btn.w / 2, btn.y + btn.h / 2 + 1, 18, '#ffffff', 'center', '800');
  text(ctx, 'Enter / click to continue', 640, btn.y + btn.h + 24, 12, DIM, 'center');
}

function drawPauseHelp(ctx, G) {
  dimBoard(ctx, 0.6);
  panel(ctx, 340, 120, 600, 480, 'rgba(30,23,46,0.97)');
  text(ctx, G.help ? 'HOW TO PLAY' : 'PAUSED', 640, 168, 34, INK, 'center', '800', 'Georgia, serif');
  const lines = [
    'Units act in initiative order (speed, shown on the rail).',
    'On a hero turn: move along blue tiles, then attack or use an ability.',
    'Red tiles are weapon range. Hover a foe for the damage forecast:',
    'hit %, damage, crit, and the counterattack you would take.',
    'Forest and ruins give cover. Hills boost ranged attack and range.',
    'Rivers and broken walls block movement. Roads are fast and open.',
    'Flanking raises crit. Burn ticks each turn; stun skips a turn;',
    'shields soak damage first. The Warden telegraphs Cinderfall —',
    'get out of the marked 3×3 before its next turn!',
    '',
    'Q ability · A attack · D defend · Space wait · U undo · Tab target',
    'Arrows/WASD + Enter · Esc resume · R restart · M mute',
  ];
  lines.forEach((line, i) => text(ctx, line, 640, 216 + i * 27, 14.5, i === lines.length - 1 ? GOLD : DIM, 'center'));
  text(ctx, 'Esc / H to return to the battle', 640, 566, 13, INK, 'center', '700');
}

export function draw(ctx, G) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, '#1c1628');
  grad.addColorStop(0.55, '#241a30');
  grad.addColorStop(1, '#171221');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Ember motes drifting up.
  for (let i = 0; i < 26; i++) {
    const ex = (tileHash(i, 7, 3) * VIEW_W + G.time / 90 * (0.4 + tileHash(i, 8, 3))) % VIEW_W;
    const ey = VIEW_H - ((tileHash(i, 9, 3) * VIEW_H + G.time / 55 * (0.5 + tileHash(i, 10, 3))) % VIEW_H);
    ctx.globalAlpha = 0.16 + tileHash(i, 11, 3) * 0.3;
    ctx.fillStyle = '#ffb347';
    ctx.beginPath(); ctx.arc(ex, ey, 1.6 + tileHash(i, 12, 3) * 1.8, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawBoard(ctx, G);
  drawTopBar(ctx, G);
  drawTurnRail(ctx, G);
  drawUnitCard(ctx, G);
  drawButtons(ctx, G);
  drawForecast(ctx, G);
  drawLogAndLegend(ctx, G);
  if (G.banner && G.time < G.banner.until) {
    const alpha = Math.min(1, (G.banner.until - G.time) / 400);
    ctx.globalAlpha = alpha;
    rr(ctx, 190, 300, 560, 64, 12);
    ctx.fillStyle = 'rgba(24,18,36,0.92)'; ctx.fill();
    ctx.strokeStyle = EMBER; ctx.lineWidth = 2.2; ctx.stroke();
    text(ctx, G.banner.text, 470, 333, 24, INK, 'center', '800', 'Georgia, serif');
    ctx.globalAlpha = 1;
  }
  if (G.screen === 'title') drawTitle(ctx, G);
  else if (G.screen === 'summary') drawSummary(ctx, G, 'summary');
  else if (G.screen === 'victory') drawSummary(ctx, G, 'victory');
  else if (G.screen === 'defeat') drawSummary(ctx, G, 'defeat');
  if (G.paused || G.help) drawPauseHelp(ctx, G);
}
