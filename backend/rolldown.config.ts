import { defineConfig } from 'rolldown';

// Production bundle: one file plus lazily loaded chunks (the API docs generator).
// No node_modules needed at runtime, and Node doesn't spend memory translating TypeScript.
export default defineConfig({
  input: 'src/server.ts',
  platform: 'node',
  output: {
    dir: 'build',
    format: 'esm',
    entryFileNames: '[name].mjs',
    chunkFileNames: 'chunks/[name]-[hash].mjs',
    cleanDir: true,
  },
});
