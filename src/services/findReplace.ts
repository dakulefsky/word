export interface FindMatch {
  index: number;
  text: string;
  captures: Array<string | undefined>;
  groups?: Record<string, string | undefined>;
}

export function findInText(text: string, pattern: RegExp, limit = Infinity): FindMatch[] {
  const matches: FindMatch[] = [];
  if (limit <= 0) return matches;
  for (const match of text.matchAll(pattern)) {
    if (!match[0]) continue;
    matches.push({
      index: match.index,
      text: match[0],
      captures: match.slice(1),
      groups: match.groups,
    });
    if (matches.length >= limit) break;
  }
  return matches;
}

/** Expand JavaScript replacement tokens against the original match and its surrounding text. */
export function expandReplacement(template: string, input: string, match: FindMatch): string {
  return template.replace(/\$(\$|&|`|'|<[^>]*>|\d{1,2})/g, (literal, token: string) => {
    if (token === '$') return '$';
    if (token === '&') return match.text;
    if (token === '`') return input.slice(0, match.index);
    if (token === "'") return input.slice(match.index + match.text.length);
    if (token.startsWith('<')) {
      if (!match.groups) return literal;
      const name = token.slice(1, -1);
      return Object.hasOwn(match.groups, name) ? match.groups[name] ?? '' : '';
    }
    const capture = Number(token);
    if (capture > 0 && capture <= match.captures.length) return match.captures[capture - 1] ?? '';
    const first = Number(token[0]);
    if (token.length === 2 && first > 0 && first <= match.captures.length) {
      return (match.captures[first - 1] ?? '') + token[1];
    }
    return literal;
  });
}
