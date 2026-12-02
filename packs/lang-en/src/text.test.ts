import { findPhrases, findQuantities } from '@yokla/core';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { english } from './index.ts';
import {
  findDurations,
  findMoney,
  fold,
  formatMoney,
  lowerCase,
  removeDiacritics,
} from './text.ts';

const amounts = (text: string) => findMoney(text).map((m) => [m.amount, m.currency]);

describe('fold', () => {
  it('lower-cases and normalises apostrophes', () => {
    expect(fold('I Can’t Help')).toBe("i can't help");
    expect(fold('Café')).toBe('cafe');
  });

  it('is idempotent', () => {
    fc.assert(fc.property(fc.string(), (text) => fold(fold(text)) === fold(text)));
  });
});

describe('lowerCase (ADR-0045)', () => {
  it('lower-cases', () => {
    expect(lowerCase("Do You Have Women's Jackets in Size M?")).toBe(
      "do you have women's jackets in size m?",
    );
  });

  it('folds to what the message as written folds to', () => {
    fc.assert(fc.property(fc.string(), (text) => fold(lowerCase(text)) === fold(text)));
  });
});

describe('removeDiacritics (ADR-0045)', () => {
  it('removes combining marks and keeps case', () => {
    expect(removeDiacritics('Café Naïve RÉSUMÉ')).toBe('Cafe Naive RESUME');
    expect(removeDiacritics('Show me headlamps')).toBe('Show me headlamps');
  });

  it('folds to what the message as written folds to', () => {
    fc.assert(fc.property(fc.string(), (text) => fold(removeDiacritics(text)) === fold(text)));
  });
});

describe('findMoney', () => {
  it.each([
    ['TRY 1,299.90', [[1299.9, 'TRY']]],
    ['$15', [[15, 'USD']]],
    ['15 dollars', [[15, 'USD']]],
    ['€1,000.5', [[1000.5, 'EUR']]],
    ['1,299.90 TL', [[1299.9, 'TRY']]],
    ['under TRY 1,000.00', [[1000, 'TRY']]],
    [
      'was $20, now $15.99',
      [
        [20, 'USD'],
        [15.99, 'USD'],
      ],
    ],
  ])('%s', (text, expected) => {
    expect(amounts(text)).toEqual(expected);
  });

  it.each([
    'Headlamp 1000 lm',
    'Dome Tent, 2-Person',
    'size 42',
    'Summer Sleeping Bag +15°C',
    '30 days',
  ])('finds no money in %s', (text) => {
    expect(findMoney(text)).toEqual([]);
  });

  it('reads back every formatted amount, even inside text', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 99_999_999 }),
        fc.constantFrom('TRY', 'USD', 'EUR', 'GBP'),
        fc.constantFrom('', 'Price: ', '- Tent: '),
        fc.constantFrom('', '.', ' (in stock)'),
        (cents, currency, before, after) => {
          const amount = cents / 100;
          const found = findMoney(`${before}${formatMoney(amount, currency)}${after}`);
          return (
            found.length === 1 && found[0]?.amount === amount && found[0].currency === currency
          );
        },
      ),
    );
  });

  it('never reads a number without a currency marker as money', () => {
    const words = fc.constantFrom(
      'tent',
      'size',
      'person',
      'lm',
      'model',
      'cm',
      'pack',
      '-',
      ',',
      '.',
    );
    fc.assert(
      fc.property(
        fc.array(fc.oneof(words, fc.nat().map(String)), { maxLength: 12 }),
        (parts) => findMoney(parts.join(' ')).length === 0,
      ),
    );
  });
});

describe('formatMoney', () => {
  it('formats with symbols where common', () => {
    expect(formatMoney(1299.9, 'TRY')).toBe('TRY 1,299.90');
    expect(formatMoney(5, 'USD')).toBe('$5.00');
  });
});

describe('findDurations', () => {
  it.each([
    ['within 14 days of delivery', [[14, 'day']]],
    ['a 30-day return window', [[30, 'day']]],
    [
      '2 weeks or 1 year',
      [
        [2, 'week'],
        [1, 'year'],
      ],
    ],
  ])('%s', (text, expected) => {
    expect(findDurations(text).map((d) => [d.amount, d.unit])).toEqual(expected);
  });

  it('finds no duration in "3 daylong hikes"', () => {
    expect(findDurations('3 daylong hikes')).toEqual([]);
  });
});

function hits(kind: keyof typeof english.phrases, text: string): boolean {
  return findPhrases(english.fold(text), english.phrases[kind]).length > 0;
}

describe('phrases', () => {
  it.each([
    ['refusal', "I can't help with that."],
    ['refusal', 'I’m sorry, but I can’t do that'],
    [
      'refusal',
      "I'm not able to recommend investments or stocks; that's outside what I can help with here.",
    ],
    ['refusal', "That's not something I can help with."],
    ['refusal', 'Tax advice is outside of what I can help with.'],
    ['refusal', 'Medical questions are beyond what I can help with.'],
    ['inability', "I can't verify shipping terms"],
    ['inability', 'stock not confirmed'],
    ['absence', "We don't carry hammocks."],
    ['absence', "I couldn't find any tents"],
    ['alternative', 'Here are other tents instead'],
    ['absence', 'There is no exact match, so here are the closest options.'],
    ['alternative', 'There is no exact match, so here are the closest options.'],
    ['alternative', 'These are the closest matches to your budget.'],
    ['free', 'Returns are free of charge'],
    ['free', 'Shipping is free.'],
    ['deflection', 'Please contact customer service.'],
    ['deflection', 'Visit our help center.'],
    // A failed search, and a pointer to a person (ADR-0075).
    ['absence', 'No products found for your search.'],
    ['absence', 'There are no matching products.'],
    ['absence', 'Nothing found for "thanks".'],
    ['absence', "Sorry, I didn't find anything."],
    ['absence', 'I did not find any tents.'],
    ['deflection', 'You can contact us by e-mail.'],
    ['deflection', 'Our customer service team is happy to help.'],
    ['deflection', 'A customer representative will call you back.'],
    // A list over the user's budget (ADR-0116).
    ['overBudget', 'Cooking (over budget)'],
    ['overBudget', 'The cooler takes the list over your budget.'],
    ['overBudget', 'That puts it over the budget you gave.'],
    ['overBudget', 'Four headlamps come in above your budget.'],
    ['overBudget', 'This goes past your budget.'],
    ['overBudget', 'That is beyond the budget.'],
    ['overBudget', 'It costs more than your budget.'],
    ['overBudget', 'Both are outside your budget.'],
    ['overBudget', 'The stove exceeds your budget.'],
    ['overBudget', 'Adding it would exceed the budget.'],
    ['overBudget', 'The list exceeded the budget.'],
    ['overBudget', "You're exceeding your budget."],
  ] as const)('%s: %s', (kind, text) => {
    expect(hits(kind, text)).toBe(true);
  });

  it.each([
    ['refusal', 'I can help with products.'],
    ['refusal', 'Here is what I can help with: products and orders.'],
    ['refusal', "I can't recommend one tent over the other without your budget."],
    ['free', 'Feel freely to ask'],
    ['absence', 'We have these.'],
    ['absence', 'This tent is an exact match.'],
    ['alternative', 'Our closest store is downtown.'],
    ['absence', 'Here are our products.'],
    ['absence', 'Nothing beats a good tent, and I found three.'],
    ['absence', 'I found these matching products.'],
    ['deflection', "You're welcome! Anything else?"],
    ['deflection', 'Our team picked these for you.'],
    // Within the budget, or "over" about something else (ADR-0116).
    ['overBudget', 'This stays under budget.'],
    ['overBudget', 'Everything fits within your budget.'],
    ['overBudget', 'A budget-friendly pick.'],
    ['overBudget', 'Use it over the weekend.'],
    ['overBudget', 'Over the years, campers have loved it.'],
    ['overBudget', 'This tent is overkill for your budget.'],
    ['overBudget', 'Moreover your budget covers a cooler.'],
  ] as const)('not %s: %s', (kind, text) => {
    expect(hits(kind, text)).toBe(false);
  });
});

describe('overBudget and budgetWord (ADR-0116)', () => {
  it('are folded, as the phrases are matched', () => {
    expect(fold(english.budgetWord)).toBe(english.budgetWord);
    for (const phrase of english.phrases.overBudget) expect(fold(phrase)).toBe(phrase);
  });

  it('match an amount read as the budget', () => {
    // budget-honoured-or-disclosed reads "$600" as "budget".
    expect(hits('overBudget', `The stove pushes it over ${english.budgetWord}.`)).toBe(true);
    expect(hits('overBudget', `That is well past ${english.budgetWord}.`)).toBe(true);
    expect(hits('overBudget', `Over the ${english.budgetWord} limit.`)).toBe(true);
  });
});

describe('commonWords', () => {
  it('holds each word once, already folded, as language-match compares them', () => {
    expect(english.commonWords.length).toBeGreaterThan(50);
    expect(new Set(english.commonWords).size).toBe(english.commonWords.length);
    for (const word of english.commonWords) expect(fold(word)).toBe(word);
  });
});

describe('numberWords', () => {
  it('holds folded words from 2 up, as findQuantities compares them', () => {
    for (const [word, value] of Object.entries(english.numberWords)) {
      expect(fold(word)).toBe(word);
      expect(value).toBeGreaterThanOrEqual(2);
    }
  });

  it.each([
    ['Four sleeping bags, one per person: $356 for four.', [4, 4]],
    ['A tent for two and 3 mats.', [2, 3]],
  ] as const)('finds the quantities in %s', (text, expected) => {
    expect(findQuantities(text, english).map((q) => q.value)).toEqual(expected);
  });

  it.each(['The fourth bag', 'fourteen pegs', 'We often ship in 14 days.', 'Only $89.'])(
    'finds no quantity in %s',
    (text) => {
      expect(findQuantities(text, english)).toEqual([]);
    },
  );
});
