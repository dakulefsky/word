import nspell from 'nspell';
import type { AramaicStrictness, SpellIssue, SpellLanguage, SpellMode } from '../types/ktav';
import {
  ARAMAIC_LEXICON,
  getAramaicLexiconSize,
  isKnownAramaicWord,
  looksAramaicToken,
} from './aramaicLexicon';

/**
 * Multi-Language Offline Spell-Checking Engine for Ktav (כתב)
 *
 * Supports three distinct language layers — 100% offline, zero AI transmission,
 * and zero AGPL/GPL dependencies (Hspell intentionally excluded due to AGPLv3):
 *   1. English — `nspell` (MIT) + `dictionary-en` SCOWL (MIT AND BSD) + Judaica terms
 *   2. Hebrew / לשון הקודש — Bundled 102,465-entry Torah dictionary + compound prefix,
 *      suffix, final-letter, acronym/gematria, niqqud, and plene/defective morphology
 *   3. Rabbinic Aramaic / ארמית — Dedicated Babylonian/Palestinian Talmudic lexicon,
 *      proclitic/suffix analyzer, and conservative variant spelling normalization
 */

const HEBREW_LETTERS = 'אבגדהוזחטיכלמנסעפצקרשתךםןףץ';

/** Combined single and compound Hebrew proclitic prefix chains (longest-first) */
const HEBREW_PREFIX_CHAINS = [
  'ולכש', 'ומש', 'וכש', 'ובה', 'ולה', 'ומה', 'וכה', 'שבה', 'שלה', 'שמה', 'שכה', 'לכש',
  'וב', 'ול', 'ומ', 'וכ', 'וה', 'וש', 'שב', 'של', 'שמ', 'שכ', 'שה', 'כש', 'מש', 'לכ',
  'מה', 'לה', 'בה', 'כה', 'ש', 'ה', 'ו', 'ב', 'כ', 'ל', 'מ', 'ד',
];

const SINGLE_PREFIXES = ['ד', 'ו', 'ב', 'כ', 'ל', 'מ', 'ה', 'ש'];

const HEBREW_SUFFIXES = [
  'ותיהם', 'ותיהן', 'ותיכם', 'ותינו', 'יהם', 'יהן', 'יכם', 'יכן', 'ינו',
  'כם', 'כן', 'הם', 'הן', 'תם', 'תן', 'תי', 'תה', 'נו', 'ים', 'ות',
  'יו', 'יה', 'יך', 'יי', 'ה', 'ו', 'י', 'ך', 'ם', 'ן',
];

const MEDIAL_TO_FINAL: Record<string, string> = {
  כ: 'ך',
  מ: 'ם',
  נ: 'ן',
  פ: 'ף',
  צ: 'ץ',
};

/** Common English Judaica & Torah scholarly transliterations */
const ENGLISH_JUDAICA_TERMS = [
  'ktav', 'torah', 'talmud', 'talmudic', 'gemara', 'mishna', 'mishnah', 'mishnaic',
  'halacha', 'halakha', 'halachic', 'halakhic', 'aggadah', 'aggadic', 'midrash', 'midrashic',
  'tanakh', 'tanach', 'chumash', 'humash', 'siddur', 'machzor', 'mahzor', 'sefer', 'sefarim',
  'parasha', 'parashah', 'parsha', 'parshat', 'haftarah', 'shiur', 'shiurim', 'chiddush',
  'chiddushim', 'sugya', 'sugyot', 'kushya', 'kushyot', 'terutz', 'machloket', 'shita',
  'shitot', 'sevara', 'psak', 'poskim', 'posek', 'responsa', 'teshuvah', 'teshuvot', 'shut',
  'rishonim', 'rishon', 'acharonim', 'acharon', 'geonim', 'gaon', 'amoraim', 'amora', 'amoraic',
  'tannaim', 'tanna', 'tannaic', 'savoraim', 'baraita', 'beraita', 'tosefta', 'targum',
  'targumim', 'onkelos', 'yonatan', 'bavli', 'yerushalmi', 'rashi', 'tosafot', 'tosafists',
  'rambam', 'ramban', 'rashba', 'ritva', 'rashbam', 'raavad', 'rosh', 'tur', 'shulchan',
  'shulhan', 'aruch', 'arukh', 'rema', 'mechaber', 'taz', 'shach', 'magen', 'avraham',
  'berurah', 'brurah', 'biur', 'chazon', 'ish', 'maharsha', 'maharal', 'maharshal',
  'vilna', 'brisk', 'brisker', 'chofetz', 'chaim', 'igrot', 'moshe', 'yabia', 'omer',
  'kuzari', 'moreh', 'nevuchim', 'tanya', 'zohar', 'kabbalah', 'kabbalistic', 'sefirot',
  'niqqud', 'nikkud', 'nekudot', 'geresh', 'gershayim', 'maqaf', 'gematria', 'masorah',
  'masoretic', 'ktiv', 'male', 'chaser', 'hashem', 'mitzvah', 'mitzvot', 'mitzwot', 'aveirah',
  'tzedakah', 'chesed', 'kiddush', 'havdalah', 'tefillin', 'tzitzit', 'mezuzah', 'tallit',
  'shabbat', 'shabbos', 'pesach', 'shavuot', 'sukkot', 'sukkah', 'chanukah', 'hanukkah',
  'purim', 'rosh', 'hashanah', 'yom', 'kippur', 'tov', 'chol', 'hamoed', 'tisha',
  'kriat', 'shema', 'amidah', 'shemoneh', 'esrei', 'minyan', 'daven', 'davening', 'birkhat',
  'birkat', 'hamazon', 'brachot', 'berachot', 'berakhot', 'hilchot', 'hilkhot', 'siman',
  'seif', 'katan', 'daf', 'yomi', 'siyum', 'yeshiva', 'yeshivot', 'kollel', 'beit', 'beis',
  'heter', 'issur', 'mutar', 'assur', 'chiyuv', 'patur', 'kasher', 'kosher', 'treif',
  'kashrut', 'niddah', 'mikveh', 'mikvah', 'kiddushin', 'ketubot', 'gittin', 'yevamot',
  'nedarim', 'nazir', 'sotah', 'bava', 'kamma', 'kama', 'metzia', 'batra', 'sanhedrin',
  'makkot', 'shevuot', 'avodah', 'zarah', 'horayot', 'zevachim', 'menachot', 'chullin',
  'bechorot', 'arachin', 'temurah', 'keritot', 'meilah', 'tamid', 'pesachim', 'beitzah',
  'taanit', 'megillah', 'moed', 'chagigah', 'eruvin', 'yoma', 'shekalim', 'avot', 'pirkei',
  'orach', 'yoreh', 'deah', 'even', 'haezer', 'choshen', 'mishpat', 'seder', 'masechet',
  'amud', 'perek', 'pasuk', 'pesukim', 'dibbur', 'hamatchil', 'kal', 'vachomer', 'gezeirah',
  'shavah', 'sofer', 'stam', 'otzaria', 'docx', 'openxml', 'bidi', 'rtl', 'ltr',
];

/** Common rabbinic Hebrew words/acronyms ensured present */
const RABBINIC_HEBREW_EXTRAS = new Set([
  'בס"ד', 'ב"ה', 'רש"י', 'רמב"ם', 'רמב"ן', 'רשב"א', 'ריטב"א', 'רשב"ם', 'ראב"ד', 'רא"ש',
  'רי"ף', 'שו"ע', 'או"ח', 'יו"ד', 'אה"ע', 'חו"מ', 'מ"ב', 'ביה"ל', 'שעה"צ', 'ס"ק', 'ד"ה',
  'ע"א', 'ע"ב', 'ע"ש', 'ע"כ', 'עכ"ל', 'עכ"פ', 'קמ"ל', 'אכמ"ל', 'וצ"ע', 'צ"ע', 'צ"ל',
  'וצ"ל', 'שליט"א', 'זצ"ל', 'ז"ל', 'וז"ל', 'ע"ה', 'תוס\'', 'סי\'', 'פי\'', 'מתני\'', 'גמ\'',
  'וכו\'', 'וגו\'', 'ר\'', 'לכאו\'', 'דו"ק', 'ודו"ק', 'נ"מ', 'ה"מ', 'ה"נ', 'מ"מ', 'א"כ',
  'א"ת', 'וא"ת', 'י"ל', 'וי"ל', 'ס"ד', 'קס"ד', 'ש"מ', 'ת"ש', 'ת"ר', 'אע"ג', 'אע"פ',
  'ע"י', 'ע"פ', 'ע"ג', 'ע"ד', 'ק"ו', 'גז"ש', 'ק"ש', 'יו"ט', 'ר"ה', 'חוה"מ', 'בהמ"ק',
  'משא"כ', 'בע"כ', 'לע"ד', 'נלע"ד', 'אי"ה', 'בע"ה', 'ר"ת', 'ר"ל', 'מ"ד', 'למ"ד', 'כמ"ד',
  'ת"ק', 'חכמינו', 'קורין', 'בערבין', 'בתרומתן', 'ערבית', 'שחרית', 'מנחה', 'מוסף',
  'נעילה', 'דו-לשונית', 'סוגיית', 'הלכתי', 'הלכתית', 'תלמודי', 'תלמודית', 'מסקנה',
  'שיטות', 'ראשונים', 'אחרונים', 'קושיות', 'תירוצים', 'יישובים', 'חידושי', 'חידושים',
  'להלכה', 'מגיד', 'שיעור', 'מקורות', 'ביאור', 'תשובה', 'שאלה', 'פרשת', 'מסכת',
]);

// Combined tokenizer matching either Hebrew-script words or English Latin words
const TOKEN_RE =
  /([א-ת][א-ת\u0591-\u05C7׳״"'\u200D]*)|([A-Za-z](?:[A-Za-z'’-]*[A-Za-z])?)/g;

const HEBREW_CHAR_RE = /[א-ת]/;

let _enSpell: ReturnType<typeof nspell> | null = null;
let _enLoading: Promise<boolean> | null = null;

/**
 * Loads the bundled offline SCOWL English dictionary (MIT AND BSD) via nspell (MIT).
 * Safe to call multiple times; caches the initialized engine.
 */
export async function initEnglishDictionary(override?: {
  aff: string;
  dic: string;
}): Promise<boolean> {
  if (override) {
    _enSpell = nspell(override.aff, override.dic);
    for (const w of ENGLISH_JUDAICA_TERMS) {
      _enSpell.add(w);
      _enSpell.add(w[0].toUpperCase() + w.slice(1));
    }
    return true;
  }
  if (_enSpell) return true;
  if (_enLoading) return _enLoading;

  _enLoading = (async () => {
    try {
      const [affRes, dicRes] = await Promise.all([
        fetch('/vendor/en/index.aff'),
        fetch('/vendor/en/index.dic'),
      ]);
      if (!affRes.ok || !dicRes.ok) return false;
      const [aff, dic] = await Promise.all([affRes.text(), dicRes.text()]);
      _enSpell = nspell(aff, dic);
      for (const w of ENGLISH_JUDAICA_TERMS) {
        _enSpell.add(w);
        _enSpell.add(w[0].toUpperCase() + w.slice(1));
      }
      return true;
    } catch {
      return false;
    }
  })();

  return _enLoading;
}

export function isEnglishDictLoaded(): boolean {
  return _enSpell !== null;
}

export function isTorahDictLoaded(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window._torahDict) &&
    typeof window._torahDict!.has === 'function' &&
    window._torahDict!.size > 0
  );
}

export function getDictionaryStatus(): {
  hebrewLoaded: boolean;
  hebrewSize: number;
  aramaicSize: number;
  englishLoaded: boolean;
} {
  return {
    hebrewLoaded: isTorahDictLoaded(),
    hebrewSize: isTorahDictLoaded() ? window._torahDict!.size : 0,
    aramaicSize: getAramaicLexiconSize(),
    englishLoaded: isEnglishDictLoaded(),
  };
}

export function getTorahDictSize(): number {
  return isTorahDictLoaded() ? window._torahDict!.size : 0;
}

export function normalizeHebrewWord(word: string): string {
  return word
    .replace(/[\u0591-\u05C7]/g, '') // strip cantillation & niqqud
    .replace(/\u200D/g, '')
    .replace(/״/g, '"')
    .replace(/׳/g, "'")
    .replace(/^['"]+|['"]+$/g, '');
}

export function normalizeEnglishWord(word: string): string {
  return word.replace(/’/g, "'").replace(/^'+|'+$/g, '');
}

export function normalizePersonalWord(word: string): string {
  const trimmed = word.trim();
  if (HEBREW_CHAR_RE.test(trimmed)) return normalizeHebrewWord(trimmed);
  return normalizeEnglishWord(trimmed).toLowerCase();
}

function toFinalHebrew(stem: string): string {
  if (!stem) return stem;
  const last = stem[stem.length - 1];
  return MEDIAL_TO_FINAL[last] ? stem.slice(0, -1) + MEDIAL_TO_FINAL[last] : stem;
}

/** Recognizes traditional Hebrew numerals / gematria (e.g., א׳, ב׳, כ״ג, רל״ה, תשפ״ז) */
function isHebrewGematriaOrAcronym(rawWord: string, clean: string): boolean {
  // Single or multi-letter Hebrew numeral ending with geresh (e.g. ב׳, סי׳)
  if (/^[א-ת]{1,4}[׳']$/.test(rawWord)) return true;
  // Standard acronym containing internal gershayim (e.g. רש״י, שו״ע, רל״ה, ס״ק, ע״א)
  if (/^[א-ת]{1,5}[״"][א-ת]{1,2}$/.test(clean)) return true;
  // Acronym with leading single-letter prefix + gershayim (e.g. ורש״י, בשו״ע, דרמב״ם)
  if (/^[דובכלמהש][א-ת]{1,5}[״"][א-ת]{1,2}$/.test(clean)) return true;
  return false;
}

function lookupBaseHebrew(candidate: string, dict: Set<string>, customDict: Set<string>): boolean {
  if (!candidate || candidate.length < 2) return false;
  if (dict.has(candidate) || customDict.has(candidate) || RABBINIC_HEBREW_EXTRAS.has(candidate)) {
    return true;
  }
  const fin = toFinalHebrew(candidate);
  if (fin !== candidate && (dict.has(fin) || customDict.has(fin))) return true;
  // Upstream Torah dictionary prefix construction rule (ד/ו/ב/כ/ל/מ/ה/ש)
  for (const p of SINGLE_PREFIXES) {
    if (dict.has(p + candidate)) return true;
    if (fin !== candidate && dict.has(p + fin)) return true;
  }
  return false;
}

/**
 * Enhanced Hebrew / לשון הקודש morphological word check.
 * Handles niqqud, acronyms, gematria, compound prefixes, suffixes, final letters,
 * and conservative Ktiv Male / Ktiv Chaser (plene/defective) variants.
 */
export function isKnownHebrewWord(
  rawWord: string,
  customDict: Set<string>,
  baseDict?: Set<string>
): boolean {
  const dict = baseDict || (typeof window !== 'undefined' ? window._torahDict : undefined);
  const clean = normalizeHebrewWord(rawWord);
  if (!clean || clean.length <= 1) return true;
  if (customDict.has(clean) || customDict.has(rawWord)) return true;
  if (RABBINIC_HEBREW_EXTRAS.has(clean)) return true;
  if (isHebrewGematriaOrAcronym(rawWord, clean)) return true;
  if (!dict) return true;

  if (lookupBaseHebrew(clean, dict, customDict)) return true;

  // Compound proclitic prefix stripping
  for (const pre of HEBREW_PREFIX_CHAINS) {
    if (clean.startsWith(pre) && clean.length - pre.length >= 2) {
      const rest = clean.slice(pre.length);
      if (lookupBaseHebrew(rest, dict, customDict)) return true;

      // Prefix + suffix stripping
      for (const suf of HEBREW_SUFFIXES) {
        if (rest.endsWith(suf) && rest.length - suf.length >= 2) {
          const core = rest.slice(0, -suf.length);
          if (lookupBaseHebrew(core, dict, customDict)) return true;
          if (core.length >= 2 && lookupBaseHebrew(core + 'ה', dict, customDict)) return true;
        }
      }
    }
  }

  // Suffix-only stripping
  for (const suf of HEBREW_SUFFIXES) {
    if (clean.endsWith(suf) && clean.length - suf.length >= 2) {
      const core = clean.slice(0, -suf.length);
      if (lookupBaseHebrew(core, dict, customDict)) return true;
      if (core.length >= 2 && lookupBaseHebrew(core + 'ה', dict, customDict)) return true;
    }
  }

  // Conservative Ktiv Male / Ktiv Chaser normalization (only for words >= 4 chars)
  if (clean.length >= 4) {
    if (clean.includes('יי') && lookupBaseHebrew(clean.replace(/יי/g, 'י'), dict, customDict)) {
      return true;
    }
    if (clean.includes('וו') && lookupBaseHebrew(clean.replace(/וו/g, 'ו'), dict, customDict)) {
      return true;
    }
  }

  return false;
}

export function isKnownEnglishWord(rawWord: string, customDict: Set<string>): boolean {
  const clean = normalizeEnglishWord(rawWord);
  if (!clean || clean.length <= 1) return true;
  // Skip ALL-CAPS short acronyms (e.g. DOCX, RTL, LTR, USB, PDF, HTML)
  if (/^[A-Z]{2,6}$/.test(clean)) return true;
  if (customDict.has(clean.toLowerCase()) || customDict.has(clean)) return true;
  if (!_enSpell) return true;

  // Handle hyphenated words piece-by-piece
  if (clean.includes('-')) {
    const parts = clean.split('-').filter(Boolean);
    return parts.every((p) => isKnownEnglishWord(p, customDict));
  }

  if (_enSpell.correct(clean)) return true;
  if (_enSpell.correct(clean.toLowerCase())) return true;
  // Possessive handling (e.g. Rashi's, Rambam's)
  if (clean.endsWith("'s") && clean.length > 3) {
    return isKnownEnglishWord(clean.slice(0, -2), customDict);
  }
  return false;
}

export interface TokenCheckResult {
  valid: boolean;
  language: SpellLanguage;
  clean: string;
}

export function checkToken(
  rawWord: string,
  mode: SpellMode,
  customDict: Set<string>,
  ignoredDocWords: Set<string>,
  aramaicStrictness: AramaicStrictness = 'conservative',
  baseDict?: Set<string>
): TokenCheckResult {
  const isHebScript = HEBREW_CHAR_RE.test(rawWord);
  const clean = isHebScript
    ? normalizeHebrewWord(rawWord)
    : normalizeEnglishWord(rawWord).toLowerCase();

  if (mode === 'off' || !clean || clean.length <= 1) {
    return { valid: true, language: isHebScript ? 'he' : 'en', clean };
  }

  if (ignoredDocWords.has(clean) || customDict.has(clean)) {
    return { valid: true, language: isHebScript ? 'he' : 'en', clean };
  }

  const dict = baseDict || (typeof window !== 'undefined' ? window._torahDict : undefined);

  if (!isHebScript) {
    if (mode === 'he' || mode === 'arc') {
      return { valid: true, language: 'en', clean };
    }
    return {
      valid: isKnownEnglishWord(rawWord, customDict),
      language: 'en',
      clean,
    };
  }

  // Hebrew-script token
  if (mode === 'en') {
    return { valid: true, language: 'he', clean };
  }

  if (mode === 'he') {
    return {
      valid: isKnownHebrewWord(rawWord, customDict, dict),
      language: 'he',
      clean,
    };
  }

  if (mode === 'arc') {
    // Dedicated Aramaic mode — also accepts standard rabbinic abbreviations/gematria
    const valid =
      isHebrewGematriaOrAcronym(rawWord, clean) ||
      isKnownAramaicWord(clean, aramaicStrictness, dict);
    return { valid, language: 'arc', clean };
  }

  // Auto mode: valid if recognized by Hebrew OR Rabbinic Aramaic
  if (isKnownHebrewWord(rawWord, customDict, dict)) {
    return { valid: true, language: 'he', clean };
  }
  if (isKnownAramaicWord(clean, aramaicStrictness, dict)) {
    return { valid: true, language: 'arc', clean };
  }
  return {
    valid: false,
    language: looksAramaicToken(clean) ? 'arc' : 'he',
    clean,
  };
}

/** Fast edit-distance-1 suggestions for Hebrew / Aramaic */
export function getHebrewOrAramaicSuggestions(
  rawWord: string,
  language: 'he' | 'arc',
  customDict: Set<string>,
  limit = 5,
  baseDict?: Set<string>
): string[] {
  const dict = baseDict || (typeof window !== 'undefined' ? window._torahDict : undefined);
  const clean = normalizeHebrewWord(rawWord);
  if (!clean) return [];

  const found: string[] = [];
  const seen = new Set<string>([clean]);

  const isCandidateValid = (cand: string): boolean => {
    if (customDict.has(cand)) return true;
    if (language === 'arc') {
      if (ARAMAIC_LEXICON.has(cand)) return true;
      if (dict && dict.has(cand)) return true;
      return false;
    }
    if (dict && dict.has(cand)) return true;
    if (ARAMAIC_LEXICON.has(cand)) return true;
    return false;
  };

  const tryCandidate = (cand: string) => {
    if (found.length >= limit || seen.has(cand) || cand.length < 2) return;
    seen.add(cand);
    if (isCandidateValid(cand)) {
      found.push(cand);
    }
  };

  // 0. If Aramaic, prioritize -א/-ה final swap
  if (clean.endsWith('א')) tryCandidate(clean.slice(0, -1) + 'ה');
  if (clean.endsWith('ה')) tryCandidate(clean.slice(0, -1) + 'א');

  // 1. Adjacent transpositions
  for (let i = 0; i < clean.length - 1; i++) {
    tryCandidate(clean.slice(0, i) + clean[i + 1] + clean[i] + clean.slice(i + 2));
  }

  // 2. Single-letter deletions
  for (let i = 0; i < clean.length; i++) {
    tryCandidate(clean.slice(0, i) + clean.slice(i + 1));
  }

  // 3. Single-letter substitutions
  for (let i = 0; i < clean.length && found.length < limit; i++) {
    for (let j = 0; j < HEBREW_LETTERS.length && found.length < limit; j++) {
      tryCandidate(clean.slice(0, i) + HEBREW_LETTERS[j] + clean.slice(i + 1));
    }
  }

  // 4. Single-letter insertions
  for (let i = 0; i <= clean.length && found.length < limit; i++) {
    for (let j = 0; j < HEBREW_LETTERS.length && found.length < limit; j++) {
      tryCandidate(clean.slice(0, i) + HEBREW_LETTERS[j] + clean.slice(i));
    }
  }

  return found;
}

export function getSuggestions(
  rawWord: string,
  language: SpellLanguage,
  customDict: Set<string>,
  limit = 5,
  baseDict?: Set<string>
): string[] {
  if (language === 'en') {
    if (!_enSpell) return [];
    const clean = normalizeEnglishWord(rawWord);
    return _enSpell.suggest(clean).slice(0, limit);
  }
  return getHebrewOrAramaicSuggestions(rawWord, language, customDict, limit, baseDict);
}

/** Backwards-compatible helper */
export function getHebrewSuggestions(
  rawWord: string,
  customDict: Set<string>,
  limit = 5,
  baseDict?: Set<string>
): string[] {
  return getHebrewOrAramaicSuggestions(rawWord, 'he', customDict, limit, baseDict);
}

/* ── Caret-Safe Selection Save / Restore Helpers ── */
function getCaretCharacterOffsetWithin(element: HTMLElement): number | null {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  if (!element.contains(range.startContainer)) return null;
  const preRange = range.cloneRange();
  preRange.selectNodeContents(element);
  preRange.setEnd(range.startContainer, range.startOffset);
  return preRange.toString().length;
}

function restoreCaretCharacterOffset(element: HTMLElement, targetOffset: number): void {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let remaining = targetOffset;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const len = (node.textContent || '').length;
    if (remaining <= len) {
      const range = document.createRange();
      range.setStart(node, remaining);
      range.collapse(true);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
      return;
    }
    remaining -= len;
  }
}

export function clearSpellMarks(container: HTMLElement): void {
  const marks = container.querySelectorAll('mark.spell-err');
  if (marks.length === 0) return;
  const savedOffset = getCaretCharacterOffsetWithin(container);
  marks.forEach((m) => {
    const parent = m.parentNode;
    if (!parent) return;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
  });
  container.normalize();
  if (savedOffset !== null) {
    try {
      restoreCaretCharacterOffset(container, savedOffset);
    } catch {
      // Ignore if DOM focus changed
    }
  }
}

export interface MarkSpellOptions {
  mode: SpellMode;
  customDict: Set<string>;
  ignoredDocWords: Set<string>;
  ignoredOnceKeys: Set<string>;
  aramaicStrictness: AramaicStrictness;
  skipActiveWord?: boolean;
}

/**
 * Marks misspelled tokens across the editor DOM without corrupting the user's
 * caret position or interrupting active typing mid-word.
 */
export function markSpellErrorsInDom(
  container: HTMLElement,
  opts: MarkSpellOptions
): SpellIssue[] {
  const { mode, customDict, ignoredDocWords, ignoredOnceKeys, aramaicStrictness, skipActiveWord } =
    opts;

  // Capture caret before unwrapping previous marks
  const sel = window.getSelection();
  const hasNonCollapsedSel =
    Boolean(sel && sel.rangeCount && !sel.isCollapsed && container.contains(sel.anchorNode));
  // Never mutate DOM while user has an active text selection highlighted
  if (skipActiveWord && hasNonCollapsedSel) {
    return scanHtmlForSpellIssues(container.innerHTML, opts);
  }

  const savedOffset = getCaretCharacterOffsetWithin(container);

  // Unwrap old marks
  const oldMarks = container.querySelectorAll('mark.spell-err');
  oldMarks.forEach((m) => {
    const p = m.parentNode;
    if (!p) return;
    while (m.firstChild) p.insertBefore(m.firstChild, m);
    p.removeChild(m);
  });
  if (oldMarks.length > 0) container.normalize();

  if (mode === 'off') {
    if (savedOffset !== null) restoreCaretCharacterOffset(container, savedOffset);
    return [];
  }

  const issueMap = new Map<
    string,
    { word: string; language: SpellLanguage; count: number }
  >();
  const occCounter = new Map<string, number>();
  const skipTags = new Set(['SCRIPT', 'STYLE', 'SUP', 'SUB']);

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      let p = node.parentNode as HTMLElement | null;
      while (p && p !== container) {
        if (
          skipTags.has(p.tagName) ||
          p.classList?.contains('spell-err') ||
          p.classList?.contains('ktav-find-hl') ||
          p.classList?.contains('ktav-toc')
        ) {
          return NodeFilter.FILTER_REJECT;
        }
        p = p.parentNode as HTMLElement | null;
      }
      TOKEN_RE.lastIndex = 0;
      return TOKEN_RE.test(node.textContent || '')
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP;
    },
  });

  const textNodes: Text[] = [];
  let current: Node | null;
  while ((current = walker.nextNode())) {
    textNodes.push(current as Text);
  }

  // Track running character offset so we can skip the single word touching the live caret
  let globalOffset = 0;
  const fullWalker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const nodeOffsets = new Map<Text, number>();
  let fn: Node | null;
  while ((fn = fullWalker.nextNode())) {
    nodeOffsets.set(fn as Text, globalOffset);
    globalOffset += (fn.textContent || '').length;
  }

  for (const tn of textNodes) {
    const txt = tn.textContent || '';
    const baseOff = nodeOffsets.get(tn) ?? -1;
    const frag = document.createDocumentFragment();
    let last = 0;
    let changed = false;
    TOKEN_RE.lastIndex = 0;
    let m: RegExpExecArray | null;

    while ((m = TOKEN_RE.exec(txt)) !== null) {
      if (m.index > last) {
        frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
      }
      const word = m[0];
      const tokStart = baseOff + m.index;
      const tokEnd = tokStart + word.length;
      const isTouchingCaret =
        Boolean(skipActiveWord) &&
        savedOffset !== null &&
        baseOff >= 0 &&
        savedOffset >= tokStart &&
        savedOffset <= tokEnd;

      const check = checkToken(word, mode, customDict, ignoredDocWords, aramaicStrictness);

      if (check.valid || isTouchingCaret) {
        frag.appendChild(document.createTextNode(word));
      } else {
        const occIdx = occCounter.get(check.clean) || 0;
        occCounter.set(check.clean, occIdx + 1);
        const occKey = `${check.clean}#${occIdx}`;

        if (ignoredOnceKeys.has(occKey)) {
          frag.appendChild(document.createTextNode(word));
        } else {
          const mk = document.createElement('mark');
          mk.className = 'spell-err';
          mk.dataset.word = check.clean;
          mk.dataset.lang = check.language;
          mk.dataset.occ = occKey;
          mk.textContent = word;
          frag.appendChild(mk);
          changed = true;

          const existing = issueMap.get(check.clean);
          if (existing) existing.count++;
          else issueMap.set(check.clean, { word, language: check.language, count: 1 });
        }
      }
      last = m.index + word.length;
    }

    if (changed) {
      if (last < txt.length) {
        frag.appendChild(document.createTextNode(txt.slice(last)));
      }
      tn.parentNode?.replaceChild(frag, tn);
    }
  }

  if (savedOffset !== null) {
    try {
      restoreCaretCharacterOffset(container, savedOffset);
    } catch {
      // Safe fallback
    }
  }

  const issues: SpellIssue[] = [];
  issueMap.forEach((val, clean) => {
    issues.push({
      word: val.word,
      clean,
      language: val.language,
      count: val.count,
      suggestions: getSuggestions(val.word, val.language, customDict, 5),
    });
  });

  issues.sort((a, b) => b.count - a.count || a.clean.localeCompare(b.clean));
  return issues;
}

export function scanHtmlForSpellIssues(
  html: string,
  opts: MarkSpellOptions
): SpellIssue[] {
  const { mode, customDict, ignoredDocWords, ignoredOnceKeys, aramaicStrictness } = opts;
  if (mode === 'off') return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  doc.querySelectorAll('sup, sub, .ktav-toc, script, style').forEach((n) => n.remove());
  const text = doc.body.textContent || '';

  const issueMap = new Map<string, { word: string; language: SpellLanguage; count: number }>();
  const occCounter = new Map<string, number>();
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = TOKEN_RE.exec(text)) !== null) {
    const word = m[0];
    const check = checkToken(word, mode, customDict, ignoredDocWords, aramaicStrictness);
    if (!check.valid) {
      const occIdx = occCounter.get(check.clean) || 0;
      occCounter.set(check.clean, occIdx + 1);
      if (ignoredOnceKeys.has(`${check.clean}#${occIdx}`)) continue;
      const existing = issueMap.get(check.clean);
      if (existing) existing.count++;
      else issueMap.set(check.clean, { word, language: check.language, count: 1 });
    }
  }

  const issues: SpellIssue[] = [];
  issueMap.forEach((val, clean) => {
    issues.push({
      word: val.word,
      clean,
      language: val.language,
      count: val.count,
      suggestions: getSuggestions(val.word, val.language, customDict, 5),
    });
  });
  return issues.sort((a, b) => b.count - a.count);
}

export const SPELL_MODE_LABELS: Record<SpellMode, string> = {
  auto: 'Auto (All)',
  he: 'Hebrew · לשון הקודש',
  arc: 'Aramaic · ארמית',
  en: 'English',
  off: 'Off',
};

export const SPELL_LANG_SHORT: Record<SpellLanguage, string> = {
  en: 'English',
  he: 'Hebrew',
  arc: 'Aramaic',
};
