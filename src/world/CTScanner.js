// CTScanner.js — Tomógrafo clínico moderno (Gantry esculpido inclinable + halo LED + pantalla digital + camilla carbono + láseres 3D)
import * as THREE from 'three';
import { CM_TO_WORLD } from '../sim/CTCases.js';

export const ISOCENTER_Y = 1.25;
export const LASER_LOCAL_Z = 0.56; // plano del láser axial justo en la entrada frontal del gantry

export class CTScanner {
  constructor() {
    this.group = new THREE.Group();
    this.gantryBaseGroup = new THREE.Group();
    this.group.add(this.gantryBaseGroup);
    this.gantryPivot = new THREE.Group();
    this.gantryPivot.position.set(0, ISOCENTER_Y, 0);
    this.group.add(this.gantryPivot);

    this.rotorRing = new THREE.Group();
    this.tableGroup = new THREE.Group();
    this.tableTop = new THREE.Group();
    this.laserGroup = new THREE.Group();
    this._gantryTransparent = false;

    this._targetYCm = 0;
    this._targetZCm = 0;
    this._targetTiltDeg = 0;
    this._curYCm = 0;
    this._curZCm = 0;
    this._curTiltDeg = 0;
    this._lasersOn = false;
    this._xrayActive = false;
    this._scanAnim = null;
    this._spinSpeed = 0.3;
    this._animTime = 0;

    // Estado cacheado para la pantalla digital del gantry (throttle de redibujo)
    this._displayData = {
      tableYCm: 0,
      tableZCm: 0,
      tiltDeg: 0,
      kV: 120,
      mAs: 200,
      lasersOn: false,
      xrayActive: false,
    };
    this._lastDisplayKey = '';
    this._displayCanvas = null;
    this._displayCtx = null;
    this._displayTex = null;

    this._buildGantry();
    this._buildTable();
    this._buildLasers();
    this._redrawGantryDisplay(true);
  }

  _makeCarbonTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#18212f';
    g.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
      for (let x = 0; x < 64; x += 8) {
        const alt = ((x + y) / 8) % 2 === 0;
        g.fillStyle = alt ? '#233044' : '#111827';
        g.fillRect(x, y, 6, 4);
        g.fillStyle = alt ? '#2d3d55' : '#1b2636';
        g.fillRect(x + 2, y + 4, 6, 4);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 22);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _createGantryDisplay() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 340;
    this._displayCanvas = c;
    this._displayCtx = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this._displayTex = tex;
    return tex;
  }

  _buildDisplayKey(d) {
    const y = Math.round((Number(d.tableYCm) || 0) * 10);
    const z = Math.round((Number(d.tableZCm) || 0) * 10);
    const t = Math.round((Number(d.tiltDeg) || 0) * 10);
    const kv = Math.round(Number(d.kV) || 120);
    const mas = Math.round(Number(d.mAs) || 200);
    const l = d.lasersOn ? 1 : 0;
    const x = d.xrayActive ? 1 : 0;
    return `${y}|${z}|${t}|${kv}|${mas}|${l}|${x}`;
  }

  _redrawGantryDisplay(force = false) {
    if (!this._displayCtx || !this._displayTex) return;
    const d = this._displayData;
    const key = this._buildDisplayKey(d);
    if (!force && key === this._lastDisplayKey) return;
    this._lastDisplayKey = key;

    const g = this._displayCtx;
    const W = this._displayCanvas.width;
    const H = this._displayCanvas.height;

    // Fondo LCD médico oscuro
    g.fillStyle = '#06111f';
    g.fillRect(0, 0, W, H);

    // Marco interior sutil
    g.strokeStyle = d.xrayActive ? '#f59e0b' : '#0ea5e9';
    g.lineWidth = 4;
    g.strokeRect(6, 6, W - 12, H - 12);

    // Encabezado superior
    g.fillStyle = d.xrayActive ? '#451a03' : '#0b2239';
    g.fillRect(10, 10, W - 20, 52);

    g.fillStyle = '#e0f2fe';
    g.font = 'bold 24px system-ui, -apple-system, sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('RADFLIX TC-128', 24, 36);

    // Píldora de estado RX / LISTO
    const rx = !!d.xrayActive;
    g.fillStyle = rx ? '#ef4444' : '#059669';
    g.fillRect(W - 186, 18, 162, 36);
    g.fillStyle = '#ffffff';
    g.font = 'bold 20px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(rx ? '☢ RX ACTIVO' : '● LISTO', W - 105, 36);

    // Tarjetas de coordenadas de camilla y tilt
    const fmtSign = (v, unit = '') => `${v >= 0 ? '+' : ''}${v.toFixed(1)}${unit}`;
    const fmtDeg = (v) => `${v >= 0 ? '+' : ''}${Math.round(v)}°`;

    const drawCell = (x, y, w, h, label, value, accent) => {
      g.fillStyle = '#0c1c30';
      g.fillRect(x, y, w, h);
      g.strokeStyle = '#1e3a5f';
      g.lineWidth = 2;
      g.strokeRect(x, y, w, h);

      g.fillStyle = '#94a3b8';
      g.font = 'bold 17px system-ui, sans-serif';
      g.textAlign = 'left';
      g.fillText(label, x + 12, y + 22);

      g.fillStyle = accent;
      g.font = 'bold 32px ui-monospace, Consolas, monospace';
      g.textAlign = 'right';
      g.fillText(value, x + w - 12, y + 58);
    };

    const yVal = Number(d.tableYCm) || 0;
    const zVal = Number(d.tableZCm) || 0;
    const tiltVal = Number(d.tiltDeg) || 0;
    const kvVal = Math.round(Number(d.kV) || 120);
    const masVal = Math.round(Number(d.mAs) || 200);

    drawCell(18, 76, 150, 82, 'ALTURA Y', fmtSign(yVal), '#38bdf8');
    drawCell(181, 76, 150, 82, 'MESA Z', fmtSign(zVal), '#38bdf8');
    drawCell(344, 76, 150, 82, 'GANTRY', fmtDeg(tiltVal), Math.abs(tiltVal) > 0.5 ? '#fbbf24' : '#38bdf8');

    // Fila técnica kV / mAs
    drawCell(18, 170, 232, 82, 'TENSIÓN TUBO', `${kvVal} kV`, '#a7f3d0');
    drawCell(262, 170, 232, 82, 'CORRIENTE', `${masVal} mAs`, '#a7f3d0');

    // Barra inferior: estado de láseres + unidades
    g.fillStyle = '#091728';
    g.fillRect(18, 266, W - 36, 52);
    g.strokeStyle = '#1e3a5f';
    g.lineWidth = 2;
    g.strokeRect(18, 266, W - 36, 52);

    // Indicador láser
    g.fillStyle = d.lasersOn ? '#ef4444' : '#334155';
    g.beginPath();
    g.arc(44, 292, 10, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = d.lasersOn ? '#fda4af' : '#64748b';
    g.font = 'bold 20px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText(d.lasersOn ? 'LÁSERES: ON' : 'LÁSERES: OFF', 64, 293);

    g.fillStyle = '#64748b';
    g.font = 'bold 17px ui-monospace, Consolas, monospace';
    g.textAlign = 'right';
    g.fillText('ISO 125cm · cm', W - 30, 293);

    this._displayTex.needsUpdate = true;
  }

  _buildGantry() {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.28, metalness: 0.08 });
    const softGreyMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.36, metalness: 0.12 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.32, metalness: 0.18 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.28 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.78 });
    const redBtnMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, metalness: 0.15 });

    // Base fija en el suelo del gantry (no se inclina)
    const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.20, 1.06), darkMat);
    basePlinth.position.set(0, 0.10, 0);
    basePlinth.castShadow = true;
    basePlinth.receiveShadow = true;
    this.gantryBaseGroup.add(basePlinth);

    const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.04, 1.10), chromeMat);
    baseTrim.position.set(0, 0.21, 0);
    this.gantryBaseGroup.add(baseTrim);

    // Columnas laterales de soporte con pivotes metálicos de inclinación (trunnions)
    [-1.22, 1.22].forEach((sx) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.18, 0.66), softGreyMat);
      col.position.set(sx, 0.78, 0);
      col.castShadow = true;
      col.receiveShadow = true;
      this.gantryBaseGroup.add(col);

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.28, 24), chromeMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(sx, ISOCENTER_Y, 0);
      hub.castShadow = true;
      this.gantryBaseGroup.add(hub);
    });

    // Carcasa principal esculpida curva del gantry (ExtrudeGeometry con bore circular y biseles suaves)
    const outerShape = new THREE.Shape();
    const halfW = 1.18;
    const botY = -0.98;
    const topY = 1.22;
    const rBot = 0.26;
    const rTop = 0.62;

    outerShape.moveTo(-halfW + rBot, botY);
    outerShape.lineTo(halfW - rBot, botY);
    outerShape.absarc(halfW - rBot, botY + rBot, rBot, -Math.PI / 2, 0, false);
    outerShape.lineTo(halfW, topY - rTop);
    outerShape.absarc(halfW - rTop, topY - rTop, rTop, 0, Math.PI / 2, false);
    outerShape.lineTo(-halfW + rTop, topY);
    outerShape.absarc(-halfW + rTop, topY - rTop, rTop, Math.PI / 2, Math.PI, false);
    outerShape.lineTo(-halfW, botY + rBot);
    outerShape.absarc(-halfW + rBot, botY + rBot, rBot, Math.PI, Math.PI * 1.5, false);

    const boreR = 0.72;
    const boreHole = new THREE.Path();
    boreHole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
    outerShape.holes.push(boreHole);

    const gantryDepth = 0.76;
    const housingGeo = new THREE.ExtrudeGeometry(outerShape, {
      depth: gantryDepth,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.05,
      bevelSegments: 5,
      curveSegments: 36,
    });
    housingGeo.translate(0, 0, -gantryDepth / 2);

    const housing = new THREE.Mesh(housingGeo, whiteMat);
    housing.castShadow = true;
    housing.receiveShadow = true;
    this.gantryPivot.add(housing);

    // Revestimiento interno limpio del túnel (bore liner)
    const boreLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(boreR - 0.005, boreR - 0.005, gantryDepth + 0.02, 48, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.08, side: THREE.BackSide })
    );
    boreLiner.rotation.x = Math.PI / 2;
    this.gantryPivot.add(boreLiner);

    // Ventana interna oscura del haz RX dentro del túnel (deja intuir el rotor girando)
    const beamWindow = new THREE.Mesh(
      new THREE.CylinderGeometry(boreR - 0.012, boreR - 0.012, 0.14, 48, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.2,
        metalness: 0.3,
        transparent: true,
        opacity: 0.72,
        side: THREE.BackSide,
      })
    );
    beamWindow.rotation.x = Math.PI / 2;
    this.gantryPivot.add(beamWindow);

    // Moldura frontal azul clínica alrededor del embudo del bore
    const frontAccentRing = new THREE.Mesh(new THREE.TorusGeometry(boreR + 0.02, 0.024, 14, 56), blueMat);
    frontAccentRing.position.z = gantryDepth / 2 + 0.068;
    this.gantryPivot.add(frontAccentRing);

    // Halo LED empotrado dentro del túnel (cian en reposo, pulso ámbar-rojo en emisión RX)
    this.boreHaloMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.1,
    });
    const frontHalo = new THREE.Mesh(new THREE.TorusGeometry(boreR - 0.022, 0.022, 16, 60), this.boreHaloMat);
    frontHalo.position.z = gantryDepth / 2 - 0.02;
    const rearHalo = new THREE.Mesh(new THREE.TorusGeometry(boreR - 0.022, 0.018, 14, 52), this.boreHaloMat);
    rearHalo.position.z = -(gantryDepth / 2 - 0.04);
    this.gantryPivot.add(frontHalo, rearHalo);

    // Barra indicadora superior de estado / emisión RX (curvada en la frente del gantry)
    this.rxRingMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75,
      roughness: 0.25,
    });
    const topIndicator = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.055, 0.05), this.rxRingMat);
    topIndicator.position.set(0, 1.04, gantryDepth / 2 + 0.065);
    this.gantryPivot.add(topIndicator);

    // LED lateral de estado (preservado para compatibilidad)
    this.statusLedMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });
    const sideLed = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.34), this.statusLedMat);
    sideLed.position.set(halfW + 0.05, 0.32, 0.06);
    this.gantryPivot.add(sideLed);

    // Pantalla digital LCD viva en la mejilla frontal derecha (+X, mirando hacia +Z)
    const displayTex = this._createGantryDisplay();
    const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.29, 0.026), darkMat);
    screenBezel.position.set(0.93, 0.35, gantryDepth / 2 + 0.066);
    this.gantryPivot.add(screenBezel);

    const screenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.375, 0.255),
      new THREE.MeshBasicMaterial({ map: displayTex })
    );
    screenMesh.position.set(0.93, 0.35, gantryDepth / 2 + 0.081);
    this.gantryPivot.add(screenMesh);

    // Botoneras táctiles clínicas en ambas mejillas frontales + botón rojo de parada de emergencia
    const buildKeypadPod = (xPos, yPos) => {
      const pod = new THREE.Group();
      pod.position.set(xPos, yPos, gantryDepth / 2 + 0.066);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.02), darkMat);
      pod.add(plate);
      const btnCols = [0x38bdf8, 0x38bdf8, 0x22c55e, 0xf59e0b];
      for (let i = 0; i < 4; i++) {
        const btn = new THREE.Mesh(
          new THREE.BoxGeometry(0.038, 0.038, 0.015),
          new THREE.MeshStandardMaterial({ color: btnCols[i], emissive: btnCols[i], emissiveIntensity: 0.35, roughness: 0.3 })
        );
        btn.position.set(-0.075 + i * 0.05, 0.02, 0.012);
        pod.add(btn);
      }
      const barBtn = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.028, 0.014), chromeMat);
      barBtn.position.set(0, -0.04, 0.012);
      pod.add(barBtn);
      return pod;
    };
    this.gantryPivot.add(buildKeypadPod(0.93, 0.05));
    this.gantryPivot.add(buildKeypadPod(-0.93, 0.18));

    // Parada de emergencia (hongo rojo con anillo amarillo)
    const eStopCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.016, 18),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
    );
    eStopCollar.rotation.x = Math.PI / 2;
    eStopCollar.position.set(0.95, -0.17, gantryDepth / 2 + 0.068);
    const eStopBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.03, 18), redBtnMat);
    eStopBtn.rotation.x = Math.PI / 2;
    eStopBtn.position.set(0.95, -0.17, gantryDepth / 2 + 0.082);
    this.gantryPivot.add(eStopCollar, eStopBtn);

    // Alojamientos físicos de los 3 emisores láser (arriba, izquierda, derecha)
    this.laserEmitterLedMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0x450a0a,
      emissiveIntensity: 0.4,
      roughness: 0.25,
    });
    const addEmitterHousing = (x, y, rotZ = 0) => {
      const pod = new THREE.Group();
      pod.position.set(x, y, gantryDepth / 2 + 0.085);
      pod.rotation.z = rotZ;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.075), darkMat);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 12), this.laserEmitterLedMat);
      lens.position.set(0, -0.032, 0.018);
      pod.add(body, lens);
      this.gantryPivot.add(pod);
    };
    addEmitterHousing(0, boreR + 0.05, 0);
    addEmitterHousing(boreR + 0.05, 0, -Math.PI / 2);
    addEmitterHousing(-(boreR + 0.05), 0, Math.PI / 2);

    // Rotor interno visible dentro del túnel (tubo RX cilíndrico + colimador + arco detector)
    const tubeHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.28, 16), chromeMat);
    tubeHousing.rotation.z = Math.PI / 2;
    tubeHousing.position.set(0, 0.60, 0);
    const collimator = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.14), darkMat);
    collimator.position.set(0, 0.51, 0);
    const detectorArc = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.07, 0.24), blueMat);
    detectorArc.position.set(0, -0.60, 0);
    const detectorRimL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.22), chromeMat);
    detectorRimL.position.set(0.28, -0.56, 0);
    detectorRimL.rotation.z = 0.28;
    const detectorRimR = detectorRimL.clone();
    detectorRimR.position.x = -0.28;
    detectorRimR.rotation.z = -0.28;

    this.rotorRing.add(tubeHousing, collimator, detectorArc, detectorRimL, detectorRimR);
    this.gantryPivot.add(this.rotorRing);
  }

  _buildTable() {
    const baseDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });
    const shroudWhiteMat = new THREE.MeshStandardMaterial({ color: 0xe8eef5, roughness: 0.34, metalness: 0.1 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.78 });
    const carbonMat = new THREE.MeshStandardMaterial({
      map: this._makeCarbonTexture(),
      roughness: 0.34,
      metalness: 0.32,
    });
    const mattressMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.68, metalness: 0.05 });
    const seamMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72 });
    const velcroMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.6 });

    // Pedestal motorizado de doble etapa (delante del gantry)
    const floorPlate = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.08, 1.24), baseDarkMat);
    floorPlate.position.set(0, 0.04, 1.48);
    floorPlate.castShadow = true;
    floorPlate.receiveShadow = true;
    this.tableGroup.add(floorPlate);

    // Pedales laterales de accionamiento con el pie
    [-0.44, 0.44].forEach((px) => {
      const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.38), chromeMat);
      pedal.position.set(px, 0.06, 1.48);
      this.tableGroup.add(pedal);
    });

    // Etapa 1: carcasa inferior fija del pedestal
    const stage1 = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.56, 0.96), shroudWhiteMat);
    stage1.position.set(0, 0.36, 1.48);
    stage1.castShadow = true;
    stage1.receiveShadow = true;
    this.tableGroup.add(stage1);

    const stage1Trim = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.06, 0.98), baseDarkMat);
    stage1Trim.position.set(0, 0.62, 1.48);
    this.tableGroup.add(stage1Trim);

    // Etapa 2: columna telescópica interna + carro de soporte que sigue a tableTop.position.y
    this.liftCol = new THREE.Group();
    const stage2Core = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.72), shroudWhiteMat);
    stage2Core.castShadow = true;
    stage2Core.receiveShadow = true;
    this.liftCol.add(stage2Core);

    // Pistones cromados gemelos
    [-0.17, 0.17].forEach((px) => {
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.64, 12), chromeMat);
      piston.position.set(px, 0.04, -0.34);
      this.liftCol.add(piston);
    });

    // Cuna/carro superior que recibe el tablero deslizante
    const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.08, 1.12), baseDarkMat);
    carriage.position.set(0, 0.32, -0.10);
    carriage.castShadow = true;
    this.liftCol.add(carriage);

    this.liftCol.position.set(0, 0.70, 1.48);
    this.tableGroup.add(this.liftCol);
    this.group.add(this.tableGroup);

    // Tablero curvo de fibra de carbono (superficie superior del colchón en y = +0.04 local de tableTop)
    const cradleLen = 2.36;
    const cradleShape = new THREE.Shape();
    cradleShape.moveTo(-0.39, 0.025);
    cradleShape.quadraticCurveTo(-0.37, -0.055, -0.26, -0.068);
    cradleShape.lineTo(0.26, -0.068);
    cradleShape.quadraticCurveTo(0.37, -0.055, 0.39, 0.025);
    cradleShape.lineTo(0.355, 0.034);
    cradleShape.quadraticCurveTo(0.33, -0.002, 0.28, -0.004);
    cradleShape.lineTo(-0.28, -0.004);
    cradleShape.quadraticCurveTo(-0.33, -0.002, -0.355, 0.034);
    cradleShape.closePath();

    const cradleGeo = new THREE.ExtrudeGeometry(cradleShape, {
      depth: cradleLen,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.008,
      bevelSegments: 2,
      curveSegments: 14,
    });
    cradleGeo.translate(0, 0, -cradleLen / 2);

    const cradleMesh = new THREE.Mesh(cradleGeo, carbonMat);
    cradleMesh.castShadow = true;
    cradleMesh.receiveShadow = true;
    this.tableTop.add(cradleMesh);

    // Rieles metálicos laterales para accesorios y correas
    [-0.398, 0.398].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.026, cradleLen - 0.08), chromeMat);
      rail.position.set(rx, 0.015, 0);
      this.tableTop.add(rail);
    });

    // Colchón acolchado con bordes anatómicos (parte superior plana en y = +0.04)
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.042, 2.22), mattressMat);
    mattress.position.set(0, 0.019, 0);
    mattress.receiveShadow = true;
    this.tableTop.add(mattress);

    // Costuras transversales acolchadas en la superficie del colchón
    for (let z = -0.85; z <= 0.85; z += 0.34) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.004, 0.016), seamMat);
      seam.position.set(0, 0.041, z);
      this.tableTop.add(seam);
    }

    // Cojines laterales bajos del colchón
    [-0.305, 0.305].forEach((bx) => {
      const bolster = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.20, 10), mattressMat);
      bolster.rotation.x = Math.PI / 2;
      bolster.position.set(bx, 0.032, 0);
      this.tableTop.add(bolster);
    });

    // Correas de inmovilización con hebillas en los rieles laterales (torácica y femoral)
    [-0.18, 0.56].forEach((sz) => {
      [-1, 1].forEach((side) => {
        // Hebilla de anclaje al riel
        const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.036, 0.068), chromeMat);
        buckle.position.set(side * 0.402, 0.024, sz);
        this.tableTop.add(buckle);

        // Banda de correa doblada sobre el borde del tablero (sin obstruir al paciente)
        const strapSide = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.014, 0.058), strapMat);
        strapSide.position.set(side * 0.365, 0.044, sz);
        strapSide.rotation.z = -side * 0.18;
        this.tableTop.add(strapSide);

        // Lengüeta azul de velcro de liberación rápida
        const tab = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.015, 0.056), velcroMat);
        tab.position.set(side * 0.338, 0.047, sz);
        this.tableTop.add(tab);
      });
    });

    this.tableTop.position.set(0, ISOCENTER_Y - 0.14, LASER_LOCAL_Z);
    this.group.add(this.tableTop);
  }

  _buildLasers() {
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xff1744,
      transparent: true,
      opacity: 0.95,
    });
    const sheetMat = new THREE.MeshBasicMaterial({
      color: 0xff2a55,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // Láser sagital medio (plano vertical X = 0)
    const sagTopBeam = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.006, 1.66), coreMat);
    sagTopBeam.position.set(0, ISOCENTER_Y + 0.72, LASER_LOCAL_Z);
    const sagDropBeam = new THREE.Mesh(new THREE.BoxGeometry(0.006, 1.05, 0.006), coreMat);
    sagDropBeam.position.set(0, ISOCENTER_Y + 0.22, LASER_LOCAL_Z);
    const sagCenterLine = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.007, 1.66), coreMat);
    sagCenterLine.position.set(0, ISOCENTER_Y + 0.16, LASER_LOCAL_Z);
    const sagSheet = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 0.98), sheetMat);
    sagSheet.rotation.y = Math.PI / 2;
    sagSheet.position.set(0, ISOCENTER_Y + 0.24, LASER_LOCAL_Z);

    // Láser coronal (plano horizontal a la altura exacta del isocentro Y = ISOCENTER_Y)
    const corCross = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.006, 0.006), coreMat);
    corCross.position.set(0, ISOCENTER_Y, LASER_LOCAL_Z);
    const corLineL = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.007, 1.72), coreMat);
    corLineL.position.set(-0.42, ISOCENTER_Y, LASER_LOCAL_Z);
    const corLineR = corLineL.clone();
    corLineR.position.x = 0.42;
    const corSheet = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 1.68), sheetMat);
    corSheet.rotation.x = Math.PI / 2;
    corSheet.position.set(0, ISOCENTER_Y, LASER_LOCAL_Z);

    // Láser axial (plano transversal Z = LASER_LOCAL_Z)
    const axRing = new THREE.Mesh(new THREE.RingGeometry(0.655, 0.668, 48), coreMat);
    axRing.position.set(0, ISOCENTER_Y, LASER_LOCAL_Z);
    const axGlowRing = new THREE.Mesh(new THREE.RingGeometry(0.635, 0.688, 48), sheetMat);
    axGlowRing.position.set(0, ISOCENTER_Y, LASER_LOCAL_Z);
    const axTopRay = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.006, 0.006), coreMat);
    axTopRay.position.set(0, ISOCENTER_Y + 0.34, LASER_LOCAL_Z);

    this.laserGroup.add(
      sagTopBeam,
      sagDropBeam,
      sagCenterLine,
      sagSheet,
      corCross,
      corLineL,
      corLineR,
      corSheet,
      axRing,
      axGlowRing,
      axTopRay
    );
    this.laserGroup.visible = false;
    this.group.add(this.laserGroup);
  }

  /** Actualiza la pantalla digital del gantry (solo redibuja el canvas cuando cambian los valores). */
  setDisplayData(data = {}) {
    if (!data || typeof data !== 'object') return;
    const d = this._displayData;
    if (typeof data.tableYCm === 'number') d.tableYCm = data.tableYCm;
    if (typeof data.tableZCm === 'number') d.tableZCm = data.tableZCm;
    if (typeof data.tiltDeg === 'number') d.tiltDeg = data.tiltDeg;
    if (typeof data.kV === 'number') d.kV = data.kV;
    if (typeof data.mAs === 'number') d.mAs = data.mAs;
    if (typeof data.lasersOn === 'boolean') d.lasersOn = data.lasersOn;
    if (typeof data.xrayActive === 'boolean') d.xrayActive = data.xrayActive;
    this._redrawGantryDisplay(false);
  }

  setState({ tableYCm, tableZCm, tiltDeg, lasersOn } = {}) {
    if (typeof tableYCm === 'number') this._targetYCm = tableYCm;
    if (typeof tableZCm === 'number') this._targetZCm = tableZCm;
    if (typeof tiltDeg === 'number') this._targetTiltDeg = tiltDeg;
    if (typeof lasersOn === 'boolean') {
      this._lasersOn = lasersOn;
      this.laserGroup.visible = lasersOn;
      if (this.laserEmitterLedMat) {
        this.laserEmitterLedMat.color.setHex(lasersOn ? 0xff1744 : 0x7f1d1d);
        this.laserEmitterLedMat.emissive.setHex(lasersOn ? 0xff1744 : 0x450a0a);
        this.laserEmitterLedMat.emissiveIntensity = lasersOn ? 2.0 : 0.35;
      }
    }
    this.setDisplayData({ tableYCm, tableZCm, tiltDeg, lasersOn });
  }

  setXRayActive(active) {
    this._xrayActive = !!active;
    if (active) {
      if (this.rxRingMat) {
        this.rxRingMat.color.setHex(0xf59e0b);
        this.rxRingMat.emissive.setHex(0xef4444);
        this.rxRingMat.emissiveIntensity = 1.9;
      }
      if (this.statusLedMat) {
        this.statusLedMat.color.setHex(0xf59e0b);
        this.statusLedMat.emissive.setHex(0xf59e0b);
      }
      if (this.boreHaloMat) {
        this.boreHaloMat.color.setHex(0xf59e0b);
        this.boreHaloMat.emissive.setHex(0xea580c);
        this.boreHaloMat.emissiveIntensity = 2.0;
      }
      this._spinSpeed = 10.5;
    } else {
      if (this.rxRingMat) {
        this.rxRingMat.color.setHex(0x38bdf8);
        this.rxRingMat.emissive.setHex(0x0284c7);
        this.rxRingMat.emissiveIntensity = 0.75;
      }
      if (this.statusLedMat) {
        this.statusLedMat.color.setHex(0x22d3ee);
        this.statusLedMat.emissive.setHex(0x06b6d4);
      }
      if (this.boreHaloMat) {
        this.boreHaloMat.color.setHex(0x22d3ee);
        this.boreHaloMat.emissive.setHex(0x06b6d4);
        this.boreHaloMat.emissiveIntensity = 0.95;
      }
      this._spinSpeed = 0.3;
    }
    this.setDisplayData({ xrayActive: this._xrayActive });
  }

  playScanAnimation(durationSec = 2.4, onDone) {
    this.setXRayActive(true);
    this._scanAnim = {
      t: 0,
      dur: durationSec,
      startZCm: this._curZCm,
      onDone,
    };
  }

  setGantryTransparent(enabled, opacity = 0.14) {
    this._gantryTransparent = !!enabled;
    for (const grp of [this.gantryBaseGroup, this.gantryPivot]) {
      if (!grp) continue;
      grp.traverse((o) => {
        if (!o.isMesh) return;
        if (o.userData._origCastShadow === undefined) {
          o.userData._origCastShadow = o.castShadow;
        }
        o.castShadow = this._gantryTransparent ? false : o.userData._origCastShadow;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          if (!m.userData._origVis) {
            m.userData._origVis = {
              transparent: m.transparent,
              opacity: m.opacity,
              depthWrite: m.depthWrite,
            };
          }
          const orig = m.userData._origVis;
          if (this._gantryTransparent) {
            m.transparent = true;
            m.opacity = Math.min(orig.opacity, opacity);
            m.depthWrite = false;
          } else {
            m.transparent = orig.transparent;
            m.opacity = orig.opacity;
            m.depthWrite = orig.depthWrite;
          }
          m.needsUpdate = true;
        }
      });
    }
    this.rotorRing.visible = !this._gantryTransparent;
  }

  isGantryTransparent() {
    return this._gantryTransparent;
  }

  getFocusPoint() {
    const p = new THREE.Vector3(0, ISOCENTER_Y, LASER_LOCAL_Z);
    this.group.localToWorld(p);
    return p;
  }

  /** Hook listo para reemplazar la carcasa del gantry por un .glb exportado de Meshy. */
  async replaceGantryWithGLB(assetLoader, url) {
    const model = await assetLoader.load(url);
    this.gantryPivot.clear();
    this.gantryPivot.add(model, this.rotorRing);
  }

  update(dt) {
    this._animTime += dt;
    const k = Math.min(1, dt * 10);
    let zCmTarget = this._targetZCm;

    if (this._scanAnim) {
      this._scanAnim.t += dt;
      const p = Math.min(1, this._scanAnim.t / this._scanAnim.dur);
      // Barrido helicoidal suave de la mesa entrando por el túnel
      zCmTarget = this._scanAnim.startZCm + Math.sin(p * Math.PI) * 18;
      if (p >= 1) {
        const cb = this._scanAnim.onDone;
        this._scanAnim = null;
        this.setXRayActive(false);
        cb?.();
      }
    }

    this._curYCm += (this._targetYCm - this._curYCm) * k;
    this._curZCm += (zCmTarget - this._curZCm) * k;
    this._curTiltDeg += (this._targetTiltDeg - this._curTiltDeg) * k;

    const topY = (ISOCENTER_Y - 0.14) + this._curYCm * CM_TO_WORLD;
    this.tableTop.position.y = topY;
    this.tableTop.position.z = LASER_LOCAL_Z - this._curZCm * CM_TO_WORLD;

    // Acompañar con el pedestal telescópico de doble etapa
    if (this.liftCol) {
      this.liftCol.position.y = Math.max(0.42, topY - 0.42);
    }
    this.gantryPivot.rotation.x = THREE.MathUtils.degToRad(this._curTiltDeg);

    // Pulso luminoso del halo LED del bore y barra RX
    if (this.boreHaloMat) {
      if (this._xrayActive) {
        const pulse = 0.5 + 0.5 * Math.sin(this._animTime * 9.0);
        this.boreHaloMat.color.setRGB(0.96, 0.35 + 0.30 * pulse, 0.08);
        this.boreHaloMat.emissive.setRGB(0.96, 0.22 + 0.36 * pulse, 0.04);
        this.boreHaloMat.emissiveIntensity = 1.45 + pulse * 1.15;
        if (this.rxRingMat) {
          this.rxRingMat.emissiveIntensity = 1.4 + pulse * 1.2;
        }
      } else {
        const calm = Math.sin(this._animTime * 2.2) * 0.16;
        this.boreHaloMat.emissiveIntensity = 0.92 + calm;
      }
    }

    this.rotorRing.rotation.z += dt * this._spinSpeed;
  }
}
