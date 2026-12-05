import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * The table's first frame needs three (190 KB gzip), R3F and the scene's code, which the page shell would only ask
 * for once it has run: on slow 4G the line then sits half idle while the shell loads. This asks for them from the
 * start (modulepreload, after the shell and the fonts in the queue), unless the address is the text page (?text=1),
 * which never draws the table. Build only: the chunk names are known once the bundle is written.
 */
function preloadScene(): Plugin {
    return {
        name: 'diorama-preload-scene',
        apply: 'build',
        transformIndexHtml: {
            order: 'post',
            handler(html, ctx) {
                const bundle = ctx.bundle;
                if (!bundle) return html;
                const chunks = Object.values(bundle).filter((c) => c.type === 'chunk');
                const entry = chunks.find((c) => c.isEntry);
                const scene = chunks.find((c) => c.facadeModuleId?.endsWith('/scene/TableScene.tsx'));
                const data = chunks.find((c) => c.facadeModuleId?.endsWith('/data/loadScene.ts'));
                if (!entry || !scene) return html;
                const shell = new Set([entry.fileName, ...entry.imports]);
                const files = new Set<string>();
                const walk = (name: string) => {
                    if (files.has(name) || shell.has(name)) return;
                    files.add(name);
                    const c = bundle[name];
                    if (c?.type === 'chunk') c.imports.forEach(walk);
                };
                walk(scene.fileName);
                if (data) walk(data.fileName);
                // three first: it is the largest and the last to arrive.
                const list = [...files].filter((f) => /three/.test(f)).map((f) => `./${f}`);
                const script = `<script>/[?&]text=1(&|$)/.test(location.search)||${JSON.stringify(list)}.forEach(function(h){var l=document.createElement('link');l.rel='modulepreload';l.crossOrigin='';l.href=h;document.head.appendChild(l)})</script>`;
                return html.replace('</head>', `    ${script}\n  </head>`);
            },
        },
    };
}

export default defineConfig({
    base: './',
    plugins: [react(), preloadScene()],
    build: {
        rolldownOptions: {
            output: {
                // The scene's code in two chunks fetched side by side after the text: three itself (no dependencies of
                // its own), then R3F, drei's loaders and the scene. The high tier's post effects are a third
                // (TableScene's lazy PostFx). Grouping R3F too pulls react-dom out of the page shell, and grouping it
                // without its dependencies breaks the chunks' start-up order: leave it with the scene.
                // three's own GLTFLoader and meshopt decoder (the detailed landmarks, detailGltf.ts) stay out of it:
                // they load in their own chunk on the first approach to a landmark, never with the first view.
                codeSplitting: {
                    groups: [{ name: 'three', test: /node_modules[\\/]three[\\/](?!examples[\\/]jsm[\\/](loaders[\\/]GLTFLoader|libs[\\/]meshopt_decoder))/ }],
                },
            },
        },
        // three's own chunk is about 770 kB minified (190 kB gzip) and cannot be split further.
        chunkSizeWarningLimit: 800,
    },
    test: { environment: 'node', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'] },
});
