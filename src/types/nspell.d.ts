declare module 'nspell' {
  export interface NSpellInstance {
    correct(word: string): boolean;
    suggest(word: string): string[];
    add(word: string, model?: string): NSpellInstance;
    remove(word: string): NSpellInstance;
    personal(buf: string | Uint8Array): NSpellInstance;
    wordCharacters(): string | undefined;
    spell(word: string): { correct: boolean; forbidden: boolean; warn: boolean };
  }

  export default function nspell(
    aff: string | Uint8Array | { aff: string | Uint8Array; dic?: string | Uint8Array },
    dic?: string | Uint8Array
  ): NSpellInstance;
}
