const BaseScraper = require('../base-scraper');
const logger = require('../utils/logger');

// FIA (Futures Industry Association) flagship conferences.
// fia.org/fia/events has a "FUTURE CONFERENCES AT-A-GLANCE" block:
//   EXPO / October 19-21, 2027 / Chicago, IL
//   BOCA / March 8–10, 2027 / Boca Raton, FL   ...
// Read it as text lines and keep the US ones (", XX" state suffix).
const LISTING_URL = 'https://www.fia.org/fia/events';

const KNOWN = {
  'EXPO': { title: 'FIA Futures & Options Expo', url: 'https://www.fia.org/events/futures-options-expo' },
  'BOCA': { title: 'FIA International Futures Industry Conference (Boca)', url: 'https://www.fia.org/fia/events/fia-global-cleared-markets-conference' },
  'L&C': { title: 'FIA Law & Compliance Division Conference', url: 'https://www.fia.org/events/law-compliance-division-conference' },
  'FIA-SIFMA AMG FORUM': { title: 'FIA-SIFMA AMG Asset Management Derivatives Forum', url: 'https://www.fia.org/fia/events/asset-management-derivatives-forum' },
  'IDX': { title: 'FIA International Derivatives Expo (IDX)', url: 'https://www.fia.org/events/international-derivatives-expo' },
  'ASIA': { title: 'FIA Asia Derivatives Conference', url: 'https://www.fia.org/events/asia-derivatives-conference' },
};

const MONTHS = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11 };
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

class FIAScraper extends BaseScraper {
  constructor() {
    super('FIA');
  }

  async scrape() {
    logger.info(this.name, `Fetching: ${LISTING_URL}`);
    await this.page.goto(LISTING_URL, { waitUntil: 'domcontentloaded' });
    await this.page.waitForTimeout(2000);

    const lines = await this.page.evaluate(() => {
      const text = document.body.innerText;
      const start = text.search(/FUTURE CONFERENCES AT-A-GLANCE/i);
      if (start < 0) return [];
      return text.slice(start).split('\n').map(l => l.trim()).filter(Boolean).slice(1, 40);
    });

    // Find triples: NAME, "Month D-D, YYYY", "City, ST"
    const dateRe = /^([A-Za-z]+)\s+(\d{1,2})\s*[-–]\s*(?:([A-Za-z]+)\s+)?(\d{1,2}),\s*(\d{4})$/;
    const found = [];
    for (let i = 1; i < lines.length - 1; i++) {
      const m = lines[i].match(dateRe);
      if (!m) continue;
      found.push({ name: lines[i - 1].replace(/‑/g, '-'), m, place: lines[i + 1] });
    }
    this.foundCount = found.length;
    logger.info(this.name, `Found ${found.length} conferences in at-a-glance block`);

    const events = [];
    for (const { name, m, place } of found) {
      const state = (place.match(/,\s*([A-Z]{2})$/) || [])[1];
      if (!state) continue; // non-US (Singapore, London, ...)
      const sm = MONTHS[m[1].toLowerCase()];
      const em = m[3] ? MONTHS[m[3].toLowerCase()] : sm;
      if (sm === undefined || em === undefined) continue;
      const year = +m[5];
      const known = KNOWN[name.toUpperCase()] || { title: `FIA ${name}`, url: LISTING_URL };
      const city = place.replace(/,\s*[A-Z]{2}$/, '').trim();
      const cityNorm = /^washington$/i.test(city) && state === 'DC' ? 'Washington DC' : city;

      events.push({
        title: `${known.title} ${year}`,
        description: `FIA conference for the cleared derivatives and futures industry, ${m[0]} in ${place}.`,
        start_date: iso(year, sm, +m[2]),
        end_date: iso(year, em, +m[4]),
        venue_name: null,
        venue_address: place,
        city: cityNorm,
        organizer: 'FIA',
        industry: /law|compliance/i.test(known.title) ? 'Legal' : 'Finance',
        is_free: false,
        registration_url: known.url,
        image_url: null,
        source: 'FIA',
        source_event_id: `fia-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${year}`,
      });
      logger.info(this.name, `Added: ${known.title} ${year} (${place})`);
    }
    return events;
  }
}

module.exports = FIAScraper;
