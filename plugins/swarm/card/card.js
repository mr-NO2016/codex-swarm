/* 作者 buhongchao */

(() => {
  'use strict';

  const emptyMessage = '这段聊天还没有留言。';
  const stateMessages = {
    empty: emptyMessage,
    unbound: '这段聊天暂未连接讨论板。',
    offline: '暂时无法读取讨论，正在重试。',
  };

  const card = document.getElementById('discussion');
  const toggle = card.querySelector('#discussion-toggle');
  const count = card.querySelector('#discussion-count');
  const panel = card.querySelector('#discussion-panel');
  const status = card.querySelector('#discussion-status');
  const history = card.querySelector('#discussion-history');
  const entries = card.querySelector('#discussion-posts');
  const template = card.querySelector('#discussion-entry');
  const detail = card.querySelector('#agent-detail');
  const back = card.querySelector('#agent-back');
  const older = card.querySelector('#agent-older');
  const reload = card.querySelector('#agent-reload');
  const detailItems = card.querySelector('#agent-items');
  const info = card.querySelector('#agent-info');
  const notice = card.querySelector('#agent-notice');
  let selection = null, pending = false, request = 0;

  function renderActivity(items, prepend) {
    const fragment = document.createDocumentFragment();
    let group, summary, count;
    for (const item of items) {
      const body = document.createElement('p');
      body.textContent = item.text;
      if (item.kind === 'tool') {
        if (!group) {
          group = document.createElement('details');
          summary = document.createElement('summary');
          count = 0;
          group.append(summary);
          fragment.append(group);
        }
        summary.textContent = '工具活动 · ' + (++count);
        group.append(body);
        continue;
      }
      group = null;
      const entry = document.createElement('article');
      const label = document.createElement('small');
      label.textContent = ({answer: '最终回复', update: '进展', post: '公开留言'})[item.kind] || '活动';
      entry.append(label, body);
      fragment.append(entry);
    }
    if (prepend) detailItems.prepend(fragment);
    else detailItems.replaceChildren(fragment);
  }

  async function openAgent(row, action) {
    const agent = row.post.agent;
    if (pending || !agent?.threadId) return;
    const first = action === 'open';
    if (!first && selection?.agentId !== agent.threadId) {
      detailItems.replaceChildren();
      info.textContent = '该留言的发帖人已经变化，请返回讨论板重新选择。';
      return;
    }
    const prepend = action === 'older';
    const stamp = ++request;
    const button = row.person;
    const args = { postId: row.post.id, agentId: agent.threadId };
    pending = true;
    older.disabled = reload.disabled = true;
    const message = first ? notice : info;
    message.hidden = false;
    message.textContent = first ? '正在打开 ' + agent.displayName + '…' : '正在读取…';
    const originalLabel = button.getAttribute('aria-label');
    try {
      if (prepend) args.before = selection.nextBefore;
      if (first && agent.canInvoke && window.crypto?.getRandomValues) {
        args.click = Array.from(window.crypto.getRandomValues(new Uint8Array(16)),
          n => n.toString(16).padStart(2, '0')).join('');
        button.setAttribute('aria-label', 'Swarm ' + args.click);
        button.setAttribute('aria-busy', 'true');
        button.focus({ preventScroll: true });
      }
      const result = await window.openSwarmAgent(args);
      if (stamp !== request) return;
      if (result?.state === 'invoked') { notice.hidden = true; return; }
      if (result?.state !== 'detail' || !Array.isArray(result.items)) {
        message.textContent = '无法确认发帖会话或读取其记录，请刷新后再试。';
        return;
      }
      if (first) {
        const avatar = row.avatar.cloneNode(true);
        avatar.id = 'agent-avatar';
        card.querySelector('#agent-avatar').replaceWith(avatar);
        card.querySelector('#agent-name').textContent = agent.displayName;
        card.querySelector('#agent-name').title = row.post.author;
        card.querySelector('#agent-nick').textContent = row.nickname.hidden ? '' : agent.nickname;
        notice.hidden = true;
        detail.hidden = false;
      }
      selection = { row, agentId: agent.threadId, nextBefore: result.nextBefore };
      older.hidden = result.nextBefore == null;
      info.textContent = 'Swarm · 当前未定位到原生按钮，以下为该子智能体的本地记录。';
      if (!result.items.length && !prepend) info.textContent += ' 暂无可显示的记录。';
      renderActivity(result.items, prepend);
      if (!prepend) card.querySelector('#agent-log').scrollTop = 0;
      if (first) back.focus({ preventScroll: true });
    } catch {
      if (stamp === request) message.textContent = '暂时无法打开子智能体。刚更新 Swarm 时，请重启 Codex 后再试。';
    } finally {
      if (args.click) {
        button.removeAttribute('aria-busy');
        button.setAttribute('aria-label', originalLabel);
      }
      if (stamp === request) { pending = false; older.disabled = reload.disabled = false; }
    }
  }

  back.addEventListener('click', () => {
    request++;
    pending = false;
    detail.hidden = true;
    detailItems.replaceChildren();
    selection?.row.person.focus({preventScroll: true});
    selection = null;
  });
  reload.addEventListener('click', () => selection && openAgent(selection.row, 'reload'));
  older.addEventListener('click', () => selection && openAgent(selection.row, 'older'));
  detail.addEventListener('keydown', e => { if (e.key === 'Escape') back.click(); });

  const timeOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  const clockTime = new Intl.DateTimeFormat('zh-CN', timeOptions);
  const monthDayTime = new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    ...timeOptions,
  });
  const dateAndTime = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    ...timeOptions,
  });

  const rows = new Map();
  let posts = [];
  let hasMore = false;
  let savedPosition = null;

  function setText(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }

  function updateRow(row, post, today) {
    row.post = post;
    const isRoot = post.author === '/root';
    const profile = post.agent;
    const name = isRoot ? '主代理' : profile?.displayName || post.author.split('/').at(-1) || '子代理';
    const nickname = profile?.nickname || '';
    const icon = profile?.avatarIndex;
    const signature = JSON.stringify([post.author, name, nickname, icon, profile?.threadId]);
    if (row.identity !== signature) {
      row.identity = signature;
      row.person.disabled = isRoot || !profile?.threadId;
      const label = row.person.disabled ? name : '查看子智能体 ' + name;
      row.person.setAttribute('aria-label', label);
      row.person.title = row.person.disabled ? post.author : label + ' · ' + post.author;
      row.author.title = post.author;
      setText(row.author, name);
      row.nickname.hidden = !nickname || nickname === name;
      setText(row.nickname, nickname);
      row.nickname.title = nickname;
      const images = !isRoot && Number.isInteger(icon) && window.swarmArtwork?.[icon];
      row.avatar.replaceChildren();
      if (images?.light && images?.dark) {
        row.avatar.dataset.native = 'true';
        for (const theme of ['light', 'dark']) {
          const img = document.createElement('img');
          img.alt = '';
          img.draggable = false;
          img.className = 'discussion__glyph--' + theme;
          img.src = images[theme];
          row.avatar.append(img);
        }
      } else {
        delete row.avatar.dataset.native;
        setText(row.avatar, isRoot ? '主' : (Array.from(name)[0] || '·').toUpperCase());
        if (!isRoot) row.author.title += '（未加载原头像）';
      }
    }
    setText(row.text, post.text);

    const date = new Date(post.createdAt);
    row.time.hidden = !Number.isFinite(date.getTime());
    if (!row.time.hidden) {
      const fullTime = dateAndTime.format(date);
      const isoTime = date.toISOString();
      if (row.time.dateTime !== isoTime) row.time.dateTime = isoTime;
      if (row.time.title !== fullTime) row.time.title = fullTime;

      let displayTime = fullTime;
      if (date.toDateString() === today.toDateString()) {
        displayTime = clockTime.format(date);
      } else if (date.getFullYear() === today.getFullYear()) {
        displayTime = monthDayTime.format(date);
      }
      setText(row.time, displayTime);
    }
  }

  function showPosts() {
    const visibleIds = new Set(posts.map((post) => post.id));
    for (const [id, row] of rows) {
      if (!visibleIds.has(id)) {
        row.element.remove();
        rows.delete(id);
      }
    }

    const today = new Date();
    let next = entries.firstElementChild;
    for (const post of posts) {
      let row = rows.get(post.id);
      if (!row) {
        const element = template.content.firstElementChild.cloneNode(true);
        element.dataset.postId = post.id;
        row = {
          element,
          person: element.querySelector('.discussion__person'),
          avatar: element.querySelector('.discussion__avatar'),
          author: element.querySelector('.discussion__author'),
          nickname: element.querySelector('.discussion__nickname'),
          time: element.querySelector('.discussion__time'),
          text: element.querySelector('.discussion__text'),
        };
        row.person.addEventListener('click', () => {
          if (!row.person.disabled) openAgent(row, 'open');
        });
        rows.set(post.id, row);
      }
      updateRow(row, post, today);
      if (row.element === next) {
        next = next.nextElementSibling;
      } else {
        entries.insertBefore(row.element, next);
      }
    }

    entries.hidden = !posts.length;
    history.hidden = !hasMore || entries.hidden;
  }

  function capturePosition() {
    if (panel.hidden || entries.hidden) return null;
    const top = entries.getBoundingClientRect().top;
    const scrollTop = entries.scrollTop;
    const atEnd = entries.scrollHeight - entries.clientHeight - scrollTop < 2;
    for (const entry of entries.children) {
      const bounds = entry.getBoundingClientRect();
      if (bounds.bottom > top) {
        return { id: entry.dataset.postId, offset: bounds.top - top, scrollTop, atEnd };
      }
    }
    return { scrollTop, atEnd };
  }

  function restorePosition(position) {
    if (!position || entries.hidden) return;
    const anchor = rows.get(position.id);
    if (anchor) {
      const offset = anchor.element.getBoundingClientRect().top - entries.getBoundingClientRect().top;
      entries.scrollTop += offset - position.offset;
    } else {
      entries.scrollTop = position.scrollTop;
    }
  }

  toggle.addEventListener('click', () => {
    const opening = panel.hidden;
    if (!opening) savedPosition = capturePosition() ?? savedPosition;
    panel.hidden = !opening;
    toggle.setAttribute('aria-expanded', String(opening));
    if (opening && !entries.hidden) {
      restorePosition(savedPosition);
      savedPosition = null;
    }
  });

  window.renderDiscussion = function renderDiscussion(data) {
    const position = capturePosition();
    if (position) savedPosition = position;

    const canShowPosts = data.state === 'live' || data.state === 'offline';
    const nextPosts = canShowPosts && Array.isArray(data.posts) ? data.posts : [];
    const followedNewPost = (position?.atEnd || !posts.length) && nextPosts.at(-1)?.id !== posts.at(-1)?.id;
    posts = nextPosts;
    if (!pending && !selection && posts.some(post => post.agent && !post.agent.threadId)) {
      notice.hidden = false;
      notice.textContent = '当前聊天仍在用旧版 Swarm 服务，重启 Codex 后可点击子代理查看详情。';
    } else if (!pending && !selection) notice.hidden = true;
    hasMore = data.hasMore === true;
    if (!posts.length && data.state !== 'offline') savedPosition = null;

    const message = stateMessages[data.state] ?? (posts.length ? '' : emptyMessage);
    setText(status, message);
    status.hidden = !message;
    setText(count, `${posts.length}${hasMore ? '+' : ''} 条留言`);
    count.hidden = data.state === 'unbound' || (data.state === 'offline' && !posts.length);
    showPosts();

    if (!panel.hidden && !entries.hidden) {
      if (followedNewPost) {
        entries.scrollTop = entries.scrollHeight;
      } else {
        restorePosition(savedPosition);
      }
      savedPosition = null;
    }
  };
})();
