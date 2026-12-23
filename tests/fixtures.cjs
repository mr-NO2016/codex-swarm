// Author: buhongchao
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { BoardHistory } = require('../plugins/swarm/source.cjs');

function post(id, args = {}, receipt = {}) {
  return {
    type: 'mcpToolCall',
    server: 'codex_message_board',
    tool: 'post',
    status: 'completed',
    arguments: { text: `Synthetic post ${id}`, channel_name: 'test-channel', ...args },
    result: {
      structuredContent: {
        message_id: id,
        thread_id: id,
        channel_name: 'test-channel',
        author: '/root',
        created_at: '2030-01-01T00:00:00Z',
        ...receipt,
      },
    },
  };
}

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-test-'));
  const state = new DatabaseSync(path.join(home, 'state_5.sqlite'));
  const history = new DatabaseSync(path.join(home, 'thread_history_1.sqlite'));
  const readers = [];
  t.after(() => {
    for (const reader of readers) reader.close();
    history.close();
    state.close();
    fs.rmSync(home, { recursive: true, force: true });
  });
  state.exec(`
    CREATE TABLE threads (
      id TEXT PRIMARY KEY, creator_user_id TEXT, creator_account_id TEXT,
      source TEXT, originator TEXT, agent_path TEXT, agent_nickname TEXT
    );
    CREATE TABLE thread_spawn_edges (parent_thread_id TEXT NOT NULL, child_thread_id TEXT NOT NULL);
    CREATE INDEX by_parent ON thread_spawn_edges(parent_thread_id);
    CREATE INDEX by_child ON thread_spawn_edges(child_thread_id);
  `);
  history.exec(`
    CREATE TABLE thread_items (thread_id TEXT, rollout_ordinal INTEGER, item_type TEXT, item_json TEXT);
    CREATE UNIQUE INDEX by_thread ON thread_items(thread_id, rollout_ordinal);
  `);
  const addThread = state.prepare('INSERT INTO threads VALUES (?, ?, ?, ?, ?, ?, ?)');
  const addEdge = state.prepare('INSERT INTO thread_spawn_edges VALUES (?, ?)');
  const addItem = history.prepare('INSERT INTO thread_items VALUES (?, ?, ?, ?)');
  let ordinal = 0;
  return {
    home,
    state,
    history,
    thread(
      id,
      { parent, user = 'test-user', account = 'test-account', agentPath = null, nickname = null } = {}
    ) {
      addThread.run(id, user, account, 'vscode', 'Codex Desktop', agentPath, nickname);
      if (parent) addEdge.run(parent, id);
    },
    edge(parent, child) {
      addEdge.run(parent, child);
    },
    item(thread, item, type = 'mcpToolCall') {
      addItem.run(thread, ++ordinal, type, typeof item === 'string' ? item : JSON.stringify(item));
    },
    reader() {
      const reader = new BoardHistory(home);
      readers.push(reader);
      return reader;
    },
  };
}

module.exports = { post, fixture };
