// Author: buhongchao
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const { readActivity } = require('../plugins/swarm/card/activity.cjs');
const { fixture, post } = require('./fixtures.cjs');

const AGENT = '01928d62-9b5a-7000-8000-000000000001';
const OTHER = '01928d62-9b5a-7000-8000-000000000002';
const agentMessage = (phase, text, extra = {}) => ({ type: 'agentMessage', phase, text, ...extra });

test('reads visible messages and categorized tool statuses from exactly one thread', (t) => {
  const db = fixture(t);
  const update = '中文进展😀\n第二行\u0000仍然保留';
  db.item(OTHER, agentMessage('final_answer', 'Other thread'), 'agentMessage');
  db.item(AGENT, agentMessage('commentary', update, { delivery: null, moderation: null }), 'agentMessage');
  for (const message of [
    agentMessage('final_answer', 'Internal delivery', { delivery: 'internal' }),
    agentMessage('commentary', 'Blocked text', { moderation: { blocked: true } }),
    agentMessage('commentary', 'Unknown delivery', { delivery: false }),
    agentMessage('internal', 'Internal phase'),
    agentMessage(undefined, 'Missing phase'),
    agentMessage('commentary', { text: 'Nested text' }),
    agentMessage('commentary', '\r\n\t'),
    { type: 'userMessage', phase: 'commentary', text: 'Mismatched field' },
    '{corrupt',
  ]) db.item(AGENT, message, 'agentMessage');
  db.item(AGENT, { type: 'reasoning', text: 'Private reasoning' }, 'reasoning');
  db.item(AGENT, { type: 'collabAgentToolCall', prompt: 'Private agent prompt' }, 'collabAgentToolCall');
  db.item(AGENT, {
    type: 'mcpToolCall', server: 'private_agent_messages', tool: 'read', status: 'completed',
  });
  db.item(AGENT, {
    type: 'dynamicToolCall', tool: 'mcp__collaboration__send_message', text: 'Private message',
  }, 'dynamicToolCall');
  for (const [type, status] of [
    ['commandExecution', 'completed'],
    ['webSearch', undefined],
    ['fileChange', 'failed'],
    ['mcpToolCall', 'unexpected status'],
    ['dynamicToolCall', 'inProgress'],
  ]) db.item(AGENT, {
    type, status, command: 'SECRET_CMD', query: 'SECRET_QUERY', path: 'SECRET_PATH',
    server: 'SECRET_SERVER', tool: 'SECRET_TOOL', arguments: { key: 'SECRET_ARGUMENT' },
    output: 'SECRET_OUT', result: { text: 'SECRET_RESULT' }, error: 'SECRET_ERROR',
  }, type);
  db.item(AGENT, agentMessage('final_answer', '完整结论'), 'agentMessage');

  const result = readActivity(db.home, AGENT.toUpperCase());
  assert.equal(result.nextBefore, null);
  assert.deepEqual(result.items.map(({ kind, text }) => [kind, text]), [
    ['update', update],
    ['tool', '命令执行 · 已完成'],
    ['tool', '网页搜索 · 已记录'],
    ['tool', '文件改动 · 失败'],
    ['tool', 'MCP 工具 · 已记录'],
    ['tool', '动态工具 · 进行中'],
    ['answer', '完整结论'],
  ]);
  for (const item of result.items) {
    assert.deepEqual(Object.keys(item).sort(), ['id', 'kind', 'text']);
    assert.match(item.id, /^\d+$/);
  }
});

test('reads board text only for public posts with a matching success receipt', (t) => {
  const db = fixture(t);
  const author = '/root/collector';
  db.item(AGENT, post('topic', { text: '公开主题' }, { author }));
  const reply = post('reply', {
    text: '公开回复', channel_name: undefined, thread_id: 'topic',
  }, { author, thread_id: 'topic' });
  reply.result = { structured_content: reply.result.structuredContent };
  db.item(AGENT, reply);
  const failed = post('failed');
  db.item(AGENT, { ...failed, status: 'failed' });
  db.item(AGENT, { ...failed, result: { ...failed.result, isError: true } });
  db.item(AGENT, { ...failed, result: { content: [{ text: 'Synthetic unstructured result' }] } });
  db.item(AGENT, post('wrong-channel', {}, { channel_name: 'other' }));
  db.item(AGENT, post('wrong-author', {}, { author: '/unrelated' }));
  db.item(AGENT, { ...failed, tool: 'read_thread' });
  db.item(OTHER, post('foreign'));

  const result = readActivity(db.home, AGENT);
  assert.deepEqual(result.items.filter(({ kind }) => kind === 'post').map(({ text }) => text), [
    '公开主题',
    '公开回复',
  ]);
  assert.doesNotMatch(JSON.stringify(result), /Synthetic|wrong-channel|wrong-author|foreign|test-channel|collector/);
});

test('pages newest first with exclusive ordinal cursors and preserves long UTF-8 text', (t) => {
  const db = fixture(t);
  const expected = [];
  for (let i = 1; i <= 11; i++) {
    db.item(AGENT, { type: 'reasoning' }, 'reasoning');
    db.item(OTHER, agentMessage('final_answer', 'Other thread between ordinals'), 'agentMessage');
    const body = `段落 ${i}\n` + '汉😀"\n'.repeat(1300);
    db.item(AGENT, agentMessage('final_answer', body), 'agentMessage');
    expected.push({ id: String(i * 3), kind: 'answer', text: body });
  }

  const pages = [];
  let cursor = null;
  do {
    const result = readActivity(db.home, AGENT, cursor);
    assert.ok(result.items.length > 0);
    assert.ok(Buffer.byteLength(JSON.stringify(result)) <= 60 * 1024);
    if (result.nextBefore !== null) {
      assert.equal(result.nextBefore, Number(result.items[0].id));
      if (cursor !== null) assert.ok(result.nextBefore < cursor);
    }
    pages.push(result.items);
    cursor = result.nextBefore;
  } while (cursor !== null);
  assert.ok(pages.length > 1);
  assert.deepEqual(pages[0].at(-1), expected.at(-1));
  assert.deepEqual(pages.reverse().flat(), expected);
  assert.deepEqual(readActivity(db.home, AGENT, 0), { items: [], nextBefore: null });
});

test('keeps a large entry intact in its own page and flags an exceptional oversize entry', (t) => {
  const db = fixture(t);
  const large = '全文内容'.repeat(4750);
  db.item(AGENT, agentMessage('commentary', '较早的进展'), 'agentMessage');
  db.item(AGENT, agentMessage('final_answer', large), 'agentMessage');
  db.item(AGENT, agentMessage('final_answer', 'over-limit text '.repeat(5000)), 'agentMessage');

  const latest = readActivity(db.home, AGENT);
  assert.equal(latest.nextBefore, 3);
  assert.deepEqual(latest.items, [
    { id: '3', kind: 'answer', text: '此条正文超出侧栏的单条显示上限（约 60 KiB）。' },
  ]);
  const previous = readActivity(db.home, AGENT, latest.nextBefore);
  assert.deepEqual(previous, { items: [{ id: '2', kind: 'answer', text: large }], nextBefore: 2 });
  assert.deepEqual(readActivity(db.home, AGENT, previous.nextBefore), {
    items: [{ id: '1', kind: 'update', text: '较早的进展' }],
    nextBefore: null,
  });
});

test('validates identifiers and cursors without creating or changing either projection', (t) => {
  const db = fixture(t);
  db.item(AGENT, agentMessage('final_answer', 'Synthetic answer'), 'agentMessage');
  const files = ['state_5.sqlite', 'thread_history_1.sqlite'].map((name) => path.join(db.home, name));
  const original = files.map((file) => fs.readFileSync(file));
  for (const id of [null, '', 'arbitrary-thread', `${AGENT}\n`, `' OR 1=1 --`]) {
    assert.throws(() => readActivity(db.home, id), /valid agent thread UUID/);
  }
  for (const cursor of ['2', 2.5, -1, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => readActivity(db.home, AGENT, cursor), /activity ordinal/);
  }
  assert.equal(readActivity(db.home, AGENT).items.length, 1);
  assert.deepEqual(files.map((file) => fs.readFileSync(file)), original);
});

test('reports unavailable or incompatible history projections as errors', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-activity-test-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const filename = path.join(home, 'thread_history_1.sqlite');

  assert.throws(() => readActivity(home, AGENT), /activity projection in thread_history_1\.sqlite/);
  assert.equal(fs.existsSync(filename), false);
  const db = new DatabaseSync(filename);
  db.exec('CREATE TABLE thread_items (thread_id TEXT, rollout_ordinal INTEGER, item_type TEXT)');
  db.close();
  assert.throws(() => readActivity(home, AGENT), /activity projection in thread_history_1\.sqlite/);
});
