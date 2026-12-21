// Fail-before for tests/browser/ditch.test.mjs's guards (D47): a copy of the working tree, served by its own Vite;
// each mutation is applied to the copy, the check it is for (ONLY=<its name>) run against that server, and the file
// restored. Every mutation must make its check fail; a control run of the same checks on the unchanged copy must pass.
//   node tests/mutate/ditchBrowser.mutate.mjs [part of a mutation name]      (PORT: the copy's server, default 5390)
// The copy lives in the system temp folder, or MUTATE_TMP (never inside the project; its node_modules is a link to the
// project's), and is removed at the end. Needs the installed Chrome. Slow (each check opens Chrome): ~15 minutes.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { REPO, copyFolder } from './runMutations.mjs';

const PORT = Number(process.env.PORT ?? 5390);
const PT = 'src/playtest.js';
const GAME = 'src/engine/minigames/ditchDig.js';
const MUTATIONS = [ // [the check it is for (part of its name), file, text, replacement]
  ['D24 in start', GAME, '    } catch (error) {\n      this.rememberWon = true;\n      throw error;\n    }', '    } catch (error) {\n      throw error;\n    }'],
  ['keys: each arrow', GAME, " || event.ctrlKey || event.metaKey || event.altKey) return;", ") return;"],
  ['a right and a middle', GAME, "if (event.button !== 0 || event.ctrlKey) return;", "if (event.button !== 0) return;"],
  ['the víla art', GAME, "      if (this.art.vila.happy) {", "      if (false) {"],
  ['the víla art', GAME, '      view.scale.set(vila.h / texture.height);', '      view.scale.set((vila.h / texture.height) * 0.9);'],
  // the art (step B)
  ['the art dragon Bezzubka', GAME, '          view.anchor.set(ax / art.tex[frame].width, ay / art.tex[frame].height);\n', ''],
  ['the art dragon Běska', GAME, "    const launch = hasAct ? 'act4' : 'fly0';", "    const launch = 'fly0';"],
  ['the art dragon Bezzubka', GAME, '    view.scale.set(length / strip.width);', '    view.scale.set((length / strip.width) * 1.2);'],
  ['the art dragon Buřinoha', GAME, ': new Sprite();', ': new Sprite(art.tex.fly0);'],
  ['inside one tick', GAME, "      this.hud.skipBtn?.addEventListener('click', this.skipOpened);\n", ''],
  ['the art dragons at 568', GAME, '    const above = art.d4.y - art.box[2];', '    const above = 0;'],
  ['the bloom swap', GAME, '      const pic = R.picture(kind, variant);', "      const pic = R.picture(kind === 'bloom' ? 'iris' : kind, variant);"],
  ['every sprite missing', GAME, '        obstacle.addChild(text);\n', ''],
  ['the tiles:', GAME, '      const pic = this.art.objects[kind][1];', '      const pic = this.art.objects[kind][0];'],
  ['flings the stump', GAME, '      this.effects.push({ view, at: this.t, until: this.t + STUMP_SECONDS, fling: true });', '      this.effects.push({ view, at: this.t, until: this.t + STUMP_SECONDS });'],
  ['every sprite missing', GAME, '    else this.effectLands(act); // Buřinoha, or a shot strip that failed: the effect lands at once', '    else void 0;'],
  ['a U-turn ditch', GAME, "    const pts = [{ x: -s, y: (ditch[0][0] + 0.5) * 100 }, ...ditch.map(([r, c]) => ({ x: (c + 0.5) * 100, y: (r + 0.5) * 100 }))];", "    const pts = [{ x: -s, y: (ditch[0][0] + 0.5) * 100 }, ...ditch.map(([r, c]) => ({ x: (c + 0.5) * 100, y: (r + 0.5) * 100 }))].filter((p, i, a) => i < 3 || i > a.length - 2);"],
  ['tick the effect lands', GAME, "    const queue = this.queue;\n    this.queue = [];", "    this.advanceActs(dt);\n    const queue = this.queue;\n    this.queue = [];"],
  ['water run', 'src/engine/minigames/ditchRules.js', 'Math.min(cfg.waterSeconds, WATER_MAX_SECONDS / steps)', 'cfg.waterSeconds'],
  ['Zasypat: greyed', GAME, "this.undoView.alpha = !dropped && this.undoable.value ? 1 : 0.45;", "this.undoView.alpha = this.undoable.value ? 1 : 0.45;"],
  ['marker moves', GAME, "    if (!this.state.ditch.length && this.marker.shown) this.marker.row = result.row;", ""],
  ['the tiles:', GAME, "      if (result.spent !== undefined) this.pulses.tiles[result.spent] = this.t;", ""],
  ["bubble's text", GAME, "      text.resolution = scale;", ""],
  ['dragonSpeed 1800', GAME, "if (g.u > -R.LAYOUT.strip && g.u < this.L.cols + R.LAYOUT.strip && g.v > 0 && g.v < this.L.rows) {", "if (true) {"],
  ['draw order', GAME, "this.objects, this.vila, this.dragonLayer, this.effectLayer, this.bubble", "this.objects, this.vila, this.effectLayer, this.dragonLayer, this.bubble"],
  ['the start guard', GAME, '    const passes = this.guardPasses(performance.now()); // every keydown moves the start guard on', '    const passes = KEYS.includes(event.key) ? this.guardPasses(performance.now()) : true; //'],
  ['the start guard', GAME, "    if (this.guardClosed && now - this.quietSince < TAP_GUARD_MS) {", "    if (false) {"],
  ['the skip menu', GAME, "      this.guardClosed = true;\n      this.quietSince = performance.now();\n    }\n    this.t += dt;", "    }\n    this.t += dt;"],
  ['a reload on the win', GAME, "      this.play('won');", "      this.play('won');\n      this.remember({ seed: this.meadow.seed, key: this.key, won: true, ended: true });"],
  ['a reload after a loss', GAME, "  R.writeMemory(getStorage, memory);", "  void getStorage;"],
  ['floors: trapLo=3', PT, '      if (event.isTrusted) {', '      if (true) {'],
  ['floors: a mouse drag', PT, '        if (!GAME.field) updateLink();', ''],
  ['floors: a mouse drag', PT, "      if (lastOutcome === 'victory') pageSeed = randomSeed();\n      writeUrl();", "      if (lastOutcome === 'victory') pageSeed = randomSeed();"],
  ['floors: trapLo=3', PT, "  inputs[key].value = String(value);\n  shows[key]();", "  inputs[key].value = String(value);"],
  ['a win:', PT, "      if (lastOutcome === 'victory') pageSeed = randomSeed();\n      writeUrl();", "      writeUrl();\n      if (lastOutcome === 'victory') pageSeed = randomSeed();"],
  ['the gap:', 'src/engine/minigames/ditchRules.js', 'return !!gap && tap.t < gap.until', 'return false && tap.t < gap.until'],
  ['a double tap 150 ms', 'src/engine/minigames/ditchRules.js', 'return !!gap && tap.t < gap.until', 'return false && tap.t < gap.until'],
  ['a dragon\'s act', GAME, "    return this.guardClosed || this.hold !== null || this.state.outcome !== null;", "    return this.guardClosed || this.state.outcome !== null;"],
  ['the portrait pause', GAME, "      this.guardClosed = true;\n      this.quietSince = performance.now();\n    }\n    this.t += dt;", "    }\n    this.t += dt;"],
  ['no instructions pill', GAME, "    this.hud.hideInstructions(); // before anything is painted", "    await new Promise((r) => setTimeout(r, 100)); this.hud.hideInstructions(); //"],
  ['undo:', GAME, "    if (ts - this.lastUndoTs < R.UNDO_GAP_MS) return;", "    if (false) return;"],
  ['a right and a middle', GAME, 'if (event.button !== 0 || event.ctrlKey) return;', 'if (event.ctrlKey) return;'],
  ['the vector dragon', GAME, "      if (act.fresh) { // its first frame is drawn where it appears (all of it outside the field)\n        act.fresh = false;\n        continue;\n      }\n", ""],
  ['keys: no marker', GAME, "      if (!marker.shown) {\n        marker.shown = true;\n        marker.row = this.meadow.markerRow;\n      } else if (key === 'ArrowRight') {", "      marker.shown = true;\n      if (key === 'ArrowRight') {"],
];

const PORT_URL = `http://localhost:${PORT}/`;
const answers = async () => { try { return (await fetch(PORT_URL)).ok; } catch { return false; } };
// Another server on PORT would be tested instead of the copy (every mutation then looks missed): refuse.
if (await answers()) throw new Error(`something already answers on ${PORT_URL}: set PORT to a free port`);
const COPY = copyFolder('ditch-browser-mutate'); // never inside the project (runMutations.mjs's guard)
const only = process.argv[2];
const chosen = MUTATIONS.filter(([name]) => !only || name.includes(only));
// A check's verdict, unless Ctrl+C came meanwhile: it reaches the check too (which then exits 130 through playwright's own
// handler, or is killed), so the verdict is judged by this process's own listener, given a moment to run after the check.
const runCheck = async (name) => {
  let result;
  try {
    const out = execFileSync(process.execPath, [`${REPO}/tests/browser/ditch.test.mjs`, PORT_URL], { env: { ...process.env, ONLY: name }, encoding: 'utf8', timeout: 300000 });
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
  for (const name of new Set(chosen.map(([n]) => n))) { // control: each check passes on the unchanged copy
    if (stopping) break;
    const r = await runCheck(name);
    if (!r.ran || !r.passed) { console.log(`CONTROL FAILED ${name}`); missed += 1; }
  }
  if (!missed && !stopping) console.log('control passes');
  for (const [name, file, from, to] of chosen) {
    if (stopping) break;
    const original = fs.readFileSync(`${COPY}/${file}`, 'utf8').replaceAll('\r\n', '\n');
    if (!original.includes(from)) { console.log(`ANCHOR ${name}: ${from.slice(0, 60)}`); missed += 1; continue; }
    fs.writeFileSync(`${COPY}/${file}`, original.replace(from, () => to));
    await new Promise((r) => setTimeout(r, 800)); // the dev server sees the change
    const r = await runCheck(name);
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
