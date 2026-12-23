// Author: buhongchao
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const { BoardHistory } = require('../plugins/swarm/source.cjs');
const { avatarIndex } = require('../plugins/swarm/card/avatars.cjs');

const { post, fixture } = require('./fixtures.cjs');

test('reads just the supplied root and its verified creator-owned spawn tree', (t) => {
  const db = fixture(t);
  db.thread('current');
  db.thread('child', { parent: 'current', agentPath: '/root/child' });
  db.thread('nested', { parent: 'child', agentPath: '/root/child/nested' });
  db.thread('other-root');
  db.thread('foreign-user', { parent: 'current', user: 'different-user' });
  db.thread('foreign-account', { parent: 'current', account: 'different-account' });
  db.thread('below-foreign', { parent: 'foreign-account' });
  db.thread('unknown-owner', { parent: 'current', account: null });
  db.thread('orphan', { parent: 'missing-root' });
  db.thread('unlinked-agent', { agentPath: '/root/unlinked-agent' });
  db.thread('ambiguous', { parent: 'current' });
  db.edge('other-root', 'ambiguous');
  db.thread('cycle-a', { parent: 'cycle-b' });
  db.thread('cycle-b', { parent: 'cycle-a' });
  db.thread('no-creator', { user: '' });
  for (const id of [
    'current',
    'child',
    'nested',
    'other-root',
    'foreign-user',
    'foreign-account',
    'below-foreign',
    'unknown-owner',
    'orphan',
    'unlinked-agent',
    'ambiguous',
    'cycle-a',
    'no-creator',
  ]) {
    db.item(id, post(id));
  }

  const reader = db.reader();
  for (const id of [
    undefined,
    null,
    '',
    'missing-root',
    'foreign-user',
    'foreign-account',
    'below-foreign',
    'unknown-owner',
    'orphan',
    'unlinked-agent',
    'ambiguous',
    'cycle-a',
    'no-creator',
  ]) {
    assert.equal(reader.rootOf(id), null, String(id));
    assert.deepEqual(reader.read(id).sessions, [], String(id));
  }
  assert.deepEqual(reader.rootOf('nested'), { id: 'current' });
  assert.deepEqual(reader.read('child').sessions, []);
  const snapshot = reader.read('current');
  assert.deepEqual(
    snapshot.sessions.map((session) => session.id),
    ['current']
  );
  assert.deepEqual(
    snapshot.sessions[0].posts.map((message) => message.id),
    ['child', 'current', 'nested']
  );
  assert.deepEqual(
    reader.read('other-root').sessions[0].posts.map((message) => message.id),
    ['other-root']
  );
});

test('includes completed public board posts with a matching receipt', (t) => {
  const db = fixture(t);
  db.thread('current');
  db.item('current', post('first', { channel_name: undefined, new_channel_name: 'test-channel' }));
  const reply = post('reply', { channel_name: undefined, thread_id: 'first' }, { thread_id: 'first' });
  reply.result = { structured_content: reply.result.structuredContent };
  db.item('current', reply);
  db.item('current', post('duplicate')); // SQLite may project the same successful post twice.
  db.item('current', post('duplicate'));
  db.item('current', post('ordinary-chat'), 'agentMessage');
  db.item('current', { ...post('private'), server: 'private_agent_messages' });
  db.item('current', { ...post('private-other-tool'), tool: 'send_message' });
  db.item('current', { ...post('private-other-type'), type: 'agentMessage' });
  db.item('current', { ...post('pending'), status: 'inProgress' });
  db.item('current', { ...post('failed'), status: 'failed' });
  db.item('current', { ...post('tool-error'), error: { message: 'synthetic error' } });
  db.item('current', {
    ...post('receipt-error'),
    result: { ...post('receipt-error').result, isError: true },
  });
  db.item('current', { ...post('snake-error'), result: { ...post('snake-error').result, is_error: true } });
  db.item('current', { ...post('clipboard'), result: { content: [{ type: 'text', text: '{}' }] } });
  db.item('current', post('wrong-channel', {}, { channel_name: 'different-channel' }));
  db.item(
    'current',
    post('wrong-new-channel', { channel_name: undefined, new_channel_name: 'different-channel' })
  );
  db.item('current', post('wrong-thread', { channel_name: undefined, thread_id: 'nonmatching' }));
  db.item('current', post('multiple-destinations', { thread_id: 'multiple-destinations' }));
  db.item('current', post('wrong-author', {}, { author: '/an-unrelated-agent' }));
  db.item('current', post('invalid-time', {}, { created_at: 'invalid' }));
  db.item('current', post('blank', { text: '   ' }));
  db.item('current', '{invalid json');

  const { sessions } = db.reader().read('current');
  assert.equal(sessions[0].source, '桌面端');
  assert.deepEqual(
    sessions[0].posts.map((message) => message.id),
    ['duplicate', 'first', 'reply']
  );
});

test('associates same-name authors with the thread that actually posted', (t) => {
  const db = fixture(t);
  db.thread('current');
  db.thread('editor-1', { parent: 'current', agentPath: '/root/editor', nickname: '@Editor' });
  db.thread('nested', { parent: 'editor-1', agentPath: '/root/editor/nested' });
  db.thread('editor-2', { parent: 'nested', agentPath: '/root/editor/nested/editor', nickname: '@Editor' });
  db.item('editor-1', post('a', {}, { author: '/root/editor' }));
  db.item('editor-2', post('b', {}, { author: '/root/editor/nested/editor' }));
  const posts = db.reader().read('current').sessions[0].posts;
  assert.deepEqual(
    posts.map((message) => message.id),
    ['a', 'b']
  );
  assert.deepEqual(
    posts.map((message) => message.agent.displayName),
    ['Editor', 'Editor']
  );
  assert.deepEqual(
    posts.map((message) => message.agent.nickname),
    ['Editor', 'Editor']
  );
  assert.deepEqual(
    posts.map((message) => message.agent.avatarIndex),
    ['editor-1', 'editor-2'].map(avatarIndex)
  );
  assert.deepEqual(
    posts.map(({ agent }) => [agent.threadId, agent.canInvoke]),
    [['editor-1', false], ['editor-2', false]]
  );
});

test('revalidates a public post against the current tree before resolving its writer', (t) => {
  const db = fixture(t);
  db.thread('current');
  db.thread('child-thread', { parent: 'current', agentPath: '/root/design_check' });
  db.thread('other-root');
  db.thread('other-child', { parent: 'other-root', agentPath: '/root/design_check' });
  db.thread('foreign-child', { parent: 'current', agentPath: '/root/design_check', account: 'other' });
  db.item('current', post('discussion'));
  const reply = post('reply', { channel_name: undefined, thread_id: 'discussion' }, {
    thread_id: 'discussion',
    author: '/root/design_check',
  });
  db.item('child-thread', reply);
  db.item('child-thread', reply);
  db.item('child-thread', { ...post('pending'), status: 'inProgress' });
  db.item('foreign-child', post('foreign-post', {}, { author: '/root/design_check' }));
  db.item('other-child', post('other-post', {}, { author: '/root/design_check' }));

  const reader = db.reader();
  const [mainPost, childPost] = reader.read('current').sessions[0].posts;
  assert.equal(mainPost.agent, undefined);
  assert.equal(childPost.threadId, 'discussion');
  assert.equal(childPost.agent.threadId, 'child-thread');
  assert.equal(childPost.agent.canInvoke, true);
  assert.deepEqual(reader.resolveAgent('current', 'reply'), childPost.agent);
  assert.equal(reader.resolveAgent('child-thread', 'reply'), null);
  assert.equal(reader.resolveAgent('other-root', 'reply'), null);
  for (const id of ['discussion', 'child-thread', 'Design check', 'pending', 'foreign-post', 'other-post']) {
    assert.equal(reader.resolveAgent('current', id), null, id);
  }

  // A same-name agent counts before it has posted anything.
  db.thread('silent-child', { parent: 'current', agentPath: '/root/designcheck' });
  assert.equal(reader.resolveAgent('current', 'reply').canInvoke, false);

  db.history.prepare('DELETE FROM thread_items WHERE thread_id = ?').run('child-thread');
  assert.equal(reader.resolveAgent('current', 'reply'), null);
});

test('withholds invocation when the author path is missing, malformed, or conflicts with the receipt', (t) => {
  const db = fixture(t);
  db.thread('current');
  const cases = [
    ['missing-path', null, '/root/hidden'],
    ['missing-label', '/root/_', '/root/_'],
    ['malformed-path', '/root/review/', '/root/review/'],
    ['different-author', '/root/report', '/root/editor'],
    ['root-author', '/root/organizer', '/root'],
  ];
  for (const [id, agentPath, author] of cases) {
    db.thread(id, { parent: 'current', agentPath, nickname: id });
    db.item(id, post(`post-${id}`, {}, { author }));
  }

  const reader = db.reader();
  for (const [id] of cases) {
    const agent = reader.resolveAgent('current', `post-${id}`);
    assert.equal(agent.threadId, id);
    assert.equal(agent.canInvoke, false, id);
  }
});

test('withholds invocation for a public message ID projected under different writers', (t) => {
  const db = fixture(t);
  db.thread('current');
  db.thread('editor', { parent: 'current', agentPath: '/root/editor' });
  db.thread('reader', { parent: 'current', agentPath: '/root/reader' });
  db.item('editor', post('repeated-message', {}, { author: '/root/editor' }));
  db.item('reader', post('repeated-message', {}, { author: '/root/reader' }));

  const reader = db.reader();
  assert.equal(reader.resolveAgent('current', 'repeated-message').canInvoke, false);
});

test('refreshes after append, in-place rebuild, and removal without mutating either database', (t) => {
  const db = fixture(t);
  db.thread('current');
  const reader = db.reader();
  const empty = reader.read('current');
  db.item('current', post('message'));
  const appended = reader.read('current');
  assert.notEqual(appended.revision, empty.revision);
  assert.deepEqual(reader.read('current'), appended);

  db.history
    .prepare('UPDATE thread_items SET item_json = ? WHERE thread_id = ?')
    .run(JSON.stringify(post('message', { text: 'Rebuilt synthetic post' })), 'current');
  const rebuilt = reader.read('current');
  assert.notEqual(rebuilt.revision, appended.revision);
  assert.equal(rebuilt.sessions[0].posts[0].text, 'Rebuilt synthetic post');

  const files = ['state_5.sqlite', 'thread_history_1.sqlite'].map((name) => path.join(db.home, name));
  const afterRebuild = files.map((file) => fs.readFileSync(file));
  assert.deepEqual(reader.read('current'), rebuilt);
  assert.deepEqual(
    files.map((file) => fs.readFileSync(file)),
    afterRebuild
  );
  db.history.exec('DELETE FROM thread_items');
  assert.deepEqual(reader.read('current'), empty);
  reader.close();
  reader.close();
});

test('reports a missing or unsupported database without discovering alternate homes', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-test-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  assert.throws(() => new BoardHistory(home), /state_5\.sqlite.*CODEX_HOME/);
  new DatabaseSync(path.join(home, 'state_5.sqlite')).close();
  assert.throws(() => new BoardHistory(home), /thread_history_1\.sqlite.*CODEX_HOME/);
  new DatabaseSync(path.join(home, 'thread_history_1.sqlite')).close();
  assert.throws(() => new BoardHistory(home), /does not support this Codex database schema/);
});
