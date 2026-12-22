import { AlphaFilter, Container, Graphics, GraphicsContext, Matrix, Rectangle, Sprite, Texture, TilingSprite } from 'pixi.js';
import { keepAudioAwake, playSound, resumeAudio, sound } from '../sfx.js';
import { DEFAULTS as DRAGON_DEFAULTS, createDragonGraphic, soundEntry, tryLoadTexture } from './dragonAttack.js';
import * as R from './herbRules.js';

/** The HUD's own texts for this game type (registered with its factory; a scene's title and labels still win). */
export const HUD_TEXTS = {
  title: 'Stříbrná třezalka',
  labels: {
    score: 'Třezalka',
    resultHits: 'Nalezeno: {hit} z {total}',
    resultLose: 'Svítá…',
    instructions: 'Veď Bezzubku prstem, myší nebo šipkami. Najdi tři snítky!',
    action: 'Čenichej',
  },
};

// The ground plane in ground px, drawn through the rules' projection (R.ISO; the camera is an offset on the world
// containers). A height z is subtracted on screen. The light's and the stay ellipses assume its scale (a ground circle of
// radius r: a screen ellipse r × r/2).
const { ISO, HERB } = R;
const screenOf = (p, z = 0) => { const s = ISO.toScreen(p.x, p.y); return { x: s.x, y: s.y - z }; };
const groundOf = (x, y) => { const g = ISO.toGround(x, y); return { x: g.u, y: g.v }; };
const NIGHT = 0x0b1026;
const DAWN = 0x2a2840; // the sky before dawn: the overlay's tint in the round's last 20 %
const ROSE = 0xb06a80; // a lost round: the dawn breaks
const BAND = 0.88; // the overlay between the light and the glade range
const LOST_ALPHA = 0.15;
// The dragon in game px round its drawn body: the placeholder's width (the art's drawn wingspan) and height, its stay box
// [x0, y0, x1, y1] (a finger on it makes her hover; rule 3's snaps are judged by this box with the art too) and its body's
// core (the 0.55 fade over a lit herb). The art has its own hover box and core (dragonGraphic).
const DRAGON = { w: R.DRAGON_ART.wingspan * R.DRAGON_ART.scale, h: 70, core: [-30, -18, 30, 18] };
DRAGON.stay = [-DRAGON.w / 2, -DRAGON.h / 2, DRAGON.w / 2, DRAGON.h / 2];
// The dragon's art is painted in daylight (the víly ditch's Bezzubka) and drawn above the night: a cool moonlight tint on
// both strips (Sára on the gate-1 mock-up: "it looks okay"; 0xffffff would show her own light). The placeholder untinted.
const DRAGON_TINT = 0xc4cce6;
const WISP_UP = HERB.glintUp + 2; // a wisp's glow (near the glint's, so its height gives nothing away)
const { SNAP } = R;
const ARROW = { length: 70, gap: 10, far: 0x4a90ff, near: 0xff5a2a };
const TREE_FADE = { alpha: 0.35, seconds: 0.15 };
const CAMERA_EASE = 0.2; // s to the daze loop's centre and back
const WISP_MOVE = 0.3; // s a moved wisp fades out where it was and in at its new place
const BURST_SECONDS = 0.8;
// Arrows and WASD by event.code (Caps Lock and Shift don't matter): [screen x, screen y].
const UP = [0, -1];
const DOWN = [0, 1];
const LEFT = [-1, 0];
const RIGHT = [1, 0];
const KEYS = { ArrowUp: UP, KeyW: UP, ArrowDown: DOWN, KeyS: DOWN, ArrowLeft: LEFT, KeyA: LEFT, ArrowRight: RIGHT, KeyD: RIGHT }; // ↑ and W: one direction
const lerpColor = (a, b, k) => {
  const ch = (shift) => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
/** The keys held → the ground direction: a single arrow in its screen direction, two along the ground's axes (the 8
 *  directions 45° apart on the ground). Opposite keys cancel. */
function keyDirection(codes) {
  let sx = 0;
  let sy = 0;
  for (const code of new Set(codes.map((c) => KEYS[c]).filter(Boolean))) { sx += code[0]; sy += code[1]; }
  return sx || sy ? { x: sx + sy, y: sy - sx } : null;
}

// The placeholders where a tree's picture is missing (D7): drawn once, shared; a variant takes look `variant % 4`.
const TREE_LOOK = [
  (g) => g.rect(-5, -46, 10, 46).fill(0x3b2a1c).circle(0, -92, 46).fill(0x1e3a26).circle(-18, -78, 26).fill(0x23432b),
  (g) => g.rect(-5, -44, 10, 44).fill(0x3b2a1c).ellipse(0, -96, 50, 42).fill(0x1b3523).circle(16, -84, 24).fill(0x24452c),
  (g) => g.rect(-6, -52, 12, 52).fill(0x40301f).ellipse(0, -100, 44, 48).fill(0x264a2c).circle(-12, -116, 20).fill(0x2d5333),
  (g) => g.rect(-4, -30, 8, 30).fill(0x3b2a1c).poly([0, -148, 40, -28, -40, -28]).fill(0x16301f),
].map((draw) => draw(new GraphicsContext()));

/**
 * The night search for the silver St John's wort (D50). The rules live in herbRules.js (pure, played by the node
 * checks); this class draws the isometric forest round the dragon (the camera follows it), turns the pointer and the
 * keys into a target or a direction every frame and steps the rules through advance(), on the round's own clock (paused
 * in portrait on a touch device and while the skip menu is open).
 */
export class HerbSearchMinigame {
  constructor({ app, layer, config, hud, onComplete, difficulty }) {
    this.app = app;
    this.layer = layer;
    this.hud = hud;
    this.onComplete = onComplete;
    this.cfg = R.normalize(config ?? {}, difficulty);
    this.sounds = Object.fromEntries(Object.keys(R.DEFAULTS.sounds).map((name) => [name, soundEntry(this.cfg.sounds[name], `sounds.${name}`)]));
    this.root = new Container();
    this.finished = false;
    this.paused = false;
    this.pointer = null; // the held pointer: { id, x, y (game px), latch, afterFind }
    this.keys = new Set(); // the arrows and WASD held (event.code)
    this.target = null; // the ground point flown to: { x, y, held }
    this.sniffQueued = false;
    this.steered = false; // the pill hides at the first steering input or sniff
    this.facing = 'downRight'; // the round starts facing front-right
    this.dazeBlend = 0; // the camera between the dragon (0) and the daze loop's centre (1)
    this.bursts = [];
    this.ghosts = [];
    this.touch = matchMedia('(pointer: coarse)').matches;
    this.tick = this.tick.bind(this);
    this.onPointerDown = this.onPointerDown.bind(this);
    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerUp = this.onPointerUp.bind(this);
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onBlur = this.onBlur.bind(this);
    this.onContextMenu = (event) => event.preventDefault(); // Android's long press
    this.onAction = this.onAction.bind(this);
    this.onAnyInput = () => R.noteInput(this.state); // a tap, click or key anywhere (after a loss: its end waits for quiet)
  }

  async start() {
    this.layer.addChild(this.root);
    keepAudioAwake(true);
    resumeAudio();
    for (const entry of Object.values(this.sounds)) if (entry) sound(entry.src);
    const seed = this.cfg.seed ?? Math.floor(Math.random() * 2 ** 32); // a new forest every round
    this.forest = R.generate(this.cfg, seed);
    this.trees = R.placeTrees(this.forest, seed);
    this.state = R.createState(this.cfg, this.forest);
    this.hud.setScore((this.lastScore = R.hudView(this.state).score));
    const names = Object.keys(R.DEFAULTS.assets);
    const textures = await Promise.all(names.map((name) => tryLoadTexture(this.cfg.assets[name])));
    if (this.finished) return; // skipped while loading
    this.tex = Object.fromEntries(names.map((name, i) => [name, textures[i]]));
    this.build();
    this.actionButton = this.hud.addAction(this.onAction); // no button while loading
    const canvas = this.app.canvas;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, this.onPointerUp);
    canvas.addEventListener('pointerup', resumeAudio);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onBlur);
    document.addEventListener('pointerdown', this.onAnyInput, true);
    document.addEventListener('keydown', this.onAnyInput, true);
    this.app.ticker.add(this.tick);
  }

  // ---------------------------------------------------------------- building ---

  build() {
    const { cfg, tex, forest } = this;
    this.floor = tex.floor ? new TilingSprite({ texture: tex.floor, width: 1, height: 1 }) : new Graphics();
    if (tex.floor) this.floor.tileScale.set(1024 / tex.floor.width); // the tile drawn 1024 game px

    // World A (the camera's offset): the dark frame beyond the world, the glades, the trees by depth.
    this.worldA = new Container();
    const { width: W, height: H } = cfg.world;
    const out = 20000;
    const corner = (x, y) => { const s = screenOf({ x, y }); return [s.x, s.y]; };
    const frame = new Graphics()
      .poly([...corner(-out, -out), ...corner(W + out, -out), ...corner(W + out, H + out), ...corner(-out, H + out)]).fill({ color: 0x000000, alpha: 0.5 })
      .poly([...corner(0, 0), ...corner(W, 0), ...corner(W, H), ...corner(0, H)]).cut();
    this.gladeViews = forest.clearings.map((c, i) => this.gladeView(c, i));
    const glades = new Container();
    glades.addChild(...this.gladeViews);
    this.treeLayer = new Container();
    this.treeLayer.sortableChildren = true;
    this.treeViews = this.trees.map((tree) => {
      const view = this.treeView(tree.variant);
      const s = screenOf(tree);
      view.position.set(s.x, s.y);
      view.zIndex = tree.x + tree.y; // the ground depth: nearer is drawn later
      return view;
    });
    this.treeAlpha = this.trees.map(() => 1);
    if (this.treeViews.length) this.treeLayer.addChild(...this.treeViews);
    this.worldA.addChild(frame, glades, this.treeLayer);

    // The night: one radial texture (the soft light hole and the band's step to opaque at the glade range) and four
    // rectangles round it, in one container (one blend: no seam), tinted together.
    this.lightTexture = this.makeLightTexture();
    this.hole = new Sprite(this.lightTexture);
    this.hole.anchor.set(0.5);
    this.rest = new Graphics();
    this.night = new Container();
    this.night.addChild(this.hole, this.rest);
    this.nightFilter = null;

    // World B: the moonlit copies, the herbs, the shadow and the ring on the ground, the dragon and the lights above it.
    this.worldB = new Container();
    this.copyViews = forest.clearings.map((c, i) => this.gladeView(c, i, true));
    const copies = new Container();
    copies.addChild(...this.copyViews);
    this.herbViews = this.state.herbs.map((h) => {
      const view = this.herbView();
      const s = screenOf(h);
      view.position.set(s.x, s.y);
      return view;
    });
    const herbs = new Container();
    herbs.addChild(...this.herbViews);
    const m = ISO.groundMatrix();
    this.ground = new Container();
    this.ground.setFromMatrix(new Matrix(m.a, m.b, m.c, m.d, m.tx, m.ty));
    this.shadow = new Graphics().ellipse(0, 0, 34, 34).fill({ color: 0x000000, alpha: 0.35 });
    this.ring = new Graphics().circle(0, 0, 22).stroke({ color: 0xfff4c8, width: 4, alpha: 0.8 });
    this.ring.visible = false;
    this.ground.addChild(this.shadow, this.ring);
    this.dragonView = this.dragonGraphic();
    this.sparkles = new Graphics();
    this.glintViews = this.state.herbs.map(() => this.starView(0xeef4ff));
    this.wispViews = this.state.wisps.map(() => this.starView(0xe8f0ff));
    this.wispClearing = this.state.wisps.map((w) => w.clearing);
    this.wispSince = this.state.wisps.map(() => -Infinity);
    this.lights = new Container();
    this.lights.addChild(...this.glintViews, ...this.wispViews);
    this.effects = new Graphics();
    this.arrow = new Graphics();
    this.worldB.addChild(copies, herbs, this.ground, this.dragonView, this.sparkles, this.lights, this.effects, this.arrow);

    this.dawnBar = new Graphics();
    this.root.addChild(this.floor, this.worldA, this.night, this.worldB, this.dawnBar);
  }

  /** The soft light hole and the band's step, white with an alpha profile (tinted by the container's colour). */
  makeLightTexture() {
    const { lightRadius: light, gladeRange: glade } = this.cfg;
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext('2d');
    const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    const at = (d) => Math.max(0, Math.min(1, d / glade));
    gradient.addColorStop(0, 'rgba(255,255,255,0)');
    gradient.addColorStop(at(light - R.LIGHT_EDGE), 'rgba(255,255,255,0)');
    gradient.addColorStop(at(light), `rgba(255,255,255,${BAND})`);
    gradient.addColorStop(at(glade - R.LIGHT_EDGE), `rgba(255,255,255,${BAND})`);
    gradient.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, size, size);
    return Texture.from(canvas);
  }

  /** A glade (or its moonlit copy) on its ground ellipse, `sizes.clearing` radii wide. */
  gladeView(c, i, copy = false) {
    const width = this.cfg.sizes.clearing * c.r;
    const texture = c.start ? this.tex.clearingStart : this.tex[`clearing${1 + (i % 3)}`];
    const s = screenOf(c);
    let view;
    if (texture) {
      view = new Sprite(texture);
      view.anchor.set(0.5);
      view.width = width;
      view.height = width / 2;
    } else {
      view = new Graphics().ellipse(0, 0, width / 2, width / 4).fill(copy ? 0xc8d8ff : 0x4a6b3c);
      if (c.start && !copy) view.circle(0, -4, 7).fill(0xff9a3a).circle(0, -5, 3.5).fill(0xfff0a0); // Soňa's little fire
    }
    view.position.set(s.x, s.y);
    view.alpha = 0;
    return view;
  }

  treeView(variant) {
    const texture = this.tex[`tree${variant + 1}`];
    if (!texture) {
      // The placeholder drawn once into a texture per look: ~650 sprites batch, ~650 vector Graphics didn't (a few
      // fps in software rendering).
      const look = variant % TREE_LOOK.length;
      this.placeholderTrees ??= [];
      if (!this.placeholderTrees[look]) {
        const g = new Graphics(TREE_LOOK[look]);
        const b = g.getLocalBounds();
        this.placeholderTrees[look] = { texture: this.app.renderer.generateTexture({ target: g, resolution: 2 }), anchor: [-b.x / b.width, -b.y / b.height] };
        g.destroy();
      }
      const { texture: t, anchor } = this.placeholderTrees[look];
      const view = new Sprite(t);
      view.anchor.set(...anchor); // the trunk's foot
      return view;
    }
    const view = new Sprite(texture);
    view.anchor.set(0.5, 1); // the trunk's foot, padded into its cell by the crop script
    view.scale.set(R.TREE.w / texture.width);
    return view;
  }

  herbView() {
    if (this.tex.herb) {
      const view = new Sprite(this.tex.herb);
      view.anchor.set(0.5, 1);
      view.scale.set(HERB.h / this.tex.herb.height);
      return view;
    }
    const g = new Graphics().moveTo(0, 0).lineTo(0, -34).stroke({ color: 0xb8c4d0, width: 3 })
      .ellipse(-8, -16, 8, 3).fill(0xd8e0ea).ellipse(8, -24, 8, 3).fill(0xd8e0ea);
    for (const [x, y] of [[0, -38], [-12, -30], [12, -34]]) g.star(x, y, 5, 6, 2.5).fill(0xf6f0b0);
    return g;
  }

  starView(color) {
    const view = new Graphics().circle(0, 0, 12).fill({ color, alpha: 0.25 }).star(0, 0, 4, 9, 2.5).fill(color).circle(0, 0, 2.5).fill(0xffffff);
    view.blendMode = 'add';
    view.alpha = 0;
    return view;
  }

  /** The dragon: its two strips' frames (both needed: one set for all four facings would turn its back on the camera),
   *  tinted by the moonlight, in a container mirrored for the right-hand facings; else the vector placeholder. */
  dragonGraphic() {
    const view = new Container();
    const { frames, cell, anchor, scale, stay } = R.DRAGON_ART;
    const strip = (base) => Array.from({ length: frames }, (_, i) => new Texture({ source: base.source, frame: new Rectangle(i * cell[0], 0, cell[0], cell[1]) }));
    const { dragonFront: front, dragonBack: back } = this.tex;
    const fits = (t) => t?.width === frames * cell[0] && t.height === cell[1]; // a strip of another size: not this art
    if (fits(front) && fits(back)) {
      this.dragonFrames = { down: strip(front), up: strip(back) };
      this.flapTime = 0;
      this.dragonSprite = new Sprite(this.dragonFrames.down[0]);
      this.dragonSprite.anchor.set(anchor[0] / cell[0], anchor[1] / cell[1]); // the body centre
      this.dragonSprite.scale.set(scale);
      this.dragonSprite.tint = DRAGON_TINT;
      view.addChild(this.dragonSprite);
      // The art's boxes: the hover box every frame's extent (the riders' heads stand ~47 game px above the body, front
      // frame 3's raised wing 53; a press there on a wisp's glow or a glade outside the placeholder's box still snaps,
      // rule 3, D52); the core as wide as the placeholder's (the riders and the body, no wings) and as tall as the art.
      this.stayBox = stay;
      this.coreBox = [DRAGON.core[0], stay[1], DRAGON.core[2], stay[3]];
      return view;
    }
    this.stayBox = DRAGON.stay;
    this.coreBox = DRAGON.core;
    const color = DRAGON_DEFAULTS.dragons[0].color; // Bezzubka (Róza and Soňa ride her)
    view.addChild(createDragonGraphic(DRAGON.w, DRAGON.h, color, -1)); // its head down-left, as the art's front frames
    return view;
  }

  /** The flap on the round's clock (10 fps flying, 6 hovering; still in a pause), the set by the facing (a turn keeps
   *  the frame index). */
  flap(hovering) {
    if (!this.dragonSprite) return;
    const t = this.state.t;
    this.flapTime += (t - (this.flapAt ?? t)) * (hovering ? R.DRAGON_ART.hoverFps : R.DRAGON_ART.fps);
    this.flapAt = t;
    const set = this.dragonFrames[this.facing.startsWith('up') ? 'up' : 'down'];
    this.dragonSprite.texture = set[Math.floor(this.flapTime) % set.length];
  }

  // ------------------------------------------------------------------ the view ---

  /** game px per CSS px; the view is at least 800 × 600 game px on every screen. */
  layout() {
    const { width, height } = this.app.screen;
    const scale = Math.min(height / R.VIEW_HEIGHT, width / R.VIEW_MIN_WIDTH);
    this.root.scale.set(scale);
    this.view = { w: width / scale, h: height / scale, scale };
    return this.view;
  }

  /** The HUD bar's bottom and left in game px (D15), read once per screen size. */
  barBox() {
    const { width, height } = this.app.screen;
    const key = `${width}x${height}|${screen.orientation?.angle ?? window.orientation}`; // a 180° turn moves the notch
    if (this.bar?.key !== key) {
      const rect = this.app.canvas.getBoundingClientRect();
      this.bar = { key, bottom: (this.hud.coveredTop() - rect.top) / this.view.scale, left: (this.hud.coveredLeft() - rect.left) / this.view.scale };
    }
    return this.bar;
  }

  /** The ground point the camera centres (the daze loop's centre while dazed, eased there and back). */
  cameraGround() {
    const d = this.state.dragon;
    const k = this.dazeBlend;
    return { x: d.x + (d.cx - d.x) * k, y: d.y + (d.cy - d.y) * k };
  }

  /** The world containers' offset: the dragon's ground point at the centre of the area under the HUD bar (unclamped). */
  cameraOffset() {
    const { w, h } = this.view;
    const top = this.barBox().bottom;
    const c = screenOf(this.cameraGround());
    return { x: w / 2 - c.x, y: top + (h - top) / 2 - c.y };
  }

  /** The snap radius in game px: 30, or 22 CSS px where that is more (a phone's fingers). */
  snapRadius() {
    return Math.max(SNAP.game, SNAP.css / this.view.scale);
  }

  /** A pointer event's point in game px on the screen. */
  pointOf(event) {
    const rect = this.app.canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / this.view.scale, y: (event.clientY - rect.top) / this.view.scale };
  }

  /** A game screen point in the world's drawn coordinates. */
  worldOf(p) {
    return { x: p.x - this.offset.x, y: p.y - this.offset.y };
  }

  body() {
    return screenOf(this.state.dragon, R.ALTITUDE);
  }

  // ------------------------------------------------------------------- input ---

  onPointerDown(event) {
    resumeAudio();
    if (this.paused || !this.state || this.state.outcome || event.button !== 0 || !this.offset) return; // not while paused
    try { this.app.canvas.setPointerCapture(event.pointerId); } catch { /* a synthetic event */ }
    const p = { id: event.pointerId, ...this.pointOf(event), latch: null, afterFind: null };
    this.pointer = p; // the newest pointer steers
    this.steered = true;
    const w = this.worldOf(p);
    // Rule 3, only at the press and never inside the placeholder's stay box (rules 1 and 2 first; the art's larger hover
    // box would cover glints at Těžká's light edge, D52): a glint, a wisp's glow or a moonlit glade under the press snaps
    // the target to it and latches it while the finger stays.
    if (!this.litHerbAt(w) && !this.inStay(w, DRAGON.stay)) {
      const light = this.lightAt(w);
      if (light) p.latch = { ...light, at: { x: p.x, y: p.y } };
    }
    this.applyHeld();
  }

  onPointerMove(event) {
    if (!this.pointer || event.pointerId !== this.pointer.id) return;
    Object.assign(this.pointer, this.pointOf(event));
  }

  onPointerUp(event) {
    if (!this.pointer || event.pointerId !== this.pointer.id) return;
    this.release();
  }

  /** The held pointer let go (or dropped): a snapped or latched target is kept, a stay keeps the hover, a free target
   *  becomes the point the finger mapped to, released (the dragon slows as it arrives). */
  release() {
    if (this.target?.held) this.target = { ...this.target, held: false };
    if (this.pointer?.afterFind) this.target = null;
    this.pointer = null;
  }

  onKeyDown(event) {
    resumeAudio();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (KEYS[event.code]) {
      event.preventDefault(); // no page scroll
      this.keys.add(event.code); // repeats too: a key already held while the round loads (or after a blur) arrives so
      if (!event.repeat) this.steered = true;
      if (this.pointer) this.pointer.latch = null; // a key press ends any latch
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) this.sniffQueued = true;
    }
  }

  onKeyUp(event) {
    this.keys.delete(event.code);
  }

  /** The window lost the focus or the page was hidden: no stuck key, no stuck finger (its target kept). */
  onBlur() {
    this.keys.clear();
    if (this.pointer) this.release();
  }

  onAction() {
    resumeAudio(); // its press never reaches the canvas
    this.sniffQueued = true;
  }

  /** A lit herb's sprite within the snap radius of a world point (unfound, its light alpha above 0), or null. */
  litHerbAt(w) {
    const snap = this.snapRadius();
    let best = null;
    let bestD = Infinity;
    for (const h of this.state.herbs) {
      if (h.found || R.lightAlpha(this.cfg, R.dist(h, this.state.dragon)) <= 0) continue;
      const s = screenOf(h);
      const dx = Math.max(s.x - HERB.w / 2 - w.x, 0, w.x - s.x - HERB.w / 2);
      const dy = Math.max(s.y - HERB.h - w.y, 0, w.y - s.y);
      const d = Math.hypot(dx, dy);
      if (d <= snap && d < bestD) { best = h; bestD = d; }
    }
    return best;
  }

  /** Inside a stay box round the dragon's drawn body (by default the hover box: the art's, else the placeholder's) or with
   *  its ground point within STAY_RADIUS of the shadow. */
  inStay(w, box = this.stayBox) {
    const b = this.body();
    const [x0, y0, x1, y1] = box;
    if (w.x >= b.x + x0 && w.x <= b.x + x1 && w.y >= b.y + y0 && w.y <= b.y + y1) return true;
    return R.dist(groundOf(w.x, w.y), this.state.dragon) <= R.STAY_RADIUS;
  }

  /** The light a press is on: a herb's glint or a wisp's glow (alpha ≥ SNAP_ALPHA) wins over a moonlit glade's copy
   *  (fade ≥ SNAP_ALPHA, near its drawn centre); each within the snap radius of where it is drawn. */
  lightAt(w) {
    const { state } = this;
    const snap = this.snapRadius();
    const within = (p, z) => { const s = screenOf(p, z); return Math.hypot(s.x - w.x, s.y - w.y); };
    let best = null;
    let bestD = snap;
    state.herbs.forEach((h, i) => {
      if (h.found || R.glintAlpha(state, h) < R.SNAP_ALPHA) return;
      const d = within(h, HERB.glintUp);
      if (d <= bestD) { best = { kind: 'herb', index: i, ground: { x: h.x, y: h.y } }; bestD = d; }
    });
    state.wisps.forEach((wi, i) => {
      if (R.glintAlpha(state, wi) < R.SNAP_ALPHA || state.t < this.wispSince[i] + WISP_MOVE) return;
      const d = within(wi, WISP_UP);
      if (d <= bestD) { best = { kind: 'wisp', index: i, clearing: wi.clearing, ground: { x: wi.x, y: wi.y } }; bestD = d; }
    });
    if (best) return best;
    bestD = snap;
    state.forest.clearings.forEach((c, i) => {
      if (R.gladeFade(state, i) < R.SNAP_ALPHA) return;
      const d = within(c, 0);
      if (d <= bestD) { best = { kind: 'glade', index: i, ground: { x: c.x, y: c.y } }; bestD = d; }
    });
    return best;
  }

  /** The held pointer's rules on its current point, every frame: (1) a lit herb (at the press or when the finger
   *  arrives), a latch while it holds, (2) the dragon: stay, (4) otherwise the finger's vector from the drawn body, from
   *  the shadow (rule 3 latches only at the press). */
  applyHeld() {
    const p = this.pointer;
    if (!p || !this.offset) return;
    const snap = this.snapRadius();
    const moved = (q) => Math.hypot(p.x - q.x, p.y - q.y) > snap; // a touch's jitter doesn't count
    if (p.afterFind) {
      if (!moved(p.afterFind)) { this.target = null; return; }
      p.afterFind = null; // after a latched find the dragon hovers until the finger moves on
    }
    const w = this.worldOf(p);
    const herb = this.litHerbAt(w);
    if (herb) {
      p.latch = { kind: 'herb', index: this.state.herbs.indexOf(herb), ground: { x: herb.x, y: herb.y }, at: { x: p.x, y: p.y } };
    }
    if (p.latch && moved(p.latch.at)) p.latch = null;
    if (p.latch) {
      this.target = { ...p.latch.ground, held: false }; // a snapped target always arrives
      return;
    }
    if (this.inStay(w)) {
      this.target = null; // stay: a hover while the finger is there, and after it lifts
      return;
    }
    const b = this.body();
    const v = groundOf(w.x - b.x, w.y - b.y); // the linear part: the top is at the origin
    this.target = { x: this.state.dragon.x + v.x, y: this.state.dragon.y + v.y, held: true };
  }

  /** The rules' input this frame: the keys over the pointer (a held key suspends it), else the target. */
  input() {
    const dir = keyDirection([...this.keys]);
    if (this.keys.size) {
      this.target = null;
      return { dir };
    }
    this.applyHeld();
    return { target: this.target, held: this.target?.held === true };
  }

  // ------------------------------------------------------------------- loop ---

  tick(ticker) {
    try {
      this.update(Math.min(0.1, ticker.deltaMS / 1000));
    } catch (error) {
      console.error('Minigame error — ending the round.', error);
      this.complete('failure');
    }
  }

  update(dt) {
    if (this.finished) return;
    const { width, height } = this.app.screen;
    if (!(width > 0 && height > 0)) return;
    this.layout();
    // Paused in portrait (the rotate hint covers the game, D15) and while the skip menu is open.
    if ((this.touch && height > width) || this.hud.skipMenuOpen()) {
      this.paused = true;
      this.sniffQueued = false; // no sniff from a key pressed meanwhile
      this.offset = this.cameraOffset(); // the view follows a resize behind the skip menu too
      this.draw();
      return;
    }
    this.paused = false;
    const { state } = this;
    this.offset = this.cameraOffset();
    const input = this.input();
    const before = state.t;
    const events = R.advance(state, dt, { ...input, sniff: this.sniffQueued });
    if (state.t > before) this.sniffQueued = false; // a frame with no step keeps the press
    for (const e of events) this.onEvent(e);
    if (this.steered) this.hud.hideInstructions();
    this.dazeBlend = Math.max(0, Math.min(1, this.dazeBlend + (R.dazed(state) ? dt : -dt) / CAMERA_EASE));
    this.offset = this.cameraOffset();
    this.fadeTrees(dt);
    this.draw();
    const { score } = R.hudView(state);
    if (score !== this.lastScore) this.hud.setScore((this.lastScore = score));
    if (R.finished(state)) this.complete(state.outcome);
  }

  onEvent(e) {
    const entry = this.sounds[R.EVENT_SOUNDS[e.type]];
    if (entry) playSound(sound(entry.src), entry.volume);
    const p = this.pointer;
    if (e.type === 'sniff') this.steered = true;
    if (e.type === 'found') {
      this.bursts.push({ herb: e.herb, at: this.state.t });
      // A find through a latch on that herb: the dragon hovers until the finger moves on, not on along its ray.
      if (p?.latch?.kind === 'herb' && p.latch.index === e.herb) {
        p.afterFind = { x: p.x, y: p.y };
        p.latch = null;
        this.target = null;
      }
      if (!p && this.target && R.dist(this.target, this.state.herbs[e.herb]) < 1) this.target = null;
    }
    if (e.type === 'daze') {
      if (p?.latch?.kind === 'wisp') p.latch = null; // after the daze the held finger steers (no second daze)
      if (!p && this.target) this.target = null;
    }
  }

  /** Trees in front of the dragon's ground point over the light ellipse's box fade (and back), so the light shows. */
  fadeTrees(dt) {
    const d = this.state.dragon;
    const s = screenOf(d);
    const L = this.cfg.lightRadius;
    const step = ((1 - TREE_FADE.alpha) / TREE_FADE.seconds) * dt;
    this.trees.forEach((tree, i) => {
      const b = R.treeBox(tree);
      const front = tree.x + tree.y > d.x + d.y && b.x0 < s.x + L && b.x1 > s.x - L && b.y0 < s.y + L / 2 && b.y1 > s.y - L / 2;
      const goal = front ? TREE_FADE.alpha : 1;
      const a = this.treeAlpha[i];
      this.treeAlpha[i] = a < goal ? Math.min(goal, a + step) : Math.max(goal, a - step);
      this.treeViews[i].alpha = this.treeAlpha[i];
    });
  }

  draw() {
    const { state, cfg, view } = this;
    if (!this.offset) this.offset = this.cameraOffset();
    const off = this.offset;
    const d = state.dragon;
    const t = state.t;
    // The floor in screen space, its tiles following the camera.
    if (this.floor instanceof TilingSprite) {
      this.floor.width = view.w;
      this.floor.height = view.h;
      this.floor.tilePosition.set(off.x, off.y);
    } else {
      this.floor.clear().rect(0, 0, view.w, view.h).fill(0x22301f);
    }
    this.worldA.position.set(off.x, off.y);
    this.worldB.position.set(off.x, off.y);

    // The glades' own pictures only in the light (the part it reaches), their moonlit copies while unsearched.
    state.forest.clearings.forEach((c, i) => {
      this.gladeViews[i].alpha = R.lightAlpha(cfg, Math.max(0, R.dist(c, d) - c.r));
      this.copyViews[i].alpha = R.gladeAlpha(state, i);
    });
    state.herbs.forEach((h, i) => {
      const light = h.found ? 0 : R.lightAlpha(cfg, R.dist(h, d));
      this.herbViews[i].alpha = light;
      const glint = this.glintViews[i];
      glint.visible = !h.found;
      const s = screenOf(h, HERB.glintUp);
      glint.position.set(s.x, s.y);
      glint.alpha = h.found ? 0 : R.glintAlpha(state, h);
      const phase = (t + i * 0.37) % 1.2; // a twinkle every ~1.2 s: brighter, never dimmer
      glint.scale.set(1 + 0.4 * Math.max(0, Math.sin((phase / 0.3) * Math.PI)) * (phase < 0.3 ? 1 : 0));
    });
    this.drawWisps();

    // The night round the dragon's ground point.
    const ds = screenOf(d);
    const cx = off.x + ds.x;
    const cy = off.y + ds.y;
    const hw = cfg.gladeRange;
    const hh = cfg.gladeRange / 2;
    this.hole.position.set(cx, cy);
    this.hole.width = 2 * hw;
    this.hole.height = 2 * hh;
    const x0 = cx - hw;
    const x1 = cx + hw;
    const y0 = cy - hh;
    const y1 = cy + hh;
    const g = this.rest.clear();
    const box = (x, y, w, h) => { if (w > 0 && h > 0) g.rect(x, y, w, h); };
    box(0, 0, view.w, y0);
    box(0, y1, view.w, view.h - y1);
    box(0, y0, x0, y1 - y0);
    box(x1, y0, view.w - x1, y1 - y0);
    g.fill(0xffffff);
    let tint = NIGHT;
    const dawnFrom = 0.8 * cfg.time;
    if (t > dawnFrom) tint = lerpColor(NIGHT, DAWN, Math.min(1, (t - dawnFrom) / (cfg.time - dawnFrom)));
    if (state.outcome === 'failure') {
      const k = Math.min(1, (t - state.decidedAt) / cfg.dawnHold);
      tint = lerpColor(DAWN, ROSE, k);
      if (!this.nightFilter) {
        this.nightFilter = new AlphaFilter({ alpha: 1 });
        this.night.filters = [this.nightFilter];
      }
      this.nightFilter.alpha = 1 - (1 - LOST_ALPHA) * k;
    }
    this.hole.tint = tint;
    this.rest.tint = tint;

    // The shadow, the ring, the dragon.
    this.shadow.position.set(d.x, d.y);
    const ring = this.target && !this.keys.size && !R.dazed(state) && !state.outcome;
    this.ring.visible = Boolean(ring);
    if (ring) this.ring.position.set(this.target.x, this.target.y);
    const body = this.body();
    this.dragonView.position.set(body.x, body.y);
    const sv = ISO.toScreen(d.vx, d.vy); // the velocity on screen (the projection is linear)
    this.facing = R.facing(this.facing, sv.x, sv.y, R.dazed(state));
    this.dragonView.scale.x = this.facing.endsWith('Right') ? -1 : 1; // the art's own sets face left
    this.flap(Math.hypot(sv.x, sv.y) < R.HOVER);
    this.dragonView.alpha = this.overHerb(body) ? 0.55 : 1;
    this.drawSparkles(body);
    this.drawEffects();
    this.drawArrow(body);
    this.drawDawn();
    if (this.actionButton) {
      const ready = R.canSniff(state);
      this.actionButton.classList.toggle('cooling', !ready);
      const charge = cfg.sniffCooldown > 0 ? Math.min(1, 1 - (state.sniffReadyAt - t) / cfg.sniffCooldown) : 1;
      this.actionButton.style.setProperty('--charge', String(Math.max(0, charge)));
    }
  }

  /** An unfound herb's sprite in the light over the dragon's core (no wings): the dragon at 0.55, the herb seen. */
  overHerb(body) {
    const { state, cfg } = this;
    return state.herbs.some((h) => {
      if (h.found || R.lightAlpha(cfg, R.dist(h, state.dragon)) <= 0) return false;
      const s = screenOf(h);
      const [x0, y0, x1, y1] = this.coreBox;
      return s.x - HERB.w / 2 < body.x + x1 && s.x + HERB.w / 2 > body.x + x0 && s.y - HERB.h < body.y + y1 && s.y > body.y + y0;
    });
  }

  drawWisps() {
    const { state } = this;
    const t = state.t;
    state.wisps.forEach((w, i) => {
      if (w.clearing !== this.wispClearing[i]) { // it giggled off: fades out where it was, in at its new place
        const view = this.wispViews[i];
        this.ghosts.push({ x: view.x, y: view.y, alpha: view.alpha, at: t });
        this.wispClearing[i] = w.clearing;
        this.wispSince[i] = t;
      }
      const view = this.wispViews[i];
      const s = screenOf(w, WISP_UP);
      view.position.set(s.x, s.y);
      const fadeIn = Math.min(1, (t - this.wispSince[i]) / WISP_MOVE);
      const flicker = 0.8 + 0.2 * Math.sin(t * 13 + i * 2.1) * Math.sin(t * 7.3 + i);
      view.alpha = R.glintAlpha(state, w) * flicker * fadeIn;
      view.tint = R.wispGold(state, w) ? 0xd6f07a : 0xffffff;
    });
  }

  drawSparkles(body) {
    const g = this.sparkles.clear();
    if (!R.dazed(this.state)) return;
    const t = this.state.t;
    for (let k = 0; k < 4; k += 1) {
      const a = t * 6 + (k * Math.PI) / 2;
      g.star(body.x + Math.cos(a) * 34, body.y - 26 + Math.sin(a) * 12, 4, 6, 2).fill(0xfff6a0);
    }
  }

  drawEffects() {
    const g = this.effects.clear();
    const { state } = this;
    const t = state.t;
    const last = state.outcome === 'victory' ? state.herbs.length - 1 : -1;
    this.bursts = this.bursts.filter((b, n) => {
      const k = (t - b.at) / BURST_SECONDS;
      const held = state.outcome === 'victory' && n === this.bursts.length - 1 && last >= 0;
      if (k >= 1 && !held) return false;
      const kk = Math.min(1, k);
      const s = screenOf(state.herbs[b.herb], HERB.glintUp);
      const alpha = held ? Math.max(0.4, 1 - kk) : 1 - kk;
      for (let r = 0; r < 8; r += 1) {
        const a = (r * Math.PI) / 4 + t * 0.6;
        const inner = 8 + 20 * kk;
        g.moveTo(s.x + Math.cos(a) * inner, s.y + Math.sin(a) * inner * 0.7)
          .lineTo(s.x + Math.cos(a) * (inner + 14), s.y + Math.sin(a) * (inner + 14) * 0.7);
      }
      g.stroke({ color: 0xf4f8ff, width: 3, alpha });
      g.circle(s.x, s.y, 6 + 10 * kk).fill({ color: 0xffffff, alpha: alpha * 0.5 });
      return true;
    });
    this.ghosts = this.ghosts.filter((gh) => {
      const k = (t - gh.at) / WISP_MOVE;
      if (k >= 1) return false;
      g.circle(gh.x, gh.y, 10).fill({ color: 0xe8f0ff, alpha: gh.alpha * (1 - k) * 0.6 });
      return true;
    });
  }

  /** The sniff's arrow: from the drawn body along the screen direction from the shadow to the nearest unfound herb,
   *  starting outside the stay box and the stay ellipse, blue far, orange-red near. */
  drawArrow(body) {
    const g = this.arrow.clear();
    const { state } = this;
    const herb = R.nearestHerb(state);
    if (state.t >= state.sniffUntil || !herb || state.outcome) return;
    const a = screenOf(state.dragon);
    const b = screenOf(herb);
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    const start = this.stayExit(u) + ARROW.gap;
    const color = lerpColor(ARROW.far, ARROW.near, R.heat(state));
    const p0 = { x: body.x + u.x * start, y: body.y + u.y * start };
    const p1 = { x: p0.x + u.x * ARROW.length, y: p0.y + u.y * ARROW.length };
    const n = { x: -u.y, y: u.x };
    g.moveTo(p0.x, p0.y).lineTo(p1.x - u.x * 14, p1.y - u.y * 14).stroke({ color, width: 7, cap: 'round' });
    g.poly([p1.x, p1.y, p1.x - u.x * 20 + n.x * 12, p1.y - u.y * 20 + n.y * 12, p1.x - u.x * 20 - n.x * 12, p1.y - u.y * 20 - n.y * 12]).fill(color);
    this.arrowStart = p0; // read by the browser check
  }

  /** How far from the body the ray along u leaves the stay box and the stay ellipse (the shadow's ground circle). */
  stayExit(u) {
    const [x0, y0, x1, y1] = this.stayBox;
    const box = Math.min(u.x ? (u.x > 0 ? x1 : x0) / u.x : Infinity, u.y ? (u.y > 0 ? y1 : y0) / u.y : Infinity);
    // The ellipse: centre ALTITUDE below the body, semi-axes STAY_RADIUS × STAY_RADIUS / 2; its far crossing.
    const a = R.STAY_RADIUS;
    const bb = R.STAY_RADIUS / 2;
    const A = (u.x / a) ** 2 + (u.y / bb) ** 2;
    const B = (-2 * R.ALTITUDE * u.y) / bb ** 2;
    const C = (R.ALTITUDE / bb) ** 2 - 1;
    const disc = B * B - 4 * A * C;
    const ellipse = disc >= 0 ? Math.max(0, (-B + Math.sqrt(disc)) / (2 * A)) : 0;
    return Math.max(box, ellipse);
  }

  /** The dawn bar under the HUD bar at its left: a moon, a sun and the night's time between them. */
  drawDawn() {
    const { view, state, cfg } = this;
    const bar = this.barBox();
    const w = Math.min(0.3 * view.w, 240);
    const h = Math.max(10, 8 / view.scale);
    const x = bar.left;
    const y = bar.bottom + 6;
    const k = Math.min(1, state.t / cfg.time);
    const g = this.dawnBar.clear();
    g.roundRect(x + h, y, w - 2 * h, h, h / 2).fill({ color: 0x000000, alpha: 0.55 });
    g.roundRect(x + h, y, Math.max(h, (w - 2 * h) * k), h, h / 2).fill(lerpColor(0x6a78b8, 0xffc070, k));
    g.circle(x + h / 2, y + h / 2, h / 2).fill(0xe8ecff); // the moon
    g.circle(x + w - h / 2, y + h / 2, h / 2).fill(0xffc94a); // the sun
    this.dawnBox = { x, y, w, h }; // read by the browser check
  }

  complete(outcome) {
    if (this.finished) return;
    this.finished = true;
    this.app.ticker.remove(this.tick);
    keepAudioAwake(false);
    this.unbind();
    const found = this.state?.found ?? 0;
    const total = this.state?.herbs.length ?? 3;
    this.onComplete(outcome === 'victory' ? 'victory' : 'failure', { hits: found, total, percent: Math.floor((100 * found) / total), target: 100 });
  }

  unbind() {
    const canvas = this.app.canvas;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.removeEventListener(type, this.onPointerUp);
    canvas.removeEventListener('pointerup', resumeAudio);
    canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onBlur);
    document.removeEventListener('pointerdown', this.onAnyInput, true);
    document.removeEventListener('keydown', this.onAnyInput, true);
  }

  destroy() {
    keepAudioAwake(false);
    this.finished = true;
    this.app.ticker.remove(this.tick);
    this.unbind();
    // The light texture first (it sits in Pixi's cache, keyed by its canvas, until destroyed) and the loss's filter:
    // root.destroy leaves textures and filters, and a throw there must not keep them.
    this.lightTexture?.destroy(true);
    for (const tree of this.placeholderTrees ?? []) tree?.texture.destroy(true);
    for (const set of Object.values(this.dragonFrames ?? {})) for (const t of set) t.destroy(false); // the frames, not the strip
    this.nightFilter?.destroy();
    this.root.destroy({ children: true });
  }
}
