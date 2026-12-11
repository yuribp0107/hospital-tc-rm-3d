// TCHUD.js — Interfaz clínica aislada de Mundo TC (Tomografía Computarizada)
import { BaseHUD, esc } from '../../../shared/ui/BaseHUD.js';
import { icon } from '../../../shared/ui/icons.js';
import {
  CT_CASES,
  ORIENTATIONS,
  ACCESSORIES,
  DIFFICULTY_MODES,
  SFOV_OPTIONS,
  computeDoseMetrics,
} from '../sim/CTCases.js';
import { CT_ATTRIBUTIONS, getCTDatasetInfo } from '../sim/CTDatasets.js';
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

const KV_OPTIONS = [80, 100, 120, 140];
const SLICE_OPTIONS = [1.0, 1.5, 3.0, 5.0];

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

function buildTCHelpBodyHtml() {
  return `
    <div class="info-box">
      <strong>Flujo Clínico en Mundo TC (${CT_CASES.length} protocolos):</strong>
      <p>1) Revisa la <b>Orden Médica</b> en Recepción (o con el botón <b>Casos</b>) para verificar indicación clínica, vía IV y modalidad de guardia.<br>
         2) Posiciona al paciente en el <b>Escáner TC</b>: orientación (HFS/FFS/HFP), brazos, accesorio, centrado vertical (Y) y longitudinal (Z), inclinación (tilt) y láseres/Cero.<br>
         3) Cruza la puerta plomada hacia la <b>Consola de Adquisición</b>: adquiere el Topograma (Scout LAT/AP), ajusta SFOV, DFOV, grosor y rango, configura kV/mAs/Pitch y contraste IV respetando <b>ALARA</b>, confirma el plan y dispara RX.<br>
         4) Usa el casillero o el botón <b>Bata</b> para equipar tu bata, y <b>← Hospital</b> para volver al listado RIS.</p>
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
      <strong>Bases de datos médicas reales TC (acceso abierto):</strong>
      <ul class="dataset-attrib-list">
        ${CT_ATTRIBUTIONS.map((d) => `<li><b>${esc(d.modality)} · ${esc(d.name)}:</b> ${esc(d.usage)} <i>(${esc(d.license)})</i></li>`).join('')}
      </ul>
    </div>
  `;
}

export class TCHUD extends BaseHUD {
  constructor(root, options = {}) {
    super(root, {
      ...options,
      specialty: 'tc',
      hospitalUrl: options.hospitalUrl || '../index.html',
      rightExtraBeforeHtml: `<div class="hud-pill timer-pill hidden" id="hudTimerPill" title="Tiempo restante de guardia">${icon('timer')} <span id="hudTimerVal">02:00</span></div>`,
      rightExtraAfterCoatHtml: `<button type="button" class="hud-btn" id="btnOpenCases" title="Casos clínicos TC y modo de guardia">${icon('clipboard')} Casos</button>`,
      helpTitle: 'Controles y Flujo — Mundo TC',
      helpBodyHtml: buildTCHelpBodyHtml(),
    });

    this._lastTimerSec = null;
    this._hoverSyncZCm = null;
    this._lastScoutCase = null;
    this._lastScoutState = null;
    this._lastCTResultData = null;
    this._risShiftUrl = null;

    this._buildTCDOM();
    this._bindTCEvents();
  }

  _buildTCDOM() {
    if (!this.root) return;

    // Banner de exposición RX
    this.xrayBanner = this._el('div', 'xray-banner hidden', `${icon('alert')} RAYOS X EN EMISIÓN — ADQUIRIENDO CORTE HELICOIDAL...`);
    this.xrayBanner.setAttribute('aria-live', 'assertive');
    this.xrayBanner.setAttribute('role', 'alert');
    this.root.appendChild(this.xrayBanner);

    // Modal Orden Médica / Selector de Casos y Modo Guardia (Mundo TC)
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
          <button type="button" class="btn-secondary" id="btnOrdBackToService">${icon('hospital')} ← Hospital</button>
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
    this._registerPanel(this.orderModal);

    // Panel lateral derecho del Gantry (deja el 3D visible a la izquierda)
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
    this._registerPanel(this.gantryPanel);

    // Modal Consola de Planificación y Adquisición TC (estilo consola Toshiba Aquilion)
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
    this._registerPanel(this.consoleModal);

    // Modal de Resultados Clínicos TC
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
          <button type="button" class="btn-secondary" id="btnResService">${icon('hospital')} ← Hospital</button>
          <button type="button" class="btn-secondary" id="btnResWalk">Volver a caminar</button>
          <button type="button" class="btn-secondary" id="btnResRetry">${icon('reset')} Repetir caso</button>
          <button type="button" class="btn-primary" id="btnResNext">${icon('play')} Siguiente caso ${icon('arrowRight')}</button>
          <button type="button" class="btn-primary hidden" id="btnRisShiftNext">${icon('play')} Siguiente turno RIS →</button>
        </div>
      </div>
    `);
    this.resultsModal.id = 'resultsModal';
    this.resultsModal.setAttribute('role', 'dialog');
    this.resultsModal.setAttribute('aria-modal', 'true');
    this.resultsModal.setAttribute('aria-labelledby', 'resTitle');
    this.root.appendChild(this.resultsModal);
    this._registerPanel(this.resultsModal);
  }

  _bindTCEvents() {
    if (!this.root) return;

    const openCasesBtn = this.root.querySelector('#btnOpenCases');
    if (openCasesBtn) {
      openCasesBtn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onSelectCase?.('open');
      });
    }

    this.root.querySelectorAll('#hudMissionSteps .step').forEach((el) => {
      const triggerStep = () => {
        this.audio?.play?.('click');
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

    this.orderModal.querySelector('#btnOrdBackToService')?.addEventListener('click', () => {
      this.audio?.play?.('click');
      const handler = this.cb.onBackToHospital || this.cb.onBackToService;
      handler?.();
    });

    [this.orderModal, this.gantryPanel, this.consoleModal].forEach((panel) => {
      panel.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.audio?.play?.('click');
          this.cb.onCloseStation?.();
        });
      });
    });

    this.orderModal.querySelector('#btnAcceptOrder')?.addEventListener('click', () => {
      this.audio?.play?.('beep');
      this.cb.onAcceptOrder?.();
    });

    // Cámara del gantry
    this.gantryPanel.querySelectorAll('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.setActiveCamPreset(btn.dataset.cam);
        this.cb.onCameraPreset?.(btn.dataset.cam);
      });
    });

    this.gantryPanel.querySelector('#btnToggleGantryVis')?.addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onToggleGantryTransparent?.();
    });

    // Orientación, brazos, accesorios
    this.gantryPanel.querySelectorAll('[data-orient]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onStateChange?.({ orientation: btn.dataset.orient });
      });
    });
    this.gantryPanel.querySelectorAll('[data-arms]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onStateChange?.({ arms: btn.dataset.arms });
      });
    });
    this.gantryPanel.querySelectorAll('[data-acc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onStateChange?.({ accessory: btn.dataset.acc });
      });
    });

    this.gantryPanel.querySelector('#btnToggleLasers')?.addEventListener('click', () => {
      this.audio?.play?.('laser');
      this.cb.onStateChange?.({ toggleLasers: true });
    });
    this.gantryPanel.querySelector('#btnToggleGuides')?.addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onStateChange?.({ toggleGuides: true });
    });
    this.gantryPanel.querySelector('#btnZeroTable')?.addEventListener('click', () => {
      this.audio?.play?.('laser');
      this.cb.onStateChange?.({ zeroed: true });
    });
    this.gantryPanel.querySelector('#btnConfirmGantry')?.addEventListener('click', () => {
      this.audio?.play?.('beep');
      this.cb.onConfirmGantry?.();
    });

    // Sliders Y, Z, Tilt
    this.gantryPanel.querySelector('#rngTableY')?.addEventListener('input', (e) => {
      this.cb.onStateChange?.({ tableYCm: Number(e.target.value) });
    });
    this.gantryPanel.querySelector('#rngTableZ')?.addEventListener('input', (e) => {
      this.cb.onStateChange?.({ tableZCm: Number(e.target.value) });
    });
    this.gantryPanel.querySelector('#rngTilt')?.addEventListener('input', (e) => {
      this.cb.onStateChange?.({ tiltDeg: Number(e.target.value) });
    });
    this.gantryPanel.querySelectorAll('[data-nudge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('motor');
        this.cb.onStateChange?.({ nudge: btn.dataset.nudge, delta: Number(btn.dataset.delta) });
      });
    });

    // Consola: Scout + Planificación interactiva + Rango
    this.consoleModal.querySelector('#btnAcquireScout')?.addEventListener('click', () => {
      this.audio?.play?.('beep');
      this.cb.onAcquireScout?.();
    });
    this.consoleModal.querySelector('#btnToggleScoutLandmarks')?.addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onStateChange?.({ toggleScoutLandmarks: true });
    });
    this.consoleModal.querySelector('#btnResetPlanBox')?.addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onStateChange?.({ resetPlanBox: true });
    });
    this.consoleModal.querySelector('#btnConfirmPlan')?.addEventListener('click', () => {
      this.audio?.play?.('beep');
      this.cb.onStateChange?.({ confirmPlan: true });
    });

    const wireScoutUpload = (btnId, inpId, view) => {
      const btn = this.consoleModal.querySelector(btnId);
      const inp = this.consoleModal.querySelector(inpId);
      if (!btn || !inp) return;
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
      if (!cv) return;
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
        this.audio?.play?.('click');
        this.cb.onStateChange?.({ scanMode: btn.dataset.scanmode });
      });
    });
    this.consoleModal.querySelectorAll('[data-slice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onStateChange?.({ sliceMm: Number(btn.dataset.slice) });
      });
    });
    this.consoleModal.querySelectorAll('[data-sfov]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onStateChange?.({ sfovMm: Number(btn.dataset.sfov) });
      });
    });
    this.consoleModal.querySelector('#rngFovMm')?.addEventListener('input', (e) => {
      this.cb.onStateChange?.({ fovMm: Number(e.target.value) });
    });
    this.consoleModal.querySelector('#rngPlanTilt')?.addEventListener('input', (e) => {
      this.cb.onStateChange?.({ tiltDeg: Number(e.target.value) });
    });
    this.consoleModal.querySelector('#rngRangeStart')?.addEventListener('input', (e) => {
      this.cb.onStateChange?.({ rangeStart: Number(e.target.value) });
    });
    this.consoleModal.querySelector('#rngRangeEnd')?.addEventListener('input', (e) => {
      this.cb.onStateChange?.({ rangeEnd: Number(e.target.value) });
    });

    // Consola: Parámetros Técnicos (kV, mAs, Pitch)
    this.consoleModal.querySelectorAll('[data-kv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onStateChange?.({ kV: Number(btn.dataset.kv) });
      });
    });
    this.consoleModal.querySelector('#rngMas')?.addEventListener('input', (e) => {
      this.cb.onStateChange?.({ mAs: Number(e.target.value) });
    });
    this.consoleModal.querySelector('#rngPitch')?.addEventListener('input', (e) => {
      this.cb.onStateChange?.({ pitch: Number(e.target.value) });
    });
    this.consoleModal.querySelectorAll('[data-nudge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onStateChange?.({ nudge: btn.dataset.nudge, delta: Number(btn.dataset.delta) });
      });
    });

    // Consola: Contraste IV
    this.consoleModal.querySelector('#btnToggleContrast')?.addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onStateChange?.({ toggleContrast: true });
    });
    this.consoleModal.querySelectorAll('[data-phase]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onStateChange?.({ contrastPhase: btn.dataset.phase });
      });
    });
    this.consoleModal.querySelector('#rngContrastFlow')?.addEventListener('input', (e) => {
      this.cb.onStateChange?.({ contrastFlow: Number(e.target.value) });
    });

    // Consola: Disparo RX
    this.consoleModal.querySelector('#btnFireRX')?.addEventListener('click', () => {
      this.cb.onAcquireCT?.();
    });

    // Resultados TC
    this.resultsModal.querySelector('#btnResService')?.addEventListener('click', () => {
      this.audio?.play?.('click');
      const handler = this.cb.onBackToHospital || this.cb.onBackToService;
      handler?.();
    });
    this.resultsModal.querySelector('#btnResWalk')?.addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onCloseStation?.();
    });
    this.resultsModal.querySelector('#btnResRetry')?.addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onRetry?.();
    });
    this.resultsModal.querySelector('#btnResNext')?.addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onNextCase?.();
    });
    this.resultsModal.querySelector('#btnRisShiftNext')?.addEventListener('click', () => {
      this.audio?.play?.('click');
      if (typeof this.cb.onNextRisShift === 'function') {
        this.cb.onNextRisShift();
      } else if (this._risShiftUrl && typeof window !== 'undefined' && window.location) {
        window.location.assign(this._risShiftUrl);
      }
    });
  }

  updateTopHUD({
    clinicalCase = null,
    step = 1,
    coins = 0,
    xp = 0,
    rank = 'Estudiante',
    difficulty = 'free',
    streak = 0,
    labCoat = false,
    muted = undefined,
  } = {}) {
    const mode = getModeInfo(difficulty);
    const title = clinicalCase
      ? `Caso ${clinicalCase.index}/${CT_CASES.length}: ${clinicalCase.title}`
      : null;

    super.updateTopHUD({
      coins,
      xp,
      rank,
      labCoat,
      title,
      modeHtml: mode.short,
      modeClass: `mode-badge mode-${mode.key}`,
      streak,
      difficulty,
      muted,
    });

    this.root?.querySelectorAll('#hudMissionSteps .step').forEach((el) => {
      const s = Number(el.dataset.step);
      el.classList.toggle('done', s < step);
      el.classList.toggle('active', s === step);
    });
  }

  updateTimer(seconds, visible) {
    const pill = this.root?.querySelector('#hudTimerPill');
    const val = this.root?.querySelector('#hudTimerVal');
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

  setXRayBanner(visible, text = 'RAYOS X EN EMISIÓN — ADQUIRIENDO CORTE HELICOIDAL...') {
    if (!this.xrayBanner) return;
    if (visible) this.xrayBanner.innerHTML = `${icon('alert')} ${esc(text)}`;
    this.xrayBanner.classList.toggle('hidden', !visible);
  }

  showOrderModal(clinicalCase, save, difficulty = 'free') {
    this.hideAllPanels();
    this.orderModal.querySelector('#ordUrgency').textContent = clinicalCase.urgency;
    this.orderModal.querySelector('#ordTitle').textContent = `${clinicalCase.index}. ${clinicalCase.title}`;
    this.orderModal.querySelector('#ordPatient').textContent = clinicalCase.patient;
    this.orderModal.querySelector('#ordIndication').textContent = clinicalCase.indication;
    this.orderModal.querySelector('#ordRegion').textContent = clinicalCase.regionLabel;
    this.orderModal.querySelector('#ordLandmark').textContent = clinicalCase.landmarkLabel;

    const tagsEl = this.orderModal.querySelector('#ordPatientTags');
    const tagsHtml = [];
    if (clinicalCase.contrast?.required) {
      tagsHtml.push(`<span class="tag-clinical tag-contrast">${icon('syringe')} Contraste IV</span>`);
    }
    const som = SOMATOTYPE_META[clinicalCase.patientProfile?.somatotype];
    if (som) {
      tagsHtml.push(`<span class="tag-clinical ${esc(som.cls)}">${esc(som.label)}</span>`);
    }
    tagsEl.innerHTML = tagsHtml.join('');

    const contrastInfo = this.orderModal.querySelector('#ordContrastInfo');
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

    const shiftStatsEl = this.orderModal.querySelector('#ordShiftStats');
    shiftStatsEl.innerHTML = `${icon('trophy')} Mejor racha: ${esc(save.data.bestStreak || 0)} · Guardias: ${esc(save.data.shiftRuns || 0)}`;

    const diffGrid = this.orderModal.querySelector('#ordDifficultyGrid');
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
        this.audio?.play?.('click');
        this.cb.onSelectDifficulty?.(mKey);
      });
      diffGrid.appendChild(btn);
    }

    const completedCount = save.getCompletedCount ? save.getCompletedCount() : (save.data.completed?.length || 0);
    this.orderModal.querySelector('#ordCasesTitle').textContent =
      `Protocolos disponibles (${CT_CASES.length} casos · Completados ${completedCount}/${CT_CASES.length}):`;

    const grid = this.orderModal.querySelector('#ordCasesGrid');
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
        this.audio?.play?.('click');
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

    this.consoleModal.querySelectorAll('[data-kv]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.kv) === kV);
    });

    this.consoleModal.querySelector('#rngMas').value = String(mAs);
    this.consoleModal.querySelector('#valMas').textContent = `${mAs} mAs`;
    this.consoleModal.querySelector('#rngPitch').value = String(pitch);
    this.consoleModal.querySelector('#valPitch').textContent = pitch.toFixed(2);

    const hasIV = !!clinicalCase.patientProfile?.hasIVLine;
    const ivBadge = this.consoleModal.querySelector('#conIvLineBadge');
    ivBadge.innerHTML = hasIV ? `${icon('check')} Vía IV permeable` : 'Sin vía IV';
    ivBadge.className = `iv-line-pill ${hasIV ? 'has-iv' : 'no-iv'}`;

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

  showResultsModal(clinicalCase, evalResult, isNewRecord, {
    timedOut = false,
    difficulty = 'free',
    streak = 0,
    bestStreak = 0,
    risShiftUrl = null,
  } = {}) {
    this.hideAllPanels();
    this._lastCTResultData = { clinicalCase, evalResult };
    this._risShiftUrl = risShiftUrl || null;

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

    const risBtn = this.resultsModal.querySelector('#btnRisShiftNext');
    const nextBtn = this.resultsModal.querySelector('#btnResNext');
    if (risBtn) {
      risBtn.classList.toggle('hidden', !this._risShiftUrl);
      if (this._risShiftUrl) risBtn.dataset.href = this._risShiftUrl;
      else delete risBtn.dataset.href;
    }
    if (nextBtn) {
      nextBtn.className = this._risShiftUrl ? 'btn-secondary' : 'btn-primary';
    }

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
}
