// The fail-before runners' shared part (D42, D45): copies the files a test needs into a folder of its own, outside the
// project, breaks one thing at a time there and runs the test on the copy; every mutation must make it fail (a control
// run without a mutation must pass, and so must a mutation marked `pass`: a guard against a test that fails anything).
// The copy lives in the system temp folder, or MUTATE_TMP (never inside the project; its node_modules and any `links`
// folder the tests only read are links to the project's, and no file under them is copied or mutated), and is removed
// at the end, also after a Ctrl+C.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

export const REPO = path.resolve(fileURLToPath(new URL('../..', import.meta.url))).replaceAll('\\', '/');

/** A fresh folder of its own for a copy (never one that happens to be there already), in the system temp folder or
 *  MUTATE_TMP. The copy is deleted again and again: never inside the project. Checked on the path as given before
 *  anything is created, then on the real paths (links, junctions and short names resolved). Exits on a refusal. */
export function copyFolder(prefix) {
  const isInside = (from, to) => {
    const rel = path.relative(from, to);
    return rel === '' || (!path.isAbsolute(rel) && rel.split(/[\\/]/)[0] !== '..');
  };
  const refuse = (where) => {
    console.log(`refusing to put the copy inside the project: ${where}`);
    process.exit(1);
  };
  const BASE = path.resolve(process.env.MUTATE_TMP ?? os.tmpdir());
  if (isInside(REPO, BASE)) refuse(BASE);
  fs.mkdirSync(BASE, { recursive: true });
  const realBase = fs.realpathSync.native(BASE);
  if (isInside(fs.realpathSync.native(REPO), realBase)) refuse(realBase);
  return fs.mkdtempSync(path.join(realBase, `${prefix}-`)).replaceAll('\\', '/');
}

/**
 * @param {object} options
 * @param {string} options.prefix the copy folder's name prefix
 * @param {string[]} options.files repo-relative files to copy
 * @param {string[]} [options.links] repo-relative folders the tests only read (art): linked into the copy, not copied
 * @param {string | string[]} options.test the repo-relative test (or tests: a mutation must make one of them fail, the
 *   control passes them all), each run as `node <copy>/<test> <copy>`
 * @param {object} [options.env] extra environment for the test
 * @param {Array} options.mutations [name, file, from, to] (a text replaced once) or [name, file, (text) => text],
 *   optionally followed by { pass: true } for a control that must still pass, or { expect: 'the start of a check name' }:
 *   caught only when that check fails too (where another check fails first, as a hand copy against its source); the check
 *   must be in the first of `test` to fail (the tests after it don't run)
 */
export function runMutations({ prefix, files, links = [], test, env = {}, mutations }) {
  const tests = [test].flat();
  // Nothing is ever written under a linked folder (a write there would land in the repo through the junction).
  const norm = (f) => { // the same spelling for any path to one file (backslashes, ./, case on Windows)
    const p = path.posix.normalize(f.replaceAll('\\', '/')).replace(/\/+$/, '');
    return process.platform === 'win32' ? p.toLowerCase() : p;
  };
  const linked = (f) => links.map(norm).some((dir) => norm(f) === dir || norm(f).startsWith(`${dir}/`));
  for (const f of [...files, ...tests, ...mutations.map(([, file]) => file)]) {
    if (linked(f)) throw new Error(`${f}: under a linked folder (${links.join(', ')}), so it can't be copied or mutated`);
  }
  const COPY = copyFolder(prefix); // removed again at the end
  // Ctrl+C reaches this process and the test child alike. Without a listener node would exit at once, skipping finally;
  // with one (it never runs: everything here is synchronous) it carries on, run() sees the child killed and throws, and
  // finally removes the copy and its links. A Ctrl+C in the few ms between two tests kills no child: press it again.
  process.on('SIGINT', () => {});
  const only = process.argv[2];
  let missed = 0;
  const control = () => {
    fs.rmSync(COPY, { recursive: true, force: true });
    for (const f of [...files, ...tests]) {
      fs.mkdirSync(`${COPY}/${f.replace(/\/[^/]+$/, '')}`, { recursive: true });
      fs.copyFileSync(`${REPO}/${f}`, `${COPY}/${f}`);
    }
    for (const dir of ['node_modules', ...links]) {
      fs.mkdirSync(path.dirname(`${COPY}/${dir}`), { recursive: true });
      fs.symlinkSync(`${REPO}/${dir}`, `${COPY}/${dir}`, 'junction');
    }
  };
  let lastOutput = '';
  const run = () => tests.every((one) => {
    try {
      // A run takes a few seconds; a mutation that hangs the test counts as caught (it doesn't pass) after 5 minutes.
      execFileSync(process.execPath, [`${COPY}/${one}`, COPY],
        { env: { ...process.env, ...env }, stdio: 'pipe', timeout: 5 * 60 * 1000 });
      return true;
    } catch (error) {
      // Ctrl+C reaches the test too (the console's group): an interrupt, not a caught mutation. The throw ends the run
      // through finally, which removes the copy and its links.
      if (error.signal === 'SIGINT' || error.status === 0xc000013a) throw new Error('interrupted (Ctrl+C)');
      lastOutput = `${error.code === 'ETIMEDOUT' ? 'TIMED OUT\n' : ''}${error.stdout ?? ''}${error.stderr ?? ''}`;
      return false;
    }
  });
  try {
    control();
    if (!run()) {
      // A module the test needs and the copy lacks (the files list) shows up here.
      console.log(`CONTROL FAILED (the test fails on the unchanged copy):\n${lastOutput}`);
      missed = 1;
    } else {
      console.log('control passes');
      for (const mutation of mutations) {
        const [name, file] = mutation;
        const fn = typeof mutation[2] === 'function' ? mutation[2] : null;
        const options = (fn ? mutation[3] : mutation[4]) ?? {};
        const pass = options.pass === true;
        if (only && !name.includes(only)) continue;
        control();
        const text = fs.readFileSync(`${COPY}/${file}`, 'utf8').replaceAll('\r\n', '\n');
        const changed = fn ? fn(text) : text.includes(mutation[2]) ? text.replace(mutation[2], () => mutation[3]) : null;
        if (changed === null || changed === text) { console.log(`ANCHOR ${name}`); missed += 1; continue; }
        fs.writeFileSync(`${COPY}/${file}`, changed);
        let passed = run();
        const escaped = options.expect?.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`); // matched as the name's start
        if (!passed && options.expect && !new RegExp(`^FAIL ${escaped}`, 'm').test(lastOutput)) {
          const failed = (lastOutput.match(/^FAIL .*/gm) ?? []).join('; ') || 'no FAIL line';
          console.log(`caught by another check, not "${options.expect}" (${failed}): ${name}`);
          passed = true; // counted as missed below
        }
        console.log(`${pass ? (passed ? 'passes' : 'CONTROL FAILED') : (passed ? 'MISSED' : 'caught')} ${name}`);
        if (passed !== pass) {
          if (pass) console.log(lastOutput);
          missed += 1;
        }
      }
    }
  } finally {
    fs.rmSync(COPY, { recursive: true, force: true }); // with its links (rmSync removes a link, not its target)
  }
  process.exit(missed ? 1 : 0);
}
