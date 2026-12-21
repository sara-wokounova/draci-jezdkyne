import './styles/main.css';
import './styles/playtest.css';
import { createPixiStage } from './engine/pixiStage.js';
import { VisualRenderer } from './engine/visualRenderer.js';
import { MinigameManager } from './engine/minigames/minigameManager.js';
import { DEFAULTS, worldScale } from './engine/minigames/dragonAttack.js';
import { DEFAULTS as BADGER } from './engine/minigames/badgerRules.js';
import { DEFAULTS as ZUBR, LEVELS } from './engine/minigames/zubrRules.js';
import { DEFAULTS as DITCH, LEVELS as DITCH_LEVELS, RANGES as DR, pickSeed, seedOf, trapFloor } from './engine/minigames/ditchRules.js';
import { lastMeadowInfo } from './engine/minigames/ditchDig.js';
import { DEFAULTS as HERB_DEFAULTS, normalize as herbNormalize } from './engine/minigames/herbRules.js';
import { isPlainObject } from './engine/minigames/configRules.js';
import { Howler } from 'howler';
import { AudioManager } from './engine/audioManager.js';
import { effectsOutput, loadTestSound, resumeAudio, setEffectsVolume } from './engine/sfx.js';
import { AutoSave } from './engine/autoSave.js';
import { fullscreenOnTap } from './engine/inputController.js';
import { TAP_GUARD_MS } from './engine/uiController.js';

// The play-test page (D33): one round of a minigame at a time, its main numbers on sliders, the URL the only state (a
// tester sends Sára the link). Nothing is sent anywhere; a strouha round remembers its meadow for the tab in
// sessionStorage (vn:ditchDig:lastMeadow, D47), nothing else is stored. `?game=jezevci` plays the badger cubs rescue
// (D42), `?game=zubr` the wisent's song (D46, with a level select: `level=`), `?game=strouha` the víly's ditch (D47:
// the level select, a rows select, the meadow's seed), `?game=trezalka` the night search for the silver St John's wort
// (D50: the level select, its floors); without it, the beaver battle, as before.

const [ROZA, EMMA, ANNA] = DEFAULTS.dragons; // in DEFAULTS' order (spec() too)
// [group, URL key, label, min, max, step, default, hint]; spec() passes each value into the game's config.
const SLIDERS = [
  ['Bobři', 'count', 'Počet bobrů', 10, 50, 1, DEFAULTS.beavers.count],
  ['Bobři', 'spacing', 'Rozestup (px)', 100, 400, 5, DEFAULTS.beavers.spacingPx],
  ['Bobři', 'speed', 'Rychlost (px/s)', 60, 200, 5, DEFAULTS.beavers.speed],
  ['Bobři', 'speedUp', 'Zrychlení na konci (×)', 1, 3, 0.1, DEFAULTS.beavers.speedUp],
  ['Kolo', 'win', 'Potřeba zasáhnout (%)', 0, 100, 5, DEFAULTS.winPercent.normal],
  ['Kolo', 'flights', 'Nálety každého draka', 1, 15, 1, DEFAULTS.flightsPerDragon],
  ['Róza', 'rozaFly', 'Rychlost letu (px/s)', 200, 700, 10, ROZA.speed],
  ['Róza', 'rozaShot', 'Rychlost ohně (px/s)', 300, 1200, 20, ROZA.attack.speed],
  ['Emma', 'emmaFly', 'Rychlost letu (px/s)', 200, 700, 10, EMMA.speed],
  ['Emma', 'emmaShot', 'Rychlost blesku (px/s)', 200, 900, 10, EMMA.attack.speed],
  ['Anna', 'annaFly', 'Rychlost letu (px/s)', 200, 700, 10, ANNA.speed],
  ['Anna', 'annaShot', 'Rychlost trnu (px/s)', 150, 600, 10, ANNA.attack.speed],
  ['Anna', 'annaAngle', 'Úhel trnu (°)', -175, -95, 5, ANNA.attack.angleDeg, '−90 = dozadu, −180 = nahoru'],
  ['Anna', 'annaGravity', 'Tíže trnu', 300, 1500, 20, ANNA.attack.gravity],
  ['Anna', 'annaWait', 'Čekání mezi trny (%)', 0, 100, 1, Math.round(ANNA.attack.refireAfter * 100), '% doby letu trnu'],
];
const SEVEN_CUBS = [1, 1, 1, 2, 2]; // D42's layout (9 is the default since D44)
const sum = (list) => list.reduce((a, b) => a + b, 0);
const BADGER_SLIDERS = [
  ['Kolo', 'cubs', 'Jezevčat (7 nebo 9)', 7, 9, 2, sum(BADGER.holeCubs), `7 = ${SEVEN_CUBS.join('-')}, 9 = ${BADGER.holeCubs.join('-')}`],
  ['Kolo', 'current', 'Rychlost proudu (px/s)', 20, 150, 5, BADGER.currentSpeed.normal],
  ['Kolo', 'mother', 'Máma zachrání', 0, 3, 1, BADGER.motherSaves.normal],
  ['Voda', 'firstFlood', 'První zaplavení (s)', 2, 15, 0.5, BADGER.firstFlood],
  ['Voda', 'floodGap', 'Mezi zaplaveními (s)', 3, 15, 0.5, BADGER.floodGap],
  ['Voda', 'cubGap', 'Mezi jezevčaty z jedné nory (s)', 1, 6, 0.25, BADGER.cubGap],
  ['Chytání', 'branch', 'Délka větve (px)', 50, 160, 5, BADGER.branchLength],
  ['Chytání', 'reach', 'Dosah za konec větve (px)', 0, 40, 1, BADGER.reach],
  ['Chytání', 'dive', 'Doba střemhlavého letu (s)', 0.15, 1, 0.05, BADGER.dive.down],
  ['Chytání', 'miss', 'Čekání po minutí (s)', 0, 3, 0.1, BADGER.dive.missCooldown],
  ['Draci', 'rozaFly', 'Róza: rychlost letu (px/s)', 120, 500, 10, BADGER.dragons[0].speed],
  ['Draci', 'emmaFly', 'Emma: rychlost letu (px/s)', 120, 500, 10, BADGER.dragons[1].speed],
  ['Draci', 'annaFly', 'Anna: rychlost letu (px/s)', 120, 500, 10, BADGER.dragons[2].speed],
  // Last in the link; a link without rise= gets the default 1.3, rise=1 turns the speed-up off (D43).
  ['Kolo', 'rise', 'Zrychlení proudu u vysoké vody (×)', 1, 3, 0.05, BADGER.currentRise.normal, '1 = bez zrychlení'],
];
// The wisent's song (D46). A default given by level ({ easy, normal, hard }) makes a per-level slider: it jumps to the
// level's default when the level changes and is passed as { [level]: value }.
const ZUBR_SLIDERS = [
  ['Kolo', 'mistakes', 'Chyb do útoku', 1, 8, 1, ZUBR.mistakes],
  ['Kolo', 'red', 'Rubínčiny tóny na frázi', 0, 3, 1, ZUBR.rubinka],
  ['Načasování', 'echoLead', 'Ozvěna začíná před posledním tónem (s)', 0, 1, 0.05, ZUBR.echoLead],
  ['Načasování', 'followLag', 'Odpuštění po zhasnutí hvězdy (s)', 0, 2, 0.1, ZUBR.followLag],
  ['Načasování', 'anticipate', 'Odpuštění před rozsvícením (s)', 0, 0.5, 0.05, ZUBR.anticipate],
  ['Načasování', 'restartPause', 'Pauza pro nový začátek (doby)', 1, 8, 0.25, ZUBR.restartPause],
  ['Tichý hlas', 'burst', 'Ťuknutí najednou', 1.5, 6, 0.1, ZUBR.voice.burst],
  ['Tichý hlas', 'calm', 'Ťuknutí za sekundu', 1, 8, 0.125, ZUBR.voice.calm],
  ['Píseň', 'beat', 'Doba (s)', 0.3, 1, 0.05, ZUBR.beat],
];
// The víly's ditch (D47): per-level sliders as the wisent's; the rows select and the seed are its own (`rows=`, `seed=`
// after the sliders in the link). The trap window's ends never go below 1 − slack and stay low ≤ high (its floors hook).
const levelTable = (pick) => Object.fromEntries(DITCH_LEVELS.map((level) => [level, pick(level)]));
const STROUHA_SLIDERS = [
  ['Kolo', 'slack', 'Rezerva tahů', ...DR.slack, 1, DITCH.slack, 'tahy navíc nad nejkratší strouhu'],
  ['Kolo', 'uses', 'Použití každého draka', ...DR.uses, 1, DITCH.uses],
  ['Louka', 'iris', 'Hustota kosatců', ...DR.iris, 0.01, levelTable((l) => DITCH.density[l].iris)],
  ['Louka', 'obstacle', 'Hustota překážek', ...DR.obstacle, 0.01, levelTable((l) => DITCH.density[l].obstacle)],
  ['Louka', 'cols', 'Sloupců', ...DR.cols, 1, DITCH.cols],
  // D49: how much the cheapest ditch winds, and how far the dragons' dots force it round (Normální's are provisional).
  ['Louka', 'wind', 'Klikatost', ...DR.wind, 1, DITCH.wind, 'o kolik políček je nejkratší strouha delší než rovná'],
  ['Louka', 'squeeze', 'Objížďka kvůli drakům', ...DR.squeeze, 1, DITCH.squeeze, 'o kolik políček je nejkratší strouha delší než nejkratší cesta kolem kosatců'],
  ['Past', 'trapLo', 'Past: od', ...DR.trapEnd, 1, levelTable((l) => DITCH.trapWindow[l][0]), 'o kolik tahů prohraje přímá cesta'],
  ['Past', 'trapHi', 'Past: do', ...DR.trapEnd, 1, levelTable((l) => DITCH.trapWindow[l][1])],
];
// The night search for the silver St John's wort (D50): per-level sliders as the wisent's. The game raises `time` to
// what every forest can be won in, the glint range to the light and the glades' range to the light + 80: its floors
// hook shows those played values on the sliders.
const HERB_SLIDERS = [
  ['Kolo', 'time', 'Do svítání (s)', 30, 120, 1, HERB_DEFAULTS.time],
  ['Bludičky', 'wisps', 'Počet bludiček', 0, 10, 1, HERB_DEFAULTS.wisps],
  ['Bludičky', 'daze', 'Zmatení (s)', 0.3, 2, 0.1, HERB_DEFAULTS.daze],
  ['Světlo', 'light', 'Poloměr světla', 100, 300, 5, HERB_DEFAULTS.lightRadius],
  ['Světlo', 'glint', 'Dohled na třpyt', 150, 400, 10, HERB_DEFAULTS.glintRange],
  ['Čenich', 'sniffCooldown', 'Nabíjení čenichu (s)', 0, 20, 0.5, HERB_DEFAULTS.sniff.cooldown],
  ['Čenich', 'sniffShow', 'Šipka svítí (s)', 0.5, 4, 0.1, HERB_DEFAULTS.sniff.show],
  ['Mýtiny', 'gladeRange', 'Dohled na mýtiny', 240, 400, 10, HERB_DEFAULTS.gladeRange],
  ['Drak', 'speed', 'Rychlost letu', 150, 450, 10, HERB_DEFAULTS.speed],
];
const GAMES = {
  beavers: {
    game: 'beavers', // never written into its URL: the page as before D42
    sliders: SLIDERS,
    scene: { background: { type: 'image', src: 'assets/backgrounds/dam_02.png' } }, // behind the battle in the game
    music: ['battle', 'assets/music/battle.mp3'],
    heading: 'Zkušební nálet na bobry',
    field: true,
    spec: beaverSpec,
  },
  jezevci: {
    game: 'jezevci',
    sliders: BADGER_SLIDERS,
    scene: { background: { type: 'image', src: 'assets/backgrounds/badger_flood.png' } }, // the game draws on it
    music: ['zachrana', 'assets/music/zachrana.mp3'],
    heading: 'Zkušební záchrana jezevčat',
    field: false, // the field is always the background's rectangle
    spec: badgerSpec,
  },
  zubr: {
    game: 'zubr',
    sliders: ZUBR_SLIDERS,
    scene: { background: { type: 'image', src: 'assets/backgrounds/mountain_meadow.png' } }, // the game draws on it
    music: null, // the round has no music: only the song sounds (D46)
    heading: 'Zkušební píseň pro zubra',
    field: false,
    levels: true, // the level select
    tones: true, // synthesised tones: the latency line, the audio set up at the page's load and inside the Hrát click
    spec: zubrSpec,
  },
  strouha: {
    game: 'strouha',
    sliders: STROUHA_SLIDERS,
    scene: { background: { type: 'image', src: 'assets/backgrounds/vily_meadow_iso.png' } }, // the game draws on it
    music: ['vily_magic', 'assets/music/vily_magic.mp3'],
    heading: 'Zkušební strouha pro víly',
    field: false,
    levels: true,
    spec: strouhaSpec,
    floors: strouhaFloors,
    beforeRound: () => { // after a win Hrát plays a new meadow; the address bar follows (a drag back fired no change)
      if (lastOutcome === 'victory') pageSeed = randomSeed();
      writeUrl();
    },
    afterRound: showMeadow,
    params: () => [['rows', rowsSelect.value], ['seed', String(pageSeed)]],
  },
  trezalka: {
    game: 'trezalka',
    sliders: HERB_SLIDERS,
    scene: { background: { type: 'image', src: 'assets/backgrounds/forest_night_meadow.png' } }, // behind the game, as in a2_noc
    music: ['night_forest', 'assets/music/night_forest.mp3'],
    heading: 'Zkušební hledání třezalky',
    // No field= in the link: the view is at least 800 × 600 game px, wider on a wider screen (more forest in view).
    field: false,
    levels: true,
    spec: herbSpec,
    floors: herbFloors,
    beforeRound: writeUrl, // the address bar right before the round (a drag back to where it began fired no change)
  },
};
const asked = new URLSearchParams(location.search).get('game');
const GAME = asked && asked !== 'beavers' && Object.hasOwn(GAMES, asked) ? GAMES[asked] : GAMES.beavers;

const root = document.querySelector('#game-root');
const panel = document.querySelector('#pt-panel');
const play = document.querySelector('#pt-play');
const link = document.querySelector('#pt-link');
const copied = document.querySelector('#pt-copied');

document.title = GAME.heading;
document.querySelector('#pt-heading').textContent = GAME.heading;
root.setAttribute('aria-label', GAME.heading);
document.querySelector('#pt-field-note').hidden = !GAME.field;
const inUrl = GAME !== GAMES.beavers; // the beaver page's links stay as they were before D42
document.querySelector('#pt-defaults').href = inUrl ? `playtest.html?game=${GAME.game}` : 'playtest.html';
document.querySelector(`#pt-switch [data-game="${GAME.game}"]`).setAttribute('aria-current', 'page');
const levelSelect = document.querySelector('#pt-level');
document.querySelector('#pt-level-row').hidden = !GAME.levels;
const strouha = GAME === GAMES.strouha;
const rowsSelect = document.querySelector('#pt-rows');
const newMeadow = document.querySelector('#pt-new');
const meadowLine = document.querySelector('#pt-meadow');
document.querySelector('#pt-rows-row').hidden = !strouha;
// rows= and seed= before readUrl (params() reads them): 4, 5 or 6, else 6 (D49); a whole number reduced to 32 bits (mulberry32
// would play a bigger one as another), else a random seed, written back by the load's writeUrl.
const urlParams = new URLSearchParams(location.search);
rowsSelect.value = ['4', '5', '6'].includes(urlParams.get('rows')) ? urlParams.get('rows') : '6';
const askedSeed = (urlParams.get('seed') ?? '').trim() === '' ? NaN : Number(urlParams.get('seed'));
let pageSeed = seedOf(askedSeed) ?? randomSeed();
let lastOutcome = null; // the last round's on this page
const shows = {}; // each slider's shown value (setSlider writes through it, dispatching nothing)
document.querySelector('#pt-latency').hidden = !GAME.tones;
const inputs = buildSliders(document.querySelector('#pt-sliders'));
readUrl();

const stage = await createPixiStage(document.querySelector('#pixi-host'));
const visuals = new VisualRenderer(stage, { characters: {} });
const minigames = new MinigameManager(stage, { root });
// The game's own saved volumes, read only (same origin, the story id): this page never saves them (only a strouha round
// remembers its meadow for the tab, D47).
const volumes = AutoSave.readSettings('draci-jezdkyne-z-vlpu'); // read only: both save keys stay as they are
// A game without music still gets the manager: its hidden-page mute (D22) covers the effects too.
const audio = new AudioManager(GAME.music ? { [GAME.music[0]]: GAME.music[1] } : {}, volumes.musicVolume);
setEffectsVolume(volumes.effectsVolume);
if (GAME.music) audio.playMusic(GAME.music[0]); // starts with the page's first input (D22) and loops for the whole visit
// The page's first Howl now, so Howler's one-time context replacement (a non-44.1 kHz device) happens before any round,
// not after the Hrát click has resumed the context the tones use; it also arms Howler's first-touch unlock.
if (GAME.tones) loadTestSound();
fullscreenOnTap(); // Android testers play the game's field (D12)
window.__vn = { stage, minigames, audio }; // the check scripts' hook, as in the game

visuals.render(GAME.scene);
writeUrl();
// Pixi applies a new size a frame after the resize event, so the background and the link's field size follow then.
let resizeFrame = 0;
window.addEventListener('resize', () => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => {
    visuals.render(GAME.scene);
    updateLink();
  });
});

for (const input of Object.values(inputs)) input.addEventListener('change', writeUrl);
rowsSelect.addEventListener('change', writeUrl);
// A level change: the per-level sliders jump to that level's defaults; every other value stays (no reload).
levelSelect.addEventListener('change', () => {
  levelDefaults();
  GAME.floors?.(); // every page's floors hook (the třezalka's depend on its speed, which a level change keeps)
  writeUrl();
});
// A held Enter presses a panel button once (sliders keep their key repeats).
panel.addEventListener('keydown', (event) => {
  if (event.repeat && event.target.closest('button')) event.preventDefault();
});

document.querySelector('#pt-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(link.value);
    copied.hidden = false;
    setTimeout(() => { copied.hidden = true; }, 1500);
  } catch {
    // No clipboard, or refused (a phone's tap may have gone to its fullscreen request): copy by hand.
    link.focus();
    link.setSelectionRange(0, link.value.length);
  }
});

let playing = false;
newMeadow.addEventListener('click', () => {
  if (playing) return;
  pageSeed = randomSeed();
  playRound();
});
// Enter and Space are attacks during a round: they don't press the HUD's skip buttons (as inputController does in the
// game, D33); the result's Pokračovat takes them.
document.addEventListener('keydown', (event) => {
  if (playing && (event.key === 'Enter' || event.key === ' ') && event.target.closest?.('.minigame-hud') && !event.target.closest('.mg-result, .mg-help, .mg-help-btn')) {
    event.preventDefault();
  }
});
play.addEventListener('click', () => playRound());
async function playRound() {
  if (playing) return; // Enter, an attack key, would otherwise start a second round
  playing = true;
  // In Safari a click doesn't focus a button: the focus could stay on a select, and arrows (the ditch's moves) would
  // change it during the round.
  document.activeElement?.blur?.();
  panel.hidden = true;
  GAME.beforeRound?.();
  if (GAME.tones) { // inside the click: the tones' bus on the live context, resumed by a user activation
    effectsOutput();
    resumeAudio();
    setTimeout(showLatency, 1500);
  }
  const level = GAME.levels ? levelSelect.value : 'normal'; // the beavers' and the badger's sliders set Normální's values
  lastOutcome = await minigames.run(GAME.spec(level), { difficulty: level });
  if (GAME.tones) showLatency();
  GAME.afterRound?.();
  panel.hidden = false;
  guardPanel();
  playing = false;
}

/** After a strouha round: the meadow played (a fallback said aloud); "Jiná louka" only after a loss. */
function showMeadow() {
  const info = lastMeadowInfo();
  meadowLine.hidden = info?.seed !== pageSeed; // a skip before the generation leaves no line
  meadowLine.textContent = `Louka č. ${pageSeed}${info?.fallback ? ' (náhradní louka: s těmito hodnotami se žádná nenašla)' : ''}`;
  newMeadow.hidden = lastOutcome !== 'failure';
}

function randomSeed() {
  return pickSeed(null, { seed: null }, Math.random); // the game's own rule for a new seed
}

function buildSliders(container) {
  const found = {};
  const groups = new Map();
  for (const [group, key, label, min, max, step, value, hint] of GAME.sliders) {
    if (!groups.has(group)) {
      const section = document.createElement('section');
      section.className = 'pt-group';
      section.append(Object.assign(document.createElement('h2'), { textContent: group }));
      container.append(section);
      groups.set(group, section);
    }
    const row = document.createElement('label');
    row.className = 'pt-row';
    const input = Object.assign(document.createElement('input'), { type: 'range', min, max, step, name: key });
    input.value = String(isPlainObject(value) ? value.normal : value);
    const output = document.createElement('output');
    const show = () => { output.textContent = input.value.replace('-', '−'); };
    input.addEventListener('input', (event) => {
      show();
      // A person moving it (readUrl's and levelDefaults' own events only show values): the page's floors, then the
      // link field (a drag back to where it began fires no change).
      if (event.isTrusted) {
        GAME.floors?.(input);
        if (!GAME.field) updateLink(); // a field size reads the stage, maybe not made yet: those pages follow on change
      }
    });
    shows[key] = show;
    row.append(Object.assign(document.createElement('span'), { textContent: label }), input, output);
    groups.get(group).append(row);
    if (hint) groups.get(group).append(Object.assign(document.createElement('small'), { className: 'pt-hint', textContent: `(${hint})` }));
    found[key] = input;
    show();
  }
  return found;
}

/** A link's values into the sliders. Missing, blank or not a number: the default. A number is written as
 *  String(Number(raw)) (the slider puts ' 40', '+40' or '40.' at its midpoint) and the slider clamps it to its
 *  range and rounds it to its step itself, with clean decimals. */
function readUrl() {
  const params = new URLSearchParams(location.search);
  // The level first, then its defaults into the per-level sliders, then the link's own values.
  if (GAME.levels && LEVELS.includes(params.get('level'))) levelSelect.value = params.get('level');
  if (GAME.levels) levelDefaults();
  for (const [key, input] of Object.entries(inputs)) {
    const raw = params.get(key);
    if (raw === null || raw.trim() === '' || !Number.isFinite(Number(raw))) continue;
    input.value = String(Number(raw));
    input.dispatchEvent(new Event('input')); // its shown value
  }
  GAME.floors?.(); // the page's floors on the link's final values (no slider moved)
}

/** A slider's value from code: its shown number follows, no event (the floors hook isn't re-entered). */
function setSlider(key, value) {
  inputs[key].value = String(value);
  shows[key]();
}

/** The per-level sliders at the selected level's defaults. */
function levelDefaults() {
  for (const [, key, , , , , value] of GAME.sliders) {
    if (!isPlainObject(value)) continue;
    inputs[key].value = String(value[levelSelect.value]);
    inputs[key].dispatchEvent(new Event('input')); // its shown value
  }
}

function query() {
  const values = Object.entries(inputs).map(([key, input]) => [key, input.value]);
  const head = inUrl ? [['game', GAME.game], ...(GAME.levels ? [['level', levelSelect.value]] : [])] : [];
  return new URLSearchParams([...head, ...values, ...(GAME.params?.() ?? [])]);
}

/** The audio's own latency figure (base + output), once a round's context runs; Safari reports none. */
function showLatency() {
  const ctx = Howler.ctx;
  if (ctx?.state !== 'running') return;
  const out = ctx.outputLatency;
  document.querySelector('#pt-latency').textContent = Number.isFinite(out) && out > 0
    ? `Zpoždění zvuku: ${Math.round(((ctx.baseLatency || 0) + out) * 1000)} ms`
    : 'Zpoždění zvuku: nehlášeno';
}

/** The values into the address bar (written on `change`, not on every `input`: Safari throws after 100 history
 *  calls in a short time) and the link field. */
function writeUrl() {
  try {
    history.replaceState(null, '', `?${query()}`);
  } catch {
    // Refused (too many calls): the link field below is built from the sliders anyway.
  }
  updateLink();
}

/** The link to send: always playtest.html, the sliders' values, and the tester's field in game px (information
 *  for Sára, never read back: the game plays somewhat differently by screen, D33). */
function updateLink() {
  const url = new URL('playtest.html', location.href);
  url.search = String(query());
  if (GAME.field) {
    const { width, height } = stage.app.screen;
    const scale = worldScale(height);
    url.search += `&field=${Math.round(width / scale)}x${Math.round(height / scale)}`;
  }
  link.value = url.href;
}

function value(key) {
  return Number(inputs[key].value);
}

function badgerSpec() {
  // New objects: BADGER (the game's DEFAULTS) is never written to.
  const speeds = [value('rozaFly'), value('emmaFly'), value('annaFly')];
  return {
    type: 'badgerRescue',
    title: 'Záchrana jezevčat',
    allowSkip: true,
    config: {
      holeCubs: value('cubs') === 7 ? SEVEN_CUBS : BADGER.holeCubs,
      currentSpeed: { normal: value('current') },
      currentRise: { normal: value('rise') }, // per level, like the others: Lehká stays without it
      motherSaves: { normal: value('mother') },
      firstFlood: value('firstFlood'),
      floodGap: value('floodGap'),
      cubGap: value('cubGap'),
      branchLength: value('branch'),
      reach: value('reach'),
      dive: { ...BADGER.dive, down: value('dive'), up: value('dive'), missCooldown: value('miss') },
      dragons: BADGER.dragons.map((dragon, i) => ({ ...dragon, speed: speeds[i] })),
    },
  };
}

function zubrSpec(level) {
  // New objects: ZUBR (the game's DEFAULTS) is never written to.
  return {
    type: 'zubrMelody', // its title the game's own (HUD_TEXTS), as in the story
    allowSkip: true,
    config: {
      mistakes: { [level]: value('mistakes') },
      rubinka: { [level]: value('red') },
      echoLead: value('echoLead'),
      followLag: value('followLag'),
      anticipate: value('anticipate'),
      restartPause: value('restartPause'),
      voice: { burst: value('burst'), calm: value('calm') },
      beat: value('beat'),
    },
  };
}

function strouhaSpec(level) {
  return {
    type: 'ditchDig', // its title the game's own (HUD_TEXTS)
    allowSkip: true,
    config: {
      slack: { [level]: value('slack') },
      uses: { [level]: value('uses') },
      density: { [level]: { iris: value('iris'), obstacle: value('obstacle') } },
      trapWindow: { [level]: [value('trapLo'), value('trapHi')] },
      wind: { [level]: value('wind') },
      squeeze: { [level]: value('squeeze') },
      cols: value('cols'),
      rows: Number(rowsSelect.value),
      seed: pageSeed, // the page always passes its seed: it wins in pickSeed
    },
  };
}

/** The trap window as normalize plays it: both ends at least 1 − slack, then low ≤ high (a moved trap slider pushes the
 *  other; else the high is raised to the low). `moved`: the slider a person moved, if any. Values only through
 *  setSlider; the sliders' min stays −9 (a min changed by code clamps the value silently). */
function strouhaFloors(moved) {
  const floor = trapFloor(value('slack'));
  for (const key of ['trapLo', 'trapHi']) if (value(key) < floor) setSlider(key, floor);
  if (value('trapLo') > value('trapHi')) {
    if (moved === inputs.trapHi) setSlider('trapLo', value('trapHi'));
    else setSlider('trapHi', value('trapLo'));
  }
}

function herbSpec(level) {
  return {
    type: 'herbSearch', // its title the game's own (HUD_TEXTS)
    allowSkip: true,
    config: {
      time: { [level]: value('time') },
      wisps: { [level]: value('wisps') },
      daze: { [level]: value('daze') },
      lightRadius: { [level]: value('light') },
      glintRange: { [level]: value('glint') },
      sniff: { show: value('sniffShow'), cooldown: { [level]: value('sniffCooldown') } },
      gladeRange: value('gladeRange'),
      speed: value('speed'),
    },
  };
}

/** The values the třezalka plays shown on their sliders: its own normalize on what Hrát would pass (the time for the
 *  speed and the level's wisps on the way, the glint range and the glades' range for the light), each rounded up to its
 *  slider's step (a range input rounds to the nearest step, which could show a value under the floor). */
function herbFloors() {
  const level = levelSelect.value;
  const played = herbNormalize(herbSpec(level).config, level);
  for (const [key, floor] of [['time', played.time], ['glint', played.glintRange], ['gladeRange', played.gladeRange]]) {
    const min = Number(inputs[key].min);
    const step = Number(inputs[key].step);
    const shown = Number((min + Math.ceil((floor - min) / step - 1e-9) * step).toFixed(6));
    if (shown > value(key)) setSlider(key, shown);
  }
}

function beaverSpec() {
  // New objects: DEFAULTS is never written to.
  const [roza, emma, anna] = DEFAULTS.dragons.map((dragon) => ({ ...dragon, attack: { ...dragon.attack } }));
  roza.speed = value('rozaFly');
  roza.attack.speed = value('rozaShot');
  emma.speed = value('emmaFly');
  emma.attack.speed = value('emmaShot');
  anna.speed = value('annaFly');
  anna.attack.speed = value('annaShot');
  anna.attack.angleDeg = value('annaAngle');
  anna.attack.gravity = value('annaGravity');
  anna.attack.refireAfter = value('annaWait') / 100;
  return {
    type: 'dragonAttack',
    title: 'Dračí nálet na bobry', // the game's (a longer title wraps the top bar on small phones)
    allowSkip: true,
    config: {
      background: { sprite: null }, // the dam is drawn behind, as in the game
      beavers: { count: value('count'), spacingPx: value('spacing'), speed: value('speed'), speedUp: value('speedUp') },
      winPercent: { normal: value('win') },
      flightsPerDragon: value('flights'),
      dragons: [roza, emma, anna],
    },
  };
}

/** Back after a round, the panel ignores taps and keys until TAP_GUARD_MS have passed without one (the rest of a
 *  double tap on Pokračovat, a child still tapping), as Ano does (D27); then Hrát has the focus. */
function guardPanel() {
  panel.inert = true;
  panel.classList.add('pt-guarded'); // pointer-events: none, for browsers without inert
  let timer = 0;
  const arm = (event) => {
    // Without inert (old browsers) only pointer-events guard the panel: keys pressed inside it are held back too.
    if (event?.type === 'keydown' && panel.contains(event.target)) event.preventDefault();
    clearTimeout(timer);
    timer = setTimeout(() => {
      document.removeEventListener('pointerdown', arm, true);
      document.removeEventListener('keydown', arm, true);
      panel.inert = false;
      panel.classList.remove('pt-guarded');
      play.focus({ preventScroll: true }); // a plain focus would scroll a phone's panel to the bottom
    }, TAP_GUARD_MS);
  };
  document.addEventListener('pointerdown', arm, true);
  document.addEventListener('keydown', arm, true);
  arm();
}
