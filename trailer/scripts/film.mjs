// Films the live board frame by frame: one page load per shot (frozen clock, ?t=), then the clock is stepped with the
// board's capture event (diorama/src/playback/captureClock.ts) and each frame is screenshotted. Exact and repeatable.
// Usage: node scripts/film.mjs --base http://127.0.0.1:8141/ --list scripts/board-shots.json [--only name] [--preview]
// A shot: { "name": "r3-d1s2", "query": "day=1&step=2", "t0": 0, "t1": 2600, "frames": 40, "w": 2160, "h": 2160,
//           "hud": false, "scale": 1 }   → public/board/<name>/0001.png …
// --preview: only the first, middle and last frame of each shot, into public/board/_preview/.
// "actions" (optional) run after the frames, in order: {"click": sel} {"tap": [x, y]} (CSS px) {"type": [sel, text]}
// (hud:false also hides .hud by CSS: the board's own ?hud=0 leaves the phone layout's panels showing)
// {"press": key} {"wait": ms} {"t": ms} (step the clock) {"snap": name} (→ <name>.png beside the frames).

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
const only = arg('--only', null);
const preview = process.argv.includes('--preview');

const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
    args: ['--hide-scrollbars', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan'],
});
const pad = (n) => String(n).padStart(4, '0');

for (const s of list) {
    if (only && !s.name.includes(only)) continue;
    const out = preview ? join('public/board/_preview') : join('public/board', s.name);
    mkdirSync(out, { recursive: true });
    const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.scale ?? 1, isMobile: !!s.mobile, hasTouch: !!s.mobile });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}?${s.hud ? '' : 'hud=0&'}t=${s.t0}&${s.query}`, { waitUntil: 'load' });
    try {
        await page.waitForFunction(() => document.body.dataset.sceneReady === '1', null, { timeout: 60000 });
        await page.waitForFunction(() => document.body.dataset.fieldSharp === '1', null, { timeout: 30000 });
        await page.waitForFunction(() => document.body.dataset.opening === 'done' && !document.querySelector('.loading-still'), null, { timeout: 30000 });
    } catch {
        errors.push('scene not ready');
    }
    await page.addStyleTag({ content: `.stop-caption{display:none!important}${s.keepTabs ? '' : '.city-tab{visibility:hidden!important}'}${s.hud ? '' : '.hud{display:none!important}'}` });
    await page.waitForTimeout(2500);
    const n = s.frames;
    const picks = preview ? [0, Math.floor((n - 1) / 2), n - 1] : [...Array(n).keys()];
    for (const i of picks) {
        const t = Math.round(s.t0 + ((s.t1 - s.t0) * i) / Math.max(n - 1, 1));
        await page.evaluate((ms) => window.dispatchEvent(new CustomEvent('diorama:t', { detail: ms })), t);
        // Two frames for React and the scene to draw at the new time, plus a moment for the wash to repaint.
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
        await page.screenshot({ path: join(out, preview ? `${s.name}-${pad(i + 1)}.png` : `${pad(i + 1)}.png`) });
    }
    for (const a of s.actions ?? []) {
        if (a.click) await page.click(a.click);
        else if (a.tap) await page.mouse.click(a.tap[0], a.tap[1]);
        else if (a.type) await page.locator(a.type[0]).pressSequentially(a.type[1], { delay: 90 });
        else if (a.press) await page.keyboard.press(a.press);
        else if (a.wait) await page.waitForTimeout(a.wait);
        else if (a.t !== undefined) {
            await page.evaluate((ms) => window.dispatchEvent(new CustomEvent('diorama:t', { detail: ms })), a.t);
            await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
        } else if (a.snap) await page.screenshot({ path: join(out, `${a.snap}.png`) });
    }
    console.log(`${s.name}: ${picks.length} frames${errors.length ? '  ! ' + errors.join('; ') : ''}`);
    await ctx.close();
}
await browser.close();
