// CTDatasets.js — Catálogo y proveniencia de bases de datos médicas reales para Tomografía Computarizada (TC)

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

export const CT_PROVENANCE = {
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

export const CT_ATTRIBUTIONS = [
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

export const DATASET_ATTRIBUTIONS = CT_ATTRIBUTIONS;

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
