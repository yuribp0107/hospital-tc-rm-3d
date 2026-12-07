// MRIScanner.js — Resonador Magnético Superconductor 3.0T con túnel profundo, bobinas RF modulares, camilla deslizante y pantalla LCD
import * as THREE from 'three';

export const MRI_BORE_Y = 1.18;        // Altura del isocentro magnético (centro del túnel)
export const MRI_TABLE_Y = 0.88;       // Altura exacta de montaje de tableTop para VoxelPatient
export const MRI_TABLE_HOME_Z = 2.24;  // Posición Z local de reposo/carga de la camilla fuera del túnel
export const MRI_LASER_LOCAL_Z = 1.22; // Plano Z local de la cruceta láser frontal

const COIL_LABELS = {
  none: 'SIN BOBINA',
  head: 'CRÁNEO 64ch',
  body: 'CUERPO 18ch',
  knee: 'RODILLA 15ch',
  spine: 'COLUMNA 32ch',
  shoulder: 'HOMBRO 16ch',
  wrist: 'MUÑECA 16ch',
};

const COIL_ISOCENTER_Z = {
  none: -1.65,
  head: -1.32,      // lleva cabeza (z=-0.92 local) al isocentro z=0 (2.24 - 1.32 - 0.92 = 0)
  body: -2.06,      // lleva torso (z=-0.18 local) al isocentro z=0
  knee: -2.88,      // lleva rodilla (z=+0.72 local) hacia el isocentro
  spine: -2.06,     // lleva columna toracolumbar al isocentro z=0
  shoulder: -1.88,  // lleva hombro (z=-0.36 local) al isocentro z=0
  wrist: -1.08,
};

function normalizeCoilId(raw) {
  if (!raw || typeof raw !== 'string') return 'none';
  const s = raw.toLowerCase().trim();
  if (s === 'none' || s === 'ninguna' || s === 'off') return 'none';
  if (s.includes('head') || s.includes('crane') || s.includes('cabez') || s.includes('cerebr') || s.includes('neuro')) return 'head';
  if (s.includes('body') || s.includes('cuerp') || s.includes('torax') || s.includes('abdom') || s.includes('pelv') || s.includes('torso')) return 'body';
  if (s.includes('knee') || s.includes('rodill') || s.includes('extrem')) return 'knee';
  if (s.includes('spine') || s.includes('column') || s.includes('lumb') || s.includes('cerv') || s.includes('dorsal')) return 'spine';
  if (s.includes('shoulder') || s.includes('hombr')) return 'shoulder';
  if (s.includes('wrist') || s.includes('munec') || s.includes('muñec') || s.includes('hand') || s.includes('mano') || s.includes('carpo')) return 'wrist';
  return 'none';
}

export class MRIScanner {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'MRIScanner3T';

    this.magnetGroup = new THREE.Group();
    this.tableGroup = new THREE.Group();
    this.tableTop = new THREE.Group();
    this.tableTop.name = 'MRITableTop';
    this.laserGroup = new THREE.Group();
    this.laserGroup.name = 'MRILaserGroup';

    this.group.add(this.magnetGroup, this.tableGroup, this.tableTop, this.laserGroup);

    this.coils = {
      head: null,
      body: null,
      knee: null,
      spine: null,
      shoulder: null,
      wrist: null,
    };
    this.rfPadsGroup = null;

    this._activeCoil = 'none';
    this._coilConfig = '';
    this._orientation = 'HFS';
    this._targetTableZ = 0; // desplazamiento relativo desde MRI_TABLE_HOME_Z (negativo = entra al bore hacia -Z)
    this._curTableZ = 0;
    this._targetTableX = 0; // desplazamiento lateral en metros (+X/-X)
    this._curTableX = 0;
    this._rfPads = false;
    this._magnetTransparent = false;
    this._scanning = false;
    this._lasersOn = true;
    this._animTime = 0;

    // Estado cacheado de pantalla frontal de campo magnético (redibujo bajo demanda)
    this._displayState = {
      coil: 'none',
      tableZ: 0,
      scanning: false,
      lasersOn: true,
      sequence: 'T2 TSE / FLAIR',
      region: 'LISTO',
      sarLabel: 'SAR OK',
    };
    this._lastDisplayKey = '';
    this._displayCanvas = null;
    this._displayCtx = null;
    this._displayTex = null;

    this._buildMagnet();
    this._buildTable();
    this._buildCoils();
    this._buildLasers();
    this.setCoil('none');
    this._redrawDisplay(true);
  }

  _makeCarbonTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#182132';
    g.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
      for (let x = 0; x < 64; x += 8) {
        const alt = ((x + y) / 8) % 2 === 0;
        g.fillStyle = alt ? '#233049' : '#111827';
        g.fillRect(x, y, 6, 4);
        g.fillStyle = alt ? '#2d3f60' : '#1a2538';
        g.fillRect(x + 2, y + 4, 6, 4);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 22);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _createDisplayTexture() {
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

  _makeBadgeTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#0f172a';
    g.fillRect(0, 0, 256, 64);
    g.strokeStyle = '#6366f1';
    g.lineWidth = 4;
    g.strokeRect(2, 2, 252, 60);
    g.fillStyle = '#a5b4fc';
    g.font = 'bold 28px system-ui, -apple-system, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('RADFLIX 3.0T', 128, 33);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildDisplayKey(d) {
    const zCm = Math.round((Number(d.tableZ) || 0) * 100);
    return `${d.coil}|${zCm}|${d.scanning ? 1 : 0}|${d.lasersOn ? 1 : 0}|${d.sequence}|${d.region}|${d.sarLabel}`;
  }

  _redrawDisplay(force = false) {
    if (!this._displayCtx || !this._displayTex) return;
    const d = this._displayState;
    const key = this._buildDisplayKey(d);
    if (!force && key === this._lastDisplayKey) return;
    this._lastDisplayKey = key;

    const g = this._displayCtx;
    const W = this._displayCanvas.width;
    const H = this._displayCanvas.height;

    // Fondo OLED clínico azul-índigo oscuro
    g.fillStyle = '#070b1a';
    g.fillRect(0, 0, W, H);

    g.strokeStyle = d.scanning ? '#d946ef' : '#6366f1';
    g.lineWidth = 4;
    g.strokeRect(6, 6, W - 12, H - 12);

    // Encabezado principal: 3.0T · B0 ACTIVO · SAR OK
    g.fillStyle = d.scanning ? '#3b0764' : '#131d3b';
    g.fillRect(10, 10, W - 20, 54);

    g.fillStyle = '#e0e7ff';
    g.font = 'bold 23px system-ui, -apple-system, sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(`3.0T · B0 ACTIVO · ${d.sarLabel}`, 20, 37);

    // Indicador de estado RF
    const pillColor = d.scanning ? '#c026d3' : '#10b981';
    g.fillStyle = pillColor;
    g.fillRect(W - 152, 18, 130, 38);
    g.fillStyle = '#ffffff';
    g.font = 'bold 18px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(d.scanning ? 'RF TX ON' : '● LISTO', W - 87, 37);

    const drawBox = (x, y, w, h, title, value, color) => {
      g.fillStyle = '#0e1630';
      g.fillRect(x, y, w, h);
      g.strokeStyle = '#283566';
      g.lineWidth = 2;
      g.strokeRect(x, y, w, h);

      g.fillStyle = '#94a3b8';
      g.font = 'bold 16px system-ui, sans-serif';
      g.textAlign = 'left';
      g.fillText(title, x + 12, y + 22);

      g.fillStyle = color;
      g.font = 'bold 26px ui-monospace, Consolas, monospace';
      g.textAlign = 'left';
      g.fillText(value, x + 12, y + 56);
    };

    const coilTxt = COIL_LABELS[d.coil] || 'SIN BOBINA';
    const zCm = Math.round((Number(d.tableZ) || 0) * 100);
    const zTxt = `${zCm >= 0 ? '+' : ''}${zCm} cm`;

    drawBox(18, 78, 250, 82, 'BOBINA RF ACTIVA', coilTxt, d.coil === 'none' ? '#94a3b8' : '#c084fc');
    drawBox(280, 78, 214, 82, 'MESA Z (ISO)', zTxt, '#38bdf8');

    const seqTxt = String(d.sequence || 'T2 TSE').slice(0, 18);
    const regTxt = String(d.region || 'LISTO').slice(0, 14);
    drawBox(18, 172, 274, 82, 'SECUENCIA / PROTOCOLO', seqTxt, '#a5f3fc');
    drawBox(304, 172, 190, 82, 'REGIÓN', regTxt, '#f0abfc');

    // Barra inferior de criógeno He y láser
    g.fillStyle = '#0a1126';
    g.fillRect(18, 268, W - 36, 50);
    g.strokeStyle = '#283566';
    g.lineWidth = 2;
    g.strokeRect(18, 268, W - 36, 50);

    g.fillStyle = d.lasersOn ? '#f43f5e' : '#475569';
    g.beginPath();
    g.arc(42, 293, 9, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = d.lasersOn ? '#fda4af' : '#64748b';
    g.font = 'bold 18px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText(d.lasersOn ? 'LÁSER: ON' : 'LÁSER: OFF', 60, 294);

    g.fillStyle = '#818cf8';
    g.font = 'bold 17px ui-monospace, Consolas, monospace';
    g.textAlign = 'right';
    g.fillText('He LÍQ 98% · 4.2 K', W - 28, 294);

    this._displayTex.needsUpdate = true;
  }

  _buildMagnet() {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.28, metalness: 0.1 });
    const silverMat = new THREE.MeshStandardMaterial({ color: 0xd4dde8, roughness: 0.3, metalness: 0.48 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.82 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.3 });
    const innerBoreMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.55,
      metalness: 0.15,
      side: THREE.BackSide,
    });
    const royalTrimMat = new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.32, metalness: 0.28 });
    const hazardYellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });

    // Base sólida en el piso (~2.35m ancho x 2.26m largo)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.20, 2.26), darkMat);
    plinth.position.set(0, 0.10, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    this.magnetGroup.add(plinth);

    const plinthTrim = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.04, 2.30), chromeMat);
    plinthTrim.position.set(0, 0.21, 0);
    this.magnetGroup.add(plinthTrim);

    // Carcasa principal del criostato superconductor 3.0T (ExtrudeGeometry profundo ~2.30m Z, ~2.35m X, ~2.35m Y)
    const halfW = 1.175;
    const botY = 0.20;
    const topY = 2.35;
    const rBot = 0.24;
    const rTop = 0.68;

    const shape = new THREE.Shape();
    shape.moveTo(-halfW + rBot, botY);
    shape.lineTo(halfW - rBot, botY);
    shape.absarc(halfW - rBot, botY + rBot, rBot, -Math.PI / 2, 0, false);
    shape.lineTo(halfW, topY - rTop);
    shape.absarc(halfW - rTop, topY - rTop, rTop, 0, Math.PI / 2, false);
    shape.lineTo(-halfW + rTop, topY);
    shape.absarc(-halfW + rTop, topY - rTop, rTop, Math.PI / 2, Math.PI, false);
    shape.lineTo(-halfW, botY + rBot);
    shape.absarc(-halfW + rBot, botY + rBot, rBot, Math.PI, Math.PI * 1.5, false);

    const boreR = 0.58;
    const boreHole = new THREE.Path();
    boreHole.absarc(0, MRI_BORE_Y, boreR, 0, Math.PI * 2, true);
    shape.holes.push(boreHole);

    const bodyDepth = 2.16;
    const housingGeo = new THREE.ExtrudeGeometry(shape, {
      depth: bodyDepth,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.045,
      bevelSegments: 5,
      curveSegments: 36,
    });
    housingGeo.translate(0, 0, -bodyDepth / 2);

    const housing = new THREE.Mesh(housingGeo, whiteMat);
    housing.castShadow = true;
    housing.receiveShadow = true;
    this.magnetGroup.add(housing);

    // Banda central metálica plateada envolvente (identidad clínica de imán 3.0T)
    const bandHalfW = halfW + 0.05;
    const bandTopY = topY + 0.05;
    const bandShape = new THREE.Shape();
    bandShape.moveTo(-bandHalfW + rBot, botY);
    bandShape.lineTo(bandHalfW - rBot, botY);
    bandShape.absarc(bandHalfW - rBot, botY + rBot, rBot, -Math.PI / 2, 0, false);
    bandShape.lineTo(bandHalfW, bandTopY - rTop);
    bandShape.absarc(bandHalfW - rTop, bandTopY - rTop, rTop, 0, Math.PI / 2, false);
    bandShape.lineTo(-bandHalfW + rTop, bandTopY);
    bandShape.absarc(-bandHalfW + rTop, bandTopY - rTop, rTop, Math.PI / 2, Math.PI, false);
    bandShape.lineTo(-bandHalfW, botY + rBot);
    bandShape.absarc(-bandHalfW + rBot, botY + rBot, rBot, Math.PI, Math.PI * 1.5, false);
    const bandHole = new THREE.Path();
    bandHole.absarc(0, MRI_BORE_Y, boreR + 0.04, 0, Math.PI * 2, true);
    bandShape.holes.push(bandHole);

    const bandGeo = new THREE.ExtrudeGeometry(bandShape, {
      depth: 1.16,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.012,
      bevelSegments: 2,
      curveSegments: 32,
    });
    bandGeo.translate(0, 0, -0.58);
    const silverBand = new THREE.Mesh(bandGeo, silverMat);
    silverBand.castShadow = true;
    silverBand.receiveShadow = true;
    this.magnetGroup.add(silverBand);

    // Rejillas laterales de ventilación del criostato
    [-1, 1].forEach((side) => {
      const ventPanel = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.72, 1.04), darkMat);
      ventPanel.position.set(side * (bandHalfW + 0.018), 0.96, 0);
      this.magnetGroup.add(ventPanel);
    });

    // Revestimiento interior oscuro del túnel (bore profundo)
    const boreLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(boreR - 0.004, boreR - 0.004, bodyDepth + 0.06, 48, 1, true),
      innerBoreMat
    );
    boreLiner.rotation.x = Math.PI / 2;
    boreLiner.position.set(0, MRI_BORE_Y, 0);
    this.magnetGroup.add(boreLiner);

    // Tiras LED interiores sutiles a lo largo del túnel oscuro
    this.innerLedMat = new THREE.MeshStandardMaterial({
      color: 0xa5b4fc,
      emissive: 0x6366f1,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    [-0.65, 0.65].forEach((ang) => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.018, bodyDepth - 0.14), this.innerLedMat);
      const rStrip = boreR - 0.024;
      strip.position.set(Math.sin(ang) * rStrip, MRI_BORE_Y + Math.cos(ang) * rStrip, 0);
      strip.rotation.z = -ang;
      this.magnetGroup.add(strip);
    });

    // Anillo frontal decorativo azul real alrededor del embudo del bore
    const frontZ = bodyDepth / 2 + 0.07; // +1.15
    const frontAccent = new THREE.Mesh(new THREE.TorusGeometry(boreR + 0.03, 0.024, 14, 56), royalTrimMat);
    frontAccent.position.set(0, MRI_BORE_Y, frontZ);
    const rearAccent = new THREE.Mesh(new THREE.TorusGeometry(boreR + 0.03, 0.024, 14, 56), royalTrimMat);
    rearAccent.position.set(0, MRI_BORE_Y, -frontZ);
    this.magnetGroup.add(frontAccent, rearAccent);

    // Halo LED del bore iluminado en violeta / azul real (pulsa al adquirir)
    this.boreHaloMat = new THREE.MeshStandardMaterial({
      color: 0x818cf8,
      emissive: 0x6366f1,
      emissiveIntensity: 1.15,
      roughness: 0.2,
      metalness: 0.1,
    });
    const frontHalo = new THREE.Mesh(new THREE.TorusGeometry(boreR - 0.018, 0.024, 16, 60), this.boreHaloMat);
    frontHalo.position.set(0, MRI_BORE_Y, bodyDepth / 2 - 0.01);
    const rearHalo = new THREE.Mesh(new THREE.TorusGeometry(boreR - 0.018, 0.02, 14, 52), this.boreHaloMat);
    rearHalo.position.set(0, MRI_BORE_Y, -(bodyDepth / 2 - 0.02));
    this.magnetGroup.add(frontHalo, rearHalo);

    // Emblema superior frontal "RADFLIX 3.0T"
    const badgeMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.155),
      new THREE.MeshBasicMaterial({ map: this._makeBadgeTexture() })
    );
    badgeMesh.position.set(0, 2.02, frontZ + 0.008);
    this.magnetGroup.add(badgeMesh);

    // Pantalla frontal LCD de campo magnético (mejilla frontal derecha +X mirando a +Z)
    const displayTex = this._createDisplayTexture();
    const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.30, 0.028), darkMat);
    screenBezel.position.set(0.86, 1.48, frontZ);
    const screenPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.405, 0.27),
      new THREE.MeshBasicMaterial({ map: displayTex })
    );
    screenPlane.position.set(0.86, 1.48, frontZ + 0.016);
    this.magnetGroup.add(screenBezel, screenPlane);

    // Paneles táctiles de control + botón de parada de mesa en mejillas frontales
    const buildPod = (xPos, yPos) => {
      const pod = new THREE.Group();
      pod.position.set(xPos, yPos, frontZ);
      pod.add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.022), darkMat));
      const cols = [0x818cf8, 0x38bdf8, 0x22c55e, 0xf43f5e];
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(
          new THREE.BoxGeometry(0.036, 0.036, 0.014),
          new THREE.MeshStandardMaterial({ color: cols[i], emissive: cols[i], emissiveIntensity: 0.45, roughness: 0.3 })
        );
        b.position.set(-0.072 + i * 0.048, 0.02, 0.014);
        pod.add(b);
      }
      const rocker = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.026, 0.014), chromeMat);
      rocker.position.set(0, -0.04, 0.014);
      pod.add(rocker);
      return pod;
    };
    this.magnetGroup.add(buildPod(0.86, 1.18));
    this.magnetGroup.add(buildPod(-0.86, 1.32));

    // Botón de parada de emergencia de mesa (hongo rojo con anillo amarillo)
    const eStopRing = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.016, 16), hazardYellowMat);
    eStopRing.rotation.x = Math.PI / 2;
    eStopRing.position.set(-0.86, 1.08, frontZ + 0.006);
    const eStopBtn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.026, 0.03, 16),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3 })
    );
    eStopBtn.rotation.x = Math.PI / 2;
    eStopBtn.position.set(-0.86, 1.08, frontZ + 0.02);
    this.magnetGroup.add(eStopRing, eStopBtn);

    // Emisores físicos de la cruceta láser frontal
    this.laserLedMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xf43f5e,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    const addLaserPod = (x, y, rotZ = 0) => {
      const pod = new THREE.Group();
      pod.position.set(x, y, frontZ + 0.03);
      pod.rotation.z = rotZ;
      pod.add(new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.055, 0.07), darkMat));
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.018, 12), this.laserLedMat);
      lens.position.set(0, -0.03, 0.016);
      pod.add(lens);
      this.magnetGroup.add(pod);
    };
    addLaserPod(0, MRI_BORE_Y + boreR + 0.05, 0);
    addLaserPod(boreR + 0.05, MRI_BORE_Y, -Math.PI / 2);
    addLaserPod(-(boreR + 0.05), MRI_BORE_Y, Math.PI / 2);

    // Tubo superior de escape de criógeno / Quench hasta y = 4.2
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.32, 0.34, 20), silverMat);
    turret.position.set(0, 2.50, -0.22);
    turret.castShadow = true;
    this.magnetGroup.add(turret);

    const turretCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.30, 0.07, 20), darkMat);
    turretCollar.position.set(0, 2.66, -0.22);
    this.magnetGroup.add(turretCollar);

    // Ducto principal de quench (de y = 2.66 hasta y = 4.20)
    const quenchPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 1.54, 20), chromeMat);
    quenchPipe.position.set(0, 3.43, -0.22);
    quenchPipe.castShadow = true;
    this.magnetGroup.add(quenchPipe);

    // Banda amarilla de advertencia criogénica + brida superior en y = 4.20
    const cryoBand = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.142, 0.14, 20), hazardYellowMat);
    cryoBand.position.set(0, 3.18, -0.22);
    const topFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.06, 20), darkMat);
    topFlange.position.set(0, 4.17, -0.22);
    this.magnetGroup.add(cryoBand, topFlange);

    // Línea auxiliar de retorno de helio / cabeza fría
    const coldHead = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.52, 14), silverMat);
    coldHead.position.set(0.24, 3.42, -0.22);
    const bridgeClamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.12), darkMat);
    bridgeClamp.position.set(0.12, 3.55, -0.22);
    this.magnetGroup.add(coldHead, bridgeClamp);
  }

  _buildTable() {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xeef2f7, roughness: 0.34, metalness: 0.12 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.32 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.78 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.35, metalness: 0.2 });
    const carbonMat = new THREE.MeshStandardMaterial({
      map: this._makeCarbonTexture(),
      roughness: 0.36,
      metalness: 0.28,
    });
    const mattressMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.68, metalness: 0.05 });

    // Pedestal acoplable RM delante del imán (Z local: +1.22 .. +3.30, centro +2.26)
    const baseFoot = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.10, 2.08), darkMat);
    baseFoot.position.set(0, 0.05, 2.26);
    baseFoot.castShadow = true;
    baseFoot.receiveShadow = true;
    this.tableGroup.add(baseFoot);

    const pedBody = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 1.92), whiteMat);
    pedBody.position.set(0, 0.44, 2.26);
    pedBody.castShadow = true;
    pedBody.receiveShadow = true;
    this.tableGroup.add(pedBody);

    // Franja lateral azul-violeta RM + carro deslizante superior bajo y = 0.88
    [-0.345, 0.345].forEach((sx) => {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.08, 1.76), accentMat);
      stripe.position.set(sx, 0.64, 2.26);
      this.tableGroup.add(stripe);
    });

    const guideTrack = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.06, 2.10), darkMat);
    guideTrack.position.set(0, 0.80, 2.24);
    this.tableGroup.add(guideTrack);

    // Puente de soporte dentro de la base del bore para acompañar el tablero deslizante
    const boreRail = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 2.18), darkMat);
    boreRail.position.set(0, 0.78, 0);
    this.tableGroup.add(boreRail);

    // Tablero deslizante (this.tableTop en y = 0.88; superficie superior del colchón en y = +0.04 local para VoxelPatient)
    const deckLen = 2.34;
    const deckShape = new THREE.Shape();
    deckShape.moveTo(-0.36, 0.022);
    deckShape.quadraticCurveTo(-0.34, -0.048, -0.24, -0.06);
    deckShape.lineTo(0.24, -0.06);
    deckShape.quadraticCurveTo(0.34, -0.048, 0.36, 0.022);
    deckShape.lineTo(0.325, 0.03);
    deckShape.quadraticCurveTo(0.30, -0.002, 0.26, -0.004);
    deckShape.lineTo(-0.26, -0.004);
    deckShape.quadraticCurveTo(-0.30, -0.002, -0.325, 0.03);
    deckShape.closePath();

    const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
      depth: deckLen,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 12,
    });
    deckGeo.translate(0, 0, -deckLen / 2);

    const deckMesh = new THREE.Mesh(deckGeo, carbonMat);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    this.tableTop.add(deckMesh);

    // Rieles laterales RF + puertos de conexión de bobinas
    [-0.365, 0.365].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.022, deckLen - 0.08), chromeMat);
      rail.position.set(rx, 0.014, 0);
      this.tableTop.add(rail);
    });

    // Conectores RF integrados en la camilla (cabeza y pies)
    [-0.98, 0.98].forEach((pz) => {
      const port = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.028, 0.08), accentMat);
      port.position.set(-0.22, 0.016, pz);
      this.tableTop.add(port);
    });

    // Colchón RM acolchado no-ferromagnético (tope superior en y = +0.04 local)
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 2.20), mattressMat);
    mattress.position.set(0, 0.02, 0);
    mattress.receiveShadow = true;
    this.tableTop.add(mattress);

    this.tableTop.position.set(0, MRI_TABLE_Y, MRI_TABLE_HOME_Z);
  }

  _buildCoils() {
    const coilWhite = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3, metalness: 0.08 });
    const coilGrey = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.15 });
    const coilAccent = new THREE.MeshStandardMaterial({ color: 0x6366f1, roughness: 0.35, metalness: 0.22 });
    const padDark = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72 });
    const ledDotMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    });

    // 1. 'head': Jaula birdcage multicanal cráneo/cuello alrededor de la cabeza (z = -0.92, y = 0.18)
    const headCoil = new THREE.Group();
    headCoil.name = 'CoilHead';
    headCoil.position.set(0, 0, -0.92);

    const hcBase = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.055, 0.42), coilWhite);
    hcBase.position.set(0, 0.068, 0.02);
    hcBase.castShadow = true;
    headCoil.add(hcBase);

    // Anillos arqueados anterior y posterior de la jaula birdcage
    [-0.17, 0.17].forEach((rz) => {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.022, 12, 24, Math.PI), coilWhite);
      arch.position.set(0, 0.17, rz);
      arch.castShadow = true;
      headCoil.add(arch);

      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.214, 0.009, 10, 24, Math.PI), coilAccent);
      trim.position.set(0, 0.17, rz);
      headCoil.add(trim);
    });

    // 6 barrotes RF longitudinales (dejan ventana libre frente a los ojos del paciente)
    const rungAngles = [0.18, 0.62, 1.18, Math.PI - 1.18, Math.PI - 0.62, Math.PI - 0.18];
    for (const a of rungAngles) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.026, 0.38), coilWhite);
      rung.position.set(Math.cos(a) * 0.20, 0.17 + Math.sin(a) * 0.20, 0);
      rung.rotation.z = a - Math.PI / 2;
      rung.castShadow = true;
      headCoil.add(rung);
    }

    // Almohadillas laterales y extensión cervical inferior
    [-0.18, 0.18].forEach((sx) => {
      const sidePad = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.14, 0.34), coilGrey);
      sidePad.position.set(sx, 0.14, 0.01);
      headCoil.add(sidePad);
    });
    const neckBridge = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.14), coilAccent);
    neckBridge.position.set(0, 0.29, 0.22);
    neckBridge.rotation.x = 0.35;
    headCoil.add(neckBridge);

    // Conector RF posterior
    const hcPlug = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.10), coilGrey);
    hcPlug.position.set(-0.18, 0.06, -0.20);
    const hcLed = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.012, 0.022), ledDotMat);
    hcLed.position.set(-0.18, 0.085, -0.20);
    headCoil.add(hcPlug, hcLed);
    this.coils.head = headCoil;

    // 2. 'body': Antena anterior phased-array tórax/pelvis con correas (z = -0.10, sobre torso y = 0.28)
    const bodyCoil = new THREE.Group();
    bodyCoil.name = 'CoilBody';
    bodyCoil.position.set(0, 0, -0.10);

    // Panel central superior + 2 aletas laterales inclinadas formando manta phased-array anatómica
    const bcCenter = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.034, 0.62), coilWhite);
    bcCenter.position.set(0, 0.305, 0);
    bcCenter.castShadow = true;
    bodyCoil.add(bcCenter);

    const bcSpineStripe = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.038, 0.56), coilAccent);
    bcSpineStripe.position.set(0, 0.307, 0);
    bodyCoil.add(bcSpineStripe);

    [-1, 1].forEach((side) => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.58), coilWhite);
      wing.position.set(side * 0.21, 0.265, 0);
      wing.rotation.z = -side * 0.45;
      wing.castShadow = true;
      bodyCoil.add(wing);

      // Almohadillas de elementos phased-array
      [-0.18, 0, 0.18].forEach((ez) => {
        const elem = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.012, 0.14), coilGrey);
        elem.position.set(side * 0.10, 0.324, ez);
        bodyCoil.add(elem);
      });

      // Correas laterales de sujeción a los rieles de la camilla
      [-0.20, 0.20].forEach((sz) => {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.22, 0.048), padDark);
        strap.position.set(side * 0.295, 0.15, sz);
        strap.rotation.z = side * 0.18;
        const clip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.032, 0.056), coilAccent);
        clip.position.set(side * 0.34, 0.042, sz);
        bodyCoil.add(strap, clip);
      });
    });

    const bcLed = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.012, 0.026), ledDotMat);
    bcLed.position.set(0, 0.328, 0.24);
    bodyCoil.add(bcLed);
    this.coils.body = bodyCoil;

    // 3. 'knee': Cilindro RF de extremidad para rodilla derecha (x = -0.11, y = 0.15, z = +0.72)
    const kneeCoil = new THREE.Group();
    kneeCoil.name = 'CoilKnee';
    kneeCoil.position.set(-0.11, 0, 0.72);

    const kcBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.38), coilGrey);
    kcBase.position.set(0, 0.058, 0);
    kcBase.castShadow = true;
    kneeCoil.add(kcBase);

    // Cilindro abierto (bivalvo superior/inferior) rodeando la rodilla sin chocar con la pierna izquierda
    const kcOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.132, 0.132, 0.36, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3, metalness: 0.08, side: THREE.DoubleSide })
    );
    kcOuter.rotation.x = Math.PI / 2;
    kcOuter.position.set(0, 0.16, 0);
    kcOuter.castShadow = true;
    kneeCoil.add(kcOuter);

    [-0.175, 0.175].forEach((rz) => {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.015, 10, 24), coilAccent);
      rim.position.set(0, 0.16, rz);
      kneeCoil.add(rim);
    });

    // Bisagra y cierre lateral de la carcasa bivalva
    const kcLatch = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.04, 0.26), coilGrey);
    kcLatch.position.set(-0.135, 0.16, 0);
    const kcLed = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.016, 0.02), ledDotMat);
    kcLed.position.set(0, 0.296, 0.12);
    kneeCoil.add(kcLatch, kcLed);
    this.coils.knee = kneeCoil;

    // 4. 'spine': Matriz posterior de columna sobre la camilla (z = -0.10, bajo el dorso del paciente)
    const spineCoil = new THREE.Group();
    spineCoil.name = 'CoilSpine';
    spineCoil.position.set(0, 0, -0.10);

    const spPad = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.022, 0.98), coilWhite);
    spPad.position.set(0, 0.046, 0);
    spPad.receiveShadow = true;
    spineCoil.add(spPad);

    // 6 segmentos posteriores visibles por los bordes laterales + bloque conector RF
    for (let i = 0; i < 6; i++) {
      const zOff = -0.375 + i * 0.15;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.018, 0.11), coilGrey);
      seg.position.set(0, 0.048, zOff);
      spineCoil.add(seg);

      [-0.246, 0.246].forEach((sx) => {
        const dot = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.04), i % 2 === 0 ? coilAccent : ledDotMat);
        dot.position.set(sx, 0.052, zOff);
        spineCoil.add(dot);
      });
    }
    const spHeader = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.036, 0.09), coilAccent);
    spHeader.position.set(0, 0.056, -0.52);
    spineCoil.add(spHeader);
    this.coils.spine = spineCoil;

    // 5. 'shoulder': Antena lateral anatómica de hombro derecho (x = -0.27, y = 0.18, z = -0.36)
    const shoulderCoil = new THREE.Group();
    shoulderCoil.name = 'CoilShoulder';
    shoulderCoil.position.set(-0.27, 0, -0.36);

    const shBase = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.048, 0.30), coilGrey);
    shBase.position.set(-0.02, 0.062, 0);
    shBase.castShadow = true;
    shoulderCoil.add(shBase);

    // Carcasa curva lateral en C envolviendo el deltoides y la cabeza humeral (eje a lo largo de Z)
    const shShell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.26, 20, 1, true, Math.PI * 0.65, Math.PI * 1.15),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3, metalness: 0.08, side: THREE.DoubleSide })
    );
    shShell.rotation.x = Math.PI / 2;
    shShell.position.set(-0.01, 0.18, 0);
    shShell.castShadow = true;
    shoulderCoil.add(shShell);

    // Arco de refuerzo anterior/posterior + correa clavicular superior
    [-0.125, 0.125].forEach((sz) => {
      const shRim = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.016, 10, 20, Math.PI * 1.15), coilAccent);
      shRim.position.set(-0.01, 0.18, sz);
      shRim.rotation.z = Math.PI * 0.15;
      shoulderCoil.add(shRim);
    });

    const shStrap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.055), padDark);
    shStrap.position.set(0.08, 0.27, 0);
    shStrap.rotation.z = -0.25;
    const shLed = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02), ledDotMat);
    shLed.position.set(-0.12, 0.22, 0.09);
    shoulderCoil.add(shStrap, shLed);
    this.coils.shoulder = shoulderCoil;

    // 6. 'wrist': Antena abatible Hand/Wrist 16ch (por defecto junto a cadera derecha; o sobre cabeza en Superman Prono)
    const wristCoil = new THREE.Group();
    wristCoil.name = 'CoilWrist';
    wristCoil.position.set(-0.34, 0.08, 0.20);

    const wrBase = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.036, 0.26), coilGrey);
    wrBase.position.set(0, 0.02, 0);
    wrBase.castShadow = true;
    const wrTunnel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.068, 0.22, 16, 1, true, 0, Math.PI),
      coilWhite
    );
    wrTunnel.rotation.x = Math.PI / 2;
    wrTunnel.position.set(0, 0.06, 0);
    wrTunnel.castShadow = true;
    const wrRim = new THREE.Mesh(new THREE.TorusGeometry(0.070, 0.011, 8, 18, Math.PI), coilAccent);
    wrRim.position.set(0, 0.06, 0.11);
    const wrLed = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.018), ledDotMat);
    wrLed.position.set(0, 0.132, 0.06);
    wristCoil.add(wrBase, wrTunnel, wrRim, wrLed);
    this.coils.wrist = wristCoil;

    Object.values(this.coils).forEach((c) => {
      c.visible = false;
      this.tableTop.add(c);
    });

    // Almohadillas aislantes dieléctricas anti-bucle RF (IEC 60601-2-33) entre brazos/tórax y entre rodillas
    const rfPadMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.16,
      roughness: 0.78,
    });
    this.rfPadsGroup = new THREE.Group();
    this.rfPadsGroup.name = 'RFPadsGroup';
    [-0.22, 0.22].forEach((px) => {
      const armPad = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.13, 0.44), rfPadMat);
      armPad.position.set(px, 0.14, -0.05);
      armPad.castShadow = true;
      this.rfPadsGroup.add(armPad);
    });
    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.12, 0.34), rfPadMat);
    kneePad.position.set(0, 0.14, 0.58);
    kneePad.castShadow = true;
    this.rfPadsGroup.add(kneePad);
    this.rfPadsGroup.visible = false;
    this.tableTop.add(this.rfPadsGroup);
  }

  _buildLasers() {
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xff1e56,
      transparent: true,
      opacity: 0.92,
    });
    const sheetMat = new THREE.MeshBasicMaterial({
      color: 0xff2e63,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // Cruceta láser frontal en Z = MRI_LASER_LOCAL_Z centrada en (0, MRI_BORE_Y)
    const vBeam = new THREE.Mesh(new THREE.BoxGeometry(0.006, 1.12, 0.006), coreMat);
    vBeam.position.set(0, MRI_BORE_Y, MRI_LASER_LOCAL_Z);
    const hBeam = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.006, 0.006), coreMat);
    hBeam.position.set(0, MRI_BORE_Y, MRI_LASER_LOCAL_Z);

    // Línea longitudinal sobre la camilla para alinear la bobina
    const sagGuide = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.006, 0.95), coreMat);
    sagGuide.position.set(0, MRI_BORE_Y - 0.16, MRI_LASER_LOCAL_Z + 0.35);

    const ring = new THREE.Mesh(new THREE.RingGeometry(0.552, 0.564, 48), coreMat);
    ring.position.set(0, MRI_BORE_Y, MRI_LASER_LOCAL_Z);

    const glowSheet = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.72), sheetMat);
    glowSheet.rotation.y = Math.PI / 2;
    glowSheet.position.set(0, MRI_BORE_Y + 0.08, MRI_LASER_LOCAL_Z + 0.35);

    this.laserGroup.add(vBeam, hBeam, sagGuide, ring, glowSheet);
    this.laserGroup.visible = this._lasersOn;
  }

  /** Conmuta la bobina RF 3D y adapta su posición según configuración y orientación HF/FF. */
  setCoil(coilId, coilConfig = '', orientation = 'HFS') {
    const norm = normalizeCoilId(coilId);
    this._activeCoil = norm;
    this._coilConfig = coilConfig || this._coilConfig;
    this._orientation = orientation || this._orientation;
    const isFF = String(this._orientation).startsWith('FF');
    const zFlip = isFF ? -1 : 1;
    const xFlip = isFF ? -1 : 1;

    for (const [key, meshGroup] of Object.entries(this.coils)) {
      if (meshGroup) meshGroup.visible = key === norm;
    }

    if (this.coils.head) {
      this.coils.head.position.set(0, 0, -0.92 * zFlip);
      this.coils.head.rotation.y = isFF ? Math.PI : 0;
    }
    if (this.coils.body) {
      const isLong = this._coilConfig === 'LONGITUDINAL';
      this.coils.body.rotation.y = isLong ? Math.PI / 2 : 0;
      this.coils.body.position.set(0, 0, (isLong ? 0.06 : -0.22) * zFlip);
    }
    if (this.coils.spine) {
      const isLumbar = this._coilConfig === 'LUMBAR_SPINE';
      this.coils.spine.position.set(0, 0, (isLumbar ? 0.04 : -0.18) * zFlip);
    }
    if (this.coils.shoulder) {
      const isLeft = this._coilConfig === 'LEFT_SHOULDER';
      this.coils.shoulder.position.set((isLeft ? 0.27 : -0.27) * xFlip, 0, -0.36 * zFlip);
      this.coils.shoulder.rotation.y = (isLeft ? Math.PI : 0) + (isFF ? Math.PI : 0);
    }
    if (this.coils.knee) {
      const isLeft = this._coilConfig === 'LEFT_KNEE';
      const isAnkle = this._coilConfig === 'RIGHT_ANKLE';
      this.coils.knee.position.set((isLeft ? 0.11 : -0.11) * xFlip, 0, (isAnkle ? 0.96 : 0.72) * zFlip);
    }
    if (this.coils.wrist) {
      if (this._coilConfig === 'SUPERMAN_PRONE') {
        this.coils.wrist.position.set(0, 0.08, -1.16 * zFlip);
      } else {
        this.coils.wrist.position.set(-0.34 * xFlip, 0.08, 0.20 * zFlip);
      }
    }

    this._displayState.coil = norm;
    this._redrawDisplay(false);
  }

  /** Muestra u oculta las almohadillas aislantes anti-bucle RF (IEC 60601-2-33). */
  setRFPads(enabled) {
    this._rfPads = !!enabled;
    if (this.rfPadsGroup) this.rfPadsGroup.visible = this._rfPads;
  }

  /**
   * Define el desplazamiento Z de la camilla (en metros, relativo a MRI_TABLE_HOME_Z = 2.24).
   * 0 = fuera del túnel (carga/posicionamiento); negativo = desliza dentro del bore hacia -Z.
   */
  setTableZ(zMeters) {
    if (typeof zMeters !== 'number' || Number.isNaN(zMeters)) return;
    this._targetTableZ = THREE.MathUtils.clamp(zMeters, -2.95, 0.35);
    this._displayState.tableZ = this._targetTableZ;
    this._redrawDisplay(false);
  }

  /** Desplazamiento lateral X en milímetros ([-40, +40]) para centrado fino en isocentro B0. */
  setTableXMm(xMm) {
    if (typeof xMm !== 'number' || Number.isNaN(xMm)) return;
    const clamped = THREE.MathUtils.clamp(xMm, -40, 40);
    this._targetTableX = clamped * 0.003;
  }

  /** Hace semitransparente la carcasa del imán 3.0T para inspeccionar el centrado interior. */
  setMagnetTransparent(enabled, opacity = 0.14) {
    this._magnetTransparent = !!enabled;
    if (!this.magnetGroup) return;
    this.magnetGroup.traverse((o) => {
      if (!o.isMesh) return;
      if (o.userData._origCastShadow === undefined) {
        o.userData._origCastShadow = o.castShadow;
      }
      o.castShadow = this._magnetTransparent ? false : o.userData._origCastShadow;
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
        if (this._magnetTransparent) {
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

  /** Activa o desactiva la animación visual de adquisición RM (pulso de gradientes/RF en halo LED y pantalla). */
  setScanning(active) {
    this._scanning = !!active;
    this._displayState.scanning = this._scanning;
    this._displayState.sarLabel = this._scanning ? 'SAR 1.8 W/kg' : 'SAR OK';
    this._redrawDisplay(false);
  }

  /**
   * Aplica un estado consolidado de RM proveniente de MRICases, MRIBridge o HospitalRoom.
   */
  applyState(mriState = {}) {
    if (!mriState || typeof mriState !== 'object') return;

    const coilVal = mriState.coil ?? mriState.coilId ?? mriState.activeCoil ?? this._activeCoil;
    const cfgVal = mriState.coilConfig ?? this._coilConfig;
    const oriVal = mriState.orientation ?? this._orientation;
    this.setCoil(coilVal, cfgVal, oriVal);

    if (typeof mriState.rfPads === 'boolean') {
      this.setRFPads(mriState.rfPads);
    }
    if (typeof mriState.tableXMm === 'number') {
      this.setTableXMm(mriState.tableXMm);
    }

    if (typeof mriState.tableZ === 'number') {
      this.setTableZ(mriState.tableZ + (mriState.inIsocenter ? -1.22 : 0));
    } else if (typeof mriState.tableZCm === 'number') {
      this.setTableZ(mriState.tableZCm * 0.01 + (mriState.inIsocenter ? -1.22 : 0));
    } else if (typeof mriState.inBore === 'boolean') {
      this.setTableZ(mriState.inBore ? (COIL_ISOCENTER_Z[this._activeCoil] ?? -1.65) : 0);
    }

    const scanVal = mriState.scanning ?? mriState.isScanning ?? mriState.acquiring;
    if (typeof scanVal === 'boolean') {
      this.setScanning(scanVal);
      if (scanVal && mriState.tableZ === undefined && mriState.tableZCm === undefined && Math.abs(this._targetTableZ) < 0.05) {
        this.setTableZ(COIL_ISOCENTER_Z[this._activeCoil] ?? -1.65);
      }
    }

    if (typeof mriState.lasersOn === 'boolean') {
      this._lasersOn = mriState.lasersOn;
      this.laserGroup.visible = this._lasersOn;
      if (this.laserLedMat) {
        this.laserLedMat.emissiveIntensity = this._lasersOn ? 1.8 : 0.2;
      }
      this._displayState.lasersOn = this._lasersOn;
    }

    if (typeof mriState.sequence === 'string' && mriState.sequence.trim()) {
      this._displayState.sequence = mriState.sequence.trim();
    }
    if (typeof mriState.region === 'string' && mriState.region.trim()) {
      this._displayState.region = mriState.region.trim().toUpperCase();
    }
    if (typeof mriState.sarLabel === 'string' && mriState.sarLabel.trim()) {
      this._displayState.sarLabel = mriState.sarLabel.trim();
    }

    this._redrawDisplay(false);
  }

  getFocusPoint() {
    const p = new THREE.Vector3(0, MRI_BORE_Y, MRI_LASER_LOCAL_Z);
    this.group.localToWorld(p);
    return p;
  }

  update(dt) {
    this._animTime += dt;
    const k = Math.min(1, dt * 6);
    this._curTableZ += (this._targetTableZ - this._curTableZ) * k;
    this._curTableX += (this._targetTableX - this._curTableX) * k;
    this.tableTop.position.z = MRI_TABLE_HOME_Z + this._curTableZ;
    this.tableTop.position.x = this._curTableX;

    // Halo LED del bore y tiras internas (azul/violeta calmo en reposo, pulso RF magenta-violeta al escanear)
    if (this.boreHaloMat) {
      if (this._scanning) {
        const pulse = 0.5 + 0.5 * Math.sin(this._animTime * 11.0);
        this.boreHaloMat.color.setRGB(0.55 + 0.35 * pulse, 0.25 + 0.25 * (1 - pulse), 0.98);
        this.boreHaloMat.emissive.setRGB(0.58 + 0.36 * pulse, 0.14 + 0.22 * (1 - pulse), 0.96);
        this.boreHaloMat.emissiveIntensity = 1.4 + pulse * 1.2;
        if (this.innerLedMat) {
          this.innerLedMat.emissiveIntensity = 0.9 + pulse * 0.85;
        }
      } else {
        const calm = Math.sin(this._animTime * 1.9) * 0.16;
        this.boreHaloMat.color.setHex(0x818cf8);
        this.boreHaloMat.emissive.setHex(0x6366f1);
        this.boreHaloMat.emissiveIntensity = 1.12 + calm;
        if (this.innerLedMat) {
          this.innerLedMat.emissiveIntensity = 0.82 + calm * 0.5;
        }
      }
    }
  }
}
