import test from 'node:test';
import assert from 'node:assert/strict';

import { CT_CASES } from '../tc/src/sim/CTCases.js';
import { MRI_CASES } from '../rm/src/sim/MRICases.js';
import { MRI_PLAN_CASES } from '../rm/src/sim/MRIPlannerRenderer.js';
import { RX_CATALOG } from '../shared/worklist/CatalogManifest.js';
import { Save } from '../shared/core/Save.js';
import {
  buildServiceWorklist,
  isWorklistItemCompleted,
  getWorklistItemBest,
  getNextWorklistItem,
  filterWorklist,
  getWorklistCounts,
  getLinkedPlanCaseId,
  buildWorklistEntryUrl,
} from '../shared/worklist/ServiceWorklist.js';
import {
  HOSPITAL_BOUNDS,
  WORLD_BOUNDS,
  projectWorldToMinimap,
} from '../shared/ui/uiPluginMath.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

test('buildServiceWorklist builds 43 unique cases when called with 3 args (legacy TC + RM)', () => {
  const worklist = buildServiceWorklist(CT_CASES, MRI_CASES, MRI_PLAN_CASES);
  assert.equal(worklist.length, 43);

  const uids = new Set(worklist.map((it) => it.uid));
  assert.equal(uids.size, 43);

  const counts = getWorklistCounts(worklist, {});
  assert.equal(counts.total, 43);
  assert.equal(counts.tcTotal, 10);
  assert.equal(counts.rmTotal, 33);
  assert.equal(counts.posTotal, 14);
  assert.equal(counts.planTotal, 19);
  assert.equal(counts.rxTotal, 0);
  assert.equal(counts.rxDone, 0);
  assert.equal(counts.completed, 0);
  assert.equal(counts.pending, 43);

  // Primeros pacientes alternan TC y RM
  assert.equal(worklist[0].world, 'tc');
  assert.equal(worklist[1].world, 'rm');
  assert.equal(worklist[2].world, 'tc');
  assert.equal(worklist[3].world, 'rm');
});

test('buildServiceWorklist builds all 45 unique studies (TC + RM + RX) with RX_CATALOG', () => {
  const worklist = buildServiceWorklist(CT_CASES, MRI_CASES, MRI_PLAN_CASES, RX_CATALOG);
  assert.equal(worklist.length, 45);

  const uids = new Set(worklist.map((it) => it.uid));
  assert.equal(uids.size, 45);

  const counts = getWorklistCounts(worklist, {});
  assert.equal(counts.total, 45);
  assert.equal(counts.tcTotal, 10);
  assert.equal(counts.rmTotal, 33);
  assert.equal(counts.posTotal, 14);
  assert.equal(counts.planTotal, 19);
  assert.equal(counts.rxTotal, 2);
  assert.equal(counts.rxDone, 0);
  assert.equal(counts.completed, 0);
  assert.equal(counts.pending, 45);

  const rxItems = filterWorklist(worklist, 'rx', {});
  assert.equal(rxItems.length, 2);
  assert.deepEqual(rxItems.map((it) => it.uid), ['rx:humerus_ap', 'rx:humerus_lat']);
  assert.ok(rxItems.every((it) => it.world === 'rx' && it.track === 'rx'));
});

test('getNextWorklistItem advances across TC, PosiCoil RM, Planificador RM, and RX without polluting Save', () => {
  const storage = createMemoryStorage();
  const save = new Save(storage);
  const worklist = buildServiceWorklist(CT_CASES, MRI_CASES, MRI_PLAN_CASES, RX_CATALOG);

  const first = getNextWorklistItem(worklist, save.data);
  assert.equal(first.uid, worklist[0].uid);
  assert.equal(first.world, 'tc');

  // Completar el primer TC y verificar que el siguiente en turno es RM
  save.submitCaseResult(first.caseId, 910, 3);
  assert.equal(save.getCompletedCount(), 1);
  assert.equal(isWorklistItemCompleted(first, save.data), true);
  assert.equal(getWorklistItemBest(first, save.data)?.score, 910);

  const second = getNextWorklistItem(worklist, save.data, first.uid);
  assert.equal(second.uid, worklist[1].uid);
  assert.equal(second.world, 'rm');

  // Completar un caso MRI PosiCoil y verificar que save.data.completed sigue solo con TC
  save.submitMRIResult('posicoil', second.caseId, 880, 3);
  assert.equal(save.getCompletedCount(), 1);
  assert.equal(save.data.mriPosCompleted.length, 1);
  assert.equal(isWorklistItemCompleted(second, save.data), true);

  // Tercer ítem en worklist de 45 es RX
  const third = getNextWorklistItem(worklist, save.data, second.uid);
  assert.equal(third.world, 'rx');
  assert.equal(third.caseId, 'humerus_ap');

  // Save.submitRXResult / getRXBest persisten de forma aislada sin contaminar TC ni RM
  assert.equal(save.submitRXResult('humerus_ap', 920, 3, 92), true);
  assert.equal(save.submitRXResult('humerus_ap', 800, 2, 80), false);
  assert.deepEqual(save.getRXBest('humerus_ap'), { score: 920, stars: 3, pct: 92 });
  assert.equal(save.getCompletedCount(), 1);
  assert.equal(save.data.rxCompleted.length, 1);
  assert.equal(isWorklistItemCompleted(third, save.data), true);
  assert.deepEqual(getWorklistItemBest(third, save.data), { score: 920, stars: 3, pct: 92 });

  const countsAfterThree = getWorklistCounts(worklist, save.data);
  assert.equal(countsAfterThree.completed, 3);
  assert.equal(countsAfterThree.pending, 42);
  assert.equal(countsAfterThree.tcDone, 1);
  assert.equal(countsAfterThree.posDone, 1);
  assert.equal(countsAfterThree.planDone, 0);
  assert.equal(countsAfterThree.rxDone, 1);
  assert.equal(countsAfterThree.rxTotal, 2);
});

test('getNextWorklistItem wraps smoothly when all 45 studies are completed', () => {
  const storage = createMemoryStorage();
  const save = new Save(storage);
  const worklist = buildServiceWorklist(CT_CASES, MRI_CASES, MRI_PLAN_CASES, RX_CATALOG);

  for (const c of CT_CASES) save.submitCaseResult(c.id, 900, 3);
  for (const m of MRI_CASES) save.submitMRIResult('posicoil', m.id, 900, 3);
  for (const p of MRI_PLAN_CASES) save.submitMRIResult('planificador', p.id, 900, 3);
  for (const r of RX_CATALOG) save.submitRXResult(r.id, 950, 3, 95);

  const counts = getWorklistCounts(worklist, save.data);
  assert.equal(counts.total, 45);
  assert.equal(counts.completed, 45);
  assert.equal(counts.pending, 0);
  assert.equal(counts.rxDone, 2);

  const wrapped = getNextWorklistItem(worklist, save.data, worklist[0].uid);
  assert.equal(wrapped.uid, worklist[1].uid);
});

test('filterWorklist filters accurately across all categories including rx', () => {
  const storage = createMemoryStorage();
  const save = new Save(storage);
  const worklist = buildServiceWorklist(CT_CASES, MRI_CASES, MRI_PLAN_CASES, RX_CATALOG);

  save.submitCaseResult(CT_CASES[0].id, 850, 2);
  save.submitRXResult(RX_CATALOG[0].id, 910, 3, 91);

  assert.equal(filterWorklist(worklist, 'all', save.data).length, 45);
  assert.equal(filterWorklist(worklist, 'tc', save.data).length, 10);
  assert.equal(filterWorklist(worklist, 'posicoil', save.data).length, 14);
  assert.equal(filterWorklist(worklist, 'planificador', save.data).length, 19);
  assert.equal(filterWorklist(worklist, 'rx', save.data).length, 2);
  assert.equal(filterWorklist(worklist, 'pending', save.data).length, 43);
});

test('buildWorklistEntryUrl builds accurate isolated wing URLs for tc, posicoil, planificador, and rx', () => {
  assert.equal(
    buildWorklistEntryUrl({ world: 'tc', track: 'ct', caseId: 'torax' }, { basePrefix: '.', difficulty: 'residente', risShift: false }),
    './tc/index.html?caso=torax&modo=residente&from=hospital'
  );
  assert.equal(
    buildWorklistEntryUrl({ world: 'tc', track: 'ct', caseId: 'craneo' }, { basePrefix: '..', difficulty: 'urgencia', risShift: true }),
    '../tc/index.html?caso=craneo&modo=urgencia&from=hospital&risShift=1'
  );
  assert.equal(
    buildWorklistEntryUrl({ world: 'rm', track: 'posicoil', caseId: 'mri_04' }, { basePrefix: '.', risShift: true }),
    './rm/index.html?step=1&caso=mri_04&from=hospital&risShift=1'
  );
  assert.equal(
    buildWorklistEntryUrl({ world: 'rm', track: 'planificador', caseId: 'plan_08' }, { basePrefix: '..', risShift: false }),
    '../rm/index.html?step=2&caso=plan_08&from=hospital'
  );
  assert.equal(
    buildWorklistEntryUrl({ world: 'rx', track: 'rx', caseId: 'humerus_ap' }, { basePrefix: '.', risShift: false }),
    './rx/index.html?lang=es&proj=humerus_ap&from=hospital'
  );
  assert.equal(
    buildWorklistEntryUrl({ world: 'rx', track: 'rx', caseId: 'humerus_lat' }, { basePrefix: '..', risShift: true }),
    '../rx/index.html?lang=es&proj=humerus_lat&from=hospital&risShift=1'
  );
});

test('getLinkedPlanCaseId resolves all PosiCoil IDs to valid matching anatomy MRI_PLAN_CASES entries', () => {
  const validPlanIds = new Set(MRI_PLAN_CASES.map((p) => p.id));
  for (const m of MRI_CASES) {
    const planId = getLinkedPlanCaseId(m.id);
    assert.ok(validPlanIds.has(planId), `Missing linked plan for ${m.id}: ${planId}`);
  }
  assert.equal(getLinkedPlanCaseId('mri_01'), 'plan_06');
  assert.equal(getLinkedPlanCaseId('mri_02'), 'plan_08');
  assert.equal(getLinkedPlanCaseId('mri_03'), 'plan_12');
  assert.equal(getLinkedPlanCaseId('mri_04'), 'plan_10');
  assert.equal(getLinkedPlanCaseId('mri_05'), 'plan_13');
  assert.equal(getLinkedPlanCaseId('mri_06'), 'plan_11');
  assert.equal(getLinkedPlanCaseId('mri_07'), 'plan_09');
  assert.equal(getLinkedPlanCaseId('mri_08'), 'plan_13');
  assert.equal(getLinkedPlanCaseId('mri_09'), 'plan_14');
  assert.equal(getLinkedPlanCaseId('mri_10'), 'plan_15');
  assert.equal(getLinkedPlanCaseId('mri_11'), 'plan_16');
  assert.equal(getLinkedPlanCaseId('mri_12'), 'plan_17');
  assert.equal(getLinkedPlanCaseId('mri_13'), 'plan_18');
  assert.equal(getLinkedPlanCaseId('mri_14'), 'plan_19');
  assert.equal(getLinkedPlanCaseId('unknown_id'), 'plan_01');
});

test('projectWorldToMinimap preserves HOSPITAL_BOUNDS default and projects WORLD_BOUNDS.tc / .rm inside canvas', () => {
  const def = projectWorldToMinimap(-8, -7, 230, 114, 10);
  assert.equal(def.px, 10);
  assert.equal(def.py, 10);
  const defMax = projectWorldToMinimap(HOSPITAL_BOUNDS.maxX, HOSPITAL_BOUNDS.maxZ, 230, 114, 10);
  assert.equal(defMax.px, 220);
  assert.equal(defMax.py, 104);

  const tcWest = projectWorldToMinimap(WORLD_BOUNDS.tc.minX, 0, 230, 114, 10, WORLD_BOUNDS.tc);
  const tcEast = projectWorldToMinimap(WORLD_BOUNDS.tc.maxX, 0, 230, 114, 10, WORLD_BOUNDS.tc);
  assert.equal(tcWest.px, 10);
  assert.equal(tcEast.px, 220);

  const rmWest = projectWorldToMinimap(WORLD_BOUNDS.rm.minX, 0, 230, 114, 10, WORLD_BOUNDS.rm);
  const rmEast = projectWorldToMinimap(WORLD_BOUNDS.rm.maxX, 0, 230, 114, 10, WORLD_BOUNDS.rm);
  assert.equal(rmWest.px, 10);
  assert.equal(rmEast.px, 220);
});
