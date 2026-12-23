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
  const { rows, posts, detail } = setup(async args => { calls.push(args); return {state:'opened'}; });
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
    assert.equal(detail, null);
  }
  assert.equal(new Set(calls.map(c => c.click)).size,3);
});

test('failures and legacy results leave the discussion visible and never render any supplied transcript', async () => {
  for (const state of ['missing','unconfirmed','blocked','ambiguous','stale','unsupported','unavailable','detail','invoked']) {
    const { rows, document, detail } = setup(async () => ({state,items:[{text:'MUST NOT SHOW'}]}));
    rows[1].querySelector('.discussion__person').click();
    await settle();
    assert.equal(detail,null);
    assert(!document.body.textContent.includes('MUST NOT SHOW'));
    assert(!document.querySelector('#discussion-panel').hidden);
    assert(!document.querySelector('#agent-notice').hidden);
    if (state==='missing') assert.match(document.querySelector('#agent-notice').textContent,/展开/);
  }
});

test('a refresh cannot recycle the marked byline while the host is locating the native button',async () => {
  const calls=[];
  let finish;
  const {rows, posts, document, render}=setup(args=>new Promise(resolve=>{calls.push(args);finish=resolve;}));
  const person=rows[1].querySelector('.discussion__person');
  person.click();
  person.click();
  assert.equal(calls.length,1);
  assert.equal(person.getAttribute('aria-label'),'Swarm '+calls[0].click);
  posts[1]={...posts[1],agent:{...actor(),displayName:'Replacement'}};
  render();
  assert.equal(person.getAttribute('aria-label'),'Swarm '+calls[0].click);
  finish({state:'opened'});
  await settle();
  assert.equal(person.getAttribute('aria-label'),'打开子智能体 Replacement');
  assert(document.querySelector('#agent-notice').hidden);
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
    return attempts===1 ? 'opened' : 'unconfirmed';
  };
  const args = {agentId: child, click:'a'.repeat(32), postId:'post'};
  const call = (opts={})=>jump(reader,root,{...args,...opts},native);
  assert.equal((await call({agentId:other})).state,'stale');
  assert.equal((await call({postId:'missing'})).state,'stale');
  assert.equal((await call({click:undefined})).state,'blocked');
  assert.equal(attempts,0);
  assert.deepEqual(await call(),{state:'opened'});
  assert.deepEqual(await call(),{state:'unconfirmed'});
  const blocked = await jump(reader,root,args,async () => { throw Error('adapter blocked'); });
  assert.deepEqual(blocked,{state:'unavailable'});
  db.thread(other,{parent:root,agentPath:'/root/other/reader'});
  assert.equal((await call()).state,'ambiguous');
  assert.equal(attempts,2);
});
