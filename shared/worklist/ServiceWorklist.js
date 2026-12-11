// ServiceWorklist.js — Lista de trabajo clínica del Servicio de Imagenología (RIS) sin DOM ni Three.js

export const LINKED_MRI_PLAN_FOR_POSICOIL = Object.freeze({
  mri_01: 'plan_06', // Encéfalo Código ACV -> Código ACV Hiperagudo
  mri_02: 'plan_08', // Rodilla Derecha -> Sagital Oblicuo LCA y Meniscos
  mri_03: 'plan_12', // Tórax / Cardíaca -> Cardio-RM Eje Largo 4 Cámaras
  mri_04: 'plan_10', // Hombro Izquierdo -> Coronal Oblicuo Supraespinoso
  mri_05: 'plan_13', // Muñeca Derecha -> Coronal Estricto de Carpo y Escafoides
  mri_06: 'plan_11', // Abdomen / Pelvis -> Abdomen / Pelvis Coronal Entero-RM
  mri_07: 'plan_09', // Columna Cervical 3.0T -> Sagital Cervical C1-T1 y Médula
  mri_08: 'plan_13', // Artro-RM Muñeca (Superman) -> Coronal Carpo y Fibrocartílago
  mri_09: 'plan_14', // Columna Lumbar -> Sagital Lumbar L1-S1 y Discos
  mri_10: 'plan_15', // Cadera Bilateral -> Coronal Caderas STIR (NAVO)
  mri_11: 'plan_16', // Abdomen Superior / Hígado -> Axial Abdomen Superior & MRCP
  mri_12: 'plan_17', // Tobillo y Pie Derecho -> Sagital Tobillo y Retropié
  mri_13: 'plan_18', // Próstata Multiparamétrica -> Axial Oblicuo Próstata PI-RADS
  mri_14: 'plan_19', // Mama Bilateral 3.0T -> Axial Bilateral Mama IDEAL FS
});

export function getLinkedPlanCaseId(posicoilCaseId) {
  if (typeof posicoilCaseId === 'string' && LINKED_MRI_PLAN_FOR_POSICOIL[posicoilCaseId]) {
    return LINKED_MRI_PLAN_FOR_POSICOIL[posicoilCaseId];
  }
  return 'plan_01';
}

function mapCTItem(c, caseIndex) {
  return {
    uid: `tc:${c.id}`,
    world: 'tc',
    track: 'ct',
    caseId: c.id,
    caseIndex,
    mriStartStep: null,
    linkedPlanCaseId: null,
    modalityLabel: 'TC',
    subTypeLabel: 'Tomografía',
    title: c.title,
    patient: c.patient,
    urgency: c.urgency,
    region: c.regionLabel || c.region || 'Tomografía',
    summary: c.indication || '',
  };
}

function mapMRIPosItem(c, caseIndex) {
  return {
    uid: `mri_pos:${c.id}`,
    world: 'rm',
    track: 'posicoil',
    caseId: c.id,
    caseIndex,
    mriStartStep: 1,
    linkedPlanCaseId: getLinkedPlanCaseId(c.id),
    modalityLabel: 'RM 3.0T',
    subTypeLabel: 'RM · PosiCoil 3D',
    title: c.title,
    patient: c.patient,
    urgency: c.urgency,
    region: c.region || 'Resonancia 3.0T',
    summary: c.indication || '',
  };
}

function mapMRIPlanItem(c, caseIndex) {
  return {
    uid: `mri_plan:${c.id}`,
    world: 'rm',
    track: 'planificador',
    caseId: c.id,
    caseIndex,
    mriStartStep: 2,
    linkedPlanCaseId: null,
    modalityLabel: 'RM 3.0T',
    subTypeLabel: 'RM · Planificador',
    title: c.title,
    patient: c.patient,
    urgency: c.urgency,
    region: `${c.planeMode || 'AXIAL'} · ${c.sequenceType || 'FLAIR'}`,
    summary: c.note || '',
  };
}

function mapRXItem(c, caseIndex) {
  return {
    uid: `rx:${c.id}`,
    world: 'rx',
    track: 'rx',
    caseId: c.id,
    caseIndex,
    mriStartStep: null,
    linkedPlanCaseId: null,
    modalityLabel: 'Rayos X',
    subTypeLabel: 'Rx · Posicionamiento 3D',
    title: c.title,
    patient: c.patient,
    urgency: c.urgency,
    region: c.region || 'Rayos X',
    summary: c.indication || c.summary || '',
  };
}

/**
 * Construye la cola mixta determinística del Servicio de Imagenología alternando TC, RM 3.0T y Rayos X.
 * Si rxCases está vacío (llamadas legacy de 3 argumentos), devuelve los 43 casos TC+RM en el mismo orden.
 */
export function buildServiceWorklist(ctCases = [], mriCases = [], mriPlanCases = [], rxCases = []) {
  const ctQueue = (Array.isArray(ctCases) ? ctCases : []).map((c, idx) => mapCTItem(c, idx));
  const posQueue = (Array.isArray(mriCases) ? mriCases : []).map((c, idx) => mapMRIPosItem(c, idx));
  const planQueue = (Array.isArray(mriPlanCases) ? mriPlanCases : []).map((c, idx) => mapMRIPlanItem(c, idx));
  const rxQueue = (Array.isArray(rxCases) ? rxCases : []).map((c, idx) => mapRXItem(c, idx));

  const worklist = [];
  let iCt = 0;
  let iPos = 0;
  let iPlan = 0;
  let iRx = 0;
  let preferPos = true;

  while (iCt < ctQueue.length || iPos < posQueue.length || iPlan < planQueue.length || iRx < rxQueue.length) {
    if (iCt < ctQueue.length) {
      worklist.push(ctQueue[iCt++]);
    }
    if (preferPos) {
      if (iPos < posQueue.length) worklist.push(posQueue[iPos++]);
      else if (iPlan < planQueue.length) worklist.push(planQueue[iPlan++]);
    } else {
      if (iPlan < planQueue.length) worklist.push(planQueue[iPlan++]);
      else if (iPos < posQueue.length) worklist.push(posQueue[iPos++]);
    }
    if (iRx < rxQueue.length) {
      worklist.push(rxQueue[iRx++]);
    }
    preferPos = !preferPos;
  }

  return worklist;
}

export function isWorklistItemCompleted(item, saveData) {
  if (!item || !saveData || typeof saveData !== 'object') return false;
  if (item.track === 'ct') {
    return (Array.isArray(saveData.completed) && saveData.completed.includes(item.caseId))
      || Boolean(saveData.bestScores?.[item.caseId]);
  }
  if (item.track === 'posicoil') {
    return (Array.isArray(saveData.mriPosCompleted) && saveData.mriPosCompleted.includes(item.caseId))
      || Boolean(saveData.mriPosScores?.[item.caseId]);
  }
  if (item.track === 'planificador') {
    return (Array.isArray(saveData.mriPlanCompleted) && saveData.mriPlanCompleted.includes(item.caseId))
      || Boolean(saveData.mriPlanScores?.[item.caseId]);
  }
  if (item.track === 'rx' || item.world === 'rx') {
    return (Array.isArray(saveData.rxCompleted) && saveData.rxCompleted.includes(item.caseId))
      || Boolean(saveData.rxScores?.[item.caseId]);
  }
  return false;
}

export function getWorklistItemBest(item, saveData) {
  if (!item || !saveData || typeof saveData !== 'object') return null;
  if (item.track === 'ct') return saveData.bestScores?.[item.caseId] || null;
  if (item.track === 'posicoil') return saveData.mriPosScores?.[item.caseId] || null;
  if (item.track === 'planificador') return saveData.mriPlanScores?.[item.caseId] || null;
  if (item.track === 'rx' || item.world === 'rx') return saveData.rxScores?.[item.caseId] || null;
  return null;
}

/**
 * Obtiene el siguiente examen pendiente en turno a partir de currentUid (con wrap-around).
 * Si todos los exámenes están completados, avanza al siguiente de la cola.
 */
export function getNextWorklistItem(worklist, saveData, currentUid = null) {
  if (!Array.isArray(worklist) || worklist.length === 0) return null;

  const curIdx = currentUid ? worklist.findIndex((it) => it.uid === currentUid) : -1;
  const startIdx = curIdx >= 0 ? (curIdx + 1) % worklist.length : 0;

  for (let offset = 0; offset < worklist.length; offset++) {
    const idx = (startIdx + offset) % worklist.length;
    if (!isWorklistItemCompleted(worklist[idx], saveData)) {
      return worklist[idx];
    }
  }

  return worklist[startIdx];
}

export function filterWorklist(worklist, filterKey = 'all', saveData = null) {
  if (!Array.isArray(worklist)) return [];
  const key = String(filterKey || 'all').toLowerCase();
  if (key === 'all') return worklist.slice();
  if (key === 'tc' || key === 'ct') return worklist.filter((it) => it.world === 'tc');
  if (key === 'rm' || key === 'mri') return worklist.filter((it) => it.world === 'rm');
  if (key === 'posicoil' || key === 'mri_pos') return worklist.filter((it) => it.track === 'posicoil');
  if (key === 'planificador' || key === 'mri_plan') return worklist.filter((it) => it.track === 'planificador');
  if (key === 'rx' || key === 'xray') return worklist.filter((it) => it.world === 'rx' || it.track === 'rx');
  if (key === 'pending') return worklist.filter((it) => !isWorklistItemCompleted(it, saveData));
  return worklist.slice();
}

export function getWorklistCounts(worklist, saveData) {
  const list = Array.isArray(worklist) ? worklist : [];
  let completed = 0;
  let tcTotal = 0;
  let tcDone = 0;
  let rmTotal = 0;
  let rmDone = 0;
  let posTotal = 0;
  let posDone = 0;
  let planTotal = 0;
  let planDone = 0;
  let rxTotal = 0;
  let rxDone = 0;

  for (const item of list) {
    const done = isWorklistItemCompleted(item, saveData);
    if (done) completed += 1;
    if (item.world === 'tc') {
      tcTotal += 1;
      if (done) tcDone += 1;
    } else if (item.world === 'rm') {
      rmTotal += 1;
      if (done) rmDone += 1;
      if (item.track === 'posicoil') {
        posTotal += 1;
        if (done) posDone += 1;
      } else if (item.track === 'planificador') {
        planTotal += 1;
        if (done) planDone += 1;
      }
    } else if (item.world === 'rx' || item.track === 'rx') {
      rxTotal += 1;
      if (done) rxDone += 1;
    }
  }

  return {
    total: list.length,
    completed,
    pending: Math.max(0, list.length - completed),
    tcTotal,
    tcDone,
    rmTotal,
    rmDone,
    posTotal,
    posDone,
    planTotal,
    planDone,
    rxTotal,
    rxDone,
  };
}

export function buildWorklistEntryUrl(item, { basePrefix = '.', difficulty = 'free', risShift = false } = {}) {
  const rawPrefix = String(basePrefix ?? '.').replace(/\/+$/, '');
  const prefix = rawPrefix ? `${rawPrefix}/` : '';
  if (!item) return `${prefix}index.html`;
  const shiftSuffix = risShift ? '&risShift=1' : '';
  const caseParam = encodeURIComponent(item.caseId);

  if (item.world === 'tc' || item.track === 'ct') {
    const mode = encodeURIComponent(difficulty || 'free');
    return `${prefix}tc/index.html?caso=${caseParam}&modo=${mode}&from=hospital${shiftSuffix}`;
  }
  if (item.track === 'posicoil') {
    return `${prefix}rm/index.html?step=1&caso=${caseParam}&from=hospital${shiftSuffix}`;
  }
  if (item.track === 'planificador') {
    return `${prefix}rm/index.html?step=2&caso=${caseParam}&from=hospital${shiftSuffix}`;
  }
  if (item.world === 'rx' || item.track === 'rx') {
    return `${prefix}rx/index.html?lang=es&proj=${caseParam}&from=hospital${shiftSuffix}`;
  }
  return `${prefix}index.html`;
}
