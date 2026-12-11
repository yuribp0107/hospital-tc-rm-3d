// HubApp.js — Portal ligero HTML/CSS del Servicio de Imagenología Hospitalaria (RIS, 0 WebGL / 0 Three.js)
import { Save } from '../../shared/core/Save.js';
import { Audio } from '../../shared/core/Audio.js';
import { DIFFICULTY_MODES, STORAGE_KEY, resolveRoute } from '../../shared/core/constants.js';
import {
  CT_CATALOG,
  MRI_POS_CATALOG,
  MRI_PLAN_CATALOG,
  RX_CATALOG,
  TOTAL_CATALOG_STUDIES,
} from '../../shared/worklist/CatalogManifest.js';
import {
  buildServiceWorklist,
  filterWorklist,
  getWorklistCounts,
  getWorklistItemBest,
  isWorklistItemCompleted,
  getNextWorklistItem,
  buildWorklistEntryUrl,
} from '../../shared/worklist/ServiceWorklist.js';
import { icon } from '../../shared/ui/icons.js';
import { createProgressTrackerPlugin } from '../../shared/ui/plugins/ProgressTrackerPlugin.js';

const MODE_UI_META = {
  free: { icon: 'check', subText: 'Sin reloj · ×1.0' },
  residente: { icon: 'timer', subText: 'Reloj estándar · +35% XP' },
  urgencia: { icon: 'alert', subText: 'Reloj al 65% · +75% XP' },
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getWorldMeta(world) {
  if (world === 'rm') {
    return {
      key: 'rm',
      badgeHtml: `${icon('mri')} MUNDO RM 3.0T`,
      worldName: 'Mundo RM 3.0T',
      goLabel: 'Ir a RM',
      rowClass: 'is-rm',
      badgeClass: 'rm',
      cardClass: 'is-rm',
      btnClass: 'btn-mri-action',
    };
  }
  if (world === 'rx') {
    return {
      key: 'rx',
      badgeHtml: `${icon('target')} SALA RAYOS X 3D`,
      worldName: 'Sala Rayos X 3D',
      goLabel: 'Ir a Rx',
      rowClass: 'is-rx',
      badgeClass: 'rx',
      cardClass: 'is-rx',
      btnClass: 'btn-rx-action',
    };
  }
  return {
    key: 'tc',
    badgeHtml: `${icon('ct')} MUNDO TC`,
    worldName: 'Mundo TC',
    goLabel: 'Ir a TC',
    rowClass: 'is-tc',
    badgeClass: 'tc',
    cardClass: 'is-tc',
    btnClass: '',
  };
}

export class HubApp {
  constructor(uiRoot, options = {}) {
    this.uiRoot = uiRoot || (typeof document !== 'undefined' ? document.getElementById('ui-root') : null);
    this.save = options.save || new Save();
    this.audio = options.audio || new Audio();
    this.navigate = typeof options.navigate === 'function'
      ? options.navigate
      : (url) => {
          if (typeof window !== 'undefined' && window.location) {
            window.location.assign(url);
          }
        };

    this.worklist = buildServiceWorklist(CT_CATALOG, MRI_POS_CATALOG, MRI_PLAN_CATALOG, RX_CATALOG);
    this.activeFilter = 'all';

    const prefs = this.save.getPluginPrefs?.() || {};
    this.difficulty = DIFFICULTY_MODES[prefs.difficulty] ? prefs.difficulty : 'free';
    this.labCoatOn = Boolean(prefs.labCoat);
    this.muted = Boolean(prefs.muted);
    this.audio.setMuted(this.muted);

    this.progressPlugin = createProgressTrackerPlugin();
    this.serviceHubModal = null;
    this.helpModal = null;
    this.toastEl = null;
    this._toastTimer = null;
    this._mounted = false;

    this._onPageShowBound = () => this.refreshFromStorage();
    this._onStorageBound = (e) => {
      if (!e || !e.key || e.key === STORAGE_KEY) {
        this.refreshFromStorage();
      }
    };
    this._onKeyDownBound = (e) => {
      if ((e.code === 'Escape' || e.key === 'Escape') && this.helpModal && !this.helpModal.classList.contains('hidden')) {
        e.preventDefault();
        this.closeHelpModal();
      }
    };
  }

  _buildTcEntryHref() {
    return `${resolveRoute('tc', '.')}?from=hospital&modo=${encodeURIComponent(this.difficulty)}`;
  }

  _buildRmEntryHref() {
    return `${resolveRoute('rm', '.')}?from=hospital`;
  }

  _buildRxEntryHref() {
    return `${resolveRoute('rx', '.')}?lang=es&from=hospital`;
  }

  _createPluginApi() {
    const jumpToCT = (caseId) => {
      this.closeHubModal();
      const url = buildWorklistEntryUrl(
        { world: 'tc', track: 'ct', caseId },
        { basePrefix: '.', difficulty: this.difficulty, risShift: false }
      );
      this.navigate(url);
    };
    const jumpToMRIPos = (idxOrId) => {
      this.closeHubModal();
      const item = typeof idxOrId === 'number'
        ? MRI_POS_CATALOG[idxOrId]
        : MRI_POS_CATALOG.find((c) => c.id === idxOrId);
      const caseId = item?.id || String(idxOrId || 'mri_01');
      const url = buildWorklistEntryUrl(
        { world: 'rm', track: 'posicoil', caseId },
        { basePrefix: '.', difficulty: this.difficulty, risShift: false }
      );
      this.navigate(url);
    };
    const jumpToMRIPlan = (idxOrId) => {
      this.closeHubModal();
      const item = typeof idxOrId === 'number'
        ? MRI_PLAN_CATALOG[idxOrId]
        : MRI_PLAN_CATALOG.find((c) => c.id === idxOrId);
      const caseId = item?.id || String(idxOrId || 'plan_01');
      const url = buildWorklistEntryUrl(
        { world: 'rm', track: 'planificador', caseId },
        { basePrefix: '.', difficulty: this.difficulty, risShift: false }
      );
      this.navigate(url);
    };
    const jumpToRX = (caseId) => {
      this.closeHubModal();
      const url = buildWorklistEntryUrl(
        { world: 'rx', track: 'rx', caseId },
        { basePrefix: '.', difficulty: this.difficulty, risShift: false }
      );
      this.navigate(url);
    };

    return {
      uiRoot: this.uiRoot,
      save: this.save,
      audio: this.audio,
      basePrefix: '.',
      getSnapshot: () => ({
        mode: 'hub',
        difficulty: this.difficulty,
        labCoat: this.labCoatOn,
        muted: this.muted,
      }),
      onJumpToCTCase: jumpToCT,
      onJumpToMRICase: jumpToMRIPos,
      onJumpToMRIPlanCase: jumpToMRIPlan,
      onJumpToRXCase: jumpToRX,
      selectCTCase: jumpToCT,
      selectMRICase: jumpToMRIPos,
      selectMRIPlanCase: jumpToMRIPlan,
      selectRXCase: jumpToRX,
      closeHubModal: () => this.closeHubModal(),
      emit: (evt, payload) => this.emit(evt, payload),
      notify: (msg, ms) => this.toast(msg, ms),
    };
  }

  emit(evt, payload) {
    this.progressPlugin?.onEvent?.(evt, payload);
  }

  closeHubModal() {
    this.closeHelpModal();
  }

  openHelpModal() {
    if (!this.helpModal) return;
    this.helpModal.classList.remove('hidden');
  }

  closeHelpModal() {
    if (!this.helpModal) return;
    this.helpModal.classList.add('hidden');
  }

  openProgressModal() {
    this.progressPlugin?.onEvent?.('openProgress', { mode: 'hub', difficulty: this.difficulty });
  }

  toast(text, ms = 2000) {
    if (!this.toastEl) return;
    this.toastEl.textContent = String(text ?? '');
    this.toastEl.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.toastEl?.classList.add('hidden');
    }, ms);
  }

  mount() {
    if (!this.uiRoot || this._mounted) return this;
    this._mounted = true;

    this.uiRoot.innerHTML = `
      <div class="modal-backdrop service-hub-backdrop" id="serviceHubModal" role="region" aria-labelledby="serviceHubTitle">
        <div class="modal-card service-hub-card ui-panel">
          <div class="service-hub-header">
            <div>
              <div class="header-tags">
                <span class="panel-kicker">SISTEMA DE INFORMACIÓN RADIOLÓGICA · RIS</span>
                <span class="tag-clinical" id="hubProgressSummary">0/${TOTAL_CATALOG_STUDIES} estudios</span>
              </div>
              <h1 id="serviceHubTitle">${icon('hospital', 'ui-ico ui-ico-lg')} Servicio de Imagenología Hospitalaria</h1>
              <p class="sub">Atiende pacientes por orden de llegada o ingresa directamente a Mundo TC, Mundo RM 3.0T o Sala Rayos X 3D.</p>
            </div>
            <div class="service-hub-tools">
              <div class="hud-pill rank-pill" id="hubRankPill" title="Ver Bitácora Clínica (${TOTAL_CATALOG_STUDIES} casos)" role="button" tabindex="0"><span id="hubRank">Estudiante</span> · <span id="hubXp">0</span> XP</div>
              <div class="hud-pill coin-pill">🪙 <span id="hubCoins">0</span></div>
              <button type="button" class="hud-btn" id="btnHubToggleCoat" title="Ponerse o quitarse la bata de tecnólogo">${icon('coat')} Bata</button>
              <button type="button" class="hud-btn" id="btnHubOpenHelp" title="Controles y flujo clínico" aria-label="Controles y ayuda">${icon('help')}</button>
              <button type="button" class="hud-btn" id="btnHubToggleMute" title="Sonido" aria-label="Silenciar sonido">${icon('volumeOn')}</button>
            </div>
          </div>

          <div class="service-hub-body">
            <div class="hub-hero-grid">
              <div class="hub-next-card" id="hubNextCard">
                <div class="hub-next-top">
                  <span class="hub-world-badge tc" id="hubNextWorldBadge">${icon('ct')} MUNDO TC</span>
                  <span class="tag-clinical" id="hubNextUrgency">Turno</span>
                  <span class="hub-subtype-tag" id="hubNextSubtype">Tomografía</span>
                </div>
                <div class="hub-next-kicker">SIGUIENTE PACIENTE EN TURNO</div>
                <h2 id="hubNextTitle">Cargando lista RIS...</h2>
                <p class="hub-next-patient" id="hubNextPatient"></p>
                <p class="hub-next-summary" id="hubNextSummary"></p>
                <div class="hub-next-actions">
                  <button type="button" class="btn-primary hub-attend-btn" id="btnHubAttendNext">${icon('play')} Atender Siguiente Paciente</button>
                </div>
              </div>

              <div class="hub-side-col">
                <div class="hub-world-cards">
                  <a class="hub-world-card tc" id="btnHubEnterTC" href="${esc(this._buildTcEntryHref())}">
                    <div class="hub-wc-icon">${icon('ct', 'ui-ico ui-ico-lg')}</div>
                    <div class="hub-wc-body">
                      <strong>Entrar a Mundo TC</strong>
                      <span id="hubWorldTcCount">Sala de Tomografía + Consola · 0/${CT_CATALOG.length} casos</span>
                    </div>
                    <span class="hub-wc-go">Entrar ${icon('arrowRight')}</span>
                  </a>
                  <a class="hub-world-card rm" id="btnHubEnterRM" href="${esc(this._buildRmEntryHref())}">
                    <div class="hub-wc-icon">${icon('mri', 'ui-ico ui-ico-lg')}</div>
                    <div class="hub-wc-body">
                      <strong>Entrar a Mundo RM 3.0T</strong>
                      <span id="hubWorldRmCount">PosiCoil Zona IV + Planificador Zona III · 0/${MRI_POS_CATALOG.length + MRI_PLAN_CATALOG.length} casos</span>
                    </div>
                    <span class="hub-wc-go">Entrar ${icon('arrowRight')}</span>
                  </a>
                  <a class="hub-world-card rx" id="btnHubEnterRX" href="${esc(this._buildRxEntryHref())}">
                    <div class="hub-wc-icon">${icon('target', 'ui-ico ui-ico-lg')}</div>
                    <div class="hub-wc-body">
                      <strong>Entrar a Sala Rayos X 3D</strong>
                      <span id="hubWorldRxCount">Húmero Derecho AP y Lateral · 0/${RX_CATALOG.length} proyecciones</span>
                    </div>
                    <span class="hub-wc-go">Entrar ${icon('arrowRight')}</span>
                  </a>
                  <a class="hub-world-card rm" id="btnHubEnterRMSynth" href="./mri/planificador/consola/index.html">
                    <div class="hub-wc-icon">${icon('brain', 'ui-ico ui-ico-lg')}</div>
                    <div class="hub-wc-body">
                      <strong>Consola RM Sintética</strong>
                      <span>Fantoma 3D · SE/TSE/FLAIR/STIR/GRE · Espacio-k</span>
                    </div>
                    <span class="hub-wc-go">Entrar ${icon('arrowRight')}</span>
                  </a>
                </div>

                <div class="hub-diff-box">
                  <div class="hub-diff-head">
                    <span>${icon('timer')} Modalidad / Guardia</span>
                    <span class="hub-shift-mini" id="hubShiftStats">${icon('trophy')} Racha: 0</span>
                  </div>
                  <div class="hub-diff-row" id="hubDifficultyRow"></div>
                </div>
              </div>
            </div>

            <div class="hub-worklist-section">
              <div class="hub-worklist-head">
                <div>
                  <strong>${icon('clipboard')} Lista de Trabajo del Servicio (${TOTAL_CATALOG_STUDIES} exámenes)</strong>
                  <span class="sub">Haz clic en cualquier paciente para ir directo a su sala y estación</span>
                </div>
                <div class="hub-worklist-tabs" id="hubWorklistTabs" role="tablist">
                  <button type="button" class="hub-tab active" data-hub-filter="all" role="tab" aria-selected="true">Todos (${TOTAL_CATALOG_STUDIES})</button>
                  <button type="button" class="hub-tab" data-hub-filter="tc" role="tab" aria-selected="false">${icon('ct')} TC (${CT_CATALOG.length})</button>
                  <button type="button" class="hub-tab is-rm" data-hub-filter="posicoil" role="tab" aria-selected="false">${icon('mri')} PosiCoil RM (${MRI_POS_CATALOG.length})</button>
                  <button type="button" class="hub-tab is-rm" data-hub-filter="planificador" role="tab" aria-selected="false">${icon('brain')} Planificador RM (${MRI_PLAN_CATALOG.length})</button>
                  <button type="button" class="hub-tab is-rx" data-hub-filter="rx" role="tab" aria-selected="false">${icon('target')} Rayos X (${RX_CATALOG.length})</button>
                  <button type="button" class="hub-tab" data-hub-filter="pending" role="tab" aria-selected="false">${icon('timer')} Pendientes (${TOTAL_CATALOG_STUDIES})</button>
                </div>
              </div>
              <div class="hub-worklist-list" id="hubWorklistList"></div>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-backdrop hidden" id="helpModal" role="dialog" aria-modal="true" aria-labelledby="helpTitle">
        <div class="modal-card ui-panel">
          <div class="modal-header">
            <h2 id="helpTitle">Controles y Flujo del Simulador</h2>
            <button type="button" class="close-btn" id="btnCloseHelp" aria-label="Cerrar ayuda">${icon('close')}</button>
          </div>
          <div class="order-body">
            <div class="info-box">
              <strong>Flujo en Servicio de Imagenología (RIS) + Salas 3D:</strong>
              <p>1) Desde esta portada <b>RIS</b>, atiende al siguiente paciente del turno (<code>&amp;risShift=1</code>) o entra directamente a <b>Mundo TC</b>, <b>Mundo RM 3.0T</b> o <b>Sala Rayos X 3D</b>.<br>
                 2) En <b>Mundo TC</b>: revisa la <b>Orden</b> en Recepción, posiciona al paciente en el <b>Escáner TC</b>, ajusta <b>kV, mAs, Pitch, Contraste IV</b> cuidando el principio <b>ALARA</b> en la <b>Consola</b>, adquiere Topograma y dispara RX.<br>
                 3) En <b>Mundo RM 3.0T</b>: completa el flujo guiado — <b>Paso 1: PosiCoil 3D</b> en Zona IV (bobinas RF y seguridad) → <b>Paso 2: Planificador Triplanar RM 3.0T</b> en Zona III.<br>
                 4) En <b>Sala Rayos X 3D</b>: alinea tubo de rayos X, receptor e incidencia de húmero derecho (AP / Lateral) con DRR Beer-Lambert en tiempo real.<br>
                 5) Tu progreso por los <b>${TOTAL_CATALOG_STUDIES} estudios</b> (${CT_CATALOG.length} TC · ${MRI_POS_CATALOG.length} PosiCoil · ${MRI_PLAN_CATALOG.length} Planificador · ${RX_CATALOG.length} Rayos X) queda unificado en la <b>Bitácora Clínica</b> (clic en tu rango arriba a la derecha).</p>
            </div>
            <div class="info-box">
              <strong>Controles en Salas 3D (PC):</strong>
              <p><code>WASD</code> / Flechas: caminar · <code>Shift</code>: correr · <code>Espacio</code>: saltar · <code>E</code>: usar estación · Arrastrar ratón: girar cámara · Rueda: zoom · <code>Esc</code>: cerrar panel.<br>
                 <code>M</code>: minimapa · <code>C</code>: cámara · <code>T</code>: iluminación · <code>H</code>: HUD compacto · <code>P</code>: plugins UI.</p>
            </div>
            <div class="info-box">
              <strong>Celular / Tablet:</strong>
              <p>Mitad izquierda: joystick virtual · Mitad derecha: cámara · Botones <b>Saltar</b>, <b>Correr</b> y <b>Usar</b>.</p>
            </div>
            <div class="info-box">
              <strong>Bases de datos médicas reales (acceso abierto):</strong>
              <p>Atlas TC y RM 3.0T de acceso abierto (ICBM 152 MNI, McCausland Center 3.0T, NIH C-STAR, Spinal Cord Toolbox PAM50, 3D Slicer NiiVue y Wikimedia Commons Medical Radiology). Detalle completo y licencias en <code>assets/ATTRIBUTION.md</code>.</p>
            </div>
          </div>
        </div>
      </div>

      <div class="hud-toast hidden" id="hubToast" aria-live="polite" role="status"></div>
    `;

    this.serviceHubModal = this.uiRoot.querySelector('#serviceHubModal');
    this.helpModal = this.uiRoot.querySelector('#helpModal');
    this.toastEl = this.uiRoot.querySelector('#hubToast');

    this._bindEvents();
    this.progressPlugin.mount(this._createPluginApi());
    this.render();

    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', this._onPageShowBound);
      window.addEventListener('storage', this._onStorageBound);
      window.addEventListener('keydown', this._onKeyDownBound);
    }
    return this;
  }

  _bindEvents() {
    if (!this.serviceHubModal) return;

    const rankPill = this.serviceHubModal.querySelector('#hubRankPill');
    if (rankPill) {
      const openProg = () => {
        this.audio.play('click');
        this.openProgressModal();
      };
      rankPill.addEventListener('click', openProg);
      rankPill.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openProg();
        }
      });
    }

    this.serviceHubModal.querySelector('#btnHubToggleCoat')?.addEventListener('click', () => {
      this.labCoatOn = !this.labCoatOn;
      this.save.setPluginPrefs?.({ labCoat: this.labCoatOn });
      this.audio.play('click');
      this._syncCoatButton();
      this.toast(this.labCoatOn ? '🥼 Bata clínica equipada' : '🥼 Bata clínica guardada');
    });

    this.serviceHubModal.querySelector('#btnHubOpenHelp')?.addEventListener('click', () => {
      this.audio.play('click');
      this.openHelpModal();
    });

    this.serviceHubModal.querySelector('#btnHubToggleMute')?.addEventListener('click', () => {
      this.muted = !this.muted;
      this.audio.setMuted(this.muted);
      this.save.setPluginPrefs?.({ muted: this.muted });
      this._syncMuteButton();
      if (!this.muted) this.audio.play('click');
    });

    this.serviceHubModal.querySelector('#btnHubAttendNext')?.addEventListener('click', () => {
      const nextItem = getNextWorklistItem(this.worklist, this.save.data);
      if (!nextItem) return;
      this.audio.play('beep');
      const url = buildWorklistEntryUrl(nextItem, {
        basePrefix: '.',
        difficulty: this.difficulty,
        risShift: true,
      });
      this.navigate(url);
    });

    for (const id of ['#btnHubEnterTC', '#btnHubEnterRM', '#btnHubEnterRX']) {
      this.serviceHubModal.querySelector(id)?.addEventListener('click', () => {
        this.audio.play('click');
      });
    }

    this.serviceHubModal.querySelectorAll('#hubWorklistTabs [data-hub-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextFilter = btn.dataset.hubFilter || 'all';
        if (nextFilter === this.activeFilter) return;
        this.audio.play('click');
        this.activeFilter = nextFilter;
        this.render();
      });
    });

    if (this.helpModal) {
      this.helpModal.querySelector('#btnCloseHelp')?.addEventListener('click', () => {
        this.audio.play('click');
        this.closeHelpModal();
      });
      this.helpModal.addEventListener('click', (e) => {
        if (e.target === this.helpModal) {
          this.audio.play('click');
          this.closeHelpModal();
        }
      });
    }
  }

  _syncCoatButton() {
    const btn = this.serviceHubModal?.querySelector('#btnHubToggleCoat');
    if (!btn) return;
    btn.classList.toggle('active', this.labCoatOn);
    btn.innerHTML = `${icon('coat')} ${this.labCoatOn ? 'Bata: ON' : 'Bata'}`;
    btn.setAttribute('aria-pressed', this.labCoatOn ? 'true' : 'false');
  }

  _syncMuteButton() {
    const btn = this.serviceHubModal?.querySelector('#btnHubToggleMute');
    if (!btn) return;
    const label = this.muted ? 'Activar sonido' : 'Silenciar sonido';
    btn.innerHTML = icon(this.muted ? 'volumeOff' : 'volumeOn');
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.setAttribute('aria-pressed', this.muted ? 'true' : 'false');
  }

  refreshFromStorage() {
    this.save.reload();
    const prefs = this.save.getPluginPrefs?.() || {};
    this.difficulty = DIFFICULTY_MODES[prefs.difficulty] ? prefs.difficulty : 'free';
    this.labCoatOn = Boolean(prefs.labCoat);
    this.muted = Boolean(prefs.muted);
    this.audio.setMuted(this.muted);
    this.render();
    this.progressPlugin?.onEvent?.('progressUpdated');
  }

  render() {
    if (!this.serviceHubModal) return;

    const saveData = this.save.data || {};
    const counts = getWorklistCounts(this.worklist, saveData);
    const nextItem = getNextWorklistItem(this.worklist, saveData);
    const allCompleted = counts.pending === 0 && counts.total > 0;

    // Header stats & toggles
    const rankEl = this.serviceHubModal.querySelector('#hubRank');
    const xpEl = this.serviceHubModal.querySelector('#hubXp');
    const coinsEl = this.serviceHubModal.querySelector('#hubCoins');
    const progEl = this.serviceHubModal.querySelector('#hubProgressSummary');
    if (rankEl) rankEl.textContent = String(this.save.getRank() || 'Estudiante');
    if (xpEl) xpEl.textContent = String(saveData.xp ?? 0);
    if (coinsEl) coinsEl.textContent = String(saveData.coins ?? 0);
    if (progEl) {
      progEl.textContent = `${counts.completed}/${counts.total} estudios · TC ${counts.tcDone}/${counts.tcTotal} · PosiCoil ${counts.posDone}/${counts.posTotal} · Plan ${counts.planDone}/${counts.planTotal} · Rx ${counts.rxDone}/${counts.rxTotal}`;
    }

    this._syncCoatButton();
    this._syncMuteButton();

    // World cards (live completion counts & dynamic TC difficulty href)
    const enterTC = this.serviceHubModal.querySelector('#btnHubEnterTC');
    const enterRM = this.serviceHubModal.querySelector('#btnHubEnterRM');
    const enterRX = this.serviceHubModal.querySelector('#btnHubEnterRX');
    if (enterTC) enterTC.setAttribute('href', this._buildTcEntryHref());
    if (enterRM) enterRM.setAttribute('href', this._buildRmEntryHref());
    if (enterRX) enterRX.setAttribute('href', this._buildRxEntryHref());

    const tcMetaEl = this.serviceHubModal.querySelector('#hubWorldTcCount');
    const rmMetaEl = this.serviceHubModal.querySelector('#hubWorldRmCount');
    const rxMetaEl = this.serviceHubModal.querySelector('#hubWorldRxCount');
    if (tcMetaEl) {
      tcMetaEl.textContent = `Sala de Tomografía + Consola · ${counts.tcDone}/${counts.tcTotal} casos`;
    }
    if (rmMetaEl) {
      rmMetaEl.textContent = `PosiCoil Zona IV + Planificador Zona III · ${counts.rmDone}/${counts.rmTotal} casos`;
    }
    if (rxMetaEl) {
      rxMetaEl.textContent = `Húmero Derecho AP y Lateral · ${counts.rxDone}/${counts.rxTotal} proyecciones`;
    }

    // Hero card: Siguiente paciente en turno
    const nextCard = this.serviceHubModal.querySelector('#hubNextCard');
    const nextBadge = this.serviceHubModal.querySelector('#hubNextWorldBadge');
    const nextUrgency = this.serviceHubModal.querySelector('#hubNextUrgency');
    const nextSubtype = this.serviceHubModal.querySelector('#hubNextSubtype');
    const nextTitle = this.serviceHubModal.querySelector('#hubNextTitle');
    const nextPatient = this.serviceHubModal.querySelector('#hubNextPatient');
    const nextSummary = this.serviceHubModal.querySelector('#hubNextSummary');
    const nextBtn = this.serviceHubModal.querySelector('#btnHubAttendNext');

    if (nextItem) {
      const wm = getWorldMeta(nextItem.world);
      if (nextCard) {
        nextCard.className = `hub-next-card ${wm.cardClass}`;
      }
      if (nextBadge) {
        nextBadge.innerHTML = wm.badgeHtml;
        nextBadge.className = `hub-world-badge ${wm.badgeClass}`;
      }
      if (nextUrgency) nextUrgency.textContent = nextItem.urgency || 'Turno clínico';
      if (nextSubtype) nextSubtype.textContent = nextItem.subTypeLabel || nextItem.modalityLabel;
      if (nextTitle) nextTitle.textContent = nextItem.title;
      if (nextPatient) nextPatient.textContent = `${nextItem.patient}${nextItem.region ? ` · ${nextItem.region}` : ''}`;
      if (nextSummary) nextSummary.textContent = nextItem.summary || '';
      if (nextBtn) {
        nextBtn.innerHTML = allCompleted
          ? `${icon('check')} Turno completo — Repasar en ${wm.worldName} ${icon('arrowRight')}`
          : `${icon('play')} Atender en ${wm.worldName} ${icon('arrowRight')}`;
        nextBtn.className = `btn-primary hub-attend-btn ${wm.btnClass}`.trim();
      }
    }

    // Shift stats & difficulty mode selector
    const shiftEl = this.serviceHubModal.querySelector('#hubShiftStats');
    if (shiftEl) {
      shiftEl.innerHTML = `${icon('trophy')} Racha: ${esc(saveData.bestStreak ?? 0)}`;
    }

    const diffRow = this.serviceHubModal.querySelector('#hubDifficultyRow');
    if (diffRow) {
      diffRow.innerHTML = '';
      for (const mKey of Object.keys(DIFFICULTY_MODES)) {
        const cfg = DIFFICULTY_MODES[mKey];
        const uiMeta = MODE_UI_META[mKey] || MODE_UI_META.free;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `hub-diff-btn diff-${esc(mKey)}${mKey === this.difficulty ? ' active' : ''}`;
        btn.setAttribute('aria-pressed', mKey === this.difficulty ? 'true' : 'false');
        btn.dataset.difficulty = mKey;
        btn.title = cfg.description || cfg.label;
        btn.innerHTML = `<strong>${icon(uiMeta.icon)} ${esc(cfg.label)}</strong><span>${esc(uiMeta.subText)}</span>`;
        btn.addEventListener('click', () => {
          this.audio.play('click');
          this.difficulty = mKey;
          this.save.setPluginPrefs?.({ difficulty: mKey });
          this.render();
        });
        diffRow.appendChild(btn);
      }
    }

    // Filter tabs
    const tabLabels = {
      all: `Todos (${counts.total})`,
      tc: `${icon('ct')} TC (${counts.tcTotal})${counts.tcDone > 0 ? ` · ${counts.tcDone}✓` : ''}`,
      posicoil: `${icon('mri')} PosiCoil RM (${counts.posTotal})${counts.posDone > 0 ? ` · ${counts.posDone}✓` : ''}`,
      planificador: `${icon('brain')} Planificador RM (${counts.planTotal})${counts.planDone > 0 ? ` · ${counts.planDone}✓` : ''}`,
      rx: `${icon('target')} Rayos X (${counts.rxTotal})${counts.rxDone > 0 ? ` · ${counts.rxDone}✓` : ''}`,
      pending: `${icon('timer')} Pendientes (${counts.pending})`,
    };
    this.serviceHubModal.querySelectorAll('#hubWorklistTabs [data-hub-filter]').forEach((tab) => {
      const key = tab.dataset.hubFilter;
      if (tabLabels[key]) tab.innerHTML = tabLabels[key];
      const active = key === this.activeFilter;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    // Worklist rows
    const listEl = this.serviceHubModal.querySelector('#hubWorklistList');
    if (listEl) {
      const items = filterWorklist(this.worklist, this.activeFilter, saveData);
      listEl.innerHTML = '';
      if (items.length === 0) {
        listEl.innerHTML = `<div class="hub-worklist-empty">${icon('check')} Todos los estudios de esta categoría están completados.</div>`;
      } else {
        for (const item of items) {
          const done = isWorklistItemCompleted(item, saveData);
          const best = getWorklistItemBest(item, saveData);
          const isNext = Boolean(nextItem && nextItem.uid === item.uid);
          const wm = getWorldMeta(item.world);

          const row = document.createElement('div');
          row.className = `hub-worklist-row ${wm.rowClass}${done ? ' is-done' : ''}${isNext ? ' is-next' : ''}`;
          row.tabIndex = 0;
          row.dataset.worklistUid = item.uid;

          const bestStr = best
            ? `${'⭐'.repeat(best.stars || 0)} (${best.score})`
            : (isNext ? 'Siguiente en turno' : 'Pendiente');
          const nextBadgeHtml = isNext ? '<span class="hub-row-next-tag">TURNO ACTUAL</span>' : '';

          row.innerHTML = `
            <div class="hub-row-mod">
              <span class="hub-world-badge ${wm.badgeClass}">${esc(item.modalityLabel)}</span>
              <span class="hub-row-sub">${esc(item.subTypeLabel)}</span>
            </div>
            <div class="hub-row-main">
              <div class="hub-row-title">${esc(item.title)} ${nextBadgeHtml}</div>
              <div class="hub-row-meta">${esc(item.patient)} · ${esc(item.region)} · ${esc(item.urgency)}</div>
            </div>
            <div class="hub-row-right">
              <span class="hub-row-score ${done ? 'done' : ''}">${esc(bestStr)}</span>
              <button type="button" class="btn-secondary hub-row-go">${esc(wm.goLabel)} ${icon('arrowRight')}</button>
            </div>
          `;

          const openItem = () => {
            this.audio.play('click');
            const url = buildWorklistEntryUrl(item, {
              basePrefix: '.',
              difficulty: this.difficulty,
              risShift: false,
            });
            this.navigate(url);
          };

          row.querySelector('.hub-row-go')?.addEventListener('click', (e) => {
            e.stopPropagation();
            openItem();
          });
          row.addEventListener('click', openItem);
          row.addEventListener('keydown', (e) => {
            if (e.target === row && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              openItem();
            }
          });
          listEl.appendChild(row);
        }
      }
    }
  }

  dispose() {
    clearTimeout(this._toastTimer);
    this._toastTimer = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pageshow', this._onPageShowBound);
      window.removeEventListener('storage', this._onStorageBound);
      window.removeEventListener('keydown', this._onKeyDownBound);
    }
    this.progressPlugin?.dispose?.();
    this._mounted = false;
  }
}

if (typeof document !== 'undefined') {
  const boot = () => {
    const root = document.getElementById('ui-root');
    if (!root || root.dataset.hubMounted === '1') return;
    root.dataset.hubMounted = '1';
    const app = new HubApp(root);
    app.mount();
    if (typeof window !== 'undefined') {
      window.__hubApp = app;
    }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}
