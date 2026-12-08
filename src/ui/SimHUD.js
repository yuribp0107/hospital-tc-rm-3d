// SimHUD.js — Interfaz clínica para Hospital TC & RM 3.0T
import { CT_CASES, ORIENTATIONS, ACCESSORIES, DIFFICULTY_MODES, SFOV_OPTIONS, computeDoseMetrics } from '../sim/CTCases.js';
import {
  renderScout,
  renderAxialResult,
  hitTestScout,
  applyScoutDrag,
  getScoutBoxGeometry,
  setCustomScoutImage,
  clampScoutOffsetMm,
  getScoutMaxOffsetMm,
} from '../sim/ScoutRenderer.js';
import { MRI_COIL_CATALOG, MRI_CASES, getLaserAnatomicalRegion } from '../sim/MRICases.js';
import {
  MRI_PLAN_CASES,
  LOCALIZER_SLICE_COUNT,
  LOCALIZER_SLICE_CENTER,
  DEFAULT_WINDOW_WIDTH,
  DEFAULT_WINDOW_LEVEL,
  getPlaneBoxGeometry,
  renderTriplanarLocalizer,
  hitTestMRIPlane,
  applyMRIPlaneDrag,
  getPlaneHoverNorm,
  computeCoverageMm,
  renderMRIResultSlice,
  renderPosiCoilReferencePreview,
  setCustomMRIPlaneImage,
  hasCustomMRIPlaneImage,
  clearCustomMRIPlaneImage,
  clearAllCustomMRIPlaneImages,
} from '../sim/MRIPlannerRenderer.js';
import {
  buildServiceWorklist,
  filterWorklist,
  getWorklistCounts,
  getWorklistItemBest,
  isWorklistItemCompleted,
  getNextWorklistItem,
  getLinkedPlanCaseId,
} from '../sim/ServiceWorklist.js';
import {
  DATASET_ATTRIBUTIONS,
  getCTDatasetInfo,
  getMRIDatasetInfo,
  getPosiCoilReferenceInfo,
} from '../sim/MedicalDatasets.js';
import { icon } from './icons.js';

const TOTAL_STUDIES = CT_CASES.length + MRI_CASES.length + MRI_PLAN_CASES.length;
const KV_OPTIONS = [80, 100, 120, 140];
const SLICE_OPTIONS = [1.0, 1.5, 3.0, 5.0];

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const PHASE_LABELS = {
  none: 'Sin contraste',
  arterial: 'Arterial',
  portal: 'Portal',
};

const SOMATOTYPE_META = {
  pediatric: { label: 'Pediátrico', badge: 'Ped', cls: 'tag-pediatric', miniCls: 'b-pediatric' },
  bariatric: { label: 'Bariátrico', badge: 'Bar', cls: 'tag-bariatric', miniCls: 'b-bariatric' },
  elderly: { label: 'Adulto Mayor', badge: 'Mayor', cls: 'tag-elderly', miniCls: '' },
  standard: null,
};

const MODE_FALLBACKS = {
  free: { label: 'Práctica Libre', icon: 'check', desc: 'Sin reloj · Aprende a tu ritmo (×1.0)' },
  residente: { label: 'Guardia Residente', icon: 'timer', desc: 'Reloj estándar · +35% monedas y XP' },
  urgencia: { label: 'Guardia Urgencia', icon: 'alert', desc: 'Reloj al 65% · +75% monedas y XP' },
};

function getModeInfo(modeKey) {
  const key = modeKey && MODE_FALLBACKS[modeKey] ? modeKey : 'free';
  const cfg = DIFFICULTY_MODES?.[key];
  const fb = MODE_FALLBACKS[key];
  const label = cfg?.label || fb.label;
  const iconName = fb.icon;
  const mult = cfg?.rewardMultiplier ?? cfg?.coinMultiplier ?? cfg?.scoreMultiplier ?? null;
  const desc = cfg?.description || (mult ? `${fb.desc.split('·')[0].trim()} · ×${mult}` : fb.desc);
  return { key, label, icon: iconName, short: `${icon(iconName)} ${esc(label)}`, desc };
}

function formatTimer(sec) {
  const s = Math.max(0, Math.ceil(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function formatNum(n, dec = 1) {
  return Number.isFinite(n) ? n.toFixed(dec) : '—';
}

function getMRIEdgeCursor(part, angleRad = 0) {
  if (part === 'rotate') return 'grab';
  if (part === 'move') return 'move';
  if (part !== 'left' && part !== 'right' && part !== 'top' && part !== 'bottom') {
    return 'crosshair';
  }
  const baseRad = (part === 'top' || part === 'bottom') ? Math.PI * 0.5 : 0;
  const normalRad = (((angleRad + baseRad) % Math.PI) + Math.PI) % Math.PI;
  if (normalRad < Math.PI / 8 || normalRad >= (7 * Math.PI) / 8) return 'ew-resize';
  if (normalRad < (3 * Math.PI) / 8) return 'nwse-resize';
  if (normalRad < (5 * Math.PI) / 8) return 'ns-resize';
  return 'nesw-resize';
}

export class SimHUD {
  constructor(root, {
    input,
    audio,
    touchCtl,
    onSelectCase,
    onSelectDifficulty,
    onToggleLabCoat,
    onAcceptOrder,
    onStateChange,
    onCameraPreset,
    onToggleGantryTransparent,
    onConfirmGantry,
    onAcquireScout,
    onAcquireCT,
    onRetry,
    onNextCase,
    onCloseStation,
    onTeleportWing,
    onOpenMRI,
    onMRIPosChange,
    onMRICameraPreset,
    onToggleMagnetTransparent,
    onMRISelectCase,
    onMRITransferIsocenter,
    onMRIEvaluate,
    onMRIRetry,
    onMRINextCase,
    onMRIPlanChange,
    onMRIPlanSelectCase,
    onMRIPlanReset,
    onMRIPlanAcquire,
    onMRIPlanRetry,
    onMRIPlanNextCase,
    onOpenPlugins,
    onOpenProgress,
    onStepClick,
    onMRIStepClick,
    onBackToService,
    onEnterWorld,
    onDispatchWorklistItem,
    onAttendNextPatient,
    onContinueMRIToPlanner,
    onInteractPrompt,
  }) {
    this.root = root || document.getElementById('hud');
    this.input = input;
    this.audio = audio;
    this.touchCtl = touchCtl;
    this.cb = {
      onSelectCase,
      onSelectDifficulty,
      onToggleLabCoat,
      onAcceptOrder,
      onStateChange,
      onCameraPreset,
      onToggleGantryTransparent,
      onConfirmGantry,
      onAcquireScout,
      onAcquireCT,
      onRetry,
      onNextCase,
      onCloseStation,
      onTeleportWing,
      onOpenMRI,
      onMRIPosChange,
      onMRICameraPreset,
      onToggleMagnetTransparent,
      onMRISelectCase,
      onMRITransferIsocenter,
      onMRIEvaluate,
      onMRIRetry,
      onMRINextCase,
      onMRIPlanChange,
      onMRIPlanSelectCase,
      onMRIPlanReset,
      onMRIPlanAcquire,
      onMRIPlanRetry,
      onMRIPlanNextCase,
      onOpenPlugins,
      onOpenProgress,
      onStepClick,
      onMRIStepClick,
      onBackToService,
      onEnterWorld,
      onDispatchWorklistItem,
      onAttendNextPatient,
      onContinueMRIToPlanner,
      onInteractPrompt,
    };

    this._lastTimerSec = null;
    this._hoverSyncZCm = null;
    this._hubFilter = 'all';
    this._lastHubState = null;
    this._mriPlanHoverNorm = null;
    this._mriActiveDrag = null;
    this._mriHoverPart = null;
    this._mriDragBadge = null;
    this._pendingMriUploadPlane = 'SAG';
    this._lastMRIPlanCase = null;
    this._lastMRIPlanState = null;
    this._lastMRICoilConfigId = null;
    this._buildDOM();
    this._bindEvents();
  }

  _el(tag, cls, html = '') {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (html) el.innerHTML = html;
    return el;
  }

  _buildDOM() {
    this.root.innerHTML = '';

    // 1. Top Bar
    const top = this._el('div', 'hud-top');
    this.topBar = top;
    this.leftCard = this._el('div', 'hud-card mission-card', `
      <div class="mission-head-row">
        <div class="case-badge" id="hudCaseTitle">Caso 1/${CT_CASES.length}: TC de Cráneo Simple</div>
        <span class="mode-badge" id="hudModeBadge">${icon('check')} Práctica Libre</span>
        <span class="streak-badge hidden" id="hudStreakBadge">${icon('spark')} Racha: 0</span>
      </div>
      <div class="mission-steps" id="hudMissionSteps">
        <span class="step clickable active" data-step="1" role="button" tabindex="0" title="Abrir Orden Médica y selector de casos">1. Orden</span>
        <span class="step clickable" data-step="2" role="button" tabindex="0" title="Guía hacia el Escáner TC (abre si estás cerca)">2. Escáner TC</span>
        <span class="step clickable" data-step="3" role="button" tabindex="0" title="Guía hacia la Consola TC (abre si estás cerca)">3. Consola</span>
      </div>
      <div class="mission-steps mri-mission-steps hidden" id="hudMriSteps">
        <button type="button" class="step step-mri-btn active" id="btnHudMriStep1" data-mri-step="1" title="Paso 1: Posicionar paciente y bobina RF (PosiCoil 3D en Zona IV)">${icon('mri')} 1. PosiCoil 3D</button>
        <button type="button" class="step step-mri-btn" id="btnHudMriStep2" data-mri-step="2" title="Paso 2: Planificador Triplanar RM 3.0T (Zona III)">${icon('brain')} 2. Planificador RM 3.0T</button>
      </div>
    `);
    this.rightCard = this._el('div', 'hud-right-group', `
      <div class="wing-nav world-nav" id="hudWorldNav">
        <button type="button" class="hud-btn btn-service-home" id="btnBackToService" title="Volver al Servicio de Imagenología (RIS)">${icon('hospital')} Servicio</button>
        <span class="world-pill tc" id="hudWorldPill">${icon('ct')} MUNDO TC</span>
      </div>
      <div class="hud-pill timer-pill hidden" id="hudTimerPill" title="Tiempo restante de guardia">${icon('timer')} <span id="hudTimerVal">02:00</span></div>
      <div class="hud-pill rank-pill" id="hudRankPill" title="Ver Bitácora Clínica (${TOTAL_STUDIES} casos)" role="button" tabindex="0"><span id="hudRank">Estudiante</span> · <span id="hudXp">0</span> XP</div>
      <div class="hud-pill coin-pill">🪙 <span id="hudCoins">0</span></div>
      <button type="button" class="hud-btn" id="btnToggleCoat" title="Ponerse o quitarse la bata de tecnólogo">${icon('coat')} Bata</button>
      <button type="button" class="hud-btn" id="btnOpenCases" title="Casos clínicos y modo de guardia">${icon('clipboard')} Casos</button>
      <button type="button" class="hud-btn" id="btnOpenPlugins" title="Gestor de Plugins UI (P)" aria-haspopup="true">${icon('plugins')} Plugins</button>
      <button type="button" class="hud-btn" id="btnOpenHelp" title="Controles" aria-label="Controles y ayuda">${icon('help')}</button>
      <button type="button" class="hud-btn" id="btnToggleMute" title="Sonido" aria-label="Silenciar sonido">${icon('volumeOn')}</button>
    `);
    top.append(this.leftCard, this.rightCard);
    this.root.appendChild(top);

    // 2. Prompt contextual abajo
    this.promptEl = this._el('div', 'hud-prompt hidden');
    this.promptEl.setAttribute('role', 'button');
    this.promptEl.setAttribute('tabindex', '0');
    this.promptEl.title = 'Haz clic o presiona E para interactuar';
    this.root.appendChild(this.promptEl);

    // 3. Banner de exposición RX
    this.xrayBanner = this._el('div', 'xray-banner hidden', `${icon('alert')} RAYOS X EN EMISIÓN — ADQUIRIENDO CORTE HELICOIDAL...`);
    this.xrayBanner.setAttribute('aria-live', 'assertive');
    this.xrayBanner.setAttribute('role', 'alert');
    this.root.appendChild(this.xrayBanner);

    // 4. Toast
    this.toastEl = this._el('div', 'hud-toast hidden');
    this.toastEl.setAttribute('aria-live', 'polite');
    this.toastEl.setAttribute('role', 'status');
    this.root.appendChild(this.toastEl);

    // 4b. Pantalla Principal: Servicio de Imagenología (RIS) sobre escena 3D orbital
    this.serviceHubModal = this._el('div', 'modal-backdrop service-hub-backdrop hidden', `
      <div class="modal-card service-hub-card ui-panel">
        <div class="service-hub-header">
          <div>
            <div class="header-tags">
              <span class="panel-kicker">SISTEMA DE INFORMACIÓN RADIOLÓGICA · RIS</span>
              <span class="tag-clinical" id="hubProgressSummary">0/${TOTAL_STUDIES} estudios</span>
            </div>
            <h1 id="serviceHubTitle">${icon('hospital', 'ui-ico ui-ico-lg')} Servicio de Imagenología Hospitalaria</h1>
            <p class="sub">Atiende pacientes por orden de llegada o ingresa directamente a Mundo TC, Mundo RM 3.0T o Sala Rayos X 3D.</p>
          </div>
          <div class="service-hub-tools">
            <div class="hud-pill rank-pill" id="hubRankPill" title="Ver Bitácora Clínica (${TOTAL_STUDIES} casos)" role="button" tabindex="0"><span id="hubRank">Estudiante</span> · <span id="hubXp">0</span> XP</div>
            <div class="hud-pill coin-pill">🪙 <span id="hubCoins">0</span></div>
            <button type="button" class="hud-btn" id="btnHubToggleCoat" title="Ponerse o quitarse la bata de tecnólogo">${icon('coat')} Bata</button>
            <button type="button" class="hud-btn" id="btnHubOpenPlugins" title="Gestor de Plugins UI (P)" aria-label="Gestor de Plugins UI">${icon('plugins')}</button>
            <button type="button" class="hud-btn" id="btnHubOpenHelp" title="Controles" aria-label="Controles y ayuda">${icon('help')}</button>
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
                <button type="button" class="hub-world-card tc" id="btnHubEnterTC">
                  <div class="hub-wc-icon">${icon('ct', 'ui-ico ui-ico-lg')}</div>
                  <div class="hub-wc-body">
                    <strong>Entrar a Mundo TC</strong>
                    <span>Sala de Tomografía + Consola (${CT_CASES.length} casos)</span>
                  </div>
                  <span class="hub-wc-go">Entrar ${icon('arrowRight')}</span>
                </button>
                <button type="button" class="hub-world-card rm" id="btnHubEnterRM">
                  <div class="hub-wc-icon">${icon('mri', 'ui-ico ui-ico-lg')}</div>
                  <div class="hub-wc-body">
                    <strong>Entrar a Mundo RM 3.0T</strong>
                    <span>Paso 1: PosiCoil Zona IV · Paso 2: Planificador Zona III (${MRI_CASES.length + MRI_PLAN_CASES.length} casos)</span>
                  </div>
                  <span class="hub-wc-go">Entrar ${icon('arrowRight')}</span>
                </button>
                <a class="hub-world-card rx" id="btnHubEnterRX" href="./rx/index.html?lang=es&from=hospital">
                  <div class="hub-wc-icon">${icon('target', 'ui-ico ui-ico-lg')}</div>
                  <div class="hub-wc-body">
                    <strong>Entrar a Sala Rayos X 3D</strong>
                    <span>Húmero Derecho AP y Lateral · DRR Beer-Lambert en tiempo real</span>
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
                <strong>${icon('clipboard')} Lista de Trabajo del Servicio (${TOTAL_STUDIES} exámenes)</strong>
                <span class="sub">Haz clic en cualquier paciente para ir directo a su sala y estación</span>
              </div>
              <div class="hub-worklist-tabs" id="hubWorklistTabs" role="tablist">
                <button type="button" class="hub-tab active" data-hub-filter="all">Todos (${TOTAL_STUDIES})</button>
                <button type="button" class="hub-tab" data-hub-filter="tc">${icon('ct')} TC (${CT_CASES.length})</button>
                <button type="button" class="hub-tab" data-hub-filter="posicoil">${icon('mri')} PosiCoil RM (${MRI_CASES.length})</button>
                <button type="button" class="hub-tab" data-hub-filter="planificador">${icon('brain')} Planificador RM (${MRI_PLAN_CASES.length})</button>
                <button type="button" class="hub-tab" data-hub-filter="pending">${icon('timer')} Pendientes (${TOTAL_STUDIES})</button>
              </div>
            </div>
            <div class="hub-worklist-list" id="hubWorklistList"></div>
          </div>
        </div>
      </div>
    `);
    this.serviceHubModal.id = 'serviceHubModal';
    this.serviceHubModal.setAttribute('role', 'dialog');
    this.serviceHubModal.setAttribute('aria-modal', 'true');
    this.serviceHubModal.setAttribute('aria-labelledby', 'serviceHubTitle');
    this.root.appendChild(this.serviceHubModal);

    // 5. Modal Orden Médica / Selector de Casos y Modo Guardia (Mundo TC)
    this.orderModal = this._el('div', 'modal-backdrop hidden', `
      <div class="modal-card ui-panel">
        <div class="modal-header">
          <div>
            <div class="header-tags">
              <span class="tag-clinical" id="ordUrgency">Urgencia</span>
              <span id="ordPatientTags" class="header-tags"></span>
            </div>
            <h2 id="ordTitle">TC de Cráneo Simple</h2>
            <p class="sub" id="ordPatient">Paciente</p>
          </div>
          <button type="button" class="close-btn" data-close="1" aria-label="Cerrar orden médica">${icon('close')}</button>
        </div>
        <div class="order-body">
          <div class="info-box">
            <strong>Indicación clínica:</strong>
            <p id="ordIndication"></p>
            <div class="meta-line"><strong>Región:</strong> <span id="ordRegion"></span></div>
            <div class="meta-line"><strong>Hito anatómico:</strong> <span id="ordLandmark"></span></div>
            <div class="meta-line"><strong>Contraste IV:</strong> <span id="ordContrastInfo"></span></div>
          </div>

          <div class="difficulty-section">
            <div class="section-head-row">
              <div class="cases-list-title">Modalidad / Turno de Guardia:</div>
              <div class="shift-stats-mini" id="ordShiftStats"></div>
            </div>
            <div class="difficulty-grid" id="ordDifficultyGrid"></div>
          </div>

          <div class="section-head-row">
            <div class="cases-list-title" id="ordCasesTitle">Protocolos disponibles (${CT_CASES.length} casos):</div>
          </div>
          <div class="cases-grid" id="ordCasesGrid"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary" id="btnOrdBackToService">${icon('hospital')} Volver al Servicio</button>
          <button type="button" class="btn-secondary" data-close="1">Cerrar (Esc)</button>
          <button type="button" class="btn-primary" id="btnAcceptOrder">Aceptar caso e ir al Escáner TC ${icon('arrowRight')}</button>
        </div>
      </div>
    `);
    this.orderModal.id = 'orderModal';
    this.orderModal.setAttribute('role', 'dialog');
    this.orderModal.setAttribute('aria-modal', 'true');
    this.orderModal.setAttribute('aria-labelledby', 'ordTitle');
    this.root.appendChild(this.orderModal);

    // 6. Panel lateral derecho del Gantry (deja el 3D visible a la izquierda)
    this.gantryPanel = this._el('aside', 'gantry-panel ui-panel hidden', `
      <div class="panel-head">
        <div>
          <div class="panel-kicker">SALA DE TOMOGRAFÍA</div>
          <h3 id="ganCaseTitle">TC de Cráneo Simple</h3>
          <div class="info-mini" id="ganPatientMeta"></div>
        </div>
        <button type="button" class="close-btn" data-close="1" aria-label="Cerrar panel de escáner TC">${icon('close')}</button>
      </div>
      <div class="cam-presets">
        <span>Cámara:</span>
        <button type="button" class="cam-btn active" data-cam="free">Libre</button>
        <button type="button" class="cam-btn" data-cam="lat">Lateral</button>
        <button type="button" class="cam-btn" data-cam="front">Frontal</button>
        <button type="button" class="cam-btn" data-cam="top">Superior</button>
        <button type="button" class="cam-btn" id="btnToggleGantryVis" title="Hacer transparente el escáner">${icon('eye')} Escáner</button>
      </div>
      <div class="hint-strip" id="ganHint"></div>

      <div class="ctrl-group">
        <label>Orientación del Paciente</label>
        <div class="seg-row" id="ganOrientRow">
          ${Object.values(ORIENTATIONS).map((o) => `<button type="button" class="seg-btn" data-orient="${esc(o.code)}">${esc(o.code)}</button>`).join('')}
        </div>
      </div>

      <div class="ctrl-group">
        <label>Posición de Brazos</label>
        <div class="seg-row" id="ganArmsRow">
          <button type="button" class="seg-btn" data-arms="down">Brazos Abajo</button>
          <button type="button" class="seg-btn" data-arms="up">Brazos Arriba</button>
        </div>
      </div>

      <div class="ctrl-group">
        <label>Accesorio de Inmovilización</label>
        <div class="seg-row" id="ganAccRow">
          ${Object.values(ACCESSORIES).map((a) => `<button type="button" class="seg-btn" data-acc="${esc(a.id)}">${esc(a.label)}</button>`).join('')}
        </div>
      </div>

      <div class="ctrl-row-2">
        <button type="button" class="toggle-btn" id="btnToggleLasers">${icon('laser')} Láseres: OFF</button>
        <button type="button" class="toggle-btn" id="btnToggleGuides">${icon('target')} Guías: OFF</button>
      </div>

      <div class="ctrl-group">
        <div class="slider-head"><span>Altura Camilla (Isocentro Y)</span><strong id="valYCm">0 cm</strong></div>
        <div class="slider-row">
          <button type="button" class="nudge-btn" data-nudge="y" data-delta="-1">-1</button>
          <input type="range" id="rngTableY" min="-15" max="15" step="1" value="0">
          <button type="button" class="nudge-btn" data-nudge="y" data-delta="1">+1</button>
        </div>
      </div>

      <div class="ctrl-group">
        <div class="slider-head"><span>Desplazamiento Mesa (Z)</span><strong id="valZCm">0 cm</strong></div>
        <div class="slider-row">
          <button type="button" class="nudge-btn" data-nudge="z" data-delta="-2">-2</button>
          <input type="range" id="rngTableZ" min="-80" max="60" step="1" value="0">
          <button type="button" class="nudge-btn" data-nudge="z" data-delta="2">+2</button>
        </div>
      </div>

      <div class="ctrl-group">
        <div class="slider-head"><span>Inclinación Gantry (Tilt)</span><strong id="valTilt">0°</strong></div>
        <div class="slider-row">
          <button type="button" class="nudge-btn" data-nudge="tilt" data-delta="-1">-1°</button>
          <input type="range" id="rngTilt" min="-25" max="25" step="1" value="0">
          <button type="button" class="nudge-btn" data-nudge="tilt" data-delta="1">+1°</button>
        </div>
      </div>

      <div class="ctrl-row-2">
        <button type="button" class="btn-secondary" id="btnZeroTable">${icon('target')} Fijar Cero (Zero)</button>
        <button type="button" class="btn-primary" id="btnConfirmGantry">${icon('check')} Listo, ir a Consola</button>
      </div>
    `);
    this.gantryPanel.id = 'gantryPanel';
    this.root.appendChild(this.gantryPanel);

    // 7. Modal Consola de Planificación y Adquisición TC (estilo consola Toshiba Aquilion)
    this.consoleModal = this._el('div', 'modal-backdrop hidden', `
      <div class="modal-card modal-console ui-panel">
        <div class="modal-header">
          <div>
            <div class="header-tags">
              <span class="tag-clinical tag-green">SALA DE MANDO · PLANIFICADOR TC</span>
              <span class="dataset-provenance-pill" id="conDatasetBadge">${icon('database')} Base real · Open CT</span>
            </div>
            <h2 id="conTitle">Consola de Planificación TC</h2>
            <p class="sub" id="conSummary"></p>
          </div>
          <button type="button" class="close-btn" data-close="1" aria-label="Cerrar consola TC">${icon('close')}</button>
        </div>
        <div id="conWarn" class="warn-strip hidden">${icon('alert')} Aún no has pasado por la camilla del escáner. Puedes volver y posicionar al paciente antes de irradiar.</div>

        <div class="console-toolbar">
          <button type="button" class="btn-primary" id="btnAcquireScout">1. ${icon('layers')} Adquirir Topograma (Scout)</button>
          <button type="button" class="toggle-btn" id="btnToggleScoutLandmarks">${icon('eye')} Hitos Anatómicos</button>
          <button type="button" class="btn-secondary" id="btnLoadScoutLat" title="Opcional: carga tu propia imagen radiológica lateral anonimizada" aria-label="Cargar imagen Scout Lateral">${icon('upload')} Cargar Scout LAT</button>
          <button type="button" class="btn-secondary" id="btnLoadScoutAp" title="Opcional: carga tu propia imagen radiológica AP anonimizada" aria-label="Cargar imagen Scout AP">${icon('upload')} Cargar Scout AP</button>
          <button type="button" class="btn-secondary" id="btnResetPlanBox">${icon('reset')} Reiniciar caja</button>
          <input type="file" id="inpScoutFileLat" accept="image/*" class="hidden">
          <input type="file" id="inpScoutFileAp" accept="image/*" class="hidden">
        </div>

        <div class="console-grid console-grid-planner">
          <div class="console-left">
            <div class="scout-box">
              <canvas id="scoutCanvasLAT" width="320" height="274"></canvas>
              <canvas id="scoutCanvasAP" width="320" height="274"></canvas>
            </div>
            <div class="scout-drag-legend">
              <span><strong>Bordes sup/inf:</strong> Inicio–Fin (Z)</span>
              <span>·</span>
              <span><strong>Laterales:</strong> DFOV simétrico</span>
              <span>·</span>
              <span><strong>Centro:</strong> Mover Z + Y(LAT) / X(AP)</span>
              <span>·</span>
              <span><strong>Manilla (LAT):</strong> Tilt</span>
            </div>

            <div class="series-table-card">
              <div class="console-card-title">
                <span>${icon('clipboard')} Planificación de Serie (Scanogram)</span>
                <span id="conSeriesSummary" class="series-meta">Rango — mm · — cortes</span>
              </div>
              <div class="series-grid">
                <div class="ctrl-group">
                  <label>Modo</label>
                  <div class="seg-row" id="conModeRow">
                    <button type="button" class="seg-btn" data-scanmode="Helical">Helicoidal</button>
                    <button type="button" class="seg-btn" data-scanmode="Axial">Axial</button>
                  </div>
                </div>
                <div class="ctrl-group">
                  <label>Grosor de corte</label>
                  <div class="seg-row" id="conSliceRow">
                    ${SLICE_OPTIONS.map((mm) => `<button type="button" class="seg-btn" data-slice="${mm}">${mm.toFixed(1)}</button>`).join('')}
                  </div>
                </div>
                <div class="ctrl-group">
                  <label>SFOV (Adquisición / Bowtie)</label>
                  <div class="seg-row" id="conSfovRow">
                    ${SFOV_OPTIONS.map((o) => `<button type="button" class="seg-btn" data-sfov="${o.mm}">${esc(o.label)}</button>`).join('')}
                  </div>
                </div>
                <div class="ctrl-group">
                  <div class="slider-head"><span>DFOV (Reconstrucción)</span><strong id="valFovMm">240 mm</strong></div>
                  <input type="range" id="rngFovMm" min="120" max="500" step="5" value="240">
                </div>
                <div class="ctrl-group">
                  <div class="slider-head"><span>Tilt (Plan)</span><strong id="valPlanTilt">0°</strong></div>
                  <input type="range" id="rngPlanTilt" min="-25" max="25" step="1" value="0">
                </div>
                <div class="ctrl-group">
                  <div class="slider-head"><span>Inicio (Start)</span><strong id="valRangeStart">-72 cm</strong></div>
                  <input type="range" id="rngRangeStart" min="-82" max="60" step="1" value="-72">
                </div>
                <div class="ctrl-group">
                  <div class="slider-head"><span>Fin (End)</span><strong id="valRangeEnd">-48 cm</strong></div>
                  <input type="range" id="rngRangeEnd" min="-82" max="60" step="1" value="-48">
                </div>
                <div class="ctrl-group">
                  <label>Centro DFOV (Independiente)</label>
                  <div class="center-axes-grid">
                    <div class="center-axis-row" data-axis-row="centerX">
                      <span class="center-axis-label">X (AP · R/L)</span>
                      <button type="button" class="nudge-btn" data-nudge="centerX" data-delta="-5" aria-label="Desplazar DFOV X en AP -5 mm">-5</button>
                      <strong class="center-axis-val" id="valCenterXMm">0 mm</strong>
                      <button type="button" class="nudge-btn" data-nudge="centerX" data-delta="5" aria-label="Desplazar DFOV X en AP +5 mm">+5</button>
                    </div>
                    <div class="center-axis-row" data-axis-row="centerY">
                      <span class="center-axis-label">Y (LAT · A/P)</span>
                      <button type="button" class="nudge-btn" data-nudge="centerY" data-delta="-5" aria-label="Desplazar DFOV Y en LAT -5 mm">-5</button>
                      <strong class="center-axis-val" id="valCenterYMm">0 mm</strong>
                      <button type="button" class="nudge-btn" data-nudge="centerY" data-delta="5" aria-label="Desplazar DFOV Y en LAT +5 mm">+5</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="console-controls">
            <div class="console-card">
              <div class="console-card-title">${icon('sliders')} Parámetros Técnicos TC</div>
              <div class="ctrl-group">
                <label>Kilovoltaje del tubo (kV)</label>
                <div class="seg-row" id="conKvRow">
                  ${KV_OPTIONS.map((kv) => `<button type="button" class="seg-btn" data-kv="${kv}">${kv} kV</button>`).join('')}
                </div>
              </div>
              <div class="ctrl-group">
                <div class="slider-head"><span>Corriente-tiempo (mAs)</span><strong id="valMas">180 mAs</strong></div>
                <div class="slider-row">
                  <button type="button" class="nudge-btn" data-nudge="mAs" data-delta="-10">-10</button>
                  <input type="range" id="rngMas" min="40" max="360" step="5" value="180">
                  <button type="button" class="nudge-btn" data-nudge="mAs" data-delta="10">+10</button>
                </div>
              </div>
              <div class="ctrl-group">
                <div class="slider-head"><span>Factor de paso (Pitch)</span><strong id="valPitch">1.00</strong></div>
                <div class="slider-row">
                  <button type="button" class="nudge-btn" data-nudge="pitch" data-delta="-0.1">-0.1</button>
                  <input type="range" id="rngPitch" min="0.5" max="1.5" step="0.05" value="1.0">
                  <button type="button" class="nudge-btn" data-nudge="pitch" data-delta="0.1">+0.1</button>
                </div>
              </div>
            </div>

            <div class="console-card">
              <div class="console-card-title">
                <span>${icon('syringe')} Contraste IV (Inyector Dual)</span>
                <span class="iv-line-pill no-iv" id="conIvLineBadge">Sin vía IV</span>
              </div>
              <button type="button" class="toggle-btn" id="btnToggleContrast">${icon('syringe')} Contraste IV: OFF</button>
              <div class="ctrl-group">
                <label>Fase de adquisición</label>
                <div class="seg-row" id="conPhaseRow">
                  <button type="button" class="seg-btn" data-phase="none">Sin contraste</button>
                  <button type="button" class="seg-btn" data-phase="arterial">Arterial</button>
                  <button type="button" class="seg-btn" data-phase="portal">Portal</button>
                </div>
              </div>
              <div class="ctrl-group" id="conFlowGroup">
                <div class="slider-head"><span>Caudal de inyección (mL/s)</span><strong id="valContrastFlow">3.5 mL/s</strong></div>
                <input type="range" id="rngContrastFlow" min="1.5" max="5.5" step="0.5" value="3.5">
              </div>
            </div>

            <div class="dose-bar dose-bar-compact" id="conDoseBar">
              <div class="dose-metric"><span>CTDIvol</span><strong id="doseCtdi">— mGy</strong></div>
              <div class="dose-metric"><span>DLP</span><strong id="doseDlp">— mGy·cm</strong></div>
              <div class="dose-metric"><span>Dosis Ef.</span><strong id="doseMsv">— mSv</strong></div>
              <span class="alara-pill alara-ok" id="doseAlaraPill">ALARA OK</span>
            </div>

            <div class="scan-ready-banner" id="conReadyBanner">1. Adquiere el Topograma y ajusta la caja amarilla de cortes</div>
            <div class="confirm-bar">
              <button type="button" class="btn-secondary" id="btnConfirmPlan">2. ${icon('check')} CONFIRMAR PLAN</button>
              <button type="button" class="btn-danger" id="btnFireRX">3. ${icon('ct')} SCAN / RX</button>
            </div>
          </div>
        </div>
      </div>
    `);
    this.consoleModal.id = 'consoleModal';
    this.consoleModal.setAttribute('role', 'dialog');
    this.consoleModal.setAttribute('aria-modal', 'true');
    this.consoleModal.setAttribute('aria-labelledby', 'conTitle');
    this.root.appendChild(this.consoleModal);

    // 8. Modal de Resultados Clínicos
    this.resultsModal = this._el('div', 'modal-backdrop hidden', `
      <div class="modal-card modal-wide ui-panel">
        <div class="modal-header">
          <div>
            <div class="stars-row" id="resStars">⭐⭐⭐</div>
            <h2 id="resTitle">Evaluación del Estudio TC</h2>
            <p class="sub" id="resScoreLine"></p>
          </div>
        </div>
        <div class="results-streak-strip hidden" id="resStreakStrip"></div>
        <div class="dose-bar results-dose-strip" id="resDoseStrip">
          <div class="dose-metric"><span>CTDIvol</span><strong id="resCtdi">— mGy</strong></div>
          <div class="dose-metric"><span>DLP</span><strong id="resDlp">— mGy·cm</strong></div>
          <div class="dose-metric"><span>Dosis Efectiva</span><strong id="resMsv">— mSv</strong></div>
          <span class="alara-pill alara-ok" id="resAlaraPill">ALARA</span>
        </div>
        <div class="results-grid">
          <div class="slices-compare">
            <div class="slice-card">
              <canvas id="resAcquiredCanvas" width="180" height="180"></canvas>
              <span>Corte Adquirido</span>
            </div>
            <div class="slice-card">
              <canvas id="resIdealCanvas" width="180" height="180"></canvas>
              <span>Referencia Ideal</span>
            </div>
          </div>
          <div class="feedback-list" id="resFeedbackList"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary" id="btnResService">${icon('hospital')} Servicio</button>
          <button type="button" class="btn-secondary" id="btnResWalk">Volver a caminar</button>
          <button type="button" class="btn-secondary" id="btnResRetry">${icon('reset')} Repetir caso</button>
          <button type="button" class="btn-primary" id="btnResNext">${icon('play')} Siguiente del Turno ${icon('arrowRight')}</button>
        </div>
      </div>
    `);
    this.resultsModal.id = 'resultsModal';
    this.resultsModal.setAttribute('role', 'dialog');
    this.resultsModal.setAttribute('aria-modal', 'true');
    this.resultsModal.setAttribute('aria-labelledby', 'resTitle');
    this.root.appendChild(this.resultsModal);

    // 9. Modal de Controles / Ayuda
    this.helpModal = this._el('div', 'modal-backdrop hidden', `
      <div class="modal-card ui-panel">
        <div class="modal-header">
          <h2 id="helpTitle">Controles y Flujo del Simulador</h2>
          <button type="button" class="close-btn" id="btnCloseHelp" aria-label="Cerrar ayuda">${icon('close')}</button>
        </div>
        <div class="order-body">
          <div class="info-box">
            <strong>Flujo en Servicio de Imagenología + Mundos TC y RM 3.0T:</strong>
            <p>1) Desde la pantalla principal <b>Servicio de Imagenología (RIS)</b>, atiende al siguiente paciente del turno o entra libremente a <b>Mundo TC</b> o <b>Mundo RM 3.0T</b>.<br>
               2) En <b>Mundo TC</b>: revisa la <b>Orden</b> en Recepción, posiciona al paciente en el <b>Escáner TC</b>, ajusta <b>kV, mAs, Pitch, Contraste IV</b> cuidando el principio <b>ALARA</b> en la <b>Consola</b>, adquiere Topograma y dispara RX.<br>
               3) En <b>Mundo RM 3.0T</b>: completa el flujo guiado — <b>Paso 1: PosiCoil 3D</b> en Zona IV (bobinas RF y seguridad) → <b>Paso 2: Planificador Triplanar RM 3.0T</b> en Zona III.<br>
               4) Usa los casilleros o el botón <b>Bata</b> para equipar tu bata, y <b>Servicio</b> arriba a la derecha para volver al listado RIS y cambiar de modalidad.<br>
               5) Tu progreso por los <b>${TOTAL_STUDIES} estudios</b> (${CT_CASES.length} TC · ${MRI_CASES.length} PosiCoil · ${MRI_PLAN_CASES.length} Planificador) queda registrado en la <b>Bitácora Clínica</b>.</p>
          </div>
          <div class="info-box">
            <strong>Controles PC:</strong>
            <p><code>WASD</code> / Flechas: caminar · <code>Shift</code>: correr · <code>Espacio</code>: saltar · <code>E</code>: usar estación · Arrastrar ratón: girar cámara · Rueda: zoom · <code>Esc</code>: cerrar panel.<br>
               <code>M</code>: minimapa · <code>C</code>: cámara · <code>T</code>: iluminación · <code>H</code>: HUD compacto · <code>P</code>: plugins UI.</p>
          </div>
          <div class="info-box">
            <strong>Celular / Tablet:</strong>
            <p>Mitad izquierda: joystick virtual · Mitad derecha: cámara · Botones <b>Saltar</b>, <b>Correr</b> y <b>Usar</b>.</p>
          </div>
          <div class="info-box">
            <strong>Bases de datos médicas reales (acceso abierto):</strong>
            <ul class="dataset-attrib-list">
              ${DATASET_ATTRIBUTIONS.map((d) => `<li><b>${esc(d.modality)} · ${esc(d.name)}:</b> ${esc(d.usage)} <i>(${esc(d.license)})</i></li>`).join('')}
            </ul>
            <p style="margin-top:6px;">Detalle completo y licencias en <code>assets/ATTRIBUTION.md</code>.</p>
          </div>
        </div>
      </div>
    `);
    this.helpModal.id = 'helpModal';
    this.helpModal.setAttribute('role', 'dialog');
    this.helpModal.setAttribute('aria-modal', 'true');
    this.helpModal.setAttribute('aria-labelledby', 'helpTitle');
    this.root.appendChild(this.helpModal);

    // 10. Panel lateral derecho nativo de Posicionamiento RM 3.0T (adaptado de TC #gantryPanel + PosiCoil 3D)
    this.mriGantryPanel = this._el('aside', 'gantry-panel mri-gantry-panel ui-panel hidden', `
      <div class="panel-head">
        <div>
          <div class="panel-kicker">ZONA IV · POSICIONAMIENTO RM 3.0T</div>
          <h3 id="mriGanCaseTitle">RM de Encéfalo Código ACV</h3>
          <div class="info-mini" id="mriGanPatientMeta">Paciente</div>
        </div>
        <button type="button" class="close-btn" data-close="1" aria-label="Cerrar panel de posicionamiento RM">${icon('close')}</button>
      </div>
      <div class="mri-case-bar">
        <div class="mri-case-nav">
          <button type="button" class="mri-nav-btn" id="btnMriPrevCase" title="Caso anterior" aria-label="Caso anterior">${icon('chevronLeft')}</button>
          <span id="mriGanCaseCounter">Caso 1/${MRI_CASES.length}</span>
          <button type="button" class="mri-nav-btn" id="btnMriNextCase" title="Siguiente caso" aria-label="Siguiente caso">${icon('chevronRight')}</button>
        </div>
        <span class="info-mini" id="mriGanSeqBadge">1.5T · FLAIR</span>
      </div>
      <div class="cam-presets">
        <span>Cámara:</span>
        <button type="button" class="cam-btn active" data-mri-cam="free">Libre</button>
        <button type="button" class="cam-btn" data-mri-cam="lat">Lateral</button>
        <button type="button" class="cam-btn" data-mri-cam="front">Frontal</button>
        <button type="button" class="cam-btn" data-mri-cam="top">Superior</button>
        <button type="button" class="cam-btn" id="btnToggleMagnetVis" title="Hacer transparente el imán 3.0T">${icon('eye')} Imán</button>
      </div>
      <div class="hint-strip" id="mriGanHint"></div>
      <div class="mri-laser-strip">
        <span>${icon('target')} Láser: <strong id="mriLaserReadout">Encéfalo</strong></span>
        <span class="mri-safety-pill warn" id="mriSafetyBadge">${icon('alert')} Sin aislar</span>
      </div>

      <div class="ctrl-group">
        <label>1. Antena RF Dedicada y Configuración</label>
        <div class="mri-coil-grid" id="mriGanCoilGrid">
          ${MRI_COIL_CATALOG.map((c) => `<button type="button" class="mri-gcoil-btn" data-mri-gcoil="${esc(c.id)}">${esc(c.shortLabel)}</button>`).join('')}
        </div>
        <div class="seg-row" id="mriCoilConfigRow"></div>
      </div>

      <div class="ctrl-group">
        <label>2. Entrada (HF/FF), Decúbito y Brazos</label>
        <div class="seg-row" id="mriGanEntryRow">
          <button type="button" class="seg-btn" data-mri-entry="HF">Cabeza Primero (HF)</button>
          <button type="button" class="seg-btn" data-mri-entry="FF">Pies Primero (FF)</button>
        </div>
        <div class="seg-row" id="mriGanPostureRow">
          <button type="button" class="seg-btn" data-mri-posture="SUPINE">Supino</button>
          <button type="button" class="seg-btn" data-mri-posture="PRONE">Prono</button>
          <button type="button" class="seg-btn" data-mri-arms="down">Brazos Abajo</button>
          <button type="button" class="seg-btn" data-mri-arms="up">Superman</button>
        </div>
      </div>

      <div class="ctrl-row-2">
        <button type="button" class="toggle-btn" id="btnMriRfPads">${icon('shield')} Almohadillas RF: OFF</button>
        <button type="button" class="toggle-btn" id="btnMriEarProt">${icon('headphones')} Auditiva: OFF</button>
      </div>
      <div class="ctrl-row-2">
        <button type="button" class="toggle-btn active" id="btnMriLasers">${icon('laser')} Láseres: ON</button>
        <button type="button" class="toggle-btn" id="btnMriGuides">${icon('target')} Guías: OFF</button>
      </div>

      <div class="ctrl-group">
        <div class="slider-head"><span>3. Centrado Láser Longitudinal (Z)</span><strong id="valMriZ">0 cm</strong></div>
        <div class="slider-row">
          <button type="button" class="nudge-btn" data-mri-nudge="z" data-delta="-2">-2</button>
          <input type="range" id="rngMriZ" min="-140" max="30" step="1" value="0">
          <button type="button" class="nudge-btn" data-mri-nudge="z" data-delta="2">+2</button>
        </div>
      </div>

      <div class="ctrl-group">
        <div class="slider-head"><span>Centrado Lateral Isocentro B0 (X)</span><strong id="valMriX">0 mm</strong></div>
        <div class="slider-row">
          <button type="button" class="nudge-btn" data-mri-nudge="x" data-delta="-5">-5</button>
          <input type="range" id="rngMriX" min="-40" max="40" step="1" value="0">
          <button type="button" class="nudge-btn" data-mri-nudge="x" data-delta="5">+5</button>
        </div>
      </div>

      <button type="button" class="btn-secondary" id="btnMriZeroIso">${icon('mri')} Transferir a Isocentro B0</button>
      <button type="button" class="btn-primary btn-mri-action" id="btnMriEvaluate">${icon('check')} Evaluar Posicionamiento RM ${icon('arrowRight')}</button>
    `);
    this.mriGantryPanel.id = 'mriGantryPanel';
    this.root.appendChild(this.mriGantryPanel);

    // 11. Modal de Resultados de Posicionamiento RM 3.0T
    this.mriResultsModal = this._el('div', 'modal-backdrop hidden', `
      <div class="modal-card results-card mri-results-card ui-panel">
        <div class="modal-header">
          <div>
            <div class="stars-row" id="mriResStars">⭐⭐⭐</div>
            <h2 id="mriResTitle">Posicionamiento RM Evaluado</h2>
            <p class="sub" id="mriResScoreLine">Puntuación: 0/1000</p>
          </div>
          <button type="button" class="close-btn" data-close="1" aria-label="Cerrar resultados de posicionamiento RM">${icon('close')}</button>
        </div>
        <div class="mri-pos-ref-strip" id="mriResRefStrip">
          <canvas id="mriResRefCanvas" width="120" height="120"></canvas>
          <div class="mri-pos-ref-meta">
            <strong id="mriResRefTitle">Vista previa diagnóstica RM 3.0T</strong>
            <span id="mriResRefSource">${icon('database')} Base médica abierta</span>
            <small id="mriResRefLinked">Protocolo vinculado: Planificador RM</small>
          </div>
        </div>
        <div class="feedback-list" id="mriResFeedbackList"></div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary" id="btnMriResService">${icon('hospital')} Servicio</button>
          <button type="button" class="btn-secondary" id="btnMriResRetry">${icon('reset')} Reintentar</button>
          <button type="button" class="btn-primary btn-mri-action" id="btnMriResContinuePlan">${icon('brain')} Paso 2: Planificador RM ${icon('arrowRight')}</button>
          <button type="button" class="btn-secondary" id="btnMriResNext">Otro PosiCoil ${icon('arrowRight')}</button>
        </div>
      </div>
    `);
    this.mriResultsModal.id = 'mriResultsModal';
    this.mriResultsModal.setAttribute('role', 'dialog');
    this.mriResultsModal.setAttribute('aria-modal', 'true');
    this.mriResultsModal.setAttribute('aria-labelledby', 'mriResTitle');
    this.root.appendChild(this.mriResultsModal);

    // 12. Modal Nativo de Planificación Triplanar RM 3.0T (Zona III)
    this.mriConsoleModal = this._el('div', 'modal-backdrop hidden', `
      <div class="modal-card modal-mri-planner ui-panel">
        <div class="modal-header">
          <div>
            <div class="header-tags">
              <span class="panel-kicker">ZONA III · PLANIFICADOR TRIPLANAR RM 3.0T</span>
              <span class="tag-anatomy" id="mriPlanAnatomyBadge">ENCÉFALO</span>
              <span class="tag-clinical" id="mriPlanPlaneBadge">PLANO AXIAL</span>
              <span class="dataset-provenance-pill" id="mriDatasetBadge">${icon('database')} Base real · MNI152</span>
            </div>
            <h2 id="mriPlanCaseTitle">Cerebro Axial Estándar (Línea AC-PC)</h2>
            <p class="sub" id="mriPlanCasePatient">Paciente</p>
          </div>
          <div class="mri-case-nav">
            <button type="button" class="mri-nav-btn" id="btnMriPlanPrev" title="Caso anterior" aria-label="Caso anterior">${icon('chevronLeft')}</button>
            <span id="mriPlanCaseCounter">Caso 1/${MRI_PLAN_CASES.length}</span>
            <button type="button" class="mri-nav-btn" id="btnMriPlanNext" title="Siguiente caso" aria-label="Siguiente caso">${icon('chevronRight')}</button>
            <button type="button" class="hud-btn wing-btn wing-rm" id="btnMriPlanToGantry" data-open-mri="posicoil">${icon('mri')} PosiCoil 3D</button>
            <button type="button" class="close-btn" data-close="1" aria-label="Cerrar planificador triplanar RM">${icon('close')}</button>
          </div>
        </div>

        <div class="mri-plan-top-meta">
          <div class="hint-strip" id="mriPlanHintStrip">Meta geométrica</div>
          <div class="mri-geo-tiles">
            <div class="mri-geo-tile"><span>FOV FREC</span><strong id="mriGeoFovX">220 mm</strong></div>
            <div class="mri-geo-tile"><span>FOV FASE</span><strong id="mriGeoFovY">200 mm</strong></div>
            <div class="mri-geo-tile"><span>N° CORTES</span><strong id="mriGeoSlices">20 (110mm)</strong></div>
            <div class="mri-geo-tile"><span>GROSOR</span><strong id="mriGeoThick">4.0 mm</strong></div>
            <div class="mri-geo-tile"><span>ESPACIO (GAP)</span><strong id="mriGeoGap">0.8 mm</strong></div>
          </div>
        </div>

        <div class="mri-plan-toolbar">
          <div class="mri-plan-tool-btns">
            <button type="button" class="hud-btn" id="btnMriPlanLandmarks">${icon('eye')} Mostrar Referencias Guía</button>
            <button type="button" class="hud-btn" id="btnMriPlanReset">${icon('reset')} Reiniciar Bloque</button>
            <button type="button" class="hud-btn hidden" id="btnMriClearAllImgs" title="Quitar todas las imágenes localizadoras cargadas">${icon('trash')} Limpiar Imágenes</button>
            <input type="file" id="inpMriUploadPlane" accept="image/*" class="hidden">
          </div>
          <div class="mri-wl-bar" aria-label="Control Window y Level">
            <label class="mri-wl-field" for="rngMriWlWidth"><span>W</span><input type="range" id="rngMriWlWidth" min="20" max="100" step="1" value="${DEFAULT_WINDOW_WIDTH}"><strong id="valMriWlWidth">${DEFAULT_WINDOW_WIDTH}</strong></label>
            <label class="mri-wl-field" for="rngMriWlLevel"><span>L</span><input type="range" id="rngMriWlLevel" min="15" max="85" step="1" value="${DEFAULT_WINDOW_LEVEL}"><strong id="valMriWlLevel">${DEFAULT_WINDOW_LEVEL}</strong></label>
            <button type="button" class="hud-btn mri-wl-auto" id="btnMriResetWL" title="Restaurar Window/Level estándar">Auto W/L</button>
          </div>
          <span class="info-mini">Bordes: FOV/Cobertura · Centro: Mover · Manilla: Angular · Rueda: Cortes</span>
        </div>

        <div class="triplanar-grid">
          <div class="triplanar-box" data-tri-box="SAG">
            <canvas id="mriCanvasSag" width="248" height="248"></canvas>
            <div class="triplanar-subbar">
              <button type="button" class="tri-step-btn" data-mri-slice-step="SAG" data-delta="-1" title="Corte anterior" aria-label="Corte sagital anterior">${icon('chevronLeft')}</button>
              <input type="range" class="tri-slice-rng" data-mri-slice-rng="SAG" min="1" max="${LOCALIZER_SLICE_COUNT}" step="1" value="${LOCALIZER_SLICE_CENTER}" aria-label="Corte localizador Sagital">
              <span class="tri-slice-val" data-mri-slice-val="SAG">${LOCALIZER_SLICE_CENTER}/${LOCALIZER_SLICE_COUNT}</span>
              <button type="button" class="tri-step-btn" data-mri-slice-step="SAG" data-delta="1" title="Corte siguiente" aria-label="Corte sagital siguiente">${icon('chevronRight')}</button>
              <button type="button" class="tri-img-btn" data-mri-upload="SAG" title="Cargar imagen Sagital" aria-label="Cargar imagen Sagital">${icon('upload')}</button>
              <button type="button" class="tri-img-clear hidden" data-mri-clear="SAG" title="Quitar imagen Sagital" aria-label="Quitar imagen Sagital">${icon('close')}</button>
            </div>
          </div>
          <div class="triplanar-box" data-tri-box="COR">
            <canvas id="mriCanvasCor" width="248" height="248"></canvas>
            <div class="triplanar-subbar">
              <button type="button" class="tri-step-btn" data-mri-slice-step="COR" data-delta="-1" title="Corte anterior" aria-label="Corte coronal anterior">${icon('chevronLeft')}</button>
              <input type="range" class="tri-slice-rng" data-mri-slice-rng="COR" min="1" max="${LOCALIZER_SLICE_COUNT}" step="1" value="${LOCALIZER_SLICE_CENTER}" aria-label="Corte localizador Coronal">
              <span class="tri-slice-val" data-mri-slice-val="COR">${LOCALIZER_SLICE_CENTER}/${LOCALIZER_SLICE_COUNT}</span>
              <button type="button" class="tri-step-btn" data-mri-slice-step="COR" data-delta="1" title="Corte siguiente" aria-label="Corte coronal siguiente">${icon('chevronRight')}</button>
              <button type="button" class="tri-img-btn" data-mri-upload="COR" title="Cargar imagen Coronal" aria-label="Cargar imagen Coronal">${icon('upload')}</button>
              <button type="button" class="tri-img-clear hidden" data-mri-clear="COR" title="Quitar imagen Coronal" aria-label="Quitar imagen Coronal">${icon('close')}</button>
            </div>
          </div>
          <div class="triplanar-box" data-tri-box="AX">
            <canvas id="mriCanvasAx" width="248" height="248"></canvas>
            <div class="triplanar-subbar">
              <button type="button" class="tri-step-btn" data-mri-slice-step="AX" data-delta="-1" title="Corte inferior" aria-label="Corte axial inferior">${icon('chevronLeft')}</button>
              <input type="range" class="tri-slice-rng" data-mri-slice-rng="AX" min="1" max="${LOCALIZER_SLICE_COUNT}" step="1" value="${LOCALIZER_SLICE_CENTER}" aria-label="Corte localizador Axial">
              <span class="tri-slice-val" data-mri-slice-val="AX">${LOCALIZER_SLICE_CENTER}/${LOCALIZER_SLICE_COUNT}</span>
              <button type="button" class="tri-step-btn" data-mri-slice-step="AX" data-delta="1" title="Corte superior" aria-label="Corte axial superior">${icon('chevronRight')}</button>
              <button type="button" class="tri-img-btn" data-mri-upload="AX" title="Cargar imagen Axial" aria-label="Cargar imagen Axial">${icon('upload')}</button>
              <button type="button" class="tri-img-clear hidden" data-mri-clear="AX" title="Quitar imagen Axial" aria-label="Quitar imagen Axial">${icon('close')}</button>
            </div>
          </div>
        </div>

        <div class="mri-plan-controls">
          <div class="mri-plan-card">
            <div class="ctrl-group">
              <label>Plano de Adquisición</label>
              <div class="seg-row">
                <button type="button" class="seg-btn" data-mri-plane="AXIAL">AXIAL</button>
                <button type="button" class="seg-btn" data-mri-plane="CORONAL">CORONAL</button>
                <button type="button" class="seg-btn" data-mri-plane="SAGITTAL">SAGITAL</button>
              </div>
            </div>
            <div class="ctrl-group">
              <label>Codificación de Fase &amp; Secuencia</label>
              <div class="seg-row">
                <button type="button" class="seg-btn" data-mri-phase="RL">Fase R↔L</button>
                <button type="button" class="seg-btn" data-mri-phase="AP">Fase A↔P</button>
              </div>
              <div class="seg-row">
                <button type="button" class="seg-btn" data-mri-seq="FLAIR">FLAIR</button>
                <button type="button" class="seg-btn" data-mri-seq="T2 TSE">T2 TSE</button>
                <button type="button" class="seg-btn" data-mri-seq="T1 SE">T1 SE</button>
                <button type="button" class="seg-btn" data-mri-seq="STIR">STIR</button>
              </div>
            </div>
            <button type="button" class="btn-primary btn-mri-action full-w" id="btnMriPlanAcquire">${icon('spark')} ADQUIRIR SECUENCIA RM 3.0T</button>
          </div>

          <div class="mri-plan-card">
            <div class="mri-plan-sliders">
              <div class="ctrl-group">
                <div class="slider-head"><span>Ang. Sagital</span><strong id="valMriSagAng">0°</strong></div>
                <input type="range" id="rngMriSagAng" min="-45" max="45" step="1" value="0">
              </div>
              <div class="ctrl-group">
                <div class="slider-head"><span>Ang. Coronal</span><strong id="valMriCorAng">0°</strong></div>
                <input type="range" id="rngMriCorAng" min="-45" max="45" step="1" value="0">
              </div>
              <div class="ctrl-group">
                <div class="slider-head"><span>Ang. Axial</span><strong id="valMriAxAng">0°</strong></div>
                <input type="range" id="rngMriAxAng" min="-45" max="45" step="1" value="0">
              </div>
              <div class="ctrl-group">
                <div class="slider-head"><span>N° de Cortes</span><strong id="valMriSlices">20</strong></div>
                <input type="range" id="rngMriSlices" min="8" max="40" step="1" value="20">
              </div>
              <div class="ctrl-group">
                <div class="slider-head"><span>FOV Frec (Lectura)</span><strong id="valMriFovX">220 mm</strong></div>
                <input type="range" id="rngMriFovX" min="120" max="260" step="5" value="220">
              </div>
              <div class="ctrl-group">
                <div class="slider-head"><span>FOV Fase (Aliasing)</span><strong id="valMriFovY">200 mm</strong></div>
                <input type="range" id="rngMriFovY" min="110" max="260" step="5" value="200">
              </div>
              <div class="ctrl-group">
                <div class="slider-head"><span>Grosor de Corte</span><strong id="valMriThick">4.0 mm</strong></div>
                <input type="range" id="rngMriThick" min="1.0" max="8.0" step="0.2" value="4.0">
              </div>
              <div class="ctrl-group">
                <div class="slider-head"><span>Espacio (Gap)</span><strong id="valMriGap">0.8 mm</strong></div>
                <input type="range" id="rngMriGap" min="0.0" max="3.0" step="0.1" value="0.8">
              </div>
            </div>
          </div>
        </div>
      </div>
    `);
    this.mriConsoleModal.id = 'mriConsoleModal';
    this.mriConsoleModal.setAttribute('role', 'dialog');
    this.mriConsoleModal.setAttribute('aria-modal', 'true');
    this.mriConsoleModal.setAttribute('aria-labelledby', 'mriPlanCaseTitle');
    this.root.appendChild(this.mriConsoleModal);

    // 13. Modal de Resultados de Adquisición RM 3.0T (Adquirido vs Ideal)
    this.mriPlanResultsModal = this._el('div', 'modal-backdrop hidden', `
      <div class="modal-card modal-wide mri-results-card ui-panel">
        <div class="modal-header">
          <div>
            <div class="stars-row" id="mriPlanResStars">⭐⭐⭐</div>
            <h2 id="mriPlanResTitle">Secuencia RM 3.0T Reconstruida</h2>
            <p class="sub" id="mriPlanResScoreLine">Puntuación: 0/1000</p>
          </div>
          <button type="button" class="close-btn" data-close="1" aria-label="Cerrar resultados de planificación RM">${icon('close')}</button>
        </div>
        <div class="results-grid">
          <div>
            <div class="compare-slices">
              <div class="slice-box"><canvas id="mriPlanResAcqCanvas" width="210" height="210"></canvas><span>Corte RM Adquirido</span></div>
              <div class="slice-box"><canvas id="mriPlanResIdealCanvas" width="210" height="210"></canvas><span>Protocolo Ideal</span></div>
            </div>
          </div>
          <div class="feedback-list" id="mriPlanResFeedbackList"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary" id="btnMriPlanResService">${icon('hospital')} Servicio</button>
          <button type="button" class="btn-secondary" id="btnMriPlanResRetry">${icon('reset')} Reintentar</button>
          <button type="button" class="btn-secondary" id="btnMriPlanResGantry">${icon('mri')} Paso 1: PosiCoil 3D</button>
          <button type="button" class="btn-primary btn-mri-action" id="btnMriPlanResNext">${icon('play')} Siguiente del Turno ${icon('arrowRight')}</button>
        </div>
      </div>
    `);
    this.mriPlanResultsModal.id = 'mriPlanResultsModal';
    this.mriPlanResultsModal.setAttribute('role', 'dialog');
    this.mriPlanResultsModal.setAttribute('aria-modal', 'true');
    this.mriPlanResultsModal.setAttribute('aria-labelledby', 'mriPlanResTitle');
    this.root.appendChild(this.mriPlanResultsModal);
  }

  _bindEvents() {
    this.root.querySelector('#btnBackToService').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onBackToService?.();
    });
    this.root.querySelector('#btnOrdBackToService').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onBackToService?.();
    });
    this.root.querySelectorAll('#hudMriSteps [data-mri-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onMRIStepClick?.(Number(btn.dataset.mriStep));
      });
    });

    // Servicio de Imagenología (RIS Hub)
    this.serviceHubModal.querySelector('#btnHubAttendNext').addEventListener('click', () => {
      this.audio.play('beep');
      this.cb.onAttendNextPatient?.();
    });
    this.serviceHubModal.querySelector('#btnHubEnterTC').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onEnterWorld?.('tc');
    });
    this.serviceHubModal.querySelector('#btnHubEnterRM').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onEnterWorld?.('rm');
    });
    const hubRankPill = this.serviceHubModal.querySelector('#hubRankPill');
    if (hubRankPill) {
      const openHubProgress = () => {
        this.audio.play('click');
        this.cb.onOpenProgress?.();
      };
      hubRankPill.addEventListener('click', openHubProgress);
      hubRankPill.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openHubProgress();
        }
      });
    }
    this.serviceHubModal.querySelector('#btnHubToggleCoat').addEventListener('click', () => {
      this.cb.onToggleLabCoat?.();
    });
    this.serviceHubModal.querySelector('#btnHubOpenPlugins').addEventListener('click', (e) => {
      e.stopPropagation();
      this.audio.play('click');
      this.cb.onOpenPlugins?.();
    });
    this.serviceHubModal.querySelector('#btnHubOpenHelp').addEventListener('click', () => {
      this.audio.play('click');
      this.helpModal.classList.remove('hidden');
    });
    const muteBtn = this.root.querySelector('#btnToggleMute');
    const hubMuteBtn = this.serviceHubModal.querySelector('#btnHubToggleMute');
    const updateMuteButtons = (muted) => {
      const ico = icon(muted ? 'volumeOff' : 'volumeOn');
      const label = muted ? 'Activar sonido' : 'Silenciar sonido';
      if (muteBtn) {
        muteBtn.innerHTML = ico;
        muteBtn.setAttribute('aria-label', label);
        muteBtn.title = label;
      }
      if (hubMuteBtn) {
        hubMuteBtn.innerHTML = ico;
        hubMuteBtn.setAttribute('aria-label', label);
        hubMuteBtn.title = label;
      }
    };
    updateMuteButtons(!!this.audio?.muted);
    const toggleMuteAll = () => {
      const m = !this.audio.muted;
      this.audio.setMuted(m);
      updateMuteButtons(m);
      if (!m) this.audio.play('click');
    };
    hubMuteBtn.addEventListener('click', toggleMuteAll);
    this.serviceHubModal.querySelectorAll('#hubWorklistTabs [data-hub-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this._hubFilter = btn.dataset.hubFilter || 'all';
        if (this._lastHubState) this.syncServiceHub(this._lastHubState);
      });
    });

    this.root.querySelectorAll('[data-open-mri]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onOpenMRI?.(btn.dataset.openMri);
      });
    });
    this.root.querySelector('#btnToggleCoat').addEventListener('click', () => {
      this.cb.onToggleLabCoat?.();
    });
    this.root.querySelector('#btnOpenCases').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onSelectCase?.('open');
    });
    this.root.querySelector('#btnOpenPlugins').addEventListener('click', (e) => {
      e.stopPropagation();
      this.audio.play('click');
      this.cb.onOpenPlugins?.();
    });
    const rankPill = this.root.querySelector('#hudRankPill');
    if (rankPill) {
      const openProgress = () => {
        this.audio.play('click');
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
    this.root.querySelectorAll('#hudMissionSteps .step').forEach((el) => {
      const triggerStep = () => {
        this.audio.play('click');
        this.cb.onStepClick?.(Number(el.dataset.step));
      };
      el.addEventListener('click', triggerStep);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerStep();
        }
      });
    });
    this.promptEl.addEventListener('click', () => {
      this.cb.onInteractPrompt?.();
    });
    this.promptEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.cb.onInteractPrompt?.();
      }
    });
    this.root.querySelector('#btnOpenHelp').addEventListener('click', () => {
      this.audio.play('click');
      this.helpModal.classList.remove('hidden');
    });
    this.root.querySelector('#btnCloseHelp').addEventListener('click', () => {
      this.audio.play('click');
      this.helpModal.classList.add('hidden');
    });
    muteBtn.addEventListener('click', toggleMuteAll);

    // Cerrar modales / paneles
    this.root.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onCloseStation?.();
      });
    });

    this.root.querySelector('#btnAcceptOrder').addEventListener('click', () => {
      this.audio.play('beep');
      this.cb.onAcceptOrder?.();
    });

    // Cámara del gantry
    this.gantryPanel.querySelectorAll('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.setActiveCamPreset(btn.dataset.cam);
        this.cb.onCameraPreset?.(btn.dataset.cam);
      });
    });

    this.gantryPanel.querySelector('#btnToggleGantryVis').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onToggleGantryTransparent?.();
    });

    // Orientación, brazos, accesorios
    this.gantryPanel.querySelectorAll('[data-orient]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onStateChange?.({ orientation: btn.dataset.orient });
      });
    });
    this.gantryPanel.querySelectorAll('[data-arms]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onStateChange?.({ arms: btn.dataset.arms });
      });
    });
    this.gantryPanel.querySelectorAll('[data-acc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onStateChange?.({ accessory: btn.dataset.acc });
      });
    });

    this.gantryPanel.querySelector('#btnToggleLasers').addEventListener('click', () => {
      this.audio.play('laser');
      this.cb.onStateChange?.({ toggleLasers: true });
    });
    this.gantryPanel.querySelector('#btnToggleGuides').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onStateChange?.({ toggleGuides: true });
    });
    this.gantryPanel.querySelector('#btnZeroTable').addEventListener('click', () => {
      this.audio.play('laser');
      this.cb.onStateChange?.({ zeroed: true });
    });
    this.gantryPanel.querySelector('#btnConfirmGantry').addEventListener('click', () => {
      this.audio.play('beep');
      this.cb.onConfirmGantry?.();
    });

    // Sliders Y, Z, Tilt
    this.gantryPanel.querySelector('#rngTableY').addEventListener('input', (e) => {
      this.cb.onStateChange?.({ tableYCm: Number(e.target.value) });
    });
    this.gantryPanel.querySelector('#rngTableZ').addEventListener('input', (e) => {
      this.cb.onStateChange?.({ tableZCm: Number(e.target.value) });
    });
    this.gantryPanel.querySelector('#rngTilt').addEventListener('input', (e) => {
      this.cb.onStateChange?.({ tiltDeg: Number(e.target.value) });
    });
    this.gantryPanel.querySelectorAll('[data-nudge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('motor');
        this.cb.onStateChange?.({ nudge: btn.dataset.nudge, delta: Number(btn.dataset.delta) });
      });
    });

    // Consola: Scout + Planificación interactiva + Rango
    this.consoleModal.querySelector('#btnAcquireScout').addEventListener('click', () => {
      this.audio.play('beep');
      this.cb.onAcquireScout?.();
    });
    this.consoleModal.querySelector('#btnToggleScoutLandmarks').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onStateChange?.({ toggleScoutLandmarks: true });
    });
    this.consoleModal.querySelector('#btnResetPlanBox').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onStateChange?.({ resetPlanBox: true });
    });
    this.consoleModal.querySelector('#btnConfirmPlan').addEventListener('click', () => {
      this.audio.play('beep');
      this.cb.onStateChange?.({ confirmPlan: true });
    });

    const wireScoutUpload = (btnId, inpId, view) => {
      const btn = this.consoleModal.querySelector(btnId);
      const inp = this.consoleModal.querySelector(inpId);
      btn.addEventListener('click', () => inp.click());
      inp.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file || !this._lastScoutCase) return;
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          setCustomScoutImage(this._lastScoutCase.id, view, img);
          URL.revokeObjectURL(url);
          this.cb.onAcquireScout?.();
          this.toast(`Imagen ${view} cargada en el planificador`);
        };
        img.onerror = () => URL.revokeObjectURL(url);
        img.src = url;
        inp.value = '';
      });
    };
    wireScoutUpload('#btnLoadScoutLat', '#inpScoutFileLat', 'LAT');
    wireScoutUpload('#btnLoadScoutAp', '#inpScoutFileAp', 'AP');

    const bindInteractiveScout = (canvasId, view) => {
      const cv = this.consoleModal.querySelector(canvasId);
      let drag = null;
      const toLocal = (e) => {
        const r = cv.getBoundingClientRect();
        return {
          x: ((e.clientX - r.left) / Math.max(1, r.width)) * cv.width,
          y: ((e.clientY - r.top) / Math.max(1, r.height)) * cv.height,
        };
      };
      cv.addEventListener('pointerdown', (e) => {
        if (!this._lastScoutCase || !this._lastScoutState?.scoutAcquired) return;
        const pt = toLocal(e);
        const part = hitTestScout(cv, pt.x, pt.y, this._lastScoutCase, this._lastScoutState, view);
        if (!part) return;
        e.preventDefault();
        try { cv.setPointerCapture(e.pointerId); } catch (_) {}
        const startGeom = getScoutBoxGeometry(cv, this._lastScoutCase, this._lastScoutState, view);
        drag = {
          id: e.pointerId,
          part,
          px: pt.x,
          py: pt.y,
          rangeStart: this._lastScoutState.rangeStart,
          rangeEnd: this._lastScoutState.rangeEnd,
          fovCenterXMm: startGeom.centerXMm,
          fovCenterYMm: startGeom.centerYMm,
          fovMm: startGeom.fovMm,
        };
      });
      cv.addEventListener('pointermove', (e) => {
        if (!this._lastScoutCase || !this._lastScoutState?.scoutAcquired) {
          cv.style.cursor = 'default';
          return;
        }
        const pt = toLocal(e);
        const geom = getScoutBoxGeometry(cv, this._lastScoutCase, this._lastScoutState, view);
        this._hoverSyncZCm = Math.max(geom.crop.zMin, Math.min(geom.crop.zMax, geom.yToCm(pt.y)));
        if (drag && drag.id === e.pointerId) {
          const patch = applyScoutDrag(drag.part, pt.x, pt.y, drag, cv, this._lastScoutCase, this._lastScoutState, view);
          if (patch) this.cb.onStateChange?.(patch);
          else this._renderScoutCanvasesOnly(this._lastScoutCase, this._lastScoutState);
          return;
        }
        const hover = hitTestScout(cv, pt.x, pt.y, this._lastScoutCase, this._lastScoutState, view);
        cv.style.cursor = hover === 'top' || hover === 'bottom' ? 'ns-resize'
          : hover === 'left' || hover === 'right' ? 'ew-resize'
            : hover === 'rotate' ? 'grab'
              : hover === 'move' ? 'move' : 'default';
        this._renderScoutCanvasesOnly(this._lastScoutCase, this._lastScoutState);
      });
      cv.addEventListener('pointerleave', () => {
        if (!drag && this._hoverSyncZCm !== null) {
          this._hoverSyncZCm = null;
          if (this._lastScoutCase && this._lastScoutState?.scoutAcquired) {
            this._renderScoutCanvasesOnly(this._lastScoutCase, this._lastScoutState);
          }
        }
      });
      const endDrag = (e) => {
        if (drag && drag.id === e.pointerId) {
          drag = null;
          if (e.type === 'pointercancel') this._hoverSyncZCm = null;
        }
      };
      cv.addEventListener('pointerup', endDrag);
      cv.addEventListener('pointercancel', endDrag);
    };
    bindInteractiveScout('#scoutCanvasLAT', 'LAT');
    bindInteractiveScout('#scoutCanvasAP', 'AP');

    this.consoleModal.querySelectorAll('[data-scanmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onStateChange?.({ scanMode: btn.dataset.scanmode });
      });
    });
    this.consoleModal.querySelectorAll('[data-slice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onStateChange?.({ sliceMm: Number(btn.dataset.slice) });
      });
    });
    this.consoleModal.querySelectorAll('[data-sfov]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onStateChange?.({ sfovMm: Number(btn.dataset.sfov) });
      });
    });
    this.consoleModal.querySelector('#rngFovMm').addEventListener('input', (e) => {
      this.cb.onStateChange?.({ fovMm: Number(e.target.value) });
    });
    this.consoleModal.querySelector('#rngPlanTilt').addEventListener('input', (e) => {
      this.cb.onStateChange?.({ tiltDeg: Number(e.target.value) });
    });
    this.consoleModal.querySelector('#rngRangeStart').addEventListener('input', (e) => {
      this.cb.onStateChange?.({ rangeStart: Number(e.target.value) });
    });
    this.consoleModal.querySelector('#rngRangeEnd').addEventListener('input', (e) => {
      this.cb.onStateChange?.({ rangeEnd: Number(e.target.value) });
    });

    // Consola: Parámetros Técnicos (kV, mAs, Pitch)
    this.consoleModal.querySelectorAll('[data-kv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onStateChange?.({ kV: Number(btn.dataset.kv) });
      });
    });
    this.consoleModal.querySelector('#rngMas').addEventListener('input', (e) => {
      this.cb.onStateChange?.({ mAs: Number(e.target.value) });
    });
    this.consoleModal.querySelector('#rngPitch').addEventListener('input', (e) => {
      this.cb.onStateChange?.({ pitch: Number(e.target.value) });
    });
    this.consoleModal.querySelectorAll('[data-nudge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onStateChange?.({ nudge: btn.dataset.nudge, delta: Number(btn.dataset.delta) });
      });
    });

    // Consola: Contraste IV
    this.consoleModal.querySelector('#btnToggleContrast').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onStateChange?.({ toggleContrast: true });
    });
    this.consoleModal.querySelectorAll('[data-phase]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onStateChange?.({ contrastPhase: btn.dataset.phase });
      });
    });
    this.consoleModal.querySelector('#rngContrastFlow').addEventListener('input', (e) => {
      this.cb.onStateChange?.({ contrastFlow: Number(e.target.value) });
    });

    // Consola: Disparo RX
    this.consoleModal.querySelector('#btnFireRX').addEventListener('click', () => {
      this.cb.onAcquireCT?.();
    });

    // Resultados
    this.resultsModal.querySelector('#btnResService').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onBackToService?.();
    });
    this.resultsModal.querySelector('#btnResWalk').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onCloseStation?.();
    });
    this.resultsModal.querySelector('#btnResRetry').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onRetry?.();
    });
    this.resultsModal.querySelector('#btnResNext').addEventListener('click', () => {
      this.audio.play('click');
      if (this.cb.onAttendNextPatient) this.cb.onAttendNextPatient();
      else this.cb.onNextCase?.();
    });

    // Panel nativo de Posicionamiento RM 3.0T (Zona IV)
    this.mriGantryPanel.querySelector('#btnMriPrevCase').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onMRISelectCase?.(-1);
    });
    this.mriGantryPanel.querySelector('#btnMriNextCase').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onMRISelectCase?.(1);
    });
    this.mriGantryPanel.querySelectorAll('[data-mri-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onMRICameraPreset?.(btn.dataset.mriCam);
      });
    });
    this.mriGantryPanel.querySelector('#btnToggleMagnetVis').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onToggleMagnetTransparent?.();
    });
    this.mriGantryPanel.querySelectorAll('[data-mri-gcoil]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onMRIPosChange?.({ activeCoil: btn.dataset.mriGcoil });
      });
    });
    this.mriGantryPanel.querySelectorAll('[data-mri-entry]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onMRIPosChange?.({ entry: btn.dataset.mriEntry });
      });
    });
    this.mriGantryPanel.querySelectorAll('[data-mri-posture]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onMRIPosChange?.({ posture: btn.dataset.mriPosture });
      });
    });
    this.mriGantryPanel.querySelectorAll('[data-mri-arms]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onMRIPosChange?.({ arms: btn.dataset.mriArms });
      });
    });
    this.mriGantryPanel.querySelector('#btnMriRfPads').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onMRIPosChange?.({ toggleRfPads: true });
    });
    this.mriGantryPanel.querySelector('#btnMriEarProt').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onMRIPosChange?.({ toggleEarProtection: true });
    });
    this.mriGantryPanel.querySelector('#btnMriLasers').addEventListener('click', () => {
      this.audio.play('laser');
      this.cb.onMRIPosChange?.({ toggleLasers: true });
    });
    this.mriGantryPanel.querySelector('#btnMriGuides').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onMRIPosChange?.({ toggleGuides: true });
    });
    this.mriGantryPanel.querySelector('#rngMriZ').addEventListener('input', (e) => {
      this.cb.onMRIPosChange?.({ tableZCm: Number(e.target.value), inIsocenter: false });
    });
    this.mriGantryPanel.querySelector('#rngMriX').addEventListener('input', (e) => {
      this.cb.onMRIPosChange?.({ tableXMm: Number(e.target.value) });
    });
    this.mriGantryPanel.querySelectorAll('[data-mri-nudge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.play('motor');
        this.cb.onMRIPosChange?.({ nudge: btn.dataset.mriNudge, delta: Number(btn.dataset.delta) });
      });
    });
    this.mriGantryPanel.querySelector('#btnMriZeroIso').addEventListener('click', () => {
      this.audio.play('beep');
      this.cb.onMRITransferIsocenter?.();
    });
    this.mriGantryPanel.querySelector('#btnMriEvaluate').addEventListener('click', () => {
      this.cb.onMRIEvaluate?.();
    });

    // Modal de Resultados RM 3.0T
    this.mriResultsModal.querySelector('#btnMriResService').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onBackToService?.();
    });
    this.mriResultsModal.querySelector('#btnMriResRetry').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onMRIRetry?.();
    });
    this.mriResultsModal.querySelector('#btnMriResContinuePlan').addEventListener('click', () => {
      this.audio.play('click');
      if (this.cb.onContinueMRIToPlanner) this.cb.onContinueMRIToPlanner();
      else this.cb.onOpenMRI?.('planificador');
    });
    this.mriResultsModal.querySelector('#btnMriResNext').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onMRINextCase?.();
    });

    // Planificador Triplanar RM 3.0T nativo (#mriConsoleModal)
    this.mriConsoleModal.querySelector('#btnMriPlanPrev').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onMRIPlanSelectCase?.(-1);
    });
    this.mriConsoleModal.querySelector('#btnMriPlanNext').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onMRIPlanSelectCase?.(1);
    });
    this.mriConsoleModal.querySelector('#btnMriPlanLandmarks').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onMRIPlanChange?.({ toggleLandmarks: true });
    });
    this.mriConsoleModal.querySelector('#btnMriPlanReset').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onMRIPlanReset?.();
    });
    const inpPlan = this.mriConsoleModal.querySelector('#inpMriUploadPlane');
    this.mriConsoleModal.querySelectorAll('[data-mri-upload]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._pendingMriUploadPlane = btn.dataset.mriUpload || 'SAG';
        this.audio.play('click');
        inpPlan.click();
      });
    });
    this.mriConsoleModal.querySelectorAll('[data-mri-clear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const plane = btn.dataset.mriClear || 'SAG';
        clearCustomMRIPlaneImage(plane);
        this.audio.play('click');
        if (this._lastMRIPlanCase && this._lastMRIPlanState) {
          this.syncMRIPlanner(this._lastMRIPlanCase, this._lastMRIPlanState);
        }
        this.toast(`Imagen ${plane} eliminada (localizador procedural activo)`);
      });
    });
    this.mriConsoleModal.querySelector('#btnMriClearAllImgs')?.addEventListener('click', () => {
      clearAllCustomMRIPlaneImages();
      this.audio.play('click');
      if (this._lastMRIPlanCase && this._lastMRIPlanState) {
        this.syncMRIPlanner(this._lastMRIPlanCase, this._lastMRIPlanState);
      }
      this.toast('Imágenes localizadoras eliminadas');
    });
    inpPlan.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const targetPlane = this._pendingMriUploadPlane || 'SAG';
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = () => {
        setCustomMRIPlaneImage(targetPlane, img);
        URL.revokeObjectURL(url);
        if (this._lastMRIPlanCase && this._lastMRIPlanState) {
          this.syncMRIPlanner(this._lastMRIPlanCase, this._lastMRIPlanState);
        }
        this.toast(`Localizador ${targetPlane} personalizado cargado`);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        this.toast(`⚠️ No se pudo cargar la imagen para ${targetPlane}`);
      };
      img.src = url;
      e.target.value = '';
    });

    this.mriConsoleModal.querySelectorAll('[data-mri-slice-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const plane = btn.dataset.mriSliceStep || 'SAG';
        const delta = Number(btn.dataset.delta) || 0;
        this.audio.play('click');
        this.cb.onMRIPlanChange?.({ stepLocalizerSlice: { plane, delta } });
      });
    });
    this.mriConsoleModal.querySelectorAll('[data-mri-slice-rng]').forEach((rng) => {
      rng.addEventListener('input', (e) => {
        const plane = rng.dataset.mriSliceRng || 'SAG';
        this.cb.onMRIPlanChange?.({ localizerSlice: { plane, index: Number(e.target.value) } });
      });
    });
    this.mriConsoleModal.querySelector('#rngMriWlWidth')?.addEventListener('input', (e) => {
      this.cb.onMRIPlanChange?.({ windowWidth: Number(e.target.value) });
    });
    this.mriConsoleModal.querySelector('#rngMriWlLevel')?.addEventListener('input', (e) => {
      this.cb.onMRIPlanChange?.({ windowLevel: Number(e.target.value) });
    });
    this.mriConsoleModal.querySelector('#btnMriResetWL')?.addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onMRIPlanChange?.({ resetWL: true });
    });

    this.mriConsoleModal.querySelectorAll('[data-mri-plane]').forEach((b) => {
      b.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onMRIPlanChange?.({ planeMode: b.dataset.mriPlane });
      });
    });
    this.mriConsoleModal.querySelectorAll('[data-mri-phase]').forEach((b) => {
      b.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onMRIPlanChange?.({ phaseAxis: b.dataset.mriPhase });
      });
    });
    this.mriConsoleModal.querySelectorAll('[data-mri-seq]').forEach((b) => {
      b.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onMRIPlanChange?.({ sequenceType: b.dataset.mriSeq });
      });
    });

    const bindPlanRange = (sel, key) => {
      this.mriConsoleModal.querySelector(sel).addEventListener('input', (e) => {
        this.cb.onMRIPlanChange?.({ [key]: Number(e.target.value) });
      });
    };
    bindPlanRange('#rngMriSagAng', 'sagAngleDeg');
    bindPlanRange('#rngMriCorAng', 'corAngleDeg');
    bindPlanRange('#rngMriAxAng', 'axAngleDeg');
    bindPlanRange('#rngMriSlices', 'slicesCount');
    bindPlanRange('#rngMriFovX', 'fovXMm');
    bindPlanRange('#rngMriFovY', 'fovYMm');
    bindPlanRange('#rngMriThick', 'sliceMm');
    bindPlanRange('#rngMriGap', 'sliceGapMm');

    this.mriConsoleModal.querySelector('#btnMriPlanAcquire').addEventListener('click', () => {
      this.cb.onMRIPlanAcquire?.();
    });

    // Arrastre interactivo (bordes FOV/cobertura, centro, rotación) + rueda de cortes + referencia cruzada 3D
    const bindTriplanarCanvas = (sel, plane) => {
      const cv = this.mriConsoleModal.querySelector(sel);
      if (!cv) return;
      let drag = null;
      const toLocal = (e) => {
        const rect = cv.getBoundingClientRect();
        return {
          x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * cv.width,
          y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * cv.height,
        };
      };
      cv.addEventListener('wheel', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this._lastMRIPlanState) return;
        const delta = e.deltaY > 0 ? 1 : -1;
        this.cb.onMRIPlanChange?.({ stepLocalizerSlice: { plane, delta } });
      }, { passive: false });
      cv.addEventListener('pointerdown', (e) => {
        if (!this._lastMRIPlanState) return;
        const pt = toLocal(e);
        const part = hitTestMRIPlane(cv, plane, pt.x, pt.y, this._lastMRIPlanState);
        if (!part) return;
        e.preventDefault();
        cv.setPointerCapture?.(e.pointerId);
        const geom = getPlaneBoxGeometry(cv, plane, this._lastMRIPlanState);
        this._mriActiveDrag = { plane, part };
        drag = {
          id: e.pointerId,
          part,
          px: pt.x,
          py: pt.y,
          cx: geom.cx,
          cy: geom.cy,
          w: geom.w,
          h: geom.h,
          halfW: geom.halfW,
          halfH: geom.halfH,
          angleRad: geom.angleRad,
          pxPerMm: geom.pxPerMm,
          widthParam: geom.widthParam,
          heightParam: geom.heightParam,
          hCenterKey: geom.hCenterKey,
          vCenterKey: geom.vCenterKey,
          centerX: this._lastMRIPlanState.centerX ?? 0.5,
          centerY: this._lastMRIPlanState.centerY ?? 0.5,
          centerZ: this._lastMRIPlanState.centerZ ?? 0.5,
          fovXMm: this._lastMRIPlanState.fovXMm ?? 220,
          fovYMm: this._lastMRIPlanState.fovYMm ?? 200,
          slicesCount: this._lastMRIPlanState.slicesCount ?? 20,
          sliceMm: this._lastMRIPlanState.sliceMm ?? 4.0,
          sliceGapMm: this._lastMRIPlanState.sliceGapMm ?? 0.8,
        };
      });
      cv.addEventListener('pointermove', (e) => {
        if (!this._lastMRIPlanState || !this._lastMRIPlanCase) return;
        const pt = toLocal(e);
        this._mriPlanHoverNorm = getPlaneHoverNorm(cv, plane, pt.x, pt.y, this._lastMRIPlanState);
        if (drag && drag.id === e.pointerId) {
          const patch = applyMRIPlaneDrag(plane, drag.part, pt.x, pt.y, drag, cv, this._lastMRIPlanState);
          if (patch) {
            let badgeText = '';
            if (drag.part === 'rotate') {
              const deg = patch.sagAngleDeg ?? patch.corAngleDeg ?? patch.axAngleDeg ?? 0;
              const pLbl = plane === 'SAG' ? 'Sag' : plane === 'COR' ? 'Cor' : 'Ax';
              badgeText = `${pLbl} ${deg >= 0 ? '+' : ''}${deg}°`;
            } else if ('fovXMm' in patch) {
              badgeText = `FOV Frec ${patch.fovXMm} mm`;
            } else if ('fovYMm' in patch) {
              badgeText = `FOV Fase ${patch.fovYMm} mm`;
            } else if ('slicesCount' in patch) {
              const cov = computeCoverageMm({ ...this._lastMRIPlanState, ...patch });
              badgeText = `${patch.slicesCount}c (${cov} mm)`;
            } else {
              const cxPct = Math.round((patch.centerX ?? this._lastMRIPlanState.centerX ?? 0.5) * 100);
              const cyPct = Math.round((patch.centerY ?? this._lastMRIPlanState.centerY ?? 0.5) * 100);
              badgeText = `Centro ${cxPct}%/${cyPct}%`;
            }
            this._mriDragBadge = { plane, text: badgeText };
            this.cb.onMRIPlanChange?.(patch);
          } else {
            this._renderMRIPlannerCanvasesOnly(this._lastMRIPlanCase, this._lastMRIPlanState);
          }
          return;
        }
        const hover = hitTestMRIPlane(cv, plane, pt.x, pt.y, this._lastMRIPlanState);
        const geom = getPlaneBoxGeometry(cv, plane, this._lastMRIPlanState);
        cv.style.cursor = getMRIEdgeCursor(hover, geom.angleRad);
        this._mriHoverPart = hover ? { plane, part: hover } : null;
        this._renderMRIPlannerCanvasesOnly(this._lastMRIPlanCase, this._lastMRIPlanState);
      });
      cv.addEventListener('pointerleave', () => {
        if (!drag) {
          let changed = false;
          if (this._mriPlanHoverNorm !== null) {
            this._mriPlanHoverNorm = null;
            changed = true;
          }
          if (this._mriHoverPart?.plane === plane) {
            this._mriHoverPart = null;
            changed = true;
          }
          if (changed && this._lastMRIPlanCase && this._lastMRIPlanState) {
            this._renderMRIPlannerCanvasesOnly(this._lastMRIPlanCase, this._lastMRIPlanState);
          }
        }
      });
      const endDrag = (e) => {
        if (drag && drag.id === e.pointerId) {
          drag = null;
          this._mriActiveDrag = null;
          this._mriDragBadge = null;
          if (this._lastMRIPlanCase && this._lastMRIPlanState) {
            this._renderMRIPlannerCanvasesOnly(this._lastMRIPlanCase, this._lastMRIPlanState);
          }
        }
      };
      cv.addEventListener('pointerup', endDrag);
      cv.addEventListener('pointercancel', endDrag);
    };
    bindTriplanarCanvas('#mriCanvasSag', 'SAG');
    bindTriplanarCanvas('#mriCanvasCor', 'COR');
    bindTriplanarCanvas('#mriCanvasAx', 'AX');

    // Resultados de Adquisición RM
    this.mriPlanResultsModal.querySelector('#btnMriPlanResService').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onBackToService?.();
    });
    this.mriPlanResultsModal.querySelector('#btnMriPlanResRetry').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onMRIPlanRetry?.();
    });
    this.mriPlanResultsModal.querySelector('#btnMriPlanResGantry').addEventListener('click', () => {
      this.audio.play('click');
      this.cb.onOpenMRI?.('posicoil');
    });
    this.mriPlanResultsModal.querySelector('#btnMriPlanResNext').addEventListener('click', () => {
      this.audio.play('click');
      if (this.cb.onAttendNextPatient) this.cb.onAttendNextPatient();
      else this.cb.onMRIPlanNextCase?.();
    });

    if (this.topBar && typeof ResizeObserver !== 'undefined') {
      this._topBarObserver = new ResizeObserver(() => this._syncHudTopMetrics());
      this._topBarObserver.observe(this.topBar);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => this._syncHudTopMetrics());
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
    clinicalCase,
    step,
    coins,
    xp,
    rank,
    difficulty = 'free',
    streak = 0,
    labCoat = false,
    activeWing = 'tc',
    mriState = null,
    mriMissionStep = 1,
  }) {
    this.root.querySelector('#hudCoins').textContent = String(coins);
    this.root.querySelector('#hudXp').textContent = String(xp);
    this.root.querySelector('#hudRank').textContent = rank;

    const isRM = activeWing === 'rm';
    const titleEl = this.root.querySelector('#hudCaseTitle');
    const modeBadge = this.root.querySelector('#hudModeBadge');
    const streakBadge = this.root.querySelector('#hudStreakBadge');
    this.setActiveWing(activeWing);

    if (isRM) {
      const mriDetail = mriState?.statusText || mriState?.region || 'Resonancia Magnética';
      const stepNum = mriMissionStep === 2 ? 2 : 1;
      titleEl.innerHTML = `${icon('mri')} RM 3.0T — Paso ${stepNum}/2 · ${esc(mriDetail)}`;
      modeBadge.innerHTML = stepNum === 2
        ? `${icon('brain')} Zona III · Planificador`
        : `${icon('mri')} Zona IV · PosiCoil 3D`;
      modeBadge.className = 'mode-badge mode-mri';
      streakBadge.classList.add('hidden');
      this.setMRIMissionStep(stepNum, mriState);
    } else {
      titleEl.textContent = `Caso ${clinicalCase.index}/${CT_CASES.length}: ${clinicalCase.title}`;
      const mode = getModeInfo(difficulty);
      modeBadge.innerHTML = mode.short;
      modeBadge.className = `mode-badge mode-${mode.key}`;

      const showStreak = difficulty !== 'free' && streak > 0;
      streakBadge.classList.toggle('hidden', !showStreak);
      if (showStreak) streakBadge.innerHTML = `${icon('spark')} Racha: ${esc(streak)}`;

      this.root.querySelectorAll('#hudMissionSteps .step').forEach((el) => {
        const s = Number(el.dataset.step);
        el.classList.toggle('done', s < step);
        el.classList.toggle('active', s === step);
      });
    }

    this.setLabCoatState(labCoat);
    this._scheduleHudTopSync();
  }

  setLabCoatState(enabled) {
    const on = !!enabled;
    const html = `${icon('coat')} ${on ? 'Bata: ON' : 'Bata'}`;
    const btn = this.root.querySelector('#btnToggleCoat');
    if (btn) {
      btn.classList.toggle('active', on);
      btn.innerHTML = html;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    const hubBtn = this.serviceHubModal?.querySelector('#btnHubToggleCoat');
    if (hubBtn) {
      hubBtn.classList.toggle('active', on);
      hubBtn.innerHTML = html;
      hubBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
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

  setMRIMissionStep(step, mriState = null) {
    const s = step === 2 ? 2 : 1;
    const b1 = this.root.querySelector('#btnHudMriStep1');
    const b2 = this.root.querySelector('#btnHudMriStep2');
    if (b1) {
      b1.classList.toggle('active', s === 1);
      b1.classList.toggle('done', s === 2 || !!mriState?.posicoilReady);
    }
    if (b2) {
      b2.classList.toggle('active', s === 2);
      b2.classList.toggle('done', !!mriState?.planificadorReady);
    }
  }

  updateTimer(seconds, visible) {
    const pill = this.root.querySelector('#hudTimerPill');
    const val = this.root.querySelector('#hudTimerVal');
    if (!pill || !val) return;
    const wasVisible = !pill.classList.contains('hidden');
    if (!visible) {
      pill.classList.add('hidden');
      this._lastTimerSec = null;
      if (wasVisible) this._scheduleHudTopSync();
      return;
    }
    pill.classList.remove('hidden');
    const whole = Math.max(0, Math.ceil(Number(seconds) || 0));
    if (whole !== this._lastTimerSec) {
      this._lastTimerSec = whole;
      val.textContent = formatTimer(whole);
      pill.classList.toggle('timer-danger', whole <= 15);
      pill.classList.toggle('timer-warn', whole > 15 && whole <= 30);
    }
    if (!wasVisible) this._scheduleHudTopSync();
  }

  showPrompt(text) {
    if (!text) {
      this.promptEl.classList.add('hidden');
      this.touchCtl?.setInteractVisible(false);
      return;
    }
    this.promptEl.textContent = text;
    this.promptEl.classList.remove('hidden');
    this.touchCtl?.setInteractVisible(true);
  }

  toast(text, ms = 1800) {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.toastEl.classList.add('hidden'), ms);
  }

  setXRayBanner(visible, text = 'RAYOS X EN EMISIÓN — ADQUIRIENDO CORTE HELICOIDAL...') {
    if (visible) this.xrayBanner.innerHTML = `${icon('alert')} ${esc(text)}`;
    this.xrayBanner.classList.toggle('hidden', !visible);
  }

  hideAllPanels() {
    if (this.serviceHubModal) this.serviceHubModal.classList.add('hidden');
    this.orderModal.classList.add('hidden');
    this.gantryPanel.classList.add('hidden');
    this.consoleModal.classList.add('hidden');
    this.resultsModal.classList.add('hidden');
    if (this.mriGantryPanel) this.mriGantryPanel.classList.add('hidden');
    if (this.mriResultsModal) this.mriResultsModal.classList.add('hidden');
    if (this.mriConsoleModal) this.mriConsoleModal.classList.add('hidden');
    if (this.mriPlanResultsModal) this.mriPlanResultsModal.classList.add('hidden');
  }

  setActiveWing(wing) {
    const key = String(wing || 'tc').toLowerCase() === 'rm' ? 'rm' : 'tc';
    const isRM = key === 'rm';
    const worldPill = this.root.querySelector('#hudWorldPill');
    if (worldPill) {
      worldPill.innerHTML = isRM ? `${icon('mri')} MUNDO RM 3.0T` : `${icon('ct')} MUNDO TC`;
      worldPill.classList.toggle('rm', isRM);
      worldPill.classList.toggle('tc', !isRM);
    }
    if (this.leftCard) this.leftCard.classList.toggle('is-mri', isRM);
    const ctSteps = this.root.querySelector('#hudMissionSteps');
    const mriSteps = this.root.querySelector('#hudMriSteps');
    if (ctSteps) ctSteps.classList.toggle('hidden', isRM);
    if (mriSteps) mriSteps.classList.toggle('hidden', !isRM);
    const casesBtn = this.root.querySelector('#btnOpenCases');
    if (casesBtn) {
      casesBtn.title = isRM
        ? `Volver al listado RIS de Servicio (${TOTAL_STUDIES} casos)`
        : 'Casos clínicos TC y modo de guardia';
    }
    this._scheduleHudTopSync();
  }

  showServiceHub(state) {
    this.hideAllPanels();
    this.setTopBarVisible(false);
    this.showPrompt(null);
    this.setXRayBanner(false);
    this.syncServiceHub(state);
    this.serviceHubModal.classList.remove('hidden');
  }

  syncServiceHub(state = {}) {
    if (!this.serviceHubModal) return;
    this._lastHubState = state;
    const saveData = state.save?.data || state.save || {};
    const worklist = Array.isArray(state.worklist) && state.worklist.length > 0
      ? state.worklist
      : buildServiceWorklist(CT_CASES, MRI_CASES, MRI_PLAN_CASES);
    const filterKey = state.filter || this._hubFilter || 'all';
    this._hubFilter = filterKey;

    const counts = getWorklistCounts(worklist, saveData);
    const nextItem = state.nextItem || getNextWorklistItem(worklist, saveData);
    const allCompleted = counts.pending === 0 && counts.total > 0;

    // Header stats
    const rankEl = this.serviceHubModal.querySelector('#hubRank');
    const xpEl = this.serviceHubModal.querySelector('#hubXp');
    const coinsEl = this.serviceHubModal.querySelector('#hubCoins');
    const progEl = this.serviceHubModal.querySelector('#hubProgressSummary');
    if (rankEl) rankEl.textContent = String(state.rank || 'Estudiante');
    if (xpEl) xpEl.textContent = String(state.xp ?? saveData.xp ?? 0);
    if (coinsEl) coinsEl.textContent = String(state.coins ?? saveData.coins ?? 0);
    if (progEl) {
      progEl.textContent = `${counts.completed}/${counts.total} estudios · TC ${counts.tcDone}/${counts.tcTotal} · PosiCoil ${counts.posDone}/${counts.posTotal} · Plan ${counts.planDone}/${counts.planTotal}`;
    }
    this.setLabCoatState(Boolean(state.labCoat));

    // Hero card: Siguiente paciente en turno
    const nextBadge = this.serviceHubModal.querySelector('#hubNextWorldBadge');
    const nextUrgency = this.serviceHubModal.querySelector('#hubNextUrgency');
    const nextSubtype = this.serviceHubModal.querySelector('#hubNextSubtype');
    const nextTitle = this.serviceHubModal.querySelector('#hubNextTitle');
    const nextPatient = this.serviceHubModal.querySelector('#hubNextPatient');
    const nextSummary = this.serviceHubModal.querySelector('#hubNextSummary');
    const nextBtn = this.serviceHubModal.querySelector('#btnHubAttendNext');
    if (nextItem) {
      const isRM = nextItem.world === 'rm';
      if (nextBadge) {
        nextBadge.innerHTML = isRM ? `${icon('mri')} MUNDO RM 3.0T` : `${icon('ct')} MUNDO TC`;
        nextBadge.className = `hub-world-badge ${isRM ? 'rm' : 'tc'}`;
      }
      if (nextUrgency) nextUrgency.textContent = nextItem.urgency || 'Turno clínico';
      if (nextSubtype) nextSubtype.textContent = nextItem.subTypeLabel || nextItem.modalityLabel;
      if (nextTitle) nextTitle.textContent = nextItem.title;
      if (nextPatient) nextPatient.textContent = `${nextItem.patient}${nextItem.region ? ` · ${nextItem.region}` : ''}`;
      if (nextSummary) nextSummary.textContent = nextItem.summary || '';
      if (nextBtn) {
        nextBtn.innerHTML = allCompleted
          ? `${icon('check')} Turno completo — Repasar en ${isRM ? 'Mundo RM 3.0T' : 'Mundo TC'} ${icon('arrowRight')}`
          : `${icon('play')} Atender en ${isRM ? 'Mundo RM 3.0T' : 'Mundo TC'} ${icon('arrowRight')}`;
        nextBtn.className = `btn-primary hub-attend-btn ${isRM ? 'btn-mri-action' : ''}`;
      }
    }

    // Shift stats + difficulty selector
    const shiftEl = this.serviceHubModal.querySelector('#hubShiftStats');
    if (shiftEl) {
      shiftEl.innerHTML = `${icon('trophy')} Racha: ${esc(state.bestStreak ?? saveData.bestStreak ?? 0)}`;
    }
    const diffRow = this.serviceHubModal.querySelector('#hubDifficultyRow');
    if (diffRow) {
      diffRow.innerHTML = '';
      const difficulty = state.difficulty || 'free';
      const modeKeys = DIFFICULTY_MODES ? Object.keys(DIFFICULTY_MODES) : ['free', 'residente', 'urgencia'];
      for (const mKey of modeKeys) {
        const info = getModeInfo(mKey);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `hub-diff-btn diff-${esc(mKey)}` + (mKey === difficulty ? ' active' : '');
        const subText = mKey === 'free' ? 'Sin reloj' : info.desc.split('·')[0].trim();
        btn.innerHTML = `<strong>${info.short}</strong><span>${esc(subText)}</span>`;
        btn.addEventListener('click', () => {
          this.audio.play('click');
          this.cb.onSelectDifficulty?.(mKey);
        });
        diffRow.appendChild(btn);
      }
    }

    // Tabs + counts
    const tabLabels = {
      all: `Todos (${counts.total})`,
      tc: `${icon('ct')} TC (${counts.tcDone}/${counts.tcTotal})`,
      posicoil: `${icon('mri')} PosiCoil (${counts.posDone}/${counts.posTotal})`,
      planificador: `${icon('brain')} Planificador (${counts.planDone}/${counts.planTotal})`,
      pending: `${icon('timer')} Pendientes (${counts.pending})`,
    };
    this.serviceHubModal.querySelectorAll('#hubWorklistTabs [data-hub-filter]').forEach((tab) => {
      const k = tab.dataset.hubFilter;
      if (tabLabels[k]) tab.innerHTML = tabLabels[k];
      tab.classList.toggle('active', k === filterKey);
    });

    // Worklist rows
    const listEl = this.serviceHubModal.querySelector('#hubWorklistList');
    if (listEl) {
      const items = filterWorklist(worklist, filterKey, saveData);
      listEl.innerHTML = '';
      if (items.length === 0) {
        listEl.innerHTML = `<div class="hub-worklist-empty">${icon('check')} Todos los estudios de esta categoría están completados.</div>`;
      } else {
        for (const item of items) {
          const done = isWorklistItemCompleted(item, saveData);
          const best = getWorklistItemBest(item, saveData);
          const isNext = nextItem && nextItem.uid === item.uid;
          const isRM = item.world === 'rm';

          const row = document.createElement('div');
          row.className = `hub-worklist-row ${isRM ? 'is-rm' : 'is-tc'}${done ? ' is-done' : ''}${isNext ? ' is-next' : ''}`;

          const bestStr = best
            ? `${'⭐'.repeat(best.stars || 0)} (${best.score})`
            : (isNext ? 'Siguiente en turno' : 'Pendiente');
          const nextBadgeHtml = isNext ? '<span class="hub-row-next-tag">TURNO ACTUAL</span>' : '';

          row.innerHTML = `
            <div class="hub-row-mod">
              <span class="hub-world-badge ${isRM ? 'rm' : 'tc'}">${esc(item.modalityLabel)}</span>
              <span class="hub-row-sub">${esc(item.subTypeLabel)}</span>
            </div>
            <div class="hub-row-main">
              <div class="hub-row-title">${esc(item.title)} ${nextBadgeHtml}</div>
              <div class="hub-row-meta">${esc(item.patient)} · ${esc(item.region)} · ${esc(item.urgency)}</div>
            </div>
            <div class="hub-row-right">
              <span class="hub-row-score ${done ? 'done' : ''}">${esc(bestStr)}</span>
              <button type="button" class="btn-secondary hub-row-go">${isRM ? 'Ir a RM' : 'Ir a TC'} ${icon('arrowRight')}</button>
            </div>
          `;
          row.querySelector('.hub-row-go').addEventListener('click', (e) => {
            e.stopPropagation();
            this.audio.play('click');
            this.cb.onDispatchWorklistItem?.(item);
          });
          row.addEventListener('click', () => {
            this.audio.play('click');
            this.cb.onDispatchWorklistItem?.(item);
          });
          listEl.appendChild(row);
        }
      }
    }
  }

  showOrderModal(clinicalCase, save, difficulty = 'free') {
    this.hideAllPanels();
    this.root.querySelector('#ordUrgency').textContent = clinicalCase.urgency;
    this.root.querySelector('#ordTitle').textContent = `${clinicalCase.index}. ${clinicalCase.title}`;
    this.root.querySelector('#ordPatient').textContent = clinicalCase.patient;
    this.root.querySelector('#ordIndication').textContent = clinicalCase.indication;
    this.root.querySelector('#ordRegion').textContent = clinicalCase.regionLabel;
    this.root.querySelector('#ordLandmark').textContent = clinicalCase.landmarkLabel;

    // Tags de perfil del paciente y contraste en encabezado
    const tagsEl = this.root.querySelector('#ordPatientTags');
    const tagsHtml = [];
    if (clinicalCase.contrast?.required) {
      tagsHtml.push(`<span class="tag-clinical tag-contrast">${icon('syringe')} Contraste IV</span>`);
    }
    const som = SOMATOTYPE_META[clinicalCase.patientProfile?.somatotype];
    if (som) {
      tagsHtml.push(`<span class="tag-clinical ${esc(som.cls)}">${esc(som.label)}</span>`);
    }
    tagsEl.innerHTML = tagsHtml.join('');

    // Resumen de contraste / vía IV
    const contrastInfo = this.root.querySelector('#ordContrastInfo');
    if (clinicalCase.contrast?.required) {
      const ph = PHASE_LABELS[clinicalCase.contrast.phase] || clinicalCase.contrast.phase;
      const flow = clinicalCase.contrast.flowMlS ? `${clinicalCase.contrast.flowMlS} mL/s` : '';
      const vol = clinicalCase.contrast.volumeMl ? ` (${clinicalCase.contrast.volumeMl} mL)` : '';
      contrastInfo.textContent = `Requerido — Fase ${ph}${flow ? ` · ${flow}` : ''}${vol} · Vía IV instalada`;
    } else {
      contrastInfo.textContent = clinicalCase.patientProfile?.hasIVLine
        ? 'No requerido (estudio simple; vía IV presente por protocolo)'
        : 'Sin contraste IV (estudio simple)';
    }

    // Estadísticas de Guardia
    const shiftStatsEl = this.root.querySelector('#ordShiftStats');
    shiftStatsEl.innerHTML = `${icon('trophy')} Mejor racha: ${esc(save.data.bestStreak || 0)} · Guardias: ${esc(save.data.shiftRuns || 0)}`;

    // Selector de dificultad / guardia
    const diffGrid = this.root.querySelector('#ordDifficultyGrid');
    diffGrid.innerHTML = '';
    const modeKeys = DIFFICULTY_MODES ? Object.keys(DIFFICULTY_MODES) : ['free', 'residente', 'urgencia'];
    for (const mKey of modeKeys) {
      const info = getModeInfo(mKey);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.diff = mKey;
      btn.className = `diff-btn diff-${esc(mKey)}` + (mKey === difficulty ? ' active' : '');
      btn.innerHTML = `<strong>${info.short}</strong><span>${esc(info.desc)}</span>`;
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onSelectDifficulty?.(mKey);
      });
      diffGrid.appendChild(btn);
    }

    // Lista de 10 casos
    const completedCount = save.getCompletedCount ? save.getCompletedCount() : (save.data.completed?.length || 0);
    this.root.querySelector('#ordCasesTitle').textContent =
      `Protocolos disponibles (${CT_CASES.length} casos · Completados ${completedCount}/${CT_CASES.length}):`;

    const grid = this.root.querySelector('#ordCasesGrid');
    grid.innerHTML = '';
    for (const c of CT_CASES) {
      const best = save.getBest(c.id);
      const stars = best ? `${'⭐'.repeat(best.stars)} (${best.score})` : 'Sin completar';
      const badges = [];
      if (c.contrast?.required) badges.push(`<span class="mini-badge b-contrast" title="Requiere Contraste IV">${icon('syringe')}</span>`);
      const sMeta = SOMATOTYPE_META[c.patientProfile?.somatotype];
      if (sMeta && sMeta.miniCls) {
        badges.push(`<span class="mini-badge ${esc(sMeta.miniCls)}">${esc(sMeta.badge)}</span>`);
      }

      const regionShort = c.regionLabel ? c.regionLabel.split('(')[0].trim() : '';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'case-chip' + (c.id === clinicalCase.id ? ' active' : '');
      btn.innerHTML = `
        <div class="case-chip-top">
          <strong>${esc(c.index)}. ${esc(c.title)}</strong>
          <div class="case-chip-badges">${badges.join('')}</div>
        </div>
        <div class="case-chip-meta">
          <span>${esc(stars)}</span>
          <span>${esc(regionShort)}</span>
        </div>
      `;
      btn.addEventListener('click', () => {
        this.audio.play('click');
        this.cb.onSelectCase?.(c.id);
      });
      grid.appendChild(btn);
    }

    this.orderModal.classList.remove('hidden');
  }

  setActiveCamPreset(preset) {
    this.gantryPanel.querySelectorAll('[data-cam]').forEach((b) => {
      b.classList.toggle('active', b.dataset.cam === preset);
    });
  }

  setGantryTransparentUI(isTransparent) {
    const btn = this.gantryPanel.querySelector('#btnToggleGantryVis');
    if (!btn) return;
    btn.classList.toggle('active', !!isTransparent);
    btn.innerHTML = `${icon('eye')} ${isTransparent ? 'Transp.: ON' : 'Escáner'}`;
  }

  showGantryPanel(clinicalCase, state) {
    this.hideAllPanels();
    this.gantryPanel.querySelector('#ganCaseTitle').textContent = `${clinicalCase.index}. ${clinicalCase.title}`;
    const metaParts = [esc(clinicalCase.patient)];
    const som = SOMATOTYPE_META[clinicalCase.patientProfile?.somatotype];
    if (som) metaParts.push(esc(som.label));
    if (clinicalCase.patientProfile?.hasIVLine) metaParts.push(`${icon('syringe')} Vía IV`);
    this.gantryPanel.querySelector('#ganPatientMeta').innerHTML = metaParts.join(' · ');
    this.gantryPanel.querySelector('#ganHint').innerHTML = `${icon('spark')} ${esc(clinicalCase.hintText)}`;
    this.syncGantryControls(state);
    this.gantryPanel.classList.remove('hidden');
  }

  syncGantryControls(state) {
    this.gantryPanel.querySelectorAll('[data-orient]').forEach((b) => b.classList.toggle('active', b.dataset.orient === state.orientation));
    this.gantryPanel.querySelectorAll('[data-arms]').forEach((b) => b.classList.toggle('active', b.dataset.arms === state.arms));
    this.gantryPanel.querySelectorAll('[data-acc]').forEach((b) => b.classList.toggle('active', b.dataset.acc === state.accessory));

    const lBtn = this.gantryPanel.querySelector('#btnToggleLasers');
    lBtn.innerHTML = `${icon('laser')} ${state.lasersOn ? 'Láseres: ON' : 'Láseres: OFF'}`;
    lBtn.classList.toggle('active', state.lasersOn);

    const gBtn = this.gantryPanel.querySelector('#btnToggleGuides');
    gBtn.innerHTML = `${icon('target')} ${state.guidesVisible ? 'Guías: ON' : 'Guías: OFF'}`;
    gBtn.classList.toggle('active', state.guidesVisible);

    this.gantryPanel.querySelector('#rngTableY').value = String(state.tableYCm);
    this.gantryPanel.querySelector('#valYCm').textContent = `${state.tableYCm} cm`;
    this.gantryPanel.querySelector('#rngTableZ').value = String(state.tableZCm);
    this.gantryPanel.querySelector('#valZCm').textContent = `${state.tableZCm} cm`;
    this.gantryPanel.querySelector('#rngTilt').value = String(state.tiltDeg);
    this.gantryPanel.querySelector('#valTilt').textContent = `${state.tiltDeg}°`;

    const zBtn = this.gantryPanel.querySelector('#btnZeroTable');
    zBtn.innerHTML = state.zeroed ? `${icon('check')} Cero Fijado` : `${icon('target')} Fijar Cero (Zero)`;
    zBtn.classList.toggle('active', state.zeroed);
  }

  showConsoleModal(clinicalCase, state, hasPositioned, doseMetrics) {
    this.hideAllPanels();
    this.consoleModal.querySelector('#conTitle').textContent = `Consola TC — ${clinicalCase.title}`;
    this.consoleModal.querySelector('#conSummary').textContent =
      `Posición actual: ${state.orientation} · Brazos: ${state.arms === 'up' ? 'Arriba' : 'Abajo'} · Y=${state.tableYCm} cm · Z=${state.tableZCm} cm · Tilt=${state.tiltDeg}°`;
    this.consoleModal.querySelector('#conWarn').classList.toggle('hidden', hasPositioned);
    this.syncConsoleAll(clinicalCase, state, doseMetrics);
    this.consoleModal.classList.remove('hidden');
  }

  syncConsoleAll(clinicalCase, state, doseMetrics) {
    const conBadge = this.consoleModal.querySelector('#conDatasetBadge');
    if (conBadge && clinicalCase) {
      const ds = getCTDatasetInfo(clinicalCase.id);
      conBadge.innerHTML = `${icon('database')} ${esc(ds.badge)}`;
      conBadge.title = `${ds.source} (${ds.license})`;
    }
    this.syncConsoleScout(clinicalCase, state);
    this.syncConsoleTech(clinicalCase, state, doseMetrics);
  }

  syncConsoleTech(clinicalCase, state, doseMetrics) {
    const kV = state.kV ?? 120;
    const mAs = state.mAs ?? 180;
    const pitch = state.pitch ?? 1.0;
    const contrastEnabled = !!state.contrastEnabled;
    const contrastPhase = state.contrastPhase || 'none';
    const contrastFlow = state.contrastFlow ?? 3.5;

    // kV buttons
    this.consoleModal.querySelectorAll('[data-kv]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.kv) === kV);
    });

    // mAs & Pitch sliders
    this.consoleModal.querySelector('#rngMas').value = String(mAs);
    this.consoleModal.querySelector('#valMas').textContent = `${mAs} mAs`;
    this.consoleModal.querySelector('#rngPitch').value = String(pitch);
    this.consoleModal.querySelector('#valPitch').textContent = pitch.toFixed(2);

    // Patient IV line indicator
    const hasIV = !!clinicalCase.patientProfile?.hasIVLine;
    const ivBadge = this.consoleModal.querySelector('#conIvLineBadge');
    ivBadge.innerHTML = hasIV ? `${icon('check')} Vía IV permeable` : 'Sin vía IV';
    ivBadge.className = `iv-line-pill ${hasIV ? 'has-iv' : 'no-iv'}`;

    // Contrast toggle + phase + flow
    const cBtn = this.consoleModal.querySelector('#btnToggleContrast');
    cBtn.innerHTML = `${icon('syringe')} ${contrastEnabled ? 'Contraste IV: ON' : 'Contraste IV: OFF'}`;
    cBtn.classList.toggle('contrast-on', contrastEnabled);

    this.consoleModal.querySelectorAll('[data-phase]').forEach((b) => {
      b.classList.toggle('active', b.dataset.phase === contrastPhase);
    });

    const flowGrp = this.consoleModal.querySelector('#conFlowGroup');
    flowGrp.classList.toggle('ctrl-disabled', !contrastEnabled);
    this.consoleModal.querySelector('#rngContrastFlow').value = String(contrastFlow);
    this.consoleModal.querySelector('#valContrastFlow').textContent = `${contrastFlow.toFixed(1)} mL/s`;

    // Fire button & confirm banner
    const confirmBtn = this.consoleModal.querySelector('#btnConfirmPlan');
    const fireBtn = this.consoleModal.querySelector('#btnFireRX');
    const readyBanner = this.consoleModal.querySelector('#conReadyBanner');
    const lmBtn = this.consoleModal.querySelector('#btnToggleScoutLandmarks');

    lmBtn.classList.toggle('active', !!state.showScoutLandmarks);
    lmBtn.innerHTML = `${icon('eye')} ${state.showScoutLandmarks ? 'Hitos: ON' : 'Hitos Anatómicos'}`;

    confirmBtn.classList.toggle('active', !!state.planConfirmed);
    confirmBtn.innerHTML = state.planConfirmed
      ? `${icon('check')} PLAN CONFIRMADO`
      : `2. ${icon('check')} CONFIRMAR PLAN`;

    fireBtn.classList.toggle('btn-scan-ready', !!state.planConfirmed);
    fireBtn.innerHTML = contrastEnabled
      ? `3. ${icon('syringe')} ${icon('ct')} SCAN / INYECTAR RX`
      : `3. ${icon('ct')} SCAN / DISPARAR RX`;

    if (!state.scoutAcquired) {
      readyBanner.textContent = '1. Adquiere el Topograma y ajusta la caja amarilla sobre el paciente';
      readyBanner.className = 'scan-ready-banner';
    } else if (!state.planConfirmed) {
      readyBanner.textContent = '2. Arrastra la caja amarilla (Inicio/Fin, DFOV, Tilt) y pulsa CONFIRMAR PLAN';
      readyBanner.className = 'scan-ready-banner pending';
    } else {
      readyBanner.innerHTML = `${icon('check')} Esperando inicio de barrido — Presiona 3. SCAN / DISPARAR RX`;
      readyBanner.className = 'scan-ready-banner ready';
    }

    // Live Dose Telemetry via computeDoseMetrics
    const dm = doseMetrics || (typeof computeDoseMetrics === 'function' ? computeDoseMetrics(state, clinicalCase) : null);
    this._renderDoseElements(dm, {
      ctdiEl: this.consoleModal.querySelector('#doseCtdi'),
      dlpEl: this.consoleModal.querySelector('#doseDlp'),
      msvEl: this.consoleModal.querySelector('#doseMsv'),
      alaraEl: this.consoleModal.querySelector('#doseAlaraPill'),
    });
  }

  _renderDoseElements(dm, { ctdiEl, dlpEl, msvEl, alaraEl }) {
    if (!dm) {
      if (ctdiEl) ctdiEl.textContent = '— mGy';
      if (dlpEl) dlpEl.textContent = '— mGy·cm';
      if (msvEl) msvEl.textContent = '— mSv';
      if (alaraEl) {
        alaraEl.textContent = 'ALARA';
        alaraEl.className = 'alara-pill alara-ok';
      }
      return;
    }
    if (ctdiEl) ctdiEl.textContent = `${formatNum(dm.ctdiVol, 1)} mGy`;
    if (dlpEl) dlpEl.textContent = `${formatNum(dm.dlp, 0)} mGy·cm`;
    if (msvEl) msvEl.textContent = `${formatNum(dm.effectiveMSv, 2)} mSv`;
    if (alaraEl) {
      const status = dm.alaraStatus === 'danger' ? 'danger' : dm.alaraStatus === 'warn' ? 'warn' : 'ok';
      alaraEl.textContent = dm.alaraLabel || (status === 'ok' ? 'ALARA Óptimo' : status === 'warn' ? 'Dosis Elevada' : 'Alerta ALARA');
      alaraEl.className = `alara-pill alara-${status}`;
    }
  }

  _renderScoutCanvasesOnly(clinicalCase, state) {
    if (!this.consoleModal || !clinicalCase || !state?.scoutAcquired) return;
    const views = clinicalCase.scoutViews || ['LAT', 'AP'];
    const showAP = views.includes('AP');
    const cLAT = this.consoleModal.querySelector('#scoutCanvasLAT');
    const cAP = this.consoleModal.querySelector('#scoutCanvasAP');
    const scoutOpts = { syncZCm: this._hoverSyncZCm };
    if (cLAT) renderScout(cLAT, clinicalCase, state, 'LAT', scoutOpts);
    if (showAP && cAP) renderScout(cAP, clinicalCase, state, 'AP', scoutOpts);
  }

  syncConsoleScout(clinicalCase, state) {
    this._lastScoutCase = clinicalCase;
    this._lastScoutState = state;

    const zMin = clinicalCase?.scoutCrop?.zMin ?? -82;
    const zMax = clinicalCase?.scoutCrop?.zMax ?? 60;
    const rStartEl = this.consoleModal.querySelector('#rngRangeStart');
    const rEndEl = this.consoleModal.querySelector('#rngRangeEnd');
    rStartEl.min = String(zMin); rStartEl.max = String(zMax);
    rEndEl.min = String(zMin); rEndEl.max = String(zMax);
    rStartEl.value = String(state.rangeStart);
    rEndEl.value = String(state.rangeEnd);

    this.consoleModal.querySelector('#valRangeStart').textContent = `${state.rangeStart} cm`;
    this.consoleModal.querySelector('#valRangeEnd').textContent = `${state.rangeEnd} cm`;

    const sfovMm = Math.max(240, Math.min(500, Number(state.sfovMm) || 400));
    const fovMm = Math.min(sfovMm, Math.round(state.fovMm || clinicalCase?.planTarget?.fovMm || 240));
    const sliceMm = Number(state.sliceMm) || 5.0;
    const tiltDeg = Number(state.tiltDeg) || 0;
    const scanMode = state.scanMode || 'Helical';
    const rangeMm = Math.max(10, Math.round(Math.abs(state.rangeEnd - state.rangeStart) * 10));
    const sliceCount = Math.max(1, Math.round(rangeMm / sliceMm));
    const maxOffMm = getScoutMaxOffsetMm(sfovMm, fovMm);
    const centerXMm = clampScoutOffsetMm(state.fovCenterXMm ?? 0, sfovMm, fovMm);
    const centerYMm = clampScoutOffsetMm(state.fovCenterYMm ?? 0, sfovMm, fovMm);
    const fmtOffset = (v) => `${v > 0 ? '+' : ''}${v} mm`;

    const fovSlider = this.consoleModal.querySelector('#rngFovMm');
    fovSlider.max = String(sfovMm);
    fovSlider.value = String(fovMm);
    this.consoleModal.querySelector('#valFovMm').textContent = `${fovMm} mm`;
    this.consoleModal.querySelector('#rngPlanTilt').value = String(tiltDeg);
    this.consoleModal.querySelector('#valPlanTilt').textContent = `${tiltDeg}°`;
    this.consoleModal.querySelector('#conSeriesSummary').textContent = `SFOV ${sfovMm} · Rango ${rangeMm} mm · ${sliceCount} cortes`;

    const valCenterX = this.consoleModal.querySelector('#valCenterXMm');
    const valCenterY = this.consoleModal.querySelector('#valCenterYMm');
    if (valCenterX) valCenterX.textContent = fmtOffset(centerXMm);
    if (valCenterY) valCenterY.textContent = fmtOffset(centerYMm);
    this.consoleModal.querySelectorAll('[data-nudge="centerX"], [data-nudge="centerY"]').forEach((btn) => {
      btn.disabled = maxOffMm <= 0;
    });

    this.consoleModal.querySelectorAll('[data-sfov]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.sfov) === sfovMm);
    });
    this.consoleModal.querySelectorAll('[data-scanmode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.scanmode === scanMode);
    });
    this.consoleModal.querySelectorAll('[data-slice]').forEach((b) => {
      b.classList.toggle('active', Math.abs(Number(b.dataset.slice) - sliceMm) < 0.05);
    });

    const views = clinicalCase?.scoutViews || ['LAT', 'AP'];
    const showAP = views.includes('AP');
    const scoutBox = this.consoleModal.querySelector('.scout-box');
    const cLAT = this.consoleModal.querySelector('#scoutCanvasLAT');
    const cAP = this.consoleModal.querySelector('#scoutCanvasAP');
    const btnAp = this.consoleModal.querySelector('#btnLoadScoutAp');

    scoutBox.classList.toggle('single-scout', !showAP);
    cAP.classList.toggle('hidden', !showAP);
    if (btnAp) btnAp.classList.toggle('hidden', !showAP);

    if (state.scoutAcquired) {
      this._renderScoutCanvasesOnly(clinicalCase, state);
    } else {
      const placeholders = showAP
        ? [[cLAT, 'SCANOGRAM LAT (Pulsa 1. Adquirir)'], [cAP, 'SCANOGRAM AP (Pulsa 1. Adquirir)']]
        : [[cLAT, 'SCANOGRAM LAT (Pulsa 1. Adquirir)']];
      for (const [cv, lbl] of placeholders) {
        const g = cv.getContext('2d');
        g.fillStyle = '#030710';
        g.fillRect(0, 0, cv.width, cv.height);
        g.strokeStyle = 'rgba(56, 189, 248, 0.12)';
        g.strokeRect(4, 4, cv.width - 8, cv.height - 8);
        g.fillStyle = '#64748b';
        g.font = 'bold 12px monospace';
        g.textAlign = 'center';
        g.fillText(lbl, cv.width / 2, cv.height / 2);
        g.textAlign = 'left';
      }
    }
  }

  showResultsModal(clinicalCase, evalResult, isNewRecord, { timedOut = false, difficulty = 'free', streak = 0, bestStreak = 0 } = {}) {
    this.hideAllPanels();
    this._lastCTResultData = { clinicalCase, evalResult };
    this.resultsModal.querySelector('#resStars').textContent = '⭐'.repeat(evalResult.stars) + '☆'.repeat(3 - evalResult.stars);

    const titleEl = this.resultsModal.querySelector('#resTitle');
    if (timedOut) {
      titleEl.innerHTML = `${icon('timer')} Tiempo de Guardia Agotado — Estudio Evaluado`;
    } else if (evalResult.score >= 850) {
      titleEl.textContent = '¡Posicionamiento y Técnica Clínica Excelentes!';
    } else if (evalResult.score >= 620) {
      titleEl.textContent = 'Estudio Aceptable con Observaciones';
    } else {
      titleEl.textContent = 'Requiere Corrección de Posicionamiento / Técnica';
    }

    const dosePctTxt = Number.isFinite(evalResult.doseImpactPct) && evalResult.doseImpactPct !== 0
      ? ` · Dosis ${evalResult.doseImpactPct > 0 ? '+' : ''}${Math.round(evalResult.doseImpactPct)}%`
      : '';
    this.resultsModal.querySelector('#resScoreLine').innerHTML =
      `Puntuación: ${esc(evalResult.score)}/1000${isNewRecord ? ` · ${icon('trophy')} ¡NUEVO RÉCORD!` : ''} · +${esc(evalResult.coinsEarned)} 🪙 · +${esc(evalResult.xpEarned)} XP${esc(dosePctTxt)}`;

    // Strip de racha en modo Guardia
    const streakStrip = this.resultsModal.querySelector('#resStreakStrip');
    if (difficulty !== 'free') {
      const mInfo = getModeInfo(difficulty);
      streakStrip.classList.remove('hidden');
      streakStrip.innerHTML = `
        <span>${mInfo.short}</span>
        <span>${icon('spark')} Racha actual: <strong>${esc(streak)}</strong> · ${icon('trophy')} Mejor racha: <strong>${esc(bestStreak)}</strong></span>
      `;
    } else {
      streakStrip.classList.add('hidden');
    }

    // Strip de resumen de dosis (CTDIvol, DLP, mSv, ALARA)
    this._renderDoseElements(evalResult.doseMetrics, {
      ctdiEl: this.resultsModal.querySelector('#resCtdi'),
      dlpEl: this.resultsModal.querySelector('#resDlp'),
      msvEl: this.resultsModal.querySelector('#resMsv'),
      alaraEl: this.resultsModal.querySelector('#resAlaraPill'),
    });

    renderAxialResult(this.resultsModal.querySelector('#resAcquiredCanvas'), clinicalCase, evalResult, false);
    renderAxialResult(this.resultsModal.querySelector('#resIdealCanvas'), clinicalCase, evalResult, true);

    const list = this.resultsModal.querySelector('#resFeedbackList');
    list.innerHTML = (evalResult.items || []).map((it) => `
      <div class="fb-item ${it.ok ? 'ok' : 'warn'}">
        <span>${icon(it.ok ? 'check' : 'alert')}</span>
        <div><strong>${esc(it.label)}</strong><p>${esc(it.detail)}</p></div>
      </div>
    `).join('');

    this.resultsModal.classList.remove('hidden');
  }

  refreshCTResultsCanvases() {
    if (!this.resultsModal || this.resultsModal.classList.contains('hidden') || !this._lastCTResultData) {
      return;
    }
    const { clinicalCase, evalResult } = this._lastCTResultData;
    renderAxialResult(this.resultsModal.querySelector('#resAcquiredCanvas'), clinicalCase, evalResult, false);
    renderAxialResult(this.resultsModal.querySelector('#resIdealCanvas'), clinicalCase, evalResult, true);
  }

  setMRICamPreset(preset) {
    this.mriGantryPanel.querySelectorAll('[data-mri-cam]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mriCam === preset);
    });
  }

  setMagnetTransparentUI(isTransparent) {
    const btn = this.mriGantryPanel.querySelector('#btnToggleMagnetVis');
    if (!btn) return;
    btn.classList.toggle('active', !!isTransparent);
    btn.innerHTML = `${icon('eye')} ${isTransparent ? 'Transp.: ON' : 'Imán'}`;
  }

  showMRIGantryPanel(mriCase, mriState) {
    this.hideAllPanels();
    this.syncMRIGantryControls(mriCase, mriState);
    this.mriGantryPanel.classList.remove('hidden');
  }

  syncMRIGantryControls(mriCase, mriState) {
    if (!this.mriGantryPanel || !mriCase || !mriState) return;
    this.mriGantryPanel.querySelector('#mriGanCaseTitle').textContent = mriCase.title;
    this.mriGantryPanel.querySelector('#mriGanPatientMeta').textContent = `${mriCase.patient} · ${mriCase.urgency}`;
    this.mriGantryPanel.querySelector('#mriGanCaseCounter').textContent = `Caso ${mriCase.index}/${MRI_CASES.length}`;
    this.mriGantryPanel.querySelector('#mriGanSeqBadge').textContent = mriCase.sequence;
    this.mriGantryPanel.querySelector('#mriGanHint').innerHTML =
      `<b>Hito láser:</b> ${esc(mriCase.landmarkLabel)}<br><span>${esc(mriCase.indication)}</span>`;

    // Antenas RF
    this.mriGantryPanel.querySelectorAll('[data-mri-gcoil]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mriGcoil === mriState.activeCoil);
    });

    // Sub-configuración / lateralidad dinámica de la bobina activa (memoizada por activeCoil)
    const cfgRow = this.mriGantryPanel.querySelector('#mriCoilConfigRow');
    const activeCoilId = mriState.activeCoil ?? null;
    if (this._lastMRICoilConfigId !== activeCoilId) {
      this._lastMRICoilConfigId = activeCoilId;
      const coilObj = MRI_COIL_CATALOG.find((c) => c.id === activeCoilId);
      const configs = coilObj?.configs || [];
      if (configs.length > 0) {
        cfgRow.classList.remove('hidden');
        cfgRow.innerHTML = configs.map((cf) => `
          <button type="button" class="seg-btn${mriState.coilConfig === cf.id ? ' active' : ''}" data-mri-cfg="${esc(cf.id)}">${esc(cf.label)}</button>
        `).join('');
        cfgRow.querySelectorAll('[data-mri-cfg]').forEach((b) => {
          b.addEventListener('click', () => {
            this.audio.play('click');
            this.cb.onMRIPosChange?.({ coilConfig: b.dataset.mriCfg });
          });
        });
      } else {
        cfgRow.classList.add('hidden');
        cfgRow.innerHTML = '';
      }
    } else {
      cfgRow.querySelectorAll('[data-mri-cfg]').forEach((b) => {
        b.classList.toggle('active', b.dataset.mriCfg === mriState.coilConfig);
      });
    }

    this.mriGantryPanel.querySelectorAll('[data-mri-entry]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mriEntry === mriState.entry);
    });
    this.mriGantryPanel.querySelectorAll('[data-mri-posture]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mriPosture === mriState.posture);
    });
    this.mriGantryPanel.querySelectorAll('[data-mri-arms]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mriArms === mriState.arms);
    });

    const padsBtn = this.mriGantryPanel.querySelector('#btnMriRfPads');
    padsBtn.classList.toggle('active', !!mriState.rfPads);
    padsBtn.innerHTML = `${icon('shield')} ${mriState.rfPads ? 'Almohadillas RF: ON' : 'Almohadillas RF: OFF'}`;

    const earBtn = this.mriGantryPanel.querySelector('#btnMriEarProt');
    earBtn.classList.toggle('active', !!mriState.earProtection);
    earBtn.innerHTML = `${icon('headphones')} ${mriState.earProtection ? 'Auditiva: ON' : 'Auditiva: OFF'}`;

    const lasBtn = this.mriGantryPanel.querySelector('#btnMriLasers');
    lasBtn.classList.toggle('active', !!mriState.lasersOn);
    lasBtn.innerHTML = `${icon('laser')} ${mriState.lasersOn ? 'Láseres: ON' : 'Láseres: OFF'}`;

    const guiBtn = this.mriGantryPanel.querySelector('#btnMriGuides');
    guiBtn.classList.toggle('active', !!mriState.guidesVisible);
    guiBtn.innerHTML = `${icon('target')} ${mriState.guidesVisible ? 'Guías: ON' : 'Guías: OFF'}`;

    this.mriGantryPanel.querySelector('#rngMriZ').value = String(mriState.tableZCm ?? 0);
    this.mriGantryPanel.querySelector('#valMriZ').textContent = `${mriState.tableZCm ?? 0} cm${mriState.inIsocenter ? ' · ISO B0' : ''}`;
    this.mriGantryPanel.querySelector('#rngMriX').value = String(mriState.tableXMm ?? 0);
    this.mriGantryPanel.querySelector('#valMriX').textContent = `${mriState.tableXMm ?? 0} mm`;

    const anatLbl = getLaserAnatomicalRegion(mriState.tableZCm, mriState.entry, mriState.arms);
    this.mriGantryPanel.querySelector('#mriLaserReadout').textContent = anatLbl;
    const safeBadge = this.mriGantryPanel.querySelector('#mriSafetyBadge');
    const safeOk = !!mriState.rfPads && !!mriState.earProtection;
    safeBadge.className = `mri-safety-pill ${safeOk ? 'ok' : 'warn'}`;
    safeBadge.innerHTML = safeOk ? `${icon('shield')} Bioseguridad OK` : `${icon('alert')} Riesgo Bucle RF`;
  }

  showMRIResultsModal(mriCase, evalRes) {
    this.hideAllPanels();
    this._lastMRIPosiCoilCase = mriCase;
    this.mriResultsModal.querySelector('#mriResStars').textContent =
      '⭐'.repeat(evalRes.stars) + '☆'.repeat(3 - evalRes.stars);
    this.mriResultsModal.querySelector('#mriResTitle').textContent =
      evalRes.score >= 840 ? '¡Posicionamiento RM 3.0T Excelente!'
        : evalRes.score >= 620 ? 'Posicionamiento RM Aceptable'
          : 'Requiere Ajustes de Bobina / Isocentro';
    this.mriResultsModal.querySelector('#mriResScoreLine').textContent =
      `${mriCase.title} · Puntuación: ${evalRes.score}/1000 · +${evalRes.coinsEarned} 🪙 · +${evalRes.xpEarned} XP`;

    const ref = getPosiCoilReferenceInfo(mriCase?.id);
    const linkedId = getLinkedPlanCaseId(mriCase?.id);
    const linkedPlan = MRI_PLAN_CASES.find((p) => p.id === linkedId) || MRI_PLAN_CASES[0];

    renderPosiCoilReferencePreview(this.mriResultsModal.querySelector('#mriResRefCanvas'), mriCase);
    const refTitleEl = this.mriResultsModal.querySelector('#mriResRefTitle');
    if (refTitleEl) refTitleEl.textContent = ref.previewLabel;
    const refSrcEl = this.mriResultsModal.querySelector('#mriResRefSource');
    if (refSrcEl) refSrcEl.innerHTML = `${icon('database')} Base real · ${esc(ref.source)} (${esc(ref.license)})`;
    const refLinkedEl = this.mriResultsModal.querySelector('#mriResRefLinked');
    if (refLinkedEl) refLinkedEl.textContent = `Protocolo vinculado: ${linkedPlan.title}`;

    const continueBtn = this.mriResultsModal.querySelector('#btnMriResContinuePlan');
    if (continueBtn) {
      continueBtn.innerHTML = `${icon('brain')} Paso 2: Planificar ${esc(linkedPlan.anatomyLabel || 'RM')} ${icon('arrowRight')}`;
    }

    const list = this.mriResultsModal.querySelector('#mriResFeedbackList');
    list.innerHTML = (evalRes.items || []).map((it) => `
      <div class="fb-item ${it.ok ? 'ok' : 'warn'}">
        <span>${icon(it.ok ? 'check' : 'alert')}</span>
        <div><strong>${esc(it.label)}</strong><p>${esc(it.detail)}</p></div>
      </div>
    `).join('');

    this.mriResultsModal.classList.remove('hidden');
  }

  refreshPosiCoilReferenceCanvas() {
    if (!this.mriResultsModal || this.mriResultsModal.classList.contains('hidden') || !this._lastMRIPosiCoilCase) {
      return;
    }
    renderPosiCoilReferencePreview(
      this.mriResultsModal.querySelector('#mriResRefCanvas'),
      this._lastMRIPosiCoilCase
    );
  }

  showMRIPlannerModal(planCase, planState) {
    this.hideAllPanels();
    this._mriActiveDrag = null;
    this._mriHoverPart = null;
    this._mriDragBadge = null;
    this.syncMRIPlanner(planCase, planState);
    this.mriConsoleModal.classList.remove('hidden');
  }

  _renderMRIPlannerCanvasesOnly(planCase, planState) {
    if (!this.mriConsoleModal || !planCase || !planState) return;
    const planes = [
      { key: 'SAG', canvasSel: '#mriCanvasSag' },
      { key: 'COR', canvasSel: '#mriCanvasCor' },
      { key: 'AX', canvasSel: '#mriCanvasAx' },
    ];
    for (const p of planes) {
      const cv = this.mriConsoleModal.querySelector(p.canvasSel);
      if (!cv) continue;
      const opts = {
        syncNorm: this._mriPlanHoverNorm,
        hoverPart: this._mriHoverPart?.plane === p.key ? this._mriHoverPart.part : null,
        activePart: this._mriActiveDrag?.plane === p.key ? this._mriActiveDrag.part : null,
        dragBadge: this._mriDragBadge?.plane === p.key ? this._mriDragBadge.text : null,
      };
      renderTriplanarLocalizer(cv, p.key, planCase, planState, opts);
    }
  }

  syncMRIPlanner(planCase, planState) {
    if (!this.mriConsoleModal || !planCase || !planState) return;
    this._lastMRIPlanCase = planCase;
    this._lastMRIPlanState = planState;

    const cov = computeCoverageMm(planState);
    this.mriConsoleModal.querySelector('#mriPlanCaseTitle').textContent = planCase.title;
    this.mriConsoleModal.querySelector('#mriPlanCasePatient').textContent = `${planCase.patient} · ${planCase.urgency}`;
    this.mriConsoleModal.querySelector('#mriPlanCaseCounter').textContent = `Caso ${planCase.index}/${MRI_PLAN_CASES.length}`;
    this.mriConsoleModal.querySelector('#mriPlanPlaneBadge').textContent = `PLANO ${planState.planeMode}`;
    const anatBadge = this.mriConsoleModal.querySelector('#mriPlanAnatomyBadge');
    if (anatBadge) {
      anatBadge.textContent = planCase.anatomyLabel || 'ENCÉFALO';
    }
    const mriDsBadge = this.mriConsoleModal.querySelector('#mriDatasetBadge');
    if (mriDsBadge) {
      const ds = getMRIDatasetInfo(planCase, planState.sequenceType);
      mriDsBadge.innerHTML = `${icon('database')} ${esc(ds.badge)}`;
      mriDsBadge.title = `${ds.localizerSource} · ${ds.resultSource} (${ds.license})`;
    }
    this.mriConsoleModal.querySelector('#mriPlanHintStrip').innerHTML =
      `<b>Meta geométrica:</b> ${esc(planCase.targetHint)}`;

    this.mriConsoleModal.querySelector('#mriGeoFovX').textContent = `${planState.fovXMm} mm`;
    this.mriConsoleModal.querySelector('#mriGeoFovY').textContent = `${planState.fovYMm} mm`;
    this.mriConsoleModal.querySelector('#mriGeoSlices').textContent = `${planState.slicesCount} (${cov}mm)`;
    this.mriConsoleModal.querySelector('#mriGeoThick').textContent = `${Number(planState.sliceMm).toFixed(1)} mm`;
    this.mriConsoleModal.querySelector('#mriGeoGap').textContent = `${Number(planState.sliceGapMm).toFixed(1)} mm`;

    const lmBtn = this.mriConsoleModal.querySelector('#btnMriPlanLandmarks');
    lmBtn.classList.toggle('active', !!planState.showLandmarks);
    lmBtn.innerHTML = `${icon('eye')} ${planState.showLandmarks ? 'Ocultar Referencias' : 'Mostrar Referencias Guía'}`;

    this.mriConsoleModal.querySelectorAll('[data-mri-plane]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mriPlane === planState.planeMode);
    });
    this.mriConsoleModal.querySelectorAll('[data-mri-phase]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mriPhase === planState.phaseAxis);
    });
    this.mriConsoleModal.querySelectorAll('[data-mri-seq]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mriSeq === planState.sequenceType);
    });

    const setVal = (rngSel, valSel, val, suffix = '') => {
      const el = this.mriConsoleModal.querySelector(rngSel);
      if (el) el.value = String(val);
      const out = this.mriConsoleModal.querySelector(valSel);
      if (out) out.textContent = `${val}${suffix}`;
    };
    setVal('#rngMriSagAng', '#valMriSagAng', planState.sagAngleDeg ?? 0, '°');
    setVal('#rngMriCorAng', '#valMriCorAng', planState.corAngleDeg ?? 0, '°');
    setVal('#rngMriAxAng', '#valMriAxAng', planState.axAngleDeg ?? 0, '°');
    setVal('#rngMriSlices', '#valMriSlices', planState.slicesCount ?? 20, '');
    setVal('#rngMriFovX', '#valMriFovX', planState.fovXMm ?? 220, ' mm');
    setVal('#rngMriFovY', '#valMriFovY', planState.fovYMm ?? 200, ' mm');
    setVal('#rngMriThick', '#valMriThick', Number(planState.sliceMm ?? 4).toFixed(1), ' mm');
    setVal('#rngMriGap', '#valMriGap', Number(planState.sliceGapMm ?? 0.8).toFixed(1), ' mm');
    setVal('#rngMriWlWidth', '#valMriWlWidth', planState.windowWidth ?? DEFAULT_WINDOW_WIDTH, '');
    setVal('#rngMriWlLevel', '#valMriWlLevel', planState.windowLevel ?? DEFAULT_WINDOW_LEVEL, '');

    let anyCustomImg = false;
    const planes = ['SAG', 'COR', 'AX'];
    for (const key of planes) {
      const sliceIdx = Math.max(
        1,
        Math.min(LOCALIZER_SLICE_COUNT, Math.round(Number(planState.localizerSlices?.[key] ?? LOCALIZER_SLICE_CENTER)))
      );
      const rng = this.mriConsoleModal.querySelector(`[data-mri-slice-rng="${key}"]`);
      if (rng) rng.value = String(sliceIdx);
      const lbl = this.mriConsoleModal.querySelector(`[data-mri-slice-val="${key}"]`);
      if (lbl) lbl.textContent = `${sliceIdx}/${LOCALIZER_SLICE_COUNT}`;

      const hasImg = hasCustomMRIPlaneImage(key);
      if (hasImg) anyCustomImg = true;
      const clrBtn = this.mriConsoleModal.querySelector(`[data-mri-clear="${key}"]`);
      if (clrBtn) clrBtn.classList.toggle('hidden', !hasImg);
      const boxEl = this.mriConsoleModal.querySelector(`[data-tri-box="${key}"]`);
      if (boxEl) boxEl.classList.toggle('has-custom-img', hasImg);
    }

    this._renderMRIPlannerCanvasesOnly(planCase, planState);

    const clearAllBtn = this.mriConsoleModal.querySelector('#btnMriClearAllImgs');
    if (clearAllBtn) clearAllBtn.classList.toggle('hidden', !anyCustomImg);
  }

  showMRIPlanResultsModal(planCase, planState, evalRes) {
    this.hideAllPanels();
    this._lastMRIPlanResultData = { planCase, planState, evalRes };
    this.mriPlanResultsModal.querySelector('#mriPlanResStars').textContent =
      '⭐'.repeat(evalRes.stars) + '☆'.repeat(3 - evalRes.stars);
    this.mriPlanResultsModal.querySelector('#mriPlanResTitle').textContent =
      evalRes.score >= 840 ? '¡Planificación Triplanar RM Excelente!'
        : evalRes.score >= 620 ? 'Planificación RM Aceptable'
          : 'Requiere Ajuste de Angulación / Cobertura';
    this.mriPlanResultsModal.querySelector('#mriPlanResScoreLine').textContent =
      `${planCase.title} · Puntuación: ${evalRes.score}/1000 · +${evalRes.coinsEarned} 🪙 · +${evalRes.xpEarned} XP`;

    renderMRIResultSlice(this.mriPlanResultsModal.querySelector('#mriPlanResAcqCanvas'), planCase, planState, evalRes, false);
    renderMRIResultSlice(this.mriPlanResultsModal.querySelector('#mriPlanResIdealCanvas'), planCase, planState, evalRes, true);

    const list = this.mriPlanResultsModal.querySelector('#mriPlanResFeedbackList');
    list.innerHTML = (evalRes.items || []).map((it) => `
      <div class="fb-item ${it.ok ? 'ok' : 'warn'}">
        <span>${icon(it.ok ? 'check' : 'alert')}</span>
        <div><strong>${esc(it.label)}</strong><p>${esc(it.detail)}</p></div>
      </div>
    `).join('');

    this.mriPlanResultsModal.classList.remove('hidden');
  }

  refreshMRIPlanResultsCanvases() {
    if (!this.mriPlanResultsModal || this.mriPlanResultsModal.classList.contains('hidden') || !this._lastMRIPlanResultData) {
      return;
    }
    const { planCase, planState, evalRes } = this._lastMRIPlanResultData;
    renderMRIResultSlice(this.mriPlanResultsModal.querySelector('#mriPlanResAcqCanvas'), planCase, planState, evalRes, false);
    renderMRIResultSlice(this.mriPlanResultsModal.querySelector('#mriPlanResIdealCanvas'), planCase, planState, evalRes, true);
  }
}
