import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The machine this runs on is shared, so two at a time.
  test: { maxWorkers: 2, include: ['test/**/*.test.ts'], testTimeout: 60_000 },
});
