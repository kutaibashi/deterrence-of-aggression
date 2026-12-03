// The loading pictures (App.tsx .loading-still): the table as the opening shot first frames it, shot from the built
// page held on that pose (?opening=hold, interface hidden), one for wide screens (high tier, 1600x900) and one for
// portrait phones (low tier, as phones draw it, 390x844 at 1.5x), saved as WebP into public/.
// Usage: npx vite build && node scripts/still.mjs [--quality 80]   (then build again so dist/ carries them)
// Chrome: /usr/bin/google-chrome, or CHROME_PATH.

import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { chromium } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const qi = args.indexOf('--quality');
const quality = qi >= 0 ? Number(args[qi + 1]) : 80;

const STILLS = [
    { file: 'still-open-desktop.webp', width: 1600, height: 900, scale: 1, mobile: false, query: 'tier=high', max: 160 * 1024 },
    { file: 'still-open-phone.webp', width: 390, height: 844, scale: 1.5, mobile: true, query: 'tier=low', max: 120 * 1024 },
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

const port = await freePort();
const base = `http://127.0.0.1:${port}/`;
const server = spawn(join(root, 'node_modules/.bin/vite'), ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1', '--bypass-lock'], { cwd: root, stdio: 'ignore' });
let failed = false;
try {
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
    const browser = await chromium.launch({
        executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
        headless: true,
        args: ['--hide-scrollbars', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan'],
    });
    for (const s of STILLS) {
        const context = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.scale, isMobile: s.mobile, hasTouch: s.mobile });
        const page = await context.newPage();
        await page.goto(`${base}?day=1&step=1&hud=0&opening=hold&${s.query}`, { waitUntil: 'load' });
        // ?hud=0 hides the interface, but the phone layout's grid rule wins over it: hide it outright. The name tabs stay
        // out of the picture too: the live ones (at this screen's size) fade in with the canvas, with no doubles.
        await page.addStyleTag({ content: '.hud, .tab-layer { display: none !important; }' });
        await page.waitForFunction(() => document.body.dataset.sceneReady === '1' && document.body.dataset.fieldSharp === '1' && !!document.body.dataset.room, null, { timeout: 90000 });
        // The miniatures, the loading picture's own fade and the baked shadows settle.
        await page.waitForFunction(() => !document.querySelector('.loading-still'), null, { timeout: 20000 });
        await page.waitForTimeout(3000);
        const png = await page.screenshot();
        const img = await loadImage(png);
        const c = createCanvas(img.width, img.height);
        c.getContext('2d').drawImage(img, 0, 0);
        const webp = await c.encode('webp', quality);
        writeFileSync(join(root, 'public', s.file), webp);
        const ok = webp.length <= s.max;
        if (!ok) failed = true;
        console.log(`${s.file}: ${img.width}x${img.height}, ${(webp.length / 1024).toFixed(1)} KB${ok ? '' : ` (over ${s.max / 1024} KB)`}`);
        await context.close();
    }
    await browser.close();
} catch (e) {
    failed = true;
    console.error(e);
} finally {
    server.kill();
}
process.exit(failed ? 1 : 0);
