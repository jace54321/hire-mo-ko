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

export function hasAnyUserContent() {
  const h = appState.resumeData.header;
  if ((h.name || h.location || h.phone || h.email || h.linkedin || h.github || h.website || '').trim()) return true;
  return appState.resumeData.sections.some(sec => {
    if (sec.entries?.some(e => e.primaryLeft || e.primaryRight || e.secondaryLeft || e.secondaryRight || e.bullets?.some(b => b.trim()))) return true;
    if (sec.skillsList?.some(s => s.category || s.items)) return true;
    if ((sec.summaryText || '').trim()) return true;
    if (sec.bullets?.some(b => b.trim())) return true;
    if (sec.items?.some(it => it.label || it.detail || it.text || it.meta)) return true;
    return false;
  });
}

export function renderPreview() {
  const sheet = document.getElementById('resume-sheet');
  const h = appState.resumeData.header;
  const paper = appHooks.getPaperSpec();
  const showGhost = !hasAnyUserContent();

  const contactNodes = [];
  if ((h.location || '').trim()) {
    contactNodes.push(`<span>${escapeHTML(h.location.trim())}</span>`);
  } else if (showGhost) {
    contactNodes.push(`<span class="ghost-hint">Boston, MA</span>`);
  }
  if ((h.phone || '').trim()) {
    contactNodes.push(`<span>${escapeHTML(h.phone.trim())}</span>`);
  } else if (showGhost) {
    contactNodes.push(`<span class="ghost-hint">(555) 123-4567</span>`);
  }
  if ((h.email || '').trim()) {
    const em = h.email.trim();
    contactNodes.push(`<a href="mailto:${escapeHTML(em)}" class="resume-link" onclick="event.stopPropagation()">${escapeHTML(em)}</a>`);
  } else if (showGhost) {
    contactNodes.push(`<span class="ghost-hint">john.doe@email.com</span>`);
  }
  [h.linkedin, h.github, h.website].forEach(raw => {
    const val = (raw || '').trim();
    if (!val) return;
    const display = val.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    contactNodes.push(`<a href="${escapeHTML(normalizeHref(val))}" target="_blank" rel="noopener noreferrer" class="resume-link" onclick="event.stopPropagation()">${escapeHTML(display)}</a>`);
  });

  const sep = h.separator || ' • ';
  const photoCfg = appHooks.getNormalizedPhoto();
  const photoActive = appHooks.isPhotoActive();
  const photoDim = appHooks.getPhotoSpec().css;
  const isStackedContact = photoActive && photoCfg.contactLayout === 'stacked';
  const contactSepMarkup = `<span aria-hidden="true" class="${showGhost && !(h.location || h.phone || h.email) ? 'ghost-hint' : ''}">${escapeHTML(sep)}</span>`;
  const photoContactMarkup = isStackedContact
    ? contactNodes.map(node => `<div style="line-height: 1.25;">${node}</div>`).join('')
    : contactNodes.join(contactSepMarkup);

  let html = photoActive ? `
    <div id="preview-header" onclick="selectFromPreview('header')" class="preview-selectable ${appState.selectedTargetId === 'header' ? 'is-selected' : ''} harvard-header-photo-layout pb-1.5">
      <div class="flex-1 min-w-0 text-left">
        <div data-inline="header-name" ondblclick="startInlineEdit(event, {kind:'header', field:'name'})" style="font-size: 1.85em; font-weight: 700; letter-spacing: 0.03em; line-height: 1.1; margin-bottom: ${isStackedContact ? '4pt' : '3pt'};">
          ${h.name ? escapeHTML(h.name) : `<span class="ghost-hint">JOHN DOE</span>`}
        </div>
        <div style="font-size: 0.96em; line-height: 1.25;">
          ${photoContactMarkup}
        </div>
      </div>
      <img src="${escapeHTML(photoCfg.dataUrl)}" alt="Applicant ID photo" class="harvard-resume-photo" style="width:${photoDim};height:${photoDim};${photoCfg.border ? 'border:1px solid #000000;' : ''}" />
    </div>
  ` : `
    <div id="preview-header" onclick="selectFromPreview('header')" class="preview-selectable ${appState.selectedTargetId === 'header' ? 'is-selected' : ''} text-center pb-1">
      <div data-inline="header-name" ondblclick="startInlineEdit(event, {kind:'header', field:'name'})" style="font-size: 1.85em; font-weight: 700; letter-spacing: 0.03em; line-height: 1.1; margin-bottom: 3pt;">
        ${h.name ? escapeHTML(h.name) : `<span class="ghost-hint">JOHN DOE</span>`}
      </div>
      <div style="font-size: 0.96em; line-height: 1.25;">
        ${contactNodes.join(contactSepMarkup)}
      </div>
    </div>
  `;

  appState.resumeData.sections.forEach(sec => {
    if (!sec.visible) return;
    const tpl = SECTION_TEMPLATES[sec.template] || SECTION_TEMPLATES.experience;

    html += `<section class="harvard-section" id="preview-${sec.id}">`;
    html += `
      <div onclick="selectFromPreview('${sec.id}')" ondblclick="startInlineEdit(event, {kind:'sectionTitle', secId:'${sec.id}'})" class="harvard-section-title preview-selectable ${appState.selectedTargetId === sec.id ? 'is-selected' : ''}">
        ${escapeHTML(sec.title || 'SECTION')}
      </div>
    `;

    if (sec.template === 'skills' || sec.template === 'certifications') {
      const isTwoCol = sec.columns === 2;
      const isCert = sec.template === 'certifications';
      html += `<div class="${isTwoCol ? 'harvard-two-col px-0.5' : 'space-y-0.5'}">`;
      (sec.skillsList || []).forEach(skill => {
        const isSel = appState.selectedTargetId === skill.id ? 'is-selected' : '';
        const emptyRow = !skill.category && !skill.items;
        if (emptyRow && !showGhost) return;
        const hasItems = Boolean((skill.items || '').trim());
        html += `
          <div id="preview-${skill.id}" onclick="event.stopPropagation(); selectFromPreview('${skill.id}', '${sec.id}')" class="preview-selectable ${isSel} px-0.5 py-0.5" style="line-height: var(--resume-line-height);">
            ${emptyRow ? `
              <span class="ghost-hint">${isCert ? '<strong>AWS:</strong> Cloud Practitioner, Solutions Architect' : '<strong>Languages:</strong> Python, TypeScript, Java, SQL'}</span>
            ` : `
              <span style="font-weight: 700;" ondblclick="startInlineEdit(event, {kind:'skill', secId:'${sec.id}', skillId:'${skill.id}', field:'category'})">${escapeHTML(skill.category)}${(skill.category && hasItems) ? ':' : ''}</span>
              ${hasItems ? `<span ondblclick="startInlineEdit(event, {kind:'skill', secId:'${sec.id}', skillId:'${skill.id}', field:'items'})">${escapeHTML(skill.items)}</span>` : ''}
            `}
          </div>
        `;
      });
      html += `</div>`;
    } else if (sec.template === 'summary') {
      const isSel = appState.selectedTargetId === `${sec.id}-summary` ? 'is-selected' : '';
      html += `
        <div onclick="event.stopPropagation(); selectFromPreview('${sec.id}')" ondblclick="startInlineEdit(event, {kind:'summary', secId:'${sec.id}'})" class="preview-selectable ${isSel} px-0.5 py-0.5" style="line-height: var(--resume-line-height);">
          ${sec.summaryText ? formatInlineText(sec.summaryText) : '<span class="ghost-hint" style="font-style:italic">Detail-oriented Computer Science student focused on web &amp; backend engineering...</span>'}
        </div>
      `;
    } else if (sec.template === 'bullets') {
      const filled = (sec.bullets || []).filter(b => b.trim());
      const isTwoCol = sec.columns === 2;
      html += `
        <ul class="harvard-bullets ${isTwoCol ? 'is-two-col' : ''} preview-selectable" onclick="event.stopPropagation(); selectFromPreview('${sec.id}')">
          ${filled.length > 0
            ? (sec.bullets || []).map((b, bIdx) => b.trim() ? `<li ondblclick="startInlineEdit(event, {kind:'secBullet', secId:'${sec.id}', bIdx:${bIdx}})">${formatInlineText(b)}</li>` : '').join('')
            : `<li class="ghost-hint">Add concise bullet highlights here...</li>`}
        </ul>
      `;
    } else if (sec.template === 'simple-list') {
      const isTwoCol = sec.columns === 2;
      html += `<div class="${isTwoCol ? 'harvard-two-col px-0.5' : 'space-y-0.5'}">`;
      (sec.items || []).forEach(it => {
        const isSel = appState.selectedTargetId === it.id ? 'is-selected' : '';
        const emptyIt = !it.label && !it.detail;
        html += `
          <div id="preview-${it.id}" onclick="event.stopPropagation(); selectFromPreview('${sec.id}')" class="preview-selectable ${isSel} px-0.5 py-0.5" style="line-height: var(--resume-line-height);">
            ${emptyIt ? `<span class="ghost-hint"><strong>Dean&rsquo;s List</strong> &mdash; Academic Honors</span>` : `
              ${it.label ? `<span style="font-weight:700" ondblclick="startInlineEdit(event, {kind:'listItem', secId:'${sec.id}', itemId:'${it.id}', field:'label'})">${escapeHTML(it.label)}</span>` : ''}
              ${(it.label && it.detail) ? ' &mdash; ' : ''}
              ${it.detail ? `<span ondblclick="startInlineEdit(event, {kind:'listItem', secId:'${sec.id}', itemId:'${it.id}', field:'detail'})">${formatInlineText(it.detail)}</span>` : ''}
            `}
          </div>
        `;
      });
      html += `</div>`;
    } else if (sec.template === 'two-column') {
      const isSingleCol = sec.columns === 1;
      html += `<div class="${isSingleCol ? 'space-y-0.5 px-0.5' : 'harvard-two-col px-0.5'}" onclick="event.stopPropagation(); selectFromPreview('${sec.id}')">`;
      (sec.items || []).forEach(it => {
        const emptyIt = !it.text && !it.meta;
        html += `
          <div class="preview-selectable px-0.5" style="line-height: var(--resume-line-height);">
            ${emptyIt ? `<span class="ghost-hint">&bull; Operating Systems</span>` : `
              <span>&bull; </span><span ondblclick="startInlineEdit(event, {kind:'colItem', secId:'${sec.id}', itemId:'${it.id}', field:'text'})">${formatInlineText(it.text)}</span>${it.meta ? ` <span style="font-style:italic;color:#333" ondblclick="startInlineEdit(event, {kind:'colItem', secId:'${sec.id}', itemId:'${it.id}', field:'meta'})">(${escapeHTML(it.meta)})</span>` : ''}
            `}
          </div>
        `;
      });
      html += `</div>`;
    } else {
      const entries = sec.entries || [];
      if (entries.length === 0 && showGhost) {
        html += `
          <div onclick="event.stopPropagation(); selectFromPreview('${sec.id}')" class="harvard-entry preview-selectable ghost-hint">
            <div class="harvard-row">
              <div style="font-weight: 700;">${escapeHTML(tpl.fields.primaryLeft.placeholder)}</div>
              <div style="font-weight: 700; text-align: right;">${escapeHTML(tpl.fields.primaryRight.placeholder)}</div>
            </div>
            <div class="harvard-row" style="margin-top: 0.5pt;">
              <div style="font-style: italic;">${escapeHTML(tpl.fields.secondaryLeft.placeholder)}</div>
              <div style="font-style: italic; text-align: right;">${escapeHTML(tpl.fields.secondaryRight.placeholder)}</div>
            </div>
          </div>
        `;
      }
      entries.forEach(entry => {
        const isSel = appState.selectedTargetId === entry.id ? 'is-selected' : '';
        const bullets = (entry.bullets || []).filter(b => (b || '').trim().length > 0);
        const isBlankEntry = !entry.primaryLeft && !entry.primaryRight && !entry.secondaryLeft && !entry.secondaryRight && bullets.length === 0;
        if (isBlankEntry && !showGhost) return;

        html += `
          <div id="preview-${entry.id}" onclick="event.stopPropagation(); selectFromPreview('${entry.id}', '${sec.id}')" class="harvard-entry preview-selectable ${isSel}">
            <div class="harvard-row">
              <div style="font-weight: 700;" ondblclick="startInlineEdit(event, {kind:'entryField', secId:'${sec.id}', entryId:'${entry.id}', field:'primaryLeft'})">
                ${entry.primaryLeft ? escapeHTML(entry.primaryLeft) : `<span class="ghost-hint">${escapeHTML(tpl.fields.primaryLeft.placeholder)}</span>`}
              </div>
              <div style="font-weight: 700; text-align: right; white-space: nowrap;" ondblclick="startInlineEdit(event, {kind:'entryField', secId:'${sec.id}', entryId:'${entry.id}', field:'primaryRight'})">
                ${entry.primaryRight ? escapeHTML(entry.primaryRight) : (isBlankEntry ? `<span class="ghost-hint">${escapeHTML(tpl.fields.primaryRight.placeholder)}</span>` : '')}
              </div>
            </div>
            ${(entry.secondaryLeft || entry.secondaryRight || isBlankEntry) ? `
              <div class="harvard-row" style="margin-top: 0.5pt;">
                <div style="font-style: italic;" ondblclick="startInlineEdit(event, {kind:'entryField', secId:'${sec.id}', entryId:'${entry.id}', field:'secondaryLeft'})">
                  ${entry.secondaryLeft ? escapeHTML(entry.secondaryLeft) : (isBlankEntry ? `<span class="ghost-hint">${escapeHTML(tpl.fields.secondaryLeft.placeholder)}</span>` : '')}
                </div>
                <div style="font-style: italic; text-align: right; white-space: nowrap;" ondblclick="startInlineEdit(event, {kind:'entryField', secId:'${sec.id}', entryId:'${entry.id}', field:'secondaryRight'})">
                  ${entry.secondaryRight ? escapeHTML(entry.secondaryRight) : (isBlankEntry ? `<span class="ghost-hint">${escapeHTML(tpl.fields.secondaryRight.placeholder)}</span>` : '')}
                </div>
              </div>
            ` : ''}
            ${bullets.length > 0 ? `
              <ul class="harvard-bullets ${entry.bulletColumns === 2 ? 'is-two-col' : ''}">
                ${(entry.bullets || []).map((b, bIdx) => (b || '').trim() ? `<li ondblclick="startInlineEdit(event, {kind:'entryBullet', secId:'${sec.id}', entryId:'${entry.id}', bIdx:${bIdx}})">${formatInlineText(b)}</li>` : '').join('')}
              </ul>
            ` : (isBlankEntry ? `
              <ul class="harvard-bullets ghost-hint">
                <li>${escapeHTML(tpl.fields.bulletPlaceholder)}</li>
              </ul>
            ` : '')}
          </div>
        `;
      });
    }

    html += `</section>`;
  });

  html += `
    <div id="page-limit-marker" class="page-limit-marker hidden">
      <span class="page-limit-badge">Page 1 Limit (${paper.label}) — Tighten spacing or bullets to fit 1 page</span>
    </div>
  `;

  sheet.innerHTML = html;
  checkPageOverflow();
  updatePreviewScale();
}

/**
 * Inline Double-Click Editing on Preview Sheet
 */
let activeInlineEdit = null;

export function startInlineEdit(event, spec) {
  event.stopPropagation();
  if (activeInlineEdit) return;
  const el = event.currentTarget;
  if (!el) return;

  const rawValue = getInlineEditValue(spec);
  if (rawValue === null) return;

  activeInlineEdit = { el, spec, originalValue: rawValue };
  el.setAttribute('data-inline-editing', 'true');
  el.contentEditable = 'true';
  el.textContent = rawValue;
  el.focus();

  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      finishInlineEdit(false);
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      finishInlineEdit(true);
    }
  };
  const onBlur = () => finishInlineEdit(true);

  el._inlineKeyDown = onKeyDown;
  el._inlineBlur = onBlur;
  el.addEventListener('keydown', onKeyDown);
  el.addEventListener('blur', onBlur);
}

export function finishInlineEdit(commit) {
  if (!activeInlineEdit) return;
  const { el, spec, originalValue } = activeInlineEdit;
  activeInlineEdit = null;

  el.removeEventListener('keydown', el._inlineKeyDown);
  el.removeEventListener('blur', el._inlineBlur);
  el.contentEditable = 'false';
  el.removeAttribute('data-inline-editing');

  const newValue = el.textContent.replace(/\r?\n/g, ' ').trim();
  if (commit && newValue !== originalValue) {
    pushUndoSnapshot();
    setInlineEditValue(spec, newValue);
    saveState();
    appHooks.renderEditorPreserveScroll();
  }
  renderPreview();
}

export function getInlineEditValue(spec) {
  if (spec.kind === 'header') return appState.resumeData.header[spec.field] || '';
  const sec = appState.resumeData.sections.find(s => s.id === spec.secId);
  if (!sec) return null;
  if (spec.kind === 'sectionTitle') return sec.title || '';
  if (spec.kind === 'summary') return sec.summaryText || '';
  if (spec.kind === 'secBullet') return sec.bullets?.[spec.bIdx] ?? '';
  if (spec.kind === 'skill') {
    const sk = sec.skillsList?.find(x => x.id === spec.skillId);
    return sk ? (sk[spec.field] || '') : null;
  }
  if (spec.kind === 'listItem' || spec.kind === 'colItem') {
    const it = sec.items?.find(x => x.id === spec.itemId);
    return it ? (it[spec.field] || '') : null;
  }
  if (spec.kind === 'entryField') {
    const en = sec.entries?.find(x => x.id === spec.entryId);
    return en ? (en[spec.field] || '') : null;
  }
  if (spec.kind === 'entryBullet') {
    const en = sec.entries?.find(x => x.id === spec.entryId);
    return en ? (en.bullets?.[spec.bIdx] ?? '') : null;
  }
  return null;
}

export function setInlineEditValue(spec, val) {
  if (spec.kind === 'header') {
    appState.resumeData.header[spec.field] = val;
    return;
  }
  const sec = appState.resumeData.sections.find(s => s.id === spec.secId);
  if (!sec) return;
  if (spec.kind === 'sectionTitle') sec.title = val;
  else if (spec.kind === 'summary') sec.summaryText = val;
  else if (spec.kind === 'secBullet' && sec.bullets) sec.bullets[spec.bIdx] = val;
  else if (spec.kind === 'skill') {
    const sk = sec.skillsList?.find(x => x.id === spec.skillId);
    if (sk) sk[spec.field] = val;
  } else if (spec.kind === 'listItem' || spec.kind === 'colItem') {
    const it = sec.items?.find(x => x.id === spec.itemId);
    if (it) it[spec.field] = val;
  } else if (spec.kind === 'entryField') {
    const en = sec.entries?.find(x => x.id === spec.entryId);
    if (en) en[spec.field] = val;
  } else if (spec.kind === 'entryBullet') {
    const en = sec.entries?.find(x => x.id === spec.entryId);
    if (en && en.bullets) en.bullets[spec.bIdx] = val;
  }
}

/**
 * Page Overflow Check (based on selected Short Bond or A4 height)
 */
export function checkPageOverflow() {
  requestAnimationFrame(() => {
    const sheet = document.getElementById('resume-sheet');
    const marker = document.getElementById('page-limit-marker');
    const statusBadge = document.getElementById('page-status-badge');
    const statusText = document.getElementById('page-status-text');
    if (!sheet || !marker || !statusBadge || !statusText) return;

    const paper = appHooks.getPaperSpec();
    const targetHeightPx = paper.heightIn * 96;
    const actualHeightPx = sheet.scrollHeight;
    const pct = Math.round((actualHeightPx / targetHeightPx) * 100);

    if (actualHeightPx > targetHeightPx + 4) {
      marker.classList.remove('hidden');
      statusBadge.className = 'nos-btn flex items-center gap-1.5 px-2.5 py-1 font-telemetry text-[11px] font-medium';
      statusBadge.querySelector('span').className = 'nos-dot-signal animate-ping';
      statusText.textContent = `EXCEEDS 1 PAGE (${pct}%)`;
    } else {
      marker.classList.add('hidden');
      statusBadge.className = 'nos-btn flex items-center gap-1.5 px-2.5 py-1 font-telemetry text-[11px] font-medium';
      statusBadge.querySelector('span').className = 'nos-dot-signal';
      statusText.textContent = `FITS 1 PAGE (${pct}%)`;
    }
  });
}


export function updatePreviewScale() {
  const viewport = document.getElementById('preview-viewport');
  const sizer = document.getElementById('preview-scale-sizer');
  const wrapper = document.getElementById('preview-scale-wrapper');
  const sheet = document.getElementById('resume-sheet');
  const label = document.getElementById('zoom-label');
  if (!viewport || !sizer || !wrapper || !sheet) return;

  const paper = appHooks.getPaperSpec();
  const sheetWidthPx = paper.widthIn * 96;
  const sheetHeightPx = Math.max(paper.heightIn * 96, sheet.scrollHeight || (paper.heightIn * 96));

  const availW = Math.max(240, viewport.clientWidth - 40);
  const availH = Math.max(240, viewport.clientHeight - 76);

  let scale = 1;
  if (appState.zoomMode === 'fit-page') {
    scale = Math.min(availW / sheetWidthPx, availH / sheetHeightPx, 1.2);
  } else if (appState.zoomMode === 'fit-width') {
    scale = Math.min(availW / sheetWidthPx, 1.2);
  } else {
    scale = appState.manualZoom;
  }
  scale = Math.max(0.28, Math.min(1.5, scale));

  wrapper.style.transform = `scale(${scale})`;
  wrapper.style.transformOrigin = 'top left';
  wrapper.style.width = `${sheetWidthPx}px`;
  sizer.style.width = `${Math.round(sheetWidthPx * scale)}px`;
  sizer.style.height = `${Math.round(sheetHeightPx * scale)}px`;

  const fitsVert = (sheetHeightPx * scale) <= availH + 16;
  viewport.classList.toggle('items-center', fitsVert);
  viewport.classList.toggle('items-start', !fitsVert);

  if (label) label.textContent = `${Math.round(scale * 100)}%`;

  const fitPageBtn = document.getElementById('btn-fit-page');
  const fitWidthBtn = document.getElementById('btn-fit-width');
  if (fitPageBtn && fitWidthBtn) {
    fitPageBtn.className = `px-2.5 py-0.5 rounded-full font-medium transition ${appState.zoomMode === 'fit-page' ? 'nos-btn-active' : 'nos-btn-ghost'}`;
    fitWidthBtn.className = `px-2.5 py-0.5 rounded-full font-medium transition ${appState.zoomMode === 'fit-width' ? 'nos-btn-active' : 'nos-btn-ghost'}`;
  }
}

export function setZoomMode(mode) {
  appState.zoomMode = mode;
  updatePreviewScale();
}

export function adjustZoom(delta) {
  const current = parseFloat((document.getElementById('zoom-label')?.textContent || '100').replace('%', '')) / 100;
  appState.manualZoom = Math.min(1.5, Math.max(0.35, +(current + delta).toFixed(2)));
  appState.zoomMode = 'manual';
  updatePreviewScale();
}


export function isInlineEditing() { return Boolean(activeInlineEdit); }

