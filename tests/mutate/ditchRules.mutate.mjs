// Fail-before for tests/ditchRules.test.mjs and tests/isoGrid.test.mjs (D47): breaks one rule at a time in a copy of
// the files they need and runs both there; every mutation must make one of them fail (a control run without a mutation
// must pass them, and so must a mutation marked `pass`).
//   node tests/mutate/ditchRules.mutate.mjs [part of a mutation name]
// The copy: see runMutations.mjs. On Windows in Git Bash: MUTATE_TMP=C:/tmp/claude/mutate node tests/mutate/ditchRules.mutate.mjs
import { runMutations } from './runMutations.mjs';

const RULES = 'src/engine/minigames/ditchRules.js';
const ISO = 'src/engine/minigames/isoGrid.js';
const CROP = 'scripts/cropDitchSprites.mjs';
const files = [RULES, ISO, CROP, 'src/engine/minigames/configRules.js', 'public/assets/backgrounds/vily_meadow_iso.png'];
const links = ['art/minigames/vily-ditch', 'public/assets/minigames/vily-ditch']; // the art checks read the originals and the deployed files
const MUTATIONS = [
  // the generator's five rules and its inputs
  ['no cost window', RULES, 'if (cost < C + 1 || cost > C + 5) continue; // Infinity too', 'if (cost === Infinity) continue;'],
  ['the dragons not needed', RULES, '    if (solve(cand, U, { noDragons: true }) <= cost + slack) continue;\n', ''],
  ['no best ditch with all three', RULES, '    if (solve(cand, U, { allDragons: true }) !== cost) continue;\n', ''],
  ['the greedy player may get stuck', RULES, "    if (gr.res !== 'win') continue;\n", ''],
  ['no trap window', RULES, 'if (d < lo || d > hi || gr.len <= cost) continue;', 'if (gr.len <= cost) continue;'],
  ['the obvious way may be the best', RULES, 'if (d < lo || d > hi || gr.len <= cost) continue;', 'if (d < lo || d > hi) continue;'],
  ['irises in the edge columns', RULES, 'if (c === 0 || c === C - 1) row.push', 'if (false) row.push'],
  ['Těžká back at +3', RULES, 'slack: { easy: 10, normal: 4, hard: 2 }', 'slack: { easy: 10, normal: 4, hard: 3 }'],
  ['Těžká back at 2 uses', RULES, 'uses: { easy: 3, normal: 2, hard: 1 }', 'uses: { easy: 3, normal: 2, hard: 2 }'],
  ['Normální\'s window [−1, 4]', RULES, 'normal: [-1, 5], hard: [1, 4]', 'normal: [-1, 4], hard: [1, 4]'],
  ['the moves one too many', RULES, 'moves: best + slack, cheapest', 'moves: best + slack + 1, cheapest'],
  ['the cap ignored', RULES, 'while (tries < maxCandidates) {', 'while (tries < MAX_CANDIDATES) {'],
  ['the fallback\'s gaps in one row', RULES, '[3, a + 1, OBSTACLE + 1]', '[3, a, OBSTACLE + 1]'],
  ['the marker on the greedy start row', RULES, 'const others = [...Array(R).keys()].filter((r) => r !== mid);', 'const others = [...Array(R).keys()];'],
  // the solver, greedy and the hopeless rule
  ['allDragons satisfied by an unused dragon', RULES, 'u.every((x, i) => x < u0[i])', 'u.every((x, i) => x <= u0[i])'],
  ['noDragons ignored', RULES, 'if (noDragons || u[dr] <= 0) return null;', 'if (u[dr] <= 0) return null;'],
  ['greedy\'s undo keeps the use', RULES, '      if (g[p[0]][p[1]] >= OBSTACLE) u[g[p[0]][p[1]] - OBSTACLE] += 1;\n', ''],
  ['greedy prefers obstacles', RULES, '((g[p[0]][p[1]] >= OBSTACLE) - (g[q[0]][q[1]] >= OBSTACLE))', '((g[q[0]][q[1]] >= OBSTACLE) - (g[p[0]][p[1]] >= OBSTACLE))'],
  ['hopeless one move early', RULES, 'if (k + finishCost(g, U, path.slice(0, path.length - k)) <= left) return false;', 'if (k + finishCost(g, U, path.slice(0, path.length - k)) < left) return false;'],
  ['hopeless without undos', RULES, 'for (let k = 0; k <= path.length; k += 1) {\n    if (k >= 1', 'for (let k = 0; k <= 0; k += 1) {\n    if (k >= 1'],
  ['undo with an empty ditch', RULES, 'path.length > 0 && left >= 2 &&', 'left >= 2 &&'],
  ['undo into a hopeless state', RULES, ' && !isHopelessPath(g, U, path.slice(0, -1), left - 1)', ''],
  // the round
  ['moves at 0 before the win', RULES, "  if (col === state.cols - 1) end(state, 'victory', 'won');\n  else if (state.left <= 0) end(state, 'failure', 'outOfMoves');",
    "  if (state.left <= 0) end(state, 'failure', 'outOfMoves');\n  else if (col === state.cols - 1) end(state, 'victory', 'won');"],
  ['no hopeless end', RULES, "  else if (hopeless(state)) end(state, 'failure', 'hopeless');\n", ''],
  ['the first dig on column 1 too', RULES, ': col === 0;', ': col <= 1;'],
  ['a spent dragon still clears', RULES, 'usesLeft(state)[v - OBSTACLE] > 0 ?', 'usesLeft(state)[v - OBSTACLE] >= 0 ?'],
  ['brushwood undone as grass', RULES, "return v >= OBSTACLE ? { type: 'restored'", "return v > OBSTACLE ? { type: 'restored'"],
  ['the HUD counts moves used', RULES, 'score: `${state.left} z ${state.moves}`', 'score: `${state.moves - state.left} z ${state.moves}`'],
  ['no water cap', RULES, 'Math.min(cfg.waterSeconds, WATER_MAX_SECONDS / steps)', 'cfg.waterSeconds'],
  // normalize
  ['fractions accepted as whole numbers', RULES, 'const int = (v, lo, hi, fallback) => (Number.isInteger(v) ?', 'const int = (v, lo, hi, fallback) => (Number.isFinite(v) ?'],
  ['no trap cap', RULES, 'trapEnd: [-9, 6] };', 'trapEnd: [-9, 9] };'],
  ['no trap floor', RULES, 'export const trapFloor = (slack) => 1 - slack;', 'export const trapFloor = () => -9;'],
  ['a window low > high kept', RULES, 'raw.every(Number.isInteger) && raw[0] <= raw[1]', 'raw.every(Number.isInteger)'],
  ['a bare value not for every level', RULES, '  if (isBare(raw)) return raw;\n', ''],
  ['the seed not reduced', RULES, 'export const seedOf = (v) => (Number.isInteger(v) ? v >>> 0 : null);', 'export const seedOf = (v) => (Number.isInteger(v) ? v : null);'],
  ['a label typo kept', RULES, "if (isPlainObject(c.labels)) for (const key of Object.keys(labels)) if (typeof c.labels[key] === 'string')",
    "if (isPlainObject(c.labels)) for (const key of Object.keys(labels)) if (c.labels[key] !== undefined)"],
  ['a dragon size clamped', RULES, 'Number.isFinite(dragonSize) && dragonSize >= 1.2 && dragonSize <= 2 ? dragonSize : d.sizes.dragon', 'num(dragonSize, 1.2, 2, d.sizes.dragon)'],
  ['config.dragons read', RULES, '    dragons: d.dragons.map(', '    dragons: (c.dragons ?? d.dragons).map('],
  ['DEFAULTS.dragons handed out', RULES, '    dragons: d.dragons.map((dragon) => ({ ...dragon })),', '    dragons: d.dragons,'],
  ['meadowKey with the labels', RULES, 'JSON.stringify([difficulty, cfg.cols,', 'JSON.stringify([difficulty, cfg.labels, cfg.cols,'],
  // the layout
  ['the víla up to the bar', RULES, 'vilaBox(h, c, r).y >= LAYOUT.bar + 4)) best = h;', 'vilaBox(h, c, r).y >= LAYOUT.bar)) best = h;'],
  ['the víla over the objects', RULES, 'feet = Math.min(feet, p.y - W / 2 - 4)', 'feet = Math.min(feet, p.y + 40)'],
  ['the tiles wider apart', RULES, 'tile: { x: 8, y: 496, w: 142, h: 96, gap: 8 }', 'tile: { x: 8, y: 496, w: 142, h: 96, gap: 40 }'],
  ['the top vertex at 156', RULES, 'diamond: { topY: 170,', 'diamond: { topY: 156,'],
  ['a picture taller than half a tile', RULES, "iris_1.png', size: [288, 236], anchor: [153.2, 224.5], share: 0.64 }", "iris_1.png', size: [288, 236], anchor: [153.2, 224.5], share: 0.7 }"],
  // hit-testing and the double tap
  ['rules 2 and 3 swapped', RULES, '  if (ground && isDiggable(ground)) return ground;\n',
    '  if (ground && isDiggable(ground)) return ground;\n  if (ground && state.grid[ground.row][ground.col] !== GRASS && !inDitch(state, ground.col, ground.row)) return ground;\n'],
  ['diggable cells not first', RULES, '  if (ground && isDiggable(ground)) return ground;\n', ''],
  ['the art rectangle at W', RULES, 'const box = artBox(picture(kind, variant), W);', 'const box = { left: W / 2, right: W / 2, height: W / 2 };'],
  ['missing ignored', RULES, '    if (missing.has(missingKey(kind, variant))) continue;\n', ''],
  ['no rim', RULES, 'return rim(iso, diggable, x, y) ?? ground;', 'return ground;'],
  ['a narrower rim', RULES, 'inSquare(u, v, cell.col, cell.row, 0.5)', 'inSquare(u, v, cell.col, cell.row, 0.2)'],
  ['the gap in game px', RULES, '<= DIG_GAP_PX / screenScale', '<= DIG_GAP_PX'],
  ['the gap\'s end included', RULES, 'tap.t < gap.until', 'tap.t <= gap.until'],
  // the remembered run
  ['a won meadow replayed', RULES, 'if (memory && !memory.won && memory.key', 'if (memory && memory.key'],
  ['Jiná louka replays the ended run', RULES, '(!request.newMeadow || !memory.ended)', '!request.newMeadow'],
  ['another config replays', RULES, ' && memory.key === request.key', ''],
  ['the request seed ignored', RULES, 'if (Number.isInteger(request.seed)) return seedOf(request.seed);', ''],
  ['an out-of-range memory read', RULES, ' && m.seed <= 0xffffffff', ''],
  ['writeMemory throws', RULES, "  try {\n    getStorage().setItem(MEMORY_KEY, JSON.stringify(memory));\n  } catch {",
    "  {\n    getStorage().setItem(MEMORY_KEY, JSON.stringify(memory));\n  } if (0) {"],
  // isoGrid
  ['groundMatrix ignores its unit', ISO, 'groundMatrix: (unit = 1) => ({ a: hw * unit, b: hh * unit, c: -hw * unit, d: hh * unit,', 'groundMatrix: (unit = 1) => ({ a: hw, b: hh, c: -hw, d: hh,'],
  ['cellAt rounds', ISO, 'const col = Math.floor(u);', 'const col = Math.round(u);'],
  ['toGround swapped', ISO, 'return { u: (a + b) / 2, v: (b - a) / 2 };', 'return { u: (a + b) / 2, v: (a - b) / 2 };'],
  ['fitDiamond by cols', ISO, 'top: { x: leftX + (rows * tileW) / 2, y: topY }', 'top: { x: leftX + (cols * tileW) / 2, y: topY }'],
  ['depthKey collides', ISO, '(col + row) * 64 + col', '(col + row) * 8 + col'],
  ['inSquare with closed edges', ISO, 'u > col - slop &&', 'u >= col - slop &&'],
  ['inArtRect with the centre line', ISO, 'y < c.y && y > c.y - height', 'y <= c.y && y > c.y - height'],
  ['diamond\'s corners out of order', ISO, '[iso.toScreen(col, row), iso.toScreen(col + 1, row), iso.toScreen(col + 1, row + 1), iso.toScreen(col, row + 1)]',
    '[iso.toScreen(col, row), iso.toScreen(col + 1, row + 1), iso.toScreen(col + 1, row), iso.toScreen(col, row + 1)]'],
  // controls
  ['a comment change', RULES, '// counted, never timed', '// counted (never timed)', { pass: true }],
  // the art (step B): the hand copies against the script's tables and the files
  ['an object anchor copied wrong', RULES, "iris_1.png', size: [288, 236], anchor: [153.2, 224.5]", "iris_1.png', size: [288, 236], anchor: [155.2, 224.5]"],
  ['an object share copied wrong', RULES, "boulder_2.png', size: [288, 215], anchor: [150.4, 143.2], share: 0.8", "boulder_2.png', size: [288, 215], anchor: [150.4, 143.2], share: 0.85"],
  ['a bloom\'s size copied wrong', RULES, "iris_3_bloom.png', size: [288, 207]", "iris_3_bloom.png', size: [288, 206]"],
  ['the víla\'s aspect stale', RULES, 'export const VILA_ASPECT = 237 / 380;', 'export const VILA_ASPECT = 2 / 3;'],
  ['a dragon frame\'s anchor copied wrong', RULES, "beska_fly2.png', anchor: [134.8, 187]", "beska_fly2.png', anchor: [134.8, 189]"],
  ['act 4\'s launch point copied wrong', RULES, "burinoha_act4.png', anchor: [129.5, 221], launchPoint: [250.5, 289]", "burinoha_act4.png', anchor: [129.5, 221], launchPoint: [250.5, 280]"],
  ['a launch point on the chest', CROP, "act4: ['beska_act4.png', 1, 0, 0, [365, 980]]", "act4: ['beska_act4.png', 1, 0, 0, [800, 900]]", { expect: 'act 4\'s launch point (the script\'s)' }],
  ['a launch point off the art', CROP, "act4: ['beska_act4.png', 1, 0, 0, [365, 980]]", "act4: ['beska_act4.png', 1, 0, 0, [150, 980]]", { expect: 'act 4\'s launch point (the script\'s)' }],
  ['an edit\'s fit pinned wrong', CROP, "fly1: ['bezzubka_fly1.png', 0.7545, 6, 0, null]", "fly1: ['bezzubka_fly1.png', 0.7545, 10, 0, null]", { expect: 'every edit lined up' }],
  ['an edit\'s scale pinned wrong', CROP, "fly2: ['burinoha_fly2.png', 1.008, -7, 253, null]", "fly2: ['burinoha_fly2.png', 1.021, -7, 253, null]", { expect: 'every edit lined up' }],
  ['the happy víla\'s fit pinned wrong', CROP, "happy: ['vila_happy.png', 1, 0, -1]", "happy: ['vila_happy.png', 1, 0, -4]", { expect: 'every edit lined up' }],
];
runMutations({ prefix: 'ditch-rules-mutate', files, links, test: ['tests/ditchRules.test.mjs', 'tests/isoGrid.test.mjs'], env: { NO_GIT: '1' }, mutations: MUTATIONS });
