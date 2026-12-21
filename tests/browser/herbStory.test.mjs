// The night search in the story (D51): a2_noc's choices → the minigame (a2_noc_hledani, night_forest on) → the win
// (a2_noc_trezalka: amulet) or, with no result dialog, the lose screen (a2_noc_prohra: a retry, or giving the night up
// → a2_noc_rano, noc_prohra); the vědma's warm welcome after a night given up (vedma_vitani), Back, reloads, and D45's
// Back rule on this game's lose screen. The game itself: tests/browser/herb.test.mjs.
//   node tests/browser/herbStory.test.mjs <base url>   (ONLY=<part of a check name>; base url default http://localhost:5173/)
// Needs a running server (npm run dev, npm run preview, or the live site) and the installed Chrome. Each check seeds a
// save (by default on a2_noc's last line, its memory with the scene's own changes) and routes act2a.json to give the
// round a fixed forest.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const base = process.argv[2] ?? 'http://localhost:5173/';
const ONLY = process.env.ONLY;
const SAVE_KEY = 'vn:draci-jezdkyne-z-vlpu:autosave2';
const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
let failures = 0;
const NIGHT = { sona: 1, les_sona: 1, slib: 1, noc: 1, pul: 3 };

async function check(name, fn, { viewport = { width: 1280, height: 720 }, memory = NIGHT, at = ['a2_noc', 5], allowErrors,
  history = [{ sceneId: 'a2_kam', line: 2, memory: { sona: 1, les_sona: 1, slib: 1, pul: 2 } }] } = {}) {
  if (ONLY && !name.includes(ONLY)) return;
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico') && !(allowErrors && allowErrors.test(m.text()))) errors.push(m.text());
  });
  const save = {
    currentSceneId: at[0], currentLine: at[1], memory, history, readSceneIds: [], endings: [],
    settings: { musicVolume: 75, effectsVolume: 75, autoRead: false, difficulty: 'normal' },
  };
  await page.addInitScript(([key, value]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem(key, value);
    sessionStorage.setItem('seeded', '1');
  }, [SAVE_KEY, JSON.stringify(save)]);
  await page.route('**/story/act2a.json', async (route) => {
    const response = await route.fetch();
    const part = await response.json();
    const game = part.scenes.find((s) => s.id === 'a2_noc_hledani'); // (absent before D50: the checks fail)
    if (game) game.minigame.config = { seed: 1, wisps: 0 };
    await route.fulfill({ response, json: part });
  });
  try {
    await page.goto(base);
    await page.waitForSelector('#menu-start:not([disabled])');
    await page.click('#menu-start');
    await page.waitForTimeout(600); // the 500 ms the story waits after the menu closes (D27)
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
const where = (page) => page.evaluate(() => ({ scene: window.__vn.sceneId, line: window.__vn.line, memory: { ...window.__vn.memory } }));
const tap = (page) => page.mouse.click(page.viewportSize().width / 2, page.viewportSize().height * 0.3);
const waitScene = (page, id, timeout = 20000) => page.waitForFunction((s) => window.__vn.sceneId === s, id, { timeout });
const choiceTexts = (page) => page.$$eval('#choice-panel:not(.hidden) .choice-button', (b) => b.map((x) => x.textContent));
async function pick(page, text) {
  await page.waitForFunction(() => !document.querySelector('#choice-panel').classList.contains('waiting'));
  await page.locator('#choice-panel .choice-button', { hasText: text }).click();
}
const round = (page) => page.waitForFunction(() => window.__vn?.minigames?.activeGame?.offset);
/** Taps on, recording the scene and line shown, until the scene `until` (or a choice). */
async function tapThrough(page, until) {
  const shown = [];
  for (let i = 0; i < 30; i += 1) {
    const w = await where(page);
    if (w.scene === until) break;
    shown.push(`${w.scene}:${w.line}`);
    await tap(page);
    await page.waitForFunction(([l, s]) => window.__vn.line !== l || window.__vn.sceneId !== s, [w.line, w.scene]);
    await page.waitForTimeout(50);
  }
  return shown;
}
/** The round won: the dragon moved onto each herb. */
const win = (page) => page.evaluate(() => {
  const g = window.__vn.minigames.activeGame;
  for (const h of g.state.herbs) { Object.assign(g.state.dragon, { x: h.x, y: h.y, vx: 0, vy: 0 }); g.update(1 / 60); }
});
/** The round lost: its clock set just under dawn. */
const lose = (page) => page.evaluate(() => { const g = window.__vn.minigames.activeGame; g.state.t = g.cfg.time - 0.05; });
async function toLoseScreen(page) {
  await pick(page, 'Bažině se vyhneme');
  await round(page);
  await lose(page);
  await waitScene(page, 'a2_noc_prohra');
}

await check('story: a2_noc\'s choice 2 → the game (its title, night_forest playing on); choice 1 → the mud scene → the game', async (page) => {
  assert.deepEqual(await choiceTexts(page), ['1. K těm světlům nad bažinou!', '2. Bažině se vyhneme. Hledat po pasekách!']);
  const track = await page.evaluate(() => window.__vn.audio.currentKey);
  await pick(page, 'Bažině se vyhneme');
  await round(page);
  assert.equal(await page.textContent('.mg-title'), 'Stříbrná třezalka');
  assert.equal(await page.evaluate(() => window.__vn.sceneId), 'a2_noc_hledani');
  assert.deepEqual([track, await page.evaluate(() => window.__vn.audio.currentKey)], ['night_forest', 'night_forest']);
});
await check('story: choice 1 → a2_noc_bludicky\'s five lines → the game', async (page) => {
  await pick(page, 'K těm světlům');
  await waitScene(page, 'a2_noc_bludicky');
  const shown = await tapThrough(page, 'a2_noc_hledani');
  assert.deepEqual(shown, ['a2_noc_bludicky:0', 'a2_noc_bludicky:1', 'a2_noc_bludicky:2', 'a2_noc_bludicky:3', 'a2_noc_bludicky:4']);
  await round(page);
});
await check('story: a win → Vítězství! → a2_noc_trezalka with amulet; skip → Vyhrát too', async (page) => {
  await pick(page, 'Bažině se vyhneme');
  await round(page);
  await win(page);
  await page.waitForSelector('.mg-result:not(.hidden)', { timeout: 20000 });
  assert.equal(await page.textContent('.mg-result-hits'), 'Nalezeno: 3 z 3');
  await page.waitForTimeout(600);
  await page.click('.mg-result-continue');
  await waitScene(page, 'a2_noc_trezalka');
  assert.equal((await where(page)).memory.amulet, 1);
  assert.match(await page.textContent('#dialogue-text'), /^Třetí snítka/);
});
await check('story: a loss goes on without a dialog to the lose screen (no line, two centred choices); a key held through the end picks nothing; retry → the game', async (page) => {
  await pick(page, 'Bažině se vyhneme');
  await round(page);
  // A key and a finger (steering at the screen's middle, where the choices come) held through the round's end.
  const { width: w, height: h } = page.viewportSize();
  await page.mouse.move(w / 2, h / 2);
  await page.mouse.down();
  await page.keyboard.down('Digit1');
  await lose(page);
  await waitScene(page, 'a2_noc_prohra');
  await page.waitForTimeout(800);
  await page.keyboard.up('Digit1');
  await page.mouse.up();
  await page.waitForTimeout(200);
  assert.equal(await page.isVisible('.mg-result'), false);
  assert.equal(await page.isVisible('#dialogue-panel'), false, 'no dialogue box');
  assert.deepEqual(await choiceTexts(page), ['1. Zkusit to znovu.', '2. Draci už nemůžou. Soňa hledá dál pěšky.']);
  assert.equal((await where(page)).scene, 'a2_noc_prohra', 'the held key picked nothing');
  await pick(page, 'Zkusit to znovu.');
  await round(page);
  assert.equal(await page.evaluate(() => window.__vn.sceneId), 'a2_noc_hledani');
});
await check('story: giving the night up → a2_noc_rano (Soňa, then no sprite) → day 2\'s sleep line → the hejkal → the hub: no amulet, noc_prohra, pul 3; Back from a2_noc_rano onto the lose screen clears it', async (page) => {
  await toLoseScreen(page);
  await pick(page, 'Draci už nemůžou');
  await waitScene(page, 'a2_noc_rano');
  let w = await where(page);
  assert.deepEqual([w.memory.noc_prohra, w.memory.amulet ?? 0, w.memory.pul], [1, 0, 3]);
  assert.equal(await page.evaluate(() => window.__vn.audio.currentKey), 'night_forest');
  assert.match(await page.textContent('#dialogue-text'), /^Leťte domů na hradiště/);
  await page.click('#back-button');
  await waitScene(page, 'a2_noc_prohra');
  assert.equal((await where(page)).memory.noc_prohra ?? 0, 0, 'Back undid the give-up');
  await page.waitForTimeout(600);
  await pick(page, 'Draci už nemůžou');
  await waitScene(page, 'a2_noc_rano');
  await tap(page);
  await page.waitForFunction(() => window.__vn.line === 1);
  assert.equal(await page.evaluate(() => window.__vn.stage.layers.characters.children.length), 0, 'no sprite while the girls fly off');
  await tap(page);
  await waitScene(page, 'a2_rano2');
  assert.match(await page.textContent('#dialogue-text'), /spaly jezdkyně i draci až do poledne/);
  await tapThrough(page, 'a2_kam');
  w = await where(page);
  assert.deepEqual([w.scene, w.memory.pul, w.memory.amulet ?? 0, w.memory.noc_prohra], ['a2_kam', 3, 0, 1]);
});
await check('story: after a night given up, "Za vědmou" → vedma_vitani 0, 1, 2 (the warm welcome) → vedma_01 line 4; Back from it onto vedma_vitani line 2', async (page) => {
  await pick(page, 'Za vědmou na hradiště');
  await waitScene(page, 'vedma_vitani');
  const shown = await tapThrough(page, 'vedma_01');
  assert.deepEqual(shown, ['vedma_vitani:0', 'vedma_vitani:1', 'vedma_vitani:2']);
  assert.equal((await where(page)).line, 4);
  assert.match(await page.textContent('#dialogue-text'), /^Hledáme zrzavou ženu/);
  await page.click('#back-button');
  await page.waitForFunction(() => window.__vn.sceneId === 'vedma_vitani' && window.__vn.line === 2);
}, { at: ['a2_kam', 3], memory: { ...NIGHT, noc_prohra: 1, rano2: 1, haj_znam: 1 }, history: [] });
await check('story: after a won night, "Za vědmou" → vedma_01 line 0 then 1 (the amulets), vedma_vitani passed through; Back from line 0 onto the hub', async (page) => {
  await pick(page, 'Za vědmou na hradiště');
  await waitScene(page, 'vedma_01');
  assert.equal((await where(page)).line, 0);
  await tap(page);
  await page.waitForFunction(() => window.__vn.line === 1);
  assert.match(await page.textContent('#dialogue-text'), /Ty amulety poznám/);
  await page.click('#back-button');
  await page.waitForFunction(() => window.__vn.line === 0);
  await page.click('#back-button');
  await waitScene(page, 'a2_kam');
}, { at: ['a2_kam', 3], memory: { ...NIGHT, amulet: 1, rano2: 1, haj_znam: 1 }, history: [] });
await check('story: skip → Prohrát → the lose screen; a reload there stays; a reload in the game plays it again', async (page) => {
  await pick(page, 'Bažině se vyhneme');
  await round(page);
  await page.click('.mg-skip-btn');
  await page.click('.mg-skip-lose');
  await waitScene(page, 'a2_noc_prohra');
  await page.reload();
  await page.waitForSelector('#menu-start:not([disabled])');
  await page.click('#menu-start');
  await waitScene(page, 'a2_noc_prohra');
  await page.waitForTimeout(600);
  await pick(page, 'Zkusit to znovu.');
  await round(page);
  await page.reload();
  await page.waitForSelector('#menu-start:not([disabled])');
  await page.click('#menu-start');
  await round(page);
});
for (const [vw, vh] of [[568, 270], [640, 360]]) {
  await check(`story at ${vw}×${vh}: the lose screen's two choices inside the window`, async (page) => {
    await toLoseScreen(page);
    const boxes = await page.$$eval('#choice-panel .choice-button', (b) => b.map((x) => x.getBoundingClientRect().toJSON()));
    assert.equal(boxes.length, 2);
    for (const b of boxes) assert.ok(b.top >= 0 && b.bottom <= vh && b.left >= 0 && b.right <= vw, JSON.stringify(b));
  }, { viewport: { width: vw, height: vh } });
}
await check('D45\'s Back rule after a win: ← held through the win and Pokračovat never steps Back from a2_noc_trezalka; one press after 600 ms of quiet goes Back', async (page) => {
  await pick(page, 'Bažině se vyhneme');
  await round(page);
  const cdp = await page.context().newCDPSession(page);
  const key = (type, autoRepeat = false) => cdp.send('Input.dispatchKeyEvent', { type, key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, autoRepeat });
  await key('rawKeyDown');
  await win(page);
  await page.waitForSelector('.mg-result:not(.hidden)', { timeout: 20000 });
  await page.waitForTimeout(600);
  await page.click('.mg-result-continue');
  await waitScene(page, 'a2_noc_trezalka');
  for (let i = 0; i < 30; i += 1) { await key('rawKeyDown', true); await page.waitForTimeout(50); }
  await key('keyUp');
  assert.equal((await where(page)).scene, 'a2_noc_trezalka', 'held ← walked Back after the win');
  await page.waitForTimeout(650);
  await key('rawKeyDown');
  await key('keyUp');
  await page.waitForFunction(() => window.__vn.sceneId !== 'a2_noc_trezalka');
  assert.equal((await where(page)).scene, 'a2_noc', 'one quiet press goes Back');
});
await check('the end of a lost round waits for quiet: taps every 0.7 s through the dawn keep the round; 1.5 s after the last, the lose screen, no choice picked', async (page) => {
  await pick(page, 'Bažině se vyhneme');
  await round(page);
  await lose(page);
  const { width: w, height: h } = page.viewportSize();
  // Taps every 0.7 s until the round's own clock is 2 s past the dawn's 1.8 s hold (a slow frame rate stretches it).
  const roundTime = () => page.evaluate(() => { const g = window.__vn.minigames.activeGame; return g ? g.state.t - g.state.decidedAt : null; });
  for (let i = 0; i < 40; i += 1) {
    await page.mouse.click(w / 2, h / 2);
    await page.waitForTimeout(700);
    assert.equal((await where(page)).scene, 'a2_noc_hledani', `the round ended at tap ${i + 1}`);
    if ((await roundTime()) > 3.8) break;
  }
  assert.ok((await roundTime()) > 3.8, 'set-up: the round\'s clock never passed the hold');
  await waitScene(page, 'a2_noc_prohra');
  await page.waitForTimeout(800);
  assert.equal((await where(page)).scene, 'a2_noc_prohra', 'a choice picked');
});
await check('the quiet end with ← held, then mashed and held, through a loss: never a step Back (the keys keep the round open); one quiet press then goes Back', async (page) => {
  await pick(page, 'Bažině se vyhneme');
  await round(page);
  const cdp = await page.context().newCDPSession(page);
  const key = (type, autoRepeat = false) => cdp.send('Input.dispatchKeyEvent', { type, key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, autoRepeat });
  await key('rawKeyDown');
  await lose(page);
  for (let i = 0; i < 40; i += 1) { await key('rawKeyDown', true); await page.waitForTimeout(50); }
  await key('keyUp');
  for (let i = 0; i < 8; i += 1) { await key('rawKeyDown'); await key('keyUp'); await page.waitForTimeout(200); }
  await key('rawKeyDown');
  for (let i = 0; i < 20; i += 1) { await key('rawKeyDown', true); await page.waitForTimeout(50); }
  await key('keyUp');
  assert.equal((await where(page)).scene, 'a2_noc_hledani', 'the round still waits for quiet');
  await waitScene(page, 'a2_noc_prohra');
  await page.waitForTimeout(1000);
  assert.equal((await where(page)).scene, 'a2_noc_prohra', 'held or mashed ← walked Back');
  await key('rawKeyDown');
  await key('keyUp');
  await page.waitForFunction(() => window.__vn.sceneId !== 'a2_noc_prohra');
  assert.equal((await where(page)).scene, 'a2_noc', 'one quiet press goes Back');
});

await browser.close();
process.exit(failures ? 1 : 0);
