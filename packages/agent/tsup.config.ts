import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node18',
  platform: 'node',
  clean: true,
  sourcemap: true,
  banner: { js: '#!/usr/bin/env node' },
  // Keep harness / sandbox packages external — they ship their own assets.
  external: [
    '@ai-sdk/harness',
    '@ai-sdk/harness/agent',
    '@ai-sdk/harness-claude-code',
    '@ai-sdk/harness-cursor',
    'ai-sandbox-local',
    'ai',
    '@getpixel/server',
    '@getpixel/server/dropbox',
  ],
})
