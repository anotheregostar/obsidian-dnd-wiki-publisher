// Trusted static brand assets; bundled in both CLI and Obsidian plugin.
import {archiveAssets} from './branding-assets-archive.js';
import {monolithAssets} from './branding-assets-monolith.js';
import {runeAssets} from './branding-assets-rune.js';
import {waystoneAssets} from './branding-assets-waystone.js';
export const brandingAssets:Readonly<Record<string,string>>={...archiveAssets,...monolithAssets,...runeAssets,...waystoneAssets};
