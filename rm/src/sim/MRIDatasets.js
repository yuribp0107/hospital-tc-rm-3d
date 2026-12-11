// MRIDatasets.js — Catálogo y mapeo geométrico de bases de datos médicas reales de Resonancia Magnética 3.0T

export const MRI_LOCALIZER_META = {
  cols: 7,
  rows: 3,
  tileWidth: 192,
  tileHeight: 192,
  sliceCount: 21,
  sheets: {
    SAG: './assets/localizer_sag_21.jpg',
    COR: './assets/localizer_cor_21.jpg',
    AX: './assets/localizer_ax_21.jpg',
  },
  source: 'ICBM 152 MNI (21 cortes reales 3D)',
  license: 'MNI Academic / Dominio público',
};

export const MRI_RESULT_ATLAS_META = {
  src: './assets/results_atlas.jpg',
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
  src: './assets/results_body_atlas.jpg',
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
  src: './assets/results_body2_atlas.jpg',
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

export const MRI_VOLUME_CATALOG = {
  brain: {
    nx: 138,
    ny: 188,
    nz: 139,
    voxelMm: 1.2,
    originRas: [-83.12, -118.12, -77.12],
    cols: 14,
    rows: 10,
    localizerFovMm: 260,
    localizerStepMm: 6,
    nativeContrast: 'DUAL',
    source: 'McCausland Center 3.0T (Chris T1/T2 MPR 3D)',
    license: 'CC BY-NC 4.0',
    volumes: {
      t1: {
        src: './assets/volumes/chris_t1_mosaic.jpg',
        label: 'McCausland 3.0T Chris T1 MPR',
      },
      t2: {
        src: './assets/volumes/chris_t2_mosaic.jpg',
        label: 'McCausland 3.0T Chris T2 MPR',
      },
    },
  },
  knee: {
    nx: 96,
    ny: 180,
    nz: 180,
    voxelMm: 1.0,
    originRas: [-47.5, -89.5, -89.5],
    cols: 15,
    rows: 12,
    localizerFovMm: 230,
    localizerStepMm: 4.5,
    nativeContrast: 'STIR',
    source: 'TotalSegmentator MRI v3.0.0 (s0475 · GE SIGNA Pioneer 3.0T 3D GRE)',
    license: 'CC BY 4.0',
    volumes: {
      primary: {
        src: './assets/volumes/knee_s0475_mosaic.jpg',
        label: 'TotalSegmentator 3.0T Rodilla s0475 MPR 3D',
      },
    },
  },
  cervical: {
    nx: 150,
    ny: 150,
    nz: 145,
    voxelMm: 1.2,
    originRas: [-89.4, -89.4, -86.4],
    cols: 13,
    rows: 12,
    localizerFovMm: 260,
    localizerStepMm: 6.0,
    nativeContrast: 'T2',
    source: 'TotalSegmentator MRI v3.0.0 (s0506 · GE SIGNA Pioneer 3.0T 3D T2)',
    license: 'CC BY 4.0',
    volumes: {
      primary: {
        src: './assets/volumes/cervical_s0506_mosaic.jpg',
        label: 'TotalSegmentator 3.0T Cervical s0506 T2 MPR 3D',
      },
    },
  },
  wrist: {
    nx: 156,
    ny: 70,
    nz: 166,
    voxelMm: 0.6,
    originRas: [-46.5, -20.7, -49.5],
    cols: 12,
    rows: 14,
    localizerFovMm: 160,
    localizerStepMm: 2.0,
    nativeContrast: 'T1',
    source: 'TotalSegmentator MRI v3.0.0 (s0461 · Siemens Skyra 3.0T 0.4mm GRE)',
    license: 'CC BY 4.0',
    volumes: {
      primary: {
        src: './assets/volumes/wrist_s0461_mosaic.jpg',
        label: 'TotalSegmentator 3.0T Muñeca s0461 MPR 3D',
      },
    },
  },
  lumbar: {
    nx: 78,
    ny: 172,
    nz: 214,
    voxelMm: 1.4,
    originRas: [-53.9, -119.7, -149.1],
    cols: 20,
    rows: 11,
    localizerFovMm: 280,
    localizerStepMm: 5.0,
    nativeContrast: 'T2',
    source: 'SPIDER Lumbar Spine MRI (107_t2_SPACE · 3D T2 SPACE)',
    license: 'CC BY 4.0',
    volumes: {
      primary: {
        src: './assets/volumes/lumbar_spider107_mosaic.jpg',
        label: 'SPIDER Lumbar 107 T2 SPACE MPR 3D',
      },
    },
  },
  hip: {
    nx: 180,
    ny: 64,
    nz: 194,
    voxelMm: 1.6,
    originRas: [-143.2, -50.4, -154.4],
    cols: 10,
    rows: 20,
    localizerFovMm: 300,
    localizerStepMm: 4.5,
    nativeContrast: 'GRE',
    source: 'TotalSegmentator MRI v3.0.0 (s0699 · Siemens Skyra 3.0T 3D GRE)',
    license: 'CC BY 4.0',
    volumes: {
      primary: {
        src: './assets/volumes/hip_s0699_mosaic.jpg',
        label: 'TotalSegmentator 3.0T Cadera Bilateral s0699 MPR 3D',
      },
    },
  },
};

export const MRI_BRAIN_VOLUMES = MRI_VOLUME_CATALOG.brain;

export function getMRIVolumeMeta(anatomy = 'brain') {
  return MRI_VOLUME_CATALOG[anatomy] || null;
}

export const MRI_ANATOMY_DATASETS = {
  brain: {
    id: 'brain',
    label: 'ENCÉFALO',
    atlasKey: 'brain',
    sheets: MRI_LOCALIZER_META.sheets,
    localizerSource: 'McCausland 3.0T Chris MPR 3D (respaldo ICBM 152)',
    license: 'CC BY-NC 4.0',
    seqSources: {
      'T1 SE': { source: 'McCausland 3.0T (Chris T1 MPR)', license: 'CC BY-NC 4.0' },
      'T2 TSE': { source: 'McCausland 3.0T (Chris T2 MPR)', license: 'CC BY-NC 4.0' },
      'FLAIR': { source: 'McCausland 3.0T (Chris FLAIR MPR)', license: 'CC BY-NC 4.0' },
      'STIR': { source: 'McCausland 3.0T (Chris STIR MPR)', license: 'CC BY-NC 4.0' },
    },
  },
  knee: {
    id: 'knee',
    label: 'RODILLA',
    atlasKey: 'body',
    sheets: {
      SAG: './assets/knee_sag_21.jpg',
      COR: './assets/knee_cor_21.jpg',
      AX: './assets/knee_ax_21.jpg',
    },
    localizerSource: 'TotalSegmentator MRI v3.0.0 s0475 MPR 3D (respaldo Wikimedia JPG)',
    license: 'CC BY 4.0',
    seqSources: {
      'T1 SE': { source: 'TotalSegmentator 3.0T (Rodilla s0475 T1 MPR)', license: 'CC BY 4.0' },
      'T2 TSE': { source: 'TotalSegmentator 3.0T (Rodilla s0475 T2 MPR)', license: 'CC BY 4.0' },
      'FLAIR': { source: 'TotalSegmentator 3.0T (Rodilla s0475 FLAIR MPR)', license: 'CC BY 4.0' },
      'STIR': { source: 'TotalSegmentator 3.0T (Rodilla s0475 3D STIR/GRE MPR)', license: 'CC BY 4.0' },
    },
  },
  cervical: {
    id: 'cervical',
    label: 'COLUMNA CERVICAL',
    atlasKey: 'body',
    sheets: {
      SAG: './assets/cervical_sag_21.jpg',
      COR: './assets/cervical_cor_21.jpg',
      AX: './assets/cervical_ax_21.jpg',
    },
    localizerSource: 'TotalSegmentator MRI v3.0.0 s0506 T2 MPR 3D (respaldo JPG)',
    license: 'CC BY 4.0',
    seqSources: {
      'T1 SE': { source: 'TotalSegmentator 3.0T (Cervical s0506 T1 MPR)', license: 'CC BY 4.0' },
      'T2 TSE': { source: 'TotalSegmentator 3.0T (Cervical s0506 3D T2 MPR)', license: 'CC BY 4.0' },
      'FLAIR': { source: 'TotalSegmentator 3.0T (Cervical s0506 FLAIR MPR)', license: 'CC BY 4.0' },
      'STIR': { source: 'TotalSegmentator 3.0T (Cervical s0506 STIR MPR)', license: 'CC BY 4.0' },
    },
  },
  shoulder: {
    id: 'shoulder',
    label: 'HOMBRO',
    atlasKey: 'body',
    sheets: {
      SAG: './assets/shoulder_sag_21.jpg',
      COR: './assets/shoulder_cor_21.jpg',
      AX: './assets/shoulder_ax_21.jpg',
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
      SAG: './assets/abdomen_sag_21.jpg',
      COR: './assets/abdomen_cor_21.jpg',
      AX: './assets/abdomen_ax_21.jpg',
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
      SAG: './assets/cardiac_sag_21.jpg',
      COR: './assets/cardiac_cor_21.jpg',
      AX: './assets/cardiac_ax_21.jpg',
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
      SAG: './assets/wrist_sag_21.jpg',
      COR: './assets/wrist_cor_21.jpg',
      AX: './assets/wrist_ax_21.jpg',
    },
    localizerSource: 'TotalSegmentator MRI v3.0.0 s0461 0.4mm MPR 3D (respaldo JPG)',
    license: 'CC BY 4.0',
    seqSources: {
      'T1 SE': { source: 'TotalSegmentator 3.0T (Muñeca s0461 3D GRE T1)', license: 'CC BY 4.0' },
      'T2 TSE': { source: 'TotalSegmentator 3.0T (Muñeca s0461 T2 MPR)', license: 'CC BY 4.0' },
      'FLAIR': { source: 'TotalSegmentator 3.0T (Muñeca s0461 FLAIR MPR)', license: 'CC BY 4.0' },
      'STIR': { source: 'TotalSegmentator 3.0T (Muñeca s0461 STIR MPR)', license: 'CC BY 4.0' },
    },
  },
  lumbar: {
    id: 'lumbar',
    label: 'COLUMNA LUMBAR',
    atlasKey: 'body2',
    sheets: {
      SAG: './assets/lumbar_sag_21.jpg',
      COR: './assets/lumbar_cor_21.jpg',
      AX: './assets/lumbar_ax_21.jpg',
    },
    localizerSource: 'SPIDER Lumbar Spine 107 T2 SPACE MPR 3D (respaldo JPG)',
    license: 'CC BY 4.0',
    seqSources: {
      'T1 SE': { source: 'SPIDER Lumbar 107 (T1 MPR)', license: 'CC BY 4.0' },
      'T2 TSE': { source: 'SPIDER 1.5T (Lumbar 107 3D T2 SPACE MPR)', license: 'CC BY 4.0' },
      'FLAIR': { source: 'SPIDER Lumbar 107 (FLAIR MPR)', license: 'CC BY 4.0' },
      'STIR': { source: 'SPIDER Lumbar 107 (STIR MPR)', license: 'CC BY 4.0' },
    },
  },
  hip: {
    id: 'hip',
    label: 'CADERA',
    atlasKey: 'body2',
    sheets: {
      SAG: './assets/hip_sag_21.jpg',
      COR: './assets/hip_cor_21.jpg',
      AX: './assets/hip_ax_21.jpg',
    },
    localizerSource: 'TotalSegmentator MRI v3.0.0 s0699 3D MPR (respaldo JPG)',
    license: 'CC BY 4.0',
    seqSources: {
      'T1 SE': { source: 'TotalSegmentator 3.0T (Cadera s0699 T1 MPR)', license: 'CC BY 4.0' },
      'T2 TSE': { source: 'TotalSegmentator 3.0T (Cadera s0699 T2 MPR)', license: 'CC BY 4.0' },
      'FLAIR': { source: 'TotalSegmentator 3.0T (Cadera s0699 FLAIR MPR)', license: 'CC BY 4.0' },
      'STIR': { source: 'TotalSegmentator 3.0T (Cadera s0699 3D STIR/GRE MPR)', license: 'CC BY 4.0' },
    },
  },
  liver: {
    id: 'liver',
    label: 'ABDOMEN SUP. / HÍGADO',
    atlasKey: 'body2',
    sheets: {
      SAG: './assets/liver_sag_21.jpg',
      COR: './assets/liver_cor_21.jpg',
      AX: './assets/liver_ax_21.jpg',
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
      SAG: './assets/ankle_sag_21.jpg',
      COR: './assets/ankle_cor_21.jpg',
      AX: './assets/ankle_ax_21.jpg',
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
      SAG: './assets/prostate_sag_21.jpg',
      COR: './assets/prostate_cor_21.jpg',
      AX: './assets/prostate_ax_21.jpg',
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
      SAG: './assets/breast_sag_21.jpg',
      COR: './assets/breast_cor_21.jpg',
      AX: './assets/breast_ax_21.jpg',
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

export const MRI_ATTRIBUTIONS = [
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
    modality: 'RM 3.0T',
    name: 'TotalSegmentator MRI v3.0.0 (Wasserthal et al. · Univ. Hospital Basel)',
    usage: 'Volúmenes 3D isotrópicos de Rodilla (s0475), Columna Cervical (s0506), Muñeca (s0461) y Cadera Bilateral (s0699) para MPR oblicuo en vivo',
    license: 'CC BY 4.0',
    url: 'https://doi.org/10.5281/zenodo.22688334',
  },
  {
    modality: 'RM 1.5T',
    name: 'SPIDER Lumbar Spine MRI (van der Graaf et al. · Radboudumc)',
    usage: 'Volumen 3D T2 SPACE de Columna Lumbar L1–S1 (107_t2_SPACE) para MPR oblicuo en vivo',
    license: 'CC BY 4.0',
    url: 'https://doi.org/10.5281/zenodo.10159290',
  },
];

export const DATASET_ATTRIBUTIONS = MRI_ATTRIBUTIONS;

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
  const prefix = anatomy === 'brain'
    ? 'Chris 3.0T'
    : MRI_VOLUME_CATALOG[anatomy]
      ? `MPR 3D · ${anatMeta.label}`
      : anatMeta.label;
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
