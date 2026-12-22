// The night search's sprites (D50, D52): each Runway original in art/minigames/herb-search/ into
// public/assets/minigames/herb-search/, cropped and scaled with ffmpeg's lanczos, the rest done with pngjs:
// - floor.jpg: the forest floor made seamless (its last FLOOR.band columns and rows cross-faded over its first ones, the
//   tile then that much smaller), 2048 × 2048, JPEG (the game tiles it 1024 game px);
// - tree1–11.png: each tree padded into the game's 110 × 150 cell at 2× texels, its trunk's foot (footOf: the middle of
//   its lowest rows) at the bottom centre, as large as the cell allows;
// - clearing1–3.png, clearing_start.png: each glade cropped to its alpha box, resampled to exactly 2:1 and faded over the
//   outer 15 % of that ellipse;
// - herb.png: the herb as a tree (its foot at the bottom centre), 160 px tall;
// - dragon_front.png, dragon_back.png: two strips of 6 frames (the flap: level, half up, up, level with the tips
//   trailing, down, half down). Each frame is a Runway edit of its set's frame 1, lined up on it by a pinned scale and
//   offset (found on the set's `fit` part, the body round the seam); then every frame takes frame 1's pixels inside its
//   set's `region` (the riders, the head, the saddle: what no wing passes in front of), so the faces don't "boil" at
//   10 fps, over the edit's own pixels away from frame 1's outline (a raised wing behind the riders shows round them);
//   the region's edge is feathered over ~2 output px. Both sets in one cell size (the union of the twelve frames'
//   boxes, plus MARGIN), anchored at each set's pinned body centre, each scaled so frame 1's level wingspan (its pinned
//   tips) is WINGSPAN px: the two sets are the same size.
// Needs ffmpeg.
//   node scripts/cropHerbSprites.mjs
// tests/herbRules.test.mjs checks the deployed files against manifest() (the same numbers, no files written) and the
// originals: each tree's foot and fill, the glades' 2:1, the strips' cell, every frame inside it, each edit lined up on
// its frame 1 (the pinned fit within 1 px of the best on its `fit` part), the seam along the `region`'s edge.
// Re-rolling a picture: its original in art/ (a tree or the herb needs nothing else), an edit's row here (its fit from a
// scratch search with the node test's own error on its set's `fit` part, as D43's), this script run, its printed cell,
// anchor, stay box and scale copied into herbRules.js's DRAGON_ART, npm test and tests/browser/herb.test.mjs (its art checks).
// A re-rolled frame 1 makes stale its set's edits, `tips`, `body`, `region` and `fit`. tests/mutate/herbRules.mutate.mjs
// anchors its ART=1 mutations on lines here (TREES' order, WINGSPAN, dragon_back2 and 4, the back set's `tips`,
// featherGlade and seamless): a re-roll or an edit of those updates them (run with ART=1, the runner prints ANCHOR when
// one goes stale).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const ART = path.join(ROOT, 'art/minigames/herb-search');
const OUT = path.join(ROOT, 'public/assets/minigames/herb-search');

export const FLOOR = { src: 'floor.png', band: 256, size: 2048 };
export const TREE_CELL = [220, 300]; // the game's TREE box (110 × 150 game px) at 2× texels
// The trees, tree1 … tree11, named tree_<kind><n>.png in the order of herbRules.js's TREE.kinds (the node test ties the
// two).
export const TREES = ['tree_oak1.png', 'tree_oak2.png', 'tree_beech1.png', 'tree_beech2.png', 'tree_linden.png', 'tree_spruce1.png',
  'tree_spruce2.png', 'tree_pine.png', 'tree_birch1.png', 'tree_birch2.png', 'tree_alder.png'];
export const GLADES = [['glade1.png', 'clearing1.png'], ['glade2.png', 'clearing2.png'], ['glade3.png', 'clearing3.png'], ['glade_start.png', 'clearing_start.png']];
export const GLADE_SIZE = [512, 256];
export const GLADE_FEATHER = 0.15; // the outer share of the 2:1 ellipse's radius faded to transparent
export const HERB = { src: 'herb.png', height: 160 };
export const WINGSPAN = 240; // frame 1's level wingspan in strip px (120 game px drawn, 2× texels)
export const DRAWN = 0.5; // game px per strip px: the game draws the strips at this scale (DRAGON_ART.scale)
const MARGIN = 4; // strip px round the union of the frames' boxes
const KEEP_OUT = 3; // strip px: inside a set's `region` an edit shows only this far from frame 1's outline
// Each set: its frames [original, scale, dx, dy] (frame 1 px = the edit's px × scale + (dx, dy); frame 1 itself
// [file, 1, 0, 0]), its pins in frame 1's px (`tips`: the two level wingtips; `body`: the body centre, the anchor),
// `region` (frame 1's px: the riders, the head and the saddle) and `fit` (frame 1's px: the body the edits are lined up on).
export const DRAGON = {
  front: {
    frames: [
      ['dragon_front1.png', 1, 0, 0],
      ['dragon_front2.png', 0.9992, 1, 13],
      ['dragon_front3.png', 0.9993, 0, 13],
      ['dragon_front4.png', 0.9987, 1, 1],
      ['dragon_front5.png', 1.008, -12, 7],
      ['dragon_front6.png', 1.0089, -13, 5],
    ],
    tips: [[38, 349], [2540, 250]],
    body: [1120, 1100],
    region: [[380, 1380], [520, 1440], [860, 1545], [1000, 1480], [1300, 1290], [1480, 1170], [1490, 1110], [1540, 900],
      [1556, 820], [1520, 640], [1525, 450], [1540, -200], [1300, -200], [1100, -200], [860, -200], [800, 250], [900, 440], [860, 680],
      [845, 780], [790, 830], [660, 900], [500, 955], [420, 1110]],
    fit: [400, 820, 1800, 1500],
  },
  back: {
    frames: [
      ['dragon_back1.png', 1, 0, 0],
      ['dragon_back2.png', 0.999, 1, 1],
      ['dragon_back3.png', 0.998, 3, 2],
      ['dragon_back4.png', 0.9989, 1, 1],
      ['dragon_back5.png', 0.988, 20, 23],
      ['dragon_back6.png', 1.0005, -1, 12],
    ],
    tips: [[34, 677], [2528, 207]],
    body: [1220, 860],
    region: [[500, 150], [600, 60], [860, 100], [900, -200], [1220, -200], [1420, 80], [1440, 360], [1480, 600], [1500, 900],
      [1450, 1000], [1250, 1050], [1050, 1000], [930, 900], [900, 660], [910, 480], [840, 480], [760, 430], [660, 380], [520, 320]],
    fit: [950, 880, 1750, 1350],
  },
};

const read = (file) => PNG.sync.read(fs.readFileSync(file));
/** A PNG's size from its header (no decoding). */
const sizeOf = (file) => { const b = fs.readFileSync(file).subarray(16, 24); return { width: b.readUInt32BE(0), height: b.readUInt32BE(4) }; };
const looks = new Map();
/** An original's alpha box and foot (decoded once per run: the originals are large). */
const look = (file) => {
  if (!looks.has(file)) { const png = read(file); looks.set(file, { box: alphaBox(png), foot: footOf(png) }); }
  return looks.get(file);
};
const boxOf = (file) => look(file).box;
/** A decoded picture's box of pixels with alpha > 8: [x0, y0, x1, y1]. */
function alphaBox(png) {
  let [x0, y0, x1, y1] = [png.width, png.height, -1, -1];
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      if (png.data[(y * png.width + x) * 4 + 3] > 8) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    }
  }
  if (x1 < 0) throw new Error('no visible pixel');
  return [x0, y0, x1, y1];
}
/** A tree's (or the herb's) foot: the middle of its opaque pixels (alpha > 128) in the lowest 3 % of its alpha box, on
 *  the box's bottom row: [x, y] (x rounded). */
export function footOf(png) {
  const [x0, y0, x1, y1] = alphaBox(png);
  const band = Math.round((y1 - y0) * 0.03);
  let sum = 0, n = 0;
  for (let y = y1 - band; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) if (png.data[(y * png.width + x) * 4 + 3] > 128) { sum += x; n += 1; }
  }
  if (!n) throw new Error('no opaque trunk in the picture\'s lowest rows: re-roll it');
  return [Math.round(sum / n), y1];
}
/** An ffmpeg filter that pads the picture (transparent), crops [x, y, w, h] of it (may reach outside) and scales the
 *  crop to [W, H]. */
function cropFilter(png, [x, y, w, h], [W, H]) {
  const pad = Math.max(0, -x, -y, x + w - png.width, y + h - png.height) + 2;
  return `pad=${png.width + 2 * pad}:${png.height + 2 * pad}:${pad}:${pad}:color=0x00000000,crop=${w}:${h}:${x + pad}:${y + pad},scale=${W}:${H}:flags=lanczos`;
}
/** A picture padded round its foot into a [W, H] cell (the foot at the bottom centre), as large as the cell allows. */
function footCell(file, [W, H]) {
  const [x0, y0, x1] = boxOf(file);
  const [fx, fy] = look(file).foot;
  const half = Math.max(fx - x0 + 1, x1 - fx + 1);
  const s = Math.min(W / (2 * half), H / (fy - y0 + 1));
  const w = Math.round(W / s), h = Math.round(H / s);
  return { size: [W, H], crop: cropFilter(sizeOf(file), [Math.round(fx - w / 2), fy + 1 - h, w, h], [W, H]) };
}

/** The deployed pictures from the tables and the originals: { name: { src, size, crop, … } }. No files are written (the
 *  node test calls it). */
export function manifest(art = ART) {
  const out = {};
  const file = (name) => path.join(art, name);
  for (const n of [FLOOR.src, ...TREES, ...GLADES.map(([s]) => s), HERB.src,
    ...Object.values(DRAGON).flatMap((set) => set.frames.map(([s]) => s))]) {
    if (!/^[a-z0-9_]+\.png$/.test(n)) throw new Error(`${n}: a plain file name in art/minigames/herb-search/`);
  }
  out['floor.jpg'] = { src: FLOOR.src, size: [FLOOR.size, FLOOR.size] };
  TREES.forEach((src, i) => { out[`tree${i + 1}.png`] = { src, ...footCell(file(src), TREE_CELL) }; });
  for (const [src, name] of GLADES) {
    const [x0, y0, x1, y1] = boxOf(file(src));
    out[name] = { src, size: GLADE_SIZE, crop: cropFilter(sizeOf(file(src)), [x0, y0, x1 - x0 + 1, y1 - y0 + 1], GLADE_SIZE), feather: true };
  }
  const [hx0, hy0, hx1] = boxOf(file(HERB.src)); // HERB.height tall, as wide as it then is round its foot
  const [hfx, hfy] = look(file(HERB.src)).foot;
  const hs = HERB.height / (hfy - hy0 + 1);
  const herbW = 2 * Math.ceil(hs * Math.max(hfx - hx0 + 1, hx1 - hfx + 1));
  out['herb.png'] = { src: HERB.src, ...footCell(file(HERB.src), [herbW, HERB.height]) };
  // The dragon: every frame's box in strip px round its set's anchor, their union the cell.
  const sets = Object.entries(DRAGON).map(([name, set]) => {
    const f = WINGSPAN / (set.tips[1][0] - set.tips[0][0]);
    const frames = set.frames.map(([src, s, dx, dy]) => {
      const [x0, y0, x1, y1] = boxOf(file(src));
      const box = [x0 * s + dx, y0 * s + dy, (x1 + 1) * s + dx, (y1 + 1) * s + dy].map((v, i) => (v - set.body[i % 2]) * f);
      return { src, s, dx, dy, box };
    });
    return { name, set, f, frames };
  });
  const all = sets.flatMap((s) => s.frames.map((fr) => fr.box));
  const left = Math.floor(Math.min(...all.map((b) => b[0]))) - MARGIN;
  const top = Math.floor(Math.min(...all.map((b) => b[1]))) - MARGIN;
  const cell = [Math.ceil(Math.max(...all.map((b) => b[2]))) + MARGIN - left, Math.ceil(Math.max(...all.map((b) => b[3]))) + MARGIN - top];
  const anchor = [-left, -top]; // the body centre in a cell's px
  // The dragon's hover box in game px round the body (a finger there makes her hover): every frame of both sets (a
  // raised wing included), the same both ways across (the sets are mirrored for the right-hand facings).
  const half = Math.ceil(DRAWN * Math.max(...all.flatMap((b) => [-b[0], b[2]])));
  const stay = [-half, Math.floor(DRAWN * Math.min(...all.map((b) => b[1]))), half, Math.ceil(DRAWN * Math.max(...all.map((b) => b[3])))];
  for (const { name, set, f, frames } of sets) {
    out[`dragon_${name}.png`] = {
      set: name,
      cell,
      anchor,
      stay,
      size: [cell[0] * frames.length, cell[1]],
      region: set.region.map(([x, y]) => [(x - set.body[0]) * f + anchor[0], (y - set.body[1]) * f + anchor[1]]),
      tips: set.tips.map(([x, y]) => [(x - set.body[0]) * f + anchor[0], (y - set.body[1]) * f + anchor[1]]),
      frames: frames.map(({ src, s, dx, dy }) => {
        // The cell's origin and size in the edit's px.
        const x = (set.body[0] - anchor[0] / f - dx) / s, y = (set.body[1] - anchor[1] / f - dy) / s;
        return { src, crop: cropFilter(sizeOf(file(src)), [Math.round(x), Math.round(y), Math.round(cell[0] / (f * s)), Math.round(cell[1] / (f * s))], cell) };
      }),
    };
  }
  return out;
}

// ------------------------------------------------------------- pixel work ---

/** Alpha × (the 2:1 ellipse's fade over its outer GLADE_FEATHER): 1 inside, 0 at and beyond its rim. */
export function featherGlade(png) {
  const { width: W, height: H } = png;
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const r = Math.hypot((x + 0.5 - W / 2) / (W / 2), (y + 0.5 - H / 2) / (H / 2));
      const k = Math.max(0, Math.min(1, (1 - r) / GLADE_FEATHER));
      const i = (y * W + x) * 4 + 3;
      png.data[i] = Math.round(png.data[i] * k);
    }
  }
  return png;
}

/** The floor made seamless: out(x, y) for x < band cross-fades the picture's column W − band + x into column x (the
 *  same in y), the tile (W − band) × (H − band). */
export function seamless(png, band) {
  const W = png.width - band, H = png.height - band;
  const out = new PNG({ width: W, height: H });
  const at = (x, y, c) => png.data[(y * png.width + x) * 4 + c];
  // A row faded across x (the column W + x into column x over the first band), then two such rows faded across y.
  const row = (x, y, c) => (x < band ? at(x + W, y, c) + (at(x, y, c) - at(x + W, y, c)) * (x / band) : at(x, y, c));
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      for (let c = 0; c < 3; c += 1) {
        const v = y < band ? row(x, y + H, c) + (row(x, y, c) - row(x, y + H, c)) * (y / band) : row(x, y, c);
        out.data[(y * W + x) * 4 + c] = Math.round(v);
      }
      out.data[(y * W + x) * 4 + 3] = 255;
    }
  }
  return out;
}

/** The coverage of a polygon per pixel (4 × 4 samples), then a 3 × 3 box blur (the feather). */
export function regionMask(poly, W, H) {
  const inside = (x, y) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const m = new Float32Array(W * H);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      let n = 0;
      for (let sy = 0; sy < 4; sy += 1) for (let sx = 0; sx < 4; sx += 1) n += inside(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4);
      m[y * W + x] = n / 16;
    }
  }
  const b = new Float32Array(W * H);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < W && yy < H) { s += m[yy * W + xx]; n += 1; }
      }
      b[y * W + x] = s / n;
    }
  }
  return b;
}

/** A picture's alpha (0–1) dilated by r px (a separable max over a square). */
function dilatedAlpha(png, r) {
  const { width: W, height: H } = png;
  const rows = new Float32Array(W * H);
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      let v = 0;
      for (let k = Math.max(0, x - r); k <= Math.min(W - 1, x + r); k += 1) v = Math.max(v, png.data[(y * W + k) * 4 + 3]);
      rows[y * W + x] = v / 255;
    }
  }
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      let v = 0;
      for (let k = Math.max(0, y - r); k <= Math.min(H - 1, y + r); k += 1) v = Math.max(v, rows[k * W + x]);
      out[y * W + x] = v;
    }
  }
  return out;
}

/** Frame 1 over an edit inside the region (there the edit only KEEP_OUT px or more from frame 1's outline: a wing behind
 *  the riders, not the edit's own redrawn riders a few px off), the edit outside; premultiplied. */
function composite(first, edit, mask) {
  const { width: W, height: H } = first;
  const out = new PNG({ width: W, height: H });
  const near = dilatedAlpha(first, KEEP_OUT);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const i = (y * W + x) * 4;
      const fa = first.data[i + 3] / 255, ea = edit.data[i + 3] / 255, m = mask[y * W + x];
      const keep = 1 - near[y * W + x]; // inside the region: away from frame 1's outline
      const inA = fa + (1 - fa) * ea * keep;
      const outA = m * inA + (1 - m) * ea;
      for (let c = 0; c < 3; c += 1) {
        const inC = first.data[i + c] * fa + (1 - fa) * edit.data[i + c] * ea * keep;
        const v = m * inC + (1 - m) * edit.data[i + c] * ea;
        out.data[i + c] = outA > 0 ? Math.round(Math.min(255, v / outA)) : 0;
      }
      out.data[i + 3] = Math.round(outA * 255);
    }
  }
  return out;
}

// art/ holds the only originals: never write there, also not through a link (D23, D30, D31, D42, D47).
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
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'herb-sprites-'));
  const ffmpeg = (src, filter, to) => execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', src, ...(filter ? ['-vf', filter] : []), ...to]);
  const write = (name, bytesOrFile) => {
    const target = path.join(OUT, name);
    fs.rmSync(target, { force: true }); // a link at the target is replaced, not written through
    if (typeof bytesOrFile === 'string') fs.copyFileSync(bytesOrFile, target);
    else fs.writeFileSync(target, bytesOrFile);
  };
  try {
    for (const [name, pic] of Object.entries(all)) {
      const temp = path.join(tmp, name.replace('.jpg', '.png'));
      if (name === 'floor.jpg') {
        const seamed = path.join(tmp, 'floor_seamless.png');
        fs.writeFileSync(seamed, PNG.sync.write(seamless(read(path.join(ART, FLOOR.src)), FLOOR.band)));
        const jpg = path.join(tmp, name);
        ffmpeg(seamed, `scale=${FLOOR.size}:${FLOOR.size}:flags=lanczos,format=yuvj444p`, ['-q:v', '3', '-frames:v', '1', jpg]);
        write(name, jpg);
      } else if (pic.frames) {
        const cells = pic.frames.map((fr, k) => {
          const file = path.join(tmp, `${pic.set}${k}.png`);
          ffmpeg(path.join(ART, fr.src), fr.crop, ['-pix_fmt', 'rgba', file]);
          return PNG.sync.read(fs.readFileSync(file));
        });
        const mask = regionMask(pic.region, ...pic.cell);
        const strip = new PNG({ width: pic.size[0], height: pic.size[1] });
        cells.forEach((cell, k) => {
          const frame = k === 0 ? cell : composite(cells[0], cell, mask);
          PNG.bitblt(frame, strip, 0, 0, pic.cell[0], pic.cell[1], k * pic.cell[0], 0);
        });
        write(name, PNG.sync.write(strip));
      } else {
        ffmpeg(path.join(ART, pic.src), pic.crop, ['-pix_fmt', 'rgba', temp]);
        if (pic.feather) write(name, PNG.sync.write(featherGlade(PNG.sync.read(fs.readFileSync(temp)))));
        else write(name, temp);
      }
      console.log(name, pic.size.join(' × '));
    }
    const d = all['dragon_front.png'];
    console.log(`herbRules.js's DRAGON_ART: cell: [${d.cell.join(', ')}], anchor: [${d.anchor.join(', ')}], stay: [${d.stay.join(', ')}], scale: ${DRAWN}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true }); // also after a failure (a missing source, ffmpeg)
  }
}
const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
// Run, not imported (real paths: node gives import.meta.url resolved through links, argv[1] as typed).
if (process.argv[1] && fs.existsSync(process.argv[1]) && same(fs.realpathSync.native(fileURLToPath(import.meta.url)), fs.realpathSync.native(process.argv[1]))) main();
