// Banner of Cinders — game state, input, animation sequencing, enemy turn
// driving, campaign flow, and the staged ?shot= scenes for screenshots.
// Rules live in engine.js, drawing in render.js, sound in audio.js.
import { CLASSES, MISSIONS } from './data.js';
import {
  advanceTurn, beginTurn, campaignGrade, checkEnd, createBattle,
  currentUnit, detonateDanger, forecast, inWeaponRange, key, log,
  manhattan, planAiTurn, rangeTiles, reachableTiles, resolveAbility,
  resolveAttack, unitAt, unitById,
} from './engine.js';
import {
  TILE, VIEW_H, VIEW_W, actionButtons, continueButton, draw, tileCenter,
  tileFromPixel, titleCards,
} from './render.js';
import { isMuted, setMuted, sfx } from './audio.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261214;
const shot = params.get('shot');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const statusEl = document.getElementById('status');

const G = {
  seed, shot, time: shot ? 1200 : 0,
  screen: 'title', titleMission: 0,
  battle: createBattle(0, seed),
  current: null, inspect: null, hover: null, cursor: { x: 1, y: 4 },
  keyboardMode: false, mode: 'move',
  reach: null, rangeSet: null, targetTiles: null, aoePreview: null,
  pathPreview: null, pathCost: 0, forecastInfo: null,
  floaters: [], particles: [], projectiles: [], unitFx: new Map(),
  busy: false, paused: false, help: false, muted: false,
  canUndo: false, preMove: null, banner: null,
  campaign: freshCampaign(), grade: 'S', missionStartHp: null,
};
window.__game = G;

function freshCampaign() {
  return { rounds: 0, kills: 0, deaths: 0, dmgDealt: 0, heals: 0, crits: 0 };
}
function say(text) { if (statusEl) statusEl.textContent = text; }

// ---- tiny animation queue ---------------------------------------------------
const animQueue = [];
let activeAnim = null;
function enqueue(dur, onStart, onUpdate, onEnd) {
  animQueue.push({ dur, onStart, onUpdate, onEnd, started: false, t0: 0 });
  G.busy = true; // lock input synchronously, before the next frame ticks
}
function delay(ms, fn) { enqueue(ms, null, null, fn); }
function tickAnims(now) {
  if (!activeAnim && animQueue.length) {
    activeAnim = animQueue.shift();
    activeAnim.t0 = now;
    if (activeAnim.onStart) activeAnim.onStart();
  }
  if (activeAnim) {
    const k = Math.min(1, (now - activeAnim.t0) / Math.max(1, activeAnim.dur));
    if (activeAnim.onUpdate) activeAnim.onUpdate(k);
    if (k >= 1) {
      const done = activeAnim.onEnd;
      activeAnim = null;
      if (done) done();
    }
  }
  G.busy = !!activeAnim || animQueue.length > 0;
}

// ---- effects ------------------------------------------------------------------
function floater(unit, text, color = '#ffffff', size = 19) {
  const { cx, cy } = tileCenter(unit.x, unit.y);
  G.floaters.push({ x: cx, y: cy - 34, text, color, size, life: 1150 });
}
function floaterAt(x, y, text, color = '#ffffff', size = 19) {
  const { cx, cy } = tileCenter(x, y);
  G.floaters.push({ x: cx, y: cy - 20, text, color, size, life: 1250 });
}
function burst(x, y, color, count = 16, speed = 130, size = 3.4) {
  const { cx, cy } = tileCenter(x, y);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.85);
    G.particles.push({
      x: cx, y: cy - 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 55,
      life: 480 + Math.random() * 420, maxLife: 900, color, size: size * (0.6 + Math.random() * 0.8),
    });
  }
}
function flashUnit(unit) {
  const fx = G.unitFx.get(unit.id) || {};
  fx.flash = 0.85;
  G.unitFx.set(unit.id, fx);
}
function showBanner(text, ms = 1500) {
  G.banner = { text, until: G.time + ms };
}

// Translate engine events into floaters, flashes, sounds, death fades.
function presentEvents(events) {
  for (const ev of events) {
    const defender = ev.defender ? unitById(G.battle, ev.defender) : null;
    const unit = ev.unit ? unitById(G.battle, ev.unit) : null;
    if (ev.type === 'hit' && defender) {
      flashUnit(defender);
      floater(defender, '-' + ev.dmg + (ev.crit ? ' CRIT!' : ''),
        ev.crit ? '#ffd75e' : defender.side === 'player' ? '#ff9a8a' : '#ffffff', ev.crit ? 24 : 20);
      burst(defender.x, defender.y, ev.crit ? '#ffd75e' : '#ff8a6a', ev.crit ? 22 : 12);
      if (ev.crit) sfx.crit(); else sfx.hurt();
      if (ev.died) deathFade(defender);
    } else if (ev.type === 'counter' && defender) {
      flashUnit(defender);
      floater(defender, 'counter -' + ev.dmg, '#ffb347', 17);
      sfx.hurt();
      if (ev.died) deathFade(defender);
    } else if (ev.type === 'miss' && defender) {
      floater(defender, ev.why === 'cover' ? 'MISS — cover!' : 'MISS!', '#c9d6e8', 18);
      sfx.miss();
    } else if (ev.type === 'counter-miss' && defender) {
      floater(defender, 'counter miss!', '#c9d6e8', 15);
      sfx.miss();
    } else if (ev.type === 'heal' && unit) {
      floater(unit, '+' + ev.amount + ' HP', '#8fe388', 20);
      burst(unit.x, unit.y, '#8fe388', 18, 80, 3);
      sfx.heal();
    } else if (ev.type === 'shield' && unit) {
      floater(unit, 'SHIELD', '#9fd0ff', 16);
      burst(unit.x, unit.y, '#9fd0ff', 10, 70, 2.8);
    } else if (ev.type === 'burn' && unit) {
      floater(unit, 'BURNING!', '#ffb347', 16);
    } else if (ev.type === 'burn-tick' && unit) {
      floater(unit, 'burn -3', '#ffb347', 16);
      burst(unit.x, unit.y, '#ff8a3c', 10, 70, 3);
      if (ev.died) deathFade(unit);
    } else if (ev.type === 'stun' && unit) {
      floater(unit, 'STUNNED!', '#ffe27a', 18);
      sfx.stun();
    } else if (ev.type === 'stun-skip' && unit) {
      floater(unit, 'stunned — turn lost', '#ffe27a', 15);
    } else if (ev.type === 'dash' && unit) {
      floater(unit, 'DASH!', '#ffd75e', 18);
      burst(unit.x, unit.y, '#ffd75e', 12, 90, 2.8);
      sfx.dash();
    } else if (ev.type === 'telegraph') {
      floaterAt(ev.x, ev.y, 'CINDERFALL INCOMING!', '#ffcf5e', 20);
      sfx.magic();
    } else if (ev.type === 'eruption') {
      for (const t of ev.tiles) burst(t.x, t.y, '#ff8a3c', 9, 150, 4);
      sfx.erupt();
    } else if (ev.type === 'spawn' && unit) {
      floater(unit, 'reinforcements!', '#ff9a8a', 15);
      burst(unit.x, unit.y, '#ff9a8a', 14, 90, 3);
    }
  }
}
function deathFade(unit) {
  sfx.death();
  burst(unit.x, unit.y, '#c9b8a8', 20, 110, 3.6);
  const fx = G.unitFx.get(unit.id) || {};
  fx.alpha = 1;
  G.unitFx.set(unit.id, fx);
  enqueue(620, null, (k) => { fx.alpha = 1 - k; fx.dy = k * 14; },
    () => { G.unitFx.delete(unit.id); });
}

// ---- movement / attack animation ---------------------------------------------
function animateMove(unit, node, done) {
  if (!node || (node.x === unit.x && node.y === unit.y)) { done(); return; }
  const path = node.path;
  const fx = G.unitFx.get(unit.id) || {};
  G.unitFx.set(unit.id, fx);
  const startX = unit.x, startY = unit.y;
  sfx.move();
  enqueue(Math.max(240, path.length * 150), null, (k) => {
    const pos = k * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(pos));
    const frac = pos - i;
    const px = path[i].x + (path[i + 1].x - path[i].x) * frac;
    const py = path[i].y + (path[i + 1].y - path[i].y) * frac;
    fx.dx = (px - startX) * TILE;
    fx.dy = (py - startY) * TILE - Math.abs(Math.sin(k * Math.PI * path.length)) * 5;
  }, () => {
    unit.x = node.x; unit.y = node.y; unit.moved = true;
    fx.dx = 0; fx.dy = 0;
    done();
  });
}

function animateStrike(attacker, defender, done) {
  const ranged = manhattan(attacker.x, attacker.y, defender.x, defender.y) > 1;
  const a = tileCenter(attacker.x, attacker.y);
  const d = tileCenter(defender.x, defender.y);
  if (ranged) {
    const kind = attacker.kind === 'mage' || attacker.kind === 'captain' ? 'fire'
      : attacker.kind === 'hexer' ? 'hex' : 'arrow';
    if (kind === 'arrow') sfx.bow(); else sfx.magic();
    const proj = { x: a.cx, y: a.cy - 18, vx: d.cx - a.cx, vy: d.cy - 14 - (a.cy - 18), kind };
    G.projectiles.push(proj);
    enqueue(300, null, (k) => {
      proj.x = a.cx + (d.cx - a.cx) * k;
      proj.y = (a.cy - 18) + (d.cy - 14 - (a.cy - 18)) * k - Math.sin(k * Math.PI) * 26;
    }, () => {
      G.projectiles = G.projectiles.filter((p) => p !== proj);
      done();
    });
  } else {
    sfx.sword();
    const fx = G.unitFx.get(attacker.id) || {};
    G.unitFx.set(attacker.id, fx);
    const dx = Math.sign(defender.x - attacker.x) * 22;
    const dy = Math.sign(defender.y - attacker.y) * 16;
    enqueue(300, null, (k) => {
      const lunge = Math.sin(Math.min(1, k * 1.15) * Math.PI);
      fx.dx = dx * lunge;
      fx.dy = dy * lunge;
    }, () => { fx.dx = 0; fx.dy = 0; done(); });
  }
}

function animateFireball(unit, tile, done) {
  const a = tileCenter(unit.x, unit.y);
  const d = tileCenter(tile.x, tile.y);
  const proj = { x: a.cx, y: a.cy - 24, vx: d.cx - a.cx, vy: d.cy - (a.cy - 24), kind: 'fire' };
  G.projectiles.push(proj);
  sfx.magic();
  enqueue(380, null, (k) => {
    proj.x = a.cx + (d.cx - a.cx) * k;
    proj.y = (a.cy - 24) + (d.cy - (a.cy - 24)) * k - Math.sin(k * Math.PI) * 70;
  }, () => {
    G.projectiles = G.projectiles.filter((p) => p !== proj);
    burst(tile.x, tile.y, '#ff8a3c', 42, 210, 4.6);
    burst(tile.x, tile.y, '#ffd75e', 24, 150, 3.6);
    sfx.fireball();
    done();
  });
}

// ---- turn flow ------------------------------------------------------------------
function refreshSelection() {
  const unit = G.current;
  G.inspect = unit;
  G.forecastInfo = null;
  G.pathPreview = null;
  G.aoePreview = null;
  G.targetTiles = null;
  if (!unit || unit.side !== 'player' || G.screen !== 'battle') {
    G.reach = null; G.rangeSet = null;
    return;
  }
  G.reach = unit.moved ? new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] }]])
    : reachableTiles(G.battle, unit);
  G.rangeSet = new Set(rangeTiles(G.battle, unit).map((t) => key(t.x, t.y)));
  if (G.mode === 'ability') updateAbilityPreview();
}

function startBattle(missionIdx, carriedHp = null) {
  G.battle = createBattle(missionIdx, seed, carriedHp);
  G.missionStartHp = carriedHp;
  G.screen = 'battle';
  G.unitFx.clear();
  G.floaters = []; G.particles = []; G.projectiles = [];
  G.canUndo = false; G.preMove = null; G.mode = 'move';
  showBanner(G.battle.mission.name, 1700);
  say(G.battle.mission.name + '. ' + G.battle.mission.objective);
  processTurn();
}

function processTurn() {
  const battle = G.battle;
  checkEnd(battle);
  if (battle.phase !== 'battle') { endMission(); return; }
  const unit = currentUnit(battle);
  if (!unit) {
    const events = advanceTurn(battle);
    presentEvents(events);
    if (battle.phase !== 'battle') { endMission(); return; }
    showBanner('Round ' + battle.round, 1100);
    sfx.turn();
    delay(650, processTurn);
    return;
  }
  G.current = unit;
  G.cursor = { x: unit.x, y: unit.y };
  G.mode = 'move';
  G.canUndo = false; G.preMove = null;
  const preEvents = [];
  if (unit.kind === 'warden') preEvents.push(...detonateDanger(battle, unit.id));
  preEvents.push(...beginTurn(battle, unit));
  if (preEvents.length) presentEvents(preEvents);
  refreshSelection();
  if (battle.phase !== 'battle') { delay(800, endMission); return; }
  if (!unit.alive || unit.stunConsumed) {
    delay(750, finishTurn);
    return;
  }
  if (unit.side === 'enemy') {
    say(unit.name + ' is acting.');
    delay(520, () => enemyAct(unit));
  } else {
    say(unit.name + "'s turn. Move, then attack or use " + CLASSES[unit.kind].ability.name + '.');
    sfx.select();
  }
}

function finishTurn() {
  G.forecastInfo = null;
  G.pathPreview = null;
  G.aoePreview = null;
  G.targetTiles = null;
  const events = advanceTurn(G.battle);
  presentEvents(events);
  if (G.battle.phase !== 'battle') { delay(700, endMission); return; }
  if (events.some((e) => e.type === 'round')) {
    showBanner('Round ' + G.battle.round, 1100);
    sfx.turn();
    delay(650, processTurn);
  } else {
    processTurn();
  }
}

function enemyAct(unit) {
  if (G.battle.phase !== 'battle' || !unit.alive) { finishTurn(); return; }
  const plan = planAiTurn(G.battle, unit);
  executeAnimated(unit, plan, finishTurn);
}

// Shared animated execution for AI plans (move, then attack/ability/wait).
function executeAnimated(unit, plan, done) {
  const afterMove = () => {
    if (G.battle.phase !== 'battle') { done(); return; }
    if (plan.type === 'attack' && plan.target && plan.target.alive) {
      animateStrike(unit, plan.target, () => {
        presentEvents(resolveAttack(G.battle, unit, plan.target));
        unit.acted = true;
        delay(520, done);
      });
    } else if (plan.type === 'ability') {
      doAbilityAnimated(unit, plan.target, () => {
        if (plan.thenReplan && unit.alive && G.battle.phase === 'battle') {
          executeAnimated(unit, planAiTurn(G.battle, unit), done);
        } else done();
      });
    } else {
      if (plan.type === 'wait') { unit.defending = true; floater(unit, 'defending', '#9fd0a8', 15); }
      unit.acted = true;
      delay(380, done);
    }
  };
  if (plan.moveTo) animateMove(unit, plan.moveTo, afterMove);
  else afterMove();
}

function doAbilityAnimated(unit, target, done) {
  const kind = CLASSES[unit.kind].ability.kind;
  const resolve = () => {
    presentEvents(resolveAbility(G.battle, unit, target));
    if (kind === 'shield') sfx.shield();
    if (kind !== 'dash') unit.acted = true;
    delay(560, done);
  };
  if (kind === 'fireball') animateFireball(unit, target, resolve);
  else if ((kind === 'pierce' || kind === 'stun') && target) animateStrike(unit, target, resolve);
  else resolve();
}

function endMission() {
  const battle = G.battle;
  G.current = null;
  G.reach = null; G.rangeSet = null; G.forecastInfo = null;
  if (battle.phase === 'lost') {
    G.screen = 'defeat';
    sfx.defeat();
    say('Defeat. The banner falls.');
    return;
  }
  // Bank campaign stats once, on victory.
  G.campaign.rounds += battle.round;
  G.campaign.kills += battle.stats.kills;
  G.campaign.deaths += battle.stats.deaths;
  G.campaign.dmgDealt += battle.stats.dmgDealt;
  G.campaign.heals += battle.stats.heals;
  G.campaign.crits += battle.stats.crits;
  if (battle.missionIdx >= MISSIONS.length - 1) {
    const heroes = battle.units.filter((u) => u.side === 'player');
    const hpFrac = heroes.reduce((sum, u) => sum + Math.max(0, u.hp) / u.maxHp, 0) / heroes.length;
    G.grade = campaignGrade(G.campaign.rounds, G.campaign.deaths, hpFrac);
    G.screen = 'victory';
    sfx.victory();
    say('Campaign victory! Grade ' + G.grade);
  } else {
    G.screen = 'summary';
    sfx.victory();
    say('Mission complete.');
  }
}

function carriedHpForNext() {
  const carried = {};
  for (const u of G.battle.units) {
    if (u.side !== 'player') continue;
    carried[u.kind] = u.alive ? Math.min(u.maxHp, u.hp + 6) : Math.ceil(u.maxHp / 2);
  }
  return carried;
}

function continueFlow() {
  if (G.screen === 'summary') {
    startBattle(G.battle.missionIdx + 1, carriedHpForNext());
  } else if (G.screen === 'victory') {
    G.campaign = freshCampaign();
    G.screen = 'title';
    G.battle = createBattle(0, seed);
  } else if (G.screen === 'defeat') {
    startBattle(G.battle.missionIdx, G.missionStartHp);
  }
}

// ---- player actions ---------------------------------------------------------------
function playerAttack(defender, opts = {}) {
  const unit = G.current;
  G.canUndo = false;
  animateStrike(unit, defender, () => {
    presentEvents(resolveAttack(G.battle, unit, defender, opts));
    unit.acted = true;
    delay(560, finishTurn);
  });
}

function playerAbility(target) {
  const unit = G.current;
  const kind = CLASSES[unit.kind].ability.kind;
  G.canUndo = false;
  doAbilityAnimated(unit, target, () => {
    if (kind === 'dash') {
      G.mode = 'move';
      refreshSelection();
      say(unit.name + ' dashed! Move again, then strike.');
    } else {
      finishTurn();
    }
  });
}

function abilityTargetValid(unit, tile) {
  const kind = CLASSES[unit.kind].ability.kind;
  const occupant = unitAt(G.battle, tile.x, tile.y);
  const dist = manhattan(unit.x, unit.y, tile.x, tile.y);
  if (kind === 'fireball') return dist <= 3 && dist >= 1;
  if (kind === 'heal') return occupant && occupant.side === 'player' && dist <= 3;
  if (kind === 'pierce') return occupant && occupant.side === 'enemy' && dist >= 2 && dist <= 4;
  if (kind === 'stun') return occupant && occupant.side === 'enemy' && dist <= 3;
  return false;
}

function updateAbilityPreview() {
  const unit = G.current;
  if (!unit) return;
  const kind = CLASSES[unit.kind].ability.kind;
  G.aoePreview = null;
  G.targetTiles = [];
  if (kind === 'fireball') {
    if (G.hover && abilityTargetValid(unit, G.hover)) {
      G.aoePreview = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = G.hover.x + dx, y = G.hover.y + dy;
        if (x >= 0 && y >= 0 && x < 12 && y < 9) G.aoePreview.push({ x, y });
      }
    }
  } else {
    for (const u of G.battle.units) {
      if (u.alive && abilityTargetValid(unit, { x: u.x, y: u.y })) G.targetTiles.push({ x: u.x, y: u.y });
    }
  }
}

function activateAbility() {
  const unit = G.current;
  if (!unit || unit.side !== 'player' || unit.acted || unit.cd > 0 || G.busy) return;
  const kind = CLASSES[unit.kind].ability.kind;
  if (kind === 'shield' || kind === 'dash') { playerAbility(null); return; }
  G.mode = G.mode === 'ability' ? 'move' : 'ability';
  sfx.select();
  refreshSelection();
  updateHover(G.hover);
}

function clickTile(tile) {
  if (G.screen !== 'battle' || G.busy || G.paused || G.help) return;
  const unit = G.current;
  if (!unit || unit.side !== 'player' || unit.acted) return;
  const occupant = unitAt(G.battle, tile.x, tile.y);
  if (G.mode === 'ability') {
    if (abilityTargetValid(unit, tile)) {
      const kind = CLASSES[unit.kind].ability.kind;
      playerAbility(kind === 'fireball' ? { x: tile.x, y: tile.y } : occupant);
    } else {
      G.mode = 'move';
      refreshSelection();
      sfx.cancel();
    }
    return;
  }
  if (occupant && occupant.side === 'enemy' && inWeaponRange(G.battle, unit, tile.x, tile.y)) {
    playerAttack(occupant);
    return;
  }
  if (!unit.moved && G.reach && G.reach.has(key(tile.x, tile.y))
      && !(tile.x === unit.x && tile.y === unit.y)) {
    const node = G.reach.get(key(tile.x, tile.y));
    G.preMove = { x: unit.x, y: unit.y };
    animateMove(unit, node, () => {
      G.mode = 'attack';
      G.canUndo = true;
      refreshSelection();
      updateHover(G.hover);
      say(unit.name + ' moved. Click a foe in the red range, or Wait.');
    });
    return;
  }
  if (occupant) { G.inspect = occupant; sfx.select(); }
}

function updateHover(tile) {
  G.hover = tile;
  G.pathPreview = null;
  G.forecastInfo = null;
  if (!tile || G.screen !== 'battle') return;
  const occupant = unitAt(G.battle, tile.x, tile.y);
  if (occupant) G.inspect = occupant;
  else if (G.current) G.inspect = G.current;
  const unit = G.current;
  if (!unit || unit.side !== 'player') return;
  if (G.mode === 'ability') {
    updateAbilityPreview();
    if (occupant && occupant.side === 'enemy' && abilityTargetValid(unit, tile)) {
      const kind = CLASSES[unit.kind].ability.kind;
      G.forecastInfo = {
        attacker: unit, defender: occupant,
        fc: forecast(G.battle, unit, occupant, { pierce: kind === 'pierce' }),
        label: CLASSES[unit.kind].ability.name,
      };
    }
    return;
  }
  if (occupant && occupant.side === 'enemy' && inWeaponRange(G.battle, unit, tile.x, tile.y)) {
    G.forecastInfo = { attacker: unit, defender: occupant, fc: forecast(G.battle, unit, occupant) };
  }
  if (!unit.moved && G.reach && G.reach.has(key(tile.x, tile.y))) {
    const node = G.reach.get(key(tile.x, tile.y));
    if (node.cost > 0) { G.pathPreview = node.path; G.pathCost = node.cost; }
  }
}

function endPlayerTurn(defend) {
  const unit = G.current;
  if (!unit || unit.side !== 'player' || unit.acted || G.busy) return;
  if (defend) {
    unit.defending = true;
    floater(unit, 'DEFENDING +3', '#9fd0a8', 16);
    burst(unit.x, unit.y, '#9fd0a8', 10, 70, 2.8);
    sfx.shield();
  }
  unit.acted = true;
  G.canUndo = false;
  delay(defend ? 420 : 160, finishTurn);
}

function undoMove() {
  const unit = G.current;
  if (!unit || !G.canUndo || !G.preMove || G.busy) return;
  unit.x = G.preMove.x; unit.y = G.preMove.y;
  unit.moved = false;
  G.canUndo = false; G.preMove = null;
  G.mode = 'move';
  refreshSelection();
  sfx.cancel();
}

// ---- input ----------------------------------------------------------------------
function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (VIEW_W / rect.width),
    y: (event.clientY - rect.top) * (VIEW_H / rect.height),
  };
}
function inside(px, py, r) { return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h; }

canvas.addEventListener('mousemove', (event) => {
  const p = canvasPos(event);
  const tile = tileFromPixel(p.x, p.y);
  if (tile) { G.cursor = tile; G.keyboardMode = false; updateHover(tile); }
});
canvas.addEventListener('click', (event) => {
  const p = canvasPos(event);
  if (G.paused || G.help) { G.paused = false; G.help = false; return; }
  if (G.screen === 'title') {
    for (const card of titleCards()) {
      if (inside(p.x, p.y, card)) {
        G.campaign = freshCampaign();
        sfx.confirm();
        startBattle(card.mission);
        return;
      }
    }
    return;
  }
  if (G.screen === 'summary' || G.screen === 'victory' || G.screen === 'defeat') {
    if (inside(p.x, p.y, continueButton())) { sfx.confirm(); continueFlow(); }
    return;
  }
  for (const btn of actionButtons(G)) {
    if (btn.enabled && inside(p.x, p.y, btn)) { pressButton(btn.id); return; }
  }
  if (G.canUndo && inside(p.x, p.y, { x: 800, y: 406, w: 150, h: 30 })) { undoMove(); return; }
  const tile = tileFromPixel(p.x, p.y);
  if (tile) clickTile(tile);
});

function pressButton(id) {
  if (id === 'attack') {
    G.mode = G.mode === 'attack' ? 'move' : 'attack';
    sfx.select();
    refreshSelection();
  } else if (id === 'ability') activateAbility();
  else if (id === 'defend') endPlayerTurn(true);
  else if (id === 'wait') endPlayerTurn(false);
}

function cycleTargets() {
  const unit = G.current;
  if (!unit || unit.side !== 'player') return;
  const foes = G.battle.units.filter((u) => u.alive && u.side === 'enemy')
    .sort((a, b) => manhattan(unit.x, unit.y, a.x, a.y) - manhattan(unit.x, unit.y, b.x, b.y));
  if (!foes.length) return;
  const idx = foes.findIndex((f) => G.cursor.x === f.x && G.cursor.y === f.y);
  const next = foes[(idx + 1) % foes.length];
  G.cursor = { x: next.x, y: next.y };
  G.keyboardMode = true;
  updateHover(G.cursor);
  sfx.select();
}

window.addEventListener('keydown', (event) => {
  const k = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(k)) event.preventDefault();
  if (k === 'm') { G.muted = !G.muted; setMuted(G.muted); return; }
  if (k === 'h') { G.help = !G.help; return; }
  if (G.help) { if (k === 'escape') G.help = false; return; }
  if (G.screen === 'title') {
    if (k === 'enter' || k === ' ') {
      G.campaign = freshCampaign();
      sfx.confirm();
      startBattle(0);
    } else if (['1', '2', '3'].includes(k)) {
      G.titleMission = Number(k) - 1;
    }
    return;
  }
  if (G.screen === 'summary' || G.screen === 'victory' || G.screen === 'defeat') {
    if (k === 'enter' || k === ' ') { sfx.confirm(); continueFlow(); }
    return;
  }
  if (k === 'escape') {
    if (G.paused) G.paused = false;
    else if (G.mode === 'ability' || G.mode === 'attack') { G.mode = 'move'; refreshSelection(); }
    else G.paused = true;
    return;
  }
  if (G.paused) return;
  if (k === 'r') { startBattle(G.battle.missionIdx, G.missionStartHp); return; }
  const moves = {
    arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], a: null, arrowright: [1, 0], d: null,
  };
  if (k === 'a') { pressButton('attack'); return; }
  if (k === 'd') { endPlayerTurn(true); return; }
  if (moves[k]) {
    const [dx, dy] = moves[k];
    G.cursor = {
      x: Math.max(0, Math.min(11, G.cursor.x + dx)),
      y: Math.max(0, Math.min(8, G.cursor.y + dy)),
    };
    G.keyboardMode = true;
    updateHover(G.cursor);
    return;
  }
  if (k === 'enter') clickTile(G.cursor);
  else if (k === ' ') endPlayerTurn(false);
  else if (k === 'tab') cycleTargets();
  else if (k === 'q') activateAbility();
  else if (k === 'u') undoMove();
});

// ---- staged screenshot scenes ------------------------------------------------------
function place(battle, kind, x, y, hp = null, side = null) {
  const unit = battle.units.find((u) => u.kind === kind && (!side || u.side === side));
  if (unit) { unit.x = x; unit.y = y; if (hp != null) unit.hp = hp; }
  return unit;
}
function stageQueue(battle, firstKind) {
  const first = battle.units.find((u) => u.kind === firstKind && u.side === 'player');
  const rest = battle.units.filter((u) => u.alive && u.id !== first.id)
    .sort((a, b) => b.spd - a.spd || a.id - b.id);
  battle.queue = [first.id, ...rest.map((u) => u.id)];
  battle.qIndex = 0;
  return first;
}

function stageShot(name) {
  G.busy = false; // frozen tableau: shot mode never ticks animations or AI
  if (name === 'title') {
    G.battle = createBattle(0, seed);
    G.screen = 'title';
    G.current = null;
    return;
  }
  if (name === 'cover') {
    const b = createBattle(1, seed);
    G.battle = b;
    b.round = 3;
    const archer = place(b, 'archer', 4, 4, 21);
    const knight = place(b, 'knight', 4, 3, 29);
    knight.shield = 9;
    place(b, 'mage', 3, 5, 23);
    place(b, 'cleric', 2, 4, 24);
    const rogue = place(b, 'rogue', 5, 5, 19);
    rogue.dashCrit = true;
    const captain = place(b, 'captain', 7, 4, 36);
    const brute = b.units.filter((u) => u.kind === 'brute');
    brute[0].x = 6; brute[0].y = 3; brute[0].hp = 27; brute[0].burn = 2;
    place(b, 'skirmisher', 6, 5, 25);
    place(b, 'cultarcher', 8, 2, 23);
    const cult2 = b.units.filter((u) => u.kind === 'cultarcher')[1];
    cult2.x = 9; cult2.y = 6;
    place(b, 'hexer', 7, 1, 18);
    place(b, 'acolyte', 8, 4, 24);
    b.log = [
      'Round 3 — the ruins choke with ash.',
      'Ser Brannic raises the Shield Wall!',
      'Odessa hurls a Fireball! Ash Brute is burning.',
      'Wren lines up a shot on Vey...',
    ];
    G.current = stageQueue(b, 'archer');
    G.screen = 'battle';
    G.mode = 'move';
    refreshSelection();
    G.hover = { x: captain.x, y: captain.y };
    G.cursor = { x: captain.x, y: captain.y };
    G.inspect = archer;
    G.forecastInfo = { attacker: archer, defender: captain, fc: forecast(b, archer, captain) };
    const node = G.reach.get(key(5, 4));
    if (node) { G.pathPreview = node.path; G.pathCost = node.cost; }
    return;
  }
  if (name === 'ability') {
    const b = createBattle(2, seed);
    G.battle = b;
    b.round = 4;
    const mage = place(b, 'mage', 5, 5, 20);
    const knight = place(b, 'knight', 5, 3, 26);
    knight.shield = 6;
    place(b, 'archer', 3, 3, 22);
    place(b, 'cleric', 4, 4, 27);
    const rogue = place(b, 'rogue', 6, 4, 17);
    rogue.burn = 1;
    const warden = place(b, 'warden', 10, 4, 47);
    const brute = b.units.filter((u) => u.kind === 'brute');
    brute[0].x = 8; brute[0].y = 4; brute[0].hp = 30; brute[0].burn = 2;
    brute[1].x = 9; brute[1].y = 6; brute[1].hp = 33;
    place(b, 'skirmisher', 8, 5, 21);
    place(b, 'hexer', 9, 3, 19);
    place(b, 'acolyte', 11, 4, 24);
    const cults = b.units.filter((u) => u.kind === 'cultarcher');
    cults[0].x = 11; cults[0].y = 1;
    cults[1].x = 10; cults[1].y = 7;
    b.danger = [{
      tiles: [4, 5, 6].flatMap((x) => [3, 4, 5].map((y) => ({ x, y }))),
      timer: 1, sourceId: warden.id, dmg: 13,
    }];
    b.log = [
      'Round 4 — hold the banner circle!',
      'The Warden marks the ground — Cinderfall next turn!',
      'Sister Pell mends Ser Brannic for 15.',
      'Odessa gathers cinders for a Fireball...',
    ];
    G.current = stageQueue(b, 'mage');
    G.screen = 'battle';
    G.mode = 'ability';
    G.hover = { x: 8, y: 4 };
    G.cursor = { x: 8, y: 4 };
    refreshSelection();
    updateAbilityPreview();
    G.inspect = mage;
    G.forecastInfo = {
      attacker: mage, defender: brute[0],
      fc: forecast(b, mage, brute[0]), label: 'Fireball 3×3',
    };
    return;
  }
  if (name === 'victory') {
    const b = createBattle(2, seed);
    G.battle = b;
    b.round = 6;
    place(b, 'knight', 5, 4, 24);
    place(b, 'archer', 3, 3, 19);
    place(b, 'mage', 3, 5, 16);
    place(b, 'cleric', 4, 4, 22);
    place(b, 'rogue', 6, 5, 14);
    for (const u of b.units) if (u.side === 'enemy') { u.alive = false; u.hp = 0; }
    b.phase = 'won';
    b.queue = b.units.filter((u) => u.side === 'player').map((u) => u.id);
    b.qIndex = 0;
    G.campaign = { rounds: 15, kills: 21, deaths: 0, dmgDealt: 486, heals: 74, crits: 9 };
    G.grade = 'S';
    G.screen = 'victory';
    G.current = null;
    G.reach = null; G.rangeSet = null;
  }
}

// ---- main loop -----------------------------------------------------------------------
let lastNow = performance.now();
function frame(now) {
  const dt = Math.min(100, now - lastNow);
  lastNow = now;
  if (!shot) {
    if (!G.paused && !G.help) {
      G.time += dt;
      tickAnims(now);
      for (const f of G.floaters) { f.y -= dt * 0.045; f.life -= dt; }
      G.floaters = G.floaters.filter((f) => f.life > 0);
      for (const p of G.particles) {
        p.x += p.vx * dt / 1000;
        p.y += p.vy * dt / 1000;
        p.vy += 260 * dt / 1000;
        p.life -= dt;
      }
      G.particles = G.particles.filter((p) => p.life > 0);
      for (const fx of G.unitFx.values()) if (fx.flash > 0) fx.flash = Math.max(0, fx.flash - dt / 320);
    }
  }
  draw(ctx, G);
  requestAnimationFrame(frame);
}

if (shot) stageShot(shot);
else say('Banner of Cinders. Press Enter to begin the campaign.');
requestAnimationFrame(frame);
