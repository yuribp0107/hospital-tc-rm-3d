// MRIPlannerRenderer.js — Planificador Triplanar RM 3.0T nativo, offline y sincronizado en 3D (inspirado en planificador-rm-v3)

const CUSTOM_PLANE_IMAGES = { SAG: null, COR: null, AX: null };

export function setCustomMRIPlaneImage(plane, img) {
  const key = String(plane || '').toUpperCase();
  if (key === 'SAG' || key === 'COR' || key === 'AX') {
    CUSTOM_PLANE_IMAGES[key] = img || null;
  }
}

export const MRI_PLAN_CASES = [
  {
    id: 'plan_01',
    index: 1,
    title: 'Cerebro Axial Estándar (Línea AC-PC)',
    urgency: 'Control Ambulatorio',
    patient: 'Roberto Gómez, 64 años',
    note: 'Cefalea crónica y sospecha de microangiopatía. Alinear bloque axial paralelo a la línea bicomisural (AC-PC) cubriendo desde fosa posterior hasta vértice.',
    targetHint: 'Paralelo a línea AC-PC (+12° Sag), 0° Cor · Fase R↔L · 24 cortes de 5.0 mm (gap 1.0 mm)',
    planeMode: 'AXIAL',
    targetSagAngleDeg: 12,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 220,
    fovYMm: 195,
    slicesCount: 24,
    sliceMm: 5.0,
    sliceGapMm: 1.0,
    sequenceType: 'FLAIR',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'acpc',
  },
  {
    id: 'plan_02',
    index: 2,
    title: 'Epilepsia: Coronal Oblicuo de Hipocampos',
    urgency: 'Estudio Especializado',
    patient: 'Camila Rojas, 24 años',
    note: 'Epilepsia focal refractaria; descartar esclerosis mesial temporal. Planificar bloque coronal fino perpendicular al eje largo del hipocampo.',
    targetHint: 'Perpendicular a hipocampo (-28° Sag), 0° Ax · Fase R↔L · 24 cortes de 3.0 mm (gap 0.3 mm)',
    planeMode: 'CORONAL',
    targetSagAngleDeg: -28,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.51, z: 0.58 },
    fovXMm: 190,
    fovYMm: 180,
    slicesCount: 24,
    sliceMm: 3.0,
    sliceGapMm: 0.3,
    sequenceType: 'STIR',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'hippocampus',
  },
  {
    id: 'plan_03',
    index: 3,
    title: 'Sagital Estricto de Línea Media y Acueducto',
    urgency: 'Control Pediátrico',
    patient: 'Martín Soto, 9 años',
    note: 'Estudio de fosa posterior y cuerpo calloso. Alinear bloque sagital estrictamente paralelo a la hoz cerebral cubriendo ambos hemisferios.',
    targetHint: 'Paralelo a hoz cerebral (0° Cor y Ax) · Fase A↔P · 21 cortes de 4.0 mm (gap 0.5 mm)',
    planeMode: 'SAGITTAL',
    targetSagAngleDeg: 0,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 210,
    fovYMm: 200,
    slicesCount: 21,
    sliceMm: 4.0,
    sliceGapMm: 0.5,
    sequenceType: 'T1 SE',
    recommendedPhaseAxis: 'AP',
    landmarkType: 'midline',
  },
  {
    id: 'plan_04',
    index: 4,
    title: 'Silla Turca e Hipófisis Alta Resolución',
    urgency: 'Endocrinología RM 3.0T',
    patient: 'Valentina Muñoz, 36 años',
    note: 'Sospecha de microadenoma hipofisario. Usar FOV reducido, cortes finos de 2.0 mm y angular paralelo al tallo hipofisario sobre silla turca.',
    targetHint: 'Paralelo a tallo hipofisario (-10° Sag) · Fase R↔L · 15 cortes de 2.0 mm (gap 0.2 mm)',
    planeMode: 'CORONAL',
    targetSagAngleDeg: -10,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.46, z: 0.62 },
    fovXMm: 160,
    fovYMm: 160,
    slicesCount: 15,
    sliceMm: 2.0,
    sliceGapMm: 0.2,
    sequenceType: 'T1 SE',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'sella',
  },
  {
    id: 'plan_05',
    index: 5,
    title: 'Conductos Auditivos Internos (CAI)',
    urgency: 'Otorrinolaringología',
    patient: 'Héctor Valdés, 58 años',
    note: 'Hipoacusia neurosensorial asimétrica. Planificar cortes finos contiguos (1.0 mm, gap 0) centrados sobre ambos peñascos y conductos auditivos.',
    targetHint: 'Paralelo a CAI (-6° Sag), 0° Cor · Fase R↔L · 28 cortes de 1.0 mm (gap 0.0 mm)',
    planeMode: 'AXIAL',
    targetSagAngleDeg: -6,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.52, z: 0.66 },
    fovXMm: 180,
    fovYMm: 165,
    slicesCount: 28,
    sliceMm: 1.0,
    sliceGapMm: 0.0,
    sequenceType: 'T2 TSE',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'iac',
  },
  {
    id: 'plan_06',
    index: 6,
    title: 'Código ACV Hiperagudo (Alta Velocidad)',
    urgency: 'Urgencia Neurológica',
    patient: 'Elena Contreras, 72 años',
    note: 'Déficit motor agudo con tiempo acotado de exploración. Cobertura cerebral completa sobre AC-PC (+12° Sag) con matriz óptima y sin aliasing.',
    targetHint: 'Axial AC-PC (+12° Sag), 0° Cor · Fase R↔L · 24 cortes de 5.0 mm (gap 1.0 mm)',
    planeMode: 'AXIAL',
    targetSagAngleDeg: 12,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.5, z: 0.5 },
    fovXMm: 220,
    fovYMm: 200,
    slicesCount: 24,
    sliceMm: 5.0,
    sliceGapMm: 1.0,
    sequenceType: 'FLAIR',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'acpc',
  },
  {
    id: 'plan_07',
    index: 7,
    title: 'Órbitas y Nervios Ópticos Focalizado',
    urgency: 'Neuro-Oftalmología',
    patient: 'Diego Paredes, 31 años',
    note: 'Sospecha de neuritis óptica. Centrar el bloque anteriormente sobre globos oculares y quiasma siguiendo la inclinación del nervio óptico (-8° Sag).',
    targetHint: 'Paralelo a nervio óptico (-8° Sag), 0° Cor · Fase R↔L · 18 cortes de 2.6 mm (gap 0.3 mm)',
    planeMode: 'AXIAL',
    targetSagAngleDeg: -8,
    targetCorAngleDeg: 0,
    targetAxAngleDeg: 0,
    targetCenter: { x: 0.5, y: 0.38, z: 0.61 },
    fovXMm: 180,
    fovYMm: 175,
    slicesCount: 18,
    sliceMm: 2.6,
    sliceGapMm: 0.3,
    sequenceType: 'STIR',
    recommendedPhaseAxis: 'RL',
    landmarkType: 'orbit',
  },
];

export function createInitialMRIPlanState(planCase) {
  const c = planCase || MRI_PLAN_CASES[0];
  return {
    caseId: c.id,
    planeMode: c.planeMode || 'AXIAL',
    sagAngleDeg: 0,
    corAngleDeg: 0,
    axAngleDeg: 0,
    centerX: 0.5,
    centerY: 0.5,
    centerZ: 0.5,
    fovXMm: 220,
    fovYMm: 200,
    slicesCount: 20,
    sliceMm: 4.0,
    sliceGapMm: 0.8,
    sequenceType: c.sequenceType || 'FLAIR',
    phaseAxis: c.recommendedPhaseAxis || 'RL',
    showLandmarks: false,
  };
}

export function computeCoverageMm(state) {
  const n = Math.max(1, Number(state?.slicesCount) || 20);
  const thick = Math.max(0.5, Number(state?.sliceMm) || 4.0);
  const gap = Math.max(0, Number(state?.sliceGapMm) ?? 0.8);
  return Math.round(n * thick + Math.max(0, n - 1) * gap);
}

/**
 * Mapea los ejes 2D (cx, cy) y ángulos en cada vista localizadora:
 * - SAG (L->R normalizado): horiz = centerY (A..P), vert = centerZ (S..I), rot = sagAngleDeg
 * - COR (L->R normalizado): horiz = centerX (R..L), vert = centerZ (S..I), rot = corAngleDeg
 * - AX  (L->R normalizado): horiz = centerX (R..L), vert = centerY (A..P), rot = axAngleDeg
 */
export function getPlaneBoxGeometry(canvas, plane, state) {
  const W = canvas.width;
  const H = canvas.height;
  const mmPerPx = 260 / W; // campo total visualizado ~260 mm
  const pxPerMm = W / 260;

  let hNorm = 0.5;
  let vNorm = 0.5;
  let angleDeg = 0;
  let isInPlane = false;

  if (plane === 'SAG') {
    hNorm = state.centerY ?? 0.5;
    vNorm = state.centerZ ?? 0.5;
    angleDeg = state.sagAngleDeg || 0;
    isInPlane = state.planeMode === 'SAGITTAL';
  } else if (plane === 'COR') {
    hNorm = state.centerX ?? 0.5;
    vNorm = state.centerZ ?? 0.5;
    angleDeg = state.corAngleDeg || 0;
    isInPlane = state.planeMode === 'CORONAL';
  } else {
    hNorm = state.centerX ?? 0.5;
    vNorm = state.centerY ?? 0.5;
    angleDeg = state.axAngleDeg || 0;
    isInPlane = state.planeMode === 'AXIAL';
  }

  const cx = hNorm * W;
  const cy = vNorm * H;
  const fovX = Number(state.fovXMm) || 220;
  const fovY = Number(state.fovYMm) || 200;
  const covMm = computeCoverageMm(state);
  const phaseIsHoriz = state.phaseAxis === 'RL' ? (plane !== 'SAG') : (plane === 'SAG');

  let boxW = 140;
  let boxH = 80;

  if (isInPlane) {
    if (plane === 'AX') {
      boxW = (state.phaseAxis === 'RL' ? fovY : fovX) * pxPerMm;
      boxH = (state.phaseAxis === 'RL' ? fovX : fovY) * pxPerMm;
    } else if (plane === 'COR') {
      boxW = (state.phaseAxis === 'RL' ? fovY : fovX) * pxPerMm;
      boxH = (state.phaseAxis === 'RL' ? fovX : fovY) * pxPerMm;
    } else {
      boxW = (state.phaseAxis === 'AP' ? fovY : fovX) * pxPerMm;
      boxH = (state.phaseAxis === 'AP' ? fovX : fovY) * pxPerMm;
    }
  } else if (state.planeMode === 'SAGITTAL') {
    // Bloque vertical (ancho = cobertura R-L, alto = FOV cráneo-caudal / A-P)
    boxW = Math.max(24, covMm * pxPerMm);
    boxH = Math.max(60, fovX * pxPerMm);
  } else {
    // AXIAL sobre SAG/COR, o CORONAL sobre SAG/AX -> pila horizontal con grosor = coverageMm
    const spanMm = phaseIsHoriz ? fovY : fovX;
    boxW = Math.max(64, spanMm * pxPerMm);
    boxH = Math.max(20, covMm * pxPerMm);
  }

  const angleRad = (-angleDeg * Math.PI) / 180;
  const toWorld = (lx, ly) => {
    const c = Math.cos(angleRad);
    const s = Math.sin(angleRad);
    return { x: cx + lx * c - ly * s, y: cy + lx * s + ly * c };
  };

  return {
    W,
    H,
    mmPerPx,
    pxPerMm,
    cx,
    cy,
    w: boxW,
    h: boxH,
    halfW: boxW * 0.5,
    halfH: boxH * 0.5,
    angleRad,
    isInPlane,
    rotateHandle: toWorld(0, -boxH * 0.5 - 16),
  };
}

function drawProceduralBrain(ctx, W, H, plane, planCase, showLandmarks) {
  const cx = W * 0.5;
  const cy = H * 0.5;
  ctx.save();

  if (plane === 'SAG') {
    // Contorno craneal sagital (A = izquierda, P = derecha)
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(cx + 6, cy - 10, W * 0.34, H * 0.30, 0.06, 0, Math.PI * 2);
    ctx.fill();

    // Base cráneo / cara / órbita anterior izquierda
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(cx - W * 0.33, cy + H * 0.06, W * 0.22, H * 0.24);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(cx - W * 0.20, cy + H * 0.10, W * 0.055, 0, Math.PI * 2); // órbita
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(cx - W * 0.21, cy + H * 0.10, W * 0.032, 0, Math.PI * 2); // globo ocular T2
    ctx.fill();

    // Parénquima cerebral + corteza
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(cx + 8, cy - 10, W * 0.32, H * 0.28, 0.06, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(cx + 8, cy - 10, W * 0.295, H * 0.255, 0.06, 0, Math.PI * 2);
    ctx.fill();

    // Cuerpo calloso brillante
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx + 4, cy + 4, W * 0.13, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();

    // Tronco encefálico + puente + bulbo + cerebelo
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.roundRect(cx - W * 0.02, cy + H * 0.06, W * 0.09, H * 0.28, 8);
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(cx + W * 0.17, cy + H * 0.16, W * 0.11, H * 0.095, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Silla turca / hipófisis & AC-PC
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(cx - W * 0.05, cy + H * 0.10, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (plane === 'COR') {
    // Cráneo coronal
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 6, W * 0.31, H * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 6, W * 0.285, H * 0.315, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hoz cerebral y fisura interhemisférica
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - H * 0.34);
    ctx.lineTo(cx, cy + H * 0.04);
    ctx.stroke();

    // Ventrículos laterales en mariposa
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(cx - 12, cy - 8, 8, 15, -0.28, 0, Math.PI * 2);
    ctx.ellipse(cx + 12, cy - 8, 8, 15, 0.28, 0, Math.PI * 2);
    ctx.fill();

    // Hipocampos y peñascos/CAI
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.ellipse(cx - 28, cy + H * 0.10, 12, 8, 0.2, 0, Math.PI * 2);
    ctx.ellipse(cx + 28, cy + H * 0.10, 12, 8, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Cráneo axial (A = arriba, P = abajo, R = izq, L = der)
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(cx, cy, W * 0.30, H * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Globos oculares anteriores
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(cx - W * 0.10, cy - H * 0.32, W * 0.042, 0, Math.PI * 2);
    ctx.arc(cx + W * 0.10, cy - H * 0.32, W * 0.042, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, W * 0.27, H * 0.33, 0, 0, Math.PI * 2);
    ctx.fill();

    // Línea media (hoz)
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx, cy - H * 0.30);
    ctx.lineTo(cx, cy + H * 0.34);
    ctx.stroke();

    // Ventrículos laterales en X
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(cx - 10, cy - 10, 6, 18, 0.35, 0, Math.PI * 2);
    ctx.ellipse(cx + 10, cy - 10, 6, 18, -0.35, 0, Math.PI * 2);
    ctx.ellipse(cx - 10, cy + 18, 5, 14, -0.35, 0, Math.PI * 2);
    ctx.ellipse(cx + 10, cy + 18, 5, 14, 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // Referencias anatómicas guía opcionales (específicas del caso clínico)
  if (showLandmarks) {
    ctx.strokeStyle = '#22d3ee';
    ctx.fillStyle = '#22d3ee';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    const lt = planCase?.landmarkType || 'acpc';
    if (plane === 'SAG') {
      const angRad = -((planCase?.targetSagAngleDeg || 0) * Math.PI) / 180;
      const gx = (planCase?.targetCenter?.y ?? 0.5) * W;
      const gy = (planCase?.targetCenter?.z ?? 0.5) * H;
      ctx.beginPath();
      ctx.moveTo(gx - Math.cos(angRad) * 72, gy - Math.sin(angRad) * 72);
      ctx.lineTo(gx + Math.cos(angRad) * 72, gy + Math.sin(angRad) * 72);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = 'bold 9.5px monospace';
      const lbl = lt === 'hippocampus' ? 'Eje Hipocampo' : lt === 'sella' ? 'Silla Turca' : lt === 'orbit' ? 'Nervio Óptico' : lt === 'iac' ? 'Peñasco/CAI' : 'Línea AC-PC';
      ctx.fillText(lbl, Math.max(8, gx - 34), Math.max(26, gy - 8));
    } else if (plane === 'COR' || plane === 'AX') {
      const gx = (planCase?.targetCenter?.x ?? 0.5) * W;
      const gy = (plane === 'COR' ? (planCase?.targetCenter?.z ?? 0.5) : (planCase?.targetCenter?.y ?? 0.5)) * H;
      ctx.beginPath();
      ctx.arc(gx, gy, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  ctx.restore();
}

export function renderTriplanarLocalizer(canvas, plane, planCase, state, opts = {}) {
  if (!canvas || !state) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const geom = getPlaneBoxGeometry(canvas, plane, state);

  ctx.fillStyle = '#040812';
  ctx.fillRect(0, 0, W, H);

  // Grilla sutil tipo consola RM
  ctx.strokeStyle = 'rgba(129, 140, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 28) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y < H; y += 28) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }

  const custom = CUSTOM_PLANE_IMAGES[plane];
  if (custom) {
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.drawImage(custom, 14, 18, W - 28, H - 36);
    ctx.restore();
  } else {
    drawProceduralBrain(ctx, W, H, plane, planCase, !!state.showLandmarks);
  }

  // Etiquetas de orientación anatómica (A/P/S/I/R/L)
  ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
  ctx.font = 'bold 10px monospace';
  if (plane === 'SAG') {
    ctx.fillText('S', W * 0.5 - 3, 28);
    ctx.fillText('I', W * 0.5 - 2, H - 22);
    ctx.fillText('A', 8, H * 0.5);
    ctx.fillText('P', W - 16, H * 0.5);
  } else if (plane === 'COR') {
    ctx.fillText('S', W * 0.5 - 3, 28);
    ctx.fillText('I', W * 0.5 - 2, H - 22);
    ctx.fillText('R', 8, H * 0.5);
    ctx.fillText('L', W - 16, H * 0.5);
  } else {
    ctx.fillText('A', W * 0.5 - 3, 28);
    ctx.fillText('P', W * 0.5 - 3, H - 22);
    ctx.fillText('R', 8, H * 0.5);
    ctx.fillText('L', W - 16, H * 0.5);
  }

  // Bloque de cortes sincronizado en 3D
  ctx.save();
  ctx.translate(geom.cx, geom.cy);
  ctx.rotate(geom.angleRad);

  const rx = -geom.halfW;
  const ry = -geom.halfH;
  ctx.fillStyle = geom.isInPlane ? 'rgba(56, 189, 248, 0.10)' : 'rgba(250, 204, 21, 0.12)';
  ctx.fillRect(rx, ry, geom.w, geom.h);

  // Líneas de cortes individuales cuando se observa de canto
  if (!geom.isInPlane) {
    const nSlices = Math.min(28, Math.max(4, Number(state.slicesCount) || 20));
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
    ctx.lineWidth = 0.9;
    const isVertStack = state.planeMode === 'SAGITTAL';
    for (let i = 0; i < nSlices; i++) {
      const f = nSlices === 1 ? 0.5 : i / (nSlices - 1);
      ctx.beginPath();
      if (isVertStack) {
        const lx = rx + f * geom.w;
        ctx.moveTo(lx, ry); ctx.lineTo(lx, ry + geom.h);
      } else {
        const ly = ry + f * geom.h;
        ctx.moveTo(rx, ly); ctx.lineTo(rx + geom.w, ly);
      }
      ctx.stroke();
    }
  } else {
    // Indicador de dirección de fase en el plano de adquisición
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    if ((state.phaseAxis === 'RL' && plane !== 'SAG') || (state.phaseAxis === 'AP' && plane === 'SAG')) {
      ctx.moveTo(-geom.halfW + 6, 0); ctx.lineTo(geom.halfW - 6, 0);
    } else {
      ctx.moveTo(0, -geom.halfH + 6); ctx.lineTo(0, geom.halfH - 6);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  ctx.strokeRect(rx, ry, geom.w, geom.h);

  // Tallo + manilla de rotación superior
  ctx.beginPath();
  ctx.moveTo(0, ry);
  ctx.lineTo(0, ry - 16);
  ctx.stroke();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(0, ry - 16, 4.8, 0, Math.PI * 2);
  ctx.fill();

  // Cruz central de arrastre
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-6, 0); ctx.lineTo(6, 0);
  ctx.moveTo(0, -6); ctx.lineTo(0, 6);
  ctx.stroke();
  ctx.restore();

  // Línea cruzada sincronizada cuando el usuario pasa el puntero por cualquier vista
  const sync = opts?.syncNorm;
  if (sync && Number.isFinite(sync.x) && Number.isFinite(sync.y) && Number.isFinite(sync.z)) {
    const sx = (plane === 'SAG' ? sync.y : sync.x) * W;
    const sy = (plane === 'AX' ? sync.y : sync.z) * H;
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, sy); ctx.lineTo(W, sy);
    ctx.moveTo(sx, 20); ctx.lineTo(sx, H - 18);
    ctx.stroke();
    ctx.restore();
  }

  // Header & Footer
  ctx.fillStyle = 'rgba(4, 7, 18, 0.86)';
  ctx.fillRect(0, 0, W, 19);
  ctx.fillStyle = geom.isInPlane ? '#f472b6' : '#38bdf8';
  ctx.font = 'bold 10px monospace';
  const planeLabel = plane === 'SAG' ? 'SAGITAL' : plane === 'COR' ? 'CORONAL' : 'AXIAL';
  ctx.fillText(geom.isInPlane ? `${planeLabel} (PLANO ACTIVO)` : planeLabel, 7, 13);

  const angVal = plane === 'SAG' ? (state.sagAngleDeg || 0) : plane === 'COR' ? (state.corAngleDeg || 0) : (state.axAngleDeg || 0);
  ctx.fillStyle = '#facc15';
  ctx.textAlign = 'right';
  ctx.fillText(`${angVal >= 0 ? '+' : ''}${Math.round(angVal)}°`, W - 7, 13);
  ctx.textAlign = 'left';

  ctx.fillStyle = 'rgba(4, 7, 18, 0.88)';
  ctx.fillRect(0, H - 18, W, 18);
  const aliasWarn = Number(state.fovYMm) < 155;
  ctx.fillStyle = aliasWarn ? '#fbbf24' : '#cbd5e1';
  ctx.font = 'bold 9.5px monospace';
  ctx.fillText(
    aliasWarn
      ? `⚠️ FOV Fase ${state.fovYMm}mm (riesgo aliasing)`
      : `${state.sequenceType} · ${state.slicesCount}c · Cob ${computeCoverageMm(state)}mm`,
    7,
    H - 5
  );
}

export function hitTestMRIPlane(canvas, plane, px, py, state) {
  if (!canvas || !state) return null;
  const geom = getPlaneBoxGeometry(canvas, plane, state);
  if (Math.hypot(px - geom.rotateHandle.x, py - geom.rotateHandle.y) <= 13) return 'rotate';
  const dx = px - geom.cx;
  const dy = py - geom.cy;
  const c = Math.cos(-geom.angleRad);
  const s = Math.sin(-geom.angleRad);
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  if (Math.abs(lx) <= geom.halfW + 6 && Math.abs(ly) <= geom.halfH + 6) return 'move';
  return null;
}

export function getPlaneHoverNorm(canvas, plane, px, py, state) {
  if (!canvas || !state) return null;
  const h = Math.max(0.05, Math.min(0.95, px / canvas.width));
  const v = Math.max(0.08, Math.min(0.92, py / canvas.height));
  if (plane === 'SAG') return { x: state.centerX ?? 0.5, y: h, z: v };
  if (plane === 'COR') return { x: h, y: state.centerY ?? 0.5, z: v };
  return { x: h, y: v, z: state.centerZ ?? 0.5 };
}

export function applyMRIPlaneDrag(plane, part, px, py, dragStart, canvas, state) {
  const geom = getPlaneBoxGeometry(canvas, plane, state);
  if (part === 'rotate') {
    const ang = Math.atan2(py - geom.cy, px - geom.cx);
    const deg = Math.max(-45, Math.min(45, Math.round(-((ang + Math.PI / 2) * 180) / Math.PI)));
    if (plane === 'SAG') return { sagAngleDeg: deg };
    if (plane === 'COR') return { corAngleDeg: deg };
    return { axAngleDeg: deg };
  }
  if (part === 'move' && dragStart) {
    const dh = (px - dragStart.px) / canvas.width;
    const dv = (py - dragStart.py) / canvas.height;
    const clampN = (v) => Math.max(0.22, Math.min(0.78, Math.round(v * 100) / 100));
    if (plane === 'SAG') {
      return { centerY: clampN((dragStart.centerY ?? 0.5) + dh), centerZ: clampN((dragStart.centerZ ?? 0.5) + dv) };
    }
    if (plane === 'COR') {
      return { centerX: clampN((dragStart.centerX ?? 0.5) + dh), centerZ: clampN((dragStart.centerZ ?? 0.5) + dv) };
    }
    return { centerX: clampN((dragStart.centerX ?? 0.5) + dh), centerY: clampN((dragStart.centerY ?? 0.5) + dv) };
  }
  return null;
}

export function evaluateMRIPlanning(planCase, state) {
  const c = planCase || MRI_PLAN_CASES[0];
  const s = state || createInitialMRIPlanState(c);
  const items = [];
  let score = 0;

  // 1. Plano de adquisición (150 pts)
  const planeOk = s.planeMode === c.planeMode;
  score += planeOk ? 150 : 30;
  items.push({
    label: 'Plano Anatómico Principal',
    ok: planeOk,
    detail: planeOk
      ? `Plano correcto (${c.planeMode}).`
      : `Seleccionaste ${s.planeMode}; el protocolo clínico requiere plano ${c.planeMode}.`,
  });

  // 2. Angulación anatómica (300 pts)
  const dSag = Math.abs((s.sagAngleDeg || 0) - c.targetSagAngleDeg);
  const dCor = Math.abs((s.corAngleDeg || 0) - c.targetCorAngleDeg);
  const dAx = Math.abs((s.axAngleDeg || 0) - c.targetAxAngleDeg);
  const angErr = dSag + (dCor + dAx) * 0.7;
  const angOk = dSag <= 5 && dCor <= 5 && dAx <= 5;
  const angScore = angOk ? 300 : Math.max(40, Math.round(300 - angErr * 10));
  score += angScore;
  items.push({
    label: 'Angulación Anatómica Triplanar',
    ok: angOk,
    detail: angOk
      ? `Inclinación óptima (Sag ${s.sagAngleDeg}° / Cor ${s.corAngleDeg}° / Ax ${s.axAngleDeg}°).`
      : `Desviación angular (Sag ${s.sagAngleDeg}° vs ${c.targetSagAngleDeg}°, Cor ${s.corAngleDeg}° vs ${c.targetCorAngleDeg}°).`,
  });

  // 3. Centrado 3D del bloque (200 pts)
  const dc = Math.hypot(
    (s.centerX - c.targetCenter.x) * 240,
    (s.centerY - c.targetCenter.y) * 240,
    (s.centerZ - c.targetCenter.z) * 240
  );
  const ctrOk = dc <= 16;
  const ctrScore = ctrOk ? 200 : Math.max(30, Math.round(200 - (dc - 16) * 4));
  score += ctrScore;
  items.push({
    label: 'Centrado Triplanar del Bloque',
    ok: ctrOk,
    detail: ctrOk
      ? `Bloque centrado sobre el órgano objetivo (Δ=${Math.round(dc)} mm).`
      : `Bloque desplazado ${Math.round(dc)} mm respecto a la estructura anatómica.`,
  });

  // 4. FOV Fase / Aliasing y Dirección de Fase (175 pts)
  const aliasingRisk = Number(s.fovYMm) < c.fovYMm - 25;
  const phaseOk = s.phaseAxis === c.recommendedPhaseAxis;
  const fovScore = (phaseOk ? 90 : 35) + (!aliasingRisk ? 85 : 20);
  score += fovScore;
  items.push({
    label: 'FOV y Dirección de Fase (Sin Aliasing)',
    ok: !aliasingRisk && phaseOk,
    detail: !aliasingRisk && phaseOk
      ? `Fase ${s.phaseAxis} y FOV ${s.fovXMm}×${s.fovYMm} mm sin solapamiento.`
      : `${aliasingRisk ? `FOV Fase (${s.fovYMm} mm) estrecho: riesgo de wrap-around. ` : ''}${!phaseOk ? `Conviene fase ${c.recommendedPhaseAxis}.` : ''}`,
  });

  // 5. Cobertura y resolución de cortes (175 pts)
  const cov = computeCoverageMm(s);
  const reqCov = computeCoverageMm(c);
  const dCov = Math.abs(cov - reqCov);
  const dThick = Math.abs((s.sliceMm || 4) - c.sliceMm);
  const covOk = dCov <= 25 && dThick <= 1.5;
  score += covOk ? 175 : Math.max(50, Math.round(175 - dCov * 1.4 - dThick * 15));
  items.push({
    label: 'Cobertura, Grosor y Gap de Cortes',
    ok: covOk,
    detail: covOk
      ? `Cobertura ${cov} mm (${s.slicesCount} × ${s.sliceMm.toFixed(1)} mm) adecuada.`
      : `Cobertura ${cov} mm / grosor ${s.sliceMm.toFixed(1)} mm (protocolo sugiere ~${reqCov} mm con ${c.sliceMm.toFixed(1)} mm).`,
  });

  score = Math.max(0, Math.min(1000, Math.round(score)));
  const stars = score >= 840 ? 3 : score >= 620 ? 2 : 1;
  const xpEarned = Math.round(50 + score * 0.15);
  const coinsEarned = Math.round(18 + stars * 18);

  return { score, stars, xpEarned, coinsEarned, aliasingRisk, angErrDeg: Math.round(angErr), items };
}

export function renderMRIResultSlice(canvas, planCase, state, evalRes, isIdeal = false) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const cx = W * 0.5;
  const cy = H * 0.5;
  const seq = isIdeal ? planCase.sequenceType : (state?.sequenceType || planCase.sequenceType);
  const isT1 = seq.includes('T1');
  const isFLAIR = seq.includes('FLAIR');

  ctx.fillStyle = '#03060f';
  ctx.fillRect(0, 0, W, H);

  const shiftX = isIdeal ? 0 : ((state.centerX - planCase.targetCenter.x) * 60);
  const shiftY = isIdeal ? 0 : ((state.centerY - planCase.targetCenter.y) * 60);

  ctx.save();
  ctx.translate(cx - shiftX, cy - shiftY);

  // Tabla ósea cortical oscura en RM
  ctx.fillStyle = isT1 ? '#64748b' : '#334155';
  ctx.beginPath();
  ctx.ellipse(0, 0, W * 0.34, H * 0.39, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sustancia blanca / gris según ponderación
  ctx.fillStyle = isT1 ? '#94a3b8' : '#64748b';
  ctx.beginPath();
  ctx.ellipse(0, 2, W * 0.30, H * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = isT1 ? '#cbd5e1' : '#475569';
  ctx.beginPath();
  ctx.ellipse(0, 2, W * 0.22, H * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();

  // LCR ventricular (brillante en T2/STIR, hipointenso en T1/FLAIR)
  ctx.fillStyle = (isT1 || isFLAIR) ? '#090f1d' : '#f1f5f9';
  ctx.beginPath();
  ctx.ellipse(-10, -10, 6, 17, 0.35, 0, Math.PI * 2);
  ctx.ellipse(10, -10, 6, 17, -0.35, 0, Math.PI * 2);
  ctx.ellipse(-10, 18, 5, 13, -0.35, 0, Math.PI * 2);
  ctx.ellipse(10, 18, 5, 13, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Halo hiperintenso FLAIR en caso ACV / Epilepsia
  if (isFLAIR || seq === 'STIR') {
    ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
    ctx.beginPath();
    ctx.arc(-22, -6, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Artefacto de solapamiento (Aliasing / Wrap-around) si FOV fase muy estrecho
  if (!isIdeal && evalRes?.aliasingRisk) {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.fillRect(-W * 0.35, -H * 0.22, 16, H * 0.44);
    ctx.fillRect(W * 0.35 - 16, -H * 0.22, 16, H * 0.44);
  }
  ctx.restore();

  ctx.fillStyle = isIdeal ? '#34d399' : '#e879f9';
  ctx.font = 'bold 10px monospace';
  ctx.fillText(isIdeal ? `IDEAL · ${seq}` : `ADQUIRIDO · ${seq}`, 8, 14);
}
