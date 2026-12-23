/* 作者 buhongchao */

(() => {
  'use strict';

  const emptyMessage = '这段聊天还没有留言。';
  const stateMessages = {
    empty: emptyMessage,
    unbound: '这段聊天暂未连接讨论板。',
    offline: '暂时无法读取讨论，正在重试。',
  };
  const agentOpenMessages = new Map([
    ['unconfirmed', '尚未确认打开子智能体，请查看 Codex 当前界面。'],
    ['missing', '请先展开主聊天中的智能体活动，再点击子代理头像或姓名。'],
    ['ambiguous', 'Codex 中有多个匹配的子智能体，无法确定要打开哪一个。'],
    ['unavailable', '暂时无法打开子智能体，请稍后再试。'],
    ['unsupported', '当前环境无法从 Swarm 打开 Codex 子智能体。'],
    ['stale', '子智能体信息已更新，请在讨论板刷新后再点击。'],
    ['blocked', '本次打开请求已被拦截，请重新点击子代理头像或姓名。'],
  ]);

  const card = document.getElementById('discussion');
  const toggle = card.querySelector('#discussion-toggle');
  const count = card.querySelector('#discussion-count');
  const panel = card.querySelector('#discussion-panel');
  const status = card.querySelector('#discussion-status');
  const history = card.querySelector('#discussion-history');
  const entries = card.querySelector('#discussion-posts');
  const template = card.querySelector('#discussion-entry');
  const notice = card.querySelector('#agent-notice');
  let openingAgent = false;
  let queuedDiscussion = null;
  let agentOpenError = '';

  function showAgentNotice() {
    const hasLegacyAgent = posts.some(post => post.author !== '/root' && post.agent && !post.agent.threadId);
    const message = agentOpenError || (hasLegacyAgent ? '当前有子代理缺少会话标识，请重启 Codex 加载新版 Swarm。' : '');
    setText(notice, message);
    notice.hidden = !message;
  }

  async function openAgent(row) {
    const button = row.person;
    if (openingAgent || button.disabled) return;

    const { id: postId, agent: { threadId: agentId } } = row.post;
    const originalLabel = button.getAttribute('aria-label');
    openingAgent = true;
    agentOpenError = '';
    notice.hidden = true;
    try {
      const bytes = window.crypto.getRandomValues(new Uint8Array(16));
      const click = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
      button.setAttribute('aria-label', 'Swarm ' + click);
      button.setAttribute('data-opening', '');
      button.focus({ preventScroll: true });
      const result = await window.openSwarmAgent({ postId, agentId, click });
      if (result?.state !== 'opened') {
        agentOpenError = agentOpenMessages.get(result?.state) ?? agentOpenMessages.get('unconfirmed');
      }
    } catch {
      agentOpenError = agentOpenMessages.get('unavailable');
    } finally {
      button.removeAttribute('data-opening');
      button.setAttribute('aria-label', originalLabel);
      openingAgent = false;
      if (queuedDiscussion) {
        const data = queuedDiscussion;
        queuedDiscussion = null;
        window.renderDiscussion(data);
      } else {
        showAgentNotice();
      }
    }
  }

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
      const label = row.person.disabled ? name : '打开子智能体 ' + name;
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
        row.person.addEventListener('click', () => openAgent(row));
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
    // Keep the clicked button mounted with its temporary accessible name until Codex responds.
    if (openingAgent) {
      queuedDiscussion = data;
      return;
    }

    const position = capturePosition();
    if (position) savedPosition = position;

    const canShowPosts = data.state === 'live' || data.state === 'offline';
    const nextPosts = canShowPosts && Array.isArray(data.posts) ? data.posts : [];
    const followedNewPost = (position?.atEnd || !posts.length) && nextPosts.at(-1)?.id !== posts.at(-1)?.id;
    posts = nextPosts;
    showAgentNotice();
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
