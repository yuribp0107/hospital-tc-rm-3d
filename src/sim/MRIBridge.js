// MRIBridge.js — Puente de estado y telemetría entre Hospital TC Bloques y simuladores RM 3.0T embebidos

export const MRI_SIM_URLS = {
  posicoil: 'mri/posicoil/index.html',
  planificador: 'mri/planificador/index.html',
};

export const MRI_COILS = [
  {
    id: 'head',
    label: 'Head/Neck 64 (Cráneo y Cuello)',
    shortLabel: 'Cráneo 64ch',
    channels: 64,
    region: 'Encéfalo / Columna Cervical',
  },
  {
    id: 'body',
    label: 'Body 18 Matrix (Tórax / Abdomen / Pelvis)',
    shortLabel: 'Cuerpo 18ch',
    channels: 18,
    region: 'Tórax / Abdomen / Pelvis',
  },
  {
    id: 'knee',
    label: 'Tx/Rx Knee 15 (Rodilla)',
    shortLabel: 'Rodilla 15ch',
    channels: 15,
    region: 'Rodilla / Extremidad Inferior',
  },
  {
    id: 'spine',
    label: 'Spine Matrix (Columna)',
    shortLabel: 'Columna',
    channels: 24,
    region: 'Columna Dorsal / Lumbar',
  },
  {
    id: 'shoulder',
    label: 'Shoulder 16 (Hombro / Extremidad Sup.)',
    shortLabel: 'Hombro 16ch',
    channels: 16,
    region: 'Hombro / Muñeca',
  },
  {
    id: 'none',
    label: 'Sin bobina RF',
    shortLabel: 'Sin bobina',
    channels: 0,
    region: 'Ninguna',
  },
];

const COIL_ALIAS_MAP = {
  head: 'head',
  head_neck_64: 'head',
  headneck: 'head',
  craneo: 'head',
  cerebro: 'head',
  body: 'body',
  body_18: 'body',
  torso: 'body',
  abdomen: 'body',
  torax: 'body',
  knee: 'knee',
  knee_15: 'knee',
  rodilla: 'knee',
  spine: 'spine',
  spine_matrix: 'spine',
  columna: 'spine',
  shoulder: 'shoulder',
  shoulder_16: 'shoulder',
  hand_wrist_16: 'shoulder',
  wrist: 'shoulder',
  hombro: 'shoulder',
  none: 'none',
};

const VALID_SOURCES = new Set(['mri-posicoil', 'mri-planificador']);
const VALID_TYPES = new Set(['ready', 'state', 'complete']);

export function normalizeMRICoilId(rawCoil) {
  if (typeof rawCoil !== 'string' || !rawCoil.trim()) return 'none';
  const key = rawCoil.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return COIL_ALIAS_MAP[key] || 'none';
}

export function getMRICoilLabel(coilId) {
  const norm = normalizeMRICoilId(coilId);
  const found = MRI_COILS.find((c) => c.id === norm);
  return found ? found.label : 'Sin bobina RF';
}

export function createInitialMRIState() {
  return {
    activeCoil: 'head',
    region: 'Cerebro',
    sequence: 'T2 TSE / FLAIR',
    tablePosZ: 0,
    scanning: false,
    safetyCleared: false,
    posicoilReady: false,
    planificadorReady: false,
    lastScore: null,
    completedCount: 0,
    statusText: 'Imán 3.0T en espera',
  };
}

/**
 * Procesa mensajes postMessage emitidos por los iframes de RM (mri-posicoil / mri-planificador),
 * actualiza mriState de forma segura y retorna { changed, patch, awardXp, toast }.
 */
export function applyMRIMessage(mriState, eventData) {
  if (!eventData || typeof eventData !== 'object') {
    return { changed: false, patch: null, awardXp: 0, toast: null };
  }

  const { source, type, payload } = eventData;
  if (!VALID_SOURCES.has(source) || !VALID_TYPES.has(type)) {
    return { changed: false, patch: null, awardXp: 0, toast: null };
  }

  const base = mriState && typeof mriState === 'object' ? mriState : createInitialMRIState();
  const data = payload && typeof payload === 'object' ? payload : {};
  const patch = {};

  if (source === 'mri-posicoil' && !base.posicoilReady) {
    patch.posicoilReady = true;
  } else if (source === 'mri-planificador' && !base.planificadorReady) {
    patch.planificadorReady = true;
  }

  if (typeof data.region === 'string' && data.region.trim()) {
    patch.region = data.region.trim().slice(0, 72);
  }
  if (typeof data.coil === 'string' && data.coil.trim()) {
    patch.activeCoil = normalizeMRICoilId(data.coil);
  } else if (source === 'mri-planificador' && type === 'ready') {
    patch.activeCoil = 'head';
  }
  if (typeof data.sequence === 'string' && data.sequence.trim()) {
    patch.sequence = data.sequence.trim().slice(0, 48);
  }
  if (typeof data.tableZ === 'number' && Number.isFinite(data.tableZ)) {
    patch.tablePosZ = Math.max(-1.0, Math.min(1.0, Number(data.tableZ.toFixed(3))));
  }
  if (typeof data.safetyCleared === 'boolean') {
    patch.safetyCleared = data.safetyCleared;
  }
  if (typeof data.scanning === 'boolean') {
    patch.scanning = data.scanning;
  }

  let awardXp = 0;
  let toast = null;

  const nextRegion = patch.region ?? base.region;
  const nextCoil = patch.activeCoil ?? base.activeCoil;
  const nextSeq = patch.sequence ?? base.sequence;

  if (type === 'ready') {
    patch.scanning = false;
    patch.statusText = source === 'mri-posicoil'
      ? `PosiCoil 3D listo · ${nextRegion}`
      : `Planificador RM 3.0T listo · ${nextRegion}`;
  } else if (type === 'state') {
    if (patch.scanning) {
      patch.statusText = `Adquiriendo ${nextSeq} (${nextRegion})...`;
    } else {
      const coilInfo = MRI_COILS.find((c) => c.id === nextCoil);
      const coilShort = coilInfo ? coilInfo.shortLabel : nextCoil;
      patch.statusText = `${nextRegion} · ${coilShort}`;
    }
  } else if (type === 'complete') {
    const scoreNum = Number.isFinite(Number(data.score)) ? Math.max(0, Math.round(Number(data.score))) : 0;
    patch.scanning = false;
    patch.lastScore = scoreNum;
    patch.completedCount = (Number(base.completedCount) || 0) + 1;
    const summaryText = typeof data.summary === 'string' && data.summary.trim()
      ? data.summary.trim().slice(0, 96)
      : `${nextRegion} (${scoreNum} pts)`;
    patch.statusText = `Completado · ${summaryText}`;
    awardXp = Math.max(25, Math.min(350, Math.round(scoreNum * 0.25)));
    const toolLabel = source === 'mri-posicoil' ? 'PosiCoil 3D' : 'Planificador RM 3.0T';
    toast = `🧲 ${toolLabel}: ${nextRegion} (${scoreNum} pts · +${awardXp} XP)`;
  }

  // Aplicar patch sobre el objeto recibido si fue provisto
  if (mriState && typeof mriState === 'object') {
    Object.assign(mriState, patch);
  }

  return {
    changed: Object.keys(patch).length > 0,
    patch,
    awardXp,
    toast,
  };
}
