import nspell from 'nspell';
import { loadHspellDictionary } from './hspellDictionary';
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
 * and no network transmission; Hspell is an optional AGPLv3 supplement:
 *   1. English — `nspell` (MIT) + `dictionary-en` SCOWL (MIT AND BSD) + Judaica terms
 *   2. Hebrew / לשון הקודש — Bundled Torah dictionary + Hspell 1.4 modern-Hebrew lexicon + compound prefix,
 *      suffix, final-letter, acronym/gematria, niqqud, and plene/defective morphology
 *   3. Rabbinic Aramaic / ארמית — Dedicated Babylonian/Palestinian Talmudic lexicon,
 *      proclitic/suffix analyzer, and conservative variant spelling normalization
 */

const HEBREW_LETTERS = 'אבגדהוזחטיכלמנסעפצקרשתךםןףץ';

/** Combined single and compound Hebrew proclitic prefix chains (longest-first) */
const HEBREW_PREFIX_CHAINS = [
  'ולכשה', 'וכשה', 'ומשה', 'ושה', 'ושב', 'ושל', 'ושמ', 'ושכ',
  'ולכש', 'ומש', 'וכש', 'ובה', 'ולה', 'ומה', 'וכה',
  'שבה', 'שלה', 'שמה', 'שכה', 'כשב', 'כשל', 'כשמ', 'כשה',
  'משב', 'משל', 'משמ', 'משה', 'לכש',
  'וב', 'ול', 'ומ', 'וכ', 'וה', 'וש', 'וד',
  'שב', 'של', 'שמ', 'שכ', 'שה', 'כש', 'מש', 'לכ',
  'דב', 'דל', 'דמ', 'דכ', 'דה',
  'מה', 'לה', 'בה', 'כה',
  'ש', 'ה', 'ו', 'ב', 'כ', 'ל', 'מ', 'ד',
];

const SINGLE_PREFIXES = ['ד', 'ו', 'ב', 'כ', 'ל', 'מ', 'ה', 'ש'];

const HEBREW_SUFFIXES = [
  'ותיהם', 'ותיהן', 'ותיכם', 'ותיכן', 'ותינו', 'ותיו', 'ותיה', 'ותיך', 'ותיי',
  'יהם', 'יהן', 'יכם', 'יכן', 'ינו', 'יני',
  'כם', 'כן', 'הם', 'הן', 'תם', 'תן', 'תי', 'תה', 'נו', 'ני', 'ים', 'ות', 'ין',
  'יו', 'יה', 'יך', 'יי', 'ת', 'ה', 'ו', 'י', 'ך', 'ם', 'ן',
];

const MEDIAL_TO_FINAL: Record<string, string> = {
  כ: 'ך',
  מ: 'ם',
  נ: 'ן',
  פ: 'ף',
  צ: 'ץ',
};

const FINAL_TO_MEDIAL: Record<string, string> = {
  ך: 'כ',
  ם: 'מ',
  ן: 'נ',
  ף: 'פ',
  ץ: 'צ',
};

/** Closed set of legitimate Hebrew words ending in double-ה (הה) */
const VALID_DOUBLE_HE_ENDINGS = new Set([
  'גבוהה', 'גבהה', 'גובהה', 'גביהה', 'הגבהה', 'אגבהה', 'הגהה', 'תמוהה', 'תמהה',
  'אתמהה', 'אלוהה', 'זהה', 'זיהה', 'כהה', 'בהה', 'להה', 'מהה', 'נהה', 'קהה', 'רהה',
  'שהה', 'שיהה', 'דיהה', 'תהה', 'בוהה', 'דוהה', 'זוהה', 'כוהה', 'לוהה', 'מוהה',
  'נוהה', 'פוהה', 'קוהה', 'רוהה', 'שוהה', 'תוהה', 'מזהה', 'משהה', 'מכהה', 'יזהה',
  'ישהה', 'תזהה', 'תשהה', 'אזהה', 'אשהה', 'נזהה', 'נשהה', 'מגיהה', 'נגהה', 'יתמהה',
  'אמהה', 'תתמהה', 'להתמהמהה',
]);

/** Legitimate triple-letter Torah words (ב- proclitic before בבא / בבל / בבלי) */
const VALID_TRIPLE_LETTER_RE = /^[ודמכלש]?בבב(?:א|ל|לי)$/;

/** Core 2-letter Hebrew nouns that take standard possessive/plural suffixes (e.g. לבך, לבו, נרו, דפי) */
const TWO_LETTER_HEBREW_NOUNS = new Set([
  'לב', 'יד', 'פי', 'נר', 'דף', 'אב', 'אם', 'אח', 'בן', 'בת', 'בר', 'גב', 'גג', 'גן', 'גט',
  'דם', 'דת', 'חג', 'חן', 'חץ', 'טל', 'ים', 'כד', 'כח', 'כף', 'כר', 'כת', 'מח', 'מס', 'נס',
  'סך', 'סל', 'סף', 'עב', 'עז', 'עט', 'עם', 'עץ', 'עת', 'פה', 'פח', 'פת', 'צד', 'צל', 'צר',
  'קב', 'קו', 'קן', 'קץ', 'רב', 'רז', 'רע', 'שד', 'שה', 'שם', 'שן', 'שק', 'שר', 'תא', 'תג',
  'תו', 'תל',
]);

/** Consonantal וו patterns in valid Ktiv Male (prevents accepting typos like שלום -> שלוום) */
const VALID_DOUBLE_VAV_RE =
  /(כוונ|מצוו|מכוו|הכוו|כיוו|שוו|תיוו|דווח|זיוו|ליוו|סיוו|ציוו|קיוו|חוו|עוו|רוו|נוו|גוו|הוו|טוו|מוו|תוו|דווק|כוות|רבוו|שיוו|אוו|חיוו|דיוו|ניוו|סוו|פרוו|בגוו|שעוו|תאוו|סביבוו)/;

/** Phonetic confusion groups in Hebrew for smarter suggestion ranking */
const HEBREW_PHONETIC_GROUPS = [
  'אעה',
  'טת',
  'כקחך',
  'סש',
  'בו',
  'פבף',
  'זצסץ',
  'דט',
  'י',
];

/** Approximate adjacent keys on standard Israeli SI-1452 Hebrew keyboard */
const HEBREW_KB_ADJ: Record<string, string> = {
  ק: 'רא', ר: 'קאט', א: 'רקטוע', ט: 'ראוון', ו: 'אטןם', ן: 'טוםפ', ם: 'וןפ', פ: 'ןם',
  ש: 'דק', ד: 'שגכ', ג: 'דכע', כ: 'גדעי', ע: 'גכיח', י: 'כעחל', ח: 'עילך', ל: 'יחךף', ך: 'חלף', ף: 'לך',
  ז: 'סש', ס: 'זבד', ב: 'סהג', ה: 'בנכ', נ: 'המע', מ: 'נצי', צ: 'מתח', ת: 'צץל', ץ: 'תך',
};

function arePhoneticallyClose(a: string, b: string): boolean {
  return HEBREW_PHONETIC_GROUPS.some((g) => g.includes(a) && g.includes(b));
}

function areKeyboardAdjacent(a: string, b: string): boolean {
  return Boolean(HEBREW_KB_ADJ[a]?.includes(b) || HEBREW_KB_ADJ[b]?.includes(a));
}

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

/** Core Hebrew function words, rabbinic acronyms/abbreviations, and everyday writing terms
 *  that the classical Torah dictionary occasionally omits in unprefixed form. */
const RABBINIC_HEBREW_EXTRAS = new Set([
  // High-frequency Hebrew function words & pronouns
  'או', 'את', 'אל', 'אם', 'אף', 'אך', 'אז', 'אי', 'בו', 'בה', 'בי', 'בם', 'בן', 'גם',
  'די', 'הם', 'הן', 'הר', 'זה', 'זו', 'זר', 'חי', 'חם', 'יד', 'ים', 'יש', 'כי', 'כל',
  'כן', 'כך', 'לא', 'לו', 'לה', 'לי', 'לך', 'לן', 'מה', 'מי', 'מן', 'מר', 'נא', 'עד',
  'על', 'עם', 'פה', 'פן', 'רב', 'רק', 'שם', 'של', 'שן', 'תם', 'תן', 'אין', 'אלא', 'אשר',
  'בין', 'הוא', 'היא', 'היה', 'היו', 'הנה', 'זאת', 'כאן', 'כבר', 'כדי', 'כמו', 'לכן',
  'למה', 'לפי', 'מאד', 'מאוד', 'מול', 'עוד', 'עלי', 'פני', 'קדם', 'שוב', 'שלו', 'שלה',
  'שלי', 'שלך', 'שלנו', 'שלהם', 'תחת', 'אחד', 'אחת', 'שני', 'שתי', 'ללא', 'כאשר', 'ניתן',
  // Standard rabbinic acronyms (normalized with ASCII ")
  'בס"ד', 'ב"ה', 'רש"י', 'רמב"ם', 'רמב"ן', 'רשב"א', 'ריטב"א', 'רשב"ם', 'ראב"ד', 'רא"ש',
  'רי"ף', 'שו"ע', 'או"ח', 'יו"ד', 'אה"ע', 'חו"מ', 'מ"ב', 'ביה"ל', 'שעה"צ', 'ס"ק', 'ד"ה',
  'ע"א', 'ע"ב', 'ע"ש', 'ע"כ', 'עכ"ל', 'עכ"פ', 'קמ"ל', 'אכמ"ל', 'וצ"ע', 'צ"ע', 'צ"ל',
  'וצ"ל', 'שליט"א', 'זצ"ל', 'ז"ל', 'וז"ל', 'ע"ה', 'דו"ק', 'ודו"ק', 'נ"מ', 'ה"מ', 'ה"נ',
  'מ"מ', 'א"כ', 'א"ת', 'וא"ת', 'י"ל', 'וי"ל', 'ס"ד', 'קס"ד', 'ש"מ', 'ת"ש', 'ת"ר', 'אע"ג',
  'אע"פ', 'ע"י', 'ע"פ', 'ע"ג', 'ע"ד', 'ק"ו', 'גז"ש', 'ק"ש', 'יו"ט', 'ר"ה', 'חוה"מ',
  'בהמ"ק', 'בהמ"ד', 'בה"כ', 'משא"כ', 'בע"כ', 'לע"ד', 'נלע"ד', 'אי"ה', 'בע"ה', 'ר"ת',
  'ר"ל', 'מ"ד', 'למ"ד', 'כמ"ד', 'ת"ק', 'כ"כ', 'עי"ש', 'י"א', 'י"מ', 'מ"ט', 'אעפי"כ',
  'כיו"ב', 'בעזה"י', 'ב"ש', 'ב"ק', 'ב"מ', 'ב"ב', 'ע"ז',
  // Common rabbinic & modern Hebrew writing / scholarly terms
  'חכמינו', 'קורין', 'בערבין', 'בתרומתן', 'ערבית', 'שחרית', 'מנחה', 'מוסף', 'נעילה',
  'סוגיית', 'הלכתי', 'הלכתית', 'תלמודי', 'תלמודית', 'מסקנה', 'שיטות', 'ראשונים', 'אחרונים',
  'קושיות', 'תירוצים', 'יישובים', 'חידושי', 'חידושים', 'להלכה', 'מגיד', 'שיעור', 'מקורות',
  'ביאור', 'תשובה', 'שאלה', 'פרשת', 'מסכת', 'לכתחילה', 'בדיעבד', 'דאורייתא', 'מדרבנן',
  'מוקצה', 'חציצה', 'שעטנז', 'פרוזבול', 'אנדרוגינוס', 'טומטום', 'איסטניס', 'דוכסוסטוס',
  'קולמוס', 'גוויל', 'חילזון', 'מתורגמן', 'קטיגור', 'סניגור', 'פלטרין', 'אפותיקי',
  'דייתיקי', 'אספקלריא', 'אסמכתא', 'פולמוס', 'מודעא', 'אונאה', 'חליפין', 'הגבהה',
  // Common 2-letter classical Hebrew words missing from compressed upstream dictionary
  'נר', 'דף', 'לב', 'פי', 'קח', 'דש', 'לש', 'יי', 'אב', 'אם', 'אח', 'אש', 'בד', 'בר', 'בת',
  'גב', 'גג', 'גט', 'גל', 'גן', 'גר', 'דם', 'דן', 'דת', 'הד', 'זך', 'זן', 'חב', 'חג', 'חד',
  'חן', 'חץ', 'חק', 'טל', 'כד', 'כח', 'כף', 'כר', 'כת', 'לח', 'מח', 'מך', 'מס', 'מת', 'נע',
  'נס', 'סך', 'סל', 'סף', 'עב', 'עז', 'עט', 'עץ', 'ער', 'עת', 'פז', 'פח', 'פס', 'פת', 'צב',
  'צד', 'צו', 'צח', 'צל', 'צם', 'צר', 'קב', 'קו', 'קל', 'קם', 'קן', 'קץ', 'קר', 'קש', 'רז',
  'רך', 'רם', 'רע', 'רש', 'שא', 'שב', 'שד', 'שה', 'שח', 'שט', 'שי', 'שס', 'שק', 'שר', 'שש',
  'שת', 'תא', 'תג', 'תו', 'תל',
  // Everyday document & writing prose vocabulary
  'מסודר', 'מדויק', 'כותרת', 'כותרות', 'קובץ', 'קבצים', 'הדפסה', 'להדפיס', 'מדפיס',
  'מסמך', 'מסמכים', 'אינטרנט', 'מחשב', 'תוכנה', 'וורד', 'מאמר', 'מאמרים', 'גיבוי',
  'שמירה', 'ייצוא', 'ייבוא', 'לייצא', 'לייבא', 'פריסה', 'גופן', 'גופנים', 'ניקוד',
  'כתיבה', 'עריכה', 'בדיקה', 'מילון', 'קיצור', 'קיצורים', 'חיפוש', 'החלפה', 'הדגשה',
  'נעים', 'נעימה', 'נעימים', 'בהיר', 'בהירה', 'תקני', 'תקנית', 'נקי', 'נקייה', 'מקומי',
  'מקומית', 'חיבור', 'מעבר', 'מהיר', 'מהירה', 'שונה', 'שונים', 'שונות', 'חשוב', 'חשובה',
  'מטרה', 'לסייע', 'צורה', 'מבנה', 'ראוי', 'כראוי', 'אפשר', 'אפשרי', 'מאפשר', 'יאפשרו',
  'יצוינו', 'מתרגש', 'מתעצבן', 'מתפנק', 'מעודכן', 'מפורט', 'טבלה', 'טבלאות', 'תמונה',
  'תמונות', 'הערה', 'הערות', 'סעיף', 'סעיפים', 'פרק', 'פרקים', 'אוטומטי', 'אוטומטית',
  'הגהה', 'לשים', 'אבל', 'לתת',
  // Core Biblical, Mishnah, Rambam & Shulchan Aruch words omitted from upstream prefix-compressed dict
  'רבי', 'רבן', 'רבנו', 'רבינו', 'גמליאל', 'גמור', 'גמורה', 'יתגבר', 'גדור', 'יוסיף', 'יוסיפו',
  'קרינו', 'פאר', 'לפאר', 'רומם', 'לרומם', 'קלס', 'לקלס', 'גרגרות', 'גרגרותיך', 'מעגל',
  'מעגלי', 'אחסר', 'נהל', 'ינהלני', 'חשך', 'חושך', 'לבב', 'מרחף', 'מרחפת', 'תהום', 'תהו',
  'בהו', 'אור', 'אדם', 'ארץ', 'שמים', 'מים', 'רוח', 'בוקר', 'ערב', 'לילה', 'נפש', 'דרך',
  'בית', 'עולם', 'שלום',
]);

/** Trailing-geresh abbreviations (matched before stripping trailing ') */
const GERESH_ABBREVIATIONS = new Set([
  'תוס', 'סי', 'פי', 'בפי', 'מתני', 'גמ', 'בריית', 'וכו', 'וגו', 'ר', 'לכאו', 'כלו',
  'מס', 'ד', 'פ', 'הל', 'הלכ', 'פר', 'עמ', 'אות', 'שע', 'מג', 'ירוש', 'תנח', 'מד', 'תי',
  'דאמרי', 'כדאמרי', 'אמרי', 'שפיר', 'פליג', 'תני', 'איתמ', 'אבעי', 'ה',
]);

// Combined tokenizer matching either Hebrew-script words or English Latin words.
// NOTE: Excludes \u05BE (maqaf ־), \u05C0 (paseq ׀), \u05C3 (sof pasuq ׃), and \u05C6 so
// pointed Tanakh compounds like בְּכָל־לְבָבְךָ split cleanly into separate words.
const HEB_MARKS = '\\u0591-\\u05BD\\u05BF\\u05C1\\u05C2\\u05C4\\u05C5\\u05C7';
const TOKEN_RE = new RegExp(
  `([א-ת][א-ת${HEB_MARKS}׳״"'\\u200D]*)|([A-Za-z](?:[A-Za-z'’-]*[A-Za-z])?)`,
  'g'
);

const HEBREW_CHAR_RE = /[א-ת]/;

let _enSpell: ReturnType<typeof nspell> | null = null;
let _enLoading: Promise<boolean> | null = null;
let _heSpell: ReturnType<typeof loadHspellDictionary> | null = null;
let _heLoading: Promise<boolean> | null = null;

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
      let aff: string;
      let dic: string;
      if (typeof window !== 'undefined' && window.ktavElectron) {
        // fetch(file://...) is blocked by Chromium's local-file origin rules.
        // Read the bundled dictionary in Electron's main process instead.
        ({ aff, dic } = await window.ktavElectron.loadEnglishDictionary());
      } else {
        const base = import.meta.env.BASE_URL;
        const [affRes, dicRes] = await Promise.all([
          fetch(`${base}vendor/en/index.aff`),
          fetch(`${base}vendor/en/index.dic`),
        ]);
        if (!affRes.ok || !dicRes.ok) throw new Error('English dictionary assets could not be loaded.');
        [aff, dic] = await Promise.all([affRes.text(), dicRes.text()]);
      }
      _enSpell = nspell(aff, dic);
      for (const w of ENGLISH_JUDAICA_TERMS) {
        _enSpell.add(w);
        _enSpell.add(w[0].toUpperCase() + w.slice(1));
      }
      return true;
    } catch {
      return false;
    } finally {
      // Permit retry after a transient read/fetch failure.
      _enLoading = null;
    }
  })();

  return _enLoading;
}

/**
 * Loads Hspell 1.4's AGPLv3 Hunspell dictionary as an additional modern-Hebrew
 * acceptance/suggestion layer. Ktav's Torah dictionary remains authoritative;
 * Hspell never replaces the Aramaic lexicon and is loaded asynchronously.
 */
export async function initHebrewDictionary(override?: { aff: string; dic: string }): Promise<boolean> {
  if (override) {
    _heSpell = loadHspellDictionary(override.aff, override.dic);
    clearSpellCache();
    return true;
  }
  if (_heSpell) return true;
  if (_heLoading) return _heLoading;

  _heLoading = (async () => {
    try {
      let aff: string;
      let dic: string;
      if (typeof window !== 'undefined' && window.ktavElectron) {
        ({ aff, dic } = await window.ktavElectron.loadHebrewDictionary());
      } else {
        const base = import.meta.env.BASE_URL;
        const [affRes, dicRes] = await Promise.all([
          fetch(`${base}vendor/he/he.aff`),
          fetch(`${base}vendor/he/he.dic`),
        ]);
        if (!affRes.ok || !dicRes.ok) throw new Error('Hspell dictionary assets could not be loaded.');
        [aff, dic] = await Promise.all([affRes.text(), dicRes.text()]);
      }
      _heSpell = loadHspellDictionary(aff, dic);
      clearSpellCache();
      return true;
    } catch {
      return false;
    } finally {
      _heLoading = null;
    }
  })();
  return _heLoading;
}

export function isHebrewHspellLoaded(): boolean {
  return _heSpell !== null;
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

/** Detects structurally impossible Hebrew-script letter sequences:
 *  - final letters (ך ם ן ף ץ) before another Hebrew letter
 *  - non-final letters (כ מ נ פ צ) at word end when NOT a geresh abbreviation
 *  - triple identical letters (except genuine ב- + בבא/בבל/בבלי)
 *  - invalid trailing double-ה (except closed set of real words with optional proclitics) */
export function hasInvalidHebrewOrthography(clean: string, rawWord?: string): boolean {
  if (!clean) return false;
  // Final letters cannot appear immediately before another Hebrew letter
  if (/[ךםןףץ][א-ת]/.test(clean)) return true;
  // Non-final letters cannot appear at the end of a non-abbreviated Hebrew/Aramaic word
  const isTrailingAbbrev = Boolean(rawWord && /[׳']$/.test(rawWord.replace(/[\u0591-\u05C7\u200D]/g, '')));
  if (!isTrailingAbbrev && !clean.includes('"') && !clean.includes("'") && /[כמנפצ]$/.test(clean)) {
    return true;
  }
  // Three consecutive identical Hebrew letters (except ב- + בבא/בבל/בבלי)
  if (/([א-ת])\1\1/.test(clean) && !VALID_TRIPLE_LETTER_RE.test(clean)) return true;
  // Invalid trailing double-ה (e.g. תורהה, הלכהה, תפילהה) except closed set of real words
  if (clean.length >= 4 && clean.endsWith('הה') && !VALID_DOUBLE_HE_ENDINGS.has(clean)) {
    let matchedValid = false;
    for (const pre of HEBREW_PREFIX_CHAINS) {
      if (pre.length <= 2 && clean.startsWith(pre) && VALID_DOUBLE_HE_ENDINGS.has(clean.slice(pre.length))) {
        matchedValid = true;
        break;
      }
    }
    if (!matchedValid) return true;
  }
  return false;
}

/** Recognizes traditional Hebrew numerals / gematria (e.g., א׳, ב׳, כ״ג, רל״ה, תשפ״ז) & acronyms */
function isHebrewGematriaOrAcronym(rawWord: string, clean: string): boolean {
  if (hasInvalidHebrewOrthography(clean, rawWord)) return false;
  const strippedNiqqud = rawWord.replace(/[\u0591-\u05C7\u200D]/g, '');
  // Trailing geresh abbreviation or numeral (e.g. ב׳, סי׳, תוס׳, לתוס׳, דבגמ׳, ובתוס׳)
  if (/^[א-ת]{1,7}[׳']$/.test(strippedNiqqud)) {
    const base = strippedNiqqud.slice(0, -1);
    if (base.length <= 2) return true; // Hebrew numeral (א׳, י׳, ה׳)
    if (GERESH_ABBREVIATIONS.has(base)) return true;
    for (const pre of HEBREW_PREFIX_CHAINS) {
      if (pre.length <= 2 && base.startsWith(pre) && GERESH_ABBREVIATIONS.has(base.slice(pre.length))) {
        return true;
      }
    }
    if (base.length <= 4 && RABBINIC_HEBREW_EXTRAS.has(base)) return true;
    return base.length <= 3;
  }
  // Standard acronym or multi-letter gematria with internal gershayim (e.g. רש״י, שו״ע, רל״ה, תשפ״ז)
  if (/^[א-ת]{1,5}[״"][א-ת]{1,2}$/.test(clean)) return true;
  // Acronym with leading 1-2 letter proclitic prefix + gershayim (e.g. ורש״י, בשו״ע, דרמב״ם, וכ״כ)
  if (/^[דובכלמהש]{1,2}[א-ת]{1,5}[״"][א-ת]{1,2}$/.test(clean)) return true;
  return false;
}

function lookupBaseHebrew(
  candidate: string,
  dict: Set<string>,
  customDict: Set<string>,
  allowPrefixProbe = true,
  allowFinalFix = false
): boolean {
  if (!candidate || candidate.length < 2) return false;
  if (!allowFinalFix && hasInvalidHebrewOrthography(candidate)) return false;
  if (dict.has(candidate) || customDict.has(candidate) || RABBINIC_HEBREW_EXTRAS.has(candidate)) {
    return true;
  }
  if (allowFinalFix) {
    const fin = toFinalHebrew(candidate);
    if (
      fin !== candidate &&
      (dict.has(fin) || customDict.has(fin) || RABBINIC_HEBREW_EXTRAS.has(fin))
    ) {
      return true;
    }
  }
  if (!allowPrefixProbe) return false;
  // Upstream Torah dictionary stores each root under a single glued prefix (ד/ו/ב/כ/ל/מ/ה/ש)
  if (candidate.length >= 3) {
    const fin = allowFinalFix ? toFinalHebrew(candidate) : candidate;
    for (const p of SINGLE_PREFIXES) {
      if (dict.has(p + candidate)) return true;
      if (allowFinalFix && fin !== candidate && dict.has(p + fin)) return true;
    }
  }
  return false;
}

function lookupWithHebrewSuffix(
  token: string,
  dict: Set<string>,
  customDict: Set<string>,
  minCoreLen: number
): boolean {
  // Mishnaic / Rabbinic masculine plural -ין -> -ים (e.g. קורין -> קורים, אוכלין -> אוכלים)
  if (token.length >= 4 && token.endsWith('ין')) {
    const asIm = token.slice(0, -2) + 'ים';
    if (lookupBaseHebrew(asIm, dict, customDict, true, false)) return true;
  }

  for (const suf of HEBREW_SUFFIXES) {
    if (!token.endsWith(suf)) continue;
    const core = token.slice(0, -suf.length);
    // Allow closed set of genuine 2-letter Hebrew nouns + possessive/plural suffix (e.g. לבך, לבו, נרו, דפי)
    if (core.length === 2 && TWO_LETTER_HEBREW_NOUNS.has(toFinalHebrew(core))) {
      if (['י', 'ך', 'ו', 'ה', 'ם', 'ן', 'נו', 'כם', 'כן', 'הם', 'הן', 'ים', 'ות', 'ין', 'יו', 'יה', 'יך'].includes(suf)) {
        return true;
      }
    }
    if (core.length < minCoreLen) continue;
    // Prevent stripping a single-letter suffix that duplicates the stem's final letter
    // (e.g. תורהה -> תורה, קריאתת -> קריאת, שבתת -> שבת, שלוםם -> שלום)
    if (suf.length === 1 && core.endsWith(suf)) continue;
    // For single-letter suffixes, require core >= 3 so arbitrary 3-letter words don't over-match
    if (suf.length === 1 && core.length < 3) continue;

    if (lookupBaseHebrew(core, dict, customDict, core.length >= 3, true)) return true;
    // Feminine construct/possessive/plural stem restoration (e.g. ברכת -> ברכה, הלכות -> הלכה)
    if (
      core.length >= 2 &&
      (suf === 'ת' || suf === 'ות' || suf.startsWith('ות') || suf === 'תי' || suf === 'תה') &&
      lookupBaseHebrew(core + 'ה', dict, customDict, true, false)
    ) {
      return true;
    }
    // Restoring medial -> final for 3+ letter stems
    if (suf === 'ה' && core.length >= 3 && lookupBaseHebrew(core + 'ה', dict, customDict, false, false)) {
      return true;
    }
  }
  return false;
}

function lookupKtivVariants(
  token: string,
  dict: Set<string>,
  customDict: Set<string>
): boolean {
  if (token.length < 4) return false;
  // Consonantal יי -> י (e.g. קניין -> קנין, בניין -> בנין, עניין -> ענין, ראייה -> ראיה)
  if (token.includes('יי')) {
    const collapsed = token.replace(/יי/g, 'י');
    if (lookupBaseHebrew(collapsed, dict, customDict, true)) return true;
    if (lookupWithHebrewSuffix(collapsed, dict, customDict, 3)) return true;
  }
  // Consonantal וו -> ו ONLY in legitimate consonantal /v/ patterns (never שלום -> שלוום)
  if (token.includes('וו') && VALID_DOUBLE_VAV_RE.test(token)) {
    const collapsed = token.replace(/וו/g, 'ו');
    if (lookupBaseHebrew(collapsed, dict, customDict, true)) return true;
    if (lookupWithHebrewSuffix(collapsed, dict, customDict, 3)) return true;
  }
  // Conservative single internal plene י/ו -> defective lookup for 4+ char words (e.g. תפילה/תפלה, שיעור/שעור)
  for (let i = 1; i < token.length - 1; i++) {
    const ch = token[i];
    if (ch !== 'י' && ch !== 'ו') continue;
    // Never drop one letter from an invalid doubled vowel like וו unless matched above
    if (token[i - 1] === ch || token[i + 1] === ch) continue;
    const defective = token.slice(0, i) + token.slice(i + 1);
    if (defective.length >= 4 && dict.has(defective)) return true;
  }
  return false;
}

/**
 * Enhanced Hebrew / לשון הקודש morphological word check.
 * Handles niqqud, cantillation, acronyms, gematria, compound prefixes, suffixes,
 * Mishnaic -ין plurals, construct-state feminine -ת, final letters, orthographic guards,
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

  // Reject structurally impossible Hebrew orthography even if noisy dict entry exists
  if (hasInvalidHebrewOrthography(clean, rawWord)) return false;

  if (RABBINIC_HEBREW_EXTRAS.has(clean)) return true;
  if (isHebrewGematriaOrAcronym(rawWord, clean)) return true;
  if (!dict) return true;

  if (lookupBaseHebrew(clean, dict, customDict, true, false)) return true;
  // Supplement the Torah lexicon with Hspell's carefully curated modern Hebrew forms.
  if (_heSpell?.correct(clean)) return true;

  // Suffix-only stripping
  if (lookupWithHebrewSuffix(clean, dict, customDict, 3)) return true;

  // Compound proclitic prefix stripping
  for (const pre of HEBREW_PREFIX_CHAINS) {
    if (clean.startsWith(pre) && clean.length - pre.length >= 2) {
      const rest = clean.slice(pre.length);
      // Conjunction ו cannot follow a compound preposition prefix on a tiny 2-3 char fragment
      if (pre.length >= 2 && rest.length <= 3 && rest.startsWith('ו')) continue;
      // Avoid accidental 3-letter root collisions after stripping a multi-letter prefix
      const allowProbe = pre.length === 1 ? rest.length >= 3 : rest.length >= 4;
      if (lookupBaseHebrew(rest, dict, customDict, allowProbe)) return true;
      if (rest.length >= 4 && lookupWithHebrewSuffix(rest, dict, customDict, 3)) return true;
      if (rest.length >= 4 && lookupKtivVariants(rest, dict, customDict)) return true;
    }
  }

  // Whole-word conservative Ktiv Male / Ktiv Chaser normalization
  if (lookupKtivVariants(clean, dict, customDict)) return true;

  // Niqqud-guided defective -> plene conversion (e.g. רֹעִי -> רועי, קֹדֶשׁ -> קודש, תֹהוּ -> תוהו)
  if (/[\u05B9\u05BA\u05BB]/.test(rawWord)) {
    const withVav = normalizeHebrewWord(
      rawWord.replace(/([א-ת][\u0591-\u05BD\u05BF\u05C1\u05C2]*[\u05B9\u05BA\u05BB])(?![\u0591-\u05BD]*ו)/g, '$1ו')
    );
    if (withVav !== clean && lookupBaseHebrew(withVav, dict, customDict, true)) {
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

/* ── Fast-Path Bounded Token Check Memoization Cache ── */
let _activeConfigKey = '';
let _activeWordCache = new Map<string, TokenCheckResult>();
const TOKEN_CACHE_MAX = 12000;
const _setIds = new WeakMap<Set<string>, number>();
let _nextSetId = 1;
let _lastCustomRef: Set<string> | null = null;
let _lastCustomSize = -1;
let _lastIgnoredRef: Set<string> | null = null;
let _lastIgnoredSize = -1;
let _lastMode: SpellMode | '' = '';
let _lastStrict: AramaicStrictness | '' = '';
let _lastDictSize = -1;
let _lastEnLoaded = false;
let _lastHeLoaded = false;

function getSetTag(s: Set<string>): string {
  let id = _setIds.get(s);
  if (!id) {
    id = _nextSetId++;
    _setIds.set(s, id);
  }
  return `${id}:${s.size}`;
}

export function clearSpellCache(): void {
  _activeWordCache.clear();
  _activeConfigKey = '';
  _lastCustomRef = null;
  _lastIgnoredRef = null;
  _lastEnLoaded = _enSpell !== null;
  _lastHeLoaded = _heSpell !== null;
}

export function checkToken(
  rawWord: string,
  mode: SpellMode,
  customDict: Set<string>,
  ignoredDocWords: Set<string>,
  aramaicStrictness: AramaicStrictness = 'conservative',
  baseDict?: Set<string>
): TokenCheckResult {
  if (mode === 'off') {
    const isHebScript = HEBREW_CHAR_RE.test(rawWord);
    return { valid: true, language: isHebScript ? 'he' : 'en', clean: rawWord };
  }

  const dict = baseDict || (typeof window !== 'undefined' ? window._torahDict : undefined);
  const dictSize = dict ? dict.size : 0;
  const enLoaded = _enSpell !== null;
  const heLoaded = _heSpell !== null;

  if (
    mode !== _lastMode ||
    aramaicStrictness !== _lastStrict ||
    dictSize !== _lastDictSize ||
    enLoaded !== _lastEnLoaded ||
    heLoaded !== _lastHeLoaded ||
    customDict !== _lastCustomRef ||
    customDict.size !== _lastCustomSize ||
    ignoredDocWords !== _lastIgnoredRef ||
    ignoredDocWords.size !== _lastIgnoredSize
  ) {
    const nextKey = `${mode}|${aramaicStrictness}|${dictSize}|${enLoaded ? 1 : 0}|${heLoaded ? 1 : 0}|${getSetTag(customDict)}|${getSetTag(ignoredDocWords)}`;
    if (nextKey !== _activeConfigKey) {
      _activeConfigKey = nextKey;
      _activeWordCache = new Map();
    }
    _lastMode = mode;
    _lastStrict = aramaicStrictness;
    _lastDictSize = dictSize;
    _lastEnLoaded = enLoaded;
    _lastHeLoaded = heLoaded;
    _lastCustomRef = customDict;
    _lastCustomSize = customDict.size;
    _lastIgnoredRef = ignoredDocWords;
    _lastIgnoredSize = ignoredDocWords.size;
  }

  const cached = _activeWordCache.get(rawWord);
  if (cached) return cached;

  const isHebScript = HEBREW_CHAR_RE.test(rawWord);
  const clean = isHebScript
    ? normalizeHebrewWord(rawWord)
    : normalizeEnglishWord(rawWord).toLowerCase();

  let result: TokenCheckResult;
  if (!clean || clean.length <= 1) {
    result = { valid: true, language: isHebScript ? 'he' : 'en', clean };
  } else if (ignoredDocWords.has(clean) || customDict.has(clean)) {
    result = { valid: true, language: isHebScript ? 'he' : 'en', clean };
  } else if (!isHebScript) {
    if (mode === 'he' || mode === 'arc') {
      result = { valid: true, language: 'en', clean };
    } else {
      result = {
        valid: isKnownEnglishWord(rawWord, customDict),
        language: 'en',
        clean,
      };
    }
  } else if (mode === 'en') {
    result = { valid: true, language: 'he', clean };
  } else if (mode === 'he') {
    result = {
      valid: isKnownHebrewWord(rawWord, customDict, dict),
      language: 'he',
      clean,
    };
  } else if (mode === 'arc') {
    // Dedicated Aramaic mode — also accepts standard rabbinic abbreviations/gematria
    const valid =
      isHebrewGematriaOrAcronym(rawWord, clean) ||
      isKnownAramaicWord(clean, aramaicStrictness, dict);
    result = { valid, language: 'arc', clean };
  } else if (isKnownHebrewWord(rawWord, customDict, dict)) {
    result = { valid: true, language: 'he', clean };
  } else if (isKnownAramaicWord(clean, aramaicStrictness, dict)) {
    result = { valid: true, language: 'arc', clean };
  } else {
    result = {
      valid: false,
      language: looksAramaicToken(clean) ? 'arc' : 'he',
      clean,
    };
  }

  if (_activeWordCache.size >= TOKEN_CACHE_MAX) _activeWordCache.clear();
  _activeWordCache.set(rawWord, result);
  return result;
}

const NIQQUD_PRESENT_RE = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/;

/** Splits a pointed Hebrew word into base consonant + combining-marks slots */
function splitPointedSlots(rawWord: string): Array<{ ch: string; marks: string }> {
  const slots: Array<{ ch: string; marks: string }> = [];
  for (const cp of rawWord) {
    if (/[א-ת]/.test(cp)) {
      slots.push({ ch: cp, marks: '' });
    } else if (NIQQUD_PRESENT_RE.test(cp) && slots.length > 0) {
      slots[slots.length - 1].marks += cp;
    }
  }
  return slots;
}

/** Projects niqqud marks from `rawWord` onto a close unpointed suggestion `cand`. */
function projectNiqqud(rawWord: string, cand: string): string {
  if (!NIQQUD_PRESENT_RE.test(rawWord)) return cand;
  const slots = splitPointedSlots(rawWord);
  if (slots.length === 0) return cand;

  // Same consonant length (final-letter fix, single substitution, or adjacent transposition)
  if (slots.length === cand.length) {
    // Detect adjacent transposition
    let diff1 = -1;
    let diff2 = -1;
    let diffs = 0;
    for (let i = 0; i < cand.length; i++) {
      if (slots[i].ch !== cand[i]) {
        if (diffs === 0) diff1 = i;
        else if (diffs === 1) diff2 = i;
        diffs++;
      }
    }
    if (
      diffs === 2 &&
      diff2 === diff1 + 1 &&
      slots[diff1].ch === cand[diff2] &&
      slots[diff2].ch === cand[diff1]
    ) {
      return slots
        .map((s, i) => {
          if (i === diff1) return slots[diff2].ch + slots[diff2].marks;
          if (i === diff2) return slots[diff1].ch + slots[diff1].marks;
          return s.ch + s.marks;
        })
        .join('');
    }
    if (diffs <= 1) {
      return cand
        .split('')
        .map((ch, i) => ch + slots[i].marks)
        .join('');
    }
    return cand;
  }

  // Single deletion (e.g. בְּרֵאשִׁיתת -> בְּרֵאשִׁית, הַשָּׁמַיךם -> הַשָּׁמַיִם, תּוֹרָהה -> תּוֹרָה)
  if (slots.length === cand.length + 1) {
    for (let skip = 0; skip < slots.length; skip++) {
      let ok = true;
      for (let i = 0, j = 0; i < slots.length; i++) {
        if (i === skip) continue;
        if (slots[i].ch !== cand[j] && toFinalHebrew(slots[i].ch) !== cand[j]) {
          ok = false;
          break;
        }
        j++;
      }
      if (ok) {
        let out = '';
        for (let i = 0, j = 0; i < slots.length; i++) {
          if (i === skip) continue;
          // If the skipped slot was a duplicate letter carrying marks while the kept one lacked marks, keep marks
          const marks = slots[i].marks || (skip === i + 1 && slots[skip].ch === slots[i].ch ? slots[skip].marks : '');
          out += cand[j] + marks;
          j++;
        }
        return out;
      }
    }
  }

  // Single insertion
  if (slots.length + 1 === cand.length) {
    for (let ins = 0; ins < cand.length; ins++) {
      let ok = true;
      for (let i = 0, j = 0; j < cand.length; j++) {
        if (j === ins) continue;
        if (slots[i].ch !== cand[j]) {
          ok = false;
          break;
        }
        i++;
      }
      if (ok) {
        let out = '';
        for (let i = 0, j = 0; j < cand.length; j++) {
          if (j === ins) out += cand[j];
          else {
            out += cand[j] + slots[i].marks;
            i++;
          }
        }
        return out;
      }
    }
  }

  return cand;
}

/** Ranked suggestions for Hebrew / Rabbinic Aramaic using orthographic repair,
 *  doubled-letter collapse, transpositions, phonetic proximity, SI-1452 keyboard
 *  adjacency, morphological validation fallback, confidence thresholding, and
 *  niqqud preservation. Returns [] rather than misleading low-confidence guesses. */
export function getHebrewOrAramaicSuggestions(
  rawWord: string,
  language: 'he' | 'arc',
  customDict: Set<string>,
  limit = 5,
  baseDict?: Set<string>
): string[] {
  const dict = baseDict || (typeof window !== 'undefined' ? window._torahDict : undefined);
  const clean = normalizeHebrewWord(rawWord);
  if (!clean || clean.length < 2) return [];

  const scores = new Map<string, number>();

  const lexiconBonus = (cand: string, allowMorph: boolean): number => {
    if (hasInvalidHebrewOrthography(cand)) return -1;
    if (customDict.has(cand)) return 38;
    if (language === 'arc') {
      if (ARAMAIC_LEXICON.has(cand)) return 44;
      if (RABBINIC_HEBREW_EXTRAS.has(cand)) return 26;
      if (dict && dict.has(cand)) return 24;
      if (allowMorph && isKnownAramaicWord(cand, 'balanced', dict)) return 30;
      return -1;
    }
    if (RABBINIC_HEBREW_EXTRAS.has(cand)) return 42;
    if (dict && dict.has(cand)) return 38;
    if (dict && cand.length >= 3) {
      for (const p of SINGLE_PREFIXES) {
        if (dict.has(p + cand)) return 33;
      }
    }
    // Strong bonus for real Aramaic lexicon hits even when called with language='he'
    // (e.g. auto mode flagging הלכתז, פשיטז, דוכתז, אורייתז whose final א was mistyped)
    if (ARAMAIC_LEXICON.has(cand)) return 34;
    if (allowMorph && isKnownHebrewWord(cand, customDict, dict)) return 29;
    return -1;
  };

  const consider = (cand: string, editScore: number, allowMorph = false) => {
    if (!cand || cand === clean || cand.length < 2) return;
    const bonus = lexiconBonus(cand, allowMorph);
    if (bonus < 0) return;
    const lenPenalty = Math.abs(cand.length - clean.length) === 0 ? 4 : 0;
    const total = editScore + bonus + lenPenalty;
    const prev = scores.get(cand);
    if (prev === undefined || total > prev) {
      scores.set(cand, total);
    }
  };

  // 0a. Repair misplaced medial final letters (e.g. שלוךם -> שלום, בםרכה -> ברכה, הַשָּׁמַיךם -> הַשָּׁמַים)
  if (/[ךםןףץ][א-ת]/.test(clean)) {
    const fixedMedial = clean.replace(/[ךםןףץ](?=[א-ת])/g, (ch) => FINAL_TO_MEDIAL[ch] || ch);
    consider(fixedMedial, 56, true);
    const removedMedial = clean.replace(/[ךםןףץ](?=[א-ת])/g, '');
    consider(removedMedial, 58, true);
  }

  // 0b. Collapse accidentally doubled letters (e.g. תורהה -> תורה, החכמותת -> החכמות, מלאכתךך -> מלאכתך)
  // Skip triple-repeated gibberish (e.g. ואלהייים, מאימתייי)
  if (!/([א-ת])\1\1/.test(clean)) {
    for (let i = 0; i < clean.length - 1; i++) {
      if (clean[i] === clean[i + 1]) {
        consider(clean.slice(0, i) + clean.slice(i + 1), 55, true);
      }
    }
  }

  // 0c. Repair wrong final letter at word end (e.g. שלומ -> שלום, הכהנימ -> הכהנים, מתקיפ -> מתקיף)
  const finFixed = toFinalHebrew(clean);
  if (finFixed !== clean) consider(finFixed, 58, true);

  // 0d. Aramaic / Hebrew -א ↔ -ה final alternation
  if (clean.endsWith('א')) consider(clean.slice(0, -1) + 'ה', language === 'arc' ? 48 : 42, false);
  if (clean.endsWith('ה')) consider(clean.slice(0, -1) + 'א', language === 'arc' ? 48 : 34, false);

  // 1. Adjacent transpositions (e.g. שוחלן -> שולחן, הכלתא -> הלכתא, ברשאית -> בראשית)
  for (let i = 0; i < clean.length - 1; i++) {
    const swapped = clean.slice(0, i) + clean[i + 1] + clean[i] + clean.slice(i + 2);
    consider(swapped, 48, false);
    const swappedFin = toFinalHebrew(swapped);
    if (swappedFin !== swapped) consider(swappedFin, 46, false);
  }

  // 2. Single-letter deletions (e.g. איבעיאז -> איבעיא, תורנה -> תורה)
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const del = clean.slice(0, i) + clean.slice(i + 1);
    const baseScore = ch === 'י' || ch === 'ו' ? 41 : i === clean.length - 1 ? 40 : 37;
    consider(del, baseScore, false);
    const delFin = toFinalHebrew(del);
    if (delFin !== del) consider(delFin, baseScore - 1, false);
  }

  // 3. Single-letter substitutions (ranked by phonetic similarity, keyboard adjacency & final suffix repair)
  for (let i = 0; i < clean.length; i++) {
    const orig = clean[i];
    for (let j = 0; j < HEBREW_LETTERS.length; j++) {
      const rep = HEBREW_LETTERS[j];
      if (rep === orig) continue;
      if (i < clean.length - 1 && FINAL_TO_MEDIAL[rep]) continue;
      if (i === clean.length - 1 && MEDIAL_TO_FINAL[rep]) continue;
      let score = 22;
      if (arePhoneticallyClose(orig, rep)) score = 40;
      else if (areKeyboardAdjacent(orig, rep)) score = 32;
      else if (i === clean.length - 1 && (rep === 'א' || rep === 'ה' || rep === 'ם' || rep === 'ן' || rep === 'ך')) {
        // Common mistyped word-final inflection/emphatic letter (e.g. הלכתז -> הלכתא, תלמידיז -> תלמידים)
        score = 34;
      }
      const allowMorph = i === clean.length - 1 && clean.length >= 5 && (rep === 'ם' || rep === 'ן' || rep === 'ה' || rep === 'ת' || rep === 'א');
      consider(clean.slice(0, i) + rep + clean.slice(i + 1), score, allowMorph);
    }
  }

  // 4. Single-letter insertions (plene ו/י prioritized)
  for (let i = 0; i <= clean.length; i++) {
    for (let j = 0; j < HEBREW_LETTERS.length; j++) {
      const ins = HEBREW_LETTERS[j];
      if (i < clean.length && FINAL_TO_MEDIAL[ins]) continue;
      if (i === clean.length && MEDIAL_TO_FINAL[ins]) continue;
      const score = ins === 'י' || ins === 'ו' ? 34 : 18;
      consider(clean.slice(0, i) + ins + clean.slice(i), score, false);
    }
  }

  // 5. Targeted distance-2 rescue (single deletion + adjacent transposition, e.g. תוביבתא -> תיובתא)
  // Only runs when no strong distance-1 candidate was found.
  const currentBest = scores.size > 0 ? Math.max(...scores.values()) : 0;
  if (currentBest < 66 && clean.length >= 5 && clean.length <= 10) {
    for (let i = 0; i < clean.length; i++) {
      const del = clean.slice(0, i) + clean.slice(i + 1);
      for (let k = 0; k < del.length - 1; k++) {
        const swapped = del.slice(0, k) + del[k + 1] + del[k] + del.slice(k + 2);
        if (ARAMAIC_LEXICON.has(swapped) || RABBINIC_HEBREW_EXTRAS.has(swapped) || (dict && dict.has(swapped))) {
          consider(swapped, 34, false);
        }
      }
    }
  }

  // Confidence thresholding: omit weak/unrelated noise rather than misleading the writer.
  const minConfidence = clean.length <= 3 ? 76 : 64;
  const ranked = Array.from(scores.entries())
    .filter(([, score]) => score >= minConfidence)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'he'));

  if (ranked.length === 0) return [];

  // Prune irrelevant low-scoring tail when a crisp high-confidence match exists
  const topScore = ranked[0][1];
  const cutoff = topScore >= 84 ? topScore - 20 : topScore >= 72 ? topScore - 16 : minConfidence;

  return ranked
    .filter(([, score]) => score >= cutoff)
    .slice(0, limit)
    .map(([word]) => projectNiqqud(rawWord, word));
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
  const base = getHebrewOrAramaicSuggestions(rawWord, language, customDict, limit, baseDict);
  if (language !== 'he' || !_heSpell || base.length >= limit) return base;
  const hspell = _heSpell.suggest(normalizeHebrewWord(rawWord), limit).map((word) => projectNiqqud(rawWord, word));
  return Array.from(new Set([...base, ...hspell])).slice(0, limit);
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
  _lastDomScan.delete(container);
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

const _lastDomScan = new WeakMap<
  HTMLElement,
  { key: string; issues: SpellIssue[] }
>();

/**
 * Marks misspelled tokens across the editor DOM without corrupting the user's
 * caret position or interrupting active typing mid-word.
 * Skips redundant DOM work when document text, config, and caret state are unchanged.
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
  const scanKey = `${mode}|${aramaicStrictness}|${getSetTag(customDict)}|${getSetTag(ignoredDocWords)}|${getSetTag(ignoredOnceKeys)}|${skipActiveWord ? savedOffset : -1}|${container.textContent || ''}`;
  if (skipActiveWord) {
    const prev = _lastDomScan.get(container);
    if (prev && prev.key === scanKey) {
      return prev.issues;
    }
  }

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
    _lastDomScan.delete(container);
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
  if (skipActiveWord) {
    _lastDomScan.set(container, { key: scanKey, issues });
  } else {
    _lastDomScan.delete(container);
  }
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
