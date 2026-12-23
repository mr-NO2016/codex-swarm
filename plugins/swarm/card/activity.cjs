// Author: buhongchao
'use strict';

const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { publicPost } = require('../source.cjs');

const HISTORY_FILE = 'thread_history_1.sqlite';
const PAGE_TARGET_BYTES = 48 * 1024;
const PAGE_MAX_BYTES = 60 * 1024;
const PAGE_OVERHEAD = Buffer.byteLength('{"items":[],"nextBefore":9007199254740991}');
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const TOOL_LABELS = new Map([
  ['commandExecution', '命令执行'],
  ['webSearch', '网页搜索'],
  ['fileChange', '文件改动'],
  ['mcpToolCall', 'MCP 工具'],
  ['dynamicToolCall', '动态工具'],
]);
const STATUS_LABELS = new Map([
  ['pending', '等待中'],
  ['inProgress', '进行中'],
  ['in_progress', '进行中'],
  ['completed', '已完成'],
  ['failed', '失败'],
  ['declined', '已拒绝'],
  ['cancelled', '已取消'],
  ['canceled', '已取消'],
  ['interrupted', '已中断'],
]);
const ITEM_TYPES = ['agentMessage', ...TOOL_LABELS.keys()];
const PRIVATE_SERVERS = new Set(['private_agent_messages', 'message_user']);
const PRIVATE_TOOLS = new Set([
  'send_message',
  'send_input',
  'sendInput',
  'followup_task',
  'request_user_input',
]);

// Extract just the display fields. Only a candidate public board post needs the receipt checked in JS.
const READ_ROWS = `
  SELECT rollout_ordinal, item_type,
    CASE WHEN item_type = 'agentMessage' THEN json_extract(item_json, '$.phase') END AS phase,
    CASE WHEN item_type = 'agentMessage' AND json_type(item_json, '$.text') = 'text'
      THEN item_json -> '$.text' END AS message_text,
    CASE WHEN item_type <> 'agentMessage' THEN json_extract(item_json, '$.status') END AS status,
    CASE WHEN item_type IN ('mcpToolCall', 'dynamicToolCall')
      THEN json_extract(item_json, '$.tool') END AS tool,
    CASE WHEN item_type IN ('mcpToolCall', 'dynamicToolCall')
      THEN json_extract(item_json, '$.server') END AS server,
    CASE WHEN item_type = 'mcpToolCall' AND json_extract(item_json, '$.server') = 'codex_message_board'
      AND json_extract(item_json, '$.tool') = 'post' AND json_extract(item_json, '$.status') = 'completed'
      THEN item_json END AS board_call
  FROM thread_items
  WHERE thread_id = ? COLLATE BINARY
    AND rollout_ordinal < coalesce(?, 9007199254740992)
    AND item_type IN (${ITEM_TYPES.map(() => '?').join(', ')})
    AND CASE WHEN json_valid(item_json) THEN
      json_extract(item_json, '$.type') = item_type
      AND (item_type <> 'agentMessage' OR (
        json_extract(item_json, '$.phase') IN ('final_answer', 'commentary')
        AND json_extract(item_json, '$.delivery') IS NULL
        AND json_extract(item_json, '$.moderation') IS NULL
      ))
    END
  ORDER BY rollout_ordinal DESC
`;

function displayContent(row) {
  if (row.item_type === 'agentMessage') {
    if (row.message_text === null) return null;
    const text = JSON.parse(row.message_text);
    if (!text.trim()) return null;
    return { kind: row.phase === 'final_answer' ? 'answer' : 'update', text };
  }

  const tool = typeof row.tool === 'string' ? row.tool.split('__').at(-1) : '';
  if (PRIVATE_SERVERS.has(row.server) || PRIVATE_TOOLS.has(tool)) return null;

  if (row.board_call) {
    const post = publicPost(JSON.parse(row.board_call));
    if (post) return { kind: 'post', text: post.text };
  }

  const label = TOOL_LABELS.get(row.item_type);
  const status = STATUS_LABELS.get(row.status) ?? '已记录';
  return { kind: 'tool', text: `${label} · ${status}` };
}

function readActivity(home, agentThreadId, before = null) {
  if (typeof agentThreadId !== 'string' || agentThreadId.length !== 36 || !UUID.test(agentThreadId))
    throw new TypeError('Swarm requires a valid agent thread UUID.');
  if (before !== null && (!Number.isSafeInteger(before) || before < 0))
    throw new TypeError('Swarm requires a nonnegative activity ordinal as a cursor.');
  if (typeof home !== 'string' || !home.trim())
    throw new TypeError('Swarm requires the local Codex home directory.');

  let db;
  try {
    db = new DatabaseSync(path.join(home, HISTORY_FILE), { readOnly: true });
    db.exec('PRAGMA query_only = ON; PRAGMA trusted_schema = OFF; PRAGMA busy_timeout = 550');

    const items = [];
    let pageBytes = PAGE_OVERHEAD;
    let nextBefore = null;
    const rows = db.prepare(READ_ROWS).iterate(agentThreadId.toLowerCase(), before, ...ITEM_TYPES);
    for (const row of rows) {
      const content = displayContent(row);
      if (!content) continue;
      if (!Number.isSafeInteger(row.rollout_ordinal) || row.rollout_ordinal < 0)
        throw new Error('Invalid activity ordinal.');

      const item = { ...content, id: String(row.rollout_ordinal) };
      let itemBytes = Buffer.byteLength(JSON.stringify(item)) + 1;
      if (PAGE_OVERHEAD + itemBytes > PAGE_MAX_BYTES) {
        item.text = '此条正文超出侧栏的单条显示上限（约 60 KiB）。';
        itemBytes = Buffer.byteLength(JSON.stringify(item)) + 1;
      }
      if (items.length && pageBytes + itemBytes > PAGE_TARGET_BYTES) {
        nextBefore = Number(items.at(-1).id);
        break;
      }
      items.push(item);
      pageBytes += itemBytes;
    }
    return { items: items.reverse(), nextBefore };
  } catch {
    throw new Error(`Swarm could not read the activity projection in ${HISTORY_FILE}.`);
  } finally {
    db?.close();
  }
}

module.exports = { readActivity };
