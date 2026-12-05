// builders.js — utilidades de construcción reutilizables (dueño: core)
import * as THREE from 'three';

// ---------- Texturas procedurales compartidas ----------
let _studTex = null;
let _sideTex = null;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/** Textura en escala de grises de un "stud" (botón tipo Lego) por unidad. */
function studTexture() {
  if (_studTex) return _studTex;
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 64, 64);
  // borde sutil
  g.strokeStyle = 'rgba(0,0,0,0.10)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, 62, 62);
  // sombra del stud
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.beginPath(); g.arc(34, 35, 17, 0, Math.PI * 2); g.fill();
  // stud
  g.fillStyle = '#f2f2f2';
  g.beginPath(); g.arc(32, 32, 17, 0, Math.PI * 2); g.fill();
  // brillo
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath(); g.arc(27, 27, 7, 0, Math.PI * 2); g.fill();
  _studTex = new THREE.CanvasTexture(c);
  _studTex.wrapS = _studTex.wrapT = THREE.RepeatWrapping;
  _studTex.colorSpace = THREE.SRGBColorSpace;
  _studTex.anisotropy = 4;
  _studTex.userData.shared = true;
  return _studTex;
}

/** Textura lateral: ligero borde por unidad para que se lean los bloques. */
function sideTexture() {
  if (_sideTex) return _sideTex;
  const c = makeCanvas(32, 32);
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 32, 32);
  g.fillStyle = 'rgba(0,0,0,0.07)';
  g.fillRect(0, 30, 32, 2);
  g.fillRect(30, 0, 2, 32);
  g.fillStyle = 'rgba(255,255,255,0.5)';
  g.fillRect(0, 0, 32, 1);
  _sideTex = new THREE.CanvasTexture(c);
  _sideTex.wrapS = _sideTex.wrapT = THREE.RepeatWrapping;
  _sideTex.colorSpace = THREE.SRGBColorSpace;
  _sideTex.userData.shared = true;
  return _sideTex;
}

/** Escala las UV de una BoxGeometry para que la textura se repita 1 vez por unidad. */
function scaleBoxUVs(geo, sx, sy, sz) {
  const uv = geo.attributes.uv;
  // Orden de caras de BoxGeometry: +x, -x, +y, -y, +z, -z (4 vértices cada una)
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++) {
    const [du, dv] = dims[f];
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, uv.getX(idx) * du, uv.getY(idx) * dv);
    }
  }
  uv.needsUpdate = true;
}

function v3(p) {
  if (!p) return new THREE.Vector3();
  if (p.isVector3) return p.clone();
  return new THREE.Vector3(p[0] || 0, p[1] || 0, p[2] || 0);
}

/**
 * Bloque con studs arriba. position = CENTRO del bloque.
 * makeBlock({ size:[x,y,z], color, position:[x,y,z], studs:true, emissive:0 }) -> Mesh
 */
export function makeBlock({ size = [1, 1, 1], color = 0x9e9e9e, position = [0, 0, 0], studs = true, emissive = 0, opacity = 1 } = {}) {
  const [sx, sy, sz] = size;
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  scaleBoxUVs(geo, sx, sy, sz);
  const common = { color, emissive, emissiveIntensity: emissive ? 0.6 : 0, roughness: 0.75, metalness: 0.0 };
  if (opacity < 1) { common.transparent = true; common.opacity = opacity; }
  const side = new THREE.MeshStandardMaterial({ ...common, map: sideTexture() });
  const top = studs ? new THREE.MeshStandardMaterial({ ...common, map: studTexture() }) : side;
  const mesh = new THREE.Mesh(geo, [side, side, top, side, side, side]);
  mesh.position.copy(v3(position));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.isBlock = true;
  return mesh;
}

/** Moneda dorada que gira y flota. position = centro de la moneda. */
export function makeCoin({ position = [0, 1, 0] } = {}) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffcc22, emissive: 0x6a4a00, emissiveIntensity: 0.5, metalness: 0.6, roughness: 0.3 });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 24), mat);
  rim.rotation.x = Math.PI / 2;
  rim.castShadow = true;
  const inner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.15, 6),
    new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0x806000, emissiveIntensity: 0.4, metalness: 0.5, roughness: 0.3 })
  );
  inner.rotation.x = Math.PI / 2;
  group.add(rim, inner);
  const base = v3(position);
  group.position.copy(base);
  const phase = Math.random() * Math.PI * 2;
  group.userData.baseY = base.y;
  group.userData.update = (dt, t) => {
    group.rotation.y += dt * 3;
    group.position.y = group.userData.baseY + Math.sin(t * 2.5 + phase) * 0.15;
  };
  return group;
}

/** Bandera (checkpoint/meta). position = base del mástil. */
export function makeFlag({ color = 0xff3b3b, position = [0, 0, 0] } = {}) {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 3, 8),
    new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.4, roughness: 0.4 })
  );
  pole.position.y = 1.5;
  pole.castShadow = true;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffd23f, metalness: 0.5, roughness: 0.3 }));
  knob.position.y = 3.05;
  const cloth = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.7, 0.05),
    new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide })
  );
  cloth.position.set(0.6, 2.55, 0);
  cloth.castShadow = true;
  const base = makeBlock({ size: [0.6, 0.2, 0.6], color: 0x666666, position: [0, 0.1, 0], studs: false });
  group.add(pole, knob, cloth, base);
  group.position.copy(v3(position));
  group.userData.cloth = cloth;
  group.userData.setColor = (c) => cloth.material.color.set(c);
  const phase = Math.random() * 6;
  group.userData.update = (dt, t) => {
    cloth.rotation.y = Math.sin(t * 3 + phase) * 0.18;
  };
  return group;
}

/** Cartel con texto dibujado en canvas. Plano doble cara; position = centro. */
export function makeSign(text, { position = [0, 2, 0], bg = '#222', fg = '#fff', width = 4, height } = {}) {
  const lines = String(text).split('\n');
  const pxPerUnit = 128;
  const h = height ?? Math.max(1, lines.length * 0.7 + 0.3);
  const c = makeCanvas(Math.round(width * pxPerUnit), Math.round(h * pxPerUnit));
  const g = c.getContext('2d');
  // fondo redondeado
  g.fillStyle = bg;
  const r = 24;
  g.beginPath();
  g.roundRect ? g.roundRect(0, 0, c.width, c.height, r) : g.rect(0, 0, c.width, c.height);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 8;
  g.stroke();
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let fontPx = Math.floor((c.height / lines.length) * 0.62);
  const font = (px) => `bold ${px}px "Segoe UI", "Arial Rounded MT Bold", Arial, sans-serif`;
  g.font = font(fontPx);
  const maxW = c.width * 0.92;
  for (const ln of lines) {
    while (g.measureText(ln).width > maxW && fontPx > 10) { fontPx -= 2; g.font = font(fontPx); }
  }
  const lh = c.height / lines.length;
  lines.forEach((ln, i) => g.fillText(ln, c.width / 2, lh * (i + 0.5)));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, h),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, transparent: true })
  );
  mesh.position.copy(v3(position));
  return mesh;
}

/** Lava: plano emisivo animado. position = centro de la superficie. */
export function makeLava(width = 20, depth = 20, { position = [0, 0, 0] } = {}) {
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 128, 128);
  grd.addColorStop(0, '#ff4500');
  grd.addColorStop(0.5, '#ff8c00');
  grd.addColorStop(1, '#ff3000');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,230,80,0.55)' : 'rgba(150,20,0,0.45)';
    g.beginPath();
    g.arc(Math.random() * 128, Math.random() * 128, 4 + Math.random() * 12, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(width / 6, depth / 6);
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xff5a00, emissiveMap: tex, emissiveIntensity: 1.0, roughness: 0.9 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth, 1, 1), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.copy(v3(position));
  mesh.receiveShadow = true;
  mesh.userData.isLava = true;
  mesh.userData.update = (dt, t) => {
    tex.offset.x = (t * 0.03) % 1;
    tex.offset.y = (Math.sin(t * 0.4) * 0.05) % 1;
    mat.emissiveIntensity = 0.85 + Math.sin(t * 2.2) * 0.2;
  };
  return mesh;
}

/** Árbol voxel. position = base del tronco. */
export function makeTree({ position = [0, 0, 0], scale = 1 } = {}) {
  const group = new THREE.Group();
  const trunk = makeBlock({ size: [0.6, 2.2, 0.6], color: 0x8b5a2b, position: [0, 1.1, 0], studs: false });
  const leafColors = [0x3fae49, 0x2e9b3c, 0x4cc25a];
  const lc = leafColors[Math.floor(Math.random() * leafColors.length)];
  const l1 = makeBlock({ size: [2.4, 1.4, 2.4], color: lc, position: [0, 2.7, 0] });
  const l2 = makeBlock({ size: [1.6, 1.0, 1.6], color: lc, position: [0, 3.9, 0] });
  group.add(trunk, l1, l2);
  group.scale.setScalar(scale);
  group.position.copy(v3(position));
  return group;
}

/** Cielo degradado + niebla + nubes de bloques. Devuelve el grupo de nubes (con userData.update). */
export function makeSky(scene, { top = '#3d8bff', bottom = '#bfe6ff', fog = 0xbfe6ff, fogNear = 60, fogFar = 220, clouds = true } = {}) {
  const c = makeCanvas(2, 256);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, top);
  grd.addColorStop(1, bottom);
  g.fillStyle = grd;
  g.fillRect(0, 0, 2, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (scene.background && scene.background.isTexture) scene.background.dispose();
  scene.background = tex;
  scene.fog = new THREE.Fog(fog, fogNear, fogFar);

  // eliminar nubes anteriores
  const old = scene.getObjectByName('__skyClouds');
  if (old) disposeObject(old, scene);
  const group = new THREE.Group();
  group.name = '__skyClouds';
  if (clouds) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.25 });
    for (let i = 0; i < 16; i++) {
      const cloud = new THREE.Group();
      const n = 2 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) {
        const w = 4 + Math.random() * 6;
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.5 + Math.random(), 3 + Math.random() * 3), mat);
        m.position.set(k * 3 - n * 1.5, Math.random() * 0.8, Math.random() * 2);
        cloud.add(m);
      }
      const a = Math.random() * Math.PI * 2;
      const r = 70 + Math.random() * 60;
      cloud.position.set(Math.cos(a) * r, 35 + Math.random() * 20, Math.sin(a) * r);
      group.add(cloud);
    }
  }
  group.userData.update = (dt) => { group.rotation.y += dt * 0.004; };
  scene.add(group);
  return group;
}

/** Luces: sol direccional con sombras que sigue al jugador + hemisférica. */
export function addLights(scene) {
  for (const name of ['__sun', '__hemi']) {
    const o = scene.getObjectByName(name);
    if (o) { scene.remove(o); if (o.target) scene.remove(o.target); o.dispose?.(); }
  }
  const hemi = new THREE.HemisphereLight(0xdff2ff, 0x5a7d3a, 1.1);
  hemi.name = '__hemi';
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
  sun.name = '__sun';
  const offset = new THREE.Vector3(18, 30, 12);
  sun.position.copy(offset);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const S = 35;
  sun.shadow.camera.left = -S; sun.shadow.camera.right = S;
  sun.shadow.camera.top = S; sun.shadow.camera.bottom = -S;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 100;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target);
  sun.userData.follow = (pos) => {
    sun.target.position.set(pos.x, pos.y, pos.z);
    sun.position.set(pos.x + offset.x, pos.y + offset.y, pos.z + offset.z);
    sun.target.updateMatrixWorld();
  };
  return { sun, hemi };
}

/** Libera geometrías/materiales/texturas (no libera texturas compartidas de forma destructiva: se re-suben solas). */
export function disposeObject(obj, scene) {
  if (!obj) return;
  if (obj.parent) obj.parent.remove(obj);
  else if (scene) scene.remove(obj);
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) {
      for (const key of ['map', 'emissiveMap', 'normalMap', 'alphaMap']) {
        const t = m[key];
        if (t && t.isTexture && !t.userData.shared) t.dispose();
      }
      m.dispose();
    }
  });
}
