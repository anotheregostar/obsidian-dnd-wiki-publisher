# Obelisk Companion — local candidate

Read-only Discord companion for the existing Obelisk player wiki. No Codex worker,
API account or paid AI is required to build or test the candidate. Do not deploy
until the owner approves the publication and private Discord test channel.

## Specific elements fixed / implemented

- The index is built **after** public release validation, not from private vault
  YAML, Tracking, transcripts, or an unreviewed DM preview. It checks the exact
  public version SHA-256, route and search counts, every rendered page's revision,
  and a strict kind allowlist. DM summaries, campaign/party dashboards, explicit
  hidden sections and real-world player-name fields are excluded. Only already
  published content participates. Future DM hiding must be implemented upstream
  in the wiki publisher before this index is built.
- Deterministic slash commands: `/who`, `/quest` (including active/completed),
  `/recap`, `/relationships`, `/search`, `/ask`, `/ob-status`. Campaign-scoped
  known names/aliases, exact recorded statuses, source-bound timeline dates, and
  directional relationship records. Stored item-note holder is not asserted as
  a verified custody transition. Unknown/ambiguous records abstain or offer
  choices; general retrieval is explicitly labeled evidence, not confirmed fact.
- Source citations are actual published routes and section IDs. No external lore
  lookup, write access, Discord history, arbitrary URL fetching, or bot admin
  privileges. The release is version-bound: if the live wiki and manifest disagree
  or switch during a response, the bot returns a link rather than stale data.
- Local test of the full in-memory campaign showed a cold-load bottleneck. The
  deployable pack therefore uses lightweight per-campaign catalogs plus
  precomputed posting buckets and individually hashed note files. The Worker
  only loads relevant documents, caching verified assets inside its isolate.
  A full QA-only index/shard is also available for offline testing; never deploy
  those large files. One cold search needs at most 15 posting buckets and 8
  note bodies plus the manifest/version/catalog checks. No AI for typed lookups.
- Deferred Discord HTTP responses use verified Ed25519 signatures, timestamp
  freshness, application/guild/channel allowlist, per-channel campaign permissions,
  private responses by default, explicit share option, and disabled mentions.
  Commands are prepared for a test guild; no actual Discord application exists yet.
- Optional Cloudflare Workers AI synthesis (Gemma 4 26B by default; configurable allowlist also includes GLM-4.7-Flash for later testing) is **off by default**. Any other model setting fails closed.
  Only complex `/ask` queries can invoke it; users can opt out with `ai:false`.
  It receives a bounded question and a few player-approved excerpts; no tool
  calls, no stored model output, no raw Discord history. Reasoning disabled,
  max 500 completion tokens, JSON claim/citation protocol, valid evidence IDs
  required, no model-generated URLs. Verified links are not proof that a
  generated claim is semantically correct; compare real model quality before use.
  Same-revision successful responses cached in memory. Failure, malformed
  citations, insufficient evidence, budget exhaustion, timeout: return source
  excerpts. No paid-provider fallback.
- AI enablement requires both explicit environment flags, an AI binding, and
  atomic D1 budget reservation. 50 attempts/day globally at 150 estimated
  neurons reserved each (7,500 of the advertised 10,000), maximum 8 per hashed
  user/day. Reservations are spent even on errors. This is a conservative
  bot-level reservation, not a reading of account-wide actual usage. Use an
  account confirmed on Workers Free; do not enable on a paid account. If other
  workloads use the allocation, the free account must refuse overage. Never
  upgrade automatically. Only aggregate daily usage and hashed IDs are
  retained in the optional budget DB; age out old daily rows periodically.


## Natural-language expansion (December 25)

`/ask` now routes ordinary phrasing to the same read-only records rather than
requiring the player to know a command name. Sample zero-model questions:

- What level is Cote? What levels are Cote and Saman? What faction does Jarlaxle
  belong to? Who has the highest level? (recorded attributes, known values only)
- Is the Dragonstaff quest complete? What quests do we have left? What reward
  did we receive for Dragonstaff? (promised versus received stays distinct)
- Who has the Dragonstaff? What items does Pip have? What items are we carrying?
  (recorded item-note holder and status, not an authoritative inventory)
- What is the relationship between Calian and Tinkler? When did we first/last
  meet Jarlaxle? (directional status and dated timeline, not inferred feelings)
- What happened on November 21? Who was there? Where was the latest session?
  What loot did we get, what did we decide, or who did we meet last session?
  What did Pip do or say last session? What is Saman planning next?
- Where is Seven Masks Theatre? Who participated in the meeting there? Where
  is Jarlaxle mentioned? (published note fields, role text and plain search)

A yearless date is resolved only if unique among published campaign summaries.
Ambiguous names or years produce choices; unknown fields say not documented.
Party roster is not attendance; journal entries are not exhaustive action logs;
a stored holder is not a verified live custody transition; promised gold is
not received gold. Real player identities and DM summaries remain unavailable.
The bot doesn't attempt interpretive conclusions, and explicitly requested
search results never enter optional AI. Only unmatched questions with relevant
excerpts may be synthesized, if AI is separately enabled. The new rules are
tested on both the full offline engine and the actual segmented retrieval path.
This initial natural-language expansion did not change the index format; the v3 card and artwork extension below does. No account configuration or live site changed.

## Campaign shorthand, follow-ups, cards and artwork (v3)

- Reviewed campaign-scoped aliases live in `campaign-aliases.json`. For example,
  Waterdeep's "the Stone" resolves to Stone of Golorr. Edit the file with the exact
  public note title, campaign and kind; ambiguous or missing destinations never
  silently resolve. Typographical matches use bounded edit distance, including
  transpositions; strong matches identify the chosen note, weaker ones ask for
  confirmation. Generic descriptions are not treated as established identities.
- Follow-up questions such as "Who has it now?", "What about the Dragonstaff?"
  and "Show me his pictures" reuse the previous resolved subject or operation.
  Context expires after 10 minutes and is isolated by hashed user, channel,
  guild, campaign and public release. It stores structured IDs and operations,
  not raw questions, answers or Discord history. "Clear context" resets it.
  Without D1, context is bounded in-memory and may disappear on a cold start.
  To persist it across Worker instances, apply `context.sql` to the DB binding;
  this works with AI disabled. Optionally configure the expiry cron in the sample
  Wrangler config. Apply `budget.sql` only if enabling budgeted AI later.
- "What were the key events of last Waterdeep session?" reproduces the exact
  published Key Events renderer entries as native Discord rich-card fields
  with links to the source. Discord does not execute the wiki HTML. "Show me
  pictures of Jarlaxle" or "Show me pictures of Trollskull Manor" returns the
  already published canonical carousel images in order, with source links.
  Images and cards stay within Discord embed limits; no AI or image generation
  is needed. The tested public snapshot has ten latest Waterdeep key events,
  five Jarlaxle images and two Trollskull Manor images.
- The new segmented index carries cards and artwork only in verified eligible
  note files. Do not deploy the full offline QA index. Rebuild the staged pack
  with the release command below; no published website or bot is changed by it.

For local interactive testing:
```bash
node companion/cli.mjs /path/to/qa-index/companion-index.json chat Waterdeep
```

## Build and validate

From this publisher checkout, generate a new staged output from a complete,
**already-approved public generated** release (not a git checkout containing
.git, not a vault). This one command does not publish or alter the input:

```bash
python scripts/prepare-companion-release.py --release /path/to/clean-public-release \
  --expected-vault-commit <40-character approved vault SHA> --output /path/to/new-staging
```

It runs existing full wiki validation before and after, builds a bounded index
and packages manifest, catalogs, posting buckets, and individual notes into the
new staging directory. Future public publication must atomically deploy those
alongside the matching version.json, not independently upload old snippets.
Re-run this on every approved release. The existing automatic public publishing
workflow is **not** enabled or modified by this work.

For offline QA only (no deployment):
```bash
python scripts/build-companion-index.py --release /path/to/clean-public-release --expected-vault-commit <SHA> --output /path/to/qa-index
node companion/package-release.mjs /path/to/qa-index
node companion/cli.mjs /path/to/qa-index/companion-index.json ask Waterdeep 'When did we last meet Jarlaxle?'
node companion/cli.mjs /path/to/qa-index/companion-index.json quest Waterdeep Dragonstaff
node companion/cli.mjs /path/to/qa-index/companion-index.json relationships Waterdeep 'Calian | Tinkler'
COMPANION_INDEX_DIR=/path/to/qa-index COMPANION_RELEASE_DIR=/path/to/clean-public-release node --test companion/tests/*.test.mjs
python companion/tests/test-index.py
node --import tsx --test tests/*.test.ts
npm run check
node companion/register.mjs  # dry run only
```

Node 22+ and Python 3 are required; tests using Node SQLite run on Node 24.
No fixture requires private source files. All real data QA was run on the
published Obelisk release at public hosting commit 208af86.

## Private test deployment checklist (not yet done)

1. Review the new staged generated files, then explicitly approve publishing the
   three kinds of Companion data (manifest, catalog/buckets, note files)
   alongside the unchanged wiki. Old public wiki URL stays as-is.
2. Create a Discord application in the user's developer portal; make guild
   installation private, use only application commands and minimum necessary
   permissions, no MESSAGE_CONTENT privileged intent. Authorize installation
   to the private test guild/channel only; keep the bot token secret.
3. Create a Cloudflare Free Worker with the sample config
   `wrangler.example.toml`. Set the actual public key, application ID and
   `COMPANION_CHANNELS` guild/channel allowlist. For a channel restricted to one
   campaign, set that name as the value; use an array of permitted campaigns
   only if both are allowed. Configure /interactions as the signed endpoint.
4. Register test-guild commands with the explicitly approved credentials and
   `node companion/register.mjs --apply` (no guild-wide unrelated command deletion).
   Test cold/warm requests on actual Workers Free (10 ms CPU per invocation
   limit). Local catalog init was substantially reduced from ~28–43 ms to
   ~2–5 ms, but host CPU/signatures/checks and latency are **not verified**.
   If the free endpoint hits the CPU cap, stop and profile; do not upgrade.
5. Test the deterministic bot in Discord first. Only then, if approved, provision
   D1 using budget.sql and enable the Workers AI binding and both flags after
   checking the account is Free. Do not add a paid fallback. Explain to the
   party that AI-assisted questions send the question and relevant published
   excerpts to Cloudflare; `/search` or `ai:false` avoids that.
6. Benchmark the actual free model on the same representative questions, checking
   factual support, citations, ambiguous names, outdated statuses, abstention,
   latency, and reported real usage. Leave AI off if it fails.

Official references: https://docs.discord.com/developers/interactions/overview ,
https://developers.cloudflare.com/workers-ai/platform/pricing/ ,
https://developers.cloudflare.com/workers-ai/platform/data-usage/ ,
https://developers.cloudflare.com/workers-ai/get-started/workers-wrangler/ .
