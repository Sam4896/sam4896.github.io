(function () {
  'use strict';

  const starterSettings = { heat: 28, pressure: 35, duration: 31 };
  const targetSettings = { heat: 73, pressure: 64, duration: 77 };
  const illustrationWidth = 650;
  const illustrationHeight = 430;
  const lensRadius = 206;
  const comparisonDuration = 300;
  const fullTurn = Math.PI * 2;

  /** Return fresh starter controls with any comparison discarded. */
  function createState() {
    return { ...starterSettings, savedSettings: null };
  }

  /** Clamp a finite slider edit to its range or keep the current value for an invalid edit. */
  function sliderValue(value, currentValue) {
    return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : currentValue;
  }

  /** Apply finite control changes in the inclusive slider range. Editing an example keeps the visible controls. */
  function changeSettings(state, changes) {
    const heat = sliderValue(changes.heat, state.heat);
    const pressure = sliderValue(changes.pressure, state.pressure);
    const duration = sliderValue(changes.duration, state.duration);
    if (heat === state.heat && pressure === state.pressure && duration === state.duration) return state;
    return { heat, pressure, duration, savedSettings: null };
  }

  /** Return the target settings or restore the exact control values saved before comparison. */
  function toggleComparison(state) {
    return state.savedSettings ?? { ...targetSettings, savedSettings: state };
  }

  /** Convert slider values to curvature, thickness, and shoulder deviations in illustration space. */
  function shapeOffsets({ heat, pressure, duration }) {
    const heatOffset = heat - targetSettings.heat;
    const pressureOffset = pressure - targetSettings.pressure;
    const durationOffset = duration - targetSettings.duration;
    // At higher heat, changes in heating time have a stronger effect on the crown and shoulders.
    const curvature = 0.84 * heatOffset + (0.28 + 0.004 * heatOffset) * pressureOffset
      + (0.21 + 0.0034 * heat) * durationOffset;
    const thickness = 0.69 * pressureOffset - 0.21 * heatOffset - 0.07 * durationOffset;
    const shoulders = (0.58 + 0.0045 * heat) * durationOffset - 0.16 * heatOffset + 0.05 * pressureOffset;
    return { curvature, thickness, shoulders };
  }

  /** Measure the mismatch to the target using the same deviations as the visual feedback. */
  function lensFitLoss(settings) {
    const { curvature, thickness, shoulders } = shapeOffsets(settings);
    return Math.hypot(curvature, thickness, shoulders);
  }

  /** Return lens dimensions in illustration coordinates and the shoulder adjustment as a fraction of face depth. */
  function lensProfile(settings) {
    const { curvature, thickness, shoulders } = shapeOffsets(settings);
    return {
      edge: 15 + 0.19 * thickness,
      crown: 108 + curvature + 0.37 * thickness,
      underside: 65 + 0.32 * curvature + 0.55 * thickness + 0.15 * shoulders,
      shoulderAdjustment: 0.0015 * shoulders,
    };
  }

  /** Report how closely the visible shape fits, or name the largest remaining deviation. */
  function lensCondition(settings) {
    const { curvature, thickness, shoulders } = shapeOffsets(settings);
    const distance = Math.hypot(curvature, thickness, shoulders);
    if (distance <= 2) return 'On target';
    if (distance <= 11) return 'Close fit';
    if (Math.abs(shoulders) > Math.max(Math.abs(curvature), Math.abs(thickness))) {
      return shoulders < 0 ? 'Narrow shoulders' : 'Wide shoulders';
    }
    if (Math.abs(curvature) >= Math.abs(thickness)) return curvature < 0 ? 'Too flat' : 'Too curved';
    return thickness < 0 ? 'Too thin' : 'Too thick';
  }

  /**
   * Suggest one small, feasible improvement in the illustration. Comparing a
   * one-tick move in each direction keeps the hint useful at the slider stops.
   */
  function lensGuidance(settings) {
    if (lensCondition(settings) === 'On target') return 'Lens matches the target';
    const hints = {
      heat: ['Lower the heat', 'Raise the heat'],
      pressure: ['Reduce the pressure', 'Increase the pressure'],
      duration: ['Shorten the heating time', 'Extend the heating time'],
    };
    let bestDistance = lensFitLoss(settings);
    let nextMove = 'Check the shaded gap';
    for (const [control, directions] of Object.entries(hints)) {
      for (const step of [-1, 1]) {
        const test = changeSettings(settings, { [control]: settings[control] + step });
        const distance = lensFitLoss(test);
        if (distance < bestDistance) {
          bestDistance = distance;
          nextMove = directions[step < 0 ? 0 : 1];
        }
      }
    }
    return nextMove + ' to narrow the gap';
  }

  /** Return the linearly blended value at a zero-to-one fraction. */
  function blend(start, end, fraction) {
    return start + (end - start) * fraction;
  }

  /** Add color stops to a Canvas gradient and return it for use as a paint style. */
  function shade(gradient, stops) {
    for (const [position, color] of stops) gradient.addColorStop(position, color);
    return gradient;
  }

  /** Trace an outline, optionally retaining a previous outline for the shaded gap. */
  function traceProfile(context, { edge, crown, underside, shoulderAdjustment }, append = false) {
    const crownShoulder = (0.56 + shoulderAdjustment) * crown;
    const undersideShoulder = (0.63 + shoulderAdjustment) * underside;
    if (!append) context.beginPath();
    context.moveTo(-lensRadius, -edge);
    context.bezierCurveTo(-154, -edge - crownShoulder, -77, -edge - crown, 0, -edge - crown);
    context.bezierCurveTo(77, -edge - crown, 154, -edge - crownShoulder, lensRadius, -edge);
    context.quadraticCurveTo(lensRadius + 0.35 * edge, 0, lensRadius, edge);
    context.bezierCurveTo(149, edge + undersideShoulder, 75, edge + underside, 0, edge + underside);
    context.bezierCurveTo(-75, edge + underside, -149, edge + undersideShoulder, -lensRadius, edge);
    context.quadraticCurveTo(-lensRadius - 0.35 * edge, 0, -lensRadius, -edge);
    context.closePath();
  }

  /** Set a flattened ellipse or the arc between two supplied angles as the current path. */
  function traceEllipse(context, centerX, centerY, radiusX, radiusY, start = 0, end = fullTurn) {
    context.beginPath();
    context.ellipse(centerX, centerY, radiusX, radiusY, 0, start, end);
  }

  /** Paint the dark inspection surface and a faint reference grid behind the optics. */
  function paintBackground(context) {
    context.fillStyle = shade(context.createRadialGradient(345, 206, 12, 340, 210, 390), [
      [0, '#243034'], [0.30, '#1b2628'], [0.66, '#121917'], [1, '#0b0e0d'],
    ]);
    context.fillRect(0, 0, illustrationWidth, illustrationHeight);

    context.strokeStyle = '#b6ceb412';
    context.lineWidth = 1;
    context.beginPath();
    for (let across = 29; across < illustrationWidth; across += 37) {
      context.moveTo(across, 25);
      context.lineTo(across, 406);
    }
    for (let down = 25; down < illustrationHeight; down += 38) {
      context.moveTo(29, down);
      context.lineTo(621, down);
    }
    context.stroke();

    context.strokeStyle = '#a1b29d50';
    context.beginPath();
    for (const [cornerX, cornerY, across, down] of [[29, 25, 1, 1], [621, 25, -1, 1], [29, 405, 1, -1], [621, 405, -1, -1]]) {
      context.moveTo(cornerX, cornerY + 13 * down);
      context.lineTo(cornerX, cornerY);
      context.lineTo(cornerX + 13 * across, cornerY);
    }
    context.stroke();
  }

  /** Paint the machined seat beneath the suspended profile, with concentric bevels and a refracted glint. */
  function paintSeat(context) {
    context.save();
    context.translate(325, 318);
    context.rotate(-0.15);

    context.save();
    context.scale(1, 0.38);
    context.fillStyle = shade(context.createRadialGradient(0, 40, 25, 0, 40, 226), [
      [0, '#000000db'], [0.65, '#00000094'], [1, '#00000000'],
    ]);
    traceEllipse(context, 0, 40, 226, 226);
    context.fill();
    context.restore();

    const steelWall = shade(context.createLinearGradient(-186, 0, 186, 31), [
      [0, '#101716'], [0.12, '#525f5b'], [0.28, '#292f30'], [0.49, '#56605b'],
      [0.63, '#1b2323'], [0.88, '#0e1514'], [1, '#495956'],
    ]);
    traceEllipse(context, 0, 12, 188, 54);
    context.fillStyle = steelWall;
    context.fill();
    traceEllipse(context, 0, 16, 187, 51, 0.08, Math.PI - 0.08);
    context.strokeStyle = '#87978d50';
    context.lineWidth = 1.15;
    context.stroke();

    const steelBevel = shade(context.createLinearGradient(-153, -43, 126, 62), [
      [0, '#4b5a56'], [0.21, '#a3b2a1'], [0.35, '#373f3d'], [0.54, '#202827'],
      [0.69, '#66736e'], [0.77, '#353e3d'], [1, '#879f94'],
    ]);
    traceEllipse(context, 0, 0, 188, 54);
    context.fillStyle = steelBevel;
    context.fill();
    context.strokeStyle = '#c9dcc084';
    context.lineWidth = 1.25;
    context.stroke();

    context.strokeStyle = '#1016149e';
    context.lineWidth = 1;
    for (const radius of [184, 180, 175]) {
      traceEllipse(context, 0, 0, radius, 54 * radius / 188 - 1);
      context.stroke();
    }

    traceEllipse(context, 0, -1, 169, 45);
    context.fillStyle = shade(context.createLinearGradient(0, -46, 22, 46), [
      [0, '#080d0c'], [0.26, '#202b2a'], [0.63, '#121b1b'], [1, '#0b100f'],
    ]);
    context.fill();
    context.strokeStyle = '#a8baa36c';
    context.stroke();

    context.save();
    context.scale(1, 0.30);
    context.fillStyle = shade(context.createRadialGradient(-32, 3, 0, -32, 3, 122), [
      [0, '#a3e4eb96'], [0.17, '#77dbd346'], [0.44, '#7677cc25'], [1, '#737ac600'],
    ]);
    traceEllipse(context, -32, 3, 122, 122);
    context.fill();
    context.restore();

    for (const offset of [0, 3, 6]) {
      context.beginPath();
      context.moveTo(-126 + 6 * offset, 7 + offset);
      context.bezierCurveTo(-92, -15 + offset, -34, -22 + offset, 87 - 3 * offset, -1 + offset);
      context.strokeStyle = offset === 0 ? '#cceff978' : '#9ca7dc42';
      context.stroke();
    }
    context.restore();
  }

  /** Add the internal reflection bands and streaks inside the already clipped glass silhouette. */
  function paintRefractions(context, { edge, crown, underside }) {
    // The light stripes follow the curved face, raking downward near the lens edge.
    const reflection = shade(context.createLinearGradient(-193, -22, 158, -0.75 * crown), [
      [0, '#a4e7ef00'], [0.17, '#a4e7ef84'], [0.35, '#dbf4ffb9'], [0.52, '#a9c8ff43'],
      [0.73, '#a5b2ff09'], [1, '#a5b2ff00'],
    ]);
    context.beginPath();
    context.moveTo(-201, -edge + 1);
    context.bezierCurveTo(-150, -0.64 * crown, -74, -0.95 * crown - edge, 142, -0.46 * crown - edge);
    context.bezierCurveTo(-26, -0.78 * crown - edge, -100, -0.73 * crown, -201, -edge + 1);
    context.closePath();
    context.fillStyle = reflection;
    context.fill();

    const undersideGlow = shade(context.createLinearGradient(-191, 8, 193, 21), [
      [0, '#e1fbff00'], [0.17, '#8e98f05a'], [0.32, '#74e7ff29'], [0.55, '#a9d8fa06'],
      [0.81, '#c6b6ff59'], [0.91, '#88ecff85'], [1, '#88ecff00'],
    ]);
    context.beginPath();
    context.moveTo(-206, 0);
    context.bezierCurveTo(-142, 0.54 * underside, 83, 1.13 * underside + edge, 202, edge);
    context.bezierCurveTo(158, 0.7 * underside, -68, 0.63 * underside, -206, 0);
    context.fillStyle = undersideGlow;
    context.fill();

    context.lineCap = 'round';
    for (const offset of [0, 7, 18]) {
      context.beginPath();
      context.moveTo(-188 + 3 * offset, 4 + offset * 0.7);
      context.bezierCurveTo(-129, 0.39 * underside + offset, -42, 0.88 * underside + offset, 139 - 2 * offset, 0.40 * underside);
      context.lineWidth = offset === 0 ? 2 : 1;
      context.strokeStyle = undersideGlow;
      context.stroke();
    }
  }

  /** Paint the clear convex glass and its polished rim in local coordinates where the lens is centered. */
  function paintLens(context, profile) {
    const { edge, crown, underside } = profile;
    traceProfile(context, profile);
    context.save();
    context.clip();

    context.fillStyle = shade(context.createLinearGradient(-69, -edge - crown, 28, edge + underside), [
      [0, '#d6dfff9c'], [0.09, '#8ca7e558'], [0.31, '#5372942a'], [0.48, '#141d3517'],
      [0.61, '#56789533'], [0.76, '#a5c5ee60'], [0.88, '#537fc26b'], [1, '#b8d5ffb3'],
    ]);
    context.fillRect(-220, -200, 440, 350);

    context.fillStyle = shade(context.createRadialGradient(-139, -45, 0, -140, -41, 234), [
      [0, '#84c8e44f'], [0.15, '#8ecaec4d'], [0.45, '#687be823'], [0.67, '#4052980e'], [1, '#191b3400'],
    ]);
    context.fillRect(-220, -200, 440, 350);

    context.fillStyle = shade(context.createRadialGradient(161, 17, 0, 160, 17, 126), [
      [0, '#cbacff93'], [0.27, '#9775de56'], [0.54, '#42558526'], [1, '#6179c700'],
    ]);
    context.fillRect(-220, -200, 440, 350);
    paintRefractions(context, profile);
    context.restore();

    const polishedEdge = shade(context.createLinearGradient(-205, -58, 205, 48), [
      [0, '#aecdf7'], [0.13, '#f1f7ff'], [0.30, '#c1cbfc'], [0.43, '#7b91bc'],
      [0.58, '#b2a4d5'], [0.72, '#b0acf4'], [0.84, '#eff2ff'], [0.93, '#a4e9ff'], [1, '#7eacd8'],
    ]);
    traceProfile(context, profile);
    context.lineWidth = 5;
    context.strokeStyle = '#8faaff35';
    context.stroke();
    context.lineWidth = 2.45;
    context.strokeStyle = polishedEdge;
    context.stroke();

    const bevelHighlight = shade(context.createLinearGradient(-207, -4, 208, 16), [
      [0, '#c1edff4c'], [0.09, '#e8fbffea'], [0.29, '#92b4ef8d'], [0.47, '#839de94b'],
      [0.64, '#aac6f38a'], [0.83, '#f1e2ffe2'], [0.96, '#c3f4ffba'], [1, '#a2d4ff61'],
    ]);
    // The projected circular mounting edge runs across the glass face, below its crown.
    context.beginPath();
    context.moveTo(-lensRadius, -edge + 4);
    context.bezierCurveTo(-142, edge + 0.75 * underside, 136, edge + 0.80 * underside, lensRadius, -edge + 4);
    context.lineWidth = 4.3;
    context.strokeStyle = '#a5a9fa30';
    context.stroke();
    context.lineWidth = 1.7;
    context.strokeStyle = bevelHighlight;
    context.stroke();

    context.beginPath();
    context.moveTo(-169, -edge - 0.34 * crown);
    context.bezierCurveTo(-146, -edge - 0.59 * crown, -101, -edge - 0.87 * crown, -51, -edge - 0.94 * crown);
    context.lineWidth = 2.4;
    context.lineCap = 'round';
    context.strokeStyle = shade(context.createLinearGradient(-170, 0, -49, 0), [
      [0, '#eefbff10'], [0.45, '#f5ffff'], [1, '#eefbff24'],
    ]);
    context.stroke();
  }

  /** Paint a complete inspection scene and put the always-visible target outline over the moving lens. */
  function drawLens(context, width, height, settings) {
    const sceneScale = Math.min(width / illustrationWidth, height / illustrationHeight);
    context.fillStyle = '#111413';
    context.fillRect(0, 0, width, height);

    context.save();
    context.translate((width - illustrationWidth * sceneScale) / 2, (height - illustrationHeight * sceneScale) / 2);
    context.scale(sceneScale, sceneScale);
    paintBackground(context);
    paintSeat(context);
    context.translate(325, 191);
    context.rotate(-0.15);
    const actual = lensProfile(settings);
    const target = lensProfile(targetSettings);
    paintLens(context, actual);

    // The even-odd rule leaves the overlap clear. Only the mismatch is amber,
    // whether the glass extends beyond the target or falls short of it.
    if (lensFitLoss(settings) > 2) {
      traceProfile(context, actual);
      traceProfile(context, target, true);
      context.fillStyle = 'rgba(255, 180, 77, .44)';
      context.fill('evenodd');
    }
    traceProfile(context, target);
    context.setLineDash([6.5, 6]);
    context.lineCap = 'round';
    context.lineWidth = 4.3;
    context.strokeStyle = '#10170ba6';
    context.stroke();
    context.lineWidth = 2.1;
    context.strokeStyle = '#d7ff58';
    context.stroke();
    context.restore();
  }

  /** Connect the illustration, native sliders, comparison, and reset to a single on-demand renderer. */
  function mountGlassDemo() {
    const canvas = document.querySelector('#lens');
    if (!canvas) return;
    const scope = canvas.closest('.lab');
    if (!scope) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    const heat = scope.querySelector('#heat');
    const pressure = scope.querySelector('#press');
    const duration = scope.querySelector('#duration');
    const result = scope.querySelector('[data-role="result"]');
    const suggest = scope.querySelector('[data-role="suggest"]');
    const reset = scope.querySelector('[data-role="reset"]');
    if (!heat || !pressure || !duration || !result || !suggest || !reset) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let state = createState();
    let displayedSettings = state;
    let transition = null;
    let pendingFrame = null;

    /** Queue at most one frame, using the latest slider values or the current comparison tween. */
    function queueRender() {
      if (pendingFrame === null) pendingFrame = window.requestAnimationFrame(render);
    }

    /** Announce the displayed fit only when its qualitative description changes. */
    function updateResult() {
      const condition = lensGuidance(displayedSettings);
      if (result.textContent !== condition) result.textContent = condition;
    }

    /** Update the tween and render with the actual canvas size and a bounded pixel ratio. */
    function render(timestamp) {
      pendingFrame = null;
      if (transition) {
        transition.startTime ??= timestamp;
        const progress = reducedMotion.matches ? 1 : Math.min(1, (timestamp - transition.startTime) / comparisonDuration);
        const easedProgress = progress * progress * (3 - 2 * progress);
        displayedSettings = {
          heat: blend(transition.from.heat, state.heat, easedProgress),
          pressure: blend(transition.from.pressure, state.pressure, easedProgress),
          duration: blend(transition.from.duration, state.duration, easedProgress),
        };
        if (progress === 1) {
          transition = null;
          updateResult();
        } else {
          queueRender();
        }
      }

      const { width, height } = canvas.getBoundingClientRect();
      if (width <= 0 || height <= 0) return;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2, 1500 / Math.max(width, height));
      const pixelWidth = Math.max(1, Math.round(width * pixelRatio));
      const pixelHeight = Math.max(1, Math.round(height * pixelRatio));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
      drawLens(context, width, height, displayedSettings);
    }

    /** Synchronize controls with the destination and ease comparisons before announcing their result. */
    function update(nextState, animate = false) {
      state = nextState;
      const shapeChanged = displayedSettings.heat !== state.heat || displayedSettings.pressure !== state.pressure
        || displayedSettings.duration !== state.duration;
      transition = animate && shapeChanged && !reducedMotion.matches ? { from: displayedSettings, startTime: null } : null;
      if (!transition) {
        displayedSettings = state;
        updateResult();
      }

      heat.value = String(state.heat);
      pressure.value = String(state.pressure);
      duration.value = String(state.duration);
      const label = state.savedSettings ? 'Back to yours' : 'Show example';
      if (suggest.textContent !== label) suggest.textContent = label;
      queueRender();
    }

    heat.addEventListener('input', () => update(changeSettings(state, { heat: heat.valueAsNumber })));
    pressure.addEventListener('input', () => update(changeSettings(state, { pressure: pressure.valueAsNumber })));
    duration.addEventListener('input', () => update(changeSettings(state, { duration: duration.valueAsNumber })));
    suggest.addEventListener('click', () => update(toggleComparison(state), true));
    reset.addEventListener('click', () => update(createState()));
    if (typeof ResizeObserver === 'function') new ResizeObserver(queueRender).observe(canvas);
    window.addEventListener('resize', queueRender);
    // Score the visible shape, using the same deviations as the fit label.
    // The search sees only a score after it tries each setting.
    const controls = ['heat', 'pressure', 'duration'];
    window.connectTrialSearch(scope, {
      current: () => state,
      dimensions: () => controls.length,
      propose: (settings, index, step) => {
        const key = controls[index];
        return changeSettings(settings, { [key]: Math.round(settings[key] + 100 * step) });
      },
      loss: lensFitLoss,
      display: (settings) => update(settings),
      // Draw the saved state directly so starting a search during an example
      // transition compares the requested settings with the final result.
      snapshot: (beforeCanvas, settings) => {
        beforeCanvas.width = canvas.width;
        beforeCanvas.height = canvas.height;
        // Match the live canvas transform, including fractional CSS widths.
        // Using the rounded bitmap size as the scene size shifts the outlines.
        const { width, height } = canvas.getBoundingClientRect();
        const snapshotContext = beforeCanvas.getContext('2d');
        snapshotContext.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
        drawLens(snapshotContext, width, height, settings);
      }
    });
    update(state);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { changeSettings, createState, lensCondition, lensFitLoss, lensGuidance, lensProfile, toggleComparison };
  }
  if (typeof document !== 'undefined') mountGlassDemo();
}());
