import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
const { build } = require('esbuild');
const { transformAngular } = require('../../packages/metro/angular-transform.cjs');
const result = await build({
  entryPoints: ['scripts/plasma/main.ts'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'safari17.4',
  minify: true,
  outfile: process.argv[2],
  metafile: true,
  nodePaths: [resolve('template/node_modules')],
  external: ['react-native', 'react-native/*', 'expo', 'expo-*', '@react-native/*'],
  define: { __DEV__: 'false', ngDevMode: 'false', 'process.env.NODE_ENV': '"production"' },
  plugins: [
    {
      name: 'angular',
      setup(api) {
        api.onLoad({ filter: /\.(ts|mjs)$/ }, ({ path }) => {
          const src = readFileSync(path, 'utf8');
          const { code } = transformAngular(src, path, { platform: 'ios', dev: false });
          return { contents: code, loader: path.endsWith('.ts') ? 'ts' : 'js' };
        });
      },
    },
  ],
});
for (const path of Object.keys(result.metafile.inputs)) {
  if (/node_modules\/(react-native|expo)\//.test(path)) throw Error(path);
}
