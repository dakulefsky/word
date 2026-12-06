import type { FontCategory, FontDefinition } from '../types/ktav';

export const FONT_CATEGORY_LABELS: Record<FontCategory, string> = {
  'hebrew-traditional': 'Traditional Hebrew',
  'hebrew-modern': 'Modern Hebrew',
  'english-serif': 'English Serif',
  'english-sans': 'English Sans-Serif',
};

export const FONT_CATEGORY_ORDER: FontCategory[] = [
  'hebrew-traditional',
  'hebrew-modern',
  'english-serif',
  'english-sans',
];

/**
 * Curated offline-ready font collection with intentional dual-script fallback stacks.
 * Every bundled webfont uses SIL OFL 1.1 or MIT — zero AGPL/GPL or restricted assets.
 * Windows system fonts are retained with high-quality offline fallbacks for cross-platform preview.
 */
export const FONT_COLLECTION: FontDefinition[] = [
  // ── Traditional Hebrew ──
  {
    id: 'frank-ruhl-libre',
    label: 'Frank Ruhl Libre',
    hebrewLabel: 'פרנק ריהל',
    category: 'hebrew-traditional',
    cssStack: '"Frank Ruhl Libre", "Source Serif 4", "David", serif',
    wordAsciiFont: 'Georgia',
    wordCsFont: 'Frank Ruhl Libre',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'אבג · ברכות',
    sampleDir: 'rtl',
  },
  {
    id: 'david-libre',
    label: 'David Libre',
    hebrewLabel: 'דוד ליברה',
    category: 'hebrew-traditional',
    cssStack: '"David Libre", "David", "Source Serif 4", serif',
    wordAsciiFont: 'Times New Roman',
    wordCsFont: 'David Libre',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'אבג · תורה',
    sampleDir: 'rtl',
  },
  {
    id: 'noto-serif-hebrew',
    label: 'Noto Serif Hebrew',
    hebrewLabel: 'נוטו סריף',
    category: 'hebrew-traditional',
    cssStack: '"Noto Serif Hebrew", "Source Serif 4", "Frank Ruhl Libre", serif',
    wordAsciiFont: 'Source Serif 4',
    wordCsFont: 'Noto Serif Hebrew',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'אבג · הֲלָכָה',
    sampleDir: 'rtl',
  },
  {
    id: 'noto-rashi-hebrew',
    label: 'Noto Rashi Hebrew',
    hebrewLabel: 'כתב רש״י',
    category: 'hebrew-traditional',
    cssStack: '"Noto Rashi Hebrew", "Frank Ruhl Libre", serif',
    wordAsciiFont: 'EB Garamond',
    wordCsFont: 'Noto Rashi Hebrew',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'ד״ה מאימתי',
    sampleDir: 'rtl',
  },
  {
    id: 'tinos',
    label: 'Tinos',
    hebrewLabel: 'טינוס',
    category: 'hebrew-traditional',
    cssStack: '"Tinos", "Times New Roman", "David Libre", serif',
    wordAsciiFont: 'Tinos',
    wordCsFont: 'Tinos',
    bundled: true,
    license: 'Apache 2.0 / OFL 1.1',
    sample: 'אבג · Aa',
    sampleDir: 'rtl',
  },
  {
    id: 'david-sys',
    label: 'David',
    hebrewLabel: 'דוד (מערכת)',
    category: 'hebrew-traditional',
    cssStack: '"David", "David Libre", "Times New Roman", serif',
    wordAsciiFont: 'Times New Roman',
    wordCsFont: 'David',
    bundled: false,
    license: 'Windows System Font',
    sample: 'אבג · גמרא',
    sampleDir: 'rtl',
  },
  {
    id: 'narkisim-sys',
    label: 'Narkisim',
    hebrewLabel: 'נרקיסים',
    category: 'hebrew-traditional',
    cssStack: '"Narkisim", "Noto Serif Hebrew", "Frank Ruhl Libre", serif',
    wordAsciiFont: 'Georgia',
    wordCsFont: 'Narkisim',
    bundled: false,
    license: 'Windows System Font',
    sample: 'אבג · משנה',
    sampleDir: 'rtl',
  },
  {
    id: 'guttman-vilna-sys',
    label: 'Guttman Vilna',
    hebrewLabel: 'גוטמן וילנא',
    category: 'hebrew-traditional',
    cssStack: '"Guttman Vilna", "Frank Ruhl Libre", "David Libre", serif',
    wordAsciiFont: 'Times New Roman',
    wordCsFont: 'Guttman Vilna',
    bundled: false,
    license: 'Windows/Office System Font',
    sample: 'אבג · סוגיא',
    sampleDir: 'rtl',
  },

  // ── Modern Hebrew ──
  {
    id: 'heebo',
    label: 'Heebo',
    hebrewLabel: 'היבו',
    category: 'hebrew-modern',
    cssStack: '"Heebo", "Plus Jakarta Sans", "Arial", sans-serif',
    wordAsciiFont: 'Calibri',
    wordCsFont: 'Heebo',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'אבג · כתיבה',
    sampleDir: 'rtl',
  },
  {
    id: 'assistant',
    label: 'Assistant',
    hebrewLabel: 'אסיסטנט',
    category: 'hebrew-modern',
    cssStack: '"Assistant", "DM Sans", "Heebo", sans-serif',
    wordAsciiFont: 'Assistant',
    wordCsFont: 'Assistant',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'אבג · סיכום',
    sampleDir: 'rtl',
  },
  {
    id: 'ibm-plex-sans-hebrew',
    label: 'IBM Plex Sans Hebrew',
    hebrewLabel: 'פלקס עברי',
    category: 'hebrew-modern',
    cssStack: '"IBM Plex Sans Hebrew", "DM Sans", "Heebo", sans-serif',
    wordAsciiFont: 'IBM Plex Sans',
    wordCsFont: 'IBM Plex Sans Hebrew',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'אבג · ביאור',
    sampleDir: 'rtl',
  },
  {
    id: 'miriam-libre',
    label: 'Miriam Libre',
    hebrewLabel: 'מרים ליברה',
    category: 'hebrew-modern',
    cssStack: '"Miriam Libre", "Miriam", "Heebo", sans-serif',
    wordAsciiFont: 'Arial',
    wordCsFont: 'Miriam Libre',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'אבג · מרים',
    sampleDir: 'rtl',
  },
  {
    id: 'rubik',
    label: 'Rubik',
    hebrewLabel: 'רוביק',
    category: 'hebrew-modern',
    cssStack: '"Rubik", "Plus Jakarta Sans", "Heebo", sans-serif',
    wordAsciiFont: 'Rubik',
    wordCsFont: 'Rubik',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'אבג · כותרת',
    sampleDir: 'rtl',
  },
  {
    id: 'alef',
    label: 'Alef',
    hebrewLabel: 'אלף',
    category: 'hebrew-modern',
    cssStack: '"Alef", "Assistant", "Arial", sans-serif',
    wordAsciiFont: 'Alef',
    wordCsFont: 'Alef',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'אבג · מאמר',
    sampleDir: 'rtl',
  },
  {
    id: 'selawik',
    label: 'Selawik',
    category: 'hebrew-modern',
    cssStack: '"Selawik", "Segoe UI", "Assistant", sans-serif',
    wordAsciiFont: 'Segoe UI',
    wordCsFont: 'Selawik',
    bundled: true,
    license: 'MIT / SIL OFL',
    sample: 'Aa · אבג',
    sampleDir: 'ltr',
  },
  {
    id: 'miriam-sys',
    label: 'Miriam',
    hebrewLabel: 'מרים (מערכת)',
    category: 'hebrew-modern',
    cssStack: '"Miriam", "Miriam Libre", "Arial", sans-serif',
    wordAsciiFont: 'Arial',
    wordCsFont: 'Miriam',
    bundled: false,
    license: 'Windows System Font',
    sample: 'אבג · הערה',
    sampleDir: 'rtl',
  },

  // ── English Serif (paired with scholarly Hebrew serif fallback) ──
  {
    id: 'eb-garamond',
    label: 'EB Garamond',
    category: 'english-serif',
    cssStack: '"EB Garamond", "Frank Ruhl Libre", "David Libre", Georgia, serif',
    wordAsciiFont: 'EB Garamond',
    wordCsFont: 'Frank Ruhl Libre',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'Aa · Commentary',
    sampleDir: 'ltr',
  },
  {
    id: 'source-serif-4',
    label: 'Source Serif 4',
    category: 'english-serif',
    cssStack: '"Source Serif 4", "Noto Serif Hebrew", "Frank Ruhl Libre", Georgia, serif',
    wordAsciiFont: 'Source Serif 4',
    wordCsFont: 'Noto Serif Hebrew',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'Aa · Manuscript',
    sampleDir: 'ltr',
  },
  {
    id: 'lora',
    label: 'Lora',
    category: 'english-serif',
    cssStack: '"Lora", "Frank Ruhl Libre", Georgia, serif',
    wordAsciiFont: 'Lora',
    wordCsFont: 'Frank Ruhl Libre',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'Aa · Editorial',
    sampleDir: 'ltr',
  },
  {
    id: 'georgia-sys',
    label: 'Georgia',
    category: 'english-serif',
    cssStack: '"Georgia", "Source Serif 4", "Frank Ruhl Libre", serif',
    wordAsciiFont: 'Georgia',
    wordCsFont: 'David',
    bundled: false,
    license: 'System Font',
    sample: 'Aa · Classic',
    sampleDir: 'ltr',
  },
  {
    id: 'times-sys',
    label: 'Times New Roman',
    category: 'english-serif',
    cssStack: '"Times New Roman", "Tinos", "David Libre", serif',
    wordAsciiFont: 'Times New Roman',
    wordCsFont: 'David',
    bundled: false,
    license: 'System Font',
    sample: 'Aa · Academic',
    sampleDir: 'ltr',
  },

  // ── English Sans-Serif (paired with crisp Hebrew sans fallback) ──
  {
    id: 'plus-jakarta-sans',
    label: 'Plus Jakarta Sans',
    category: 'english-sans',
    cssStack: '"Plus Jakarta Sans", "Heebo", "Assistant", sans-serif',
    wordAsciiFont: 'Plus Jakarta Sans',
    wordCsFont: 'Heebo',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'Aa · Modern',
    sampleDir: 'ltr',
  },
  {
    id: 'dm-sans',
    label: 'DM Sans',
    category: 'english-sans',
    cssStack: '"DM Sans", "Assistant", "Heebo", sans-serif',
    wordAsciiFont: 'DM Sans',
    wordCsFont: 'Assistant',
    bundled: true,
    license: 'SIL OFL 1.1',
    sample: 'Aa · Clean',
    sampleDir: 'ltr',
  },
  {
    id: 'arial-sys',
    label: 'Arial',
    category: 'english-sans',
    cssStack: '"Arial", "Heebo", "Assistant", sans-serif',
    wordAsciiFont: 'Arial',
    wordCsFont: 'Arial',
    bundled: false,
    license: 'System Font',
    sample: 'Aa · Standard',
    sampleDir: 'ltr',
  },
];

export const DEFAULT_FONT_STACK = FONT_COLLECTION[0].cssStack;

export function findFontByCss(rawFont: string | null | undefined): FontDefinition | null {
  if (!rawFont) return null;
  const first = rawFont.split(',')[0]?.replace(/['"]/g, '').trim().toLowerCase();
  if (!first) return null;
  return (
    FONT_COLLECTION.find(
      (f) =>
        f.label.toLowerCase() === first ||
        f.cssStack.toLowerCase() === rawFont.trim().toLowerCase() ||
        f.cssStack.split(',')[0]?.replace(/['"]/g, '').trim().toLowerCase() === first
    ) || null
  );
}

export function resolveWordFontPair(rawFont: string | null | undefined): {
  ascii: string;
  cs: string;
} {
  const match = findFontByCss(rawFont);
  if (match) {
    return { ascii: match.wordAsciiFont, cs: match.wordCsFont };
  }
  const clean = rawFont?.split(',')[0]?.replace(/['"]/g, '').trim();
  if (clean && clean !== 'inherit') {
    return { ascii: clean, cs: clean };
  }
  return { ascii: 'Georgia', cs: 'David' };
}
