// Author: buhongchao
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { randomUUID } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import fixtures from './fixtures.cjs';

const card = new URL('../plugins/swarm/card/', import.meta.url);
const read = (name) => readFileSync(new URL(name, card), 'utf8');

test('only the host thread selects the live public feed and the desktop reuses its session key', async (t) => {
  const db = fixtures.fixture(t);
  const [root, child, other] = [randomUUID(), randomUUID(), randomUUID()];
  db.thread(root);
  db.thread(child, { parent: root, agentPath: '/root/design', nickname: 'A' });
  db.thread(other);
  db.item(other, fixtures.post('unrelated'));
  const plugin = JSON.parse(read('../plugin.json'));
  const client = new Client({ name: 'swarm-test', version: plugin.version });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--no-warnings', fileURLToPath(new URL('host.mjs', card))],
      env: { CODEX_HOME: db.home },
    })
  );
  try {
    assert.equal(client.getServerVersion().version, plugin.version);
    const { tools } = await client.listTools();
    const show = tools.find((t) => t.name === 'show_discussion');
    assert.deepEqual(show._meta['openai/ui'].entrypoints, [{ type: 'thread' }]);
    assert.deepEqual(tools.find((t) => t.name === 'refresh_discussion')._meta.ui.visibility, ['app']);
    assert.deepEqual(tools.find((t) => t.name === 'open_agent')._meta.ui.visibility, ['app']);
    const {
      contents: [resource],
    } = await client.readResource({ uri: show._meta.ui.resourceUri });
    assert.equal(resource.mimeType, 'text/html;profile=mcp-app');
    assert.deepEqual(resource._meta['openai/ui'].availableDisplayModes, ['fullscreen']);
    assert.deepEqual(resource._meta.ui.csp, { connectDomains: [], resourceDomains: [] });
    assert(resource.text.includes('data-layout="panel"'));
    assert(!resource.text.includes('id="agent-detail"'));
    assert(!resource.text.includes('id="agent-items"'));
    assert(!resource.text.includes('Synthetic post'));
    const call = (threadId, name = 'show_discussion', args = {}) =>
      client.callTool({ name, arguments: args, _meta: { threadId } });
    const unbound = await call(undefined, show.name, { threadId: other });
    assert(!JSON.stringify(unbound).includes('unrelated'));
    assert.equal((await call('invalid')).structuredContent.state, 'unbound');
    const before = await call(root);
    assert.equal(before.structuredContent.state, 'empty');
    db.item(root, fixtures.post('first'));
    db.item(
      child,
      fixtures.post(
        'reply',
        { channel_name: undefined, thread_id: 'first' },
        { thread_id: 'first', author: '/root/design' }
      )
    );
    const after = await call(root, 'refresh_discussion'),
      reopened = await call(root);
    assert.deepEqual(
      after._meta.discussion.posts.map((p) => p.id),
      ['first', 'reply']
    );
    assert.equal(after._meta.discussion.posts[1].agent.nickname, 'A');
    assert.equal(after.structuredContent.count, 2);
    assert(!JSON.stringify(after.structuredContent).includes('Synthetic post'));
    assert(!JSON.stringify(after).includes('unrelated'));
    const key = 'openai/widgetSessionId';
    assert.equal(after._meta.discussion.posts.find(p => p.id === 'reply').agent.threadId, child);
    db.item(child, {type: 'agentMessage', phase: 'final_answer', text: 'Agent visible result'}, 'agentMessage');
    db.item(other, {type: 'agentMessage', phase: 'final_answer', text: 'unrelated result'}, 'agentMessage');
    const args = { postId: 'reply', agentId: child, click: 'a'.repeat(32) };
    const withoutClick = await call(root, 'open_agent', { postId: 'reply', agentId: child });
    assert.equal(withoutClick.isError, true);
    // A second, non-posting agent with the same label blocks native invocation.
    db.thread(randomUUID(), { parent: root, agentPath: '/root/another/design' });
    const collision = await call(root, 'open_agent', args);
    assert.deepEqual(collision.structuredContent, {state: 'ambiguous'});
    assert.deepEqual(collision._meta.agentView, {state: 'ambiguous'});
    assert.deepEqual(collision.content, []);
    for (const [id, a] of [
      [root, {...args, agentId: other}], [other, args], [undefined, args],
      [child, args], [root, {...args, postId: 'first'}],
    ]) {
      const bad = await call(id, 'open_agent', a);
      assert(['stale','unavailable'].includes(bad.structuredContent.state));
      assert(!bad._meta.agentView.items);
      assert(!JSON.stringify(bad).includes('Agent visible result'));
    }
    assert(before._meta[key]);
    assert.equal(before._meta[key], after._meta[key]);
    assert.equal(after._meta[key], reopened._meta[key]);
    assert.notEqual(after._meta[key], (await call(other))._meta[key]);
  } finally {
    await client.close();
  }
});

test('panel displays one row per public post, switches themes and tolerates missing local artwork', () => {
  const { document } = parseHTML('<html data-layout="panel"><body>' + read('body.html') + '</body></html>');
  const window = { swarmArtwork: [{ light: 'light.svg', dark: 'dark.svg' }] };
  runInNewContext(read('card.js'), { document, window, Intl, Date });
  const post = {
    id: 'one',
    text: '<script>not markup</script>',
    author: '/root/design',
    createdAt: '2030-01-01T00:00:00Z',
    agent: { avatarIndex: 0, displayName: 'Design', nickname: 'A' },
  };
  const render = () => window.renderDiscussion({ state: 'live', posts: [post] });
  render();
  render();
  assert.equal(document.querySelectorAll('.discussion__entry').length, 1);
  assert.equal(document.querySelector('.discussion__nickname').textContent, 'A');
  assert.equal(document.querySelector('.discussion__text script'), null);
  assert.equal(document.querySelector('.discussion__glyph--light').getAttribute('src'), 'light.svg');
  assert.equal(document.querySelector('.discussion__glyph--dark').getAttribute('src'), 'dark.svg');
  post.agent.avatarIndex = 1;
  render();
  assert.equal(document.querySelector('.discussion__avatar').textContent, 'D');
  document.getElementById('discussion-toggle').click();
  assert(document.getElementById('discussion-panel').hidden);
  window.renderDiscussion({ state: 'empty', posts: [] });
  assert.equal(document.querySelectorAll('.discussion__entry').length, 0);
});
