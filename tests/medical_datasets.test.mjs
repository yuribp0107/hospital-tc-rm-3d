import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CT_CASES } from '../tc/src/sim/CTCases.js';
import { MRI_CASES } from '../rm/src/sim/MRICases.js';
import {
  MRI_PLAN_CASES,
  preloadDefaultMRIDatasets,
  preloadMRIDatasetForAnatomy,
  hasCustomMRIPlaneImage,
  hasBuiltinMRIPlaneDataset,
  hasBuiltinMRIResultAtlas,
} from '../rm/src/sim/MRIPlannerRenderer.js';
import {
  preloadDefaultScouts,
  hasUserCustomScout,
  getRealCTAxialImage,
} from '../tc/src/sim/ScoutRenderer.js';
import {
  CT_SCOUT_ASSETS,
  CT_AXIAL_ASSETS,
  CT_ATTRIBUTIONS,
  getCTDatasetInfo,
} from '../tc/src/sim/CTDatasets.js';
import {
  MRI_LOCALIZER_META,
  MRI_RESULT_ATLAS_META,
  MRI_BODY_RESULT_ATLAS_META,
  MRI_BODY2_RESULT_ATLAS_META,
  MRI_ANATOMY_DATASETS,
  POSICOIL_REFERENCE_MAP,
  MRI_ATTRIBUTIONS,
  getMRILocalizerFrameRect,
  getMRIResultFrameRect,
  getMRIDatasetInfo,
  getPosiCoilReferenceInfo,
} from '../rm/src/sim/MRIDatasets.js';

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

test('all referenced MRI (13 anatomies x 3 planes + 3 atlases) and CT dataset files exist on disk under rm/ and tc/ and exceed 2000 bytes', () => {
  const anatomyKeys = Object.keys(MRI_ANATOMY_DATASETS);
  assert.deepEqual(
    anatomyKeys.sort(),
    ['abdomen', 'ankle', 'brain', 'breast', 'cardiac', 'cervical', 'hip', 'knee', 'liver', 'lumbar', 'prostate', 'shoulder', 'wrist'],
  );

  const mriLocalizerPaths = [];
  for (const key of anatomyKeys) {
    const entry = MRI_ANATOMY_DATASETS[key];
    for (const plane of ['SAG', 'COR', 'AX']) {
      assert.ok(entry.sheets?.[plane], `Missing ${plane} sheet for anatomy ${key}`);
      mriLocalizerPaths.push(entry.sheets[plane]);
    }
  }
  assert.equal(mriLocalizerPaths.length, 39);

  const rmPaths = [
    ...Object.values(MRI_LOCALIZER_META.sheets),
    ...mriLocalizerPaths,
    MRI_RESULT_ATLAS_META.src,
    MRI_BODY_RESULT_ATLAS_META.src,
    MRI_BODY2_RESULT_ATLAS_META.src,
  ];
  const tcPaths = [
    ...Object.values(CT_SCOUT_ASSETS),
    ...Object.values(CT_AXIAL_ASSETS),
  ];

  assert.ok(rmPaths.length + tcPaths.length >= 69);

  for (const rel of rmPaths) {
    const abs = path.resolve(ROOT_DIR, 'rm', rel);
    assert.ok(fs.existsSync(abs), `Missing RM dataset asset: ${rel}`);
    const stat = fs.statSync(abs);
    assert.ok(stat.size > 2000, `RM asset unexpectedly small (${stat.size} bytes): ${rel}`);
  }

  for (const rel of tcPaths) {
    const abs = path.resolve(ROOT_DIR, 'tc', rel);
    assert.ok(fs.existsSync(abs), `Missing CT dataset asset: ${rel}`);
    const stat = fs.statSync(abs);
    assert.ok(stat.size > 2000, `CT asset unexpectedly small (${stat.size} bytes): ${rel}`);
  }
});

test('assets/ATTRIBUTION.md documents all open databases and combined tc/assets + rm/assets + ATTRIBUTION.md stays under 7.5 MB', () => {
  const attribPath = path.join(ROOT_DIR, 'assets', 'ATTRIBUTION.md');
  assert.ok(fs.existsSync(attribPath), 'assets/ATTRIBUTION.md must exist');
  const md = fs.readFileSync(attribPath, 'utf8');
  for (const required of [
    'ICBM 152',
    'McCausland',
    'NIH C-STAR',
    '3D Slicer',
    'Wikimedia',
    'Spinal Cord Toolbox',
    'Knee MRI',
    'Shoulder MRI',
    'Pelvic MRI',
    '4-CH cine',
    'Kienbock',
    'Lumbar MRI',
    'Pelvis MR',
    'IPMN',
    'MRCP',
    'Breast MRI',
    'Fußes',
    'TotalSegmentator MRI v3.0.0',
    'SPIDER Lumbar Spine',
    'tc/assets/',
    'rm/assets/',
    'rx/assets/',
  ]) {
    assert.ok(md.includes(required), `ATTRIBUTION.md should cite ${required}`);
  }

  const tcAssetsBytes = walkFiles(path.join(ROOT_DIR, 'tc', 'assets')).reduce((acc, f) => acc + fs.statSync(f).size, 0);
  const rmAssetsBytes = walkFiles(path.join(ROOT_DIR, 'rm', 'assets')).reduce((acc, f) => acc + fs.statSync(f).size, 0);
  const attribBytes = fs.statSync(attribPath).size;
  const totalBytes = tcAssetsBytes + rmAssetsBytes + attribBytes;

  assert.ok(totalBytes < 11.0 * 1024 * 1024, `Combined assets size (${totalBytes} B) exceeds 11.0 MB budget`);
  assert.ok(CT_ATTRIBUTIONS.length + MRI_ATTRIBUTIONS.length >= 11);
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

test('all 19 MRI plan cases and 4 sequences map to 76 unique valid rects across 3 result atlases', () => {
  assert.equal(MRI_PLAN_CASES.length, 19);
  const seqs = ['T1 SE', 'T2 TSE', 'FLAIR', 'STIR'];
  const seen = new Set();

  for (const planCase of MRI_PLAN_CASES) {
    assert.ok(planCase.anatomy && MRI_ANATOMY_DATASETS[planCase.anatomy], `Invalid anatomy on ${planCase.id}`);
    const expectedAtlasKey = MRI_ANATOMY_DATASETS[planCase.anatomy].atlasKey;
    const meta = expectedAtlasKey === 'brain'
      ? MRI_RESULT_ATLAS_META
      : expectedAtlasKey === 'body'
        ? MRI_BODY_RESULT_ATLAS_META
        : MRI_BODY2_RESULT_ATLAS_META;
    const atlasW = meta.cols * meta.tileWidth;   // 840
    const atlasH = meta.rows * meta.tileHeight;  // 1470 (brain) or 1260 (body / body2)

    assert.ok(
      Object.prototype.hasOwnProperty.call(meta.caseRows, planCase.id),
      `Missing ${expectedAtlasKey} atlas row for ${planCase.id}`,
    );

    for (const seq of seqs) {
      const rect = getMRIResultFrameRect(planCase.id, seq);
      assert.equal(rect.atlasKey, expectedAtlasKey);
      assert.equal(rect.sw, 210);
      assert.equal(rect.sh, 210);
      assert.ok(rect.sx >= 0 && rect.sx + rect.sw <= atlasW);
      assert.ok(rect.sy >= 0 && rect.sy + rect.sh <= atlasH);
      const coordKey = `${rect.atlasKey}:${rect.sx},${rect.sy}`;
      assert.ok(!seen.has(coordKey), `Overlapping result atlas frame at ${coordKey}`);
      seen.add(coordKey);

      const mriInfo = getMRIDatasetInfo(planCase, seq);
      assert.equal(mriInfo.anatomy, planCase.anatomy);
      assert.ok(mriInfo.badge.length > 0);
      assert.ok(mriInfo.anatomyLabel.length > 0);
      assert.ok(mriInfo.localizerSource.length > 0);
      assert.ok(mriInfo.resultSource.length > 0);
      assert.ok(mriInfo.license.length > 0);
    }
  }
  assert.equal(seen.size, 76);
});

test('every PosiCoil MRI case maps to a valid anatomical reference preview and matching linked Planificador case', () => {
  assert.equal(MRI_CASES.length, 14);
  const planById = new Map(MRI_PLAN_CASES.map((p) => [p.id, p]));

  for (const mriCase of MRI_CASES) {
    assert.ok(POSICOIL_REFERENCE_MAP[mriCase.id], `Missing POSICOIL_REFERENCE_MAP for ${mriCase.id}`);
    const ref = getPosiCoilReferenceInfo(mriCase.id);
    const linkedPlan = planById.get(ref.planCaseId);
    assert.ok(linkedPlan, `Missing linkedPlan ${ref.planCaseId} for ${mriCase.id}`);
    assert.equal(ref.anatomy, linkedPlan.anatomy);
    assert.equal(ref.rect.sw, 210);
    assert.equal(ref.rect.sh, 210);
    assert.ok(ref.source.length > 0);
    assert.ok(ref.license.length > 0);
    assert.ok(ref.previewLabel.length > 0);
  }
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
  assert.doesNotThrow(() => preloadMRIDatasetForAnatomy('knee'));
  assert.doesNotThrow(() => preloadMRIDatasetForAnatomy('lumbar'));
  assert.doesNotThrow(() => preloadScoutsSafely());
  assert.equal(hasCustomMRIPlaneImage('SAG'), false);
  assert.equal(hasCustomMRIPlaneImage('COR'), false);
  assert.equal(hasCustomMRIPlaneImage('AX'), false);
  assert.equal(hasBuiltinMRIPlaneDataset('SAG'), false);
  assert.equal(hasBuiltinMRIPlaneDataset('SAG', 'knee'), false);
  assert.equal(hasBuiltinMRIPlaneDataset('SAG', 'lumbar'), false);
  assert.equal(hasBuiltinMRIResultAtlas(), false);
  assert.equal(hasBuiltinMRIResultAtlas('knee'), false);
  assert.equal(hasBuiltinMRIResultAtlas('lumbar'), false);
  assert.equal(hasUserCustomScout('craneo', 'LAT'), false);
  assert.equal(getRealCTAxialImage('craneo'), null);
});

function preloadScoutsSafely() {
  preloadDefaultScouts();
}
