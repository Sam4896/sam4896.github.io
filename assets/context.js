// Both the local inspector and GA4 receive the same finite page and source labels.
(function () {
  'use strict';
  const sources = [
    ['chatgpt', 'chatgpt.com', 'chat.openai.com'],
    ['perplexity', 'perplexity.ai'], ['claude', 'claude.ai'],
    ['gemini', 'gemini.google.com'], ['copilot', 'copilot.microsoft.com'],
    ['linkedin', 'linkedin.com', 'lnkd.in'], ['github', 'github.com'],
    ['scholar', 'scholar.google.com', 'scholar.google.de'],
    ['google', 'google.com', 'google.de', 'google.co.uk', 'google.co.in'],
    ['bing', 'bing.com'], ['duckduckgo', 'duckduckgo.com']
  ];

  /** Map a known domain or campaign source to a label. Never return an arbitrary input string. */
  function sourceLabel(value, campaign) {
    for (const [label, ...domains] of sources) {
      if (campaign && value === label) return label;
      if (domains.some(domain => value === domain || value.endsWith('.' + domain))) return label;
    }
  }

  /** Classify the landing page after opt-in. URLs, search terms and link text stay out of events. */
  window.portfolioContext = function portfolioContext(script) {
    const page = script.dataset.page;
    const pageId = /^[a-z0-9_-]{1,80}$/.test(page) ? page : 'other';
    const campaign = new URL(location.href).searchParams.get('utm_source')?.toLowerCase();
    let source = campaign && sourceLabel(campaign, true);
    if (!source && document.referrer) {
      try {
        const previous = new URL(document.referrer);
        source = previous.origin === location.origin ? 'internal' : sourceLabel(previous.hostname, false) || 'other';
      } catch {
        source = 'other';
      }
    }
    return {page_id:pageId, referral_group:source || 'direct_or_unknown'};
  };
}());
