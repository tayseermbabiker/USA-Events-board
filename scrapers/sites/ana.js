const BaseScraper = require('../base-scraper');
const config = require('../config');
const logger = require('../utils/logger');
const { classifyIndustry } = require('../utils/industry-map');

const LISTING_URL = 'https://www.ana.net/calendar/index';

class ANAScraper extends BaseScraper {
  constructor() {
    super('ANA');
  }

  async scrape() {
    logger.info(this.name, `Fetching listing: ${LISTING_URL}`);
    await this.page.goto(LISTING_URL, { waitUntil: 'domcontentloaded' });
    await this.page.waitForTimeout(5000);

    const rawEvents = await this.page.evaluate(() => {
      const results = [];
      const seen = new Set();

      // Only select conference cards — skip committee, training, webinar
      const cards = document.querySelectorAll('div.card.conference');
      for (const card of cards) {
        const titleEl = card.querySelector('h2.card-title a, .card-title a');
        if (!titleEl) continue;

        const title = titleEl.textContent.trim();
        if (!title || title.length < 5 || seen.has(title)) continue;
        seen.add(title);

        const href = titleEl.href;

        // Date spans
        const dateEl = card.querySelector('span.event-date.event-day, span.event-day');
        const dateText = dateEl ? dateEl.textContent.trim() : '';

        // Location
        const infoSpans = card.querySelectorAll('span.event-info');
        let locationText = '';
        for (const span of infoSpans) {
          const text = span.textContent.trim();
          // Skip the date span and time span
          if (text.includes('202') && !text.includes(',')) continue;
          if (/^\d{1,2}:\d{2}/.test(text)) continue;
          if (text.length > 3 && !text.match(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/)) {
            locationText = text;
          }
        }

        // Get all text for location fallback
        const fullText = card.textContent || '';

        results.push({ title, href, dateText, locationText, fullText });
      }

      return results;
    });

    logger.info(this.name, `Found ${rawEvents.length} conference events`);
    this.foundCount = rawEvents.length;

    const events = [];
    const seenHref = new Set(); // the calendar lists some conferences twice under different names

    for (const raw of rawEvents) {
      // Skip virtual events
      if (/virtual|webinar|online/i.test(raw.locationText)) {
        logger.info(this.name, `Skipping virtual event: ${raw.title}`);
        continue;
      }
      if (raw.href && seenHref.has(raw.href)) {
        logger.info(this.name, `Skipping duplicate listing: ${raw.title}`);
        continue;
      }
      if (raw.href) seenHref.add(raw.href);

      // Event page: official title, exact dates, venue, address and description
      const d = raw.href ? await this.fetchDetails(raw.href) : {};

      const city = d.city || this.detectCity(raw.locationText + ' ' + raw.fullText);
      if (!city) {
        logger.info(this.name, `Skipping event without a city: ${raw.title} (${raw.locationText})`);
        continue;
      }

      const listed = this.parseDateRange(raw.dateText + ' ' + raw.fullText);
      const startDate = d.startDate || listed.startDate;
      const endDate = d.endDate || listed.endDate;
      const title = d.title || raw.title;

      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .substring(0, 80);

      events.push({
        title,
        description: d.description || this.factualDescription(title, { city, venue: d.venue, virtual: d.virtual }),
        start_date: startDate,
        end_date: endDate,
        venue_name: d.venue || null,
        venue_address: d.address || null,
        city,
        organizer: 'ANA',
        industry: classifyIndustry(title, 'Marketing'),
        is_free: false,
        registration_url: raw.href || LISTING_URL,
        image_url: null,
        source: 'ANA',
        source_event_id: `ana-${slug}`,
      });

      logger.info(this.name, `Added: ${title} (${city}${d.venue ? ', ' + d.venue : ''})`);
    }

    return events;
  }

  // Read an ANA conference page. Two layouts exist:
  //  - classic: "WHEN Start: Wednesday, October 6, 2027 ... End: Friday, October 8, 2027 WHERE <venue> <street> <City, ST 90067>"
  //  - new: "April 12–14 | Miami Beach, Fla. and Virtual" plus a meta description
  async fetchDetails(url) {
    try {
      await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await this.page.waitForTimeout(1500);
      const r = await this.page.evaluate(() => ({
        docTitle: document.title,
        meta: (document.querySelector('meta[name="description"]') || {}).content || (document.querySelector('meta[property="og:description"]') || {}).content || '',
        lines: document.body.innerText.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 120),
      }));
      const text = r.lines.join(' \n ');
      const out = {};

      const t = r.docTitle.split('|')[0].trim();
      if (/^20\d{2}\s/.test(t) && t.length > 10) out.title = t;

      const toIso = s => { const dt = new Date(`${s} 12:00 UTC`); return isNaN(dt) ? null : dt.toISOString().slice(0, 10); };
      const start = text.match(/Start:\s*\w+,\s*([A-Za-z]+ \d{1,2}, \d{4})/);
      const end = text.match(/End:\s*\w+,\s*([A-Za-z]+ \d{1,2}, \d{4})/);
      if (start) out.startDate = toIso(start[1]);
      if (end) out.endDate = toIso(end[1]);

      const w = r.lines.findIndex(l => /^WHERE$/i.test(l));
      if (w >= 0) {
        const block = r.lines.slice(w + 1, w + 6);
        const ci = block.findIndex(l => /,\s*[A-Z]{2}\s+\d{5}/.test(l));
        if (ci >= 1) {
          out.venue = block[0];
          out.address = block.slice(1, ci + 1).join(', ');
          out.city = this.normalizeCity(block[ci].replace(/,\s*[A-Z]{2}\s+\d{5}.*$/, ''));
        }
      }
      if (!out.city) {
        const nw = text.match(/\|\s*([A-Za-z .]+?),\s*(?:[A-Z][a-z]{1,4}\.?|[A-Z]{2})\b/);
        if (nw) out.city = this.normalizeCity(nw[1]);
      }

      out.virtual = /virtual registration|and virtual/i.test(text);
      if (r.meta && r.meta.length >= 60) out.description = r.meta.trim();
      return out;
    } catch (err) {
      logger.warn(this.name, `Could not read ${url}: ${String(err.message).split('\n')[0]}`);
      return {};
    }
  }

  // Facts-only description when the page has none (no invented claims)
  factualDescription(title, { city, venue, virtual }) {
    const name = title.replace(/^20\d{2}\s+/, '');
    const where = venue ? `at ${venue}, ${city}` : `in ${city}`;
    return `${name} is an industry conference from the ANA (Association of National Advertisers) held ${where}${virtual ? ', with in-person and virtual registration' : ''}.`;
  }

  normalizeCity(text) {
    const t = String(text || '').trim();
    const lower = t.toLowerCase();
    if (/new york|manhattan|brooklyn/.test(lower)) return 'New York';
    if (/^washington/.test(lower)) return 'Washington DC';
    if (/miami/.test(lower)) return 'Miami';
    return t || null;
  }

  parseDateRange(text) {
    if (!text) return { startDate: null, endDate: null };

    const months = {
      jan: '01', january: '01', feb: '02', february: '02', mar: '03', march: '03',
      apr: '04', april: '04', may: '05', jun: '06', june: '06',
      jul: '07', july: '07', aug: '08', august: '08', sep: '09', september: '09',
      oct: '10', october: '10', nov: '11', november: '11', dec: '12', december: '12',
    };

    const rangeMatch = text.match(
      /(\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b)\s+(\d{1,2})\s*[-–]\s*(?:(\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b)\s+)?(\d{1,2})\s*,?\s*(\d{4})/i
    );

    if (rangeMatch) {
      const startMonth = months[rangeMatch[1].toLowerCase().substring(0, 3)];
      const startDay = rangeMatch[2].padStart(2, '0');
      const endMonthRaw = rangeMatch[3];
      const endDay = rangeMatch[4].padStart(2, '0');
      const year = rangeMatch[5];
      const endMonth = endMonthRaw ? months[endMonthRaw.toLowerCase().substring(0, 3)] : startMonth;

      return {
        startDate: `${year}-${startMonth}-${startDay}`,
        endDate: `${year}-${endMonth}-${endDay}`,
      };
    }

    const singleMatch = text.match(
      /(\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b)\s+(\d{1,2})\s*,?\s*(\d{4})/i
    );

    if (singleMatch) {
      const month = months[singleMatch[1].toLowerCase().substring(0, 3)];
      const day = singleMatch[2].padStart(2, '0');
      const year = singleMatch[3];
      return { startDate: `${year}-${month}-${day}`, endDate: null };
    }

    return { startDate: null, endDate: null };
  }

  detectCity(text) {
    const lower = (text || '').toLowerCase();
    if (lower.includes('austin')) return 'Austin';
    if (lower.includes('san francisco') || lower.includes(' sf')) return 'San Francisco';
    if (lower.includes('san diego')) return 'San Diego';
    if (lower.includes('new york') || lower.includes('nyc') || lower.includes('manhattan')) return 'New York';
    if (lower.includes('brooklyn')) return 'Brooklyn';
    if (lower.includes('los angeles') || lower.includes(' la,') || lower.includes(' la ')) return 'Los Angeles';
    if (lower.includes('miami')) return 'Miami';
    if (lower.includes('chicago')) return 'Chicago';
    if (lower.includes('seattle')) return 'Seattle';
    if (lower.includes('denver')) return 'Denver';
    if (lower.includes('boston')) return 'Boston';
    if (lower.includes('washington') || lower.includes(' dc') || lower.includes('oxon hill') || lower.includes('national harbor')) return 'Washington DC';
    if (lower.includes('nashville')) return 'Nashville'; // keep the real city
    return null;
  }
}

module.exports = ANAScraper;
