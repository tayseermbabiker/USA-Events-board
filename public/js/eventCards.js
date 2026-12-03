// Event Card Rendering

const AI_KEYWORDS = ['artificial intelligence', ' ai ', 'machine learning', 'deep learning', 'llm',
  'generative ai', 'chatgpt', 'data science', 'neural', 'nlp', 'computer vision'];

// Extra tags from events.json flags (set at export): CME credits, AI-focused
const TAG_PILLS = {
  CME: { label: 'CME', cls: 'health' },
  AI:  { label: 'AI',  cls: 'ai' },
};

function getSecondaryTags(event) {
  const tags = [];
  if (event.cme) tags.push('CME');
  if (event.ai === true) tags.push('AI');
  else if (event.ai === undefined) {
    // older events.json without flags: fall back to keyword check
    const text = ` ${(event.title || '')} ${(event.description || '')} `.toLowerCase();
    if (AI_KEYWORDS.some(kw => text.includes(kw))) tags.push('AI');
  }
  return tags;
}

function addIndustryPlaceholder(wrapper, industry) {
  wrapper.style.background = getIndustryGradient(industry);
  const label = document.createElement('span');
  label.className = 'placeholder-industry';
  label.textContent = industry || 'Event';
  wrapper.appendChild(label);
}

// Industry pill: short uppercase label + colour class (matches Conferix social graphics)
const INDUSTRY_PILLS = {
  'Finance':    { label: 'Finance',    cls: 'finance' },
  'Tech & AI':  { label: 'Tech & AI',  cls: 'tech' },
  'Startups':   { label: 'Startups',   cls: 'startups' },
  'Energy & Government':        { label: 'Energy & Gov', cls: 'energy' },
  'Real Estate & Construction': { label: 'Real Estate',  cls: 'realestate' },
  'Hospitality & F&B':          { label: 'Hospitality',  cls: 'hospitality' },
  // legacy names (older events.json)
  'Technology': { label: 'Tech & AI',  cls: 'tech' },
  'AI':         { label: 'Tech & AI',  cls: 'tech' },
  'Startup':    { label: 'Startups',   cls: 'startups' },
  'Marketing':  { label: 'Marketing',  cls: 'marketing' },
  'Healthcare': { label: 'Healthcare', cls: 'health' },
  'Legal':      { label: 'Legal',      cls: 'legal' },
  'General':    { label: 'General',    cls: 'general' },
};

function getIndustryPill(industry) {
  return INDUSTRY_PILLS[industry] || { label: industry || 'Event', cls: 'general' };
}

// City -> "City, ST" for location badges
const CITY_STATES = {
  'Austin': 'TX', 'San Francisco': 'CA', 'New York': 'NY', 'Washington DC': 'DC', 'Miami': 'FL',
  'Chicago': 'IL', 'Los Angeles': 'CA', 'Seattle': 'WA', 'Denver': 'CO', 'Boston': 'MA',
};
function formatCity(city) {
  if (!city) return 'United States';
  if (city === 'Washington DC') return 'Washington, DC';
  return CITY_STATES[city] ? `${city}, ${CITY_STATES[city]}` : city;
}

// Compact card date (month headings carry the year): "Wed, Dec 2" or "Dec 2–3" or "Dec 30 – Jan 2"
function formatShortDate(start, end) {
  const s = new Date(start);
  if (isNaN(s)) return '';
  const e = end ? new Date(end) : null;
  if (!e || isNaN(e) || e.toDateString() === s.toDateString() || e < s) {
    return s.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }
  const mon = d => d.toLocaleDateString('en-US', { month: 'short' });
  return s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()
    ? `${mon(s)} ${s.getDate()}–${e.getDate()}`
    : `${mon(s)} ${s.getDate()} – ${mon(e)} ${e.getDate()}`;
}

// "December 14, 2026" or "Dec 14 – 16, 2026" for multi-day events
function formatCardDate(start, end) {
  const s = new Date(start);
  if (isNaN(s)) return '';
  const long = { month: 'long', day: 'numeric', year: 'numeric' };
  if (!end) return s.toLocaleDateString('en-US', long);
  const e = new Date(end);
  if (isNaN(e) || e.toDateString() === s.toDateString() || e < s) {
    return s.toLocaleDateString('en-US', long);
  }
  const sameYear = s.getFullYear() === e.getFullYear();
  const sameMonth = sameYear && s.getMonth() === e.getMonth();
  if (sameMonth) {
    return `${s.toLocaleDateString('en-US', { month: 'short' })} ${s.getDate()} – ${e.getDate()}, ${e.getFullYear()}`;
  }
  const short = { month: 'short', day: 'numeric' };
  return sameYear
    ? `${s.toLocaleDateString('en-US', short)} – ${e.toLocaleDateString('en-US', short)}, ${e.getFullYear()}`
    : `${s.toLocaleDateString('en-US', { ...short, year: 'numeric' })} – ${e.toLocaleDateString('en-US', { ...short, year: 'numeric' })}`;
}

const PIN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>';

// Short card description: one clean line from the organizer's text (clamped to 2 lines by CSS).
// Returns '' when there's nothing useful, so the card simply shows no description.
function cardDescription(event) {
  let d = String(event.description || '').replace(/\s+/g, ' ').trim();
  d = d.replace(/\s*\b0(\.0+)? credits? available\.?/i, '').trim();
  if (d.length < 25 || d.toLowerCase() === String(event.title || '').toLowerCase()) return '';
  return d;
}

function createEventCard(event) {
  const card = document.createElement('article');
  card.className = 'cx-card';
  card.setAttribute('data-event-id', event.id);
  card.setAttribute('tabindex', '0');
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', `${event.title} — view event details`);
  card.onclick = () => openEventModal(event);
  card.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEventModal(event); }
  };

  const pill = getIndustryPill(event.industry);
  const extra = getSecondaryTags(event)
    .map(tag => { const p = TAG_PILLS[tag]; return `<span class="cx-pill cx-pill--${p.cls}">${escapeHtml(p.label)}</span>`; })
    .join('');
  const location = formatCity(event.city);
  const desc = cardDescription(event);

  card.innerHTML = `
    <div class="cx-card-top">
      <div class="cx-card-pills"><span class="cx-pill cx-pill--${pill.cls}">${escapeHtml(pill.label)}</span>${extra}</div>
      <time class="cx-card-when" datetime="${escapeHtml(String(event.start_date).slice(0, 10))}" title="${escapeHtml(formatCardDate(event.start_date, event.end_date))}">${escapeHtml(formatShortDate(event.start_date, event.end_date))}</time>
    </div>
    <h3 class="cx-card-title">${escapeHtml(truncateText(event.title, 90))}</h3>
    ${desc ? `<p class="cx-card-desc">${escapeHtml(desc)}</p>` : ''}
    <div class="cx-card-foot">
      <span class="cx-loc">${PIN_SVG}${escapeHtml(location)}</span>
      <span class="cx-card-link">View Event <span aria-hidden="true">&rarr;</span></span>
    </div>
  `;

  return card;
}

function renderEventCards(events) {
  const grid = document.getElementById('events-grid');
  if (!grid) return;

  grid.innerHTML = '';

  if (!events || events.length === 0) {
    showEmptyState();
    updateEventCount(0);
    return;
  }

  hideEmptyState();
  updateEventCount(events.length);

  // Chronological, grouped under editorial month headings
  const sorted = [...events].sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)));
  let currentMonth = '';
  sorted.forEach(event => {
    const monthKey = String(event.start_date).slice(0, 7);
    if (monthKey !== currentMonth) {
      currentMonth = monthKey;
      const d = new Date(monthKey + '-01T12:00:00');
      const heading = document.createElement('h2');
      heading.className = 'cx-month';
      heading.textContent = isNaN(d) ? monthKey : d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      grid.appendChild(heading);
    }
    grid.appendChild(createEventCard(event));
  });

  injectJsonLd(events);
}

function updateEventCount(count) {
  const el = document.getElementById('event-count');
  if (el) {
    el.textContent = `${count} event${count !== 1 ? 's' : ''} found`;
  }
}

/**
 * Inject JSON-LD structured data for SEO (schema.org Event)
 */
function injectJsonLd(events) {
  const existing = document.getElementById('json-ld-events');
  if (existing) existing.remove();

  const items = events.slice(0, 50).map((evt, i) => {
    const item = {
      '@type': 'ListItem',
      'position': i + 1,
      'item': {
        '@type': 'Event',
        'name': evt.title,
        'startDate': evt.start_date,
        'eventStatus': 'https://schema.org/EventScheduled',
        'eventAttendanceMode': 'https://schema.org/OfflineEventAttendanceMode',
      }
    };

    const e = item.item;
    if (evt.end_date) e.endDate = evt.end_date;
    if (evt.description) e.description = evt.description.substring(0, 300);
    if (evt.image_url) e.image = evt.image_url;
    if (evt.registration_url) e.url = evt.registration_url;

    if (evt.venue_name || evt.venue_address || evt.city) {
      e.location = { '@type': 'Place', 'name': evt.venue_name || evt.city || 'TBA' };
      if (evt.venue_address || evt.city) {
        e.location.address = { '@type': 'PostalAddress' };
        if (evt.venue_address) e.location.address.streetAddress = evt.venue_address;
        if (evt.city) e.location.address.addressLocality = evt.city;
        e.location.address.addressCountry = 'US';
      }
    }

    if (evt.organizer) {
      e.organizer = { '@type': 'Organization', 'name': evt.organizer };
    }

    e.offers = {
      '@type': 'Offer',
      'price': evt.is_free ? '0' : '',
      'priceCurrency': 'USD',
      'availability': 'https://schema.org/InStock',
    };
    if (evt.registration_url) e.offers.url = evt.registration_url;

    return item;
  });

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    'itemListElement': items,
  };

  const script = document.createElement('script');
  script.type = 'application/ld+json';
  script.id = 'json-ld-events';
  script.textContent = JSON.stringify(schema);
  document.head.appendChild(script);
}
