'use strict';

const { Plugin, PluginSettingTab, Setting, Notice, loadPdfJs, normalizePath } = require('obsidian');

const DEFAULT_SETTINGS = {
  readingFolder: '阅读文件',
  autoCreateOnPdfOpen: true,
  reuseNotePane: true,
  singlePdfPane: true,
  onlyWhenPdfPlusAutoEnabled: true,
  notifyOnCreate: true
};

const LIGATURE_MAP = {
  '\uFB00': 'ff', '\uFB01': 'fi', '\uFB02': 'fl', '\uFB03': 'ffi', '\uFB04': 'ffl', '\uFB05': 'ft', '\uFB06': 'st'
};

function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\uFB00-\uFB06]/g, (ch) => LIGATURE_MAP[ch] || ch)
    .replace(/[\u00AD\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeKey(value) {
  return cleanText(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

const JOURNAL_NAME_PATTERNS = [
  /^(the\s+)?(international\s+)?journal\s+of\b/i,
  /^(international\s+)?journal\b/i,
  /^proceedings\s+of\b/i,
  /^proc\.?\s*r\.?\s*soc\.?\b/i,
  /^transactions\s+(of|on)\b/i,
  /^annals\s+of\b/i,
  /^bulletin\s+(of|de)\b/i,
  /^computer\s+methods\s+in\b/i,
  /^comput(?:er|\.)?\s+methods\b/i,
  /^computer\s+physics\s+communications\b/i,
  /^engineering\s+analysis\s+with\b/i,
  /^applied\s+ocean\s+research\b/i,
  /^ocean\s+engineering\b/i,
  /^marine\s+structures\b/i,
  /^journal\s+of\b/i,
  /^royal\s+society\b/i,
  /^royalsocietypublishing\b/i,
  /^arxiv\b/i,
  /^letters\s+in\b/i,
  /^communications\s+in\b/i
];

const KNOWN_JOURNALS = new Set([
  'journal of sound and vibration',
  'engineering analysis with boundary elements',
  'computer methods in applied mechanics and engineering',
  'computer physics communications',
  'applied ocean research',
  'ocean engineering',
  'marine structures',
  'journal of fluids and structures',
  'journal of computational physics',
  'proceedings of the royal society a',
  'proceedings of the royal society a mathematical physical and engineering sciences',
  'royal society open science',
  'journal of offshore mechanics and arctic engineering',
  'applied mathematical modelling',
  'computers structures',
  'computers and structures',
  'international journal for numerical methods in engineering',
  'international journal for numerical methods in fluids',
  'nonlinear dynamics',
  'mechanical systems and signal processing',
  'journal of marine science and engineering',
  'ships and offshore structures',
  'journal of marine science and technology',
  'coastal engineering',
  'applied sciences',
  'energies',
  'journal of hydrodynamics',
  'china ocean engineering',
  'journal of ship research',
  'ship technology research',
  'marine technology',
  'journal of vibration and acoustics',
  'structural and multidisciplinary optimization',
  'advances in engineering software',
  'engineering structures',
  'thin walled structures',
  'composite structures',
  'applied energy',
  'renewable energy',
  'energy',
  'journal of wind engineering and industrial aerodynamics',
  'international journal of offshore and polar engineering',
  'journal of waterway port coastal and ocean engineering'
].map(normalizeKey));

const JUNK_PATTERNS = [
  /^contents lists available\b/i,
  /journal homepage/i,
  /journalhomepage/i,
  /\bwww\./i,
  /^https?:\/\//i,
  /doi\s*[:.]?\s*10\./i,
  /\bdoi\.org\//i,
  /^received\b/i,
  /^accepted\b/i,
  /^available online\b/i,
  /^published\b/i,
  /^article history$/i,
  /^keywords?\b/i,
  /^abstract$/i,
  /^a\s*r\s*t\s*i\s*c\s*l\s*e\s*(i\s*n\s*f\s*o|h\s*i\s*s\s*t\s*o\s*r\s*y)?$/i,
  /^research$/i,
  /^original article$/i,
  /^research article$/i,
  /^review article$/i,
  /^short communication$/i,
  /^technical note$/i,
  /^open access$/i,
  /^check for updates$/i,
  /^cite this article\b/i,
  /^program summary$/i,
  /^article info$/i,
  /^sciencedirect$/i,
  /royalsocietypublishing/i,
  /\.org\/journal/i,
  /^microsoft\s+word\b/i,
  /^untitled\b/i
];

function buildHints(info) {
  const hints = [];
  const subject = cleanText(info && info.Subject);
  if (subject && !/doi|https?:|www\./i.test(subject)) {
    const first = subject.split(/[,;]/)[0].trim();
    if (first.length >= 5 && first.length <= 120) hints.push(first);
  }
  return hints;
}

function isJournalName(text, hints) {
  const cleaned = cleanText(text);
  if (!cleaned) return false;
  if (JOURNAL_NAME_PATTERNS.some((re) => re.test(cleaned))) return true;
  const key = normalizeKey(cleaned);
  if (KNOWN_JOURNALS.has(key)) return true;
  for (const hint of hints || []) {
    const hintKey = normalizeKey(hint);
    if (hintKey.length < 5) continue;
    if (key === hintKey) return true;
    if (key.startsWith(hintKey) && key.length - hintKey.length <= 40) return true;
    if (hintKey.startsWith(key) && key.length >= 12) return true;
  }
  return false;
}

function isJunkFragment(text) {
  return JUNK_PATTERNS.some((re) => re.test(text));
}

function looksLikeTitle(text, hints) {
  const t = cleanText(text);
  if (!t) return false;
  if (t.length < 6 || t.length > 400) return false;
  if (!/\p{L}/u.test(t)) return false;
  const words = t.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  if (words.length < 2) return false;
  if (t.length < 10 && words.length < 3) return false;
  if (isJunkFragment(t)) return false;
  if (/\.(pdf|docx?|pptx?|tex|dvi|indd|epub)$/i.test(t)) return false;
  if (isJournalName(t, hints)) return false;
  if (/\bvol\.?\s*\d+/i.test(t) && /\bpp?\.?\s*\d+/i.test(t)) return false;
  if (/\bdoi\b/i.test(t)) return false;
  if (/\b(?:received|accepted|available online)\b\s*:?\s*\d/i.test(t)) return false;
  return true;
}

function validateMetadataTitle(raw, hints) {
  const t = cleanText(raw);
  if (!looksLikeTitle(t, hints)) return null;
  if (t.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length < 2) return null;
  return t;
}

function joinBlockLines(lines) {
  let out = '';
  for (const line of lines) {
    const t = cleanText(line.text);
    if (!t) continue;
    if (!out) {
      out = t;
      continue;
    }
    if (/[-–—/]$/.test(out) && /^[a-zà-ÿ]/.test(t)) out += t;
    else out += ' ' + t;
  }
  return cleanText(out);
}

function buildFragments(items) {
  const raw = [];
  for (const item of items || []) {
    if (!item || typeof item.str !== 'string') continue;
    const text = cleanText(item.str);
    if (!text) continue;
    const tr = item.transform || [];
    const a = Number(tr[0]) || 0;
    const b = Number(tr[1]) || 0;
    const c = Number(tr[2]) || 0;
    const d = Number(tr[3]) || 0;
    if (Math.abs(a) < 1e-6) continue;
    if (Math.abs(b) > Math.abs(a) * 0.5) continue;
    const fs = (Number(item.height) > 0 ? Number(item.height) : Math.hypot(c, d)) || 1;
    const x = Number(tr[4]) || 0;
    const y = Number(tr[5]) || 0;
    const width = Number(item.width) > 0 ? Number(item.width) : text.length * fs * 0.5;
    raw.push({ text, fs, x, y, end: x + width });
  }
  if (!raw.length) return [];

  raw.sort((p, q) => q.y - p.y || p.x - q.x);
  const lines = [];
  for (const it of raw) {
    let line = null;
    for (let i = lines.length - 1; i >= 0 && i >= lines.length - 8; i--) {
      const cand = lines[i];
      if (Math.abs(cand.y - it.y) <= Math.max(2, Math.min(cand.fs, it.fs) * 0.35)) {
        line = cand;
        break;
      }
    }
    if (!line) {
      line = { y: it.y, fs: it.fs, items: [] };
      lines.push(line);
    }
    line.items.push(it);
    if (it.fs > line.fs) line.fs = it.fs;
  }

  const fragments = [];
  const finish = (cur) => {
    let text = '';
    let prev = null;
    for (const it of cur.items) {
      if (prev) {
        const gap = it.x - prev.end;
        if (gap > Math.max(0.18 * Math.max(prev.fs, it.fs), 0.5) && !/\s$/.test(text) && !/^\s/.test(it.text)) {
          text += ' ';
        }
      }
      text += it.text;
      prev = it;
    }
    return { text: cleanText(text), fs: cur.fs, x: cur.x, y: cur.y, end: cur.end };
  };
  for (const line of lines) {
    line.items.sort((p, q) => p.x - q.x);
    let cur = null;
    for (const it of line.items) {
      if (!cur) {
        cur = { fs: it.fs, x: it.x, end: it.end, items: [it] };
        continue;
      }
      const gap = it.x - cur.end;
      if (gap > Math.max(10, 0.9 * Math.max(cur.fs, it.fs))) {
        fragments.push(finish(cur));
        cur = { fs: it.fs, x: it.x, end: it.end, items: [it] };
      } else {
        cur.items.push(it);
        cur.fs = Math.max(cur.fs, it.fs);
        cur.end = Math.max(cur.end, it.end);
      }
    }
    if (cur) fragments.push(finish(cur));
  }
  return fragments.filter((f) => f.text);
}

function extractPageTitle(items, pageHeight, hints) {
  const fragments = buildFragments(items);
  if (!fragments.length) return null;
  const maxY = Math.max(...fragments.map((f) => f.y));
  const pageH = Number(pageHeight) > 0 ? Number(pageHeight) : maxY + 50;

  const usable = fragments.filter((f) => {
    if (f.y < pageH * 0.12) return false;
    if (!/\p{L}/u.test(f.text)) return false;
    if (f.text.length < 2) return false;
    if (isJunkFragment(f.text)) return false;
    if (isJournalName(f.text, hints)) return false;
    return true;
  });
  if (!usable.length) return null;

  const maxFs = Math.max(...usable.map((f) => f.fs));
  const tiers = [...new Set(usable.map((f) => Math.round(f.fs * 10) / 10))]
    .sort((a, b) => b - a)
    .filter((fs) => fs >= Math.max(5, maxFs * 0.6) && fs <= 60);

  for (const tierFs of tiers) {
    const lines = usable
      .filter((f) => Math.abs(f.fs - tierFs) <= Math.max(0.8, tierFs * 0.06))
      .slice()
      .sort((p, q) => q.y - p.y || p.x - q.x);
    if (!lines.length) continue;

    const blocks = [];
    let cur = null;
    for (const line of lines) {
      if (!cur) {
        cur = { lines: [line], anchorX: line.x, lastY: line.y };
        continue;
      }
      const gap = cur.lastY - line.y;
      const xDiff = Math.abs(line.x - cur.anchorX);
      if (gap > tierFs * 2.2 || gap < -1 || xDiff > Math.max(80, tierFs * 6)) {
        blocks.push(cur);
        cur = { lines: [line], anchorX: line.x, lastY: line.y };
      } else {
        cur.lines.push(line);
        cur.lastY = line.y;
      }
    }
    if (cur) blocks.push(cur);

    const candidates = [];
    for (const block of blocks) {
      const text = joinBlockLines(block.lines);
      if (!looksLikeTitle(text, hints)) continue;
      const words = text.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length;
      candidates.push({ text, words, y: block.lines[0].y, len: text.length });
    }
    if (candidates.length) {
      candidates.sort((a, b) => b.words - a.words || b.len - a.len || a.y - b.y);
      const best = candidates[0];
      if (best.words >= 2) return best.text;
    }
  }
  return null;
}

function pickTitle({ info, items, pageHeight, filename }) {
  const hints = buildHints(info);
  const metaTitle = validateMetadataTitle(info && (info.Title || info.title), hints);
  if (metaTitle) return { title: metaTitle, source: 'metadata' };
  const pageTitle = extractPageTitle(items, pageHeight, hints);
  if (pageTitle) return { title: pageTitle, source: 'page' };
  const base = typeof filename === 'string' ? filename.replace(/\.[^.]+$/, '') : '';
  const fallback = cleanText(base.replace(/[_\-.]+/g, ' '));
  return { title: fallback || 'Untitled', source: 'filename' };
}


function cleanFolderPath(value) {
  let p = String(value || '').trim().replace(/\\/g, '/');
  p = p.replace(/^\/+|\/+$/g, '').replace(/\/+/g, '/');
  if (p === '.' || p === '/') return '';
  return p;
}

function joinPath(folder, name) {
  const base = cleanFolderPath(folder);
  return base ? `${base}/${name}` : name;
}

function vaultDirname(p) {
  const s = String(p || '');
  const i = s.lastIndexOf('/');
  return i > 0 ? s.slice(0, i) : '';
}

const FILENAME_REPLACEMENTS = {
  '<': '＜', '>': '＞', ':': '：', '"': '”', '/': '／', '\\': '＼',
  '|': '｜', '?': '？', '*': '＊', '#': '＃', '^': '＾', '[': '［', ']': '］'
};

function utf8Length(str) {
  try {
    return new TextEncoder().encode(str).length;
  } catch (e) {
    return unescape(encodeURIComponent(str)).length;
  }
}

function truncateFilename(name, maxChars, maxBytes) {
  let chars = Array.from(name);
  let out = '';
  for (const ch of chars) {
    if (out.length + ch.length > maxChars) break;
    if (utf8Length(out + ch) > maxBytes) break;
    out += ch;
  }
  return out;
}

function sanitizeFilename(rawTitle) {
  let s = cleanText(rawTitle);
  s = s.replace(/[<>:"/\\|?*#^\[\]]/g, (ch) => FILENAME_REPLACEMENTS[ch] || '');
  s = s.replace(/[\u0000-\u001F\u007F]/g, '');
  s = s.replace(/\s+/g, ' ').trim();
  s = s.replace(/^\.+/, '').replace(/[. ]+$/, '');
  s = truncateFilename(s, 180, 240).replace(/[. ]+$/, '').trim();
  if (!s) s = 'Untitled';
  return s;
}

function yamlScalar(value) {
  const s = String(value);
  const plain = /^[^\s:#'"\[\]{},&*!?|>@`%]+(?:\s+[^\s:#'"\[\]{},&*!?|>@`%]+)*$/;
  if (plain.test(s) && !/^\s|\s$/.test(s)) return s;
  return JSON.stringify(s);
}

function normalizeTargetPath(value) {
  let p = String(value || '').trim().replace(/\\/g, '/');
  p = p.replace(/^vault:\/?/i, '');
  p = p.replace(/^\/+/, '');
  try { p = decodeURIComponent(p); } catch (e) { /* keep as is */ }
  return normalizePath(p);
}



/* -------------------------------------------------------------------------- */
/* Plugin                                                                     */
/* -------------------------------------------------------------------------- */

class PdfPlusReadingNotesPlugin extends Plugin {
  async onload() {
    await this.loadSettings();
    this.handlingPdfPaths = new Set();
    this.focusGuard = false;
    this.noteLeaf = null;
    this.pdfLeaf = null;

    this.addSettingTab(new PdfPlusReadingNotesSettingTab(this.app, this));

    this.addCommand({
      id: 'create-open-reading-note',
      name: '为当前 PDF 创建或打开阅读笔记',
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!this.isPdfFile(file)) return false;
        if (!checking) void this.openReadingNoteForActivePdf();
        return true;
      }
    });

    this.registerEvent(this.app.workspace.on('active-leaf-change', () => {
      void this.handleActiveLeafChange();
    }));

    this.app.workspace.onLayoutReady(() => {
      void this.handleActiveLeafChange();
    });
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    this.settings.readingFolder = cleanFolderPath(this.settings.readingFolder);
    this.settings.autoCreateOnPdfOpen = this.settings.autoCreateOnPdfOpen !== false;
    this.settings.reuseNotePane = this.settings.reuseNotePane !== false;
    this.settings.singlePdfPane = this.settings.singlePdfPane !== false;
    this.settings.onlyWhenPdfPlusAutoEnabled = this.settings.onlyWhenPdfPlusAutoEnabled !== false;
    this.settings.notifyOnCreate = this.settings.notifyOnCreate !== false;
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  isPdfFile(file) {
    return !!file && typeof file.path === 'string' && typeof file.extension === 'string' &&
      !Array.isArray(file.children) && file.extension.toLowerCase() === 'pdf';
  }

  isMarkdownFile(file) {
    return !!file && typeof file.path === 'string' && typeof file.extension === 'string' &&
      !Array.isArray(file.children) && file.extension.toLowerCase() === 'md';
  }

  async ensureVaultFolder(folderPath) {
    const folder = cleanFolderPath(folderPath);
    if (!folder) return;
    if (this.app.vault.getAbstractFileByPath(folder)) return;
    const parts = folder.split('/');
    let current = '';
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      if (!this.app.vault.getAbstractFileByPath(current)) {
        try {
          await this.app.vault.createFolder(current);
        } catch (err) {
          if (!this.app.vault.getAbstractFileByPath(current)) throw err;
        }
      }
    }
  }

  async readPdfInfo(file) {
    const raw = await this.app.vault.readBinary(file);
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
    return this.readPdfInfoFromBytes(bytes);
  }

  async readPdfInfoFromBytes(bytes) {
    const data = (bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).slice();
    const pdfjs = await loadPdfJs();
    const loadingTask = pdfjs.getDocument({
      data,
      cMapUrl: '/lib/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/lib/pdfjs/standard_fonts/',
      wasmUrl: '/lib/pdfjs/wasm/',
      isEvalSupported: false,
      verbosity: 0
    });
    let doc = null;
    try {
      doc = await loadingTask.promise;
      let info = {};
      try {
        const meta = await doc.getMetadata();
        info = (meta && meta.info) || {};
      } catch (err) {
        info = {};
      }
      const page = await doc.getPage(1);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      return {
        info,
        items: textContent.items || [],
        pageHeight: viewport.height,
        pageWidth: viewport.width
      };
    } finally {
      try {
        if (doc) await doc.destroy();
        else if (loadingTask && loadingTask.destroy) await loadingTask.destroy();
      } catch (err) { /* ignore */ }
    }
  }

  async getPdfPlusSettings() {
    try {
      const plugin = this.app.plugins && this.app.plugins.plugins && this.app.plugins.plugins['pdf-plus'];
      if (plugin && plugin.settings) return plugin.settings;
    } catch (err) { /* ignore */ }
    try {
      const configDir = (this.app.vault && this.app.vault.configDir) || '.obsidian';
      const raw = await this.app.vault.adapter.read(`${configDir}/plugins/pdf-plus/data.json`);
      return JSON.parse(raw);
    } catch (err) {
      return null;
    }
  }

  async isPdfPlusAutoEnabled() {
    const settings = await this.getPdfPlusSettings();
    if (!settings) return false;
    return !!(settings.autoCopy || settings.autoFocus || settings.autoPaste);
  }

  async getNotePdfTarget(file) {
    const cache = this.app.metadataCache.getFileCache(file);
    const fm = cache && cache.frontmatter;
    if (fm) {
      for (const key of ['pdf-source', 'annotation-target', 'pdf']) {
        const value = fm[key];
        if (typeof value === 'string' && value.trim()) return value.trim();
      }
    }
    try {
      const text = await this.app.vault.cachedRead(file);
      const m = /^---\s*\r?\n([\s\S]*?)\r?\n---/.exec(text);
      if (m) {
        const mm = /^(?:pdf-source|annotation-target|pdf)\s*:\s*(.+?)\s*$/mi.exec(m[1]);
        if (mm) {
          let value = mm[1].trim();
          if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            try { value = JSON.parse(value); } catch (e) { value = value.slice(1, -1); }
          }
          if (value) return value;
        }
      }
    } catch (err) { /* ignore */ }
    return null;
  }

  async findReadingNoteForPdf(pdfPath) {
    const folderPath = cleanFolderPath(this.settings.readingFolder);
    const root = folderPath ? this.app.vault.getAbstractFileByPath(folderPath) : null;
    if (!root || !root.children) return null;
    const target = normalizeTargetPath(pdfPath);
    const walk = async (folder) => {
      for (const child of folder.children || []) {
        if (Array.isArray(child.children)) {
          const found = await walk(child);
          if (found) return found;
          continue;
        }
        if (!this.isMarkdownFile(child)) continue;
        const value = await this.getNotePdfTarget(child);
        if (value && normalizeTargetPath(value) === target) return child;
      }
      return null;
    };
    return walk(root);
  }

  chooseUniquePath(folderPath, baseName) {
    const existing = new Set();
    const folder = this.app.vault.getAbstractFileByPath(folderPath);
    if (folder && folder.children) {
      for (const child of folder.children) existing.add(child.name.toLowerCase());
    }
    let name = baseName;
    let counter = 2;
    while (true) {
      const fileName = `${name}.md`;
      const fullPath = joinPath(folderPath, fileName);
      if (!existing.has(fileName.toLowerCase()) && !this.app.vault.getAbstractFileByPath(fullPath)) return normalizePath(fullPath);
      name = `${baseName} (${counter})`;
      counter += 1;
    }
  }

  async ensureReadingNote(pdfFile, { createIfMissing = true } = {}) {
    const existing = await this.findReadingNoteForPdf(pdfFile.path);
    if (existing) return { note: existing, created: false };
    if (!createIfMissing) return null;

    let title = '';
    try {
      const pdfInfo = await this.readPdfInfo(pdfFile);
      const picked = pickTitle({
        info: pdfInfo.info,
        items: pdfInfo.items,
        pageHeight: pdfInfo.pageHeight,
        filename: pdfFile.name
      });
      title = picked && picked.title ? picked.title : '';
    } catch (err) {
      title = '';
    }
    if (!title) title = String(pdfFile.basename || pdfFile.name || '').replace(/\.pdf$/i, '');
    const baseName = sanitizeFilename(title || pdfFile.basename || 'Untitled');
    const folderPath = cleanFolderPath(this.settings.readingFolder);
    await this.ensureVaultFolder(folderPath);
    const notePath = this.chooseUniquePath(folderPath, baseName);
    const content = `---\npdf-source: ${yamlScalar(pdfFile.path)}\n---\n\n`;
    const note = await this.app.vault.create(notePath, content);
    if (this.settings.notifyOnCreate) {
      new Notice(`已创建阅读笔记：${note.basename}`, 4000);
    }
    return { note, created: true };
  }

  isReadingNoteFile(file) {
    if (!this.isMarkdownFile(file)) return false;
    try {
      const cache = this.app.metadataCache.getFileCache(file);
      const fm = cache && cache.frontmatter;
      if (fm && (typeof fm['pdf-source'] === 'string' || typeof fm['annotation-target'] === 'string')) return true;
    } catch (err) { /* ignore */ }
    return false;
  }

  findReusableNoteLeaf() {
    const leaves = this.app.workspace.getLeavesOfType('markdown');
    if (this.noteLeaf && leaves.includes(this.noteLeaf)) return this.noteLeaf;
    for (const leaf of leaves) {
      if (leaf.__pdfPlusReadingNotesOwned) return leaf;
    }
    for (const leaf of leaves) {
      const file = leaf.view && leaf.view.file;
      if (!file) continue;
      const cache = this.app.metadataCache.getFileCache(file);
      const fm = cache && cache.frontmatter;
      if (fm && (typeof fm['pdf-source'] === 'string' || typeof fm['annotation-target'] === 'string')) return leaf;
    }
    return null;
  }

  async openNoteBesidePdf(pdfFile, noteFile, pdfLeaf, focusNote) {
    const leaves = this.app.workspace.getLeavesOfType('markdown');
    let noteLeaf = leaves.find((leaf) => leaf.view && leaf.view.file && leaf.view.file.path === noteFile.path) || null;

    if (!noteLeaf && this.settings.reuseNotePane) {
      noteLeaf = this.findReusableNoteLeaf();
      if (noteLeaf) {
        noteLeaf.__pdfPlusReadingNotesOwned = true;
        this.noteLeaf = noteLeaf;
        if (typeof noteLeaf.openFile === 'function') {
          await noteLeaf.openFile(noteFile, { active: true });
        }
        if (!focusNote && pdfLeaf && typeof this.app.workspace.setActiveLeaf === 'function') {
          this.app.workspace.setActiveLeaf(pdfLeaf, { focus: true });
        }
        return noteLeaf;
      }
    }

    if (noteLeaf) {
      if (this.settings.reuseNotePane) {
        noteLeaf.__pdfPlusReadingNotesOwned = true;
        this.noteLeaf = noteLeaf;
      }
      if (focusNote && typeof this.app.workspace.setActiveLeaf === 'function') {
        this.app.workspace.setActiveLeaf(noteLeaf, { focus: true });
      }
      return noteLeaf;
    }

    if (pdfLeaf && typeof this.app.workspace.createLeafBySplit === 'function') {
      try {
        noteLeaf = this.app.workspace.createLeafBySplit(pdfLeaf, 'vertical');
      } catch (err) {
        noteLeaf = null;
      }
    }
    if (!noteLeaf) {
      try {
        noteLeaf = this.app.workspace.getLeaf('split', 'vertical');
      } catch (err) {
        noteLeaf = this.app.workspace.getLeaf(true);
      }
    }
    if (!noteLeaf) return null;
    if (this.settings.reuseNotePane) {
      noteLeaf.__pdfPlusReadingNotesOwned = true;
      this.noteLeaf = noteLeaf;
    }
    if (typeof noteLeaf.openFile === 'function') {
      await noteLeaf.openFile(noteFile, { active: true });
    }
    if (!focusNote && pdfLeaf && typeof this.app.workspace.setActiveLeaf === 'function') {
      this.app.workspace.setActiveLeaf(pdfLeaf, { focus: true });
    }
    return noteLeaf;
  }
  getPdfLeaves() {
    try {
      return this.app.workspace.getLeavesOfType('pdf')
        .filter((leaf) => leaf.view && leaf.view.file && this.isPdfFile(leaf.view.file));
    } catch (err) {
      return [];
    }
  }

  chooseCanonicalPdfLeaf(activePdfLeaf) {
    const leaves = this.getPdfLeaves();
    if (this.pdfLeaf && leaves.includes(this.pdfLeaf)) return this.pdfLeaf;
    if (leaves.length > 1) {
      let best = leaves[0];
      let bestX = Infinity;
      for (const leaf of leaves) {
        let x = Infinity;
        try {
          const rect = leaf.containerEl && typeof leaf.containerEl.getBoundingClientRect === 'function'
            ? leaf.containerEl.getBoundingClientRect()
            : null;
          if (rect) x = rect.left;
        } catch (err) { /* ignore */ }
        if (x < bestX) {
          bestX = x;
          best = leaf;
        }
      }
      return best;
    }
    return activePdfLeaf;
  }

  async handleActiveLeafChange() {
    if (this.focusGuard) return;
    const activeFile = this.app.workspace.getActiveFile();
    const activeLeaf = this.app.workspace.activeLeaf;

    // Track the reading-note pane when the user clicks it.
    if (activeLeaf && this.isReadingNoteFile(activeFile)) {
      this.noteLeaf = activeLeaf;
      return;
    }
    if (!this.settings.autoCreateOnPdfOpen) return;
    if (!this.isPdfFile(activeFile)) return;
    if (!activeLeaf || !activeLeaf.view || !activeLeaf.view.file || activeLeaf.view.file.path !== activeFile.path) return;

    const activePdfLeaf = activeLeaf;
    const pdfLeaves = this.getPdfLeaves();
    let canonicalPdfLeaf = activePdfLeaf;
    let replacedNoteLeaf = null;
    let extraPdfLeaf = null;

    if (this.settings.singlePdfPane) {
      canonicalPdfLeaf = this.chooseCanonicalPdfLeaf(activePdfLeaf);
      if (canonicalPdfLeaf !== activePdfLeaf) {
        if (this.noteLeaf && activePdfLeaf === this.noteLeaf) {
          replacedNoteLeaf = activePdfLeaf;
        } else {
          extraPdfLeaf = activePdfLeaf;
        }
      }
    } else if (this.noteLeaf && this.noteLeaf === activePdfLeaf) {
      replacedNoteLeaf = activePdfLeaf;
    }

    if (this.settings.onlyWhenPdfPlusAutoEnabled) {
      const enabled = await this.isPdfPlusAutoEnabled();
      if (!enabled) return;
    }
    if (this.handlingPdfPaths.has(activeFile.path)) return;
    this.handlingPdfPaths.add(activeFile.path);
    try {
      const result = await this.ensureReadingNote(activeFile, { createIfMissing: true });
      if (!result) return;

      // The new PDF was opened in a different pane than the canonical PDF pane.
      // Move it into the canonical PDF pane, clean up the extra pane, and keep
      // using the single reading-note pane.
      if (canonicalPdfLeaf !== activePdfLeaf) {
        this.focusGuard = true;
        try {
          try {
            if (canonicalPdfLeaf.view && canonicalPdfLeaf.view.file && canonicalPdfLeaf.view.file.path !== activeFile.path) {
              await canonicalPdfLeaf.openFile(activeFile, { active: true });
            }
          } catch (err) {
            console.warn('[pdf-plus-reading-notes] could not move PDF into canonical pane', err);
          }
          if (extraPdfLeaf) {
            try {
              if (typeof extraPdfLeaf.detach === 'function') extraPdfLeaf.detach();
            } catch (err) { /* ignore */ }
          }
          if (replacedNoteLeaf) {
            try {
              await replacedNoteLeaf.openFile(result.note, { active: true });
              this.noteLeaf = replacedNoteLeaf;
            } catch (err) {
              console.warn('[pdf-plus-reading-notes] could not reopen note in replaced pane', err);
            }
          } else {
            const alreadyOpen = this.app.workspace.getLeavesOfType('markdown')
              .some((leaf) => leaf.view && leaf.view.file && leaf.view.file.path === result.note.path);
            if (!alreadyOpen) {
              await this.openNoteBesidePdf(activeFile, result.note, canonicalPdfLeaf, false);
            } else {
              const reusable = this.findReusableNoteLeaf();
              if (reusable && reusable.view && reusable.view.file && reusable.view.file.path !== result.note.path && typeof reusable.openFile === 'function') {
                await reusable.openFile(result.note, { active: true });
                this.noteLeaf = reusable;
              }
            }
          }
          this.pdfLeaf = canonicalPdfLeaf;
          if (typeof this.app.workspace.setActiveLeaf === 'function') {
            this.app.workspace.setActiveLeaf(canonicalPdfLeaf, { focus: true });
          }
          return;
        } finally {
          setTimeout(() => { this.focusGuard = false; }, 0);
        }
      }

      this.pdfLeaf = canonicalPdfLeaf;
      const alreadyOpen = this.app.workspace.getLeavesOfType('markdown')
        .some((leaf) => leaf.view && leaf.view.file && leaf.view.file.path === result.note.path);
      if (alreadyOpen) return;
      this.focusGuard = true;
      try {
        await this.openNoteBesidePdf(activeFile, result.note, canonicalPdfLeaf, false);
      } finally {
        setTimeout(() => { this.focusGuard = false; }, 0);
      }
    } catch (err) {
      console.error('[pdf-plus-reading-notes] failed to create/open reading note', err);
    } finally {
      this.handlingPdfPaths.delete(activeFile.path);
    }
  }
  async openReadingNoteForActivePdf() {
    const activeFile = this.app.workspace.getActiveFile();
    if (!this.isPdfFile(activeFile)) {
      new Notice('当前没有打开 PDF 文件', 5000);
      return null;
    }
    const result = await this.ensureReadingNote(activeFile, { createIfMissing: true });
    if (!result) return null;
    const pdfLeaf = this.app.workspace.activeLeaf;
    await this.openNoteBesidePdf(activeFile, result.note, pdfLeaf, true);
    return result.note;
  }
}

class PdfPlusReadingNotesSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl('h2', { text: 'PDF++ 阅读笔记' });
    containerEl.createEl('p', {
      cls: 'setting-item-description',
      text: '配合 PDF++ 的 Auto-copy / Auto-focus / Auto-paste 使用：打开 PDF 时自动在指定文件夹创建/查找对应阅读笔记，并把笔记打开在 PDF 旁边，让 PDF++ 自动粘贴的链接进入这篇笔记。'
    });

    new Setting(containerEl)
      .setName('阅读笔记文件夹')
      .setDesc('新创建的阅读笔记会放在这个文件夹（相对仓库根目录）')
      .addText((text) => text
        .setPlaceholder('阅读文件')
        .setValue(this.plugin.settings.readingFolder)
        .onChange(async (value) => {
          this.plugin.settings.readingFolder = cleanFolderPath(value);
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('打开 PDF 时自动创建/打开阅读笔记')
      .setDesc('打开 PDF 时自动查找对应阅读笔记，不存在则在阅读笔记文件夹创建，并打开在 PDF 右侧分屏')
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.autoCreateOnPdfOpen)
        .onChange(async (value) => {
          this.plugin.settings.autoCreateOnPdfOpen = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('复用同一个阅读笔记分屏')
      .setDesc('开启后，打开不同 PDF 时复用同一个 Markdown 分屏显示阅读笔记，不再每次多拆一个窗口；关闭则每次新建分屏')
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.reuseNotePane)
        .onChange(async (value) => {
          this.plugin.settings.reuseNotePane = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('只保留一个 PDF 分屏')
      .setDesc('打开新 PDF 时把它放进同一个 PDF 分屏，并关闭额外拆出来的 PDF 分屏，避免窗口越拆越多；关闭后允许并排打开多个 PDF')
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.singlePdfPane)
        .onChange(async (value) => {
          this.plugin.settings.singlePdfPane = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('仅在 PDF++ 开启自动复制/粘贴时生效')
      .setDesc('检测 PDF++ 的 autoCopy / autoFocus / autoPaste 是否至少开启一个；关闭后每次打开 PDF 都会处理')
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.onlyWhenPdfPlusAutoEnabled)
        .onChange(async (value) => {
          this.plugin.settings.onlyWhenPdfPlusAutoEnabled = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('创建后提示')
      .setDesc('新建阅读笔记时显示通知')
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.notifyOnCreate)
        .onChange(async (value) => {
          this.plugin.settings.notifyOnCreate = value;
          await this.plugin.saveSettings();
        }));

    containerEl.createEl('p', {
      cls: 'setting-item-description',
      text: '阅读笔记的 frontmatter 使用 pdf-source 字段记录对应 PDF 路径；已有的 Annotator 笔记（annotation-target 字段）也会被识别并复用，不会重复创建。'
    });
  }
}

module.exports = PdfPlusReadingNotesPlugin;
module.exports._internals = {
  pickTitle,
  sanitizeFilename,
  yamlScalar,
  normalizeTargetPath,
  cleanFolderPath,
  joinPath,
  cleanText
};
