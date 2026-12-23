# Known issues

Severity: **P0** broken for everyone · **P1** blocks play on some setups · **P2** visible bug · **P3** polish.
"Verified" = confirmed by running/inspecting; "suspected" = read from code, not reproduced.

## Open

### P3 — To try with children: tone and difficulty (Sára, 2026-12-23)
Sára: "zapisuj ty veci, ktere je potreba otestovat na detech, jestli je ton a obtiznost spravne". Her niece's play-tests
decide; add every new tone or difficulty question here.
- The víly's ditch: Normální's `wind` 3 and `squeeze` 2 (D49, provisional).
- The wisent's song: Těžká flawless (D46; one allowed mistake, `mistakes: { hard: 2 }`, is the alternative).
- The badger rescue: the current's speed-up with the water (× 2 Normální, × 1.8 Těžká, D44).
- The night search: `time` per level, keyboard and phone play (the balance P3 below).
- Act 2b/3 (planned; the plan's "To try with children" list, `C:\tmp\claude\plans\act2b-act3.md`): Tesák never
  appearing after the battle, with Emma's "Mrtví na zavolání nepřicházejí" (Sára: a little harsh, soften later if too
  much); the Morana ending's fear of famine (frightening enough, not gruesome); Mora's look as phase 3's boss; phase 3's
  length (2.5–3 minutes) and difficulty. Moved in here as they are built.

### P3 — The ditch's meadow takes longer to generate since D49 (2026-12-21)
D49's rules (the winding, the dragons' detour) accept about 1 candidate in 500 on Normální: generation is 4.5–9× slower
than D47's (~90–130 ms average and up to ~0.75 s at worst on a desktop, ~1.4–3 s on a phone, once per round, the page
frozen meanwhile; behind the "Jak hrát" card on a tab's first round, the bare HUD otherwise). Fix if it matters: a
cheaper candidate draw (one built round a winding route) or the generation split over frames.

### P3 — At 130 % text the ditch's far corner lies under the HUD's bar (D49, 2026-12-21)
At 568×270 with the phone's text at 130 % the bar ends at 170.8 game px and the far corner cell's centre is at 170.0:
the cell (always grass, a start cell) stays tappable on its lower part and by the keys. Sára's condition for the sixth
row was "every cell below the bar" (checked at 100 %). Her call: accept, or take the far corner out of the grid.

### P3 — Three of the ditch's pictures have small flaws (D47, 2026-11-19)
Běska's fly 1 (`art/minigames/vily-ditch/beska_fly1.png`) has both wing tips cut flat by the generated canvas (shown on
half the flap cycle); `beska_act4.png` carries faint halo pixels (alpha 9–40) that make its box 434×288 instead of
~383×263 (only her invisible appear and vanish points move); `burinoha_act3.png` and `beska_act3.png` keep a faint light haze
(alpha 1–8, ~3 % at most) from their cut-out, so a light cloud shows round the dragon for the act frames' ~0.25 s, and
their outlines are a little lighter than fly 0's. The happy víla's edit moved her foot a little: ~2 texture px of its
faint lowest pixels fall outside the neutral's box and are cut. A re-roll (or an outpaint) fixes either; then re-pin its
fit and copy the script's output (CLAUDE.md, Assets).

### P3 — The víly's ditch background is to be improved (Sára, 2026-11-19)
Sára on gate 1's variant D (`vily_meadow_iso.png`): "it still does not look great, but lets start with it and then we
can make a better one". Kept for now; a new background must fit `LAYOUT` as D does (the layout guide in D47), since D49
the 9×6 diamond (`diamondOf`).

### P3 — The night search's art not tried on a phone (D52, 2026-12-21)
Run B's picks are Claude's (the plan's gates were run without her, by the coordinator's instruction; the unused second back
frame 1 and herb are on the review page, `C:\tmp\claude\trezalka-art\runB\review.html`). Sára saw them (2026-12-22): "trezalka
is fine", but "regenerate a few trees, especially the leave look mostly the same, but real trees have different leaves":
six trees re-rolled (D53, 2026-12-23); the oaks, the spruces and the second birch stay saturated, to match later if wanted. The frame rate on a phone (~650 tree sprites from 11 textures, no culling)
is untried: cull the trees outside the view only if it proves slow; eleven tree textures can break Pixi's batches on a GPU
with 8 texture units (an atlas of the eleven, ~880 × 900, would keep them in one).
The art's hover box
is larger than the placeholder's (D52): a press on the riders' heads or a far wingtip on a wisp's glow dazes her (rule 3
judged by the placeholder's box, so light-edge glints on Těžká snap): to watch in her play-test. The kinds are mixed
evenly (no groves of one kind); the floor's seamless cross-fade doubles the leaves faintly in its 256 px band (under the
night, hardly seen).

### P3 — Three copies of the sprite scripts' art/ guard (found by review D52, 2026-12-21)
`refuseInsideArt` is copied in scripts/cropBadgerSprites.mjs, cropDitchSprites.mjs and cropHerbSprites.mjs (the run-guard
in the last two), and tests/cropHerbSprites.test.mjs is cropDitchSprites.test.mjs with other names. The plan's reason
for copying (the badger script runs at its top level) doesn't hold for the ditch's and the herb's, which can be imported.
Fix before a fourth game copies it again: one module in scripts/ with the guard, its fake-repo test taking each script.

### P3 — After the night search a paused ← goes Back from its result into a2_noc (D51, 2026-12-21)
D45's Back rule ends at the first quiet press, and ← is this game's main steering key. A keyboard child who wins, reads
`a2_noc_trezalka`'s first line and presses ← once (habit) goes Back to `a2_noc`'s last line with `amulet` undone; the
way back to the amulets is to win the search again. After a loss the same press steps Back from the lose screen (the
plan accepted that one). The same class as the ditch's entry below: decide them together.

### P3 — The night search's held-finger control not tried on a real phone (D50, 2026-12-21)
Steering by a held finger is the main phone control. Checked in Chrome with emulated touch only (a moving touch is
never cancelled: `touch-action: none` on the canvas). To try on an iPhone and an Android phone: a long hold never opens a
menu or selects anything, a held finger keeps steering while the camera moves, two fingers hand over, Čenichej by
mashing never zooms (`touch-action: manipulation`).

### P3 — The night search's balance not re-measured for some ways of playing (D50, 2026-12-21)
The node test's players tap glints that snap and hold fingers along the arrow; keyboard play, a tap that misses a
glint's snap (rule 4 puts it ~56 ground px in front of the herb), a held approach, phones' larger aim errors and 100 ms
frame hitches were measured only in planning (up to ~4 points on Normální, ~7 on Těžká by keyboard). Sára's play-test
decides; `HERB_EXTRA=1 node tests/herbRules.test.mjs` prints the unmarked-glade and phone figures. On a narrow desktop
window (under ~600 px wide and over 500 tall, outside the phone layout) the pill stays centred over Čenichej.

### P3 — The víly's ditch isn't finished: its story (D47, 2026-11-18)
Step 1 is done: the game on the play-test page (`…/playtest/?game=strouha`) with its art (run A, the background D taken
for now; run B on 2026-11-19, the 32 sprites, every pick Claude's, the review page in `C:\tmp\claude\stepb\review\` for
Sára to ask for re-rolls; D49 after her play-test of 2026-12-21: the winding meadows, the sixth row, the "Jak hrát"
card (Fable's texts for her to rewrite), the glowing cells; Normální's values provisional until she tries them with
children). To do: step 2: `reka_vily` → the minigame → a lose scene (a retry, "Jiná louka" as a scene with
`config: { newMeadow: true }`, a give-up), the Fable texts, the sounds (`sounds` in ditchRules.js all `null`).

### P3 — After the ditch's round a paused Backspace or ← goes Back into reka_vily (D47, found in planning, 2026-11-18)
D45's Back rule ends at the first press after 500 ms of key quiet, but this game is turn-based: Backspace (undo) and ←
(dig left) are its ordinary moves, made after pauses. After a loss with `loseResult: false` a child who presses
Backspace on the lose scene goes Back to `reka_vily`'s last line; after a win the first habitual Backspace on
`reka_vily_pomoc` does the same (a tap there replays the minigame on a new meadow with `vily` undone). A question for
step 2's plan (for example a result dialog after a loss for this game, or the lose scene's choices taking the focus).

### P3 — Four copies of the per-level config helpers (found by review D47, 2026-11-18; the fourth D50)
`LEVELS`, `byLevel` and the whole-number clamps exist in badgerRules.js, zubrRules.js and ditchRules.js, with different
rules: the badger's and the wisent's fall back on an out-of-range whole number, the ditch's clamps it (its plan's rule);
the labels are filtered by a `strings()` helper in two and inline in the third. The třezalka (D50) added a fourth
(herbRules.js: `byLevel`, `num` and `int` clamping as the ditch's, `strings` for its assets and sounds; and its `rng`, the
same mulberry32 as ditchRules.js's), left as it is
while the ditch's revision is being planned (two changes to the same helpers would collide). Fix after that: one set in
configRules.js (keeping each game's documented rule as a parameter), the games' checks rerun.

### P3 — Two copies of the browser mutation runner (D50, 2026-12-21)
`tests/mutate/herbBrowser.mutate.mjs` is `tests/mutate/ditchBrowser.mutate.mjs`'s runner copied (its own mutation list, a
test file per mutation), left so while the ditch's revision is planned. Fix after it: one runner (the copy, its Vite, the
control run) in `tests/mutate/` taking each game's list.

### P2 — Most repeatable checks live outside the repo (Sára, 2026-11-17)
Sára: "všechny testy, které nejsou dočasné a měly by se pouštět opakovaně, by měly být v adresáři tests v repository
hry". Since D42 `tests/browser/badger.test.mjs` and `tests/mutate/badgerRules.mutate.mjs` are in the repo
(`playwright-core` a devDependency); the rest of the Playwright suite (`C:\tmp\claude\mobile-check`, `as-test`, `ff`)
and the mutation runners for current checks are to move into `tests/` as their own change, the reliable and fast
browser checks run in CI before every deploy (Sára's answers), the slow ones and those needing ffmpeg or Firefox via
an npm script. One-off measurements and the old snapshots (`*.d32.mjs`, `*.d33.mjs`) stay out.

### P3 — The wisent song's demo notes are played on the frame (D46, 2026-11-18)
Róza's notes start when `step()` reaches them: ≤ 17 ms late at 60 fps, ≤ 33 ms at 30 fps, uneven on a phone dropping to
20–30 fps. Fix if Sára hears the demo limp: schedule each note ahead on the audio clock with a ~50 ms lookahead
(the `ponytail:` comment in zubrMelody.js).

### P3 — The wisent song's tones, latency and audio session not tried on real phones (D46, 2026-11-18)
Checked in Chrome only. To try on an iPhone and an Android phone: a tap's tone feels immediate (the play-test page shows
the context's own figure, "Zpoždění zvuku"); the tones with the iPhone's silent switch on (`navigator.audioSession.type =
'playback'` for the round, Safari 17+; older iOS: silent, the game playable without sound); after an iOS interruption or a hidden page
the intro and the first demo (or the rest of a demo the phone was locked in: a hidden page lets Howler suspend the
context after 30 s; the page's return resumes it, which iOS may refuse) play silently (lights only) until a tap's
`pointerup` resumes the audio (D29's class).

### P3 — The story's choice keys 1–9 need Shift on a Czech keyboard (found in planning D46, 2026-11-18)
`inputController.js` reads `event.key`: on the Czech layout's number row the unshifted keys type `+ ě š č ř ž ý á í`, so
"1"/"2" on a choice panel need Shift (or the numpad). The wisent song's star keys read `event.code` (Digit1–5,
Numpad1–5). Pre-existing; fix if it matters: read `event.code` (Digit/Numpad) for the choices too.

### P3 — The frozen story.json and its old key stay until a cleanup (D37, 2026-11-16)
`public/story/story.json` (the old one-line story) stays for cached old tabs and is never edited
(`tests/story.test.mjs` checks its hash). Remove it in a later cleanup commit, together with: `tests/story.test.mjs`'s two
checks that read it (its hash, and its ids placing: both can go, every committed version (story-v2.json and its parts) carries those ids as
scene ids or `movedScenes` keys and the history check covers them), the check-script lines that still open it (the d33 snapshots,
`as-test/music.test.mjs` if it still reads it), and `public/assets/characters/liska/liska_happy.png` (only the frozen
story uses it), and the `"scenes": []` of characters.json and compatibility.json (D39). Its scene ids must stay as `movedScenes` keys (old-key saves can still arrive).

### P3 — The corner choice panel can overlap a tall dialogue panel (found in planning D37, 2026-11-16)
The 2-choice corner panel sits at a fixed bottom (`calc(clamp(1rem, 4vh, 3rem) + 11rem)`), while the dialogue panel
grows with its text: at 1280×720 the story's longest lines push the dialogue ~76 px under the panel. The centred panel
(D37) follows the dialogue's measured top (`--dialogue-top`); the corner panel could use the same variable.

### P3 — The written story ends in a dead end at a2_konec (D37, D40, 2026-11-16)
`a2_konec` has no `next` and no `end`: a tap does nothing (on purpose until Act 2b; `followUp` warns once).

### P2 — Minigame starts seconds after its HUD appears (verified 2026-10-17)
Scene preload (D8) only covers backgrounds and characters, so the minigame loads the 7
beaver sheets (~12 MB; ~1.7 MB since D31) after its HUD shows. On the live site the HUD showed over an empty
lane for ~2–4 s on a fast connection; on phone data it will be much longer, and taps do
nothing until then. Not a regression. Since D23 everything loads in parallel (`Promise.all`)
instead of one sheet after another, which cuts the wait on a fast connection but not on one
limited by bandwidth (same bytes). Since D25 battle.mp3 also downloads at that moment (music
starts before the render, D21): ~3 MiB in Chrome (it buffers that far ahead), the whole 4.8 MB
in Firefox. Since D31 the sheets are the smaller part (~1.7 MB), so on a slow link the music now dominates the wait
(Emma's strips add ~0.7 MB since D32). A
resumed battle (D26) buffers at its position first (a range request): in Chrome on a slow link ~3–4 s instead of ~1 s.
Rest of the fix: preload the sheets (and start the battle music's download) from the scenes before `beaver_battle`.
The badger rescue (D42) is lighter: its 15 sprites ~1.7 MB (with D43's 7 frames), the dragons' fly strips, and `zachrana.mp3` (3.5 MB,
streamed); its background is the scene's own (preloaded with the scene, D45), its art and sounds load at the round's start.
The night search's art (D52: 4.6 MB; the floor 1.4 MB, eleven trees, four glades, the herb, two dragon strips) loads at
the round's start, the HUD over a dark field meanwhile.

### P2 — Minigame art missing → 404s (verified 2026-10-17; partly fixed 2026-10-28, 2026-10-30 and 2026-10-31 in `57d6432`, verified live)
DEFAULTS in `dragonAttack.js` pointed to `background.png`, `dragon_{roza,emma,anna}.png`,
`flame_roza.png`, `flash_emma.png`, `arrow_anna.png` — none exist. Since D23 Róza, since D30
Anna and since D32 Emma have their animated art, and the dragon/shot sprite paths are `null`. Still open:
`background.png` 404s on every minigame start (the scene's dam background stays behind the game). Add the art or set it
to `null`.

### P3 — Emma's attack art: no far wing, frame 5's snout cut (D32, 2026-10-31)
`emma_attack.png` (Sára's sheet) has no far wing, so it vanishes for the 0.46 s of every attack, and frame 5's snout tip
is cut flat by the sheet's right edge (shown for 42 ms per attack). A re-export of the sheet would fix both; then update
the face guesses (`GUESS`) in `scripts/measureEmmaAnchors.mjs` if the frames moved and re-run it for its anchors file and repack (CLAUDE.md → Assets).

### P3 — Checks 3 and 30b can't see a wrong anchor (found in planning D32, 2026-10-31)
`minigame-roza.mjs`'s `eye()` helper returns `getBounds().minX + anchor.x × width`, which is always `view.x`: with
Róza's or Anna's attack anchor replaced by [0.5, 0.5] it moved 0.00 px while the dragon jumped. Pre-existing. Check 32b
follows a point fixed in the art through the sprite's own transform instead (`position + scale × (P − anchor) × frame
size`); the same method would make 3 and 30b real checks. (The sprite test's `pack` part still pins every DEFAULTS
anchor to the packer's output.)

### P3 — The safety limiter works harder for Emma's sounds (D32, 2026-10-31)
At Emma's timing her hit overlaps the end of her shot sound, and fast tapping lands her next shot on the previous hit's
cry and log: in the worst cases found (over Howler's start grid at 48 and 44.1 kHz) the limiter (D31) cuts a single hit
by up to 5.1 dB (≤ 2.7 ms above the knee) and fast tapping by 7.6 dB or more, up to 43 ms per 6 shots, beyond D31's
figures for Bezzubka (`sfx.test.mjs` prints 4.0 dB and 5.0–5.5 dB at two of her flights). Nothing passes its ceiling. Accepted by Sára; `sfx.test.mjs` prints her stacks without a budget.
Re-measured with D33 (her bolt falls at 460 px/s: it hits 0.556 s after it leaves at 1280×720, 0.221 s on the shortest
screen): a single hit cut by 3.8–4.7 dB (2.3–2.6 ms above the knee), 6 fast shots 4.9–5.3 dB, 28–35 ms; over the battle
music never past full scale at the default music volume. Trimming the tail of `emma_shot.mp3` would ease it.

### P3 — The minigame's skip menu can't be opened by keyboard (found in planning D33, 2026-11-01)
During a round Enter and Space are attacks, so `inputController` cancels them even on a focused Přeskočit (and its
menu's buttons); Esc is blocked during a minigame (D27). A keyboard-only player can't skip; the result dialog's
Pokračovat works by keyboard since D33. Fix if it matters: let Enter/Space through on a focused `.mg-skip-*` button, and
change the same rule in `src/playtest.js` (its keydown listener; `playtest.mjs` "skip by keyboard" asserts it).

### P3 — The play-test page is public (D33, 2026-11-01)
`…/playtest/` is deployed with the game, for Sára's testers. Remove `playtest.html`, `playtest/`, `src/playtest.js`,
`src/styles/playtest.css` and their two Vite inputs when the testing is over (Sára decides). Meanwhile: `src/playtest.js`
hard-codes the story id (`draci-jezdkyne-z-vlpu`, for the saved volumes), `assets/music/battle.mp3` and
`assets/backgrounds/dam_02.png` (since D42 also `assets/music/zachrana.mp3` and `assets/backgrounds/badger_flood.png`; since D47 `assets/music/vily_magic.mp3` and `assets/backgrounds/vily_meadow_iso.png`; since D50 `assets/music/night_forest.mp3` and `assets/backgrounds/forest_night_meadow.png`); renaming any of them (Pages' cache has made renames necessary before, D31) means updating
it there too, or the page loses its music, background (the generated fallback, D20) or the saved volumes. Once the page
goes, `export` on dragonAttack.js's `worldScale` has no other user (`DEFAULTS` is also read by badgerRescue.js, D42).

### P3 — Engine UI is English, story is Czech
`index.html` has `lang="en"` and title "Visual Novel Starter"; the "← Back" button
(the menu, Menu and Nová hra are Czech since D27); hint "Click, tap, Space, or Enter to continue"; save status shows
internal scene ids ("Autosaved • river_dam · 1", the scene and the line). Minigame HUD is already Czech.

### P3 — Heavy assets for mobile data
Backgrounds ~3.3 MB, character poses ~2 MB, beaver sheets ~250 KB each since D31 (~1.5 MB before), Emma's three
strips ~0.7 MB (D32), all PNG.
WebP / downscaling would cut load time a lot.

### P3 — "Velký bobr" has no sprite
Beaver lines show a dragon rider's sprite instead.

### P3 — Continue hint shown when there's nothing to continue to
Choice scenes and dead-end scenes still say "Click, tap, Space, or Enter to continue".
On phones (D14 layout) it is hidden on choice scenes (also under the centred choices, D37). Desktop and dead ends still show it
(not under centred choices with no line, D45: the whole dialogue panel is hidden there).
(On `end` scenes the hint is right: the tap opens the end card.)

### P3 — No `webkitRequestFullscreen` fallback (2026-10-17)
D16 uses the unprefixed API only. Old iPads (before iPadOS 16.4) never go fullscreen.

### P3 — Phone layout relies on `:has()` (2026-10-17)
On browsers without `:has()` (before Chrome 105, Safari 15.4 or Firefox 121) the
choice panel overlaps the right half of the dialogue on phones. Fallback: toggle a
class on `#game-root` in `UiController.showChoices`.

### P3 — Fast shots can pass through a beaver at very low frame rates (found by review 2026-10-28)
The hit test runs once per tick. At Pixi's capped 100 ms tick (about 10 fps, or a tab coming
back) Róza's fireball moves 70–80 px per tick, more than the 60 px hit reach (22 + 38), so it
can skip over a beaver. Not a regression; matters only on very slow devices. Fix if needed:
test the segment travelled in the tick, or sub-step fast shots.

### P2 — Checkerboard between hair strands in the character sprites (verified 2026-10-28)
The 18 character poses show grey checkerboard in enclosed gaps: between loose hair strands
(clearest on Anna), around Emma's braids and Róza's ponytail, and in some arm gaps. The
cleaner only erases checker connected to the image edge. The `--enclosed` pass (D23, made for
Róza's minigame art) removes exactly these gaps on the characters (diff maps checked). It is
not safe on the beaver sheets, where it also erases eye whites. Fix: re-clean the
characters from their committed versions with `--force --enclosed` (they already have
transparency, so the cleaner skips them without `--force`), then check faces.

### P3 — `npm audit`: advisories in dev dependencies (found by review 2026-10-28)
`npm audit` reports high advisories in the dev toolchain (vite 7.3.5's dev server and
launch-editor, esbuild, postcss, nanoid, source-map-js) and in `@xmldom/xmldom` (pulled in by
pixi.js, not in the browser bundle). Not caused by recent changes; `package.json` is untouched.
Run `npm audit fix` and re-test some time. If it moves Howler (package.json allows ^2.2.3): `sfx.js` and
`audioManager.js` rely on Howler 2.2.4 internals (D29, D31), so rerun minigame-roza.mjs 29d, 29e, 29h and 31f and
robustness.mjs "sample:" and "sliders:".

### P3 — HTML5 audio artefacts (2026-10-28)
Each track has a gap where it loops (HTML5 audio loops aren't gapless): ~60–90 ms in Chrome,
~0.4–0.6 s in Firefox, which restarts slowly after Howler's loop seek (measured 2026-10-29, all
tracks; once per loop, so once per 5 min for battle.mp3), and
Howler logs "HTML5 Audio pool exhausted" once at startup. Both come from streaming
(D21). Gapless loops would need Web Audio (full download + decode).

### P3 — A resumed battle start on iPhone is unverified (2026-10-29)
D26 seeks the battle track before its first `play()`. Whether iOS Safari fires the second
`canplaythrough` on a paused element after such a seek is not checked on a real device: if not,
a resumed battle could stay silent there until the next scene.

### P3 — A battle left while its resumed start buffers leaves a Howler listener on the element (found by review 2026-10-29)
When the stored position is past what Chrome first buffered (above ~190 s), the resumed `play()`
waits for `canplaythrough` with its own listener. Leaving the minigame in that window (3–4 s on a
slow link) unloads the track, but Howler keeps that listener, and its pool hands the same `<audio>`
element to the next track (forest_ground): the listener seeks it to ~175 s and plays it at volume 0
before forest_ground's own start from 0:00. The end state is right (forest_ground alone, from the
start); two extra range requests. On iPhone, which ignores the volume, a short blip is possible
(unverified). A fix would reach into Howler internals (`node._unlocked = false` before unloading a
track still `loading`, so the element isn't pooled).

### P3 — Music resume: three rare rough edges (found by review 2026-10-29)
All in D26's Consequences, none silent: a resume in the last ~0.65 s of battle.mp3 (~0.2 % of retries)
jumps in volume at the loop point; a switch during Howler's own loop restart keeps the older position; a
listed track revived inside its fade-out right after a new game keeps the old game's position (no story
path is that fast). Fixes would reach into Howler internals.

### P3 — A save left on an ending shows that ending behind the menu (D27, 2026-10-29)
The startup menu draws the saved scene behind it. On an ending save (tab closed before the end card)
Pokračovat is disabled, yet the ending's picture is behind the menu, and Nová hra starts somewhere else.
Cosmetic. Fix if it matters: draw the story's start behind the menu when the save is on an ending.

### P3 — Music volume does nothing on iPhone (2026-10-28)
Music streams as HTML5 audio (D21), and iOS ignores its volume, so neither the music
slider nor the fades work there. Since D29 the files themselves are 9 dB quieter, so the music
sits 2.6–3.6 dB under the minigame's effects there too (the effects slider works: Web Audio).
Fix if it matters: Web Audio (`html5: false`) for iOS only, at the cost of full download + decode.

### P3 — Sound effects not tried on a real phone (D29, 2026-10-29)
Checked in Chrome, Firefox (autoplay allowed: an automated Firefox can't give the real first input) and headed
Chrome with the real autoplay rule, never on a device; also to try: the effects in Firefox with its default
autoplay policy. To try on an iPhone and an Android phone: the effects play at all (Web Audio after the first tap); the iPhone's silent
switch (iOS may silence Web Audio while the HTML5 music keeps playing); a phone locked mid-round and
unlocked (Howler mutes on hide, D22; the context may come back suspended until the next tap); the first
shot of a round started after 30 s of quiet (start() resumes the context); after a system interruption
mid-round, the canvas pointerup and keys resume it (that first shot is silent, D29); the music keeps playing while
Howler suspends the AudioContext 30 s after the last effect and when the next round or the effects slider resumes
it (iOS's audio session, never seen on a device); the effects still heard through the safety limiter (D31) on both,
also after Howler's context reset in the page's first Howl (on iOS its sample-rate fix).

### P3 — Effects and music can pass full scale for a few ms where the music is loud (D31, 2026-10-31)
The effects' limiter never passes −3.2 dBFS, and with the music at its default volume effects + battle music stay at
−0.22 dBFS at most. With the music at file level (iPhone and iPad ignore its volume) or the music slider at 85 or more,
the sum can reach +0.6 dBFS for a few ms: single hits 0.3–1 % of the time at the default effects level (1–3.8 % at the
maximum), phone mashing in 8 % of 2.7 s bursts (21–24 % at the maximum). Accepted by Sára ("A": clean on computers at
the default levels). Emma's stacks (D32), at the default effects level over 400 offsets into the whole battle track, with
the log at 0.136 s: never at the default music volume or at 85; at file level a single hit 0.3–0.8 % of the time, fast
tapping (6 shots) 9.0–11.3 % (re-measured with D33's bolt at 460; D32: 0.3–0.5 %, 6.8–11.5 %); the same method gives Bezzubka's single hit 0.8 % and his mashing 12.3 % (D31's figures
above were measured differently), so Emma's are no worse (`C:\tmp\claude\as-test\emma-fullscale.mjs`, which decodes
battle.mp3 itself and takes the limiter's curve and the default volumes from the code).

### P3 — Flights take longer on taller windows (2026-10-29)
The world only scales down (D15), so on a window taller than 600 px the lane is further away: Bezzubka's
fireball needs 0.37 s from launch to a hit at 844×390, 0.5 at 1280×720, 0.9 at 1920×1080 and 1.7 at
3840×2160 (measured). With sound (D29) the gap between the shot and the hit is audible there. Sára once
saw "several seconds" in Firefox: not reproduced at 60 fps (a tall window or a low frame rate would explain
it). Since D33 (a round judged by the share hit after a fixed number of flights) the screen also sets how many shots a
round has: 70–75 on an iPad-like 1024×768 (69 s; Těžká needs near-perfect play there), 95–105 at 640×360 (71 s),
85–95 at 1280×720 (81 s), 110–120 at 844×390 (82 s), 100–105 at 1920×1080 (110 s; more of the 30 beavers walk on). Sára
accepted that ("this is a minigame"); the play-test link records each tester's field size. Fix if it matters: one world
size on every screen (scale up as well as down: blurrier art on big monitors, most checks at 1280×720 redone).

### P3 — A track switched away while it is starting isn't faded out (found by review 2026-10-28)
If the scene changes while the new track's `play()` is still starting (Howler's play lock,
usually well under 200 ms), its fade-out is queued behind the lock and Howler never runs it.
It stays at volume 0 (its fade-in only starts on `play`, and not for a replaced track) and is
unloaded by the timer ~400 ms later (D22), so nothing is heard, except on iPhone, which ignores
the volume: there it can sound for up to ~400 ms. Check that it stays silent elsewhere:
`music-race.mjs` "switch while starting".

## Fixed

### P3 — The night search's sounds were still to make (D50, D51, 2026-12-21) — fixed 2026-12-23 (D54), not yet live
The four sounds (`sniff`, `found`, `daze`, `dawn`) were `null`, silent. Fix: Sára's picks (all a) built by
`scripts/build-herb-sfx.sh`, named by `DEFAULTS.sounds`; checks: `tests/herbSfx.test.mjs`, `tests/herbRules.test.mjs`,
`tests/browser/herb.test.mjs` "sounds (D54)".

### P2 — The víly meadow background showed a castle and a trampled ring (Sára, 2026-11-19) — fixed 2026-11-19, not yet live
`vily_meadow.png` (the story's `reka_vily*` scenes) had a castle on the hill top right, against D34 (no castles in the
10th century), and a trampled ring in the grass in the middle. Sára: "ten obrazek na pozadi v pribehu pro vily to bude
chtit pregenerovat. A taky odtam vyhodit ten kruh v trave". The folklore has víly dancing in a ring (Serbo-Croatian
*vilino kolo*), and some accounts say grass grows thicker where they danced (Czech *čarodějné kruhy* are mushroom
rings), but nothing says a flattened circle is left behind. Fix: one Runway edit of the original (the same meadow
without the castle and the ring, 9 credits), the new original as `art/backgrounds/vily_meadow.png`, scaled as
CLAUDE.md's Assets say (the old one is in git history). Sára: "obrazek z pribehu vil je ted v poradku". Live once
committed and deployed.

### P3 — The badger rescue wasn't in the story (D42, 2026-11-17) — fixed 2026-11-17 (D45), not yet live
Step 2 of D42: `reka_jezevec` went straight to `reka_jezevec_pomoc`. Fix (D45): `reka_jezevec` → the minigame
(`reka_jezevec_zachrana`) → `reka_jezevec_pomoc` or the lose screen `reka_jezevec_prohra` (a free retry, a give-up), the
Fable texts, the sounds' variants (the picks: the fixed P3 above). Checks: `tests/act2a.test.mjs`,
`tests/browser/badgerStory.test.mjs`.

### P3 — The wisent song's three sounds waited for Sára's picks (D46, 2026-11-18) — fixed 2026-11-18, not yet live
`DEFAULTS.sounds` in zubrRules.js were `null`. Fix: Sára's picks (snort b, charge b, clear c) set in
`scripts/build-zubr-sfx.sh`'s `PICK`, built into `public/assets/minigames/zubr/sfx/`, named by `DEFAULTS.sounds`. Checks:
`tests/zubrSfx.test.mjs`, `tests/zubrRules.test.mjs` (the files exist and are in git).

### P3 — Remove the unlisted act2a-den1..3.json (D40, 2026-11-16) — fixed 2026-11-17
The old Act 2a draft's parts stayed in git, unlisted, for D40's deploy (Pages' cache window); removed (`git rm`) the day after.

### P2 — The tap that showed choices or the end card pressed what appeared under the finger (found in planning D37, verified 2026-11-16) — fixed 2026-11-16 in `30224d0` (D37), verified live
On touch, the story advances on the root's `pointerup`, and the click of that same tap went to a button inserted under
the finger meanwhile: one tap on `forest_flight_02` where choice 1 appears went straight to `river_dam`, one tap on
`flooded_town`'s line where "Zpět na začátek" appears reset the game. Fix (D37): every choice panel waits 500 ms of
quiet (`choiceGuard`), "Zpět na začátek" is behind `guardTaps` (armed per open); a finger already down when either appears never counts
(also the minigame result's Pokračovat). Checks: `lines.mjs` "guard: one touch tap…", "guard: a finger held down…",
"endings: the end card guard", "endings: a finger held down…".

### P1 — Persuade branch crashed at `dam_with_beavers_persuade_04` (verified 2026-10-17) — fixed 2026-11-15, verified live 2026-11-16 (`30224d0`)
`next: "dam_with_beavers_persuade_05"` didn't exist: tapping threw "Unknown scene id". Fix: Act 1's new scenes (story.md →
Structure): `_05`, `_06`, then the shared deal `dam_deal_01` … `_06` and `act1_end`.

### P2 — The fight branch's victory had no way on (verified 2026-10-28) — fixed 2026-11-15, verified live 2026-11-16 (`30224d0`)
`beaver_after_battle_win_07` looped to itself. Fix: it goes on to the shared deal (`dam_deal_01`). Both branches now
go on to Act 2a, which ends on `act2a_end`, the temporary end of the written story (no `next`: a tap does nothing;
not an ending).

### P3 — Czech typos in `story.json` — fixed 2026-11-15, verified live 2026-11-16 (`30224d0`)
"v lesa", "nežraly" (`forest_flight_01`), "přeprat by je by" (`dam_with_beavers_persuade`), "Co by bychom"
(`_01`), "byly z nám" (`_04`, fixed with the incantation, D34).

### P3 — Anachronisms in story.json (D34, 2026-11-15) — fixed 2026-11-15, verified live 2026-11-16 (`30224d0`)
The story is set in the 10th century (D34). `flooded_town` and its end card said "město" (now "hradiště", the title
"Zaplavené hradiště"); the beaver said the sorceress "mávla kouzelnou hůlkou" (a modern fairy-tale prop; now she "pronesla
zaříkávání", in `dam_with_beavers_persuade_04` and `beaver_after_battle_win_03`, with the typo "byly z nám" → "byli z nás").

### P2 — Keyboard players were stuck on the minigame's result (found in planning D33, 2026-11-01) — fixed 2026-11-01 in `d503408` (D33), verified live
`inputController` cancelled Space and Enter during a minigame unless the focus was in the menu or the end card, so Enter
on the focused Pokračovat did nothing, and Esc is blocked during a minigame (D27). Fix: `.mg-result` joins the list;
its Pokračovat takes a key only after 500 ms without a tap or key (D33's guard). Check: `minigame-roza.mjs` 33j.

### P3 — A double tap or a held Enter on the minigame's Pokračovat ran on into the story (found in planning D33, 2026-11-01) — fixed 2026-11-01 in `d503408` (D33), verified live
The second tap of a double tap on Pokračovat landed on the next scene and skipped its line (`beaver_battle_win` →
`_01`), and with Enter working a held Enter's repeats ran through `beaver_battle_win` … `_07` in ~1.2 s (the menu's
Pokračovat had the same path for a held Enter). Fix (D33): story input waits 500 ms after a minigame ends, and a key held
down from a button never repeats into the story. Checks: `minigame-roza.mjs` 33m, `menu.mjs` "held Enter on Pokračovat".

### P2 — Beaver frames showed bits of their neighbours (user-reported 2026-10-29, verified) — fixed 2026-10-31 in `edf1ad4`, verified live
The sheets were cut on a fixed 6×2 grid the art isn't on: a frame showed a sliver of the next beaver's log, its own
log end was cut off, and the log lying on the ground showed half of the falling log beside it. Also the hit frames
stood ~57 game px above the walkers, the log lay on the ground before it had fallen, and the startled beaver held no
log for 0.1 s. Fix (D31): `scripts/cleanBeavers.mjs` cuts every frame by its own pieces into a padded grid, puts row 2
on the walkers' ground and the lying log under the falling one; the hit plays 7 → 6 and the log lands (with its thud)
when frame 7 ends. Checks: `as-test/sprites.test.mjs` "beavers", `minigame-roza.mjs` 31a–h.

### P3 — Minigame instructions pill covered the beavers' feet on short screens (verified 2026-10-17) — fixed 2026-10-31 in `edf1ad4`, verified live
At 640x360 and 844x390 the bottom `.mg-instructions` pill overlapped the beaver lane. Fix (D31, Sára): it hides after
the round's first attack (a retry shows it again). Check: `minigame-roza.mjs` 31g.

### P3 — Mashing Bezzubka's shot on a phone clipped for a moment (D29, 2026-10-29) — fixed 2026-10-31 in `edf1ad4`, verified live
A new shot as soon as the last one hit stacked to about +0.5 dBFS. Fix: the effects' safety limiter (D31) keeps them at
−3.2 dBFS at most. Checks: `as-test/sfx.test.mjs` "stacks", `minigame-roza.mjs` 31f.

### P2 — Back or Restart during a minigame scene's render ran the minigame over another scene (found by review 2026-10-29) — fixed 2026-10-29 in `2beba7f`, verified live
Pressed while `beaver_battle` was still drawing (its background slow to load), they left the scene, but the
stale `showScene` still started the minigame once its render resolved: the HUD ran over the start scene (R) or
`dam_with_beavers_fight` (Back), and its result jumped back into the dam branch. Since minigames (D9).
Fix: a minigame scene starts its minigame without awaiting its render (D27), and R is gone. Check: `menu.mjs`
"minigame: starts at once".

### P3 — Battle music started over on every attempt (2026-10-29) — fixed 2026-10-29 in `2beba7f`, verified live
A round lasts ~80 s, battle.mp3 299 s (D25), so battle_02 (from 2:26) was practically never heard.
Fix: a retry continues where the last attempt stopped (D26). Checks: `robustness.mjs` resume.

### P2 — Minigame: beavers in the top-left corner, Róza a red stick (user-reported 2026-10-28, Firefox) — fixed 2026-10-28 in `d54e35a`, verified live 2026-10-29
Was: while the beaver sheets loaded (seconds, longer in Firefox) each beaver sprite sat at
(0, 0) until the game's first tick; Róza's dragon was the vector placeholder (no art yet).
Fix (D23): one parallel load before anything is added, beavers placed in their lane when
created; Róza animated from her art. Also: firing rules per dragon (Róza and Emma again as
soon as their shot is gone, Anna up to 3 arrows), a skip during loading no longer carries on
and re-adds input listeners, and the round end removes every shot, impact and half-played
attack (a throw there used to stop the ticker). Checks: `minigame-roza.mjs`,
`ff/ff-minigame.mjs`, `as-test/sprites.test.mjs`.

### P1 — No music in Firefox on the menu (and village saves) (found by review 2026-10-28) — fixed 2026-10-28 in `757f054`, verified live
Firefox let the menu track start at volume 0, then paused it once the fade-in raised the
volume, and Howler never noticed. Reproduced in a real Firefox with the default autoplay
policy (`C:\tmp\claude\mobile-check\ff-autoplay.mjs`). Fix: no track before the first input (D22).

### P1 — Menu and resumed village track played at volume 0 (found by review 2026-10-28) — fixed 2026-10-28 in `757f054`, verified live
The first fix for the entry above started the waiting track after the first input, but
called `fade()` right after `play()`. On a track that is already loaded, Howler queues
that fade behind its play lock and never runs it. Fix: fade in on Howler's `play` event
(D22). The tests now check that the volume is above 0, not just `playing()`.

### P2 — Music kept playing on a hidden page (found by review 2026-10-28) — fixed 2026-10-28 in `757f054`, verified live
A locked tablet or a switched app kept the track looping, and a pause during a loading
or starting track was lost (Howler queues it), leaving the scene silent on return or
playing twice. Fix: mute + pause while hidden, resume only a stopped track (D22).
Checks: `robustness.mjs` (hidden page, while loading, while starting, due while hidden).
The first version of that fix muted Howler on hide, which left `<audio>` elements muted in
Howler's pool after an unload while hidden, so later tracks played silently (found by
review): every new track now re-applies the mute state. Check: `robustness.mjs` muted pool.
Also fixed: a quick Back to a track still fading out started a second copy over it
(`music-race.mjs` quick Back), and a dropped menu track could stream on unseen at volume 0
(`robustness.mjs` dropped menu track). Last (found by review): a hide and show both inside a new
track's play lock left it paused, because the hide's queued `pause()` ran after it started; it
is now played again after its `play` event (`robustness.mjs` hide and show while starting).

### P2 — Replaced track kept looping silently (found by review 2026-10-28) — fixed 2026-10-28 in `757f054`, verified live
If the track changed while the new one's fade-in was still at 0, the old one never
unloaded (Howler doesn't fire `fade` for 0 → 0). On iPhone, which ignores the volume,
two tracks would be audible. It was introduced by the "Music change stopped the new
track" fix below. Fix: unload on a timer (D22). Check: `music-race.mjs`.

### P1 — Black backgrounds and stick figures after the first scene (user-reported 2026-10-28) — fixed 2026-10-28 in `352cb30`, verified live with `757f054` (failed loads incl. the non-preloaded `lunch_in_town`)
Seen in Firefox on the dev server after `7bb96de`. Never reproduced with the server
running in Chrome or Firefox. It was reproduced exactly by failing every image request
after the page had loaded: the menu, the first background and the end card worked,
characters became placeholders, and backgrounds went black because a failed background
made `render()` reject. The likely trigger was the dev server behind the open tab
having stopped, since nothing was listening on 5173 right after the report. `7bb96de`
made it more likely by no longer preloading at startup.
Fix: generated-background fallback and the menu preload (D20). The trigger (a stopped
server) is inferred and was never confirmed on Sára's machine. If that's what it was,
the same situation now shows the generated forest and placeholders instead of black;
restarting `npm run dev` and reloading is the real cure.

### P2 — Music change stopped the new track (suspected, read from code) — fixed 2026-10-28
`AudioManager.playMusic` stopped `this.currentTrack` when the old track's fade ended,
by which time that was the new track; the old one looped on at volume 0. Never hit:
there was no music when it was fixed. Fix: stop the captured previous track. That fix still
waited for Howler's `fade` event, which caused "Replaced track kept looping silently" above.

### P3 — Nastavení page was empty — fixed 2026-10-28
Now has music volume and autoread (D19).

### P1 — Not playable on phones (user-reported 2026-10-17) — fixed 2026-10-17 in `8de3d9f`, verified live
`mobile.mjs live` passes on all five viewports (D11). Chrome emulation only, never
a real phone: real Android rotation-on-lock, re-entering fullscreen after a back
gesture and the iPhone home-screen manifest path are untested.
Was: dialogue covered the background, choices ran off-screen or under the top
controls, characters hidden behind the panel, portrait a thin strip, minigame
beavers stacked on narrow screens and the dragon flew behind the HUD.
Fix: short-landscape layout (D14), rotate hint + fullscreen + landscape lock
(D12, D13, D16), minigame scaled by screen height (D15).

### P2 — Overlapping scene renders — fixed 2026-10-17 in `8de3d9f`, verified live
Two async `VisualRenderer.render()` calls (fast advance, or a resize mid-load —
e.g. the phone fullscreen tap) both added their sprites → ghost character.
Fix: render token (D17).

### P2 — Beaver sprite sheets had a baked checkerboard — fixed 2026-10-17
`beaver1..7.png` were RGB with the checkerboard painted in, so beavers showed in
grey boxes. Ran `node scripts/removeCheckerboard.mjs public/assets/minigames/dragon-attack`
(now RGBA, ~81% transparent). Faint motion lines next to the scurry frames got thinner.

### P0 — Deploy broken; live site two commits old — fixed 2026-10-17 in `d498b26`
`50cf1d8` imported the uncommitted `src/engine/minigames/`, so its CI run failed
and the live site kept serving `cfaac4a`. `d498b26` committed the minigame code,
the beaver sheets and the lunch/flood backgrounds. CI passed and the live site serves them.
