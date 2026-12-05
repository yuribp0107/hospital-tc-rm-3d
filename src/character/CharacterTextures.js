// CharacterTextures.js — texturas pixel-art del personaje dibujadas en <canvas>.
// Cada cara de cada caja tiene su propia textura (NearestFilter, sRGB).
// Orden de materiales de BoxGeometry: [+X, -X, +Y, -Y, +Z, -Z].
// El personaje mira hacia +Z, así que +X es SU lado IZQUIERDO.
import * as THREE from 'three';

// Paleta única: retocar aquí los colores del personaje.
export const PALETTE = {
  skin: '#e8b48e', skinLight: '#f0c29f', skinShade: '#d9a07b', skinDark: '#c4876a',
  lip: '#a8644e',
  beard: '#6a3a1e', beardDark: '#522c16', beardLight: '#7c4826',
  brow: '#4a2814',
  frame: '#262626', frameLight: '#3a3a3a',
  lens: '#f6f6f6', lensShade: '#dcdcdc',
  iris: '#7a4a24', pupil: '#2a180c',
  earring: '#2b2b2b', earringShine: '#8a8a8a',
  shirt: '#1c1c1c', shirtLight: '#2c2c2c', shirtShade: '#121212',
  jeans: '#2f4c7c', jeansLight: '#3b5b90', jeansDark: '#233a62', seam: '#1b2e50',
  shoe: '#3d6db5', shoeDark: '#2f5794', shoeWhite: '#f2f2f2', sole: '#cfcfcf',
  tattoo: ['#d8302a', '#f2c618', '#3aa35a', '#2a6fd0', '#f08a24', '#29a3a0'],
};
const P = PALETTE;

// ---------- utilidades de dibujo ----------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Painter {
  constructor(w, h, seed = 1, mirror = false) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.w = w; this.h = h;
    this.g = this.canvas.getContext('2d');
    this.g.imageSmoothingEnabled = false;
    this.rnd = mulberry32(seed);
    this.mirror = mirror;
  }
  px(x, y, c) { this.rect(x, y, 1, 1, c); }
  rect(x, y, w, h, c) {
    if (w <= 0 || h <= 0) return;
    const X = this.mirror ? this.w - x - w : x;
    this.g.fillStyle = c;
    this.g.fillRect(X, y, w, h);
  }
  // Relleno con ruido: cada píxel es el color base o una variante.
  noise(x, y, w, h, base, variants = [], amount = 0.15) {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        let c = base;
        if (variants.length && this.rnd() < amount) c = variants[Math.floor(this.rnd() * variants.length)];
        this.px(x + i, y + j, c);
      }
    }
  }
  frameRect(x, y, w, h, c) { // contorno de 1 px
    this.rect(x, y, w, 1, c);
    this.rect(x, y + h - 1, w, 1, c);
    this.rect(x, y, 1, h, c);
    this.rect(x + w - 1, y, 1, h, c);
  }
  texture() {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  }
}

const skinNoise = (p, x, y, w, h) => p.noise(x, y, w, h, P.skin, [P.skinLight, P.skinShade], 0.14);
const beardNoise = (p, x, y, w, h) => p.noise(x, y, w, h, P.beard, [P.beardDark, P.beardLight], 0.3);
const shirtNoise = (p, x, y, w, h) => p.noise(x, y, w, h, P.shirt, [P.shirtLight, P.shirtShade], 0.18);
const jeansNoise = (p, x, y, w, h) => p.noise(x, y, w, h, P.jeans, [P.jeansLight, P.jeansDark], 0.22);

// ---------- CABEZA (16×16 por cara) ----------
function headFront() {
  const p = new Painter(16, 16, 11);
  skinNoise(p, 0, 0, 16, 16);
  p.rect(0, 0, 16, 1, P.skinLight);
  // cejas
  p.rect(3, 4, 4, 1, P.brow);
  p.rect(9, 4, 4, 1, P.brow);
  // gafas: marcos gruesos negros
  p.frameRect(1, 5, 6, 4, P.frame);
  p.frameRect(9, 5, 6, 4, P.frame);
  p.rect(7, 6, 2, 1, P.frame);          // puente
  p.px(0, 6, P.frame); p.px(15, 6, P.frame); // patillas
  // cristales blancos
  p.rect(2, 6, 4, 2, P.lens);
  p.rect(10, 6, 4, 2, P.lens);
  p.px(5, 7, P.lensShade); p.px(13, 7, P.lensShade);
  // ojos marrones (mirando al frente, pupila hacia dentro)
  p.rect(3, 6, 2, 2, P.iris); p.px(4, 6, P.pupil);
  p.rect(11, 6, 2, 2, P.iris); p.px(11, 6, P.pupil);
  // nariz
  p.rect(7, 8, 2, 1, P.skinShade);
  p.rect(7, 9, 2, 1, P.skinDark);
  // barba: patillas a los lados
  beardNoise(p, 0, 7, 1, 9);
  beardNoise(p, 15, 7, 1, 9);
  beardNoise(p, 0, 9, 2, 1);
  beardNoise(p, 14, 9, 2, 1);
  beardNoise(p, 0, 10, 3, 1);
  beardNoise(p, 13, 10, 3, 1);
  // bigote
  p.rect(5, 10, 6, 1, P.beardDark);
  p.px(4, 11, P.beardDark); p.px(11, 11, P.beardDark);
  // barba completa
  beardNoise(p, 0, 11, 16, 5);
  p.rect(5, 11, 6, 1, P.beardDark);
  // boca
  p.rect(6, 12, 4, 1, P.lip);
  p.rect(7, 13, 2, 1, P.beardLight);
  p.rect(2, 15, 12, 1, P.beardDark);
  return p.texture();
}

// Lado de la cabeza. La imagen va de adelante (izq.) hacia atrás (der.) en la cara +X;
// la cara -X se dibuja reflejada.
function headSide(mirror, earring) {
  const p = new Painter(16, 16, mirror ? 23 : 17, mirror);
  skinNoise(p, 0, 0, 16, 16);
  p.rect(0, 0, 16, 1, P.skinLight);
  p.noise(12, 3, 4, 13, P.skinShade, [P.skin], 0.3); // nuca un poco más oscura
  // barba lateral
  beardNoise(p, 5, 6, 2, 4);      // patilla delante de la oreja
  beardNoise(p, 0, 9, 7, 1);
  beardNoise(p, 0, 10, 8, 6);
  p.rect(0, 15, 8, 1, P.beardDark);
  p.px(8, 13, P.beardDark); p.px(8, 14, P.beardDark);
  // patilla de las gafas
  p.rect(0, 5, 1, 4, P.frame);
  p.rect(0, 6, 9, 1, P.frame);
  // oreja
  p.rect(8, 6, 2, 4, P.skinShade);
  p.rect(9, 7, 1, 2, P.skinDark);
  if (earring) {
    p.px(9, 10, P.earring);
    p.px(9, 11, P.earring);
    p.px(9, 10, P.earringShine);
  }
  return p.texture();
}

function headBack() {
  const p = new Painter(16, 16, 31);
  skinNoise(p, 0, 0, 16, 16);
  p.rect(0, 0, 16, 1, P.skinLight);
  p.noise(0, 13, 16, 3, P.skinShade, [P.skinDark], 0.25);
  beardNoise(p, 0, 11, 1, 5);
  beardNoise(p, 15, 11, 1, 5);
  return p.texture();
}

function headTop() {
  const p = new Painter(16, 16, 41);
  p.noise(0, 0, 16, 16, P.skinLight, [P.skin, P.skinShade], 0.25);
  return p.texture();
}

function headBottom() {
  const p = new Painter(16, 16, 43);
  beardNoise(p, 0, 0, 16, 16);
  return p.texture();
}

// ---------- TORSO (frente/espalda 16×24, lados 8×24, arriba/abajo 16×8) ----------
function torsoFront() {
  const p = new Painter(16, 24, 51);
  shirtNoise(p, 0, 0, 16, 24);
  // cuello redondo con un poco de piel
  p.rect(5, 0, 6, 1, P.skin);
  p.rect(6, 1, 4, 1, P.skinShade);
  p.px(4, 0, P.shirtLight); p.px(11, 0, P.shirtLight);
  p.px(5, 1, P.shirtLight); p.px(10, 1, P.shirtLight);
  p.rect(6, 2, 4, 1, P.shirtLight);
  // pliegues y dobladillo
  p.rect(4, 14, 1, 4, P.shirtShade);
  p.rect(11, 16, 1, 3, P.shirtShade);
  p.rect(0, 23, 16, 1, P.shirtShade);
  return p.texture();
}
function torsoBack() {
  const p = new Painter(16, 24, 53);
  shirtNoise(p, 0, 0, 16, 24);
  p.rect(5, 0, 6, 1, P.shirtLight);
  p.rect(7, 6, 2, 10, P.shirtShade);
  p.rect(0, 23, 16, 1, P.shirtShade);
  return p.texture();
}
function torsoSide(seed) {
  const p = new Painter(8, 24, seed);
  shirtNoise(p, 0, 0, 8, 24);
  p.rect(0, 23, 8, 1, P.shirtShade);
  return p.texture();
}
function torsoTop() {
  const p = new Painter(16, 8, 57);
  shirtNoise(p, 0, 0, 16, 8);
  p.rect(5, 2, 6, 4, P.skinShade);
  return p.texture();
}
function torsoBottom() {
  const p = new Painter(16, 8, 59);
  shirtNoise(p, 0, 0, 16, 8);
  return p.texture();
}

// ---------- BRAZOS (lados 8×24, arriba/abajo 8×8) ----------
// Manga negra arriba (filas 0-7), piel abajo; el izquierdo lleva el tatuaje de mosaico.
function armSide(tattoo, seed) {
  const p = new Painter(8, 24, seed);
  shirtNoise(p, 0, 0, 8, 8);
  p.rect(0, 7, 8, 1, P.shirtLight); // dobladillo de la manga
  skinNoise(p, 0, 8, 8, 16);
  p.noise(0, 20, 8, 4, P.skinShade, [P.skin, P.skinDark], 0.25); // mano
  p.rect(0, 20, 8, 1, P.skinDark);
  if (tattoo) {
    const cols = P.tattoo;
    const grid = [];
    for (let y = 0; y < 10; y++) {
      grid.push([]);
      for (let x = 0; x < 8; x++) {
        let c;
        do {
          c = cols[Math.floor(p.rnd() * cols.length)];
        } while ((x > 0 && grid[y][x - 1] === c) || (y > 0 && grid[y - 1][x] === c));
        grid[y].push(c);
        p.px(x, 8 + y, c);
      }
    }
  }
  return p.texture();
}
function armTop() {
  const p = new Painter(8, 8, 71);
  shirtNoise(p, 0, 0, 8, 8);
  return p.texture();
}
function armBottom() {
  const p = new Painter(8, 8, 73);
  p.noise(0, 0, 8, 8, P.skinShade, [P.skin, P.skinDark], 0.25);
  return p.texture();
}

// ---------- PIERNAS (lados 8×24, arriba/abajo 8×8) ----------
function legSide(kind, seed) { // kind: 'front' | 'back' | 'side'
  const p = new Painter(8, 24, seed);
  jeansNoise(p, 0, 0, 8, 20);
  if (kind === 'front') {
    p.rect(1, 1, 1, 3, P.seam);         // borde de bolsillo
    p.rect(2, 11, 4, 1, P.jeansLight);  // rodilla
    p.rect(3, 15, 2, 1, P.jeansDark);
  } else if (kind === 'back') {
    p.frameRect(1, 2, 6, 4, P.seam);    // bolsillo trasero
    p.rect(2, 12, 4, 1, P.jeansDark);
  } else {
    p.rect(4, 0, 1, 20, P.seam);        // costura lateral
  }
  p.rect(0, 19, 8, 1, P.jeansLight);    // basta doblada
  // zapatillas azul y blanco
  p.rect(0, 20, 8, 2, P.shoe);
  p.rect(0, 21, 8, 1, P.shoeDark);
  if (kind === 'front') p.rect(2, 20, 4, 1, P.shoeWhite); // cordones
  if (kind === 'side') p.rect(2, 20, 3, 1, P.shoeWhite);  // logo
  p.rect(0, 22, 8, 1, P.shoeWhite);
  p.rect(0, 23, 8, 1, P.sole);
  return p.texture();
}
function legTop() {
  const p = new Painter(8, 8, 81);
  jeansNoise(p, 0, 0, 8, 8);
  return p.texture();
}
function legBottom() {
  const p = new Painter(8, 8, 83);
  p.noise(0, 0, 8, 8, P.sole, [P.shoeWhite], 0.3);
  return p.texture();
}

// ---------- API ----------
let cache = null;

/** Devuelve las texturas por parte: { head, torso, armL, armR, legL, legR }, cada una [+X,-X,+Y,-Y,+Z,-Z]. */
export function createCharacterTextures() {
  if (cache) return cache;
  const head = [headSide(false, true), headSide(true, false), headTop(), headBottom(), headFront(), headBack()];
  const torso = [torsoSide(55), torsoSide(56), torsoTop(), torsoBottom(), torsoFront(), torsoBack()];
  // Brazo izquierdo (lado +X): tatuaje en las 4 caras laterales.
  const armL = [armSide(true, 61), armSide(true, 62), armTop(), armBottom(), armSide(true, 63), armSide(true, 64)];
  const armR = [armSide(false, 65), armSide(false, 66), armTop(), armBottom(), armSide(false, 67), armSide(false, 68)];
  const legL = [legSide('side', 91), legSide('side', 92), legTop(), legBottom(), legSide('front', 93), legSide('back', 94)];
  const legR = [legSide('side', 95), legSide('side', 96), legTop(), legBottom(), legSide('front', 97), legSide('back', 98)];
  cache = { head, torso, armL, armR, legL, legR };
  return cache;
}

/** Materiales (MeshLambert) por parte, listos para usar en BoxGeometry. */
export function createCharacterMaterials() {
  const tex = createCharacterTextures();
  const out = {};
  for (const key of Object.keys(tex)) {
    out[key] = tex[key].map((t) => new THREE.MeshLambertMaterial({ map: t }));
  }
  return out;
}
