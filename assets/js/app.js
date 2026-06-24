const PUBLISHED_CONTENT_URL = 'https://script.google.com/macros/s/AKfycbzqmhPyKiuj9AOGgR5x2MfVY3N81Rndd4aVejECZgdH0l9G2MMSn5zphEMOvwOn6q3v4A/exec';
const LOCAL_CONTENT_URL = './content.json?v=20260623cms1';

const fallbackContent = {
  global: {
    goHealthUrl: 'https://www.hgs.tw/fp/?t=00M8',
    customerServiceUrl: 'https://www.happygocard.com.tw/official/serviceMail.do',
    logos: {
      happyGo: 'assets/images/logo-happygo.png',
      femh: 'assets/images/logo-femh.png',
      qrCode: 'assets/images/happy-go-go-health-qrcode.svg'
    }
  },
  sections: [],
  features: [],
  events: [],
  notices: [],
  rewards: [],
  campaign_steps: [],
  kol_profiles: []
};

function resolveImagePath(value, subfolder = '') {
  const path = String(value || '').trim();
  if (!path || /^(?:https?:|data:|\/|assets\/)/i.test(path)) return path;
  return `assets/images/${subfolder}${path}`;
}

function normalizePublishedContent(content = {}) {
  return {
    ...content,
    sections: (content.sections || []).map(item => ({
      ...item,
      desktop_image: resolveImagePath(item.desktop_image),
      mobile_image: resolveImagePath(item.mobile_image)
    })),
    features: (content.features || []).map(item => ({
      ...item,
      icon: resolveImagePath(item.icon, 'icons/')
    })),
    events: (content.events || []).map(item => ({
      ...item,
      event_type: item.event_type === '社群活動'
        ? 'social'
        : (item.event_type === '實體活動' ? 'offline' : item.event_type)
    })),
    campaign_steps: (content.campaign_steps || []).map(item => ({
      ...item,
      description: item.description || item.body || '',
      meta: item.meta || item.subtitle || '',
      icon: resolveImagePath(item.icon, 'campaign/')
    })),
    kol_profiles: (content.kol_profiles || []).map(item => ({
      ...item,
      link_text: item.link_text || item.cta_text || '',
      link_url: item.link_url || item.cta_url || '',
      image: resolveImagePath(item.image)
    }))
  };
}

function mergePublishedContent(localContent, publishedEnvelope) {
  const local = localContent || fallbackContent;
  const published = normalizePublishedContent(publishedEnvelope.content || {});
  const settings = published.meta || {};

  return {
    ...local,
    ...published,
    meta: {
      ...(local.meta || {}),
      ...settings,
      cmsVersion: publishedEnvelope.version || '',
      publishedAt: publishedEnvelope.publishedAt || ''
    },
    global: {
      ...(local.global || fallbackContent.global),
      goHealthUrl: settings.service_url || local.global?.goHealthUrl || fallbackContent.global.goHealthUrl,
      customerServiceUrl: settings.customer_service_url || local.global?.customerServiceUrl || fallbackContent.global.customerServiceUrl,
      logos: local.global?.logos || fallbackContent.global.logos
    },
    rewards: Array.isArray(published.rewards) ? published.rewards : (local.rewards || [])
  };
}

async function fetchJson(url, timeoutMs) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
    if (!response.ok) throw new Error(`Cannot load ${url}: ${response.status}`);
    return await response.json();
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function findSection(content, id) {
  return (content.sections || []).find(section => section.section_id === id && section.enabled !== false && section.status !== 'hidden');
}

function sectionIsVisible(content, id) {
  return Boolean(findSection(content, id));
}

function visibleItems(items = [], extraFilter = () => true) {
  return (items || [])
    .filter(item => item.enabled !== false && item.status !== 'hidden')
    .filter(extraFilter);
}

function setElementVisible(selector, visible) {
  const el = document.querySelector(selector);
  if (el) el.hidden = !visible;
}

function setNavVisible(hash, visible) {
  document.querySelectorAll(`.nav-links a[href="${hash}"], .mobile-menu a[href="${hash}"]`)
    .forEach(link => {
      link.hidden = !visible;
    });
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function textWithBreaks(value = '') {
  return escapeHtml(value).replace(/\s*｜\s*/g, '<br>').replace(/\n/g, '<br>');
}

function isEmptyUrl(url) {
  return !url || String(url).trim() === '' || String(url).trim().toUpperCase() === 'TBD';
}

function safeUrl(url, fallback = '#') {
  return isEmptyUrl(url) ? fallback : url;
}

function renderInlineCta(text, url, emptyText = '即將公開') {
  if (!text && !emptyText) return '';
  if (isEmptyUrl(url)) {
    return `<span class="text-link is-disabled" aria-disabled="true">${escapeHtml(emptyText || text)}</span>`;
  }
  return `<a class="text-link" href="${escapeHtml(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(text || emptyText)}</a>`;
}

function setImageIfExists(selector, src) {
  const el = document.querySelector(selector);
  if (el && src) el.src = src;
}

function setCta(cta, text, url, fallbackText = '') {
  if (!cta) return;
  if (text) cta.textContent = text;
  if (!text && fallbackText) cta.textContent = fallbackText;
  if (isEmptyUrl(url)) {
    cta.href = '#';
    cta.classList.add('is-disabled');
    cta.setAttribute('aria-disabled', 'true');
    cta.addEventListener('click', event => event.preventDefault(), { once: true });
  } else {
    cta.href = url;
    cta.classList.remove('is-disabled');
    cta.removeAttribute('aria-disabled');
  }
}

function renderSectionText(content, sectionId) {
  const section = findSection(content, sectionId);
  if (!section) return;
  const scopes = document.querySelectorAll(`[data-section="${sectionId}"]`);
  if (!scopes.length) return;

  scopes.forEach(scope => {
    const fields = { title: section.title, subtitle: section.subtitle, body: section.body };
    Object.entries(fields).forEach(([field, value]) => {
      const target = scope.querySelector(`[data-field="${field}"]`) || (scope.dataset.field === field ? scope : null);
      if (target && value) target.textContent = value;
    });
    const cta = scope.querySelector('[data-field="cta"]');
    if (cta) setCta(cta, section.cta_text, section.cta_url, cta.textContent);
  });
}

function renderHero(content) {
  const hero = findSection(content, 'hero');
  if (!hero) return;
  const desktopImg = document.querySelector('.hero-bg img');
  const mobileSource = document.querySelector('.hero-bg source');
  if (desktopImg && hero.desktop_image) desktopImg.src = hero.desktop_image;
  if (mobileSource && hero.mobile_image) mobileSource.srcset = hero.mobile_image;
  renderSectionText(content, 'hero');

  const qr = content.global?.logos?.qrCode;
  const qrWrap = document.querySelector('#heroQr');
  if (qr && qrWrap) {
    document.querySelector('#heroQrImg').src = qr;
    qrWrap.hidden = false;
  }
}

function renderFeatures(content) {
  const grid = document.querySelector('#featureGrid');
  if (!grid) return;
  const icons = { brain_game: '🧠', daily_task: '✅', family_companion: '💛', health_content: '📖' };
  grid.innerHTML = visibleItems(content.features)
    .map(item => `
      <article class="feature-card">
        <div class="feature-icon" aria-hidden="true">${icons[item.feature_id] || '🌿'}</div>
        <h3>${escapeHtml(item.title || '')}</h3>
        <strong>${escapeHtml(item.subtitle || '')}</strong>
        <p>${escapeHtml(item.body || '')}</p>
      </article>
    `).join('');
}

function renderRewards(content) {
  const grid = document.querySelector('#rewardGrid');
  if (!grid) return;
  const rewards = visibleItems(content.rewards)
    .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
  grid.innerHTML = rewards.map(item => `
    <article class="reward-card reward-${escapeHtml(item.reward_id || 'item')}">
      <div class="reward-copy">
        <span>${escapeHtml(item.subtitle || '')}</span>
        <h3>${escapeHtml(item.title || '')}</h3>
        <p>${escapeHtml(item.body || '')}</p>
      </div>
      ${item.image ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title || '活動獎項')}" loading="lazy">` : `<div class="reward-coin-stack" aria-hidden="true"><span></span><span></span><span></span></div>`}
    </article>
  `).join('');
}

function ordinalLabel(index) {
  return ['第一重', '第二重', '第三重'][index] || `第 ${index + 1} 重`;
}

function renderCampaignTrilogy(content) {
  const grid = document.querySelector('#campaignTrilogyGrid');
  if (!grid) return;
  const icons = ['💬', '✉️', '🌿'];
  const steps = visibleItems(content.campaign_steps && content.campaign_steps.length ? content.campaign_steps : [])
    .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));

  const fallbackSteps = visibleItems(content.events)
    .slice(0, 3)
    .map((item, index) => ({
      step_label: ordinalLabel(index),
      title: item.title,
      description: item.description,
      meta: [item.date, item.location].filter(Boolean).join('｜'),
      cta_text: item.cta_text,
      cta_url: item.cta_url,
      display_order: index + 1
    }));

  const items = steps.length ? steps : fallbackSteps;
  grid.innerHTML = items.map((item, index) => `
    <article class="trilogy-card trilogy-${index + 1}">
      <div class="trilogy-top">
        <span class="trilogy-step">${escapeHtml(item.step_label || ordinalLabel(index))}</span>
        <span class="trilogy-icon" aria-hidden="true">${icons[index] || '🌿'}</span>
      </div>
      <h3>${escapeHtml(item.title || '')}</h3>
      <p>${escapeHtml(item.description || '')}</p>
      ${item.meta ? `<div class="trilogy-meta"><span>${textWithBreaks(item.meta || '')}</span></div>` : ''}
      ${renderInlineCta(item.cta_text || '', item.cta_url || '', index === 0 ? '活動貼文即將公開' : '')}
    </article>
  `).join('');
}

function renderKols(content) {
  const grid = document.querySelector('#kolGrid');
  if (!grid) return;
  const items = visibleItems(content.kol_profiles)
    .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
  grid.innerHTML = items.map(item => `
    <article class="kol-guide-card">
      <div class="kol-avatar" aria-hidden="true">${item.image ? `<img src="${escapeHtml(item.image)}" alt="" loading="lazy">` : escapeHtml((item.name || '').slice(0, 1))}</div>
      <div class="kol-guide-copy">
        <h4>${escapeHtml(item.name || '')}</h4>
        <strong>${escapeHtml(item.title || '')}</strong>
        <p>${escapeHtml(item.description || '')}</p>
        ${renderInlineCta(item.link_text || '查看分享貼文', item.link_url || '', '分享貼文即將公開')}
      </div>
    </article>
  `).join('');
}

function renderEvents(content) {
  const grid = document.querySelector('#eventGrid');
  if (!grid) return;
  grid.innerHTML = visibleItems(content.events, item => item.event_type !== 'social')
    .map(item => {
      const hasCta = item.cta_text && !isEmptyUrl(item.cta_url);
      const address = item.address || '';
      const mapUrl = item.map_url || '';
      const addressMarkup = address
        ? `<span>地址：${isEmptyUrl(mapUrl) ? escapeHtml(address) : `<a class="event-map-link" href="${escapeHtml(mapUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(address)}</a>`}</span>`
        : '';
      return `
        <article class="event-card">
          <span class="event-type">實體活動</span>
          <h3>${escapeHtml(item.title || '')}</h3>
          <div class="event-meta">
            <span>日期：${textWithBreaks(item.date || 'TBD')}</span>
            <span>時間：${textWithBreaks(item.time || 'TBD')}</span>
            <span>地點：${textWithBreaks(item.location || 'TBD')}</span>
            ${addressMarkup}
          </div>
          <p>${escapeHtml(item.description || '')}</p>
          ${hasCta ? `<a class="text-link" href="${escapeHtml(safeUrl(item.cta_url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.cta_text)}</a>` : ''}
        </article>
      `;
    }).join('');
}

function renderNotices(content) {
  const list = document.querySelector('#noticeList');
  if (!list) return;
  list.innerHTML = visibleItems(content.notices)
    .sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
    .map((item, index) => `
      <details class="notice-item" ${index === 0 ? 'open' : ''}>
        <summary><span><span class="notice-category">${escapeHtml(item.category || '')}</span>${escapeHtml(item.title || '')}</span></summary>
        <div class="notice-content">${escapeHtml(item.content || '')}</div>
      </details>
    `).join('');
}

function renderLogos(content) {
  const logos = content.global?.logos || {};
  setImageIfExists('#happyGoLogo', logos.happyGo);
  setImageIfExists('#femhLogo', logos.femh);
}

function renderFooter(content) {
  renderSectionText(content, 'footer');
  const footerCta = document.querySelector('footer [data-field="cta"]');
  if (footerCta) footerCta.href = content.global?.customerServiceUrl || footerCta.href;
}

function syncContentVisibility(content) {
  const featuresVisible = sectionIsVisible(content, 'features') && visibleItems(content.features).length > 0;
  const campaignVisible = sectionIsVisible(content, 'social_campaign');
  const campaignProgramVisible = campaignVisible && visibleItems(content.campaign_steps).length > 0;
  const kolsVisible = campaignVisible && visibleItems(content.kol_profiles).length > 0;
  const eventsVisible = sectionIsVisible(content, 'offline_event') && visibleItems(content.events, item => item.event_type !== 'social').length > 0;
  const noticeVisible = sectionIsVisible(content, 'notice') && visibleItems(content.notices).length > 0;

  setElementVisible('#features', featuresVisible);
  setElementVisible('#campaign', campaignVisible);
  setElementVisible('.campaign-trilogy-block', campaignProgramVisible);
  setElementVisible('#kolGuides', kolsVisible);
  setElementVisible('#events', eventsVisible);
  setElementVisible('#notice', noticeVisible);

  setNavVisible('#features', featuresVisible);
  setNavVisible('#campaign', campaignVisible);
  setNavVisible('#kolGuides', kolsVisible);
  setNavVisible('#events', eventsVisible);
  setNavVisible('#notice', noticeVisible);
}

function setupMotionEffects() {
  const targets = document.querySelectorAll('.hero-content, .section-copy, .section-heading, .intro-visual, .campaign-master-heading, .campaign-layered-visual, .campaign-hero-copy, .reward-card, .trilogy-card, .kol-guides-heading, .kol-guide-card, .feature-card, .event-card, .partner-strip, .notice-item');
  targets.forEach((el, index) => {
    el.classList.add('reveal-init');
    el.style.setProperty('--reveal-delay', `${Math.min(index % 5, 4) * 80}ms`);
  });

  if (!('IntersectionObserver' in window)) {
    targets.forEach(el => el.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.14, rootMargin: '0px 0px -8% 0px' });

  targets.forEach(el => observer.observe(el));
}

function renderAll(content) {
  syncContentVisibility(content);
  ['product_intro', 'features', 'social_campaign', 'offline_event', 'notice', 'footer'].forEach(id => renderSectionText(content, id));
  renderHero(content);
  renderFeatures(content);
  renderRewards(content);
  renderCampaignTrilogy(content);
  renderKols(content);
  renderEvents(content);
  renderNotices(content);
  renderFooter(content);
  setupMotionEffects();
}

function setupNavControls() {
  const toggle = document.querySelector('.mobile-menu-toggle');
  const menu = document.querySelector('#mobileMenu');
  const topBtn = document.querySelector('.back-to-top');

  if (toggle && menu) {
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      menu.hidden = open;
      document.body.classList.toggle('mobile-menu-open', !open);
    });
    menu.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        toggle.setAttribute('aria-expanded', 'false');
        menu.hidden = true;
        document.body.classList.remove('mobile-menu-open');
      });
    });
  }

  if (topBtn) {
    const updateTopButton = () => {
      topBtn.classList.toggle('is-visible', window.scrollY > 520);
    };
    window.addEventListener('scroll', updateTopButton, { passive: true });
    updateTopButton();
    topBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }
}

async function init() {
  const [localResult, publishedResult] = await Promise.allSettled([
    fetchJson(LOCAL_CONTENT_URL, 5000),
    fetchJson(PUBLISHED_CONTENT_URL, 8000)
  ]);

  const localContent = localResult.status === 'fulfilled' ? localResult.value : fallbackContent;
  if (localResult.status === 'rejected') console.warn('Local CMS fallback unavailable.', localResult.reason);

  if (
    publishedResult.status === 'fulfilled' &&
    publishedResult.value?.ok === true &&
    publishedResult.value.content
  ) {
    document.documentElement.dataset.contentSource = `published:${publishedResult.value.version || 'unknown'}`;
    renderAll(mergePublishedContent(localContent, publishedResult.value));
    return;
  }

  if (publishedResult.status === 'rejected') {
    console.warn('Published CMS API unavailable; using local content.', publishedResult.reason);
  } else {
    console.warn('Published CMS API has no usable version; using local content.', publishedResult.value);
  }
  document.documentElement.dataset.contentSource = 'local';
  renderAll(localContent);
}

document.addEventListener('DOMContentLoaded', () => {
  setupNavControls();
  init();
});
