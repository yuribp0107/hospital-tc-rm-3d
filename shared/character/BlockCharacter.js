// BlockCharacter.js — personaje de bloques con pivotes (cuello, hombros, caderas),
// bata médica opcional de tecnólogo (RadFlix) y animaciones procedurales: idle, caminar, correr, saltar, caer.
// La raíz (object3d) se coloca en los PIES. El modelo mira hacia +Z cuando facing = 0;
// facing = θ significa que mira hacia (sin θ, 0, cos θ).
import * as THREE from 'three';
import { createCharacterMaterials } from './CharacterTextures.js';

const HEAD = 0.5, TORSO_W = 0.5, TORSO_H = 0.75, TORSO_D = 0.25, LIMB = 0.25, LIMB_H = 0.75;
const HIP_Y = LIMB_H; // 0.75

function wrapAngle(a) {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}
const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));

function createRadFlixBadgeTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 96;
  const g = c.getContext('2d');

  // Tarjeta blanca con borde azul médico
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 128, 96);
  g.strokeStyle = '#0284c7';
  g.lineWidth = 4;
  g.strokeRect(2, 2, 124, 92);

  // Franja superior azul RadFlix
  g.fillStyle = '#0284c7';
  g.fillRect(4, 4, 120, 32);
  g.fillStyle = '#ffffff';
  g.font = 'bold 21px system-ui, -apple-system, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('RadFlix', 64, 21);

  // Foto miniatura + datos TM TC
  g.fillStyle = '#bae6fd';
  g.fillRect(12, 44, 28, 34);
  g.fillStyle = '#0369a1';
  g.beginPath();
  g.arc(26, 56, 7, 0, Math.PI * 2);
  g.fill();
  g.fillRect(17, 65, 18, 13);

  g.fillStyle = '#0f172a';
  g.font = 'bold 16px system-ui, sans-serif';
  g.textAlign = 'left';
  g.fillText('TM · TC', 48, 56);

  // Líneas de credencial + franja cian inferior
  g.fillStyle = '#64748b';
  g.fillRect(48, 66, 62, 5);
  g.fillRect(48, 75, 46, 4);
  g.fillStyle = '#38bdf8';
  g.fillRect(4, 86, 120, 6);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class BlockCharacter {
  constructor() {
    const mats = createCharacterMaterials();
    this.materials = mats;
    this._labCoatEnabled = false;
    this._labCoatMaterials = [];

    this.object3d = new THREE.Group();
    this.object3d.name = 'Jugador';

    // "model" gira (facing) y rebota; "root" queda en los pies.
    this.model = new THREE.Group();
    this.object3d.add(this.model);

    const box = (w, h, d, m) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    // Piernas (pivote en la cadera)
    this.legL = new THREE.Group();
    this.legL.position.set(LIMB / 2, HIP_Y, 0);
    const legLMesh = box(LIMB, LIMB_H, LIMB, mats.legL);
    legLMesh.position.y = -LIMB_H / 2;
    this.legL.add(legLMesh);
    this.legR = new THREE.Group();
    this.legR.position.set(-LIMB / 2, HIP_Y, 0);
    const legRMesh = box(LIMB, LIMB_H, LIMB, mats.legR);
    legRMesh.position.y = -LIMB_H / 2;
    this.legR.add(legRMesh);
    this.model.add(this.legL, this.legR);

    // Torso (pivote en la cadera, para inclinarse)
    this.torso = new THREE.Group();
    this.torso.position.y = HIP_Y;
    const torsoMesh = box(TORSO_W, TORSO_H, TORSO_D, mats.torso);
    torsoMesh.position.y = TORSO_H / 2;
    this.torso.add(torsoMesh);
    this.model.add(this.torso);

    // Brazos (pivote en el hombro, 0.125 bajo el borde superior del torso)
    const shoulderY = TORSO_H - LIMB / 2;
    this.armL = new THREE.Group();
    this.armL.position.set(TORSO_W / 2 + LIMB / 2, shoulderY, 0);
    const armLMesh = box(LIMB, LIMB_H, LIMB, mats.armL);
    armLMesh.position.y = -(LIMB_H / 2 - LIMB / 2);
    this.armL.add(armLMesh);
    this.armR = new THREE.Group();
    this.armR.position.set(-(TORSO_W / 2 + LIMB / 2), shoulderY, 0);
    const armRMesh = box(LIMB, LIMB_H, LIMB, mats.armR);
    armRMesh.position.y = -(LIMB_H / 2 - LIMB / 2);
    this.armR.add(armRMesh);
    this.torso.add(this.armL, this.armR);

    // Cabeza (pivote en el cuello)
    this.head = new THREE.Group();
    this.head.position.y = TORSO_H;
    const headMesh = box(HEAD, HEAD, HEAD, mats.head);
    headMesh.position.y = HEAD / 2;
    this.head.add(headMesh);
    this.torso.add(this.head);

    // Bata médica blanca voxel (oculta por defecto; mangas arremangadas para mostrar el tatuaje izquierdo)
    this._buildLabCoat(box);
    this.setLabCoat(false);

    // Estado de animación
    this.facing = 0;
    this.targetFacing = 0;
    this.phase = 0;
    this.time = 0;
    this.amp = 0;          // amplitud del paso (0..1)
    this.airBlend = 0;     // 0 suelo, 1 aire
    this.squash = 0;       // aplastamiento al aterrizar
    this.pose = {
      armLx: 0, armLz: 0, armRx: 0, armRz: 0,
      legLx: 0, legRx: 0, legLz: 0, legRz: 0,
      torsoX: 0, headX: 0, headY: 0,
    };
  }

  _buildLabCoat(box) {
    const coatWhite = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const coatShade = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
    const coatCuff = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
    const clipMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
    const penMat = new THREE.MeshLambertMaterial({ color: 0x0284c7 });
    const badgeFaceMat = new THREE.MeshLambertMaterial({ map: createRadFlixBadgeTexture() });
    const badgeBackMat = new THREE.MeshLambertMaterial({ color: 0x0284c7 });

    this._labCoatMaterials.push(
      coatWhite,
      coatShade,
      coatCuff,
      clipMat,
      penMat,
      badgeFaceMat,
      badgeBackMat
    );

    // --- Paneles de bata sobre el torso (frente abierto dejando visible la polera negra) ---
    this._labCoatTorso = new THREE.Group();
    this._labCoatTorso.name = 'BataMedicaTorso';

    // Espalda (baja ligeramente bajo la cadera como bata clínica)
    const backPanel = box(TORSO_W + 0.036, TORSO_H + 0.08, 0.03, coatWhite);
    backPanel.position.set(0, TORSO_H / 2 - 0.03, -(TORSO_D / 2 + 0.017));
    this._labCoatTorso.add(backPanel);

    // Costura dorsal sutil
    const backBelt = box(0.24, 0.045, 0.012, coatShade);
    backBelt.position.set(0, 0.24, -(TORSO_D / 2 + 0.035));
    this._labCoatTorso.add(backBelt);

    // Costados izquierdo (+X) y derecho (-X)
    [-1, 1].forEach((side) => {
      const sidePanel = box(0.02, TORSO_H + 0.08, TORSO_D + 0.038, coatWhite);
      sidePanel.position.set(side * (TORSO_W / 2 + 0.011), TORSO_H / 2 - 0.03, -0.002);
      this._labCoatTorso.add(sidePanel);

      // Cubre-hombro superior (deja el cuello libre)
      const yoke = box(0.155, 0.022, TORSO_D + 0.036, coatWhite);
      yoke.position.set(side * 0.185, TORSO_H + 0.008, -0.002);
      this._labCoatTorso.add(yoke);

      // Panel frontal izquierdo/derecho con abertura central (deja visible la camiseta negra)
      const frontPanel = box(0.182, TORSO_H + 0.08, 0.026, coatWhite);
      frontPanel.position.set(side * 0.174, TORSO_H / 2 - 0.03, TORSO_D / 2 + 0.015);
      this._labCoatTorso.add(frontPanel);

      // Solapas médicas en V sobre el pecho
      const upperLapel = box(0.062, 0.20, 0.015, coatShade);
      upperLapel.position.set(side * 0.118, 0.645, TORSO_D / 2 + 0.032);
      upperLapel.rotation.z = -side * 0.18;
      this._labCoatTorso.add(upperLapel);

      const lowerLapel = box(0.052, 0.14, 0.013, coatShade);
      lowerLapel.position.set(side * 0.102, 0.50, TORSO_D / 2 + 0.031);
      lowerLapel.rotation.z = -side * 0.08;
      this._labCoatTorso.add(lowerLapel);

      // Bolsillos inferiores de bata
      const hipPocket = box(0.125, 0.135, 0.014, coatShade);
      hipPocket.position.set(side * 0.178, 0.145, TORSO_D / 2 + 0.031);
      const hipPocketTrim = box(0.128, 0.018, 0.018, coatWhite);
      hipPocketTrim.position.set(side * 0.178, 0.212, TORSO_D / 2 + 0.033);
      this._labCoatTorso.add(hipPocket, hipPocketTrim);
    });

    // Cuello posterior de la bata
    const collarBack = box(0.28, 0.062, 0.03, coatWhite);
    collarBack.position.set(0, TORSO_H + 0.024, -(TORSO_D / 2 + 0.01));
    this._labCoatTorso.add(collarBack);

    // Bolsillo de pecho (lado izquierdo +X) + lápiz clínico + credencial azul RadFlix
    const chestPocket = box(0.115, 0.105, 0.014, coatShade);
    chestPocket.position.set(0.184, 0.455, TORSO_D / 2 + 0.031);
    const chestPocketTrim = box(0.118, 0.015, 0.017, coatWhite);
    chestPocketTrim.position.set(0.184, 0.506, TORSO_D / 2 + 0.033);
    const pen = box(0.014, 0.062, 0.014, penMat);
    pen.position.set(0.222, 0.528, TORSO_D / 2 + 0.032);
    this._labCoatTorso.add(chestPocket, chestPocketTrim, pen);

    // Credencial azul RadFlix con clip metálico en el bolsillo del pecho
    const badgeClip = box(0.026, 0.022, 0.014, clipMat);
    badgeClip.position.set(0.168, 0.502, TORSO_D / 2 + 0.041);
    const badgeCard = new THREE.Mesh(
      new THREE.BoxGeometry(0.116, 0.086, 0.01),
      [badgeBackMat, badgeBackMat, badgeBackMat, badgeBackMat, badgeFaceMat, badgeBackMat]
    );
    badgeCard.castShadow = true;
    badgeCard.position.set(0.168, 0.452, TORSO_D / 2 + 0.043);
    this._labCoatTorso.add(badgeClip, badgeCard);

    this.torso.add(this._labCoatTorso);

    // --- Mangas arremangadas superiores (y en [-0.120, +0.138] local del brazo) ---
    // El tatuaje colorido del brazo izquierdo empieza en y = -0.125 hacia abajo, por lo que queda 100% visible!
    const buildRolledSleeve = (name) => {
      const g = new THREE.Group();
      g.name = name;
      const upper = box(LIMB + 0.032, 0.232, LIMB + 0.032, coatWhite);
      upper.position.set(0, 0.022, 0);
      const cuff = box(LIMB + 0.052, 0.044, LIMB + 0.052, coatCuff);
      cuff.position.set(0, -0.098, 0);
      g.add(upper, cuff);
      return g;
    };

    this._labCoatArmL = buildRolledSleeve('BataMedicaBrazoL');
    this._labCoatArmR = buildRolledSleeve('BataMedicaBrazoR');
    this.armL.add(this._labCoatArmL);
    this.armR.add(this._labCoatArmR);
  }

  /** Activa o desactiva la bata médica blanca de tecnólogo. */
  setLabCoat(enabled) {
    this._labCoatEnabled = !!enabled;
    if (this._labCoatTorso) this._labCoatTorso.visible = this._labCoatEnabled;
    if (this._labCoatArmL) this._labCoatArmL.visible = this._labCoatEnabled;
    if (this._labCoatArmR) this._labCoatArmR.visible = this._labCoatEnabled;
  }

  /** Devuelve si la bata médica está activada. */
  getLabCoat() {
    return this._labCoatEnabled;
  }

  /** Fija la dirección hacia la que mira (radianes, convención del modelo). */
  setFacing(angle, immediate = false) {
    this.targetFacing = angle;
    if (immediate) {
      this.facing = angle;
      this.model.rotation.y = angle;
    }
  }

  /** Llamar al aterrizar; intensity 0..1. */
  land(intensity = 0.5) {
    this.squash = Math.max(this.squash, Math.min(1, intensity));
  }

  /**
   * @param {number} dt
   * @param {{speed:number, maxSpeed?:number, onGround:boolean, vy:number}} s
   */
  update(dt, s) {
    this.time += dt;
    const t = this.time;
    const speed = s.speed || 0;
    const onGround = !!s.onGround;
    const vy = s.vy || 0;

    // Giro suave hacia la dirección objetivo (camino más corto)
    const diff = wrapAngle(this.targetFacing - this.facing);
    const turnRate = onGround ? 14 : 7;
    this.facing = wrapAngle(this.facing + diff * (1 - Math.exp(-turnRate * dt)));
    this.model.rotation.y = this.facing;

    // Mezclas
    const moving = onGround ? Math.min(1, speed / 6) : 0;
    this.amp = damp(this.amp, moving, 10, dt);
    this.airBlend = damp(this.airBlend, onGround ? 0 : 1, onGround ? 18 : 10, dt);
    const runK = THREE.MathUtils.clamp((speed - 6) / 4, 0, 1); // 0 caminar, 1 correr

    // Fase del paso proporcional a la velocidad
    if (onGround && speed > 0.2) this.phase += dt * (4 + speed * 1.15);
    const sw = Math.sin(this.phase);

    const target = {};
    // --- suelo: idle + caminar/correr ---
    const breathe = Math.sin(t * 2.2);
    const legAmp = (0.7 + 0.35 * runK) * this.amp;
    const armAmp = (0.6 + 0.6 * runK) * this.amp;
    target.legLx = sw * legAmp;
    target.legRx = -sw * legAmp;
    target.armLx = -sw * armAmp - 0.25 * runK * this.amp;
    target.armRx = sw * armAmp - 0.25 * runK * this.amp;
    target.armLz = 0.05 + 0.03 * breathe * (1 - this.amp);
    target.armRz = -0.05 - 0.03 * breathe * (1 - this.amp);
    target.legLz = 0; target.legRz = 0;
    target.torsoX = (0.06 + 0.16 * runK) * this.amp;
    target.headX = 0.02 * breathe * (1 - this.amp) - target.torsoX * 0.6;
    target.headY = 0.12 * Math.sin(t * 0.5) * (1 - this.amp) * Math.max(0, Math.sin(t * 0.17));

    // --- aire: saltar (sube) / caer (baja) ---
    if (this.airBlend > 0.001) {
      const rising = vy > 0;
      const flail = Math.sin(t * 14) * 0.15;
      const air = rising
        ? { armLx: -2.5, armRx: -2.5, armLz: 0.3, armRz: -0.3, legLx: -0.7, legRx: 0.35, legLz: 0, legRz: 0, torsoX: 0.05, headX: -0.1 }
        : { armLx: -2.0 + flail, armRx: -2.0 - flail, armLz: 0.55, armRz: -0.55, legLx: -0.25, legRx: 0.2, legLz: 0.12, legRz: -0.12, torsoX: -0.05, headX: 0.12 };
      const k = this.airBlend;
      for (const key of Object.keys(air)) target[key] = target[key] * (1 - k) + air[key] * k;
    }

    // Aplicar con suavizado
    const p = this.pose;
    const r = 16;
    for (const key of Object.keys(p)) p[key] = damp(p[key], target[key] ?? 0, r, dt);

    this.armL.rotation.set(p.armLx, 0, p.armLz);
    this.armR.rotation.set(p.armRx, 0, p.armRz);
    this.legL.rotation.set(p.legLx, 0, p.legLz);
    this.legR.rotation.set(p.legRx, 0, p.legRz);
    this.torso.rotation.x = p.torsoX;
    this.head.rotation.set(p.headX, p.headY, 0);

    // Rebote al caminar + respiración + aplastamiento al aterrizar
    const bob = Math.abs(Math.cos(this.phase)) * 0.07 * this.amp * (onGround ? 1 : 0);
    this.squash = Math.max(0, this.squash - dt * 5);
    const sq = Math.sin(Math.min(1, this.squash) * Math.PI * 0.5) * 0.18;
    this.model.position.y = bob;
    this.model.scale.set(1 + sq * 0.5, 1 - sq + 0.008 * breathe * (1 - this.amp), 1 + sq * 0.5);
  }

  dispose() {
    this.object3d.traverse((o) => {
      if (o.isMesh) o.geometry.dispose();
    });
    for (const arr of Object.values(this.materials)) {
      for (const m of arr) { m.map?.dispose(); m.dispose(); }
    }
    for (const m of this._labCoatMaterials) {
      m.map?.dispose();
      m.dispose();
    }
    this._labCoatMaterials.length = 0;
  }
}
