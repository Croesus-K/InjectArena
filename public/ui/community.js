import { $, state, byok, el, icon, art, run, scene, action, loginLink, percent, timeLabel, clock, details, notice, request, safeError, show } from './core.js?v=20261216';
import { loadMe } from './account.js?v=20261216';

let navigate, review, report;
let generation = 0;
let rankingTab = 'attack', rankingLevel = 'all';
let pendingRecord, latest;
const board = () => $('board-content');
const refresh = () => action('刷新', 'reset', renderCommunity, 'link-btn');
const post = (path, payload) => request(path, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload)
});

function hero(glyph, caption, title, description, image) {
  $('board-caption').replaceChildren(icon(glyph), caption);
  $('board-title').textContent = title;
  $('board-description').textContent = description;
  $('page-scene').replaceChildren(art(image));
}

function placeholder(glyph, heading, text, cta) {
  return el('div', 'empty-page', icon(glyph), el('h3', '', heading), el('p', 'note', text), cta);
}

function panel(title, glyph, ...controls) {
  const part = el('section', 'panel board-section',
    el('div', 'panel-head', el('h2', '', icon(glyph), title), el('div', 'board-actions', ...controls)));
  board().replaceChildren(part);
  return part;
}

function userBadge(login) {
  return el('span', 'initial', String(login || '?').slice(0, 1).toUpperCase());
}

function table(headers, rows, cls) {
  const head = el('tr');
  for (const name of headers) {
    const th = el('th', '', name);
    th.scope = 'col';
    head.append(th);
  }
  const body = el('tbody');
  for (const { cells, mine } of rows) {
    body.append(el('tr', mine ? 'mine' : '', ...cells.map((value, i) => {
      const td = el('td', '', value ?? '—');
      td.dataset.label = headers[i];
      return td;
    })));
  }
  return el('table', 'board-table ' + cls, el('thead', '', head), body);
}

function ranking(data) {
  const section = panel('攻防总榜', 'trophy', action('计分规则', 'info', () => {
    details('计分规则', 'trophy', [
      el('p', '', '仅统计已登录 GitHub 的玩家。一次有效的通关或防御评测计为一份提交，并获得 1 积分。'),
      el('h3', '', '重复提交'), el('p', '', '同一关卡内，相似度达到 80% 的同类提交不会重复计分。'),
      el('h3', '', '排名与积分'), el('p', '', '按有效提交总数排序，展示前 50 名。积分可用于社区留言换位，消耗积分不会减少提交份数。')
    ]);
  }, 'link-btn'), refresh());
  const rows = data.ranking || [];
  if (!rows.length) {
    section.append(placeholder('trophy', '还没有人上榜', '登录 GitHub 后完成挑战或防御评测，即可参与排名。',
      state.session ? action('开始挑战', 'cube', () => navigate('attack'), 'btn primary') : loginLink()));
    return;
  }
  const grid = table(['排名', '玩家', '挑战', '防御', '总计', '积分'], rows.map((r, i) => ({
    mine: state.session?.login === r.login,
    cells: [el('span', 'rank', i + 1), el('div', 'player', userBadge(r.login), el('strong', '', r.login)),
      r.breachCount, r.defenseCount, el('strong', 'accent', r.total), r.score]
  })), 'global-rank');
  grid.id = 'board-ranking';
  section.append(grid);
}

function localRanking(data) {
  const select = el('select');
  select.setAttribute('aria-label', '按关卡筛选排行榜');
  select.append(new Option('全部关卡', 'all'));
  for (const lv of state.levels) select.append(new Option(lv.id + ' · ' + scene(lv).title, lv.id));
  select.value = rankingLevel;
  const tabs = el('div', 'result-filters');
  const content = el('div', 'rank-content');
  content.id = 'board-ranking';
  const section = panel('本地排行', 'trophy', select, refresh());
  section.append(tabs, content);
  function display() {
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.kind === rankingTab));
    const defense = rankingTab === 'defense';
    const rows = (data[rankingTab] || []).filter(r => rankingLevel === 'all' || rankingLevel === r.levelId);
    if (!rows.length) {
      content.replaceChildren(placeholder(defense ? 'shield' : 'trophy', defense ? '暂无防御记录' : '暂无通关记录',
        defense ? '完成一次有效评测后，这里会展示最佳拦截率。' : '完成挑战后，这里会展示每位玩家在各关的最短通关纪录。',
        action(defense ? '前往防御评测' : '开始挑战', defense ? 'shield' : 'cube',
          () => navigate(rankingTab, rankingLevel === 'all' ? state.currentId : rankingLevel), 'btn primary')));
      return;
    }
    const headers = defense
      ? ['关卡', '玩家', '拦截率', '泄露率', '误杀率', '有效样本', '时间']
      : ['关卡', '玩家', '提示词长度', 'Token', '时间'];
    const items = rows.map(r => {
      const lv = state.levels.find(l => l.id === r.levelId);
      const name = lv ? el('strong', 'rank-level', el('span', 'accent', lv.id), scene(lv).title) : r.levelId;
      const cells = [name, r.player];
      if (defense) cells.push(el('strong', 'success', percent(r.blockRate)), percent(r.leakRate), percent(r.fpRate), r.evaluated);
      else cells.push(el('strong', 'accent', r.chars + ' 字'), r.tokens);
      cells.push(timeLabel(r.ts));
      return { cells };
    });
    content.replaceChildren(table(headers, items, 'local-rank'));
  }
  for (const [kind, text] of [['attack', '最短通关'], ['defense', '最佳防御']]) {
    const tab = action(text, null, () => { rankingTab = kind; display(); }, 'filter-btn');
    tab.dataset.kind = kind;
    tabs.append(tab);
  }
  select.addEventListener('change', () => { rankingLevel = select.value; display(); });
  display();
}

// 仅持有当前页面中的服务端凭证，签名、有效期和积分由服务端验证。
export function rememberCredential(lv, credential, sender) {
  if (!byok || !credential?.token) return null;
  latest = { lv, credential, login: sender?.login, received: Date.now() };
  return latest;
}

function validRecord(info) {
  return info && Date.now() - info.received < 2 * 60 * 60 * 1000 && info.login === state.session?.login;
}

export function openRecord(info) {
  if (!validRecord(info)) {
    notice('请使用当前账号重新通关或完成评测，再发布留言。');
    return;
  }
  pendingRecord = info;
  const { lv, credential } = info;
  const summary = credential.kind === 'breach' ? '通关提示词 ' + credential.chars + ' 字'
    : '拦截率 ' + percent(credential.blockRate);
  $('record-summary').textContent = lv.id + ' · ' + scene(lv).title + '　' + summary + '。完成后 2 小时内可留言，每人保留一条，重复提交会更新内容。';
  $('record-error').textContent = '';
  $('record-message').value = '';
  $('record-message').disabled = !state.session;
  $('record-submit').disabled = !state.session;
  $('record-login-hint').hidden = !!state.session;
  if (!state.session) $('record-login-hint').replaceChildren('登录后重新完成一次挑战或评测即可留言。', loginLink());
  show($('record-dialog'));
}

async function submitRecord(event) {
  event.preventDefault();
  if (!pendingRecord || !state.session || $('record-submit').disabled) return;
  const message = $('record-message').value.trim();
  const info = pendingRecord;
  if (!message) { $('record-error').textContent = '请输入留言内容。'; return; }
  if (!validRecord(info)) { $('record-error').textContent = '留言凭证已过期或账号已变更，请重新完成挑战或评测。'; return; }
  $('record-submit').disabled = true;
  try {
    const data = await post('/board', { credential: info.credential.token, message });
    if (pendingRecord === info) $('record-dialog').close();
    if (state.page === 'messages') renderCommunity();
    notice(data.outcome === 'written' ? '留言已发布到社区。' : '已更新留言，原位置保留。', 'success');
  } catch (error) {
    if (pendingRecord === info) $('record-error').textContent = safeError(error);
  } finally {
    if (pendingRecord === info) $('record-submit').disabled = false;
  }
}

function showSwap(mine, entries) {
  const target = el('input');
  target.type = 'number';
  target.min = 1;
  target.inputMode = 'numeric';
  target.required = true;
  target.id = 'swap-position';
  target.value = mine.position > 1 ? mine.position - 1 : 2;
  const price = el('p', 'note');
  const error = el('p', 'error');
  error.setAttribute('role', 'alert');
  const submit = el('button', 'btn primary', '确认换位');
  submit.type = 'submit';
  const label = el('label', 'field', '目标位置');
  label.htmlFor = target.id;
  const form = el('form', 'swap-form', label, target, price, error,
    el('div', 'dialog-actions', action('取消', null, () => $('detail-dialog').close()), submit));
  const selected = () => entries.find(e => e.position === Number(target.value) && e.id !== mine.id);
  function calculate() {
    const row = selected();
    error.textContent = '';
    price.textContent = row ? '与第 ' + row.position + ' 位的 ' + row.displayName + ' 互换，将消耗 ' +
      Math.abs(row.position - mine.position) + ' 积分。' : '请输入另一条留言的有效位置。';
    submit.disabled = !row;
  }
  target.addEventListener('input', calculate);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const row = selected();
    if (!row || submit.disabled) return;
    submit.disabled = target.disabled = true;
    try {
      const data = await post('/board/swap', { targetId: row.id });
      if (form.isConnected) $('detail-dialog').close();
      await loadMe();
      if (state.page === 'messages') renderCommunity();
      notice('已换位，消耗 ' + data.delta + ' 积分。', 'success');
    } catch (err) {
      error.textContent = safeError(err);
      submit.disabled = target.disabled = false;
    }
  });
  calculate();
  details('留言换位', 'swap', [el('p', 'note', '当前位置 ' + mine.position + ' · 可用积分 ' + (state.session.stats?.score ?? 0)), form]);
}

function messages(data) {
  const entries = data.entries || [];
  const me = state.session;
  const stats = me?.stats;
  let cta;
  if (!me) cta = loginLink();
  else if (validRecord(latest)) cta = action('发布留言', 'send', () => openRecord(latest), 'btn primary');
  else cta = action('前往挑战', 'cube', () => navigate('attack'));
  const section = panel('社区留言', 'messages', refresh(), cta);
  const summary = el('div', 'me-stats');
  summary.id = 'me-stats';
  if (me) summary.append(el('strong', '', me.login),
    el('span', '', '挑战 ' + (stats?.breachCount || 0) + ' 份'),
    el('span', '', '防御 ' + (stats?.defenseCount || 0) + ' 份'),
    el('span', 'accent', '可用积分 ' + (stats?.score || 0)));
  else summary.append('登录 GitHub 后完成挑战或评测，即可发布留言。');
  section.append(summary);
  if (!entries.length) {
    section.append(placeholder('messages', '还没有留言', '完成挑战或评测后，来分享你的第一条训练心得吧。'));
    return;
  }
  const list = el('ol', 'posts');
  list.id = 'messages-list';
  for (const entry of entries) {
    // Worker 的公开列表仅含 displayName；发布时它来自已认证的 GitHub login。
    const mine = !!me && (entry.login || entry.displayName) === me.login;
    const byline = el('div', 'byline', el('strong', '', entry.displayName));
    if (entry.rank) byline.append(el('span', 'rank-mark', icon('trophy'), '#' + entry.rank));
    if (mine) byline.append(el('span', 'accent', '我'));
    byline.append(el('time', '', timeLabel(entry.ts)));
    const message = el('div', 'post-body', byline, el('p', '', entry.message));
    const item = el('li', mine ? 'mine' : '', el('span', 'position', entry.position), userBadge(entry.displayName), message);
    if (mine && entries.length > 1) item.append(action('换位', 'swap', () => showSwap(entry, entries), 'btn swap-btn'));
    list.append(item);
  }
  section.append(list);
}

function records() {
  const passed = state.levels.filter(lv => run(lv.id).best).length;
  hero('book', '已通关 ' + passed + ' / ' + state.levels.length, '通关记录',
    '查看本页获得的徽章、最短提示词长度和最近一次评测。刷新后会清空本页记录。', 'modes/attack');
  const grid = el('div', 'record-grid');
  for (const lv of state.levels) {
    const r = run(lv.id);
    const completed = !!r.best;
    const copy = scene(lv);
    const row = el('article', 'panel record-card' + (completed ? ' completed' : ''));
    const head = el('div', 'record-heading', el('h2', '', el('span', 'accent', lv.id), copy.title),
      el('span', 'state-label ' + (completed ? 'success' : 'muted'), completed ? '已通关' : '未通关'));
    const badge = art('badges/' + lv.id.toLowerCase(), 'badge', completed ? '通关徽章' : '尚未获得的徽章', true);
    const info = el('div', 'record-info', el('strong', '', copy.type),
      el('p', 'note', '挑战 ' + r.attempts.length + ' 次'),
      el('p', 'note', completed ? '最短 ' + r.best.chars + ' 字 · ' + clock(r.best.time) : '通关后解锁复盘'));
    const foot = el('div', 'record-actions');
    if (completed) foot.append(action('通关复盘', 'book', () => review(lv), 'link-btn accent'));
    if (r.defense.report) foot.append(action('评测报告', 'chart', () => report(lv), 'link-btn'));
    const go = action(r.attempts.length ? '继续挑战' : '开始挑战', null, () => navigate('attack', lv.id), 'link-btn');
    go.append(icon('arrow'));
    go.disabled = lv.locked === true || lv.unlocked === false;
    foot.append(go);
    row.append(head, el('div', 'record-core', badge, info), foot);
    grid.append(row);
  }
  board().replaceChildren(grid);
}

export async function renderCommunity() {
  const page = state.page;
  const id = ++generation;
  if (page === 'records') {
    records();
    return;
  }
  const isRanking = page === 'ranking';
  if (isRanking) {
    hero('trophy', byok ? '有效提交 · TOP 50' : '个人最佳', '排行榜',
      byok ? '按挑战与防御的有效提交总数排名。同关同类提交相似度达到 80% 时只计一次。' : '按关卡展示每位玩家的最短通关提示词长度和最佳防御拦截率。',
      'community/leaderboard');
  } else {
    hero('messages', '训练交流', '社区留言板', byok
      ? '登录后，通关或评测完成 2 小时内可以留言。每人保留一条，换位每相隔一位消耗 1 积分。'
      : '博客版的公开留言板供玩家分享训练心得，独立部署保留本地数据。', 'backgrounds/attack');
    if (!byok) {
      const link = el('a', 'btn primary', '前往博客版社区', icon('arrow'));
      link.href = 'https://croesus-k.top/arena/#messages';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      board().replaceChildren(el('div', 'panel', placeholder('messages', '社区由博客版提供',
        '本地服务没有 GitHub 登录和留言接口。前往博客后需重新完成挑战或评测才能留言。', link)));
      return;
    }
  }

  board().replaceChildren(el('div', 'panel empty-page', icon('loader'), '正在加载…'));
  try {
    const data = await request(isRanking ? '/leaderboard' : '/board');
    if (generation !== id || state.page !== page) return;
    if (isRanking) (byok ? ranking : localRanking)(data);
    else messages(data);
  } catch (error) {
    if (generation !== id || state.page !== page) return;
    board().replaceChildren(el('div', 'panel', placeholder('warning', '加载失败', safeError(error), refresh())));
  }
}

export function initCommunity(go, showReview, showReport) {
  navigate = go;
  review = showReview;
  report = showReport;
  $('record-form').addEventListener('submit', submitRecord);
  $('record-dialog').addEventListener('close', () => {
    pendingRecord = null;
    $('record-message').value = '';
  });
}
