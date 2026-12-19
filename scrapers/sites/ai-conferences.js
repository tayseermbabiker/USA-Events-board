const BaseScraper = require('../base-scraper');
const logger = require('../utils/logger');

// Flagship US AI conferences. Each official site is checked for its CURRENT dates
// (schema.org Event JSON-LD first, then dates in the title/meta/headline text),
// so new editions are picked up automatically. To add a conference, add a line here.
const CONFERENCES = [
  { name: 'The AI Summit New York',              url: 'https://newyork.theaisummit.com/',        city: 'New York',      venue: 'Javits Center' },
  { name: 'Ai4: Artificial Intelligence Conference', url: 'https://ai4.io/vegas/',               city: 'Las Vegas',     venue: 'The Venetian' },
  { name: 'NVIDIA GTC AI Conference',            url: 'https://www.nvidia.com/gtc/',             city: 'San Jose',      venue: 'San Jose McEnery Convention Center' },
  { name: 'ODSC East AI Conference',             url: 'https://odsc.com/boston/',                city: 'Boston',        venue: 'Boston Convention and Exhibition Center' },
  { name: 'ODSC West AI Conference',             url: 'https://odsc.com/california/',            city: 'San Francisco', venue: 'Hyatt Regency San Francisco Airport' },
  // Multi-event pages: `after`/`before` = text that must sit right after/before the date (30 chars)
  { name: 'AI Engineer World\'s Fair',           url: 'https://www.ai.engineer/',                city: 'San Francisco', venue: 'Moscone West', after: /^[\s,|-]*(SF\b|san francisco)/i },
  { name: 'The AI Conference',                   url: 'https://aiconference.com/',               city: 'San Francisco', venue: null },
  { name: 'AI Infra Summit',                     url: 'https://ai-infra-summit.com/',            city: 'San Jose',      venue: 'San Jose McEnery Convention Center' },
  { name: 'NY Tech Week (AI & Tech)',            url: 'https://www.tech-week.com/',              city: 'New York',      venue: null, before: /\bNYC\b|new york/i },
];

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const MON = '(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const mi = s => MONTHS[String(s).slice(0, 4).toLowerCase().replace(/t$/, '')] ?? MONTHS[String(s).slice(0, 3).toLowerCase()];

// "Register by January 15, 2027" is a ticket deadline, not the event date
const DEADLINE = /\b(by|until|till|before|through|ends?|ending|expires?|closes?|deadline)(\s+(on|is))?\s*:?\s*$/i;

// All date ranges in a text: "June 3-5, 2027", "June 30 – July 2, 2027", "3–5 June 2027", "Sept. 8, 2027"
function findRanges(text) {
  const out = [];
  const t = text.replace(/–|—/g, '-').replace(/\./g, ' ').replace(/\s+/g, ' ');
  const reA = new RegExp(`${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*-\\s*(?:${MON}\\s+)?(\\d{1,2})(?:st|nd|rd|th)?)?,?\\s+(20\\d{2})`, 'gi');
  for (const m of t.matchAll(reA)) {
    const sm = mi(m[1]); const em = m[3] ? mi(m[3]) : sm;
    if (sm === undefined || em === undefined) continue;
    out.push({ start: iso(+m[5], sm, +m[2]), end: m[4] ? iso(+m[5], em, +m[4]) : null,
      before: t.slice(Math.max(0, m.index - 30), m.index), after: t.slice(m.index + m[0].length, m.index + m[0].length + 30) });
  }
  const reB = new RegExp(`(\\d{1,2})\\s*-\\s*(\\d{1,2})\\s+${MON},?\\s+(20\\d{2})`, 'gi');
  for (const m of t.matchAll(reB)) {
    const sm = mi(m[3]); if (sm === undefined) continue;
    out.push({ start: iso(+m[4], sm, +m[1]), end: iso(+m[4], sm, +m[2]),
      before: t.slice(Math.max(0, m.index - 30), m.index), after: t.slice(m.index + m[0].length, m.index + m[0].length + 30) });
  }
  return out;
}

class AiConferencesScraper extends BaseScraper {
  constructor() {
    super('AI Conferences');
  }

  async scrape() {
    const today = new Date().toISOString().slice(0, 10);
    const horizon = new Date(); horizon.setMonth(horizon.getMonth() + 18);
    const maxIso = horizon.toISOString().slice(0, 10);
    const events = [];
    let reachable = 0;

    for (const conf of CONFERENCES) {
      try {
        // Retry with longer waits: some sites render dates late or return temporary server errors
        let candidates = [];
        let loaded = false;
        let last = '';
        for (const waitMs of [2500, 7000, 12000]) {
          let status;
          try {
            const res = await this.page.goto(conf.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
            status = res ? res.status() : 0;
          } catch (err) {
            last = String(err.message).split('\n')[0];
            continue;
          }
          await this.page.waitForTimeout(waitMs);
          last = `HTTP ${status}, "${(await this.page.title()).slice(0, 60)}"`;
          if (status >= 400) continue;
          loaded = true;

          const page = await this.page.evaluate(() => {
            const ld = [];
            for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
              try {
                const j = JSON.parse(s.textContent);
                const walk = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(walk);
                  if (/Event/.test(o['@type'] || '') && o.startDate) ld.push({ start: o.startDate, end: o.endDate || null, name: o.name || null });
                  Object.values(o).forEach(walk); };
                walk(j);
              } catch { /* ignore */ }
            }
            const meta = n => (document.querySelector(`meta[name="${n}"],meta[property="${n}"]`) || {}).content || '';
            const heads = [...document.querySelectorAll('h1,h2,h3')].slice(0, 12).map(h => h.innerText).join(' | ');
            return { ld, text: [document.title, meta('description'), meta('og:description'), meta('og:title'), heads, document.body.innerText.slice(0, 5000)].join(' \n ') };
          });

          const anchored = conf.before || conf.after;
          candidates = [
            // on multi-event pages only trust dates anchored to the right label
            ...(anchored ? [] : page.ld.map(x => ({ start: String(x.start).slice(0, 10), end: x.end ? String(x.end).slice(0, 10) : null }))),
            ...findRanges(page.text).filter(c => !DEADLINE.test(c.before) && (!conf.before || conf.before.test(c.before)) && (!conf.after || conf.after.test(c.after))),
          ].filter(c => /^\d{4}-\d{2}-\d{2}$/.test(c.start) && (c.end || c.start) >= today && c.start <= maxIso)
           .sort((a, b) => a.start.localeCompare(b.start));
          if (candidates.length) break;
        }
        if (loaded) reachable++;

        if (!candidates.length) {
          logger.info(this.name, `${conf.name}: ${loaded ? 'no upcoming dates found' : 'site did not load'} (${last})`);
          continue;
        }
        const { start, end } = candidates[0];
        const year = start.slice(0, 4);
        const slug = conf.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

        events.push({
          title: `${conf.name} ${year}`,
          description: `${conf.name} — a leading artificial intelligence conference in ${conf.city}, for AI practitioners, engineers, leaders and investors.`,
          start_date: start,
          end_date: end && end !== start ? end : null,
          venue_name: conf.venue,
          venue_address: null,
          city: conf.city,
          organizer: null,
          industry: 'AI',
          is_free: false,
          registration_url: conf.url,
          image_url: null,
          source: 'AI Conferences',
          source_event_id: `aiconf-${slug}-${year}`,
        });
        logger.info(this.name, `Added: ${conf.name} ${year} (${start}${end ? ' to ' + end : ''})`);
      } catch (err) {
        logger.warn(this.name, `${conf.name}: ${String(err.message).split('\n')[0]}`);
      }
    }

    this.foundCount = reachable; // sites that loaded; an empty result with sites reachable isn't "broken"
    return events;
  }
}

module.exports = AiConferencesScraper;
