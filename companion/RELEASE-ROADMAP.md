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
- [ ] Confirm before pushing this source-only checkpoint to the public publisher repository.
