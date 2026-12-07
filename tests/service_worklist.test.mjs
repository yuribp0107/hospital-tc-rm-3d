import test from 'node:test';
import assert from 'node:assert/strict';

import { CT_CASES } from '../src/sim/CTCases.js';
import { MRI_CASES } from '../src/sim/MRICases.js';
import { MRI_PLAN_CASES } from '../src/sim/MRIPlannerRenderer.js';
import { Save } from '../src/core/Save.js';
import {
  buildServiceWorklist,
  isWorklistItemCompleted,
  getWorklistItemBest,
  getNextWorklistItem,
  filterWorklist,
  getWorklistCounts,
  getLinkedPlanCaseId,
} from '../src/sim/ServiceWorklist.js';
import {
  HOSPITAL_BOUNDS,
  WORLD_BOUNDS,
  projectWorldToMinimap,
} from '../src/ui/uiPluginMath.js';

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

test('buildServiceWorklist builds all 43 unique cases interleaving TC and RM', () => {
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
  assert.equal(counts.completed, 0);
  assert.equal(counts.pending, 43);

  // Primeros pacientes alternan TC y RM
  assert.equal(worklist[0].world, 'tc');
  assert.equal(worklist[1].world, 'rm');
  assert.equal(worklist[2].world, 'tc');
  assert.equal(worklist[3].world, 'rm');
});

test('getNextWorklistItem advances across TC, PosiCoil RM, and Planificador RM without polluting Save', () => {
  const storage = createMemoryStorage();
  const save = new Save(storage);
  const worklist = buildServiceWorklist(CT_CASES, MRI_CASES, MRI_PLAN_CASES);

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

  const countsAfterTwo = getWorklistCounts(worklist, save.data);
  assert.equal(countsAfterTwo.completed, 2);
  assert.equal(countsAfterTwo.pending, 41);
  assert.equal(countsAfterTwo.tcDone, 1);
  assert.equal(countsAfterTwo.posDone, 1);
  assert.equal(countsAfterTwo.planDone, 0);
});

test('getNextWorklistItem wraps smoothly when all 43 studies are completed', () => {
  const storage = createMemoryStorage();
  const save = new Save(storage);
  const worklist = buildServiceWorklist(CT_CASES, MRI_CASES, MRI_PLAN_CASES);

  for (const c of CT_CASES) save.submitCaseResult(c.id, 900, 3);
  for (const m of MRI_CASES) save.submitMRIResult('posicoil', m.id, 900, 3);
  for (const p of MRI_PLAN_CASES) save.submitMRIResult('planificador', p.id, 900, 3);

  const counts = getWorklistCounts(worklist, save.data);
  assert.equal(counts.completed, 43);
  assert.equal(counts.pending, 0);

  const wrapped = getNextWorklistItem(worklist, save.data, worklist[0].uid);
  assert.equal(wrapped.uid, worklist[1].uid);
});

test('filterWorklist filters accurately across all categories', () => {
  const storage = createMemoryStorage();
  const save = new Save(storage);
  const worklist = buildServiceWorklist(CT_CASES, MRI_CASES, MRI_PLAN_CASES);

  save.submitCaseResult(CT_CASES[0].id, 850, 2);

  assert.equal(filterWorklist(worklist, 'all', save.data).length, 43);
  assert.equal(filterWorklist(worklist, 'tc', save.data).length, 10);
  assert.equal(filterWorklist(worklist, 'posicoil', save.data).length, 14);
  assert.equal(filterWorklist(worklist, 'planificador', save.data).length, 19);
  assert.equal(filterWorklist(worklist, 'pending', save.data).length, 42);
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
