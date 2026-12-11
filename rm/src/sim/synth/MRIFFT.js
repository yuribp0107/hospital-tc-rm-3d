// MRIFFT.js — Iterative in-place Radix-2 Cooley-Tukey 1D & 2D FFT on Float32Array

export function isPowerOfTwo(n) {
  return Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;
}

export function fft1D(re, im, inverse = false) {
  const n = re.length;
  if (!isPowerOfTwo(n)) {
    throw new Error(`fft1D requires power-of-2 length, got ${n}`);
  }
  if (n <= 1) return;

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = (sign * 2 * Math.PI) / len;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);

    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const even = i + j;
        const odd = even + half;
        const tRe = re[odd] * wRe - im[odd] * wIm;
        const tIm = re[odd] * wIm + im[odd] * wRe;

        re[odd] = re[even] - tRe;
        im[odd] = im[even] - tIm;
        re[even] += tRe;
        im[even] += tIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }

  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

export function fft2D(re, im, size, inverse = false) {
  if (!isPowerOfTwo(size)) {
    throw new Error(`fft2D requires power-of-2 size, got ${size}`);
  }
  const bufRe = new Float32Array(size);
  const bufIm = new Float32Array(size);

  // Transform rows
  for (let y = 0; y < size; y++) {
    const offset = y * size;
    for (let x = 0; x < size; x++) {
      bufRe[x] = re[offset + x];
      bufIm[x] = im[offset + x];
    }
    fft1D(bufRe, bufIm, inverse);
    for (let x = 0; x < size; x++) {
      re[offset + x] = bufRe[x];
      im[offset + x] = bufIm[x];
    }
  }

  // Transform columns
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      const idx = y * size + x;
      bufRe[y] = re[idx];
      bufIm[y] = im[idx];
    }
    fft1D(bufRe, bufIm, inverse);
    for (let y = 0; y < size; y++) {
      const idx = y * size + x;
      re[idx] = bufRe[y];
      im[idx] = bufIm[y];
    }
  }
}

// Quadrant swap for even-sized square grids (is its own inverse)
export function fftShift2D(re, im, size) {
  const half = size >> 1;
  for (let y = 0; y < half; y++) {
    const y2 = y + half;
    const row1 = y * size;
    const row2 = y2 * size;
    for (let x = 0; x < half; x++) {
      const x2 = x + half;

      // Swap Q1 (top-left) <-> Q4 (bottom-right)
      let a = row1 + x;
      let b = row2 + x2;
      let tr = re[a];
      re[a] = re[b];
      re[b] = tr;
      let ti = im[a];
      im[a] = im[b];
      im[b] = ti;

      // Swap Q2 (top-right) <-> Q3 (bottom-left)
      a = row1 + x2;
      b = row2 + x;
      tr = re[a];
      re[a] = re[b];
      re[b] = tr;
      ti = im[a];
      im[a] = im[b];
      im[b] = ti;
    }
  }
}
