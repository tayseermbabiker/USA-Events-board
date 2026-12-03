const BaseScraper = require('../base-scraper');
const logger = require('../utils/logger');

// Legalweek (ALM) is one major annual conference in New York.
// Read the next edition's dates from the homepage instead of hard-coding a year.
const HOME_URL = 'https://www.event.law.com/legalweek/';
const MONTHS = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11 };
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

class LegalWeekScraper extends BaseScraper {
  constructor() {
    super('LegalWeek');
  }

  async scrape() {
    logger.info(this.name, `Fetching: ${HOME_URL}`);
    await this.page.goto(HOME_URL, { waitUntil: 'domcontentloaded' });
    await this.page.waitForTimeout(3000);

    const text = await this.page.evaluate(() => `${document.title}\n${document.body.innerText}`);
    this.foundCount = text.length > 500 ? 1 : 0;

    const today = new Date().toISOString().slice(0, 10);
    const re = /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})\s*[-–]\s*(?:(January|February|March|April|May|June|July|August|September|October|November|December)\s+)?(\d{1,2}),?\s*(20\d{2})/gi;
    let best = null;
    for (const m of text.matchAll(re)) {
      const sm = MONTHS[m[1].toLowerCase()];
      const em = m[3] ? MONTHS[m[3].toLowerCase()] : sm;
      const start = iso(+m[5], sm, +m[2]);
      if (start < today) continue;
      if (!best || start < best.start) best = { start, end: iso(+m[5], em, +m[4]), year: +m[5] };
    }
    if (!best) {
      logger.warn(this.name, 'No upcoming Legalweek dates found on homepage');
      return [];
    }

    logger.info(this.name, `Found: Legalweek ${best.year} — ${best.start} to ${best.end}`);
    return [{
      title: `Legalweek ${best.year}`,
      description: 'Legalweek is one of the largest legal industry and legal technology conferences in the US, covering AI, legal operations, eDiscovery, cybersecurity and law firm management for legal professionals, technologists and business leaders.',
      start_date: best.start,
      end_date: best.end,
      venue_name: 'New York Hilton Midtown',
      venue_address: '1335 6th Ave, New York, NY',
      city: 'New York',
      organizer: 'ALM',
      industry: 'Legal',
      is_free: false,
      registration_url: HOME_URL,
      image_url: null,
      source: 'LegalWeek',
      source_event_id: `legalweek-${best.year}`,
    }];
  }
}

module.exports = LegalWeekScraper;
