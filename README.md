# Hospital TC & RM 3.0T Bloques 🏥🧲

Simulador clínico 3D estilo **Roblox** para entrenar posicionamiento anatómico, planificación geométrica, parámetros técnicos y bioseguridad en **Tomografía Computarizada (TC)** y **Resonancia Magnética 3.0T (RM)** directamente en el navegador (Three.js r170, JavaScript ES Modules puro, sin dependencias externas ni bundlers).

---

## Cómo iniciar en local

1. Haz **doble clic en `iniciar-simulador.bat`** (o ejecuta `python -m http.server 8081 --bind 0.0.0.0`).
2. Abre tu navegador en `http://localhost:8081`.
3. Accesos directos por URL:
   - Ala TC por caso: `?caso=1..10` o `?caso=craneo|torax|abdomen|cervical|senos|rodilla|pediatrico|angio_aorta|urotac|bariatrico`
   - Modo de guardia TC: `?modo=free|residente|urgencia` (ej. `?caso=torax&modo=residente`)
   - Entrar directo a un ala: `?ala=tc`, `?ala=rm` o `?ala=rx` (`./rx/index.html?lang=es&from=hospital`)

> No abras `index.html` con doble clic (`file://`), porque los navegadores bloquean los módulos ES sin un servidor HTTP o GitHub Pages.

---

## Servicio de Imagenología (RIS Hub) — 43 Estudios Clínicos

Al iniciar, el simulador abre el **Sistema de Información Radiológica (RIS)** sobre la escena 3D orbital unificando **43 estudios reales** (`10 TC + 14 PosiCoil 3D RM + 19 Planificador RM`):

- **Cola de trabajo RIS intercalada:** alterna pacientes de TC y RM 3.0T con botón **▶ Atender Siguiente Paciente** y filtros por modalidad (**Todos**, **Pendientes**, **TC**, **RM 3.0T**, **PosiCoil RM**, **Planificador RM**).
- **Acceso libre por mundo:** entra directamente a **Mundo TC**, **Mundo RM 3.0T** o **Sala Rayos X 3D**, o vuelve en cualquier momento con **`🏥 Servicio`** (o **`← Hospital`** desde Rayos X) desde el HUD superior.
- **Bitácora Clínica (43 casos) y Plugins UI:** seguimiento unificado por track (`TC`, `RM PosiCoil`, `RM Planificador`), rangos por XP, rachas de guardia, minimapa 2D con waypoint dinámico, coach clínico y exportación de reporte `.json`.

---

## Ala de Tomografía Computarizada (TC) — 10 Casos

- **Recepción / Casillero (`E`):** 10 protocolos (`craneo`, `torax`, `abdomen`, `cervical`, `senos`, `rodilla`, `pediatrico`, `angio_aorta`, `urotac`, `bariatrico`), modos **Práctica Libre**, **Guardia Residente** y **Guardia Urgencia**, y cambio de **🥼 Bata**.
- **Sala del Escáner TC (`E`):** Orientación (`HFS`, `FFS`, `HFP`), brazos, cabezal/cojín rodillas, altura `Y`, mesa `Z`, `Tilt`, láseres 3D, transparencia del gantry y somatotipos reales (incl. pediátrico y bariátrico con vía IV).
- **Sala de Consola TC (`E`):**
  - Topogramas **LAT** y **AP** basados en imágenes/DRR reales sincronizados ortogonalmente (ejes `AP/PA` y `Izq/Der` independientes, `Z`, `DFOV` y `SFOV` vinculados en tiempo real + línea de referencia cruzada).
  - Filtro **SFOV (`S 240`, `M 320`, `L 400`, `LL 500`)**, **kV**, **mAs**, **Pitch**, **Inyector Dual IV**, telemetría **CTDIvol / DLP / mSv / ALARA** y reconstrucción axial comparativa sobre cortes TC reales.

---

## Ala de Resonancia Magnética 3.0T (Zonas III y IV) — 33 Casos

Camina por el corredor Este siguiendo las guías o entra desde el **RIS Hub** / botón **`🧲 Ala RM 3.0T`** (`?ala=rm`):

- **Zona IV — PosiCoil 3D nativo (`E` junto al imán 3.0T o paso `🧲 1. PosiCoil 3D`):**
  - **14 casos clínicos:** Encéfalo ACV, Rodilla Derecha, Tórax/Cardíaca, Hombro Izquierdo Fat-Sat, Muñeca Hombro Rígido, Entero-RM Claustrofobia, Columna Cervical 3.0T Politrauma, Artro-RM Muñeca Superman Prono, Columna Lumbar (L4–L5), Cadera Bilateral (NAVO), Abdomen Superior / Colangio-RM (MRCP), Tobillo y Pie Derecho, Próstata Multiparamétrica 3.0T (PI-RADS v2.1) y Mama Bilateral Prono.
  - **6 antenas RF 3D activas (+ sin antena) con lateralidad/configuración:** `Head/Neck 64ch`, `Body 18 Matrix`, `Spine 32 Matrix`, `Shoulder 16ch`, `Hand/Wrist 16ch` y `Tx/Rx Knee & Ankle 15ch`.
  - Entrada `HF/FF`, decúbito `Supino/Prono`, brazos `Abajo/Superman`, **bioseguridad RF IEC 60601-2-33** (almohadillas aislantes anti-bucle RF visibles en 3D + protección auditiva), centrado láser `Z`, lateral isocentro $B_0$ en `X`, transferencia al isocentro y vista previa de referencia RM real vinculada al caso del Planificador.
- **Zona III — Planificador Triplanar RM 3.0T nativo (`E` en consola RM o paso `🧠 2. Planificador RM 3.0T`):**
  - **19 casos clínicos distribuidos en 13 anatomías reales:** Encéfalo (7 protocolos: AC-PC, Hipocampos, Línea Media, Silla Turca/Hipófisis, CAI, ACV Hiperagudo y Órbitas), Rodilla (LCA), Columna Cervical, Hombro (Supraespinoso), Abdomen/Pelvis, Cardio-RM (4 Cámaras), Muñeca/Carpo, Columna Lumbar, Cadera Bilateral, Abdomen Superior/Hígado (MRCP), Tobillo/Retropié, Próstata (PI-RADS v2.1) y Mama Bilateral.
  - Vistas **Sagital**, **Coronal** y **Axial** con localizadores reales de 21 cortes (scroll de cortes y ajuste Window/Level), bloque triplanar sincronizado en 3D con rotación angular, referencias guía anatómicas, control de `FOV Frec / FOV Fase` (detección de aliasing), grosor, gap y comparativa `ADQUIRIDO` vs `IDEAL` (`T1 SE`, `T2 TSE`, `FLAIR`, `STIR`) sobre atlas reales de resultado.

---

## Sala de Rayos X 3D (`rx/` / `?ala=rx`)

Accede desde la tarjeta **Entrar a Sala Rayos X 3D** en el **RIS Hub** o directamente vía `?ala=rx` (`./rx/index.html?lang=es&from=hospital`):

- **Posicionamiento 3D de Húmero Derecho (AP y Lateral):** ajuste anatómico del paciente, rotación humeral, colimación y centrado del tubo/receptor sobre escena 3D (`rx/assets/patient_rig.glb`, `rx/assets/room_bucky_tube.glb`, `rx/assets/landmarks_manifest.json`).
- **Adquisición DRR Beer-Lambert en tiempo real:** disparo radiográfico sobre `WebGL2 float16`, ajuste Window/Level (`WW/WL`), evaluación geométrica y retorno directo al RIS Hub con **`← Hospital`**.

---

## Trabajo Remoto con Git y GitHub

Para trabajar desde cualquier otra PC (casa, oficina o portátil):

```bash
# 1. Clonar el repositorio en otro equipo (solo la primera vez)
git clone https://github.com/<tu-usuario>/hospital-tc-rm-3d.git
cd hospital-tc-rm-3d

# 2. Traer los últimos cambios antes de empezar a editar
git pull origin main

# 3. Subir tus cambios después de editar
git status
git add .
git commit -m "Describe tu cambio"
git push origin main
```

También puedes editar y probar directo en la nube desde cualquier navegador abriendo el repositorio en **GitHub Codespaces** (tecla `.` o botón **Code → Codespaces**).
