import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import tailwind from '@tailwindcss/postcss';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// The preview is one HTML file: the artifact host serves no other origin, and fonts must ride along as data: URIs.
// The site's toolchain is reused through the node_modules symlink, so this folder installs nothing of its own.
const SZ = fileURLToPath(new URL('../syrianzone/', import.meta.url));

/** Folds the built JS and CSS into index.html and deletes the asset files. */
function singleFile(): Plugin {
    let outDir = '';
    return {
        name: 'single-file',
        apply: 'build',
        configResolved(c) {
            outDir = c.build.outDir;
        },
        closeBundle() {
            const file = join(outDir, 'index.html');
            let html = readFileSync(file, 'utf8');
            const read = (p: string) => readFileSync(join(outDir, p), 'utf8');
            html = html.replace(/<script type="module" crossorigin src="\/([^"]+)"><\/script>/g, (_m, src: string) => {
                const js = read(src).replace(/<\/script/gi, '<\\/script');
                return `<script type="module">${js}</script>`;
            });
            html = html.replace(/<link rel="stylesheet" crossorigin href="\/([^"]+)">/g, (_m, href: string) => `<style>${read(href).replace(/<\/style/gi, '<\\/style')}</style>`);
            if (/src="\/assets|href="\/assets/.test(html)) throw new Error('single-file: an asset was left outside index.html');
            writeFileSync(file, html);
            rmSync(join(outDir, 'assets'), { recursive: true, force: true });
        },
    };
}

export default defineConfig({
    plugins: [react(), singleFile()],
    define: { 'process.env': {} },
    resolve: {
        alias: { '@': join(SZ, 'resources/js') },
        dedupe: ['react', 'react-dom'],
    },
    css: { postcss: { plugins: [tailwind({ base: SZ })] } },
    build: {
        assetsInlineLimit: Number.MAX_SAFE_INTEGER,
        cssCodeSplit: false,
        modulePreload: false,
        rollupOptions: { output: { inlineDynamicImports: true } },
    },
});
