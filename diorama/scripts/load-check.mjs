// First-screen load check (spec 5.7): Chrome over CDP with slow 4G (400 kbps down and up, 400 ms RTT) and a 4x CPU
// throttle, cold cache. Measures, per viewport: the time until the paper card is visible with its text, the time until
// the scene has drawn its first frames (body[data-scene-ready]), and the bytes moved over the wire until the network
// has been quiet for 3 s after that. Gate: card <= 10 s and transfer <= 15 MB.
//
// Usage: npx vite build && npx vite preview --port 8112 &
//        node scripts/load-check.mjs [url] [--size 1920x1080] [--query "tier=low"] [--swiftshader]
// Without --size both 1920x1080 (desktop) and 390x844 (phone, 2x, touch) are checked. The numbers are what the
// server sends: `vite preview` does not compress, so this is the worst case (a gzip/brotli host moves less).
// Chrome: /usr/bin/google-chrome, or CHROME_PATH.

import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const flag = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : null;
};
const url = args.find((a) => /^https?:\/\//.test(a)) ?? 'http://127.0.0.1:8112/';
const query = flag('--query');
const sizeArg = flag('--size');
const swiftshader = args.includes('--swiftshader');

const CARD_MAX_MS = 10_000;
const TRANSFER_MAX = 15 * 1024 * 1024;
const SCENE_TIMEOUT_MS = 240_000;
const QUIET_MS = 3000;
/** Slow 4G as the plan states it: 400 kbps each way, 400 ms round trip. */
const NETWORK = { offline: false, latency: 400, downloadThroughput: (400 * 1000) / 8, uploadThroughput: (400 * 1000) / 8 };
const CPU_RATE = 4;

const VIEWPORTS = [
    { name: 'desktop', width: 1920, height: 1080, scale: 1, mobile: false },
    { name: 'phone', width: 390, height: 844, scale: 2, mobile: true },
];
let viewports = VIEWPORTS;
if (sizeArg) {
    const [w, h] = sizeArg.split('x').map(Number);
    viewports = [VIEWPORTS.find((v) => v.width === w && v.height === h) ?? { name: sizeArg, width: w, height: h, scale: 1, mobile: w < 700 }];
}

const gpuArgs = swiftshader ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan'];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true, args: ['--hide-scrollbars', ...gpuArgs] });

const mb = (b) => (b / 1024 / 1024).toFixed(2);
const s = (ms) => (ms == null ? 'never' : `${(ms / 1000).toFixed(1)} s`);
let pass = true;

for (const vp of viewports) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale, isMobile: vp.mobile, hasTouch: vp.mobile });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', NETWORK);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });

    const requests = new Map(); // requestId -> url
    const bytes = new Map(); // url -> encoded bytes
    let total = 0;
    let pending = 0;
    let lastActivity = Date.now();
    cdp.on('Network.requestWillBeSent', (e) => {
        if (!requests.has(e.requestId)) pending++;
        requests.set(e.requestId, e.request.url);
        lastActivity = Date.now();
    });
    const done = (e, failed) => {
        if (!requests.has(e.requestId)) return;
        pending--;
        lastActivity = Date.now();
        if (failed) return;
        const u = requests.get(e.requestId);
        bytes.set(u, (bytes.get(u) ?? 0) + e.encodedDataLength);
        total += e.encodedDataLength;
    };
    cdp.on('Network.loadingFinished', (e) => done(e, false));
    cdp.on('Network.loadingFailed', (e) => done(e, true));
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    const target = url + (query ? (url.includes('?') ? '&' : '?') + query : '');
    const t0 = Date.now();
    await page.goto(target, { waitUntil: 'commit' });
    let cardMs = null;
    let sceneMs = null;
    try {
        // Visible, laid out and carrying its label text.
        await page.waitForFunction(
            () => {
                const c = document.querySelector('[data-testid="card"]');
                if (!c) return false;
                const r = c.getBoundingClientRect();
                return r.width > 0 && r.height > 0 && getComputedStyle(c).visibility !== 'hidden' && (c.textContent ?? '').trim().length > 0;
            },
            null,
            { timeout: 60_000, polling: 50 },
        );
        cardMs = Date.now() - t0;
    } catch {
        errors.push('card never became visible');
    }
    try {
        await page.waitForFunction(() => document.body.dataset.sceneReady === '1', null, { timeout: SCENE_TIMEOUT_MS, polling: 100 });
        sceneMs = Date.now() - t0;
    } catch {
        errors.push(`scene not ready within ${SCENE_TIMEOUT_MS / 1000} s`);
    }
    // Late loads (models, a sharper heightmap) count too: wait until the wire has been quiet for a while.
    const quietEnd = Date.now() + 120_000;
    while (Date.now() < quietEnd && (pending > 0 || Date.now() - lastActivity < QUIET_MS)) await page.waitForTimeout(250);
    const allMs = Date.now() - t0;
    const tier = await page.evaluate(() => document.body.dataset.tier ?? '-');

    const ok = cardMs != null && cardMs <= CARD_MAX_MS && total <= TRANSFER_MAX;
    if (!ok) pass = false;
    console.log(`\n${vp.name} ${vp.width}x${vp.height} (tier ${tier}): ${ok ? 'PASS' : 'FAIL'}`);
    console.log(`  card visible      ${s(cardMs)}   (gate <= ${CARD_MAX_MS / 1000} s)`);
    console.log(`  first frame       ${s(sceneMs)}`);
    console.log(`  network quiet     ${s(allMs)}`);
    console.log(`  transfer          ${mb(total)} MB   (gate <= ${mb(TRANSFER_MAX)} MB)`);
    const top = [...bytes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    for (const [u, b] of top) console.log(`    ${mb(b).padStart(6)} MB  ${u.replace(/^https?:\/\/[^/]+/, '')}`);
    for (const e of errors) console.log(`  ! ${e}`);
    await context.close();
}

await browser.close();
console.log(`\n${pass ? 'PASS' : 'FAIL'}`);
process.exit(pass ? 0 : 1);
