// VoxelPatient.js — Paciente voxel articulado sobre camilla TC con perfiles clínicos, vía IV, respiración y etiquetas anatómicas
import * as THREE from 'three';
import { CM_TO_WORLD } from '../core/constants.js';

const LANDMARKS = [
  { name: 'OML', zCm: -62, pedZCm: -50, labelY: 0.56 },
  { name: 'C4', zCm: -46, pedZCm: -38, labelY: 0.44 },
  { name: 'Horquilla', zCm: -32, pedZCm: -26, labelY: 0.56 },
  { name: 'Xifoides', zCm: -14, pedZCm: -11, labelY: 0.44 },
  { name: 'Rótula', zCm: 48, pedZCm: 39, labelY: 0.48 },
];

export class VoxelPatient {
  constructor() {
    this.group = new THREE.Group(); // se acopla como hijo de CTScanner.tableTop
    this.bodyRoot = new THREE.Group();
    this.group.add(this.bodyRoot);

    // Subgrupo anatómico que permite escalar somatotipos sin desalinear las guías CM_TO_WORLD
    this.bodyMeshGroup = new THREE.Group();
    this.bodyRoot.add(this.bodyMeshGroup);

    this.armL = new THREE.Group();
    this.armR = new THREE.Group();
    this.accessories = { headrest: null, knee: null };
    this.guidesGroup = new THREE.Group();
    this.guidesGroup.visible = false;
    this._landmarkNodes = [];
    this._guidesPediatric = false;

    this._orientation = 'HFS';
    this._armPitch = 0;       // 0 = abajo junto al cuerpo, Math.PI = elevados sobre cabeza
    this._targetArmPitch = 0;

    // Parámetros de respiración y somatotipo
    this._breathTime = 0;
    this._breathRate = 1.65;
    this._breathAmp = 0.04;
    this._torsoBaseScale = { x: 1, y: 1, z: 1 };
    this._proneOffsetY = 0.28;

    this._buildPatient();
    this._buildAccessories();
    this._buildGuides();
  }

  _makeMat(color, opts = {}) {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: opts.roughness ?? 0.72,
      metalness: opts.metalness ?? 0.05,
      transparent: !!opts.transparent,
      opacity: opts.opacity ?? 1,
    });
  }

  _boxWithMat(w, h, d, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  _buildPatient() {
    this.skinMat = this._makeMat(0xf2c29b);
    this.noseMat = this._makeMat(0xe2b08a);
    this.gownMat = this._makeMat(0x7dd3fc);
    this.pantsMat = this._makeMat(0x38bdf8);
    this.hairMat = this._makeMat(0x451a03);
    this.eyeMat = this._makeMat(0x0f172a, { roughness: 0.4 });

    // En HFS (orientación por defecto): cabeza en -Z, pies en +Z, nariz mirando a +Y (supino)
    // Superficie superior del colchón en y = 0.04; línea medio-axilar en y ≈ 0.14
    this.torsoMesh = this._boxWithMat(0.42, 0.22, 0.54, this.gownMat);
    this.torsoMesh.position.set(0, 0.15, -0.18);

    // Contorno abdominal adicional (visible en somatotipo bariátrico)
    this.bellyMesh = this._boxWithMat(0.48, 0.12, 0.42, this.gownMat);
    this.bellyMesh.position.set(0, 0.30, -0.06);
    this.bellyMesh.visible = false;

    this.pelvisMesh = this._boxWithMat(0.40, 0.20, 0.24, this.pantsMat);
    this.pelvisMesh.position.set(0, 0.14, 0.20);

    // Cabeza (en z = -0.92 -> ~ -62 cm)
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.18, -0.92);
    const skull = this._boxWithMat(0.28, 0.26, 0.30, this.skinMat);
    const hairCap = this._boxWithMat(0.295, 0.10, 0.315, this.hairMat);
    hairCap.position.set(0, -0.02, -0.11);

    // Cabello largo lateral/posterior para perfil femenino
    this.femaleHairGroup = new THREE.Group();
    const hairSideL = this._boxWithMat(0.055, 0.22, 0.24, this.hairMat);
    hairSideL.position.set(0.15, -0.01, -0.03);
    const hairSideR = hairSideL.clone();
    hairSideR.position.x = -0.15;
    const hairBack = this._boxWithMat(0.30, 0.22, 0.10, this.hairMat);
    hairBack.position.set(0, -0.03, -0.17);
    this.femaleHairGroup.add(hairSideL, hairSideR, hairBack);
    this.femaleHairGroup.visible = false;

    // Nariz prominente apuntando hacia +Y (cielo en Supino, camilla en Prono)
    const nose = this._boxWithMat(0.05, 0.06, 0.06, this.noseMat);
    nose.position.set(0, 0.15, 0.0);
    const eyeL = this._boxWithMat(0.04, 0.02, 0.04, this.eyeMat);
    eyeL.position.set(0.07, 0.13, -0.05);
    const eyeR = eyeL.clone();
    eyeR.position.x = -0.07;
    this.headGroup.add(skull, hairCap, this.femaleHairGroup, nose, eyeL, eyeR);

    // Cuello (z = -0.69 -> -46 cm)
    this.neckMesh = this._boxWithMat(0.16, 0.15, 0.16, this.skinMat);
    this.neckMesh.position.set(0, 0.15, -0.69);

    // Brazos articulados desde los hombros (z = -0.42)
    const buildArm = (sideSign) => {
      const piv = new THREE.Group();
      piv.position.set(sideSign * 0.27, 0.16, -0.42);
      const sleeve = this._boxWithMat(0.12, 0.13, 0.22, this.gownMat);
      sleeve.position.set(0, 0, 0.11);
      const forearm = this._boxWithMat(0.10, 0.11, 0.34, this.skinMat);
      forearm.position.set(0, 0, 0.38);
      piv.add(sleeve, forearm);
      return piv;
    };
    this.armL = buildArm(1);
    this.armR = buildArm(-1);

    // Vía venosa periférica (cánula IV + apósito + tramo de tubuladura translúcida) en antebrazo derecho (-X, hacia inyector)
    this.ivGroup = this._buildIVLine();
    this.ivGroup.visible = false;
    this.armR.add(this.ivGroup);

    // Piernas (muslos + rodillas en z = +0.72 -> +48 cm + pantorrillas/pies)
    this.legL = this._boxWithMat(0.16, 0.17, 0.72, this.pantsMat);
    this.legL.position.set(0.11, 0.13, 0.68);
    this.legR = this._boxWithMat(0.16, 0.17, 0.72, this.pantsMat);
    this.legR.position.set(-0.11, 0.13, 0.68);

    this.footL = this._boxWithMat(0.14, 0.18, 0.10, this.skinMat);
    this.footL.position.set(0.11, 0.18, 1.07);
    this.footR = this._boxWithMat(0.14, 0.18, 0.10, this.skinMat);
    this.footR.position.set(-0.11, 0.18, 1.07);

    this.bodyMeshGroup.add(
      this.torsoMesh,
      this.bellyMesh,
      this.pelvisMesh,
      this.headGroup,
      this.neckMesh,
      this.armL,
      this.armR,
      this.legL,
      this.legR,
      this.footL,
      this.footR
    );
  }

  _buildIVLine() {
    const iv = new THREE.Group();
    // Posicionado sobre el antebrazo derecho (local armR: forearm en z = 0.21..0.55, y = ±0.055, x = ±0.05)
    iv.position.set(0, 0.056, 0.37);

    // Apósito transparente/blanco de fijación
    const tapeMat = this._makeMat(0xf8fafc, { roughness: 0.45, transparent: true, opacity: 0.82 });
    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.012, 0.09), tapeMat);
    tape.position.set(0, 0.004, 0);
    iv.add(tape);

    // Cánula periférica 18G-20G con aletas rosas + puerto de inyección
    const hubMat = this._makeMat(0xec4899, { roughness: 0.3, metalness: 0.1 });
    const capMat = this._makeMat(0x0284c7, { roughness: 0.3, metalness: 0.15 });
    const wings = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.014, 0.026), hubMat);
    wings.position.set(0, 0.015, -0.015);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.055, 10), hubMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0, 0.018, 0.01);
    const portTop = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.024, 10), capMat);
    portTop.position.set(0, 0.030, 0.005);
    iv.add(wings, hub, portTop);

    // Tramo corto curvo de tubuladura translúcida (conector Luer-lock saliendo hacia -X)
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.018, 0.035),
      new THREE.Vector3(-0.045, 0.025, 0.085),
      new THREE.Vector3(-0.105, 0.005, 0.065),
      new THREE.Vector3(-0.145, -0.035, 0.020),
    ]);
    const tubeGeo = new THREE.TubeGeometry(curve, 16, 0.0075, 8, false);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x0284c7,
      emissiveIntensity: 0.25,
      roughness: 0.18,
      metalness: 0.08,
      transparent: true,
      opacity: 0.68,
    });
    const tubing = new THREE.Mesh(tubeGeo, tubeMat);
    iv.add(tubing);

    // Conector Luer-lock en el extremo de la tubuladura
    const luer = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.010, 0.032, 10), capMat);
    luer.rotation.z = Math.PI / 3;
    luer.position.set(-0.15, -0.038, 0.018);
    iv.add(luer);

    return iv;
  }

  _buildAccessories() {
    const padMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.5 });
    // Cabezal craneal (z = -0.92 en HFS)
    const hr = new THREE.Group();
    const hrBase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.32), padMat);
    hrBase.position.set(0, 0.06, -0.92);
    const hrSideL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.28), padMat);
    hrSideL.position.set(0.18, 0.12, -0.92);
    const hrSideR = hrSideL.clone();
    hrSideR.position.x = -0.18;
    hr.add(hrBase, hrSideL, hrSideR);
    hr.visible = false;
    this.accessories.headrest = hr;

    // Cojín ergonómico bajo rodillas
    const knee = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.50, 12), padMat);
    knee.rotation.z = Math.PI / 2;
    knee.position.set(0, 0.08, 0.68);
    knee.visible = false;
    this.accessories.knee = knee;

    this.bodyRoot.add(hr, knee);
  }

  _drawLandmarkCanvas(c, g, name, zCm) {
    g.clearRect(0, 0, c.width, c.height);

    // Fondo píldora oscura con borde cian nítido
    const r = 18;
    const x = 6, y = 6, w = c.width - 12, h = c.height - 12;
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();

    g.fillStyle = 'rgba(6, 17, 31, 0.90)';
    g.fill();
    g.strokeStyle = '#22d3ee';
    g.lineWidth = 4;
    g.stroke();

    // Nombre del hito anatómico
    g.fillStyle = '#f8fafc';
    g.font = 'bold 34px system-ui, -apple-system, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(name, c.width / 2, 38);

    // Coordenada en cm
    const sign = zCm > 0 ? '+' : '';
    g.fillStyle = '#38bdf8';
    g.font = 'bold 22px ui-monospace, Consolas, monospace';
    g.fillText(`${sign}${zCm} cm`, c.width / 2, 70);
  }

  _makeLandmarkSprite(name, zCm) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 96;
    const g = c.getContext('2d');
    this._drawLandmarkCanvas(c, g, name, zCm);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.36, 0.135, 1);
    sprite.renderOrder = 10;
    return { sprite, canvas: c, ctx: g, tex };
  }

  _buildGuides() {
    // Anillos cian + tallos + etiquetas CanvasTexture en hitos anatómicos (OML, C4, Horquilla, Xifoides, Rótula)
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
    const stemMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.85,
    });

    this._landmarkNodes = [];
    for (const lm of LANDMARKS) {
      const zWorld = lm.zCm * CM_TO_WORLD;

      const ring = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.268, 32), ringMat);
      ring.position.set(0, 0.16, zWorld);
      this.guidesGroup.add(ring);

      const stemTop = lm.labelY - 0.06;
      const stemBot = 0.41;
      const stemH = Math.max(0.04, stemTop - stemBot);
      const stem = new THREE.Mesh(new THREE.BoxGeometry(0.008, stemH, 0.008), stemMat);
      stem.position.set(0, stemBot + stemH / 2, zWorld);
      this.guidesGroup.add(stem);

      const { sprite: label, canvas, ctx, tex } = this._makeLandmarkSprite(lm.name, lm.zCm);
      label.position.set(0, lm.labelY, zWorld);
      this.guidesGroup.add(label);

      this._landmarkNodes.push({ lm, ring, stem, label, canvas, ctx, tex });
    }
    this.bodyRoot.add(this.guidesGroup);
  }

  _updateGuideLandmarks(isPediatric) {
    if (this._guidesPediatric === isPediatric) return;
    this._guidesPediatric = isPediatric;
    const ringScale = isPediatric ? 0.84 : 1.0;

    for (const node of this._landmarkNodes) {
      const zCm = isPediatric ? node.lm.pedZCm : node.lm.zCm;
      const zWorld = zCm * CM_TO_WORLD;
      node.ring.position.z = zWorld;
      node.ring.scale.set(ringScale, ringScale, 1);
      node.stem.position.z = zWorld;
      node.label.position.z = zWorld;
      this._drawLandmarkCanvas(node.canvas, node.ctx, node.lm.name, zCm);
      node.tex.needsUpdate = true;
    }
  }

  /** Configura perfil visual del paciente: somatotipo, género, colores y vía venosa IV. */
  setPatientProfile(profile = {}) {
    if (!profile || typeof profile !== 'object') return;
    const {
      somatotype = 'standard',
      gender = 'M',
      hairColor,
      skinColor,
      gownColor,
      hasIVLine,
    } = profile;

    // Colores dinámicos (soporta hex numérico 0x... o string '#...')
    if (skinColor !== undefined && skinColor !== null && this.skinMat) {
      this.skinMat.color.set(skinColor);
      if (this.noseMat) this.noseMat.color.copy(this.skinMat.color).multiplyScalar(0.92);
    }
    if (hairColor !== undefined && hairColor !== null && this.hairMat) {
      this.hairMat.color.set(hairColor);
    }
    if (gownColor !== undefined && gownColor !== null && this.gownMat) {
      this.gownMat.color.set(gownColor);
      if (this.pantsMat) this.pantsMat.color.copy(this.gownMat.color).multiplyScalar(0.82);
    }

    // Estilo de cabello según género
    if (this.femaleHairGroup) {
      this.femaleHairGroup.visible = gender === 'F';
    }

    // Vía venosa periférica IV en antebrazo
    if (typeof hasIVLine === 'boolean' && this.ivGroup) {
      this.ivGroup.visible = hasIVLine;
    }

    // Proporciones según somatotipo (manteniendo la espalda apoyada sobre el colchón en y = 0.04)
    if (somatotype === 'pediatric') {
      this.bodyMeshGroup.scale.set(0.76, 0.78, 0.82);
      this.bodyMeshGroup.position.set(0, 0.009, 0);
      this._torsoBaseScale = { x: 1.0, y: 1.0, z: 1.0 };
      this.bellyMesh.visible = false;
      this.pelvisMesh.scale.set(1.0, 1.0, 1.0);
      this.pelvisMesh.position.y = 0.14;
      this.headGroup.scale.set(1.14, 1.12, 1.10);
      this.neckMesh.scale.set(1.0, 1.0, 1.0);
      this.armL.position.set(0.27, 0.16, -0.42);
      this.armR.position.set(-0.27, 0.16, -0.42);
      this.armL.scale.set(0.94, 0.94, 0.96);
      this.armR.scale.set(0.94, 0.94, 0.96);
      this.legL.position.set(0.11, 0.13, 0.68);
      this.legR.position.set(-0.11, 0.13, 0.68);
      this.legL.scale.set(0.94, 0.94, 1.0);
      this.legR.scale.set(0.94, 0.94, 1.0);
      this.footL.position.set(0.11, 0.18, 1.07);
      this.footR.position.set(-0.11, 0.18, 1.07);
      this._breathRate = 2.35;
      this._breathAmp = 0.048;
      this._proneOffsetY = 0.23;
      if (this.accessories.headrest) this.accessories.headrest.position.z = 0.16;
    } else if (somatotype === 'bariatric') {
      this.bodyMeshGroup.scale.set(1.0, 1.0, 1.0);
      this.bodyMeshGroup.position.set(0, 0, 0);
      this._torsoBaseScale = { x: 1.34, y: 1.28, z: 1.04 };
      this.bellyMesh.visible = true;
      this.pelvisMesh.scale.set(1.32, 1.24, 1.06);
      this.pelvisMesh.position.y = 0.04 + (0.20 * 1.24) / 2;
      this.headGroup.scale.set(1.06, 1.04, 1.04);
      this.neckMesh.scale.set(1.22, 1.12, 1.0);
      this.armL.position.set(0.34, 0.18, -0.42);
      this.armR.position.set(-0.34, 0.18, -0.42);
      this.armL.scale.set(1.20, 1.18, 1.0);
      this.armR.scale.set(1.20, 1.18, 1.0);
      this.legL.position.set(0.145, 0.04 + (0.17 * 1.18) / 2, 0.68);
      this.legR.position.set(-0.145, 0.04 + (0.17 * 1.18) / 2, 0.68);
      this.legL.scale.set(1.24, 1.18, 1.0);
      this.legR.scale.set(1.24, 1.18, 1.0);
      this.footL.position.set(0.145, 0.18, 1.07);
      this.footR.position.set(-0.145, 0.18, 1.07);
      this._breathRate = 1.5;
      this._breathAmp = 0.036;
      this._proneOffsetY = 0.34;
      if (this.accessories.headrest) this.accessories.headrest.position.z = 0;
    } else if (somatotype === 'elderly') {
      this.bodyMeshGroup.scale.set(0.95, 0.94, 0.98);
      this.bodyMeshGroup.position.set(0, 0.003, 0);
      this._torsoBaseScale = { x: 0.92, y: 0.90, z: 0.98 };
      this.bellyMesh.visible = false;
      this.pelvisMesh.scale.set(0.92, 0.90, 0.98);
      this.pelvisMesh.position.y = 0.04 + (0.20 * 0.90) / 2;
      this.headGroup.scale.set(0.98, 0.98, 0.98);
      this.neckMesh.scale.set(0.92, 0.92, 1.0);
      this.armL.position.set(0.25, 0.15, -0.42);
      this.armR.position.set(-0.25, 0.15, -0.42);
      this.armL.scale.set(0.88, 0.88, 0.98);
      this.armR.scale.set(0.88, 0.88, 0.98);
      this.legL.position.set(0.10, 0.125, 0.68);
      this.legR.position.set(-0.10, 0.125, 0.68);
      this.legL.scale.set(0.88, 0.88, 0.98);
      this.legR.scale.set(0.88, 0.88, 0.98);
      this.footL.position.set(0.10, 0.175, 1.07);
      this.footR.position.set(-0.10, 0.175, 1.07);
      this._breathRate = 1.45;
      this._breathAmp = 0.032;
      this._proneOffsetY = 0.26;
      if (this.accessories.headrest) this.accessories.headrest.position.z = 0;
    } else {
      // standard
      this.bodyMeshGroup.scale.set(1.0, 1.0, 1.0);
      this.bodyMeshGroup.position.set(0, 0, 0);
      this._torsoBaseScale = { x: 1.0, y: 1.0, z: 1.0 };
      this.bellyMesh.visible = false;
      this.pelvisMesh.scale.set(1.0, 1.0, 1.0);
      this.pelvisMesh.position.y = 0.14;
      this.headGroup.scale.set(1.0, 1.0, 1.0);
      this.neckMesh.scale.set(1.0, 1.0, 1.0);
      this.armL.position.set(0.27, 0.16, -0.42);
      this.armR.position.set(-0.27, 0.16, -0.42);
      this.armL.scale.set(1.0, 1.0, 1.0);
      this.armR.scale.set(1.0, 1.0, 1.0);
      this.legL.position.set(0.11, 0.13, 0.68);
      this.legR.position.set(-0.11, 0.13, 0.68);
      this.legL.scale.set(1.0, 1.0, 1.0);
      this.legR.scale.set(1.0, 1.0, 1.0);
      this.footL.position.set(0.11, 0.18, 1.07);
      this.footR.position.set(-0.11, 0.18, 1.07);
      this._breathRate = 1.65;
      this._breathAmp = 0.04;
      this._proneOffsetY = 0.28;
      if (this.accessories.headrest) this.accessories.headrest.position.z = 0;
    }

    // Alinear anillos y etiquetas de hitos anatómicos al somatotipo pediátrico (OML -50 cm) o adulto (OML -62 cm)
    this._updateGuideLandmarks(somatotype === 'pediatric');

    // Reaplicar altura de apoyo en posición prona si ya está en HFP
    if (this._orientation === 'HFP') {
      this.bodyRoot.position.y = this._proneOffsetY;
    }
    this._applyBreathing(0);
  }

  _applyBreathing(breath01) {
    if (!this.torsoMesh) return;
    const bs = this._torsoBaseScale;
    const sy = bs.y * (1 + breath01 * this._breathAmp);
    const torsoH = 0.22 * sy;
    this.torsoMesh.scale.set(bs.x, sy, bs.z);
    // Anclar espalda al colchón (y = 0.04) para que solo se eleve el tórax anterior
    this.torsoMesh.position.y = 0.04 + torsoH / 2;

    if (this.bellyMesh && this.bellyMesh.visible) {
      this.bellyMesh.position.y = 0.04 + torsoH + 0.02 + breath01 * 0.008;
    }
  }

  setState({ orientation, arms, accessory, guidesVisible } = {}) {
    if (orientation) {
      this._orientation = orientation;
      if (orientation === 'HFS') {
        this.bodyRoot.rotation.set(0, 0, 0);
        this.bodyRoot.position.y = 0;
      } else if (orientation === 'FFS') {
        this.bodyRoot.rotation.set(0, Math.PI, 0);
        this.bodyRoot.position.y = 0;
      } else if (orientation === 'HFP') {
        this.bodyRoot.rotation.set(0, 0, Math.PI);
        this.bodyRoot.position.y = this._proneOffsetY; // mantiene cuerpo apoyado arriba de la camilla
      } else if (orientation === 'FFP') {
        this.bodyRoot.rotation.set(0, Math.PI, Math.PI);
        this.bodyRoot.position.y = this._proneOffsetY;
      }
    }
    if (arms) {
      this._targetArmPitch = arms === 'up' ? Math.PI : 0;
    }
    if (accessory) {
      if (this.accessories.headrest) this.accessories.headrest.visible = accessory === 'headrest';
      if (this.accessories.knee) this.accessories.knee.visible = accessory === 'knee';
    }
    if (typeof guidesVisible === 'boolean') {
      this.guidesGroup.visible = guidesVisible;
    }
  }

  /** Hook para sustituir el paciente voxel por un .glb de Meshy. */
  async replacePatientWithGLB(assetLoader, url) {
    const model = await assetLoader.load(url);
    this.bodyRoot.clear();
    this.bodyRoot.add(model);
  }

  update(dt) {
    const k = Math.min(1, dt * 10);
    this._armPitch += (this._targetArmPitch - this._armPitch) * k;
    // Rotar hacia arriba por encima de los hombros sin atravesar el colchón
    this.armL.rotation.x = this._armPitch;
    this.armR.rotation.x = this._armPitch;

    // Animación suave de respiración torácica
    this._breathTime += dt;
    const breath01 = 0.5 + 0.5 * Math.sin(this._breathTime * this._breathRate);
    this._applyBreathing(breath01);
  }
}
