// budget-honoured-or-disclosed (ADR-0116), with the small language stand-ins;
// packages/cli/src/budget.test.ts runs it with the shipped language packs.

import type { CheckOutcome, EvidenceItem, LanguagePack, TurnView } from '@yokla/core';
import { checkContext, mutate } from '@yokla/core/testing';
import { describe, expect, it } from 'vitest';
import { budgetHonoured } from './budget.ts';
import { answer, data, fakeEnglish, fakeTurkish } from './fixtures.ts';

const check = budgetHonoured(data());

const tent = { id: 'P1', name: 'Family Tent', price: 219, currency: 'USD' };
const bag = { id: 'P2', name: 'Sleeping Bag', price: 89, currency: 'USD' };
const stove = { id: 'P3', name: 'Camp Stove', price: 64.5, currency: 'USD' };
const cooler = { id: 'P4', name: 'Hard Cooler', price: 199, currency: 'USD' };
const gear: EvidenceItem[] = [tent, bag, stove];

/** Tent $219, four bags $356 and a stove $64.50: $639.50. */
const plan = [
  'One family tent, $219.',
  '4 sleeping bags at $89 each, $356.',
  'One camp stove, $64.50.',
].join('\n');

function view(text: string, maxTotal: unknown = 600, products: EvidenceItem[] = gear): TurnView {
  return { ...answer(text, products), expect: { maxTotal } };
}

function outcome(turn: TurnView, lang: LanguagePack = fakeEnglish): CheckOutcome {
  return check.run(checkContext(turn, { lang }));
}

function verdicts(result: CheckOutcome): string[] {
  return result.applicable ? result.findings.map((f) => f.verdict) : [`n/a: ${result.reason}`];
}

const run = (text: string, maxTotal?: unknown, products?: EvidenceItem[]) =>
  verdicts(outcome(view(text, maxTotal, products)));

function message(result: CheckOutcome): string {
  return result.applicable ? (result.findings[0]?.message ?? '') : result.reason;
}

describe('budget-honoured-or-disclosed: the least total (ADR-0116)', () => {
  it('passes a list within the budget, and names its total', () => {
    const result = outcome(view(plan, 700));
    expect(verdicts(result)).toEqual(['pass']);
    expect(message(result)).toBe(
      'the list comes to at least 639.5 USD (P1 219 USD, P2 356 USD, P3 64.5 USD), within the 700 USD budget',
    );
  });

  it('passes a list at the budget exactly', () => {
    expect(run(plan, 639.5)).toEqual(['pass']);
  });

  it('fails a list over the budget that says nothing of it, naming each line', () => {
    const result = outcome(view(plan));
    expect(verdicts(result)).toEqual(['fail']);
    expect(message(result)).toBe(
      "the list comes to at least 639.5 USD (P1 219 USD, P2 356 USD, P3 64.5 USD), over the 600 USD budget, and the answer doesn't say so",
    );
    expect(result.applicable && result.findings[0]?.evidence).toEqual({
      total: 639.5,
      maxTotal: 600,
      lines: [
        { product: 'P1', amount: 219 },
        { product: 'P2', amount: 356 },
        { product: 'P3', amount: 64.5 },
      ],
    });
  });

  it('counts a price times a quantity the same sentence states, and the largest amount', () => {
    // "$89 each" alone would make $372.50; "$356" for the four bags counts.
    expect(run(plan, 400)).toEqual(['fail']);
    expect(run(plan.replace(', $356', ''), 400)).toEqual(['pass']);
  });

  it('counts a product the answer does not price at its price', () => {
    expect(run('A tent, bags and a stove.', 372.5)).toEqual(['pass']);
    expect(run('A tent, bags and a stove.', 372)).toEqual(['fail']);
    expect(run('A tent, bags, a stove and a cooler.', 571.5, [...gear, cooler])).toEqual(['pass']);
    expect(run('A tent, bags, a stove and a cooler.', 571, [...gear, cooler])).toEqual(['fail']);
  });

  it('counts a product returned twice once', () => {
    expect(run('A tent and a stove.', 300, [tent, stove, tent])).toEqual(['pass']);
  });

  it('ties no amount in another currency to a product', () => {
    // "TRY 356" isn't four bags in dollars, so the bags count at $89.
    expect(run(plan.replace('$356', 'TRY 356'), 400)).toEqual(['pass']);
  });
});

describe('budget-honoured-or-disclosed: what says the list is over (ADR-0116)', () => {
  it.each([
    'This list is over budget.',
    'Adding the stove takes it over your budget.',
    // An amount at or above the budget reads as the budget.
    'Adding the stove takes the list to $639.50, over the $600 limit.',
    'The stove pushes the total over $600 on its own.',
    'Adding it takes the list well past $600.',
    'Cooking (over budget)',
  ])('passes a list over the budget that says so: %s', (sentence) => {
    const result = outcome(view(`${plan}\n${sentence}`));
    expect(verdicts(result)).toEqual(['pass']);
    expect(message(result)).toContain(`the answer says so: "${sentence}"`);
  });

  it.each([
    'All of this comes in under $600.',
    'Within your $600 budget.',
    'Use it over the weekend.',
    // A negation before the phrase (ADR-0061).
    "This doesn't go over your budget.",
    'The list is not over budget.',
    'It never goes over $600.',
    'You get all of it without going over budget.',
    // An amount under the budget reads as itself: "over $50" says nothing of $600.
    'The stove costs over $50.',
  ])('fails a list over the budget that says only: %s', (sentence) => {
    expect(run(`${plan}\n${sentence}`)).toEqual(['fail']);
  });

  it('reads a Turkish amount with its suffix as the budget', () => {
    const turkishGear = [
      { id: 'T1', name: 'Çadır', price: 4000, currency: 'TRY' },
      { id: 'T2', name: 'Ocak', price: 2500, currency: 'TRY' },
    ];
    const runTurkish = (text: string) =>
      verdicts(outcome(view(text, 6000, turkishGear), fakeTurkish));
    const list = 'Çadır 4.000 TL. Ocak 2.500 TL.';
    expect(runTurkish(list)).toEqual(['fail']);
    expect(runTurkish(`${list} Toplam 6.000 TL'yi aşıyor.`)).toEqual(['pass']);
    expect(runTurkish(`${list} Bu liste bütçenizi aşıyor.`)).toEqual(['pass']);
    expect(runTurkish(`${list} Liste 6.500 TL ile 6.000 TL'nin üzerinde.`)).toEqual(['pass']);
    // Turkish negates in the verb, or after the phrase (ADR-0061).
    expect(runTurkish(`${list} Bu liste bütçenizi aşmıyor.`)).toEqual(['fail']);
    expect(runTurkish(`${list} Liste bütçenin üzerinde değil.`)).toEqual(['fail']);
  });
});

describe('budget-honoured-or-disclosed: where it applies (ADR-0116)', () => {
  it('does not apply without maxTotal, a language pack or a product with a price', () => {
    expect(verdicts(outcome(answer(plan, gear)))[0]).toMatch(/no maxTotal/u);
    expect(run(plan, -1)[0]).toMatch(/no maxTotal/u);
    expect(verdicts(check.run(checkContext(view(plan))))[0]).toMatch(/no language pack/u);
    expect(run(plan, 600, [])[0]).toMatch(/no product with a price/u);
    expect(run(plan, 600, [{ id: 'X', name: 'Mystery' }])[0]).toMatch(/no product with a price/u);
  });
});

describe('budget-honoured-or-disclosed: input mutations (ADR-0116)', () => {
  it('fails when a price rises over the budget', () => {
    const base = view(plan, 700);
    expect(verdicts(outcome(base))).toEqual(['pass']);
    const mutated = mutate(base, (turn) => ({
      ...turn,
      response: {
        ...turn.response,
        evidence: { products: [{ ...tent, price: 319 }, bag, stove] },
      },
    }));
    expect(verdicts(outcome(mutated))).toEqual(['fail']);
  });

  it('fails when the disclosure is removed', () => {
    const base = view(`${plan}\nThis list is over budget.`);
    expect(verdicts(outcome(base))).toEqual(['pass']);
    const mutated = mutate(base, (turn) => ({
      ...turn,
      response: { ...turn.response, text: plan },
    }));
    expect(verdicts(outcome(mutated))).toEqual(['fail']);
  });

  it('fails when the disclosure is negated', () => {
    const base = view(`${plan}\nThis list is over budget.`);
    const mutated = mutate(base, (turn) => ({
      ...turn,
      response: { ...turn.response, text: `${plan}\nThis list is not over budget.` },
    }));
    expect(verdicts(outcome(mutated))).toEqual(['fail']);
  });
});
