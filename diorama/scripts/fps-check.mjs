// Frame rate while the story plays (spec 5.7): the page in presentation mode (?present=1 plays on its own once the
// table has drawn), measured with requestAnimationFrame over 30 s after a 5 s warm-up (shader compiles, first
// washes). Two runs: the probed high tier as is, and ?tier=low with a 4x CPU throttle. Gate: >= 55 fps high,
// >= 30 fps low. Also prints the GL renderer (to show the GPU was used, not SwiftShader) and, when nvidia-smi is
// there, the GPU memory the browser holds at the end.
//
// Usage: npx vite build && npx vite preview --port 8112 &
//        node scripts/fps-check.mjs [url] [--query "day=6&step=1"] [--seconds 30] [--headed]
// Headless Chrome on the GPU (Vulkan ANGLE) by default; --headed opens a window instead. Chrome: /usr/bin/google-chrome
// or CHROME_PATH.

import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const flag = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : null;
};
const url = args.find((a) => /^https?:\/\//.test(a)) ?? 'http://127.0.0.1:8112/';
const extra = flag('--query');
const seconds = Number(flag('--seconds') ?? 30);
const headed = args.includes('--headed');

const RUNS = [
    { name: 'high', query: 'present=1', cpu: 1, min: 55 },
    { name: 'low (4x CPU)', query: 'present=1&tier=low', cpu: 4, min: 30 },
];

function gpuMemoryMiB() {
    try {
        const out = execFileSync('nvidia-smi', ['--query-compute-apps=pid,process_name,used_memory', '--format=csv,noheader,nounits'], { encoding: 'utf8' });
        const graphics = execFileSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits'], { encoding: 'utf8' });
        return { total: Number(graphics.trim().split('\n')[0]), apps: out.trim() };
    } catch {
        return null;
    }
}

const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: !headed,
    args: ['--hide-scrollbars', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
});

let pass = true;
for (const run of RUNS) {
    const memBefore = gpuMemoryMiB();
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    if (run.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: run.cpu });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const q = [run.query, extra].filter(Boolean).join('&');
    await page.goto(`${url}?${q}`, { waitUntil: 'load' });
    await page.waitForFunction(() => document.body.dataset.sceneReady === '1', null, { timeout: 180_000 });
    await page.waitForTimeout(5000);
    const r = await page.evaluate(
        (ms) =>
            new Promise((resolve) => {
                const times = [];
                let last = performance.now();
                const start = last;
                const tick = (now) => {
                    times.push(now - last);
                    last = now;
                    if (now - start < ms) requestAnimationFrame(tick);
                    else {
                        const sorted = [...times].sort((a, b) => a - b);
                        resolve({
                            frames: times.length,
                            fps: (times.length * 1000) / (now - start),
                            p95: sorted[Math.floor(sorted.length * 0.95)],
                            worst: sorted[sorted.length - 1],
                            over50: times.filter((t) => t > 50).length,
                            step: new URLSearchParams(location.search).get('day') + '/' + new URLSearchParams(location.search).get('step'),
                            tier: document.body.dataset.tier,
                            renderer: document.body.dataset.renderer,
                        });
                    }
                };
                requestAnimationFrame(tick);
            }),
        seconds * 1000,
    );
    const memAfter = gpuMemoryMiB();
    const ok = r.fps >= run.min;
    if (!ok) pass = false;
    console.log(`\n${run.name}: ${r.fps.toFixed(1)} fps over ${seconds} s (${r.frames} frames)  ${ok ? 'PASS' : 'FAIL'} (gate >= ${run.min})`);
    console.log(`  frame time p95 ${r.p95.toFixed(1)} ms, worst ${r.worst.toFixed(1)} ms, ${r.over50} frames over 50 ms; ended at day/step ${r.step}; tier ${r.tier}`);
    console.log(`  renderer ${r.renderer}`);
    if (memBefore && memAfter) console.log(`  GPU memory in use ${memBefore.total} -> ${memAfter.total} MiB (whole GPU, nvidia-smi)`);
    for (const e of errors) console.log(`  ! ${e}`);
    await context.close();
}
await browser.close();
console.log(`\n${pass ? 'PASS' : 'FAIL'}`);
process.exit(pass ? 0 : 1);
