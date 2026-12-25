import {build} from 'esbuild';
import fs from 'node:fs/promises';
await fs.mkdir('dist',{recursive:true});
await build({entryPoints:['src/main.ts'],outfile:'dist/main.js',bundle:true,platform:'node',format:'cjs',target:'es2022',external:['obsidian','sharp','electron','esbuild'],sourcemap:false});
await fs.copyFile('manifest.json','dist/manifest.json');
console.log('Compiled plugin; sharp must be packaged for the target desktop before installation. Not installed.');

