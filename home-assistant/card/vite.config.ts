import { defineConfig } from 'vite';

// Builds one self-contained ES module that the integration serves to the Home Assistant frontend.
export default defineConfig({
  build: {
    lib: { entry: 'src/questlog-card.ts', formats: ['es'], fileName: () => 'questlog-card.js' },
    outDir: '../../custom_components/questlog/frontend',
    emptyOutDir: false,
    minify: true,
    target: 'es2022',
  },
});
