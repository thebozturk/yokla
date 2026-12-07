import type { Profile } from '@yokla/core';
import { checkContext } from '@yokla/core/testing';
import { describe, expect, it } from 'vitest';
import { answer } from './checks/fixtures.ts';
import { loadData } from './data.ts';
import { ecommerceProfile } from './schema.ts';

const PRODUCTS = [
  { sku: 'A1', path: 'out/camp', amount: 199, cur: 'USD', title: 'Hard Cooler' },
  { sku: 'A2', path: 'out/camp', amount: 34, cur: 'USD', title: 'Headlamp' },
];
const LINES = PRODUCTS.map((product) => JSON.stringify(product)).join('\n');
const DOCUMENT = JSON.stringify({ store: 'ACME', products: PRODUCTS }, null, 2);
const FIELDS = { id: 'sku', type: 'path', price: 'amount', currency: 'cur', name: 'title' };

const base = checkContext(answer('')).profile;

/** A profile whose catalog is this file, read with `items` when given. */
function catalogAt(path: string, items?: string): Profile {
  return {
    ...base,
    ecommerce: {
      catalog: { kind: 'file', path, ...(items === undefined ? {} : { items }), fields: FIELDS },
    },
  };
}

/** The catalog's rows, read from this text. */
const rowsOf = (profile: Profile, text: string) => [
  ...(loadData(profile, { readText: () => text }).catalog?.values() ?? []),
];
const ids = (profile: Profile, text: string) => rowsOf(profile, text).map((row) => row.id);
/** The pack's profile section with a catalog read with this `items`. */
const withItems = (items: string) => ({
  catalog: { kind: 'file', path: 'catalog.json', items, fields: FIELDS },
});

describe('a catalog read from one JSON document (ADR-0123)', () => {
  it('reads the values items selects as JSON Lines rows are read', () => {
    const fromDocument = rowsOf(catalogAt('catalog.json', '$.products[*]'), DOCUMENT);
    expect(fromDocument).toEqual(rowsOf(catalogAt('catalog.jsonl'), LINES));
    expect(fromDocument.map((row) => [row.id, row.price, row.names])).toEqual([
      ['A1', 199, { '*': 'Hard Cooler' }],
      ['A2', 34, { '*': 'Headlamp' }],
    ]);
  });

  it('reads a top-level array with $[*]', () => {
    expect(ids(catalogAt('catalog.json', '$[*]'), JSON.stringify(PRODUCTS))).toEqual(['A1', 'A2']);
  });

  it('skips a selected value that is not an object, or has no id', () => {
    const mixed = JSON.stringify({
      products: [PRODUCTS[0], 'a string', 7, { path: 'out/camp', amount: 5 }],
    });
    expect(ids(catalogAt('catalog.json', '$.products[*]'), mixed)).toEqual(['A1']);
  });

  it('names the file and the path when the path selects nothing', () => {
    expect(() => rowsOf(catalogAt('catalog.json', '$.items[*]'), DOCUMENT)).toThrow(
      'catalog.json: $.items[*] selects no item',
    );
  });

  it('names the file when the document is not valid JSON', () => {
    expect(() => rowsOf(catalogAt('catalog.json', '$.products[*]'), LINES)).toThrow(
      'catalog.json: not valid JSON',
    );
  });

  it('reads a file as JSON Lines without items, whatever its name', () => {
    expect(ids(catalogAt('catalog.json'), LINES)).toEqual(['A1', 'A2']);
    // A document read as JSON Lines fails on its first line.
    expect(() => rowsOf(catalogAt('catalog.json'), DOCUMENT)).toThrow(
      'catalog.json:1: not valid JSON',
    );
  });

  it('takes items only as a JSONPath', () => {
    expect(ecommerceProfile.safeParse(withItems('$.products[*]')).success).toBe(true);
    expect(ecommerceProfile.safeParse(withItems('products')).success).toBe(false);
  });
});
