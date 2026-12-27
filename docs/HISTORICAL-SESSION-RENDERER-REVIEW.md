# Historical Session Summary compatibility

The native reader now accepts canonical legacy Session Summary notes that explicitly identify their exact dated Tracking owner. Long Summary, DM Summary, journals, entity pages, and the player-default-deny path are unchanged. Unbound old fixtures retain the existing compatibility path; explicit mismatches fail closed.

- Present/absent roster: literal `None` is an empty recorded absence list. Null means absence unknown, not a synthetic attendee or absence. Explicit conflicts and invalid absence lists are withheld.
- Historical scenes and highlights: an unresolved optional reference (for example, a companion without a public note) cannot erase an explicitly dated, uniquely identified recorded scene. Typed reference metadata links only to eligible published targets.
- Explicit legacy item labels, including stored legacy wikilinks with no corresponding note, remain readable as plain labels. Existing hidden, ambiguous, or wrong-type targets are not reinterpreted as literal items.
- Location descriptions, event-linked scenes and recorded player activity use their corresponding dated fields; duplicate summaries for a character are grouped with supporting accounts, rather than attributing scene attendance automatically.
- Flat and nested legacy player-journal paths link only when the source reference, dated campaign, and explicit character identity agree. Multiple candidates do not produce a link.
- Authored prose is unchanged. Historical continuity remains dependent on durable dated record identities and explicit status; partial history is disclosed instead of inferred.

## Verified using the approved source fixture

18 exact summary/Tracking pairs from the reviewed November dry-run commit c2a0b68, checked by Git blob hash. All 350 existing navigation routes match the source file paths by their published stable slug. 282 identity headers were fetched and checked against the same commit. No raw transcript was accessed.

The 17 historical pages contain 119 recorded scenes, 95 highlights and 62 player spotlights. All were retained, and every spotlight linked to its canonical player journal. The modern November reference retains exactly 10 scenes, 6 highlights, 4 spotlights and 29/9/2 historical continuity groups. The 17 candidate pages preserve all existing authored prose and heading anchors, with 13,372 local link references verified. The other 337 HTML pages, assets and runtime files are byte-identical in the release candidate, except the 17 updated search entries. 173 regression tests and TypeScript check passed.

This is an isolated review candidate, not a public deployment. Before public release, rebuild from the exact reviewed vault snapshot when the desktop is available, verify the generated route and asset manifest, and obtain approval.
