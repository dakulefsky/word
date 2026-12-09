// The pinned Hspell 1.4 Hunspell generator emits non-combining prefix rules
// with no stripping or continuation flags. Index those rules in reverse so
// loading the dictionary does not expand every possible prefixed word.
export function loadHspellDictionary(aff: string, dic: string) {
  const prefixes = new Map<string, Array<{ flag: string; condition: RegExp }>>();
  const needsAffix = /^NEEDAFFIX\s+(\S+)/m.exec(aff)?.[1];
  const alphabet = Array.from(/^TRY\s+(\S+)/m.exec(aff)?.[1] || '');
  let maxPrefixLength = 0;

  for (const line of aff.split(/\r?\n/)) {
    const [type, flag, strip, addition, condition] = line.trim().split(/\s+/);
    if (type === 'SFX' || type === 'COMPOUNDRULE' || type === 'FLAG') {
      throw new Error('Unsupported Hspell affix rules.');
    }
    if (type !== 'PFX') continue;
    if (strip === 'N' && !condition) continue;
    if (strip !== '0' || !addition || addition.includes('/') || !condition) {
      throw new Error('Unsupported Hspell prefix rule.');
    }
    const prefix = addition === '0' ? '' : addition;
    const rule = { flag, condition: new RegExp(`^${condition}`, 'u') };
    const rules = prefixes.get(prefix);
    if (rules) rules.push(rule);
    else prefixes.set(prefix, [rule]);
    maxPrefixLength = Math.max(maxPrefixLength, prefix.length);
  }

  const stems = new Map<string, string>();
  const standalone = new Set<string>();
  for (const line of dic.trim().split(/\r?\n/).slice(1)) {
    const [entry] = line.trim().split(/\s+/, 1);
    const [stem, flags = ''] = entry.split('/');
    if (!stem) continue;
    stems.set(stem, (stems.get(stem) || '') + flags);
    if (!needsAffix || !flags.includes(needsAffix)) standalone.add(stem);
  }
  if (!stems.size) throw new Error('Empty Hspell dictionary.');

  function correct(word: string): boolean {
    if (standalone.has(word)) return true;
    for (let size = 0; size <= Math.min(maxPrefixLength, word.length - 1); size++) {
      const rules = prefixes.get(word.slice(0, size));
      if (!rules) continue;
      const stem = word.slice(size);
      const flags = stems.get(stem);
      if (flags && rules.some(({ flag, condition }) => flags.includes(flag) && condition.test(stem))) return true;
    }
    return false;
  }

  function suggest(word: string, limit: number): string[] {
    const matches = new Set<string>();
    const add = (candidate: string) => {
      if (matches.size < limit && candidate !== word && correct(candidate)) matches.add(candidate);
    };
    // The existing Torah engine ranks its own candidates first. Check nearby
    // modern-Hebrew spellings here, with bounded work on long tokens.
    if (word.length > 40 || limit <= 0) return [];
    for (let i = 0; i <= word.length && matches.size < limit; i++) {
      const before = word.slice(0, i);
      const after = word.slice(i);
      if (after) add(before + after.slice(1));
      if (after.length > 1) add(before + after[1] + after[0] + after.slice(2));
      for (const letter of alphabet) {
        add(before + letter + after);
        if (after) add(before + letter + after.slice(1));
      }
    }
    return [...matches];
  }

  return { correct, suggest };
}
