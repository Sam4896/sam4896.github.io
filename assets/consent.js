// Basic consent: Google code and the event observer start only after an affirmative choice.
(function () {
  'use strict';
  const script = document.currentScript;
  const site = new URL(script.dataset.site);
  const measurementId = script.dataset.measurement;
  if (location.protocol !== 'https:' || site.origin !== location.origin ||
      !location.pathname.startsWith(site.pathname) || !/^G-[A-Z0-9]{6,20}$/.test(measurementId)) return;
  const choiceKey = 'portfolio-analytics-v1:' + site.pathname;
  const settings = document.getElementById('analytics-settings');
  const status = document.getElementById('analytics-status');
  const cookiePrefix = 'sk_portfolio';
  const lifetimeSeconds = 90 * 24 * 60 * 60;
  let stopObserving;
  let active = false;
  let lastFocus;

  /** A different property or an expired choice requires a new decision. */
  function savedChoice() {
    try {
      const preference = JSON.parse(localStorage.getItem(choiceKey));
      if (preference?.property === measurementId && preference.expires > Date.now() &&
          typeof preference.allowed === 'boolean') return preference.allowed;
    } catch { /* Storage may be disabled. Consent then applies to this page only. */ }
    return null;
  }

  /** Resolve local dependencies under the configured site, including project subpaths. */
  function loadAsset(fileName) {
    return new Promise((resolve, reject) => {
      const asset = document.createElement('script');
      asset.src = new URL('assets/' + fileName, site).href;
      asset.onload = resolve;
      asset.onerror = reject;
      document.head.append(asset);
    });
  }

  /** Queue the Google tag API's arguments object without installing any advertising products. */
  function tag() {
    window.dataLayer.push(arguments);
  }

  /** Remove only this site's analytics cookies. Disable collection before unloading a live tag. */
  function withdraw() {
    active = false;
    window['ga-disable-' + measurementId] = true;
    stopObserving?.();
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=')[0].trim();
      if (name.startsWith(cookiePrefix + '_')) {
        document.cookie = name + '=; Path=' + site.pathname + '; Max-Age=0; Secure; SameSite=Lax';
      }
    }
    location.reload();
  }

  /** Start once per document, dropping all actions that preceded consent. */
  async function enable() {
    if (active) return;
    active = true;
    try {
      await Promise.all([loadAsset('context.js'), loadAsset('events.js')]);
      if (!active) return;
      const canonical = document.querySelector('link[rel="canonical"]').href;
      const context = window.portfolioContext(script);
      // A local canonical is the only permitted page location. No fragment or query is forwarded.
      const pageUrl = new URL(canonical);
      if (pageUrl.origin !== site.origin || !pageUrl.pathname.startsWith(site.pathname)) return;
      const pageFields = {page_location:pageUrl.origin + pageUrl.pathname, page_referrer:'', page_title:document.title};
      // Populate standard acquisition reports with known sources only. Internal clicks
      // must not replace the original campaign when a visitor opens another page.
      const source = context.referral_group;
      if (!['direct_or_unknown','internal','other'].includes(source)) {
        pageFields.campaign_source = source;
        pageFields.campaign_medium = ['google','bing','duckduckgo','scholar'].includes(source) ? 'organic'
          : source === 'linkedin' ? 'social' : source === 'github' ? 'referral' : 'ai_referral';
      }
      window.dataLayer = window.dataLayer || [];
      tag('consent', 'default', {
        ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied', analytics_storage:'denied'
      });
      tag('consent', 'update', {analytics_storage:'granted'});
      tag('js', new Date());
      tag('config', measurementId, {
        ...pageFields, send_page_view:false, allow_google_signals:false, allow_ad_personalization_signals:false,
        cookie_domain:'none', cookie_prefix:cookiePrefix, cookie_path:site.pathname,
        cookie_expires:lifetimeSeconds, cookie_update:false, cookie_flags:'SameSite=Lax;Secure'
      });

      /** Add low-cardinality page context to events from the allowlisted observer. */
      function record(eventName, parameters = {}) {
        if (active) tag('event', eventName, {...context, ...parameters, ...pageFields, send_to:measurementId});
      }

      record('page_view');
      stopObserving = window.observePortfolio(record);
      const googleTag = document.createElement('script');
      googleTag.async = true;
      googleTag.referrerPolicy = 'no-referrer';
      googleTag.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
      googleTag.onerror = () => {
        stopObserving?.();
        if (status) status.textContent = 'Your choice is saved, but the analytics service could not load.';
      };
      document.head.append(googleTag);
    } catch {
      if (status) status.textContent = 'Analytics could not start on this page.';
    }
  }

  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('assets/consent.css', site).href;
  document.head.append(stylesheet);
  const banner = document.createElement('aside');
  banner.className = 'analytics-consent';
  banner.hidden = true;
  banner.setAttribute('aria-labelledby', 'analytics-heading');
  banner.innerHTML = `<h2 id="analytics-heading">Optional analytics</h2>
    <p>May I use Google Analytics cookies to see which projects, papers and résumé links visitors use? Your choice lasts up to 90 days. You can change it in the footer. <a>Privacy details</a></p>
    <div><button type="button" id="analytics-decline">Decline</button>
    <button type="button" id="analytics-allow">Allow analytics</button></div>`;
  banner.querySelector('a').href = new URL('privacy.html', site).href;
  document.body.append(banner);
  const decline = banner.querySelector('#analytics-decline');
  const allow = banner.querySelector('#analytics-allow');

  /** Show a non-blocking choice and leave the underlying website operable. */
  function openSettings() {
    lastFocus = document.activeElement;
    banner.hidden = false;
    decline.focus({preventScroll:true});
  }

  /** Keep the footer and notice current when a choice is saved or changed in another tab. */
  function applyChoice(allowed) {
    banner.hidden = allowed !== null;
    settings.textContent = 'Analytics settings';
    decline.textContent = allowed ? 'Turn off analytics' : 'Decline';
    if (status) status.textContent = allowed === true ? 'Analytics allowed.' : 'Analytics off.';
    if (allowed === true) enable();
    else if (active) withdraw();
  }

  /** Remember explicit consent or refusal. Neither choice is itself sent as a portfolio event. */
  function choose(allowed) {
    try {
      localStorage.setItem(choiceKey, JSON.stringify({
        allowed, property:measurementId, expires:Date.now() + lifetimeSeconds * 1000
      }));
    } catch { /* Keep the decision in memory when the browser disallows storage. */ }
    applyChoice(allowed);
    lastFocus?.focus({preventScroll:true});
  }

  settings.hidden = false;
  settings.addEventListener('click', openSettings);
  decline.addEventListener('click', () => choose(false));
  allow.addEventListener('click', () => choose(true));
  banner.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      banner.hidden = true;
      lastFocus?.focus({preventScroll:true});
    }
  });
  window.addEventListener('storage', event => {
    if (event.key === choiceKey || event.key === null) applyChoice(savedChoice());
  });
  applyChoice(savedChoice());
}());
