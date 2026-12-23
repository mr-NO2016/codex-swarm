// Author: buhongchao
'use strict';

const path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { avatarIndex } = require('./card/avatars.cjs');

const STATE_FILE = 'state_5.sqlite';
const HISTORY_FILE = 'thread_history_1.sqlite';

function openReadOnly(home, filename) {
  let db;
  try {
    db = new DatabaseSync(path.join(home, filename), { readOnly: true });
    db.exec('PRAGMA query_only = ON; PRAGMA trusted_schema = OFF; PRAGMA busy_timeout = 550');
    return db;
  } catch {
    db?.close();
    throw new Error(
      `Swarm could not read ${filename}. Check CODEX_HOME and whether Codex has initialized this database.`
    );
  }
}

function present(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function identity(row) {
  const agentPath = typeof row.agent_path === 'string' ? row.agent_path : '';
  const segments = agentPath.split('/');
  const leaf = segments.filter((segment) => segment && segment !== 'root').at(-1);
  const task = (leaf || '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const label = (task.charAt(0).toUpperCase() + task.slice(1)).slice(0, 96);
  const nickname =
    typeof row.agent_nickname === 'string' ? row.agent_nickname.trim().replace(/^@/, '').slice(0, 96) : '';
  const displayName = label || nickname || '子代理';
  const roles = segments.slice(2);
  const validPath =
    label &&
    segments[0] === '' &&
    segments[1] === 'root' &&
    roles.length > 0 &&
    roles.every((role) => role && !/\s/.test(role) && !['root', '.', '..'].includes(role));
  return {
    profile: { displayName, nickname, avatarIndex: avatarIndex(row.id), threadId: row.id },
    normalizedName: displayName.toLowerCase().replace(/\s+/g, ''),
    path: validPath ? agentPath : null,
  };
}

function publicPost(item) {
  if (
    item.type !== 'mcpToolCall' ||
    item.server !== 'codex_message_board' ||
    item.tool !== 'post' ||
    item.status !== 'completed' ||
    item.error ||
    item.result?.isError ||
    item.result?.is_error
  )
    return null;

  const args = item.arguments;
  const receipt = item.result?.structuredContent ?? item.result?.structured_content;
  if (!present(args?.text) || !receipt) return null;
  const {
    message_id: id,
    thread_id: threadId,
    channel_name: channel,
    author,
    created_at: createdAt,
  } = receipt;
  if (
    ![id, threadId, channel, author, createdAt].every(present) ||
    !Number.isFinite(Date.parse(createdAt)) ||
    !/^\/root(?:\/|$)/.test(author)
  )
    return null;

  const destinations = [args.channel_name, args.new_channel_name, args.thread_id];
  if (destinations.filter(present).length !== 1) return null;
  if (present(args.thread_id)) {
    if (args.thread_id !== threadId) return null;
  } else if ((args.channel_name ?? args.new_channel_name) !== channel || id !== threadId) {
    return null;
  }
  return { id, threadId, channel, author, text: args.text, createdAt };
}

function sourceName(row) {
  switch (row.source) {
    case 'exec':
    case 'cli':
      return '命令行';
    case 'vscode':
      return row.originator === 'Codex Desktop' ? '桌面端' : '编辑器';
    default:
      return '本机会话';
  }
}

function snapshot(root, posts) {
  const sessions = [];
  if (posts.size) {
    const ordered = Array.from(posts.values()).sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id)
    );
    const first = ordered.find((post) => post.id === post.threadId) ?? ordered[0];
    const line = first.text
      .trim()
      .split(/\r?\n/)[0]
      .replace(/^#+\s*/, '')
      .replace(/\s+/g, ' ');
    const chars = Array.from(line);
    const title = chars.length > 42 ? chars.slice(0, 42).join('') + '…' : line || first.channel;
    sessions.push({
      id: root.id,
      source: sourceName(root),
      title,
      updatedAt: ordered.at(-1).createdAt,
      posts: ordered,
    });
  }
  const revision = createHash('sha256').update(JSON.stringify(sessions)).digest('hex').slice(0, 16);
  return { revision, sessions };
}

// An edge with conflicting parents cannot establish a collaboration boundary.
const UNIQUE_PARENT = `NOT EXISTS (
  SELECT 1 FROM thread_spawn_edges other
  WHERE other.child_thread_id = edge.child_thread_id AND other.parent_thread_id IS NOT edge.parent_thread_id
)`;

const TRUSTED_ROOT = `NOT EXISTS (SELECT 1 FROM thread_spawn_edges WHERE child_thread_id = thread.id)
  AND coalesce(trim(thread.agent_path), '') IN ('', 'root', '/root')`;

class BoardHistory {
  #state;
  #history;
  #rootOf;
  #tree;
  #calls;

  constructor(home) {
    if (!present(home)) throw new TypeError('Swarm requires the local Codex home directory.');
    try {
      this.#state = openReadOnly(home, STATE_FILE);
      this.#history = openReadOnly(home, HISTORY_FILE);
      try {
        this.#prepareStatements();
      } catch {
        throw new Error(
          `Swarm does not support this Codex database schema. Expected ${STATE_FILE} and ${HISTORY_FILE} with thread ownership, spawn edges, and projected tool calls.`
        );
      }
    } catch (error) {
      this.close();
      throw error;
    }
  }

  #prepareStatements() {
    this.#rootOf = this.#state.prepare(`
      WITH RECURSIVE lineage(id, user_id, account_id) AS (
        SELECT id, creator_user_id, creator_account_id FROM threads WHERE id = ?
          AND trim(creator_user_id) <> '' AND trim(creator_account_id) <> ''
        UNION
        SELECT parent.id, lineage.user_id, lineage.account_id FROM lineage
        JOIN thread_spawn_edges edge ON edge.child_thread_id = lineage.id
        JOIN threads parent ON parent.id = edge.parent_thread_id
          AND parent.creator_user_id = lineage.user_id AND parent.creator_account_id = lineage.account_id
        WHERE ${UNIQUE_PARENT}
      )
      SELECT thread.id FROM lineage JOIN threads thread ON thread.id = lineage.id
      WHERE ${TRUSTED_ROOT}
    `);
    this.#tree = this.#state.prepare(`
      WITH RECURSIVE tree(id, user_id, account_id) AS (
        SELECT thread.id, creator_user_id, creator_account_id FROM threads thread WHERE thread.id = ?
          AND trim(creator_user_id) <> '' AND trim(creator_account_id) <> '' AND ${TRUSTED_ROOT}
        UNION
        SELECT child.id, tree.user_id, tree.account_id FROM tree
        JOIN thread_spawn_edges edge ON edge.parent_thread_id = tree.id
        JOIN threads child ON child.id = edge.child_thread_id
          AND child.creator_user_id = tree.user_id AND child.creator_account_id = tree.account_id
        WHERE ${UNIQUE_PARENT}
      )
      SELECT thread.id, thread.source, thread.originator, thread.agent_path, thread.agent_nickname
      FROM tree JOIN threads thread ON thread.id = tree.id ORDER BY thread.id
    `);
    this.#calls = this.#history.prepare(`
      SELECT item_json FROM thread_items WHERE thread_id = ? AND item_type = 'mcpToolCall'
        AND CASE WHEN json_valid(item_json) THEN
          json_extract(item_json, '$.server') = 'codex_message_board'
          AND json_extract(item_json, '$.tool') = 'post'
          AND json_extract(item_json, '$.status') = 'completed'
        END
      ORDER BY rollout_ordinal
    `);
  }

  rootOf(id) {
    if (!present(id)) return null;
    const root = this.#rootOf.get(id);
    return root ? { id: root.id } : null;
  }

  read(rootId) {
    const posts = new Map();
    if (!present(rootId)) return snapshot(null, posts);
    const candidates = this.#tree.all(rootId);
    const root = candidates.find((row) => row.id === rootId);
    if (!root) return snapshot(null, posts);

    const agents = new Map();
    const nameCounts = new Map();
    for (const row of candidates) {
      if (row.id === rootId) continue;
      const agent = identity(row);
      agents.set(row.id, agent);
      const name = agent.normalizedName;
      nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
    }

    // Each refresh sees a single history snapshot, including in-place projection rebuilds.
    this.#history.exec('BEGIN');
    try {
      for (const row of candidates) {
        const agent = agents.get(row.id);
        for (const { item_json } of this.#calls.iterate(row.id)) {
          const post = publicPost(JSON.parse(item_json));
          if (!post) continue;
          const existing = posts.get(post.id);
          if (existing) {
            if (existing.agent && (existing.agent.threadId !== row.id || existing.author !== post.author)) {
              existing.agent.canInvoke = false;
            }
            continue;
          }
          if (agent) {
            post.agent = {
              ...agent.profile,
              canInvoke: post.author === agent.path && nameCounts.get(agent.normalizedName) === 1,
            };
          }
          posts.set(post.id, post);
        }
      }
      this.#history.exec('COMMIT');
    } catch (error) {
      this.#history.exec('ROLLBACK');
      throw error;
    }
    return snapshot(root, posts);
  }

  resolveAgent(rootId, postId) {
    if (!present(postId)) return null;
    return this.read(rootId).sessions[0]?.posts.find((post) => post.id === postId)?.agent ?? null;
  }

  close() {
    try {
      this.#history?.close();
    } finally {
      this.#history = undefined;
      this.#state?.close();
      this.#state = undefined;
    }
  }
}

module.exports = { BoardHistory, publicPost };
