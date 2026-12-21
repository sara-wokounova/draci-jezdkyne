// Layouts for the víly's ditch's browser checks (D47): searches seeds through the pure rules (ditchRules.js, in node)
// for a meadow a check needs and computes its key sequence through dig / undo, so the check replays it in the game
// (the same seed gives the same meadow there). No test-only code path in the game (the checks read its fields). A layout not found in 5000 seeds throws,
// saying which.
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '');
export const R = await import(pathToFileURL(`${root}/src/engine/minigames/ditchRules.js`).href);
/** The meadow a seed gives (a fallback's console warning silenced while searching). */
export function meadowFor(config, seed, level = 'normal') {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return R.generate(R.normalize(config, level), seed);
  } finally {
    console.warn = warn;
  }
}

/** A cheapest ditch (its cells in order, [col, row]) through a BFS over (cell, uses) with parents (ditchRules' solve
 *  gives only the cost). */
export function cheapestPath(m) {
  const { grid: g, rows, cols, uses } = m;
  const key = (r, c, u) => `${r},${c},${u.join(',')}`;
  const enter = (r, c, u) => {
    const v = g[r][c];
    if (v === R.IRIS) return null;
    if (v === R.GRASS) return u;
    if (u[v - R.OBSTACLE] <= 0) return null;
    const n = u.slice();
    n[v - R.OBSTACLE] -= 1;
    return n;
  };
  const parent = new Map();
  let frontier = [];
  for (let r = 0; r < rows; r += 1) {
    const u = enter(r, 0, uses);
    if (u && !parent.has(key(r, 0, u))) { parent.set(key(r, 0, u), null); frontier.push([r, 0, u]); }
  }
  while (frontier.length) {
    const next = [];
    for (const [r, c, u] of frontier) {
      if (c === cols - 1) {
        const path = [];
        let k = key(r, c, u);
        let cell = [r, c, u];
        while (cell) {
          path.unshift([cell[1], cell[0]]);
          cell = parent.get(k);
          k = cell ? key(...cell) : null;
        }
        return path;
      }
      for (const [a, b] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
        const nr = r + a;
        const nc = c + b;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        const nu = enter(nr, nc, u);
        if (!nu || parent.has(key(nr, nc, nu))) continue;
        // a simple path only: no cell twice (the BFS by cost never needs to, but uses make states repeat cells)
        let back = [r, c, u];
        let seen = false;
        while (back) { if (back[0] === nr && back[1] === nc) seen = true; back = parent.get(key(...back)); }
        if (seen) continue;
        parent.set(key(nr, nc, nu), [r, c, u]);
        next.push([nr, nc, nu]);
      }
    }
    frontier = next;
  }
  return null;
}

/** The keys that dig `cells` ([col, row], a path: no undos) from an empty ditch: the first arrow shows the marker (on
 *  markerRow), ↑/↓ move it, → digs column 0; then each arrow its direction. (outOfMovesRun encodes its undos itself.) */
export function keysFor(m, cells) {
  const keys = ['ArrowRight'];
  let row = m.markerRow;
  let end = null;
  for (const cell of cells) {
    const [col, r] = cell;
    if (!end) {
      while (row > r) { keys.push('ArrowUp'); row -= 1; }
      while (row < r) { keys.push('ArrowDown'); row += 1; }
      keys.push('ArrowRight');
    } else {
      keys.push(col > end[0] ? 'ArrowRight' : col < end[0] ? 'ArrowLeft' : r < end[1] ? 'ArrowUp' : 'ArrowDown');
    }
    end = cell;
  }
  return keys;
}

/** Seeds from `start`, the first whose meadow passes `test(m)` (which returns a result or null). */
export function find(name, config, level, test, start = 1) {
  for (let seed = start; seed < start + 5000; seed += 1) {
    const m = meadowFor(config, seed, level);
    if (m.fallback) continue;
    const found = test(m);
    if (found) return { seed, m, ...found };
  }
  throw new Error(`ditchLayouts: no meadow for "${name}" in 5000 seeds`);
}

/** A win: the cheapest ditch. */
export const winning = (level = 'normal', start = 1) => find('a win', {}, level, (m) => {
  const path = cheapestPath(m);
  return path ? { path, keys: keysFor(m, path) } : null;
}, start);

/** A win whose first two cells are grass (a tap there digs at once: no dragon's hold to wait for). */
export const grassFirst = (level = 'normal', start = 1) => find('a win starting on grass', {}, level, (m) => {
  const path = cheapestPath(m);
  const grass = ([c, r]) => m.grid[r][c] === R.GRASS;
  return path && grass(path[0]) && grass(path[1]) ? { path, keys: keysFor(m, path) } : null;
}, start);

/** Two neighbouring grass cells on column 0 ((0, row) and (0, row + 1)) and a grass cell on column 0 elsewhere. */
export const twoGrassStarts = (level = 'normal') => find('two grass starts', {}, level, (m) => {
  const g = (r) => m.grid[r]?.[0] === R.GRASS;
  const row = [...Array(m.rows - 1).keys()].find((r) => g(r) && g(r + 1));
  return row === undefined ? null : { row };
});

/** A first move on an obstacle (column 0) of dragon `d` (0 Bezzubka, 1 Běska, 2 Buřinoha). */
export const obstacleFirst = (d, level = 'normal', start = 1) => find(`dragon ${d} first`, {}, level, (m) => {
  const row = m.grid.findIndex((r) => r[0] === R.OBSTACLE + d);
  return row >= 0 ? { cell: [0, row] } : null;
}, start);

/** The greedy player's round with the real budget ending hopeless within `max` actions: its trace as keys. */
export const hopelessRun = (level = 'hard', max = 6) => find('hopeless', {}, level, (m) => {
  const trace = [];
  const res = R.greedy(m.grid, m.uses, { budget: m.moves, hopeless: true, trace });
  if (res.res !== 'hopeless' || trace.length > max || trace.length === 0 || trace.includes('u')) return null;
  const cells = trace.map(([r, c]) => [c, r]);
  return { cells, keys: keysFor(m, cells) };
});

/** "Tahy došly": all of the cheapest ditch but its last cell, the spare moves burned by dig-and-undo pairs (each step
 *  checked not to end the round), then a dig that doesn't win with 1 move left. Keys only. */
export const outOfMovesRun = (level = 'normal') => find('out of moves', {}, level, (m) => {
  const path = cheapestPath(m);
  if (!path) return null;
  const s = R.createState(m);
  const actions = [];
  for (const [col, row] of path.slice(0, -1)) {
    if (R.dig(s, col, row).end) return null;
    actions.push([col, row]);
  }
  const last = path.at(-1);
  // Burn the spare moves: a dig into a neighbour that isn't the way on, then undo it.
  while (s.left > 1) {
    const side = R.allowed(s).find((c) => !(c.col === last[0] && c.row === last[1]) && c.col < s.cols - 1);
    if (!side) return null;
    const r = R.dig(s, side.col, side.row);
    if (r.end) return null;
    actions.push([side.col, side.row]);
    if (s.left <= 1) return null;
    if (R.undo(s).type === 'refused') return null;
    actions.push('u');
  }
  const final = R.allowed(s).find((c) => c.col < s.cols - 1 && R.classify(s, c.col, c.row).type === 'dug');
  if (!final) return null;
  if (R.dig(s, final.col, final.row).end !== 'outOfMoves') return null;
  actions.push([final.col, final.row]);
  // keysFor needs the ditch's end after an undo: rebuild it from the actions.
  const keys = ['ArrowRight'];
  let row = m.markerRow;
  const ditch = [];
  for (const a of actions) {
    if (a === 'u') { keys.push('Backspace'); ditch.pop(); continue; }
    const end = ditch.at(-1);
    if (!end) {
      while (row > a[1]) { keys.push('ArrowUp'); row -= 1; }
      while (row < a[1]) { keys.push('ArrowDown'); row += 1; }
      keys.push('ArrowRight');
    } else keys.push(a[0] > end[0] ? 'ArrowRight' : a[0] < end[0] ? 'ArrowLeft' : a[1] < end[1] ? 'ArrowUp' : 'ArrowDown');
    ditch.push(a);
  }
  return { keys, actions };
});
