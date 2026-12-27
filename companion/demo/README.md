# Private browser testing client (source only)

This is the same deterministic Companion browser client previously reviewed
by the owner, with independent icon and palette settings. It does not run
Discord or collect server-side feedback. The browser test log remains local
until the player chooses to copy it; Discord's private feedback queue is a
separate feature in the Worker.

The browser shares the actual parent `companion/` engine, conversation and
appearance modules rather than copying them. The only bundled artwork under
`branding/` consists of the approved original-source brand PNGs. The question
library consists solely of the reviewed public-snapshot test prompts.

With dependencies installed at the repository root, build an isolated private
preview using the separately generated, verified pinned public-snapshot index
(`scripts/build-demo-index.py`, then `companion/package-release.mjs`) and a new
output folder, not a Git-tracked directory:

```bash
node companion/demo/build.mjs /private/verified-layout-index /private/companion-demo-preview
```

The builder checks both exact campaign index hashes and scopes before writing.
The staged index omits DM summaries. The output includes campaign index shards
and a bundled JS asset; do **not** commit or publish it automatically.

If Playwright and Chromium are installed, the optional local test runs the
actual preview, checks all 16 appearance combinations, storage-denied and
mobile behavior, reload/reset, and verifies a real question remains unchanged:

```bash
COMPANION_DEMO_DIST=/private/companion-demo-preview node companion/demo/browser-test.mjs
```

Set `CHROMIUM_PATH` to a locally installed Chromium binary if necessary.
The appearance preference is scoped to Companion only. Default: Archive icon,
Monolith palette. Actual Discord avatar selection is managed in the Discord
Developer Portal.
