// SequenceQueueView.js — Exam Card queue panel with status icons, drag-to-viewport, and run controls
import { formatDuration } from '../../../../rm/src/sim/synth/MRITelemetry.js';

export class SequenceQueueView {
  constructor(rootEl, store, callbacks = {}) {
    this.root = rootEl;
    this.store = store;
    this.callbacks = callbacks;

    this.root.innerHTML = `
      <div class="queue-head">
        <div class="queue-title-group">
          <h2>Secuencias</h2>
          <span class="exam-pill" id="examNamePill">Examen 1</span>
        </div>
        <button type="button" class="btn-action primary" id="btnAddSequence">+ Añadir secuencia</button>
      </div>
      <div class="queue-body" id="queueBody"></div>
      <div class="queue-foot">
        <div class="scanner-status">
          <div class="scanner-status-text" id="scannerStatusText">Inicializando fantoma cerebral 3D...</div>
          <div class="progress-track"><div class="progress-fill" id="scannerProgressFill"></div></div>
        </div>
        <div class="queue-run-btns">
          <button type="button" class="btn-action" id="btnRunSelected" disabled>Ejecutar esta</button>
          <button type="button" class="btn-action primary" id="btnRunAll" disabled>Ejecutar todo (0)</button>
        </div>
      </div>
    `;

    this.bodyEl = this.root.querySelector('#queueBody');
    this.statusTextEl = this.root.querySelector('#scannerStatusText');
    this.progressFillEl = this.root.querySelector('#scannerProgressFill');
    this.btnAdd = this.root.querySelector('#btnAddSequence');
    this.btnRunSelected = this.root.querySelector('#btnRunSelected');
    this.btnRunAll = this.root.querySelector('#btnRunAll');

    this.btnAdd.addEventListener('click', () => this.callbacks.onOpenCatalog?.());
    this.btnRunSelected.addEventListener('click', () => this.callbacks.onRunSelected?.());
    this.btnRunAll.addEventListener('click', () => this.callbacks.onRunAll?.());
  }

  render() {
    const st = this.store.state;

    // Status & progress bar
    const runningSer = st.series.find((s) => s.status === 'running');
    const errorSer = st.series.find((s) => s.status === 'error');
    const b0Text = st.b0.toFixed(1).replace('.', ',');
    if (!st.phantomReady) {
      const pct = Math.round(st.phantomProgress * 100);
      this.statusTextEl.textContent = `Construyendo fantoma cerebral 3D... ${pct}%`;
      this.statusTextEl.style.color = '';
      this.progressFillEl.style.width = `${pct}%`;
    } else if (runningSer) {
      const pct = Math.round(runningSer.progress * 100);
      this.statusTextEl.textContent = `Adquiriendo #${runningSer.number} ${runningSer.name}... ${pct}%`;
      this.statusTextEl.style.color = '';
      this.progressFillEl.style.width = `${pct}%`;
    } else if (errorSer) {
      this.statusTextEl.textContent = `Bloqueado #${errorSer.number}: ${errorSer.error}`;
      this.statusTextEl.style.color = '#fca5a5';
      this.progressFillEl.style.width = '100%';
    } else {
      this.statusTextEl.textContent = `El escáner virtual (${b0Text} T) está listo`;
      this.statusTextEl.style.color = '';
      this.progressFillEl.style.width = '100%';
    }

    const pending = st.series.filter((s) => s.status === 'ready' || s.stale || s.status === 'error');
    const selected = st.series.find((s) => s.id === st.selectedId);

    this.btnRunSelected.disabled = !st.phantomReady || st.runningQueue || !selected;
    this.btnRunAll.disabled = !st.phantomReady || st.runningQueue || pending.length === 0;
    this.btnRunAll.textContent = `Ejecutar todo (${pending.length})`;

    if (st.series.length === 0) {
      this.bodyEl.innerHTML = `
        <button type="button" class="scout-cta" id="btnAddScoutCta">
          <span style="font-size:20px;">+</span>
          <span>Haz clic aquí para añadir secuencias Scout y comenzar</span>
          <small style="color:#94a3b8;font-weight:400;">Genera localizadores TRA, SAG y COR en bSSFP (TR/TE 2,72/1,36 ms)</small>
        </button>
      `;
      this.bodyEl.querySelector('#btnAddScoutCta')?.addEventListener('click', () => {
        this.store.addScoutSet();
      });
      return;
    }

    this.bodyEl.innerHTML = '';
    for (const ser of st.series) {
      const row = document.createElement('div');
      const isSelected = st.selectedId === ser.id;
      const isEditing = st.editingId === ser.id;
      row.className = `queue-row${isSelected ? ' selected' : ''}${isEditing ? ' editing' : ''}`;
      row.dataset.seriesId = ser.id;
      if (ser.status === 'done') {
        row.draggable = true;
      }

      let badgeChar = '●';
      if (ser.status === 'done') badgeChar = '✓';
      else if (ser.status === 'running') badgeChar = '◌';
      else if (ser.status === 'error') badgeChar = '!';

      let metaHtml = '';
      if (ser.status === 'done' && ser.result) {
        const ta = formatDuration(ser.result.telemetry?.taSec || 0);
        const sar = (ser.result.telemetry?.sarWkg || 0).toFixed(2);
        const nSl = ser.result.slices.length;
        metaHtml = `
          <span>⏱ ${ta}</span>
          <span>SAR: ${sar}</span>
          <span>▣ ${nSl}</span>
          <span class="vp-assign-btns" title="Enviar a visor">
            <button type="button" class="vp-mini-btn" data-vp="0">1</button>
            <button type="button" class="vp-mini-btn" data-vp="1">2</button>
            <button type="button" class="vp-mini-btn" data-vp="2">3</button>
          </span>
        `;
      } else if (ser.status === 'running') {
        metaHtml = `<span>${Math.round(ser.progress * 100)}%</span>`;
      } else if (ser.stale) {
        metaHtml = `<span style="color:#fbbf24;">B0 cambiado · Lista</span>`;
      } else {
        metaHtml = `<span>Lista para ejecutar</span>`;
      }

      row.innerHTML = `
        <div class="queue-row-main">
          <span class="seq-badge-icon ${ser.status}">${badgeChar}</span>
          <span class="seq-num">#${ser.number}</span>
          <span class="seq-name">${ser.name}</span>
        </div>
        <div class="queue-row-meta">
          ${metaHtml}
          <button type="button" class="seq-mini-action" data-act="dup" title="Duplicar secuencia">⧉</button>
          <button type="button" class="seq-mini-action" data-act="del" title="Eliminar secuencia">✕</button>
        </div>
      `;

      row.addEventListener('click', (e) => {
        if (e.target.closest('[data-vp]') || e.target.closest('[data-act]')) return;
        this.store.selectSeries(ser.id);
      });

      row.addEventListener('dblclick', (e) => {
        if (e.target.closest('[data-vp]') || e.target.closest('[data-act]')) return;
        this.store.startEditing(ser.id);
      });

      if (ser.status === 'done') {
        row.addEventListener('dragstart', (e) => {
          e.dataTransfer?.setData('text/plain', ser.id);
        });
      }

      row.querySelectorAll('[data-vp]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const slot = Number(btn.dataset.vp);
          this.store.assignToViewport(slot, ser.id);
        });
      });

      row.querySelector('[data-act="dup"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.store.duplicateSeries(ser.id);
      });

      row.querySelector('[data-act="del"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.store.removeSeries(ser.id);
      });

      this.bodyEl.appendChild(row);
    }
  }
}
