// MRISessionStore.js — Pure state store for Exam Card queue, 3 universal viewports, and sequence editing
import {
  createPrescription,
  clonePrescription,
  setPrescriptionPlane,
  rotatePrescriptionAbout,
  snapFoldoverForPlane,
} from './MRIGeometry.js';
import {
  getSequenceCatalogEntry,
  SCOUT_PRESETS,
  STANDARD_PROTOCOLS,
} from './MRISequenceCatalog.js';

const PERSONAL_LIBRARY_KEY = 'medsim_rm_synth_personal_library_v1';

function cloneProtocol(p) {
  return { ...p };
}

function cloneSeriesResult(res) {
  if (!res) return null;
  return {
    ...res,
    slices: res.slices,
    planes: res.planes,
    telemetry: res.telemetry ? { ...res.telemetry } : null,
    autoWindow: res.autoWindow ? { ...res.autoWindow } : { ww: 1, wl: 0.5 },
  };
}

export class MRISessionStore {
  constructor({ b0 = 1.5, storage = null } = {}) {
    this._storage = storage;
    this._listeners = new Set();
    this._nextSeqNumber = 1;
    this._nextId = 1;

    this.state = {
      b0: Number(b0) >= 2.2 ? 3.0 : 1.5,
      examName: 'Examen 1',
      series: [],
      selectedId: null,
      editingId: null,
      draft: null,
      activeViewport: 0,
      viewports: [
        { slot: 0, seriesId: null, sliceIndex: 0, ww: 1.0, wl: 0.5 },
        { slot: 1, seriesId: null, sliceIndex: 0, ww: 1.0, wl: 0.5 },
        { slot: 2, seriesId: null, sliceIndex: 0, ww: 1.0, wl: 0.5 },
      ],
      showCrossRefs: true,
      phantomReady: false,
      phantomProgress: 0,
      phantomBakeMs: 0,
      runningQueue: false,
      personalLibrary: this._loadPersonalLibrary(),
    };
  }

  _loadPersonalLibrary() {
    if (!this._storage) return [];
    try {
      const raw = this._storage.getItem(PERSONAL_LIBRARY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  _persistPersonalLibrary() {
    if (!this._storage) return;
    try {
      this._storage.setItem(PERSONAL_LIBRARY_KEY, JSON.stringify(this.state.personalLibrary));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    for (const fn of this._listeners) {
      try {
        fn(this.state);
      } catch (_) {
        // Ignore subscriber error
      }
    }
  }

  getSeriesById(id) {
    return this.state.series.find((s) => s.id === id) || null;
  }

  getEditingData() {
    if (!this.state.editingId || !this.state.draft) return null;
    return this.state.draft;
  }

  setPhantomProgress(progress) {
    this.state.phantomProgress = Math.max(0, Math.min(1, Number(progress) || 0));
    this._emit();
  }

  setPhantomReady(bakeMs = 0) {
    this.state.phantomReady = true;
    this.state.phantomProgress = 1;
    this.state.phantomBakeMs = Math.round(bakeMs);
    this._emit();
  }

  setB0(b0) {
    const nextB0 = Number(b0) >= 2.2 ? 3.0 : 1.5;
    if (nextB0 === this.state.b0) return;
    this.state.b0 = nextB0;
    for (const s of this.state.series) {
      if (s.status === 'done') {
        s.stale = true;
      }
    }
    this._emit();
  }

  setShowCrossRefs(val) {
    this.state.showCrossRefs = Boolean(val);
    this._emit();
  }

  setActiveViewport(slot) {
    if (slot >= 0 && slot <= 2) {
      this.state.activeViewport = slot;
      this._emit();
    }
  }

  selectSeries(id) {
    this.state.selectedId = id || null;
    this._emit();
  }

  addScoutSet() {
    const added = [];
    for (const preset of SCOUT_PRESETS) {
      const existing = this.state.series.find((s) => s.isScout && s.scoutKey === preset.key);
      if (existing) continue;
      const item = {
        id: `ser_${this._nextId++}`,
        number: this._nextSeqNumber++,
        name: preset.name,
        familyId: preset.familyId,
        isScout: true,
        scoutKey: preset.key,
        protocol: cloneProtocol(preset.protocol),
        prescription: clonePrescription(preset.prescription),
        status: 'ready',
        stale: false,
        progress: 0,
        result: null,
        error: null,
      };
      this.state.series.push(item);
      added.push(item);
    }
    if (added.length > 0) {
      this.state.selectedId = added[0].id;
    }
    this._emit();
    return added;
  }

  addSequence(familyId, overrides = {}, { openEditor = true } = {}) {
    const entry = getSequenceCatalogEntry(familyId);
    const defs = entry.defaults(this.state.b0);
    const protocol = {
      ...cloneProtocol(defs.protocol),
      ...(overrides.protocol || {}),
      family: entry.family,
    };
    const basePresc = clonePrescription(defs.prescription);
    const ovPresc = overrides.prescription || {};
    let prescription = createPrescription({
      plane: ovPresc.plane || basePresc.plane,
      centerMm: ovPresc.centerMm || basePresc.centerMm,
      fovReadMm: ovPresc.fovReadMm ?? basePresc.fovReadMm,
      fovPhaseMm: ovPresc.fovPhaseMm ?? basePresc.fovPhaseMm,
      slices: ovPresc.slices ?? basePresc.slices,
      thicknessMm: ovPresc.thicknessMm ?? basePresc.thicknessMm,
      gapMm: ovPresc.gapMm ?? basePresc.gapMm,
      foldover: ovPresc.foldover || basePresc.foldover,
    });

    if (ovPresc.u && ovPresc.v && ovPresc.n) {
      prescription.u = [...ovPresc.u];
      prescription.v = [...ovPresc.v];
      prescription.n = [...ovPresc.n];
    }

    const item = {
      id: `ser_${this._nextId++}`,
      number: this._nextSeqNumber++,
      name: overrides.name || entry.name,
      familyId: entry.id,
      isScout: Boolean(overrides.isScout),
      protocol,
      prescription,
      status: 'ready',
      stale: false,
      progress: 0,
      result: null,
      error: null,
    };

    this.state.series.push(item);
    this.state.selectedId = item.id;
    if (openEditor) {
      this._beginEditObject(item);
    }
    this._emit();
    return item;
  }

  addProtocol(protocolId) {
    const protoDef = STANDARD_PROTOCOLS.find((p) => p.id === protocolId);
    if (!protoDef) return [];
    const added = [];
    added.push(...this.addScoutSet());
    const defs = protoDef.buildSequences(this.state.b0);
    for (const seqDef of defs) {
      added.push(
        this.addSequence(
          seqDef.familyId,
          { name: seqDef.name, ...(seqDef.overrides || {}) },
          { openEditor: false }
        )
      );
    }
    if (added.length > 0) {
      const firstNonScout = added.find((s) => !s.isScout) || added[0];
      this.state.selectedId = firstNonScout.id;
    }
    this._emit();
    return added;
  }

  duplicateSeries(id) {
    const src = this.getSeriesById(id);
    if (!src) return null;
    const item = {
      id: `ser_${this._nextId++}`,
      number: this._nextSeqNumber++,
      name: `${src.name} (copia)`,
      familyId: src.familyId,
      isScout: src.isScout,
      protocol: cloneProtocol(src.protocol),
      prescription: clonePrescription(src.prescription),
      status: 'ready',
      stale: false,
      progress: 0,
      result: null,
      error: null,
    };
    this.state.series.push(item);
    this.state.selectedId = item.id;
    this._beginEditObject(item);
    this._emit();
    return item;
  }

  removeSeries(id) {
    const idx = this.state.series.findIndex((s) => s.id === id);
    if (idx < 0) return false;
    this.state.series.splice(idx, 1);
    if (this.state.editingId === id) {
      this.state.editingId = null;
      this.state.draft = null;
    }
    if (this.state.selectedId === id) {
      this.state.selectedId = this.state.series[Math.max(0, idx - 1)]?.id || null;
    }
    for (const vp of this.state.viewports) {
      if (vp.seriesId === id) {
        vp.seriesId = null;
        vp.sliceIndex = 0;
      }
    }
    this._emit();
    return true;
  }

  _beginEditObject(series) {
    this.state.editingId = series.id;
    this.state.draft = {
      id: series.id,
      name: series.name,
      familyId: series.familyId,
      protocol: cloneProtocol(series.protocol),
      prescription: clonePrescription(series.prescription),
    };
  }

  startEditing(id) {
    const ser = this.getSeriesById(id);
    if (!ser) return false;
    this.state.selectedId = ser.id;
    this._beginEditObject(ser);
    this._emit();
    return true;
  }

  commitEditing() {
    if (!this.state.editingId || !this.state.draft) return false;
    const ser = this.getSeriesById(this.state.editingId);
    if (ser) {
      ser.name = this.state.draft.name;
      ser.protocol = cloneProtocol(this.state.draft.protocol);
      ser.prescription = clonePrescription(this.state.draft.prescription);
      if (ser.status === 'done') {
        ser.stale = true;
      } else {
        ser.status = 'ready';
      }
    }
    this.state.editingId = null;
    this.state.draft = null;
    this._emit();
    return true;
  }

  cancelEditing() {
    this.state.editingId = null;
    this.state.draft = null;
    this._emit();
  }

  updateEditingProtocol(patch = {}) {
    if (!this.state.draft) return;
    this.state.draft.protocol = { ...this.state.draft.protocol, ...patch };
    this._emit();
  }

  updateEditingPrescription(patch = {}) {
    if (!this.state.draft) return;
    let next = clonePrescription(this.state.draft.prescription);

    if (patch.plane && patch.plane !== next.plane) {
      next = setPrescriptionPlane(next, patch.plane);
    }

    if (patch.fovReadMm !== undefined) next.fovReadMm = Math.max(60, Math.min(400, Number(patch.fovReadMm) || next.fovReadMm));
    if (patch.fovPhaseMm !== undefined) next.fovPhaseMm = Math.max(60, Math.min(400, Number(patch.fovPhaseMm) || next.fovPhaseMm));
    if (patch.slices !== undefined) next.slices = Math.max(1, Math.min(64, Math.round(Number(patch.slices) || 1)));
    if (patch.thicknessMm !== undefined) next.thicknessMm = Math.max(0.5, Math.min(20, Number(patch.thicknessMm) || 1));
    if (patch.gapMm !== undefined) next.gapMm = Math.max(0, Math.min(20, Number(patch.gapMm ?? 0)));
    if (patch.foldover !== undefined) next.foldover = snapFoldoverForPlane(next.plane, patch.foldover);
    if (Array.isArray(patch.centerMm)) {
      next.centerMm = [
        Math.max(-90, Math.min(90, Number(patch.centerMm[0]) || 0)),
        Math.max(-110, Math.min(110, Number(patch.centerMm[1]) || 0)),
        Math.max(-120, Math.min(100, Number(patch.centerMm[2]) || 0)),
      ];
    }
    if (patch.u && patch.v && patch.n) {
      next.u = [...patch.u];
      next.v = [...patch.v];
      next.n = [...patch.n];
    }
    this.state.draft.prescription = next;
    this._emit();
  }

  rotateEditingAbout(axisLps, angleRad) {
    if (!this.state.draft) return;
    this.state.draft.prescription = rotatePrescriptionAbout(this.state.draft.prescription, axisLps, angleRad);
    this._emit();
  }

  copyGeometryFrom(srcId, dstId = this.state.editingId) {
    const src = this.getSeriesById(srcId);
    if (!src) return false;
    if (dstId && this.state.editingId === dstId && this.state.draft) {
      this.state.draft.prescription = clonePrescription(src.prescription);
      this._emit();
      return true;
    }
    const dst = this.getSeriesById(dstId);
    if (!dst) return false;
    dst.prescription = clonePrescription(src.prescription);
    if (dst.status === 'done') dst.stale = true;
    this._emit();
    return true;
  }

  setRunningQueue(running) {
    this.state.runningQueue = Boolean(running);
    this._emit();
  }

  markRunning(id) {
    const ser = this.getSeriesById(id);
    if (!ser) return;
    ser.status = 'running';
    ser.progress = 0;
    ser.error = null;
    this._emit();
  }

  setProgress(id, progress) {
    const ser = this.getSeriesById(id);
    if (!ser) return;
    ser.progress = Math.max(0, Math.min(1, Number(progress) || 0));
    this._emit();
  }

  completeSeries(id, result) {
    const ser = this.getSeriesById(id);
    if (!ser) return;
    ser.status = 'done';
    ser.stale = false;
    ser.progress = 1;
    ser.result = cloneSeriesResult(result);
    this._emit();
  }

  failSeries(id, errMsg) {
    const ser = this.getSeriesById(id);
    if (!ser) return;
    ser.status = 'error';
    ser.progress = 0;
    ser.error = String(errMsg || 'Error de adquisición');
    this._emit();
  }

  assignToViewport(slot, seriesId) {
    if (slot < 0 || slot > 2) return false;
    const ser = this.getSeriesById(seriesId);
    if (!ser || ser.status !== 'done' || !ser.result?.slices?.length) return false;
    const vp = this.state.viewports[slot];
    vp.seriesId = ser.id;
    vp.sliceIndex = Math.floor(ser.result.slices.length / 2);
    const aw = ser.result.autoWindow || { ww: 0.8, wl: 0.4 };
    vp.ww = aw.ww;
    vp.wl = aw.wl;
    this.state.activeViewport = slot;
    this._emit();
    return true;
  }

  setViewportSlice(slot, sliceIndex) {
    if (slot < 0 || slot > 2) return;
    const vp = this.state.viewports[slot];
    const ser = vp.seriesId ? this.getSeriesById(vp.seriesId) : null;
    const maxIdx = ser?.result?.slices?.length ? ser.result.slices.length - 1 : 0;
    vp.sliceIndex = Math.max(0, Math.min(maxIdx, Math.round(Number(sliceIndex) || 0)));
    this._emit();
  }

  setViewportWindow(slot, ww, wl) {
    if (slot < 0 || slot > 2) return;
    const vp = this.state.viewports[slot];
    vp.ww = Math.max(0.02, Math.min(5.0, Number(ww) || vp.ww));
    vp.wl = Math.max(0.01, Math.min(3.0, Number(wl) || vp.wl));
    this._emit();
  }

  saveToPersonalLibrary(seriesId) {
    const isEditing = this.state.editingId === seriesId && this.state.draft;
    const src = isEditing ? this.state.draft : this.getSeriesById(seriesId);
    if (!src) return null;
    const item = {
      id: `lib_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: `${src.name} (Guardada)`,
      familyId: src.familyId,
      protocol: cloneProtocol(src.protocol),
      prescription: clonePrescription(src.prescription),
    };
    this.state.personalLibrary.unshift(item);
    if (this.state.personalLibrary.length > 24) {
      this.state.personalLibrary.length = 24;
    }
    this._persistPersonalLibrary();
    this._emit();
    return item;
  }

  removeFromPersonalLibrary(libId) {
    this.state.personalLibrary = this.state.personalLibrary.filter((x) => x.id !== libId);
    this._persistPersonalLibrary();
    this._emit();
  }

  resetSession() {
    this._nextSeqNumber = 1;
    this._nextId = 1;
    this.state.series = [];
    this.state.selectedId = null;
    this.state.editingId = null;
    this.state.draft = null;
    this.state.activeViewport = 0;
    this.state.runningQueue = false;
    this.state.viewports = [
      { slot: 0, seriesId: null, sliceIndex: 0, ww: 1.0, wl: 0.5 },
      { slot: 1, seriesId: null, sliceIndex: 0, ww: 1.0, wl: 0.5 },
      { slot: 2, seriesId: null, sliceIndex: 0, ww: 1.0, wl: 0.5 },
    ];
    this._emit();
  }
}
