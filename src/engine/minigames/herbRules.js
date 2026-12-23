// The night search for the silver St John's wort, "Stříbrná třezalka" (D50): the rules, pure, shared by the game
// (herbSearch.js draws the state and feeds the pointer and the keys) and the node checks (tests/herbRules.test.mjs plays
// it). No Pixi, no DOM.
//
// A forest of 3200 × 1800 ground px seen isometrically (isoGrid.js, the víly ditch's projection): 16 clearings, Soňa's
// fire on the start one in the middle, three silver herbs on three of the others and will-o'-the-wisps (bludičky) on
// some more. Bezzubka with Róza and Soňa flies over it at night: a light circle round her shows the ground, the herbs
// glint and the wisps glow from afar (they look alike), flying into a wisp dazes her for a moment, Čenichej shows an
// arrow to the nearest herb for a moment and then recharges. Three herbs found before dawn wins. The forest is
// generated from a seed by five rules (generate), so every forest of a level is about as hard and can be won.
// Every distance, speed and radius here is in ground px; the drawing's game px are the projection's (ALTITUDE etc.).
import { isPlainObject } from './configRules.js';
import { createIso } from './isoGrid.js';

export const STEP = 1 / 60; // the rules' step (advance() splits a frame into these)
export const VIEW_HEIGHT = 600; // game px: the view is at least 800 × 600 game px on every screen
export const VIEW_MIN_WIDTH = 800;
export const LEVELS = ['easy', 'normal', 'hard'];
const MAX_CANDIDATES = 2000; // counted, never timed: the same seed gives the same forest on every device
/** The herb as drawn (game px, standing on its ground point) and its glint's and burst's height above the ground. */
export const HERB = { w: 40, h: 44, glintUp: 20 };
export const ALTITUDE = 48; // game px the dragon flies above its shadow (just over a herb's height)
export const STAY_RADIUS = 48; // ground px: a press with its ground point this near the shadow means "stay"
export const SNAP_ALPHA = 0.5; // a glint, a glow or a glade copy snaps a press only at this alpha or more
export const SNAP = { game: 30, css: 22 }; // a press snaps within the larger of these (the balance players use the game px)
const GLADE_ALPHA = 0.3; // the moonlit copy of an unsearched glade
export const LIGHT_EDGE = 20; // ground px: the light's soft edge (and the glade range's fade)
const WORLD = { width: 3200, height: 1800 };
/** The 2:1 projection of the ground (isoGrid's, tileW √2, the origin at the top: toScreen and toGround are linear, so
 *  they turn vectors too): x = (x − y)/√2, y = (x + y)/(2√2). A ground circle of radius r is a screen ellipse r × r/2. */
export const ISO = createIso({ tileW: Math.SQRT2, top: { x: 0, y: 0 } });
/** Which sound plays for each event (each a key of DEFAULTS.sounds). */
export const EVENT_SOUNDS = { sniff: 'sniff', found: 'found', daze: 'daze', dawn: 'dawn' };

// The forest's shape and the timings that make the tour window: not config (the fallback is built to fit them; changing
// them is a code change, as the ditch's board size).
const FIXED = {
  clearings: 16, // the start (Soňa's fire) included
  clearingGap: 380, // between clearing centres at least
  clearingRadius: [70, 110],
  startRadius: 90,
  edgeMargin: 160, // from the world's edge
  herbFromStart: 700, // beyond any glint at the start
  herbApart: 700, // two are never found at once
  tourWindow: [3000, 3600], // the shortest open path start → the three herbs, every level (the comparable difficulty)
  onWay: 220, // a wisp "on the way": within this of a shortest tour
  wispFromStart: 450,
  relocateFromHerb: 500, // a dazing wisp moves at least this far from every unfound herb
  wispDrift: 45, // its loop round its clearing
  wispDriftSpeed: 0.9, // rad/s
  dazeRadius: 45, // the confused loop
  dazeTurns: 1.2,
  dragonMargin: 70, // the dragon stays this far inside the world
  winHold: 1.2, // the last burst seen before the result
  dawnHold: 1.8, // the dawn seen before a lost round ends
  quietEnd: 1.5, // ... and then only after this long without a tap, click or key (D46's rule: a child tapping on through
  quietMax: 15, //    the dawn never lands on the lose screen's choices), at most this long after the dawn
};

const ART = 'assets/minigames/herb-search/';
// The trees' pictures, tree1 … tree11 (scripts/cropHerbSprites.mjs's TREES, tree_<kind><n>.png in this order: the node
// test ties the two): the early-medieval Central European forest's species, each its own silhouette (Sára: "not all the
// same"), mixed by the seed (placeTrees).
const TREE_KINDS = ['oak', 'oak', 'beech', 'beech', 'linden', 'spruce', 'spruce', 'pine', 'birch', 'birch', 'alder'];
/** The dragon's two strips (dragonFront flying towards the camera, dragonBack away; both facing left, mirrored for the
 *  right-hand facings): `frames` each of `cell` strip px, the body centre at `anchor` in a cell, frame 1's level wingspan
 *  `wingspan` strip px, drawn at `scale` game px per strip px (120 game px), `stay` the art's hover box round the body in
 *  game px [x0, y0, x1, y1] (every frame of both sets: a finger there makes her hover); they flap at `fps` flying and
 *  `hoverFps` hovering. `cell`, `anchor`, `stay` and `scale` are what scripts/cropHerbSprites.mjs prints, `wingspan` its
 *  WINGSPAN (tests/herbRules.test.mjs checks them). */
export const DRAGON_ART = { frames: 6, cell: [260, 193], anchor: [119, 109], stay: [-69, -53, 69, 40], scale: 0.5, wingspan: 240, fps: 10, hoverFps: 6 };

export const DEFAULTS = {
  // The levels (per level, or one number for every level in a story config).
  time: { easy: 64, normal: 45, hard: 37 }, // s till dawn
  wisps: { easy: 4, normal: 6, hard: 8 },
  wispsOnWay: { easy: 1, normal: 2, hard: 3 },
  lightRadius: { easy: 190, normal: 165, hard: 145 },
  glintRange: { easy: 400, normal: 340, hard: 280 },
  gladeRange: 400, // the moonlit glades show up to here (faded over its last LIGHT_EDGE)
  sniff: { show: 1.0, cooldown: { easy: 7, normal: 10, hard: 15 } },
  daze: { easy: 1.2, normal: 1.6, hard: 2.0 }, // s confused (Sára: "ne moc dlouho")
  immune: 1.0, // s after a daze
  speed: 260, // ground px/s
  accel: 1100, // ground px/s²
  arrive: 70, // a released target: slows down within this of it
  pickRadius: 48, // the shadow this near a herb: Soňa picks it
  wispHit: 40, // the shadow this near a wisp: dazed
  seed: null, // a whole number plays that forest (the checks); else a new one every round
  sizes: { clearing: 2.4 }, // a glade's drawn width in its radii
  // The art (scripts/cropHerbSprites.mjs, D52; null in a config: that picture's placeholder): the floor, the trees in
  // TREE.kinds' order, the glades, the herb and the dragon's two strips (DRAGON_ART).
  assets: {
    floor: `${ART}floor.jpg`,
    ...Object.fromEntries(TREE_KINDS.map((_, i) => [`tree${i + 1}`, `${ART}tree${i + 1}.png`])),
    clearing1: `${ART}clearing1.png`, clearing2: `${ART}clearing2.png`, clearing3: `${ART}clearing3.png`,
    clearingStart: `${ART}clearing_start.png`, herb: `${ART}herb.png`,
    dragonFront: `${ART}dragon_front.png`, dragonBack: `${ART}dragon_back.png`,
  },
  // Sára's picks (D54), built by scripts/build-herb-sfx.sh; null in a config: silent.
  sounds: { sniff: `${ART}sfx/sniff.mp3`, found: `${ART}sfx/found.mp3`, daze: `${ART}sfx/daze.mp3`, dawn: `${ART}sfx/dawn.mp3` },
};

// ---------------------------------------------------------------- config ---

// normalize's ranges (the play-test page's floors read normalize itself). glintRange, gladeRange and accel have only a
// cap here: their lower ends are other values (lightRadius, lightRadius + 80, 3 × speed).
export const RANGES = {
  time: [30, 300], wisps: [0, 10], wispsOnWay: [0, 3], lightRadius: [80, 320], sniffShow: [0.3, 5], sniffCooldown: [0, 30],
  daze: [0.3, 2], immune: [0, 1], speed: [100, 600], pickRadius: [20, 120], wispHit: [10, 60], arrive: [20, 120],
  glintMax: 400, gladeMax: 400, accelMax: 5000,
};
const own = (o, key) => (isPlainObject(o) && Object.hasOwn(o, key) ? o[key] : undefined);
/** A per-level key: a number means every level, else the level's entry of an object keyed by level. */
const byLevel = (raw, level) => (typeof raw === 'number' ? raw : own(raw, level));
const num = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const int = (v, lo, hi, fallback) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : fallback);

/** The lowest `time` every forest can be won in (measured at the ranges' corners, the test checks it). */
const timeFloor = (c) => Math.max(RANGES.time[0], (1.3 * FIXED.tourWindow[1]) / c.speed + c.wispsOnWay * (c.daze + c.immune) + 3);

/** The story's (or the play-test page's) config for `difficulty`, every value checked: typos fall back to the default,
 *  numbers are clamped into their ranges (several against each other, so no config makes a forest unwinnable). */
export function normalize(config = {}, difficulty = 'normal') {
  const level = LEVELS.includes(difficulty) ? difficulty : 'normal';
  const c = isPlainObject(config) ? config : {};
  const d = DEFAULTS;
  const R = RANGES;
  const pick = (key, range, fallback) => num(own(c, key), ...range, fallback);
  const pickLevel = (raw, range, table) => num(byLevel(raw, level), ...range, table[level]);
  const speed = pick('speed', R.speed, d.speed);
  const accel = num(own(c, 'accel'), 3 * speed, R.accelMax, Math.max(d.accel, 3 * speed));
  const daze = pickLevel(own(c, 'daze'), R.daze, d.daze);
  const immune = pick('immune', R.immune, d.immune);
  const wisps = int(byLevel(own(c, 'wisps'), level), ...R.wisps, d.wisps[level]);
  const onWayRaw = int(byLevel(own(c, 'wispsOnWay'), level), ...R.wispsOnWay, d.wispsOnWay[level]);
  const wispsOnWay = Math.min(onWayRaw, wisps);
  const lightRadius = pickLevel(own(c, 'lightRadius'), R.lightRadius, d.lightRadius);
  const glintRange = num(byLevel(own(c, 'glintRange'), level), lightRadius, R.glintMax, Math.max(lightRadius, d.glintRange[level]));
  const gladeRange = num(own(c, 'gladeRange'), lightRadius + 80, R.gladeMax, Math.max(lightRadius + 80, d.gladeRange));
  const floor = timeFloor({ speed, wispsOnWay, daze, immune });
  const time = num(byLevel(own(c, 'time'), level), floor, R.time[1], Math.max(floor, d.time[level]));
  const sniff = own(c, 'sniff');
  const strings = (defaults, raw, test) => {
    const out = { ...defaults };
    for (const key of Object.keys(out)) if (Object.hasOwn(isPlainObject(raw) ? raw : {}, key) && test(raw[key])) out[key] = raw[key];
    return out;
  };
  const clearingSize = own(own(c, 'sizes'), 'clearing');
  const seed = own(c, 'seed');
  return {
    level,
    world: WORLD,
    ...FIXED,
    time,
    wisps,
    wispsOnWay,
    lightRadius,
    glintRange,
    gladeRange,
    sniffShow: num(own(sniff, 'show'), ...R.sniffShow, d.sniff.show),
    sniffCooldown: num(byLevel(own(sniff, 'cooldown'), level), ...R.sniffCooldown, d.sniff.cooldown[level]),
    daze,
    immune,
    speed,
    accel,
    arrive: pick('arrive', R.arrive, d.arrive),
    pickRadius: pick('pickRadius', R.pickRadius, d.pickRadius),
    wispHit: pick('wispHit', R.wispHit, d.wispHit),
    seed: Number.isInteger(seed) ? seed >>> 0 : null,
    sizes: { clearing: Number.isFinite(clearingSize) && clearingSize > 0 ? Math.min(clearingSize, 4 * d.sizes.clearing) : d.sizes.clearing },
    assets: strings(d.assets, own(c, 'assets'), (v) => typeof v === 'string' || v === null), // null: the placeholder
    sounds: strings(d.sounds, own(c, 'sounds'), () => true),
  };
}

// ------------------------------------------------------------- the forest ---

/** mulberry32: a seeded random number generator (the same seed, the same numbers on every device). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2); // not Math.hypot: several times slower in V8
/** Every order of n points (the herbs' 3, or fewer left: the checks' optimal player). */
function permutations(n) {
  if (n <= 1) return [[0].slice(0, n)];
  const out = [];
  for (const p of permutations(n - 1)) for (let i = 0; i <= p.length; i += 1) out.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return out;
}
const PERMS = permutations(3);

/** The shortest open path from `start` through `points` (any order): { length, order }. */
export function shortestTour(start, points) {
  let best = { length: Infinity, order: null };
  for (const p of points.length === 3 ? PERMS : permutations(points.length)) {
    let length = 0;
    let at = start;
    for (const i of p) { length += dist(at, points[i]); at = points[i]; }
    if (length < best.length) best = { length, order: p };
  }
  return best;
}

/** The distance from p to the segment ab. */
function segDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = dx * dx + dy * dy;
  const k = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
  return dist(p, { x: a.x + k * dx, y: a.y + k * dy });
}

function shuffle(a, r) {
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
}

/** The clearings within `cfg.onWay` of the shortest tour's segments (the wisps a straight flier meets). */
export function onWayOf(cfg, forest, indices) {
  const herbPts = forest.herbs.map((i) => forest.clearings[i]);
  const tour = shortestTour(forest.start, herbPts);
  const path = [forest.start, ...tour.order.map((i) => herbPts[i])];
  return indices.filter((i) => path.slice(1).some((p, k) => segDist(forest.clearings[i], path[k], p) <= cfg.onWay));
}

/** One candidate forest, or { fail } with the rule that failed. */
function candidate(cfg, r) {
  const { width: W, height: H } = cfg.world;
  const start = { x: W / 2, y: H / 2 };
  const clearings = [{ ...start, r: cfg.startRadius, start: true }];
  // 1. The clearings: darts, at least clearingGap apart and edgeMargin inside.
  for (let tries = 0; clearings.length < cfg.clearings && tries < 3000; tries += 1) {
    const p = { x: cfg.edgeMargin + r() * (W - 2 * cfg.edgeMargin), y: cfg.edgeMargin + r() * (H - 2 * cfg.edgeMargin) };
    if (clearings.every((c) => dist(c, p) >= cfg.clearingGap)) {
      clearings.push({ ...p, r: cfg.clearingRadius[0] + r() * (cfg.clearingRadius[1] - cfg.clearingRadius[0]), start: false });
    }
  }
  if (clearings.length < cfg.clearings) return { fail: 'clearings' };
  // 2. The herbs: a random triple far from the start and from each other.
  const far = clearings.map((_, i) => i).filter((i) => i > 0 && dist(clearings[i], start) >= cfg.herbFromStart);
  shuffle(far, r);
  let herbs = null;
  outer: for (let a = 0; a < far.length; a += 1) {
    for (let b = a + 1; b < far.length; b += 1) {
      if (dist(clearings[far[a]], clearings[far[b]]) < cfg.herbApart) continue;
      for (let c = b + 1; c < far.length; c += 1) {
        if (dist(clearings[far[a]], clearings[far[c]]) < cfg.herbApart || dist(clearings[far[b]], clearings[far[c]]) < cfg.herbApart) continue;
        herbs = [far[a], far[b], far[c]];
        break outer;
      }
    }
  }
  if (!herbs) return { fail: 'herbs' };
  // 3. The tour window.
  const tour = shortestTour(start, herbs.map((i) => clearings[i])).length;
  if (tour < cfg.tourWindow[0] || tour > cfg.tourWindow[1]) return { fail: 'tour' };
  // 4. The wisps: on free clearings away from the start (every clearing is ≥ clearingGap from every herb by rule 1),
  //    at least wispsOnWay of them on the way.
  const free = clearings.map((_, i) => i).filter((i) => i > 0 && !herbs.includes(i) && dist(clearings[i], start) >= cfg.wispFromStart);
  if (free.length < cfg.wisps) return { fail: 'wispRoom' };
  const near = onWayOf(cfg, { start, clearings, herbs }, free);
  if (near.length < cfg.wispsOnWay) return { fail: 'onWay' };
  shuffle(near, r);
  const wisps = near.slice(0, cfg.wispsOnWay);
  const rest = free.filter((i) => !wisps.includes(i));
  shuffle(rest, r);
  wisps.push(...rest.slice(0, Math.max(0, cfg.wisps - wisps.length)));
  return { start, clearings, herbs, wisps };
}

/** The forest for a seed: the first candidate that keeps every rule, else the constructed fallback (a warning). */
export function generate(cfg, seed, { maxCandidates = MAX_CANDIDATES } = {}) {
  const r = rng(seed);
  for (let n = 1; n <= maxCandidates; n += 1) {
    const f = candidate(cfg, r);
    if (!f.fail) return { ...f, seed, candidates: n, fallback: false };
  }
  console.warn(`Třezalka: no forest in ${maxCandidates} candidates for seed ${seed}: the constructed one`);
  return { ...fallback(cfg, seed), seed, candidates: maxCandidates, fallback: true };
}

// The constructed forest: every rule kept for every wisps 0–10 and wispsOnWay 0–3 (the test checks it). The start in
// the centre, the three herbs, then the free clearings, the three on the shortest tour first.
const FALLBACK = [[1600, 900], [900, 450], [2350, 500], [1700, 1620], [2150, 900], [1350, 460], [2100, 1300], [600, 1000],
  [400, 400], [2900, 400], [2800, 1100], [2650, 1580], [1000, 1500], [500, 1550], [1900, 250], [1250, 1150]];
/** The constructed forest, mirrored by the seed round the world's centre (every distance and so every rule kept), so a
 *  run of fallback rounds doesn't replay one forest. */
export function fallback(cfg, seed = 0) {
  const { width: W, height: H } = cfg.world;
  const mx = (seed & 1) !== 0;
  const my = (seed & 2) !== 0;
  const clearings = FALLBACK.map(([x, y], i) => ({ x: mx ? W - x : x, y: my ? H - y : y, r: i ? 90 : cfg.startRadius, start: i === 0 }));
  const herbs = [1, 2, 3];
  const free = clearings.map((_, i) => i).slice(4);
  const start = { x: clearings[0].x, y: clearings[0].y };
  return { start, clearings, herbs, wisps: free.slice(0, cfg.wisps) };
}

// --------------------------------------------------------------- the trees ---

// A tree's sprite box in game px (its trunk's foot at the bottom centre) and the herb-sized box kept free at every
// clearing's centre (the herb with 10 game px a side, its height and its glint's star above it, 8 below its foot; the
// same at every clearing, so the gaps don't tell where the herbs are).
export const TREE = { w: 110, h: 150, spacing: 85, jitter: 30, kinds: TREE_KINDS, variants: TREE_KINDS.length };
const LINDEN = TREE_KINDS.indexOf('linden');
const PROTECTED = { halfW: HERB.w / 2 + 10, up: HERB.h + 11, down: 8 };
/** A clearing's protected screen box (game px, before the camera). */
export function protectedBox(c) {
  const s = ISO.toScreen(c.x, c.y);
  return { x0: s.x - PROTECTED.halfW, x1: s.x + PROTECTED.halfW, y0: s.y - PROTECTED.up, y1: s.y + PROTECTED.down, depth: c.x + c.y };
}
/** A tree's sprite box (game px). */
export function treeBox(t) {
  const s = ISO.toScreen(t.x, t.y);
  return { x0: s.x - TREE.w / 2, x1: s.x + TREE.w / 2, y0: s.y - TREE.h, y1: s.y };
}
/** The forest's trees (decoration): a jittered grid, never on a clearing, never in front of a clearing's protected box;
 *  and the old linden at the back rim of the start (Soňa's fire, `les_sona_slib`). */
export function placeTrees(forest, seed) {
  const world = WORLD;
  const r = rng(seed ^ 0x9e3779b9);
  const trees = [];
  const boxes = forest.clearings.map(protectedBox);
  for (let gx = 0; gx <= world.width; gx += TREE.spacing) {
    for (let gy = 0; gy <= world.height; gy += TREE.spacing) {
      const x = gx + (r() * 2 - 1) * TREE.jitter;
      const y = gy + (r() * 2 - 1) * TREE.jitter;
      const variant = Math.floor(r() * TREE.variants);
      if (x < 0 || y < 0 || x > world.width || y > world.height) continue;
      if (forest.clearings.some((c) => dist(c, { x, y }) < c.r + 25)) continue;
      const b = treeBox({ x, y });
      if (boxes.some((p) => x + y > p.depth && b.x0 < p.x1 && b.x1 > p.x0 && b.y0 < p.y1 && b.y1 > p.y0)) continue;
      trees.push({ x, y, variant });
    }
  }
  const s = forest.clearings[0];
  trees.push({ x: s.x - s.r * Math.SQRT1_2, y: s.y - s.r * Math.SQRT1_2, variant: LINDEN, linden: true }); // behind the glade
  return trees;
}

// ------------------------------------------------------------------ the round ---

export function createState(cfg, forest, rand = Math.random) {
  const state = {
    cfg,
    forest,
    rand,
    t: 0,
    dragon: { x: forest.start.x, y: forest.start.y, vx: 0, vy: 0, dazedUntil: 0, immuneUntil: 0, dazeAngle: 0, cx: 0, cy: 0, leftWisps: true, dazeCleared: true },
    herbs: forest.herbs.map((i) => ({ clearing: i, x: forest.clearings[i].x, y: forest.clearings[i].y, found: false })),
    wisps: forest.wisps.map((i, k) => ({ clearing: i, phase: k * 1.7, x: 0, y: 0 })),
    found: 0,
    searched: new Set(),
    sniffUntil: -1,
    sniffReadyAt: 0,
    dazes: 0,
    sniffs: 0,
    relocFallbacks: 0,
    outcome: null,
    decidedAt: null,
    endAt: null,
    events: [],
  };
  for (const w of state.wisps) moveWisp(state, w);
  markSearched(state);
  return state;
}

/** A wisp's place now: a slow loop round its clearing. */
function wispPos(state, w) {
  const { t } = state;
  const c = state.forest.clearings[w.clearing];
  const a = w.phase + t * state.cfg.wispDriftSpeed;
  return { x: c.x + Math.cos(a) * state.cfg.wispDrift, y: c.y + Math.sin(a * 1.3) * state.cfg.wispDrift * 0.7 };
}

function moveWisp(state, w) {
  const p = wispPos(state, w);
  w.x = p.x;
  w.y = p.y;
}

/** The light's alpha at ground distance d from the dragon: 1 within lightRadius − LIGHT_EDGE, 0 from lightRadius. */
export const lightAlpha = (cfg, d) => Math.max(0, Math.min(1, (cfg.lightRadius - d) / LIGHT_EDGE));
/** A glint's (or a wisp's glow's) alpha: full within half glintRange, nothing from glintRange. */
export const glintAlpha = (state, p) => Math.max(0, Math.min(1, 2 - (2 * dist(state.dragon, p)) / state.cfg.glintRange));
/** A wisp near enough to have turned greenish gold. */
export const wispGold = (state, w) => dist(state.dragon, w) <= 0.75 * state.cfg.glintRange;
/** A glade's moonlit copy's fade (0–1): 0 once searched or inside the light, full within gladeRange − LIGHT_EDGE. */
export function gladeFade(state, i) {
  if (state.searched.has(i)) return 0;
  const d = dist(state.dragon, state.forest.clearings[i]);
  if (d <= state.cfg.lightRadius) return 0;
  return Math.max(0, Math.min(1, (state.cfg.gladeRange - d) / LIGHT_EDGE));
}
export const gladeAlpha = (state, i) => GLADE_ALPHA * gladeFade(state, i);
export const canSniff = (s) => !s.outcome && s.t >= s.sniffReadyAt && s.t >= s.dragon.dazedUntil;
export const dazed = (s) => s.t < s.dragon.dazedUntil;

/** The nearest herb not yet found (the sniff's arrow points at it), or null. */
export function nearestHerb(state) {
  let best = null;
  for (const h of state.herbs) if (!h.found && (!best || dist(h, state.dragon) < dist(best, state.dragon))) best = h;
  return best;
}
const HEAT = { far: 1500, near: 300 }; // ground px: the arrow blue from far, orange-red from near
/** The arrow's warmth: 0 at HEAT.far or farther from the nearest unfound herb, 1 at HEAT.near or nearer. */
export function heat(state) {
  const h = nearestHerb(state);
  return h ? Math.max(0, Math.min(1, (HEAT.far - dist(h, state.dragon)) / (HEAT.far - HEAT.near))) : 0;
}

function markSearched(state) {
  const { clearings } = state.forest;
  for (let i = 0; i < clearings.length; i += 1) {
    if (!state.searched.has(i) && dist(clearings[i], state.dragon) <= state.cfg.lightRadius) state.searched.add(i);
  }
}

/**
 * One step of the round. input: { target: {x, y} | null (a ground point to fly to), held (a held finger: no arrive
 * slowing), dir: {x, y} | null (the keys' ground direction, over the target), sniff (a press) }.
 * Events (state.events, cleared each step): sniff, found { herb }, daze, and dawn or win once, on the deciding step.
 */
export function step(state, dt, input = {}) {
  const { cfg } = state;
  state.events = [];
  const ev = (type, extra = {}) => state.events.push({ type, t: state.t, ...extra });
  state.t += dt;
  const { t } = state;
  const d = state.dragon;
  const decided = state.outcome !== null;
  for (const w of state.wisps) moveWisp(state, w);

  if (input.sniff && canSniff(state)) {
    state.sniffUntil = t + cfg.sniffShow;
    state.sniffReadyAt = t + cfg.sniffCooldown;
    state.sniffs += 1;
    ev('sniff');
  }

  const { width: W, height: H } = cfg.world;
  const m = cfg.dragonMargin;
  if (t < d.dazedUntil) { // confused: loops round where it was dazed, input ignored
    d.dazeAngle += ((2 * Math.PI * cfg.dazeTurns) / cfg.daze) * dt;
    const nx = d.cx + Math.cos(d.dazeAngle) * cfg.dazeRadius;
    const ny = d.cy + Math.sin(d.dazeAngle) * cfg.dazeRadius;
    d.vx = (nx - d.x) / dt;
    d.vy = (ny - d.y) / dt;
    d.x = nx;
    d.y = ny;
  } else {
    if (!d.dazeCleared) { // the loop's speed isn't carried out past the speed cap
      d.vx = 0;
      d.vy = 0;
      d.dazeCleared = true;
    }
    let wx = 0;
    let wy = 0;
    if (!decided && input.dir && (input.dir.x || input.dir.y)) {
      const n = Math.sqrt(input.dir.x * input.dir.x + input.dir.y * input.dir.y);
      wx = (input.dir.x / n) * cfg.speed;
      wy = (input.dir.y / n) * cfg.speed;
    } else if (!decided && input.target) {
      const dx = input.target.x - d.x;
      const dy = input.target.y - d.y;
      const L = Math.sqrt(dx * dx + dy * dy);
      if (L > 4) {
        const s = cfg.speed * (input.held ? 1 : Math.min(1, L / cfg.arrive)); // arrive only for a released target
        wx = (dx / L) * s;
        wy = (dy / L) * s;
      }
    }
    const ax = wx - d.vx;
    const ay = wy - d.vy;
    const A = Math.sqrt(ax * ax + ay * ay);
    const k = A > cfg.accel * dt ? (cfg.accel * dt) / A : 1;
    d.vx += ax * k;
    d.vy += ay * k;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
  }
  if (d.x < m || d.x > W - m) { d.x = Math.max(m, Math.min(W - m, d.x)); d.vx = 0; }
  if (d.y < m || d.y > H - m) { d.y = Math.max(m, Math.min(H - m, d.y)); d.vy = 0; }
  markSearched(state);

  if (!decided) {
    for (const h of state.herbs) {
      if (!h.found && dist(h, d) <= cfg.pickRadius) {
        h.found = true;
        state.found += 1;
        ev('found', { herb: state.herbs.indexOf(h) });
      }
    }
    // Immune for `immune` s after a daze, and until the dragon was once 2 × wispHit from every wisp (no daze loop).
    const clear = state.wisps.every((w) => dist(w, d) >= 2 * cfg.wispHit);
    if (!d.leftWisps && t >= d.dazedUntil && clear) d.leftWisps = true;
    if (t >= d.dazedUntil && t >= d.immuneUntil && d.leftWisps) {
      const w = state.wisps.find((x) => dist(x, d) <= cfg.wispHit);
      if (w) daze(state, w, ev);
    }
    if (state.found === state.herbs.length) decide(state, 'victory', cfg.winHold, ev);
    else if (t >= cfg.time - 1e-9) decide(state, 'failure', cfg.dawnHold, ev);
  }
  return state;
}

function daze(state, w, ev) {
  const { cfg, dragon: d } = state;
  const { width: W, height: H } = cfg.world;
  d.dazedUntil = state.t + cfg.daze;
  d.immuneUntil = d.dazedUntil + cfg.immune;
  d.leftWisps = false;
  d.dazeCleared = false;
  d.dazeAngle = Math.atan2(d.y - w.y, d.x - w.x) + Math.PI;
  // The loop's centre kept dazeRadius inside the clamp, so a daze at the edge doesn't pin the dragon on the clamp line.
  const lo = cfg.dragonMargin + cfg.dazeRadius;
  d.cx = Math.max(lo, Math.min(W - lo, d.x - Math.cos(d.dazeAngle) * cfg.dazeRadius));
  d.cy = Math.max(lo, Math.min(H - lo, d.y - Math.sin(d.dazeAngle) * cfg.dazeRadius));
  d.dazeAngle = Math.atan2(d.y - d.cy, d.x - d.cx); // the loop starts at its point nearest the dragon (a moved centre too)
  state.dazes += 1;
  relocate(state, w);
  ev('daze', { wisp: state.wisps.indexOf(w) });
}

/** A wisp that dazed the dragon giggles off to a free clearing out of sight (beyond glintRange + its drift) and away
 *  from every unfound herb; if none is free, the free clearing farthest from the dragon. */
function relocate(state, w) {
  const { forest, cfg, dragon } = state;
  const taken = new Set([0, ...state.herbs.map((h) => h.clearing), ...state.wisps.map((x) => x.clearing)]);
  const free = forest.clearings.map((_, i) => i).filter((i) => !taken.has(i));
  // Out of sight also from anywhere on the daze loop (up to 2 × dazeRadius from where the dragon was dazed).
  const options = free.filter((i) => dist(forest.clearings[i], dragon) > cfg.glintRange + cfg.wispDrift + 2 * cfg.dazeRadius
    && state.herbs.every((h) => h.found || dist(forest.clearings[i], h) >= cfg.relocateFromHerb));
  if (options.length) {
    w.clearing = options[Math.floor(state.rand() * options.length)];
  } else if (free.length) {
    state.relocFallbacks += 1;
    w.clearing = free.reduce((a, b) => (dist(forest.clearings[b], dragon) > dist(forest.clearings[a], dragon) ? b : a));
  }
  moveWisp(state, w);
}

function decide(state, outcome, hold, ev) {
  state.outcome = outcome;
  state.decidedAt = state.t;
  state.endAt = state.t + hold;
  ev(outcome === 'victory' ? 'win' : 'dawn');
}
/** A tap, click or key now (the class calls it, also after the decision): a lost round waits for the quiet. */
export function noteInput(state) {
  state.lastInput = state.t;
}
/** The round is over: a win after its hold; a loss after its hold and quietEnd s without input (at most quietMax s). */
export function finished(s) {
  if (s.endAt === null || s.t < s.endAt - 1e-9) return false;
  if (s.outcome === 'victory') return true;
  return s.t - (s.lastInput ?? -Infinity) >= s.cfg.quietEnd - 1e-9 || s.t >= s.decidedAt + s.cfg.quietMax - 1e-9;
}

/** A frame of `frameDt` s in steps of at most STEP; every step's events in order. The sniff press goes to the first
 *  step only (one press, one sniff). */
export function advance(state, frameDt, input = {}) {
  const events = [];
  let left = frameDt;
  let first = true;
  while (left > 1e-9 && !finished(state)) {
    const h = Math.min(STEP, left);
    left -= h;
    step(state, h, first ? input : { ...input, sniff: false });
    first = false;
    events.push(...state.events);
  }
  return events;
}

export const hudView = (state) => ({ score: `${state.found} z ${state.herbs.length}` });

// ---------------------------------------------------------------- facing ---

const FACING_CENTRES = { downRight: Math.PI / 4, downLeft: (3 * Math.PI) / 4, upLeft: (-3 * Math.PI) / 4, upRight: -Math.PI / 4 };
const HYSTERESIS = (15 * Math.PI) / 180;
export const HOVER = 20; // game px/s on screen: under this the dragon hovers (keeps its facing, flaps slower)
/** The dragon's facing from its screen velocity (game px/s): one of downLeft (front, the art's own), downRight, upLeft
 *  (back), upRight. Kept while hovering or dazed, and until the velocity's angle is 15° or more outside its quadrant;
 *  on an edge (a single arrow flies exactly on one) the new facing keeps the old one's other half. */
export function facing(prev, vx, vy, isDazed) {
  if (isDazed || Math.hypot(vx, vy) < HOVER) return prev;
  const a = Math.atan2(vy, vx);
  let diff = Math.abs(a - FACING_CENTRES[prev]) % (2 * Math.PI);
  if (diff > Math.PI) diff = 2 * Math.PI - diff;
  if (diff < Math.PI / 4 + HYSTERESIS) return prev;
  const eps = 1e-9 * Math.hypot(vx, vy);
  const down = Math.abs(vy) <= eps ? prev.startsWith('down') : vy > 0;
  const right = Math.abs(vx) <= eps ? prev.endsWith('Right') : vx > 0;
  return `${down ? 'down' : 'up'}${right ? 'Right' : 'Left'}`;
}
