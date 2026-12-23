// Author: buhongchao
// Resolve the current user's installed Codex artwork locally. No client code is run.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function avatarIndex(conversationId) {
  let choice = 0;
  for (let i = 0; i < conversationId.length; i++) {
    choice = (31 * choice + conversationId.charCodeAt(i)) % 0x7fffffff;
  }
  return choice % 28;
}

function locate() {
  if (process.platform === 'darwin') {
    const mac = '/Applications/Codex.app/Contents/Resources/webview.asar';
    if (fs.existsSync(mac)) return mac;
    return path.join(
      require('node:os').homedir(),
      'Applications/Codex.app/Contents/Resources/webview.asar'
    );
  }
  if (process.platform !== 'win32') throw Error('Unsupported desktop platform');
  const shell = path.join(
    process.env.SystemRoot || 'C:/Windows',
    'System32/WindowsPowerShell/v1.0/powershell.exe'
  );
  const install = execFileSync(
    shell,
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; (Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation',
    ],
    { encoding: 'utf8', windowsHide: true, timeout: 8500 }
  ).trim();
  if (!path.isAbsolute(install)) throw Error('Codex installation not found');
  return path.join(install, 'app', 'resources', 'webview.asar');
}

// Only read the JSON index, the palette definition and local SVGs. Never evaluate the bundle.
function readPalette(file = locate()) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    function chunk(pos, len) {
      if (
        !Number.isSafeInteger(pos) ||
        pos < 0 ||
        !Number.isSafeInteger(len) ||
        len < 1 ||
        len > 16 * 1024 * 1024 ||
        pos + len > size
      )
        throw Error('Invalid resource range');
      const b = Buffer.alloc(len);
      if (fs.readSync(fd, b, 0, len, pos) !== len) throw Error('Incomplete resource');
      return b;
    }
    const head = chunk(0, 16);
    const start = 8 + head.readUInt32LE(4);
    const assets = JSON.parse(chunk(16, head.readUInt32LE(12))).files.webview.files.assets.files;
    const read = (entry) => chunk(start + Number(entry.offset), entry.size);
    const candidates = Object.keys(assets.async.files)
      .filter((n) => n.endsWith('.js'))
      .sort((a, b) => Number(!a.startsWith('241392.')) - Number(!b.startsWith('241392.')));
    for (const name of candidates) {
      const body = read(assets.async.files[name]).toString();
      if (!body.includes('0x7fffffff') || !body.includes('dark:')) continue;
      const table = body.match(/\[(?:\{dark:[\w$]+,light:[\w$]+\},?){28}\]/);
      if (!table) continue;
      const logic = body.slice(table.index + table[0].length, table.index + table[0].length + 1400);
      if (
        !logic.includes('"codex"') ||
        !logic.includes('.charCodeAt(') ||
        !logic.includes('31*') ||
        !logic.includes('%0x7fffffff')
      )
        continue;
      const vars = new Map(
        [
          ...body
            .slice(Math.max(0, table.index - 4000), table.index)
            .matchAll(/([\w$]+)=[\w$]+\.p\+"assets\/([a-f\d]+\.svg)"/g),
        ].map((m) => [m[1], m[2]])
      );
      const names = [...table[0].matchAll(/\{dark:([\w$]+),light:([\w$]+)\}/g)].map((m) => ({
        dark: vars.get(m[1]),
        light: vars.get(m[2]),
      }));
      if (names.some((pair) => !assets[pair.dark] || !assets[pair.light])) continue;
      function image(n) {
        const b = read(assets[n]);
        if (
          b.length > 65536 ||
          !/^<svg\b/.test(b.toString()) ||
          /<script\b|<foreignObject\b|\bon\w+\s*=|\bhref\s*=/i.test(b.toString())
        )
          throw Error('Unexpected avatar format');
        return 'data:image/svg+xml;base64,' + b.toString('base64');
      }
      return { names, images: names.map((pair) => ({ dark: image(pair.dark), light: image(pair.light) })) };
    }
    throw Error('No matching desktop avatar palette');
  } finally {
    fs.closeSync(fd);
  }
}
let cached;
function getArtwork() {
  if (cached) return cached;
  try {
    cached = readPalette().images;
    return cached;
  } catch {
    cached = [];
    return cached;
  }
}
module.exports = { avatarIndex, readPalette, getArtwork };
