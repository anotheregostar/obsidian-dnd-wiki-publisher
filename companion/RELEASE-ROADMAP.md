# Companion release roadmap and next steps

## December 30, 2026: clearer Discord responses

- [x] Keep campaign-first clarification, player-only records, signed and per-player button context, automatic wiki index refresh, private feedback and logging, and AI disabled.
- [x] Use source-backed quest lists and objective checklists with recorded progress.
- [x] Separate directional relationship records from character profile descriptions and memberships.
- [x] Group recorded inventory by individual versus shared custody; format item abilities and properties.
- [x] Group next-session handoff steps and timeline entries; preserve long records and navigation.
- [x] Provide compact multi-field answers, attendance, aliases, faction membership and location records.
- [x] Offer meaningful typed clarification options and a signed Both button when two description choices are available.
- [x] Test the 18 reviewed questions, 22 targeted tests, 100 campaign benchmark questions and 45 variants. Existing reconstructed fixture suite: 115/139 pass, 24 pre-existing failures, no new failures (one previous encounter failure fixed). Prior baseline 92/117 pass.
- [x] Publish to existing Worker after successful dry run and verify 100% active deployment. Retain rollback. No private configuration, campaign data, logs, credentials, or DM-only notes included in this local source checkpoint.

## Next

- [ ] Brian: test the new quest, relationship, item, briefing, multiple-field and clarification answers in Discord; use Helpful or Flag for review.
- [ ] Review the next batch of meaningful player feedback and verify fixes.
- [ ] Reconcile the historic fixture/test discrepancies separately; do not mask failures.
- [ ] Keep full wiki renderer parity, campaign index release checks, and Companion source synchronised.
- [x] Brian approved public source-only checkpoint publication on December 30, 2026.

## December 30, 2026: conversational investigations (v10)

- [x] Extend contextual pronoun/possessive follow-ups using existing per-player, per-channel, per-campaign, revision-bound ten-minute context. No raw questions retained in answer context.
- [x] Join active or named quest notes to explicitly recorded NPC/PC involvement and quest givers; reverse join from named character to quest history. Recorded connections are not guarantees of assistance.
- [x] Show directional recorded relationship statuses and dated authored relationship changes; show chronological quest activity with current recorded status. Missing standalone group notes return exact public mentions as evidence only, never inferred status.
- [x] Present latest recorded interactions without inventing dialogue; preserve source links, campaign-first selection, signed pagination and private-note exclusion.
- [x] 16 new tests passed, including actual signed mocked Discord interactions, cross-campaign replay, no context leakage, and visible caveats. Existing benchmark 100/100, variations 45/45. Reconstructed suite 131/155 passed; same 24 pre-existing failures and no new failed tests. Dry run preserves production bindings and AI off.
- [x] Confirm v10 active on the existing Worker (100% rollout, v9 rollback retained).
- [ ] Brian: player-test v10 in Discord.
- [x] Brian approved v10 deployment and separate source-only branch publication on December 30, 2026.

### Next candidates
- [ ] More interactive quick actions from answer cards (timeline, related quests, images).
- [ ] Refine renderer headings, source labels and card pagination, without duplicating content.
- [ ] Expand multi-note question coverage and benchmark against novel player questions and real feedback.
- [ ] Review actual player feedback after rollout; fix genuinely incorrect answers, not just unanswered questions with no canonical evidence.
