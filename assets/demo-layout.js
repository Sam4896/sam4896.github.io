// Size demo results before navigating to another section or loading the drawing scripts.
(function () {
  'use strict';
  // Keep the result available on smaller screens without pushing working controls out of view.
  const compact = window.matchMedia('(max-height: 540px), (max-width: 860px) and (max-height: 759px), (max-width: 355px) and (max-height: 825px)');

  /** Allow a deliberate expansion until the available space crosses the breakpoint again. */
  function setImpactLayout() {
    for (const note of document.querySelectorAll('.impact-note')) {
      note.classList.toggle('compact', compact.matches);
      note.open = !compact.matches;
    }
  }
  setImpactLayout();
  compact.addEventListener('change', setImpactLayout);
}());
