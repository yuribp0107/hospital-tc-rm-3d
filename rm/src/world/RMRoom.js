// RMRoom.js — Ala aislada de Resonancia Magnética 3.0T (Zona III Consola/Filtro y Zona IV Imán 3.0T)
import * as THREE from 'three';
import { makeBlock, makeSign } from '../../../shared/world/builders.js';
import { RoomBase, LIGHTING_PRESETS, roundRectPath } from '../../../shared/world/RoomBase.js';
import { VoxelPatient } from '../../../shared/world/VoxelPatient.js';
import { MRIScanner } from './MRIScanner.js';

export { LIGHTING_PRESETS };

export class RMRoom extends RoomBase {
  constructor(ctx) {
    super(ctx);
    this.mriActiveStep = 1;
    this.spawnPoint = new THREE.Vector3(14.2, 0.05, 5.8);
    this.spawnYaw = 0; // mirando hacia -Z (Consola Zona III y ventana Faraday)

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

    // Monitores 3D en vivo en Consola RM 3.0T (Zona III)
    this._mriConsoleLeft = null;
    this._mriConsoleRight = null;
    this._mriConsoleCacheKey = '';
    this._lastMRIState = null;
  }

  getWorldSpawnPoint() {
    return { pos: this.spawnPoint.clone(), yaw: this.spawnYaw };
  }

  getWorldPreviewOrbit() {
    return {
      center: new THREE.Vector3(18.8, 1.35, 0.2),
      radius: 12.6,
      height: 8.2,
      speed: 0.14,
      baseAngle: 0.45,
    };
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
      g.fillStyle = '#334155';
      g.beginPath(); g.ellipse(cx, cy, r * 0.66, r * 0.72, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = isT1 ? '#cbd5e1' : '#64748b';
      g.beginPath(); g.ellipse(cx, cy - r * 0.24, r * 0.34, r * 0.26, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx, cy + r * 0.26, r * 0.30, r * 0.22, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = isT1 ? '#475569' : '#e0f2fe';
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(cx - r * 0.34, cy); g.lineTo(cx + r * 0.34, cy); g.stroke();
      g.fillStyle = '#020617';
      g.beginPath(); g.moveTo(cx - r * 0.34, cy - 8); g.lineTo(cx - r * 0.14, cy); g.lineTo(cx - r * 0.34, cy + 8); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(cx + r * 0.34, cy - 8); g.lineTo(cx + r * 0.14, cy); g.lineTo(cx + r * 0.34, cy + 8); g.closePath(); g.fill();
    } else if (reg.includes('columna') || reg.includes('spine')) {
      g.fillStyle = '#1e293b';
      g.fillRect(cx - r * 0.65, cy - r * 0.85, r * 1.3, r * 1.7);
      g.fillStyle = isT1 ? '#1e293b' : '#e0f2fe';
      g.fillRect(cx + r * 0.04, cy - r * 0.8, r * 0.22, r * 1.6);
      g.fillStyle = '#64748b';
      g.fillRect(cx + r * 0.09, cy - r * 0.8, r * 0.11, r * 1.6);
      for (let i = -2; i <= 2; i++) {
        const vy = cy + i * 32;
        g.fillStyle = '#94a3b8';
        roundRectPath(g, cx - r * 0.42, vy - 11, r * 0.42, 22, 4);
        g.fill();
        g.fillStyle = isT1 ? '#475569' : '#bae6fd';
        g.fillRect(cx - r * 0.40, vy + 12, r * 0.38, 6);
      }
    } else if (reg.includes('abdomen') || reg.includes('tórax') || reg.includes('torax') || reg.includes('pelvis') || reg.includes('body')) {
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
      g.strokeStyle = '#cbd5e1';
      g.lineWidth = 5;
      g.beginPath(); g.ellipse(cx, cy, r * 0.64, r * 0.78, 0, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#020617';
      g.lineWidth = 4;
      g.beginPath(); g.ellipse(cx, cy, r * 0.59, r * 0.73, 0, 0, Math.PI * 2); g.stroke();

      g.fillStyle = (!isFlair && !isT1) ? '#e0f2fe' : '#0f172a';
      g.beginPath(); g.ellipse(cx, cy, r * 0.56, r * 0.70, 0, 0, Math.PI * 2); g.fill();

      g.fillStyle = isT1 ? '#64748b' : '#94a3b8';
      g.beginPath(); g.ellipse(cx, cy, r * 0.52, r * 0.65, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = isT1 ? '#cbd5e1' : '#5b6b82';
      g.beginPath(); g.ellipse(cx, cy, r * 0.42, r * 0.54, 0, 0, Math.PI * 2); g.fill();

      g.fillStyle = (!isFlair && !isT1) ? '#f8fafc' : '#090d1a';
      g.beginPath(); g.ellipse(cx - r * 0.10, cy, r * 0.08, r * 0.25, -0.25, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + r * 0.10, cy, r * 0.08, r * 0.25, 0.25, 0, Math.PI * 2); g.fill();

      g.strokeStyle = 'rgba(226,232,240,0.45)';
      g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(cx, cy - r * 0.62); g.lineTo(cx, cy + r * 0.62); g.stroke();
    }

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

      g.fillStyle = '#e879f9';
      g.font = 'bold 20px "Segoe UI", Arial, sans-serif';
      g.fillText(`RM ${String(merged.region).toUpperCase().slice(0, 26)}`, 14, 68);

      g.fillStyle = '#c4b5fd';
      g.font = 'bold 14px monospace';
      g.fillText(`SECUENCIA: ${String(merged.sequence).slice(0, 32)}`, 14, 92);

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

      this._drawMRIPreview(g, 132, 162, 98, merged.region, merged.sequence, merged.scanning);

      g.fillStyle = '#c4b5fd';
      g.font = '11px monospace';
      g.fillText(`FOV 240mm · ${String(merged.sequence).slice(0, 14)}`, 20, 276);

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

    // Mesita de depósito de objetos metálicos en esquina sur-oeste de Zona III (X=12.3, Z=8.35)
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
    addWall(0.36, 1.15, 9.0, 17.2, 0.575, -2.5, 0xd8b4fe);
    addWall(0.36, 1.1, 9.0, 17.2, 3.65, -2.5, 0xd8b4fe);
    addWall(0.36, 2.0, 1.0, 17.2, 2.1, -6.5, 0xd8b4fe);
    addWall(0.36, 2.0, 1.0, 17.2, 2.1, 1.5, 0xd8b4fe);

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

  async build() {
    this._setupGlobalLighting(18.9, 12);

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

    // Cartel de retorno al Servicio de Imagenología (RIS) en muro oeste cerrado (X=11.30)
    const rmExitSign = makeSign('🏥 SERVICIO DE IMAGENOLOGÍA\nUse "← Hospital" para volver al RIS', {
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

    this.setMRIMissionStep(1);
    this.setLightingPreset(this._lightingPreset);
  }

  setMRIMissionStep(step) {
    this.mriActiveStep = step === 2 ? 2 : 1;
    const targetId = this.mriActiveStep === 2 ? 'mri-console' : 'mri-gantry';
    for (const st of this.stations) {
      if (st?.beacon) st.beacon.visible = st.id === targetId;
    }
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

    this._updateStationBeacons(dt, t);
    this.mriScanner?.update?.(dt);
    this.mriPatient?.update?.(dt);

    // Puerta corrediza blindada RF automática (X=17.2, Z=3.3; abre al acercarse el jugador)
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

    // Baliza permanente 3.0T (RM)
    if (this.mriBeaconMat) {
      const mriPulse = 0.5 + 0.5 * Math.sin(t * (this._mriScanning ? 9.5 : 2.6));
      this.mriBeaconMat.emissiveIntensity = (this._mriScanning ? 1.8 : 1.0) + mriPulse * (this._mriScanning ? 1.8 : 0.7);
      if (this.mriWarningLight) {
        this.mriWarningLight.intensity = (this._mriScanning ? 1.4 : 0.8) + mriPulse * 0.9;
      }
    }
  }

  dispose() {
    super.dispose();
    this.mriDoorGroup = null;
    this.mriDoorCollider = null;
    this.mriDoorSensorLedMat = null;
    this.mriBeaconMat = null;
    this.mriWarningLight = null;
    this._mriConsoleLeft = null;
    this._mriConsoleRight = null;
    this._mriConsoleCacheKey = '';
    this._lastMRIState = null;
  }
}

RMRoom.LIGHTING_PRESETS = LIGHTING_PRESETS;
