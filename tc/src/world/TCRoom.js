// TCRoom.js — Sala aislada de Tomografía Computarizada (TC): Recepción, Vestuario, Sala TC, Inyector Dual IV, Consola y Estaciones
import * as THREE from 'three';
import { makeBlock, makeSign } from '../../../shared/world/builders.js';
import { RoomBase, LIGHTING_PRESETS, roundRectPath } from '../../../shared/world/RoomBase.js';
import { VoxelPatient } from '../../../shared/world/VoxelPatient.js';
import { CTScanner } from './CTScanner.js';

function formatOrientation(ori) {
  const map = {
    HFS: 'HFS (Cabeza · Supino)',
    FFS: 'FFS (Pies · Supino)',
    HFP: 'HFP (Cabeza · Prono)',
    FFP: 'FFP (Pies · Prono)',
  };
  return map[ori] || (ori || 'HFS');
}

function formatArms(arms) {
  if (arms === 'up') return 'Brazos Arriba';
  if (arms === 'down') return 'Brazos Abajo';
  return arms || 'Abajo';
}

function formatPhase(phase) {
  if (phase === 'arterial') return 'Arterial';
  if (phase === 'portal') return 'Portal';
  return 'Sin contraste';
}

export { LIGHTING_PRESETS };

export class TCRoom extends RoomBase {
  constructor(ctx) {
    super(ctx);

    this.scanner = new CTScanner();
    this.patient = new VoxelPatient();
    this.scanner.tableTop.add(this.patient.group);

    this.rxSignMat = null;
    this.rxBeaconMat = null;
    this.rxWarningLight = null;
    this.xrayActive = false;
    this.activeStep = 1; // 1: order, 2: gantry, 3: console
    this.spawnPoint = new THREE.Vector3(0, 0.05, 7.2);
    this.spawnYaw = 0; // mirando hacia -Z (mostrador y sala TC)

    // Puerta corrediza plomada automática (X=4.2, Z=3.3; abre hacia -Z)
    this.doorGroup = null;
    this.doorCollider = null;
    this.doorSensorLedMat = null;
    this._doorOpen = 0; // 0 = cerrada, 1 = abierta
    this._doorClosedZ = 3.3;
    this._doorOpenOffsetZ = -2.48;

    // Inyector dual de contraste IV (X=-3.6, Z=-1.6)
    this.contrastInjecting = false;
    this._injectorProgress = 0;
    this._injectorParts = null;
    this._injectorScreen = null;
    this._injectorFlow = 4.0;
    this._injectorScreenKey = '';

    // Monitores 3D en vivo en Consola TC
    this._consoleLeft = null;
    this._consoleRight = null;
    this._consoleCacheKey = '';
    this._lastConsoleData = null;

    // Monitor en vivo de cola de pacientes en Recepción
    this._queueMonitor = null;
    this._queueCaseId = null;
    this._built = false;
  }

  _buildTCFloorGuideLines() {
    const group = new THREE.Group();

    const addStrip = (x, z, sx, sz, colorHex, y = 0.008) => {
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.16,
        roughness: 0.35,
        metalness: 0.05,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.008, sz), mat);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      group.add(mesh);
    };

    // Línea guía azul cielo: Recepción -> Orden Médica -> Sala TC (Gantry)
    const blue = 0x0ea5e9;
    addStrip(-3.2, 4.3, 0.18, 0.9, blue); // entrada estación orden
    addStrip(-1.55, 4.3, 3.48, 0.18, blue); // orden -> pasillo central X=0.1
    addStrip(0.1, 5.45, 0.18, 2.48, blue); // desde spawn hacia recepción
    addStrip(0.55, 3.55, 1.08, 0.18, blue); // giro suave hacia X=0.95
    addStrip(0.95, 1.15, 0.18, 4.98, 0xf59e0b); // pasillo amarillo hacia Gantry (0.95, -1.35)

    // Ramal índigo: Recepción -> Vestuario (Wardrobe)
    addStrip(-4.65, 5.2, 2.9, 0.14, 0x818cf8);

    // Línea guía esmeralda: Sala TC / Hall -> Puerta Plomada -> Sala de Consola
    const green = 0x10b981;
    addStrip(4.2, 3.3, 6.5, 0.20, green, 0.009); // de X=0.95 hasta X=7.45 cruzando la puerta en X=4.2
    addStrip(7.4, 0.55, 0.20, 5.7, green, 0.009); // de Z=3.3 hasta consola Z=-2.3

    this._addFloorChevron(group, 0.95, 1.6, 0, 0xf59e0b);
    this._addFloorChevron(group, 2.6, 3.3, -Math.PI / 2, green);
    this._addFloorChevron(group, 5.8, 3.3, -Math.PI / 2, green);
    this._addFloorChevron(group, 7.4, 0.9, 0, green);

    this._add(group);
  }

  _buildTCCeilingLights() {
    this._buildCeilingLightRig(
      [
        { pos: [-1.5, 4.15, -4.6], size: [3.6, 0.08, 0.42] },
        { pos: [-1.5, 4.15, -1.2], size: [3.6, 0.08, 0.42] },
        { pos: [-1.5, 4.15, 2.0], size: [3.4, 0.08, 0.42] },
        { pos: [-2.6, 4.15, 6.2], size: [3.0, 0.08, 0.38] },
        { pos: [1.6, 4.15, 6.2], size: [2.4, 0.08, 0.38] },
        { pos: [7.7, 4.15, -2.5], size: [0.42, 0.08, 3.4] },
        { pos: [7.7, 4.15, 3.3], size: [0.42, 0.08, 2.8] },
      ],
      [
        { color: 0xfff7ed, baseIntensity: 0.65, dist: 16, decay: 1.6, pos: [-1.5, 3.85, -1.5] },
        { color: 0xf0f9ff, baseIntensity: 0.55, dist: 14, decay: 1.6, pos: [7.5, 3.85, -2.0] },
      ]
    );
  }

  _makeLightboxTexture() {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 320;
    const g = c.getContext('2d');

    // Panel retroiluminado azul-blanco clínico
    g.fillStyle = '#e8f4ff';
    g.fillRect(0, 0, 640, 320);

    // Marco separador central
    g.fillStyle = '#94a3b8';
    g.fillRect(317, 0, 6, 320);

    // === PLACA IZQUIERDA: TC CRÁNEO AXIAL ===
    const lx = 16, ly = 16, pw = 286, ph = 288;
    g.fillStyle = '#05080f';
    roundRectPath(g, lx, ly, pw, ph, 10);
    g.fill();

    const bcx = lx + pw / 2;
    const bcy = ly + ph / 2 + 6;

    // Calota craneal (hueso brillante)
    g.strokeStyle = '#f8fafc';
    g.lineWidth = 11;
    g.beginPath();
    g.ellipse(bcx, bcy, 84, 104, 0, 0, Math.PI * 2);
    g.stroke();

    // Parénquima cerebral gris
    const brainGrad = g.createRadialGradient(bcx, bcy, 12, bcx, bcy, 92);
    brainGrad.addColorStop(0, '#64748b');
    brainGrad.addColorStop(0.65, '#8091a5');
    brainGrad.addColorStop(1, '#475569');
    g.fillStyle = brainGrad;
    g.beginPath();
    g.ellipse(bcx, bcy, 77, 97, 0, 0, Math.PI * 2);
    g.fill();

    // Surcos corticales sutiles
    g.strokeStyle = 'rgba(15,23,42,0.55)';
    g.lineWidth = 2.5;
    for (let i = -3; i <= 3; i++) {
      const yy = bcy + i * 22;
      g.beginPath();
      g.moveTo(bcx - 66, yy);
      g.quadraticCurveTo(bcx - 42, yy + (i % 2 === 0 ? 7 : -7), bcx - 24, yy);
      g.stroke();
      g.beginPath();
      g.moveTo(bcx + 66, yy);
      g.quadraticCurveTo(bcx + 42, yy + (i % 2 === 0 ? -7 : 7), bcx + 24, yy);
      g.stroke();
    }

    // Hoz cerebral (línea media brillante)
    g.strokeStyle = '#cbd5e1';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(bcx, bcy - 92);
    g.lineTo(bcx, bcy + 92);
    g.stroke();

    // Ventrículos laterales en mariposa (LCR hipodenso oscuro)
    g.fillStyle = '#0f172a';
    g.beginPath();
    g.moveTo(bcx - 3, bcy - 4);
    g.quadraticCurveTo(bcx - 24, bcy - 36, bcx - 12, bcy - 42);
    g.quadraticCurveTo(bcx - 2, bcy - 18, bcx - 2, bcy + 4);
    g.quadraticCurveTo(bcx - 24, bcy + 34, bcx - 10, bcy + 38);
    g.closePath();
    g.fill();

    g.beginPath();
    g.moveTo(bcx + 3, bcy - 4);
    g.quadraticCurveTo(bcx + 24, bcy - 36, bcx + 12, bcy - 42);
    g.quadraticCurveTo(bcx + 2, bcy - 18, bcx + 2, bcy + 4);
    g.quadraticCurveTo(bcx + 24, bcy + 34, bcx + 10, bcy + 38);
    g.closePath();
    g.fill();

    // Plexos coroideos calcificados (puntos claros)
    g.fillStyle = '#e2e8f0';
    g.beginPath(); g.arc(bcx - 12, bcy + 26, 3.2, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(bcx + 12, bcy + 26, 3.2, 0, Math.PI * 2); g.fill();

    // Etiquetas DICOM izquierda
    g.fillStyle = '#38bdf8';
    g.font = 'bold 13px monospace';
    g.fillText('TC CRÁNEO AXIAL', lx + 12, ly + 22);
    g.fillStyle = '#94a3b8';
    g.font = '11px monospace';
    g.fillText('120kV 280mAs', lx + 12, ly + ph - 12);
    g.fillText('WL:40 WW:80', lx + pw - 90, ly + ph - 12);
    g.fillStyle = '#e2e8f0';
    g.fillText('R', lx + 10, bcy);
    g.fillText('L', lx + pw - 20, bcy);

    // === PLACA DERECHA: TC TÓRAX AXIAL ===
    const rx = 338, ry = 16;
    g.fillStyle = '#05080f';
    roundRectPath(g, rx, ry, pw, ph, 10);
    g.fill();

    const tcx = rx + pw / 2;
    const tcy = ry + ph / 2 + 8;

    // Contorno torácico (tejido blando)
    g.fillStyle = '#475569';
    g.beginPath();
    g.ellipse(tcx, tcy, 112, 86, 0, 0, Math.PI * 2);
    g.fill();

    // Costillas (anillo discontinuo brillante)
    g.strokeStyle = '#f1f5f9';
    g.lineWidth = 5;
    g.setLineDash([12, 10]);
    g.beginPath();
    g.ellipse(tcx, tcy, 96, 72, 0, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);

    // Campos pulmonares (aire negro con trama vascular)
    g.fillStyle = '#070b14';
    g.beginPath();
    g.ellipse(tcx - 42, tcy + 2, 46, 58, -0.12, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(tcx + 42, tcy + 2, 46, 58, 0.12, 0, Math.PI * 2);
    g.fill();

    // Trama broncovascular sutil
    g.strokeStyle = 'rgba(148,163,184,0.45)';
    g.lineWidth = 1.8;
    for (const side of [-1, 1]) {
      for (let b = 0; b < 5; b++) {
        const ang = (b - 2) * 0.42;
        g.beginPath();
        g.moveTo(tcx + side * 18, tcy + 4);
        g.lineTo(tcx + side * (56 + Math.cos(ang) * 20), tcy + 4 + Math.sin(ang) * 44);
        g.stroke();
      }
    }

    // Mediastino y silueta cardíaca
    g.fillStyle = '#94a3b8';
    g.beginPath();
    g.ellipse(tcx + 8, tcy - 14, 30, 34, 0.25, 0, Math.PI * 2);
    g.fill();

    // Aorta ascendente y descendente
    g.fillStyle = '#cbd5e1';
    g.beginPath(); g.arc(tcx - 4, tcy - 18, 10, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(tcx + 12, tcy + 24, 9, 0, Math.PI * 2); g.fill();

    // Tráquea (aire circular central)
    g.fillStyle = '#020617';
    g.beginPath(); g.arc(tcx - 1, tcy + 5, 7, 0, Math.PI * 2); g.fill();

    // Cuerpo vertebral torácico + canal medular + esternón
    g.fillStyle = '#f8fafc';
    g.beginPath(); g.ellipse(tcx, tcy + 52, 16, 13, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1e293b';
    g.beginPath(); g.arc(tcx, tcy + 65, 6, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f8fafc';
    g.fillRect(tcx - 16, tcy - 76, 32, 9);

    // Etiquetas DICOM derecha
    g.fillStyle = '#34d399';
    g.font = 'bold 13px monospace';
    g.fillText('TC TÓRAX AXIAL', rx + 12, ry + 22);
    g.fillStyle = '#94a3b8';
    g.font = '11px monospace';
    g.fillText('120kV 140mAs', rx + 12, ry + ph - 12);
    g.fillText('WL:-600 WW:1500', rx + pw - 108, ry + ph - 12);
    g.fillStyle = '#e2e8f0';
    g.fillText('R', rx + 10, tcy);
    g.fillText('L', rx + pw - 20, tcy);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  _buildNegatoscopio() {
    // Negatoscopio TC iluminado en pared Norte (X=2.25, Y=2.05, Z=-6.92)
    const group = new THREE.Group();
    group.position.set(2.25, 2.05, -6.92);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.55, roughness: 0.35 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.75, roughness: 0.25 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.36, 1.24, 0.12), frameMat);
    body.castShadow = true;
    group.add(body);

    const tex = this._makeLightboxTexture();
    const screenMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: 0.72,
      roughness: 0.18,
      metalness: 0.05,
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1), screenMat);
    screen.position.set(0, 0, 0.065);
    group.add(screen);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.06, 0.04), chromeMat);
    rail.position.set(0, 0.57, 0.06);
    group.add(rail);
    [-0.85, -0.25, 0.25, 0.85].forEach((cx) => {
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.05), chromeMat);
      clip.position.set(cx, 0.55, 0.075);
      group.add(clip);
    });

    const led = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.03, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.4 })
    );
    led.position.set(1.06, -0.57, 0.065);
    group.add(led);

    const lbl = makeSign('🩻 NEGATOSCOPIO TC', { position: [0, 0.79, 0.04], bg: '#0f172a', fg: '#bae6fd', width: 1.9, height: 0.28 });
    group.add(lbl);

    this._add(group);
  }

  _buildLeadApronRack() {
    // Perchero de delantales plomados 0.5mm Pb en pared Norte debajo de ZONA CONTROLADA
    const group = new THREE.Group();
    group.position.set(-5.8, 0, -6.82);

    const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.75, roughness: 0.25 });
    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.5, roughness: 0.4 });

    const plate = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.24, 0.06), darkSteel);
    plate.position.set(0, 1.72, -0.12);
    group.add(plate);

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.15, 12), steelMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 1.72, 0.06);
    group.add(bar);

    [-0.95, 0, 0.95].forEach((bx) => {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.20), steelMat);
      bracket.position.set(bx, 1.72, -0.02);
      group.add(bracket);
    });

    const apronColors = [0x1d4ed8, 0x0f766e, 0x1e3a8a];
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });

    [-0.68, 0, 0.68].forEach((ax, idx) => {
      const apronMat = new THREE.MeshStandardMaterial({
        color: apronColors[idx],
        roughness: 0.55,
        metalness: 0.08,
      });

      const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.04), steelMat);
      hanger.position.set(ax, 1.66, 0.06);
      group.add(hanger);

      const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.96, 0.07), apronMat);
      body.position.set(ax, 1.15, 0.06);
      body.castShadow = true;
      group.add(body);

      const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.09), trimMat);
      shoulder.position.set(ax, 1.58, 0.06);
      group.add(shoulder);

      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.09), strapMat);
      belt.position.set(ax, 1.12, 0.065);
      group.add(belt);

      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.09), apronMat);
      collar.position.set(ax, 1.56, 0.12);
      group.add(collar);
    });

    const lbl = makeSign('🛡️ DELANTALES PLOMADOS 0.5mm Pb', {
      position: [0, 1.98, -0.06],
      bg: '#1e293b',
      fg: '#fde047',
      width: 2.35,
      height: 0.28,
    });
    group.add(lbl);

    this._add(group);
    this._solid({ center: [-5.8, 0.9, -6.78], size: [2.25, 1.8, 0.36] });
  }

  _buildSlidingDoor() {
    // Puerta corrediza automática plomada en el vano X=4.2, Z=2.0..4.6 (ancho libre 2.6m)
    const railGroup = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.35 });
    const aluMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.72, roughness: 0.28 });

    const track = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 5.25), aluMat);
    track.position.set(3.93, 3.14, 2.08);
    railGroup.add(track);

    [2.02, 4.58].forEach((jz) => {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.39, 3.1, 0.10), steelMat);
      jamb.position.set(4.2, 1.55, jz);
      railGroup.add(jamb);
    });

    this.doorSensorLedMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 1.0,
      roughness: 0.25,
    });
    [3.98, 4.42].forEach((sx) => {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.10, 0.42), steelMat);
      pod.position.set(sx, 3.06, 3.3);
      railGroup.add(pod);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.035, 0.12), this.doorSensorLedMat);
      led.position.set(sx, 3.05, 3.3);
      railGroup.add(led);
    });

    this._add(railGroup);

    const door = new THREE.Group();
    door.position.set(3.94, 0, this._doorClosedZ);

    const leadLeafMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.45,
      roughness: 0.38,
    });
    const borderMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.55,
      roughness: 0.35,
    });

    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.02, 2.54), leadLeafMat);
    leaf.position.set(0, 1.51, 0);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    door.add(leaf);

    const topTrim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 2.58), borderMat);
    topTrim.position.set(0, 2.98, 0);
    const botTrim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 2.58), borderMat);
    botTrim.position.set(0, 0.07, 0);
    door.add(topTrim, botTrim);

    [-0.95, 0.95].forEach((rz) => {
      const roller = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.24), borderMat);
      roller.position.set(0, 3.08, rz);
      door.add(roller);
    });

    const hazardMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.14, 2.48), hazardMat);
    stripe.position.set(0, 1.08, 0);
    door.add(stripe);

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.36,
      roughness: 0.12,
      metalness: 0.15,
    });
    const viewport = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.25, 0.42), glassMat);
    viewport.position.set(0, 1.92, -0.45);
    door.add(viewport);
    const vpFrame = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.33, 0.50), borderMat);
    vpFrame.position.set(0, 1.92, -0.45);
    door.add(vpFrame);

    [-0.10, 0.10].forEach((hx) => {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.72, 10), aluMat);
      handle.position.set(hx, 1.42, -0.95);
      door.add(handle);
    });

    const signA = makeSign('☢️ PUERTA PLOMADA\nACCESO AUTOMÁTICO', {
      position: [-0.085, 1.92, 0.48],
      bg: '#1e293b',
      fg: '#fde047',
      width: 1.05,
      height: 0.46,
    });
    signA.rotation.y = -Math.PI / 2;
    const signB = makeSign('☢️ PUERTA PLOMADA\nSALA TC', {
      position: [0.085, 1.92, 0.48],
      bg: '#1e293b',
      fg: '#fde047',
      width: 1.05,
      height: 0.46,
    });
    signB.rotation.y = Math.PI / 2;
    door.add(signA, signB);

    this.doorGroup = this._add(door);

    // Collider de puerta: desactivado cuando la puerta está abierta o !xrayActive para nunca atrapar al jugador
    this.doorCollider = this._solid({ center: [4.2, 1.52, 3.3], size: [0.34, 3.04, 2.54] });
    this.doorCollider.enabled = false;

    // Letrero luminoso "EMISIÓN RX" + baliza roja pulsante sobre el dintel
    const rxBox = this._add(makeBlock({ size: [0.46, 0.46, 1.75], color: 0x1e293b, position: [4.2, 3.55, 3.3], studs: false }));
    this.rxSignMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0x450a0a,
      emissiveIntensity: 0.4,
      roughness: 0.35,
    });
    const rxFace = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.32, 1.56), this.rxSignMat);
    rxFace.position.copy(rxBox.position);
    this._add(rxFace);

    const rxLabelL = makeSign('☢️ RAYOS X', { position: [3.93, 3.55, 3.3], bg: '#450a0a', fg: '#fecaca', width: 1.48, height: 0.34 });
    rxLabelL.rotation.y = -Math.PI / 2;
    const rxLabelR = makeSign('☢️ RAYOS X', { position: [4.47, 3.55, 3.3], bg: '#450a0a', fg: '#fecaca', width: 1.48, height: 0.34 });
    rxLabelR.rotation.y = Math.PI / 2;
    this._add(rxLabelL);
    this._add(rxLabelR);

    const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.08, 16), steelMat);
    beaconBase.position.set(4.2, 3.82, 3.3);
    this._add(beaconBase);
    this.rxBeaconMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.3,
      roughness: 0.2,
    });
    const beaconDome = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.18, 16), this.rxBeaconMat);
    beaconDome.position.set(4.2, 3.94, 3.3);
    this._add(beaconDome);

    this.rxWarningLight = new THREE.PointLight(0xef4444, 0, 10, 1.5);
    this.rxWarningLight.position.set(3.75, 3.45, 3.3);
    this._add(this.rxWarningLight);
  }

  _drawInjectorScreen() {
    if (!this._injectorScreen) return;
    const key = `${this.contrastInjecting ? 1 : 0}|${this._injectorFlow.toFixed(1)}|${Math.round(this._injectorProgress * 20)}`;
    if (key === this._injectorScreenKey) return;
    this._injectorScreenKey = key;

    const { canvas, ctx: g, tex } = this._injectorScreen;
    const w = canvas.width, h = canvas.height;
    g.fillStyle = '#071324';
    g.fillRect(0, 0, w, h);

    g.fillStyle = this.contrastInjecting ? '#0891b2' : '#1e293b';
    g.fillRect(0, 0, w, 30);
    g.fillStyle = '#f8fafc';
    g.font = 'bold 14px "Segoe UI", Arial, sans-serif';
    g.fillText('INYECTOR DUAL IV', 10, 20);

    g.fillStyle = this.contrastInjecting ? '#4ade80' : '#38bdf8';
    g.font = 'bold 12px monospace';
    g.textAlign = 'right';
    g.fillText(this.contrastInjecting ? '● INYECTANDO' : 'EN ESPERA', w - 10, 20);
    g.textAlign = 'left';

    const pA = Math.min(1, this._injectorProgress / 0.72);
    const pB = Math.max(0, Math.min(1, (this._injectorProgress - 0.5) / 0.5));
    const volA = Math.max(0, Math.round(100 * (1 - pA)));
    const volB = Math.max(0, Math.round(50 * (1 - pB)));

    g.fillStyle = '#bae6fd';
    g.font = 'bold 12px monospace';
    g.fillText(`A · YODO: ${volA} mL`, 12, 54);
    g.fillStyle = '#1e293b';
    g.fillRect(12, 60, w - 24, 14);
    g.fillStyle = '#22d3ee';
    g.fillRect(12, 60, Math.round((w - 24) * (1 - pA)), 14);

    g.fillStyle = '#e2e8f0';
    g.fillText(`B · SALINO: ${volB} mL`, 12, 94);
    g.fillStyle = '#1e293b';
    g.fillRect(12, 100, w - 24, 14);
    g.fillStyle = '#93c5fd';
    g.fillRect(12, 100, Math.round((w - 24) * (1 - pB)), 14);

    g.fillStyle = '#94a3b8';
    g.font = '12px monospace';
    g.fillText(`FLUJO: ${this._injectorFlow.toFixed(1)} mL/s   PSI: ${this.contrastInjecting ? 185 : 0}`, 12, 134);

    tex.needsUpdate = true;
  }

  _buildContrastInjector() {
    // Inyector Dual de Contraste IV sobre pedestal rodante en (X=-3.6, Z=-1.6)
    const root = new THREE.Group();
    root.position.set(-3.6, 0, -1.6);
    root.rotation.y = Math.PI * 0.28; // orientado hacia la camilla del TC

    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3, metalness: 0.1 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.2, metalness: 0.8 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.15 });

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.10, 16), darkMat);
    hub.position.y = 0.09;
    root.add(hub);

    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.32), darkMat);
      leg.position.set(Math.sin(ang) * 0.17, 0.08, Math.cos(ang) * 0.17);
      leg.rotation.y = ang;
      root.add(leg);

      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.032, 12), darkMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(Math.sin(ang) * 0.30, 0.036, Math.cos(ang) * 0.30);
      root.add(wheel);
    }

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.046, 1.24, 16), chromeMat);
    pole.position.y = 0.72;
    pole.castShadow = true;
    root.add(pole);

    const powerUnit = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.20), whiteMat);
    powerUnit.position.set(0, 0.62, -0.04);
    powerUnit.castShadow = true;
    root.add(powerUnit);

    const powerStripe = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.05, 0.21), accentMat);
    powerStripe.position.set(0, 0.70, -0.04);
    root.add(powerStripe);

    const head = new THREE.Group();
    head.position.set(0, 1.38, 0.06);
    head.rotation.x = 0.22;
    root.add(head);

    const headBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.20, 0.34), whiteMat);
    headBody.castShadow = true;
    head.add(headBody);

    const headTrim = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.045, 0.35), accentMat);
    headTrim.position.y = -0.06;
    head.add(headTrim);

    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const statusLed = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.03), ledMat);
    statusLed.position.set(0, 0.08, 0.17);
    head.add(statusLed);

    const scrCanvas = document.createElement('canvas');
    scrCanvas.width = 256;
    scrCanvas.height = 144;
    const scrTex = new THREE.CanvasTexture(scrCanvas);
    scrTex.colorSpace = THREE.SRGBColorSpace;
    this._injectorScreen = { canvas: scrCanvas, ctx: scrCanvas.getContext('2d'), tex: scrTex };

    const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.19, 0.04), darkMat);
    screenBezel.position.set(0, 0.19, -0.06);
    screenBezel.rotation.x = -0.45;
    head.add(screenBezel);

    const screenPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.16),
      new THREE.MeshStandardMaterial({
        map: scrTex,
        emissive: 0xffffff,
        emissiveMap: scrTex,
        emissiveIntensity: 0.65,
        roughness: 0.2,
      })
    );
    screenPlane.position.set(0, 0.202, -0.036);
    screenPlane.rotation.x = -0.45;
    head.add(screenPlane);

    const barrelLen = 0.36;
    const maxFluidLen = 0.28;
    const barrelStartZ = 0.17;

    const acrylicMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.30,
      roughness: 0.08,
      metalness: 0.1,
      depthWrite: false,
    });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
    const contrastMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.84,
      roughness: 0.15,
    });
    const salineMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.56,
      roughness: 0.15,
    });

    const buildSyringe = (offsetX, fluidMat) => {
      const sg = new THREE.Group();
      sg.position.set(offsetX, 0.02, barrelStartZ);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.04, 16), darkMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.z = 0.01;
      sg.add(collar);

      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, barrelLen, 18), acrylicMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.z = barrelLen / 2;
      sg.add(barrel);

      for (let t = 1; t <= 4; t++) {
        const tick = new THREE.Mesh(
          new THREE.TorusGeometry(0.053, 0.0025, 6, 18),
          new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
        );
        tick.position.z = t * (barrelLen / 5);
        sg.add(tick);
      }

      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.050, 0.06, 16), acrylicMat);
      cone.rotation.x = Math.PI / 2;
      cone.position.z = barrelLen + 0.03;
      sg.add(cone);

      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.035, 10), chromeMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.z = barrelLen + 0.072;
      sg.add(tip);

      const fluid = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, maxFluidLen, 16), fluidMat);
      fluid.rotation.x = Math.PI / 2;
      fluid.position.z = barrelLen - maxFluidLen / 2;
      sg.add(fluid);

      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.034, 16), rubberMat);
      piston.rotation.x = Math.PI / 2;
      piston.position.z = barrelLen - maxFluidLen - 0.016;
      sg.add(piston);

      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, barrelLen, 10), chromeMat);
      rod.rotation.x = Math.PI / 2;
      rod.position.z = piston.position.z - barrelLen / 2;
      sg.add(rod);

      head.add(sg);
      return { fluid, piston, rod, barrelLen, maxFluidLen };
    };

    const syringeA = buildSyringe(-0.105, contrastMat);
    const syringeB = buildSyringe(0.105, salineMat);

    const tubeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.105, 0.02, barrelStartZ + barrelLen + 0.085),
      new THREE.Vector3(0.0, 0.0, barrelStartZ + barrelLen + 0.24),
      new THREE.Vector3(0.24, -0.14, barrelStartZ + barrelLen + 0.46),
      new THREE.Vector3(0.56, -0.24, barrelStartZ + barrelLen + 0.54),
      new THREE.Vector3(0.84, -0.20, barrelStartZ + barrelLen + 0.48),
    ]);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.65,
      roughness: 0.2,
    });
    const ivTube = new THREE.Mesh(new THREE.TubeGeometry(tubeCurve, 24, 0.011, 8, false), tubeMat);
    head.add(ivTube);

    const branchCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.105, 0.02, barrelStartZ + barrelLen + 0.085),
      new THREE.Vector3(0.06, 0.01, barrelStartZ + barrelLen + 0.17),
      new THREE.Vector3(0.0, 0.0, barrelStartZ + barrelLen + 0.24),
    ]);
    const branchTube = new THREE.Mesh(new THREE.TubeGeometry(branchCurve, 10, 0.009, 8, false), tubeMat);
    head.add(branchTube);

    this._injectorParts = {
      syringeA,
      syringeB,
      contrastMat,
      tubeMat,
      ledMat,
    };

    this._drawInjectorScreen();
    this._add(root);
    this._solid({ center: [-3.6, 0.75, -1.6], size: [0.66, 1.5, 0.66] });
  }

  _applyInjectorPlungers() {
    if (!this._injectorParts) return;
    const { syringeA, syringeB } = this._injectorParts;

    const pA = Math.min(1, this._injectorProgress / 0.72);
    const pB = Math.max(0, Math.min(1, (this._injectorProgress - 0.5) / 0.5));

    const updateSyringe = (s, prog) => {
      const rem = Math.max(0.08, 1 - prog * 0.92);
      const curLen = s.maxFluidLen * rem;
      s.fluid.scale.y = rem;
      s.fluid.position.z = s.barrelLen - curLen / 2;
      s.piston.position.z = s.barrelLen - curLen - 0.016;
      s.rod.position.z = s.piston.position.z - s.barrelLen / 2;
    };

    updateSyringe(syringeA, pA);
    updateSyringe(syringeB, pB);
  }

  setContrastInjecting(active) {
    const next = !!active;
    if (next && !this.contrastInjecting && this._injectorProgress > 0.85) {
      this._injectorProgress = 0;
    }
    this.contrastInjecting = next;
    if (this._injectorParts) {
      this._injectorParts.ledMat.color.setHex(next ? 0x4ade80 : 0x38bdf8);
      this._injectorParts.ledMat.emissive.setHex(next ? 0x22c55e : 0x06b6d4);
      this._injectorParts.ledMat.emissiveIntensity = next ? 1.8 : 0.9;
    }
    this._drawInjectorScreen();
  }

  updateQueueMonitor(clinicalCase = null) {
    this._drawQueueMonitor(clinicalCase);
  }

  _drawQueueMonitor(clinicalCase = null) {
    if (!this._queueMonitor) return;
    const activeId = clinicalCase?.id || 'default';
    if (activeId === this._queueCaseId) return;
    this._queueCaseId = activeId;

    const { canvas, ctx: g, tex } = this._queueMonitor;
    const w = canvas.width, h = canvas.height;

    g.fillStyle = '#07111f';
    g.fillRect(0, 0, w, h);

    g.fillStyle = '#0369a1';
    g.fillRect(0, 0, w, 46);
    g.fillStyle = '#ffffff';
    g.font = 'bold 20px "Segoe UI", Arial, sans-serif';
    g.fillText('🏥 COLA DE PACIENTES · SERVICIO TC', 16, 30);

    const activeTitle = clinicalCase?.title || 'TC Cráneo Simple';
    const activePatient = clinicalCase?.patient || 'Turno TC-101 · Paciente Activo';
    const activeUrg = clinicalCase?.urgency || 'PRIORITARIO';

    g.fillStyle = '#0f2942';
    roundRectPath(g, 14, 58, w - 28, 72, 10);
    g.fill();
    g.strokeStyle = '#38bdf8';
    g.lineWidth = 2.5;
    g.stroke();

    g.fillStyle = '#22d3ee';
    g.font = 'bold 13px monospace';
    g.fillText('▶ EN ATENCIÓN · SALA TC-01', 26, 78);

    g.fillStyle = '#f8fafc';
    g.font = 'bold 18px "Segoe UI", Arial, sans-serif';
    g.fillText(activeTitle.slice(0, 38), 26, 102);

    g.fillStyle = '#94a3b8';
    g.font = '13px "Segoe UI", Arial, sans-serif';
    g.fillText(activePatient.slice(0, 48), 26, 121);

    g.fillStyle = '#0284c7';
    roundRectPath(g, w - 134, 68, 108, 26, 6);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = 'bold 12px monospace';
    g.textAlign = 'center';
    g.fillText(String(activeUrg).toUpperCase().slice(0, 12), w - 80, 85);
    g.textAlign = 'left';

    const queue = [
      { code: 'TC-102', name: 'TC Tórax Alta Resolución', tag: 'RUTINA', col: '#10b981' },
      { code: 'TC-103', name: 'Angio-TC Aorta Toracoabdominal', tag: 'URGENTE', col: '#ef4444' },
      { code: 'TC-104', name: 'Uro-TC Litiasis Renal (Prono)', tag: 'PRIORIDAD', col: '#f59e0b' },
      { code: 'TC-105', name: 'TC Cráneo Pediátrico (ALARA)', tag: 'PEDIÁTRICO', col: '#2dd4bf' },
    ];

    let y = 148;
    for (const q of queue) {
      g.fillStyle = '#0f172a';
      roundRectPath(g, 14, y, w - 28, 32, 6);
      g.fill();

      g.fillStyle = '#38bdf8';
      g.font = 'bold 13px monospace';
      g.fillText(q.code, 24, y + 21);

      g.fillStyle = '#e2e8f0';
      g.font = '14px "Segoe UI", Arial, sans-serif';
      g.fillText(q.name, 92, y + 21);

      g.fillStyle = q.col;
      roundRectPath(g, w - 118, y + 5, 92, 22, 5);
      g.fill();
      g.fillStyle = '#0f172a';
      g.font = 'bold 11px monospace';
      g.textAlign = 'center';
      g.fillText(q.tag, w - 72, y + 20);
      g.textAlign = 'left';

      y += 37;
    }

    tex.needsUpdate = true;
  }

  _buildReceptionArea() {
    // Mostrador detallado de Recepción en (-3.2, 0.5, 5.8)
    const deskGroup = new THREE.Group();
    deskGroup.position.set(-3.2, 0, 5.8);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.05 });
    const kickMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3, metalness: 0.1 });
    const topMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.12 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.22,
      roughness: 0.1,
    });

    const kick = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.12, 0.88), kickMat);
    kick.position.y = 0.06;
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.88, 0.94), bodyMat);
    body.position.y = 0.56;
    body.castShadow = true;
    body.receiveShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.63, 0.16, 0.97), trimMat);
    stripe.position.y = 0.68;
    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.08, 1.06), topMat);
    counterTop.position.y = 1.02;
    counterTop.castShadow = true;
    counterTop.receiveShadow = true;

    const frontLedge = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.07, 0.34), trimMat);
    frontLedge.position.set(0, 1.18, -0.34);
    const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.16, 0.08), bodyMat);
    frontPanel.position.set(0, 1.10, -0.45);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.55, 0.04), glassMat);
    glass.position.set(0.62, 1.48, -0.34);

    const clipboard = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.04, 0.52),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.55, roughness: 0.3 })
    );
    clipboard.position.set(0.55, 1.08, 0.12);
    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.03, 0.18), kickMat);
    kb.position.set(-0.55, 1.075, 0.22);

    const qCanvas = document.createElement('canvas');
    qCanvas.width = 512;
    qCanvas.height = 304;
    const qTex = new THREE.CanvasTexture(qCanvas);
    qTex.colorSpace = THREE.SRGBColorSpace;
    qTex.anisotropy = 4;
    this._queueMonitor = { canvas: qCanvas, ctx: qCanvas.getContext('2d'), tex: qTex };

    const monStand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.38, 12), kickMat);
    monStand.position.set(-0.62, 1.24, -0.05);
    const monFrame = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.62, 0.07), kickMat);
    monFrame.position.set(-0.62, 1.54, -0.05);
    monFrame.rotation.y = 0.22;
    const monScreenMat = new THREE.MeshStandardMaterial({
      map: qTex,
      emissive: 0xffffff,
      emissiveMap: qTex,
      emissiveIntensity: 0.62,
      roughness: 0.2,
    });
    const monFaceFront = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.56), monScreenMat);
    monFaceFront.position.set(-0.62, 1.54, -0.05);
    monFaceFront.rotation.y = 0.22 + Math.PI;
    monFaceFront.translateZ(0.04);

    const monFaceBack = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.56), monScreenMat);
    monFaceBack.position.set(-0.62, 1.54, -0.05);
    monFaceBack.rotation.y = 0.22;
    monFaceBack.translateZ(0.04);

    deskGroup.add(
      kick, body, stripe, counterTop, frontLedge, frontPanel,
      glass, clipboard, kb, monStand, monFrame, monFaceFront, monFaceBack
    );
    this._add(deskGroup);
    this._solid({ center: [-3.2, 0.55, 5.8], size: [2.65, 1.1, 0.98] });

    this._add(makeSign('📋 RECEPCIÓN / ÓRDENES', { position: [-3.2, 2.38, 5.8], bg: '#0369a1', fg: '#ffffff', width: 2.9, height: 0.62 }));
    this._drawQueueMonitor(null);

    // Banco de espera hospitalario ergonómico en (2.1, 0, 7.8)
    const benchGroup = new THREE.Group();
    benchGroup.position.set(2.1, 0, 7.8);
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.75, roughness: 0.25 });
    const cushionMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.55 });

    const beam = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.12), chromeMat);
    beam.position.set(0, 0.36, 0);
    benchGroup.add(beam);
    [-0.92, 0.92].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.58), chromeMat);
      leg.position.set(lx, 0.18, 0);
      benchGroup.add(leg);
    });
    [-0.72, 0, 0.72].forEach((sx) => {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.09, 0.56), cushionMat);
      seat.position.set(sx, 0.44, -0.02);
      seat.castShadow = true;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.48, 0.09), cushionMat);
      back.position.set(sx, 0.72, 0.24);
      back.castShadow = true;
      benchGroup.add(seat, back);
    });
    this._add(benchGroup);
    this._solid({ center: [2.1, 0.45, 7.8], size: [2.25, 0.9, 0.68] });

    // Macetas clínicas en esquinas de Recepción
    [-7.3, 3.5].forEach((px) => {
      const pot = makeBlock({ size: [0.58, 0.52, 0.58], color: 0xf1f5f9, position: [px, 0.26, 8.35], studs: false });
      const soil = makeBlock({ size: [0.50, 0.06, 0.50], color: 0x57534e, position: [px, 0.52, 8.35], studs: false });
      const bush1 = makeBlock({ size: [0.76, 0.68, 0.76], color: 0x16a34a, position: [px, 0.88, 8.35] });
      const bush2 = makeBlock({ size: [0.52, 0.44, 0.52], color: 0x22c55e, position: [px, 1.38, 8.35] });
      this._add(pot);
      this._add(soil);
      this._add(bush1);
      this._add(bush2);
      this._solid({ center: [px, 0.6, 8.35], size: [0.64, 1.2, 0.64] });
    });
  }

  _buildWardrobeLocker() {
    // Vestuario / Casillero de Tecnólogo en pared Oeste de Recepción (-7.58, 0, 5.2), mirando +X
    const group = new THREE.Group();
    group.position.set(-7.58, 0, 5.2);

    const cabinetMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.2 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.4, metalness: 0.15 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.3 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.8, roughness: 0.2 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 1.84), darkMat);
    base.position.y = 0.06;
    group.add(base);

    const leftBox = new THREE.Mesh(new THREE.BoxGeometry(0.66, 2.02, 0.88), cabinetMat);
    leftBox.position.set(0, 1.13, 0.46);
    leftBox.castShadow = true;
    leftBox.receiveShadow = true;
    group.add(leftBox);

    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.90, 0.80), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));
    doorPanel.position.set(0.33, 1.13, 0.46);
    group.add(doorPanel);

    for (let i = 0; i < 4; i++) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.42), darkMat);
      vent.position.set(0.34, 1.88 - i * 0.07, 0.46);
      group.add(vent);
    }
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.04), chromeMat);
    handle.position.set(0.36, 1.15, 0.16);
    group.add(handle);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.02, 0.90), cabinetMat);
    backWall.position.set(-0.29, 1.13, -0.45);
    const sideOuter = new THREE.Mesh(new THREE.BoxGeometry(0.66, 2.02, 0.08), cabinetMat);
    sideOuter.position.set(0, 1.13, -0.88);
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.10, 1.86), accentMat);
    topCap.position.set(0.01, 2.18, 0);
    group.add(backWall, sideOuter, topCap);

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.80, 10), chromeMat);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(0.02, 1.88, -0.45);
    group.add(rod);

    const coatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
    const coatBody = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.52), coatMat);
    coatBody.position.set(0.02, 1.28, -0.45);
    coatBody.castShadow = true;
    const coatCollar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.24), coatMat);
    coatCollar.position.set(0.03, 1.82, -0.45);
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.10, 0.08), new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0284c7, emissiveIntensity: 0.35 }));
    badge.position.set(0.10, 1.54, -0.34);
    group.add(coatBody, coatCollar, badge);

    const glassDoor = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 1.94, 0.80),
      new THREE.MeshStandardMaterial({ color: 0xe0e7ff, transparent: true, opacity: 0.22, roughness: 0.1 })
    );
    glassDoor.position.set(0.32, 1.13, -0.45);
    group.add(glassDoor);

    const sign = makeSign('🥼 VESTUARIO TECNÓLOGO', {
      position: [0.22, 2.55, 0],
      bg: '#312e81',
      fg: '#e0e7ff',
      width: 2.1,
      height: 0.44,
    });
    sign.rotation.y = Math.PI / 2;
    group.add(sign);

    this._add(group);
    this._solid({ center: [-7.58, 1.1, 5.2], size: [0.72, 2.2, 1.86] });
  }

  _buildConsoleArea() {
    // Escritorio de Consola en (6.0, 0.45, -2.5) mirando por el vidrio plomado hacia -X
    const deskGroup = new THREE.Group();
    deskGroup.position.set(6.0, 0, -2.5);

    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.25 });
    const topMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.15 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.35 });

    const deskBody = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.88, 3.36), baseMat);
    deskBody.position.y = 0.44;
    deskBody.castShadow = true;
    deskBody.receiveShadow = true;
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.08, 3.52), topMat);
    deskTop.position.y = 0.92;
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    const frontStrip = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.07, 3.40), accentMat);
    frontStrip.position.y = 0.82;
    deskGroup.add(deskBody, deskTop, frontStrip);

    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.035, 0.62), baseMat);
    kb.position.set(0.24, 0.98, 0.05);
    const rxPod = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.34), baseMat);
    rxPod.position.set(0.24, 0.99, -0.58);
    const rxBtn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.03, 14),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.6 })
    );
    rxBtn.position.set(0.24, 1.03, -0.58);
    const micStem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.34, 8), baseMat);
    micStem.position.set(0.14, 1.12, 0.72);
    micStem.rotation.z = -0.35;
    deskGroup.add(kb, rxPod, rxBtn, micStem);

    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.78, 0.42), baseMat);
    tower.position.set(-0.15, 0.39, -2.05);
    tower.castShadow = true;
    const towerLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.42, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 1.1 })
    );
    towerLed.position.set(0.14, 0.46, -2.05);
    deskGroup.add(tower, towerLed);

    const chair = new THREE.Group();
    chair.position.set(0.85, 0, -1.55);
    chair.rotation.y = 0.4;
    const chairBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.06, 12), baseMat);
    chairBase.position.y = 0.06;
    const chairStem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 10), baseMat);
    chairStem.position.y = 0.28;
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.50), baseMat);
    chairSeat.position.y = 0.50;
    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.56, 0.46), accentMat);
    chairBack.position.set(0.22, 0.80, 0);
    chair.add(chairBase, chairStem, chairSeat, chairBack);
    deskGroup.add(chair);

    const buildMonitor = (localZ, yawOffset) => {
      const mGroup = new THREE.Group();
      mGroup.position.set(-0.20, 0.96, localZ);
      mGroup.rotation.y = Math.PI / 2 + yawOffset;

      const standFoot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.24), baseMat);
      standFoot.position.y = 0.015;
      const standNeck = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.36, 0.06), baseMat);
      standNeck.position.set(0, 0.20, -0.05);
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.68, 0.06), baseMat);
      bezel.position.set(0, 0.48, 0);
      bezel.castShadow = true;

      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 288;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;

      const scrMat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: 0.72,
        roughness: 0.18,
      });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.62), scrMat);
      screen.position.set(0, 0.48, 0.034);

      mGroup.add(standFoot, standNeck, bezel, screen);
      deskGroup.add(mGroup);
      return { canvas, ctx: canvas.getContext('2d'), tex };
    };

    this._consoleLeft = buildMonitor(0.84, 0.14);
    this._consoleRight = buildMonitor(-0.84, -0.14);

    this._add(deskGroup);
    this._solid({ center: [6.0, 0.45, -2.5], size: [1.1, 0.92, 3.42] });

    const conSign = makeSign('⚡ CONSOLA DE ADQUISICIÓN', {
      position: [6.0, 2.38, -2.5],
      bg: '#065f46',
      fg: '#ecfdf5',
      width: 2.9,
      height: 0.58,
    });
    conSign.rotation.y = Math.PI / 2;
    this._add(conSign);

    const alaraSign = makeSign('☢️ PRINCIPIO ALARA · PROTECCIÓN RADIOLÓGICA\nOptimizar kV · mAs · Pitch · Centraje en Isocentro', {
      position: [10.94, 2.3, -2.5],
      bg: '#0f172a',
      fg: '#34d399',
      width: 4.4,
      height: 0.95,
    });
    alaraSign.rotation.y = -Math.PI / 2;
    this._add(alaraSign);

    this.updateConsoleScreens({});
  }

  _drawMiniAxial(g, cx, cy, r, caseId, contrastOn, xrayActive) {
    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fillStyle = '#030712';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = xrayActive ? '#ef4444' : '#0ea5e9';
    g.stroke();
    g.clip();

    const id = String(caseId || 'craneo').toLowerCase();

    if (id.includes('torax') || id.includes('angio')) {
      g.fillStyle = '#334155';
      g.beginPath(); g.ellipse(cx, cy, r * 0.82, r * 0.64, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#e2e8f0';
      g.lineWidth = 3;
      g.setLineDash([6, 5]);
      g.beginPath(); g.ellipse(cx, cy, r * 0.72, r * 0.54, 0, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
      g.fillStyle = '#050a14';
      g.beginPath(); g.ellipse(cx - r * 0.30, cy, r * 0.33, r * 0.42, -0.1, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + r * 0.30, cy, r * 0.33, r * 0.42, 0.1, 0, Math.PI * 2); g.fill();
      g.fillStyle = contrastOn ? '#7dd3fc' : '#64748b';
      g.beginPath(); g.ellipse(cx + r * 0.06, cy - r * 0.10, r * 0.22, r * 0.24, 0.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = contrastOn ? '#ffffff' : '#94a3b8';
      g.beginPath(); g.arc(cx + r * 0.08, cy + r * 0.18, r * 0.09, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f8fafc';
      g.beginPath(); g.arc(cx, cy + r * 0.40, r * 0.11, 0, Math.PI * 2); g.fill();
    } else if (id.includes('abdomen') || id.includes('uro') || id.includes('bariat')) {
      const rx = id.includes('bariat') ? r * 0.88 : r * 0.76;
      const ry = id.includes('bariat') ? r * 0.74 : r * 0.60;
      g.fillStyle = '#475569';
      g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = contrastOn ? '#94a3b8' : '#64748b';
      g.beginPath(); g.ellipse(cx - r * 0.30, cy - r * 0.06, r * 0.28, r * 0.30, -0.2, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + r * 0.36, cy + r * 0.08, r * 0.16, r * 0.20, 0.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = contrastOn ? '#cbd5e1' : '#7c8ba1';
      g.beginPath(); g.ellipse(cx - r * 0.24, cy + r * 0.24, r * 0.12, r * 0.15, 0.3, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + r * 0.24, cy + r * 0.24, r * 0.12, r * 0.15, -0.3, 0, Math.PI * 2); g.fill();
      g.fillStyle = contrastOn ? '#ffffff' : '#94a3b8';
      g.beginPath(); g.arc(cx + r * 0.04, cy + r * 0.14, r * 0.07, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f8fafc';
      g.beginPath(); g.arc(cx, cy + r * 0.34, r * 0.12, 0, Math.PI * 2); g.fill();
    } else if (id.includes('rodilla')) {
      g.fillStyle = '#475569';
      g.beginPath(); g.ellipse(cx, cy, r * 0.66, r * 0.66, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e2e8f0';
      g.beginPath(); g.ellipse(cx - r * 0.16, cy + r * 0.06, r * 0.20, r * 0.24, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + r * 0.16, cy + r * 0.06, r * 0.20, r * 0.24, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f8fafc';
      g.beginPath(); g.ellipse(cx, cy - r * 0.36, r * 0.20, r * 0.10, 0, 0, Math.PI * 2); g.fill();
    } else if (id.includes('cervical')) {
      g.fillStyle = '#475569';
      g.beginPath(); g.ellipse(cx, cy, r * 0.62, r * 0.62, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#020617';
      g.beginPath(); g.arc(cx, cy - r * 0.24, r * 0.12, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f8fafc';
      g.beginPath(); g.ellipse(cx, cy + r * 0.08, r * 0.22, r * 0.16, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#1e293b';
      g.beginPath(); g.arc(cx, cy + r * 0.22, r * 0.09, 0, Math.PI * 2); g.fill();
    } else {
      const sc = id.includes('pediat') ? 0.78 : 1.0;
      g.strokeStyle = '#f8fafc';
      g.lineWidth = 6 * sc;
      g.beginPath(); g.ellipse(cx, cy, r * 0.56 * sc, r * 0.70 * sc, 0, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#64748b';
      g.beginPath(); g.ellipse(cx, cy, r * 0.51 * sc, r * 0.65 * sc, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#0f172a';
      g.beginPath(); g.ellipse(cx - r * 0.08 * sc, cy, r * 0.07 * sc, r * 0.24 * sc, -0.25, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + r * 0.08 * sc, cy, r * 0.07 * sc, r * 0.24 * sc, 0.25, 0, Math.PI * 2); g.fill();
    }

    g.strokeStyle = xrayActive ? 'rgba(239,68,68,0.75)' : 'rgba(56,189,248,0.35)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(cx - r, cy); g.lineTo(cx + r, cy);
    g.moveTo(cx, cy - r); g.lineTo(cx, cy + r);
    g.stroke();

    g.restore();
  }

  updateConsoleScreens({ clinicalCase, state, doseMetrics, xrayActive } = {}) {
    const merged = {
      clinicalCase: clinicalCase !== undefined ? clinicalCase : (this._lastConsoleData?.clinicalCase || null),
      state: state !== undefined ? state : (this._lastConsoleData?.state || null),
      doseMetrics: doseMetrics !== undefined ? doseMetrics : (this._lastConsoleData?.doseMetrics || null),
      xrayActive: typeof xrayActive === 'boolean' ? xrayActive : this.xrayActive,
    };
    this._lastConsoleData = merged;

    if (merged.clinicalCase) {
      this._drawQueueMonitor(merged.clinicalCase);
    }

    if (typeof merged.state?.contrastFlow === 'number' && merged.state.contrastFlow > 0) {
      if (Math.abs(this._injectorFlow - merged.state.contrastFlow) > 0.05) {
        this._injectorFlow = merged.state.contrastFlow;
        this._drawInjectorScreen();
      }
    }

    if (!this._consoleLeft || !this._consoleRight) return;

    const c = merged.clinicalCase || {};
    const s = merged.state || {};
    const d = merged.doseMetrics || {};
    const rx = !!merged.xrayActive;

    const kV = Number.isFinite(Number(s.kV)) ? Number(s.kV) : (c.techTarget?.kV ?? 120);
    const mAs = Number.isFinite(Number(s.mAs)) ? Number(s.mAs) : (c.techTarget?.mAs ?? 180);
    const pitch = Number.isFinite(Number(s.pitch)) ? Number(s.pitch) : (c.techTarget?.pitch ?? 1.0);
    const ctdi = Number.isFinite(Number(d.ctdiVol)) ? Number(d.ctdiVol) : (c.techTarget?.ctdiRef ?? 16.0);
    const dlp = Number.isFinite(Number(d.dlp)) ? Number(d.dlp) : (c.techTarget?.dlpRef ?? 420);
    const msv = Number.isFinite(Number(d.effectiveMSv)) ? Number(d.effectiveMSv) : 2.1;
    const tableY = Number.isFinite(Number(s.tableYCm)) ? Number(s.tableYCm) : 0;
    const tableZ = Number.isFinite(Number(s.tableZCm)) ? Number(s.tableZCm) : 0;
    const tiltDeg = Number.isFinite(Number(s.tiltDeg)) ? Number(s.tiltDeg) : 0;
    const alaraStatus = d.alaraStatus || 'ok';
    const alaraLabel = d.alaraLabel || 'ALARA Óptimo';

    const cacheKey = [
      c.id || '', c.title || '', s.orientation || '', s.arms || '',
      Math.round(tableY), Math.round(tableZ), Math.round(tiltDeg),
      kV, mAs, pitch.toFixed(2), ctdi.toFixed(1), Math.round(dlp), msv.toFixed(1),
      alaraStatus, s.scoutAcquired ? 1 : 0, s.lasersOn ? 1 : 0, s.zeroed ? 1 : 0,
      s.contrastEnabled ? 1 : 0, s.contrastPhase || '', rx ? 1 : 0,
    ].join('|');

    if (cacheKey === this._consoleCacheKey) return;
    this._consoleCacheKey = cacheKey;

    // === MONITOR 1 (IZQUIERDO): PROTOCOLO + POSICIONAMIENTO + TELEMETRÍA DOSIS ===
    {
      const { canvas, ctx: g, tex } = this._consoleLeft;
      const w = canvas.width, h = canvas.height;

      g.fillStyle = '#06101f';
      g.fillRect(0, 0, w, h);

      g.fillStyle = rx ? '#991b1b' : '#0f2942';
      g.fillRect(0, 0, w, 40);
      g.fillStyle = '#f8fafc';
      g.font = 'bold 16px "Segoe UI", Arial, sans-serif';
      g.fillText('CONSOLA TC · PROTOCOLO Y DOSIS', 14, 26);

      g.fillStyle = rx ? '#ef4444' : '#10b981';
      roundRectPath(g, w - 138, 8, 126, 24, 6);
      g.fill();
      g.fillStyle = rx ? '#ffffff' : '#022c22';
      g.font = 'bold 13px monospace';
      g.textAlign = 'center';
      g.fillText(rx ? '☢️ RX ACTIVO' : '● LISTO', w - 75, 24);
      g.textAlign = 'left';

      g.fillStyle = '#38bdf8';
      g.font = 'bold 19px "Segoe UI", Arial, sans-serif';
      g.fillText((c.title || 'TC Cráneo Simple (En Espera)').slice(0, 38), 14, 68);

      g.fillStyle = '#cbd5e1';
      g.font = '13px monospace';
      g.fillText(`${formatOrientation(s.orientation)}  ·  ${formatArms(s.arms)}`, 14, 90);
      g.fillStyle = '#94a3b8';
      g.fillText(
        `Mesa Y:${tableY.toFixed(0)}cm   Z:${tableZ.toFixed(0)}cm   Tilt:${tiltDeg.toFixed(0)}°`,
        14,
        110
      );

      const cells = [
        { k: 'TENSIÓN', v: `${kV} kV`, col: '#38bdf8' },
        { k: 'CORRIENTE', v: `${mAs} mAs`, col: '#38bdf8' },
        { k: 'PITCH', v: `${pitch.toFixed(2)}`, col: '#2dd4bf' },
        { k: 'CTDIvol', v: `${ctdi.toFixed(1)} mGy`, col: '#fbbf24' },
        { k: 'DLP', v: `${Math.round(dlp)} mGy·cm`, col: '#fb923c' },
        { k: 'DOSIS EF.', v: `${msv.toFixed(1)} mSv`, col: '#34d399' },
      ];
      const cw = 156, ch = 54, gap = 10;
      cells.forEach((cell, i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const cx = 14 + col * (cw + gap);
        const cy = 122 + row * (ch + 8);
        g.fillStyle = '#0f1c30';
        roundRectPath(g, cx, cy, cw, ch, 8);
        g.fill();
        g.strokeStyle = 'rgba(148,163,184,0.22)';
        g.lineWidth = 1;
        g.stroke();

        g.fillStyle = '#94a3b8';
        g.font = 'bold 11px monospace';
        g.fillText(cell.k, cx + 10, cy + 18);

        g.fillStyle = cell.col;
        g.font = 'bold 18px monospace';
        g.fillText(cell.v, cx + 10, cy + 43);
      });

      const alaraCol = alaraStatus === 'danger' ? '#ef4444' : (alaraStatus === 'warn' ? '#f59e0b' : '#10b981');
      g.fillStyle = alaraCol;
      roundRectPath(g, 14, 248, 250, 28, 6);
      g.fill();
      g.fillStyle = '#020617';
      g.font = 'bold 13px monospace';
      g.fillText(`ALARA: ${String(alaraLabel).slice(0, 22)}`, 24, 267);

      const contrastOn = !!s.contrastEnabled;
      g.fillStyle = contrastOn ? '#0891b2' : '#1e293b';
      roundRectPath(g, 274, 248, 224, 28, 6);
      g.fill();
      g.fillStyle = contrastOn ? '#ecfeff' : '#94a3b8';
      g.fillText(contrastOn ? `💉 IV: ${formatPhase(s.contrastPhase)}` : '💉 IV: SIN CONTRASTE', 284, 267);

      if (rx) {
        g.strokeStyle = '#ef4444';
        g.lineWidth = 8;
        g.strokeRect(4, 4, w - 8, h - 8);
      }

      tex.needsUpdate = true;
    }

    // === MONITOR 2 (DERECHO): MINI GRÁFICO AXIAL + ESTADO DE ADQUISICIÓN ===
    {
      const { canvas, ctx: g, tex } = this._consoleRight;
      const w = canvas.width, h = canvas.height;

      g.fillStyle = '#06101f';
      g.fillRect(0, 0, w, h);

      g.fillStyle = rx ? '#b91c1c' : '#064e3b';
      g.fillRect(0, 0, w, 40);
      g.fillStyle = '#f8fafc';
      g.font = 'bold 16px "Segoe UI", Arial, sans-serif';
      g.fillText('VISOR AXIAL · ADQUISICIÓN', 14, 26);

      g.fillStyle = rx ? '#fef08a' : '#6ee7b7';
      g.font = 'bold 13px monospace';
      g.textAlign = 'right';
      g.fillText(rx ? '☢️ EMISIÓN RX' : 'SISTEMA OK', w - 14, 25);
      g.textAlign = 'left';

      this._drawMiniAxial(g, 132, 162, 98, c.id || 'craneo', !!s.contrastEnabled, rx);

      g.fillStyle = '#94a3b8';
      g.font = '11px monospace';
      g.fillText(`REGIÓN: ${(c.regionLabel || 'CRÁNEO').toUpperCase().slice(0, 18)}`, 22, 276);

      const px = 252;
      const items = [
        { lbl: 'TOPOGRAMA SCOUT', ok: !!s.scoutAcquired, txt: s.scoutAcquired ? 'ADQUIRIDO' : 'PENDIENTE' },
        { lbl: 'LÁSER CENTRAJE', ok: !!s.lasersOn, txt: s.lasersOn ? 'ACTIVO' : 'APAGADO' },
        { lbl: 'CERO DE MESA', ok: !!s.zeroed, txt: s.zeroed ? 'FIJADO' : 'SIN FIJAR' },
        { lbl: 'CONTRASTE IV', ok: !!s.contrastEnabled, txt: s.contrastEnabled ? `${formatPhase(s.contrastPhase).toUpperCase()}` : 'OFF' },
      ];

      items.forEach((it, idx) => {
        const iy = 56 + idx * 38;
        g.fillStyle = '#0f1c30';
        roundRectPath(g, px, iy, 244, 32, 6);
        g.fill();
        g.fillStyle = '#94a3b8';
        g.font = 'bold 11px monospace';
        g.fillText(it.lbl, px + 10, iy + 20);
        g.fillStyle = it.ok ? '#34d399' : '#fbbf24';
        g.textAlign = 'right';
        g.fillText(it.txt, px + 234, iy + 20);
        g.textAlign = 'left';
      });

      g.fillStyle = rx ? '#dc2626' : '#0f2942';
      roundRectPath(g, px, 214, 244, 58, 10);
      g.fill();
      g.strokeStyle = rx ? '#fef08a' : '#38bdf8';
      g.lineWidth = 2.5;
      g.stroke();

      g.fillStyle = rx ? '#ffffff' : '#7dd3fc';
      g.font = rx ? 'bold 21px "Segoe UI", Arial, sans-serif' : 'bold 15px monospace';
      g.textAlign = 'center';
      g.fillText(rx ? '☢️ RX ACTIVO' : 'LISTO PARA ADQUISICIÓN', px + 122, rx ? 245 : 242);
      g.font = '12px monospace';
      g.fillStyle = rx ? '#fef08a' : '#94a3b8';
      g.fillText(rx ? 'PUERTA PLOMADA CERRADA' : 'PRESIONE DISPARO EN CONSOLA', px + 122, 263);
      g.textAlign = 'left';

      if (rx) {
        g.strokeStyle = '#ef4444';
        g.lineWidth = 8;
        g.strokeRect(4, 4, w - 8, h - 8);
      }

      tex.needsUpdate = true;
    }
  }

  getWorldSpawnPoint() {
    return { pos: this.spawnPoint.clone(), yaw: this.spawnYaw };
  }

  async build() {
    if (this._built) return;
    this._setupGlobalLighting(1.6, 14);

    const wallH = 4.2;
    const wallCol = 0xdbeafe;
    const trimCol = 0x0284c7;
    const addWall = (sx, sy, sz, x, y, z, col = wallCol) => {
      const m = this._add(makeBlock({ size: [sx, sy, sz], color: col, position: [x, y, z], studs: false }));
      this._solid(m);
      return m;
    };

    // Suelo aislado Mundo TC (X: -8..+11.25 -> ancho 19.25, centro 1.625; Z: -7..+9 -> prof 16, centro 1)
    const floorMat = new THREE.MeshStandardMaterial({
      map: this._makeFloorTexture(14, 14),
      roughness: 0.28,
      metalness: 0.06,
    });
    const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(19.25, 0.5, 16), floorMat);
    floorMesh.position.set(1.625, -0.25, 1);
    floorMesh.receiveShadow = true;
    this._add(floorMesh);
    this._solid(floorMesh);

    // Líneas guía en el piso (Recepción -> Sala TC -> Consola TC)
    this._buildTCFloorGuideLines();

    // Franja amarilla de seguridad + tapete antiestático alrededor del escáner TC
    this._add(makeBlock({ size: [5.6, 0.014, 5.4], color: 0xfacc15, position: [-1.5, 0.011, -1.6], studs: false }));
    this._add(makeBlock({ size: [5.2, 0.016, 5.0], color: 0x334155, position: [-1.5, 0.014, -1.6], studs: false }));

    // Paredes perimetrales cerradas Mundo TC (sin techo sólido para no bloquear cámara orbital)
    addWall(20.2, wallH, 0.5, 1.6, wallH / 2, -7.25);   // Norte (-Z)
    addWall(20.2, wallH, 0.5, 1.6, wallH / 2, 9.25);    // Sur (+Z)
    addWall(0.5, wallH, 16.5, -8.25, wallH / 2, 1);     // Oeste (-X)
    addWall(0.45, wallH, 16.5, 11.475, wallH / 2, 1);   // Este cerrado (+X = 11.25)

    // Zócalo hospitalario perimetral + guardacamillas TC
    this._add(makeBlock({ size: [19.25, 0.24, 0.08], color: trimCol, position: [1.625, 0.12, -6.96], studs: false }));
    this._add(makeBlock({ size: [19.25, 0.24, 0.08], color: trimCol, position: [1.625, 0.12, 8.96], studs: false }));
    this._add(makeBlock({ size: [0.08, 0.24, 16], color: trimCol, position: [-7.96, 0.12, 1], studs: false }));
    this._add(makeBlock({ size: [0.08, 0.24, 16], color: trimCol, position: [11.21, 0.12, 1], studs: false }));
    this._add(makeBlock({ size: [19.0, 0.12, 0.06], color: 0x93c5fd, position: [1.5, 1.05, -6.97], studs: false }));
    this._add(makeBlock({ size: [0.06, 0.12, 16], color: 0x93c5fd, position: [-7.97, 1.05, 1], studs: false }));

    // Barras LED cálidas Mundo TC
    this._buildTCCeilingLights();

    // Muro divisor Sala TC / Consola TC (X = 4.2) con vidrio plomado y puerta TC (Z=2.0..4.6); sur sólido (Z=4.6..9.0)
    addWall(0.35, 1.15, 9.0, 4.2, 0.575, -2.5, 0xe2e8f0);
    addWall(0.35, 1.1, 9.0, 4.2, 3.65, -2.5, 0xe2e8f0);
    addWall(0.35, 2.0, 1.2, 4.2, 2.1, -6.4, 0xe2e8f0);
    addWall(0.35, 2.0, 1.2, 4.2, 2.1, 1.4, 0xe2e8f0);

    const leadGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 2.0, 6.6),
      new THREE.MeshStandardMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.22,
        roughness: 0.12,
        metalness: 0.12,
      })
    );
    leadGlass.position.set(4.2, 2.1, -2.5);
    this._add(leadGlass);
    this._solid(leadGlass);

    this._add(makeBlock({ size: [0.40, 0.08, 6.68], color: 0x334155, position: [4.2, 1.15, -2.5], studs: false }));
    this._add(makeBlock({ size: [0.40, 0.08, 6.68], color: 0x334155, position: [4.2, 3.10, -2.5], studs: false }));

    // Dintel sobre puerta automática TC (Z: +2.0..+4.6) y muro sur sólido (Z: +4.6..+9.0)
    addWall(0.35, 1.1, 2.6, 4.2, 3.65, 3.3, 0xe2e8f0);
    addWall(0.35, wallH, 4.4, 4.2, wallH / 2, 6.8, 0xe2e8f0);

    // Cartel en muro este cerrado de Consola TC indicando retorno al Servicio de Imagenología
    const tcExitSign = makeSign('🏥 SERVICIO DE IMAGENOLOGÍA\nUse "← Hospital" para volver al listado RIS', {
      position: [11.20, 2.85, 3.3],
      bg: '#0f172a',
      fg: '#38bdf8',
      width: 3.3,
      height: 0.62,
    });
    tcExitSign.rotation.y = -Math.PI / 2;
    this._add(tcExitSign);

    // Puerta corrediza plomada automática + letrero luminoso RAYOS X + baliza
    this._buildSlidingDoor();

    // Carteles principales Mundo TC
    this._add(makeSign('🏥 UNIDAD DE TOMOGRAFÍA COMPUTADA (TC)', { position: [-1.5, 3.45, -6.92], bg: '#0f172a', fg: '#38bdf8', width: 6.4, height: 0.82 }));
    this._add(makeSign('☢️ ZONA CONTROLADA', { position: [-5.8, 2.65, -6.92], bg: '#facc15', fg: '#0f172a', width: 2.8, height: 0.60 }));
    this._add(makeSign('🖥️ SALA DE CONSOLA TC', { position: [7.6, 3.45, -6.92], bg: '#0f172a', fg: '#34d399', width: 4.2, height: 0.78 }));

    // Negatoscopio y Perchero plomado
    this._buildNegatoscopio();
    this._buildLeadApronRack();

    // Tomógrafo + Paciente en (-1.5, 0, -2.5)
    this.scanner.group.position.set(-1.5, 0, -2.5);
    this._add(this.scanner.group);
    this._solid({ center: [-1.5, 1.3, -2.5], size: [2.9, 2.6, 1.25] });
    this._solid({ center: [-1.5, 0.65, -0.8], size: [0.85, 1.3, 2.2] });

    // Inyector Dual de Contraste IV en (X=-3.6, Z=-1.6)
    this._buildContrastInjector();

    // Zona Recepción + Vestuario + Consola TC
    this._buildReceptionArea();
    this._buildWardrobeLocker();
    this._buildConsoleArea();

    // 4 Estaciones interactivas del Mundo TC
    this._createStation('order', '📋 Revisar Orden Médica', new THREE.Vector3(-3.2, 0.03, 4.3), 1.45, 0x38bdf8);
    this._createStation('gantry', '🎯 Posicionar Paciente en TC', new THREE.Vector3(0.95, 0.03, -1.35), 1.55, 0xfacc15);
    this._createStation('console', '⚡ Consola de Adquisición TC', new THREE.Vector3(7.4, 0.03, -2.5), 1.55, 0x34d399);
    this._createStation('wardrobe', '🥼 Cambiar Bata de Tecnólogo', new THREE.Vector3(-6.1, 0.03, 5.2), 1.3, 0x818cf8);

    this.setMissionStep(1);
    this.setLightingPreset(this._lightingPreset);
    this._built = true;
  }

  setMissionStep(step) {
    this.activeStep = step;
    const map = { 1: 'order', 2: 'gantry', 3: 'console' };
    const targetId = map[step];
    for (const st of this.stations) {
      st.beacon.visible = st.id === targetId;
    }
  }

  setXRayActive(active) {
    this.xrayActive = !!active;
    if (this.rxSignMat) {
      this.rxSignMat.color.setHex(this.xrayActive ? 0xef4444 : 0x7f1d1d);
      this.rxSignMat.emissive.setHex(this.xrayActive ? 0xdc2626 : 0x450a0a);
      this.rxSignMat.emissiveIntensity = this.xrayActive ? 2.4 : 0.4;
    }
    if (this.rxBeaconMat) {
      this.rxBeaconMat.color.setHex(this.xrayActive ? 0xef4444 : 0x7f1d1d);
      this.rxBeaconMat.emissive.setHex(this.xrayActive ? 0xff1e1e : 0x450a0a);
      this.rxBeaconMat.emissiveIntensity = this.xrayActive ? 2.8 : 0.3;
    }
    if (this.doorSensorLedMat) {
      this.doorSensorLedMat.color.setHex(this.xrayActive ? 0xef4444 : 0x22c55e);
      this.doorSensorLedMat.emissive.setHex(this.xrayActive ? 0xdc2626 : 0x22c55e);
      this.doorSensorLedMat.emissiveIntensity = this.xrayActive ? 2.0 : 1.0;
    }
    if (this.rxWarningLight && !this.xrayActive) {
      this.rxWarningLight.intensity = 0;
    }
    this.updateConsoleScreens({ xrayActive: this.xrayActive });
  }

  update(dt, t, playerPos) {
    if (t && typeof t === 'object' && typeof t.x === 'number') {
      playerPos = t;
      this._elapsed += dt;
      t = this._elapsed;
    } else if (typeof t !== 'number') {
      this._elapsed += dt;
      t = this._elapsed;
    } else {
      this._elapsed = t;
    }

    const pPos = playerPos || this.ctx?.player?.position || null;

    // 1. Estaciones en el suelo
    this._updateStationBeacons(dt, t);

    // 2. Tomógrafo y paciente voxel
    this.scanner.update(dt);
    this.patient.update(dt);

    // 3. Puerta corrediza plomada automática (abre hacia -Z al acercarse si !xrayActive, cierra durante RX)
    if (this.doorGroup) {
      const dist = pPos ? Math.hypot(pPos.x - 4.2, pPos.z - this._doorClosedZ) : Infinity;
      const targetOpen = this.xrayActive ? 0 : (pPos ? (dist <= 2.65 ? 1 : 0) : 1);
      const speed = targetOpen > this._doorOpen ? 4.6 : 3.2;

      if (this._doorOpen < targetOpen) {
        this._doorOpen = Math.min(targetOpen, this._doorOpen + dt * speed);
      } else if (this._doorOpen > targetOpen) {
        this._doorOpen = Math.max(targetOpen, this._doorOpen - dt * speed);
      }

      this.doorGroup.position.z = this._doorClosedZ + this._doorOpen * this._doorOpenOffsetZ;

      if (this.doorCollider) {
        const playerInDoorway = pPos
          ? (Math.abs(pPos.x - 4.2) < 0.72 && pPos.z > 1.85 && pPos.z < 4.75)
          : false;
        this.doorCollider.enabled = this.xrayActive && this._doorOpen < 0.35 && !playerInDoorway;
      }
    }

    // 4. Pulso de luz roja de advertencia RX
    if (this.xrayActive) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 10);
      if (this.rxBeaconMat) this.rxBeaconMat.emissiveIntensity = 1.6 + pulse * 2.2;
      if (this.rxWarningLight) this.rxWarningLight.intensity = 1.6 + pulse * 2.4;
    }

    // 5. Animación de émbolos y brillo del Inyector Dual IV
    if (this._injectorParts) {
      const prevProg = this._injectorProgress;
      if (this.contrastInjecting) {
        this._injectorProgress = Math.min(1, this._injectorProgress + dt * 0.42);
        const glow = 0.95 + Math.sin(t * 8) * 0.45;
        this._injectorParts.contrastMat.emissiveIntensity = glow;
        this._injectorParts.tubeMat.emissiveIntensity = 0.7 + Math.sin(t * 9) * 0.4;
      } else {
        this._injectorProgress = Math.max(0, this._injectorProgress - dt * 0.65);
        this._injectorParts.contrastMat.emissiveIntensity = 0.85;
        this._injectorParts.tubeMat.emissiveIntensity = 0.35;
      }

      if (Math.abs(this._injectorProgress - prevProg) > 0.0001) {
        this._applyInjectorPlungers();
        this._drawInjectorScreen();
      }
    }
  }

  dispose() {
    super.dispose();
    this.rxSignMat = null;
    this.rxBeaconMat = null;
    this.rxWarningLight = null;
    this.doorSensorLedMat = null;
    this.doorGroup = null;
    this.doorCollider = null;
    this._injectorParts = null;
    this._injectorScreen = null;
    this._injectorScreenKey = '';
    this._consoleLeft = null;
    this._consoleRight = null;
    this._consoleCacheKey = '';
    this._lastConsoleData = null;
    this._queueMonitor = null;
    this._queueCaseId = null;
    this._built = false;
  }
}

TCRoom.LIGHTING_PRESETS = LIGHTING_PRESETS;
