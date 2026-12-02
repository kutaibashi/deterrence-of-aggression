// Downloads every raw input listed in sources.manifest.json into raw/ (skips files already present).
import { readFile, writeFile, access, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const rawDir = join(here, 'raw');
const manifest = JSON.parse(await readFile(join(here, 'sources.manifest.json'), 'utf8'));
await mkdir(rawDir, { recursive: true });

for (const { file, url } of manifest) {
    const target = join(rawDir, file);
    try {
        await access(target);
        console.log(`skip  ${file}`);
        continue;
    } catch {
        // missing: download below
    }
    const res = await fetch(url, { headers: { 'User-Agent': 'war-room-pipeline/1.0' } });
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status} from ${url}`);
    await writeFile(target, Buffer.from(await res.arrayBuffer()));
    console.log(`fetch ${file}`);
}
