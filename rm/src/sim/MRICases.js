// MRICases.js — Catálogo de antenas RF, 14 casos clínicos y evaluación de posicionamiento RM 3.0T (adaptado de PosiCoil 3D)

export const MRI_COIL_CATALOG = [
  {
    id: 'head',
    shortLabel: 'Head/Neck 64ch',
    label: 'Head/Neck 64 (Jaula Neurovascular)',
    channels: 64,
    configs: [{ id: 'FIXED_CAGE', label: 'Jaula Fija' }],
  },
  {
    id: 'body',
    shortLabel: 'Body 18 Matrix',
    label: 'Body 18 Matrix (Phased-Array)',
    channels: 18,
    configs: [
      { id: 'TRANSVERSAL', label: 'Transversal' },
      { id: 'LONGITUDINAL', label: 'Longitudinal' },
    ],
  },
  {
    id: 'spine',
    shortLabel: 'Spine 32 Matrix',
    label: 'Spine 32 (Matriz Posterior Columna)',
    channels: 32,
    configs: [
      { id: 'LUMBAR_SPINE', label: 'Lumbar (L1-S1)' },
      { id: 'THORACIC_SPINE', label: 'Dorsal (T1-T12)' },
    ],
  },
  {
    id: 'shoulder',
    shortLabel: 'Shoulder 16ch',
    label: 'Shoulder 16 (Copa Glenohumeral)',
    channels: 16,
    configs: [
      { id: 'LEFT_SHOULDER', label: 'Hombro Izq.' },
      { id: 'RIGHT_SHOULDER', label: 'Hombro Der.' },
    ],
  },
  {
    id: 'wrist',
    shortLabel: 'Hand/Wrist 16ch',
    label: 'Hand/Wrist 16 (Cavidad Abatible)',
    channels: 16,
    configs: [
      { id: 'SIDE_SUPINE', label: 'Lateral Cadera' },
      { id: 'SUPERMAN_PRONE', label: 'Superman Prono' },
    ],
  },
  {
    id: 'knee',
    shortLabel: 'Knee/Ankle 15ch',
    label: 'Tx/Rx Knee & Ankle 15 (Cilíndrica)',
    channels: 15,
    configs: [
      { id: 'RIGHT_KNEE', label: 'Rodilla Der.' },
      { id: 'LEFT_KNEE', label: 'Rodilla Izq.' },
      { id: 'RIGHT_ANKLE', label: 'Tobillo Der.' },
    ],
  },
  {
    id: 'none',
    shortLabel: 'Sin antena',
    label: 'Sin antena RF',
    channels: 0,
    configs: [],
  },
];

export const MRI_CASES = [
  {
    id: 'mri_01',
    index: 1,
    title: 'RM de Encéfalo Código ACV',
    urgency: 'Urgencia Neurológica',
    patient: 'Roberto Soto, 66 años',
    somatotype: 'standard',
    region: 'Encéfalo',
    indication: 'Hemiparesia derecha de 2 h de evolución. Requiere alta relación señal-ruido craneal y evitar bucles conductivos en extremidades.',
    landmarkLabel: 'Glabela / Nasión (Borde Supraorbitario)',
    sequence: '1.5T · FLAIR · TR 9000 / TE 110',
    reqCoil: 'head',
    reqCoilConfig: 'FIXED_CAGE',
    reqEntry: 'HF',
    reqPosture: 'SUPINE',
    reqArms: 'down',
    targetZCm: -10,
    targetXMm: 0,
  },
  {
    id: 'mri_02',
    index: 2,
    title: 'RM de Rodilla Derecha por Trauma',
    urgency: 'Traumatología Ambulatoria',
    patient: 'Matías Rojas, 24 años',
    somatotype: 'standard',
    region: 'Rodilla Derecha',
    indication: 'Valgo forzado con cajón anterior (+). Ansiedad leve al túnel: ingresar Pies Primero y centrar rodilla derecha al isocentro.',
    landmarkLabel: 'Polo Inferior Rótula / Interlínea Derecha',
    sequence: '1.5T · STIR · TR 3800 / TE 34',
    reqCoil: 'knee',
    reqCoilConfig: 'RIGHT_KNEE',
    reqEntry: 'FF',
    reqPosture: 'SUPINE',
    reqArms: 'down',
    targetZCm: -30,
    targetXMm: 15,
  },
  {
    id: 'mri_03',
    index: 3,
    title: 'RM Torácica / Cardíaca por Miocarditis',
    urgency: 'Hospitalizado Cardiología',
    patient: 'Elena Vargas, 58 años',
    somatotype: 'standard',
    region: 'Tórax / Corazón',
    indication: 'Dolor precordial y troponinas elevadas. Colocar matriz flexible en sentido transversal ancho sobre hemitórax bilateral.',
    landmarkLabel: 'Esternón Medio / Línea Bimamilar (T4-T5)',
    sequence: '1.5T · GRE · TR 120 / TE 14',
    reqCoil: 'body',
    reqCoilConfig: 'TRANSVERSAL',
    reqEntry: 'HF',
    reqPosture: 'SUPINE',
    reqArms: 'down',
    targetZCm: -80,
    targetXMm: 0,
  },
  {
    id: 'mri_04',
    index: 4,
    title: 'RM de Hombro Izquierdo con Fat-Sat',
    urgency: 'Policlínico de Hombro',
    patient: 'Patricia Muñoz, 49 años',
    somatotype: 'standard',
    region: 'Hombro Izquierdo',
    indication: 'Sospecha rotura supraespinoso izq. Desplazar lateralmente la camilla hacia línea media B0 (+28 mm) para evitar fallo espectral Fat-Sat.',
    landmarkLabel: 'Apófisis Coracoides / Glenohumeral Izq.',
    sequence: '1.5T · SE Fat-Sat · TR 680 / TE 15',
    reqCoil: 'shoulder',
    reqCoilConfig: 'LEFT_SHOULDER',
    reqEntry: 'HF',
    reqPosture: 'SUPINE',
    reqArms: 'down',
    targetZCm: -62,
    targetXMm: 28,
  },
  {
    id: 'mri_05',
    index: 5,
    title: 'RM de Muñeca Derecha (Hombro Rígido)',
    urgency: 'Urgencia Traumatológica',
    patient: 'Carlos Herrera, 52 años',
    somatotype: 'standard',
    region: 'Muñeca Derecha',
    indication: 'Fractura oculta de escafoides derecho con capsulitis adhesiva de hombro: posicionar brazo al costado de la cadera en supino.',
    landmarkLabel: 'Estiloides Radial / Carpo (Cadera Lateral)',
    sequence: '1.5T · STIR · TR 3600 / TE 32',
    reqCoil: 'wrist',
    reqCoilConfig: 'SIDE_SUPINE',
    reqEntry: 'HF',
    reqPosture: 'SUPINE',
    reqArms: 'down',
    targetZCm: -122,
    targetXMm: -30,
  },
  {
    id: 'mri_06',
    index: 6,
    title: 'Entero-RM Abdominopélvica (Claustrofobia)',
    urgency: 'Control Enfermedad de Crohn',
    patient: 'Lucía Fernández, 41 años',
    somatotype: 'standard',
    region: 'Abdomen y Pelvis',
    indication: 'Claustrofobia moderada: requiere ingreso Pies Primero (FF) y cobertura cráneo-caudal extensa con bobina de cuerpo longitudinal.',
    landmarkLabel: 'Ombligo / Crestas Ilíacas (L3-L4)',
    sequence: '1.5T · SPGR · TR 140 / TE 4.6',
    reqCoil: 'body',
    reqCoilConfig: 'LONGITUDINAL',
    reqEntry: 'FF',
    reqPosture: 'SUPINE',
    reqArms: 'down',
    targetZCm: -96,
    targetXMm: 0,
  },
  {
    id: 'mri_07',
    index: 7,
    title: 'RM Columna Cervical 3.0T (Politrauma)',
    urgency: 'Urgencia Neuroquirúrgica',
    patient: 'Jorge Morales, 37 años',
    somatotype: 'bariatric',
    region: 'Columna Cervical',
    indication: 'Déficit motor tras colisión vehicular con collarín cervical MR-Safe en 3.0T. Vigilar límite SAR IEC 60601-2-33 y centrar en C4.',
    landmarkLabel: 'Cartílago Tiroides / Nivel C4 (Cuello)',
    sequence: '3.0T · T2 SE · TR 3500 / TE 95 · SAR 2.35',
    reqCoil: 'head',
    reqCoilConfig: 'FIXED_CAGE',
    reqEntry: 'HF',
    reqPosture: 'SUPINE',
    reqArms: 'down',
    targetZCm: -33,
    targetXMm: 0,
  },
  {
    id: 'mri_08',
    index: 8,
    title: 'Artro-RM de Muñeca 3.0T (Superman)',
    urgency: 'Deportista Alto Rendimiento',
    patient: 'Camila Vega, 22 años',
    somatotype: 'standard',
    region: 'Muñeca / Carpo (Superman)',
    indication: 'Sospecha rotura fibrocartílago triangular (TFCC). Posición Superman en prono con brazo elevado sobre la cabeza al isocentro exacto B0.',
    landmarkLabel: 'Carpo / Estiloides sobre Cabeza (Superman)',
    sequence: '3.0T · T1 SE · TR 2800 / TE 38',
    reqCoil: 'wrist',
    reqCoilConfig: 'SUPERMAN_PRONE',
    reqEntry: 'HF',
    reqPosture: 'PRONE',
    reqArms: 'up',
    targetZCm: 14,
    targetXMm: 0,
  },
  {
    id: 'mri_09',
    index: 9,
    title: 'RM Columna Lumbar (Hernia L4-L5)',
    urgency: 'Neurocirugía Raquis',
    patient: 'Javier Paredes, 44 años',
    somatotype: 'standard',
    region: 'Columna Lumbar (L1–S1)',
    indication: 'Ciatalgia izquierda y sospecha de protrusión discal L4-L5. Usar matriz posterior dedicada de columna (Spine 32) con centrado láser en cresta ilíaca L3-L4.',
    landmarkLabel: 'Crestas Ilíacas / Nivel L3–L4',
    sequence: '3.0T · T2 TSE · TR 3400 / TE 102',
    reqCoil: 'spine',
    reqCoilConfig: 'LUMBAR_SPINE',
    reqEntry: 'HF',
    reqPosture: 'SUPINE',
    reqArms: 'down',
    targetZCm: -108,
    targetXMm: 0,
  },
  {
    id: 'mri_10',
    index: 10,
    title: 'RM de Cadera Bilateral (Necrosis Avascular)',
    urgency: 'Ortopedia y Cadera',
    patient: 'Beatriz Salgado, 39 años',
    somatotype: 'standard',
    region: 'Cadera Bilateral',
    indication: 'Dolor inguinal bilateral y sospecha de necrosis avascular precoz. Ingresar Pies Primero (FF) con bobina Body 18 transversal sobre articulaciones coxofemorales.',
    landmarkLabel: 'Sínfisis / Cabezas Femorales (Cadera)',
    sequence: '3.0T · STIR Coronal · TR 4200 / TE 50',
    reqCoil: 'body',
    reqCoilConfig: 'TRANSVERSAL',
    reqEntry: 'FF',
    reqPosture: 'SUPINE',
    reqArms: 'down',
    targetZCm: -78,
    targetXMm: 0,
  },
  {
    id: 'mri_11',
    index: 11,
    title: 'RM Abdomen Superior / Colangio-RM (MRCP)',
    urgency: 'Hepatología 3.0T',
    patient: 'Tomás Figueroa, 57 años',
    somatotype: 'standard',
    region: 'Hígado / Vía Biliar',
    indication: 'Dilatación de vía biliar y sospecha de coledocolitiasis. Centrar matriz Body 18 transversal sobre apéndice xifoides cubriendo hígado y páncreas.',
    landmarkLabel: 'Apéndice Xifoides / Hipocondrio (L1)',
    sequence: '3.0T · T2 HASTE / MRCP · TR 1800 / TE 90',
    reqCoil: 'body',
    reqCoilConfig: 'TRANSVERSAL',
    reqEntry: 'HF',
    reqPosture: 'SUPINE',
    reqArms: 'down',
    targetZCm: -102,
    targetXMm: 0,
  },
  {
    id: 'mri_12',
    index: 12,
    title: 'RM de Tobillo y Pie Derecho (Lesión Tendinosa)',
    urgency: 'Traumatología Pie y Tobillo',
    patient: 'Ignacio Vera, 33 años',
    somatotype: 'standard',
    region: 'Tobillo y Pie Derecho',
    indication: 'Esguince recidivante y sospecha de lesión osteocondral talar. Ingresar Pies Primero (FF) con bobina cilíndrica configurada en Tobillo Der. y desplazamiento lateral.',
    landmarkLabel: 'Maléolos Tibial/Peroneo (Tobillo Der.)',
    sequence: '3.0T · STIR Sagital · TR 3800 / TE 42',
    reqCoil: 'knee',
    reqCoilConfig: 'RIGHT_ANKLE',
    reqEntry: 'FF',
    reqPosture: 'SUPINE',
    reqArms: 'down',
    targetZCm: -4,
    targetXMm: 14,
  },
  {
    id: 'mri_13',
    index: 13,
    title: 'RM Multiparamétrica de Próstata 3.0T',
    urgency: 'Urología Oncológica',
    patient: 'Hernán Fuentes, 65 años',
    somatotype: 'standard',
    region: 'Próstata / Pelvis',
    indication: 'PSA elevado en estudio PI-RADS v2.1. Ingresar Pies Primero (FF) con matriz Body 18 pélvica sobre sínfisis púbica evitando artefacto respiratorio.',
    landmarkLabel: 'Sínfisis Púbica / Suelo Pélvico',
    sequence: '3.0T · T2 TSE + DWI · TR 4000 / TE 105',
    reqCoil: 'body',
    reqCoilConfig: 'TRANSVERSAL',
    reqEntry: 'FF',
    reqPosture: 'SUPINE',
    reqArms: 'down',
    targetZCm: -74,
    targetXMm: 0,
  },
  {
    id: 'mri_14',
    index: 14,
    title: 'RM Bilateral de Mama 3.0T (Decúbito Prono)',
    urgency: 'Imagenología Mamaria',
    patient: 'Marcela Araya, 46 años',
    somatotype: 'standard',
    region: 'Mama Bilateral (Prono)',
    indication: 'Estudio de extensión con contraste dinámico. Colocar paciente en decúbito PRONO Cabeza Primero con bobina centrada sobre línea bimamilar (T4–T5).',
    landmarkLabel: 'Región Pectoral / Mama Bilateral (Prono)',
    sequence: '3.0T · STIR IDEAL FS · TR 4400 / TE 62',
    reqCoil: 'body',
    reqCoilConfig: 'TRANSVERSAL',
    reqEntry: 'HF',
    reqPosture: 'PRONE',
    reqArms: 'down',
    targetZCm: -82,
    targetXMm: 0,
  },
];

export function computeMRIOrientationCode(entry = 'HF', posture = 'SUPINE') {
  const e = String(entry).toUpperCase() === 'FF' ? 'FF' : 'HF';
  const p = String(posture).toUpperCase() === 'PRONE' ? 'P' : 'S';
  return `${e}${p}`;
}

export function resetMRIStateForCase(mriCase) {
  const c = mriCase || MRI_CASES[0];
  return {
    caseId: c.id,
    activeCoil: 'none',
    coilConfig: '',
    entry: 'HF',
    posture: 'SUPINE',
    orientation: 'HFS',
    arms: 'down',
    rfPads: false,
    earProtection: false,
    lasersOn: true,
    guidesVisible: false,
    tableZCm: 0,
    tableXMm: 0,
    tablePosZ: 0,
    inIsocenter: false,
    scanning: false,
    safetyCleared: false,
    posicoilReady: true,
    planificadorReady: false,
    lastScore: null,
    completedCount: 0,
    somatotype: c.somatotype || 'standard',
    region: c.region,
    sequence: c.sequence,
    statusText: `${c.title} · Sin antena`,
  };
}

/**
 * Calcula qué región anatómica de VoxelPatient está bajo el plano láser frontal (Z = MRI_LASER_LOCAL_Z = 1.22).
 * En tableTop home (2.24), con despl = tableZCm * 0.01: zPatLocal = (1.22 - (2.24 + despl)) = -1.02 - despl.
 */
export function getLaserAnatomicalRegion(tableZCm = 0, entry = 'HF', arms = 'down') {
  const rawPatZ = -1.02 - (Number(tableZCm) || 0) * 0.01;
  const zPat = String(entry).toUpperCase() === 'FF' ? -rawPatZ : rawPatZ;

  if (arms === 'up' && zPat < -1.02) {
    return 'Carpo / Muñeca (Posición Superman)';
  }
  if (zPat < -1.08) return 'Vértex / Superior a Cráneo';
  if (zPat < -0.78) return 'Encéfalo / Glabela-Nasión';
  if (zPat < -0.56) return 'Cuello / Columna Cervical (C4)';
  if (zPat < -0.34) return 'Hombros / Clavícula';
  if (zPat < -0.02) return 'Tórax / Esternón y Mama (T4-T5)';
  if (zPat < 0.04) return 'Abdomen Superior / Hígado (L1)';
  if (zPat < 0.14) return 'Abdomen / Columna Lumbar (L3-L4)';
  if (zPat < 0.36) return 'Pelvis / Cadera y Próstata';
  if (zPat < 0.60) return 'Muslo Proximal / Medio';
  if (zPat < 0.86) return 'Rodilla / Interlínea Rotuliana';
  if (zPat < 1.15) return 'Pierna / Tobillo y Pies';
  return 'Fuera de Anatomía (Pies)';
}

export function evaluateMRIPositioning(mriCase, state) {
  const c = mriCase || MRI_CASES[0];
  const s = state || {};
  const coilEntry = MRI_COIL_CATALOG.find((x) => x.id === s.activeCoil);
  const reqCoilEntry = MRI_COIL_CATALOG.find((x) => x.id === c.reqCoil);
  const items = [];
  let score = 0;

  // 1. Antena RF dedicada (250 pts)
  const coilOk = s.activeCoil === c.reqCoil;
  score += coilOk ? 250 : 0;
  items.push({
    label: 'Selección de Antena RF',
    ok: coilOk,
    detail: coilOk
      ? `Antena correcta: ${reqCoilEntry?.shortLabel || c.reqCoil}.`
      : `Seleccionaste ${coilEntry?.shortLabel || 'ninguna'}; corresponde ${reqCoilEntry?.shortLabel || c.reqCoil}.`,
  });

  // 2. Configuración / Lateralidad de Bobina (120 pts)
  const cfgOk = coilOk && (!c.reqCoilConfig || s.coilConfig === c.reqCoilConfig);
  const reqCfgLbl = reqCoilEntry?.configs?.find((k) => k.id === c.reqCoilConfig)?.label || c.reqCoilConfig;
  score += cfgOk ? 120 : (coilOk ? 40 : 0);
  items.push({
    label: 'Configuración / Lateralidad de Bobina',
    ok: cfgOk,
    detail: cfgOk
      ? `Orientación/lado de bobina correcto (${reqCfgLbl}).`
      : `Requiere configurar la antena en modo "${reqCfgLbl}".`,
  });

  // 3. Entrada al túnel (HF/FF), decúbito y brazos (180 pts)
  const entryOk = s.entry === c.reqEntry;
  const postureOk = s.posture === c.reqPosture;
  const armsOk = s.arms === c.reqArms;
  const posOk = entryOk && postureOk && armsOk;
  score += (entryOk ? 70 : 0) + (postureOk ? 60 : 0) + (armsOk ? 50 : 0);
  items.push({
    label: 'Entrada (HF/FF), Decúbito y Brazos',
    ok: posOk,
    detail: posOk
      ? `Orientación óptima ${s.orientation} (brazos ${s.arms === 'up' ? 'arriba/Superman' : 'abajo'}).`
      : `Protocolo exige entrada ${c.reqEntry === 'FF' ? 'Pies Primero (FF)' : 'Cabeza Primero (HF)'}, decúbito ${c.reqPosture === 'PRONE' ? 'Prono' : 'Supino'} y brazos ${c.reqArms === 'up' ? 'arriba (Superman)' : 'al costado'}.`,
  });

  // 4. Bioseguridad RF IEC 60601-2-33 y Protección Auditiva (150 pts)
  const bioOk = !!s.rfPads && !!s.earProtection;
  score += (s.rfPads ? 100 : 0) + (s.earProtection ? 50 : 0);
  items.push({
    label: 'Bioseguridad RF (IEC 60601-2-33)',
    ok: bioOk,
    detail: bioOk
      ? 'Almohadillas anti-bucle RF y protección auditiva colocadas correctamente.'
      : `Falta: ${!s.rfPads ? 'aislar extremidades/piel con almohadillas RF ' : ''}${!s.earProtection ? 'colocar protección auditiva 3.0T' : ''}.`.trim(),
  });

  // 5. Centrado Láser Z (200 pts)
  const dzCm = Math.abs((Number(s.tableZCm) || 0) - c.targetZCm);
  const zOk = dzCm <= 8;
  const zScore = dzCm <= 8 ? 200 : dzCm <= 18 ? Math.round(200 * (1 - (dzCm - 8) / 14)) : 20;
  score += Math.max(0, zScore);
  items.push({
    label: 'Centrado Láser Longitudinal (Z)',
    ok: zOk,
    detail: zOk
      ? `Láser alineado sobre ${c.landmarkLabel} (Δ=${dzCm.toFixed(0)} cm).`
      : `Desviación Z de ${dzCm.toFixed(0)} cm respecto a ${c.landmarkLabel} (objetivo Z=${c.targetZCm} cm).`,
  });

  // 6. Centrado Lateral Isocentro B0 X (100 pts)
  const dxMm = Math.abs((Number(s.tableXMm) || 0) - c.targetXMm);
  const xOk = dxMm <= 8;
  const xScore = dxMm <= 8 ? 100 : dxMm <= 18 ? 50 : 10;
  score += xScore;
  items.push({
    label: 'Centrado Lateral Isocentro B0 (X)',
    ok: xOk,
    detail: xOk
      ? `Centrado lateral óptimo (X=${s.tableXMm || 0} mm vs objetivo ${c.targetXMm} mm).`
      : `Desviación lateral ΔX=${dxMm.toFixed(0)} mm (objetivo X=${c.targetXMm} mm para homogeneidad B0/Fat-Sat).`,
  });

  score = Math.max(0, Math.min(1000, Math.round(score)));
  const stars = score >= 840 ? 3 : score >= 620 ? 2 : 1;
  const xpEarned = Math.round(45 + score * 0.14);
  const coinsEarned = Math.round(15 + stars * 18);

  return {
    score,
    stars,
    xpEarned,
    coinsEarned,
    items,
  };
}
