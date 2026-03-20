// MindForge Chrome Extension — Content Script (Friction Overlay)

let overlayVisible = false;

/**
 * Create and inject the friction overlay
 */
function showFrictionOverlay(data = {}) {
  if (overlayVisible) return;
  overlayVisible = true;

  const overlay = document.createElement('div');
  overlay.id = 'mindforge-friction-overlay';
  overlay.innerHTML = `
    <style>
      #mindforge-friction-overlay {
        position: fixed !important;
        top: 0 !important;
        left: 0 !important;
        width: 100vw !important;
        height: 100vh !important;
        z-index: 2147483647 !important;
        background: rgba(7, 7, 13, 0.95) !important;
        backdrop-filter: blur(20px) !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif !important;
        animation: mf-fadeIn 0.3s ease-out !important;
      }
      @keyframes mf-fadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      .mf-card {
        background: rgba(18, 18, 31, 0.8) !important;
        border: 1px solid rgba(255, 255, 255, 0.08) !important;
        border-radius: 20px !important;
        padding: 40px !important;
        max-width: 420px !important;
        width: 90% !important;
        text-align: center !important;
        box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5) !important;
      }
      .mf-emoji { font-size: 48px !important; margin-bottom: 16px !important; }
      .mf-title {
        font-size: 20px !important;
        font-weight: 700 !important;
        color: #e8e8f0 !important;
        margin-bottom: 8px !important;
      }
      .mf-stat {
        font-size: 14px !important;
        color: #8888a0 !important;
        margin-bottom: 6px !important;
        line-height: 1.6 !important;
      }
      .mf-stat strong {
        color: #BA7517 !important;
        font-weight: 700 !important;
      }
      .mf-buttons {
        margin-top: 24px !important;
        display: flex !important;
        gap: 12px !important;
        justify-content: center !important;
      }
      .mf-btn {
        padding: 12px 24px !important;
        border-radius: 12px !important;
        font-size: 14px !important;
        font-weight: 600 !important;
        cursor: pointer !important;
        border: none !important;
        transition: transform 0.2s, opacity 0.2s !important;
      }
      .mf-btn:hover { transform: scale(1.05) !important; }
      .mf-btn-primary {
        background: linear-gradient(135deg, #7C5CFC, #A855F7) !important;
        color: white !important;
      }
      .mf-btn-secondary {
        background: rgba(255, 255, 255, 0.06) !important;
        color: #8888a0 !important;
        border: 1px solid rgba(255, 255, 255, 0.1) !important;
      }
      .mf-countdown {
        margin-top: 16px !important;
        font-size: 12px !important;
        color: #555570 !important;
      }
    </style>
    <div class="mf-card">
      <div class="mf-emoji">⚡</div>
      <div class="mf-title">You were in the zone!</div>
      <p class="mf-stat">You were focused for <strong>${data.deepWorkMinutes || '??'} minutes</strong></p>
      <p class="mf-stat">Switching now costs <strong>${data.recoveryMinutes || '~5'} minutes</strong> of recovery time</p>
      <p class="mf-stat">Your goal is <strong>${data.goalProgress || '??'}% complete</strong></p>
      <div class="mf-buttons">
        <button class="mf-btn mf-btn-primary" id="mf-go-back">Go back to work</button>
        <button class="mf-btn mf-btn-secondary" id="mf-continue">Continue anyway</button>
      </div>
      <div class="mf-countdown" id="mf-timer">Auto-closing in 30s</div>
    </div>
  `;

  document.documentElement.appendChild(overlay);

  // Button handlers
  document.getElementById('mf-go-back').addEventListener('click', () => {
    removeOverlay();
    history.back();
  });

  document.getElementById('mf-continue').addEventListener('click', () => {
    removeOverlay();
  });

  // Auto-close after 30 seconds
  let remaining = 30;
  const timer = setInterval(() => {
    remaining--;
    const el = document.getElementById('mf-timer');
    if (el) el.textContent = `Auto-closing in ${remaining}s`;
    if (remaining <= 0) {
      clearInterval(timer);
      removeOverlay();
    }
  }, 1000);
}

function removeOverlay() {
  const overlay = document.getElementById('mindforge-friction-overlay');
  if (overlay) overlay.remove();
  overlayVisible = false;
}

// Listen for messages from the background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'check_friction') {
    // Show friction for distraction sites
    if (message.category === 'distraction') {
      showFrictionOverlay({
        deepWorkMinutes: 25,
        recoveryMinutes: 5,
        goalProgress: 65,
      });
    }
  }

  if (message.type === 'show_friction') {
    showFrictionOverlay({
      deepWorkMinutes: message.deepWorkMinutes,
      recoveryMinutes: message.recoveryMinutes,
      goalProgress: message.goalProgress,
    });
  }
});
