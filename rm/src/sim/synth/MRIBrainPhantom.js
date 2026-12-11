// MRIBrainPhantom.js — Procedural 3D multiparametric brain/head-neck anatomical phantom (LPS mm)
import { TISSUE_IDS } from './MRITissueTable.js';

export const PHANTOM_BOUNDS = {
  minX: -96,
  maxX: 96,
  minY: -120,
  maxY: 120,
  minZ: -130,
  maxZ: 110,
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildPermTable(seed) {
  const perm = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  const rng = mulberry32(seed);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = base[i];
    base[i] = base[j];
    base[j] = tmp;
  }
  for (let i = 0; i < 512; i++) perm[i] = base[i & 255];
  return perm;
}

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + t * (b - a);
}

function grad3(hash, x, y, z) {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}

function perlin3(perm, x, y, z) {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  const Z = Math.floor(z) & 255;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);
  const zf = z - Math.floor(z);
  const u = fade(xf);
  const v = fade(yf);
  const w = fade(zf);

  const A = perm[X] + Y;
  const AA = perm[A] + Z;
  const AB = perm[A + 1] + Z;
  const B = perm[X + 1] + Y;
  const BA = perm[B] + Z;
  const BB = perm[B + 1] + Z;

  return lerp(
    lerp(
      lerp(grad3(perm[AA], xf, yf, zf), grad3(perm[BA], xf - 1, yf, zf), u),
      lerp(grad3(perm[AB], xf, yf - 1, zf), grad3(perm[BB], xf - 1, yf - 1, zf), u),
      v
    ),
    lerp(
      lerp(grad3(perm[AA + 1], xf, yf, zf - 1), grad3(perm[BA + 1], xf - 1, yf, zf - 1), u),
      lerp(grad3(perm[AB + 1], xf, yf - 1, zf - 1), grad3(perm[BB + 1], xf - 1, yf - 1, zf - 1), u),
      v
    ),
    w
  );
}

// Precompute 32x64x64 coarse 3D noise fields (fast bake <= 2.5s while keeping crisp cortical sulci)
function buildCoarseNoiseFields(seed) {
  const perm = buildPermTable(seed);
  const gnx = 32;
  const gny = 64;
  const gnz = 64;
  const total = gnx * gny * gnz;
  const warpField = new Float32Array(total);
  const sulcusField = new Float32Array(total);

  for (let iz = 0; iz < gnz; iz++) {
    const z = PHANTOM_BOUNDS.minZ + ((iz + 0.5) / gnz) * (PHANTOM_BOUNDS.maxZ - PHANTOM_BOUNDS.minZ);
    for (let iy = 0; iy < gny; iy++) {
      const y = PHANTOM_BOUNDS.minY + ((iy + 0.5) / gny) * (PHANTOM_BOUNDS.maxY - PHANTOM_BOUNDS.minY);
      for (let ix = 0; ix < gnx; ix++) {
        const ax = ((ix + 0.5) / gnx) * 96;
        const w = perlin3(perm, ax * 0.045, y * 0.045, z * 0.045);
        // Domain-warped multi-octave ridged noise for organic cortical gyri/sulci
        const wx = ax + w * 7.0;
        const wy = y + w * 7.0;
        const wz = z + w * 7.0;
        const s1 = perlin3(perm, wx * 0.095 + 11.3, wy * 0.095 + 3.7, wz * 0.095 + 7.1);
        const s2 = perlin3(perm, wx * 0.18 + 2.1, wy * 0.18 + 9.4, wz * 0.18 + 5.2);
        const ridge1 = 1 - Math.min(1, Math.abs(s1) * 1.48);
        const ridge2 = 1 - Math.min(1, Math.abs(s2) * 1.55);
        const idx = ix + iy * gnx + iz * gnx * gny;
        warpField[idx] = w;
        sulcusField[idx] = Math.max(0, Math.min(1, ridge1 * 0.74 + ridge2 * 0.26));
      }
    }
  }
  return { gnx, gny, gnz, warpField, sulcusField };
}

function sampleCoarseField(field, gnx, gny, gnz, ax, y, z) {
  const fx = Math.max(0, Math.min(gnx - 1.001, (ax / 96) * gnx - 0.5));
  const fy = Math.max(0, Math.min(gny - 1.001, ((y - PHANTOM_BOUNDS.minY) / 240) * gny - 0.5));
  const fz = Math.max(0, Math.min(gnz - 1.001, ((z - PHANTOM_BOUNDS.minZ) / 240) * gnz - 0.5));
  const i0 = fx | 0;
  const j0 = fy | 0;
  const k0 = fz | 0;
  const tx = fx - i0;
  const ty = fy - j0;
  const tz = fz - k0;
  const sZ = gnx * gny;
  const b = i0 + j0 * gnx + k0 * sZ;
  const c00 = field[b] * (1 - tx) + field[b + 1] * tx;
  const c10 = field[b + gnx] * (1 - tx) + field[b + gnx + 1] * tx;
  const c01 = field[b + sZ] * (1 - tx) + field[b + sZ + 1] * tx;
  const c11 = field[b + sZ + gnx] * (1 - tx) + field[b + sZ + gnx + 1] * tx;
  return (c00 * (1 - ty) + c10 * ty) * (1 - tz) + (c01 * (1 - ty) + c11 * ty) * tz;
}

function distPointToSegmentSq(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq < 1e-8) {
    const dx = px - ax;
    const dy = py - ay;
    const dz = pz - az;
    return dx * dx + dy * dy + dz * dz;
  }
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  let t = (apx * abx + apy * aby + apz * abz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + abx * t - px;
  const cy = ay + aby * t - py;
  const cz = az + abz * t - pz;
  return cx * cx + cy * cy + cz * cz;
}

function insideCapsule(px, py, pz, ax, ay, az, bx, by, bz, r) {
  return distPointToSegmentSq(px, py, pz, ax, ay, az, bx, by, bz) <= r * r;
}

function ellipsoidVal(x, y, z, cx, cy, cz, rx, ry, rz) {
  const dx = (x - cx) / rx;
  const dy = (y - cy) / ry;
  const dz = (z - cz) / rz;
  return dx * dx + dy * dy + dz * dz;
}

function smoothMax(a, b, k = 8.0) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Anatomical skull base height (z in mm) separating cranial cavity from face & neck
function skullBaseZ(ax, y) {
  // Anterior cranial fossa (y < -20): z ≈ -14
  // Middle cranial fossa (-20 <= y <= 18): -22 midline (sella) dipping laterally to -36 (temporal poles)
  // Posterior cranial fossa (y > 18): dipping smoothly down to -58
  const latFactor = smoothstep(8, 30, ax);
  const midFloor = -22 - 14 * latFactor;
  const antToMid = smoothstep(-28, -8, y);
  const midToPost = smoothstep(14, 34, y);
  const antFloor = -13 - 4 * latFactor;
  const postFloor = -57 + 6 * smoothstep(40, 72, ax);
  const z1 = antFloor + (midFloor - antFloor) * antToMid;
  return z1 + (postFloor - z1) * midToPost;
}

function classifyVoxelLps(x, y, z, noise) {
  const {
    AIR,
    CSF,
    GM,
    WM,
    FAT,
    MUSCLE,
    SKIN,
    BONE_CORTICAL,
    MARROW,
    VITREOUS,
    BLOOD,
    DEEP_GM,
    LENS,
  } = TISSUE_IDS;

  const ax = Math.abs(x);

  // 1. Continuous Head + Face + Neck Outer Signed Depth (positive inside body)
  const frontTaper = y < -20 ? Math.max(0.84, 1 + (y + 20) * 0.0014) : 1.0;
  const rxHead = 77 * frontTaper;
  const ryHead = 98;
  const rzHead = 86;

  const qx = ax / rxHead;
  const qy = (y - 6) / ryHead;
  const qz = (z - 6) / rzHead;
  const rHeadNorm = Math.sqrt(qx * qx + qy * qy + qz * qz);
  const skullDepthMm = (1.0 - rHeadNorm) * 84;

  // Face ellipsoid (centered around cheeks/jaw)
  const rFaceNorm = Math.sqrt(
    ellipsoidVal(ax, y, z, 0, -20, -48, 61 * (z < -62 ? 0.90 : 1.0), 68, 56)
  );
  const faceDepthMm = (1.0 - rFaceNorm) * 60;

  // Neck cylinder/ellipsoid extending smoothly down to z = -130
  const rNeckNorm = Math.sqrt(ellipsoidVal(ax, y, z, 0, 14, -95, 55, 58, 62));
  const neckDepthMm = z < -28 ? (1.0 - rNeckNorm) * 56 : -30;

  const outerDepthMm = smoothMax(skullDepthMm, smoothMax(faceDepthMm, neckDepthMm, 10.0), 10.0);
  if (outerDepthMm <= 0) {
    return AIR;
  }

  // 2. Orbits (symmetric around x = ±31, y = -76, z = -22)
  if (ax >= 12 && ax <= 48 && y >= -92 && y <= -38 && z >= -38 && z <= -6) {
    const dEyeSq = (ax - 31) * (ax - 31) + (y + 76) * (y + 76) + (z + 22) * (z + 22);
    if (dEyeSq <= 11.8 * 11.8) {
      if (ellipsoidVal(ax, y, z, 31, -85, -22, 4.4, 2.3, 4.4) <= 1.0) {
        return LENS;
      }
      if (dEyeSq >= 10.6 * 10.6) {
        return BONE_CORTICAL;
      }
      return VITREOUS;
    }
    if (insideCapsule(ax, y, z, 31, -64, -22, 4, -22, -18, 2.3)) {
      return WM;
    }
    const tOrbit = (y + 76) / 36;
    if (tOrbit >= 0.05 && tOrbit <= 1.0) {
      const coneX = 31 - tOrbit * 18;
      const coneZ = -22 + tOrbit * 4;
      const coneR = 14 * (1 - tOrbit * 0.58);
      const dConeSq = (ax - coneX) * (ax - coneX) + (z - coneZ) * (z - coneZ);
      if (dConeSq <= coneR * coneR) {
        if (Math.abs(z - coneZ) < 2.2 && Math.abs(ax - coneX) > coneR * 0.72) {
          return MUSCLE;
        }
        return FAT;
      }
      if (dConeSq <= (coneR + 2.2) * (coneR + 2.2)) {
        return BONE_CORTICAL;
      }
    }
  }

  // 3. Unified Outer Skin & Subcutaneous Fat envelope for Face & Neck below cranial floor
  const floorZ = skullBaseZ(ax, y);
  const isBelowSkullFloor = z < floorZ;

  // Sphenoid / sella air cell immediately beneath pituitary
  if (ellipsoidVal(ax, y, z, 0, -25, -34, 11.5, 10.5, 8.0) <= 1.0) {
    return AIR;
  }

  if (isBelowSkullFloor) {
    // Skull base floor bone (petrous ridge / clivus / orbital roof)
    if (floorZ - z <= 3.5 && rHeadNorm < 0.94) {
      return BONE_CORTICAL;
    }
    // Outer continuous skin & fat envelope of face + neck
    if (outerDepthMm < 2.5) return SKIN;
    if (outerDepthMm < 5.2) return FAT;

    // Nasal cavity & maxillary sinuses
    if (ax < 12 && y >= -92 && y <= -42 && z >= -46 && z <= -14) {
      if (ax < 1.3) return BONE_CORTICAL;
      return AIR;
    }
    if (ax >= 13 && ax <= 29 && y >= -76 && y <= -48 && z >= -52 && z <= -32) {
      return AIR;
    }
    // Naso- & oropharynx airway
    if (ax < 9.5 && y >= -44 && y <= -16 && z >= -128 && z <= -32) {
      if (y >= -44 && y <= -24 && z >= -72 && z <= -54) {
        return MUSCLE;
      }
      return AIR;
    }
    // Tongue & oral musculature
    if (ellipsoidVal(ax, y, z, 0, -55, -66, 20, 22, 13) <= 1.0) {
      return MUSCLE;
    }
    // Mandible arch
    if (z >= -86 && z <= -52 && y >= -84 && y <= -20) {
      const mandDist = Math.abs(Math.hypot(ax * 1.15, (y + 38) * 0.85) - 42);
      if (mandDist < 3.4 && z < -62) return MARROW;
      if (mandDist < 5.4 && z < -60) return BONE_CORTICAL;
    }
    // Cervical spinal canal, cord & vertebral bodies
    if (z < -46) {
      if (ellipsoidVal(ax, y, z, 0, 16, -90, 6.0, 5.5, 50) <= 1.0) return WM;
      if (ellipsoidVal(ax, y, z, 0, 16, -90, 11.2, 10.2, 50) <= 1.0) return CSF;
      if (ellipsoidVal(ax, y, z, 0, -2, -92, 15, 11, 44) <= 1.0) {
        const zMod = (z + 130) % 16;
        if (zMod < 3.0) return CSF;
        if (ellipsoidVal(ax, y, z, 0, -2, -92, 11, 8, 42) <= 1.0) return MARROW;
        return BONE_CORTICAL;
      }
    }
    // Posterior nuchal subcutaneous fat pad vs deep neck/masticator muscles
    if (y > 26 && outerDepthMm < 13.0) {
      return FAT;
    }
    return MUSCLE;
  }

  // 4. Cranial vault shells (scalp -> subcutaneous fat -> outer bone -> marrow diploe -> inner bone)
  if (skullDepthMm < 12.2) {
    if (skullDepthMm < 2.6) return SKIN;
    if (skullDepthMm < 5.6) return FAT;
    if (skullDepthMm < 7.6) return BONE_CORTICAL;
    if (skullDepthMm < 10.4) return MARROW;
    return BONE_CORTICAL;
  }

  // 5. Intracranial space (skullDepthMm >= 12.2 && z >= floorZ)
  // Superior sagittal sinus at dorsal midline
  if (ax < 4.5 && skullDepthMm < 16.5 && z > -10 && y > -45 && y < 78) {
    return BLOOD;
  }

  // Brainstem (Midbrain -> Pons -> Medulla)
  if (ax < 22 && y > -10 && y < 32 && z >= -58 && z <= -8) {
    if (z >= -26 && ellipsoidVal(ax, y, z, 0, 10, -17, 13.5, 11.5, 10) <= 1.0) {
      if (insideCapsule(ax, y, z, 0, 17, -26, 0, 15, -8, 1.8)) return CSF;
      return WM;
    }
    if (z >= -46 && ellipsoidVal(ax, y, z, 0, 7, -35, 17, 14.5, 12.5) <= 1.0) {
      return WM;
    }
    if (ellipsoidVal(ax, y, z, 0, 23, -36, 6.8, 5.2, 9.0) <= 1.0) {
      return CSF;
    }
    if (z < -44 && ellipsoidVal(ax, y, z, 0, 15, -56, 8.5, 7.5, 14) <= 1.0) {
      return WM;
    }
    // Prepontine & ambient CSF cisterns tightly hugging brainstem
    if (z >= -56 && z <= -12 && y >= -4 && y <= 25 && ax < 17) {
      return CSF;
    }
  }

  // Sella turcica & pituitary gland
  if (ellipsoidVal(ax, y, z, 0, -14, -22, 5.5, 5.0, 4.5) <= 1.0) {
    return GM;
  }

  // Posterior fossa / Cerebellum strictly behind petrous/clivus plane (y > 16)
  const tentoriumZ = -6 - Math.max(0, y - 16) * 0.34;
  if (y > 16 && z < tentoriumZ) {
    if (Math.abs(z - tentoriumZ) < 2.0) return CSF;
    const dHemi = ellipsoidVal(ax, y, z, 24, 46, -37, 27, 24, 20);
    const dVermis = ellipsoidVal(ax, y, z, 0, 42, -37, 10, 18, 16);
    if (dHemi <= 1.0 || dVermis <= 1.0) {
      const wVal = sampleCoarseField(noise.warpField, noise.gnx, noise.gny, noise.gnz, ax, y, z);
      const folia = Math.sin(z * 1.15 + wVal * 2.1);
      if (ellipsoidVal(ax, y, z, 18, 40, -37, 12, 11, 9) <= 1.0) return WM;
      return folia > -0.15 ? GM : WM;
    }
    return CSF;
  }

  // Thin subarachnoid CSF rim around cerebral hemispheres & base
  if (skullDepthMm < 14.5 || z - floorZ < 2.5) {
    return CSF;
  }

  // Basal CSF cisterns around sella / interpeduncular fossa
  if (ax < 13 && y >= -24 && y <= 4 && z >= -28 && z <= -12) {
    return CSF;
  }

  // Interhemispheric fissure (midline CSF separation above corpus callosum)
  const aboveCallosum = z > 22 || y < -34 || y > 34;
  if (ax < 1.8 && aboveCallosum) {
    return CSF;
  }

  // Smooth tapered Sylvian fissure capsule (no rectangular box)
  const dSylvSq = distPointToSegmentSq(ax, y, z, 54, -14, -4, 38, 12, 4);
  if (dSylvSq <= 2.3 * 2.3) return CSF;
  if (dSylvSq <= 5.6 * 5.6) return GM;

  // Lateral ventricles (symmetric C-shaped butterfly tubes)
  const inFrontalHorn = insideCapsule(ax, y, z, 7.5, -26, 9, 8.5, -2, 14, 5.6);
  const inBody = insideCapsule(ax, y, z, 8.5, -2, 14, 12.5, 24, 14, 5.4);
  const inAtrium = insideCapsule(ax, y, z, 12.5, 24, 14, 19, 46, 2, 6.0);
  const inTemporalHorn = insideCapsule(ax, y, z, 19, 22, -8, 25, -4, -19, 3.0);
  if ((inFrontalHorn || inBody || inAtrium || inTemporalHorn) && ax > 1.3) {
    return CSF;
  }
  if (ax <= 1.3 && y >= -26 && y <= 16 && z >= 2 && z <= 18) {
    return WM;
  }

  // Third ventricle
  if (ax < 2.1 && y >= -10 && y <= 12 && z >= -8 && z <= 6) {
    return CSF;
  }

  // Corpus callosum arch
  if (ax < 22 && y >= -35 && y <= 33 && z >= 8 && z <= 25) {
    const archTop = 23.5 - 0.011 * y * y;
    const archBot = 16.0 - 0.011 * y * y;
    if (z <= archTop && z >= archBot) return WM;
  }

  // Deep Gray Matter nuclei (Thalamus, Caudate, Lentiform) separated by Internal Capsule (WM)
  if (ellipsoidVal(ax, y, z, 11.5, 7, 3.5, 8.2, 14.2, 9.0) <= 1.0) {
    return DEEP_GM;
  }
  if (ellipsoidVal(ax, y, z, 13.5, -16, 7.5, 4.6, 8.8, 8.0) <= 1.0) {
    return DEEP_GM;
  }
  if (ellipsoidVal(ax, y, z, 26.0, -5, 2.5, 6.2, 14.0, 8.0) <= 1.0) {
    return DEEP_GM;
  }

  // Hippocampus in medial temporal lobe
  if (insideCapsule(ax, y, z, 22, -4, -20, 20, 22, -16, 4.4)) {
    return GM;
  }

  // Organic cortical ribbon + deep ridged sulcal CSF folding
  const sulc = sampleCoarseField(noise.sulcusField, noise.gnx, noise.gny, noise.gnz, ax, y, z);
  const sulcDepth = Math.pow(sulc, 2.1) * 13.5;
  const effectiveDepth = skullDepthMm - sulcDepth;
  if (effectiveDepth < 14.5) return CSF;
  if (effectiveDepth < 18.8) return GM;

  return WM;
}

export function buildBrainPhantom({ voxelMm = 1.2, seed = 1337, onProgress } = {}) {
  const step = Math.max(0.6, Number(voxelMm) || 1.2);
  const nx = Math.round((PHANTOM_BOUNDS.maxX - PHANTOM_BOUNDS.minX) / step);
  const ny = Math.round((PHANTOM_BOUNDS.maxY - PHANTOM_BOUNDS.minY) / step);
  const nz = Math.round((PHANTOM_BOUNDS.maxZ - PHANTOM_BOUNDS.minZ) / step);
  const labels = new Uint8Array(nx * ny * nz);

  const noise = buildCoarseNoiseFields(seed);
  const originLps = [PHANTOM_BOUNDS.minX, PHANTOM_BOUNDS.minY, PHANTOM_BOUNDS.minZ];
  const progressInterval = Math.max(1, Math.floor(nz / 16));

  for (let iz = 0; iz < nz; iz++) {
    const z = originLps[2] + (iz + 0.5) * step;
    const zBase = iz * nx * ny;
    for (let iy = 0; iy < ny; iy++) {
      const y = originLps[1] + (iy + 0.5) * step;
      const rowBase = zBase + iy * nx;
      for (let ix = 0; ix < nx; ix++) {
        const x = originLps[0] + (ix + 0.5) * step;
        labels[rowBase + ix] = classifyVoxelLps(x, y, z, noise);
      }
    }
    if (onProgress && ((iz + 1) % progressInterval === 0 || iz === nz - 1)) {
      onProgress((iz + 1) / nz);
    }
  }

  return {
    labels,
    dims: [nx, ny, nz],
    voxelMm: step,
    originLps,
    bounds: { ...PHANTOM_BOUNDS },
    seed,
  };
}

export function labelAtLps(phantom, x, y, z) {
  if (!phantom) return TISSUE_IDS.AIR;
  const [nx, ny, nz] = phantom.dims;
  const [ox, oy, oz] = phantom.originLps;
  const inv = 1 / phantom.voxelMm;
  const ix = Math.floor((x - ox) * inv);
  const iy = Math.floor((y - oy) * inv);
  const iz = Math.floor((z - oz) * inv);
  if (ix < 0 || ix >= nx || iy < 0 || iy >= ny || iz < 0 || iz >= nz) {
    return TISSUE_IDS.AIR;
  }
  return phantom.labels[ix + iy * nx + iz * nx * ny];
}

// Fast trilinear interpolation over a float signal LUT (partial-volume smooth tissue borders)
export function samplePhantomSignalTrilinear(phantom, lut, x, y, z) {
  const [nx, ny, nz] = phantom.dims;
  const [ox, oy, oz] = phantom.originLps;
  const inv = 1 / phantom.voxelMm;
  const fx = (x - ox) * inv - 0.5;
  const fy = (y - oy) * inv - 0.5;
  const fz = (z - oz) * inv - 0.5;
  if (fx < 0 || fx >= nx - 1 || fy < 0 || fy >= ny - 1 || fz < 0 || fz >= nz - 1) {
    return 0;
  }
  const i0 = fx | 0;
  const j0 = fy | 0;
  const k0 = fz | 0;
  const tx = fx - i0;
  const ty = fy - j0;
  const tz = fz - k0;

  const sZ = nx * ny;
  const b = i0 + j0 * nx + k0 * sZ;
  const lbl = phantom.labels;

  const s000 = lut[lbl[b]];
  const s100 = lut[lbl[b + 1]];
  const s010 = lut[lbl[b + nx]];
  const s110 = lut[lbl[b + nx + 1]];
  const s001 = lut[lbl[b + sZ]];
  const s101 = lut[lbl[b + sZ + 1]];
  const s011 = lut[lbl[b + sZ + nx]];
  const s111 = lut[lbl[b + sZ + nx + 1]];

  const c00 = s000 + (s100 - s000) * tx;
  const c10 = s010 + (s110 - s010) * tx;
  const c01 = s001 + (s101 - s001) * tx;
  const c11 = s011 + (s111 - s011) * tx;
  const c0 = c00 + (c10 - c00) * ty;
  const c1 = c01 + (c11 - c01) * ty;
  return c0 + (c1 - c0) * tz;
}

export function countPhantomTissuesBySide(phantom) {
  const [nx, ny, nz] = phantom.dims;
  const left = new Uint32Array(16);
  const right = new Uint32Array(16);
  const midX = nx * 0.5;
  const lbl = phantom.labels;
  for (let iz = 0; iz < nz; iz++) {
    const zBase = iz * nx * ny;
    for (let iy = 0; iy < ny; iy++) {
      const row = zBase + iy * nx;
      for (let ix = 0; ix < nx; ix++) {
        const id = lbl[row + ix];
        if (ix >= midX) left[id] += 1;
        else right[id] += 1;
      }
    }
  }
  return { left, right };
}

export function parseBrainPhantomBuffer(arrayBuffer, { source = 'real_chris' } = {}) {
  const dv = new DataView(arrayBuffer);
  if (arrayBuffer.byteLength < 28) {
    throw new Error('Phantom buffer too short');
  }
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'RMPH') {
    throw new Error(`Invalid phantom magic: ${magic}`);
  }
  const nx = dv.getUint16(4, true);
  const ny = dv.getUint16(6, true);
  const nz = dv.getUint16(8, true);
  const voxelMm = dv.getFloat32(12, true);
  const ox = dv.getFloat32(16, true);
  const oy = dv.getFloat32(20, true);
  const oz = dv.getFloat32(24, true);

  const expected = 28 + nx * ny * nz;
  if (arrayBuffer.byteLength < expected) {
    throw new Error(`Truncated phantom payload: ${arrayBuffer.byteLength} < ${expected}`);
  }

  const labels = new Uint8Array(arrayBuffer, 28, nx * ny * nz);
  return {
    labels,
    dims: [nx, ny, nz],
    voxelMm,
    originLps: [ox, oy, oz],
    bounds: {
      minX: ox,
      maxX: ox + nx * voxelMm,
      minY: oy,
      maxY: oy + ny * voxelMm,
      minZ: oz,
      maxZ: oz + nz * voxelMm,
    },
    source,
  };
}

export async function loadBrainPhantomFromUrl(url, { onProgress } = {}) {
  if (typeof fetch !== 'function' || typeof DecompressionStream !== 'function') {
    throw new Error('Browser fetch/DecompressionStream unavailable');
  }
  onProgress?.(0.15);
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to fetch phantom (${resp.status})`);
  }
  onProgress?.(0.45);
  const ds = new DecompressionStream('gzip');
  const decompressedStream = resp.body.pipeThrough(ds);
  const buf = await new Response(decompressedStream).arrayBuffer();
  onProgress?.(0.9);
  const phantom = parseBrainPhantomBuffer(buf, { source: 'real_chris' });
  onProgress?.(1.0);
  return phantom;
}

