# Obsidian D&D Wiki Publisher
A read-only static wiki renderer for campaign notes using explicit scoped export and canonical relationship/history projections. This review branch is the code-only publisher candidate. It does not contain a campaign vault, generated website, transcripts or private fixture data.

## Development
Use Node.js 22 or later. Run `npm ci`, `npm run check`, `npm test` and `npm run build`. The exporter has an explicit private campaign-compatibility preview; it is not a general authorization to publish all vault contents. Public staging is deliberately restricted to the previously approved release. The optimized site is created in a new directory and validated before publication. The private source repository controls its manual dry-run workflow. No automatic publication or deployment credentials are enabled by this branch.
