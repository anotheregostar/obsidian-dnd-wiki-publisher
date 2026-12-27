# Obelisk Wiki appearance selection

The static reading experience has **Appearance** in the top bar. Choose Icon and Colour palette independently; all four designs can use every colour family. Preview changes immediately; **Done** closes the menu. **Reset defaults** restores Archive icon + Monolith palette (graphite and lavender).

The browser remembers only this wiki's cosmetic choices under its own appearance preference key. No account, vault, server, or campaign data is changed or transmitted. If storage is disabled, selectors still work temporarily; reloading restores the default. With JavaScript unavailable, the default brand remains legible and the unavailable interactive control is hidden.

- The application ships 48 trusted PNG assets directly, not artwork from the campaign vault. The PNGs are embedded as base64 in the source bundle so both CLI and Obsidian desktop build routes can emit local files without locating another repository at runtime. Source provenance, exact swatches, dimensions and SHA256 hashes are in `OBELISK-BRANDING-SOURCE.json`.
- No external network requests or CSP weakening. Relative asset paths support `/obelisk/` GitHub Pages hosting. Native semantic callouts, note-type links, warning badges and graph edge colours remain separate from the cosmetic palette.
- Applies to the shared campaign reader and its Search, Sessions and Saved pages. The narrow structured Player/DM export remains unchanged, as does the old Quartz staging route. The older one-off pinned release packaging script is deliberately not broadened.
- Release validation and optimization admit only the exact 48 brand paths and require a complete set when appearance is enabled. Brand PNGs are preserved byte-for-byte, independently of campaign image optimization.

## Verification

```bash
npm run check
node --import tsx --test tests/*.test.ts
node --import tsx scripts/test-appearance-browser.ts
```

The browser script uses a local synthetic vault; optional `PUBLISHER_BROWSER_EXECUTABLE` points to a locally installed Chromium. `--build-only` writes the synthetic pages for manual inspection with no opening or publication of a real campaign. All 16 combinations, default, selection persistence/navigation, reset, keyboard close, desktop/mobile width, denied storage, nested deployment and semantic warning colours are covered. The exact old approved release is unchanged: this source candidate requires a separate source rebuild and review before publishing.
