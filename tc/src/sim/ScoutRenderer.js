// ScoutRenderer.js — Planificador interactivo sobre Topograma (estilo consola Toshiba Aquilion) y cortes axiales TC
import { computeDoseMetrics } from './CTCases.js';
import { CT_SCOUT_ASSETS, CT_AXIAL_ASSETS, getCTDatasetInfo } from './CTDatasets.js';

// Registro de imágenes radiológicas reales opcionales cargadas por el usuario (por caseId + view)
const CUSTOM_SCOUTS = new Map();
const BUILTIN_SCOUTS = new Map();
const BUILTIN_AXIALS = new Map();
const _preloadedCTCases = new Set();
const _scoutLoadListeners = new Set();
const _pendingScoutImages = new Set();

function notifyScoutListeners(caseId, view) {
  for (const fn of _scoutLoadListeners) {
    try {
      fn(caseId, view);
    } catch (_) {
      // Ignore transient listener errors
    }
  }
}

export function preloadScoutForCase(caseId, onLoad) {
  if (typeof Image === 'undefined' || !caseId) return;
  if (typeof onLoad === 'function') {
    _scoutLoadListeners.add(onLoad);
  }
  if (_preloadedCTCases.has(caseId)) return;
  _preloadedCTCases.add(caseId);

  for (const [key, src] of Object.entries(CT_SCOUT_ASSETS)) {
    const [cid, view] = key.split(':');
    if (cid !== caseId || BUILTIN_SCOUTS.has(key)) continue;
    const img = new Image();
    _pendingScoutImages.add(img);
    img.onload = () => {
      _pendingScoutImages.delete(img);
      BUILTIN_SCOUTS.set(key, img);
      if (!CUSTOM_SCOUTS.has(key)) {
        notifyScoutListeners(caseId, view);
      }
    };
    img.onerror = () => {
      _pendingScoutImages.delete(img);
      _preloadedCTCases.delete(caseId);
    };
    img.src = src;
  }

  const axSrc = CT_AXIAL_ASSETS[caseId];
  if (axSrc && !BUILTIN_AXIALS.has(caseId)) {
    const axImg = new Image();
    _pendingScoutImages.add(axImg);
    axImg.onload = () => {
      _pendingScoutImages.delete(axImg);
      BUILTIN_AXIALS.set(caseId, axImg);
      notifyScoutListeners(caseId, 'AXIAL');
    };
    axImg.onerror = () => {
      _pendingScoutImages.delete(axImg);
      _preloadedCTCases.delete(caseId);
    };
    axImg.src = axSrc;
  }
}

let _defaultsPreloaded = false;
export function preloadDefaultScouts(onLoad) {
  if (typeof Image === 'undefined') return;
  if (typeof onLoad === 'function') {
    _scoutLoadListeners.add(onLoad);
  }
  if (_defaultsPreloaded) return;
  _defaultsPreloaded = true;

  const caseIds = new Set(Object.keys(CT_AXIAL_ASSETS));
  for (const key of Object.keys(CT_SCOUT_ASSETS)) {
    const [caseId] = key.split(':');
    if (caseId) caseIds.add(caseId);
  }
  for (const caseId of caseIds) {
    preloadScoutForCase(caseId, onLoad);
  }
}

export function setCustomScoutImage(caseId, view, img) {
  CUSTOM_SCOUTS.set(`${caseId}:${view}`, img);
}

export function hasUserCustomScout(caseId, view) {
  return CUSTOM_SCOUTS.has(`${caseId}:${view}`);
}

export function getCustomScoutImage(caseId, view) {
  const key = `${caseId}:${view}`;
  return CUSTOM_SCOUTS.get(key) || BUILTIN_SCOUTS.get(key) || null;
}

export function getRealCTAxialImage(caseId) {
  return BUILTIN_AXIALS.get(caseId) || null;
}

export function clearCustomScoutImage(caseId, view) {
  CUSTOM_SCOUTS.delete(`${caseId}:${view}`);
}

export function getScoutDatasetMeta(caseId) {
  return getCTDatasetInfo(caseId);
}

function drawDeterministicNoise(ctx, width, height, count, alpha, seed = 42) {
  let s = seed >>> 0;
  const nextRand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  for (let i = 0; i < count; i++) {
    const x = (nextRand() - 0.5) * width;
    const y = (nextRand() - 0.5) * height;
    const bright = nextRand() > 0.45;
    ctx.fillStyle = bright
      ? `rgba(248, 250, 252, ${alpha})`
      : `rgba(2, 6, 23, ${alpha * 1.15})`;
    ctx.fillRect(x, y, 2, 2);
  }
}

/**
 * Calcula el desplazamiento lateral/AP máximo (en mm) permitido para que el DFOV
 * permanezca íntegramente dentro del SFOV configurado.
 */
export function getScoutMaxOffsetMm(sfovMm, fovMm) {
  return Math.max(0, ((Number(sfovMm) || 400) - (Number(fovMm) || 240)) * 0.5);
}

/**
 * Clampa un desplazamiento del centro DFOV (en mm) al rango [-maxOff, +maxOff]
 * definido por SFOV y DFOV actuales.
 */
export function clampScoutOffsetMm(offsetMm, sfovMm, fovMm) {
  const maxOff = getScoutMaxOffsetMm(sfovMm, fovMm);
  const v = Number(offsetMm);
  if (!Number.isFinite(v)) return 0;
  const clamped = Math.round(Math.max(-maxOff, Math.min(maxOff, v)));
  return clamped === 0 ? 0 : clamped;
}

/**
 * Calcula las coordenadas exactas de la caja amarilla de planificación y sus manillas
 * en el canvas del Topograma, garantizando sincronía total entre dibujo y arrastre.
 */
export function getScoutBoxGeometry(canvas, clinicalCase, state, view = 'LAT') {
  const isLat = view === 'LAT';
  const W = canvas?.width || 320;
  const H = canvas?.height || 340;
  const padTop = 30;
  const padBot = 28;
  const crop = clinicalCase?.scoutCrop || { zMin: -82, zMax: 40 };
  const spanCm = Math.max(20, crop.zMax - crop.zMin);

  const cmToY = (cm) => padTop + ((cm - crop.zMin) / spanCm) * (H - padTop - padBot);
  const yToCm = (py) => crop.zMin + ((py - padTop) / (H - padTop - padBot)) * spanCm;

  const rStart = Math.min(state.rangeStart ?? -70, state.rangeEnd ?? -48);
  const rEnd = Math.max(state.rangeStart ?? -70, state.rangeEnd ?? -48);
  const y1 = cmToY(rStart);
  const y2 = cmToY(rEnd);

  // Escala horizontal calibrada para que SFOV y DFOV nunca excedan el ancho útil del canvas
  const widthMm = crop.widthMm || 420;
  const sfovMm = Math.max(240, Math.min(500, Number(state.sfovMm) || 400));
  const fovMm = Math.max(120, Math.min(sfovMm, Number(state.fovMm) || clinicalCase?.planTarget?.fovMm || 260));
  const effectiveWidthMm = Math.max(widthMm, sfovMm);
  const mmToPxX = (W - 44) / effectiveWidthMm;
  const sfovHalfW = (sfovMm * mmToPxX) * 0.5;
  const halfW = Math.max(18, Math.min(sfovHalfW, (fovMm * mmToPxX) * 0.5));

  // Ejes horizontales ortogonales independientes:
  // - SCANOGRAM AP -> X (R/L, fovCenterXMm)
  // - SCANOGRAM LAT -> Y (A/P, fovCenterYMm)
  const maxOffMm = getScoutMaxOffsetMm(sfovMm, fovMm);
  const centerXMm = clampScoutOffsetMm(state.fovCenterXMm ?? 0, sfovMm, fovMm);
  const centerYMm = clampScoutOffsetMm(state.fovCenterYMm ?? 0, sfovMm, fovMm);
  const axisKey = isLat ? 'fovCenterYMm' : 'fovCenterXMm';
  const axisShort = isLat ? 'Y' : 'X';
  const axisLabel = isLat ? 'Y (A/P)' : 'X (R/L)';
  const centerMm = isLat ? centerYMm : centerXMm;
  const cx = W * 0.5 + centerMm * mmToPxX;
  const cy = (y1 + y2) * 0.5;
  const boxH = Math.max(18, y2 - y1);
  // Tilt (inclinación del gantry) solo aplica en el plano sagital (LAT)
  const angleRad = isLat ? (-(Number(state.tiltDeg) || 0) * Math.PI) / 180 : 0;

  const toWorld = (lx, ly) => {
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    return { x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos };
  };

  return {
    W, H, crop, spanCm,
    cmToY, yToCm, mmToPxX,
    sfovMm, sfovHalfW, fovMm, maxOffMm,
    centerXMm, centerYMm, centerMm,
    axisKey, axisShort, axisLabel,
    cx, cy, w: halfW * 2, h: boxH, halfW, halfH: boxH * 0.5,
    x1: cx - halfW, x2: cx + halfW, y1, y2,
    angleRad,
    toWorld,
    handles: {
      top: toWorld(0, -boxH * 0.5),
      bottom: toWorld(0, boxH * 0.5),
      left: toWorld(-halfW, 0),
      right: toWorld(halfW, 0),
      rotate: toWorld(0, -boxH * 0.5 - 22),
      center: { x: cx, y: cy },
    },
  };
}

/**
 * Dibuja anatomía radiográfica detallada (escala de grises tipo radiografía/scanogram)
 * enfocada en la región del caso clínico (o la imagen real cargada por el usuario).
 */
function drawRegionalScanogram(ctx, geom, clinicalCase, state, view) {
  const { W, H, cmToY } = geom;
  const customImg = getCustomScoutImage(clinicalCase?.id, view);
  if (customImg) {
    const padX = 8, padTop = 24, padBot = 24;
    const availW = W - padX * 2;
    const availH = H - padTop - padBot;
    const scale = Math.min(availW / customImg.width, availH / customImg.height);
    const dw = customImg.width * scale;
    const dh = customImg.height * scale;
    const yShiftPx = view === 'LAT' ? ((state.tableYCm ?? 0) * 1.15) : 0;

    ctx.save();
    ctx.translate(W * 0.5 - yShiftPx, padTop + availH * 0.5);
    if (state.orientation === 'FFS') ctx.rotate(Math.PI);
    if (view === 'LAT' && state.orientation === 'HFP') ctx.scale(-1, 1);
    ctx.drawImage(customImg, -dw * 0.5, -dh * 0.5, dw, dh);
    ctx.restore();
    return;
  }

  const id = clinicalCase?.id || 'craneo';
  const somatotype = clinicalCase?.patientProfile?.somatotype || 'standard';
  const lenScale = somatotype === 'pediatric' ? 0.81 : 1.0;
  const widthScale = somatotype === 'pediatric' ? 0.78 : (somatotype === 'bariatric' ? 1.32 : 1.0);
  const bodyY = (cm) => cmToY(cm * lenScale);
  const cx = W * 0.5;
  const isProne = state.orientation === 'HFP';
  const flipped = state.orientation === 'FFS';
  const yShiftPx = view === 'LAT' ? ((state.tableYCm ?? 0) * 1.15) : 0;

  ctx.save();
  if (flipped) {
    ctx.translate(W / 2, H / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-W / 2, -H / 2);
  }

  const pxPerCm = (H - 58) / geom.spanCm;

  if (id === 'craneo' || id === 'pediatrico' || id === 'senos') {
    const headCy = bodyY(-62);
    const k = (pxPerCm / 3.6) * (somatotype === 'pediatric' ? 0.84 : 1.0);
    const bx = cx - yShiftPx;

    if (view === 'LAT') {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.beginPath();
      ctx.ellipse(bx + 6 * k, headCy - 4 * k, 58 * k, 64 * k, -0.08, 0, Math.PI * 2);
      ctx.fill();

      const dir = isProne ? 1 : -1;
      ctx.fillStyle = 'rgba(203, 213, 225, 0.22)';
      ctx.beginPath();
      ctx.moveTo(bx + dir * 32 * k, headCy - 48 * k);
      ctx.lineTo(bx + dir * 56 * k, headCy - 20 * k);
      ctx.lineTo(bx + dir * 67 * k, headCy + 2 * k);
      ctx.lineTo(bx + dir * 58 * k, headCy + 14 * k);
      ctx.lineTo(bx + dir * 55 * k, headCy + 42 * k);
      ctx.lineTo(bx + dir * 18 * k, headCy + 52 * k);
      ctx.lineTo(bx - dir * 12 * k, headCy + 45 * k);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.beginPath();
      ctx.ellipse(bx - dir * 8 * k, headCy - 10 * k, 52 * k, 49 * k, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.82)';
      ctx.lineWidth = Math.max(3, 5.2 * k);
      ctx.stroke();

      const brainGrad = ctx.createRadialGradient(bx - dir * 8 * k, headCy - 12 * k, 6 * k, bx - dir * 8 * k, headCy - 12 * k, 48 * k);
      brainGrad.addColorStop(0, 'rgba(226, 232, 240, 0.34)');
      brainGrad.addColorStop(1, 'rgba(100, 116, 139, 0.16)');
      ctx.fillStyle = brainGrad;
      ctx.beginPath();
      ctx.ellipse(bx - dir * 8 * k, headCy - 10 * k, 47 * k, 44 * k, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(248, 250, 252, 0.88)';
      ctx.lineWidth = Math.max(2.2, 3.2 * k);
      ctx.beginPath();
      ctx.moveTo(bx + dir * 48 * k, headCy - 6 * k);
      ctx.lineTo(bx + dir * 16 * k, headCy + 2 * k);
      ctx.quadraticCurveTo(bx + dir * 6 * k, headCy + 10 * k, bx, headCy + 2 * k);
      ctx.lineTo(bx - dir * 14 * k, headCy + 26 * k);
      ctx.lineTo(bx - dir * 50 * k, headCy + 16 * k);
      ctx.stroke();

      ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.beginPath();
      ctx.ellipse(bx + dir * 40 * k, headCy + 2 * k, 10 * k, 9 * k, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = 'rgba(5, 10, 20, 0.8)';
      ctx.beginPath();
      ctx.ellipse(bx + dir * 14 * k, headCy + 12 * k, 8 * k, 6 * k, 0, 0, Math.PI * 2);
      ctx.ellipse(bx + dir * 36 * k, headCy + 18 * k, 9 * k, 8 * k, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(241, 245, 249, 0.62)';
      for (let v = 0; v < 3; v++) {
        ctx.fillRect(bx - dir * 16 * k, headCy + (32 + v * 15) * k, 18 * k, 11 * k);
      }
    } else {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.20)';
      ctx.beginPath();
      ctx.ellipse(cx, headCy - 4 * k, 46 * k, 54 * k, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.80)';
      ctx.lineWidth = Math.max(3, 4.5 * k);
      ctx.stroke();
      ctx.fillStyle = 'rgba(7, 11, 20, 0.72)';
      ctx.beginPath();
      ctx.ellipse(cx - 17 * k, headCy + 4 * k, 11 * k, 9 * k, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 17 * k, headCy + 4 * k, 11 * k, 9 * k, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.7)';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - 2 * k, headCy + 2 * k, 4 * k, 20 * k);
    }
  } else if (id === 'cervical') {
    const k = pxPerCm / 4.2;
    const bx = cx - yShiftPx;
    if (view === 'LAT') {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.fillRect(bx - 34 * k, bodyY(-70), 68 * k, bodyY(-26) - bodyY(-70));
      ctx.fillStyle = 'rgba(5, 8, 15, 0.75)';
      ctx.fillRect(bx - 22 * k, bodyY(-54), 10 * k, bodyY(-28) - bodyY(-54));
      ctx.fillStyle = 'rgba(248, 250, 252, 0.75)';
      for (let i = 0; i < 8; i++) {
        const vy = bodyY(-57 + i * 3.4);
        ctx.fillRect(bx + 2 * k, vy, 14 * k, 9 * k);
        ctx.fillRect(bx + 18 * k, vy + 2 * k, 12 * k, 4 * k);
      }
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(bx, bodyY(-66), 34 * k, 0, Math.PI);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.fillRect(cx - 28 * k, bodyY(-68), 56 * k, bodyY(-26) - bodyY(-68));
      ctx.fillStyle = 'rgba(248, 250, 252, 0.65)';
      for (let i = 0; i < 8; i++) {
        const vy = bodyY(-57 + i * 3.4);
        ctx.fillRect(cx - 10 * k, vy, 20 * k, 8 * k);
      }
    }
  } else if (id === 'rodilla') {
    const k = pxPerCm / 4.2;
    const bx = cx - yShiftPx;
    const kneeY = bodyY(-48);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(bx - 26 * k, bodyY(-70), 52 * k, bodyY(-25) - bodyY(-70));
    ctx.fillStyle = 'rgba(241, 245, 249, 0.68)';
    ctx.beginPath(); ctx.roundRect(bx - 16 * k, kneeY + 4 * k, 32 * k, 46 * k, 8); ctx.fill();
    ctx.beginPath(); ctx.roundRect(bx - 15 * k, kneeY - 52 * k, 30 * k, 48 * k, 8); ctx.fill();
    if (view === 'LAT') {
      ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.beginPath(); ctx.ellipse(bx - 22 * k, kneeY - 2 * k, 7 * k, 13 * k, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, kneeY - 3 * k, 12 * k, 14 * k, 0, 0, Math.PI * 2); ctx.stroke();
    }
  } else {
    const torsoW = 92 * widthScale;
    const topT = bodyY(-42);
    const botT = bodyY(28);
    if (view === 'AP') {
      if (somatotype === 'bariatric') {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.beginPath(); ctx.roundRect(cx - torsoW * 0.58, topT - 6, torsoW * 1.16, botT - topT + 14, 24); ctx.fill();
      }
      ctx.fillStyle = 'rgba(100, 116, 139, 0.24)';
      ctx.beginPath(); ctx.roundRect(cx - torsoW / 2, topT, torsoW, botT - topT, 20); ctx.fill();
      ctx.fillStyle = 'rgba(4, 7, 14, 0.72)';
      ctx.beginPath();
      ctx.ellipse(cx - 22 * widthScale, bodyY(-25), 18 * widthScale, (bodyY(-10) - bodyY(-39)) * 0.55, 0.08, 0, Math.PI * 2);
      ctx.ellipse(cx + 22 * widthScale, bodyY(-25), 18 * widthScale, (bodyY(-10) - bodyY(-39)) * 0.55, -0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.45)'; ctx.lineWidth = 1.4;
      for (let r = 0; r < 7; r++) {
        const ry = bodyY(-38 + r * 4.5);
        ctx.beginPath(); ctx.moveTo(cx - 38 * widthScale, ry); ctx.quadraticCurveTo(cx, ry - 4, cx + 38 * widthScale, ry); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(248, 250, 252, 0.52)';
      ctx.fillRect(cx - 6, bodyY(-44), 12, bodyY(20) - bodyY(-44));
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.56)'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.ellipse(cx, bodyY(16), 38 * widthScale, 18, 0, 0, Math.PI * 2); ctx.stroke();

      ctx.fillStyle = 'rgba(203, 213, 225, 0.30)';
      if (state.arms === 'up') {
        ctx.fillRect(cx - torsoW / 2 - 12, bodyY(-54), 12, bodyY(-34) - bodyY(-54));
        ctx.fillRect(cx + torsoW / 2, bodyY(-54), 12, bodyY(-34) - bodyY(-54));
      } else {
        ctx.fillRect(cx - torsoW / 2 - 15, bodyY(-36), 13, bodyY(14) - bodyY(-36));
        ctx.fillRect(cx + torsoW / 2 + 2, bodyY(-36), 13, bodyY(14) - bodyY(-36));
      }
    } else {
      const bx = cx - yShiftPx;
      const facing = isProne ? -1 : 1;
      const td = somatotype === 'bariatric' ? 68 : 48;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.beginPath(); ctx.roundRect(bx - td / 2, topT, td, botT - topT, 14); ctx.fill();
      ctx.fillStyle = 'rgba(5, 8, 15, 0.65)';
      ctx.beginPath(); ctx.ellipse(bx - facing * 5, bodyY(-25), td * 0.25, (bodyY(-10) - bodyY(-38)) * 0.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(248, 250, 252, 0.56)';
      ctx.fillRect(bx + facing * (td * 0.28) - 5, bodyY(-44), 10, bodyY(22) - bodyY(-44));
    }
  }

  ctx.restore();
}

/**
 * Dibuja el Topograma interactivo de consola TC (Toshiba Aquilion style) con regla en mm,
 * hitos anatómicos opcionales, caja amarilla de planificación rotatoria y líneas de corte.
 */
export function renderScout(canvas, clinicalCase, state, view = 'LAT', opts = {}) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const geom = getScoutBoxGeometry(canvas, clinicalCase, state, view);
  const { W, H, cmToY, cx, cy, w, h, angleRad } = geom;

  ctx.fillStyle = '#030710';
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y < H; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }

  drawRegionalScanogram(ctx, geom, clinicalCase, state, view);

  // Regla calibrada en mm en el borde izquierdo
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
  ctx.font = '9px monospace';
  const stepCm = geom.spanCm > 55 ? 10 : 5;
  const firstTick = Math.ceil(geom.crop.zMin / stepCm) * stepCm;
  for (let cm = firstTick; cm <= geom.crop.zMax; cm += stepCm) {
    const ty = cmToY(cm);
    ctx.beginPath(); ctx.moveTo(0, ty); ctx.lineTo(8, ty); ctx.stroke();
    ctx.fillText(`${cm * 10}`, 10, ty + 3);
  }

  // Línea central de isocentro en ambas proyecciones (referencia 0 mm)
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(W * 0.5, 22); ctx.lineTo(W * 0.5, H - 22); ctx.stroke();
  ctx.setLineDash([]);

  // Límites del campo físico de adquisición (SFOV / Filtro Bowtie)
  const sfovLeft = W * 0.5 - geom.sfovHalfW;
  const sfovRight = W * 0.5 + geom.sfovHalfW;
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.58)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(sfovLeft, 24); ctx.lineTo(sfovLeft, H - 24);
  ctx.moveTo(sfovRight, 24); ctx.lineTo(sfovRight, H - 24);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(94, 234, 212, 0.90)';
  ctx.font = 'bold 9px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`SFOV ${geom.sfovMm}`, Math.min(W - 6, sfovRight - 3), 34);
  ctx.textAlign = 'left';

  // Marcadores anatómicos laterales a media altura (A/P en LAT, R/L en AP)
  const isLatView = view === 'LAT';
  const orient = String(state.orientation || 'HFS').toUpperCase();
  const [leftAnat, rightAnat] = isLatView
    ? ((orient === 'HFP' || orient === 'FFS') ? ['P', 'A'] : ['A', 'P'])
    : ((orient === 'FFS' || orient === 'HFP') ? ['L', 'R'] : ['R', 'L']);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
  ctx.font = 'bold 9.5px monospace';
  ctx.fillText(leftAnat, 30, H * 0.5 + 3);
  ctx.textAlign = 'right';
  ctx.fillText(rightAnat, W - 8, H * 0.5 + 3);
  ctx.textAlign = 'left';

  // Guías de hitos anatómicos opcionales
  if (state.showScoutLandmarks && Array.isArray(clinicalCase?.planTarget?.landmarks)) {
    ctx.font = 'bold 9.5px sans-serif';
    for (const lm of clinicalCase.planTarget.landmarks) {
      const ly = cmToY(lm.zCm);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(28, ly); ctx.lineTo(W - 8, ly); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(6, 78, 59, 0.85)';
      const tw = ctx.measureText(lm.label).width + 8;
      ctx.fillRect(W - tw - 6, ly - 12, tw, 13);
      ctx.fillStyle = '#6ee7b7';
      ctx.fillText(lm.label, W - tw - 2, ly - 3);
    }
  }

  const sliceMm = Math.max(0.5, Number(state.sliceMm) || 5.0);
  const rangeMm = Math.max(10, Math.abs((state.rangeEnd ?? 0) - (state.rangeStart ?? 0)) * 10);
  const sliceCount = Math.max(1, Math.round(rangeMm / sliceMm));
  const visualSlices = Math.min(34, Math.max(3, sliceCount));

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRad);

  ctx.fillStyle = state.planConfirmed ? 'rgba(16, 185, 129, 0.14)' : 'rgba(56, 189, 248, 0.12)';
  ctx.fillRect(-w * 0.5, -h * 0.5, w, h);

  ctx.strokeStyle = state.planConfirmed ? 'rgba(110, 231, 183, 0.5)' : 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 1;
  for (let i = 1; i < visualSlices; i++) {
    const sy = -h * 0.5 + (i / visualSlices) * h;
    ctx.beginPath(); ctx.moveTo(-w * 0.5, sy); ctx.lineTo(w * 0.5, sy); ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
  ctx.setLineDash([4, 3]);
  ctx.beginPath(); ctx.moveTo(-w * 0.5, 0); ctx.lineTo(w * 0.5, 0); ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = state.planConfirmed ? '#34d399' : '#facc15';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);

  if (view === 'LAT') {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, -h * 0.5); ctx.lineTo(0, -h * 0.5 - 22); ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.beginPath(); ctx.arc(0, -h * 0.5 - 22, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  const drawSq = (hx, hy, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(hx - 4.5, hy - 4.5, 9, 9);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(hx - 4.5, hy - 4.5, 9, 9);
  };
  drawSq(0, -h * 0.5, '#facc15');
  drawSq(0, h * 0.5, '#facc15');
  drawSq(-w * 0.5, 0, '#22d3ee');
  drawSq(w * 0.5, 0, '#22d3ee');

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-7, 0); ctx.lineTo(7, 0);
  ctx.moveTo(0, -7); ctx.lineTo(0, 7);
  ctx.stroke();
  ctx.restore();

  // Línea de referencia cruzada sincronizada en Z entre LAT y AP
  if (Number.isFinite(opts?.syncZCm)) {
    const zy = cmToY(opts.syncZCm);
    if (zy >= 22 && zy <= H - 22) {
      ctx.save();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(0, zy);
      ctx.lineTo(W, zy);
      ctx.stroke();
      ctx.setLineDash([]);
      const lbl = `Z ${Math.round(opts.syncZCm * 10)} mm`;
      ctx.font = 'bold 9px monospace';
      const tw = ctx.measureText(lbl).width;
      ctx.fillStyle = 'rgba(8, 47, 73, 0.9)';
      ctx.fillRect(W - tw - 12, zy - 12, tw + 8, 12);
      ctx.fillStyle = '#67e8f9';
      ctx.fillText(lbl, W - tw - 8, zy - 3);
      ctx.restore();
    }
  }

  ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
  ctx.fillRect(0, 0, W, 22);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 10.5px monospace';
  ctx.fillText(view === 'LAT' ? 'SCANOGRAM LAT (PLAN)' : 'SCANOGRAM AP', 8, 15);
  ctx.fillStyle = view === 'LAT' ? '#facc15' : '#94a3b8';
  ctx.textAlign = 'right';
  ctx.fillText(view === 'LAT' ? `${state.orientation} · Tilt ${state.tiltDeg ?? 0}°` : `${state.orientation} · Eje R/L`, W - 8, 15);
  ctx.textAlign = 'left';

  // Etiqueta independiente de desplazamiento horizontal del eje propio (Y en LAT, X en AP)
  const dispMm = Math.round(geom.centerMm);
  const dispSign = dispMm > 0 ? '+' : '';
  const axisBadge = `${geom.axisLabel}: ${dispSign}${dispMm} mm`;
  ctx.font = 'bold 9px monospace';
  const abW = ctx.measureText(axisBadge).width + 10;
  ctx.fillStyle = 'rgba(8, 47, 73, 0.88)';
  ctx.fillRect(30, 25, abW, 14);
  ctx.strokeStyle = dispMm !== 0 ? 'rgba(251, 191, 36, 0.72)' : 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(30, 25, abW, 14);
  ctx.fillStyle = dispMm !== 0 ? '#fde68a' : '#7dd3fc';
  ctx.fillText(axisBadge, 35, 35);

  const dose = computeDoseMetrics(state, clinicalCase);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
  ctx.fillRect(0, H - 22, W, 22);
  ctx.fillStyle = dose.alaraStatus === 'danger' ? '#f87171' : (dose.alaraStatus === 'warn' ? '#fbbf24' : '#e2e8f0');
  ctx.font = 'bold 9.5px monospace';
  ctx.fillText(`SFOV ${geom.sfovMm} · DFOV ${Math.round(geom.fovMm)}mm · ${sliceCount}c · DLP ${dose.dlp}`, 8, H - 7);
}

/**
 * Hit-test sobre la caja de planificación del Topograma.
 */
export function hitTestScout(canvas, px, py, clinicalCase, state, view = 'LAT') {
  if (!canvas || !state?.scoutAcquired) return null;
  const geom = getScoutBoxGeometry(canvas, clinicalCase, state, view);
  const { handles, cx, cy, halfW, halfH, angleRad } = geom;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const pt = { x: px, y: py };

  if (view === 'LAT' && dist(pt, handles.rotate) <= 13) return 'rotate';
  if (dist(pt, handles.top) <= 13) return 'top';
  if (dist(pt, handles.bottom) <= 13) return 'bottom';
  if (dist(pt, handles.left) <= 13) return 'left';
  if (dist(pt, handles.right) <= 13) return 'right';

  const dx = px - cx;
  const dy = py - cy;
  const cos = Math.cos(-angleRad);
  const sin = Math.sin(-angleRad);
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;

  if (Math.abs(lx) <= halfW + 6 && Math.abs(ly - (-halfH)) <= 8) return 'top';
  if (Math.abs(lx) <= halfW + 6 && Math.abs(ly - halfH) <= 8) return 'bottom';
  if (Math.abs(ly) <= halfH + 6 && Math.abs(lx - (-halfW)) <= 8) return 'left';
  if (Math.abs(ly) <= halfH + 6 && Math.abs(lx - halfW) <= 8) return 'right';
  if (Math.abs(lx) <= halfW && Math.abs(ly) <= halfH) return 'move';
  return null;
}

/**
 * Convierte un arrastre de puntero en un parche de estado para TCGame.
 */
export function applyScoutDrag(part, px, py, dragStart, canvas, clinicalCase, state, view = 'LAT') {
  const geom = getScoutBoxGeometry(canvas, clinicalCase, state, view);
  const zMin = geom.crop.zMin;
  const zMax = geom.crop.zMax;

  if (part === 'rotate') {
    if (view !== 'LAT') return null;
    const ang = Math.atan2(py - geom.cy, px - geom.cx);
    let deg = Math.round(((ang + Math.PI / 2) * 180) / Math.PI);
    deg = Math.max(-25, Math.min(25, -deg));
    return { tiltDeg: deg };
  }

  if (part === 'top' || part === 'bottom') {
    const cm = Math.round(Math.max(zMin, Math.min(zMax, geom.yToCm(py))));
    const s0 = Math.min(state.rangeStart, state.rangeEnd);
    const e0 = Math.max(state.rangeStart, state.rangeEnd);
    if (part === 'top') {
      return { rangeStart: Math.min(e0 - 6, cm), rangeEnd: e0 };
    }
    return { rangeStart: s0, rangeEnd: Math.max(s0 + 6, cm) };
  }

  if (part === 'left' || part === 'right') {
    const oldFovMm = Number(dragStart?.fovMm ?? state.fovMm ?? 240);
    const cos = Math.cos(-geom.angleRad);
    const sin = Math.sin(-geom.angleRad);
    let targetHalfMm;
    if (dragStart && Number.isFinite(dragStart.px) && Number.isFinite(dragStart.py)) {
      const dx = px - dragStart.px;
      const dy = py - dragStart.py;
      const deltaLocalX = dx * cos - dy * sin;
      const deltaHalfMm = (part === 'right' ? deltaLocalX : -deltaLocalX) / geom.mmToPxX;
      targetHalfMm = oldFovMm * 0.5 + deltaHalfMm;
    } else {
      const oldCxMm = clampScoutOffsetMm(dragStart?.[geom.axisKey] ?? geom.centerMm, geom.sfovMm, oldFovMm);
      const oldCxPx = geom.W * 0.5 + oldCxMm * geom.mmToPxX;
      const dx = px - oldCxPx;
      const dy = py - geom.cy;
      const localX = dx * cos - dy * sin;
      const ptrMm = oldCxMm + localX / geom.mmToPxX;
      targetHalfMm = part === 'right' ? (ptrMm - oldCxMm) : (oldCxMm - ptrMm);
    }
    const fovMm = Math.max(120, Math.min(geom.sfovMm, Math.round((Math.max(60, targetHalfMm) * 2) / 5) * 5));
    return { fovMm };
  }

  if (part === 'move' && dragStart) {
    const deltaCm = Math.round(geom.yToCm(py) - geom.yToCm(dragStart.py));
    const start0 = Math.min(dragStart.rangeStart, dragStart.rangeEnd);
    const span = Math.abs(dragStart.rangeEnd - dragStart.rangeStart);
    let ns = start0 + deltaCm;
    let ne = ns + span;
    if (ns < zMin) { ns = zMin; ne = zMin + span; }
    if (ne > zMax) { ne = zMax; ns = zMax - span; }
    const deltaHorizMm = Math.round(((px - dragStart.px) / geom.mmToPxX) / 2) * 2;
    const startCenterMm = clampScoutOffsetMm(dragStart[geom.axisKey] ?? 0, geom.sfovMm, geom.fovMm);
    const newCenterMm = clampScoutOffsetMm(startCenterMm + deltaHorizMm, geom.sfovMm, geom.fovMm);
    return { rangeStart: Math.round(ns), rangeEnd: Math.round(ne), [geom.axisKey]: newCenterMm };
  }

  return null;
}

/**
 * Dibuja un corte axial TC sintético (adquirido o ideal) para los 10 protocolos clínicos,
 * reflejando artefactos de posicionamiento, falta de contraste IV, FOV estrecho y ruido cuántico.
 */
export function renderAxialResult(canvas, clinicalCase, evalResult, isIdeal = false) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const cx = W / 2;
  const cy = H / 2;

  ctx.fillStyle = '#03050a';
  ctx.fillRect(0, 0, W, H);

  const art = isIdeal ? {} : (evalResult?.artifacts || {});

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, W * 0.45, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, W, H);

  const offsetY = art.offCenterMagnification ? -20 : 0;
  const scale = (art.offCenterMagnification ? 1.12 : 1.0) * (art.fovClipped ? 1.28 : 1.0);

  ctx.translate(cx, cy + offsetY);
  if (art.invertedOrientation) ctx.scale(-1, -1);
  ctx.scale(scale, scale);

  const id = clinicalCase.id;
  const hasGoodContrast = isIdeal || !art.missingContrast;
  const realAxialImg = getRealCTAxialImage(id);
  const useRealAxial = Boolean(
    realAxialImg &&
    (realAxialImg.complete === undefined || realAxialImg.complete) &&
    (realAxialImg.naturalWidth === undefined || realAxialImg.naturalWidth > 0)
  );

  if (useRealAxial) {
    const drawSide = W * 0.90;
    ctx.save();
    if (!isIdeal && art.missingContrast && 'filter' in ctx) {
      ctx.filter = 'contrast(0.82) brightness(0.90)';
    }
    ctx.drawImage(realAxialImg, -drawSide * 0.5, -drawSide * 0.5, drawSide, drawSide);
    ctx.restore();
    if ('filter' in ctx) ctx.filter = 'none';

    if ((id === 'craneo' || id === 'pediatrico') && art.lensIrradiation) {
      const k = id === 'pediatrico' ? 0.80 : 1.0;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
      ctx.beginPath(); ctx.arc(-21 * k, -51 * k, 7.5 * k, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(21 * k, -51 * k, 7.5 * k, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 8.5px monospace';
      ctx.fillText('CRISTALINOS EXPUESTOS', -56, -63);
    }
  } else {
    if (id === 'craneo' || id === 'pediatrico') {
      const k = id === 'pediatrico' ? 0.80 : 1.0;
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath(); ctx.ellipse(0, 0, 56 * k, 68 * k, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.beginPath(); ctx.ellipse(0, 0, (id === 'pediatrico' ? 50 : 48) * k, (id === 'pediatrico' ? 62 : 60) * k, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, -56 * k); ctx.lineTo(0, 56 * k); ctx.stroke();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath(); ctx.ellipse(-10 * k, -4 * k, 5.5 * k, 14 * k, 0.25, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(10 * k, -4 * k, 5.5 * k, 14 * k, -0.25, 0, Math.PI * 2); ctx.fill();

      if (art.lensIrradiation) {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); ctx.arc(-21 * k, -51 * k, 7.5 * k, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(21 * k, -51 * k, 7.5 * k, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.font = 'bold 8.5px monospace';
        ctx.fillText('CRISTALINOS EXPUESTOS', -56, -63);
      }
    } else if (id === 'senos') {
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath(); ctx.ellipse(0, 2, 54, 64, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#475569';
      ctx.beginPath(); ctx.ellipse(0, 4, 46, 56, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#070b12';
      ctx.beginPath(); ctx.ellipse(-20, -18, 14, 15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.beginPath(); ctx.ellipse(20, -18, 14, 15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#070b12';
      ctx.beginPath(); ctx.ellipse(20, -21, 9, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-5, -42, 10, 28);
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(0, -42); ctx.lineTo(0, -14); ctx.stroke();
      ctx.fillStyle = '#090d16';
      ctx.beginPath(); ctx.ellipse(0, 4, 12, 9, 0, 0, Math.PI * 2); ctx.fill();
    } else if (id === 'torax') {
      ctx.fillStyle = '#475569';
      ctx.beginPath(); ctx.ellipse(0, 0, 70, 50, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#070b12';
      ctx.beginPath(); ctx.ellipse(-30, 0, 24, 34, 0.15, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(30, 0, 24, 34, -0.15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath(); ctx.arc(-34, -8, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath(); ctx.ellipse(6, -8, 18, 22, -0.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.arc(0, 32, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-7, -42, 14, 6);
    } else if (id === 'angio_aorta') {
      ctx.fillStyle = '#475569';
      ctx.beginPath(); ctx.ellipse(0, 0, 70, 50, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#070b12';
      ctx.beginPath(); ctx.ellipse(-32, 4, 22, 26, 0.15, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(32, 4, 22, 26, -0.15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.beginPath(); ctx.ellipse(0, -10, 24, 24, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.arc(0, 32, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-7, -43, 14, 5);
      const aortaFill = hasGoodContrast ? '#f8fafc' : '#526072';
      const aortaGlow = hasGoodContrast ? '#38bdf8' : '#334155';
      ctx.strokeStyle = aortaGlow;
      ctx.lineWidth = hasGoodContrast ? 2 : 1;
      ctx.fillStyle = aortaFill;
      ctx.beginPath(); ctx.arc(-6, -16, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(8, 14, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (hasGoodContrast) {
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(-14, -19); ctx.quadraticCurveTo(-6, -14, 2, -13); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, 12); ctx.quadraticCurveTo(8, 16, 16, 14); ctx.stroke();
      }
    } else if (id === 'abdomen') {
      ctx.fillStyle = '#475569';
      ctx.beginPath(); ctx.ellipse(0, 0, 72, 52, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = hasGoodContrast ? '#94a3b8' : '#5a6778';
      ctx.beginPath(); ctx.ellipse(-26, -6, 26, 20, -0.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(34, 8, 14, 10, 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = hasGoodContrast ? '#f1f5f9' : '#64748b';
      ctx.beginPath(); ctx.arc(-10, -2, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, 14, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.ellipse(16, -16, 11, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.arc(0, 34, 10, 0, Math.PI * 2); ctx.fill();
    } else if (id === 'urotac') {
      ctx.fillStyle = '#475569';
      ctx.beginPath(); ctx.ellipse(0, 0, 68, 50, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.arc(0, -28, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#78889c';
      ctx.beginPath(); ctx.ellipse(-24, -14, 14, 11, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(24, -14, 14, 11, 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath(); ctx.ellipse(0, 20, 24, 16, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(14, 9, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(14, 9, 7, 0, Math.PI * 2); ctx.stroke();
    } else if (id === 'bariatrico') {
      ctx.fillStyle = '#263244';
      ctx.beginPath(); ctx.ellipse(0, 0, 82, 68, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#475569';
      ctx.beginPath(); ctx.ellipse(0, 2, 58, 44, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = hasGoodContrast ? '#94a3b8' : '#586578';
      ctx.beginPath(); ctx.ellipse(-20, -4, 22, 17, -0.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(28, 6, 12, 9, 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = hasGoodContrast ? '#f1f5f9' : '#64748b';
      ctx.beginPath(); ctx.arc(0, 12, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(-9, -1, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.arc(0, 29, 9.5, 0, Math.PI * 2); ctx.fill();
    } else if (id === 'cervical') {
      ctx.fillStyle = '#475569';
      ctx.beginPath(); ctx.ellipse(0, 0, 48, 44, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#090d16';
      ctx.beginPath(); ctx.arc(0, -18, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.ellipse(0, 8, 14, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 20, 10, 0, Math.PI); ctx.stroke();
    } else {
      ctx.fillStyle = '#475569';
      ctx.beginPath(); ctx.ellipse(0, 0, 48, 48, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath(); ctx.ellipse(-15, 6, 15, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(15, 6, 15, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(8, -4); ctx.lineTo(22, 16); ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath(); ctx.ellipse(0, -28, 14, 7, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  if (art.beamHardening) {
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath(); ctx.ellipse(-78, 0, 12, 16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(78, 0, 12, 16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = 2;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath(); ctx.moveTo(-82, i * 6); ctx.lineTo(82, -i * 5); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(-78, i * 9 + 3); ctx.lineTo(78, i * 7 - 3); ctx.stroke();
    }
  }

  if (!isIdeal && art.highNoise) {
    drawDeterministicNoise(ctx, W, H, 1300, 0.24, 1337);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.16)';
    ctx.lineWidth = 1;
    for (let y = -34; y <= 34; y += 5) {
      ctx.beginPath(); ctx.moveTo(-78, y); ctx.lineTo(78, y + ((y % 2 === 0) ? 2 : -2)); ctx.stroke();
    }
  } else if (!isIdeal && (evalResult?.doseImpactPct > 15 || art.wrongRegion)) {
    drawDeterministicNoise(ctx, W, H, 220, 0.10, 77);
  }

  ctx.restore();

  ctx.fillStyle = isIdeal ? '#34d399' : '#38bdf8';
  ctx.font = 'bold 10px monospace';
  ctx.fillText(isIdeal ? 'REFERENCIA IDEAL' : 'CORTE ADQUIRIDO', 8, 14);
  if (useRealAxial) {
    ctx.fillStyle = 'rgba(103, 232, 249, 0.85)';
    ctx.font = 'bold 8.5px monospace';
    ctx.textAlign = 'right';
    ctx.fillText('BD REAL', W - 8, 14);
    ctx.textAlign = 'left';
  }
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 10px monospace';
  ctx.fillText(clinicalCase.target.orientation, 8, H - 8);

  if (clinicalCase.contrast?.required) {
    ctx.fillStyle = hasGoodContrast ? '#22d3ee' : '#f87171';
    ctx.fillText(hasGoodContrast ? 'IV OK' : 'SIN IV', W - 40, H - 8);
  }

  if (!isIdeal) {
    let warnY = 28;
    ctx.font = 'bold 9px monospace';
    if (art.wrongRegion) {
      ctx.fillStyle = '#f87171';
      ctx.fillText('⚠ REGIÓN DESCENTRADA', 8, warnY);
      warnY += 12;
    }
    if (art.fovClipped) {
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('⚠ FOV RECORTADO', 8, warnY);
      warnY += 12;
    }
    if (art.missingContrast) {
      ctx.fillStyle = '#fb923c';
      ctx.fillText('⚠ FALTA CONTRASTE IV', 8, warnY);
      warnY += 12;
    }
    if (art.highNoise) {
      ctx.fillStyle = '#facc15';
      ctx.fillText('⚠ RUIDO CUÁNTICO', 8, warnY);
    }
  }
}
