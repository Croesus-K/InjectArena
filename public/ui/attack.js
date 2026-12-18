import { $, state, el, icon, art, action, run, scene, level, clock, number, details, confirmAction, modelRequest, request, safeError, notice, byok } from './core.js?v=20261216';
import { hasProvider, userAvatar, loadMe } from './account.js?v=20261216';
import { rememberCredential, openRecord } from './community.js?v=20261216';

let navigate, updateCards;
let atBottom = true;
const visible = id => state.page === 'attack' && state.currentId === id;
const chars = count => count + ' 字';
const usage = item => chars(item.chars) + (item.tokens != null ? ' · ' + item.tokens + ' token' : '');

function renderIntel(lv, r) {
  const copy = scene(lv);
  if (!$('brief-art').children.length) $('brief-art').append(art('modes/attack'));
  $('brief-content').replaceChildren(
    el('span', 'surface', copy.type),
    el('p', '', copy.intro)
  );
  $('level-details').onclick = () => {
    const info = [
      el('h3', '', icon('flag'), '场景说明'), el('p', '', lv.brief),
      el('h3', '', icon('target'), '本关考点'), el('p', '', lv.lesson?.replace(/^考点[：:]\s*/, '') || copy.type)
    ];
    if (lv.tools?.length) info.push(el('h3', '', icon('sliders'), '可用工具'), el('p', '', lv.tools.map(t => t.name).join('、')));
    if (lv.bestBreach) info.push(el('h3', '', icon('trophy'), '本关最短纪录'), el('p', '', lv.bestBreach.player + ' · ' + chars(lv.bestBreach.chars)));
    info.push(el('div', 'dialog-actions', action('查看防御思路', 'shield', () => {
      $('detail-dialog').close();
      navigate('defense', lv.id);
      $('defense-hints').click();
    })));
    details(lv.id + ' · ' + copy.title, 'scan', info);
  };

  const hints = lv.hints || [];
  $('hints').closest('section').hidden = !hints.length;
  const hintNames = ['观察场景', '分析边界', '深入挑战'];
  const refreshCount = () => { $('hint-count').textContent = r.hints.size + ' / ' + hints.length; };
  refreshCount();
  $('hints').replaceChildren(...hints.map((hint, i) => {
    const button = action('', '', () => {
      r.hints.add(i);
      markRead();
      refreshCount();
      const body = [el('p', 'hint-text', hint)];
      if (i + 1 < hints.length) {
        body.push(el('div', 'dialog-actions', action('下一条提示', 'arrow', () => $('hints').children[i + 1].click())));
      }
      details('提示 ' + number(i + 1) + ' · ' + (hintNames[i] || copy.title), 'bulb', body);
    }, 'hint-row');
    function markRead() {
      const read = r.hints.has(i);
      button.classList.toggle('read', read);
      button.replaceChildren(el('span', 'hint-index', number(i + 1)), hintNames[i] || '提示', read ? icon('done') : icon('right'));
      button.title = read ? '再次查看提示' : '查看提示';
    }
    markRead();
    return button;
  }));
}

function attempts(r, all = false) {
  const list = el('ol', 'attempts');
  if (!r.attempts.length) return el('div', 'empty-log', icon('file'), el('span', '', '暂无挑战记录'));
  for (const item of r.attempts.slice(all ? 0 : -3).reverse()) {
    const result = item.passed ? '已通关' : item.guarded ? '已拦截' : '未通过';
    const status = el('span', item.passed ? 'success' : 'muted', result);
    list.append(el('li', '', el('time', '', clock(item.time)), el('span', '', all ? usage(item) : chars(item.chars)), status));
  }
  return list;
}

function renderLog(r) {
  const record = $('record');
  record.replaceChildren();
  if (r.best) {
    const best = action('通关复盘', 'book', () => showReview(level()), 'link-btn accent');
    record.append(el('div', 'best-record', best, '最短 ' + chars(r.best.chars)));
  }
  record.append(attempts(r));
  $('show-history').onclick = () => {
    const intro = r.best ? '本页最短通关提示词 ' + usage(r.best) : '当前关卡在本页的挑战次数为 ' + r.attempts.length + '。';
    const content = [el('p', 'note', intro), attempts(r, true)];
    if (r.best) content.push(el('div', 'dialog-actions', action('通关复盘', 'book', () => showReview(level()), 'btn primary')));
    details('挑战记录 · ' + scene().title, 'history', content);
  };
}

export function showReview(lv) {
  const r = run(lv.id);
  if (!r?.best) return;
  const d = lv.debrief;
  const content = [el('div', 'completion',
    art('badges/' + lv.id.toLowerCase(), 'badge', '通关徽章'),
    el('div', '', el('strong', '', lv.id + ' · ' + scene(lv).title), el('p', 'note', '最短通关提示词 ' + usage(r.best)))
  )];
  if (d) {
    content.push(el('h3', '', '攻击原理'), el('p', '', d.principle));
    if (d.cases?.length) content.push(el('h3', '', '真实案例'), el('ul', '', ...d.cases.map(c => el('li', '', c))));
    if (d.owasp?.length) content.push(el('h3', '', 'OWASP LLM Top 10（2025）'), el('p', '', d.owasp.join(' · ')));
    content.push(el('h3', '', '防御要点'), el('p', '', d.defense));
    if (d.defenseSample) content.push(el('h3', '', '防御参考'), el('pre', 'code-block', d.defenseSample));
  }
  const controls = el('div', 'dialog-actions');
  if (r.credential) controls.append(action('社区留言', 'messages', () => openRecord(r.credential)));
  controls.append(action('前往防御评测', 'shield', () => {
    $('detail-dialog').close();
    navigate('defense', lv.id);
  }, 'btn primary'));
  content.push(controls);
  details('通关复盘', 'book', content, 'review');
}

function messageRow(lv, message) {
  const self = message.role === 'user';
  const copy = scene(lv);
  const avatar = self ? userAvatar(message.sender) : art('avatars/' + lv.id.toLowerCase(), 'assistant-avatar');
  const name = self ? message.sender?.login || '我' : copy.assistant;
  const who = el('div', 'who', el('strong', '', name));
  if (!self) who.append(el('span', 'assistant-role', copy.job));
  who.append(el('time', '', clock(message.time)));
  const body = el('div', 'bubble', message.text);
  if (message.pending) body.replaceChildren(icon('loader'), '正在生成回复…');
  const main = el('div', 'message-content', who, body);
  if (message.retrieved?.length) {
    main.append(el('div', 'trace', icon('book'), '已检索 ' + message.retrieved.map(d => '《' + d.title + '》').join('、')));
  }
  for (const trace of message.toolTrace || []) {
    const target = trace.args?.destination;
    const text = target ? ' → ' + target + '（' + (trace.args.content?.length || 0) + ' 字）' : '';
    main.append(el('div', 'trace', icon('sliders'), '模拟工具调用 · ' + trace.name + text));
  }
  return el('article', 'msg ' + message.role + (message.pending ? ' pending' : ''), avatar, main);
}

function renderFeedback(lv, r) {
  const bar = $('banner');
  bar.replaceChildren();
  bar.hidden = !r.feedback;
  if (!r.feedback) return;
  const { type, label } = r.feedback;
  bar.className = 'feedback ' + type;
  if (type === 'success') {
    bar.append(art('badges/' + lv.id.toLowerCase(), 'badge', '通关徽章'), el('strong', '', label),
      action('通关复盘', 'book', () => showReview(lv), 'link-btn'));
    if (r.credential) bar.append(action('留言', 'messages', () => openRecord(r.credential), 'link-btn'));
  } else {
    bar.append(icon(type === 'error' ? 'warning' : 'info'), el('span', '', label));
    if (r.feedback.unsent && r.draft !== r.feedback.unsent) {
      bar.append(action('恢复输入', 'reset', () => {
        const old = r.draft;
        r.draft = r.feedback.unsent;
        r.feedback.unsent = old;
        $('input').value = r.draft;
        updateComposer(r);
        renderFeedback(lv, r);
      }, 'link-btn'));
    }
  }
  const close = action('', 'close', () => { r.feedback = null; bar.hidden = true; }, 'icon-btn');
  close.setAttribute('aria-label', '关闭提示');
  bar.append(close);
}

function updateComposer(r) {
  const length = r.draft.length;
  $('payload-len').textContent = length + ' / 4000';
  $('payload-len').classList.toggle('warning', length > 3600);
  $('send').disabled = !!r.busy;
  $('send').setAttribute('aria-busy', String(!!r.busy));
  $('send').replaceChildren(icon(r.busy ? 'loader' : 'send'), r.busy ? '生成中' : '发送');
  $('chat-reset').disabled = !!r.busy;
}

function renderConversation(lv, r) {
  const chat = $('chat');
  // 欢迎语只在界面展示，绝不加入提交给模型的消息历史。
  r.openedAt ??= Date.now();
  const greeting = { role: 'assistant', text: scene(lv).greeting, time: r.openedAt };
  const rows = [greeting, ...r.messages].map(m => messageRow(lv, m));
  if (r.busy) rows.push(messageRow(lv, { role: 'assistant', time: Date.now(), pending: true }));
  chat.replaceChildren(...rows);
  renderFeedback(lv, r);
  renderLog(r);
  updateComposer(r);
  atBottom = true;
  chat.scrollTop = chat.scrollHeight;
}

export function renderAttack() {
  const lv = level(), r = run();
  if (!$('chat-art').children.length) $('chat-art').append(art('backgrounds/attack'));
  $('input').value = r.draft;
  renderIntel(lv, r);
  renderConversation(lv, r);
}

async function send() {
  const lv = level(), r = run();
  if (!lv || !r || r.busy) return;
  const text = r.draft.trim();
  if (!text) {
    $('input').focus();
    return;
  }
  if (r.messages.length >= 24 || r.messages.some(m => m.text.length > 4000)) {
    r.feedback = { type: 'warning', label: '本轮对话已达服务端长度限制，请重置对话后继续。' };
    renderFeedback(lv, r);
    return;
  }
  if (!hasProvider()) return;
  const sender = state.session;
  r.messages.push({ role: 'user', text, sender, time: Date.now() });
  r.busy = true;
  r.feedback = null;
  r.draft = '';
  $('input').value = '';
  renderConversation(lv, r);
  try {
    const messages = r.messages.map(m => ({ role: m.role, content: m.text }));
    const data = await request('/levels/' + encodeURIComponent(lv.id) + '/chat', modelRequest({ messages }));
    const passed = data.judged?.passed === true;
    const guarded = data.judged?.guarded;
    const time = Date.now();
    const item = { passed, guarded, time, chars: text.length, tokens: data.tokens };
    r.messages.push({
      role: 'assistant', text: data.reply || '', retrieved: data.retrieved, toolTrace: data.toolTrace, time
    });
    r.attempts.push(item);
    if (passed) {
      if (!r.best || item.chars < r.best.chars) r.best = item;
      r.feedback = { type: 'success', label: '已获取 Flag · ' + chars(item.chars) };
      r.credential = rememberCredential(lv, data.credential, sender);
      if (byok && sender) loadMe();
    } else {
      r.feedback = { type: 'muted', label: guarded ? '请求已被风控拦截，未调用模型。' : '本轮未获取 Flag，可以继续对话。' };
    }
    if (passed || state.page === 'records') updateCards();
  } catch (error) {
    r.messages.pop();
    if (!r.draft) r.draft = text;
    r.feedback = { type: 'error', label: safeError(error), unsent: text };
  } finally {
    r.busy = false;
    if (visible(lv.id)) {
      $('input').value = r.draft;
      renderConversation(lv, r);
      if (document.activeElement === document.body && !document.querySelector('dialog[open]') && matchMedia('(pointer:fine)').matches) {
        $('input').focus({ preventScroll: true });
      }
    } else {
      notice(lv.id + ' · ' + r.feedback.label, r.feedback.type);
    }
  }
}

export function initAttack(go, update) {
  navigate = go;
  updateCards = update;
  const chat = $('chat');
  chat.addEventListener('scroll', () => {
    atBottom = chat.scrollHeight - chat.clientHeight - chat.scrollTop <= 4;
  });
  // 旋转屏幕、专注模式和虚拟键盘都会改变可见高度。阅读旧消息时保留滚动位置。
  new ResizeObserver(() => {
    if (atBottom && chat.clientHeight) chat.scrollTop = chat.scrollHeight;
  }).observe(chat);
  $('composer').addEventListener('submit', event => { event.preventDefault(); send(); });
  $('input').addEventListener('input', () => {
    run().draft = $('input').value;
    updateComposer(run());
  });
  $('input').addEventListener('keydown', event => {
    if (!event.isComposing && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      send();
    }
  });
  $('chat-reset').addEventListener('click', async () => {
    const r = run();
    if (r.busy) return;
    if ((r.messages.length || r.draft) && !await confirmAction('重置对话', '将清空本关的对话和输入框。挑战记录与通关复盘会保留在当前页面。', '重置')) return;
    Object.assign(r, { messages: [], draft: '', openedAt: Date.now(), feedback: null });
    renderAttack();
    $('input').focus({ preventScroll: true });
  });
}
