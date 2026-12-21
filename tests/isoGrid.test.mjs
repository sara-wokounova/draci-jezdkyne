// The isometric projection (D47): src/engine/minigames/isoGrid.js, pure, shared by the víly's ditch and the třezalka.
//   node tests/isoGrid.test.mjs [repoOrCopy]
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = (process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url))).replaceAll('\\', '/').replace(/\/$/, '');
const I = await import(pathToFileURL(`${root}/src/engine/minigames/isoGrid.js`).href);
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
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const iso = I.createIso({ tileW: 120, top: { x: 446, y: 170 } });
const apply = (m, x, y) => ({ x: m.a * x + m.c * y + m.tx, y: m.b * x + m.d * y + m.ty });

t('toScreen: the 2:1 projection (x = top.x + (u − v)·W/2, y = top.y + (u + v)·W/4)', () => {
  assert.deepEqual(iso.toScreen(0, 0), { x: 446, y: 170 });
  assert.deepEqual(iso.toScreen(1, 0), { x: 506, y: 200 });
  assert.deepEqual(iso.toScreen(0, 1), { x: 386, y: 200 });
  assert.deepEqual(iso.toScreen(9, 5), { x: 686, y: 590 });
});
t('toGround is the exact inverse (round trips both ways)', () => {
  for (const [u, v] of [[0, 0], [3.25, 1.5], [-0.35, 4.9], [8.99, 0.01], [12, -3]]) {
    const p = iso.toScreen(u, v);
    const g = iso.toGround(p.x, p.y);
    assert.ok(near(g.u, u) && near(g.v, v), `${u},${v} → ${g.u},${g.v}`);
  }
  for (const [x, y] of [[446, 170], [100, 400], [999, 12]]) {
    const g = iso.toGround(x, y);
    const p = iso.toScreen(g.u, g.v);
    assert.ok(near(p.x, x) && near(p.y, y));
  }
});
t('groundMatrix: equals toScreen at unit 1, and maps unit-tile points to toScreen(point × unit) at 1/100', () => {
  const m1 = iso.groundMatrix();
  const m100 = iso.groundMatrix(1 / 100);
  for (const [u, v] of [[0, 0], [1, 0], [0, 1], [2.5, 3.75], [-0.35, 5]]) {
    const a = apply(m1, u, v);
    const s = iso.toScreen(u, v);
    assert.ok(near(a.x, s.x) && near(a.y, s.y), `unit 1 at ${u},${v}`);
    const b = apply(m100, u * 100, v * 100);
    assert.ok(near(b.x, s.x, 1e-6) && near(b.y, s.y, 1e-6), `unit 1/100 at ${u},${v}`);
  }
});
t('cellAt: cell centres and points just inside each edge; null outside', () => {
  for (let col = 0; col < 9; col += 1) {
    for (let row = 0; row < 5; row += 1) {
      for (const [du, dv] of [[0.5, 0.5], [0.001, 0.5], [0.999, 0.5], [0.5, 0.001], [0.5, 0.999]]) {
        const p = iso.toScreen(col + du, row + dv);
        assert.deepEqual(iso.cellAt(p.x, p.y, 9, 5), { col, row }, `${col},${row} at ${du},${dv}`);
      }
    }
  }
  for (const [u, v] of [[-0.01, 2], [9.01, 2], [3, -0.01], [3, 5.01]]) {
    const p = iso.toScreen(u, v);
    assert.equal(iso.cellAt(p.x, p.y, 9, 5), null, `${u},${v}`);
  }
});
t('fitDiamond: the top, bottom and left vertices where asked, for every cols 4–12 × rows 3–8', () => {
  for (let cols = 4; cols <= 12; cols += 1) {
    for (let rows = 3; rows <= 8; rows += 1) {
      const { tileW, top } = I.fitDiamond(cols, rows, { topY: 170, bottomY: 590, leftX: 146 });
      const g = I.createIso({ tileW, top });
      assert.ok(near(g.toScreen(0, 0).y, 170), 'top');
      assert.ok(near(g.toScreen(cols, rows).y, 590), 'bottom');
      assert.ok(near(g.toScreen(0, rows).x, 146), 'left');
      assert.ok(near(g.toScreen(cols, 0).x - g.toScreen(0, rows).x, 840), `${cols}×${rows}: 840 wide`);
    }
  }
  assert.ok(near(I.fitDiamond(9, 5, { topY: 170, bottomY: 590, leftX: 146 }).tileW, 120));
});
t('the four arrow directions keep their screen sense (→ right, ← left, ↑ up, ↓ down)', () => {
  const c = iso.toScreen(4.5, 2.5);
  const right = iso.toScreen(5.5, 2.5); // the next column
  const left = iso.toScreen(3.5, 2.5);
  const up = iso.toScreen(4.5, 1.5); // the row behind
  const down = iso.toScreen(4.5, 3.5);
  assert.ok(right.x > c.x && left.x < c.x && up.y < c.y && down.y > c.y);
});
t('depth: nearer is higher; depthKey unique per cell and ordered by depth', () => {
  assert.ok(I.depth(1, 1) > I.depth(1, 0) && I.depth(0, 2) > I.depth(1, 0));
  const all = new Set();
  for (let col = 0; col < 64; col += 1) for (let row = 0; row < 16; row += 1) all.add(I.depthKey(col, row));
  assert.equal(all.size, 64 * 16, 'unique for every cols < 64');
  const keys = new Set();
  for (let col = 0; col < 12; col += 1) {
    for (let row = 0; row < 8; row += 1) {
      const k = I.depthKey(col, row);
      assert.ok(!keys.has(k), 'unique');
      keys.add(k);
      for (let c2 = 0; c2 < 12; c2 += 1) {
        for (let r2 = 0; r2 < 8; r2 += 1) {
          if (I.depth(c2 + 0.5, r2 + 0.5) > I.depth(col + 0.5, row + 0.5)) assert.ok(I.depthKey(c2, r2) > k, 'by depth');
        }
      }
    }
  }
});
t('diamond: a cell\'s corners are toScreen of its square\'s corners (top, right, bottom, left)', () => {
  assert.deepEqual(I.diamond(2, 1, iso), [iso.toScreen(2, 1), iso.toScreen(3, 1), iso.toScreen(3, 2), iso.toScreen(2, 2)]);
});
t('inSquare: strict edges, widened by slop', () => {
  assert.equal(I.inSquare(2.5, 1.5, 2, 1, 0), true);
  assert.equal(I.inSquare(2, 1.5, 2, 1, 0), false);
  assert.equal(I.inSquare(3, 1.5, 2, 1, 0), false);
  assert.equal(I.inSquare(1.6, 1.5, 2, 1, 0.5), true);
  assert.equal(I.inSquare(1.5, 1.5, 2, 1, 0.5), false);
  assert.equal(I.inSquare(2.5, 2.5, 2, 1, 0.5), false);
});
t('inArtRect: the box above the centre line, strict edges, unequal left and right', () => {
  const c = iso.toScreen(2.5, 1.5);
  assert.equal(I.inArtRect(c.x, c.y - 1, 2, 1, iso, 30, 50, 60), true);
  assert.equal(I.inArtRect(c.x, c.y, 2, 1, iso, 30, 50, 60), false, 'the centre line itself');
  assert.equal(I.inArtRect(c.x, c.y - 60, 2, 1, iso, 30, 50, 60), false, 'the top edge');
  assert.equal(I.inArtRect(c.x - 30, c.y - 10, 2, 1, iso, 30, 50, 60), false, 'the left edge');
  assert.equal(I.inArtRect(c.x - 29.9, c.y - 10, 2, 1, iso, 30, 50, 60), true);
  assert.equal(I.inArtRect(c.x + 49.9, c.y - 10, 2, 1, iso, 30, 50, 60), true, 'further right than left');
  assert.equal(I.inArtRect(c.x + 50, c.y - 10, 2, 1, iso, 30, 50, 60), false);
});
process.exit(failures ? 1 : 0);
