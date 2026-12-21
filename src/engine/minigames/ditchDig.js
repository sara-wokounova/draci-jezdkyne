import { Container, Graphics, Matrix, Sprite, Text } from 'pixi.js';
import { keepAudioAwake, playSound, resumeAudio, sound } from '../sfx.js';
import { DEFAULTS as DRAGON_DEFAULTS, createDragonGraphic, loadStrip, showFrame, soundEntry, tryLoadTexture } from './dragonAttack.js';
import { containRect } from '../visualRenderer.js';
import { TAP_GUARD_MS } from '../uiController.js';
import { depthKey, diamond } from './isoGrid.js';
import * as R from './ditchRules.js';

/** The HUD's own texts for this game type (registered with its factory; a scene's title and labels still win). No
 *  instructions: the víla says the start hint in her bubble (the pill covered a dragon tile on phones, D47). */
export const HUD_TEXTS = {
  title: 'Strouha pro víly',
  labels: { score: 'Tahy', resultHits: 'Tahy navíc: {hit}', resultLose: 'Voda zůstala na louce' },
};

// The last run of this game in the tab (D47): sessionStorage, and module scope for a browser that refuses storage.
let memoryCopy = null;
let helpCopy = false; // the "Jak hrát" card shown in this page (D49), for a browser that refuses storage
let lastInfo = null;
const getStorage = () => window.sessionStorage; // read inside readMemory's try: with site data blocked this throws
/** The last generated meadow's { seed, fallback } (the play-test page shows it), null until a run has generated one. */
export const lastMeadowInfo = () => lastInfo;

const KIND_LOOK = { // placeholders while art is missing (D7): a colour and a letter
  iris: [0x7a5cc8, 'K'], bloom: [0xc58af0, 'K'], brushwood: [0xc8873a, 'R'], boulder: [0x8c8c8c, 'B'], stump: [0x6b4a2a, 'P'],
};
const KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace'];
const PATH = { x: -2 / Math.sqrt(5), y: 1 / Math.sqrt(5) }; // the dragons' flight: down-left along a column line
const FLY_FPS = 10;
const ACT_FPS = 12; // act 3, act 4 (the launch), act 3, then the fly cycle from fly 0
const FRAMES = ['fly0', 'fly1', 'fly2', 'act3', 'act4']; // each dragon's pictures (DEFAULTS.dragons' frames)
const FLY_CYCLE = ['fly0', 'fly1', 'fly2', 'fly1'];
// The dragon tiles' insides (the tile's size is LAYOUT.tile): the dragon in a box at the left, its uses as dots under
// it, its obstacle's picture (variant 1) at the right.
const TILE_ICONS = { pad: 4, dragon: { w: 90, h: 72 }, dot: 16, dotGap: 18, dotY: 12, obstacle: 40 }; // dots: across, apart, up
const SHOT_SECONDS = 0.1;
const EFFECT_SECONDS = 0.3; // the impact flame or burst
const STUMP_SECONDS = 0.4;
const PUFF_SECONDS = 0.3;
const FLASH_SECONDS = 0.35;
const GLOW_SECONDS = 1.2; // a diggable cell's glow pulses once in this (D49)
const PULSE_SECONDS = 0.3;
const WOBBLE_SECONDS = 0.4;
const MIN_HEIGHT = 10; // game px: a dragon's launch point always stays at least this far above its cell
const TEXT_PX = 13; // screen px of the víla's lines and the Zasypat label
/** The beaver game's shot animation a ditch dragon uses (Bezzubka's fireball, Běska's bolt). */
const shotAnimation = (dragon) => DRAGON_DEFAULTS.dragons[dragon.shot].attack.animation;

/**
 * The víly's ditch (D47). The rules live in ditchRules.js (pure, played by the node checks); this class draws the
 * isometric meadow on the background's contain rectangle (600 game px tall, so the grid sits on the painting on every
 * screen), queues taps and keys and handles them inside its tick's backstop (D24), on the round's own clock (paused in
 * portrait on a touch device and while the skip menu is open).
 */
export class DitchDigMinigame {
  constructor({ app, layer, config, hud, onComplete, difficulty }) {
    this.app = app;
    this.layer = layer;
    this.hud = hud;
    this.onComplete = onComplete;
    this.cfg = R.normalize(config ?? {}, difficulty);
    this.key = R.meadowKey(this.cfg, this.cfg.level);
    this.L = R.layout(this.cfg);
    this.sounds = Object.fromEntries(Object.keys(R.DEFAULTS.sounds).map((name) => [name, soundEntry(this.cfg.sounds[name], `sounds.${name}`)]));
    this.root = new Container();
    this.finished = false;
    this.t = 0; // the round's clock
    this.queue = []; // { x, y, ts } taps in field px, or { key, ts }
    this.quietSince = 0; // the start guard: input taken once TAP_GUARD_MS pass without any (re-armed after a pause)
    this.guardClosed = true;
    this.hintShown = false;
    this.paused = false;
    this.gap = null; // DIG_GAP: { x, y, until }
    this.lastUndoTs = -Infinity;
    this.marker = { shown: false, row: 0 };
    this.acts = [null, null, null]; // each dragon's fly-through: one sprite per dragon
    this.hold = null; // the act whose effect hasn't landed: input dropped meanwhile
    this.effects = [];
    this.marks = new Map(); // per cell (row × cols + col): { flash, puff } times
    this.pulses = { undo: -Infinity, tiles: [-Infinity, -Infinity, -Infinity] };
    this.line = null; // the víla's bubble: { text, until, hint }
    this.wobbleAt = -Infinity;
    this.end = null; // { resultAt, water? }
    this.reported = null; // the outcome passed to onComplete
    this.rememberWon = false; // a meadow that threw is never replayed
    this.destroyed = false;
    this.undoable = { key: '', value: false }; // canUndo for the ditch and moves it was asked for (a search: not every frame)
    this.touch = matchMedia('(pointer: coarse)').matches;
    this.tick = this.tick.bind(this);
    this.handleKey = this.handleKey.bind(this);
    this.handlePointer = this.handlePointer.bind(this);
    this.skipOpened = () => { this.paused = true; }; // the guard re-arms even when no tick saw the menu (or card) open
    this.hover = null; // the diggable cell under the mouse (D49), or null
    this.mouse = null; // the mouse's last point in field px (never a touch's or a pen's)
    this.cursor = '';
    this.handleMove = this.handleMove.bind(this);
    this.handleLeave = () => { this.mouse = null; };
  }

  async start() {
    this.hud.hideInstructions(); // before anything is painted: the HUD's default pill text never shows
    lastInfo = null;
    this.layer.addChild(this.root);
    keepAudioAwake(true);
    resumeAudio();
    for (const entry of Object.values(this.sounds)) if (entry) sound(entry.src);
    const loads = this.loadArt(); // started before the generation, so the first fetches are under way
    // The "Jak hrát" card, once per tab before the first round (D49): opened and painted before the generation, which
    // can hold a phone for a second or more, so that happens behind the card a child is reading.
    this.hud.setHelp(this.helpCard());
    if (!helpCopy && !R.helpSeen(getStorage)) {
      helpCopy = true;
      R.markHelpSeen(getStorage);
      this.hud.openHelp();
      this.paused = true;
      await new Promise((resolve) => { requestAnimationFrame(() => setTimeout(resolve, 0)); });
    }
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    if (this.finished) return; // skipped: nothing generated, nothing remembered
    // This page's own last write first (storage may refuse writes yet still read an older value), else the tab's.
    const memory = memoryCopy ?? R.readMemory(getStorage);
    const seed = R.pickSeed(memory, { seed: this.cfg.seed, newMeadow: this.cfg.newMeadow, key: this.key }, Math.random);
    try {
      this.meadow = R.generate(this.cfg, seed);
    } catch (error) { // never replayed: a retry would throw again
      this.remember({ seed, key: this.key, won: true, ended: true });
      throw error;
    }
    lastInfo = { seed, fallback: this.meadow.fallback };
    this.remember({ seed, key: this.key, won: false, ended: false });
    try { // anything that throws from here on: the meadow is remembered as won (never replayed)
      this.state = R.createState(this.meadow);
      this.hud.setScore((this.lastScore = R.hudView(this.state).score));
      this.art = await loads;
      if (this.finished) return;
      this.missing = new Set();
      for (const kind of R.KINDS.filter(Boolean)) {
        this.art.objects[kind].forEach((texture, variant) => { if (!texture) this.missing.add(R.missingKey(kind, variant)); });
      }
      this.build();
      this.draw(); // the meadow, the víla and the tiles behind the "Jak hrát" card (no update draws while it is open)
      window.addEventListener('keydown', this.handleKey);
      this.app.canvas.addEventListener('pointermove', this.handleMove);
      this.app.canvas.addEventListener('pointerleave', this.handleLeave);
      this.app.canvas.addEventListener('pointerdown', this.handlePointer);
      this.app.canvas.addEventListener('pointerup', resumeAudio);
      this.hud.skipBtn?.addEventListener('click', this.skipOpened);
      this.hud.helpBtn.addEventListener('click', this.skipOpened);
      this.quietSince = performance.now();
      this.app.ticker.add(this.tick);
    } catch (error) {
      this.rememberWon = true;
      throw error;
    }
  }

  remember(memory) {
    memoryCopy = memory;
    R.writeMemory(getStorage, memory);
  }

  async loadArt() {
    const textures = (list) => Promise.all(list.map((p) => tryLoadTexture(p?.src)));
    const kinds = Object.keys(R.OBJECTS);
    const [objects, vila, frames, shots] = await Promise.all([
      Promise.all(kinds.map((kind) => textures(R.OBJECTS[kind]))),
      Promise.all([tryLoadTexture(this.cfg.assets.vilaNeutral), tryLoadTexture(this.cfg.assets.vilaHappy)]),
      Promise.all(this.cfg.dragons.map((d) => (d.frames
        ? Promise.all(FRAMES.map((name) => tryLoadTexture(d.frames[name]?.src)))
        : null))),
      Promise.all(this.cfg.dragons.map((d) => (d.shot === null ? null : loadStrip(shotAnimation(d))))),
    ]);
    return {
      objects: Object.fromEntries(kinds.map((kind, i) => [kind, objects[i]])),
      vila: { neutral: vila[0], happy: vila[1] },
      frames: frames.map((list) => (list ? Object.fromEntries(FRAMES.map((n, i) => [n, list[i]])) : null)),
      shots,
    };
  }

  // ---------------------------------------------------------------- building ---

  build() {
    const { L, state } = this;
    const { iso, cols, rows, W } = L;
    this.mask = new Graphics().rect(0, 0, R.FIELD_WIDTH, R.FIELD_HEIGHT).fill(0xffffff);
    this.root.addChild(this.mask);
    this.root.mask = this.mask; // a dragon beyond the field never shows over the letterbox bars

    // The ground, drawn in hundredths of a tile through the projection (Pixi picks a curve's segments from its local
    // radius, ignoring the transform). Its floor drawn again 4 game px lower: the far bank shows as a wall.
    const m = iso.groundMatrix(1 / 100);
    this.ground = new Container();
    this.ground.setFromMatrix(new Matrix(m.a, m.b, m.c, m.d, m.tx, m.ty));
    this.floor = new Container();
    this.floor.setFromMatrix(new Matrix(m.a, m.b, m.c, m.d, m.tx, m.ty + 4));
    const strips = new Graphics();
    const s = R.LAYOUT.strip * 100;
    // The soggy edge: shallow standing water, where the water comes from (column 0's side). The brook's bank: the meadow
    // ends in a mossy edge and the water runs down to the brook (the last column's side).
    strips.rect(-s, 0, s, rows * 100).fill({ color: 0x8cc4c8, alpha: 0.45 })
      .rect(cols * 100, 0, s, rows * 100).fill({ color: 0x4a7a3a, alpha: 0.35 })
      .rect(cols * 100, 0, 6, rows * 100).fill({ color: 0x3e5a26, alpha: 0.6 }); // the bank's mossy rim
    const grid = new Graphics();
    if (this.cfg.gridLines) {
      for (let c = 0; c <= cols; c += 1) grid.moveTo(c * 100, 0).lineTo(c * 100, rows * 100);
      for (let r = 0; r <= rows; r += 1) grid.moveTo(0, r * 100).lineTo(cols * 100, r * 100);
      grid.stroke({ color: 0xffffff, width: 2, alpha: 0.15 });
    }
    this.gridGraphics = grid;
    this.banks = new Graphics();
    this.floorTop = new Graphics();
    this.water = new Graphics();
    this.shadows = this.cfg.dragons.map(() => new Graphics());
    this.ground.addChild(strips, grid, this.banks);
    this.floor.addChild(this.floorTop, this.water, ...this.shadows); // the shadows over the ditch and its water too

    // Objects and each cell's marks, sorted by depth (a cell's marks just above its own object).
    this.objects = new Container();
    this.objects.sortableChildren = true;
    this.objectViews = new Map();
    this.markViews = new Map();
    this.glowViews = new Map(); // the diggable cells' glow, just under each cell's marks (D49)
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const k = row * cols + col;
        const v = state.grid[row][col];
        if (v !== R.GRASS) {
          const view = this.objectView(R.KINDS[v], this.meadow.variants[row][col]);
          const p = iso.toScreen(col + 0.5, row + 0.5);
          view.position.set(p.x, p.y);
          view.zIndex = depthKey(col, row);
          this.objects.addChild(view);
          this.objectViews.set(k, view);
        }
        const glow = new Graphics();
        glow.zIndex = depthKey(col, row) + 0.4;
        glow.visible = false;
        this.objects.addChild(glow);
        this.glowViews.set(k, glow);
        const mark = new Graphics();
        mark.zIndex = depthKey(col, row) + 0.5;
        this.objects.addChild(mark);
        this.markViews.set(k, mark);
      }
    }

    this.vila = this.vilaView(this.art.vila.neutral);
    this.dragonLayer = new Container();
    this.effectLayer = new Container();
    this.bubble = new Container();
    this.bubbleBack = new Graphics();
    this.bubbleText = new Text({ text: '', style: { fontFamily: 'sans-serif', fontWeight: '700', fill: 0x2b2340, wordWrap: true, wordWrapWidth: 266, align: 'left' } });
    this.bubble.addChild(this.bubbleBack, this.bubbleText);
    this.bubble.visible = false;
    this.controls = this.buildControls();
    this.root.addChild(this.ground, this.floor, this.objects, this.vila, this.dragonLayer, this.effectLayer, this.bubble, this.controls);
    this.dragonViews = this.cfg.dragons.map(() => null);
    this.ditchDrawn = '';
    this.textScale = 0;
  }

  /** An object's picture standing on its cell's centre at its drawn width, or a placeholder (only its diamond answers
   *  taps then: pickCell's `missing`). */
  objectView(kind, variant) {
    const texture = this.art.objects[kind]?.[variant];
    if (texture) {
      const pic = R.picture(kind, variant);
      const view = new Sprite(texture);
      view.anchor.set(pic.anchor[0] / pic.size[0], pic.anchor[1] / pic.size[1]);
      view.scale.set(R.artBox(pic, this.L.W).scale * (pic.size[0] / texture.width));
      view.kind = kind;
      return view;
    }
    const W = this.L.W;
    const [color, letter] = KIND_LOOK[kind];
    const view = new Container();
    view.addChild(new Graphics().ellipse(0, 0, W * 0.3, W * 0.12).fill({ color: 0x000000, alpha: 0.2 })
      .roundRect(-W * 0.22, -W * 0.38, W * 0.44, W * 0.38, W * 0.1).fill(color));
    if (kind === 'bloom') view.addChild(new Graphics().circle(-W * 0.1, -W * 0.36, W * 0.06).circle(W * 0.1, -W * 0.4, W * 0.06).fill(0xffe27a));
    const text = new Text({ text: letter, style: { fontFamily: 'sans-serif', fontWeight: '700', fontSize: W * 0.24, fill: 0xffffff } });
    text.anchor.set(0.5);
    text.position.set(0, -W * 0.19);
    view.addChild(text);
    view.kind = kind;
    return view;
  }

  /** The "Jak hrát" card (D49): the game's texts and three decorative pictures (the texts carry the meaning). */
  helpCard() {
    const { labels, dragons, uses } = this.cfg;
    const el = (tag, className, text) => {
      const e = document.createElement(tag);
      if (className) e.className = className;
      if (text) e.textContent = text;
      return e;
    };
    const img = (src) => {
      const i = el('img');
      i.alt = '';
      i.src = src;
      return i;
    };
    const pic = (...children) => {
      const box = el('div', 'mg-help-pic');
      box.append(...children);
      return box;
    };
    // 1: two ditch cells and the glowing one next to them, as the meadow draws them.
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '-4 -4 128 68');
    svg.setAttribute('width', '128');
    svg.setAttribute('height', '68');
    const cell = (cx, cy, attrs) => {
      const poly = document.createElementNS(ns, 'polygon');
      poly.setAttribute('points', `${cx},${cy - 15} ${cx + 30},${cy} ${cx},${cy + 15} ${cx - 30},${cy}`);
      for (const [k, v] of Object.entries(attrs)) poly.setAttribute(k, v);
      svg.append(poly);
    };
    cell(30, 15, { fill: '#6b4a2c', stroke: '#4a3420', 'stroke-width': 3 });
    cell(60, 30, { fill: '#6b4a2c', stroke: '#4a3420', 'stroke-width': 3 });
    cell(90, 45, { fill: '#ffe27a', 'fill-opacity': 0.3, stroke: '#1b2433', 'stroke-width': 5, 'stroke-opacity': 0.55 });
    cell(90, 45, { fill: 'none', stroke: '#ffe27a', 'stroke-width': 2.5 });
    // 2: an iris crossed out.
    // 3: each dragon with its obstacle and as many dots as the round gives it.
    const tiles = dragons.map((dragon, d) => {
      const tile = el('span', 'mg-help-tile');
      if (dragon.frames?.fly0?.src) tile.append(img(dragon.frames.fly0.src));
      const row = el('span');
      row.append(img(R.OBJECTS[R.KINDS[R.OBSTACLE + d]][1].src), ...Array.from({ length: uses }, () => el('i', 'mg-help-dot')));
      tile.append(row);
      return tile;
    });
    return {
      title: labels.helpTitle,
      close: labels.helpClose,
      button: labels.helpButton,
      points: [
        { text: labels.help1, picture: pic(svg) },
        { text: labels.help2, picture: pic(img(R.OBJECTS.iris[0].src), el('span', 'mg-help-no', '✕')) },
        { text: labels.help3, picture: pic(...tiles) },
      ],
    };
  }

  vilaView(texture) {
    const { vila } = this.L;
    if (texture) {
      const view = new Sprite(texture);
      view.anchor.set(0.5, 1);
      view.scale.set(vila.h / texture.height);
      return view;
    }
    const view = new Graphics() // a coloured víla: a dress and a head, her feet at the origin
      .roundRect(-vila.w / 2, -vila.h * 0.78, vila.w, vila.h * 0.78, vila.w * 0.3).fill(0xcfe8d0)
      .circle(0, -vila.h * 0.86, vila.w * 0.2).fill(0xf3d6c0);
    return view;
  }

  buildControls() {
    const { L } = this;
    const I = TILE_ICONS;
    const box = new Container();
    this.tileViews = L.tiles.map((tile, d) => {
      const view = new Container();
      view.position.set(tile.x, tile.y);
      const back = new Graphics().roundRect(0, 0, tile.w, tile.h, 14).fill({ color: 0x1b2433, alpha: 0.72 });
      const frame0 = this.art.frames[d]?.fly0;
      let dragon;
      if (frame0) {
        dragon = new Sprite(frame0);
        dragon.anchor.set(0.5);
        dragon.scale.set(Math.min(I.dragon.w / frame0.width, I.dragon.h / frame0.height));
      } else {
        dragon = new Graphics().circle(0, 0, 28).fill(DRAGON_DEFAULTS.dragons[d].color);
      }
      dragon.position.set(I.pad + I.dragon.w / 2, I.pad + I.dragon.h / 2);
      const kind = R.KINDS[R.OBSTACLE + d];
      const pic = this.art.objects[kind][1]; // its variant 2 (any one does; the plan's "variant 1" counting from 0)
      let obstacle;
      if (pic) {
        obstacle = new Sprite(pic);
        obstacle.anchor.set(0.5);
        obstacle.scale.set(I.obstacle / pic.width);
      } else {
        const [color, letter] = KIND_LOOK[kind];
        obstacle = new Container();
        obstacle.addChild(new Graphics().roundRect(-18, -18, 36, 36, 8).fill(color));
        const text = new Text({ text: letter, style: { fontFamily: 'sans-serif', fontWeight: '700', fontSize: 22, fill: 0xffffff } });
        text.anchor.set(0.5);
        obstacle.addChild(text);
      }
      obstacle.position.set(tile.w - I.pad - I.obstacle / 2, tile.h / 2);
      const dots = new Graphics();
      view.addChild(back, dragon, obstacle, dots);
      view.pivot.set(tile.w / 2, tile.h / 2);
      view.position.set(tile.x + tile.w / 2, tile.y + tile.h / 2);
      box.addChild(view);
      return { view, dragon, obstacle, dots, tile };
    });
    const u = L.undo;
    this.undoView = new Container();
    this.undoView.pivot.set(u.w / 2, u.h / 2);
    this.undoView.position.set(u.x + u.w / 2, u.y + u.h / 2);
    const mound = new Graphics().roundRect(0, 0, u.w, u.h, 14).fill({ color: 0x1b2433, alpha: 0.72 })
      .ellipse(u.w / 2, u.h * 0.47, 34, 20).fill(0x7a5230).ellipse(u.w / 2, u.h * 0.41, 22, 12).fill(0x9a6b42);
    this.undoLabel = new Text({ text: 'Zasypat', style: { fontFamily: 'sans-serif', fontWeight: '700', fill: 0xffffff } });
    this.undoLabel.anchor.set(0.5, 0);
    this.undoLabel.position.set(u.w / 2, u.h * 0.71);
    this.undoView.addChild(mound, this.undoLabel);
    box.addChild(this.undoView);
    return box;
  }

  // ------------------------------------------------------------------ input ---

  /** Every tap and key moves the start guard on while it is closed; once open, input is queued for update(). */
  guardPasses(now) {
    if (this.guardClosed && now - this.quietSince < TAP_GUARD_MS) {
      this.quietSince = now;
      return false;
    }
    this.guardClosed = false;
    return true;
  }

  handleKey(event) {
    resumeAudio();
    const passes = this.guardPasses(performance.now()); // every keydown moves the start guard on, repeats included
    // Not with a modifier (Alt+← and Cmd+← are the browser's Back), as the wisent game.
    if ((!KEYS.includes(event.key) && event.key !== ' ') || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === ' ' && event.target.closest?.('.minigame-hud button')) return; // Space presses "?" or the card's button
    event.preventDefault(); // no page scroll, no Back in the play-test page
    if (!passes || event.repeat || event.key === ' ') return;
    this.queue.push({ key: event.key, ts: event.timeStamp });
  }

  /** The mouse's point for the hover (D49); a touch or a pen never hovers. */
  handleMove(event) {
    this.mouse = event.pointerType === 'mouse' ? this.fieldPoint(event) : null;
  }

  fieldPoint(event) {
    const rect = this.app.canvas.getBoundingClientRect();
    const scale = this.root.scale.x;
    return { x: (event.clientX - rect.left - this.root.position.x) / scale, y: (event.clientY - rect.top - this.root.position.y) / scale };
  }

  /** The diggable cell a click at p would dig, as handle() decides: never inside Zasypat or a dragon tile. */
  hoverCell(p) {
    const inside = (r) => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h;
    if (inside(this.L.undo) || this.L.tiles.some(inside)) return null;
    const cell = R.pickCell(this.L, this.state, p.x, p.y, this.missing);
    return cell && R.allowed(this.state).some((c) => c.col === cell.col && c.row === cell.row) ? cell : null;
  }

  setCursor(cursor) {
    if (this.cursor === cursor) return;
    this.cursor = cursor;
    this.app.canvas.style.cursor = cursor;
  }

  handlePointer(event) {
    if (event.pointerType !== 'mouse') this.mouse = null;
    // A right or middle click (or macOS's Ctrl-click, its context menu) would cost a move or a use.
    const passes = this.guardPasses(performance.now()); // any press moves the start guard on, as any key does
    if (event.button !== 0 || event.ctrlKey) return;
    if (!passes || !event.isPrimary) return; // a second finger never digs a second cell
    const rect = this.app.canvas.getBoundingClientRect();
    const scale = this.root.scale.x;
    this.queue.push({
      x: (event.clientX - rect.left - this.root.position.x) / scale,
      y: (event.clientY - rect.top - this.root.position.y) / scale,
      ts: event.timeStamp,
    });
  }

  /** Taps and keys are dropped (not queued) while the guard is closed, during the hold, and from the round's end. */
  inputDropped() {
    return this.guardClosed || this.hold !== null || this.state.outcome !== null;
  }

  handle(item) {
    if (item.key) return this.handleKeyItem(item);
    const { x, y } = item;
    const inside = (r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
    if (inside(this.L.undo)) return this.tryUndo(item.ts);
    if (this.L.tiles.some(inside)) return; // the tiles only show
    if (R.dropTap(this.gap, { x, y, t: this.t }, this.root.scale.x)) return; // a double tap's second
    const cell = R.pickCell(this.L, this.state, x, y, this.missing);
    if (cell) this.tryCell(cell, { x, y });
  }

  handleKeyItem({ key, ts }) {
    if (key === 'Backspace') return this.tryUndo(ts);
    const { state, marker } = this;
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[key];
    const end = state.ditch.at(-1);
    if (!end) {
      // Before the first dig: the first arrow only shows the marker; then ↑/↓ move it along column 0, → digs there.
      if (!marker.shown) {
        marker.shown = true;
        marker.row = this.meadow.markerRow;
      } else if (key === 'ArrowRight') {
        this.tryCell({ col: 0, row: marker.row }, null);
      } else if (step[0]) {
        marker.row = Math.min(state.rows - 1, Math.max(0, marker.row + step[0]));
      }
      return;
    }
    const cell = { row: end[0] + step[0], col: end[1] + step[1] };
    if (cell.row < 0 || cell.row >= state.rows || cell.col < 0 || cell.col >= state.cols) return;
    this.tryCell(cell, null);
  }

  /** A tap (point given) or a key on a cell: the iris answer, the red flash (with the spent dragon's pulse), a dig, or
   *  a dragon's act. */
  tryCell(cell, point) {
    const result = R.classify(this.state, cell.col, cell.row);
    if (result.type === 'iris') {
      this.wobbleAt = this.t;
      this.say(this.cfg.labels.kosatce, R.LINE_SECONDS);
      this.play('iris');
    } else if (result.type === 'refused') {
      this.mark(cell).flash = this.t;
      if (result.spent !== undefined) this.pulses.tiles[result.spent] = this.t;
      this.play('refused');
    } else {
      if (this.line?.hint) this.line = null; // the start hint ends at the first dig (at its tap)
      if (result.type === 'dug') this.land(cell, point);
      else this.startAct(result.dragon, cell, point);
    }
  }

  tryUndo(ts) {
    if (ts - this.lastUndoTs < R.UNDO_GAP_MS) return; // a double tap undoes one cell (event time)
    const result = R.undo(this.state);
    if (result.type === 'refused') {
      this.pulses.undo = this.t;
      return;
    }
    this.lastUndoTs = ts;
    this.gap = null;
    this.mark(result).puff = this.t;
    if (!this.state.ditch.length && this.marker.shown) this.marker.row = result.row;
    this.play(result.type);
  }

  /** The dig of a cell lands (for an obstacle when its dragon's effect does): the moves drop now, then the end checks. */
  land(cell, point) {
    const result = R.dig(this.state, cell.col, cell.row);
    this.mark(cell).puff = this.t;
    this.gap = point ? { x: point.x, y: point.y, until: this.t + R.DIG_GAP } : null; // a key dig has no point
    this.play(result.type);
    if (result.end) this.ended(result.end);
  }

  ended(reason) {
    if (reason === 'won') {
      const { per, total } = R.waterTiming(this.cfg, this.state.ditch.length);
      this.end = { water: { start: this.t, per }, bloomAt: this.t + total, resultAt: this.t + total + R.WIN_HOLD_SECONDS };
      this.play('won');
    } else {
      this.say(reason === 'hopeless' ? this.cfg.labels.noMoves : this.cfg.labels.outOfMoves, Infinity);
      this.end = { resultAt: this.t + R.END_SECONDS };
      this.play('lost');
    }
  }

  say(text, seconds, hint = false) {
    this.line = { text, until: this.t + seconds, hint };
  }

  mark(cell) {
    const k = cell.row * this.state.cols + cell.col;
    if (!this.marks.has(k)) this.marks.set(k, { flash: -Infinity, puff: -Infinity });
    return this.marks.get(k);
  }

  play(name) {
    const entry = this.sounds[R.EVENT_SOUNDS[name]];
    if (entry) playSound(sound(entry.src), entry.volume);
  }

  // ---------------------------------------------------------------- dragons ---

  /** Dragon d's drawing: its frames (texture, anchor and launch point in texture px) or the vector dragon, its drawn
   *  scale, its launch point's offset from the anchor (d4) on the launch frame, and the union of its frames' boxes. */
  dragonArt(d) {
    const W = this.L.W;
    const width = this.cfg.sizes.dragon * W;
    const spec = this.cfg.dragons[d].frames;
    const tex = this.art.frames[d];
    if (!tex?.fly0 || !spec) {
      // Its box turned along the path (−26.6°): the graphic is width × 0.6 width.
      return { vector: true, width, d4: { x: 0, y: 0 }, box: [-0.6 * width, 0.6 * width, -0.5 * width, 0.5 * width], lead: 0 };
    }
    const scale = width / tex.fly0.width;
    const names = FRAMES.filter((n) => tex[n] && spec[n]);
    const box = [Infinity, -Infinity, Infinity, -Infinity];
    for (const n of names) {
      const [ax, ay] = spec[n].anchor;
      box[0] = Math.min(box[0], -ax * scale);
      box[1] = Math.max(box[1], (tex[n].width - ax) * scale);
      box[2] = Math.min(box[2], -ay * scale);
      box[3] = Math.max(box[3], (tex[n].height - ay) * scale);
    }
    const hasAct = names.includes('act3') && names.includes('act4');
    const launch = hasAct ? 'act4' : 'fly0'; // without act frames: from fly 0's launch point
    const d4 = { x: (spec[launch].launchPoint[0] - spec[launch].anchor[0]) * scale, y: (spec[launch].launchPoint[1] - spec[launch].anchor[1]) * scale };
    return { vector: false, scale, tex, spec, names, box, d4, hasAct, lead: hasAct ? this.cfg.dragonSpeed / ACT_FPS : 0 };
  }

  /** The bar's bottom in game px (D15). */
  barBottom() {
    // A layout read: once per screen size (the bar's height follows the text size, fixed during a round).
    const { width, height } = this.app.screen;
    const size = `${width}x${height}|${this.root.scale.x}|${this.root.position.y}`;
    if (this.bar?.size !== size) this.bar = { size, y: (this.hud.coveredTop() - this.root.position.y) / this.root.scale.x };
    return this.bar.y;
  }

  startAct(d, cell, point) {
    const art = this.dragonArt(d);
    const c = this.L.iso.toScreen(cell.col + 0.5, cell.row + 0.5);
    const above = art.d4.y - art.box[2]; // the art's extent above the launch point
    const below = art.box[3] - art.d4.y;
    const hBar = c.y - this.barBottom() - above;
    const hBottom = Math.max(this.cfg.dragons[d].flyHeight, c.y + below - R.FIELD_HEIGHT);
    const h = Math.max(MIN_HEIGHT, Math.min(hBottom, hBar));
    const P = { x: c.x, y: c.y - h };
    // The path's parameter s: the launch point at P + s·PATH. It appears where all of its art is beyond the top or the
    // right edge, and flies on until all of it is beyond the left or the bottom edge.
    const [bx0, bx1, by0, by1] = art.box;
    const r5 = Math.sqrt(5);
    const sTop = r5 * (art.d4.y - by1 - P.y);
    const sRight = ((P.x - art.d4.x + bx0 - R.FIELD_WIDTH) * r5) / 2;
    const sLeft = ((P.x - art.d4.x + bx1) * r5) / 2;
    const sBottom = r5 * (R.FIELD_HEIGHT - P.y + art.d4.y - by0);
    const s0 = Math.max(sTop, sRight) - 1;
    const act = { d, cell, point, art, P, c, h, s: s0, fresh: true, s1: Math.min(sLeft, sBottom) + 1, actClock: null, launched: false, landed: false, shot: null };
    if (s0 >= -art.lead) act.actClock = (s0 + art.lead) / this.cfg.dragonSpeed; // appeared past its spot: at once
    this.acts[d] = act; // one sprite per dragon: a new act restarts it
    this.hold = act;
    this.dragonViews[d]?.destroy();
    this.dragonViews[d] = null;
  }

  advanceActs(dt) {
    for (const act of this.acts) {
      if (!act) continue;
      if (act.fresh) { // its first frame is drawn where it appears (all of it outside the field)
        act.fresh = false;
        continue;
      }
      const before = act.s;
      act.s += this.cfg.dragonSpeed * dt;
      if (act.actClock === null && act.s >= -act.art.lead) {
        act.actClock = (act.s + act.art.lead) / this.cfg.dragonSpeed; // started at the overshoot
      } else if (act.actClock !== null && before !== act.s) {
        act.actClock += dt;
      }
      if (!act.launched && act.actClock !== null && act.actClock >= (act.art.hasAct ? 1 / ACT_FPS : 0)) this.launch(act);
      if (act.shot && !act.landed && this.t >= act.shot.at + SHOT_SECONDS) this.effectLands(act);
      if (act.s > act.s1 && act.landed) {
        this.dragonViews[act.d]?.destroy();
        this.dragonViews[act.d] = null;
        this.shadows[act.d].clear();
        this.acts[act.d] = null;
      }
    }
  }

  launch(act) {
    act.launched = true;
    const strip = this.art.shots[act.d];
    if (strip) act.shot = { at: this.t, view: this.shotView(act, strip) };
    else this.effectLands(act); // Buřinoha, or a shot strip that failed: the effect lands at once
  }

  shotView(act, strip) {
    const anim = shotAnimation(this.cfg.dragons[act.d]);
    const view = new Sprite(strip.frames[0]);
    showFrame(view, strip, anim.flightFrames?.[0] ?? 0);
    const length = Math.min(this.cfg.dragons[act.d].shotLength * this.L.W, act.h + 0.3 * this.L.W);
    view.scale.set(length / strip.width);
    view.rotation = Math.PI / 2 - (anim.artAngleDeg * Math.PI) / 180; // straight down onto the cell
    view.position.set(act.P.x, act.P.y);
    this.effectLayer.addChild(view);
    return view;
  }

  effectLands(act) {
    act.landed = true;
    if (this.hold === act) this.hold = null;
    const { c, d } = act;
    if (act.shot) {
      act.shot.view.destroy();
      act.shot = null;
    }
    const strip = this.art.shots[d];
    let view;
    if (strip) {
      const anim = shotAnimation(this.cfg.dragons[d]);
      view = new Sprite(strip.frames[0]);
      showFrame(view, strip, anim.impactFrame);
      view.scale.set((this.cfg.dragons[d].burst * this.L.W) / strip.width);
      this.effects.push({ view, at: this.t, until: this.t + EFFECT_SECONDS });
    } else if (this.cfg.dragons[d].shot === null) {
      // Buřinoha: a copy of the stump flung up and away (the cell's own picture hides at once).
      const kind = R.KINDS[this.state.grid[act.cell.row][act.cell.col]];
      view = this.objectView(kind, this.meadow.variants[act.cell.row][act.cell.col]);
      this.effects.push({ view, at: this.t, until: this.t + STUMP_SECONDS, fling: true });
    } else {
      view = new Graphics().circle(0, 0, this.L.W * 0.3).fill({ color: DRAGON_DEFAULTS.dragons[d].color, alpha: 0.7 });
      this.effects.push({ view, at: this.t, until: this.t + EFFECT_SECONDS });
    }
    view.position.set(c.x, c.y);
    this.effectLayer.addChild(view);
    this.land(act.cell, act.point);
  }

  drawDragons() {
    for (const act of this.acts) {
      if (!act) continue;
      const { art, d } = act;
      let view = this.dragonViews[d];
      if (!view) {
        // An art dragon starts with no texture, so its first draw swaps in its frame with that frame's anchor (Pixi gives a
        // loaded texture the anchor (0, 0), and the swap below runs only when the texture changes).
        view = art.vector ? createDragonGraphic(art.width, art.width * 0.6, DRAGON_DEFAULTS.dragons[d].color, -1) : new Sprite();
        if (art.vector) view.rotation = -Math.atan(0.5); // its head down-left, along the path
        else view.scale.set(art.scale);
        this.dragonLayer.addChild(view);
        this.dragonViews[d] = view;
      }
      const Lx = act.P.x + act.s * PATH.x;
      const Ly = act.P.y + act.s * PATH.y;
      if (!art.vector) {
        const frame = this.dragonFrame(act);
        if (view.texture !== art.tex[frame]) {
          view.texture = art.tex[frame]; // with its own anchor: Pixi's texture setter ignores the texture's (D23)
          const [ax, ay] = art.spec[frame].anchor;
          view.anchor.set(ax / art.tex[frame].width, ay / art.tex[frame].height);
        }
      }
      view.position.set(Lx - art.d4.x, Ly - art.d4.y);
      // The shadow under the launch point, while its ground point lies on the diamond or its water strips.
      const g = this.L.iso.toGround(Lx, Ly + act.h);
      const shadow = this.shadows[d].clear();
      if (g.u > -R.LAYOUT.strip && g.u < this.L.cols + R.LAYOUT.strip && g.v > 0 && g.v < this.L.rows) {
        shadow.ellipse(g.u * 100, g.v * 100, 34, 34).fill({ color: 0x000000, alpha: 0.22 });
      }
    }
  }

  /** The art dragon's frame now: the fly cycle, or the act's frames (act 3, act 4, act 3) from the act clock. */
  dragonFrame(act) {
    const { art } = act;
    if (art.hasAct && act.actClock !== null) {
      const i = Math.floor(act.actClock * ACT_FPS);
      if (i < 3) return ['act3', 'act4', 'act3'][i];
      const fly = FLY_CYCLE[Math.floor((act.actClock - 3 / ACT_FPS) * FLY_FPS) % FLY_CYCLE.length];
      return art.names.includes(fly) ? fly : 'fly0';
    }
    const fly = FLY_CYCLE[Math.floor(this.t * FLY_FPS) % FLY_CYCLE.length];
    return art.names.includes(fly) ? fly : 'fly0';
  }

  // ----------------------------------------------------------------- drawing ---

  /** The field on the screen: the background's contain rectangle (VisualRenderer fits the scene's the same). */
  fitField() {
    const { width, height } = this.app.screen;
    const fit = containRect(width, height, R.BACKGROUND.width, R.BACKGROUND.height);
    const scale = (R.BACKGROUND.height * fit.scale) / R.FIELD_HEIGHT;
    this.root.scale.set(scale);
    this.root.position.set(fit.x, fit.y);
    return scale;
  }

  draw() {
    const { state, L, t } = this;
    const scale = this.fitField();
    const { cols } = L;
    this.drawDitch();
    const outlines = !this.inputDropped();
    const diggable = outlines ? R.allowed(state) : [];
    // The marks only when something about them changed or a flash or puff is playing (45 Graphics a frame otherwise).
    const animating = [...this.marks.values()].some((m) => t - m.flash < FLASH_SECONDS || t - m.puff < PUFF_SECONDS);
    const hover = this.hover ? this.hover.row * cols + this.hover.col : -1;
    const marksKey = `${diggable.map((c) => c.row * cols + c.col).join(',')}|${this.marker.shown}|${this.marker.row}|${state.ditch.join(';')}|${hover}|${scale}`;
    if (animating || this.marksDrawn !== marksKey) this.drawMarks(diggable, outlines, scale);
    // The glow pulses without being redrawn; the hover's stays steady.
    const pulse = 0.8 + 0.2 * Math.cos((2 * Math.PI * t) / GLOW_SECONDS);
    for (const { col, row } of diggable) {
      const k = row * cols + col;
      this.glowViews.get(k).alpha = k === hover ? 1 : pulse;
    }
    this.marksDrawn = animating ? '' : marksKey;
    this.drawWin();
    this.drawVila(scale);
    this.drawDragons();
    this.drawEffects();
    this.drawControls(scale);
  }

  /** Each cell's marks: the diggable cells' soft outlines, the keys' marker, a red flash, a puff of earth; and the
   *  objects in the ditch hidden. */
  drawMarks(diggable, outlines, scale) {
    const { state, L, t } = this;
    const { iso, cols, rows } = L;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const k = row * cols + col;
        const view = this.objectViews.get(k);
        if (view) view.visible = !R.inDitch(state, col, row);
        const g = this.markViews.get(k).clear();
        const corners = diamond(col, row, iso).flatMap((p) => [p.x, p.y]);
        // A diggable cell's glow (D49): a soft gold fill, a dark halo and a bright gold line, the lines in screen px.
        const glow = this.glowViews.get(k).clear();
        glow.visible = diggable.some((c) => c.col === col && c.row === row);
        if (glow.visible) {
          const hovered = this.hover?.col === col && this.hover?.row === row;
          glow.poly(corners).fill({ color: 0xffe27a, alpha: hovered ? 0.55 : 0.3 });
          glow.poly(corners).stroke({ color: 0x1b2433, width: 7 / scale, alpha: 0.55 });
          glow.poly(corners).stroke({ color: 0xffe27a, width: (hovered ? 5 : 3) / scale, alpha: 1 });
        }
        if (this.marker.shown && !state.ditch.length && col === 0 && row === this.marker.row && outlines) {
          g.poly(corners).stroke({ color: 0xffffff, width: 5 / scale, alpha: 0.95 }); // white: it shows on the gold glow
        }
        const m = this.marks.get(k);
        if (m && t - m.flash < FLASH_SECONDS) g.poly(corners).stroke({ color: 0xff3b30, width: 4, alpha: 1 - (t - m.flash) / FLASH_SECONDS });
        if (m && t - m.puff < PUFF_SECONDS) {
          const p = iso.toScreen(col + 0.5, row + 0.5);
          const k2 = (t - m.puff) / PUFF_SECONDS;
          for (let i = 0; i < 5; i += 1) {
            const a = (i / 5) * Math.PI * 2;
            g.circle(p.x + Math.cos(a) * L.W * 0.25 * k2, p.y + Math.sin(a) * L.W * 0.12 * k2 - L.W * 0.05, L.W * (0.08 - 0.05 * k2));
          }
          g.fill({ color: 0x8a6440, alpha: 0.8 * (1 - k2) });
        }
      }
    }
  }

  /** The ditch through its cells' centres, from the soggy edge, joined only between consecutive cells (a U-turn keeps
   *  a bank between its two sides); at the win on down the brook's bank. Redrawn only when it changes. */
  drawDitch() {
    const { ditch } = this.state;
    const won = this.state.reason === 'won';
    const key = `${ditch.join(';')}|${won}`;
    if (key === this.ditchDrawn) return;
    this.ditchDrawn = key;
    const points = this.ditchPoints();
    const line = (g, color, width) => {
      if (points.length < 2) return;
      g.moveTo(points[0].x, points[0].y);
      for (const p of points.slice(1)) g.lineTo(p.x, p.y);
      g.stroke({ color, width, cap: 'round', join: 'round' });
    };
    this.banks.clear();
    this.floorTop.clear();
    line(this.banks, 0x4a3420, 58); // the banks
    line(this.banks, 0x8a6440, 40); // the wall: shows between the banks and the floor drawn 4 px lower
    line(this.floorTop, 0x6b4a2c, 40);
  }

  /** The ditch's line in hundredths of a tile: the soggy edge, each cell's centre, and at the win down the brook's bank. */
  ditchPoints() {
    const { ditch, cols } = this.state;
    if (!ditch.length) return [];
    const s = R.LAYOUT.strip * 100;
    const pts = [{ x: -s, y: (ditch[0][0] + 0.5) * 100 }, ...ditch.map(([r, c]) => ({ x: (c + 0.5) * 100, y: (r + 0.5) * 100 }))];
    if (this.state.reason === 'won') pts.push({ x: cols * 100 + s, y: pts.at(-1).y });
    return pts;
  }

  drawWin() {
    const { end, t } = this;
    if (!end?.water) return;
    const pts = this.ditchPoints();
    const steps = (t - end.water.start) / end.water.per; // segments filled
    const g = this.water.clear();
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length && i - 1 < steps; i += 1) {
      const k = Math.min(1, steps - (i - 1));
      g.lineTo(pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k);
    }
    g.stroke({ color: 0x4f9fdc, width: 26, cap: 'round', join: 'round' });
    if (t >= end.bloomAt && !end.bloomed) {
      end.bloomed = true;
      // The irises bloom (each its variant's bloom, keeping its depth), the víla turns happy.
      for (const [k, view] of this.objectViews) {
        if (view.kind !== 'iris') continue;
        const row = Math.floor(k / this.state.cols);
        const col = k % this.state.cols;
        const bloom = this.objectView('bloom', this.meadow.variants[row][col]);
        bloom.position.copyFrom(view.position);
        bloom.zIndex = view.zIndex;
        this.objects.addChild(bloom);
        view.destroy({ children: true }); // a placeholder's letter too
        this.objectViews.set(k, bloom);
      }
      if (this.art.vila.happy) {
        const happy = this.vilaView(this.art.vila.happy);
        this.root.addChildAt(happy, this.root.getChildIndex(this.vila));
        this.vila.destroy();
        this.vila = happy;
      }
    }
  }

  drawVila(scale) {
    const { vila } = this.L;
    const wobble = this.t - this.wobbleAt < WOBBLE_SECONDS ? Math.sin((this.t - this.wobbleAt) * 40) * 3 : 0;
    this.vila.position.set(vila.x + vila.w / 2 + wobble, vila.feet);
    // The bubble: to her left, its top at her head but never under the HUD's bar.
    const line = this.line && this.t < this.line.until ? this.line : null;
    this.bubble.visible = !!line;
    if (!line) return;
    const text = this.bubbleText;
    if (text.text !== line.text) text.text = line.text;
    if (this.textScale !== scale) {
      this.textScale = scale;
      text.style.fontSize = Math.max(24, TEXT_PX / scale);
      text.resolution = scale;
    }
    const pad = 10;
    const w = text.width + 2 * pad;
    const h = text.height + 2 * pad;
    this.bubble.position.set(vila.x - w, Math.max(vila.y, this.barBottom() + 4));
    text.position.set(pad, pad);
    this.bubbleBack.clear().roundRect(0, 0, w, h, 14).fill({ color: 0xfffbea, alpha: 0.95 }).stroke({ color: 0x2b2340, width: 2, alpha: 0.4 });
  }

  drawEffects() {
    for (const fx of [...this.effects]) {
      const k = (this.t - fx.at) / (fx.until - fx.at);
      if (k >= 1) {
        fx.view.destroy({ children: true }); // a flung placeholder's letter too
        this.effects.splice(this.effects.indexOf(fx), 1);
        continue;
      }
      if (fx.fling) {
        if (!fx.from) fx.from = { x: fx.view.position.x, y: fx.view.position.y };
        fx.view.position.set(fx.from.x - this.L.W * 0.6 * k, fx.from.y - this.L.W * 1.2 * k + this.L.W * 0.8 * k * k);
        fx.view.rotation = -2 * k;
        fx.view.alpha = 1 - k;
      }
    }
    for (const act of this.acts) {
      if (!act?.shot) continue;
      const k = Math.min(1, (this.t - act.shot.at) / SHOT_SECONDS);
      act.shot.view.position.set(act.P.x, act.P.y + (act.c.y - act.P.y) * k);
    }
  }

  drawControls(scale) {
    const left = R.usesLeft(this.state);
    const dropped = this.inputDropped();
    this.tileViews.forEach(({ view, dragon, obstacle, dots, tile }, d) => {
      const spent = left[d] <= 0;
      dragon.alpha = spent ? 0.35 : 1;
      obstacle.alpha = spent ? 0.35 : 1;
      if (dots.drawn !== left[d]) { // redrawn only when its uses change
        dots.drawn = left[d];
        dots.clear();
        for (let i = 0; i < this.state.uses[d]; i += 1) {
          const x = TILE_ICONS.pad + TILE_ICONS.dragon.w / 2 + (i - (this.state.uses[d] - 1) / 2) * TILE_ICONS.dotGap;
          dots.circle(x, tile.h - TILE_ICONS.dotY, TILE_ICONS.dot / 2);
          if (i < left[d]) dots.fill(0xffe27a);
          else dots.stroke({ color: 0xffe27a, width: 2, alpha: 0.6 });
        }
      }
      view.scale.set(this.pulse(this.pulses.tiles[d]));
    });
    const key = `${this.state.ditch.join(';')}|${this.state.left}|${this.state.outcome}`;
    if (this.undoable.key !== key) this.undoable = { key, value: R.canUndo(this.state) };
    this.undoView.alpha = !dropped && this.undoable.value ? 1 : 0.45;
    this.undoView.scale.set(this.pulse(this.pulses.undo));
    if (this.undoScale !== scale) {
      this.undoScale = scale;
      this.undoLabel.style.fontSize = TEXT_PX / scale;
      this.undoLabel.resolution = scale;
      this.undoLabel.scale.set(1);
      const room = this.L.undo.w - 6; // the button's inside
      if (this.undoLabel.width > room) this.undoLabel.scale.set(room / this.undoLabel.width);
    }
  }

  pulse(at) {
    const k = (this.t - at) / PULSE_SECONDS;
    return k >= 0 && k < 1 ? 1 + 0.1 * Math.sin(Math.PI * k) : 1;
  }

  // ------------------------------------------------------------------- loop ---

  tick(ticker) {
    try {
      this.update(Math.min(0.1, ticker.deltaMS / 1000));
    } catch (error) {
      console.error('Minigame error — ending the round.', error);
      this.rememberWon = true; // never replayed
      this.complete('failure');
    }
  }

  update(dt) {
    if (this.finished) return;
    const { width, height } = this.app.screen;
    if (!(width > 0 && height > 0)) return;
    if ((this.touch && height > width) || this.hud.skipMenuOpen() || this.hud.helpOpen()) {
      this.queue = [];
      this.paused = true;
      // draw() doesn't run while paused: the glows and the hover are input's, so they go now (D49).
      for (const glow of this.glowViews.values()) glow.visible = false;
      this.marksDrawn = '';
      this.hover = null;
      this.setCursor('');
      this.fitField(); // the field follows a resize behind the skip menu too
      return;
    }
    if (this.paused) { // a pause ended: the guard again (a double tap on the skip menu's Zpět lands on the canvas)
      this.paused = false;
      this.queue = [];
      this.guardClosed = true;
      this.quietSince = performance.now();
    }
    this.t += dt;
    if (this.guardClosed && performance.now() - this.quietSince >= TAP_GUARD_MS) this.guardClosed = false;
    if (!this.guardClosed && !this.hintShown) {
      this.hintShown = true;
      this.say(this.cfg.labels.start, R.START_HINT_SECONDS, true);
    }
    const queue = this.queue;
    this.queue = [];
    for (const item of queue) {
      if (this.inputDropped()) break; // the rest dropped too (the hold began, or the round ended)
      this.handle(item);
    }
    this.hover = this.mouse && !this.inputDropped() ? this.hoverCell(this.mouse) : null;
    this.setCursor(this.hover ? 'pointer' : '');
    this.advanceActs(dt);
    if (this.end && this.t >= this.end.resultAt) {
      this.complete(this.state.outcome);
      return;
    }
    this.draw();
    const { score } = R.hudView(this.state);
    if (score !== this.lastScore) this.hud.setScore((this.lastScore = score));
  }

  complete(outcome) {
    if (this.finished) return;
    this.finished = true;
    this.app.ticker.remove(this.tick);
    keepAudioAwake(false);
    this.unbind();
    this.reported = outcome === 'victory' ? 'victory' : 'failure';
    const { left, moves } = this.state ?? { left: 0, moves: 1 };
    // One result line on a win, "Tahy navíc: 5": the HUD shows it only with all four numbers (true ones).
    this.onComplete(this.reported, this.reported === 'victory' ? { hits: left, total: moves, percent: Math.floor((100 * left) / moves), target: 0 } : {});
  }

  unbind() {
    window.removeEventListener('keydown', this.handleKey);
    this.app.canvas.removeEventListener('pointerdown', this.handlePointer);
    this.app.canvas.removeEventListener('pointerup', resumeAudio);
    this.app.canvas.removeEventListener('pointermove', this.handleMove);
    this.app.canvas.removeEventListener('pointerleave', this.handleLeave);
    this.hud.skipBtn?.removeEventListener('click', this.skipOpened);
    this.hud.helpBtn?.removeEventListener('click', this.skipOpened);
    this.setCursor('');
  }

  destroy() {
    // Remembered once the run is over: won (a new meadow next time) or not (the same one after a loss or a skip).
    if (this.meadow && !this.destroyed) {
      this.remember({ seed: this.meadow.seed, key: this.key, won: this.reported === 'victory' || this.rememberWon, ended: true });
    }
    this.destroyed = true;
    keepAudioAwake(false);
    this.finished = true;
    this.app.ticker.remove(this.tick);
    this.unbind();
    this.root.destroy({ children: true });
  }
}
