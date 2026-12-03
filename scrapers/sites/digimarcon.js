const BaseScraper = require('../base-scraper');
const logger = require('../utils/logger');
const { classifyIndustry } = require('../utils/industry-map');

const LISTING_URL = 'https://digimarcon.com/events/';
const MAX_MONTHS_AHEAD = 15; // DigiMarCon lists placeholder editions years ahead (e.g. 2032)

/**
 * DigiMarCon publishes an EventSeries JSON-LD with one "BusinessEvent" per conference.
 * It's hand-written and not valid JSON (missing commas, unescaped quotes in venue names),
 * so instead of JSON.parse we split it into BusinessEvent blocks and read the
 * one-property-per-line `"key": "value"` pairs.
 */
function parseBlocks(txt) {
  return txt.split(/"@type"\s*:\s*"BusinessEvent"/).slice(1).map(block => {
    const fields = {};
    for (const line of block.split('\n')) {
      const m = line.match(/^\s*"([@A-Za-z]+)"\s*:\s*"(.*)"\s*,?\s*$/);
      if (m && !(m[1] in fields)) fields[m[1]] = m[2].replace(/\\"/g, '"').trim();
      if (/^\s*}/.test(line)) break; // end of this event
    }
    return fields;
  }).filter(f => f.name && f.startDate);
}

class DigiMarConScraper extends BaseScraper {
  constructor() {
    super('DigiMarCon');
  }

  async scrape() {
    logger.info(this.name, `Fetching listing: ${LISTING_URL}`);
    await this.page.goto(LISTING_URL, { waitUntil: 'domcontentloaded', timeout: 90000 });

    const scriptText = await this.page.evaluate(() =>
      [...document.querySelectorAll('script[type="application/ld+json"]')]
        .map(s => s.textContent)
        .find(t => /BusinessEvent/.test(t)) || '');

    const blocks = parseBlocks(scriptText);
    this.foundCount = blocks.length;
    logger.info(this.name, `Found ${blocks.length} BusinessEvent entries`);

    const horizon = new Date();
    horizon.setMonth(horizon.getMonth() + MAX_MONTHS_AHEAD);
    const horizonIso = horizon.toISOString().slice(0, 10);

    // The central listing only carries placeholder dates (2032+). Each conference's own site
    // has the real date in its <title>: "DigiMarCon West 2027 · April 7 - 8, 2027 · ...".
    const MONTHS = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11 };
    const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const seenSites = new Set();
    const usBlocks = blocks.filter(ev => {
      if (ev.addressCountry && !/^(US|USA|United States)$/i.test(ev.addressCountry)) return false;
      if (!ev.addressCountry && !ev.addressRegion) return false;
      if (/cruise|online|virtual|at ?home/i.test(`${ev.name} ${ev.location || ''}`)) return false;
      const site = (ev.url || ev['@id'] || '').replace(/^https?:\/\//, '').split('/')[0];
      if (!site || seenSites.has(site)) return false;
      seenSites.add(site);
      return true;
    });
    logger.info(this.name, `${usBlocks.length} US conference sites to check for real dates`);

    for (const ev of usBlocks) {
      const url = ev.url || ev['@id'];
      try {
        await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
        const title = await this.page.title();
        const m = title.match(/·\s*([A-Za-z]+)\s+(\d{1,2})(?:\s*[-–]\s*(?:([A-Za-z]+)\s+)?(\d{1,2}))?,\s*(\d{4})\s*·/);
        const sm = m ? MONTHS[m[1].toLowerCase()] : undefined;
        if (!m || sm === undefined) { ev.startDate = null; continue; }
        const em = m[3] ? MONTHS[m[3].toLowerCase()] : sm;
        ev.startDate = iso(+m[5], sm, +m[2]);
        ev.endDate = m[4] ? iso(+m[5], em === undefined ? sm : em, +m[4]) : null;
        const name = title.split('·')[0].split(/\s[–-]\s/)[0].trim(); // drop " – Digital Marketing Conference..." tails
        if (name) ev.name = name;
      } catch (err) {
        ev.startDate = null;
        logger.warn(this.name, `Could not read ${url}: ${String(err.message).split('\n')[0]}`);
      }
    }

    const events = [];
    const seenCityDate = new Set(); // same conference is listed under two domains (e.g. West / California)
    for (const ev of usBlocks) {
      if (!ev.startDate || ev.startDate > horizonIso) continue;
      if (/^nashvill$/i.test((ev.addressLocality || '').trim())) ev.addressLocality = 'Nashville'; // typo in their data
      const key = `${(ev.addressLocality || '').trim().toLowerCase()}|${ev.startDate}`;
      if (seenCityDate.has(key)) continue;
      seenCityDate.add(key);

      const city = this.detectCity(`${ev.addressLocality || ''} ${ev.addressRegion || ''}`) || (ev.addressLocality || '').trim() || null;
      if (!city) continue;

      const url = ev.url || ev['@id'] || LISTING_URL;
      const slug = url.replace(/^https?:\/\//, '').split('/')[0].replace(/[^a-z0-9]+/gi, '-').toLowerCase().substring(0, 60);
      const year = ev.startDate.slice(0, 4);

      events.push({
        title: ev.name,
        description: ev.description || `DigiMarCon digital marketing, media and advertising conference in ${city}.`,
        start_date: ev.startDate,
        end_date: ev.endDate || null,
        venue_name: ev.location || null,
        venue_address: [ev.address, ev.addressLocality, ev.addressRegion].filter(Boolean).join(', ') || null,
        city,
        organizer: 'DigiMarCon',
        industry: classifyIndustry(`${ev.name} marketing`, 'Marketing'),
        is_free: false,
        registration_url: url,
        image_url: ev.image || null,
        source: 'DigiMarCon',
        source_event_id: `dmc-${slug}-${year}`,
      });
      logger.info(this.name, `Added: ${ev.name} (${city}, ${ev.startDate})`);
    }

    return events;
  }

  detectCity(text) {
    const lower = (text || '').toLowerCase();
    if (lower.includes('new york') || lower.includes('nyc') || lower.includes('manhattan') || lower.includes('brooklyn')) return 'New York';
    if (lower.includes('san francisco')) return 'San Francisco';
    if (lower.includes('los angeles')) return 'Los Angeles';
    if (lower.includes('washington') && /\bdc\b|d\.c\./.test(lower)) return 'Washington DC';
    return null;
  }
}

module.exports = DigiMarConScraper;
