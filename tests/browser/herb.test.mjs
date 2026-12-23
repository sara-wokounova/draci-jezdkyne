// The night search for the silver St John's wort (D50) on the play-test page (`?game=trezalka`): the page's level select,
// sliders, floors and link; then the round, mostly with the ticker stopped and update() stepped by hand: the held
// pointer's rules (steering from the drawn body, the stay box, the snaps and latches), the keys, Čenichej, the camera,
// the night, the facing, the trees' fade, the pauses, the end, D24's backstop and a skip while loading; and its art
// (D52): the pictures, the dragon's strips, their boxes and the placeholders when they fail. The rules
// themselves are checked in node (tests/herbRules.test.mjs).
//   node tests/browser/herb.test.mjs <base url>   (ONLY=<part of a check name>; base url default http://localhost:5173/)
// Needs a running server (npm run dev, npm run preview, or the live site) and the installed Chrome. No check reads
// constructor names, imports from /src/ or attributes listeners by script URL beyond the game's own file name.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';

const base = process.argv[2] ?? 'http://localhost:5173/';
const ONLY = process.env.ONLY;
const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
let failures = 0;

// In-page helpers: the projection (isoGrid's, tileW √2, the top at the origin), a ground point's client point, stepping.
const HELPERS = () => {
  window.__h = {
    g: () => window.__vn.minigames.activeGame,
    scr: (x, y, z = 0) => ({ x: (x - y) / Math.SQRT2, y: (x + y) / (2 * Math.SQRT2) - z }),
    gnd: (x, y) => { const a = x / (Math.SQRT2 / 2); const b = y / (Math.SQRT2 / 4); return { x: (a + b) / 2, y: (b - a) / 2 }; },
    client(x, y, z = 0) {
      const g = this.g();
      const r = g.app.canvas.getBoundingClientRect();
      const s = this.scr(x, y, z);
      return { x: r.left + (g.offset.x + s.x) * g.view.scale, y: r.top + (g.offset.y + s.y) * g.view.scale };
    },
    step(n, dt = 1 / 60) { const g = this.g(); for (let i = 0; i < n && !g.finished; i += 1) g.update(dt); },
    shadow() { const d = this.g().state.dragon; return this.client(d.x, d.y); },
    body() { const d = this.g().state.dragon; return this.client(d.x, d.y, 48); },
  };
};

async function check(name, fn, { viewport = { width: 1280, height: 720 }, hasTouch = false, allowErrors } = {}) {
  if (ONLY && !name.includes(ONLY)) return;
  const context = await browser.newContext({ viewport, hasTouch, isMobile: hasTouch });
  const page = await context.newPage();
  await page.addInitScript(HELPERS);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico') && !/Minigame error|Failed to load resource/.test(m.text()) && !(allowErrors && allowErrors.test(m.text()))) errors.push(m.text());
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
  await page.goto(`${base}playtest.html?game=trezalka${query}`);
  await page.waitForFunction(() => window.__vn && document.querySelector('#pt-link')?.value);
}
const linkParams = async (page) => Object.fromEntries(new URL(await page.inputValue('#pt-link')).searchParams);
const sliders = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#pt-sliders input')].map((i) => [i.name, Number(i.value)])));
/** A round run straight through the manager (a fixed forest), the panel hidden; the ticker stopped unless `live`. */
async function runGame(page, config = {}, { level = 'normal', live = false, spec = {} } = {}) {
  await page.evaluate(([cfg, lvl, extra]) => {
    document.querySelector('#pt-panel').hidden = true;
    window.__outcome = window.__vn.minigames.run({ type: 'herbSearch', allowSkip: true, config: cfg, ...extra }, { difficulty: lvl });
    window.__vn.stage.app.ticker.start(); // a check before may have stopped it
  }, [{ seed: 1, ...config }, level, spec]);
  await page.waitForFunction(() => window.__vn.minigames.activeGame?.offset);
  if (!live) await page.evaluate(() => { window.__h.g().app.ticker.stop(); window.__h.step(1); });
}
const step = (page, n, dt = 1 / 60) => page.evaluate(([k, t]) => window.__h.step(k, t), [n, dt]);
const game = (page) => page.evaluate(() => {
  const g = window.__h.g();
  if (!g?.state) return null;
  const s = g.state;
  return {
    t: s.t, d: { x: s.dragon.x, y: s.dragon.y, vx: s.dragon.vx, vy: s.dragon.vy }, found: s.found, dazes: s.dazes, sniffs: s.sniffs,
    outcome: s.outcome, target: g.target, pointer: g.pointer && { ...g.pointer }, facing: g.facing, cfg: g.cfg, dazed: s.t < s.dragon.dazedUntil,
    herbs: s.herbs.map((h) => ({ x: h.x, y: h.y, found: h.found })), wisps: s.wisps.map((w) => ({ x: w.x, y: w.y, clearing: w.clearing })),
    scale: g.view.scale,
  };
});
const shadowAt = (page) => page.evaluate(() => window.__h.shadow());
const bodyAt = (page) => page.evaluate(() => window.__h.body());
const clientOf = (page, p, z = 0) => page.evaluate(([x, y, zz]) => window.__h.client(x, y, zz), [p.x, p.y, z]);
/** Moves the dragon (and its camera) to a ground point, still. */
const place = (page, p) => page.evaluate(([x, y]) => {
  const g = window.__h.g();
  Object.assign(g.state.dragon, { x, y, vx: 0, vy: 0 });
  g.update(1e-6);
}, [p.x, p.y]);
const result = (page) => page.waitForSelector('.mg-result:not(.hidden)', { timeout: 20000 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ------------------------------------------------------------------ the page ---

const NORMAL = { time: 45, wisps: 6, daze: 1.6, light: 165, glint: 340, sniffCooldown: 10, sniffShow: 1, gladeRange: 400, speed: 260 };
await check('page: heading, the switch, 9 sliders at Normální\'s values, the level select, the link with game=, level= and no field=', async (page) => {
  await open(page);
  assert.equal(await page.title(), 'Zkušební hledání třezalky');
  assert.equal(await page.getAttribute('#pt-switch [data-game=trezalka]', 'aria-current'), 'page');
  assert.equal(await page.locator('#pt-sliders input[type=range]').count(), 9);
  assert.equal(await page.isVisible('#pt-level'), true);
  assert.equal(await page.isVisible('#pt-rows'), false);
  assert.deepEqual(await sliders(page), NORMAL);
  assert.equal(await page.getAttribute('#pt-defaults', 'href'), 'playtest.html?game=trezalka');
  assert.equal(await page.inputValue('#pt-link'), `${base}playtest.html?game=trezalka&level=normal&time=45&wisps=6&daze=1.6&light=165&glint=340&sniffCooldown=10&sniffShow=1&gladeRange=400&speed=260`);
});
await check('page: the other pages unchanged (no level select on the beavers\' and the badger\'s, the zubr\'s and the ditch\'s keep theirs)', async (page) => {
  for (const [q, level, count] of [['?game=jezevci', false, 14], ['', false, 15], ['?game=zubr', true, 9], ['?game=strouha', true, 9]]) {
    await page.goto(`${base}playtest.html${q}`);
    await page.waitForFunction(() => window.__vn && document.querySelector('#pt-link')?.value);
    assert.equal(await page.isVisible('#pt-level'), level, q);
    assert.equal(await page.locator('#pt-sliders input[type=range]').count(), count, q);
    assert.doesNotMatch(await page.inputValue('#pt-link'), /gladeRange|sniffShow/, q);
  }
  await page.goto(`${base}playtest.html?game=zubr&level=hard&mistakes=3`);
  await page.waitForFunction(() => document.querySelector('#pt-link')?.value);
  assert.equal(await page.inputValue('input[name=mistakes]'), '3', 'the zubr page keeps a link\'s per-level value');
});
await check('level select: Těžká puts its values on the per-level sliders, keeps the rest; level= in the link; the round plays it', async (page) => {
  await open(page, '&speed=300&gladeRange=350&sniffShow=2');
  await page.selectOption('#pt-level', 'hard');
  assert.deepEqual(await sliders(page), { time: 37, wisps: 8, daze: 2, light: 145, glint: 280, sniffCooldown: 15, sniffShow: 2, gladeRange: 350, speed: 300 });
  assert.equal((await linkParams(page)).level, 'hard');
  assert.match(page.url(), /level=hard/);
  await page.click('#pt-play');
  await page.waitForFunction(() => window.__vn.minigames.activeGame?.offset);
  const g = await game(page);
  assert.deepEqual([g.cfg.level, g.cfg.time, g.cfg.wisps, g.cfg.lightRadius, g.cfg.glintRange, g.cfg.sniffCooldown, g.cfg.sniffShow, g.cfg.gladeRange, g.cfg.speed],
    ['hard', 37, 8, 145, 280, 15, 2, 350, 300]);
  assert.equal(await page.evaluate(() => document.activeElement === document.body || document.activeElement === null), true, 'the focus blurred');
});
await check('URL in: a link\'s values over the level\'s defaults; level=x → Normální', async (page) => {
  await open(page, '&level=easy&time=70&wisps=2&light=200');
  assert.equal(await page.inputValue('#pt-level'), 'easy');
  const v = await sliders(page);
  assert.deepEqual([v.time, v.wisps, v.light, v.glint, v.daze], [70, 2, 200, 400, 1.2]);
  await open(page, '&level=x');
  assert.equal(await page.inputValue('#pt-level'), 'normal');
});
await check('floors: across a level change (gladeRange 240 on Těžká → Lehká 270; speed 150 on Lehká → Těžká time 44, its shown number 44); a link under its floor raised', async (page) => {
  await open(page, '&level=hard&gladeRange=240');
  assert.equal((await sliders(page)).gladeRange, 240);
  await page.selectOption('#pt-level', 'easy');
  assert.equal((await sliders(page)).gladeRange, 270);
  assert.equal((await linkParams(page)).gladeRange, '270');
  await open(page, '&level=easy&speed=150');
  await page.selectOption('#pt-level', 'hard');
  assert.equal((await sliders(page)).time, 44);
  assert.equal(await page.textContent('input[name=time] + output'), '44');
  assert.equal((await linkParams(page)).time, '44');
  await open(page, '&level=normal&light=300&glint=150&time=30&speed=150');
  const v = await sliders(page);
  assert.deepEqual([v.glint, v.gladeRange, v.time], [300, 400, 40], 'glint ≥ light; time ≥ 1.3 × 3600 / 150 + 2 × (1.6 + 1) + 3 = 39.4, shown 40');
});
await check('page: a dragged slider keeps the link field right with no replaceState per input; the floors aren\'t undone; Hrát writes the address bar', async (page) => {
  await page.addInitScript(() => {
    const replace = history.replaceState.bind(history);
    window.__replaces = 0;
    history.replaceState = (...args) => { window.__replaces += 1; return replace(...args); };
  });
  await open(page, '&level=hard&speed=450');
  const input = page.locator('input[name=speed]');
  await input.scrollIntoViewIfNeeded();
  const box = await input.boundingBox();
  const before = await page.evaluate(() => window.__replaces);
  await page.mouse.move(box.x + box.width - 6, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - 20, box.y + box.height / 2, { steps: 12 });
  let link = await linkParams(page);
  assert.deepEqual([link.speed, link.time], ['150', '44'], 'the link field follows the drag, with the floor');
  await page.mouse.move(box.x + box.width + 20, box.y + box.height / 2, { steps: 12 });
  link = await linkParams(page);
  assert.deepEqual([link.speed, link.time], ['450', '44'], 'back at 450: the floor raise stays');
  assert.equal(await page.evaluate(() => window.__replaces), before, 'no replaceState while dragging');
  await page.mouse.up();
  await page.click('#pt-play');
  await page.waitForFunction(() => window.__vn.minigames.activeGame?.offset);
  assert.match(page.url(), /speed=450/);
  assert.match(page.url(), /time=44/);
  assert.equal((await game(page)).cfg.time, 44);
});

// ----------------------------------------------------------------- the round ---

await check('steering: a held finger flies the dragon by its vector from the drawn body (straight right at the screen\'s right edge, for 3 s); moving it moves the target; let go, the dragon reaches the spot and hovers; the ring at the target', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 });
  await place(page, { x: 1600, y: 900 });
  const b = await bodyAt(page);
  const s0 = await shadowAt(page);
  await page.mouse.move(1270, b.y);
  await page.mouse.down();
  await step(page, 180);
  const s1 = await shadowAt(page);
  let g = await game(page);
  assert.ok(g.d.x - 1600 > 500 && 900 - g.d.y > 500, `flew screen-right: ${JSON.stringify(g.d)}`);
  const sv = { x: (g.d.vx - g.d.vy) / Math.SQRT2, y: (g.d.vx + g.d.vy) / (2 * Math.SQRT2) };
  assert.ok(sv.x > 255 && Math.abs(sv.y) < 2, `straight right on screen: ${JSON.stringify(sv)}`);
  assert.ok(Math.abs(s1.x - s0.x) < 1 && Math.abs(s1.y - s0.y) < 1, 'the camera keeps the shadow in place');
  assert.equal(g.target.held, true);
  await page.mouse.move(b.x, 700);
  await step(page, 1);
  g = await game(page);
  assert.ok(g.target.x - g.d.x > 100 && g.target.y - g.d.y > 100, 'a finger below the body: the target down-screen');
  await page.mouse.up();
  await step(page, 1);
  const target = (await game(page)).target;
  assert.equal(target.held, false, 'released: arrives');
  const ring = await page.evaluate(() => { const g = window.__h.g(); return { visible: g.ring.visible, x: g.ring.x, y: g.ring.y }; });
  assert.ok(ring.visible && Math.abs(ring.x - target.x) < 1e-6 && Math.abs(ring.y - target.y) < 1e-6, 'the ring at the target');
  await step(page, 240);
  g = await game(page);
  assert.ok(dist(g.d, target) < 5 && Math.hypot(g.d.vx, g.d.vy) < 5, 'reached and hovering');
});
await check('steering: a finger held on the dragon for 2 s (its body, a wing, the riders\' heads, its shadow) keeps it hovering; a wisp beside the wing (inside the placeholder\'s box): no snap, no daze', async (page) => {
  await open(page);
  await runGame(page, { wisps: 1 });
  await place(page, { x: 1600, y: 900 });
  // The wisp's glow just beside the right wing (inside the stay box), its ground point 65 ground px off: no daze by itself.
  await page.evaluate(() => {
    const g = window.__h.g();
    const s = g.state;
    s.cfg = { ...s.cfg, wispDriftSpeed: 0, wispDrift: 0 };
    const p = window.__h.gnd(50, -21);
    s.forest.clearings[s.wisps[0].clearing] = { ...s.forest.clearings[s.wisps[0].clearing], x: s.dragon.x + p.x, y: s.dragon.y + p.y };
    window.__h.step(1);
  });
  const b = await bodyAt(page);
  const sh = await shadowAt(page);
  const scale = (await game(page)).scale;
  // The riders' heads 40 game px above the body (they reach ~47 up, the art's hover box 53, D52; the placeholder's 35 didn't).
  for (const p of [b, { x: b.x + 50 * scale, y: b.y }, { x: b.x, y: b.y - 40 * scale }, { x: sh.x + 20 * scale, y: sh.y + 5 * scale }]) {
    const d0 = (await game(page)).d;
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await step(page, 120);
    const g = await game(page);
    assert.ok(dist(g.d, d0) < 10, `moved ${dist(g.d, d0).toFixed(1)} from a press at ${JSON.stringify(p)}`);
    assert.equal(g.target, null);
    assert.equal(g.dazes, 0, 'no daze');
    await page.mouse.up();
  }
});
await check('snaps: a tap 18 CSS px from a glint sets the target on its herb and a find follows; a held press 18 px above and below a glint latches it to a find; a tap on a moonlit glade snaps to its centre', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 }, { level: 'easy' });
  // A moonlit glade's copy (unsearched, fully faded in) under the press: the target its centre.
  const glade = await page.evaluate(() => {
    const g = window.__h.g();
    const s = g.state;
    const i = s.forest.clearings.findIndex((c, k) => k > 0 && !s.searched.has(k) && !s.forest.herbs.includes(k));
    const c = s.forest.clearings[i];
    Object.assign(s.dragon, { x: c.x - 350, y: c.y, vx: 0, vy: 0 });
    window.__h.step(1);
    return { i, x: c.x, y: c.y };
  });
  const p = await clientOf(page, glade);
  await page.mouse.click(p.x + 10, p.y + 5);
  await step(page, 1);
  const gg = await game(page);
  assert.deepEqual([gg.target?.x, gg.target?.y, gg.target?.held], [glade.x, glade.y, false]);
  await page.evaluate(() => { window.__h.g().target = null; });
  for (const [dx, dy, hold] of [[-18, 0, false], [0, -18, true], [0, 18, true]]) {
    const g0 = await game(page);
    const h = g0.herbs.find((x) => !x.found);
    await place(page, { x: h.x - 200, y: h.y });
    const glint = await clientOf(page, h, 20);
    await page.mouse.move(glint.x + dx, glint.y + dy);
    await page.mouse.down();
    if (!hold) await page.mouse.up();
    await step(page, 2);
    const g = await game(page);
    assert.deepEqual([g.target?.x, g.target?.y], [h.x, h.y], `snapped (${dx}, ${dy})`);
    await step(page, 180);
    assert.equal((await game(page)).found, g0.found + 1, `found (${dx}, ${dy}, held ${hold})`);
    const after = await game(page);
    assert.equal(after.target, null, 'hovers after a latched or tapped find');
    if (hold) {
      await step(page, 60);
      assert.ok(Math.hypot((await game(page)).d.vx, (await game(page)).d.vy) < 5, 'still hovering with the finger down');
    }
    await page.mouse.up();
  }
});
await check('snaps: a finger held and slid onto a lit herb from 8 directions ends in a find each time', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0, time: 300 }, { level: 'easy' });
  for (let k = 0; k < 8; k += 1) {
    await page.evaluate((idx) => { const s = window.__h.g().state; for (const h of s.herbs) h.found = false; s.found = 0; s.herbs.forEach((h, i) => { if (i !== 0) { h.x = -9999; h.y = -9999; } }); }, k);
    const h = (await game(page)).herbs[0];
    const a = (k * Math.PI) / 4;
    await place(page, { x: h.x + Math.cos(a) * 120, y: h.y + Math.sin(a) * 120 });
    const sprite = await clientOf(page, h, 20);
    const scale = (await game(page)).scale;
    // Start 80 CSS px off the herb (beyond the snap), slide onto it, hold.
    const off = { x: sprite.x + Math.cos(a + 0.3) * 80, y: sprite.y + Math.sin(a + 0.3) * 80 };
    await page.mouse.move(off.x, off.y);
    await page.mouse.down();
    await step(page, 2);
    await page.mouse.move(sprite.x, sprite.y, { steps: 4 });
    for (let i = 0; i < 120 && (await game(page)).found === 0; i += 1) await step(page, 2);
    assert.equal((await game(page)).found, 1, `from ${k * 45}° (scale ${scale})`);
    await page.mouse.up();
  }
});
await check('wisps: a tap on a wisp\'s glow flies into it and dazes the dragon (no input for daze s, sparkles, Čenichej dimmed); held still there: one daze, then the finger steers', async (page) => {
  await open(page);
  await runGame(page, { wisps: 1 });
  const w = await page.evaluate(() => {
    const g = window.__h.g();
    const s = g.state;
    s.cfg = { ...s.cfg, wispDriftSpeed: 0 };
    window.__h.step(1);
    const wi = s.wisps[0];
    Object.assign(s.dragon, { x: wi.x - 200, y: wi.y, vx: 0, vy: 0 });
    window.__h.step(1);
    return { x: wi.x, y: wi.y };
  });
  const glow = await clientOf(page, w, 22);
  await page.mouse.move(glow.x, glow.y);
  await page.mouse.down();
  for (let i = 0; i < 60 && !(await game(page)).dazed; i += 1) await step(page, 3);
  let g = await game(page);
  assert.equal(g.dazes, 1, 'dazed');
  assert.equal(g.pointer.latch, null, 'the latch ended at the daze');
  assert.equal(await page.evaluate(() => document.querySelector('.mg-action').classList.contains('cooling')), true, 'Čenichej dimmed');
  assert.ok(await page.evaluate(() => window.__h.g().sparkles.context.instructions.length > 0), 'sparkles');
  const d0 = g.d;
  await page.keyboard.down('ArrowLeft');
  await step(page, 60);
  g = await game(page);
  assert.ok(g.dazed && dist(g.d, d0) < 100, 'the loop, input ignored');
  await page.keyboard.up('ArrowLeft');
  await step(page, 240);
  g = await game(page);
  assert.equal(g.dazes, 1, 'held still on the finger: no second daze');
  assert.ok(g.target?.held, 'the finger steers by rule 4 after the daze');
  await page.mouse.up();
});
await check('keys: ↑ up the screen; ↑ + → (and W with them) along the ground\'s −y axis; S steers, never sniffs; a held key suspends the held pointer; a key press ends a latch', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 });
  await place(page, { x: 1600, y: 900 });
  await page.keyboard.down('ArrowUp');
  await step(page, 60);
  let g = await game(page);
  let sv = { x: (g.d.vx - g.d.vy) / Math.SQRT2, y: (g.d.vx + g.d.vy) / (2 * Math.SQRT2) };
  assert.ok(Math.abs(sv.x) < 1e-6 && sv.y < -120, `up the screen: ${JSON.stringify(sv)}`);
  assert.equal(g.facing, 'upRight', 'an edge keeps the old horizontal half');
  await page.keyboard.down('ArrowRight');
  await step(page, 60);
  g = await game(page);
  assert.ok(Math.abs(g.d.vx) < 1e-6 && g.d.vy < -255, `along −y: ${JSON.stringify(g.d)}`);
  await page.keyboard.down('KeyW'); // ↑ and W are one direction: still along −y
  await step(page, 30);
  g = await game(page);
  assert.ok(Math.abs(g.d.vx) < 1e-6 && g.d.vy < -255, `↑ + W + → along −y: ${JSON.stringify(g.d)}`);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.down('KeyS');
  await step(page, 30);
  g = await game(page);
  assert.ok(g.d.vx > 0 && g.d.vy > 0 && g.sniffs === 0, 'S: down the screen, no sniff');
  // A finger down, then a key: the key steers while held, the finger again after.
  const b = await bodyAt(page);
  await page.mouse.move(b.x - 300, b.y);
  await page.mouse.down();
  await step(page, 30);
  g = await game(page);
  assert.ok(g.d.vx > 0 && g.d.vy > 0, 'S held: the key wins over the finger');
  await page.keyboard.up('KeyS');
  await step(page, 60);
  g = await game(page);
  sv = { x: (g.d.vx - g.d.vy) / Math.SQRT2, y: (g.d.vx + g.d.vy) / (2 * Math.SQRT2) };
  assert.ok(sv.x < -200, `the finger again once the key is up: ${JSON.stringify(sv)}`);
  await page.mouse.up();
});
await check('Čenichej: Space sniffs once (the arrow from the body towards the nearest herb, warmer nearer; the button cooling); a repeat or a second press refused; the arrow starts outside the stay box for a herb straight up-screen', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 });
  await place(page, { x: 1600, y: 900 });
  await page.keyboard.press('Space');
  await step(page, 1);
  let g = await game(page);
  assert.equal(g.sniffs, 1);
  const arrow = await page.evaluate(() => {
    const h = window.__h.g();
    const herb = h.state.herbs.filter((x) => !x.found).sort((a, b) => Math.hypot(a.x - h.state.dragon.x, a.y - h.state.dragon.y) - Math.hypot(b.x - h.state.dragon.x, b.y - h.state.dragon.y))[0];
    const a = window.__h.scr(h.state.dragon.x, h.state.dragon.y);
    const b = window.__h.scr(herb.x, herb.y);
    const body = window.__h.scr(h.state.dragon.x, h.state.dragon.y, 48);
    return { want: Math.atan2(b.y - a.y, b.x - a.x), got: Math.atan2(h.arrowStart.y - body.y, h.arrowStart.x - body.x), drawn: h.arrow.context.instructions.length };
  });
  assert.ok(arrow.drawn > 0 && Math.abs(arrow.want - arrow.got) < 1e-6, JSON.stringify(arrow));
  assert.equal(await page.evaluate(() => document.querySelector('.mg-action').classList.contains('cooling')), true);
  await page.keyboard.press('Enter');
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', repeat: true })));
  await step(page, 1);
  assert.equal((await game(page)).sniffs, 1, 'refused while recharging; a repeat never sniffs');
  await step(page, 70);
  assert.equal(await page.evaluate(() => window.__h.g().arrow.context.instructions.length), 0, 'the arrow gone after sniff.show');
  // A herb straight up-screen.
  const start = await page.evaluate(() => {
    const g = window.__h.g();
    const s = g.state;
    const up = window.__h.gnd(0, -600);
    s.herbs.forEach((h, i) => { h.x = i ? -9999 : s.dragon.x + up.x; h.y = i ? -9999 : s.dragon.y + up.y; });
    s.sniffReadyAt = 0;
    g.sniffQueued = true;
    window.__h.step(1);
    const body = window.__h.scr(s.dragon.x, s.dragon.y, 48);
    return { dx: g.arrowStart.x - body.x, dy: g.arrowStart.y - body.y, top: g.stayBox[1] };
  });
  assert.ok(start.top < -45, `the art's hover box: its top ${-start.top} above the body, over the riders' heads`);
  assert.ok(Math.abs(start.dx) < 1e-6 && start.dy <= start.top - 9.99, `the arrow starts ${-start.dy} above the body (the box ${-start.top} + 10)`);
  // Warmer nearer: the colour at 300 is the near colour.
  const colours = await page.evaluate(() => {
    const g = window.__h.g();
    const s = g.state;
    const at = (d) => { s.herbs[0].x = s.dragon.x + d; s.herbs[0].y = s.dragon.y; s.sniffUntil = s.t + 1; window.__h.step(1); return g.arrow.context.instructions.find((i) => i.action === 'fill')?.data.style.color; };
    return [at(1600), at(250)];
  });
  assert.deepEqual(colours, [0x4a90ff, 0xff5a2a]);
});
await check('Čenichej button: a touch sniffs without steering; an assistive click (detail 0) sniffs; hidden under the skip menu and the result; its label from the scene; one line at 568×270', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 }, { spec: { labels: { action: 'Hledej' } } });
  assert.equal(await page.textContent('.mg-action'), 'Hledej');
  const box = await page.locator('.mg-action').boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await step(page, 1);
  let g = await game(page);
  assert.equal(g.sniffs, 1);
  assert.equal(g.target, null, 'the button\'s press never steers');
  await page.evaluate(() => { window.__h.g().state.sniffReadyAt = 0; document.querySelector('.mg-action').click(); });
  await step(page, 1);
  assert.equal((await game(page)).sniffs, 2, 'an assistive click');
  await page.click('.mg-skip-btn');
  assert.equal(await page.isVisible('.mg-action'), false, 'hidden under the skip menu');
  await page.click('.mg-skip-cancel');
  assert.equal(await page.isVisible('.mg-action'), true);
  await page.evaluate(() => { // a win: under the result too
    const g = window.__h.g();
    for (const h of g.state.herbs) { Object.assign(g.state.dragon, { x: h.x, y: h.y, vx: 0, vy: 0 }); g.update(1 / 60); }
    window.__h.step(80);
  });
  await result(page);
  assert.equal(await page.isVisible('.mg-action'), false, 'hidden under the result');
}, { hasTouch: true });
await check('Čenichej at 568×270: ≥ 56 CSS px, on one line, inside the window, apart from the pill (also 640×360, 844×390, 1280×720)', async (page) => {
  for (const [w, h] of [[568, 270], [640, 360], [844, 390], [1280, 720]]) {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    await runGame(page, {}, { live: true });
    await page.waitForTimeout(100);
    const r = await page.evaluate(() => {
      const b = document.querySelector('.mg-action');
      const rect = (el) => { const x = el.getBoundingClientRect(); return { l: x.left, r: x.right, t: x.top, b: x.bottom }; };
      return { button: rect(b), pill: rect(document.querySelector('.mg-instructions')), lines: Math.round(b.getBoundingClientRect().height / parseFloat(getComputedStyle(b).lineHeight || '20')), scroll: b.scrollWidth <= b.clientWidth };
    });
    const { button: b, pill: p } = r;
    assert.ok(b.b - b.t >= 56 && b.r - b.l >= 56, `${w}×${h}: ${JSON.stringify(b)}`);
    assert.ok(b.l >= 0 && b.t >= 0 && b.r <= w && b.b <= h, `${w}×${h}: outside`);
    assert.ok(r.scroll && b.b - b.t < 70, `${w}×${h}: wrapped or clipped`);
    assert.ok(p.r <= b.l || p.l >= b.r || p.b <= b.t || p.t >= b.b, `${w}×${h}: the pill overlaps the button ${JSON.stringify(r)}`);
  }
});
await check('the camera: the shadow centred under the HUD bar (also at the world\'s corners, unclamped); the dragon never under the bar; the dawn bar under the bar at its left', async (page) => {
  for (const [w, h] of [[568, 270], [1280, 720]]) {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    await runGame(page, { wisps: 0 });
    const bar = await page.evaluate(() => document.querySelector('.mg-topbar').getBoundingClientRect().toJSON());
    for (const p of [{ x: 1600, y: 900 }, { x: 70, y: 70 }, { x: 3130, y: 70 }, { x: 70, y: 1730 }]) {
      await place(page, p);
      const s = await shadowAt(page);
      assert.ok(Math.abs(s.x - w / 2) < 1 && Math.abs(s.y - (bar.bottom + h) / 2) < 1, `${w}×${h} at ${JSON.stringify(p)}: ${JSON.stringify(s)}`);
      const b = await bodyAt(page);
      // The art's top, CSS px (it follows from the centring above with room to spare: a regression guard).
      const top = await page.evaluate(() => window.__h.g().stayBox[1] * window.__h.g().view.scale);
      assert.ok(b.y + top > bar.bottom, `${w}×${h}: the dragon under the bar`);
    }
    const dawn = await page.evaluate(() => { const g = window.__h.g(); return { x: g.dawnBox.x * g.view.scale, y: g.dawnBox.y * g.view.scale, h: g.dawnBox.h * g.view.scale }; });
    assert.ok(dawn.y >= bar.bottom && Math.abs(dawn.x - bar.left) < 1 && dawn.h >= 8, `${w}×${h} dawn bar ${JSON.stringify(dawn)}`);
  }
  await page.setViewportSize({ width: 800, height: 1000 });
  await open(page);
  await runGame(page, {});
  assert.ok(await page.evaluate(() => window.__h.g().view.w >= 800 && window.__h.g().view.h >= 600));
});
/** The overlay drawn alone (the floor and the worlds hidden) and screenshot: its alpha as each pixel's brightness. */
async function overlayShot(page) {
  await page.evaluate(() => {
    const g = window.__h.g();
    for (const v of [g.floor, g.worldA, g.worldB, g.dawnBar, window.__vn.stage.layers.background]) v.visible = false;
    g.hole.tint = 0xffffff;
    g.rest.tint = 0xffffff;
    g.app.render();
  });
  return PNG.sync.read(await page.screenshot());
}
await check('the night: the light an ellipse twice as wide as tall round the shadow; 0.88 in the band, opaque beyond the glade range', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 });
  await place(page, { x: 1600, y: 900 });
  const s = await shadowAt(page);
  const { scale, cfg } = await game(page);
  const png = await overlayShot(page);
  const at = (x, y) => png.data[(Math.round(y) * png.width + Math.round(x)) * 4];
  // The edge where the overlay begins (brightness 128) along each axis.
  const edge = (dx, dy) => { for (let k = 0; k < 400; k += 1) if (at(s.x + dx * k, s.y + dy * k) > 128) return k; return null; };
  const rx = edge(1, 0);
  const ry = edge(0, 1);
  assert.ok(Math.abs(rx / ry - 2) < 0.1, `rx ${rx} ry ${ry}`);
  assert.ok(Math.abs(rx / scale - (cfg.lightRadius - 10)) < 8, `the light's radius ${rx / scale}`);
  const band = at(s.x + 300 * scale, s.y);
  const beyond = at(s.x + 450 * scale, s.y);
  assert.ok(Math.abs(band - 0.88 * 255) < 6 && beyond > 250, `band ${band}, beyond ${beyond}`);
});
await check('the glades at 568×270: a searched one shows nothing outside the light, an unsearched one its copy, ≥ 15 levels apart (at one distance, and near-searched against far-unsearched)', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 });
  const pairs = await page.evaluate(() => {
    const g = window.__h.g();
    const s = g.state;
    const cl = s.forest.clearings;
    // Two glades ≤ 700 apart: the dragon where both are at 350 (one searched), then where one is at 300 (searched) and the other at 385.
    const spot = (a, b, ra, rb) => {
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const x = (ra * ra - rb * rb + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(0, ra * ra - x * x));
      const ux = (b.x - a.x) / d;
      const uy = (b.y - a.y) / d;
      return { x: a.x + ux * x - uy * h, y: a.y + uy * x + ux * h };
    };
    const out = [];
    for (let i = 1; i < cl.length && out.length < 1; i += 1) {
      for (let j = 1; j < cl.length; j += 1) {
        const d = Math.hypot(cl[i].x - cl[j].x, cl[i].y - cl[j].y);
        if (i === j || d > 600 || d < 420) continue;
        out.push({ i, j, same: spot(cl[i], cl[j], 350, 350), apart: spot(cl[i], cl[j], 300, 385) });
        break;
      }
    }
    return out[0];
  });
  assert.ok(pairs, 'set-up: no glade pair');
  const lum = (png, p) => { const k = (Math.round(p.y) * png.width + Math.round(p.x)) * 4; return 0.2126 * png.data[k] + 0.7152 * png.data[k + 1] + 0.0722 * png.data[k + 2]; };
  for (const where of ['same', 'apart']) {
    await page.evaluate(([p, i]) => {
      const g = window.__h.g();
      const s = g.state;
      s.searched.clear();
      s.searched.add(i);
      for (const v of g.treeViews) v.visible = false; // the copies' centres themselves, not a crown in front
      Object.assign(s.dragon, { x: p.x, y: p.y, vx: 0, vy: 0 });
      g.update(1e-6);
      g.app.render();
    }, [pairs[where], pairs.i]);
    const png = PNG.sync.read(await page.screenshot());
    const ci = await page.evaluate((k) => { const c = window.__h.g().state.forest.clearings[k]; return window.__h.client(c.x, c.y); }, pairs.i);
    const cj = await page.evaluate((k) => { const c = window.__h.g().state.forest.clearings[k]; return window.__h.client(c.x, c.y); }, pairs.j);
    const [li, lj] = [lum(png, ci), lum(png, cj)];
    assert.ok(lj - li >= 15, `${where}: searched ${li.toFixed(1)}, unsearched ${lj.toFixed(1)}`);
  }
}, { viewport: { width: 568, height: 270 } });
await check('facing, fades: ↑ then ← turn the dragon (mirrored for the right-hand facings); the trees in front of it over the light fade to 0.35 and back; the dragon at 0.55 over a lit herb', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 });
  await place(page, { x: 1600, y: 900 });
  const facing = async () => page.evaluate(() => { const g = window.__h.g(); return [g.facing, g.dragonView.scale.x]; });
  assert.deepEqual(await facing(), ['downRight', -1]);
  await page.keyboard.down('ArrowUp');
  await step(page, 30);
  assert.deepEqual(await facing(), ['upRight', -1]);
  await page.keyboard.up('ArrowUp');
  await page.keyboard.down('ArrowLeft');
  await step(page, 30);
  assert.deepEqual(await facing(), ['upLeft', 1]);
  await page.keyboard.up('ArrowLeft');
  await step(page, 30);
  // The trees in front of the shadow whose box overlaps the light's: faded; then, moved away, back.
  const frontSet = () => page.evaluate(() => {
    const g = window.__h.g();
    const d = g.state.dragon;
    const s = window.__h.scr(d.x, d.y);
    const L = g.cfg.lightRadius;
    return g.trees.map((t, i) => {
      const p = window.__h.scr(t.x, t.y);
      return t.x + t.y > d.x + d.y && p.x - 55 < s.x + L && p.x + 55 > s.x - L && p.y - 150 < s.y + L / 2 && p.y > s.y - L / 2 ? i : -1;
    }).filter((i) => i >= 0);
  });
  const alphas = () => page.evaluate(() => window.__h.g().treeViews.map((v) => v.alpha));
  const front = await frontSet();
  let a = await alphas();
  assert.ok(front.length > 0 && front.every((i) => a[i] === 0.35), 'the front trees at 0.35');
  assert.ok(a.every((x, i) => front.includes(i) || x === 1), 'the others at 1');
  await place(page, { x: 2600, y: 300 });
  await step(page, 10);
  const now = await frontSet();
  a = await alphas();
  assert.ok(front.filter((i) => !now.includes(i)).every((i) => a[i] === 1), 'back to 1 after 0.15 s');
  // Bezzubka 50 game px down-screen of a lit herb: its sprite over her core.
  const alpha = await page.evaluate(() => {
    const g = window.__h.g();
    const h = g.state.herbs[0];
    const off = window.__h.gnd(0, 50);
    Object.assign(g.state.dragon, { x: h.x + off.x, y: h.y + off.y, vx: 0, vy: 0 });
    g.update(1e-6);
    const over = g.dragonView.alpha;
    Object.assign(g.state.dragon, { x: h.x + 2 * off.x + 100, y: h.y + 2 * off.y, vx: 0, vy: 0 });
    g.update(1e-6);
    return [over, g.dragonView.alpha, g.state.found];
  });
  assert.deepEqual(alpha, [0.55, 1, 0]);
});
await check('art: every picture its file; the dragon\'s front strip facing down, its back strip up, mirrored right, moonlight-tinted; 10 fps flying, 6 hovering, a turn keeps the cycle; the trees a mix of all eleven pictures', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 });
  await place(page, { x: 1600, y: 900 });
  const missing = await page.evaluate(() => Object.entries(window.__h.g().tex).filter(([, t]) => !t).map(([k]) => k));
  assert.deepEqual(missing, [], 'every picture loaded');
  const art = () => page.evaluate(() => {
    const g = window.__h.g();
    const s = g.dragonSprite;
    const set = ['down', 'up'].find((k) => g.dragonFrames[k].includes(s.texture)) ?? null;
    return { set, index: set && g.dragonFrames[set].indexOf(s.texture), flap: g.flapTime, tint: s.tint, flip: g.dragonView.scale.x, facing: g.facing, speed: Math.hypot(g.state.dragon.vx, g.state.dragon.vy) };
  });
  let a = await art();
  assert.deepEqual([a.set, a.facing, a.flip, a.tint], ['down', 'downRight', -1, 0xc4cce6]);
  await page.keyboard.down('ArrowRight');
  await step(page, 30); // up to speed
  const f0 = (await art()).flap;
  await step(page, 60);
  a = await art();
  assert.ok(Math.abs(a.flap - f0 - 10) < 0.05, `flying: ${(a.flap - f0).toFixed(2)} frames in 1 s, not 10`);
  assert.equal(a.index, Math.floor(a.flap) % 6, 'the frame by the flap');
  const beforeTurn = a.flap;
  await page.keyboard.down('ArrowUp');
  await step(page, 30);
  a = await art();
  assert.deepEqual([a.set, a.facing, a.flip, a.index], ['up', 'upRight', -1, Math.floor(a.flap) % 6], 'turned: the back strip');
  assert.ok(Math.abs(a.flap - beforeTurn - 5) < 0.05, `the cycle kept through the turn (${(a.flap - beforeTurn).toFixed(2)} frames in 0.5 s)`);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.down('ArrowLeft');
  await step(page, 40);
  a = await art();
  assert.deepEqual([a.set, a.facing, a.flip], ['up', 'upLeft', 1]);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.up('ArrowUp');
  await step(page, 120); // slows to a hover
  a = await art();
  assert.ok(a.speed < 1, `still flying at ${a.speed}`);
  await step(page, 60);
  const b = await art();
  assert.ok(Math.abs(b.flap - a.flap - 6) < 0.05, `hovering: ${(b.flap - a.flap).toFixed(2)} frames in 1 s, not 6`);
  const kinds = await page.evaluate(() => new Set(window.__h.g().treeViews.map((v) => v.texture)).size);
  assert.equal(kinds, 11, 'the trees a mix of all eleven pictures');
});

await check('art: the boxes: the art\'s core box fades her over a herb behind the riders\' heads, not under the wing; on Těžká a light-edge glint inside the art\'s hover box still snaps; a press on the riders\' heads on a wisp\'s glow latches and dazes', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 });
  await place(page, { x: 1600, y: 900 });
  // The art's boxes (D52): a lit herb 22 game px above the body (behind the riders' heads, outside the placeholder's core)
  // fades the dragon; on Těžká a press on a glint at the light's edge, inside the art's hover box, snaps to its herb.
  const fade = await page.evaluate(() => {
    const g = window.__h.g();
    const s = g.state;
    const up = window.__h.gnd(0, -(48 + 22)); // a screen offset up from the shadow, on the ground
    s.herbs.forEach((h, i) => { h.found = false; h.x = i ? -9999 : s.dragon.x + up.x; h.y = i ? -9999 : s.dragon.y + up.y; });
    Object.assign(s.dragon, { vx: 0, vy: 0 });
    g.update(1e-6);
    return [g.dragonView.alpha, g.stayBox[1]];
  });
  assert.ok(fade[0] === 0.55 && fade[1] < -45, `the art's core box (top ${fade[1]}): the herb behind the riders' heads fades the dragon`);
  const beside = await page.evaluate(() => {
    const g = window.__h.g();
    const s = g.state;
    const o = window.__h.gnd(55, -(48 + 22)); // under the wing: 55 across, the herb's 40 px clear of the core's ±30
    Object.assign(s.herbs[0], { x: s.dragon.x + o.x, y: s.dragon.y + o.y });
    g.update(1e-6);
    return g.dragonView.alpha;
  });
  assert.equal(beside, 1, 'a herb under the wing (outside the core, inside the hover box) doesn\'t fade her');
  await open(page);
  await runGame(page, { wisps: 0 }, { level: 'hard' });
  // The herb's screen offset from the shadow (the glint 20 above it, the body 48 above the shadow): its glint at (0, −45),
  // (40, −42) and (60, −38.5) from the body, each herb ~146 ground px away, just outside the light (145).
  for (const [sx, sy] of [[0, -73], [40, -70], [60, -66.5]]) {
    const h = await page.evaluate(([x, y]) => {
      const g = window.__h.g();
      const s = g.state;
      g.target = null;
      const o = window.__h.gnd(x, y);
      s.herbs.forEach((hh, i) => { hh.found = false; hh.x = i ? -9999 : s.dragon.x + o.x; hh.y = i ? -9999 : s.dragon.y + o.y; });
      Object.assign(s.dragon, { vx: 0, vy: 0 });
      g.update(1e-6);
      return { x: s.herbs[0].x, y: s.herbs[0].y, box: g.stayBox };
    }, [sx, sy]);
    const [x0, y0, x1, y1] = h.box; // the glint (sx, sy + 28) from the body: in the art's hover box, not the placeholder's
    assert.ok(sx >= x0 && sx <= x1 && sy + 28 >= y0 && sy + 28 <= y1 && sy + 28 < -35, `(${sx}, ${sy + 28}) in the art's box only`);
    const glint = await clientOf(page, h, 20);
    await page.mouse.move(glint.x, glint.y);
    await page.mouse.down();
    await step(page, 1);
    const g = await game(page);
    await page.mouse.up();
    assert.deepEqual([g.target?.x, g.target?.y], [h.x, h.y], `Těžká: the light-edge glint at (${sx}, ${sy + 28}) snaps`);
  }
  // The other side of that rule (D52, kept on purpose): a press on the riders' heads, inside the art's hover box and outside
  // the placeholder's, on a wisp's glow (drawn over the dragon) latches it and dazes her.
  await open(page);
  await runGame(page, {}, { level: 'normal' });
  await page.evaluate(() => {
    const g = window.__h.g();
    const s = g.state;
    s.cfg = { ...s.cfg, wispDriftSpeed: 0, wispDrift: 0 };
    const p = window.__h.gnd(0, -70); // the glow 22 above its wisp, the body 48 above the shadow: the glow at (0, −44)
    s.forest.clearings[s.wisps[0].clearing] = { ...s.forest.clearings[s.wisps[0].clearing], x: s.dragon.x + p.x, y: s.dragon.y + p.y };
    window.__h.step(1);
  });
  const heads = await bodyAt(page);
  const sc = (await game(page)).scale;
  await page.mouse.move(heads.x, heads.y - 40 * sc);
  await page.mouse.down();
  await step(page, 1);
  const latched = (await game(page)).pointer?.latch?.kind;
  await step(page, 120);
  const dazes = (await game(page)).dazes;
  await page.mouse.up();
  assert.deepEqual([latched, dazes >= 1], ['wisp', true], 'a press on the riders\' heads on a wisp\'s glow latches it (rule 3) and dazes her');
});

await check('art missing: every picture a 404 → the placeholders (the vector dragon untinted with its own hover box, the flat floor), the round plays; one strip off, or a strip of another size → the vector dragon too', async (page) => {
  await page.route('**/minigames/herb-search/**', (route) => route.fulfill({ status: 404, body: '' }));
  await open(page);
  await runGame(page, { wisps: 0 });
  const r = await page.evaluate(() => {
    const g = window.__h.g();
    return { loaded: Object.values(g.tex).filter(Boolean).length, sprite: Boolean(g.dragonSprite), tiled: 'tileScale' in g.floor, trees: g.treeViews.length, tint: g.dragonView.children[0].tint, stay: g.stayBox };
  });
  assert.deepEqual([r.loaded, r.sprite, r.tiled, r.tint], [0, false, false, 0xffffff]);
  assert.deepEqual(r.stay, [-60, -35, 60, 35], 'the placeholder\'s own hover box');
  assert.ok(r.trees > 500);
  await page.keyboard.down('ArrowRight');
  await step(page, 60);
  await page.keyboard.up('ArrowRight');
  assert.ok((await game(page)).t > 0.9, 'the round plays');
  await page.unroute('**/minigames/herb-search/**');
  await open(page); // a fresh page
  await runGame(page, { wisps: 0, assets: { dragonBack: null } });
  assert.equal(await page.evaluate(() => Boolean(window.__h.g().dragonSprite)), false, 'one strip off: the placeholder');
  await open(page);
  await runGame(page, { wisps: 0, assets: { dragonBack: 'assets/minigames/herb-search/tree1.png' } }); // loads, another size
  const odd = await page.evaluate(() => { const g = window.__h.g(); return [Boolean(g.tex.dragonBack), Boolean(g.dragonSprite)]; });
  assert.deepEqual(odd, [true, false], 'a strip of another size: the placeholder');
});

await check('pauses: while the skip menu is open no time passes, a canvas press sets no target, Space queues no sniff', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 }, { live: true });
  await page.click('.mg-skip-btn');
  await page.waitForTimeout(100);
  const t0 = (await game(page)).t;
  await page.mouse.click(200, 300);
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  let g = await game(page);
  assert.equal(g.t, t0);
  assert.equal(g.pointer, null);
  await page.click('.mg-skip-cancel');
  await page.waitForTimeout(150);
  g = await game(page);
  assert.ok(g.t > t0 && g.sniffs === 0 && g.target === null);
});
await check('pauses: in portrait on a touch device no time passes; a touch then sets no target', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 }, { live: true });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(200);
  const t0 = (await game(page)).t;
  await page.touchscreen.tap(100, 300);
  await page.waitForTimeout(300);
  const g = await game(page);
  assert.equal(g.t, t0);
  assert.equal(g.pointer, null);
}, { viewport: { width: 640, height: 360 }, hasTouch: true });
await check('pointers: finger A, then B takes over, A lifts: B still steers; a pointer whose up never comes (blur, visibilitychange, lostpointercapture) stops steering, a new one steers; contextmenu prevented; a moving touch never cancelled', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 });
  await place(page, { x: 1600, y: 900 });
  const cdp = await page.context().newCDPSession(page);
  const b = await bodyAt(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id]) => ({ x, y, id })) });
  await page.evaluate(() => { window.__cancels = 0; window.__h.g().app.canvas.addEventListener('pointercancel', () => { window.__cancels += 1; }); });
  await touch('touchStart', [[b.x - 200, b.y, 1]]);
  await step(page, 2);
  await touch('touchStart', [[b.x - 200, b.y, 1], [b.x + 200, b.y, 2]]);
  await step(page, 2);
  await touch('touchEnd', [[b.x - 200, b.y, 1]]); // finger A lifts
  await step(page, 30);
  let g = await game(page);
  let sv = { x: (g.d.vx - g.d.vy) / Math.SQRT2 };
  assert.ok(g.pointer && sv.x > 100, `B steers right: ${JSON.stringify(sv)}`);
  // A moving touch: the target moves, the pointer is never cancelled (touch-action: none).
  const before = g.target;
  await touch('touchMove', [[b.x + 150, b.y + 120, 2]]);
  await step(page, 2);
  g = await game(page);
  assert.ok(g.pointer && dist(g.target, before) > 20, 'the target follows the moving finger');
  assert.equal(await page.evaluate(() => window.__cancels), 0, 'no pointercancel');
  await touch('touchEnd', []);
  for (const drop of ['blur', 'visibilitychange', 'lostpointercapture']) {
    await page.mouse.move(b.x + 250, b.y);
    await page.mouse.down();
    await step(page, 2);
    await page.evaluate((type) => {
      const g = window.__h.g();
      if (type === 'blur') window.dispatchEvent(new Event('blur'));
      else if (type === 'visibilitychange') document.dispatchEvent(new Event('visibilitychange'));
      else g.app.canvas.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: g.pointer.id }));
    }, drop);
    g = await game(page);
    assert.equal(g.pointer, null, `${drop}: dropped`);
    assert.equal(g.target?.held, false, `${drop}: its target kept, released`);
    await page.mouse.up();
  }
  const prevented = await page.evaluate(() => {
    const e = new MouseEvent('contextmenu', { cancelable: true, bubbles: true });
    window.__h.g().app.canvas.dispatchEvent(e);
    return e.defaultPrevented;
  });
  assert.equal(prevented, true);
}, { hasTouch: true });
await check('keys: ← pressed during a daze and held flies the dragon left once the daze ends', async (page) => {
  await open(page);
  await runGame(page, { wisps: 1 });
  await page.evaluate(() => { // the dragon on the wisp (its drift stopped): dazed on the next step
    const g = window.__h.g();
    g.state.cfg = { ...g.state.cfg, wispDriftSpeed: 0 };
    const w = g.state.wisps[0];
    Object.assign(g.state.dragon, { x: w.x, y: w.y, vx: 0, vy: 0 });
    window.__h.step(1);
  });
  let g = await game(page);
  assert.ok(g.dazed, 'set-up: dazed');
  await page.keyboard.down('ArrowLeft');
  await step(page, 30);
  assert.ok((await game(page)).dazed, 'still dazed');
  await step(page, 120); // the daze (1.6 s) over, the key still held
  g = await game(page);
  const sv = { x: (g.d.vx - g.d.vy) / Math.SQRT2, y: (g.d.vx + g.d.vy) / (2 * Math.SQRT2) };
  assert.ok(!g.dazed && sv.x < -200 && Math.abs(sv.y) < 2, `flies left after the daze: ${JSON.stringify(sv)}`);
  await page.keyboard.up('ArrowLeft');
});
await check('keys: an arrow first seen as a repeat steers; blur with a key held stops it; Alt+arrow ignored', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 });
  await place(page, { x: 1600, y: 900 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, autoRepeat: true });
  await step(page, 30);
  let g = await game(page);
  assert.ok(g.d.vx > 100, 'a repeat steers');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await step(page, 60);
  g = await game(page);
  assert.ok(Math.hypot(g.d.vx, g.d.vy) < 5, 'stopped after the blur');
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  await page.keyboard.down('Alt');
  await page.keyboard.down('ArrowLeft');
  await step(page, 30);
  g = await game(page);
  assert.ok(Math.hypot(g.d.vx, g.d.vy) < 5, 'Alt+← ignored');
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.up('Alt');
});
await check('the end: a find ("Třezalka: 1 z 3"), the third → Vítězství! with "Nalezeno: 3 z 3"; dawn → the rose fade, then "Svítá…" with "Nalezeno: 1 z 3"', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 });
  const findOne = (i) => page.evaluate((k) => {
    const g = window.__h.g();
    const h = g.state.herbs[k];
    Object.assign(g.state.dragon, { x: h.x, y: h.y, vx: 0, vy: 0 });
    window.__h.step(1);
  }, i);
  await findOne(0);
  assert.equal(await page.textContent('.mg-score'), 'Třezalka: 1 z 3');
  await findOne(1);
  await findOne(2);
  assert.equal((await game(page)).outcome, 'victory');
  await step(page, 80);
  await result(page);
  assert.equal(await page.textContent('.mg-result-title'), 'Vítězství!');
  assert.equal(await page.textContent('.mg-result-hits'), 'Nalezeno: 3 z 3');
  await page.waitForTimeout(600);
  await page.click('.mg-result-continue');
  assert.equal(await page.evaluate(() => window.__outcome), 'victory');
  await runGame(page, { wisps: 0 });
  await findOne(0);
  await page.evaluate(() => { const g = window.__h.g(); g.state.t = g.cfg.time - 0.05; window.__h.step(4); });
  let g = await game(page);
  assert.equal(g.outcome, 'failure');
  await step(page, 50);
  const fade = await page.evaluate(() => window.__h.g().nightFilter?.alpha);
  assert.ok(fade < 0.7 && fade > 0.15, `the overlay fading: ${fade}`);
  await step(page, 70);
  await result(page);
  assert.equal(await page.textContent('.mg-result-title'), 'Svítá…');
  assert.equal(await page.textContent('.mg-result-hits'), 'Nalezeno: 1 z 3');
});
await check('sounds (D54): a sniff, a find, a daze and the dawn each play their own file once', async (page) => {
  await open(page);
  await page.evaluate(() => {
    window.__plays = {};
    const play = window.Howl.prototype.play;
    window.Howl.prototype.play = function (...args) {
      const src = String(this._src);
      if (src.includes('herb-search/sfx/')) window.__plays[src.split('/').pop()] = (window.__plays[src.split('/').pop()] ?? 0) + 1;
      return play.apply(this, args);
    };
  });
  await runGame(page, { wisps: 1 });
  await page.waitForFunction(() => Object.values(window.Howler._howls).filter((h) => String(h._src).includes('herb-search/sfx/') && h.state() === 'loaded').length === 4, null, { timeout: 10000 });
  await place(page, { x: 1600, y: 900 });
  await page.keyboard.press('Space');
  await step(page, 1);
  await page.evaluate(() => { const g = window.__h.g(); const h = g.state.herbs[0]; Object.assign(g.state.dragon, { x: h.x, y: h.y, vx: 0, vy: 0 }); window.__h.step(1); });
  await page.evaluate(() => { const g = window.__h.g(); const w = g.state.wisps[0]; Object.assign(g.state.dragon, { x: w.x, y: w.y, vx: 0, vy: 0 }); window.__h.step(1); });
  const g = await game(page);
  assert.deepEqual([g.sniffs, g.found, g.dazes], [1, 1, 1], 'the events');
  await page.evaluate(() => { const s = window.__h.g().state; s.t = s.cfg.time - 0.02; window.__h.step(3); });
  assert.equal((await game(page)).outcome, 'failure');
  assert.deepEqual(await page.evaluate(() => window.__plays), { 'sniff.mp3': 1, 'found.mp3': 1, 'daze.mp3': 1, 'dawn.mp3': 1 });
});
await check('the lights: a glint shows inside glintRange, not beyond; a herb\'s own sprite only in the light; the pill hidden after the first input', async (page) => {
  await open(page);
  await runGame(page, { wisps: 0 });
  assert.equal(await page.isVisible('.mg-instructions'), true);
  const views = await page.evaluate(() => {
    const g = window.__h.g();
    const h = g.state.herbs[0];
    const L = Math.hypot(1600 - h.x, 900 - h.y);
    const at = (d) => { // towards the world's centre: never against its edge
      Object.assign(g.state.dragon, { x: h.x + ((1600 - h.x) / L) * d, y: h.y + ((900 - h.y) / L) * d, vx: 0, vy: 0 });
      g.update(1e-6);
      return [g.glintViews[0].alpha, g.herbViews[0].alpha];
    };
    return [at(100), at(300), at(g.cfg.glintRange + 5)];
  });
  assert.deepEqual(views[0], [1, 1]);
  assert.ok(views[1][0] > 0 && views[1][1] === 0, JSON.stringify(views));
  assert.deepEqual(views[2], [0, 0]);
  await page.keyboard.press('ArrowLeft');
  await step(page, 1);
  assert.equal(await page.isVisible('.mg-instructions'), false);
});
await check('D24: a throw in a tick ends the round as lost', async (page) => {
  await open(page);
  await runGame(page, {}, { live: true });
  await page.evaluate(() => { window.__h.g().drawWisps = () => { throw new Error('test'); }; });
  await result(page);
  await page.waitForTimeout(600);
  await page.click('.mg-result-continue');
  assert.equal(await page.evaluate(() => window.__outcome), 'failure');
}, { allowErrors: /Minigame error/ });
await check('a skip while loading leaves no ticker listener and no listener of the game', async (page) => {
  const held = [];
  let released = false;
  await page.route('**/held-floor.png', (route) => { if (released) route.continue(); else held.push(route); });
  await open(page);
  const cdp = await page.context().newCDPSession(page);
  const scripts = new Map();
  cdp.on('Debugger.scriptParsed', (s) => scripts.set(s.scriptId, s.url));
  await cdp.send('Debugger.enable');
  const listeners = async () => {
    const out = [];
    for (const expression of ['window', 'document', "document.querySelector('#pixi-host canvas')"]) {
      const { result: r } = await cdp.send('Runtime.evaluate', { expression });
      const { listeners: list } = await cdp.send('DOMDebugger.getEventListeners', { objectId: r.objectId });
      for (const l of list) if ((scripts.get(l.scriptId) ?? '').includes('herbSearch')) out.push(`${expression} ${l.type}`);
    }
    return out;
  };
  await page.evaluate(() => {
    document.querySelector('#pt-panel').hidden = true;
    const registry = window.__vn.minigames.registry;
    const entry = registry.get('herbSearch');
    registry.set('herbSearch', { ...entry, factory: (context) => {
      const g = (window.__skipped = entry.factory(context));
      const start = g.start.bind(g);
      g.start = () => (window.__started = start());
      return g;
    } });
    window.__outcome = window.__vn.minigames.run({ type: 'herbSearch', allowSkip: true, config: { assets: { floor: 'held-floor.png' } } });
  });
  for (let i = 0; i < 100 && held.length === 0; i += 1) await page.waitForTimeout(50);
  assert.ok(held.length > 0, 'set-up: the floor never requested');
  await page.click('.mg-skip-btn');
  await page.click('.mg-skip-win');
  assert.equal(await page.evaluate(() => window.__outcome), 'victory');
  released = true;
  for (const route of held.splice(0)) await route.fulfill({ status: 404 });
  await page.evaluate(() => Promise.resolve(window.__started).catch(() => {}));
  await page.waitForTimeout(300);
  assert.deepEqual(await listeners(), [], 'listeners left by the skipped game');
  // The game's own tick, not a count: the page adds its background's effects tick whenever that picture arrives (on
  // the live site often after the round has started).
  assert.equal(await page.evaluate(() => {
    let n = 0;
    for (let l = window.__vn.stage.app.ticker._head.next; l; l = l.next) if (l._fn === window.__skipped.tick) n += 1;
    return n;
  }), 0, 'a ticker listener left');
  assert.equal(await page.evaluate(() => document.querySelector('.mg-action')), null, 'no button');
});

await browser.close();
process.exit(failures ? 1 : 0);
