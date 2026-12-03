import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    base: './',
    plugins: [react()],
    build: {
        rolldownOptions: {
            output: {
                // The scene's code in two chunks fetched side by side after the text: three itself (no dependencies of
                // its own), then R3F, drei's loaders and the scene. The high tier's post effects are a third
                // (TableScene's lazy PostFx). Grouping R3F too pulls react-dom out of the page shell, and grouping it
                // without its dependencies breaks the chunks' start-up order: leave it with the scene.
                codeSplitting: {
                    groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }],
                },
            },
        },
        // three's own chunk is about 770 kB minified (190 kB gzip) and cannot be split further.
        chunkSizeWarningLimit: 800,
    },
    test: { environment: 'node', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'] },
});
