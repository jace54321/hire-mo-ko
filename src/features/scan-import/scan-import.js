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

export const AI_EXTRACTION_PROMPT = `Extract and convert my resume into a single valid JSON object matching this exact HireMoKo schema. Output ONLY raw JSON (no commentary).

Schema:
{
  "header": {
"name": "FULL NAME",
"location": "City, State",
"phone": "(555) 123-4567",
"email": "you@email.com",
"linkedin": "linkedin.com/in/handle",
"github": "github.com/handle",
"website": "yoursite.com",
"separator": " • "
  },
  "sections": [
{
  "id": "sec-education",
  "template": "education",
  "title": "EDUCATION",
  "visible": true,
  "entries": [
    {
      "primaryLeft": "University Name",
      "primaryRight": "City, State",
      "secondaryLeft": "Degree, Major; GPA: X.XX/4.00",
      "secondaryRight": "Expected May 2027",
      "bullets": ["Honors or relevant coursework..."]
    }
  ]
},
{
  "id": "sec-experience",
  "template": "experience",
  "title": "EXPERIENCE",
  "visible": true,
  "entries": [
    {
      "primaryLeft": "Company Name",
      "primaryRight": "City, State",
      "secondaryLeft": "Role Title",
      "secondaryRight": "June 2025 – August 2025",
      "bullets": ["Action verb + measurable impact (**bold** metrics supported)."]
    }
  ]
},
{
  "id": "sec-projects",
  "template": "project",
  "title": "PROJECTS & LEADERSHIP",
  "visible": true,
  "entries": [
    {
      "primaryLeft": "Project Name",
      "primaryRight": "github.com/user/repo",
      "secondaryLeft": "Role / Tech Stack",
      "secondaryRight": "January 2026 – Present",
      "bullets": ["Key outcome..."]
    }
  ]
},
{
  "id": "sec-skills",
  "template": "skills",
  "title": "SKILLS & INTERESTS",
  "visible": true,
  "skillsList": [
    { "category": "Languages", "items": "Python, TypeScript, SQL" },
    { "category": "Tools", "items": "React, Docker, Git" }
  ]
}
  ]
}

Optional extra section templates you may include if present on my resume:
- "certifications": { "template": "certifications", "title": "CERTIFICATIONS", "visible": true, "columns": 1, "skillsList": [{ "category": "AWS", "items": "Cloud Practitioner, Solutions Architect" }] }
- "summary": { "template": "summary", "title": "SUMMARY", "visible": true, "summaryText": "..." }
- "bullets": { "template": "bullets", "title": "HIGHLIGHTS", "visible": true, "columns": 2, "bullets": ["..."] }
- "simple-list": { "template": "simple-list", "title": "HONORS & AWARDS", "visible": true, "columns": 1, "items": [{ "label": "Award", "detail": "2025" }] }
- "two-column": { "template": "two-column", "title": "RELEVANT COURSEWORK", "visible": true, "columns": 2, "items": [{ "text": "Operating Systems", "meta": "" }] }

Rules:
- For "skills", "bullets", "simple-list", or "two-column" sections, you may set "columns": 1 or 2.
- Keep dates formatted as "Month YYYY – Month YYYY", "Month YYYY – Present", or "Expected Month YYYY".
- Do not invent facts not in my resume (unless I explicitly ask you to rewrite/tailor bullets).
- Here is my resume / update request:
[PASTE YOUR RESUME TEXT OR ATTACH PDF/DOCX HERE]`;

let pendingScannedResume = null;
let pdfJsLoadPromise = null;
let currentImportModalView = 'chooser';

export function setImportModalView(view = 'chooser') {
  currentImportModalView = view;
  const chooser = document.getElementById('import-mode-chooser');
  const scanPanel = document.getElementById('import-panel-scan');
  const jsonPanel = document.getElementById('import-panel-json');
  const backBtn = document.getElementById('btn-import-back');
  const loadJsonBtn = document.getElementById('btn-load-pasted-json');
  const titleEl = document.getElementById('import-modal-title');
  const subEl = document.getElementById('import-modal-subtitle');

  if (chooser) chooser.classList.toggle('hidden', view !== 'chooser');
  if (scanPanel) scanPanel.classList.toggle('hidden', view !== 'scan');
  if (jsonPanel) jsonPanel.classList.toggle('hidden', view !== 'json');
  if (backBtn) backBtn.classList.toggle('hidden', view === 'chooser');
  if (loadJsonBtn) loadJsonBtn.classList.toggle('hidden', view !== 'json');

  if (titleEl && subEl) {
    if (view === 'scan') {
      titleEl.textContent = 'Scan Resume File';
      subEl.textContent = 'Upload PDF, Word (.docx), or TXT — parsed locally in your browser at $0 cost.';
    } else if (view === 'json') {
      titleEl.textContent = 'JSON & AI Extractor';
      subEl.textContent = 'Extract/tailor with ChatGPT, Claude, or Gemini, or load a saved .json file.';
    } else {
      titleEl.textContent = 'Scan or Import Resume';
      subEl.textContent = 'Choose how you want to bring an existing resume into HireMoKo.';
    }
  }
}

export function openJsonAiModal(initialView = 'chooser') {
  const modal = document.getElementById('json-ai-modal');
  const promptBox = document.getElementById('ai-prompt-preview');
  const pasteBox = document.getElementById('json-paste-input');
  const errBox = document.getElementById('json-import-error');
  const scanInput = document.getElementById('resume-scan-input');
  const scanStatus = document.getElementById('resume-scan-status');
  const scanSummary = document.getElementById('resume-scan-summary');
  pendingScannedResume = null;
  if (promptBox) promptBox.value = AI_EXTRACTION_PROMPT;
  if (pasteBox) pasteBox.value = '';
  if (scanInput) scanInput.value = '';
  if (errBox) {
    errBox.textContent = '';
    errBox.classList.add('hidden');
  }
  if (scanStatus) {
    scanStatus.textContent = '';
    scanStatus.classList.add('hidden');
  }
  if (scanSummary) scanSummary.classList.add('hidden');
  setImportModalView(initialView);
  modal?.classList.remove('hidden');
}

export function setScanStatus(msg, isError = false) {
  const el = document.getElementById('resume-scan-status');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  el.style.borderColor = isError ? '#D71921' : 'var(--border-hairline)';
}

export function handleResumeScanDrop(event) {
  event.preventDefault();
  const dz = document.getElementById('resume-scan-dropzone');
  if (dz) dz.style.borderColor = '';
  const file = event.dataTransfer?.files?.[0];
  if (file) processResumeScanFile(file);
}

export function handleResumeScanFile(event) {
  const file = event.target?.files?.[0];
  if (event.target) event.target.value = '';
  if (file) processResumeScanFile(file);
}

export function loadPdfJsLazy() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (pdfJsLoadPromise) return pdfJsLoadPromise;
  pdfJsLoadPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.async = true;
    s.onload = () => {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve(window.pdfjsLib);
      } else {
        reject(new Error('PDF.js failed to initialize'));
      }
    };
    s.onerror = () => {
      pdfJsLoadPromise = null;
      reject(new Error('Could not load PDF reader (check internet connection or use .docx/.txt)'));
    };
    document.head.appendChild(s);
  });
  return pdfJsLoadPromise;
}

export async function extractLinesFromPdf(arrayBuffer) {
  const pdfjsLib = await loadPdfJsLazy();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const allLines = [];

  const buildLinesFromItems = (items) => {
    const sorted = items.slice().sort((a, b) => (b.y - a.y) || (a.x - b.x));
    const groups = [];
    sorted.forEach(it => {
      const tol = Math.max(2.5, it.h * 0.35);
      let grp = groups.find(g => Math.abs(g.y - it.y) <= tol);
      if (!grp) {
        grp = { y: it.y, items: [] };
        groups.push(grp);
      }
      grp.items.push(it);
    });
    return groups.map(g => {
      g.items.sort((a, b) => a.x - b.x);
      let text = '';
      let prevEnd = null;
      let boldChars = 0;
      let totalChars = 0;
      let maxH = 0;
      let hasTab = false;
      g.items.forEach(it => {
        const s = it.str;
        if (!s.trim()) return;
        if (prevEnd !== null) {
          const gap = it.x - prevEnd;
          if (gap > Math.max(18, it.h * 1.8)) {
            text += '\t';
            hasTab = true;
          } else if (gap > Math.max(1.2, it.h * 0.15) && !text.endsWith(' ') && !s.startsWith(' ')) {
            text += ' ';
          }
        }
        text += s;
        const spanWidth = (typeof it.w === 'number' && it.w > 0) ? it.w : (s.length * it.h * 0.45);
        prevEnd = it.x + spanWidth;
        const len = s.trim().length;
        totalChars += len;
        if (it.isBold) boldChars += len;
        if (it.h > maxH) maxH = it.h;
      });
      let cleaned = text.replace(/\s*\t\s*/g, '\t').trim();
      // Collapse Canva/Figma letter-spaced ALL-CAPS headings like "E D U C A T I O N" -> "EDUCATION"
      if (/^(?:[A-Z]\s){3,}[A-Z](?:\s{2,}(?:[A-Z]\s){1,}[A-Z])*$/.test(cleaned)) {
        cleaned = cleaned
          .split(/\s{2,}/)
          .map(w => w.replace(/\s+/g, ''))
          .join(' ');
      }
      // Drop running page-number footers like "Page 1 of 2" or "1 / 2"
      if (/^(?:page\s+\d+(?:\s+of\s+\d+)?|\d+\s*\/\s*\d+)$/i.test(cleaned)) {
        return null;
      }
      const firstX = g.items.length ? g.items[0].x : 0;
      return {
        text: cleaned,
        fontSize: maxH || 10,
        isBold: totalChars > 0 && (boldChars / totalChars) >= 0.55,
        isBullet: false,
        hasTab,
        xLeft: firstX
      };
    }).filter(Boolean).filter(l => l.text);
  };

  for (let pNum = 1; pNum <= pdf.numPages; pNum++) {
    const page = await pdf.getPage(pNum);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const styles = tc.styles || {};
    const rawItems = (tc.items || [])
      .filter(it => it.str && it.str.trim())
      .map(it => {
        const x = it.transform?.[4] || 0;
        const y = it.transform?.[5] || 0;
        const h = Math.abs(it.transform?.[3]) || Math.abs(it.transform?.[0]) || 10;
        const fontName = it.fontName || '';
        const fam = styles[fontName]?.fontFamily || '';
        const isBold = /bold|black|heavy|semibold|demi|medi/i.test(fontName + ' ' + fam);
        return { str: it.str, x, y, w: it.width || 0, h, isBold };
      });

    // Deduplicate overlapping faux-bold / shadow / OCR layer spans from Canva, Figma, Illustrator, Word
    const items = [];
    rawItems.forEach(it => {
      const dup = items.find(existing =>
        Math.abs(existing.x - it.x) <= 1.6 &&
        Math.abs(existing.y - it.y) <= 1.6 &&
        existing.str.trim() === it.str.trim()
      );
      if (dup) {
        if (it.isBold) dup.isBold = true;
      } else {
        items.push(it);
      }
    });

    // Group by Y-row first to distinguish true 2-column layouts from 1-column resumes with split spans / right-aligned dates
    const ySorted = items.slice().sort((a, b) => (b.y - a.y) || (a.x - b.x));
    const yRows = [];
    ySorted.forEach(it => {
      const tol = Math.max(2.5, it.h * 0.35);
      let row = yRows.find(r => Math.abs(r.y - it.y) <= tol);
      if (!row) {
        row = { y: it.y, items: [] };
        yRows.push(row);
      }
      row.items.push(it);
    });

    let detectedGutterX = null;
    const pageTopY = yRows.length ? yRows[0].y : vp.height;
    const bodyRows = yRows.filter(r => {
      if ((pageTopY - r.y) > 35) return true;
      const minX = Math.min(...r.items.map(it => it.x));
      const maxX = Math.max(...r.items.map(it => it.x + (it.w || 0)));
      // Keep top-row in bodyRows if it already sits in left sidebar; ignore centered/large top name banner
      return minX < vp.width * 0.16 && maxX < vp.width * 0.45;
    });
    for (let gxFrac = 0.30; gxFrac <= 0.48; gxFrac += 0.03) {
      const gx = vp.width * gxFrac;
      let bridgedRows = 0;
      let leftBodyRows = 0;
      let rightBodyRows = 0;
      let rightLongRows = 0;
      bodyRows.forEach(r => {
        const rowItems = r.items.slice().sort((a, b) => a.x - b.x);
        let hasLeft = false;
        let hasRight = false;
        let bridges = false;
        for (let idx = 0; idx < rowItems.length; idx++) {
          const cur = rowItems[idx];
          const curEnd = cur.x + (cur.w || 0);
          if (cur.x < gx - 6 && curEnd > gx + 6) bridges = true;
          if (curEnd <= gx + 4) hasLeft = true;
          if (cur.x >= gx - 4) hasRight = true;
          if (idx > 0) {
            const prev = rowItems[idx - 1];
            const prevEnd = prev.x + (prev.w || 0);
            if (prevEnd <= gx + 8 && cur.x >= gx - 8 && (cur.x - prevEnd) < Math.max(18, cur.h * 1.8)) {
              bridges = true;
            }
          }
        }
        if (bridges) bridgedRows++;
        else {
          if (hasLeft) leftBodyRows++;
          if (hasRight) {
            rightBodyRows++;
            const rightTextLen = rowItems.filter(it => it.x >= gx - 4).reduce((a, b) => a + b.str.trim().length, 0);
            const rightMinX = Math.min(...rowItems.filter(it => it.x >= gx - 4).map(it => it.x));
            if (rightTextLen >= 22 && rightMinX < vp.width * 0.62) rightLongRows++;
          }
        }
      });
      if (bridgedRows === 0 && leftBodyRows >= 4 && rightBodyRows >= 4 && rightLongRows >= 2) {
        detectedGutterX = gx;
        break;
      }
    }

    if (detectedGutterX !== null) {
      const gx = detectedGutterX;
      const topBannerItems = [];
      const leftItems = [];
      const rightItems = [];
      // Rescue top name/title banner even on LinkedIn/Canva PDFs where Name sits at top of the right column
      const maxTopFont = Math.max(0, ...yRows.filter(r => (pageTopY - r.y) <= 85).flatMap(r => r.items.map(it => it.h)));
      yRows.forEach(r => {
        const rowMinX = Math.min(...r.items.map(it => it.x));
        const rowMaxX = Math.max(...r.items.map(it => it.x + (it.w || 0)));
        const rowMaxH = Math.max(...r.items.map(it => it.h));
        const crossesGutter = rowMinX < gx && rowMaxX > gx;
        const isTopCentered = (pageTopY - r.y) <= 45 && (crossesGutter || rowMinX >= vp.width * 0.20);
        const isRightColTopName = pNum === 1 && (pageTopY - r.y) <= 65 && maxTopFont >= 13 && rowMinX >= gx && rowMaxH >= maxTopFont - 1.5;
        if (isTopCentered || isRightColTopName) {
          topBannerItems.push(...r.items);
        } else {
          r.items.forEach(it => {
            const center = it.x + (it.w || 0) / 2;
            if (center <= gx) leftItems.push(it);
            else rightItems.push(it);
          });
        }
      });
      if (topBannerItems.length) allLines.push(...buildLinesFromItems(topBannerItems));
      allLines.push(...buildLinesFromItems(leftItems));
      allLines.push(...buildLinesFromItems(rightItems));
    } else {
      allLines.push(...buildLinesFromItems(items));
    }
  }
  return allLines;
}

export async function readZipEntryText(arrayBuffer, targetPath) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  const dec = new TextDecoder('utf-8');

  // Locate End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('Invalid .docx archive (ZIP header not found)');

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localOffset = view.getUint32(cdOffset + 42, true);
    const name = dec.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));

    if (name === targetPath) {
      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const compressed = bytes.subarray(dataStart, dataStart + compSize);
      if (method === 0) return dec.decode(compressed);
      if (method === 8) {
        if (typeof DecompressionStream === 'undefined') {
          throw new Error('This browser lacks DecompressionStream for .docx parsing');
        }
        const ds = new DecompressionStream('deflate-raw');
        const stream = new Blob([compressed]).stream().pipeThrough(ds);
        return await new Response(stream).text();
      }
      throw new Error(`Unsupported .docx compression method (${method})`);
    }
    cdOffset += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`Could not find ${targetPath} inside .docx file`);
}

export async function extractLinesFromDocx(arrayBuffer) {
  const xmlStr = await readZipEntryText(arrayBuffer, 'word/document.xml');
  const doc = new DOMParser().parseFromString(xmlStr, 'application/xml');
  const pNodes = Array.from(doc.getElementsByTagNameNS('*', 'p'));
  const lines = [];

  pNodes.forEach(p => {
    const pPr = Array.from(p.children).find(c => c.localName === 'pPr');
    const hasNumPr = Boolean(pPr && Array.from(pPr.children).some(c => c.localName === 'numPr'));
    const pStyleNode = pPr ? Array.from(pPr.children).find(c => c.localName === 'pStyle') : null;
    const pStyleVal = pStyleNode ? (pStyleNode.getAttribute('w:val') || pStyleNode.getAttribute('val') || '') : '';
    const isHeadingStyle = /heading|title|section/i.test(pStyleVal);
    let text = '';
    let boldChars = 0;
    let totalChars = 0;
    let maxHalfPt = isHeadingStyle ? 24 : 21;
    let hasTab = false;

    const walk = (node, activeBold, activeSz) => {
      if (node.localName === 't') {
        const val = node.textContent || '';
        text += val;
        const len = val.trim().length;
        totalChars += len;
        if (activeBold) boldChars += len;
        if (activeSz > maxHalfPt) maxHalfPt = activeSz;
        return;
      }
      if (node.localName === 'tab') {
        text += '\t';
        hasTab = true;
        return;
      }
      if (node.localName === 'br' || node.localName === 'cr') {
        text += '\n';
        return;
      }
      let nextBold = activeBold;
      let nextSz = activeSz;
      if (node.localName === 'r') {
        const rPr = Array.from(node.children).find(c => c.localName === 'rPr');
        if (rPr) {
          const bNode = Array.from(rPr.children).find(c => c.localName === 'b');
          if (bNode) {
            const valAttr = bNode.getAttribute('w:val') || bNode.getAttribute('val');
            nextBold = valAttr !== '0' && valAttr !== 'false';
          }
          const szNode = Array.from(rPr.children).find(c => c.localName === 'sz');
          if (szNode) {
            const n = Number(szNode.getAttribute('w:val') || szNode.getAttribute('val'));
            if (Number.isFinite(n) && n > 0) nextSz = n;
          }
        }
      }
      Array.from(node.children).forEach(ch => walk(ch, nextBold, nextSz));
    };

    walk(p, false, 21);
    text.split(/\r?\n/).forEach((part, idx) => {
      const cleaned = part.replace(/\s*\t\s*/g, '\t').trim();
      if (!cleaned) return;
      lines.push({
        text: cleaned,
        fontSize: maxHalfPt / 2,
        isBold: isHeadingStyle || (totalChars > 0 && (boldChars / totalChars) >= 0.55),
        isBullet: idx === 0 && hasNumPr,
        hasTab: cleaned.includes('\t') || hasTab
      });
    });
  });

  return lines;
}

export function extractLinesFromTxt(rawText) {
  return String(rawText || '')
    .split(/\r?\n/)
    .map(raw => {
      const hasTab = raw.includes('\t');
      const text = raw.replace(/\s*\t\s*/g, '\t').trim();
      if (!text) return null;
      return {
        text,
        fontSize: 10.5,
        isBold: text === text.toUpperCase() && /[A-Z]/.test(text) && text.length <= 45,
        isBullet: false,
        hasTab
      };
    })
    .filter(Boolean);
}

export const SECTION_HEADING_RULES = [
  { template: '__header_contact__', patterns: [/^contact(?:\s+(?:me|info|information|details))?$/i, /^personal\s+(?:details|info|information)$/i] },
  { template: 'education', patterns: [/^education(?:\s*[&/]\s*training)?$/i, /^academic\s+(?:background|credentials)$/i, /^academics$/i, /^educational\s+background$/i, /^qualifications$/i] },
  { template: 'experience', patterns: [/^(?:work|professional|relevant(?:\s+work)?|employment)\s+experience$/i, /^experience$/i, /^employment(?:\s+history)?$/i, /^work\s+history$/i, /^career\s+history$/i, /^professional\s+background$/i, /^internships?$/i] },
  { template: 'project', patterns: [/^projects?(?:\s*[&/]\s*leadership)?$/i, /^(?:personal|academic|key|notable|selected|featured|software|capstone)\s+projects?$/i, /^leadership(?:\s+(?:experience|[&/]\s*activities))?$/i, /^extracurricular(?:\s+activities)?$/i, /^activities$/i, /^involvement$/i] },
  { template: 'skills', patterns: [/^skills?(?:\s*[&/]\s*(?:interests|abilities|competencies))?$/i, /^(?:technical|core|key|hard|soft)\s+(?:skills|competencies|proficiencies)$/i, /^tech(?:nical)?\s+stack$/i, /^tools\s*[&/]\s*technologies$/i, /^(?:areas\s+of\s+)?expertise$/i, /^competencies$/i, /^top\s+skills$/i] },
  { template: 'certifications', patterns: [/^(?:licenses?\s*[&/]\s*|professional\s+|training\s*[&/]\s*)?certifications?(?:\s*[&/]\s*licenses?)?$/i, /^certificates?$/i, /^licenses?$/i, /^credentials$/i] },
  { template: 'summary', patterns: [/^(?:professional\s+|career\s+|executive\s+)?summary$/i, /^(?:career\s+)?objective$/i, /^(?:executive\s+|personal\s+|career\s+)?profile$/i, /^about(?:\s+me)?$/i] },
  { template: 'bullets', patterns: [/^(?:honors|awards|accomplishments)(?:\s*[&/]\s*(?:awards|honors))?$/i, /^publications?$/i, /^volunteer(?:ing)?$/i, /^research$/i, /^interests$/i, /^languages$/i] }
];

export function classifySectionHeading(lineObj, allowGeneric = true) {
  const clean = (lineObj.text || '')
    .replace(/\t/g, ' ')
    .replace(/\s*\((?:cont\.?|continued)\)\s*$/i, '')
    .replace(/[:\-–—|]+$/, '')
    .trim();
  if (!clean || clean.length > 52) return null;
  const words = clean.split(/\s+/);
  if (words.length > 5) return null;

  for (const rule of SECTION_HEADING_RULES) {
    if (rule.patterns.some(rx => rx.test(clean))) {
      return { template: rule.template, title: clean.toUpperCase() };
    }
  }

  if (!allowGeneric || lineObj.hasTab || clean.length < 6) return null;
  const isAllCaps = clean === clean.toUpperCase() && /[A-Z]{4,}/.test(clean);
  const looksLikeHeading = (isAllCaps || (lineObj.isBold && lineObj.fontSize >= 12)) && !/\d{4}/.test(clean) && !/@/.test(clean) && !/[.,]/.test(clean);
  if (looksLikeHeading && words.length <= 4) {
    return { template: 'bullets', title: clean.toUpperCase() };
  }
  return null;
}

export function parseResumeLinesToData(rawLines) {
  const BULLET_GLYPH_RX = /^\s*[\u2022\u2023\u2043\u2219\u00B7\u25A0-\u25FF\u2713-\u27BF\uE000-\uF8FF]\s*/;
  const BULLET_ASCII_RX = /^\s*(?:[-*>–—]|\d+[.)])\s+/;
  const DATE_RANGE_RX = /(?:(?:\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|Spring|Summer|Fall|Winter)\b\.?\s*\d{2,4})|(?:\b(?:19|20)\d{2}\b))(?:\s*(?:[-–—]|to)\s*(?:Present|Current|Now|Ongoing|Expected|(?:\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s*\d{2,4})|(?:\b(?:19|20)\d{2}\b)))?|\bExpected\s+[A-Za-z]+\s+\d{4}\b/i;

  const lines = rawLines.map(l => {
    const hasGlyphBullet = BULLET_GLYPH_RX.test(l.text);
    const hasAsciiBullet = !hasGlyphBullet && BULLET_ASCII_RX.test(l.text);
    const isBullet = Boolean(l.isBullet || hasGlyphBullet || hasAsciiBullet);
    const stripped = hasGlyphBullet
      ? l.text.replace(BULLET_GLYPH_RX, '').trim()
      : (hasAsciiBullet ? l.text.replace(BULLET_ASCII_RX, '').trim() : l.text.trim());
    return { ...l, isBullet, cleanText: stripped };
  }).filter(l => l.cleanText);

  // Partition into header block + sections (merging repeated/continued headings cleanly)
  const headerLines = [];
  const rawSections = [];
  let currentSec = null;
  let inContactSection = false;

  lines.forEach(l => {
    const heading = !l.isBullet ? classifySectionHeading(l, headerLines.length > 0) : null;
    if (heading) {
      if (heading.template === '__header_contact__') {
        inContactSection = true;
        currentSec = null;
        return;
      }
      inContactSection = false;
      const existing = rawSections.find(s =>
        s.template === heading.template && s.title === heading.title
      );
      if (existing) {
        currentSec = existing;
      } else {
        currentSec = { template: heading.template, title: heading.title, lines: [] };
        rawSections.push(currentSec);
      }
    } else if (inContactSection || !currentSec) {
      headerLines.push(l);
    } else {
      currentSec.lines.push(l);
    }
  });

  // Fallback if zero headings were matched at all
  if (rawSections.length === 0 && headerLines.length > 4) {
    rawSections.push({ template: 'bullets', title: 'EXPERIENCE & HIGHLIGHTS', lines: headerLines.splice(4) });
  }

  // Extract Header & Contact Info
  const header = {
    name: '',
    location: '',
    phone: '',
    email: '',
    linkedin: '',
    github: '',
    website: '',
    separator: ' • '
  };

  const EMAIL_RX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
  const LINKEDIN_RX = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[^\s|•,;]+/i;
  const GITHUB_RX = /(?:https?:\/\/)?(?:www\.)?github\.com\/[^\s|•,;]+/i;
  const URL_RX = /(?:(?:https?:\/\/|www\.)[^\s|•,;]+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:vercel\.app|netlify\.app|github\.io|pages\.dev|dev|io|me|app|co|org|net|com|ph)(?:\/[^\s|•,;]*)?)/i;
  const PHONE_RX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?){2,3}\d{3,4}/;

  const nonContactCandidates = [];
  headerLines.forEach((l, idx) => {
    const parts = l.cleanText.split(/\s*[•|\t]\s*/).map(s => s.trim()).filter(Boolean);
    let lineHadContact = false;
    parts.forEach(tok => {
      let rem = tok.replace(/^[\[\]]+|[\[\]]+$/g, '').trim();
      const em = rem.match(EMAIL_RX);
      if (em && !header.email) { header.email = em[0]; rem = rem.replace(em[0], '').trim(); lineHadContact = true; }
      const li = rem.match(LINKEDIN_RX);
      if (li && !header.linkedin) { header.linkedin = li[0]; rem = rem.replace(li[0], '').trim(); lineHadContact = true; }
      const gh = rem.match(GITHUB_RX);
      if (gh && !header.github) { header.github = gh[0]; rem = rem.replace(gh[0], '').trim(); lineHadContact = true; }
      const wb = rem.match(URL_RX);
      if (wb && !header.website && !EMAIL_RX.test(wb[0])) { header.website = wb[0]; rem = rem.replace(wb[0], '').trim(); lineHadContact = true; }
      const ph = rem.match(PHONE_RX);
      if (ph && ph[0].replace(/\D/g, '').length >= 7 && !header.phone) {
        header.phone = ph[0].trim();
        rem = rem.replace(ph[0], '').trim();
        lineHadContact = true;
      }
      rem = rem.replace(/^[\[\],;\-–—/\s]+|[\[\],;\-–—/\s]+$/g, '').trim();
      if (!rem) return;
      if ((lineHadContact || idx > 0) && !header.location && rem.length <= 45 && (/,/.test(rem) || /\b(?:remote|city|street|ave|rd|ph|usa|uk)\b/i.test(rem) || lineHadContact)) {
        header.location = rem;
      } else {
        nonContactCandidates.push({ text: rem, fontSize: l.fontSize, isBold: l.isBold, idx });
      }
    });
  });

  if (nonContactCandidates.length > 0) {
    const bestName = nonContactCandidates.slice().sort((a, b) => (b.fontSize - a.fontSize) || (a.idx - b.idx))[0];
    header.name = bestName.text;
    if (!header.location) {
      const locCand = nonContactCandidates.find(c => c !== bestName && /,/.test(c.text) && c.text.length <= 45);
      if (locCand) header.location = locCand.text;
    }
  }

  const splitEntryPair = (text) => {
    if (text.includes('\t')) {
      const [l, ...rest] = text.split('\t').map(s => s.trim()).filter(Boolean);
      return [l || '', rest.join(' ')];
    }
    const dm = text.match(DATE_RANGE_RX);
    if (dm && dm.index > 2) {
      const left = text.slice(0, dm.index).replace(/[\s|,\-–—]+$/, '').trim();
      const right = text.slice(dm.index).trim();
      if (left) return [left, right];
    }
    if (/\s+\|\s+/.test(text)) {
      const parts = text.split(/\s+\|\s+/);
      if (parts.length === 2) return [parts[0].trim(), parts[1].trim()];
    }
    return [text, ''];
  };

  const sections = rawSections.map((sec, sIdx) => {
    const id = uid(`scan-sec-${sIdx}`);
    if (sec.template === 'summary') {
      return {
        id,
        template: 'summary',
        title: sec.title,
        visible: true,
        columns: 1,
        summaryText: sec.lines.map(l => l.cleanText).join(' ')
      };
    }

    const appendWrappedText = (prev, next) => (!prev ? next : (/-$/.test(prev) ? `${prev}${next}` : `${prev} ${next}`));

    if (sec.template === 'skills' || sec.template === 'certifications') {
      const skillsList = [];
      const colonLimit = sec.template === 'certifications' ? 88 : 48;
      sec.lines.forEach((l, i) => {
        const t = l.cleanText.replace(/\t/g, ': ').trim();
        const colonIdx = t.indexOf(':');
        const hasColonSplit = colonIdx > 0 && colonIdx <= colonLimit && !/[.!?]/.test(t.slice(0, colonIdx));
        const hasDashSplit = !hasColonSplit && sec.template === 'certifications' && /\s+[—–]\s+/.test(t);

        if (hasColonSplit) {
          skillsList.push({
            id: uid(`sk-${i}`),
            category: t.slice(0, colonIdx).trim(),
            items: t.slice(colonIdx + 1).trim()
          });
        } else if (hasDashSplit) {
          const parts = t.split(/\s+[—–]\s+/);
          skillsList.push({
            id: uid(`sk-${i}`),
            category: parts[0].trim(),
            items: parts.slice(1).join(' — ').trim()
          });
        } else if (!l.isBullet && !l.hasTab && !l.isBold && skillsList.length > 0) {
          const prevRow = skillsList[skillsList.length - 1];
          prevRow.items = appendWrappedText(prevRow.items, t);
        } else {
          skillsList.push({
            id: uid(`sk-${i}`),
            category: '',
            items: t
          });
        }
      });
      return {
        id,
        template: sec.template,
        title: sec.title,
        visible: true,
        columns: 1,
        skillsList: skillsList.length ? skillsList : [{ id: uid('sk'), category: '', items: '' }]
      };
    }

    if (sec.template === 'bullets') {
      const mergedBullets = [];
      sec.lines.forEach(l => {
        const t = l.cleanText;
        if (!l.isBullet && !l.hasTab && !l.isBold && mergedBullets.length > 0) {
          const prev = mergedBullets[mergedBullets.length - 1];
          if (!/[.!?]$/.test(prev) || /^[a-z(,0-9%]/.test(t)) {
            mergedBullets[mergedBullets.length - 1] = appendWrappedText(prev, t);
            return;
          }
        }
        mergedBullets.push(t);
      });
      return {
        id,
        template: 'bullets',
        title: sec.title,
        visible: true,
        columns: 1,
        bullets: mergedBullets
      };
    }

    // education, experience, project
    const entries = [];
    let cur = null;
    const xVals = sec.lines.map(l => l.xLeft).filter(x => typeof x === 'number' && x > 0);
    const secBaseX = xVals.length ? Math.min(...xVals) : null;

    const looksLikeBulletSentence = (lineObj) => {
      const t = lineObj.cleanText;
      if (lineObj.hasTab || DATE_RANGE_RX.test(t) || /\s\|\s/.test(t)) return false;
      const isIndented = secBaseX !== null && typeof lineObj.xLeft === 'number' && lineObj.xLeft >= secBaseX + 8;
      const firstWord = (t.split(/\s+/)[0] || '').replace(/[^a-zA-Z-]/g, '').toLowerCase();
      const startsActionVerb = ACTION_VERBS.has(firstWord);
      if (isIndented && !lineObj.isBold && (t.length >= 28 || startsActionVerb)) return true;
      if (!lineObj.isBold && startsActionVerb && t.length >= 36) return true;
      return false;
    };

    sec.lines.forEach(l => {
      const t = l.cleanText;
      if (l.isBullet) {
        if (!cur) {
          cur = { id: uid('en'), primaryLeft: '', primaryRight: '', secondaryLeft: '', secondaryRight: '', bullets: [] };
          entries.push(cur);
        }
        cur.bullets.push(t);
        return;
      }

      // Check wrapped continuation of previous bullet
      if (cur && cur.bullets.length > 0 && !l.hasTab && !l.isBold && !DATE_RANGE_RX.test(t)) {
        const prevBullet = cur.bullets[cur.bullets.length - 1];
        if (!/[.!?]$/.test(prevBullet) || /^[a-z(,0-9%]/.test(t)) {
          cur.bullets[cur.bullets.length - 1] = /-$/.test(prevBullet) ? `${prevBullet}${t}` : `${prevBullet} ${t}`;
          return;
        }
      }

      // If previous entry already has header+subtitle (or bullets) and this line looks like a bullet whose dot glyph was omitted by PDF, attach as a bullet
      if (cur && (cur.bullets.length > 0 || cur.secondaryLeft || cur.secondaryRight) && looksLikeBulletSentence(l)) {
        cur.bullets.push(t);
        return;
      }

      const [left, right] = splitEntryPair(t);
      if (!cur || cur.bullets.length > 0 || (cur.secondaryLeft || cur.secondaryRight)) {
        cur = { id: uid('en'), primaryLeft: left, primaryRight: right, secondaryLeft: '', secondaryRight: '', bullets: [] };
        entries.push(cur);
      } else {
        cur.secondaryLeft = left;
        cur.secondaryRight = right;
      }
    });

    return {
      id,
      template: sec.template,
      title: sec.title,
      visible: true,
      entries: entries.length ? entries : [{ id: uid('en'), primaryLeft: '', primaryRight: '', secondaryLeft: '', secondaryRight: '', bullets: [] }]
    };
  });

  return {
    header,
    styles: clone(appState.resumeData?.styles || DEFAULT_STYLES),
    sections
  };
}

export async function processResumeScanFile(file) {
  const ext = (file.name || '').split('.').pop().toLowerCase();
  const summaryEl = document.getElementById('resume-scan-summary');
  const headlineEl = document.getElementById('resume-scan-headline');
  const metricsEl = document.getElementById('resume-scan-metrics');
  const rawPreviewEl = document.getElementById('resume-scan-raw-preview');

  pendingScannedResume = null;
  if (summaryEl) summaryEl.classList.add('hidden');
  setScanStatus(`Scanning "${file.name}" locally...`);

  try {
    let lines = [];
    if (ext === 'pdf' || file.type === 'application/pdf') {
      const buf = await file.arrayBuffer();
      lines = await extractLinesFromPdf(buf);
    } else if (ext === 'docx' || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      const buf = await file.arrayBuffer();
      lines = await extractLinesFromDocx(buf);
    } else if (ext === 'txt' || ext === 'md' || (file.type || '').startsWith('text/')) {
      const txt = await file.text();
      lines = extractLinesFromTxt(txt);
    } else {
      setScanStatus('Unsupported file format. Please upload a .pdf, .docx, .txt, or .md resume.', true);
      return;
    }

    const totalChars = lines.reduce((acc, l) => acc + l.text.length, 0);
    if (totalChars < 40) {
      setScanStatus('No selectable text found (this looks like a scanned image PDF). Use Step 01 AI Prompt below with ChatGPT/Claude/Gemini to extract it.', true);
      return;
    }

    const parsed = parseResumeLinesToData(lines);
    const validated = validateAndMigrateResumeData(parsed);
    if (!validated.ok) {
      setScanStatus(`Could not map resume structure: ${validated.error}`, true);
      return;
    }

    pendingScannedResume = validated.data;
    const secCount = validated.data.sections.length;
    const entryCount = validated.data.sections.reduce((acc, s) =>
      acc + (s.entries?.length || s.skillsList?.length || s.bullets?.length || 0), 0
    );
    setScanStatus(`Parsed ${file.name} locally ($0 cost). Review summary below and click Apply.`);
    if (headlineEl) headlineEl.textContent = validated.data.header.name || 'Resume Ready to Apply';
    if (metricsEl) metricsEl.textContent = `${secCount} SECTIONS • ${entryCount} ITEMS DETECTED`;
    if (rawPreviewEl) rawPreviewEl.textContent = lines.map(l => `${l.isBullet ? '• ' : ''}${l.text}`).join('\n');
    if (summaryEl) summaryEl.classList.remove('hidden');
  } catch (err) {
    setScanStatus(err?.message || 'Failed to parse file. Try Step 01 AI Extractor below.', true);
  }
}

export function applyScannedResume() {
  if (!pendingScannedResume) return;
  const res = applyImportedJsonObject(pendingScannedResume);
  if (!res.ok) {
    setScanStatus(res.error || 'Could not apply scanned resume.', true);
    return;
  }
  pendingScannedResume = null;
  closeJsonAiModal();
  showToast('Applied scanned resume (Ctrl+Z to undo)', true);
}

export function closeJsonAiModal() {
  document.getElementById('json-ai-modal')?.classList.add('hidden');
}


export function copyAiExtractionPrompt() {
  copyTextFallback(AI_EXTRACTION_PROMPT).then(() => {
    showToast('Copied AI extraction prompt to clipboard');
  });
}

export function copyCurrentJsonToClipboard() {
  const leanCopy = clone(appState.resumeData);
  if (leanCopy.photo && leanCopy.photo.dataUrl) {
    leanCopy.photo.dataUrl = '[OMITTED_IN_AI_COPY]';
  }
  copyTextFallback(JSON.stringify(leanCopy, null, 2)).then(() => {
    showToast('Copied current resume JSON to clipboard');
  });
}

export function stripJsonCodeFences(raw) {
  let s = String(raw || '').trim();
  const fenceMatch = s.match(/^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n?```$/i);
  if (fenceMatch) s = fenceMatch[1].trim();
  return s;
}

export function applyImportedJsonObject(parsed) {
  const validated = validateAndMigrateResumeData(parsed);
  if (!validated.ok) {
    return { ok: false, error: validated.error };
  }
  pushUndoSnapshot();
  const prevPhoto = clone(appHooks.getNormalizedPhoto());
  const omittedInAiCopy = parsed?.photo?.dataUrl === '[OMITTED_IN_AI_COPY]';
  const missingPhotoObj = !Object.prototype.hasOwnProperty.call(parsed || {}, 'photo');
  if (missingPhotoObj && prevPhoto.dataUrl) {
    validated.data.photo = prevPhoto;
  } else if (omittedInAiCopy && prevPhoto.dataUrl) {
    validated.data.photo.dataUrl = prevPhoto.dataUrl;
    validated.data.photo.acknowledged = prevPhoto.acknowledged || validated.data.photo.acknowledged;
    validated.data.photo.enabled = Boolean(validated.data.photo.acknowledged && (parsed.photo?.enabled ?? prevPhoto.enabled));
  }
  appState.resumeData = validated.data;
  appState.enabledLinkChips.clear();
  appState.collapsedEntries.clear();
  appState.initializedCollapse = false;
  initDefaultCollapsedEntries();
  appHooks.ensureValidActiveStep();
  saveState();
  appHooks.applyStyles();
  appHooks.renderPreview();
  appHooks.renderEditor();
  return { ok: true };
}

export function importJSONFromText() {
  const pasteBox = document.getElementById('json-paste-input');
  const errBox = document.getElementById('json-import-error');
  const raw = stripJsonCodeFences(pasteBox?.value || '');
  const showErr = (msg) => {
    if (errBox) {
      errBox.textContent = msg;
      errBox.classList.remove('hidden');
    } else {
      showToast(msg);
    }
  };

  if (!raw) {
    showErr('Paste JSON output first.');
    return;
  }

  try {
    const parsed = JSON.parse(raw);
    const res = applyImportedJsonObject(parsed);
    if (res.ok) {
      closeJsonAiModal();
      showToast('Loaded resume from JSON', true);
    } else {
      showErr(`Invalid resume JSON: ${res.error}`);
    }
  } catch (err) {
    showErr('Could not parse JSON. Make sure you copied the full { ... } object.');
  }
}


export function importJSON(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const errBox = document.getElementById('json-import-error');
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(stripJsonCodeFences(e.target.result));
      const res = applyImportedJsonObject(parsed);
      if (res.ok) {
        closeJsonAiModal();
        showToast('Loaded & validated resume JSON', true);
      } else {
        if (errBox) {
          errBox.textContent = `Invalid JSON: ${res.error}`;
          errBox.classList.remove('hidden');
        }
        showToast(`Invalid JSON: ${res.error}`);
      }
    } catch (err) {
      if (errBox) {
        errBox.textContent = 'Error reading JSON file.';
        errBox.classList.remove('hidden');
      }
      showToast('Error reading JSON file');
    }
    event.target.value = '';
  };
  reader.readAsText(file);
}


