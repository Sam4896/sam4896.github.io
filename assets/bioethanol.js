(function () {
  'use strict';

  const boardWidth = 1040;
  const boardHeight = 688;
  const initialSettings = [29, 78, 40];
  const neutralSettings = [59, 44, 55];
  const targetHalfWidth = 9;
  const adjustmentDuration = 210;
  const demoInterval = 360;
  const panelLefts = [24, 374, 724];
  const panelWidth = 292;
  const chartTop = 137;
  const chartHeight = 325;
  const targetHalfHeight = 46;
  const targetGreen = '#d7ff58';

  /** Compute each imaginary signal's displacement from its target center in stage order. */
  function stageSignals(settings) {
    // Each stage receives the preceding displacement, so the first control also affects the third.
    const firstSignal = settings[0] - neutralSettings[0];
    const secondSignal = settings[1] - neutralSettings[1] + firstSignal * 0.6;
    const thirdSignal = settings[2] - neutralSettings[2] - secondSignal * 0.65;
    return [firstSignal, secondSignal, thirdSignal];
  }

  /** Classify the signal, including both edges of the shaded band as stable. */
  function signalStatus(signal) {
    if (signal > targetHalfWidth) return 'High';
    if (signal < -targetHalfWidth) return 'Low';
    return 'Stable';
  }

  /** Summarize the target count for the live result next to the controls. */
  function resultMessage(signals) {
    const stableCount = signals.filter(signal => signalStatus(signal) === 'Stable').length;
    return stableCount === signals.length ? 'All three stages stable' : `${stableCount} of 3 stable`;
  }

  /** Return fresh controls with no saved demonstration. */
  function newPuzzle() {
    return { settings: [...initialSettings], demo: null };
  }

  /** Apply a slider change to the visible controls and end any active demonstration. */
  function changeStage(puzzle, stageIndex, nextSetting) {
    const settings = [...puzzle.settings];
    settings[stageIndex] = nextSetting;
    return { settings, demo: null };
  }

  /** Save the player's controls so a demonstration can be reversed at any step. */
  function beginDemo(puzzle) {
    return { ...puzzle, demo: { savedSettings: puzzle.settings, nextStage: 0 } };
  }

  /** Center the next stage's signal and leave earlier controls at their settled settings. */
  function advanceDemo(puzzle) {
    if (!puzzle.demo || puzzle.demo.nextStage === puzzle.settings.length) return puzzle;
    const { nextStage, savedSettings } = puzzle.demo;
    const settings = [...puzzle.settings];
    // One point of slider movement moves its own signal by one point.
    settings[nextStage] = Math.round(settings[nextStage] - stageSignals(settings)[nextStage]);
    return { settings, demo: { savedSettings, nextStage: nextStage + 1 } };
  }

  /** Restore the saved sliders and clear the demonstration, even partway through it. */
  function restoreSettings(puzzle) {
    return puzzle.demo ? { settings: puzzle.demo.savedSettings, demo: null } : puzzle;
  }

  /** Draw a rounded rectangular path for the caller to fill, outline, or clip. */
  function roundedPath(context, left, top, width, height, radius) {
    context.beginPath();
    context.roundRect(left, top, width, height, radius);
  }

  /** Select the dashboard typeface and center labels vertically on their drawing coordinates. */
  function setType(context, size, weight, color, alignment = 'left') {
    context.font = `${weight} ${size}px system-ui, sans-serif`;
    context.fillStyle = color;
    context.textBaseline = 'middle';
    context.textAlign = alignment;
  }

  /** Plot a shared target scale and compress larger excursions to keep every signal on screen. */
  function signalOffset(signal) {
    const magnitude = Math.abs(signal);
    if (magnitude <= targetHalfWidth) return signal * targetHalfHeight / targetHalfWidth;
    const extra = magnitude - targetHalfWidth;
    return Math.sign(signal) * (targetHalfHeight + 84 * (1 - Math.exp(-extra / 22)));
  }

  /** Paint one luminous trace and reduce its wobble at the band edges for an unambiguous reading. */
  function paintTrace(context, left, width, center, signal, status) {
    const offset = signalOffset(signal);
    const baseline = center - offset;
    const stable = status === 'Stable';
    const color = stable ? '#ceffe1' : '#ffd28b';
    const glow = stable ? '144, 255, 190' : '255, 171, 77';
    // Keep the waveform on the same side of the band edge as its signal level.
    const amplitude = Math.min(stable ? 4 : 15, Math.abs(targetHalfHeight - Math.abs(offset)) * 0.55);
    context.beginPath();
    context.moveTo(left, baseline);
    for (let point = 1; point <= 36; point += 1) {
      const alongTrace = point / 36;
      const wave = 0.67 * Math.sin(alongTrace * Math.PI * 6) + 0.33 * Math.sin(alongTrace * Math.PI * 16);
      context.lineTo(left + alongTrace * width, baseline + amplitude * wave);
    }
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = `rgba(${glow}, .12)`;
    context.lineWidth = 17;
    context.stroke();
    context.strokeStyle = `rgba(${glow}, .28)`;
    context.lineWidth = 10;
    context.stroke();
    context.strokeStyle = color;
    context.lineWidth = 5;
    context.stroke();

    context.beginPath();
    context.arc(left + width, baseline, 7, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  }

  /** Paint a recessed chart with a common target band and a light reference grid. */
  function paintChart(context, left, signal, status) {
    const width = panelWidth - 38;
    const center = chartTop + chartHeight / 2;

    context.save();
    roundedPath(context, left, chartTop, width, chartHeight, 13);
    context.fillStyle = '#0c1411';
    context.fill();
    context.lineWidth = 3;
    context.strokeStyle = '#09100e';
    context.stroke();
    context.clip();

    const band = context.createLinearGradient(left, 0, left + width, 0);
    band.addColorStop(0, '#294632');
    band.addColorStop(0.5, '#355940');
    band.addColorStop(1, '#294632');
    context.fillStyle = band;
    context.fillRect(left, center - targetHalfHeight, width, targetHalfHeight * 2);

    context.beginPath();
    for (let verticalLine = 1; verticalLine < 6; verticalLine += 1) {
      const gridLeft = left + verticalLine * width / 6;
      context.moveTo(gridLeft, chartTop);
      context.lineTo(gridLeft, chartTop + chartHeight);
    }
    for (const gridOffset of [-128, -84, 84, 128]) {
      context.moveTo(left, center + gridOffset);
      context.lineTo(left + width, center + gridOffset);
    }
    context.strokeStyle = '#a4d5b019';
    context.lineWidth = 2;
    context.stroke();

    context.beginPath();
    context.moveTo(left, center);
    context.lineTo(left + width, center);
    context.setLineDash([6, 8]);
    context.strokeStyle = '#c9ffac58';
    context.stroke();
    context.setLineDash([]);
    context.beginPath();
    for (const edge of [-targetHalfHeight, targetHalfHeight]) {
      context.moveTo(left, center + edge);
      context.lineTo(left + width, center + edge);
    }
    context.strokeStyle = '#b7e9979c';
    context.stroke();

    paintTrace(context, left + 12, width - 27, center, signal, status);
    context.restore();
  }

  /** Draw a check mark inside the band, or an up/down arrow outside it, beside the status. */
  function paintStatus(context, center, status) {
    const top = 513;
    const stable = status === 'Stable';
    const color = stable ? '#ceffe1' : '#ffd28b';
    setType(context, 41, 660, color);
    const labelWidth = context.measureText(status).width;
    const iconLeft = center - (labelWidth + 43) / 2 + 10;
    context.fillText(status, iconLeft + 33, top);
    context.beginPath();
    if (stable) {
      context.moveTo(iconLeft - 9, top + 1);
      context.lineTo(iconLeft - 2, top + 8);
      context.lineTo(iconLeft + 12, top - 8);
    } else {
      const tip = status === 'High' ? -1 : 1;
      context.moveTo(iconLeft - 9, top);
      context.lineTo(iconLeft, top + tip * 9);
      context.lineTo(iconLeft + 9, top);
      context.moveTo(iconLeft, top + tip * 9);
      context.lineTo(iconLeft, top - tip * 10);
    }
    context.strokeStyle = color;
    context.lineWidth = 4;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.stroke();
  }

  /** Paint an instrument with its stage number, plot, and written signal status. */
  function paintStage(context, left, stageNumber, signal) {
    const center = left + panelWidth / 2;
    const status = signalStatus(signal);
    const stable = status === 'Stable';
    const casing = context.createLinearGradient(0, 27, 0, 558);
    casing.addColorStop(0, '#2d3932');
    casing.addColorStop(0.25, '#222d27');
    casing.addColorStop(1, '#1a241f');

    roundedPath(context, left, 31, panelWidth, 531, 22);
    context.fillStyle = '#0f1713';
    context.fill();
    roundedPath(context, left, 26, panelWidth, 531, 22);
    context.fillStyle = casing;
    context.fill();
    context.strokeStyle = stable ? '#86ad73' : '#56665b';
    context.lineWidth = 2;
    context.stroke();

    roundedPath(context, center - 43, 43, 86, 74, 20);
    context.fillStyle = '#111d17';
    context.fill();
    context.strokeStyle = stable ? '#c2eb79' : '#7b966e';
    context.stroke();
    setType(context, 51, 720, targetGreen, 'center');
    context.fillText(String(stageNumber), center, 80);

    paintChart(context, left + 19, signal, status);
    paintStatus(context, center, status);
  }

  /** Draw a right-pointing connection centered between the two neighboring charts. */
  function paintConnection(context, center) {
    const top = chartTop + chartHeight / 2;
    context.beginPath();
    context.moveTo(center - 18, top);
    context.lineTo(center + 17, top);
    context.moveTo(center + 6, top - 11);
    context.lineTo(center + 17, top);
    context.lineTo(center + 6, top + 11);
    context.strokeStyle = targetGreen;
    context.lineWidth = 4;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.stroke();
  }

  /** Label the shaded target area once because all three charts use the same band. */
  function paintLegend(context) {
    const center = boardWidth / 2;
    setType(context, 38, 600, '#cdded1');
    const label = 'Target band';
    const left = center - (context.measureText(label).width + 67) / 2;
    roundedPath(context, left, 607, 49, 28, 4);
    context.fillStyle = '#355940';
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = '#b7e997';
    context.stroke();
    context.fillStyle = '#cdded1';
    context.fillText(label, left + 67, 621);
  }

  /** Render the board at the container's size and cap backing resolution at two pixels per CSS pixel. */
  function drawBoard(canvas, context, signals) {
    const { width, height } = canvas.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2, 1320 / Math.max(width, height));
    const pixelWidth = Math.max(1, Math.round(width * pixelRatio));
    const pixelHeight = Math.max(1, Math.round(height * pixelRatio));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const scale = Math.min(pixelWidth / boardWidth, pixelHeight / boardHeight);

    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#151b19';
    context.fillRect(0, 0, pixelWidth, pixelHeight);
    context.setTransform(scale, 0, 0, scale,
      (pixelWidth - boardWidth * scale) / 2, (pixelHeight - boardHeight * scale) / 2);
    for (const left of panelLefts.slice(1)) paintConnection(context, left - 29);
    signals.forEach((signal, index) => paintStage(context, panelLefts[index], index + 1, signal));
    paintLegend(context);
  }

  /** Mount native controls and give the canvas the same state descriptions as the visible instruments. */
  function mountPuzzle() {
    const lab = document.querySelector('#bioethanol.lab');
    if (!lab) return;
    const canvas = lab.querySelector('#vessels');
    const sliders = [1, 2, 3].map(stage => lab.querySelector(`#stage-${stage}`));
    const result = lab.querySelector('[data-role="result"]');
    const suggest = lab.querySelector('[data-role="suggest"]');
    const reset = lab.querySelector('[data-role="reset"]');
    if (!canvas || !result || !suggest || !reset || sliders.some(slider => !slider)) return;
    const methodLabel = suggest.textContent;

    const context = canvas.getContext('2d');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let puzzle = newPuzzle();
    let targetSignals = stageSignals(puzzle.settings);
    let visibleSignals = targetSignals;
    let animation = null;
    let frameRequested = false;
    let demoTimer = null;

    /** Queue one frame for state changes and resize events, with no loop once the traces settle. */
    function queueRender() {
      if (!context || frameRequested) return;
      frameRequested = true;
      window.requestAnimationFrame(render);
    }

    /** Ease visible signals to the current controls while the result and controls update immediately. */
    function render(timestamp) {
      frameRequested = false;
      if (animation) {
        const progress = Math.max(0, Math.min(1, (timestamp - animation.started) / adjustmentDuration));
        const eased = 1 - (1 - progress) ** 3;
        visibleSignals = animation.origin.map((signal, index) =>
          signal + (targetSignals[index] - signal) * eased);
        if (progress === 1) animation = null;
      } else {
        visibleSignals = targetSignals;
      }
      drawBoard(canvas, context, visibleSignals);
      if (animation) queueRender();
    }

    /** Keep the sliders, target count, and accessible board description in step with the puzzle. */
    function updateInterface() {
      const descriptions = sliders.map((slider, index) => {
        const value = String(puzzle.settings[index]);
        const status = signalStatus(targetSignals[index]);
        if (slider.value !== value) slider.value = value;
        slider.setAttribute('aria-valuetext', `${value}, signal ${status.toLowerCase()}`);
        return `Stage ${index + 1}: ${status}.`;
      });
      canvas.setAttribute('aria-label', descriptions.join(' '));
      const message = resultMessage(targetSignals);
      if (result.textContent !== message) result.textContent = message;
      const actionLabel = puzzle.demo ? 'Back to mine' : methodLabel;
      if (suggest.textContent !== actionLabel) suggest.textContent = actionLabel;
    }

    /** Apply control changes and restart animation from the exact position already drawn. */
    function showPuzzle(nextPuzzle) {
      puzzle = nextPuzzle;
      targetSignals = stageSignals(puzzle.settings);
      animation = !reducedMotion.matches && targetSignals.some((signal, index) => signal !== visibleSignals[index])
        ? { origin: visibleSignals, started: window.performance.now() }
        : null;
      updateInterface();
      queueRender();
    }

    /** Cancel a waiting demonstration step before changing modes or resetting the controls. */
    function cancelDemoTimer() {
      if (demoTimer === null) return;
      window.clearTimeout(demoTimer);
      demoTimer = null;
    }

    /** Adjust one control at a time and pause briefly so its downstream effects can be seen. */
    function showNextStage() {
      demoTimer = null;
      showPuzzle(advanceDemo(puzzle));
      if (puzzle.demo.nextStage < sliders.length) demoTimer = window.setTimeout(showNextStage, demoInterval);
    }

    /** Complete all remaining demo steps in one update when reduced motion is enabled. */
    function finishDemo() {
      cancelDemoTimer();
      const completedPuzzle = sliders.reduce(currentPuzzle => advanceDemo(currentPuzzle), puzzle);
      showPuzzle(completedPuzzle);
    }

    sliders.forEach((slider, index) => slider.addEventListener('input', () => {
      cancelDemoTimer();
      showPuzzle(changeStage(puzzle, index, Number(slider.value)));
    }));
    suggest.addEventListener('click', () => {
      if (puzzle.demo) {
        cancelDemoTimer();
        showPuzzle(restoreSettings(puzzle));
      } else {
        puzzle = beginDemo(puzzle);
        if (reducedMotion.matches) finishDemo();
        else showNextStage();
      }
    });
    reset.addEventListener('click', () => {
      cancelDemoTimer();
      showPuzzle(newPuzzle());
    });
    reducedMotion.addEventListener('change', () => {
      if (!reducedMotion.matches) return;
      if (demoTimer !== null) {
        finishDemo();
      } else if (animation) {
        animation = null;
        queueRender();
      }
    });
    if (typeof ResizeObserver === 'function') new ResizeObserver(queueRender).observe(canvas);
    window.addEventListener('resize', queueRender);
    updateInterface();
    queueRender();
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { advanceDemo, beginDemo, changeStage, newPuzzle, restoreSettings,
      resultMessage, signalStatus, stageSignals };
  }
  if (typeof document !== 'undefined') mountPuzzle();
}());
