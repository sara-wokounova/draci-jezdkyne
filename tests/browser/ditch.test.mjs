// The víly's ditch (D47) on the play-test page (`?game=strouha`), and once in the story (D45's Back rule with this
// game): the page's selects, sliders, floors and link; digging by tap and by keys; the start guard; hit-testing;
// the double-tap gap; a dragon's act; undo; the win, the losses; the remembered meadow; the pauses; D24's backstop.
// The rules themselves are checked in node (tests/ditchRules.test.mjs); the meadows a check needs come from
// ditchLayouts.mjs (the same seed gives the same meadow in node and in the game).
//   node tests/browser/ditch.test.mjs <base url>   (ONLY=<part of a check name>; base url default http://localhost:5173/)
// Needs a running server (npm run dev, npm run preview, or the live site) and the installed Chrome. No check reads
// constructor names, imports from /src/ or attributes listeners by script URL (a build minifies and bundles).
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { R, cheapestPath, find, grassFirst, hopelessRun, keysFor, meadowFor, obstacleFirst, outOfMovesRun, twoGrassStarts, winning } from './ditchLayouts.mjs';

const base = process.argv[2] ?? 'http://localhost:5173/';
const ONLY = process.env.ONLY;
const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
let failures = 0;

async function check(name, fn, { viewport = { width: 1280, height: 720 }, hasTouch = false, init, allowErrors, help = false } = {}) {
  if (ONLY && !name.includes(ONLY)) return;
  const context = await browser.newContext({ viewport, hasTouch, isMobile: hasTouch });
  const page = await context.newPage();
  // The "Jak hrát" card (D49) shows once per tab before the first round: every check but the card's own has seen it.
  if (!help) await page.addInitScript(() => { try { sessionStorage.setItem('vn:ditchDig:help', '1'); } catch { /* none */ } });
  if (init) await page.addInitScript(init);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    // (the site has no favicon; a backstop check logs its own error)
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico') && !/Minigame error/.test(m.text()) && !(allowErrors && allowErrors.test(m.text()))) errors.push(m.text());
  });
  try {
    await fn(page);
    assert.deepEqual(errors, [], 'console errors');
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL ${name}\n     ${String(error.message).split('\n').join('\n     ')}`);
  } finally {
    await context.close();
  }
}
async function open(page, query = '') {
  await page.goto(`${base}playtest.html?game=strouha${query}`);
  await page.waitForFunction(() => window.__vn && document.querySelector('#pt-link')?.value);
}
const value = (page, sel) => page.inputValue(sel);
const linkParams = async (page) => Object.fromEntries(new URL(await page.inputValue('#pt-link')).searchParams);
/** The running round, once built (its listeners bound), and its start guard open. */
async function ready(page) {
  await page.waitForFunction(() => window.__vn.minigames.activeGame?.objects);
  await page.waitForTimeout(650);
}
async function startRound(page, query = '') {
  await open(page, query);
  await page.click('#pt-play');
  await ready(page);
}
/** A round run straight through the manager (a seedless one, or a config the page can't set), the panel hidden. */
async function runGame(page, config, difficulty = 'normal') {
  await page.evaluate(([cfg, level]) => {
    document.querySelector('#pt-panel').hidden = true;
    window.__outcome = window.__vn.minigames.run({ type: 'ditchDig', allowSkip: true, config: cfg }, { difficulty: level });
  }, [config, difficulty]);
  await ready(page);
}
const game = (page) => page.evaluate(() => {
  const g = window.__vn.minigames.activeGame;
  if (!g?.state) return null;
  return {
    ditch: g.state.ditch.map(([r, c]) => [c, r]), left: g.state.left, moves: g.state.moves, outcome: g.state.outcome,
    reason: g.state.reason, seed: g.meadow.seed, grid: g.state.grid, hold: g.hold !== null, line: g.line && g.t < g.line.until ? g.line.text : null,
    marker: { ...g.marker }, cfg: g.cfg, uses: g.state.uses, t: g.t,
  };
});
/** A cell's point (du, dv inside its ground square) in screen px. */
const cellPoint = (page, col, row, du = 0.5, dv = 0.5) => page.evaluate(([c, r, a, b]) => {
  const g = window.__vn.minigames.activeGame;
  const p = g.L.iso.toScreen(c + a, r + b);
  return { x: g.root.position.x + p.x * g.root.scale.x, y: g.root.position.y + p.y * g.root.scale.x };
}, [col, row, du, dv]);
const fieldPoint = (page, x, y) => page.evaluate(([fx, fy]) => {
  const g = window.__vn.minigames.activeGame;
  return { x: g.root.position.x + fx * g.root.scale.x, y: g.root.position.y + fy * g.root.scale.x };
}, [x, y]);
async function tap(page, col, row, du, dv) {
  const p = await cellPoint(page, col, row, du, dv);
  await page.mouse.click(p.x, p.y);
}
/** The dragon's act over (a tick first: a tap or key is handled on the next tick, when the hold may begin). */
const settle = async (page) => {
  await page.waitForTimeout(40);
  await page.waitForFunction(() => { const g = window.__vn.minigames.activeGame; return g?.queue.length === 0 && g.hold === null; });
};
/** Keys one by one, each act waited out (a key during the hold is dropped), Backspace past UNDO_GAP. */
async function press(page, keys) {
  for (const key of keys) {
    await page.keyboard.press(key);
    await page.waitForTimeout(key === 'Backspace' ? 350 : 60);
    await settle(page);
  }
}
const result = (page) => page.waitForSelector('.mg-result:not(.hidden)', { timeout: 15000 });

// ------------------------------------------------------------------ the page ---

await check('page: heading, the switch, 9 sliders, the level and rows selects, the link with game=, level=, rows= and seed=', async (page) => {
  await open(page, '&seed=4711');
  assert.equal(await page.title(), 'Zkušební strouha pro víly');
  assert.equal(await page.getAttribute('#pt-switch [data-game=strouha]', 'aria-current'), 'page');
  assert.equal(await page.locator('#pt-sliders input[type=range]').count(), 9);
  assert.equal(await page.isVisible('#pt-level'), true);
  assert.equal(await page.isVisible('#pt-rows'), true);
  assert.equal(await page.isVisible('#pt-new'), false);
  assert.equal(await page.isVisible('#pt-meadow'), false);
  assert.equal(await page.getAttribute('#pt-defaults', 'href'), 'playtest.html?game=strouha');
  assert.equal(await page.inputValue('#pt-link'), `${base}playtest.html?game=strouha&level=normal&slack=4&uses=2&iris=0.3&obstacle=0.25&cols=9&wind=3&squeeze=2&trapLo=2&trapHi=30&rows=6&seed=4711`);
  assert.match(page.url(), /&rows=6&seed=4711$/);
  await open(page); // no seed: a random one, written back
  assert.match((await linkParams(page)).seed, /^\d+$/);
  assert.match(page.url(), /&seed=\d+$/);
});
await check('page: the other pages without the rows select or seed=; the zubr page keeps its level select', async (page) => {
  for (const [q, level] of [['?game=jezevci', false], ['?game=zubr', true], ['', false]]) {
    await page.goto(`${base}playtest.html${q}`);
    await page.waitForFunction(() => window.__vn && document.querySelector('#pt-link')?.value);
    assert.equal(await page.isVisible('#pt-rows'), false, q);
    assert.equal(await page.isVisible('#pt-level'), level, q);
    assert.doesNotMatch(await page.inputValue('#pt-link'), /seed=|rows=/, q);
  }
});
await check('URL in: rows=4 and seed= into the config; rows=3, 7 or x → 6; a negative seed reduced; level=hard → Těžká\'s defaults', async (page) => {
  await startRound(page, '&level=hard&rows=4&seed=99&cols=10');
  const g = await game(page);
  assert.deepEqual([g.cfg.rows, g.cfg.cols, g.seed, g.cfg.level, g.cfg.slack, g.cfg.uses], [4, 10, 99, 'hard', 2, 1]);
  assert.deepEqual([g.cfg.trapWindow, g.cfg.wind, g.cfg.squeeze], [[2, 30], 4, 3]);
  for (const bad of ['3', '7', 'x']) {
    await open(page, `&rows=${bad}`);
    assert.equal(await value(page, '#pt-rows'), '6');
  }
  await open(page, '&rows=5&wind=2&squeeze=1');
  await page.click('#pt-play');
  await ready(page);
  const g5 = await game(page);
  assert.deepEqual([g5.cfg.rows, g5.cfg.wind, g5.cfg.squeeze], [5, 2, 1]);
  await open(page, '&seed=-1&level=nonsense');
  assert.equal((await linkParams(page)).seed, '4294967295');
  assert.equal(await value(page, '#pt-level'), 'normal');
});
await check('level select: Normální → Lehká shows and links [−9, −4], back [2, 30]; cols and rows kept', async (page) => {
  await open(page, '&cols=8&rows=4');
  await page.selectOption('#pt-level', 'easy');
  let p = await linkParams(page);
  assert.deepEqual([p.level, p.slack, p.uses, p.trapLo, p.trapHi, p.cols, p.rows], ['easy', '10', '3', '-9', '-4', '8', '4']);
  assert.match(page.url(), /level=easy/);
  await page.selectOption('#pt-level', 'normal');
  p = await linkParams(page);
  assert.deepEqual([p.trapLo, p.trapHi, p.wind, p.squeeze, p.cols, p.rows], ['2', '30', '3', '2', '8', '4']);
});
await check('floors: trapLo=3&trapHi=1 → [3, 3]; slack=2&trapLo=-5 → −1; the shown numbers follow', async (page) => {
  await open(page, '&trapLo=3&trapHi=1');
  assert.deepEqual([await value(page, '[name=trapLo]'), await value(page, '[name=trapHi]')], ['3', '3']);
  assert.equal(await page.textContent('[name=trapHi] + output'), '3');
  await open(page, '&slack=2&trapLo=-5&trapHi=-3');
  assert.deepEqual([await value(page, '[name=trapLo]'), await value(page, '[name=trapHi]')], ['-1', '-1']);
  assert.equal(await page.textContent('[name=trapLo] + output'), '−1');
  assert.equal(await page.getAttribute('[name=trapLo]', 'min'), '-9', 'the min stays (a min changed by code clamps silently)');
});
await check('floors: on Lehká a trusted "Rezerva tahů" 10 → 2 raises [−9, −4] to [−1, −1]; no replaceState per input; the link follows', async (page) => {
  await open(page, '&level=easy');
  await page.evaluate(() => {
    window.__replace = 0;
    const real = history.replaceState.bind(history);
    history.replaceState = (...args) => { window.__replace += 1; return real(...args); };
  });
  await page.focus('[name=slack]');
  for (let i = 0; i < 8; i += 1) await page.keyboard.press('ArrowLeft'); // trusted input (each also a change)
  assert.deepEqual([await value(page, '[name=slack]'), await value(page, '[name=trapLo]'), await value(page, '[name=trapHi]')], ['2', '-1', '-1']);
  assert.equal(await page.textContent('[name=trapLo] + output'), '−1');
  const p = await linkParams(page);
  assert.deepEqual([p.slack, p.trapLo, p.trapHi], ['2', '-1', '-1']);
  assert.ok(await page.evaluate(() => window.__replace) <= 8, 'one replaceState per change at most');
  // A trusted move of the high end below the low pushes the low down with it; of the low above the high, the high up.
  await page.focus('[name=trapHi]');
  await page.keyboard.press('ArrowRight');
  await page.focus('[name=trapLo]');
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowRight');
  assert.deepEqual([await value(page, '[name=trapLo]'), await value(page, '[name=trapHi]')], ['2', '2']);
  await page.focus('[name=trapHi]');
  await page.keyboard.press('ArrowLeft');
  assert.deepEqual([await value(page, '[name=trapLo]'), await value(page, '[name=trapHi]')], ['1', '1']);
});
await check('floors: a mouse drag 10 → 2 → 10 in one gesture (no change event) leaves the link field naming every slider; Hrát writes the address bar', async (page) => {
  await open(page, '&level=easy');
  await page.evaluate(() => { window.__changes = 0; document.querySelector('[name=slack]').addEventListener('change', () => { window.__changes += 1; }); });
  const box = await page.locator('[name=slack]').boundingBox();
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width - 2, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i += 1) await page.mouse.move(box.x + box.width - 2 - ((box.width - 4) * i) / 10, y);
  for (let i = 1; i <= 10; i += 1) await page.mouse.move(box.x + 2 + ((box.width - 4) * i) / 10, y);
  await page.mouse.move(box.x + box.width + 30, y);
  await page.mouse.up();
  assert.equal(await page.evaluate(() => window.__changes), 0, 'set-up: the drag fired no change');
  const p = await linkParams(page);
  assert.deepEqual([p.slack, p.trapLo, p.trapHi], ['10', '-1', '-1']);
  assert.match(page.url(), /trapLo=-9/, 'the address bar lags until Hrát (accepted)');
  await page.click('#pt-play');
  await ready(page);
  assert.match(page.url(), /slack=10&uses=3&iris=0.18&obstacle=0.16&cols=9&wind=1&squeeze=0&trapLo=-1&trapHi=-1/);
  const g = await game(page);
  assert.deepEqual(g.cfg.trapWindow, [-1, -1]);
});
await check('Hrát: the values in the config and the level as the difficulty; the focus blurred (also on the zubr page)', async (page) => {
  await open(page, '&level=hard&slack=5&uses=2&iris=0.3&obstacle=0.25&cols=10&trapLo=2&trapHi=3&rows=4&seed=777');
  await page.focus('#pt-rows');
  await page.click('#pt-play');
  await ready(page);
  const g = await game(page);
  assert.deepEqual([g.cfg.level, g.cfg.slack, g.cfg.uses, g.cfg.density, g.cfg.cols, g.cfg.rows, g.cfg.trapWindow, g.seed],
    ['hard', 5, 2, { iris: 0.3, obstacle: 0.25 }, 10, 4, [2, 3], 777]);
  assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
  await page.goto(`${base}playtest.html?game=zubr`);
  await page.waitForFunction(() => window.__vn && document.querySelector('#pt-link')?.value);
  await page.focus('#pt-level');
  await page.click('#pt-play');
  await page.waitForFunction(() => window.__vn.minigames.activeGame?.state);
  assert.equal(await page.evaluate(() => document.activeElement === document.body), true, 'the zubr page');
});

// ------------------------------------------------------------------ the round ---

await check('no instructions pill in any frame; the víla says the start hint when the guard opens, gone after 3 s', async (page) => {
  await open(page, '&seed=1');
  await page.evaluate(() => {
    // Every frame from the HUD's creation (a mutation callback would see it between the HUD's markup and the game's
    // start(), before any paint): the pill must never be on screen when a frame is drawn.
    window.__pill = false;
    const frame = () => {
      const pill = document.querySelector('.mg-instructions');
      if (pill && !pill.classList.contains('hidden') && pill.getBoundingClientRect().height > 0) window.__pill = true;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await page.click('#pt-play');
  await ready(page);
  assert.equal(await page.evaluate(() => window.__pill), false);
  assert.equal((await game(page)).line, 'Kopejte strouhu z mokřiny k potůčku!');
  await page.waitForTimeout(R.START_HINT_SECONDS * 1000 + 100);
  assert.equal((await game(page)).line, null);
}, { viewport: { width: 568, height: 270 } });
await check('the start hint ends at the first dig; an iris tap\'s line takes the bubble and the hint never comes back', async (page) => {
  const { seed, m } = winning();
  await startRound(page, `&seed=${seed}`);
  const path = cheapestPath(m);
  await tap(page, path[0][0], path[0][1]);
  await page.waitForTimeout(100);
  await settle(page);
  assert.equal((await game(page)).line, null);
});
await check('the start guard: two taps 200 ms apart right after the round binds dig nothing; a tap 600 ms after the last digs', async (page) => {
  const { seed, m } = grassFirst();
  const path = cheapestPath(m);
  await open(page, `&seed=${seed}`);
  await page.click('#pt-play');
  await page.waitForFunction(() => window.__vn.minigames.activeGame?.objects);
  await tap(page, path[0][0], path[0][1]);
  await page.waitForTimeout(200);
  await tap(page, path[0][0], path[0][1]);
  await page.waitForTimeout(100);
  let g = await game(page);
  assert.deepEqual([g.ditch.length, g.left], [0, g.moves]);
  await page.waitForTimeout(600);
  await tap(page, path[0][0], path[0][1]);
  await page.waitForTimeout(100);
  await settle(page);
  g = await game(page);
  assert.deepEqual(g.ditch, [path[0]]);
  // Every keydown moves the guard on, not only the game's keys: Enter mashed from the story's last line keeps it shut.
  await page.click('.mg-skip-btn');
  await page.click('.mg-skip-lose');
  await page.waitForTimeout(700);
  await page.click('#pt-play');
  await page.waitForFunction(() => window.__vn.minigames.activeGame?.objects);
  for (let i = 0; i < 4; i += 1) { await page.keyboard.press('Enter'); await page.waitForTimeout(200); }
  await tap(page, path[0][0], path[0][1]);
  await page.waitForTimeout(100);
  assert.equal((await game(page)).ditch.length, 0, 'Enter kept the guard shut');
});
await check('keys: no marker before the first arrow; it shows on the seed\'s row (≠ the middle), ↑/↓ move it, → digs, Enter never; a held arrow digs one', async (page) => {
  const { seed, m } = winning();
  await startRound(page, `&seed=${seed}`);
  assert.equal((await game(page)).marker.shown, false);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(80);
  let g = await game(page);
  assert.deepEqual([g.marker.shown, g.marker.row, g.ditch.length], [true, m.markerRow, 0]);
  assert.notEqual(m.markerRow, 2);
  await page.keyboard.press('ArrowLeft'); // nothing before the first dig
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(80);
  assert.equal((await game(page)).marker.row, Math.max(0, m.markerRow - 1));
  for (let i = 0; i < 6; i += 1) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(80);
  assert.equal((await game(page)).marker.row, m.rows - 1, 'stops at the end');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(80);
  assert.equal((await game(page)).ditch.length, 0, 'Enter never digs');
  // Held arrow (repeats): the path's cells via keys, each a single press held 600 ms (repeats ignored).
  const keys = keysFor(m, cheapestPath(m)).slice(1); // the marker is shown already
  let row = m.rows - 1;
  const toRow = m.markerRow; // keysFor starts from markerRow: move the marker back there first
  while (row > toRow) { await page.keyboard.press('ArrowUp'); row -= 1; }
  await page.waitForTimeout(80);
  await page.keyboard.down(keys[0]);
  await page.waitForTimeout(600);
  await page.keyboard.up(keys[0]);
  await settle(page);
  g = await game(page);
  assert.ok(g.ditch.length <= 1, 'a held key digs at most one cell');
});
await check('keys: each arrow is a tap on the end\'s grid neighbour; into an iris the víla\'s bubble, into a refused cell a flash, off the grid nothing', async (page) => {
  const { seed, m } = winning();
  await startRound(page, `&seed=${seed}`);
  const path = cheapestPath(m);
  await press(page, keysFor(m, path.slice(0, 3)));
  let g = await game(page);
  assert.deepEqual(g.ditch, path.slice(0, 3));
  // An iris next to the end, by its arrow (search the neighbours).
  const [ec, er] = path[2];
  const dirs = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const iris = Object.entries(dirs).find(([, [dc, dr]]) => m.grid[er + dr]?.[ec + dc] === R.IRIS);
  if (iris) {
    await page.keyboard.press(iris[0]);
    await page.waitForTimeout(80);
    g = await game(page);
    assert.equal(g.line, 'Kosatce ne!');
    assert.equal(g.ditch.length, 3);
  }
  // An arrow with a modifier does nothing (Alt+← and Cmd+← are the browser's Back).
  for (const mod of ['Control', 'Alt', 'Meta']) await page.keyboard.press(`${mod}+${keysFor(m, path.slice(0, 4)).at(-1)}`);
  await page.waitForTimeout(80);
  await settle(page);
  assert.equal((await game(page)).ditch.length, 3, 'a modified arrow dug');
  // Back onto the ditch: refused, flashed.
  const backKey = Object.entries(dirs).find(([, [dc, dr]]) => ec + dc === path[1][0] && er + dr === path[1][1])[0];
  await page.keyboard.press(backKey);
  await page.waitForTimeout(80);
  const flash = await page.evaluate(([c, r]) => { const g = window.__vn.minigames.activeGame; return g.t - (g.marks.get(r * g.state.cols + c)?.flash ?? -Infinity); }, path[1]);
  assert.ok(flash < 0.3, 'the ditch cell flashed');
  assert.equal((await game(page)).ditch.length, 3);
});
await check('hit-testing at 568×270: each cell centre picks it; a diggable cell\'s rim over plain grass digs it; corners, tiles and the víla do nothing', async (page) => {
  const { seed, m } = winning();
  await startRound(page, `&seed=${seed}`);
  const path = cheapestPath(m);
  // A first-column grass cell: its rim in the soggy edge digs it.
  const row = path[0][1];
  if (m.grid[row][0] === R.GRASS) {
    await tap(page, 0, row, -0.2, 0.5);
    await page.waitForTimeout(80);
    await settle(page);
    assert.deepEqual((await game(page)).ditch, [[0, row]], 'the rim in the soggy edge');
  }
  const before = (await game(page)).ditch.length;
  for (const [x, y] of [[5, 5], [1060, 595]]) {
    const p = await fieldPoint(page, x, y);
    await page.mouse.click(p.x, p.y);
  }
  const L = await page.evaluate(() => { const g = window.__vn.minigames.activeGame; return { tiles: g.L.tiles, vila: g.L.vila }; });
  for (const r of [...L.tiles, { x: L.vila.x, y: L.vila.y, w: L.vila.w, h: L.vila.h }]) {
    const p = await fieldPoint(page, r.x + r.w / 2, r.y + r.h / 2);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(450); // past the double-tap gap
  }
  const g = await game(page);
  assert.equal(g.ditch.length, before);
  assert.equal(await page.evaluate(() => [...window.__vn.minigames.activeGame.marks.values()].filter((m2) => window.__vn.minigames.activeGame.t - m2.flash < 2).length), 0, 'nothing flashed');
}, { viewport: { width: 568, height: 270 } });
await check('a double tap 150 ms apart digs one cell (at the centre and at a rim point); a tap 13+ screen px away within 150 ms digs', async (page) => {
  const { seed, m, path } = grassFirst();
  await startRound(page, `&seed=${seed}`);
  // At a centre: the second tap lands on the cell just dug.
  const p = await cellPoint(page, path[0][0], path[0][1]);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(150);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(100);
  let g = await game(page);
  assert.deepEqual(g.ditch, [path[0]], 'one cell');
  // The next cell, tapped ≥ 13 screen px away within 150 ms: digs.
  await page.waitForTimeout(300);
  const q = await cellPoint(page, path[1][0], path[1][1]);
  await page.mouse.click(q.x, q.y);
  await page.waitForTimeout(100);
  assert.ok(Math.hypot(q.x - p.x, q.y - p.y) >= 13);
  g = await game(page);
  assert.equal(g.ditch.length, 2);
  // At a rim point: the soggy edge between two grass cells of column 0 digs the first; the same point again would be in
  // the second's rim (a neighbour of the end now).
  const two = twoGrassStarts();
  await page.click('.mg-skip-btn');
  await page.click('.mg-skip-lose');
  await page.waitForTimeout(700);
  await open(page, `&seed=${two.seed}`);
  await page.click('#pt-play');
  await ready(page);
  const r = await cellPoint(page, 0, two.row, -0.2, 0.6);
  await page.mouse.click(r.x, r.y);
  await page.waitForTimeout(150);
  await page.mouse.click(r.x, r.y);
  await page.waitForTimeout(100);
  assert.deepEqual((await game(page)).ditch, [[0, two.row]], 'a rim point: one cell');
});
await check('the gap: a second tap 11 screen px from the dig\'s tap, across the edge into the next cell, dropped within 400 ms, at 568×270 and 1280×720; taken after it; → inside it digs', async (page) => {
  for (const size of [[568, 270], [1280, 720]]) {
    await page.setViewportSize({ width: size[0], height: size[1] });
    const { seed, m, path } = grassFirst();
    await startRound(page, `&seed=${seed}`);
    const [a, b] = path;
    // The first tap just inside the first cell at its edge with the next, the second 11 screen px on, inside the next.
    const du = (b[0] - a[0]) * 0.47;
    const dv = (b[1] - a[1]) * 0.47;
    const p = await cellPoint(page, a[0], a[1], 0.5 + du, 0.5 + dv);
    const c = await cellPoint(page, a[0], a[1]);
    const n = await cellPoint(page, b[0], b[1]);
    const k = 11 / Math.hypot(n.x - c.x, n.y - c.y);
    const q = { x: p.x + (n.x - c.x) * k, y: p.y + (n.y - c.y) * k };
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(80);
    assert.deepEqual((await game(page)).ditch, [a], `${size}: set-up, the first cell dug`);
    const inNext = await page.evaluate(([x, y]) => {
      const g = window.__vn.minigames.activeGame;
      return g.L.iso.cellAt((x - g.root.position.x) / g.root.scale.x, (y - g.root.position.y) / g.root.scale.x, g.L.cols, g.L.rows);
    }, [q.x, q.y]);
    assert.deepEqual(inNext, { col: b[0], row: b[1] }, `${size}: set-up, the second tap inside the next cell`);
    await page.mouse.click(q.x, q.y);
    await page.waitForTimeout(80);
    assert.equal((await game(page)).ditch.length, 1, `${size}: dropped`);
    await page.waitForTimeout(400);
    await page.mouse.click(q.x, q.y);
    await page.waitForTimeout(80);
    assert.equal((await game(page)).ditch.length, 2, `${size}: taken after the gap`);
    // A key dig right after a tap dig: → is no point, never under the gap.
    const third = path[2];
    if (third && m.grid[third[1]][third[0]] === R.GRASS) {
      await page.waitForTimeout(450);
      const t = await cellPoint(page, third[0], third[1]);
      await page.mouse.click(t.x, t.y);
      await page.waitForTimeout(150);
      const fourth = path[3];
      if (fourth && m.grid[fourth[1]][fourth[0]] === R.GRASS) {
        await page.keyboard.press(keysFor(m, path.slice(0, 4)).at(-1));
        await page.waitForTimeout(80);
        assert.equal((await game(page)).ditch.length, 4, `${size}: the key digs inside the gap`);
      }
    }
    await page.click('.mg-skip-btn');
    await page.click('.mg-skip-lose');
    await page.waitForTimeout(700);
  }
});
await check('a dragon\'s act: input dropped during the hold; the moves and the dots drop when the effect lands; one sprite per dragon', async (page) => {
  const { seed, cell, m } = find('an obstacle and a grass cell on column 0', {}, 'normal', (mm) => {
    const row = mm.grid.findIndex((r) => r[0] === R.OBSTACLE);
    const grass = mm.grid.findIndex((r) => r[0] === R.GRASS);
    return row >= 0 && grass >= 0 ? { cell: [0, row], grass } : null;
  });
  const grassRow = m.grid.findIndex((r) => r[0] === R.GRASS);
  await startRound(page, `&seed=${seed}`);
  await tap(page, cell[0], cell[1]);
  await page.waitForTimeout(50);
  let g = await game(page);
  assert.equal(g.hold, true, 'the hold');
  assert.equal(g.line, null, 'the start hint ends at the first dig at its tap, not at its landing');
  assert.equal(g.left, g.moves, 'the moves wait for the landing');
  assert.equal(await page.textContent('.mg-score'), `Tahy: ${g.moves} z ${g.moves}`);
  await tap(page, 0, grassRow); // another first dig: dropped during the hold
  await settle(page);
  g = await game(page);
  assert.deepEqual([g.ditch, g.left], [[cell], g.moves - 1]);
  assert.equal(await page.evaluate(() => { const a = window.__vn.minigames.activeGame; return a.state.uses[0] - a.state.ditch.filter(([r, c]) => a.state.grid[r][c] === 2).length; }), (await game(page)).uses[0] - 1);
  assert.equal(await page.textContent('.mg-score'), `Tahy: ${g.moves - 1} z ${g.moves}`);
  assert.equal(await page.evaluate(() => window.__vn.minigames.activeGame.dragonLayer.children.length), 1);
});
await check('the vector dragon (Běska\'s frames missing): it appears outside the field, launches above its cell at least 10 game px up, and the effect lands on the cell', async (page) => {
  await page.route('**/minigames/vily-ditch/beska_*.png', (route) => route.fulfill({ status: 404, body: '' }));
  const { seed, cell } = obstacleFirst(1);
  await startRound(page, `&seed=${seed}`);
  await page.evaluate(() => {
    const g = window.__vn.minigames.activeGame;
    window.__first = null;
    window.__launch = null;
    const start = g.startAct.bind(g);
    g.startAct = (...args) => { start(...args); window.__s0 = g.acts[args[0]].s; };
    const real = g.launch.bind(g);
    g.launch = (act) => { window.__launch = { s: act.s, P: act.P, c: act.c, h: act.h }; real(act); };
    const draw = g.drawDragons.bind(g);
    g.drawDragons = () => {
      draw();
      const v = g.dragonViews[1];
      if (v && !window.__first) { const b = v.getBounds(); window.__first = { s: g.acts[1].s, b: [b.minX, b.minY, b.maxX, b.maxY], root: [g.root.position.x, g.root.position.y, g.root.scale.x] }; }
    };
  });
  await tap(page, cell[0], cell[1]);
  await page.waitForFunction(() => window.__launch);
  await settle(page);
  const { first, launch, s0 } = await page.evaluate(() => ({ first: window.__first, launch: window.__launch, s0: window.__s0 }));
  assert.equal(first.s, s0, 'its first frame drawn where it appears (not moved on by a tick)');
  const [rx, ry, s] = first.root;
  const field = { x0: rx, y0: ry, x1: rx + R.FIELD_WIDTH * s, y1: ry + R.FIELD_HEIGHT * s };
  assert.ok(first.b[3] <= field.y0 + 1 || first.b[0] >= field.x1 - 1, `first frame ${first.b} not outside the field ${JSON.stringify(field)}`);
  assert.ok(launch.h >= 10 && Math.abs(launch.P.x - launch.c.x) < 1e-9 && Math.abs(launch.s) <= 1200 / 30 + 1, JSON.stringify(launch));
}, { allowErrors: /404|Failed to load resource/ });
await check('undo: an obstacle\'s cell back, its dot back; Zasypat taps 100 ms apart undo one cell, 400 ms apart two; greyed with an empty ditch', async (page) => {
  // Lehká (+10): three undos never leave the round hopeless. A cheapest ditch with an obstacle among its first 3 cells.
  const { seed, m, path } = find('an early obstacle', {}, 'easy', (mm) => {
    const pp = cheapestPath(mm);
    return pp && pp.slice(0, 3).some(([c, r]) => mm.grid[r][c] >= 2) ? { path: pp } : null;
  });
  await startRound(page, `&seed=${seed}&level=easy`);
  assert.ok((await page.evaluate(() => window.__vn.minigames.activeGame.undoView.alpha)) < 1, 'greyed with an empty ditch');
  const cell = path.slice(0, 3).find(([c, r]) => m.grid[r][c] >= 2);
  const dragon = m.grid[cell[1]][cell[0]] - 2;
  await press(page, keysFor(m, path.slice(0, 3)));
  const dots = () => page.evaluate((d) => { const g = window.__vn.minigames.activeGame; return g.state.uses[d] - g.state.ditch.filter(([r, c]) => g.state.grid[r][c] === d + 2).length; }, dragon);
  assert.equal(await dots(), m.uses[dragon] - 1);
  assert.equal((await game(page)).ditch.length, 3);
  const z = await page.evaluate(() => { const g = window.__vn.minigames.activeGame; const u = g.L.undo; return { x: g.root.position.x + (u.x + u.w / 2) * g.root.scale.x, y: g.root.position.y + (u.y + u.h / 2) * g.root.scale.x }; });
  await page.mouse.click(z.x, z.y);
  await page.waitForTimeout(100);
  await page.mouse.click(z.x, z.y);
  await page.waitForTimeout(80);
  assert.equal((await game(page)).ditch.length, 2, '100 ms apart: one');
  await page.waitForTimeout(400);
  await page.mouse.click(z.x, z.y);
  await page.waitForTimeout(400);
  await page.mouse.click(z.x, z.y);
  await page.waitForTimeout(80);
  const g = await game(page);
  assert.equal(g.ditch.length, 0, 'the obstacle\'s cell undone too');
  assert.equal(g.left, g.moves - 6);
  assert.equal(await page.evaluate(([c, r]) => window.__vn.minigames.activeGame.objectViews.get(r * 9 + c).visible, cell), true, 'the obstacle back');
  assert.equal(await dots(), m.uses[dragon], 'its dot back');
});
await check('a right and a middle click on a diggable cell change nothing', async (page) => {
  const { seed, m } = grassFirst();
  await startRound(page, `&seed=${seed}`);
  const [c, r] = cheapestPath(m)[0];
  const p = await cellPoint(page, c, r);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await page.mouse.click(p.x, p.y, { button: 'middle' });
  await page.keyboard.down('Control'); // macOS's Ctrl-click is its context menu
  await page.mouse.click(p.x, p.y);
  await page.keyboard.up('Control');
  await page.waitForTimeout(150);
  assert.equal((await game(page)).ditch.length, 0);
});
await check('a win: the water, the irises bloom, the bloom held 1.2 s, one result line "Tahy navíc"', async (page) => {
  const { seed, m, keys } = winning();
  await startRound(page, `&seed=${seed}`);
  await press(page, keys);
  assert.equal((await game(page)).reason, 'won');
  const end = await page.evaluate(() => { const e = window.__vn.minigames.activeGame.end; return { start: e.water.start, bloomAt: e.bloomAt, resultAt: e.resultAt }; });
  assert.ok(Math.abs(end.bloomAt - end.start - 0.1 * (m.cheapest + 1)) < 1e-9, 'the water: 0.1 s a cell and down the bank');
  assert.ok(Math.abs(end.resultAt - end.bloomAt - 1.2) < 1e-9, 'the bloom held 1.2 s');
  await result(page);
  assert.equal(await page.textContent('.mg-result-title'), 'Vítězství!');
  assert.equal(await page.textContent('.mg-result-hits'), `Tahy navíc: ${m.moves - m.cheapest}`);
  assert.equal(await page.textContent('.mg-result-score'), '');
  const kinds = await page.evaluate(() => [...window.__vn.minigames.activeGame.objectViews.values()].map((v) => v.kind));
  assert.ok(!kinds.includes('iris'), 'every iris bloomed');
  assert.equal(kinds.includes('bloom'), m.grid.flat().includes(R.IRIS));
  const t1 = await page.evaluate(() => window.__vn.minigames.activeGame.t);
  assert.ok(t1 >= end.resultAt, `the result at ${t1}, before ${end.resultAt}`);
  await page.waitForTimeout(600);
  await page.click('.mg-result-continue');
  await page.waitForSelector('#pt-panel:not([hidden])');
  assert.equal(await page.isVisible('#pt-new'), false, 'no Jiná louka after a win');
  assert.equal(await page.textContent('#pt-meadow'), `Louka č. ${seed}`);
  assert.equal((await linkParams(page)).seed, String(seed), 'the link keeps the won meadow until Hrát');
  await page.waitForTimeout(600);
  await page.click('#pt-play');
  await ready(page);
  const g = await game(page);
  assert.notEqual(g.seed, seed, 'a new meadow after a win');
  assert.equal(new URL(page.url()).searchParams.get('seed'), String(g.seed));
});
await check('a loss by the moves: "Tahy došly", the result 2 s later "Voda zůstala na louce"; Jiná louka offered, then plays a new meadow', async (page) => {
  const { seed, keys } = outOfMovesRun();
  await startRound(page, `&seed=${seed}`);
  await press(page, keys);
  const g = await game(page);
  assert.deepEqual([g.reason, g.line, g.left], ['outOfMoves', 'Tahy došly', 0]);
  await result(page);
  assert.equal(await page.textContent('.mg-result-title'), 'Voda zůstala na louce');
  assert.equal(await page.textContent('.mg-result-hits'), '');
  await page.waitForTimeout(600);
  await page.click('.mg-result-continue');
  await page.waitForSelector('#pt-panel:not([hidden])');
  assert.equal(await page.isVisible('#pt-new'), true);
  await page.waitForTimeout(600);
  await page.click('#pt-new');
  await ready(page);
  assert.notEqual((await game(page)).seed, seed);
});
await check('hopeless at 568×270: "Na to už tahy nestačí" inside the field and under the bar; input dropped during the 2 s', async (page) => {
  const { seed, keys } = hopelessRun('hard');
  await startRound(page, `&seed=${seed}&level=hard`);
  await press(page, keys);
  const g = await game(page);
  assert.deepEqual([g.reason, g.line], ['hopeless', 'Na to už tahy nestačí']);
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(400);
  assert.equal((await game(page)).ditch.length, g.ditch.length, 'no undo after the end');
  const box = await page.evaluate(() => {
    const a = window.__vn.minigames.activeGame;
    const b = a.bubble.getBounds();
    const v = a.vila.getBounds();
    return { bubble: [b.minX, b.minY, b.maxX, b.maxY], vila: [v.minX, v.minY, v.maxX, v.maxY], bar: a.hud.coveredTop(), field: [a.root.position.x, a.root.position.x + 1066.6 * a.root.scale.x] };
  });
  assert.ok(box.bubble[1] >= box.bar && box.vila[1] >= box.bar, JSON.stringify(box));
  assert.ok(box.bubble[0] >= box.field[0] && box.vila[2] <= box.field[1] + 1, JSON.stringify(box));
  await result(page);
}, { viewport: { width: 568, height: 270 } });
await check('the layout at 568×270: Zasypat ≥ 44 screen px; the far corner grass, the cells beside it with their art under the bar; the diamond where layout puts it', async (page) => {
  await startRound(page, '&seed=3');
  const r = await page.evaluate(() => {
    const g = window.__vn.minigames.activeGame;
    const s = g.root.scale.x;
    // The far corner is always grass (D49); the cells beside it may hold an iris (0.5 W above the centre).
    const c = g.L.iso.toScreen(1.5, 0.5);
    return { corner: g.state.grid[0][0], undo: [g.L.undo.w * s, g.L.undo.h * s], cellTop: g.root.position.y + (c.y - g.L.W / 2) * s, bar: g.hud.coveredTop(),
      top: g.root.position.y + g.L.iso.toScreen(0, 0).y * s, scale: s, y0: g.root.position.y };
  });
  assert.ok(r.undo[0] >= 44 && r.undo[1] >= 44, JSON.stringify(r.undo));
  const label = await page.evaluate(() => { const g = window.__vn.minigames.activeGame; return [g.undoLabel.width, g.L.undo.w]; });
  assert.ok(label[0] <= label[1] - 6 + 1e-6, `the Zasypat label ${label[0]} wider than its button's inside`);
  assert.equal(r.corner, R.GRASS);
  assert.ok(r.cellTop >= r.bar, `cell (1, 0) top ${r.cellTop} over the bar ${r.bar}`);
  assert.ok(Math.abs(r.top - (r.y0 + 140 * r.scale)) < 1e-6, 'the top vertex at 140 with the sixth row');
  assert.ok(r.top >= r.bar, 'the far corner\'s diamond under the bar');
}, { viewport: { width: 568, height: 270 } });
await check('the remembered meadow: two seedless runs with a skip to Prohrát between → the same grid; after a win and with newMeadow: another', async (page) => {
  await open(page, '&seed=5');
  await runGame(page, {});
  const first = await game(page);
  await page.click('.mg-skip-btn');
  await page.click('.mg-skip-lose');
  await page.evaluate(() => window.__outcome);
  await runGame(page, {});
  assert.equal((await game(page)).seed, first.seed, 'the same meadow after a skip');
  await page.click('.mg-skip-btn');
  await page.click('.mg-skip-lose');
  await page.evaluate(() => window.__outcome);
  await runGame(page, { newMeadow: true });
  const other = await game(page);
  assert.notEqual(other.seed, first.seed, 'newMeadow: another');
  // Win it (the cheapest ditch through the rules in node), then a seedless run: another again.
  const m = meadowFor({}, other.seed);
  await press(page, keysFor(m, cheapestPath(m)));
  await result(page);
  await page.waitForTimeout(600);
  await page.click('.mg-result-continue');
  await page.evaluate(() => window.__outcome);
  await runGame(page, {});
  assert.notEqual((await game(page)).seed, other.seed, 'after a win: another');
});
await check('a reload after a loss retries the same meadow without the page\'s seed (sessionStorage); a reload during a newMeadow round keeps it', async (page) => {
  await open(page);
  await runGame(page, {});
  const first = (await game(page)).seed;
  await page.click('.mg-skip-btn');
  await page.click('.mg-skip-lose');
  await page.evaluate(() => window.__outcome);
  await page.reload();
  await page.waitForFunction(() => window.__vn && document.querySelector('#pt-link')?.value);
  await runGame(page, {});
  assert.equal((await game(page)).seed, first);
  await page.click('.mg-skip-btn');
  await page.click('.mg-skip-lose');
  await page.evaluate(() => window.__outcome);
  await runGame(page, { newMeadow: true });
  const fresh = (await game(page)).seed;
  await page.reload();
  await page.waitForFunction(() => window.__vn && document.querySelector('#pt-link')?.value);
  await runGame(page, { newMeadow: true });
  assert.equal((await game(page)).seed, fresh, 'the Jiná louka round reloaded keeps its meadow');
});
await check('a sessionStorage getter that throws: the round plays and a seedless retry keeps its meadow (the module copy)', async (page) => {
  await open(page);
  await runGame(page, {});
  // With storage blocked the "Jak hrát" card still shows once in the page (the module copy, D49).
  assert.equal(await page.isVisible('.mg-help'), true);
  await page.keyboard.press('Escape');
  const first = (await game(page)).seed;
  await page.click('.mg-skip-btn');
  await page.click('.mg-skip-lose');
  await page.evaluate(() => window.__outcome);
  await runGame(page, {});
  assert.equal(await page.isVisible('.mg-help'), false, 'not again in this page');
  assert.equal((await game(page)).seed, first);
}, { init: () => Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }) });
await check('a reload on the win\'s result replays the minigame on the same meadow (won written only by destroy)', async (page) => {
  await open(page);
  await runGame(page, {});
  const seed = (await game(page)).seed;
  const m = meadowFor({}, seed);
  await press(page, keysFor(m, cheapestPath(m)));
  await result(page);
  await page.reload();
  await page.waitForFunction(() => window.__vn && document.querySelector('#pt-link')?.value);
  await runGame(page, {});
  assert.equal((await game(page)).seed, seed);
});
await check('a skip before the generation (in the same task as Hrát): nothing generated or remembered, no meadow line; a later round names its seed', async (page) => {
  await open(page, '&seed=8');
  assert.equal(await page.title(), 'Zkušební strouha pro víly');
  // Hrát, then the skip menu's Prohrát in the same task: the manager settles before the game's 0 ms timer has passed.
  await page.evaluate(() => {
    document.querySelector('#pt-play').click();
    document.querySelector('.mg-skip-btn').click();
    document.querySelector('.mg-skip-lose').click();
  });
  await page.waitForSelector('#pt-panel:not([hidden])');
  await page.waitForTimeout(100);
  assert.equal(await page.isVisible('#pt-meadow'), false, 'no meadow line');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('vn:ditchDig:lastMeadow')), null, 'nothing remembered');
  await page.waitForTimeout(600);
  await page.click('#pt-play');
  await ready(page);
  await page.click('.mg-skip-btn');
  await page.click('.mg-skip-lose');
  await page.waitForSelector('#pt-panel:not([hidden])');
  assert.equal(await page.textContent('#pt-meadow'), 'Louka č. 8');
});
await check('the skip menu: taps and keys ignored while open, the act paused; a double tap on Zpět over a cell digs nothing (the guard re-armed)', async (page) => {
  const { seed, cell } = obstacleFirst(2);
  await startRound(page, `&seed=${seed}`);
  await tap(page, cell[0], cell[1]);
  await page.waitForTimeout(30);
  await page.click('.mg-skip-btn');
  const t0 = (await game(page)).t;
  await page.waitForTimeout(500);
  assert.equal((await game(page)).t, t0, 'the round\'s clock paused');
  assert.equal((await game(page)).hold, true, 'the act paused');
  await page.click('.mg-skip-cancel');
  await settle(page);
  await page.waitForTimeout(700);
  const before = (await game(page)).ditch.length;
  await page.click('.mg-skip-btn');
  const zpet = await page.locator('.mg-skip-cancel').boundingBox();
  await page.mouse.click(zpet.x + zpet.width / 2, zpet.y + zpet.height / 2);
  await page.waitForTimeout(120);
  const at = zpet.x + zpet.width / 2;
  const over = await page.evaluate(([x, y]) => { // set-up: the second tap lands on the meadow, where it would answer
    const g = window.__vn.minigames.activeGame;
    return g.L.iso.cellAt((x - g.root.position.x) / g.root.scale.x, (y - g.root.position.y) / g.root.scale.x, g.L.cols, g.L.rows);
  }, [at, zpet.y + zpet.height / 2]);
  assert.ok(over, 'set-up: Zpět over the diamond');
  await page.mouse.click(at, zpet.y + zpet.height / 2); // lands on the canvas
  await page.waitForTimeout(150);
  assert.equal((await game(page)).ditch.length, before);
  const answered = await page.evaluate(() => { const g = window.__vn.minigames.activeGame; return [...g.marks.values()].some((m) => g.t - m.flash < 1) || g.t - g.wobbleAt < 1; });
  assert.equal(answered, false, 'the second tap answered (a flash or the víla)');
});
await check('the skip menu opened and closed inside one tick (the ticker stopped): a tap right after it digs nothing (the guard re-armed)', async (page) => {
  const { seed, path } = grassFirst();
  await startRound(page, `&seed=${seed}`);
  await page.evaluate(() => {
    const g = window.__vn.minigames.activeGame;
    g.app.ticker.stop(); // no tick sees the menu open
    document.querySelector('.mg-skip-btn').click();
    document.querySelector('.mg-skip-cancel').click();
    g.app.ticker.start();
  });
  await page.waitForTimeout(100);
  await tap(page, path[0][0], path[0][1]); // a diggable grass cell: dug at once if the guard were open
  await page.waitForTimeout(150);
  assert.equal((await game(page)).ditch.length, 0, 'the tap dug: the guard was not re-armed');
});
await check('the portrait pause on a touch device: no time passes, a tap does nothing; back in landscape the guard re-arms', async (page) => {
  const { seed, m } = grassFirst();
  await startRound(page, `&seed=${seed}`);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(200);
  const t0 = (await game(page)).t;
  await page.waitForTimeout(400);
  assert.equal((await game(page)).t, t0);
  await page.setViewportSize({ width: 640, height: 360 });
  await page.waitForTimeout(100);
  const [c, r] = cheapestPath(m)[0];
  let p = await cellPoint(page, c, r);
  await page.touchscreen.tap(p.x, p.y);
  await page.waitForTimeout(100);
  assert.equal((await game(page)).ditch.length, 0, 'a tap at once dropped');
  await page.waitForTimeout(650);
  p = await cellPoint(page, c, r);
  await page.touchscreen.tap(p.x, p.y);
  await page.waitForTimeout(100);
  await settle(page);
  assert.equal((await game(page)).ditch.length, 1, 'a touch tap 600 ms later digs');
}, { viewport: { width: 640, height: 360 }, hasTouch: true });
await check('D24: a throw in a tick ends the round as lost and the meadow is never replayed; a throw in the dig path too', async (page) => {
  await open(page);
  await runGame(page, {});
  const seed = (await game(page)).seed;
  await page.evaluate(() => { window.__vn.minigames.activeGame.drawDragons = () => { throw new Error('test'); }; });
  await result(page);
  assert.equal(await page.textContent('.mg-result-title'), 'Voda zůstala na louce');
  await page.waitForTimeout(600);
  await page.click('.mg-result-continue');
  assert.equal(await page.evaluate(() => window.__outcome), 'failure');
  await runGame(page, {});
  assert.notEqual((await game(page)).seed, seed, 'a meadow that threw is never replayed');
  const m = meadowFor({}, (await game(page)).seed);
  await page.evaluate(() => { const g = window.__vn.minigames.activeGame; g.land = () => { throw new Error('test'); }; });
  await press(page, keysFor(m, cheapestPath(m).slice(0, 1)).slice(0, -1));
  await page.keyboard.press('ArrowRight');
  await result(page);
});
await check('every sprite missing (placeholders: the objects with their letters, the tiles\' R/B/P, the vector dragons, the coloured víla): the round plays to its result; gridLines false draws no outlines', async (page) => {
  await page.route('**/minigames/vily-ditch/*.png', (route) => route.fulfill({ status: 404, body: '' }));
  await page.route('**/minigames/dragon-attack/*.png', (route) => route.fulfill({ status: 404, body: '' }));
  await open(page);
  const { seed, m, keys } = winning();
  await runGame(page, { seed, gridLines: false });
  const look = await page.evaluate(() => {
    const g = window.__vn.minigames.activeGame;
    return {
      grid: g.gridGraphics.context.instructions.length,
      objects: [...g.objectViews.values()].every((v) => !v.texture && v.children.some((c) => c.text)),
      tiles: g.tileViews.map((t) => t.obstacle.children.find((c) => c.text)?.text),
      vila: !g.art.vila.neutral && g.vila.constructor === g.gridGraphics.constructor, // the drawn figure, a Graphics like the grid
      art: g.art.frames.every((f) => !f?.fly0),
    };
  });
  assert.deepEqual(look, { grid: 0, objects: true, tiles: ['R', 'B', 'P'], vila: true, art: true });
  await press(page, keys);
  await result(page);
  assert.equal(await page.textContent('.mg-result-hits'), `Tahy navíc: ${m.moves - m.cheapest}`);
}, { allowErrors: /404|Failed to load resource/ });
await check('the fallback notice: the pinned config (Lehká, window [4, 4], 8×5, seed 1)', async (page) => {
  await open(page, '&level=easy&trapLo=4&trapHi=4&cols=8&seed=1');
  await page.click('#pt-play');
  await ready(page);
  await page.click('.mg-skip-btn');
  await page.click('.mg-skip-lose');
  await page.waitForSelector('#pt-panel:not([hidden])');
  assert.equal(await page.textContent('#pt-meadow'), 'Louka č. 1 (náhradní louka: s těmito hodnotami se žádná nenašla)');
  assert.equal(await page.isVisible('#pt-new'), true);
});

await check('the bubble\'s text: its resolution the field\'s screen scale, again after a resize', async (page) => {
  await startRound(page, '&seed=3');
  const res = () => page.evaluate(() => { const g = window.__vn.minigames.activeGame; return [g.bubbleText.resolution, g.root.scale.x, g.bubbleText.style.fontSize]; });
  let [r, s, f] = await res();
  assert.ok(Math.abs(r - s) < 1e-9 && f === Math.max(24, 13 / s), JSON.stringify([r, s, f]));
  await page.setViewportSize({ width: 640, height: 360 });
  await page.waitForTimeout(300);
  await page.keyboard.press('ArrowRight'); // keep the bubble alive: an arrow shows the marker; the hint lasts 3 s
  [r, s, f] = await res();
  assert.ok(Math.abs(r - s) < 1e-9 && s < 1 && f === Math.max(24, 13 / s), JSON.stringify([r, s, f]));
});
await check('at 130 % text size (568×270) the top-vertex cells stay tappable: (1, 0) and (0, 1) at their centres, the far corner on its lower part (D49)', async (page) => {
  await open(page, '&seed=3');
  await page.addStyleTag({ content: 'html { font-size: 130% !important; }' });
  await page.click('#pt-play');
  await ready(page);
  for (const [c, r, du, dv] of [[0, 0, 0.9, 0.9], [1, 0, 0.5, 0.5], [0, 1, 0.5, 0.5]]) {
    const p = await cellPoint(page, c, r, du, dv);
    const hit = await page.evaluate(([x, y]) => ({ canvas: document.elementFromPoint(x, y)?.tagName, bar: window.__vn.minigames.activeGame.hud.coveredTop() }), [p.x, p.y]);
    assert.ok(hit.canvas === 'CANVAS' && p.y > hit.bar, `${c},${r}: ${JSON.stringify(hit)} at ${p.y}`);
  }
}, { viewport: { width: 568, height: 270 } });
await check('dragonSpeed 1800: the launch still above its cell (within a tick\'s travel); the shadow only over the diamond and its strips', async (page) => {
  const { seed, cell } = obstacleFirst(1);
  await open(page);
  await runGame(page, { seed, dragonSpeed: 1800 });
  await page.evaluate(() => {
    const g = window.__vn.minigames.activeGame;
    window.__launch = null;
    window.__shadowAtFirst = null;
    const real = g.launch.bind(g);
    g.launch = (act) => { window.__launch = { s: act.s, h: act.h, P: act.P, c: act.c }; real(act); };
    const draw = g.drawDragons.bind(g);
    g.drawDragons = () => {
      draw();
      if (g.dragonViews[1] && window.__shadowAtFirst === null) window.__shadowAtFirst = g.shadows[1].context.instructions.length;
      if (g.acts[1] && g.shadows[1].context.instructions.length) window.__shadowSeen = true;
    };
  });
  await tap(page, cell[0], cell[1]);
  await page.waitForFunction(() => window.__launch);
  await settle(page);
  const r = await page.evaluate(() => ({ launch: window.__launch, first: window.__shadowAtFirst, seen: window.__shadowSeen }));
  assert.ok(Math.abs(r.launch.s) <= 1800 / 30 + 1 && r.launch.h >= 10 && Math.abs(r.launch.P.x - r.launch.c.x) < 1e-9, JSON.stringify(r.launch));
  assert.equal(r.first, 0, 'no shadow where the dragon appears (over the sky)');
  assert.equal(r.seen, true, 'a shadow over the meadow');
});
await check('a tap queued on the tick the effect lands is dropped with the hold (the queue drained before the act advances)', async (page) => {
  // An obstacle on column 0 with grass beside it: the queued tap on that grass would be dug once the effect has landed.
  const { seed, cell } = find('an obstacle on column 0 with grass beside it', {}, 'normal', (mm) => {
    const row = mm.grid.findIndex((r) => r[0] === R.OBSTACLE && r[1] === R.GRASS);
    return row >= 0 ? { cell: [0, row] } : null;
  });
  await startRound(page, `&seed=${seed}`);
  await tap(page, cell[0], cell[1]);
  await page.waitForFunction(() => window.__vn.minigames.activeGame.hold !== null);
  const p = await page.evaluate(() => { const g = window.__vn.minigames.activeGame; g.app.ticker.stop(); return true; });
  assert.ok(p);
  // Step by hand until the next tick lands the effect, queue a tap on another first cell just before it.
  const landed = await page.evaluate((row) => {
    const g = window.__vn.minigames.activeGame;
    const pt = g.L.iso.toScreen(1.5, row + 0.5);
    for (let i = 0; i < 400; i += 1) {
      const act = g.hold;
      if (!act) return 'landed early';
      const lands = act.shot ? g.t + 1 / 60 >= act.shot.at + 0.1 : act.s + 1200 / 60 >= 0;
      if (lands) g.queue.push({ x: pt.x, y: pt.y, ts: performance.now() });
      g.tick({ deltaMS: 1000 / 60 });
      if (lands && !g.hold) return 'ok';
    }
    return 'never landed';
  }, cell[1]);
  assert.equal(landed, 'ok');
  await page.evaluate(() => window.__vn.minigames.activeGame.app.ticker.start());
  await page.waitForTimeout(100);
  assert.deepEqual((await game(page)).ditch, [cell]);
});
await check('the water run capped at 3 s on a long ditch (waterSeconds 0.3)', async (page) => {
  const { seed, m, keys } = winning();
  await open(page);
  await runGame(page, { seed, waterSeconds: 0.3 });
  await press(page, keys);
  const end = await page.evaluate(() => { const e = window.__vn.minigames.activeGame.end; return { start: e.water.start, bloomAt: e.bloomAt, per: e.water.per }; });
  assert.ok(Math.abs(end.bloomAt - end.start - 3) < 1e-9 && end.per < 0.3, JSON.stringify(end));
  assert.ok(m.cheapest + 1 > 10);
});
await check('Zasypat: greyed during the hold and lit again from the landing (the dragon still flying off); greyed at 1 move left; Backspace on a greyed one pulses it; a held Backspace undoes one cell', async (page) => {
  const { seed, m, path } = find('an obstacle early (Lehká)', {}, 'easy', (mm) => {
    const pp = cheapestPath(mm);
    return pp && mm.grid[pp[0][1]][pp[0][0]] === R.GRASS && mm.grid[pp[1][1]][pp[1][0]] >= R.OBSTACLE ? { path: pp } : null;
  });
  await startRound(page, `&seed=${seed}&level=easy`);
  const alpha = () => page.evaluate(() => window.__vn.minigames.activeGame.undoView.alpha);
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(80);
  assert.ok(await page.evaluate(() => { const g = window.__vn.minigames.activeGame; return g.t - g.pulses.undo < 0.2; }), 'Backspace on the greyed button pulses it');
  await press(page, keysFor(m, path.slice(0, 1)));
  await page.keyboard.press(keysFor(m, path.slice(0, 2)).at(-1)); // the obstacle: the dragon's act
  await page.waitForFunction(() => window.__vn.minigames.activeGame.hold !== null);
  assert.ok(await alpha() < 1, 'greyed during the hold');
  await page.waitForFunction(() => window.__vn.minigames.activeGame.hold === null);
  await page.waitForTimeout(40);
  assert.ok(await page.evaluate(() => window.__vn.minigames.activeGame.acts.some(Boolean)), 'set-up: the dragon still flies off');
  assert.equal(await alpha(), 1, 'lit from the landing');
  await settle(page);
  await page.waitForTimeout(400);
  await page.keyboard.down('Backspace');
  await page.waitForTimeout(700);
  await page.keyboard.up('Backspace');
  await page.waitForTimeout(80);
  assert.equal((await game(page)).ditch.length, 1, 'a held Backspace undoes one cell');
  await page.evaluate(() => { window.__vn.minigames.activeGame.state.left = 1; });
  await page.waitForTimeout(80);
  assert.ok(await alpha() < 1, 'greyed at 1 move left');
});
await check('the keys\' marker moves to the undone row after undoing to an empty ditch; the soggy edge\'s stretch comes with the first dig and goes with its undo', async (page) => {
  const { seed, m, path } = grassFirst();
  await startRound(page, `&seed=${seed}`);
  // The marker shown (on the seed's row), then a tap digs another row's cell: undoing it moves the marker there.
  const other = [...Array(m.rows).keys()].find((r) => r !== m.markerRow && m.grid[r][0] === R.GRASS);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(60);
  assert.equal((await game(page)).marker.row, m.markerRow);
  await tap(page, 0, other);
  await page.waitForTimeout(80);
  assert.deepEqual((await game(page)).ditch, [[0, other]]);
  const ditchDrawn = () => page.evaluate(() => window.__vn.minigames.activeGame.banks.context.instructions.length > 0);
  assert.equal(await ditchDrawn(), true, 'the first dig draws the stretch from the soggy edge');
  await press(page, ['Backspace']);
  await page.waitForTimeout(60);
  const g = await game(page);
  assert.deepEqual([g.ditch.length, g.marker.row], [0, other]);
  assert.equal(await ditchDrawn(), false, 'gone with the undo');
});
await check('the tiles: each obstacle picture the kind its dragon clears; a spent dragon greyed and its tile pulsing on a refused tap', async (page) => {
  // Těžká (1 use): a cheapest-ditch prefix ending next to a second obstacle of a dragon already used.
  const found = find('a spent dragon\'s obstacle next to the end', {}, 'hard', (mm) => {
    const pp = cheapestPath(mm);
    if (!pp) return null;
    const s = R.createState(mm);
    for (let k = 0; k < pp.length - 1; k += 1) {
      if (R.dig(s, pp[k][0], pp[k][1]).end) return null;
      const [ec, er] = pp[k];
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const v = mm.grid[er + dr]?.[ec + dc];
        if (v >= R.OBSTACLE && R.classify(s, ec + dc, er + dr).spent !== undefined) return { prefix: pp.slice(0, k + 1), spent: [ec + dc, er + dr], dragon: v - R.OBSTACLE };
      }
    }
    return null;
  });
  await startRound(page, `&seed=${found.seed}&level=hard`);
  const pictures = await page.evaluate(() => {
    const g = window.__vn.minigames.activeGame;
    return g.tileViews.map((t, d) => ['brushwood', 'boulder', 'stump'].find((kind) => t.obstacle.texture && t.obstacle.texture === g.art.objects[kind][1]));
  });
  assert.deepEqual(pictures, ['brushwood', 'boulder', 'stump'], 'each tile shows variant 2 of its obstacle');
  await press(page, keysFor(found.m, found.prefix));
  const tile = await page.evaluate((d) => window.__vn.minigames.activeGame.tileViews[d].dragon.alpha, found.dragon);
  assert.ok(tile < 1, 'the spent dragon greyed');
  await tap(page, found.spent[0], found.spent[1]);
  await page.waitForTimeout(80);
  const pulsed = await page.evaluate((d) => { const g = window.__vn.minigames.activeGame; return g.t - g.pulses.tiles[d] < 0.3; }, found.dragon);
  assert.equal(pulsed, true);
  assert.equal((await game(page)).ditch.length, found.prefix.length);
});
await check('the draw order: objects sorted by depth (a cell\'s marks just above its object), effects above dragons, objects and the víla', async (page) => {
  await startRound(page, '&seed=3');
  const r = await page.evaluate(() => {
    const g = window.__vn.minigames.activeGame;
    const ok = [...g.objectViews.entries()].every(([k, v]) => v.zIndex === ((k % g.L.cols) + Math.floor(k / g.L.cols)) * 64 + (k % g.L.cols));
    const marks = [...g.markViews.entries()].every(([k, v]) => v.zIndex === ((k % g.L.cols) + Math.floor(k / g.L.cols)) * 64 + (k % g.L.cols) + 0.5);
    const i = (c) => g.root.getChildIndex(c);
    return { ok, marks, sortable: g.objects.sortableChildren, order: [i(g.ground), i(g.objects), i(g.vila), i(g.dragonLayer), i(g.effectLayer), i(g.bubble), i(g.controls)] };
  });
  assert.ok(r.ok && r.marks && r.sortable, JSON.stringify(r));
  assert.deepEqual([...r.order].sort((a, b) => a - b), r.order, 'ground < objects < víla < dragons < effects < bubble < controls');
});
await check('hit-testing at 1280×720: a cell centre digs, a rim in the soggy edge digs, corners do nothing', async (page) => {
  const { seed, path } = grassFirst();
  await startRound(page, `&seed=${seed}`);
  await tap(page, 0, path[0][1], -0.2, 0.5);
  await page.waitForTimeout(80);
  assert.deepEqual((await game(page)).ditch, [path[0]], 'the rim in the soggy edge');
  await page.waitForTimeout(450);
  await tap(page, path[1][0], path[1][1]);
  await page.waitForTimeout(80);
  assert.equal((await game(page)).ditch.length, 2, 'a centre');
  for (const [x, y] of [[5, 5], [1060, 595]]) {
    const p = await fieldPoint(page, x, y);
    await page.mouse.click(p.x, p.y);
  }
  await page.waitForTimeout(80);
  assert.equal((await game(page)).ditch.length, 2);
});

await check('the víla art: her pictures fill her box (its height, width and feet), swapped to happy at the win in the same box', async (page) => {
  const { seed, keys } = winning();
  await startRound(page, `&seed=${seed}`);
  const box = () => page.evaluate(() => {
    const g = window.__vn.minigames.activeGame, b = g.vila.getBounds(), s = g.root.scale.x, o = g.root.position, v = g.L.vila;
    return { uid: g.vila.texture?.uid, got: [b.minX, b.minY, b.maxX, b.maxY], want: [o.x + v.x * s, o.y + v.y * s, o.x + (v.x + v.w) * s, o.y + v.feet * s] };
  });
  const near = (r) => r.got.every((v, i) => Math.abs(v - r.want[i]) < 1);
  const before = await box();
  assert.ok(before.uid !== undefined && near(before), JSON.stringify(before));
  await press(page, keys);
  await page.waitForFunction(() => window.__vn.minigames.activeGame?.end?.bloomed);
  const after = await box();
  assert.ok(after.uid !== before.uid && near(after), `the happy picture in the same box: ${JSON.stringify(after)}`);
});
// The art dragons (step B): at the first act-4 frame, act 4's launch point mapped through the sprite's own transform is
// on the path point L and above its cell (within a tick's travel and 2.2 game px); on every frame the sprite's anchor (its
// body point) sits at L − d4 with the frame's own pinned anchor (a swap without its anchor would jump); the frames seen.
for (const d of [0, 1, 2]) {
  await check(`the art dragon ${['Bezzubka', 'Běska', 'Buřinoha'][d]}: its launch point on the path above its cell at act 4; every frame on its pinned anchor; its shot's drawn length`, async (page) => {
    const { seed, cell } = obstacleFirst(d);
    await startRound(page, `&seed=${seed}`);
    await page.evaluate((dd) => {
      const g = window.__vn.minigames.activeGame;
      window.__art = { frames: new Set(), bad: [], launch: null, shot: null, lastT: null, dtMax: 0 };
      const draw = g.drawDragons.bind(g);
      g.drawDragons = () => {
        draw();
        const act = g.acts[dd], view = g.dragonViews[dd];
        if (!act || !view) return;
        // The largest step of the round's clock while the dragon flies (a slow frame moves it further).
        if (window.__art.lastT !== null) window.__art.dtMax = Math.max(window.__art.dtMax, g.t - window.__art.lastT);
        window.__art.lastT = g.t;
        if (act.shot && !window.__art.shot) {
          const v = act.shot.view;
          window.__art.shot = { len: v.texture.width * v.scale.x, want: Math.min(g.cfg.dragons[dd].shotLength * g.L.W, act.h + 0.3 * g.L.W) };
        }
        const frame = Object.keys(act.art.tex).find((n) => act.art.tex[n] === view.texture);
        if (!window.__art.first) window.__art.first = frame;
        window.__art.frames.add(frame);
        const spec = act.art.spec[frame];
        const anchor = [view.anchor.x * view.texture.width, view.anchor.y * view.texture.height];
        if (Math.abs(anchor[0] - spec.anchor[0]) > 0.01 || Math.abs(anchor[1] - spec.anchor[1]) > 0.01) window.__art.bad.push(frame);
        if (frame === 'act4' && !window.__art.launch) {
          const lp = act.art.spec.act4.launchPoint;
          const p = g.root.toLocal(view.toGlobal({ x: lp[0] - spec.anchor[0], y: lp[1] - spec.anchor[1] }));
          // L: the path's launch point on this tick (the game's PATH, not exported: down-left along a column line,
          // (−2, 1)/√5; if it changed, this check's first assertion says so).
          const L = [act.P.x - (2 / Math.sqrt(5)) * act.s, act.P.y + (1 / Math.sqrt(5)) * act.s];
          window.__art.launch = { p: [p.x, p.y], L, P: [act.P.x, act.P.y], c: [act.c.x, act.c.y], h: act.h, s: act.s, speed: g.cfg.dragonSpeed };
        }
      };
      // The act starts on the fly cycle's fly 0 (a new sprite's first frame: its anchor set with it): the round's clock at
      // the cycle's start (0.4 s: its four frames at 10 fps) the moment the act begins.
      const start = g.startAct.bind(g);
      g.startAct = (...args) => { g.t = Math.ceil(g.t / 0.4) * 0.4 + 0.001; start(...args); };
    }, d);
    await tap(page, cell[0], cell[1]);
    await settle(page);
    const r = await page.evaluate(() => ({ first: window.__art.first, frames: [...window.__art.frames], bad: window.__art.bad, launch: window.__art.launch, shot: window.__art.shot, dtMax: window.__art.dtMax }));
    assert.equal(r.first, 'fly0', 'set-up: the first frame drawn is fly 0');
    assert.deepEqual(r.bad, [], 'a frame drawn without its pinned anchor');
    assert.ok(r.frames.includes('act3') && r.frames.includes('act4') && r.frames.filter((f) => f.startsWith('fly')).length >= 2, `frames seen: ${r.frames}`);
    const { p, L, P, c, h } = r.launch;
    assert.ok(Math.hypot(p[0] - L[0], p[1] - L[1]) < 0.5, `the drawn launch point ${p} off the path point ${L}`);
    // Within one step's travel (the largest step measured: the act frames start on a tick) and 2.2 game px.
    assert.ok(Math.hypot(L[0] - P[0], L[1] - P[1]) <= r.launch.speed * Math.max(r.dtMax, 1 / 60) + 2.2, `at act 4 the launch point ${L} far from the point above the cell ${P} (largest step ${r.dtMax} s)`);
    assert.ok(Math.abs(P[0] - c[0]) < 1e-9 && Math.abs(P[1] - (c[1] - h)) < 1e-9 && h >= 10, JSON.stringify(r.launch));
    // The shot (Bezzubka's fireball, Běska's bolt) drawn min(its pinned length, h + 0.3 W) long; Buřinoha has none.
    if (d < 2) assert.ok(r.shot && Math.abs(r.shot.len - r.shot.want) < 0.01, `the shot drawn ${JSON.stringify(r.shot)}`);
    else assert.equal(r.shot, null);
  });
}
await check('the art dragons at 568×270 on cell (0, 4): the launch frame\'s art below the HUD bar, the bar lowering Bezzubka and Běska', async (page) => {
  // Cell (0, 4) (D47's (0, 3): the sixth row added above, D49), a first dig: there the bar clamps Bezzubka's and Běska's
  // height between the 10 px floor and their flyHeight (80), and Buřinoha flies at her 20.
  for (const d of [0, 1, 2]) {
    const { seed } = find(`dragon ${d} at (0, 4)`, {}, 'normal', (mm) => (mm.grid[4][0] === R.OBSTACLE + d ? {} : null));
    await startRound(page, `&seed=${seed}`);
    await page.evaluate((dd) => {
      const g = window.__vn.minigames.activeGame;
      window.__top = null;
      const draw = g.drawDragons.bind(g);
      g.drawDragons = () => {
        draw();
        const act = g.acts[dd], view = g.dragonViews[dd];
        if (act && view && view.texture === act.art.tex.act4 && !window.__top) {
          window.__top = { top: view.getBounds().minY, bar: g.hud.coveredTop(), h: act.h, fly: g.cfg.dragons[dd].flyHeight };
        }
      };
    }, d);
    await tap(page, 0, 4);
    await settle(page);
    const r = await page.evaluate(() => window.__top);
    assert.ok(r && r.top >= r.bar - 1, `dragon ${d}: ${JSON.stringify(r)}`);
    if (d < 2) assert.ok(r.h > 10 && r.h < r.fly, `dragon ${d}: the bar lowers it (set-up): ${JSON.stringify(r)}`);
  }
}, { viewport: { width: 568, height: 270 } });
await check('the bloom swap: each blooming iris on its cell\'s centre at its pinned anchor and drawn share (its leaves on the iris\'s: the node test)', async (page) => {
  const { seed, keys, m } = winning();
  await startRound(page, `&seed=${seed}`);
  const look = () => page.evaluate(() => {
    const g = window.__vn.minigames.activeGame;
    return [...g.objectViews.entries()].filter(([, v]) => v.kind === 'iris' || v.kind === 'bloom').map(([k, v]) => {
      const col = k % g.L.cols, row = Math.floor(k / g.L.cols), c = g.L.iso.toScreen(col + 0.5, row + 0.5);
      return { k, kind: v.kind, pos: [v.position.x, v.position.y], c: [c.x, c.y], anchor: [v.anchor.x * v.texture.width, v.anchor.y * v.texture.height], width: v.width, variant: g.meadow.variants[row][col] };
    });
  });
  const before = await look();
  assert.ok(before.length > 0 && before.every((v) => v.kind === 'iris'));
  await press(page, keys);
  await page.waitForFunction(() => window.__vn.minigames.activeGame?.end?.bloomed);
  const after = await look();
  const W = await page.evaluate(() => window.__vn.minigames.activeGame.L.W);
  for (const v of after) {
    const pic = R.OBJECTS.bloom[v.variant];
    assert.equal(v.kind, 'bloom');
    assert.ok(Math.abs(v.pos[0] - v.c[0]) < 1e-6 && Math.abs(v.pos[1] - v.c[1]) < 1e-6, `bloom ${v.k} off its cell's centre`);
    assert.ok(Math.abs(v.anchor[0] - pic.anchor[0]) < 0.01 && Math.abs(v.anchor[1] - pic.anchor[1]) < 0.01, `bloom ${v.k}'s anchor ${v.anchor}`);
    assert.ok(Math.abs(v.width - pic.share * W) < 0.01, `bloom ${v.k} drawn ${v.width} wide, not ${pic.share * W}`);
  }
  assert.equal(after.length, before.length);
  assert.equal(m.grid.flat().filter((x) => x === R.IRIS).length, after.length);
});

await check('D24 in start(): a throw after the generation ends the run as failure and that meadow is never replayed by a seedless retry', async (page) => {
  await open(page);
  await runGame(page, {});
  // The game's own build(), made to throw for the next run (the class through the running instance).
  await page.evaluate(() => {
    const proto = Object.getPrototypeOf(window.__vn.minigames.activeGame);
    window.__proto = proto;
    window.__build = proto.build;
    proto.build = () => { throw new Error('test: build'); };
  });
  await page.click('.mg-skip-btn');
  await page.click('.mg-skip-lose');
  await page.evaluate(() => window.__outcome);
  const outcome = await page.evaluate(() => window.__vn.minigames.run({ type: 'ditchDig', allowSkip: true, config: {} }, { difficulty: 'normal' }));
  assert.equal(outcome, 'failure');
  const memory = await page.evaluate(() => JSON.parse(sessionStorage.getItem('vn:ditchDig:lastMeadow')));
  assert.deepEqual([memory.won, memory.ended], [true, true], 'remembered as never to replay');
  await page.evaluate(() => { window.__proto.build = window.__build; });
  await runGame(page, {});
  assert.notEqual((await game(page)).seed, memory.seed);
}, { allowErrors: /Minigame failed to start/ });

await check('a U-turn ditch: its line joins only consecutive cells (the two sides of the turn keep a bank between them)', async (page) => {
  // A meadow whose rows 1 and 2 are grass in columns 0–2: dig (0, 1) (1, 1) (2, 1) (2, 2) (1, 2) (0, 2).
  const { seed, m } = find('a U-turn', {}, 'easy', (mm) => {
    const ok = [0, 1, 2].every((c) => mm.grid[1][c] === R.GRASS && mm.grid[2][c] === R.GRASS);
    return ok ? {} : null;
  });
  await startRound(page, `&seed=${seed}&level=easy`);
  await press(page, keysFor(m, [[0, 1], [1, 1], [2, 1], [2, 2], [1, 2], [0, 2]]));
  const r = await page.evaluate(() => {
    const g = window.__vn.minigames.activeGame;
    return { pts: g.ditchPoints(), ditch: g.state.ditch.length };
  });
  assert.equal(r.ditch, 6, 'set-up: the U-turn dug');
  assert.equal(r.pts.length, 7, 'the soggy edge and one point per cell');
  for (let i = 2; i < r.pts.length; i += 1) assert.equal(Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].y - r.pts[i - 1].y), 100, `step ${i}`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ditch-uturn.png` });
});
await check('Buřinoha flings the stump: a copy flies up and away while the cell\'s own picture hides at once', async (page) => {
  const { seed, cell } = obstacleFirst(2);
  await startRound(page, `&seed=${seed}`);
  await tap(page, cell[0], cell[1]);
  await page.waitForFunction(() => window.__vn.minigames.activeGame.effects.some((e) => e.fling));
  const r = await page.evaluate(([c, row]) => {
    const g = window.__vn.minigames.activeGame;
    const fx = g.effects.find((e) => e.fling);
    const start = g.L.iso.toScreen(c + 0.5, row + 0.5);
    return { hidden: !g.objectViews.get(row * g.L.cols + c).visible, start: start.y };
  }, cell);
  assert.equal(r.hidden, true);
  // On the round's own clock (a wall-clock wait was flaky on a loaded machine): its position 0.1 s into the fling.
  const y = await (await page.waitForFunction(() => {
    const g = window.__vn.minigames.activeGame;
    const fx = g.effects.find((e) => e.fling);
    return fx && g.t >= fx.at + 0.1 ? fx.view.position.y : null;
  })).jsonValue();
  assert.ok(y < r.start, `the stump copy at ${y}, not above its cell ${r.start}`);
});
await check('a shot strip that fails (Bezzubka\'s fireball 404): her effect lands at once and the hold ends', async (page) => {
  await page.route('**/roza_fireball.png', (route) => route.fulfill({ status: 404, body: '' }));
  const { seed, cell } = obstacleFirst(0);
  await startRound(page, `&seed=${seed}`);
  await tap(page, cell[0], cell[1]);
  await page.waitForFunction(() => window.__vn.minigames.activeGame.hold !== null);
  await page.waitForFunction(() => window.__vn.minigames.activeGame.hold === null, null, { timeout: 5000 });
  assert.deepEqual((await game(page)).ditch, [cell]);
}, { allowErrors: /404|Failed to load resource/ });

// ------------------------------------------------------------- D45 in the story ---

// D45's Back rule with this game (regression guards: it passes on D45's code; D45's own check was shown failing without
// the rule): the badger's minigame scene routed to a ditchDig round that goes hopeless in a few keys, loseResult false.
// ------------------------------------------------------------------ D49 ---

/** The glow views shown, as "col,row" (the diggable cells' glow). */
const glows = (page) => page.evaluate(() => {
  const g = window.__vn.minigames.activeGame;
  return [...g.glowViews.entries()].filter(([, v]) => v.visible).map(([k]) => `${k % g.L.cols},${Math.floor(k / g.L.cols)}`).sort();
});
await check('the sixth row (D49): 9 × 6 cells, the far corner grass, the tiles as wide as 9 × 5\'s, the víla under the bar at 568×270 and over no object', async (page) => {
  const { seed } = winning();
  await startRound(page, `&seed=${seed}`);
  const a = await page.evaluate(() => {
    const g = window.__vn.minigames.activeGame;
    const v = g.vila.getBounds();
    const objects = [...g.objectViews.values()].map((o) => o.getBounds()).map((b) => [b.minX, b.minY, b.maxX, b.maxY]);
    return { rows: g.state.rows, cols: g.state.cols, corner: g.state.grid[0][0], W: g.L.W, vila: [v.minX, v.minY, v.maxX, v.maxY], bar: g.hud.coveredTop(), objects };
  });
  assert.deepEqual([a.cols, a.rows, a.corner], [9, 6, R.GRASS]);
  assert.ok(a.vila[1] >= a.bar + 1, JSON.stringify([a.vila, a.bar]));
  for (const o of a.objects) assert.ok(!(o[0] < a.vila[2] - 1 && o[2] > a.vila[0] + 1 && o[1] < a.vila[3] - 1 && o[3] > a.vila[1] + 1 && o[3] > a.vila[3] - 4), `an object under the víla: ${JSON.stringify(o)}`);
  await open(page, `&seed=${seed}&rows=5`);
  await page.click('#pt-play');
  await ready(page);
  assert.equal(await page.evaluate(() => window.__vn.minigames.activeGame.L.W), a.W);
}, { viewport: { width: 568, height: 270 } });
await check('the glow (D49): exactly the diggable cells, pulsing; none while the skip menu is open', async (page) => {
  const { seed, m } = winning();
  await startRound(page, `&seed=${seed}`);
  const shown = await glows(page);
  const expected = [...Array(m.rows).keys()].filter((r) => m.grid[r][0] !== R.IRIS).map((r) => `0,${r}`).sort();
  assert.deepEqual(shown, expected);
  const alphas = new Set();
  for (let i = 0; i < 5; i += 1) {
    alphas.add(await page.evaluate(() => { const g = window.__vn.minigames.activeGame; return [...g.glowViews.values()].find((v) => v.visible).alpha.toFixed(3); }));
    await page.waitForTimeout(200);
  }
  assert.ok(alphas.size >= 3, `the pulse: ${[...alphas]}`);
  await page.click('.mg-skip-btn');
  await page.waitForTimeout(150);
  assert.deepEqual(await glows(page), [], 'none while paused');
  await page.click('.mg-skip-cancel');
  await page.waitForTimeout(800);
  assert.deepEqual(await glows(page), expected, 'back after the re-armed guard');
});
await check('the hover (D49): a mouse over a diggable cell → it glows stronger and the cursor is a pointer; elsewhere none; a touch never', async (page) => {
  const { seed, m } = winning();
  await startRound(page, `&seed=${seed}`);
  const row = [...Array(m.rows).keys()].find((r) => m.grid[r][0] === R.GRASS);
  const p = await cellPoint(page, 0, row);
  await page.mouse.move(p.x, p.y);
  await page.waitForTimeout(150);
  let h = await page.evaluate(() => { const g = window.__vn.minigames.activeGame; return { hover: g.hover, cursor: g.app.canvas.style.cursor }; });
  assert.deepEqual([h.hover, h.cursor], [{ col: 0, row }, 'pointer']);
  const far = await cellPoint(page, 6, 2);
  await page.mouse.move(far.x, far.y);
  await page.waitForTimeout(150);
  h = await page.evaluate(() => { const g = window.__vn.minigames.activeGame; return { hover: g.hover, cursor: g.app.canvas.style.cursor }; });
  assert.deepEqual([h.hover, h.cursor], [null, '']);
  // A touch pointer clears it and never sets one.
  await page.mouse.move(p.x, p.y);
  await page.waitForTimeout(150);
  await page.evaluate(([x, y]) => {
    const c = window.__vn.minigames.activeGame.app.canvas;
    c.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerType: 'touch', bubbles: true }));
  }, [p.x, p.y]);
  await page.waitForTimeout(150);
  h = await page.evaluate(() => { const g = window.__vn.minigames.activeGame; return { hover: g.hover, cursor: g.app.canvas.style.cursor }; });
  assert.deepEqual([h.hover, h.cursor], [null, '']);
});
await check('the "Jak hrát" card (D49): once per tab before the first round; the round paused; its button after 500 ms of quiet, Esc too; then the start guard and the hint', async (page) => {
  const { seed } = grassFirst();
  await open(page, `&seed=${seed}`);
  await page.click('#pt-play');
  await page.waitForSelector('.mg-help:not(.hidden)');
  await page.click('.mg-help-close'); // at once: within 500 ms of its opening, ignored
  await page.waitForTimeout(100);
  assert.equal(await page.isVisible('.mg-help'), true, 'an early tap ignored');
  assert.equal(await page.getAttribute('.mg-help', 'role'), 'dialog');
  assert.equal(await page.textContent('.mg-help-title'), 'Jak hrát');
  assert.deepEqual(await page.$$eval('.mg-help-points p', (ps) => ps.map((x) => x.textContent)), [R.DEFAULTS.labels.help1, R.DEFAULTS.labels.help2, R.DEFAULTS.labels.help3]);
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Jdu kopat!');
  assert.equal(await page.isVisible('.mg-topbar'), false, 'the top bar hidden under it');
  await page.waitForFunction(() => window.__vn.minigames.activeGame?.objects);
  const t0 = (await game(page)).t;
  await page.waitForTimeout(400);
  assert.equal((await game(page)).t, t0, 'the round paused');
  assert.ok(await page.$$eval('.mg-help img', (imgs) => imgs.every((i) => i.complete && i.naturalWidth > 0)), 'its pictures loaded');
  await page.waitForTimeout(650);
  await page.click('.mg-help-close');
  await page.waitForSelector('.mg-help', { state: 'hidden' });
  await tap(page, 0, 0); // within the re-armed start guard: nothing dug
  await page.waitForTimeout(100);
  assert.equal((await game(page)).ditch.length, 0);
  await page.waitForTimeout(700);
  assert.equal((await game(page)).line, R.DEFAULTS.labels.start, 'the start hint after the card');
  // The "?" button reopens it (and pauses); Esc closes it, the focus back on "?".
  await page.click('.mg-help-btn');
  await page.waitForSelector('.mg-help:not(.hidden)');
  const t1 = (await game(page)).t;
  await page.waitForTimeout(300);
  assert.equal((await game(page)).t, t1, 'paused again');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.mg-help', { state: 'hidden' });
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'mg-help-btn control-button');
  // Space on the focused "?" opens it (and digs nothing), Enter after the quiet closes it.
  await page.waitForTimeout(600);
  await page.keyboard.press('Space');
  await page.waitForSelector('.mg-help:not(.hidden)');
  await page.waitForTimeout(650);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.mg-help', { state: 'hidden' });
  assert.equal((await game(page)).ditch.length, 0, 'Space and Enter dug nothing');
  // The next round in this tab: no card.
  await page.click('.mg-skip-btn');
  await page.click('.mg-skip-lose');
  await page.waitForSelector('#pt-panel:not([hidden])');
  await page.waitForTimeout(600);
  await page.click('#pt-play');
  await ready(page);
  assert.equal(await page.isVisible('.mg-help'), false, 'once per tab');
}, { help: true });
await check('the "Jak hrát" card fits at 568×270 and 640×360, also at 130 % text: its button on the screen and on top, its points not scrolling at 100 %', async (page) => {
  for (const [w, h, big] of [[568, 270, false], [640, 360, false], [568, 270, true]]) {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    await page.evaluate(() => sessionStorage.removeItem('vn:ditchDig:help'));
    if (big) await page.addStyleTag({ content: 'html { font-size: 130% !important; }' });
    await page.click('#pt-play');
    await page.waitForSelector('.mg-help:not(.hidden)');
    const r = await page.evaluate(() => {
      const b = document.querySelector('.mg-help-close').getBoundingClientRect();
      const pts = document.querySelector('.mg-help-points');
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      return { b: [b.x, b.y, b.right, b.bottom], vw: innerWidth, vh: innerHeight, scroll: pts.scrollHeight - pts.clientHeight, top: hit?.classList.contains('mg-help-close') };
    });
    assert.ok(r.b[0] >= 0 && r.b[1] >= 0 && r.b[2] <= r.vw && r.b[3] <= r.vh && r.top, `${w}×${h}${big ? ' 130 %' : ''}: ${JSON.stringify(r)}`);
    if (!big) assert.ok(r.scroll <= 1, `${w}×${h}: the points scroll by ${r.scroll}`);
    await page.waitForTimeout(600);
    await page.click('.mg-help-close');
    await page.waitForSelector('.mg-help', { state: 'hidden' });
    await page.click('.mg-skip-btn');
    await page.click('.mg-skip-lose');
    await page.waitForSelector('#pt-panel:not([hidden])');
    await page.waitForTimeout(600);
  }
}, { help: true });
await check('the "?" button only in this game: the badger and wisent pages\' HUDs without it; the top bar one line at 568×270 with it', async (page) => {
  await startRound(page);
  const withHelp = await page.evaluate(() => window.__vn.minigames.activeGame.hud.coveredTop());
  assert.equal(await page.isVisible('.mg-help-btn'), true);
  const box = await page.locator('.mg-help-btn').boundingBox();
  const skip = await page.locator('.mg-skip-btn').boundingBox();
  assert.ok(box.width >= 44 && Math.abs(box.height - skip.height) < 1, JSON.stringify([box, skip]));
  await page.goto(`${base}playtest.html?game=jezevci`);
  await page.waitForFunction(() => window.__vn && document.querySelector('#pt-link')?.value);
  await page.click('#pt-play');
  await page.waitForSelector('.mg-topbar');
  assert.equal(await page.isVisible('.mg-help-btn'), false);
  const plain = await page.evaluate(() => document.querySelector('.mg-topbar').getBoundingClientRect().bottom);
  assert.ok(Math.abs(withHelp - plain) < 0.5, `the bar's bottom ${withHelp} with "?", ${plain} without`);
}, { viewport: { width: 568, height: 270 } });

await check('story (D45): Backspace held and ← mashed through a hopeless loss never step Back; one press after 600 ms of quiet does', async (page) => {
  const run = hopelessRun('hard');
  const SAVE_KEY = 'vn:draci-jezdkyne-z-vlpu:autosave2';
  const save = { currentSceneId: 'reka_jezevec', currentLine: 7, memory: { pul: 1, reka_jezevec: 1 }, history: [{ sceneId: 'a2_kam', line: 0, memory: { pul: 0 } }],
    readSceneIds: [], endings: [], settings: { musicVolume: 75, effectsVolume: 75, autoRead: false, difficulty: 'hard' } };
  await page.addInitScript(([key, val]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(key, val); sessionStorage.setItem('seeded', '1'); } }, [SAVE_KEY, JSON.stringify(save)]);
  await page.route('**/story/lokace-reka.json', async (route) => {
    const response = await route.fetch();
    const part = await response.json();
    const scene = part.scenes.find((s) => s.id === 'reka_jezevec_zachrana');
    scene.minigame = { ...scene.minigame, type: 'ditchDig', config: { seed: run.seed } };
    await route.fulfill({ response, json: part });
  });
  await page.goto(base);
  await page.waitForSelector('#menu-start:not([disabled])');
  await page.click('#menu-start');
  await page.waitForTimeout(700);
  await page.mouse.click(640, 300); // reka_jezevec's last line → the round
  await ready(page);
  await press(page, run.keys);
  assert.equal((await game(page)).reason, 'hopeless');
  // During the víla's 2 s line: Backspace held, then ← every 200 ms on through the lose scene.
  await page.keyboard.down('Backspace');
  await page.waitForTimeout(1200);
  await page.keyboard.up('Backspace');
  for (let i = 0; i < 12; i += 1) { await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(200); }
  assert.equal(await page.evaluate(() => window.__vn.sceneId), 'reka_jezevec_prohra');
  await page.waitForTimeout(600);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__vn.sceneId), 'reka_jezevec', 'one quiet press goes Back');
});

await check('story (D49): the "Jak hrát" card by keys: Enter closes it after the quiet, Tab to "?" and Enter or Space open it (inputController lets them through)', async (page) => {
  const SAVE_KEY = 'vn:draci-jezdkyne-z-vlpu:autosave2';
  const save = { currentSceneId: 'reka_jezevec', currentLine: 7, memory: { pul: 1, reka_jezevec: 1 }, history: [{ sceneId: 'a2_kam', line: 0, memory: { pul: 0 } }],
    readSceneIds: [], endings: [], settings: { musicVolume: 75, effectsVolume: 75, autoRead: false, difficulty: 'normal' } };
  await page.addInitScript(([key, val]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(key, val); sessionStorage.setItem('seeded', '1'); } }, [SAVE_KEY, JSON.stringify(save)]);
  await page.route('**/story/lokace-reka.json', async (route) => {
    const response = await route.fetch();
    const part = await response.json();
    const scene = part.scenes.find((x) => x.id === 'reka_jezevec_zachrana');
    scene.minigame = { ...scene.minigame, type: 'ditchDig', config: {} };
    await route.fulfill({ response, json: part });
  });
  await page.goto(base);
  await page.waitForSelector('#menu-start:not([disabled])');
  await page.click('#menu-start');
  await page.waitForTimeout(700);
  await page.mouse.click(640, 300); // reka_jezevec's last line → the round
  await page.waitForSelector('.mg-help:not(.hidden)');
  await page.waitForTimeout(650);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.mg-help', { state: 'hidden' });
  await page.focus('.mg-help-btn');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.mg-help:not(.hidden)');
  await page.waitForTimeout(650);
  await page.keyboard.press('Space');
  await page.waitForSelector('.mg-help', { state: 'hidden' });
  await page.waitForTimeout(600);
  await page.keyboard.press('Space');
  await page.waitForSelector('.mg-help:not(.hidden)');
  assert.equal(await page.evaluate(() => window.__vn.sceneId), 'reka_jezevec_zachrana', 'still the round');
}, { help: true });

await browser.close();
process.exit(failures ? 1 : 0);
