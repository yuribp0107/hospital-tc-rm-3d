// ParameterInspector.js — 5-tab MRI parameter editor + live physics telemetry & warnings
import { getValidFoldoverOptions } from '../../../../rm/src/sim/synth/MRIGeometry.js';
import { getTissueT1, TISSUE_IDS, MRI_TISSUE_TABLE } from '../../../../rm/src/sim/synth/MRITissueTable.js';
import { nullInversionTimeMs } from '../../../../rm/src/sim/synth/MRISignalEngine.js';
import { computeTelemetry } from '../../../../rm/src/sim/synth/MRITelemetry.js';

const TABS = [
  { id: 'geometry', label: 'Geometría' },
  { id: 'sequence', label: 'Secuencia' },
  { id: 'special', label: 'Especial' },
  { id: 'reconstruction', label: 'Reconstrucción' },
  { id: 'advanced', label: 'Avanzado' },
];

export class ParameterInspector {
  constructor(rootEl, store, { onSaveToLibrary } = {}) {
    this.root = rootEl;
    this.store = store;
    this.onSaveToLibrary = onSaveToLibrary;
    this.activeTab = 'geometry';
    this._lastEditKey = null;
  }

  _updateTelemetryDom(telemetry) {
    const map = {
      telSnr: `${telemetry.snrRoundedPct}%`,
      telVoxel: telemetry.voxelLabel,
      telOrient: telemetry.orientationLabel,
      telTa: telemetry.taLabel,
      telSim: telemetry.simEstimateLabel,
      telSar: telemetry.sarLabel,
      telB1: telemetry.b1rmsLabel,
      telEsp: `${telemetry.espMs} ms`,
    };
    for (const [id, val] of Object.entries(map)) {
      const el = this.root.querySelector(`#${id}`);
      if (el) el.textContent = val;
    }

    const iecEl = this.root.querySelector('#telIecBadge');
    if (iecEl) {
      iecEl.className = `iec-pill ${telemetry.iecMode}`;
      iecEl.textContent =
        telemetry.iecMode === 'NORMAL'
          ? 'IEC: MODO NORMAL'
          : telemetry.iecMode === 'FIRST_LEVEL'
            ? 'IEC: 1.er NIVEL'
            : 'IEC: SAR EXCEDIDO';
    }

    const warnBox = this.root.querySelector('#telWarnings');
    if (warnBox) {
      warnBox.innerHTML = telemetry.warnings
        .map((w) => `<div class="warn-item ${w.level}">${w.message}</div>`)
        .join('');
    }
  }

  render() {
    const draft = this.store.getEditingData();
    if (!draft) {
      this._lastEditKey = null;
      this.root.innerHTML = `
        <div class="inspector-empty">
          Haz doble clic en una secuencia de la cola para editar su prescripción y parámetros físicos
        </div>
      `;
      return;
    }

    const ser = this.store.getSeriesById(draft.id);
    const p = draft.protocol;
    const g = draft.prescription;
    const b0 = this.store.state.b0;
    const telemetry = computeTelemetry(p, g, b0);

    // Avoid destroying active number input while user is typing inside the same edit+tab
    const editKey = `${draft.id}:${this.activeTab}:${g.plane}:${g.foldover}:${p.family}:${b0}`;
    const activeEl = document.activeElement;
    if (
      this._lastEditKey === editKey &&
      activeEl &&
      this.root.contains(activeEl) &&
      (activeEl.tagName === 'INPUT' || activeEl.tagName === 'SELECT')
    ) {
      this._updateTelemetryDom(telemetry);
      return;
    }
    this._lastEditKey = editKey;

    const otherSeries = this.store.state.series.filter((s) => s.id !== draft.id);

    this.root.innerHTML = `
      <div class="inspector-head">
        <div class="inspector-title">Parámetros — ${draft.name} #${ser?.number ?? ''}</div>
        <div class="inspector-head-btns">
          <button type="button" class="btn-action" id="btnSaveLib" title="Guardar en biblioteca personal">★ Guardar preset</button>
          <button type="button" class="btn-action" id="btnCancelEdit">Cancelar</button>
          <button type="button" class="btn-action primary" id="btnCommitEdit">Guardar</button>
        </div>
      </div>

      <div class="tabs-bar">
        ${TABS.map(
          (t) =>
            `<button type="button" class="tab-btn${this.activeTab === t.id ? ' active' : ''}" data-tab="${t.id}">${t.label}</button>`
        ).join('')}
      </div>

      <div class="inspector-body">
        <div class="params-grid" id="paramsGrid">${this._renderTabFields(p, g, b0, otherSeries)}</div>

        <aside class="telemetry-card">
          <div class="telemetry-row"><span>SNR rel.</span><strong id="telSnr">${telemetry.snrRoundedPct}%</strong></div>
          <div class="telemetry-row"><span>Tamaño de vóxel</span><strong id="telVoxel">${telemetry.voxelLabel}</strong></div>
          <div class="telemetry-row"><span>Orientación</span><strong id="telOrient">${telemetry.orientationLabel}</strong></div>
          <div class="telemetry-row"><span>Tiempo adq. (IRL)</span><strong id="telTa">${telemetry.taLabel}</strong></div>
          <div class="telemetry-row"><span>Tiempo sim. est.</span><strong id="telSim">${telemetry.simEstimateLabel}</strong></div>
          <div class="telemetry-row"><span>SAR</span><strong id="telSar">${telemetry.sarLabel}</strong></div>
          <div class="telemetry-row"><span>B1+ rms</span><strong id="telB1">${telemetry.b1rmsLabel}</strong></div>
          <div class="telemetry-row"><span>ESP</span><strong id="telEsp">${telemetry.espMs} ms</strong></div>
          <div class="iec-pill ${telemetry.iecMode}" id="telIecBadge"></div>
          <div class="warnings-box" id="telWarnings"></div>
        </aside>
      </div>
    `;

    this._updateTelemetryDom(telemetry);
    this._bindInspectorEvents(draft, b0);
  }

  _renderTabFields(p, g, b0, otherSeries) {
    if (this.activeTab === 'geometry') {
      const foldOpts = getValidFoldoverOptions(g);
      return `
        <div class="field-box">
          <label class="field-label" for="inpFovRead">FOV Lectura (frec.) [mm]</label>
          <input class="field-input" id="inpFovRead" type="number" min="80" max="360" step="5" value="${Math.round(g.fovReadMm)}">
        </div>
        <div class="field-box">
          <label class="field-label" for="inpFovPhase">FOV Fase (flechas) [mm]</label>
          <input class="field-input" id="inpFovPhase" type="number" min="80" max="360" step="5" value="${Math.round(g.fovPhaseMm)}">
        </div>
        <div class="field-box">
          <label class="field-label" for="selFoldover">Dirección de fase (Foldover)</label>
          <select class="field-select" id="selFoldover">
            ${foldOpts.map((f) => `<option value="${f}"${g.foldover === f ? ' selected' : ''}>${f}</option>`).join('')}
          </select>
        </div>

        <div class="field-box">
          <label class="field-label" for="inpMatRead">Matriz Lectura</label>
          <input class="field-input" id="inpMatRead" type="number" min="64" max="512" step="16" value="${p.matrixRead}">
        </div>
        <div class="field-box">
          <label class="field-label" for="inpMatPhase">Matriz Fase</label>
          <input class="field-input" id="inpMatPhase" type="number" min="64" max="512" step="1" value="${p.matrixPhase}">
        </div>
        <div class="field-box">
          <label class="field-label" for="inpSlices">Cortes</label>
          <input class="field-input" id="inpSlices" type="number" min="1" max="64" step="1" value="${g.slices}">
        </div>

        <div class="field-box">
          <label class="field-label" for="inpThick">Grosor de corte [mm]</label>
          <input class="field-input" id="inpThick" type="number" min="0.5" max="20" step="0.5" value="${g.thicknessMm}">
        </div>
        <div class="field-box">
          <label class="field-label" for="inpGap">Espacio (Gap) [mm]</label>
          <input class="field-input" id="inpGap" type="number" min="0" max="20" step="0.5" value="${g.gapMm}">
        </div>
        <div class="field-box">
          <label class="field-label" for="selPlane">Orientación del plano</label>
          <select class="field-select" id="selPlane">
            <option value="TRA"${g.plane === 'TRA' ? ' selected' : ''}>TRA (Axial)</option>
            <option value="SAG"${g.plane === 'SAG' ? ' selected' : ''}>SAG (Sagital)</option>
            <option value="COR"${g.plane === 'COR' ? ' selected' : ''}>COR (Coronal)</option>
          </select>
        </div>

        <div class="field-box">
          <label class="field-label" for="inpCenterX">Centro X (R↔L) [mm]</label>
          <input class="field-input" id="inpCenterX" type="number" min="-80" max="80" step="1" value="${Math.round(g.centerMm[0])}">
        </div>
        <div class="field-box">
          <label class="field-label" for="inpCenterY">Centro Y (A↔P) [mm]</label>
          <input class="field-input" id="inpCenterY" type="number" min="-100" max="100" step="1" value="${Math.round(g.centerMm[1])}">
        </div>
        <div class="field-box">
          <label class="field-label" for="inpCenterZ">Centro Z (F↔H) [mm]</label>
          <input class="field-input" id="inpCenterZ" type="number" min="-110" max="90" step="1" value="${Math.round(g.centerMm[2])}">
        </div>

        ${
          otherSeries.length > 0
            ? `<div class="field-box span-3">
                 <label class="field-label" for="selCopyGeom">Copiar geometría desde serie</label>
                 <select class="field-select" id="selCopyGeom">
                   <option value="">— Seleccionar serie origen —</option>
                   ${otherSeries.map((s) => `<option value="${s.id}">#${s.number} ${s.name}</option>`).join('')}
                 </select>
               </div>`
            : ''
        }
      `;
    }

    if (this.activeTab === 'sequence') {
      const isIR = ['FLAIR', 'STIR', 'IRSE', 'IRTSE'].includes(p.family);
      const isFSE = ['TSE', 'IRTSE', 'FLAIR', 'STIR', 'SSFSE'].includes(p.family);
      const isGRE = p.family === 'GRE' || p.family === 'BSSFP';

      const nullTargetId = p.family === 'STIR' ? TISSUE_IDS.FAT : TISSUE_IDS.CSF;
      const nullT1 = getTissueT1(MRI_TISSUE_TABLE[nullTargetId], b0);
      const idealTi = Math.round(nullInversionTimeMs(nullT1, p.tr));

      return `
        <div class="field-box">
          <label class="field-label" for="inpTR">TR [ms]</label>
          <input class="field-input" id="inpTR" type="number" min="2" max="15000" step="10" value="${p.tr}">
        </div>
        <div class="field-box">
          <label class="field-label" for="inpTE">TE efectivo [ms]</label>
          <input class="field-input" id="inpTE" type="number" min="1" max="300" step="1" value="${p.te}">
        </div>
        ${
          isIR
            ? `<div class="field-box">
                 <label class="field-label" for="inpTI">
                   <span>TI [ms]</span>
                   <button type="button" class="inline-btn" id="btnNullTi" data-ideal-ti="${idealTi}">TI nulo (${idealTi})</button>
                 </label>
                 <input class="field-input" id="inpTI" type="number" min="20" max="5000" step="10" value="${p.ti}">
               </div>`
            : `<div class="field-box">
                 <label class="field-label" for="inpFlip">Ángulo (Flip Angle) [°]</label>
                 <input class="field-input" id="inpFlip" type="number" min="1" max="180" step="1" value="${p.flipDeg}"${isGRE ? '' : ' disabled'}>
               </div>`
        }
        ${
          isFSE
            ? `<div class="field-box">
                 <label class="field-label" for="inpETL">Tren de ecos (ETL / Turbo)</label>
                 <input class="field-input" id="inpETL" type="number" min="1" max="256" step="1" value="${p.etl}">
               </div>
               <div class="field-box">
                 <label class="field-label" for="inpESP">Espaciado de ecos (ESP) [ms]</label>
                 <input class="field-input" id="inpESP" type="number" min="3" max="150" step="1" value="${p.esp}">
               </div>`
            : ''
        }
        <div class="field-box">
          <label class="field-label" for="inpNEX">Promedios (NEX / NSA)</label>
          <input class="field-input" id="inpNEX" type="number" min="1" max="16" step="1" value="${p.nex}">
        </div>
        <div class="field-box">
          <label class="field-label" for="inpBW">Ancho de banda [Hz/px]</label>
          <input class="field-input" id="inpBW" type="number" min="50" max="1200" step="10" value="${p.bwHzPx}">
        </div>
      `;
    }

    if (this.activeTab === 'special') {
      return `
        <div class="field-box span-2">
          <label class="field-label" for="selFatSat">Supresión grasa espectral</label>
          <select class="field-select" id="selFatSat">
            <option value="NONE"${p.fatSat === 'NONE' ? ' selected' : ''}>Ninguna</option>
            <option value="SPAIR"${p.fatSat === 'SPAIR' ? ' selected' : ''}>SPAIR (adiabática uniforme)</option>
            <option value="CHESS"${p.fatSat === 'CHESS' ? ' selected' : ''}>CHESS (sensible a inhomogeneidad B0)</option>
          </select>
        </div>
      `;
    }

    if (this.activeTab === 'reconstruction') {
      return `
        <div class="field-box span-2">
          <label class="field-label">Sobremuestreo de fase (No Phase Wrap)</label>
          <label class="field-check">
            <input type="checkbox" id="chkPhaseOs"${p.phaseOversampling ? ' checked' : ''}>
            <span>Activar sobremuestreo 2× (elimina aliasing, ×2 TA)</span>
          </label>
        </div>
        <div class="field-box">
          <label class="field-label">Half-Fourier (5/8)</label>
          <label class="field-check">
            <input type="checkbox" id="chkHalfFourier"${p.halfFourier ? ' checked' : ''}>
            <span>Activar (reduce TA, -SNR)</span>
          </label>
        </div>
        <div class="field-box">
          <label class="field-label" for="selParallel">Imagen paralela (R)</label>
          <select class="field-select" id="selParallel">
            <option value="1"${Number(p.parallelR) === 1 ? ' selected' : ''}>Off (R = 1)</option>
            <option value="2"${Number(p.parallelR) === 2 ? ' selected' : ''}>SENSE / GRAPPA R = 2</option>
            <option value="3"${Number(p.parallelR) === 3 ? ' selected' : ''}>SENSE / GRAPPA R = 3</option>
          </select>
        </div>
        <div class="field-box span-2">
          <label class="field-label" for="selFilter">Filtro espacio-k</label>
          <select class="field-select" id="selFilter">
            <option value="NONE"${p.filter === 'NONE' ? ' selected' : ''}>Ninguno (Gibbs natural)</option>
            <option value="HAMMING"${p.filter === 'HAMMING' ? ' selected' : ''}>Ventana Hamming (suaviza ringing y ruido)</option>
          </select>
        </div>
      `;
    }

    // Advanced tab
    return `
      <div class="field-box">
        <label class="field-label">Campo magnético activo</label>
        <input class="field-input" type="text" value="${b0.toFixed(1)} Tesla" disabled>
      </div>
      <div class="field-box span-2">
        <label class="field-label">Desplazamiento químico (grasa-agua)</label>
        <label class="field-check">
          <input type="checkbox" id="chkChemShift"${p.chemicalShift !== false ? ' checked' : ''}>
          <span>Simular desplazamiento 3,4 ppm en dirección de lectura</span>
        </label>
      </div>
      <div class="field-box span-2">
        <label class="field-label">Ruido térmico Riciano</label>
        <label class="field-check">
          <input type="checkbox" id="chkNoise"${p.noiseEnabled !== false ? ' checked' : ''}>
          <span>Inyectar ruido complejo proporcional a 1 / SNR</span>
        </label>
      </div>
    `;
  }

  _bindInspectorEvents(draft) {
    this.root.querySelector('#btnCancelEdit')?.addEventListener('click', () => this.store.cancelEditing());
    this.root.querySelector('#btnCommitEdit')?.addEventListener('click', () => this.store.commitEditing());
    this.root.querySelector('#btnSaveLib')?.addEventListener('click', () => {
      const saved = this.store.saveToPersonalLibrary(draft.id);
      this.onSaveToLibrary?.(saved);
    });

    this.root.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab;
        this._lastEditKey = null;
        this.render();
      });
    });

    const bindNum = (id, handler) => {
      const el = this.root.querySelector(`#${id}`);
      if (!el) return;
      el.addEventListener('input', () => handler(Number(el.value)));
    };

    bindNum('inpFovRead', (v) => this.store.updateEditingPrescription({ fovReadMm: v }));
    bindNum('inpFovPhase', (v) => this.store.updateEditingPrescription({ fovPhaseMm: v }));
    bindNum('inpMatRead', (v) => this.store.updateEditingProtocol({ matrixRead: Math.max(32, Math.min(512, Math.round(v) || 128)) }));
    bindNum('inpMatPhase', (v) => this.store.updateEditingProtocol({ matrixPhase: Math.max(32, Math.min(512, Math.round(v) || 128)) }));
    bindNum('inpSlices', (v) => this.store.updateEditingPrescription({ slices: v }));
    bindNum('inpThick', (v) => this.store.updateEditingPrescription({ thicknessMm: v }));
    bindNum('inpGap', (v) => this.store.updateEditingPrescription({ gapMm: v }));

    const readCenter = () => {
      const x = Number(this.root.querySelector('#inpCenterX')?.value) || 0;
      const y = Number(this.root.querySelector('#inpCenterY')?.value) || 0;
      const z = Number(this.root.querySelector('#inpCenterZ')?.value) || 0;
      this.store.updateEditingPrescription({ centerMm: [x, y, z] });
    };
    this.root.querySelector('#inpCenterX')?.addEventListener('input', readCenter);
    this.root.querySelector('#inpCenterY')?.addEventListener('input', readCenter);
    this.root.querySelector('#inpCenterZ')?.addEventListener('input', readCenter);

    this.root.querySelector('#selFoldover')?.addEventListener('change', (e) => {
      this.store.updateEditingPrescription({ foldover: e.target.value });
    });
    this.root.querySelector('#selPlane')?.addEventListener('change', (e) => {
      this.store.updateEditingPrescription({ plane: e.target.value });
    });
    this.root.querySelector('#selCopyGeom')?.addEventListener('change', (e) => {
      if (e.target.value) this.store.copyGeometryFrom(e.target.value, draft.id);
    });

    bindNum('inpTR', (v) => this.store.updateEditingProtocol({ tr: Math.max(2, v || 100) }));
    bindNum('inpTE', (v) => this.store.updateEditingProtocol({ te: Math.max(1, v || 10) }));
    bindNum('inpTI', (v) => this.store.updateEditingProtocol({ ti: Math.max(0, v || 0) }));
    bindNum('inpFlip', (v) => this.store.updateEditingProtocol({ flipDeg: Math.max(1, Math.min(180, v || 90)) }));
    bindNum('inpETL', (v) => this.store.updateEditingProtocol({ etl: Math.max(1, Math.min(256, Math.round(v) || 1)) }));
    bindNum('inpESP', (v) => this.store.updateEditingProtocol({ esp: Math.max(2, v || 8) }));
    bindNum('inpNEX', (v) => this.store.updateEditingProtocol({ nex: Math.max(1, Math.min(16, Math.round(v) || 1)) }));
    bindNum('inpBW', (v) => this.store.updateEditingProtocol({ bwHzPx: Math.max(20, v || 250) }));

    this.root.querySelector('#btnNullTi')?.addEventListener('click', (e) => {
      const ideal = Number(e.currentTarget.dataset.idealTi) || 2400;
      this.store.updateEditingProtocol({ ti: ideal });
      const inp = this.root.querySelector('#inpTI');
      if (inp) inp.value = String(ideal);
    });

    this.root.querySelector('#selFatSat')?.addEventListener('change', (e) => {
      this.store.updateEditingProtocol({ fatSat: e.target.value });
    });
    this.root.querySelector('#chkPhaseOs')?.addEventListener('change', (e) => {
      this.store.updateEditingProtocol({ phaseOversampling: e.target.checked });
    });
    this.root.querySelector('#chkHalfFourier')?.addEventListener('change', (e) => {
      this.store.updateEditingProtocol({ halfFourier: e.target.checked });
    });
    this.root.querySelector('#selParallel')?.addEventListener('change', (e) => {
      this.store.updateEditingProtocol({ parallelR: Number(e.target.value) || 1 });
    });
    this.root.querySelector('#selFilter')?.addEventListener('change', (e) => {
      this.store.updateEditingProtocol({ filter: e.target.value });
    });
    this.root.querySelector('#chkChemShift')?.addEventListener('change', (e) => {
      this.store.updateEditingProtocol({ chemicalShift: e.target.checked });
    });
    this.root.querySelector('#chkNoise')?.addEventListener('change', (e) => {
      this.store.updateEditingProtocol({ noiseEnabled: e.target.checked });
    });
  }
}
