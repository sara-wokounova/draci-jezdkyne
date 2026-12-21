// The víly's ditch's sprites (D47): each Runway original in art/minigames/vily-ditch/ cropped to its alpha box
// (alpha > 8) and scaled with ffmpeg's lanczos, RGBA PNG, into public/assets/minigames/vily-ditch/: the objects 288 px
// wide, the víla 380 tall, each dragon's fly 0 384 wide. Then the edits (the blooming irises, the happy víla, each
// dragon's frames 1–4): each lined up on its still's original by a pinned scale and offset (found on a part that doesn't
// move: the leaves, her dress, the rider and the saddle) and drawn at its still's scale, cropped either to its own alpha
// box (a bloom's flowers, a dragon's lowered wings or open jaws reach outside the still's box) or to the still's exact
// box (the happy víla: she doesn't shift when she turns happy).
// Needs ffmpeg.
//   node scripts/cropDitchSprites.mjs
// It prints each deployed picture's entry in the shape OBJECTS and DEFAULTS.dragons' frames take in ditchRules.js (and
// the víla's size for VILA_ASPECT), to copy in by hand; tests/ditchRules.test.mjs checks the copies against manifest()
// (the same numbers from these tables and the originals) and against the deployed files.
// Re-rolling a picture: its original in art/, its row here, this script run, its output copied in, then npm test and the
// browser art checks. A re-rolled still makes stale its edits (made again from it), its PARTS rectangle and its
// hand-measured points (an object's anchor; a dragon's anchor and launch points); an edit's fit comes from a scratch
// search on its still's part (as D43's: scale and offset minimising the colour difference; the node test rejects a fit
// that a scale 1 % off or an offset 2 px off beats, it doesn't search for one). The mutation runner's anchors
// (tests/mutate/ditchRules.mutate.mjs) name some pictures' values: a re-roll of those updates them. A new víla aspect also moves VILA_MAX (its node check and workflow.md).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const ART = path.join(ROOT, 'art/minigames/vily-ditch');
const OUT = path.join(ROOT, 'public/assets/minigames/vily-ditch');

const OBJECT_WIDTH = 288;
const VILA_HEIGHT = 380;
export const FLY0_WIDTH = 384;
// Each object picture: its anchor (original px: the cell's centre, the middle of the iris's base or of a footprint as
// wide as the art: a quarter of its width above its bottom) and its drawn width as a share of the tile width W (the
// plan's sizes, capped so the art stays within ±W/2 across, 0.5 W above and W/4 below its anchor).
const OBJECT_PICTURES = [
  ['iris_1.png', [1028, 1566], 0.64],
  ['iris_2.png', [1032, 1530], 0.67],
  ['iris_3.png', [1035, 1554], 0.73],
  ['brushwood_1.png', [966, 1022], 0.95],
  ['brushwood_2.png', [1014, 1010], 0.94],
  ['brushwood_3.png', [1005, 973], 0.95],
  ['boulder_1.png', [962, 1189], 0.8],
  ['boulder_2.png', [998, 1187], 0.8],
  ['boulder_3.png', [950, 1212], 0.8],
  ['stump_1.png', [992, 1123], 0.65],
  ['stump_2.png', [1046, 1093], 0.65],
  ['stump_3.png', [1100, 1161], 0.65],
];
// The edits: [edit, its still, scale, dx, dy]: still px = edit px × scale + (dx, dy). Each fit is checked by the node test
// on its still's part in PARTS (within 1 px of the best fit nearby).
export const BLOOMS = [
  ['iris_1_bloom.png', 'iris_1.png', 1, 0, 0],
  ['iris_2_bloom.png', 'iris_2.png', 1, 0, 0],
  ['iris_3_bloom.png', 'iris_3.png', 1, -1, -1],
];
export const VILA = { still: 'vila_neutral.png', happy: ['vila_happy.png', 1, 0, -1] };
// Each dragon with its rider: its anchor (fly 0's original px, a point under the chest the frames are lined up on) and
// its frames [edit, scale, dx, dy, launch point in that edit's px] (act 4's: the mouth's opening, the tail's tip; fly 0's:
// the fallback without act frames (Buřinoha's under her chest: her fly 0's tail points up and away); the game reads no other).
export const DRAGONS = {
  bezzubka: {
    anchor: [820, 1000],
    frames: {
      fly0: ['bezzubka_fly0.png', 1, 0, 0, [360, 1092]],
      fly1: ['bezzubka_fly1.png', 0.7545, 6, 0, null], // another model's edit (three blocked tries), cut out
      fly2: ['bezzubka_fly2.png', 1, 0, 0, null],
      act3: ['bezzubka_act3.png', 1, -1, -1, null],
      act4: ['bezzubka_act4.png', 1, 0, 0, [405, 1080]],
    },
  },
  beska: {
    anchor: [800, 1000],
    frames: {
      fly0: ['beska_fly0.png', 1, 0, 0, [400, 1052]],
      fly1: ['beska_fly1.png', 0.9985, 0, 1, null],
      fly2: ['beska_fly2.png', 0.998, 1, 1, null],
      act3: ['beska_act3.png', 1, 0, 0, null],
      act4: ['beska_act4.png', 1, 0, 0, [365, 980]],
    },
  },
  burinoha: {
    anchor: [820, 960],
    frames: {
      fly0: ['burinoha_fly0.png', 1, 0, 0, [820, 960]],
      fly1: ['burinoha_fly1.png', 1.001, -1, -1, null],
      fly2: ['burinoha_fly2.png', 1.008, -7, 253, null],
      act3: ['burinoha_act3.png', 1, 0, 0, null],
      act4: ['burinoha_act4.png', 1, 0, 0, [1336, 1250]],
    },
  },
};
// The part of each still that its edits don't change (original px [x0, y0, x1, y1]): the leaves under the flowers, her
// dress, the rider and the saddle. The node test fits each edit on it.
export const PARTS = {
  'iris_1.png': [400, 1250, 1600, 1600], 'iris_2.png': [400, 1250, 1600, 1580], 'iris_3.png': [400, 1250, 1600, 1600],
  'vila_neutral.png': [300, 1100, 1100, 1800],
  'bezzubka_fly0.png': [640, 300, 1050, 900], 'beska_fly0.png': [670, 310, 1060, 900], 'burinoha_fly0.png': [680, 430, 950, 900],
};

const boxes = new Map();
/** A picture's box of pixels with alpha > 8: [x0, y0, x1, y1] (read once per run). */
function alphaBox(src) {
  if (boxes.has(src)) return boxes.get(src);
  const png = PNG.sync.read(fs.readFileSync(src));
  let [x0, y0, x1, y1] = [png.width, png.height, -1, -1];
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      if (png.data[(y * png.width + x) * 4 + 3] > 8) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    }
  }
  if (x1 < 0) throw new Error(`${src}: no visible pixel`);
  boxes.set(src, [x0, y0, x1, y1]);
  return boxes.get(src);
}

const r1 = (v) => Math.round(v * 10) / 10;
const r1000 = (v) => Math.round(v * 1000) / 1000;
/** Every deployed picture from the tables and the originals: { name: { size, anchor, share?, launchPoint?, crop } },
 *  crop = the ffmpeg filter that makes it. No files are written (the node test calls it). */
export function manifest(art = ART) {
  const out = {};
  const names = [...OBJECT_PICTURES.map(([s]) => s), ...BLOOMS.map(([s]) => s), VILA.still, VILA.happy[0],
    ...Object.values(DRAGONS).flatMap((d) => Object.values(d.frames).map(([s]) => s))];
  for (const n of names) if (!/^[a-z0-9_]+\.png$/.test(n)) throw new Error(`${n}: a plain file name in art/minigames/vily-ditch/`); // no path in a name
  const still = (src, widthOrNull, height) => { // a still: its alpha box, scaled to a width (or a height)
    const [x0, y0, x1, y1] = alphaBox(path.join(art, src));
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    const s = widthOrNull ? widthOrNull / bw : height / bh;
    const size = [Math.round(bw * s), Math.round(bh * s)];
    return { src, box: [x0, y0, x1, y1], s, size, crop: `crop=${bw}:${bh}:${x0}:${y0},scale=${size[0]}:${size[1]}:flags=lanczos` };
  };
  const edit = (base, src, scale, dx, dy, ownBox) => { // an edit drawn at its still's scale
    let box = base.box; // in the still's source px
    if (ownBox) {
      const [a0, b0, a1, b1] = alphaBox(path.join(art, src));
      box = [a0 * scale + dx, b0 * scale + dy, a1 * scale + dx, b1 * scale + dy];
    }
    const [x0, y0, x1, y1] = box;
    const size = [Math.round((x1 - x0 + 1) * base.s), Math.round((y1 - y0 + 1) * base.s)];
    const crop = `crop=${Math.round((x1 - x0 + 1) / scale)}:${Math.round((y1 - y0 + 1) / scale)}:${Math.round((x0 - dx) / scale)}:`
      + `${Math.round((y0 - dy) / scale)},scale=${size[0]}:${size[1]}:flags=lanczos`;
    return { src, box, s: base.s, size, crop };
  };
  const at = (p, pic) => [r1((p[0] - pic.box[0]) * pic.s), r1((p[1] - pic.box[1]) * pic.s)]; // still px → texture px
  const stills = {};
  for (const [src, anchor, share] of OBJECT_PICTURES) {
    const pic = (stills[src] = still(src, OBJECT_WIDTH));
    out[src] = { size: pic.size, anchor: at(anchor, pic), share, crop: pic.crop, src };
  }
  for (const [src, of, scale, dx, dy] of BLOOMS) {
    const base = stills[of];
    const pic = edit(base, src, scale, dx, dy, true);
    const anchor = OBJECT_PICTURES.find(([s]) => s === of)[1];
    out[src] = { size: pic.size, anchor: at(anchor, pic), share: r1000(out[of].share * pic.size[0] / base.size[0]), crop: pic.crop, src };
  }
  const vila = still(VILA.still, null, VILA_HEIGHT);
  out[VILA.still] = { size: vila.size, crop: vila.crop, src: VILA.still };
  const [hs, hx, hy] = VILA.happy.slice(1);
  out[VILA.happy[0]] = { size: vila.size, crop: edit(vila, VILA.happy[0], hs, hx, hy, false).crop, src: VILA.happy[0] };
  for (const dragon of Object.values(DRAGONS)) {
    const fly0 = still(dragon.frames.fly0[0], FLY0_WIDTH);
    for (const [src, scale, dx, dy, launch] of Object.values(dragon.frames)) {
      const pic = src === fly0.src ? fly0 : edit(fly0, src, scale, dx, dy, true);
      const lp = launch && at([launch[0] * scale + dx, launch[1] * scale + dy], pic);
      out[src] = { size: pic.size, anchor: at(dragon.anchor, pic), ...(lp && { launchPoint: lp }), dragon: true, crop: pic.crop, src };
    }
  }
  return out;
}

// art/ holds the only originals: never write there, also not through a link (D23, D30, D31, D42).
function refuseInsideArt(folder) {
  const artDir = fs.realpathSync.native(path.join(ROOT, 'art')).toLowerCase();
  let existing = folder;
  while (!fs.existsSync(existing)) existing = path.dirname(existing);
  const real = fs.realpathSync.native(existing).toLowerCase();
  const rel = path.relative(artDir, real);
  if ((real.startsWith('\\\\') && !artDir.startsWith('\\\\')) || rel === '' || (!path.isAbsolute(rel) && rel.split(/[\\/]/)[0] !== '..')) { // ('..x' is a folder inside art/)
    console.error(`refusing to write into art/: ${folder} is ${real}`);
    process.exit(1);
  }
}

function main() {
  refuseInsideArt(OUT);
  refuseInsideArt(os.tmpdir()); // ffmpeg's folder too (TMP/TEMP can point anywhere)
  const all = manifest();
  fs.mkdirSync(OUT, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ditch-sprites-'));
  try {
    for (const [name, pic] of Object.entries(all)) {
      const temp = path.join(tmp, name);
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', path.join(ART, pic.src), '-vf', pic.crop, '-pix_fmt', 'rgba', temp]);
      const target = path.join(OUT, name);
      fs.rmSync(target, { force: true }); // a link at the target is replaced, not written through
      fs.copyFileSync(temp, target);
      console.log(entry(name, pic));
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true }); // also after a failure (a missing source, ffmpeg)
  }
}
/** A picture's entry as ditchRules.js writes it. */
function entry(name, pic) {
  const src = `src: 'assets/minigames/vily-ditch/${name}'`;
  if (pic.share !== undefined) return `{ ${src}, size: [${pic.size.join(', ')}], anchor: [${pic.anchor.join(', ')}], share: ${pic.share} },`;
  if (pic.dragon) return `${name.replace(/^.*_/, '').replace('.png', '')}: { ${src}, anchor: [${pic.anchor.join(', ')}]${pic.launchPoint ? `, launchPoint: [${pic.launchPoint.join(', ')}]` : ''} },`;
  return `${name}: ${pic.size.join(' × ')} (VILA_ASPECT ${pic.size[0]} / ${pic.size[1]})`;
}
const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
// Run, not imported (real paths: node gives import.meta.url resolved through links, argv[1] as typed).
if (process.argv[1] && fs.existsSync(process.argv[1]) && same(fs.realpathSync.native(fileURLToPath(import.meta.url)), fs.realpathSync.native(process.argv[1]))) main();
