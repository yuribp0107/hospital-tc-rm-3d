// tests/ui_plugins.test.mjs — Unit tests for pure UI plugin math, UIPluginManager, Save persistence, and workspace plugin metadata

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  HOSPITAL_BOUNDS,
  projectWorldToMinimap,
  computeWaypointInfo,
  evaluateCTCoach,
  evaluateMRICoach,
  computeRankProgress,
} from '../shared/ui/uiPluginMath.js';
import { UIPluginManager } from '../shared/ui/UIPluginManager.js';
import { Save, RANKS } from '../shared/core/Save.js';
import { CT_CASES } from '../tc/src/sim/CTCases.js';
import { MRI_CASES } from '../rm/src/sim/MRICases.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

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
    _dump() {
      return Object.fromEntries(store.entries());
    },
  };
}

// ---------------------------------------------------------------------------
// 1. shared/ui/uiPluginMath.js
// ---------------------------------------------------------------------------

test('projectWorldToMinimap maps corners, wings, and clamps out-of-bounds coordinates', () => {
  const W = 230;
  const H = 114;
  const PAD = 10;

  // Exact min corner -> (PAD, PAD), norm (0, 0)
  const minCorner = projectWorldToMinimap(HOSPITAL_BOUNDS.minX, HOSPITAL_BOUNDS.minZ, W, H, PAD);
  assert.equal(minCorner.normX, 0);
  assert.equal(minCorner.normZ, 0);
  assert.equal(minCorner.px, PAD);
  assert.equal(minCorner.py, PAD);

  // Exact max corner -> (W - PAD, H - PAD), norm (1, 1)
  const maxCorner = projectWorldToMinimap(HOSPITAL_BOUNDS.maxX, HOSPITAL_BOUNDS.maxZ, W, H, PAD);
  assert.equal(maxCorner.normX, 1);
  assert.equal(maxCorner.normZ, 1);
  assert.equal(maxCorner.px, W - PAD);
  assert.equal(maxCorner.py, H - PAD);

  // Midpoint of hospital bounds -> exact center
  const midX = (HOSPITAL_BOUNDS.minX + HOSPITAL_BOUNDS.maxX) / 2;
  const midZ = (HOSPITAL_BOUNDS.minZ + HOSPITAL_BOUNDS.maxZ) / 2;
  const center = projectWorldToMinimap(midX, midZ, W, H, PAD);
  assert.ok(Math.abs(center.normX - 0.5) < 1e-9);
  assert.ok(Math.abs(center.normZ - 0.5) < 1e-9);
  assert.ok(Math.abs(center.px - W / 2) < 1e-9);
  assert.ok(Math.abs(center.py - H / 2) < 1e-9);

  // CT wing scanner (-1.5, -2.5) lies left of wing divider (11.25), RM magnet (22.0, -2.2) lies right
  const ctPos = projectWorldToMinimap(-1.5, -2.5, W, H, PAD);
  const dividerPos = projectWorldToMinimap(11.25, 0, W, H, PAD);
  const mriPos = projectWorldToMinimap(22.0, -2.2, W, H, PAD);
  assert.ok(ctPos.px < dividerPos.px, 'CT wing should project left of divider');
  assert.ok(mriPos.px > dividerPos.px, 'RM wing should project right of divider');
  assert.ok(ctPos.normX > 0 && ctPos.normX < 0.5);
  assert.ok(mriPos.normX > 0.8 && mriPos.normX < 1);

  // Out-of-bounds clamping (far below min & far above max)
  const clampedLow = projectWorldToMinimap(-500, -500, W, H, PAD);
  assert.deepEqual(clampedLow, minCorner);

  const clampedHigh = projectWorldToMinimap(500, 500, W, H, PAD);
  assert.deepEqual(clampedHigh, maxCorner);
});

test('computeWaypointInfo computes accurate Euclidean distance, bearing, and relative angle', () => {
  // 3-4-5 triangle: player at (0, 0), station at (3, -4) -> dist 5
  const diag = computeWaypointInfo(
    { x: 0, z: 0 },
    0, // facing North (-Z): forward = (0, -1)
    { id: 'gantry', label: 'Gantry TC', x: 3, z: -4, wing: 'tc' },
  );
  assert.ok(Math.abs(diag.distanceM - 5) < 1e-9);
  assert.ok(Math.abs(diag.bearingRad - Math.atan2(3, 4)) < 1e-9);
  assert.ok(Math.abs(diag.relativeAngleRad - Math.atan2(3, 4)) < 1e-9);
  assert.equal(diag.stationId, 'gantry');
  assert.equal(diag.label, 'Gantry TC');
  assert.equal(diag.wing, 'tc');

  // Cardinal bearings with player facing North (yaw = 0)
  const north = computeWaypointInfo({ x: 1, z: 2 }, 0, { id: 'n', label: 'N', x: 1, z: -3, wing: 'tc' });
  assert.ok(Math.abs(north.distanceM - 5) < 1e-9);
  assert.ok(Math.abs(north.bearingRad - 0) < 1e-9);
  assert.ok(Math.abs(north.relativeAngleRad - 0) < 1e-9);

  const east = computeWaypointInfo({ x: 0, z: 0 }, 0, { id: 'e', label: 'E', x: 6, z: 0, wing: 'rm' });
  assert.ok(Math.abs(east.distanceM - 6) < 1e-9);
  assert.ok(Math.abs(east.bearingRad - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(east.relativeAngleRad - Math.PI / 2) < 1e-9);

  const west = computeWaypointInfo({ x: 0, z: 0 }, 0, { id: 'w', label: 'W', x: -4, z: 0, wing: 'tc' });
  assert.ok(Math.abs(west.bearingRad - (-Math.PI / 2)) < 1e-9);
  assert.ok(Math.abs(west.relativeAngleRad - (-Math.PI / 2)) < 1e-9);

  // Turning player to face East (yaw = -PI/2 -> forward = (-sin(-PI/2), -cos(-PI/2)) = (+1, 0))
  const facingEast = computeWaypointInfo({ x: 0, z: 0 }, -Math.PI / 2, { id: 'e', label: 'E', x: 10, z: 0, wing: 'rm' });
  assert.ok(Math.abs(facingEast.distanceM - 10) < 1e-9);
  assert.ok(Math.abs(facingEast.relativeAngleRad) < 1e-9);

  // Null / missing inputs handled safely
  const safeNull = computeWaypointInfo(null, 0, null);
  assert.equal(safeNull.distanceM, 0);
  assert.equal(safeNull.bearingRad, 0);
  assert.equal(safeNull.relativeAngleRad, 0);
  assert.equal(safeNull.stationId, null);
});

test('evaluateCTCoach handles free, residente, and urgencia modes accurately', () => {
  const ctCase = CT_CASES[0]; // craneo: HFS, down, headrest, y=0±3, z=-62±5, tilt=15±4, lasersRequired=true
  const perfectState = {
    orientation: ctCase.target.orientation,
    arms: ctCase.target.arms,
    accessory: ctCase.target.accessory,
    tableYCm: ctCase.target.yCm,
    tableZCm: ctCase.target.zCm,
    tiltDeg: ctCase.target.tiltDeg,
    lasersOn: true,
    zeroed: false,
  };

  // 'free' -> visible=true, detailLevel='full', 7 items, 100% when matching
  const freePerfect = evaluateCTCoach(ctCase, perfectState, 'free');
  assert.equal(freePerfect.visible, true);
  assert.equal(freePerfect.detailLevel, 'full');
  assert.equal(freePerfect.totalCount, 7);
  assert.equal(freePerfect.items.length, 7);
  assert.equal(freePerfect.readyCount, 7);
  assert.equal(freePerfect.readyPct, 100);
  assert.ok(freePerfect.items.every((item) => item.ok === true));

  // Tolerance boundary + zeroed fallback for lasers
  const boundaryState = {
    orientation: ctCase.target.orientation,
    arms: ctCase.target.arms,
    accessory: ctCase.target.accessory,
    tableYCm: ctCase.target.yCm + ctCase.tolerance.yCm,
    tableZCm: ctCase.target.zCm - ctCase.tolerance.zCm,
    tiltDeg: ctCase.target.tiltDeg + ctCase.tolerance.tiltDeg,
    lasersOn: false,
    zeroed: true,
  };
  const freeBoundary = evaluateCTCoach(ctCase, boundaryState, 'free');
  assert.equal(freeBoundary.readyCount, 7);
  assert.equal(freeBoundary.readyPct, 100);

  // Off-target state flags individual mismatches
  const partialState = {
    orientation: 'FFS',
    arms: 'up',
    accessory: 'none',
    tableYCm: ctCase.target.yCm + ctCase.tolerance.yCm + 1,
    tableZCm: ctCase.target.zCm,
    tiltDeg: ctCase.target.tiltDeg,
    lasersOn: false,
    zeroed: false,
  };
  const freePartial = evaluateCTCoach(ctCase, partialState, 'free');
  assert.equal(freePartial.visible, true);
  assert.equal(freePartial.readyCount, 2); // only tableZCm and tiltDeg match
  assert.equal(freePartial.readyPct, Math.round((2 / 7) * 100));
  const byId = Object.fromEntries(freePartial.items.map((it) => [it.id, it.ok]));
  assert.equal(byId.orientation, false);
  assert.equal(byId.arms, false);
  assert.equal(byId.accessory, false);
  assert.equal(byId.tableYCm, false);
  assert.equal(byId.tableZCm, true);
  assert.equal(byId.tiltDeg, true);
  assert.equal(byId.lasers, false);

  // 'residente' -> visible=true, detailLevel='summary'
  const residenteRes = evaluateCTCoach(ctCase, partialState, 'residente');
  assert.equal(residenteRes.visible, true);
  assert.equal(residenteRes.detailLevel, 'summary');
  assert.equal(residenteRes.readyCount, 2);
  assert.equal(residenteRes.totalCount, 7);

  // 'urgencia' -> visible=false, detailLevel='hidden'
  const urgenciaRes = evaluateCTCoach(ctCase, perfectState, 'urgencia');
  assert.equal(urgenciaRes.visible, false);
  assert.equal(urgenciaRes.detailLevel, 'hidden');
  assert.equal(urgenciaRes.readyCount, 0);
  assert.equal(urgenciaRes.totalCount, 0);
  assert.equal(urgenciaRes.readyPct, 0);
  assert.deepEqual(urgenciaRes.items, []);
});

test('evaluateMRICoach flags missing biosecurity & off-target Z/X and returns 100% when all 6 match', () => {
  // Use case 4 (Hombro Izquierdo) which has non-zero targetXMm = 28 and targetZCm = -62
  const mriCase = MRI_CASES[3];

  const badState = {
    activeCoil: mriCase.reqCoil,
    coilConfig: mriCase.reqCoilConfig,
    entry: mriCase.reqEntry,
    posture: mriCase.reqPosture,
    arms: mriCase.reqArms,
    rfPads: false,
    earProtection: true,
    tableZCm: mriCase.targetZCm + 12, // off-target (> 8)
    tableXMm: mriCase.targetXMm - 15, // off-target (> 8)
  };
  const badEval = evaluateMRICoach(mriCase, badState);
  assert.equal(badEval.visible, true);
  assert.equal(badEval.totalCount, 6);
  assert.equal(badEval.readyCount, 3);
  assert.equal(badEval.readyPct, 50);

  const badById = Object.fromEntries(badEval.items.map((it) => [it.id, it.ok]));
  assert.equal(badById.coil, true);
  assert.equal(badById.coilConfig, true);
  assert.equal(badById.posture, true);
  assert.equal(badById.biosecurity, false, 'Missing rfPads must fail biosecurity');
  assert.equal(badById.laserZ, false, 'Off-target Z must fail laserZ');
  assert.equal(badById.isoX, false, 'Off-target X must fail isoX');

  // Missing earProtection alone also fails biosecurity
  const missingEar = evaluateMRICoach(mriCase, {
    ...badState,
    rfPads: true,
    earProtection: false,
    tableZCm: mriCase.targetZCm,
    tableXMm: mriCase.targetXMm,
  });
  const earItem = missingEar.items.find((it) => it.id === 'biosecurity');
  assert.equal(earItem.ok, false);
  assert.equal(missingEar.readyCount, 5);

  // All 6 items matching (at boundary ±8) -> 100%
  const perfectEval = evaluateMRICoach(mriCase, {
    activeCoil: mriCase.reqCoil,
    coilConfig: mriCase.reqCoilConfig,
    entry: mriCase.reqEntry,
    posture: mriCase.reqPosture,
    arms: mriCase.reqArms,
    rfPads: true,
    earProtection: true,
    tableZCm: mriCase.targetZCm + 8,
    tableXMm: mriCase.targetXMm - 8,
  });
  assert.equal(perfectEval.visible, true);
  assert.equal(perfectEval.totalCount, 6);
  assert.equal(perfectEval.readyCount, 6);
  assert.equal(perfectEval.readyPct, 100);
  assert.ok(perfectEval.items.every((it) => it.ok === true));
});

test('computeRankProgress handles 0 XP, mid-tier progressPct, and max-rank XP', () => {
  // 0 XP -> first rank
  const zero = computeRankProgress(0, RANKS);
  assert.equal(zero.currentRank, 'Estudiante');
  assert.equal(zero.nextRank, 'Residente');
  assert.equal(zero.currentMinXp, 0);
  assert.equal(zero.nextMinXp, 1500);
  assert.equal(zero.xpToNext, 1500);
  assert.equal(zero.progressPct, 0);
  assert.equal(zero.isMaxRank, false);

  // Mid-tier: 2500 XP between Residente (1500) and Tecnólogo TC (3500) -> 50%
  const mid = computeRankProgress(2500, RANKS);
  assert.equal(mid.currentRank, 'Residente');
  assert.equal(mid.nextRank, 'Tecnólogo TC');
  assert.equal(mid.currentMinXp, 1500);
  assert.equal(mid.nextMinXp, 3500);
  assert.equal(mid.xpToNext, 1000);
  assert.equal(mid.progressPct, 50);
  assert.equal(mid.isMaxRank, false);

  // Exact max rank (10500 XP) and beyond (25000 XP)
  const atMax = computeRankProgress(10500, RANKS);
  assert.equal(atMax.currentRank, 'Jefe de Radiología');
  assert.equal(atMax.nextRank, null);
  assert.equal(atMax.nextMinXp, null);
  assert.equal(atMax.xpToNext, 0);
  assert.equal(atMax.progressPct, 100);
  assert.equal(atMax.isMaxRank, true);

  const aboveMax = computeRankProgress(25000, RANKS);
  assert.equal(aboveMax.currentRank, 'Jefe de Radiología');
  assert.equal(aboveMax.nextRank, null);
  assert.equal(aboveMax.xpToNext, 0);
  assert.equal(aboveMax.progressPct, 100);
  assert.equal(aboveMax.isMaxRank, true);
});

// ---------------------------------------------------------------------------
// 2. shared/ui/UIPluginManager.js
// ---------------------------------------------------------------------------

test('UIPluginManager manages lifecycle, duplicate guard, filtering, and Save persistence', () => {
  const storage = createMemoryStorage();
  const save = new Save(storage);
  const manager = new UIPluginManager({ hostRoot: null, save });

  const calls = {
    aMounted: 0,
    aUpdates: 0,
    aEvents: [],
    aEnabledLog: [],
    bMounted: 0,
    bUpdates: 0,
    bEvents: [],
    bEnabledLog: [],
    bDisposed: 0,
  };

  const pluginA = {
    id: 'alpha',
    name: 'Alpha',
    icon: '🅰️',
    description: 'Alpha plugin',
    defaultEnabled: true,
    mount() { calls.aMounted += 1; },
    update(dt, snap) { calls.aUpdates += 1; assert.equal(dt, 0.016); assert.equal(snap.mode, 'walk'); },
    onEvent(evt, payload) { calls.aEvents.push({ evt, payload }); },
    setEnabled(en) { calls.aEnabledLog.push(en); },
  };

  const pluginB = {
    id: 'beta',
    name: 'Beta',
    icon: '🅱️',
    description: 'Beta plugin',
    defaultEnabled: false,
    mount() { calls.bMounted += 1; },
    update() { calls.bUpdates += 1; },
    onEvent(evt, payload) { calls.bEvents.push({ evt, payload }); },
    setEnabled(en) { calls.bEnabledLog.push(en); },
    dispose() { calls.bDisposed += 1; },
  };

  manager.register(pluginA).register(pluginB);

  // Duplicate ID & invalid ID protection
  assert.throws(() => manager.register({ id: 'alpha', name: 'Dup' }), /duplicado/i);
  assert.throws(() => manager.register({ id: '   ' }), /no vacío/i);
  assert.throws(() => manager.register(null), /no vacío/i);

  // Mount all
  manager.mountAll({ getSnapshot: () => ({ mode: 'walk' }) });
  assert.equal(calls.aMounted, 1);
  assert.equal(calls.bMounted, 1);
  assert.deepEqual(calls.aEnabledLog, [true]);
  assert.deepEqual(calls.bEnabledLog, [false]);
  assert.equal(manager.isEnabled('alpha'), true);
  assert.equal(manager.isEnabled('beta'), false);

  // Update skips disabled plugin B
  manager.update(0.016, { mode: 'walk' });
  assert.equal(calls.aUpdates, 1);
  assert.equal(calls.bUpdates, 0);

  // Emit fans out ONLY to enabled plugin A
  manager.emit('ctStateChanged', { step: 2 });
  assert.equal(calls.aEvents.length, 1);
  assert.equal(calls.aEvents[0].evt, 'ctStateChanged');
  assert.equal(calls.bEvents.length, 0);

  // Enable plugin B via setEnabled -> persists to Save, notifies enabled plugin A
  assert.equal(manager.setEnabled('beta', true), true);
  assert.equal(manager.isEnabled('beta'), true);
  assert.equal(save.isPluginEnabled('beta'), true);
  assert.equal(calls.aEvents.at(-1).evt, 'pluginToggled');
  assert.deepEqual(calls.aEvents.at(-1).payload, { id: 'beta', enabled: true });

  // Now both A and B receive update and emit
  manager.update(0.016, { mode: 'walk' });
  assert.equal(calls.aUpdates, 2);
  assert.equal(calls.bUpdates, 1);

  manager.emit('modeChanged', { mode: 'gantry' });
  assert.equal(calls.bEvents.length, 1);
  assert.equal(calls.bEvents[0].evt, 'modeChanged');

  // Toggle disables alpha and persists
  assert.equal(manager.toggle('alpha'), false);
  assert.equal(manager.isEnabled('alpha'), false);
  assert.equal(save.isPluginEnabled('alpha'), false);

  // List exposes accurate state
  const listed = manager.list();
  assert.equal(listed.length, 2);
  assert.equal(listed.find((p) => p.id === 'alpha').enabled, false);
  assert.equal(listed.find((p) => p.id === 'beta').enabled, true);

  // Persisted toggle state is restored in a fresh Save + UIPluginManager instance
  const reloadedSave = new Save(storage);
  const reloadedMgr = new UIPluginManager({ hostRoot: null, save: reloadedSave });
  reloadedMgr.register({ id: 'alpha', name: 'Alpha', defaultEnabled: true });
  reloadedMgr.register({ id: 'beta', name: 'Beta', defaultEnabled: false });
  assert.equal(reloadedMgr.isEnabled('alpha'), false);
  assert.equal(reloadedMgr.isEnabled('beta'), true);

  // Headless menu helpers & dispose
  assert.equal(manager.toggleMenu(), true);
  assert.equal(manager.isMenuOpen(), true);
  assert.equal(manager.closeMenu(), true);
  assert.equal(manager.isMenuOpen(), false);
  manager.dispose();
  assert.equal(calls.bDisposed, 1);
});

// ---------------------------------------------------------------------------
// 3. shared/core/Save.js (Schema v2)
// ---------------------------------------------------------------------------

test('Save maintains legacy v1 backward compatibility with v2 defaults', () => {
  const legacyV1 = {
    coins: 420,
    xp: 1850,
    bestScores: { craneo: { score: 94, stars: 3 } },
    completed: ['craneo'],
    bestStreak: 4,
    shiftRuns: 2,
  };
  const storage = createMemoryStorage({
    'simuladorTcRoblox.v1': JSON.stringify(legacyV1),
  });

  const save = new Save(storage);
  assert.equal(save.data.schemaVersion, 2);
  assert.equal(save.data.coins, 420);
  assert.equal(save.data.xp, 1850);
  assert.deepEqual(save.data.completed, ['craneo']);
  assert.deepEqual(save.getBest('craneo'), { score: 94, stars: 3 });
  assert.equal(save.data.bestStreak, 4);
  assert.equal(save.data.shiftRuns, 2);
  assert.equal(save.getRank(), 'Residente');

  // New v2 fields receive clean defaults
  assert.deepEqual(save.data.mriPosScores, {});
  assert.deepEqual(save.data.mriPosCompleted, []);
  assert.deepEqual(save.data.mriPlanScores, {});
  assert.deepEqual(save.data.mriPlanCompleted, []);
  assert.deepEqual(save.data.rxScores, {});
  assert.deepEqual(save.data.rxCompleted, []);
  assert.deepEqual(save.getPluginPrefs(), {
    cameraPreset: 'standard',
    lightingPreset: 'clinical_day',
    hudCompact: false,
    difficulty: 'free',
    labCoat: false,
    muted: false,
  });
});

test('Save isolates CT, MRI, and RX tracks and sums all 45 studies cleanly', () => {
  const storage = createMemoryStorage();
  const save = new Save(storage);

  // Submit 2 CT cases
  save.submitCaseResult('craneo', 92, 3);
  save.submitCaseResult('torax', 80, 2);

  // Submit MRI PosiCoil results (must NOT touch CT data.completed or bestScores!)
  assert.equal(save.submitMRIResult('posicoil', 'mri_01', 88, 2), true);
  assert.equal(save.submitMRIResult('posicoil', 'mri_01', 75, 1), false); // lower score not a record
  assert.deepEqual(save.getMRIBest('posicoil', 'mri_01'), { score: 88, stars: 2 });
  assert.equal(save.submitMRIResult('posicoil', 'mri_01', 96, 3), true);
  assert.deepEqual(save.getMRIBest('posicoil', 'mri_01'), { score: 96, stars: 3 });
  assert.equal(save.submitMRIResult('posicoil', 'mri_02', 90, 3), true);

  // Submit MRI Planificador results (must NOT touch CT data.completed!)
  assert.equal(save.submitMRIResult('planificador', 'plan_01', 95, 3), true);
  assert.deepEqual(save.getMRIBest('planificador', 'plan_01'), { score: 95, stars: 3 });

  // Submit RX result (must NOT touch CT data.completed!)
  assert.equal(save.submitRXResult('humerus_ap', 930, 3, 93), true);
  assert.deepEqual(save.getRXBest('humerus_ap'), { score: 930, stars: 3, pct: 93 });

  // Invalid track returns false and changes nothing
  assert.equal(save.submitMRIResult('invalid_track', 'x', 100, 3), false);

  // Verify CT data.completed is untouched by MRI/RX results
  assert.deepEqual(save.data.completed, ['craneo', 'torax']);
  assert.equal(save.getCompletedCount(), 2);
  assert.equal(save.getBest('mri_01'), null);
  assert.equal(save.getBest('plan_01'), null);
  assert.equal(save.getBest('humerus_ap'), null);

  // Summary sums all 45 studies (10 CT + 14 PosiCoil + 19 Planificador + 2 RX)
  const summary = save.getProgressSummary();
  assert.equal(summary.ctCompleted, 2);
  assert.equal(summary.ctTotal, 10);
  assert.equal(summary.mriPosCompleted, 2);
  assert.equal(summary.mriPosTotal, 14);
  assert.equal(summary.mriPlanCompleted, 1);
  assert.equal(summary.mriPlanTotal, 19);
  assert.equal(summary.rxCompleted, 1);
  assert.equal(summary.rxTotal, 2);
  assert.equal(summary.totalCompleted, 6);
  assert.equal(summary.totalCases, 45);
  assert.equal(summary.completionPct, Math.round((6 / 45) * 100));

  // Reload from storage verifies persistence of all tracks
  const reloaded = new Save(storage);
  assert.deepEqual(reloaded.getProgressSummary(), summary);
  assert.deepEqual(reloaded.getMRIBest('posicoil', 'mri_01'), { score: 96, stars: 3 });
  assert.deepEqual(reloaded.getMRIBest('planificador', 'plan_01'), { score: 95, stars: 3 });
  assert.deepEqual(reloaded.getRXBest('humerus_ap'), { score: 930, stars: 3, pct: 93 });
});

test('Save getPluginPrefs and setPluginPrefs round-trip cleanly and persist', () => {
  const storage = createMemoryStorage();
  const save = new Save(storage);

  const updated = save.setPluginPrefs({
    cameraPreset: 'wide',
    lightingPreset: 'night_shift',
    hudCompact: true,
    difficulty: 'residente',
    labCoat: true,
    muted: true,
    unknownKey: 'ignored',
  });

  assert.deepEqual(updated, {
    cameraPreset: 'wide',
    lightingPreset: 'night_shift',
    hudCompact: true,
    difficulty: 'residente',
    labCoat: true,
    muted: true,
  });

  // Shallow copy protects internal state
  updated.cameraPreset = 'mutated';
  assert.equal(save.getPluginPrefs().cameraPreset, 'wide');

  // Round-trip via fresh Save instance
  const reloaded = new Save(storage);
  assert.deepEqual(reloaded.getPluginPrefs(), {
    cameraPreset: 'wide',
    lightingPreset: 'night_shift',
    hudCompact: true,
    difficulty: 'residente',
    labCoat: true,
    muted: true,
  });
});

// ---------------------------------------------------------------------------
// 4. Antigravity workspace plugin files
// ---------------------------------------------------------------------------

test('Antigravity workspace plugin files exist and have valid metadata/frontmatter', () => {
  const pluginDir = path.join(REPO_ROOT, '.agents', 'plugins', 'hospital-ui-gameplay');
  const pluginJsonPath = path.join(pluginDir, 'plugin.json');
  const agentsMdPath = path.join(pluginDir, 'rules', 'AGENTS.md');
  const skillMdPath = path.join(pluginDir, 'skills', 'verify-sim-ui', 'SKILL.md');

  assert.ok(fs.existsSync(pluginJsonPath), 'plugin.json must exist');
  assert.ok(fs.existsSync(agentsMdPath), 'rules/AGENTS.md must exist');
  assert.ok(fs.existsSync(skillMdPath), 'skills/verify-sim-ui/SKILL.md must exist');

  // plugin.json schema fields
  const parsed = JSON.parse(fs.readFileSync(pluginJsonPath, 'utf8'));
  assert.equal(typeof parsed.$schema, 'string');
  assert.ok(parsed.$schema.length > 0);
  assert.equal(parsed.name, 'hospital-ui-gameplay');
  assert.equal(typeof parsed.displayName, 'string');
  assert.ok(parsed.displayName.length > 0);
  assert.equal(typeof parsed.version, 'string');
  assert.ok(parsed.version.length > 0);
  assert.equal(typeof parsed.description, 'string');
  assert.ok(parsed.description.length > 0);

  // AGENTS.md non-empty
  const agentsMd = fs.readFileSync(agentsMdPath, 'utf8');
  assert.ok(agentsMd.trim().length > 50, 'AGENTS.md should contain substantive workspace rules');

  // SKILL.md valid YAML frontmatter with name: and description:
  const skillMd = fs.readFileSync(skillMdPath, 'utf8');
  const fmMatch = skillMd.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  assert.ok(fmMatch, 'SKILL.md must begin with valid YAML frontmatter delimited by ---');
  const frontmatter = fmMatch[1];
  assert.match(frontmatter, /^name:\s*verify-sim-ui\s*$/m);
  assert.match(frontmatter, /^description:\s*\S.+$/m);
});
