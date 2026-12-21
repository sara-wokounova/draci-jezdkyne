/**
 * DOM overlay shown on top of the Pixi canvas while a minigame is running.
 *
 * Responsibilities:
 *  - Show a small top bar with the minigame title, live score and status.
 *  - Offer a "skip" button that lets the player bypass the minigame and pick
 *    the outcome (victory or failure) manually.
 *  - Show a result screen (victory / failure) with a continue button.
 *  - For a game that gives one (setHelp), a "Jak hrát" card and a "?" button that reopens it (D49).
 *
 * The HUD is intentionally framework-free (plain DOM) so it matches the rest of
 * the engine's UI layer, which is also plain DOM on top of the Pixi canvas.
 */
import { guardTaps, storyText } from '../uiController.js';

export class MinigameHud {
  /**
   * @param {HTMLElement} root The game root element to attach the overlay to.
   * @param {object} options
   * @param {string} [options.title] Title shown in the HUD top bar.
   * @param {boolean} [options.allowSkip=true] Whether the skip button is shown.
   * @param {string} [options.instructions] Helper text shown at the bottom.
   * @param {object} [options.labels] Localizable strings.
   */
  constructor(root, options = {}) {
    this.root = root;
    this.skipHandler = null;

    const labels = {
      score: 'Skóre',
      skip: 'Přeskočit',
      skipPrompt: 'Přeskočit minihru a zvolit výsledek:',
      win: 'Vyhrát',
      lose: 'Prohrát',
      cancel: 'Zpět',
      resultWin: 'Vítězství!',
      resultLose: 'Porážka',
      continue: 'Pokračovat',
      resultHits: 'Zásahy: {hit} z {total} · {percent} % (cíl {target} %)',
      instructions: 'Klikni, klepni nebo zmáčkni klávesu pro útok!',
      action: '', // addAction's button (a game's own label, D50)
    };
    // Labels from the story override the defaults only with text (a typo must not break the HUD).
    for (const [name, value] of Object.entries(options.labels ?? {})) {
      if (typeof value === 'string' && Object.hasOwn(labels, name)) labels[name] = value;
    }
    this.labels = labels;

    const el = document.createElement('div');
    el.className = 'minigame-hud';
    el.innerHTML = `
      <div class="mg-topbar glass-panel">
        <span class="mg-title"></span>
        <span class="mg-stats">
          <span class="mg-score"></span>
          <span class="mg-status"></span>
        </span>
        <button class="mg-help-btn control-button hidden" type="button">?</button>
        ${options.allowSkip === false ? '' : '<button class="mg-skip-btn control-button" type="button"></button>'}
      </div>

      <div class="mg-skip-menu glass-panel hidden" role="dialog" aria-modal="true">
        <p class="mg-skip-prompt"></p>
        <div class="mg-skip-actions">
          <button class="mg-skip-win choice-button" type="button" data-outcome="victory"></button>
          <button class="mg-skip-lose choice-button" type="button" data-outcome="failure"></button>
          <button class="mg-skip-cancel control-button" type="button"></button>
        </div>
      </div>

      <div class="mg-help glass-panel hidden" role="dialog" aria-modal="true" aria-labelledby="mg-help-title">
        <h2 class="mg-help-title" id="mg-help-title"></h2>
        <ol class="mg-help-points"></ol>
        <button class="mg-help-close choice-button" type="button"></button>
      </div>

      <div class="mg-result glass-panel hidden" role="dialog" aria-modal="true">
        <h2 class="mg-result-title"></h2>
        <p class="mg-result-score"></p>
        <p class="mg-result-hits"></p>
        <button class="mg-result-continue choice-button" type="button"></button>
      </div>

      <p class="mg-instructions"></p>
    `;
    // Title, labels and instructions come from the story files: text, never markup.
    const texts = {
      '.mg-title': storyText(options.title),
      '.mg-score': `${labels.score}: 0`,
      '.mg-skip-btn': labels.skip,
      '.mg-skip-prompt': labels.skipPrompt,
      '.mg-skip-win': labels.win,
      '.mg-skip-lose': labels.lose,
      '.mg-skip-cancel': labels.cancel,
      '.mg-result-continue': labels.continue,
      '.mg-instructions': typeof options.instructions === 'string' ? options.instructions : labels.instructions,
    };
    for (const [selector, text] of Object.entries(texts)) {
      const target = el.querySelector(selector);
      if (target) target.textContent = text;
    }

    this.el = el;
    this.scoreEl = el.querySelector('.mg-score');
    this.statusEl = el.querySelector('.mg-status');
    this.skipBtn = el.querySelector('.mg-skip-btn');
    this.skipMenu = el.querySelector('.mg-skip-menu');
    this.resultEl = el.querySelector('.mg-result');
    this.resultTitle = el.querySelector('.mg-result-title');
    this.resultScore = el.querySelector('.mg-result-score');
    this.resultHits = el.querySelector('.mg-result-hits');
    this.resultContinue = el.querySelector('.mg-result-continue');
    this.instructionsEl = el.querySelector('.mg-instructions');
    this.helpBtn = el.querySelector('.mg-help-btn');
    this.helpEl = el.querySelector('.mg-help');
    this.helpClose = el.querySelector('.mg-help-close');
    this.helpFromButton = false;
    this.helpEscape = (event) => {
      if (event.key === 'Escape' && !event.repeat) this.closeHelp();
    };

    this.skipBtn?.addEventListener('click', () => this.toggleSkipMenu(true));
    this.helpBtn.addEventListener('click', () => this.openHelp(true));
    el.querySelector('.mg-skip-cancel')?.addEventListener('click', () => this.toggleSkipMenu(false));
    el.querySelectorAll('.mg-skip-menu [data-outcome]').forEach((button) => {
      button.addEventListener('click', () => this.skipHandler?.(button.dataset.outcome));
    });

    // The round ends while a child may still be tapping or pressing keys to attack, and the button sits mid-screen
    // and takes the focus: it waits for a quiet moment, as Ano does (D27, D33).
    this.resultGuard = guardTaps(this.resultContinue, {
      shown: () => !this.resultEl.classList.contains('hidden'),
      onPress: () => this.onContinue?.(),
      keys: true,
    });

    // The card follows the story tap that started the round: it closes only after a quiet moment, as the result does.
    this.helpGuard = guardTaps(this.helpClose, { shown: () => this.helpOpen(), onPress: () => this.closeHelp(), keys: true });

    root.appendChild(el);
  }

  /**
   * Give the HUD a "Jak hrát" card (D49) and show its "?" button. Strings are text, never markup; each point's picture
   * is a DOM node the game builds.
   * @param {{ title: string, close: string, button: string, points: { text: string, picture?: Node }[] }} help
   */
  setHelp({ title, close, button, points }) {
    this.helpEl.querySelector('.mg-help-title').textContent = title;
    this.helpClose.textContent = close;
    this.helpBtn.setAttribute('aria-label', button);
    this.helpBtn.title = button;
    const list = this.helpEl.querySelector('.mg-help-points');
    list.replaceChildren(...points.map(({ text, picture }) => {
      const item = document.createElement('li');
      if (picture) item.append(picture);
      const p = document.createElement('p');
      p.textContent = text;
      item.append(p);
      return item;
    }));
    this.helpBtn.classList.remove('hidden');
  }

  /** Open the card (from the "?" button: the focus goes back there when it closes). The game pauses while it is open. */
  openHelp(fromButton = false) {
    this.toggleSkipMenu(false);
    this.helpFromButton = fromButton;
    this.helpEl.classList.remove('hidden');
    this.el.classList.add('mg-help-open');
    document.addEventListener('keydown', this.helpEscape);
    this.helpGuard.arm();
    this.helpClose.focus?.();
  }

  closeHelp() {
    if (!this.helpOpen()) return;
    this.helpEl.classList.add('hidden');
    this.el.classList.remove('mg-help-open');
    document.removeEventListener('keydown', this.helpEscape);
    if (this.helpFromButton) this.helpBtn.focus?.();
    else this.helpClose.blur?.();
  }

  helpOpen() {
    return !this.helpEl.classList.contains('hidden');
  }

  /** Register a callback fired when the player skips and chooses an outcome. */
  onSkip(handler) {
    this.skipHandler = handler;
  }

  toggleSkipMenu(open) {
    this.skipMenu.classList.toggle('hidden', !open);
  }

  skipMenuOpen() {
    return !this.skipMenu.classList.contains('hidden');
  }

  setScore(value) {
    if (this.scoreEl) this.scoreEl.textContent = `${this.labels.score}: ${value}`;
  }

  setStatus(text) {
    if (this.statusEl) this.statusEl.textContent = text ?? '';
  }

  /** Screen px from the top that the top bar covers; games keep key action below it (D15). */
  coveredTop() {
    return this.el.querySelector('.mg-topbar').getBoundingClientRect().bottom;
  }

  /** Screen px from the left where the top bar starts (its safe-area inset included): the třezalka's dawn bar lines up. */
  coveredLeft() {
    return this.el.querySelector('.mg-topbar').getBoundingClientRect().left;
  }

  /** A big action button at the bottom right (the třezalka's Čenichej, D50), its text the `action` label. Pressed on
   *  pointerdown (the canvas never gets that pointer, so it never steers) and by an assistive technology's click without
   *  a press; a mouse press doesn't focus it (as the top bar's buttons). Hidden under the skip menu and the result (CSS:
   *  it comes after them); removed with the HUD. */
  addAction(onPress) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mg-action control-button';
    button.textContent = this.labels.action;
    button.addEventListener('pointerdown', (event) => { if (event.button === 0) onPress(); });
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', (event) => { if (event.detail === 0) onPress(); });
    this.el.appendChild(button);
    return button;
  }

  setInstructions(text) {
    if (this.instructionsEl) this.instructionsEl.textContent = text ?? '';
  }

  hideInstructions() {
    this.instructionsEl?.classList.add('hidden');
  }

  /**
   * Show the win/lose result screen.
   * @param {'victory'|'failure'} outcome
   * @param {object} [details]
   * @param {number} [details.score]
   * @param {number} [details.hits] With total, percent and target: the hits line (D33).
   * @param {function} onContinue Called when the player presses continue.
   */
  showResult(outcome, details, onContinue) {
    const isVictory = outcome === 'victory';
    this.toggleSkipMenu(false);
    this.closeHelp();
    this.hideInstructions();

    this.el.classList.toggle('mg-result-victory', isVictory);
    this.el.classList.toggle('mg-result-failure', !isVictory);

    this.resultTitle.textContent = isVictory ? this.labels.resultWin : this.labels.resultLose;
    this.resultScore.textContent =
      typeof details?.score === 'number' ? `${this.labels.score}: ${details.score}` : '';
    const { hits, total, percent, target } = details ?? {};
    this.resultHits.textContent = [hits, total, percent, target].every((value) => typeof value === 'number')
      ? this.labels.resultHits
        .replace('{hit}', String(hits))
        .replace('{total}', String(total))
        .replace('{percent}', String(percent))
        .replace('{target}', String(target))
      : '';

    this.onContinue = onContinue;
    this.resultEl.classList.remove('hidden');
    this.resultGuard.arm();
    this.resultContinue.focus?.();
  }

  destroy() {
    this.resultGuard.dispose();
    this.helpGuard.dispose();
    document.removeEventListener('keydown', this.helpEscape);
    this.el.remove();
  }
}

