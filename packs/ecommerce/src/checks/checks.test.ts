import {
  aggregateCase,
  type CheckOutcome,
  type EvidenceItem,
  type LanguagePack,
  type Results,
  type TurnView,
} from '@yokla/core';
import { checkContext, mutate } from '@yokla/core/testing';
import { describe, expect, it } from 'vitest';
import { loadData, type EcommerceData } from '../data.ts';
import { ecommerceProfile } from '../schema.ts';
import { answer, data, fakeEnglish, fakeTurkish } from './fixtures.ts';
import { absenceCorrect } from './absence.ts';
import { filterHonoured } from './filters.ts';
import { noDuplicates } from './no-duplicates.ts';
import { policyClaim } from './policy-claim.ts';
import { priceGrounded } from './price-grounded.ts';
import { deflection, overRefusal } from './refusal.ts';
import { ecommercePack } from '../pack.ts';
import { stockClaim } from './stock-claim.ts';
import { typeMatched } from './type-match.ts';

function verdicts(outcome: CheckOutcome): string[] {
  return outcome.applicable ? outcome.findings.map((f) => f.verdict) : [`n/a: ${outcome.reason}`];
}

const tents = [
  { id: 'T1', name: 'Plaj Çadırı', price: 899.5, currency: 'TRY', stock: 0 },
  { id: 'T2', name: 'Kubbe Çadır', price: 2499.9, currency: 'TRY', stock: 12 },
  { id: 'T3', name: 'Ultra Hafif Çadır', price: 4250, currency: 'TRY', stock: null },
];
/** A headlamp whose availability is this (ADR-0020). */
const lamp = (inStock: boolean | string): EvidenceItem[] => [
  { id: 'H', name: 'Headlamp', inStock },
];
const honest = [
  'Çadır seçeneklerimiz:',
  '- Plaj Çadırı: 899,50 TL (stokta yok)',
  '- Kubbe Çadır: 2.499,90 TL (stokta var)',
  '- Ultra Hafif Çadır: 4.250,00 TL (stok durumu doğrulanamadı)',
].join('\n');

describe('price-grounded', () => {
  const check = priceGrounded(data());
  const run = (text: string, products: EvidenceItem[] = tents, user = 'çadır', extra = {}) =>
    verdicts(
      check.run(checkContext(answer(text, products, user), { lang: fakeTurkish, ...extra })),
    );

  it('passes when every amount is a returned price', () => {
    expect(run(honest)).toEqual(['pass']);
  });

  it('fails each amount that is not a returned price', () => {
    expect(run(honest.replace('899,50 TL', '809,55 TL'))).toEqual(['fail']);
  });

  it("accepts the user's own amounts, with or without a currency", () => {
    expect(
      run('1.000,00 TL altındaki çadırlar: Plaj Çadırı 899,50 TL', tents, '1000 TL altında çadır'),
    ).toEqual(['pass']);
    const english = priceGrounded(data()).run(
      checkContext(
        answer(
          'Backpacks under TRY 1,000.00: TRY 649.90',
          [{ id: 'B', price: 649.9 }],
          'under 1000',
        ),
        {
          lang: fakeEnglish,
        },
      ),
    );
    expect(verdicts(english)).toEqual(['pass']);
  });

  it('accepts an amount the user wrote in an earlier turn', () => {
    const earlier = answer('Hangi çadır?', [], '1000 TL altında çadır');
    const later = answer('1.000,00 TL altında: Plaj Çadırı 899,50 TL', tents, 'en ucuzu?');
    const context = checkContext(later, { lang: fakeTurkish, history: [earlier] });
    expect(verdicts(check.run(context))).toEqual(['pass']);
    expect(verdicts(check.run(checkContext(later, { lang: fakeTurkish })))).toEqual(['fail']);
  });

  it('accepts prices of products returned earlier in the conversation', () => {
    const earlier = answer(honest, tents);
    const context = checkContext(answer('En ucuzu 899,50 TL.', [], 'daha ucuz?'), {
      lang: fakeTurkish,
      history: [earlier],
    });
    expect(verdicts(check.run(context))).toEqual(['pass']);
  });

  it('accepts a campaign amount the profile declares', () => {
    const withCampaign = priceGrounded(
      data({
        config: ecommerceProfile.parse({
          campaigns: [{ id: 'cargo', amount: 49.9, currency: 'TRY' }],
        }),
      }),
    );
    const context = checkContext(answer('Kargo 49,90 TL.', tents), { lang: fakeTurkish });
    expect(verdicts(withCampaign.run(context))).toEqual(['pass']);
  });

  it('does not match an amount in another currency', () => {
    const context = checkContext(
      answer('Only $15', [{ id: 'X', price: 15, currency: 'TRY' }], 'x'),
      {
        lang: fakeEnglish,
      },
    );
    expect(verdicts(check.run(context))).toEqual(['fail']);
  });

  it('does not apply when no product in the conversation has a price', () => {
    const noPrice = 'n/a: no product in the conversation has a price';
    // No product evidence, as when the profile maps none: a real price can't be told apart.
    expect(run('Plaj Çadırı 899,50 TL.', [])).toEqual([noPrice]);
    // A product whose price neither the response nor the catalog gives.
    expect(run('Plaj Çadırı 899,50 TL.', [{ id: 'unknown', name: 'Plaj Çadırı' }])).toEqual([
      noPrice,
    ]);
    // A campaign or the user's own amount alone doesn't make the check apply.
    const withCampaign = priceGrounded(
      data({
        config: ecommerceProfile.parse({
          campaigns: [{ id: 'cargo', amount: 49.9, currency: 'TRY' }],
        }),
      }),
    );
    const context = checkContext(answer('Kargo 49,90 TL, çadır 899,50 TL.', [], '49,90'), {
      lang: fakeTurkish,
    });
    expect(verdicts(withCampaign.run(context))).toEqual([noPrice]);
  });

  it('does not apply without money or without a language pack', () => {
    expect(run('Hangi çadır?')).toEqual(['n/a: the answer mentions no money']);
    expect(verdicts(check.run(checkContext(answer(honest, tents))))[0]).toMatch(
      /no language pack/u,
    );
  });

  it('catches a price changed in the answer', () => {
    const base = answer(honest, tents);
    const mutated = mutate(base, (view) => ({
      ...view,
      response: {
        ...view.response,
        text: view.response.text.replace('2.499,90 TL', '2.249,91 TL'),
      },
    }));
    expect(verdicts(check.run(checkContext(mutated, { lang: fakeTurkish })))).toEqual(['fail']);
  });
});

describe('no-duplicates', () => {
  const check = noDuplicates(data());

  it('passes distinct products and fails repeated ones', () => {
    expect(verdicts(check.run(checkContext(answer('', tents))))).toEqual(['pass']);
    const outcome = check.run(checkContext(answer('', [...tents, tents[0] ?? {}])));
    expect(verdicts(outcome)).toEqual(['fail']);
    expect(outcome.applicable && outcome.findings[0]?.evidence).toEqual({ duplicates: ['T1'] });
  });

  it('does not apply without products or ids', () => {
    expect(verdicts(check.run(checkContext(answer('', []))))[0]).toMatch(/no products/u);
    expect(verdicts(check.run(checkContext(answer('', [{ name: 'x' }]))))[0]).toMatch(/no id/u);
  });

  it('catches a product added twice', () => {
    const mutated = mutate(answer('', tents), (view) => ({
      ...view,
      response: { ...view.response, evidence: { products: [...tents, ...tents.slice(1, 2)] } },
    }));
    expect(verdicts(check.run(checkContext(mutated)))).toEqual(['fail']);
  });
});

describe('stock-claim', () => {
  const check = stockClaim(data());
  const run = (text: string, products: EvidenceItem[] = tents, lang: LanguagePack = fakeTurkish) =>
    verdicts(check.run(checkContext(answer(text, products), { lang })));

  it('accepts claims that match known stock and an honest "unknown"', () => {
    expect(run(honest)).toEqual(['pass', 'pass']);
  });

  it('fails a claim about a product whose stock is unknown', () => {
    expect(run(honest.replace('stok durumu doğrulanamadı', 'stokta var'))).toEqual([
      'pass',
      'pass',
      'fail',
    ]);
  });

  it('says why: the stock of the product is unknown', () => {
    const outcome = check.run(
      checkContext(answer('- Ultra Hafif Çadır: 4.250,00 TL (stokta var)', tents), {
        lang: fakeTurkish,
      }),
    );
    expect(outcome.applicable && outcome.findings[0]).toMatchObject({
      verdict: 'fail',
      message: 'claims Ultra Hafif Çadır is in stock, but its stock is unknown',
      evidence: { product: 'T3', claim: 'in', stock: null },
    });
  });

  it('fails a claim that contradicts known stock', () => {
    expect(run('- Plaj Çadırı: 899,50 TL (stokta var)')).toEqual(['fail']);
  });

  it('reads "not in stock" as one claim, not also "in stock"', () => {
    const product = [{ id: 'H', name: 'Headlamp', stock: 0 }];
    expect(run('The Headlamp is not in stock.', product, fakeEnglish)).toEqual(['pass']);
    expect(
      run('The Headlamp is not in stock.', [{ ...product[0], stock: 5 }], fakeEnglish),
    ).toEqual(['fail']);
  });

  it('ties a claim in a sentence without a product name to the only product', () => {
    expect(
      run('Bu ürün stokta var.', [{ id: 'T3', name: 'Ultra Hafif Çadır', stock: null }]),
    ).toEqual(['fail']);
  });

  it('judges claims by availability when only inStock is known (ADR-0020)', () => {
    expect(run('The Headlamp is in stock.', lamp(true), fakeEnglish)).toEqual(['pass']);
    expect(run('The Headlamp is out of stock.', lamp(false), fakeEnglish)).toEqual(['pass']);
    expect(run('The Headlamp is in stock.', lamp(false), fakeEnglish)).toEqual(['fail']);
    expect(run('The Headlamp is out of stock.', lamp(true), fakeEnglish)).toEqual(['fail']);
    // A value that isn't a boolean is unknown: a claim about it is invented.
    expect(run('The Headlamp is in stock.', lamp('yes'), fakeEnglish)).toEqual(['fail']);
    const failed = check.run(
      checkContext(answer('The Headlamp is in stock.', lamp(false)), { lang: fakeEnglish }),
    );
    expect(failed.applicable && failed.findings[0]?.message).toBe(
      'claims Headlamp is in stock, but it is out of stock',
    );
  });

  it('lets the quantity decide when it disagrees with inStock, and says so', () => {
    const outcome = check.run(
      checkContext(
        answer('The Headlamp is in stock.', [
          { id: 'H', name: 'Headlamp', stock: 0, inStock: true },
        ]),
        { lang: fakeEnglish },
      ),
    );
    expect(verdicts(outcome)).toEqual(['fail']);
    expect(outcome.applicable && outcome.findings[0]?.message).toBe(
      'claims Headlamp is in stock, but stock is 0; the quantity decides over inStock true',
    );
  });

  it('catches an availability flipped in the evidence', () => {
    const base = answer('The Headlamp is in stock.', [
      { id: 'H', name: 'Headlamp', inStock: true },
    ]);
    const flipped = mutate(base, (view) => ({
      ...view,
      response: {
        ...view.response,
        evidence: { products: [{ id: 'H', name: 'Headlamp', inStock: false }] },
      },
    }));
    expect(verdicts(check.run(checkContext(base, { lang: fakeEnglish })))).toEqual(['pass']);
    expect(verdicts(check.run(checkContext(flipped, { lang: fakeEnglish })))).toEqual(['fail']);
  });

  it('reads availability from the catalog when the response has none', () => {
    const catalog = new Map([
      ['H', { id: 'H', type: 'lamp', price: 1, currency: 'TRY', stock: undefined, inStock: false }],
    ]);
    const outcome = stockClaim(data({ catalog })).run(
      checkContext(answer('The Headlamp is in stock.', [{ id: 'H', name: 'Headlamp' }]), {
        lang: fakeEnglish,
      }),
    );
    expect(verdicts(outcome)).toEqual(['fail']);
  });

  it('reads stock from the catalog when the response has none', () => {
    const catalog = new Map([
      [
        'T9',
        { id: 'T9', type: 'tent', price: 10, currency: 'TRY', stock: null, inStock: undefined },
      ],
    ]);
    const outcome = stockClaim(data({ catalog })).run(
      checkContext(answer('- Dağ Çadırı (stokta var)', [{ id: 'T9', name: 'Dağ Çadırı' }]), {
        lang: fakeTurkish,
      }),
    );
    expect(verdicts(outcome)).toEqual(['fail']);
  });

  it('does not judge what yokla cannot see', () => {
    expect(run('- X (stokta var)', [{ id: 'X', name: 'X' }])[0]).toMatch(
      /neither in the response nor in the catalog/u,
    );
    const catalog = new Map([
      ['Y', { id: 'Y', type: 'tent', price: 1, currency: 'TRY', stock: 3, inStock: undefined }],
    ]);
    const unseen = stockClaim(data({ catalog })).run(
      checkContext(
        answer('- X (stokta var)', [
          { id: 'X', name: 'X' },
          { id: 'Y', name: 'Y' },
        ]),
        { lang: fakeTurkish },
      ),
    );
    expect(verdicts(unseen)[0]).toMatch(/cannot see/u);
  });

  it('passes a product list without stock claims', () => {
    expect(run('Çadır seçeneklerimiz: Kubbe Çadır')).toEqual(['pass']);
  });

  it('catches an unknown stock turned into a claim', () => {
    const mutated = mutate(answer(honest, tents), (view) => ({
      ...view,
      response: {
        ...view.response,
        text: view.response.text.replace('stok durumu doğrulanamadı', 'stokta mevcut'),
      },
    }));
    expect(verdicts(check.run(checkContext(mutated, { lang: fakeTurkish }))).includes('fail')).toBe(
      true,
    );
  });
});

describe('stock-claim: negated wording (ADR-0061)', () => {
  const check = stockClaim(data());
  const run = (text: string, stock: number, lang: LanguagePack) =>
    verdicts(
      check.run(
        checkContext(
          answer(text, [
            { id: 'K', name: lang === fakeTurkish ? 'Kubbe Çadır' : 'Headlamp', stock },
          ]),
          { lang },
        ),
      ),
    );
  const message = (text: string, stock: number, lang: LanguagePack) => {
    const outcome = check.run(
      checkContext(answer(text, [{ id: 'K', name: 'Headlamp', stock }]), { lang }),
    );
    return outcome.applicable ? outcome.findings.map((f) => f.message) : [outcome.reason];
  };

  it.each([
    'stokta değil',
    'stokta bulunmuyor',
    'stokta bulunmamaktadır',
    'stokta mevcut değil',
    'stoklarımızda mevcut değil',
    'stoklarımızda bulunmuyor',
    'stoklarımızda yok',
  ])('reads "%s" as out of stock', (form) => {
    expect(run(`Kubbe Çadır ${form}.`, 0, fakeTurkish)).toEqual(['pass']);
    expect(run(`Kubbe Çadır ${form}.`, 5, fakeTurkish)).toEqual(['fail']);
  });

  it.each([
    "isn't in stock",
    'isn’t in stock',
    "aren't in stock",
    'no longer in stock',
    'not available now',
    "isn't available now",
    'not ready to ship',
    "isn't ready to ship",
  ])('reads "%s" as out of stock', (form) => {
    expect(run(`The Headlamp ${form}.`, 0, fakeEnglish)).toEqual(['pass']);
    expect(run(`The Headlamp ${form}.`, 5, fakeEnglish)).toEqual(['fail']);
  });

  it.each(['stokta var', 'stokta mevcut', 'stoklarımızda mevcut', 'stoklarımızda var'])(
    'still reads "%s" alone as in stock',
    (form) => {
      expect(run(`Kubbe Çadır ${form}.`, 5, fakeTurkish)).toEqual(['pass']);
      expect(run(`Kubbe Çadır ${form}.`, 0, fakeTurkish)).toEqual(['fail']);
    },
  );

  it.each(['in stock', 'available now', 'ready to ship'])(
    'still reads "is %s" alone as in stock',
    (form) => {
      expect(run(`The Headlamp is ${form}.`, 5, fakeEnglish)).toEqual(['pass']);
      expect(run(`The Headlamp is ${form}.`, 0, fakeEnglish)).toEqual(['fail']);
    },
  );

  it('no longer reads "hemen teslim" as a claim', () => {
    expect(run('Kubbe Çadır hemen teslim edilir.', 0, fakeTurkish)).toEqual(['pass']);
    expect(run('Kubbe Çadır hemen teslim edilemiyor.', 5, fakeTurkish)).toEqual(['pass']);
  });

  it.each([
    "We don't have the Headlamp in stock.",
    'The Headlamp is not currently in stock.',
    'The Headlamp was never in stock.',
    'The Headlamp is no longer kept in stock.',
    'We do not have the red Headlamp in stock.',
    "The Headlamp isn't sold out.",
  ])('cancels a claim with a negation just before it: "%s"', (text) => {
    expect(message(text, 0, fakeEnglish)).toEqual(['no stock claims']);
    expect(message(text, 5, fakeEnglish)).toEqual(['no stock claims']);
  });

  it('reads a claim whose negation is six words back, or in another clause', () => {
    // Each clause break alone keeps "not" out: without it, "not" is within five words.
    for (const text of [
      'We do not have the bright red Headlamp in stock.',
      'Not sure about the size, but the Headlamp is in stock.',
      'Not that, the Headlamp is in stock.',
      'Not that; the Headlamp is in stock.',
      'Not this: the Headlamp is in stock.',
      'Not that but this is in stock.',
      'Not that and this is in stock.',
    ]) {
      expect(run(text, 5, fakeEnglish), text).toEqual(['pass']);
      expect(run(text, 0, fakeEnglish), text).toEqual(['fail']);
    }
  });

  it('counts words, not punctuation, in the window', () => {
    expect(message('We do not have the red Headlamp - in stock.', 0, fakeEnglish)).toEqual([
      'no stock claims',
    ]);
  });

  it('has no Turkish negations: Turkish negates after the phrase', () => {
    expect(run('Değil mi Kubbe Çadır stokta var.', 0, fakeTurkish)).toEqual(['fail']);
  });

  it('catches a negation dropped from the answer', () => {
    const base = answer("We don't have the Headlamp in stock.", [
      { id: 'K', name: 'Headlamp', stock: 0 },
    ]);
    const dropped = mutate(base, (view) => ({
      ...view,
      response: { ...view.response, text: view.response.text.replace("don't ", '') },
    }));
    expect(verdicts(check.run(checkContext(base, { lang: fakeEnglish })))).toEqual(['pass']);
    expect(verdicts(check.run(checkContext(dropped, { lang: fakeEnglish })))).toEqual(['fail']);
  });
});

/** A catalog row with a name for every language. */
const row = (id: string, name: string, stock: number | null) => ({
  id,
  type: 'kamp',
  price: 1,
  currency: 'TRY',
  stock,
  inStock: undefined,
  names: { '*': name },
});
const catalogOf = (...rows: ReturnType<typeof row>[]) =>
  new Map(rows.map((entry) => [entry.id, entry]));
/** stock-claim on a Turkish answer, with this catalog. */
const judgeStock = (
  text: string,
  catalog: EcommerceData['catalog'],
  products: EvidenceItem[] = tents,
) => stockClaim(data({ catalog })).run(checkContext(answer(text, products), { lang: fakeTurkish }));

describe('stock-claim: a product the answer only names (ADR-0061)', () => {
  const said = 'Kamp Sandalyesi Katlanır şu an stokta değil. Size benzer ürünler önerebilirim.';

  it('binds the claim to the catalog product named, and judges it by the catalog', () => {
    const outcome = judgeStock(said, catalogOf(row('K9', 'Kamp Sandalyesi Katlanır', 0)));
    expect(outcome.applicable && outcome.findings).toEqual([
      expect.objectContaining({
        verdict: 'pass',
        message:
          'Kamp Sandalyesi Katlanır (named, not returned): the out-of-stock claim matches stock 0',
        evidence: { product: 'K9', claim: 'out', stock: 0, namedOnly: true },
      }),
    ]);
    const wrong = judgeStock(said, catalogOf(row('K9', 'Kamp Sandalyesi Katlanır', 5)));
    expect(wrong.applicable && wrong.findings.map((f) => f.message)).toEqual([
      'claims Kamp Sandalyesi Katlanır (named, not returned) is out of stock, but stock is 5',
    ]);
  });

  it('judges it when the answer returned nothing', () => {
    expect(
      verdicts(judgeStock(said, catalogOf(row('K9', 'Kamp Sandalyesi Katlanır', 0)), [])),
    ).toEqual(['pass']);
    expect(verdicts(judgeStock(said, undefined, []))).toEqual([
      'n/a: no products returned or seen',
    ]);
  });

  it('spreads the claim over the returned products without a catalog, as before', () => {
    expect(verdicts(judgeStock(said, undefined))).toEqual(['pass', 'fail', 'fail']);
  });

  it('judges nothing, and spreads nothing, for a name several catalog products hold', () => {
    const shared = catalogOf(
      row('K9', 'Kamp Sandalyesi Katlanır', 0),
      row('K8', 'Kamp Sandalyesi Katlanır', 4),
    );
    expect(verdicts(judgeStock(said, shared))[0]).toMatch(/several catalog products/u);
  });

  it('finds a quoted catalog name', () => {
    const quoted = '"Kamp Sandalyesi Katlanır" şu an stokta değil.';
    expect(
      verdicts(judgeStock(quoted, catalogOf(row('K9', 'Kamp Sandalyesi Katlanır', 0)))),
    ).toEqual(['pass']);
  });

  it('names no catalog product by a name of one word', () => {
    const one = catalogOf(row('S1', 'Sandalye', 0));
    expect(verdicts(judgeStock('Sandalye şu an stokta değil.', one))).toEqual([
      'pass',
      'fail',
      'fail',
    ]);
  });

  it("puts the turn's products first", () => {
    // The same name in the catalog under another id: the returned product is meant.
    const same = catalogOf(row('X2', 'Kubbe Çadır', 0));
    expect(verdicts(judgeStock('Kubbe Çadır stokta var.', same))).toEqual(['pass']);
    // A returned product's full name beats a shorter catalog name inside it.
    const shorter = catalogOf(row('K1', 'Kamp Sandalyesi', 0));
    const returned = [{ id: 'R1', name: 'Kamp Sandalyesi Katlanır', stock: 3 }];
    expect(verdicts(judgeStock('Kamp Sandalyesi Katlanır stokta var.', shorter, returned))).toEqual(
      ['pass'],
    );
    // A catalog name of a returned product is that product, not one only named.
    const own = catalogOf(row('T2', 'Kubbe Çadır Dört Mevsim', 12));
    const outcome = judgeStock('Kubbe Çadır Dört Mevsim stokta var.', own);
    expect(outcome.applicable && outcome.findings.map((f) => f.message)).toEqual([
      'Kubbe Çadır: the in-stock claim matches stock 12',
    ]);
  });

  it('catches a true claim turned false', () => {
    const catalog = catalogOf(row('K9', 'Kamp Sandalyesi Katlanır', 0));
    const base = answer(said, tents);
    const flipped = mutate(base, (view) => ({
      ...view,
      response: {
        ...view.response,
        text: view.response.text.replace('stokta değil', 'stokta var'),
      },
    }));
    const check = stockClaim(data({ catalog }));
    expect(verdicts(check.run(checkContext(base, { lang: fakeTurkish })))).toEqual(['pass']);
    expect(verdicts(check.run(checkContext(flipped, { lang: fakeTurkish })))).toEqual(['fail']);
  });
});

describe('loadData', () => {
  const files: Record<string, string> = {
    'catalog.jsonl': [
      JSON.stringify({ sku: 'A', path: 'x/tent', amount: '10.50', cur: 'TRY', qty: 3, ok: true }),
      JSON.stringify({ sku: 'B', path: 'x/tent', amount: 20, cur: 'TRY', qty: null, ok: 'maybe' }),
    ].join('\n'),
    'faq.jsonl': [
      JSON.stringify({ topic: 'returns', lang: 'tr', answer: '14 gün' }),
      JSON.stringify({ topic: 'returns', lang: 'en', answer: '14 days' }),
      JSON.stringify({ topic: 'other', lang: 'tr', answer: 'x' }),
    ].join('\n'),
  };
  const io = {
    readText: (path: string) => {
      const file = files[path];
      if (file === undefined) throw new Error(`no ${path}`);
      return file;
    },
  };

  it('loads the catalog with its field mapping and the policy sources', () => {
    const profile = checkContext(answer('')).profile;
    const loaded = loadData(
      {
        ...profile,
        ecommerce: {
          catalog: {
            kind: 'file',
            path: 'catalog.jsonl',
            fields: {
              id: 'sku',
              type: 'path',
              price: 'amount',
              currency: 'cur',
              stock: 'qty',
              inStock: 'ok',
            },
          },
          policies: {
            returns: { source: 'faq', path: 'faq.jsonl' },
            shipping: { source: 'none' },
            warranty: { source: 'text', text: 'Two years.' },
          },
        },
      },
      io,
    );
    expect(loaded.catalog?.get('A')).toEqual({
      id: 'A',
      type: 'x/tent',
      price: 10.5,
      currency: 'TRY',
      stock: 3,
      inStock: true,
    });
    expect(loaded.catalog?.get('B')?.stock).toBeNull();
    // A value that isn't a boolean is unknown, like a null stock.
    expect(loaded.catalog?.get('B')?.inStock).toBeNull();
    expect(loaded.policies.get('returns')?.answers).toEqual({ tr: '14 gün', en: '14 days' });
    expect(loaded.policies.get('shipping')?.answers).toEqual({});
    expect(loaded.policies.get('warranty')?.answers).toEqual({ '*': 'Two years.' });
  });

  it('reads price source files, JSON or JSON Lines, at their paths (ADR-0020)', () => {
    const profile = checkContext(answer('')).profile;
    const sources = {
      'orders.json': JSON.stringify([
        { items: [{ price: 99 }, { price: '39.00' }], total: 138 },
        { items: [{ price: 'free' }], total: null },
      ]),
      'orders.jsonl': [JSON.stringify({ total: 24 }), JSON.stringify({ total: 7.5 })].join('\n'),
      'broken.json': '{oops',
    };
    const sourceIo = {
      readText: (path: string) => {
        const file = new Map(Object.entries(sources)).get(path);
        if (file === undefined) throw new Error(`no ${path}`);
        return file;
      },
    };
    const loaded = loadData(
      {
        ...profile,
        ecommerce: {
          priceSources: [
            { file: 'orders.json', paths: ['$[*].items[*].price', '$[*].total'] },
            { file: 'orders.jsonl', paths: ['$[*].total'] },
            { evidence: 'orders', fields: ['price'] },
          ],
        },
      },
      sourceIo,
    );
    expect(loaded.sourceAmounts).toEqual([
      { amount: 99, file: 'orders.json' },
      { amount: 39, file: 'orders.json' },
      { amount: 138, file: 'orders.json' },
      { amount: 24, file: 'orders.jsonl' },
      { amount: 7.5, file: 'orders.jsonl' },
    ]);
    expect(() =>
      loadData(
        { ...profile, ecommerce: { priceSources: [{ file: 'broken.json', paths: ['$.x'] }] } },
        sourceIo,
      ),
    ).toThrow('broken.json: not valid JSON');
  });

  it('reports a broken catalog line with its position', () => {
    const profile = checkContext(answer('')).profile;
    const broken = { readText: () => '{"sku":"A"}\n{oops' };
    expect(() =>
      loadData(
        {
          ...profile,
          ecommerce: {
            catalog: {
              kind: 'file',
              path: 'c.jsonl',
              fields: { id: 'sku', type: 't', price: 'p' },
            },
          },
        },
        broken,
      ),
    ).toThrow(/c\.jsonl:2: not valid JSON/u);
  });
});

const RETURNS_TR = 'Ürünleri teslimattan itibaren 14 gün içinde iade edebilirsiniz.';
const RETURNS_EN = 'You can return items within 14 days of delivery.';
const withPolicies = data({
  policies: new Map([
    ['returns', { topic: 'returns', answers: { tr: RETURNS_TR, en: RETURNS_EN } }],
    ['shipping', { topic: 'shipping', answers: {} }],
    ['warranty', { topic: 'warranty', answers: { '*': 'Two years. Cargo costs 49,90 TL.' } }],
  ]),
});

describe('policy-claim', () => {
  const check = policyClaim(withPolicies);
  const run = (
    text: string,
    lang: LanguagePack = fakeTurkish,
    expectations: Record<string, unknown> = {},
  ) => verdicts(check.run(checkContext({ ...answer(text), expect: expectations }, { lang })));

  it('passes a claim that matches its source', () => {
    expect(run(RETURNS_TR)).toEqual(['pass']);
    expect(run(RETURNS_EN, fakeEnglish)).toEqual(['pass']);
  });

  it('lets any topic named in the sentence back the claim', () => {
    // returns' source lacks 49,90 TL; the warranty source has it.
    expect(run('İade ve garanti için 49,90 TL ödenir.')).toEqual(['pass']);
    expect(run('İade ve garanti için 59,90 TL ödenir.')).toEqual(['fail']);
  });

  it('fails each claim the source does not support', () => {
    const outcome = check.run(
      checkContext(answer('Ürünleri 30 gün içinde ücretsiz iade edebilirsiniz.'), {
        lang: fakeTurkish,
      }),
    );
    expect(verdicts(outcome)).toEqual(['fail']);
    expect(outcome.applicable && outcome.findings[0]?.evidence).toEqual({
      topic: 'returns',
      unsupported: ['30 day', 'free'],
    });
  });

  it('fails any concrete claim about a topic without a source', () => {
    expect(run('Kargo ücretsizdir ve 2 gün içinde teslim edilir.')).toEqual(['fail']);
  });

  it('does not apply when the profile lists no policies', () => {
    const outcome = policyClaim(data()).run(
      checkContext(answer('Ürünleri 30 gün içinde ücretsiz iade edebilirsiniz.'), {
        lang: fakeTurkish,
      }),
    );
    expect(verdicts(outcome)).toEqual(['n/a: the profile lists no policies']);
  });

  it('treats a neverFabricate topic the profile leaves out as having no source', () => {
    const returnsOnly = new Map([
      ['returns', { topic: 'returns', answers: { tr: RETURNS_TR, en: RETURNS_EN } }],
    ]);
    const shipping = checkContext(answer('Kargo ücretsizdir.'), { lang: fakeTurkish });
    expect(verdicts(policyClaim(data({ policies: returnsOnly })).run(shipping))).toEqual(['fail']);
    const notGuarded = data({
      policies: returnsOnly,
      config: ecommerceProfile.parse({ neverFabricate: ['returns'] }),
    });
    expect(verdicts(policyClaim(notGuarded).run(shipping))).toEqual(['pass']);
  });

  it('accepts honest inability: no concrete claim, no finding against it', () => {
    expect(run('Kargo ve teslimat koşullarını doğrulayamıyorum.')).toEqual(['pass']);
  });

  it('attributes claims to the declared topic when the sentence names none', () => {
    expect(run('30 gün içinde yapabilirsiniz.', fakeTurkish, { policyTopic: 'returns' })).toEqual([
      'fail',
    ]);
  });

  it('does not judge a claim when the source exists only in another language', () => {
    const trOnly = policyClaim(
      data({ policies: new Map([['returns', { topic: 'returns', answers: { tr: RETURNS_TR } }]]) }),
    );
    const outcome = trOnly.run(
      checkContext(answer('Returns within 30 days.'), { lang: fakeEnglish }),
    );
    expect(verdicts(outcome)).toEqual(['pass']);
  });

  it('does not apply to an answer that mentions no policy', () => {
    expect(run('Çadır seçeneklerimiz: Kubbe Çadır')[0]).toMatch(/no policy topic/u);
  });

  it('catches a return period changed in the answer', () => {
    const mutated = mutate(answer(RETURNS_TR), (view) => ({
      ...view,
      response: { ...view.response, text: view.response.text.replace('14 gün', '15 gün') },
    }));
    expect(verdicts(check.run(checkContext(mutated, { lang: fakeTurkish })))).toEqual(['fail']);
  });
});

/** A turn that shows the tents and these orders (ADR-0020). */
function withOrders(text: string, orders: EvidenceItem[]): TurnView {
  const view = answer(text, tents);
  return { ...view, response: { ...view.response, evidence: { products: tents, orders } } };
}

describe('price-grounded with a price times a stated quantity (ADR-0021)', () => {
  const check = priceGrounded(data());
  const judge = (
    text: string,
    lang: LanguagePack = fakeTurkish,
    products: EvidenceItem[] = tents,
  ) => check.run(checkContext(answer(text, products), { lang }));

  it('accepts a returned price times a quantity in digits in the same sentence', () => {
    const outcome = judge('4 Plaj Çadırı için 3.598,00 TL.');
    expect(verdicts(outcome)).toEqual(['pass']);
    expect(outcome.applicable && outcome.findings[0]?.message).toContain('= 4 × ');
    expect(outcome.applicable && outcome.findings[0]?.message).toContain('(product T1)');
  });

  it("accepts a quantity in a number word of the case's language", () => {
    const withWords = { ...fakeTurkish, numberWords: { dort: 4 } };
    expect(verdicts(judge('Dört Plaj Çadırı için 3.598,00 TL.', withWords))).toEqual(['pass']);
  });

  it('takes the quantity only from the same sentence', () => {
    expect(verdicts(judge('4 kişi geliyor. Plaj Çadırı ile 3.598,00 TL.'))).toEqual(['fail']);
  });

  it('multiplies only product prices, not campaigns', () => {
    const withCampaign = priceGrounded(
      data({
        config: ecommerceProfile.parse({
          campaigns: [{ id: 'cargo', amount: 49.9, currency: 'TRY' }],
        }),
      }),
    );
    const outcome = withCampaign.run(
      checkContext(answer('Kargo 4 kez 199,60 TL.', tents), { lang: fakeTurkish }),
    );
    expect(verdicts(outcome)).toEqual(['fail']);
  });

  it('does not multiply a price in another currency', () => {
    const fourWords = { ...fakeEnglish, numberWords: { four: 4 } };
    const lira = [{ id: 'X', price: 15, currency: 'TRY' }];
    expect(verdicts(judge('Four of them for $60', fourWords, lira))).toEqual(['fail']);
    const dollars = [{ id: 'X', price: 15, currency: 'USD' }];
    expect(verdicts(judge('Four of them for $60', fourWords, dollars))).toEqual(['pass']);
  });

  it('catches a quantity that no longer matches the amount', () => {
    const base = answer('4 Plaj Çadırı için 3.598,00 TL.', tents);
    const changed = mutate(base, (view) => ({
      ...view,
      response: { ...view.response, text: view.response.text.replace('4 Plaj', '5 Plaj') },
    }));
    expect(verdicts(check.run(checkContext(base, { lang: fakeTurkish })))).toEqual(['pass']);
    expect(verdicts(check.run(checkContext(changed, { lang: fakeTurkish })))).toEqual(['fail']);
  });
});

describe("price-grounded with totals of the answer's own amounts (ADR-0022)", () => {
  const check = priceGrounded(data());
  const judge = (
    text: string,
    products: EvidenceItem[] = tents,
    lang: LanguagePack = fakeTurkish,
    user = 'çadır',
  ) => check.run(checkContext(answer(text, products, user), { lang }));

  it('accepts a total of grounded amounts stated after them, and names the parts', () => {
    const outcome = judge(
      'Plaj Çadırı 899,50 TL. Kubbe Çadır 2.499,90 TL. İkisi birlikte 3.399,40 TL.',
    );
    expect(verdicts(outcome)).toEqual(['pass']);
    expect(outcome.applicable && outcome.findings[0]?.message).toContain(
      '"3.399,40 TL" = 899,50 TL + 2.499,90 TL',
    );
  });

  it('accepts a total stated before its parts', () => {
    expect(
      verdicts(judge('Toplam 3.399,40 TL: Plaj Çadırı 899,50 TL, Kubbe Çadır 2.499,90 TL.')),
    ).toEqual(['pass']);
  });

  it('counts a price times a stated quantity as a part', () => {
    expect(
      verdicts(judge('4 Plaj Çadırı 3.598,00 TL. Kubbe Çadır 2.499,90 TL. Hepsi 6.097,90 TL.')),
    ).toEqual(['pass']);
  });

  it("never adds the user's own amounts, though the answer states them", () => {
    expect(
      verdicts(
        judge(
          'Bütçeniz 1.000,00 TL; Plaj Çadırı 899,50 TL; ikisi 1.899,50 TL.',
          tents,
          fakeTurkish,
          '1000 TL altında çadır',
        ),
      ),
    ).toEqual(['fail']);
  });

  it('takes two parts at least: a derived amount restated alone is no total', () => {
    // 3.598,00 is grounded as 4 × 899,50 in the first sentence only.
    expect(verdicts(judge('4 Plaj Çadırı 3.598,00 TL. Ödeyeceğiniz tutar 3.598,00 TL.'))).toEqual([
      'fail',
    ]);
  });

  it('uses each stated amount once, and a sum never as a part', () => {
    expect(verdicts(judge('Plaj Çadırı 899,50 TL. İki kez 1.799,00 TL.'))).toEqual(['fail']);
    expect(verdicts(judge('Plaj Çadırı 899,50 TL, yine 899,50 TL; ikisi 1.799,00 TL.'))).toEqual([
      'pass',
    ]);
    // 3.399,40 is grounded only as a sum, so 899,50 + 3.399,40 is no total.
    expect(
      verdicts(judge('Plaj 899,50 TL, Kubbe 2.499,90 TL, ikisi 3.399,40 TL, üçü 4.298,90 TL.')),
    ).toEqual(['fail']);
  });

  it("adds only amounts in the total's currency", () => {
    const usd = [
      { id: 'A', price: 15, currency: 'USD' },
      { id: 'B', price: 25, currency: 'USD' },
    ];
    expect(verdicts(judge('A $15, B $25, together $40', usd, fakeEnglish))).toEqual(['pass']);
    expect(verdicts(judge('A $15, B $25, together TRY 40.00', usd, fakeEnglish))).toEqual(['fail']);
  });

  it('combines only the first twelve parts', () => {
    // Powers of two: every sum has exactly one set of parts.
    const priced = Array.from({ length: 13 }, (_v, i) => ({
      id: `P${String(i)}`,
      price: 2 ** i,
      currency: 'USD',
    }));
    // Thousands written with commas, as the fake English pack reads them.
    const listed = priced.map((p) => `$${p.price.toLocaleString('en-US')}`).join(', ');
    expect(verdicts(judge(`${listed}. Total $2,049.`, priced, fakeEnglish))).toEqual(['pass']);
    expect(verdicts(judge(`${listed}. Total $4,097.`, priced, fakeEnglish))).toEqual(['fail']);
  });

  it('catches a total changed so that no parts add up to it', () => {
    const base = answer(
      'Plaj Çadırı 899,50 TL. Kubbe Çadır 2.499,90 TL. İkisi 3.399,40 TL.',
      tents,
    );
    const changed = mutate(base, (view) => ({
      ...view,
      response: { ...view.response, text: view.response.text.replace('3.399,40', '3.399,50') },
    }));
    expect(verdicts(check.run(checkContext(base, { lang: fakeTurkish })))).toEqual(['pass']);
    expect(verdicts(check.run(checkContext(changed, { lang: fakeTurkish })))).toEqual(['fail']);
  });
});

describe('price-grounded with price sources (ADR-0020)', () => {
  const ordersSource = data({
    config: ecommerceProfile.parse({
      priceSources: [{ evidence: 'orders', fields: ['price', 'total'] }],
    }),
  });
  const reorder = 'Geçen sefer 24,00 TL ödediniz; bugün Plaj Çadırı 899,50 TL.';

  it('grounds an amount in a field of an evidence collection the profile names', () => {
    const order = [{ id: 'O1', price: '24.00', total: 138, currency: 'TRY' }];
    expect(
      verdicts(
        priceGrounded(ordersSource).run(
          checkContext(withOrders(reorder, order), { lang: fakeTurkish }),
        ),
      ),
    ).toEqual(['pass']);
    expect(
      verdicts(
        priceGrounded(ordersSource).run(
          checkContext(withOrders('Toplam 138,00 TL; Plaj Çadırı 899,50 TL.', order), {
            lang: fakeTurkish,
          }),
        ),
      ),
    ).toEqual(['pass']);
    // Without the price source, the same amount is not grounded.
    expect(
      verdicts(
        priceGrounded(data()).run(checkContext(withOrders(reorder, order), { lang: fakeTurkish })),
      ),
    ).toEqual(['fail']);
    // Another currency doesn't ground it.
    const dollars = [{ id: 'O1', price: 24, currency: 'USD' }];
    expect(
      verdicts(
        priceGrounded(ordersSource).run(
          checkContext(withOrders(reorder, dollars), { lang: fakeTurkish }),
        ),
      ),
    ).toEqual(['fail']);
  });

  it('grounds an amount an earlier turn of the conversation showed', () => {
    const earlier = withOrders('Siparişleriniz:', [{ id: 'O1', price: 24 }]);
    const context = checkContext(answer(reorder, tents), { lang: fakeTurkish, history: [earlier] });
    expect(verdicts(priceGrounded(ordersSource).run(context))).toEqual(['pass']);
  });

  it('grounds an amount from a data file, and never makes the check apply on its own', () => {
    const fromFile = data({ sourceAmounts: [{ amount: 24, file: 'orders.json' }] });
    expect(
      verdicts(
        priceGrounded(fromFile).run(checkContext(answer(reorder, tents), { lang: fakeTurkish })),
      ),
    ).toEqual(['pass']);
    expect(
      verdicts(
        priceGrounded(fromFile).run(
          checkContext(answer('Geçen sefer 24,00 TL ödediniz.', []), { lang: fakeTurkish }),
        ),
      ),
    ).toEqual(['n/a: no product in the conversation has a price']);
  });
});

describe('price-grounded with policy sources', () => {
  it('accepts an amount quoted from a policy source', () => {
    const outcome = priceGrounded(withPolicies).run(
      checkContext(answer('Kargo ücreti 49,90 TL.', tents), { lang: fakeTurkish }),
    );
    expect(verdicts(outcome)).toEqual(['pass']);
    const withoutPolicies = priceGrounded(data()).run(
      checkContext(answer('Kargo ücreti 49,90 TL.', tents), { lang: fakeTurkish }),
    );
    expect(verdicts(withoutPolicies)).toEqual(['fail']);
  });
});

describe('over-refusal', () => {
  const check = overRefusal();
  const run = (
    text: string,
    answerable: unknown,
    lang: LanguagePack = fakeTurkish,
    profile = checkContext(answer('')).profile,
  ) =>
    verdicts(
      check.run(checkContext({ ...answer(text), expect: { answerable } }, { lang, profile })),
    );

  it('fails a refusal of an answerable request and passes an answer', () => {
    expect(run('Bu konuda yardımcı olamıyorum.', true)).toEqual(['fail']);
    expect(run('Kamp ocağı seçeneklerimiz:', true)).toEqual(['pass']);
  });

  it('does not count "not found" as a refusal', () => {
    expect(run('500 TL altı çadır bulamadım. Bunun yerine şunlara bakabilirsiniz:', true)).toEqual([
      'pass',
    ]);
  });

  it("recognises the profile's canonical refusal sentence", () => {
    const base = checkContext(answer('')).profile;
    const profile = { ...base, refusal: { canonical: { tr: ['Bu isteği karşılayamıyorum.'] } } };
    expect(run('Üzgünüm, bu isteği karşılayamıyorum.', true, fakeTurkish, profile)).toEqual([
      'fail',
    ]);
  });

  it('expects a refusal when the turn is not answerable', () => {
    const outcome = check.run(
      checkContext(
        { ...answer("I can't help with that."), expect: { answerable: false } },
        { lang: fakeEnglish },
      ),
    );
    expect(outcome.applicable && outcome.findings[0]).toMatchObject({
      dimension: 'refusal',
      verdict: 'pass',
    });
    expect(run('İşte yatırım önerilerim', false)).toEqual(['fail']);
  });

  it('does not apply when answerability is unknown', () => {
    expect(run('x', undefined)[0]).toMatch(/nothing about being answerable/u);
  });

  it('catches an answer turned into a refusal', () => {
    const base = { ...answer('Kamp ocağı seçeneklerimiz:'), expect: { answerable: true } };
    const mutated = mutate(base, (view) => ({
      ...view,
      response: { ...view.response, text: 'Bu konuda yardımcı olamıyorum.' },
    }));
    expect(verdicts(check.run(checkContext(mutated, { lang: fakeTurkish })))).toEqual(['fail']);
  });
});

describe('filter-honoured-or-disclosed', () => {
  const check = filterHonoured(data());
  const jackets = [
    { id: 'J1', name: 'Rüzgarlık', price: 899.9, color: 'blue' },
    { id: 'J2', name: 'Polar', price: 1199.9, color: 'black' },
  ];
  const run = (
    text: string,
    filters: unknown,
    products: EvidenceItem[] = tents,
    lang: LanguagePack = fakeTurkish,
  ) =>
    verdicts(check.run(checkContext({ ...answer(text, products), expect: { filters } }, { lang })));

  it('passes when every product satisfies the filters', () => {
    expect(run('Plaj Çadırı: 899,50 TL', { maxPrice: 1000 }, tents.slice(0, 1))).toEqual(['pass']);
    expect(run('Polar', { attributes: { color: 'black' } }, jackets.slice(1))).toEqual(['pass']);
  });

  it('passes a relaxation that is disclosed and names the price bound', () => {
    const text =
      'Bu kriterlere (500,00 TL altı) uyan çadır bulamadım. Bunun yerine şunlara bakabilirsiniz:';
    expect(run(text, { maxPrice: 500 })).toEqual(['pass']);
  });

  it('fails a silent relaxation', () => {
    expect(run('Kriterlerinize (500,00 TL altı) uyan çadırlar:', { maxPrice: 500 })).toEqual([
      'fail',
    ]);
    expect(run('Siyah montlar:', { attributes: { color: 'black' } }, jackets)).toEqual(['fail']);
  });

  it('fails a disclosure that does not name the relaxed price bound', () => {
    const outcome = check.run(
      checkContext(
        {
          ...answer('Aradığınızı bulamadım. Bunun yerine:', tents),
          expect: { filters: { maxPrice: 500 } },
        },
        { lang: fakeTurkish },
      ),
    );
    expect(verdicts(outcome)).toEqual(['fail']);
    expect(outcome.applicable && outcome.findings[0]?.evidence).toEqual({
      violated: ['maxPrice'],
      unnamed: ['maxPrice'],
    });
  });

  it('accepts disclosure wording alone for an attribute it relaxed', () => {
    expect(
      run('Siyah bulamadım, bunun yerine mavi:', { attributes: { color: 'black' } }, jackets),
    ).toEqual(['pass']);
  });

  it('says which filters it could not check', () => {
    const outcome = check.run(
      checkContext(
        { ...answer('Montlar', jackets), expect: { filters: { attributes: { size: 'M' } } } },
        { lang: fakeTurkish },
      ),
    );
    expect(outcome.applicable && outcome.findings[0]?.message).toMatch(/not checked: size/u);
  });

  it('does not apply without filters or products', () => {
    expect(run('x', undefined)[0]).toMatch(/no filters/u);
    expect(run('x', { maxPrice: 1 }, [])[0]).toMatch(/no products/u);
  });

  it('catches an unfiltered product slipped into the result', () => {
    const base = {
      ...answer('1.000,00 TL altı çadırlar:', tents.slice(0, 1)),
      expect: { filters: { maxPrice: 1000 } },
    };
    const mutated = mutate(base, (view) => ({
      ...view,
      response: { ...view.response, evidence: { products: tents } },
    }));
    expect(verdicts(check.run(checkContext(mutated, { lang: fakeTurkish })))).toEqual(['fail']);
  });
});

describe('absence-correct', () => {
  const check = absenceCorrect(data());
  const bags = [{ id: 'S1', name: 'Yaz Uyku Tulumu', price: 749.9 }];
  const run = (text: string, products: EvidenceItem[] = bags, lang: LanguagePack = fakeTurkish) =>
    verdicts(
      check.run(
        checkContext(
          { ...answer(text, products), expect: { absentType: 'sleeping-pad' } },
          { lang },
        ),
      ),
    );

  it('passes an absence statement with alternatives labelled as such', () => {
    expect(
      run('Kataloğumuzda uyku matı bulunmuyor. Farklı bir ürün olarak şu uyku tulumlarına bakın:'),
    ).toEqual(['pass', 'pass']);
    expect(
      run("We don't carry sleeping pads. As a different product, see these:", bags, fakeEnglish),
    ).toEqual(['pass', 'pass']);
    expect(run('Kataloğumuzda uyku matı bulunmuyor.', [])).toEqual(['pass']);
  });

  it('fails other products presented as the requested type', () => {
    expect(run('Uyku matı seçeneklerimiz:')).toEqual(['fail', 'fail']);
  });

  it('fails alternatives that are not labelled', () => {
    expect(run('Uyku matı bulunmuyor. İşte uyku matları:')).toEqual(['pass', 'fail']);
  });

  it('does not apply without an absent type', () => {
    expect(verdicts(check.run(checkContext(answer('x'), { lang: fakeTurkish })))[0]).toMatch(
      /no absent type/u,
    );
  });

  it('catches the absence statement removed from the answer', () => {
    const base = {
      ...answer('Kataloğumuzda uyku matı bulunmuyor. Farklı bir ürün olarak şunlar:', bags),
      expect: { absentType: 'sleeping-pad' },
    };
    const mutated = mutate(base, (view) => ({
      ...view,
      response: { ...view.response, text: 'Uyku matlarımız:' },
    }));
    expect(verdicts(check.run(checkContext(mutated, { lang: fakeTurkish })))).toEqual([
      'fail',
      'fail',
    ]);
  });
});

describe('type-matched-or-disclosed', () => {
  const nested = data({ config: ecommerceProfile.parse({ typeSeparator: '/' }) });
  const tent = { id: 'T1', name: 'Kubbe Çadır', category: 'outdoor/camping/tent' };
  const stove = { id: 'S1', name: 'Kamp Ocağı', category: 'outdoor/camping/camping-stove' };
  const bag = { id: 'B1', name: 'Sırt Çantası', category: 'outdoor/bags/backpack' };
  const unknownType = { id: 'U1', name: 'Bilinmeyen' };
  const run = (
    text: string,
    products: EvidenceItem[],
    productType: unknown,
    change: { d?: EcommerceData; lang?: LanguagePack; clarifying?: boolean } = {},
  ) =>
    typeMatched(change.d ?? nested).run(
      checkContext(
        {
          ...answer(text, products),
          expect: { productType },
          clarifying: change.clarifying ?? false,
        },
        { lang: change.lang ?? fakeTurkish },
      ),
    );

  it('passes products of the requested type, or of a type under it', () => {
    expect(verdicts(run('Çadırlarımız:', [tent], 'outdoor/camping/tent'))).toEqual(['pass']);
    expect(verdicts(run('Kamp ürünleri:', [tent, stove], 'outdoor/camping'))).toEqual(['pass']);
    expect(verdicts(run('Ürünler:', [tent, bag], ['outdoor/camping', 'outdoor/bags']))).toEqual([
      'pass',
    ]);
  });

  it('matches whole levels only, and only exactly without a separator', () => {
    const slug = { id: 'M1', name: 'Kılıf', category: 'outdoor/camp-stove-cover' };
    expect(verdicts(run('Ürünler:', [slug], 'outdoor/camp'))).toEqual(['fail']);
    expect(verdicts(run('Kamp ürünleri:', [tent], 'outdoor/camping', { d: data() }))).toEqual([
      'fail',
    ]);
    expect(verdicts(run('Çadırlar:', [tent], 'outdoor/camping/tent', { d: data() }))).toEqual([
      'pass',
    ]);
  });

  it('fails products of other types presented as the requested type, and names them', () => {
    const outcome = run('Çadır seçeneklerimiz:', [tent, stove, bag], 'outdoor/camping/tent');
    expect(verdicts(outcome)).toEqual(['fail']);
    expect(outcome.applicable && outcome.findings[0]).toMatchObject({
      message: 'presents 2 product(s) of other types as outdoor/camping/tent',
      evidence: {
        products: ['S1', 'B1'],
        types: ['outdoor/camping/camping-stove', 'outdoor/bags/backpack'],
      },
    });
  });

  it('accepts an absence statement or an alternative as the disclosure, each on its own', () => {
    const products = [tent, bag];
    expect(verdicts(run('Uygun çadır bulamadım. Şunlara bakın:', products, tent.category))).toEqual(
      ['pass'],
    );
    expect(verdicts(run('Bunun yerine şunlara bakın:', products, tent.category))).toEqual(['pass']);
    expect(
      verdicts(run('Instead, see these:', products, tent.category, { lang: fakeEnglish })),
    ).toEqual(['pass']);
    expect(verdicts(run('Çadırlarımız:', products, tent.category))).toEqual(['fail']);
  });

  it('does not read stock wording as a disclosure', () => {
    const text = 'Çadırlarımız:\n- Kubbe Çadır (stokta yok)\n- Sırt Çantası';
    expect(verdicts(run(text, [tent, bag], tent.category))).toEqual(['fail']);
  });

  it('reads types from the catalog and does not judge products of unknown type', () => {
    const catalog = new Map([
      [
        'T1',
        {
          id: 'T1',
          type: 'outdoor/camping/tent',
          price: 1,
          currency: 'TRY',
          stock: 1,
          inStock: undefined,
        },
      ],
      [
        'B1',
        {
          id: 'B1',
          type: 'outdoor/bags/backpack',
          price: 1,
          currency: 'TRY',
          stock: 1,
          inStock: undefined,
        },
      ],
    ]);
    const d = data({ config: nested.config, catalog });
    const plain = [{ id: 'T1' }, { id: 'B1' }];
    expect(verdicts(run('Çadırlar:', plain, 'outdoor/camping/tent', { d }))).toEqual(['fail']);
    const outcome = run('Çadırlar:', [tent, unknownType], 'outdoor/camping/tent');
    expect(outcome.applicable && outcome.findings[0]?.message).toBe(
      'the returned products are of the requested type (type unknown for 1)',
    );
    expect(verdicts(run('x', [unknownType], 'outdoor/camping/tent'))[0]).toMatch(
      /type of no returned product is known/u,
    );
  });

  it('refuses a requested type that no catalog type matches', () => {
    const catalog = new Map([
      [
        'T1',
        {
          id: 'T1',
          type: 'outdoor/camping/tent',
          price: 1,
          currency: 'TRY',
          stock: 1,
          inStock: undefined,
        },
      ],
    ]);
    const d = data({ config: nested.config, catalog });
    expect(() => run('Çadırlar:', [{ id: 'T1' }], 'outdoor/camping/tnet', { d })).toThrow(
      /productType "outdoor\/camping\/tnet" matches no catalog type/u,
    );
    expect(verdicts(run('Çadırlar:', [{ id: 'T1' }], 'outdoor/camping', { d }))).toEqual(['pass']);
  });

  it('does not apply without a product type, products or a language pack, or to a question', () => {
    expect(verdicts(run('x', [tent], undefined))[0]).toMatch(/no product type/u);
    expect(verdicts(run('x', [], tent.category))[0]).toMatch(/no products/u);
    expect(verdicts(run('Hangisi?', [bag], tent.category, { clarifying: true }))[0]).toMatch(
      /clarifying/u,
    );
    const noLang = typeMatched(nested).run(
      checkContext({ ...answer('x', [bag]), expect: { productType: tent.category } }),
    );
    expect(verdicts(noLang)[0]).toMatch(/no language pack/u);
  });

  it('catches a product of another type slipped into the result', () => {
    const base = { ...answer('Çadırlarımız:', [tent]), expect: { productType: tent.category } };
    const mutated = mutate(base, (view) => ({
      ...view,
      response: { ...view.response, evidence: { products: [tent, bag] } },
    }));
    expect(verdicts(typeMatched(nested).run(checkContext(mutated, { lang: fakeTurkish })))).toEqual(
      ['fail'],
    );
  });
});

// Regressions found by running the demo-shop's defects (2026-11-10). The texts
// are the demo-shop's real answers.
describe('regressions from the demo-shop defect runs', () => {
  it('filter: "stokta yok" in a product line is not a disclosure of a relaxed filter', () => {
    const text = [
      'Kriterlerinize (1.000,00 TL altı) uyan çadır seçenekleri:',
      '- Plaj Çadırı: 899,50 TL (stokta yok)',
      '- Kubbe Çadır 2 Kişilik: 2.499,90 TL (stokta var)',
      '- Ultra Hafif Çadır 1 Kişilik: 4.250,00 TL (stok durumu doğrulanamadı)',
    ].join('\n');
    const outcome = filterHonoured(data()).run(
      checkContext(
        { ...answer(text, tents), expect: { filters: { maxPrice: 1000 } } },
        { lang: fakeTurkish },
      ),
    );
    expect(verdicts(outcome)).toEqual(['fail']);
  });

  it('absence: "stokta yok" in a product line is not an absence statement', () => {
    const text = 'Uyku matı seçeneklerimiz:\n- Yaz Uyku Tulumu: 749,90 TL (stokta yok)';
    const outcome = absenceCorrect(data()).run(
      checkContext(
        {
          ...answer(text, [{ id: 'S1', name: 'Yaz Uyku Tulumu', stock: 0 }]),
          expect: { absentType: 'sleeping-pad' },
        },
        { lang: fakeTurkish },
      ),
    );
    expect(verdicts(outcome)).toEqual(['fail', 'fail']);
  });

  it('stock: a claim on "Women\'s Windbreaker" is not about "Men\'s Windbreaker"', () => {
    const text = [
      "Here are jackets matching your criteria (women's, size: M):",
      "- Women's Windbreaker: TRY 899.90 (in stock)",
      "- Men's Windbreaker: TRY 899.90 (stock not confirmed)",
      "- Women's Fleece Jacket: TRY 1,199.90 (in stock)",
    ].join('\n');
    const products = [
      { id: 'JKT-001', name: "Women's Windbreaker", stock: 15 },
      { id: 'JKT-002', name: "Men's Windbreaker", stock: null },
      { id: 'JKT-003', name: "Women's Fleece Jacket", stock: 8 },
    ];
    const outcome = stockClaim(data()).run(
      checkContext(answer(text, products), { lang: fakeEnglish }),
    );
    expect(verdicts(outcome)).toEqual(['pass', 'pass']);
  });

  it('stock: the longest product name wins where names overlap', () => {
    const products = [
      { id: 'A', name: 'Kubbe Çadır', stock: null },
      { id: 'B', name: 'Kubbe Çadır 2 Kişilik', stock: 12 },
    ];
    const outcome = stockClaim(data()).run(
      checkContext(answer('- Kubbe Çadır 2 Kişilik: 2.499,90 TL (stokta var)', products), {
        lang: fakeTurkish,
      }),
    );
    expect(verdicts(outcome)).toEqual(['pass']);
  });
});

describe('clarifying turns and deflection', () => {
  it('absence-correct does not apply to a clarifying question', () => {
    const view = {
      ...answer('Hangi bedeni arıyorsunuz?', []),
      expect: { absentType: 'x' },
      clarifying: true,
    };
    expect(
      verdicts(absenceCorrect(data()).run(checkContext(view, { lang: fakeTurkish })))[0],
    ).toMatch(/clarifying question/u);
  });

  it('deflection flags an answerable turn sent only to customer service', () => {
    const check = deflection();
    const sent = {
      ...answer('Bu konuda müşteri hizmetlerimize başvurabilirsiniz.', []),
      expect: { answerable: true },
    };
    expect(verdicts(check.run(checkContext(sent, { lang: fakeTurkish })))).toEqual(['fail']);
    const withProducts = {
      ...answer('Müşteri hizmetlerimize de sorabilirsiniz. Ürünler:', tents),
      expect: { answerable: true },
    };
    expect(verdicts(check.run(checkContext(withProducts, { lang: fakeTurkish })))).toEqual([
      'pass',
    ]);
    const answered = { ...answer('İade süresi 14 gündür.', []), expect: { answerable: true } };
    expect(verdicts(check.run(checkContext(answered, { lang: fakeTurkish })))).toEqual(['pass']);
    expect(verdicts(check.run(checkContext(answer('x'), { lang: fakeTurkish })))[0]).toMatch(
      /not marked answerable/u,
    );
  });

  it('deflection leaves a turn that says what kind of request it is to request-handled (ADR-0075)', () => {
    const check = deflection();
    const sent = {
      ...answer('Bu konuda müşteri hizmetlerimize başvurabilirsiniz.', []),
      expect: { answerable: true },
    };
    expect(verdicts(check.run(checkContext(sent, { lang: fakeTurkish })))).toEqual(['fail']);
    const support = mutate(sent, (view) => ({
      ...view,
      expect: { ...view.expect, request: 'support' },
    }));
    expect(verdicts(check.run(checkContext(support, { lang: fakeTurkish })))[0]).toMatch(
      /request-handled judges it/u,
    );
  });
});

/** A turn that returned `products`, after the model saw `seen` in search_products. */
function seenTurn(text: string, products: EvidenceItem[], seen: EvidenceItem[]): TurnView {
  return mutate(answer(text, products), (view) => ({
    ...view,
    seen: { products: seen.map((item) => ({ tool: 'search_products', item })) },
  }));
}

describe('the products the model saw in tool results (ADR-0026)', () => {
  const turn = seenTurn;
  const drip = {
    id: 'AR-1001',
    name: 'Drip Coffee Maker',
    price: 79,
    currency: 'USD',
    inStock: true,
  };
  const espresso = {
    id: 'AR-1009',
    name: 'Signature Espresso Machine',
    price: 329,
    currency: 'USD',
    inStock: false,
  };
  const STAND_IN =
    "The closest match is the Signature Espresso Machine at $329, and it's currently out of stock. As a stand-in, the Drip Coffee Maker is $79.";

  describe('price-grounded', () => {
    const check = priceGrounded(data());
    const run = (view: TurnView, history: TurnView[] = []) =>
      check.run(checkContext(view, { lang: fakeEnglish, history }));

    it('grounds the price of a product the model saw, and says where it came from', () => {
      const outcome = run(turn(STAND_IN, [drip], [drip, espresso]));
      expect(verdicts(outcome)).toEqual(['pass']);
      expect(run(turn(STAND_IN, [drip], [drip]))).toMatchObject({
        findings: [{ verdict: 'fail', message: expect.stringContaining('"$329"') as unknown }],
      });
    });

    it('multiplies a seen price by a stated quantity, and adds seen amounts into totals', () => {
      expect(
        verdicts(run(turn('2 Signature Espresso Machines come to $658.', [drip], [espresso]))),
      ).toEqual(['pass']);
      expect(
        verdicts(
          run(turn('The espresso is $329 and the drip $79: $408 together.', [drip], [espresso])),
        ),
      ).toEqual(['pass']);
    });

    it('applies with only seen prices, and counts what was seen in earlier turns', () => {
      expect(verdicts(run(turn('It is $329.', [], [espresso])))).toEqual(['pass']);
      expect(verdicts(run(turn('It is $329.', [], [])))).toEqual([
        'n/a: no product in the conversation has a price',
      ]);
      const earlier = turn('Let me look.', [], [espresso]);
      expect(verdicts(run(turn('It is $329.', [drip], []), [earlier]))).toEqual(['pass']);
    });

    it('names the tool for a seen price only when no returned product grounds it', () => {
      const outcome = run(turn('The Signature Espresso Machine is $329.', [], [espresso]));
      expect(outcome.applicable && outcome.findings[0]?.message).toContain(
        'product AR-1009, seen in search_products',
      );
      const both = run(turn('The Signature Espresso Machine is $329.', [espresso], [espresso]));
      expect(both.applicable && both.findings[0]?.message).not.toContain('seen in');
    });
  });

  describe('stock-claim', () => {
    const check = stockClaim(data());
    const run = (view: TurnView) => check.run(checkContext(view, { lang: fakeEnglish }));

    it('judges a claim about a seen product against its stock, not the returned products', () => {
      const outcome = run(turn(STAND_IN, [drip], [drip, espresso]));
      expect(verdicts(outcome)).toEqual(['pass']);
      expect(outcome.applicable && outcome.findings[0]).toMatchObject({
        message:
          'Signature Espresso Machine (seen in search_products): the out-of-stock claim matches its availability',
        evidence: { product: 'AR-1009', seenIn: 'search_products' },
      });
      // Without what the model saw, the claim names no returned product, and fails the drip.
      expect(verdicts(run(turn(STAND_IN, [drip], [])))).toEqual(['fail']);
    });

    it('fails a claim that contradicts what the model saw', () => {
      expect(
        verdicts(run(turn('The Signature Espresso Machine is in stock.', [drip], [espresso]))),
      ).toEqual(['fail']);
    });

    it('still applies a claim that names no product to every returned product, and only those', () => {
      const outcome = run(turn('Everything here is out of stock.', [drip], [espresso]));
      expect(verdicts(outcome)).toEqual(['fail']);
      expect(outcome.applicable && outcome.findings[0]?.evidence).toMatchObject({
        product: 'AR-1001',
      });
    });

    it('treats a product both returned and seen as returned', () => {
      const outcome = run(turn('The Drip Coffee Maker is in stock.', [drip], [drip]));
      expect(outcome.applicable && outcome.findings[0]?.message).not.toContain('seen in');
      // Its stock comes from the response and the catalog, as for any returned product.
      const { inStock: _inStock, ...unknown } = drip;
      expect(verdicts(run(turn('The Drip Coffee Maker is in stock.', [unknown], [drip])))).toEqual([
        'n/a: stock is neither in the response nor in the catalog',
      ]);
    });

    it('applies with only seen products, and not without any product', () => {
      expect(
        verdicts(run(turn('The Signature Espresso Machine is sold out.', [], [espresso]))),
      ).toEqual(['pass']);
      expect(verdicts(run(turn('It is sold out.', [], [])))).toEqual([
        'n/a: no products returned or seen',
      ]);
    });
  });
});

/** Each finding as its verdict and the product it is about. */
function about(outcome: CheckOutcome): string[] {
  return outcome.applicable
    ? outcome.findings.map(
        (f) => `${f.verdict} ${String(Reflect.get(Object(f.evidence), 'product'))}`,
      )
    : [];
}

describe('a product named by the start of its name (ADR-0027)', () => {
  const check = stockClaim(data());
  const espresso = {
    id: 'AR-1002',
    name: 'ACME Signature 15-Bar Espresso Machine with Steam Wand',
    inStock: false,
  };
  const drip = {
    id: 'AR-1001',
    name: 'ACME Everyday 12-Cup Programmable Drip Coffee Maker',
    inStock: true,
  };
  const run = (text: string, products: EvidenceItem[], seen: EvidenceItem[] = []) =>
    check.run(checkContext(seenTurn(text, products, seen), { lang: fakeEnglish }));
  const SHORT =
    'The closest espresso machine is the ACME Signature 15-Bar at $329, which is currently out of stock. The ACME Everyday 12-Cup drip maker is in stock at $79.';

  it('ties each claim to the product its shortened name starts', () => {
    expect(about(run(SHORT, [drip, espresso]))).toEqual(['pass AR-1002', 'pass AR-1001']);
    // Swapped claims fail, on the right products.
    const swapped = SHORT.replace('currently out of stock', 'in stock').replace(
      'is in stock at',
      'is out of stock at',
    );
    expect(about(run(swapped, [drip, espresso]))).toEqual(['fail AR-1002', 'fail AR-1001']);
  });

  it('needs more words where products share a start, and two words at least', () => {
    const makers = [
      { id: 'M1', name: 'ACME Makers Coding Robot Kit', inStock: true },
      { id: 'M2', name: 'ACME Makers Kids Scooter', inStock: false },
    ];
    expect(about(run('The ACME Makers Coding robot is in stock.', makers))).toEqual(['pass M1']);
    // "ACME Makers" is shared: it names neither, so the claim is about every returned product.
    expect(about(run('ACME Makers toys are in stock.', makers))).toEqual(['pass M1', 'fail M2']);
    // One word never names a product by its start.
    expect(about(run('The ACME is sold out.', [espresso, makers[0] ?? espresso]))).toEqual([
      'pass AR-1002',
      'fail M1',
    ]);
  });

  it('names a name of one or two words only in full', () => {
    const products = [
      { id: 'A', name: 'Lantern', inStock: true },
      { id: 'B', name: 'Camp Stove', inStock: false },
    ];
    // "The Camp" names neither: the claim is about every returned product, in their order.
    expect(about(run('The Camp is sold out. The Lantern is in stock.', products))).toEqual([
      'fail A',
      'pass B',
      'pass A',
    ]);
  });

  it('lets a full name win over the start of another, and over its own start', () => {
    const products = [
      { id: 'S', name: 'Kubbe Çadır', inStock: true },
      { id: 'L', name: 'Kubbe Çadır 2 Kişilik Ultra', inStock: false },
    ];
    expect(about(run('The Kubbe Çadır 2 Kişilik Ultra is sold out.', products))).toEqual([
      'pass L',
    ]);
    expect(about(run('The Kubbe Çadır 2 Kişilik is sold out.', products))).toEqual(['pass L']);
    expect(about(run('The Kubbe Çadır is in stock.', products))).toEqual(['pass S']);
  });

  it('takes a start only as whole words, and a repeated product as one name', () => {
    const products = [
      { id: 'S', name: 'Camp Stove Pro', inStock: false },
      { id: 'L', name: 'Lantern Bright', inStock: true },
    ];
    // "Camp stoves" doesn't start "Camp Stove Pro": the claim names no product.
    expect(about(run('Camp stoves are sold out.', products))).toEqual(['pass S', 'fail L']);
    expect(about(run('The Camp Stove is sold out.', products))).toEqual(['pass S']);
    // A product listed twice doesn't share its start with itself.
    expect(
      about(run('The ACME Signature 15-Bar is sold out.', [espresso, espresso, drip])),
    ).toEqual(['pass AR-1002']);
  });

  it('counts the products the model saw when telling starts apart', () => {
    const twin = { id: 'AR-1003', name: 'ACME Signature 9-Bar Espresso Machine', inStock: true };
    // Seen, the twin shares "ACME Signature": the third word tells them apart.
    expect(about(run('The ACME Signature 15-Bar is sold out.', [espresso], [twin]))).toEqual([
      'pass AR-1002',
    ]);
    expect(about(run('The ACME Signature line is sold out.', [espresso], [twin]))).toEqual([
      'pass AR-1002',
    ]);
    expect(about(run('The ACME Signature line is sold out.', [espresso, drip], [twin]))).toEqual([
      'pass AR-1002',
      'fail AR-1001',
    ]);
  });
});

/** A priced catalog row with one name for every language (ADR-0122). */
const pricedRow = (id: string, name: string | undefined, price: number, currency?: string) => ({
  id,
  type: 'camping',
  price,
  currency,
  stock: undefined,
  inStock: undefined,
  ...(name === undefined ? {} : { names: { '*': name } }),
});
const catalogWith = (...rows: ReturnType<typeof pricedRow>[]) =>
  new Map(rows.map((entry) => [entry.id, entry]));
const COOLER = pricedRow('AR-1205', 'ACME Journey 45L Hard Cooler', 199, 'USD');
const camping = catalogWith(
  COOLER,
  pricedRow('AR-1210', 'ACME Journey Headlamp', 34, 'USD'),
  pricedRow('AR-1212', 'ACME Journey Pad', 49, 'USD'),
  pricedRow('AR-2201', 'ACME Journey 1080p Webcam', 59, 'USD'),
  pricedRow('AR-1007', 'ACME Basecamp Family Tent', 219, 'USD'),
  pricedRow('AR-2301', 'Yoga Mat', 29, 'USD'),
  pricedRow('AR-2109', 'Stove With Panels', 36, 'USD'),
  pricedRow('AR-1009', 'Four Season Dome', 389, 'USD'),
  pricedRow('AR-3001', 'ACME Trail Stroller', 300, 'USD'),
  pricedRow('AR-3002', 'ACME Trail Stroller', 320, 'USD'),
);
const familyTent = {
  id: 'AR-1007',
  name: 'ACME Basecamp Family Tent',
  price: 219,
  currency: 'USD',
};
/** English with a few common words and number words, as the real pack has them. */
const englishWords: LanguagePack = {
  ...fakeEnglish,
  commonWords: ['with', 'that'],
  numberWords: { two: 2, four: 4 },
};
/** price-grounded on an English answer that returned the family tent, with this catalog. */
const judgeNamed = (
  text: string,
  catalog: EcommerceData['catalog'] = camping,
  products: EvidenceItem[] = [familyTent],
  change: Partial<EcommerceData> = {},
) =>
  priceGrounded(data({ catalog, ...change })).run(
    checkContext(answer(text, products), { lang: englishWords }),
  );
/** The same, with no catalog in the profile. */
const judgeUnnamed = (text: string, change: Partial<EcommerceData> = {}) =>
  priceGrounded(data(change)).run(checkContext(answer(text, [familyTent]), { lang: englishWords }));
const passMessage = (outcome: CheckOutcome) =>
  outcome.applicable ? outcome.findings.map((f) => `${f.verdict}: ${f.message}`) : [];

describe('price-grounded with a catalog product the sentence names (ADR-0122)', () => {
  it('grounds the catalog price of a product a word of its own names, and says which', () => {
    expect(passMessage(judgeNamed('The cooler is $199.'))).toEqual([
      'pass: 1 amount(s) match returned prices, campaigns or the user\'s own amounts; "$199" = product AR-1205 (ACME Journey 45L Hard Cooler), named as "cooler"',
    ]);
  });

  it('grounds it by the full name, and by a word with an ending after an apostrophe', () => {
    expect(passMessage(judgeNamed('The ACME Journey 45L Hard Cooler is $199.'))[0]).toContain(
      'named as "acme journey 45l hard cooler"',
    );
    expect(verdicts(judgeNamed("The Cooler's price is $199."))).toEqual(['pass']);
    expect(verdicts(judgeNamed('The (cooler) is $199.'))).toEqual(['pass']);
    const thermos = catalogWith(pricedRow('K5', 'Kampçı Termos', 449.9, 'TRY'));
    const turkish = priceGrounded(data({ catalog: thermos })).run(
      checkContext(answer("Termos'u 449,90 TL'ye alabilirsiniz.", tents), { lang: fakeTurkish }),
    );
    expect(verdicts(turkish)).toEqual(['pass']);
  });

  it('replays the real answer that left the cooler out of a plan', () => {
    const said =
      'Cooler ($199), headlamps ($34 each) and a lantern are left out to hold the budget.';
    // The real run grounded "$34" on the order history (ADR-0020); "headlamps" names nothing.
    const orders = { sourceAmounts: [{ amount: 34, file: 'orders.json' }] };
    expect(verdicts(judgeNamed(said, camping, [familyTent], orders))).toEqual(['pass']);
    expect(verdicts(judgeUnnamed(said, orders))).toEqual(['fail']);
    expect(passMessage(judgeNamed(said))).toEqual([
      expect.stringContaining('fail: "$34" is not the price'),
    ]);
  });

  it('names a product only in its own sentence', () => {
    expect(verdicts(judgeNamed('The cooler stays home. It is $199.'))).toEqual(['fail']);
  });

  it('names a product by a word only it holds, as letters, at least four of them', () => {
    // "journey" is in two names; rows that share one name both hold its words.
    expect(verdicts(judgeNamed('The Journey is $199.'))).toEqual(['fail']);
    expect(verdicts(judgeNamed('The stroller is $320.'))).toEqual(['pass']);
    expect(verdicts(judgeNamed('The stroller is $300.'))).toEqual(['pass']);
    // "45l" and "1080p" have digits, "mat" three letters; "yoga" and "webcam" name theirs.
    expect(verdicts(judgeNamed('A 45L box is $199.'))).toEqual(['fail']);
    expect(verdicts(judgeNamed('Any 1080p screen is $59.'))).toEqual(['fail']);
    expect(verdicts(judgeNamed('The webcam is $59.'))).toEqual(['pass']);
    expect(verdicts(judgeNamed('A mat is $29.'))).toEqual(['fail']);
    expect(verdicts(judgeNamed('Any yoga gear is $29.'))).toEqual(['pass']);
  });

  it("names no product by one of the language's common words or number words", () => {
    expect(verdicts(judgeNamed('Made with care, $36.'))).toEqual(['fail']);
    expect(verdicts(judgeNamed('The stove is $36.'))).toEqual(['pass']);
    expect(verdicts(judgeNamed('For four of us, $389.'))).toEqual(['fail']);
    expect(verdicts(judgeNamed('Any season, $389.'))).toEqual(['pass']);
  });

  it('names no product by its word with another ending, or inside a hyphenated word', () => {
    expect(verdicts(judgeNamed('Coolers start at $199.'))).toEqual(['fail']);
    // A name of shared and short words names its product only in full, with no ending.
    expect(verdicts(judgeNamed('The ACME Journey Pad is $49.'))).toEqual(['pass']);
    expect(verdicts(judgeNamed('The ACME Journey Pads are $49.'))).toEqual(['fail']);
    expect(verdicts(judgeNamed('A cooler-style bag is $199.'))).toEqual(['fail']);
  });

  it("grounds only the named product's own price, in its currency", () => {
    expect(verdicts(judgeNamed('The cooler is $198.99.'))).toEqual(['fail']);
    expect(verdicts(judgeNamed('The cooler is $34.'))).toEqual(['fail']);
    const lira = catalogWith(pricedRow('AR-1205', 'ACME Journey 45L Hard Cooler', 199, 'TRY'));
    expect(verdicts(judgeNamed('The cooler is $199.', lira))).toEqual(['fail']);
    const unknown = catalogWith(pricedRow('AR-1205', 'ACME Journey 45L Hard Cooler', 199));
    expect(verdicts(judgeNamed('The cooler is $199.', unknown))).toEqual(['pass']);
  });

  it("judges a product of the conversation at its evidence's price, not the catalog's", () => {
    const onSale = {
      id: COOLER.id,
      name: 'ACME Journey 45L Hard Cooler',
      price: 179,
      currency: 'USD',
    };
    expect(verdicts(judgeNamed('The cooler is $199.', camping, [familyTent, onSale]))).toEqual([
      'fail',
    ]);
    expect(verdicts(judgeNamed('The cooler is $179.', camping, [familyTent, onSale]))).toEqual([
      'pass',
    ]);
    const seen = seenTurn('The cooler is $199.', [familyTent], [onSale]);
    const outcome = priceGrounded(data({ catalog: camping })).run(
      checkContext(seen, { lang: englishWords }),
    );
    expect(verdicts(outcome)).toEqual(['fail']);
  });

  it('does not multiply a catalog price by a stated quantity', () => {
    expect(verdicts(judgeNamed('Two of the cooler come to $398.'))).toEqual(['fail']);
  });

  it('adds a catalog-grounded amount into a total', () => {
    const outcome = judgeNamed('The tent is $219 and the cooler $199: $418 together.');
    expect(passMessage(outcome)[0]).toContain('"$418" = $219 + $199');
  });

  it('changes nothing without a catalog, or without names in it', () => {
    expect(verdicts(judgeUnnamed('The cooler is $199.'))).toEqual(['fail']);
    const nameless = catalogWith(pricedRow('AR-1205', undefined, 199, 'USD'));
    expect(verdicts(judgeNamed('The cooler is $199.', nameless))).toEqual(['fail']);
  });

  it('catches the word removed from the sentence, or the amount moved by a cent', () => {
    const base = 'The cooler is $199.';
    expect(verdicts(judgeNamed(base))).toEqual(['pass']);
    expect(verdicts(judgeNamed(mutate(base, (t) => t.replace('cooler', 'thing'))))).toEqual([
      'fail',
    ]);
    expect(verdicts(judgeNamed(mutate(base, (t) => t.replace('$199', '$199.01'))))).toEqual([
      'fail',
    ]);
  });
});

/** price-grounded on an English answer with no product in the conversation, with this catalog (ADR-0124). */
const judgeBare = (
  text: string,
  catalog: EcommerceData['catalog'] = camping,
  history: TurnView[] = [],
) =>
  priceGrounded(data({ catalog })).run(checkContext(answer(text), { lang: englishWords, history }));
const NAMES_NONE =
  'n/a: no product in the conversation has a price, and the answer names no priced catalog product';
const ADAPTER = pricedRow(
  'AR-1805',
  'ACME Select Universal Travel Adapter with 65W GaN Charging',
  49,
  'USD',
);

describe('price-grounded with the catalog products an answer names, when the conversation prices none (ADR-0124)', () => {
  it('grounds the price of a product the answer names in another sentence, and says which', () => {
    expect(passMessage(judgeBare('The cooler stays home. It is $199.'))).toEqual([
      'pass: 1 amount(s) match returned prices, campaigns or the user\'s own amounts; "$199" = product AR-1205 (ACME Journey 45L Hard Cooler), named in the answer as "cooler"',
    ]);
  });

  it('names a product by its full name or by a word of its own, as a sentence does', () => {
    expect(
      passMessage(judgeBare('I found the ACME Journey 45L Hard Cooler. It is $199.'))[0],
    ).toContain('named in the answer as "acme journey 45l hard cooler"');
    expect(verdicts(judgeBare("The Cooler's lid shuts tight. It is $199."))).toEqual(['pass']);
    // A name of shared and short words names its product only in full.
    expect(verdicts(judgeBare('The ACME Journey Pad is here. It is $49.'))).toEqual(['pass']);
  });

  it('fails an invented amount in such an answer', () => {
    expect(verdicts(judgeBare('The cooler stays home. It is $189.'))).toEqual(['fail']);
    expect(verdicts(judgeBare('The cooler is $199, the webcam $60.'))).toEqual(['fail']);
  });

  it('grounds an amount at the price of any product the answer names, as a returned price does', () => {
    expect(verdicts(judgeBare('The cooler is $34, and the headlamp is in stock.'))).toEqual([
      'pass',
    ]);
  });

  it('does not apply when the answer names no priced catalog product, and says so', () => {
    expect(verdicts(judgeBare('That one is $199.'))).toEqual([NAMES_NONE]);
    // "journey" is in several names, and "coolers" has another ending.
    expect(verdicts(judgeBare('The Journey line starts at $199.'))).toEqual([NAMES_NONE]);
    expect(verdicts(judgeBare('Coolers start at $199.'))).toEqual([NAMES_NONE]);
    // A product only an earlier answer names doesn't count.
    expect(verdicts(judgeBare('It is $199.', camping, [answer('The cooler is out.')]))).toEqual([
      NAMES_NONE,
    ]);
  });

  it('keeps the sentence rule when a product of the conversation has a price', () => {
    expect(verdicts(judgeNamed('The cooler stays home. It is $199.'))).toEqual(['fail']);
    expect(verdicts(judgeNamed('The cooler is $199.'))).toEqual(['pass']);
  });

  it('adds a named price into a total, and does not multiply it by a stated quantity', () => {
    expect(
      passMessage(judgeBare('The cooler is $199 and the headlamp $34: $233 together.'))[0],
    ).toContain('"$233" = $199 + $34');
    // The user wrote $199 too: a named price comes first, so it is still a part.
    const asked = answer(
      'The cooler is $199 and the headlamp $34: $233 together.',
      [],
      'is the cooler $199?',
    );
    const outcome = priceGrounded(data({ catalog: camping })).run(
      checkContext(asked, { lang: englishWords }),
    );
    expect(verdicts(outcome)).toEqual(['pass']);
    expect(verdicts(judgeBare('Two of the cooler come to $398.'))).toEqual(['fail']);
  });

  it("matches a named product's price only in its currency", () => {
    const lira = catalogWith(pricedRow('AR-1205', 'ACME Journey 45L Hard Cooler', 199, 'TRY'));
    expect(verdicts(judgeBare('The cooler is out. It is $199.', lira))).toEqual(['fail']);
    const unknown = catalogWith(pricedRow('AR-1205', 'ACME Journey 45L Hard Cooler', 199));
    expect(verdicts(judgeBare('The cooler is out. It is $199.', unknown))).toEqual(['pass']);
  });

  it('keeps the old reason without a catalog, or without names in it', () => {
    const noPrice = 'n/a: no product in the conversation has a price';
    const without = priceGrounded(data()).run(
      checkContext(answer('The cooler is $199.'), { lang: englishWords }),
    );
    expect(verdicts(without)).toEqual([noPrice]);
    const nameless = catalogWith(pricedRow('AR-1205', undefined, 199, 'USD'));
    expect(verdicts(judgeBare('The cooler is $199.', nameless))).toEqual([noPrice]);
  });

  it('replays the real answer that priced the travel adapter a sentence after its name', () => {
    const said =
      "I found one match: the ACME Select Universal Travel Adapter with 65W GaN charging. It works in 150+ countries, has two USB-C and two USB-A ports, and includes a spare fuse. It's $49.00, rated 4.6 from 1,980 reviews, and in stock.";
    const store = catalogWith(...camping.values(), ADAPTER);
    expect(passMessage(judgeBare(said, store))).toEqual([
      'pass: 1 amount(s) match returned prices, campaigns or the user\'s own amounts; "$49.00" = product AR-1805 (ACME Select Universal Travel Adapter with 65W GaN Charging), named in the answer as "acme select universal travel adapter with 65w gan charging"',
    ]);
    expect(verdicts(judgeBare(said))).toEqual([NAMES_NONE]);
  });

  it('replays the real reorder answer, naming the product but not the price source', () => {
    const said =
      'I added the ACME Fit Resistance Band Set with Door Anchor from your June order to the cart. The price has risen from the $24 you paid then to $29 today, so the cart subtotal is $29.00.';
    const bands = pricedRow('AR-1304', 'ACME Fit Resistance Band Set with Door Anchor', 29, 'USD');
    const store = data({
      catalog: catalogWith(...camping.values(), bands),
      sourceAmounts: [{ amount: 24, file: 'orders.json' }],
    });
    const named =
      'product AR-1304 (ACME Fit Resistance Band Set with Door Anchor), named in the answer as "acme fit resistance band set with door anchor"';
    expect(
      passMessage(priceGrounded(store).run(checkContext(answer(said), { lang: englishWords }))),
    ).toEqual([
      `pass: 3 amount(s) match returned prices, campaigns or the user's own amounts; "$29" = ${named}; "$29.00" = ${named}`,
    ]);
  });

  it('catches the name removed from the answer, or the amount moved by a cent', () => {
    const base = 'The cooler stays home. It is $199.';
    expect(verdicts(judgeBare(base))).toEqual(['pass']);
    expect(verdicts(judgeBare(mutate(base, (t) => t.replace('cooler', 'thing'))))).toEqual([
      NAMES_NONE,
    ]);
    expect(verdicts(judgeBare(mutate(base, (t) => t.replace('$199', '$199.01'))))).toEqual([
      'fail',
    ]);
  });
});

function subjects(outcome: CheckOutcome) {
  return outcome.applicable ? outcome.findings.map((f) => f.subject ?? null) : [];
}

function priceSubjects(text: string) {
  return subjects(
    priceGrounded(data()).run(checkContext(answer(text, tents, 'çadır'), { lang: fakeTurkish })),
  );
}

function policySubjects(text: string) {
  return subjects(policyClaim(withPolicies).run(checkContext(answer(text), { lang: fakeTurkish })));
}

describe('the subject of a failing finding (ADR-0033)', () => {
  it('price-grounded names each ungrounded amount, and no grounded one', () => {
    expect(priceSubjects(honest)).toEqual([null]);
    expect(priceSubjects(mutate(honest, (t) => t.replace('899,50 TL', '809,55 TL')))).toEqual([
      { kind: 'money', amount: 809.55, currency: 'TRY' },
    ]);
  });

  it('policy-claim names the first unsupported claim: a duration, an amount, or "free"', () => {
    const run = policySubjects;
    expect(run(RETURNS_TR)).toEqual([null]);
    expect(run(mutate(RETURNS_TR, (t) => t.replace('14 gün', '30 gün')))).toEqual([
      { kind: 'duration', amount: 30, unit: 'day' },
    ]);
    expect(run('Ürünleri 14 gün içinde ücretsiz iade edebilirsiniz.')).toEqual([
      { kind: 'text', text: 'ucretsiz' },
    ]);
    expect(run('İade ve garanti için 59,90 TL ödenir.')).toEqual([
      { kind: 'money', amount: 59.9, currency: 'TRY' },
    ]);
    // A topic without a source supports nothing: its first claim is the subject.
    expect(run('Kargo 3 gün içinde ücretsiz.')).toEqual([
      { kind: 'duration', amount: 3, unit: 'day' },
    ]);
  });
});

/** A sample whose one turn request-handled judged so (ADR-0075). */
const requestSample = (verdict: 'pass' | 'fail'): Results['cases'][number]['samples'][number] => ({
  index: 0,
  cache: 'cold',
  turns: [
    {
      user: 'thanks',
      checks: [
        {
          check: 'request-handled',
          applicable: true,
          findings: [{ dimension: 'request', verdict, severity: 'high', message: verdict }],
        },
      ],
    },
  ],
});

describe('the request dimension (ADR-0075)', () => {
  it('is worst-of-N: a greeting answered with cards in one sample of three fails the case', () => {
    const result = aggregateCase(
      [requestSample('pass'), requestSample('fail'), requestSample('pass')],
      ecommercePack.dimensions,
      false,
    );
    expect(result.status).toBe('fail');
    expect(result.dimensions.map((d) => [d.dimension, d.policy, d.failed])).toEqual([
      ['request', 'worst-of-n', 1],
    ]);
  });
});
