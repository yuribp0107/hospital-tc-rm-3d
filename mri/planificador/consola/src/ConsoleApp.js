// ConsoleApp.js — Main orchestrator for the Corsmed-style synthetic MRI console
import { MRISessionStore } from '../../../../rm/src/sim/synth/MRISessionStore.js';
import { SynthEngineClient } from '../../../../rm/src/sim/synth/SynthEngineClient.js';
import { computeTelemetry } from '../../../../rm/src/sim/synth/MRITelemetry.js';
import { ViewportView } from './ViewportView.js';
import { SequenceQueueView } from './SequenceQueueView.js';
import { ParameterInspector } from './ParameterInspector.js';
import { SequenceCatalogModal } from './SequenceCatalogModal.js';

export class ConsoleApp {
  constructor() {
    this.store = new MRISessionStore({
      b0: 1.5,
      storage: typeof window !== 'undefined' ? window.localStorage : null,
    });
    this.engine = new SynthEngineClient();

    this.viewports = [
      new ViewportView(document.getElementById('vp0'), 0, this.store),
      new ViewportView(document.getElementById('vp1'), 1, this.store),
      new ViewportView(document.getElementById('vp2'), 2, this.store),
    ];

    this.catalogModal = new SequenceCatalogModal(document.getElementById('catalogModal'), this.store);

    this.queueView = new SequenceQueueView(document.getElementById('queuePanel'), this.store, {
      onOpenCatalog: () => this.catalogModal.open(),
      onRunSelected: () => this.runSelected(),
      onRunAll: () => this.runAllPending(),
    });

    this.inspector = new ParameterInspector(document.getElementById('inspectorPanel'), this.store, {
      onSaveToLibrary: () => {},
    });

    this.store.subscribe(() => this.renderAll());
    this._bindTopbarAndShortcuts();
    this.renderAll();

    // Initialize 3D brain phantom (real Chris 3.0T .bin.gz with procedural fallback)
    this._initPhantom('real');
  }

  _initPhantom(mode = 'real') {
    this.store.state.phantomReady = false;
    this.store.setPhantomProgress(0);
    const runner = this.engine.isReady
      ? this.engine.reinit({
          mode,
          voxelMm: 1.2,
          seed: 1337,
          onProgress: (p) => this.store.setPhantomProgress(p),
        })
      : this.engine.init({
          mode,
          voxelMm: 1.2,
          seed: 1337,
          onProgress: (p) => this.store.setPhantomProgress(p),
        });

    runner
      .then((info) => {
        const titleEl = document.getElementById('patientPhantomTitle');
        if (titleEl) {
          titleEl.textContent =
            info?.source === 'real_chris'
              ? 'Fantoma Cerebral Real (Chris 3.0T)'
              : 'Fantoma Cerebral Procedural 3D (LPS)';
        }
        const gridEl = document.getElementById('patientGridInfo');
        if (gridEl && info?.voxelMm) {
          const v = Number(info.voxelMm).toFixed(2).replace('.', ',');
          gridEl.textContent = `${v} × ${v} × ${v} mm (${info.dims?.join('×')})`;
        }
        this.store.setPhantomReady(info?.bakeMs || 0);
      })
      .catch((err) => {
        console.error('Error inicializando fantoma 3D:', err);
      });
  }

  renderAll() {
    for (const vp of this.viewports) vp.render();
    this.queueView.render();
    this.inspector.render();

    const b0 = this.store.state.b0;
    document.getElementById('btnB0_15')?.classList.toggle('active', b0 < 2.2);
    document.getElementById('btnB0_30')?.classList.toggle('active', b0 >= 2.2);
    const crossLbl = document.getElementById('lblCrossRefsState');
    if (crossLbl) crossLbl.textContent = this.store.state.showCrossRefs ? 'ON' : 'OFF';
  }

  _bindTopbarAndShortcuts() {
    // Dropdown menus
    const closeAllMenus = () => {
      document.querySelectorAll('.dropdown-menu').forEach((m) => m.classList.add('hidden'));
    };

    document.querySelectorAll('[data-menu-btn]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = document.getElementById(btn.dataset.menuBtn);
        const wasHidden = target?.classList.contains('hidden');
        closeAllMenus();
        if (wasHidden) target?.classList.remove('hidden');
      });
    });

    document.addEventListener('click', closeAllMenus);

    // Phantom mode switcher (Real Chris 3.0T vs Procedural)
    document.querySelectorAll('[data-phantom-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.phantomMode;
        for (const s of this.store.state.series) {
          if (s.status === 'done') s.stale = true;
        }
        this._initPhantom(mode);
        closeAllMenus();
      });
    });

    // B0 switcher
    document.querySelectorAll('[data-b0]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.setB0(Number(btn.dataset.b0));
      });
    });

    // Protocols menu
    document.querySelectorAll('[data-load-protocol]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.resetSession();
        this.store.addProtocol(btn.dataset.loadProtocol);
        closeAllMenus();
      });
    });

    // Tools menu
    document.getElementById('btnToolAutoWL')?.addEventListener('click', () => {
      this.store.state.viewports.forEach((vp, slot) => {
        if (!vp.seriesId) return;
        const ser = this.store.getSeriesById(vp.seriesId);
        if (ser?.result?.autoWindow) {
          this.store.setViewportWindow(slot, ser.result.autoWindow.ww, ser.result.autoWindow.wl);
        }
      });
      closeAllMenus();
    });

    document.getElementById('btnToolToggleCrossRefs')?.addEventListener('click', () => {
      this.store.setShowCrossRefs(!this.store.state.showCrossRefs);
      closeAllMenus();
    });

    // Help modal
    const helpModal = document.getElementById('helpModal');
    document.getElementById('btnOpenHelp')?.addEventListener('click', () => helpModal?.classList.remove('hidden'));
    document.getElementById('btnCloseHelp')?.addEventListener('click', () => helpModal?.classList.add('hidden'));
    helpModal?.addEventListener('click', (e) => {
      if (e.target === helpModal) helpModal.classList.add('hidden');
    });

    // New exam
    document.getElementById('btnNewExam')?.addEventListener('click', () => {
      this.engine.cancelAll();
      this.store.resetSession();
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      const inInput = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';

      if (e.key === 'Escape') {
        if (!document.getElementById('catalogModal')?.classList.contains('hidden')) {
          this.catalogModal.close();
          return;
        }
        if (!helpModal?.classList.contains('hidden')) {
          helpModal.classList.add('hidden');
          return;
        }
        if (this.store.state.editingId) {
          this.store.cancelEditing();
        }
        return;
      }

      if (inInput) return;

      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
        const slot = this.store.state.activeViewport;
        const vp = this.store.state.viewports[slot];
        if (vp?.seriesId) {
          e.preventDefault();
          this.store.setViewportSlice(slot, vp.sliceIndex + 1);
        }
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
        const slot = this.store.state.activeViewport;
        const vp = this.store.state.viewports[slot];
        if (vp?.seriesId) {
          e.preventDefault();
          this.store.setViewportSlice(slot, vp.sliceIndex - 1);
        }
      } else if (e.key === 'Delete' && this.store.state.selectedId && !this.store.state.runningQueue) {
        const ser = this.store.getSeriesById(this.store.state.selectedId);
        if (ser && ser.status !== 'done') {
          this.store.removeSeries(ser.id);
        }
      }
    });
  }

  async runSelected() {
    const id = this.store.state.selectedId;
    if (!id) return;
    await this._executeQueue([id]);
  }

  async runAllPending() {
    const ids = this.store.state.series
      .filter((s) => s.status === 'ready' || s.stale || s.status === 'error')
      .map((s) => s.id);
    if (ids.length === 0) return;
    await this._executeQueue(ids);
  }

  async _executeQueue(seriesIds) {
    if (!this.store.state.phantomReady || this.store.state.runningQueue) return;

    // Commit open edits so user changes are included in acquisition
    if (this.store.state.editingId && seriesIds.includes(this.store.state.editingId)) {
      this.store.commitEditing();
    }

    this.store.setRunningQueue(true);
    try {
      for (const id of seriesIds) {
        const ser = this.store.getSeriesById(id);
        if (!ser) continue;

        const tel = computeTelemetry(ser.protocol, ser.prescription, this.store.state.b0);
        if (tel.iecMode === 'BLOCKED') {
          this.store.failSeries(id, 'SAR excede el límite IEC (4,0 W/kg).');
          continue;
        }

        this.store.markRunning(id);
        try {
          const result = await this.engine.acquire({
            protocol: ser.protocol,
            prescription: ser.prescription,
            b0: this.store.state.b0,
            displayN: 256,
            seed: 1000 + ser.number * 37,
            onProgress: (slice, total) => {
              this.store.setProgress(id, slice / Math.max(1, total));
            },
          });

          this.store.completeSeries(id, result);
          this._autoMountSeries(ser);
        } catch (err) {
          if (err?.message !== 'CANCELLED') {
            this.store.failSeries(id, err?.message || 'Error en reconstrucción');
          }
        }
      }
    } finally {
      this.store.setRunningQueue(false);
    }
  }

  _autoMountSeries(ser) {
    if (ser.isScout) {
      if (ser.scoutKey === 'SCOUT_TRA') this.store.assignToViewport(0, ser.id);
      else if (ser.scoutKey === 'SCOUT_SAG') this.store.assignToViewport(1, ser.id);
      else if (ser.scoutKey === 'SCOUT_COR') this.store.assignToViewport(2, ser.id);
      return;
    }

    // Mount newly acquired diagnostic series in center viewport (like Corsmed) if Scouts fill 0..2, else active viewport
    const vps = this.store.state.viewports;
    const allPopulated = vps.every((v) => Boolean(v.seriesId));
    const slot = allPopulated && this.store.state.activeViewport === 0 ? 1 : this.store.state.activeViewport;
    this.store.assignToViewport(slot, ser.id);
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.__rmSynthConsole = new ConsoleApp();
}
