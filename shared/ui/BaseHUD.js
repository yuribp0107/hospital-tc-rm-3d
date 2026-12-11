// BaseHUD.js — Cáscara compartida del HUD superior, toasts, prompt contextual, modal de ayuda y enlace al Hospital
import { icon } from './icons.js';
import { TOTAL_CATALOG_STUDIES } from '../worklist/CatalogManifest.js';
import { buildWorklistEntryUrl } from '../worklist/ServiceWorklist.js';

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderRisShiftNextButton(nextItem, {
  basePrefix = '..',
  difficulty = 'free',
  id = 'btnRisShiftNext',
  className = 'btn-primary',
  label = null,
} = {}) {
  if (!nextItem) return '';
  const url = buildWorklistEntryUrl(nextItem, { basePrefix, difficulty, risShift: true });
  const text = label || `Siguiente del Turno (${nextItem.modalityLabel || nextItem.world?.toUpperCase() || 'RIS'}): ${nextItem.title}`;
  return `<a class="${esc(className)}" id="${esc(id)}" href="${esc(url)}">${icon('play')} ${esc(text)} ${icon('arrowRight')}</a>`;
}

export class BaseHUD {
  constructor(root, options = {}) {
    this.root = root || (typeof document !== 'undefined' ? document.getElementById('hud') : null);
    this.input = options.input || null;
    this.audio = options.audio || null;
    this.touchCtl = options.touchCtl || null;
    this.cb = options || {};

    this.specialty = String(options.specialty || 'tc').toLowerCase() === 'rm' ? 'rm' : 'tc';
    this.hospitalUrl = options.hospitalUrl || '../index.html';
    this._panels = [];
    this._toastTimer = null;
    this._topBarObserver = null;
    this._onResizeBound = null;

    this._buildBaseShell(options);
    this._bindBaseEvents();
  }

  _el(tag, cls, html = '') {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (html) el.innerHTML = html;
    return el;
  }

  esc(str) {
    return esc(str);
  }

  _registerPanel(panelEl) {
    if (panelEl && !this._panels.includes(panelEl)) {
      this._panels.push(panelEl);
    }
    return panelEl;
  }

  _buildBaseShell(options = {}) {
    if (!this.root) return;
    this.root.innerHTML = '';

    const isRM = this.specialty === 'rm';
    const defaultLeftCardHtml = isRM
      ? `
        <div class="mission-head-row">
          <div class="case-badge" id="hudCaseTitle">RM 3.0T — Paso 1/2</div>
          <span class="mode-badge mode-mri" id="hudModeBadge">${icon('mri')} Zona IV · PosiCoil 3D</span>
          <span class="streak-badge hidden" id="hudStreakBadge">${icon('spark')} Racha: 0</span>
        </div>
        <div class="mission-steps mri-mission-steps" id="hudMriSteps">
          <button type="button" class="step step-mri-btn active" id="btnHudMriStep1" data-mri-step="1" title="Paso 1: Posicionar paciente y bobina RF (PosiCoil 3D en Zona IV)">${icon('mri')} 1. PosiCoil 3D</button>
          <button type="button" class="step step-mri-btn" id="btnHudMriStep2" data-mri-step="2" title="Paso 2: Planificador Triplanar RM 3.0T (Zona III)">${icon('brain')} 2. Planificador RM 3.0T</button>
        </div>
      `
      : `
        <div class="mission-head-row">
          <div class="case-badge" id="hudCaseTitle">Caso 1/10: TC de Cráneo Simple</div>
          <span class="mode-badge" id="hudModeBadge">${icon('check')} Práctica Libre</span>
          <span class="streak-badge hidden" id="hudStreakBadge">${icon('spark')} Racha: 0</span>
        </div>
        <div class="mission-steps" id="hudMissionSteps">
          <span class="step clickable active" data-step="1" role="button" tabindex="0" title="Abrir Orden Médica y selector de casos">1. Orden</span>
          <span class="step clickable" data-step="2" role="button" tabindex="0" title="Guía hacia el Escáner TC (abre si estás cerca)">2. Escáner TC</span>
          <span class="step clickable" data-step="3" role="button" tabindex="0" title="Guía hacia la Consola TC (abre si estás cerca)">3. Consola</span>
        </div>
      `;

    const specialtyBadgeHtml = options.specialtyBadgeHtml
      || (isRM ? `${icon('mri')} MUNDO RM 3.0T` : `${icon('ct')} MUNDO TC`);

    const top = this._el('div', 'hud-top');
    this.topBar = top;
    this.leftCard = this._el('div', `hud-card mission-card${isRM ? ' is-mri' : ''}`, options.leftCardHtml || defaultLeftCardHtml);
    this.rightCard = this._el('div', 'hud-right-group', `
      <div class="wing-nav world-nav" id="hudWorldNav">
        <a class="hud-btn btn-service-home" id="btnBackToHospital" href="${esc(this.hospitalUrl)}" title="Volver al Servicio de Imagenología (RIS)">${icon('hospital')} ← Hospital</a>
        <span class="world-pill ${isRM ? 'rm' : 'tc'}" id="hudWorldPill">${specialtyBadgeHtml}</span>
      </div>
      ${options.rightExtraBeforeHtml || ''}
      <div class="hud-pill rank-pill" id="hudRankPill" title="Ver Bitácora Clínica (${TOTAL_CATALOG_STUDIES} casos)" role="button" tabindex="0"><span id="hudRank">Estudiante</span> · <span id="hudXp">0</span> XP</div>
      <div class="hud-pill coin-pill">🪙 <span id="hudCoins">0</span></div>
      <button type="button" class="hud-btn" id="btnToggleCoat" title="Ponerse o quitarse la bata de tecnólogo">${icon('coat')} Bata</button>
      ${options.rightExtraAfterCoatHtml || ''}
      <button type="button" class="hud-btn" id="btnOpenPlugins" title="Gestor de Plugins UI (P)" aria-haspopup="true">${icon('plugins')} Plugins</button>
      <button type="button" class="hud-btn" id="btnOpenHelp" title="Controles" aria-label="Controles y ayuda">${icon('help')}</button>
      <button type="button" class="hud-btn" id="btnToggleMute" title="Sonido" aria-label="Silenciar sonido">${icon('volumeOn')}</button>
    `);
    top.append(this.leftCard, this.rightCard);
    this.root.appendChild(top);

    this.promptEl = this._el('div', 'hud-prompt hidden');
    this.promptEl.setAttribute('role', 'button');
    this.promptEl.setAttribute('tabindex', '0');
    this.promptEl.title = 'Haz clic o presiona E para interactuar';
    this.root.appendChild(this.promptEl);

    this.toastEl = this._el('div', 'hud-toast hidden');
    this.toastEl.setAttribute('aria-live', 'polite');
    this.toastEl.setAttribute('role', 'status');
    this.root.appendChild(this.toastEl);

    const helpTitle = options.helpTitle || 'Controles y Flujo del Simulador';
    const defaultHelpBody = `
      <div class="info-box">
        <strong>Controles PC:</strong>
        <p><code>WASD</code> / Flechas: caminar · <code>Shift</code>: correr · <code>Espacio</code>: saltar · <code>E</code>: usar estación · Arrastrar ratón: girar cámara · Rueda: zoom · <code>Esc</code>: cerrar panel.<br>
           <code>M</code>: minimapa · <code>C</code>: cámara · <code>T</code>: iluminación · <code>H</code>: HUD compacto · <code>P</code>: plugins UI.</p>
      </div>
      <div class="info-box">
        <strong>Celular / Tablet:</strong>
        <p>Mitad izquierda: joystick virtual · Mitad derecha: cámara · Botones <b>Saltar</b>, <b>Correr</b> y <b>Usar</b>.</p>
      </div>
    `;
    this.helpModal = this._el('div', 'modal-backdrop hidden', `
      <div class="modal-card ui-panel">
        <div class="modal-header">
          <h2 id="helpTitle">${esc(helpTitle)}</h2>
          <button type="button" class="close-btn" id="btnCloseHelp" aria-label="Cerrar ayuda">${icon('close')}</button>
        </div>
        <div class="order-body">
          ${options.helpBodyHtml || defaultHelpBody}
        </div>
      </div>
    `);
    this.helpModal.id = 'helpModal';
    this.helpModal.setAttribute('role', 'dialog');
    this.helpModal.setAttribute('aria-modal', 'true');
    this.helpModal.setAttribute('aria-labelledby', 'helpTitle');
    this.root.appendChild(this.helpModal);
  }

  _bindBaseEvents() {
    if (!this.root) return;

    const hospitalLink = this.root.querySelector('#btnBackToHospital');
    if (hospitalLink) {
      hospitalLink.addEventListener('click', (e) => {
        this.audio?.play?.('click');
        const handler = this.cb.onBackToHospital || this.cb.onBackToService;
        if (typeof handler === 'function') {
          e.preventDefault();
          handler();
        }
      });
    }

    const coatBtn = this.root.querySelector('#btnToggleCoat');
    if (coatBtn) {
      coatBtn.addEventListener('click', () => {
        this.cb.onToggleLabCoat?.();
      });
    }

    const pluginsBtn = this.root.querySelector('#btnOpenPlugins');
    if (pluginsBtn) {
      pluginsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.audio?.play?.('click');
        this.cb.onOpenPlugins?.();
      });
    }

    const rankPill = this.root.querySelector('#hudRankPill');
    if (rankPill) {
      const openProgress = () => {
        this.audio?.play?.('click');
        this.cb.onOpenProgress?.();
      };
      rankPill.addEventListener('click', openProgress);
      rankPill.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openProgress();
        }
      });
    }

    if (this.promptEl) {
      this.promptEl.addEventListener('click', () => {
        this.cb.onInteractPrompt?.();
      });
      this.promptEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.cb.onInteractPrompt?.();
        }
      });
    }

    const helpBtn = this.root.querySelector('#btnOpenHelp');
    if (helpBtn && this.helpModal) {
      helpBtn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.helpModal.classList.remove('hidden');
      });
    }

    const closeHelpBtn = this.root.querySelector('#btnCloseHelp');
    if (closeHelpBtn && this.helpModal) {
      closeHelpBtn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.helpModal.classList.add('hidden');
      });
    }

    const muteBtn = this.root.querySelector('#btnToggleMute');
    this.setMuteState(!!this.audio?.muted);
    if (muteBtn) {
      muteBtn.addEventListener('click', () => {
        const nextMuted = !this.audio?.muted;
        if (typeof this.cb.onToggleMute === 'function') {
          this.cb.onToggleMute(nextMuted);
        } else {
          this.audio?.setMuted?.(nextMuted);
          this.setMuteState(nextMuted);
          if (!nextMuted) this.audio?.play?.('click');
        }
      });
    }

    if (this.topBar && typeof ResizeObserver !== 'undefined') {
      this._topBarObserver = new ResizeObserver(() => this._syncHudTopMetrics());
      this._topBarObserver.observe(this.topBar);
    }
    if (typeof window !== 'undefined') {
      this._onResizeBound = () => this._syncHudTopMetrics();
      window.addEventListener('resize', this._onResizeBound);
    }
  }

  _syncHudTopMetrics() {
    if (typeof document === 'undefined' || !this.topBar || this.topBar.classList.contains('hidden')) return;
    const rect = this.topBar.getBoundingClientRect();
    if (rect.height > 0) {
      const nextTop = Math.ceil(rect.bottom + 8);
      document.documentElement.style.setProperty('--uip-mobile-top', `${nextTop}px`);
    }
  }

  _scheduleHudTopSync() {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => this._syncHudTopMetrics());
    } else {
      this._syncHudTopMetrics();
    }
  }

  updateTopHUD({
    coins = 0,
    xp = 0,
    rank = 'Estudiante',
    labCoat = false,
    title = null,
    modeHtml = null,
    modeClass = null,
    streak = 0,
    difficulty = 'free',
    muted = undefined,
  } = {}) {
    if (!this.root) return;
    const coinsEl = this.root.querySelector('#hudCoins');
    const xpEl = this.root.querySelector('#hudXp');
    const rankEl = this.root.querySelector('#hudRank');
    if (coinsEl) coinsEl.textContent = String(coins ?? 0);
    if (xpEl) xpEl.textContent = String(xp ?? 0);
    if (rankEl) rankEl.textContent = String(rank || 'Estudiante');

    if (title !== null) {
      const titleEl = this.root.querySelector('#hudCaseTitle');
      if (titleEl) titleEl.textContent = String(title);
    }
    if (modeHtml !== null) {
      const modeBadge = this.root.querySelector('#hudModeBadge');
      if (modeBadge) {
        modeBadge.innerHTML = modeHtml;
        if (modeClass) modeBadge.className = modeClass;
      }
    }

    const streakBadge = this.root.querySelector('#hudStreakBadge');
    if (streakBadge) {
      const showStreak = difficulty !== 'free' && streak > 0;
      streakBadge.classList.toggle('hidden', !showStreak);
      if (showStreak) streakBadge.innerHTML = `${icon('spark')} Racha: ${esc(streak)}`;
    }

    this.setLabCoatState(labCoat);
    if (typeof muted === 'boolean') {
      this.setMuteState(muted);
    } else if (this.audio) {
      this.setMuteState(!!this.audio.muted);
    }
    this._scheduleHudTopSync();
  }

  setLabCoatState(enabled) {
    const on = !!enabled;
    const html = `${icon('coat')} ${on ? 'Bata: ON' : 'Bata'}`;
    const btn = this.root?.querySelector('#btnToggleCoat');
    if (btn) {
      btn.classList.toggle('active', on);
      btn.innerHTML = html;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  setMuteState(muted) {
    const m = !!muted;
    const muteBtn = this.root?.querySelector('#btnToggleMute');
    if (!muteBtn) return;
    const ico = icon(m ? 'volumeOff' : 'volumeOn');
    const label = m ? 'Activar sonido' : 'Silenciar sonido';
    muteBtn.innerHTML = ico;
    muteBtn.setAttribute('aria-label', label);
    muteBtn.title = label;
    muteBtn.setAttribute('aria-pressed', m ? 'true' : 'false');
  }

  setTopBarVisible(visible) {
    const show = !!visible;
    if (this.topBar) {
      this.topBar.classList.toggle('hidden', !show);
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('in-service-hub', !show);
    }
    if (show) {
      this._scheduleHudTopSync();
    }
  }

  showPrompt(text) {
    if (!this.promptEl) return;
    if (!text) {
      this.promptEl.classList.add('hidden');
      this.touchCtl?.setInteractVisible?.(false);
      return;
    }
    this.promptEl.textContent = text;
    this.promptEl.classList.remove('hidden');
    this.touchCtl?.setInteractVisible?.(true);
  }

  toast(text, ms = 1800) {
    if (!this.toastEl) return;
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.toastEl?.classList.add('hidden'), ms);
  }

  hideAllPanels() {
    for (const p of this._panels) {
      if (p && p.classList) p.classList.add('hidden');
    }
  }

  renderRisShiftNextButton(nextItem, options = {}) {
    return renderRisShiftNextButton(nextItem, options);
  }

  dispose() {
    clearTimeout(this._toastTimer);
    this._toastTimer = null;
    if (this._topBarObserver) {
      this._topBarObserver.disconnect();
      this._topBarObserver = null;
    }
    if (this._onResizeBound && typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onResizeBound);
      this._onResizeBound = null;
    }
  }
}
