// MRIGeometry.js — Pure 3D DICOM LPS geometry & double-oblique MRI prescription math

export const BASE_ORIENTATIONS = {
  TRA: {
    u: [1, 0, 0],   // Screen right = Left (+x)
    v: [0, -1, 0],  // Screen up = Anterior (-y)
    n: [0, 0, 1],   // Slice normal = Superior/Head (+z)
  },
  COR: {
    u: [1, 0, 0],   // Screen right = Left (+x)
    v: [0, 0, 1],   // Screen up = Superior/Head (+z)
    n: [0, 1, 0],   // Slice normal = Posterior (+y)
  },
  SAG: {
    u: [0, 1, 0],   // Screen right = Posterior (+y), screen left = Anterior (-y)
    v: [0, 0, 1],   // Screen up = Superior/Head (+z)
    n: [1, 0, 0],   // Slice normal = Left (+x)
  },
};

export const VALID_FOLDOVER = {
  TRA: ['RL', 'AP'],
  COR: ['RL', 'HF'],
  SAG: ['AP', 'HF'],
};

const AXIS_VECTORS = {
  RL: [1, 0, 0],
  AP: [0, 1, 0],
  HF: [0, 0, 1],
};

export function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale3(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function norm3(a) {
  return Math.hypot(a[0], a[1], a[2]);
}

export function normalize3(a) {
  const len = norm3(a);
  if (len < 1e-12) return [0, 0, 1];
  return [a[0] / len, a[1] / len, a[2] / len];
}

export function rotateVecRodrigues(v, axis, angleRad) {
  const k = normalize3(axis);
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const kCrossV = cross3(k, v);
  const kDotV = dot3(k, v);
  return [
    v[0] * c + kCrossV[0] * s + k[0] * kDotV * (1 - c),
    v[1] * c + kCrossV[1] * s + k[1] * kDotV * (1 - c),
    v[2] * c + kCrossV[2] * s + k[2] * kDotV * (1 - c),
  ];
}

// Gram-Schmidt preserving original handedness of (u, v, n)
export function orthonormalizeBasis(u, v, n) {
  const nn = normalize3(n);
  const nu = normalize3(sub3(u, scale3(nn, dot3(u, nn))));
  const vProj = add3(scale3(nn, dot3(v, nn)), scale3(nu, dot3(v, nu)));
  const nv = normalize3(sub3(v, vProj));
  return { u: nu, v: nv, n: nn };
}

export function normalizePlaneId(plane) {
  const p = String(plane || 'TRA').toUpperCase();
  if (p === 'AX' || p === 'AXIAL' || p === 'TRA') return 'TRA';
  if (p === 'COR' || p === 'CORONAL') return 'COR';
  if (p === 'SAG' || p === 'SAGITTAL') return 'SAG';
  return 'TRA';
}

export function snapFoldoverForPlane(plane, foldover) {
  const p = normalizePlaneId(plane);
  const valid = VALID_FOLDOVER[p];
  const f = String(foldover || '').toUpperCase();
  if (valid.includes(f)) return f;
  return valid[0];
}

export function snapFoldoverForBasis(u, v, currentFoldover) {
  const candidates = ['RL', 'AP', 'HF'];
  const fold = String(currentFoldover || '').toUpperCase();
  const inPlaneScore = (ax) => {
    const vec = AXIS_VECTORS[ax];
    return Math.hypot(dot3(u, vec), dot3(v, vec));
  };
  if (candidates.includes(fold) && inPlaneScore(fold) >= 0.55) {
    return fold;
  }
  let best = 'RL';
  let bestScore = -1;
  for (const c of candidates) {
    const sc = inPlaneScore(c);
    if (sc > bestScore) {
      bestScore = sc;
      best = c;
    }
  }
  return best;
}

export function createPrescription({
  plane = 'TRA',
  centerMm = [0, 0, 0],
  fovReadMm = 230,
  fovPhaseMm = 230,
  slices = 1,
  thicknessMm = 5,
  gapMm = 1,
  foldover,
} = {}) {
  const p = normalizePlaneId(plane);
  const base = BASE_ORIENTATIONS[p];
  const validFold = snapFoldoverForPlane(p, foldover);
  return {
    plane: p,
    u: [...base.u],
    v: [...base.v],
    n: [...base.n],
    centerMm: [
      Number(centerMm?.[0]) || 0,
      Number(centerMm?.[1]) || 0,
      Number(centerMm?.[2]) || 0,
    ],
    fovReadMm: Number(fovReadMm) || 230,
    fovPhaseMm: Number(fovPhaseMm) || 230,
    slices: Math.max(1, Math.round(Number(slices) || 1)),
    thicknessMm: Math.max(0.5, Number(thicknessMm) || 5),
    gapMm: Math.max(0, Number(gapMm ?? 1)),
    foldover: validFold,
  };
}

export function clonePrescription(presc) {
  return {
    ...presc,
    u: [...presc.u],
    v: [...presc.v],
    n: [...presc.n],
    centerMm: [...presc.centerMm],
  };
}

export function setPrescriptionPlane(presc, plane) {
  const p = normalizePlaneId(plane);
  const base = BASE_ORIENTATIONS[p];
  const next = clonePrescription(presc);
  next.plane = p;
  next.u = [...base.u];
  next.v = [...base.v];
  next.n = [...base.n];
  next.foldover = snapFoldoverForPlane(p, presc.foldover);
  return next;
}

export function rotatePrescriptionAbout(presc, axisLps, angleRad) {
  const ax = normalize3(axisLps);
  const rotU = rotateVecRodrigues(presc.u, ax, angleRad);
  const rotV = rotateVecRodrigues(presc.v, ax, angleRad);
  const rotN = rotateVecRodrigues(presc.n, ax, angleRad);
  const basis = orthonormalizeBasis(rotU, rotV, rotN);
  const next = clonePrescription(presc);
  next.u = basis.u;
  next.v = basis.v;
  next.n = basis.n;
  next.foldover = snapFoldoverForBasis(basis.u, basis.v, presc.foldover);
  next.plane = describeObliquity(next).primaryPlane;
  return next;
}

export function getValidFoldoverOptions(presc) {
  const p = describeObliquity(presc).primaryPlane;
  return VALID_FOLDOVER[p] || ['RL', 'AP'];
}

export function getReadPhaseAxes(presc) {
  const foldKey = String(presc?.foldover || 'RL').toUpperCase();
  const foldVec = AXIS_VECTORS[foldKey] || AXIS_VECTORS.RL;
  const du = Math.abs(dot3(presc.u, foldVec));
  const dv = Math.abs(dot3(presc.v, foldVec));
  const phaseIsU = du >= dv;
  const readAxis = phaseIsU ? presc.v : presc.u;
  const phaseAxis = phaseIsU ? presc.u : presc.v;
  const fovU = phaseIsU ? presc.fovPhaseMm : presc.fovReadMm;
  const fovV = phaseIsU ? presc.fovReadMm : presc.fovPhaseMm;
  return {
    readAxis,
    phaseAxis,
    phaseIsU,
    fovU,
    fovV,
  };
}

export function computeStackCoverageMm(presc) {
  const n = Math.max(1, Number(presc?.slices) || 1);
  const thick = Math.max(0.5, Number(presc?.thicknessMm) || 5);
  const gap = Math.max(0, Number(presc?.gapMm ?? 0));
  return n * thick + Math.max(0, n - 1) * gap;
}

export function getSlicePlanes(presc) {
  const count = Math.max(1, Math.round(Number(presc?.slices) || 1));
  const thick = Math.max(0.5, Number(presc?.thicknessMm) || 5);
  const gap = Math.max(0, Number(presc?.gapMm ?? 0));
  const step = thick + gap;
  const { phaseIsU, fovU, fovV } = getReadPhaseAxes(presc);
  const planes = [];
  for (let i = 0; i < count; i++) {
    const offsetMm = (i - (count - 1) * 0.5) * step;
    planes.push({
      index: i,
      offsetMm,
      origin: add3(presc.centerMm, scale3(presc.n, offsetMm)),
      u: [...presc.u],
      v: [...presc.v],
      n: [...presc.n],
      fovU,
      fovV,
      fovReadMm: presc.fovReadMm,
      fovPhaseMm: presc.fovPhaseMm,
      phaseIsU,
      thicknessMm: thick,
    });
  }
  return planes;
}

export function projectPointToView(viewPlane, pLps) {
  const d = sub3(pLps, viewPlane.origin);
  return {
    x: dot3(d, viewPlane.u),
    y: dot3(d, viewPlane.v),
    dist: dot3(d, viewPlane.n),
  };
}

export function intersectPlaneWithRect(viewPlane, rect3D) {
  if (!viewPlane || !rect3D) return null;
  const rectN = rect3D.n ? normalize3(rect3D.n) : normalize3(cross3(rect3D.u, rect3D.v));
  const viewN = normalize3(viewPlane.n);
  if (Math.abs(dot3(viewN, rectN)) > 0.999) {
    return null;
  }

  const hu = scale3(rect3D.u, rect3D.halfU);
  const hv = scale3(rect3D.v, rect3D.halfV);
  const c00 = sub3(sub3(rect3D.origin, hu), hv);
  const c10 = sub3(add3(rect3D.origin, hu), hv);
  const c11 = add3(add3(rect3D.origin, hu), hv);
  const c01 = add3(sub3(rect3D.origin, hu), hv);

  const edges = [
    [c00, c10],
    [c10, c11],
    [c11, c01],
    [c01, c00],
  ];

  const hits = [];
  const pushUnique = (pt) => {
    for (const h of hits) {
      if (norm3(sub3(pt, h)) < 1e-3) return;
    }
    hits.push(pt);
  };

  for (const [A, B] of edges) {
    const dA = dot3(sub3(A, viewPlane.origin), viewN);
    const dB = dot3(sub3(B, viewPlane.origin), viewN);
    if ((dA > 1e-6 && dB > 1e-6) || (dA < -1e-6 && dB < -1e-6)) continue;
    const denom = dA - dB;
    if (Math.abs(denom) < 1e-8) {
      if (Math.abs(dA) <= 1e-5) {
        pushUnique(A);
        pushUnique(B);
      }
      continue;
    }
    const t = dA / denom;
    if (t >= -1e-6 && t <= 1 + 1e-6) {
      const tc = Math.max(0, Math.min(1, t));
      pushUnique(add3(A, scale3(sub3(B, A), tc)));
    }
  }

  if (hits.length < 2) return null;

  // Pick farthest pair in case >2 corners touched
  let bestA = hits[0];
  let bestB = hits[1];
  let bestD = norm3(sub3(bestB, bestA));
  for (let i = 0; i < hits.length; i++) {
    for (let j = i + 1; j < hits.length; j++) {
      const d = norm3(sub3(hits[j], hits[i]));
      if (d > bestD) {
        bestD = d;
        bestA = hits[i];
        bestB = hits[j];
      }
    }
  }
  if (bestD < 1e-3) return null;

  const p1 = projectPointToView(viewPlane, bestA);
  const p2 = projectPointToView(viewPlane, bestB);
  return {
    p1: { x: p1.x, y: p1.y },
    p2: { x: p2.x, y: p2.y },
  };
}

export function intersectPlaneWithPlane(viewPlane, otherPlane, { clipToFov = false, halfSpanMm = 220 } = {}) {
  if (!viewPlane || !otherPlane) return null;
  const halfU = clipToFov && otherPlane.fovU ? otherPlane.fovU * 0.5 : halfSpanMm;
  const halfV = clipToFov && otherPlane.fovV ? otherPlane.fovV * 0.5 : halfSpanMm;
  return intersectPlaneWithRect(viewPlane, {
    origin: otherPlane.origin,
    u: otherPlane.u,
    v: otherPlane.v,
    n: otherPlane.n,
    halfU,
    halfV,
  });
}

function dominantAxisLabel(vec) {
  const ax = Math.abs(vec[0]);
  const ay = Math.abs(vec[1]);
  const az = Math.abs(vec[2]);
  if (ax >= ay && ax >= az) return vec[0] >= 0 ? 'L' : 'R';
  if (ay >= ax && ay >= az) return vec[1] >= 0 ? 'P' : 'A';
  return vec[2] >= 0 ? 'H' : 'F';
}

function oppositeAnatomicalLabel(lbl) {
  switch (lbl) {
    case 'L': return 'R';
    case 'R': return 'L';
    case 'P': return 'A';
    case 'A': return 'P';
    case 'H': return 'F';
    case 'F': return 'H';
    default: return '';
  }
}

export function getAnatomicalLabelsForPlane(plane) {
  const right = dominantAxisLabel(plane.u);
  const left = oppositeAnatomicalLabel(right);
  const top = dominantAxisLabel(plane.v);
  const bottom = oppositeAnatomicalLabel(top);
  return { left, right, top, bottom };
}

export function describeObliquity(presc) {
  const n = normalize3(presc.n);
  const entries = [
    ['TRA', Math.abs(dot3(n, BASE_ORIENTATIONS.TRA.n))],
    ['COR', Math.abs(dot3(n, BASE_ORIENTATIONS.COR.n))],
    ['SAG', Math.abs(dot3(n, BASE_ORIENTATIONS.SAG.n))],
  ];
  entries.sort((a, b) => b[1] - a[1]);

  const primaryPlane = entries[0][0];
  const secondaryPlane = entries[1][0];
  const primaryAlign = Math.min(1, Math.max(-1, entries[0][1]));
  const tiltDeg = (Math.acos(primaryAlign) * 180) / Math.PI;

  // Signed approximate tilt angles around cardinal LPS axes
  const sagDeg = Number(((Math.atan2(n[1], n[2]) * 180) / Math.PI).toFixed(1));
  const corDeg = Number(((Math.atan2(n[0], n[2]) * 180) / Math.PI).toFixed(1));
  const traDeg = Number(((Math.atan2(n[0], n[1]) * 180) / Math.PI).toFixed(1));

  let label = primaryPlane;
  if (tiltDeg >= 1.0) {
    const sign = dot3(n, BASE_ORIENTATIONS[primaryPlane].n) >= 0 ? 1 : -1;
    const secDot = dot3(n, BASE_ORIENTATIONS[secondaryPlane].n) * sign;
    const signedTilt = (secDot >= 0 ? 1 : -1) * tiltDeg;
    label = `${primaryPlane} > ${secondaryPlane} ${signedTilt >= 0 ? '+' : ''}${signedTilt.toFixed(1)}°`;
  }

  return {
    primaryPlane,
    secondaryPlane,
    tiltDeg: Number(tiltDeg.toFixed(1)),
    sagDeg,
    corDeg,
    traDeg,
    label,
  };
}
