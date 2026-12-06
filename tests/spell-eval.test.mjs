import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { buildSync } from 'esbuild';

const ROOT = path.resolve(import.meta.dirname, '..');

async function loadSpellService() {
  if (!globalThis.window) globalThis.window = {};
  if (!globalThis.window._torahDict) {
    const dictCode = fs.readFileSync(path.join(ROOT, 'public/vendor/dictionary.js'), 'utf-8');
    vm.runInNewContext(dictCode, { window: globalThis.window });
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ktav-eval-'));
  const outfile = path.join(tmpDir, 'spellService.mjs');
  buildSync({
    entryPoints: [path.join(ROOT, 'src/services/spellService.ts')],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    banner: {
      js: `import { createRequire as _ktavReq } from 'node:module'; const require = _ktavReq(import.meta.url);`,
    },
    logLevel: 'silent',
  });
  const mod = await import(pathToFileURL(outfile).href);
  const aff = fs.readFileSync(path.join(ROOT, 'public/vendor/en/index.aff'), 'utf-8');
  const dic = fs.readFileSync(path.join(ROOT, 'public/vendor/en/index.dic'), 'utf-8');
  await mod.initEnglishDictionary({ aff, dic });
  return mod;
}

const TOKEN_RE =
  /([א-ת][א-ת\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7׳״"'\u200D]*)|([A-Za-z](?:[A-Za-z'’-]*[A-Za-z])?)/g;

function tokenize(text) {
  const out = [];
  TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = TOKEN_RE.exec(text)) !== null) {
    out.push(m[0]);
  }
  return out;
}

function evaluatePassage(spell, text, mode, strictness = 'conservative') {
  const tokens = tokenize(text);
  const empty = new Set();
  const flagged = [];
  for (const tok of tokens) {
    const res = spell.checkToken(tok, mode, empty, empty, strictness);
    if (!res.valid) flagged.push(tok);
  }
  return { total: tokens.length, flagged, fpRate: tokens.length ? flagged.length / tokens.length : 0 };
}

/* ── Representative Real Torah & Scholarly Corpus ── */

const ORDINARY_HEBREW = `
הספר הזה נכתב במטרה לסייע לתלמידי חכמים ולכותבים לערוך את חידושיהם בצורה מסודרת, בהירה ומדויקת.
כאשר כותבים מאמר ארוך או שיעור כללי, חשוב מאוד שהמבנה יהיה ברור, שהמקורות יצוינו כראוי, ושהכותרות יאפשרו מעבר מהיר בין הפרקים השונים.
ניתן לשמור את המסמכים במחשב המקומי ללא צורך בחיבור לאינטרנט, לייצא אותם לקובץ וורד תקני, ולהדפיס אותם בפריסה נקייה ונעימה לעין.
`;

const LASHON_HAKODESH_UNPOINTED = `
בראשית ברא אלהים את השמים ואת הארץ. והארץ היתה תהו ובהו וחשך על פני תהום ורוח אלהים מרחפת על פני המים.
שמע ישראל ה׳ אלהינו ה׳ אחד. ואהבת את ה׳ אלהיך בכל לבבך ובכל נפשך ובכל מאדך. והיו הדברים האלה אשר אנכי מצוך היום על לבבך.
ושננתם לבניך ודברת בם בשבתך בביתך ובלכתך בדרך ובשכבך ובקומך. וקשרתם לאות על ידך והיו לטטפת בין עיניך.
`;

const LASHON_HAKODESH_POINTED = `
בְּרֵאשִׁית בָּרָא אֱלֹהִים אֵת הַשָּׁמַיִם וְאֵת הָאָרֶץ. וְהָאָרֶץ הָיְתָה תֹהוּ וָבֹהוּ וְחֹשֶׁךְ עַל־פְּנֵי תְהוֹם.
שְׁמַע יִשְׂרָאֵל אֱלֹהֵינוּ אֶחָד. וְאָהַבְתָּ אֵת אֱלֹהֶיךָ בְּכָל־לְבָבְךָ וּבְכָל־נַפְשְׁךָ וּבְכָל־מְאֹדֶךָ.
מִזְמוֹר לְדָוִד רֹעִי לֹא אֶחְסָר. בִּנְאוֹת דֶּשֶׁא יַרְבִּיצֵנִי עַל־מֵי מְנֻחוֹת יְנַהֲלֵנִי.
`;

const RABBINIC_HEBREW = `
מאימתי קורין את שמע בערבין משעה שהכהנים נכנסים לאכול בתרומתן עד סוף האשמורה הראשונה דברי רבי אליעזר וחכמים אומרים עד חצות רבן גמליאל אומר עד שיעלה עמוד השחר.
משה קבל תורה מסיני ומסרה ליהושע ויהושע לזקנים וזקנים לנביאים ונביאים מסרוה לאנשי כנסת הגדולה הם אמרו שלשה דברים הוו מתונים בדין והעמידו תלמידים הרבה ועשו סיג לתורה.
יסוד היסודות ועמוד החכמות לידע שיש שם מצוי ראשון והוא ממציא כל נמצא וכל הנמצאים משמים וארץ ומה שביניהם לא נמצאו אלא מאמתת המצאו.
יתגבר כארי לעמוד בבוקר לעבודת בוראו שיהא הוא מעורר השחר. וטוב להקדים וללכת לבית הכנסת כדי להתפלל בציבור בכוונה ובשמחה.
ואוכלין ושואלין ודורשין בהלכות הפסח קודם לפסח שלשים יום. ומברכין על נטילת ידים ועל אכילת מצה, ואסורין במלאכה ומותרין באוכל נפש.
לכתחילה יש להחמיר בשיעור כזית, ובדיעבד יצא ידי חובתו. וכן פסקו האחרונים בביאור ההלכה ובפירוש המשנה.
`;

// Real passages from Talmud Bavli (Berachot 2a, Bava Metzia 2a, Shabbat 2a, Kiddushin 2a, Pesachim 2a, Sanhedrin 2a, Chullin 2a, Ketubot 2a)
const GEMARA_ARAMAIC = `
תנא היכא קאי דקתני מאימתי ותו מאי שנא דתני בערבית ברישא ליתני דשחרית ברישא תנא אקרא קאי דכתיב בשכבך ובקומך והכי קתני זמן קריאת שמע דשכיבה אימת משעה שהכהנים נכנסין לאכול בתרומתן ואי בעית אימא יליף מברייתו של עולם דכתיב ויהי ערב ויהי בקר יום אחד אי הכי סיפא דקתני בשחר מברך שתים לפניה ואחת לאחריה ובערב מברך שתים לפניה ושתים לאחריה ליתני דערבית ברישא תנא פתח בערבית והדר תני בשחרית עד דקאי בשחרית פריש מילי דשחרית והדר פריש מילי דערבית.
שנים אוחזין בטלית למה לי למיתני זה אומר אני מצאתיה וזה אומר אני מצאתיה זה אומר כולה שלי וזה אומר כולה שלי ליתני חדא חדא קתני זה אומר אני מצאתיה וכולה שלי וזה אומר אני מצאתיה וכולה שלי וליתני אני מצאתיה ואנא ידענא דכולה שלי אי תנא אני מצאתיה הוה אמינא מאי מצאתיה ראיתיה אף על גב דלא אתאי לידיה בראיה בעלמא קני תנא כולה שלי דאית ליה חזקה בגווה.
מאי טעמא תני הכא האשה נקנית והתם תני האיש מקדש משום דבעי למיתני כסף וכסף מנא לן גמר קיחה קיחה משדה עפרון כתיב הכא כי יקח איש אשה וכתיב התם נתתי כסף השדה קח ממני וקיחה איקרי קנין.
אור לארבעה עשר בודקין את החמץ מאי אור רב הונא אמר נגהי ורב יהודה אמר לילי סלקא דעתך מאן דאמר נגהי נגהי ממש ומאן דאמר לילי לילי ממש מיתיבי אור לארבעה עשר ואיתמר עלה אשכחן דאיקרי ליליא אור תא שמע דתניא שפיר קאמר רב יהודה תיובתא דרב הונא תיקו.
אביי ורבא דאמרי תרוייהו הלכתא כוותיה דרב נחמן בדיני וכוותיה דרב ששת באיסורי ואיכא דאמרי איפכא לאוקומי מילתא לאפוקי מדרבי יוסי ולאיתויי הא דאמר רבי יוחנן איתיביה רבי זירא לרבי אסי אוקמיה רב פפא אשכחינהו רב אשי ושבקיה ושקליה ושדריה לקמיה דרבינא.
הילכתא גמירי לה אדרבא ואדרבה דווקא ודוקא כוותיה וכותיה איצטריך ואצטריך אשתכח ואישתכח אשתמיט ואישתמיט מיסתברא ומסתברא דילמא ודלמא.
`;

const PURE_ARAMAIC_GEMARA = `
תנא היכא קאי דקתני מאימתי ותו מאי שנא דתני בערבית ברישא ליתני דשחרית ברישא תנא אקרא קאי והכי קתני אימת ואי בעית אימא יליף אי הכי סיפא דקתני ליתני דערבית ברישא הדר תני עד דקאי פריש מילי דשחרית והדר פריש מילי דערבית.
מאי טעמא תני הכא והתם תני משום דבעי למיתני מנא לן אביי ורבא דאמרי תרוייהו הלכתא כוותיה דרב נחמן בדיני וכוותיה דרב ששת באיסורי ואיכא דאמרי איפכא לאוקומי מילתא לאפוקי מדרבי יוסי ולאיתויי הא דאמר רבי יוחנן איתיביה רבי זירא לרבי אסי אוקמיה רב פפא אשכחינהו רב אשי ושבקיה ושקליה ושדריה לקמיה דרבינא.
סלקא דעתך מאן דאמר נגהי ומאן דאמר לילי מיתיבי ואיתמר עלה אשכחן דאיקרי ליליא תא שמע דתניא שפיר קאמר רב יהודה תיובתא דרב הונא תיקו.
הילכתא גמירי לה אדרבא ואדרבה דווקא ודוקא כוותיה וכותיה איצטריך ואצטריך אשתכח ואישתכח אשתמיט ואישתמיט מיסתברא ומסתברא דילמא ודלמא.
`;

const ABBREVIATIONS_AND_ACRONYMS = `
בס״ד ב״ה רש״י תוס׳ רמב״ם רמב״ן רשב״א ריטב״א רשב״ם ראב״ד רא״ש רי״ף
שו״ע או״ח יו״ד אה״ע חו״מ מ״ב ביה״ל שעה״צ סי׳ ס״ק ד״ה ע״א ע״ב ע״ש ע״כ עכ״ל עכ״פ
קמ״ל אכמ״ל וצ״ע צ״ע צ״ל וצ״ל שליט״א זצ״ל ז״ל וז״ל ע״ה מתני׳ גמ׳ וכו׳ וגו׳
לכאו׳ דו״ק נ״מ ה״מ ה״נ מ״מ א״כ וא״ת י״ל וי״ל ס״ד קס״ד ש״מ ת״ש ת״ר אע״ג אע״פ
ע״י ע״פ ע״ג ע״ד ק״ו גז״ש ק״ש יו״ט ר״ה חוה״מ בהמ״ק משא״כ בע״כ לע״ד נלע״ד
ורש״י בשו״ע דרמב״ם לתוס׳ וכ״כ ועי״ש כ״ג רל״ה תשפ״ז א׳ ב׳ י״ד
`;

const MIXED_HEBREW_ENGLISH = `
In this shiur we examine the machloket between Rashi (רש״י) and Tosafot (תוספות) regarding קריאת שמע בערבית.
The Rambam in Hilchot Kriat Shema (פרק א׳ הלכה ט׳) rules differently from the Shulchan Aruch (שו״ע או״ח סימן רל״ה).
This offline manuscript preserves mixed RTL and LTR typography, accurate niqqud (בְּרֵאשִׁית), and scholarly transliterations such as halachic, sugya, kushya, and Rishonim.
`;

const UNCOMMON_VALID_TORAH_WORDS = [
  'אספקלריא', 'פרוזבול', 'קולמוס', 'גושפנקא', 'אנדרוגינוס', 'טומטום', 'איסטניס',
  'אפותיקי', 'דייתיקי', 'אסמכתא', 'הורמנא', 'פולמוס', 'אכסניא', 'אושפיזא',
  'שושבינא', 'קילורית', 'מתורגמן', 'קטיגור', 'סניגור', 'פלטרין', 'דוכסוסטוס',
  'גוויל', 'שיכרא', 'מורייס', 'חילזון', 'שעטנז', 'מוקצה', 'גרמא', 'חציצה',
  'אומדנא', 'מודעא', 'אונאה', 'חליפין', 'הגבהה', 'דאורייתא', 'מדרבנן', 'בדיעבד',
  'לכתחילה', 'כדאמרינן', 'מדאורייתא', 'למשמרת', 'ובהלכותיהם', 'ומתפללים',
];

const GENUINE_HEBREW_ERRORS = [
  { word: 'שלומז', expectAny: ['שלום'] },
  { word: 'תורהה', expectAny: ['תורה'] },
  { word: 'הלכהה', expectAny: ['הלכה'] },
  { word: 'ברכז', expectAny: ['ברכת', 'ברכה', 'ברכו', 'ברך'] },
  { word: 'שוחלן', expectAny: ['שולחן'] },
  { word: 'קריאתת', expectAny: ['קריאת'] },
  { word: 'משפטט', expectAny: ['משפט'] },
  { word: 'תפילהה', expectAny: ['תפילה'] },
  { word: 'שבתת', expectAny: ['שבת'] },
  { word: 'שלוךם', expectAny: ['שלום'] }, // invalid medial final-letter ך
  { word: 'בםרכה', expectAny: ['ברכה'] }, // invalid medial final-letter ם
  { word: 'גגגגד', expectAny: [] },        // triple repeated letter nonsense
  { word: 'זקספמ', expectAny: [] },        // keyboard mash nonsense
  { word: 'כצגטפ', expectAny: [] },        // impossible consonant cluster
  { word: 'שלוםגכ', expectAny: [] },       // corrupted trailing letters
];

const GENUINE_ARAMAIC_ERRORS = [
  { word: 'מאימתייי', expectAny: [] },
  { word: 'מיתיבייז', expectAny: [] },
  { word: 'תיובתאאא', expectAny: [] },
  { word: 'איבעיאז', expectAny: ['איבעיא'] },
  { word: 'הלכתז', expectAny: ['הלכתא'] },
  { word: 'קאמרז', expectAny: ['קאמר'] },
  { word: 'פשיטז', expectAny: ['פשיטא'] },
  { word: 'גמרז', expectAny: ['גמרא', 'גמר'] },
  { word: 'דוכתז', expectAny: ['דוכתא'] },
  { word: 'תגכפצא', expectAny: [] },
];

const GENUINE_ENGLISH_ERRORS = [
  { word: 'mispelled', expect: 'misspelled' },
  { word: 'recieve', expect: 'receive' },
  { word: 'definately', expect: 'definitely' },
  { word: 'manuscrpt', expect: 'manuscript' },
  { word: 'comentaries', expect: 'commentaries' },
  { word: 'seperate', expect: 'separate' },
];

test('Corpus evaluation: Ordinary Hebrew, Tanakh (pointed & unpointed), Rabbinic Hebrew, Abbreviations', async () => {
  const spell = await loadSpellService();

  const sections = [
    { name: 'Ordinary Hebrew', text: ORDINARY_HEBREW, mode: 'he', maxFpRate: 0.05 },
    { name: 'Lashon Hakodesh (unpointed)', text: LASHON_HAKODESH_UNPOINTED, mode: 'he', maxFpRate: 0.05 },
    { name: 'Lashon Hakodesh (pointed)', text: LASHON_HAKODESH_POINTED, mode: 'he', maxFpRate: 0.06 },
    { name: 'Rabbinic Hebrew', text: RABBINIC_HEBREW, mode: 'he', maxFpRate: 0.04 },
    { name: 'Abbreviations & Acronyms', text: ABBREVIATIONS_AND_ACRONYMS, mode: 'he', maxFpRate: 0.02 },
  ];

  for (const s of sections) {
    const res = evaluatePassage(spell, s.text, s.mode);
    assert.ok(
      res.fpRate <= s.maxFpRate,
      `${s.name}: false-positive rate ${(res.fpRate * 100).toFixed(1)}% (${res.flagged.length}/${res.total}) exceeded ${(s.maxFpRate * 100).toFixed(1)}%. Flagged: ${res.flagged.join(', ')}`
    );
  }
});

test('Corpus evaluation: Real Talmud Bavli Aramaic passages (conservative mode)', async () => {
  const spell = await loadSpellService();
  // Pure Aramaic Gemara dialogue checked strictly in `arc` mode
  const resPureArc = evaluatePassage(spell, PURE_ARAMAIC_GEMARA, 'arc', 'conservative');
  // Full interleaved Bavli passages (with Mishnah/Tanakh Hebrew quotes) checked in `auto` mode
  const resAuto = evaluatePassage(spell, GEMARA_ARAMAIC, 'auto', 'conservative');

  assert.ok(
    resPureArc.fpRate <= 0.04,
    `Pure Gemara Aramaic (arc mode): false-positive rate ${(resPureArc.fpRate * 100).toFixed(1)}% (${resPureArc.flagged.length}/${resPureArc.total}). Flagged: ${resPureArc.flagged.join(', ')}`
  );
  assert.ok(
    resAuto.fpRate <= 0.03,
    `Full Bavli Gemara (auto mode): false-positive rate ${(resAuto.fpRate * 100).toFixed(1)}% (${resAuto.flagged.length}/${resAuto.total}). Flagged: ${resAuto.flagged.join(', ')}`
  );
});

test('Corpus evaluation: Mixed Hebrew/English and valid uncommon Torah vocabulary', async () => {
  const spell = await loadSpellService();
  const mixed = evaluatePassage(spell, MIXED_HEBREW_ENGLISH, 'auto', 'conservative');
  assert.equal(
    mixed.flagged.length,
    0,
    `Mixed Hebrew/English unexpectedly flagged: ${mixed.flagged.join(', ')}`
  );

  const empty = new Set();
  const flaggedUncommon = UNCOMMON_VALID_TORAH_WORDS.filter(
    (w) => !spell.checkToken(w, 'auto', empty, empty, 'conservative').valid
  );
  const fpRate = flaggedUncommon.length / UNCOMMON_VALID_TORAH_WORDS.length;
  assert.ok(
    fpRate <= 0.05,
    `Uncommon Torah words false positives: ${flaggedUncommon.length}/${UNCOMMON_VALID_TORAH_WORDS.length}: ${flaggedUncommon.join(', ')}`
  );
});

test('Corpus evaluation: Genuine Hebrew, Aramaic, and English errors are caught with useful suggestions', async () => {
  const spell = await loadSpellService();
  const empty = new Set();

  // Hebrew errors
  const missedHeb = [];
  const badHebSug = [];
  for (const item of GENUINE_HEBREW_ERRORS) {
    const res = spell.checkToken(item.word, 'he', empty, empty, 'conservative');
    if (res.valid) missedHeb.push(item.word);
    if (item.expectAny.length > 0) {
      const sugs = spell.getSuggestions(item.word, 'he', empty, 5);
      if (!item.expectAny.some((e) => sugs.includes(e))) {
        badHebSug.push(`${item.word} -> [${sugs.join(', ')}]`);
      }
    }
  }
  assert.equal(missedHeb.length, 0, `Missed Hebrew errors: ${missedHeb.join(', ')}`);
  assert.ok(
    badHebSug.length <= 2,
    `Hebrew suggestion quality misses (${badHebSug.length}): ${badHebSug.join('; ')}`
  );

  // Aramaic errors
  const missedArc = [];
  const badArcSug = [];
  for (const item of GENUINE_ARAMAIC_ERRORS) {
    const res = spell.checkToken(item.word, 'arc', empty, empty, 'conservative');
    if (res.valid) missedArc.push(item.word);
    if (item.expectAny.length > 0) {
      const sugs = spell.getSuggestions(item.word, 'arc', empty, 5);
      if (!item.expectAny.some((e) => sugs.includes(e))) {
        badArcSug.push(`${item.word} -> [${sugs.join(', ')}]`);
      }
    }
  }
  assert.equal(missedArc.length, 0, `Missed Aramaic errors: ${missedArc.join(', ')}`);
  assert.ok(
    badArcSug.length <= 1,
    `Aramaic suggestion quality misses (${badArcSug.length}): ${badArcSug.join('; ')}`
  );

  // English errors
  for (const item of GENUINE_ENGLISH_ERRORS) {
    const res = spell.checkToken(item.word, 'auto', empty, empty, 'conservative');
    assert.equal(res.valid, false, `Missed English error "${item.word}"`);
    const sugs = spell.getSuggestions(item.word, 'en', empty, 5);
    assert.ok(
      sugs.includes(item.expect),
      `Expected "${item.expect}" in suggestions for "${item.word}", got [${sugs.join(', ')}]`
    );
  }
});

test('Language separation: pure modern Hebrew words are not falsely classified as Aramaic', async () => {
  const spell = await loadSpellService();
  const empty = new Set();
  for (const heb of ['מתרגש', 'מתעצבן', 'מתפנק']) {
    const res = spell.checkToken(heb, 'auto', empty, empty, 'conservative');
    assert.equal(res.language, 'he', `Expected "${heb}" to classify as Hebrew, not Aramaic`);
  }
  for (const arcTypo of ['הלכתזא', 'קאמריתוןז', 'דקאמרז']) {
    const res = spell.checkToken(arcTypo, 'auto', empty, empty, 'conservative');
    assert.equal(res.valid, false);
    assert.equal(res.language, 'arc', `Expected "${arcTypo}" to classify as Aramaic`);
  }
});

test('Regression: word-final non-final letters rejected in both Hebrew and Aramaic with exact fix', async () => {
  const spell = await loadSpellService();
  const empty = new Set();

  const cases = [
    { word: 'שלומ', mode: 'he', expect: 'שלום' },
    { word: 'שָׁלוֹמ', mode: 'he', expect: 'שָׁלוֹם' },
    { word: 'השמימ', mode: 'he', expect: 'השמים' },
    { word: 'הכהנימ', mode: 'he', expect: 'הכהנים' },
    { word: 'בתרומתנ', mode: 'he', expect: 'בתרומתן' },
    { word: 'צדיקימ', mode: 'he', expect: 'צדיקים' },
    { word: 'מסמכימ', mode: 'he', expect: 'מסמכים' },
    { word: 'אמריננ', mode: 'arc', expect: 'אמרינן' },
    { word: 'מנלנ', mode: 'arc', expect: 'מנלן' },
    { word: 'מתקיפ', mode: 'arc', expect: 'מתקיף' },
    { word: 'אזליננ', mode: 'arc', expect: 'אזלינן' },
    { word: 'חיישיננ', mode: 'arc', expect: 'חיישינן' },
  ];
  for (const c of cases) {
    const res = spell.checkToken(c.word, c.mode, empty, empty, 'conservative');
    assert.equal(res.valid, false, `Expected final-letter typo "${c.word}" to be flagged in ${c.mode}`);
    const sugs = spell.getSuggestions(c.word, c.mode, empty, 5);
    assert.equal(sugs[0], c.expect, `Expected top suggestion "${c.expect}" for "${c.word}", got [${sugs.join(', ')}]`);
  }
});

test('Regression: legitimate triple-ב, double-ה, 2-letter prefixes on abbreviations & Aramaic א- proclitic', async () => {
  const spell = await loadSpellService();
  const empty = new Set();

  for (const ok of [
    'בבבא', 'בבבל', 'ובבבא', 'ובבבלי',
    'הגבהה', 'בהגבהה', 'ההגבהה', 'הגהה',
    'דבגמ׳', 'ובתוס׳', 'לתת', 'רבי', 'רבן', 'אבל', 'נר', 'דף', 'לב', 'לבך', 'יי',
  ]) {
    const res = spell.checkToken(ok, 'auto', empty, empty, 'conservative');
    assert.equal(res.valid, true, `Expected legitimate Torah word "${ok}" to be accepted`);
  }

  for (const okArc of ['אמתניתין', 'ארישא', 'אסיפא', 'אקרא', 'אברייתא', 'אגופיה', 'הכא', 'פפא', 'אלא', 'זיל']) {
    const res = spell.checkToken(okArc, 'arc', empty, empty, 'conservative');
    assert.equal(res.valid, true, `Expected legitimate Aramaic word "${okArc}" to be accepted in arc mode`);
  }

  // Synthetic 2-letter / XXא gibberish purged from ARAMAIC_LEXICON
  for (const badArc of ['דתפ', 'בצט', 'לפג', 'פגא', 'צטא', 'תסא', 'הכלתא']) {
    const res = spell.checkToken(badArc, 'arc', empty, empty, 'conservative');
    assert.equal(res.valid, false, `Expected bogus token "${badArc}" to be rejected in arc mode`);
  }
});

test('Regression: niqqud preserved in suggestions & token cache respects custom/ignored word changes', async () => {
  const spell = await loadSpellService();
  const empty = new Set();

  const pointedCases = [
    { word: 'בְּרֵאשִׁיתת', expect: 'בְּרֵאשִׁית' },
    { word: 'שָׁלוֹמ', expect: 'שָׁלוֹם' },
    { word: 'תּוֹרָהה', expect: 'תּוֹרָה' },
    { word: 'מִזְמוֹרז', expect: 'מִזְמוֹר' },
  ];
  for (const c of pointedCases) {
    const sugs = spell.getSuggestions(c.word, 'he', empty, 3);
    assert.ok(
      sugs.includes(c.expect),
      `Expected niqqud-preserved "${c.expect}" for "${c.word}", got [${sugs.join(', ')}]`
    );
  }

  // Cache respects customDict / ignoredWords mutations
  const custom = new Set();
  const ignored = new Set();
  assert.equal(spell.checkToken('שלומז', 'he', custom, ignored).valid, false);
  custom.add('שלומז');
  assert.equal(spell.checkToken('שלומז', 'he', custom, ignored).valid, true);
  custom.delete('שלומז');
  assert.equal(spell.checkToken('שלומז', 'he', custom, ignored).valid, false);
  ignored.add('שלומז');
  assert.equal(spell.checkToken('שלומז', 'he', custom, ignored).valid, true);
});

test('Full multi-source corpus: separate Hebrew & Aramaic FP/FN rates, language separation & speed', async () => {
  const { CORPUS_PASSAGES, HEBREW_NOT_ARAMAIC } = await import('./corpus/torah-corpus.mjs');
  const spell = await loadSpellService();
  const empty = new Set();

  const totals = {
    he: { tokens: 0, fp: 0, typos: 0, fn: 0, sugTotal: 0, sugTop5: 0 },
    arc: { tokens: 0, fp: 0, typos: 0, fn: 0, sugTotal: 0, sugTop5: 0 },
  };

  for (const p of CORPUS_PASSAGES) {
    const toks = tokenize(p.text);
    const flagged = toks.filter((t) => !spell.checkToken(t, p.mode, empty, empty, 'conservative').valid);
    const missed = p.typos.filter((item) => spell.checkToken(item.word, p.mode, empty, empty, 'conservative').valid);

    let sugTotal = 0;
    let sugTop5 = 0;
    for (const item of p.typos) {
      if (item.expected.length === 0) continue;
      sugTotal++;
      const r = spell.checkToken(item.word, p.mode, empty, empty, 'conservative');
      const lang = p.mode === 'arc' ? 'arc' : r.language === 'arc' ? 'arc' : 'he';
      const sugs = spell.getSuggestions(item.word, lang, empty, 5);
      if (item.expected.some((e) => sugs.includes(e))) sugTop5++;
    }

    const b = totals[p.language];
    b.tokens += toks.length;
    b.fp += flagged.length;
    b.typos += p.typos.length;
    b.fn += missed.length;
    b.sugTotal += sugTotal;
    b.sugTop5 += sugTop5;
  }

  assert.ok(totals.he.fp / totals.he.tokens <= 0.01, `Hebrew corpus FP rate too high: ${totals.he.fp}/${totals.he.tokens}`);
  assert.ok(totals.arc.fp / totals.arc.tokens <= 0.01, `Aramaic corpus FP rate too high: ${totals.arc.fp}/${totals.arc.tokens}`);
  assert.ok(totals.he.fn / totals.he.typos <= 0.08, `Hebrew corpus FN rate too high: ${totals.he.fn}/${totals.he.typos}`);
  assert.ok(totals.arc.fn / totals.arc.typos <= 0.08, `Aramaic corpus FN rate too high: ${totals.arc.fn}/${totals.arc.typos}`);
  assert.equal(totals.he.sugTop5, totals.he.sugTotal, 'All expected Hebrew suggestions should appear in top 5');
  assert.equal(totals.arc.sugTop5, totals.arc.sugTotal, 'All expected Aramaic suggestions should appear in top 5');

  const leaked = HEBREW_NOT_ARAMAIC.filter(
    (w) => spell.checkToken(w, 'arc', empty, empty, 'conservative').valid
  );
  assert.deepEqual(leaked, [], `Modern Hebrew words leaked into strict arc mode: ${leaked.join(', ')}`);

  // Performance budget: 10,000 tokens in auto mode < 150ms
  const allToks = CORPUS_PASSAGES.flatMap((p) => tokenize(p.text));
  const batch = [];
  while (batch.length < 10000) batch.push(...allToks);
  const t0 = performance.now();
  for (const t of batch) spell.checkToken(t, 'auto', empty, empty, 'conservative');
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 150, `Expected 10,000 tokens < 150ms, took ${elapsed.toFixed(1)}ms`);
});

