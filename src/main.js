/**
 * HireMoKo Application Entrypoint (Vertical Slice ES Module Orchestrator)
 */
import { registerUndoChecker } from './core/utils.js';
import {
  appState,
  registerAppHooks,
  initStateStore,
  updateUndoRedoButtons,
  undo,
  redo,
  toggleResumeMenu,
  renderResumeMenu,
  switchResumeProfile,
  createNewResumeProfile,
  openRenameModal,
  closeRenameModal,
  confirmRenameProfile,
  deleteResumeProfile,
  fillJohnDoeSample,
  openClearModal,
  closeClearModal,
  confirmClearAll
} from './core/state.js';

import {
  initTheme,
  setTheme,
  getPaperSpec,
  setPaperSize,
  applyStyles,
  updateStyleSetting,
  applyDensityPreset,
  switchEditorTab,
  setMobileView
} from './features/design/design.js';

import {
  getNormalizedPhoto,
  getPhotoSpec,
  isPhotoActive,
  renderPhotoPanel,
  togglePhotoAck,
  setPhotoEnabled,
  setPhotoSize,
  setPhotoBorder,
  setPhotoContactLayout,
  triggerPhotoFileInput,
  handlePhotoUpload,
  removePhoto
} from './features/photo/photo.js';

import {
  hasAnyUserContent,
  renderPreview,
  startInlineEdit,
  finishInlineEdit,
  isInlineEditing,
  checkPageOverflow,
  updatePreviewScale,
  setZoomMode,
  adjustZoom
} from './features/preview/preview.js';

import {
  ensureValidActiveStep,
  setEditorMode,
  setActiveStep,
  stepBy,
  moveSection,
  renderStepperRail,
  renderStepperFooter,
  renderEditorPreserveScroll,
  renderEditor,
  toggleLinkChip,
  removeLinkChip,
  toggleEntryCollapse,
  setAllEntriesCollapsed,
  setSectionColumns,
  setEntryBulletColumns,
  onSkillTagKeyDown,
  commitPendingSkillTag,
  removeSkillTag,
  editSkillTag,
  onEditSkillTagKeyDown,
  commitEditSkillTag,
  toggleSkillTextMode,
  updateSkillItemsRaw,
  selectFromPreview,
  openSectionPickerModal,
  closeSectionPickerModal,
  selectPickerTemplate,
  confirmAddSection,
  updateHeader,
  updateSectionTitle,
  updateSummaryText,
  toggleSectionVisibility,
  deleteSection,
  addEntry,
  deleteEntry,
  updateEntryField,
  autoGrowTextarea,
  addBullet,
  updateBullet,
  deleteBullet,
  onBulletKeyDown,
  setActiveFormattingTextarea,
  applyFormattingToActive,
  addSkill,
  updateSkillCategory,
  deleteSkill,
  addSectionItem,
  updateSectionItem,
  deleteSectionItem,
  armDragHandle,
  disarmDragHandle,
  onDragStartItem,
  onDragEndItem,
  onDragOverItem,
  onDragLeaveItem,
  onDropItem,
  setEntryDateMode,
  onDatePickerChange
} from './features/editor/editor.js';

import {
  exportPDF,
  setPdfExportPaperSize,
  closePdfExportModal,
  confirmPdfDownload,
  printResumeDialog,
  exportDOCX,
  exportJSON
} from './features/export/export.js';

import {
  loadPdfJsLazy,
  setImportModalView,
  openJsonAiModal,
  closeJsonAiModal,
  handleResumeScanDrop,
  handleResumeScanFile,
  applyScannedResume,
  copyAiExtractionPrompt,
  copyCurrentJsonToClipboard,
  applyImportedJsonObject,
  importJSONFromText,
  importJSON
} from './features/scan-import/scan-import.js';

import {
  toggleMutePostExportCoffee,
  maybeOpenPostExportCoffeeModal,
  openCoffeeModal,
  closeCoffeeModal,
  initWelcomeModal,
  openWelcomeModal,
  closeWelcomeModal,
  startFromWelcome,
  startGuidedTour,
  endGuidedTour,
  nextTourStep,
  prevTourStep,
  isTourActive,
  repositionActiveTour
} from './features/onboarding/onboarding.js';

// 1. Register cross-slice callbacks cleanly (zero circular module imports)
registerUndoChecker(() => appState.undoStack.length > 0);

registerAppHooks({
  renderPreview,
  renderEditor,
  renderEditorPreserveScroll,
  applyStyles,
  renderPhotoPanel,
  checkPageOverflow,
  updatePreviewScale,
  renderStepperRail,
  renderStepperFooter,
  renderResumeMenu,
  closeSectionPickerModal,
  closeJsonAiModal,
  closeCoffeeModal,
  closeWelcomeModal,
  maybeOpenPostExportCoffeeModal,
  finishInlineEdit,
  isInlineEditing,
  isTourActive,
  endGuidedTour,
  repositionActiveTour,
  startGuidedTour,
  setMobileView,
  switchEditorTab,
  setEditorMode,
  setActiveStep,
  isPhotoActive,
  getNormalizedPhoto,
  getPhotoSpec,
  getPaperSpec,
  setPaperSize,
  loadPdfJsLazy,
  exportPDF,
  initTheme,
  initWelcomeModal,
  hasAnyUserContent,
  ensureValidActiveStep,
  applyImportedJsonObject,
  openCoffeeModal
});

// 2. Expose global handlers used by declarative HTML attributes & generated cards
Object.assign(window, {
  undo,
  redo,
  toggleResumeMenu,
  switchResumeProfile,
  createNewResumeProfile,
  openRenameModal,
  closeRenameModal,
  confirmRenameProfile,
  deleteResumeProfile,
  fillJohnDoeSample,
  openClearModal,
  closeClearModal,
  confirmClearAll,
  setTheme,
  setPaperSize,
  updateStyleSetting,
  applyDensityPreset,
  switchEditorTab,
  setMobileView,
  togglePhotoAck,
  setPhotoEnabled,
  setPhotoSize,
  setPhotoBorder,
  setPhotoContactLayout,
  triggerPhotoFileInput,
  handlePhotoUpload,
  removePhoto,
  startInlineEdit,
  setZoomMode,
  adjustZoom,
  setEditorMode,
  setActiveStep,
  stepBy,
  moveSection,
  toggleLinkChip,
  removeLinkChip,
  toggleEntryCollapse,
  setAllEntriesCollapsed,
  setSectionColumns,
  setEntryBulletColumns,
  onSkillTagKeyDown,
  commitPendingSkillTag,
  removeSkillTag,
  editSkillTag,
  onEditSkillTagKeyDown,
  commitEditSkillTag,
  toggleSkillTextMode,
  updateSkillItemsRaw,
  selectFromPreview,
  openSectionPickerModal,
  closeSectionPickerModal,
  selectPickerTemplate,
  confirmAddSection,
  updateHeader,
  updateSectionTitle,
  updateSummaryText,
  toggleSectionVisibility,
  deleteSection,
  addEntry,
  deleteEntry,
  updateEntryField,
  autoGrowTextarea,
  addBullet,
  updateBullet,
  deleteBullet,
  onBulletKeyDown,
  setActiveFormattingTextarea,
  applyFormattingToActive,
  addSkill,
  updateSkillCategory,
  deleteSkill,
  addSectionItem,
  updateSectionItem,
  deleteSectionItem,
  armDragHandle,
  disarmDragHandle,
  onDragStartItem,
  onDragEndItem,
  onDragOverItem,
  onDragLeaveItem,
  onDropItem,
  setEntryDateMode,
  onDatePickerChange,
  exportPDF,
  setPdfExportPaperSize,
  closePdfExportModal,
  confirmPdfDownload,
  printResumeDialog,
  exportDOCX,
  exportJSON,
  setImportModalView,
  openJsonAiModal,
  closeJsonAiModal,
  handleResumeScanDrop,
  handleResumeScanFile,
  applyScannedResume,
  copyAiExtractionPrompt,
  copyCurrentJsonToClipboard,
  importJSONFromText,
  importJSON,
  toggleMutePostExportCoffee,
  openCoffeeModal,
  closeCoffeeModal,
  openWelcomeModal,
  closeWelcomeModal,
  startFromWelcome,
  startGuidedTour,
  endGuidedTour,
  nextTourStep,
  prevTourStep
});

// 3. Initialize persisted state before DOM listeners
initStateStore();

// 4. Global keyboard shortcuts, click-outside dismissal, resize, and boot
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    const tag = document.activeElement?.tagName;
    const isText = (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable);
    if (!isText) {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    }
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    const tag = document.activeElement?.tagName;
    const isText = (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable);
    if (!isText) {
      e.preventDefault();
      redo();
    }
  } else if (e.key === 'Escape') {
    if (isTourActive()) {
      endGuidedTour();
      return;
    }
    closeWelcomeModal();
    closeSectionPickerModal();
    closeClearModal();
    closeRenameModal();
    closeJsonAiModal();
    closePdfExportModal();
    closeCoffeeModal();
    document.getElementById('resume-menu-dropdown')?.classList.add('hidden');
  }
});

document.addEventListener('click', (e) => {
  const wrap = document.getElementById('resume-switcher-wrap');
  if (wrap && !wrap.contains(e.target)) {
    document.getElementById('resume-menu-dropdown')?.classList.add('hidden');
  }
});

window.addEventListener('resize', () => {
  updatePreviewScale();
  if (window.innerWidth >= 1024) {
    document.getElementById('editor-pane')?.classList.remove('hidden');
    document.getElementById('preview-pane')?.classList.remove('hidden');
  }
  repositionActiveTour();
});

export function bootApp() {
  initTheme();
  applyStyles();
  renderPreview();
  renderEditor();
  updateUndoRedoButtons();
  initWelcomeModal();
  requestAnimationFrame(updatePreviewScale);
}

window.addEventListener('DOMContentLoaded', bootApp);
