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

let jsPdfLoadPromise = null;

export function loadJsPdfLazy() {
  if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if (jsPdfLoadPromise) return jsPdfLoadPromise;
  jsPdfLoadPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
    s.async = true;
    s.onload = () => {
      if (window.jspdf?.jsPDF) resolve(window.jspdf.jsPDF);
      else reject(new Error('jsPDF failed to initialize'));
    };
    s.onerror = () => {
      jsPdfLoadPromise = null;
      reject(new Error('Could not load PDF generator'));
    };
    document.head.appendChild(s);
  });
  return jsPdfLoadPromise;
}

export function parseInlinePdfRuns(text, extraBold = false, extraItalic = false) {
  const tokens = [];
  const regex = /(\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  let last = 0;
  let m;
  while ((m = regex.exec(text || '')) !== null) {
    if (m.index > last) tokens.push({ t: text.slice(last, m.index), b: extraBold, i: extraItalic, href: '' });
    if (m[2] !== undefined) {
      const url = normalizeHref(m[3]);
      tokens.push({ t: m[2], b: extraBold, i: extraItalic, href: /^javascript:/i.test(url) ? '' : url });
    } else if (m[4] !== undefined) {
      tokens.push({ t: m[4], b: true, i: extraItalic, href: '' });
    } else if (m[5] !== undefined) {
      tokens.push({ t: m[5], b: extraBold, i: true, href: '' });
    }
    last = regex.lastIndex;
  }
  if (last < (text || '').length) tokens.push({ t: text.slice(last), b: extraBold, i: extraItalic, href: '' });
  if (tokens.length === 0) tokens.push({ t: '', b: extraBold, i: extraItalic, href: '' });
  return tokens;
}

export function toPdfSafeText(str) {
  return String(str ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '\u00B7')
    .replace(/\u00A0/g, ' ');
}

export function buildVectorPdfDoc(JsPDFCtor) {
  const s = appState.resumeData.styles || DEFAULT_STYLES;
  const h = appState.resumeData.header || {};
  const paper = appHooks.getPaperSpec();
  const doc = new JsPDFCtor({
    orientation: 'portrait',
    unit: 'pt',
    format: [Number((paper.widthIn * 72).toFixed(2)), Number((paper.heightIn * 72).toFixed(2))]
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const mX = (s.marginX || 0.58) * 72;
  const mY = (s.marginY || 0.48) * 72;
  const contentW = pageW - 2 * mX;
  const rawFontFamily = s.fontFamily || '';
  const pdfFontFamily = /sans-serif|calibri|arial|helvetica|lato|roboto|verdana|inter/i.test(rawFontFamily) ? 'helvetica' : 'times';
  // Built-in PDF Type1 Helvetica/Times are ~5-8% wider than Calibri/Carlito/Lato/EB Garamond;
  // compensate slightly so line wraps and 1-page density match the live sheet closely.
  let metricScale = 1.0;
  if (/calibri|carlito|lato/i.test(rawFontFamily)) metricScale = 0.92;
  else if (/arial|roboto|inter/i.test(rawFontFamily)) metricScale = 0.95;
  else if (/garamond/i.test(rawFontFamily)) metricScale = 0.95;

  const basePt = (s.fontSize || 10.5) * metricScale;
  const lineH = s.lineHeight || 1.24;
  const lineStep = (s.fontSize || 10.5) * lineH;

  let y = mY;
  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);
  doc.setFillColor(0, 0, 0);

  const fontStyle = (b, i) => (b && i ? 'bolditalic' : (b ? 'bold' : (i ? 'italic' : 'normal')));
  const setFont = (pt, b = false, i = false) => {
    doc.setFont(pdfFontFamily, fontStyle(b, i));
    doc.setFontSize(pt);
  };
  const ensureSpace = (needed) => {
    if (y + needed > pageH - mY) {
      doc.addPage();
      y = mY;
    }
  };

  const getSpaceWidth = (pt, b = false, i = false) => {
    setFont(pt, b, i);
    const diff = doc.getTextWidth('a b') - doc.getTextWidth('ab');
    return diff > 0 ? diff : pt * 0.28;
  };

  const measureTokenWidth = (text, pt, b = false, i = false) => {
    setFont(pt, b, i);
    if (!text) return 0;
    const trimmed = text.replace(/^ +| +$/g, '');
    const leadSpaces = text.length - text.replace(/^ +/, '').length;
    const trailSpaces = text.length - text.replace(/ +$/, '').length;
    const spW = (leadSpaces || trailSpaces) ? getSpaceWidth(pt, b, i) : 0;
    if (!trimmed) return text.length * getSpaceWidth(pt, b, i);
    return doc.getTextWidth(trimmed) + (leadSpaces + trailSpaces) * spW;
  };

  const layoutTokenLines = (runs, maxW, pt) => {
    const words = [];
    runs.forEach(r => {
      const safeRun = toPdfSafeText(r.t);
      const parts = safeRun.split(/(\s+)/);
      parts.forEach(p => {
        if (p) words.push({ t: p, b: r.b, i: r.i, href: r.href });
      });
    });
    const lines = [];
    let cur = [];
    let curW = 0;
    words.forEach(w => {
      const ww = measureTokenWidth(w.t, pt, w.b, w.i);
      const isSpace = /^\s+$/.test(w.t);
      if (cur.length === 0 && isSpace) return;
      if (cur.length > 0 && !isSpace && curW + ww > maxW) {
        while (cur.length && /^\s+$/.test(cur[cur.length - 1].t)) cur.pop();
        lines.push(cur);
        cur = [w];
        curW = ww;
      } else {
        cur.push(w);
        curW += ww;
      }
    });
    while (cur.length && /^\s+$/.test(cur[cur.length - 1].t)) cur.pop();
    if (cur.length) lines.push(cur);
    return lines;
  };

  const coalesceLineRuns = (lineTokens) => {
    const merged = [];
    lineTokens.forEach(tok => {
      const last = merged[merged.length - 1];
      if (last && last.b === tok.b && last.i === tok.i && last.href === tok.href) {
        last.t += tok.t;
      } else {
        merged.push({ t: tok.t, b: tok.b, i: tok.i, href: tok.href });
      }
    });
    return merged;
  };

  const drawTokenLines = (lines, xLeft, maxW, pt, step, align = 'left') => {
    lines.forEach(rawTokens => {
      ensureSpace(step);
      const lineTokens = coalesceLineRuns(rawTokens);
      let totalW = 0;
      lineTokens.forEach(tok => {
        totalW += measureTokenWidth(tok.t, pt, tok.b, tok.i);
      });
      let cx = align === 'center' ? xLeft + Math.max(0, (maxW - totalW) / 2) : xLeft;
      const baselineY = y + pt * 0.85;
      lineTokens.forEach(tok => {
        const tw = measureTokenWidth(tok.t, pt, tok.b, tok.i);
        const trimmed = tok.t.replace(/^ +| +$/g, '');
        if (trimmed) {
          const leadSpaces = tok.t.length - tok.t.replace(/^ +/, '').length;
          const leadW = leadSpaces ? leadSpaces * getSpaceWidth(pt, tok.b, tok.i) : 0;
          setFont(pt, tok.b, tok.i);
          const trimmedW = doc.getTextWidth(trimmed);
          doc.text(trimmed, cx + leadW, baselineY);
          if (tok.href && trimmedW > 0) {
            doc.link(cx + leadW, y, trimmedW, pt * 1.05, { url: tok.href });
          }
        }
        cx += tw;
      });
      y += step;
    });
  };

  // 1. Header (+ optional 1x1 / 2x2 Photo)
  const photoCfg = appHooks.getNormalizedPhoto();
  const photoActive = appHooks.isPhotoActive();
  const photoSpec = appHooks.getPhotoSpec();
  const photoPt = photoSpec.inches * 72;
  const isStackedContact = photoActive && photoCfg.contactLayout === 'stacked';
  const headerStartY = y;
  const headerTextW = photoActive ? Math.max(180, contentW - photoPt - 14) : contentW;
  const headerAlign = photoActive ? 'left' : 'center';

  const namePt = basePt * 1.85;
  const nameStep = namePt * 1.1;
  const nameLines = layoutTokenLines([{ t: (h.name || 'JOHN DOE').trim(), b: true, i: false, href: '' }], headerTextW, namePt);

  const sep = h.separator || ' • ';
  const contactItems = [];
  if ((h.location || '').trim()) contactItems.push({ t: h.location.trim(), b: false, i: false, href: '' });
  if ((h.phone || '').trim()) contactItems.push({ t: h.phone.trim(), b: false, i: false, href: '' });
  if ((h.email || '').trim()) contactItems.push({ t: h.email.trim(), b: false, i: false, href: `mailto:${h.email.trim()}` });
  [h.linkedin, h.github, h.website].forEach(raw => {
    const v = (raw || '').trim();
    if (!v) return;
    contactItems.push({ t: v.replace(/^https?:\/\//i, '').replace(/\/+$/, ''), b: false, i: false, href: normalizeHref(v) });
  });

  const contactPt = basePt * 0.96;
  const contactStep = contactPt * 1.25;
  let cLines = [];
  if (contactItems.length) {
    if (isStackedContact) {
      contactItems.forEach(item => {
        cLines.push(...layoutTokenLines([item], headerTextW, contactPt));
      });
    } else {
      const contactRuns = [];
      contactItems.forEach((item, idx) => {
        if (idx > 0) contactRuns.push({ t: sep, b: false, i: false, href: '' });
        contactRuns.push(item);
      });
      cLines = layoutTokenLines(contactRuns, headerTextW, contactPt);
    }
  }

  const nameBlockH = nameLines.length * nameStep;
  const nameContactGap = cLines.length ? (isStackedContact ? 4 : 3) : 0;
  const contactBlockH = cLines.length * contactStep;
  const headerTextH = nameBlockH + nameContactGap + contactBlockH;
  const headerBlockH = photoActive ? Math.max(photoPt, headerTextH) : headerTextH;

  // Match .harvard-header-photo-layout (align-items: center) so name/contact vertically centers beside the ID photo
  y = photoActive ? headerStartY + Math.max(0, (headerBlockH - headerTextH) / 2) : headerStartY;
  drawTokenLines(nameLines, mX, headerTextW, namePt, nameStep, headerAlign);
  if (cLines.length) {
    y += nameContactGap;
    drawTokenLines(cLines, mX, headerTextW, contactPt, contactStep, headerAlign);
  }

  if (photoActive) {
    const photoX = pageW - mX - photoPt;
    const photoY = headerStartY + Math.max(0, (headerBlockH - photoPt) / 2);
    const imgFmt = /^data:image\/png/i.test(appState.resumeData.photo.dataUrl) ? 'PNG' : 'JPEG';
    doc.addImage(appState.resumeData.photo.dataUrl, imgFmt, photoX, photoY, photoPt, photoPt);
    if (appState.resumeData.photo.border !== false) {
      doc.setLineWidth(0.75);
      doc.rect(photoX, photoY, photoPt, photoPt);
    }
    y = headerStartY + headerBlockH + 5;
  } else {
    y = headerStartY + headerBlockH + 3;
  }

  // 2. Resume Sections
  const secGap = s.sectionGap || 9;
  const entryGap = s.entryGap || 6;

  const drawTwoColRows = (itemsRuns) => {
    const colGap = 16;
    const colW = (contentW - colGap) / 2;
    for (let i = 0; i < itemsRuns.length; i += 2) {
      const leftLines = layoutTokenLines(itemsRuns[i], colW, basePt);
      const rightLines = itemsRuns[i + 1] ? layoutTokenLines(itemsRuns[i + 1], colW, basePt) : [];
      const rowH = Math.max(leftLines.length, rightLines.length) * lineStep;
      ensureSpace(rowH);
      const rowY = y;
      drawTokenLines(leftLines, mX, colW, basePt, lineStep, 'left');
      y = rowY;
      if (rightLines.length) {
        drawTokenLines(rightLines, mX + colW + colGap, colW, basePt, lineStep, 'left');
      }
      y = rowY + rowH + 1.5;
    }
  };

  const drawBulletList = (bullets, twoCol = false) => {
    if (twoCol) {
      drawTwoColRows(bullets.map(b => [{ t: '-  ', b: false, i: false, href: '' }, ...parseInlinePdfRuns(b)]));
      return;
    }
    bullets.forEach(b => {
      const indent = 14;
      const bLines = layoutTokenLines(parseInlinePdfRuns(b), contentW - indent, basePt);
      ensureSpace(bLines.length * lineStep);
      if (typeof doc.circle === 'function') {
        doc.circle(mX + 6, y + basePt * 0.52, 1.35, 'F');
      } else {
        setFont(basePt, false, false);
        doc.text('-', mX + 4, y + basePt * 0.85);
      }
      drawTokenLines(bLines, mX + indent, contentW - indent, basePt, lineStep, 'left');
      y += 1.5;
    });
  };

  (appState.resumeData.sections || []).forEach(sec => {
    if (!sec.visible) return;
    y += secGap;
    const headingPt = basePt * 1.05;
    ensureSpace(headingPt * 2 + lineStep);
    setFont(headingPt, true, false);
    doc.text(toPdfSafeText((sec.title || 'SECTION').toUpperCase()), mX, y + headingPt * 0.85);
    y += headingPt * 1.05;
    doc.setLineWidth(0.8);
    doc.line(mX, y, pageW - mX, y);
    y += 4.5;

    if (sec.template === 'skills' || sec.template === 'certifications') {
      const filled = (sec.skillsList || []).filter(sk => sk.category || sk.items);
      const toRuns = (sk) => {
        const out = [];
        if (sk.category) out.push({ t: `${sk.category}${sk.items ? ': ' : ''}`, b: true, i: false, href: '' });
        if (sk.items) out.push({ t: sk.items, b: false, i: false, href: '' });
        return out;
      };
      if (sec.columns === 2) {
        drawTwoColRows(filled.map(toRuns));
      } else {
        filled.forEach(sk => {
          drawTokenLines(layoutTokenLines(toRuns(sk), contentW, basePt), mX, contentW, basePt, lineStep, 'left');
          y += 1.5;
        });
      }
    } else if (sec.template === 'summary') {
      if (sec.summaryText) {
        drawTokenLines(layoutTokenLines(parseInlinePdfRuns(sec.summaryText), contentW, basePt), mX, contentW, basePt, lineStep, 'left');
      }
    } else if (sec.template === 'bullets') {
      const filled = (sec.bullets || []).filter(b => b.trim());
      drawBulletList(filled, sec.columns === 2);
    } else if (sec.template === 'simple-list') {
      const filled = (sec.items || []).filter(it => it.label || it.detail);
      const toRuns = (it) => [
        ...(it.label ? [{ t: `${it.label}${it.detail ? ' - ' : ''}`, b: true, i: false, href: '' }] : []),
        ...(it.detail ? parseInlinePdfRuns(it.detail) : [])
      ];
      if (sec.columns === 2) {
        drawTwoColRows(filled.map(toRuns));
      } else {
        filled.forEach(it => {
          drawTokenLines(layoutTokenLines(toRuns(it), contentW, basePt), mX, contentW, basePt, lineStep, 'left');
          y += 1.5;
        });
      }
    } else if (sec.template === 'two-column') {
      const items = (sec.items || []).filter(it => it.text || it.meta);
      const toRuns = (it) => [{ t: `- ${it.text}${it.meta ? ` (${it.meta})` : ''}`, b: false, i: false, href: '' }];
      if (sec.columns === 1) {
        items.forEach(it => {
          drawTokenLines(layoutTokenLines(toRuns(it), contentW, basePt), mX, contentW, basePt, lineStep, 'left');
          y += 1.5;
        });
      } else {
        drawTwoColRows(items.map(toRuns));
      }
    } else {
      const entries = (sec.entries || []).filter(en =>
        en.primaryLeft || en.primaryRight || en.secondaryLeft || en.secondaryRight || (en.bullets || []).some(b => b.trim())
      );
      entries.forEach((en, eIdx) => {
        ensureSpace(lineStep * 2.5);
        const drawSplitRow = (leftText, rightText, bold, italic) => {
          if (!leftText && !rightText) return;
          const safeLeft = toPdfSafeText(leftText || '');
          const safeRight = toPdfSafeText(rightText || '');
          setFont(basePt, bold, italic);
          const rightW = safeRight ? doc.getTextWidth(safeRight) : 0;
          const leftMaxW = safeRight ? Math.max(120, contentW - rightW - 14) : contentW;
          const lLines = safeLeft ? doc.splitTextToSize(safeLeft, leftMaxW) : [];
          const baseLineY = y + basePt * 0.85;
          if (safeRight) doc.text(safeRight, pageW - mX - rightW, baseLineY);
          lLines.forEach(ln => {
            doc.text(ln, mX, y + basePt * 0.85);
            y += lineStep;
          });
          if (!lLines.length) y += lineStep;
        };
        drawSplitRow(en.primaryLeft, en.primaryRight, true, false);
        drawSplitRow(en.secondaryLeft, en.secondaryRight, false, true);
        const bullets = (en.bullets || []).filter(b => b.trim());
        if (bullets.length) drawBulletList(bullets, en.bulletColumns === 2);
        if (eIdx < entries.length - 1) y += entryGap;
      });
    }
  });

  return doc;
}

let pendingExportPdfDoc = null;
let pdfPreviewRenderSeq = 0;

function syncPdfModalPaperButtons() {
  const paper = appHooks.getPaperSpec();
  const isA4 = paper.id === 'a4';
  const btnLetter = document.getElementById('pdf-modal-paper-letter');
  const btnA4 = document.getElementById('pdf-modal-paper-a4');
  if (btnLetter && btnA4) {
    btnLetter.className = `px-3 py-1 rounded-full font-medium transition ${!isA4 ? 'nos-btn-active' : 'nos-btn-ghost'}`;
    btnA4.className = `px-3 py-1 rounded-full font-medium transition ${isA4 ? 'nos-btn-active' : 'nos-btn-ghost'}`;
  }
}

export async function refreshPdfExportPreview() {
  const seq = ++pdfPreviewRenderSeq;
  const stage = document.getElementById('pdf-export-preview-stage');
  const pill = document.getElementById('pdf-export-meta-pill');
  const dlBtn = document.getElementById('btn-confirm-pdf-download');
  const paper = appHooks.getPaperSpec();
  const dimText = paper.id === 'a4' ? 'A4 (210×297 MM)' : 'SHORT BOND (8.5×11")';

  syncPdfModalPaperButtons();
  if (pill) pill.textContent = `${dimText} · RENDERING...`;
  if (dlBtn) dlBtn.disabled = true;
  if (stage) stage.innerHTML = `<div class="font-telemetry text-xs nos-muted py-12">BUILDING ${dimText} PDF...</div>`;

  const JsPDFCtor = await loadJsPdfLazy();
  if (seq !== pdfPreviewRenderSeq) return;

  const doc = buildVectorPdfDoc(JsPDFCtor);
  pendingExportPdfDoc = doc;
  const pageCount = typeof doc.getNumberOfPages === 'function' ? doc.getNumberOfPages() : 1;

  if (pill) {
    pill.textContent = `${dimText} · ${pageCount} ${pageCount === 1 ? 'PAGE' : 'PAGES'}`;
    pill.style.borderColor = pageCount > 1 ? '#D71921' : '';
  }
  if (dlBtn) dlBtn.disabled = false;
  if (!stage) return;

  // Render exact generated PDF pages via pdf.js canvas (works consistently on desktop & mobile)
  try {
    const pdfjsLib = await appHooks.loadPdfJsLazy();
    if (seq !== pdfPreviewRenderSeq) return;
    const pdfBytes = doc.output('arraybuffer');
    const pdf = await pdfjsLib.getDocument({ data: pdfBytes }).promise;
    if (seq !== pdfPreviewRenderSeq) return;

    stage.innerHTML = '';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxCssW = Math.max(260, Math.min(540, (stage.clientWidth || 560) - 32));

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      if (seq !== pdfPreviewRenderSeq) return;
      const baseVp = page.getViewport({ scale: 1 });
      const cssScale = maxCssW / baseVp.width;
      const renderVp = page.getViewport({ scale: cssScale * dpr });

      const wrap = document.createElement('div');
      wrap.className = 'flex flex-col items-center gap-1.5';

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(renderVp.width);
      canvas.height = Math.round(renderVp.height);
      canvas.style.width = `${Math.round(baseVp.width * cssScale)}px`;
      canvas.style.height = `${Math.round(baseVp.height * cssScale)}px`;
      canvas.style.background = '#ffffff';
      canvas.style.border = '1px solid var(--border-hairline)';

      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport: renderVp }).promise;
      if (seq !== pdfPreviewRenderSeq) return;

      const cap = document.createElement('span');
      cap.className = 'font-telemetry text-[10px] nos-muted';
      cap.textContent = `PAGE ${p} / ${pdf.numPages} · ${dimText}`;
      wrap.appendChild(canvas);
      wrap.appendChild(cap);
      stage.appendChild(wrap);
    }
  } catch (previewErr) {
    if (seq !== pdfPreviewRenderSeq) return;
    // Aspect-ratio visual sheet fallback if pdf.js fails to load
    const sheet = document.getElementById('resume-sheet');
    const aspectW = paper.widthIn;
    const aspectH = paper.heightIn;
    const cardW = Math.max(260, Math.min(480, (stage.clientWidth || 520) - 32));
    const cardH = Math.round(cardW * (aspectH / aspectW));
    stage.innerHTML = `
      <div class="relative overflow-hidden bg-white border nos-divider" style="width:${cardW}px;height:${cardH}px;">
        <div style="transform:scale(${cardW / (aspectW * 96)});transform-origin:top left;width:${paper.cssWidth};min-height:${paper.cssHeight};padding:${appState.resumeData.styles.marginY}in ${appState.resumeData.styles.marginX}in;background:#fff;color:#000;font-family:${appState.resumeData.styles.fontFamily};font-size:${appState.resumeData.styles.fontSize}pt;line-height:${appState.resumeData.styles.lineHeight};box-sizing:border-box;">
          ${sheet ? sheet.innerHTML : ''}
        </div>
      </div>
      <span class="font-telemetry text-[10px] nos-muted">${dimText} · ${pageCount} ${pageCount === 1 ? 'PAGE' : 'PAGES'}</span>
    `;
  }
}

export async function exportPDF() {
  if (appHooks.isInlineEditing()) appHooks.finishInlineEdit(true);
  const modal = document.getElementById('pdf-export-modal');
  if (!modal) return;
  modal.classList.remove('hidden');

  try {
    await refreshPdfExportPreview();
  } catch (err) {
    closePdfExportModal();
    showToast('Offline or PDF generator unavailable — opening browser Print dialog');
    printResumeDialog();
  }
}

export async function setPdfExportPaperSize(size) {
  appHooks.setPaperSize(size);
  try {
    await refreshPdfExportPreview();
  } catch (err) {
    closePdfExportModal();
    printResumeDialog();
  }
}

export function closePdfExportModal() {
  pdfPreviewRenderSeq += 1;
  pendingExportPdfDoc = null;
  document.getElementById('pdf-export-modal')?.classList.add('hidden');
}

export async function confirmPdfDownload() {
  try {
    const doc = pendingExportPdfDoc || buildVectorPdfDoc(await loadJsPdfLazy());
    const paper = appHooks.getPaperSpec();
    const cleanName = (appState.resumeData.header.name || 'HireMoKo').trim().replace(/[^a-zA-Z0-9_-]+/g, '_');
    doc.save(`${cleanName}_Resume.pdf`);
    closePdfExportModal();
    showToast(`Downloaded ${paper.label} PDF resume`);
    appHooks.maybeOpenPostExportCoffeeModal('PDF');
  } catch (err) {
    closePdfExportModal();
    showToast('Could not generate PDF file — opening browser Print dialog');
    printResumeDialog();
  }
}

export function printResumeDialog() {
  if (appHooks.isInlineEditing()) appHooks.finishInlineEdit(true);
  const prevSel = appState.selectedTargetId;
  appState.selectedTargetId = null;
  appHooks.renderPreview();

  const originalTitle = document.title;
  const cleanName = (appState.resumeData.header.name || 'HireMoKo').trim().replace(/[^a-zA-Z0-9_-]+/g, '_');
  document.title = `${cleanName}_Resume`;

  showToast('Tip: Uncheck "Headers and footers" in print settings');

  setTimeout(() => {
    window.print();
    document.title = originalTitle;
    appState.selectedTargetId = prevSel;
    appHooks.renderPreview();
    appHooks.maybeOpenPostExportCoffeeModal('PDF');
  }, 120);
}

/**
 * Client-side Word (.docx) Export (respects Short Bond or A4 page size)
 */
export function xmlEsc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function parseInlineRunsToDocxXml(text, extraBold = false, extraItalic = false) {
  const tokens = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let m;
  while ((m = regex.exec(text || '')) !== null) {
    if (m.index > last) tokens.push({ t: text.slice(last, m.index), b: extraBold, i: extraItalic });
    const tok = m[0];
    if (tok.startsWith('**')) tokens.push({ t: tok.slice(2, -2), b: true, i: extraItalic });
    else if (tok.startsWith('*')) tokens.push({ t: tok.slice(1, -1), b: extraBold, i: true });
    else {
      const lm = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      tokens.push({ t: lm ? lm[1] : tok, b: extraBold, i: extraItalic });
    }
    last = regex.lastIndex;
  }
  if (last < (text || '').length) tokens.push({ t: text.slice(last), b: extraBold, i: extraItalic });
  if (tokens.length === 0) tokens.push({ t: '', b: extraBold, i: extraItalic });

  return tokens.map(r => `
    <w:r>
      <w:rPr>${r.b ? '<w:b/>' : ''}${r.i ? '<w:i/>' : ''}</w:rPr>
      <w:t xml:space="preserve">${xmlEsc(r.t)}</w:t>
    </w:r>
  `).join('');
}

export function parsePhotoDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/(png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) return null;
  const mime = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const ext = mime === 'image/png' ? 'png' : (mime === 'image/webp' ? 'webp' : (mime === 'image/gif' ? 'gif' : 'jpg'));
  const binStr = atob(m[3]);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
  return { mime, ext, bytes };
}

export function buildDocxDocumentXml(photoAsset = null) {
  const s = appState.resumeData.styles;
  const paper = appHooks.getPaperSpec();
  const h = appState.resumeData.header;
  const mTop = Math.round((s.marginY || 0.48) * 1440);
  const mSide = Math.round((s.marginX || 0.58) * 1440);
  const contentWidth = paper.docxW - 2 * mSide;
  const halfPt = Math.round((s.fontSize || 10.5) * 2);
  const sep = h.separator || ' • ';

  const contactParts = [
    h.location, h.phone, h.email, h.linkedin, h.github, h.website
  ].map(x => (x || '').trim()).filter(Boolean);

  const photoCfg = appHooks.getNormalizedPhoto();
  const photoSpec = appHooks.getPhotoSpec();
  let body = '';

  if (photoAsset) {
    const photoColTwips = photoSpec.twips + 180;
    const textColTwips = Math.max(2400, contentWidth - photoColTwips);
    const emu = photoSpec.emu;
    const borderXml = photoCfg.border !== false
      ? '<a:ln w="9525"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln>'
      : '';
    const isStackedDocx = photoCfg.contactLayout === 'stacked';
    const docxContactParagraphs = isStackedDocx && contactParts.length
      ? contactParts.map((part, idx) => `
            <w:p>
              <w:pPr><w:jc w:val="left"/><w:spacing w:before="0" w:after="${idx === contactParts.length - 1 ? 0 : 20}"/></w:pPr>
              <w:r><w:rPr><w:sz w:val="${Math.round(halfPt * 0.95)}"/></w:rPr><w:t>${xmlEsc(part)}</w:t></w:r>
            </w:p>`).join('')
      : `
            <w:p>
              <w:pPr><w:jc w:val="left"/><w:spacing w:before="0" w:after="0"/></w:pPr>
              <w:r><w:rPr><w:sz w:val="${Math.round(halfPt * 0.95)}"/></w:rPr><w:t>${xmlEsc(contactParts.join(sep))}</w:t></w:r>
            </w:p>`;
    body = `
      <w:tbl>
        <w:tblPr>
          <w:tblW w:w="${contentWidth}" w:type="dxa"/>
          <w:tblLayout w:type="fixed"/>
          <w:tblBorders>
            <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
            <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
            <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
            <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
            <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
            <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          </w:tblBorders>
          <w:tblCellMar>
            <w:top w:w="0" w:type="dxa"/>
            <w:left w:w="0" w:type="dxa"/>
            <w:bottom w:w="0" w:type="dxa"/>
            <w:right w:w="0" w:type="dxa"/>
          </w:tblCellMar>
        </w:tblPr>
        <w:tblGrid>
          <w:gridCol w:w="${textColTwips}"/>
          <w:gridCol w:w="${photoColTwips}"/>
        </w:tblGrid>
        <w:tr>
          <w:tc>
            <w:tcPr><w:tcW w:w="${textColTwips}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>
            <w:p>
              <w:pPr><w:jc w:val="left"/><w:spacing w:before="0" w:after="${isStackedDocx ? 60 : 40}"/></w:pPr>
              <w:r><w:rPr><w:b/><w:sz w:val="${Math.round(halfPt * 1.65)}"/></w:rPr><w:t>${xmlEsc(h.name || 'JOHN DOE')}</w:t></w:r>
            </w:p>${docxContactParagraphs}
          </w:tc>
          <w:tc>
            <w:tcPr><w:tcW w:w="${photoColTwips}" w:type="dxa"/><w:vAlign w:val="top"/></w:tcPr>
            <w:p>
              <w:pPr><w:jc w:val="right"/><w:spacing w:before="0" w:after="40"/></w:pPr>
              <w:r>
                <w:drawing>
                  <wp:inline distT="0" distB="0" distL="0" distR="0">
                    <wp:extent cx="${emu}" cy="${emu}"/>
                    <wp:effectExtent l="0" t="0" r="0" b="0"/>
                    <wp:docPr id="1" name="Applicant Photo"/>
                    <wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>
                    <a:graphic>
                      <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                        <pic:pic>
                          <pic:nvPicPr>
                            <pic:cNvPr id="1" name="Applicant Photo"/>
                            <pic:cNvPicPr/>
                          </pic:nvPicPr>
                          <pic:blipFill>
                            <a:blip r:embed="rIdPhoto"/>
                            <a:stretch><a:fillRect/></a:stretch>
                          </pic:blipFill>
                          <pic:spPr>
                            <a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu}" cy="${emu}"/></a:xfrm>
                            <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                            ${borderXml}
                          </pic:spPr>
                        </pic:pic>
                      </a:graphicData>
                    </a:graphic>
                  </wp:inline>
                </w:drawing>
              </w:r>
            </w:p>
          </w:tc>
        </w:tr>
      </w:tbl>
    `;
  } else {
    body = `
      <w:p>
        <w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr>
        <w:r><w:rPr><w:b/><w:sz w:val="${Math.round(halfPt * 1.65)}"/></w:rPr><w:t>${xmlEsc(h.name || 'JOHN DOE')}</w:t></w:r>
      </w:p>
      <w:p>
        <w:pPr><w:jc w:val="center"/><w:spacing w:after="120"/></w:pPr>
        <w:r><w:rPr><w:sz w:val="${Math.round(halfPt * 0.95)}"/></w:rPr><w:t>${xmlEsc(contactParts.join(sep))}</w:t></w:r>
      </w:p>
    `;
  }

  appState.resumeData.sections.forEach(sec => {
    if (!sec.visible) return;
    body += `
      <w:p>
        <w:pPr>
          <w:spacing w:before="140" w:after="60"/>
          <w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="000000"/></w:pBdr>
          <w:keepNext/>
        </w:pPr>
        <w:r><w:rPr><w:b/><w:sz w:val="${halfPt + 1}"/></w:rPr><w:t>${xmlEsc((sec.title || '').toUpperCase())}</w:t></w:r>
      </w:p>
    `;

    const midTab = Math.round(contentWidth / 2);
    const renderDocxTwoCol = (pairs) => {
      let outXml = '';
      for (let i = 0; i < pairs.length; i += 2) {
        const left = pairs[i];
        const right = pairs[i + 1];
        outXml += `
          <w:p>
            <w:pPr><w:tabs><w:tab w:val="left" w:pos="${midTab}"/></w:tabs><w:spacing w:after="30"/></w:pPr>
            ${left}
            ${right ? `<w:r><w:tab/></w:r>${right}` : ''}
          </w:p>
        `;
      }
      return outXml;
    };

    if (sec.template === 'skills' || sec.template === 'certifications') {
      const filledSkills = (sec.skillsList || []).filter(sk => sk.category || sk.items);
      const formatSkillRuns = (sk) => {
        const hasItems = Boolean((sk.items || '').trim());
        const cat = sk.category ? `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${xmlEsc(sk.category)}${hasItems ? ': ' : ''}</w:t></w:r>` : '';
        const items = hasItems ? `<w:r><w:t>${xmlEsc(sk.items)}</w:t></w:r>` : '';
        return `${cat}${items}`;
      };
      if (sec.columns === 2) {
        body += renderDocxTwoCol(filledSkills.map(formatSkillRuns));
      } else {
        filledSkills.forEach(sk => {
          body += `
            <w:p>
              <w:pPr><w:spacing w:after="40"/></w:pPr>
              ${formatSkillRuns(sk)}
            </w:p>
          `;
        });
      }
    } else if (sec.template === 'summary') {
      body += `<w:p><w:pPr><w:spacing w:after="60"/></w:pPr>${parseInlineRunsToDocxXml(sec.summaryText || '')}</w:p>`;
    } else if (sec.template === 'bullets') {
      const filledBullets = (sec.bullets || []).filter(b => b.trim());
      if (sec.columns === 2) {
        body += renderDocxTwoCol(filledBullets.map(b => `<w:r><w:t xml:space="preserve">•  </w:t></w:r>${parseInlineRunsToDocxXml(b)}`));
      } else {
        filledBullets.forEach(b => {
          body += `
            <w:p>
              <w:pPr><w:ind w:left="360" w:hanging="180"/><w:spacing w:after="30"/></w:pPr>
              <w:r><w:t xml:space="preserve">•  </w:t></w:r>${parseInlineRunsToDocxXml(b)}
            </w:p>
          `;
        });
      }
    } else if (sec.template === 'simple-list') {
      const filledItems = (sec.items || []).filter(it => it.label || it.detail);
      if (sec.columns === 2) {
        body += renderDocxTwoCol(filledItems.map(it =>
          `${it.label ? `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${xmlEsc(it.label)}${it.detail ? ' — ' : ''}</w:t></w:r>` : ''}${it.detail ? parseInlineRunsToDocxXml(it.detail) : ''}`
        ));
      } else {
        filledItems.forEach(it => {
          body += `
            <w:p>
              <w:pPr><w:spacing w:after="40"/></w:pPr>
              ${it.label ? `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${xmlEsc(it.label)}${it.detail ? ' — ' : ''}</w:t></w:r>` : ''}
              ${it.detail ? parseInlineRunsToDocxXml(it.detail) : ''}
            </w:p>
          `;
        });
      }
    } else if (sec.template === 'two-column') {
      const items = (sec.items || []).filter(it => it.text || it.meta);
      if (sec.columns === 1) {
        items.forEach(it => {
          body += `
            <w:p>
              <w:pPr><w:spacing w:after="30"/></w:pPr>
              <w:r><w:t xml:space="preserve">• ${xmlEsc(it.text)}${it.meta ? ` (${xmlEsc(it.meta)})` : ''}</w:t></w:r>
            </w:p>
          `;
        });
      } else {
        body += renderDocxTwoCol(items.map(it =>
          `<w:r><w:t xml:space="preserve">• ${xmlEsc(it.text)}${it.meta ? ` (${xmlEsc(it.meta)})` : ''}</w:t></w:r>`
        ));
      }
    } else {
      (sec.entries || []).forEach(en => {
        if (!en.primaryLeft && !en.primaryRight && !en.secondaryLeft && !en.secondaryRight && !(en.bullets || []).some(b => b.trim())) return;
        body += `
          <w:p>
            <w:pPr><w:tabs><w:tab w:val="right" w:pos="${contentWidth}"/></w:tabs><w:spacing w:before="40" w:after="10"/><w:keepNext/></w:pPr>
            <w:r><w:rPr><w:b/></w:rPr><w:t>${xmlEsc(en.primaryLeft)}</w:t></w:r>
            <w:r><w:tab/></w:r>
            <w:r><w:rPr><w:b/></w:rPr><w:t>${xmlEsc(en.primaryRight)}</w:t></w:r>
          </w:p>
        `;
        if (en.secondaryLeft || en.secondaryRight) {
          body += `
            <w:p>
              <w:pPr><w:tabs><w:tab w:val="right" w:pos="${contentWidth}"/></w:tabs><w:spacing w:after="30"/><w:keepNext/></w:pPr>
              <w:r><w:rPr><w:i/></w:rPr><w:t>${xmlEsc(en.secondaryLeft)}</w:t></w:r>
              <w:r><w:tab/></w:r>
              <w:r><w:rPr><w:i/></w:rPr><w:t>${xmlEsc(en.secondaryRight)}</w:t></w:r>
            </w:p>
          `;
        }
        const filledEntryBullets = (en.bullets || []).filter(b => b.trim());
        if (en.bulletColumns === 2) {
          body += renderDocxTwoCol(filledEntryBullets.map(b => `<w:r><w:t xml:space="preserve">•  </w:t></w:r>${parseInlineRunsToDocxXml(b)}`));
        } else {
          filledEntryBullets.forEach(b => {
            body += `
              <w:p>
                <w:pPr><w:ind w:left="360" w:hanging="180"/><w:spacing w:after="25"/></w:pPr>
                <w:r><w:t xml:space="preserve">•  </w:t></w:r>${parseInlineRunsToDocxXml(b)}
              </w:p>
            `;
          });
        }
      });
    }
  });

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
${body}
<w:sectPr>
  <w:pgSz w:w="${paper.docxW}" w:h="${paper.docxH}"/>
  <w:pgMar w:top="${mTop}" w:right="${mSide}" w:bottom="${mTop}" w:left="${mSide}" w:header="720" w:footer="720" w:gutter="0"/>
</w:sectPr>
  </w:body>
</w:document>`;
}

export const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function createZipBlob(files) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  files.forEach(f => {
    const nameBytes = enc.encode(f.name);
    const dataBytes = f.content instanceof Uint8Array ? f.content : enc.encode(f.content);
    const crc = crc32(dataBytes);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, dataBytes);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centralParts.push(ch);

    offset += lh.length + dataBytes.length;
  });

  const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  return new Blob([...localParts, ...centralParts, eocd], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });
}

export function exportDOCX() {
  const halfPt = Math.round((appState.resumeData.styles.fontSize || 10.5) * 2);
  const photoAsset = appHooks.isPhotoActive() ? parsePhotoDataUrl(appState.resumeData.photo.dataUrl) : null;
  const photoMimeDefault = photoAsset ? `  <Default Extension="${photoAsset.ext}" ContentType="${photoAsset.mime}"/>\n` : '';
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
${photoMimeDefault}  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
  const photoRel = photoAsset
    ? `<Relationship Id="rIdPhoto" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/photo.${photoAsset.ext}"/>`
    : '';
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${photoRel}</Relationships>`;
  const primaryFont = String(appState.resumeData.styles.fontFamily || 'EB Garamond').split(',')[0].replace(/['"]/g, '').trim() || 'EB Garamond';
  const docxFont = primaryFont === 'Helvetica Neue' ? 'Helvetica' : primaryFont;
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
<w:rPrDefault><w:rPr><w:rFonts w:ascii="${xmlEsc(docxFont)}" w:hAnsi="${xmlEsc(docxFont)}" w:cs="${xmlEsc(docxFont)}"/><w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:line="${Math.round((appState.resumeData.styles.lineHeight || 1.24) * 240)}" w:lineRule="auto"/></w:pPr></w:pPrDefault>
  </w:docDefaults>
</w:styles>`;

  const zipEntries = [
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rels },
    { name: 'word/_rels/document.xml.rels', content: docRels },
    { name: 'word/styles.xml', content: stylesXml },
    { name: 'word/document.xml', content: buildDocxDocumentXml(photoAsset) }
  ];
  if (photoAsset) {
    zipEntries.push({ name: `word/media/photo.${photoAsset.ext}`, content: photoAsset.bytes });
  }
  const blob = createZipBlob(zipEntries);

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const cleanName = (appState.resumeData.header.name || 'HireMoKo').trim().replace(/[^a-zA-Z0-9_-]+/g, '_');
  a.href = url;
  a.download = `${cleanName}_Resume.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Downloaded Word (.docx) resume');
  appHooks.maybeOpenPostExportCoffeeModal('DOCX');
}


export function exportJSON() {
  const blob = new Blob([JSON.stringify(appState.resumeData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const cleanName = (appState.resumeData.header.name || 'harvard_resume').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
  a.href = url;
  a.download = `${cleanName}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Exported resume data as JSON');
}


