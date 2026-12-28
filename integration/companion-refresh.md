# Wiki publishing and Companion refresh (candidate, not enabled)

## Existing workflow

The private DnD-Campaigns workflow `.github/workflows/wiki-manual-dry-run.yml` is pinned to the earlier approved snapshot and source renderer. It only creates private validated build artifacts; no automatic publishing or cross-repo deployment permission currently exists. Preserve those exact legacy approvals, do not silently point that workflow at arbitrary main branches.

At the next approved release, pin the tested source checkpoint in the private workflow and its new approved vault/render snapshot. After rendering, optimizing and validating the *one* release directory, add the following step. It must use exactly the same reviewed output and source commit as the wiki:

```yaml
      - name: Build and verify Companion data (private dry run)
        working-directory: renderer
        shell: bash
        run: |
          set -euo pipefail
          python scripts/prepare-companion-release.py \
            --release .local/core-preview/site \
            --expected-vault-commit "$WIKI_SOURCE_SHA" \
            --output "$RUNNER_TEMP/companion-private"
      - name: Save player-facing Companion JSON as private test artifact
        uses: actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02
        with:
          name: validated-companion-player-data
          path: ${{ runner.temp }}/companion-private
          retention-days: 3
          if-no-files-found: error
```

This step does not deploy anything or request credentials. It has no transcript or vault input: it builds only the already-approved rendered public wiki, excludes DM summaries and marked hidden/private content, scrubs known metadata and evidence paths, and validates exact route IDs, image hashes, anchors, manifest/asset checksums and scoped relationship endpoints. A failure prevents the output appearing at its ready path. Private pack contains only segmented JSON (no full offline index).

## Preferred automatic refresh after Brian approves public derivative JSON

There is no way for the currently pinned private static-asset Worker to refresh its bundled data without changing the Cloudflare deployment or granting an existing pipeline a write capability. Instead, publish the player-only JSON derivative to the same public Pages release as the reviewed Wiki HTML. The original signed Discord worker already supports a strictly version-bound public HTTP loader, restricted channel scope, and feedback privacy. After a one-time manual migration to that Worker entrypoint, future wiki releases do not require Cloudflare login or redeploy for content changes; maintain the same D1 bindings and disabled AI/automatic logging, and remove the static player-data binding from the deployed config.

**This is a new distribution decision:** the site JSON is programmatically accessible to the public even though its source page content is already approved public. Do not use this mode without explicit approval. Review future wiki and Companion audiences together, especially once DM-hidden functionality is added.

Once approved, replace the dry-run-only step with:

```bash
python scripts/prepare-companion-release.py \
  --release .local/core-preview/site \
  --expected-vault-commit "$WIKI_SOURCE_SHA" \
  --output "$RUNNER_TEMP/validated-release" \
  --include-in-public-site
```

Publish only the complete validated-release directory in one Git tree/commit, using the existing authorized release method; never separately publish version.json, a manifest or a note shard. Replace (rather than overlay) the old hosting tree so removed/stale shards cannot linger. The generated manifest pins the exact bytes of version.json and the catalog/notes/buckets; no additional token or account access is required. During CDN propagation, a mismatching mixed release fails closed. If the publish fails, the old complete release remains live; if only one layer of CDN has propagated, the Companion returns unavailable instead of stale answers. Verify version hash and both campaign manifests before considering the release complete.

For the one-time worker migration use `companion/worker.mjs` (instead of `pinned-worker.mjs`); its release loader requires exact live versions and matching campaign-scoped asset hashes. Keep current existing signed interaction endpoint and bindings. Test signatures, mismatched version/manifest, changed asset checksum, disabled AI and explicit feedback. Nothing in this candidate writes to GitHub or Cloudflare.

## Scope notes

The existing legacy dry-run source pin, hardcoded source-file allowlist/count and public release packager describe an earlier vault snapshot. Update those separately when the new vault/render snapshot is approved; do not widen their scope or automatically deploy newly merged campaign data from main without the publication gate. This artifact provides the reusable post-render integration, not authorization for a new pipeline or a new public data type.
