module.exports = {
  airtable: {
    baseId: 'appKiSt45AcFjSNw4',
    tableName: 'Events',
  },

  webhookUrl: process.env.WEBHOOK_URL || 'https://conferix.com/usa/.netlify/functions/receive-events',

  browser: {
    headless: true,
    timeout: 30000,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  },

  batch: {
    size: 50,
    delayMs: 2000,
  },

  scrapers: {
    eventbrite:    { enabled: false },
    meetup:        { enabled: false },
    luma:          { enabled: false },
    emedevents:    { enabled: false },
    primed:        { enabled: true },
    ams:           { enabled: true },
    clio:          { enabled: false }, // Cloudflare bot check blocks all automated access (Dec 2026)
    startupgrind:  { enabled: false }, // local chapter meetups — same brand rule as Meetup/Luma
    uschamber:          { enabled: false }, // returned 0 items Dec 2026; only ever produced 1 reception listing
    allconferencealert: { enabled: false }, // Cloudflare bot check
    legalweek:          { enabled: true },
    digimarcon:         { enabled: true },
    terrapinnna:        { enabled: true },
    javits:             { enabled: false }, // Vercel security checkpoint (HTTP 429)
    fia:                { enabled: true },
    pionline:           { enabled: false }, // Akamai 'Access Denied' (HTTP 403)
    milken:             { enabled: true },
    acg:                { enabled: false }, // ~1,500 local chapter networking events/yr; listing is now a filter app
    familyoffice:       { enabled: false }, // FOX events are members-only
    fintechweekly:      { enabled: true },
    ana:                { enabled: true },
    aiconferences:      { enabled: true }, // flagship US AI conferences (scrapers/sites/ai-conferences.js)
  },

  // Target cities
  cities: [
    'Austin',
    'San Francisco',
    'New York',
    'Miami',
  ],

  // Normalize borough/suburb names to their metro area
  cityAliases: {
    'Brooklyn': 'New York',
    'Manhattan': 'New York',
    'Oakland': 'San Francisco',
    'San Jose': 'San Francisco',
  },

  validCities: [
    'Austin',
    'San Francisco',
    'New York',
    'Miami',
    'Los Angeles',
    'Chicago',
    'Seattle',
    'Denver',
    'Boston',
    'Washington DC',
  ],

  validIndustries: [
    'Technology',
    'AI',
    'Startup',
    'Finance',
    'Marketing',
    'Healthcare',
    'Legal',
  ],
};
