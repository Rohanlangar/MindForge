// MindForge — Content Extraction via Mozilla Readability
// Runs in content script context. Extracts meaningful text from any page.

/**
 * Wait for the DOM to stabilize (content loaded).
 * Uses MutationObserver with a 2s fallback timeout.
 */
function waitForDOMStable(timeout = 2000) {
  return new Promise((resolve) => {
    // If document is already loaded and has meaningful content, resolve immediately
    if (document.readyState === 'complete' && document.body && document.body.textContent.length > 200) {
      resolve();
      return;
    }

    let timer = null;
    let observer = null;

    const done = () => {
      if (observer) observer.disconnect();
      if (timer) clearTimeout(timer);
      resolve();
    };

    // Fallback timeout
    timer = setTimeout(done, timeout);

    // Watch for content mutations
    if (document.body) {
      let mutationCount = 0;
      observer = new MutationObserver(() => {
        mutationCount++;
        // After enough mutations, assume content is stable
        if (mutationCount >= 5) {
          done();
        }
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
      });
    }
  });
}

/**
 * Strip HTML tags from a string.
 */
function stripHtml(html) {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.body.textContent || '';
}

/**
 * Extract page content using Readability, with fallback.
 * Returns { title, url, content, extractionMethod }
 */
async function extractPageContent() {
  await waitForDOMStable();

  const url = window.location.href;
  const hostname = window.location.hostname;
  const pathname = window.location.pathname;

  // ── Try Readability first ──
  try {
    // Clone the document so Readability doesn't mutate the live page
    const docClone = document.cloneNode(true);
    const reader = new Readability(docClone, {
      charThreshold: 100, // Lower threshold for extraction
    });
    const article = reader.parse();

    if (article && article.textContent && article.textContent.trim().length > 200) {
      const content = article.textContent.trim().substring(0, 500);
      return {
        title: article.title || document.title,
        url,
        hostname,
        content,
        extractionMethod: 'readability',
      };
    }
  } catch (err) {
    console.log('[MindForge] Readability extraction failed:', err.message);
  }

  // ── Fallback: title + meta + pathname ──
  const title = document.title || '';
  const ogDesc = document.querySelector('meta[property="og:description"]')?.content || '';
  const metaDesc = document.querySelector('meta[name="description"]')?.content || '';
  const description = ogDesc || metaDesc;

  const fallbackContent = [title, description, pathname]
    .filter(Boolean)
    .join(' — ')
    .substring(0, 500);

  return {
    title,
    url,
    hostname,
    content: stripHtml(fallbackContent),
    extractionMethod: 'fallback',
  };
}

// Expose globally for content script access
if (typeof globalThis !== 'undefined') {
  globalThis.MindForgeExtractor = { extractPageContent };
}
