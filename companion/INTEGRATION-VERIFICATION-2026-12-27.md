# Companion appearance + player feedback candidate

**Source checkpoint only.** No live Discord application, Cloudflare Worker, D1
database, production website, or campaign vault was deployed or changed.

## Verified integration

- GitHub source base: `0cfd3a5a9972588d3b8cfb6ddbe3d2cafde461f5` (tree
  `0ba8efac81660e7095f04af727f99e7b338f1594`), plus the exact benchmark-v3
  review source candidate.
- The tested Worker merges independent appearance operator settings with
  explicit private feedback, signed and expiring components, optional reason,
  and owner-only review. Appearance default Archive icon / Monolith palette.
- Nine new tests passed (four appearance and five signed feedback scenarios).
  All 145 public-snapshot player questions/variants passed in both full and
  segmented modes (290 checks, no AI calls).
- Restored the nine unchanged GitHub source/test files that were absent from
  the earlier local v3 test checkout and exercised the full source suite.
  Baseline v3: 263 passed / 299, 36 failing. Merged: 272 passed / 308,
  **the same 36 failing test names** and no additional failures. This explains
  the larger count than the previous partial suite (100/107): it includes the
  restored upstream tests rather than weakening/removing them.
- The private phone demo shares the exact source engine and appearance module
  instead of carrying duplicate copies. Rebuilt in an isolated output folder:
  the bundled app is byte-identical to the appearance agent's actual tested
  browser build, SHA-256
  `19f998654ca584787167e408f189a7a30f9c2c0fdd5fcd29b1ef083592aa06eb`.
  All 16 appearance combinations were previously accepted in actual desktop
  and mobile browser tests; no generated app bundle or index shards are in
  this source checkpoint.

## Pre-existing fail classifications (do not mark deployment-ready)

**11 genuine existing retrieval/projection gaps:** seven assertions cover
Jarlaxle/Laeral dated encounters and meeting details. The pinned public
character timelines include Jarlaxle dated July 13 2025 through October 17
2026 and Laeral September 12 and October 17 2026, but the demo adapter assigns
the relevant sections `date: null`. Three November session questions fail
to retrieve attendance or location: the public overview explicitly lists four
present PCs, and the Related Notes Locations renderer records Trollskull Manor
as Visited. One ambiguous "the tavern" question silently assumes Trollskull
rather than suggesting/clarifying as the reviewed alias policy requires.
These should be corrected in a separate source candidate.

**24 stale expected outcomes / fixture assertions / unavailable renderer
expectation:**

- Nine tests expect unqualified "the stone" to resolve directly; current
  answers correctly ask the user to choose between two recorded items.
- Three tests classify vague person questions as lookup; the current
  response correctly requests clarification and supplies recorded encounters.
- Four expect 10 Key Events records. The exact current November public renderer
  contains five Key Events records and separately ten chronological scenes.
- Three text assertions expect an older location phrase, space-only party
  list, or unlinked "Did you mean Jarlaxle"; current responses include the same
  substantive answer with reviewed text formatting and clickable links.
- The conflicting/missing alias test calls an asynchronous answer without
  awaiting it; a direct awaited recheck returned `not-found`, no refs for
  the synthetic missing alias, and ambiguity for the conflicting alias.
- The PC timeline assertion uses an exact two-class CSS expression, but
  the current renderer includes additional classes. Counting class tokens
  accurately, all eight PC pages reproduce 441 source scenes, with 441
  distinct name/date combinations, in both full and segmented modes.
- A loot question expects an acquired item despite the three source records
  being updates/confirmed transfers. The safer current result explicitly says
  no acquisition is recorded.
- Xanathar Guild has no Faction Membership renderer in the pinned source;
  its published field says Known members unavailable. Its other faction views
  are present. Do not invent membership records.
- Physical Features is a list in the current Trollskull Manor source, not a
  section collection.

**One additional unresolved completeness count:** the current catalogue
contains 3,340 views, below the older threshold of >3,500. Audit visibility
and expected renderer coverage against the production release before any real
deployment; a changed count alone is not proof that nothing is missing.

None of these tests were weakened, skipped, or rewritten to manufacture a
passing result. Real bot readiness still requires the separate published
version-matched data release, production index compatibility audit, private
test-guild app/Worker/D1 configuration, published player notice, and actual
hosting/Discord acceptance. AI and auto-diagnostics remain off by default.

## Source inclusion policy

Only reviewed source code, tests using public wiki evidence, setup docs,
and the 48 approved original-art app/glyph/favicon PNGs are included. No
campaign index/data shards, generated browser JS bundle, raw transcripts,
private logs, real credentials, deployment config, or private Site metadata.
