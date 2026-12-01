import { describe, expect, it } from 'vitest';
import {
  ABSENT_TYPES,
  CART_TERMS,
  CHEAPER_TERMS,
  COLORS,
  ENGLISH_TOO,
  GENDERS,
  HANDOFF_TERMS,
  longestProductTerm,
  longestTerm,
  OUT_OF_SCOPE_TERMS,
  POLICY_TOPICS,
  PRODUCT_TYPES,
  type Terms,
} from './vocabulary.ts';

/** Every list the scripted model reads requests by. */
const LISTS: readonly Terms[] = [
  ...[...PRODUCT_TYPES, ...ABSENT_TYPES, ...COLORS, ...GENDERS, ...POLICY_TOPICS].map(
    (entry) => entry.terms,
  ),
  OUT_OF_SCOPE_TERMS,
  CHEAPER_TERMS,
  CART_TERMS,
  HANDOFF_TERMS,
];
const TURKISH = LISTS.flatMap((terms) => terms.tr);
const ENGLISH = LISTS.flatMap((terms) => terms.en);

/** Whether a folded text, written in `written`, holds `term`, read as a word of its language. */
function reads(text: string, term: string, language: 'tr' | 'en', written: 'tr' | 'en'): boolean {
  const terms: Terms = language === 'tr' ? { tr: [term], en: [] } : { tr: [], en: [term] };
  return longestTerm(text, terms, written) === term.length;
}

describe('longestTerm: a word in its own language (ADR-0107)', () => {
  it.each(TURKISH)('reads the Turkish "%s" with any suffix in a Turkish message', (term) => {
    expect(reads(`a ${term} b`, term, 'tr', 'tr')).toBe(true);
    expect(reads(`a ${term}lar b`, term, 'tr', 'tr')).toBe(true);
    expect(reads(`a ${term}h b`, term, 'tr', 'tr')).toBe(true);
  });

  it.each(TURKISH.filter((term) => !ENGLISH_TOO.includes(term)))(
    'reads the Turkish "%s" in an English message alone or with an ending a shopper writes, not inside a longer word',
    (term) => {
      for (const ending of ['', 's', "'s", '’s', 'i', 'u', 'si', 'su']) {
        expect(reads(`a ${term}${ending} b`, term, 'tr', 'en'), ending).toBe(true);
        expect(reads(`a ${term}${ending}`, term, 'tr', 'en'), ending).toBe(true);
      }
      for (const longer of ['lar', 'h', 'ss', 'sis', '0']) {
        expect(reads(`a ${term}${longer} b`, term, 'tr', 'en'), longer).toBe(false);
      }
    },
  );

  it.each(ENGLISH_TOO)(
    'reads "%s", a Turkish word that is English too, only in a Turkish message',
    (term) => {
      expect(TURKISH).toContain(term);
      expect(reads(`a ${term} b`, term, 'tr', 'tr')).toBe(true);
      expect(reads(`a ${term} b`, term, 'tr', 'en')).toBe(false);
      expect(reads(`a ${term}s b`, term, 'tr', 'en')).toBe(false);
    },
  );

  it.each(ENGLISH.filter((term) => term.length >= 4))(
    'reads the English "%s" with any suffix in a Turkish message',
    (term) => {
      for (const suffix of ['', 'ing', 'ss', 'lar', 'ity']) {
        expect(reads(`a ${term}${suffix} b`, term, 'en', 'tr'), suffix).toBe(true);
      }
    },
  );

  it.each(ENGLISH.filter((term) => term.length >= 4))(
    'reads the English "%s" in an English message alone or with an English ending, not at the start of a longer word (ADR-0111)',
    (term) => {
      const last = term.at(-1) ?? '';
      for (const ending of ['', 's', 'es', 'ed', 'd', 'ing', 'able', "'s", '’s', 'ss']) {
        expect(reads(`a ${term}${ending} b`, term, 'en', 'en'), ending).toBe(true);
        expect(reads(`a ${term}${ending}`, term, 'en', 'en'), ending).toBe(true);
      }
      // yokla's typos in an ending: the last letter doubled before it.
      for (const ending of [last, `${last}s`, `${last}ing`]) {
        expect(reads(`a ${term}${ending} b`, term, 'en', 'en'), ending).toBe(true);
      }
      for (const longer of ['ity', 'ative', 'lar', 'ful', 'kind', 'ish', '0']) {
        expect(reads(`a ${term}${longer} b`, term, 'en', 'en'), longer).toBe(false);
      }
    },
  );

  it('knows men, man and red as its English words of fewer than four letters (ADR-0108)', () => {
    expect(ENGLISH.filter((term) => term.length < 4).toSorted()).toEqual(['man', 'men', 'red']);
  });

  it.each(ENGLISH.filter((term) => term.length < 4))(
    'reads the short English "%s" alone or with a plural s, not at the start of a longer word (ADR-0108)',
    (term) => {
      for (const written of ['tr', 'en'] as const) {
        for (const ending of ['', 's', "'s", '’s']) {
          expect(reads(`a ${term}${ending} b`, term, 'en', written), ending).toBe(true);
          expect(reads(`a ${term}${ending}`, term, 'en', written), ending).toBe(true);
        }
        for (const longer of ['ager', 'y', 'u', 'tion', 'uce', 'gal', 'ss', 'es', '1']) {
          expect(reads(`a ${term}${longer} b`, term, 'en', written), longer).toBe(false);
        }
      }
    },
  );

  it('reads a term only at the start of a word, and gives the longest', () => {
    expect(longestTerm('x matara', { tr: ['matara'], en: [] }, 'en')).toBe(6);
    expect(longestTerm('xmatara', { tr: ['matara'], en: [] }, 'en')).toBe(0);
    expect(
      longestTerm('a water bottle', { tr: ['matara'], en: ['bottle', 'water bottle'] }, 'en'),
    ).toBe(12);
    expect(longestTerm('kamp ocagi', { tr: ['ocag', 'kamp ocag'], en: ['stove'] }, 'en')).toBe(9);
    expect(longestTerm('nothing here', { tr: ['matara'], en: ['bottle'] }, 'tr')).toBe(0);
  });
});

/** The product words, which name a product with a plural only (ADR-0114). */
const PRODUCTS: readonly Terms[] = [...PRODUCT_TYPES, ...ABSENT_TYPES].map((entry) => entry.terms);

/** Whether a folded text, written in `written`, names a product by its English `term`. */
function names(text: string, term: string, written: 'tr' | 'en'): boolean {
  return longestProductTerm(text, { tr: [], en: [term] }, written) === term.length;
}

describe('longestProductTerm: a product word with a plural only (ADR-0114)', () => {
  it.each(PRODUCTS.flatMap((terms) => terms.en).filter((term) => term.length >= 4))(
    'reads the English "%s" in an English message alone or with a plural, not with ed, ing or able',
    (term) => {
      const last = term.at(-1) ?? '';
      // yokla's typos in a plural stay read: the last letter doubled, one s more.
      for (const ending of ['', 's', 'es', "'s", '’s', 'ss', last, `${last}s`]) {
        expect(names(`a ${term}${ending} b`, term, 'en'), ending).toBe(true);
        expect(names(`a ${term}${ending}`, term, 'en'), ending).toBe(true);
      }
      // A "d" after a word that ends in d is its last letter doubled.
      const others = ['ed', 'd', 'ing', 'able', `${last}ing`, `${last}ed`, 'ity', 'lar'];
      for (const ending of others.filter((other) => other !== last)) {
        expect(names(`a ${term}${ending} b`, term, 'en'), ending).toBe(false);
      }
    },
  );

  it.each(PRODUCTS.flatMap((terms) => terms.en).filter((term) => term.length >= 4))(
    'reads the English "%s" with any suffix in a Turkish message, as before',
    (term) => {
      for (const suffix of ['', 'ing', 'ed', 'lar']) {
        expect(names(`a ${term}${suffix} b`, term, 'tr'), suffix).toBe(true);
      }
    },
  );

  it.each(PRODUCTS)('reads every other word of a product as longestTerm does', (terms) => {
    for (const written of ['tr', 'en'] as const) {
      for (const term of terms.tr) {
        for (const text of [`a ${term} b`, `a ${term}si b`, `a ${term}lar b`, `a ${term}ing b`]) {
          const only: Terms = { tr: [term], en: [] };
          expect(longestProductTerm(text, only, written), `${text} (${written})`).toBe(
            longestTerm(text, only, written),
          );
        }
      }
    }
  });

  it('gives the longest product word of a text', () => {
    const terms: Terms = { tr: [], en: ['tent', 'backpack', 'back pack'] };
    expect(longestProductTerm('backpacking tents', terms, 'en')).toBe(4);
    expect(longestProductTerm('back packs', terms, 'en')).toBe(9);
    expect(longestProductTerm('backpacks and tents', terms, 'en')).toBe(8);
    expect(longestProductTerm('backpacking', terms, 'en')).toBe(0);
  });
});
