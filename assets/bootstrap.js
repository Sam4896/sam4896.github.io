// This file is present only in HTTPS releases. The reviewed site works with measurement off.
(function () {
  'use strict';
  const current = document.currentScript;
  const site = new URL(current.dataset.site);
  if (location.protocol !== 'https:' || site.origin !== location.origin ||
      !location.pathname.startsWith(site.pathname)) return;

  // This public flag contains just "off" or the web stream's public measurement ID.
  fetch(new URL('ga4-id.txt', site), {cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer'})
    .then(response => response.ok ? response.text() : '')
    .then(text => {
      const measurementId = text.trim();
      if (!/^G-[A-Z0-9]{6,20}$/.test(measurementId)) return;
      const script = document.createElement('script');
      script.src = new URL('assets/consent.js', site).href;
      script.dataset.site = site.href;
      script.dataset.page = current.dataset.page;
      script.dataset.measurement = measurementId;
      document.head.append(script);
    })
    .catch(() => { /* An unavailable configuration leaves analytics off. */ });
}());
