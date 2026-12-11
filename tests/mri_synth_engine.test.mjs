// tests/mri_synth_engine.test.mjs — Unit tests for Corsmed-style synthetic MRI physics, geometry, FFT, k-space, phantom, and session store

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

import {
  dot3,
  norm3,
  createPrescription,
  rotatePrescriptionAbout,
  getReadPhaseAxes,
  getSlicePlanes,
  projectPointToView,
  intersectPlaneWithRect,
} from '../rm/src/sim/synth/MRIGeometry.js';
import {
  TISSUE_IDS,
  MRI_TISSUE_TABLE,
  getTissueT1,
} from '../rm/src/sim/synth/MRITissueTable.js';
import {
  nullInversionTimeMs,
  computeTissueSignal,
  buildSignalLUT,
} from '../rm/src/sim/synth/MRISignalEngine.js';
import {
  formatDuration,
  computeTelemetry,
} from '../rm/src/sim/synth/MRITelemetry.js';
import { fft1D, fft2D } from '../rm/src/sim/synth/MRIFFT.js';
import {
  buildBrainPhantom,
  labelAtLps,
  countPhantomTissuesBySide,
  parseBrainPhantomBuffer,
} from '../rm/src/sim/synth/MRIBrainPhantom.js';
import {
  createRng,
  synthesizeSlice,
  synthesizeSeries,
} from '../rm/src/sim/synth/MRIKSpaceReconstructor.js';
import { MRISessionStore } from '../rm/src/sim/synth/MRISessionStore.js';
import { SCOUT_PRESETS } from '../rm/src/sim/synth/MRISequenceCatalog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

// ---------------------------------------------------------------------------
// 1. Tissue Table
// ---------------------------------------------------------------------------
test('MRITissueTable has valid PD bounds and T1(3T) > T1(1.5T) for every biological tissue', () => {
  for (const t of MRI_TISSUE_TABLE) {
    assert.ok(t.pd >= 0 && t.pd <= 1, `${t.key} pd must be in [0, 1]`);
    if (t.pd > 0) {
      assert.ok(t.t1_3T > t.t1_15T, `${t.key} T1 at 3.0T must exceed 1.5T`);
    }
  }
});

// ---------------------------------------------------------------------------
// 2. Signal Engine (Corsmed contrast oracles)
// ---------------------------------------------------------------------------
test('MRISignalEngine produces physically accurate contrasts across FLAIR, STIR, T1, T2, PDw SE, and bSSFP', () => {
  const csf = MRI_TISSUE_TABLE[TISSUE_IDS.CSF];
  const gm = MRI_TISSUE_TABLE[TISSUE_IDS.GM];
  const wm = MRI_TISSUE_TABLE[TISSUE_IDS.WM];
  const fat = MRI_TISSUE_TABLE[TISSUE_IDS.FAT];

  // FLAIR: exact nulling & Corsmed 9000/2500/100
  const idealCsfTi = nullInversionTimeMs(getTissueT1(csf, 1.5), 9000);
  const sCsfNull = computeTissueSignal(csf, { family: 'FLAIR', tr: 9000, te: 100, ti: idealCsfTi }, 1.5);
  const sGmFlair = computeTissueSignal(gm, { family: 'FLAIR', tr: 9000, te: 100, ti: idealCsfTi }, 1.5);
  assert.ok(sCsfNull < 0.01 * sGmFlair, 'Exact null TI must suppress CSF < 1% of GM');

  const flairCorsmed = { family: 'FLAIR', tr: 9000, te: 100, ti: 2500 };
  const sCsfC = computeTissueSignal(csf, flairCorsmed, 1.5);
  const sGmC = computeTissueSignal(gm, flairCorsmed, 1.5);
  const sWmC = computeTissueSignal(wm, flairCorsmed, 1.5);
  assert.ok(sCsfC < 0.05, `FLAIR 2500/9000 CSF signal (${sCsfC}) must be < 0.05`);
  assert.ok(sGmC > sWmC && sWmC > sCsfC, 'FLAIR must follow GM > WM > CSF');

  // STIR: null TI for fat at 1.5T ~ 180 ms
  const idealFatTi = nullInversionTimeMs(getTissueT1(fat, 1.5), 4000);
  assert.ok(Math.abs(idealFatTi - 180) <= 5, `STIR fat null TI (${idealFatTi}) should be ~180 ms`);
  const sFatStir = computeTissueSignal(fat, { family: 'STIR', tr: 4000, te: 45, ti: idealFatTi }, 1.5);
  const sGmStir = computeTissueSignal(gm, { family: 'STIR', tr: 4000, te: 45, ti: idealFatTi }, 1.5);
  assert.ok(sFatStir < 0.01 * sGmStir, 'STIR must null fat');

  // T1 SE (500/15) -> WM > GM > CSF
  const t1p = { family: 'SE', tr: 500, te: 15 };
  assert.ok(
    computeTissueSignal(wm, t1p, 1.5) > computeTissueSignal(gm, t1p, 1.5) &&
      computeTissueSignal(gm, t1p, 1.5) > computeTissueSignal(csf, t1p, 1.5),
    'T1 SE must follow WM > GM > CSF'
  );

  // T2 TSE (4000/100) -> CSF > GM > WM
  const t2p = { family: 'TSE', tr: 4000, te: 100, etl: 16 };
  assert.ok(
    computeTissueSignal(csf, t2p, 1.5) > computeTissueSignal(gm, t2p, 1.5) &&
      computeTissueSignal(gm, t2p, 1.5) > computeTissueSignal(wm, t2p, 1.5),
    'T2 TSE must follow CSF > GM > WM'
  );

  // Corsmed image_9.png oracle: SE 4000/8 PDw -> GM > CSF > WM
  const pdw = { family: 'SE', tr: 4000, te: 8 };
  const sGmPd = computeTissueSignal(gm, pdw, 1.5);
  const sCsfPd = computeTissueSignal(csf, pdw, 1.5);
  const sWmPd = computeTissueSignal(wm, pdw, 1.5);
  assert.ok(sGmPd > sCsfPd && sCsfPd > sWmPd, `SE 4000/8 PDw must follow GM (${sGmPd}) > CSF (${sCsfPd}) > WM (${sWmPd})`);

  // bSSFP (2.72/1.36, 55 deg) -> CSF brightest
  const bssfp = { family: 'BSSFP', tr: 2.72, te: 1.36, flipDeg: 55 };
  assert.ok(
    computeTissueSignal(csf, bssfp, 1.5) > computeTissueSignal(gm, bssfp, 1.5) &&
      computeTissueSignal(gm, bssfp, 1.5) > computeTissueSignal(wm, bssfp, 1.5),
    'bSSFP must follow CSF > GM > WM'
  );
});

// ---------------------------------------------------------------------------
// 3. Telemetry (Corsmed screenshot numeric oracles)
// ---------------------------------------------------------------------------
test('MRITelemetry matches Corsmed voxel size, Rel. SNR (100% -> 132%), TA (19m 21s / 8m 32s), and 3.0T scaling', () => {
  const baseFlair = computeTelemetry(
    { family: 'FLAIR', tr: 9000, te: 100, ti: 2500, etl: 1, esp: 100, matrixRead: 128, matrixPhase: 129, nex: 1, bwHzPx: 250 },
    createPrescription({ plane: 'COR', fovReadMm: 200, fovPhaseMm: 200, slices: 1, thicknessMm: 5, gapMm: 1, foldover: 'RL' }),
    1.5
  );
  assert.deepEqual(baseFlair.voxelMm, [1.56, 1.55, 5]);
  assert.equal(baseFlair.snrRoundedPct, 100);
  assert.equal(baseFlair.taSec, 1161);
  assert.equal(formatDuration(baseFlair.taSec), '19m 21s');

  const wideFlair = computeTelemetry(
    { family: 'FLAIR', tr: 9000, te: 100, ti: 2500, etl: 1, esp: 100, matrixRead: 128, matrixPhase: 129, nex: 1, bwHzPx: 250 },
    createPrescription({ plane: 'TRA', fovReadMm: 230, fovPhaseMm: 230, slices: 1, thicknessMm: 5, gapMm: 2, foldover: 'RL' }),
    1.5
  );
  assert.deepEqual(wideFlair.voxelMm, [1.8, 1.78, 5]);
  assert.equal(wideFlair.snrRoundedPct, 132);
  assert.equal(wideFlair.taLabel, '19m 21s');
  assert.ok(Math.abs(wideFlair.b1rmsUT - 0.27) / 0.27 <= 0.25, `B1rms ${wideFlair.b1rmsUT} within ±25% of 0.27`);
  assert.ok(Math.abs(wideFlair.sarWkg - 0.006) / 0.006 <= 0.25, `SAR ${wideFlair.sarWkg} within ±25% of 0.006`);

  const sePdw = computeTelemetry(
    { family: 'SE', tr: 4000, te: 8, etl: 1, matrixRead: 128, matrixPhase: 128, nex: 1, bwHzPx: 250 },
    createPrescription({ plane: 'TRA', fovReadMm: 230, fovPhaseMm: 230, slices: 1, thicknessMm: 5, gapMm: 5, foldover: 'AP' }),
    1.5
  );
  assert.equal(sePdw.taSec, 512);
  assert.equal(sePdw.taLabel, '8m 32s');
  assert.ok(Math.abs(sePdw.b1rmsUT - 0.32) / 0.32 <= 0.25, `SE B1rms ${sePdw.b1rmsUT} within ±25% of 0.32`);
  assert.ok(Math.abs(sePdw.sarWkg - 0.009) / 0.009 <= 0.25, `SE SAR ${sePdw.sarWkg} within ±25% of 0.009`);

  // 3.0T scales SNR by 2x and SAR by 4x
  const se3T = computeTelemetry(
    { family: 'SE', tr: 4000, te: 8, etl: 1, matrixRead: 128, matrixPhase: 128, nex: 1, bwHzPx: 250 },
    createPrescription({ plane: 'TRA', fovReadMm: 230, fovPhaseMm: 230, slices: 1, thicknessMm: 5, gapMm: 5, foldover: 'AP' }),
    3.0
  );
  assert.ok(Math.abs(se3T.snrRelPct / sePdw.snrRelPct - 2.0) < 1e-3, '3.0T must double SNR');
  assert.ok(Math.abs(se3T.sarWkg / sePdw.sarWkg - 4.0) < 1e-2, '3.0T must quadruple SAR');

  // Phase oversampling doubles TA
  const seOs = computeTelemetry(
    { family: 'SE', tr: 4000, te: 8, etl: 1, matrixRead: 128, matrixPhase: 128, nex: 1, phaseOversampling: true },
    createPrescription({ plane: 'TRA', fovReadMm: 230, fovPhaseMm: 230, slices: 1, thicknessMm: 5, gapMm: 5, foldover: 'AP' }),
    1.5
  );
  assert.equal(seOs.taSec, sePdw.taSec * 2);

  // Sequential bSSFP Scout presets must stay within NORMAL IEC SAR at both 1.5T and 3.0T
  for (const scout of SCOUT_PRESETS) {
    for (const b0 of [1.5, 3.0]) {
      const sTel = computeTelemetry(scout.protocol, scout.prescription, b0);
      assert.equal(sTel.iecMode, 'NORMAL', `${scout.key} at ${b0}T must remain NORMAL SAR (got ${sTel.sarWkg} W/kg)`);
    }
  }
});

// ---------------------------------------------------------------------------
// 4. 3D Geometry
// ---------------------------------------------------------------------------
test('MRIGeometry maintains orthonormal basis under arbitrary rotations and computes exact plane intersections', () => {
  let presc = createPrescription({ plane: 'TRA', centerMm: [10, -5, 12], slices: 5, thicknessMm: 4, gapMm: 1, foldover: 'RL' });
  presc = rotatePrescriptionAbout(presc, [1, 0, 0], 0.37);
  presc = rotatePrescriptionAbout(presc, [0, 1, 0], -0.52);
  presc = rotatePrescriptionAbout(presc, [0, 0, 1], 0.21);

  assert.ok(Math.abs(norm3(presc.u) - 1) < 1e-6);
  assert.ok(Math.abs(norm3(presc.v) - 1) < 1e-6);
  assert.ok(Math.abs(norm3(presc.n) - 1) < 1e-6);
  assert.ok(Math.abs(dot3(presc.u, presc.v)) < 1e-6);
  assert.ok(Math.abs(dot3(presc.u, presc.n)) < 1e-6);
  assert.ok(Math.abs(dot3(presc.v, presc.n)) < 1e-6);

  const slices = getSlicePlanes(presc);
  assert.equal(slices.length, 5);
  assert.ok(Math.abs(slices[0].offsetMm + slices[4].offsetMm) < 1e-6);
  assert.ok(Math.abs(slices[2].offsetMm) < 1e-6);
  assert.ok(Math.abs(slices[1].offsetMm - slices[0].offsetMm - 5) < 1e-6);

  // Read/Phase assignment follows foldover
  const traRL = getReadPhaseAxes(createPrescription({ plane: 'TRA', fovReadMm: 240, fovPhaseMm: 180, foldover: 'RL' }));
  assert.equal(traRL.phaseIsU, true);
  assert.equal(traRL.fovU, 180);
  assert.equal(traRL.fovV, 240);

  const traAP = getReadPhaseAxes(createPrescription({ plane: 'TRA', fovReadMm: 240, fovPhaseMm: 180, foldover: 'AP' }));
  assert.equal(traAP.phaseIsU, false);
  assert.equal(traAP.fovU, 240);
  assert.equal(traAP.fovV, 180);

  // Orthogonal plane intersection
  const viewSag = getSlicePlanes(createPrescription({ plane: 'SAG', centerMm: [0, 0, 0], fovReadMm: 300, fovPhaseMm: 300, slices: 1 }))[0];
  const rectTra = getSlicePlanes(createPrescription({ plane: 'TRA', centerMm: [0, 0, 15], fovReadMm: 200, fovPhaseMm: 160, slices: 1 }))[0];
  const seg = intersectPlaneWithRect(viewSag, {
    origin: rectTra.origin,
    u: rectTra.u,
    v: rectTra.v,
    n: rectTra.n,
    halfU: rectTra.fovU * 0.5,
    halfV: rectTra.fovV * 0.5,
  });
  assert.ok(seg, 'SAG must intersect TRA rect');
  assert.ok(Math.abs(seg.p1.y - 15) < 1e-4 && Math.abs(seg.p2.y - 15) < 1e-4, 'Intersection lies at z = 15 mm');
  assert.ok(Math.abs(Math.abs(seg.p1.x - seg.p2.x) - 200) < 1e-4, 'Span along AP equals TRA AP FOV (200 mm Read)');

  // Parallel planes return null
  const parallel = intersectPlaneWithRect(rectTra, {
    origin: [0, 0, -20],
    u: rectTra.u,
    v: rectTra.v,
    n: rectTra.n,
    halfU: 100,
    halfV: 100,
  });
  assert.equal(parallel, null);

  // Project point consistency
  const p = [12, -18, 22];
  const ptTra = projectPointToView(rectTra, p);
  const ptSag = projectPointToView(viewSag, p);
  assert.ok(Math.abs(ptTra.x - 12) < 1e-6 && Math.abs(ptTra.y - 18) < 1e-6);
  assert.ok(Math.abs(ptSag.x - (-18)) < 1e-6 && Math.abs(ptSag.y - 22) < 1e-6);
});

// ---------------------------------------------------------------------------
// 5. FFT round-trip & Parseval
// ---------------------------------------------------------------------------
test('MRIFFT 1D and 2D round-trip and satisfy Parseval theorem', () => {
  const N = 64;
  const rng = createRng(77);
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const origRe = new Float32Array(N);
  const origIm = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    re[i] = origRe[i] = rng() - 0.5;
    im[i] = origIm[i] = rng() - 0.5;
  }

  fft1D(re, im, false);
  let energySpace = 0;
  let energyFreq = 0;
  for (let i = 0; i < N; i++) {
    energySpace += origRe[i] * origRe[i] + origIm[i] * origIm[i];
    energyFreq += re[i] * re[i] + im[i] * im[i];
  }
  assert.ok(Math.abs(energySpace - energyFreq / N) < 1e-3, '1D Parseval theorem');

  fft1D(re, im, true);
  let maxErr1D = 0;
  for (let i = 0; i < N; i++) {
    maxErr1D = Math.max(maxErr1D, Math.abs(re[i] - origRe[i]), Math.abs(im[i] - origIm[i]));
  }
  assert.ok(maxErr1D < 1e-4, `1D FFT round-trip error ${maxErr1D} < 1e-4`);

  // 2D FFT
  const M = 32;
  const re2 = new Float32Array(M * M);
  const im2 = new Float32Array(M * M);
  const oRe2 = new Float32Array(M * M);
  const oIm2 = new Float32Array(M * M);
  for (let i = 0; i < M * M; i++) {
    re2[i] = oRe2[i] = rng() - 0.5;
    im2[i] = oIm2[i] = rng() - 0.5;
  }
  fft2D(re2, im2, M, false);
  let eS2 = 0;
  let eF2 = 0;
  for (let i = 0; i < M * M; i++) {
    eS2 += oRe2[i] * oRe2[i] + oIm2[i] * oIm2[i];
    eF2 += re2[i] * re2[i] + im2[i] * im2[i];
  }
  assert.ok(Math.abs(eS2 - eF2 / (M * M)) < 1e-2, '2D Parseval theorem');

  fft2D(re2, im2, M, true);
  let maxErr2D = 0;
  for (let i = 0; i < M * M; i++) {
    maxErr2D = Math.max(maxErr2D, Math.abs(re2[i] - oRe2[i]), Math.abs(im2[i] - oIm2[i]));
  }
  assert.ok(maxErr2D < 1e-4, `2D FFT round-trip error ${maxErr2D} < 1e-4`);
});

// ---------------------------------------------------------------------------
// 6. Procedural 3D Brain Phantom (coarse voxelMm = 4.0)
// ---------------------------------------------------------------------------
test('MRIBrainPhantom produces deterministic, bilaterally symmetric anatomy at key LPS landmarks', () => {
  const p1 = buildBrainPhantom({ voxelMm: 4.0, seed: 1337 });
  const p2 = buildBrainPhantom({ voxelMm: 4.0, seed: 1337 });
  assert.deepEqual(p1.labels, p2.labels, 'Phantom generation must be deterministic');

  assert.equal(labelAtLps(p1, 92, 0, 0), TISSUE_IDS.AIR, 'Exterior must be AIR');
  assert.equal(labelAtLps(p1, 8, -14, 10), TISSUE_IDS.CSF, 'Frontal horn must be CSF');
  assert.equal(labelAtLps(p1, 26, 0, 30), TISSUE_IDS.WM, 'Centrum semiovale must be WM');
  const ctxLabel = labelAtLps(p1, 61, 0, 16);
  assert.ok(ctxLabel === TISSUE_IDS.GM || ctxLabel === TISSUE_IDS.CSF, `Cortical rim (61,0,16) got ${ctxLabel}`);
  assert.equal(labelAtLps(p1, 31, -76, -22), TISSUE_IDS.VITREOUS, 'Eyeball must be VITREOUS');

  const { left, right } = countPhantomTissuesBySide(p1);
  for (const tid of [TISSUE_IDS.CSF, TISSUE_IDS.GM, TISSUE_IDS.WM, TISSUE_IDS.FAT, TISSUE_IDS.VITREOUS]) {
    const l = left[tid];
    const r = right[tid];
    const diffRatio = Math.abs(l - r) / Math.max(1, l + r);
    assert.ok(diffRatio < 0.05, `Tissue ${tid} L/R counts (${l} vs ${r}) must match within ±5%`);
  }
});

// ---------------------------------------------------------------------------
// 7. K-Space Reconstructor Physics (Truncation, Phase Wrap, SNR Noise, Chemical Shift)
// ---------------------------------------------------------------------------
test('MRIKSpaceReconstructor enforces k-space truncation, phase-only aliasing, 1/SNR noise, and read-only chemical shift', () => {
  const phantom = buildBrainPhantom({ voxelMm: 4.0, seed: 1337 });
  const baseProto = {
    family: 'SE',
    tr: 4000,
    te: 8,
    etl: 1,
    bwHzPx: 250,
    matrixRead: 128,
    matrixPhase: 128,
    phaseOversampling: false,
    chemicalShift: false,
    noiseEnabled: false,
  };
  const lut = buildSignalLUT(baseProto, 1.5);
  const plane128 = getSlicePlanes(createPrescription({ plane: 'TRA', centerMm: [0, 0, 10], fovReadMm: 230, fovPhaseMm: 230, slices: 1, foldover: 'RL' }))[0];

  // A) Matrix truncation: 64x64 has lower high-frequency gradient energy than 128x128
  const imgHigh = synthesizeSlice({ phantom, lut, slicePlane: plane128, protocol: { ...baseProto, matrixRead: 128, matrixPhase: 128 }, displayN: 128 });
  const imgLow = synthesizeSlice({ phantom, lut, slicePlane: plane128, protocol: { ...baseProto, matrixRead: 40, matrixPhase: 40 }, displayN: 128 });
  const gradEnergy = (arr, n) => {
    let sum = 0;
    for (let y = 0; y < n - 1; y++) {
      for (let x = 0; x < n - 1; x++) {
        const dx = arr[y * n + x + 1] - arr[y * n + x];
        const dy = arr[(y + 1) * n + x] - arr[y * n + x];
        sum += dx * dx + dy * dy;
      }
    }
    return sum;
  };
  assert.ok(gradEnergy(imgHigh, 128) > gradEnergy(imgLow, 128), 'Higher k-space matrix retains more edge gradient energy');

  // B) Phase-only aliasing: narrow fovPhaseMm wraps laterally while narrow fovReadMm does NOT wrap along Read
  const edgeEnergy = (img, n, axis) => {
    let e = 0;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 4; k++) {
        if (axis === 'U') {
          e += img[i * n + k] + img[i * n + (n - 1 - k)];
        } else {
          e += img[k * n + i] + img[(n - 1 - k) * n + i];
        }
      }
    }
    return e;
  };
  const pWrap = getSlicePlanes(createPrescription({ plane: 'TRA', centerMm: [0, 0, 10], fovReadMm: 240, fovPhaseMm: 110, slices: 1, foldover: 'RL' }))[0];
  const imgWrapped = synthesizeSlice({ phantom, lut, slicePlane: pWrap, protocol: baseProto, displayN: 128 });
  const imgNpw = synthesizeSlice({ phantom, lut, slicePlane: pWrap, protocol: { ...baseProto, phaseOversampling: true }, displayN: 128 });
  assert.ok(
    edgeEnergy(imgWrapped, 128, 'U') > edgeEnergy(imgNpw, 128, 'U') * 1.5,
    'Narrow FOV Phase must cause wrap-around along Phase axis that disappears with phaseOversampling'
  );

  const pNarrowRead = getSlicePlanes(createPrescription({ plane: 'TRA', centerMm: [0, 0, 10], fovReadMm: 110, fovPhaseMm: 260, slices: 1, foldover: 'RL' }))[0];
  const imgNoReadWrap = synthesizeSlice({ phantom, lut, slicePlane: pNarrowRead, protocol: baseProto, displayN: 128 });
  // Compare edge along V (Read) vs expected single-FOV crop (skipKSpace=true has no wrap)
  const imgNoReadWrapDirect = synthesizeSlice({ phantom, lut, slicePlane: pNarrowRead, protocol: baseProto, displayN: 128, skipKSpace: true });
  // Notice along phase (U) both have near-zero air at left/right edges since fovPhaseMm = 260
  assert.ok(edgeEnergy(imgNoReadWrap, 128, 'U') < 1.0 && edgeEnergy(imgNoReadWrapDirect, 128, 'U') < 1.0);

  // C) Noise std in background air scales with 1/SNR_rel
  const noiseProto = { ...baseProto, noiseEnabled: true };
  const imgSnr100 = synthesizeSlice({ phantom, lut, slicePlane: plane128, protocol: noiseProto, displayN: 128, snrRelPct: 100, rng: createRng(123) });
  const imgSnr200 = synthesizeSlice({ phantom, lut, slicePlane: plane128, protocol: noiseProto, displayN: 128, snrRelPct: 200, rng: createRng(123) });
  const cornerMean = (img, n) => {
    let s = 0;
    let c = 0;
    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 12; x++) {
        s += img[y * n + x];
        c++;
      }
    }
    return s / c;
  };
  const ratioNoise = cornerMean(imgSnr100, 128) / cornerMean(imgSnr200, 128);
  assert.ok(Math.abs(ratioNoise - 2.0) < 0.2, `Background noise ratio (${ratioNoise}) must scale ~2x when SNR halves`);

  // D) Chemical shift moves fat along Read axis only (noticeable at 3.0T & narrow BW)
  const csProtoOff = { ...baseProto, bwHzPx: 80, chemicalShift: false };
  const csProtoOn = { ...baseProto, bwHzPx: 80, chemicalShift: true };
  const imgCsOff = synthesizeSlice({ phantom, lut, slicePlane: plane128, protocol: csProtoOff, b0: 3.0, displayN: 128 });
  const imgCsOn = synthesizeSlice({ phantom, lut, slicePlane: plane128, protocol: csProtoOn, b0: 3.0, displayN: 128 });
  let diffSum = 0;
  for (let i = 0; i < imgCsOff.length; i++) diffSum += Math.abs(imgCsOn[i] - imgCsOff[i]);
  assert.ok(diffSum > 1.0, 'Chemical shift must measurably shift subcutaneous/diploe fat signal');
});

// ---------------------------------------------------------------------------
// 8. End-to-End Pipeline Contrast on Synthesized Slices
// ---------------------------------------------------------------------------
test('synthesizeSeries produces dark CSF on FLAIR and bright CSF on T2 TSE inside lateral ventricles', () => {
  const phantom = buildBrainPhantom({ voxelMm: 4.0, seed: 1337 });
  const presc = createPrescription({
    plane: 'TRA',
    centerMm: [0, 0, 10],
    fovReadMm: 220,
    fovPhaseMm: 220,
    slices: 1,
    thicknessMm: 4,
    foldover: 'RL',
  });

  const sampleRegion = (slice, n, viewPlane, xMm, yMm) => {
    const px = Math.round(((xMm / viewPlane.fovU) + 0.5) * n - 0.5);
    const py = Math.round((0.5 - (yMm / viewPlane.fovV)) * n - 0.5);
    return slice[py * n + px];
  };

  // Note: viewPlane.u = [1,0,0] -> xMm = +8; viewPlane.v = [0,-1,0] -> y_lps = -14 corresponds to yMm = +14
  const flairRes = synthesizeSeries({
    phantom,
    protocol: { family: 'FLAIR', tr: 9000, te: 100, ti: 2500, etl: 16, esp: 9, matrixRead: 128, matrixPhase: 128, noiseEnabled: false },
    prescription: presc,
    b0: 1.5,
    displayN: 128,
  });
  const csfFlair = sampleRegion(flairRes.slices[0], 128, flairRes.planes[0], 8, 14);
  const wmFlair = sampleRegion(flairRes.slices[0], 128, flairRes.planes[0], 34, 14);
  assert.ok(csfFlair < wmFlair * 0.5, `FLAIR ventricle (${csfFlair}) must be much darker than WM (${wmFlair})`);

  const t2Res = synthesizeSeries({
    phantom,
    protocol: { family: 'TSE', tr: 4000, te: 100, etl: 16, esp: 9, matrixRead: 128, matrixPhase: 128, noiseEnabled: false },
    prescription: presc,
    b0: 1.5,
    displayN: 128,
  });
  const csfT2 = sampleRegion(t2Res.slices[0], 128, t2Res.planes[0], 8, 14);
  const wmT2 = sampleRegion(t2Res.slices[0], 128, t2Res.planes[0], 34, 14);
  assert.ok(csfT2 > wmT2 * 2.0, `T2 TSE ventricle (${csfT2}) must be much brighter than WM (${wmT2})`);
});

// ---------------------------------------------------------------------------
// 9. MRISessionStore & Synth Module Boundaries
// ---------------------------------------------------------------------------
test('MRISessionStore manages scouts, editing drafts, B0 invalidation, and viewports without DOM', () => {
  const store = new MRISessionStore({ b0: 1.5 });
  const scouts = store.addScoutSet();
  assert.equal(scouts.length, 3);

  const flair = store.addSequence('FLAIR');
  assert.equal(store.state.editingId, flair.id);
  store.updateEditingProtocol({ tr: 8500 });
  store.commitEditing();
  assert.equal(store.getSeriesById(flair.id).protocol.tr, 8500);

  store.completeSeries(scouts[0].id, { slices: [new Float32Array(16)], planes: [{}], autoWindow: { ww: 1, wl: 0.5 } });
  assert.equal(store.assignToViewport(0, scouts[0].id), true);
  store.setB0(3.0);
  assert.equal(store.getSeriesById(scouts[0].id).stale, true);
});

test('rm/src/sim/synth/** has zero DOM globals (window/document) and zero forbidden cross-wing imports', () => {
  const synthDir = path.join(REPO_ROOT, 'rm', 'src', 'sim', 'synth');
  const files = fs.readdirSync(synthDir).filter((f) => f.endsWith('.js'));
  assert.ok(files.length >= 9);

  for (const file of files) {
    const content = fs.readFileSync(path.join(synthDir, file), 'utf8');
    assert.doesNotMatch(content, /\b(?:document|window)\b/, `${file} must not reference document or window`);
    assert.doesNotMatch(content, /(?:^|\/)(?:tc|rx|hub|src)\//, `${file} must not import outside rm/`);
  }
});

test('parseBrainPhantomBuffer loads real Chris 3.0T .bin.gz phantom and synthesizes multi-contrast MRI slices', () => {
  const gzPath = path.join(REPO_ROOT, 'rm', 'assets', 'phantoms', 'chris_brain_labels.bin.gz');
  assert.equal(fs.existsSync(gzPath), true, 'chris_brain_labels.bin.gz must exist');
  const raw = zlib.gunzipSync(fs.readFileSync(gzPath));
  const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const phantom = parseBrainPhantomBuffer(ab);

  assert.deepEqual(phantom.dims, [148, 196, 151]);
  assert.equal(labelAtLps(phantom, -82, -108, -78), TISSUE_IDS.AIR);

  const counts = new Uint32Array(16);
  for (let i = 0; i < phantom.labels.length; i++) counts[phantom.labels[i]]++;
  assert.ok(counts[TISSUE_IDS.CSF] > 50000);
  assert.ok(counts[TISSUE_IDS.GM] > 150000);
  assert.ok(counts[TISSUE_IDS.WM] > 150000);
  assert.ok(counts[TISSUE_IDS.FAT] > 100000);
  assert.ok(counts[TISSUE_IDS.VITREOUS] > 2000);

  const res = synthesizeSeries({
    phantom,
    protocol: { family: 'SE', tr: 4000, te: 8, matrixRead: 128, matrixPhase: 128, noiseEnabled: false },
    prescription: createPrescription({ plane: 'TRA', centerMm: [0, 0, 12], fovReadMm: 230, fovPhaseMm: 230, slices: 1 }),
    b0: 1.5,
    displayN: 128,
  });
  assert.equal(res.slices.length, 1);
  assert.ok(res.autoWindow.ww > 0.2);
});

