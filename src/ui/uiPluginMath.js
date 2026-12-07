// uiPluginMath.js — Funciones matemáticas y evaluadores puros para plugins UI (sin DOM ni Three.js)

export const HOSPITAL_BOUNDS = Object.freeze({
  minX: -8,
  maxX: 26.5,
  minZ: -7,
  maxZ: 9,
});

export const WORLD_BOUNDS = Object.freeze({
  tc: Object.freeze({
    minX: -8,
    maxX: 11.25,
    minZ: -7,
    maxZ: 9,
  }),
  rm: Object.freeze({
    minX: 11.25,
    maxX: 26.5,
    minZ: -7,
    maxZ: 9,
  }),
});

const CT_ACCESSORY_SHORT = Object.freeze({
  none: 'Ninguno',
  headrest: 'Cabezal',
  knee: 'Cojín rod.',
});

const MRI_COIL_SHORT = Object.freeze({
  head: 'Head/Neck 64',
  body: 'Body 18',
  spine: 'Spine 32',
  shoulder: 'Shoulder 16',
  wrist: 'Hand/Wrist 16',
  knee: 'Knee/Ankle 15',
  none: 'Sin antena',
});

const MRI_COIL_CFG_SHORT = Object.freeze({
  FIXED_CAGE: 'Jaula Fija',
  TRANSVERSAL: 'Transversal',
  LONGITUDINAL: 'Longitudinal',
  LUMBAR_SPINE: 'Lumbar (L1-S1)',
  THORACIC_SPINE: 'Dorsal (T1-T12)',
  LEFT_SHOULDER: 'Hombro Izq.',
  RIGHT_SHOULDER: 'Hombro Der.',
  SIDE_SUPINE: 'Lateral Cadera',
  SUPERMAN_PRONE: 'Superman Prono',
  RIGHT_KNEE: 'Rodilla Der.',
  LEFT_KNEE: 'Rodilla Izq.',
  RIGHT_ANKLE: 'Tobillo Der.',
});

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function toFinite(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function formatSignedDeg(deg) {
  const v = toFinite(deg, 0);
  return `${v > 0 ? `+${v}` : v}°`;
}

function formatMRIPosture(entry, posture, arms) {
  const e = String(entry || 'HF').toUpperCase() === 'FF' ? 'FF' : 'HF';
  const p = String(posture || 'SUPINE').toUpperCase() === 'PRONE' ? 'Prono' : 'Supino';
  const a = arms === 'up' ? 'Br.↑' : 'Br.↓';
  return `${e} ${p} · ${a}`;
}

/**
 * Proyecta coordenadas del mundo 3D (x, z) acotadas a HOSPITAL_BOUNDS
 * sobre coordenadas de píxeles del lienzo del minimapa.
 */
export function projectWorldToMinimap(x, z, width, height, padding = 10, bounds = HOSPITAL_BOUNDS) {
  const activeBounds = bounds && Number.isFinite(bounds.minX) && Number.isFinite(bounds.maxX)
    && Number.isFinite(bounds.minZ) && Number.isFinite(bounds.maxZ)
    ? bounds
    : HOSPITAL_BOUNDS;
  const wx = toFinite(x, 0);
  const wz = toFinite(z, 0);
  const clampedX = clamp(wx, activeBounds.minX, activeBounds.maxX);
  const clampedZ = clamp(wz, activeBounds.minZ, activeBounds.maxZ);

  const spanX = activeBounds.maxX - activeBounds.minX;
  const spanZ = activeBounds.maxZ - activeBounds.minZ;
  const normX = spanX > 0 ? (clampedX - activeBounds.minX) / spanX : 0;
  const normZ = spanZ > 0 ? (clampedZ - activeBounds.minZ) / spanZ : 0;

  const w = Math.max(0, toFinite(width, 0));
  const h = Math.max(0, toFinite(height, 0));
  const pad = Math.max(0, toFinite(padding, 10));
  const innerW = Math.max(0, w - pad * 2);
  const innerH = Math.max(0, h - pad * 2);

  return {
    px: pad + normX * innerW,
    py: pad + normZ * innerH,
    normX,
    normZ,
  };
}

/**
 * Calcula distancia euclidiana, rumbo absoluto desde Norte (-Z) y ángulo relativo
 * respecto al vector frontal del jugador (-sin yaw, -cos yaw).
 */
export function computeWaypointInfo(playerPos, playerYaw, station) {
  if (!playerPos || !station) {
    return {
      distanceM: 0,
      bearingRad: 0,
      relativeAngleRad: 0,
      stationId: station?.id ?? null,
      label: station?.label ?? '',
      wing: station?.wing ?? null,
    };
  }

  const px = toFinite(playerPos.x, 0);
  const pz = toFinite(playerPos.z, 0);
  const sx = Number.isFinite(Number(station.x))
    ? Number(station.x)
    : toFinite(station.pos?.x, px);
  const sz = Number.isFinite(Number(station.z))
    ? Number(station.z)
    : toFinite(station.pos?.z, pz);

  const dx = sx - px;
  const dz = sz - pz;
  const distanceM = Math.hypot(dx, dz);

  let bearingRad = 0;
  let relativeAngleRad = 0;

  if (distanceM > 1e-9) {
    // Convención brújula: 0 rad = Norte (-Z), +PI/2 = Este (+X), -PI/2 = Oeste (-X)
    bearingRad = Math.atan2(dx, -dz);

    // Convención PlayerController/CameraController:
    // forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw)
    const yaw = toFinite(playerYaw, 0);
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    const fwdComp = dx * fwdX + dz * fwdZ;
    const rightComp = dx * rightX + dz * rightZ;
    relativeAngleRad = Math.atan2(rightComp, fwdComp);
  }

  return {
    distanceM,
    bearingRad,
    relativeAngleRad,
    stationId: station.id ?? null,
    label: station.label ?? '',
    wing: station.wing ?? null,
  };
}

/**
 * Evalúa el checklist en vivo de posicionamiento en Gantry TC según dificultad.
 */
export function evaluateCTCoach(clinicalCase, simState, difficulty = 'free') {
  if (difficulty === 'urgencia') {
    return {
      visible: false,
      detailLevel: 'hidden',
      readyCount: 0,
      totalCount: 0,
      readyPct: 0,
      items: [],
    };
  }

  if (!clinicalCase || !clinicalCase.target) {
    return {
      visible: false,
      detailLevel: 'hidden',
      readyCount: 0,
      totalCount: 0,
      readyPct: 0,
      items: [],
    };
  }

  const tgt = clinicalCase.target;
  const tol = clinicalCase.tolerance || { yCm: 3, zCm: 5, tiltDeg: 3 };
  const s = simState || {};

  const tolY = Math.max(0, toFinite(tol.yCm, 3));
  const tolZ = Math.max(0, toFinite(tol.zCm, 5));
  const tolTilt = Math.max(0, toFinite(tol.tiltDeg, 3));

  const curY = toFinite(s.tableYCm, 0);
  const curZ = toFinite(s.tableZCm, 0);
  const curTilt = toFinite(s.tiltDeg, 0);
  const tgtY = toFinite(tgt.yCm, 0);
  const tgtZ = toFinite(tgt.zCm, 0);
  const tgtTilt = toFinite(tgt.tiltDeg, 0);

  const lasersOk = tgt.lasersRequired === false
    ? true
    : Boolean(s.lasersOn || s.zeroed);

  const items = [
    {
      id: 'orientation',
      label: 'Orientación',
      ok: s.orientation === tgt.orientation,
      valueText: s.orientation || '—',
      targetText: tgt.orientation || '—',
    },
    {
      id: 'arms',
      label: 'Brazos',
      ok: s.arms === tgt.arms,
      valueText: s.arms === 'up' ? 'Arriba' : 'Abajo',
      targetText: tgt.arms === 'up' ? 'Arriba' : 'Abajo',
    },
    {
      id: 'accessory',
      label: 'Accesorio',
      ok: s.accessory === tgt.accessory,
      valueText: CT_ACCESSORY_SHORT[s.accessory] || (s.accessory ?? '—'),
      targetText: CT_ACCESSORY_SHORT[tgt.accessory] || (tgt.accessory ?? '—'),
    },
    {
      id: 'tableYCm',
      label: 'Altura Y',
      ok: Math.abs(curY - tgtY) <= tolY,
      valueText: `${curY} cm`,
      targetText: `${tgtY} ±${tolY} cm`,
    },
    {
      id: 'tableZCm',
      label: 'Posición Z',
      ok: Math.abs(curZ - tgtZ) <= tolZ,
      valueText: `${curZ} cm`,
      targetText: `${tgtZ} ±${tolZ} cm`,
    },
    {
      id: 'tiltDeg',
      label: 'Tilt Gantry',
      ok: Math.abs(curTilt - tgtTilt) <= tolTilt,
      valueText: formatSignedDeg(curTilt),
      targetText: `${formatSignedDeg(tgtTilt)} (±${tolTilt}°)`,
    },
    {
      id: 'lasers',
      label: 'Láser / Cero',
      ok: lasersOk,
      valueText: s.zeroed ? 'Cero OK' : (s.lasersOn ? 'Láser ON' : 'Apagado'),
      targetText: 'Láser o Cero',
    },
  ];

  const totalCount = items.length;
  const readyCount = items.filter((item) => item.ok).length;
  const readyPct = totalCount > 0 ? Math.round((readyCount / totalCount) * 100) : 0;
  const detailLevel = difficulty === 'residente' ? 'summary' : 'full';

  return {
    visible: true,
    detailLevel,
    readyCount,
    totalCount,
    readyPct,
    items,
  };
}

/**
 * Evalúa los 6 criterios en vivo de PosiCoil RM 3.0T en concordancia con MRICases.js.
 */
export function evaluateMRICoach(mriCase, mriState) {
  if (!mriCase) {
    return {
      visible: false,
      detailLevel: 'hidden',
      readyCount: 0,
      totalCount: 0,
      readyPct: 0,
      items: [],
    };
  }

  const s = mriState || {};
  const coilOk = s.activeCoil === mriCase.reqCoil;
  const coilConfigOk = coilOk && (!mriCase.reqCoilConfig || s.coilConfig === mriCase.reqCoilConfig);
  const postureOk = s.entry === mriCase.reqEntry
    && s.posture === mriCase.reqPosture
    && s.arms === mriCase.reqArms;
  const bioOk = Boolean(s.rfPads) && Boolean(s.earProtection);

  const curZ = toFinite(s.tableZCm, 0);
  const tgtZ = toFinite(mriCase.targetZCm, 0);
  const laserZOk = Math.abs(curZ - tgtZ) <= 8;

  const curX = toFinite(s.tableXMm, 0);
  const tgtX = toFinite(mriCase.targetXMm, 0);
  const isoXOk = Math.abs(curX - tgtX) <= 8;

  let bioValue = 'Sin protección';
  if (bioOk) bioValue = 'Pads + Audit.';
  else if (s.rfPads) bioValue = 'Falta auditiva';
  else if (s.earProtection) bioValue = 'Falta pads RF';

  const items = [
    {
      id: 'coil',
      label: 'Bobina RF',
      ok: coilOk,
      valueText: MRI_COIL_SHORT[s.activeCoil] || (s.activeCoil || 'Sin antena'),
      targetText: MRI_COIL_SHORT[mriCase.reqCoil] || (mriCase.reqCoil || '—'),
    },
    {
      id: 'coilConfig',
      label: 'Configuración',
      ok: coilConfigOk,
      valueText: MRI_COIL_CFG_SHORT[s.coilConfig] || (s.coilConfig || 'Sin config'),
      targetText: MRI_COIL_CFG_SHORT[mriCase.reqCoilConfig] || (mriCase.reqCoilConfig || 'Estándar'),
    },
    {
      id: 'posture',
      label: 'Postura',
      ok: postureOk,
      valueText: formatMRIPosture(s.entry, s.posture, s.arms),
      targetText: formatMRIPosture(mriCase.reqEntry, mriCase.reqPosture, mriCase.reqArms),
    },
    {
      id: 'biosecurity',
      label: 'Bioseg. RF',
      ok: bioOk,
      valueText: bioValue,
      targetText: 'Pads + Audit.',
    },
    {
      id: 'laserZ',
      label: 'Láser Z',
      ok: laserZOk,
      valueText: `${curZ} cm`,
      targetText: `${tgtZ} ±8 cm`,
    },
    {
      id: 'isoX',
      label: 'Isocentro X',
      ok: isoXOk,
      valueText: `${curX} mm`,
      targetText: `${tgtX} ±8 mm`,
    },
  ];

  const totalCount = items.length;
  const readyCount = items.filter((item) => item.ok).length;
  const readyPct = totalCount > 0 ? Math.round((readyCount / totalCount) * 100) : 0;

  return {
    visible: true,
    detailLevel: 'full',
    readyCount,
    totalCount,
    readyPct,
    items,
  };
}

/**
 * Calcula el rango clínico actual, siguiente rango, XP restante y porcentaje de avance.
 */
export function computeRankProgress(xp, ranks) {
  const safeXp = Math.max(0, Math.floor(toFinite(xp, 0)));
  if (!Array.isArray(ranks) || ranks.length === 0) {
    return {
      currentRank: '',
      nextRank: null,
      currentMinXp: 0,
      nextMinXp: null,
      xpToNext: 0,
      progressPct: 100,
      isMaxRank: true,
    };
  }

  const sorted = [...ranks].sort((a, b) => toFinite(a?.minXp, 0) - toFinite(b?.minXp, 0));
  let idx = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    if (safeXp >= toFinite(sorted[i]?.minXp, 0)) {
      idx = i;
    }
  }

  const cur = sorted[idx];
  const next = idx + 1 < sorted.length ? sorted[idx + 1] : null;
  const currentMinXp = toFinite(cur?.minXp, 0);

  if (!next) {
    return {
      currentRank: cur?.title ?? '',
      nextRank: null,
      currentMinXp,
      nextMinXp: null,
      xpToNext: 0,
      progressPct: 100,
      isMaxRank: true,
    };
  }

  const nextMinXp = toFinite(next?.minXp, currentMinXp);
  const span = Math.max(1, nextMinXp - currentMinXp);
  const progressPct = clamp(Math.round(((safeXp - currentMinXp) / span) * 100), 0, 100);
  const xpToNext = Math.max(0, nextMinXp - safeXp);

  return {
    currentRank: cur?.title ?? '',
    nextRank: next?.title ?? null,
    currentMinXp,
    nextMinXp,
    xpToNext,
    progressPct,
    isMaxRank: false,
  };
}
