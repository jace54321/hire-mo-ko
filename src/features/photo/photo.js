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

export function getNormalizedPhoto() {
  if (!appState.resumeData.photo || typeof appState.resumeData.photo !== 'object') {
    appState.resumeData.photo = { ...DEFAULT_PHOTO };
  }
  return appState.resumeData.photo;
}

export function getPhotoSpec() {
  const p = getNormalizedPhoto();
  return PHOTO_SPECS[p.size === '2x2' ? '2x2' : '1x1'];
}

export function isPhotoActive() {
  const p = getNormalizedPhoto();
  return Boolean(p.acknowledged && p.enabled && p.dataUrl);
}

export function renderPhotoPanel() {
  const p = getNormalizedPhoto();
  const ackInput = document.getElementById('input-photo-ack');
  const controls = document.getElementById('photo-controls-group');
  const statusPill = document.getElementById('photo-status-pill');
  const btnOff = document.getElementById('photo-enable-off');
  const btnOn = document.getElementById('photo-enable-on');
  const btnBOn = document.getElementById('photo-border-on');
  const btnBOff = document.getElementById('photo-border-off');
  const btn1x1 = document.getElementById('photo-size-1x1');
  const btn2x2 = document.getElementById('photo-size-2x2');
  const btnContactInline = document.getElementById('photo-contact-inline');
  const btnContactStacked = document.getElementById('photo-contact-stacked');
  const thumb = document.getElementById('photo-thumb-preview');
  const uploadBtn = document.getElementById('btn-photo-upload');
  const removeBtn = document.getElementById('btn-photo-remove');

  if (ackInput) ackInput.checked = Boolean(p.acknowledged);

  const locked = !p.acknowledged;
  if (controls) {
    controls.classList.toggle('opacity-45', locked);
    controls.classList.toggle('pointer-events-none', locked);
  }
  if (btnOff) btnOff.disabled = locked;
  if (btnOn) btnOn.disabled = locked;
  if (btnBOn) btnBOn.disabled = locked;
  if (btnBOff) btnBOff.disabled = locked;
  if (btn1x1) btn1x1.disabled = locked;
  if (btn2x2) btn2x2.disabled = locked;
  if (btnContactInline) btnContactInline.disabled = locked;
  if (btnContactStacked) btnContactStacked.disabled = locked;
  if (uploadBtn) {
    uploadBtn.disabled = locked;
    uploadBtn.textContent = p.dataUrl ? 'REPLACE PHOTO' : 'UPLOAD PHOTO';
  }

  if (btnOff && btnOn) {
    btnOff.className = `flex-1 px-2.5 py-1 font-telemetry text-[11px] font-medium transition ${!p.enabled ? 'nos-btn-active' : 'nos-btn-ghost'}`;
    btnOn.className = `flex-1 px-2.5 py-1 font-telemetry text-[11px] font-medium transition ${p.enabled ? 'nos-btn-active' : 'nos-btn-ghost'}`;
  }
  if (btnBOn && btnBOff) {
    btnBOn.className = `flex-1 px-2.5 py-1 font-telemetry text-[11px] font-medium transition ${p.border !== false ? 'nos-btn-active' : 'nos-btn-ghost'}`;
    btnBOff.className = `flex-1 px-2.5 py-1 font-telemetry text-[11px] font-medium transition ${p.border === false ? 'nos-btn-active' : 'nos-btn-ghost'}`;
  }
  if (btn1x1 && btn2x2) {
    btn1x1.className = `py-2 px-3 rounded-[5px] text-xs font-medium transition text-left ${p.size !== '2x2' ? 'nos-btn-active' : 'nos-btn'}`;
    btn2x2.className = `py-2 px-3 rounded-[5px] text-xs font-medium transition text-left ${p.size === '2x2' ? 'nos-btn-active' : 'nos-btn'}`;
  }
  if (btnContactInline && btnContactStacked) {
    const isStacked = p.contactLayout === 'stacked';
    btnContactInline.className = `py-2 px-3 rounded-[5px] text-xs font-medium transition text-left ${!isStacked ? 'nos-btn-active' : 'nos-btn'}`;
    btnContactStacked.className = `py-2 px-3 rounded-[5px] text-xs font-medium transition text-left ${isStacked ? 'nos-btn-active' : 'nos-btn'}`;
  }
  if (thumb) {
    thumb.innerHTML = p.dataUrl
      ? `<img src="${escapeHTML(p.dataUrl)}" alt="Photo preview" class="w-full h-full object-cover" />`
      : `<span class="font-telemetry text-[10px] nos-muted text-center px-1">NO IMAGE</span>`;
  }
  if (removeBtn) {
    removeBtn.disabled = locked;
    removeBtn.classList.toggle('hidden', !p.dataUrl);
  }
  if (statusPill) {
    if (!p.acknowledged) {
      statusPill.textContent = 'LOCKED';
      statusPill.className = 'font-telemetry text-[10px] px-2 py-0.5 rounded-full nos-badge nos-muted uppercase';
    } else if (isPhotoActive()) {
      statusPill.textContent = `${p.size.toUpperCase()} ON`;
      statusPill.className = 'font-telemetry text-[10px] px-2 py-0.5 rounded-full nos-btn-active uppercase';
    } else {
      statusPill.textContent = 'OFF';
      statusPill.className = 'font-telemetry text-[10px] px-2 py-0.5 rounded-full nos-badge nos-muted uppercase';
    }
  }
}

export function togglePhotoAck(checked) {
  pushUndoSnapshot();
  const p = getNormalizedPhoto();
  p.acknowledged = Boolean(checked);
  if (!p.acknowledged) p.enabled = false;
  saveState();
  renderPhotoPanel();
  appHooks.renderPreview();
  appHooks.checkPageOverflow();
}

export function setPhotoEnabled(enabled) {
  const p = getNormalizedPhoto();
  if (!p.acknowledged) return;
  if (enabled && !p.dataUrl) {
    pushUndoSnapshot();
    p.enabled = true;
    saveState();
    renderPhotoPanel();
    triggerPhotoFileInput();
    return;
  }
  pushUndoSnapshot();
  p.enabled = Boolean(enabled);
  saveState();
  renderPhotoPanel();
  appHooks.renderPreview();
  appHooks.checkPageOverflow();
}

export function setPhotoSize(size) {
  const p = getNormalizedPhoto();
  if (!p.acknowledged) return;
  pushUndoSnapshot();
  p.size = size === '2x2' ? '2x2' : '1x1';
  saveState();
  renderPhotoPanel();
  appHooks.renderPreview();
  appHooks.checkPageOverflow();
}

export function setPhotoBorder(border) {
  const p = getNormalizedPhoto();
  if (!p.acknowledged) return;
  pushUndoSnapshot();
  p.border = Boolean(border);
  saveState();
  renderPhotoPanel();
  appHooks.renderPreview();
}

export function setPhotoContactLayout(layout) {
  const p = getNormalizedPhoto();
  if (!p.acknowledged) return;
  pushUndoSnapshot();
  p.contactLayout = layout === 'stacked' ? 'stacked' : 'inline';
  saveState();
  renderPhotoPanel();
  appHooks.renderPreview();
  appHooks.checkPageOverflow();
}

export function triggerPhotoFileInput() {
  const p = getNormalizedPhoto();
  if (!p.acknowledged) return;
  document.getElementById('input-photo-file')?.click();
}

export function handlePhotoUpload(event) {
  const file = event?.target?.files?.[0];
  if (event?.target) event.target.value = '';
  if (!file) return;
  const p = getNormalizedPhoto();
  if (!p.acknowledged) {
    showToast('Acknowledge the notice before uploading a photo');
    return;
  }
  if (!file.type || !file.type.startsWith('image/')) {
    showToast('Please choose an image file (JPG, PNG, or WebP)');
    return;
  }

  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const targetDim = 400;
      canvas.width = targetDim;
      canvas.height = targetDim;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // White backdrop prevents transparent PNGs from turning black in JPEG
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetDim, targetDim);

      const side = Math.min(img.width, img.height);
      const sx = Math.floor((img.width - side) / 2);
      const sy = Math.floor((img.height - side) / 2);
      ctx.drawImage(img, sx, sy, side, side, 0, 0, targetDim, targetDim);

      const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.88);
      pushUndoSnapshot();
      const cur = getNormalizedPhoto();
      cur.dataUrl = jpegDataUrl;
      cur.enabled = true;
      saveState();
      renderPhotoPanel();
      appHooks.renderPreview();
      appHooks.checkPageOverflow();
      showToast(`Added ${cur.size} resume photo`);
    };
    img.onerror = () => showToast('Could not read that image file');
    img.src = ev.target?.result;
  };
  reader.readAsDataURL(file);
}

export function removePhoto() {
  const p = getNormalizedPhoto();
  pushUndoSnapshot();
  p.dataUrl = '';
  p.enabled = false;
  saveState();
  renderPhotoPanel();
  appHooks.renderPreview();
  appHooks.checkPageOverflow();
  showToast('Removed resume photo', true);
}


