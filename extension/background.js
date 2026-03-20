// MindForge Chrome Extension — Background Service Worker
// Central hub: tab monitoring, classification dispatch, WebSocket, session state, break mode

import { classify, getDomainTier } from './classifier.js';

const API_URL = 'http://localhost:39871';
const WS_URL = 'ws://localhost:39871';

// ─── In-memory state ───

let sessionState = { active: false, goal: '', score: 0, label: '', startTime: 0 };
let wsConnection = null;
let wsReconnectDelay = 1000;
let wsReconnectTimer = null;
let desktopAlive = false;
let lastClassification = {}; // { tabId: { category, confidence, label, hostname } }

// ─── Storage helpers (inline for service worker module) ───

async function _storageGet(key, defaultVal) {
  const result = await chrome.storage.sync.get(key);
  return result[key] ?? defaultVal;
}

async function _storageSet(key, value) {
  await chrome.storage.sync.set({ [key]: value });
}

async function getAllowlist() { return await _storageGet('allowlist', []); }
async function getBlocklist() { return await _storageGet('blocklist', []); }

async function getSettings() {
  return await _storageGet('settings', {
    breakModeActive: false, breakModeEndsAt: 0, extensionEnabled: true,
  });
}

async function updateSettings(partial) {
  const settings = await getSettings();
  const updated = { ...settings, ...partial };
  await _storageSet('settings', updated);
  return updated;
}

async function isBreakModeActive() {
  const settings = await getSettings();
  if (!settings.breakModeActive) return false;
  if (Date.now() >= settings.breakModeEndsAt) {
    await updateSettings({ breakModeActive: false, breakModeEndsAt: 0 });
    return false;
  }
  return true;
}

async function isExtensionEnabled() {
  const settings = await getSettings();
  return settings.extensionEnabled !== false;
}

async function addClassificationEntry(entry) {
  const history = await _storageGet('classificationHistory', []);
  history.unshift({
    hostname: entry.hostname,
    category: entry.category,
    confidence: entry.confidence,
    label: entry.label || '',
    timestamp: Date.now(),
  });
  if (history.length > 50) history.length = 50;
  await _storageSet('classificationHistory', history);
}

// ─── Desktop App Communication ───

async function sendEventToDesktop(url, title, category, confidence) {
  try {
    const resp = await fetch(`${API_URL}/browser-event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, title, category, confidence, timestamp: Date.now() }),
    });
    const data = await resp.json();
    desktopAlive = true;
    return data;
  } catch {
    desktopAlive = false;
    return null;
  }
}

async function fetchSessionStatus() {
  try {
    const resp = await fetch(`${API_URL}/session/status`);
    const data = await resp.json();
    desktopAlive = true;

    if (data.active) {
      sessionState = {
        active: true,
        goal: data.goal || '',
        score: data.lastScore || data.avgScore || 0,
        label: data.lastScore >= 70 ? 'Deep work' : data.lastScore >= 50 ? 'Moderate' : 'Distracted',
        startTime: data.startTime || Date.now(),
        elapsedMinutes: data.elapsedMinutes || 0,
      };
    } else {
      sessionState = { active: false, goal: '', score: 0, label: '', startTime: 0 };
    }
    return sessionState;
  } catch {
    desktopAlive = false;
    return sessionState;
  }
}

// ─── WebSocket Connection ───

function connectWebSocket() {
  if (wsConnection && wsConnection.readyState <= 1) return; // Already open or connecting

  try {
    wsConnection = new WebSocket(WS_URL);

    wsConnection.onopen = () => {
      console.log('[MindForge] WebSocket connected');
      desktopAlive = true;
      wsReconnectDelay = 1000; // Reset backoff
    };

    wsConnection.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        handleWSMessage(data);
      } catch (err) {
        console.warn('[MindForge] WebSocket parse error:', err.message);
      }
    };

    wsConnection.onclose = () => {
      console.log('[MindForge] WebSocket disconnected');
      wsConnection = null;
      scheduleReconnect();
    };

    wsConnection.onerror = () => {
      wsConnection?.close();
    };
  } catch {
    scheduleReconnect();
  }
}

function scheduleReconnect() {
  if (wsReconnectTimer) clearTimeout(wsReconnectTimer);
  wsReconnectTimer = setTimeout(() => {
    wsReconnectDelay = Math.min(wsReconnectDelay * 2, 30000); // Exponential backoff, max 30s
    connectWebSocket();
  }, wsReconnectDelay);
}

function handleWSMessage(data) {
  switch (data.type) {
    case 'score':
      sessionState.score = data.score;
      sessionState.label = data.label;
      if (data.session) {
        sessionState.active = data.session.active;
        sessionState.goal = data.session.goal || sessionState.goal;
        sessionState.elapsedMinutes = data.session.elapsedMinutes || 0;
      }
      break;

    case 'intervention':
      // Forward to active tab's content script
      forwardToActiveTab({ type: 'INTERVENTION', message: data.message, score: data.score });
      break;

    case 'session_started':
      sessionState = {
        active: true,
        goal: data.goal || '',
        score: 0,
        label: '',
        startTime: data.startTime || Date.now(),
        elapsedMinutes: 0,
      };
      // Re-classify current tab with new session context
      classifyActiveTab();
      break;

    case 'session_ended':
      sessionState = { active: false, goal: '', score: 0, label: '', startTime: 0 };
      // Tell all tabs to hide overlays
      broadcastToAllTabs({ type: 'HIDE_OVERLAY' });
      break;

    case 'session_status':
      if (data.active) {
        sessionState.active = true;
        sessionState.goal = data.goal || '';
        sessionState.score = data.lastScore || 0;
        sessionState.startTime = data.startTime || Date.now();
      }
      break;
  }
}

// ─── Tab Communication Helpers ───

async function forwardToActiveTab(message) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      await chrome.tabs.sendMessage(tab.id, message);
    }
  } catch {
    // Content script may not be ready
  }
}

async function broadcastToAllTabs(message) {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, message).catch(() => {});
      }
    }
  } catch {}
}

// ─── Classification Logic ───

async function classifyTab(tabId, url, title) {
  console.log(`[MindForge] classifyTab called — tab:${tabId} url:${url}`);

  if (!url || url.startsWith('chrome://') || url.startsWith('chrome-extension://') || url.startsWith('about:')) {
    console.log('[MindForge] Skipping — internal URL');
    return;
  }

  const enabled = await isExtensionEnabled();
  if (!enabled) {
    console.log('[MindForge] Skipping — extension disabled');
    return;
  }

  // Check break mode
  const onBreak = await isBreakModeActive();
  if (onBreak) {
    console.log('[MindForge] Skipping — break mode');
    try {
      await chrome.tabs.sendMessage(tabId, { type: 'HIDE_OVERLAY', reason: 'break' });
    } catch (e) { console.warn('[MindForge] sendMessage error (break):', e.message); }
    lastClassification[tabId] = { category: 'break', confidence: 1, label: 'Break mode', hostname: '' };
    return;
  }

  // Build extracted content — hostname from URL first (fast), then try content script
  let hostname = '';
  try { hostname = new URL(url).hostname; } catch {}

  let extractedContent;
  try {
    extractedContent = await chrome.tabs.sendMessage(tabId, { type: 'EXTRACT_CONTENT' });
    console.log(`[MindForge] Content extracted via content script: ${extractedContent?.extractionMethod}`);
  } catch (e) {
    console.log(`[MindForge] Content script not available, using basic info: ${e.message}`);
    extractedContent = { title: title || '', url, hostname, content: '', extractionMethod: 'none' };
  }

  if (!extractedContent || !extractedContent.url) {
    extractedContent = { title: title || '', url, hostname, content: '', extractionMethod: 'none' };
  }

  const allowlist = await getAllowlist();
  const blocklist = await getBlocklist();

  const result = await classify(
    extractedContent,
    sessionState.goal,
    allowlist,
    blocklist,
    sessionState.active
  );

  // Store result
  lastClassification[tabId] = { ...result, hostname: extractedContent.hostname };
  console.log(`[MindForge] ▸ Tab ${tabId} classified: ${result.category} (${result.confidence.toFixed(2)}) — ${extractedContent.hostname} — session:${sessionState.active}`);

  // Log to history
  await addClassificationEntry({
    hostname: extractedContent.hostname,
    category: result.category,
    confidence: result.confidence,
    label: result.label,
  });

  // Send event to desktop app
  await sendEventToDesktop(url, extractedContent.title, result.category, result.confidence);

  // Determine UI action based on classification
  if (!sessionState.active) {
    console.log('[MindForge] No active session — indicator only');
    try {
      await chrome.tabs.sendMessage(tabId, {
        type: 'UPDATE_INDICATOR',
        category: result.category,
        confidence: result.confidence,
      });
    } catch (e) { console.warn('[MindForge] sendMessage error (indicator):', e.message); }
    return;
  }

  // Session is active — apply friction based on confidence
  if (result.category === 'distraction') {
    if (result.confidence >= 0.75) {
      console.log(`[MindForge] 🚫 Showing FULL OVERLAY for ${extractedContent.hostname}`);
      try {
        await chrome.tabs.sendMessage(tabId, {
          type: 'SHOW_OVERLAY',
          goal: sessionState.goal,
          score: sessionState.score,
          confidence: result.confidence,
          hostname: extractedContent.hostname,
        });
      } catch (e) { console.warn('[MindForge] sendMessage error (overlay):', e.message); }
    } else if (result.confidence >= 0.45) {
      console.log(`[MindForge] ⚠ Showing NUDGE for ${extractedContent.hostname}`);
      try {
        await chrome.tabs.sendMessage(tabId, {
          type: 'SHOW_NUDGE',
          goal: sessionState.goal,
          confidence: result.confidence,
          hostname: extractedContent.hostname,
        });
      } catch (e) { console.warn('[MindForge] sendMessage error (nudge):', e.message); }
    } else {
      console.log(`[MindForge] Low confidence distraction (${result.confidence.toFixed(2)}) — logging only`);
    }
  } else if (result.category === 'productive') {
    try {
      await chrome.tabs.sendMessage(tabId, { type: 'HIDE_OVERLAY' });
      await chrome.tabs.sendMessage(tabId, {
        type: 'UPDATE_INDICATOR',
        category: 'productive',
        confidence: result.confidence,
      });
    } catch (e) { console.warn('[MindForge] sendMessage error (productive):', e.message); }
  } else {
    try {
      await chrome.tabs.sendMessage(tabId, {
        type: 'UPDATE_INDICATOR',
        category: 'neutral',
        confidence: result.confidence,
      });
    } catch (e) { console.warn('[MindForge] sendMessage error (neutral):', e.message); }
  }
}

async function classifyActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    console.log('[MindForge] classifyActiveTab —', tab?.url || 'no tab');
    if (tab?.id && tab?.url) {
      await classifyTab(tab.id, tab.url, tab.title);
    }
  } catch (err) {
    console.error('[MindForge] classifyActiveTab error:', err);
  }
}

// ─── Tab Listeners ───

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  console.log(`[MindForge] Tab activated: ${activeInfo.tabId}`);
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (tab.url) {
      await classifyTab(tab.id, tab.url, tab.title);
    }
  } catch (err) {
    console.error('[MindForge] Tab activated error:', err);
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url) {
    console.log(`[MindForge] Tab updated (complete): ${tabId} — ${tab.url}`);
    await classifyTab(tabId, tab.url, tab.title);
  }
});

// Clean up classification cache when tabs close
chrome.tabs.onRemoved.addListener((tabId) => {
  delete lastClassification[tabId];
});

// ─── Message Handler ───

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse).catch((err) => {
    console.error('[MindForge] Message handler error:', err);
    sendResponse({ error: err.message });
  });
  return true; // Keep sendResponse alive for async
});

async function handleMessage(message, sender) {
  switch (message.type) {
    case 'GET_SESSION_STATUS':
      return {
        ...sessionState,
        desktopAlive,
        breakModeActive: await isBreakModeActive(),
        breakModeEndsAt: (await getSettings()).breakModeEndsAt,
      };

    case 'GET_CLASSIFICATION': {
      const tabId = message.tabId || sender.tab?.id;
      return lastClassification[tabId] || { category: 'unknown', confidence: 0, label: '' };
    }

    case 'START_BREAK': {
      const minutes = message.minutes || 5;
      const endsAt = Date.now() + minutes * 60 * 1000;
      await updateSettings({ breakModeActive: true, breakModeEndsAt: endsAt });
      // Hide all overlays
      await broadcastToAllTabs({ type: 'HIDE_OVERLAY', reason: 'break' });
      return { ok: true, endsAt };
    }

    case 'END_BREAK':
      await updateSettings({ breakModeActive: false, breakModeEndsAt: 0 });
      // Re-classify active tab
      await classifyActiveTab();
      return { ok: true };

    case 'ADD_TO_ALLOWLIST': {
      const h = (message.hostname || '').toLowerCase().replace(/^www\./, '');
      if (!h) return { ok: false, error: 'No hostname' };
      const list = await getAllowlist();
      if (!list.includes(h)) {
        list.push(h);
        await _storageSet('allowlist', list);
      }
      // Re-classify active tab
      await classifyActiveTab();
      return { ok: true, allowlist: list };
    }

    case 'ADD_TO_BLOCKLIST': {
      const h = (message.hostname || '').toLowerCase().replace(/^www\./, '');
      if (!h) return { ok: false, error: 'No hostname' };
      const list = await getBlocklist();
      if (!list.includes(h)) {
        list.push(h);
        await _storageSet('blocklist', list);
      }
      await classifyActiveTab();
      return { ok: true, blocklist: list };
    }

    case 'REMOVE_FROM_ALLOWLIST': {
      const h = (message.hostname || '').toLowerCase().replace(/^www\./, '');
      let list = await getAllowlist();
      list = list.filter(d => d !== h);
      await _storageSet('allowlist', list);
      return { ok: true, allowlist: list };
    }

    case 'REMOVE_FROM_BLOCKLIST': {
      const h = (message.hostname || '').toLowerCase().replace(/^www\./, '');
      let list = await getBlocklist();
      list = list.filter(d => d !== h);
      await _storageSet('blocklist', list);
      return { ok: true, blocklist: list };
    }

    case 'OVERRIDE_CLASSIFICATION': {
      // User clicked "continue anyway" or "this is relevant"
      await addClassificationEntry({
        hostname: message.hostname,
        category: 'override',
        confidence: 0,
        label: `User override: ${message.originalCategory}`,
      });
      return { ok: true };
    }

    case 'UPDATE_EXTENSION_ENABLED': {
      await updateSettings({ extensionEnabled: message.enabled });
      if (!message.enabled) {
        await broadcastToAllTabs({ type: 'HIDE_OVERLAY' });
      }
      return { ok: true };
    }

    case 'CLEAR_HISTORY':
      await _storageSet('classificationHistory', []);
      return { ok: true };

    case 'GET_HISTORY':
      return await _storageGet('classificationHistory', []);

    case 'GET_LISTS':
      return { allowlist: await getAllowlist(), blocklist: await getBlocklist() };

    case 'CONTENT_EXTRACTED': {
      // Content script auto-extracted page content — run classification
      const tabId = sender.tab?.id;
      const tabUrl = sender.tab?.url;
      if (tabId && message.data) {
        // Don't await — fire and forget so sendResponse isn't delayed
        classifyTab(tabId, tabUrl || message.data.url, message.data.title).catch(() => {});
      }
      return { ok: true };
    }

    default:
      return { error: `Unknown message type: ${message.type}` };
  }
}

async function injectContentScriptsIntoExistingTabs() {
  try {
    const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
    console.log(`[MindForge] Injecting content scripts into ${tabs.length} existing tabs`);
    for (const tab of tabs) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['libs/Readability.js', 'extractor.js', 'content.js'],
        });
        console.log(`[MindForge] Injected into tab ${tab.id}: ${tab.url}`);
      } catch (e) {
        // Some tabs may reject injection (e.g. chrome web store)
        console.log(`[MindForge] Could not inject into tab ${tab.id}: ${e.message}`);
      }
    }
  } catch (err) {
    console.error('[MindForge] Error injecting content scripts:', err);
  }
}

async function initialize() {
  console.log('[MindForge] Extension v2.2 initializing...');

  // Check desktop app status
  await fetchSessionStatus();
  console.log('[MindForge] Session state:', JSON.stringify(sessionState));

  // Connect WebSocket
  connectWebSocket();

  // Inject content scripts into tabs that existed before the extension loaded
  await injectContentScriptsIntoExistingTabs();

  // Classify the current active tab
  await classifyActiveTab();

  console.log('[MindForge] Extension ready. Desktop:', desktopAlive ? 'connected' : 'disconnected',
    'Session:', sessionState.active ? `active ("${sessionState.goal}")` : 'inactive');
}

// Run on service worker start
initialize();
console.log('[MindForge] Service worker script loaded (v2.2)');

// Periodic session status check (every 30s)
setInterval(async () => {
  await fetchSessionStatus();
  if (!wsConnection || wsConnection.readyState > 1) {
    connectWebSocket();
  }
}, 30000);
