import { uid, clone, escapeHTML, normalizeHref, formatInlineText, clampNum, showToast, copyTextFallback } from '../../core/utils.js';
import {
  COFFEE_MUTE_KEY, THEME_STORAGE_KEY, WELCOME_SEEN_KEY, TOUR_SEEN_KEY,
  PAPER_SIZES, MONTHS, ACTION_VERBS, SECTION_TEMPLATES, DEFAULT_STYLES, DEFAULT_PHOTO, PHOTO_SPECS,
  SAMPLE_DATA, createBlankResumeData, validateAndMigrateResumeData
} from '../../core/schema.js';
import {
  appState, appHooks, initDefaultCollapsedEntries, saveState, pushUndoSnapshot,
  scheduleTypingSnapshot, flushTypingSnapshot, updateUndoRedoButtons
} from '../../core/state.js';

let currentTheme = 'dark';

export function initTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    setTheme(saved === 'light' ? 'light' : 'dark', false);
  } catch (e) {
    setTheme('dark', false);
  }
}

export function setTheme(theme, persist = true) {
  currentTheme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', currentTheme);
  if (persist) {
    try { localStorage.setItem(THEME_STORAGE_KEY, currentTheme); } catch (e) {}
  }
  syncThemeButtons();
}

export function syncThemeButtons() {
  const darkBtn = document.getElementById('theme-btn-dark');
  const lightBtn = document.getElementById('theme-btn-light');
  if (darkBtn && lightBtn) {
    darkBtn.className = `px-2 py-1 rounded-full font-medium transition ${currentTheme === 'dark' ? 'nos-btn-active' : 'nos-btn-ghost'}`;
    lightBtn.className = `px-2 py-1 rounded-full font-medium transition ${currentTheme === 'light' ? 'nos-btn-active' : 'nos-btn-ghost'}`;
  }
}


export function getPaperSpec() {
  return PAPER_SIZES[appState.resumeData.styles?.paperSize] || PAPER_SIZES.letter;
}

export function setPaperSize(size) {
  if (!PAPER_SIZES[size]) return;
  if (appState.resumeData.styles.paperSize === size) return;
  pushUndoSnapshot();
  appState.resumeData.styles.paperSize = size;
  saveState();
  applyStyles();
  appHooks.checkPageOverflow();
  appHooks.updatePreviewScale();
  showToast(`Paper size set to ${PAPER_SIZES[size].label}`);
}

export function applyStyles() {
  const s = appState.resumeData.styles;
  const paper = getPaperSpec();
  const root = document.documentElement;
  root.style.setProperty('--resume-font-family', s.fontFamily);
  root.style.setProperty('--resume-font-size', `${s.fontSize}pt`);
  root.style.setProperty('--resume-line-height', s.lineHeight);
  root.style.setProperty('--resume-margin-y', `${s.marginY}in`);
  root.style.setProperty('--resume-margin-x', `${s.marginX}in`);
  root.style.setProperty('--resume-section-gap', `${s.sectionGap}pt`);
  root.style.setProperty('--resume-entry-gap', `${s.entryGap}pt`);
  root.style.setProperty('--resume-paper-width', paper.cssWidth);
  root.style.setProperty('--resume-paper-height', paper.cssHeight);

  // Dynamic @page paper size & margins so Page 2+ inherits exact margins when printing
  const dynPrint = document.getElementById('dynamic-print-style');
  if (dynPrint) {
    dynPrint.textContent = `@media print { @page { size: ${paper.pageSizeCss}; margin: ${s.marginY}in ${s.marginX}in; } }`;
  }

  // Sync paper size buttons (Tab 2 & Utility Bar)
  const isA4 = paper.id === 'a4';
  const pLetter = document.getElementById('paper-btn-letter');
  const pA4 = document.getElementById('paper-btn-a4');
  if (pLetter && pA4) {
    pLetter.className = `py-2 px-3 rounded-[5px] text-xs font-medium transition text-left ${!isA4 ? 'nos-btn-active !rounded-[5px]' : 'nos-btn !rounded-[5px]'}`;
    pA4.className = `py-2 px-3 rounded-[5px] text-xs font-medium transition text-left ${isA4 ? 'nos-btn-active !rounded-[5px]' : 'nos-btn !rounded-[5px]'}`;
  }
  const iLetter = document.getElementById('island-paper-letter');
  const iA4 = document.getElementById('island-paper-a4');
  if (iLetter && iA4) {
    iLetter.className = `px-2.5 py-0.5 rounded-full font-medium transition ${!isA4 ? 'nos-btn-active' : 'nos-btn-ghost'}`;
    iA4.className = `px-2.5 py-0.5 rounded-full font-medium transition ${isA4 ? 'nos-btn-active' : 'nos-btn-ghost'}`;
  }
  const wLetter = document.getElementById('welcome-paper-letter');
  const wA4 = document.getElementById('welcome-paper-a4');
  if (wLetter && wA4) {
    wLetter.className = `px-3 py-1 rounded-full font-medium transition ${!isA4 ? 'nos-btn-active' : 'nos-btn-ghost'}`;
    wA4.className = `px-3 py-1 rounded-full font-medium transition ${isA4 ? 'nos-btn-active' : 'nos-btn-ghost'}`;
  }

  const fontSelect = document.getElementById('setting-font-family');
  if (fontSelect) fontSelect.value = s.fontFamily;

  const setSlider = (id, valId, val, suffix) => {
    const el = document.getElementById(id);
    const lbl = document.getElementById(valId);
    if (el) el.value = val;
    if (lbl) lbl.textContent = suffix === 'in' ? `${Number(val).toFixed(2)} in` : `${val}${suffix}`;
  };

  setSlider('setting-font-size', 'val-font-size', s.fontSize, 'pt');
  setSlider('setting-line-height', 'val-line-height', s.lineHeight, '');
  setSlider('setting-margin-y', 'val-margin-y', s.marginY, 'in');
  setSlider('setting-margin-x', 'val-margin-x', s.marginX, 'in');
  setSlider('setting-section-gap', 'val-section-gap', s.sectionGap, 'pt');
  setSlider('setting-entry-gap', 'val-entry-gap', s.entryGap, 'pt');
}


export function updateStyleSetting(key, value) {
  const before = clone(appState.resumeData);
  appState.resumeData.styles[key] = key === 'fontFamily' ? value : parseFloat(value);
  scheduleTypingSnapshot(before);
  saveState();
  applyStyles();
  appHooks.checkPageOverflow();
  appHooks.updatePreviewScale();
}

export function applyDensityPreset(preset) {
  pushUndoSnapshot();
  if (preset === 'compact') {
    Object.assign(appState.resumeData.styles, {
      fontSize: 10, lineHeight: 1.18, marginY: 0.4, marginX: 0.5, sectionGap: 7, entryGap: 4
    });
  } else if (preset === 'standard') {
    Object.assign(appState.resumeData.styles, {
      fontSize: 10.5, lineHeight: 1.24, marginY: 0.48, marginX: 0.58, sectionGap: 9, entryGap: 6
    });
  } else if (preset === 'spacious') {
    Object.assign(appState.resumeData.styles, {
      fontSize: 11, lineHeight: 1.32, marginY: 0.6, marginX: 0.68, sectionGap: 12, entryGap: 8
    });
  }
  saveState();
  applyStyles();
  appHooks.checkPageOverflow();
  appHooks.updatePreviewScale();
  showToast(`Applied ${preset} spacing preset`);
}


export function switchEditorTab(tabName) {
  appState.currentEditorTab = tabName;
  ['content', 'design', 'others'].forEach(t => {
    const panel = document.getElementById(`tab-panel-${t}`);
    const btn = document.getElementById(`tab-btn-${t}`);
    if (!panel || !btn) return;
    if (t === tabName) {
      panel.classList.remove('hidden');
      btn.className = 'nos-btn-active px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition';
    } else {
      panel.classList.add('hidden');
      btn.className = 'nos-btn-ghost px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition';
    }
  });
  if (tabName === 'others') appHooks.renderPhotoPanel();
  const modeControls = document.getElementById('content-mode-controls');
  if (modeControls) modeControls.classList.toggle('hidden', tabName !== 'content');
  appHooks.renderStepperRail();
  appHooks.renderStepperFooter();
}

export function setMobileView(view) {
  const editorPane = document.getElementById('editor-pane');
  const previewPane = document.getElementById('preview-pane');
  const btnEdit = document.getElementById('btn-mobile-edit');
  const btnPreview = document.getElementById('btn-mobile-preview');

  if (view === 'preview') {
    editorPane.classList.add('hidden');
    previewPane.classList.remove('hidden');
    btnPreview.className = 'nos-btn-active px-2.5 py-1 font-medium';
    btnEdit.className = 'nos-btn-ghost px-2.5 py-1 font-medium';
    appHooks.updatePreviewScale();
  } else {
    editorPane.classList.remove('hidden');
    previewPane.classList.add('hidden');
    btnEdit.className = 'nos-btn-active px-2.5 py-1 font-medium';
    btnPreview.className = 'nos-btn-ghost px-2.5 py-1 font-medium';
  }
}


