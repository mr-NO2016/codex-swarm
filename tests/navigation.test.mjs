// Author: buhongchao
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { randomUUID, webcrypto } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { jump } from '../plugins/swarm/card/jump.mjs';
import fixtures from './fixtures.cjs';

const read = (name) => readFileSync(new URL('../plugins/swarm/card/' + name, import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const actor = () => ({ displayName: 'Reader', nickname: 'A', threadId: randomUUID(), canInvoke: true });
function setup(call, profile = actor()) {
  const { document } = parseHTML('<html data-layout="panel"><body>' + read('body.html') + '</body></html>');
  const window = { openSwarmAgent: call, crypto: webcrypto };
  runInNewContext(read('card.js'), { document, window, Intl, Date });
  const posts = [
    { id: 'topic', author: '/root', text: 'root post' },
    { id: 'm1', author: '/root/reader', threadId: 'topic', agent: profile, text: 'reader post' },
  ];
  const render = () => window.renderDiscussion({state:'live', posts});
  render();
  const rows = document.querySelectorAll('.discussion__entry');
  return { document, rows, render, posts, detail: document.querySelector('#agent-detail') };
}

test('avatar, name and arrow request the writer, never the discussion ID or root', async () => {
  const calls = [];
  const { rows, posts, detail } = setup(async args => { calls.push(args); return {state:'invoked'}; });
  rows[0].querySelector('.discussion__person').click();
  rows[1].querySelector('.discussion__text').click();
  assert.equal(calls.length, 0);
  for (const selector of ['.discussion__avatar', '.discussion__author', 'svg']) {
    const target = rows[1].querySelector(selector);
    target.dispatchEvent(new target.ownerDocument.defaultView.Event('click',{bubbles:true}));
    await settle();
    assert.equal(calls.at(-1).agentId, posts[1].agent.threadId);
    assert.equal(calls.at(-1).postId, 'm1');
    assert.match(calls.at(-1).click, /^[0-9a-f]{32}$/);
    assert(detail.hidden);
  }
  assert.equal(new Set(calls.map(c => c.click)).size,3);
});

test('same name uses the exact local detail with pagination, refresh, back and plain text rendering', async () => {
  const calls = [];
  const { rows, document, detail, render } = setup(async args => {
    calls.push(args);
    return args.before === 9 ? {state:'detail', items:[{kind:'update', text:'start'}], nextBefore:null} :
      {state:'detail', items:[{kind:'tool', text:'done'}, {kind:'answer', text:'<img src=x> response'}], nextBefore:9};
  }, {...actor(),canInvoke:false});
  rows[1].querySelector('.discussion__person').click();
  await settle();
  assert(!detail.hidden);
  assert(!calls[0].click);
  assert.equal(document.getElementById('agent-name').textContent,'Reader');
  const items = document.getElementById('agent-items');
  assert(items.textContent.includes('<img src=x>'));
  assert(!items.querySelector('img'));
  render();
  document.getElementById('agent-older').click();
  await settle();
  assert.equal(calls[1].before,9);
  assert(items.textContent.indexOf('start') < items.textContent.indexOf('response'));
  assert(document.getElementById('agent-older').hidden);
  document.getElementById('agent-reload').click();
  await settle();
  assert.equal(calls.length,3);
  assert(!calls[2].click && !calls[2].before);
  document.getElementById('agent-back').click();
  assert(detail.hidden);
  assert.equal(items.textContent,'');
});

test('the navigation adapter requires a bound post and recovers from desktop failures',async t => {
  const db = fixtures.fixture(t);
  const root = randomUUID(), child = randomUUID(), other = randomUUID();
  db.thread(root);
  db.thread(child,{parent:root,agentPath:'/root/reader'});
  db.item(child,fixtures.post('post',{},{author:'/root/reader'}));
  const reader = db.reader();
  let attempts = 0;
  const native = (label, marker) => {
    assert.equal(label,'Reader');
    assert.equal(marker,'a'.repeat(32));
    attempts++;
    return attempts===1;
  };
  const args = {agentId: child, click:'a'.repeat(32), postId:'post'};
  const call = (opts={})=>jump(db.home,reader,root,{...args,...opts},native);
  assert.equal((await call({agentId:other})).state,'unavailable');
  assert.equal((await call({postId:'missing'})).state,'unavailable');
  assert.equal(attempts,0);
  assert.deepEqual(await call(),{state:'invoked'});
  assert.equal((await call()).state,'detail');
  const blocked = await jump(db.home,reader,root,args,async () => { throw Error('adapter blocked'); });
  assert.equal(blocked.state, 'detail');
  db.thread(other,{parent:root,agentPath:'/root/other/reader'});
  assert.equal((await call()).state,'detail');
  assert.equal(attempts,2);
});
