// Banner of Cinders — static game data: terrain, unit classes, and the
// three campaign missions. Pure data, no behaviour; engine.js reads this.

export const GRID_W = 12;
export const GRID_H = 9;

// Terrain keyed by the character used in mission maps.
// cost: movement points to enter (Infinity = impassable)
// def: damage soaked while standing here; evade: hit-chance penalty for attackers
export const TERRAIN = {
  '.': { name: 'Plains', cost: 1, def: 0, evade: 0 },
  '=': { name: 'Road', cost: 1, def: 0, evade: 0 },
  F: { name: 'Forest', cost: 2, def: 2, evade: 15, cover: true },
  H: { name: 'Hill', cost: 2, def: 1, evade: 5, high: true },
  R: { name: 'Ruins', cost: 2, def: 3, evade: 10, cover: true },
  '~': { name: 'River', cost: Infinity, def: 0, evade: 0 },
  '#': { name: 'Broken wall', cost: Infinity, def: 0, evade: 0 },
  B: { name: 'Banner circle', cost: 1, def: 1, evade: 0 },
};

// Unit classes. minR/maxR = weapon range in Manhattan tiles.
// ability: { name, cd (rounds), kind, blurb } — engine.js resolves each kind.
export const CLASSES = {
  knight: {
    name: 'Knight', title: 'Ser Brannic', hp: 40, atk: 12, def: 5, spd: 5, mov: 4,
    minR: 1, maxR: 1, color: '#3f6fb5', trim: '#d9b45b', weapon: 'sword & shield',
    ability: { name: 'Shield Wall', cd: 3, kind: 'shield', blurb: 'Shield self + adjacent allies for 9' },
  },
  archer: {
    name: 'Archer', title: 'Wren', hp: 28, atk: 11, def: 2, spd: 8, mov: 4,
    minR: 2, maxR: 3, color: '#4d8a4f', trim: '#e8dcc0', weapon: 'longbow',
    ability: { name: 'Piercing Shot', cd: 3, kind: 'pierce', blurb: 'Range 2-4, ignores all defence' },
  },
  mage: {
    name: 'Mage', title: 'Odessa', hp: 26, atk: 13, def: 1, spd: 6, mov: 4,
    minR: 1, maxR: 2, color: '#7a4fa3', trim: '#ffb347', weapon: 'cinder staff',
    ability: { name: 'Fireball', cd: 3, kind: 'fireball', blurb: '3x3 blast at range 3, sets burn' },
  },
  cleric: {
    name: 'Cleric', title: 'Sister Pell', hp: 30, atk: 9, def: 3, spd: 7, mov: 4,
    minR: 1, maxR: 2, color: '#e3dcc8', trim: '#c9a227', weapon: 'dawn mace',
    ability: { name: 'Mend', cd: 2, kind: 'heal', blurb: 'Heal an ally in range 3 for 15' },
  },
  rogue: {
    name: 'Rogue', title: 'Tamsin', hp: 30, atk: 11, def: 2, spd: 10, mov: 6,
    minR: 1, maxR: 1, color: '#37414f', trim: '#c8553d', weapon: 'twin daggers',
    ability: { name: 'Dash', cd: 3, kind: 'dash', blurb: '+4 move now, next hit crits hard' },
  },
  brute: {
    name: 'Brute', title: 'Ash Brute', hp: 34, atk: 11, def: 4, spd: 4, mov: 3,
    minR: 1, maxR: 1, color: '#8a4a3a', trim: '#2e2a26', weapon: 'maul',
    ability: { name: 'Cleave', cd: 3, kind: 'cleave', blurb: 'Hits every adjacent foe' },
  },
  skirmisher: {
    name: 'Skirmisher', title: 'Cinder Skirmisher', hp: 25, atk: 9, def: 2, spd: 9, mov: 5,
    minR: 1, maxR: 1, color: '#a35d2d', trim: '#f0e0c0', weapon: 'short spear',
    ability: { name: 'Lunge', cd: 3, kind: 'dash', blurb: '+3 move, next hit crits' },
  },
  hexer: {
    name: 'Hexer', title: 'Ash Hexer', hp: 23, atk: 11, def: 1, spd: 6, mov: 4,
    minR: 1, maxR: 2, color: '#5d3a6e', trim: '#9fe8c9', weapon: 'hex rod',
    ability: { name: 'Stun Hex', cd: 3, kind: 'stun', blurb: 'Range 3: damage + stun' },
  },
  cultarcher: {
    name: 'Cult Archer', title: 'Cult Archer', hp: 23, atk: 9, def: 1, spd: 7, mov: 4,
    minR: 2, maxR: 3, color: '#6e3a3a', trim: '#d9c9a3', weapon: 'ash bow',
    ability: { name: 'Piercing Shot', cd: 3, kind: 'pierce', blurb: 'Range 2-4, ignores defence' },
  },
  acolyte: {
    name: 'Acolyte', title: 'Cinder Acolyte', hp: 24, atk: 7, def: 2, spd: 7, mov: 4,
    minR: 1, maxR: 2, color: '#7d6a4f', trim: '#ffb347', weapon: 'ember censer',
    ability: { name: 'Mend', cd: 2, kind: 'heal', blurb: 'Heal an ally in range 3 for 9' },
  },
  captain: {
    name: 'Hexmaster', title: 'Vey, the Hexmaster', hp: 38, atk: 12, def: 3, spd: 7, mov: 4,
    minR: 1, maxR: 2, color: '#4a2d63', trim: '#9fe8c9', weapon: 'veinwood rod',
    ability: { name: 'Stun Hex', cd: 2, kind: 'stun', blurb: 'Range 3: damage + stun' },
  },
  warden: {
    name: 'Warden', title: 'The Cinder Warden', hp: 54, atk: 13, def: 5, spd: 6, mov: 3,
    minR: 1, maxR: 2, color: '#33272e', trim: '#ff7a3c', weapon: 'banner-axe',
    ability: { name: 'Cinderfall', cd: 3, kind: 'telegraph', blurb: 'Marks a 3x3 zone; it erupts next turn' },
  },
};

export const PLAYER_SQUAD = ['knight', 'archer', 'mage', 'cleric', 'rogue'];

// Each mission: map rows (12x9), deployment tiles, enemy roster with tiles,
// objective kind: rout | boss | survive (with rounds), and story lines.
export const MISSIONS = [
  {
    name: 'Mission 1 — Ember Ford',
    short: 'Ember Ford',
    objective: 'Rout the ash raiders',
    kind: 'rout',
    intro: 'Raiders hold the ford road. Drive them off the crossing.',
    map: [
      '....F...F...',
      '..F....~~.H.',
      '.....F.~~...',
      '.H...====...',
      '....F==~~.F.',
      '..F...==....',
      '.....F~~..H.',
      '.F......~~..',
      '....H...F...',
    ],
    deploy: [[1, 3], [0, 4], [1, 5], [0, 6], [2, 4]],
    enemies: [
      ['brute', 8, 3], ['skirmisher', 9, 5], ['cultarcher', 10, 2],
      ['hexer', 10, 6], ['skirmisher', 8, 6], ['brute', 10, 4], ['acolyte', 11, 5],
    ],
  },
  {
    name: 'Mission 2 — Ruins of Saint Vey',
    short: 'Saint Vey Ruins',
    objective: 'Defeat Vey, the Hexmaster',
    kind: 'boss',
    intro: 'Vey raised the ash cult in these ruins. Cut off the head.',
    map: [
      '..F..RR...F.',
      '....R##R....',
      '.H...RR..H..',
      '...F....F...',
      '.RR..HH..RR.',
      '...F....F...',
      '..H..RR..H..',
      '....R##R....',
      '.F...RR...F.',
    ],
    deploy: [[1, 4], [0, 3], [1, 5], [0, 5], [2, 4]],
    enemies: [
      ['captain', 9, 4], ['brute', 8, 3],
      ['cultarcher', 10, 2], ['cultarcher', 10, 6], ['hexer', 9, 1],
      ['acolyte', 10, 4], ['skirmisher', 7, 7],
    ],
  },
  {
    name: 'Mission 3 — Bannerfall Keep',
    short: 'Bannerfall Keep',
    objective: 'Hold the banner for 6 rounds — or fell the Warden',
    kind: 'survive',
    rounds: 6,
    intro: 'Plant the banner in the circle and hold until dawn. The Warden comes.',
    map: [
      '.F...##...F.',
      '....#..#....',
      '..F......F..',
      '...RRBBRR...',
      '.H..RBBR..H.',
      '...RRBBRR...',
      '..F......F..',
      '....#..#....',
      '.F...##...F.',
    ],
    deploy: [[5, 4], [3, 3], [3, 5], [4, 4], [6, 5]],
    enemies: [
      ['warden', 10, 4], ['brute', 9, 2], ['brute', 9, 6],
      ['cultarcher', 11, 1], ['cultarcher', 11, 7], ['hexer', 10, 0],
      ['skirmisher', 8, 4], ['acolyte', 11, 4],
    ],
    reinforcements: [
      { round: 3, units: [['skirmisher', 11, 0], ['skirmisher', 11, 8]] },
    ],
  },
];

export const GRADE_LINES = {
  S: 'The banner never touched the ash.',
  A: 'A clean dawn, bought cheap.',
  B: 'Scarred, standing, victorious.',
  C: 'The banner stands. Barely.',
  D: 'Dawn came. That was enough.',
};
