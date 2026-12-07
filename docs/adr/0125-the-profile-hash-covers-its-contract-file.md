# 0125. The profile's hash covers its contract file

Status: Accepted · Date: 2026-12-07 · Amends 0093

## Context

A run records its profile's hash (ADR-0007). Three places compare it:

- the gate notes "the baseline was made with another profile", and
  `yokla baseline` prints "~ profile changed" (ADR-0011);
- a replay says when the cassette was recorded with another profile
  (ADR-0040);
- `yokla compare` notes runs made with different profiles (ADR-0042).

The hash is the SHA-256 of the profile's file. For a profile given as an
object, it is the SHA-256 of the object's JSON (ADR-0093).

The profile's response contract (ADR-0030) can be written in the profile,
as `target.response.schema.schema`, or in a file of its own, as
`target.response.schema.schemaFile`. The loader reads that file into the
profile. Its text never reaches the hash. So a run whose contract file
changed records the same hash as the run before. The gate compares the two
runs as if nothing had changed, and no notice says otherwise, though the
contract decides `response-schema` on every turn.

A case's own `schemaFile` doesn't have this gap. The loader reads it
before the case's definition hash is taken (ADR-0011), so a changed file
makes the case "changed since the baseline".

No other file the profile names is part of its definition:

- the files a pack reads, such as the catalog, policy sources and price
  sources, are data, which `run.data` lists with their hashes (ADR-0053);
- a log source (ADR-0009) is what the target writes during the run.

## Decision

### The hash

- **Without a contract file, the hash doesn't change.** It is the SHA-256
  of the profile's file, or of its JSON when it came as an object.
- **With a contract file, the hash covers it.** It is the SHA-256 of a text
  of two lines, each ending in a newline:
  1. the profile's own hash, as above;
  2. the SHA-256 of the contract file's text, as the loader reads it.
- **The same rule holds for a profile read from a file and for one given
  as an object** (`projectFrom`, ADR-0093). The contract file is read
  relative to the project's `dir`, as today.
- **`results.v1` doesn't change.** `run.profile.sha256` keeps its form,
  and nothing new is recorded.

### What stays as it is

- **A contract written in the profile** is already in the profile's text,
  so its hash doesn't change.
- **A case's `schemaFile`** stays in the case's definition hash.
- **Data files** stay in `run.data`, out of the profile's hash.

### The tests

- **Unit tests, both ways:**
  - a profile with a contract file has a different hash after only the
    contract file changes;
  - a profile without one keeps the SHA-256 of its file;
  - the same contract file, read again, gives the same hash;
  - a profile given as an object: the same three, with its JSON;
  - the hash is the SHA-256 of the two lines the decision gives, computed
    in the test from the two files.
- **The gate, end to end at no model cost:** a baseline from a run, then a
  run whose only change is the contract file, gives the notice "the
  baseline was made with another profile". Without the change, it doesn't.
- **The demo-shop's profile** writes its contract inline, so its hash
  doesn't change.

## Consequences

- **A changed contract file shows up** in the gate's notices, in
  `yokla baseline`, in a replay and in `yokla compare`, as a changed
  profile does.
- **A profile with a contract file gets a new hash once,** at the first
  run after the upgrade. Its baseline then gives the notice once, and a
  cassette recorded before replays with the issue. All of them are
  notices: nothing fails, and a new baseline clears it.
- **A profile without a contract file keeps its hash.**
- **The API guide** says how the hash is made, and the CHANGELOG says
  which profiles get a new one.

## Alternatives considered

- **Hashing the profile as loaded,** as the canonical JSON of the profile
  with the contract read in. It covers the contract, but every profile
  would get a new hash, and a profile's comments and layout would no
  longer change it. Rejected.
- **Listing the contract file in `run.data`,** with its hash, as a data
  file. The gate, `yokla baseline`, a replay and `yokla compare` read only
  the profile's hash, so the change would still go unnoticed. Rejected.
- **Recording the contract's hash as its own field of `run.profile`,**
  and comparing it in each of the four places. Each of them would need a
  second comparison for one file, and a results file without the field
  would need its own rule. Rejected: one hash already means "the profile",
  and the contract is part of it.
