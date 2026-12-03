import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    base: './',
    plugins: [react()],
    build: {
        rolldownOptions: {
            output: {
                // The scene's code in three chunks fetched side by side after the text: three itself, R3F with drei's
                // loaders, and the scene. The high tier's post effects are a fourth (TableScene's lazy PostFx).
                codeSplitting: {
                    includeDependenciesRecursively: false,
                    groups: [
                        { name: 'three', test: /node_modules[\\/]three[\\/]/ },
                        { name: 'r3f', test: /node_modules[\\/](@react-three[\\/](fiber|drei)|three-stdlib|its-fine|react-use-measure|zustand|suspend-react)[\\/]/ },
                    ],
                },
            },
        },
        // three's own chunk is about 770 kB minified (190 kB gzip) and cannot be split further.
        chunkSizeWarningLimit: 800,
    },
    test: { environment: 'node', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'] },
});
