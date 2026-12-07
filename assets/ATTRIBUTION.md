# Atribución de Bases de Datos Médicas Abiertas

Todas las imágenes diagnósticas incluidas en `assets/` provienen de bases de datos médicas de acceso abierto y han sido preprocesadas en resolución web y orientación radiológica estándar (**RAS**: derecha del paciente a la izquierda del visor, anterior arriba en cortes axiales; nariz hacia la izquierda y vértex arriba en sagital).

## Resonancia Magnética 3.0T (`assets/mri/`)

| Archivo | Fuente / Base de datos | Contribución / Uso en el simulador | Licencia | Autor / Proyecto | URL de referencia |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `localizer_sag_21.jpg` | ICBM 152 Nonlinear Symmetric MNI152 (vía NiiVue) | Pila volumétrica localizadora Sagital (21 cortes, `7×3`) | Dominio público / MNI Academic | Montreal Neurological Institute (McConnell Brain Imaging Centre) | https://github.com/niivue/niivue-demo-images |
| `localizer_cor_21.jpg` | ICBM 152 Nonlinear Symmetric MNI152 (vía NiiVue) | Pila volumétrica localizadora Coronal (21 cortes, `7×3`) | Dominio público / MNI Academic | Montreal Neurological Institute (McConnell Brain Imaging Centre) | https://github.com/niivue/niivue-demo-images |
| `localizer_ax_21.jpg` | ICBM 152 Nonlinear Symmetric MNI152 (vía NiiVue) | Pila volumétrica localizadora Axial (21 cortes, `7×3`) | Dominio público / MNI Academic | Montreal Neurological Institute (McConnell Brain Imaging Centre) | https://github.com/niivue/niivue-demo-images |
| `results_atlas.jpg` | ICBM 152 (`T1 SE`), McCausland Center 3.0T (`T2 TSE` / `STIR`), NIH C-STAR Stroke Atlas (`FLAIR`) | Atlas oblicuo multi-secuencia (`4×7`) para los 7 protocolos clínicos (`plan_01`..`plan_07`) | MNI / CC BY-NC 4.0 / MIT | MNI, Chris Rorden (McCausland Center), NIH C-STAR (`neurolabusc/VolumeRenderingData`) | https://github.com/neurolabusc/VolumeRenderingData |

---

## Tomografía Computarizada — Cortes Axiales (`assets/ct/`)

| Archivo | Caso clínico | Fuente / Base de datos | Licencia | Autor / Proyecto | URL de referencia |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `axial_craneo.jpg` | `craneo` | Wikimedia Commons — *CT of a normal brain, axial 26* | CC0 1.0 | Mikael Häggström | https://commons.wikimedia.org/wiki/File:CT_of_a_normal_brain,_axial_26.png |
| `axial_pediatrico.jpg` | `pediatrico` | Wikimedia Commons — *CT of a normal brain, axial 18* | CC0 1.0 | Mikael Häggström | https://commons.wikimedia.org/wiki/File:CT_of_a_normal_brain,_axial_18.png |
| `axial_torax.jpg` | `torax` | Wikimedia Commons — *CT-Thorax-5.0-B70f-Lungs* | CC BY-SA 4.0 | Wikimedia Commons Medical Radiology | https://commons.wikimedia.org/wiki/File:CT-Thorax-5.0-B70f-Lungs.jpg |
| `axial_abdomen.jpg` | `abdomen` | Wikimedia Commons — *CT of a normal abdomen and pelvis, axial plane 33* | CC0 1.0 | Mikael Häggström | https://commons.wikimedia.org/wiki/File:CT_of_a_normal_abdomen_and_pelvis,_axial_plane_33.png |
| `axial_cervical.jpg` | `cervical` | Wikimedia Commons — *Computed tomographs of normal cervical vertebrae, axial plane 43* | CC0 1.0 | Mikael Häggström | https://commons.wikimedia.org/wiki/File:Computed_tomographs_of_normal_cervical_vertebrae,_axial_plane_43.jpg |
| `axial_senos.jpg` | `senos` | Philips Medical Head CT (`CT_Philips`, ventana ósea senos paranasales) | Abierto educativo (vía NiiVue) | Philips Medical Systems / NiiVue | https://github.com/niivue/niivue-demo-images |
| `axial_rodilla.jpg` | `rodilla` | Wikimedia Commons — *KneeScannedWithPhotoncountingCt* | CC0 1.0 | Wikimedia Commons (Photon-Counting CT) | https://commons.wikimedia.org/wiki/File:KneeScannedWithPhotoncountingCt.jpg |
| `axial_angio_aorta.jpg` | `angio_aorta` | 3D Slicer Contrast Chest-Abdomen CT (`CT_Abdo`, ventana vascular) | 3D Slicer Open Data | 3D Slicer / NiiVue | https://github.com/niivue/niivue-demo-images |
| `axial_urotac.jpg` | `urotac` | 3D Slicer Contrast Abdomen CT (`CT_Abdo`, corte renal bilateral) | 3D Slicer Open Data | 3D Slicer / NiiVue | https://github.com/niivue/niivue-demo-images |
| `axial_bariatrico.jpg` | `bariatrico` | 3D Slicer Contrast Abdomen CT (`CT_Abdo`, FOV amplio abdomen superior) | 3D Slicer Open Data | 3D Slicer / NiiVue | https://github.com/niivue/niivue-demo-images |

---

## Topogramas / Scouts TC (`assets/scouts/`)

| Archivos | Caso clínico | Fuente / Base de datos | Licencia | URL de referencia |
| :--- | :--- | :--- | :--- | :--- |
| `craneo_lat.png`, `torax_lat.png`, `torax_ap.png` | `craneo`, `torax` | Topogramas clínicos de consola TC incluidos originalmente | Abierto educativo | Repositorio base `hospital-tc-rm-3d` |
| `pediatrico_lat.jpg`, `senos_lat.jpg`, `senos_ap.jpg` | `pediatrico`, `senos` | Radiografía digital reconstruida (DRR) desde `CT_Philips` | Abierto educativo (vía NiiVue) | https://github.com/niivue/niivue-demo-images |
| `abdomen_lat.jpg`, `abdomen_ap.jpg`, `angio_aorta_lat.jpg`, `angio_aorta_ap.jpg`, `urotac_lat.jpg`, `urotac_ap.jpg`, `bariatrico_lat.jpg`, `bariatrico_ap.jpg` | `abdomen`, `angio_aorta`, `urotac`, `bariatrico` | Radiografía digital reconstruida (DRR) desde `CT_Abdo` (3D Slicer) | 3D Slicer Open Data | https://github.com/niivue/niivue-demo-images |
| `cervical_lat.jpg`, `cervical_ap.jpg` | `cervical` | Wikimedia Commons — *X-ray of the cervical spine of a 20 year old male* (Lateral & AP) | Dominio público | https://commons.wikimedia.org/wiki/File:X-ray_of_the_cervical_spine_of_a_20_year_old_male_-_lateral.jpg |
| `rodilla_lat.jpg`, `rodilla_ap.jpg` | `rodilla` | Wikimedia Commons — *X-ray of a normal knee by lateral/AP projection* | CC0 1.0 | https://commons.wikimedia.org/wiki/File:X-ray_of_a_normal_knee_by_lateral_projection.jpg |
