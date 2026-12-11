// tests/rm_msk_mpr.test.mjs — Pruebas del motor MPR 3D multi-anatomía MSK (CC BY 4.0)

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MRI_VOLUME_CATALOG,
  getMRIVolumeMeta,
} from '../rm/src/sim/MRIDatasets.js';
import {
  createVolumeFromBuffer,
  computeSingleVolumeSequenceSignal,
  renderLocalizerPixels,
  renderObliquePixels,
  preloadAnatomyVolumes,
} from '../rm/src/sim/MRIVolumeMPR.js';
import {
  MRI_PLAN_CASES,
  createInitialMRIPlanState,
  getPlaneBoxGeometry,
  hitTestMRIPlane,
  applyMRIPlaneDrag,
  preloadMRIDatasetForAnatomy,
} from '../rm/src/sim/MRIPlannerRenderer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function readJpegDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf[0], 0xff, `${filePath}: invalid JPEG SOI byte 0`);
  assert.equal(buf[1], 0xd8, `${filePath}: invalid JPEG SOI byte 1`);
  let offset = 2;
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < buf.length && buf[offset] === 0xff) offset += 1;
    if (offset >= buf.length) break;
    const marker = buf[offset];
    offset += 1;
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    const segLen = buf.readUInt16BE(offset);
    if (marker >= 0xc0 && marker <= 0xc3) {
      const height = buf.readUInt16BE(offset + 3);
      const width = buf.readUInt16BE(offset + 5);
      return { width, height };
    }
    offset += segLen;
  }
  throw new Error(`No SOF marker found in ${filePath}`);
}

const MSK_ANATOMIES = ['knee', 'cervical', 'lumbar', 'wrist', 'hip'];

test('1) All 5 MSK JPEG mosaics exist with valid JPEG headers and exact catalog dimensions', () => {
  for (const anat of MSK_ANATOMIES) {
    const meta = getMRIVolumeMeta(anat);
    assert.ok(meta, `Missing catalog entry for ${anat}`);
    assert.equal(meta.license, 'CC BY 4.0');
    assert.ok(meta.volumes?.primary?.src, `Missing primary mosaic src for ${anat}`);
    const rel = meta.volumes.primary.src.replace(/^\.\//, '');
    const abs = path.join(REPO_ROOT, 'rm', rel);
    assert.equal(fs.existsSync(abs), true, `Missing MSK mosaic ${abs}`);
    const stat = fs.statSync(abs);
    assert.ok(stat.size > 100000, `${rel} unexpectedly small (${stat.size} B)`);
    const dims = readJpegDimensions(abs);
    assert.equal(dims.width, meta.cols * meta.nx, `${rel} width mismatch`);
    assert.equal(dims.height, meta.rows * meta.ny, `${rel} height mismatch`);
  }
});

test('2) computeSingleVolumeSequenceSignal preserves native contrast identity and differentiates other weightings safely', () => {
  // Zero remains pure black
  for (const nat of ['T2', 'STIR', 'T1', 'GRE']) {
    for (const seq of ['T1 SE', 'T2 TSE', 'FLAIR', 'STIR']) {
      assert.equal(computeSingleVolumeSequenceSignal(0, nat, seq), 0);
    }
  }

  // Exact identity when sequence matches native contrast
  for (const val of [40, 128, 220]) {
    assert.equal(computeSingleVolumeSequenceSignal(val, 'T2', 'T2 TSE'), val);
    assert.equal(computeSingleVolumeSequenceSignal(val, 'STIR', 'STIR'), val);
    assert.equal(computeSingleVolumeSequenceSignal(val, 'T1', 'T1 SE'), val);
  }

  // Cross-sequence modulation stays bounded [0, 255] with no NaN and meaningful contrast shift
  const csf = 240;
  const flairCsf = computeSingleVolumeSequenceSignal(csf, 'T2', 'FLAIR');
  const t1Csf = computeSingleVolumeSequenceSignal(csf, 'T2', 'T1 SE');
  assert.ok(flairCsf < csf * 0.6, `FLAIR should attenuate bright T2 CSF peak (got ${flairCsf})`);
  assert.ok(t1Csf < csf * 0.5, `T1 should darken bright T2 CSF peak (got ${t1Csf})`);

  for (const nat of ['T2', 'STIR', 'T1', 'GRE']) {
    for (const seq of ['T1 SE', 'T2 TSE', 'FLAIR', 'STIR']) {
      for (const sample of [-10, 0, 55, 140, 220, 255, 300, NaN]) {
        const out = computeSingleVolumeSequenceSignal(sample, nat, seq);
        assert.ok(Number.isFinite(out) && out >= 0 && out <= 255, `Out of range for (${sample},${nat},${seq}): ${out}`);
      }
    }
  }
});

test('3) getPlaneBoxGeometry adapts scale to localizerFovMm per anatomy and keeps 3D consistency & drag fidelity', () => {
  const MOCK_CANVAS = { width: 248, height: 248 };
  const caseMap = new Map(MRI_PLAN_CASES.map((c) => [c.id, c]));
  const expectedFovs = [
    ['plan_01', 260],
    ['plan_08', 230],
    ['plan_09', 260],
    ['plan_13', 160],
    ['plan_14', 280],
    ['plan_15', 300],
  ];

  for (const [caseId, expectedFov] of expectedFovs) {
    const planCase = caseMap.get(caseId);
    assert.ok(planCase);
    const state = createInitialMRIPlanState(planCase);
    const gSag = getPlaneBoxGeometry(MOCK_CANVAS, 'SAG', state);
    const gCor = getPlaneBoxGeometry(MOCK_CANVAS, 'COR', state);
    const gAx = getPlaneBoxGeometry(MOCK_CANVAS, 'AX', state);

    assert.ok(Math.abs(gAx.mmPerPx - expectedFov / 248) < 1e-6, `${caseId} expected mmPerPx for FOV ${expectedFov}`);
    assert.ok(Math.abs(gSag.w - gAx.h) < 1e-6, `${caseId}: SAG.w === AX.h`);
    assert.ok(Math.abs(gSag.h - gCor.h) < 1e-6, `${caseId}: SAG.h === COR.h`);
    assert.ok(Math.abs(gCor.w - gAx.w) < 1e-6, `${caseId}: COR.w === AX.w`);

    // Drag hit-test & resize on wrist (160mm) and knee (230mm)
    const hit = hitTestMRIPlane(MOCK_CANVAS, 'COR', gCor.handles.right.x, gCor.handles.right.y, state);
    assert.equal(hit, 'right', `${caseId} COR right handle hit`);
    const patch = applyMRIPlaneDrag('COR', 'right', gCor.handles.right.x + 15, gCor.handles.right.y, {
      ...gCor,
      px: gCor.handles.right.x,
      py: gCor.handles.right.y,
      centerX: state.centerX,
      centerY: state.centerY,
      centerZ: state.centerZ,
      fovXMm: state.fovXMm,
      fovYMm: state.fovYMm,
      slicesCount: state.slicesCount,
      sliceMm: state.sliceMm,
      sliceGapMm: state.sliceGapMm,
    }, MOCK_CANVAS, state);
    const widthKey = gCor.widthParam;
    assert.ok(patch && Number.isFinite(patch[widthKey]), `${caseId} expected finite ${widthKey} from COR drag`);
  }
});

test('4) Mono-volume MSK renderLocalizerPixels & renderObliquePixels generate valid planes and k-space wrap-around', () => {
  const meta = { nx: 32, ny: 32, nz: 32, voxelMm: 4, originRas: [-62, -62, -62], cols: 8, rows: 4, localizerFovMm: 160 };
  const data = new Uint8Array(32 * 32 * 32);
  for (let z = 0; z < 32; z += 1) {
    const zMm = meta.originRas[2] + z * meta.voxelMm;
    for (let y = 0; y < 32; y += 1) {
      const yMm = meta.originRas[1] + y * meta.voxelMm;
      for (let x = 0; x < 32; x += 1) {
        const xMm = meta.originRas[0] + x * meta.voxelMm;
        const r = Math.hypot(xMm / 44, yMm / 44, zMm / 44);
        if (r < 1.0) {
          data[x + 32 * (y + 32 * z)] = r < 0.35 ? 230 : 140;
        }
      }
    }
  }
  const vol = createVolumeFromBuffer(data, meta);

  for (const plane of ['SAG', 'COR', 'AX']) {
    const loc = renderLocalizerPixels(vol, plane, 0, 64, 64, meta.localizerFovMm);
    assert.equal(loc.length, 64 * 64 * 4);
    assert.ok(loc[(32 * 64 + 32) * 4] > 150, `${plane} center bright`);
    assert.equal(loc[0], 0, `${plane} corner air`);
  }

  const noWrap = renderObliquePixels({
    vol1: vol,
    vol2: null,
    nativeContrast: 'T2',
    planeMode: 'CORONAL',
    spanUMm: 60,
    spanVMm: 150,
    phaseAlongU: true,
    sequenceType: 'T2 TSE',
    enableWrap: false,
    width: 64,
    height: 64,
    fovLocalizerMm: 160,
  });
  const withWrap = renderObliquePixels({
    vol1: vol,
    vol2: null,
    nativeContrast: 'T2',
    planeMode: 'CORONAL',
    spanUMm: 60,
    spanVMm: 150,
    phaseAlongU: true,
    sequenceType: 'T2 TSE',
    enableWrap: true,
    width: 64,
    height: 64,
    fovLocalizerMm: 160,
  });
  assert.ok(withWrap[(32 * 64 + 1) * 4] > noWrap[(32 * 64 + 1) * 4], 'Expected phase fold-over on narrow FOV');
});

test('5) preloadAnatomyVolumes and preloadMRIDatasetForAnatomy are safe no-ops in Node for all MSK regions', () => {
  for (const anat of Object.keys(MRI_VOLUME_CATALOG)) {
    assert.doesNotThrow(() => preloadAnatomyVolumes(anat, () => {}));
    assert.doesNotThrow(() => preloadMRIDatasetForAnatomy(anat, () => {}));
  }
});
