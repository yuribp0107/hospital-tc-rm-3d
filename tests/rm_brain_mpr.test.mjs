// tests/rm_brain_mpr.test.mjs — Pruebas del motor MPR 3D offline Chris 3.0T para casos de encéfalo en RM

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MRI_BRAIN_VOLUMES } from '../rm/src/sim/MRIDatasets.js';
import {
  createBrainVolumeFromBuffer,
  extractVolumeFromMosaicRGBA,
  sampleBrainVolumeRAS,
  computeBrainPlaneBasis,
  computeSequenceSignal,
  renderBrainLocalizerPixels,
  renderBrainObliquePixels,
  preloadBrainVolumes,
} from '../rm/src/sim/MRIBrainVolumes.js';
import {
  getPlaneBoxGeometry,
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

test('1) Chris 3.0T brain mosaics exist with valid JPEG headers and exact 1932x1880 dimensions', () => {
  const expectedW = MRI_BRAIN_VOLUMES.cols * MRI_BRAIN_VOLUMES.nx;
  const expectedH = MRI_BRAIN_VOLUMES.rows * MRI_BRAIN_VOLUMES.ny;
  assert.equal(expectedW, 1932);
  assert.equal(expectedH, 1880);

  for (const key of ['t1', 't2']) {
    const rel = MRI_BRAIN_VOLUMES.volumes[key].src.replace(/^\.\//, '');
    const abs = path.join(REPO_ROOT, 'rm', rel);
    assert.equal(fs.existsSync(abs), true, `Missing mosaic ${abs}`);
    const dims = readJpegDimensions(abs);
    assert.equal(dims.width, expectedW, `${rel} width`);
    assert.equal(dims.height, expectedH, `${rel} height`);
  }
});

test('2) sampleBrainVolumeRAS performs exact node reads, midpoint trilinear interpolation, and OOB clamping to 0', () => {
  const meta = { nx: 3, ny: 3, nz: 3, voxelMm: 2, originRas: [-2, -2, -2], cols: 2, rows: 2 };
  const data = new Uint8Array(27);
  // Set corners of voxel cube (0..1, 0..1, 0..1)
  data[0 + 3 * (0 + 3 * 0)] = 40;
  data[1 + 3 * (0 + 3 * 0)] = 120;
  data[0 + 3 * (1 + 3 * 0)] = 80;
  data[1 + 3 * (1 + 3 * 0)] = 160;
  data[0 + 3 * (0 + 3 * 1)] = 60;
  data[1 + 3 * (0 + 3 * 1)] = 140;
  data[0 + 3 * (1 + 3 * 1)] = 100;
  data[1 + 3 * (1 + 3 * 1)] = 180;
  const vol = createBrainVolumeFromBuffer(data, meta);

  assert.equal(sampleBrainVolumeRAS(vol, -2, -2, -2), 40);
  assert.equal(sampleBrainVolumeRAS(vol, 0, -2, -2), 120);
  // Trilinear midpoint (-1, -1, -1) -> average of 8 corners = (40+120+80+160+60+140+100+180)/8 = 110
  assert.equal(Math.round(sampleBrainVolumeRAS(vol, -1, -1, -1)), 110);
  // Out of bounds
  assert.equal(sampleBrainVolumeRAS(vol, -2.1, 0, 0), 0);
  assert.equal(sampleBrainVolumeRAS(vol, 2.1, 0, 0), 0);
});

test('3) extractVolumeFromMosaicRGBA round-trips a mini synthetic mosaic accurately', () => {
  const meta = { nx: 4, ny: 3, nz: 5, voxelMm: 1.5, originRas: [0, 0, 0], cols: 2, rows: 3 };
  const width = meta.cols * meta.nx; // 8
  const height = meta.rows * meta.ny; // 9
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let z = 0; z < meta.nz; z += 1) {
    const tx = (z % meta.cols) * meta.nx;
    const ty = Math.floor(z / meta.cols) * meta.ny;
    for (let y = 0; y < meta.ny; y += 1) {
      for (let x = 0; x < meta.nx; x += 1) {
        const val = (z * 37 + y * 11 + x * 3) & 0xff;
        const p = ((ty + y) * width + (tx + x)) * 4;
        rgba[p] = val;
        rgba[p + 1] = val;
        rgba[p + 2] = val;
        rgba[p + 3] = 255;
      }
    }
  }
  const vol = extractVolumeFromMosaicRGBA(rgba, width, height, meta);
  for (let z = 0; z < meta.nz; z += 1) {
    for (let y = 0; y < meta.ny; y += 1) {
      for (let x = 0; x < meta.nx; x += 1) {
        const expected = (z * 37 + y * 11 + x * 3) & 0xff;
        const got = vol.data[x + meta.nx * (y + meta.ny * z)];
        assert.equal(got, expected, `Mismatch at (${x},${y},${z})`);
      }
    }
  }
});

test('4) computeBrainPlaneBasis preserves orthonormality and matches getPlaneBoxGeometry angle sign', () => {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => Math.hypot(a[0], a[1], a[2]);

  for (const mode of ['AXIAL', 'CORONAL', 'SAGITTAL']) {
    const { uAxis, vAxis, nAxis } = computeBrainPlaneBasis(mode, 12, -18, 9);
    assert.ok(Math.abs(norm(uAxis) - 1) < 1e-6);
    assert.ok(Math.abs(norm(vAxis) - 1) < 1e-6);
    assert.ok(Math.abs(norm(nAxis) - 1) < 1e-6);
    assert.ok(Math.abs(dot(uAxis, vAxis)) < 1e-6);
    assert.ok(Math.abs(dot(uAxis, nAxis)) < 1e-6);
    assert.ok(Math.abs(dot(vAxis, nAxis)) < 1e-6);
  }

  // Verify sign parity with getPlaneBoxGeometry for AXIAL tilted +12 deg in SAG view
  const sagGeom = getPlaneBoxGeometry({ width: 248, height: 248 }, 'SAG', {
    planeMode: 'AXIAL',
    sagAngleDeg: 12,
    corAngleDeg: 0,
    axAngleDeg: 0,
  });
  // In SAG canvas (+x=Posterior=-Y, +y=Inferior=-Z), negative angleRad means moving Posterior (+x) shifts Superior (-y => +Z)
  assert.ok(sagGeom.angleRad < 0);
  const { vAxis } = computeBrainPlaneBasis('AXIAL', 12, 0, 0);
  // vAxis points toward Posterior (y < 0); at +12 deg tilt, Posterior must tilt Superior (vAxis[2] > 0)
  assert.ok(vAxis[1] < 0 && vAxis[2] > 0, `Expected Posterior (+vAxis) tilted Superior (z>0), got ${vAxis}`);
});

test('5) computeSequenceSignal differentiates T1, T2, FLAIR (CSF nulling), and STIR (fat suppression)', () => {
  // Typical tissue pairs [v1, v2] on 0..255
  const wm = [215, 110];
  const gm = [150, 140];
  const csf = [45, 245];
  const fat = [245, 145];

  // T1 SE: WM > GM > CSF
  const t1Wm = computeSequenceSignal(...wm, 'T1 SE');
  const t1Gm = computeSequenceSignal(...gm, 'T1 SE');
  const t1Csf = computeSequenceSignal(...csf, 'T1 SE');
  assert.ok(t1Wm > t1Gm && t1Gm > t1Csf);

  // T2 TSE: CSF brightest
  const t2Gm = computeSequenceSignal(...gm, 'T2 TSE');
  const t2Csf = computeSequenceSignal(...csf, 'T2 TSE');
  assert.ok(t2Csf > t2Gm);

  // FLAIR: suppresses CSF sharply relative to T2 while keeping cortex clearly bright
  const flairCsf = computeSequenceSignal(...csf, 'FLAIR');
  const flairGm = computeSequenceSignal(...gm, 'FLAIR');
  assert.ok(flairCsf < t2Csf * 0.2, `FLAIR CSF (${flairCsf}) should be strongly suppressed vs T2 (${t2Csf})`);
  assert.ok(flairGm > flairCsf * 4, `FLAIR cortex (${flairGm}) should stay well above CSF (${flairCsf})`);

  // STIR: suppresses high-T1 fat relative to T2 while retaining bright CSF
  const t2Fat = computeSequenceSignal(...fat, 'T2 TSE');
  const stirFat = computeSequenceSignal(...fat, 'STIR');
  const stirCsf = computeSequenceSignal(...csf, 'STIR');
  assert.ok(stirFat < t2Fat * 0.45, `STIR fat (${stirFat}) should drop vs T2 (${t2Fat})`);
  assert.ok(stirCsf > stirFat * 3, `STIR CSF (${stirCsf}) should stay bright above fat (${stirFat})`);
});

test('6) renderBrainLocalizerPixels and renderBrainObliquePixels generate valid planes and phase wrap-around', () => {
  const meta = { nx: 32, ny: 32, nz: 32, voxelMm: 4, originRas: [-62, -62, -62], cols: 8, rows: 4 };
  const t1Data = new Uint8Array(32 * 32 * 32);
  const t2Data = new Uint8Array(32 * 32 * 32);
  // Ellipsoid head phantom centered at origin (radius ~48 mm)
  for (let z = 0; z < 32; z += 1) {
    const zMm = meta.originRas[2] + z * meta.voxelMm;
    for (let y = 0; y < 32; y += 1) {
      const yMm = meta.originRas[1] + y * meta.voxelMm;
      for (let x = 0; x < 32; x += 1) {
        const xMm = meta.originRas[0] + x * meta.voxelMm;
        const r = Math.hypot(xMm / 48, yMm / 56, zMm / 50);
        const i = x + 32 * (y + 32 * z);
        if (r < 0.3) {
          t1Data[i] = 40; t2Data[i] = 240; // CSF core
        } else if (r < 0.85) {
          t1Data[i] = 200; t2Data[i] = 120; // Parenchyma
        } else if (r < 1.0) {
          t1Data[i] = 240; t2Data[i] = 140; // Scalp
        }
      }
    }
  }
  const t1Vol = createBrainVolumeFromBuffer(t1Data, meta);
  const t2Vol = createBrainVolumeFromBuffer(t2Data, meta);

  for (const plane of ['SAG', 'COR', 'AX']) {
    const loc = renderBrainLocalizerPixels(t1Vol, plane, 0, 64, 64, 260);
    assert.equal(loc.length, 64 * 64 * 4);
    // Center pixel inside phantom has non-zero signal, corner pixel (air) is 0
    const centerLum = loc[(32 * 64 + 32) * 4];
    const cornerLum = loc[0];
    assert.ok(centerLum > 20, `${plane} center should be non-zero`);
    assert.equal(cornerLum, 0, `${plane} air corner should be zero`);
  }

  // Narrow phase FOV (70 mm vs ~96 mm phantom width) wraps scalp onto left/right edges when enableWrap=true
  const noWrap = renderBrainObliquePixels({
    t1Vol, t2Vol,
    planeMode: 'AXIAL',
    spanUMm: 70, spanVMm: 200,
    phaseAlongU: true,
    sequenceType: 'T1 SE',
    enableWrap: false,
    width: 64, height: 64,
  });
  const withWrap = renderBrainObliquePixels({
    t1Vol, t2Vol,
    planeMode: 'AXIAL',
    spanUMm: 70, spanVMm: 200,
    phaseAlongU: true,
    sequenceType: 'T1 SE',
    enableWrap: true,
    width: 64, height: 64,
  });
  // Top row middle-left/right corners are outside phantom vertically (sv=-100 => air), while at py=32 sv=0, edge px=0 su=-35 has folded opposite side (su+70=+35 inside phantom)
  const midRowEdgeNoWrap = noWrap[(32 * 64 + 1) * 4];
  const midRowEdgeWithWrap = withWrap[(32 * 64 + 1) * 4];
  assert.ok(midRowEdgeWithWrap > midRowEdgeNoWrap, `Expected wrap-around fold at narrow phase FOV edge (${midRowEdgeWithWrap} > ${midRowEdgeNoWrap})`);
});

test('7) preloadBrainVolumes and preloadMRIDatasetForAnatomy("brain") are safe no-ops in Node', () => {
  assert.doesNotThrow(() => preloadBrainVolumes(() => {}));
  assert.doesNotThrow(() => preloadMRIDatasetForAnatomy('brain', () => {}));
});
