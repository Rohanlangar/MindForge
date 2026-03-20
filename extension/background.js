// MindForge Chrome Extension — Background Service Worker

const API_URL = 'http://localhost:39871';

// Domain categorization
const DISTRACTION_DOMAINS = [
  'youtube.com', 'instagram.com', 'twitter.com', 'x.com', 'facebook.com',
  'reddit.com', 'netflix.com', 'twitch.tv', 'tiktok.com', 'snapchat.com',
  'pinterest.com', 'tumblr.com', '9gag.com',
];

const PRODUCTIVE_DOMAINS = [
  'github.com', 'stackoverflow.com', 'developer.mozilla.org',
  'docs.google.com', 'notion.so', 'leetcode.com', 'coursera.org',
  'udemy.com', 'kaggle.com', 'medium.com', 'dev.to',
  'learn.microsoft.com', 'w3schools.com', 'freecodecamp.org',
];

/**
 * Categorize a URL's domain
 */
function categorizeUrl(url) {
  if (!url) return 'neutral';
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    if (DISTRACTION_DOMAINS.some((d) => hostname.includes(d))) return 'distraction';
    if (PRODUCTIVE_DOMAINS.some((d) => hostname.includes(d))) return 'productive';
    return 'neutral';
  } catch {
    return 'neutral';
  }
}

/**
 * Send browser event to desktop app
 */
async function sendEvent(url, category) {
  try {
    const resp = await fetch(`${API_URL}/browser-event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url,
        category,
        timestamp: Date.now(),
      }),
    });
    const data = await resp.json();
    console.log('[MindForge] Event sent:', data);
  } catch (err) {
    // Desktop app may not be running — silently ignore
    console.log('[MindForge] Desktop app not reachable');
  }
}

/**
 * Check if desktop app is running
 */
async function isDesktopAlive() {
  try {
    const resp = await fetch(`${API_URL}/ping`);
    const data = await resp.json();
    return data.status === 'alive';
  } catch {
    return false;
  }
}

// ─── Tab change listeners ───

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (tab.url) {
      const category = categorizeUrl(tab.url);
      await sendEvent(tab.url, category);
    }
  } catch (err) {
    console.error('[MindForge] Tab activated error:', err);
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  // Only fire on complete URL changes in the active tab
  if (changeInfo.status !== 'complete' || !tab.active || !tab.url) return;

  const category = categorizeUrl(tab.url);
  await sendEvent(tab.url, category);

  // If distraction, notify the content script to potentially show friction
  if (category === 'distraction') {
    try {
      await chrome.tabs.sendMessage(tabId, {
        type: 'check_friction',
        url: tab.url,
        category,
      });
    } catch {
      // Content script may not be loaded yet
    }
  }
});
