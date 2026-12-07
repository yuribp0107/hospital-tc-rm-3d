// MedicalDatasets.js — Catálogo y mapeo geométrico de bases de datos médicas reales (TC y RM 3.0T)

export const MRI_LOCALIZER_META = {
  cols: 7,
  rows: 3,
  tileWidth: 192,
  tileHeight: 192,
  sliceCount: 21,
  sheets: {
    SAG: './assets/mri/localizer_sag_21.jpg',
    COR: './assets/mri/localizer_cor_21.jpg',
    AX: './assets/mri/localizer_ax_21.jpg',
  },
  source: 'ICBM 152 MNI (21 cortes reales 3D)',
  license: 'MNI Academic / Dominio público',
};

export const MRI_RESULT_ATLAS_META = {
  src: './assets/mri/results_atlas.jpg',
  cols: 4,
  rows: 7,
  tileWidth: 210,
  tileHeight: 210,
  seqColumns: {
    'T1 SE': 0,
    'T2 TSE': 1,
    'FLAIR': 2,
    'STIR': 3,
  },
  caseRows: {
    plan_01: 0,
    plan_02: 1,
    plan_03: 2,
    plan_04: 3,
    plan_05: 4,
    plan_06: 5,
    plan_07: 6,
  },
};

export const MRI_BODY_RESULT_ATLAS_META = {
  src: './assets/mri/results_body_atlas.jpg',
  cols: 4,
  rows: 6,
  tileWidth: 210,
  tileHeight: 210,
  seqColumns: {
    'T1 SE': 0,
    'T2 TSE': 1,
    'FLAIR': 2,
    'STIR': 3,
  },
  caseRows: {
    plan_08: 0,
    plan_09: 1,
    plan_10: 2,
    plan_11: 3,
    plan_12: 4,
    plan_13: 5,
  },
};

export const MRI_BODY2_RESULT_ATLAS_META = {
  src: './assets/mri/results_body2_atlas.jpg',
  cols: 4,
  rows: 6,
  tileWidth: 210,
  tileHeight: 210,
  seqColumns: {
    'T1 SE': 0,
    'T2 TSE': 1,
    'FLAIR': 2,
    'STIR': 3,
  },
  caseRows: {
    plan_14: 0,
    plan_15: 1,
    plan_16: 2,
    plan_17: 3,
    plan_18: 4,
    plan_19: 5,
  },
};

export const MRI_ANATOMY_DATASETS = {
  brain: {
    id: 'brain',
    label: 'ENCÉFALO',
    atlasKey: 'brain',
    sheets: MRI_LOCALIZER_META.sheets,
    localizerSource: 'ICBM 152 MNI (21 cortes reales 3D)',
    license: 'MNI Academic / CC BY-NC 4.0 / MIT',
    seqSources: {
      'T1 SE': { source: 'ICBM 152 (MNI)', license: 'MNI Academic' },
      'T2 TSE': { source: 'McCausland Center 3.0T', license: 'CC BY-NC 4.0' },
      'FLAIR': { source: 'NIH C-STAR Stroke Atlas', license: 'MIT' },
      'STIR': { source: 'McCausland 3.0T (STIR)', license: 'CC BY-NC 4.0' },
    },
  },
  knee: {
    id: 'knee',
    label: 'RODILLA',
    atlasKey: 'body',
    sheets: {
      SAG: './assets/mri/knee_sag_21.jpg',
      COR: './assets/mri/knee_cor_21.jpg',
      AX: './assets/mri/knee_ax_21.jpg',
    },
    localizerSource: 'Wikimedia Knee MRI case 0002 + T2/Baker (21 cortes)',
    license: 'CC BY-SA 3.0',
    seqSources: {
      'T1 SE': { source: 'Knee MRI case 0002 (T1 TSE)', license: 'CC BY-SA 3.0' },
      'T2 TSE': { source: 'Knee MRI case 0002 (T2 TSE)', license: 'CC BY-SA 3.0' },
      'FLAIR': { source: 'Knee MRI PD/T2 TSE', license: 'CC BY-SA 3.0' },
      'STIR': { source: 'Knee MRI Fat-Sat / PDW', license: 'CC BY-SA 3.0' },
    },
  },
  cervical: {
    id: 'cervical',
    label: 'COLUMNA CERVICAL',
    atlasKey: 'body',
    sheets: {
      SAG: './assets/mri/cervical_sag_21.jpg',
      COR: './assets/mri/cervical_cor_21.jpg',
      AX: './assets/mri/cervical_ax_21.jpg',
    },
    localizerSource: 'Cervical Spine MRI + Spinal Cord Toolbox (PAM50)',
    license: 'CC BY-SA 3.0 / MIT',
    seqSources: {
      'T1 SE': { source: 'Cervical Spine T1FSE', license: 'CC BY-SA 3.0' },
      'T2 TSE': { source: 'Cervical Spine T2frFSE + SCT', license: 'CC BY-SA 3.0 / MIT' },
      'FLAIR': { source: 'Cervical MRI Multi-Contraste', license: 'CC BY-SA 3.0' },
      'STIR': { source: 'Cervical Spine STIR', license: 'CC BY-SA 3.0' },
    },
  },
  shoulder: {
    id: 'shoulder',
    label: 'HOMBRO',
    atlasKey: 'body',
    sheets: {
      SAG: './assets/mri/shoulder_sag_21.jpg',
      COR: './assets/mri/shoulder_cor_21.jpg',
      AX: './assets/mri/shoulder_ax_21.jpg',
    },
    localizerSource: 'Wikimedia Shoulder MRI 115200/141806/144244',
    license: 'CC BY-SA 3.0',
    seqSources: {
      'T1 SE': { source: 'Shoulder MRI 115200 (T1)', license: 'CC BY-SA 3.0' },
      'T2 TSE': { source: 'Shoulder MRI 115200 (T2)', license: 'CC BY-SA 3.0' },
      'FLAIR': { source: 'Shoulder MRI 144425 (PD FS)', license: 'CC BY-SA 3.0' },
      'STIR': { source: 'Shoulder MRI 115200 (PD FS/STIR)', license: 'CC BY-SA 3.0' },
    },
  },
  abdomen: {
    id: 'abdomen',
    label: 'ABDOMEN / PELVIS',
    atlasKey: 'body',
    sheets: {
      SAG: './assets/mri/abdomen_sag_21.jpg',
      COR: './assets/mri/abdomen_cor_21.jpg',
      AX: './assets/mri/abdomen_ax_21.jpg',
    },
    localizerSource: 'Pelvic MRI T1/T2Prop + Mr 3T Abdomen + Ca T2 Sag',
    license: 'CC BY-SA 3.0 / CC BY 3.0',
    seqSources: {
      'T1 SE': { source: 'Pelvic MRI T1 TSE Coronal', license: 'CC BY-SA 3.0' },
      'T2 TSE': { source: 'Pelvic MRI T2 GRE/Prop', license: 'CC BY-SA 3.0' },
      'FLAIR': { source: 'Pelvic MRI T2 Axial', license: 'CC BY-SA 3.0' },
      'STIR': { source: 'Pelvic MRI T2 TSE Fat-Sat', license: 'CC BY-SA 3.0' },
    },
  },
  cardiac: {
    id: 'cardiac',
    label: 'CARDIO-RM',
    atlasKey: 'body',
    sheets: {
      SAG: './assets/mri/cardiac_sag_21.jpg',
      COR: './assets/mri/cardiac_cor_21.jpg',
      AX: './assets/mri/cardiac_ax_21.jpg',
    },
    localizerSource: 'Wikimedia Cardio-RM (4-CH cine, LVSA, SA, Sagittal)',
    license: 'CC BY-SA 4.0 / CC BY 3.0 / DP',
    seqSources: {
      'T1 SE': { source: 'Beating Heart Axial SSFP', license: 'Dominio público' },
      'T2 TSE': { source: 'Cardiac 4-CH Cine Normal', license: 'CC BY-SA 4.0' },
      'FLAIR': { source: 'Cardiac MRI Bionerd', license: 'CC BY-SA 3.0' },
      'STIR': { source: 'Cardiac LV Short Axis (LVSA)', license: 'CC BY-SA 4.0' },
    },
  },
  wrist: {
    id: 'wrist',
    label: 'MUÑECA / CARPO',
    atlasKey: 'body',
    sheets: {
      SAG: './assets/mri/wrist_sag_21.jpg',
      COR: './assets/mri/wrist_cor_21.jpg',
      AX: './assets/mri/wrist_ax_21.jpg',
    },
    localizerSource: 'Wrist MRI T1FSE/PD/STIR + RM Kienböck Coronal',
    license: 'CC BY-SA 3.0 / 4.0',
    seqSources: {
      'T1 SE': { source: 'RM Carpo Kienböck (T1 Coronal)', license: 'CC BY-SA 4.0' },
      'T2 TSE': { source: 'Wrist MRI PDfrFSE', license: 'CC BY-SA 3.0' },
      'FLAIR': { source: 'Wrist MRI T1FSE Axial', license: 'CC BY-SA 3.0' },
      'STIR': { source: 'Wrist MRI STIR', license: 'CC BY-SA 3.0' },
    },
  },
  lumbar: {
    id: 'lumbar',
    label: 'COLUMNA LUMBAR',
    atlasKey: 'body2',
    sheets: {
      SAG: './assets/mri/lumbar_sag_21.jpg',
      COR: './assets/mri/lumbar_cor_21.jpg',
      AX: './assets/mri/lumbar_ax_21.jpg',
    },
    localizerSource: 'Wikimedia Lumbar MRI T1FSE/T2/STIR + Ligamenta Flava T2 Ax',
    license: 'CC BY-SA 3.0',
    seqSources: {
      'T1 SE': { source: 'Lumbar MRI T1FSE Sagital', license: 'CC BY-SA 3.0' },
      'T2 TSE': { source: 'Lumbar MRI T2frFSE L1–S1', license: 'CC BY-SA 3.0' },
      'FLAIR': { source: 'Lumbar MRT T2 Axial Ligamenta', license: 'CC BY-SA 3.0' },
      'STIR': { source: 'Lumbar MRI STIR', license: 'CC BY-SA 3.0' },
    },
  },
  hip: {
    id: 'hip',
    label: 'CADERA',
    atlasKey: 'body2',
    sheets: {
      SAG: './assets/mri/hip_sag_21.jpg',
      COR: './assets/mri/hip_cor_21.jpg',
      AX: './assets/mri/hip_ax_21.jpg',
    },
    localizerSource: 'Wikimedia Pelvis MR Front + Pelvic MRI + NAVO/STIR Caderas',
    license: 'CC BY-SA 3.0 / CC BY 4.0',
    seqSources: {
      'T1 SE': { source: 'Hip MRI AVN Cabeza Femoral (T1)', license: 'CC BY 4.0' },
      'T2 TSE': { source: 'Pelvis MR Front Bilateral Caderas', license: 'CC BY-SA 3.0' },
      'FLAIR': { source: 'Pelvic MRI Axial Cabezas Femorales', license: 'CC BY-SA 3.0' },
      'STIR': { source: 'Hip MRI Transient Osteoporosis (STIR)', license: 'CC BY 4.0' },
    },
  },
  liver: {
    id: 'liver',
    label: 'ABDOMEN SUP. / HÍGADO',
    atlasKey: 'body2',
    sheets: {
      SAG: './assets/mri/liver_sag_21.jpg',
      COR: './assets/mri/liver_cor_21.jpg',
      AX: './assets/mri/liver_ax_21.jpg',
    },
    localizerSource: 'Wikimedia IPMN HBP T2/T1FS + MRCP Normalbefund',
    license: 'CC BY-SA 3.0 / CC BY-SA 4.0',
    seqSources: {
      'T1 SE': { source: 'IPMN Abdomen T1W Axial', license: 'CC BY-SA 3.0' },
      'T2 TSE': { source: 'IPMN Abdomen T2W Axial', license: 'CC BY-SA 3.0' },
      'FLAIR': { source: 'Colangio-RM Normalbefund (MRCP)', license: 'CC BY-SA 4.0' },
      'STIR': { source: 'IPMN Abdomen T1W Fat-Sat Coronal', license: 'CC BY-SA 3.0' },
    },
  },
  ankle: {
    id: 'ankle',
    label: 'TOBILLO / PIE',
    atlasKey: 'body2',
    sheets: {
      SAG: './assets/mri/ankle_sag_21.jpg',
      COR: './assets/mri/ankle_cor_21.jpg',
      AX: './assets/mri/ankle_ax_21.jpg',
    },
    localizerSource: 'Wikimedia MRT Fuß Normal + Edema T2 + Foot MRI SPIR',
    license: 'CC BY-SA 4.0 / CC BY-SA 3.0',
    seqSources: {
      'T1 SE': { source: 'Foot/Ankle MRI T1W', license: 'CC BY-SA 3.0' },
      'T2 TSE': { source: 'MRT Fuß Normal T2 Sagital', license: 'CC BY-SA 4.0' },
      'FLAIR': { source: 'Tobillo Edema Óseo T2 FS Sagital', license: 'CC BY-SA 4.0' },
      'STIR': { source: 'Foot/Ankle MRI SPIR Fat-Sat', license: 'CC BY-SA 3.0' },
    },
  },
  prostate: {
    id: 'prostate',
    label: 'PRÓSTATA / PELVIS',
    atlasKey: 'body2',
    sheets: {
      SAG: './assets/mri/prostate_sag_21.jpg',
      COR: './assets/mri/prostate_cor_21.jpg',
      AX: './assets/mri/prostate_ax_21.jpg',
    },
    localizerSource: 'Wikimedia Male Pelvic MRI T1FSE / T2frFSE / T2FSfrFSE',
    license: 'CC BY-SA 3.0',
    seqSources: {
      'T1 SE': { source: 'Male Pelvis T1FSE Axial', license: 'CC BY-SA 3.0' },
      'T2 TSE': { source: 'Prostate / Male Pelvis T2frFSE', license: 'CC BY-SA 3.0' },
      'FLAIR': { source: 'Pelvic T2 Axial Multiparamétrico', license: 'CC BY-SA 3.0' },
      'STIR': { source: 'Male Pelvis T2 Fat-Sat frFSE', license: 'CC BY-SA 3.0' },
    },
  },
  breast: {
    id: 'breast',
    label: 'MAMA 3.0T',
    atlasKey: 'body2',
    sheets: {
      SAG: './assets/mri/breast_sag_21.jpg',
      COR: './assets/mri/breast_cor_21.jpg',
      AX: './assets/mri/breast_ax_21.jpg',
    },
    localizerSource: 'Wikimedia Breast MRI T1W FSE ARC / T2W FSE / IDEAL',
    license: 'CC BY-SA 3.0',
    seqSources: {
      'T1 SE': { source: 'Breast MRI T1W FSE ARC', license: 'CC BY-SA 3.0' },
      'T2 TSE': { source: 'Breast MRI T2W FSE ARC', license: 'CC BY-SA 3.0' },
      'FLAIR': { source: 'Breast MRI 04 Multiparamétrica', license: 'CC BY-SA 3.0' },
      'STIR': { source: 'Breast MRI T2W IDEAL Fat-Sat', license: 'CC BY-SA 3.0' },
    },
  },
};

export const POSICOIL_REFERENCE_MAP = {
  mri_01: {
    anatomy: 'brain',
    planCaseId: 'plan_06',
    sequence: 'FLAIR',
    previewLabel: 'Encéfalo FLAIR · Código ACV',
    source: 'NIH C-STAR Stroke Atlas',
    license: 'MIT',
  },
  mri_02: {
    anatomy: 'knee',
    planCaseId: 'plan_08',
    sequence: 'STIR',
    previewLabel: 'Rodilla Der STIR · Lesión LCA / Menisco',
    source: 'Wikimedia Knee MRI case 0002 (N. Dilmen)',
    license: 'CC BY-SA 3.0',
  },
  mri_03: {
    anatomy: 'cardiac',
    planCaseId: 'plan_12',
    sequence: 'T2 TSE',
    previewLabel: 'Cardio-RM 4 Cámaras · Cine SSFP',
    source: 'Wikimedia 4-CH cine normal (Doregan)',
    license: 'CC BY-SA 4.0',
  },
  mri_04: {
    anatomy: 'shoulder',
    planCaseId: 'plan_10',
    sequence: 'STIR',
    previewLabel: 'Hombro Izq STIR · Supraespinoso',
    source: 'Wikimedia Shoulder MRI 115200 (N. Dilmen)',
    license: 'CC BY-SA 3.0',
  },
  mri_05: {
    anatomy: 'wrist',
    planCaseId: 'plan_13',
    sequence: 'T1 SE',
    previewLabel: 'Muñeca Der T1 SE · Escafoides / Carpo',
    source: 'RM Carpo Kienböck (Xie et al.)',
    license: 'CC BY-SA 4.0',
  },
  mri_06: {
    anatomy: 'abdomen',
    planCaseId: 'plan_11',
    sequence: 'T2 TSE',
    previewLabel: 'Abdomen / Pelvis T2 · Entero-RM',
    source: 'Wikimedia Pelvic MRI T1/T2 (N. Dilmen)',
    license: 'CC BY-SA 3.0',
  },
  mri_07: {
    anatomy: 'cervical',
    planCaseId: 'plan_09',
    sequence: 'T2 TSE',
    previewLabel: 'Columna Cervical T2 · Médula C1–T1',
    source: 'Wikimedia Cervical Spine + SCT PAM50',
    license: 'CC BY-SA 3.0 / MIT',
  },
  mri_08: {
    anatomy: 'wrist',
    planCaseId: 'plan_13',
    sequence: 'T1 SE',
    previewLabel: 'Artro-RM Carpo T1 · Fibrocartílago TFCC',
    source: 'RM Carpo Kienböck (Xie et al.)',
    license: 'CC BY-SA 4.0',
  },
  mri_09: {
    anatomy: 'lumbar',
    planCaseId: 'plan_14',
    sequence: 'T2 TSE',
    previewLabel: 'Columna Lumbar T2 · Raquis L1–S1',
    source: 'Wikimedia Lumbar MRI T1/T2 (N. Dilmen)',
    license: 'CC BY-SA 3.0',
  },
  mri_10: {
    anatomy: 'hip',
    planCaseId: 'plan_15',
    sequence: 'STIR',
    previewLabel: 'Cadera Bilateral STIR · Edema / NAVO',
    source: 'Wikimedia Hip MRI Transient Osteoporosis',
    license: 'CC BY 4.0',
  },
  mri_11: {
    anatomy: 'liver',
    planCaseId: 'plan_16',
    sequence: 'T2 TSE',
    previewLabel: 'Abdomen Sup. / Hígado T2 · Colangio-RM',
    source: 'Wikimedia IPMN & MRCP Normalbefund',
    license: 'CC BY-SA 3.0 / 4.0',
  },
  mri_12: {
    anatomy: 'ankle',
    planCaseId: 'plan_17',
    sequence: 'T2 TSE',
    previewLabel: 'Tobillo / Retropié T2 · Aquiles y Astrágalo',
    source: 'Wikimedia MRT des Fußes Normal',
    license: 'CC BY-SA 4.0',
  },
  mri_13: {
    anatomy: 'prostate',
    planCaseId: 'plan_18',
    sequence: 'T2 TSE',
    previewLabel: 'Próstata T2 TSE · Protocolo PI-RADS',
    source: 'Wikimedia Male Pelvic MRI (N. Dilmen)',
    license: 'CC BY-SA 3.0',
  },
  mri_14: {
    anatomy: 'breast',
    planCaseId: 'plan_19',
    sequence: 'STIR',
    previewLabel: 'Mama Bilateral STIR · IDEAL Fat-Sat',
    source: 'Wikimedia Breast MRI 3.0T (N. Dilmen)',
    license: 'CC BY-SA 3.0',
  },
};

export const CT_SCOUT_ASSETS = {
  'craneo:LAT': './assets/scouts/craneo_lat.png',
  'torax:LAT': './assets/scouts/torax_lat.png',
  'torax:AP': './assets/scouts/torax_ap.png',
  'abdomen:LAT': './assets/scouts/abdomen_lat.jpg',
  'abdomen:AP': './assets/scouts/abdomen_ap.jpg',
  'cervical:LAT': './assets/scouts/cervical_lat.jpg',
  'cervical:AP': './assets/scouts/cervical_ap.jpg',
  'senos:LAT': './assets/scouts/senos_lat.jpg',
  'senos:AP': './assets/scouts/senos_ap.jpg',
  'rodilla:LAT': './assets/scouts/rodilla_lat.jpg',
  'rodilla:AP': './assets/scouts/rodilla_ap.jpg',
  'pediatrico:LAT': './assets/scouts/pediatrico_lat.jpg',
  'angio_aorta:LAT': './assets/scouts/angio_aorta_lat.jpg',
  'angio_aorta:AP': './assets/scouts/angio_aorta_ap.jpg',
  'urotac:LAT': './assets/scouts/urotac_lat.jpg',
  'urotac:AP': './assets/scouts/urotac_ap.jpg',
  'bariatrico:LAT': './assets/scouts/bariatrico_lat.jpg',
  'bariatrico:AP': './assets/scouts/bariatrico_ap.jpg',
};

export const CT_AXIAL_ASSETS = {
  craneo: './assets/ct/axial_craneo.jpg',
  torax: './assets/ct/axial_torax.jpg',
  abdomen: './assets/ct/axial_abdomen.jpg',
  cervical: './assets/ct/axial_cervical.jpg',
  senos: './assets/ct/axial_senos.jpg',
  rodilla: './assets/ct/axial_rodilla.jpg',
  pediatrico: './assets/ct/axial_pediatrico.jpg',
  angio_aorta: './assets/ct/axial_angio_aorta.jpg',
  urotac: './assets/ct/axial_urotac.jpg',
  bariatrico: './assets/ct/axial_bariatrico.jpg',
};

const CT_PROVENANCE = {
  craneo: {
    badge: 'Base real · Wikimedia CC0 + Topograma',
    source: 'Wikimedia Commons Brain CT (M. Häggström) + Topograma clínico',
    license: 'CC0 1.0 / Abierto educativo',
    axialLabel: 'Axial Cráneo Basal (CC0)',
  },
  torax: {
    badge: 'Base real · Wikimedia CC BY-SA + Topograma',
    source: 'Wikimedia Commons Thorax B70f (Lung) + Topograma clínico',
    license: 'CC BY-SA 4.0 / Abierto educativo',
    axialLabel: 'Axial Tórax Pulmón B70f',
  },
  abdomen: {
    badge: 'Base real · Wikimedia CC0 + DRR 3D Slicer',
    source: 'Wikimedia Commons Abdomen-Pelvis CT (CC0) + DRR CT_Abdo (3D Slicer)',
    license: 'CC0 1.0 / 3D Slicer Open Data',
    axialLabel: 'Axial Abdomen C/C (CC0)',
  },
  cervical: {
    badge: 'Base real · Wikimedia CC0 / Dominio Público',
    source: 'Wikimedia Commons Cervical Vertebrae CT + Rx Cervical Lateral/AP',
    license: 'CC0 1.0 / Dominio Público',
    axialLabel: 'Axial Columna Cervical (CC0)',
  },
  senos: {
    badge: 'Base real · Philips CT Head + DRR 3D',
    source: 'Philips Medical Head CT Volumen 3D (NiiVue)',
    license: 'Abierto educativo (NiiVue)',
    axialLabel: 'Axial Senos Paranasales (Óseo)',
  },
  rodilla: {
    badge: 'Base real · Photon-Counting CT CC0 + Rx',
    source: 'Wikimedia Commons Knee Photon-Counting CT + Rx Rodilla CC0',
    license: 'CC0 1.0',
    axialLabel: 'Axial Rodilla Photon-Counting (CC0)',
  },
  pediatrico: {
    badge: 'Base real · Wikimedia CC0 + DRR Philips',
    source: 'Wikimedia Commons Brain CT (CC0) + DRR Lateral CT_Philips',
    license: 'CC0 1.0 / Abierto educativo',
    axialLabel: 'Axial Cráneo Estándar (CC0)',
  },
  angio_aorta: {
    badge: 'Base real · 3D Slicer Contrast CT (DRR + Axial)',
    source: '3D Slicer Contrast CT Chest-Abdomen (NiiVue)',
    license: '3D Slicer Open Data',
    axialLabel: 'Axial Angio Aorta Torácica C/C',
  },
  urotac: {
    badge: 'Base real · 3D Slicer Renal CT (DRR + Axial)',
    source: '3D Slicer Contrast Renal-Abdomen CT (NiiVue)',
    license: '3D Slicer Open Data',
    axialLabel: 'Axial Renal Bilateral C/C',
  },
  bariatrico: {
    badge: 'Base real · 3D Slicer Abdomen CT (DRR + Axial)',
    source: '3D Slicer Abdomen CT Volumen 3D (NiiVue)',
    license: '3D Slicer Open Data',
    axialLabel: 'Axial Abdomen FOV Amplio',
  },
};

const CASE_ANATOMY_BY_ID = {
  plan_08: 'knee',
  plan_09: 'cervical',
  plan_10: 'shoulder',
  plan_11: 'abdomen',
  plan_12: 'cardiac',
  plan_13: 'wrist',
  plan_14: 'lumbar',
  plan_15: 'hip',
  plan_16: 'liver',
  plan_17: 'ankle',
  plan_18: 'prostate',
  plan_19: 'breast',
};

export const DATASET_ATTRIBUTIONS = [
  {
    modality: 'RM 3.0T',
    name: 'ICBM 152 (MNI152)',
    usage: 'Localizadores cerebrales 3D (SAG/COR/AX × 21 cortes) y cortes T1 SE',
    license: 'MNI Academic / Dominio público',
    url: 'https://github.com/niivue/niivue-demo-images',
  },
  {
    modality: 'RM 3.0T',
    name: 'McCausland Center 3.0T (C. Rorden)',
    usage: 'Volumen cerebral 3.0T de alta resolución para cortes T2 TSE y STIR',
    license: 'CC BY-NC 4.0',
    url: 'https://github.com/niivue/niivue-demo-images',
  },
  {
    modality: 'RM 3.0T',
    name: 'NIH C-STAR Stroke Atlas',
    usage: 'Volumen cerebral con lesión vascular crónica para secuencia FLAIR',
    license: 'MIT',
    url: 'https://github.com/neurolabusc/VolumeRenderingData',
  },
  {
    modality: 'RM 3.0T',
    name: 'Wikimedia Body MRI (N. Dilmen, Hellerhoff, T. Vendiš, Xie et al.)',
    usage: 'Pilas de Rodilla, Columna Cervical/Lumbar, Hombro, Abdomen/Pelvis, Próstata, Tobillo/Pie, Muñeca y Mama',
    license: 'CC BY-SA 3.0 / 4.0 / CC BY 3.0',
    url: 'https://commons.wikimedia.org',
  },
  {
    modality: 'RM 3.0T',
    name: 'Wikimedia IPMN, MRCP & MSK 3.0T',
    usage: 'Colangio-RM (MRCP Normalbefund), IPMN Hepatobiliopancreático, Cadera (NAVO/STIR) y Tobillo Edema T2',
    license: 'CC BY 4.0 / CC BY-SA 4.0 / CC BY-SA 3.0',
    url: 'https://commons.wikimedia.org',
  },
  {
    modality: 'RM 3.0T',
    name: 'Spinal Cord Toolbox (PAM50 / t2s · NeuroPoly Lab)',
    usage: 'Cortes coronales y axiales multipunto de médula cervical',
    license: 'MIT',
    url: 'https://github.com/spinalcordtoolbox/sct_testing_data',
  },
  {
    modality: 'RM 3.0T',
    name: 'Wikimedia Cardio-RM (Doregan, G.D. Clarke, Bionerd)',
    usage: 'Cine cardíaco normal 4 cámaras, eje corto LVSA, SSFP axial y sagital',
    license: 'CC BY-SA 4.0 / CC BY 3.0 / Dominio público',
    url: 'https://commons.wikimedia.org',
  },
  {
    modality: 'TC',
    name: '3D Slicer & Philips Medical CT (NiiVue)',
    usage: 'Topogramas DRR y cortes axiales volumétricos (Senos, Aorta, UroTAC, Bariátrico)',
    license: '3D Slicer Open Data / Educativo',
    url: 'https://github.com/niivue/niivue-demo-images',
  },
  {
    modality: 'TC',
    name: 'Wikimedia Commons Medical Radiology',
    usage: 'Cortes TC axiales (Cráneo, Tórax, Abdomen, Cervical, Rodilla Photon-Counting) y Rx',
    license: 'CC0 1.0 / CC BY-SA 4.0 / Dominio público',
    url: 'https://commons.wikimedia.org',
  },
];

export function getMRILocalizerFrameRect(sliceIdx) {
  const parsed = sliceIdx === undefined || sliceIdx === null || sliceIdx === '' ? NaN : Number(sliceIdx);
  const base = Number.isFinite(parsed) ? parsed : 11;
  const clamped = Math.max(1, Math.min(MRI_LOCALIZER_META.sliceCount, Math.round(base)));
  const index = clamped - 1;
  const col = index % MRI_LOCALIZER_META.cols;
  const row = Math.floor(index / MRI_LOCALIZER_META.cols);
  return {
    sx: col * MRI_LOCALIZER_META.tileWidth,
    sy: row * MRI_LOCALIZER_META.tileHeight,
    sw: MRI_LOCALIZER_META.tileWidth,
    sh: MRI_LOCALIZER_META.tileHeight,
    index,
    sliceNumber: clamped,
  };
}

export function getMRIResultFrameRect(caseId, sequenceName = 'T2 TSE') {
  const isBody2 = Object.prototype.hasOwnProperty.call(MRI_BODY2_RESULT_ATLAS_META.caseRows, caseId);
  const isBody = !isBody2 && Object.prototype.hasOwnProperty.call(MRI_BODY_RESULT_ATLAS_META.caseRows, caseId);
  const meta = isBody2 ? MRI_BODY2_RESULT_ATLAS_META : isBody ? MRI_BODY_RESULT_ATLAS_META : MRI_RESULT_ATLAS_META;
  const atlasKey = isBody2 ? 'body2' : isBody ? 'body' : 'brain';
  const row = Object.prototype.hasOwnProperty.call(meta.caseRows, caseId)
    ? meta.caseRows[caseId]
    : 0;
  const col = Object.prototype.hasOwnProperty.call(meta.seqColumns, sequenceName)
    ? meta.seqColumns[sequenceName]
    : 1;
  return {
    sx: col * meta.tileWidth,
    sy: row * meta.tileHeight,
    sw: meta.tileWidth,
    sh: meta.tileHeight,
    row,
    col,
    atlasKey,
  };
}

export function getCTDatasetInfo(caseId) {
  const entry = CT_PROVENANCE[caseId];
  if (entry) return { caseId, ...entry };
  return {
    caseId,
    badge: 'Base real · Open CT',
    source: 'Open Medical Imaging Repository',
    license: 'Open Data',
    axialLabel: 'Axial TC Real',
  };
}

export function getMRIDatasetInfo(planCase, sequenceName = 'T2 TSE') {
  const caseId = typeof planCase === 'string' ? planCase : (planCase?.id || 'plan_01');
  const rawAnat = (typeof planCase === 'object' ? planCase?.anatomy : null) || CASE_ANATOMY_BY_ID[caseId] || 'brain';
  const anatomy = MRI_ANATOMY_DATASETS[rawAnat] ? rawAnat : 'brain';
  const anatMeta = MRI_ANATOMY_DATASETS[anatomy];
  const seq = sequenceName || (typeof planCase === 'object' ? (planCase?.sequenceType || planCase?.targetSeq) : null) || 'T2 TSE';
  const seqMeta = anatMeta.seqSources?.[seq] || anatMeta.seqSources?.['T2 TSE'] || {
    source: anatMeta.localizerSource,
    license: anatMeta.license,
  };
  const prefix = anatomy === 'brain' ? 'MNI152' : anatMeta.label;
  return {
    caseId,
    anatomy,
    anatomyLabel: anatMeta.label,
    sequence: seq,
    badge: `Base real · ${prefix} + ${seqMeta.source}`,
    localizerSource: anatMeta.localizerSource,
    resultSource: seqMeta.source,
    license: seqMeta.license,
  };
}

export function getPosiCoilReferenceInfo(mriCaseId) {
  const entry = POSICOIL_REFERENCE_MAP[mriCaseId] || POSICOIL_REFERENCE_MAP.mri_01;
  const anatMeta = MRI_ANATOMY_DATASETS[entry.anatomy] || MRI_ANATOMY_DATASETS.brain;
  return {
    mriCaseId: POSICOIL_REFERENCE_MAP[mriCaseId] ? mriCaseId : 'mri_01',
    ...entry,
    anatomyLabel: anatMeta.label,
    rect: getMRIResultFrameRect(entry.planCaseId, entry.sequence),
  };
}
