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

  // Scale the visible time, model motion and fades together. A manual selection still holds.
  const speed = Number(gallery.dataset.speed);
  const chapterMilliseconds = 5000 / speed;
  gallery.style.setProperty('--journey-speed', speed);
  const researchSpeed = 1.5;
  research.style.setProperty('--reel-duration', (20000 / researchSpeed) + 'ms');
  let activeIndex = 0;
  let manuallySelected = false;
  let hasKeyboardFocus = false;
  let galleryVisible = false;
  let elapsed = 0;
  let startedAt = null;
  let switchTimer;
  let gesture;
  let proximity;
  let requested = false;
  let researchStylesReady = false;

  /** Keep the two research stories on one clock, independent of the opening gallery. */
  function createReelPlayer(reel) {
    const forming = reel.querySelector('.forming-story');
    let timer;
    let drawSheet;

    /** Synchronize the physical illustration with its chapter. The animation
     * clock freezes when paused, preserving the position on tab or scroll changes.
     * Between motion segments the next wake-up is scheduled directly.
     */
    function updateFigure() {
      // In the quiet sequence the grippers hold still while the citations crossfade.
      if (reducedMotion.matches || !forming.getAnimations) {
        drawSheet(1);
        return;
      }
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

    /** Start on entry and pause offscreen. Let the CSS timeline drive both papers
     * even if another demo script fails or the canvas is unavailable. */
    return function setPlayback(playing) {
      window.clearTimeout(timer);
      reel.classList.toggle('reel-ready', researchStylesReady);
      reel.classList.toggle('reel-running', researchStylesReady && playing);
      if (!playing || !researchStylesReady) return;
      if (drawSheet === undefined && window.createFormingFigure) {
        drawSheet = window.createFormingFigure(forming.querySelector('canvas'));
        if (!drawSheet) reel.classList.add('no-material');
      }
      if (drawSheet) updateFigure();
    };
  }

  const playResearch = createReelPlayer(research);

  /** Retry one transient stylesheet failure. Static citations remain available while offline. */
  function loadResearchStyles(retry = false) {
    const motion = document.createElement('link');
    motion.rel = 'stylesheet';
    motion.href = new URL('research-motion.css' + (retry ? '?retry=1' : ''), rendererUrl).href;
    motion.onload = () => {
      researchStylesReady = true;
      syncVisibility();
    };
    if (!retry) motion.onerror = () => setTimeout(() => loadResearchStyles(true), 500);
    document.head.append(motion);
  }

  /** Load the common drawing library only on demand. The opening has its own lightweight drawing. */
  function prepareDrawings() {
    if (requested) return;
    requested = true;
    proximity?.disconnect();
    examples.removeEventListener('focusin', prepareDrawings);
    loadResearchStyles();
    // Fetch in parallel, then initialise the shared search before the renderers use it.
    for (const asset of ['search.js', 'trials.js', 'carbon.js']) {
      const script = document.createElement('script');
      script.async = false;
      script.src = new URL(asset, rendererUrl).href;
      if (asset === 'carbon.js') script.addEventListener('load', syncVisibility);
      script.addEventListener('error', () => {
        if (asset === 'carbon.js') research.classList.add('no-material');
        examples.querySelector('[data-role="result"]').textContent = 'Drawing unavailable. Read the paper below.';
      });
      document.head.append(script);
    }
  }

  /** Keep elapsed visible time when focus, gestures or visibility interrupt playback. */
  function stopCountdown() {
    clearTimeout(switchTimer);
    if (startedAt !== null) elapsed += performance.now() - startedAt;
    startedAt = null;
  }

  /** Coordinate the timeline and the research illustration with their own visibility. */
  function syncVisibility() {
    stopCountdown();
    // A mobile jump can finish loading the reel before the observer reports its new position.
    // Read the current bounds before writing any classes so a stale callback cannot pause it.
    const bounds = research.getBoundingClientRect();
    const researchVisible = bounds.top < window.innerHeight && bounds.bottom > 0;
    const inView = galleryVisible && !document.hidden;
    const automatic = !manuallySelected && !reducedMotion.matches;
    const rotating = inView && automatic && !hasKeyboardFocus && !gesture;
    gallery.style.setProperty('--card-time', chapterMilliseconds + 'ms');
    gallery.classList.toggle('in-view', inView);
    gallery.classList.toggle('auto', automatic);
    gallery.classList.toggle('rotating', rotating);

    playResearch(researchVisible && !document.hidden);
    if (!rotating) return;
    startedAt = performance.now();
    switchTimer = setTimeout(() => selectCard((activeIndex + 1) % cards.length, 'timer'),
      Math.max(0, Math.ceil(chapterMilliseconds - elapsed)));
  }

  /** Switch cards without moving the page. A manual selection takes precedence over autoplay. */
  function selectCard(index, trigger) {
    stopCountdown();
    const previousDwell = Math.round(elapsed);
    manuallySelected = trigger !== 'timer';
    gallery.dataset.chapter = cards[index].id;
    activeIndex = index;
    elapsed = 0;
    cards.forEach((card, position) => {
      card.setAttribute('aria-hidden', String(position !== index));
      dots[position].setAttribute('aria-pressed', String(position === index));
    });
    syncVisibility();
    // Motion and the opt-in observer distinguish deliberate input from automatic transitions.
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
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1
      : (activeIndex + step + cards.length) % cards.length;
    selectCard(index, 'keyboard');
    dots[index].focus({preventScroll:true});
  });
  controls.addEventListener('focusin', () => { hasKeyboardFocus = true; syncVisibility(); });
  controls.addEventListener('focusout', () => { hasKeyboardFocus = false; syncVisibility(); });
  gallery.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || controls.contains(event.target)) return;
    gesture = {pointer:event.pointerId, startX:event.clientX, startY:event.clientY};
    if (event.isTrusted) gallery.setPointerCapture(event.pointerId);
    syncVisibility();
  });

  /** Only purposeful horizontal gestures select a card. Native vertical scrolling stays free. */
  function finishGesture(event) {
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const displacement = event.clientX - gesture.startX;
    const horizontal = Math.abs(displacement);
    const vertical = Math.abs(event.clientY - gesture.startY);
    gesture = null;
    if (event.type === 'pointerup' && horizontal >= 36 && horizontal > vertical * 1.4) {
      const step = displacement < 0 ? 1 : -1;
      selectCard((activeIndex + step + cards.length) % cards.length, 'swipe');
    } else {
      syncVisibility();
    }
  }
  for (const event of ['pointerup','pointercancel','lostpointercapture']) gallery.addEventListener(event, finishGesture);

  // The text and buttons are server rendered. Only request the three decorative
  // illustrations as their cards approach the viewport, including in file previews.
  const artwork = gallery.ownerDocument.querySelectorAll('.topic-art img[data-art]');
  if ('IntersectionObserver' in window) {
    const nearCard = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        nearCard.unobserve(entry.target);
        entry.target.src = new URL(entry.target.dataset.art, rendererUrl).href;
      }
    }, {rootMargin:'160px 0px'});
    for (const image of artwork) nearCard.observe(image);
  } else {
    for (const image of artwork) image.src = new URL(image.dataset.art, rendererUrl).href;
  }

  controls.hidden = false;
  document.addEventListener('visibilitychange', syncVisibility);
  window.addEventListener('scrollend', syncVisibility, {passive:true});
  window.addEventListener('pageshow', syncVisibility);
  window.addEventListener('hashchange', () => {
    if (location.hash === '#research') prepareDrawings();
    syncVisibility();
  });
  reducedMotion.addEventListener('change', syncVisibility);
  if ('IntersectionObserver' in window) {
    const visibility = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === gallery) galleryVisible = entry.intersectionRatio >= .5;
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
    prepareDrawings();
  }
  if (['#examples','#carbon-fiber','#optical-glass','#bioethanol','#research'].includes(location.hash)) prepareDrawings();
  syncVisibility();
}());
