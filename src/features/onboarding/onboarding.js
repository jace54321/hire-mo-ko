import { uid, clone, escapeHTML, normalizeHref, formatInlineText, clampNum, showToast, copyTextFallback } from '../../core/utils.js';
import {
  COFFEE_MUTE_KEY, THEME_STORAGE_KEY, WELCOME_SEEN_KEY, TOUR_SEEN_KEY,
  PAPER_SIZES, MONTHS, ACTION_VERBS, SECTION_TEMPLATES, DEFAULT_STYLES, DEFAULT_PHOTO, PHOTO_SPECS,
  SAMPLE_DATA, createBlankResumeData, validateAndMigrateResumeData
} from '../../core/schema.js';
import {
  appState, appHooks, initDefaultCollapsedEntries, saveState, pushUndoSnapshot,
  scheduleTypingSnapshot, flushTypingSnapshot, updateUndoRedoButtons, fillJohnDoeSample
} from '../../core/state.js';

export const DONATION_CONFIG = {
  buyMeACoffeeUrl: '',
  kofiUrl: '',
  qrImageUrl: './gcash-qr.png',
  qrFallbackUrl: '',
  qrLinkUrl: './gcash-qr.png',
  qrLabel: 'Scan GCash QR'
};

export const COFFEE_QUIPS = [
  {
    cmd: '$ npm install --save coffee tokens',
    body: 'Your resume compiled with 0 errors, 0 watermarks, and 0 token limits. If this saved you from burning AI credits on formatting, buy the dev a coffee (or a few tokens) via GCash!'
  },
  {
    cmd: '$ git commit -m "landed interview"',
    body: 'Free forever, runs 100% in your browser, and doesn\u2019t hallucinate your job history. Scan the GCash QR for a coffee or API token tip so I can keep shipping at 2 AM.'
  },
  {
    cmd: '$ sudo apt-get install espresso tokens',
    body: 'Devs run on two things now: AI tokens and iced coffee. If this saved you an hour of fighting Word margins, a small GCash tip keeps the coffee and tokens flowing!'
  }
];


export function isCoffeeMuted() {
  try {
    return localStorage.getItem(COFFEE_MUTE_KEY) === '1';
  } catch (e) {
    return false;
  }
}

export function toggleMutePostExportCoffee(muted) {
  try {
    if (muted) localStorage.setItem(COFFEE_MUTE_KEY, '1');
    else localStorage.removeItem(COFFEE_MUTE_KEY);
  } catch (e) {}
}

export function maybeOpenPostExportCoffeeModal(exportType) {
  if (isCoffeeMuted()) return;
  openCoffeeModal(true, exportType);
}

export function openCoffeeModal(afterExport = false, exportType = 'PDF') {
  const modal = document.getElementById('coffee-modal');
  if (!modal) return;
  const titleEl = document.getElementById('coffee-modal-title');
  const subEl = document.getElementById('coffee-modal-subtitle');
  const quipEl = document.getElementById('coffee-modal-quip');
  const linksEl = document.getElementById('coffee-links-container');
  const muteWrap = document.getElementById('coffee-mute-wrap');
  const muteCb = document.getElementById('coffee-mute-checkbox');

  const quip = COFFEE_QUIPS[Math.floor(Math.random() * COFFEE_QUIPS.length)];
  if (titleEl) {
    titleEl.textContent = afterExport
      ? `${exportType} exported \u2014 0 warnings!`
      : 'Fuel HireMoKo';
  }
  if (subEl) subEl.textContent = quip.cmd;
  if (quipEl) quipEl.textContent = quip.body;
  if (muteWrap) muteWrap.classList.toggle('hidden', !afterExport);
  if (muteCb) muteCb.checked = isCoffeeMuted();

  if (linksEl) {
    const btns = [];
    if (DONATION_CONFIG.buyMeACoffeeUrl) {
      btns.push(`
        <a href="${escapeHTML(DONATION_CONFIG.buyMeACoffeeUrl)}" target="_blank" rel="noopener noreferrer"
          class="nos-btn-active w-full py-2.5 px-4 text-xs font-semibold flex items-center justify-center gap-2 transition">
          <span>&#9749;</span>
          <span>Buy Me a Coffee</span>
        </a>
      `);
    }
    if (DONATION_CONFIG.kofiUrl) {
      btns.push(`
        <a href="${escapeHTML(DONATION_CONFIG.kofiUrl)}" target="_blank" rel="noopener noreferrer"
          class="nos-btn w-full py-2 px-4 text-xs font-medium flex items-center justify-center gap-2">
          <span>Support on Ko-fi</span>
        </a>
      `);
    }
    const qrBlock = DONATION_CONFIG.qrImageUrl
      ? `
        <div class="nos-subcard p-4 flex flex-col items-center gap-2.5 text-center">
          <img src="${escapeHTML(DONATION_CONFIG.qrImageUrl)}"
            alt="${escapeHTML(DONATION_CONFIG.qrLabel)}"
            referrerpolicy="no-referrer"
            onerror="if(!this.dataset.fb && '${escapeHTML(DONATION_CONFIG.qrFallbackUrl || '')}'){this.dataset.fb='1';this.src='${escapeHTML(DONATION_CONFIG.qrFallbackUrl || '')}';}else{this.classList.add('hidden');this.nextElementSibling?.classList.remove('hidden');}"
            class="w-64 h-64 sm:w-72 sm:h-72 rounded-[5px] bg-white p-2 object-contain" />
          <a href="${escapeHTML(DONATION_CONFIG.qrLinkUrl || DONATION_CONFIG.qrImageUrl)}" target="_blank" rel="noopener noreferrer"
            class="hidden nos-btn px-4 py-2 text-xs font-medium">
            Open GCash QR &rarr;
          </a>
          <span class="font-telemetry text-[11px] nos-muted">${escapeHTML(DONATION_CONFIG.qrLabel)}</span>
        </div>
      `
      : `
        <div class="nos-subcard px-3 py-2 text-[11px] nos-muted text-center">
          ${escapeHTML(DONATION_CONFIG.qrLabel)} &mdash; <span class="nos-text">Add your QR image path in <code class="font-telemetry">DONATION_CONFIG.qrImageUrl</code></span>
        </div>
      `;

    const btnsBlock = btns.length > 0
      ? `<div class="grid grid-cols-1 ${btns.length > 1 ? 'sm:grid-cols-2' : ''} gap-2">${btns.join('')}</div>`
      : '';

    linksEl.innerHTML = `${btnsBlock}${qrBlock}`;
  }

  modal.classList.remove('hidden');
}

export function closeCoffeeModal() {
  document.getElementById('coffee-modal')?.classList.add('hidden');
}

/**
 * HireMoKo Welcome Overlay (First-Visit Landing Modal)
 */
export function initWelcomeModal() {
  let seen = false;
  try {
    seen = localStorage.getItem(WELCOME_SEEN_KEY) === '1';
  } catch (e) {}
  if (!seen && !appHooks.hasAnyUserContent()) {
    openWelcomeModal();
  }
}

export function openWelcomeModal() {
  document.getElementById('welcome-modal')?.classList.remove('hidden');
}

export function closeWelcomeModal() {
  document.getElementById('welcome-modal')?.classList.add('hidden');
  try {
    localStorage.setItem(WELCOME_SEEN_KEY, '1');
  } catch (e) {}
}

export function startFromWelcome(useSample = false) {
  closeWelcomeModal();
  if (useSample) {
    fillJohnDoeSample();
  } else {
    appHooks.setActiveStep('header');
  }
  if (!hasSeenTour()) {
    requestAnimationFrame(() => startGuidedTour(false));
  } else if (!useSample) {
    requestAnimationFrame(() => {
      document.getElementById('input-header-name')?.focus();
    });
  }
}

/**
 * First-Time Spotlight Guided Tour
 */
export const GUIDED_TOUR_STEPS = [
  {
    targetId: 'stepper-rail-container',
    mobileView: 'edit',
    beforeShow: () => {
      appHooks.switchEditorTab('content');
      appHooks.setEditorMode('focus');
      appHooks.setActiveStep('header');
    },
    title: 'Section Stepper Rail',
    body: 'Jump between Personal, Education, Experience, Projects, and Skills—or drag any section pill to reorder. Click + to add Certifications, Summary, or Lists.'
  },
  {
    targetId: 'content-mode-controls',
    mobileView: 'edit',
    beforeShow: () => {
      appHooks.switchEditorTab('content');
    },
    title: 'Step-by-Step vs. Show All',
    body: 'Stay calm editing one section at a time in Step-by-Step mode, or switch to Show All to view every section stacked together.'
  },
  {
    targetId: 'editor-card-header',
    mobileView: 'edit',
    beforeShow: () => {
      appHooks.switchEditorTab('content');
      appHooks.setEditorMode('focus');
      appHooks.setActiveStep('header');
    },
    title: 'Placeholder Hints (Zero Deleting)',
    body: 'Empty fields show grey John Doe hints so you can type right away. Add LinkedIn/GitHub/Website chips below, or toggle 1-COL / 2-COL inside Skills & Certifications.'
  },
  {
    targetId: 'preview-pane',
    mobileView: 'preview',
    beforeShow: () => {},
    title: 'Interactive Live Sheet',
    body: 'Click any block on the paper to jump straight to its editor, or double-click any text directly on the sheet to edit inline.'
  },
  {
    targetId: 'page-status-badge',
    mobileView: 'edit',
    beforeShow: () => {
      appHooks.switchEditorTab('design');
    },
    title: '1-Page Fit, Paper Size & Theme',
    body: 'Watch your 1-page fit percentage here. In Page & Style (or the bottom bar), switch between Short Bond and A4, adjust margins, or toggle DARK | LIGHT.'
  },
  {
    targetId: 'btn-export-pdf',
    mobileView: 'edit',
    beforeShow: () => {
      appHooks.switchEditorTab('content');
    },
    title: 'Export Free PDF, DOCX or AI Import',
    body: 'Download clean PDF (uncheck Headers & Footers in print) or editable DOCX anytime. Already have a resume? Click IMPORT / AI to extract it using ChatGPT, Claude, or Gemini.'
  }
];

let tourActive = false;
let tourStepIdx = 0;

export function hasSeenTour() {
  try {
    return localStorage.getItem(TOUR_SEEN_KEY) === '1';
  } catch (e) {
    return false;
  }
}

export function markTourSeen() {
  try {
    localStorage.setItem(TOUR_SEEN_KEY, '1');
  } catch (e) {}
}

export function startGuidedTour(force = false) {
  if (!force && hasSeenTour()) return;
  tourActive = true;
  tourStepIdx = 0;
  document.getElementById('guided-tour-overlay')?.classList.remove('hidden');
  renderTourStep();
}

export function endGuidedTour() {
  if (!tourActive) return;
  tourActive = false;
  markTourSeen();
  document.getElementById('guided-tour-overlay')?.classList.add('hidden');
  appHooks.switchEditorTab('content');
  if (window.innerWidth < 1024) appHooks.setMobileView('edit');
}

export function nextTourStep() {
  if (!tourActive) return;
  if (tourStepIdx >= GUIDED_TOUR_STEPS.length - 1) {
    endGuidedTour();
    return;
  }
  tourStepIdx += 1;
  renderTourStep();
}

export function prevTourStep() {
  if (!tourActive || tourStepIdx <= 0) return;
  tourStepIdx -= 1;
  renderTourStep();
}

export function renderTourStep() {
  const step = GUIDED_TOUR_STEPS[tourStepIdx];
  if (!step) return;

  if (typeof step.beforeShow === 'function') step.beforeShow();
  if (window.innerWidth < 1024 && step.mobileView) {
    appHooks.setMobileView(step.mobileView);
  }

  const counterEl = document.getElementById('tour-step-counter');
  const titleEl = document.getElementById('tour-step-title');
  const bodyEl = document.getElementById('tour-step-body');
  const prevBtn = document.getElementById('tour-prev-btn');
  const nextBtn = document.getElementById('tour-next-btn');
  const dotsEl = document.getElementById('tour-progress-dots');

  const curNum = String(tourStepIdx + 1).padStart(2, '0');
  const totalNum = String(GUIDED_TOUR_STEPS.length).padStart(2, '0');
  if (counterEl) counterEl.textContent = `GUIDE ${curNum} / ${totalNum}`;
  if (titleEl) titleEl.textContent = step.title;
  if (bodyEl) bodyEl.textContent = step.body;
  if (prevBtn) prevBtn.disabled = tourStepIdx === 0;
  if (nextBtn) {
    nextBtn.innerHTML = tourStepIdx === GUIDED_TOUR_STEPS.length - 1 ? 'FINISH &#10003;' : 'NEXT &rarr;';
  }
  if (dotsEl) {
    dotsEl.innerHTML = GUIDED_TOUR_STEPS.map((_, idx) =>
      `<span class="${idx === tourStepIdx ? 'nos-dot-signal' : 'nos-dot-muted opacity-40'}"></span>`
    ).join('');
  }

  requestAnimationFrame(() => {
    const target = document.getElementById(step.targetId);
    positionTourOverlay(target);
  });
}

export function positionTourOverlay(targetEl) {
  const spotlight = document.getElementById('tour-spotlight');
  const card = document.getElementById('tour-card');
  if (!spotlight || !card) return;

  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 800;

  if (!targetEl || typeof targetEl.getBoundingClientRect !== 'function') {
    spotlight.style.top = `${Math.round(vh / 2 - 40)}px`;
    spotlight.style.left = `${Math.round(vw / 2 - 120)}px`;
    spotlight.style.width = '240px';
    spotlight.style.height = '80px';
    card.style.top = `${Math.round(vh / 2 + 54)}px`;
    card.style.left = `${Math.max(12, Math.round(vw / 2 - 160))}px`;
    return;
  }

  const rect = targetEl.getBoundingClientRect();
  const pad = 6;
  const top = Math.max(4, Math.round(rect.top - pad));
  const left = Math.max(4, Math.round(rect.left - pad));
  const width = Math.min(vw - 8, Math.max(32, Math.round(rect.width + pad * 2)));
  const height = Math.min(vh - 8, Math.max(28, Math.round(rect.height + pad * 2)));

  spotlight.style.top = `${top}px`;
  spotlight.style.left = `${left}px`;
  spotlight.style.width = `${width}px`;
  spotlight.style.height = `${height}px`;

  const cardW = Math.min(340, vw - 24);
  const cardH = card.offsetHeight || 195;
  const gap = 14;

  let cardTop;
  let cardLeft;

  // Prefer right of narrow/sidebar targets if space permits, else below or above
  if (left + width + gap + cardW <= vw - 12 && width < vw * 0.55) {
    cardLeft = left + width + gap;
    cardTop = Math.min(vh - cardH - 12, Math.max(12, top));
  } else if (left - gap - cardW >= 12 && left > vw * 0.4) {
    cardLeft = left - gap - cardW;
    cardTop = Math.min(vh - cardH - 12, Math.max(12, top));
  } else if (top + height + gap + cardH <= vh - 12) {
    cardTop = top + height + gap;
    cardLeft = Math.min(vw - cardW - 12, Math.max(12, left));
  } else if (top - gap - cardH >= 12) {
    cardTop = top - gap - cardH;
    cardLeft = Math.min(vw - cardW - 12, Math.max(12, left));
  } else {
    cardTop = Math.max(12, vh - cardH - 16);
    cardLeft = Math.max(12, Math.round((vw - cardW) / 2));
  }

  card.style.top = `${Math.round(cardTop)}px`;
  card.style.left = `${Math.round(cardLeft)}px`;
}


export function isTourActive() { return tourActive; }
export function repositionActiveTour() {
  if (!tourActive) return;
  const step = GUIDED_TOUR_STEPS[tourStepIdx];
  if (step) positionTourOverlay(document.getElementById(step.targetId));
}

