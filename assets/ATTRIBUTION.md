# Atribución de Bases de Datos Médicas y Recursos 3D

Todas las imágenes diagnósticas incluidas en `rm/assets/` y `tc/assets/` provienen de bases de datos médicas de acceso abierto y han sido preprocesadas en resolución web y orientación radiológica estándar (**RAS**: derecha del paciente a la izquierda del visor, anterior arriba en cortes axiales; nariz hacia la izquierda y vértex arriba en sagital). Los modelos 3D y manifiestos anatómicos de `rx/assets/` provienen del proyecto hermano `xray-positioning-sim-3d`.

## Resonancia Magnética 3.0T (`rm/assets/`)

| Archivo | Fuente / Base de datos | Contribución / Uso en el simulador | Licencia | Autor / Proyecto | URL de referencia |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `localizer_sag_21.jpg` | ICBM 152 Nonlinear Symmetric MNI152 (vía NiiVue) | Pila volumétrica localizadora Cerebral Sagital (21 cortes, `7×3`) | Dominio público / MNI Academic | Montreal Neurological Institute (McConnell Brain Imaging Centre) | https://github.com/niivue/niivue-demo-images |
| `localizer_cor_21.jpg` | ICBM 152 Nonlinear Symmetric MNI152 (vía NiiVue) | Pila volumétrica localizadora Cerebral Coronal (21 cortes, `7×3`) | Dominio público / MNI Academic | Montreal Neurological Institute (McConnell Brain Imaging Centre) | https://github.com/niivue/niivue-demo-images |
| `localizer_ax_21.jpg` | ICBM 152 Nonlinear Symmetric MNI152 (vía NiiVue) | Pila volumétrica localizadora Cerebral Axial (21 cortes, `7×3`) | Dominio público / MNI Academic | Montreal Neurological Institute (McConnell Brain Imaging Centre) | https://github.com/niivue/niivue-demo-images |
| `results_atlas.jpg` | ICBM 152 (`T1 SE`), McCausland Center 3.0T (`T2 TSE` / `STIR`), NIH C-STAR Stroke Atlas (`FLAIR`) | Atlas oblicuo cerebral multi-secuencia (`4×7`) para `plan_01`..`plan_07` | MNI / CC BY-NC 4.0 / MIT | MNI, Chris Rorden (McCausland Center), NIH C-STAR (`neurolabusc/VolumeRenderingData`) | https://github.com/neurolabusc/VolumeRenderingData |
| `knee_sag_21.jpg`, `knee_cor_21.jpg`, `knee_ax_21.jpg` | Wikimedia Commons — *Knee MRI case 0002* (`01..24`), *Knee Cor 140234 t2me2d*, *MRT Bakerzyste* | Pilas localizadoras RM Rodilla (`SAG`, `COR`, `AX` × 21 cortes) | CC BY-SA 3.0 | Nevit Dilmen, Hellerhoff | https://commons.wikimedia.org/wiki/File:01_Knee_MRI_T1W_TSE_R_T2W_TSE_G_PDW_DR_TSE_B.jpg |
| `cervical_sag_21.jpg`, `cervical_cor_21.jpg`, `cervical_ax_21.jpg` | Wikimedia Commons — *Cervical spine MRI T1FSE T2frFSE STIR* (`01..12`) + Spinal Cord Toolbox (`PAM50`, `t2s`) | Pilas localizadoras RM Columna Cervical (`SAG`, `COR`, `AX` × 21 cortes) | CC BY-SA 3.0 / MIT | Nevit Dilmen, NeuroPoly Lab (SCT `sct_testing_data`) | https://github.com/spinalcordtoolbox/sct_testing_data |
| `shoulder_sag_21.jpg`, `shoulder_cor_21.jpg`, `shoulder_ax_21.jpg` | Wikimedia Commons — *Shoulder MRI 141806*, *115200 rgbca t1 t2 pdfs*, *144244 t2me2d* | Pilas localizadoras RM Hombro Izquierdo (`SAG`, `COR`, `AX` × 21 cortes) | CC BY-SA 3.0 | Nevit Dilmen | https://commons.wikimedia.org/wiki/File:Shoulder_MRI_115200_rgbca_t1_t2_pdfs.png |
| `abdomen_sag_21.jpg`, `abdomen_cor_21.jpg`, `abdomen_ax_21.jpg` | Wikimedia Commons — *Ca cervicis uteri T2 SAG*, *Pelvic MRI T1 TSE/GRE/FS*, *Pelvic MRI T1FSE/T2Prop*, *Mr 3t abdomen* | Pilas localizadoras RM Abdomen y Pelvis (`SAG`, `COR`, `AX` × 21 cortes) | CC BY-SA 3.0 / CC BY 3.0 | Nevit Dilmen, Tomáš Vendiš, Wikimedia Contributors | https://commons.wikimedia.org/wiki/File:Pelvic_MRI_T1_TSE_R_T2_GRE_G_T2_TSE_FS_B_15.jpg |
| `cardiac_sag_21.jpg`, `cardiac_cor_21.jpg`, `cardiac_ax_21.jpg` | Wikimedia Commons — *4-CH cine normal*, *LVSA*, *Coronal localiser*, *Multslice short axis*, *Beating Heart axial*, *Cardiac MRI sagittal* | Pilas localizadoras Cardio-RM y Tórax (`SAG`, `COR`, `AX` × 21 cortes) | CC BY-SA 4.0 / CC BY 3.0 / Dominio público | Doregan, G.D. Clarke, Bionerd | https://commons.wikimedia.org/wiki/File:4-CH_cine_normal.gif |
| `wrist_sag_21.jpg`, `wrist_cor_21.jpg`, `wrist_ax_21.jpg` | Wikimedia Commons — *RM-malattia di Kienbock* & *Wrist MRI T1FSE PDfrFSE STIR* (`01..26` + rebanado sagital) | Pilas localizadoras RM Muñeca y Carpo (`SAG`, `COR`, `AX` × 21 cortes) | CC BY-SA 4.0 / CC BY-SA 3.0 | Xie et al., Nevit Dilmen | https://commons.wikimedia.org/wiki/File:Wrist_MRI_T1FSE_PDfrFSE_STIR_12.jpg |
| `results_body_atlas.jpg` | Conjuntos clínicos abiertos multiparamétricos (`T1 SE`, `T2 TSE`, `FLAIR/PD`, `STIR`) | Atlas diagnóstico multi-región (`4×6`) para `plan_08`..`plan_13` y vistas previas PosiCoil 3D | CC BY-SA 3.0 / 4.0 / CC BY 3.0 / Dominio público | Nevit Dilmen, Doregan, G.D. Clarke, Bionerd, Xie et al. | https://commons.wikimedia.org |
| `lumbar_sag_21.jpg`, `lumbar_cor_21.jpg`, `lumbar_ax_21.jpg` | Wikimedia Commons — *Lumbar MRI T1FSE T2frFSE STIR* (`01..14`) & *Ligamenta flava Hypertrophie - MRT T2 axial* | Pilas localizadoras RM Columna Lumbar (`SAG`, `COR`, `AX` × 21 cortes) | CC BY-SA 3.0 | Nevit Dilmen, Hellerhoff | https://commons.wikimedia.org/wiki/File:Lumbar_MRI_T1FSE_T2frFSE_STIR_07.jpg |
| `hip_sag_21.jpg`, `hip_cor_21.jpg`, `hip_ax_21.jpg` | Wikimedia Commons — *Pelvis MR front 01*, *Pelvic MRI T1/T2/FS*, *T1 MRI avascular necrosis*, *STIR transient osteoporosis* | Pilas localizadoras RM Cadera Bilateral (`SAG`, `COR`, `AX` × 21 cortes) | CC BY-SA 3.0 / CC BY 4.0 | Bjoertvedt, Nevit Dilmen, Ruiz Santiago et al. | https://commons.wikimedia.org/wiki/File:Pelvis_MR_front_01.jpg |
| `liver_sag_21.jpg`, `liver_cor_21.jpg`, `liver_ax_21.jpg` | Wikimedia Commons — *IPMN T2w ax / T1w ax / T1wFS cor* & *MRCP Normalbefund 66M* | Pilas localizadoras RM Abdomen Superior / Hígado / Colangio-RM (`SAG`, `COR`, `AX` × 21 cortes) | CC BY-SA 3.0 / CC BY-SA 4.0 | Hellerhoff | https://commons.wikimedia.org/wiki/File:MRCP_Normalbefund_66M_-_MR_-_001.jpg |
| `ankle_sag_21.jpg`, `ankle_cor_21.jpg`, `ankle_ax_21.jpg` | Wikimedia Commons — *T2-gewichtete MRT des Fußes, normal*, *Knochenmarködem MRT-T2*, *Foot MRI T1 T2 PDW SPIR* | Pilas localizadoras RM Tobillo y Pie (`SAG`, `COR`, `AX` × 21 cortes) | CC BY-SA 4.0 / CC BY-SA 3.0 | Radschläger13, Nevit Dilmen | https://commons.wikimedia.org/wiki/File:T2-gewichtete_MRT_des_Fu%C3%9Fes,_normal.jpg |
| `prostate_sag_21.jpg`, `prostate_cor_21.jpg`, `prostate_ax_21.jpg` | Wikimedia Commons — *Pelvic MRI case 0002* (`Pelvic MRI T1FSE T2frFSE T2FSfrFSE`) | Pilas localizadoras RM Próstata y Pelvis Masculina (`SAG`, `COR`, `AX` × 21 cortes) | CC BY-SA 3.0 | Nevit Dilmen | https://commons.wikimedia.org/wiki/File:Pelvic_MRI_T1FSE_T2frFSE_T2FSfrFSE_05.jpg |
| `breast_sag_21.jpg`, `breast_cor_21.jpg`, `breast_ax_21.jpg` | Wikimedia Commons — *Breast MRI case 0002* (`T1W FSE ARC / T2W FSE / IDEAL`) & *Breast MRI 04 18* | Pilas localizadoras RM Mama Bilateral 3.0T (`SAG`, `COR`, `AX` × 21 cortes) | CC BY-SA 3.0 | Nevit Dilmen | https://commons.wikimedia.org/wiki/File:Breast_MRI_T1W_FSE_ARC_T2W_FSE_ARC_T2W_FSE_IDEAL_2_03.jpg |
| `results_body2_atlas.jpg` | Conjuntos clínicos abiertos multiparamétricos (`T1 SE`, `T2 TSE`, `FLAIR/MRCP`, `STIR`) | Atlas diagnóstico multi-región (`4×6`) para `plan_14`..`plan_19` y vistas previas PosiCoil 3D (`mri_09`..`mri_14`) | CC BY-SA 3.0 / 4.0 / CC BY 4.0 | Nevit Dilmen, Hellerhoff, Bjoertvedt, Radschläger13, Ruiz Santiago et al. | https://commons.wikimedia.org |
| `phantoms/chris_brain_labels.bin.gz` | McCausland Center 3.0T (`chris_t1.nii.gz` + `chris_t2.nii.gz` vía NiiVue) | Fantoma volumétrico cerebral 3D multiparamétrico (`148×196×151`, `1,15 mm` LPS) para la Consola RM Sintética | CC BY-NC 4.0 | Chris Rorden (McCausland Center / NiiVue) | https://github.com/niivue/niivue-demo-images |
| `volumes/chris_t1_mosaic.jpg`, `volumes/chris_t2_mosaic.jpg` | McCausland Center 3.0T (`chris_t1.nii.gz` + `chris_t2.nii.gz` vía NiiVue) | Volúmenes 3D isotrópicos (`138×188×139`, `1,2 mm` RAS+, mosaicos `14×10`) para MPR oblicuo en vivo de los 7 casos de encéfalo del Mundo RM | CC BY-NC 4.0 | Chris Rorden (McCausland Center / NiiVue) | https://github.com/niivue/niivue-demo-images |

---

## Tomografía Computarizada — Cortes Axiales (`tc/assets/ct/`)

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

## Topogramas / Scouts TC (`tc/assets/scouts/`)

| Archivos | Caso clínico | Fuente / Base de datos | Licencia | URL de referencia |
| :--- | :--- | :--- | :--- | :--- |
| `craneo_lat.png`, `torax_lat.png`, `torax_ap.png` | `craneo`, `torax` | Topogramas clínicos de consola TC incluidos originalmente | Abierto educativo | Repositorio base `hospital-tc-rm-3d` |
| `pediatrico_lat.jpg`, `senos_lat.jpg`, `senos_ap.jpg` | `pediatrico`, `senos` | Radiografía digital reconstruida (DRR) desde `CT_Philips` | Abierto educativo (vía NiiVue) | https://github.com/niivue/niivue-demo-images |
| `abdomen_lat.jpg`, `abdomen_ap.jpg`, `angio_aorta_lat.jpg`, `angio_aorta_ap.jpg`, `urotac_lat.jpg`, `urotac_ap.jpg`, `bariatrico_lat.jpg`, `bariatrico_ap.jpg` | `abdomen`, `angio_aorta`, `urotac`, `bariatrico` | Radiografía digital reconstruida (DRR) desde `CT_Abdo` (3D Slicer) | 3D Slicer Open Data | https://github.com/niivue/niivue-demo-images |
| `cervical_lat.jpg`, `cervical_ap.jpg` | `cervical` | Wikimedia Commons — *X-ray of the cervical spine of a 20 year old male* (Lateral & AP) | Dominio público | https://commons.wikimedia.org/wiki/File:X-ray_of_the_cervical_spine_of_a_20_year_old_male_-_lateral.jpg |
| `rodilla_lat.jpg`, `rodilla_ap.jpg` | `rodilla` | Wikimedia Commons — *X-ray of a normal knee by lateral/AP projection* | CC0 1.0 | https://commons.wikimedia.org/wiki/File:X-ray_of_a_normal_knee_by_lateral_projection.jpg |

---

## Sala de Rayos X 3D (`rx/assets/` y `rx/draco/`)

Los activos geométricos y manifiestos de la Sala de Rayos X 3D se generan de forma procedural mediante el pipeline de Blender (`pipeline/blender/build_anatomy.py`) en el proyecto hermano `xray-positioning-sim-3d` y se sincronizan como compilación estática autocontenida hacia `rx/`.

| Archivo | Fuente / Origen | Contribución / Uso en el simulador | Licencia | Autor / Proyecto |
| :--- | :--- | :--- | :--- | :--- |
| `rx/assets/patient_rig.glb` | Generado proceduralmente en Blender `bpy` (`xray-positioning-sim-3d`, compresión Draco) | Malla anatómica articulada bicapa (tejido blando `Skin_*`, cortical ósea `Bone_Cortical_*` y canal medular `Bone_Medullary_*`) con 3 poses NLA (`neutral`, `ap_humerus`, `lat_humerus_internal`) para DRR Beer-Lambert en tiempo real | Abierto educativo (`xray-positioning-sim-3d`) | `yuribp0107/xray-positioning-sim-3d` |
| `rx/assets/room_bucky_tube.glb` | Generado proceduralmente en Blender `bpy` (`xray-positioning-sim-3d`, compresión Draco) | Sala radiográfica 3D con estativo mural (Wall Bucky `Z=-0.50 m`), rieles de techo, columna telescópica y conjunto tubo-colimador | Abierto educativo (`xray-positioning-sim-3d`) | `yuribp0107/xray-positioning-sim-3d` |
| `rx/assets/landmarks_manifest.json` | Exportado y verificado por `verify_landmarks.py` (`xray-positioning-sim-3d`) | Coordenadas 3D de 11 hitos anatómicos del húmero derecho (`R_HumeralHead_Superior`..`R_Olecranon`) en coordenadas Three.js Y-up por pose para evaluación geométrica | Abierto educativo (`xray-positioning-sim-3d`) | `yuribp0107/xray-positioning-sim-3d` |
| `rx/draco/*` | Google Draco WASM/JS decoders empaquetados offline (`draco_decoder.js`, `draco_decoder.wasm`, `draco_wasm_wrapper.js`) | Decodificación local de mallas `.glb` sin peticiones a CDN externos | Apache 2.0 | Google Draco / `xray-positioning-sim-3d` |
