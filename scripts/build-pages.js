// Build SEO landing pages + one page per event + sitemap.xml from public/events.json.
// Runs in the scrape workflow right after export-events.js; output is committed with events.json.
//   node scripts/build-pages.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { normalizeIndustry, isCme, isAi, eventSlug } = require('../lib/categories');
const CONTENT = require('../content/landing-content');

const SITE = 'https://conferix.com/usa';
const PUBLIC = path.join(__dirname, '..', 'public');
const MANIFEST = path.join(PUBLIC, '.generated-pages.json');
// Per-event fingerprint + last-changed date (real <lastmod>) and an archive of past events,
// so their pages stay live after the event (out of the sitemap). Committed with the pages.
const STATE = path.join(PUBLIC, '.pages-state.json');
const ARCHIVE_DAYS = 365;

const now = new Date();
const TODAY = now.toISOString().slice(0, 10);
// From October onward people search next year's events
const YEAR = now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();

// ---------- landing pages ----------
const PAGES = [
  {
    path: 'cme-conferences',
    h1: `CME Conferences {YEARS}`,
    title: `CME Conferences {YEARS} — Upcoming CME/CE Medical Conferences in the US`,
    description: `Upcoming CME conferences in {YEARS} across the US: dates, cities, credits and registration links for physicians, NPs and PAs. Updated twice a week.`,
    intro: `Live CME/CE conferences where physicians, nurse practitioners and PAs can earn accredited credits in person. Each listing shows dates, city and the number of credits offered where the organizer publishes it, with a direct link to register. The list updates twice a week as new conferences are announced.`,
    filter: e => e.cme,
    signup: { label: 'CME conferences', industries: 'Healthcare' },
    minIndex: 3,
  },
  {
    path: 'medical-conferences',
    h1: `Medical Conferences {YEARS}`,
    title: `Medical Conferences {YEARS} — Upcoming Healthcare Conferences in the US`,
    description: `Upcoming medical and healthcare conferences in {YEARS} across the US, from clinical meetings to health-industry summits. Dates, cities and registration links.`,
    intro: `Medical and healthcare conferences across the US — clinical education, hospital and health-system leadership, pharma and health-tech industry events. Industry and leadership events are listed first, followed by accredited CME/CE meetings. Every listing links straight to the organizer's registration page.`,
    filter: e => e.industry === 'Healthcare',
    sort: (a, b) => (a.cme - b.cme) || a.start_date.localeCompare(b.start_date),
    groupBy: e => (e.cme ? 'Accredited CME/CE conferences' : 'Healthcare industry & leadership events'),
    signup: { label: 'medical conferences', industries: 'Healthcare' },
    minIndex: 3,
  },
  {
    path: 'tech-conferences',
    h1: `Tech Conferences {YEARS}`,
    title: `Tech Conferences {YEARS} — Upcoming Technology & AI Conferences in the US`,
    description: `Upcoming tech conferences in {YEARS} across the US: fintech, AI, software and digital events with dates, cities and registration links.`,
    intro: `Technology conferences across the US for engineers, product and IT leaders, founders and investors — from fintech and AI to enterprise software. Each listing has dates, city and a direct registration link, and the list refreshes twice a week.`,
    filter: e => e.industry === 'Tech & AI',
    signup: { label: 'tech conferences', industries: 'Tech & AI' },
    minIndex: 3,
  },
  {
    path: 'new-york/tech-events',
    h1: `Tech Events in New York (NYC) {YEARS}`,
    title: `Tech Events in New York (NYC) {YEARS} — Conferences & Summits`,
    description: `Upcoming tech events and conferences in New York City in {YEARS}: fintech, AI and software events with dates, venues and registration links.`,
    intro: `Tech conferences and summits happening in New York City — fintech, AI, software and digital events for professionals working in or travelling to NYC. Listings show dates and venue, and link directly to registration.`,
    // Tech & AI events, plus NYC finance/startup events whose TITLE clearly signals technology
    // (fintech, insurtech, digital assets, data/AI leaders). Kept strict so general finance events stay out.
    filter: e => e.city === 'New York' && (
      e.industry === 'Tech & AI' ||
      (['Finance', 'Startups'].includes(e.industry) &&
        /fintech|insurtech|wealthtech|regtech|finovate|digital asset|crypto|blockchain|bitcoin|\bweb3\b|\bCDAO\b|\bdata\b|\bAI\b|payments tech/i.test(e.title))
    ),
    signup: { label: 'NYC tech events', industries: 'Tech & AI', cities: 'New York' },
    minIndex: 3,
  },
  {
    path: 'marketing-conferences',
    h1: `Marketing Conferences {YEARS}`,
    title: `Marketing Conferences {YEARS} — Upcoming Marketing Events in the US`,
    description: `Upcoming marketing conferences in {YEARS} across the US: brand, media, data and AI-for-marketing events with dates, cities and registration links.`,
    intro: `Marketing conferences across the US for brand, media, growth and marketing-technology professionals. See what's coming up, where it's held and register directly with the organizer.`,
    filter: e => e.industry === 'Marketing',
    signup: { label: 'marketing conferences', industries: 'Marketing' },
    minIndex: 3,
  },
  {
    path: 'ai-conferences',
    h1: `AI Conferences {YEARS}`,
    title: `AI Conferences {YEARS} — Upcoming Artificial Intelligence Conferences in the US`,
    description: `Upcoming AI conferences in {YEARS} across the US: artificial intelligence, machine learning and generative AI events with dates, cities and registration links.`,
    intro: `Conferences focused on artificial intelligence — applied AI, machine learning and generative AI — for practitioners, leaders and investors across the US. Listings link straight to the organizer's registration page.`,
    filter: e => e.ai,
    signup: { label: 'AI conferences', industries: 'Tech & AI' },
    minIndex: 5, // stays noindex until the AI sources are added
  },
];

// ---------- helpers ----------
const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function day(d) {
  const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
}
function fmt(d, opts) { return d.toLocaleDateString('en-US', { timeZone: 'UTC', ...opts }); }
function dateRange(ev) {
  const s = day(ev.start_date); if (!s) return 'Date TBA';
  const e = day(ev.end_date);
  if (!e || e.getTime() <= s.getTime()) return fmt(s, { month: 'long', day: 'numeric', year: 'numeric' });
  if (s.getUTCFullYear() === e.getUTCFullYear() && s.getUTCMonth() === e.getUTCMonth()) {
    return `${fmt(s, { month: 'long' })} ${s.getUTCDate()}\u2013${e.getUTCDate()}, ${e.getUTCFullYear()}`;
  }
  return `${fmt(s, { month: 'short', day: 'numeric' })} \u2013 ${fmt(e, { month: 'short', day: 'numeric', year: 'numeric' })}`;
}
function cityLabel(ev) {
  const states = { 'Austin': 'TX', 'San Francisco': 'CA', 'New York': 'NY', 'Miami': 'FL', 'Chicago': 'IL', 'Los Angeles': 'CA',
    'Seattle': 'WA', 'Denver': 'CO', 'Boston': 'MA', 'Phoenix': 'AZ', 'Tampa': 'FL', 'Atlanta': 'GA', 'Philadelphia': 'PA',
    'Charleston': 'SC', 'Dallas': 'TX', 'Houston': 'TX', 'Nashville': 'TN' };
  if (!ev.city) return 'United States';
  if (ev.city === 'Washington DC') return 'Washington, DC';
  return states[ev.city] ? `${ev.city}, ${states[ev.city]}` : ev.city;
}
function credits(ev) {
  const m = String(ev.description || '').match(/up to\s+([\d.]+)\s+CME/i);
  return m && parseFloat(m[1]) > 0 ? `Up to ${parseFloat(m[1])} CME/CE credits` : (ev.cme ? 'CME/CE credits offered' : '');
}
const PILL = {
  'Healthcare': 'health', 'Tech & AI': 'tech', 'Marketing': 'marketing', 'Finance': 'finance', 'Legal': 'legal',
  'Startups': 'startups', 'Energy & Government': 'energy', 'Real Estate & Construction': 'realestate',
  'Hospitality & F&B': 'hospitality', 'General': 'general',
};
const pageUrl = p => `${SITE}/${p}/`;
const eventUrl = ev => `${SITE}/events/${ev.slug}/`;

function jsonLdEvent(ev) {
  const o = {
    '@type': 'Event',
    name: ev.title,
    startDate: ev.start_date,
    ...(ev.end_date && { endDate: ev.end_date }),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: ev.venue_name || cityLabel(ev),
      address: {
        '@type': 'PostalAddress',
        ...(ev.venue_address && { streetAddress: ev.venue_address }),
        ...(ev.city && { addressLocality: ev.city }),
        addressCountry: 'US',
      },
    },
    url: eventUrl(ev),
    ...(ev.description && { description: ev.description.slice(0, 300) }),
    ...(ev.image_url && { image: ev.image_url }),
    ...(ev.organizer && { organizer: { '@type': 'Organization', name: ev.organizer } }),
    ...(ev.registration_url && { offers: { '@type': 'Offer', url: ev.registration_url, availability: 'https://schema.org/InStock', ...(ev.is_free && { price: '0', priceCurrency: 'USD' }) } }),
  };
  return o;
}

// ---------- shared chrome ----------
function head({ title, description, canonical, index, jsonLd }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <base href="/usa/">
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <meta name="robots" content="${index ? 'index, follow' : 'noindex, follow'}">
    <link rel="canonical" href="${esc(canonical)}">
    <meta property="og:type" content="website">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(description)}">
    <meta property="og:url" content="${esc(canonical)}">
    <meta property="og:site_name" content="Conferix">
    <meta name="theme-color" content="#0A1628">
    <link rel="icon" type="image/x-icon" href="favicon.ico">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="css/reset.css">
    <link rel="stylesheet" href="css/theme.css">
    <link rel="stylesheet" href="css/redesign.css">
    <style>
        body.cx-page .cx-seo { max-width: 1120px; margin: -56px auto 0; padding: 0 24px; position: relative; z-index: 5; }
        .cx-intro { background: #fff; border-radius: 18px; padding: 22px 26px; box-shadow: 0 10px 30px rgba(11,20,38,.06); color: #3B4556; font-size: 16px; line-height: 1.65; margin: 0 0 26px; }
        .cx-count-line { font-size: 14px; font-weight: 600; color: #5B6576; margin: 0 0 14px 4px; }
        .cx-seo .cx-card { text-decoration: none; }
        .cx-credit { font-size: 14px; color: #0F5A43; font-weight: 600; margin: -6px 0 14px; }
        .cx-related { margin-top: 40px; }
        .cx-related h2, .cx-browse h2 { font-size: 13px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #0F5A43; margin: 0 0 14px; }
        .cx-browse { margin-top: 40px; }
        .cx-browse ul { list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 10px; }
        .cx-browse a { display: inline-block; padding: 10px 16px; border-radius: 999px; background: #fff; color: #0B1426; font-weight: 600; font-size: 14px; text-decoration: none; box-shadow: 0 4px 14px rgba(11,20,38,.06); }
        .cx-browse a:hover { color: #0F5A43; }
        .cx-empty-note { background: #fff; border-radius: 18px; padding: 28px; text-align: center; color: #5B6576; }
        .cx-detail { background: #fff; border-radius: 18px; padding: 30px; box-shadow: 0 10px 30px rgba(11,20,38,.06); }
        .cx-facts { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 0 0 22px; }
        .cx-fact { border: 1px solid #DCE3EC; border-radius: 12px; padding: 12px 14px; }
        .cx-fact dt { font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #1F3A5F; margin: 0 0 3px; }
        .cx-fact dd { margin: 0; font-size: 15px; color: #0B1426; }
        .cx-desc { font-size: 16px; line-height: 1.7; color: #3B4556; margin: 0 0 22px; white-space: pre-line; }
        .cx-register { display: inline-block; padding: 15px 28px; border-radius: 12px; background: #0B1426; color: #fff; font-weight: 700; font-size: 17px; text-decoration: none; }
        .cx-register-note { font-size: 13px; color: #5B6576; margin: 10px 0 0; }
        .cx-signup-msg { margin: 12px auto 0; max-width: 520px; font-size: 14px; }
        .cx-intro p { margin: 0 0 12px; } .cx-intro p:last-child { margin-bottom: 0; }
        .cx-faq { margin-top: 40px; }
        .cx-faq h2 { font-size: 22px; font-weight: 800; color: #0B1426; margin: 0 0 14px; }
        .cx-faq details { background: #fff; border-radius: 14px; padding: 16px 20px; margin-bottom: 10px; box-shadow: 0 6px 20px rgba(11,20,38,.05); }
        .cx-faq summary { cursor: pointer; font-weight: 700; color: #0B1426; font-size: 16px; }
        .cx-faq details p { margin: 10px 0 0; color: #3B4556; line-height: 1.65; }
        .cx-listed { margin: 20px 0 0; font-size: 14px; color: #5B6576; }
        .cx-listed a { color: #0F5A43; font-weight: 600; }
        .cx-ended { background: #FFF4E5; color: #8A4B00; border-radius: 10px; padding: 12px 16px; font-weight: 600; margin: 0 0 18px; }
        @media (max-width: 640px) { body.cx-page .cx-seo { padding: 0 16px; margin-top: -50px; } .cx-facts { grid-template-columns: 1fr; } .cx-detail { padding: 22px 18px; } }
    </style>
${(Array.isArray(jsonLd) ? jsonLd : jsonLd ? [jsonLd] : []).map(j => `    <script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>\n`).join('')}</head>`;
}

function hero(h1, sub, back) {
  return `
<body class="cx-page">
    <header class="cx-hero cx-hero--compact">
        <div class="cx-nav-shell">
            <nav class="cx-nav" aria-label="Main">
                <a href="https://conferix.com/" class="cx-logo" aria-label="Conferix home"><span class="cx-logo-c">C</span>onferix <span class="cx-logo-region">USA</span></a>
                <button class="cx-nav-toggle" type="button" aria-label="Toggle menu" aria-expanded="false">&#9776;</button>
                <div class="cx-nav-menu">
                    <ul class="cx-nav-links">
                        <li><a href="/uae/">UAE</a></li>
                        <li><a href="/usa/" class="active">USA</a></li>
                        <li><a href="/sudan/">Impact</a></li>
                        <li><a href="/usa/submit.html">+ Create Event</a></li>
                    </ul>
                    <a href="#signup" class="cx-btn cx-btn-grad cx-btn-sm">Get Alerts</a>
                </div>
            </nav>
        </div>
        <div class="cx-hero-copy">
            <a href="${esc(back.href)}" class="cx-back">&larr; ${esc(back.label)}</a>
            <h1 class="cx-hero-title cx-hero-title--sm">${esc(h1)}</h1>
            ${sub ? `<p class="cx-hero-sub">${esc(sub)}</p>` : ''}
        </div>
    </header>
    <main class="cx-seo">`;
}

function signupBox(signup) {
  return `
        <section class="cx-digest" id="signup" aria-labelledby="signup-title">
            <h2 id="signup-title">Get new ${esc(signup.label)} by email</h2>
            <p class="cx-digest-sub">One email every Saturday with the week ahead. No spam, unsubscribe anytime.</p>
            <form class="cx-digest-form cx-seo-signup" data-industries="${esc(signup.industries || 'All Industries')}" data-cities="${esc(signup.cities || 'All Cities')}">
                <input type="text" name="first_name" placeholder="First name" aria-label="First name" required style="max-width:38%;border-right:1px solid rgba(255,255,255,.2)">
                <input type="email" name="email" placeholder="Email address" aria-label="Email address" required>
                <button type="submit" class="cx-btn cx-btn-grad">Subscribe</button>
            </form>
            <p class="cx-signup-msg" role="status"></p>
        </section>`;
}

function browseLinks(currentPath, built) {
  const items = built.filter(p => p.path !== currentPath)
    .map(p => `<li><a href="${esc(p.path)}/">${esc(String(p.h1).replace(/\s*\{YEARS\}$/, ''))}</a></li>`).join('');
  return `
        <nav class="cx-browse" aria-label="More event lists">
            <h2>Browse more</h2>
            <ul>${items}<li><a href="./">All US events</a></li></ul>
        </nav>`;
}

function footer() {
  return `
    </main>
    <footer class="cx-footer">
        <div class="cx-footer-links">
            <a href="/usa/submit.html">+ Create Your Event &mdash; It's Free</a>
            <a href="https://conferix.com/about.html">About</a>
            <a href="https://conferix.com/privacy.html">Privacy</a>
            <a href="https://conferix.com/terms.html">Terms</a>
        </div>
        <p>&copy; ${now.getFullYear()} Conferix. All rights reserved. Curated for US professionals.</p>
    </footer>
    <script>
        (function () {
            var t = document.querySelector('.cx-nav-toggle'), m = document.querySelector('.cx-nav-menu');
            if (t && m) t.addEventListener('click', function () { var o = m.classList.toggle('open'); t.setAttribute('aria-expanded', o ? 'true' : 'false'); });
            document.querySelectorAll('.cx-seo-signup').forEach(function (f) {
                f.addEventListener('submit', function (e) {
                    e.preventDefault();
                    var msg = f.parentNode.querySelector('.cx-signup-msg'), btn = f.querySelector('button');
                    btn.disabled = true;
                    fetch('.netlify/functions/subscribe', {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ first_name: f.first_name.value.trim(), email: f.email.value.trim(), industries: f.dataset.industries, cities: f.dataset.cities })
                    }).then(function (r) { return r.json(); }).then(function (d) {
                        msg.textContent = d.success ? (d.message || "You're subscribed!") : (d.error || 'Something went wrong. Please try again.');
                        if (d.success) f.reset();
                    }).catch(function () { msg.textContent = 'Something went wrong. Please try again.'; })
                      .finally(function () { btn.disabled = false; });
                });
            });
        })();
    </script>
</body>
</html>
`;
}

const PIN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>';

// Card teaser: organizer's text, minus the credits sentence when credits get their own line
function cardDesc(ev, hasCreditLine) {
  let d = String(ev.description || '').replace(/\s+/g, ' ').trim();
  d = d.replace(/\s*\b0(\.0+)? credits? available\.?/i, '').trim();
  if (hasCreditLine) d = d.split(/(?<=\.)\s+/).filter(x => !/credit/i.test(x)).join(' ').trim();
  if (d.length < 25 || d.toLowerCase() === String(ev.title || '').toLowerCase()) return '';
  return d;
}

function card(ev) {
  const extra = [ev.cme ? '<span class="cx-pill cx-pill--health">CME</span>' : '', ev.ai ? '<span class="cx-pill cx-pill--ai">AI</span>' : ''].join('');
  const cr = ev.cme ? credits(ev) : '';
  return `
            <a class="cx-card" href="events/${esc(ev.slug)}/">
                <div class="cx-card-pills" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:18px"><span class="cx-pill cx-pill--${PILL[ev.industry] || 'general'}" style="margin:0">${esc(ev.industry)}</span>${extra.replace(/class="cx-pill/g, 'style="margin:0" class="cx-pill')}</div>
                <h3 class="cx-card-title">${esc(ev.title)}</h3>
                ${cardDesc(ev, !!cr) ? `<p class="cx-card-desc">${esc(cardDesc(ev, !!cr))}</p>` : ''}
                <div class="cx-card-foot">
                    <p class="cx-card-date">${esc(dateRange(ev))}</p>
                    ${cr ? `<p class="cx-credit">${esc(cr)}</p>` : ''}
                    <span class="cx-loc">${PIN}${esc(cityLabel(ev))}</span>
                    <span class="cx-card-link">View details <span aria-hidden="true">&rarr;</span></span>
                </div>
            </a>`;
}

// ---------- build ----------
function writeFile(rel, html, written) {
  const full = path.join(PUBLIC, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, html);
  written.push(rel.replace(/\\/g, '/'));
}

// "2026–2027" from the start years of the listed events (falls back to the search year)
function yearsLabel(list) {
  const ys = [...new Set(list.map(e => +String(e.start_date).slice(0, 4)).filter(Boolean))].sort();
  if (!ys.length) return String(YEAR);
  return ys.length === 1 ? String(ys[0]) : `${ys[0]}–${ys[ys.length - 1]}`;
}
const fillYears = (s, label) => String(s).replace(/\{YEARS\}/g, label);
const stripYears = s => String(s).replace(/\s+\d{4}(–\d{4})?$/, '');

function introHtml(p) {
  const c = CONTENT[p.path];
  if (c && c.intro && c.intro.length) return `<div class="cx-intro">${c.intro.map(t => `<p>${esc(t)}</p>`).join('')}</div>`;
  return `<p class="cx-intro">${esc(p.intro)}</p>`;
}
function faqHtml(p) {
  const c = CONTENT[p.path];
  if (!c || !c.faq || !c.faq.length) return '';
  return `
        <section class="cx-faq" aria-labelledby="faq-title">
            <h2 id="faq-title">Frequently asked questions</h2>
            ${c.faq.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
        </section>`;
}
function faqJsonLd(p) {
  const c = CONTENT[p.path];
  if (!c || !c.faq || !c.faq.length) return null;
  return {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: c.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
}

// Card for the /usa/ homepage (static HTML for crawlers; the page's JS re-renders the list on load)
function shortDate(ev) {
  const s = day(ev.start_date); if (!s) return '';
  const e = day(ev.end_date);
  if (!e || e.getTime() <= s.getTime()) return fmt(s, { weekday: 'short', month: 'short', day: 'numeric' });
  const mon = d => fmt(d, { month: 'short' });
  return s.getUTCMonth() === e.getUTCMonth() ? `${mon(s)} ${s.getUTCDate()}–${e.getUTCDate()}` : `${mon(s)} ${s.getUTCDate()} – ${mon(e)} ${e.getUTCDate()}`;
}
function homeCard(ev) {
  const extra = [ev.cme ? '<span class="cx-pill cx-pill--health">CME</span>' : '', ev.ai ? '<span class="cx-pill cx-pill--ai">AI</span>' : ''].join('');
  const d = cardDesc(ev, false);
  return `<a class="cx-card" href="events/${esc(ev.slug)}/"><div class="cx-card-top"><div class="cx-card-pills"><span class="cx-pill cx-pill--${PILL[ev.industry] || 'general'}">${esc(ev.industry)}</span>${extra}</div><time class="cx-card-when" datetime="${esc(String(ev.start_date).slice(0, 10))}">${esc(shortDate(ev))}</time></div><h3 class="cx-card-title">${esc(ev.title)}</h3>${d ? `<p class="cx-card-desc">${esc(d)}</p>` : ''}<div class="cx-card-foot"><span class="cx-loc">${PIN}${esc(cityLabel(ev))}</span><span class="cx-card-link">View details <span aria-hidden="true">&rarr;</span></span></div></a>`;
}

// Fill the static regions of public/index.html (the /usa/ page) so crawlers see events without JS
function renderHome(events, built) {
  const file = path.join(PUBLIC, 'index.html');
  let html = fs.readFileSync(file, 'utf8');
  const crlf = html.includes('\r\n');
  html = html.replace(/\r\n/g, '\n');
  const years = yearsLabel(events);

  let cards = ''; let month = '';
  for (const ev of events) {
    const m = String(ev.start_date).slice(0, 7);
    if (m !== month) {
      month = m;
      const d = day(`${m}-01`);
      cards += `<h2 class="cx-month">${esc(fmt(d, { month: 'long', year: 'numeric' }))}</h2>`;
    }
    cards += homeCard(ev);
  }
  const browse = `<nav class="cx-browse-home" aria-label="Browse by category and city"><h2>Browse by category &amp; city</h2><ul>${
    built.map(p => `<li><a href="${esc(p.path)}/">${esc(stripYears(fillYears(p.h1, p.years)))}</a></li>`).join('')
  }</ul></nav>`;

  const swap = (name, inner) => {
    const re = new RegExp(`(<!-- BUILD:${name} -->)[\\s\\S]*?(<!-- /BUILD:${name} -->)`);
    if (!re.test(html)) throw new Error(`index.html is missing the BUILD:${name} markers`);
    html = html.replace(re, `$1${inner}$2`);
  };
  swap('events', cards);
  swap('browse', browse);
  swap('count', `${events.length} events found`);
  html = html.replace(/<title>[^<]*<\/title>/, `<title>US Professional Conferences ${years}: CME, Medical, Tech &amp; AI | Conferix</title>`);
  html = html.replace(/(<meta property="og:title" content=")[^"]*(")/, `$1US Professional Conferences ${years} | Conferix$2`);
  // hide the loading skeleton when the static list is present
  html = html.replace(/<div id="loading" class="cx-loading"[^>]*>/, `<div id="loading" class="cx-loading" aria-label="Loading events"${events.length ? ' style="display:none"' : ''}>`);

  fs.writeFileSync(file, crlf ? html.replace(/\n/g, '\r\n') : html);
}

const hashOf = ev => crypto.createHash('sha1').update(JSON.stringify([
  ev.title, ev.description, ev.start_date, ev.end_date, ev.venue_name, ev.venue_address, ev.city,
  ev.organizer, ev.industry, ev.registration_url, ev.image_url, ev.is_free, ev.cme, ev.ai,
])).digest('hex').slice(0, 16);

function eventPage(ev, built, events, { archived = false } = {}) {
  const yr = String(ev.start_date).slice(0, 4);
  const baseName = ev.title.replace(/\b(19|20)\d{2}\b/g, '').replace(/\s+/g, ' ').replace(/[\s|:\-–]+$/, '').trim();
  const where = cityLabel(ev);
  const cityShort = ev.city || 'USA';
  const cr = credits(ev);
  const hasCreditCount = /^Up to/.test(cr);
  const title = `${baseName} ${yr} — ${cityShort}: Dates, ${hasCreditCount ? 'CME Credits' : 'Venue'} & Registration`;
  const description = archived
    ? `${baseName} ${yr} took place ${dateRange(ev)} in ${where}. See dates, venue and organizer, plus upcoming ${ev.industry} events on Conferix.`
    : `${baseName} ${yr} takes place ${dateRange(ev)} in ${where}${ev.venue_name ? ` at ${ev.venue_name}` : ''}.${hasCreditCount ? ` ${cr}.` : ''} Dates, venue, organizer and registration link.`;
  const hasContent = (ev.description && ev.description.length >= 40) || !!ev.venue_name || ev.cme;
  const listedIn = built.filter(p => p.filter(ev));
  const home = listedIn.find(p => p.index) || listedIn[0];
  const related = events.filter(x => x.slug !== ev.slug && x.industry === ev.industry).slice(0, 3);

  const facts = [
    ['Dates', dateRange(ev)],
    ['Location', [ev.venue_name, where].filter(Boolean).join(' · ')],
    ev.organizer ? ['Organizer', ev.organizer] : null,
    ['Category', ev.industry + (ev.cme ? ' · CME/CE' : '')],
    cr ? ['Credits', cr] : null,
  ].filter(Boolean);

  const listedHtml = listedIn.length
    ? `<p class="cx-listed">Listed in: ${listedIn.map(p => `<a href="${esc(p.path)}/">${esc(stripYears(fillYears(p.h1, p.years)))}</a>`).join(' · ')} · <a href="./">All US events</a></p>`
    : `<p class="cx-listed">Listed in: <a href="./">All US events</a></p>`;

  return head({
    title, description, canonical: eventUrl(ev), index: hasContent,
    jsonLd: { '@context': 'https://schema.org', ...jsonLdEvent(ev) },
  }) + hero(ev.title, `${dateRange(ev)} · ${where}`, home ? { href: `${home.path}/`, label: stripYears(fillYears(home.h1, home.years)) } : { href: './', label: 'All US events' }) + `
        <article class="cx-detail">
            ${archived ? `<p class="cx-ended">This event has ended. Browse upcoming ${esc(ev.industry)} events below.</p>` : ''}
            <dl class="cx-facts">${facts.map(([k, v]) => `<div class="cx-fact"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
            ${ev.description ? `<p class="cx-desc">${esc(ev.description)}</p>` : ''}
            ${!archived && ev.registration_url ? `<a class="cx-register" href="${esc(ev.registration_url)}" target="_blank" rel="noopener nofollow">Register on the official site &rarr;</a>
            <p class="cx-register-note">Registration is handled by ${esc(ev.organizer || 'the organizer')}.</p>` : ''}
            ${listedHtml}
        </article>
        ${related.length ? `<section class="cx-related"><h2>${archived ? 'Upcoming' : 'More'} ${esc(ev.industry)} events</h2><div class="cx-grid">${related.map(card).join('')}</div></section>` : ''}
        ${signupBox(home ? home.signup : { label: `${ev.industry} events`, industries: ev.industry })}
        ${browseLinks(null, built)}` + footer();
}

function main() {
  const data = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'events.json'), 'utf8'));
  const seenSlugs = new Set();
  const events = (data.events || [])
    .filter(e => e && e.title && e.start_date)
    .filter(e => !/^(breadcrumbs?|navigation|menu|home|events?)$/i.test(e.title.trim()))
    .map(e => {
      const ev = { ...e };
      // Drop scraped labels masquerading as venues (e.g. Pri-Med multi-line "CE / Exhibit Hall / Hotel", "Industry")
      const junk = v => !v || /\n/.test(v) || v.trim().length < 6 || /^(hotel|industry|and venue|venue|tba|tbd)$/i.test(v.trim());
      if (junk(ev.venue_name)) ev.venue_name = null;
      if (junk(ev.venue_address)) ev.venue_address = null;
      ev.industry = normalizeIndustry(ev.industry) || 'General';
      if (ev.cme === undefined) ev.cme = isCme(ev);
      if (ev.ai === undefined) ev.ai = isAi(ev, e.industry);
      ev.slug = ev.slug || eventSlug(ev);
      if (seenSlugs.has(ev.slug)) ev.slug = `${ev.slug}-${String(ev.start_date).slice(5, 10)}`;
      seenSlugs.add(ev.slug);
      return ev;
    })
    .filter(ev => (ev.end_date || ev.start_date) >= TODAY)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));

  // ---- state: real lastmod per event + archive of past events ----
  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : { events: {} };
  const keep = {
    id: 1, slug: 1, title: 1, description: 1, start_date: 1, end_date: 1, venue_name: 1, venue_address: 1, city: 1,
    organizer: 1, industry: 1, registration_url: 1, image_url: 1, is_free: 1, cme: 1, ai: 1,
  };
  const slim = ev => Object.fromEntries(Object.entries(ev).filter(([k]) => keep[k]));
  for (const ev of events) {
    const h = hashOf(ev);
    const prev = state.events[ev.slug];
    ev.lastmod = prev && prev.hash === h ? prev.lastmod : TODAY;
    state.events[ev.slug] = { hash: h, lastmod: ev.lastmod, data: slim(ev) };
  }
  const current = new Set(events.map(e => e.slug));
  const cutoff = new Date(Date.now() - ARCHIVE_DAYS * 864e5).toISOString().slice(0, 10);
  const archived = [];
  for (const [slug, st] of Object.entries(state.events)) {
    if (current.has(slug)) continue;
    const ended = (st.data.end_date || st.data.start_date) < TODAY;
    if (!ended || (st.data.end_date || st.data.start_date) < cutoff) { delete state.events[slug]; continue; } // removed or too old
    archived.push({ ...st.data, slug });
  }

  // remove pages from the previous run (they are regenerated below)
  if (fs.existsSync(MANIFEST)) {
    const prev = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
    for (const rel of prev.files || []) {
      const full = path.join(PUBLIC, rel);
      if (fs.existsSync(full)) fs.unlinkSync(full);
      let dir = path.dirname(full);
      while (dir.startsWith(PUBLIC) && dir !== PUBLIC && fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
        fs.rmdirSync(dir); dir = path.dirname(dir);
      }
    }
  }

  const written = [];
  const sitemap = [{ loc: `${SITE}/`, lastmod: TODAY }];
  const report = [];

  const built = PAGES.map(p => {
    const list = events.filter(p.filter);
    if (p.sort) list.sort(p.sort);
    return { ...p, list, years: yearsLabel(list), index: list.length >= p.minIndex };
  });

  for (const p of built) {
    const h1 = fillYears(p.h1, p.years);
    let body = '';
    if (p.list.length === 0) {
      body = `<div class="cx-empty-note">No upcoming events in this list right now — new ones are added twice a week. Subscribe below and we'll email you when they're announced.</div>`;
    } else if (p.groupBy) {
      const groups = [];
      for (const ev of p.list) {
        const g = p.groupBy(ev);
        let grp = groups.find(x => x.name === g);
        if (!grp) groups.push(grp = { name: g, items: [] });
        grp.items.push(ev);
      }
      body = `<div class="cx-grid">${groups.map(g => `<h2 class="cx-month">${esc(g.name)}</h2>${g.items.map(card).join('')}`).join('')}</div>`;
    } else {
      body = `<div class="cx-grid">${p.list.map(card).join('')}</div>`;
    }

    const jsonLd = [
      {
        '@context': 'https://schema.org', '@type': 'ItemList', name: h1,
        itemListElement: p.list.map((ev, i) => ({ '@type': 'ListItem', position: i + 1, url: eventUrl(ev), item: jsonLdEvent(ev) })),
      },
      faqJsonLd(p),
    ].filter(Boolean);

    const html = head({
      title: fillYears(p.title, p.years), description: fillYears(p.description, p.years),
      canonical: pageUrl(p.path), index: p.index, jsonLd,
    }) + hero(h1, null, { href: './', label: 'All US events' }) + `
        ${introHtml(p)}
        <p class="cx-count-line">${p.list.length} upcoming event${p.list.length === 1 ? '' : 's'}</p>
        ${body}
        ${faqHtml(p)}
        ${signupBox(p.signup)}
        ${browseLinks(p.path, built)}` + footer();

    writeFile(`${p.path}/index.html`, html, written);
    if (p.index) sitemap.push({ loc: pageUrl(p.path), lastmod: TODAY });
    report.push({ page: `/usa/${p.path}/`, h1, events: p.list.length, indexed: p.index, faq: !!faqJsonLd(p) });
  }

  // upcoming event pages (in the sitemap when they have real content)
  let indexedEvents = 0;
  for (const ev of events) {
    writeFile(`events/${ev.slug}/index.html`, eventPage(ev, built, events), written);
    const hasContent = (ev.description && ev.description.length >= 40) || !!ev.venue_name || ev.cme;
    if (hasContent) { sitemap.push({ loc: eventUrl(ev), lastmod: ev.lastmod }); indexedEvents++; }
  }
  // past event pages: stay live with an "ended" note, never in the sitemap
  for (const ev of archived) {
    writeFile(`events/${ev.slug}/index.html`, eventPage(ev, built, events, { archived: true }), written);
  }

  // /usa/ homepage static regions
  renderHome(events, built);

  // sitemap (conferix.com/usa/sitemap.xml — child of the conferix.com/sitemap.xml index)
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap.map(u => `  <url><loc>${esc(u.loc)}</loc><lastmod>${u.lastmod}</lastmod></url>`).join('\n')}
</urlset>
`;
  writeFile('sitemap.xml', xml, written);
  fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
  fs.writeFileSync(MANIFEST, JSON.stringify({ generated: new Date().toISOString(), files: written }, null, 1));

  console.log(`Built ${built.length} landing pages, ${events.length} upcoming event pages (${indexedEvents} in sitemap), ${archived.length} archived event pages, sitemap with ${sitemap.length} URLs`);
  console.table(report);
}

main();
