// MRIKSpaceReconstructor.js — Oblique 3D sampling, partial volume, chemical shift, phase wrap, k-space truncation, T2 blur & Rician noise
import { MRI_TISSUE_TABLE } from './MRITissueTable.js';
import { getSlicePlanes } from './MRIGeometry.js';
import { buildSignalLUT } from './MRISignalEngine.js';
import { samplePhantomSignalTrilinear } from './MRIBrainPhantom.js';
import { computeTelemetry } from './MRITelemetry.js';
import { fft2D, fftShift2D, isPowerOfTwo } from './MRIFFT.js';

export function createRng(seed = 42) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nextGaussianPair(rng) {
  let u1 = rng();
  if (u1 < 1e-12) u1 = 1e-12;
  const u2 = rng();
  const mag = Math.sqrt(-2 * Math.log(u1));
  const ang = 2 * Math.PI * u2;
  return [mag * Math.cos(ang), mag * Math.sin(ang)];
}

function chooseGridSize(protocol, displayN) {
  const maxMat = Math.max(Number(protocol.matrixRead) || 128, Number(protocol.matrixPhase) || 128);
  let size = Math.max(64, Number(displayN) || 256);
  if (maxMat > 256 && size < 512) size = 512;
  if (!isPowerOfTwo(size)) {
    let p = 64;
    while (p < size) p <<= 1;
    size = p;
  }
  return size;
}

function downsampleSquare(src, srcN, dstN) {
  if (srcN === dstN) return src;
  const out = new Float32Array(dstN * dstN);
  const scale = srcN / dstN;
  for (let y = 0; y < dstN; y++) {
    const sy = Math.min(srcN - 1.001, (y + 0.5) * scale - 0.5);
    const y0 = Math.max(0, sy | 0);
    const ty = Math.max(0, sy - y0);
    const row0 = y0 * srcN;
    const row1 = Math.min(srcN - 1, y0 + 1) * srcN;
    for (let x = 0; x < dstN; x++) {
      const sx = Math.min(srcN - 1.001, (x + 0.5) * scale - 0.5);
      const x0 = Math.max(0, sx | 0);
      const tx = Math.max(0, sx - x0);
      const x1 = Math.min(srcN - 1, x0 + 1);
      const c0 = src[row0 + x0] * (1 - tx) + src[row0 + x1] * tx;
      const c1 = src[row1 + x0] * (1 - tx) + src[row1 + x1] * tx;
      out[y * dstN + x] = c0 + (c1 - c0) * ty;
    }
  }
  return out;
}

export function synthesizeSlice({
  phantom,
  lut,
  slicePlane,
  protocol = {},
  b0 = 1.5,
  displayN = 256,
  snrRelPct = 100,
  rng = createRng(42),
  skipKSpace = false,
} = {}) {
  const N = chooseGridSize(protocol, displayN);
  const re = new Float32Array(N * N);
  const im = new Float32Array(N * N);

  const u = slicePlane.u;
  const v = slicePlane.v;
  const n = slicePlane.n;
  const origin = slicePlane.origin;

  const phaseIsU = Boolean(slicePlane.phaseIsU);
  const readAxis = phaseIsU ? v : u;
  const phaseAxis = phaseIsU ? u : v;

  const fovU = Math.max(40, Number(slicePlane.fovU) || 230);
  const fovV = Math.max(40, Number(slicePlane.fovV) || 230);
  const fovReadMm = Math.max(40, Number(slicePlane.fovReadMm) || 230);
  const fovPhaseMm = Math.max(40, Number(slicePlane.fovPhaseMm) || 230);

  const matrixRead = Math.max(32, Math.round(Number(protocol.matrixRead) || 128));
  const matrixPhase = Math.max(32, Math.round(Number(protocol.matrixPhase) || 128));
  const bwHzPx = Math.max(20, Number(protocol.bwHzPx) || 250);
  const thicknessMm = Math.max(0.5, Number(slicePlane.thicknessMm ?? protocol.thicknessMm) || 5.0);

  // Through-slice integration subplanes (partial volume)
  const subCount = thicknessMm >= 4.0 ? 5 : (thicknessMm >= 2.0 ? 3 : 1);
  const subOffsets = [];
  const subWeights = [];
  if (subCount === 1) {
    subOffsets.push(0);
    subWeights.push(1);
  } else {
    let wSum = 0;
    for (let m = 0; m < subCount; m++) {
      const frac = m / (subCount - 1) - 0.5; // -0.5 .. +0.5
      const w = 1 - 0.45 * Math.abs(frac);
      subOffsets.push(frac * thicknessMm * 0.85);
      subWeights.push(w);
      wSum += w;
    }
    for (let m = 0; m < subCount; m++) subWeights[m] /= wSum;
  }

  // Chemical shift along Read axis (3.4 ppm water-fat frequency difference)
  const applyChemShift = protocol.chemicalShift !== false;
  const chemHz = 3.4 * 42.58 * (Number(b0) >= 2.2 ? 3.0 : 1.5);
  const chemShiftMm = applyChemShift ? ((chemHz / bwHzPx) / matrixRead) * fovReadMm : 0;
  const csRx = readAxis[0] * chemShiftMm;
  const csRy = readAxis[1] * chemShiftMm;
  const csRz = readAxis[2] * chemShiftMm;

  // Periodic phase wrap offsets (disabled when Phase Oversampling / No-Phase-Wrap is active)
  const phaseShifts = protocol.phaseOversampling
    ? [0]
    : (fovPhaseMm < 120 ? [-2, -1, 0, 1, 2] : [-1, 0, 1]);

  const waterLut = lut.waterLut;
  const fatLut = lut.fatLut;
  const isChess = String(protocol.fatSat || '').toUpperCase() === 'CHESS';

  // Sample object-space magnetization
  for (let iy = 0; iy < N; iy++) {
    // iy = 0 is TOP of image (+fovV/2 along +v)
    const coordV = (0.5 - (iy + 0.5) / N) * fovV;
    const vx = v[0] * coordV;
    const vy = v[1] * coordV;
    const vz = v[2] * coordV;
    const rowOff = iy * N;

    for (let ix = 0; ix < N; ix++) {
      const coordU = ((ix + 0.5) / N - 0.5) * fovU;
      const baseX = origin[0] + u[0] * coordU + vx;
      const baseY = origin[1] + u[1] * coordU + vy;
      const baseZ = origin[2] + u[2] * coordU + vz;

      let acc = 0;
      for (let sIdx = 0; sIdx < phaseShifts.length; sIdx++) {
        const pShiftMm = phaseShifts[sIdx] * fovPhaseMm;
        const pxBase = baseX + phaseAxis[0] * pShiftMm;
        const pyBase = baseY + phaseAxis[1] * pShiftMm;
        const pzBase = baseZ + phaseAxis[2] * pShiftMm;

        for (let m = 0; m < subCount; m++) {
          const offN = subOffsets[m];
          const w = subWeights[m];
          const sx = pxBase + n[0] * offN;
          const sy = pyBase + n[1] * offN;
          const sz = pzBase + n[2] * offN;

          let val = samplePhantomSignalTrilinear(phantom, waterLut, sx, sy, sz);
          let fatVal = samplePhantomSignalTrilinear(phantom, fatLut, sx + csRx, sy + csRy, sz + csRz);
          if (isChess && fatVal > 0) {
            // Subtle peripheral B0 inhomogeneity leakage on CHESS spectral fat-sat
            const rEdge = Math.min(1, Math.hypot(sx, sy) / 92);
            fatVal *= 1 + 1.8 * rEdge * rEdge;
          }
          acc += (val + fatVal) * w;
        }
      }

      re[rowOff + ix] = acc;
    }
  }

  if (skipKSpace) {
    return downsampleSquare(re, N, displayN);
  }

  // Forward 2D FFT -> centered k-space
  fft2D(re, im, N, false);
  fftShift2D(re, im, N);

  const halfN = N >> 1;
  const maxKRead = Math.min(halfN - 1, Math.max(8, Math.floor(matrixRead * 0.5)));
  const maxKPhase = Math.min(halfN - 1, Math.max(8, Math.floor(matrixPhase * 0.5)));

  const family = String(protocol.family || 'SE').toUpperCase();
  const etl = Math.max(1, Number(protocol.etl) || 1);
  const esp = Math.max(2, Number(protocol.esp) || 9);
  const isFseTrain =
    family === 'TSE' || family === 'SSFSE' || family === 'IRTSE' || family === 'FLAIR' || family === 'STIR';
  const effectiveEtl = family === 'SSFSE' ? Math.max(etl, matrixPhase * 0.65) : etl;
  const decayFactor = isFseTrain && effectiveEtl > 1 ? Math.min(2.2, (effectiveEtl * esp) / 145) : 0;

  const useHamming = String(protocol.filter || 'NONE').toUpperCase() === 'HAMMING';
  const useHalfFourier = Boolean(protocol.halfFourier);
  const hfCutoff = useHalfFourier ? Math.floor(maxKPhase * 0.25) : maxKPhase;

  const kAcquiredCount = (2 * maxKRead + 1) * (2 * maxKPhase + 1);
  const noiseEnabled = protocol.noiseEnabled !== false;
  const snrNorm = Math.max(5, Number(snrRelPct) || 100) / 100;
  const baseSigma = family === 'BSSFP' ? 0.008 : 0.018;
  const sigmaImg = noiseEnabled ? baseSigma / snrNorm : 0;
  const sigmaK = sigmaImg * ((N * N) / Math.sqrt(Math.max(1, kAcquiredCount)));

  for (let iy = 0; iy < N; iy++) {
    const kv = iy - halfN;
    const rowOff = iy * N;
    for (let ix = 0; ix < N; ix++) {
      const ku = ix - halfN;
      const kRead = phaseIsU ? kv : ku;
      const kPhase = phaseIsU ? ku : kv;

      if (Math.abs(kRead) > maxKRead || Math.abs(kPhase) > maxKPhase) {
        re[rowOff + ix] = 0;
        im[rowOff + ix] = 0;
        continue;
      }

      let weight = 1.0;

      // T2 decay along ky across TSE / SS-FSE echo train
      if (decayFactor > 0) {
        weight *= Math.exp(-(Math.abs(kPhase) / maxKPhase) * decayFactor);
      }

      // Asymmetric half-Fourier mild high-k weighting
      if (useHalfFourier && kPhase < -hfCutoff) {
        weight *= 0.85;
      }

      // Optional Hamming ringing/noise suppression filter
      if (useHamming) {
        const wR = 0.54 + 0.46 * Math.cos((Math.PI * kRead) / maxKRead);
        const wP = 0.54 + 0.46 * Math.cos((Math.PI * kPhase) / maxKPhase);
        weight *= wR * wP;
      }

      let kr = re[rowOff + ix] * weight;
      let ki = im[rowOff + ix] * weight;

      if (sigmaK > 0) {
        const [n1, n2] = nextGaussianPair(rng);
        kr += n1 * sigmaK;
        ki += n2 * sigmaK;
      }

      re[rowOff + ix] = kr;
      im[rowOff + ix] = ki;
    }
  }

  // Inverse 2D FFT -> Magnitude image (natural Rayleigh air + Rician tissue noise)
  fftShift2D(re, im, N);
  fft2D(re, im, N, true);

  const mag = new Float32Array(N * N);
  for (let i = 0; i < mag.length; i++) {
    mag[i] = Math.hypot(re[i], im[i]);
  }

  return downsampleSquare(mag, N, displayN);
}

export function computeAutoWindow(sliceArray) {
  if (!sliceArray || sliceArray.length === 0) return { ww: 0.8, wl: 0.4 };
  let maxVal = 0;
  for (let i = 0; i < sliceArray.length; i++) {
    if (sliceArray[i] > maxVal) maxVal = sliceArray[i];
  }
  if (maxVal <= 1e-6) return { ww: 1.0, wl: 0.5 };

  // Build 256-bin histogram to get robust 99th percentile
  const bins = 256;
  const hist = new Uint32Array(bins);
  let nonZero = 0;
  for (let i = 0; i < sliceArray.length; i++) {
    const v = sliceArray[i];
    if (v > maxVal * 0.04) {
      const b = Math.min(bins - 1, Math.floor((v / maxVal) * (bins - 1)));
      hist[b] += 1;
      nonZero += 1;
    }
  }
  if (nonZero < 16) return { ww: maxVal, wl: maxVal * 0.5 };

  const targetHi = Math.floor(nonZero * 0.985);
  let acc = 0;
  let p98 = maxVal;
  for (let b = 0; b < bins; b++) {
    acc += hist[b];
    if (acc >= targetHi) {
      p98 = ((b + 1) / bins) * maxVal;
      break;
    }
  }
  const hi = Math.max(maxVal * 0.2, p98 * 1.08);
  return {
    ww: Number(hi.toFixed(4)),
    wl: Number((hi * 0.5).toFixed(4)),
  };
}

export function synthesizeSeries({
  phantom,
  tissueTable = MRI_TISSUE_TABLE,
  protocol = {},
  prescription,
  b0 = 1.5,
  displayN = 256,
  seed = 42,
  onSlice,
} = {}) {
  const lut = buildSignalLUT(protocol, b0, tissueTable);
  const telemetry = computeTelemetry(protocol, prescription, b0);
  const planes = getSlicePlanes(prescription);
  const slices = [];

  for (let i = 0; i < planes.length; i++) {
    const sliceRng = createRng((seed + i * 7919) >>> 0);
    const buf = synthesizeSlice({
      phantom,
      lut,
      slicePlane: planes[i],
      protocol,
      b0,
      displayN,
      snrRelPct: telemetry.snrRelPct,
      rng: sliceRng,
    });
    slices.push(buf);
    if (typeof onSlice === 'function') {
      onSlice(i + 1, planes.length, buf);
    }
  }

  const centerIdx = Math.floor(slices.length / 2);
  const autoWindow = computeAutoWindow(slices[centerIdx] || slices[0]);

  return {
    slices,
    displayN,
    planes,
    telemetry,
    autoWindow,
    b0: Number(b0) >= 2.2 ? 3.0 : 1.5,
    timestamp: new Date().toISOString(),
  };
}
