// HospitalRoom.js — Servicio de Imagenología TC + Ala RM 3.0T (Recepción, Vestuario, Sala TC, Consola TC, Zona III Consola RM y Zona IV Imán 3.0T)
import * as THREE from 'three';
import { makeBlock, makeSign, disposeObject } from './builders.js';
import { CTScanner } from './CTScanner.js';
import { MRIScanner } from './MRIScanner.js';
import { VoxelPatient } from './VoxelPatient.js';

function roundRectPath(g, x, y, w, h, r) {
  g.beginPath();
  if (typeof g.roundRect === 'function') {
    g.roundRect(x, y, w, h, r);
  } else {
    const rr = Math.min(r, w / 2, h / 2);
    g.moveTo(x + rr, y);
    g.lineTo(x + w - rr, y);
    g.quadraticCurveTo(x + w, y, x + w, y + rr);
    g.lineTo(x + w, y + h - rr);
    g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    g.lineTo(x + rr, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - rr);
    g.lineTo(x, y + rr);
    g.quadraticCurveTo(x, y, x + rr, y);
    g.closePath();
  }
}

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

export const LIGHTING_PRESETS = {
  clinical_day: {
    id: 'clinical_day',
    label: 'Clínico Día',
    bg: 0x0f172a,
    fog: 0x0f172a,
    hemiSky: 0xf0f9ff,
    hemiGround: 0x334155,
    hemiIntensity: 1.35,
    sunColor: 0xffffff,
    sunIntensity: 1.65,
    ceilingEmissive: 1.2,
    fillScale: 1.0,
  },
  night_shift: {
    id: 'night_shift',
    label: 'Guardia Nocturna',
    bg: 0x050a18,
    fog: 0x050a18,
    hemiSky: 0x93c5fd,
    hemiGround: 0x0f172a,
    hemiIntensity: 0.65,
    sunColor: 0xcbd5e1,
    sunIntensity: 0.72,
    ceilingEmissive: 0.65,
    fillScale: 0.45,
  },
  high_contrast: {
    id: 'high_contrast',
    label: 'Alto Contraste',
    bg: 0x1e293b,
    fog: 0x1e293b,
    hemiSky: 0xffffff,
    hemiGround: 0x475569,
    hemiIntensity: 1.75,
    sunColor: 0xffffff,
    sunIntensity: 2.05,
    ceilingEmissive: 1.6,
    fillScale: 1.25,
  },
};

export class HospitalRoom {
  constructor(ctx) {
    this.ctx = ctx;
    this.objects = [];
    this.colliders = [];
    this.stations = []; // { id, label, pos:Vector3, radius, ring, disc, beacon }
    this.activeWorld = 'tc';
    this.mriActiveStep = 1;
    this._buildTarget = null;
    this._worlds = {
      tc: {
        id: 'tc',
        built: false,
        root: new THREE.Group(),
        objects: [],
        colliders: [],
        stations: [],
        ceilingDiffMat: null,
        fills: [],
      },
      rm: {
        id: 'rm',
        built: false,
        root: new THREE.Group(),
        objects: [],
        colliders: [],
        stations: [],
        ceilingDiffMat: null,
        fills: [],
      },
    };
    this._worlds.tc.root.name = 'world-tc';
    this._worlds.rm.root.name = 'world-rm';

    this.scanner = new CTScanner();
    this.patient = new VoxelPatient();
    this.scanner.tableTop.add(this.patient.group);

    // Ala RM 3.0T (Zona IV): Escáner superconductor 3.0T + Paciente en camilla RM
    this.mriScanner = new MRIScanner();
    this.mriPatient = new VoxelPatient();
    this.mriPatient.setPatientProfile({
      somatotype: 'standard',
      gender: 'F',
      gownColor: 0xa78bfa,
      hairColor: 0x3b2314,
      hasIVLine: false,
    });
    this.mriScanner.tableTop.add(this.mriPatient.group);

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

    // Puerta corrediza blindada RF automática (Zona III <-> Zona IV en X=17.2, Z=3.3)
    this.mriDoorGroup = null;
    this.mriDoorCollider = null;
    this.mriDoorSensorLedMat = null;
    this.mriBeaconMat = null;
    this.mriWarningLight = null;
    this._mriDoorOpen = 0;
    this._mriDoorClosedZ = 3.3;
    this._mriDoorOpenOffsetZ = 2.48;
    this._mriScanning = false;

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

    // Monitores 3D en vivo en Consola RM 3.0T (Zona III)
    this._mriConsoleLeft = null;
    this._mriConsoleRight = null;
    this._mriConsoleCacheKey = '';
    this._lastMRIState = null;

    // Monitor en vivo de cola de pacientes en Recepción
    this._queueMonitor = null;
    this._queueCaseId = null;
    this._elapsed = 0;

    // Controles de iluminación clínica ambiental (sin afectar balizas RX/RM)
    this._lights = { hemi: null, sun: null, ceilingDiffMat: null, fills: [] };
    this._lightingPreset = 'clinical_day';
  }

  _add(obj) {
    if (this._buildTarget) {
      this._buildTarget.root.add(obj);
      this._buildTarget.objects.push(obj);
    } else {
      this.ctx.scene.add(obj);
      this.objects.push(obj);
    }
    return obj;
  }

  _solid(obj) {
    const c = this.ctx.physics.addBox(obj, { type: 'solid' });
    if (this._buildTarget) {
      this._buildTarget.colliders.push(c);
    } else {
      this.colliders.push(c);
    }
    return c;
  }

  _makeFloorTexture(repeatX = 17.25, repeatZ = 8) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const g = c.getContext('2d');

    // Fondo porcelanato hospitalario pulido (4x4 baldosas por repetición)
    g.fillStyle = '#e8eef5';
    g.fillRect(0, 0, 512, 512);

    const tile = 128;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const x = col * tile;
        const y = row * tile;
        const alt = (row + col) % 2 === 0;
        g.fillStyle = alt ? '#edf3f8' : '#e2eaf2';
        g.fillRect(x, y, tile, tile);

        // Brillo diagonal sutil de piso pulido
        const grad = g.createLinearGradient(x, y, x + tile, y + tile);
        grad.addColorStop(0, 'rgba(255,255,255,0.22)');
        grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
        grad.addColorStop(1, 'rgba(148,163,184,0.08)');
        g.fillStyle = grad;
        g.fillRect(x + 2, y + 2, tile - 4, tile - 4);

        // Micro motas tipo terrazo clínico determinísticas
        g.fillStyle = 'rgba(100,116,139,0.12)';
        for (let k = 0; k < 6; k++) {
          const sx = x + ((row * 37 + col * 53 + k * 29) % (tile - 14)) + 7;
          const sy = y + ((row * 61 + col * 23 + k * 41) % (tile - 14)) + 7;
          g.fillRect(sx, sy, 2, 2);
        }

        // Junta limpia
        g.strokeStyle = 'rgba(100,116,139,0.20)';
        g.lineWidth = 2;
        g.strokeRect(x + 1, y + 1, tile - 2, tile - 2);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatZ);
    tex.anisotropy = 4;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _addFloorChevron(group, x, z, rotY, colorHex) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.22);
    shape.lineTo(0.20, -0.14);
    shape.lineTo(0.08, -0.14);
    shape.lineTo(0, 0.02);
    shape.lineTo(-0.08, -0.14);
    shape.lineTo(-0.20, -0.14);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rotY;
    m.position.set(x, 0.014, z);
    group.add(m);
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

    // Ramal violeta/índigo: Recepción -> Vestuario (Wardrobe)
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

  _buildRMFloorGuideLines() {
    const group = new THREE.Group();

    const addStrip = (x, z, sx, sz, colorHex, y = 0.0095) => {
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.18,
        roughness: 0.35,
        metalness: 0.05,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.008, sz), mat);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      group.add(mesh);
    };

    const mriPink = 0xd946ef;
    const mriViolet = 0xa855f7;
    // Entrada RM (14.0, 5.0) -> Consola Zona III (14.2, -2.2) -> Puerta RF (17.2, 3.3) -> Imán Zona IV (19.4, -0.8)
    addStrip(14.2, 1.4, 0.20, 7.4, mriPink);
    addStrip(16.8, 3.3, 5.4, 0.20, mriViolet);
    addStrip(19.4, 1.25, 0.20, 4.3, mriViolet);
    // Ramal Filtro Metales / Vestuario RM (12.6, 5.2)
    addStrip(13.3, 5.2, 1.6, 0.14, 0x818cf8);

    this._addFloorChevron(group, 14.2, 1.1, 0, mriPink);
    this._addFloorChevron(group, 16.0, 3.3, -Math.PI / 2, mriViolet);
    this._addFloorChevron(group, 19.4, 1.4, 0, mriViolet);

    this._add(group);
  }

  _buildCeilingLightRig(bars, fillsSpec) {
    const group = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.65, roughness: 0.3 });
    const diffMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfef3c7,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    });

    for (const b of bars) {
      const [sx, sy, sz] = b.size;
      const housing = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), frameMat);
      housing.position.set(b.pos[0], b.pos[1], b.pos[2]);
      group.add(housing);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(sx - 0.08, 0.03, sz - 0.08), diffMat);
      panel.position.set(b.pos[0], b.pos[1] - sy / 2 - 0.005, b.pos[2]);
      group.add(panel);
    }

    const fills = [];
    for (const f of fillsSpec) {
      const pt = new THREE.PointLight(f.color, f.baseIntensity, f.dist, f.decay);
      pt.position.set(f.pos[0], f.pos[1], f.pos[2]);
      group.add(pt);
      fills.push({ light: pt, baseIntensity: f.baseIntensity });
    }

    this._add(group);
    if (this._buildTarget) {
      this._buildTarget.ceilingDiffMat = diffMat;
      this._buildTarget.fills = fills;
    } else {
      this._lights.ceilingDiffMat = diffMat;
      this._lights.fills = fills;
    }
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

  _buildRMCeilingLights() {
    this._buildCeilingLightRig(
      [
        { pos: [14.2, 4.15, -2.2], size: [0.42, 0.08, 3.4] },
        { pos: [14.2, 4.15, 4.5], size: [0.42, 0.08, 3.2] },
        { pos: [22.0, 4.15, -4.6], size: [3.8, 0.08, 0.42] },
        { pos: [22.0, 4.15, 0.6], size: [3.8, 0.08, 0.42] },
        { pos: [22.0, 4.15, 5.2], size: [3.4, 0.08, 0.42] },
      ],
      [
        { color: 0xf5f3ff, baseIntensity: 0.60, dist: 15, decay: 1.5, pos: [14.2, 3.85, -1.5] },
        { color: 0xede9fe, baseIntensity: 0.72, dist: 18, decay: 1.5, pos: [22.0, 3.85, -1.2] },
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

    // Carcasa metálica
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.36, 1.24, 0.12), frameMat);
    body.castShadow = true;
    group.add(body);

    // Pantalla iluminada con TC Cráneo + Tórax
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

    // Riel superior portaplacas + clips metálicos
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.06, 0.04), chromeMat);
    rail.position.set(0, 0.57, 0.06);
    group.add(rail);
    [-0.85, -0.25, 0.25, 0.85].forEach((cx) => {
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.05), chromeMat);
      clip.position.set(cx, 0.55, 0.075);
      group.add(clip);
    });

    // LED verde de encendido en esquina inferior derecha
    const led = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.03, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.4 })
    );
    led.position.set(1.06, -0.57, 0.065);
    group.add(led);

    // Etiqueta superior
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

    // Placa base fijada al muro
    const plate = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.24, 0.06), darkSteel);
    plate.position.set(0, 1.72, -0.12);
    group.add(plate);

    // Barra horizontal + soportes
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.15, 12), steelMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 1.72, 0.06);
    group.add(bar);

    [-0.95, 0, 0.95].forEach((bx) => {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.20), steelMat);
      bracket.position.set(bx, 1.72, -0.02);
      group.add(bracket);
    });

    // 3 delantales plomados con protector tiroideo
    const apronColors = [0x1d4ed8, 0x0f766e, 0x1e3a8a];
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });

    [-0.68, 0, 0.68].forEach((ax, idx) => {
      const apronMat = new THREE.MeshStandardMaterial({
        color: apronColors[idx],
        roughness: 0.55,
        metalness: 0.08,
      });

      // Percha metálica
      const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.04), steelMat);
      hanger.position.set(ax, 1.66, 0.06);
      group.add(hanger);

      // Cuerpo principal del delantal
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.96, 0.07), apronMat);
      body.position.set(ax, 1.15, 0.06);
      body.castShadow = true;
      group.add(body);

      // Hombros acolchados
      const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.09), trimMat);
      shoulder.position.set(ax, 1.58, 0.06);
      group.add(shoulder);

      // Cinturón de velcro amarillo/seguridad
      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.09), strapMat);
      belt.position.set(ax, 1.12, 0.065);
      group.add(belt);

      // Collarín tiroideo plomado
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

    // Riel superior corredizo (desde Z=-0.55 hasta Z=4.70 en el lado -X del muro divisor; hoja abre hacia -Z dejando libre el corredor sur)
    const track = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 5.25), aluMat);
    track.position.set(3.93, 3.14, 2.08);
    railGroup.add(track);

    // Jambas metálicas del vano
    [2.02, 4.58].forEach((jz) => {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.39, 3.1, 0.10), steelMat);
      jamb.position.set(4.2, 1.55, jz);
      railGroup.add(jamb);
    });

    // Sensores de movimiento en ambos lados del dintel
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

    // Hoja corrediza plomada (desplazada ligeramente en -X para deslizar sin z-fighting junto al muro sur)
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

    // Panel principal plomado
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.02, 2.54), leadLeafMat);
    leaf.position.set(0, 1.51, 0);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    door.add(leaf);

    // Marco perimetral metálico de la hoja
    const topTrim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 2.58), borderMat);
    topTrim.position.set(0, 2.98, 0);
    const botTrim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 2.58), borderMat);
    botTrim.position.set(0, 0.07, 0);
    door.add(topTrim, botTrim);

    // Carros rodantes superiores
    [-0.95, 0.95].forEach((rz) => {
      const roller = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.24), borderMat);
      roller.position.set(0, 3.08, rz);
      door.add(roller);
    });

    // Franja amarilla de seguridad radiológica
    const hazardMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.14, 2.48), hazardMat);
    stripe.position.set(0, 1.08, 0);
    door.add(stripe);

    // Mirilla vertical de vidrio plomado en la hoja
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

    // Manijas verticales en ambas caras
    [-0.10, 0.10].forEach((hx) => {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.72, 10), aluMat);
      handle.position.set(hx, 1.42, -0.95);
      door.add(handle);
    });

    // Letrero de puerta plomada en ambas caras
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

    // Letrero luminoso "RAYOS X" + baliza roja giratoria/pulsante sobre el dintel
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

    // Baliza roja superior sobre el letrero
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

    // Header
    g.fillStyle = this.contrastInjecting ? '#0891b2' : '#1e293b';
    g.fillRect(0, 0, w, 30);
    g.fillStyle = '#f8fafc';
    g.font = 'bold 14px "Segoe UI", Arial, sans-serif';
    g.fillText('INYECTOR DUAL IV', 10, 20);

    // Estado
    g.fillStyle = this.contrastInjecting ? '#4ade80' : '#38bdf8';
    g.font = 'bold 12px monospace';
    g.textAlign = 'right';
    g.fillText(this.contrastInjecting ? '● INYECTANDO' : 'EN ESPERA', w - 10, 20);
    g.textAlign = 'left';

    const pA = Math.min(1, this._injectorProgress / 0.72);
    const pB = Math.max(0, Math.min(1, (this._injectorProgress - 0.5) / 0.5));
    const volA = Math.max(0, Math.round(100 * (1 - pA)));
    const volB = Math.max(0, Math.round(50 * (1 - pB)));

    // Barra A: Contraste
    g.fillStyle = '#bae6fd';
    g.font = 'bold 12px monospace';
    g.fillText(`A · YODO: ${volA} mL`, 12, 54);
    g.fillStyle = '#1e293b';
    g.fillRect(12, 60, w - 24, 14);
    g.fillStyle = '#22d3ee';
    g.fillRect(12, 60, Math.round((w - 24) * (1 - pA)), 14);

    // Barra B: Salino
    g.fillStyle = '#e2e8f0';
    g.fillText(`B · SALINO: ${volB} mL`, 12, 94);
    g.fillStyle = '#1e293b';
    g.fillRect(12, 100, w - 24, 14);
    g.fillStyle = '#93c5fd';
    g.fillRect(12, 100, Math.round((w - 24) * (1 - pB)), 14);

    // Flujo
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

    // Base rodante de 5 patas con ruedas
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

    // Columna telescópica cromada + unidad de potencia intermedia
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

    // Cabezal dual inclinado hacia el paciente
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

    // LED indicador de estado en cabezal
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const statusLed = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.03), ledMat);
    statusLed.position.set(0, 0.08, 0.17);
    head.add(statusLed);

    // Pantalla digital del cabezal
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

    // Dos jeringas transparentes de acrílico (A: Contraste cian brillante, B: Solución salina clara)
    const barrelLen = 0.36;
    const maxFluidLen = 0.28;
    const barrelStartZ = 0.17; // trasero de la jeringa pegado al cabezal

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

      // Collarín de anclaje al cabezal
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.04, 16), darkMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.z = 0.01;
      sg.add(collar);

      // Cilindro acrílico transparente
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, barrelLen, 18), acrylicMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.z = barrelLen / 2;
      sg.add(barrel);

      // Anillos de graduación
      for (let t = 1; t <= 4; t++) {
        const tick = new THREE.Mesh(
          new THREE.TorusGeometry(0.053, 0.0025, 6, 18),
          new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
        );
        tick.position.z = t * (barrelLen / 5);
        sg.add(tick);
      }

      // Cono frontal + boquilla luer
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.050, 0.06, 16), acrylicMat);
      cone.rotation.x = Math.PI / 2;
      cone.position.z = barrelLen + 0.03;
      sg.add(cone);

      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.035, 10), chromeMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.z = barrelLen + 0.072;
      sg.add(tip);

      // Líquido interior (anclado hacia la boquilla en Z = barrelLen)
      const fluid = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, maxFluidLen, 16), fluidMat);
      fluid.rotation.x = Math.PI / 2;
      fluid.position.z = barrelLen - maxFluidLen / 2;
      sg.add(fluid);

      // Pistón de goma móvil + vástago cromado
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

    // Tubuladura IV en Y curvada suavemente hacia el borde de la camilla (visual-only)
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

    // Pequeño conector desde jeringa B al punto de unión Y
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

    // Fase 1 (0..0.72): bolo de contraste yodado; Fase 2 (0.50..1.0): lavado salino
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

  _drawQueueMonitor(clinicalCase = null) {
    if (!this._queueMonitor) return;
    const activeId = clinicalCase?.id || 'default';
    if (activeId === this._queueCaseId) return;
    this._queueCaseId = activeId;

    const { canvas, ctx: g, tex } = this._queueMonitor;
    const w = canvas.width, h = canvas.height;

    g.fillStyle = '#07111f';
    g.fillRect(0, 0, w, h);

    // Barra superior hospitalaria
    g.fillStyle = '#0369a1';
    g.fillRect(0, 0, w, 46);
    g.fillStyle = '#ffffff';
    g.font = 'bold 20px "Segoe UI", Arial, sans-serif';
    g.fillText('🏥 COLA DE PACIENTES · SERVICIO TC', 16, 30);

    const activeTitle = clinicalCase?.title || 'TC Cráneo Simple';
    const activePatient = clinicalCase?.patient || 'Turno TC-101 · Paciente Activo';
    const activeUrg = clinicalCase?.urgency || 'PRIORITARIO';

    // Tarjeta paciente actual en atención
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

    // Badge urgencia
    g.fillStyle = '#0284c7';
    roundRectPath(g, w - 134, 68, 108, 26, 6);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = 'bold 12px monospace';
    g.textAlign = 'center';
    g.fillText(String(activeUrg).toUpperCase().slice(0, 12), w - 80, 85);
    g.textAlign = 'left';

    // Lista de próximos turnos
    const queue = [
      { code: 'TC-102', name: 'TC Tórax Alta Resolución', tag: 'RUTINA', col: '#10b981' },
      { code: 'TC-103', name: 'Angio-TC Aorta Toracoabdominal', tag: 'URGENTE', col: '#ef4444' },
      { code: 'TC-104', name: 'Uro-TC Litiasis Renal (Prono)', tag: 'PRIORIDAD', col: '#f59e0b' },
      { code: 'TC-105', name: 'TC Cráneo Pediátrico (ALARA)', tag: 'PEDIÁTRICO', col: '#a855f7' },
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

    // Cuerpo del escritorio + zócalo inferior + banda azul clínica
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

    // Repisa elevada de atención frontal (-Z)
    const frontLedge = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.07, 0.34), trimMat);
    frontLedge.position.set(0, 1.18, -0.34);
    const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.16, 0.08), bodyMat);
    frontPanel.position.set(0, 1.10, -0.45);

    // Mampara higiénica de vidrio templado (solo lado derecho del mostrador)
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.55, 0.04), glassMat);
    glass.position.set(0.62, 1.48, -0.34);

    // Portapapeles brillante + teclado + carpeta clínica
    const clipboard = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.04, 0.52),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.55, roughness: 0.3 })
    );
    clipboard.position.set(0.55, 1.08, 0.12);
    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.03, 0.18), kickMat);
    kb.position.set(-0.55, 1.075, 0.22);

    // Monitor en vivo de Cola de Pacientes sobre brazo articulado (visible desde el frente y desde atrás)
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
    // Doble pantalla (frente hacia -Z/sala TC y espalda hacia +Z/spawn) para que se lea desde ambos lados!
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

    // Base + cuerpo principal (2 módulos: casillero cerrado + vitrina con bata médica colgada)
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 1.84), darkMat);
    base.position.y = 0.06;
    group.add(base);

    // Módulo Izquierdo (Z > 0): casillero cerrado metálico
    const leftBox = new THREE.Mesh(new THREE.BoxGeometry(0.66, 2.02, 0.88), cabinetMat);
    leftBox.position.set(0, 1.13, 0.46);
    leftBox.castShadow = true;
    leftBox.receiveShadow = true;
    group.add(leftBox);

    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.90, 0.80), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));
    doorPanel.position.set(0.33, 1.13, 0.46);
    group.add(doorPanel);

    // Rejillas de ventilación + manija
    for (let i = 0; i < 4; i++) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.42), darkMat);
      vent.position.set(0.34, 1.88 - i * 0.07, 0.46);
      group.add(vent);
    }
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.04), chromeMat);
    handle.position.set(0.36, 1.15, 0.16);
    group.add(handle);

    // Módulo Derecho (Z < 0): nicho abierto con bata médica blanca colgada
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.02, 0.90), cabinetMat);
    backWall.position.set(-0.29, 1.13, -0.45);
    const sideOuter = new THREE.Mesh(new THREE.BoxGeometry(0.66, 2.02, 0.08), cabinetMat);
    sideOuter.position.set(0, 1.13, -0.88);
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.10, 1.86), accentMat);
    topCap.position.set(0.01, 2.18, 0);
    group.add(backWall, sideOuter, topCap);

    // Barra cromada + Bata blanca de tecnólogo en percha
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

    // Puerta de cristal frontal transparente del nicho
    const glassDoor = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 1.94, 0.80),
      new THREE.MeshStandardMaterial({ color: 0xe0e7ff, transparent: true, opacity: 0.22, roughness: 0.1 })
    );
    glassDoor.position.set(0.32, 1.13, -0.45);
    group.add(glassDoor);

    // Letrero superior mirando hacia +X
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

    // Teclado de adquisición + módulo de disparo RX + micrófono intercomunicador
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

    // Torre de reconstrucción TC junto al extremo norte del escritorio
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.78, 0.42), baseMat);
    tower.position.set(-0.15, 0.39, -2.05);
    tower.castShadow = true;
    const towerLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.42, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 1.1 })
    );
    towerLed.position.set(0.14, 0.46, -2.05);
    deskGroup.add(tower, towerLed);

    // Silla ergonómica rodante aparcada a un lado para no obstruir la estación en (7.4, -2.5)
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

    // Dos Monitores 3D en Vivo (CanvasTexture) mirando hacia +X (hacia el operador)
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

    // Monitor Izquierdo (Protocolo, Posicionamiento y Telemetría Dosis) y Derecho (Corte Axial + Estado RX)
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

    // Póster ALARA en pared Este de la Sala de Consola
    const alaraSign = makeSign('☢️ PRINCIPIO ALARA · PROTECCIÓN RADIOLÓGICA\nOptimizar kV · mAs · Pitch · Centraje en Isocentro', {
      position: [10.94, 2.3, -2.5],
      bg: '#0f172a',
      fg: '#34d399',
      width: 4.4,
      height: 0.95,
    });
    alaraSign.rotation.y = -Math.PI / 2;
    this._add(alaraSign);

    // Pintar estado inicial de los monitores 3D
    this.updateConsoleScreens({});
  }

  _drawMiniAxial(g, cx, cy, r, caseId, contrastOn, xrayActive) {
    // Fondo circular FOV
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
      // Tórax / Angio-TC Aorta
      g.fillStyle = '#334155';
      g.beginPath(); g.ellipse(cx, cy, r * 0.82, r * 0.64, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#e2e8f0';
      g.lineWidth = 3;
      g.setLineDash([6, 5]);
      g.beginPath(); g.ellipse(cx, cy, r * 0.72, r * 0.54, 0, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
      // Pulmones
      g.fillStyle = '#050a14';
      g.beginPath(); g.ellipse(cx - r * 0.30, cy, r * 0.33, r * 0.42, -0.1, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + r * 0.30, cy, r * 0.33, r * 0.42, 0.1, 0, Math.PI * 2); g.fill();
      // Corazón y aorta (muy brillante si contraste activo)
      g.fillStyle = contrastOn ? '#7dd3fc' : '#64748b';
      g.beginPath(); g.ellipse(cx + r * 0.06, cy - r * 0.10, r * 0.22, r * 0.24, 0.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = contrastOn ? '#ffffff' : '#94a3b8';
      g.beginPath(); g.arc(cx + r * 0.08, cy + r * 0.18, r * 0.09, 0, Math.PI * 2); g.fill();
      // Vértebra
      g.fillStyle = '#f8fafc';
      g.beginPath(); g.arc(cx, cy + r * 0.40, r * 0.11, 0, Math.PI * 2); g.fill();
    } else if (id.includes('abdomen') || id.includes('uro') || id.includes('bariat')) {
      // Abdomen / Uro-TC / Bariátrico
      const rx = id.includes('bariat') ? r * 0.88 : r * 0.76;
      const ry = id.includes('bariat') ? r * 0.74 : r * 0.60;
      g.fillStyle = '#475569';
      g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
      // Hígado y bazo
      g.fillStyle = contrastOn ? '#94a3b8' : '#64748b';
      g.beginPath(); g.ellipse(cx - r * 0.30, cy - r * 0.06, r * 0.28, r * 0.30, -0.2, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + r * 0.36, cy + r * 0.08, r * 0.16, r * 0.20, 0.2, 0, Math.PI * 2); g.fill();
      // Riñones
      g.fillStyle = contrastOn ? '#cbd5e1' : '#7c8ba1';
      g.beginPath(); g.ellipse(cx - r * 0.24, cy + r * 0.24, r * 0.12, r * 0.15, 0.3, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + r * 0.24, cy + r * 0.24, r * 0.12, r * 0.15, -0.3, 0, Math.PI * 2); g.fill();
      // Aorta + Vértebra
      g.fillStyle = contrastOn ? '#ffffff' : '#94a3b8';
      g.beginPath(); g.arc(cx + r * 0.04, cy + r * 0.14, r * 0.07, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f8fafc';
      g.beginPath(); g.arc(cx, cy + r * 0.34, r * 0.12, 0, Math.PI * 2); g.fill();
    } else if (id.includes('rodilla')) {
      // Rodilla (fémur + rótula)
      g.fillStyle = '#475569';
      g.beginPath(); g.ellipse(cx, cy, r * 0.66, r * 0.66, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e2e8f0';
      g.beginPath(); g.ellipse(cx - r * 0.16, cy + r * 0.06, r * 0.20, r * 0.24, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + r * 0.16, cy + r * 0.06, r * 0.20, r * 0.24, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f8fafc';
      g.beginPath(); g.ellipse(cx, cy - r * 0.36, r * 0.20, r * 0.10, 0, 0, Math.PI * 2); g.fill();
    } else if (id.includes('cervical')) {
      // Columna cervical
      g.fillStyle = '#475569';
      g.beginPath(); g.ellipse(cx, cy, r * 0.62, r * 0.62, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#020617';
      g.beginPath(); g.arc(cx, cy - r * 0.24, r * 0.12, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f8fafc';
      g.beginPath(); g.ellipse(cx, cy + r * 0.08, r * 0.22, r * 0.16, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#1e293b';
      g.beginPath(); g.arc(cx, cy + r * 0.22, r * 0.09, 0, Math.PI * 2); g.fill();
    } else {
      // Cráneo / Senos / Pediátrico
      const sc = id.includes('pediat') ? 0.78 : 1.0;
      g.strokeStyle = '#f8fafc';
      g.lineWidth = 6 * sc;
      g.beginPath(); g.ellipse(cx, cy, r * 0.56 * sc, r * 0.70 * sc, 0, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#64748b';
      g.beginPath(); g.ellipse(cx, cy, r * 0.51 * sc, r * 0.65 * sc, 0, 0, Math.PI * 2); g.fill();
      // Ventrículos
      g.fillStyle = '#0f172a';
      g.beginPath(); g.ellipse(cx - r * 0.08 * sc, cy, r * 0.07 * sc, r * 0.24 * sc, -0.25, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + r * 0.08 * sc, cy, r * 0.07 * sc, r * 0.24 * sc, 0.25, 0, Math.PI * 2); g.fill();
    }

    // Mira de escaneo / retícula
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

    // Actualizar cola de pacientes en Recepción si cambió el caso
    if (merged.clinicalCase) {
      this._drawQueueMonitor(merged.clinicalCase);
    }

    // Sincronizar flujo del inyector si viene en state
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

      // Cabecera
      g.fillStyle = rx ? '#991b1b' : '#0f2942';
      g.fillRect(0, 0, w, 40);
      g.fillStyle = '#f8fafc';
      g.font = 'bold 16px "Segoe UI", Arial, sans-serif';
      g.fillText('CONSOLA TC · PROTOCOLO Y DOSIS', 14, 26);

      // Pastilla estado RX
      g.fillStyle = rx ? '#ef4444' : '#10b981';
      roundRectPath(g, w - 138, 8, 126, 24, 6);
      g.fill();
      g.fillStyle = rx ? '#ffffff' : '#022c22';
      g.font = 'bold 13px monospace';
      g.textAlign = 'center';
      g.fillText(rx ? '☢️ RX ACTIVO' : '● LISTO', w - 75, 24);
      g.textAlign = 'left';

      // Protocolo activo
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

      // Cuadrícula 6 métricas (kV, mAs, Pitch, CTDIvol, DLP, mSv)
      const cells = [
        { k: 'TENSIÓN', v: `${kV} kV`, col: '#38bdf8' },
        { k: 'CORRIENTE', v: `${mAs} mAs`, col: '#38bdf8' },
        { k: 'PITCH', v: `${pitch.toFixed(2)}`, col: '#a78bfa' },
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

      // Barra inferior ALARA + Contraste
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

      // Marco brillante si RX ACTIVO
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

      // Cabecera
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

      // Mini gráfico axial a la izquierda
      this._drawMiniAxial(g, 132, 162, 98, c.id || 'craneo', !!s.contrastEnabled, rx);

      g.fillStyle = '#94a3b8';
      g.font = '11px monospace';
      g.fillText(`REGIÓN: ${(c.regionLabel || 'CRÁNEO').toUpperCase().slice(0, 18)}`, 22, 276);

      // Panel derecho de estado del sistema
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

      // Banner inferior brillante de estado RX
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

  // ==================== ALA RESONANCIA MAGNÉTICA 3.0T (ZONAS III Y IV) ====================

  _makeFiveGaussTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const g = c.getContext('2d');

    // Fondo amarillo seguridad + franjas diagonales negras perimetrales
    g.fillStyle = '#facc15';
    g.fillRect(0, 0, 512, 512);

    g.fillStyle = '#0f172a';
    for (let i = -512; i < 1024; i += 44) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + 20, 0);
      g.lineTo(i - 512 + 20, 512);
      g.lineTo(i - 512, 512);
      g.closePath();
      g.fill();
    }

    // Centro oscuro clínico antiestático violeta-pizarra
    g.fillStyle = '#1e1b3a';
    g.fillRect(36, 36, 440, 440);
    g.strokeStyle = '#a855f7';
    g.lineWidth = 4;
    g.strokeRect(40, 40, 432, 432);

    // Texto perimetral "LÍNEA DE 5 GAUSS"
    g.fillStyle = '#fef08a';
    g.font = 'bold 18px monospace';
    g.textAlign = 'center';
    g.fillText('⚠️ LÍNEA DE 5 GAUSS (0.5 mT) · CAMPO MAGNÉTICO 3.0T ⚠️', 256, 66);
    g.fillText('⚠️ LÍNEA DE 5 GAUSS (0.5 mT) · PROHIBIDO FERROMAGNÉTICOS ⚠️', 256, 460);
    g.textAlign = 'left';

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  _drawMRIPreview(g, cx, cy, r, region, sequence, scanning) {
    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fillStyle = '#040611';
    g.fill();
    g.lineWidth = 2.2;
    g.strokeStyle = scanning ? '#ec4899' : '#a855f7';
    g.stroke();
    g.clip();

    const reg = String(region || 'Cerebro').toLowerCase();
    const seq = String(sequence || 'T2 FLAIR').toLowerCase();
    const isFlair = seq.includes('flair');
    const isT1 = seq.includes('t1') && !seq.includes('t2');

    if (reg.includes('rodilla') || reg.includes('knee')) {
      // RM Rodilla (sagital/axial cartílago + meniscos + hueso oscuro cortical)
      g.fillStyle = '#334155';
      g.beginPath(); g.ellipse(cx, cy, r * 0.66, r * 0.72, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = isT1 ? '#cbd5e1' : '#64748b';
      g.beginPath(); g.ellipse(cx, cy - r * 0.24, r * 0.34, r * 0.26, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx, cy + r * 0.26, r * 0.30, r * 0.22, 0, 0, Math.PI * 2); g.fill();
      // Espacio articular y líquido sinovial brillante en T2
      g.strokeStyle = isT1 ? '#475569' : '#e0f2fe';
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(cx - r * 0.34, cy); g.lineTo(cx + r * 0.34, cy); g.stroke();
      // Meniscos hipointensos negros
      g.fillStyle = '#020617';
      g.beginPath(); g.moveTo(cx - r * 0.34, cy - 8); g.lineTo(cx - r * 0.14, cy); g.lineTo(cx - r * 0.34, cy + 8); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(cx + r * 0.34, cy - 8); g.lineTo(cx + r * 0.14, cy); g.lineTo(cx + r * 0.34, cy + 8); g.closePath(); g.fill();
    } else if (reg.includes('columna') || reg.includes('spine')) {
      // RM Columna sagital T2 (cuerpos vertebrales + discos hidratados + LCR brillante)
      g.fillStyle = '#1e293b';
      g.fillRect(cx - r * 0.65, cy - r * 0.85, r * 1.3, r * 1.7);
      // Canal raquídeo LCR (muy brillante en T2)
      g.fillStyle = isT1 ? '#1e293b' : '#e0f2fe';
      g.fillRect(cx + r * 0.04, cy - r * 0.8, r * 0.22, r * 1.6);
      // Médula espinal gris central
      g.fillStyle = '#64748b';
      g.fillRect(cx + r * 0.09, cy - r * 0.8, r * 0.11, r * 1.6);
      // Cuerpos vertebrales y discos intervertebrales
      for (let i = -2; i <= 2; i++) {
        const vy = cy + i * 32;
        g.fillStyle = '#94a3b8';
        roundRectPath(g, cx - r * 0.42, vy - 11, r * 0.42, 22, 4);
        g.fill();
        g.fillStyle = isT1 ? '#475569' : '#bae6fd';
        g.fillRect(cx - r * 0.40, vy + 12, r * 0.38, 6);
      }
    } else if (reg.includes('abdomen') || reg.includes('tórax') || reg.includes('torax') || reg.includes('pelvis') || reg.includes('body')) {
      // RM Cuerpo / Abdomen axial T2
      g.fillStyle = '#334155';
      g.beginPath(); g.ellipse(cx, cy, r * 0.82, r * 0.62, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#64748b';
      g.beginPath(); g.ellipse(cx - r * 0.30, cy - r * 0.06, r * 0.28, r * 0.30, -0.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#94a3b8';
      g.beginPath(); g.ellipse(cx + r * 0.34, cy + r * 0.08, r * 0.16, r * 0.20, 0.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = isT1 ? '#64748b' : '#cbd5e1';
      g.beginPath(); g.ellipse(cx - r * 0.24, cy + r * 0.24, r * 0.12, r * 0.15, 0.3, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + r * 0.24, cy + r * 0.24, r * 0.12, r * 0.15, -0.3, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e0f2fe';
      g.beginPath(); g.arc(cx, cy + r * 0.34, r * 0.10, 0, Math.PI * 2); g.fill();
    } else if (reg.includes('hombro') || reg.includes('shoulder') || reg.includes('muñeca')) {
      // RM Hombro (cabeza humeral + manguito rotador)
      g.fillStyle = '#334155';
      g.beginPath(); g.ellipse(cx, cy, r * 0.72, r * 0.68, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#cbd5e1';
      g.beginPath(); g.arc(cx - r * 0.12, cy + r * 0.06, r * 0.28, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#94a3b8';
      g.beginPath(); g.ellipse(cx + r * 0.28, cy + r * 0.06, r * 0.16, r * 0.24, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#0f172a';
      g.lineWidth = 4;
      g.beginPath(); g.arc(cx - r * 0.12, cy + r * 0.06, r * 0.34, -2.2, -0.5); g.stroke();
    } else {
      // RM Encéfalo / Cerebro axial T2 o FLAIR (alta diferenciación sustancia gris/blanca)
      // Grasa subcutánea clara + cortical ósea negra (típica de RM!)
      g.strokeStyle = '#cbd5e1';
      g.lineWidth = 5;
      g.beginPath(); g.ellipse(cx, cy, r * 0.64, r * 0.78, 0, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#020617';
      g.lineWidth = 4;
      g.beginPath(); g.ellipse(cx, cy, r * 0.59, r * 0.73, 0, 0, Math.PI * 2); g.stroke();

      // LCR subaracnoideo (brillante en T2, oscuro en FLAIR/T1)
      g.fillStyle = (!isFlair && !isT1) ? '#e0f2fe' : '#0f172a';
      g.beginPath(); g.ellipse(cx, cy, r * 0.56, r * 0.70, 0, 0, Math.PI * 2); g.fill();

      // Corteza (sustancia gris) y centro semioval (sustancia blanca)
      g.fillStyle = isT1 ? '#64748b' : '#94a3b8';
      g.beginPath(); g.ellipse(cx, cy, r * 0.52, r * 0.65, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = isT1 ? '#cbd5e1' : '#5b6b82';
      g.beginPath(); g.ellipse(cx, cy, r * 0.42, r * 0.54, 0, 0, Math.PI * 2); g.fill();

      // Ventrículos laterales (muy blancos en T2, suprimidos oscuros en FLAIR)
      g.fillStyle = (!isFlair && !isT1) ? '#f8fafc' : '#090d1a';
      g.beginPath(); g.ellipse(cx - r * 0.10, cy, r * 0.08, r * 0.25, -0.25, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + r * 0.10, cy, r * 0.08, r * 0.25, 0.25, 0, Math.PI * 2); g.fill();

      // Línea media
      g.strokeStyle = 'rgba(226,232,240,0.45)';
      g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(cx, cy - r * 0.62); g.lineTo(cx, cy + r * 0.62); g.stroke();
    }

    // Rejilla de planificación / fase-frecuencia
    g.strokeStyle = scanning ? 'rgba(236,72,153,0.75)' : 'rgba(192,132,252,0.42)';
    g.lineWidth = 1.5;
    g.strokeRect(cx - r * 0.62, cy - r * 0.62, r * 1.24, r * 1.24);
    g.beginPath();
    g.moveTo(cx - r, cy); g.lineTo(cx + r, cy);
    g.moveTo(cx, cy - r); g.lineTo(cx, cy + r);
    g.stroke();

    g.restore();
  }

  updateMRI(mriState = {}) {
    const prev = this._lastMRIState || {};
    const merged = {
      activeCoil: mriState.activeCoil ?? mriState.coil ?? mriState.coilId ?? prev.activeCoil ?? 'head',
      coilConfig: mriState.coilConfig ?? prev.coilConfig ?? '',
      orientation: mriState.orientation ?? prev.orientation ?? 'HFS',
      arms: mriState.arms ?? prev.arms ?? 'down',
      guidesVisible: typeof mriState.guidesVisible === 'boolean' ? mriState.guidesVisible : (prev.guidesVisible ?? false),
      somatotype: mriState.somatotype ?? prev.somatotype ?? 'standard',
      rfPads: typeof mriState.rfPads === 'boolean' ? mriState.rfPads : (prev.rfPads ?? false),
      inIsocenter: typeof mriState.inIsocenter === 'boolean' ? mriState.inIsocenter : (prev.inIsocenter ?? false),
      tableZCm: typeof mriState.tableZCm === 'number' ? mriState.tableZCm : (prev.tableZCm ?? 0),
      tableXMm: typeof mriState.tableXMm === 'number' ? mriState.tableXMm : (prev.tableXMm ?? 0),
      region: mriState.region ?? prev.region ?? 'Cerebro',
      sequence: mriState.sequence ?? prev.sequence ?? 'T2 TSE / FLAIR',
      tablePosZ: typeof mriState.tablePosZ === 'number'
        ? mriState.tablePosZ
        : (typeof mriState.tableZ === 'number' ? mriState.tableZ : (prev.tablePosZ ?? 0)),
      scanning: typeof mriState.scanning === 'boolean'
        ? mriState.scanning
        : (typeof mriState.isScanning === 'boolean' ? mriState.isScanning : (prev.scanning ?? false)),
      safetyCleared: typeof mriState.safetyCleared === 'boolean' ? mriState.safetyCleared : (prev.safetyCleared ?? false),
      lastScore: mriState.lastScore !== undefined ? mriState.lastScore : (prev.lastScore ?? null),
      completedCount: typeof mriState.completedCount === 'number' ? mriState.completedCount : (prev.completedCount ?? 0),
      statusText: mriState.statusText ?? prev.statusText ?? 'Imán 3.0T en espera',
      lasersOn: typeof mriState.lasersOn === 'boolean' ? mriState.lasersOn : prev.lasersOn,
    };
    this._lastMRIState = merged;
    this._mriScanning = !!merged.scanning;

    // Sincronizar postura, somatotipo, brazos y guías del paciente voxel en RM
    if (this.mriPatient) {
      if (merged.somatotype !== prev.somatotype) {
        this.mriPatient.setPatientProfile?.({ somatotype: merged.somatotype });
      }
      this.mriPatient.setState?.({
        orientation: merged.orientation,
        arms: merged.arms,
        guidesVisible: merged.guidesVisible,
      });
    }

    // Actualizar modelo 3D del Imán RM 3.0T (bobinas, orientación, pads RF, camilla X/Z, halo RF y pantalla frontal)
    if (this.mriScanner) {
      this.mriScanner.applyState({
        coil: merged.activeCoil,
        coilConfig: merged.coilConfig,
        orientation: merged.orientation,
        tableZCm: mriState.tableZCm !== undefined ? mriState.tableZCm : undefined,
        tableZ: mriState.tableZCm === undefined ? merged.tablePosZ : undefined,
        tableXMm: merged.tableXMm,
        rfPads: merged.rfPads,
        inIsocenter: merged.inIsocenter,
        scanning: merged.scanning,
        lasersOn: merged.lasersOn,
        region: merged.region,
        sequence: merged.sequence,
      });
    }

    if (!this._mriConsoleLeft || !this._mriConsoleRight) return;

    const coilNames = {
      head: 'Head/Neck 64ch',
      body: 'Body 18 Matrix',
      knee: 'Tx/Rx Knee 15ch',
      spine: 'Spine Matrix 24ch',
      shoulder: 'Shoulder 16ch',
      wrist: 'Hand/Wrist 16ch',
      none: 'Sin bobina RF',
    };
    const coilLabel = coilNames[String(merged.activeCoil).toLowerCase()] || String(merged.activeCoil || 'Head/Neck 64ch');

    const cacheKey = [
      merged.activeCoil, merged.region, merged.sequence,
      merged.tablePosZ.toFixed(2), merged.scanning ? 1 : 0,
      merged.safetyCleared ? 1 : 0, merged.lastScore ?? '',
      merged.completedCount, merged.statusText,
    ].join('|');

    if (cacheKey === this._mriConsoleCacheKey) return;
    this._mriConsoleCacheKey = cacheKey;

    // === MONITOR RM IZQUIERDO: BOBINA, REGIÓN, SECUENCIA Y SEGURIDAD ===
    {
      const { canvas, ctx: g, tex } = this._mriConsoleLeft;
      const w = canvas.width, h = canvas.height;

      g.fillStyle = '#09071a';
      g.fillRect(0, 0, w, h);

      // Header violeta/magenta
      g.fillStyle = merged.scanning ? '#9d174d' : '#312e81';
      g.fillRect(0, 0, w, 40);
      g.fillStyle = '#f8fafc';
      g.font = 'bold 16px "Segoe UI", Arial, sans-serif';
      g.fillText('CONSOLA RM 3.0T · ZONA III', 14, 26);

      g.fillStyle = merged.scanning ? '#f472b6' : '#a855f7';
      roundRectPath(g, w - 142, 8, 130, 24, 6);
      g.fill();
      g.fillStyle = '#09071a';
      g.font = 'bold 12px monospace';
      g.textAlign = 'center';
      g.fillText(merged.scanning ? '🧲 ADQUIRIENDO' : 'B0 3.0T ON', w - 77, 24);
      g.textAlign = 'left';

      // Región y secuencia
      g.fillStyle = '#e879f9';
      g.font = 'bold 20px "Segoe UI", Arial, sans-serif';
      g.fillText(`RM ${String(merged.region).toUpperCase().slice(0, 26)}`, 14, 68);

      g.fillStyle = '#c4b5fd';
      g.font = 'bold 14px monospace';
      g.fillText(`SECUENCIA: ${String(merged.sequence).slice(0, 32)}`, 14, 92);

      // Cuadrícula 4 tarjetas
      const cards = [
        { k: 'BOBINA RF ACTIVA', v: coilLabel.slice(0, 18), col: '#38bdf8' },
        { k: 'CAMILLA B0 (Z)', v: `${(merged.tablePosZ * 100).toFixed(0)} cm`, col: '#c084fc' },
        { k: 'BIOSEGURIDAD RF', v: merged.safetyCleared ? 'VERIFICADA' : 'CHECKLIST', col: merged.safetyCleared ? '#34d399' : '#fbbf24' },
        { k: 'ESTUDIOS / SCORE', v: merged.lastScore !== null ? `${merged.lastScore} pts (${merged.completedCount})` : `${merged.completedCount} comp.`, col: '#f472b6' },
      ];
      cards.forEach((card, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = 14 + col * 246;
        const cy = 108 + row * 64;
        g.fillStyle = '#151233';
        roundRectPath(g, cx, cy, 236, 54, 8);
        g.fill();
        g.strokeStyle = 'rgba(192,132,252,0.28)';
        g.lineWidth = 1.2;
        g.stroke();

        g.fillStyle = '#94a3b8';
        g.font = 'bold 11px monospace';
        g.fillText(card.k, cx + 10, cy + 18);
        g.fillStyle = card.col;
        g.font = 'bold 17px monospace';
        g.fillText(card.v, cx + 10, cy + 42);
      });

      // Barra de estado inferior
      g.fillStyle = merged.scanning ? '#be185d' : '#1e1b4b';
      roundRectPath(g, 14, 244, w - 28, 30, 6);
      g.fill();
      g.fillStyle = '#f8fafc';
      g.font = 'bold 13px monospace';
      g.fillText(`ESTADO: ${String(merged.statusText).slice(0, 44)}`, 24, 264);

      tex.needsUpdate = true;
    }

    // === MONITOR RM DERECHO: VISTA PREVIA T2/FLAIR + TELEMETRÍA B0/SAR ===
    {
      const { canvas, ctx: g, tex } = this._mriConsoleRight;
      const w = canvas.width, h = canvas.height;

      g.fillStyle = '#09071a';
      g.fillRect(0, 0, w, h);

      g.fillStyle = merged.scanning ? '#831843' : '#3b0764';
      g.fillRect(0, 0, w, 40);
      g.fillStyle = '#f8fafc';
      g.font = 'bold 16px "Segoe UI", Arial, sans-serif';
      g.fillText('PLANIFICADOR RM · VISTA T2/FLAIR', 14, 26);

      g.fillStyle = '#f9a8d4';
      g.font = 'bold 13px monospace';
      g.textAlign = 'right';
      g.fillText('3.0 TESLA', w - 14, 25);
      g.textAlign = 'left';

      // Vista previa RM T2/FLAIR
      this._drawMRIPreview(g, 132, 162, 98, merged.region, merged.sequence, merged.scanning);

      g.fillStyle = '#c4b5fd';
      g.font = '11px monospace';
      g.fillText(`FOV 240mm · ${String(merged.sequence).slice(0, 14)}`, 20, 276);

      // Panel derecho B0 / SAR / Gradientes
      const px = 252;
      const rows = [
        { k: 'CAMPO B0', v: '3.00 T ACTIVO', col: '#c084fc' },
        { k: 'LIMITE SAR', v: merged.scanning ? '1.8 W/kg OK' : '0.0 W/kg', col: '#34d399' },
        { k: 'HELIO LÍQUIDO', v: '98% · 4.2 K', col: '#38bdf8' },
        { k: 'JAULA FARADAY', v: 'BLINDAJE RF OK', col: '#fbbf24' },
      ];
      rows.forEach((r, i) => {
        const ry = 56 + i * 38;
        g.fillStyle = '#151233';
        roundRectPath(g, px, ry, 244, 32, 6);
        g.fill();
        g.fillStyle = '#94a3b8';
        g.font = 'bold 11px monospace';
        g.fillText(r.k, px + 10, ry + 20);
        g.fillStyle = r.col;
        g.textAlign = 'right';
        g.fillText(r.v, px + 234, ry + 20);
        g.textAlign = 'left';
      });

      // Banner inferior
      g.fillStyle = merged.scanning ? '#db2777' : '#1e1b4b';
      roundRectPath(g, px, 214, 244, 58, 10);
      g.fill();
      g.strokeStyle = merged.scanning ? '#fde047' : '#a855f7';
      g.lineWidth = 2.5;
      g.stroke();

      g.fillStyle = '#ffffff';
      g.font = 'bold 17px "Segoe UI", Arial, sans-serif';
      g.textAlign = 'center';
      g.fillText(merged.scanning ? '🧲 GRADIENTES RF ACTIVOS' : '🧲 3.0T SIEMPRE ACTIVO', px + 122, 241);
      g.font = '12px monospace';
      g.fillStyle = '#f5d0fe';
      g.fillText(merged.scanning ? 'ADQUISICIÓN EN CURSO' : 'LISTO · POSICOIL / PLANIF.', px + 122, 262);
      g.textAlign = 'left';

      tex.needsUpdate = true;
    }
  }

  _buildMRISlidingDoor() {
    // Puerta corrediza blindada RF en muro Faraday X=17.2, vano Z=2.0..4.6 (2.6m libre)
    const railGroup = new THREE.Group();
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xb45309, metalness: 0.72, roughness: 0.28 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x312e81, metalness: 0.55, roughness: 0.35 });

    // Riel superior en lado Zona IV (X=17.47) desde Z=1.95 hasta Z=7.25
    const track = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 5.3), copperMat);
    track.position.set(17.47, 3.14, 4.6);
    railGroup.add(track);

    // Jambas cobrizas RF del vano
    [2.02, 4.58].forEach((jz) => {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.40, 3.1, 0.10), copperMat);
      jamb.position.set(17.2, 1.55, jz);
      railGroup.add(jamb);
    });

    // Sensores de movimiento en ambos lados del dintel
    this.mriDoorSensorLedMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0xa855f7,
      emissiveIntensity: 1.2,
      roughness: 0.25,
    });
    [16.98, 17.42].forEach((sx) => {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.10, 0.44), steelMat);
      pod.position.set(sx, 3.06, 3.3);
      railGroup.add(pod);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.035, 0.14), this.mriDoorSensorLedMat);
      led.position.set(sx, 3.05, 3.3);
      railGroup.add(led);
    });

    // Arco Detector Ferromagnético justo antes del acceso a Zona IV (X=16.65, ancho libre 2.36m)
    const archDark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.35 });
    const archLed = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 1.2 });
    [2.04, 4.56].forEach((pz) => {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.65, 0.16), archDark);
      pillar.position.set(16.65, 1.325, pz);
      pillar.castShadow = true;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.2, 0.04), archLed);
      strip.position.set(16.65, 1.35, pz);
      railGroup.add(pillar, strip);
    });
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 2.68), archDark);
    archTop.position.set(16.65, 2.72, 3.3);
    railGroup.add(archTop);

    const archSign = makeSign('🧲 DETECTOR FERROMAGNÉTICO · ZONA IV', {
      position: [16.50, 2.72, 3.3],
      bg: '#1e1b4b',
      fg: '#fde047',
      width: 2.3,
      height: 0.24,
    });
    archSign.rotation.y = -Math.PI / 2;
    railGroup.add(archSign);

    this._add(railGroup);

    // Hoja corrediza blindada RF (en lado Zona IV X=17.46 para deslizar limpiamente sobre muro sur Z=4.6..9.0)
    const door = new THREE.Group();
    door.position.set(17.46, 0, this._mriDoorClosedZ);

    const rfLeafMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.52, roughness: 0.34 });
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.02, 2.54), rfLeafMat);
    leaf.position.set(0, 1.51, 0);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    door.add(leaf);

    // Marco perimetral de cobre RF + carros rodantes
    const topTrim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 2.58), copperMat);
    topTrim.position.set(0, 2.98, 0);
    const botTrim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 2.58), copperMat);
    botTrim.position.set(0, 0.07, 0);
    door.add(topTrim, botTrim);
    [-0.95, 0.95].forEach((rz) => {
      const roller = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.24), steelMat);
      roller.position.set(0, 3.08, rz);
      door.add(roller);
    });

    // Banda violeta-ámbar magnética + mirilla RF cobre
    const magStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.155, 0.14, 2.48),
      new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x6b21a8, emissiveIntensity: 0.25, roughness: 0.4 })
    );
    magStripe.position.set(0, 1.08, 0);
    door.add(magStripe);

    const rfGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 1.25, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xd97706, transparent: true, opacity: 0.34, roughness: 0.14, metalness: 0.3 })
    );
    rfGlass.position.set(0, 1.92, -0.45);
    const vpFrame = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.33, 0.50), copperMat);
    vpFrame.position.set(0, 1.92, -0.45);
    door.add(rfGlass, vpFrame);

    [-0.10, 0.10].forEach((hx) => {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.72, 10), copperMat);
      handle.position.set(hx, 1.42, -0.95);
      door.add(handle);
    });

    const signW = makeSign('🧲 PUERTA BLINDADA RF\nZONA IV · 3.0 TESLA', {
      position: [-0.085, 1.92, 0.48],
      bg: '#1e1b4b',
      fg: '#fde047',
      width: 1.08,
      height: 0.48,
    });
    signW.rotation.y = -Math.PI / 2;
    const signE = makeSign('🧲 SALIDA ZONA III\nCONSOLA RM', {
      position: [0.085, 1.92, 0.48],
      bg: '#1e1b4b',
      fg: '#e9d5ff',
      width: 1.08,
      height: 0.48,
    });
    signE.rotation.y = Math.PI / 2;
    door.add(signW, signE);

    this.mriDoorGroup = this._add(door);

    // Letrero luminoso SIEMPRE ACTIVO "🧲 3.0T SIEMPRE ACTIVO" + baliza pulsante sobre el dintel
    const box = this._add(makeBlock({ size: [0.48, 0.46, 2.05], color: 0x1e1b4b, position: [17.2, 3.55, 3.3], studs: false }));
    const lblW = makeSign('🧲 3.0T SIEMPRE ACTIVO', { position: [16.94, 3.55, 3.3], bg: '#7c2d12', fg: '#fef08a', width: 1.92, height: 0.36 });
    lblW.rotation.y = -Math.PI / 2;
    const lblE = makeSign('🧲 3.0T SIEMPRE ACTIVO', { position: [17.46, 3.55, 3.3], bg: '#7c2d12', fg: '#fef08a', width: 1.92, height: 0.36 });
    lblE.rotation.y = Math.PI / 2;
    this._add(lblW);
    this._add(lblE);

    const bBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.08, 16), steelMat);
    bBase.position.set(17.2, 3.82, 3.3);
    this._add(bBase);

    this.mriBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd946ef,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    const bDome = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.18, 16), this.mriBeaconMat);
    bDome.position.set(17.2, 3.94, 3.3);
    this._add(bDome);

    this.mriWarningLight = new THREE.PointLight(0xd946ef, 1.1, 8, 1.6);
    this.mriWarningLight.position.set(16.75, 3.55, 3.3);
    this._add(this.mriWarningLight);
    // mantener referencia usada
    void box;
  }

  _buildMRIConsoleDesk() {
    // Escritorio Consola RM 3.0T en Zona III (15.65, 0, -2.2) mirando +X hacia la ventana RF
    const deskGroup = new THREE.Group();
    deskGroup.position.set(15.65, 0, -2.2);

    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.42, metalness: 0.25 });
    const topMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.26, metalness: 0.14 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.32 });

    const deskBody = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.88, 3.36), baseMat);
    deskBody.position.y = 0.44;
    deskBody.castShadow = true;
    deskBody.receiveShadow = true;
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.08, 3.52), topMat);
    deskTop.position.y = 0.92;
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.07, 3.40), accentMat);
    strip.position.y = 0.82;
    deskGroup.add(deskBody, deskTop, strip);

    // Teclado RM + módulo intercomunicador paciente + botón inicio secuencia
    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.035, 0.62), baseMat);
    kb.position.set(-0.24, 0.98, 0.0);
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.34), baseMat);
    pod.position.set(-0.24, 0.99, 0.58);
    const startBtn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.03, 14),
      new THREE.MeshStandardMaterial({ color: 0xec4899, emissive: 0xdb2777, emissiveIntensity: 0.8 })
    );
    startBtn.position.set(-0.24, 1.03, 0.58);
    const micStem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.34, 8), baseMat);
    micStem.position.set(-0.14, 1.12, -0.70);
    micStem.rotation.z = 0.35;
    deskGroup.add(kb, pod, startBtn, micStem);

    // Silla ergonómica aparcada al extremo norte del escritorio (sin obstruir la estación en 14.2, -2.2)
    const chair = new THREE.Group();
    chair.position.set(-0.85, 0, -1.65);
    chair.rotation.y = -0.35;
    const cBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.06, 12), baseMat);
    cBase.position.y = 0.06;
    const cStem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 10), baseMat);
    cStem.position.y = 0.28;
    const cSeat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.50), baseMat);
    cSeat.position.y = 0.50;
    const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.56, 0.46), accentMat);
    cBack.position.set(-0.22, 0.80, 0);
    chair.add(cBase, cStem, cSeat, cBack);
    deskGroup.add(chair);

    // Dos Monitores 3D CanvasTexture mirando -X hacia el operador en (14.2, -2.2)
    const buildMRIMonitor = (localZ, yawOffset) => {
      const mGroup = new THREE.Group();
      mGroup.position.set(0.20, 0.96, localZ);
      mGroup.rotation.y = -Math.PI / 2 + yawOffset;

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

    // Izquierdo del operador (Z=-3.04 -> localZ=-0.84, toe-in +0.14) y Derecho (Z=-1.36 -> localZ=+0.84, toe-in -0.14)
    this._mriConsoleLeft = buildMRIMonitor(-0.84, 0.14);
    this._mriConsoleRight = buildMRIMonitor(0.84, -0.14);

    this._add(deskGroup);
    this._solid({ center: [15.65, 0.45, -2.2], size: [1.1, 0.92, 3.42] });

    const conSign = makeSign('🧠 CONSOLA PLANIFICADOR RM 3.0T', {
      position: [15.65, 2.38, -2.2],
      bg: '#831843',
      fg: '#fdf2f8',
      width: 3.1,
      height: 0.56,
    });
    conSign.rotation.y = -Math.PI / 2;
    this._add(conSign);

    // Botón rojo de emergencia QUENCH en muro Faraday (X=16.96, Y=1.48, Z=1.35 mirando -X hacia Zona III)
    const quenchGroup = new THREE.Group();
    quenchGroup.position.set(16.98, 1.48, 1.35);
    const qPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.34, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
    );
    const qCover = new THREE.Mesh(
      new THREE.BoxGeometry(0.10, 0.24, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xfef2f2, transparent: true, opacity: 0.32, roughness: 0.1 })
    );
    qCover.position.x = -0.05;
    const qBtn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.07, 16),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.4, roughness: 0.25 })
    );
    qBtn.rotation.z = Math.PI / 2;
    qBtn.position.x = -0.05;
    const qSign = makeSign('🚨 QUENCH\nEMERGENCIA', {
      position: [-0.04, 0.30, 0],
      bg: '#991b1b',
      fg: '#fef08a',
      width: 0.72,
      height: 0.26,
    });
    qSign.rotation.y = -Math.PI / 2;
    quenchGroup.add(qPlate, qCover, qBtn, qSign);
    this._add(quenchGroup);

    // Mesita de depósito de objetos metálicos en esquina sur-oeste de Zona III (X=12.1, Z=8.35)
    const dropTable = this._add(makeBlock({ size: [1.1, 0.85, 0.7], color: 0x312e81, position: [12.3, 0.425, 8.35], studs: false }));
    this._solid(dropTable);
    this._add(makeBlock({ size: [1.16, 0.06, 0.76], color: 0xfacc15, position: [12.3, 0.87, 8.35], studs: false }));
    this._add(makeSign('🔑 DEPOSITE OBJETOS METÁLICOS AQUÍ', {
      position: [12.3, 1.52, 8.68],
      bg: '#1e1b4b',
      fg: '#fde047',
      width: 2.1,
      height: 0.36,
    }));

    // Pintar estado inicial de los monitores 3D de Consola RM
    this.updateMRI({
      activeCoil: 'head',
      region: 'Cerebro',
      sequence: 'T2 TSE / FLAIR',
      tablePosZ: 0,
      scanning: false,
      safetyCleared: false,
      statusText: 'Imán 3.0T en espera',
    });
  }

  _buildMRIZoneIVAccessories() {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.32, metalness: 0.1 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.25 });
    const violetMat = new THREE.MeshStandardMaterial({ color: 0x6366f1, roughness: 0.35, metalness: 0.2 });
    const aluMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.22, metalness: 0.75 });

    // 1. Carro Portabobinas RF no-ferromagnético en (25.45, 0, 1.8)
    const cart = new THREE.Group();
    cart.position.set(25.45, 0, 1.8);
    // 4 postes + 3 repisas + ruedas
    [[-0.32, -0.62], [0.32, -0.62], [-0.32, 0.62], [0.32, 0.62]].forEach(([px, pz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.28, 10), aluMat);
      post.position.set(px, 0.68, pz);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.035, 10), darkMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(px, 0.04, pz);
      cart.add(post, wheel);
    });
    [0.24, 0.74, 1.24].forEach((sy) => {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.05, 1.36), whiteMat);
      shelf.position.y = sy;
      shelf.castShadow = true;
      shelf.receiveShadow = true;
      cart.add(shelf);
    });
    // Bobinas RF de repuesto sobre las repisas (Body Matrix, Knee Cylinder, Shoulder)
    const spareBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.56), violetMat);
    spareBody.position.set(0, 1.31, -0.28);
    const spareKnee = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.36, 16), whiteMat);
    spareKnee.rotation.x = Math.PI / 2;
    spareKnee.position.set(0, 1.38, 0.32);
    const spareRing = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.02, 10, 20), violetMat);
    spareRing.position.set(0, 0.90, 0.0);
    cart.add(spareBody, spareKnee, spareRing);

    const cartSign = makeSign('📡 CARRO PORTABOBINAS RF', {
      position: [-0.39, 1.66, 0],
      bg: '#312e81',
      fg: '#e0e7ff',
      width: 1.5,
      height: 0.30,
    });
    cartSign.rotation.y = -Math.PI / 2;
    cart.add(cartSign);
    this._add(cart);
    this._solid({ center: [25.45, 0.7, 1.8], size: [0.85, 1.4, 1.45] });

    // 2. Cilindro de Oxígeno MR-Safe (Aluminio no-ferromagnético + hombro verde) en (25.6, 0, -4.6)
    const o2 = new THREE.Group();
    o2.position.set(25.6, 0, -4.6);
    const o2Base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.08, 16), darkMat);
    o2Base.position.y = 0.04;
    const o2Body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.05, 18), aluMat);
    o2Body.position.y = 0.58;
    o2Body.castShadow = true;
    const o2Shoulder = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.35, metalness: 0.2 })
    );
    o2Shoulder.position.y = 1.10;
    const o2Valve = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.16, 12), aluMat);
    o2Valve.position.y = 1.30;
    const o2Sign = makeSign('🟢 O2 MR-SAFE', {
      position: [-0.20, 0.95, 0],
      bg: '#14532d',
      fg: '#bbf7d0',
      width: 0.78,
      height: 0.24,
    });
    o2Sign.rotation.y = -Math.PI / 2;
    o2.add(o2Base, o2Body, o2Shoulder, o2Valve, o2Sign);
    this._add(o2);
    this._solid({ center: [25.6, 0.7, -4.6], size: [0.55, 1.4, 0.55] });

    // 3. Dispensador de Protectores Auditivos junto al acceso en pilar norte del vano RF lado Zona IV (17.44, 1.45, 1.45)
    const ear = new THREE.Group();
    ear.position.set(17.44, 1.45, 1.45);
    const earMount = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.34), darkMat);
    const hopper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.09, 0.34, 14),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.38, roughness: 0.12 })
    );
    hopper.position.set(0.10, 0.04, 0);
    const plugs = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105, 0.08, 0.22, 14),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.2, roughness: 0.6 })
    );
    plugs.position.set(0.10, -0.01, 0);
    // Audífonos MR-Safe colgados a un lado
    const hpArch = new THREE.Mesh(new THREE.TorusGeometry(0.10, 0.016, 8, 16, Math.PI), violetMat);
    hpArch.position.set(0.08, 0.02, 0.26);
    hpArch.rotation.y = Math.PI / 2;
    const earSign = makeSign('🎧 PROTECTORES AUDITIVOS', {
      position: [0.05, 0.34, 0.05],
      bg: '#1e1b4b',
      fg: '#fde047',
      width: 0.92,
      height: 0.24,
    });
    earSign.rotation.y = Math.PI / 2;
    ear.add(earMount, hopper, plugs, hpArch, earSign);
    this._add(ear);
  }

  _buildMRIWing(wallH) {
    const addWall = (sx, sy, sz, x, y, z, col = 0xe0e7ff) => {
      const m = this._add(makeBlock({ size: [sx, sy, sz], color: col, position: [x, y, z], studs: false }));
      this._solid(m);
      return m;
    };

    // Muro blindado RF de Faraday entre Zona III (X<17.2) y Zona IV (X>17.2)
    addWall(0.36, 1.15, 9.0, 17.2, 0.575, -2.5, 0xd8b4fe); // bajo ventana RF
    addWall(0.36, 1.1, 9.0, 17.2, 3.65, -2.5, 0xd8b4fe);   // dintel ventana RF
    addWall(0.36, 2.0, 1.0, 17.2, 2.1, -6.5, 0xd8b4fe);    // pilar norte (Z=-7..-6)
    addWall(0.36, 2.0, 1.0, 17.2, 2.1, 1.5, 0xd8b4fe);     // pilar sur (Z=+1..+2)

    // Ventana RF Faraday tintada cobre (Z=-6.0..+1.0, largo 7.0m)
    const rfWindow = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 2.0, 7.0),
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        transparent: true,
        opacity: 0.22,
        roughness: 0.14,
        metalness: 0.35,
      })
    );
    rfWindow.position.set(17.2, 2.1, -2.5);
    this._add(rfWindow);
    this._solid(rfWindow);

    // Marco cobrizo Faraday de la ventana RF
    this._add(makeBlock({ size: [0.42, 0.08, 7.08], color: 0xb45309, position: [17.2, 1.15, -2.5], studs: false }));
    this._add(makeBlock({ size: [0.42, 0.08, 7.08], color: 0xb45309, position: [17.2, 3.10, -2.5], studs: false }));

    // Dintel sobre puerta RF automática (Z=+2.0..+4.6 -> 2.6m caminables) + muro sur (Z=+4.6..+9.0)
    addWall(0.36, 1.1, 2.6, 17.2, 3.65, 3.3, 0xd8b4fe);
    addWall(0.36, wallH, 4.4, 17.2, wallH / 2, 6.8, 0xd8b4fe);

    // Detalles arquitectónicos Faraday violeta/cobre en paredes de Zona IV
    this._add(makeBlock({ size: [9.2, 0.14, 0.07], color: 0xb45309, position: [21.9, 1.05, -6.96], studs: false }));
    this._add(makeBlock({ size: [0.07, 0.14, 16.0], color: 0xb45309, position: [26.46, 1.05, 1.0], studs: false }));
    this._add(makeBlock({ size: [9.2, 0.18, 0.07], color: 0x7c3aed, position: [21.9, 3.95, -6.96], studs: false }));
    this._add(makeBlock({ size: [0.07, 0.18, 16.0], color: 0x7c3aed, position: [26.46, 3.95, 1.0], studs: false }));

    // Carteles Zona III y Zona IV
    this._add(makeSign('🧲 ZONA III — CONSOLA RM 3.0T', { position: [14.2, 3.45, -6.92], bg: '#1e1b4b', fg: '#f472b6', width: 4.9, height: 0.76 }));
    this._add(makeSign('⚠️ CAMPO MAGNÉTICO — PROHIBIDO METAL', { position: [14.2, 2.55, -6.92], bg: '#facc15', fg: '#0f172a', width: 4.8, height: 0.56 }));
    this._add(makeSign('🧲 ZONA IV — SALA IMÁN RM 3.0 TESLA', { position: [22.0, 3.45, -6.92], bg: '#1e1b4b', fg: '#c084fc', width: 6.4, height: 0.80 }));

    const z4Poster = makeSign('⚠️ ZONA IV · CAMPO MAGNÉTICO PERMANENTE 3.0T\nPROHIBIDO FERROMAGNÉTICOS · LÍNEA DE 5 GAUSS', {
      position: [26.44, 2.35, -2.2],
      bg: '#3b0764',
      fg: '#fde047',
      width: 5.2,
      height: 0.92,
    });
    z4Poster.rotation.y = -Math.PI / 2;
    this._add(z4Poster);

    // Perímetro de seguridad Línea de 5 Gauss alrededor del imán RM en (22.0, 0, -1.2)
    const gaussMat = new THREE.MeshStandardMaterial({
      map: this._makeFiveGaussTexture(),
      roughness: 0.42,
      metalness: 0.08,
    });
    const gaussPad = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.016, 6.4), gaussMat);
    gaussPad.position.set(22.0, 0.012, -1.2);
    gaussPad.receiveShadow = true;
    this._add(gaussPad);

    // Montar Escáner RM 3.0T + Paciente en (22.0, 0, -2.2) con colliders exactos de MRIScanner
    this.mriScanner.group.position.set(22.0, 0, -2.2);
    this._add(this.mriScanner.group);
    this._solid({ center: [22.0, 1.25, -2.2], size: [2.6, 2.5, 2.4] });
    this._solid({ center: [22.0, 0.60, 0.08], size: [0.90, 1.20, 2.25] });

    // Puerta corrediza RF automática + detector ferromagnético + baliza 3.0T SIEMPRE ACTIVO
    this._buildMRISlidingDoor();

    // Escritorio Consola RM (Zona III) con 2 monitores 3D vivos + botón QUENCH
    this._buildMRIConsoleDesk();

    // Accesorios Zona IV (carro portabobinas RF, O2 MR-Safe, dispensador protectores auditivos)
    this._buildMRIZoneIVAccessories();
  }

  _buildRMWardrobeLocker() {
    // Casillero de filtro de metales / vestuario Zona III RM contra el muro oeste (X=11.67, Z=5.2)
    const locker = new THREE.Group();
    locker.position.set(11.67, 0, 5.2);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.42, metalness: 0.25 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.36, metalness: 0.2 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.32 });
    const handleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.65 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.08, 1.82), bodyMat);
    body.position.y = 1.04;
    body.castShadow = true;
    body.receiveShadow = true;
    locker.add(body);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 1.86), trimMat);
    crown.position.y = 2.12;
    locker.add(crown);

    [-0.44, 0.44].forEach((dz) => {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.88, 0.80), doorMat);
      door.position.set(0.355, 1.02, dz);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.04), handleMat);
      handle.position.set(0.39, 1.08, dz > 0 ? dz - 0.28 : dz + 0.28);
      locker.add(door, handle);
    });

    const sign = makeSign('🧲 VESTUARIO · FILTRO METALES\nSIN FERROMAGNÉTICOS (ZONA III)', {
      position: [0.38, 2.48, 0],
      bg: '#1e1b4b',
      fg: '#fde047',
      width: 1.82,
      height: 0.44,
    });
    sign.rotation.y = Math.PI / 2;
    locker.add(sign);

    this._add(locker);
    this._solid({ center: [11.67, 1.1, 5.2], size: [0.74, 2.2, 1.86] });
  }

  getWorldSpawnPoint(worldId) {
    const key = String(worldId || 'tc').toLowerCase();
    if (key === 'rm' || key === 'mri') {
      return { pos: new THREE.Vector3(14.2, 0.05, 5.8), yaw: 0 };
    }
    return { pos: this.spawnPoint.clone(), yaw: this.spawnYaw };
  }

  getWingTeleportPoint(wing) {
    return this.getWorldSpawnPoint(wing);
  }

  getWorldPreviewOrbit(worldId) {
    const key = String(worldId || 'tc').toLowerCase();
    if (key === 'rm' || key === 'mri') {
      return {
        center: new THREE.Vector3(18.8, 1.35, 0.2),
        radius: 12.6,
        height: 8.2,
        speed: 0.14,
        baseAngle: 0.45,
      };
    }
    return {
      center: new THREE.Vector3(1.5, 1.35, -0.6),
      radius: 13.4,
      height: 8.6,
      speed: 0.14,
      baseAngle: 0.45,
    };
  }

  _buildTCWorld() {
    const w = this._worlds.tc;
    if (w.built) return;
    this._buildTarget = w;
    try {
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
      const tcExitSign = makeSign('🏥 SERVICIO DE IMAGENOLOGÍA\nUse "🏥 Servicio" para cambiar de modalidad', {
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

      w.built = true;
    } finally {
      this._buildTarget = null;
    }
  }

  _buildRMWorld() {
    const w = this._worlds.rm;
    if (w.built) return;
    this._buildTarget = w;
    try {
      const wallH = 4.2;
      const wallCol = 0xe0e7ff;
      const addWall = (sx, sy, sz, x, y, z, col = wallCol) => {
        const m = this._add(makeBlock({ size: [sx, sy, sz], color: col, position: [x, y, z], studs: false }));
        this._solid(m);
        return m;
      };

      // Suelo aislado Mundo RM 3.0T (X: 11.25..26.5 -> ancho 15.25, centro 18.875; Z: -7..+9 -> prof 16, centro 1)
      const floorMat = new THREE.MeshStandardMaterial({
        map: this._makeFloorTexture(11, 14),
        roughness: 0.28,
        metalness: 0.06,
      });
      const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(15.25, 0.5, 16), floorMat);
      floorMesh.position.set(18.875, -0.25, 1);
      floorMesh.receiveShadow = true;
      this._add(floorMesh);
      this._solid(floorMesh);

      // Líneas guía en piso del Mundo RM 3.0T
      this._buildRMFloorGuideLines();

      // Paredes perimetrales cerradas del Mundo RM 3.0T (X: 11.25..26.5)
      addWall(16.2, wallH, 0.5, 18.9, wallH / 2, -7.25, wallCol);  // Norte (-Z)
      addWall(16.2, wallH, 0.5, 18.9, wallH / 2, 9.25, wallCol);   // Sur (+Z)
      addWall(0.45, wallH, 16.5, 11.025, wallH / 2, 1, wallCol);   // Oeste cerrado (cara interior en X=11.25)
      addWall(0.5, wallH, 16.5, 26.75, wallH / 2, 1, wallCol);     // Este (+X)

      // Zócalos perimetrales violetas RM 3.0T
      this._add(makeBlock({ size: [15.25, 0.24, 0.08], color: 0x7c3aed, position: [18.875, 0.12, -6.96], studs: false }));
      this._add(makeBlock({ size: [15.25, 0.24, 0.08], color: 0x7c3aed, position: [18.875, 0.12, 8.96], studs: false }));
      this._add(makeBlock({ size: [0.08, 0.24, 16], color: 0x7c3aed, position: [11.29, 0.12, 1], studs: false }));
      this._add(makeBlock({ size: [0.08, 0.24, 16], color: 0x7c3aed, position: [26.46, 0.12, 1], studs: false }));

      // Barras LED cálidas Mundo RM
      this._buildRMCeilingLights();

      // Cartel de retorno al Servicio de Imagenología en muro oeste cerrado (X=11.30)
      const rmExitSign = makeSign('🏥 SERVICIO DE IMAGENOLOGÍA\nUse "🏥 Servicio" para volver / TC', {
        position: [11.30, 2.95, 1.5],
        bg: '#1e1b4b',
        fg: '#f472b6',
        width: 3.3,
        height: 0.62,
      });
      rmExitSign.rotation.y = Math.PI / 2;
      this._add(rmExitSign);

      // Ala RM 3.0T (Zonas III y IV, Consola, Puerta Faraday RF, Imán 3.0T, Accesorios) + Vestuario / Filtro Metales
      this._buildMRIWing(wallH);
      this._buildRMWardrobeLocker();

      // 3 Estaciones interactivas del Mundo RM 3.0T
      this._createStation('mri-gantry', '🧲 Paso 1: Posicionar Paciente y Bobinas RM (PosiCoil 3D)', new THREE.Vector3(19.4, 0.03, -0.8), 1.6, 0xa855f7);
      this._createStation('mri-console', '🧠 Paso 2: Consola Planificador RM 3.0T', new THREE.Vector3(14.2, 0.03, -2.2), 1.6, 0xec4899);
      this._createStation('mri-wardrobe', '🥼 Filtro Metales / Bata RM', new THREE.Vector3(12.6, 0.03, 5.2), 1.15, 0x818cf8);

      w.built = true;
    } finally {
      this._buildTarget = null;
    }
  }

  async build(initialWorld = 'tc') {
    const scene = this.ctx.scene;
    scene.background = new THREE.Color(0x0f172a);
    scene.fog = new THREE.Fog(0x0f172a, 40, 92);

    // Iluminación clínica global compartida (reposicionada por mundo en setActiveWorld)
    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x334155, 1.35);
    const sun = new THREE.DirectionalLight(0xffffff, 1.65);
    sun.position.set(16, 22, 12);
    sun.target.position.set(1.6, 0, 1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -14;
    sun.shadow.camera.right = 14;
    sun.shadow.camera.top = 14;
    sun.shadow.camera.bottom = -14;
    sun.shadow.bias = -0.0005;
    this._add(hemi);
    this._add(sun);
    this._add(sun.target);
    this._lights.hemi = hemi;
    this._lights.sun = sun;

    this._buildTCWorld();
    this._buildRMWorld();

    if (this._worlds.tc.root.parent !== scene) scene.add(this._worlds.tc.root);
    if (this._worlds.rm.root.parent !== scene) scene.add(this._worlds.rm.root);

    this.setMissionStep(1);
    this.setMRIMissionStep(1);
    this.setActiveWorld(initialWorld);
  }

  setActiveWorld(worldId) {
    const id = String(worldId || 'tc').toLowerCase() === 'rm' ? 'rm' : 'tc';
    this.activeWorld = id;

    for (const key of ['tc', 'rm']) {
      const w = this._worlds[key];
      const isActive = key === id;
      if (w.root) w.root.visible = isActive;
      for (const c of w.colliders) {
        if (c && typeof c === 'object') c.enabled = isActive;
      }
    }

    const activeW = this._worlds[id];
    this.stations = activeW.stations;
    this.colliders = activeW.colliders;

    // La puerta corrediza plomada TC solo colisiona cuando RX está activo y cerrada
    if (id === 'tc' && this.doorCollider) {
      this.doorCollider.enabled = !!this.xrayActive && this._doorOpen < 0.35;
    }

    if (this._lights) {
      this._lights.ceilingDiffMat = activeW.ceilingDiffMat;
      this._lights.fills = activeW.fills;
      if (this._lights.sun) {
        const sun = this._lights.sun;
        if (id === 'rm') {
          sun.target.position.set(18.9, 0, 1);
          sun.shadow.camera.left = -12;
          sun.shadow.camera.right = 12;
          sun.shadow.camera.top = 12;
          sun.shadow.camera.bottom = -12;
        } else {
          sun.target.position.set(1.6, 0, 1);
          sun.shadow.camera.left = -14;
          sun.shadow.camera.right = 14;
          sun.shadow.camera.top = 14;
          sun.shadow.camera.bottom = -14;
        }
        sun.target.updateMatrixWorld();
        sun.shadow.camera.updateProjectionMatrix();
      }
    }

    if (id === 'tc') {
      this.setMissionStep(this.activeStep);
    } else {
      this.setMRIMissionStep(this.mriActiveStep);
    }
    this.setLightingPreset(this._lightingPreset);
    return id;
  }

  _createStation(id, label, pos, radius, colorHex) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.58, radius * 0.78, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(pos);
    this._add(ring);

    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(radius * 0.56, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.16 })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(pos.x, pos.y - 0.005, pos.z);
    this._add(disc);

    // Baliza flotante encima de la estación activa
    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 0.85, roughness: 0.25 })
    );
    beacon.position.set(pos.x, 1.9, pos.z);
    this._add(beacon);

    const station = { id, label, pos, radius, ring, disc, beacon };
    if (this._buildTarget) {
      this._buildTarget.stations.push(station);
    } else {
      this.stations.push(station);
    }
  }

  setMissionStep(step) {
    this.activeStep = step;
    const map = { 1: 'order', 2: 'gantry', 3: 'console' };
    const targetId = map[step];
    const list = this._worlds.tc.built ? this._worlds.tc.stations : this.stations;
    for (const st of list) {
      st.beacon.visible = st.id === targetId;
    }
  }

  setMRIMissionStep(step) {
    this.mriActiveStep = step === 2 ? 2 : 1;
    const targetId = this.mriActiveStep === 2 ? 'mri-console' : 'mri-gantry';
    const list = this._worlds.rm.built ? this._worlds.rm.stations : this.stations;
    for (const st of list) {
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
    // Reflejar inmediatamente el estado RX en los monitores 3D de la consola
    this.updateConsoleScreens({ xrayActive: this.xrayActive });
  }

  getStations() {
    return this.stations;
  }

  setLightingPreset(presetId) {
    const preset = LIGHTING_PRESETS[presetId] || LIGHTING_PRESETS.clinical_day;
    this._lightingPreset = preset.id;

    const scene = this.ctx?.scene;
    if (scene) {
      if (scene.background && typeof scene.background.setHex === 'function') {
        scene.background.setHex(preset.bg);
      } else {
        scene.background = new THREE.Color(preset.bg);
      }
      if (scene.fog?.color && typeof scene.fog.color.setHex === 'function') {
        scene.fog.color.setHex(preset.fog);
      }
    }

    const { hemi, sun, ceilingDiffMat, fills } = this._lights || {};
    if (hemi) {
      hemi.color.setHex(preset.hemiSky);
      hemi.groundColor.setHex(preset.hemiGround);
      hemi.intensity = preset.hemiIntensity;
    }
    if (sun) {
      sun.color.setHex(preset.sunColor);
      sun.intensity = preset.sunIntensity;
    }
    if (ceilingDiffMat) {
      ceilingDiffMat.emissiveIntensity = preset.ceilingEmissive;
    }
    if (Array.isArray(fills)) {
      for (const f of fills) {
        if (f?.light) f.light.intensity = f.baseIntensity * preset.fillScale;
      }
    }

    return { id: preset.id, label: preset.label };
  }

  getNearestStation(playerPos) {
    if (!playerPos) return null;
    let best = null;
    let bestDist = Infinity;
    for (const st of this.stations) {
      const dx = playerPos.x - st.pos.x;
      const dz = playerPos.z - st.pos.z;
      const d = Math.hypot(dx, dz);
      if (d <= st.radius + 0.35 && d < bestDist) {
        best = st;
        bestDist = d;
      }
    }
    return best;
  }

  update(dt, t, playerPos) {
    // Soporta tanto update(dt, t, playerPos) como update(dt, playerPos)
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

    // 1. Estaciones en el suelo (solo mundo activo)
    for (const st of this.stations) {
      const s = 1 + Math.sin(t * 3.5) * 0.06;
      st.ring.scale.set(s, s, 1);
      if (st.beacon.visible) {
        st.beacon.rotation.y += dt * 2.4;
        st.beacon.position.y = 1.9 + Math.sin(t * 3) * 0.16;
      }
    }

    if (this.activeWorld === 'tc') {
      this.scanner.update(dt);
      this.patient.update(dt);

      // 2. Puerta corrediza plomada automática Mundo TC (abre hacia -Z al acercarse si !xrayActive, cierra durante RX)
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
          // Solo bloquea cuando RX está activo y la puerta cerró (y nunca si el jugador está dentro del vano)
          this.doorCollider.enabled = this.xrayActive && this._doorOpen < 0.35 && !playerInDoorway;
        }
      }

      // 3. Pulso de luz roja de advertencia RX (TC)
      if (this.xrayActive) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 10);
        if (this.rxBeaconMat) this.rxBeaconMat.emissiveIntensity = 1.6 + pulse * 2.2;
        if (this.rxWarningLight) this.rxWarningLight.intensity = 1.6 + pulse * 2.4;
      }

      // 4. Animación de émbolos y brillo del Inyector Dual IV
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
    } else {
      if (this.mriScanner) this.mriScanner.update(dt);
      if (this.mriPatient) this.mriPatient.update(dt);

      // 2b. Puerta corrediza blindada RF automática Mundo RM (X=17.2, Z=3.3; abre al acercarse el jugador)
      if (this.mriDoorGroup) {
        const mriDist = pPos ? Math.hypot(pPos.x - 17.2, pPos.z - this._mriDoorClosedZ) : Infinity;
        const mriTarget = pPos ? (mriDist <= 2.65 ? 1 : 0) : 1;
        const mriSpeed = mriTarget > this._mriDoorOpen ? 4.6 : 3.0;

        if (this._mriDoorOpen < mriTarget) {
          this._mriDoorOpen = Math.min(mriTarget, this._mriDoorOpen + dt * mriSpeed);
        } else if (this._mriDoorOpen > mriTarget) {
          this._mriDoorOpen = Math.max(mriTarget, this._mriDoorOpen - dt * mriSpeed);
        }

        this.mriDoorGroup.position.z = this._mriDoorClosedZ + this._mriDoorOpen * this._mriDoorOpenOffsetZ;
      }

      // 3b. Baliza permanente 3.0T (RM)
      if (this.mriBeaconMat) {
        const mriPulse = 0.5 + 0.5 * Math.sin(t * (this._mriScanning ? 9.5 : 2.6));
        this.mriBeaconMat.emissiveIntensity = (this._mriScanning ? 1.8 : 1.0) + mriPulse * (this._mriScanning ? 1.8 : 0.7);
        if (this.mriWarningLight) {
          this.mriWarningLight.intensity = (this._mriScanning ? 1.4 : 0.8) + mriPulse * 0.9;
        }
      }
    }
  }

  dispose() {
    const removed = new Set();
    for (const c of this.colliders) {
      if (c && !removed.has(c)) {
        this.ctx.physics.remove(c);
        removed.add(c);
      }
    }
    for (const key of ['tc', 'rm']) {
      const w = this._worlds[key];
      if (!w) continue;
      for (const c of w.colliders) {
        if (c && !removed.has(c)) {
          this.ctx.physics.remove(c);
          removed.add(c);
        }
      }
      w.colliders.length = 0;
      if (w.root) {
        disposeObject(w.root, this.ctx.scene);
      } else {
        for (const o of w.objects) disposeObject(o, this.ctx.scene);
      }
      w.objects.length = 0;
      w.stations.length = 0;
      w.ceilingDiffMat = null;
      w.fills = [];
      w.built = false;
    }
    this.colliders = [];
    this.stations = [];
    for (const o of this.objects) disposeObject(o, this.ctx.scene);
    this.objects.length = 0;
    this.rxSignMat = null;
    this.rxBeaconMat = null;
    this.rxWarningLight = null;
    this.doorSensorLedMat = null;
    this.doorGroup = null;
    this.doorCollider = null;
    this.mriDoorGroup = null;
    this.mriDoorCollider = null;
    this.mriDoorSensorLedMat = null;
    this.mriBeaconMat = null;
    this.mriWarningLight = null;
    this._injectorParts = null;
    this._injectorScreen = null;
    this._injectorScreenKey = '';
    this._consoleLeft = null;
    this._consoleRight = null;
    this._consoleCacheKey = '';
    this._lastConsoleData = null;
    this._mriConsoleLeft = null;
    this._mriConsoleRight = null;
    this._mriConsoleCacheKey = '';
    this._lastMRIState = null;
    this._queueMonitor = null;
    this._queueCaseId = null;
    this._lights = { hemi: null, sun: null, ceilingDiffMat: null, fills: [] };
  }
}

HospitalRoom.LIGHTING_PRESETS = LIGHTING_PRESETS;
