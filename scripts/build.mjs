// Bundles the action and the pinned dApp Store CLI into dist/.
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });

// Some bundled dependencies are CommonJS and call require(), __dirname or
// __filename at runtime, which ESM output does not define.
const banner = {
  js: [
    "import { createRequire as __createRequire } from 'node:module';",
    "import { fileURLToPath as __fileURLToPath } from 'node:url';",
    "import { dirname as __pathDirname } from 'node:path';",
    'const require = __createRequire(import.meta.url);',
    'const __filename = __fileURLToPath(import.meta.url);',
    'const __dirname = __pathDirname(__filename);',
  ].join('\n'),
};

const common = {
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  banner,
  legalComments: 'none',
  logLevel: 'warning',
};

await build({
  ...common,
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
});

await build({
  ...common,
  entryPoints: ['node_modules/@solana-mobile/dapp-store-cli/bin/dapp-store.js'],
  outfile: 'dist/dapp-store-cli.js',
});
