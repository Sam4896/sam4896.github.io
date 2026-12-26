// The site is served directly from disk as well as over HTTPS. Classic scripts
// avoid module fetch restrictions on file URLs.
(function () {
  'use strict';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  /**
   * Run a short search for the current model. Keep the original settings and
   * one bitmap until the visitor restores the original or makes a manual edit.
   * The divider reveals the saved bitmap beside the live, improved drawing.
   */
  function connectTrialSearch(lab, adapter) {
    const run = lab.querySelector('[data-role="search"]');
    const panel = lab.querySelector('.trial-display');
    const progress = panel.querySelector('[data-role="progress"]');
    const meter = panel.querySelector('progress');
    const drawing = lab.querySelector('.drawing');
    const comparison = drawing.querySelector('[data-role="comparison"]');
    const before = comparison.querySelector('[data-role="before"]');
    const split = comparison.querySelector('[data-role="split"]');
    const initialPrompt = progress.textContent;
    const originalLabel = run.textContent;
    let original = null;
    let scheduledFrame = null;

    /** Reveal the requested fraction of the original without rerunning the model. */
    function setDivider() {
      drawing.style.setProperty('--split', split.value + '%');
      split.setAttribute('aria-valuetext', split.value + '% before, ' + (100 - split.valueAsNumber) + '% after');
      comparison.querySelector('.before-label').hidden = split.valueAsNumber < 25;
      comparison.querySelector('.after-label').hidden = split.valueAsNumber > 75;
    }

    /** Cancel playback before edits so a late frame cannot overwrite user input. */
    function clearSearch(restore) {
      if (original === null) return;
      if (scheduledFrame !== null) cancelAnimationFrame(scheduledFrame);
      scheduledFrame = null;
      comparison.hidden = true;
      drawing.classList.remove('comparing');
      drawing.style.removeProperty('--split');
      split.value = '50';
      // Release the backing store. Neither a hidden lab nor an idle page needs it.
      before.width = before.height = 1;
      if (restore) adapter.display(original);
      run.textContent = originalLabel;
      panel.hidden = true;
      original = null;
    }

    /** Play back the best observed settings in order. Skip intermediate draws
     * on slow devices and finish immediately for reduced-motion preferences.
     */
    function startSearch() {
      original = adapter.current();
      adapter.snapshot(before, original);
      const trials = window.exploreTrials(original, adapter.dimensions(original), adapter.propose, adapter.loss);
      const lastIndex = trials.length - 1;
      let visibleState = original;
      const started = performance.now();
      panel.hidden = false;
      meter.hidden = false;
      meter.value = 0;
      run.textContent = 'Back to mine';
      progress.textContent = initialPrompt;
      if (panel.getBoundingClientRect().bottom > window.innerHeight) {
        panel.scrollIntoView({block:'nearest', behavior:reducedMotion.matches ? 'instant' : 'smooth'});
      }

      /** Choose the best state at the current animation time and stop at completion. */
      function showTrials(timestamp) {
        scheduledFrame = null;
        const elapsed = Math.max(0, timestamp - started);
        const index = reducedMotion.matches ? lastIndex : Math.min(lastIndex, Math.floor(elapsed / 47));
        const latest = trials[index];
        if (latest.best !== visibleState) {
          visibleState = latest.best;
          adapter.display(visibleState);
        }
        meter.value = lastIndex ? index / lastIndex : 1;
        if (index < lastIndex) {
          scheduledFrame = requestAnimationFrame(showTrials);
          return;
        }
        meter.hidden = true;
        if (latest.bestLoss >= trials[0].loss) {
          progress.textContent = 'No improvement found. Your settings are unchanged.';
          return;
        }
        progress.textContent = 'Drag the divider to compare your setup with the best result found.';
        comparison.hidden = false;
        drawing.classList.add('comparing');
        setDivider();
      }
      showTrials(started);
    }

    split.addEventListener('input', setDivider);
    run.addEventListener('click', () => {
      if (original === null) startSearch();
      else clearSearch(true);
    });
    lab.addEventListener('input', event => {
      if (event.target !== split) clearSearch(false);
    }, true);
    lab.addEventListener('click', event => {
      // Inspecting the drawing or selecting a different gripper leaves undo available.
      const edit = event.target.closest('#add, #remove, [data-role="reset"], [data-role="suggest"]');
      if (edit && edit.getAttribute('aria-disabled') !== 'true') clearSearch(false);
    }, true);
  }
  window.connectTrialSearch = connectTrialSearch;

  /** Fetch an additional renderer at most once as its section approaches. */
  function loadRenderer(section) {
    if (!section.dataset.renderer) return;
    const script = document.createElement('script');
    script.src = section.dataset.renderer;
    delete section.dataset.renderer;
    script.addEventListener('error', () => {
      section.querySelector('[data-role="result"]').textContent = 'Drawing unavailable. Read the paper below.';
    });
    document.head.append(script);
  }

  const deferredLabs = document.querySelectorAll('[data-renderer]');
  if (!('IntersectionObserver' in window)) {
    deferredLabs.forEach(loadRenderer);
    return;
  }
  const visibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        loadRenderer(entry.target);
        visibility.unobserve(entry.target);
      }
    }
  }, { rootMargin:'120px 0px' });
  deferredLabs.forEach(section => {
    visibility.observe(section);
    section.addEventListener('focusin', () => loadRenderer(section), {once:true});
    section.addEventListener('example-visible', () => loadRenderer(section), {once:true});
  });
}());
