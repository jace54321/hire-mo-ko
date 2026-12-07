// Core DOM, text formatting, clipboard, and toast utilities

let uidCounter = 0;
export function uid(prefix = 'id') {
  uidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${uidCounter}`;
}

export function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function escapeHTML(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeHref(raw) {
  const s = (raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s) || /^mailto:/i.test(s) || /^tel:/i.test(s)) return s;
  return 'https://' + s;
}

export function formatInlineText(str) {
  let safe = escapeHTML(str || '');
  safe = safe.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, text, url) => {
    const cleanUrl = url.replace(/&amp;/g, '&').trim();
    if (/^javascript:/i.test(cleanUrl)) return text;
    const href = escapeHTML(normalizeHref(cleanUrl));
    return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="resume-link" style="text-decoration:underline;text-underline-offset:1.5pt">${text}</a>`;
  });
  safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  safe = safe.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return safe;
}

export function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}


export function copyTextFallback(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
  }
  return legacyCopy(text);
}

export function legacyCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (e) {}
  document.body.removeChild(ta);
  return Promise.resolve();
}


let toastTimer = null;
let undoAvailableChecker = () => false;

export function registerUndoChecker(fn) {
  if (typeof fn === 'function') undoAvailableChecker = fn;
}

export function showToast(msg, withUndo = false) {
  const banner = document.getElementById('toast-banner');
  const text = document.getElementById('toast-message');
  const undoBtn = document.getElementById('toast-undo-btn');
  if (!banner || !text) return;
  text.textContent = msg;
  if (undoBtn) undoBtn.classList.toggle('hidden', !withUndo || !undoAvailableChecker());
  banner.classList.remove('translate-y-20', 'opacity-0');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    banner.classList.add('translate-y-20', 'opacity-0');
  }, withUndo ? 4500 : 2800);
}

