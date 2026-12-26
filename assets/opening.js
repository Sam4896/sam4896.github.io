// Keep the opening gallery independent of the three hands-on industry examples.
(function () {
  'use strict';
  const gallery = document.querySelector('.featured-work');
  const controls = gallery.querySelector('.feature-dots');
  const dots = Array.from(controls.querySelectorAll('button'));
  const cards = dots.map(button => document.getElementById(button.getAttribute('aria-controls')));
  const research = document.querySelector('#research .paper-reel');
  const examples = document.getElementById('examples');
  const rendererUrl = new URL('carbon.js', document.currentScript.src);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Keep the hero switch and both paper timelines synchronized at the same playback speed.
  const batteryMilliseconds = 5000;
  const liftMilliseconds = 875;
  const researchSpeed = 1.5;
  const researchMilliseconds = 16000 / researchSpeed;
  // Hold the final paper before the CSS loop fades back to the first question.
  const lastPaperHold = researchMilliseconds * 0.94;
  research.style.setProperty('--reel-duration', (20000 / researchSpeed) + 'ms');
  gallery.style.setProperty('--reel-duration', researchMilliseconds + 'ms');
  gallery.style.setProperty('--lift-time', liftMilliseconds + 'ms');
  let activeIndex = 0;
  let manuallySelected = false;
  let hovering = false;
  let hasKeyboardFocus = false;
  let galleryVisible = false;
  let researchVisible = false;
  let firstScroll = true;
  let scrollRequested = false;
  let elapsed = 0;
  let startedAt = null;
  let switchTimer;
  let gesture;
  let proximity;
  let requested = false;
  let drawingFailed = false;

  /** Give each reel its own animation clock and canvas, shared only with its two stories. */
  function createReelPlayer(reel) {
    const forming = reel.querySelector('.forming-story');
    const supported = Boolean(forming.getAnimations && CSS.supports('font-size','1cqw'));
    let timer;
    let drawSheet;
    let selectedPreviously = false;

    /** Synchronize the physical illustration with its chapter. The animation
     * clock freezes when paused, preserving the position on tab or scroll changes.
     * Between motion segments the next wake-up is scheduled directly.
     */
    function updateFigure() {
      const chapter = forming.getAnimations()[0];
      if (!chapter) return;
      if (chapter.currentTime === null) {
        // Some engines need a first paint before assigning the timeline start.
        timer = window.setTimeout(updateFigure, 50);
        return;
      }
      const {duration, delay} = chapter.effect.getTiming();
      const elapsed = (chapter.currentTime - delay) % duration;
      const prepare = duration * 0.96;
      const moveStart = duration * 0.04;
      const moveEnd = duration * 0.14;
      let wait;
      if (elapsed < moveStart || elapsed >= prepare) {
        drawSheet(0);
        wait = moveStart - elapsed + (elapsed >= prepare ? duration : 0);
      } else if (elapsed < moveEnd) {
        drawSheet((elapsed - moveStart) / (moveEnd - moveStart));
        wait = 1000 / 24;
      } else {
        if (elapsed < duration / 2) drawSheet(1);
        wait = prepare - elapsed;
      }
      timer = window.setTimeout(updateFigure, Math.max(25, wait));
    }

    /** Keep the outgoing layout frozen through its fade, then rewind only on re-entry. */
    return function setPlayback(selected, playing) {
      window.clearTimeout(timer);
      if (drawSheet === undefined && window.createFormingFigure && supported && selected && playing) {
        drawSheet = window.createFormingFigure(forming.querySelector('canvas'));
      }
      // The first illustration is SVG and can start while the sheet renderer loads.
      const enabled = supported && !reducedMotion.matches && !drawingFailed && drawSheet !== null;
      reel.classList.toggle('reel-ready', enabled);
      if (enabled && selected && !selectedPreviously) {
        for (const animation of reel.getAnimations({subtree:true})) animation.currentTime = 0;
      }
      selectedPreviously = selected;
      reel.classList.toggle('reel-running', enabled && selected && playing);
      if (enabled && selected && playing && drawSheet) updateFigure();
    };
  }

  const playFeature = createReelPlayer(gallery.querySelector('.paper-reel'));
  const playResearch = createReelPlayer(research);

  /** Load the common drawing library only on demand. The first card needs just its SVG. */
  function prepareDrawings() {
    if (requested) return;
    requested = true;
    proximity?.disconnect();
    examples.removeEventListener('focusin', prepareDrawings);
    const script = document.createElement('script');
    script.src = rendererUrl.href;
    script.addEventListener('load', syncVisibility);
    script.addEventListener('error', () => {
      drawingFailed = true;
      syncVisibility();
      examples.querySelector('[data-role="result"]').textContent = 'Drawing unavailable. Read the paper below.';
    });
    document.head.append(script);
  }

  /** Count visible reading time only. Hovering over a card holds the current slide. */
  function stopCountdown() {
    clearTimeout(switchTimer);
    if (startedAt !== null) elapsed += performance.now() - startedAt;
    startedAt = null;
  }

  /** Synchronize both reels and the switching timer after visibility or input changes. */
  function syncVisibility() {
    stopCountdown();
    const inView = galleryVisible && !document.hidden;
    const automatic = !manuallySelected && !reducedMotion.matches;
    const rotating = inView && automatic && !hovering && !hasKeyboardFocus && !gesture;
    const duration = activeIndex === 0 ? batteryMilliseconds : researchMilliseconds;
    gallery.style.setProperty('--card-time', duration + 'ms');
    gallery.classList.toggle('in-view', inView);
    gallery.classList.toggle('auto', automatic);
    gallery.classList.toggle('rotating', rotating);

    if (inView && activeIndex === 1 && !reducedMotion.matches) prepareDrawings();
    const holdFinalPaper = activeIndex === 1 && automatic && elapsed >= lastPaperHold;
    playFeature(activeIndex === 1, inView && !holdFinalPaper && (rotating || manuallySelected));
    playResearch(true, researchVisible && !document.hidden);
    if (!rotating) return;
    startedAt = performance.now();
    if (activeIndex === 1 && !holdFinalPaper) {
      switchTimer = setTimeout(syncVisibility, Math.ceil(lastPaperHold - elapsed));
      return;
    }
    // An early scroll may shorten the hold, but never interrupt the lift itself.
    const deadline = scrollRequested ? liftMilliseconds : duration;
    switchTimer = setTimeout(() => selectCard(1 - activeIndex, scrollRequested ? 'scroll' : 'timer'),
      Math.max(0, Math.ceil(deadline - elapsed)));
  }

  /** Switch cards without moving the page. A manual selection takes precedence over autoplay. */
  function selectCard(index, trigger) {
    stopCountdown();
    const previousDwell = Math.round(elapsed);
    firstScroll = false;
    scrollRequested = false;
    manuallySelected = trigger !== 'timer' && trigger !== 'scroll';
    activeIndex = index;
    elapsed = 0;
    cards.forEach((card, position) => {
      card.setAttribute('aria-hidden', String(position !== index));
      dots[position].setAttribute('aria-pressed', String(position === index));
    });
    syncVisibility();
    // A future metrics listener can distinguish explicit choices from automatic changes.
    // Nothing is stored or sent by the preview.
    gallery.dispatchEvent(new CustomEvent('feature-change', {
      bubbles:true, detail:{card:cards[index].id, trigger, previousDwell}
    }));
  }

  dots.forEach((dot, index) => {
    dot.addEventListener('click', () => selectCard(index, 'dot'));
  });
  controls.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - activeIndex;
    selectCard(index, 'keyboard');
    dots[index].focus({preventScroll:true});
  });
  controls.addEventListener('focusin', () => { hasKeyboardFocus = true; syncVisibility(); });
  controls.addEventListener('focusout', () => { hasKeyboardFocus = false; syncVisibility(); });
  gallery.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') { hovering = true; syncVisibility(); }
  });
  gallery.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') { hovering = false; syncVisibility(); }
  });
  gallery.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || controls.contains(event.target)) return;
    gesture = {pointer:event.pointerId, startX:event.clientX, startY:event.clientY};
    if (event.isTrusted) gallery.setPointerCapture(event.pointerId);
    syncVisibility();
  });

  /** Only purposeful horizontal gestures select a card. Native vertical scrolling stays free. */
  function finishGesture(event) {
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const horizontal = Math.abs(event.clientX - gesture.startX);
    const vertical = Math.abs(event.clientY - gesture.startY);
    gesture = null;
    if (event.type === 'pointerup' && horizontal >= 36 && horizontal > vertical * 1.4) {
      selectCard(1 - activeIndex, 'swipe');
    } else {
      syncVisibility();
    }
  }
  for (const event of ['pointerup','pointercancel','lostpointercapture']) gallery.addEventListener(event, finishGesture);

  /** Advance on the first downward scroll only if most of the opening card remains readable. */
  function onFirstScroll() {
    if (!firstScroll || reducedMotion.matches || window.scrollY < 32) return;
    firstScroll = false;
    const bounds = gallery.getBoundingClientRect();
    const shown = Math.min(innerHeight, bounds.bottom) - Math.max(0, bounds.top);
    if (!galleryVisible || shown < bounds.height * .6 || manuallySelected || hasKeyboardFocus) return;
    scrollRequested = true;
    syncVisibility();
  }

  controls.hidden = false;
  window.addEventListener('scroll', onFirstScroll, {passive:true});
  document.addEventListener('visibilitychange', syncVisibility);
  reducedMotion.addEventListener('change', syncVisibility);
  if ('IntersectionObserver' in window) {
    const visibility = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === gallery) galleryVisible = entry.intersectionRatio >= .5;
        if (entry.target === research) researchVisible = entry.isIntersecting;
      }
      syncVisibility();
    }, {threshold:[0,.5]});
    visibility.observe(gallery);
    visibility.observe(research);
    proximity = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) prepareDrawings();
    }, {rootMargin:'540px 0px'});
    proximity.observe(examples);
    proximity.observe(research);
    examples.addEventListener('focusin', prepareDrawings);
  } else {
    galleryVisible = true;
    researchVisible = true;
    prepareDrawings();
  }
  if (['#examples','#carbon-fiber','#research'].includes(location.hash)) prepareDrawings();
  syncVisibility();
}());
