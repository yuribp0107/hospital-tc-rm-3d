// ViewportView.js — Universal DICOM viewport with 3D cross-reference lines, W/L, and interactive double-oblique prescription
import {
  dot3,
  cross3,
  add3,
  sub3,
  scale3,
  getReadPhaseAxes,
  getSlicePlanes,
  projectPointToView,
  intersectPlaneWithRect,
  intersectPlaneWithPlane,
  getAnatomicalLabelsForPlane,
} from '../../../../rm/src/sim/synth/MRIGeometry.js';

const SLOT_COLORS = ['#38bdf8', '#f59e0b', '#34d399'];

function fmtMs(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export class ViewportView {
  constructor(rootEl, slot, store, { onDropSeries } = {}) {
    this.root = rootEl;
    this.slot = slot;
    this.store = store;
    this.onDropSeries = onDropSeries;

    this._offCanvas = document.createElement('canvas');
    this._offCtx = this._offCanvas.getContext('2d');
    this._imgData = null;

    this._hitState = null;
    this._hoverPart = null;
    this._drag = null;

    this._buildDom();
    this._bindEvents();
  }

  _buildDom() {
    this.root.innerHTML = `
      <div class="vp-empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
          <rect x="3" y="3" width="18" height="18" rx="2"/>
          <circle cx="8.5" cy="8.5" r="1.5"/>
          <path d="M21 15l-5-5L5 21"/>
        </svg>
        <div>Arrastra una secuencia terminada aquí para ver</div>
      </div>
      <canvas class="vp-canvas hidden"></canvas>
      <button type="button" class="vp-slice-btn prev hidden" aria-label="Corte anterior">‹</button>
      <button type="button" class="vp-slice-btn next hidden" aria-label="Corte siguiente">›</button>
      <div class="vp-stale-pill hidden">B0 modificado · Re-adquirir</div>
    `;

    this.emptyEl = this.root.querySelector('.vp-empty');
    this.canvas = this.root.querySelector('.vp-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.prevBtn = this.root.querySelector('.vp-slice-btn.prev');
    this.nextBtn = this.root.querySelector('.vp-slice-btn.next');
    this.staleEl = this.root.querySelector('.vp-stale-pill');
  }

  _bindEvents() {
    this.root.addEventListener('mousedown', (e) => {
      this.store.setActiveViewport(this.slot);
      if (e.button === 2) {
        e.preventDefault();
        const vp = this.store.state.viewports[this.slot];
        if (!vp?.seriesId) return;
        this._drag = {
          mode: 'wl',
          startX: e.clientX,
          startY: e.clientY,
          startWw: vp.ww,
          startWl: vp.wl,
        };
      }
    });

    this.root.addEventListener('contextmenu', (e) => e.preventDefault());

    this.prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.store.setActiveViewport(this.slot);
      const vp = this.store.state.viewports[this.slot];
      this.store.setViewportSlice(this.slot, (vp?.sliceIndex || 0) - 1);
    });

    this.nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.store.setActiveViewport(this.slot);
      const vp = this.store.state.viewports[this.slot];
      this.store.setViewportSlice(this.slot, (vp?.sliceIndex || 0) + 1);
    });

    this.canvas.addEventListener('wheel', (e) => {
      const vp = this.store.state.viewports[this.slot];
      if (!vp?.seriesId) return;
      e.preventDefault();
      this.store.setActiveViewport(this.slot);
      const step = e.deltaY > 0 ? 1 : -1;
      this.store.setViewportSlice(this.slot, vp.sliceIndex + step);
    }, { passive: false });

    // Drag & drop target from sequence queue
    this.root.addEventListener('dragover', (e) => {
      e.preventDefault();
      this.root.classList.add('drop-hover');
    });

    this.root.addEventListener('dragleave', () => {
      this.root.classList.remove('drop-hover');
    });

    this.root.addEventListener('drop', (e) => {
      e.preventDefault();
      this.root.classList.remove('drop-hover');
      const seriesId = e.dataTransfer?.getData('text/plain');
      if (seriesId) {
        this.store.assignToViewport(this.slot, seriesId);
        this.onDropSeries?.(this.slot, seriesId);
      }
    });

    // Prescription pointer interaction
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      this.store.setActiveViewport(this.slot);
      const pt = this._toLocalCss(e);
      const hit = this._hitTest(pt.x, pt.y);
      const draft = this.store.getEditingData();
      if (!hit || !draft || !this._hitState) return;

      e.preventDefault();
      this.canvas.setPointerCapture?.(e.pointerId);
      const p = draft.prescription;
      this._drag = {
        mode: hit,
        startX: pt.x,
        startY: pt.y,
        startCenter: [...p.centerMm],
        startU: [...p.u],
        startV: [...p.v],
        startN: [...p.n],
        startFovRead: p.fovReadMm,
        startFovPhase: p.fovPhaseMm,
        startSlices: p.slices,
        hitState: this._hitState,
      };
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const pt = this._toLocalCss(e);
      if (this._drag) {
        this._applyDrag(e, pt);
        return;
      }
      const nextHit = this._hitTest(pt.x, pt.y);
      if (nextHit !== this._hoverPart) {
        this._hoverPart = nextHit;
        this._updateCursor(nextHit);
        this.render();
      }
    });

    const endDrag = (e) => {
      if (!this._drag) return;
      this._drag = null;
      this.canvas.releasePointerCapture?.(e.pointerId);
      this._updateCursor(this._hoverPart);
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this.render());
      this._ro.observe(this.root);
    }
  }

  _toLocalCss(evt) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: evt.clientX - rect.left,
      y: evt.clientY - rect.top,
    };
  }

  _updateCursor(part) {
    if (part === 'move') this.canvas.style.cursor = 'move';
    else if (part === 'rotate') this.canvas.style.cursor = 'grab';
    else if (part && part.startsWith('edge')) this.canvas.style.cursor = 'pointer';
    else if (part === 'cov_plus' || part === 'cov_minus') this.canvas.style.cursor = 'ns-resize';
    else this.canvas.style.cursor = 'crosshair';
  }

  _hitTest(px, py) {
    const hs = this._hitState;
    if (!hs) return null;
    const dist = (pt) => (pt ? Math.hypot(px - pt.x, py - pt.y) : Infinity);

    if (dist(hs.rotate) <= 13) return 'rotate';
    if (hs.handles) {
      for (const h of hs.handles) {
        if (dist(h) <= 11) return h.part;
      }
    }
    if (dist(hs.center) <= 14) return 'move';

    if (hs.kind === 'inplane') {
      const dx = px - hs.center.x;
      const dy = py - hs.center.y;
      const c = Math.cos(-hs.angleRad);
      const s = Math.sin(-hs.angleRad);
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;
      if (Math.abs(lx) <= hs.halfW + 6 && Math.abs(ly) <= hs.halfH + 6) {
        return 'move';
      }
    } else if (hs.kind === 'through') {
      const dx = px - hs.center.x;
      const dy = py - hs.center.y;
      const projT = Math.abs(dx * hs.dirScreen.x + dy * hs.dirScreen.y);
      const projN = Math.abs(dx * hs.stackDirScreen.x + dy * hs.stackDirScreen.y);
      if (projT <= hs.halfSpanPx + 10 && projN <= hs.halfStackPx + 12) {
        return 'move';
      }
    }
    return null;
  }

  _applyDrag(evt, pt) {
    const d = this._drag;
    if (!d) return;

    if (d.mode === 'wl') {
      const dx = evt.clientX - d.startX;
      const dy = evt.clientY - d.startY;
      const ww = Math.max(0.05, d.startWw * (1 + dx * 0.006));
      const wl = Math.max(0.02, d.startWl - dy * 0.0025 * Math.max(0.4, d.startWw));
      this.store.setViewportWindow(this.slot, ww, wl);
      return;
    }

    const hs = d.hitState;
    const vpPlane = hs.viewPlane;
    const scale = hs.scale;

    if (d.mode === 'move') {
      const dxMm = (pt.x - d.startX) / scale;
      const dyMm = -(pt.y - d.startY) / scale;
      const nextCenter = add3(
        d.startCenter,
        add3(scale3(vpPlane.u, dxMm), scale3(vpPlane.v, dyMm))
      );
      this.store.updateEditingPrescription({ centerMm: nextCenter });
      return;
    }

    if (d.mode === 'rotate') {
      const c = hs.center;
      const ang0 = Math.atan2(-(d.startY - c.y), d.startX - c.x);
      const ang1 = Math.atan2(-(pt.y - c.y), pt.x - c.x);
      let delta = ang1 - ang0;
      if (delta > Math.PI) delta -= 2 * Math.PI;
      if (delta < -Math.PI) delta += 2 * Math.PI;

      // In viewer (u, v) coordinates, +delta rotates u toward v around cross3(u, v)
      const rotAxis = cross3(vpPlane.u, vpPlane.v);
      this.store.updateEditingPrescription({
        u: d.startU,
        v: d.startV,
        n: d.startN,
      });
      this.store.rotateEditingAbout(rotAxis, delta);
      return;
    }

    if (d.mode === 'cov_plus' || d.mode === 'cov_minus') {
      const draft = this.store.getEditingData();
      if (!draft) return;
      const presc = draft.prescription;
      const step = presc.thicknessMm + presc.gapMm;
      const dxPx = pt.x - hs.center.x;
      const dyPx = pt.y - hs.center.y;
      const projPx = Math.abs(dxPx * hs.stackDirScreen.x + dyPx * hs.stackDirScreen.y);
      const spanMm = (projPx * 2) / scale;
      const nextSlices = Math.max(1, Math.min(64, Math.round(spanMm / Math.max(1, step) + 1)));
      this.store.updateEditingPrescription({ slices: nextSlices });
      return;
    }

    if (d.mode && d.mode.startsWith('edge_')) {
      const draft = this.store.getEditingData();
      if (!draft) return;
      const presc = draft.prescription;
      const { phaseIsU } = getReadPhaseAxes(presc);
      const dx = pt.x - hs.center.x;
      const dy = pt.y - hs.center.y;
      const c = Math.cos(-hs.angleRad);
      const s = Math.sin(-hs.angleRad);
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;

      const isU = d.mode === 'edge_left' || d.mode === 'edge_right';
      const newSpanMm = Math.round(((isU ? Math.abs(lx) : Math.abs(ly)) * 2) / scale / 5) * 5;
      const clampedMm = Math.max(80, Math.min(360, newSpanMm));
      if (isU) {
        this.store.updateEditingPrescription(phaseIsU ? { fovPhaseMm: clampedMm } : { fovReadMm: clampedMm });
      } else {
        this.store.updateEditingPrescription(phaseIsU ? { fovReadMm: clampedMm } : { fovPhaseMm: clampedMm });
      }
    }
  }

  _getCurrentViewPlane() {
    const vp = this.store.state.viewports[this.slot];
    if (!vp?.seriesId) return null;
    const ser = this.store.getSeriesById(vp.seriesId);
    if (!ser || ser.status !== 'done' || !ser.result?.planes?.length) return null;
    const idx = Math.max(0, Math.min(ser.result.planes.length - 1, vp.sliceIndex));
    return { ser, vp, idx, plane: ser.result.planes[idx] };
  }

  render() {
    const isActive = this.store.state.activeViewport === this.slot;
    this.root.classList.toggle('active', isActive);

    const viewInfo = this._getCurrentViewPlane();
    if (!viewInfo) {
      this.emptyEl.classList.remove('hidden');
      this.canvas.classList.add('hidden');
      this.prevBtn.classList.add('hidden');
      this.nextBtn.classList.add('hidden');
      this.staleEl.classList.add('hidden');
      this._hitState = null;
      return;
    }

    const { ser, vp, idx, plane: viewPlane } = viewInfo;
    const sliceData = ser.result.slices[idx];
    const displayN = ser.result.displayN || 256;

    this.emptyEl.classList.add('hidden');
    this.canvas.classList.remove('hidden');
    const multi = ser.result.slices.length > 1;
    this.prevBtn.classList.toggle('hidden', !multi);
    this.nextBtn.classList.toggle('hidden', !multi);
    this.staleEl.classList.toggle('hidden', !ser.stale);

    const rect = this.root.getBoundingClientRect();
    const W = Math.max(160, Math.round(rect.width) || 360);
    const H = Math.max(160, Math.round(rect.height) || 320);
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    if (this.canvas.width !== Math.round(W * dpr) || this.canvas.height !== Math.round(H * dpr)) {
      this.canvas.width = Math.round(W * dpr);
      this.canvas.height = Math.round(H * dpr);
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#02040a';
    ctx.fillRect(0, 0, W, H);

    // 1. Render float slice into offscreen RGBA with Window/Level
    if (this._offCanvas.width !== displayN || this._offCanvas.height !== displayN) {
      this._offCanvas.width = displayN;
      this._offCanvas.height = displayN;
      this._imgData = this._offCtx.createImageData(displayN, displayN);
    } else if (!this._imgData) {
      this._imgData = this._offCtx.createImageData(displayN, displayN);
    }

    const pixels = this._imgData.data;
    const ww = Math.max(1e-4, vp.ww || 0.8);
    const lo = (vp.wl || 0.4) - ww * 0.5;
    const invWw = 255 / ww;
    for (let i = 0; i < sliceData.length; i++) {
      let lum = (sliceData[i] - lo) * invWw;
      if (lum < 0) lum = 0;
      else if (lum > 255) lum = 255;
      const o = i << 2;
      pixels[o] = lum;
      pixels[o + 1] = lum;
      pixels[o + 2] = lum;
      pixels[o + 3] = 255;
    }
    this._offCtx.putImageData(this._imgData, 0, 0);

    // Physical 1:1 scale (CSS px per mm)
    const scale = Math.min((W - 14) / viewPlane.fovU, (H - 14) / viewPlane.fovV);
    const drawW = viewPlane.fovU * scale;
    const drawH = viewPlane.fovV * scale;
    const cx = W * 0.5;
    const cy = H * 0.5;

    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this._offCanvas, cx - drawW * 0.5, cy - drawH * 0.5, drawW, drawH);

    // Subtle FOV box border around acquired image
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - drawW * 0.5, cy - drawH * 0.5, drawW, drawH);

    const toScreen = (xMm, yMm) => ({
      x: cx + xMm * scale,
      y: cy - yMm * scale,
    });

    // 2. Cross-reference lines from the other 2 viewports
    if (this.store.state.showCrossRefs) {
      for (let s = 0; s < 3; s++) {
        if (s === this.slot) continue;
        const otherVp = this.store.state.viewports[s];
        if (!otherVp?.seriesId) continue;
        const otherSer = this.store.getSeriesById(otherVp.seriesId);
        if (!otherSer || otherSer.status !== 'done' || !otherSer.result?.planes?.length) continue;
        const oIdx = Math.max(0, Math.min(otherSer.result.planes.length - 1, otherVp.sliceIndex));
        const otherPlane = otherSer.result.planes[oIdx];

        const color = SLOT_COLORS[s];
        const isParallel = Math.abs(dot3(viewPlane.n, otherPlane.n)) > 0.992;
        if (isParallel) {
          // Project other plane's FOV outline onto this parallel plane (like Corsmed #4/#5 on Scout TRA)
          const hu = scale3(otherPlane.u, otherPlane.fovU * 0.5);
          const hv = scale3(otherPlane.v, otherPlane.fovV * 0.5);
          const corners = [
            sub3(sub3(otherPlane.origin, hu), hv),
            sub3(add3(otherPlane.origin, hu), hv),
            add3(add3(otherPlane.origin, hu), hv),
            sub3(add3(otherPlane.origin, hv), hu),
          ].map((pt) => {
            const pr = projectPointToView(viewPlane, pt);
            return toScreen(pr.x, pr.y);
          });
          ctx.save();
          ctx.strokeStyle = color;
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(corners[0].x, corners[0].y);
          for (let k = 1; k < 4; k++) ctx.lineTo(corners[k].x, corners[k].y);
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
        } else {
          const seg = intersectPlaneWithPlane(viewPlane, otherPlane, { clipToFov: false, halfSpanMm: 220 });
          if (seg) {
            const p1 = toScreen(seg.p1.x, seg.p1.y);
            const p2 = toScreen(seg.p2.x, seg.p2.y);
            ctx.save();
            ctx.strokeStyle = color;
            ctx.globalAlpha = 0.82;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }

    // 3. Yellow prescription overlay when a sequence is being edited
    const draft = this.store.getEditingData();
    if (draft) {
      this._renderPrescriptionOverlay(ctx, W, H, scale, toScreen, viewPlane, draft.prescription);
    } else {
      this._hitState = null;
    }

    // 4. Anatomical edge labels & 4-corner DICOM telemetry overlays
    this._renderOverlays(ctx, W, H, ser, idx, viewPlane);
    ctx.restore();
  }

  _renderPrescriptionOverlay(ctx, W, H, scale, toScreen, viewPlane, presc) {
    const dotN = Math.abs(dot3(viewPlane.n, presc.n));
    const { phaseAxis, phaseIsU, fovU, fovV } = getReadPhaseAxes(presc);
    const cProj = projectPointToView(viewPlane, presc.centerMm);
    const centerScreen = toScreen(cProj.x, cProj.y);

    ctx.save();
    if (dotN > 0.72) {
      // IN-PLANE VIEW (yellow FOV box + edge resize handles + foldover arrow)
      const ux = dot3(presc.u, viewPlane.u);
      const uy = dot3(presc.u, viewPlane.v);
      const angleRad = Math.atan2(-uy, ux);
      const boxW = fovU * scale;
      const boxH = fovV * scale;
      const halfW = boxW * 0.5;
      const halfH = boxH * 0.5;

      const toWorld = (lx, ly) => {
        const c = Math.cos(angleRad);
        const s = Math.sin(angleRad);
        return {
          x: centerScreen.x + lx * c - ly * s,
          y: centerScreen.y + lx * s + ly * c,
        };
      };

      const handles = [
        { part: 'edge_top', ...toWorld(0, -halfH) },
        { part: 'edge_bottom', ...toWorld(0, halfH) },
        { part: 'edge_left', ...toWorld(-halfW, 0) },
        { part: 'edge_right', ...toWorld(halfW, 0) },
      ];
      const rotatePt = toWorld(0, -halfH - 18);

      ctx.translate(centerScreen.x, centerScreen.y);
      ctx.rotate(angleRad);

      ctx.fillStyle = 'rgba(250, 204, 21, 0.06)';
      ctx.fillRect(-halfW, -halfH, boxW, boxH);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-halfW, -halfH, boxW, boxH);

      // Rotation stem + circle
      ctx.beginPath();
      ctx.moveTo(0, -halfH);
      ctx.lineTo(0, -halfH - 18);
      ctx.stroke();
      ctx.fillStyle = this._hoverPart === 'rotate' ? '#ffffff' : '#facc15';
      ctx.beginPath();
      ctx.arc(0, -halfH - 18, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // White square resize handles on edges
      for (const hPos of [
        [0, -halfH],
        [0, halfH],
        [-halfW, 0],
        [halfW, 0],
      ]) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(hPos[0] - 4, hPos[1] - 4, 8, 8);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1;
        ctx.strokeRect(hPos[0] - 4, hPos[1] - 4, 8, 8);
      }

      // Center circle handle
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.stroke();

      // Yellow Foldover (Phase) direction arrow outside box (like Corsmed image_4)
      ctx.strokeStyle = '#facc15';
      ctx.fillStyle = '#facc15';
      ctx.lineWidth = 1.8;
      if (phaseIsU) {
        const ay = Math.min(halfH + 14, H * 0.5 - centerScreen.y - 8);
        ctx.beginPath();
        ctx.moveTo(-26, ay);
        ctx.lineTo(26, ay);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-26, ay);
        ctx.lineTo(-19, ay - 4);
        ctx.lineTo(-19, ay + 4);
        ctx.closePath();
        ctx.fill();
      } else {
        const outsideX = -halfW - 14;
        const ax = centerScreen.x + outsideX < 26 ? -halfW + 10 : outsideX;
        ctx.beginPath();
        ctx.moveTo(ax, -24);
        ctx.lineTo(ax, 24);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ax, -24);
        ctx.lineTo(ax - 4, -17);
        ctx.lineTo(ax + 4, -17);
        ctx.closePath();
        ctx.fill();
      }

      this._hitState = {
        kind: 'inplane',
        viewPlane,
        scale,
        center: centerScreen,
        angleRad,
        halfW,
        halfH,
        handles,
        rotate: rotatePt,
      };
    } else {
      // THROUGH-PLANE / OBLIQUE VIEW (slice lines + stack coverage box + tilt handle)
      const planes = getSlicePlanes(presc);
      const stepDraw = planes.length > 26 ? Math.ceil(planes.length / 26) : 1;
      const segs = [];

      for (let i = 0; i < planes.length; i++) {
        const sl = planes[i];
        const seg = intersectPlaneWithRect(viewPlane, {
          origin: sl.origin,
          u: sl.u,
          v: sl.v,
          n: sl.n,
          halfU: sl.fovU * 0.5,
          halfV: sl.fovV * 0.5,
        });
        if (seg) {
          segs.push({
            i,
            p1: toScreen(seg.p1.x, seg.p1.y),
            p2: toScreen(seg.p2.x, seg.p2.y),
          });
        }
      }

      if (segs.length > 0) {
        // Slice thickness highlight for single-slice prescriptions (like image_5) or stack fill
        if (planes.length === 1) {
          const halfThickPx = Math.max(2, presc.thicknessMm * 0.5 * scale);
          const s0 = segs[0];
          const dx = s0.p2.x - s0.p1.x;
          const dy = s0.p2.y - s0.p1.y;
          const len = Math.max(1, Math.hypot(dx, dy));
          const nx = (-dy / len) * halfThickPx;
          const ny = (dx / len) * halfThickPx;
          ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
          ctx.beginPath();
          ctx.moveTo(s0.p1.x + nx, s0.p1.y + ny);
          ctx.lineTo(s0.p2.x + nx, s0.p2.y + ny);
          ctx.lineTo(s0.p2.x - nx, s0.p2.y - ny);
          ctx.lineTo(s0.p1.x - nx, s0.p1.y - ny);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }

        for (const sg of segs) {
          const isEdge = sg.i === 0 || sg.i === planes.length - 1;
          if (!isEdge && sg.i % stepDraw !== 0) continue;
          ctx.strokeStyle = isEdge ? '#facc15' : 'rgba(250, 204, 21, 0.55)';
          ctx.lineWidth = isEdge ? 1.5 : 1.0;
          if (!isEdge) ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(sg.p1.x, sg.p1.y);
          ctx.lineTo(sg.p2.x, sg.p2.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Compute screen-space stack axis & perpendicular span for handles
      const n2u = dot3(presc.n, viewPlane.u);
      const n2v = dot3(presc.n, viewPlane.v);
      const stackLen2d = Math.hypot(n2u, n2v) || 1;
      const stackDirScreen = { x: n2u / stackLen2d, y: -n2v / stackLen2d };
      const dirScreen = { x: -stackDirScreen.y, y: stackDirScreen.x };

      let halfSpanPx = 70;
      if (segs.length > 0) {
        halfSpanPx = Math.max(24, Math.hypot(segs[0].p2.x - segs[0].p1.x, segs[0].p2.y - segs[0].p1.y) * 0.5);
      }
      const covMm = planes.length * presc.thicknessMm + Math.max(0, planes.length - 1) * presc.gapMm;
      const halfStackPx = Math.max(4, covMm * 0.5 * scale);

      // Center move circle
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(centerScreen.x, centerScreen.y, 5.5, 0, Math.PI * 2);
      ctx.stroke();

      // Rotation handle at end of line
      const rotatePt = {
        x: centerScreen.x + dirScreen.x * (halfSpanPx + 14),
        y: centerScreen.y + dirScreen.y * (halfSpanPx + 14),
      };
      ctx.fillStyle = this._hoverPart === 'rotate' ? '#ffffff' : '#facc15';
      ctx.beginPath();
      ctx.arc(rotatePt.x, rotatePt.y, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // White coverage handles if multi-slice or single slice
      const covPlus = {
        x: centerScreen.x + stackDirScreen.x * Math.max(12, halfStackPx),
        y: centerScreen.y + stackDirScreen.y * Math.max(12, halfStackPx),
      };
      const covMinus = {
        x: centerScreen.x - stackDirScreen.x * Math.max(12, halfStackPx),
        y: centerScreen.y - stackDirScreen.y * Math.max(12, halfStackPx),
      };
      for (const hPt of [covPlus, covMinus]) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(hPt.x - 3.5, hPt.y - 3.5, 7, 7);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1;
        ctx.strokeRect(hPt.x - 3.5, hPt.y - 3.5, 7, 7);
      }

      this._hitState = {
        kind: 'through',
        viewPlane,
        scale,
        center: centerScreen,
        dirScreen,
        stackDirScreen,
        halfSpanPx,
        halfStackPx,
        handles: [
          { part: 'cov_plus', ...covPlus },
          { part: 'cov_minus', ...covMinus },
        ],
        rotate: rotatePt,
      };
    }

    ctx.restore();
  }

  _renderOverlays(ctx, W, H, ser, idx, viewPlane) {
    const p = ser.protocol;
    const total = ser.result.slices.length;
    const labels = getAnatomicalLabelsForPlane(viewPlane);

    // Anatomical edge tags
    ctx.fillStyle = 'rgba(226, 232, 240, 0.86)';
    ctx.font = '600 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(labels.top, W * 0.5, 14);
    ctx.fillText(labels.bottom, W * 0.5, H - 6);
    ctx.textAlign = 'left';
    ctx.fillText(labels.left, 6, H * 0.5 + 4);
    ctx.textAlign = 'right';
    ctx.fillText(labels.right, W - 6, H * 0.5 + 4);

    // Corner DICOM metadata
    ctx.textAlign = 'left';
    ctx.font = '500 10.5px monospace';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';

    if (ser.isScout) {
      ctx.fillText(`FOV: ${Math.round(ser.prescription.fovReadMm)}×${Math.round(ser.prescription.fovPhaseMm)}mm`, 8, 16);
      ctx.fillText(`MATRIZ: ${p.matrixRead}×${p.matrixPhase}`, 8, 29);
      ctx.fillText(`TR/TE: ${fmtMs(p.tr)}/${fmtMs(p.te)} ms`, 8, 42);

      ctx.textAlign = 'right';
      ctx.fillText('Cabeza', W - 8, 16);
      ctx.fillText('Grilla: 1,2×1,2×1,2 mm', W - 8, 29);
      ctx.fillText(`#${ser.number} · Corte ${idx + 1}/${total}`, W - 8, H - 10);
    } else {
      ctx.fillText(`${ser.number} - ${p.family}`, 8, 16);
      ctx.fillText(`Corte ${idx + 1}/${total}`, 8, 29);

      const trTe = p.ti > 0 ? `TI/TR/TE: ${Math.round(p.ti)}/${Math.round(p.tr)}/${Math.round(p.te)} ms` : `TR/TE: ${Math.round(p.tr)}/${Math.round(p.te)} ms`;
      ctx.fillText(`FOV: ${Math.round(ser.prescription.fovReadMm)}×${Math.round(ser.prescription.fovPhaseMm)} mm`, 8, H - 36);
      ctx.fillText(`Matriz: ${p.matrixRead}×${p.matrixPhase}`, 8, H - 23);
      ctx.fillText(trTe, 8, H - 10);

      ctx.textAlign = 'right';
      ctx.fillText('Cabeza', W - 8, 16);
      ctx.fillText(`B0: ${ser.result.b0.toFixed(1)}T`, W - 8, 29);
      ctx.fillText('Synth-RM', W - 8, 42);

      const org = viewPlane.origin;
      ctx.fillText(`(x:${Math.round(org[0])}, y:${Math.round(org[1])}, z:${Math.round(org[2])})`, W - 8, H - 23);
      ctx.fillText(`Grosor: ${ser.prescription.thicknessMm.toFixed(2)} mm`, W - 8, H - 10);
    }
    ctx.textAlign = 'left';
  }
}
