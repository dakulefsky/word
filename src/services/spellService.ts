import type { SpellIssue } from '../types/ktav';

/**
 * Preserved from Yair Daniel's otzaria-word-plugin:
 * The Torah dictionary (`window._torahDict`) was compiled with single-letter
 * grammatical prefixes glued onto roots, so a bare root is accepted if it
 * appears directly OR with one of the standard Hebrew/Aramaic prefixes.
 */
const SPELL_PREFIXES = ['ד', 'ו', 'ב', 'כ', 'ל', 'מ', 'ה', 'ש'];
const HEBREW_LETTERS = 'אבגדהוזחטיכלמנסעפצקרשתךםןףץ';
const HEBREW_WORD_RE = /[א-ת][א-ת\u05B0-\u05C7׳״"'‍]*/g;

export function normalizeHebrewWord(word: string): string {
  return word
    .replace(/[\u05B0-\u05C7]/g, '') // strip niqqud & cantillation
    .replace(/״/g, '"')
    .replace(/׳/g, "'")
    .replace(/^['"]+|['"]+$/g, '');
}

export function isTorahDictLoaded(): boolean {
  return typeof window !== 'undefined' && window._torahDict instanceof Set && window._torahDict.size > 0;
}

export function getTorahDictSize(): number {
  return isTorahDictLoaded() ? window._torahDict!.size : 0;
}

export function isKnownHebrewWord(
  rawWord: string,
  customDict: Set<string>,
  baseDict?: Set<string>
): boolean {
  const dict = baseDict || (typeof window !== 'undefined' ? window._torahDict : undefined);
  const clean = normalizeHebrewWord(rawWord);
  if (!clean || clean.length <= 1) return true;
  if (customDict.has(clean) || customDict.has(rawWord)) return true;
  if (!dict) return true;
  if (dict.has(clean)) return true;

  // Check single-prefix forms per upstream dictionary construction
  for (const p of SPELL_PREFIXES) {
    if (dict.has(p + clean)) return true;
  }

  // Strip a leading Hebrew prefix if the remaining stem is known
  if (clean.length >= 3 && SPELL_PREFIXES.includes(clean[0])) {
    const stem = clean.slice(1);
    if (dict.has(stem) || customDict.has(stem)) return true;
  }

  return false;
}

/**
 * Generates fast edit-distance-1 Hebrew spelling suggestions offline
 * without scanning the entire 1.5 MB Set linearly.
 */
export function getHebrewSuggestions(
  rawWord: string,
  customDict: Set<string>,
  limit = 5,
  baseDict?: Set<string>
): string[] {
  const dict = baseDict || (typeof window !== 'undefined' ? window._torahDict : undefined);
  const clean = normalizeHebrewWord(rawWord);
  if (!clean || !dict) return [];

  const found: string[] = [];
  const seen = new Set<string>([clean]);

  const tryCandidate = (cand: string) => {
    if (found.length >= limit || seen.has(cand) || cand.length < 2) return;
    seen.add(cand);
    if (dict.has(cand) || customDict.has(cand)) {
      found.push(cand);
    }
  };

  // 1. Transpositions (very common typing error)
  for (let i = 0; i < clean.length - 1; i++) {
    tryCandidate(clean.slice(0, i) + clean[i + 1] + clean[i] + clean.slice(i + 2));
  }

  // 2. Deletions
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

export function clearSpellMarks(container: HTMLElement): void {
  const marks = container.querySelectorAll('mark.spell-err');
  marks.forEach((m) => {
    const parent = m.parentNode;
    if (!parent) return;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
  });
  container.normalize();
}

export function markSpellErrorsInDom(
  container: HTMLElement,
  customDict: Set<string>,
  ignoredWords: Set<string>
): SpellIssue[] {
  clearSpellMarks(container);
  if (!isTorahDictLoaded()) return [];

  const issueCounts = new Map<string, { word: string; count: number }>();
  const skipTags = new Set(['SCRIPT', 'STYLE', 'SUP', 'SUB']);

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      let p = node.parentNode as HTMLElement | null;
      while (p && p !== container) {
        if (
          skipTags.has(p.tagName) ||
          p.classList?.contains('spell-err') ||
          p.classList?.contains('ktav-toc')
        ) {
          return NodeFilter.FILTER_REJECT;
        }
        p = p.parentNode as HTMLElement | null;
      }
      HEBREW_WORD_RE.lastIndex = 0;
      return HEBREW_WORD_RE.test(node.textContent || '')
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP;
    },
  });

  const textNodes: Text[] = [];
  let current: Node | null;
  while ((current = walker.nextNode())) {
    textNodes.push(current as Text);
  }

  for (const tn of textNodes) {
    const txt = tn.textContent || '';
    const frag = document.createDocumentFragment();
    let last = 0;
    let changed = false;
    HEBREW_WORD_RE.lastIndex = 0;
    let m: RegExpExecArray | null;

    while ((m = HEBREW_WORD_RE.exec(txt)) !== null) {
      if (m.index > last) {
        frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
      }
      const word = m[0];
      const clean = normalizeHebrewWord(word);
      if (ignoredWords.has(clean) || isKnownHebrewWord(word, customDict)) {
        frag.appendChild(document.createTextNode(word));
      } else {
        const mk = document.createElement('mark');
        mk.className = 'spell-err';
        mk.dataset.word = clean;
        mk.textContent = word;
        frag.appendChild(mk);
        changed = true;
        const existing = issueCounts.get(clean);
        if (existing) existing.count++;
        else issueCounts.set(clean, { word, count: 1 });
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

  const issues: SpellIssue[] = [];
  issueCounts.forEach((val, clean) => {
    issues.push({
      word: val.word,
      clean,
      count: val.count,
      suggestions: getHebrewSuggestions(clean, customDict, 4),
    });
  });
  issues.sort((a, b) => b.count - a.count || a.clean.localeCompare(b.clean, 'he'));
  return issues;
}

export function scanHtmlForSpellIssues(
  html: string,
  customDict: Set<string>,
  ignoredWords: Set<string>
): SpellIssue[] {
  if (!isTorahDictLoaded()) return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const text = doc.body.textContent || '';
  const counts = new Map<string, { word: string; count: number }>();
  HEBREW_WORD_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = HEBREW_WORD_RE.exec(text)) !== null) {
    const word = m[0];
    const clean = normalizeHebrewWord(word);
    if (!ignoredWords.has(clean) && !isKnownHebrewWord(word, customDict)) {
      const existing = counts.get(clean);
      if (existing) existing.count++;
      else counts.set(clean, { word, count: 1 });
    }
  }
  const issues: SpellIssue[] = [];
  counts.forEach((val, clean) => {
    issues.push({
      word: val.word,
      clean,
      count: val.count,
      suggestions: getHebrewSuggestions(clean, customDict, 4),
    });
  });
  return issues.sort((a, b) => b.count - a.count);
}
