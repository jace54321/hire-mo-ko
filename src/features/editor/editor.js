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

export function parseDateString(str, defaultMode = 'range') {
  const s = (str || '').trim();
  const currentYear = new Date().getFullYear();

  if (!s) {
    return {
      mode: defaultMode,
      startMonth: '',
      startYear: '',
      endMonth: '',
      endYear: '',
      isPresent: false,
      isExpected: false
    };
  }

  const singleMatch = s.match(/^(Expected\s+)?([A-Za-z]+)\s+(\d{4})$/i);
  if (singleMatch && MONTHS.some(m => m.toLowerCase() === singleMatch[2].toLowerCase())) {
    const month = MONTHS.find(m => m.toLowerCase() === singleMatch[2].toLowerCase());
    return {
      mode: 'single',
      startMonth: month,
      startYear: singleMatch[3],
      endMonth: '',
      endYear: String(currentYear),
      isPresent: false,
      isExpected: Boolean(singleMatch[1])
    };
  }

  const rangeParts = s.split(/\s*[–—-]\s*/);
  if (rangeParts.length === 2) {
    const m1 = rangeParts[0].trim().match(/^([A-Za-z]+)\s+(\d{4})$/);
    const leftMonth = m1 ? MONTHS.find(m => m.toLowerCase() === m1[1].toLowerCase()) : null;
    if (leftMonth && m1) {
      const rightRaw = rangeParts[1].trim();
      if (/^present$/i.test(rightRaw)) {
        return {
          mode: 'range',
          startMonth: leftMonth,
          startYear: m1[2],
          endMonth: 'May',
          endYear: String(currentYear),
          isPresent: true,
          isExpected: false
        };
      }
      const m2 = rightRaw.match(/^([A-Za-z]+)\s+(\d{4})$/);
      const rightMonth = m2 ? MONTHS.find(m => m.toLowerCase() === m2[1].toLowerCase()) : null;
      if (rightMonth && m2) {
        return {
          mode: 'range',
          startMonth: leftMonth,
          startYear: m1[2],
          endMonth: rightMonth,
          endYear: m2[2],
          isPresent: false,
          isExpected: false
        };
      }
    }
  }

  return { mode: 'text', raw: s };
}

export function formatDateFromControls(secId, entryId, mode) {
  const prefix = `date-${secId}-${entryId}`;
  if (mode === 'single') {
    const m = document.getElementById(`${prefix}-sm`)?.value || '';
    const y = document.getElementById(`${prefix}-sy`)?.value || '';
    const exp = document.getElementById(`${prefix}-exp`)?.checked || false;
    if (!m && !y) return '';
    return `${exp ? 'Expected ' : ''}${m}${m && y ? ' ' : ''}${y}`.trim();
  }
  if (mode === 'range') {
    const sm = document.getElementById(`${prefix}-sm`)?.value || '';
    const sy = document.getElementById(`${prefix}-sy`)?.value || '';
    const em = document.getElementById(`${prefix}-em`)?.value || '';
    const ey = document.getElementById(`${prefix}-ey`)?.value || '';
    const pres = document.getElementById(`${prefix}-pres`)?.checked || false;
    const left = `${sm}${sm && sy ? ' ' : ''}${sy}`.trim();
    const right = pres ? 'Present' : `${em}${em && ey ? ' ' : ''}${ey}`.trim();
    if (!left && !right) return '';
    if (left && right) return `${left} – ${right}`;
    return left || right;
  }
  return '';
}

export function buildYearOptions(selectedYear) {
  const cur = new Date().getFullYear() + 6;
  const years = [];
  for (let y = cur; y >= 1975; y--) years.push(String(y));
  if (selectedYear && !years.includes(selectedYear)) years.unshift(selectedYear);
  return `<option value="">Year</option>` + years.map(y => `<option value="${y}" ${y === selectedYear ? 'selected' : ''}>${y}</option>`).join('');
}

export function buildMonthOptions(selectedMonth) {
  return `<option value="">Month</option>` + MONTHS.map(m => `<option value="${m}" ${m === selectedMonth ? 'selected' : ''}>${m.slice(0, 3)}</option>`).join('');
}

export function renderDatePickerHtml(sec, entry, label) {
  const tpl = SECTION_TEMPLATES[sec.template] || SECTION_TEMPLATES.experience;
  const defaultMode = tpl.fields?.secondaryRight?.dateMode || 'range';
  const parsed = entry._dateModeOverride
    ? (entry._dateModeOverride === 'text' ? { mode: 'text', raw: entry.secondaryRight || '' } : parseDateString(entry.secondaryRight, entry._dateModeOverride))
    : parseDateString(entry.secondaryRight, defaultMode);

  if (entry._dateModeOverride && parsed.mode === 'text' && entry._dateModeOverride !== 'text') {
    parsed.mode = entry._dateModeOverride;
  }

  const prefix = `date-${sec.id}-${entry.id}`;
  const mode = parsed.mode;

  return `
    <div class="sm:col-span-2 nos-subcard p-2">
      <div class="flex items-center justify-between gap-2 mb-1.5">
        <label class="text-xs nos-muted">${escapeHTML(label)}</label>
        <div class="nos-pill-group flex items-center gap-0.5 p-0.5 font-telemetry text-[11px]">
          <button type="button" onclick="setEntryDateMode('${sec.id}','${entry.id}','range')" class="px-2 py-0.5 rounded-full transition ${mode === 'range' ? 'nos-btn-active' : 'nos-btn-ghost'}">Range</button>
          <button type="button" onclick="setEntryDateMode('${sec.id}','${entry.id}','single')" class="px-2 py-0.5 rounded-full transition ${mode === 'single' ? 'nos-btn-active' : 'nos-btn-ghost'}">Single</button>
          <button type="button" onclick="setEntryDateMode('${sec.id}','${entry.id}','text')" class="px-2 py-0.5 rounded-full transition ${mode === 'text' ? 'nos-btn-active' : 'nos-btn-ghost'}">Text</button>
        </div>
      </div>
      ${mode === 'text' ? `
        <input type="text" value="${escapeHTML(entry.secondaryRight || '')}" placeholder="${escapeHTML(tpl.fields.secondaryRight.placeholder)}"
          oninput="updateEntryField('${sec.id}', '${entry.id}', 'secondaryRight', this.value)"
          class="nos-input w-full px-2.5 py-1 text-xs" />
      ` : mode === 'single' ? `
        <div class="flex flex-wrap items-center gap-1.5">
          <select id="${prefix}-sm" onchange="onDatePickerChange('${sec.id}','${entry.id}','single')" class="nos-input px-2 py-1 text-xs">
            ${buildMonthOptions(parsed.startMonth)}
          </select>
          <select id="${prefix}-sy" onchange="onDatePickerChange('${sec.id}','${entry.id}','single')" class="nos-input px-2 py-1 text-xs">
            ${buildYearOptions(parsed.startYear)}
          </select>
          <label class="inline-flex items-center gap-1.5 text-xs nos-text ml-1 cursor-pointer select-none">
            <input type="checkbox" id="${prefix}-exp" ${parsed.isExpected ? 'checked' : ''} onchange="onDatePickerChange('${sec.id}','${entry.id}','single')" class="nos-check" />
            <span>Expected</span>
          </label>
        </div>
      ` : `
        <div class="flex flex-wrap items-center gap-1.5">
          <select id="${prefix}-sm" onchange="onDatePickerChange('${sec.id}','${entry.id}','range')" class="nos-input px-1.5 py-1 text-xs">
            ${buildMonthOptions(parsed.startMonth)}
          </select>
          <select id="${prefix}-sy" onchange="onDatePickerChange('${sec.id}','${entry.id}','range')" class="nos-input px-1.5 py-1 text-xs">
            ${buildYearOptions(parsed.startYear)}
          </select>
          <span class="text-xs nos-muted">&ndash;</span>
          <select id="${prefix}-em" ${parsed.isPresent ? 'disabled' : ''} onchange="onDatePickerChange('${sec.id}','${entry.id}','range')" class="nos-input px-1.5 py-1 text-xs disabled:opacity-40">
            ${buildMonthOptions(parsed.endMonth)}
          </select>
          <select id="${prefix}-ey" ${parsed.isPresent ? 'disabled' : ''} onchange="onDatePickerChange('${sec.id}','${entry.id}','range')" class="nos-input px-1.5 py-1 text-xs disabled:opacity-40">
            ${buildYearOptions(parsed.endYear)}
          </select>
          <label class="inline-flex items-center gap-1.5 text-xs nos-text ml-1 cursor-pointer select-none">
            <input type="checkbox" id="${prefix}-pres" ${parsed.isPresent ? 'checked' : ''} onchange="onDatePickerChange('${sec.id}','${entry.id}','range', true)" class="nos-check" />
            <span>Present</span>
          </label>
        </div>
      `}
    </div>
  `;
}

export function setEntryDateMode(secId, entryId, mode) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const entry = sec?.entries?.find(e => e.id === entryId);
  if (!entry) return;
  entry._dateModeOverride = mode;
  renderSingleEntryBody(secId, entryId);
}

export function onDatePickerChange(secId, entryId, mode, toggleDisabled = false) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const entry = sec?.entries?.find(e => e.id === entryId);
  if (!entry) return;
  if (toggleDisabled) {
    const prefix = `date-${secId}-${entryId}`;
    const pres = document.getElementById(`${prefix}-pres`)?.checked;
    const em = document.getElementById(`${prefix}-em`);
    const ey = document.getElementById(`${prefix}-ey`);
    if (em) em.disabled = Boolean(pres);
    if (ey) ey.disabled = Boolean(pres);
  }
  const before = clone(appState.resumeData);
  entry.secondaryRight = formatDateFromControls(secId, entryId, mode);
  pushUndoSnapshot(before);
  saveState();
  updateEntrySummaryLine(secId, entryId);
  appHooks.renderPreview();
}

/**
 * Bullet Coaching Hint
 */
export function getBulletHint(text, template) {
  const t = (text || '').trim();
  if (!t) return '';
  if (t.length > 230) {
    return `<span class="font-telemetry text-[11px] nos-muted">LONG BULLET (${t.length} CHARS) — AIM FOR 1–2 LINES</span>`;
  }
  if ((template === 'experience' || template === 'project') && t.length > 18) {
    const cleanFirst = t.replace(/^\*+/, '').split(/[\s,;:]+/)[0].toLowerCase();
    const looksLikeVerb = ACTION_VERBS.has(cleanFirst) || (cleanFirst.length > 4 && cleanFirst.endsWith('ed'));
    if (!looksLikeVerb) {
      return `<span class="font-telemetry text-[11px] nos-muted">TIP: START WITH AN ACTION VERB (BUILT, LED, REDUCED)</span>`;
    }
  }
  return '';
}

/**
 * Bullets Block (clean & minimal; formatting tools reveal smoothly on hover/focus)
 */
export function renderBulletsBlockHtml(sec, entry, isSectionBullets = false) {
  const bullets = isSectionBullets ? (sec.bullets || []) : (entry.bullets || []);
  const tpl = SECTION_TEMPLATES[sec.template] || SECTION_TEMPLATES.experience;
  const placeholder = tpl.fields?.bulletPlaceholder || 'Built feature X, improving metric Y by Z%...';
  const entryId = isSectionBullets ? '__section__' : entry.id;
  const cols = isSectionBullets ? (sec.columns === 2 ? 2 : 1) : (entry.bulletColumns === 2 ? 2 : 1);

  return `
    <div class="bullets-block space-y-1.5 pt-1 border-t nos-divider">
      <div class="flex flex-wrap items-center justify-between gap-1.5 pt-1">
        <span class="text-xs nos-muted">${isSectionBullets ? 'Bullets' : escapeHTML(tpl.fields.bulletsLabel)}</span>
        <div class="flex items-center gap-1.5">
          <div class="bullet-focus-tools flex items-center gap-1">
            <button type="button" onclick="applyFormattingToActive('bold')" title="Bold (**text**)" class="nos-btn px-2 py-0.5 font-telemetry text-[11px] font-bold">B</button>
            <button type="button" onclick="applyFormattingToActive('italic')" title="Italic (*text*)" class="nos-btn px-2 py-0.5 font-telemetry text-[11px] italic">I</button>
            <button type="button" onclick="applyFormattingToActive('link')" title="Link ([text](url))" class="nos-btn px-2 py-0.5 font-telemetry text-[11px]">LINK</button>
          </div>
          <div class="nos-pill-group flex items-center p-0.5 font-telemetry text-[10px]" title="Bullet column layout">
            <button type="button" onclick="${isSectionBullets ? `setSectionColumns('${sec.id}', 1)` : `setEntryBulletColumns('${sec.id}', '${entry.id}', 1)`}" class="px-1.5 py-0.5 rounded-full transition ${cols === 1 ? 'nos-btn-active' : 'nos-btn-ghost'}">1-COL</button>
            <button type="button" onclick="${isSectionBullets ? `setSectionColumns('${sec.id}', 2)` : `setEntryBulletColumns('${sec.id}', '${entry.id}', 2)`}" class="px-1.5 py-0.5 rounded-full transition ${cols === 2 ? 'nos-btn-active' : 'nos-btn-ghost'}">2-COL</button>
          </div>
          <button type="button" onclick="addBullet('${sec.id}', '${entryId}')" class="ml-0.5 font-telemetry text-[11px] nos-text hover:underline font-semibold">+ BULLET</button>
        </div>
      </div>
      <div class="space-y-1.5" data-bullet-list="${sec.id}:${entryId}">
        ${bullets.map((b, bIdx) => {
          const hint = getBulletHint(b, sec.template);
          return `
            <div class="bullet-row group nos-input px-2 py-1 transition"
              data-drag-kind="bullet" data-sec-id="${sec.id}" data-entry-id="${entryId}" data-idx="${bIdx}"
              ondragover="onDragOverItem(event)" ondragleave="onDragLeaveItem(event)" ondrop="onDropItem(event)">
              <div class="flex items-start gap-1.5">
                <span class="drag-handle cursor-grab active:cursor-grabbing nos-muted select-none pt-1 text-xs px-0.5 opacity-60 group-hover:opacity-100" title="Drag to reorder"
                  onmousedown="armDragHandle(this.closest('[data-drag-kind]'))" onmouseup="disarmDragHandle(this.closest('[data-drag-kind]'))">&#8942;&#8942;</span>
                <textarea rows="1" spellcheck="true"
                  data-bullet-input="${sec.id}:${entryId}:${bIdx}"
                  placeholder="${escapeHTML(placeholder)}"
                  onfocus="setActiveFormattingTextarea(this)"
                  oninput="autoGrowTextarea(this); updateBullet('${sec.id}', '${entryId}', ${bIdx}, this.value, this)"
                  onkeydown="onBulletKeyDown(event, '${sec.id}', '${entryId}', ${bIdx})"
                  class="bullet-textarea flex-1 bg-transparent focus:outline-none text-xs nos-text leading-snug py-0.5">${escapeHTML(b)}</textarea>
                <button type="button" onclick="deleteBullet('${sec.id}', '${entryId}', ${bIdx})" title="Remove bullet" class="nos-muted hover:opacity-100 px-1 pt-0.5 text-sm leading-none opacity-0 group-hover:opacity-100 focus:opacity-100 transition">&times;</button>
              </div>
              ${hint ? `<div class="pl-5 pb-0.5 bullet-hint-slot">${hint}</div>` : `<div class="pl-5 bullet-hint-slot hidden"></div>`}
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

export function toggleLinkChip(field) {
  if (appState.enabledLinkChips.has(field)) {
    appState.enabledLinkChips.delete(field);
  } else {
    appState.enabledLinkChips.add(field);
  }
  syncLinkChipsUI();
  if (appState.enabledLinkChips.has(field)) {
    requestAnimationFrame(() => document.getElementById(`input-header-${field}`)?.focus());
  }
}

export function removeLinkChip(field) {
  appState.enabledLinkChips.delete(field);
  if (appState.resumeData.header[field]) {
    pushUndoSnapshot();
    appState.resumeData.header[field] = '';
    saveState();
    appHooks.renderPreview();
  }
  syncLinkChipsUI();
}

export function syncLinkChipsUI() {
  ['linkedin', 'github', 'website'].forEach(f => {
    if ((appState.resumeData.header[f] || '').trim()) appState.enabledLinkChips.add(f);
    const active = appState.enabledLinkChips.has(f);
    const chipBtn = document.getElementById(`chip-toggle-${f}`);
    const fieldRow = document.getElementById(`chip-field-${f}`);
    if (fieldRow) fieldRow.classList.toggle('hidden', !active);
    if (chipBtn) {
      chipBtn.className = active
        ? 'nos-btn-active px-2.5 py-1 text-xs font-medium transition'
        : 'nos-btn px-2.5 py-1 text-xs transition';
    }
  });
}

/**
 * Step-by-Step Focus Mode & Stepper Rail / Footer
 */
export function ensureValidActiveStep() {
  if (appState.activeStepId === 'header') return;
  if (!appState.resumeData.sections.some(s => s.id === appState.activeStepId)) {
    appState.activeStepId = appState.resumeData.sections[0]?.id || 'header';
  }
}

export function getStepOrder() {
  return [
    { id: 'header', shortLabel: 'Personal' },
    ...appState.resumeData.sections.map(s => ({
      id: s.id,
      shortLabel: formatStepShortLabel(s.title || 'Section'),
      visible: s.visible
    }))
  ];
}

export function formatStepShortLabel(title) {
  const clean = title.trim();
  if (!clean) return 'Section';
  const firstWord = clean.split(/\s*[&/,]\s*|\s+/)[0];
  return firstWord.charAt(0).toUpperCase() + firstWord.slice(1).toLowerCase();
}

export function setEditorMode(mode) {
  appState.editorMode = mode === 'all' ? 'all' : 'focus';
  ensureValidActiveStep();
  renderEditor();
  requestAnimationFrame(() => {
    const scroller = document.getElementById('editor-scroll-container');
    if (scroller) scroller.scrollTop = 0;
  });
}

export function setActiveStep(stepId) {
  appState.activeStepId = stepId;
  ensureValidActiveStep();
  renderEditor();
  requestAnimationFrame(() => {
    const scroller = document.getElementById('editor-scroll-container');
    if (scroller) scroller.scrollTop = 0;
    const activePill = document.querySelector(`[data-step-pill="${appState.activeStepId}"]`);
    activePill?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  });
}

export function stepBy(delta) {
  const steps = getStepOrder();
  const idx = steps.findIndex(s => s.id === appState.activeStepId);
  const nextIdx = idx + delta;
  if (nextIdx >= 0 && nextIdx < steps.length) {
    setActiveStep(steps[nextIdx].id);
  }
}

export function moveSection(index, dir) {
  const newIdx = index + dir;
  if (newIdx < 0 || newIdx >= appState.resumeData.sections.length) return;
  pushUndoSnapshot();
  const [moved] = appState.resumeData.sections.splice(index, 1);
  appState.resumeData.sections.splice(newIdx, 0, moved);
  saveState();
  appHooks.renderPreview();
  renderEditorPreserveScroll();
}

export function renderStepperRail() {
  const rail = document.getElementById('stepper-rail-container');
  if (!rail) return;
  const showRail = appState.currentEditorTab === 'content' && appState.editorMode === 'focus';
  rail.classList.toggle('hidden', !showRail);
  if (!showRail) return;

  const steps = getStepOrder();
  rail.innerHTML = steps.map((st, idx) => {
    const active = st.id === appState.activeStepId;
    const isSection = st.id !== 'header';
    const secIdx = idx - 1;
    const hiddenCls = (isSection && st.visible === false) ? 'opacity-45 line-through' : '';
    return `
      <button type="button" data-step-pill="${st.id}"
        ${isSection ? `data-drag-kind="section" data-sec-id="${st.id}" data-idx="${secIdx}" draggable="true" ondragstart="onDragStartItem(event, this)" ondragend="onDragEndItem(this)" ondragover="onDragOverItem(event)" ondragleave="onDragLeaveItem(event)" ondrop="onDropItem(event)"` : ''}
        onclick="setActiveStep('${st.id}')"
        title="${isSection ? 'Click to edit · Drag to reorder' : 'Personal Info'}"
        class="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium transition ${active ? 'nos-btn-active' : 'nos-btn'} ${hiddenCls}">
        <span class="font-telemetry text-[10px] opacity-70">${String(idx + 1).padStart(2, '0')}</span>
        <span>${escapeHTML(st.shortLabel)}</span>
      </button>
    `;
  }).join('') + `
    <button type="button" onclick="openSectionPickerModal()" title="Add Section"
      class="shrink-0 w-7 h-7 nos-btn flex items-center justify-center text-sm font-semibold">+</button>
  `;
}

export function renderStepperFooter() {
  const footer = document.getElementById('stepper-footer');
  if (!footer) return;
  const showFooter = appState.currentEditorTab === 'content' && appState.editorMode === 'focus';
  footer.classList.toggle('hidden', !showFooter);
  if (!showFooter) return;

  const steps = getStepOrder();
  const idx = Math.max(0, steps.findIndex(s => s.id === appState.activeStepId));
  const prev = idx > 0 ? steps[idx - 1] : null;
  const next = idx < steps.length - 1 ? steps[idx + 1] : null;
  const stepNum = String(idx + 1).padStart(2, '0');
  const totalNum = String(steps.length).padStart(2, '0');

  footer.innerHTML = `
    <button type="button" onclick="stepBy(-1)" ${!prev ? 'disabled' : ''}
      class="nos-btn px-3 py-1.5 text-xs font-medium disabled:opacity-30 disabled:pointer-events-none">
      &larr; ${prev ? escapeHTML(prev.shortLabel) : 'Back'}
    </button>
    <span class="font-dot text-[11px] nos-muted">STEP ${stepNum} / ${totalNum}</span>
    ${next ? `
      <button type="button" onclick="stepBy(1)"
        class="nos-btn-active px-3.5 py-1.5 text-xs font-semibold">
        Next: ${escapeHTML(next.shortLabel)} &rarr;
      </button>
    ` : `
      <button type="button" onclick="exportPDF()"
        class="nos-btn-signal px-3.5 py-1.5 font-telemetry text-[11px] font-semibold">
        EXPORT PDF &rarr;
      </button>
    `}
  `;
}

/**
 * Render Left Panel Form Controls
 */
export function renderEditorPreserveScroll() {
  const scroller = document.getElementById('editor-scroll-container');
  const prevTop = scroller ? scroller.scrollTop : 0;
  renderEditor();
  if (scroller) scroller.scrollTop = prevTop;
}

export function renderEditor() {
  initDefaultCollapsedEntries();
  ensureValidActiveStep();
  appHooks.renderPhotoPanel();

  // Sync mode buttons & Show All controls
  const btnFocus = document.getElementById('mode-btn-focus');
  const btnAll = document.getElementById('mode-btn-all');
  const collapseBar = document.getElementById('entry-collapse-toolbar');
  const addAllBtn = document.getElementById('btn-add-section-all');
  if (btnFocus && btnAll) {
    btnFocus.className = `px-2.5 py-1 font-medium transition ${appState.editorMode === 'focus' ? 'nos-btn-active' : 'nos-btn-ghost'}`;
    btnAll.className = `px-2.5 py-1 font-medium transition ${appState.editorMode === 'all' ? 'nos-btn-active' : 'nos-btn-ghost'}`;
  }
  if (collapseBar) {
    collapseBar.classList.toggle('hidden', appState.editorMode !== 'all');
    collapseBar.classList.toggle('flex', appState.editorMode === 'all');
  }
  if (addAllBtn) {
    addAllBtn.classList.toggle('hidden', appState.editorMode !== 'all');
  }

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el && el !== document.activeElement) el.value = val || '';
  };
  setVal('input-header-name', appState.resumeData.header.name);
  setVal('input-header-location', appState.resumeData.header.location);
  setVal('input-header-phone', appState.resumeData.header.phone);
  setVal('input-header-email', appState.resumeData.header.email);
  setVal('input-header-linkedin', appState.resumeData.header.linkedin);
  setVal('input-header-github', appState.resumeData.header.github);
  setVal('input-header-website', appState.resumeData.header.website);

  syncLinkChipsUI();

  const sepBullet = document.getElementById('sep-btn-bullet');
  const sepPipe = document.getElementById('sep-btn-pipe');
  if (sepBullet && sepPipe) {
    if (appState.resumeData.header.separator === ' | ') {
      sepPipe.className = 'px-2 py-0.5 rounded-full transition nos-btn-active font-medium';
      sepBullet.className = 'px-2 py-0.5 rounded-full transition nos-btn-ghost';
    } else {
      sepBullet.className = 'px-2 py-0.5 rounded-full transition nos-btn-active font-medium';
      sepPipe.className = 'px-2 py-0.5 rounded-full transition nos-btn-ghost';
    }
  }

  const headerCard = document.getElementById('editor-card-header');
  if (headerCard) {
    const showHeader = appState.editorMode === 'all' || appState.activeStepId === 'header';
    headerCard.classList.toggle('hidden', !showHeader);
  }

  const container = document.getElementById('editor-sections-list');
  let html = '';

  appState.resumeData.sections.forEach((sec, sIdx) => {
    if (appState.editorMode === 'focus' && appState.activeStepId !== sec.id) return;
    const isSecSelected = appState.selectedTargetId === sec.id;
    html += `
      <div id="editor-card-${sec.id}"
        data-drag-kind="section" data-sec-id="${sec.id}" data-idx="${sIdx}"
        ondragover="onDragOverItem(event)" ondragleave="onDragLeaveItem(event)" ondrop="onDropItem(event)"
        class="nos-card p-3.5 transition-all ${isSecSelected ? '!border-[var(--border-focus)]' : ''}">
        <div class="group/sec flex items-center justify-between gap-2 mb-2.5 pb-2 border-b nos-divider">
          <div class="flex items-center gap-2 flex-1 min-w-0">
            ${appState.editorMode === 'all'
              ? `<span class="drag-handle cursor-grab active:cursor-grabbing nos-muted select-none text-xs px-0.5" title="Drag to reorder section"
                  onmousedown="armDragHandle(this.closest('[data-drag-kind]'))" onmouseup="disarmDragHandle(this.closest('[data-drag-kind]'))">&#8942;&#8942;</span>`
              : `<span class="nos-dot-signal"></span>`}
            <input type="text" spellcheck="true" value="${escapeHTML(sec.title)}" oninput="updateSectionTitle('${sec.id}', this.value)"
              placeholder="SECTION TITLE"
              class="font-dot bg-transparent border-b border-transparent hover:border-[var(--border-hairline)] focus:border-[var(--border-focus)] focus:outline-none text-xs font-bold nos-text w-full py-0.5" />
          </div>
          <div class="flex items-center gap-0.5 shrink-0">
            ${appState.editorMode === 'focus' ? `
              <button type="button" onclick="moveSection(${sIdx}, -1)" ${sIdx === 0 ? 'disabled' : ''} title="Move section earlier" class="nos-btn-ghost p-1 disabled:opacity-30 text-xs">&larr;</button>
              <button type="button" onclick="moveSection(${sIdx}, 1)" ${sIdx === appState.resumeData.sections.length - 1 ? 'disabled' : ''} title="Move section later" class="nos-btn-ghost p-1 disabled:opacity-30 text-xs">&rarr;</button>
            ` : ''}
            <button type="button" onclick="toggleSectionVisibility('${sec.id}')" title="${sec.visible ? 'Hide section' : 'Show section'}"
              class="nos-btn-ghost p-1.5 text-xs transition ${sec.visible ? '' : 'opacity-50'}">
              ${sec.visible
                ? '<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>'
                : '<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/></svg>'}
            </button>
            <button type="button" onclick="deleteSection('${sec.id}')" title="Delete section" class="nos-btn-ghost p-1 text-sm leading-none transition">&times;</button>
          </div>
        </div>
    `;

    if (!sec.visible) {
      html += `<p class="text-xs nos-muted italic py-1">Hidden from resume. Click the eye icon to show.</p>`;
    } else if (sec.template === 'skills' || sec.template === 'certifications') {
      html += renderSkillsSectionEditorHtml(sec);
    } else if (sec.template === 'summary') {
      html += `
        <div class="bullets-block space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="text-xs nos-muted">Summary Paragraph</span>
            <div class="bullet-focus-tools flex items-center gap-1">
              <button type="button" onclick="applyFormattingToActive('bold')" class="nos-btn px-2 py-0.5 font-telemetry text-[11px] font-bold">B</button>
              <button type="button" onclick="applyFormattingToActive('italic')" class="nos-btn px-2 py-0.5 font-telemetry text-[11px] italic">I</button>
              <button type="button" onclick="applyFormattingToActive('link')" class="nos-btn px-2 py-0.5 font-telemetry text-[11px]">LINK</button>
            </div>
          </div>
          <textarea rows="3" spellcheck="true"
            onfocus="setActiveFormattingTextarea(this)"
            oninput="updateSummaryText('${sec.id}', this.value)"
            placeholder="Detail-oriented Computer Science student focused on web & backend systems."
            class="nos-input w-full px-2.5 py-2 text-xs leading-relaxed resize-y">${escapeHTML(sec.summaryText || '')}</textarea>
        </div>
      `;
    } else if (sec.template === 'bullets') {
      html += renderBulletsBlockHtml(sec, null, true);
    } else if (sec.template === 'simple-list') {
      html += renderSimpleListEditorHtml(sec);
    } else if (sec.template === 'two-column') {
      html += renderTwoColumnEditorHtml(sec);
    } else {
      html += `<div class="space-y-2">`;
      (sec.entries || []).forEach((entry, eIdx) => {
        html += renderEntryCardHtml(sec, entry, eIdx);
      });
      html += `
        <button type="button" onclick="addEntry('${sec.id}')" class="nos-btn w-full py-1.5 border-dashed text-xs font-medium">
          + Add Entry
        </button>
      </div>`;
    }

    html += `</div>`;
  });

  container.innerHTML = html;
  renderStepperRail();
  renderStepperFooter();
  appHooks.renderResumeMenu();

  requestAnimationFrame(() => {
    container.querySelectorAll('.bullet-textarea').forEach(autoGrowTextarea);
  });
}

export function getEntrySummaryText(entry, idx, secTemplate = 'experience') {
  const left = (entry.primaryLeft || '').trim();
  const role = (entry.secondaryLeft || '').trim();
  const date = (entry.secondaryRight || '').trim();
  if (!left && !role) {
    const tpl = SECTION_TEMPLATES[secTemplate];
    return `New ${tpl ? tpl.name : 'Entry'} #${idx + 1}`;
  }
  let summary = left || role;
  if (left && role) summary += ` — ${role}`;
  if (date) summary += ` · ${date}`;
  return summary;
}

export function renderEntryCardHtml(sec, entry, eIdx) {
  const isEntrySel = appState.selectedTargetId === entry.id;
  const isCollapsed = appState.collapsedEntries.has(entry.id) && !isEntrySel;
  const tpl = SECTION_TEMPLATES[sec.template] || SECTION_TEMPLATES.experience;
  const f = tpl.fields;
  const summary = getEntrySummaryText(entry, eIdx, sec.template);

  return `
    <div id="editor-card-${entry.id}"
      data-drag-kind="entry" data-sec-id="${sec.id}" data-entry-id="${entry.id}" data-idx="${eIdx}"
      ondragover="onDragOverItem(event)" ondragleave="onDragLeaveItem(event)" ondrop="onDropItem(event)"
      class="nos-subcard transition ${isEntrySel ? '!border-[var(--border-focus)]' : ''}">
      <div class="group/entry flex items-center justify-between gap-2 px-3 py-2 cursor-pointer select-none rounded-[5px]" onclick="toggleEntryCollapse('${entry.id}', '${sec.id}')">
        <div class="flex items-center gap-2 min-w-0 flex-1">
          <span class="drag-handle cursor-grab active:cursor-grabbing nos-muted text-xs px-0.5 shrink-0" title="Drag to reorder entry"
            onclick="event.stopPropagation()" onmousedown="armDragHandle(this.closest('[data-drag-kind]'))" onmouseup="disarmDragHandle(this.closest('[data-drag-kind]'))">&#8942;&#8942;</span>
          <span class="text-xs nos-muted shrink-0 transition-transform ${isCollapsed ? '' : 'rotate-90'}">&#9656;</span>
          <span id="entry-summary-${entry.id}" class="text-xs font-medium ${entry.primaryLeft || entry.secondaryLeft ? 'nos-text' : 'nos-muted'} truncate">${escapeHTML(summary)}</span>
        </div>
        <button type="button" onclick="event.stopPropagation(); deleteEntry('${sec.id}', '${entry.id}')" title="Delete entry"
          class="nos-btn-ghost px-1.5 py-0.5 text-sm leading-none opacity-60 group-hover/entry:opacity-100 transition">&times;</button>
      </div>

      <div id="entry-body-${entry.id}" class="${isCollapsed ? 'hidden' : 'px-3 pb-3 pt-2 space-y-2.5 border-t nos-divider'}">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label class="block text-xs nos-muted mb-0.5">${escapeHTML(f.primaryLeft.label)}</label>
            <input type="text" spellcheck="true" value="${escapeHTML(entry.primaryLeft)}" placeholder="${escapeHTML(f.primaryLeft.placeholder)}"
              oninput="updateEntryField('${sec.id}', '${entry.id}', 'primaryLeft', this.value)"
              class="nos-input w-full px-2.5 py-1 text-xs font-medium" />
          </div>
          <div>
            <label class="block text-xs nos-muted mb-0.5">${escapeHTML(f.primaryRight.label)}</label>
            <input type="text" spellcheck="true" value="${escapeHTML(entry.primaryRight)}" placeholder="${escapeHTML(f.primaryRight.placeholder)}"
              oninput="updateEntryField('${sec.id}', '${entry.id}', 'primaryRight', this.value)"
              class="nos-input w-full px-2.5 py-1 text-xs" />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-xs nos-muted mb-0.5">${escapeHTML(f.secondaryLeft.label)}</label>
            <input type="text" spellcheck="true" value="${escapeHTML(entry.secondaryLeft)}" placeholder="${escapeHTML(f.secondaryLeft.placeholder)}"
              oninput="updateEntryField('${sec.id}', '${entry.id}', 'secondaryLeft', this.value)"
              class="nos-input w-full px-2.5 py-1 text-xs" />
          </div>
          ${renderDatePickerHtml(sec, entry, f.secondaryRight.label)}
        </div>
        ${renderBulletsBlockHtml(sec, entry, false)}
      </div>
    </div>
  `;
}

export function renderSingleEntryBody(secId, entryId) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const eIdx = sec?.entries?.findIndex(e => e.id === entryId);
  if (eIdx === -1 || eIdx === undefined) return;
  const entry = sec.entries[eIdx];
  const card = document.getElementById(`editor-card-${entryId}`);
  if (!card) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = renderEntryCardHtml(sec, entry, eIdx).trim();
  const newCard = tmp.firstElementChild;
  card.replaceWith(newCard);
  newCard.querySelectorAll('.bullet-textarea').forEach(autoGrowTextarea);
}

export function updateEntrySummaryLine(secId, entryId) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const eIdx = sec?.entries?.findIndex(e => e.id === entryId);
  if (eIdx === -1 || eIdx === undefined) return;
  const el = document.getElementById(`entry-summary-${entryId}`);
  if (el) {
    const en = sec.entries[eIdx];
    el.textContent = getEntrySummaryText(en, eIdx, sec.template);
    el.className = `text-xs font-medium ${en.primaryLeft || en.secondaryLeft ? 'nos-text' : 'nos-muted'} truncate`;
  }
}

export function toggleEntryCollapse(entryId, secId = null) {
  const willExpand = appState.collapsedEntries.has(entryId);
  if (willExpand) {
    if (appState.editorMode === 'focus') {
      const sec = appState.resumeData.sections.find(s => s.id === secId || s.entries?.some(e => e.id === entryId));
      sec?.entries?.forEach(e => {
        if (e.id !== entryId) appState.collapsedEntries.add(e.id);
      });
      if (appState.selectedTargetId && appState.selectedTargetId !== entryId) {
        appState.selectedTargetId = entryId;
      }
      appState.collapsedEntries.delete(entryId);
      renderEditorPreserveScroll();
      return;
    }
    appState.collapsedEntries.delete(entryId);
  } else {
    if (appState.selectedTargetId === entryId) appState.selectedTargetId = null;
    appState.collapsedEntries.add(entryId);
  }

  const body = document.getElementById(`entry-body-${entryId}`);
  const card = document.getElementById(`editor-card-${entryId}`);
  if (body && card) {
    const isNowCollapsed = appState.collapsedEntries.has(entryId);
    body.className = isNowCollapsed ? 'hidden' : 'px-3 pb-3 pt-2 space-y-2.5 border-t nos-divider';
    const arrow = card.querySelector('[onclick*="toggleEntryCollapse"] span:nth-child(2)');
    if (arrow) arrow.classList.toggle('rotate-90', !isNowCollapsed);
    if (!isNowCollapsed) {
      body.querySelectorAll('.bullet-textarea').forEach(autoGrowTextarea);
    }
  }
}

export function setAllEntriesCollapsed(collapse) {
  appState.resumeData.sections.forEach(sec => {
    (sec.entries || []).forEach(e => {
      if (collapse) appState.collapsedEntries.add(e.id);
      else appState.collapsedEntries.delete(e.id);
    });
  });
  renderEditorPreserveScroll();
}

/**
 * Skills Tag-Style Editor
 */
export function parseSkillTags(itemsStr) {
  return (itemsStr || '').split(',').map(s => s.trim()).filter(Boolean);
}

export function setSectionColumns(secId, cols) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  const nextCols = cols === 2 ? 2 : 1;
  if ((sec.columns || (sec.template === 'two-column' ? 2 : 1)) === nextCols) return;
  pushUndoSnapshot();
  sec.columns = nextCols;
  saveState();
  appHooks.renderPreview();
  renderEditorPreserveScroll();
}

export function setEntryBulletColumns(secId, entryId, cols) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const entry = sec?.entries?.find(e => e.id === entryId);
  if (!entry) return;
  const nextCols = cols === 2 ? 2 : 1;
  if ((entry.bulletColumns || 1) === nextCols) return;
  pushUndoSnapshot();
  entry.bulletColumns = nextCols;
  saveState();
  appHooks.renderPreview();
  rerenderBulletList(secId, entryId, null, false);
}

export function renderColumnToggleBar(sec) {
  const cols = sec.columns === 2 ? 2 : (sec.columns === 1 ? 1 : (sec.template === 'two-column' ? 2 : 1));
  return `
    <div class="flex items-center justify-between mb-2">
      <span class="font-telemetry text-[11px] nos-muted">LAYOUT</span>
      <div class="nos-pill-group flex items-center p-0.5 font-telemetry text-[10px]">
        <button type="button" onclick="setSectionColumns('${sec.id}', 1)" class="px-2 py-0.5 rounded-full transition ${cols === 1 ? 'nos-btn-active' : 'nos-btn-ghost'}">1-COLUMN</button>
        <button type="button" onclick="setSectionColumns('${sec.id}', 2)" class="px-2 py-0.5 rounded-full transition ${cols === 2 ? 'nos-btn-active' : 'nos-btn-ghost'}">2-COLUMN</button>
      </div>
    </div>
  `;
}

export function getSkillEditorCopy(sec) {
  if (sec.template === 'certifications') {
    return {
      titlePlaceholder: 'Title / Issuer (auto-bold, e.g., AWS)',
      tagPlaceholder: 'Certification name + Enter...',
      addLabel: '+ Add Certification Row'
    };
  }
  return {
    titlePlaceholder: 'Title / Category (auto-bold, e.g., Languages)',
    tagPlaceholder: 'Type skill (Python, React) + Enter...',
    addLabel: '+ Add Skill Category'
  };
}

const skillTextModeOverrides = new Map();
let editingSkillTag = null; // { secId, skillId, tagIdx }

export function isSkillRowTextMode(sk) {
  if (skillTextModeOverrides.has(sk.id)) {
    return skillTextModeOverrides.get(sk.id) === 'text';
  }
  const items = sk.items || '';
  return items.length > 75 || /[.:]\s+[A-Za-z]/.test(items);
}

export function renderSkillTagsOrTextHtml(sec, sk) {
  const copy = getSkillEditorCopy(sec);
  if (isSkillRowTextMode(sk)) {
    return `
      <textarea rows="2" spellcheck="true"
        oninput="updateSkillItemsRaw('${sec.id}', '${sk.id}', this.value); autoGrowTextarea(this)"
        onfocus="autoGrowTextarea(this)"
        placeholder="${escapeHTML(sec.template === 'certifications' ? 'Issuer, Credential ID, or description...' : 'Comma-separated skills or summary...')}"
        class="nos-input bullet-textarea w-full px-2.5 py-1.5 text-xs leading-relaxed">${escapeHTML(sk.items)}</textarea>
    `;
  }

  const tags = parseSkillTags(sk.items);
  return `
    <div id="skill-tags-${sk.id}" class="nos-input flex flex-wrap items-center gap-1.5 px-2 py-1.5">
      ${tags.map((tag, tIdx) => {
        const isEditingThis = editingSkillTag && editingSkillTag.skillId === sk.id && editingSkillTag.tagIdx === tIdx;
        if (isEditingThis) {
          return `
            <input type="text" id="skill-tag-edit-${sk.id}-${tIdx}" value="${escapeHTML(tag)}"
              onkeydown="onEditSkillTagKeyDown(event, '${sec.id}', '${sk.id}', ${tIdx})"
              onblur="commitEditSkillTag(this, '${sec.id}', '${sk.id}', ${tIdx})"
              class="nos-input px-2 py-0.5 text-xs min-w-[110px] !border-[var(--border-focus)]" />
          `;
        }
        return `
          <span class="nos-btn inline-flex items-center gap-1 px-2 py-0.5 text-xs">
            <button type="button" onclick="editSkillTag('${sec.id}', '${sk.id}', ${tIdx})" title="Click to edit" class="text-left hover:underline cursor-text">${escapeHTML(tag)}</button>
            <button type="button" onclick="removeSkillTag('${sec.id}', '${sk.id}', ${tIdx})" title="Remove" class="nos-muted hover:opacity-100 leading-none">&times;</button>
          </span>
        `;
      }).join('')}
      <input type="text" placeholder="${escapeHTML(copy.tagPlaceholder)}"
        onkeydown="onSkillTagKeyDown(event, '${sec.id}', '${sk.id}')"
        onblur="commitPendingSkillTag(this, '${sec.id}', '${sk.id}')"
        class="flex-1 min-w-[140px] bg-transparent focus:outline-none text-xs nos-text py-0.5" />
    </div>
  `;
}

export function renderSkillsSectionEditorHtml(sec) {
  const copy = getSkillEditorCopy(sec);
  let html = renderColumnToggleBar(sec) + `<div class="space-y-2">`;
  (sec.skillsList || []).forEach(sk => {
    const isSkSel = appState.selectedTargetId === sk.id;
    const textMode = isSkillRowTextMode(sk);
    html += `
      <div id="editor-card-${sk.id}" class="nos-subcard p-2.5 space-y-2 ${isSkSel ? '!border-[var(--border-focus)]' : ''}">
        <div class="flex items-center justify-between gap-1.5">
          <input type="text" spellcheck="true" value="${escapeHTML(sk.category)}" oninput="updateSkillCategory('${sec.id}', '${sk.id}', this.value)"
            placeholder="${escapeHTML(copy.titlePlaceholder)}"
            class="nos-input flex-1 px-2.5 py-1 text-xs font-semibold" />
          <button type="button" onclick="toggleSkillTextMode('${sec.id}', '${sk.id}')" title="Switch between clickable tags and direct full-text editing"
            class="nos-btn px-2 py-1 font-telemetry text-[10px] shrink-0">${textMode ? 'TAGS' : 'TEXT'}</button>
          <button type="button" onclick="deleteSkill('${sec.id}', '${sk.id}')" title="Remove row" class="nos-btn-ghost px-1.5 text-sm leading-none">&times;</button>
        </div>
        <div id="skill-editor-body-${sk.id}">
          ${renderSkillTagsOrTextHtml(sec, sk)}
        </div>
      </div>
    `;
  });
  html += `
    <button type="button" onclick="addSkill('${sec.id}')" class="nos-btn w-full py-1.5 border-dashed text-xs font-medium">
      ${escapeHTML(copy.addLabel)}
    </button>
  </div>`;
  return html;
}

export function toggleSkillTextMode(secId, skillId) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const sk = sec?.skillsList?.find(x => x.id === skillId);
  if (!sk) return;
  editingSkillTag = null;
  const nextMode = isSkillRowTextMode(sk) ? 'tags' : 'text';
  skillTextModeOverrides.set(skillId, nextMode);
  rerenderSkillTagsBox(secId, skillId, false);
}

export function updateSkillItemsRaw(secId, skillId, value) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const sk = sec?.skillsList?.find(x => x.id === skillId);
  if (!sk) return;
  const before = clone(appState.resumeData);
  sk.items = value;
  scheduleTypingSnapshot(before);
  saveState();
  appHooks.renderPreview();
}

export function editSkillTag(secId, skillId, tagIdx) {
  editingSkillTag = { secId, skillId, tagIdx };
  rerenderSkillTagsBox(secId, skillId, false);
  requestAnimationFrame(() => {
    const inp = document.getElementById(`skill-tag-edit-${skillId}-${tagIdx}`);
    if (inp) {
      inp.focus();
      inp.select();
    }
  });
}

export function onEditSkillTagKeyDown(event, secId, skillId, tagIdx) {
  if (event.key === 'Enter') {
    event.preventDefault();
    commitEditSkillTag(event.target, secId, skillId, tagIdx);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    editingSkillTag = null;
    rerenderSkillTagsBox(secId, skillId, false);
  }
}

export function commitEditSkillTag(input, secId, skillId, tagIdx) {
  if (!editingSkillTag || editingSkillTag.skillId !== skillId || editingSkillTag.tagIdx !== tagIdx) return;
  editingSkillTag = null;
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const sk = sec?.skillsList?.find(x => x.id === skillId);
  if (!sk) return;

  const val = (input.value || '').trim();
  const tags = parseSkillTags(sk.items);
  if (val !== (tags[tagIdx] || '')) {
    pushUndoSnapshot();
    if (!val) {
      tags.splice(tagIdx, 1);
    } else {
      tags[tagIdx] = val;
    }
    sk.items = tags.join(', ');
    saveState();
    appHooks.renderPreview();
  }
  rerenderSkillTagsBox(secId, skillId, false);
}

export function onSkillTagKeyDown(event, secId, skillId) {
  const input = event.target;
  if (event.key === 'Enter' || event.key === ',') {
    event.preventDefault();
    commitPendingSkillTag(input, secId, skillId, true);
  } else if (event.key === 'Backspace' && input.value === '') {
    const sec = appState.resumeData.sections.find(s => s.id === secId);
    const sk = sec?.skillsList?.find(x => x.id === skillId);
    if (!sk) return;
    const tags = parseSkillTags(sk.items);
    if (tags.length > 0) {
      event.preventDefault();
      removeSkillTag(secId, skillId, tags.length - 1, true);
    }
  }
}

export function commitPendingSkillTag(input, secId, skillId, refocus = false) {
  const raw = (input.value || '').trim();
  if (!raw) return;
  const newTags = raw.split(',').map(s => s.trim()).filter(Boolean);
  if (newTags.length === 0) return;

  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const sk = sec?.skillsList?.find(x => x.id === skillId);
  if (!sk) return;

  pushUndoSnapshot();
  const existing = parseSkillTags(sk.items);
  sk.items = [...existing, ...newTags].join(', ');
  input.value = '';
  saveState();
  appHooks.renderPreview();
  rerenderSkillTagsBox(secId, skillId, refocus);
}

export function removeSkillTag(secId, skillId, tagIdx, refocus = false) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const sk = sec?.skillsList?.find(x => x.id === skillId);
  if (!sk) return;
  editingSkillTag = null;
  pushUndoSnapshot();
  const tags = parseSkillTags(sk.items);
  tags.splice(tagIdx, 1);
  sk.items = tags.join(', ');
  saveState();
  appHooks.renderPreview();
  rerenderSkillTagsBox(secId, skillId, refocus);
}

export function rerenderSkillTagsBox(secId, skillId, refocus = false) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const sk = sec?.skillsList?.find(x => x.id === skillId);
  const body = document.getElementById(`skill-editor-body-${skillId}`);
  const card = document.getElementById(`editor-card-${skillId}`);
  if (!sk || !body) return;
  const textMode = isSkillRowTextMode(sk);
  if (card) {
    const modeBtn = card.querySelector('button[onclick^="toggleSkillTextMode"]');
    if (modeBtn) modeBtn.textContent = textMode ? 'TAGS' : 'TEXT';
  }
  body.innerHTML = renderSkillTagsOrTextHtml(sec, sk);
  if (refocus) {
    if (textMode) body.querySelector('textarea')?.focus();
    else body.querySelector('input')?.focus();
  }
}

/**
 * Simple List & Two-Column Editors
 */
export function renderSimpleListEditorHtml(sec) {
  return renderColumnToggleBar(sec) + `
    <div class="space-y-2">
      ${(sec.items || []).map(it => `
        <div class="nos-subcard flex items-center gap-2 p-2">
          <input type="text" spellcheck="true" value="${escapeHTML(it.label)}" placeholder="Award / Language"
            oninput="updateSectionItem('${sec.id}', '${it.id}', 'label', this.value)"
            class="nos-input w-2/5 px-2 py-1 text-xs font-semibold" />
          <input type="text" spellcheck="true" value="${escapeHTML(it.detail)}" placeholder="Details (e.g., Fluent)"
            oninput="updateSectionItem('${sec.id}', '${it.id}', 'detail', this.value)"
            class="nos-input flex-1 px-2 py-1 text-xs" />
          <button type="button" onclick="deleteSectionItem('${sec.id}', '${it.id}')" class="nos-btn-ghost px-1 text-sm">&times;</button>
        </div>
      `).join('')}
      <button type="button" onclick="addSectionItem('${sec.id}', 'simple-list')" class="nos-btn w-full py-1.5 border-dashed text-xs font-medium">
        + Add Item
      </button>
    </div>
  `;
}

export function renderTwoColumnEditorHtml(sec) {
  return renderColumnToggleBar(sec) + `
    <div class="space-y-2">
      ${(sec.items || []).map(it => `
        <div class="nos-subcard flex items-center gap-2 p-2">
          <input type="text" spellcheck="true" value="${escapeHTML(it.text)}" placeholder="Operating Systems"
            oninput="updateSectionItem('${sec.id}', '${it.id}', 'text', this.value)"
            class="nos-input flex-1 px-2 py-1 text-xs" />
          <input type="text" spellcheck="true" value="${escapeHTML(it.meta)}" placeholder="Year / Note"
            oninput="updateSectionItem('${sec.id}', '${it.id}', 'meta', this.value)"
            class="nos-input w-1/3 px-2 py-1 text-xs" />
          <button type="button" onclick="deleteSectionItem('${sec.id}', '${it.id}')" class="nos-btn-ghost px-1 text-sm">&times;</button>
        </div>
      `).join('')}
      <button type="button" onclick="addSectionItem('${sec.id}', 'two-column')" class="nos-btn w-full py-1.5 border-dashed text-xs font-medium">
        + Add Grid Item
      </button>
    </div>
  `;
}

/**
 * Click-to-Select Synchronization from Preview -> Editor (Jumps stepper in Focus mode)
 */
export function resolveStepIdForTarget(targetId, explicitSectionId = null) {
  if (targetId === 'header') return 'header';
  if (explicitSectionId && appState.resumeData.sections.some(s => s.id === explicitSectionId)) {
    return explicitSectionId;
  }
  for (const sec of appState.resumeData.sections) {
    if (sec.id === targetId) return sec.id;
    if (sec.entries?.some(e => e.id === targetId)) return sec.id;
    if (sec.skillsList?.some(sk => sk.id === targetId)) return sec.id;
    if (sec.items?.some(it => it.id === targetId)) return sec.id;
  }
  return appState.activeStepId;
}

export function selectFromPreview(targetId, sectionId = null) {
  appState.selectedTargetId = targetId;
  appState.activeStepId = resolveStepIdForTarget(targetId, sectionId);

  if (window.innerWidth < 1024) appHooks.setMobileView('edit');
  appHooks.switchEditorTab('content');

  if (appState.editorMode === 'focus' && appState.activeStepId !== 'header') {
    const sec = appState.resumeData.sections.find(s => s.id === appState.activeStepId);
    if (sec?.entries?.some(e => e.id === targetId)) {
      sec.entries.forEach(e => {
        if (e.id === targetId) appState.collapsedEntries.delete(e.id);
        else appState.collapsedEntries.add(e.id);
      });
    }
  } else if (appState.collapsedEntries.has(targetId)) {
    appState.collapsedEntries.delete(targetId);
  }

  appHooks.renderPreview();
  renderEditorPreserveScroll();

  requestAnimationFrame(() => {
    const card = document.getElementById(`editor-card-${targetId}`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const firstInput = card.querySelector('input, textarea');
      if (firstInput) firstInput.focus({ preventScroll: true });
    }
  });
}

/**
 * Section Picker Modal
 */
let selectedPickerTemplate = 'experience';

export function openSectionPickerModal() {
  selectedPickerTemplate = 'experience';
  const titleInput = document.getElementById('picker-section-title');
  titleInput.value = '';
  titleInput.placeholder = `e.g., ${SECTION_TEMPLATES[selectedPickerTemplate].defaultTitle}`;
  renderSectionPickerGrid();
  document.getElementById('section-picker-modal').classList.remove('hidden');
  requestAnimationFrame(() => titleInput.focus());
}

export function closeSectionPickerModal() {
  document.getElementById('section-picker-modal').classList.add('hidden');
}

export function selectPickerTemplate(tplId) {
  selectedPickerTemplate = tplId;
  const titleInput = document.getElementById('picker-section-title');
  if (titleInput) titleInput.placeholder = `e.g., ${SECTION_TEMPLATES[tplId].defaultTitle}`;
  renderSectionPickerGrid();
}

export function renderSectionPickerGrid() {
  const grid = document.getElementById('section-picker-grid');
  if (!grid) return;
  grid.innerHTML = Object.values(SECTION_TEMPLATES).map(tpl => {
    const active = tpl.id === selectedPickerTemplate;
    return `
      <button type="button" onclick="selectPickerTemplate('${tpl.id}')"
        class="text-left p-3 rounded-[5px] border transition flex flex-col gap-2 ${active ? 'nos-card !border-[var(--border-focus)]' : 'nos-subcard hover:border-[var(--border-focus)]'}">
        <div class="flex items-center justify-between gap-2 w-full">
          <span class="font-dot text-xs font-bold nos-text">${escapeHTML(tpl.name)}</span>
          <span class="px-2 py-0.5 font-telemetry text-[10px] font-medium ${active ? 'nos-btn-active' : 'nos-btn'}">${escapeHTML(tpl.badge)}</span>
        </div>
        <p class="text-[11px] nos-muted leading-snug">${escapeHTML(tpl.description)}</p>
        <div class="w-full rounded-[4px] bg-white p-2 border border-[var(--border-hairline)]">
          ${tpl.previewHtml}
        </div>
      </button>
    `;
  }).join('');
}

export function confirmAddSection() {
  const tpl = SECTION_TEMPLATES[selectedPickerTemplate] || SECTION_TEMPLATES.experience;
  const rawTitle = (document.getElementById('picker-section-title').value || '').trim();
  const title = (rawTitle || tpl.defaultTitle).toUpperCase();

  pushUndoSnapshot();
  const newSec = {
    id: uid('sec'),
    template: tpl.id,
    title,
    visible: true,
    columns: tpl.id === 'two-column' ? 2 : 1
  };

  if (tpl.id === 'skills' || tpl.id === 'certifications') {
    newSec.skillsList = [{ id: uid('sk'), category: '', items: '' }];
  } else if (tpl.id === 'summary') {
    newSec.summaryText = '';
  } else if (tpl.id === 'bullets') {
    newSec.bullets = [''];
  } else if (tpl.id === 'simple-list') {
    newSec.items = [{ id: uid('item'), label: '', detail: '' }];
  } else if (tpl.id === 'two-column') {
    newSec.items = [{ id: uid('col'), text: '', meta: '' }];
  } else {
    const entryId = uid('entry');
    newSec.entries = [{
      id: entryId,
      primaryLeft: '',
      primaryRight: '',
      secondaryLeft: '',
      secondaryRight: '',
      bullets: ['']
    }];
    appState.selectedTargetId = entryId;
  }

  appState.resumeData.sections.push(newSec);
  appState.activeStepId = newSec.id;
  saveState();
  closeSectionPickerModal();
  appHooks.renderPreview();
  renderEditor();

  requestAnimationFrame(() => {
    const card = document.getElementById(`editor-card-${newSec.id}`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const inp = card.querySelector('input:not([placeholder="SECTION TITLE"]), textarea');
      if (inp) inp.focus({ preventScroll: true });
    }
  });
  showToast(`Added "${title}"`);
}

/**
 * CRUD Operations
 */
export function updateHeader(field, value) {
  const before = clone(appState.resumeData);
  appState.resumeData.header[field] = value;
  if (field === 'separator') {
    pushUndoSnapshot(before);
    saveState();
    appHooks.renderPreview();
    renderEditorPreserveScroll();
  } else {
    scheduleTypingSnapshot(before);
    saveState();
    appHooks.renderPreview();
  }
}

export function updateSectionTitle(secId, value) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  const before = clone(appState.resumeData);
  sec.title = value;
  scheduleTypingSnapshot(before);
  saveState();
  appHooks.renderPreview();
}

export function updateSummaryText(secId, value) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  const before = clone(appState.resumeData);
  sec.summaryText = value;
  scheduleTypingSnapshot(before);
  saveState();
  appHooks.renderPreview();
}

export function toggleSectionVisibility(secId) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  pushUndoSnapshot();
  sec.visible = !sec.visible;
  saveState();
  appHooks.renderPreview();
  renderEditorPreserveScroll();
}

export function deleteSection(secId) {
  const secIdx = appState.resumeData.sections.findIndex(s => s.id === secId);
  const sec = appState.resumeData.sections[secIdx];
  if (!sec) return;
  pushUndoSnapshot();
  appState.resumeData.sections = appState.resumeData.sections.filter(s => s.id !== secId);
  if (appState.selectedTargetId === secId) appState.selectedTargetId = null;
  if (appState.activeStepId === secId) {
    appState.activeStepId = appState.resumeData.sections[Math.min(secIdx, appState.resumeData.sections.length - 1)]?.id || 'header';
  }
  saveState();
  appHooks.renderPreview();
  renderEditorPreserveScroll();
  showToast(`Deleted "${sec.title}"`, true);
}

export function addEntry(secId) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  pushUndoSnapshot();
  if (appState.editorMode === 'focus') {
    sec.entries.forEach(e => appState.collapsedEntries.add(e.id));
  }
  const newEntry = {
    id: uid('entry'),
    primaryLeft: '',
    primaryRight: '',
    secondaryLeft: '',
    secondaryRight: '',
    bullets: ['']
  };
  sec.entries.push(newEntry);
  appState.collapsedEntries.delete(newEntry.id);
  appState.selectedTargetId = newEntry.id;
  saveState();
  appHooks.renderPreview();
  renderEditorPreserveScroll();

  requestAnimationFrame(() => {
    const card = document.getElementById(`editor-card-${newEntry.id}`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      card.querySelector('input')?.focus({ preventScroll: true });
    }
  });
}

export function deleteEntry(secId, entryId) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  pushUndoSnapshot();
  sec.entries = sec.entries.filter(e => e.id !== entryId);
  appState.collapsedEntries.delete(entryId);
  if (appState.selectedTargetId === entryId) appState.selectedTargetId = null;
  saveState();
  appHooks.renderPreview();
  renderEditorPreserveScroll();
  showToast('Deleted entry', true);
}

export function updateEntryField(secId, entryId, field, value) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const entry = sec?.entries?.find(e => e.id === entryId);
  if (!entry) return;
  const before = clone(appState.resumeData);
  entry[field] = value;
  scheduleTypingSnapshot(before);
  saveState();
  updateEntrySummaryLine(secId, entryId);
  appHooks.renderPreview();
}

/**
 * Bullet Operations
 */
export function autoGrowTextarea(ta) {
  if (!ta) return;
  ta.style.height = 'auto';
  ta.style.height = `${Math.max(26, ta.scrollHeight)}px`;
}

export function rerenderBulletList(secId, entryId, focusIdx = null, cursorAtEnd = false) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  const isSec = entryId === '__section__';
  const entry = isSec ? null : sec.entries?.find(e => e.id === entryId);
  const listEl = document.querySelector(`[data-bullet-list="${secId}:${entryId}"]`);
  if (!listEl) {
    renderEditorPreserveScroll();
    return;
  }

  const wrapper = listEl.parentElement;
  const scroller = document.getElementById('editor-scroll-container');
  const prevTop = scroller ? scroller.scrollTop : 0;

  const tmp = document.createElement('div');
  tmp.innerHTML = renderBulletsBlockHtml(sec, entry, isSec).trim();
  wrapper.replaceWith(tmp.firstElementChild);

  if (scroller) scroller.scrollTop = prevTop;

  const newList = document.querySelector(`[data-bullet-list="${secId}:${entryId}"]`);
  if (newList) {
    newList.querySelectorAll('.bullet-textarea').forEach(autoGrowTextarea);
    if (focusIdx !== null) {
      const targetTa = newList.querySelector(`[data-bullet-input="${secId}:${entryId}:${focusIdx}"]`);
      if (targetTa) {
        targetTa.focus({ preventScroll: true });
        if (cursorAtEnd) {
          const len = targetTa.value.length;
          targetTa.setSelectionRange(len, len);
        }
      }
    }
  }
}

export function addBullet(secId, entryId, insertAfterIdx = null) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  const arr = entryId === '__section__' ? sec.bullets : sec.entries?.find(e => e.id === entryId)?.bullets;
  if (!arr) return;

  pushUndoSnapshot();
  const targetIdx = insertAfterIdx !== null ? insertAfterIdx + 1 : arr.length;
  arr.splice(targetIdx, 0, '');
  saveState();
  appHooks.renderPreview();
  rerenderBulletList(secId, entryId, targetIdx, false);
}

export function updateBullet(secId, entryId, bIdx, value, textareaEl = null) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  const arr = entryId === '__section__' ? sec.bullets : sec.entries?.find(e => e.id === entryId)?.bullets;
  if (!arr || arr[bIdx] === undefined) return;

  const before = clone(appState.resumeData);
  arr[bIdx] = value;
  scheduleTypingSnapshot(before);
  saveState();
  appHooks.renderPreview();

  if (textareaEl) {
    const row = textareaEl.closest('.bullet-row');
    const slot = row?.querySelector('.bullet-hint-slot');
    if (slot) {
      const hint = getBulletHint(value, sec.template);
      slot.innerHTML = hint;
      slot.classList.toggle('hidden', !hint);
    }
  }
}

export function deleteBullet(secId, entryId, bIdx, focusPrev = false) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  const arr = entryId === '__section__' ? sec.bullets : sec.entries?.find(e => e.id === entryId)?.bullets;
  if (!arr) return;

  pushUndoSnapshot();
  arr.splice(bIdx, 1);
  saveState();
  appHooks.renderPreview();
  const nextFocus = focusPrev && arr.length > 0 ? Math.max(0, bIdx - 1) : null;
  rerenderBulletList(secId, entryId, nextFocus, true);
}

export function onBulletKeyDown(event, secId, entryId, bIdx) {
  const ta = event.target;
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    addBullet(secId, entryId, bIdx);
  } else if (event.key === 'Backspace' && ta.value === '') {
    const sec = appState.resumeData.sections.find(s => s.id === secId);
    const arr = entryId === '__section__' ? sec?.bullets : sec?.entries?.find(e => e.id === entryId)?.bullets;
    if (arr && arr.length > 1) {
      event.preventDefault();
      deleteBullet(secId, entryId, bIdx, true);
    }
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
    event.preventDefault();
    activeFormattingTextarea = ta;
    applyFormattingToActive('bold');
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'i') {
    event.preventDefault();
    activeFormattingTextarea = ta;
    applyFormattingToActive('italic');
  }
}

let activeFormattingTextarea = null;

export function setActiveFormattingTextarea(el) {
  activeFormattingTextarea = el;
}

export function applyFormattingToActive(kind) {
  const ta = activeFormattingTextarea;
  if (!ta || !document.body.contains(ta)) {
    showToast('Click inside a bullet or summary field first');
    return;
  }
  const start = ta.selectionStart ?? 0;
  const end = ta.selectionEnd ?? 0;
  const val = ta.value;
  const selected = val.slice(start, end) || (kind === 'link' ? 'Link Text' : 'text');
  let wrapped = '';
  if (kind === 'bold') wrapped = `**${selected}**`;
  else if (kind === 'italic') wrapped = `*${selected}*`;
  else if (kind === 'link') wrapped = `[${selected}](https://)`;

  const nextVal = val.slice(0, start) + wrapped + val.slice(end);
  ta.value = nextVal;
  ta.focus();
  if (kind === 'link') {
    const urlStart = start + selected.length + 3;
    ta.setSelectionRange(urlStart, start + wrapped.length - 1);
  } else {
    ta.setSelectionRange(start + (kind === 'bold' ? 2 : 1), start + wrapped.length - (kind === 'bold' ? 2 : 1));
  }
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Skills & List Items CRUD
 */
export function addSkill(secId) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  pushUndoSnapshot();
  const newId = uid('sk');
  sec.skillsList.push({ id: newId, category: '', items: '' });
  saveState();
  appHooks.renderPreview();
  renderEditorPreserveScroll();
  requestAnimationFrame(() => {
    document.getElementById(`editor-card-${newId}`)?.querySelector('input')?.focus({ preventScroll: true });
  });
}

export function updateSkillCategory(secId, skillId, value) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const sk = sec?.skillsList?.find(s => s.id === skillId);
  if (!sk) return;
  const before = clone(appState.resumeData);
  sk.category = value;
  scheduleTypingSnapshot(before);
  saveState();
  appHooks.renderPreview();
}

export function deleteSkill(secId, skillId) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  pushUndoSnapshot();
  sec.skillsList = sec.skillsList.filter(s => s.id !== skillId);
  saveState();
  appHooks.renderPreview();
  renderEditorPreserveScroll();
}

export function addSectionItem(secId, template) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  pushUndoSnapshot();
  const item = template === 'two-column'
    ? { id: uid('col'), text: '', meta: '' }
    : { id: uid('item'), label: '', detail: '' };
  sec.items = sec.items || [];
  sec.items.push(item);
  saveState();
  appHooks.renderPreview();
  renderEditorPreserveScroll();
}

export function updateSectionItem(secId, itemId, field, value) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  const it = sec?.items?.find(x => x.id === itemId);
  if (!it) return;
  const before = clone(appState.resumeData);
  it[field] = value;
  scheduleTypingSnapshot(before);
  saveState();
  appHooks.renderPreview();
}

export function deleteSectionItem(secId, itemId) {
  const sec = appState.resumeData.sections.find(s => s.id === secId);
  if (!sec) return;
  pushUndoSnapshot();
  sec.items = (sec.items || []).filter(x => x.id !== itemId);
  saveState();
  appHooks.renderPreview();
  renderEditorPreserveScroll();
}

/**
 * Drag-and-Drop Reordering
 */
let dragPayload = null;

export function armDragHandle(el) {
  if (!el) return;
  el.setAttribute('draggable', 'true');
  el.ondragstart = (e) => onDragStartItem(e, el);
  el.ondragend = () => onDragEndItem(el);
}

export function disarmDragHandle(el) {
  if (!el) return;
  el.removeAttribute('draggable');
}

export function onDragStartItem(event, el) {
  dragPayload = {
    kind: el.dataset.dragKind,
    secId: el.dataset.secId,
    entryId: el.dataset.entryId || '',
    idx: Number(el.dataset.idx)
  };
  el.classList.add('is-dragging');
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', JSON.stringify(dragPayload));
}

export function onDragEndItem(el) {
  el.classList.remove('is-dragging');
  el.removeAttribute('draggable');
  dragPayload = null;
  document.querySelectorAll('.drag-over-top, .drag-over-bottom').forEach(n => {
    n.classList.remove('drag-over-top', 'drag-over-bottom');
  });
}

export function onDragOverItem(event) {
  if (!dragPayload) return;
  const target = event.currentTarget;
  if (target.dataset.dragKind !== dragPayload.kind) return;
  if (dragPayload.kind !== 'section' && target.dataset.secId !== dragPayload.secId) return;
  if (dragPayload.kind === 'bullet' && target.dataset.entryId !== dragPayload.entryId) return;

  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  const rect = target.getBoundingClientRect();
  const mid = rect.top + rect.height / 2;
  target.classList.toggle('drag-over-top', event.clientY < mid);
  target.classList.toggle('drag-over-bottom', event.clientY >= mid);
}

export function onDragLeaveItem(event) {
  event.currentTarget.classList.remove('drag-over-top', 'drag-over-bottom');
}

export function onDropItem(event) {
  const target = event.currentTarget;
  target.classList.remove('drag-over-top', 'drag-over-bottom');
  if (!dragPayload) return;
  if (target.dataset.dragKind !== dragPayload.kind) return;

  const fromIdx = dragPayload.idx;
  let toIdx = Number(target.dataset.idx);
  const rect = target.getBoundingClientRect();
  if (event.clientY >= rect.top + rect.height / 2) toIdx += 1;
  if (fromIdx < toIdx) toIdx -= 1;
  if (fromIdx === toIdx) return;

  event.preventDefault();
  pushUndoSnapshot();

  if (dragPayload.kind === 'section') {
    const [moved] = appState.resumeData.sections.splice(fromIdx, 1);
    appState.resumeData.sections.splice(toIdx, 0, moved);
    saveState();
    appHooks.renderPreview();
    renderEditorPreserveScroll();
  } else if (dragPayload.kind === 'entry') {
    if (target.dataset.secId !== dragPayload.secId) return;
    const sec = appState.resumeData.sections.find(s => s.id === dragPayload.secId);
    if (!sec?.entries) return;
    const [moved] = sec.entries.splice(fromIdx, 1);
    sec.entries.splice(toIdx, 0, moved);
    saveState();
    appHooks.renderPreview();
    renderEditorPreserveScroll();
  } else if (dragPayload.kind === 'bullet') {
    if (target.dataset.secId !== dragPayload.secId || target.dataset.entryId !== dragPayload.entryId) return;
    const sec = appState.resumeData.sections.find(s => s.id === dragPayload.secId);
    const arr = dragPayload.entryId === '__section__'
      ? sec?.bullets
      : sec?.entries?.find(e => e.id === dragPayload.entryId)?.bullets;
    if (!arr) return;
    const [moved] = arr.splice(fromIdx, 1);
    arr.splice(toIdx, 0, moved);
    saveState();
    appHooks.renderPreview();
    rerenderBulletList(dragPayload.secId, dragPayload.entryId, toIdx, false);
  }
}


