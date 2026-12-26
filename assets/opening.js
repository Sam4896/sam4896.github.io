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
  let researchVisible = false;
  let elapsed = 0;
  let startedAt = null;
  let switchTimer;
  let gesture;
  let proximity;
  let requested = false;
  let drawingFailed = false;
  let researchStylesReady = false;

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
      const enabled = supported && researchStylesReady && !reducedMotion.matches && !drawingFailed && drawSheet !== null;
      reel.classList.toggle('reel-ready', enabled);
      if (enabled && selected && !selectedPreviously) {
        for (const animation of reel.getAnimations({subtree:true})) animation.currentTime = 0;
      }
      selectedPreviously = selected;
      reel.classList.toggle('reel-running', enabled && selected && playing);
      if (enabled && selected && playing && drawSheet) updateFigure();
    };
  }

  const playResearch = createReelPlayer(research);

  /** Load the common drawing library only on demand. The opening has its own lightweight drawing. */
  function prepareDrawings() {
    if (requested) return;
    requested = true;
    proximity?.disconnect();
    examples.removeEventListener('focusin', prepareDrawings);
    // Until the animation stylesheet arrives, both real citations remain readable.
    const motion = document.createElement('link');
    motion.rel = 'stylesheet';
    motion.href = new URL('research-motion.css', rendererUrl).href;
    motion.addEventListener('load', () => {
      researchStylesReady = true;
      syncVisibility();
    });
    document.head.append(motion);
    // Fetch in parallel, then initialise the shared search before the renderers use it.
    for (const asset of ['search.js', 'trials.js', 'carbon.js']) {
      const script = document.createElement('script');
      script.async = false;
      script.src = new URL(asset, rendererUrl).href;
      if (asset === 'carbon.js') script.addEventListener('load', syncVisibility);
      script.addEventListener('error', () => {
        drawingFailed = true;
        syncVisibility();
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
    const inView = galleryVisible && !document.hidden;
    const automatic = !manuallySelected && !reducedMotion.matches;
    const rotating = inView && automatic && !hasKeyboardFocus && !gesture;
    gallery.style.setProperty('--card-time', chapterMilliseconds + 'ms');
    gallery.classList.toggle('in-view', inView);
    gallery.classList.toggle('auto', automatic);
    gallery.classList.toggle('rotating', rotating);

    playResearch(true, researchVisible && !document.hidden);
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
  if (['#examples','#carbon-fiber','#optical-glass','#bioethanol','#research'].includes(location.hash)) prepareDrawings();
  syncVisibility();
}());
