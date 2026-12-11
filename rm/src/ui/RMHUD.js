// RMHUD.js — Interfaz clínica de Mundo RM 3.0T (PosiCoil 3D + Planificador Triplanar RM)
import { BaseHUD, esc } from '../../../shared/ui/BaseHUD.js';
import { icon } from '../../../shared/ui/icons.js';
import { getLinkedPlanCaseId } from '../../../shared/worklist/ServiceWorklist.js';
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
  MRI_ATTRIBUTIONS,
  getMRIDatasetInfo,
  getPosiCoilReferenceInfo,
} from '../sim/MRIDatasets.js';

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

function buildRMHelpBodyHtml() {
  return `
    <div class="info-box">
      <strong>Flujo en Mundo RM 3.0T (Zonas III y IV):</strong>
      <p>1) <b>Paso 1 — PosiCoil 3D (Zona IV, Sala del Imán):</b> selecciona la antena RF dedicada, define lateralidad y entrada (<code>HF/FF</code>, Supino/Prono, brazos), coloca las almohadillas anti-bucle RF y protección auditiva (IEC 60601-2-33), alinea el láser Z y centrado lateral B0 X, transfiere al isocentro y evalúa.<br>
         2) <b>Paso 2 — Planificador Triplanar RM 3.0T (Zona III, Consola):</b> navega los 21 cortes localizadores (SAG, COR, AX), ajusta plano, angulación, FOV de lectura/fase (sin aliasing), dirección de fase y cobertura de cortes, y adquiere la secuencia 3.0T.<br>
         3) Usa el casillero o el botón <b>Bata</b> para equipar tu bata, y <b>← Hospital</b> arriba a la derecha para regresar al listado RIS del servicio.</p>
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
        ${MRI_ATTRIBUTIONS.map((d) => `<li><b>${esc(d.modality)} · ${esc(d.name)}:</b> ${esc(d.usage)} <i>(${esc(d.license)})</i></li>`).join('')}
      </ul>
      <p style="margin-top:6px;">Detalle completo y licencias en <code>../assets/ATTRIBUTION.md</code>.</p>
    </div>
  `;
}

export class RMHUD extends BaseHUD {
  constructor(root, options = {}) {
    super(root, {
      ...options,
      specialty: 'rm',
      hospitalUrl: options.hospitalUrl || '../index.html',
      helpTitle: options.helpTitle || 'Controles y Flujo — Mundo RM 3.0T',
      helpBodyHtml: options.helpBodyHtml || buildRMHelpBodyHtml(),
    });

    this._mriPlanHoverNorm = null;
    this._mriActiveDrag = null;
    this._mriHoverPart = null;
    this._mriDragBadge = null;
    this._pendingMriUploadPlane = 'SAG';
    this._lastMRIPlanCase = null;
    this._lastMRIPlanState = null;
    this._lastMRICoilConfigId = null;
    this._lastMRIPosiCoilCase = null;
    this._lastMRIPlanResultData = null;

    this._buildRMPanels();
    this._bindRMEvents();
  }

  _buildRMPanels() {
    if (!this.root) return;

    // 1. Panel lateral derecho nativo de Posicionamiento RM 3.0T (PosiCoil 3D en Zona IV)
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
    this._registerPanel(this.mriGantryPanel);
    this.root.appendChild(this.mriGantryPanel);

    // 2. Modal de Resultados de Posicionamiento RM 3.0T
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
          <button type="button" class="btn-secondary" id="btnMriResService">${icon('hospital')} ← Hospital</button>
          <button type="button" class="btn-secondary" id="btnMriResRetry">${icon('reset')} Reintentar</button>
          <button type="button" class="btn-primary btn-mri-action" id="btnMriResContinuePlan">${icon('brain')} Paso 2: Planificador RM ${icon('arrowRight')}</button>
          <button type="button" class="btn-secondary" id="btnMriResNext">Otro PosiCoil ${icon('arrowRight')}</button>
          <button type="button" class="btn-primary hidden" id="btnMriResRisShift">${icon('play')} Siguiente turno RIS →</button>
        </div>
      </div>
    `);
    this.mriResultsModal.id = 'mriResultsModal';
    this.mriResultsModal.setAttribute('role', 'dialog');
    this.mriResultsModal.setAttribute('aria-modal', 'true');
    this.mriResultsModal.setAttribute('aria-labelledby', 'mriResTitle');
    this._registerPanel(this.mriResultsModal);
    this.root.appendChild(this.mriResultsModal);

    // 3. Modal Nativo de Planificación Triplanar RM 3.0T (Zona III)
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
            <a class="hud-btn" id="btnMriPlanOpenSynth" href="../mri/planificador/consola/index.html" title="Abrir Consola RM Sintética (física de pulsos y espacio-k)">${icon('sliders')} Consola Sintética</a>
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
    this._registerPanel(this.mriConsoleModal);
    this.root.appendChild(this.mriConsoleModal);

    // 4. Modal de Resultados de Adquisición RM 3.0T (Adquirido vs Ideal)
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
          <button type="button" class="btn-secondary" id="btnMriPlanResService">${icon('hospital')} ← Hospital</button>
          <button type="button" class="btn-secondary" id="btnMriPlanResRetry">${icon('reset')} Reintentar</button>
          <button type="button" class="btn-secondary" id="btnMriPlanResGantry">${icon('mri')} Paso 1: PosiCoil 3D</button>
          <button type="button" class="btn-primary btn-mri-action" id="btnMriPlanResNext">${icon('play')} Siguiente caso ${icon('arrowRight')}</button>
          <button type="button" class="btn-primary hidden" id="btnMriPlanResRisShift">${icon('play')} Siguiente turno RIS →</button>
        </div>
      </div>
    `);
    this.mriPlanResultsModal.id = 'mriPlanResultsModal';
    this.mriPlanResultsModal.setAttribute('role', 'dialog');
    this.mriPlanResultsModal.setAttribute('aria-modal', 'true');
    this.mriPlanResultsModal.setAttribute('aria-labelledby', 'mriPlanResTitle');
    this._registerPanel(this.mriPlanResultsModal);
    this.root.appendChild(this.mriPlanResultsModal);
  }

  _bindRMEvents() {
    if (!this.root) return;

    this.root.querySelectorAll('#hudMriSteps [data-mri-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onMRIStepClick?.(Number(btn.dataset.mriStep));
      });
    });

    this.root.querySelectorAll('[data-open-mri]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onOpenMRI?.(btn.dataset.openMri);
      });
    });

    this.root.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onCloseStation?.();
      });
    });

    // Panel nativo de Posicionamiento RM 3.0T (Zona IV)
    this.mriGantryPanel.querySelector('#btnMriPrevCase').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onMRISelectCase?.(-1);
    });
    this.mriGantryPanel.querySelector('#btnMriNextCase').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onMRISelectCase?.(1);
    });
    this.mriGantryPanel.querySelectorAll('[data-mri-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onMRICameraPreset?.(btn.dataset.mriCam);
      });
    });
    this.mriGantryPanel.querySelector('#btnToggleMagnetVis').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onToggleMagnetTransparent?.();
    });
    this.mriGantryPanel.querySelectorAll('[data-mri-gcoil]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onMRIPosChange?.({ activeCoil: btn.dataset.mriGcoil });
      });
    });
    this.mriGantryPanel.querySelectorAll('[data-mri-entry]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onMRIPosChange?.({ entry: btn.dataset.mriEntry });
      });
    });
    this.mriGantryPanel.querySelectorAll('[data-mri-posture]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onMRIPosChange?.({ posture: btn.dataset.mriPosture });
      });
    });
    this.mriGantryPanel.querySelectorAll('[data-mri-arms]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onMRIPosChange?.({ arms: btn.dataset.mriArms });
      });
    });
    this.mriGantryPanel.querySelector('#btnMriRfPads').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onMRIPosChange?.({ toggleRfPads: true });
    });
    this.mriGantryPanel.querySelector('#btnMriEarProt').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onMRIPosChange?.({ toggleEarProtection: true });
    });
    this.mriGantryPanel.querySelector('#btnMriLasers').addEventListener('click', () => {
      this.audio?.play?.('laser');
      this.cb.onMRIPosChange?.({ toggleLasers: true });
    });
    this.mriGantryPanel.querySelector('#btnMriGuides').addEventListener('click', () => {
      this.audio?.play?.('click');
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
        this.audio?.play?.('motor');
        this.cb.onMRIPosChange?.({ nudge: btn.dataset.mriNudge, delta: Number(btn.dataset.delta) });
      });
    });
    this.mriGantryPanel.querySelector('#btnMriZeroIso').addEventListener('click', () => {
      this.audio?.play?.('beep');
      this.cb.onMRITransferIsocenter?.();
    });
    this.mriGantryPanel.querySelector('#btnMriEvaluate').addEventListener('click', () => {
      this.cb.onMRIEvaluate?.();
    });

    // Modal de Resultados PosiCoil RM 3.0T
    const backHospital = () => {
      const fn = this.cb.onBackToHospital || this.cb.onBackToService;
      if (typeof fn === 'function') fn();
      else if (typeof window !== 'undefined' && window.location) window.location.assign(this.hospitalUrl);
    };

    this.mriResultsModal.querySelector('#btnMriResService').addEventListener('click', () => {
      this.audio?.play?.('click');
      backHospital();
    });
    this.mriResultsModal.querySelector('#btnMriResRetry').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onMRIRetry?.();
    });
    this.mriResultsModal.querySelector('#btnMriResContinuePlan').addEventListener('click', () => {
      this.audio?.play?.('click');
      if (this.cb.onContinueMRIToPlanner) this.cb.onContinueMRIToPlanner();
      else this.cb.onOpenMRI?.('planificador');
    });
    this.mriResultsModal.querySelector('#btnMriResNext').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onMRINextCase?.();
    });
    this.mriResultsModal.querySelector('#btnMriResRisShift').addEventListener('click', (e) => {
      this.audio?.play?.('click');
      if (typeof this.cb.onNextRisShift === 'function') {
        this.cb.onNextRisShift();
      } else {
        const url = e.currentTarget?.dataset?.risUrl;
        if (url && typeof window !== 'undefined' && window.location) window.location.assign(url);
      }
    });

    // Planificador Triplanar RM 3.0T nativo (#mriConsoleModal)
    this.mriConsoleModal.querySelector('#btnMriPlanPrev').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onMRIPlanSelectCase?.(-1);
    });
    this.mriConsoleModal.querySelector('#btnMriPlanNext').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onMRIPlanSelectCase?.(1);
    });
    this.mriConsoleModal.querySelector('#btnMriPlanLandmarks').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onMRIPlanChange?.({ toggleLandmarks: true });
    });
    this.mriConsoleModal.querySelector('#btnMriPlanReset').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onMRIPlanReset?.();
    });

    const inpPlan = this.mriConsoleModal.querySelector('#inpMriUploadPlane');
    this.mriConsoleModal.querySelectorAll('[data-mri-upload]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._pendingMriUploadPlane = btn.dataset.mriUpload || 'SAG';
        this.audio?.play?.('click');
        inpPlan.click();
      });
    });
    this.mriConsoleModal.querySelectorAll('[data-mri-clear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const plane = btn.dataset.mriClear || 'SAG';
        clearCustomMRIPlaneImage(plane);
        this.audio?.play?.('click');
        if (this._lastMRIPlanCase && this._lastMRIPlanState) {
          this.syncMRIPlanner(this._lastMRIPlanCase, this._lastMRIPlanState);
        }
        this.toast(`Imagen ${plane} eliminada (localizador procedural activo)`);
      });
    });
    this.mriConsoleModal.querySelector('#btnMriClearAllImgs')?.addEventListener('click', () => {
      clearAllCustomMRIPlaneImages();
      this.audio?.play?.('click');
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
        this.audio?.play?.('click');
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
      this.audio?.play?.('click');
      this.cb.onMRIPlanChange?.({ resetWL: true });
    });

    this.mriConsoleModal.querySelectorAll('[data-mri-plane]').forEach((b) => {
      b.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onMRIPlanChange?.({ planeMode: b.dataset.mriPlane });
      });
    });
    this.mriConsoleModal.querySelectorAll('[data-mri-phase]').forEach((b) => {
      b.addEventListener('click', () => {
        this.audio?.play?.('click');
        this.cb.onMRIPlanChange?.({ phaseAxis: b.dataset.mriPhase });
      });
    });
    this.mriConsoleModal.querySelectorAll('[data-mri-seq]').forEach((b) => {
      b.addEventListener('click', () => {
        this.audio?.play?.('click');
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

    // Arrastre interactivo triplanar + rueda de cortes + referencia cruzada 3D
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
      this.audio?.play?.('click');
      backHospital();
    });
    this.mriPlanResultsModal.querySelector('#btnMriPlanResRetry').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onMRIPlanRetry?.();
    });
    this.mriPlanResultsModal.querySelector('#btnMriPlanResGantry').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onOpenMRI?.('posicoil');
    });
    this.mriPlanResultsModal.querySelector('#btnMriPlanResNext').addEventListener('click', () => {
      this.audio?.play?.('click');
      this.cb.onMRIPlanNextCase?.();
    });
    this.mriPlanResultsModal.querySelector('#btnMriPlanResRisShift').addEventListener('click', (e) => {
      this.audio?.play?.('click');
      if (typeof this.cb.onNextRisShift === 'function') {
        this.cb.onNextRisShift();
      } else {
        const url = e.currentTarget?.dataset?.risUrl;
        if (url && typeof window !== 'undefined' && window.location) window.location.assign(url);
      }
    });
  }

  updateTopHUD({
    coins = 0,
    xp = 0,
    rank = 'Estudiante',
    difficulty = 'free',
    labCoat = false,
    muted = undefined,
    mriState = null,
    mriMissionStep = 1,
  } = {}) {
    if (!this.root) return;
    const stepNum = mriMissionStep === 2 ? 2 : 1;
    const mriDetail = mriState?.statusText || mriState?.region || 'Resonancia Magnética';
    const modeHtml = stepNum === 2
      ? `${icon('brain')} Zona III · Planificador`
      : `${icon('mri')} Zona IV · PosiCoil 3D`;

    super.updateTopHUD({
      coins,
      xp,
      rank,
      labCoat,
      muted,
      difficulty,
      streak: 0,
      modeHtml,
      modeClass: 'mode-badge mode-mri',
    });

    const titleEl = this.root.querySelector('#hudCaseTitle');
    if (titleEl) {
      titleEl.innerHTML = `${icon('mri')} RM 3.0T — Paso ${stepNum}/2 · ${esc(mriDetail)}`;
    }
    this.setMRIMissionStep(stepNum, mriState);
  }

  setMRIMissionStep(step, mriState = null) {
    if (!this.root) return;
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

  setMRICamPreset(preset) {
    if (!this.mriGantryPanel) return;
    this.mriGantryPanel.querySelectorAll('[data-mri-cam]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mriCam === preset);
    });
  }

  setMagnetTransparentUI(isTransparent) {
    if (!this.mriGantryPanel) return;
    const btn = this.mriGantryPanel.querySelector('#btnToggleMagnetVis');
    if (!btn) return;
    btn.classList.toggle('active', !!isTransparent);
    btn.innerHTML = `${icon('eye')} ${isTransparent ? 'Transp.: ON' : 'Imán'}`;
  }

  showMRIGantryPanel(mriCase, mriState) {
    if (!this.mriGantryPanel) return;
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
            this.audio?.play?.('click');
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

  showMRIResultsModal(mriCase, evalRes, { risShiftUrl = null, nextRisItem = null } = {}) {
    if (!this.mriResultsModal) return;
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

    const risShiftBtn = this.mriResultsModal.querySelector('#btnMriResRisShift');
    if (risShiftBtn) {
      const showShift = Boolean(risShiftUrl);
      risShiftBtn.classList.toggle('hidden', !showShift);
      if (showShift) {
        risShiftBtn.dataset.risUrl = risShiftUrl;
        risShiftBtn.title = nextRisItem
          ? `Siguiente turno RIS (${nextRisItem.modalityLabel || ''}): ${nextRisItem.title}`
          : 'Siguiente turno RIS';
      } else {
        delete risShiftBtn.dataset.risUrl;
      }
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
    if (!this.mriConsoleModal) return;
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

  showMRIPlanResultsModal(planCase, planState, evalRes, { risShiftUrl = null, nextRisItem = null } = {}) {
    if (!this.mriPlanResultsModal) return;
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

    const risShiftBtn = this.mriPlanResultsModal.querySelector('#btnMriPlanResRisShift');
    if (risShiftBtn) {
      const showShift = Boolean(risShiftUrl);
      risShiftBtn.classList.toggle('hidden', !showShift);
      if (showShift) {
        risShiftBtn.dataset.risUrl = risShiftUrl;
        risShiftBtn.title = nextRisItem
          ? `Siguiente turno RIS (${nextRisItem.modalityLabel || ''}): ${nextRisItem.title}`
          : 'Siguiente turno RIS';
      } else {
        delete risShiftBtn.dataset.risUrl;
      }
    }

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
