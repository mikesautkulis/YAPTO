declare module 'nspell' {
  export interface NSpellInstance {
    correct(value: string): boolean;
    suggest(value: string): string[];
    spell(value: string): { correct: boolean; forbidden?: boolean; warn?: boolean };
    add(value: string, model?: string): NSpellInstance;
    remove(value: string): NSpellInstance;
    personal(dic: string): NSpellInstance;
  }

  function nspell(aff: string | Uint8Array, dic?: string | Uint8Array): NSpellInstance;
  export default nspell;
}
