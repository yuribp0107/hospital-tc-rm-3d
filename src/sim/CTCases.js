// CTCases.js — 10 casos clínicos auténticos de TC, modos de guardia y dosimetría ALARA

export const CM_TO_WORLD = 0.015; // 100 cm = 1.5 unidades 3D (altura paciente adulto ~1.78 m)

export const ORIENTATIONS = {
  HFS: { code: 'HFS', label: 'Cabeza Primero — Supino (HFS)' },
  FFS: { code: 'FFS', label: 'Pies Primero — Supino (FFS)' },
  HFP: { code: 'HFP', label: 'Cabeza Primero — Prono (HFP)' },
};

export const ACCESSORIES = {
  none: { id: 'none', label: 'Sin accesorio' },
  headrest: { id: 'headrest', label: 'Cabezal craneal' },
  knee: { id: 'knee', label: 'Cojín bajo rodillas' },
};

export const SFOV_OPTIONS = [
  { mm: 240, code: 'S', label: 'S (240)' },
  { mm: 320, code: 'M', label: 'M (320)' },
  { mm: 400, code: 'L', label: 'L (400)' },
  { mm: 500, code: 'LL', label: 'LL (500)' },
];

export const DIFFICULTY_MODES = {
  free: {
    id: 'free',
    label: 'Práctica Libre',
    shortLabel: 'Libre',
    description: 'Sin límite de tiempo. Entrenamiento guiado de posicionamiento, contraste y ALARA.',
    timed: false,
    timeScale: 0,
    coinMultiplier: 1.0,
    xpMultiplier: 1.0,
  },
  residente: {
    id: 'residente',
    label: 'Guardia Residente',
    shortLabel: 'Residente',
    description: 'Turno clínico con temporizador estándar por caso (+35% monedas y XP).',
    timed: true,
    timeScale: 1.0,
    coinMultiplier: 1.35,
    xpMultiplier: 1.35,
  },
  urgencia: {
    id: 'urgencia',
    label: 'Guardia Urgencia',
    shortLabel: 'Urgencia',
    description: 'Alta presión de urgencias (tiempo al 65% por caso, +75% monedas y XP).',
    timed: true,
    timeScale: 0.65,
    coinMultiplier: 1.75,
    xpMultiplier: 1.75,
  },
};

export const CT_CASES = [
  {
    id: 'craneo',
    index: 1,
    title: 'TC de Cráneo Simple',
    patient: 'Roberto Gómez, 64 años',
    urgency: 'Urgencia Neurológica',
    indication: 'Cefalea súbita y déficit motor leve. Descartar hemorragia intracraneal o ACV isquémico agudo.',
    regionLabel: 'Cráneo (Fosa posterior a vértex)',
    landmarkLabel: 'Línea Orbitomeatal (OML) / Glabela y Conducto Auditivo Externo (CAE)',
    hintText: 'HFS con brazos abajo y cabezal craneal. Centra Y en CAE (0 cm), Z en Glabela (-62 cm), tilt +15° para proteger cristalinos. Técnica: 120 kV, ~250 mAs, pitch 0.6, sin contraste.',
    patientProfile: {
      somatotype: 'elderly',
      gender: 'M',
      hairColor: 0x9ca3af,
      skinColor: 0xefc29c,
      gownColor: 0x7dd3fc,
      hasIVLine: false,
    },
    contrast: {
      required: false,
      phase: 'none',
      flowMlS: 0,
      volumeMl: 0,
    },
    techTarget: { kV: 120, mAs: 250, pitch: 0.6, ctdiRef: 48.0, dlpRef: 1150 },
    techRange: { kVMin: 100, kVMax: 120, mAsMin: 180, mAsMax: 310, pitchMin: 0.5, pitchMax: 0.85 },
    target: {
      orientation: 'HFS',
      arms: 'down',
      yCm: 0,
      zCm: -62,
      tiltDeg: 15,
      accessory: 'headrest',
      lasersRequired: true,
    },
    tolerance: { yCm: 3, zCm: 5, tiltDeg: 4 },
    idealRange: [-74, -50],
    scoutViews: ['LAT'],
    scoutCrop: { zMin: -82, zMax: -36, widthMm: 290 },
    planTarget: {
      sfovMin: 240,
      sfovMax: 320,
      fovMm: 240,
      fovRange: [210, 270],
      sliceMm: 5.0,
      sliceRange: [2.5, 5.0],
      scanMode: 'Axial',
      landmarks: [
        { zCm: -74, label: 'Vértex' },
        { zCm: -62, label: 'Línea SOML / Órbitas' },
        { zCm: -50, label: 'Base cráneo / Foramen Magno' },
      ],
    },
    shiftTimeSec: 115,
  },
  {
    id: 'torax',
    index: 2,
    title: 'TC de Tórax (Nódulo Pulmonar)',
    patient: 'Camila Rojas, 42 años',
    urgency: 'Control Oncológico / Disnea',
    indication: 'Evaluación de nódulo pulmonar solitario y caracterización parenquimatosa de tórax sin contraste.',
    regionLabel: 'Tórax completo (Ápices a senos costofrénicos)',
    landmarkLabel: 'Línea medio-axilar (Y) y Horquilla esternal (Z)',
    hintText: 'HFS con BRAZOS ARRIBA sobre la cabeza (evita endurecimiento del haz) y cojín bajo rodillas. Y=0 cm, Z=-32 cm (horquilla), tilt 0°. Técnica: 120 kV, ~130 mAs, pitch 1.1–1.3.',
    patientProfile: {
      somatotype: 'standard',
      gender: 'F',
      hairColor: 0x3f230d,
      skinColor: 0xf2c29b,
      gownColor: 0x7dd3fc,
      hasIVLine: false,
    },
    contrast: {
      required: false,
      phase: 'none',
      flowMlS: 0,
      volumeMl: 0,
    },
    techTarget: { kV: 120, mAs: 130, pitch: 1.2, ctdiRef: 8.2, dlpRef: 280 },
    techRange: { kVMin: 100, kVMax: 120, mAsMin: 80, mAsMax: 185, pitchMin: 0.9, pitchMax: 1.45 },
    target: {
      orientation: 'HFS',
      arms: 'up',
      yCm: 0,
      zCm: -32,
      tiltDeg: 0,
      accessory: 'knee',
      lasersRequired: true,
    },
    tolerance: { yCm: 3, zCm: 6, tiltDeg: 3 },
    idealRange: [-42, -6],
    scoutCrop: { zMin: -50, zMax: 6, widthMm: 460 },
    planTarget: {
      sfovMin: 400,
      sfovMax: 500,
      fovMm: 360,
      fovRange: [310, 410],
      sliceMm: 1.5,
      sliceRange: [1.0, 3.0],
      scanMode: 'Helical',
      landmarks: [
        { zCm: -40, label: 'Ápices pulmonares' },
        { zCm: -32, label: 'Horquilla esternal' },
        { zCm: -6, label: 'Senos costofrénicos' },
      ],
    },
    shiftTimeSec: 115,
  },
  {
    id: 'abdomen',
    index: 3,
    title: 'TC de Abdomen y Pelvis c/c IV',
    patient: 'Carlos Méndez, 55 años',
    urgency: 'Dolor Abdominal Agudo',
    indication: 'Sospecha de apendicitis complicada vs diverticulitis. Estudio con contraste yodado IV en fase venosa portal.',
    regionLabel: 'Abdomen y Pelvis (Cúpulas diafragmáticas a sínfisis púbica)',
    landmarkLabel: 'Línea medio-axilar (Y) y Apéndice xifoides (Z)',
    hintText: 'HFS con BRAZOS ARRIBA y cojín bajo rodillas. Centra Y=0 cm, Z=-14 cm (xifoides), tilt 0°. Activa Contraste IV en fase PORTAL (~3.0 mL/s) con 120 kV, ~180 mAs y pitch 1.0.',
    patientProfile: {
      somatotype: 'standard',
      gender: 'M',
      hairColor: 0x1e293b,
      skinColor: 0xe8b58d,
      gownColor: 0x67e8f9,
      hasIVLine: true,
    },
    contrast: {
      required: true,
      phase: 'portal',
      flowMlS: 3.0,
      volumeMl: 100,
    },
    techTarget: { kV: 120, mAs: 180, pitch: 1.0, ctdiRef: 13.5, dlpRef: 620 },
    techRange: { kVMin: 100, kVMax: 120, mAsMin: 130, mAsMax: 240, pitchMin: 0.8, pitchMax: 1.25 },
    target: {
      orientation: 'HFS',
      arms: 'up',
      yCm: 0,
      zCm: -14,
      tiltDeg: 0,
      accessory: 'knee',
      lasersRequired: true,
    },
    tolerance: { yCm: 3, zCm: 6, tiltDeg: 3 },
    idealRange: [-22, 24],
    scoutCrop: { zMin: -34, zMax: 36, widthMm: 480 },
    planTarget: {
      sfovMin: 400,
      sfovMax: 500,
      fovMm: 380,
      fovRange: [330, 430],
      sliceMm: 3.0,
      sliceRange: [1.5, 5.0],
      scanMode: 'Helical',
      landmarks: [
        { zCm: -22, label: 'Cúpulas diafragmáticas' },
        { zCm: -14, label: 'Xifoides' },
        { zCm: 24, label: 'Sínfisis púbica' },
      ],
    },
    shiftTimeSec: 120,
  },
  {
    id: 'cervical',
    index: 4,
    title: 'TC de Columna Cervical',
    patient: 'Elena Contreras, 29 años',
    urgency: 'Trauma Cervical',
    indication: 'Accidente vehicular sin déficit neurológico. Descartar fractura vertebral C1–C7.',
    regionLabel: 'Columna Cervical (Base de cráneo a T1)',
    landmarkLabel: 'Plano coronal medio cervical (Y) y Cartílago tiroides / C4 (Z)',
    hintText: 'HFS con BRAZOS ABAJO pegados al cuerpo (desciende los hombros) y cabezal craneal. Centra Y=0 cm, Z=-46 cm (C4), tilt 0°. Técnica: 120 kV, ~190 mAs, pitch 0.7–0.9.',
    patientProfile: {
      somatotype: 'standard',
      gender: 'F',
      hairColor: 0x713f12,
      skinColor: 0xf3c6a5,
      gownColor: 0x93c5fd,
      hasIVLine: false,
    },
    contrast: {
      required: false,
      phase: 'none',
      flowMlS: 0,
      volumeMl: 0,
    },
    techTarget: { kV: 120, mAs: 190, pitch: 0.8, ctdiRef: 18.0, dlpRef: 400 },
    techRange: { kVMin: 120, kVMax: 120, mAsMin: 140, mAsMax: 250, pitchMin: 0.6, pitchMax: 1.0 },
    target: {
      orientation: 'HFS',
      arms: 'down',
      yCm: 0,
      zCm: -46,
      tiltDeg: 0,
      accessory: 'headrest',
      lasersRequired: true,
    },
    tolerance: { yCm: 3, zCm: 5, tiltDeg: 3 },
    idealRange: [-56, -34],
    scoutCrop: { zMin: -72, zMax: -22, widthMm: 280 },
    planTarget: {
      sfovMin: 240,
      sfovMax: 320,
      fovMm: 190,
      fovRange: [160, 230],
      sliceMm: 1.5,
      sliceRange: [0.8, 2.0],
      scanMode: 'Helical',
      landmarks: [
        { zCm: -56, label: 'Base occipital / C1' },
        { zCm: -46, label: 'C4 / Tiroides' },
        { zCm: -34, label: 'T1' },
      ],
    },
    shiftTimeSec: 115,
  },
  {
    id: 'senos',
    index: 5,
    title: 'TC de Senos Paranasales',
    patient: 'Diego Paredes, 34 años',
    urgency: 'Otorrinolaringología',
    indication: 'Sinusitis crónica refractaria. Planificación prequirúrgica endoscópica con protocolo de baja dosis.',
    regionLabel: 'Senos Paranasales (Seno frontal a maxilares y esfenoides)',
    landmarkLabel: 'CAE (Y) y Nasion / Puente nasal (Z)',
    hintText: 'HFS con brazos abajo y cabezal craneal. Centra Y=0 cm, Z=-60 cm (Nasion), tilt 0°. Aplica protocolo baja dosis: 100–120 kV y 60–110 mAs (alto contraste aire-hueso).',
    patientProfile: {
      somatotype: 'standard',
      gender: 'M',
      hairColor: 0x292524,
      skinColor: 0xebb991,
      gownColor: 0x7dd3fc,
      hasIVLine: false,
    },
    contrast: {
      required: false,
      phase: 'none',
      flowMlS: 0,
      volumeMl: 0,
    },
    techTarget: { kV: 100, mAs: 80, pitch: 0.8, ctdiRef: 7.5, dlpRef: 150 },
    techRange: { kVMin: 100, kVMax: 120, mAsMin: 50, mAsMax: 130, pitchMin: 0.6, pitchMax: 1.05 },
    target: {
      orientation: 'HFS',
      arms: 'down',
      yCm: 0,
      zCm: -60,
      tiltDeg: 0,
      accessory: 'headrest',
      lasersRequired: true,
    },
    tolerance: { yCm: 3, zCm: 4, tiltDeg: 3 },
    idealRange: [-68, -50],
    scoutCrop: { zMin: -78, zMax: -38, widthMm: 280 },
    planTarget: {
      sfovMin: 240,
      sfovMax: 320,
      fovMm: 180,
      fovRange: [155, 215],
      sliceMm: 1.0,
      sliceRange: [0.5, 2.0],
      scanMode: 'Helical',
      landmarks: [
        { zCm: -68, label: 'Techo seno frontal' },
        { zCm: -60, label: 'Nasion' },
        { zCm: -50, label: 'Paladar duro' },
      ],
    },
    shiftTimeSec: 110,
  },
  {
    id: 'rodilla',
    index: 6,
    title: 'TC de Rodilla Derecha',
    patient: 'Sofía Valdés, 38 años',
    urgency: 'Traumatología',
    indication: 'Fractura de meseta tibial compleja. Reconstrucción multiplanar y 3D preoperatoria.',
    regionLabel: 'Articulación de Rodilla (Fémur distal a tibia proximal)',
    landmarkLabel: 'Centro articular lateral (Y) y Polo superior de rótula (Z)',
    hintText: 'Posición PIES PRIMERO (FFS), brazos abajo y cojín de soporte. Centra Y=-2 cm, Z=-48 cm (en FFS), tilt 0°. Técnica ósea: 120 kV, ~140 mAs, pitch 0.7–0.9.',
    patientProfile: {
      somatotype: 'standard',
      gender: 'F',
      hairColor: 0x92400e,
      skinColor: 0xf4c8a6,
      gownColor: 0x7dd3fc,
      hasIVLine: false,
    },
    contrast: {
      required: false,
      phase: 'none',
      flowMlS: 0,
      volumeMl: 0,
    },
    techTarget: { kV: 120, mAs: 140, pitch: 0.8, ctdiRef: 9.6, dlpRef: 250 },
    techRange: { kVMin: 100, kVMax: 120, mAsMin: 90, mAsMax: 200, pitchMin: 0.55, pitchMax: 1.0 },
    target: {
      orientation: 'FFS',
      arms: 'down',
      yCm: -2,
      zCm: -48,
      tiltDeg: 0,
      accessory: 'knee',
      lasersRequired: true,
    },
    tolerance: { yCm: 3, zCm: 6, tiltDeg: 3 },
    idealRange: [-60, -34],
    scoutCrop: { zMin: -74, zMax: -22, widthMm: 290 },
    planTarget: {
      sfovMin: 240,
      sfovMax: 320,
      fovMm: 200,
      fovRange: [170, 240],
      sliceMm: 1.0,
      sliceRange: [0.6, 2.0],
      scanMode: 'Helical',
      landmarks: [
        { zCm: -60, label: 'Tibia proximal' },
        { zCm: -48, label: 'Interlínea / Rótula' },
        { zCm: -34, label: 'Fémur distal' },
      ],
    },
    shiftTimeSec: 115,
  },
  {
    id: 'pediatrico',
    index: 7,
    title: 'TC Cráneo Pediátrico (ALARA)',
    patient: 'Mateo Silva, 7 años',
    urgency: 'Pediatría / TEC Leve',
    indication: 'Caída en bicicleta con vómitos. Descartar hematoma intracraneal aplicando protocolo pediátrico ALARA de baja dosis.',
    regionLabel: 'Cráneo Pediátrico (Fosa posterior a vértex)',
    landmarkLabel: 'Línea Orbitomeatal (OML) pediátrica y CAE',
    hintText: 'Paciente pediátrico (7 años): HFS, brazos abajo, cabezal craneal, Y=0 cm, Z=-50 cm, tilt +15° (protege cristalinos). ¡ALARA!: reduce a 80–100 kV y 80–130 mAs, sin contraste.',
    patientProfile: {
      somatotype: 'pediatric',
      gender: 'M',
      hairColor: 0x451a03,
      skinColor: 0xf7cca8,
      gownColor: 0x86efac,
      hasIVLine: false,
    },
    contrast: {
      required: false,
      phase: 'none',
      flowMlS: 0,
      volumeMl: 0,
    },
    techTarget: { kV: 100, mAs: 110, pitch: 0.75, ctdiRef: 11.0, dlpRef: 265 },
    techRange: { kVMin: 80, kVMax: 100, mAsMin: 60, mAsMax: 145, pitchMin: 0.6, pitchMax: 1.0 },
    target: {
      orientation: 'HFS',
      arms: 'down',
      yCm: 0,
      zCm: -50,
      tiltDeg: 15,
      accessory: 'headrest',
      lasersRequired: true,
    },
    tolerance: { yCm: 3, zCm: 8, tiltDeg: 4 },
    idealRange: [-62, -38],
    scoutViews: ['LAT'],
    scoutCrop: { zMin: -70, zMax: -28, widthMm: 250 },
    planTarget: {
      sfovMin: 240,
      sfovMax: 240,
      fovMm: 200,
      fovRange: [175, 230],
      sliceMm: 5.0,
      sliceRange: [2.5, 5.0],
      scanMode: 'Axial',
      landmarks: [
        { zCm: -60, label: 'Vértex' },
        { zCm: -50, label: 'Línea SOML' },
        { zCm: -40, label: 'Base cráneo' },
      ],
    },
    shiftTimeSec: 110,
  },
  {
    id: 'angio_aorta',
    index: 8,
    title: 'Angio-TC de Aorta Toracoabdominal',
    patient: 'Héctor Fuentes, 68 años',
    urgency: 'Código Aorta — Urgencia Vascular',
    indication: 'Dolor torácico desgarrante irradiado a dorso. Descartar disección aórtica aguda con bolo rápido de contraste IV arterial.',
    regionLabel: 'Aorta completa (Cayado aórtico a bifurcación ilíaca)',
    landmarkLabel: 'Línea medio-axilar (Y) y Horquilla esternal (Z)',
    hintText: 'HFS, BRAZOS ARRIBA y cojín bajo rodillas. Centra Y=0 cm, Z=-32 cm, tilt 0°. Activa Contraste IV fase ARTERIAL (≥4.0 mL/s), 100–120 kV, ~180 mAs y pitch rápido (1.1–1.4).',
    patientProfile: {
      somatotype: 'elderly',
      gender: 'M',
      hairColor: 0xcbd5e1,
      skinColor: 0xebc09a,
      gownColor: 0x7dd3fc,
      hasIVLine: true,
    },
    contrast: {
      required: true,
      phase: 'arterial',
      flowMlS: 4.5,
      volumeMl: 110,
    },
    techTarget: { kV: 100, mAs: 180, pitch: 1.25, ctdiRef: 9.0, dlpRef: 540 },
    techRange: { kVMin: 100, kVMax: 120, mAsMin: 130, mAsMax: 240, pitchMin: 1.0, pitchMax: 1.5 },
    target: {
      orientation: 'HFS',
      arms: 'up',
      yCm: 0,
      zCm: -32,
      tiltDeg: 0,
      accessory: 'knee',
      lasersRequired: true,
    },
    tolerance: { yCm: 3, zCm: 6, tiltDeg: 3 },
    idealRange: [-40, 20],
    scoutCrop: { zMin: -48, zMax: 36, widthMm: 480 },
    planTarget: {
      sfovMin: 400,
      sfovMax: 500,
      fovMm: 380,
      fovRange: [330, 440],
      sliceMm: 1.5,
      sliceRange: [0.8, 2.0],
      scanMode: 'Helical',
      landmarks: [
        { zCm: -36, label: 'Cayado aórtico' },
        { zCm: -14, label: 'Aorta diafragmática' },
        { zCm: 24, label: 'Bifurcación femoral' },
      ],
    },
    shiftTimeSec: 105,
  },
  {
    id: 'urotac',
    index: 9,
    title: 'Uro-TC en Prono (Litiasis UUV)',
    patient: 'Valentina Lagos, 36 años',
    urgency: 'Cólico Renal Agudo',
    indication: 'Sospecha de cálculo en unión ureterovesical (UUV). Adquisición en PRONO sin contraste para diferenciar lito impactado de lito libre en vejiga.',
    regionLabel: 'Vía Urinaria (Polos renales superiores a sínfisis púbica)',
    landmarkLabel: 'Línea medio-axilar (Y) y Reborde costal / Xifoides (Z)',
    hintText: '¡Posición PRONO (HFP)! Brazos arriba, sin accesorio. Centra Y=0 cm, Z=-12 cm, tilt 0°. Protocolo baja dosis sin contraste: 120 kV, ~120 mAs, pitch 1.1–1.3.',
    patientProfile: {
      somatotype: 'standard',
      gender: 'F',
      hairColor: 0x1c1917,
      skinColor: 0xf1c29b,
      gownColor: 0xa5f3fc,
      hasIVLine: false,
    },
    contrast: {
      required: false,
      phase: 'none',
      flowMlS: 0,
      volumeMl: 0,
    },
    techTarget: { kV: 120, mAs: 120, pitch: 1.2, ctdiRef: 7.5, dlpRef: 330 },
    techRange: { kVMin: 100, kVMax: 120, mAsMin: 80, mAsMax: 170, pitchMin: 0.95, pitchMax: 1.45 },
    target: {
      orientation: 'HFP',
      arms: 'up',
      yCm: 0,
      zCm: -12,
      tiltDeg: 0,
      accessory: 'none',
      lasersRequired: true,
    },
    tolerance: { yCm: 3, zCm: 6, tiltDeg: 3 },
    idealRange: [-20, 24],
    scoutCrop: { zMin: -34, zMax: 36, widthMm: 480 },
    planTarget: {
      sfovMin: 400,
      sfovMax: 500,
      fovMm: 380,
      fovRange: [330, 430],
      sliceMm: 1.5,
      sliceRange: [1.0, 3.0],
      scanMode: 'Helical',
      landmarks: [
        { zCm: -20, label: 'Polos renales sup.' },
        { zCm: 0, label: 'Uréteres medios' },
        { zCm: 24, label: 'Vejiga / Sínfisis' },
      ],
    },
    shiftTimeSec: 120,
  },
  {
    id: 'bariatrico',
    index: 10,
    title: 'TC Abdomen Bariátrico c/c IV',
    patient: 'Jorge Alarcón, 49 años (IMC 43)',
    urgency: 'Cirugía General / Abdomen Agudo',
    indication: 'Dolor abdominal y fiebre postoperatoria en paciente bariátrico. Requiere mayor penetración (kV/mAs) y contraste IV portal para evitar ruido cuántico.',
    regionLabel: 'Abdomen y Pelvis (Cúpulas diafragmáticas a sínfisis púbica)',
    landmarkLabel: 'Línea medio-axilar (Y) y Apéndice xifoides (Z)',
    hintText: 'Paciente bariátrico (IMC 43): HFS, BRAZOS ARRIBA y cojín bajo rodillas. Y=0 cm, Z=-14 cm, tilt 0°. ¡SUBE PENETRACIÓN!: 140 kV, 260–340 mAs, pitch 0.7–1.0 y Contraste IV fase PORTAL.',
    patientProfile: {
      somatotype: 'bariatric',
      gender: 'M',
      hairColor: 0x334155,
      skinColor: 0xe6b58f,
      gownColor: 0x67e8f9,
      hasIVLine: true,
    },
    contrast: {
      required: true,
      phase: 'portal',
      flowMlS: 3.5,
      volumeMl: 130,
    },
    techTarget: { kV: 140, mAs: 300, pitch: 0.85, ctdiRef: 38.0, dlpRef: 1750 },
    techRange: { kVMin: 120, kVMax: 140, mAsMin: 240, mAsMax: 360, pitchMin: 0.65, pitchMax: 1.1 },
    target: {
      orientation: 'HFS',
      arms: 'up',
      yCm: 0,
      zCm: -14,
      tiltDeg: 0,
      accessory: 'knee',
      lasersRequired: true,
    },
    tolerance: { yCm: 3, zCm: 6, tiltDeg: 3 },
    idealRange: [-22, 24],
    scoutCrop: { zMin: -34, zMax: 36, widthMm: 540 },
    planTarget: {
      sfovMin: 500,
      sfovMax: 500,
      fovMm: 460,
      fovRange: [410, 500],
      sliceMm: 3.0,
      sliceRange: [1.5, 5.0],
      scanMode: 'Helical',
      landmarks: [
        { zCm: -22, label: 'Cúpulas diafragmáticas' },
        { zCm: -14, label: 'Xifoides' },
        { zCm: 24, label: 'Sínfisis púbica' },
      ],
    },
    shiftTimeSec: 125,
  },
];

// Factores de conversión k (mSv / mGy·cm) según ICRP 103 / AAPM Report 96
const REGION_K_FACTOR = {
  craneo: 0.0021,
  senos: 0.0021,
  pediatrico: 0.0040,
  cervical: 0.0059,
  torax: 0.014,
  abdomen: 0.015,
  angio_aorta: 0.015,
  urotac: 0.015,
  bariatrico: 0.015,
  rodilla: 0.0004,
};

// CTDIvol base (mGy por 100 mAs a 120 kV, pitch 1.0): fantoma 16 cm (cabeza) vs 32 cm (cuerpo)
const REGION_BASE_CTDI = {
  craneo: 11.5,
  senos: 11.5,
  pediatrico: 11.5,
  cervical: 7.5,
  rodilla: 5.5,
  torax: 7.5,
  abdomen: 7.5,
  angio_aorta: 7.5,
  urotac: 7.5,
  bariatrico: 7.5,
};

const SOMATOTYPE_ATTENUATION = {
  pediatric: 0.58,
  elderly: 0.96,
  standard: 1.0,
  bariatric: 2.05,
};

const REGION_NOISE_WEIGHT = {
  craneo: 1.25,
  pediatrico: 1.25,
  torax: 0.78,
  senos: 0.78,
  urotac: 0.78,
  cervical: 1.0,
  rodilla: 0.9,
  abdomen: 1.0,
  angio_aorta: 0.95,
  bariatrico: 1.0,
};

/**
 * Calcula métricas dosimétricas realistas de TC (CTDIvol, DLP, mSv, tiempo de barrido, ruido y ALARA).
 */
export function computeDoseMetrics(state, clinicalCase) {
  const c = clinicalCase || CT_CASES[0];
  const s = state || createInitialSimState();

  const kV = Math.max(80, Math.min(140, Number(s.kV) || 120));
  const mAs = Math.max(40, Math.min(360, Number(s.mAs) || 160));
  const pitch = Math.max(0.5, Math.min(1.5, Number(s.pitch) || 1.0));

  const baseCtdi = REGION_BASE_CTDI[c.id] ?? 7.5;
  const kvFactor = Math.pow(kV / 120, 2.5);

  // Penalización física por posicionamiento subóptimo (AEC sobre-modula)
  const errY = Math.abs((s.tableYCm ?? 0) - (c.target?.yCm ?? 0));
  const offCenterMult = 1 + Math.max(0, errY - 2) * 0.025;
  const armsPenalty = (c.target?.arms === 'up' && s.arms !== 'up') ? 1.25 : 1.0;

  const ctdiVolRaw = baseCtdi * kvFactor * (mAs / 100) * (1 / pitch) * offCenterMult * armsPenalty;
  const scanLenCm = Math.max(8, Math.abs((s.rangeEnd ?? c.idealRange[1]) - (s.rangeStart ?? c.idealRange[0])));
  const dlpRaw = ctdiVolRaw * scanLenCm;

  const kFactor = REGION_K_FACTOR[c.id] ?? 0.014;
  const effectiveMSvRaw = dlpRaw * kFactor;

  // Escáner 64 cortes (colimación 4.0 cm, rotación 0.5 s => velocidad mesa = 8 * pitch cm/s)
  const scanTimeRaw = scanLenCm / (8.0 * pitch) + 0.8;

  // Índice de ruido cuántico (≈10 óptimo; >17.5 ruido cuántico severo)
  const somatotype = c.patientProfile?.somatotype || 'standard';
  const bodyAtten = SOMATOTYPE_ATTENUATION[somatotype] ?? 1.0;
  const regWeight = REGION_NOISE_WEIGHT[c.id] ?? 1.0;
  const armFluxFactor = (c.target?.arms === 'up' && s.arms !== 'up') ? 0.72 : 1.0;
  const photonFlux = Math.pow(kV / 120, 2.6) * (mAs / 150) * Math.pow(1 / pitch, 0.65) * armFluxFactor;
  const noiseRaw = 10.5 * (bodyAtten * regWeight) / Math.sqrt(Math.max(0.08, photonFlux));

  const ctdiVol = Math.round(ctdiVolRaw * 10) / 10;
  const dlp = Math.round(dlpRaw);
  const effectiveMSv = Math.round(effectiveMSvRaw * 100) / 100;
  const scanTimeSec = Math.round(scanTimeRaw * 10) / 10;
  const noiseIndex = Math.round(noiseRaw * 10) / 10;

  const ctdiRef = c.techTarget?.ctdiRef || 15;
  const dlpRef = c.techTarget?.dlpRef || 500;
  const ctdiRatio = ctdiVol / ctdiRef;
  const dlpRatio = dlp / dlpRef;

  let alaraStatus = 'ok';
  let alaraLabel = 'ALARA Óptimo — Balance dosis/imagen';

  if (ctdiRatio > 1.55 || dlpRatio > 1.65) {
    alaraStatus = 'danger';
    alaraLabel = somatotype === 'pediatric'
      ? 'ALARA Crítico — Sobreexposición pediátrica'
      : 'ALARA Crítico — Dosis excesiva';
  } else if (noiseIndex > 17.5) {
    alaraStatus = 'danger';
    alaraLabel = somatotype === 'bariatric'
      ? 'Subexposición bariátrica — Alto ruido cuántico'
      : 'Subexposición — Alto ruido cuántico';
  } else if (ctdiRatio > 1.28 || dlpRatio > 1.35) {
    alaraStatus = 'warn';
    alaraLabel = 'Dosis elevada — Ajustar kV/mAs o rango';
  } else if (noiseIndex > 15.0) {
    alaraStatus = 'warn';
    alaraLabel = 'Ruido moderado — Verificar penetración';
  }

  return {
    ctdiVol,
    dlp,
    effectiveMSv,
    scanTimeSec,
    noiseIndex,
    alaraStatus,
    alaraLabel,
  };
}

export function createInitialSimState() {
  return {
    orientation: 'HFS',
    arms: 'down',
    accessory: 'none',
    tableYCm: -8,     // empieza ligeramente descentrado para que el alumno lo ajuste
    tableZCm: 0,      // en el centro del torso
    tiltDeg: 0,
    lasersOn: false,
    zeroed: false,
    guidesVisible: false,
    scoutAcquired: false,
    rangeStart: -72,
    rangeEnd: -48,
    // Parámetros de planificación sobre Topograma (estilo consola Toshiba Aquilion)
    sfovMm: 400,
    fovMm: 290,
    fovCenterXMm: 0,
    fovCenterYMm: 0,
    sliceMm: 5.0,
    scanMode: 'Helical',
    planConfirmed: false,
    showScoutLandmarks: false,
    // Parámetros técnicos estándar de arranque (el tecnólogo debe adaptarlos a cada paciente/protocolo)
    kV: 120,
    mAs: 160,
    pitch: 1.0,
    contrastEnabled: false,
    contrastPhase: 'none',
    contrastFlow: 3.0,
  };
}

export function resetStateForCase(c) {
  const s = createInitialSimState();
  if (c && Array.isArray(c.idealRange)) {
    const zMin = c.scoutCrop?.zMin ?? -82;
    const zMax = c.scoutCrop?.zMax ?? 60;
    s.rangeStart = Math.max(zMin + 2, c.idealRange[0] - 6);
    s.rangeEnd = Math.min(zMax - 2, c.idealRange[1] + 6);
  }
  if (c?.planTarget) {
    const isSmallBody = (c.planTarget.fovMm || 260) <= 260;
    s.sfovMm = isSmallBody ? 320 : 400;
    s.fovMm = Math.min(s.sfovMm, (c.planTarget.fovMm || 260) + 30);
    s.sliceMm = 5.0;
    s.scanMode = c.planTarget.scanMode || 'Helical';
  }
  return s;
}
