import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['shared/**/*.test.ts', 'server/**/*.test.ts', 'app/**/*.test.ts'],
    environment: 'node',
    // Integration tests share the local Supabase DB — run files sequentially
    // to avoid FK violations from concurrent clearTables calls.
    fileParallelism: false,
  },
})
