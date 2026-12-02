// Dev check: one contact sheet of every step's control snapshot (out/sheet.svg; convert with inkscape).
import { readFile, writeFile } from 'node:fs/promises';

const dir = '../syrianzone/resources/data/war-room';
const days = JSON.parse(await readFile(`${dir}/days.json`, 'utf8'));
const control = JSON.parse(await readFile(`${dir}/control.json`, 'utf8'));
const base = JSON.parse(await readFile(`${dir}/basemap.json`, 'utf8'));
const fill = { liberated: '#2f8a57', regime: '#2a3470', sdf: '#a8963c', sfa: '#4a7da8', isis: '#555', idf: '#b04a4a' };
const COLS = 8;
const W = 250;
const H = 230;
const steps = days.flatMap((d) => d.steps);
const cells = steps.map((s, i) => {
    const x = (i % COLS) * W;
    const y = Math.floor(i / COLS) * H;
    const snap = control[s.control];
    return `<g transform="translate(${x} ${y})"><g transform="scale(0.25)">
${Object.entries(snap).map(([a, d]) => (d ? `<path d="${d}" fill="${fill[a]}"/>` : '')).join('')}
<path d="${base.outline}" fill="none" stroke="#d9a43a" stroke-width="3"/>
${s.places.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${p.capture === false ? 6 : 9}" fill="${p.capture === false ? 'none' : '#fff'}" stroke="#fff" stroke-width="3"/>`).join('')}
${s.arrows.map((a) => `<path d="${a.d}" fill="none" stroke="#ffd36b" stroke-width="5"/>`).join('')}
</g><text x="6" y="222" fill="#fff" font-size="16" font-family="monospace">${s.id} ${s.time ?? ''} → ${s.control}</text></g>`;
});
const rows = Math.ceil(steps.length / COLS);
await writeFile('out/sheet.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="${COLS * W}" height="${rows * H}"><rect width="100%" height="100%" fill="#0c1129"/>${cells.join('\n')}</svg>`);
console.log(`sheet: ${steps.length} cells`);
