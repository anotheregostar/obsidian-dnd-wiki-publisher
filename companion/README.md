# Obelisk Companion — local candidate

Read-only Discord companion for the existing Obelisk player wiki. No Codex worker,
API account or paid AI is required to build or test the candidate. Do not deploy
until the owner approves the publication and private Discord test channel.

## Specific elements fixed / implemented

- The index is built **after** public release validation, not from private vault
  YAML, Tracking, transcripts, or an unreviewed DM preview. It checks the exact
  public version SHA-256, route and search counts, every rendered page's revision,
  and a strict kind allowlist. DM summaries, explicit hidden sections, transcript/player-metadata headings and real-world player-name fields are excluded. In v6 public campaign/party dashboard projections are included without their real-player name columns or portrait subtitles. Only already
  published content participates. Future DM hiding must be implemented upstream
  in the wiki publisher before this index is built.
- Deterministic slash commands: `/who`, `/quest` (including active/completed),
  `/recap`, `/relationships`, `/search`, `/ask`, `/view`, `/ob-status`. Campaign-scoped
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
  calls, no stored model output in the AI path, no raw Discord history. A separately enabled private diagnostics log may retain a bounded response preview as documented below. Reasoning disabled,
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
  not raw questions, answers or Discord history. The opt-in private diagnostics database below is separate from this short-lived context. "Clear context" resets it.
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

## Player question families and clarification (v4)

The following use only deterministic queries and published renderer rows. Each
answer indicates scope and cites the underlying record, with no AI requirement.

| Player question | What Companion returns |
|---|---|
| What should we do next? / Give me a quick briefing before tonight's game | Latest recorded highlights, open handoff tasks and active quest next steps |
| What quests are still active? / Show our active quests | Cards for recorded Active quests, objectives, givers and last activity |
| What leads haven't we investigated? | Latest explicit open threads and active quest steps, not inferred unresolved older clues |
| Who were we supposed to meet, and where? / What promises have we made? | Recorded contact, destination and commitment cues from latest handoff, active quest steps and up to two earlier handoffs; earlier status not re-confirmed |
| Who was the guy we met at the theatre? | Recorded encounters and selectable names mentioned there; no assumed identity |
| Have we been to the theatre before? / What happened last time we spoke to Laeral? | Published location encounters and most recent dated character timeline activity; not proof every party member was present or spoke |
| Who has each magical item? / What rewards are we still owed? | Item types, stored holders and statuses; promised versus received reward sections side by side, not guessed unpaid balances |
| What items did we acquire last session? | Explicit acquired/received records only; excludes transfers and unrelated item updates |
| Show my character's timeline / Show Pip's timeline on October 17 | Actual significant-scene rows from the published PC timeline, with session/date/summary/context; not a reconstruction from general session membership |
| Show Pip's latest journals / Show Jarlaxle's relationship graph | Latest five published journals, directional relationship card and actual wiki link; graph itself stays interactive on the website |
| Show a map of the Sword Coast / Show pictures of this location | Published map when explicitly labeled or the visually reviewed exact Sword Coast asset; otherwise clearly labeled location artwork, not asserted as a map |
| What happened since I last played? / Compare our last two sessions | Ask last played session/date, then gather recorded changes by date; show at most five recent missed sessions and count omitted older ones |

Vague questions trigger focused follow-ups. “What happened?” asks for a session;
“what is the status?” asks for a subject; “contacts” offers planned contacts or
people encountered; “who was the guy we met at the theatre?” offers mentioned
characters and accepts another clue. If a phrase uniquely matches one of the
candidate notes, Companion asks to confirm rather than asserting identity. A date
can be supplied as a numbered selection, month/day, ISO date or a month when
uniquely identifiable. Ambiguous dates remain choices. Short choices, selected
subject IDs and operation metadata may be retained in the existing ten-minute
context; no raw question or rendered reply is persisted. The same safeguards
apply to spelling variants and cross-campaign restrictions.

Multi-record review cards use per-record source links and bounded excerpts,
with an explicit count if Discord cannot display every record. Historical
promises, reward amounts and party custody are not inferred from missing data.
The only map recognized by a reviewed asset checksum is the currently published
Sword Coast map. New or replaced assets require an explicit map caption or
renewed verification. All free-host execution limits still require a real
private Discord deployment benchmark.

The v4 pack rebuild projects exact visible PC timeline groups and scene rows;
the existing public wiki pages and images are byte-identical in staging. The
v4 code can still read old packs using text excerpts, but rebuild the version-
matched Companion assets for full timeline cards.

## Private question-resolution diagnostics (v5)

This is an operator-only quality-improvement tool, **disabled by default** until
the owner sets up the private storage and informs the party. It logs every
authorized Companion question/command with the original phrasing (best-effort
redacted), campaign, timestamp, matching published revision, operation,
resolution method, outcome, limited answer preview, public source note IDs,
card/image counts, elapsed response time and delivery status.

- Never reads or records ordinary Discord channel or DM messages, Discord
  names, user/guild/channel IDs, interaction tokens, or unpublished campaign
  content. A deduplicated event key and short-lived per-clarification chain key
  group replies without exposing player identities. Never prints question text
  to console. Invalid signatures or unauthorized channel requests are rejected
  before logging. Questions are not sent to AI by this feature.
- An explicit clarification chain distinguishes pending, resolved after
  clarification, declined and unresolved after ten minutes. A separate new
  question cannot close an unrelated chain. Ordinary follow-up questions after
  an answer are independent questions. If context storage was unavailable or
  expired, a later reply may not be linkable. A delivered deterministic answer
  is not necessarily factually correct. Search results, evidence-only, AI
  assistance, invalid/restricted requests and runtime/delivery failures are
  classified separately, so they do not distort the unanswered count.
- Best-effort redaction removes recognizable credentials, mentions, identifiers,
  email/phone and URLs. Players should avoid sharing personal details in bot
  questions; no automatic sanitizer guarantees removal of all volunteered
  private text. Responses include a visible logging/retention notice when enabled.
  Clearing short-lived context does not clear the diagnostics database.
- The separate `QUESTION_LOG` D1 database is only accessible to authorized
  Cloudflare account operators, not the public website, Discord players or
  GitHub. Configure `QUESTION_LOG_ENABLED=true`, `QUESTION_LOG_NOTICE_ACKNOWLEDGED=true`
  only after player notice and `question-log.sql` are in place. Keep the
  context DB binding separate. If logging fails, bot answers still work;
  the console shows only a generic diagnostic error. No automatic ingestion
  of failed log writes is promised.
- Default 30-day retention, configurable within 7–90 days. Configure the
  15-minute scheduled cleanup; expiration continues while the DB remains
  bound even if capture is turned off. If removing the DB binding entirely,
  delete or purge the old private database separately. Exports are private
  files and do not automatically expire. Store them outside the source repo
  and never publish them to the wiki; delete exports when no longer needed.

### Review and export (owner/admin only)

The database has a `companion_question_review` view for one row per question
chain and `companion_question_log` for every authorized question/response turn.
Example SQL for the D1 console:
```sql
SELECT original_question, final_outcome, review_status, final_preview, turns
FROM companion_question_review
WHERE review_status IN ('unanswered','unresolved-clarification','evidence-only',
                        'runtime-error','delivery-failed')
ORDER BY last_ms DESC;
```

For a private local interactive review and spreadsheet, export retained rows
with the Workers CLI from an authorized account, then run the offline utility
(the paths below are illustrative; use a new private directory outside the repo):
```bash
wrangler d1 execute companion-private-questions --remote --json --command "SELECT * FROM companion_question_log ORDER BY created_ms, seq" > /private/question-log.json
node companion/audit-report.mjs /private/question-log.json /private/review
```
It creates `question-review.html` (search, campaign/outcome filters, expandable
clarification chains and source links) and `question-log.csv` (every event with
chain status). The HTML defaults to needing better answers or technical review.
Both work offline; source links open the existing public wiki only if clicked.
The exporter escapes untrusted HTML and neutralizes spreadsheet formula prefixes.
It refuses writing inside the source repo or overwriting a prior export.

This feature has been exercised with signed synthetic Discord requests and a
local SQLite equivalent of D1, including isolation, unanswered/clarification
grouping, redaction, idempotency, retention and storage failure. Actual D1/Worker
free-plan limits and runtime have not been verified; no live data collected.

## Player feedback buttons

When explicitly enabled, eligible Discord answers include **Helpful** and **Flag
for review**. A flag is saved immediately; the player can optionally choose
**Incorrect answer**, **Incomplete answer**, **Wrong entity**, **Hard to read**,
or **Other**. A reason is not required and is deliberately not a free-text
field. The first rating and first supplied reason win; retries do not create
duplicate records. Confirmations and the reason menu are always ephemeral
(private to the clicking player), including when the original answer was
shared with the channel. Existing clarification and page-navigation buttons
remain usable.

- This is **separate from the optional all-question diagnostics** above. Only
  deliberate ratings move a record into the review queue. Before the player
  clicks, a redacted bounded snapshot is kept for ten minutes so the bot can
  associate the button with the exact question, rendered answer (including card
  fields), published source IDs and release revision. A hashed account/channel
  scope exists only in that temporary pending row. If no rating is clicked,
  the pending snapshot expires and no review record is created. The cron
  physically purges expired rows every 15 minutes; the expiry is enforced on
  every click, regardless of cleanup timing.
- The permanent review row contains no user, channel, or guild identifier,
  username, token, raw Discord history, or private campaign transcript.
  Best-effort redaction removes common personal identifiers/credentials from
  voluntarily typed question text and the answer excerpt, but **do not share
  personal information or secrets** in questions. The published source note IDs
  and anchors allow review against the matching public release.
- Only the original asker may rate the answer, even when shared. Signed
  interactions are additionally restricted to the configured app, guild,
  channel, campaign, random response nonce, current published release and
  ten-minute validity window. If a button has expired, the release changed, or
  the question wasn't the clicking user's own, ask the question again.
  When storage is unavailable, no feedback buttons are offered on new
  answers; previously shown buttons report unavailable rather than silently
  losing a rating. The normal answer path still works.
- **Disabled by default:** retain zero feedback snapshots or ratings unless
  the separate private `FEEDBACK_DB` binding exists and both
  `COMPANION_FEEDBACK_ENABLED=true` and
  `COMPANION_FEEDBACK_NOTICE_ACKNOWLEDGED=true` are explicitly configured.
  Apply `feedback.sql` to a new private D1 database (not the public index or
  existing question log). Activate the 15-minute scheduled cleanup.
  Ratings expire after 30 days by default (configurable 7–90 using
  `COMPANION_FEEDBACK_RETENTION_DAYS`); cleanup runs even if capture is disabled
  while the DB remains bound. If unbinding it, independently purge/delete the
  retired database. Local private exports must be deleted separately when stale.

### Suggested player notice (post in the private test channel before enabling)

> Companion can use your voluntarily submitted campaign questions and rendered
> answers to improve answer quality. If feedback is enabled, it briefly holds a
> redacted answer snapshot for 10 minutes; clicking Helpful or Flag for review
> saves that snapshot, source references and your selected reason privately for
> 30 days. Only authorized bot operators can review it. No ordinary Discord
> messages or raw campaign transcripts are read; rating records do not include
> Discord account identifiers. Do not include personal information or secrets
> in your questions. Feedback is optional.

Correct the retention figure if configuring a different value, and separately
disclose/approve all-question diagnostics or optional AI if either is enabled.

### Owner-only feedback review and export

Use the private D1 database console in the authorized Cloudflare account. The
flagged-answer queue is an internal SQL view, not a Discord command or any
public HTTP endpoint:

```sql
SELECT rated_ms, campaign, question, answer_kind, reason, preview, refs, revision
FROM companion_flagged_feedback
ORDER BY rated_ms DESC;

SELECT campaign, rating, count(*) AS total
FROM companion_feedback_review
GROUP BY campaign,rating;
```

For offline review, a private authorized operator may export the view directly
to a protected local file outside any repository (never commit the export):

```bash
wrangler d1 execute companion-private-feedback --remote --json --command "SELECT * FROM companion_flagged_feedback ORDER BY rated_ms DESC" > /private/feedback-review.json
```

Use feedback as suggestions for improving the bot, not as proof of a particular
answer's factual correctness. No automatic modification of the wiki or campaign
canon, public reporting, or AI invocation occurs on a rating.

### Live setup still required

1. In the [Discord Developer Portal](https://discord.com/developers/applications),
   create a private test application. In General Information copy the Application
   ID and Public Key for the Worker configuration. Do not paste a bot token or
   an authorization token into chat, a commit, or a public README. Under
   Installation, use Guild Install only (application commands, and the least
   permissions needed); leave Message Content intent off. Brian personally
   authorizes the installation in the private test server/channel. In Discord
   Settings → Advanced, enable Developer Mode to copy the server and channel
   IDs for the allowlist, which accepts a mapping such as
   `{"<server-id>":{"<channel-id>":"Waterdeep"}}` (or `["Waterdeep","Candlekeep"]`
   for both). Keep the allowlist scoped to the intended test channel.
2. Confirm the Cloudflare account is on Workers Free. From the exact approved
   source checkout create a Worker using `companion/wrangler.example.toml` as a
   template, setting Application ID, Public Key and allowlist. Create a private
   D1 database for context (`DB`, applying `context.sql`) and another for
   feedback (`FEEDBACK_DB`, applying `feedback.sql`). Do not enable AI or
   general diagnostics on the first test. With authorized Cloudflare CLI login,
   the feedback migration is:
   ```bash
   wrangler d1 create companion-private-feedback
   wrangler d1 execute companion-private-feedback --remote --file companion/feedback.sql
   ```
   Bind the returned database ID in the real private Worker config; enable
   the 15-minute cron. Post the player notice, then set the two feedback flags
   to true and retain the default retention unless separately agreed.
3. Deploy the Worker only after the version-matched public Companion data is
   available and verified. Enter its full `/interactions` endpoint URL in the
   application General Information. The Discord verification ping must pass.
   Register the eight test-guild commands using the existing registration
   script and authorized test-guild credentials kept locally. Use the private
   application install link generated by the Developer Portal; Brian chooses
   the test server himself. Test in the one allowlisted channel only.

No live Discord bot is registered or deployed by this candidate. Publish the
version-matched approved Companion data release separately; configure the
user's private Discord test application/guild/channel and Worker as described
in the deployment checklist. Keep AI and all-question diagnostics off initially.
Create the private feedback D1 database and apply the SQL migration, publish
the notice and bind the database, then enable the two feedback flags. The
sample Wrangler config has the relevant placeholders. Register the existing
eight test-guild commands; the feedback buttons are standard Discord signed
component interactions and do not require new slash commands or history access.
Invite the application using its authorized private test-guild installation
link and test a normal answer, flag with no reason, flag with a selected reason,
Helpful, shared-answer cross-user denial, and expiry. Verify the private D1
review queue and scheduled cleanup before expanding access. Actual Discord,
Cloudflare D1 deployment, and Free Worker CPU/latency remain unverified.

## Shared renderer catalogue and paging (v6)

One catalogue is built from the actual approved public rendered HTML, not from
raw YAML or a second interpretation of the source vault. Every player-facing
note kind is included: NPC, player character, quest, event, location, item,
faction, chapter, session summary, long summary, player journal, campaign hub and
party dashboard. The current release has **332 eligible notes**, including
four scoped campaign/party dashboards, and **3,893 source-anchored views**.
The 18 DM summaries remain excluded. Real player-name columns and portrait
subtitles in the dashboards, explicit private sections and transcript/player
metadata headings are excluded from both catalogue and search projections.
The global Vault Hub remains a link/navigation page; campaign-scoped recipients
see their authorized campaign hub and party dashboard, not the other campaign.
Public narrative may still contain names authored in prose; the bot does not
infer or expose a separate player identity field.

The extractor recognizes published native tables, objective status checklists,
ordered lists, labeled card/scene/detail structures, item-state fields,
character quotes and journals, session/PC timeline renderers, campaign/party
dashboard cards, and authored narrative blocks. Section-only headings group
their child views; nested record containers are not duplicated as extra rows.
When a renderer has no structured visual equivalent, preserve the readable
published text, not a reconstructed or AI-generated fact. Graphs and artwork
remain native connection previews or published image galleries, with the
interactive website link. Discord does not execute Obsidian/HTML controls.

- `/view Laeral` (name only) lists available renderers. The optional renderer
  argument selects a view by headline or a reviewed natural-language alias.
- “Show the quest checklist for Investigate the Icewind Dale Curse” displays
  exact open/completed checklist entries. “Show the quest checklist” prompts
  for the quest and accepts a subsequent name.
- “Show Cote's relationships” offers the applicable directional relationship
  views; the player can select by number or exact heading.
- “Show NPCs renderer for last long summary”, “show key events renderer for
  session November 21”, “show recent quests”, “show party roster”, “show
  physical features of Trollskull Manor”, and “show renderers for Jarlaxle” use
  the same selector. A named latest session, dated session and current campaign
  dashboard resolve only within the authorized channel's campaign.
- Values are split into bounded, ordered portions so no middle record is
  silently dropped to fit Discord message limits. Four portions per native
  page, with exact source anchors and related public-note links where present.
  Previous/Next buttons and typed “next page”, “previous page” or “page 3”
  work within the ten-minute scoped context. Each signed button interaction
  opens its next ephemeral page for the selecting player and is bound to their
  authorized guild/channel/campaign, current release, opaque nonce and bounds.
  Other players or stale/expired selections cannot use it. Without persistent
  context D1, a Worker cold start may require reopening the renderer.
- Existing targeted questions and AI safety behavior remain unchanged. The
  new slash command requires registration in the private test guild; no
  auto-registration, data publication or live Discord deployment has happened.
  Full renderer content is stored in the verified on-demand note file, never
  in the cold catalogue. Rebuild the version-matched v6 public staging pack
  for the new view index; older packs remain usable for prior typed questions.
  The private question log treats navigation as a control event and captures
  view requests when enabled.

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
5. Test the deterministic bot in Discord first. For explicit feedback, use the separate private feedback D1 database and player notice above, not the public wiki or question log. Only then, if approved, provision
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

### Obelisk appearance (optional)

The private browser test supports independent **Icon** and **Colour palette** selectors under Appearance. All four icons and four palettes can be mixed (16 combinations), and the initial default is Archive (stacked book pages) with Monolith (graphite/lavender). Reset appearance returns to that pair without clearing chat, question logs, or the campaign. Preferences are browser-local under `obelisk.companion.appearance.v1`; nothing is written to the wiki or to the Studio app. Browsers that block storage still allow changing the appearance during the current page visit.

The actual Discord app is administered independently. Optional Worker variables:

| Variable | Values | Default |
|---|---|---|
| `COMPANION_BRAND_ICON` | `monolith`, `archive`, `waystone`, `rune` | `archive` |
| `COMPANION_BRAND_PALETTE` | `monolith`, `archive`, `waystone`, `rune` | `monolith` |

Invalid values fall back independently to the default. The palette sets generic Discord source/image/renderer embed accent colors without overriding the semantic note-type colors (NPC, faction, quest, etc.). Discord does not support changing its application avatar per question or per player: choose the matching full-mark PNG from the approved Obelisk asset bundle under `branding/<icon>/<palette>/app.png` in the Discord Developer Portal application General Information / Bot icon settings after creating the application, as appropriate. `COMPANION_BRAND_ICON` records the intended operator selection but does not upload avatars or call Discord APIs by itself. Neither setting enables AI, question logging, or new Discord access. No Discord deployment or registration is part of this candidate.
