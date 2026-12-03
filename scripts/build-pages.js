// Build SEO landing pages + one page per event + sitemap.xml from public/events.json.
// Runs in the scrape workflow right after export-events.js; output is committed with events.json.
//   node scripts/build-pages.js
const fs = require('fs');
const path = require('path');
const { normalizeIndustry, isCme, isAi, eventSlug } = require('../lib/categories');

const SITE = 'https://conferix.com/usa';
const PUBLIC = path.join(__dirname, '..', 'public');
const MANIFEST = path.join(PUBLIC, '.generated-pages.json');

const now = new Date();
const TODAY = now.toISOString().slice(0, 10);
// From October onward people search next year's events
const YEAR = now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();

// ---------- landing pages ----------
const PAGES = [
  {
    path: 'cme-conferences',
    h1: `CME Conferences ${YEAR}`,
    title: `CME Conferences ${YEAR} — Upcoming CME/CE Medical Conferences in the US`,
    description: `Upcoming CME conferences in ${YEAR} across the US: dates, cities, credits and registration links for physicians, NPs and PAs. Updated twice a week.`,
    intro: `Live CME/CE conferences where physicians, nurse practitioners and PAs can earn accredited credits in person. Each listing shows dates, city and the number of credits offered where the organizer publishes it, with a direct link to register. The list updates twice a week as new conferences are announced.`,
    filter: e => e.cme,
    signup: { label: 'CME conferences', industries: 'Healthcare' },
    minIndex: 3,
  },
  {
    path: 'medical-conferences',
    h1: `Medical Conferences ${YEAR}`,
    title: `Medical Conferences ${YEAR} — Upcoming Healthcare Conferences in the US`,
    description: `Upcoming medical and healthcare conferences in ${YEAR} across the US, from clinical meetings to health-industry summits. Dates, cities and registration links.`,
    intro: `Medical and healthcare conferences across the US — clinical education, hospital and health-system leadership, pharma and health-tech industry events. Industry and leadership events are listed first, followed by accredited CME/CE meetings. Every listing links straight to the organizer's registration page.`,
    filter: e => e.industry === 'Healthcare',
    sort: (a, b) => (a.cme - b.cme) || a.start_date.localeCompare(b.start_date),
    groupBy: e => (e.cme ? 'Accredited CME/CE conferences' : 'Healthcare industry & leadership events'),
    signup: { label: 'medical conferences', industries: 'Healthcare' },
    minIndex: 3,
  },
  {
    path: 'tech-conferences',
    h1: `Tech Conferences ${YEAR}`,
    title: `Tech Conferences ${YEAR} — Upcoming Technology & AI Conferences in the US`,
    description: `Upcoming tech conferences in ${YEAR} across the US: fintech, AI, software and digital events with dates, cities and registration links.`,
    intro: `Technology conferences across the US for engineers, product and IT leaders, founders and investors — from fintech and AI to enterprise software. Each listing has dates, city and a direct registration link, and the list refreshes twice a week.`,
    filter: e => e.industry === 'Tech & AI',
    signup: { label: 'tech conferences', industries: 'Tech & AI' },
    minIndex: 3,
  },
  {
    path: 'new-york/tech-events',
    h1: `Tech Events in New York (NYC) ${YEAR}`,
    title: `Tech Events in New York (NYC) ${YEAR} — Conferences & Summits`,
    description: `Upcoming tech events and conferences in New York City in ${YEAR}: fintech, AI and software events with dates, venues and registration links.`,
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
    h1: `Marketing Conferences ${YEAR}`,
    title: `Marketing Conferences ${YEAR} — Upcoming Marketing Events in the US`,
    description: `Upcoming marketing conferences in ${YEAR} across the US: brand, media, data and AI-for-marketing events with dates, cities and registration links.`,
    intro: `Marketing conferences across the US for brand, media, growth and marketing-technology professionals. See what's coming up, where it's held and register directly with the organizer.`,
    filter: e => e.industry === 'Marketing',
    signup: { label: 'marketing conferences', industries: 'Marketing' },
    minIndex: 3,
  },
  {
    path: 'ai-conferences',
    h1: `AI Conferences ${YEAR}`,
    title: `AI Conferences ${YEAR} — Upcoming Artificial Intelligence Conferences in the US`,
    description: `Upcoming AI conferences in ${YEAR} across the US: artificial intelligence, machine learning and generative AI events with dates, cities and registration links.`,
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
        @media (max-width: 640px) { body.cx-page .cx-seo { padding: 0 16px; margin-top: -50px; } .cx-facts { grid-template-columns: 1fr; } .cx-detail { padding: 22px 18px; } }
    </style>
${jsonLd ? `    <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>\n` : ''}</head>`;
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
    .map(p => `<li><a href="${esc(p.path)}/">${esc(p.h1.replace(/ \d{4}$/, ''))}</a></li>`).join('');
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

  // remove pages from the previous run (expired events, etc.)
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
  const sitemap = [`${SITE}/`];
  const report = [];

  const built = PAGES.map(p => {
    const list = events.filter(p.filter);
    if (p.sort) list.sort(p.sort);
    return { ...p, list, index: list.length >= p.minIndex };
  });

  for (const p of built) {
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
      body = groups.map(g => `<h2 class="cx-month">${esc(g.name)}</h2>${g.items.map(card).join('')}`).join('');
      body = `<div class="cx-grid">${body}</div>`;
    } else {
      body = `<div class="cx-grid">${p.list.map(card).join('')}</div>`;
    }

    const html = head({
      title: p.title, description: p.description, canonical: pageUrl(p.path), index: p.index,
      jsonLd: {
        '@context': 'https://schema.org', '@type': 'ItemList', name: p.h1,
        itemListElement: p.list.map((ev, i) => ({ '@type': 'ListItem', position: i + 1, item: jsonLdEvent(ev) })),
      },
    }) + hero(p.h1, null, { href: './', label: 'All US events' }) + `
        <p class="cx-intro">${esc(p.intro)}</p>
        <p class="cx-count-line">${p.list.length} upcoming event${p.list.length === 1 ? '' : 's'}</p>
        ${body}
        ${signupBox(p.signup)}
        ${browseLinks(p.path, built)}` + footer();

    writeFile(`${p.path}/index.html`, html, written);
    if (p.index) sitemap.push(pageUrl(p.path));
    report.push({ page: `/usa/${p.path}/`, events: p.list.length, indexed: p.index });
  }

  // event pages
  let indexedEvents = 0;
  for (const ev of events) {
    const yr = String(ev.start_date).slice(0, 4);
    const baseName = ev.title.replace(/\b(19|20)\d{2}\b/g, '').replace(/\s+/g, ' ').replace(/[\s|:\-–]+$/, '').trim();
    const title = `${baseName} ${yr}: dates, location & registration`;
    const where = cityLabel(ev);
    const description = `${baseName} ${yr} takes place ${dateRange(ev)} in ${where}. Dates, venue, organizer${ev.cme ? ', CME/CE credits' : ''} and registration link.`;
    const hasContent = (ev.description && ev.description.length >= 40) || !!ev.venue_name || ev.cme;
    const home = built.find(p => p.index && p.filter(ev)) || built.find(p => p.filter(ev));
    const related = events.filter(x => x !== ev && x.industry === ev.industry).slice(0, 3);
    const cr = credits(ev);

    const facts = [
      ['Dates', dateRange(ev)],
      ['Location', [ev.venue_name, where].filter(Boolean).join(' · ')],
      ev.organizer ? ['Organizer', ev.organizer] : null,
      ['Category', ev.industry + (ev.cme ? ' · CME/CE' : '')],
      cr ? ['Credits', cr] : null,
    ].filter(Boolean);

    const html = head({
      title, description, canonical: eventUrl(ev), index: hasContent,
      jsonLd: { '@context': 'https://schema.org', ...jsonLdEvent(ev) },
    }) + hero(ev.title, `${dateRange(ev)} · ${where}`, home ? { href: `${home.path}/`, label: home.h1 } : { href: './', label: 'All US events' }) + `
        <article class="cx-detail">
            <dl class="cx-facts">${facts.map(([k, v]) => `<div class="cx-fact"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
            ${ev.description ? `<p class="cx-desc">${esc(ev.description)}</p>` : ''}
            ${ev.registration_url ? `<a class="cx-register" href="${esc(ev.registration_url)}" target="_blank" rel="noopener nofollow">Register on the official site &rarr;</a>
            <p class="cx-register-note">Registration is handled by ${esc(ev.organizer || 'the organizer')}.</p>` : ''}
        </article>
        ${related.length ? `<section class="cx-related"><h2>More ${esc(ev.industry)} events</h2><div class="cx-grid">${related.map(card).join('')}</div></section>` : ''}
        ${signupBox(home ? home.signup : { label: `${ev.industry} events`, industries: ev.industry })}
        ${browseLinks(null, built)}` + footer();

    writeFile(`events/${ev.slug}/index.html`, html, written);
    if (hasContent) { sitemap.push(eventUrl(ev)); indexedEvents++; }
  }

  // sitemap (conferix.com/usa/sitemap.xml — referenced from conferix.com/robots.txt)
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap.map(u => `  <url><loc>${esc(u)}</loc><lastmod>${TODAY}</lastmod></url>`).join('\n')}
</urlset>
`;
  writeFile('sitemap.xml', xml, written);
  fs.writeFileSync(MANIFEST, JSON.stringify({ generated: new Date().toISOString(), files: written }, null, 1));

  console.log(`Built ${built.length} landing pages, ${events.length} event pages (${indexedEvents} indexable), sitemap with ${sitemap.length} URLs`);
  console.table(report);
}

main();
