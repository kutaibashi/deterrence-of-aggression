// Dev check: renders the basemap plus control areas for one module revision to an SVG (convert with inkscape).
import { readFile, writeFile } from 'node:fs/promises';
import { parseModule } from './lib/parseModule.mjs';
import { controlAreas } from './lib/control.mjs';
import { makeProjection, toPath } from './lib/project.mjs';

const [rev = 'baseline', outFile = 'out/check.svg'] = process.argv.slice(2);
const adm0 = JSON.parse(await readFile('raw/syria-adm0.geojson', 'utf8'));
const base = JSON.parse(await readFile('out/basemap.json', 'utf8'));
const pts = parseModule(await readFile(`raw/module-${rev}.lua`, 'utf8'));
const proj = makeProjection(adm0);
const areas = controlAreas(pts, adm0);
const fill = { liberated: '#2f8a57', regime: '#1b2350', sdf: '#8a7d3c', sfa: '#4a7da8', isis: '#555', idf: '#888' };
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${base.viewBox}" width="1000" height="860">
<rect width="1000" height="860" fill="#0c1129"/>
${Object.entries(areas).map(([a, mp]) => `<path d="${toPath(mp, proj)}" fill="${fill[a]}"/>`).join('\n')}
<path d="${base.governorates}" fill="none" stroke="#fff" stroke-opacity=".15" stroke-width="1"/>
<path d="${base.outline}" fill="none" stroke="#d9a43a" stroke-width="2"/>
<path d="${base.euphrates}" fill="none" stroke="#6fa8dc" stroke-width="2"/>
${base.highways.map((h) => `<path d="${h.d}" fill="none" stroke="#d9a43a" stroke-dasharray="6 4" stroke-width="1.5"/>`).join('')}
${base.cities.map((c) => `<circle cx="${c.x}" cy="${c.y}" r="${6 - c.rank}" fill="#fff"/><text x="${c.x - 8}" y="${c.y + 5}" font-size="${22 - c.rank * 3}" fill="#fff" text-anchor="end" font-family="IBM Plex Sans Arabic, sans-serif">${c.nameAr}</text>`).join('')}
<text x="980" y="40" fill="#fff" font-size="26" text-anchor="end">${rev}</text>
</svg>`;
await writeFile(outFile, svg);
