// Shared category + tagging rules for Conferix USA.
// Used by: scrapers (validate), receive-events webhook, export-events, weekly alerts, page builder.
// The category list matches Conferix UAE exactly — pages, filters, alerts and social templates depend on it.

const CATEGORIES = [
  'Healthcare',
  'Tech & AI',
  'Marketing',
  'Finance',
  'Legal',
  'Startups',
  'Energy & Government',
  'Real Estate & Construction',
  'Hospitality & F&B',
  'General',
];

// Old USA values (and common variants) -> unified category
const LEGACY = {
  'technology': 'Tech & AI',
  'tech': 'Tech & AI',
  'ai': 'Tech & AI',
  'tech & ai': 'Tech & AI',
  'startup': 'Startups',
  'startups': 'Startups',
  'energy': 'Energy & Government',
  'government': 'Energy & Government',
  'real estate': 'Real Estate & Construction',
  'construction': 'Real Estate & Construction',
  'hospitality': 'Hospitality & F&B',
};

function normalizeIndustry(value) {
  if (!value) return null;
  const v = String(value).trim();
  if (CATEGORIES.includes(v)) return v;
  const mapped = LEGACY[v.toLowerCase()];
  if (mapped) return mapped;
  const ci = CATEGORIES.find(c => c.toLowerCase() === v.toLowerCase());
  return ci || null;
}

// "Technology, AI" -> ["Tech & AI"]; keeps "All Industries"
function normalizeIndustryList(str) {
  const out = [];
  String(str || '').split(',').map(s => s.trim()).filter(Boolean).forEach(s => {
    const n = s === 'All Industries' ? s : normalizeIndustry(s);
    if (n && !out.includes(n)) out.push(n);
  });
  return out;
}

// Offers CME/CE credits (doctors, NPs, PAs)
const CME_SOURCES = new Set(['Pri-Med', 'AMS', 'eMedEvents']);
const CME_RE = /\bCME\b|\bCME\/CE\b|\bCE credits?\b|continuing medical education|AMA PRA|\bCEUs?\b/i;
function isCme(ev) {
  if (CME_SOURCES.has(ev.source)) return true;
  return CME_RE.test(`${ev.title || ''} ${ev.description || ''}`);
}

// AI-focused (judged on the title / original category, not passing mentions in descriptions)
const AI_RE = /\bA\.?I\.?\b|artificial intelligence|machine learning|generative|\bLLMs?\b|deep learning|\bGenAI\b/i;
function isAi(ev, originalIndustry) {
  if (String(originalIndustry || ev.industry || '').trim().toLowerCase() === 'ai') return true;
  return AI_RE.test(ev.title || '');
}

function slugify(s) {
  return String(s || '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

// Stable slug: event name (without a trailing year) + start year, e.g. "pri-med-west-2027"
function eventSlug(ev) {
  const year = String(ev.start_date || '').slice(0, 4);
  const name = String(ev.title || '').replace(/\b(19|20)\d{2}\b/g, ' ').replace(/\s+/g, ' ').trim();
  return [slugify(name), year].filter(Boolean).join('-');
}

module.exports = {
  CATEGORIES,
  normalizeIndustry,
  normalizeIndustryList,
  isCme,
  isAi,
  slugify,
  eventSlug,
};
