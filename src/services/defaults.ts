import type {
  KtavDocument,
  KtavMacro,
  QuickClip,
  WorkspaceSettings,
} from '../types/ktav';

import { DEFAULT_FONT_STACK, FONT_COLLECTION } from './fonts';

export const AVAILABLE_FONTS = FONT_COLLECTION.map((f) => ({
  label: f.label,
  value: f.cssStack,
  category: f.category,
  bundled: f.bundled,
}));

export const FONT_SIZES_PT = [9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 36];

export const LINE_HEIGHT_OPTIONS = [
  { label: '1.15 · Compact', value: 1.15 },
  { label: '1.4 · Tight', value: 1.4 },
  { label: '1.65 · Scholarly', value: 1.65 },
  { label: '1.85 · Spacious', value: 1.85 },
  { label: '2.0 · Double', value: 2.0 },
];

export const DEFAULT_KEYBINDINGS: Record<string, string> = {
  newDoc: 'Ctrl+N',
  openDoc: 'Ctrl+O',
  saveDoc: 'Ctrl+S',
  saveAsDoc: 'Ctrl+Shift+S',
  printDoc: 'Ctrl+P',
  find: 'Ctrl+F',
  replace: 'Ctrl+H',
  undo: 'Ctrl+Z',
  redo: 'Ctrl+Y',
  bold: 'Ctrl+B',
  italic: 'Ctrl+I',
  underline: 'Ctrl+U',
  dirRtl: 'Ctrl+Shift+R',
  dirLtr: 'Ctrl+Shift+L',
  footnote: 'Ctrl+Alt+F',
  readMode: 'F11',
};

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  uiLanguage: 'he',
  uiDirection: 'rtl',
  theme: 'light',
  darkPaper: false,
  zoom: 100,
  defaultFont: DEFAULT_FONT_STACK,
  defaultFontSizePt: 13,
  defaultLineHeight: 1.65,
  defaultDirection: 'rtl',
  autosaveIntervalMs: 2500,
  authorName: 'Author',
  showExtendedBar: false,
  spellCheckOnType: true,
  aramaicStrictness: 'conservative',
  keybindings: { ...DEFAULT_KEYBINDINGS },
};

export const DEFAULT_CLIPS: QuickClip[] = [
  { id: 'c1', label: 'ב״ה', content: 'ב״ה' },
  { id: 'c2', label: 'בס״ד', content: 'בס״ד' },
  { id: 'c3', label: 'ע״ש', content: 'עיין שם (ע״ש)' },
  { id: 'c4', label: 'וצ״ע', content: 'וצריך עיון.' },
  { id: 'c5', label: 'ודוק', content: 'ודוק היטב.' },
  { id: 'c6', label: 'אכמ״ל', content: 'ואין כאן מקום להאריך.' },
  { id: 'c7', label: 'שליט״א', content: 'שליט״א' },
  { id: 'c8', label: 'זצ״ל', content: 'זצ״ל' },
];

export const DEFAULT_MACROS: KtavMacro[] = [
  {
    id: 'm-header',
    name: 'Insert BSD + Hebrew Date',
    actions: [
      { type: 'text', value: 'בס״ד' },
      { type: 'hebrew_date' },
      { type: 'separator' },
    ],
    createdAt: Date.now(),
  },
  {
    id: 'm-qa',
    name: 'Question & Answer Block',
    actions: [
      { type: 'heading', value: 'h2' },
      { type: 'text', value: 'שאלה:' },
      { type: 'heading', value: 'h2' },
      { type: 'text', value: 'תשובה:' },
      { type: 'heading', value: 'h2' },
      { type: 'text', value: 'מסקנה:' },
    ],
    createdAt: Date.now(),
  },
];

export interface DocumentTemplate {
  id: string;
  name: string;
  hebrewName: string;
  description: string;
  direction: 'rtl' | 'ltr';
  buildHtml: () => string;
}

export function formatHebrewDate(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('he-IL-u-ca-hebrew', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toLocaleDateString('he-IL');
  }
}

export function formatGregorianDate(date = new Date()): string {
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Preserved upstream Torah templates + bilingual scholarly template.
 */
export const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'halacha',
    name: 'Halachic Analysis',
    hebrewName: 'חידוש הלכתי',
    description: 'Structured question, sources, analysis, and ruling conclusion.',
    direction: 'rtl',
    buildHtml: () => `<p dir="rtl" style="text-align:right;font-size:10pt;color:#5b6270;">בס״ד · ${formatHebrewDate()}</p>
<h1 dir="rtl">[נושא ההלכה]</h1>
<hr/>
<h2 dir="rtl">שאלה</h2>
<p dir="rtl"><br></p>
<h2 dir="rtl">מקורות וביאור</h2>
<p dir="rtl"><br></p>
<h2 dir="rtl">תשובה</h2>
<p dir="rtl"><br></p>
<h2 dir="rtl">מסקנה להלכה</h2>
<p dir="rtl"><br></p>`,
  },
  {
    id: 'parasha',
    name: 'Parashah Chiddush',
    hebrewName: 'חידוש על הפרשה',
    description: 'Weekly Torah portion commentary with verse citation block.',
    direction: 'rtl',
    buildHtml: () => `<p dir="rtl" style="text-align:right;font-size:10pt;color:#5b6270;">בס״ד · ${formatHebrewDate()}</p>
<h1 dir="rtl">פרשת [שם הפרשה]</h1>
<blockquote dir="rtl">״[פסוק מהפרשה]״ (פרק א׳, פסוק א׳)</blockquote>
<hr/>
<h2 dir="rtl">חידוש וביאור</h2>
<p dir="rtl"><br></p>`,
  },
  {
    id: 'sugya',
    name: 'Talmudic Sugya',
    hebrewName: 'ביאור סוגיא',
    description: 'Core Gemara text, questions (kushyot), resolutions, and summary.',
    direction: 'rtl',
    buildHtml: () => `<p dir="rtl" style="text-align:right;font-size:10pt;color:#5b6270;">בס״ד · ${formatHebrewDate()}</p>
<h1 dir="rtl">ביאור הסוגיא — מסכת [שם המסכת] דף [ ]</h1>
<hr/>
<h2 dir="rtl">גוף הסוגיא</h2>
<p dir="rtl"><br></p>
<h2 dir="rtl">קושיות הראשונים</h2>
<ol dir="rtl"><li><br></li></ol>
<h2 dir="rtl">תירוצים ויישובים</h2>
<p dir="rtl"><br></p>
<h2 dir="rtl">סיכום השיטות</h2>
<p dir="rtl"><br></p>`,
  },
  {
    id: 'shiur',
    name: 'Shiur Notes',
    hebrewName: 'סיכום שיעור',
    description: 'Clean lecture notes with key takeaways and personal remarks.',
    direction: 'rtl',
    buildHtml: () => `<p dir="rtl" style="text-align:right;font-size:10pt;color:#5b6270;">${formatHebrewDate()} · ${formatGregorianDate()}</p>
<h1 dir="rtl">סיכום שיעור</h1>
<p dir="rtl"><strong>נושא:</strong> </p>
<p dir="rtl"><strong>מגיד שיעור:</strong> </p>
<hr/>
<h2 dir="rtl">עיקרי הדברים</h2>
<ul dir="rtl"><li><br></li></ul>
<h2 dir="rtl">הערות והרחבות</h2>
<p dir="rtl"><br></p>`,
  },
  {
    id: 'responsa',
    name: 'Responsa (Shut)',
    hebrewName: 'שאלה ותשובה',
    description: 'Concise classical She’elah u’Teshuvah layout.',
    direction: 'rtl',
    buildHtml: () => `<h2 dir="rtl">שאלה:</h2>
<p dir="rtl"><br></p>
<h2 dir="rtl">תשובה:</h2>
<p dir="rtl"><br></p>
<h2 dir="rtl">מסקנה:</h2>
<p dir="rtl"><br></p>`,
  },
  {
    id: 'bilingual',
    name: 'Bilingual Essay',
    hebrewName: 'מאמר דו-לשוני',
    description: 'Mixed Hebrew source quotes with English scholarly analysis.',
    direction: 'ltr',
    buildHtml: () => `<h1 dir="ltr">Essay Title</h1>
<p dir="ltr" style="color:#5b6270;font-size:10.5pt;">${formatGregorianDate()} · ${formatHebrewDate()}</p>
<hr/>
<h2 dir="ltr">Primary Source</h2>
<blockquote dir="rtl">״הֲוֵי מִתְאַבֵּק בַּעֲפַר רַגְלֵיהֶם, וֶהֱוֵי שׁוֹתֶה בַצָּמָא אֶת דִּבְרֵיהֶם.״ (אבות א׳, ד׳)</blockquote>
<h2 dir="ltr">Analysis</h2>
<p dir="ltr">Begin writing your English commentary here with seamless inline Hebrew citations such as רמב״ם (Rambam, 1138–1204).</p>`,
  },
];

export function createNewDocument(partial?: Partial<KtavDocument>): KtavDocument {
  const now = Date.now();
  return {
    id: `doc_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: 'Untitled Document',
    filePath: null,
    contentHtml: `<p dir="${partial?.direction === 'ltr' ? 'ltr' : 'rtl'}"><br></p>`,
    direction: 'rtl',
    pageSize: 'A4',
    margins: 'normal',
    columns: 1,
    pageBorder: false,
    footnotesCount: 0,
    endnotesCount: 0,
    tags: [],
    spellMode: 'auto',
    ignoredWords: [],
    scrollTop: 0,
    dirty: false,
    protected: false,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

export function createStarterDocument(): KtavDocument {
  return createNewDocument({
    title: 'חידושי תורה — מסכת ברכות',
    direction: 'rtl',
    footnotesCount: 1,
    contentHtml: `<p dir="rtl" style="font-size:10pt;color:#5b6270;">בס״ד · ${formatHebrewDate()}</p>
<h1 dir="rtl">ביאור סוגיית קריאת שמע של ערבית</h1>
<p dir="rtl">תנן בריש מסכת ברכות (דף ב׳ ע״א): ״מאימתי קורין את שמע בערבין — משעה שהכהנים נכנסים לאכול בתרומתן״.<sup class="ktav-fn-ref" data-fn="1">[1]</sup> ויש לעיין בטעם הדבר שתלה התנא זמן קריאת שמע באכילת תרומה ולא נקט בפשטות ״מצאת הכוכבים״.</p>
<h2 dir="rtl">א. שיטת רש״י והתוספות</h2>
<p dir="rtl">כתב רש״י דאגב אורחיה קמ״ל דכפרה לא מעכבא באכילת תרומה, וכדאמרינן בגמרא (דף ב׳ ע״ב). וראה עוד בדברי התוספות (ד״ה מאימתי) שהאריכו ביישוב סתירת המשנה לברייתא ד״משעה שעני נכנס לאכול פתו במלח״.</p>
<blockquote dir="rtl">״ומשעה שהכהנים זכאין לאכול בתרומתן — היינו צאת הכוכבים, שהוא זמן ביאת השמש האמור בפרשת אמור.״</blockquote>
<h2 dir="rtl">ב. הערה דו-לשונית (Bilingual Note)</h2>
<p dir="ltr">Note how Ktav preserves independent paragraph directionality: this English paragraph stays cleanly left-to-right even when quoting Hebrew sources like רמב״ם (Hilchot Kriat Shema 1:9) and page numbers (2a–2b).</p>
<div class="ktav-fn-section" dir="rtl"><p dir="rtl"><strong>[1]</strong> עיין משנה ברורה סימן רל״ה ס״ק א׳, וביאור הלכה שם ד״ה משעה.</p></div>`,
  });
}

export function countDocumentStats(html: string): {
  words: number;
  chars: number;
  charsNoSpaces: number;
  pages: number;
} {
  const plain = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .trim();

  const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
  const chars = plain.length;
  const charsNoSpaces = plain.replace(/\s+/g, '').length;
  const explicitBreaks = (html.match(/ktav-page-break/g) || []).length;
  const pages = Math.max(1, explicitBreaks + Math.ceil(Math.max(1, words) / 420));
  return { words, chars, charsNoSpaces, pages };
}

export function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Strips script/event-handler payloads when importing untrusted external HTML.
 */
export function sanitizeImportedHtml(raw: string): string {
  if (typeof DOMParser === 'undefined') return raw;
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${raw}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement;
  root.querySelectorAll(
    'script, iframe, object, embed, form, meta, link, base, style, svg, math, audio, video, source, track'
  ).forEach((n) => n.remove());

  root.querySelectorAll('*').forEach((el) => {
    Array.from(el.attributes).forEach((attr) => {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim();
      const lower = value.toLowerCase();
      if (
        name.startsWith('on') ||
        ['srcdoc', 'formaction', 'action', 'srcset', 'poster', 'xlink:href'].includes(name)
      ) {
        el.removeAttribute(attr.name);
        return;
      }
      if (name === 'href') {
        const safe =
          lower.startsWith('#') ||
          lower.startsWith('https://') ||
          lower.startsWith('http://') ||
          lower.startsWith('mailto:') ||
          lower.startsWith('tel:');
        if (!safe) el.removeAttribute(attr.name);
      } else if (name === 'src') {
        // Imported document images are embedded as data URIs; never load arbitrary local or remote files.
        if (!/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(value)) {
          el.removeAttribute(attr.name);
          if (el.tagName.toLowerCase() === 'img') {
            const altText = el.getAttribute('alt') || '';
            el.replaceWith(doc.createTextNode(altText));
          }
        }
      } else if (
        name === 'style' &&
        /url\s*\(|expression\s*\(|@import|behavior\s*:|-moz-binding/i.test(value)
      ) {
        el.removeAttribute(attr.name);
      }
    });
  });
  return root.innerHTML;
}
