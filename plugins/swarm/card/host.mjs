// Author: buhongchao
import {
  McpServer,
  StdioServerTransport,
  registerAppTool,
  registerAppResource,
  RESOURCE_MIME_TYPE,
  z,
} from './sdk.mjs';
import { registerJump } from './jump.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import source from '../source.cjs';
import avatars from './avatars.cjs';

const server = new McpServer({ name: 'codex_swarm', version: '0.3.0', title: 'Swarm' });
const uri = 'ui://codex-swarm/panel.html';
const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const home = process.env.CODEX_HOME || join(homedir(), '.codex');
let history;
const empty = (state) => ({ state, posts: [], revision: state });

function snapshot(id) {
  if (!id) return empty('unbound');
  try {
    history ??= new source.BoardHistory(home);
    const root = history.rootOf(id);
    if (!root) return empty('empty');
    const { revision, sessions } = history.read(root.id);
    const posts = sessions.find((s) => s.id === root.id)?.posts || [];
    if (!posts.length) return empty('empty');
    // Bound host payloads. Prefer complete, recent messages and flag shortened text.
    let remaining = 96 * 1024,
      start = posts.length;
    const shown = [];
    while (start > 0 && shown.length < 120) {
      const p = posts[start - 1];
      const bytes = Buffer.byteLength(JSON.stringify(p));
      if (bytes > remaining) {
        if (!shown.length) {
          shown.push({
            ...p,
            text: Array.from(p.text).slice(0, 12000).join('') + '…（长帖已截断）',
            truncated: true,
          });
          --start;
        }
        break;
      }
      remaining -= bytes;
      shown.push(p);
      --start;
    }
    return { state: 'live', revision, posts: shown.reverse(), hasMore: start > 0 };
  } catch {
    try {
      history?.close();
    } catch {}
    history = null;
    return empty('offline');
  }
}
function send(_, ctx) {
  // Only trust the thread supplied by the host, never a model argument.
  const id = ctx?._meta?.threadId;
  const thread =
    typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
      ? id.toLowerCase()
      : null;
  const data = snapshot(thread);
  const brief = {
    state: data.state,
    count: data.posts.length,
    revision: data.revision,
    hasMore: Boolean(data.hasMore),
  };
  const message = {
    unbound: '宿主未提供会话编号。',
    empty: '当前聊天暂无公开讨论。',
    offline: '暂时无法读取本地讨论。',
    live: '当前讨论已加载 ' + brief.count + ' 条公开留言。',
  }[data.state];
  const meta = { discussion: data };
  // Group subsequent calls for this conversation in the same desktop app session.
  if (thread)
    meta['openai/widgetSessionId'] =
      'swarm-' +
      createHash('sha256')
        .update('swarm-panel:' + thread)
        .digest('hex')
        .slice(0, 32);
  return { content: [{ type: 'text', text: message }], structuredContent: brief, _meta: meta };
}
registerAppTool(
  server,
  'show_discussion',
  {
    title: 'Swarm',
    description:
      'Open the live Swarm board for this conversation. Users can click a public post’s author to view that subagent. Reuse the open panel as new posts arrive. Do not call again to refresh.',
    inputSchema: {},
    annotations,
    _meta: {
      ui: { resourceUri: uri },
      'openai/ui': { entrypoints: [{ type: 'thread' }] },
      'openai/toolInvocation/invoking': '正在读取公开讨论',
      'openai/toolInvocation/invoked': 'Swarm',
    },
  },
  send
);
registerAppTool(
  server,
  'refresh_discussion',
  {
    title: '刷新 Swarm',
    description: 'Refresh this card with confirmed public posts in the current thread only.',
    inputSchema: {},
    annotations,
    _meta: { ui: { visibility: ['app'] } },
  },
  send
);
registerJump(server, registerAppTool, z, home, () => (history ??= new source.BoardHistory(home)));
async function panelResource(resource) {
  const artwork = 'window.swarmArtwork=' + JSON.stringify(avatars.getArtwork());
  const scripts = [artwork, read('card.js'), read('bridge.bundle.js')]
    .map((s) => s.replace(/<\/script/gi, '<\\/script'))
    .join('\n;\n');
  const text =
    '<!doctype html><html lang="zh-CN" data-layout="panel"><head><meta charset="utf-8"><meta name="author" content="buhongchao"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Swarm</title><style>' +
    read('card.css') +
    '</style></head><body>' +
    read('body.html') +
    '<script>' +
    scripts +
    '</script></body></html>';
  return {
    contents: [
      {
        uri: resource.href,
        mimeType: RESOURCE_MIME_TYPE,
        text,
        _meta: {
          ui: { prefersBorder: false, csp: { connectDomains: [], resourceDomains: [] } },
          'openai/ui': { availableDisplayModes: ['fullscreen'], preferredDisplayMode: 'fullscreen' },
          'openai/widgetDescription': '在当前聊天的侧面板中实时显示子代理的公开留言。',
        },
      },
    ],
  };
}
// Codex desktop maps the MCP fullscreen mode to its thread side panel.
registerAppResource(server, 'Swarm', uri, { mimeType: RESOURCE_MIME_TYPE }, panelResource);
await server.connect(new StdioServerTransport());
