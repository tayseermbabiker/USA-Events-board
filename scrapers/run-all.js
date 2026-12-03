const path = require('path');
const fs = require('fs');
const config = require('./config');
const logger = require('./utils/logger');
const pLimit = require('p-limit');

// Import all scrapers
const EventbriteScraper = require('./sites/eventbrite');
const MeetupScraper = require('./sites/meetup');
const LumaScraper = require('./sites/luma');
const EMedEventsScraper = require('./sites/emedevents');
const PriMedScraper = require('./sites/primed');
const AMSScraper = require('./sites/ams');
const ClioScraper = require('./sites/clio');
const StartupGrindScraper = require('./sites/startupgrind');
const USChamberScraper = require('./sites/uschamber');
const AllConferenceAlertScraper = require('./sites/allconferencealert');
const LegalWeekScraper = require('./sites/legalweek');
const DigiMarConScraper = require('./sites/digimarcon');
const TerrapinnNAScraper = require('./sites/terrapinn-na');
const JavitsScraper = require('./sites/javits');
const FIAScraper = require('./sites/fia');
const PionlineScraper = require('./sites/pionline');
const MilkenScraper = require('./sites/milken');
const ACGScraper = require('./sites/acg');
const FamilyOfficeScraper = require('./sites/familyoffice');
const FintechWeeklyScraper = require('./sites/fintechweekly');
const ANAScraper = require('./sites/ana');
const AiConferencesScraper = require('./sites/ai-conferences');

const ALL_SCRAPERS = [
  { key: 'eventbrite',         Cls: EventbriteScraper },
  { key: 'meetup',             Cls: MeetupScraper },
  { key: 'luma',               Cls: LumaScraper },
  { key: 'emedevents',         Cls: EMedEventsScraper },
  { key: 'primed',             Cls: PriMedScraper },
  { key: 'ams',                Cls: AMSScraper },
  { key: 'clio',               Cls: ClioScraper },
  { key: 'startupgrind',       Cls: StartupGrindScraper },
  { key: 'uschamber',          Cls: USChamberScraper },
  { key: 'allconferencealert', Cls: AllConferenceAlertScraper },
  { key: 'legalweek',          Cls: LegalWeekScraper },
  { key: 'digimarcon',         Cls: DigiMarConScraper },
  { key: 'terrapinnna',        Cls: TerrapinnNAScraper },
  { key: 'javits',             Cls: JavitsScraper },
  { key: 'fia',                Cls: FIAScraper },
  { key: 'pionline',           Cls: PionlineScraper },
  { key: 'milken',             Cls: MilkenScraper },
  { key: 'acg',                Cls: ACGScraper },
  { key: 'familyoffice',       Cls: FamilyOfficeScraper },
  { key: 'fintechweekly',      Cls: FintechWeeklyScraper },
  { key: 'ana',                Cls: ANAScraper },
  { key: 'aiconferences',      Cls: AiConferencesScraper },
];

const CONCURRENCY = 4;

async function postBatch(events) {
  const url = config.webhookUrl;
  logger.info('Runner', `POSTing batch of ${events.length} events to webhook`);

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(events),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`POST failed (${res.status}): ${text}`);
  }

  const json = await res.json();
  logger.info('Runner', `Response: ${json.message || JSON.stringify(json.results)}`);
  return json;
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Scrape a single source, isolated so a failure can't take down the run
async function runSource({ key, Cls }) {
  if (!config.scrapers[key]?.enabled) {
    logger.info('Runner', `Skipping ${key} (disabled)`);
    return { key, status: 'skipped', count: 0, events: [] };
  }

  logger.info('Runner', `--- ${key} START ---`);
  try {
    const scraper = new Cls();
    const events = await scraper.run();
    const health = scraper.fatalError
      ? `crashed — ${scraper.fatalError}`
      : (scraper.rawCount === 0 ? 'read 0 items from the page (layout change or blocked?)' : null);
    logger.info('Runner', `--- ${key} DONE (${events.length} events) ---`);
    return { key, status: events.length > 0 ? 'ok' : 'empty', count: events.length, events, health };
  } catch (err) {
    logger.error('Runner', `${key} failed: ${err.message}`);
    return { key, status: 'error', count: 0, events: [], error: err.message };
  }
}

async function main() {
  const startTime = Date.now();
  logger.info('Runner', `=== USA Scrape run started (concurrency=${CONCURRENCY}) ===`);

  const limit = pLimit(CONCURRENCY);
  const summary = {};
  const allEvents = [];

  // Run scrapers in parallel (4 at a time). One source failing doesn't kill the rest.
  const settled = await Promise.allSettled(
    ALL_SCRAPERS.map(s => limit(() => runSource(s)))
  );

  for (const r of settled) {
    if (r.status !== 'fulfilled') {
      logger.error('Runner', `Unexpected rejection: ${r.reason}`);
      continue;
    }
    const { key, status, count, events, error, health } = r.value;
    summary[key] = { status, count, ...(error && { error }), ...(health && { health }) };
    if (events && events.length) allEvents.push(...events);
  }

  logger.info('Runner', `Total events collected: ${allEvents.length}`);

  if (allEvents.length === 0) {
    logger.warn('Runner', 'No events scraped — nothing to POST');
    writeHealthReport(summary, ['- **All sources** returned 0 events — nothing was posted']);
    printSummary(summary, startTime);
    return;
  }

  // POST in batches sequentially (the webhook batches its own writes,
  // and parallel POSTs would just hammer Netlify without speeding anything up)
  const batchSize = config.batch.size;
  let posted = 0;
  let errors = 0;

  for (let i = 0; i < allEvents.length; i += batchSize) {
    const batch = allEvents.slice(i, i + batchSize);
    try {
      await postBatch(batch);
      posted += batch.length;
    } catch (err) {
      logger.error('Runner', `Batch POST failed: ${err.message}`);
      errors += batch.length;
    }
    if (i + batchSize < allEvents.length) {
      await sleep(config.batch.delayMs);
    }
  }

  logger.info('Runner', `Posted: ${posted}, Errors: ${errors}`);
  writeHealthReport(summary, errors ? [`- **Webhook**: ${errors} events failed to save (batch POST errors)`] : []);
  printSummary(summary, startTime);
}

// Write scrape-health.md when any source looks broken, so the workflow can open/update a GitHub issue.
// "Broken" = read 0 items from the page (layout change / blocked), crashed, or failed to save.
// A source that read items but filtered them all out (no professional events right now) is NOT an alert.
function writeHealthReport(summary, extraLines = []) {
  const lines = [];
  for (const [key, val] of Object.entries(summary)) {
    if (val.status === 'skipped') continue;
    if (val.status === 'error') lines.push(`- **${key}**: error — ${val.error}`);
    else if (val.health) lines.push(`- **${key}**: ${val.health}`);
  }
  lines.push(...extraLines);
  const file = path.join(__dirname, '..', 'scrape-health.md');
  if (lines.length === 0) {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return;
  }
  const body = [
    `### Scrape health — ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    '',
    'These sources need attention (the rest of the run completed normally):',
    '',
    ...lines,
  ].join('\n');
  fs.writeFileSync(file, body + '\n');
  logger.warn('Runner', `Health issues found:\n${lines.join('\n')}`);
}

function printSummary(summary, startTime) {
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  logger.info('Runner', '=== Summary ===');
  for (const [key, val] of Object.entries(summary)) {
    const suffix = val.error ? ` — ${val.error}` : '';
    logger.info('Runner', `  ${key}: ${val.status} (${val.count} events)${suffix}`);
  }
  logger.info('Runner', `Total time: ${elapsed}s`);
  logger.info('Runner', '=== USA Scrape run complete ===');
  logger.close();
}

main().catch(err => {
  logger.error('Runner', `Fatal: ${err.message}`);
  logger.close();
  process.exit(1);
});
