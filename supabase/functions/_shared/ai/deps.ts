// Single place for third-party imports of the AI module.
// Deno (Edge Functions) resolves the `npm:` specifier natively, with no import map, like the
// `jsr:` imports used by the other functions. Vitest maps it to the repo's `zod` package
// (see the alias in vitest.config.js), so both runtimes load the same major version.
export { z } from 'npm:zod@^4.3.6'
export type { ZodType } from 'npm:zod@^4.3.6'
