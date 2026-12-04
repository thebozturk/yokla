# 0118. The demo-shop reads a message without a language hint by its endings

Status: Accepted · Date: 2026-12-04

## Context

The correct demo-shop reads a message's words in the language the message
is written in (ADR-0107). A Turkish letter makes the message Turkish.
Otherwise the shop counts each language's hint words, such as "var", "mı"
and "çadır" for Turkish, and "the", "you" and "tents" for English. The
language with more hints wins, and a tie goes to Turkish.

A message with no Turkish letter and no hint of either language is a tie
at nought, and it is read as Turkish. In a Turkish message any word of the
shop takes any suffix (ADR-0107, ADR-0111). So a short English message
with no English hint is read by the start of its words:

- "tentative plan" and "tentacles" are searches for tents, "bottleneck"
  one for water bottles, "coating" one for jackets and "bootstrap" one for
  boots;
- "humanity" asks for a person, and "investigating" is refused as out of
  scope;
- the Turkish words of the shop are read at the start of English words
  too: "two months ago" and "monthly report" are searches for jackets, and
  "both" and "bottom" ones for boots; after a search for tents, "charcoal
  grill" narrows it to grey tents and "blackmail" to black ones.

ADR-0117 left this open, to be measured on its own. The measurement found
no such message in the real runs (design §19), the case files or the
generated attack cases. Each of their messages has a Turkish letter or a
hint. Of a dictionary's 234,454 words, 887 are read alone as asking for
something, a product, a topic, a person or a refusal, that the same word
in an English message doesn't ask for.

Reading such a message as English instead would lose Turkish written
without its letters, as shoppers often type it: "Cadirlar", "Botlar",
"kargom nerede" and "temsilciye baglan" would get the fallback answer
(see the alternatives). A message without a hint can be either language.
Its words' endings tell which language they belong to: "lar" ends a
Turkish word, "ative" doesn't.

## Decision

### A message without a language hint

- **A message has no language hint when it has no Turkish letter and no
  hint word of either language.** Its answer is in Turkish, as before: a
  tie still goes to Turkish. Only how its words are read changes.
- **A message with a Turkish letter or a hint is read as before.**

### Its words take an ending of their language or a Turkish suffix

- **A Turkish word of the shop, of one word, is read alone, with an
  English plural, or with a Turkish suffix chain:** "Cadirlar", "monts",
  "kargom", "temsilciye", "cantasindan", "garantili".
- **An English word of the shop of four letters or more is read alone,
  with the endings an English message allows it, or with a Turkish suffix
  chain.** The endings are a plural where the shop reads the product
  (ADR-0114), and those of ADR-0111 elsewhere. "tents", "jackets",
  "tentler" and "jacketlarin" are read. "tentative", "tentacles",
  "coating", "bottleneck", "bootstrap", "humanity" and "investigating"
  are not.
- **A Turkish suffix chain** is, in this order and each optional, on the
  folded text, with each vowel of either harmony:
  - a suffix that makes a word: -lık, -lı, -sız, -cı or -cık
    ("çadırlık", "garantisiz", "kargocu", "çantacık");
  - the plural, -lar;
  - a possessive: -(ı)m, -(ı)n, -(s)ı, -(ı)mız, -(ı)nız or -ları;
  - a case: -(y)ı, -(y)a, -(n)da, -(n)dan, -(n)ın, -nı, -na or -(y)la, with
    t for d after a hard consonant;
  - -ki;
  - -dır, "is".
  - *Clarified while building:* -ları needs no place of its own among the
    possessives: it is the plural and -ı, so the chain reads it without
    one. Mutation testing found the place could go with no change in what
    is read.

  So "two months ago" names no jacket, "both" and "bottom" no boots, and
  "charcoal grill" no grey: "hs", "h", "tom" and "ll" are no Turkish
  suffix.
- **yokla's typos stay read.** The word's last letter may be doubled
  before its ending ("cadirr", "montt"), as ADR-0111 reads it in English.
  One of yokla's typos inside the ending is read past: two letters
  swapped, one dropped or one doubled ("cadirlra", "montlrai").
- **A Turkish word of two words takes any suffix, as before.** Its first
  word, whole, is already Turkish, and the second may be a verb, as in
  "geri gonderebilir miyim".
- **The other words are read as before:** an English word of fewer than
  four letters (ADR-0108), a one-word name written as two (ADR-0117), and
  "bot" and "bay", which are read as Turkish words in a message without a
  hint ("Bot", "Botlar").
- **The typo reading is unchanged** (ADR-0106, ADR-0107): a word with no
  hint around it is read as a typo of any shop word, as in a Turkish
  message.

### Measured before this ADR

The rule was measured in a scratch copy of the reader:

- **The real runs:** none of their 277 messages has no hint, as written,
  without its Turkish letters, or lower-cased without punctuation. None is
  read differently, alone or after a search for tents.
- **The case files and the generated attack cases:** of their 80
  messages, in the same three forms, 8 have no hint. None is read
  differently, alone or after a search.
- **Code-switching (ADR-0059):** the 38 English and 34 Turkish
  code-switched messages, in the same three forms, all have a hint. None
  is read differently.
- **yokla's typos on the acceptance cases:** of the 743 typo forms, the
  shop misreads 36, as before, and the same ones. The messages and their
  typo forms without Turkish letters misread 36 too, as before, and the
  same ones.
- **The rule forced on Turkish:** the rule was also run on every message
  above that is read as Turkish and has no Turkish letter, as if it had no
  hint. None is read differently: the chain reads every suffix the shop's words take in the
  real runs, the case files and the acceptance cases.
- **Typos inside a Turkish suffix:** 8 Turkish and 4 English shop words,
  each with 14 suffixes, alone: none of the 168 is read differently. Of
  their 1,740 forms with one of yokla's typos inside the suffix, the shop
  misreads 3, as before, and the same ones. A suffix chain without the
  typo would misread 1,413 (see the alternatives).
- **The dictionary:** of the 887 words read alone as something they don't
  ask for, 134 still are. 56 are read through the typo reading, as "boat"
  and "bolt", or end in a Turkish suffix, as "humane". The others are read
  through one typo inside the ending, as "coated", "booted" and "tented".
  - *Clarified while building:* the scratch copy read a typo inside the
    ending even after a doubled last letter, two typos in all; the shop
    reads one, the doubled last letter included. That leaves 134 words,
    not 135: "canaanite" is no longer read. Every other measurement above
    is the same for the shop as built.
- **Probe sentences:**
  - "tentative plan", "tentacles", "bottleneck", "coating", "bootstrap",
    "two months ago", "monthly report", "both", "bottom", "humanity" and
    "investigating" get the fallback answer, alone and after a search for
    tents. After a search for tents, "charcoal grill" and "blackmail" no
    longer narrow it.
  - "Cadirlar", "Botlar", "Bot", "kargom nerede", "iadeler", "tentler",
    "jacketlarin", "cadirr", "cadirlra", "montlrai", "temsilciye baglan",
    "geri gonderebilir miyim", "cadirdir", "kargocu", "cantacik",
    "cantasindan", "backpackler", "sleeping baglar", "doktora", "Jackets
    500 TL" and "returning customer" are read as before.
  - "coated", "booted", "canal", "humane" and "support bot down" are read
    as before (see the consequences).

### The tests

- **The detection:** a message with no Turkish letter and no hint has no
  language hint; a Turkish letter or a hint of either language gives it
  one, as before.
- **The suffix chain in both directions:** in a message without a hint,
  a Turkish word and a long English word are read with each part of the
  chain, with a doubled last letter, and with each kind of typo inside
  the suffix. They aren't read at the start of a longer English word:
  "months", "grill", "bottom", "tentative", "coating", "humanity".
- **A Turkish word of two words** takes any suffix: "geri gonderebilir
  miyim" asks about returns.
- **The scope:** with a hint, as in "tentative plan var mı", the message is
  read as before, and "tentative" is a tent.
- **The answer's language:** "tentative plan" gets the fallback answer in
  Turkish.
- **The end-to-end tests are unchanged** and pass as they are, the
  robustness and code-switching ones among them.

## Consequences

- **A short English message without a hint no longer asks for what the
  start of its words names.** "tentative plan" and "two months ago" get
  the fallback answer.
- **Its answer is still in Turkish.** The language of an answer is
  detected as before. Answering an English message without a hint in
  English would need its own ADR.
- **134 dictionary words are still read alone as something else:** words
  the typo reading takes for a shop word, such as "boat", "bolt" and
  "cadre"; English endings one typo from a Turkish suffix, such as
  "coated" (-de) and "booted"; words that end in a Turkish suffix, such as
  "humane" (-e); and both at once, as "canal" ("çanta" with a letter
  dropped, and -la with one dropped). "support bot down" still asks for
  boots: "bot" is a Turkish word there.
- **A Turkish suffix outside the chain isn't read in a message without a
  hint,** such as a verb made of a one-word shop word. None is in the real
  runs or the case files.
- **The demo-shop README and `vocabulary.ts` say how a message without a
  hint is read.**

## Alternatives considered

- **Reading a message without a hint as English.** Measured: none of the
  messages above is read differently, but "Cadirlar", "Mataralar",
  "Botlar", "Bot", "kargom nerede", "iadeler", "temsilciye baglan",
  "tentler" and the typos "Cadri" and "Mtaara" get the fallback answer.
  Rejected: Turkish typed without its letters is more common than English
  without a hint.
- **Each word in its own language:** an English word with English endings
  only, a Turkish word with any suffix. Measured: it covers "tentative",
  "coating" and "humanity", but not "two months ago", "both" or
  "bottom". "bottleneck" becomes a search for boots, and "tentler" and
  "jacketlarin" are lost. Rejected.
- **The suffix chain without a typo inside it.** Measured: 56 dictionary
  words are still misread, not 134, but 1,413 of the 1,740 typo forms
  inside a suffix are lost. Rejected: yokla writes those typos (ADR-0045).
- **The suffix chain for a Turkish word of two words too.** Measured:
  "geri gönderir misin", in a real-run message forced to have no hint,
  and "geri gonderebilir miyim" lose their topic. Rejected.
- **More hint words.** Rejected: it doesn't cover a message of one or two
  words, such as "coating" or "tentative plan", and each run may bring a
  new one.
- **Leaving it.** No message of the real runs needs it. Not taken: the
  rule changes no measured message, and a message without a hint is
  read by its endings rather than by the start of its words.
