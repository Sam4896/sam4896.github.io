/** Enhance the native homepage section menu and display the reader's scroll progress. */
function initializeHomepageNavigation() {
  const header = document.querySelector('.home-navigation');
  if (!header) return;

  const sectionMenu = header.querySelector('.home-navigation__sections');
  const menuToggle = sectionMenu.querySelector('summary');
  const currentLabel = menuToggle.querySelector('[data-current-section]');
  const sections = Array.from(sectionMenu.querySelectorAll('[data-section]'), link => ({
    link,
    destination: document.getElementById(link.dataset.section),
  })).filter(section => section.destination);
  if (!sections.length) return;

  // Keep the file preview on its current URL, including any theme query parameter.
  if (location.protocol === 'file:') {
    sectionMenu.querySelector('[data-section="updates"]')?.setAttribute('href', '#updates');
  }

  let currentSection = sections.find(section => section.link.hasAttribute('aria-current'));
  let updatePending = false;

  /** Move the current-location indicator and visible label to the supplied section. */
  function showCurrentSection(section) {
    if (section === currentSection) return;
    currentSection?.link.removeAttribute('aria-current');
    section.link.setAttribute('aria-current', 'location');
    currentLabel.textContent = section.link.textContent.trim();
    currentSection = section;
  }

  /** Return the section named by the current fragment, when it belongs to the menu. */
  function findLinkedSection() {
    return sections.find(section => `#${section.destination.id}` === location.hash);
  }

  /** Read section positions, then update the indicator and the page progress bar. */
  function synchronizeScroll() {
    updatePending = false;
    const scrollPosition = window.scrollY;
    const scrollLimit = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const readingLine = header.getBoundingClientRect().bottom + 24;
    const sectionPositions = sections.map(section => section.destination.getBoundingClientRect().top);
    let activeSection = sections[0];

    for (const [index, section] of sections.entries()) {
      if (sectionPositions[index] <= readingLine) activeSection = section;
    }

    if (scrollLimit > 0 && scrollPosition >= scrollLimit - 2) {
      activeSection = sections.at(-1);
    }

    // At the end of the page, the browser may clamp several different anchor
    // jumps to the same scroll position. Honor the requested section there.
    const linkedSection = findLinkedSection();
    if (linkedSection) {
      const { scrollPaddingTop } = getComputedStyle(document.documentElement);
      const { scrollMarginTop } = getComputedStyle(linkedSection.destination);
      const offset = (parseFloat(scrollPaddingTop) || 0) + (parseFloat(scrollMarginTop) || 0);
      const targetPosition = sectionPositions[sections.indexOf(linkedSection)] + scrollPosition - offset;
      const anchorPosition = Math.min(scrollLimit, Math.max(0, targetPosition));
      if (Math.abs(scrollPosition - anchorPosition) <= 3) activeSection = linkedSection;
    }

    showCurrentSection(activeSection);
    const progress = scrollLimit > 0 ? Math.max(0, Math.min(1, scrollPosition / scrollLimit)) : 0;
    header.style.setProperty('--navigation-scroll', progress.toFixed(4));
  }

  /** Coalesce bursts of scroll and resize events into one position check per interval. */
  function scheduleScrollUpdate() {
    if (updatePending) return;
    updatePending = true;
    window.setTimeout(synchronizeScroll, 55);
  }

  /** Reflect direct navigation immediately and measure its position after the browser jumps. */
  function synchronizeHash() {
    const linkedSection = findLinkedSection();
    if (linkedSection) showCurrentSection(linkedSection);
    scheduleScrollUpdate();
  }

  window.addEventListener('scroll', scheduleScrollUpdate, { passive: true });
  window.addEventListener('resize', scheduleScrollUpdate);
  window.addEventListener('load', scheduleScrollUpdate);
  window.addEventListener('pageshow', scheduleScrollUpdate);
  window.addEventListener('hashchange', synchronizeHash);
  // Opening one topic closes its neighbour. On a phone that can move the selected
  // card above the pinned bar, so restore it without interrupting normal scrolling.
  for (const topic of document.querySelectorAll('.work-topic')) {
    topic.addEventListener('toggle', () => {
      if (topic.open) {
        const summary = topic.querySelector('summary');
        const panel = topic.querySelector('.topic-evidence');
        if (summary.getBoundingClientRect().top < header.offsetHeight || panel.getBoundingClientRect().bottom > innerHeight) {
          summary.scrollIntoView({block:'start'});
        }
      }
      scheduleScrollUpdate();
    });
  }
  if ('ResizeObserver' in window) new ResizeObserver(scheduleScrollUpdate).observe(document.body);

  sectionMenu.addEventListener('click', event => {
    // Let the browser activate the link and manage destination focus first.
    if (event.target.closest('a')) window.setTimeout(() => { sectionMenu.open = false; }, 0);
  });

  /** Dismiss the menu when the reader clicks or tabs anywhere outside it. */
  function dismissFromOutside(event) {
    if (sectionMenu.open && !sectionMenu.contains(event.target)) sectionMenu.open = false;
  }

  document.addEventListener('click', dismissFromOutside);
  document.addEventListener('focusin', dismissFromOutside);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !sectionMenu.open) return;
    event.preventDefault();
    sectionMenu.open = false;
    menuToggle.focus();
  });

  synchronizeHash();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeHomepageNavigation, { once: true });
} else {
  initializeHomepageNavigation();
}
