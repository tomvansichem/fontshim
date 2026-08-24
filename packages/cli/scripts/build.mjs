import * as esbuild from 'esbuild';
import { chmodSync, rmSync } from 'fs';

// Wipe stale output before every build so a leftover file from a previous
// build tool (or a previous entry point) can never ship in the tarball.
rmSync('dist', { recursive: true, force: true });

// @fontshim/shared has no build of its own (packages/web consumes it as raw
// TypeScript too) so it is not marked external: esbuild inlines its source
// straight into this bundle, which is what lets the published CLI tarball
// skip depending on a separate @fontshim/shared package entirely.
const externalDependencies = [
  '@capsizecss/core',
  '@capsizecss/metrics',
  '@capsizecss/unpack',
  '@clack/prompts',
  'commander',
  'css-tree',
  'fontkit',
  'picocolors',
  'wawoff2',
];

await esbuild.build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  banner: { js: '#!/usr/bin/env node' },
  external: externalDependencies,
  logLevel: 'info',
});

chmodSync('dist/index.js', 0o755);
