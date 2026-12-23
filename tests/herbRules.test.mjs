// The night search for the silver St John's wort (D50): src/engine/minigames/herbRules.js, played in node. The rules,
// the generator, the trees and the facing, then the balance: the plan's simulated players (an 8-year-old, an
// 11-year-old, an adult, a careless child, a masher, and the optimal player who knows every place) play 150 seeded
// forests per level through step(), each seeing what the screen shows (glints by their alpha, the moonlit glades by
// their fade, the searched glades unmarked).
// Then the art (D52): the deployed pictures against scripts/cropHerbSprites.mjs's tables and the originals in art/.
//   node tests/herbRules.test.mjs [repoOrCopy]      HERB_BANDS=0 skips the balance bands (the mutation runner's
//   quick runs), FORESTS=500 for the full measurement by hand, HERB_EXTRA=1 prints the unbanded figures for Sára,
//   HERB_ART=0 skips the art (~25 s), NO_GIT=1 the git check of the assets
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { PNG } from 'pngjs';

const root = (process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url))).replaceAll('\\', '/').replace(/\/$/, '');
const H = await import(pathToFileURL(`${root}/src/engine/minigames/herbRules.js`).href);
let failures = 0;
function t(name, fn) {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL ${name}\n     ${error.message.split('\n').join('\n     ')}`);
  }
}
const warnings = [];
console.warn = (...args) => warnings.push(args.join(' '));
const FORESTS = Number(process.env.FORESTS ?? 150);
const BANDS = process.env.HERB_BANDS !== '0';
const toScreen = (x, y) => H.ISO.toScreen(x, y); // the game's own projection
const toGround = (x, y) => { const g = H.ISO.toGround(x, y); return { x: g.u, y: g.v }; };
const { dist } = H;
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const forestOf = (level, seed, config = {}) => { const cfg = H.normalize(config, level); return { cfg, forest: H.generate(cfg, seed) }; };
/** A state on a seeded forest, with the wisps moved out of the way unless asked for. */
function round(level = 'normal', seed = 1, { config = {}, keepWisps = false } = {}) {
  const { cfg, forest } = forestOf(level, seed, config);
  const s = H.createState(cfg, keepWisps ? forest : { ...forest, wisps: [] }, H.rng(seed));
  return s;
}
const run = (s, seconds, input = {}) => { for (let i = 0; i < Math.round(seconds / H.STEP); i += 1) H.step(s, H.STEP, input); };

// --------------------------------------------------------------- normalize ---

// The whole output for each level, so a slip in any tuned number (or a fixed constant) fails at once.
const ART = 'assets/minigames/herb-search/';
const SNAPSHOT_COMMON = {
  world: { width: 3200, height: 1800 }, clearings: 16, clearingGap: 380, clearingRadius: [70, 110], startRadius: 90, edgeMargin: 160,
  herbFromStart: 700, herbApart: 700, tourWindow: [3000, 3600], onWay: 220, wispFromStart: 450, relocateFromHerb: 500,
  wispDrift: 45, wispDriftSpeed: 0.9, dazeRadius: 45, dazeTurns: 1.2, dragonMargin: 70, winHold: 1.2, dawnHold: 1.8, quietEnd: 1.5, quietMax: 15,
  gladeRange: 400, sniffShow: 1, immune: 1, speed: 260, accel: 1100, arrive: 70, pickRadius: 48, wispHit: 40,
  seed: null, sizes: { clearing: 2.4 },
  assets: {
    floor: `${ART}floor.jpg`, ...Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`tree${i + 1}`, `${ART}tree${i + 1}.png`])),
    clearing1: `${ART}clearing1.png`, clearing2: `${ART}clearing2.png`, clearing3: `${ART}clearing3.png`, clearingStart: `${ART}clearing_start.png`,
    herb: `${ART}herb.png`, dragonFront: `${ART}dragon_front.png`, dragonBack: `${ART}dragon_back.png`,
  },
  sounds: { sniff: `${ART}sfx/sniff.mp3`, found: `${ART}sfx/found.mp3`, daze: `${ART}sfx/daze.mp3`, dawn: `${ART}sfx/dawn.mp3` },
};
const SNAPSHOT = {
  easy: { level: 'easy', time: 64, wisps: 4, wispsOnWay: 1, lightRadius: 190, glintRange: 400, sniffCooldown: 7, daze: 1.2 },
  normal: { level: 'normal', time: 45, wisps: 6, wispsOnWay: 2, lightRadius: 165, glintRange: 340, sniffCooldown: 10, daze: 1.6 },
  hard: { level: 'hard', time: 37, wisps: 8, wispsOnWay: 3, lightRadius: 145, glintRange: 280, sniffCooldown: 15, daze: 2 },
};
t('normalize: the whole output per level equals the committed snapshot (every tuned number and fixed constant)', () => {
  for (const level of H.LEVELS) assert.deepEqual(H.normalize({}, level), { ...SNAPSHOT_COMMON, ...SNAPSHOT[level] }, level);
  assert.equal(H.normalize({}, 'nonsense').level, 'normal');
  assert.equal(H.normalize('x').level, 'normal');
});
t('normalize: ranges clamped; per-level tables and one number for every level; typos fall back', () => {
  const c = H.normalize({ speed: 9999, daze: 9, immune: -1, wispHit: 0, pickRadius: 500, arrive: 1, sniff: { show: 0, cooldown: 99 } });
  assert.deepEqual([c.speed, c.daze, c.immune, c.wispHit, c.pickRadius, c.arrive, c.sniffShow, c.sniffCooldown], [600, 2, 0, 10, 120, 20, 0.3, 30]);
  const low = H.normalize({ speed: 1, daze: 0, immune: 9, wispHit: 999, pickRadius: 1, arrive: 999, sniff: { show: 99, cooldown: -1 } });
  assert.deepEqual([low.speed, low.daze, low.immune, low.wispHit, low.pickRadius, low.arrive, low.sniffShow, low.sniffCooldown], [100, 0.3, 1, 60, 20, 120, 5, 0]);
  for (const level of H.LEVELS) {
    const one = H.normalize({ time: 100, wisps: 3, daze: 0.5, lightRadius: 200, sniff: { cooldown: 4 } }, level);
    assert.deepEqual([one.time, one.wisps, one.daze, one.lightRadius, one.sniffCooldown], [100, 3, 0.5, 200, 4], level);
  }
  const table = H.normalize({ time: { hard: 90 }, wisps: { hard: 2 } }, 'normal');
  assert.deepEqual([table.time, table.wisps], [45, 6]);
  assert.deepEqual([H.normalize({ time: { hard: 90 } }, 'hard').time], [90]);
  const typo = H.normalize({ time: '60', wisps: 2.5, speed: 'fast', lightRadius: null, sniff: 'x', sizes: { clearing: -1 }, assets: { floor: 7, herb: 'h.png', tree1: null }, labels: 5 });
  assert.deepEqual([typo.time, typo.wisps, typo.speed, typo.lightRadius, typo.sniffShow, typo.sizes.clearing], [45, 6, 260, 165, 1, 2.4]);
  assert.deepEqual([typo.assets.floor, typo.assets.herb, typo.assets.tree1], [`${ART}floor.jpg`, 'h.png', null], 'a typo the default, null a placeholder');
  assert.equal(H.normalize({ sizes: { clearing: 50 } }).sizes.clearing, 9.6);
});
t('normalize: the floors: accel ≥ 3 × speed, glint ≥ light, glade ≥ light + 80 (≤ 400), time ≥ the winnable floor', () => {
  assert.equal(H.normalize({ speed: 450 }).accel, 1350);
  assert.equal(H.normalize({ speed: 450, accel: 500 }).accel, 1350);
  assert.equal(H.normalize({ lightRadius: 300, glintRange: 150 }).glintRange, 300);
  assert.equal(H.normalize({ glintRange: 900 }).glintRange, 400);
  assert.equal(H.normalize({ lightRadius: 300, gladeRange: 240 }).gladeRange, 380);
  assert.equal(H.normalize({ lightRadius: 320 }).gladeRange, 400);
  assert.equal(H.normalize({ gladeRange: 999 }).gladeRange, 400);
  assert.equal(H.normalize({ lightRadius: 145, gladeRange: 240 }, 'hard').gladeRange, 240);
  const slow = H.normalize({ speed: 100, daze: 2, immune: 1, time: 30 }, 'hard'); // 1.3 × 3600 / 100 + 3 × 3 + 3
  assert.ok(near(slow.time, 58.8, 1e-9), String(slow.time));
  assert.equal(H.normalize({ time: 10 }).time, 30);
  assert.equal(H.normalize({ time: 999 }).time, 300);
  assert.ok(near(H.normalize({ speed: 150 }, 'hard').time, 1.3 * 3600 / 150 + 3 * 3 + 3), 'Těžká at speed 150: 43.2');
});
t('normalize: wispsOnWay ≤ min(3, wisps); whole numbers only; seed reduced; a JSON __proto__ sets nothing', () => {
  assert.equal(H.normalize({ wisps: 1 }, 'hard').wispsOnWay, 1);
  assert.equal(H.normalize({ wisps: 0 }, 'hard').wispsOnWay, 0);
  assert.equal(H.normalize({ wispsOnWay: 9 }, 'easy').wispsOnWay, 3);
  assert.equal(H.normalize({ wispsOnWay: 1.5 }, 'easy').wispsOnWay, 1);
  assert.equal(H.normalize({ seed: -1 }).seed, 4294967295);
  assert.equal(H.normalize({ seed: 1.5 }).seed, null);
  const p = H.normalize(JSON.parse('{"__proto__": {"time": 99, "speed": 500}, "sniff": {"__proto__": {"show": 4}}}'));
  assert.deepEqual([p.time, p.speed, p.sniffShow], [45, 260, 1]);
  assert.equal({}.time, undefined);
});

// -------------------------------------------------------------- generator ---

const SEEDS = 300;
const FOREST_CACHE = Object.fromEntries(H.LEVELS.map((level) => {
  const cfg = H.normalize({}, level);
  return [level, { cfg, list: Array.from({ length: SEEDS }, (_, i) => H.generate(cfg, i + 1)) }];
}));
/** Every rule of the generator on a forest (the fallback too). */
function forestProblems(cfg, f) {
  const bad = [];
  const { clearings: cl, herbs, wisps, start } = f;
  if (cl.length !== cfg.clearings) bad.push(`${cl.length} clearings`);
  if (start.x !== cl[0].x || start.y !== cl[0].y || !cl[0].start) bad.push('the start isn\'t clearing 0');
  cl.forEach((a, i) => {
    if (i > 0 && (a.x < cfg.edgeMargin || a.y < cfg.edgeMargin || a.x > 3200 - cfg.edgeMargin || a.y > 1800 - cfg.edgeMargin)) bad.push(`margin ${i}`);
    if (!(a.r >= cfg.clearingRadius[0] && a.r <= cfg.clearingRadius[1])) bad.push(`radius ${i}`);
    cl.forEach((b, j) => { if (j > i && dist(a, b) < cfg.clearingGap) bad.push(`gap ${i}-${j}`); });
  });
  if (herbs.length !== 3 || new Set(herbs).size !== 3 || herbs.includes(0)) bad.push('herbs');
  herbs.forEach((h, i) => {
    if (dist(cl[h], start) < cfg.herbFromStart) bad.push(`herb ${i} near the start`);
    herbs.forEach((g, j) => { if (j > i && dist(cl[h], cl[g]) < cfg.herbApart) bad.push(`herbs ${i}-${j} near`); });
  });
  const tour = H.shortestTour(start, herbs.map((i) => cl[i])).length;
  if (tour < cfg.tourWindow[0] || tour > cfg.tourWindow[1]) bad.push(`tour ${tour}`);
  if (wisps.length !== cfg.wisps || new Set(wisps).size !== wisps.length) bad.push(`${wisps.length} wisps, not ${cfg.wisps}`);
  for (const w of wisps) {
    if (w === 0 || herbs.includes(w)) bad.push(`wisp on ${w}`);
    if (dist(cl[w], start) < cfg.wispFromStart) bad.push(`wisp ${w} near the start`);
  }
  if (H.onWayOf(cfg, f, wisps).length < cfg.wispsOnWay) bad.push('too few on the way');
  return bad;
}
t(`generate: every rule exactly on ${SEEDS} seeds per level (clearings, gaps, margins, herbs, the tour window, the wisps)`, () => {
  for (const level of H.LEVELS) {
    const { cfg, list } = FOREST_CACHE[level];
    for (const f of list) {
      assert.equal(f.fallback, false, `${level} seed ${f.seed} fell back`);
      assert.deepEqual(forestProblems(cfg, f), [], `${level} seed ${f.seed}`);
    }
  }
});
t('generate: exactly `wisps` wisps for every wisps 0–10 (fewer than wispsOnWay too); the same seed → the same forest', () => {
  for (let wisps = 0; wisps <= 10; wisps += 1) {
    for (const level of H.LEVELS) {
      const cfg = H.normalize({ wisps }, level);
      for (let seed = 1; seed <= 10; seed += 1) assert.deepEqual(forestProblems(cfg, H.generate(cfg, seed)), [], `${level} wisps ${wisps} seed ${seed}`);
    }
  }
  const cfg = H.normalize({}, 'hard');
  assert.deepEqual(H.generate(cfg, 77), H.generate(cfg, 77));
  assert.notDeepEqual(H.generate(cfg, 77).herbs.map((i) => H.generate(cfg, 77).clearings[i]), H.generate(cfg, 78).herbs.map((i) => H.generate(cfg, 78).clearings[i]));
});
t('generate: candidates per level under fixed maxima (the measured worst × 2), counted, never timed', () => {
  const MAX = { easy: 90, normal: 90, hard: 440 };
  for (const level of H.LEVELS) {
    const worst = Math.max(...FOREST_CACHE[level].list.map((f) => f.candidates));
    assert.ok(worst <= MAX[level], `${level}: ${worst} candidates`);
  }
});
t('fallback: maxCandidates 0 falls back on every seed (a warning each); it keeps every rule for every level, wisps 0–10 × wispsOnWay 0–3; mirrored by the seed', () => {
  warnings.length = 0;
  for (const level of H.LEVELS) {
    for (let wisps = 0; wisps <= 10; wisps += 1) {
      for (let onWay = 0; onWay <= 3; onWay += 1) {
        const cfg = H.normalize({ wisps, wispsOnWay: onWay }, level);
        for (const seed of [0, 1, 2, 3]) {
          const f = H.generate(cfg, seed, { maxCandidates: 0 });
          assert.equal(f.fallback, true);
          assert.deepEqual(forestProblems(cfg, f), [], `${level} wisps ${wisps} onWay ${onWay} seed ${seed}`);
        }
      }
    }
  }
  assert.equal(warnings.length, 3 * 11 * 4 * 4);
  const cfg = H.normalize({});
  const xs = [0, 1, 2, 3].map((s) => JSON.stringify(H.fallback(cfg, s).herbs.map((i) => H.fallback(cfg, s).clearings[i])));
  assert.equal(new Set(xs).size, 4, 'four mirror images');
});
t('shortestTour: against a brute force on random points', () => {
  const r = H.rng(5);
  const pt = () => ({ x: r() * 3200, y: r() * 1800 });
  for (let k = 0; k < 200; k += 1) {
    const start = pt();
    {
      const pts = Array.from({ length: 3 }, pt);
      let best = Infinity;
      const perm = (left, at, len) => {
        if (!left.length) { best = Math.min(best, len); return; }
        for (const p of left) perm(left.filter((q) => q !== p), p, len + dist(at, p));
      };
      perm(pts, start, 0);
      assert.ok(near(H.shortestTour(start, pts).length, best, 1e-6));
    }
  }
});

// ----------------------------------------------------------------- the round ---

t('step: the speed and the acceleration caps; a released target slows within arrive, a held one doesn\'t', () => {
  const s = round();
  const d = s.dragon;
  const target = { x: d.x + 1000, y: d.y };
  H.step(s, H.STEP, { target });
  assert.ok(near(Math.hypot(d.vx, d.vy), 1100 * H.STEP, 1e-6), 'accel');
  run(s, 1, { target });
  assert.ok(near(Math.hypot(d.vx, d.vy), 260, 1e-6), 'speed');
  const a = round();
  const b = round();
  for (const st of [a, b]) run(st, 1, { target: { x: st.dragon.x + 2000, y: st.dragon.y } });
  const close = (st) => ({ x: st.dragon.x + 50, y: st.dragon.y });
  const ta = close(a); const tb = close(b);
  run(a, 0.1, { target: ta });
  run(b, 0.1, { target: tb, held: true });
  assert.ok(Math.hypot(a.dragon.vx, a.dragon.vy) < 230, `released: ${Math.hypot(a.dragon.vx, a.dragon.vy)}`);
  assert.ok(Math.hypot(b.dragon.vx, b.dragon.vy) > 255, 'held: full speed');
  const c = round();
  run(c, 4, { target: { x: c.dragon.x + 300, y: c.dragon.y } });
  assert.ok(dist(c.dragon, { x: c.forest.start.x + 300, y: c.forest.start.y }) < 5, 'arrives and hovers');
});
t('step: keys over the target, at the same speed; the world clamp zeroes the outward velocity', () => {
  const s = round();
  run(s, 1, { target: { x: 0, y: 0 }, dir: { x: 1, y: 0 } });
  assert.ok(s.dragon.vx > 255 && Math.abs(s.dragon.vy) < 1e-6);
  const e = round();
  run(e, 20, { dir: { x: -1, y: -1 } });
  assert.deepEqual([e.dragon.x, e.dragon.y, e.dragon.vx, e.dragon.vy], [70, 70, 0, 0]);
  run(e, 20, { dir: { x: 1, y: 1 } });
  assert.deepEqual([e.dragon.x, e.dragon.y], [3130, 1730]);
});
t('sniff: once per press, the show, the cooldown from the press; refused while recharging, while dazed, after the decision; the arrow to the nearest unfound herb', () => {
  const s = round('normal', 3);
  H.step(s, H.STEP, { sniff: true });
  assert.deepEqual(s.events.map((e) => e.type), ['sniff']);
  assert.ok(near(s.sniffUntil, H.STEP + 1) && near(s.sniffReadyAt, H.STEP + 10));
  H.step(s, H.STEP, { sniff: true });
  assert.deepEqual(s.events, []);
  run(s, 10 - 2 * H.STEP);
  H.step(s, H.STEP, { sniff: true });
  assert.deepEqual(s.events.map((e) => e.type), ['sniff'], 'ready 10 s after the press');
  const near3 = [...s.herbs].sort((a, b) => dist(a, s.dragon) - dist(b, s.dragon));
  assert.equal(H.nearestHerb(s), near3[0]);
  near3[0].found = true;
  assert.equal(H.nearestHerb(s), near3[1], 'the nearest not yet found');
  const z = round('normal', 3);
  z.dragon.dazedUntil = 5;
  H.step(z, H.STEP, { sniff: true });
  assert.equal(z.sniffs, 0, 'dazed');
  z.outcome = 'failure';
  z.dragon.dazedUntil = 0;
  H.step(z, H.STEP, { sniff: true });
  assert.equal(z.sniffs, 0, 'decided');
  assert.equal(H.canSniff(round()), true);
});
t('found: inside pickRadius only, once, its event; the score', () => {
  const s = round('normal', 4);
  const h = s.herbs[0];
  s.dragon.x = h.x + 49;
  s.dragon.y = h.y;
  H.step(s, 1e-9);
  assert.equal(s.found, 0);
  s.dragon.x = h.x + 47;
  H.step(s, 1e-9);
  assert.deepEqual([s.found, h.found, s.events.map((e) => e.type)], [1, true, ['found']]);
  H.step(s, 1e-9);
  assert.equal(s.found, 1);
  assert.equal(H.hudView(s).score, '1 z 3');
});
/** A state with its forest's wisps, and its wisp 0 (each check puts the dragon where it needs it). */
function wispRound(level = 'normal', seed = 5) {
  const s = round(level, seed, { keepWisps: true });
  const w = s.wisps[0];
  return { s, w };
}
t('daze: its length, the loop round where it was (radius 45), input ignored, then immune; the wisp moved off out of sight, away from unfound herbs; the velocity zeroed after', () => {
  const { s, w } = wispRound();
  const from = w.clearing;
  s.dragon.x = w.x;
  s.dragon.y = w.y + 30;
  H.step(s, H.STEP);
  assert.deepEqual(s.events.map((e) => e.type), ['daze']);
  assert.ok(near(s.dragon.dazedUntil - s.t, 1.6, 1e-9));
  assert.notEqual(w.clearing, from);
  const c = s.forest.clearings[w.clearing];
  assert.ok(dist(c, s.dragon) > s.cfg.glintRange + s.cfg.wispDrift + 2 * s.cfg.dazeRadius, 'out of sight');
  for (const h of s.herbs) assert.ok(dist(c, h) >= 500, 'away from the herbs');
  assert.ok(![0, ...s.herbs.map((h) => h.clearing), ...s.wisps.filter((x) => x !== w).map((x) => x.clearing)].includes(w.clearing), 'free');
  const centre = { x: s.dragon.cx, y: s.dragon.cy };
  for (let i = 0; i < 90; i += 1) {
    H.step(s, H.STEP, { target: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, sniff: true });
    assert.ok(near(dist(s.dragon, centre), 45, 1e-6), 'on the loop');
  }
  assert.equal(s.sniffs, 0);
  run(s, 0.2);
  assert.ok(s.t > s.dragon.dazedUntil);
  assert.ok(Math.hypot(s.dragon.vx, s.dragon.vy) < 20, 'the loop\'s speed not carried out');
  assert.ok(near(s.dragon.immuneUntil, s.dragon.dazedUntil + 1));
  // The relocation on many forests and levels: free, out of sight, away from every unfound herb (or the fallback).
  let moves = 0;
  for (const level of H.LEVELS) {
    for (let seed = 1; seed <= 40; seed += 1) {
      const r = round(level, seed, { keepWisps: true });
      if (!r.wisps.length) continue;
      r.herbs[seed % 3].found = true; // a found herb no longer keeps them away
      const wi = r.wisps[seed % r.wisps.length];
      r.dragon.x = wi.x;
      r.dragon.y = wi.y;
      const before = r.relocFallbacks;
      H.step(r, H.STEP);
      if (r.relocFallbacks > before) continue;
      moves += 1;
      const cl = r.forest.clearings[wi.clearing];
      assert.ok(dist(cl, r.dragon) > r.cfg.glintRange + r.cfg.wispDrift + 2 * r.cfg.dazeRadius, `${level} seed ${seed}: in sight`);
      for (const h of r.herbs) if (!h.found) assert.ok(dist(cl, h) >= 500, `${level} seed ${seed}: near a herb`);
      assert.ok(![0, ...r.herbs.map((h) => h.clearing), ...r.wisps.filter((x) => x !== wi).map((x) => x.clearing)].includes(wi.clearing), 'free');
    }
  }
  assert.ok(moves > 100, `${moves} relocations checked`);
});
t('daze: immune for `immune` s, and until the dragon was once 2 × wispHit from every wisp (no daze loop)', () => {
  const { s } = wispRound();
  const w2 = s.wisps[1];
  s.wisps[0].clearing = w2.clearing; // a second wisp on the same glade
  s.wisps[0].phase = w2.phase;
  s.dragon.x = w2.x;
  s.dragon.y = w2.y;
  H.step(s, H.STEP);
  assert.equal(s.dazes, 1);
  // Hold the dragon on the other wisp past the immunity: never dazed again until it has left.
  const stay = s.wisps.find((x) => dist(x, s.dragon) < 60);
  for (let i = 0; i < 240; i += 1) {
    if (stay) { s.dragon.x = stay.x; s.dragon.y = stay.y; }
    H.step(s, H.STEP);
  }
  assert.equal(s.dazes, 1, 'not dazed while it never left');
  assert.equal(s.dragon.leftWisps, false);
});
t('daze: no free clearing out of sight → the free clearing farthest from the dragon; the loop\'s centre kept inside at the edge', () => {
  const s = round('normal', 6, { config: { glintRange: 400, wisps: 10 }, keepWisps: true });
  s.cfg = { ...s.cfg, glintRange: 4000 };
  const w = s.wisps[0];
  s.dragon.x = w.x;
  s.dragon.y = w.y;
  H.step(s, H.STEP);
  assert.equal(s.relocFallbacks, 1);
  const taken = new Set([0, ...s.herbs.map((h) => h.clearing), ...s.wisps.filter((x) => x !== w).map((x) => x.clearing)]);
  const free = s.forest.clearings.map((_, i) => i).filter((i) => !taken.has(i));
  const far = Math.max(...free.map((i) => dist(s.forest.clearings[i], s.dragon)));
  assert.ok(near(dist(s.forest.clearings[w.clearing], s.dragon), far, 1e-6) || free.length === 0);
  const e = round('normal', 6, { keepWisps: true });
  e.wisps = [{ clearing: e.wisps[0].clearing, phase: 0, x: 0, y: 0 }];
  e.forest = { ...e.forest, clearings: e.forest.clearings.map((c, i) => (i === e.wisps[0].clearing ? { ...c, x: 75, y: 75 } : c)) };
  e.cfg = { ...e.cfg, wispDrift: 0 };
  e.dragon.x = 70;
  e.dragon.y = 70;
  H.step(e, H.STEP);
  assert.equal(e.dazes, 1);
  assert.ok(e.dragon.cx >= 115 && e.dragon.cy >= 115, `centre ${e.dragon.cx}, ${e.dragon.cy}`);
  const before = { x: 70, y: 70 };
  H.step(e, H.STEP); // the loop's first point: near the dragon, not a jump to the moved centre's far side
  assert.ok(dist(e.dragon, before) < 50 && Math.abs(dist(e.dragon, { x: e.dragon.cx, y: e.dragon.cy }) - 45) < 1e-6, `moved ${dist(e.dragon, before).toFixed(1)}`);
});
t('dawn: failure on exactly step ceil(time / STEP) (45 and 44.571 s); dawn once; endAt after dawnHold; nothing found or dazed after', () => {
  for (const time of [45, 44.571]) {
    const s = round('normal', 7, { config: { time } });
    let steps = 0;
    while (!s.outcome) { H.step(s, H.STEP); steps += 1; }
    assert.equal(steps, Math.ceil(time / H.STEP - 1e-6), `time ${time}`);
    assert.deepEqual(s.events.map((e) => e.type), ['dawn']);
    assert.equal(s.outcome, 'failure');
    assert.ok(near(s.endAt, s.decidedAt + 1.8));
    const h = s.herbs[0];
    s.dragon.x = h.x;
    s.dragon.y = h.y;
    let types = [];
    for (let i = 0; i < 300 && !H.finished(s); i += 1) { H.step(s, H.STEP, { sniff: true }); types = types.concat(s.events.map((e) => e.type)); }
    assert.ok(H.finished(s), 'ended after dawnHold');
    assert.deepEqual(types, [], 'nothing after the decision');
    assert.equal(s.found, 0);
  }
});
t('the end of a lost round waits for quiet: input every 0.7 s holds it, 1.5 s without ends it, at most 15 s after the dawn; a win doesn\'t wait', () => {
  const s = round('normal', 7, { config: { time: 30 } });
  while (!s.outcome) H.step(s, H.STEP);
  const dawn = s.t;
  let next = s.t;
  while (s.t < dawn + 6) { // a child tapping on every 0.7 s
    if (s.t >= next) { H.noteInput(s); next += 0.7; }
    H.step(s, H.STEP);
    assert.equal(H.finished(s), false, `ended at ${(s.t - dawn).toFixed(2)} s while tapping`);
  }
  const quietFrom = s.lastInput;
  for (let i = 0; i < 600 && !H.finished(s); i += 1) H.step(s, H.STEP);
  assert.ok(Math.abs(s.t - quietFrom - 1.5) < 0.02, `${(s.t - quietFrom).toFixed(3)} s after the last tap`);
  const mash = round('normal', 7, { config: { time: 30 } });
  while (!mash.outcome) H.step(mash, H.STEP);
  for (let i = 0; i < 1200 && !H.finished(mash); i += 1) { H.noteInput(mash); H.step(mash, H.STEP); }
  assert.ok(H.finished(mash) && Math.abs(mash.t - mash.decidedAt - 15) < 0.02, 'capped 15 s after the dawn');
  const won = round('normal', 8);
  for (const h of won.herbs) { won.dragon.x = h.x; won.dragon.y = h.y; H.step(won, H.STEP); }
  for (let i = 0; i < 600 && !H.finished(won); i += 1) { H.noteInput(won); H.step(won, H.STEP); }
  assert.ok(Math.abs(won.t - won.decidedAt - 1.2) < 0.02, 'a win ends after winHold whatever the input');
});
t('win: the third herb before dawn → victory once, the last burst held winHold; a herb on the dawn step still wins', () => {
  const s = round('normal', 8);
  for (const h of s.herbs.slice(0, 2)) { s.dragon.x = h.x; s.dragon.y = h.y; H.step(s, H.STEP); }
  const last = s.herbs[2];
  s.dragon.x = last.x;
  s.dragon.y = last.y;
  H.step(s, H.STEP);
  assert.deepEqual(s.events.map((e) => e.type), ['found', 'win']);
  assert.ok(near(s.endAt - s.decidedAt, 1.2));
  const late = round('normal', 8, { config: { time: 30 } });
  for (const h of late.herbs.slice(0, 2)) { late.dragon.x = h.x; late.dragon.y = h.y; H.step(late, H.STEP); }
  while (late.t < 30 - 1.5 * H.STEP) H.step(late, H.STEP);
  late.dragon.x = late.herbs[2].x;
  late.dragon.y = late.herbs[2].y;
  H.step(late, H.STEP);
  assert.equal(late.outcome, 'victory');
});
t('searched: a glade added on the step its centre first comes within lightRadius, never removed; gladeAlpha 0.3 × the fade, 0 in the light', () => {
  const s = round('normal', 9);
  assert.ok(s.searched.has(0), 'the start');
  const target = s.forest.clearings.map((c, i) => [c, i]).filter(([, i]) => i > 0).sort((a, b) => dist(a[0], s.dragon) - dist(b[0], s.dragon))[0];
  const [c, i] = target;
  assert.equal(s.searched.has(i), false);
  let steps = 0;
  while (!s.searched.has(i)) {
    const before = dist(c, s.dragon);
    H.step(s, H.STEP, { target: c, held: true });
    steps += 1;
    assert.ok(steps < 600);
    if (s.searched.has(i)) assert.ok(dist(c, s.dragon) <= s.cfg.lightRadius && before > s.cfg.lightRadius);
  }
  run(s, 5, { dir: { x: -1, y: 0 } });
  assert.ok(s.searched.has(i), 'never removed');
  assert.equal(H.gladeAlpha(s, i), 0);
  const fresh = round('normal', 9);
  const place = (d) => { fresh.dragon.x = c.x - d; fresh.dragon.y = c.y; };
  place(370);
  assert.equal(H.gladeAlpha(fresh, i), 0.3);
  place(390);
  assert.ok(near(H.gladeAlpha(fresh, i), 0.15));
  place(401);
  assert.equal(H.gladeFade(fresh, i), 0);
  place(100);
  assert.equal(H.gladeFade(fresh, i), 0, 'inside the light');
});
t('glintAlpha, lightAlpha and heat at their ends', () => {
  const s = round('normal', 10);
  const p = (d) => ({ x: s.dragon.x + d, y: s.dragon.y });
  assert.deepEqual([H.glintAlpha(s, p(170)), H.glintAlpha(s, p(255)), H.glintAlpha(s, p(340)), H.glintAlpha(s, p(500))], [1, 0.5, 0, 0]);
  assert.deepEqual([H.lightAlpha(s.cfg, 145), H.lightAlpha(s.cfg, 155), H.lightAlpha(s.cfg, 165)], [1, 0.5, 0]);
  const h = H.nearestHerb(s);
  const at = (d) => { s.dragon.x = h.x - d; s.dragon.y = h.y; return H.heat(s); };
  assert.deepEqual([at(1600), at(1500), at(900), at(300), at(10)], [0, 0, 0.5, 1, 1]);
  assert.equal(H.wispGold(s, p(254)), true);
  assert.equal(H.wispGold(s, p(256)), false);
});
t('advance: uneven frames never step over STEP, the time adds up; one advance(1/30) = two step(1/60); a find in a frame\'s first step returned; one press, one sniff', () => {
  const patterns = [[1 / 144], [1 / 50], [1 / 30], [0.005, 0.1, 0.017, 0.033, 0.061, 0.0091]];
  for (const pattern of patterns) {
    const s = round('normal', 11);
    let total = 0;
    for (let i = 0; i < 200; i += 1) {
      const dt = pattern[i % pattern.length];
      const t0 = s.t;
      const evs = H.advance(s, dt, { dir: { x: 1, y: 0.3 } });
      assert.ok(Array.isArray(evs));
      total += dt;
      assert.ok(Math.abs(s.t - total) < 1e-9, 'time');
      assert.ok(s.t - t0 <= dt + 1e-12);
    }
  }
  const a = round('normal', 12);
  const b = round('normal', 12);
  const input = { target: { x: 2000, y: 400 }, held: true };
  for (let i = 0; i < 300; i += 1) {
    H.advance(a, 1 / 30, input);
    H.step(b, H.STEP, input);
    H.step(b, H.STEP, input);
  }
  assert.deepEqual([a.t, a.dragon], [b.t, b.dragon]);
  const f = round('normal', 13);
  const h = f.herbs[0];
  f.dragon.x = h.x + 40;
  f.dragon.y = h.y;
  const evs = H.advance(f, 1 / 30, {});
  assert.deepEqual(evs.map((e) => e.type), ['found']);
  const once = round('normal', 13, { config: { sniff: { cooldown: 0 } } });
  assert.deepEqual(H.advance(once, 1 / 30, { sniff: true }).map((e) => e.type), ['sniff']);
});

// ------------------------------------------------------------------- trees ---

t('placeTrees: never on a clearing, never in front of a clearing\'s protected box (the box rule and sampled points); 560–700 a forest; every kind of tree in every forest; the same seed → the same trees; the linden at the start\'s back rim', () => {
  for (const level of H.LEVELS) {
    for (const f of FOREST_CACHE[level].list.slice(0, 100)) {
      const trees = H.placeTrees(f, f.seed);
      const grid = trees.filter((tr) => !tr.linden);
      assert.ok(grid.length >= 560 && grid.length <= 700, `${level} seed ${f.seed}: ${grid.length} trees`);
      for (const tr of grid) {
        for (const c of f.clearings) assert.ok(dist(tr, c) >= c.r + 25, 'on a clearing');
        const b = H.treeBox(tr);
        for (const c of f.clearings) {
          if (tr.x + tr.y <= c.x + c.y) continue; // behind: drawn first
          const p = H.protectedBox(c);
          // sampled points of the protected box
          for (const [px, py] of [[p.x0, p.y0], [p.x1, p.y0], [p.x0, p.y1], [p.x1, p.y1], [(p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2]]) {
            assert.ok(!(px > b.x0 && px < b.x1 && py > b.y0 && py < b.y1), `${level} seed ${f.seed}: a tree in front of clearing ${f.clearings.indexOf(c)}`);
          }
        }
        assert.ok(Number.isInteger(tr.variant) && tr.variant >= 0 && tr.variant < H.TREE.variants);
      }
      const used = new Set(grid.map((tr) => tr.variant));
      assert.equal(used.size, H.TREE.variants, `${level} seed ${f.seed}: a mix of every tree (${used.size} of ${H.TREE.variants})`);
      const linden = trees.filter((tr) => tr.linden);
      assert.equal(linden.length, 1);
      assert.equal(H.TREE.kinds[linden[0].variant], 'linden', 'the old linden is a linden');
      assert.ok(linden[0].x + linden[0].y < f.start.x + f.start.y, 'behind the start');
    }
  }
  const f = FOREST_CACHE.normal.list[0];
  assert.deepEqual(H.placeTrees(f, 5), H.placeTrees(f, 5));
});

// ------------------------------------------------------------------ facing ---

t('facing: each single arrow from each facing, the 15° band on both sides of every edge, kept while hovering and dazed', () => {
  const ALL = ['downLeft', 'downRight', 'upLeft', 'upRight'];
  const arrows = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const expect = {
    up: { downLeft: 'upLeft', downRight: 'upRight', upLeft: 'upLeft', upRight: 'upRight' },
    down: { downLeft: 'downLeft', downRight: 'downRight', upLeft: 'downLeft', upRight: 'downRight' },
    left: { downLeft: 'downLeft', downRight: 'downLeft', upLeft: 'upLeft', upRight: 'upLeft' },
    right: { downLeft: 'downRight', downRight: 'downRight', upLeft: 'upRight', upRight: 'upRight' },
  };
  for (const [name, [x, y]] of Object.entries(arrows)) for (const prev of ALL) assert.equal(H.facing(prev, x * 260, y * 130), expect[name][prev], `${name} from ${prev}`);
  const deg = (a) => (a * Math.PI) / 180;
  const v = (a) => [Math.cos(deg(a)) * 200, Math.sin(deg(a)) * 200];
  // downRight's quadrant is 0..90°: kept until 15° outside it, then the quadrant containing the angle.
  for (const [a, out] of [[-14, 'downRight'], [-16, 'upRight'], [104, 'downRight'], [106, 'downLeft'], [45, 'downRight']]) {
    assert.equal(H.facing('downRight', ...v(a)), out, `${a}°`);
  }
  for (const [a, out] of [[194, 'upLeft'], [196, 'upLeft'], [166, 'upLeft'], [164, 'downLeft'], [-76, 'upLeft'], [-74, 'upRight']]) {
    assert.equal(H.facing('upLeft', ...v(a)), out, `${a}° from upLeft`);
  }
  assert.equal(H.facing('upLeft', 19, 0), 'upLeft', 'hovering');
  assert.equal(H.facing('upLeft', 260, 0, true), 'upLeft', 'dazed');
});

t('EVENT_SOUNDS: each a key of DEFAULTS.sounds; the herb\'s protected box covers its drawn picture and glint (10 px a side)', () => {
  const box = H.protectedBox({ x: 1000, y: 500 });
  const s = H.ISO.toScreen(1000, 500);
  assert.ok(box.x0 <= s.x - H.HERB.w / 2 - 10 && box.x1 >= s.x + H.HERB.w / 2 + 10, 'across');
  assert.ok(box.y0 <= s.y - Math.max(H.HERB.h, H.HERB.glintUp + 10) && box.y1 >= s.y, 'up and down');
  for (const name of Object.values(H.EVENT_SOUNDS)) assert.ok(Object.hasOwn(H.DEFAULTS.sounds, name), name);
});
t('sounds: every DEFAULTS.sounds path names a file ≤ 25 KB (D54), in git', () => {
  const files = Object.entries(H.DEFAULTS.sounds).filter(([, src]) => src !== null).map(([name, src]) => {
    const f = `public/${src}`;
    assert.ok(fs.existsSync(`${root}/${f}`), `sounds.${name}: ${f} is missing (bash scripts/build-herb-sfx.sh)`);
    assert.ok(fs.statSync(`${root}/${f}`).size <= 25 * 1024, `sounds.${name}: ${fs.statSync(`${root}/${f}`).size} bytes`);
    return f;
  });
  if (process.env.NO_GIT === '1') return;
  const tracked = execFileSync('git', ['-C', root, 'ls-files', ...files], { encoding: 'utf8' }).split('\n').filter(Boolean);
  for (const f of files) assert.ok(tracked.includes(f), `not in git: ${f}`);
});

// ----------------------------------------------------------------- balance ---

// The players (the plan's Balance table). sniffRate: presses per second when nothing else guides it (99: whenever ready);
// arrowNoise: the arrow read on screen (rad); aim: a tap's error on screen (game px); notice / colour / recognize: a
// wisp told from a glint (per second from its drifting / per look when gold / per look in the light); sloppy: flies into
// a known wisp anyway; reaction: s between decisions; commit: s it follows the arrow.
const PLAYERS = {
  optimal: { omniscient: true },
  adult: { sniffRate: 99, arrowNoise: 0.12, notice: 0.3, colour: 0.8, recognize: 0.9, sloppy: 0.1, reaction: 0.25, aim: 10, commit: 2 },
  age11: { sniffRate: 99, arrowNoise: 0.3, notice: 0.12, colour: 0.55, recognize: 0.65, sloppy: 0.2, reaction: 0.35, aim: 18, commit: 2 },
  age8: { sniffRate: 99, arrowNoise: 0.7, notice: 0.05, colour: 0.35, recognize: 0.45, sloppy: 0.35, reaction: 0.6, aim: 30, commit: 2 },
  careless: { sniffRate: 0.12, arrowNoise: 0.9, notice: 0, colour: 0.2, recognize: 0.3, sloppy: 0.45, reaction: 0.5, aim: 30, commit: 2, wander: true },
  masher: { masher: true, sniffRate: 99, reaction: 0.4, aim: 30, recognize: 0.3, colour: 0.1, notice: 0, sloppy: 0.6, commit: 0 },
};
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
// A glade's snap: a tap within 30 game px of its copy's centre snaps to it, else rule 4 puts it through the body
// (toGround(0, ALTITUDE): ~68 ground px each way down-screen).
const BODY = toGround(0, H.ALTITUDE);

/** Steers round a known wisp between the dragon and the target (unless sloppy this time). */
function avoid(d, target, s, wispIdx, sloppy, r, encounter) {
  for (const i of wispIdx) {
    const w = s.wisps[i];
    if (dist(w, d) > dist(target, d) + 40) continue;
    const dx = target.x - d.x;
    const dy = target.y - d.y;
    const L = Math.hypot(dx, dy) || 1;
    const k = ((w.x - d.x) * dx + (w.y - d.y) * dy) / (L * L);
    if (k < 0 || k > 1.2) continue;
    const px = d.x + k * dx;
    const py = d.y + k * dy;
    if (Math.hypot(w.x - px, w.y - py) > 90) continue;
    if (r && encounter) {
      const key = `${i}:${w.clearing}`;
      if (!encounter.has(key)) encounter.set(key, r() < sloppy);
      if (encounter.get(key)) continue; // flies on regardless
    }
    const side = (w.x - px) * -dy + (w.y - py) * dx > 0 ? -1 : 1;
    return { x: w.x + (-dy / L) * 130 * side, y: w.y + (dx / L) * 130 * side };
  }
  return target;
}

/** One round of a player on a forest; { win, t, found, dazes }. `marks`: false = the searched glades keep their copies
 *  (the player knows only the glades it reached). `aimScale`: the aim error × (a phone's CSS px in game px). */
function play(level, name, seed, { config = {}, marks = true, aimScale = 1, snap = H.SNAP.game } = {}) {
  const P = PLAYERS[name];
  const cfg = H.normalize(config, level);
  const forest = H.generate(cfg, seed);
  const r = H.rng(seed * 7919 + 13);
  const s = H.createState(cfg, forest, H.rng(seed * 31 + 7));
  const known = new Map(); // wisp index → the clearing it was known at
  const encounter = new Map();
  const reached = new Set([0]);
  const aim = (P.aim ?? 0) * aimScale;
  let target = null;
  let held = false;
  let heading = r() * 2 * Math.PI;
  let commitUntil = 0;
  let nextDecision = 0;
  let lastWander = 0;
  let hopTarget = null;
  let sniffPress = false;
  while (!H.finished(s) && s.t < cfg.time + 10) {
    const d = s.dragon;
    if (s.t >= nextDecision && !s.outcome) {
      nextDecision = s.t + (P.reaction ?? 0.25) * (0.8 + 0.4 * r());
      sniffPress = false;
      if (P.omniscient) {
        const left = s.herbs.filter((h) => !h.found);
        target = avoid(d, left[H.shortestTour(d, left).order[0]], s, s.wisps.map((_, i) => i), 0);
        held = false;
      } else {
        for (const [i, w] of s.wisps.entries()) {
          if (known.has(i) && known.get(i) !== w.clearing) known.delete(i); // it flew elsewhere
          if (known.has(i) || dist(d, w) > cfg.glintRange) continue;
          const p = dist(d, w) <= cfg.lightRadius ? Math.max(P.recognize, P.colour) : H.wispGold(s, w) ? P.colour : P.notice * (P.reaction ?? 0.25);
          if (r() < p) known.set(i, w.clearing);
        }
        const lit = (p) => dist(p, d) <= cfg.lightRadius;
        const sees = (p) => (P.masher ? lit(p) : r() < H.glintAlpha(s, p));
        const glints = [...s.herbs.filter((h) => !h.found && sees(h)), ...s.wisps.filter((w, i) => !known.has(i) && sees(w))]
          .sort((a, b) => dist(a, d) - dist(b, d));
        if (H.canSniff(s) && !glints.length && r() < 1 - Math.exp(-P.sniffRate * (P.reaction ?? 0.25))) sniffPress = true;
        if (glints.length) { // a tap on the nearest glint (it snaps; released: the dragon slows as it arrives)
          const g = glints[0];
          const sc = toScreen(g.x, g.y);
          target = avoid(d, toGround(sc.x + gauss(r) * aim, sc.y + gauss(r) * aim), s, [...known.keys()], P.sloppy, r, encounter);
          held = false;
        } else if (P.masher) {
          if (s.t - lastWander > 0.4) {
            const sc = toScreen(d.x, d.y);
            target = toGround(sc.x + (r() * 2 - 1) * 400, sc.y + (r() * 2 - 1) * 250);
            lastWander = s.t;
            held = false;
          }
        } else {
          if (s.t < s.sniffUntil) { // the arrow, read on screen
            const h = H.nearestHerb(s);
            if (h) {
              const a = toScreen(d.x, d.y);
              const b = toScreen(h.x, h.y);
              const th = Math.atan2(b.y - a.y, b.x - a.x) + gauss(r) * P.arrowNoise;
              const q = toGround(a.x + Math.cos(th) * 100, a.y + Math.sin(th) * 100);
              heading = Math.atan2(q.y - d.y, q.x - d.x);
              commitUntil = s.t + P.commit;
            }
          }
          let hop = null;
          if (s.t >= commitUntil) { // the nearest moonlit glade it sees (the careless one: any), seen by its fade
            const options = forest.clearings.map((c, i) => [c, i]).filter(([, i]) => !reached.has(i) && r() < (marks ? H.gladeFade(s, i) : fadeUnmarked(s, i)));
            if (options.length) hop = P.wander ? options[Math.floor(r() * options.length)][0] : options.reduce((a, b) => (dist(b[0], d) < dist(a[0], d) ? b : a))[0];
            if (hop && P.wander && hopTarget && options.some(([c]) => c === hopTarget)) hop = hopTarget;
            hopTarget = hop;
          }
          if (hop) { // a tap on its copy: snapped within 30 game px, else rule 4's point through the body
            const sc = toScreen(hop.x, hop.y);
            const nx = gauss(r) * aim;
            const ny = gauss(r) * aim;
            if (Math.hypot(nx, ny) > snap) {
              const g = toGround(sc.x + nx, sc.y + ny);
              target = { x: g.x + BODY.x, y: g.y + BODY.y };
            } else target = { x: hop.x, y: hop.y };
            target = avoid(d, target, s, [...known.keys()], P.sloppy, r, encounter);
            held = false;
          } else {
            if (P.wander && s.t - lastWander > 3) {
              heading += (r() - 0.5) * 2.5;
              lastWander = s.t;
            }
            const ahead = { x: d.x + Math.cos(heading) * 200, y: d.y + Math.sin(heading) * 200 };
            if (ahead.x < 80 || ahead.x > 3120 || ahead.y < 80 || ahead.y > 1720) heading = Math.atan2(900 - d.y, 1600 - d.x) + (r() - 0.5) * 2;
            target = avoid(d, { x: d.x + Math.cos(heading) * 400, y: d.y + Math.sin(heading) * 400 }, s, [...known.keys()], P.sloppy, r, encounter);
            held = true; // a held finger, re-aimed
          }
        }
      }
    }
    H.step(s, H.STEP, { target, held, sniff: sniffPress });
    if (sniffPress && s.events.some((e) => e.type === 'sniff')) sniffPress = false;
    for (let i = 0; i < forest.clearings.length; i += 1) {
      if (dist(forest.clearings[i], s.dragon) <= 60) reached.add(i); // reached and seen empty: known, whatever the mark
      if (marks && s.searched.has(i)) reached.add(i); // the marks: a searched glade has no copy
    }
  }
  return { win: s.outcome === 'victory', t: s.decidedAt, found: s.found, dazes: s.dazes };
}
/** The copies' fade were the searched glades never marked (for Sára's figures): only distance and the light count. */
function fadeUnmarked(s, i) {
  const d = dist(s.dragon, s.forest.clearings[i]);
  return d <= s.cfg.lightRadius ? 0 : Math.max(0, Math.min(1, (s.cfg.gladeRange - d) / H.LIGHT_EDGE));
}
const rate = (level, name, opts) => {
  let w = 0;
  for (let seed = 1; seed <= FORESTS; seed += 1) if (play(level, name, seed, opts).win) w += 1;
  return (100 * w) / FORESTS;
};

if (BANDS) {
  const rates = {};
  for (const name of ['age8', 'age11', 'adult', 'careless', 'masher']) {
    rates[name] = Object.fromEntries(H.LEVELS.map((level) => [level, rate(level, name)]));
    console.log(`     ${name.padEnd(8)} ${H.LEVELS.map((l) => `${l} ${rates[name][l].toFixed(1)} %`).join(' | ')}`);
  }
  const band = (name, level, lo, hi = 100) => {
    const v = rates[name][level];
    assert.ok(v >= lo && v <= hi, `${name} ${level}: ${v.toFixed(1)} % (band ${lo}–${hi})`);
  };
  t('balance: the 8-year-old ≥ 83 / 36–56 / 10–25 %, the 11-year-old ≥ 94 / 84–96 / 39–60 % (Lehká / Normální / Těžká)', () => {
    band('age8', 'easy', 83);
    band('age8', 'normal', 36, 56);
    band('age8', 'hard', 10, 25);
    band('age11', 'easy', 94);
    band('age11', 'normal', 84, 96);
    band('age11', 'hard', 39, 60);
  });
  t('balance: the ages apart (each level ≥ 5 points; the 11-year-old at or above on Lehká, above on the others)', () => {
    assert.ok(rates.age11.easy >= rates.age8.easy);
    for (const level of ['normal', 'hard']) assert.ok(rates.age11[level] >= rates.age8[level] + 5, level);
    for (const name of ['age8', 'age11']) {
      assert.ok(rates[name].normal + 5 <= rates[name].easy || rates[name].easy === 100, `${name} Lehká vs Normální`);
      assert.ok(rates[name].hard + 5 <= rates[name].normal, `${name} Normální vs Těžká`);
    }
  });
  t('balance: the adult ≥ 96 / ≥ 95 / 65–83 %, the careless child 51–71 / 17–36 %, the masher ≤ 3 % on every level', () => {
    band('adult', 'easy', 96);
    band('adult', 'normal', 95);
    band('adult', 'hard', 65, 83);
    band('careless', 'easy', 51, 71);
    band('careless', 'normal', 17, 36);
    for (const level of H.LEVELS) band('masher', level, 0, 3);
  });
  if (process.env.HERB_EXTRA) {
    for (const name of ['age8', 'age11']) {
      const unmarked = H.LEVELS.map((l) => `${l} ${rate(l, name, { marks: false }).toFixed(1)} %`).join(' | ');
      const phone = H.LEVELS.map((l) => `${l} ${rate(l, name, { aimScale: 2.2, snap: 49 }).toFixed(1)} %`).join(' | ');
      console.log(`     ${name} without the marks: ${unmarked}\n     ${name} on a 568×270 phone (aim × 2.2, snap 49): ${phone}`);
    }
  }
}
t(`balance: the optimal player wins every forest (${FORESTS} a level) within time / 2.1`, () => {
  for (const level of H.LEVELS) {
    const cfg = H.normalize({}, level);
    for (let seed = 1; seed <= FORESTS; seed += 1) {
      const res = play(level, 'optimal', seed);
      assert.ok(res.win && res.t <= cfg.time / 2.1, `${level} seed ${seed}: ${res.win ? res.t.toFixed(1) : 'lost'} s`);
    }
  }
});
t('winnable for every config: the optimal player at the ranges\' 32 corners (arrive 120, pickRadius 20, light 320), time at its floor, wins 40 forests each within 0.85 × time', () => {
  let worst = 0;
  const R = H.RANGES;
  for (const speed of R.speed) for (const daze of R.daze) for (const immune of R.immune) for (const wispHit of R.wispHit) for (const wisps of R.wisps) {
    const cfg = H.normalize({ speed, accel: 3 * speed, daze, immune, wispHit, wisps, wispsOnWay: 3, lightRadius: 320, glintRange: 400, gladeRange: 400, arrive: 120, pickRadius: 20, time: 1, sniff: { show: 1.6, cooldown: 0 } });
    for (let seed = 1; seed <= 40; seed += 1) {
      const s = H.createState(cfg, H.generate(cfg, seed), H.rng(seed));
      while (!H.finished(s) && s.t < cfg.time + 10) {
        const d = s.dragon;
        const left = s.herbs.filter((h) => !h.found);
        let target = left.length ? left[H.shortestTour(d, left).order[0]] : null;
        for (const w of target ? s.wisps : []) { // round the wisps
          const dx = target.x - d.x;
          const dy = target.y - d.y;
          const L = Math.hypot(dx, dy) || 1;
          const k = ((w.x - d.x) * dx + (w.y - d.y) * dy) / (L * L);
          if (k <= 0 || k >= 1) continue;
          const px = d.x + k * dx;
          const py = d.y + k * dy;
          if (Math.hypot(w.x - px, w.y - py) >= cfg.wispHit + 50) continue;
          const side = (w.x - px) * -dy + (w.y - py) * dx > 0 ? -1 : 1;
          target = { x: w.x + (-dy / L) * (cfg.wispHit + 90) * side, y: w.y + (dx / L) * (cfg.wispHit + 90) * side };
          break;
        }
        H.step(s, H.STEP, { target });
      }
      assert.equal(s.outcome, 'victory', `speed ${speed} daze ${daze} immune ${immune} wispHit ${wispHit} wisps ${wisps} seed ${seed}`);
      worst = Math.max(worst, s.decidedAt / cfg.time);
    }
  }
  assert.ok(worst <= 0.85, `worst ${worst.toFixed(3)} of time`);
});

// --------------------------------------------------------------------- art ---

// The deployed pictures (D52) against scripts/cropHerbSprites.mjs's tables (its manifest(): the same numbers from the
// tables and the originals, no files written) and the originals in art/minigames/herb-search/. ~25 s (they decode the
// originals); HERB_ART=0 skips them (the mutation runner's rules mutations).
if (process.env.HERB_ART === '0') process.exit(failures ? 1 : 0);
const C = await import(pathToFileURL(`${root}/scripts/cropHerbSprites.mjs`).href);
const ORIGINALS = `${root}/art/minigames/herb-search`;
const originals = [C.FLOOR.src, ...C.TREES, ...C.GLADES.map(([src]) => src), C.HERB.src, ...Object.values(C.DRAGON).flatMap((set) => set.frames.map(([src]) => src))];
const lost = originals.filter((n) => !fs.existsSync(`${ORIGINALS}/${n}`));
t('art: every original the script names is in art/minigames/herb-search/', () => assert.deepEqual(lost, [], 'restore them from git, or fix scripts/cropHerbSprites.mjs\'s tables'));
if (lost.length) process.exit(1);
const M = C.manifest(ORIGINALS);
const deployed = (name) => PNG.sync.read(fs.readFileSync(`${root}/public/${ART}${name}`));
const original = (name) => PNG.sync.read(fs.readFileSync(`${ORIGINALS}/${name}`));
/** The box of a part's pixels with alpha above `min`: [x0, y0, x1, y1], or null. */
function opaqueBox(png, [rx0, ry0, rx1, ry1] = [0, 0, png.width - 1, png.height - 1], min = 8) {
  let box = null;
  for (let y = ry0; y <= ry1; y += 1) {
    for (let x = rx0; x <= rx1; x += 1) {
      if (png.data[(y * png.width + x) * 4 + 3] <= min) continue;
      if (!box) box = [x, y, x, y];
      else box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
    }
  }
  return box;
}
/** A JPEG's size from its frame header (SOF), no decoder. */
function jpegSize(buf) {
  for (let i = 2; i + 9 < buf.length;) {
    const marker = buf[i + 1];
    if (buf[i] !== 0xff) throw new Error('not a JPEG marker');
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + buf.readUInt16BE(i + 2);
  }
  throw new Error('no SOF');
}

t('art: DEFAULTS.assets name exactly the script\'s pictures; they and their originals on disk and in git', () => {
  const names = Object.keys(M).map((n) => `${ART}${n}`).sort();
  assert.deepEqual(Object.values(H.DEFAULTS.assets).sort(), names);
  const files = names.map((n) => `public/${n}`);
  for (const f of files) assert.ok(fs.existsSync(`${root}/${f}`), `missing: ${f} (node scripts/cropHerbSprites.mjs)`);
  const all = [...files, ...originals.map((n) => `art/minigames/herb-search/${n}`)];
  if (process.env.NO_GIT === '1') return;
  const tracked = execFileSync('git', ['-C', root, 'ls-files', ...all], { encoding: 'utf8' }).split('\n').filter(Boolean);
  for (const f of all) assert.ok(tracked.includes(f), `not in git: ${f}`);
});
t('art: the floor a 2048 × 2048 JPEG (its SOF header); seamless() on a synthetic picture wraps without a seam, featherGlade() fades the 2:1 ellipse\'s rim; footOf() on a synthetic tree', () => {
  assert.deepEqual(jpegSize(fs.readFileSync(`${root}/public/${ART}floor.jpg`)), [C.FLOOR.size, C.FLOOR.size]);
  const W = 40, band = 8;
  const pic = new PNG({ width: W, height: W });
  for (let i = 0; i < W * W * 4; i += 1) pic.data[i] = i % 4 === 3 ? 255 : (i * 37) % 251;
  const out = C.seamless(pic, band);
  const T = W - band;
  assert.deepEqual([out.width, out.height], [T, T]);
  const px = (p, x, y) => [...p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)];
  for (let y = band; y < T; y += 1) {
    assert.deepEqual(px(out, 0, y), px(pic, T, y), 'the first column continues the last one across the wrap');
    assert.deepEqual(px(out, T - 1, y), px(pic, T - 1, y));
    assert.deepEqual(px(out, y, 0), px(pic, y, T), 'the first row continues the last one');
  }
  const glade = new PNG({ width: 64, height: 32 });
  glade.data.fill(255);
  C.featherGlade(glade);
  const r = (x, y) => Math.hypot((x + 0.5 - 32) / 32, (y + 0.5 - 16) / 16); // a pixel centre's radius on the 2:1 ellipse
  for (let y = 0; y < 32; y += 1) {
    for (let x = 0; x < 64; x += 1) {
      const a = px(glade, x, y)[3];
      if (r(x, y) >= 1) assert.equal(a, 0, `at and beyond the rim: ${x}, ${y}`);
      if (r(x, y) <= 1 - C.GLADE_FEATHER) assert.equal(a, 255, `inside the feather: ${x}, ${y}`);
    }
  }
  assert.ok(px(glade, 60, 16)[3] > 0 && px(glade, 60, 16)[3] < 255, 'faded near the rim');
  // footOf: the middle of the opaque pixels in the lowest rows; a picture with none there refused (its foot unknown).
  const tree = new PNG({ width: 20, height: 40 });
  for (let y = 0; y < 40; y += 1) for (let x = 0; x < 20; x += 1) if (y < 30 || (x >= 12 && x <= 15)) tree.data[(y * 20 + x) * 4 + 3] = 255;
  assert.deepEqual(C.footOf(tree), [14, 39], 'the trunk\'s middle on the bottom row');
  for (let i = 3; i < tree.data.length; i += 4) if (tree.data[i] === 255 && i >= 30 * 20 * 4) tree.data[i] = 60;
  assert.throws(() => C.footOf(tree), /no opaque trunk/, 'faint lowest rows: refused');
});
// A picture's coarse silhouette: the mean alpha of an 8 × 8 grid over its opaque box.
function silhouette(png) {
  const [x0, y0, x1, y1] = opaqueBox(png);
  const out = [];
  for (let gy = 0; gy < 8; gy += 1) {
    for (let gx = 0; gx < 8; gx += 1) {
      const ax = x0 + Math.floor(((x1 - x0 + 1) * gx) / 8); const bx = x0 + Math.floor(((x1 - x0 + 1) * (gx + 1)) / 8);
      const ay = y0 + Math.floor(((y1 - y0 + 1) * gy) / 8); const by = y0 + Math.floor(((y1 - y0 + 1) * (gy + 1)) / 8);
      let sum = 0;
      for (let y = ay; y < by; y += 1) for (let x = ax; x < bx; x += 1) sum += png.data[(y * png.width + x) * 4 + 3];
      out.push(sum / 255 / Math.max(1, (bx - ax) * (by - ay)));
    }
  }
  return out;
}
const apart = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
t('art: the trees the script\'s TREES in TREE.kinds\' order (tree_<kind><n>.png), each twice the game\'s cell, its trunk\'s foot at the bottom centre, as large as the cell allows, its own original\'s silhouette', () => {
  assert.deepEqual(C.TREES.map((src) => src.match(/^tree_([a-z]+)\d*\.png$/)?.[1]), H.TREE.kinds, 'the trees\' pictures and herbRules.js\'s TREE.kinds');
  assert.deepEqual(C.TREE_CELL, [2 * H.TREE.w, 2 * H.TREE.h]);
  C.TREES.forEach((src, i) => {
    const name = `tree${i + 1}.png`;
    const p = deployed(name);
    assert.deepEqual([p.width, p.height], C.TREE_CELL, name);
    const [x0, y0, x1] = opaqueBox(p);
    const [fx, fy] = C.footOf(p);
    assert.ok(fy >= p.height - 2 && Math.abs(fx - p.width / 2) <= 3, `${name} (${src}): its foot at ${fx}, ${fy}, not the bottom centre`);
    assert.ok(x0 <= 2 || x1 >= p.width - 3 || y0 <= 2, `${name}: smaller than its cell allows`);
  });
  // A stale file after a reorder of the tables: each deployed tree nearest its own original's silhouette.
  const silhouettes = C.TREES.map((src) => silhouette(original(src)));
  C.TREES.forEach((src, i) => {
    const mine = silhouette(deployed(`tree${i + 1}.png`));
    const d = silhouettes.map((o) => apart(mine, o));
    const nearest = d.indexOf(Math.min(...d));
    assert.equal(nearest, i, `tree${i + 1}.png looks like ${C.TREES[nearest]}, not ${src}: run node scripts/cropHerbSprites.mjs`);
  });
});
t('art: the glades 512 × 256 (2:1), transparent at and beyond the ellipse\'s rim, opaque in the middle; the herb HERB.height tall, its foot at the bottom centre, drawn no wider than HERB.w', () => {
  for (const [, name] of C.GLADES) {
    const p = deployed(name);
    assert.deepEqual([p.width, p.height], C.GLADE_SIZE, name);
    const a = (x, y) => p.data[(y * p.width + x) * 4 + 3];
    for (let y = 0; y < p.height; y += 1) {
      for (let x = 0; x < p.width; x += 1) {
        const r = Math.hypot((x + 0.5 - p.width / 2) / (p.width / 2), (y + 0.5 - p.height / 2) / (p.height / 2));
        if (r >= 1) assert.equal(a(x, y), 0, `${name}: not transparent at and beyond the rim (${x}, ${y})`);
      }
    }
    assert.ok(a(p.width / 2, p.height / 2) > 200, `${name}: the middle`);
  }
  const herb = deployed('herb.png');
  assert.equal(herb.height, C.HERB.height);
  const [fx, fy] = C.footOf(herb);
  assert.ok(fy >= herb.height - 2 && Math.abs(fx - herb.width / 2) <= 3, `herb.png: its foot at ${fx}, ${fy}`);
  assert.ok((herb.width * H.HERB.h) / herb.height <= H.HERB.w, 'the herb drawn wider than HERB.w (its protected box and the dragon\'s fade assume it)');
});
t('art: the dragon\'s strips: DRAGON_ART the script\'s (cell, anchor, stay box, wingspan, frames); ≤ 4096 px wide; every frame ≥ 1 px inside its cell; frame 1\'s wingtips on the pins (both sets one wingspan)', () => {
  for (const name of ['dragon_front.png', 'dragon_back.png']) {
    const m = M[name];
    assert.deepEqual(m.cell, H.DRAGON_ART.cell, `${name}: copy the script's cell into herbRules.js's DRAGON_ART`);
    assert.deepEqual(m.anchor, H.DRAGON_ART.anchor, `${name}: copy the script's anchor into DRAGON_ART`);
    assert.deepEqual(m.stay, H.DRAGON_ART.stay, `${name}: copy the script's stay box into DRAGON_ART`);
    assert.equal(m.frames.length, H.DRAGON_ART.frames);
    assert.equal(C.WINGSPAN, H.DRAGON_ART.wingspan);
    assert.equal(C.DRAWN, H.DRAGON_ART.scale, 'the strips drawn at the scale the script measures the hover box in (DRAGON_ART.scale)');
    const p = deployed(name);
    const [cw, ch] = m.cell;
    assert.deepEqual([p.width, p.height], [cw * H.DRAGON_ART.frames, ch], name);
    assert.ok(p.width <= 4096, 'over a phone\'s texture limit');
    for (let k = 0; k < H.DRAGON_ART.frames; k += 1) {
      const [x0, y0, x1, y1] = opaqueBox(p, [k * cw, 0, k * cw + cw - 1, ch - 1]);
      assert.ok(x0 >= k * cw + 1 && y0 >= 1 && x1 <= k * cw + cw - 2 && y1 <= ch - 2, `${name} frame ${k + 1} touches its cell's edge`);
    }
    const [l, , r] = opaqueBox(p, [0, 0, cw - 1, ch - 1]); // a thin tip's alpha falls in the 10× downscale
    assert.ok(Math.abs(l - m.tips[0][0]) <= 3 && Math.abs(r - m.tips[1][0]) <= 3, `${name}: frame 1's wingtips at ${l}, ${r}, not on the pins (${m.tips[0][0].toFixed(1)}, ${m.tips[1][0].toFixed(1)})`);
    assert.ok(Math.abs(m.tips[1][0] - m.tips[0][0] - C.WINGSPAN) < 1e-6);
  }
});
t('art: the hover box (DRAGON_ART.stay) holds every frame of both strips (mirrored for the right-hand facings), each of its edges reached within 1.5 game px', () => {
  const { cell: [cw, ch], anchor: [ax, ay], scale, stay } = H.DRAGON_ART;
  const ext = [Infinity, Infinity, -Infinity, -Infinity];
  for (const name of ['dragon_front.png', 'dragon_back.png']) {
    const p = deployed(name);
    for (let k = 0; k < H.DRAGON_ART.frames; k += 1) {
      const [x0, y0, x1, y1] = opaqueBox(p, [k * cw, 0, k * cw + cw - 1, ch - 1]);
      const box = [(x0 - k * cw - ax) * scale, (y0 - ay) * scale, (x1 + 1 - k * cw - ax) * scale, (y1 + 1 - ay) * scale];
      const half = Math.max(-box[0], box[2]);
      const at = `${name} frame ${k + 1} [${[-half, box[1], half, box[3]].map((v) => v.toFixed(1))}]`;
      assert.ok(-half >= stay[0] && box[1] >= stay[1] && half <= stay[2] && box[3] <= stay[3], `${at} outside the hover box [${stay}]: run node scripts/cropHerbSprites.mjs, copy its stay`);
      ext[0] = Math.min(ext[0], -half); ext[1] = Math.min(ext[1], box[1]); ext[2] = Math.max(ext[2], half); ext[3] = Math.max(ext[3], box[3]);
    }
  }
  ext.forEach((v, i) => assert.ok(Math.abs(v - stay[i]) <= 1.5, `the hover box's edge ${i} at ${stay[i]}, the art's at ${v.toFixed(1)}`));
});
// Each edit lined up on its frame 1 in the originals, before compositing (after it, the set's `region` is frame 1's own pixels,
// so a check on the strip would pass by construction): on the set's `fit` part, the body round the seam.
const fitError = (A, B, part, s, dx, dy, step = 6) => {
  let sum = 0, n = 0;
  for (let y = part[1]; y <= part[3]; y += step) {
    for (let x = part[0]; x <= part[2]; x += step) {
      const i = (y * A.width + x) * 4;
      if (A.data[i + 3] < 200) continue;
      const bx = Math.round((x - dx) / s), by = Math.round((y - dy) / s);
      const j = (by * B.width + bx) * 4;
      if (bx < 0 || by < 0 || bx >= B.width || by >= B.height || B.data[j + 3] < 128) { sum += 765; n += 1; continue; }
      sum += Math.abs(A.data[i] - B.data[j]) + Math.abs(A.data[i + 1] - B.data[j + 1]) + Math.abs(A.data[i + 2] - B.data[j + 2]);
      n += 1;
    }
  }
  return sum / n;
};
t('art: each dragon edit lined up on its frame 1 (no scale 1 % off fits better; the pinned offset within 1 px of the best; on its set\'s `fit` part)', () => {
  for (const set of Object.values(C.DRAGON)) {
    const A = original(set.frames[0][0]);
    for (const [src, s, dx, dy] of set.frames.slice(1)) {
      const B = original(src);
      const pinned = fitError(A, B, set.fit, s, dx, dy);
      for (const f2 of [0.99, 1.01]) {
        for (let ox = -12; ox <= 12; ox += 2) {
          for (let oy = -12; oy <= 12; oy += 2) {
            assert.ok(fitError(A, B, set.fit, s * f2, dx + ox, dy + oy) >= pinned, `${src}: [${(s * f2).toFixed(4)}, ${dx + ox}, ${dy + oy}] fits better than its pinned [${s}, ${dx}, ${dy}]: re-pin its fit in scripts/cropHerbSprites.mjs (a scratch search from there)`);
          }
        }
      }
      let best = { c: Infinity };
      for (let ox = -2; ox <= 2; ox += 1) {
        for (let oy = -2; oy <= 2; oy += 1) {
          const c = fitError(A, B, set.fit, s, dx + ox, dy + oy, 3);
          if (c < best.c) best = { c, ox, oy };
        }
      }
      assert.ok(Math.abs(best.ox) <= 1 && Math.abs(best.oy) <= 1, `${src} sits ${best.ox}, ${best.oy} px off its frame 1: re-pin it as [${s}, ${dx + best.ox}, ${dy + best.oy}] in scripts/cropHerbSprites.mjs`);
    }
  }
});
t('art: the composite: inside the set\'s region every frame shows frame 1 where it is opaque (the riders and the head don\'t boil); across the region\'s edge over the body no alpha gap and the colour step within 1.5 × frame 1\'s own', () => {
  for (const name of ['dragon_front.png', 'dragon_back.png']) {
    const m = M[name];
    const p = deployed(name);
    const [cw, ch] = m.cell;
    const at = (k, x, y) => {
      const xx = Math.round(x), yy = Math.round(y);
      if (xx < 0 || yy < 0 || xx >= cw || yy >= ch) return null;
      const i = (yy * p.width + k * cw + xx) * 4;
      return p.data.subarray(i, i + 4);
    };
    const mask = C.regionMask(m.region, cw, ch);
    // The edge's points over the body (opaque 3 px on both sides in frame 1 and in the frame) and their normals.
    const edge = [];
    m.region.forEach(([ax, ay], e) => {
      const [bx, by] = m.region[(e + 1) % m.region.length];
      const L = Math.hypot(bx - ax, by - ay);
      for (let d = 0; d <= L; d += 1.5) edge.push({ x: ax + ((bx - ax) * d) / L, y: ay + ((by - ay) * d) / L, nx: -(by - ay) / L, ny: (bx - ax) / L });
    });
    for (let k = 1; k < H.DRAGON_ART.frames; k += 1) {
      let same = 0;
      for (let y = 0; y < ch; y += 1) {
        for (let x = 0; x < cw; x += 1) {
          const f = at(0, x, y), g = at(k, x, y);
          if (mask[y * cw + x] < 0.999 || f[3] < 250) continue;
          assert.ok(Math.abs(f[0] - g[0]) <= 4 && Math.abs(f[1] - g[1]) <= 4 && Math.abs(f[2] - g[2]) <= 4 && g[3] >= f[3] - 1, `${name} frame ${k + 1} at ${x}, ${y}: not frame 1's pixel`);
          same += 1;
        }
      }
      assert.ok(same > 2000, `${name} frame ${k + 1}: only ${same} of frame 1's pixels inside the region`);
      // Where frame 1 is transparent inside the region only a wing may show, never a redrawn rider's ghost (her hair, skin
      // or clothes: bright or saturated).
      for (let y = 0; y < ch; y += 1) {
        for (let x = 0; x < cw; x += 1) {
          const f = at(0, x, y), g = at(k, x, y);
          if (mask[y * cw + x] < 0.999 || f[3] > 8 || g[3] < 128) continue;
          const hi = Math.max(g[0], g[1], g[2]), lo = Math.min(g[0], g[1], g[2]);
          assert.ok(hi - lo < 55 && (g[0] + g[1] + g[2]) / 3 < 155, // the dragon's grey membrane
             `${name} frame ${k + 1} at ${x}, ${y}: a rider's ghost (${[...g]})`);
        }
      }
      let step = 0, own = 0, n = 0, gaps = 0, ownGaps = 0;
      for (const q of edge) {
        const side = (kk, j) => at(kk, q.x + j * q.nx, q.y + j * q.ny);
        const ends = [side(k, -3), side(k, 3), side(0, -3), side(0, 3)];
        if (ends.some((c) => !c || c[3] < 230)) continue;
        const diff = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
        step += diff(ends[0], ends[1]);
        own += diff(ends[2], ends[3]);
        for (let j = -2; j <= 2; j += 1) { gaps += side(k, j)[3] < 128; ownGaps += side(0, j)[3] < 128; }
        n += 1;
      }
      assert.ok(n >= 20, `${name} frame ${k + 1}: only ${n} points of the edge over the body`);
      assert.ok(step <= 1.5 * own, `${name} frame ${k + 1}: the seam's colour step ${(step / n).toFixed(1)} against frame 1's own ${(own / n).toFixed(1)}`);
      assert.ok(gaps <= ownGaps + 3, `${name} frame ${k + 1}: ${gaps} transparent pixels on the seam (frame 1 ${ownGaps})`);
    }
  }
});

process.exit(failures ? 1 : 0);
