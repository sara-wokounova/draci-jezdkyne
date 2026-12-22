// Fail-before for tests/browser/herb.test.mjs's (and herbStory.test.mjs's) guards (D50–D52): a copy of the working
// tree, served by its own Vite; each mutation is applied to the copy, the check it is for (ONLY=<its name>) run against
// that server, and the file restored. Every mutation must make its check fail; a control run of the same checks on the
// unchanged copy must pass. The runner is tests/mutate/ditchBrowser.mutate.mjs's, copied (issues.md: one shared runner
// once the ditch's revision has landed).
//   node tests/mutate/herbBrowser.mutate.mjs [part of a mutation name]      (PORT: the copy's server, default 5391)
// The copy lives in the system temp folder, or MUTATE_TMP (never inside the project; its node_modules is a link to the
// project's), and is removed at the end. Needs the installed Chrome. Slow (each check opens Chrome): ~15 minutes.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { REPO, copyFolder } from './runMutations.mjs';

const PORT = Number(process.env.PORT ?? 5391);
const PT = 'src/playtest.js';
const GAME = 'src/engine/minigames/herbSearch.js';
const HERB = 'tests/browser/herb.test.mjs';
const STORY = 'tests/browser/herbStory.test.mjs';
const MUTATIONS = [ // [the check it is for (part of its name), file, text, replacement, its test (default herb.test.mjs)]
  ['pauses: while the skip menu', GAME, 'if ((this.touch && height > width) || this.hud.skipMenuOpen()) {', 'if (this.touch && height > width) {'],
  ['pauses: in portrait', GAME, 'if ((this.touch && height > width) || this.hud.skipMenuOpen()) {', 'if (this.hud.skipMenuOpen()) {'],
  ['a skip while loading', GAME, '    if (this.finished) return; // skipped while loading\n', ''],
  ['steering: a held finger flies', GAME, '    this.applyHeld();\n    return { target: this.target, held: this.target?.held === true };', '    return { target: this.target, held: this.target?.held === true };'],
  ['steering: a finger held on the dragon', GAME, '    if (this.inStay(w)) {\n      this.target = null;', '    if (false) {\n      this.target = null;'],
  ['the camera', GAME, '    const c = screenOf(this.cameraGround());', '    const g0 = this.cameraGround();\n    const c = screenOf({ x: Math.max(500, Math.min(2700, g0.x)), y: Math.max(500, Math.min(1300, g0.y)) });'],
  ['the camera', GAME, 'left: (this.hud.coveredLeft() - rect.left) / this.view.scale', 'left: 0'],
  ['snaps: a finger held and slid', GAME, '    const herb = this.litHerbAt(w);\n    if (herb) {', '    const herb = null;\n    if (herb) {'],
  ['snaps: a tap 18 CSS', GAME, '      if (light) p.latch = { ...light, at: { x: p.x, y: p.y } };', ''],
  ['wisps: a tap on a wisp', GAME, "      if (p?.latch?.kind === 'wisp') p.latch = null;", ''],
  ['keys: ↑ up the screen', GAME, 'return sx || sy ? { x: sx + sy, y: sy - sx } : null;', 'return sx || sy ? { x: sx, y: sy } : null;'],
  ['keys: ↑ up the screen', GAME, '    if (this.keys.size) {\n      this.target = null;\n      return { dir };\n    }', '    if (this.keys.size && !this.pointer) {\n      this.target = null;\n      return { dir };\n    }'],
  ['pointers:', GAME, '  onPointerUp(event) {\n    if (!this.pointer || event.pointerId !== this.pointer.id) return;', '  onPointerUp(event) {\n    if (!this.pointer) return;'],
  ['pointers:', GAME, '    this.keys.clear();\n    if (this.pointer) this.release();', '    this.keys.clear();'],
  // the canvas allowing a pan (Pixi 8 sets touch-action: none itself, main.css too: a canvas that lost both)
  ['pointers:', GAME, '    const canvas = this.app.canvas;\n', "    const canvas = this.app.canvas;\n    canvas.style.touchAction = 'auto';\n"],
  ['Čenichej button: a touch', 'src/engine/minigames/minigameHud.js', "button.addEventListener('click', (event) => { if (event.detail === 0) onPress(); });", ''],
  ['Čenichej button: a touch', 'src/styles/main.css', '.mg-skip-menu:not(.hidden) ~ .mg-action,', '.nothing ~ .mg-action,'],
  ['Čenichej button: a touch', 'src/styles/main.css', '.mg-result:not(.hidden) ~ .mg-action {', '.nothing ~ .mg-action {'],
  ['Čenichej at 568', 'src/styles/main.css', '.minigame-hud:has(.mg-action) .mg-instructions {', '.minigame-hud:has(.nothing) .mg-instructions {'],
  ['facing, fades', GAME, '      const goal = front ? TREE_FADE.alpha : 1;', '      const goal = 1;'],
  ['facing, fades', GAME, "    this.dragonView.scale.x = this.facing.endsWith('Right') ? -1 : 1;", '    this.dragonView.scale.x = 1;'],
  ['the night', GAME, '    this.hole.height = 2 * hh;', '    this.hole.height = 2 * hw;'],
  ['the glades at 568', GAME, '      this.copyViews[i].alpha = R.gladeAlpha(state, i);', '      this.copyViews[i].alpha = state.searched.has(i) && i ? 0.3 : R.gladeAlpha(state, i);'],
  ['the lights', GAME, '      const light = h.found ? 0 : R.lightAlpha(cfg, R.dist(h, d));', '      const light = h.found ? 0 : 1;'],
  ['Čenichej: Space', GAME, '    const start = this.stayExit(u) + ARROW.gap;', '    const start = 30;'],
  ['D24', GAME, "      console.error('Minigame error — ending the round.', error);\n      this.complete('failure');", "      console.error('Minigame error — ending the round.', error);"],
  ['page: a dragged slider', PT, '    beforeRound: writeUrl, // the address bar right before the round', '    // the address bar right before the round'],
  ['floors: across a level change', PT, "  GAME.floors?.(); // every page's floors hook (the třezalka's depend on its speed, which a level change keeps)\n", ''],
  // On the lose screen the round's quiet end (keys held or mashed extend it) protects what D45's rule did before.
  ['the quiet end with ← held', GAME, "    document.addEventListener('keydown', this.onAnyInput, true);\n", '', STORY],
  ['the end of a lost round waits for quiet', GAME, "    document.addEventListener('pointerdown', this.onAnyInput, true);\n", '', STORY],
  ["D45's Back rule after a win", 'src/engine/startVisualNovel.js', '    input.holdBackUntilQuiet();', '    void input;', STORY],
  ['keys: ↑ up the screen', GAME, 'KeyW: UP,', 'KeyW: [0, -1],'],
  ['keys: ← pressed during a daze', GAME, '    const dir = keyDirection([...this.keys]);', '    const dir = R.dazed(this.state) ? (this.keys.clear(), null) : keyDirection([...this.keys]);'],
  // the art (D52)
  ['art: every picture', GAME, '      this.dragonSprite.tint = DRAGON_TINT;\n', ''],
  ['art: every picture', GAME, '(hovering ? R.DRAGON_ART.hoverFps : R.DRAGON_ART.fps)', 'R.DRAGON_ART.fps'],
  ['art: every picture', GAME, "this.dragonFrames[this.facing.startsWith('up') ? 'up' : 'down']", 'this.dragonFrames.down'],
  ['art: every picture', 'src/engine/minigames/herbRules.js', 'const variant = Math.floor(r() * TREE.variants);', 'const variant = Math.floor(r() * 4);'],
  ['art missing', GAME, 'if (fits(front) && fits(back)) {', 'if (fits(front)) {'],
  ['steering: a finger held on the dragon', GAME, 'this.stayBox = stay;', 'this.stayBox = DRAGON.stay;'],
  ['art: the boxes', GAME, '!this.inStay(w, DRAGON.stay)) {', '!this.inStay(w)) {'],
  ['art missing', GAME, 'const fits = (t) => t?.width === frames * cell[0] && t.height === cell[1];', 'const fits = (t) => Boolean(t);'],
  ['art missing', GAME, '    this.stayBox = DRAGON.stay;', '    this.stayBox = R.DRAGON_ART.stay;'],
  ['art: the boxes', GAME, 'this.coreBox = [DRAGON.core[0], stay[1], DRAGON.core[2], stay[3]];', 'this.coreBox = DRAGON.core;'],
  ['art: the boxes', GAME, 'this.coreBox = [DRAGON.core[0], stay[1], DRAGON.core[2], stay[3]];', 'this.coreBox = stay;'],
  ['art: the boxes', GAME, '      if (light) p.latch = { ...light, at: { x: p.x, y: p.y } };', "      if (light && (light.kind !== 'wisp' || !this.inStay(w))) p.latch = { ...light, at: { x: p.x, y: p.y } };"],
  ['art: every picture', GAME, "this.flapTime += (t - (this.flapAt ?? t))", "if (this.lastSet !== this.facing.slice(0, 2)) { this.flapTime = 0; this.lastSet = this.facing.slice(0, 2); }\n    this.flapTime += (t - (this.flapAt ?? t))"],
  ['Čenichej: Space sniffs once', GAME, 'this.stayBox = stay;', 'this.stayBox = [-60, -45, 60, 40];'],
];

const PORT_URL = `http://localhost:${PORT}/`;
const answers = async () => { try { return (await fetch(PORT_URL)).ok; } catch { return false; } };
// Another server on PORT would be tested instead of the copy (every mutation then looks missed): refuse.
if (await answers()) throw new Error(`something already answers on ${PORT_URL}: set PORT to a free port`);
const COPY = copyFolder('herb-browser-mutate'); // never inside the project (runMutations.mjs's guard)
const only = process.argv[2];
const chosen = MUTATIONS.filter(([name]) => !only || name.includes(only));
// A check's verdict, unless Ctrl+C came meanwhile: it reaches the check too (which then exits 130 through playwright's own
// handler, or is killed), so the verdict is judged by this process's own listener, given a moment to run after the check.
const runCheck = async (name, test = HERB) => {
  let result;
  try {
    const out = execFileSync(process.execPath, [`${REPO}/${test}`, PORT_URL], { env: { ...process.env, ONLY: name }, encoding: 'utf8', timeout: 300000 });
    result = { ran: /^ok /m.test(out), passed: true };
  } catch (error) {
    result = { ran: /^FAIL /m.test(`${error.stdout}`), passed: false };
  }
  await new Promise((r) => setTimeout(r, 100));
  if (stopping) throw new Error('interrupted (Ctrl+C)'); // no verdict; finally stops the server and removes the copy
  return result;
};
let missed = 0;
let vite = null;
// Ctrl+C: no server left listening on PORT, no copy left in the temp folder.
let stopping = false; // Ctrl+C: no further check against the killed server
process.on('SIGINT', () => {
  stopping = true;
  vite?.kill();
  setTimeout(() => {
    fs.rmSync(COPY, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    process.exit(130);
  }, 500);
});
try {
  // The working tree's files the pages need (tracked and new: the game's source, its assets, the two pages), its own
  // Vite cache.
  const SERVED = /^(src\/|public\/|playtest\/|index\.html$|playtest\.html$|vite\.config\.js$|package\.json$)/;
  const files = execFileSync('git', ['-C', REPO, 'ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' })
    .split('\n').filter((f) => SERVED.test(f) && fs.existsSync(`${REPO}/${f}`));
  for (const f of files) {
    fs.mkdirSync(path.dirname(`${COPY}/${f}`), { recursive: true });
    fs.writeFileSync(`${COPY}/${f}`, fs.readFileSync(`${REPO}/${f}`));
  }
  fs.symlinkSync(`${REPO}/node_modules`, `${COPY}/node_modules`, 'junction');
  const config = fs.readFileSync(`${COPY}/vite.config.js`, 'utf8');
  if (!config.includes('defineConfig({')) throw new Error('vite.config.js: no "defineConfig({" for the copy\'s own cache (the repo\'s would be shared)');
  fs.writeFileSync(`${COPY}/vite.config.js`, config.replace('defineConfig({', "defineConfig({ cacheDir: '.vite-cache',"));
  vite = spawn(process.execPath, [`${REPO}/node_modules/vite/bin/vite.js`, '--port', String(PORT), '--strictPort'], { cwd: COPY, stdio: 'ignore' });
  for (let i = 0; i < 60 && !(await answers()); i += 1) await new Promise((r) => setTimeout(r, 500)); // the server's up
  for (const [name, test] of new Map(chosen.map(([n, , , , t]) => [n, t]))) { // control: each check passes on the unchanged copy
    if (stopping) break;
    const r = await runCheck(name, test);
    if (!r.ran || !r.passed) { console.log(`CONTROL FAILED ${name}`); missed += 1; }
  }
  if (!missed && !stopping) console.log('control passes');
  for (const [name, file, from, to, test] of chosen) {
    if (stopping) break;
    const original = fs.readFileSync(`${COPY}/${file}`, 'utf8').replaceAll('\r\n', '\n');
    if (!original.includes(from)) { console.log(`ANCHOR ${name}: ${from.slice(0, 60)}`); missed += 1; continue; }
    fs.writeFileSync(`${COPY}/${file}`, original.replace(from, () => to));
    await new Promise((r) => setTimeout(r, 800)); // the dev server sees the change
    const r = await runCheck(name, test);
    console.log(`${!r.ran ? 'NO CHECK' : r.passed ? 'MISSED' : 'caught'} ${name} :: ${to.slice(0, 50).replaceAll('\n', ' ')}`);
    if (r.passed || !r.ran) missed += 1;
    fs.writeFileSync(`${COPY}/${file}`, original);
  }
} finally {
  vite?.kill();
  await new Promise((r) => setTimeout(r, 500));
  // With its link to node_modules (rmSync removes the link, not its target); retried while Windows still holds a file.
  fs.rmSync(COPY, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
process.exit(missed ? 1 : 0);
