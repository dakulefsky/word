import JSZip from 'jszip';
import type { DocDirection, DocumentLayout, MarginPreset, PageSize } from '../types/ktav';
import { findFontByCss, resolveWordFontPair } from './fonts';
import { collectSeferSources, noteLabel, NOTE_SECTIONS, SOURCE_INDEX, type NoteSeries } from './seferProduction';

export interface DocxExportOptions {
  title: string;
  html: string;
  headerHtml?: string;
  direction: DocDirection;
  pageSize: PageSize;
  margins: MarginPreset;
  columns?: 1 | 2;
  pageBorder?: boolean;
  defaultFont?: string;
  defaultFontSizePt?: number;
}

const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture';

const HEBREW_RE = /[\u0590-\u05FF]/;
const LATIN_RE = /[A-Za-z]/;

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cssColorToHex(color: string | undefined | null): string | null {
  if (!color) return null;
  const c = color.trim().toLowerCase();
  if (!c || c === 'transparent' || c === 'inherit' || c === 'initial' || c === 'auto') {
    return null;
  }
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3) {
      return (h[0] + h[0] + h[1] + h[1] + h[2] + h[2]).toUpperCase();
    }
    return h.toUpperCase();
  }
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(c);
  if (rgbMatch) {
    const [r, g, b] = [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
    if (c.startsWith('rgba') && /,\s*0(\.0+)?\s*\)$/.test(c)) return null;
    return [r, g, b]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  }
  const named: Record<string, string> = {
    black: '000000',
    white: 'FFFFFF',
    red: 'DC2626',
    blue: '1F4B7A',
    green: '166534',
    yellow: 'FEF08A',
    gray: '64748B',
    grey: '64748B',
    navy: '1E3A5F',
    maroon: '7F1D1D',
  };
  return named[c] || null;
}

function parseFontSizeHalfPt(sizeStr: string | undefined | null): number | null {
  if (!sizeStr) return null;
  const s = sizeStr.trim().toLowerCase();
  const pt = /^([\d.]+)\s*pt$/.exec(s);
  if (pt) return Math.round(parseFloat(pt[1]) * 2);
  const px = /^([\d.]+)\s*px$/.exec(s);
  if (px) return Math.round(parseFloat(px[1]) * 0.75 * 2);
  const num = /^([1-7])$/.exec(s);
  if (num) {
    const map: Record<string, number> = {
      '1': 16,
      '2': 20,
      '3': 24,
      '4': 28,
      '5': 36,
      '6': 48,
      '7': 72,
    };
    return map[num[1]] || null;
  }
  return null;
}

function cleanFontFamily(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const first = raw.split(',')[0]?.replace(/['"]/g, '').trim();
  if (!first || first === 'inherit') return null;
  return first;
}

export function detectTextDirection(text: string, fallback: DocDirection): DocDirection {
  const hebMatches = text.match(/[\u0590-\u05FF]/g)?.length || 0;
  const latMatches = text.match(/[A-Za-z]/g)?.length || 0;
  if (hebMatches === 0 && latMatches === 0) return fallback;
  if (hebMatches > 0 && latMatches === 0) return 'rtl';
  if (latMatches > 0 && hebMatches === 0) return 'ltr';
  return hebMatches >= latMatches ? 'rtl' : 'ltr';
}

interface RunStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  sup?: boolean;
  sub?: boolean;
  color?: string | null;
  bg?: string | null;
  font?: string | null;
  sizeHalfPt?: number | null;
  rtl?: boolean;
  letterSpacingTwips?: number;
  wordSpacingTwips?: number;
  fontStretch?: number;
}

interface MediaItem {
  rId: string;
  fileName: string;
  ext: string;
  mime: string;
  bytes: Uint8Array;
}

function decodeDataUri(src: string): { ext: string; mime: string; bytes: Uint8Array } | null {
  const m = /^data:image\/(png|jpeg|jpg|gif|webp);base64,(.+)$/i.exec(src.trim());
  if (!m) return null;
  const rawType = m[1].toLowerCase();
  const ext = rawType === 'jpg' ? 'jpeg' : rawType;
  const mime = `image/${ext}`;
  try {
    const binStr = atob(m[2].replace(/\s+/g, ''));
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return { ext, mime, bytes };
  } catch {
    return null;
  }
}

function splitBidiRuns(text: string, defaultRtl: boolean): Array<{ text: string; rtl: boolean }> {
  if (!text) return [];
  const segments: Array<{ text: string; rtl: boolean }> = [];
  let current = '';
  let currentRtl = defaultRtl;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    let charRtl: boolean | null = null;
    if (HEBREW_RE.test(ch)) charRtl = true;
    else if (LATIN_RE.test(ch)) charRtl = false;

    if (charRtl !== null && charRtl !== currentRtl && current.length > 0) {
      segments.push({ text: current, rtl: currentRtl });
      current = ch;
      currentRtl = charRtl;
    } else {
      if (charRtl !== null && current.length === 0) {
        currentRtl = charRtl;
      }
      current += ch;
    }
  }
  if (current.length > 0) {
    segments.push({ text: current, rtl: currentRtl });
  }
  return segments;
}

function buildRunPr(style: RunStyle, isRtlRun: boolean): string {
  const parts: string[] = [];
  if (style.font) {
    const pair = resolveWordFontPair(style.font);
    const ascii = escXml(pair.ascii);
    const cs = escXml(pair.cs);
    parts.push(`<w:rFonts w:ascii="${ascii}" w:hAnsi="${ascii}" w:cs="${cs}"/>`);
  }
  if (style.bold) parts.push('<w:b/><w:bCs/>');
  if (style.italic) parts.push('<w:i/><w:iCs/>');
  if (style.underline) parts.push('<w:u w:val="single"/>');
  if (style.strike) parts.push('<w:strike/>');
  if (style.color) parts.push(`<w:color w:val="${style.color}"/>`);
  if (style.bg) parts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${style.bg}"/>`);
  if (style.sizeHalfPt) {
    parts.push(`<w:sz w:val="${style.sizeHalfPt}"/><w:szCs w:val="${style.sizeHalfPt}"/>`);
  }
  if (style.letterSpacingTwips !== undefined) parts.push(`<w:spacing w:val="${style.letterSpacingTwips}"/>`);
  if (style.fontStretch !== undefined) parts.push(`<w:w w:val="${Math.round(style.fontStretch)}"/>`);
  if (style.sup) parts.push('<w:vertAlign w:val="superscript"/>');
  if (style.sub) parts.push('<w:vertAlign w:val="subscript"/>');
  if (isRtlRun) parts.push('<w:rtl/>');
  return parts.length ? `<w:rPr>${parts.join('')}</w:rPr>` : '';
}

function serializeInline(
  node: Node,
  inherited: RunStyle,
  paraRtl: boolean,
  media: MediaItem[],
  nextImgId: () => number
): string {
  if (node.nodeType === 3) {
    const raw = node.textContent || '';
    if (!raw) return '';
    // Keep spaces meaningful, collapse lone newlines inside HTML source
    const normalized = raw.replace(/\r?\n/g, ' ');
    if (!normalized) return '';
    return splitBidiRuns(normalized, inherited.rtl ?? paraRtl)
      .flatMap((seg) => {
        const chunks = inherited.wordSpacingTwips !== undefined
          ? (seg.text.match(/\s+|[^\s]+/gu) || [])
          : [seg.text];
        return chunks.map((chunk) => {
          const runStyle = { ...inherited };
          if (/^\s+$/u.test(chunk) && inherited.wordSpacingTwips !== undefined) {
            runStyle.letterSpacingTwips = (inherited.letterSpacingTwips || 0) + inherited.wordSpacingTwips;
          }
          delete runStyle.wordSpacingTwips;
          const rPr = buildRunPr(runStyle, seg.rtl);
          return `<w:r>${rPr}<w:t xml:space="preserve">${escXml(chunk)}</w:t></w:r>`;
        });
      })
      .join('');
  }

  if (node.nodeType !== 1) return '';
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') {
    return '<w:r><w:br/></w:r>';
  }

  // Ktav footnote markers become real WordprocessingML references, not decorative superscript text.
  if (tag === 'sup' && el.classList.contains('ktav-fn-ref')) {
    const footnoteId = Number(el.getAttribute('data-fn'));
    if (Number.isSafeInteger(footnoteId) && footnoteId > 0) {
      return `<w:r><w:footnoteReference w:id="${footnoteId}"/></w:r>`;
    }
    const endnoteId = Number(el.getAttribute('data-ktav-native-endnote'));
    if (Number.isSafeInteger(endnoteId) && endnoteId > 0) {
      return `<w:r><w:rPr><w:rStyle w:val="EndnoteReference"/></w:rPr><w:endnoteReference w:id="${endnoteId}"/></w:r>`;
    }
    // Preserve legacy markers whose note paragraphs were never linked.
  }

  if (tag === 'img') {
    const src = el.getAttribute('src') || '';
    const decoded = decodeDataUri(src);
    if (!decoded) return '';
    const imgNum = nextImgId();
    const rId = `rIdImg${imgNum}`;
    const fileName = `image${imgNum}.${decoded.ext}`;
    media.push({ rId, fileName, ...decoded });

    const imgEl = el as HTMLImageElement;
    const MAX_DOC_PX_W = 595; // ~6.2 inches printable content width
    const rawW = (el.style.width || el.getAttribute('width') || '').trim();
    const rawH = (el.style.height || el.getAttribute('height') || '').trim();
    let pxW = 320;
    if (rawW.endsWith('%')) {
      const pct = parseFloat(rawW);
      if (Number.isFinite(pct) && pct > 0) {
        pxW = Math.round((Math.min(100, pct) / 100) * MAX_DOC_PX_W);
      }
    } else if (rawW) {
      pxW = parseFloat(rawW) || imgEl.naturalWidth || 320;
    } else if (imgEl.naturalWidth) {
      pxW = imgEl.naturalWidth;
    }
    const pxH =
      rawH && !rawH.endsWith('%') && parseFloat(rawH) > 0
        ? parseFloat(rawH)
        : imgEl.naturalWidth && imgEl.naturalHeight
          ? (pxW * imgEl.naturalHeight) / imgEl.naturalWidth
          : Math.round(pxW * 0.625);
    // Clamp max width to ~6.2 inches (595px)
    const scale = pxW > MAX_DOC_PX_W ? MAX_DOC_PX_W / pxW : 1;
    const emuW = Math.max(9525, Math.round(pxW * scale * 9525));
    const emuH = Math.max(9525, Math.round(pxH * scale * 9525));

    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="${NS_WP}"><wp:extent cx="${emuW}" cy="${emuH}"/><wp:docPr id="${imgNum}" name="Image ${imgNum}"/><a:graphic xmlns:a="${NS_A}"><a:graphicData uri="${NS_PIC}"><pic:pic xmlns:pic="${NS_PIC}"><pic:nvPicPr><pic:cNvPr id="${imgNum}" name="${escXml(fileName)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emuW}" cy="${emuH}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  // Strip temporary spell-check / find highlights without dropping text
  if (tag === 'mark' && (el.classList.contains('spell-err') || el.classList.contains('ktav-find-hl'))) {
    let out = '';
    el.childNodes.forEach((c) => {
      out += serializeInline(c, inherited, paraRtl, media, nextImgId);
    });
    return out;
  }

  const next: RunStyle = { ...inherited };
  if (tag === 'b' || tag === 'strong') next.bold = true;
  if (tag === 'i' || tag === 'em') next.italic = true;
  if (tag === 'u' || tag === 'ins') next.underline = true;
  if (tag === 's' || tag === 'strike' || tag === 'del') next.strike = true;
  if (tag === 'sup') next.sup = true;
  if (tag === 'sub') next.sub = true;
  if (tag === 'mark' && !el.classList.contains('spell-err')) {
    next.bg = cssColorToHex(el.style.backgroundColor) || 'FEF08A';
  }
  if (tag === 'font') {
    const face = cleanFontFamily(el.getAttribute('face'));
    if (face) next.font = face;
    const fc = cssColorToHex(el.getAttribute('color'));
    if (fc) next.color = fc;
    const fs = parseFontSizeHalfPt(el.getAttribute('size'));
    if (fs) next.sizeHalfPt = fs;
  }

  const st = el.style;
  if (st.fontWeight && (st.fontWeight === 'bold' || Number(st.fontWeight) >= 600)) next.bold = true;
  if (st.fontStyle === 'italic') next.italic = true;
  if (st.textDecoration?.includes('underline')) next.underline = true;
  if (st.textDecoration?.includes('line-through')) next.strike = true;
  const col = cssColorToHex(st.color);
  if (col) next.color = col;
  const bg = cssColorToHex(st.backgroundColor);
  if (bg) next.bg = bg;
  const fam = cleanFontFamily(st.fontFamily);
  if (fam) next.font = fam;
  const sz = parseFontSizeHalfPt(st.fontSize);
  if (sz) next.sizeHalfPt = sz;
  const letterSpacing = cssLengthToTwips(st.letterSpacing);
  if (letterSpacing !== null) next.letterSpacingTwips = letterSpacing;
  else if (st.letterSpacing === 'normal') delete next.letterSpacingTwips;
  const wordSpacing = cssLengthToTwips(st.wordSpacing);
  if (wordSpacing !== null) next.wordSpacingTwips = wordSpacing;
  else if (st.wordSpacing === 'normal') delete next.wordSpacingTwips;
  const fontStretch = Number.parseFloat(st.fontStretch || '');
  if (Number.isFinite(fontStretch) && fontStretch >= 50 && fontStretch <= 200) next.fontStretch = fontStretch;

  const dirAttr = (el.getAttribute('dir') || st.direction || '').toLowerCase();
  if (dirAttr === 'rtl') next.rtl = true;
  else if (dirAttr === 'ltr') next.rtl = false;

  let inner = '';
  el.childNodes.forEach((child) => {
    inner += serializeInline(child, next, paraRtl, media, nextImgId);
  });
  const bookmark = el.getAttribute('data-ktav-word-bookmark');
  if (bookmark && /^ktav_src_\d+$/.test(bookmark)) {
    const id = bookmark.slice('ktav_src_'.length);
    const relationshipId = tag === 'a' ? el.getAttribute('data-ktav-hyperlink-id') : null;
    const contents = relationshipId
      ? `<w:hyperlink r:id="${relationshipId}" w:history="1">${inner}</w:hyperlink>`
      : inner;
    return `<w:bookmarkStart w:id="${id}" w:name="${bookmark}"/>${contents}<w:bookmarkEnd w:id="${id}"/>`;
  }
  if (tag === 'a') {
    const relationshipId = el.getAttribute('data-ktav-hyperlink-id');
    if (relationshipId) {
      return `<w:hyperlink r:id="${relationshipId}" w:history="1">${inner}</w:hyperlink>`;
    }
  }
  return inner;
}

export function sanitizeDocxHyperlinkTarget(rawHref: string): string | null {
  const href = String(rawHref || '').trim();
  if (!href || /[\x00-\x1F]/.test(href)) return null;
  try {
    const url = new URL(href);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function cssLengthToTwips(value: string | undefined): number | null {
  if (!value || value === 'normal') return null;
  const raw = value.trim().toLowerCase();
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n)) return null;
  if (raw.endsWith('pt')) return Math.round(n * 20);
  if (raw.endsWith('px')) return Math.round(n * 15);
  return null;
}

function mapAlignment(align: string, isRtl: boolean): string {
  const a = align.toLowerCase().trim();
  if (a === 'center') return 'center';
  if (a === 'justify') return 'both';
  if (a === 'left') return 'left';
  if (a === 'right') return 'right';
  if (a === 'start') return isRtl ? 'right' : 'left';
  if (a === 'end') return isRtl ? 'left' : 'right';
  return isRtl ? 'right' : 'left';
}

function serializeParagraph(
  el: HTMLElement,
  docDir: DocDirection,
  media: MediaItem[],
  nextImgId: () => number,
  extra?: { styleId?: string; numId?: number; ilvl?: number; isQuote?: boolean }
): string {
  const explicitDir = (el.getAttribute('dir') || el.style.direction || '').toLowerCase();
  const paraDir: DocDirection =
    explicitDir === 'rtl'
      ? 'rtl'
      : explicitDir === 'ltr'
        ? 'ltr'
        : detectTextDirection(el.textContent || '', docDir);
  const isRtl = paraDir === 'rtl';

  const pPr: string[] = [];
  if (extra?.styleId) pPr.push(`<w:pStyle w:val="${extra.styleId}"/>`);
  if (extra?.numId) {
    pPr.push(`<w:numPr><w:ilvl w:val="${extra.ilvl ?? 0}"/><w:numId w:val="${extra.numId}"/></w:numPr>`);
  }
  if (extra?.isQuote) pPr.push('<w:shd w:val="clear" w:color="auto" w:fill="F4F6F9"/>');
  if (isRtl) pPr.push('<w:bidi/>');
  else if (docDir === 'rtl') pPr.push('<w:bidi w:val="0"/>');

  const jc = mapAlignment(el.style.textAlign || el.getAttribute('align') || '', isRtl);

  // Paragraph spacing and line height. CSS pt values map directly to Word twips.
  const beforeTwips = cssLengthToTwips(el.style.marginBlockStart);
  const afterTwips = cssLengthToTwips(el.style.marginBlockEnd);
  const lh = parseFloat(el.style.lineHeight || '');
  const lineVal = !Number.isNaN(lh) && lh > 0 && lh <= 5 ? Math.round(lh * 240) : 360;
  const spacingAttrs = [
    `w:line="${lineVal}"`,
    'w:lineRule="auto"',
    `w:before="${beforeTwips ?? 0}"`,
    `w:after="${afterTwips ?? 120}"`,
  ];
  pPr.push(`<w:spacing ${spacingAttrs.join(' ')}/>`);

  // Indentation
  const startTwips = cssLengthToTwips(el.style.marginInlineStart || el.style.paddingInlineStart) ??
    (isRtl
      ? cssLengthToTwips(el.style.marginRight || el.style.paddingRight)
      : cssLengthToTwips(el.style.marginLeft || el.style.paddingLeft)) ?? 0;
  const hangingTwips = cssLengthToTwips(el.style.textIndent);
  const hanging = hangingTwips !== null && hangingTwips < 0 ? Math.abs(hangingTwips) : 0;
  const start = Math.max(startTwips, hanging, extra?.isQuote ? 540 : 0);
  const indent = [
    start ? `w:start="${start}"` : '',
    extra?.isQuote ? 'w:end="540"' : '',
    hanging ? `w:hanging="${hanging}"` : '',
  ].filter(Boolean);
  if (indent.length) pPr.push(`<w:ind ${indent.join(' ')}/>`);
  pPr.push(`<w:jc w:val="${jc}"/>`);

  const runs = serializeInline(el, {}, isRtl, media, nextImgId);
  return `<w:p><w:pPr>${pPr.join('')}</w:pPr>${runs}</w:p>`;
}

function serializeTable(
  table: HTMLElement,
  docDir: DocDirection,
  media: MediaItem[],
  nextImgId: () => number
): string {
  const tableDir = (table.getAttribute('dir') || table.style.direction || docDir).toLowerCase();
  const isRtl = tableDir === 'rtl';
  const rows = Array.from(table.querySelectorAll(':scope > tr, :scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr'));
  const rowXml = rows
    .map((tr) => {
      const cells = Array.from(tr.children).filter(
        (c) => c.tagName.toLowerCase() === 'td' || c.tagName.toLowerCase() === 'th'
      ) as HTMLElement[];
      const cellXml = cells
        .map((cell) => {
          const isHeader = cell.tagName.toLowerCase() === 'th';
          const shd = isHeader
            ? '<w:shd w:val="clear" w:color="auto" w:fill="EAF0F6"/>'
            : '';
          const colspan = parseInt(cell.getAttribute('colspan') || '1', 10);
          const gridSpan = colspan > 1 ? `<w:gridSpan w:val="${colspan}"/>` : '';
          const content = serializeBlockContainer(cell, isRtl ? 'rtl' : 'ltr', media, nextImgId);
          const safeContent = content || `<w:p><w:pPr>${isRtl ? '<w:bidi/>' : ''}</w:pPr></w:p>`;
          return `<w:tc><w:tcPr>${gridSpan}${shd}<w:tcMar><w:top w:w="80" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar></w:tcPr>${safeContent}</w:tc>`;
        })
        .join('');
      return `<w:tr>${cellXml}</w:tr>`;
    })
    .join('');

  return `<w:tbl><w:tblPr>${isRtl ? '<w:bidiVisual/>' : ''}<w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD2DC"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD2DC"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD2DC"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD2DC"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD2DC"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD2DC"/></w:tblBorders></w:tblPr>${rowXml}</w:tbl>`;
}

function serializeList(
  listEl: HTMLElement,
  docDir: DocDirection,
  media: MediaItem[],
  nextImgId: () => number,
  level = 0
): string {
  const numId = listEl.tagName.toLowerCase() === 'ol' ? 2 : 1;
  let out = '';
  Array.from(listEl.children).forEach((child) => {
    const tag = child.tagName.toLowerCase();
    if (tag === 'li') {
      const li = child as HTMLElement;
      const clone = li.cloneNode(true) as HTMLElement;
      const nestedLists = Array.from(clone.querySelectorAll(':scope > ul, :scope > ol'));
      nestedLists.forEach((nl) => nl.remove());
      out += serializeParagraph(clone, docDir, media, nextImgId, { numId, ilvl: Math.min(level, 4) });
      Array.from(li.children).forEach((sub) => {
        const st = sub.tagName.toLowerCase();
        if (st === 'ul' || st === 'ol') {
          out += serializeList(sub as HTMLElement, docDir, media, nextImgId, level + 1);
        }
      });
    }
  });
  return out;
}

function serializeBlockContainer(
  container: HTMLElement,
  docDir: DocDirection,
  media: MediaItem[],
  nextImgId: () => number
): string {
  let body = '';
  let inlineBuf: Node[] = [];

  const flushInline = () => {
    if (!inlineBuf.length) return;
    const textCombined = inlineBuf.map((n) => n.textContent || '').join('');
    const hasImg = inlineBuf.some(
      (n) => n.nodeType === 1 && ((n as HTMLElement).tagName.toLowerCase() === 'img' || (n as HTMLElement).querySelector?.('img'))
    );
    if (!textCombined.trim() && !hasImg) {
      inlineBuf = [];
      return;
    }
    const isRtl = detectTextDirection(textCombined, docDir) === 'rtl';
    const runs = inlineBuf.map((n) => serializeInline(n, {}, isRtl, media, nextImgId)).join('');
    body += `<w:p><w:pPr>${isRtl ? '<w:bidi/>' : ''}<w:jc w:val="${isRtl ? 'right' : 'left'}"/></w:pPr>${runs}</w:p>`;
    inlineBuf = [];
  };

  Array.from(container.childNodes).forEach((node) => {
    if (node.nodeType !== 1) {
      inlineBuf.push(node);
      return;
    }
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      flushInline();
      const map: Record<string, string> = {
        h1: 'Heading1',
        h2: 'Heading2',
        h3: 'Heading3',
        h4: 'Heading3',
      };
      body += serializeParagraph(el, docDir, media, nextImgId, { styleId: map[tag] });
    } else if (tag === 'p') {
      flushInline();
      body += serializeParagraph(el, docDir, media, nextImgId);
    } else if (tag === 'blockquote') {
      flushInline();
      body += serializeParagraph(el, docDir, media, nextImgId, { isQuote: true });
    } else if (tag === 'ul' || tag === 'ol') {
      flushInline();
      body += serializeList(el, docDir, media, nextImgId, 0);
    } else if (tag === 'table') {
      flushInline();
      body += serializeTable(el, docDir, media, nextImgId);
    } else if (tag === 'hr') {
      flushInline();
      if (el.classList.contains('ktav-page-break')) {
        body += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      } else {
        body += '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="CBD2DC"/></w:pBdr></w:pPr></w:p>';
      }
    } else if (tag === 'div' || tag === 'section' || tag === 'article') {
      flushInline();
      const hasBlockChildren = Array.from(el.children).some((c) =>
        ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'table', 'blockquote', 'hr'].includes(
          c.tagName.toLowerCase()
        )
      );
      if (hasBlockChildren) {
        body += serializeBlockContainer(el, docDir, media, nextImgId);
      } else {
        body += serializeParagraph(el, docDir, media, nextImgId);
      }
    } else {
      inlineBuf.push(node);
    }
  });

  flushInline();
  return body;
}

export async function exportToDocxBytes(opts: DocxExportOptions): Promise<Uint8Array> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${opts.html || '<p></p>'}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement;
  const headerDoc = parser.parseFromString(`<div>${opts.headerHtml || ''}</div>`, 'text/html');
  const headerRoot = headerDoc.body.firstElementChild as HTMLElement;
  const hasHeader = Boolean(headerRoot?.textContent?.trim() || headerRoot?.querySelector('img,table'));

  root.querySelectorAll('[data-ktav-word-bookmark], [data-ktav-native-endnote]').forEach((node) => {
    node.removeAttribute('data-ktav-word-bookmark');
    node.removeAttribute('data-ktav-native-endnote');
  });

  // Preserve safe external hyperlinks as native Word relationships in both
  // the body and the repeating page header.
  const hyperlinkTargets = new Map<string, string>();
  [root, headerRoot].forEach((container) => {
    container.querySelectorAll('a[href]').forEach((anchor) => {
      const target = sanitizeDocxHyperlinkTarget(anchor.getAttribute('href') || '');
      if (!target) {
        anchor.removeAttribute('href');
        return;
      }
      let relationshipId = hyperlinkTargets.get(target);
      if (!relationshipId) {
        relationshipId = `rIdHyperlink${hyperlinkTargets.size + 1}`;
        hyperlinkTargets.set(target, relationshipId);
      }
      anchor.setAttribute('data-ktav-hyperlink-id', relationshipId);
    });
  });

  const media: MediaItem[] = [];
  let imgCounter = 0;
  const nextImgId = () => ++imgCounter;

  const wantsSourceIndex = Boolean(root.querySelector(SOURCE_INDEX));
  const sources = wantsSourceIndex ? collectSeferSources(root, opts.direction) : [];
  root.querySelectorAll(SOURCE_INDEX).forEach((index) => index.remove());
  let bookmarkCount = 0;
  const indexRows = sources.map(({ name, targets }) => {
    const fields = targets.map((target) => {
      const bookmark = 'ktav_src_' + ++bookmarkCount;
      target.setAttribute('data-ktav-word-bookmark', bookmark);
      return `<w:fldSimple w:instr=" PAGEREF ${bookmark} \\h " w:dirty="true"><w:r><w:t>—</w:t></w:r></w:fldSimple>`;
    }).join('<w:r><w:t xml:space="preserve">, </w:t></w:r>');
    const bidi = opts.direction === 'rtl' ? '<w:bidi/>' : '';
    return `<w:p><w:pPr>${bidi}</w:pPr><w:r><w:t xml:space="preserve">${escXml(name)}  ·  </w:t></w:r>${fields}</w:p>`;
  }).join('');
  const indexTitle = opts.direction === 'rtl' ? 'מפתח מראי מקומות' : 'Index of Sources';
  const indexXml = indexRows
    ? `<w:p><w:pPr><w:pStyle w:val="Heading2"/><w:pageBreakBefore/>${opts.direction === 'rtl' ? '<w:bidi/>' : ''}</w:pPr><w:r><w:t>${indexTitle}</w:t></w:r></w:p>${indexRows}`
    : '';

  // Ktav stores editable footnotes in a dedicated editor section. Move that section
  // into the DOCX footnotes part and remove it from the ordinary document flow.
  const footnoteSection = root.querySelector('.ktav-fn-section');
  const footnoteParagraphs = footnoteSection
    ? Array.from(footnoteSection.querySelectorAll<HTMLElement>(':scope > p'))
    : [];
  const footnoteRefs = new Map<number, HTMLElement>();
  root.querySelectorAll<HTMLElement>('sup.ktav-fn-ref[data-fn]').forEach((ref) => {
    const id = Number(ref.getAttribute('data-fn'));
    if (Number.isSafeInteger(id) && id > 0 && !footnoteRefs.has(id)) footnoteRefs.set(id, ref);
    else ref.removeAttribute('data-fn');
  });
  const footnotes = footnoteParagraphs.flatMap((paragraph, index) => {
    const clone = paragraph.cloneNode(true) as HTMLElement;
    const label = clone.querySelector(':scope > strong:first-child');
    const labelNumber = Number(clone.getAttribute('data-fn-entry') ?? /^\[(\d+)\]$/.exec(label?.textContent ?? '')?.[1]);
    const id = Number.isSafeInteger(labelNumber) && labelNumber > 0 ? labelNumber : index + 1;
    if (!footnoteRefs.delete(id)) return [];
    label?.remove();
    const content = serializeParagraph(clone, opts.direction, media, nextImgId, { styleId: 'FootnoteText' });
    const withMarker = content.replace(
      '</w:pPr>',
      '</w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>'
    );
    paragraph.remove();
    return [{ id, xml: `<w:footnote w:id="${id}">${withMarker}</w:footnote>` }];
  });
  footnoteRefs.forEach((ref) => ref.removeAttribute('data-fn'));
  if (!footnoteSection?.textContent?.trim() && !footnoteSection?.querySelector('img, table')) footnoteSection?.remove();

  const endnotes: string[] = [];
  const endnoteSection = root.querySelector('.ktav-en-section');
  const endnoteRefs = new Map<number, HTMLElement>();
  root.querySelectorAll<HTMLElement>('sup.ktav-fn-ref[data-en]').forEach((ref) => {
    const id = Number(ref.getAttribute('data-en'));
    if (Number.isSafeInteger(id) && id > 0 && !endnoteRefs.has(id)) endnoteRefs.set(id, ref);
  });
  endnoteSection?.querySelectorAll<HTMLElement>(':scope > p[data-en-entry]').forEach((paragraph) => {
    const id = Number(paragraph.getAttribute('data-en-entry'));
    const ref = endnoteRefs.get(id);
    if (!ref) return;
    endnoteRefs.delete(id);
    ref.setAttribute('data-ktav-native-endnote', String(id));
    const clone = paragraph.cloneNode(true) as HTMLElement;
    clone.querySelector(':scope > strong:first-child')?.remove();
    const content = serializeParagraph(clone, opts.direction, media, nextImgId, { styleId: 'EndnoteText' });
    const withMarker = content.replace(
      '</w:pPr>',
      '</w:pPr><w:r><w:rPr><w:rStyle w:val="EndnoteReference"/></w:rPr><w:endnoteRef/></w:r>'
    );
    endnotes.push(`<w:endnote w:id="${id}">${withMarker}</w:endnote>`);
    paragraph.remove();
  });
  if (endnoteSection && !endnoteSection.textContent?.trim() && !endnoteSection.querySelector('img, table')) endnoteSection.remove();

  const bodyXml = (serializeBlockContainer(root, opts.direction, media, nextImgId) ||
    `<w:p><w:pPr>${opts.direction === 'rtl' ? '<w:bidi/>' : ''}</w:pPr></w:p>`) + indexXml;
  const mediaBeforeHeader = media.length;
  const headerBodyXml = hasHeader
    ? serializeBlockContainer(headerRoot, opts.direction, media, nextImgId)
    : '';
  const headerMedia = media.slice(mediaBeforeHeader);
  const headerImageRels = headerMedia.map((item) =>
    `<Relationship Id="${item.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${item.fileName}"/>`
  ).join('');
  const headerHyperlinkRels = hasHeader
    ? Array.from(headerRoot.querySelectorAll('a[data-ktav-hyperlink-id]'))
        .map((anchor) => {
          const target = sanitizeDocxHyperlinkTarget(anchor.getAttribute('href') || '');
          const id = anchor.getAttribute('data-ktav-hyperlink-id');
          return target && id
            ? `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escXml(target)}" TargetMode="External"/>`
            : '';
        }).join('')
    : '';
  const headerRelsXml = headerImageRels || headerHyperlinkRels
    ? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${headerImageRels}
  ${headerHyperlinkRels}
</Relationships>`
    : '';

  const pgSz =
    opts.pageSize === 'Letter'
      ? '<w:pgSz w:w="12240" w:h="15840"/>'
      : '<w:pgSz w:w="11906" w:h="16838"/>';

  const marTwips =
    opts.margins === 'narrow' ? 720 : opts.margins === 'wide' ? 1800 : 1134;

  const columnsXml = opts.columns === 2 ? '<w:cols w:num="2" w:space="720"/>' : '<w:cols w:num="1"/>';

  const borderXml = opts.pageBorder
    ? `<w:pgBorders w:offsetFrom="page"><w:top w:val="single" w:sz="8" w:space="24" w:color="475569"/><w:left w:val="single" w:sz="8" w:space="24" w:color="475569"/><w:bottom w:val="single" w:sz="8" w:space="24" w:color="475569"/><w:right w:val="single" w:sz="8" w:space="24" w:color="475569"/></w:pgBorders>`
    : '';

  const defaultPair = resolveWordFontPair(opts.defaultFont);
  const defaultSize = parseFontSizeHalfPt(`${opts.defaultFontSizePt ?? 13}pt`) ?? 26;
  const defaultAscii = escXml(defaultPair.ascii);
  const defaultCs = escXml(defaultPair.cs);
  const isRtlDoc = opts.direction === 'rtl';

  const extraExts = Array.from(new Set(media.map((m) => m.ext)));
  const mediaTypes = extraExts
    .map((ext) => `<Default Extension="${ext}" ContentType="image/${ext}"/>`)
    .join('');

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${mediaTypes}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
  ${endnotes.length ? '<Override PartName="/word/endnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.endnotes+xml"/>' : ''}
${footnotes.length ? '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>' : ''}
  ${hasHeader ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : ''}
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const imgRels = media
    .map(
      (m) =>
        `<Relationship Id="${m.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.fileName}"/>`
    )
    .join('\n  ');

  const hyperlinkRels = Array.from(hyperlinkTargets.entries())
    .map(([target, id]) =>
      `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escXml(target)}" TargetMode="External"/>`
    )
    .join('\n  ');

  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
  <Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
  ${endnotes.length ? '<Relationship Id="rIdEndnotes" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/endnotes" Target="endnotes.xml"/>' : ''}
  ${footnotes.length ? '<Relationship Id="rIdFootnotes" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/>' : ''}
  ${hasHeader ? '<Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' : ''}
  ${imgRels}
  ${hyperlinkRels}
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${NS_W}">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="${defaultAscii}" w:hAnsi="${defaultAscii}" w:cs="${defaultCs}"/>
        <w:sz w:val="${defaultSize}"/><w:szCs w:val="${defaultSize}"/>
        <w:lang w:val="en-US" w:bidi="he-IL"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:pPr>${isRtlDoc ? '<w:bidi/><w:jc w:val="right"/>' : '<w:jc w:val="left"/>'}</w:pPr>
    <w:rPr><w:rFonts w:ascii="${defaultAscii}" w:hAnsi="${defaultAscii}" w:cs="${defaultCs}"/><w:sz w:val="${defaultSize}"/><w:szCs w:val="${defaultSize}"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/><w:basedOn w:val="Normal"/>
    <w:pPr>${isRtlDoc ? '<w:bidi/>' : ''}<w:spacing w:before="240" w:after="120"/>${isRtlDoc ? '<w:jc w:val="right"/>' : ''}</w:pPr>
    <w:rPr><w:b/><w:bCs/><w:color w:val="181A1F"/><w:sz w:val="44"/><w:szCs w:val="44"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/><w:basedOn w:val="Normal"/>
    <w:pPr>${isRtlDoc ? '<w:bidi/>' : ''}<w:spacing w:before="200" w:after="80"/>${isRtlDoc ? '<w:jc w:val="right"/>' : ''}</w:pPr>
    <w:rPr><w:b/><w:bCs/><w:color w:val="1F4B7A"/><w:sz w:val="34"/><w:szCs w:val="34"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/><w:basedOn w:val="Normal"/>
    <w:pPr>${isRtlDoc ? '<w:bidi/>' : ''}<w:spacing w:before="160" w:after="60"/>${isRtlDoc ? '<w:jc w:val="right"/>' : ''}</w:pPr>
    <w:rPr><w:b/><w:bCs/><w:color w:val="2F4863"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="FootnoteText">
    <w:name w:val="footnote text"/><w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:after="40"/></w:pPr>
    <w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>
  </w:style>
  <w:style w:type="character" w:styleId="FootnoteReference">
    <w:name w:val="footnote reference"/><w:vertAlign w:val="superscript"/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="EndnoteText">
    <w:name w:val="endnote text"/><w:basedOn w:val="FootnoteText"/>
  </w:style>
  <w:style w:type="character" w:styleId="EndnoteReference">
    <w:name w:val="endnote reference"/><w:basedOn w:val="FootnoteReference"/>
  </w:style>
</w:styles>`;

  const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="${NS_W}">
  <w:abstractNum w:abstractNumId="0">
    <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="start"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="◦"/><w:lvlJc w:val="start"/><w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="2"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="▪"/><w:lvlJc w:val="start"/><w:pPr><w:ind w:left="2160" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="3"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="▫"/><w:lvlJc w:val="start"/><w:pPr><w:ind w:left="2880" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="4"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="‣"/><w:lvlJc w:val="start"/><w:pPr><w:ind w:left="3600" w:hanging="360"/></w:pPr></w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="1">
    <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="start"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="hebrew1"/><w:lvlText w:val="%2."/><w:lvlJc w:val="start"/><w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="2"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%3)"/><w:lvlJc w:val="start"/><w:pPr><w:ind w:left="2160" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="3"><w:start w:val="1"/><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%4."/><w:lvlJc w:val="start"/><w:pPr><w:ind w:left="2880" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="4"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%5)"/><w:lvlJc w:val="start"/><w:pPr><w:ind w:left="3600" w:hanging="360"/></w:pPr></w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;

  const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="${NS_W}">
  <w:defaultTabStop w:val="720"/>
  <w:themeFontLang w:val="en-US" w:bidi="he-IL"/>
  ${indexRows ? '<w:updateFields w:val="true"/>' : ''}
  <w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>
</w:settings>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:wp="${NS_WP}" xmlns:a="${NS_A}" xmlns:pic="${NS_PIC}">
  <w:body>
    ${bodyXml}
    <w:sectPr>
      ${hasHeader ? '<w:headerReference w:type="default" r:id="rIdHeader"/>' : ''}
      <w:footerReference w:type="default" r:id="rIdFooter"/>
      ${endnotes.length ? `<w:endnotePr><w:numFmt w:val="${isRtlDoc ? 'hebrew1' : 'decimal'}"/></w:endnotePr>` : ''}
      ${pgSz}
      <w:pgMar w:top="${marTwips}" w:right="${marTwips}" w:bottom="${marTwips}" w:left="${marTwips}" w:header="${Math.min(709, Math.floor(marTwips / 2))}" w:footer="${Math.min(709, Math.floor(marTwips / 2))}" w:gutter="0"/>
      ${borderXml}
      ${columnsXml}
      ${isRtlDoc ? '<w:bidi/><w:rtlGutter/>' : ''}
    </w:sectPr>
  </w:body>
</w:document>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypes);
  zip.file('_rels/.rels', rootRels);
  zip.file('word/document.xml', documentXml);
  zip.file('word/_rels/document.xml.rels', docRels);
  zip.file('word/styles.xml', stylesXml);
  zip.file('word/numbering.xml', numberingXml);
  zip.file('word/settings.xml', settingsXml);
  zip.file('word/footer1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="${NS_W}"><w:p><w:pPr><w:jc w:val="center"/></w:pPr>
  <w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>
</w:p></w:ftr>`);
  if (hasHeader) {
    zip.file('word/header1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:wp="${NS_WP}" xmlns:a="${NS_A}" xmlns:pic="${NS_PIC}">
  ${headerBodyXml || `<w:p><w:pPr>${isRtlDoc ? '<w:bidi/>' : ''}</w:pPr></w:p>`}
</w:hdr>`);
    if (headerRelsXml) zip.file('word/_rels/header1.xml.rels', headerRelsXml);
  }
  if (footnotes.length) {
    const footnotesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:footnotes xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:wp="${NS_WP}" xmlns:a="${NS_A}" xmlns:pic="${NS_PIC}">
  <w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>
  <w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>
  ${footnotes.map((item) => item.xml).join('\n  ')}
</w:footnotes>`;
    zip.file('word/footnotes.xml', footnotesXml);
  }
  if (endnotes.length) {
    zip.file('word/endnotes.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:endnotes xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:wp="${NS_WP}" xmlns:a="${NS_A}" xmlns:pic="${NS_PIC}">
  <w:endnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:endnote>
  <w:endnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:endnote>
  ${endnotes.join('\n  ')}
</w:endnotes>`);
  }
  for (const [name, hasNotes] of [['footnotes', footnotes.length], ['endnotes', endnotes.length]] as const) {
    if (hasNotes && (imgRels || hyperlinkRels)) {
      zip.file(`word/_rels/${name}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${imgRels}${hyperlinkRels}</Relationships>`);
    }
  }
  for (const m of media) {
    zip.file(`word/media/${m.fileName}`, m.bytes);
  }

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

function unescXml(str: string): string {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const cp = parseInt(hex, 16);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const cp = parseInt(dec, 10);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

function escHtmlText(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

interface XmlParaMeta {
  dir: DocDirection | null;
  align: 'left' | 'right' | 'center' | 'justify' | null;
  fontCss: string | null;
  headingLevel: 1 | 2 | 3 | null;
  spaceBeforePt: number | null;
  spaceAfterPt: number | null;
  lineHeight: number | null;
  startIndentPt: number | null;
  hangingIndentPt: number | null;
}

function extractXmlParaMeta(pm: string): XmlParaMeta {
  const pPr = /<w:pPr>([\s\S]*?)<\/w:pPr>/.exec(pm)?.[1] || '';
  let dir: DocDirection | null = null;
  if (/<w:bidi\s+w:val="(?:0|false)"/.test(pPr)) dir = 'ltr';
  else if (/<w:bidi(?:\s|\/|>)/.test(pPr)) dir = 'rtl';

  let align: XmlParaMeta['align'] = null;
  const jc = /<w:jc\s+w:val="([^"]+)"/.exec(pPr)?.[1]?.toLowerCase();
  if (jc === 'center') align = 'center';
  else if (jc === 'both' || jc === 'distribute') align = 'justify';
  else if (jc === 'left') align = 'left';
  else if (jc === 'right') align = 'right';
  else if (jc === 'start') align = dir === 'rtl' ? 'right' : 'left';
  else if (jc === 'end') align = dir === 'rtl' ? 'left' : 'right';

  let headingLevel: XmlParaMeta['headingLevel'] = null;
  const styleVal = /<w:pStyle\s+w:val="([^"]+)"/.exec(pPr)?.[1] || '';
  if (/^Heading1$/i.test(styleVal) || /^Title$/i.test(styleVal)) headingLevel = 1;
  else if (/^Heading2$/i.test(styleVal)) headingLevel = 2;
  else if (/^Heading3$/i.test(styleVal)) headingLevel = 3;

  // Detect primary font from first explicit w:rFonts inside the paragraph
  let fontCss: string | null = null;
  const rFontsTag = /<w:rFonts\s+([^/>]+)/.exec(pm)?.[1];
  if (rFontsTag) {
    const csFont = /w:cs="([^"]+)"/.exec(rFontsTag)?.[1];
    const asciiFont = /w:ascii="([^"]+)"/.exec(rFontsTag)?.[1];
    const preferred = dir === 'ltr' ? asciiFont || csFont : csFont || asciiFont;
    if (preferred) {
      const unescaped = unescXml(preferred);
      fontCss = findFontByCss(unescaped)?.cssStack || `"${unescaped.replace(/"/g, '')}"`;
    }
  }

  const spacingTag = /<w:spacing\s+([^>]+)>/.exec(pPr)?.[1] || '';
  const beforeRaw = /w:before="(\d+)"/.exec(spacingTag)?.[1];
  const afterRaw = /w:after="(\d+)"/.exec(spacingTag)?.[1];
  const lineRaw = /w:line="(\d+)"/.exec(spacingTag)?.[1];
  const indTag = /<w:ind\s+([^>]+)>/.exec(pPr)?.[1] || '';
  const startRaw = /w:start="(\d+)"/.exec(indTag)?.[1];
  const hangingRaw = /w:hanging="(\d+)"/.exec(indTag)?.[1];

  return {
    dir, align, fontCss, headingLevel,
    spaceBeforePt: beforeRaw ? Number(beforeRaw) / 20 : null,
    spaceAfterPt: afterRaw ? Number(afterRaw) / 20 : null,
    lineHeight: lineRaw ? Number(lineRaw) / 240 : null,
    startIndentPt: startRaw ? Number(startRaw) / 20 : null,
    hangingIndentPt: hangingRaw ? Number(hangingRaw) / 20 : null,
  };
}

function textRangeAtOffsets(root: HTMLElement, start: number, end: number): Range | null {
  if (end <= start) return null;
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let startNode: Text | null = null;
  let endNode: Text | null = null;
  let startOffset = 0;
  let endOffset = 0;
  let node = walker.nextNode() as Text | null;
  while (node) {
    const length = node.data.length;
    if (!startNode && start >= offset && start <= offset + length) {
      startNode = node;
      startOffset = Math.max(0, start - offset);
    }
    if (end > offset && end <= offset + length) {
      endNode = node;
      endOffset = end - offset;
      break;
    }
    offset += length;
    node = walker.nextNode() as Text | null;
  }
  if (!startNode || !endNode) return null;
  const range = doc.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  return range;
}

function readRunWidth(rPr: string): number {
  const width = Number(/<w:w\s+w:val="(\d+)"/.exec(rPr)?.[1]);
  // Older Ktav exports wrote tenths of a percent alongside a nonstandard w:wCs.
  return /<w:wCs\b/.test(rPr) ? width / 10 : width;
}

function applyOpenXmlCharacterFormatting(block: HTMLElement, paragraphXml: string): void {
  const runs = paragraphXml.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || [];
  const formatted: Array<{ start: number; end: number; style: string }> = [];
  let offset = 0;
  let allRunText = '';
  for (const run of runs) {
    const runText = Array.from(run.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g))
      .map((match) => unescXml(match[1]))
      .join('');
    if (!runText) continue;
    const rPr = /<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(run)?.[1] || '';
    const spacing = /<w:spacing\s+w:val="(-?\d+)"/.exec(rPr)?.[1];
    const scale = readRunWidth(rPr);
    const styles: string[] = [];
    if (spacing !== undefined) {
      const property = /^\s+$/u.test(runText) ? 'word-spacing' : 'letter-spacing';
      styles.push(`${property}:${Number(spacing) / 20}pt`);
    }
    if (scale >= 50 && scale <= 200) styles.push(`font-stretch:${scale}%`);
    if (styles.length) formatted.push({ start: offset, end: offset + runText.length, style: styles.join(';') });
    allRunText += runText;
    offset += runText.length;
  }
  if (!formatted.length || allRunText !== (block.textContent || '')) return;
  formatted.sort((a, b) => b.start - a.start);
  for (const item of formatted) {
    const range = textRangeAtOffsets(block, item.start, item.end);
    if (!range) continue;
    const span = block.ownerDocument.createElement('span');
    span.setAttribute('style', item.style);
    try {
      span.appendChild(range.extractContents());
      range.insertNode(span);
    } catch {
      // Leave malformed or structurally complex ranges untouched.
    }
  }
}

function parseRunXmlToHtml(runXml: string): string {
  const footnoteRef = /<w:footnoteReference\b[^>]*w:id="(\d+)"/.exec(runXml);
  if (footnoteRef) {
    const id = footnoteRef[1];
    return `<sup class="ktav-fn-ref" data-fn="${id}">[${id}]</sup>`;
  }
  const endnoteRef = /<w:endnoteReference\b[^>]*w:id="(\d+)"/.exec(runXml);
  if (endnoteRef) {
    const id = endnoteRef[1];
    return `<sup class="ktav-fn-ref" data-en="${id}">${noteLabel('endnote', Number(id))}</sup>`;
  }
  if (/<w:br(?:\s|\/|>)/.test(runXml) && !/<w:t/.test(runXml)) return '<br>';
  const texts = Array.from(runXml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)).map((m) =>
    unescXml(m[1])
  );
  if (texts.length === 0) return '';
  let out = escHtmlText(texts.join(''));
  const rPr = /<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(runXml)?.[1] || '';
  if (/<w:u\s+w:val="(?!none)[^"]+"/.test(rPr)) out = `<u>${out}</u>`;
  const hasItalic =
    /<w:i(?:\s+w:val="(?:1|true)")?\s*\/?>/.test(rPr) ||
    /<w:iCs(?:\s+w:val="(?:1|true)")?\s*\/?>/.test(rPr);
  const hasBold =
    /<w:b(?:\s+w:val="(?:1|true)")?\s*\/?>/.test(rPr) ||
    /<w:bCs(?:\s+w:val="(?:1|true)")?\s*\/?>/.test(rPr);
  if (hasItalic) out = `<em>${out}</em>`;
  if (hasBold) out = `<strong>${out}</strong>`;
  const spacingValue = /<w:spacing\s+w:val="(-?\d+)"/.exec(rPr)?.[1];
  const scale = readRunWidth(rPr);
  const runStyles: string[] = [];
  // Word stores sizes in half-points, with a separate complex-script size.
  const regularSize = /<w:sz\b[^>]*\bw:val="(\d+)"/.exec(rPr)?.[1];
  const complexSize = /<w:szCs\b[^>]*\bw:val="(\d+)"/.exec(rPr)?.[1];
  const rtl = /<w:rtl(?:\s|\/|>)/.test(rPr) || /[\u0590-\u08ff]/.test(texts.join(''));
  const halfPoints = Number(rtl ? complexSize ?? regularSize : regularSize ?? complexSize);
  if (halfPoints >= 2 && halfPoints <= 3276) runStyles.push(`font-size:${halfPoints / 2}pt`);
  if (spacingValue !== undefined) {
    const cssName = /^\s+$/u.test(texts.join('')) ? 'word-spacing' : 'letter-spacing';
    runStyles.push(`${cssName}:${Number(spacingValue) / 20}pt`);
  }
  if (scale >= 50 && scale <= 200) runStyles.push(`font-stretch:${scale}%`);
  if (runStyles.length) out = `<span style="${runStyles.join(';')}">${out}</span>`;
  const rFontsTag = /<w:rFonts\s+([^/>]+)/.exec(rPr)?.[1];
  if (rFontsTag) {
    const isRtl = /<w:rtl(?:\s|\/|>)/.test(rPr);
    const csFont = /w:cs="([^"]+)"/.exec(rFontsTag)?.[1];
    const asciiFont = /w:ascii="([^"]+)"/.exec(rFontsTag)?.[1];
    const chosen = isRtl ? csFont || asciiFont : asciiFont || csFont;
    if (chosen) {
      const clean = unescXml(chosen).split(';')[0].replace(/[:;"'<>\\]/g, '').trim();
      if (clean) {
        const stack = findFontByCss(clean)?.cssStack || `"${clean}"`;
        out = `<span style="font-family:${stack.replace(/"/g, '&quot;')}">${out}</span>`;
      }
    }
  }
  return out;
}

/**
 * Imports a .docx binary offline using bundled Mammoth.js + JSZip OpenXML inspection
 * so Hebrew bidi direction, alignment, dual-script fonts, headings, and inline formatting
 * are faithfully preserved on round-trip.
 */
function xmlAttr(tag: string, name: string): string {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return unescXml(match?.[1] ?? match?.[2] ?? '');
}

async function readDocxHeader(zip: JSZip, section: string): Promise<string> {
  if (!section) return (await zip.file('word/header1.xml')?.async('string')) || '';
  const refs = section.match(/<w:headerReference\b[^>]*>/g) ?? [];
  const reference = refs.find((tag) => xmlAttr(tag, 'w:type') === 'default') ?? refs[0];
  if (!reference) return '';
  const id = xmlAttr(reference, 'r:id');
  if (!id) return '';
  const relationships = await zip.file('word/_rels/document.xml.rels')?.async('string');
  if (!relationships) return (await zip.file('word/header1.xml')?.async('string')) || '';
  const target = relationships.match(/<Relationship\b[^>]*>/g)?.find((tag) =>
    xmlAttr(tag, 'Id') === id &&
    xmlAttr(tag, 'TargetMode') !== 'External' &&
    xmlAttr(tag, 'Type').endsWith('/header'));
  const part = target ? xmlAttr(target, 'Target') : '';
  if (!part) return '';
  const entry = new URL(part, 'https://package.invalid/word/document.xml');
  if (entry.origin !== 'https://package.invalid' || !entry.pathname.startsWith('/word/')) return '';
  return (await zip.file(entry.pathname.slice(1))?.async('string')) || '';
}

function readDocxPageOptions(section: string): Pick<DocumentLayout, 'pageSize' | 'margins' | 'pageBorder'> {
  const page = /<w:pgSz\b[^>]*>/.exec(section)?.[0] || '';
  const width = Number(xmlAttr(page, 'w:w'));
  const height = Number(xmlAttr(page, 'w:h'));
  const pageSize = width && height &&
    Math.abs(Math.min(width, height) - 12240) + Math.abs(Math.max(width, height) - 15840) <
    Math.abs(Math.min(width, height) - 11906) + Math.abs(Math.max(width, height) - 16838)
    ? 'Letter' : 'A4';
  const margin = /<w:pgMar\b[^>]*>/.exec(section)?.[0] || '';
  const sides = ['top', 'bottom', 'left', 'right', 'start', 'end']
    .map((side) => Number(xmlAttr(margin, `w:${side}`)))
    .filter((twips) => Number.isFinite(twips) && twips > 0);
  const typical = sides.length ? sides.reduce((sum, side) => sum + side, 0) / sides.length : 1134;
  const margins = typical < (720 + 1134) / 2 ? 'narrow' : typical > (1134 + 1800) / 2 ? 'wide' : 'normal';
  const border = /<w:pgBorders\b[^>]*>([\s\S]*?)<\/w:pgBorders>/.exec(section)?.[1] ?? '';
  const pageBorder = (border.match(/<w:(?:top|bottom|left|right|start|end)\b[^>]*>/g) ?? [])
    .some((tag) => !['nil', 'none'].includes(xmlAttr(tag, 'w:val')));
  return { pageSize, margins, pageBorder };
}

export async function importDocxBytes(
  bytes: Uint8Array
): Promise<DocumentLayout & { html: string; headerHtml: string; warnings: string[] }> {
  const warnings: string[] = [];
  let docDirection: DocDirection = 'rtl';
  let columns: 1 | 2 = 1;
  const nonEmptyMeta: XmlParaMeta[] = [];
  const nonEmptyParagraphs: string[] = [];
  let rawDocXml = '';
  let rawFootnotesXml = '';
  let rawEndnotesXml = '';
  let rawHeaderXml = '';
  let finalSection = '';

  // Inspect raw word/document.xml for explicit w:bidi, alignment, styles, and fonts
  try {
    const zip = await JSZip.loadAsync(bytes);
    rawDocXml = (await zip.file('word/document.xml')?.async('string')) || '';
    rawFootnotesXml = (await zip.file('word/footnotes.xml')?.async('string')) || '';
    rawEndnotesXml = (await zip.file('word/endnotes.xml')?.async('string')) || '';
    if (rawDocXml) {
      // Ktav currently has one document-wide layout. Use the final body section,
      // which can differ from the earlier paragraph-level section breaks.
      const lastSection = Array.from(rawDocXml.matchAll(
        /<w:sectPr\b[^>]*?(?:\/>|>[\s\S]*?<\/w:sectPr>)/g
      )).at(-1);
      finalSection = lastSection && /^\s*<\/w:body>/.test(
        rawDocXml.slice(lastSection.index + lastSection[0].length)
      ) ? lastSection[0] : '';

      if (finalSection) {
        const sectionColumns = /<w:cols\b[^>]*\bw:num\s*=\s*["'](\d+)["']/.exec(finalSection)?.[1];
        columns = Number(sectionColumns) >= 2 ? 2 : 1;
        const bidi = /<w:bidi\b[^>]*>/.exec(finalSection)?.[0];
        docDirection = bidi && !/\bw:val\s*=\s*["'](?:0|false|off)["']/.test(bidi) ? 'rtl' : 'ltr';
      }

      const paraMatches = rawDocXml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
      for (const pm of paraMatches) {
        const hasContent = /<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>/.test(pm) || /<w:drawing/.test(pm);
        if (hasContent) {
          nonEmptyMeta.push(extractXmlParaMeta(pm));
          nonEmptyParagraphs.push(pm);
        }
      }
    }
    rawHeaderXml = await readDocxHeader(zip, finalSection);
  } catch {
    warnings.push('Could not inspect raw OpenXML bidi flags; falling back to script detection.');
  }

  let html = '';
  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;

  if (typeof window !== 'undefined' && window.mammoth) {
    const res = await window.mammoth.convertToHtml(
      { arrayBuffer },
      {
        styleMap: [
          "p[style-name='Heading 1'] => h1:fresh",
          "p[style-name='Heading 2'] => h2:fresh",
          "p[style-name='Heading 3'] => h3:fresh",
          "p[style-name='Title'] => h1:fresh",
          'u => u',
        ],
      }
    );
    html = res.value;
    res.messages.forEach((m) => {
      if (m.type === 'warning') warnings.push(m.message);
    });
  } else {
    // Offline fallback parser using JSZip + OpenXML run/style parsing (also works in Node tests)
    const paras = rawDocXml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
    html = paras
      .map((p) => {
        if (p.includes('w:type="page"') && !/<w:t/.test(p)) {
          return '<hr class="ktav-page-break" />';
        }
        const meta = extractXmlParaMeta(p);
        const runs = p.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || [];
        const inner = runs.map(parseRunXmlToHtml).join('');
        const plain = inner.replace(/<[^>]+>/g, '');
        const dir = meta.dir || detectTextDirection(plain, docDirection);
        const tag = meta.headingLevel ? `h${meta.headingLevel}` : 'p';
        const styles: string[] = [];
        if (meta.align) styles.push(`text-align:${meta.align}`);
        if (meta.fontCss && !inner.includes('font-family:')) {
          styles.push(`font-family:${meta.fontCss.replace(/"/g, '&quot;')}`);
        }
        const styleAttr = styles.length ? ` style="${styles.join(';')}"` : '';
        return `<${tag} dir="${dir}"${styleAttr}>${inner || '<br>'}</${tag}>`;
      })
      .join('');
  }

  // Rebuild both Word note series using the original OpenXML IDs.
  const addNotes = (xml: string, series: NoteSeries) => {
    if (!xml) return;
    const sectionClass = series === 'footnote' ? 'ktav-fn-section' : 'ktav-en-section';
    const notes = new RegExp(`<w:${series}\\b[^>]*w:id="(\\d+)"[^>]*>([\\s\\S]*?)<\\/w:${series}>`, 'g');
    const noteHtml = Array.from(xml.matchAll(notes)).flatMap(([, id, block]) => {
      const number = Number(id);
      if (!Number.isSafeInteger(number) || number <= 0) return [];
      const paragraphs = block.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
      const body = paragraphs.map((paragraph) => {
        const runs = paragraph.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || [];
        return runs.map(parseRunXmlToHtml).join('');
      }).join('<br>');
      const entry = series === 'endnote' ? ` data-en-entry="${id}"` : '';
      return [`<p dir="${docDirection}"${entry}><strong>${noteLabel(series, number)}</strong> ${body}</p>`];
    });
    if (noteHtml.length) html += `<div class="${sectionClass}" dir="${docDirection}">${noteHtml.join('')}</div>`;
  };
  addNotes(rawFootnotesXml, 'footnote');
  addNotes(rawEndnotesXml, 'endnote');

  // Post-process HTML blocks with aligned per-paragraph RTL/LTR directionality, alignment & font
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const parsed = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    const root = parsed.body.firstElementChild as HTMLElement;

    // Replace Mammoth's note links and generated note lists with Ktav's editable series.
    root.querySelectorAll('a[href]').forEach((anchor) => {
      const match = /^#(footnote|endnote)-(\d+)$/i.exec(anchor.getAttribute('href') || '');
      if (!match) return;
      const series = match[1].toLowerCase() as NoteSeries;
      const isFootnote = series === 'footnote';
      if (!(isFootnote ? rawFootnotesXml : rawEndnotesXml)) return;
      const marker = parsed.createElement('sup');
      marker.className = 'ktav-fn-ref';
      marker.setAttribute(isFootnote ? 'data-fn' : 'data-en', match[2]);
      marker.textContent = noteLabel(series, Number(match[2]));
      anchor.replaceWith(marker);
    });
    root.querySelectorAll('ol').forEach((list) => {
      if ((rawFootnotesXml && list.querySelector(':scope > [id^="footnote-"]')) ||
          (rawEndnotesXml && list.querySelector(':scope > [id^="endnote-"]'))) list.remove();
    });

    const blocks = (Array.from(root.querySelectorAll('p, h1, h2, h3, h4, li, blockquote')) as HTMLElement[])
      .filter((block) => !block.closest(NOTE_SECTIONS));
    let rtlCount = 0;
    let ltrCount = 0;
    let metaIdx = 0;

    blocks.forEach((b) => {
      const text = b.textContent || '';
      const hasMedia = Boolean(b.querySelector('img'));
      const hasContent = text.length > 0 || hasMedia;
      const currentMetaIndex = metaIdx;
      const meta = hasContent ? nonEmptyMeta[metaIdx++] : undefined;
      const paragraphXml = hasContent ? nonEmptyParagraphs[currentMetaIndex] : undefined;
      const inferred = meta?.dir || detectTextDirection(text, docDirection);
      b.setAttribute('dir', inferred);
      if (meta?.align && !b.style.textAlign) {
        b.style.textAlign = meta.align;
      }
      if (meta?.fontCss && !b.style.fontFamily) {
        b.style.fontFamily = meta.fontCss;
      }
      if (meta?.spaceBeforePt !== null && meta?.spaceBeforePt !== undefined) b.style.marginBlockStart = `${meta.spaceBeforePt}pt`;
      if (meta?.spaceAfterPt !== null && meta?.spaceAfterPt !== undefined) b.style.marginBlockEnd = `${meta.spaceAfterPt}pt`;
      if (meta?.lineHeight !== null && meta?.lineHeight !== undefined && meta.lineHeight > 0 && meta.lineHeight <= 5) {
        b.style.lineHeight = String(meta.lineHeight);
      }
      if (meta?.hangingIndentPt && meta.hangingIndentPt > 0) {
        b.style.marginInlineStart = `${meta.startIndentPt ?? meta.hangingIndentPt}pt`;
        b.style.textIndent = `-${meta.hangingIndentPt}pt`;
      } else if (meta?.startIndentPt && meta.startIndentPt > 0) {
        b.style.marginInlineStart = `${meta.startIndentPt}pt`;
      }
      if (paragraphXml) applyOpenXmlCharacterFormatting(b, paragraphXml);
      if (meta?.spaceBeforePt !== null && meta?.spaceBeforePt !== undefined) {
        b.style.marginBlockStart = `${meta.spaceBeforePt}pt`;
      }
      if (meta?.spaceAfterPt !== null && meta?.spaceAfterPt !== undefined) {
        b.style.marginBlockEnd = `${meta.spaceAfterPt}pt`;
      }
      if (meta?.lineHeight !== null && meta?.lineHeight !== undefined && meta.lineHeight > 0 && meta.lineHeight <= 5) {
        b.style.lineHeight = String(meta.lineHeight);
      }
      if (meta?.hangingIndentPt && meta.hangingIndentPt > 0) {
        b.style.marginInlineStart = `${meta.startIndentPt ?? meta.hangingIndentPt}pt`;
        b.style.textIndent = `-${meta.hangingIndentPt}pt`;
      } else if (meta?.startIndentPt && meta.startIndentPt > 0) {
        b.style.marginInlineStart = `${meta.startIndentPt}pt`;
      }
      if (inferred === 'rtl') rtlCount++;
      else ltrCount++;
    });

    if (!finalSection && ltrCount > rtlCount * 2 && rtlCount === 0) {
      docDirection = 'ltr';
    }
    html = root.innerHTML || '<p><br></p>';
  }

  const headerParagraphs = rawHeaderXml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
  const headerHtml = headerParagraphs.map((paragraph) => {
    const meta = extractXmlParaMeta(paragraph);
    const runs = paragraph.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || [];
    const inner = runs.map(parseRunXmlToHtml).join('');
    const dir = meta.dir || detectTextDirection(inner.replace(/<[^>]+>/g, ''), docDirection);
    const style = meta.align ? ` style="text-align:${meta.align}"` : '';
    const tag = meta.headingLevel ? `h${meta.headingLevel}` : 'p';
    return `<${tag} dir="${dir}"${style}>${inner || '<br>'}</${tag}>`;
  }).join('');
  return { html, headerHtml, direction: docDirection, columns, ...readDocxPageOptions(finalSection), warnings };
}

export function exportToStandaloneHtml(
  title: string,
  html: string,
  direction: DocDirection,
  headerHtml = '',
  columns: 1 | 2 = 1,
  defaultFontSizePt = 13,
): Uint8Array {
  const bodySize = Number.isFinite(defaultFontSizePt) && defaultFontSizePt > 0 ? defaultFontSizePt : 13;
  const doc = `<!doctype html>
<html lang="${direction === 'rtl' ? 'he' : 'en'}" dir="${direction}">
<head>
  <meta charset="UTF-8" />
  <title>${escXml(title)}</title>
  <style>
    body { font-family: "Frank Ruhl Libre", "David", Georgia, serif; max-width: 780px; margin: 40px auto; padding: 0 24px; line-height: 1.65; color: #181a1f; font-size: ${bodySize}pt; }
    .ktav-page-header-export { margin-bottom: 1.5em; min-height: 1.4em; font-size: 10pt; }
    .ktav-document-body { column-count: ${columns}; column-gap: 28px; column-fill: balance; }
    @media print {
      .ktav-page-header-export { position: fixed; top: 0; left: 24px; right: 24px; margin: 0; }
      body { padding-top: 42px; }
    }
    h1 { font-size: 1.85em; }
    h2 { font-size: 1.4em; color: #1f4b7a; }
    h3 { font-size: 1.15em; color: #2f4863; }
    table { border-collapse: collapse; width: 100%; margin: 1em 0; }
    th, td { border: 1px solid #cbd2dc; padding: 6px 10px; }
    th { background: #eaf0f6; }
    blockquote { margin: 1em 1.5em; padding: 0.5em 1em; background: #f4f6f9; border: 1px solid #e2e5ea; }
    img { max-width: 100%; height: auto; }
    hr.ktav-page-break { page-break-after: always; border: none; }
  </style>
</head>
<body>
${headerHtml.trim() ? `<header class="ktav-page-header-export">${headerHtml}</header>` : ''}
${`<main class="ktav-document-body" data-ktav-columns="${columns}">${html}</main>`}
</body>
</html>`;
  return new TextEncoder().encode(doc);
}

export function exportToPlainText(html: string): Uint8Array {
  if (typeof DOMParser === 'undefined') {
    return new TextEncoder().encode(html.replace(/<[^>]+>/g, ''));
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement | null;
  if (!root) return new TextEncoder().encode('');
  const lines: string[] = [];
  const blockSel = 'h1, h2, h3, h4, p, li, blockquote, tr';
  root.querySelectorAll(blockSel).forEach((el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'tr') {
      const cells = Array.from(el.querySelectorAll(':scope > th, :scope > td'))
        .map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      if (cells.length) lines.push(cells.join('\t'));
      return;
    }
    // Skip elements inside table rows (already captured with tab separation above)
    if (el.closest('tr')) return;
    // Skip wrapper blocks (e.g. blockquote/li) that contain nested block children
    if (el.querySelector(blockSel)) return;
    const t = (el.textContent || '').trim();
    if (t) lines.push(t);
  });
  const text = lines.length ? lines.join('\n\n') : (root.textContent || '').trim();
  return new TextEncoder().encode(text);
}
