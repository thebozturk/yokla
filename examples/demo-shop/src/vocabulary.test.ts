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
  SPLIT_NAMES,
  type Terms,
  TURKISH_SUFFIX,
  untyped,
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

  // A split name takes an English ending only (ADR-0117).
  it.each(ENGLISH.filter((term) => term.length >= 4 && !SPLIT_NAMES.has(term)))(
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

  it.each(
    PRODUCTS.flatMap((terms) => terms.en).filter(
      (term) => term.length >= 4 && !SPLIT_NAMES.has(term),
    ),
  )('reads the English "%s" with any suffix in a Turkish message, as before', (term) => {
    for (const suffix of ['', 'ing', 'ed', 'lar']) {
      expect(names(`a ${term}${suffix} b`, term, 'tr'), suffix).toBe(true);
    }
  });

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

describe('SPLIT_NAMES: a one-word product name written as two (ADR-0117)', () => {
  it('holds each two-word English product word whose words, joined, are a word of its product', () => {
    expect([...SPLIT_NAMES].toSorted()).toEqual([
      'back pack',
      'day pack',
      'foot wear',
      'head lamp',
      'ruck sack',
      'wind breaker',
    ]);
    for (const terms of PRODUCTS) {
      for (const term of terms.en.filter((word) => word.includes(' '))) {
        // The other way: "sleeping bag" and "water bottle" are none.
        expect(SPLIT_NAMES.has(term), term).toBe(terms.en.includes(term.replaceAll(' ', '')));
      }
    }
  });

  it.each([...SPLIT_NAMES])(
    'reads "%s" alone or with a plural only, in a message of either language',
    (term) => {
      for (const written of ['tr', 'en'] as const) {
        for (const ending of ['', 's', 'es', "'s", "'ler", '’ler']) {
          expect(names(`a ${term}${ending} b`, term, written), `${ending} (${written})`).toBe(true);
        }
        for (const ending of ['ing', 'ed', 'ages', 'lar', 'ler']) {
          expect(names(`a ${term}${ending} b`, term, written), `${ending} (${written})`).toBe(
            false,
          );
        }
      }
    },
  );

  it('reads a split name as an English message does where the product is not read', () => {
    // After "back" (ADR-0113), an English word takes the endings of ADR-0111.
    const terms: Terms = { tr: [], en: ['back pack'] };
    expect(longestTerm('back packing', terms, 'tr')).toBe(9);
    expect(longestTerm('back packages', terms, 'tr')).toBe(0);
  });

  it('reads a word of one word with any suffix in a Turkish message, as before', () => {
    const terms: Terms = { tr: [], en: ['backpack', 'back pack', 'jacket'] };
    expect(longestProductTerm('backpackler', terms, 'tr')).toBe(8);
    expect(longestProductTerm('jacketlar', terms, 'tr')).toBe(6);
    expect(longestProductTerm('back packler', terms, 'tr')).toBe(0);
  });
});

/** Each part of a Turkish suffix chain, folded, in each harmony (ADR-0118). */
const SUFFIX_PARTS: readonly string[] = [
  // A suffix that makes a word.
  'lik',
  'luk',
  'li',
  'lu',
  'siz',
  'suz',
  'ci',
  'cu',
  'cik',
  'cuk',
  // The plural.
  'lar',
  'ler',
  // A possessive.
  'im',
  'um',
  'm',
  'in',
  'un',
  'n',
  'si',
  'su',
  'i',
  'u',
  'imiz',
  'umuz',
  'miz',
  'iniz',
  'unuz',
  'niz',
  // A case.
  'yi',
  'yu',
  'ya',
  'ye',
  'a',
  'e',
  'da',
  'de',
  'ta',
  'te',
  'nda',
  'nde',
  'dan',
  'den',
  'tan',
  'ten',
  'ndan',
  'nden',
  'nin',
  'nun',
  'ni',
  'nu',
  'na',
  'ne',
  'yla',
  'yle',
  'la',
  'le',
  // -ki and -dır.
  'ki',
  'dir',
  'dur',
  'tir',
  'tur',
];

/** Chains of several parts, in order. */
const SUFFIX_CHAINS: readonly string[] = [
  // -ları: the plural and -ı.
  'lari',
  'leri',
  'larimizdaki',
  'lerinden',
  'sindan',
  'lariyla',
  'imizdeki',
  'liklar',
  'cilarin',
  'sizdir',
  'larda',
  'ninki',
];

/** Endings that are no Turkish suffix chain: English endings and parts out of order. */
const NO_SUFFIX: readonly string[] = [
  'h',
  'hs',
  'll',
  'tom',
  'ative',
  'acles',
  'ity',
  'neck',
  'strap',
  'igating',
  'ly',
  'x',
  'kilar',
  'dalar',
  'dirlar',
  '0',
];

/**
 * The endings of NO_SUFFIX that don't start with the last letter of `term`:
 * that letter doubled is a typo the shop reads past, as in "siyahh".
 */
function noSuffixAfter(term: string): string[] {
  return NO_SUFFIX.filter((ending) => !ending.startsWith(term.slice(-1)));
}

/** Whether a folded text without a language hint holds `term`, a word of `language`. */
function readsWithoutHint(text: string, term: string, language: 'tr' | 'en'): boolean {
  const terms: Terms = language === 'tr' ? { tr: [term], en: [] } : { tr: [], en: [term] };
  return longestTerm(text, terms, 'neither') === term.length;
}

describe('TURKISH_SUFFIX: a Turkish suffix chain (ADR-0118)', () => {
  it.each([...SUFFIX_PARTS, ...SUFFIX_CHAINS, ''])('reads "%s" as a chain', (ending) => {
    expect(TURKISH_SUFFIX.test(ending)).toBe(true);
  });

  it.each(NO_SUFFIX)('reads "%s" as no chain', (ending) => {
    expect(TURKISH_SUFFIX.test(ending)).toBe(false);
  });
});

describe('untyped: a text with one typo undone (ADR-0118)', () => {
  it('undoes a swap, a doubled letter and a dropped letter', () => {
    expect(untyped('lar')).toContain('lar');
    expect(untyped('lra')).toContain('lar');
    expect(untyped('llar')).toContain('lar');
    expect(untyped('lr')).toContain('lar');
    expect(untyped('ar')).toContain('lar');
    expect(untyped('la')).toContain('lar');
  });

  it('undoes one typo only', () => {
    expect(untyped('rl')).not.toContain('lar');
    expect(untyped('llra')).not.toContain('lar');
    expect(untyped('lrr')).not.toContain('lar');
  });
});

describe('longestTerm: a message without a language hint (ADR-0118)', () => {
  const oneWord = TURKISH.filter((term) => !term.includes(' '));

  it.each(oneWord)(
    'reads the Turkish "%s" alone, with an English plural or with a Turkish suffix chain',
    (term) => {
      for (const ending of ['', 's', "'s", "'lar", ...SUFFIX_PARTS, ...SUFFIX_CHAINS]) {
        expect(readsWithoutHint(`a ${term}${ending} b`, term, 'tr'), ending).toBe(true);
        expect(readsWithoutHint(`a ${term}${ending}`, term, 'tr'), ending).toBe(true);
      }
      for (const ending of noSuffixAfter(term)) {
        expect(readsWithoutHint(`a ${term}${ending} b`, term, 'tr'), ending).toBe(false);
      }
    },
  );

  it.each(oneWord)('reads the Turkish "%s" past one typo, not two', (term) => {
    const last = term.at(-1) ?? '';
    // The last letter doubled, and a swap, a drop or a double inside the suffix.
    // An English plural's s doubled, too.
    for (const typo of [last, `${last}lar`, 'lra', 'lr', 'llar', 'larimzi', 'larimz', 'ss']) {
      expect(readsWithoutHint(`a ${term}${typo} b`, term, 'tr'), typo).toBe(true);
    }
    for (const typos of ['lrr', 'rlr', 'lrimz', 'lraimz', 'lrdna']) {
      expect(readsWithoutHint(`a ${term}${typos} b`, term, 'tr'), typos).toBe(false);
    }
  });

  it.each(TURKISH.filter((term) => term.includes(' ')))(
    'reads the Turkish "%s", of two words, with any suffix, as in a Turkish message',
    (term) => {
      for (const ending of ['', 'lar', 'ebilir', 'h']) {
        expect(readsWithoutHint(`a ${term}${ending} b`, term, 'tr'), ending).toBe(true);
      }
    },
  );

  it.each(ENGLISH.filter((term) => term.length >= 4 && !SPLIT_NAMES.has(term)))(
    'reads the English "%s" with an English ending or a Turkish suffix chain, not at the start of a longer word',
    (term) => {
      for (const ending of ['', 's', 'es', 'ed', 'ing', 'able', "'s", 'ler', 'lar', 'leri']) {
        expect(readsWithoutHint(`a ${term}${ending} b`, term, 'en'), ending).toBe(true);
      }
      for (const ending of [...SUFFIX_CHAINS, 'lre', 'llar']) {
        expect(readsWithoutHint(`a ${term}${ending} b`, term, 'en'), ending).toBe(true);
      }
      for (const ending of noSuffixAfter(term)) {
        expect(readsWithoutHint(`a ${term}${ending} b`, term, 'en'), ending).toBe(false);
      }
    },
  );

  it('gives the longest term a word holds', () => {
    const terms: Terms = { tr: [], en: ['water bottle', 'bottle'] };
    expect(longestTerm('a water bottlelar b', terms, 'neither')).toBe(12);
    expect(longestTerm('a bottlelar b', terms, 'neither')).toBe(6);
  });

  it('reads a product word with a plural, past its English endings, and a Turkish suffix chain', () => {
    const terms: Terms = { tr: [], en: ['tent', 'jacket', 'backpack'] };
    for (const text of ['tents', 'tentler', 'jacketlarin', 'backpackler', 'tentss']) {
      expect(longestProductTerm(text, terms, 'neither'), text).toBeGreaterThan(0);
    }
    for (const text of ['tentative', 'tentacles', 'backpacking', 'jacketing']) {
      expect(longestProductTerm(text, terms, 'neither'), text).toBe(0);
    }
  });

  it('reads a short English word and a split name as in a message of either language', () => {
    expect(readsWithoutHint('a mens b', 'men', 'en')).toBe(true);
    expect(readsWithoutHint('a manager b', 'man', 'en')).toBe(false);
    expect(readsWithoutHint('a manlar b', 'man', 'en')).toBe(false);
    const split: Terms = { tr: [], en: ['back pack'] };
    expect(longestProductTerm('back packs', split, 'neither')).toBe(9);
    expect(longestProductTerm('back packages', split, 'neither')).toBe(0);
    expect(longestProductTerm('back packler', split, 'neither')).toBe(0);
  });

  it('reads "bot" and "bay" as Turkish words', () => {
    for (const term of ENGLISH_TOO) {
      expect(readsWithoutHint(`a ${term} b`, term, 'tr')).toBe(true);
      expect(readsWithoutHint(`a ${term}lar b`, term, 'tr')).toBe(true);
      expect(readsWithoutHint(`a ${term}h b`, term, 'tr')).toBe(false);
    }
  });
});
