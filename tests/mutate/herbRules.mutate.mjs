// Fail-before for tests/herbRules.test.mjs (D50): breaks one rule at a time in a copy of the files it needs and runs the
// test there; every mutation must make it fail (a control run without a mutation must pass).
//   node tests/mutate/herbRules.mutate.mjs [part of a mutation name]
// The quick mutations run with HERB_BANDS=0 (the balance bands skipped: minutes, not an hour); BANDS=1 runs the one
// mutation only the bands can see, with them (its own run: runMutations ends the process).
// The copy: see runMutations.mjs. On Windows in Git Bash: MUTATE_TMP=C:/tmp/claude/mutate node tests/mutate/herbRules.mutate.mjs
import { runMutations } from './runMutations.mjs';

const RULES = 'src/engine/minigames/herbRules.js';
const files = [RULES, 'src/engine/minigames/isoGrid.js', 'src/engine/minigames/configRules.js'];
const QUICK = [
  // the generator's rules
  ['clearings too close', RULES, 'dist(c, p) >= cfg.clearingGap', 'dist(c, p) >= cfg.clearingGap - 100'],
  ['clearings at the edge', RULES, 'x: cfg.edgeMargin + r() * (W - 2 * cfg.edgeMargin)', 'x: r() * W'],
  ['a herb near the start', RULES, 'dist(clearings[i], start) >= cfg.herbFromStart', 'dist(clearings[i], start) >= 0'],
  ['two herbs close', RULES, 'if (dist(clearings[far[a]], clearings[far[b]]) < cfg.herbApart) continue;', ''],
  ['no tour window', RULES, "  if (tour < cfg.tourWindow[0] || tour > cfg.tourWindow[1]) return { fail: 'tour' };\n", ''],
  ['a wisp near the start', RULES, '&& dist(clearings[i], start) >= cfg.wispFromStart', ''],
  ['no wisps on the way', RULES, 'const wisps = near.slice(0, cfg.wispsOnWay);', 'const wisps = [];'],
  ['the fallback\'s herb near the start', RULES, '[[1600, 900], [900, 450],', '[[1600, 900], [1100, 600],'],
  ['the fallback not mirrored', RULES, 'const my = (seed & 2) !== 0;', 'const my = false;'],
  ['the cap ignored', RULES, 'for (let n = 1; n <= maxCandidates; n += 1) {', 'for (let n = 1; n <= MAX_CANDIDATES; n += 1) {'],
  // the round
  ['the sniff\'s cooldown from the end of the show', RULES, 'state.sniffReadyAt = t + cfg.sniffCooldown;', 'state.sniffReadyAt = t + cfg.sniffShow + cfg.sniffCooldown;'],
  ['the arrow to the first herb', RULES, 'if (!h.found && (!best || dist(h, state.dragon) < dist(best, state.dragon))) best = h;', 'if (!h.found && !best) best = h;'],
  ['a sniff while dazed', RULES, 'export const canSniff = (s) => !s.outcome && s.t >= s.sniffReadyAt && s.t >= s.dragon.dazedUntil;', 'export const canSniff = (s) => !s.outcome && s.t >= s.sniffReadyAt;'],
  ['a sniff after the decision', RULES, 'export const canSniff = (s) => !s.outcome && ', 'export const canSniff = (s) => '],
  ['a herb counted twice', RULES, 'if (!h.found && dist(h, d) <= cfg.pickRadius) {', 'if (dist(h, d) <= cfg.pickRadius) {'],
  ['the daze without immunity', RULES, 'd.immuneUntil = d.dazedUntil + cfg.immune;', 'd.immuneUntil = d.dazedUntil;'],
  ['input during the daze', RULES, 'if (t < d.dazedUntil) { // confused', 'if (false) { // confused'],
  ['the wisp relocated into sight', RULES, '> cfg.glintRange + cfg.wispDrift + 2 * cfg.dazeRadius', '> 0'],
  ['the wisp relocated into the daze loop\'s sight', RULES, '> cfg.glintRange + cfg.wispDrift + 2 * cfg.dazeRadius', '> cfg.glintRange + cfg.wispDrift'],
  ['a lost round ends without the quiet', RULES, "  if (s.outcome === 'victory') return true;\n", '  return true;\n'],
  ['the quiet never capped', RULES, ' || s.t >= s.decidedAt + s.cfg.quietMax - 1e-9;', ';'],
  ['the daze loop starts on its far side', RULES, '  d.dazeAngle = Math.atan2(d.y - d.cy, d.x - d.cx); // the loop starts', '  void 0; // the loop starts'],
  ['the wisp relocated near an unfound herb', RULES, '|| dist(forest.clearings[i], h) >= cfg.relocateFromHerb', '|| dist(forest.clearings[i], h) >= 0'],
  ['the relocation without its fallback', RULES, '} else if (free.length) {', '} else if (false) {'],
  ['the immunity\'s distance rule off', RULES, 'if (!d.leftWisps && t >= d.dazedUntil && clear) d.leftWisps = true;', 'if (!d.leftWisps && t >= d.dazedUntil) d.leftWisps = true;'],
  ['the velocity kept after a daze', RULES, '    if (!d.dazeCleared) { // the loop\'s speed', '    if (false) { // the loop\'s speed'],
  ['the daze loop\'s centre not kept inside', RULES, 'd.cx = Math.max(lo, Math.min(W - lo, d.x - Math.cos(d.dazeAngle) * cfg.dazeRadius));', 'd.cx = d.x - Math.cos(d.dazeAngle) * cfg.dazeRadius;'],
  ['dawn one step late', RULES, 'else if (t >= cfg.time - 1e-9)', 'else if (t > cfg.time + 1e-9)'],
  ['finds after the decision', RULES, '  if (!decided) {\n    for (const h of state.herbs) {', '  if (true) {\n    for (const h of state.herbs) {'],
  ['no speed cap', RULES, 'const s = cfg.speed * (input.held ? 1', 'const s = 1.2 * cfg.speed * (input.held ? 1'],
  ['arrive for a held target too', RULES, '(input.held ? 1 : Math.min(1, L / cfg.arrive))', 'Math.min(1, L / cfg.arrive)'],
  ['no world clamp', RULES, 'if (d.x < m || d.x > W - m) {', 'if (d.x < 0 || d.x > W) {'],
  ['searched never set', RULES, 'if (!state.searched.has(i) && dist(clearings[i], state.dragon) <= state.cfg.lightRadius) state.searched.add(i);', ''],
  ['the glade fade doubled', RULES, 'return Math.max(0, Math.min(1, (state.cfg.gladeRange - d) / LIGHT_EDGE));', 'return Math.max(0, Math.min(1, (state.cfg.gladeRange - d) / (2 * LIGHT_EDGE)));'],
  ['advance in one big step', RULES, 'const h = Math.min(STEP, left);', 'const h = left;'],
  ['advance sniffs every step', RULES, 'first ? input : { ...input, sniff: false }', 'input'],
  ['glintAlpha without its full half', RULES, 'Math.min(1, 2 - (2 * dist(state.dragon, p)) / state.cfg.glintRange)', 'Math.min(1, 1 - dist(state.dragon, p) / state.cfg.glintRange)'],
  ['heat over 1500', RULES, '(HEAT.far - dist(h, state.dragon)) / (HEAT.far - HEAT.near)', '(HEAT.far - dist(h, state.dragon)) / HEAT.far'],
  ['speed under 100', RULES, 'speed: [100, 600]', 'speed: [50, 600]'],
  // normalize
  ['speed not capped', RULES, 'speed: [100, 600]', 'speed: [100, 900]'],
  ['accel under 3 × speed', RULES, "num(own(c, 'accel'), 3 * speed,", "num(own(c, 'accel'), 300,"],
  ['glint under the light', RULES, 'num(byLevel(own(c, \'glintRange\'), level), lightRadius,', 'num(byLevel(own(c, \'glintRange\'), level), 80,'],
  ['glades under light + 80', RULES, 'num(own(c, \'gladeRange\'), lightRadius + 80,', 'num(own(c, \'gladeRange\'), 80,'],
  ['the protected box narrower than the herb', RULES, 'halfW: HERB.w / 2 + 10,', 'halfW: HERB.w / 2,'],
  ['time under its floor', RULES, 'num(byLevel(own(c, \'time\'), level), floor,', 'num(byLevel(own(c, \'time\'), level), R.time[0],'],
  ['wispsOnWay over wisps', RULES, 'const wispsOnWay = Math.min(onWayRaw, wisps);', 'const wispsOnWay = onWayRaw;'],
  ['fractions for wisps', RULES, 'const int = (v, lo, hi, fallback) => (Number.isInteger(v) ?', 'const int = (v, lo, hi, fallback) => (Number.isFinite(v) ?'],
  ['the seed not reduced', RULES, 'seed: Number.isInteger(seed) ? seed >>> 0 : null,', 'seed: Number.isInteger(seed) ? seed : null,'],
  ['Normální at 47 s', RULES, 'time: { easy: 64, normal: 45, hard: 37 }', 'time: { easy: 64, normal: 47, hard: 37 }'],
  ['pickRadius 70', RULES, 'pickRadius: 48, // the shadow', 'pickRadius: 70, // the shadow'],
  ['dawnHold 2', RULES, 'dawnHold: 1.8,', 'dawnHold: 2,'],
  // the trees and the facing
  ['trees in front of a glade', RULES, 'if (boxes.some((p) => x + y > p.depth &&', 'if (boxes.some((p) => false &&'],
  ['trees on a glade', RULES, 'if (forest.clearings.some((c) => dist(c, { x, y }) < c.r + 25)) continue;', ''],
  ['no linden', RULES, "  trees.push({ x: s.x - s.r * Math.SQRT1_2, y: s.y - s.r * Math.SQRT1_2, variant: 2, linden: true }); // behind the glade\n", ''],
  ['no hysteresis', RULES, 'if (diff < Math.PI / 4 + HYSTERESIS) return prev;', 'if (diff < Math.PI / 4) return prev;'],
  ['an edge flips the vertical half', RULES, "const down = Math.abs(vy) <= eps ? prev.startsWith('down') : vy > 0;", 'const down = vy >= 0;'],
  ['a hovering dragon turns', RULES, 'if (isDazed || Math.hypot(vx, vy) < HOVER) return prev;', 'if (isDazed || Math.hypot(vx, vy) < 1) return prev;'],
];
const BANDED = [
  // A rule change the unit checks see too, but which must also move the balance out of its bands.
  ['dawn at 1.3 × time', RULES, 'else if (t >= cfg.time - 1e-9)', 'else if (t >= 1.3 * cfg.time - 1e-9)', { expect: 'balance: the 8-year-old' }],
];

if (process.env.BANDS === '1') runMutations({ prefix: 'herb-mutate', files, test: 'tests/herbRules.test.mjs', mutations: BANDED });
else runMutations({ prefix: 'herb-mutate', files, test: 'tests/herbRules.test.mjs', env: { HERB_BANDS: '0' }, mutations: QUICK });
