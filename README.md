# Hospital TC, RM 3.0T & Rayos X 3D — Servicio de Imagenología (RIS) 🏥🧲🦴

Simulador clínico 3D modular para entrenar posicionamiento anatómico, planificación geométrica, parámetros técnicos, bioseguridad y dosimetría ALARA en **Tomografía Computarizada (TC)**, **Resonancia Magnética 3.0T (RM)** y **Radiología Convencional (Rayos X 3D)** directamente en el navegador.

El repositorio principal es **cero dependencias externas y cero bundlers** (ES Modules nativos + Three.js vendoreado en `vendor/three/`, sin `package.json` ni peticiones a CDN).

---

## Arquitectura Modular

El proyecto está organizado en un **RIS Hub ligero HTML/CSS**, un **núcleo compartido (`shared/`)** y **tres alas clínicas aisladas (`tc/`, `rm/`, `rx/`)**, preservando además las versiones standalone legadas en `mri/`:

```text
hospital-tc-rm-3d/
├── index.html                  # Portada ligera RIS (HTML/CSS, 0 WebGL/Three.js) + redirecciones ?ala=/?caso=
├── hub/
│   └── src/HubApp.js           # Controlador RIS Hub: cola de 45 estudios, filtros, dificultad, Save v2 y Bitácora
├── shared/                     # Núcleo compartido (sin importar tc/, rm/, rx/ ni hub/)
│   ├── core/                   # constants.js, Save.js (Schema v2), Audio.js, CameraController.js, Input.js, Physics.js, TouchControls.js
│   ├── character/              # BlockCharacter.js, CharacterTextures.js, PlayerController.js
│   ├── world/                  # builders.js, VoxelPatient.js, RoomBase.js
│   ├── worklist/               # CatalogManifest.js (45 estudios), ServiceWorklist.js (cola intercalada + URLs)
│   ├── ui/                     # BaseHUD.js, icons.js, UIPluginManager.js, uiPluginMath.js + plugins/
│   └── sim/                    # BaseSimApp.js (WebGLRenderer, bucle RAF, plugins, flujo RIS)
├── tc/                         # Ala aislada de Tomografía Computarizada (10 casos)
│   ├── index.html
│   ├── assets/                 # ct/ (10 axiales reales) y scouts/ (18 topogramas/DRR)
│   └── src/                    # main.js, sim/{CTCases,CTEvaluator,CTDatasets,ScoutRenderer,TCGame}, ui/TCHUD, world/{CTScanner,TCRoom}
├── rm/                         # Ala aislada de Resonancia Magnética 3.0T (33 casos)
│   ├── index.html
│   ├── assets/                 # 39 pilas triplanares, 3 atlas y volúmenes 3D RAS+ (Chris T1/T2 + 5 regiones MSK en volumes/)
│   └── src/                    # main.js, sim/{MRICases,MRIDatasets,MRIVolumeMPR,MRIBrainVolumes,MRIPlannerRenderer,RMGame}, ui/RMHUD, world/{MRIScanner,RMRoom}
├── rx/                         # Sala de Rayos X 3D (2 proyecciones, compilación estática desde xray-positioning-sim-3d)
│   ├── index.html
│   ├── assets/                 # patient_rig.glb, room_bucky_tube.glb, landmarks_manifest.json + bundle JS/CSS
│   └── draco/                  # Decodificadores Draco offline
├── mri/                        # Preservación de módulos standalone originales
│   ├── posicoil/index.html
│   └── planificador/index.html
├── css/                        # tokens.css -> style.css -> ui-plugins.css
├── vendor/three/               # Three.js r170 offline
├── assets/ATTRIBUTION.md       # Atribución abierta de bases médicas TC/RM y activos 3D RX
└── tests/                      # Suite de pruebas unitarias, regresiones y fronteras (node --test)
```

---

## Cómo iniciar en local

1. Haz **doble clic en `iniciar-simulador.bat`** (o ejecuta `python3 -m http.server 8081 --bind 0.0.0.0`).
2. Abre tu navegador en `http://localhost:8081`.
3. Redirecciones compatibles hacia atrás por URL desde `index.html`:
   - **Ala TC directa:** `?ala=tc` o `?caso=1..10` o `?caso=craneo|torax|abdomen|cervical|senos|rodilla|pediatrico|angio_aorta|urotac|bariatrico` (redirige a `tc/index.html?...&from=hospital`).
   - **Modo de guardia TC:** `?caso=torax&modo=free|residente|urgencia` (o `?ala=tc&modo=residente`).
   - **Ala RM 3.0T directa:** `?ala=rm` (o `?ala=rm&step=1&caso=mri_04`, `?ala=rm&step=2&caso=plan_08`, redirige a `rm/index.html?...&from=hospital`).
   - **Sala Rayos X 3D directa:** `?ala=rx` (o `?ala=rx&proj=humerus_ap`, redirige a `rx/index.html?lang=es&from=hospital`).
   - **Modo turno RIS:** añade `&risShift=1` para encadenar pacientes entre especialidades mediante el botón **Siguiente turno RIS →**.

> No abras `index.html` con doble clic (`file://`), porque los navegadores bloquean los módulos ES sin un servidor HTTP o GitHub Pages.

---

## Servicio de Imagenología (RIS Hub) — 45 Estudios Clínicos

Al abrir `index.html`, el módulo ligero `hub/src/HubApp.js` inicia el **Sistema de Información Radiológica (RIS)** sin cargar WebGL ni Three.js, unificando **45 estudios reales** (`10 TC + 14 PosiCoil RM + 19 Planificador RM + 2 Rayos X`):

- **Núcleo compartido `shared/`:**
  - **`Save.js` (Schema v2, clave `simuladorTcRoblox.v1`):** conserva retrocompatibilidad estricta con payloads `v1` y agrega persistencia de Rayos X (`rxScores`, `rxCompleted`) y preferencias unificadas (`cameraPreset`, `lightingPreset`, `hudCompact`, `difficulty`, `labCoat`, `muted`).
  - **`CatalogManifest.js` & `ServiceWorklist.js`:** catálogo ligero (~19 KB, sin Three.js ni rutas de imagen) con paridad 1:1 de los 45 estudios, cola intercalada determinística y generación de rutas (`buildWorklistEntryUrl`).
  - **`RoomBase.js`, `BaseSimApp.js` & `BaseHUD.js`:** base 3D común, ciclo de render, entrada/cámara/audio, navegación **`← Hospital`** y encadenamiento RIS.
  - **Plugins UI (`shared/ui/plugins/`):** `MinimapPlugin` (plano 2D por ala activa `tc`/`rm`), `QuickControlsPlugin`, `ClinicalCoachPlugin` y `ProgressTrackerPlugin` (Bitácora Clínica de 45 casos en 4 pestañas con exportación `.json`).
- **Cola de trabajo RIS intercalada:** botón **▶ Atender Siguiente Paciente** (`&risShift=1`) y filtros por pista (**Todos**, **TC**, **PosiCoil RM**, **Planificador RM**, **Rayos X**, **Pendientes**).
- **Sincronización automática al volver:** escucha eventos `pageshow` y `storage` para refrescar XP, monedas, rango y progreso al regresar desde `tc/`, `rm/` o `rx/`.

---

## Ala de Tomografía Computarizada (`tc/`) — 10 Casos

Entrada aislada en `tc/index.html` con sus propios activos en `tc/assets/ct/` y `tc/assets/scouts/`:

- **Recepción / Casillero (`E`):** 10 protocolos (`craneo`, `torax`, `abdomen`, `cervical`, `senos`, `rodilla`, `pediatrico`, `angio_aorta`, `urotac`, `bariatrico`), modos **Práctica Libre**, **Guardia Residente** y **Guardia Urgencia**, y cambio de **🥼 Bata**.
- **Sala del Escáner TC (`E`):** Orientación (`HFS`, `FFS`, `HFP`), brazos, cabezal/cojín rodillas, altura `Y`, mesa `Z`, `Tilt`, láseres 3D, transparencia del gantry y somatotipos reales (incl. pediátrico y bariátrico con vía IV).
- **Sala de Consola TC (`E`):**
  - Topogramas **LAT** y **AP** basados en imágenes/DRR reales cargados bajo demanda por caso (`preloadScoutForCase`), sincronizados ortogonalmente (ejes `AP/PA` e `Izq/Der` independientes, `Z`, `DFOV` y `SFOV` vinculados en tiempo real + línea de referencia cruzada).
  - Filtro **SFOV (`S 240`, `M 320`, `L 400`, `LL 500`)**, **kV**, **mAs**, **Pitch**, **Inyector Dual IV**, telemetría **CTDIvol / DLP / mSv / ALARA** y reconstrucción axial comparativa sobre cortes TC reales.

---

## Ala de Resonancia Magnética 3.0T (`rm/`) — 33 Casos

Entrada aislada en `rm/index.html` (Zonas III y IV) con sus activos triplanares en `rm/assets/`:

- **Zona IV — PosiCoil 3D (`E` junto al imán 3.0T o paso `🧲 1. PosiCoil 3D`):**
  - **14 casos clínicos:** Encéfalo ACV, Rodilla Derecha, Tórax/Cardíaca, Hombro Izquierdo Fat-Sat, Muñeca Hombro Rígido, Entero-RM Claustrofobia, Columna Cervical 3.0T Politrauma, Artro-RM Muñeca Superman Prono, Columna Lumbar (L4–L5), Cadera Bilateral (NAVO), Abdomen Superior / Colangio-RM (MRCP), Tobillo y Pie Derecho, Próstata Multiparamétrica 3.0T (PI-RADS v2.1) y Mama Bilateral Prono.
  - **6 antenas RF 3D activas (+ sin antena) con lateralidad/configuración:** `Head/Neck 64ch`, `Body 18 Matrix`, `Spine 32 Matrix`, `Shoulder 16ch`, `Hand/Wrist 16ch` y `Tx/Rx Knee & Ankle 15ch`.
  - Entrada `HF/FF`, decúbito `Supino/Prono`, brazos `Abajo/Superman`, **bioseguridad RF IEC 60601-2-33** (almohadillas aislantes anti-bucle RF visibles en 3D + protección auditiva), centrado láser `Z`, lateral isocentro $B_0$ en `X`, transferencia al isocentro y vista previa de referencia RM real vinculada al caso del Planificador.
- **Zona III — Planificador Triplanar RM 3.0T (`E` en consola RM o paso `🧠 2. Planificador RM 3.0T`):**
  - **19 casos clínicos distribuidos en 13 anatomías reales:** Encéfalo (7 protocolos con **MPR 3D en vivo offline** desde volúmenes Chris 3.0T T1/T2 idénticos al Planificador v3) + **5 regiones musculoesqueléticas con MPR 3D en vivo bajo demanda (`CC BY 4.0`)** — **Rodilla** (`TotalSegmentator s0475`), **Columna Cervical** (`TotalSegmentator s0506`), **Columna Lumbar** (`SPIDER 107_t2_SPACE`), **Muñeca/Carpo** (`TotalSegmentator s0461`) y **Cadera Bilateral** (`TotalSegmentator s0699`) — además de Hombro, Abdomen/Pelvis, Cardio-RM, Hígado/MRCP, Tobillo, Próstata y Mama.
  - Vistas **Sagital**, **Coronal** y **Axial** con localizadores MPR 3D en vivo bajo demanda (para encéfalo y las 5 regiones MSK, con respaldo JPG inmediato en el resto), ajuste automático del FOV localizador por anatomía (`160–300 mm`), scroll de cortes, Window/Level, bloque triplanar sincronizado en 3D, control de `FOV Frec / FOV Fase` (plegamiento k-space real en fase) y comparativa `ADQUIRIDO` vs `IDEAL` (`T1 SE`, `T2 TSE`, `FLAIR`, `STIR`).
- **Módulos standalone legados (`mri/`):** se conservan intactos `mri/posicoil/index.html` y `mri/planificador/index.html` como versiones independientes de referencia.
- **Consola RM Sintética (`mri/planificador/consola/` + `rm/src/sim/synth/`):** simulador físico multiplanar estilo *Exam Card* (0 KB de activos externos, sin CDN) con fantoma cerebral procedural 3D multiparamétrico (LPS), motor analítico (`SE`, `TSE`, `SS-FSE`, `IR-SE`, `IR-TSE`, `FLAIR`, `STIR`, `GRE`, `bSSFP` en `1,5 T / 3,0 T`), reconstrucción en espacio-*k* con FFT 2D (truncamiento de matriz, volumen parcial, desplazamiento químico 3,4 ppm, plegamiento exclusivo en fase y ruido Riciano), telemetría en vivo (`SNR rel.`, `Vóxel`, `TA`, `SAR`, `B1+ rms`) y 3 visores universales con líneas de referencia cruzadas 3D. (Límites actuales Fase 1–2: fantoma cefálico libre sin casos evaluados ni lesiones sintéticas inyectadas, previstos para Fase 3.)

---

## Sala de Rayos X 3D (`rx/`) — 2 Proyecciones

Sincronizada desde el proyecto hermano `xray-positioning-sim-3d` (`scripts/sync-to-hospital.mjs`) hacia `rx/index.html`, `rx/assets/` y `rx/draco/`:

- **Proyecciones integradas:** **Rx Húmero Derecho AP (`humerus_ap`)** y **Rx Húmero Derecho Lateral (`humerus_lat`)**.
- **Posicionamiento 3D y DRR Beer-Lambert en tiempo real:** ajuste anatómico del paciente (`patient_rig.glb`), sala Wall Bucky (`room_bucky_tube.glb`), colimación, marcador plomado `R`/`L`, disparo radiográfico sobre `WebGL2 float16`, visor `WW/WL` y evaluación geométrica con 11 hitos (`landmarks_manifest.json`).
- **Persistencia y retorno al RIS:** guarda resultados en `simuladorTcRoblox.v1` (`rxScores`, `rxCompleted`, `coins`, `xp`, `schemaVersion: 2`), permite cambiar de proyección sin recargar WebGL y volver al RIS Hub mediante **`← Hospital (RIS)`**.

---

## Verificación y Pruebas

Sin instalar paquetes externos (Node.js ≥ 20):

```bash
# 1. Validación de sintaxis de todos los módulos ES
find hub shared tc rm tests -type f \( -name '*.js' -o -name '*.mjs' \) -exec node --check {} +

# 2. Suite completa de pruebas unitarias, datasets, regresiones y fronteras de arquitectura
node --test tests/*.test.mjs
```

---

## Trabajo Remoto con Git y GitHub

```bash
git clone https://github.com/<tu-usuario>/hospital-tc-rm-3d.git
cd hospital-tc-rm-3d
git pull origin main
git status
```
