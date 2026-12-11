// MRIPlannerRenderer.js — Planificador Triplanar RM 3.0T nativo, offline y sincronizado en 3D (inspirado en planificador-rm-v3)
import {
  MRI_LOCALIZER_META,
  MRI_RESULT_ATLAS_META,
  MRI_BODY_RESULT_ATLAS_META,
  MRI_BODY2_RESULT_ATLAS_META,
  MRI_ANATOMY_DATASETS,
  getMRIVolumeMeta,
  getMRILocalizerFrameRect,
  getMRIResultFrameRect,
  getMRIDatasetInfo,
  getPosiCoilReferenceInfo,
} from './MRIDatasets.js';
import {
  hasVolumeCatalogForAnatomy,
  preloadAnatomyVolumes,
  getLoadedAnatomyVolume,
  getLocalizerVolumeForAnatomy,
  getCachedAnatomyLocalizerCanvas,
  renderObliquePixels,
} from './MRIVolumeMPR.js';

export const LOCALIZER_SLICE_COUNT = 21;
export const LOCALIZER_SLICE_CENTER = 11;
export const LOCALIZER_SLICE_STEP_MM = 6;
export const DEFAULT_WINDOW_WIDTH = 80;
export const DEFAULT_WINDOW_LEVEL = 50;

const CUSTOM_PLANE_IMAGES = { SAG: null, COR: null, AX: null };
const BUILTIN_ANATOMY_SHEETS = {};
const BUILTIN_RESULT_ATLASES = { brain: null, body: null, body2: null };
const MRI_ATLAS_SOURCES = {
  brain: MRI_RESULT_ATLAS_META.src,
  body: MRI_BODY_RESULT_ATLAS_META.src,
  body2: MRI_BODY2_RESULT_ATLAS_META.src,
};
const _preloadedAnatomies = new Set();
const _preloadedAtlases = new Set();
const _onLoadListeners = new Set();
const _pendingImages = new Set();

function normalizePlaneKey(plane) {
  const key = String(plane || '').toUpperCase();
  if (key === 'SAG' || key === 'COR' || key === 'AX') return key;
  return null;
}

export function setCustomMRIPlaneImage(plane, img) {
  const key = normalizePlaneKey(plane);
  if (key) {
    CUSTOM_PLANE_IMAGES[key] = img || null;
  }
}

export function getCustomMRIPlaneImage(plane) {
  const key = normalizePlaneKey(plane);
  return key ? CUSTOM_PLANE_IMAGES[key] : null;
}

export function hasCustomMRIPlaneImage(plane) {
  return Boolean(getCustomMRIPlaneImage(plane));
}

export function hasBuiltinMRIPlaneDataset(plane, anatomy = 'brain') {
  const key = normalizePlaneKey(plane);
  const anatKey = MRI_ANATOMY_DATASETS[anatomy] ? anatomy : 'brain';
  return Boolean(key && BUILTIN_ANATOMY_SHEETS[anatKey]?.[key]);
}

export function hasBuiltinMRIResultAtlas(anatomy = 'brain') {
  const anatKey = MRI_ANATOMY_DATASETS[anatomy] ? anatomy : 'brain';
  const atlasKey = MRI_ANATOMY_DATASETS[anatKey]?.atlasKey || 'brain';
  return Boolean(BUILTIN_RESULT_ATLASES[atlasKey]);
}

export function offMRIDatasetLoad(fn) {
  if (typeof fn === 'function') {
    _onLoadListeners.delete(fn);
  }
}

function notifyMRIListeners(kind, detail, anatKey) {
  for (const fn of _onLoadListeners) {
    try {
      fn(kind, detail, anatKey);
    } catch (_) {
      // Ignore transient listener errors
    }
  }
}

function _onAnatomyVolumeLoaded(anatKey, volKey) {
  notifyMRIListeners('localizer', `${anatKey}_vol_${volKey}`, anatKey);
  notifyMRIListeners('atlas', `${anatKey}_vol_${volKey}`, anatKey);
}

export function preloadMRIDatasetForAnatomy(anatomy = 'brain', onLoad, { preloadVolume = true } = {}) {
  if (typeof Image === 'undefined') return;
  if (typeof onLoad === 'function') {
    _onLoadListeners.add(onLoad);
  }
  const anatKey = MRI_ANATOMY_DATASETS[anatomy] ? anatomy : 'brain';
  const anatMeta = MRI_ANATOMY_DATASETS[anatKey];

  if (!_preloadedAnatomies.has(anatKey)) {
    _preloadedAnatomies.add(anatKey);
    BUILTIN_ANATOMY_SHEETS[anatKey] = BUILTIN_ANATOMY_SHEETS[anatKey] || { SAG: null, COR: null, AX: null };
    for (const [plane, src] of Object.entries(anatMeta.sheets || {})) {
      if (BUILTIN_ANATOMY_SHEETS[anatKey][plane]) continue;
      const img = new Image();
      _pendingImages.add(img);
      img.onload = () => {
        _pendingImages.delete(img);
        BUILTIN_ANATOMY_SHEETS[anatKey][plane] = img;
        notifyMRIListeners('localizer', plane, anatKey);
      };
      img.onerror = () => {
        _pendingImages.delete(img);
        _preloadedAnatomies.delete(anatKey);
      };
      img.src = src;
    }
  }

  const atlasKey = anatMeta?.atlasKey || 'brain';
  const atlasSrc = MRI_ATLAS_SOURCES[atlasKey];
  if (atlasSrc && !_preloadedAtlases.has(atlasKey)) {
    _preloadedAtlases.add(atlasKey);
    const atlasImg = new Image();
    _pendingImages.add(atlasImg);
    atlasImg.onload = () => {
      _pendingImages.delete(atlasImg);
      BUILTIN_RESULT_ATLASES[atlasKey] = atlasImg;
      notifyMRIListeners('atlas', atlasKey, anatKey);
    };
    atlasImg.onerror = () => {
      _pendingImages.delete(atlasImg);
      _preloadedAtlases.delete(atlasKey);
    };
    atlasImg.src = atlasSrc;
  }

  if (preloadVolume && hasVolumeCatalogForAnatomy(anatKey)) {
    preloadAnatomyVolumes(anatKey, _onAnatomyVolumeLoaded);
  }
}

export function preloadDefaultMRIDatasets(onLoad) {
  if (typeof Image === 'undefined') return;
  if (typeof onLoad === 'function') {
    _onLoadListeners.add(onLoad);
  }
  for (const anatKey of Object.keys(MRI_ANATOMY_DATASETS)) {
    preloadMRIDatasetForAnatomy(anatKey, onLoad, { preloadVolume: false });
  }
}

export function clearCustomMRIPlaneImage(plane) {
  const key = normalizePlaneKey(plane);
  if (key) {
    CUSTOM_PLANE_IMAGES[key] = null;
  }
}

export function clearAllCustomMRIPlaneImages() {
  CUSTOM_PLANE_IMAGES.SAG = null;
  CUSTOM_PLANE_IMAGES.COR = null;
  CUSTOM_PLANE_IMAGES.AX = null;
}

export const MRI_PLAN_CASES = [
  {
    id: 'plan_01',
    index: 1,
    anatomy: 'brain',
    anatomyLabel: 'ENCÉFALO',
    title: 'Cerebro Axial Estándar (Línea AC-PC)',
    urgency: 'Control Ambulatorio',
    patient: 'Roberto Gómez, 64 años',
    note: 'Cefalea crónica y sospecha de microangiopatía. Alinear bloque axial paralelo a la línea bicomisural (AC-PC) cubriendo desde fosa posterior hasta vértice.',
    targetHint: 'Paralelo a línea AC-PC (+12° Sag), 0° Cor · Fase R↔L · 24 cortes de 5.0 mm (gap 1.0 mm)',
    planeMode: 'AXIAL',
    targetSagAngleDeg: 12,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 220,
    fovYMm: 195,
    slicesCount: 24,
    sliceMm: 5.0,
    sliceGapMm: 1.0,
    sequenceType: 'FLAIR',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'acpc',
  },
  {
    id: 'plan_02',
    index: 2,
    anatomy: 'brain',
    anatomyLabel: 'ENCÉFALO',
    title: 'Epilepsia: Coronal Oblicuo de Hipocampos',
    urgency: 'Estudio Especializado',
    patient: 'Camila Rojas, 24 años',
    note: 'Epilepsia focal refractaria; descartar esclerosis mesial temporal. Planificar bloque coronal fino perpendicular al eje largo del hipocampo.',
    targetHint: 'Perpendicular a hipocampo (-28° Sag), 0° Ax · Fase R↔L · 24 cortes de 3.0 mm (gap 0.3 mm)',
    planeMode: 'CORONAL',
    targetSagAngleDeg: -28,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.51, z: 0.58 },
    fovXMm: 190,
    fovYMm: 180,
    slicesCount: 24,
    sliceMm: 3.0,
    sliceGapMm: 0.3,
    sequenceType: 'STIR',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'hippocampus',
  },
  {
    id: 'plan_03',
    index: 3,
    anatomy: 'brain',
    anatomyLabel: 'ENCÉFALO',
    title: 'Sagital Estricto de Línea Media y Acueducto',
    urgency: 'Control Pediátrico',
    patient: 'Martín Soto, 9 años',
    note: 'Estudio de fosa posterior y cuerpo calloso. Alinear bloque sagital estrictamente paralelo a la hoz cerebral cubriendo ambos hemisferios.',
    targetHint: 'Paralelo a hoz cerebral (0° Cor y Ax) · Fase A↔P · 21 cortes de 4.0 mm (gap 0.5 mm)',
    planeMode: 'SAGITTAL',
    targetSagAngleDeg: 0,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 210,
    fovYMm: 200,
    slicesCount: 21,
    sliceMm: 4.0,
    sliceGapMm: 0.5,
    sequenceType: 'T1 SE',
    recommendedPhaseAxis: 'AP',
    landmarkType: 'midline',
  },
  {
    id: 'plan_04',
    index: 4,
    anatomy: 'brain',
    anatomyLabel: 'ENCÉFALO',
    title: 'Silla Turca e Hipófisis Alta Resolución',
    urgency: 'Endocrinología RM 3.0T',
    patient: 'Valentina Muñoz, 36 años',
    note: 'Sospecha de microadenoma hipofisario. Usar FOV reducido, cortes finos de 2.0 mm y angular paralelo al tallo hipofisario sobre silla turca.',
    targetHint: 'Paralelo a tallo hipofisario (-10° Sag) · Fase R↔L · 15 cortes de 2.0 mm (gap 0.2 mm)',
    planeMode: 'CORONAL',
    targetSagAngleDeg: -10,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.46, z: 0.62 },
    fovXMm: 160,
    fovYMm: 160,
    slicesCount: 15,
    sliceMm: 2.0,
    sliceGapMm: 0.2,
    sequenceType: 'T1 SE',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'sella',
  },
  {
    id: 'plan_05',
    index: 5,
    anatomy: 'brain',
    anatomyLabel: 'ENCÉFALO',
    title: 'Conductos Auditivos Internos (CAI)',
    urgency: 'Otorrinolaringología',
    patient: 'Héctor Valdés, 58 años',
    note: 'Hipoacusia neurosensorial asimétrica. Planificar cortes finos contiguos (1.0 mm, gap 0) centrados sobre ambos peñascos y conductos auditivos.',
    targetHint: 'Paralelo a CAI (-6° Sag), 0° Cor · Fase R↔L · 28 cortes de 1.0 mm (gap 0.0 mm)',
    planeMode: 'AXIAL',
    targetSagAngleDeg: -6,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.52, z: 0.66 },
    fovXMm: 180,
    fovYMm: 165,
    slicesCount: 28,
    sliceMm: 1.0,
    sliceGapMm: 0.0,
    sequenceType: 'T2 TSE',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'iac',
  },
  {
    id: 'plan_06',
    index: 6,
    anatomy: 'brain',
    anatomyLabel: 'ENCÉFALO',
    title: 'Código ACV Hiperagudo (Alta Velocidad)',
    urgency: 'Urgencia Neurológica',
    patient: 'Elena Contreras, 72 años',
    note: 'Déficit motor agudo con tiempo acotado de exploración. Cobertura cerebral completa sobre AC-PC (+12° Sag) con matriz óptima y sin aliasing.',
    targetHint: 'Axial AC-PC (+12° Sag), 0° Cor · Fase R↔L · 24 cortes de 5.0 mm (gap 1.0 mm)',
    planeMode: 'AXIAL',
    targetSagAngleDeg: 12,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 220,
    fovYMm: 200,
    slicesCount: 24,
    sliceMm: 5.0,
    sliceGapMm: 1.0,
    sequenceType: 'FLAIR',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'acpc',
  },
  {
    id: 'plan_07',
    index: 7,
    anatomy: 'brain',
    anatomyLabel: 'ENCÉFALO',
    title: 'Órbitas y Nervios Ópticos Focalizado',
    urgency: 'Neuro-Oftalmología',
    patient: 'Diego Paredes, 31 años',
    note: 'Sospecha de neuritis óptica. Centrar el bloque anteriormente sobre globos oculares y quiasma siguiendo la inclinación del nervio óptico (-8° Sag).',
    targetHint: 'Paralelo a nervio óptico (-8° Sag), 0° Cor · Fase R↔L · 18 cortes de 2.6 mm (gap 0.3 mm)',
    planeMode: 'AXIAL',
    targetSagAngleDeg: -8,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.38, z: 0.61 },
    fovXMm: 180,
    fovYMm: 175,
    slicesCount: 18,
    sliceMm: 2.6,
    sliceGapMm: 0.3,
    sequenceType: 'STIR',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'orbit',
  },
  {
    id: 'plan_08',
    index: 8,
    anatomy: 'knee',
    anatomyLabel: 'RODILLA',
    title: 'Rodilla Sagital Oblicuo (LCA y Meniscos)',
    urgency: 'Traumatología Deportiva',
    patient: 'Matías Rojas, 26 años',
    note: 'Trauma deportivo en valgo con inestabilidad anterior. Angular el bloque sagital paralelo al borde medial del cóndilo lateral (-12° Axial) cubriendo ambos meniscos.',
    targetHint: 'Sagital Oblicuo LCA (-12° Ax, 0° Cor) · Fase A↔P · 24 cortes de 3.0 mm (gap 0.3 mm)',
    planeMode: 'SAGITTAL',
    targetSagAngleDeg: 0,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: -12,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 160,
    fovYMm: 160,
    slicesCount: 24,
    sliceMm: 3.0,
    sliceGapMm: 0.3,
    sequenceType: 'STIR',
    recommendedPhaseAxis: 'AP',
    landmarkType: 'acl',
  },
  {
    id: 'plan_09',
    index: 9,
    anatomy: 'cervical',
    anatomyLabel: 'CERVICAL',
    title: 'Columna Cervical Sagital T2 (Médula C1–T1)',
    urgency: 'Neurocirugía Raquis',
    patient: 'Andrea Fuentes, 52 años',
    note: 'Cervicobraquialgia bilateral con sospecha de mielopatía espondilótica. Alinear cortes sagitales estrictos sobre el canal raquídeo de C1 a T1 sin rotación.',
    targetHint: 'Sagital estricto canal raquídeo (0° Cor/Ax) · Fase A↔P · 16 cortes de 3.0 mm (gap 0.5 mm)',
    planeMode: 'SAGITTAL',
    targetSagAngleDeg: 0,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 240,
    fovYMm: 220,
    slicesCount: 16,
    sliceMm: 3.0,
    sliceGapMm: 0.5,
    sequenceType: 'T2 TSE',
    recommendedPhaseAxis: 'AP',
    landmarkType: 'cspine',
  },
  {
    id: 'plan_10',
    index: 10,
    anatomy: 'shoulder',
    anatomyLabel: 'HOMBRO',
    title: 'Hombro Coronal Oblicuo (Tendón Supraespinoso)',
    urgency: 'Ortopedia Manguito Rotador',
    patient: 'Lucía Ramírez, 41 años',
    note: 'Síndrome de pinzamiento subacromial crónico. Angular plano coronal paralelo al eje del tendón supraespinoso (+25° Axial) desde subescapular hasta infraespinoso.',
    targetHint: 'Coronal Oblicuo Supraespinoso (+25° Ax) · Fase R↔L · 18 cortes de 3.0 mm (gap 0.5 mm)',
    planeMode: 'CORONAL',
    targetSagAngleDeg: 0,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 25,
    targetCenter: { x: 0.5, y: 0.48, z: 0.5 },
    fovXMm: 160,
    fovYMm: 160,
    slicesCount: 18,
    sliceMm: 3.0,
    sliceGapMm: 0.5,
    sequenceType: 'STIR',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'supraspinatus',
  },
  {
    id: 'plan_11',
    index: 11,
    anatomy: 'abdomen',
    anatomyLabel: 'ABDOMEN / PELVIS',
    title: 'Abdomen y Pelvis Coronal (Entero-RM)',
    urgency: 'Gastroenterología / Pelvis',
    patient: 'Patricia Salazar, 48 años',
    note: 'Estudio multiparamétrico abdomino-pélvico con FOV amplio. Cubrir completamente desde pared abdominal anterior hasta musculatura glútea evitando aliasing lateral.',
    targetHint: 'Coronal estricto abdomino-pélvico (0°) · Fase R↔L · 26 cortes de 5.0 mm (gap 1.0 mm)',
    planeMode: 'CORONAL',
    targetSagAngleDeg: 0,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 260,
    fovYMm: 240,
    slicesCount: 26,
    sliceMm: 5.0,
    sliceGapMm: 1.0,
    sequenceType: 'T2 TSE',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'abdomen',
  },
  {
    id: 'plan_12',
    index: 12,
    anatomy: 'cardiac',
    anatomyLabel: 'CARDIO-RM',
    title: 'Cardio-RM: Plano 4 Cámaras (Eje Largo)',
    urgency: 'Cardiología 3.0T',
    patient: 'Carlos Muñoz, 47 años',
    note: 'Miocardiopatía hipertrófica en estudio. Doble oblicuidad siguiendo el eje largo desde la válvula mitral hasta el ápex ventricular izquierdo (-15° Sag / +18° Cor).',
    targetHint: 'Doble oblicuo Ápex–Mitral (-15° Sag, +18° Cor) · Fase A↔P · 12 cortes de 6.0 mm',
    planeMode: 'AXIAL',
    targetSagAngleDeg: -15,
    targetCorAngleDeg: 18,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.52, y: 0.48, z: 0.5 },
    fovXMm: 240,
    fovYMm: 220,
    slicesCount: 12,
    sliceMm: 6.0,
    sliceGapMm: 1.5,
    sequenceType: 'T2 TSE',
    recommendedPhaseAxis: 'AP',
    landmarkType: 'cardiac',
  },
  {
    id: 'plan_13',
    index: 13,
    anatomy: 'wrist',
    anatomyLabel: 'MUÑECA / CARPO',
    title: 'Muñeca Coronal Fina (Escafoides y Carpo)',
    urgency: 'Cirugía de Mano',
    patient: 'Sofía Castro, 29 años',
    note: 'Dolor en tabaquera anatómica y sospecha de necrosis avascular del semilunar/escafoides. Cortes coronales finos de 2.0 mm con FOV pequeño centrado en el carpo.',
    targetHint: 'Coronal Carpo estricto (0°) · Fase R↔L · 16 cortes finos de 2.0 mm (gap 0.2 mm)',
    planeMode: 'CORONAL',
    targetSagAngleDeg: 0,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 120,
    fovYMm: 115,
    slicesCount: 16,
    sliceMm: 2.0,
    sliceGapMm: 0.2,
    sequenceType: 'T1 SE',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'carpus',
  },
  {
    id: 'plan_14',
    index: 14,
    anatomy: 'lumbar',
    anatomyLabel: 'COLUMNA LUMBAR',
    title: 'Columna Lumbar Sagital T2 (Discos L1–S1)',
    urgency: 'Neurocirugía Raquis',
    patient: 'Javier Paredes, 44 años',
    note: 'Ciatalgia izquierda por probable hernia discal L4–L5. Alinear bloque sagital estricto (0°) paralelo al canal raquídeo lumbar cubriendo agujeros de conjunción bilaterales.',
    targetHint: 'Sagital estricto L1–S1 (0° Cor/Ax) · Fase A↔P · 16 cortes de 4.0 mm (gap 0.4 mm)',
    planeMode: 'SAGITTAL',
    targetSagAngleDeg: 0,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 260,
    fovYMm: 240,
    slicesCount: 16,
    sliceMm: 4.0,
    sliceGapMm: 0.4,
    sequenceType: 'T2 TSE',
    recommendedPhaseAxis: 'AP',
    landmarkType: 'lspine',
  },
  {
    id: 'plan_15',
    index: 15,
    anatomy: 'hip',
    anatomyLabel: 'CADERA',
    title: 'Cadera Bilateral Coronal STIR (NAVO / Edema)',
    urgency: 'Ortopedia y Cadera',
    patient: 'Beatriz Salgado, 39 años',
    note: 'Coxalgia bilateral con sospecha de necrosis avascular precoz. Planificar coronal estricto bilateral cubriendo ambas cabezas femorales y acetábulos con FOV amplio.',
    targetHint: 'Coronal bilateral coxofemoral (0°) · Fase R↔L · 22 cortes de 4.0 mm (gap 0.8 mm)',
    planeMode: 'CORONAL',
    targetSagAngleDeg: 0,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 260,
    fovYMm: 240,
    slicesCount: 22,
    sliceMm: 4.0,
    sliceGapMm: 0.8,
    sequenceType: 'STIR',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'hip',
  },
  {
    id: 'plan_16',
    index: 16,
    anatomy: 'liver',
    anatomyLabel: 'ABDOMEN SUP. / HÍGADO',
    title: 'Abdomen Superior Axial T2 (Hígado y Colangio-RM)',
    urgency: 'Hepatología 3.0T',
    patient: 'Tomás Figueroa, 57 años',
    note: 'Sospecha de coledocolitiasis y lesión quística pancreática (IPMN). Alinear bloque axial estricto (0°) desde cúpula diafragmática hasta cabeza pancreática.',
    targetHint: 'Axial estricto Abdomen Sup. (0°) · Fase A↔P · 28 cortes de 5.0 mm (gap 1.0 mm)',
    planeMode: 'AXIAL',
    targetSagAngleDeg: 0,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 260,
    fovYMm: 220,
    slicesCount: 28,
    sliceMm: 5.0,
    sliceGapMm: 1.0,
    sequenceType: 'T2 TSE',
    recommendedPhaseAxis: 'AP',
    landmarkType: 'liver',
  },
  {
    id: 'plan_17',
    index: 17,
    anatomy: 'ankle',
    anatomyLabel: 'TOBILLO / PIE',
    title: 'Tobillo y Retropié Sagital T2 (Aquiles y Astrágalo)',
    urgency: 'Traumatología Pie y Tobillo',
    patient: 'Ignacio Vera, 33 años',
    note: 'Esguince recidivante y talalgia posterior. Alinear cortes sagitales de alta resolución (0°) paralelos al eje tibial-calcáneo cubriendo articulación subastragalina y tendón de Aquiles.',
    targetHint: 'Sagital estricto Retropié/Tobillo (0°) · Fase A↔P · 22 cortes de 3.0 mm (gap 0.3 mm)',
    planeMode: 'SAGITTAL',
    targetSagAngleDeg: 0,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 160,
    fovYMm: 160,
    slicesCount: 22,
    sliceMm: 3.0,
    sliceGapMm: 0.3,
    sequenceType: 'T2 TSE',
    recommendedPhaseAxis: 'AP',
    landmarkType: 'ankle',
  },
  {
    id: 'plan_18',
    index: 18,
    anatomy: 'prostate',
    anatomyLabel: 'PRÓSTATA / PELVIS',
    title: 'Próstata Axial Oblicuo T2 (PI-RADS v2.1)',
    urgency: 'Urología Oncológica',
    patient: 'Hernán Fuentes, 65 años',
    note: 'Estudio multiparamétrico PI-RADS v2.1 por PSA elevado. Angular plano axial perpendicular al eje glandular prostático (-10° Sag) con FOV focalizado y sin gap entre cortes.',
    targetHint: 'Axial Oblicuo perpendicular a uretra (-10° Sag) · Fase R↔L · 24 cortes de 3.0 mm (gap 0.0 mm)',
    planeMode: 'AXIAL',
    targetSagAngleDeg: -10,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.52 },
    fovXMm: 200,
    fovYMm: 180,
    slicesCount: 24,
    sliceMm: 3.0,
    sliceGapMm: 0.0,
    sequenceType: 'T2 TSE',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'prostate',
  },
  {
    id: 'plan_19',
    index: 19,
    anatomy: 'breast',
    anatomyLabel: 'MAMA 3.0T',
    title: 'Mama Bilateral Axial STIR (IDEAL Fat-Sat)',
    urgency: 'Imagenología Mamaria',
    patient: 'Marcela Araya, 46 años',
    note: 'Evaluación mamaria bilateral con supresión grasa uniforme. Centrar bloque axial estricto (0°) con fase R↔L para desplazar artefactos cardíacos y cubrir de clavícula a surco submamario.',
    targetHint: 'Axial bilateral estricto (0°) · Fase R↔L · 30 cortes de 3.0 mm (gap 0.5 mm)',
    planeMode: 'AXIAL',
    targetSagAngleDeg: 0,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.48, z: 0.5 },
    fovXMm: 260,
    fovYMm: 220,
    slicesCount: 30,
    sliceMm: 3.0,
    sliceGapMm: 0.5,
    sequenceType: 'STIR',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'breast',
  },
];

export function getCaseLocalizerMetrics(planCaseOrCaseId) {
  let anatKey = 'brain';
  if (planCaseOrCaseId && typeof planCaseOrCaseId === 'object') {
    anatKey = planCaseOrCaseId.anatomy || 'brain';
  } else if (typeof planCaseOrCaseId === 'string') {
    const found = MRI_PLAN_CASES.find((c) => c.id === planCaseOrCaseId);
    anatKey = found?.anatomy || 'brain';
  }
  const volMeta = getMRIVolumeMeta(anatKey);
  return {
    anatomy: anatKey,
    fovMm: Number(volMeta?.localizerFovMm) || 260,
    stepMm: Number(volMeta?.localizerStepMm) || LOCALIZER_SLICE_STEP_MM,
  };
}

export function createInitialMRIPlanState(planCase) {
  const c = planCase || MRI_PLAN_CASES[0];
  let fovXMm = 220;
  let fovYMm = 200;
  let slicesCount = 20;
  let sliceMm = 4.0;
  let sliceGapMm = 0.8;
  if (c.anatomy === 'wrist') {
    fovXMm = 135;
    fovYMm = 125;
    slicesCount = 20;
    sliceMm = 2.5;
    sliceGapMm = 0.5;
  } else if (c.anatomy === 'knee') {
    fovXMm = 185;
    fovYMm = 175;
    slicesCount = 20;
    sliceMm = 3.5;
    sliceGapMm = 0.5;
  }
  return {
    caseId: c.id,
    planeMode: c.planeMode || 'AXIAL',
    sagAngleDeg: 0,
    corAngleDeg: 0,
    axAngleDeg: 0,
    centerX: 0.5,
    centerY: 0.5,
    centerZ: 0.5,
    fovXMm,
    fovYMm,
    slicesCount,
    sliceMm,
    sliceGapMm,
    sequenceType: c.sequenceType || 'FLAIR',
    phaseAxis: c.recommendedPhaseAxis || 'RL',
    showLandmarks: false,
    localizerSlices: {
      SAG: LOCALIZER_SLICE_CENTER,
      COR: LOCALIZER_SLICE_CENTER,
      AX: LOCALIZER_SLICE_CENTER,
    },
    windowWidth: DEFAULT_WINDOW_WIDTH,
    windowLevel: DEFAULT_WINDOW_LEVEL,
  };
}

export function computeCoverageMm(state) {
  const n = Math.max(1, Number(state?.slicesCount) || 20);
  const thick = Math.max(0.5, Number(state?.sliceMm) || 4.0);
  const gap = Math.max(0, Number(state?.sliceGapMm) ?? 0.8);
  return Math.round(n * thick + Math.max(0, n - 1) * gap);
}

function clampVal(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function computeLocalizerSlicePosMm(sliceIdx, stepMm = LOCALIZER_SLICE_STEP_MM) {
  const n = Number(sliceIdx);
  const clamped = Number.isFinite(n)
    ? clampVal(Math.round(n), 1, LOCALIZER_SLICE_COUNT)
    : LOCALIZER_SLICE_CENTER;
  const step = Number.isFinite(Number(stepMm)) && Number(stepMm) > 0 ? Number(stepMm) : LOCALIZER_SLICE_STEP_MM;
  return Number(((clamped - LOCALIZER_SLICE_CENTER) * step).toFixed(2));
}

export function computeWindowLevelFilter(
  windowWidth = DEFAULT_WINDOW_WIDTH,
  windowLevel = DEFAULT_WINDOW_LEVEL
) {
  const rawW = Number(windowWidth);
  const rawL = Number(windowLevel);
  const ww = clampVal(Number.isFinite(rawW) ? Math.round(rawW) : DEFAULT_WINDOW_WIDTH, 20, 100);
  const wl = clampVal(Number.isFinite(rawL) ? Math.round(rawL) : DEFAULT_WINDOW_LEVEL, 15, 85);
  const contrast = Number(clampVal(80 / ww, 0.75, 2.4).toFixed(3));
  const brightness = Number(clampVal(1 + (50 - wl) / 55, 0.4, 1.75).toFixed(3));
  return {
    windowWidth: ww,
    windowLevel: wl,
    brightness,
    contrast,
    cssFilter: `brightness(${brightness}) contrast(${contrast})`,
  };
}

export function getMRIPlaneAxisMapping(plane, state = {}) {
  const planeKey = normalizePlaneKey(plane) || 'AX';
  const planeMode = state?.planeMode || 'AXIAL';
  const phaseAxis = state?.phaseAxis === 'AP' ? 'AP' : 'RL';

  let rlParam = 'fovYMm';
  let apParam = 'fovXMm';
  let siParam = 'slicesCount';

  if (planeMode === 'AXIAL') {
    rlParam = phaseAxis === 'RL' ? 'fovYMm' : 'fovXMm';
    apParam = phaseAxis === 'RL' ? 'fovXMm' : 'fovYMm';
    siParam = 'slicesCount';
  } else if (planeMode === 'CORONAL') {
    rlParam = phaseAxis === 'RL' ? 'fovYMm' : 'fovXMm';
    siParam = phaseAxis === 'RL' ? 'fovXMm' : 'fovYMm';
    apParam = 'slicesCount';
  } else {
    apParam = phaseAxis === 'AP' ? 'fovYMm' : 'fovXMm';
    siParam = phaseAxis === 'AP' ? 'fovXMm' : 'fovYMm';
    rlParam = 'slicesCount';
  }

  if (planeKey === 'SAG') {
    const isInPlane = planeMode === 'SAGITTAL';
    return {
      plane: 'SAG',
      hCenterKey: 'centerY',
      vCenterKey: 'centerZ',
      angleKey: 'sagAngleDeg',
      widthParam: apParam,
      heightParam: siParam,
      isInPlane,
      sliceDrawMode: isInPlane ? 'inplane' : (planeMode === 'CORONAL' ? 'slices_v' : 'slices_h'),
    };
  }

  if (planeKey === 'COR') {
    const isInPlane = planeMode === 'CORONAL';
    return {
      plane: 'COR',
      hCenterKey: 'centerX',
      vCenterKey: 'centerZ',
      angleKey: 'corAngleDeg',
      widthParam: rlParam,
      heightParam: siParam,
      isInPlane,
      sliceDrawMode: isInPlane ? 'inplane' : (planeMode === 'SAGITTAL' ? 'slices_v' : 'slices_h'),
    };
  }

  const isInPlane = planeMode === 'AXIAL';
  return {
    plane: 'AX',
    hCenterKey: 'centerX',
    vCenterKey: 'centerY',
    angleKey: 'axAngleDeg',
    widthParam: rlParam,
    heightParam: apParam,
    isInPlane,
    sliceDrawMode: isInPlane ? 'inplane' : (planeMode === 'SAGITTAL' ? 'slices_v' : 'slices_h'),
  };
}

function getParamSpanMm(paramName, state, covMm) {
  if (paramName === 'fovXMm') return Number(state?.fovXMm) || 220;
  if (paramName === 'fovYMm') return Number(state?.fovYMm) || 200;
  return covMm;
}

/**
 * Mapea los ejes 2D (cx, cy), dimensiones físicas y ángulos en cada vista localizadora:
 * - SAG (L->R normalizado): horiz = centerY (A..P), vert = centerZ (S..I), rot = sagAngleDeg
 * - COR (L->R normalizado): horiz = centerX (R..L), vert = centerZ (S..I), rot = corAngleDeg
 * - AX  (L->R normalizado): horiz = centerX (R..L), vert = centerY (A..P), rot = axAngleDeg
 */
export function getPlaneBoxGeometry(canvas, plane, state = {}) {
  const W = canvas?.width || 248;
  const H = canvas?.height || 248;
  const localizerFovMm = getCaseLocalizerMetrics(state?.caseId).fovMm;
  const mmPerPx = localizerFovMm / W;
  const pxPerMm = W / localizerFovMm;

  const mapping = getMRIPlaneAxisMapping(plane, state);
  const hNorm = Number.isFinite(Number(state?.[mapping.hCenterKey])) ? Number(state[mapping.hCenterKey]) : 0.5;
  const vNorm = Number.isFinite(Number(state?.[mapping.vCenterKey])) ? Number(state[mapping.vCenterKey]) : 0.5;
  const angleDeg = Number(state?.[mapping.angleKey]) || 0;

  const cx = hNorm * W;
  const cy = vNorm * H;
  const covMm = computeCoverageMm(state);

  const wMm = getParamSpanMm(mapping.widthParam, state, covMm);
  const hMm = getParamSpanMm(mapping.heightParam, state, covMm);
  const minW = mapping.widthParam === 'slicesCount' ? 20 : 52;
  const minH = mapping.heightParam === 'slicesCount' ? 20 : 52;
  const boxW = Math.max(minW, wMm * pxPerMm);
  const boxH = Math.max(minH, hMm * pxPerMm);
  const halfW = boxW * 0.5;
  const halfH = boxH * 0.5;

  const angleRad = (-angleDeg * Math.PI) / 180;
  const toWorld = (lx, ly) => {
    const c = Math.cos(angleRad);
    const s = Math.sin(angleRad);
    return { x: cx + lx * c - ly * s, y: cy + lx * s + ly * c };
  };

  const handles = {
    top: toWorld(0, -halfH),
    bottom: toWorld(0, halfH),
    left: toWorld(-halfW, 0),
    right: toWorld(halfW, 0),
    rotate: toWorld(0, -halfH - 16),
    center: { x: cx, y: cy },
  };

  return {
    W,
    H,
    mmPerPx,
    pxPerMm,
    cx,
    cy,
    w: boxW,
    h: boxH,
    halfW,
    halfH,
    angleRad,
    isInPlane: mapping.isInPlane,
    sliceDrawMode: mapping.sliceDrawMode,
    widthParam: mapping.widthParam,
    heightParam: mapping.heightParam,
    hCenterKey: mapping.hCenterKey,
    vCenterKey: mapping.vCenterKey,
    angleKey: mapping.angleKey,
    handles,
    rotateHandle: handles.rotate,
  };
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawProceduralBrain(ctx, W, H, plane, sliceIdx = LOCALIZER_SLICE_CENTER) {
  const cx = W * 0.5;
  const cy = H * 0.5;
  const clampedIdx = clampVal(Math.round(Number(sliceIdx) || LOCALIZER_SLICE_CENTER), 1, LOCALIZER_SLICE_COUNT);
  const u = (clampedIdx - LOCALIZER_SLICE_CENTER) / 10; // -1..+1
  const ellip = Math.sqrt(Math.max(0.24, 1 - u * u * 0.65));

  ctx.save();

  if (plane === 'SAG') {
    // Contorno craneal sagital (A = izquierda, P = derecha) escalado por lateralidad |u|
    const skullRx = W * 0.34 * (0.48 + 0.52 * ellip);
    const skullRy = H * 0.30 * (0.50 + 0.50 * ellip);
    const skullCy = cy - 10 - Math.abs(u) * 8;

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(cx + 6, skullCy, skullRx, skullRy, 0.06, 0, Math.PI * 2);
    ctx.fill();

    // Base cráneo / macizo facial / órbita (visible en cortes parasagitales 0.22 <= |u| <= 0.52)
    if (Math.abs(u) <= 0.62) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(cx - skullRx * 0.94, cy + H * 0.05, W * 0.20 * ellip, H * 0.22 * ellip);
    }
    if (Math.abs(u) >= 0.22 && Math.abs(u) <= 0.52) {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(cx - W * 0.20, cy + H * 0.10, W * 0.052, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(cx - W * 0.21, cy + H * 0.10, W * 0.030, 0, Math.PI * 2);
      ctx.fill();
    }

    // Parénquima cerebral + corteza
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = Math.max(3, 5 * ellip);
    ctx.beginPath();
    ctx.ellipse(cx + 8, skullCy, skullRx * 0.94, skullRy * 0.93, 0.06, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(cx + 8, skullCy, skullRx * 0.87, skullRy * 0.85, 0.06, 0, Math.PI * 2);
    ctx.fill();

    if (Math.abs(u) <= 0.28) {
      // Línea media: cuerpo calloso, tronco encefálico, silla turca y cerebelo medial
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 6 * (1 - Math.abs(u) * 1.4);
      ctx.beginPath();
      ctx.arc(cx + 4, cy + 4, W * 0.13, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      drawRoundedRectPath(ctx, cx - W * 0.02, cy + H * 0.06, W * 0.09, H * 0.28, 8);
      ctx.fill();

      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.ellipse(cx + W * 0.17, cy + H * 0.16, W * 0.11, H * 0.095, -0.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(cx - W * 0.05, cy + H * 0.10, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (Math.abs(u) <= 0.62) {
      // Parasagital: ventrículo lateral en C, lóbulo temporal / hipocampo y hemisferio cerebeloso
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(cx + 4, cy - 6, W * 0.12, H * 0.055, -0.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.ellipse(cx - 8, cy + H * 0.08, W * 0.11, H * 0.05, -0.25, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.ellipse(cx + W * 0.15, cy + H * 0.15, W * 0.09 * ellip, H * 0.075 * ellip, -0.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Lateral cortical: surcos hemisféricos sin tronco
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 2;
      for (let s = -2; s <= 2; s++) {
        ctx.beginPath();
        ctx.arc(cx + 8 + s * 10, skullCy - 6, skullRx * 0.48, 0.4, Math.PI - 0.4);
        ctx.stroke();
      }
    }
  } else if (plane === 'COR') {
    // Cráneo coronal (u < 0 anterior, u = 0 medio, u > 0 posterior)
    const rx = W * 0.31 * (0.55 + 0.45 * ellip);
    const ry = H * 0.34 * (0.56 + 0.44 * ellip);
    const cShiftY = u > 0.35 ? -10 : -6;

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(cx, cy + cShiftY, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = Math.max(3, 5 * ellip);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(cx, cy + cShiftY, rx * 0.92, ry * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hoz cerebral y fisura interhemisférica
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy + cShiftY - ry * 0.90);
    ctx.lineTo(cx, cy + cShiftY + ry * 0.15);
    ctx.stroke();

    if (u < -0.32) {
      // Corte coronal anterior: lóbulos frontales, órbitas y cavidad nasal
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(cx - rx * 0.36, cy + H * 0.14, W * 0.06, H * 0.055, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + rx * 0.36, cy + H * 0.14, W * 0.06, H * 0.055, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(cx - rx * 0.36, cy + H * 0.14, W * 0.032, 0, Math.PI * 2);
      ctx.arc(cx + rx * 0.36, cy + H * 0.14, W * 0.032, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - 5, cy + H * 0.15, 10, H * 0.14);
    } else if (u <= 0.35) {
      // Corte coronal medio: ventrículos en mariposa, hipocampos, silla turca y peñascos/CAI
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(cx - 12, cy - 8, 8, 15, -0.28, 0, Math.PI * 2);
      ctx.ellipse(cx + 12, cy - 8, 8, 15, 0.28, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.ellipse(cx - 28, cy + H * 0.10, 12, 8, 0.2, 0, Math.PI * 2);
      ctx.ellipse(cx + 28, cy + H * 0.10, 12, 8, -0.2, 0, Math.PI * 2);
      ctx.fill();

      if (u >= -0.25 && u <= 0.08) {
        // Silla turca / quiasma e hipófisis
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.ellipse(cx, cy + H * 0.12, 7, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (u >= 0.05) {
        // Peñascos y conductos auditivos internos
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(cx - rx * 0.65, cy + H * 0.18);
        ctx.lineTo(cx - 14, cy + H * 0.16);
        ctx.moveTo(cx + rx * 0.65, cy + H * 0.18);
        ctx.lineTo(cx + 14, cy + H * 0.16);
        ctx.stroke();
      }
    } else {
      // Corte coronal posterior: lóbulos occipitales, tentorio y cerebelo
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.ellipse(cx - 18, cy + H * 0.14, rx * 0.34, ry * 0.24, 0.1, 0, Math.PI * 2);
      ctx.ellipse(cx + 18, cy + H * 0.14, rx * 0.34, ry * 0.24, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.65, cy + H * 0.05);
      ctx.lineTo(cx, cy - H * 0.02);
      ctx.lineTo(cx + rx * 0.65, cy + H * 0.05);
      ctx.stroke();
    }
  } else {
    // Cráneo axial (A = arriba, P = abajo, R = izq, L = der; u < 0 inferior/base, u > 0 vértex)
    const rx = W * 0.30 * (0.58 + 0.42 * ellip);
    const ry = H * 0.36 * (0.58 + 0.42 * ellip);

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = Math.max(3, 5 * ellip);
    ctx.stroke();

    if (u < 0.12) {
      // Globos oculares anteriores en niveles inferiores/medios
      const eyeScale = u < -0.22 ? 1.05 : 0.85;
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(cx - rx * 0.34, cy - ry * 0.88, W * 0.04 * eyeScale, 0, Math.PI * 2);
      ctx.arc(cx + rx * 0.34, cy - ry * 0.88, W * 0.04 * eyeScale, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, rx * 0.90, ry * 0.91, 0, 0, Math.PI * 2);
    ctx.fill();

    // Línea media (hoz)
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry * 0.83);
    ctx.lineTo(cx, cy + ry * 0.88);
    ctx.stroke();

    if (u < -0.28) {
      // Base de cráneo / fosa posterior: puente, cerebelo y peñascos/CAI
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2, W * 0.08, H * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.ellipse(cx - 16, cy + H * 0.18, rx * 0.35, ry * 0.24, 0.2, 0, Math.PI * 2);
      ctx.ellipse(cx + 16, cy + H * 0.18, rx * 0.35, ry * 0.24, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.65, cy + 8);
      ctx.lineTo(cx - 12, cy + 2);
      ctx.moveTo(cx + rx * 0.65, cy + 8);
      ctx.lineTo(cx + 12, cy + 2);
      ctx.stroke();
    } else if (u <= 0.35) {
      // Nivel medio: ventrículos laterales en X
      const vScale = Math.max(0.55, 1 - Math.abs(u) * 0.8);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(cx - 10, cy - 10, 6 * vScale, 18 * vScale, 0.35, 0, Math.PI * 2);
      ctx.ellipse(cx + 10, cy - 10, 6 * vScale, 18 * vScale, -0.35, 0, Math.PI * 2);
      ctx.ellipse(cx - 10, cy + 18, 5 * vScale, 14 * vScale, -0.35, 0, Math.PI * 2);
      ctx.ellipse(cx + 10, cy + 18, 5 * vScale, 14 * vScale, 0.35, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Cortes altos (centro semioval / convexidad): parénquima sin ventrículos ni órbitas
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.lineWidth = 1.8;
      for (let k = -1; k <= 1; k += 2) {
        ctx.beginPath();
        ctx.ellipse(cx + k * rx * 0.34, cy, rx * 0.25, ry * 0.45, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}

function drawMRIAnatomicalGuides(ctx, W, H, plane, planCase) {
  if (!planCase) return;
  ctx.save();
  ctx.strokeStyle = '#22d3ee';
  ctx.fillStyle = '#22d3ee';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 3]);
  const lt = planCase?.landmarkType || 'acpc';
  const planeMode = planCase?.planeMode || 'AXIAL';
  const guideLabels = {
    hippocampus: 'Eje Hipocampo',
    sella: 'Silla Turca',
    orbit: 'Nervio Óptico',
    iac: 'Peñasco/CAI',
    midline: 'Centro Sagital',
    acpc: 'Línea AC-PC',
    acl: 'Lig. Cruzado Ant.',
    cspine: 'Canal Cervical C1-T1',
    supraspinatus: 'Tendón Supraespinoso',
    abdomen: 'Eje Abdomino-Pélvico',
    cardiac: 'Eje Largo Ápex-Mitral',
    carpus: 'Eje Carpo-Escafoides',
    lspine: 'Raquis Lumbar L1-S1',
    hip: 'Art. Coxofemorales',
    liver: 'Vía Biliar / Hígado',
    ankle: 'Art. Tibioastragalina',
    prostate: 'Glándula Prostática',
    breast: 'Parénquima Mamario',
  };

  if (plane === 'SAG') {
    const angRad = -((planCase?.targetSagAngleDeg || 0) * Math.PI) / 180;
    const gx = (planCase?.targetCenter?.y ?? 0.5) * W;
    const gy = (planCase?.targetCenter?.z ?? 0.5) * H;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(angRad);
    ctx.beginPath();
    if (planeMode === 'CORONAL') {
      // Cortes coronales apilados AP -> guía vertical rotada
      ctx.moveTo(0, -68);
      ctx.lineTo(0, 68);
    } else if (planeMode === 'AXIAL') {
      // Cortes axiales apilados SI -> guía horizontal rotada
      ctx.moveTo(-72, 0);
      ctx.lineTo(72, 0);
    } else {
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.restore();
    ctx.setLineDash([]);
    ctx.font = 'bold 9.5px monospace';
    const lbl = guideLabels[lt] || 'Línea AC-PC';
    ctx.fillText(lbl, Math.max(8, gx - 42), Math.max(28, gy - 12));
  } else if (plane === 'COR' || plane === 'AX') {
    const gx = (planCase?.targetCenter?.x ?? 0.5) * W;
    const gy = (plane === 'COR' ? (planCase?.targetCenter?.z ?? 0.5) : (planCase?.targetCenter?.y ?? 0.5)) * H;
    const axTarget = planCase?.targetAxAngleDeg || 0;
    const corTarget = planCase?.targetCorAngleDeg || 0;

    if (plane === 'AX' && axTarget !== 0) {
      const angRad = -(axTarget * Math.PI) / 180;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(angRad);
      ctx.beginPath();
      if (planeMode === 'SAGITTAL') {
        ctx.moveTo(0, -66);
        ctx.lineTo(0, 66);
      } else {
        ctx.moveTo(-66, 0);
        ctx.lineTo(66, 0);
      }
      ctx.stroke();
      ctx.restore();
      ctx.setLineDash([]);
      ctx.font = 'bold 9.5px monospace';
      const axLbl = lt === 'acl'
        ? `Eje LCA (${axTarget}°)`
        : lt === 'supraspinatus'
          ? `Supraesp. (+${axTarget}°)`
          : `${guideLabels[lt] || 'Eje Axial'} (${axTarget > 0 ? '+' : ''}${axTarget}°)`;
      ctx.fillText(axLbl, Math.max(8, gx - 44), Math.max(28, gy - 14));
      ctx.setLineDash([4, 3]);
    } else if (plane === 'COR' && corTarget !== 0) {
      const angRad = -(corTarget * Math.PI) / 180;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(angRad);
      ctx.beginPath();
      ctx.moveTo(-66, 0);
      ctx.lineTo(66, 0);
      ctx.stroke();
      ctx.restore();
    } else if (lt === 'midline' || lt === 'cspine' || lt === 'lspine' || lt === 'ankle' || planeMode === 'SAGITTAL') {
      ctx.beginPath();
      ctx.moveTo(gx, 26);
      ctx.lineTo(gx, H - 24);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(gx, gy, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

function drawMillimeterRuler(ctx, W, H, fovMm = 260) {
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
  ctx.lineWidth = 1;
  const span = Math.max(80, Number(fovMm) || 260);
  const maxTickMm = Math.max(20, Math.floor((span * 0.42) / 20) * 20);
  for (let mm = -maxTickMm; mm <= maxTickMm; mm += 20) {
    const posPx = ((mm + span * 0.5) / span) * W;
    const tick = mm % 60 === 0 ? 6 : 3;
    if (posPx > 20 && posPx < H - 20) {
      ctx.beginPath();
      ctx.moveTo(W - tick, posPx);
      ctx.lineTo(W, posPx);
      ctx.stroke();
    }
    if (posPx > 14 && posPx < W - 14) {
      ctx.beginPath();
      ctx.moveTo(posPx, H - 18 - tick);
      ctx.lineTo(posPx, H - 18);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function getHandleColorForParam(paramName) {
  if (paramName === 'fovXMm') return '#22d3ee';
  if (paramName === 'fovYMm') return '#f59e0b';
  return '#facc15';
}

export function renderTriplanarLocalizer(canvas, plane, planCase, state, opts = {}) {
  if (!canvas || !state) return;
  const planeKey = normalizePlaneKey(plane) || 'AX';
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const geom = getPlaneBoxGeometry(canvas, planeKey, state);
  const metrics = getCaseLocalizerMetrics(planCase || state?.caseId);
  const sliceIdx = clampVal(
    Math.round(Number(state.localizerSlices?.[planeKey] ?? LOCALIZER_SLICE_CENTER)),
    1,
    LOCALIZER_SLICE_COUNT
  );
  const posMm = computeLocalizerSlicePosMm(sliceIdx, metrics.stepMm);
  const wl = computeWindowLevelFilter(state.windowWidth, state.windowLevel);

  ctx.fillStyle = '#040812';
  ctx.fillRect(0, 0, W, H);

  // Grilla sutil tipo consola RM
  ctx.strokeStyle = 'rgba(129, 140, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 28) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y < H; y += 28) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }

  // Fondo anatómico o imagen personalizada/real con filtro Window/Level aplicado solo a la imagen
  ctx.save();
  if ('filter' in ctx) ctx.filter = wl.cssFilter;
  const custom = CUSTOM_PLANE_IMAGES[planeKey];
  const anatKey = planCase?.anatomy || metrics.anatomy || 'brain';
  const mprCanvas = hasVolumeCatalogForAnatomy(anatKey) && getLocalizerVolumeForAnatomy(anatKey)
    ? getCachedAnatomyLocalizerCanvas(anatKey, planeKey, sliceIdx, posMm, 220)
    : null;
  const builtinSheet = BUILTIN_ANATOMY_SHEETS[anatKey]?.[planeKey] || null;
  const builtinReady = Boolean(
    builtinSheet &&
    (builtinSheet.complete === undefined || builtinSheet.complete) &&
    (builtinSheet.naturalWidth === undefined || builtinSheet.naturalWidth > 0)
  );
  if (custom) {
    const padX = 10;
    const padTop = 19;
    const padBot = 19;
    const availW = Math.max(10, W - padX * 2);
    const availH = Math.max(10, H - padTop - padBot);
    const imgW = custom.naturalWidth || custom.width || availW;
    const imgH = custom.naturalHeight || custom.height || availH;
    const scale = Math.min(availW / Math.max(1, imgW), availH / Math.max(1, imgH));
    const dw = imgW * scale;
    const dh = imgH * scale;
    const dx = padX + (availW - dw) * 0.5;
    const dy = padTop + (availH - dh) * 0.5;
    ctx.globalAlpha = 0.94;
    ctx.drawImage(custom, dx, dy, dw, dh);
  } else if (mprCanvas) {
    ctx.globalAlpha = 0.98;
    ctx.drawImage(mprCanvas, 0, 0, W, H);
  } else if (builtinReady) {
    const padX = 10;
    const padTop = 19;
    const padBot = 19;
    const availW = Math.max(10, W - padX * 2);
    const availH = Math.max(10, H - padTop - padBot);
    const side = Math.min(availW, availH);
    const dx = padX + (availW - side) * 0.5;
    const dy = padTop + (availH - side) * 0.5;
    const rect = getMRILocalizerFrameRect(sliceIdx);
    ctx.globalAlpha = 0.96;
    ctx.drawImage(builtinSheet, rect.sx, rect.sy, rect.sw, rect.sh, dx, dy, side, side);
  } else if (anatKey === 'brain') {
    drawProceduralBrain(ctx, W, H, planeKey, sliceIdx);
  } else {
    ctx.fillStyle = '#0b1220';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(24, 34, W - 48, H - 68);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Cargando RM real...', W * 0.5, H * 0.5);
    ctx.textAlign = 'left';
  }
  ctx.restore();
  if ('filter' in ctx) ctx.filter = 'none';

  drawMillimeterRuler(ctx, W, H, metrics.fovMm);

  // Referencias anatómicas guía siempre visibles sobre fondo procedural o imagen cargada
  if (state.showLandmarks) {
    drawMRIAnatomicalGuides(ctx, W, H, planeKey, planCase);
  }

  // Etiquetas de orientación anatómica (A/P/S/I/R/L)
  ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
  ctx.font = 'bold 10px monospace';
  if (planeKey === 'SAG') {
    ctx.fillText('S', W * 0.5 - 3, 28);
    ctx.fillText('I', W * 0.5 - 2, H - 22);
    ctx.fillText('A', 8, H * 0.5);
    ctx.fillText('P', W - 16, H * 0.5);
  } else if (planeKey === 'COR') {
    ctx.fillText('S', W * 0.5 - 3, 28);
    ctx.fillText('I', W * 0.5 - 2, H - 22);
    ctx.fillText('R', 8, H * 0.5);
    ctx.fillText('L', W - 16, H * 0.5);
  } else {
    ctx.fillText('A', W * 0.5 - 3, 28);
    ctx.fillText('P', W * 0.5 - 3, H - 22);
    ctx.fillText('R', 8, H * 0.5);
    ctx.fillText('L', W - 16, H * 0.5);
  }

  // Bloque de cortes sincronizado en 3D
  ctx.save();
  ctx.translate(geom.cx, geom.cy);
  ctx.rotate(geom.angleRad);

  const rx = -geom.halfW;
  const ry = -geom.halfH;
  ctx.fillStyle = geom.isInPlane ? 'rgba(56, 189, 248, 0.10)' : 'rgba(250, 204, 21, 0.12)';
  ctx.fillRect(rx, ry, geom.w, geom.h);

  // Líneas de cortes individuales cuando se observa de canto
  if (geom.sliceDrawMode !== 'inplane') {
    const nSlices = Math.min(28, Math.max(4, Number(state.slicesCount) || 20));
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.44)';
    ctx.lineWidth = 0.9;
    const isVertStack = geom.sliceDrawMode === 'slices_v';
    for (let i = 0; i < nSlices; i++) {
      const f = nSlices === 1 ? 0.5 : i / (nSlices - 1);
      ctx.beginPath();
      if (isVertStack) {
        const lx = rx + f * geom.w;
        ctx.moveTo(lx, ry); ctx.lineTo(lx, ry + geom.h);
      } else {
        const ly = ry + f * geom.h;
        ctx.moveTo(rx, ly); ctx.lineTo(rx + geom.w, ly);
      }
      ctx.stroke();
    }
  } else {
    // Indicador de dirección de fase en el plano de adquisición
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    if ((state.phaseAxis === 'RL' && planeKey !== 'SAG') || (state.phaseAxis === 'AP' && planeKey === 'SAG')) {
      ctx.moveTo(-geom.halfW + 6, 0); ctx.lineTo(geom.halfW - 6, 0);
    } else {
      ctx.moveTo(0, -geom.halfH + 6); ctx.lineTo(0, geom.halfH - 6);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  ctx.strokeRect(rx, ry, geom.w, geom.h);

  // Manillas cuadradas de borde para FOV / Cobertura
  const activePart = opts?.activePart || null;
  const hoverPart = opts?.hoverPart || null;
  const wCol = getHandleColorForParam(geom.widthParam);
  const hCol = getHandleColorForParam(geom.heightParam);

  const drawEdgeHandle = (partName, hx, hy, color) => {
    const isHot = activePart === partName || hoverPart === partName;
    const sz = isHot ? 9.5 : 7.5;
    ctx.fillStyle = isHot ? '#ffffff' : color;
    ctx.fillRect(hx - sz * 0.5, hy - sz * 0.5, sz, sz);
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(hx - sz * 0.5, hy - sz * 0.5, sz, sz);
  };
  drawEdgeHandle('top', 0, ry, hCol);
  drawEdgeHandle('bottom', 0, -ry, hCol);
  drawEdgeHandle('left', rx, 0, wCol);
  drawEdgeHandle('right', -rx, 0, wCol);

  // Tallo + manilla de rotación superior
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, ry);
  ctx.lineTo(0, ry - 16);
  ctx.stroke();
  const rotHot = activePart === 'rotate' || hoverPart === 'rotate';
  ctx.fillStyle = rotHot ? '#ffffff' : '#facc15';
  ctx.beginPath();
  ctx.arc(0, ry - 16, rotHot ? 5.6 : 4.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#090d16';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Cruz central de arrastre
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-6, 0); ctx.lineTo(6, 0);
  ctx.moveTo(0, -6); ctx.lineTo(0, 6);
  ctx.stroke();
  ctx.restore();

  // Línea cruzada sincronizada cuando el usuario pasa el puntero por cualquier vista
  const sync = opts?.syncNorm;
  if (sync && Number.isFinite(sync.x) && Number.isFinite(sync.y) && Number.isFinite(sync.z)) {
    const sx = (planeKey === 'SAG' ? sync.y : sync.x) * W;
    const sy = (planeKey === 'AX' ? sync.y : sync.z) * H;
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, sy); ctx.lineTo(W, sy);
    ctx.moveTo(sx, 20); ctx.lineTo(sx, H - 18);
    ctx.stroke();
    ctx.restore();
  }

  // Header & Footer
  ctx.fillStyle = 'rgba(4, 7, 18, 0.86)';
  ctx.fillRect(0, 0, W, 19);
  ctx.fillStyle = geom.isInPlane ? '#f472b6' : '#38bdf8';
  ctx.font = 'bold 10px monospace';
  const planeLabel = planeKey === 'SAG' ? 'SAGITAL' : planeKey === 'COR' ? 'CORONAL' : 'AXIAL';
  ctx.fillText(geom.isInPlane ? `${planeLabel} (PLANO ACTIVO)` : planeLabel, 7, 13);

  const angVal = planeKey === 'SAG' ? (state.sagAngleDeg || 0) : planeKey === 'COR' ? (state.corAngleDeg || 0) : (state.axAngleDeg || 0);
  ctx.fillStyle = '#facc15';
  ctx.textAlign = 'right';
  ctx.fillText(`${angVal >= 0 ? '+' : ''}${Math.round(angVal)}°`, W - 7, 13);
  ctx.textAlign = 'left';

  // Sello PACS de corte actual IMA X/21 (±mm)
  const posLabel = Number.isInteger(posMm) ? posMm : Number(posMm.toFixed(1));
  const imaText = `IMA ${sliceIdx}/${LOCALIZER_SLICE_COUNT} (${posLabel >= 0 ? '+' : ''}${posLabel}mm)`;
  ctx.font = 'bold 9px monospace';
  const imaW = ctx.measureText(imaText).width + 8;
  ctx.fillStyle = 'rgba(4, 7, 18, 0.76)';
  ctx.fillRect(4, 21, imaW, 14);
  ctx.fillStyle = custom ? '#a78bfa' : (mprCanvas || builtinReady) ? '#67e8f9' : '#94a3b8';
  ctx.fillText(imaText, 8, 31);

  if (opts?.dragBadge) {
    const bText = String(opts.dragBadge);
    ctx.font = 'bold 9.5px monospace';
    const bw = ctx.measureText(bText).width + 10;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(W - bw - 5, 21, bw, 15);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(W - bw - 5, 21, bw, 15);
    ctx.fillStyle = '#67e8f9';
    ctx.fillText(bText, W - bw, 32);
  }

  ctx.fillStyle = 'rgba(4, 7, 18, 0.88)';
  ctx.fillRect(0, H - 18, W, 18);
  const aliasMin = (planCase?.fovYMm ?? 180) - 25;
  const aliasWarn = Number(state.fovYMm) < aliasMin;
  ctx.fillStyle = aliasWarn ? '#fbbf24' : '#cbd5e1';
  ctx.font = 'bold 9.5px monospace';
  ctx.fillText(
    aliasWarn
      ? `⚠️ FOV Fase ${state.fovYMm}mm (riesgo aliasing)`
      : `${state.sequenceType} · ${state.slicesCount}c · Cob ${computeCoverageMm(state)}mm`,
    7,
    H - 5
  );
}

export function hitTestMRIPlane(canvas, plane, px, py, state) {
  if (!canvas || !state) return null;
  const geom = getPlaneBoxGeometry(canvas, plane, state);
  const { handles } = geom;
  const dist = (a, b) => Math.hypot(px - a.x, py - a.y);

  if (dist(handles.rotate) <= 13) return 'rotate';
  if (dist(handles.top) <= 12) return 'top';
  if (dist(handles.bottom) <= 12) return 'bottom';
  if (dist(handles.left) <= 12) return 'left';
  if (dist(handles.right) <= 12) return 'right';

  const dx = px - geom.cx;
  const dy = py - geom.cy;
  const c = Math.cos(-geom.angleRad);
  const s = Math.sin(-geom.angleRad);
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;

  if (Math.abs(lx) <= geom.halfW + 6 && Math.abs(ly + geom.halfH) <= 7) return 'top';
  if (Math.abs(lx) <= geom.halfW + 6 && Math.abs(ly - geom.halfH) <= 7) return 'bottom';
  if (Math.abs(ly) <= geom.halfH + 6 && Math.abs(lx + geom.halfW) <= 7) return 'left';
  if (Math.abs(ly) <= geom.halfH + 6 && Math.abs(lx - geom.halfW) <= 7) return 'right';
  if (Math.abs(lx) <= geom.halfW && Math.abs(ly) <= geom.halfH) return 'move';
  return null;
}

export function getPlaneHoverNorm(canvas, plane, px, py, state) {
  if (!canvas || !state) return null;
  const h = Math.max(0.05, Math.min(0.95, px / canvas.width));
  const v = Math.max(0.08, Math.min(0.92, py / canvas.height));
  if (plane === 'SAG') return { x: state.centerX ?? 0.5, y: h, z: v };
  if (plane === 'COR') return { x: h, y: state.centerY ?? 0.5, z: v };
  return { x: h, y: v, z: state.centerZ ?? 0.5 };
}

export function applyMRIPlaneDrag(plane, part, px, py, dragStart, canvas, state) {
  const planeKey = normalizePlaneKey(plane) || 'AX';
  const geom = getPlaneBoxGeometry(canvas, planeKey, state);
  const W = canvas?.width || 248;
  const H = canvas?.height || 248;
  const clampN = (v) => Math.max(0.22, Math.min(0.78, Math.round(v * 1000) / 1000));

  if (part === 'rotate') {
    const refCx = Number.isFinite(dragStart?.cx) ? dragStart.cx : geom.cx;
    const refCy = Number.isFinite(dragStart?.cy) ? dragStart.cy : geom.cy;
    const ang = Math.atan2(py - refCy, px - refCx);
    const deg = Math.max(-45, Math.min(45, Math.round(-((ang + Math.PI / 2) * 180) / Math.PI)));
    if (planeKey === 'SAG') return { sagAngleDeg: deg };
    if (planeKey === 'COR') return { corAngleDeg: deg };
    return { axAngleDeg: deg };
  }

  if (part === 'left' || part === 'right' || part === 'top' || part === 'bottom') {
    const base = (dragStart && Number.isFinite(dragStart.cx) && dragStart.widthParam) ? dragStart : geom;
    const dx = px - base.cx;
    const dy = py - base.cy;
    const cosNeg = Math.cos(-base.angleRad);
    const sinNeg = Math.sin(-base.angleRad);
    const lx = dx * cosNeg - dy * sinNeg;
    const ly = dx * sinNeg + dy * cosNeg;

    const isHorizontal = part === 'left' || part === 'right';
    const param = isHorizontal ? base.widthParam : base.heightParam;
    const origHalf = isHorizontal ? base.halfW : base.halfH;
    const origSpanPx = isHorizontal ? base.w : base.h;
    const sign = (part === 'right' || part === 'bottom') ? 1 : -1;

    const rawSpanPx = isHorizontal
      ? Math.max(16, part === 'right' ? (lx + origHalf) : (origHalf - lx))
      : Math.max(16, part === 'bottom' ? (ly + origHalf) : (origHalf - ly));
    const rawSpanMm = rawSpanPx / base.pxPerMm;

    let nextVal = 0;
    let appliedMm = 0;
    if (param === 'fovXMm') {
      nextVal = clampVal(Math.round(rawSpanMm / 5) * 5, 120, 260);
      appliedMm = nextVal;
    } else if (param === 'fovYMm') {
      nextVal = clampVal(Math.round(rawSpanMm / 5) * 5, 110, 260);
      appliedMm = nextVal;
    } else {
      const thick = Math.max(0.5, Number(dragStart?.sliceMm ?? state?.sliceMm) || 4.0);
      const gap = Math.max(0, Number(dragStart?.sliceGapMm ?? state?.sliceGapMm) ?? 0.8);
      nextVal = clampVal(Math.round((rawSpanMm + gap) / (thick + gap)), 8, 40);
      appliedMm = nextVal * thick + Math.max(0, nextVal - 1) * gap;
    }

    const minPx = param === 'slicesCount' ? 20 : 52;
    const appliedPx = Math.max(minPx, appliedMm * base.pxPerMm);
    const dLocal = (appliedPx - origSpanPx) * 0.5 * sign;
    const dLocalX = isHorizontal ? dLocal : 0;
    const dLocalY = isHorizontal ? 0 : dLocal;

    const cosPos = Math.cos(base.angleRad);
    const sinPos = Math.sin(base.angleRad);
    const worldDx = dLocalX * cosPos - dLocalY * sinPos;
    const worldDy = dLocalX * sinPos + dLocalY * cosPos;

    const hKey = base.hCenterKey;
    const vKey = base.vCenterKey;
    const baseH = Number.isFinite(Number(dragStart?.[hKey])) ? Number(dragStart[hKey]) : (state?.[hKey] ?? 0.5);
    const baseV = Number.isFinite(Number(dragStart?.[vKey])) ? Number(dragStart[vKey]) : (state?.[vKey] ?? 0.5);

    return {
      [param]: nextVal,
      [hKey]: clampN(baseH + worldDx / W),
      [vKey]: clampN(baseV + worldDy / H),
    };
  }

  if (part === 'move' && dragStart) {
    const dh = (px - dragStart.px) / W;
    const dv = (py - dragStart.py) / H;
    if (planeKey === 'SAG') {
      return { centerY: clampN((dragStart.centerY ?? 0.5) + dh), centerZ: clampN((dragStart.centerZ ?? 0.5) + dv) };
    }
    if (planeKey === 'COR') {
      return { centerX: clampN((dragStart.centerX ?? 0.5) + dh), centerZ: clampN((dragStart.centerZ ?? 0.5) + dv) };
    }
    return { centerX: clampN((dragStart.centerX ?? 0.5) + dh), centerY: clampN((dragStart.centerY ?? 0.5) + dv) };
  }
  return null;
}

export function evaluateMRIPlanning(planCase, state) {
  const c = planCase || MRI_PLAN_CASES[0];
  const s = state || createInitialMRIPlanState(c);
  const items = [];
  let score = 0;

  // 1. Plano de adquisición (150 pts)
  const planeOk = s.planeMode === c.planeMode;
  score += planeOk ? 150 : 30;
  items.push({
    label: 'Plano Anatómico Principal',
    ok: planeOk,
    detail: planeOk
      ? `Plano correcto (${c.planeMode}).`
      : `Seleccionaste ${s.planeMode}; el protocolo clínico requiere plano ${c.planeMode}.`,
  });

  // 2. Angulación anatómica (300 pts)
  const dSag = Math.abs((s.sagAngleDeg || 0) - c.targetSagAngleDeg);
  const dCor = Math.abs((s.corAngleDeg || 0) - c.targetCorAngleDeg);
  const dAx = Math.abs((s.axAngleDeg || 0) - c.targetAxAngleDeg);
  const angErr = dSag + (dCor + dAx) * 0.7;
  const angOk = dSag <= 5 && dCor <= 5 && dAx <= 5;
  const angScore = angOk ? 300 : Math.max(40, Math.round(300 - angErr * 10));
  score += angScore;
  items.push({
    label: 'Angulación Anatómica Triplanar',
    ok: angOk,
    detail: angOk
      ? `Inclinación óptima (Sag ${s.sagAngleDeg}° / Cor ${s.corAngleDeg}° / Ax ${s.axAngleDeg}°).`
      : `Desviación angular (Sag ${s.sagAngleDeg}° vs ${c.targetSagAngleDeg}°, Cor ${s.corAngleDeg}° vs ${c.targetCorAngleDeg}°, Ax ${s.axAngleDeg}° vs ${c.targetAxAngleDeg}°).`,
  });

  // 3. Centrado 3D del bloque (200 pts)
  const dc = Math.hypot(
    (s.centerX - c.targetCenter.x) * 240,
    (s.centerY - c.targetCenter.y) * 240,
    (s.centerZ - c.targetCenter.z) * 240
  );
  const ctrOk = dc <= 16;
  const ctrScore = ctrOk ? 200 : Math.max(30, Math.round(200 - (dc - 16) * 4));
  score += ctrScore;
  items.push({
    label: 'Centrado Triplanar del Bloque',
    ok: ctrOk,
    detail: ctrOk
      ? `Bloque centrado sobre el órgano objetivo (Δ=${Math.round(dc)} mm).`
      : `Bloque desplazado ${Math.round(dc)} mm respecto a la estructura anatómica.`,
  });

  // 4. FOV Fase / Aliasing y Dirección de Fase (175 pts)
  const aliasingRisk = Number(s.fovYMm) < c.fovYMm - 25;
  const phaseOk = s.phaseAxis === c.recommendedPhaseAxis;
  const fovScore = (phaseOk ? 90 : 35) + (!aliasingRisk ? 85 : 20);
  score += fovScore;
  items.push({
    label: 'FOV y Dirección de Fase (Sin Aliasing)',
    ok: !aliasingRisk && phaseOk,
    detail: !aliasingRisk && phaseOk
      ? `Fase ${s.phaseAxis} y FOV ${s.fovXMm}×${s.fovYMm} mm sin solapamiento.`
      : `${aliasingRisk ? `FOV Fase (${s.fovYMm} mm) estrecho: riesgo de wrap-around. ` : ''}${!phaseOk ? `Conviene fase ${c.recommendedPhaseAxis}.` : ''}`,
  });

  // 5. Cobertura y resolución de cortes (175 pts)
  const cov = computeCoverageMm(s);
  const reqCov = computeCoverageMm(c);
  const dCov = Math.abs(cov - reqCov);
  const dThick = Math.abs((s.sliceMm || 4) - c.sliceMm);
  const covOk = dCov <= 25 && dThick <= 1.5;
  score += covOk ? 175 : Math.max(50, Math.round(175 - dCov * 1.4 - dThick * 15));
  items.push({
    label: 'Cobertura, Grosor y Gap de Cortes',
    ok: covOk,
    detail: covOk
      ? `Cobertura ${cov} mm (${s.slicesCount} × ${s.sliceMm.toFixed(1)} mm) adecuada.`
      : `Cobertura ${cov} mm / grosor ${s.sliceMm.toFixed(1)} mm (protocolo sugiere ~${reqCov} mm con ${c.sliceMm.toFixed(1)} mm).`,
  });

  score = Math.max(0, Math.min(1000, Math.round(score)));
  const stars = score >= 840 ? 3 : score >= 620 ? 2 : 1;
  const xpEarned = Math.round(50 + score * 0.15);
  const coinsEarned = Math.round(18 + stars * 18);

  return { score, stars, xpEarned, coinsEarned, aliasingRisk, angErrDeg: Math.round(angErr), items };
}

export function renderMRIResultSlice(canvas, planCase, state, evalRes, isIdeal = false) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const cx = W * 0.5;
  const cy = H * 0.5;
  const seq = isIdeal ? planCase.sequenceType : (state?.sequenceType || planCase.sequenceType);
  const isT1 = seq.includes('T1');
  const isFLAIR = seq.includes('FLAIR');

  ctx.fillStyle = '#03060f';
  ctx.fillRect(0, 0, W, H);

  const anatKey = planCase?.anatomy || 'brain';
  const volMeta = getMRIVolumeMeta(anatKey);
  const seqUpper = String(seq || 'T2 TSE').toUpperCase();
  let vol1 = null;
  let vol2 = null;
  let useLiveMPR = false;

  if (anatKey === 'brain') {
    const t1Vol = getLoadedAnatomyVolume('brain', 't1');
    const t2Vol = getLoadedAnatomyVolume('brain', 't2');
    const hasRequiredVolumes = seqUpper.includes('T1')
      ? Boolean(t1Vol)
      : (seqUpper.includes('FLAIR') || seqUpper.includes('STIR'))
        ? Boolean(t1Vol && t2Vol)
        : Boolean(t2Vol);
    if (hasRequiredVolumes && typeof document !== 'undefined') {
      vol1 = t1Vol || t2Vol;
      vol2 = t2Vol || t1Vol;
      useLiveMPR = true;
    }
  } else if (volMeta) {
    const primaryVol = getLoadedAnatomyVolume(anatKey, 'primary');
    if (primaryVol && typeof document !== 'undefined') {
      vol1 = primaryVol;
      vol2 = null;
      useLiveMPR = true;
    }
  }

  const rect = getMRIResultFrameRect(planCase?.id, seq);
  const atlasImg = BUILTIN_RESULT_ATLASES[rect.atlasKey] || null;
  const useRealAtlas = Boolean(
    atlasImg &&
    (atlasImg.complete === undefined || atlasImg.complete) &&
    (atlasImg.naturalWidth === undefined || atlasImg.naturalWidth > 0)
  );

  ctx.save();
  ctx.beginPath();
  ctx.rect(6, 18, W - 12, H - 32);
  ctx.clip();

  if (useLiveMPR) {
    const planeMode = isIdeal ? (planCase.planeMode || 'AXIAL') : (state?.planeMode || planCase.planeMode || 'AXIAL');
    const sagAngleDeg = isIdeal ? (planCase.targetSagAngleDeg || 0) : (state?.sagAngleDeg ?? planCase.targetSagAngleDeg ?? 0);
    const corAngleDeg = isIdeal ? (planCase.targetCorAngleDeg || 0) : (state?.corAngleDeg ?? planCase.targetCorAngleDeg ?? 0);
    const axAngleDeg = isIdeal ? (planCase.targetAxAngleDeg || 0) : (state?.axAngleDeg ?? planCase.targetAxAngleDeg ?? 0);
    const centerNorm = isIdeal
      ? (planCase.targetCenter || { x: 0.5, y: 0.5, z: 0.5 })
      : {
          x: state?.centerX ?? planCase.targetCenter?.x ?? 0.5,
          y: state?.centerY ?? planCase.targetCenter?.y ?? 0.5,
          z: state?.centerZ ?? planCase.targetCenter?.z ?? 0.5,
        };
    const phaseAxis = isIdeal
      ? (planCase.recommendedPhaseAxis || (planeMode === 'SAGITTAL' ? 'AP' : 'RL'))
      : (state?.phaseAxis || planCase.recommendedPhaseAxis || 'RL');
    const fovFreq = Math.max(120, Number(isIdeal ? (planCase.fovXMm || 220) : (state?.fovXMm || planCase.fovXMm || 220)));
    const fovPhase = Math.max(110, Number(isIdeal ? (planCase.fovYMm || 200) : (state?.fovYMm || planCase.fovYMm || 200)));
    const phaseAlongU = planeMode === 'SAGITTAL' ? (phaseAxis === 'AP') : (phaseAxis === 'RL');
    const spanUMm = phaseAlongU ? fovPhase : fovFreq;
    const spanVMm = phaseAlongU ? fovFreq : fovPhase;

    const drawSide = Math.max(64, Math.min(W - 12, H - 32));
    const maxSpan = Math.max(spanUMm, spanVMm, 1);
    const drawW = Math.max(48, Math.round(drawSide * (spanUMm / maxSpan)));
    const drawH = Math.max(48, Math.round(drawSide * (spanVMm / maxSpan)));
    const hasAliasRisk = Boolean(evalRes?.aliasingRisk || Number(state?.fovYMm) < (planCase?.fovYMm ?? 180) - 25);

    const pixels = renderObliquePixels({
      vol1,
      vol2,
      nativeContrast: volMeta?.nativeContrast || 'T2',
      planeMode,
      sagAngleDeg,
      corAngleDeg,
      axAngleDeg,
      centerNorm,
      spanUMm,
      spanVMm,
      phaseAlongU,
      sequenceType: seq,
      enableWrap: anatKey === 'brain' ? !isIdeal : (!isIdeal && hasAliasRisk),
      sliceOffsetMm: 0,
      width: drawW,
      height: drawH,
      fovLocalizerMm: volMeta?.localizerFovMm || 260,
    });

    const off = document.createElement('canvas');
    off.width = drawW;
    off.height = drawH;
    const octx = off.getContext('2d');
    const imgData = octx.createImageData(drawW, drawH);
    imgData.data.set(pixels);
    octx.putImageData(imgData, 0, 0);
    ctx.drawImage(off, cx - drawW * 0.5, cy + 2 - drawH * 0.5, drawW, drawH);
  } else {
    const shiftX = isIdeal ? 0 : (((state?.centerX ?? planCase.targetCenter.x) - planCase.targetCenter.x) * 60);
    const shiftY = isIdeal ? 0 : (((state?.centerY ?? planCase.targetCenter.y) - planCase.targetCenter.y) * 60);
    const angDeltaSag = isIdeal ? 0 : ((state?.sagAngleDeg ?? planCase.targetSagAngleDeg) - planCase.targetSagAngleDeg);
    const angDeltaCor = isIdeal ? 0 : ((state?.corAngleDeg ?? planCase.targetCorAngleDeg) - planCase.targetCorAngleDeg);
    const tiltDeg = Math.max(-18, Math.min(18, (angDeltaSag + angDeltaCor) * 0.35));
    const fovScale = isIdeal
      ? 1.0
      : Math.max(0.78, Math.min(1.26, (planCase.fovXMm || 210) / Math.max(120, state?.fovXMm || planCase.fovXMm || 210)));

    ctx.translate(cx - shiftX, cy + 2 - shiftY);
    if (tiltDeg !== 0) ctx.rotate((tiltDeg * Math.PI) / 180);
    if (fovScale !== 1.0) ctx.scale(fovScale, fovScale);

    if (useRealAtlas) {
      const drawSide = Math.min(W - 18, H - 36);
      const half = drawSide * 0.5;
      ctx.drawImage(atlasImg, rect.sx, rect.sy, rect.sw, rect.sh, -half, -half, drawSide, drawSide);

      // Artefacto real de solapamiento (wrap-around / aliasing) copiando borde contralateral
      if (!isIdeal && evalRes?.aliasingRisk) {
        const stripSrc = Math.round(rect.sw * 0.14);
        const stripDst = Math.round(drawSide * 0.14);
        ctx.save();
        ctx.globalAlpha = 0.58;
        ctx.drawImage(
          atlasImg,
          rect.sx + rect.sw - stripSrc, rect.sy, stripSrc, rect.sh,
          -half, -half, stripDst, drawSide
        );
        ctx.drawImage(
          atlasImg,
          rect.sx, rect.sy, stripSrc, rect.sh,
          half - stripDst, -half, stripDst, drawSide
        );
        ctx.fillStyle = 'rgba(251, 191, 36, 0.24)';
        ctx.fillRect(-half, -half, stripDst, drawSide);
        ctx.fillRect(half - stripDst, -half, stripDst, drawSide);
        ctx.restore();
      }
    } else {
      // Tabla ósea cortical oscura en RM (fallback procedural)
      ctx.fillStyle = isT1 ? '#64748b' : '#334155';
      ctx.beginPath();
      ctx.ellipse(0, 0, W * 0.34, H * 0.39, 0, 0, Math.PI * 2);
      ctx.fill();

      // Sustancia blanca / gris según ponderación
      ctx.fillStyle = isT1 ? '#94a3b8' : '#64748b';
      ctx.beginPath();
      ctx.ellipse(0, 2, W * 0.30, H * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isT1 ? '#cbd5e1' : '#475569';
      ctx.beginPath();
      ctx.ellipse(0, 2, W * 0.22, H * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();

      // LCR ventricular (brillante en T2/STIR, hipointenso en T1/FLAIR)
      ctx.fillStyle = (isT1 || isFLAIR) ? '#090f1d' : '#f1f5f9';
      ctx.beginPath();
      ctx.ellipse(-10, -10, 6, 17, 0.35, 0, Math.PI * 2);
      ctx.ellipse(10, -10, 6, 17, -0.35, 0, Math.PI * 2);
      ctx.ellipse(-10, 18, 5, 13, -0.35, 0, Math.PI * 2);
      ctx.ellipse(10, 18, 5, 13, 0.35, 0, Math.PI * 2);
      ctx.fill();

      if (isFLAIR || seq === 'STIR') {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
        ctx.beginPath();
        ctx.arc(-22, -6, 9, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!isIdeal && evalRes?.aliasingRisk) {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.fillRect(-W * 0.35, -H * 0.22, 16, H * 0.44);
        ctx.fillRect(W * 0.35 - 16, -H * 0.22, 16, H * 0.44);
      }
    }
  }
  ctx.restore();

  ctx.fillStyle = isIdeal ? '#34d399' : '#e879f9';
  ctx.font = 'bold 10px monospace';
  ctx.fillText(isIdeal ? `IDEAL · ${seq}` : `ADQUIRIDO · ${seq}`, 8, 14);

  if (!isIdeal && evalRes?.aliasingRisk) {
    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'right';
    ctx.font = 'bold 9px monospace';
    ctx.fillText('FOLD-OVER', W - 8, 14);
    ctx.textAlign = 'left';
  }

  if (useLiveMPR || useRealAtlas) {
    const dsInfo = getMRIDatasetInfo(planCase, seq);
    ctx.fillStyle = 'rgba(103, 232, 249, 0.8)';
    ctx.font = 'bold 8.5px monospace';
    ctx.fillText(dsInfo.resultSource, 8, H - 5);
  }
}

export function renderPosiCoilReferencePreview(canvas, mriCase) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const ref = getPosiCoilReferenceInfo(mriCase?.id);
  const atlasImg = BUILTIN_RESULT_ATLASES[ref.rect.atlasKey] || null;
  const ready = Boolean(
    atlasImg &&
    (atlasImg.complete === undefined || atlasImg.complete) &&
    (atlasImg.naturalWidth === undefined || atlasImg.naturalWidth > 0)
  );

  ctx.fillStyle = '#03060f';
  ctx.fillRect(0, 0, W, H);

  if (ready) {
    const padX = 4;
    const padY = 14;
    const drawSide = Math.min(W - padX * 2, H - padY * 2);
    const dx = (W - drawSide) * 0.5;
    const dy = (H - drawSide) * 0.5;
    ctx.drawImage(atlasImg, ref.rect.sx, ref.rect.sy, ref.rect.sw, ref.rect.sh, dx, dy, drawSide, drawSide);
  } else {
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.35)';
    ctx.strokeRect(4, 4, W - 8, H - 8);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Cargando RM real...', W * 0.5, H * 0.52);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = 'rgba(4, 7, 18, 0.8)';
  ctx.fillRect(0, 0, W, 15);
  ctx.fillRect(0, H - 15, W, 15);

  ctx.fillStyle = '#67e8f9';
  ctx.font = 'bold 9px monospace';
  ctx.fillText(ref.sequence, 5, 11);

  ctx.fillStyle = '#c4b5fd';
  ctx.font = 'bold 8.5px monospace';
  ctx.fillText(ref.anatomyLabel, 5, H - 4);
}
