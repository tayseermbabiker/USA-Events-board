const BaseScraper = require('../base-scraper');
const logger = require('../utils/logger');
const { classifyIndustry } = require('../utils/industry-map');

// Redesigned Dec 2026: listing cards are <a class="lr-conflist__card" href="/fintech-conferences/<id>">,
// filterable by ?region=americas. Each event page carries schema.org Event JSON-LD with dates + country.
const LISTING_URL = 'https://www.fintechweekly.com/fintech-conferences?region=americas';
const MAX_PAGES = 5;
const MAX_DETAILS = 60;

function stripTracking(href) {
  try {
    const u = new URL(href);
    [...u.searchParams.keys()].filter(k => /^utm_/i.test(k)).forEach(k => u.searchParams.delete(k));
    return u.toString();
  } catch { return href; }
}

class FintechWeeklyScraper extends BaseScraper {
  constructor() {
    super('FintechWeekly');
  }

  async scrape() {
    // 1) Collect event links from the Americas listing (follow ?page=N while new cards appear)
    const cards = new Map();
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = page === 1 ? LISTING_URL : `${LISTING_URL}&page=${page}`;
      logger.info(this.name, `Fetching listing: ${url}`);
      await this.page.goto(url, { waitUntil: 'domcontentloaded' });
      try {
        await this.page.waitForSelector('a.lr-conflist__card', { state: 'attached', timeout: 20000 });
      } catch {
        if (page === 1) logger.warn(this.name, 'No a.lr-conflist__card on listing page — layout may have changed');
        break;
      }
      const found = await this.page.evaluate(() => [...document.querySelectorAll('a.lr-conflist__card')].map(a => ({
        href: a.href,
        title: (a.querySelector('.lr-conflist__name') || {}).textContent?.trim() || '',
        loc: (a.querySelector('.lr-conflist__loc') || {}).textContent?.trim() || '',
        topic: (a.querySelector('.lr-conflist__topic') || {}).textContent?.trim() || '',
        summary: (a.querySelector('.lr-conflist__summary') || {}).textContent?.trim() || '',
        day: (a.querySelector('.lr-conflist__day') || {}).textContent?.trim() || '',
        mon: (a.querySelector('.lr-conflist__mon') || {}).textContent?.trim() || '',
      })));
      const before = cards.size;
      found.forEach(c => { if (c.href && c.title && !cards.has(c.href)) cards.set(c.href, c); });
      if (cards.size === before) break;
    }

    this.foundCount = cards.size;
    logger.info(this.name, `Found ${cards.size} Americas events on listing`);

    // 2) Visit each event page; keep US events using the JSON-LD country
    const events = [];
    for (const card of [...cards.values()].slice(0, MAX_DETAILS)) {
      try {
        await this.page.goto(card.href, { waitUntil: 'domcontentloaded' });
        const ld = await this.page.evaluate(() => {
          for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
            try {
              const j = JSON.parse(s.textContent);
              const arr = Array.isArray(j) ? j : [j];
              const ev = arr.find(x => x && x['@type'] === 'Event');
              if (ev) return ev;
            } catch { /* skip */ }
          }
          return null;
        });
        if (!ld || !ld.startDate) continue;

        const addr = (ld.location && ld.location.address) || {};
        const country = String(addr.addressCountry || '').toLowerCase();
        if (!/united states|^usa?$|^us$/.test(country)) continue;
        if (String(ld.startDate).startsWith('2099')) continue;

        const city = this.normalizeCity(addr.addressLocality || card.loc);
        const title = ld.name || card.title;
        const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').substring(0, 80);
        const official = ld.organizer && ld.organizer.url ? stripTracking(ld.organizer.url) : null;
        const description = ld.description || card.summary || '';

        events.push({
          title,
          description: description.substring(0, 5000),
          start_date: ld.startDate,
          end_date: ld.endDate || null,
          venue_name: ld.location && ld.location.name && ld.location.name !== addr.addressLocality ? ld.location.name : null,
          venue_address: null,
          city,
          organizer: null,
          industry: classifyIndustry(`${title} ${card.topic} ${description}`, 'Finance'),
          is_free: false,
          registration_url: official || card.href,
          image_url: null,
          source: 'Fintech Weekly',
          source_event_id: `ftw-${slug}`, // unchanged format so existing records update in place
        });
        logger.info(this.name, `Added: ${title} (${city || addr.addressLocality})`);
      } catch (err) {
        // Some listing pages redirect straight to the organizer's site — fall back to the card data
        const redirect = (String(err.message).match(/interrupted by another navigation to "([^"]+)"/) || [])[1];
        const fallback = redirect && !redirect.startsWith('chrome-error') ? this.fromCard(card, redirect) : null;
        if (fallback) {
          events.push(fallback);
          logger.info(this.name, `Added (from card, page redirects): ${fallback.title} (${fallback.city})`);
        } else {
          logger.warn(this.name, `Skipped ${card.href}: ${String(err.message).split('\n')[0]}`);
        }
      }
    }

    return events;
  }

  // Card-only event: year isn't shown, so take the next occurrence of day+month. US cities only.
  fromCard(card, officialUrl) {
    const US = /new york|nyc|brooklyn|san francisco|los angeles|miami|chicago|boston|washington|austin|denver|seattle|atlanta|dallas|houston|nashville|las vegas|charlotte|philadelphia|san diego|phoenix|orlando|minneapolis|salt lake|portland|detroit|tampa|fort lauderdale|boca raton|scottsdale|san antonio/i;
    if (!US.test(card.loc)) return null;
    const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    const m = MONTHS[String(card.mon).slice(0, 3).toLowerCase()];
    const d = parseInt(card.day, 10);
    if (m === undefined || !d) return null;
    const now = new Date();
    let year = now.getFullYear();
    if (new Date(year, m, d) < new Date(now.getFullYear(), now.getMonth(), now.getDate())) year += 1;
    const titleYear = (card.title.match(/\b(20\d{2})\b/) || [])[1];
    if (titleYear && +titleYear >= now.getFullYear()) year = +titleYear;
    const slug = card.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').substring(0, 80);
    return {
      title: card.title,
      description: card.summary.substring(0, 5000),
      start_date: `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      end_date: null,
      venue_name: null,
      venue_address: null,
      city: this.normalizeCity(card.loc),
      organizer: null,
      industry: classifyIndustry(`${card.title} ${card.topic} ${card.summary}`, 'Finance'),
      is_free: false,
      registration_url: stripTracking(officialUrl),
      image_url: null,
      source: 'Fintech Weekly',
      source_event_id: `ftw-${slug}`,
    };
  }

  normalizeCity(text) {
    const t = String(text || '').trim();
    const lower = t.toLowerCase();
    if (/new york|nyc|manhattan|brooklyn|jersey city/.test(lower)) return 'New York';
    if (/san francisco|oakland|san jose/.test(lower)) return 'San Francisco';
    if (/washington|national harbor|oxon hill|arlington/.test(lower)) return 'Washington DC';
    if (/los angeles/.test(lower)) return 'Los Angeles';
    if (/miami/.test(lower)) return 'Miami';
    return t || null; // keep the real city (e.g. Oak Brook, Fort Lauderdale)
  }
}

module.exports = FintechWeeklyScraper;
