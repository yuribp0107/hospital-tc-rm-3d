// MRIVolumeMPR.js — Motor MPR 3D multi-anatomía offline (Encéfalo Chris 3.0T + 5 regiones MSK CC BY 4.0)
import { MRI_VOLUME_CATALOG, getMRIVolumeMeta } from './MRIDatasets.js';

const LOADED_BY_ANATOMY = new Map();
const _loadingKeys = new Set();
const _pendingVolumeImgs = new Set();
const _volumeListeners = new Set();
const _localizerCanvasCache = new Map();
const MAX_LOCALIZER_CACHE_ENTRIES = 126;

function clampVal(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clampVal((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Construye el descriptor de volumen 3D RAS+ a partir de un buffer Uint8 lineal (nx*ny*nz).
 */
export function createVolumeFromBuffer(data, meta = MRI_VOLUME_CATALOG.brain) {
  const nx = meta?.nx ?? MRI_VOLUME_CATALOG.brain.nx;
  const ny = meta?.ny ?? MRI_VOLUME_CATALOG.brain.ny;
  const nz = meta?.nz ?? MRI_VOLUME_CATALOG.brain.nz;
  const voxelMm = meta?.voxelMm ?? MRI_VOLUME_CATALOG.brain.voxelMm;
  const originRas = Array.isArray(meta?.originRas) ? [...meta.originRas] : [...MRI_VOLUME_CATALOG.brain.originRas];
  const rasMin = [originRas[0], originRas[1], originRas[2]];
  const rasMax = [
    originRas[0] + Math.max(0, nx - 1) * voxelMm,
    originRas[1] + Math.max(0, ny - 1) * voxelMm,
    originRas[2] + Math.max(0, nz - 1) * voxelMm,
  ];
  const cRas = [
    0.5 * (rasMin[0] + rasMax[0]),
    0.5 * (rasMin[1] + rasMax[1]),
    0.5 * (rasMin[2] + rasMax[2]),
  ];
  return { nx, ny, nz, voxelMm, originRas, rasMin, rasMax, cRas, data };
}

/**
 * Decodifica un mosaico 2D RGBA (cols*nx × rows*ny) hacia un volumen 3D Uint8Array.
 */
export function extractVolumeFromMosaicRGBA(rgba, width, height, meta = MRI_VOLUME_CATALOG.brain) {
  const nx = meta?.nx ?? MRI_VOLUME_CATALOG.brain.nx;
  const ny = meta?.ny ?? MRI_VOLUME_CATALOG.brain.ny;
  const nz = meta?.nz ?? MRI_VOLUME_CATALOG.brain.nz;
  const cols = meta?.cols ?? MRI_VOLUME_CATALOG.brain.cols;
  const rowsNeeded = Math.ceil(nz / cols);
  if (!rgba || width < cols * nx || height < rowsNeeded * ny) {
    throw new Error(`Invalid mosaic dimensions ${width}x${height} for ${nx}x${ny}x${nz} (${cols} cols)`);
  }
  const out = new Uint8Array(nx * ny * nz);
  for (let z = 0; z < nz; z += 1) {
    const tx = (z % cols) * nx;
    const ty = Math.floor(z / cols) * ny;
    const sliceOffset = z * nx * ny;
    for (let y = 0; y < ny; y += 1) {
      const srcRow = (ty + y) * width + tx;
      const dstRow = sliceOffset + y * nx;
      for (let x = 0; x < nx; x += 1) {
        out[dstRow + x] = rgba[(srcRow + x) * 4];
      }
    }
  }
  return createVolumeFromBuffer(out, meta);
}

/**
 * Muestreo trilineal exacto en coordenadas estereotáxicas RAS+ (mm).
 */
export function sampleVolumeRAS(vol, xRas, yRas, zRas) {
  if (!vol || !vol.data) return 0;
  const { nx, ny, nz, voxelMm, originRas, data } = vol;
  const fi = (xRas - originRas[0]) / voxelMm;
  const fj = (yRas - originRas[1]) / voxelMm;
  const fk = (zRas - originRas[2]) / voxelMm;
  if (fi < 0 || fi > nx - 1 || fj < 0 || fj > ny - 1 || fk < 0 || fk > nz - 1) {
    return 0;
  }

  const i0 = nx > 1 ? Math.min(nx - 2, Math.floor(fi)) : 0;
  const j0 = ny > 1 ? Math.min(ny - 2, Math.floor(fj)) : 0;
  const k0 = nz > 1 ? Math.min(nz - 2, Math.floor(fk)) : 0;
  const dx = nx > 1 ? 1 : 0;
  const dy = ny > 1 ? nx : 0;
  const dz = nz > 1 ? nx * ny : 0;

  const ti = fi - i0;
  const tj = fj - j0;
  const tk = fk - k0;
  const base = i0 + j0 * nx + k0 * (nx * ny);

  const c00 = data[base] * (1 - ti) + data[base + dx] * ti;
  const c10 = data[base + dy] * (1 - ti) + data[base + dy + dx] * ti;
  const c01 = data[base + dz] * (1 - ti) + data[base + dz + dx] * ti;
  const c11 = data[base + dz + dy] * (1 - ti) + data[base + dz + dy + dx] * ti;

  const c0 = c00 * (1 - tj) + c10 * tj;
  const c1 = c01 * (1 - tj) + c11 * tj;
  return c0 * (1 - tk) + c1 * tk;
}

/**
 * Rotación 3D X -> Y -> Z en espacio RAS+.
 */
export function rotateVec3RAS(v, pitchRad, rollRad, yawRad) {
  const cp = Math.cos(pitchRad);
  const sp = Math.sin(pitchRad);
  const cr = Math.cos(rollRad);
  const sr = Math.sin(rollRad);
  const cy = Math.cos(yawRad);
  const sy = Math.sin(yawRad);

  const x1 = v[0];
  const y1 = v[1] * cp - v[2] * sp;
  const z1 = v[1] * sp + v[2] * cp;

  const x2 = x1 * cr + z1 * sr;
  const y2 = y1;
  const z2 = -x1 * sr + z1 * cr;

  return [x2 * cy - y2 * sy, x2 * sy + y2 * cy, z2];
}

/**
 * Base ortonormal (uAxis, vAxis, nAxis) alineada con los ángulos del bloque triplanar en MRIPlannerRenderer.
 */
export function computePlaneBasisRAS(planeMode = 'AXIAL', sagAngleDeg = 0, corAngleDeg = 0, axAngleDeg = 0) {
  const mode = String(planeMode || 'AXIAL').toUpperCase();
  let baseU = [-1, 0, 0];
  let baseV = [0, -1, 0];
  let baseN = [0, 0, 1];
  if (mode === 'CORONAL') {
    baseU = [-1, 0, 0];
    baseV = [0, 0, -1];
    baseN = [0, 1, 0];
  } else if (mode === 'SAGITTAL') {
    baseU = [0, -1, 0];
    baseV = [0, 0, -1];
    baseN = [-1, 0, 0];
  }

  const pitchRad = -((Number(sagAngleDeg) || 0) * Math.PI) / 180;
  const rollRad = ((Number(corAngleDeg) || 0) * Math.PI) / 180;
  const yawRad = -((Number(axAngleDeg) || 0) * Math.PI) / 180;

  return {
    uAxis: rotateVec3RAS(baseU, pitchRad, rollRad, yawRad),
    vAxis: rotateVec3RAS(baseV, pitchRad, rollRad, yawRad),
    nAxis: rotateVec3RAS(baseN, pitchRad, rollRad, yawRad),
  };
}

/**
 * Señal multiparamétrica dual (T1 SE, T2 TSE, FLAIR, STIR) combinando volúmenes emparejados T1 + T2 (Encéfalo).
 */
export function computeSequenceSignal(v1Raw, v2Raw, sequenceType = 'T2 TSE') {
  const v1 = clampVal(v1Raw / 255, 0, 1);
  const v2 = clampVal(v2Raw / 255, 0, 1);
  const seq = String(sequenceType || 'T2 TSE').toUpperCase();

  if (seq.includes('T1')) {
    return clampVal(v1, 0, 1) * 255;
  }
  if (seq.includes('FLAIR')) {
    const excess = v2 - 0.78 * v1;
    const csfSupp = smoothstep(0.06, 0.34, excess);
    return clampVal(v2 * (1 - 0.94 * csfSupp) * 1.48, 0, 1) * 255;
  }
  if (seq.includes('STIR')) {
    const fatSupp = smoothstep(0.76, 0.94, v1) * smoothstep(0.28, 0.55, v2);
    return clampVal((v2 * (1 - 0.85 * fatSupp) - 0.08 * smoothstep(0.60, 0.85, v1)) * 1.12, 0, 1) * 255;
  }
  return clampVal(v2, 0, 1) * 255;
}

/**
 * Contraste fotométrico para volúmenes MSK mono-contraste: preserva el contraste nativo exacto
 * y aplica curvas suaves diferenciadas cuando se selecciona otra ponderación en resultados.
 */
export function computeSingleVolumeSequenceSignal(vRaw, nativeContrast = 'T2', sequenceType = 'T2 TSE') {
  const n = Number(vRaw);
  const raw = clampVal(Number.isFinite(n) ? n : 0, 0, 255);
  if (raw <= 0) return 0;

  const v = raw / 255;
  const nat = String(nativeContrast || 'T2').toUpperCase();
  const seq = String(sequenceType || 'T2 TSE').toUpperCase();

  if (
    (nat === 'T2' && seq.includes('T2')) ||
    (nat === 'STIR' && seq.includes('STIR')) ||
    (nat === 'T1' && seq.includes('T1'))
  ) {
    return raw;
  }

  if (nat === 'T2') {
    if (seq.includes('STIR')) {
      const fluid = smoothstep(0.70, 0.92, v);
      return clampVal((Math.pow(v, 1.42) * 0.85 + fluid * 0.22) * 1.05, 0, 1) * 255;
    }
    if (seq.includes('FLAIR')) {
      const csf = smoothstep(0.76, 0.95, v);
      return clampVal(Math.pow(v, 0.82) * 1.06 * (1 - 0.62 * csf), 0, 1) * 255;
    }
    if (seq.includes('T1')) {
      const csf = smoothstep(0.76, 0.96, v);
      const marrowBell = Math.exp(-Math.pow((v - 0.52) / 0.18, 2));
      return clampVal((Math.pow(v, 0.90) * 0.95 + 0.20 * marrowBell) * (1 - 0.72 * csf), 0, 1) * 255;
    }
    return raw;
  }

  if (nat === 'STIR') {
    if (seq.includes('T2')) {
      return clampVal(Math.pow(v, 0.90) * 1.05, 0, 1) * 255;
    }
    if (seq.includes('FLAIR')) {
      const fluid = smoothstep(0.78, 0.96, v);
      return clampVal(Math.pow(v, 0.85) * (1 - 0.58 * fluid) * 1.04, 0, 1) * 255;
    }
    if (seq.includes('T1')) {
      const fluid = smoothstep(0.76, 0.96, v);
      return clampVal(Math.pow(v, 0.78) * 1.02 * (1 - 0.45 * fluid), 0, 1) * 255;
    }
    return raw;
  }

  // Nativos T1 / GRE (muñeca, cadera)
  if (seq.includes('T1')) {
    return nat === 'GRE' ? clampVal(Math.pow(v, 0.94) * 1.03, 0, 1) * 255 : raw;
  }
  if (seq.includes('STIR')) {
    const fatHi = smoothstep(0.66, 0.92, v);
    return clampVal(Math.pow(v, 1.15) * (1 - 0.48 * fatHi) * 1.04, 0, 1) * 255;
  }
  if (seq.includes('T2')) {
    return clampVal(Math.pow(v, 0.92) * 1.04, 0, 1) * 255;
  }
  if (seq.includes('FLAIR')) {
    return clampVal(Math.pow(v, 1.05), 0, 1) * 255;
  }
  return raw;
}

/**
 * Renderiza un corte localizador ortogonal en escala de grises RGBA (orientación radiológica RAS+).
 */
export function renderLocalizerPixels(
  vol,
  planeKey = 'AX',
  slicePosMm = 0,
  width = 220,
  height = 220,
  fovMm = MRI_VOLUME_CATALOG.brain.localizerFovMm
) {
  const out = new Uint8ClampedArray(width * height * 4);
  if (!vol || !vol.cRas) return out;
  const plane = String(planeKey || 'AX').toUpperCase();
  const [cRasX, cRasY, cRasZ] = vol.cRas;
  const denomX = Math.max(1, width - 1);
  const denomY = Math.max(1, height - 1);

  for (let py = 0; py < height; py += 1) {
    const offVmm = ((py / denomY) - 0.5) * fovMm;
    for (let px = 0; px < width; px += 1) {
      const offUmm = ((px / denomX) - 0.5) * fovMm;
      let xRas = 0;
      let yRas = 0;
      let zRas = 0;
      if (plane === 'SAG') {
        xRas = cRasX - slicePosMm;
        yRas = cRasY - offUmm;
        zRas = cRasZ - offVmm;
      } else if (plane === 'COR') {
        xRas = cRasX - offUmm;
        yRas = cRasY + slicePosMm;
        zRas = cRasZ - offVmm;
      } else {
        xRas = cRasX - offUmm;
        yRas = cRasY - offVmm;
        zRas = cRasZ + slicePosMm;
      }
      const lum = clampVal(Math.round(sampleVolumeRAS(vol, xRas, yRas, zRas)), 0, 255);
      const idx = (py * width + px) * 4;
      out[idx] = lum;
      out[idx + 1] = lum;
      out[idx + 2] = lum;
      out[idx + 3] = 255;
    }
  }
  return out;
}

/**
 * Renderiza un corte oblicuo MPR real (dual T1+T2 o mono-contraste MSK) con angulación triplanar
 * y artefacto de plegamiento (wrap-around) exclusivo en la dirección de fase.
 */
export function renderObliquePixels({
  vol1,
  vol2 = null,
  nativeContrast = 'T2',
  planeMode = 'AXIAL',
  sagAngleDeg = 0,
  corAngleDeg = 0,
  axAngleDeg = 0,
  centerNorm = { x: 0.5, y: 0.5, z: 0.5 },
  spanUMm = 220,
  spanVMm = 200,
  phaseAlongU = true,
  sequenceType = 'T2 TSE',
  enableWrap = false,
  sliceOffsetMm = 0,
  width = 210,
  height = 210,
  fovLocalizerMm = MRI_VOLUME_CATALOG.brain.localizerFovMm,
} = {}) {
  const out = new Uint8ClampedArray(width * height * 4);
  const refVol = vol1 || vol2;
  if (!refVol || !refVol.cRas) return out;

  const nxNorm = Number.isFinite(Number(centerNorm?.x)) ? Number(centerNorm.x) : 0.5;
  const nyNorm = Number.isFinite(Number(centerNorm?.y)) ? Number(centerNorm.y) : 0.5;
  const nzNorm = Number.isFinite(Number(centerNorm?.z)) ? Number(centerNorm.z) : 0.5;

  const { uAxis, vAxis, nAxis } = computePlaneBasisRAS(planeMode, sagAngleDeg, corAngleDeg, axAngleDeg);
  const sliceOriginRas = [
    refVol.cRas[0] - (nxNorm - 0.5) * fovLocalizerMm + nAxis[0] * sliceOffsetMm,
    refVol.cRas[1] - (nyNorm - 0.5) * fovLocalizerMm + nAxis[1] * sliceOffsetMm,
    refVol.cRas[2] - (nzNorm - 0.5) * fovLocalizerMm + nAxis[2] * sliceOffsetMm,
  ];

  const isDual = Boolean(vol1 && vol2);
  const sampleContrast = (su, sv) => {
    const xR = sliceOriginRas[0] + uAxis[0] * su + vAxis[0] * sv;
    const yR = sliceOriginRas[1] + uAxis[1] * su + vAxis[1] * sv;
    const zR = sliceOriginRas[2] + uAxis[2] * su + vAxis[2] * sv;
    if (isDual) {
      const v1 = sampleVolumeRAS(vol1, xR, yR, zR);
      const v2 = sampleVolumeRAS(vol2, xR, yR, zR);
      return computeSequenceSignal(v1, v2, sequenceType);
    }
    const vSingle = sampleVolumeRAS(refVol, xR, yR, zR);
    return computeSingleVolumeSequenceSignal(vSingle, nativeContrast, sequenceType);
  };

  const denomX = Math.max(1, width - 1);
  const denomY = Math.max(1, height - 1);

  for (let py = 0; py < height; py += 1) {
    const sv = ((py / denomY) - 0.5) * spanVMm;
    for (let px = 0; px < width; px += 1) {
      const su = ((px / denomX) - 0.5) * spanUMm;
      let val = sampleContrast(su, sv);
      if (enableWrap) {
        if (phaseAlongU) {
          val += 0.82 * (sampleContrast(su + spanUMm, sv) + sampleContrast(su - spanUMm, sv));
        } else {
          val += 0.82 * (sampleContrast(su, sv + spanVMm) + sampleContrast(su, sv - spanVMm));
        }
      }
      const lum = clampVal(Math.round(val), 0, 255);
      const idx = (py * width + px) * 4;
      out[idx] = lum;
      out[idx + 1] = lum;
      out[idx + 2] = lum;
      out[idx + 3] = 255;
    }
  }
  return out;
}

export function hasVolumeCatalogForAnatomy(anatomy = 'brain') {
  return Boolean(getMRIVolumeMeta(anatomy));
}

export function hasLoadedAnatomyVolume(anatomy = 'brain', volKey = 'primary') {
  return Boolean(LOADED_BY_ANATOMY.get(anatomy)?.[volKey]);
}

export function getLoadedAnatomyVolume(anatomy = 'brain', volKey = 'primary') {
  return LOADED_BY_ANATOMY.get(anatomy)?.[volKey] || null;
}

export function getLocalizerVolumeForAnatomy(anatomy = 'brain') {
  const bucket = LOADED_BY_ANATOMY.get(anatomy);
  if (!bucket) return null;
  if (anatomy === 'brain') return bucket.t1 || bucket.t2 || null;
  return bucket.primary || null;
}

function invalidateLocalizerCacheForAnatomy(anatomy, volKey) {
  if (anatomy === 'brain' && volKey !== 't1' && LOADED_BY_ANATOMY.get('brain')?.t1) {
    return;
  }
  const prefix = `${anatomy}:`;
  for (const key of _localizerCanvasCache.keys()) {
    if (key.startsWith(prefix)) {
      _localizerCanvasCache.delete(key);
    }
  }
}

export function preloadAnatomyVolumes(anatomy = 'brain', onLoad) {
  if (typeof Image === 'undefined' || typeof document === 'undefined') return;
  if (typeof onLoad === 'function') {
    _volumeListeners.add(onLoad);
  }
  const meta = getMRIVolumeMeta(anatomy);
  if (!meta || !meta.volumes) return;

  let bucket = LOADED_BY_ANATOMY.get(anatomy);
  if (!bucket) {
    bucket = {};
    LOADED_BY_ANATOMY.set(anatomy, bucket);
  }

  for (const [volKey, entry] of Object.entries(meta.volumes)) {
    const loadId = `${anatomy}:${volKey}`;
    if (bucket[volKey] || _loadingKeys.has(loadId) || !entry?.src) continue;
    _loadingKeys.add(loadId);

    const img = new Image();
    _pendingVolumeImgs.add(img);
    img.onload = () => {
      _pendingVolumeImgs.delete(img);
      _loadingKeys.delete(loadId);
      try {
        const w = meta.cols * meta.nx;
        const h = meta.rows * meta.ny;
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const octx = off.getContext('2d');
        octx.drawImage(img, 0, 0, w, h);
        const rgba = octx.getImageData(0, 0, w, h).data;
        const vol = extractVolumeFromMosaicRGBA(rgba, w, h, meta);
        bucket[volKey] = vol;
        invalidateLocalizerCacheForAnatomy(anatomy, volKey);
        for (const fn of _volumeListeners) {
          try {
            fn(anatomy, volKey, vol);
          } catch (_) {
            // Ignore transient listener errors
          }
        }
      } catch (_) {
        // Fallback JPG localizers remain active if decoding fails
      }
    };
    img.onerror = () => {
      _pendingVolumeImgs.delete(img);
      _loadingKeys.delete(loadId);
    };
    img.src = entry.src;
  }
}

export function getCachedAnatomyLocalizerCanvas(anatomy, planeKey, sliceIdx, slicePosMm, renderSize = 220) {
  if (typeof document === 'undefined') return null;
  const meta = getMRIVolumeMeta(anatomy);
  const vol = getLocalizerVolumeForAnatomy(anatomy);
  if (!meta || !vol) return null;

  const plane = String(planeKey || 'AX').toUpperCase();
  const key = `${anatomy}:${plane}:${sliceIdx}:${renderSize}`;
  if (_localizerCanvasCache.has(key)) {
    const cached = _localizerCanvasCache.get(key);
    _localizerCanvasCache.delete(key);
    _localizerCanvasCache.set(key, cached);
    return cached;
  }

  const pixels = renderLocalizerPixels(
    vol,
    plane,
    slicePosMm,
    renderSize,
    renderSize,
    meta.localizerFovMm
  );
  const off = document.createElement('canvas');
  off.width = renderSize;
  off.height = renderSize;
  const octx = off.getContext('2d');
  const imgData = octx.createImageData(renderSize, renderSize);
  imgData.data.set(pixels);
  octx.putImageData(imgData, 0, 0);

  if (_localizerCanvasCache.size >= MAX_LOCALIZER_CACHE_ENTRIES) {
    const oldestKey = _localizerCanvasCache.keys().next().value;
    _localizerCanvasCache.delete(oldestKey);
  }
  _localizerCanvasCache.set(key, off);
  return off;
}
