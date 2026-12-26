// Observe portfolio interactions only while the caller has enabled measurement.
(function () {
  'use strict';

  const portfolioActions = new Set([
    'view_experience', 'explore_cases', 'view_projects', 'view_research', 'view_updates',
    'view_resume', 'download_resume', 'print_resume', 'view_contact', 'contact_email',
    'view_linkedin', 'view_scholar', 'view_mature_ai', 'view_paper', 'view_source',
    'view_project', 'read_update'
  ]);
  const caseIds = new Set(['carbon-fiber', 'optical-glass', 'bioethanol']);
  const projectIds = new Set(['ai-mag', 'robotics', 'system-identification', 'xml-parser', 'fpga', 'fitr-bo']);
  const paperIds = new Set([
    ...caseIds, 'fitr', 'boing', 'missing-measurements', 'quality-prediction', 'system-identification'
  ]);
  const featureIds = new Set(['featured-marine', 'featured-systems', 'featured-research']);
  const manualTriggers = new Set(['dot', 'keyboard', 'swipe']);
  const automaticTriggers = new Set(['timer', 'scroll']);

  const sectionSelectors = [
    ['hero', '.opening'], ['experience', '.cv-experience'], ['cases', '#examples, main > .lab'],
    ['projects', '#projects, .resume:not(.embedded) .cv-selected'], ['research', '#research'],
    ['updates', '#updates'], ['resume', '.resume:not(.embedded) .resume-heading'],
    ['skills', '.cv-skills'], ['education', '.cv-education'],
    ['contact', '#contact'], ['archive', '.archive'], ['article', '.reading']
  ];
  // Resolve the closest action area before falling back to the full résumé.
  const placementSelectors = [
    ['cases', '.lab, #examples'], ['projects', '#projects, .cv-selected'], ['hero', '.opening'],
    ['experience', '#work'], ['resume', '.resume'], ['research', '#research'], ['updates', '#updates'],
    ['contact', '#contact'], ['navigation', '.mast, .home-navigation'], ['archive', '.archive'], ['article', '.reading']
  ];
  const demoButtons = [
    ['example', '[data-role="suggest"]'], ['reset', '[data-role="reset"]'],
    ['add_gripper', '#add'], ['remove_gripper', '#remove'], ['select_gripper', '#grips button']
  ];

  /** Return whether enough of the element is visible to read in the current viewport. */
  function isVisible(element, viewportWidth, viewportHeight) {
    if (element.closest('[hidden]')) return false;
    const bounds = element.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return false;
    const visibleWidth = Math.min(bounds.right, viewportWidth) - Math.max(bounds.left, 0);
    const visibleHeight = Math.min(bounds.bottom, viewportHeight) - Math.max(bounds.top, 0);
    // Measure against the smaller height so long sections qualify on narrow screens.
    return visibleWidth >= Math.min(bounds.width, viewportWidth) * 0.5 &&
      visibleHeight >= Math.min(bounds.height, viewportHeight) * 0.25;
  }

  /**
   * Send allowlisted events to record(name, parameters). The optional test flag admits synthetic
   * browser input for the local inspector. The returned function stops and clears this observation.
   */
  window.observePortfolio = function observePortfolio(record, allowSimulatedInput = false) {
    const listeners = new AbortController();
    const {signal} = listeners;
    const startedCases = new Set();
    const automaticFeatures = new Set();
    const repeatingRanges = new WeakSet();
    const visibilityTargets = new Map();
    let visibilityFrame = null;

    for (const [sectionId, selector] of sectionSelectors) {
      const section = document.querySelector(selector);
      if (section) visibilityTargets.set(section, ['section_view', {section_id:sectionId, placement:sectionId}]);
    }
    for (const caseId of caseIds) {
      const workbench = document.querySelector('.lab#' + caseId + ' .workbench');
      if (workbench) visibilityTargets.set(workbench, ['demo_view', {case_id:caseId, placement:'cases'}]);
    }

    /** Emit each pending exposure once when there is enough visible content in a foreground tab. */
    function checkVisibility() {
      visibilityFrame = null;
      if (signal.aborted || document.hidden) return;
      const {clientWidth, clientHeight} = document.documentElement;
      if (!clientWidth || !clientHeight) return;
      for (const [element, exposure] of visibilityTargets) {
        if (!isVisible(element, clientWidth, clientHeight)) continue;
        visibilityTargets.delete(element);
        record(...exposure);
      }
    }

    /** Batch scroll, resize and carousel updates into one geometry read per frame. */
    function scheduleVisibility() {
      if (!signal.aborted && !document.hidden && visibilityTargets.size && visibilityFrame === null) {
        visibilityFrame = window.requestAnimationFrame(checkVisibility);
      }
    }

    /** Return the enabled event target for trusted input, including a clicked SVG child. */
    function inputTarget(event) {
      if (signal.aborted || document.hidden || (!event.isTrusted && allowSimulatedInput !== true)) return null;
      return event.target instanceof Element && !event.target.closest('[hidden]') ? event.target : null;
    }

    /** Count the first intentional interaction for a known case in this observation. */
    function startDemo(caseId) {
      if (!startedCases.has(caseId)) {
        startedCases.add(caseId);
        record('demo_start', {case_id:caseId, placement:'cases'});
      }
    }

    /** Record a named demo operation without any control values. */
    function demoAction(caseId, action) {
      startDemo(caseId);
      if (!signal.aborted) record('demo_action', {case_id:caseId, placement:'cases', action});
    }

    /** Report an allowlisted action control, or map a demo button to a named operation. */
    function onClick(event) {
      const target = inputTarget(event);
      if (!target || (event.type === 'auxclick' && event.button !== 1)) return;
      const control = target.closest('a, button, summary[data-topic]');
      if (!control || control.matches(':disabled, [aria-disabled="true"]')) return;
      // Only count an expansion. A closing tap should not double the apparent interest.
      if (control.matches('summary[data-topic]')) {
        const topic = control.dataset.topic;
        if (!control.parentElement.open && ['industry','research','software'].includes(topic)) {
          record('view_experience', {placement:'experience', topic_id:topic});
        }
        return;
      }
      const eventName = control.dataset.action;
      const lab = control.closest('.lab');
      if (portfolioActions.has(eventName)) {
        const placement = placementSelectors.find(([, selector]) => control.closest(selector))?.[0];
        if (!placement || (event.type === 'auxclick' && !control.matches('a'))) return;
        const parameters = {placement};
        if (eventName === 'view_paper' && paperIds.has(control.dataset.paper)) parameters.paper_id = control.dataset.paper;
        if (eventName === 'view_project' && projectIds.has(control.dataset.project)) parameters.project_id = control.dataset.project;
        if (caseIds.has(lab?.id)) parameters.case_id = lab.id;
        record(eventName, parameters);
        return;
      }
      if (event.type !== 'click' || !caseIds.has(lab?.id) || !control.matches('button')) return;
      if (control.matches('[data-role="search"]')) {
        // The trial panel's visibility identifies whether this click starts a search or restores prior settings.
        demoAction(lab.id, lab.querySelector('.trial-display')?.hidden === false ? 'restore' : 'optimize');
        return;
      }
      const action = demoButtons.find(([, selector]) => control.matches(selector))?.[0];
      if (action) demoAction(lab.id, action);
    }

    /** Suppress changes from a held range key after the initial key press. */
    function onRangeKey(event) {
      const target = inputTarget(event);
      if (!target?.matches('.lab input[type="range"]')) return;
      if (event.type === 'keydown' && event.repeat) repeatingRanges.add(target);
      else repeatingRanges.delete(target);
    }

    /** Count a demo start when a range first moves, even if the drag returns to its starting point. */
    function onRangeInput(event) {
      const target = inputTarget(event);
      if (!target?.matches('input[type="range"]')) return;
      const caseId = target.closest('.lab')?.id;
      if (caseIds.has(caseId)) startDemo(caseId);
    }

    /** Report a committed range adjustment. Dragging only emits after the control commits. */
    function onRangeChange(event) {
      const target = inputTarget(event);
      if (!target?.matches('input[type="range"]') || repeatingRanges.has(target)) return;
      const caseId = target.closest('.lab')?.id;
      if (caseIds.has(caseId)) demoAction(caseId, target.dataset.role === 'split' ? 'compare' : 'adjust');
    }

    /** Classify the opening gallery event using only its allowlisted card and trigger. */
    function onFeatureChange(event) {
      if (signal.aborted || document.hidden || !(event.target instanceof Element) ||
          !event.target.matches('.featured-work')) return;
      const {card, trigger} = event.detail || {};
      if (!featureIds.has(card)) return;
      const parameters = {feature_id:card, placement:'hero', trigger};
      if (manualTriggers.has(trigger)) record('feature_select', parameters);
      if (automaticTriggers.has(trigger) && !automaticFeatures.has(card)) {
        automaticFeatures.add(card);
        record('feature_auto', parameters);
      }
    }

    document.addEventListener('click', onClick, {capture:true, signal});
    document.addEventListener('auxclick', onClick, {capture:true, signal});
    document.addEventListener('keydown', onRangeKey, {capture:true, signal});
    document.addEventListener('keyup', onRangeKey, {capture:true, signal});
    document.addEventListener('focusout', onRangeKey, {capture:true, signal});
    document.addEventListener('input', onRangeInput, {capture:true, signal});
    document.addEventListener('change', onRangeChange, {capture:true, signal});
    document.addEventListener('feature-change', onFeatureChange, {signal});
    document.addEventListener('example-visible', scheduleVisibility, {capture:true, signal});
    document.addEventListener('visibilitychange', scheduleVisibility, {signal});
    window.addEventListener('scroll', scheduleVisibility, {passive:true, signal});
    window.addEventListener('resize', scheduleVisibility, {signal});
    const layoutObserver = typeof window.ResizeObserver === 'function' ? new window.ResizeObserver(scheduleVisibility) : null;
    layoutObserver?.observe(document.body);
    scheduleVisibility();

    /** Remove every source of events and cancel a frame queued before consent was withdrawn. */
    return function stopObserving() {
      if (signal.aborted) return;
      listeners.abort();
      layoutObserver?.disconnect();
      if (visibilityFrame !== null) window.cancelAnimationFrame(visibilityFrame);
      visibilityTargets.clear();
      startedCases.clear();
      automaticFeatures.clear();
    };
  };
}());
