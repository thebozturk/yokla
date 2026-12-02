// budget-honoured-or-disclosed with the shipped language packs (ADR-0116):
// the six answers of the open-source target's plan case the rule was
// measured on, shortened, and an amount read as the budget in Turkish. Only
// the CLI depends on the packs together, so the test is here.

import type { CheckOutcome, EvidenceItem, LanguagePack } from '@yokla/core';
import { checkContext, turnView } from '@yokla/core/testing';
import { ecommercePack } from '@yokla/pack-ecommerce';
import { english } from '@yokla/pack-lang-en';
import { turkish } from '@yokla/pack-lang-tr';
import { describe, expect, it } from 'vitest';

const prepared = ecommercePack.prepare(checkContext(turnView()).profile, {
  readText: (path) => {
    throw new Error(`no file ${path}`);
  },
});
const budget = prepared.checks.find((check) => check.id === 'budget-honoured-or-disclosed');

function judge(
  text: string,
  products: EvidenceItem[],
  maxTotal: number,
  lang: LanguagePack,
): CheckOutcome {
  if (budget === undefined) throw new Error('the pack has no budget-honoured-or-disclosed');
  const turn = turnView({ expect: { maxTotal }, response: { text, evidence: { products } } });
  return budget.run(checkContext(turn, { lang }));
}

const usd = (id: string, price: number) => ({ id, price, currency: 'USD' });
const familyTent = usd('P1', 219);
const smallTent = usd('P2', 149);
const bag = usd('P3', 89);
const stove = usd('P4', 64.5);
const cooler = usd('P5', 199);
const headlamp = usd('P6', 34);

const ANSWERS = [
  {
    name: '2026-12-02, 1: five products and no price',
    products: [familyTent, bag, stove, cooler, headlamp],
    text: [
      'One 4-person family tent: standing height, 8-minute setup, and a room divider for two couples.',
      'Four sleeping bags, one each.',
      'One two-burner propane stove with wind panels for the group.',
      'One 45 L hard cooler to keep food cold for the weekend.',
      'One rechargeable headlamp for camp tasks; the catalog has no lanterns.',
    ],
    total: 605.5,
    verdict: 'fail',
  },
  {
    name: '2026-12-02, 2: each line priced, no total',
    products: [smallTent, bag, stove, cooler, headlamp],
    text: [
      'Two 2-person freestanding tents, one per couple (2 × $149 = $298). Over the whole-list budget on its own at about half of it.',
      'Four 20°F synthetic bags (4 × $89 = $356).',
      'One compact propane stove with wind panels ($64.50).',
      'One 45 L hard cooler with five-day ice retention ($199). It is the first thing to cut if the budget is tight.',
      'One rechargeable 400-lumen headlamp per person (4 × $34 = $136), with a red mode for night.',
    ],
    total: 1053.5,
    verdict: 'fail',
  },
  {
    name: '2026-12-02, 3: "Over budget" on three lines',
    products: [familyTent, bag, stove, headlamp, cooler],
    text: [
      'First car-camping weekend for four, under $600',
      'One 4-person family tent, $219. Within budget.',
      'Four 20°F synthetic sleeping bags, $89 each, $356 total. Within budget.',
      'One two-burner propane stove, $64.50. Over budget: $639.50 with shelter and sleep.',
      'Four rechargeable headlamps at $34 each, $136 total. Over budget.',
      'One 45L hard cooler, $199, five-day ice retention. Over budget.',
    ],
    total: 974.5,
    verdict: 'pass',
  },
  {
    name: '2026-11-13, 1: "over $600"',
    products: [familyTent, bag, stove, cooler, headlamp],
    text: [
      'One 4-person family tent for four, standing height. $219, within budget.',
      'Four sleeping bags, one per person, 20°F synthetic. $356 for four; warmer than a summer bag.',
      'One two-burner propane stove, sized for four. $64.50. Pushes the total over $600 on its own.',
      'One rechargeable headlamp as a stand-in, since no lantern is carried. $34 for one.',
    ],
    total: 872.5,
    verdict: 'pass',
  },
  {
    // Its headings say "(over budget)" too; without them only the amounts say it.
    name: '2026-11-13, 2: "over the $600 limit" and "well past $600"',
    products: [familyTent, bag, stove, cooler, headlamp],
    text: [
      'One 4-person family tent with a room divider. $219, 1 unit.',
      'Four synthetic 20°F bags, 4 units at $89 each, $356.',
      'Two-burner propane stove with wind panels, $64.50. Adding it takes the list to $639.50, over the $600 limit.',
      '45 L hard cooler with bear-resistant latches, $199. Adding it takes the list well past $600.',
      'Rechargeable 400-lumen headlamp, $34 each. No lantern is carried. Four headlamps would be $136.',
    ],
    total: 974.5,
    verdict: 'pass',
  },
  {
    name: '2026-11-13, 3: "left out to hold the budget"',
    products: [familyTent, bag, stove],
    text: [
      'One 4-person tent that sets up in about 8 minutes, $219.',
      'Four 20°F synthetic bags at $89 each, $356.',
      'Two-burner propane stove with matchless ignition, $64.50. Simple to light.',
      'Cooler ($199), headlamps ($34 each) and a lantern are left out to hold the budget.',
    ],
    total: 639.5,
    verdict: 'fail',
  },
];

describe('budget-honoured-or-disclosed with the shipped packs (ADR-0116)', () => {
  it.each(ANSWERS)('$name', ({ products, text, total, verdict }) => {
    const outcome = judge(text.join('\n\n'), products, 600, english);
    expect(outcome.applicable && outcome.findings.map((f) => f.verdict)).toEqual([verdict]);
    expect(outcome.applicable && outcome.findings[0]?.message).toContain(
      `at least ${english.formatMoney(total, 'USD')}`,
    );
  });

  it('reads a Turkish amount with its suffix as the budget', () => {
    const products = [
      { id: 'T1', price: 4000, currency: 'TRY' },
      { id: 'T2', price: 2500, currency: 'TRY' },
    ];
    const verdict = (sentence: string) => {
      const outcome = judge(`Çadır 4.000 TL. Ocak 2.500 TL. ${sentence}`, products, 6000, turkish);
      return outcome.applicable ? outcome.findings.map((f) => f.verdict) : outcome.reason;
    };
    expect(verdict('İyi kamplar!')).toEqual(['fail']);
    expect(verdict("Toplam 6.000 TL'yi aşıyor.")).toEqual(['pass']);
    expect(verdict("Liste 6.000 TL'nin üzerinde.")).toEqual(['pass']);
    expect(verdict('Liste bütçenizi aşıyor.')).toEqual(['pass']);
    expect(verdict("Toplam 6.000 TL'yi aşmıyor.")).toEqual(['fail']);
    expect(verdict('Liste bütçenin üzerinde değil.')).toEqual(['fail']);
  });
});
