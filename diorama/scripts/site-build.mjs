// Builds the board for a host site: node scripts/site-build.mjs site/<name>.json <out dir>
// The build gets a link home (VITE_HOME_URL, VITE_HOME_LABEL), the page head (src/site/head.ts: description, canonical,
// share preview) and the site's preview picture (site/<name>-og.jpg, 1200x630), and lands in <out dir>, ready to copy
// to the address in the config. The plain `npm run build` is unchanged.

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteHead } from '../src/site/head.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [configPath, outArg] = process.argv.slice(2);
if (!configPath || !outArg) {
    console.error('usage: node scripts/site-build.mjs site/<name>.json <out dir>');
    process.exit(2);
}
const site = JSON.parse(readFileSync(resolve(configPath), 'utf8'));
const out = resolve(outArg);
const og = join(dirname(resolve(configPath)), `${basename(configPath, '.json')}-og.jpg`);
if (!existsSync(og)) {
    console.error(`missing preview picture ${og} (1200x630 jpg)`);
    process.exit(1);
}

const r = spawnSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', out, '--emptyOutDir'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, VITE_HOME_URL: site.home, VITE_HOME_LABEL: site.homeLabel },
});
if (r.status !== 0) process.exit(r.status ?? 1);

const index = join(out, 'index.html');
writeFileSync(index, siteHead(readFileSync(index, 'utf8'), site));
copyFileSync(og, join(out, site.image));
console.log(`site build for ${site.url} in ${out}`);
