import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      // Edge Functions (Deno) import npm packages with `npm:` specifiers; map them to node_modules.
      { find: /^npm:(zod)@[^/]+$/, replacement: '$1' },
    ],
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{js,jsx,ts,tsx}', 'supabase/functions/_shared/ai/**/*.test.ts'],
  },
})
