import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { buildSync } from 'esbuild';
import { CORPUS_PASSAGES, HEBREW_NOT_ARAMAIC } from './corpus/torah-corpus.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

async function loadSpellService() {
  if (!globalThis.window) globalThis.window = {};
  if (!globalThis.window._torahDict) {
    const dictCode = fs.readFileSync(path.join(ROOT, 'public/vendor/dictionary.js'), 'utf-8');
    vm.runInNewContext(dictCode, { window: globalThis.window });
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ktav-corpus-'));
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
  while ((m = TOKEN_RE.exec(text)) !== null) out.push(m[0]);
  return out;
}

const spell = await loadSpellService();
const empty = new Set();

const totals = {
  he: { tokens: 0, fp: 0, typos: 0, fn: 0, sugTotal: 0, sugTop1: 0, sugTop5: 0 },
  arc: { tokens: 0, fp: 0, typos: 0, fn: 0, sugTotal: 0, sugTop1: 0, sugTop5: 0 },
};

console.log('=== KTAV SPELL-CHECK EVALUATION REPORT ===\n');
for (const p of CORPUS_PASSAGES) {
  const toks = tokenize(p.text);
  const flagged = [];
  for (const t of toks) {
    const r = spell.checkToken(t, p.mode, empty, empty, 'conservative');
    if (!r.valid) flagged.push(t);
  }
  const missed = [];
  const sugMisses = [];
  const garbageSugs = [];
  let top1 = 0;
  let top5 = 0;
  let sugExpectedCount = 0;
  for (const item of p.typos) {
    const r = spell.checkToken(item.word, p.mode, empty, empty, 'conservative');
    if (r.valid) missed.push(`${item.word}(${item.kind})`);
    const langForSug = p.mode === 'arc' ? 'arc' : r.language === 'arc' ? 'arc' : 'he';
    const sugs = spell.getSuggestions(item.word, langForSug, empty, 5);
    if (item.expected.length > 0) {
      sugExpectedCount++;
      if (item.expected.includes(sugs[0])) top1++;
      if (item.expected.some((e) => sugs.includes(e))) top5++;
      else sugMisses.push(`${item.word} -> [${sugs.join(', ')}] (want ${item.expected[0]})`);
    } else if (sugs.length > 0) {
      garbageSugs.push(`${item.word} -> [${sugs.join(', ')}]`);
    }
  }

  const bucket = totals[p.language];
  bucket.tokens += toks.length;
  bucket.fp += flagged.length;
  bucket.typos += p.typos.length;
  bucket.fn += missed.length;
  bucket.sugTotal += sugExpectedCount;
  bucket.sugTop1 += top1;
  bucket.sugTop5 += top5;

  const fpPct = ((flagged.length / toks.length) * 100).toFixed(2);
  const fnPct = ((missed.length / p.typos.length) * 100).toFixed(1);
  console.log(`[${p.label}] (mode=${p.mode})`);
  console.log(`  FP: ${flagged.length}/${toks.length} (${fpPct}%)${flagged.length ? ' -> ' + flagged.join(', ') : ''}`);
  console.log(`  FN: ${missed.length}/${p.typos.length} (${fnPct}%)${missed.length ? ' -> ' + missed.join(', ') : ''}`);
  console.log(`  Suggestions: top1=${top1}/${sugExpectedCount}, top5=${top5}/${sugExpectedCount}`);
  if (sugMisses.length) console.log(`    Missed sugs: ${sugMisses.join(' | ')}`);
  if (garbageSugs.length) console.log(`    Noise sugs on gibberish: ${garbageSugs.join(' | ')}`);
}

console.log('\n--- LANGUAGE SEPARATION (Modern Hebrew in strict arc mode) ---');
const leakedToArc = HEBREW_NOT_ARAMAIC.filter(
  (w) => spell.checkToken(w, 'arc', empty, empty, 'conservative').valid
);
console.log(`  Accepted by arc mode: ${leakedToArc.length}/${HEBREW_NOT_ARAMAIC.length}${leakedToArc.length ? ' -> ' + leakedToArc.join(', ') : ''}`);

console.log('\n--- AGGREGATE BY LANGUAGE ---');
for (const [lang, b] of Object.entries(totals)) {
  const fpPct = ((b.fp / b.tokens) * 100).toFixed(2);
  const fnPct = ((b.fn / b.typos) * 100).toFixed(1);
  console.log(
    `  ${lang.toUpperCase()}: FP=${b.fp}/${b.tokens} (${fpPct}%), FN=${b.fn}/${b.typos} (${fnPct}%), Sug top1=${b.sugTop1}/${b.sugTotal}, top5=${b.sugTop5}/${b.sugTotal}`
  );
}

// Micro-benchmark on ~10,000 tokens
const allTokens = CORPUS_PASSAGES.flatMap((p) => tokenize(p.text));
const repeated = [];
while (repeated.length < 10000) repeated.push(...allTokens);
const t0 = performance.now();
for (const tok of repeated) spell.checkToken(tok, 'auto', empty, empty, 'conservative');
const t1 = performance.now();
console.log(`\n--- PERFORMANCE ---`);
console.log(`  10,000 tokens (auto mode): ${(t1 - t0).toFixed(1)} ms`);
