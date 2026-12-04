// Stills of the real board for styleframes: the built diorama (served at --base) shot bare (?hud=0) with a frozen
// clock (?t=ms), so every still is exact and repeatable.
// Usage: node scripts/grab.mjs --base http://127.0.0.1:8141/ --list shots.json --out public/grabs
// shots.json: [{ "name": "d1-open", "query": "day=1&step=1&t=0", "w": 1080, "h": 1920 }]

import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire('/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/diorama/package.json');
const { chromium } = require('playwright-core');

const arg = (k, d) => {
    const i = process.argv.indexOf(k);
    return i >= 0 ? process.argv[i + 1] : d;
};
const base = arg('--base', 'http://127.0.0.1:8141/');
const list = JSON.parse(readFileSync(arg('--list'), 'utf8'));
const out = arg('--out', 'public/grabs');
const only = arg('--only', null);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
    args: ['--hide-scrollbars', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan'],
});
for (const s of list) {
    if (only && !s.name.includes(only)) continue;
    const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.scale ?? 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}?hud=0&${s.query}`, { waitUntil: 'load' });
    try {
        await page.waitForFunction(() => document.body.dataset.sceneReady === '1', null, { timeout: 60000 });
        await page.waitForFunction(() => document.body.dataset.fieldSharp === '1', null, { timeout: 30000 });
        await page.waitForFunction(() => document.body.dataset.opening === 'done' && !document.querySelector('.loading-still'), null, { timeout: 30000 });
    } catch {
        errors.push('scene not ready');
    }
    // The page's own captions and pins are the board's interface, not the film: hidden unless a shot keeps them.
    await page.addStyleTag({ content: `.stop-caption{display:none!important}${s.keepTabs ? '' : '.city-tab{visibility:hidden!important}'}` });
    await page.waitForTimeout(s.settle ?? 2500);
    const file = join(out, `${s.name}.png`);
    await page.screenshot({ path: file });
    console.log(`${file}${errors.length ? '  ! ' + errors.join('; ') : ''}`);
    await ctx.close();
}
await browser.close();
