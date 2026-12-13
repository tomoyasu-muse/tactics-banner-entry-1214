// Banner of Cinders — pure battle engine: movement, forecasts, combat
// resolution, initiative queue, status effects, enemy AI planning, and a
// headless auto-battle used by the logic simulator. No DOM, no rendering.
import { CLASSES, GRID_H, GRID_W, MISSIONS, PLAYER_SQUAD, TERRAIN } from './data.js';
import { makeRng } from './random.js';

export const key = (x, y) => x + ',' + y;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
export const inGrid = (x, y) => x >= 0 && y >= 0 && x < GRID_W && y < GRID_H;

let nextId = 1;
export function makeUnit(kind, side, x, y) {
  const c = CLASSES[kind];
  return {
    id: nextId++, kind, side, x, y,
    name: c.title, hp: c.hp, maxHp: c.hp,
    atk: c.atk, def: c.def, spd: c.spd, mov: c.mov,
    minR: c.minR, maxR: c.maxR,
    alive: true, moved: false, acted: false, defending: false,
    shield: 0, burn: 0, stun: 0, cd: 0, dashCrit: false, bonusMov: 0,
    boss: kind === 'warden' || kind === 'captain',
  };
}

export function createBattle(missionIdx, seed, carriedHp = null) {
  const mission = MISSIONS[missionIdx];
  const battle = {
    missionIdx, mission, seed,
    rng: makeRng(seed * 7919 + missionIdx * 104729 + 13),
    units: [], queue: [], qIndex: 0, round: 1,
    phase: 'battle', log: [], danger: [], reinforcementsDone: [],
    stats: { kills: 0, deaths: 0, dmgDealt: 0, dmgTaken: 0, heals: 0, crits: 0 },
  };
  PLAYER_SQUAD.forEach((kind, i) => {
    const [x, y] = mission.deploy[i];
    const u = makeUnit(kind, 'player', x, y);
    if (carriedHp && carriedHp[kind] != null) u.hp = Math.max(1, Math.min(u.maxHp, carriedHp[kind]));
    battle.units.push(u);
  });
  for (const [kind, x, y] of mission.enemies) battle.units.push(makeUnit(kind, 'enemy', x, y));
  battle.queue = initiativeOrder(battle);
  log(battle, mission.objective + '.');
  return battle;
}

// Speed-based initiative: fastest acts first each round, players win ties.
export function initiativeOrder(battle) {
  return battle.units.filter((u) => u.alive)
    .sort((a, b) => b.spd - a.spd || (a.side === b.side ? a.id - b.id : a.side === 'player' ? -1 : 1))
    .map((u) => u.id);
}

export function unitById(battle, id) { return battle.units.find((u) => u.id === id) || null; }
export function unitAt(battle, x, y) {
  return battle.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}
export function currentUnit(battle) {
  while (battle.qIndex < battle.queue.length) {
    const u = unitById(battle, battle.queue[battle.qIndex]);
    if (u && u.alive) return u;
    battle.qIndex++;
  }
  return null;
}
export function terrainAt(battle, x, y) {
  return TERRAIN[battle.mission.map[y][x]] || TERRAIN['.'];
}
export function log(battle, text) {
  battle.log.push(text);
  if (battle.log.length > 40) battle.log.shift();
}

// Dijkstra over terrain costs. Allies can be passed through, enemies block,
// nobody may stop on an occupied tile. Returns Map key -> {x,y,cost,path}.
export function reachableTiles(battle, unit, extraMov = 0) {
  const budget = unit.mov + unit.bonusMov + extraMov;
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    if (best.get(key(cur.x, cur.y)).cost < cur.cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inGrid(nx, ny)) continue;
      const t = terrainAt(battle, nx, ny);
      if (!isFinite(t.cost)) continue;
      const occupant = unitAt(battle, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + t.cost;
      if (cost > budget) continue;
      const k = key(nx, ny);
      if (best.has(k) && best.get(k).cost <= cost) continue;
      const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
      best.set(k, node);
      frontier.push(node);
    }
  }
  // Cannot stop on a tile another unit holds (own start tile stays).
  for (const [k, node] of [...best]) {
    const occ = unitAt(battle, node.x, node.y);
    if (occ && occ.id !== unit.id) best.delete(k);
  }
  return best;
}

// Weapon range from a tile, hill extends ranged weapons by 1.
export function weaponRange(battle, unit, fromX = unit.x, fromY = unit.y) {
  let maxR = unit.maxR;
  if (unit.maxR > 1 && terrainAt(battle, fromX, fromY).high) maxR += 1;
  return { minR: unit.minR, maxR };
}
export function inWeaponRange(battle, unit, tx, ty, fromX = unit.x, fromY = unit.y) {
  const { minR, maxR } = weaponRange(battle, unit, fromX, fromY);
  const d = manhattan(fromX, fromY, tx, ty);
  return d >= minR && d <= maxR;
}
export function rangeTiles(battle, unit, fromX = unit.x, fromY = unit.y) {
  const { minR, maxR } = weaponRange(battle, unit, fromX, fromY);
  const tiles = [];
  for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
    const d = manhattan(fromX, fromY, x, y);
    if (d >= minR && d <= maxR) tiles.push({ x, y });
  }
  return tiles;
}

// Is the target flanked (an ally of the attacker stands beside it)?
export function isFlanked(battle, attacker, defender) {
  return battle.units.some((u) => u.alive && u.side === attacker.side && u.id !== attacker.id
    && manhattan(u.x, u.y, defender.x, defender.y) === 1);
}

// Damage forecast: what the UI shows before committing to an attack.
export function forecast(battle, attacker, defender, opts = {}) {
  const pierce = !!opts.pierce;
  const fromX = opts.fromX ?? attacker.x, fromY = opts.fromY ?? attacker.y;
  const atkTerrain = terrainAt(battle, fromX, fromY);
  const defTerrain = terrainAt(battle, defender.x, defender.y);
  let atk = attacker.atk + (atkTerrain.high ? 2 : 0);
  const flanked = isFlanked(battle, attacker, defender);
  if (flanked && attacker.kind === 'rogue') atk += 3;
  const soak = pierce ? 0 : defender.def + defTerrain.def + (defender.defending ? 3 : 0);
  const base = Math.max(1, atk - soak);
  let hit = 92 - defTerrain.evade - Math.max(0, defender.spd - attacker.spd) * 2;
  if (pierce) hit += 5;
  hit = Math.max(50, Math.min(100, hit));
  let crit = 5 + (attacker.dashCrit ? 40 : 0) + (flanked ? 30 : 0);
  crit = Math.min(85, crit);
  const counter = defender.alive && inWeaponRange(battle, defender, fromX, fromY)
    ? Math.max(1, defender.atk - (pierce ? 0 : attacker.def + atkTerrain.def)) : 0;
  return {
    hit, crit, dmgMin: Math.max(1, base - 2), dmgMax: base + 2, base,
    counter, flanked, kill: base + 2 >= defender.hp + defender.shield,
  };
}

// Apply damage through shield; returns {dealt, shielded, died}.
export function applyDamage(battle, target, amount, sourceSide) {
  let left = amount, shielded = 0;
  if (target.shield > 0) {
    shielded = Math.min(target.shield, left);
    target.shield -= shielded;
    left -= shielded;
  }
  target.hp -= left;
  if (sourceSide === 'player') battle.stats.dmgDealt += amount;
  if (target.side === 'player') battle.stats.dmgTaken += amount;
  let died = false;
  if (target.hp <= 0 && target.alive) {
    target.hp = 0; target.alive = false; died = true;
    if (target.side === 'enemy') battle.stats.kills++;
    else battle.stats.deaths++;
    log(battle, target.name + ' falls!');
  }
  return { dealt: left, shielded, died };
}

// Resolve one attack (with counterattack). Returns an event list the UI
// animates and the simulator just reads.
export function resolveAttack(battle, attacker, defender, opts = {}) {
  const events = [];
  const fc = forecast(battle, attacker, defender, opts);
  const roll = battle.rng.next() * 100;
  if (roll >= fc.hit) {
    events.push({ type: 'miss', attacker: attacker.id, defender: defender.id, why: terrainAt(battle, defender.x, defender.y).cover ? 'cover' : 'evade' });
    log(battle, attacker.name + ' misses ' + defender.name + (events[0].why === 'cover' ? ' — cover!' : '.'));
  } else {
    const crit = battle.rng.next() * 100 < fc.crit;
    let dmg = fc.base + battle.rng.int(-2, 2);
    if (crit) { dmg = Math.round(dmg * 1.6); battle.stats.crits++; }
    dmg = Math.max(1, dmg);
    const res = applyDamage(battle, defender, dmg, attacker.side);
    events.push({ type: 'hit', attacker: attacker.id, defender: defender.id, dmg, crit, ...res });
    log(battle, attacker.name + ' hits ' + defender.name + ' for ' + dmg + (crit ? ' — CRIT!' : '.'));
    if (opts.burn && defender.alive) { defender.burn = Math.max(defender.burn, 2); events.push({ type: 'burn', unit: defender.id }); }
    if (opts.stun && defender.alive) { defender.stun = 1; events.push({ type: 'stun', unit: defender.id }); log(battle, defender.name + ' is stunned!'); }
  }
  attacker.dashCrit = false;
  // Counterattack if the defender survived and can reach the attacker.
  if (defender.alive && attacker.alive && !opts.noCounter
      && inWeaponRange(battle, defender, attacker.x, attacker.y)) {
    const back = forecast(battle, defender, attacker);
    if (battle.rng.next() * 100 < back.hit) {
      const dmg = Math.max(1, Math.round(back.base * 0.7) + battle.rng.int(-1, 1));
      const res = applyDamage(battle, attacker, dmg, defender.side);
      events.push({ type: 'counter', attacker: defender.id, defender: attacker.id, dmg, ...res });
      log(battle, defender.name + ' counters for ' + dmg + '.');
    } else {
      events.push({ type: 'counter-miss', attacker: defender.id, defender: attacker.id });
      log(battle, defender.name + ' counters — miss!');
    }
  }
  checkEnd(battle);
  return events;
}

// Ability resolution. target = unit or tile depending on kind.
export function resolveAbility(battle, unit, target) {
  const kind = CLASSES[unit.kind].ability.kind;
  const events = [];
  unit.cd = CLASSES[unit.kind].ability.cd;
  if (kind === 'shield') {
    for (const u of battle.units) {
      if (u.alive && u.side === unit.side && manhattan(u.x, u.y, unit.x, unit.y) <= 1) {
        u.shield = Math.max(u.shield, 9);
        events.push({ type: 'shield', unit: u.id });
      }
    }
    log(battle, unit.name + ' raises the Shield Wall!');
  } else if (kind === 'dash') {
    unit.bonusMov += unit.side === 'player' ? 4 : 3;
    unit.dashCrit = true;
    unit.moved = false;
    events.push({ type: 'dash', unit: unit.id });
    log(battle, unit.name + ' dashes — next hit crits hard!');
  } else if (kind === 'heal') {
    const amount = unit.side === 'player' ? 15 : 9;
    const healed = Math.min(amount, target.maxHp - target.hp);
    target.hp += healed;
    if (unit.side === 'player') battle.stats.heals += healed;
    events.push({ type: 'heal', unit: target.id, amount: healed });
    log(battle, unit.name + ' mends ' + target.name + ' for ' + healed + '.');
  } else if (kind === 'fireball') {
    events.push({ type: 'fireball', x: target.x, y: target.y });
    for (const u of battle.units) {
      if (!u.alive || Math.abs(u.x - target.x) > 1 || Math.abs(u.y - target.y) > 1) continue;
      if (u.id === unit.id) continue;
      const dmg = Math.max(1, unit.atk + 2 - u.def);
      const res = applyDamage(battle, u, dmg, unit.side);
      if (u.alive && u.side !== unit.side) u.burn = Math.max(u.burn, 2);
      events.push({ type: 'hit', attacker: unit.id, defender: u.id, dmg, ...res });
    }
    log(battle, unit.name + ' hurls a Fireball!');
  } else if (kind === 'pierce') {
    events.push(...resolveAttack(battle, unit, target, { pierce: true }));
  } else if (kind === 'stun') {
    events.push(...resolveAttack(battle, unit, target, { stun: true }));
  } else if (kind === 'cleave') {
    for (const u of battle.units) {
      if (u.alive && u.side !== unit.side && manhattan(u.x, u.y, unit.x, unit.y) === 1) {
        events.push(...resolveAttack(battle, unit, u, { noCounter: true }));
      }
    }
    log(battle, unit.name + ' cleaves in a wide arc!');
  } else if (kind === 'telegraph') {
    const tiles = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (inGrid(target.x + dx, target.y + dy)) tiles.push({ x: target.x + dx, y: target.y + dy });
    }
    battle.danger.push({ tiles, timer: 1, sourceId: unit.id, dmg: 11 });
    events.push({ type: 'telegraph', x: target.x, y: target.y });
    log(battle, 'The Warden marks the ground — Cinderfall next turn!');
  }
  checkEnd(battle);
  return events;
}

// Start-of-turn upkeep: burn ticks, stun skips. Returns events; caller
// checks unit.stunConsumed to skip the turn.
export function beginTurn(battle, unit) {
  const events = [];
  unit.moved = false; unit.acted = false; unit.bonusMov = 0;
  unit.defending = false;
  if (unit.burn > 0 && unit.alive) {
    unit.burn--;
    const res = applyDamage(battle, unit, 3, null);
    events.push({ type: 'burn-tick', unit: unit.id, dmg: 3, ...res });
    log(battle, unit.name + ' burns for 3.');
  }
  unit.stunConsumed = false;
  if (unit.stun > 0 && unit.alive) {
    unit.stun--; unit.stunConsumed = true;
    events.push({ type: 'stun-skip', unit: unit.id });
    log(battle, unit.name + ' is stunned and loses the turn!');
  }
  checkEnd(battle);
  return events;
}

// Advance the queue; on a fresh round tick cooldowns, spawn reinforcements,
// detonate telegraphed zones whose timer expired, and test survival wins.
export function advanceTurn(battle) {
  battle.qIndex++;
  if (battle.phase !== 'battle') return [];
  if (currentUnit(battle)) return [];
  battle.round++;
  battle.qIndex = 0;
  const events = [{ type: 'round', round: battle.round }];
  for (const u of battle.units) if (u.cd > 0) u.cd--;
  const mission = battle.mission;
  if (mission.reinforcements) {
    for (const wave of mission.reinforcements) {
      if (wave.round === battle.round && !battle.reinforcementsDone.includes(wave.round)) {
        battle.reinforcementsDone.push(wave.round);
        for (const [kind, x, y] of wave.units) {
          if (!unitAt(battle, x, y)) {
            const u = makeUnit(kind, 'enemy', x, y);
            battle.units.push(u);
            events.push({ type: 'spawn', unit: u.id });
          }
        }
        log(battle, 'More raiders pour in from the east!');
      }
    }
  }
  battle.queue = initiativeOrder(battle);
  checkEnd(battle);
  return events;
}

// Telegraph zones detonate at the start of the Warden's next turn.
export function detonateDanger(battle, sourceId) {
  const events = [];
  const ready = battle.danger.filter((z) => z.sourceId === sourceId);
  battle.danger = battle.danger.filter((z) => z.sourceId !== sourceId);
  for (const zone of ready) {
    events.push({ type: 'eruption', tiles: zone.tiles });
    for (const t of zone.tiles) {
      const u = unitAt(battle, t.x, t.y);
      if (u && u.side === 'player') {
        const res = applyDamage(battle, u, zone.dmg, 'enemy');
        events.push({ type: 'hit', attacker: sourceId, defender: u.id, dmg: zone.dmg, ...res });
      }
    }
    log(battle, 'Cinderfall erupts!');
  }
  checkEnd(battle);
  return events;
}

export function checkEnd(battle) {
  if (battle.phase !== 'battle') return battle.phase;
  const players = battle.units.filter((u) => u.alive && u.side === 'player');
  const enemies = battle.units.filter((u) => u.alive && u.side === 'enemy');
  if (players.length === 0) { battle.phase = 'lost'; log(battle, 'The banner falls...'); }
  else if (battle.mission.kind === 'rout' && enemies.length === 0) battle.phase = 'won';
  else if (battle.mission.kind === 'boss' && !enemies.some((u) => u.boss)) battle.phase = 'won';
  else if (battle.mission.kind === 'survive'
      && (!enemies.some((u) => u.kind === 'warden') || battle.round > battle.mission.rounds)) {
    battle.phase = 'won';
  }
  if (battle.phase === 'won') log(battle, 'Victory! ' + battle.mission.objective + ' — done.');
  return battle.phase;
}

// ---- AI planning -------------------------------------------------------
// Score every (reachable tile, target) pair; pick the best. Used by enemy
// units in the game and by both sides in the headless simulator.
export function planAiTurn(battle, unit) {
  const foes = battle.units.filter((u) => u.alive && u.side !== unit.side);
  const allies = battle.units.filter((u) => u.alive && u.side === unit.side);
  if (!foes.length) return { type: 'wait' };
  const ability = CLASSES[unit.kind].ability;
  const reach = reachableTiles(battle, unit);

  // Healers mend the most wounded ally they can reach.
  if (ability.kind === 'heal' && unit.cd === 0) {
    const hurt = allies.filter((a) => a.hp < a.maxHp * 0.65)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt) {
      for (const node of reach.values()) {
        if (manhattan(node.x, node.y, hurt.x, hurt.y) <= 3) {
          return { type: 'ability', moveTo: node, target: hurt };
        }
      }
    }
  }
  // Knight shields when allies cluster and danger is near.
  if (ability.kind === 'shield' && unit.cd === 0
      && allies.some((a) => a.id !== unit.id && manhattan(a.x, a.y, unit.x, unit.y) <= 1)
      && foes.some((f) => manhattan(f.x, f.y, unit.x, unit.y) <= 4)) {
    return { type: 'ability', moveTo: null, target: null };
  }
  // Warden telegraphs the densest player cluster every time it is ready.
  if (ability.kind === 'telegraph' && unit.cd === 0) {
    let bestTile = null, bestCount = 1;
    for (const f of foes) {
      const count = foes.filter((o) => Math.abs(o.x - f.x) <= 1 && Math.abs(o.y - f.y) <= 1).length;
      if (count > bestCount) { bestCount = count; bestTile = { x: f.x, y: f.y }; }
    }
    if (bestTile && manhattan(unit.x, unit.y, bestTile.x, bestTile.y) <= 6) {
      return { type: 'ability', moveTo: null, target: bestTile };
    }
  }
  // Mage fireballs a cluster of 2+ foes.
  if (ability.kind === 'fireball' && unit.cd === 0) {
    for (const node of reach.values()) {
      for (const f of foes) {
        if (manhattan(node.x, node.y, f.x, f.y) > 3) continue;
        const caught = foes.filter((o) => Math.abs(o.x - f.x) <= 1 && Math.abs(o.y - f.y) <= 1).length;
        const friends = allies.filter((o) => o.id !== unit.id && Math.abs(o.x - f.x) <= 1 && Math.abs(o.y - f.y) <= 1).length;
        if (caught >= 2 && friends === 0) return { type: 'ability', moveTo: node, target: { x: f.x, y: f.y } };
      }
    }
  }

  // Best attack from any reachable tile.
  let best = null;
  for (const node of reach.values()) {
    const terr = terrainAt(battle, node.x, node.y);
    for (const foe of foes) {
      if (!inWeaponRange(battle, unit, foe.x, foe.y, node.x, node.y)) continue;
      const fc = forecast(battle, unit, foe, { fromX: node.x, fromY: node.y });
      let score = fc.base * (fc.hit / 100) + terr.def * 1.5 + (terr.high && unit.maxR > 1 ? 2 : 0);
      if (fc.kill) score += 14;
      if (foe.boss) score += unit.side === 'player' ? 9 : 3;
      score -= fc.counter * 0.45;
      // Prefer not to stand in a telegraphed zone.
      if (unit.side === 'player' && battle.danger.some((z) => z.tiles.some((t) => t.x === node.x && t.y === node.y))) score -= 16;
      if (!best || score > best.score) best = { type: 'attack', moveTo: node, target: foe, score };
    }
  }
  if (best) {
    // Hexers/captains spend Stun Hex on a healthy target when ready.
    if (ability.kind === 'stun' && unit.cd === 0 && best.target.hp > 10
        && manhattan(best.moveTo.x, best.moveTo.y, best.target.x, best.target.y) <= 3) {
      return { type: 'ability', moveTo: best.moveTo, target: best.target };
    }
    if (ability.kind === 'pierce' && unit.cd === 0 && best.target.def >= 4) {
      return { type: 'ability', moveTo: best.moveTo, target: best.target };
    }
    if (ability.kind === 'cleave' && unit.cd === 0) {
      const adjacent = foes.filter((f) => manhattan(f.x, f.y, best.moveTo.x, best.moveTo.y) === 1).length;
      if (adjacent >= 2) return { type: 'ability', moveTo: best.moveTo, target: null };
    }
    return best;
  }

  // No attack available: close on the nearest foe, preferring cover, and
  // step out of telegraphed zones. Dash first if it would help reach.
  let bestMove = null;
  for (const node of reach.values()) {
    const nearest = Math.min(...foes.map((f) => manhattan(node.x, node.y, f.x, f.y)));
    const terr = terrainAt(battle, node.x, node.y);
    let score = -nearest * 3 + terr.def * 1.2 + (terr.cover ? 1 : 0);
    if (unit.side === 'player' && battle.danger.some((z) => z.tiles.some((t) => t.x === node.x && t.y === node.y))) score -= 20;
    if (unit.maxR > 1 && nearest >= unit.minR) score += 2; // ranged units keep distance
    if (!bestMove || score > bestMove.score) bestMove = { type: 'move', moveTo: node, score };
  }
  if (ability.kind === 'dash' && unit.cd === 0 && bestMove
      && Math.min(...foes.map((f) => manhattan(bestMove.moveTo.x, bestMove.moveTo.y, f.x, f.y))) > unit.maxR) {
    return { type: 'ability', moveTo: null, target: null, thenReplan: true };
  }
  return bestMove || { type: 'wait' };
}

// Execute an AI plan instantly (simulator + enemy turns share the rules).
export function executePlan(battle, unit, plan) {
  const events = [];
  if (plan.moveTo && (plan.moveTo.x !== unit.x || plan.moveTo.y !== unit.y)) {
    unit.x = plan.moveTo.x; unit.y = plan.moveTo.y; unit.moved = true;
    events.push({ type: 'move', unit: unit.id, path: plan.moveTo.path });
  }
  if (plan.type === 'attack' && plan.target && plan.target.alive) {
    events.push(...resolveAttack(battle, unit, plan.target));
  } else if (plan.type === 'ability') {
    events.push(...resolveAbility(battle, unit, plan.target));
    if (plan.thenReplan && battle.phase === 'battle' && unit.alive) {
      events.push(...executePlan(battle, unit, planAiTurn(battle, unit)));
    }
  } else if (plan.type === 'wait') {
    unit.defending = true;
  }
  unit.acted = true;
  return events;
}

// Full headless battle: both sides AI-driven. Proves missions terminate.
export function autoBattle(missionIdx, seed, maxRounds = 60) {
  const battle = createBattle(missionIdx, seed);
  let guard = 0;
  while (battle.phase === 'battle' && battle.round <= maxRounds && guard++ < 4000) {
    const unit = currentUnit(battle);
    if (!unit) { advanceTurn(battle); continue; }
    if (unit.kind === 'warden') detonateDanger(battle, unit.id);
    if (battle.phase !== 'battle') break;
    const events = beginTurn(battle, unit);
    if (unit.alive && !unit.stunConsumed && battle.phase === 'battle') {
      executePlan(battle, unit, planAiTurn(battle, unit));
    }
    if (battle.phase === 'battle') advanceTurn(battle);
    void events;
  }
  return battle;
}

// Campaign grade from total rounds, deaths, and surviving HP fraction.
export function campaignGrade(totalRounds, deaths, hpFraction) {
  const score = 100 - Math.max(0, totalRounds - 14) * 2 - deaths * 12 + Math.round(hpFraction * 10);
  if (score >= 95) return 'S';
  if (score >= 82) return 'A';
  if (score >= 66) return 'B';
  if (score >= 48) return 'C';
  return 'D';
}
