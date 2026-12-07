# 0123. A catalog read from one JSON document

Status: Accepted · Date: 2026-12-07

## Context

`ecommerce.catalog` names a JSON Lines file, with one product per line.
Everything that reads the catalog reads it through that file:

- stock, types and filters;
- `yokla explore` (ADR-0044) and `yokla generate` (ADR-0055);
- the facts a case states (ADR-0053);
- since ADR-0122, the price of a product a sentence names.

Many shops keep their catalog as one JSON document instead. The
open-source target's `catalog.json` is an object that holds a store name
and a `products` array of 87 products. yokla can't read it: it reads each
line of the file as a row, and the first line isn't valid JSON on its own.
ADR-0122's measurement had to convert the file to JSON Lines first.

Price sources already read both kinds (ADR-0020). A `.jsonl` or `.ndjson`
file is read as JSON Lines, and any other file as one JSON document.
JSONPaths then select the amounts in it.

## Decision

### `items`

- **`ecommerce.catalog.items`** is optional and holds a JSONPath.
- **With `items`, the file is read as one JSON document.** Each value the
  path selects is a row, which `fields` reads as it reads a JSON Lines
  row.
  - For the open-source target: `items: $.products[*]`.
  - For a document that is a top-level array: `items: $[*]`.
- **Without `items`, the file is read as JSON Lines,** as before, whatever
  its name.
- **Errors.**
  - A document that isn't valid JSON is an error that names the file, as
    it is for a JSON price source.
  - A path that selects nothing is an error that names the file and the
    path. An empty catalog would silently turn off every check that reads
    it.
- **A selected value that isn't an object, or has no id, is skipped,** as
  such a JSON Lines row is.

### What stays as it is

- **The analyzer** proposes a catalog only from a JSON Lines file, as
  before (ADR-0047, ADR-0065). For a JSON document, a person writes
  `items`.
- **`run.data` (ADR-0053)** counts a file's non-empty lines as its rows. For
  a JSON document, that is its lines, not its products, as it already is
  for a JSON price source.
- **Policy sources** stay JSON Lines.

### Measured before this ADR

The rule was measured in a scratch copy of the pack's data loader.

- **The open-source target.** Its `catalog.json`, read with
  `items: $.products[*]`, gives the same 87 catalog rows, value for value,
  as the JSON Lines copy that ADR-0122's measurement made.
  - ADR-0122's measurement, read from it, gives the same results: the two
    right amounts are grounded, and the invented amounts that pass go from
    941 to 948.
  - `run.data` would count the file as 2,185 rows.
- **The demo-shop's catalog** (43 rows) and the private assistant's
  catalog of design §19, both read without `items`, give the same rows as
  before.
- **Each edge case behaves as the decision says:**
  - a path that selects nothing, and a document that isn't valid JSON, are
    errors;
  - a top-level array is read with `$[*]`;
  - a value that isn't an object, and one without an id, are skipped.

### The tests

- **Unit tests:**
  - a document read with `items` gives the same rows as the same products
    in JSON Lines;
  - a top-level array is read with `$[*]`;
  - a selected value that isn't an object, or has no id, is skipped;
  - a path that selects nothing is an error that names the file and the
    path;
  - a document that isn't valid JSON is an error that names the file;
  - without `items`, a JSON Lines file named `.json` is read as before.
- **The profile schema:** `items` takes a JSONPath and rejects anything
  else. The JSON Schemas are regenerated.

## Consequences

- **A catalog kept as one JSON document needs no conversion.** The
  open-source target can map its `catalog.json`, which ADR-0122 needs.
- **A JSON Lines catalog keeps working,** whatever its name.
- **The analyzer doesn't propose `items`.** A person adds it.
- **`run.data` counts a JSON document's lines,** not its products.
- **The profile guide, design §7 and the schema's description of `path`
  and `items` say what the file may be.**

## Alternatives considered

- **Choosing by the file's extension, as price sources do.** A catalog
  named `.json` that holds JSON Lines would stop working. Rejected (the
  maintainer's choice).
- **Guessing from the content:** reading the whole file as JSON, and else
  as JSON Lines. A JSON Lines file of one line parses as a document, so
  the guess can be wrong. Rejected.
- **Teaching the analyzer to propose `items`.** A top-level array would be
  easy. The open-source target's nested array would need the inventory to
  look inside objects, which it doesn't. Deferred.
- **Converting the file outside yokla.** Every user would write their own
  script, while price sources already read JSON documents. Rejected.
