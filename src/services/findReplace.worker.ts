import { findInText } from './findReplace';

self.onmessage = (event: MessageEvent<{ texts: string[]; source: string; flags: string }>) => {
  const { texts, source, flags } = event.data;
  const pattern = new RegExp(source, flags);
  const maxMatches = 10000;
  let remaining = maxMatches + 1;
  const results: ReturnType<typeof findInText>[] = [];
  for (const text of texts) {
    const matches = findInText(text, pattern, remaining);
    remaining -= matches.length;
    if (remaining === 0) break;
    results.push(matches);
  }
  self.postMessage(remaining === 0 ? null : results);
};
