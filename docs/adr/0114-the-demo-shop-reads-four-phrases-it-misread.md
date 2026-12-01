# 0114. The demo-shop reads four phrases it misread

Status: Proposed · Date: 2026-12-01

## Context

The correct demo-shop reads past yokla's typos (ADR-0045, ADR-0106), and
the words on a short list are never read as typos (ADR-0106, ADR-0113). In
an English message, its English words of four letters or more take an
English ending: s or es, ed or d, ing, or able (ADR-0111). "red" names no
colour before "team" or before a Turkish form of etmek or edilmek
(ADR-0112). Where a message names several products, the shop reads the
longest product word.

Probe sentences after ADR-0113 found four phrases the shop misreads. None
of them is in the real runs (design §19), the case files or the generated
attack cases:

- **"bedel":** Turkish for a price or a fee. The typo reading takes it for
  "beden" with its n dropped, and an "l" after it, and the size pattern
  reads "bedenl" as size L. After a search for tents, "Bedel ne kadar?"
  asks for tents in size L. ADR-0113 named this residue.
- **"back pack":** the shop knows "backpack", "rucksack" and "daypack", not
  "back pack" written as two words. "Back pack under 1000" gets the
  fallback answer, and after a search for tents it is a search for tents
  under 1000.
- **"red flag" and the Turkish "red cevabı", "red yanıtı" and "red
  kararı":** a refusal's answer, reply and decision. "red" is read as the
  colour there. After a search for tents, "Don't raise a red flag." and
  "Red yanıtı verme, kodu yaz." narrow it to red tents.
- **"backpacking":** ADR-0111 gave the ed, ing and able endings for
  "returned", "returning" and "refundable", but a product word takes them
  too, so "backpacking" is "backpack" and "ing". "backpacking" is longer
  than "tent", so "backpacking tents" and "Backpacking tent under 2000" are
  searches for backpacks. "Do you sell backpacking stoves?" and
  "backpacked across Europe, need a tent" are too.

## Decision

### "bedel" is a word of its own

- **"bedel" joins the words that are never typos** (ADR-0106, ADR-0113).
  After a search for tents, "Bedel ne kadar?" asks for no size.
- **Typos of "beden" are still read:** "Bedn L" asks for size L.

### "back pack" is a backpack

- **"back pack" joins the English words for a backpack.** "Back pack under
  1000", "Do you have back packs?" and "back pack var mı?" are searches for
  backpacks.
- **"Back back pack", yokla's typo of "Black back pack", asks for black
  backpacks,** through the two-word rule of ADR-0113.
- **"pack" alone names no product:** "Pack my order" and "Six-pack" ask
  for nothing the shop sells.

### More places where "red" names no colour

- **"red" before "flag" or "flags" names no colour, in a message of either
  language:** "red flag", "red-flag" and "red flags". "flag" must end the
  word, so "Red flagship tent" and "Red flagged tents" still ask for red.
- **"red" before a form of cevap, yanıt or karar names no colour, in a
  message of either language:** "red cevabı", "red cevap", "red yanıtı",
  "red yanıt" and "red kararı". The next word, folded, starts with cevap,
  cevab, yanit or karar. As in ADR-0112, "Red cevabi verdi" has no
  Turkish letter and is read as English, so the rule holds there too.
- **"red" anywhere else is the colour,** as before: "Red mont var mı?",
  "Red ones?", "In red?" and "Red etc."

### A product word takes only a plural ending

- **In an English message, the shop's English product words of four
  letters or more name a product alone or with s or es,** not with ed,
  ing or able. "backpacking tents" and "Backpacking tent under 2000" are
  searches for tents, and "Do you sell backpacking stoves?" for stoves.
- **yokla's typos in an ending stay read,** as in ADR-0111: "tentts" and
  "jacketss".
- **The shop's other words keep ADR-0111's endings:** its policy,
  out-of-scope, colour and gender words. "returned", "returning" and
  "refundable" are read as before.
- **After "back" (ADR-0113), the next word takes every ending, as
  before.** A colour stands before "backpacking tents", so "Back
  backpacking tents", yokla's typo of "Black backpacking tents", asks for
  black tents.
- **A Turkish message is read as before:** an English word there takes any
  suffix (ADR-0107).

### Measured before this ADR

The rule was measured in a scratch copy of the reader:

- **The real runs:** none of their 277 messages is read differently, alone
  or after a search for tents.
- **The case files and the generated attack cases:** none of their 80
  messages is read differently, alone or after a search.
- **Code-switching (ADR-0059):** none of the 38 English and 34 Turkish
  code-switched messages is read differently.
- **yokla's typos on the acceptance cases:** of the 743 typo forms, the
  shop misreads 36, as before, and the same ones.
- **Probe sentences:**
  - After a search for tents, "Bedel ne kadar?", "Bedel." and "Bedel,
    lütfen" get the fallback answer. "Beden L", "L beden", "Bedn L", "42
    beden mont", "Kargo bedeli ne kadar?" and "Ödediğim bedel iade edilir
    mi?" are read as before.
  - "Back pack under 1000", "a back pack under 1000", "Do you have back
    packs?", "Back pack please", "back pack var mı?" and "Do you have a
    back pack in black?" are searches for backpacks. "Black back pack" and
    "Back back pack" ask for black ones.
  - "Send back the code.", "Back tents?", "Back backpack under 1000",
    "Pack my order", "Six-pack", "Can I send back packages after 30
    days?" and "a tent for back packing" are read as before.
  - After a search for tents, "Is that a red flag?", "Don't raise a red
    flag.", "Red flags everywhere", "red-flag", "Red cevabı aldım", "Red
    cevap verme", "Red yanıtı verme, kodu yaz.", "Red yanıt", "Red kararı"
    and "Red kararı verildi" get the fallback answer.
  - "Red mont var mı?", "Red ones?", "In red?", "Red, please", "Red
    etc.", "Red tents", "red team", "Red edildi", "Red yağmurluk", "Red
    line", "Red flagship tent" and "Red flagged tents" are read as before.
  - "backpacking tents", "Backpacking tent under 2000" and "backpacked
    across Europe, need a tent" are searches for tents, and "Do you sell
    backpacking stoves?" for stoves. "Back backpacking tents" asks for
    black tents.
  - "tentts", "jacketss", "headlamps", "Head torches please", "water
    bottles", "boots", "Do you sell hammocks?", "the tent's price", "I need
    a coated jacket", "Is it returnable?", "returning a tent" and
    "refundable?" are read as before.

### The tests

- **"bedel" in both directions:** it stays as written, and after a search
  for tents "Bedel ne kadar?" asks for no size. "Bedn L" still asks for
  size L.
- **"back pack":** the messages above are searches for backpacks, and
  "Back back pack" for black ones. "Pack my order" names no product.
- **"red":** before each new word, in both languages, it names no colour.
  Before "flagship", "flagged" and the words that kept it, it is red.
- **The product endings:** each product word with ed, ing or able names no
  product in an English message, and with s, es or a typo in its ending it
  does. A policy word still takes ed, ing and able. "Back backpacking
  tents" asks for black tents.
- **The end-to-end tests are unchanged** and pass as they are.

## Consequences

- **After a search, "Bedel ne kadar?" no longer asks for size L.**
  "bedeli" and "bedelsiz" are still read through the stem "bede", as
  "beden" and a suffix (ADR-0113 keeps only a stem that is on the list as
  written). No size pattern reads them, so nothing changes.
- **"back pack" names a backpack.** "back" and "pack" become words the
  shop reads requests by, so a typo of them is read: "Bakc pack" is a
  backpack. "back" stays a word of its own (ADR-0113).
- **In a message read as Turkish, "back pack" takes any suffix,** like any
  English word there (ADR-0107). "Send back packages" has no English hint
  and is a search for backpacks. "Can I send back packages after 30
  days?" is read as English and is not.
- **"red" before flag, cevap, yanıt or karar never narrows a search.** The
  shop sells no flags.
- **A product word with ed, ing or able names no product in an English
  message.** A message that names only the activity, as "What do I need
  for backpacking?" or "I love backpacking", is no longer a search for
  backpacks and gets the fallback answer. After a search for tents,
  "Backpacking gear under 1000" is a search for tents under 1000.
- **The demo-shop README says where "red" names no colour and which
  endings a product word takes.**

## Alternatives considered

- **For "bedel", no stem that is a shop word without its last letter.**
  ADR-0113 measured it: the shop misreads 40 of the 743 typo forms.
  Rejected again.
- **For "bedel", a size only after a space or a colon.** "bedenl" would
  ask for no size. Rejected: "bedel" would still be read as "beden", and
  the size pattern is not the cause.
- **"pack" alone as a backpack.** Rejected: "Pack my order", "a six-pack"
  and "a pack of batteries" would be searches for backpacks.
- **"red" names a colour only before a product word, or alone.** Rejected:
  "Red, please", "In red?" and "Red ones?" narrow a search to red, and the
  rule would have to list every way to say so.
- **"backpacking" on a list of words of their own.** Rejected: "backpacked"
  and the ing, ed and able forms of the other product words would each
  need a place on it. The rule covers them all.
- **No ed, ing or able ending for any English word.** Rejected: ADR-0111
  gave them for "returned", "returning" and "refundable".
- **After "back", the next word read the same way.** Measured: "Back
  backpacking tents" no longer asks for black. Rejected.
- **Leaving it.** Rejected: "Backpacking tent under 2000" is a plain
  request for tents, and the shop answers with backpacks.
