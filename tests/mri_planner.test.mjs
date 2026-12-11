// tests/mri_planner.test.mjs — Unit tests for MRI Triplanar Planner 3D geometry, interaction, W/L, slice scroll, custom images, and clinical scoring

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MRI_PLAN_CASES,
  LOCALIZER_SLICE_COUNT,
  LOCALIZER_SLICE_CENTER,
  DEFAULT_WINDOW_WIDTH,
  DEFAULT_WINDOW_LEVEL,
  createInitialMRIPlanState,
  computeCoverageMm,
  computeLocalizerSlicePosMm,
  computeWindowLevelFilter,
  getMRIPlaneAxisMapping,
  getPlaneBoxGeometry,
  hitTestMRIPlane,
  applyMRIPlaneDrag,
  evaluateMRIPlanning,
  setCustomMRIPlaneImage,
  getCustomMRIPlaneImage,
  hasCustomMRIPlaneImage,
  clearCustomMRIPlaneImage,
  clearAllCustomMRIPlaneImages,
} from '../rm/src/sim/MRIPlannerRenderer.js';

const MOCK_CANVAS = { width: 248, height: 248 };

function buildDragSnapshot(canvas, plane, state, part, px, py) {
  const geom = getPlaneBoxGeometry(canvas, plane, state);
  return {
    part,
    px,
    py,
    cx: geom.cx,
    cy: geom.cy,
    w: geom.w,
    h: geom.h,
    halfW: geom.halfW,
    halfH: geom.halfH,
    angleRad: geom.angleRad,
    pxPerMm: geom.pxPerMm,
    widthParam: geom.widthParam,
    heightParam: geom.heightParam,
    hCenterKey: geom.hCenterKey,
    vCenterKey: geom.vCenterKey,
    centerX: state.centerX,
    centerY: state.centerY,
    centerZ: state.centerZ,
    fovXMm: state.fovXMm,
    fovYMm: state.fovYMm,
    slicesCount: state.slicesCount,
    sliceMm: state.sliceMm,
    sliceGapMm: state.sliceGapMm,
  };
}

// ---------------------------------------------------------------------------
// 1. 3D Orthogonal Axis Mapping & Shared Box Dimensions
// ---------------------------------------------------------------------------

test('getMRIPlaneAxisMapping and getPlaneBoxGeometry enforce 3D orthogonal consistency across all modes', () => {
  const modes = ['AXIAL', 'CORONAL', 'SAGITTAL'];
  const planes = ['SAG', 'COR', 'AX'];
  const phaseAxes = ['RL', 'AP'];

  for (const planeMode of modes) {
    for (const phaseAxis of phaseAxes) {
      const state = {
        ...createInitialMRIPlanState(MRI_PLAN_CASES[0]),
        planeMode,
        phaseAxis,
        fovXMm: 220,
        fovYMm: 185,
        slicesCount: 22,
        sliceMm: 4.0,
        sliceGapMm: 0.8,
      };

      const mappings = {};
      const geoms = {};
      for (const p of planes) {
        mappings[p] = getMRIPlaneAxisMapping(p, state);
        geoms[p] = getPlaneBoxGeometry(MOCK_CANVAS, p, state);
        assert.equal(mappings[p].plane, p);
      }

      // Shared 3D axis extents must match across orthogonal views
      // SAG (AP x SI), COR (RL x SI), AX (RL x AP)
      assert.ok(Math.abs(geoms.SAG.w - geoms.AX.h) < 1e-6, `${planeMode}/${phaseAxis}: SAG.w === AX.h`);
      assert.ok(Math.abs(geoms.SAG.h - geoms.COR.h) < 1e-6, `${planeMode}/${phaseAxis}: SAG.h === COR.h`);
      assert.ok(Math.abs(geoms.COR.w - geoms.AX.w) < 1e-6, `${planeMode}/${phaseAxis}: COR.w === AX.w`);

      // Exactly one view is in-plane
      const inPlaneCount = planes.filter((p) => mappings[p].isInPlane).length;
      assert.equal(inPlaneCount, 1);
    }
  }

  // Specifically verify CORONAL on SAG draws vertical slice stack (AP stack)
  const coronalState = { ...createInitialMRIPlanState(MRI_PLAN_CASES[1]), planeMode: 'CORONAL', phaseAxis: 'RL' };
  const sagCorMap = getMRIPlaneAxisMapping('SAG', coronalState);
  assert.equal(sagCorMap.isInPlane, false);
  assert.equal(sagCorMap.sliceDrawMode, 'slices_v');
  assert.equal(sagCorMap.widthParam, 'slicesCount');

  const axCorMap = getMRIPlaneAxisMapping('AX', coronalState);
  assert.equal(axCorMap.sliceDrawMode, 'slices_h');
  assert.equal(axCorMap.heightParam, 'slicesCount');

  const corCorMap = getMRIPlaneAxisMapping('COR', coronalState);
  assert.equal(corCorMap.isInPlane, true);
  assert.equal(corCorMap.sliceDrawMode, 'inplane');
});

// ---------------------------------------------------------------------------
// 2. hitTestMRIPlane (unrotated & rotated boxes)
// ---------------------------------------------------------------------------

test('hitTestMRIPlane detects rotate, edges, interior move, and null outside both at 0° and -28°', () => {
  const state0 = createInitialMRIPlanState(MRI_PLAN_CASES[0]);
  const g0 = getPlaneBoxGeometry(MOCK_CANVAS, 'SAG', state0);

  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', g0.handles.rotate.x, g0.handles.rotate.y, state0), 'rotate');
  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', g0.handles.top.x, g0.handles.top.y, state0), 'top');
  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', g0.handles.bottom.x, g0.handles.bottom.y, state0), 'bottom');
  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', g0.handles.left.x, g0.handles.left.y, state0), 'left');
  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', g0.handles.right.x, g0.handles.right.y, state0), 'right');
  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', g0.cx, g0.cy, state0), 'move');
  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', 4, 4, state0), null);

  // Rotated box (CORONAL hippocampus case with sagAngleDeg = -28)
  const stateRot = {
    ...createInitialMRIPlanState(MRI_PLAN_CASES[1]),
    planeMode: 'CORONAL',
    sagAngleDeg: -28,
    centerY: 0.51,
    centerZ: 0.56,
  };
  const gRot = getPlaneBoxGeometry(MOCK_CANVAS, 'SAG', stateRot);

  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', gRot.handles.rotate.x, gRot.handles.rotate.y, stateRot), 'rotate');
  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', gRot.handles.top.x, gRot.handles.top.y, stateRot), 'top');
  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', gRot.handles.bottom.x, gRot.handles.bottom.y, stateRot), 'bottom');
  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', gRot.handles.left.x, gRot.handles.left.y, stateRot), 'left');
  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', gRot.handles.right.x, gRot.handles.right.y, stateRot), 'right');
  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', gRot.cx, gRot.cy, stateRot), 'move');
  assert.equal(hitTestMRIPlane(MOCK_CANVAS, 'SAG', 244, 244, stateRot), null);
});

// ---------------------------------------------------------------------------
// 3. applyMRIPlaneDrag (edge resize anchoring, clamping, move, rotate)
// ---------------------------------------------------------------------------

test('applyMRIPlaneDrag resizes fovXMm, fovYMm, and slicesCount with clamping and anchored opposite edge', () => {
  // AXIAL on AX with phaseAxis RL -> left/right adjusts fovYMm (RL), top/bottom adjusts fovXMm (AP)
  const axState = {
    ...createInitialMRIPlanState(MRI_PLAN_CASES[0]),
    planeMode: 'AXIAL',
    phaseAxis: 'RL',
    fovXMm: 200,
    fovYMm: 180,
    centerX: 0.5,
    centerY: 0.5,
  };
  const gAx = getPlaneBoxGeometry(MOCK_CANVAS, 'AX', axState);
  const origLeftX = gAx.handles.left.x;

  // Drag right edge outward by ~30 px (~31.45 mm) -> fovYMm should grow (multiple of 5) and left edge stay anchored
  const dragRight = buildDragSnapshot(MOCK_CANVAS, 'AX', axState, 'right', gAx.handles.right.x, gAx.handles.right.y);
  const patchRight = applyMRIPlaneDrag('AX', 'right', gAx.handles.right.x + 30, gAx.handles.right.y, dragRight, MOCK_CANVAS, axState);
  assert.ok(patchRight);
  assert.equal(patchRight.fovYMm % 5, 0);
  assert.ok(patchRight.fovYMm > axState.fovYMm && patchRight.fovYMm <= 260);
  assert.ok(patchRight.centerX > axState.centerX, 'center shifts right when right edge expands');
  const nextGeomRight = getPlaneBoxGeometry(MOCK_CANVAS, 'AX', { ...axState, ...patchRight });
  assert.ok(Math.abs(nextGeomRight.handles.left.x - origLeftX) < 1.0, 'opposite left edge stays anchored');

  // Extreme shrink clamp on fovYMm -> min 110
  const patchShrinkY = applyMRIPlaneDrag('AX', 'right', gAx.handles.left.x + 5, gAx.handles.right.y, dragRight, MOCK_CANVAS, axState);
  assert.equal(patchShrinkY.fovYMm, 110);

  // Extreme expand clamp on fovYMm -> max 260
  const patchExpandY = applyMRIPlaneDrag('AX', 'right', gAx.handles.right.x + 300, gAx.handles.right.y, dragRight, MOCK_CANVAS, axState);
  assert.equal(patchExpandY.fovYMm, 260);

  // Drag top edge on AX -> adjusts fovXMm (step 5, clamp 120..260), bottom edge anchored
  const origBottomY = gAx.handles.bottom.y;
  const dragTop = buildDragSnapshot(MOCK_CANVAS, 'AX', axState, 'top', gAx.handles.top.x, gAx.handles.top.y);
  const patchTop = applyMRIPlaneDrag('AX', 'top', gAx.handles.top.x, gAx.handles.top.y - 25, dragTop, MOCK_CANVAS, axState);
  assert.equal(patchTop.fovXMm % 5, 0);
  assert.ok(patchTop.fovXMm > axState.fovXMm);
  const nextGeomTop = getPlaneBoxGeometry(MOCK_CANVAS, 'AX', { ...axState, ...patchTop });
  assert.ok(Math.abs(nextGeomTop.handles.bottom.y - origBottomY) < 1.0, 'opposite bottom edge stays anchored');

  const patchShrinkX = applyMRIPlaneDrag('AX', 'top', gAx.handles.top.x, gAx.handles.bottom.y - 5, dragTop, MOCK_CANVAS, axState);
  assert.equal(patchShrinkX.fovXMm, 120);
  const patchExpandX = applyMRIPlaneDrag('AX', 'top', gAx.handles.top.x, gAx.handles.top.y - 300, dragTop, MOCK_CANVAS, axState);
  assert.equal(patchExpandX.fovXMm, 260);

  // CORONAL on SAG -> left/right edge adjusts slicesCount (8..40)
  const sagCorState = {
    ...createInitialMRIPlanState(MRI_PLAN_CASES[1]),
    planeMode: 'CORONAL',
    slicesCount: 20,
    sliceMm: 3.0,
    sliceGapMm: 0.3,
    sagAngleDeg: -20,
  };
  const gSag = getPlaneBoxGeometry(MOCK_CANVAS, 'SAG', sagCorState);
  const dragSlices = buildDragSnapshot(MOCK_CANVAS, 'SAG', sagCorState, 'right', gSag.handles.right.x, gSag.handles.right.y);
  const cos = Math.cos(gSag.angleRad);
  const sin = Math.sin(gSag.angleRad);
  const patchGrowSlices = applyMRIPlaneDrag(
    'SAG',
    'right',
    gSag.handles.right.x + 35 * cos,
    gSag.handles.right.y + 35 * sin,
    dragSlices,
    MOCK_CANVAS,
    sagCorState
  );
  assert.ok(patchGrowSlices.slicesCount > 20 && patchGrowSlices.slicesCount <= 40);

  const patchMinSlices = applyMRIPlaneDrag(
    'SAG',
    'right',
    gSag.handles.left.x + 2 * cos,
    gSag.handles.left.y + 2 * sin,
    dragSlices,
    MOCK_CANVAS,
    sagCorState
  );
  assert.equal(patchMinSlices.slicesCount, 8);

  const patchMaxSlices = applyMRIPlaneDrag(
    'SAG',
    'right',
    gSag.handles.right.x + 400 * cos,
    gSag.handles.right.y + 400 * sin,
    dragSlices,
    MOCK_CANVAS,
    sagCorState
  );
  assert.equal(patchMaxSlices.slicesCount, 40);

  // Move & Rotate clamping
  const dragMove = buildDragSnapshot(MOCK_CANVAS, 'SAG', sagCorState, 'move', gSag.cx, gSag.cy);
  const patchMove = applyMRIPlaneDrag('SAG', 'move', gSag.cx + 500, gSag.cy - 500, dragMove, MOCK_CANVAS, sagCorState);
  assert.equal(patchMove.centerY, 0.78);
  assert.equal(patchMove.centerZ, 0.22);

  const patchRotPos = applyMRIPlaneDrag('SAG', 'rotate', gSag.cx - 40, gSag.cy - 40, dragMove, MOCK_CANVAS, sagCorState);
  assert.equal(patchRotPos.sagAngleDeg, 45);
  const patchRotNeg = applyMRIPlaneDrag('SAG', 'rotate', gSag.cx + 40, gSag.cy + 40, dragMove, MOCK_CANVAS, sagCorState);
  assert.equal(patchRotNeg.sagAngleDeg, -45);
});

// ---------------------------------------------------------------------------
// 4. Localizer Slice Scroll & Window/Level Filter
// ---------------------------------------------------------------------------

test('computeLocalizerSlicePosMm and computeWindowLevelFilter compute expected physical offsets and W/L CSS filters', () => {
  const initState = createInitialMRIPlanState(MRI_PLAN_CASES[0]);
  assert.deepEqual(initState.localizerSlices, {
    SAG: LOCALIZER_SLICE_CENTER,
    COR: LOCALIZER_SLICE_CENTER,
    AX: LOCALIZER_SLICE_CENTER,
  });
  assert.equal(initState.windowWidth, DEFAULT_WINDOW_WIDTH);
  assert.equal(initState.windowLevel, DEFAULT_WINDOW_LEVEL);

  assert.equal(computeLocalizerSlicePosMm(11), 0);
  assert.equal(computeLocalizerSlicePosMm(1), -60);
  assert.equal(computeLocalizerSlicePosMm(21), 60);
  assert.equal(computeLocalizerSlicePosMm(-5), -60);
  assert.equal(computeLocalizerSlicePosMm(999), 60);
  assert.equal(LOCALIZER_SLICE_COUNT, 21);

  const defWL = computeWindowLevelFilter(80, 50);
  assert.equal(defWL.brightness, 1);
  assert.equal(defWL.contrast, 1);
  assert.equal(defWL.cssFilter, 'brightness(1) contrast(1)');

  const narrowLowWL = computeWindowLevelFilter(40, 25);
  assert.ok(narrowLowWL.contrast > 1, 'narrower window increases contrast');
  assert.ok(narrowLowWL.brightness > 1, 'lower level increases brightness');

  const clampedWL = computeWindowLevelFilter(5, 200);
  assert.equal(clampedWL.windowWidth, 20);
  assert.equal(clampedWL.windowLevel, 85);
});

// ---------------------------------------------------------------------------
// 5. Per-plane Custom Localizer Image Management
// ---------------------------------------------------------------------------

test('custom MRI localizer image helpers isolate SAG, COR, and AX cleanly', () => {
  clearAllCustomMRIPlaneImages();
  assert.equal(hasCustomMRIPlaneImage('SAG'), false);
  assert.equal(hasCustomMRIPlaneImage('COR'), false);
  assert.equal(hasCustomMRIPlaneImage('AX'), false);

  const sagMock = { width: 512, height: 512, id: 'sag-img' };
  const corMock = { width: 320, height: 240, id: 'cor-img' };

  setCustomMRIPlaneImage('sag', sagMock);
  setCustomMRIPlaneImage('COR', corMock);

  assert.equal(hasCustomMRIPlaneImage('SAG'), true);
  assert.equal(hasCustomMRIPlaneImage('COR'), true);
  assert.equal(hasCustomMRIPlaneImage('AX'), false);
  assert.equal(getCustomMRIPlaneImage('SAG'), sagMock);
  assert.equal(getCustomMRIPlaneImage('COR'), corMock);
  assert.equal(getCustomMRIPlaneImage('AX'), null);

  clearCustomMRIPlaneImage('SAG');
  assert.equal(hasCustomMRIPlaneImage('SAG'), false);
  assert.equal(hasCustomMRIPlaneImage('COR'), true);

  clearAllCustomMRIPlaneImages();
  assert.equal(hasCustomMRIPlaneImage('COR'), false);
});

// ---------------------------------------------------------------------------
// 6. Clinical Evaluation & Aliasing Risk
// ---------------------------------------------------------------------------

test('evaluateMRIPlanning awards 3 stars (>=850) for protocol-compliant plans and flags aliasing risk', () => {
  const planCase = MRI_PLAN_CASES[1]; // Epilepsia Coronal Hipocampos
  const perfectState = {
    ...createInitialMRIPlanState(planCase),
    planeMode: planCase.planeMode,
    sagAngleDeg: planCase.targetSagAngleDeg,
    corAngleDeg: planCase.targetCorAngleDeg,
    axAngleDeg: planCase.targetAxAngleDeg,
    centerX: planCase.targetCenter.x,
    centerY: planCase.targetCenter.y,
    centerZ: planCase.targetCenter.z,
    fovXMm: planCase.fovXMm,
    fovYMm: planCase.fovYMm,
    slicesCount: planCase.slicesCount,
    sliceMm: planCase.sliceMm,
    sliceGapMm: planCase.sliceGapMm,
    phaseAxis: planCase.recommendedPhaseAxis,
  };

  const perfectRes = evaluateMRIPlanning(planCase, perfectState);
  assert.ok(perfectRes.score >= 850, `Expected >=850, got ${perfectRes.score}`);
  assert.equal(perfectRes.stars, 3);
  assert.equal(perfectRes.aliasingRisk, false);

  const aliasState = { ...perfectState, fovYMm: planCase.fovYMm - 40 };
  const aliasRes = evaluateMRIPlanning(planCase, aliasState);
  assert.equal(aliasRes.aliasingRisk, true);
  assert.ok(aliasRes.score < perfectRes.score);
});
