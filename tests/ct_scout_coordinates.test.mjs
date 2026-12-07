// tests/ct_scout_coordinates.test.mjs — Unit tests for orthogonal X/Y CT scanogram coordinate decoupling & SFOV bounds

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CT_CASES, resetStateForCase } from '../src/sim/CTCases.js';
import {
  getScoutMaxOffsetMm,
  clampScoutOffsetMm,
  getScoutBoxGeometry,
  hitTestScout,
  applyScoutDrag,
} from '../src/sim/ScoutRenderer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const MOCK_CANVAS = { width: 320, height: 274 };
const TORAX_CASE = CT_CASES.find((c) => c.id === 'torax') || CT_CASES[1];

function makeScoutState(overrides = {}) {
  return {
    ...resetStateForCase(TORAX_CASE),
    scoutAcquired: true,
    sfovMm: 400,
    fovMm: 220,
    fovCenterXMm: 0,
    fovCenterYMm: 0,
    rangeStart: -36,
    rangeEnd: 4,
    tiltDeg: 0,
    ...overrides,
  };
}

function makeDragStart(canvas, clinicalCase, state, view, part, px, py) {
  const geom = getScoutBoxGeometry(canvas, clinicalCase, state, view);
  return {
    part,
    px,
    py,
    rangeStart: state.rangeStart,
    rangeEnd: state.rangeEnd,
    fovCenterXMm: geom.centerXMm,
    fovCenterYMm: geom.centerYMm,
    fovMm: geom.fovMm,
  };
}

test('resetStateForCase initializes independent fovCenterXMm and fovCenterYMm to 0', () => {
  for (const c of CT_CASES) {
    const s = resetStateForCase(c);
    assert.equal(s.fovCenterXMm, 0, `${c.id}: fovCenterXMm should start at 0`);
    assert.equal(s.fovCenterYMm, 0, `${c.id}: fovCenterYMm should start at 0`);
  }
});

test('horizontal move drag in AP updates ONLY fovCenterXMm and leaves LAT geometry unaffected', () => {
  const state = makeScoutState({ fovCenterXMm: 0, fovCenterYMm: -24 });
  const apBefore = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, state, 'AP');
  const latBefore = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, state, 'LAT');

  assert.equal(apBefore.axisKey, 'fovCenterXMm');
  assert.equal(apBefore.axisLabel, 'X (R/L)');
  assert.equal(latBefore.axisKey, 'fovCenterYMm');
  assert.equal(latBefore.axisLabel, 'Y (A/P)');

  const dragStart = makeDragStart(MOCK_CANVAS, TORAX_CASE, state, 'AP', 'move', apBefore.cx, apBefore.cy);
  const shiftPx = 35 * apBefore.mmToPxX;
  const patch = applyScoutDrag('move', apBefore.cx + shiftPx, apBefore.cy, dragStart, MOCK_CANVAS, TORAX_CASE, state, 'AP');

  assert.ok(patch, 'AP move should return a patch');
  assert.ok('fovCenterXMm' in patch, 'AP move must set fovCenterXMm');
  assert.equal('fovCenterYMm' in patch, false, 'AP move must NOT touch fovCenterYMm');
  assert.ok(patch.fovCenterXMm >= 34 && patch.fovCenterXMm <= 36, `Expected ~35 mm X shift, got ${patch.fovCenterXMm}`);

  const nextState = { ...state, ...patch };
  assert.equal(nextState.fovCenterYMm, -24);

  const apAfter = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, nextState, 'AP');
  const latAfter = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, nextState, 'LAT');
  assert.ok(apAfter.cx > apBefore.cx + 10, 'AP box cx must move horizontally');
  assert.equal(latAfter.cx, latBefore.cx, 'LAT box cx must remain completely unchanged');
});

test('horizontal move drag in LAT updates ONLY fovCenterYMm and leaves AP geometry unaffected', () => {
  const state = makeScoutState({ fovCenterXMm: 42, fovCenterYMm: 0 });
  const latBefore = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, state, 'LAT');
  const apBefore = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, state, 'AP');

  const dragStart = makeDragStart(MOCK_CANVAS, TORAX_CASE, state, 'LAT', 'move', latBefore.cx, latBefore.cy);
  const shiftPx = -40 * latBefore.mmToPxX;
  const patch = applyScoutDrag('move', latBefore.cx + shiftPx, latBefore.cy, dragStart, MOCK_CANVAS, TORAX_CASE, state, 'LAT');

  assert.ok(patch, 'LAT move should return a patch');
  assert.ok('fovCenterYMm' in patch, 'LAT move must set fovCenterYMm');
  assert.equal('fovCenterXMm' in patch, false, 'LAT move must NOT touch fovCenterXMm');
  assert.ok(patch.fovCenterYMm <= -38 && patch.fovCenterYMm >= -42, `Expected ~-40 mm Y shift, got ${patch.fovCenterYMm}`);

  const nextState = { ...state, ...patch };
  assert.equal(nextState.fovCenterXMm, 42);

  const latAfter = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, nextState, 'LAT');
  const apAfter = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, nextState, 'AP');
  assert.ok(latAfter.cx < latBefore.cx - 10, 'LAT box cx must move horizontally');
  assert.equal(apAfter.cx, apBefore.cx, 'AP box cx must remain completely unchanged');
});

test('top and bottom edge drags synchronize Z range in both views without changing centerX or centerY', () => {
  const state = makeScoutState({ fovCenterXMm: 30, fovCenterYMm: -28, rangeStart: -36, rangeEnd: 0 });
  const apGeom = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, state, 'AP');

  const topPatch = applyScoutDrag('top', apGeom.cx, apGeom.cmToY(-42), null, MOCK_CANVAS, TORAX_CASE, state, 'AP');
  assert.deepEqual(topPatch, { rangeStart: -42, rangeEnd: 0 });
  assert.equal('fovCenterXMm' in topPatch, false);
  assert.equal('fovCenterYMm' in topPatch, false);

  const nextState = { ...state, ...topPatch };
  const botPatch = applyScoutDrag('bottom', apGeom.cx, apGeom.cmToY(4), null, MOCK_CANVAS, TORAX_CASE, nextState, 'LAT');
  assert.deepEqual(botPatch, { rangeStart: -42, rangeEnd: 4 });

  const finalState = { ...nextState, ...botPatch };
  const latAfter = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, finalState, 'LAT');
  const apAfter = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, finalState, 'AP');
  assert.equal(latAfter.y1, apAfter.y1);
  assert.equal(latAfter.y2, apAfter.y2);
  assert.equal(latAfter.centerYMm, -28);
  assert.equal(apAfter.centerXMm, 30);
});

test('left/right border drags resize DFOV symmetrically in both views while preserving independent X/Y centers', () => {
  const state = makeScoutState({ sfovMm: 400, fovMm: 200, fovCenterXMm: 44, fovCenterYMm: -32 });
  const apBefore = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, state, 'AP');
  const dragStart = makeDragStart(MOCK_CANVAS, TORAX_CASE, state, 'AP', 'right', apBefore.x2, apBefore.cy);

  // Pull right handle outward by +40 mm from center (so half-width 100 -> 140 => DFOV 280 mm)
  const targetRightPx = apBefore.cx + 140 * apBefore.mmToPxX;
  const patch = applyScoutDrag('right', targetRightPx, apBefore.cy, dragStart, MOCK_CANVAS, TORAX_CASE, state, 'AP');

  assert.deepEqual(patch, { fovMm: 280 });
  assert.equal('fovCenterXMm' in patch, false);
  assert.equal('fovCenterYMm' in patch, false);

  const nextState = { ...state, ...patch };
  const apAfter = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, nextState, 'AP');
  const latAfter = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, nextState, 'LAT');
  assert.equal(apAfter.fovMm, 280);
  assert.equal(latAfter.fovMm, 280);
  assert.ok(Math.abs(apAfter.w - latAfter.w) < 1e-6, 'DFOV width must remain equal in both views');
  assert.equal(apAfter.cx, apBefore.cx, 'AP centerX must remain anchored during symmetric DFOV resize');
  assert.equal(latAfter.centerYMm, -32, 'LAT centerY must remain independent');
});

test('tilt rotation applies ONLY to LAT and is ignored on AP', () => {
  const state = makeScoutState({ tiltDeg: 14 });
  const latGeom = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, state, 'LAT');
  const apGeom = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, state, 'AP');

  assert.notEqual(latGeom.angleRad, 0);
  assert.equal(apGeom.angleRad, 0);

  // hitTestScout must not expose rotate handle on AP even at the top-center handle position
  assert.equal(hitTestScout(MOCK_CANVAS, apGeom.handles.rotate.x, apGeom.handles.rotate.y, TORAX_CASE, state, 'AP'), null);
  assert.equal(hitTestScout(MOCK_CANVAS, latGeom.handles.rotate.x, latGeom.handles.rotate.y, TORAX_CASE, state, 'LAT'), 'rotate');
  assert.equal(applyScoutDrag('rotate', apGeom.cx + 30, apGeom.cy - 50, null, MOCK_CANVAS, TORAX_CASE, state, 'AP'), null);
  const latRot = applyScoutDrag('rotate', latGeom.cx + 30, latGeom.cy - 50, null, MOCK_CANVAS, TORAX_CASE, state, 'LAT');
  assert.ok(latRot && typeof latRot.tiltDeg === 'number');
});

test('SFOV boundary clamping works independently on X and Y across all SFOV options (including >120 mm)', () => {
  assert.equal(getScoutMaxOffsetMm(240, 200), 20);
  assert.equal(getScoutMaxOffsetMm(320, 200), 60);
  assert.equal(getScoutMaxOffsetMm(400, 200), 100);
  assert.equal(getScoutMaxOffsetMm(500, 120), 190);

  // Values > 120 mm must be allowed when SFOV=500 & DFOV=120
  assert.equal(clampScoutOffsetMm(175, 500, 120), 175);
  assert.equal(clampScoutOffsetMm(-190, 500, 120), -190);
  assert.equal(clampScoutOffsetMm(240, 500, 120), 190);

  // When DFOV expands toward SFOV, each axis clamps independently without crossing SFOV edge
  const state = makeScoutState({ sfovMm: 500, fovMm: 120, fovCenterXMm: 180, fovCenterYMm: -160 });
  const ap120 = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, state, 'AP');
  const lat120 = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, state, 'LAT');
  assert.equal(ap120.centerXMm, 180);
  assert.equal(lat120.centerYMm, -160);

  const tight = { ...state, sfovMm: 400, fovMm: 300 }; // maxOff = 50
  const apTight = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, tight, 'AP');
  const latTight = getScoutBoxGeometry(MOCK_CANVAS, TORAX_CASE, tight, 'LAT');
  assert.equal(apTight.centerXMm, 50);
  assert.equal(latTight.centerYMm, -50);
  assert.ok(apTight.x1 >= apTight.W * 0.5 - apTight.sfovHalfW - 0.01);
  assert.ok(apTight.x2 <= apTight.W * 0.5 + apTight.sfovHalfW + 0.01);
  assert.ok(latTight.x1 >= latTight.W * 0.5 - latTight.sfovHalfW - 0.01);
  assert.ok(latTight.x2 <= latTight.W * 0.5 + latTight.sfovHalfW + 0.01);
});

test('SimulatorGame uses SFOV clampScoutOffsetMm (no ±120 hardcode) and SimHUD exposes X/Y readouts & nudges', () => {
  const simSrc = fs.readFileSync(path.join(REPO_ROOT, 'src', 'sim', 'SimulatorGame.js'), 'utf8');
  assert.ok(simSrc.includes('clampScoutOffsetMm'), 'SimulatorGame.js must use clampScoutOffsetMm');
  assert.equal(/fovCenter[XY]Mm\s*=\s*Math\.max\(-120/.test(simSrc), false, 'Must not hardcode ±120 cap on fovCenterXMm/YMm');
  assert.ok(simSrc.includes("patch.nudge === 'centerX'") && simSrc.includes("patch.nudge === 'centerY'"));

  const hudSrc = fs.readFileSync(path.join(REPO_ROOT, 'src', 'ui', 'SimHUD.js'), 'utf8');
  assert.ok(hudSrc.includes('id="valCenterXMm"') && hudSrc.includes('id="valCenterYMm"'));
  assert.ok(hudSrc.includes('data-nudge="centerX"') && hudSrc.includes('data-nudge="centerY"'));
  assert.ok(hudSrc.includes('X (AP · R/L)') && hudSrc.includes('Y (LAT · A/P)'));
});
