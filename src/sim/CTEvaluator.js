// CTEvaluator.js — Evaluación clínica integral de posicionamiento TC, técnica radiológica, contraste IV y ALARA
import { computeDoseMetrics, DIFFICULTY_MODES } from './CTCases.js';

const PHASE_LABELS = {
  none: 'Sin contraste',
  arterial: 'Arterial',
  portal: 'Venosa Portal',
};

export function evaluatePositioning(clinicalCase, state, opts = { timedOut: false, difficulty: 'free' }) {
  const { timedOut = false, difficulty = 'free' } = opts || {};
  const tgt = clinicalCase.target;
  const tol = clinicalCase.tolerance;
  const techRange = clinicalCase.techRange || {
    kVMin: 100, kVMax: 120, mAsMin: 100, mAsMax: 240, pitchMin: 0.6, pitchMax: 1.3,
  };
  const techTarget = clinicalCase.techTarget || { kV: 120, mAs: 160, pitch: 1.0, ctdiRef: 15, dlpRef: 500 };
  const contrastSpec = clinicalCase.contrast || { required: false, phase: 'none', flowMlS: 0, volumeMl: 0 };
  const somatotype = clinicalCase.patientProfile?.somatotype || 'standard';

  const doseMetrics = computeDoseMetrics(state, clinicalCase);

  let score = 1000;
  let doseImpactPct = 0;
  const items = [];
  const artifacts = {
    beamHardening: false,
    offCenterMagnification: false,
    lensIrradiation: false,
    invertedOrientation: false,
    wrongRegion: false,
    highNoise: false,
    missingContrast: false,
    fovClipped: false,
  };

  // 1. Orientación del paciente (HFS / FFS / HFP)
  if (state.orientation === tgt.orientation) {
    items.push({
      ok: true,
      label: `Orientación correcta (${tgt.orientation})`,
      detail: tgt.orientation === 'HFP'
        ? 'Posición prono (HFP) óptima para desplazar litos libres en vejiga y confirmar litiasis en UUV.'
        : 'Coincide con el protocolo y la orientación DICOM esperada en el PACS.',
    });
  } else {
    score -= 240;
    artifacts.invertedOrientation = true;
    items.push({
      ok: false,
      label: `Orientación incorrecta (${state.orientation} vs ${tgt.orientation})`,
      detail: tgt.orientation === 'HFP'
        ? 'Este Uro-TC requiere decúbito PRONO (HFP) para diferenciar cálculos impactados en la UUV de litos libres.'
        : 'Produce inversión derecha-izquierda o cabeza-pies en la reconstrucción DICOM.',
    });
  }

  // 2. Posición de brazos
  if (state.arms === tgt.arms) {
    items.push({
      ok: true,
      label: state.arms === 'up' ? 'Brazos elevados sobre la cabeza' : 'Brazos abajo junto al cuerpo',
      detail: state.arms === 'up'
        ? 'Evita artefactos de endurecimiento del haz y reduce la sobre-modulación de mA en tronco.'
        : 'Posición estable para cráneo, columna cervical (hombros descendidos) o extremidad inferior.',
    });
  } else {
    score -= 170;
    if (tgt.arms === 'up') {
      artifacts.beamHardening = true;
      doseImpactPct += 28;
      items.push({
        ok: false,
        label: 'Brazos abajo en estudio de tronco',
        detail: 'Los húmeros en el campo generan estrías de endurecimiento del haz (beam hardening) y elevan la dosis (+28%).',
      });
    } else {
      items.push({
        ok: false,
        label: 'Brazos elevados innecesariamente',
        detail: 'Para este estudio deben permanecer abajo relajados (en cervical descienden los hombros fuera de C7–T1).',
      });
    }
  }

  // 3. Centrado vertical (altura de camilla Y -> isocentro)
  const errY = Math.abs((state.tableYCm ?? 0) - tgt.yCm);
  if (errY <= tol.yCm) {
    items.push({
      ok: true,
      label: `Isocentro vertical óptimo (ΔY = ${errY.toFixed(0)} cm)`,
      detail: 'El filtro pajarita (bowtie) y la modulación automática de corriente (AEC) trabajan con precisión.',
    });
  } else {
    score -= errY > 8 ? 170 : 110;
    artifacts.offCenterMagnification = true;
    const pct = Math.round(errY * 3.5);
    doseImpactPct += pct;
    items.push({
      ok: false,
      label: `Descentramiento vertical Y (Δ = ${errY.toFixed(0)} cm)`,
      detail: `Fuera de isocentro: distorsiona el filtro bowtie y la AEC (+${pct}% dosis superficial) con magnificación geométrica.`,
    });
  }

  // 4. Centrado longitudinal (Z -> hito anatómico)
  const errZ = Math.abs((state.tableZCm ?? 0) - tgt.zCm);
  if (errZ <= tol.zCm) {
    items.push({
      ok: true,
      label: `Hito longitudinal Z alineado (ΔZ = ${errZ.toFixed(0)} cm)`,
      detail: `Referencia anatómica verificada en: ${clinicalCase.landmarkLabel}.`,
    });
  } else {
    score -= errZ > 15 ? 170 : 110;
    if (errZ > 15) artifacts.wrongRegion = true;
    items.push({
      ok: false,
      label: `Referencia Z desplazada (Δ = ${errZ.toFixed(0)} cm)`,
      detail: `Debía centrarse cerca de ${tgt.zCm} cm (${clinicalCase.landmarkLabel}).`,
    });
  }

  // 5. Inclinación del gantry (Tilt)
  const errTilt = Math.abs((state.tiltDeg ?? 0) - tgt.tiltDeg);
  if (errTilt <= tol.tiltDeg) {
    items.push({
      ok: true,
      label: `Angulación del gantry correcta (${state.tiltDeg}°)`,
      detail: tgt.tiltDeg > 0
        ? 'Protege los cristalinos siguiendo la línea supraorbitomeatal.'
        : 'Plano axial estricto (0°) óptimo para reconstrucciones multiplanares.',
    });
  } else {
    score -= 120;
    if ((clinicalCase.id === 'craneo' || clinicalCase.id === 'pediatrico') && (state.tiltDeg ?? 0) < 8) {
      artifacts.lensIrradiation = true;
      doseImpactPct += 18;
      items.push({
        ok: false,
        label: `Faltó angular el gantry (${state.tiltDeg}° vs +${tgt.tiltDeg}°)`,
        detail: clinicalCase.id === 'pediatrico'
          ? 'En pediatría es crítico angular el gantry (+15°) para evitar irradiación directa de los cristalinos.'
          : 'Sin inclinación supraorbitomeatal los cristalinos reciben radiación directa innecesaria.',
      });
    } else {
      items.push({
        ok: false,
        label: `Inclinación de gantry desviada (${state.tiltDeg}° vs ${tgt.tiltDeg}°)`,
        detail: 'Introduce cortes oblicuos no estándar que alteran la geometría helicoidal del protocolo.',
      });
    }
  }

  // 6. Uso de láseres de centrado y cero de mesa
  if (state.lasersOn || state.zeroed) {
    items.push({
      ok: true,
      label: 'Láseres de centrado / Cero verificados',
      detail: 'Referencia física confirmada en sala antes de iniciar la adquisición.',
    });
  } else {
    score -= 70;
    items.push({
      ok: false,
      label: 'No activaste los láseres ni fijaste Cero',
      detail: 'Es obligatorio encender los láseres de posicionamiento y marcar el cero antes de salir de la sala.',
    });
  }

  // 7. Accesorio de inmovilización / confort
  if (state.accessory === tgt.accessory) {
    items.push({
      ok: true,
      label: 'Accesorio ergonómico adecuado',
      detail: tgt.accessory === 'none'
        ? 'Sin accesorio adicional en decúbito prono para mantener estabilidad anatómica.'
        : 'Minimiza artefactos de movimiento y mejora la comodidad del paciente.',
    });
  } else {
    score -= 45;
    let accHint = 'Retira accesorios de decúbito supino cuando el paciente está en prono.';
    if (tgt.accessory === 'headrest') {
      accHint = 'Se recomienda usar el cabezal craneal para estabilizar la cabeza.';
    } else if (tgt.accessory === 'knee') {
      accHint = 'El cojín bajo rodillas aplana la lordosis lumbar y mejora el confort.';
    }
    items.push({
      ok: false,
      label: 'Accesorio subóptimo',
      detail: accHint,
    });
  }

  // 8. Topograma (Scout) y rango de adquisición
  const rMin = Math.min(state.rangeStart ?? 0, state.rangeEnd ?? 0);
  const rMax = Math.max(state.rangeStart ?? 0, state.rangeEnd ?? 0);
  const [iMin, iMax] = clinicalCase.idealRange;
  const coversIdeal = rMin <= iMin + 3 && rMax >= iMax - 3;
  const excessRange = Math.max(0, iMin - rMin) + Math.max(0, rMax - iMax);

  if (!state.scoutAcquired) {
    score -= 80;
    items.push({
      ok: false,
      label: 'Topograma (Scout) omitido',
      detail: 'Se adquirió el volumen sin confirmar límites anatómicos en el topograma previo.',
    });
  } else if (!coversIdeal) {
    score -= 100;
    artifacts.wrongRegion = true;
    items.push({
      ok: false,
      label: 'Cobertura del rango incompleta en el Scout',
      detail: `Parte de la región (${iMin} a ${iMax} cm) quedó fuera del barrido planificado.`,
    });
  } else if (excessRange > 24) {
    score -= 55;
    const dlpPct = Math.round(excessRange * 0.8);
    doseImpactPct += dlpPct;
    items.push({
      ok: false,
      label: 'Rango excesivamente largo en el Scout',
      detail: `Irradia tejido sano fuera de interés (+${dlpPct}% en DLP). Ajusta los límites al órgano objetivo.`,
    });
  } else {
    items.push({
      ok: true,
      label: 'Cobertura del Scout optimizada',
      detail: `Barrido ${rMin.toFixed(0)} a ${rMax.toFixed(0)} cm ajustado a la región clínica.`,
    });
  }

  // 9. Técnica radiológica (kV / mAs — Penetración vs ALARA)
  const curKV = Number(state.kV) || 120;
  const curMAs = Number(state.mAs) || 160;
  const curPitch = Number(state.pitch) || 1.0;

  const underPenetrated =
    doseMetrics.noiseIndex > 17.5 ||
    curKV < techRange.kVMin ||
    curMAs < techRange.mAsMin;
  const overExposed =
    !underPenetrated && (
      doseMetrics.alaraStatus === 'danger' ||
      curKV > techRange.kVMax ||
      curMAs > techRange.mAsMax
    );

  if (underPenetrated) {
    const severeNoise =
      doseMetrics.noiseIndex > 16.0 ||
      (somatotype === 'bariatric' && (curKV < 120 || curMAs < 240));
    if (severeNoise) artifacts.highNoise = true;
    score -= severeNoise ? 130 : 75;
    items.push({
      ok: false,
      label: severeNoise
        ? `Penetración insuficiente — Ruido cuántico (${curKV} kV, ${curMAs} mAs)`
        : `Técnica ligeramente baja (${curKV} kV, ${curMAs} mAs)`,
      detail: somatotype === 'bariatric'
        ? `En paciente bariátrico la atenuación exige mayor kV/mAs (${techRange.kVMin}–${techRange.kVMax} kV, ${techRange.mAsMin}–${techRange.mAsMax} mAs) para evitar inanición fotónica.`
        : `Aumenta kV/mAs hacia ${techRange.kVMin}–${techRange.kVMax} kV y ${techRange.mAsMin}–${techRange.mAsMax} mAs para calidad diagnóstica.`,
    });
  } else if (overExposed) {
    const severeOver = somatotype === 'pediatric' || doseMetrics.alaraStatus === 'danger';
    score -= severeOver ? 140 : 80;
    const extraDose = Math.max(15, Math.round((doseMetrics.ctdiVol / techTarget.ctdiRef - 1) * 100));
    doseImpactPct += extraDose;
    items.push({
      ok: false,
      label: somatotype === 'pediatric'
        ? `Sobreexposición pediátrica ALARA (${curKV} kV, ${curMAs} mAs)`
        : `Dosis excesiva fuera de ALARA (${curKV} kV, ${curMAs} mAs)`,
      detail: somatotype === 'pediatric'
        ? `Niño de 7 años: reduce a ${techRange.kVMin}–${techRange.kVMax} kV y ${techRange.mAsMin}–${techRange.mAsMax} mAs (CTDIvol actual ${doseMetrics.ctdiVol} mGy vs ref. ${techTarget.ctdiRef} mGy).`
        : `Excede el rango óptimo (${techRange.kVMin}–${techRange.kVMax} kV, ${techRange.mAsMin}–${techRange.mAsMax} mAs), incrementando innecesariamente la dosis (+${extraDose}%).`,
    });
  } else {
    items.push({
      ok: true,
      label: `Técnica kV/mAs optimizada (${curKV} kV · ${curMAs} mAs)`,
      detail: `Balance ALARA adecuado: CTDIvol ${doseMetrics.ctdiVol} mGy, DLP ${doseMetrics.dlp} mGy·cm (${doseMetrics.effectiveMSv} mSv).`,
    });
  }

  // 10. Factor de paso (Pitch)
  if (curPitch >= techRange.pitchMin && curPitch <= techRange.pitchMax) {
    items.push({
      ok: true,
      label: `Pitch adecuado (${curPitch.toFixed(2)})`,
      detail: `Tiempo de barrido ${doseMetrics.scanTimeSec} s compatible con la resolución y apnea requeridas.`,
    });
  } else {
    score -= 55;
    const tooLow = curPitch < techRange.pitchMin;
    if (tooLow) doseImpactPct += 12;
    items.push({
      ok: false,
      label: tooLow ? `Pitch demasiado bajo (${curPitch.toFixed(2)})` : `Pitch demasiado alto (${curPitch.toFixed(2)})`,
      detail: tooLow
        ? `Un pitch menor a ${techRange.pitchMin} aumenta la dosis y prolonga el tiempo de barrido (rango sugerido ${techRange.pitchMin}–${techRange.pitchMax}).`
        : `Un pitch superior a ${techRange.pitchMax} reduce la resolución longitudinal en este protocolo.`,
    });
  }

  // 11. Protocolo de Contraste IV (habilitado, fase arterial/portal y caudal)
  const curContrastOn = Boolean(state.contrastEnabled);
  const curPhase = state.contrastPhase || 'none';
  const curFlow = Number(state.contrastFlow) || 0;

  if (contrastSpec.required) {
    const reqPhaseLabel = PHASE_LABELS[contrastSpec.phase] || contrastSpec.phase;
    if (!curContrastOn) {
      score -= 180;
      artifacts.missingContrast = true;
      items.push({
        ok: false,
        label: 'Contraste IV omitido',
        detail: `Este protocolo exige medio de contraste yodado IV en fase ${reqPhaseLabel} (${contrastSpec.flowMlS} mL/s) para opacificación diagnóstica.`,
      });
    } else if (curPhase !== contrastSpec.phase) {
      score -= 110;
      artifacts.missingContrast = true;
      items.push({
        ok: false,
        label: `Fase de contraste incorrecta (${PHASE_LABELS[curPhase] || curPhase} vs ${reqPhaseLabel})`,
        detail: contrastSpec.phase === 'arterial'
          ? 'La Angio-TC aórtica requiere fase ARTERIAL temprana (25–30 s) para opacificar el lumen y visualizar el flap intimal.'
          : 'El estudio abdominal requiere fase VENOSA PORTAL (65–75 s) para realce homogéneo de hígado, bazo y vísceras.',
      });
    } else if (contrastSpec.phase === 'arterial' && curFlow < 3.5) {
      score -= 55;
      items.push({
        ok: false,
        label: `Caudal de inyección bajo para fase arterial (${curFlow.toFixed(1)} mL/s)`,
        detail: `En Angio-TC aórtica se recomienda ≥ 4.0 mL/s (objetivo ${contrastSpec.flowMlS} mL/s) para lograr un bolo arterial compacto.`,
      });
    } else {
      items.push({
        ok: true,
        label: `Contraste IV programado (${reqPhaseLabel} · ${curFlow.toFixed(1)} mL/s)`,
        detail: `Opacificación óptima en fase ${reqPhaseLabel} (${contrastSpec.volumeMl} mL yodo IV).`,
      });
    }
  } else {
    if (curContrastOn) {
      score -= 90;
      items.push({
        ok: false,
        label: 'Contraste IV innecesario en estudio simple',
        detail: 'Este protocolo es SIN contraste. Administrar yodo innecesariamente expone al paciente a riesgo renal o alérgico.',
      });
    } else {
      items.push({
        ok: true,
        label: 'Estudio simple sin contraste IV (correcto)',
        detail: 'Cumple la orden médica sin exposición innecesaria a medio de contraste.',
      });
    }
  }

  // 11b. Planificación sobre Topograma: SFOV, DFOV y Grosor de corte
  const planTarget = clinicalCase.planTarget;
  if (planTarget) {
    const curSfov = Number(state.sfovMm) || 400;
    const sfovMin = planTarget.sfovMin ?? 240;
    const sfovMax = planTarget.sfovMax ?? 500;
    if (curSfov < sfovMin) {
      score -= 70;
      artifacts.fovClipped = true;
      items.push({
        ok: false,
        label: `SFOV insuficiente (${curSfov} mm < ${sfovMin} mm)`,
        detail: `Truncamiento fuera del campo de adquisición (SFOV). Selecciona al menos ${sfovMin} mm para cubrir la región.`,
      });
    } else if (curSfov > sfovMax) {
      score -= 35;
      items.push({
        ok: false,
        label: `SFOV sobredimensionado (${curSfov} mm > ${sfovMax} mm)`,
        detail: `Usa un filtro bowtie más ajustado (${sfovMin}–${sfovMax} mm) para optimizar resolución y dosis periférica.`,
      });
    } else {
      items.push({
        ok: true,
        label: `SFOV de adquisición adecuado (${curSfov} mm)`,
        detail: 'Campo físico y filtro bowtie acordes al tamaño anatómico del paciente.',
      });
    }

    const curFov = Number(state.fovMm) || planTarget.fovMm;
    const [fMin, fMax] = planTarget.fovRange;
    if (curFov < fMin) {
      score -= 70;
      artifacts.fovClipped = true;
      items.push({
        ok: false,
        label: `FOV demasiado estrecho (${curFov} mm < ${fMin} mm)`,
        detail: 'Recorta anatomía periférica en el plano axial; amplía la caja amarilla lateralmente sobre el Scout.',
      });
    } else if (curFov > fMax) {
      score -= 40;
      items.push({
        ok: false,
        label: `FOV excesivamente amplio (${curFov} mm > ${fMax} mm)`,
        detail: `Desperdicia resolución espacial (píxeles grandes). Ajusta el DFOV entre ${fMin} y ${fMax} mm.`,
      });
    } else {
      items.push({
        ok: true,
        label: `Campo de visión (DFOV ${curFov} mm) ajustado`,
        detail: `Cobertura lateral óptima sin recorte ni pérdida de detalle.`,
      });
    }

    const curSlice = Number(state.sliceMm) || 5.0;
    const [sMin, sMax] = planTarget.sliceRange;
    if (curSlice < sMin || curSlice > sMax) {
      score -= 50;
      items.push({
        ok: false,
        label: `Grosor de corte fuera de protocolo (${curSlice.toFixed(1)} mm)`,
        detail: sMax <= 2.0
          ? `Este protocolo de alta resolución exige cortes finos (${sMin.toFixed(1)}–${sMax.toFixed(1)} mm) para evitar volumen parcial.`
          : `Usa grosor entre ${sMin.toFixed(1)} y ${sMax.toFixed(1)} mm según el protocolo estándar.`,
      });
    } else {
      items.push({
        ok: true,
        label: `Grosor de corte adecuado (${curSlice.toFixed(1)} mm · ${state.scanMode || 'Helical'})`,
        detail: 'Resolución longitudinal acorde al protocolo clínico.',
      });
    }
  }

  // 12. Temporizador de Guardia (modo Residente / Urgencia)
  const modeCfg = DIFFICULTY_MODES[difficulty] || DIFFICULTY_MODES.free;
  if (timedOut) {
    score -= 180;
    items.push({
      ok: false,
      label: `Tiempo de ${modeCfg.label} agotado`,
      detail: 'Se excedió el límite de tiempo clínico del turno; en urgencias la eficiencia en sala es crucial.',
    });
  } else if (modeCfg.timed) {
    items.push({
      ok: true,
      label: `Completado dentro del tiempo (${modeCfg.label})`,
      detail: `Bonificación de guardia aplicada (×${modeCfg.coinMultiplier.toFixed(2)} monedas y XP).`,
    });
  }

  score = Math.max(0, Math.min(1000, Math.round(score)));
  const stars = score >= 850 ? 3 : (score >= 620 ? 2 : 1);
  const baseCoins = stars === 3 ? 60 : (stars === 2 ? 35 : 15);
  const coinsEarned = Math.round(baseCoins * modeCfg.coinMultiplier);
  const xpEarned = Math.round(score * 0.45 * modeCfg.xpMultiplier);

  return {
    score,
    stars,
    coinsEarned,
    xpEarned,
    doseImpactPct,
    doseMetrics,
    artifacts,
    items,
  };
}
