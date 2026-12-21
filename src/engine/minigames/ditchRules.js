// The víly's ditch, "Strouha pro víly" (D47): the rules, pure, shared by the game (ditchDig.js draws the state and
// feeds taps and keys) and the node checks (tests/ditchRules.test.mjs plays it). No Pixi, no DOM.
//
// A meadow of cols × rows cells, seen isometrically (isoGrid.js): grass, irises (impassable), and obstacles each dragon
// clears one kind of (brushwood: Bezzubka, a boulder: Běska, a stump: Buřinoha), a limited number of times. The ditch
// starts at the meadow's soggiest edge, where the water stands (column 0), and is dug one neighbouring cell at a time,
// one move each; it wins on reaching the brook's bank, where the meadow drops to the brook (the last column). Zasypat (undo) fills the last cell back for a move and returns its obstacle and its dragon's use.
// The round is lost when the moves run out, or as soon as the brook can't be reached within the moves left
// (hopeless: exact, see isHopelessPath). The meadow is generated from a seed by six rules (generate), so a level's
// difficulty is about the same on every meadow and every meadow can be won; since D49 its ditch winds (`wind`) and the
// dragons' uses force a detour round some obstacles (`squeeze`).
import { isPlainObject } from './configRules.js';
import { createIso, depthKey, fitDiamond, inArtRect, inSquare } from './isoGrid.js';

export const BACKGROUND = { width: 1672, height: 941 }; // vily_meadow_iso.png (the node check measures the file)
export const FIELD_HEIGHT = 600;
export const FIELD_WIDTH = (FIELD_HEIGHT * BACKGROUND.width) / BACKGROUND.height; // ≈ 1066 game px
export const LEVELS = ['easy', 'normal', 'hard'];
/** The trap window's lowest end for a slack: below it no candidate could pass (normalize and the play-test page). */
export const trapFloor = (slack) => 1 - slack;
export const GRASS = 0;
export const IRIS = 1;
export const OBSTACLE = 2; // OBSTACLE + d (2, 3, 4): an obstacle cleared by dragon d (0 Bezzubka, 1 Běska, 2 Buřinoha)
export const KINDS = [null, 'iris', 'brushwood', 'boulder', 'stump']; // by cell value
export const MAX_CANDIDATES = 5000; // counted, never timed: the same seed gives the same meadow on every device
export const DIG_GAP = 0.4; // s after a tap's dig lands in which a tap near the same point is dropped (a double tap)
export const DIG_GAP_PX = 12; // screen px
export const UNDO_GAP_MS = 300; // an undo sooner than this after the last taken one is dropped (event time)
export const WIN_HOLD_SECONDS = 1.2; // the bloom seen before the result (a constant: a typo can't hold the win for ever)
export const END_SECONDS = 2; // the víla's ending line before a lost round's result
export const START_HINT_SECONDS = 3;
export const LINE_SECONDS = 1.5; // the víla's "Kosatce ne!"
export const WATER_MAX_SECONDS = 3; // the whole water run at the win
// sessionStorage: per tab, not a save (outside vn:<storyId>:…). Its `won` is true after a real win and also for a
// meadow whose run threw (D24's backstop, a failed start): both mean "never replay this meadow".
export const MEMORY_KEY = 'vn:ditchDig:lastMeadow';
/** Which sound plays for each answer of dig / undo / classify and for the end (each a key of DEFAULTS.sounds). */
export const EVENT_SOUNDS = { dug: 'dig', cleared: 'clear', undone: 'undo', restored: 'undo', iris: 'iris', refused: 'refused', won: 'won', lost: 'lost' };
const D4 = [[0, 1], [1, 0], [-1, 0], [0, -1]]; // [dr, dc]

// The grid's place, not config: the background is painted to it (a layout guide), so it is the same for every size.
// The bar: the HUD's top bar's bottom at 568×270 in game px (round 34 of the plan, measured in Chrome).
export const LAYOUT = {
  diamond: { topY: 170, bottomY: 590, leftX: 146 },
  strip: 0.35, // the water strips' depth in tiles: the soggy edge (column 0's side) and the brook's bank (the last column's)
  bar: 132.4,
  tile: { x: 8, y: 496, w: 142, h: 96, gap: 8 }, // the three dragon tiles, in a row
  undo: { x: 8, y: 390, w: 106, h: 98 }, // Zasypat, above the first tile
  vila: { right: 16, feet: 340 }, // her right edge from the field's right edge; her feet at most this low
};
// The víla's width / height: her deployed pictures' shared size (scripts/cropDitchSprites.mjs; the node test checks it
// against the files).
export const VILA_ASPECT = 237 / 380;

// Each object picture's texture size, anchor (texture px: the point on the cell's centre: the middle of an iris's base or
// of a footprint as wide as the art) and drawn width as a share of the tile width W, within the art box the hit-test and
// the layout assume (±W/2 across, 0.5 W above to W/4 below the centre). Copied by hand from what
// scripts/cropDitchSprites.mjs prints (the node test checks them against its manifest() and the files). A picture that
// fails to load is drawn as a placeholder, and only its diamond answers taps then.
export const OBJECTS = {
  iris: [
    { src: 'assets/minigames/vily-ditch/iris_1.png', size: [288, 236], anchor: [153.2, 224.5], share: 0.64 },
    { src: 'assets/minigames/vily-ditch/iris_2.png', size: [288, 226], anchor: [156.4, 214.2], share: 0.67 },
    { src: 'assets/minigames/vily-ditch/iris_3.png', size: [288, 206], anchor: [156, 194.7], share: 0.73 },
  ],
  brushwood: [
    { src: 'assets/minigames/vily-ditch/brushwood_1.png', size: [288, 166], anchor: [145, 93.8], share: 0.95 },
    { src: 'assets/minigames/vily-ditch/brushwood_2.png', size: [288, 146], anchor: [152.4, 73.6], share: 0.94 },
    { src: 'assets/minigames/vily-ditch/brushwood_3.png', size: [288, 144], anchor: [150.8, 71.6], share: 0.95 },
  ],
  boulder: [
    { src: 'assets/minigames/vily-ditch/boulder_1.png', size: [288, 203], anchor: [143.2, 131.1], share: 0.8 },
    { src: 'assets/minigames/vily-ditch/boulder_2.png', size: [288, 215], anchor: [150.4, 143.2], share: 0.8 },
    { src: 'assets/minigames/vily-ditch/boulder_3.png', size: [288, 208], anchor: [141.8, 135.7], share: 0.8 },
  ],
  stump: [
    { src: 'assets/minigames/vily-ditch/stump_1.png', size: [288, 195], anchor: [145.9, 122.7], share: 0.65 },
    { src: 'assets/minigames/vily-ditch/stump_2.png', size: [288, 193], anchor: [161.4, 120.6], share: 0.65 },
    { src: 'assets/minigames/vily-ditch/stump_3.png', size: [288, 202], anchor: [165.5, 129.9], share: 0.65 },
  ],
  bloom: [ // each iris's blooming edit (its variant's), swapped in at the win
    { src: 'assets/minigames/vily-ditch/iris_1_bloom.png', size: [288, 237], anchor: [153, 224.6], share: 0.64 },
    { src: 'assets/minigames/vily-ditch/iris_2_bloom.png', size: [288, 226], anchor: [156.3, 214.2], share: 0.67 },
    { src: 'assets/minigames/vily-ditch/iris_3_bloom.png', size: [288, 207], anchor: [156, 195], share: 0.73 },
  ],
};

export const DEFAULTS = {
  cols: 9, // 8–10
  rows: 6, // 4–6: the sixth row lies on the diamond's upper-right side, today's cells kept in place (D49)
  // The levels (Sára, 2026-11-17/18): per level, or one value for every level in a story config.
  // Normální's are Sára's play-test values (2026-12-21); its wind and squeeze are provisional until she tries them with
  // children (D49).
  density: { easy: { iris: 0.18, obstacle: 0.16 }, normal: { iris: 0.3, obstacle: 0.25 }, hard: { iris: 0.3, obstacle: 0.28 } },
  uses: { easy: 3, normal: 2, hard: 1 }, // each dragon's (Těžká's 1: Sára, 2026-11-18)
  slack: { easy: 10, normal: 4, hard: 2 }, // spare moves over the cheapest (Těžká's 2: the lowest the rules allow)
  // trap − slack: how many moves the obvious way (the greedy player) loses by; ≤ 0 it wins. Lehká: always wins, never the
  // best; Normální and Těžká: always loses (Sára, 2026-12-21, superseding Normální's ~40 %).
  trapWindow: { easy: [-9, -4], normal: [2, 30], hard: [2, 30] },
  // The cheapest ditch is cols + wind … cols + wind + 4 cells (it winds), and at least `squeeze` cells longer than the
  // shortest way round the irises with the obstacles free (so that way overspends a dragon: the player chooses which
  // obstacles to clear). D49.
  wind: { easy: 1, normal: 3, hard: 4 },
  squeeze: { easy: 0, normal: 2, hard: 3 },
  seed: null, // a whole number plays that meadow (the play-test page); else pickSeed's rule
  newMeadow: false, // the story's "Jiná louka" scene
  dragonSpeed: 1200, // game px/s
  waterSeconds: 0.1, // a cell, at the win (the whole run at most WATER_MAX_SECONDS)
  gridLines: true, // the faint cell outlines
  sizes: { dragon: 1.5, vila: 175 }, // the dragons' width in tiles; the víla's height in game px (at most vilaCap of the size)
  labels: {
    start: 'Kopejte strouhu z mokřiny k potůčku!', kosatce: 'Kosatce ne!', noMoves: 'Na to už tahy nestačí', outOfMoves: 'Tahy došly',
    // The "Jak hrát" card (D49; the Fable agent's texts) and its "?" button's accessible name.
    helpTitle: 'Jak hrát',
    help1: 'Klepni na svítící políčko vedle strouhy.',
    help2: 'Kosatce obejdi. Víly je mají rády.',
    help3: 'Drak odklidí jen svou překážku. Kolik teček, tolikrát pomůže.',
    helpClose: 'Jdu kopat!',
    helpButton: 'Jak hrát',
  },
  // The víla's isometric pictures (null: a placeholder figure).
  assets: { vilaNeutral: 'assets/minigames/vily-ditch/vila_neutral.png', vilaHappy: 'assets/minigames/vily-ditch/vila_happy.png' },
  sounds: { dig: null, clear: null, undo: null, iris: null, refused: null, won: null, lost: null }, // step 2
  // The dragons (not config: normalize drops a config.dragons; to tune by eye on the art). flyHeight: the height above
  // the ground of act 4's launch point (Bezzubka's and Běska's mouths, Buřinoha's tail tip). shot: dragonAttack.js's
  // dragon whose shot strip and impact this one uses (null: Buřinoha flings the stump). shotLength / burst: the shot's
  // and its impact's drawn sizes in tiles. frames: fly0, fly1, fly2, act3, act4, each { src, anchor } in texture px, and
  // fly 0's and act 4's launchPoint (act 4's the shot's, fly 0's the fallback without act frames): copied by hand from
  // what scripts/cropDitchSprites.mjs prints (null: the vector dragon). Their colours: dragonAttack.js's dragons, in the
  // same order.
  dragons: [
    { // Bezzubka (Róza)
      flyHeight: 80, shot: 0, shotLength: 0.8, burst: 0.8,
      frames: {
        fly0: { src: 'assets/minigames/vily-ditch/bezzubka_fly0.png', anchor: [149.8, 211.8], launchPoint: [49.3, 231.8] },
        fly1: { src: 'assets/minigames/vily-ditch/bezzubka_fly1.png', anchor: [171.6, 184.2] },
        fly2: { src: 'assets/minigames/vily-ditch/bezzubka_fly2.png', anchor: [151.3, 184] },
        act3: { src: 'assets/minigames/vily-ditch/bezzubka_act3.png', anchor: [150, 212.2] },
        act4: { src: 'assets/minigames/vily-ditch/bezzubka_act4.png', anchor: [149.8, 212], launchPoint: [59.2, 229.4] },
      } },
    { // Běska (Emma)
      flyHeight: 80, shot: 1, shotLength: 0.8, burst: 0.8,
      frames: {
        fly0: { src: 'assets/minigames/vily-ditch/beska_fly0.png', anchor: [131.7, 224.8], launchPoint: [40.9, 236.6] },
        fly1: { src: 'assets/minigames/vily-ditch/beska_fly1.png', anchor: [181.7, 201.5] },
        fly2: { src: 'assets/minigames/vily-ditch/beska_fly2.png', anchor: [134.8, 187] },
        act3: { src: 'assets/minigames/vily-ditch/beska_act3.png', anchor: [131.3, 224.6] },
        act4: { src: 'assets/minigames/vily-ditch/beska_act4.png', anchor: [181.7, 224.6], launchPoint: [82.9, 220] },
      } },
    { // Buřinoha (Anna)
      flyHeight: 20, shot: null, shotLength: 0, burst: 0,
      frames: {
        fly0: { src: 'assets/minigames/vily-ditch/burinoha_fly0.png', anchor: [129.7, 221], launchPoint: [129.7, 221] },
        fly1: { src: 'assets/minigames/vily-ditch/burinoha_fly1.png', anchor: [190.2, 168.4] },
        fly2: { src: 'assets/minigames/vily-ditch/burinoha_fly2.png', anchor: [130.4, 165.6] },
        act3: { src: 'assets/minigames/vily-ditch/burinoha_act3.png', anchor: [192.4, 220.7] },
        act4: { src: 'assets/minigames/vily-ditch/burinoha_act4.png', anchor: [129.5, 221], launchPoint: [250.5, 289] },
      } },
  ],
};

// ---------------------------------------------------------------- config ---

// normalize's ranges (the play-test page's sliders use the same).
export const RANGES = { cols: [8, 10], rows: [4, 6], slack: [2, 10], uses: [1, 3], iris: [0.15, 0.35], obstacle: [0.12, 0.32], trapEnd: [-9, 30], wind: [1, 5], squeeze: [0, 4] };
/** Every allowed [cols, rows] (the layout and the víla's cap are checked at each). */
export const SIZES = [];
for (let c = RANGES.cols[0]; c <= RANGES.cols[1]; c += 1) for (let r = RANGES.rows[0]; r <= RANGES.rows[1]; r += 1) SIZES.push([c, r]);
/** A seed: a whole number reduced to 32 bits (mulberry32 would play a bigger one as another), else null. */
export const seedOf = (v) => (Number.isInteger(v) ? v >>> 0 : null);
const int = (v, lo, hi, fallback) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const num = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const isDensity = (v) => isPlainObject(v) && ('iris' in v || 'obstacle' in v);
const isPair = (v) => Array.isArray(v) && v.length === 2;
/** A per-level key: a bare value (`isBare`) means every level, else the level's entry of an object keyed by level. */
function byLevel(raw, level, isBare) {
  if (isBare(raw)) return raw;
  return isPlainObject(raw) && Object.hasOwn(raw, level) ? raw[level] : undefined;
}

/** The largest víla whose top stays at or below the bar + 4 at this size (her width grows with her height). */
export function vilaCap(cols, rows) {
  let best = 120;
  for (let h = 120; h <= 300; h += 0.5) if (vilaBox(h, cols, rows).y >= LAYOUT.bar + 4) best = h;
  return best;
}
/** normalize's clamp of sizes.vila: the largest cap of any size (layout() then draws her at most her size's cap). */
export const VILA_MAX = Math.max(...SIZES.map(([c, r]) => vilaCap(c, r)));

/** The story's (or the page's) config for `difficulty`, every value checked: typos fall back to the default, numbers
 *  are clamped into their ranges, and the whole-number keys take whole numbers only (a fractional use count once broke
 *  the solver's state index and hung the generator: no try/catch catches a hang). */
export function normalize(config = {}, difficulty = 'normal') {
  const level = LEVELS.includes(difficulty) ? difficulty : 'normal';
  const c = isPlainObject(config) ? config : {};
  const d = DEFAULTS;
  const dens = byLevel(c.density, level, isDensity);
  const slack = int(byLevel(c.slack, level, Number.isFinite), ...RANGES.slack, d.slack[level]);
  // The trap window: a pair of whole numbers with low ≤ high, else the level's default; then both ends clamped into
  // (1 − slack)…6 (a window below 1 − slack could only fail every candidate).
  const raw = byLevel(c.trapWindow, level, isPair);
  const win = isPair(raw) && raw.every(Number.isInteger) && raw[0] <= raw[1] ? raw : d.trapWindow[level];
  const clampWin = (v) => Math.min(RANGES.trapEnd[1], Math.max(trapFloor(slack), v));
  const sizes = isPlainObject(c.sizes) ? c.sizes : {};
  const dragonSize = sizes.dragon;
  const labels = { ...d.labels };
  if (isPlainObject(c.labels)) for (const key of Object.keys(labels)) if (typeof c.labels[key] === 'string') labels[key] = c.labels[key];
  const assets = { ...d.assets };
  if (isPlainObject(c.assets)) for (const key of Object.keys(assets)) if (typeof c.assets[key] === 'string') assets[key] = c.assets[key];
  const sounds = { ...d.sounds };
  if (isPlainObject(c.sounds)) for (const key of Object.keys(sounds)) if (Object.hasOwn(c.sounds, key)) sounds[key] = c.sounds[key];
  return {
    level,
    cols: int(c.cols, ...RANGES.cols, d.cols),
    rows: int(c.rows, ...RANGES.rows, d.rows),
    density: {
      iris: num(dens?.iris, ...RANGES.iris, d.density[level].iris),
      obstacle: num(dens?.obstacle, ...RANGES.obstacle, d.density[level].obstacle),
    },
    uses: int(byLevel(c.uses, level, Number.isFinite), ...RANGES.uses, d.uses[level]),
    slack,
    wind: int(byLevel(c.wind, level, Number.isFinite), ...RANGES.wind, d.wind[level]),
    squeeze: int(byLevel(c.squeeze, level, Number.isFinite), ...RANGES.squeeze, d.squeeze[level]),
    trapWindow: [clampWin(win[0]), clampWin(win[1])],
    seed: seedOf(c.seed),
    newMeadow: c.newMeadow === true,
    dragonSpeed: num(c.dragonSpeed, 600, 1800, d.dragonSpeed),
    waterSeconds: num(c.waterSeconds, 0.03, 0.3, d.waterSeconds),
    gridLines: typeof c.gridLines === 'boolean' ? c.gridLines : d.gridLines,
    sizes: {
      dragon: Number.isFinite(dragonSize) && dragonSize >= 1.2 && dragonSize <= 2 ? dragonSize : d.sizes.dragon,
      vila: num(sizes.vila, 120, VILA_MAX, d.sizes.vila),
    },
    labels,
    assets,
    sounds,
    dragons: d.dragons.map((dragon) => ({ ...dragon })), // copies: never written into DEFAULTS (D23)
  };
}

/** The generator's inputs only: labels, sizes, sounds or assets differing between the story's two scenes never change
 *  the meadow a retry gets. */
export function meadowKey(cfg, difficulty = cfg.level) {
  return JSON.stringify([difficulty, cfg.cols, cfg.rows, cfg.density, cfg.uses, cfg.slack, cfg.trapWindow, cfg.wind, cfg.squeeze]);
}

// ---------------------------------------------------------------- layout ---

/** The diamond of a cols × rows meadow: the tile width of the 5-row diamond of that many columns (4 rows: their own, as
 *  before), its bottom vertex at LAYOUT.diamond.bottomY and its left vertex at leftX. So a sixth row is added on the
 *  upper-right side, over the painting's empty wet band, and the cells of the 5-row meadow keep their place (D49). */
export function diamondOf(cols, rows) {
  const { tileW } = fitDiamond(cols, Math.min(rows, 5), LAYOUT.diamond);
  const { bottomY, leftX } = LAYOUT.diamond;
  return { tileW, top: { x: leftX + (rows * tileW) / 2, y: bottomY - ((cols + rows) * tileW) / 4 } };
}

/** The víla's box for her height: her right edge LAYOUT.vila.right from the field's, her feet at LAYOUT.vila.feet or
 *  higher, 4 game px above every object's art box (W wide, 0.5 W above its cell's centre) under her, so no object overlaps her. */
export function vilaBox(h, cols, rows) {
  const { tileW: W, top } = diamondOf(cols, rows);
  const iso = createIso({ tileW: W, top });
  const w = h * VILA_ASPECT;
  const x1 = FIELD_WIDTH - LAYOUT.vila.right;
  const x0 = x1 - w;
  let feet = LAYOUT.vila.feet;
  for (let col = 0; col < cols; col += 1) {
    for (let row = 0; row < rows; row += 1) {
      const p = iso.toScreen(col + 0.5, row + 0.5);
      if (p.x - W / 2 < x1 && p.x + W / 2 > x0) feet = Math.min(feet, p.y - W / 2 - 4);
    }
  }
  return { x: x0, y: feet - h, w, h, feet };
}

/** Everything's place in field px for the config's size (pure: the node test asserts it for every size). */
export function layout(cfg) {
  const { cols, rows } = cfg;
  const { tileW: W, top } = diamondOf(cols, rows);
  const iso = createIso({ tileW: W, top });
  const s = LAYOUT.strip;
  const quad = (u0, u1) => [iso.toScreen(u0, 0), iso.toScreen(u1, 0), iso.toScreen(u1, rows), iso.toScreen(u0, rows)];
  const { x, y, w, h, gap } = LAYOUT.tile;
  return {
    cols,
    rows,
    W,
    iso,
    strips: { soggy: quad(-s, 0), brook: quad(cols, cols + s) }, // where the water stands; where it drops to the brook
    tiles: [0, 1, 2].map((i) => ({ x: x + i * (w + gap), y, w, h })),
    undo: { ...LAYOUT.undo },
    vila: vilaBox(Math.min(cfg.sizes.vila, vilaCap(cols, rows)), cols, rows),
  };
}

/** A picture's box around its cell's centre in field px at tile width W: left and right of it, its height above it,
 *  its depth below it, and the scale texture px → field px. */
export function artBox(picture, W) {
  const s = (picture.share * W) / picture.size[0];
  return {
    left: picture.anchor[0] * s,
    right: (picture.size[0] - picture.anchor[0]) * s,
    height: picture.anchor[1] * s,
    below: (picture.size[1] - picture.anchor[1]) * s,
    scale: s,
  };
}

/** The key of an object picture that failed to load, in pickCell's `missing` set. */
export const missingKey = (kind, variant) => `${kind}:${variant}`;

/** The picture of an object cell (`kind` one of KINDS' names, or 'bloom'). */
export const picture = (kind, variant) => OBJECTS[kind][variant];

// ---------------------------------------------------------------- solver ---

export function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The fewest moves from any first-column cell (with `from` [row, col]: from that cell's neighbours) to any last-column
 *  cell; grass 1 move, an obstacle 1 move + 1 use of its dragon, never over a dragon's uses; `blocked` (a Set of
 *  row × cols + col) excluded; `allDragons`: only routes that use every dragon; `noDragons`: obstacles are walls.
 *  A breadth-first search over (cell, uses left per dragon); Infinity when there is no way. */
export function solve(g, uses, { from = null, blocked = null, allDragons = false, noDragons = false } = {}) {
  const R = g.length;
  const C = g[0].length;
  const U = RANGES.uses[1] + 1; // a dragon's uses left, 0 … the most a level allows
  const u0 = uses.map((x) => Math.min(RANGES.uses[1], x));
  const seen = new Uint8Array(R * C * U * U * U);
  const enter = (r, c, u) => {
    const v = g[r][c];
    if (v === IRIS || blocked?.has(r * C + c)) return null;
    if (v === GRASS) return u;
    const dr = v - OBSTACLE;
    if (noDragons || u[dr] <= 0) return null;
    const n = u.slice();
    n[dr] -= 1;
    return n;
  };
  let frontier = [];
  const starts = from ? D4.map(([a, b]) => [from[0] + a, from[1] + b]) : [...Array(R).keys()].map((r) => [r, 0]);
  for (const [r, c] of starts) {
    if (r < 0 || r >= R || c < 0 || c >= C) continue;
    const s = enter(r, c, u0);
    if (s) frontier.push([r, c, s]);
  }
  for (let cost = 1; frontier.length; cost += 1) {
    const next = [];
    for (const [r, c, u] of frontier) {
      const k = (((r * C + c) * U + u[0]) * U + u[1]) * U + u[2];
      if (seen[k]) continue;
      seen[k] = 1;
      if (c === C - 1 && (!allDragons || u.every((x, i) => x < u0[i]))) return cost;
      for (const [a, b] of D4) {
        const nr = r + a;
        const nc = c + b;
        if (nr < 0 || nr >= R || nc < 0 || nc >= C) continue;
        const s = enter(nr, nc, u);
        if (s) next.push([nr, nc, s]);
      }
    }
    frontier = next;
  }
  return Infinity;
}

/** Each dragon's uses left after the ditch `path` ([row, col] cells): the meadow's uses minus its obstacles. */
export function usesAfter(g, U, path) {
  const u = U.slice();
  for (const [r, c] of path) if (g[r][c] >= OBSTACLE) u[g[r][c] - OBSTACLE] -= 1;
  return u;
}

/** The cheapest finish from a ditch: its cells blocked, from its end, with the uses it leaves (0 when it reached the
 *  brook's bank). */
export function finishCost(g, U, path) {
  const C = g[0].length;
  if (path.length && path.at(-1)[1] === C - 1) return 0;
  const blocked = new Set(path.map(([r, c]) => r * C + c));
  return solve(g, usesAfter(g, U, path), { blocked, from: path.length ? path.at(-1) : null });
}

/** Hopeless: for every k from 0 to the ditch's length, k undos + the cheapest finish > the moves left (k ≥ 1 also needs
 *  k < the moves left: an undo is never taken into a hopeless state). Exact with undo returning the use (checked against
 *  an exhaustive game search in the node test). */
export function isHopelessPath(g, U, path, left) {
  for (let k = 0; k <= path.length; k += 1) {
    if (k >= 1 && k >= left) break;
    if (k === 0 && left <= 0) break;
    if (k + finishCost(g, U, path.slice(0, path.length - k)) <= left) return false;
  }
  return true;
}

/** An undo is taken with a ditch, at least 2 moves left, and when the state after it isn't hopeless. */
export function canUndoPath(g, U, path, left) {
  return path.length > 0 && left >= 2 && !isHopelessPath(g, U, path.slice(0, -1), left - 1);
}

/** The greedy (trap) player, "the obvious way": it starts on column 0's middle row (the upper of two); when that first
 *  cell is dead, the next column-0 cell by distance from the middle, the upper first; then it always digs the allowed
 *  neighbour nearest the brook's column, grass before an obstacle, then the upper; stuck, it undoes one cell (a move; the
 *  use comes back) and marks that cell dead for the rest of the round. With a budget (and `hopeless`) it plays a real
 *  round. Returns { res: 'win' | 'out' | 'hopeless' | 'stuck' | 'refused' | 'cap', moves, len?, left? }. */
export function greedy(g, U, { budget = Infinity, hopeless = false, trace = null } = {}) {
  const R = g.length;
  const C = g[0].length;
  const u = U.slice();
  const path = [];
  const dead = new Set();
  let moves = 0;
  const mid = Math.floor((R - 1) / 2);
  const ok = (r, c) => r >= 0 && r < R && c >= 0 && c < C && !path.some((p) => p[0] === r && p[1] === c)
    && !dead.has(r * C + c) && g[r][c] !== IRIS && !(g[r][c] >= OBSTACLE && u[g[r][c] - OBSTACLE] <= 0);
  for (;;) {
    if (path.length && path.at(-1)[1] === C - 1) return { res: 'win', moves, len: path.length };
    if (moves >= budget) return { res: 'out', moves };
    if (hopeless && isHopelessPath(g, U, path, budget - moves)) return { res: 'hopeless', moves, left: budget - moves };
    let cands;
    if (!path.length) {
      cands = [...Array(R).keys()].sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b).filter((r) => ok(r, 0)).map((r) => [r, 0]);
    } else {
      const [er, ec] = path.at(-1);
      cands = [[er, ec + 1], [er + 1, ec], [er - 1, ec], [er, ec - 1]].filter(([a, b]) => ok(a, b));
      cands.sort((p, q) => (q[1] - p[1]) || ((g[p[0]][p[1]] >= OBSTACLE) - (g[q[0]][q[1]] >= OBSTACLE)) || (p[0] - q[0]));
    }
    if (!cands.length) {
      if (!path.length) return { res: 'stuck', moves };
      if (budget !== Infinity && !canUndoPath(g, U, path, budget - moves)) return { res: 'refused', moves };
      const p = path.pop();
      moves += 1;
      if (g[p[0]][p[1]] >= OBSTACLE) u[g[p[0]][p[1]] - OBSTACLE] += 1;
      dead.add(p[0] * C + p[1]);
      trace?.push('u');
      continue;
    }
    const [r, c] = cands[0];
    if (g[r][c] >= OBSTACLE) u[g[r][c] - OBSTACLE] -= 1;
    path.push([r, c]);
    moves += 1;
    trace?.push([r, c]);
    if (moves > 4 * R * C + C) return { res: 'cap', moves };
  }
}

// ------------------------------------------------------------- generator ---

/** The fewest cells from any first-column cell to any last-column cell with the irises as walls and every obstacle free:
 *  the shortest way round the irises, as a player sees it before counting the dots (rule 6). Infinity when walled off. */
export function shortestAround(g) {
  const R = g.length;
  const C = g[0].length;
  const seen = new Uint8Array(R * C);
  let frontier = [];
  for (let r = 0; r < R; r += 1) {
    if (g[r][0] !== IRIS) {
      seen[r * C] = 1;
      frontier.push([r, 0]);
    }
  }
  for (let cost = 1; frontier.length; cost += 1) {
    const next = [];
    for (const [r, c] of frontier) {
      if (c === C - 1) return cost;
      for (const [a, b] of D4) {
        const nr = r + a;
        const nc = c + b;
        if (nr < 0 || nr >= R || nc < 0 || nc >= C || g[nr][nc] === IRIS || seen[nr * C + nc]) continue;
        seen[nr * C + nc] = 1;
        next.push([nr, nc]);
      }
    }
    frontier = next;
  }
  return Infinity;
}

/** A candidate: each cell grass, an iris, or an obstacle (the three kinds equally) by the level's densities; the first
 *  and last columns hold no irises (an obstacle with the obstacle odds there, else grass); the far corner (row 0,
 *  column 0) is always grass: an object there would stand under the HUD's bar on a phone (D49). */
function draw(rnd, density, C, R) {
  const g = [];
  for (let r = 0; r < R; r += 1) {
    const row = [];
    for (let c = 0; c < C; c += 1) {
      if (r === 0 && c === 0) {
        row.push(GRASS);
        continue;
      }
      const x = rnd();
      if (c === 0 || c === C - 1) row.push(x < density.obstacle ? OBSTACLE + Math.floor(rnd() * 3) : GRASS);
      else if (x < density.iris) row.push(IRIS);
      else if (x < density.iris + density.obstacle) row.push(OBSTACLE + Math.floor(rnd() * 3));
      else row.push(GRASS);
    }
    g.push(row);
  }
  return g;
}

/** The constructed fallback, when no candidate passes: columns 1, 3 and 5 irises except one gap each, at rows a, a + 1
 *  and a (a = ⌊(rows − 1) / 2⌋), holding brushwood, a boulder and a stump; every other cell grass. Its cheapest is
 *  cols + 2, it needs all three dragons, and it can't be passed without them. */
function fallbackGrid(C, R) {
  const a = Math.floor((R - 1) / 2);
  const g = Array.from({ length: R }, () => Array(C).fill(GRASS));
  [[1, a, OBSTACLE], [3, a + 1, OBSTACLE + 1], [5, a, OBSTACLE + 2]].forEach(([col, gap, obstacle]) => {
    for (let r = 0; r < R; r += 1) g[r][col] = r === gap ? obstacle : IRIS;
  });
  return g;
}

/** A meadow from the config (normalised, one level's values) and a seed: the first candidate that passes exactly these
 *  six rules: (1) the cheapest costs cols + wind to cols + wind + 4 (so it can be won and winds); (6) it is at least
 *  `squeeze` cells longer than the shortest way round the irises (shortestAround), so every shorter way overspends a
 *  dragon; (2) without the dragons the brook can't
 *  be reached within the moves; (3) some cheapest ditch uses every dragon; (4) the greedy player wins with an unlimited
 *  budget; (5) its trap (moves over the cheapest) minus the slack lies in the trap window, and its final ditch is longer
 *  than the cheapest (the obvious way is never the best). At most `maxCandidates`, else the constructed fallback.
 *  Each object cell's picture variant and the keys' marker's first row come from the seed too. */
export function generate(cfg, seed, { maxCandidates = MAX_CANDIDATES } = {}) {
  const { cols: C, rows: R, slack, wind, squeeze, trapWindow: [lo, hi] } = cfg;
  const U = [cfg.uses, cfg.uses, cfg.uses];
  const rnd = mulberry32(seed);
  let g = null;
  let best = 0;
  let tries = 0;
  while (tries < maxCandidates) {
    tries += 1;
    const cand = draw(rnd, cfg.density, C, R);
    const around = shortestAround(cand); // cheap first: the cheapest is at least this long
    if (around > C + wind + 4 - squeeze) continue; // Infinity too: rules 1 and 6 can't both hold
    const cost = solve(cand, U);
    if (cost < C + wind || cost > C + wind + 4 || cost - around < squeeze) continue;
    if (solve(cand, U, { noDragons: true }) <= cost + slack) continue;
    if (solve(cand, U, { allDragons: true }) !== cost) continue;
    const gr = greedy(cand, U);
    if (gr.res !== 'win') continue;
    const d = gr.moves - cost - slack;
    if (d < lo || d > hi || gr.len <= cost) continue;
    g = cand;
    best = cost;
    break;
  }
  const fallback = g === null;
  if (fallback) {
    console.warn('Ditch: no meadow passed the rules; the constructed fallback is played.', { seed, cfg: meadowKey(cfg, cfg.level) });
    g = fallbackGrid(C, R);
    best = solve(g, U);
  }
  const look = mulberry32((seed ^ 0x5bd1e995) >>> 0); // the looks, apart from the layout's draws
  const variants = g.map((row) => row.map((v) => (v === GRASS ? null : Math.floor(look() * 3))));
  const mid = Math.floor((R - 1) / 2);
  const others = [...Array(R).keys()].filter((r) => r !== mid);
  const markerRow = others[Math.floor(look() * others.length)];
  return { grid: g, variants, markerRow, uses: U, moves: best + slack, cheapest: best, seed, fallback, cols: C, rows: R, candidates: tries };
}

// -------------------------------------------------------------- the round ---

export function createState(meadow) {
  return { meadow, grid: meadow.grid, cols: meadow.cols, rows: meadow.rows, uses: meadow.uses, moves: meadow.moves, left: meadow.moves, ditch: [], outcome: null, reason: null };
}

export const usesLeft = (state) => usesAfter(state.grid, state.uses, state.ditch);
export const inDitch = (state, col, row) => state.ditch.some(([r, c]) => r === row && c === col);
export const hopeless = (state) => isHopelessPath(state.grid, state.uses, state.ditch, state.left);
export const canUndo = (state) => !state.outcome && canUndoPath(state.grid, state.uses, state.ditch, state.left);

/** What a dig of (col, row) would do, changing nothing: 'iris'; 'refused' (not next to the ditch's end, the ditch
 *  itself, off the grid, the round over; `spent`: the dragon of an obstacle next to the end has no use left); 'dug';
 *  'cleared' (an obstacle: its `dragon`). */
export function classify(state, col, row) {
  if (state.outcome || col < 0 || col >= state.cols || row < 0 || row >= state.rows) return { type: 'refused' };
  const v = state.grid[row][col];
  if (v === IRIS) return { type: 'iris' };
  if (inDitch(state, col, row)) return { type: 'refused' };
  const end = state.ditch.at(-1);
  const next = end ? Math.abs(end[0] - row) + Math.abs(end[1] - col) === 1 : col === 0;
  if (!next) return { type: 'refused' };
  if (v >= OBSTACLE) return usesLeft(state)[v - OBSTACLE] > 0 ? { type: 'cleared', dragon: v - OBSTACLE } : { type: 'refused', spent: v - OBSTACLE };
  return { type: 'dug' };
}

/** The cells a dig would take now. */
export function allowed(state) {
  const out = [];
  for (let row = 0; row < state.rows; row += 1) {
    for (let col = 0; col < state.cols; col += 1) {
      const { type } = classify(state, col, row);
      if (type === 'dug' || type === 'cleared') out.push({ col, row });
    }
  }
  return out;
}

/** Digs (col, row): a move, and for an obstacle one of its dragon's uses. Then, in this order: the brook reached
 *  (won), no moves left ('outOfMoves'), hopeless. Returns classify's answer with `end` (the reason, or null); 'iris'
 *  and 'refused' change nothing. */
export function dig(state, col, row) {
  const result = classify(state, col, row);
  if (result.type !== 'dug' && result.type !== 'cleared') return { ...result, end: null };
  state.ditch.push([row, col]);
  state.left -= 1;
  if (col === state.cols - 1) end(state, 'victory', 'won');
  else if (state.left <= 0) end(state, 'failure', 'outOfMoves');
  else if (hopeless(state)) end(state, 'failure', 'hopeless');
  return { ...result, end: state.reason };
}

function end(state, outcome, reason) {
  state.outcome = outcome;
  state.reason = reason;
}

/** Zasypat: fills the last cell back for a move; an obstacle comes back with its dragon's use. Refused with an empty
 *  ditch and whenever the state after it would be hopeless (1 move left is one case). */
export function undo(state) {
  if (!canUndo(state)) return { type: 'refused' };
  const [row, col] = state.ditch.pop();
  state.left -= 1;
  const v = state.grid[row][col];
  return v >= OBSTACLE ? { type: 'restored', dragon: v - OBSTACLE, col, row } : { type: 'undone', col, row };
}

export const hudView = (state) => ({ score: `${state.left} z ${state.moves}` });

/** The water's run at the win: a step per ditch cell plus the brook's strip (down the bank), each at most waterSeconds, the whole at
 *  most WATER_MAX_SECONDS. */
export function waterTiming(cfg, cells) {
  const steps = cells + 1;
  const per = Math.min(cfg.waterSeconds, WATER_MAX_SECONDS / steps);
  return { per, total: per * steps };
}

// ------------------------------------------------------------- hit-testing ---

/** The cell a tap at (x, y) field px means, or null: (1) the ground cell when it can be dug; (2) a clearable obstacle's
 *  picture (its drawn box above its centre line, nearest first; a picture in `missing` ("kind:variant") has none);
 *  (3) the ground cell holding an iris or an obstacle; (4) the ground cell in the ditch; (5) a diggable cell's square
 *  widened by half a cell (the nearer centre of two); (6) the ground cell (plain grass that can't be dug); outside the
 *  diamond nothing. Edges strict. */
export function pickCell(L, state, x, y, missing = new Set()) {
  const { iso, cols, rows, W } = L;
  const ground = iso.cellAt(x, y, cols, rows);
  const diggable = allowed(state);
  const isDiggable = (cell) => diggable.some((d) => d.col === cell.col && d.row === cell.row);
  if (ground && isDiggable(ground)) return ground;
  const clearable = diggable.filter(({ col, row }) => state.grid[row][col] >= OBSTACLE)
    .sort((a, b) => depthKey(b.col, b.row) - depthKey(a.col, a.row));
  for (const cell of clearable) {
    const kind = KINDS[state.grid[cell.row][cell.col]];
    const variant = state.meadow.variants[cell.row][cell.col];
    if (missing.has(missingKey(kind, variant))) continue;
    const box = artBox(picture(kind, variant), W);
    if (inArtRect(x, y, cell.col, cell.row, iso, box.left, box.right, box.height)) return cell;
  }
  if (ground && (state.grid[ground.row][ground.col] !== GRASS || inDitch(state, ground.col, ground.row))) return ground;
  return rim(iso, diggable, x, y) ?? ground;
}

function rim(iso, diggable, x, y) {
  const { u, v } = iso.toGround(x, y);
  let best = null;
  let bestD = Infinity;
  for (const cell of diggable) {
    if (!inSquare(u, v, cell.col, cell.row, 0.5)) continue;
    const dist = Math.hypot(u - cell.col - 0.5, v - cell.row - 0.5);
    if (dist < bestD) {
      best = cell;
      bestD = dist;
    }
  }
  return best;
}

/** A tap inside DIG_GAP within DIG_GAP_PX screen px of the tap that made the last dig: dropped. `gap` = { x, y, until }
 *  in field px and round time (null: none), `tap` = { x, y, t }, `screenScale` field px → screen px. */
export function dropTap(gap, tap, screenScale) {
  return !!gap && tap.t < gap.until && Math.hypot(tap.x - gap.x, tap.y - gap.y) <= DIG_GAP_PX / screenScale;
}

// ------------------------------------------------------- the remembered run ---

/** The seed for a run: the request's whole-number seed (reduced to 32 bits; the play-test page's); else the remembered
 *  run's seed after a loss or a skip on the same generator inputs (a "Jiná louka" request only once that run ended:
 *  a tab reloaded during it keeps its meadow); else a new one from `rnd`. */
export function pickSeed(memory, request, rnd) {
  if (Number.isInteger(request.seed)) return seedOf(request.seed);
  if (memory && !memory.won && memory.key === request.key && (!request.newMeadow || !memory.ended)) return memory.seed;
  return Math.floor(rnd() * 2 ** 32) >>> 0;
}

/** The last run of this game in the tab, or null (malformed, missing, or storage that throws, its getter too). */
export function readMemory(getStorage) {
  try {
    const m = JSON.parse(getStorage().getItem(MEMORY_KEY));
    const ok = isPlainObject(m) && Number.isInteger(m.seed) && m.seed >= 0 && m.seed <= 0xffffffff
      && typeof m.key === 'string' && typeof m.won === 'boolean' && typeof m.ended === 'boolean';
    return ok ? { seed: m.seed, key: m.key, won: m.won, ended: m.ended } : null;
  } catch {
    return null;
  }
}

/** Whether this tab has shown the "Jak hrát" card (D49: once per tab, before the first round). Never throws. */
export const HELP_KEY = 'vn:ditchDig:help';
export function helpSeen(getStorage) {
  try {
    return getStorage().getItem(HELP_KEY) === '1';
  } catch {
    return false;
  }
}

export function markHelpSeen(getStorage) {
  try {
    getStorage().setItem(HELP_KEY, '1');
  } catch {
    // Storage refused: the game's module-scope copy still holds it.
  }
}

export function writeMemory(getStorage, memory) {
  try {
    getStorage().setItem(MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // Storage refused (site data blocked, a private window): the game's module-scope copy still holds it.
  }
}
