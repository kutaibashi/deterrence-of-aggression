// Screenshots of the built page (dist/) at desktop and phone size, into shots/.
// Fails on any console error or page error, on a scene that never reports ready, and on a black canvas.
// Usage: npx vite build && node scripts/shot.mjs [--swiftshader] [--fallback] [--query "day=1&step=1"]
// --fallback: Chrome without WebGL; checks the no-WebGL page (still + text record) instead of the scene.
// Chrome: /usr/bin/google-chrome, or CHROME_PATH. The GPU path is tried first; --swiftshader forces software GL.

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode } from 'fast-png';
import { chromium } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'shots');
const args = process.argv.slice(2);
const swiftshader = args.includes('--swiftshader');
const fallback = args.includes('--fallback');
const qi = args.indexOf('--query');
const extraQuery = qi >= 0 ? args[qi + 1] : '';
/** Shots taken with --query get it in their file name, e.g. desktop-1920x1080--day1-step1.png. */
const suffix = (extraQuery ? `--${extraQuery.replace(/[=&]/g, (c) => (c === '&' ? '-' : '')).replace(/[^\w-]/g, '')}` : '') + (fallback ? '--nowebgl' : '');

const ALL_SHOTS = [
    { name: 'desktop-1920x1080', width: 1920, height: 1080, scale: 1, mobile: false, query: '' },
    { name: 'phone-390x844', width: 390, height: 844, scale: 2, mobile: true, query: '' },
    { name: 'desktop-low-1920x1080', width: 1920, height: 1080, scale: 1, mobile: false, query: 'tier=low' },
];
/** Without WebGL there is no tier to compare: desktop and phone only. */
const SHOTS = fallback ? ALL_SHOTS.filter((s) => !s.query) : ALL_SHOTS;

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

async function waitForServer(url, ms = 20000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        try {
            const r = await fetch(url);
            if (r.ok) return;
        } catch {
            /* not up yet */
        }
        await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`preview server did not answer at ${url}`);
}

/** Share of pixels brighter than near-black, and mean luma (0..255), from a PNG buffer. */
function brightness(png) {
    const img = decode(png);
    const ch = img.channels;
    let lit = 0;
    let sum = 0;
    const n = img.width * img.height;
    for (let i = 0; i < n; i++) {
        const o = i * ch;
        const l = 0.2126 * img.data[o] + 0.7152 * img.data[o + 1] + 0.0722 * img.data[o + 2];
        sum += l;
        if (l > 24) lit++;
    }
    return { lit: lit / n, mean: sum / n };
}

const port = await freePort();
const base = `http://127.0.0.1:${port}/`;
const server = spawn(join(root, 'node_modules/.bin/vite'), ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
});
let failed = false;
mkdirSync(outDir, { recursive: true });
const problems = [];

try {
    await waitForServer(base);
    const gpuArgs = fallback
        ? ['--disable-webgl', '--disable-3d-apis']
        : swiftshader
        ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan'];
    const browser = await chromium.launch({
        executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
        headless: true,
        args: ['--hide-scrollbars', ...gpuArgs],
    });
    for (const shot of SHOTS) {
        const context = await browser.newContext({
            viewport: { width: shot.width, height: shot.height },
            deviceScaleFactor: shot.scale,
            isMobile: shot.mobile,
            hasTouch: shot.mobile,
        });
        const page = await context.newPage();
        const errors = [];
        page.on('console', (m) => {
            if (m.type() === 'error') errors.push(`console: ${m.text()}`);
        });
        page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
        page.on('response', (r) => {
            if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`);
        });
        page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
        const query = [shot.query, extraQuery].filter(Boolean).join('&');
        await page.goto(base + (query ? `?${query}` : ''), { waitUntil: 'load' });
        if (fallback) {
            try {
                await page.waitForSelector('.page--fallback img[data-testid="still"]', { timeout: 20000 });
                await page.waitForFunction(() => document.querySelector('.page--fallback img').complete, null, { timeout: 20000 });
                if (await page.$('canvas')) errors.push('a canvas is mounted without WebGL');
            } catch {
                errors.push('no-WebGL page never showed the still');
            }
        } else {
            try {
                await page.waitForFunction(() => document.body.dataset.sceneReady === '1', null, { timeout: 60000 });
            } catch {
                errors.push('scene never reported ready (body[data-scene-ready])');
            }
            // The first frame is drawn from the 512 heightmap; shoot the tier's own field (2k high, 1k low).
            try {
                await page.waitForFunction(() => document.body.dataset.fieldSharp === '1', null, { timeout: 30000 });
            } catch {
                errors.push('the sharper heightmap never arrived (body[data-field-sharp])');
            }
            // On a first load the opening shot glides from the room down to the step (CameraRig): shoot where it lands,
            // once the loading picture has faded out.
            try {
                await page.waitForFunction(() => document.body.dataset.opening === 'done' && !document.querySelector('.loading-still'), null, { timeout: 30000 });
            } catch {
                errors.push('the opening shot never landed (body[data-opening]) or the loading picture never left');
            }
        }
        // Let shadows, AO and the dust settle for a moment.
        await page.waitForTimeout(1500);
        // City and base tabs: centred on their anchor, and no visible tab overlapping another.
        const tabs = await page.evaluate(() => {
            const out = { misaligned: [], overlaps: [], visible: 0, hidden: 0, pushed: 0 };
            const rects = [];
            for (const el of document.querySelectorAll('.city-tab')) {
                // Off screen or behind the camera, the overlay (TabLayer.tsx) takes the tab out of the page: nothing to check.
                if (el.offsetParent === null) continue;
                if (getComputedStyle(el).visibility === 'hidden') {
                    out.hidden++;
                    continue;
                }
                out.visible++;
                const r = el.getBoundingClientRect();
                const a = el.parentElement.getBoundingClientRect();
                // A city tab stands on its pin head; a base's tab hangs under its pad's corner (Flags.tsx). The
                // declutter may push a tab off a model (a city's up, a base's down, or sideways): data-dx / data-dy.
                const hangs = el.classList.contains('city-tab--base');
                const dx = Number(el.dataset.dx ?? 0);
                const dy = Number(el.dataset.dy ?? 0);
                if (dx || dy) out.pushed++;
                if (Math.abs((r.left + r.right) / 2 - dx - a.left) > 1.5 || (hangs ? r.top - dy < a.top - 0.5 : r.bottom - dy > a.top + 0.5)) out.misaligned.push(el.textContent);
                if (hangs ? dy < 0 : dy > 0) out.misaligned.push(`${el.textContent} (pushed the wrong way)`);
                for (const [name, q] of rects) if (r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top) out.overlaps.push(`${el.textContent}/${name}`);
                rects.push([el.textContent, r]);
            }
            return out;
        });
        if (tabs.misaligned.length) errors.push(`city tabs not centred on their pins: ${tabs.misaligned.join(', ')}`);
        if (tabs.overlaps.length) errors.push(`city tabs overlap: ${tabs.overlaps.join(', ')}`);
        const renderer = await page.evaluate(() => document.body.dataset.renderer || 'unknown');
        const washMs = await page.evaluate(() => document.body.dataset.washMs || '-');
        const washPaints = await page.evaluate(() => document.body.dataset.washPaints || '0');
        const file = join(outDir, `${shot.name}${suffix}.png`);
        const png = await page.screenshot({ path: file, fullPage: fallback });
        const b = brightness(png);
        const black = !fallback && b.lit < 0.08;
        console.log(`${shot.name}: ${file}  lit ${(b.lit * 100).toFixed(1)}%  mean ${b.mean.toFixed(1)}  tabs ${tabs.visible} shown (${tabs.pushed} pushed off models) / ${tabs.hidden} decluttered  wash paint ${washMs} ms, ${washPaints} painted incl. prewarm  renderer ${renderer}`);
        if (black) errors.push(`canvas looks black (${(b.lit * 100).toFixed(1)}% lit pixels)`);
        for (const e of errors) problems.push(`${shot.name}: ${e}`);
        await context.close();
    }
    await browser.close();
} catch (e) {
    problems.push(String(e?.stack || e));
} finally {
    server.kill();
}

if (problems.length) {
    failed = true;
    console.error(`\nFAIL\n${problems.join('\n')}`);
    writeFileSync(join(outDir, 'last-failure.txt'), problems.join('\n'));
}
process.exit(failed ? 1 : 0);
