// The víly's ditch's rules (D47): src/engine/minigames/ditchRules.js, played in node. Its meadows (150 seeds per level at
// 9×5; SEEDS=500 for the full measurement by hand) are generated once and reused by every check; the balance players
// (the plan's: greedy, the dead-end-avoiding child, the wanderer, the one-step child (a typical 8-year-old), the
// planner child (a typical 11-year-old)) play the real round through the rules.
//   node tests/ditchRules.test.mjs [repoOrCopy]      NO_GIT=1 skips the git check of the assets
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = (process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url))).replaceAll('\\', '/').replace(/\/$/, '');
const R = await import(pathToFileURL(`${root}/src/engine/minigames/ditchRules.js`).href);
const I = await import(pathToFileURL(`${root}/src/engine/minigames/isoGrid.js`).href);
const { PNG } = await import(pathToFileURL(`${root}/node_modules/pngjs/lib/png.js`).href);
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
console.warn = (...args) => warnings.push(args.join(' ')); // the fallback's warning, counted
const SEEDS = Number(process.env.SEEDS ?? 150);
const D4 = [[0, 1], [1, 0], [-1, 0], [0, -1]];
const MEADOWS = Object.fromEntries(R.LEVELS.map((level) => {
  const cfg = R.normalize({}, level);
  return [level, Array.from({ length: SEEDS }, (_, i) => R.generate(cfg, (i + 1) * 7919))];
}));
/** A hand-made meadow from rows of digits (0 grass, 1 iris, 2–4 an obstacle of dragon 0–2). */
function hand(rows, { uses = [1, 1, 1], moves = 20 } = {}) {
  const grid = rows.map((r) => [...r].map(Number));
  return { grid, variants: grid.map((r) => r.map((v) => (v ? 0 : null))), markerRow: 0, uses, moves, cols: grid[0].length, rows: grid.length, seed: 1, fallback: false };
}
const walk = (state, cells) => cells.map(([col, row]) => R.dig(state, col, row));

// --------------------------------------------------------------- normalize ---

t('normalize: the defaults per level unchanged (trap windows, slack, uses, density)', () => {
  for (const level of R.LEVELS) {
    const c = R.normalize(R.DEFAULTS, level);
    assert.deepEqual(c.trapWindow, R.DEFAULTS.trapWindow[level]);
    assert.equal(c.slack, R.DEFAULTS.slack[level]);
    assert.equal(c.uses, R.DEFAULTS.uses[level]);
    assert.deepEqual(c.density, R.DEFAULTS.density[level]);
  }
  assert.deepEqual([R.normalize({}, 'easy').slack, R.normalize({}, 'normal').slack, R.normalize({}, 'hard').slack], [10, 4, 2]);
  assert.deepEqual([R.normalize({}, 'easy').uses, R.normalize({}, 'normal').uses, R.normalize({}, 'hard').uses], [3, 2, 1]);
  // D49: the ditch winds and the dragons force a detour; Normální takes Sára's densities and her trap window's low end.
  assert.deepEqual(R.LEVELS.map((l) => R.normalize({}, l).wind), [1, 3, 4]);
  assert.deepEqual(R.LEVELS.map((l) => R.normalize({}, l).squeeze), [0, 2, 3]);
  assert.deepEqual(R.LEVELS.map((l) => R.normalize({}, l).trapWindow), [[-9, -4], [2, 30], [2, 30]]);
  assert.deepEqual(R.normalize({}, 'normal').density, { iris: 0.3, obstacle: 0.25 });
  assert.deepEqual(R.normalize({}, 'hard').density, { iris: 0.3, obstacle: 0.28 });
  assert.equal(R.normalize({}).rows, 6);
  assert.equal(R.normalize({}).sizes.vila, 175);
  assert.equal(R.normalize({}, 'nonsense').level, 'normal');
});
t('normalize: ranges clamped, whole-number keys take whole numbers only (1.5 / 8.5 / 4.5 → the default)', () => {
  const c = R.normalize({ cols: 99, rows: 1, uses: 7, slack: 50, dragonSpeed: 9999, waterSeconds: 0, density: { iris: 0.9, obstacle: 0 }, wind: 0, squeeze: -1 });
  assert.deepEqual([c.cols, c.rows, c.uses, c.slack, c.dragonSpeed, c.waterSeconds, c.wind, c.squeeze], [10, 4, 3, 10, 1800, 0.03, 1, 0]);
  assert.deepEqual(c.density, { iris: 0.35, obstacle: 0.12 });
  const hi = R.normalize({ rows: 7, wind: 9, squeeze: 7 });
  assert.deepEqual([hi.rows, hi.wind, hi.squeeze], [6, 5, 4]);
  const f = R.normalize({ cols: 8.5, rows: 4.5, uses: 1.5, slack: 2.5, trapWindow: [0.5, 2], wind: 2.5, squeeze: 1.5 });
  assert.deepEqual([f.cols, f.rows, f.uses, f.slack, f.wind, f.squeeze], [9, 6, 2, 4, 3, 2]);
  assert.deepEqual(f.trapWindow, [2, 30]);
  const typo = R.normalize({ cols: '9', dragonSpeed: 'fast', gridLines: 'yes', newMeadow: 'true', density: 'x', trapWindow: [5, 4], wind: '4', squeeze: null });
  assert.deepEqual([typo.cols, typo.dragonSpeed, typo.gridLines, typo.newMeadow, typo.trapWindow, typo.wind, typo.squeeze], [9, 1200, true, false, [2, 30], 3, 2]);
  assert.equal(R.normalize({ gridLines: false }).gridLines, false);
  assert.equal(R.normalize({ newMeadow: true }).newMeadow, true);
});
t('normalize: the trap window clamped into (1 − slack)…30 for every slack 2–10, so trap ≥ 1; Lehká at slack 2 → [−1, −1]', () => {
  for (let slack = 2; slack <= 10; slack += 1) {
    for (const level of R.LEVELS) {
      const c = R.normalize({ slack, trapWindow: [-9, 40] }, level);
      assert.deepEqual(c.trapWindow, [1 - slack, 30]);
      assert.ok(c.trapWindow[0] + c.slack >= 1);
    }
  }
  assert.deepEqual(R.normalize({ slack: 2 }, 'easy').trapWindow, [-1, -1]);
});
t('normalize: a bare value means every level; a level table only its own level', () => {
  for (const level of R.LEVELS) {
    const c = R.normalize({ uses: 3, slack: 6, density: { iris: 0.3, obstacle: 0.2 }, trapWindow: [0, 2], wind: 2, squeeze: 1 }, level);
    assert.deepEqual([c.uses, c.slack, c.density, c.trapWindow, c.wind, c.squeeze], [3, 6, { iris: 0.3, obstacle: 0.2 }, [0, 2], 2, 1]);
  }
  const w = R.normalize({ wind: { hard: 5 }, squeeze: { hard: 4 } }, 'normal');
  assert.deepEqual([w.wind, w.squeeze], [3, 2]);
  const t1 = R.normalize({ slack: { hard: 5 }, density: { hard: { iris: 0.3 } } }, 'normal');
  assert.deepEqual([t1.slack, t1.density], [4, R.DEFAULTS.density.normal]);
  const t2 = R.normalize({ slack: { hard: 5 }, density: { hard: { iris: 0.3 } } }, 'hard');
  assert.deepEqual([t2.slack, t2.density.iris, t2.density.obstacle], [5, 0.3, 0.28]);
});
t('normalize: seed reduced to 32 bits (−1 → 4294967295, 2³² + 5 → 5), else missing; sizes typos', () => {
  assert.equal(R.normalize({ seed: -1 }).seed, 4294967295);
  assert.equal(R.normalize({ seed: 2 ** 32 + 5 }).seed, 5);
  assert.equal(R.normalize({ seed: 1.5 }).seed, null);
  assert.equal(R.normalize({ seed: 'x' }).seed, null);
  assert.equal(R.normalize({ sizes: { dragon: 3 } }).sizes.dragon, 1.5);
  assert.equal(R.normalize({ sizes: { dragon: 'big' } }).sizes.dragon, 1.5);
  assert.equal(R.normalize({ sizes: { dragon: 1.8 } }).sizes.dragon, 1.8);
  assert.equal(R.normalize({ sizes: { vila: 250 } }).sizes.vila, R.VILA_MAX);
  assert.equal(R.normalize({ sizes: { vila: 50 } }).sizes.vila, 120);
  assert.equal(R.normalize({ sizes: { vila: 'tall' } }).sizes.vila, 175);
  assert.deepEqual(R.normalize({ dragons: [] }).dragons, R.DEFAULTS.dragons, 'config.dragons dropped');
  assert.notEqual(R.normalize({}).dragons[0], R.DEFAULTS.dragons[0], 'copies, never DEFAULTS itself');
});
t('normalize: the game\'s own lines given a number, an object or null → the defaults', () => {
  for (const bad of [5, { a: 1 }, null]) {
    const c = R.normalize({ labels: Object.fromEntries(Object.keys(R.DEFAULTS.labels).map((key) => [key, bad])) });
    assert.deepEqual(c.labels, R.DEFAULTS.labels);
  }
  assert.equal(R.normalize({ labels: { help2: 'Kosatce ne!' } }).labels.help2, 'Kosatce ne!');
  for (const key of ['helpTitle', 'help1', 'help2', 'help3', 'helpClose', 'helpButton']) assert.equal(typeof R.DEFAULTS.labels[key], 'string');
  assert.equal(R.normalize({ labels: { kosatce: 'Ne!' } }).labels.kosatce, 'Ne!');
});
t('meadowKey: only the generator\'s inputs (labels, sizes, sounds, assets ignored)', () => {
  const a = R.normalize({});
  const b = R.normalize({ labels: { start: 'x' }, sizes: { vila: 150, dragon: 1.3 }, sounds: { dig: 'x.mp3' }, assets: { vilaNeutral: 'v.png' }, dragonSpeed: 900 });
  assert.equal(R.meadowKey(a, 'normal'), R.meadowKey(b, 'normal'));
  assert.notEqual(R.meadowKey(a, 'normal'), R.meadowKey(a, 'hard'));
  assert.notEqual(R.meadowKey(a, 'normal'), R.meadowKey(R.normalize({ cols: 10 }), 'normal'));
  assert.notEqual(R.meadowKey(a, 'normal'), R.meadowKey(R.normalize({ slack: 5 }), 'normal'));
  assert.notEqual(R.meadowKey(a, 'normal'), R.meadowKey(R.normalize({ wind: 4 }), 'normal'));
  assert.notEqual(R.meadowKey(a, 'normal'), R.meadowKey(R.normalize({ squeeze: 1 }), 'normal'));
});

// ------------------------------------------------------------------ layout ---

const { SIZES } = R;
t('SIZES: every allowed cols × rows (8–10 × 4–6)', () => assert.equal(SIZES.length, 9));
// The tallest picture of each kind above its cell's centre at tile width W (its art box's height).
const tallest = (kinds, W) => Math.max(...kinds.flatMap((kind) => R.OBJECTS[kind].map((pic) => R.artBox(pic, W).height)));
const OBSTACLE_KINDS = ['brushwood', 'boulder', 'stump'];
t('layout: for every size the diamond fits the field, the controls stay left of it, the víla and cell (0, 0) under the bar', () => {
  for (const [cols, rows] of SIZES) {
    const L = R.layout(R.normalize({ cols, rows }));
    const { iso, W } = L;
    const left = iso.toScreen(0, rows);
    const bottom = iso.toScreen(cols, rows);
    // The bottom and left vertices fixed for every size; up to 5 rows the top at 170 (as D47), a sixth row added on the
    // upper-right side at the 5-row tile width (D49: today's cells keep their place, the tiles their size).
    assert.ok(Math.abs(bottom.y - 590) < 1e-9 && Math.abs(left.x - 146) < 1e-9);
    if (rows <= 5) assert.ok(Math.abs(iso.toScreen(0, 0).y - 170) < 1e-9);
    else assert.ok(Math.abs(W - R.layout(R.normalize({ cols, rows: 5 })).W) < 1e-9, `${cols}×6 keeps ${cols}×5's tiles`);
    assert.ok(iso.toScreen(cols, 0).x < R.FIELD_WIDTH, 'the right vertex in the field');
    for (const strip of Object.values(L.strips)) for (const p of strip) assert.ok(p.y <= R.FIELD_HEIGHT + 3 && p.x >= 0 && p.x <= R.FIELD_WIDTH + 8, `${cols}×${rows} strip`);
    const edgeX = (y) => left.x + ((y - left.y) * (bottom.x - left.x)) / (bottom.y - left.y); // the lower-left edge
    for (const piece of [...L.tiles, L.undo]) {
      assert.ok(edgeX(piece.y) - (piece.x + piece.w) >= 8, `${cols}×${rows}: a control ${JSON.stringify(piece)} too near the diamond`);
      assert.ok(piece.y + piece.h <= R.FIELD_HEIGHT);
    }
    const v = L.vila;
    assert.ok(v.y >= R.LAYOUT.bar + 4 && v.x >= 0 && v.x + v.w <= R.FIELD_WIDTH && v.feet <= R.FIELD_HEIGHT, `${cols}×${rows} víla`);
    for (let col = 0; col < cols; col += 1) {
      for (let row = 0; row < rows; row += 1) {
        const c = iso.toScreen(col + 0.5, row + 0.5);
        const overlap = c.x - W / 2 < v.x + v.w && c.x + W / 2 > v.x && c.y - W / 2 < v.feet && c.y > v.y;
        assert.ok(!overlap, `${cols}×${rows}: cell ${col},${row}'s art box under the víla`);
      }
    }
    // Every cell but the far corner (always grass, D49) keeps the tallest object it may hold below the bar: irises
    // inside, only obstacles in the first and last columns.
    for (let col = 0; col < cols; col += 1) {
      for (let row = 0; row < rows; row += 1) {
        if (col === 0 && row === 0) continue;
        const kinds = col === 0 || col === cols - 1 ? OBSTACLE_KINDS : ['iris', ...OBSTACLE_KINDS];
        assert.ok(iso.toScreen(col + 0.5, row + 0.5).y - tallest(kinds, W) >= R.LAYOUT.bar, `${cols}×${rows}: cell (${col}, ${row})'s art under the bar`);
      }
    }
  }
  // The grass rule is load-bearing: a boulder in the far corner would stand under the bar at 9×6.
  const L96 = R.layout(R.normalize({ cols: 9, rows: 6 }));
  assert.ok(L96.iso.toScreen(0.5, 0.5).y - tallest(['boulder'], L96.W) < R.LAYOUT.bar);
});
t('layout: the víla is capped per size (vilaCap: the largest whose top stays ≥ the bar + 4); VILA_MAX the largest cap (203.5)', () => {
  const caps = Object.fromEntries(SIZES.map(([c, r]) => [`${c}×${r}`, R.vilaCap(c, r)]));
  for (const [c, r] of SIZES) {
    const cap = R.vilaCap(c, r);
    assert.ok(R.vilaBox(cap, c, r).y >= R.LAYOUT.bar + 4 && R.vilaBox(cap + 0.5, c, r).y < R.LAYOUT.bar + 4, `${c}×${r}`);
    for (const vila of [120, 175, 203.5]) {
      const v = R.layout(R.normalize({ cols: c, rows: r, sizes: { vila } })).vila;
      assert.equal(v.h, Math.min(vila, cap));
      assert.ok(v.y >= R.LAYOUT.bar + 4, `${c}×${r} at ${vila}`);
    }
  }
  assert.deepEqual([caps['9×6'], caps['10×6'], caps['8×6'], caps['9×5'], caps['9×4']], [179.5, 192.5, 158.5, 203.5, 203.5]);
  assert.equal(R.VILA_MAX, 203.5);
});
t('objects: every picture drawn at its width and anchor stays within ±W/2 across and 0.5 W above to W/4 below the centre', () => {
  for (const [kind, list] of Object.entries(R.OBJECTS)) {
    list.forEach((pic, variant) => {
      const b = R.artBox(pic, 120);
      assert.ok(b.left <= 60 + 1e-9 && b.right <= 60 + 1e-9 && b.height <= 60 + 1e-9 && b.below <= 30 + 1e-9, `${kind}:${variant} ${JSON.stringify(b)}`);
      assert.ok(pic.anchor[0] >= 0 && pic.anchor[0] <= pic.size[0] && pic.anchor[1] >= 0 && pic.anchor[1] <= pic.size[1], 'anchor inside');
    });
  }
});

// ------------------------------------------------------------- hit-testing ---

{
  // A 9×5 meadow: an obstacle at (4, 2) (Bezzubka), next to the ditch's end (4, 3) after a walk along row 3, so the
  // cell behind it, (3, 1), can't be dug.
  const L = R.layout(R.normalize({}));
  const { iso, W } = L;
  const at = (u, v) => iso.toScreen(u, v);
  const base = ['000000000', '000000000', '000020000', '000000000', '000000000'];
  const make = (rows, uses) => {
    const s = R.createState(hand(rows, { uses: uses ?? [1, 1, 1], moves: 30 }));
    walk(s, [[0, 3], [1, 3], [2, 3], [3, 3], [4, 3]]);
    return s;
  };
  const pick = (s, p, missing) => R.pickCell(L, s, p.x, p.y, missing);
  const centre = at(4.5, 2.5);
  const behindPoint = { x: centre.x, y: centre.y - 0.3 * W }; // in cell (3, 1)'s diamond and in the obstacle's picture
  t('pickCell: a clearable obstacle\'s picture picks it over plain grass, the ditch, an iris and a spent obstacle behind it', () => {
    assert.deepEqual(iso.cellAt(behindPoint.x, behindPoint.y, 9, 5), { col: 3, row: 1 }, 'set-up');
    assert.deepEqual(pick(make(base), behindPoint), { col: 4, row: 2 }, 'plain grass');
    assert.deepEqual(pick(make(['000000000', '000100000', '000020000', '000000000', '000000000']), behindPoint), { col: 4, row: 2 }, 'an iris');
    assert.deepEqual(pick(make(['000000000', '000300000', '000020000', '000000000', '000000000'], [1, 0, 1]), behindPoint), { col: 4, row: 2 }, 'a spent obstacle');
    const s = R.createState(hand(['000000000', '000000000', '000020000', '000000000', '000000000'], { moves: 30 }));
    walk(s, [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]); // the ditch through (3, 1), its end at (4, 1)
    assert.deepEqual(pick(s, behindPoint), { col: 4, row: 2 }, 'the ditch');
  });
  t('pickCell: just outside the picture\'s drawn extents the cell under it answers (the drawn width, not W)', () => {
    const b = R.artBox(R.picture('brushwood', 0), W);
    const p = { x: centre.x - b.left - 0.5, y: centre.y - 0.1 * W };
    const s2 = R.createState(hand(['000000000', '000000000', '000120000', '000000000', '000000000'], { moves: 30 }));
    walk(s2, [[0, 3], [1, 3], [2, 3], [3, 3], [4, 3]]); // end (4, 3): (4, 2) next to it
    assert.deepEqual(iso.cellAt(p.x, p.y, 9, 5), { col: 3, row: 2 }, 'set-up: the iris under the point');
    assert.deepEqual(pick(s2, p), { col: 3, row: 2 }, 'the iris, not the obstacle');
    assert.deepEqual(pick(s2, { x: centre.x - b.left + 0.5, y: p.y }), { col: 4, row: 2 }, 'inside the picture');
  });
  t('pickCell: with the obstacle\'s picture missing, the point above it picks the cell behind', () => {
    const s = make(['000000000', '000100000', '000020000', '000000000', '000000000']);
    assert.deepEqual(pick(s, behindPoint, new Set(['brushwood:0'])), { col: 3, row: 1 });
  });
  t('pickCell: the ditch\'s diamonds answer themselves, never a neighbour\'s rim', () => {
    const s = R.createState(hand(['000000000', '000000000', '000000000', '000000000', '000000000'], { moves: 30 }));
    walk(s, [[0, 2], [1, 2], [2, 2], [3, 2]]);
    for (const col of [0, 1, 2, 3]) {
      for (const [du, dv] of [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5], [0.5, 0.1], [0.5, 0.9]]) {
        assert.deepEqual(pick(s, at(col + du, 2 + dv)), { col, row: 2 });
      }
    }
  });
  t('pickCell: a rim picks its diggable cell over plain grass and the water strips (the soggy edge, the brook\'s bank); the corners pick nothing', () => {
    const s = R.createState(hand(base, { moves: 30 }));
    assert.deepEqual(pick(s, at(-0.2, 1.5)), { col: 0, row: 1 }, 'the soggy edge');
    const s2 = R.createState(hand(['000000000', '000000000', '000000000', '000000000', '000000000'], { moves: 30 }));
    walk(s2, [[0, 2], [1, 2], [2, 2], [3, 2]]);
    assert.deepEqual(pick(s2, at(3.5, 1.1)), { col: 3, row: 1 }, 'its own diamond');
    assert.deepEqual(pick(s2, at(3.5, 0.7)), { col: 3, row: 1 }, 'its rim over plain grass (3, 0)');
    assert.deepEqual(pick(s2, at(3.5, 0.3)), { col: 3, row: 0 }, 'beyond the rim: the grass cell flashes');
    assert.equal(pick(s2, { x: 5, y: 5 }), null);
    assert.equal(pick(s2, { x: R.FIELD_WIDTH - 5, y: R.FIELD_HEIGHT - 5 }), null);
    // The brook's bank beyond a diggable last-column cell.
    const s3 = R.createState(hand(base, { moves: 30 }));
    walk(s3, [[0, 2], [1, 2], [2, 2], [3, 2]]);
    s3.grid[2][4] = 0;
    walk(s3, [[4, 2], [5, 2], [6, 2], [7, 2]]);
    assert.deepEqual(pick(s3, at(9.2, 2.5)), { col: 8, row: 2 }, 'the brook\'s bank');
  });
  t('pickCell: an iris\'s diamond picks the iris; its leaves over a diggable cell pick that cell', () => {
    const s = R.createState(hand(['000000000', '000000000', '000010000', '000000000', '000000000'], { moves: 30 }));
    walk(s, [[0, 2], [1, 2], [2, 2], [3, 2]]); // (3, 1) diggable, behind the iris
    assert.deepEqual(pick(s, at(4.5, 2.5)), { col: 4, row: 2 }, 'the iris');
    // An iris at (4, 2) in front of the diggable (3, 1): a point on the iris's leaves inside (3, 1)'s diamond.
    assert.deepEqual(pick(s, behindPoint), { col: 3, row: 1 });
  });
  t('pickCell: every diggable cell\'s whole diamond picks it, along the greedy player\'s walks', () => {
    for (const level of R.LEVELS) {
      for (const m of MEADOWS[level].slice(0, 25)) {
        const s = R.createState(m);
        const trace = [];
        R.greedy(m.grid, m.uses, { trace });
        for (const step of trace) {
          for (const cell of R.allowed(s)) {
            for (const [du, dv] of [[0.5, 0.5], [0.4, 0.5], [0.6, 0.5], [0.5, 0.4], [0.5, 0.6], [0.02, 0.5], [0.98, 0.5], [0.5, 0.02], [0.5, 0.98]]) {
              const p = at(cell.col + du, cell.row + dv);
              assert.deepEqual(pick(s, p), cell, `seed ${m.seed}: ${cell.col},${cell.row} at ${du},${dv}`);
            }
          }
          if (step === 'u') R.undo(s);
          else s.ditch.push(step); // greedy's own moves (its undos may be refused by the round's rule: no budget here)
        }
      }
    }
  });
  t('pickCell: a diggable grass cell with grass that can\'t be dug on its far sides has a region ≥ 35 screen px across at 568×270', () => {
    const scale = (941 * Math.min(568 / 1672, 270 / 941)) / 600; // field px → screen px at 568×270
    const s = R.createState(hand(['000000000', '000000000', '000000000', '000000000', '000000000'], { moves: 30 }));
    walk(s, [[0, 2], [1, 2], [2, 2], [3, 2]]); // (4, 2) diggable, its siblings (3, 1) and (3, 3) too
    const target = { col: 4, row: 2 };
    const c = at(4.5, 2.5);
    const isIt = (x, y) => { const p = R.pickCell(L, s, x, y); return p?.col === 4 && p.row === 2; };
    const r = 35 / 2 / scale;
    let found = false;
    for (let x = c.x - W; x <= c.x + W && !found; x += 3) {
      for (let y = c.y - W / 2; y <= c.y + W / 2 && !found; y += 3) {
        if (!isIt(x, y)) continue;
        let ok = true;
        for (let a = 0; a < 48 && ok; a += 1) for (const k of [1, 0.5]) if (!isIt(x + Math.cos(a / 48 * 2 * Math.PI) * r * k, y + Math.sin(a / 48 * 2 * Math.PI) * r * k)) ok = false;
        found = ok;
      }
    }
    assert.ok(found, `no circle of ${35} screen px fits the region of ${JSON.stringify(target)}`);
  });
}
t('dropTap: within 12 screen px inside the gap dropped, at 13 px or after the gap (t = until included) taken, at two scales', () => {
  for (const scale of [0.45, 1.2]) {
    const gap = { x: 100, y: 100, until: 2 };
    assert.equal(R.dropTap(gap, { x: 100 + 11 / scale, y: 100, t: 1.9 }, scale), true);
    assert.equal(R.dropTap(gap, { x: 100 + 13 / scale, y: 100, t: 1.9 }, scale), false);
    assert.equal(R.dropTap(gap, { x: 100, y: 100, t: 2 }, scale), false);
    assert.equal(R.dropTap(null, { x: 100, y: 100, t: 1 }, scale), false);
  }
  assert.equal(R.dropTap({ x: 0, y: 0, until: 1 }, { x: 20, y: 0, t: 0.5 }, 0.45), true, '12 screen px are 26.7 game px at 568×270');
  assert.equal(R.dropTap({ x: 0, y: 0, until: 1 }, { x: 20, y: 0, t: 0.5 }, 1.2), false, 'and 10 at 1280×720');
});

// --------------------------------------------------------------- generator ---

t('generator: every meadow passes exactly the six rules (no irises in the first and last columns, the far corner grass)', () => {
  for (const level of R.LEVELS) {
    const cfg = R.normalize({}, level);
    for (const m of MEADOWS[level]) {
      assert.equal(m.fallback, false, `${level} seed ${m.seed} fell back`);
      const { grid: g, uses: U, cheapest } = m;
      assert.equal(R.solve(g, U), cheapest);
      assert.ok(cheapest >= m.cols + cfg.wind && cheapest <= m.cols + cfg.wind + 4, 'the cost window');
      assert.ok(cheapest - R.shortestAround(g) >= cfg.squeeze, 'the dragons force a detour');
      assert.equal(g[0][0], R.GRASS, 'the far corner');
      assert.equal(m.moves, cheapest + cfg.slack);
      assert.ok(R.solve(g, U, { noDragons: true }) > m.moves, 'the dragons needed');
      assert.equal(R.solve(g, U, { allDragons: true }), cheapest, 'all three on a best ditch');
      const gr = R.greedy(g, U);
      assert.equal(gr.res, 'win', 'the greedy player wins');
      const d = gr.moves - cheapest - cfg.slack;
      assert.ok(d >= cfg.trapWindow[0] && d <= cfg.trapWindow[1], `trap − slack ${d}`);
      assert.ok(gr.len > cheapest, 'the obvious way\'s ditch is never a cheapest one');
      assert.ok(gr.moves - cheapest >= 1);
      assert.ok(gr.moves <= 4 * m.cols * m.rows + m.cols);
      for (const row of g) assert.ok(row[0] !== R.IRIS && row.at(-1) !== R.IRIS);
    }
  }
});
t('generator: the same seed gives the same meadow (layout, variants, marker row); the marker never on the greedy start row', () => {
  for (const level of R.LEVELS) {
    for (const m of MEADOWS[level].slice(0, 10)) {
      const again = R.generate(R.normalize({}, level), m.seed);
      assert.deepEqual(again, m);
      assert.notEqual(m.markerRow, Math.floor((m.rows - 1) / 2));
      m.grid.forEach((row, r) => row.forEach((v, c) => assert.ok(v === R.GRASS ? m.variants[r][c] === null : [0, 1, 2].includes(m.variants[r][c]))));
    }
  }
  const rows = new Set(MEADOWS.normal.map((m) => m.markerRow));
  assert.deepEqual([...rows].sort(), [0, 1, 3, 4, 5], 'every other row picked on some meadow');
});
t('generator: the candidates counted and bounded (average and maximum per level)', () => {
  const limits = { easy: [115, 1000], normal: [650, 3500], hard: [650, 3800] }; // measured: 95 / 766, 550 / 2686, 530 / 3014
  for (const level of R.LEVELS) {
    const c = MEADOWS[level].map((m) => m.candidates);
    const avg = c.reduce((a, b) => a + b, 0) / c.length;
    assert.ok(avg <= limits[level][0] && Math.max(...c) <= limits[level][1], `${level}: average ${avg.toFixed(1)}, max ${Math.max(...c)}`);
  }
});
t('no single first dig is hopeless on any meadow (a dig and its undo cost 2 moves, the slack ≥ 2)', () => {
  for (const level of R.LEVELS) {
    for (const m of MEADOWS[level]) {
      for (let row = 0; row < m.rows; row += 1) {
        const s = R.createState(m);
        const r = R.dig(s, 0, row);
        if (r.type === 'dug' || r.type === 'cleared') assert.notEqual(r.end, 'hopeless', `${level} seed ${m.seed} row ${row}`);
      }
    }
  }
});
t('fallback: for every cols × rows × level × uses: winnable, in the cost window, needs the dragons, each one indispensable, no hopeless first dig, trap ≥ 1', () => {
  warnings.length = 0;
  let runs = 0;
  for (const [cols, rows] of SIZES) {
    for (const level of R.LEVELS) {
      for (let uses = 1; uses <= 3; uses += 1) {
        const cfg = R.normalize({ cols, rows, uses }, level);
        const m = R.generate(cfg, 77, { maxCandidates: 0 });
        runs += 1;
        assert.equal(m.fallback, true);
        const { grid: g, uses: U } = m;
        assert.equal(m.cheapest, cols + 2);
        assert.ok(m.cheapest <= m.moves);
        assert.ok(R.solve(g, U, { noDragons: true }) > m.moves);
        for (let d = 0; d < 3; d += 1) assert.equal(R.solve(g, U.map((u, i) => (i === d ? 0 : u))), Infinity, `dragon ${d}`);
        for (const row of g) assert.ok(row[0] !== R.IRIS && row.at(-1) !== R.IRIS);
        assert.equal(g[0][0], R.GRASS, 'the far corner');
        for (let row = 0; row < rows; row += 1) assert.notEqual(R.dig(R.createState(m), 0, row).end, 'hopeless');
        assert.ok(R.greedy(g, U).moves - m.cheapest >= 1);
      }
    }
  }
  assert.equal(warnings.length, runs, 'one console warning each');
});
t('fallback: the pinned in-range config falls back with the real cap (Lehká, squeeze 4, 8×5, seed 1)', () => {
  const m = R.generate(R.normalize({ cols: 8, rows: 5, squeeze: 4 }, 'easy'), 1);
  assert.equal(m.fallback, true);
  assert.equal(m.candidates, R.MAX_CANDIDATES);
});

// ------------------------------------------------------------------ solver ---

t('solve: against a brute-force search over random 4×3 layouts (300 seeds)', () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    const rnd = R.mulberry32(seed * 31);
    const g = [...Array(3)].map(() => [...Array(4)].map(() => { const x = rnd(); return x < 0.2 ? 1 : x < 0.5 ? 2 + Math.floor(rnd() * 3) : 0; }));
    const U = [Math.floor(rnd() * 3), Math.floor(rnd() * 3), Math.floor(rnd() * 3)];
    let best = Infinity;
    const dfs = (r, c, u, seen, len) => {
      const v = g[r][c];
      if (v === 1 || seen.has(r * 4 + c)) return;
      const uu = u.slice();
      if (v >= R.OBSTACLE) { if (uu[v - R.OBSTACLE] <= 0) return; uu[v - R.OBSTACLE] -= 1; }
      if (c === 3) { best = Math.min(best, len); return; }
      seen.add(r * 4 + c);
      for (const [a, b] of D4) if (r + a >= 0 && r + a < 3 && c + b >= 0 && c + b < 4) dfs(r + a, c + b, uu, seen, len + 1);
      seen.delete(r * 4 + c);
    };
    for (let r = 0; r < 3; r += 1) dfs(r, 0, U, new Set(), 1);
    assert.equal(R.solve(g, U), best, `seed ${seed}`);
  }
});
t('shortestAround: against a brute-force search over random 4×3 layouts (300 seeds; obstacles free, irises walls)', () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    const rnd = R.mulberry32(seed * 37);
    const g = [...Array(3)].map(() => [...Array(4)].map(() => { const x = rnd(); return x < 0.3 ? 1 : x < 0.6 ? 2 + Math.floor(rnd() * 3) : 0; }));
    let best = Infinity;
    const dfs = (r, c, seen, len) => {
      if (g[r][c] === 1 || seen.has(r * 4 + c)) return;
      if (c === 3) { best = Math.min(best, len); return; }
      seen.add(r * 4 + c);
      for (const [a, b] of D4) if (r + a >= 0 && r + a < 3 && c + b >= 0 && c + b < 4) dfs(r + a, c + b, seen, len + 1);
      seen.delete(r * 4 + c);
    };
    for (let r = 0; r < 3; r += 1) dfs(r, 0, new Set(), 1);
    assert.equal(R.shortestAround(g), best, `seed ${seed}`);
  }
});
t('greedy: its middle-row start (the upper of two), its ties (grass before an obstacle, then the upper), its undo returning the use', () => {
  const trace = [];
  R.greedy(hand(['0000', '0000', '0000', '0000']).grid, [1, 1, 1], { trace });
  assert.deepEqual(trace[0], [1, 0], '4 rows: the upper of the two middle rows');
  const t5 = [];
  R.greedy(hand(['0000', '0000', '0000', '0000', '0000']).grid, [1, 1, 1], { trace: t5 });
  assert.deepEqual(t5.slice(0, 4), [[2, 0], [2, 1], [2, 2], [2, 3]]);
  const t2 = [];
  R.greedy(hand(['000', '020', '010']).grid, [1, 1, 1], { trace: t2 }); // from (1, 0): (1, 1) obstacle right, grass first? right is nearest the brook
  assert.deepEqual(t2[1], [1, 1], 'nearest the brook first, even an obstacle');
  const t3 = [];
  R.greedy(hand(['010', '000', '010']).grid, [1, 1, 1], { trace: t3 });
  assert.deepEqual(t3.slice(0, 3), [[1, 0], [1, 1], [1, 2]]);
  const t6 = [];
  R.greedy(hand(['2000', '0100', '0000']).grid, [1, 1, 1], { trace: t6 }); // the iris ahead: up (an obstacle) or down (grass)
  assert.deepEqual(t6[1], [2, 0], 'grass before an obstacle, before the upper');
  const t7 = [];
  R.greedy(hand(['0000', '0100', '0000']).grid, [1, 1, 1], { trace: t7 });
  assert.deepEqual(t7[1], [0, 0], 'then the upper');
  // The use comes back: Bezzubka's single use spent in a dead end, then needed on the way that wins.
  const g = hand(['02101', '00100', '02000']).grid; // row 0's brushwood is a dead end; row 2's is on the way
  const t4 = [];
  const res = R.greedy(g, [1, 0, 0], { trace: t4 });
  assert.equal(res.res, 'win', JSON.stringify(t4));
});

// ---------------------------------------------------------------- the round ---

t('dig: the first dig on column 0 only; an iris answers; a cell not next to the end refused; a move each', () => {
  const s = R.createState(hand(['01000', '02010', '00000'], { moves: 9 }));
  assert.equal(R.dig(s, 1, 0).type, 'iris');
  assert.equal(R.dig(s, 2, 2).type, 'refused');
  assert.equal(R.dig(s, 1, 1).type, 'refused', 'column 1 before the first dig');
  assert.equal(s.left, 9);
  assert.equal(R.dig(s, 0, 1).type, 'dug');
  assert.equal(s.left, 8);
  assert.equal(R.dig(s, 0, 1).type, 'refused', 'the ditch itself');
  assert.equal(R.dig(s, 2, 1).type, 'refused', 'not next to the end');
  assert.deepEqual(R.allowed(s), [{ col: 0, row: 0 }, { col: 1, row: 1 }, { col: 0, row: 2 }]);
});
t('dig and undo: an obstacle takes a use, undo restores it and costs a move; uses never below 0 or above the meadow\'s', () => {
  const s = R.createState(hand(['00000', '02200', '00000'], { moves: 12 }));
  R.dig(s, 0, 1);
  assert.deepEqual(R.dig(s, 1, 1), { type: 'cleared', dragon: 0, end: null });
  assert.deepEqual(R.usesLeft(s), [0, 1, 1]);
  assert.deepEqual(R.dig(s, 2, 1), { type: 'refused', spent: 0, end: null }, 'the spent dragon');
  assert.deepEqual(R.usesLeft(s), [0, 1, 1]);
  const u = R.undo(s);
  assert.deepEqual(u, { type: 'restored', dragon: 0, col: 1, row: 1 });
  assert.deepEqual(R.usesLeft(s), [1, 1, 1]);
  assert.equal(s.left, 9, 'two digs and an undo: three moves');
  assert.deepEqual(R.undo(s), { type: 'undone', col: 0, row: 1 });
  assert.equal(R.undo(s).type, 'refused', 'an empty ditch');
  assert.deepEqual(R.usesLeft(s), [1, 1, 1]);
});
t('undo: refused into a hopeless state (1 move left among them); two undos in a row allowed when the moves allow', () => {
  const s = R.createState(hand(['00000', '00000', '00000'], { moves: 9 }));
  walk(s, [[0, 0], [1, 0]]);
  assert.equal(R.canUndo(s), true);
  s.left = 1;
  assert.equal(R.canUndo(s), false, '1 move left');
  s.left = 4; // 2 cells, 4 left: undo → 3 left, 1 cell from (0, 0) needs 4 more: hopeless
  assert.equal(R.canUndo(s), false);
  assert.equal(R.undo(s).type, 'refused');
  s.left = 7;
  assert.equal(R.undo(s).type, 'undone');
  assert.equal(R.undo(s).type, 'undone');
});
t('the end: won on reaching the brook (also with no move left: win first), out of moves, hopeless; nothing after the end', () => {
  const won = R.createState(hand(['00000', '00000', '00000'], { moves: 5 }));
  const steps = walk(won, [[0, 2], [1, 2], [2, 2], [3, 2], [4, 2]]);
  assert.equal(steps.at(-1).end, 'won');
  assert.deepEqual([won.outcome, won.left], ['victory', 0]);
  assert.equal(R.dig(won, 4, 1).type, 'refused');
  assert.equal(R.undo(won).type, 'refused');
  const out = R.createState(hand(['00000', '00000', '00000'], { moves: 1 }));
  assert.equal(R.dig(out, 0, 2).end, 'outOfMoves');
  assert.equal(out.outcome, 'failure');
  const lost = R.createState(hand(['01000', '00000', '00000'], { moves: 5 }));
  assert.equal(R.dig(lost, 0, 0).end, 'hopeless', 'round the iris it needs 5 more, an undo + 5 too, 4 left');
  assert.equal(lost.reason, 'hopeless');
});
t('the hopeless rule against an exhaustive game search (dig, undo returning the use, undo refused at 1 move); refusals change no answer', () => {
  let checked = 0;
  for (const [C, Rw] of [[4, 3], [5, 3], [4, 4]]) {
    for (let seed = 1; seed <= 100; seed += 1) {
      const rnd = R.mulberry32(seed * 13 + C * 7 + Rw);
      const g = [...Array(Rw)].map(() => [...Array(C)].map(() => { const x = rnd(); return x < 0.2 ? 1 : x < 0.45 ? 2 + Math.floor(rnd() * 3) : 0; }));
      const U = [1 + Math.floor(rnd() * 2), 1 + Math.floor(rnd() * 2), 1 + Math.floor(rnd() * 2)];
      const best = R.solve(g, U);
      if (best === Infinity) continue;
      const moves = (st, refuse) => {
        const out = [];
        if (st.left <= 0) return out;
        const u = R.usesAfter(g, U, st.path);
        const cand = st.path.length ? D4.map(([a, b]) => [st.path.at(-1)[0] + a, st.path.at(-1)[1] + b]) : [...Array(Rw).keys()].map((r) => [r, 0]);
        for (const [r, c] of cand) {
          if (r < 0 || r >= Rw || c < 0 || c >= C || st.path.some((p) => p[0] === r && p[1] === c)) continue;
          const v = g[r][c];
          if (v === R.IRIS || (v >= R.OBSTACLE && u[v - R.OBSTACLE] <= 0)) continue;
          out.push([r, c]);
        }
        if (st.path.length && st.left >= 2 && (!refuse || R.canUndoPath(g, U, st.path, st.left))) out.push('u');
        return out;
      };
      const apply = (st, a) => ({ path: a === 'u' ? st.path.slice(0, -1) : [...st.path, a], left: st.left - 1 });
      const memo = new Map();
      const canWin = (st, refuse) => {
        if (st.path.length && st.path.at(-1)[1] === C - 1) return true;
        const key = refuse + JSON.stringify(st);
        if (memo.has(key)) return memo.get(key);
        memo.set(key, false);
        let w = false;
        for (const a of moves(st, refuse)) if (canWin(apply(st, a), refuse)) { w = true; break; }
        memo.set(key, w);
        return w;
      };
      let st = { path: [], left: best + Math.floor(rnd() * 5) };
      for (let step = 0; step < 40; step += 1) {
        const acts = moves(st, false);
        if (!acts.length) break;
        st = apply(st, acts[Math.floor(rnd() * acts.length)]);
        if ((st.path.length && st.path.at(-1)[1] === C - 1) || st.left <= 0) break;
        const truth = canWin(st, false);
        assert.equal(!R.isHopelessPath(g, U, st.path, st.left), truth, `seed ${seed} ${C}×${Rw} ${JSON.stringify(st)}`);
        assert.equal(canWin(st, true), truth, 'a refused undo changed the answer');
        checked += 1;
        if (!truth) break;
      }
    }
  }
  assert.ok(checked > 300, `only ${checked} states`);
});
t('EVENT_SOUNDS: every answer and ending names a key of DEFAULTS.sounds', () => {
  for (const [event, name] of Object.entries(R.EVENT_SOUNDS)) assert.ok(Object.hasOwn(R.DEFAULTS.sounds, name), `${event} → ${name}`);
  for (const type of ['dug', 'cleared', 'undone', 'restored', 'iris', 'refused', 'won', 'lost']) assert.ok(Object.hasOwn(R.EVENT_SOUNDS, type), type);
});
t('hudView and waterTiming: the moves left of the round\'s; the water run capped at 3 s', () => {
  const s = R.createState(hand(['00000', '00000', '00000'], { moves: 20 }));
  R.dig(s, 0, 0);
  assert.deepEqual(R.hudView(s), { score: '19 z 20' });
  assert.deepEqual(R.waterTiming({ waterSeconds: 0.1 }, 9), { per: 0.1, total: 1 });
  const long = R.waterTiming({ waterSeconds: 0.3 }, 14);
  assert.ok(Math.abs(long.total - 3) < 1e-9 && long.per < 0.3);
});

// ------------------------------------------------------- the remembered run ---

t('pickSeed: a retry after a loss or a skip → the same seed; a win, another config, a newMeadow after the end → new; config.seed wins', () => {
  const key = 'k';
  const rnd = () => 0.5;
  const fresh = 2 ** 31;
  assert.equal(R.pickSeed({ seed: 7, key, won: false, ended: true }, { seed: null, newMeadow: false, key }, rnd), 7);
  assert.equal(R.pickSeed({ seed: 7, key, won: true, ended: true }, { seed: null, newMeadow: false, key }, rnd), fresh);
  assert.equal(R.pickSeed({ seed: 7, key: 'other', won: false, ended: true }, { seed: null, newMeadow: false, key }, rnd), fresh);
  assert.equal(R.pickSeed({ seed: 7, key, won: false, ended: true }, { seed: null, newMeadow: true, key }, rnd), fresh);
  assert.equal(R.pickSeed({ seed: 7, key, won: false, ended: false }, { seed: null, newMeadow: true, key }, rnd), 7, 'a reload during a Jiná louka round');
  assert.equal(R.pickSeed(null, { seed: null, newMeadow: false, key }, rnd), fresh);
  assert.equal(R.pickSeed({ seed: 7, key, won: false, ended: true }, { seed: 99, newMeadow: false, key }, rnd), 99);
  assert.equal(R.pickSeed(null, { seed: -1, newMeadow: false, key }, rnd), 4294967295);
  assert.equal(R.pickSeed(null, { seed: 2 ** 32 + 5, newMeadow: false, key }, rnd), 5);
  assert.equal(R.pickSeed(null, { seed: 1.5, newMeadow: false, key }, rnd), fresh);
  // The story's config through normalize: a seed typo is missing, newMeadow only true.
  const cfg = R.normalize({ seed: 'x', newMeadow: 1 });
  assert.equal(R.pickSeed({ seed: 7, key, won: false, ended: true }, { seed: cfg.seed, newMeadow: cfg.newMeadow, key }, rnd), 7);
});
t('readMemory / writeMemory: a fake storage; malformed and throwing storage read as null; a getter that throws written without a throw', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  R.writeMemory(() => storage, { seed: 5, key: 'k', won: false, ended: false });
  assert.equal(store.get(R.MEMORY_KEY), JSON.stringify({ seed: 5, key: 'k', won: false, ended: false }));
  assert.deepEqual(R.readMemory(() => storage), { seed: 5, key: 'k', won: false, ended: false });
  for (const bad of ['{', '[]', 'null', JSON.stringify({ seed: -1, key: 'k', won: false, ended: false }), JSON.stringify({ seed: 2 ** 32, key: 'k', won: false, ended: false }),
    JSON.stringify({ seed: 1.5, key: 'k', won: false, ended: false }), JSON.stringify({ seed: 1, key: 2, won: false, ended: false }), JSON.stringify({ seed: 1, key: 'k', won: 'no', ended: false })]) {
    store.set(R.MEMORY_KEY, bad);
    assert.equal(R.readMemory(() => storage), null, bad);
  }
  const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(R.readMemory(() => throwing), null);
  R.writeMemory(() => throwing, { seed: 1, key: 'k', won: false, ended: false });
  const getter = () => { throw new Error('SecurityError'); };
  assert.equal(R.readMemory(getter), null);
  R.writeMemory(getter, { seed: 1, key: 'k', won: false, ended: false });
});

t('helpSeen / markHelpSeen: sessionStorage vn:ditchDig:help; an empty or throwing storage (its getter too) is "not seen", never throws', () => {
  const store = new Map();
  const fake = () => ({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) });
  assert.equal(R.helpSeen(fake), false);
  R.markHelpSeen(fake);
  assert.equal(store.get(R.HELP_KEY), '1');
  assert.equal(R.helpSeen(fake), true);
  const throwing = () => ({ getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } });
  assert.equal(R.helpSeen(throwing), false);
  R.markHelpSeen(throwing);
  const getterThrows = () => { throw new Error('SecurityError'); };
  assert.equal(R.helpSeen(getterThrows), false);
  R.markHelpSeen(getterThrows);
});

// ----------------------------------------------------------------- balance ---

function play(m, kind, rnd, acc) {
  const g = m.grid;
  const U = m.uses;
  const Rw = m.rows;
  const C = m.cols;
  const path = [];
  let left = m.moves;
  const inP = (r, c) => path.some((p) => p[0] === r && p[1] === c);
  const ok = (r, c, u, ex) => r >= 0 && r < Rw && c >= 0 && c < C && !inP(r, c) && !(ex && ex[0] === r && ex[1] === c) && g[r][c] !== R.IRIS && !(g[r][c] >= R.OBSTACLE && u[g[r][c] - R.OBSTACLE] <= 0);
  for (;;) {
    if (path.length && path.at(-1)[1] === C - 1) return 'win';
    if (left <= 0) return 'out';
    if (R.isHopelessPath(g, U, path, left)) return 'hopeless';
    const u = R.usesAfter(g, U, path);
    let cand = (path.length ? D4.map(([a, b]) => [path.at(-1)[0] + a, path.at(-1)[1] + b]) : [...Array(Rw).keys()].map((r) => [r, 0])).filter(([r, c]) => ok(r, c, u));
    const all = cand;
    if (kind === 'child' || kind === 'wanderer') cand = cand.filter(([r, c]) => R.finishCost(g, U, [...path, [r, c]]) < Infinity);
    else if (kind === 'onestep') {
      cand = cand.filter(([r, c]) => {
        if (c === C - 1) return true;
        const uu = g[r][c] >= R.OBSTACLE ? u.map((v, i) => (i === g[r][c] - R.OBSTACLE ? v - 1 : v)) : u;
        return D4.some(([a, b]) => ok(r + a, c + b, uu, [r, c]));
      });
    }
    if (!cand.length) {
      if (path.length && left >= 2 && R.canUndoPath(g, U, path, left)) { path.pop(); left -= 1; continue; }
      acc.refused += 1;
      cand = all;
      if (!cand.length) return 'stuck';
    }
    if (kind !== 'wanderer' && path.length) {
      const nl = cand.filter(([, c2]) => c2 >= path.at(-1)[1]);
      if (nl.length) cand = nl;
      cand = cand.flatMap((p) => (p[1] > path.at(-1)[1] ? [p, p] : [p]));
    }
    const [r, c] = cand[Math.floor(rnd() * cand.length)];
    path.push([r, c]);
    left -= 1;
  }
}
// The planner child: traces a route round the irises to the brook, a shortest one or up to 2 cells longer, blind to the
// dragons' dots; follows it; when a dragon on it turns out spent, traces again counting the uses left; undoes when no
// route is left (planner25.mjs's planPlayDescribed).
function plannerPlay(m, rnd, acc) {
  const g = m.grid;
  const U = m.uses;
  const Rw = m.rows;
  const C = m.cols;
  const E = 2;
  const distMap = (blocked) => {
    const d = Array.from({ length: Rw }, () => Array(C).fill(Infinity));
    let fr = [];
    for (let r = 0; r < Rw; r += 1) if (g[r][C - 1] !== R.IRIS && !blocked.has(r * C + C - 1)) { d[r][C - 1] = 0; fr.push([r, C - 1]); }
    while (fr.length) {
      const nx = [];
      for (const [r, c] of fr) {
        for (const [a, b] of D4) {
          const y = r + a;
          const x = c + b;
          if (y < 0 || y >= Rw || x < 0 || x >= C || g[y][x] === R.IRIS || blocked.has(y * C + x) || d[y][x] !== Infinity) continue;
          d[y][x] = d[r][c] + 1;
          nx.push([y, x]);
        }
      }
      fr = nx;
    }
    return d;
  };
  const blindRoute = (blocked, from, u) => {
    const d = distMap(blocked);
    const starts = from ? D4.map(([a, b]) => [from[0] + a, from[1] + b]) : [...Array(Rw).keys()].map((r) => [r, 0]);
    const valid = starts.filter(([r, c]) => r >= 0 && r < Rw && c >= 0 && c < C && g[r][c] !== R.IRIS && !blocked.has(r * C + c) && d[r][c] < Infinity);
    if (!valid.length) return null;
    const sh = Math.min(...valid.map(([r, c]) => d[r][c]));
    for (let tries = 0; tries < 30; tries += 1) {
      let budget = sh + E;
      const vis = new Set();
      const out = [];
      const cand = valid.filter(([r, c]) => d[r][c] <= budget);
      let cur = cand[Math.floor(rnd() * cand.length)];
      for (;;) {
        out.push(cur);
        vis.add(cur[0] * C + cur[1]);
        if (cur[1] === C - 1) return out;
        budget -= 1;
        const nb = D4.map(([a, b]) => [cur[0] + a, cur[1] + b]).filter(([r, c]) => r >= 0 && r < Rw && c >= 0 && c < C && g[r][c] !== R.IRIS && !blocked.has(r * C + c) && !vis.has(r * C + c) && d[r][c] <= budget);
        if (!nb.length) break;
        cur = nb[Math.floor(rnd() * nb.length)];
      }
    }
    return null;
  };
  const aware = (path) => {
    const f = R.finishCost(g, U, path);
    if (f === Infinity) return null;
    for (let tries = 0; tries < 30; tries += 1) {
      let budget = f + E;
      const route = [];
      for (;;) {
        const pre = [...path, ...route];
        const end = pre.at(-1);
        if (end && end[1] === C - 1) return route;
        const u = R.usesAfter(g, U, pre);
        const nb = (end ? D4.map(([a, b]) => [end[0] + a, end[1] + b]) : [...Array(Rw).keys()].map((r) => [r, 0]))
          .filter(([r, c]) => r >= 0 && r < Rw && c >= 0 && c < C && !pre.some((p) => p[0] === r && p[1] === c) && g[r][c] !== R.IRIS && !(g[r][c] >= R.OBSTACLE && u[g[r][c] - R.OBSTACLE] <= 0))
          .filter(([r, c]) => 1 + R.finishCost(g, U, [...pre, [r, c]]) <= budget);
        if (!nb.length) break;
        route.push(nb[Math.floor(rnd() * nb.length)]);
        budget -= 1;
      }
    }
    return null;
  };
  const path = [];
  let left = m.moves;
  let plan = null;
  for (;;) {
    if (path.length && path.at(-1)[1] === C - 1) return 'win';
    if (left <= 0) return 'out';
    if (R.isHopelessPath(g, U, path, left)) return 'hopeless';
    const u = R.usesAfter(g, U, path);
    const blocked = new Set(path.map(([r, c]) => r * C + c));
    const from = path.length ? path.at(-1) : null;
    if (!plan || !plan.length) plan = blindRoute(blocked, from, u);
    let nxt = plan && plan[0];
    const usable = nxt && !(g[nxt[0]][nxt[1]] >= R.OBSTACLE && u[g[nxt[0]][nxt[1]] - R.OBSTACLE] <= 0);
    if (!usable) {
      plan = aware(path);
      if (!plan) {
        if (R.canUndoPath(g, U, path, left)) { path.pop(); left -= 1; plan = null; continue; }
        acc.refused += 1;
        return 'stuck';
      }
      nxt = plan[0];
    }
    plan.shift();
    path.push(nxt);
    left -= 1;
  }
}
// The adult (D49): counts the dots; looks for a ditch that fits the uses left among the simple routes round the irises
// and round a spent dragon's obstacles up to H cells longer than the shortest such route, and follows a shortest one it
// finds; none: digs along a shortest such route, planning again at every step; stuck, it undoes that cell and never digs
// it again. H 0 a hasty adult, 2 one who thinks a detour through, 4 a careful adult (r41's lib.mjs).
function adultPlay(m, H, rnd, acc) {
  const g = m.grid;
  const U = m.uses;
  const Rw = m.rows;
  const C = m.cols;
  const path = [];
  let left = m.moves;
  const dead = new Set();
  let plan = null;
  const inG = (r, c) => r >= 0 && r < Rw && c >= 0 && c < C;
  const starts = () => (path.length ? D4.map(([a, b]) => [path.at(-1)[0] + a, path.at(-1)[1] + b]) : [...Array(Rw).keys()].map((r) => [r, 0]));
  // The routes from the ditch's end of at most `limit` cells over cells that aren't walls (irises, the ditch, dead cells,
  // a spent dragon's obstacles); visit(route, obstacle counts). Returns the shortest such route's length.
  const routes = (u, extra, visit) => {
    const blocked = new Set([...path.map(([r, c]) => r * C + c), ...dead]);
    const wall = (r, c) => g[r][c] === R.IRIS || blocked.has(r * C + c) || (g[r][c] >= R.OBSTACLE && u[g[r][c] - R.OBSTACLE] <= 0);
    const d = Array.from({ length: Rw }, () => Array(C).fill(Infinity));
    let fr = [];
    for (let r = 0; r < Rw; r += 1) if (!wall(r, C - 1)) { d[r][C - 1] = 1; fr.push([r, C - 1]); }
    while (fr.length) {
      const nx = [];
      for (const [r, c] of fr) for (const [a, b] of D4) {
        const y = r + a;
        const x = c + b;
        if (!inG(y, x) || wall(y, x) || d[y][x] !== Infinity) continue;
        d[y][x] = d[r][c] + 1;
        nx.push([y, x]);
      }
      fr = nx;
    }
    let shortest = Infinity;
    for (const [r, c] of starts()) if (inG(r, c) && !blocked.has(r * C + c)) shortest = Math.min(shortest, d[r][c]);
    if (shortest === Infinity) return shortest;
    const cnt = [0, 0, 0];
    const route = [];
    const vis = new Set(blocked);
    let n = 0;
    const go = (r, c) => {
      if (!inG(r, c) || vis.has(r * C + c) || g[r][c] === R.IRIS || route.length + d[r][c] > shortest + extra || n > 200000) return;
      const v = g[r][c];
      if (v >= R.OBSTACLE) cnt[v - R.OBSTACLE] += 1;
      route.push([r, c]);
      vis.add(r * C + c);
      if (c === C - 1) { n += 1; visit(route, cnt, shortest); } else for (const [a, b] of D4) go(r + a, c + b);
      route.pop();
      vis.delete(r * C + c);
      if (v >= R.OBSTACLE) cnt[v - R.OBSTACLE] -= 1;
    };
    for (const [r, c] of starts()) go(r, c);
    return shortest;
  };
  for (let guard = 0; guard < 400; guard += 1) {
    if (path.length && path.at(-1)[1] === C - 1) return 'win';
    if (left <= 0) return 'out';
    if (R.isHopelessPath(g, U, path, left)) return 'hopeless';
    const u = R.usesAfter(g, U, path);
    if (!plan || !plan.feasible || !plan.cells.length) {
      let best = Infinity;
      let pick = [];
      const blind = [];
      routes(u, H, (route, cnt, shortest) => {
        if (route.length === shortest) blind.push(route.slice());
        if (cnt.every((k, i) => k <= u[i])) {
          if (route.length < best) { best = route.length; pick = []; }
          if (route.length === best) pick.push(route.slice());
        }
      });
      if (pick.length) plan = { feasible: true, cells: pick[Math.floor(rnd() * pick.length)] };
      else if (blind.length) plan = { feasible: false, cells: blind[Math.floor(rnd() * blind.length)] };
      else plan = null;
    }
    const nxt = plan?.cells[0];
    if (!nxt || (g[nxt[0]][nxt[1]] >= R.OBSTACLE && u[g[nxt[0]][nxt[1]] - R.OBSTACLE] <= 0)) {
      if (path.length && R.canUndoPath(g, U, path, left)) { const q = path.pop(); dead.add(q[0] * C + q[1]); left -= 1; plan = null; continue; }
      acc.refused += 1;
      return 'stuck';
    }
    plan.cells.shift();
    path.push(nxt);
    left -= 1;
  }
  return 'cap';
}
{
  const rates = {};
  const acc = { refused: 0 };
  for (const level of R.LEVELS) {
    const w = { greedy: 0, child: 0, wanderer: 0, onestep: 0, planner: 0, optimal: 0, adult0: 0, adult2: 0, adult4: 0 };
    const ADULT_MEADOWS = 60; // the adults on the first 60 meadows × 5 runs (their search is the slow part)
    const meadows = MEADOWS[level];
    for (const m of meadows) {
      if (m.cheapest <= m.moves) w.optimal += 5;
      if (R.greedy(m.grid, m.uses, { budget: m.moves, hopeless: true }).res === 'win') w.greedy += 5;
      for (let run = 0; run < 5; run += 1) {
        for (const kind of ['child', 'wanderer', 'onestep']) if (play(m, kind, R.mulberry32(m.seed / 7919 * 1000 + run), acc) === 'win') w[kind] += 1;
        if (plannerPlay(m, R.mulberry32(m.seed / 7919 * 1000 + run), acc) === 'win') w.planner += 1;
        if (meadows.indexOf(m) < ADULT_MEADOWS) for (const H of [0, 2, 4]) if (adultPlay(m, H, R.mulberry32(m.seed / 7919 * 1000 + run), acc) === 'win') w[`adult${H}`] += 1;
      }
    }
    rates[level] = Object.fromEntries(Object.entries(w).map(([k, v]) => [k, (100 * v) / (5 * (k.startsWith('adult') ? Math.min(ADULT_MEADOWS, meadows.length) : meadows.length))]));
  }
  console.log(`     balance (${SEEDS} meadows × 5 runs): ${R.LEVELS.map((l) => `${l} ${Object.entries(rates[l]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' ')}`).join(' | ')}`);
  const [E, N, H] = R.LEVELS.map((l) => rates[l]);
  // D49's bands (measured on these meadows: the one-step child 72.4 / 19.7 / 14.8, the planner 98.8 / 37.9 / 18.5, the
  // careful child 97.7 / 75.6 / 62.9, the wanderer 73.7 / 63.9 / 49.9, the adults (60 × 5) 100 / 62 / 44.7 at H 0,
  // 100 / 78.7 / 50.7 at H 2, 100 / 100 / 94.7 at H 4).
  t('balance: optimal always wins; the greedy player (the obvious way) Lehká 100 %, Normální and Těžká 0 % (Sára, 2026-12-21)', () => {
    for (const r of [E, N, H]) assert.equal(r.optimal, 100);
    assert.deepEqual([E.greedy, N.greedy, H.greedy], [100, 0, 0]);
  });
  t('balance: the one-step child (8-year-old) Lehká ≥ 62 %, Normální 12–30 %, Těžká 12–22 % (Sára\'s ~15 % line), Lehká ≥ 30 above Normální, Normální ≥ 3 above Těžká', () => {
    assert.ok(E.onestep >= 62 && N.onestep >= 12 && N.onestep <= 30 && H.onestep >= 12 && H.onestep <= 22, JSON.stringify([E.onestep, N.onestep, H.onestep]));
    assert.ok(E.onestep - N.onestep >= 30 && N.onestep - H.onestep >= 3);
  });
  t('balance: the careful child (filtered) Lehká ≥ 92 %, Normální 65–86 %, Těžká 50–75 %, each ≥ 5 points apart; the wanderer below it, Těžká below its Normální', () => {
    assert.ok(E.child >= 92 && N.child >= 65 && N.child <= 86 && H.child >= 50 && H.child <= 75, JSON.stringify([E.child, N.child, H.child]));
    assert.ok(E.child - N.child >= 5 && N.child - H.child >= 5);
    for (const r of [E, N, H]) assert.ok(r.wanderer < r.child);
    assert.ok(H.wanderer < N.wanderer);
  });
  t('balance: the planner child (11-year-old) Lehká ≥ 92 %, Normální 28–50 %, Těžká 10–28 %, each ≥ 10 points below the level before', () => {
    assert.ok(E.planner >= 92 && N.planner >= 28 && N.planner <= 50 && H.planner >= 10 && H.planner <= 28, JSON.stringify([E.planner, N.planner, H.planner]));
    assert.ok(E.planner - N.planner >= 10 && N.planner - H.planner >= 10);
  });
  t('balance: the adults (D49): H 0 ≥ 97 / 50–75 / 32–56 %, H 2 ≥ 97 / 68–90 / 38–62 %, H 4 ≥ 97 / ≥ 92 / ≥ 85 %; a hasty adult never wins Normální more than 75 % (Sára: "příliš jednoduché")', () => {
    const a = (k) => JSON.stringify([E[k], N[k], H[k]]);
    assert.ok(E.adult0 >= 97 && N.adult0 >= 50 && N.adult0 <= 75 && H.adult0 >= 32 && H.adult0 <= 56, a('adult0'));
    assert.ok(E.adult2 >= 97 && N.adult2 >= 68 && N.adult2 <= 90 && H.adult2 >= 38 && H.adult2 <= 62, a('adult2'));
    assert.ok(E.adult4 >= 97 && N.adult4 >= 92 && H.adult4 >= 85, a('adult4'));
    assert.ok(N.adult2 - H.adult2 >= 15, 'Těžká beats the thinking adult more often');
  });
  t('balance: no balance player ever meets a refused undo', () => {
    assert.equal(acc.refused, 0);
  });
}

// ------------------------------------------------------------------ assets ---

t('the background: vily_meadow_iso.png at BACKGROUND\'s size', () => {
  const png = PNG.sync.read(fs.readFileSync(`${root}/public/assets/backgrounds/vily_meadow_iso.png`));
  assert.deepEqual([png.width, png.height], [R.BACKGROUND.width, R.BACKGROUND.height]);
});
t('the assets in git (the background; every picture OBJECTS, DEFAULTS.assets and the dragons\' frames name)', () => {
  const files = ['public/assets/backgrounds/vily_meadow_iso.png',
    ...Object.values(R.OBJECTS).flat().map((p) => p.src).filter(Boolean).map((src) => `public/${src}`),
    ...Object.values(R.DEFAULTS.assets).filter(Boolean).map((src) => `public/${src}`),
    ...R.DEFAULTS.dragons.flatMap((d) => Object.values(d.frames ?? {})).map((f) => f?.src).filter(Boolean).map((src) => `public/${src}`)];
  for (const f of files) assert.ok(fs.existsSync(`${root}/${f}`), `missing: ${f}`);
  if (process.env.NO_GIT === '1') return;
  const tracked = execFileSync('git', ['-C', root, 'ls-files', ...files], { encoding: 'utf8' }).split('\n').filter(Boolean);
  for (const f of files) assert.ok(tracked.includes(f), `not in git: ${f}`);
});

// The art (step B): the hand copies in ditchRules.js against scripts/cropDitchSprites.mjs's tables (its manifest(): the
// same numbers from the tables and the originals in art/) and against the deployed files.
{
  const C = await import(pathToFileURL(`${root}/scripts/cropDitchSprites.mjs`).href);
  const M = C.manifest(`${root}/art/minigames/vily-ditch`);
  const DIR = 'assets/minigames/vily-ditch/';
  const file = (src) => PNG.sync.read(fs.readFileSync(`${root}/public/${src}`));
  const near = (a, b, msg) => assert.ok(Math.abs(a[0] - b[0]) <= 0.05 && Math.abs(a[1] - b[1]) <= 0.05, `${msg}: ${a} vs ${b}`);
  t('objects: every picture is the script\'s (its src, size, anchor and share, the size the deployed file\'s)', () => {
    for (const [kind, list] of Object.entries(R.OBJECTS)) {
      list.forEach((pic, variant) => {
        const name = kind === 'bloom' ? `iris_${variant + 1}_bloom.png` : `${kind}_${variant + 1}.png`;
        const m = M[name];
        assert.equal(pic.src, DIR + name);
        assert.deepEqual(pic.size, m.size, `${name} size`);
        near(pic.anchor, m.anchor, `${name} anchor`);
        assert.equal(pic.share, m.share, `${name} share`);
        const png = file(pic.src);
        assert.deepEqual([png.width, png.height], pic.size, `${name}: the deployed file`);
      });
    }
  });
  t('the víla: her two pictures the script\'s, one size (she doesn\'t shift when she turns happy); VILA_ASPECT their width ÷ height', () => {
    assert.equal(R.DEFAULTS.assets.vilaNeutral, `${DIR}vila_neutral.png`);
    assert.equal(R.DEFAULTS.assets.vilaHappy, `${DIR}vila_happy.png`);
    const a = file(R.DEFAULTS.assets.vilaNeutral), b = file(R.DEFAULTS.assets.vilaHappy);
    assert.deepEqual([a.width, a.height], M['vila_neutral.png'].size);
    assert.deepEqual([b.width, b.height], [a.width, a.height]);
    assert.equal(R.VILA_ASPECT, a.width / a.height);
  });
  t('the dragons: every frame the script\'s (src, anchor; fly 0\'s and act 4\'s launch points), the deployed sizes', () => {
    const names = ['bezzubka', 'beska', 'burinoha'];
    R.DEFAULTS.dragons.forEach((d, i) => {
      for (const frame of ['fly0', 'fly1', 'fly2', 'act3', 'act4']) {
        const name = `${names[i]}_${frame}.png`;
        const f = d.frames[frame], m = M[name];
        assert.equal(f.src, DIR + name);
        near(f.anchor, m.anchor, `${name} anchor`);
        if (frame === 'fly0' || frame === 'act4') near(f.launchPoint, m.launchPoint, `${name} launch point`);
        else assert.equal(f.launchPoint, undefined, `${name}: a launch point the game never reads`);
        const png = file(f.src);
        assert.deepEqual([png.width, png.height], m.size, `${name}: the deployed file`);
      }
      assert.equal(file(d.frames.fly0.src).width, C.FLY0_WIDTH, `${names[i]}: fly 0 at its width`);
    });
  });
  // On the script's own values (so a wrong point in its table reaches this check, not only the hand copy's): act 4's
  // launch point on an opaque pixel of the deployed act 4, where the shot leaves: Bezzubka's and Běska's mouths in the
  // picture's leading (left) quarter, Buřinoha's whipped tail tip in its bottom tenth (a point on the chest would pass
  // the opaque test alone).
  t('act 4\'s launch point (the script\'s) on an opaque pixel at the mouth or the tail tip', () => {
    ['bezzubka', 'beska', 'burinoha'].forEach((dragon, i) => {
      const name = `${dragon}_act4.png`, png = file(DIR + name), [x, y] = M[name].launchPoint.map(Math.round);
      assert.ok(png.data[(y * png.width + x) * 4 + 3] > 128, `${name}: its launch point ${M[name].launchPoint} on a transparent pixel`);
      if (i < 2) assert.ok(x < png.width / 4, `${name}: its launch point ${M[name].launchPoint} not at the mouth (the left quarter)`);
      else assert.ok(y > png.height * 0.9, `${name}: its launch point ${M[name].launchPoint} not at the tail tip (the bottom tenth)`);
    });
  });
  // Each edit lined up on its still: on the part that doesn't move (the script's PARTS, in the still's original px), the
  // pinned scale and offset fit within 1 px of the best fit in a ±2 px neighbourhood.
  const decoded = new Map();
  const read = (name) => {
    if (!decoded.has(name)) decoded.set(name, PNG.sync.read(fs.readFileSync(`${root}/art/minigames/vily-ditch/${name}`)));
    return decoded.get(name);
  };
  const fit = (A, B, part, s, dx, dy, step = 4) => {
    let sum = 0, n = 0;
    for (let y = part[1]; y <= part[3]; y += step) for (let x = part[0]; x <= part[2]; x += step) {
      const i = (y * A.width + x) * 4;
      if (A.data[i + 3] < 200) continue;
      const bx = Math.round((x - dx) / s), by = Math.round((y - dy) / s);
      if (bx < 0 || by < 0 || bx >= B.width || by >= B.height) { sum += 255 * 3; n += 1; continue; }
      const j = (by * B.width + bx) * 4;
      sum += Math.abs(A.data[i] - B.data[j]) + Math.abs(A.data[i + 1] - B.data[j + 1]) + Math.abs(A.data[i + 2] - B.data[j + 2]);
      n += 1;
    }
    return sum / n;
  };
  const edits = [...C.BLOOMS.map(([e, s, ...p]) => [e, s, p]), [C.VILA.happy[0], C.VILA.still, C.VILA.happy.slice(1)],
    ...Object.values(C.DRAGONS).flatMap((d) => Object.entries(d.frames).filter(([n]) => n !== 'fly0').map(([, [e, ...p]]) => [e, d.frames.fly0[0], p.slice(0, 3)]))];
  t('every edit lined up on its still (no scale 1 % off fits better; the pinned offset within 1 px of the best; on a part that doesn\'t move)', () => {
    for (const [edit, still, [s, dx, dy]] of edits) {
      const A = read(still), B = read(edit), part = C.PARTS[still];
      // The scale: no scale 1 % off, with the best offset within 12 px, fits better than the pinned one (a wrong scale
      // shifts the part by ~10 px, more than the offset search below covers; measured: a pinned scale 1.3 % off loses).
      const pinned = fit(A, B, part, s, dx, dy, 6);
      for (const f2 of [0.99, 1.01]) {
        for (let ox = -12; ox <= 12; ox += 2) for (let oy = -12; oy <= 12; oy += 2) {
          assert.ok(fit(A, B, part, s * f2, dx + ox, dy + oy, 6) >= pinned, `${edit}: a scale ${(s * f2).toFixed(4)} fits ${still} better than its pinned ${s}: re-pin its fit in scripts/cropDitchSprites.mjs`);
        }
      }
      let best = { c: Infinity };
      for (let ox = -2; ox <= 2; ox += 1) for (let oy = -2; oy <= 2; oy += 1) {
        const c = fit(A, B, part, s, dx + ox, dy + oy);
        if (c < best.c) best = { c, ox, oy };
      }
      assert.ok(Math.abs(best.ox) <= 1 && Math.abs(best.oy) <= 1, `${edit} sits ${best.ox}, ${best.oy} px off ${still}: re-pin its fit in scripts/cropDitchSprites.mjs (or its still's part in PARTS, if the still was re-rolled)`);
    }
  });
}
process.exit(failures ? 1 : 0);
