// MindForge — Classification Engine
// Runs in the service worker (background.js context).
// Domain tier checks + smart keyword-based classification.

// ─── Domain Tier Data ───

const TIER1_DISTRACTIONS = [
  'instagram.com', 'twitter.com', 'x.com', 'netflix.com', 'tiktok.com',
  'facebook.com', 'snapchat.com', 'twitch.tv', 'reddit.com', 'pinterest.com',
  'tumblr.com', '9gag.com',
];

const DEFAULT_TIER2_PRODUCTIVE = [
  'github.com', 'stackoverflow.com', 'developer.mozilla.org', 'docs.google.com',
  'notion.so', 'leetcode.com', 'coursera.org', 'udemy.com', 'kaggle.com',
  'dev.to', 'learn.microsoft.com', 'w3schools.com', 'freecodecamp.org',
  'chat.openai.com', 'claude.ai',
];

function getDomainTier(hostname, userAllowlist = [], userBlocklist = []) {
  if (!hostname) return 'ambiguous';
  const h = hostname.toLowerCase().replace(/^www\./, '');

  if (userBlocklist.some(d => h === d || h.endsWith('.' + d))) return 'distraction';
  if (userAllowlist.some(d => h === d || h.endsWith('.' + d))) return 'productive';
  if (TIER1_DISTRACTIONS.some(d => h === d || h.endsWith('.' + d))) return 'distraction';
  if (DEFAULT_TIER2_PRODUCTIVE.some(d => h === d || h.endsWith('.' + d))) return 'productive';

  return 'ambiguous';
}

// ─── Smart Keyword Classifier ───

const DISTRACTION_SIGNALS = [
  'meme', 'funny', 'viral', 'gossip', 'celebrity', 'trending',
  'gaming', 'watch later', 'shorts', 'reels', 'stories',
  'entertainment', 'movie', 'tv show', 'anime', 'manga',
  'social media', 'selfie', 'influencer', 'vlogger', 'drama',
  'prank', 'reaction', 'roast', 'rant', 'cringe', 'fail',
  'unboxing', 'haul', 'mukbang', 'asmr', 'compilation',
  "we're so back", 'hot take', 'beef', 'exposed',
];

const PRODUCTIVE_SIGNALS = [
  'tutorial', 'documentation', 'api', 'guide', 'reference', 'how to',
  'learn', 'course', 'lecture', 'programming', 'coding', 'development',
  'algorithm', 'data structure', 'framework', 'library', 'debug',
  'research', 'study', 'paper', 'analysis', 'engineering', 'design',
  'architecture', 'deploy', 'database', 'server', 'config', 'setup',
  'textbook', 'syllabus', 'chapter', 'exam', 'notes', 'education',
  'university', 'college', 'academic', 'fundamentals', 'concepts',
  'introduction', 'overview', 'explained', 'deep dive',
];

/**
 * Build a set of search tokens from the session goal.
 * Generates individual words, bigrams, and common abbreviations.
 * e.g., "operating system" → ["operating", "system", "operating system", "os"]
 */
function buildGoalTokens(goal) {
  if (!goal) return [];
  const lower = goal.toLowerCase().trim();
  const words = lower.split(/\s+/).filter(w => w.length > 1);
  const tokens = new Set(words);

  // Add bigrams (consecutive pairs)
  for (let i = 0; i < words.length - 1; i++) {
    tokens.add(words[i] + ' ' + words[i + 1]);
  }

  // Add full goal as a token
  if (words.length > 1) tokens.add(lower);

  // Generate common abbreviations (first letters)
  if (words.length >= 2) {
    const abbrev = words.map(w => w[0]).join('');
    if (abbrev.length >= 2) tokens.add(abbrev);
  }

  return [...tokens];
}

/**
 * Check how relevant page content is to the session goal.
 * Searches across title, URL path, domain name, and content body.
 * Returns a score 0-1.
 */
function computeGoalRelevance(goalTokens, extractedContent) {
  if (goalTokens.length === 0) return 0;

  const title = (extractedContent.title || '').toLowerCase();
  const hostname = (extractedContent.hostname || '').toLowerCase().replace(/^www\./, '');
  const content = (extractedContent.content || '').toLowerCase();
  let pathname = '';
  try { pathname = new URL(extractedContent.url).pathname.toLowerCase(); } catch {}

  // Domain name parts (e.g., "os-book" → ["os", "book"])
  const domainParts = hostname.replace(/\.(com|org|net|edu|io|dev|ai)$/g, '')
    .split(/[-._]/).filter(p => p.length > 1);
  const domainText = domainParts.join(' ');

  // Search across all text sources with weighted importance
  let matches = 0;
  let totalWeight = 0;

  for (const token of goalTokens) {
    const weight = token.includes(' ') ? 3 : (token.length <= 2 ? 1 : 2);
    totalWeight += weight;

    // Check title (highest signal)
    if (title.includes(token)) { matches += weight * 1.5; continue; }
    // Check domain/URL (very high signal — os-book.com for "operating system")
    if (domainText.includes(token) || pathname.includes(token)) { matches += weight * 1.3; continue; }
    // Check content body
    if (content.includes(token)) { matches += weight; continue; }
  }

  return totalWeight > 0 ? Math.min(matches / totalWeight, 1.0) : 0;
}

/**
 * Smart keyword classifier.
 * Analyzes: goal relevance, keyword signals, URL patterns, and content type.
 */
function keywordClassify(extractedContent, sessionGoal) {
  const title = (extractedContent.title || '').toLowerCase();
  const content = (extractedContent.content || '').toLowerCase();
  const url = (extractedContent.url || '').toLowerCase();
  const hostname = (extractedContent.hostname || '').toLowerCase();
  const allText = [title, content, url].join(' ');

  // ── 1. Goal relevance (most important signal) ──
  const goalTokens = buildGoalTokens(sessionGoal);
  const goalRelevance = computeGoalRelevance(goalTokens, extractedContent);

  if (goalRelevance >= 0.15) {
    const conf = Math.min(0.5 + goalRelevance * 0.5, 0.95);
    console.log(`[MindForge] Goal relevance: ${goalRelevance.toFixed(2)} for "${sessionGoal}" → productive`);
    return { category: 'productive', confidence: conf, label: `relevant to goal "${sessionGoal}"` };
  }

  // ── 2. Keyword signal scoring ──
  let distractionScore = 0;
  for (const kw of DISTRACTION_SIGNALS) {
    if (allText.includes(kw)) distractionScore++;
  }

  let productiveScore = 0;
  for (const kw of PRODUCTIVE_SIGNALS) {
    if (allText.includes(kw)) productiveScore++;
  }

  // ── 3. YouTube-specific analysis ──
  if (hostname.includes('youtube.com')) {
    const educationalSignals = [
      'lecture', 'tutorial', 'course', 'learn', 'explained', 'fundamentals',
      'introduction', 'chapter', 'class', 'lesson', 'study', 'exam',
      'university', 'college', 'professor', 'education', 'academic',
      'how to', 'deep dive', 'overview', 'concepts',
    ];
    const entertainmentSignals = [
      'vlog', 'reaction', 'roast', 'prank', 'challenge', 'unboxing',
      'haul', 'compilation', 'fail', 'cringe', 'drama', 'beef',
      'hot take', 'rant', 'exposed', 'cancelled', "we're so back",
      'podcast', 'interview', 'tea', 'spill',
    ];

    let eduHits = 0, entHits = 0;
    for (const s of educationalSignals) { if (title.includes(s)) eduHits++; }
    for (const s of entertainmentSignals) { if (title.includes(s)) entHits++; }

    // Also check if goal words appear in the video title
    if (goalRelevance >= 0.15) eduHits += 2;

    if (eduHits > entHits && eduHits >= 1) {
      return { category: 'productive', confidence: 0.55 + Math.min(eduHits * 0.05, 0.3), label: 'educational video content' };
    }
    if (entHits > eduHits && entHits >= 1) {
      return { category: 'distraction', confidence: 0.55 + Math.min(entHits * 0.05, 0.3), label: 'entertainment video content' };
    }
    // YouTube with no strong signals → slight distraction bias
    if (goalRelevance < 0.1) {
      return { category: 'distraction', confidence: 0.5, label: 'unrelated video content' };
    }
  }

  // ── 4. General scoring ──
  if (productiveScore > distractionScore && productiveScore >= 1) {
    return { category: 'productive', confidence: 0.5 + Math.min(productiveScore * 0.06, 0.3), label: 'educational or informational content' };
  }

  if (distractionScore > productiveScore && distractionScore >= 1) {
    return { category: 'distraction', confidence: 0.5 + Math.min(distractionScore * 0.06, 0.3), label: 'entertainment or social content' };
  }

  // ── 5. Fallback: low-confidence neutral ──
  return { category: 'neutral', confidence: 0.3, label: 'uncertain content' };
}

// ─── Main classify function ───

/**
 * Classify a page's content.
 * 1. Check domain tiers (fast path)
 * 2. If ambiguous + active session, use smart keyword classifier
 */
async function classify(extractedContent, sessionGoal, userAllowlist = [], userBlocklist = [], sessionActive = false) {
  let hostname = extractedContent.hostname || '';
  if (!hostname && extractedContent.url) {
    try { hostname = new URL(extractedContent.url).hostname; } catch {}
  }

  // Step 1: Domain tier check (instant)
  const tier = getDomainTier(hostname, userAllowlist, userBlocklist);

  if (tier === 'distraction') {
    console.log(`[MindForge] ✗ DISTRACTION (tier): ${hostname}`);
    return { category: 'distraction', confidence: 1.0, label: 'Known distraction site' };
  }
  if (tier === 'productive') {
    console.log(`[MindForge] ✓ PRODUCTIVE (tier): ${hostname}`);
    return { category: 'productive', confidence: 1.0, label: 'Known productive site' };
  }

  // Step 2: If no active session, mark neutral
  if (!sessionActive) {
    console.log(`[MindForge] — NEUTRAL (no session): ${hostname}`);
    return { category: 'neutral', confidence: 0.5, label: 'no active session' };
  }

  // Step 3: Smart keyword classification for ambiguous sites
  const result = keywordClassify(extractedContent, sessionGoal);
  const icon = result.category === 'distraction' ? '✗' : result.category === 'productive' ? '✓' : '—';
  console.log(`[MindForge] ${icon} ${result.category.toUpperCase()} (keyword): ${hostname} — ${result.label} — title: "${(extractedContent.title || '').substring(0, 60)}"`);
  return result;
}

export { classify, getDomainTier, keywordClassify };
