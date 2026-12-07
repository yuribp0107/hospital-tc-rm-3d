import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CT_CASES } from '../src/sim/CTCases.js';
import {
  MRI_PLAN_CASES,
  preloadDefaultMRIDatasets,
  hasCustomMRIPlaneImage,
  hasBuiltinMRIPlaneDataset,
  hasBuiltinMRIResultAtlas,
} from '../src/sim/MRIPlannerRenderer.js';
import {
  preloadDefaultScouts,
  hasUserCustomScout,
  getRealCTAxialImage,
} from '../src/sim/ScoutRenderer.js';
import {
  MRI_LOCALIZER_META,
  MRI_RESULT_ATLAS_META,
  CT_SCOUT_ASSETS,
  CT_AXIAL_ASSETS,
  DATASET_ATTRIBUTIONS,
  getMRILocalizerFrameRect,
  getMRIResultFrameRect,
  getCTDatasetInfo,
  getMRIDatasetInfo,
} from '../src/sim/MedicalDatasets.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walkFiles(dirPath) {
  const out = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

test('all referenced MRI and CT dataset image files exist on disk and exceed 2000 bytes', () => {
  const allPaths = [
    ...Object.values(MRI_LOCALIZER_META.sheets),
    MRI_RESULT_ATLAS_META.src,
    ...Object.values(CT_SCOUT_ASSETS),
    ...Object.values(CT_AXIAL_ASSETS),
  ];

  assert.ok(allPaths.length >= 30);
  for (const rel of allPaths) {
    const abs = path.resolve(ROOT_DIR, rel);
    assert.ok(fs.existsSync(abs), `Missing medical dataset asset: ${rel}`);
    const stat = fs.statSync(abs);
    assert.ok(stat.size > 2000, `Asset unexpectedly small (${stat.size} bytes): ${rel}`);
  }
});

test('assets/ATTRIBUTION.md documents all open databases and total assets/ stays under 3 MB', () => {
  const attribPath = path.join(ROOT_DIR, 'assets', 'ATTRIBUTION.md');
  assert.ok(fs.existsSync(attribPath), 'assets/ATTRIBUTION.md must exist');
  const md = fs.readFileSync(attribPath, 'utf8');
  for (const required of ['ICBM 152', 'McCausland', 'NIH C-STAR', '3D Slicer', 'Wikimedia']) {
    assert.ok(md.includes(required), `ATTRIBUTION.md should cite ${required}`);
  }

  const assetsFiles = walkFiles(path.join(ROOT_DIR, 'assets'));
  const totalBytes = assetsFiles.reduce((acc, f) => acc + fs.statSync(f).size, 0);
  assert.ok(totalBytes < 3 * 1024 * 1024, `assets/ size (${totalBytes} B) exceeds 3 MB budget`);
  assert.ok(DATASET_ATTRIBUTIONS.length >= 5);
});

test('every CT case has real axial and matching topogram scout assets', () => {
  assert.equal(CT_CASES.length, 10);
  for (const clinicalCase of CT_CASES) {
    assert.ok(CT_AXIAL_ASSETS[clinicalCase.id], `Missing CT axial asset for ${clinicalCase.id}`);
    const views = clinicalCase.scoutViews || ['LAT', 'AP'];
    for (const v of views) {
      const key = `${clinicalCase.id}:${v}`;
      assert.ok(CT_SCOUT_ASSETS[key], `Missing CT scout asset for ${key}`);
    }
    const info = getCTDatasetInfo(clinicalCase.id);
    assert.ok(info.badge.length > 0);
    assert.ok(info.source.length > 0);
    assert.ok(info.license.length > 0);
    assert.ok(info.axialLabel.length > 0);
  }
});

test('every MRI plan case and sequence maps to a unique valid rect in results_atlas.jpg (840x1470)', () => {
  assert.equal(MRI_PLAN_CASES.length, 7);
  const seqs = ['T1 SE', 'T2 TSE', 'FLAIR', 'STIR'];
  const seen = new Set();

  for (const planCase of MRI_PLAN_CASES) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(MRI_RESULT_ATLAS_META.caseRows, planCase.id),
      `Missing MRI_RESULT_ATLAS_META row for ${planCase.id}`,
    );
    for (const seq of seqs) {
      const rect = getMRIResultFrameRect(planCase.id, seq);
      assert.equal(rect.sw, 210);
      assert.equal(rect.sh, 210);
      assert.ok(rect.sx >= 0 && rect.sx + rect.sw <= 840);
      assert.ok(rect.sy >= 0 && rect.sy + rect.sh <= 1470);
      const coordKey = `${rect.sx},${rect.sy}`;
      assert.ok(!seen.has(coordKey), `Overlapping result atlas frame at ${coordKey}`);
      seen.add(coordKey);

      const mriInfo = getMRIDatasetInfo(planCase, seq);
      assert.ok(mriInfo.badge.length > 0);
      assert.ok(mriInfo.resultSource.length > 0);
      assert.ok(mriInfo.license.length > 0);
    }
  }
  assert.equal(seen.size, 28);
});

test('getMRILocalizerFrameRect maps 1..21 uniquely inside 1344x576 and clamps out-of-range inputs', () => {
  const seen = new Set();
  for (let i = 1; i <= 21; i += 1) {
    const rect = getMRILocalizerFrameRect(i);
    assert.equal(rect.sw, 192);
    assert.equal(rect.sh, 192);
    assert.ok(rect.sx >= 0 && rect.sx + rect.sw <= 1344);
    assert.ok(rect.sy >= 0 && rect.sy + rect.sh <= 576);
    const key = `${rect.sx},${rect.sy}`;
    assert.ok(!seen.has(key), `Duplicate frame rect at slice ${i}`);
    seen.add(key);
  }
  assert.equal(seen.size, 21);

  assert.equal(getMRILocalizerFrameRect(0).sliceNumber, 1);
  assert.equal(getMRILocalizerFrameRect(-5).sliceNumber, 1);
  assert.equal(getMRILocalizerFrameRect(99).sliceNumber, 21);
  assert.equal(getMRILocalizerFrameRect(undefined).sliceNumber, 11);
});

test('preload helpers are safe no-ops in Node and leave custom upload flags clean', () => {
  assert.doesNotThrow(() => preloadDefaultMRIDatasets());
  assert.doesNotThrow(() => preloadDefaultScouts());
  assert.equal(hasCustomMRIPlaneImage('SAG'), false);
  assert.equal(hasCustomMRIPlaneImage('COR'), false);
  assert.equal(hasCustomMRIPlaneImage('AX'), false);
  assert.equal(hasBuiltinMRIPlaneDataset('SAG'), false);
  assert.equal(hasBuiltinMRIResultAtlas(), false);
  assert.equal(hasUserCustomScout('craneo', 'LAT'), false);
  assert.equal(getRealCTAxialImage('craneo'), null);
});
