// Apply the preference before the stylesheet paints. Local files may each have
// their own storage area, so local document links also carry the chosen mode.
(function () {
  'use strict';
  const page = document.documentElement;
  const preferenceKey = 'portfolio-theme';
  const localFile = location.protocol === 'file:';
  let preference = localFile ? new URL(location.href).searchParams.get('theme') : null;
  try {
    preference ??= localStorage.getItem(preferenceKey);
  } catch {
    // Browsers can disallow storage for local documents. The switch still works.
  }
  page.dataset.theme = preference === 'dark' ? 'dark' : 'light';

  /** Label the action and keep navigation consistent with the currently visible mode. */
  function synchronizeTheme() {
    const light = page.dataset.theme === 'light';
    const control = document.getElementById('theme');
    const label = light ? 'Switch to dark mode' : 'Switch to light mode';
    control.setAttribute('aria-label', label);
    control.title = label;
    document.querySelector('meta[name="theme-color"]').content = light ? '#fafaf6' : '#111413';
    if (!localFile) return;

    for (const link of document.links) {
      if (link.protocol !== 'file:' || link.hasAttribute('download') || link.getAttribute('href').startsWith('#')) continue;
      const destination = new URL(link.href);
      destination.searchParams.set('theme', page.dataset.theme);
      link.href = destination.href;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    synchronizeTheme();
    const printButton = document.getElementById('print');
    const resume = document.querySelector('.resume');
    if (resume) {
      const screenTitle = document.title;
      window.addEventListener('beforeprint', () => {
        document.title = resume.dataset.printTitle;
      });
      window.addEventListener('afterprint', () => {
        document.title = screenTitle;
      });
      printButton?.addEventListener('click', () => window.print());
    }
    document.getElementById('theme').addEventListener('click', () => {
      page.dataset.theme = page.dataset.theme === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem(preferenceKey, page.dataset.theme);
      } catch {
        // Keep the visual change even when no storage is available.
      }
      synchronizeTheme();
    });
  });
}());
