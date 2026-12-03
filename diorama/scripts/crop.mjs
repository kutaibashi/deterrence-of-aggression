// Close crops of the built page for look-checks: the scene at a step and time, rendered at a high pixel ratio,
// clipped to a region of the 1920x1080 view; optionally zoomed in first with the mouse wheel at the region's centre.
// Usage: npx vite preview --port 8743 &
//        node scripts/crop.mjs --url http://127.0.0.1:8743/ --query "day=1&step=1&t=3000" --clip 760,500,240,160 \
//          [--scale 3] [--wheel 0] [--out shots/crop.png]

import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const flag = (name, d = null) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : d;
};
const url = flag('--url', 'http://127.0.0.1:8743/');
const query = flag('--query', '');
const [x, y, w, h] = flag('--clip', '0,0,1920,1080').split(',').map(Number);
const scale = Number(flag('--scale', '3'));
const wheel = Number(flag('--wheel', '0'));
const out = flag('--out', 'shots/crop.png');

const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
    args: ['--hide-scrollbars', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan'],
});
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: scale });
const page = await context.newPage();
page.on('pageerror', (e) => console.error(`pageerror: ${e.message}`));
await page.goto(url + (query ? `?${query}` : ''), { waitUntil: 'load' });
await page.waitForFunction(() => document.body.dataset.sceneReady === '1', null, { timeout: 60000 });
await page.waitForTimeout(1500);
if (wheel) {
    await page.mouse.move(x + w / 2, y + h / 2);
    for (let i = 0; i < Math.abs(wheel); i++) {
        await page.mouse.wheel(0, Math.sign(wheel) * 120);
        await page.waitForTimeout(60);
    }
    await page.waitForTimeout(2500);
}
await page.screenshot({ path: out, clip: { x, y, width: w, height: h } });
console.log(out);
await browser.close();
