// Keep every example in the HTML so its fragment link also works without JavaScript.
(function () {
  'use strict';
  const carousel = document.getElementById('examples');
  if (!carousel) return;
  const slides = Array.from(carousel.querySelectorAll('.lab'));
  if (!slides.length) return;
  const pager = carousel.querySelector('.case-pager');
  const announcement = carousel.querySelector('[data-live-slide]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const interactiveSelector = 'a, button, input, select, textarea, label, summary, ' +
    '[contenteditable], [tabindex], [role="button"], [role="slider"], [data-role="comparison"]';
  const pointerIntentDistance = 8;
  const swipeDistance = 52;
  const horizontalIntentRatio = 1.4;
  const wheelDistance = 48;
  const wheelQuietTime = 180;
  let activeIndex = -1;
  let drag = null;
  let motion = null;
  let suppressPointerClick = false;
  let lastWheelTime = -Infinity;
  let wheelOffset = 0;
  let wheelCommitted = false;

  /** Exclude controls and the comparison overlay from carousel gestures. */
  function isInteractive(target) {
    const control = target.closest(interactiveSelector);
    return control && control !== carousel && carousel.contains(control);
  }

  /** Settle a slide from the given horizontal offset and starting opacity. */
  function settleSlide(slide, offset, opacity = 1) {
    motion?.cancel();
    if (reducedMotion.matches || !slide.animate) return;
    motion = slide.animate([
      {translate: offset + 'px 0', opacity},
      {translate: '0px 0', opacity: 1}
    ], {duration:180, easing:'ease-out'});
  }

  /** Restore the current slide after a drag; return the gesture for release handling. */
  function clearDrag() {
    const finished = drag;
    drag = null;
    if (!finished?.horizontal) return finished;
    carousel.classList.remove('is-dragging');
    finished.slide.style.translate = '';
    if (carousel.hasPointerCapture?.(finished.pointerId)) {
      carousel.releasePointerCapture(finished.pointerId);
    }
    return finished;
  }

  /** Return an interrupted or unfinished drag to its starting position. */
  function cancelDrag() {
    const canceled = clearDrag();
    if (canceled?.offset) settleSlide(canceled.slide, canceled.offset);
  }

  /** Show a slide by wrapped index. A direction of zero leaves it motionless. */
  function showExample(index, direction = 0) {
    const nextIndex = (index + slides.length) % slides.length;
    if (nextIndex === activeIndex) {
      cancelDrag();
      return;
    }
    const previous = slides[activeIndex];
    const visible = slides[nextIndex];
    clearDrag();
    motion?.cancel();
    // Transfer focus before hiding a focused control in the outgoing example.
    if (previous?.contains(document.activeElement)) carousel.focus({preventScroll:true});
    activeIndex = nextIndex;
    slides.forEach(section => { section.hidden = section !== visible; });
    visible.dispatchEvent(new Event('example-visible'));
    if (announcement) {
      announcement.textContent = visible.dataset.name + ', ' + (activeIndex + 1) + ' of ' + slides.length;
    }
    if (direction) {
      // Align both borders when a switch starts from a partially visible example.
      const bounds = carousel.getBoundingClientRect();
      const header = document.querySelector('.home-navigation')?.getBoundingClientRect().bottom || 0;
      if (bounds.top < header - 1 || bounds.bottom > innerHeight + 1) {
        carousel.scrollIntoView({block:'start', behavior:'instant'});
      }
      settleSlide(visible, direction * 34, 0.88);
      // Keep a shareable slide link without adding a browser history entry for each gesture.
      if (!location.href.startsWith('about:')) history.replaceState(history.state, '', '#' + visible.id);
    }
  }

  /** Read the linked example index. Return -1 for other page anchors. */
  function linkedExampleIndex() {
    return slides.findIndex(section => '#' + section.id === location.hash);
  }

  /** Reveal a linked example before scrolling, since its anchor may have been hidden. */
  function selectLinkedExample() {
    const linkedIndex = linkedExampleIndex();
    if (linkedIndex < 0) return;
    showExample(linkedIndex);
    carousel.scrollIntoView({block:'start'});
  }

  pager.addEventListener('click', event => {
    const button = event.target.closest('button[data-slide]');
    if (!button) return;
    const direction = button.dataset.slide === 'next' ? 1 : -1;
    showExample(activeIndex + direction, direction);
  });
  pager.hidden = false;

  carousel.addEventListener('keydown', event => {
    if (event.target !== carousel && !pager.contains(event.target)) return;
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const destinations = {
      ArrowLeft: activeIndex - 1,
      ArrowRight: activeIndex + 1,
      Home: 0,
      End: slides.length - 1
    };
    if (!Object.hasOwn(destinations, event.key)) return;
    event.preventDefault();
    const nextIndex = destinations[event.key];
    showExample(nextIndex, Math.sign(nextIndex - activeIndex));
  });

  // Observe additional fingers across the page so a pinch can cancel carousel tracking.
  window.addEventListener('pointerdown', event => {
    if (!event.isPrimary) {
      if (drag?.pointerType === event.pointerType) cancelDrag();
      return;
    }
    suppressPointerClick = false;
    cancelDrag();
    if (event.button !== 0 || !carousel.contains(event.target) || isInteractive(event.target)) return;
    drag = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      startX: event.clientX,
      startY: event.clientY,
      slide: slides[activeIndex],
      horizontal: false,
      offset: 0
    };
  }, true);

  window.addEventListener('pointermove', event => {
    if (drag?.pointerId !== event.pointerId) return;
    if (event.isTrusted && event.pointerType === 'mouse' && !(event.buttons & 1)) {
      cancelDrag();
      return;
    }
    const horizontal = event.clientX - drag.startX;
    const vertical = event.clientY - drag.startY;
    if (!drag.horizontal) {
      if (Math.abs(horizontal) < Math.max(pointerIntentDistance, horizontalIntentRatio * Math.abs(vertical))) {
        if (Math.abs(vertical) >= pointerIntentDistance) cancelDrag();
        return;
      }
      drag.horizontal = true;
      suppressPointerClick = true;
      motion?.cancel();
      carousel.classList.add('is-dragging');
      // Capture after horizontal intent so taps still reach their original targets.
      if (event.isTrusted) carousel.setPointerCapture?.(event.pointerId);
    }
    if (!reducedMotion.matches) {
      // Resist the drag so the full example stays readable until release.
      drag.offset = Math.max(-40, Math.min(40, horizontal * 0.35));
      drag.slide.style.translate = drag.offset + 'px 0';
    }
  });

  window.addEventListener('pointerup', event => {
    if (drag?.pointerId !== event.pointerId) return;
    const horizontal = event.clientX - drag.startX;
    const vertical = event.clientY - drag.startY;
    if (Math.abs(horizontal) >= Math.max(swipeDistance, horizontalIntentRatio * Math.abs(vertical))) {
      suppressPointerClick = true;
      const direction = -Math.sign(horizontal);
      showExample(activeIndex + direction, direction);
    } else {
      cancelDrag();
    }
  });
  window.addEventListener('pointercancel', event => {
    if (drag?.pointerId === event.pointerId) cancelDrag();
  });
  carousel.addEventListener('lostpointercapture', event => {
    if (event.target === carousel && drag?.pointerId === event.pointerId) cancelDrag();
  });
  window.addEventListener('blur', cancelDrag);
  window.addEventListener('click', event => {
    // Preserve keyboard activation (detail zero) and fresh pointer presses.
    if (!suppressPointerClick || !event.detail) return;
    suppressPointerClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  carousel.addEventListener('wheel', event => {
    // Trackpad momentum arrives as multiple events. Wait for a quiet gap before stepping again.
    if (event.timeStamp - lastWheelTime >= wheelQuietTime) {
      wheelOffset = 0;
      wheelCommitted = false;
    }
    lastWheelTime = event.timeStamp;
    const deltaMode = event.deltaMode;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || drag || isInteractive(event.target) ||
        !event.deltaX || Math.abs(event.deltaX) < horizontalIntentRatio * Math.abs(event.deltaY)) {
      wheelOffset = 0;
      return;
    }
    event.preventDefault();
    if (wheelCommitted) return;
    const pixelsPerUnit = deltaMode === 1 ? 16 : deltaMode === 2 ? carousel.clientWidth : 1;
    wheelOffset += event.deltaX * pixelsPerUnit;
    if (Math.abs(wheelOffset) < wheelDistance) return;
    wheelCommitted = true;
    const direction = Math.sign(wheelOffset);
    showExample(activeIndex + direction, direction);
  }, {passive:false});

  reducedMotion.addEventListener('change', () => {
    if (!reducedMotion.matches) return;
    motion?.cancel();
    if (drag?.horizontal) drag.slide.style.translate = '';
  });

  window.addEventListener('hashchange', selectLinkedExample);
  showExample(Math.max(0, linkedExampleIndex()));
  selectLinkedExample();
}());
