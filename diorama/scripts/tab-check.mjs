// Repeated cold loads of the built page, checking that Damascus's name tab is in the page every time (drei's <Html>
// once lost it for good under some start-up orders: f0fb86a). On views that show the whole country (the memorial,
// ?day=13, and the opening shot's first pose) the tab must also be on show: displayed and not hidden by the declutter.
// Usage: npx vite build && node scripts/tab-check.mjs [--loads 6] [url]   (without a url it starts its own preview)
// Chrome: /usr/bin/google-chrome, or CHROME_PATH.

import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const li = args.indexOf('--loads');
const LOADS = li >= 0 ? Number(args[li + 1]) : 6;
const given = args.find((a) => /^https?:\/\//.test(a));
const NAME = 'دمشق';

const CASES = [
    { query: 'day=13&step=1', mustShow: true },
    { query: 'day=1&step=1&opening=hold', mustShow: true },
    { query: 'day=1&step=1', mustShow: false },
];
const VIEWS = [
    { name: 'desktop', width: 1920, height: 1080, scale: 1, mobile: false, query: '' },
    { name: 'phone', width: 390, height: 844, scale: 2, mobile: true, query: 'tier=low' },
];

const freePort = () =>
    new Promise((resolve, reject) => {
        const s = createServer();
        s.unref();
        s.on('error', reject);
        s.listen(0, '127.0.0.1', () => {
            const { port } = s.address();
            s.close(() => resolve(port));
        });
    });

let server = null;
let base = given;
if (!base) {
    const port = await freePort();
    base = `http://127.0.0.1:${port}/`;
    server = spawn(join(root, 'node_modules/.bin/vite'), ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1', '--bypass-lock'], { cwd: root, stdio: 'ignore' });
    const end = Date.now() + 20000;
    for (;;) {
        try {
            if ((await fetch(base)).ok) break;
        } catch {
            /* not up yet */
        }
        if (Date.now() > end) throw new Error('preview server did not answer');
        await new Promise((r) => setTimeout(r, 200));
    }
}

const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
    args: ['--hide-scrollbars', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan'],
});
const failures = [];
for (const view of VIEWS)
    for (const c of CASES) {
        const results = [];
        for (let i = 0; i < LOADS; i++) {
            // A fresh context each time: a cold cache, so the downloads (and the scene's start-up order) vary.
            const context = await browser.newContext({ viewport: { width: view.width, height: view.height }, deviceScaleFactor: view.scale, isMobile: view.mobile, hasTouch: view.mobile });
            const page = await context.newPage();
            await page.goto(`${base}?${[c.query, view.query].filter(Boolean).join('&')}`, { waitUntil: 'load' });
            let state;
            try {
                await page.waitForFunction(() => document.body.dataset.sceneReady === '1' && document.body.dataset.fieldSharp === '1', null, { timeout: 90000 });
                // Let the miniatures arrive (they bring the base tabs and the footprints the declutter avoids).
                await page.waitForTimeout(2500);
                state = await page.evaluate((name) => {
                    const tab = [...document.querySelectorAll('.city-tab')].find((el) => el.textContent === name);
                    if (!tab) return 'missing';
                    if (tab.parentElement.style.display === 'none') return 'off-screen';
                    return getComputedStyle(tab).visibility === 'hidden' ? 'decluttered' : 'shown';
                }, NAME);
            } catch {
                state = 'scene-not-ready';
            }
            results.push(state);
            const ok = c.mustShow ? state === 'shown' : state !== 'missing' && state !== 'scene-not-ready';
            if (!ok) failures.push(`${view.name} ?${c.query} load ${i + 1}: ${state}`);
            await context.close();
        }
        console.log(`${view.name.padEnd(8)} ?${c.query.padEnd(28)} ${results.join(' ')}`);
    }
await browser.close();
server?.kill();
if (failures.length) console.error(`\nFAIL\n${failures.join('\n')}`);
else console.log('\nPASS: Damascus\'s tab was in the page on every load, and on show wherever the whole country is in view');
process.exit(failures.length ? 1 : 0);
