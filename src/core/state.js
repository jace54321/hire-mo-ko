import { uid, clone, escapeHTML, showToast } from './utils.js';
import {
  LEGACY_STORAGE_KEY, PROFILES_STORAGE_KEY, SAMPLE_DATA,
  createBlankResumeData, validateAndMigrateResumeData
} from './schema.js';

export const MAX_HISTORY = 40;

export const appHooks = {
  renderPreview: () => {},
  renderEditor: () => {},
  renderEditorPreserveScroll: () => {},
  applyStyles: () => {},
  renderPhotoPanel: () => {},
  checkPageOverflow: () => {},
  updatePreviewScale: () => {},
  renderStepperRail: () => {},
  renderStepperFooter: () => {},
  renderResumeMenu: () => {},
  closeSectionPickerModal: () => {},
  closeJsonAiModal: () => {},
  closeCoffeeModal: () => {},
  closeWelcomeModal: () => {},
  maybeOpenPostExportCoffeeModal: () => {},
  finishInlineEdit: () => {},
  isInlineEditing: () => false,
  isTourActive: () => false,
  endGuidedTour: () => {},
  repositionActiveTour: () => {},
  startGuidedTour: () => {},
  setMobileView: () => {},
  switchEditorTab: () => {},
  setEditorMode: () => {},
  setActiveStep: () => {},
  isPhotoActive: () => false,
  getNormalizedPhoto: () => ({ enabled: false, acknowledged: false, size: '1x1', border: true, dataUrl: '' }),
  getPhotoSpec: () => ({ label: '1x1', inches: 1, css: '1in', twips: 1440, emu: 914400 }),
  getPaperSpec: () => ({ id: 'letter', label: 'Short Bond', widthIn: 8.5, heightIn: 11, cssWidth: '8.5in', cssHeight: '11in', pageSizeCss: 'letter portrait', docxW: 12240, docxH: 15840 }),
  setPaperSize: () => {},
  loadPdfJsLazy: () => Promise.reject(new Error('PDF preview unavailable')),
  exportPDF: () => {},
  initTheme: () => {},
  initWelcomeModal: () => {},
  hasAnyUserContent: () => false,
  ensureValidActiveStep: () => {},
  applyImportedJsonObject: () => ({ ok: false }),
  openCoffeeModal: () => {}
};

export function registerAppHooks(partial) {
  Object.assign(appHooks, partial);
}

export const appState = {
  profileStore: null,
  resumeData: null,
  selectedTargetId: null,
  zoomMode: 'fit-page',
  manualZoom: 1.0,
  editorMode: 'focus',
  activeStepId: 'header',
  currentEditorTab: 'content',
  enabledLinkChips: new Set(),
  collapsedEntries: new Set(),
  initializedCollapse: false,
  undoStack: [],
  redoStack: [],
  typingSnapshotTimer: null,
  pendingTypingBeforeSnapshot: null,
  renamingProfileId: null
};

export function initStateStore() {
  appState.profileStore = loadProfileStore();
  appState.resumeData = getActiveProfile().data;
}

export function initDefaultCollapsedEntries() {
  if (appState.initializedCollapse) return;
  appState.initializedCollapse = true;
  appState.resumeData.sections.forEach(sec => {
    if (Array.isArray(sec.entries) && sec.entries.length > 1) {
      sec.entries.slice(1).forEach(e => appState.collapsedEntries.add(e.id));
    }
  });
}

export function loadProfileStore() {
  try {
    const raw = localStorage.getItem(PROFILES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.resumes) && parsed.resumes.length > 0) {
        const validResumes = parsed.resumes
          .map(r => {
            const res = validateAndMigrateResumeData(r.data);
            if (!res.ok) return null;
            return {
              id: r.id || uid('res'),
              name: r.name || 'My Resume',
              updatedAt: r.updatedAt || Date.now(),
              data: res.data
            };
          })
          .filter(Boolean);
        if (validResumes.length > 0) {
          // If the only saved profile was the untouched Jordan Vance demo, switch to clean hint-based blank starter
          if (
            validResumes.length === 1 &&
            validResumes[0].name === 'Sample — CS & SWE' &&
            validResumes[0].data.header.name === 'JORDAN A. VANCE'
          ) {
            return {
              activeId: 'res-main',
              resumes: [{
                id: 'res-main',
                name: 'My Resume',
                updatedAt: Date.now(),
                data: createBlankResumeData()
              }]
            };
          }
          const activeExists = validResumes.some(r => r.id === parsed.activeId);
          return {
            activeId: activeExists ? parsed.activeId : validResumes[0].id,
            resumes: validResumes
          };
        }
      }
    }

    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw);
      if (legacyParsed?.header?.name !== 'JORDAN A. VANCE') {
        const migrated = validateAndMigrateResumeData(legacyParsed);
        if (migrated.ok) {
          return {
            activeId: 'res-main',
            resumes: [{
              id: 'res-main',
              name: 'My Resume',
              updatedAt: Date.now(),
              data: migrated.data
            }]
          };
        }
      }
    }
  } catch (e) {
    console.warn('Could not load profile store:', e);
  }

  return {
    activeId: 'res-main',
    resumes: [{
      id: 'res-main',
      name: 'My Resume',
      updatedAt: Date.now(),
      data: createBlankResumeData()
    }]
  };
}

export function getActiveProfile() {
  let p = appState.profileStore.resumes.find(r => r.id === appState.profileStore.activeId);
  if (!p) {
    p = appState.profileStore.resumes[0];
    appState.profileStore.activeId = p.id;
  }
  return p;
}

export function saveState() {
  const active = getActiveProfile();
  active.data = appState.resumeData;
  active.updatedAt = Date.now();
  try {
    localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(appState.profileStore));
    updateAutosaveUI('Saved');
  } catch (e) {
    console.warn('Failed to persist to localStorage:', e);
    updateAutosaveUI('Storage full', true);
  }
}

export function updateAutosaveUI(text, isError = false) {
  const el = document.getElementById('autosave-status');
  if (!el) return;
  const dot = el.querySelector('span:first-child');
  const label = el.querySelector('span:last-child');
  if (label) label.textContent = String(text).toUpperCase();
  if (dot) dot.className = isError ? 'nos-dot-signal' : 'nos-dot-muted';
}

export function pushUndoSnapshot(beforeState = null) {
  if (!beforeState) flushTypingSnapshot();
  const snap = beforeState ? beforeState : clone(appState.resumeData);
  appState.undoStack.push(snap);
  if (appState.undoStack.length > MAX_HISTORY) appState.undoStack.shift();
  appState.redoStack = [];
  updateUndoRedoButtons();
}

export function scheduleTypingSnapshot(beforeState) {
  if (!appState.pendingTypingBeforeSnapshot) appState.pendingTypingBeforeSnapshot = beforeState;
  updateAutosaveUI('Saving...');
  clearTimeout(appState.typingSnapshotTimer);
  appState.typingSnapshotTimer = setTimeout(() => {
    if (appState.pendingTypingBeforeSnapshot) {
      pushUndoSnapshot(appState.pendingTypingBeforeSnapshot);
      appState.pendingTypingBeforeSnapshot = null;
    }
    saveState();
  }, 600);
}

export function flushTypingSnapshot() {
  if (appState.pendingTypingBeforeSnapshot) {
    clearTimeout(appState.typingSnapshotTimer);
    pushUndoSnapshot(appState.pendingTypingBeforeSnapshot);
    appState.pendingTypingBeforeSnapshot = null;
  }
}

export function updateUndoRedoButtons() {
  const u = document.getElementById('btn-undo');
  const r = document.getElementById('btn-redo');
  if (u) u.disabled = appState.undoStack.length === 0;
  if (r) r.disabled = appState.redoStack.length === 0;
}

export function undo() {
  flushTypingSnapshot();
  if (appState.undoStack.length === 0) return;
  appState.redoStack.push(clone(appState.resumeData));
  appState.resumeData = appState.undoStack.pop();
  getActiveProfile().data = appState.resumeData;
  saveState();
  appHooks.applyStyles();
  appHooks.renderPreview();
  appHooks.renderEditor();
  updateUndoRedoButtons();
  showToast('Undid last change');
}

export function redo() {
  flushTypingSnapshot();
  if (appState.redoStack.length === 0) return;
  appState.undoStack.push(clone(appState.resumeData));
  appState.resumeData = appState.redoStack.pop();
  getActiveProfile().data = appState.resumeData;
  saveState();
  appHooks.applyStyles();
  appHooks.renderPreview();
  appHooks.renderEditor();
  updateUndoRedoButtons();
  showToast('Redid change');
}

// Resume Switcher Menu
export function toggleResumeMenu() {
  const dd = document.getElementById('resume-menu-dropdown');
  if (!dd) return;
  if (dd.classList.contains('hidden')) {
    renderResumeMenu();
    dd.classList.remove('hidden');
  } else {
    dd.classList.add('hidden');
  }
}

export function renderResumeMenu() {
  const active = getActiveProfile();
  const label = document.getElementById('active-resume-label');
  if (label) label.textContent = active.name;

  const list = document.getElementById('resume-menu-list');
  if (!list) return;
  list.innerHTML = appState.profileStore.resumes.map(p => {
    const isActive = p.id === active.id;
    return `
      <div class="flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-[5px] border ${isActive ? 'nos-btn-active rounded-[5px]' : 'border-transparent hover:border-[var(--border-hairline)]'}">
        <button type="button" onclick="switchResumeProfile('${p.id}')" class="flex-1 text-left text-xs ${isActive ? 'font-semibold' : 'nos-text'} truncate">
          ${escapeHTML(p.name)}
        </button>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" onclick="openRenameModal('${p.id}')" title="Rename" class="px-1.5 py-0.5 rounded text-xs opacity-70 hover:opacity-100">&#9998;</button>
          ${appState.profileStore.resumes.length > 1 ? `<button type="button" onclick="deleteResumeProfile('${p.id}')" title="Delete version" class="px-1.5 py-0.5 rounded text-xs opacity-70 hover:opacity-100">&times;</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

export function switchResumeProfile(id) {
  flushTypingSnapshot();
  const target = appState.profileStore.resumes.find(r => r.id === id);
  if (!target) return;
  appState.profileStore.activeId = id;
  appState.resumeData = target.data;
  appState.undoStack = [];
  appState.redoStack = [];
  appState.selectedTargetId = null;
  appState.collapsedEntries.clear();
  appState.initializedCollapse = false;
  initDefaultCollapsedEntries();
  saveState();
  appHooks.applyStyles();
  appHooks.renderPreview();
  appHooks.renderEditor();
  updateUndoRedoButtons();
  renderResumeMenu();
  document.getElementById('resume-menu-dropdown')?.classList.add('hidden');
  showToast(`Switched to "${target.name}"`);
}

export function createNewResumeProfile(duplicateCurrent) {
  flushTypingSnapshot();
  const active = getActiveProfile();
  const newData = duplicateCurrent ? clone(appState.resumeData) : createBlankResumeData();
  const newName = duplicateCurrent ? `${active.name} (Copy)` : `Resume ${appState.profileStore.resumes.length + 1}`;
  const newProfile = {
    id: uid('res'),
    name: newName,
    updatedAt: Date.now(),
    data: newData
  };
  appState.profileStore.resumes.push(newProfile);
  switchResumeProfile(newProfile.id);
}

export function openRenameModal(profileId) {
  const p = appState.profileStore.resumes.find(r => r.id === profileId);
  if (!p) return;
  appState.renamingProfileId = profileId;
  const inp = document.getElementById('rename-profile-input');
  inp.value = p.name;
  document.getElementById('rename-modal').classList.remove('hidden');
  document.getElementById('resume-menu-dropdown')?.classList.add('hidden');
  requestAnimationFrame(() => inp.focus());
}

export function closeRenameModal() {
  document.getElementById('rename-modal').classList.add('hidden');
  appState.renamingProfileId = null;
}

export function confirmRenameProfile() {
  const p = appState.profileStore.resumes.find(r => r.id === appState.renamingProfileId);
  const val = (document.getElementById('rename-profile-input').value || '').trim();
  if (p && val) {
    p.name = val;
    saveState();
    renderResumeMenu();
    showToast(`Renamed to "${val}"`);
  }
  closeRenameModal();
}

export function deleteResumeProfile(id) {
  if (appState.profileStore.resumes.length <= 1) return;
  appState.profileStore.resumes = appState.profileStore.resumes.filter(r => r.id !== id);
  if (appState.profileStore.activeId === id) {
    switchResumeProfile(appState.profileStore.resumes[0].id);
  } else {
    saveState();
    renderResumeMenu();
  }
  showToast('Deleted resume version');
}

export function fillJohnDoeSample() {
  pushUndoSnapshot();
  const currentPaperSize = appState.resumeData.styles?.paperSize || 'letter';
  appState.resumeData = clone(SAMPLE_DATA);
  appState.resumeData.styles.paperSize = currentPaperSize;
  appState.selectedTargetId = null;
  appState.enabledLinkChips.clear();
  appState.collapsedEntries.clear();
  appState.initializedCollapse = false;
  initDefaultCollapsedEntries();
  saveState();
  appHooks.applyStyles();
  appHooks.renderPreview();
  appHooks.renderEditor();
  showToast('Loaded John Doe sample', true);
}

export function openClearModal() {
  document.getElementById('clear-modal').classList.remove('hidden');
}

export function closeClearModal() {
  document.getElementById('clear-modal').classList.add('hidden');
}

export function confirmClearAll() {
  pushUndoSnapshot();
  const currentPaperSize = appState.resumeData.styles?.paperSize || 'letter';
  appState.resumeData = createBlankResumeData();
  appState.resumeData.styles.paperSize = currentPaperSize;
  appState.selectedTargetId = null;
  appState.activeStepId = 'header';
  appState.enabledLinkChips.clear();
  appState.collapsedEntries.clear();
  saveState();
  appHooks.applyStyles();
  appHooks.renderPreview();
  appHooks.renderEditor();
  closeClearModal();
  showToast('Cleared fields back to hints', true);
}

