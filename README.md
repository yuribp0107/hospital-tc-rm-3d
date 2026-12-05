# Hospital TC & RM 3.0T Bloques 🏥🧲

Simulador clínico 3D estilo **Roblox** para entrenar posicionamiento anatómico, planificación geométrica, parámetros técnicos y bioseguridad en **Tomografía Computarizada (TC)** y **Resonancia Magnética 3.0T (RM)** directamente en el navegador (Three.js r170, JavaScript ES Modules puro).

---

## Cómo iniciar en local

1. Haz **doble clic en `iniciar-simulador.bat`** (o ejecuta `python -m http.server 8081 --bind 0.0.0.0`).
2. Abre tu navegador en `http://localhost:8081`.
3. Accesos directos por URL:
   - Ala TC por caso: `?caso=1..10` o `?caso=craneo|torax|abdomen|cervical|senos|rodilla|pediatrico|angio_aorta|urotac|bariatrico`
   - Modo de guardia TC: `?modo=free|residente|urgencia` (ej. `?caso=torax&modo=residente`)
   - Entrar directo al Ala RM 3.0T: `?ala=rm`

> No abras `index.html` con doble clic (`file://`), porque los navegadores bloquean los módulos ES sin un servidor HTTP o GitHub Pages.

---

## Ala de Tomografía Computarizada (TC) — 10 Casos

- **Recepción / Casillero (`E`):** 10 protocolos (`craneo`, `torax`, `abdomen`, `cervical`, `senos`, `rodilla`, `pediatrico`, `angio_aorta`, `urotac`, `bariatrico`), modos **Práctica Libre**, **Guardia Residente** y **Guardia Urgencia**, y cambio de **🥼 Bata**.
- **Sala del Escáner TC (`E`):** Orientación (`HFS`, `FFS`, `HFP`), brazos, cabezal/cojín rodillas, altura `Y`, mesa `Z`, `Tilt`, láseres 3D, transparencia del gantry y somatotipos reales (incl. pediátrico y bariátrico con vía IV).
- **Sala de Consola TC (`E`):**
  - Topogramas **LAT** y **AP** sincronizados ortogonalmente (ejes `AP/PA` y `Izq/Der` independientes, `Z`, `DFOV` y `SFOV` vinculados en tiempo real + línea de referencia cruzada).
  - Filtro **SFOV (`S 240`, `M 320`, `L 400`, `LL 500`)**, **kV**, **mAs**, **Pitch**, **Inyector Dual IV**, telemetría **CTDIvol / DLP / mSv / ALARA** y reconstrucción comparativa.

---

## Ala de Resonancia Magnética 3.0T (Zonas III y IV)

Camina por el corredor Este siguiendo las líneas violeta o pulsa **`🧲 Ala RM 3.0T`** arriba en el HUD (`?ala=rm`):

- **Zona IV — PosiCoil 3D nativo (`E` junto al imán 3.0T o botón `🧲 1. PosiCoil 3D`):**
  - **8 casos clínicos:** Encéfalo ACV, Rodilla Derecha, Tórax/Cardíaca, Hombro Izquierdo Fat-Sat, Muñeca Hombro Rígido, Entero-RM Claustrofobia, Columna Cervical 3.0T Politrauma y Artro-RM Muñeca Superman Prono.
  - **5 antenas RF 3D con lateralidad/configuración:** `Head/Neck 64ch`, `Body 18 Matrix`, `Shoulder 16ch`, `Hand/Wrist 16ch`, `Tx/Rx Knee 15ch`.
  - Entrada `HF/FF`, decúbito `Supino/Prono`, brazos `Abajo/Superman`, **bioseguridad RF IEC 60601-2-33** (almohadillas aislantes anti-bucle RF visibles en 3D + protección auditiva), centrado láser `Z` y lateral isocentro $B_0$ en `X`.
- **Zona III — Planificador Triplanar RM 3.0T nativo (`E` en consola RM o botón `🧠 2. Planificador RM 3.0T`):**
  - **7 casos neuro-RM:** Cerebro AC-PC, Epilepsia Hipocampos, Sagital Línea Media, Silla Turca/Hipófisis, Conductos Auditivos Internos (CAI), ACV Hiperagudo y Órbitas.
  - Vistas **Sagital**, **Coronal** y **Axial** sincronizadas en 3D con rotación angular, referencias guía anatómicas, control de `FOV Frec / FOV Fase` (detección de aliasing), grosor, gap y comparativa `ADQUIRIDO` vs `IDEAL` (`FLAIR`, `T2 TSE`, `T1 SE`, `STIR`).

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
