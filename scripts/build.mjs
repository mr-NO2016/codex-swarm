// Author: buhongchao
import { build } from 'esbuild';
import { copyFile, readFile, writeFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const output = 'plugins/swarm';
const format = { bundle: true, minify: true, legalComments: 'inline', metafile: true, charset: 'utf8' };
const sdk = await build({
  ...format,
  entryPoints: ['src/sdk.mjs'],
  outfile: output + '/card/sdk.mjs',
  format: 'esm',
  platform: 'node',
  target: 'node22',
  banner: {
    js: 'import {createRequire as makeRequire} from "node:module"; const require=makeRequire(import.meta.url);',
  },
});
const bridge = await build({
  ...format,
  entryPoints: ['src/bridge.mjs'],
  outfile: output + '/card/bridge.bundle.js',
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
});

// Derive the notices from shipped bytes, not every package in the build toolchain.
const packages = new Set();
for (const result of [sdk, bridge]) {
  for (const file of Object.values(result.metafile.outputs)) {
    for (const [input, stats] of Object.entries(file.inputs)) {
      const match = input.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
      if (stats.bytesInOutput > 0 && match) packages.add(match[1]);
    }
  }
}
const notices = ['Third-party notices for the bundled SDK and UI bridge.'];
for (const dir of Array.from(packages).sort()) {
  const { name, version, license } = JSON.parse(await readFile(dir + '/package.json', 'utf8'));
  const files = (await readdir(dir))
    .filter((f) => /^(licen[sc]e|notice|copyright)([-.].*)?$/i.test(f))
    .sort();
  if (!files.length) throw new Error('Missing license for ' + name);
  notices.push(name + ' ' + version + ' (' + license + ')');
  for (const file of files)
    notices.push((await readFile(dir + '/' + file, 'utf8')).replace(/\r\n/g, '\n').trim());
}
await writeFile(output + '/THIRD_PARTY_NOTICES.txt', notices.join('\n\n') + '\n');
await copyFile('LICENSE', output + '/LICENSE');
console.log('Bundled the MCP server SDK and panel bridge. Notices:', packages.size);
