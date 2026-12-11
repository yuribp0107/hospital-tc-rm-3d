// RoomBase.js — Base compartida para salas clínicas 3D (iluminación, suelo, estaciones interactivas y limpieza)
import * as THREE from 'three';
import { disposeObject } from './builders.js';

export function roundRectPath(g, x, y, w, h, r) {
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

export class RoomBase {
  constructor(ctx) {
    this.ctx = ctx;
    this.objects = [];
    this.colliders = [];
    this.stations = []; // { id, label, pos:Vector3, radius, ring, disc, beacon }
    this.spawnPoint = new THREE.Vector3(0, 0.05, 7.2);
    this.spawnYaw = 0;
    this._lights = { hemi: null, sun: null, ceilingDiffMat: null, fills: [] };
    this._lightingPreset = 'clinical_day';
    this._elapsed = 0;
  }

  _add(obj) {
    this.ctx?.scene?.add(obj);
    this.objects.push(obj);
    return obj;
  }

  _solid(obj) {
    const c = this.ctx.physics.addBox(obj, { type: 'solid' });
    this.colliders.push(c);
    return c;
  }

  _makeFloorTexture(repeatX = 14, repeatZ = 14) {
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
    this._lights.ceilingDiffMat = diffMat;
    this._lights.fills = fills;
    return { group, diffMat, fills };
  }

  _setupGlobalLighting(targetX = 1.6, shadowHalfExtent = 14) {
    const scene = this.ctx?.scene;
    if (scene) {
      scene.background = new THREE.Color(0x0f172a);
      scene.fog = new THREE.Fog(0x0f172a, 40, 92);
    }

    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x334155, 1.35);
    const sun = new THREE.DirectionalLight(0xffffff, 1.65);
    sun.position.set(targetX + 14.4, 22, 12);
    sun.target.position.set(targetX, 0, 1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -shadowHalfExtent;
    sun.shadow.camera.right = shadowHalfExtent;
    sun.shadow.camera.top = shadowHalfExtent;
    sun.shadow.camera.bottom = -shadowHalfExtent;
    sun.shadow.bias = -0.0005;
    sun.target.updateMatrixWorld();
    sun.shadow.camera.updateProjectionMatrix();

    this._add(hemi);
    this._add(sun);
    this._add(sun.target);
    this._lights.hemi = hemi;
    this._lights.sun = sun;
    return { hemi, sun };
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
    this.stations.push(station);
    return station;
  }

  getStations() {
    return this.stations;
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

  _updateStationBeacons(dt, t) {
    if (typeof t !== 'number') {
      this._elapsed += dt;
      t = this._elapsed;
    } else {
      this._elapsed = t;
    }
    for (const st of this.stations) {
      const s = 1 + Math.sin(t * 3.5) * 0.06;
      st.ring.scale.set(s, s, 1);
      if (st.beacon.visible) {
        st.beacon.rotation.y += dt * 2.4;
        st.beacon.position.y = 1.9 + Math.sin(t * 3) * 0.16;
      }
    }
  }

  dispose() {
    const removed = new Set();
    for (const c of this.colliders) {
      if (c && !removed.has(c)) {
        this.ctx?.physics?.remove(c);
        removed.add(c);
      }
    }
    this.colliders.length = 0;
    this.stations.length = 0;
    for (const o of this.objects) {
      disposeObject(o, this.ctx?.scene);
    }
    this.objects.length = 0;
    this._lights = { hemi: null, sun: null, ceilingDiffMat: null, fills: [] };
  }
}

RoomBase.LIGHTING_PRESETS = LIGHTING_PRESETS;
