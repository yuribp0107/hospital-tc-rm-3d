// tests/architecture_boundaries.test.mjs — Architectural isolation, CatalogManifest 1:1 parity, Save v2 / RX bridge contract, and import resolution tests

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CT_CATALOG,
  MRI_POS_CATALOG,
  MRI_PLAN_CATALOG,
  RX_CATALOG,
  TOTAL_CATALOG_STUDIES,
} from '../shared/worklist/CatalogManifest.js';
import { Save } from '../shared/core/Save.js';
import { STORAGE_KEY, SCHEMA_VERSION } from '../shared/core/constants.js';
import { CT_CASES } from '../tc/src/sim/CTCases.js';
import { MRI_CASES } from '../rm/src/sim/MRICases.js';
import { MRI_PLAN_CASES } from '../rm/src/sim/MRIPlannerRenderer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function walkJsFiles(dirPath) {
  const out = [];
  if (!fs.existsSync(dirPath)) return out;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkJsFiles(full));
    } else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) {
      out.push(full);
    }
  }
  return out;
}

function extractImportSpecifiers(code) {
  const specs = [];
  const importRe = /(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  let match;
  while ((match = importRe.exec(code)) !== null) {
    specs.push(match[1]);
  }
  return specs;
}

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
  };
}

test('1) index.html and hub/** NEVER import three, tc/, rm/, or rx/, and NEVER contain <canvas id="game"> or WebGLRenderer', () => {
  const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
  assert.equal(indexHtml.includes('<canvas id="game">'), false, 'index.html must not contain <canvas id="game">');
  assert.equal(indexHtml.includes('WebGLRenderer'), false, 'index.html must not reference WebGLRenderer');
  assert.equal(indexHtml.includes('importmap'), false, 'index.html must not define Three.js importmap');
  assert.doesNotMatch(indexHtml, /\bimport\s+[^;]*\bthree\b/i, 'index.html must not import three');

  const hubFiles = walkJsFiles(path.join(REPO_ROOT, 'hub'));
  assert.ok(hubFiles.length >= 1, 'hub/ must contain HubApp.js');
  for (const file of hubFiles) {
    const rel = path.relative(REPO_ROOT, file);
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(content.includes('<canvas id="game">'), false, `${rel} must not contain <canvas id="game">`);
    assert.equal(content.includes('WebGLRenderer'), false, `${rel} must not reference WebGLRenderer`);
    for (const spec of extractImportSpecifiers(content)) {
      assert.equal(spec === 'three' || spec.startsWith('three/'), false, `${rel} must never import three (${spec})`);
      assert.doesNotMatch(spec, /(?:^|\/)(?:tc|rm|rx)\//, `${rel} must never import from tc/, rm/, or rx/ (${spec})`);
    }
  }
});

test('2) tc/** NEVER imports from rm/, rx/, or hub/, and NEVER references MRIScanner/MRICases/MRIPlannerRenderer/RMHUD', () => {
  const tcFiles = walkJsFiles(path.join(REPO_ROOT, 'tc'));
  assert.ok(tcFiles.length >= 8);
  const forbiddenRefRe = /\b(?:MRIScanner|MRICases|MRIPlannerRenderer|RMHUD|MRIBridge|AssetLoader)\b/;

  for (const file of tcFiles) {
    const rel = path.relative(REPO_ROOT, file);
    const content = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(content, forbiddenRefRe, `${rel} must not reference RM/legacy modules`);
    for (const spec of extractImportSpecifiers(content)) {
      assert.doesNotMatch(spec, /(?:^|\/)(?:rm|rx|hub|src)\//, `${rel} must not import from rm/, rx/, hub/, or src/ (${spec})`);
    }
  }
});

test('3) rm/** NEVER imports from tc/, rx/, or hub/, and NEVER references CTScanner/CTCases/CTEvaluator/ScoutRenderer/TCHUD', () => {
  const rmFiles = walkJsFiles(path.join(REPO_ROOT, 'rm'));
  assert.ok(rmFiles.length >= 6);
  const forbiddenRefRe = /\b(?:CTScanner|CTCases|CTEvaluator|ScoutRenderer|TCHUD|MRIBridge|AssetLoader)\b/;

  for (const file of rmFiles) {
    const rel = path.relative(REPO_ROOT, file);
    const content = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(content, forbiddenRefRe, `${rel} must not reference TC/legacy modules`);
    for (const spec of extractImportSpecifiers(content)) {
      assert.doesNotMatch(spec, /(?:^|\/)(?:tc|rx|hub|src)\//, `${rel} must not import from tc/, rx/, hub/, or src/ (${spec})`);
    }
  }
});

test('4) shared/** NEVER imports from tc/, rm/, rx/, or hub/', () => {
  const sharedFiles = walkJsFiles(path.join(REPO_ROOT, 'shared'));
  assert.ok(sharedFiles.length >= 20);
  for (const file of sharedFiles) {
    const rel = path.relative(REPO_ROOT, file);
    const content = fs.readFileSync(file, 'utf8');
    for (const spec of extractImportSpecifiers(content)) {
      assert.doesNotMatch(spec, /(?:^|\/)(?:tc|rm|rx|hub|src)\//, `${rel} must not import from tc/, rm/, rx/, hub/, or src/ (${spec})`);
    }
  }
});

test('5) shared/worklist/CatalogManifest.js is < 25 KB, has ZERO three imports, and has exact 1:1 parity with TC/RM/RX catalogs', () => {
  const manifestPath = path.join(REPO_ROOT, 'shared', 'worklist', 'CatalogManifest.js');
  const stat = fs.statSync(manifestPath);
  assert.ok(stat.size < 25 * 1024, `CatalogManifest.js (${stat.size} B) must be < 25 KB`);

  const src = fs.readFileSync(manifestPath, 'utf8');
  const codeWithoutComments = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(extractImportSpecifiers(codeWithoutComments).length, 0, 'CatalogManifest.js must have zero imports (especially zero three imports)');
  assert.equal(/\bthree\b/i.test(codeWithoutComments), false, 'CatalogManifest.js must not reference three');

  assert.equal(TOTAL_CATALOG_STUDIES, 45);
  assert.equal(CT_CATALOG.length, CT_CASES.length);
  assert.equal(MRI_POS_CATALOG.length, MRI_CASES.length);
  assert.equal(MRI_PLAN_CATALOG.length, MRI_PLAN_CASES.length);
  assert.equal(RX_CATALOG.length, 2);

  for (let i = 0; i < CT_CASES.length; i++) {
    assert.equal(CT_CATALOG[i].id, CT_CASES[i].id, `CT id mismatch at ${i}`);
    assert.equal(CT_CATALOG[i].index, CT_CASES[i].index, `CT index mismatch at ${i}`);
    assert.equal(CT_CATALOG[i].title, CT_CASES[i].title, `CT title mismatch at ${i}`);
  }
  for (let i = 0; i < MRI_CASES.length; i++) {
    assert.equal(MRI_POS_CATALOG[i].id, MRI_CASES[i].id, `MRI PosiCoil id mismatch at ${i}`);
    assert.equal(MRI_POS_CATALOG[i].index, MRI_CASES[i].index, `MRI PosiCoil index mismatch at ${i}`);
    assert.equal(MRI_POS_CATALOG[i].title, MRI_CASES[i].title, `MRI PosiCoil title mismatch at ${i}`);
  }
  for (let i = 0; i < MRI_PLAN_CASES.length; i++) {
    assert.equal(MRI_PLAN_CATALOG[i].id, MRI_PLAN_CASES[i].id, `MRI Plan id mismatch at ${i}`);
    assert.equal(MRI_PLAN_CATALOG[i].index, MRI_PLAN_CASES[i].index, `MRI Plan index mismatch at ${i}`);
    assert.equal(MRI_PLAN_CATALOG[i].title, MRI_PLAN_CASES[i].title, `MRI Plan title mismatch at ${i}`);
  }

  assert.deepEqual(
    RX_CATALOG.map((r) => ({ id: r.id, index: r.index })),
    [
      { id: 'humerus_ap', index: 1 },
      { id: 'humerus_lat', index: 2 },
    ]
  );

  // If sibling xray-positioning-sim-3d repo is present, verify exact projection ID parity
  const xrayTypesPath = path.resolve(REPO_ROOT, '..', 'xray-positioning-sim-3d', 'contracts', 'sim_types.ts');
  if (fs.existsSync(xrayTypesPath)) {
    const typesSrc = fs.readFileSync(xrayTypesPath, 'utf8');
    for (const rxItem of RX_CATALOG) {
      assert.ok(typesSrc.includes(`'${rxItem.id}'`), `Projection ${rxItem.id} must match xray-positioning-sim-3d contracts/sim_types.ts`);
    }
  }
});

test('6) Save.js migrates legacy v1 cleanly, matches xray-positioning-sim-3d hospitalBridge.ts rxScores/rxCompleted contract, and computes 45 studies', () => {
  assert.equal(STORAGE_KEY, 'simuladorTcRoblox.v1');
  assert.equal(SCHEMA_VERSION, 2);

  // Verify contract parity with sibling xray-positioning-sim-3d/src/integration/hospitalBridge.ts when present
  const bridgePath = path.resolve(REPO_ROOT, '..', 'xray-positioning-sim-3d', 'src', 'integration', 'hospitalBridge.ts');
  if (fs.existsSync(bridgePath)) {
    const bridgeSrc = fs.readFileSync(bridgePath, 'utf8');
    assert.match(bridgeSrc, /STORAGE_KEY\s*=\s*'simuladorTcRoblox\.v1'/);
    assert.match(bridgeSrc, /schemaVersion:\s*2/);
    assert.match(bridgeSrc, /\brxScores\b/);
    assert.match(bridgeSrc, /\brxCompleted\b/);
  }

  // Legacy v1 payload migration
  const storage = createMemoryStorage({
    simuladorTcRoblox: 'ignored',
    [STORAGE_KEY]: JSON.stringify({
      coins: 300,
      xp: 1200,
      bestScores: { craneo: { score: 910, stars: 3 } },
      completed: ['craneo'],
      bestStreak: 3,
      shiftRuns: 1,
      mriPosScores: { mri_01: { score: 870, stars: 3 } },
      mriPosCompleted: ['mri_01'],
      mriPlanScores: { plan_01: { score: 890, stars: 3 } },
      mriPlanCompleted: ['plan_01'],
    }),
  });

  const save = new Save(storage);
  assert.equal(save.data.schemaVersion, 2);
  assert.equal(save.data.coins, 300);
  assert.equal(save.data.xp, 1200);
  assert.deepEqual(save.data.completed, ['craneo']);
  assert.deepEqual(save.data.mriPosCompleted, ['mri_01']);
  assert.deepEqual(save.data.mriPlanCompleted, ['plan_01']);
  assert.deepEqual(save.data.rxScores, {});
  assert.deepEqual(save.data.rxCompleted, []);

  // Simulate external write from xray-positioning-sim-3d hospitalBridge.ts and verify Save.reload() reads it cleanly
  const externalPayload = JSON.parse(storage.getItem(STORAGE_KEY));
  externalPayload.schemaVersion = 2;
  externalPayload.coins += 69;
  externalPayload.xp += 185;
  externalPayload.rxScores = { humerus_ap: { score: 940, stars: 3, pct: 94 } };
  externalPayload.rxCompleted = ['humerus_ap'];
  storage.setItem(STORAGE_KEY, JSON.stringify(externalPayload));

  save.reload();
  assert.deepEqual(save.getRXBest('humerus_ap'), { score: 940, stars: 3, pct: 94 });
  assert.deepEqual(save.data.rxCompleted, ['humerus_ap']);
  assert.equal(save.data.coins, 369);

  // Submit second RX projection via Save.submitRXResult and verify persisted shape
  assert.equal(save.submitRXResult('humerus_lat', 880, 3, 88), true);
  assert.deepEqual(save.getRXBest('humerus_lat'), { score: 880, stars: 3, pct: 88 });

  const persisted = JSON.parse(storage.getItem(STORAGE_KEY));
  assert.equal(persisted.schemaVersion, 2);
  assert.deepEqual(persisted.rxCompleted, ['humerus_ap', 'humerus_lat']);
  assert.deepEqual(persisted.rxScores.humerus_lat, { score: 880, stars: 3, pct: 88 });

  const summary = save.getProgressSummary();
  assert.equal(summary.totalCases, 45);
  assert.equal(summary.ctTotal, 10);
  assert.equal(summary.mriPosTotal, 14);
  assert.equal(summary.mriPlanTotal, 19);
  assert.equal(summary.rxTotal, 2);
  assert.equal(summary.rxCompleted, 2);
  assert.equal(summary.totalCompleted, 5);
});

test('7) package.json and src/ do NOT exist; mri/posicoil/index.html, mri/planificador/index.html, and rx/index.html exist', () => {
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'package.json')), false, 'package.json must NOT exist');
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'src')), false, 'src/ must NOT exist');
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'assets', 'ct')), false, 'assets/ct/ must NOT exist');
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'assets', 'scouts')), false, 'assets/scouts/ must NOT exist');
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'assets', 'mri')), false, 'assets/mri/ must NOT exist');

  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'mri', 'posicoil', 'index.html')), true, 'mri/posicoil/index.html must exist');
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'mri', 'planificador', 'index.html')), true, 'mri/planificador/index.html must exist');
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'rx', 'index.html')), true, 'rx/index.html must exist');
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'tc', 'index.html')), true, 'tc/index.html must exist');
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'rm', 'index.html')), true, 'rm/index.html must exist');
});

test('8) Every ES module import across hub/, shared/, tc/, rm/, and mri/planificador/consola/src resolves to an existing file on disk', () => {
  const dirs = ['hub', 'shared', 'tc', 'rm', 'mri/planificador/consola/src'];
  const allFiles = dirs.flatMap((d) => walkJsFiles(path.join(REPO_ROOT, d)));
  assert.ok(allFiles.length >= 40);

  for (const file of allFiles) {
    const rel = path.relative(REPO_ROOT, file);
    const content = fs.readFileSync(file, 'utf8');
    for (const spec of extractImportSpecifiers(content)) {
      if (spec === 'three') {
        assert.ok(fs.existsSync(path.join(REPO_ROOT, 'vendor', 'three', 'three.module.js')), `${rel}: missing vendor three.module.js`);
      } else if (spec.startsWith('three/addons/')) {
        const mapped = spec.replace('three/addons/', 'vendor/three/addons/');
        assert.ok(fs.existsSync(path.join(REPO_ROOT, mapped)), `${rel}: missing vendor addon ${mapped}`);
      } else {
        const resolved = path.resolve(path.dirname(file), spec);
        assert.ok(fs.existsSync(resolved), `${rel}: broken import "${spec}" -> ${path.relative(REPO_ROOT, resolved)}`);
      }
    }
  }
});
