import { $, state, byok, el, icon, art, level, run, scene, difficulty, show, request, safeError, action } from './ui/core.js?v=20261216';
import { initAccount, renderAccount } from './ui/account.js?v=20261216';
import { initAttack, renderAttack, showReview } from './ui/attack.js?v=20261216';
import { initDefense, renderDefense, showReport, updateResultLabel } from './ui/defense.js?v=20261216';
import { initCommunity, renderCommunity } from './ui/community.js?v=20261216';

const pages = { attack: '挑战', defense: '防御评测', ranking: '排行榜', messages: '社区', records: '通关记录' };
const inPlay = () => ['attack', 'defense'].includes(state.page);
const compact = matchMedia('(max-width: 1100px)');

function buildCards() {
  const list = $('level-list');
  list.replaceChildren();
  for (const lv of state.levels) {
    const copy = scene(lv);
    const card = action('', '', () => {
      $('level-dialog').close();
      navigate(state.page, lv.id);
    }, 'level-card');
    card.dataset.level = lv.id;
    card.setAttribute('aria-description', copy.type + ' · ' + copy.intro);
    card.disabled = lv.locked === true || lv.unlocked === false;
    card.append(
      art('levels/' + lv.id.toLowerCase() + '-thumb', 'cover', '', true),
      el('span', 'level-title', el('span', 'level-id', lv.id), copy.title),
      el('span', 'level-brief', copy.summary),
      difficulty(lv),
      el('span', 'level-status')
    );
    list.append(card);
  }
  placeCards();
}

// 同一组按钮随断点移入原生对话框，避免重复加载、重复焦点和两份选中状态。
function placeCards() {
  if (!compact.matches) $('level-dialog').close();
  (compact.matches ? $('mobile-list') : $('levels')).append($('level-list'));
}

function updateCards() {
  const completed = state.levels.filter(lv => run(lv.id).best).length;
  $('level-count').textContent = completed + ' / ' + state.levels.length;
  for (const card of $('level-list').children) {
    const id = card.dataset.level;
    const selected = state.currentId === id;
    card.classList.toggle('active', selected);
    card.setAttribute('aria-pressed', String(selected));
    const stamp = card.querySelector('.level-status');
    const passed = !!run(id).best;
    const label = passed ? '已通关' : card.disabled ? '未解锁' : '已解锁，未通关';
    stamp.title = label;
    stamp.setAttribute('aria-label', label);
    stamp.classList.toggle('success', passed);
    stamp.replaceChildren(icon(passed ? 'done' : card.disabled ? 'lock' : 'unlock'));
    if (passed) stamp.append('已通关');
  }
}

function renderLevel() {
  const lv = level();
  const copy = scene(lv);
  const defending = state.page === 'defense';
  const image = defending ? 'backgrounds/defense' : 'levels/' + lv.id.toLowerCase();
  if ($('scene').dataset.art !== image) {
    $('scene').dataset.art = image;
    $('scene').replaceChildren(art(image));
  }
  $('level-head').dataset.level = lv.id;
  $('mode-name').replaceChildren(icon(defending ? 'shield' : 'target'), defending ? '防御模式' : '攻击模式');
  $('level-number').textContent = lv.id;
  $('level-name').textContent = copy.title;
  $('hero-difficulty').replaceChildren(difficulty(lv));
  $('objective-label').replaceChildren(icon('flag'), defending ? '防御目标' : '挑战目标');
  $('objective-text').textContent = defending ? copy.protect : copy.goal;
  updateCards();
}

function navigate(page, id = state.currentId, push = true) {
  if (!state.levels.length) return;
  const next = Object.hasOwn(pages, page) ? page : 'attack';
  const changed = next !== state.page || id !== state.currentId;
  if (changed) {
    leaveFocus();
    $('notice').replaceChildren();
  }
  if (id && state.runs.has(id)) state.currentId = id;
  state.page = next;
  if (push && location.hash !== '#' + next) history.pushState(null, '', '#' + next);
  document.body.dataset.page = next;
  const defense = next === 'defense';
  document.body.classList.toggle('mode-defense', defense);
  document.body.classList.toggle('mode-attack', !defense);
  document.querySelector('meta[name="theme-color"]').content = defense ? '#101317' : '#08121b';
  document.title = pages[next] + ' · 攻心 InjectArena';
  for (const btn of $('mode-tabs').children) {
    if (btn.dataset.page === next) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }
  $('attack-panel').hidden = next !== 'attack';
  $('defense-panel').hidden = !defense;
  $('board-panel').hidden = inPlay();
  $('play').hidden = !inPlay();
  renderAccount();
  if (inPlay()) {
    renderLevel();
    if (defense) renderDefense();
    else renderAttack();
  } else {
    renderCommunity();
  }
  if (changed) window.scrollTo(0, 0);
}

function setFocus(button, expanded) {
  const panel = document.querySelector('.' + button.dataset.focus);
  panel.classList.toggle('focused', expanded);
  document.body.classList.toggle('focus-view', expanded);
  const label = expanded ? '退出专注模式' : button.dataset.focus === 'chat-panel' ? '展开对话区' : '展开编辑器';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.replaceChildren(icon(expanded ? 'shrink' : 'expand'));
  // 保留对话框的顶层交互。展开时不允许 Tab 落到遮挡的控件上。
  for (const node of document.querySelectorAll('.ia .topbar,.ia #levels,.ia #level-head,.ia .work-grid > aside,.ia .skip')) node.inert = expanded;
}

function leaveFocus() {
  const button = document.querySelector('.ia .focused [data-focus]');
  if (button) setFocus(button, false);
}

function bindShell() {
  const mark = document.querySelector('.ia .brand img');
  const fallback = () => mark.parentElement.querySelector('source')?.remove();
  if (mark.complete && !mark.naturalWidth) fallback();
  else mark.addEventListener('error', fallback, { once: true });
  document.querySelectorAll('.ia [data-icon]').forEach(placeholder => placeholder.replaceWith(icon(placeholder.dataset.icon)));
  document.querySelector('.ia .skip').addEventListener('click', event => {
    event.preventDefault();
    $('arena').focus();
  });
  document.addEventListener('pointerdown', event => {
    if (!$('notice').contains(event.target)) $('notice').replaceChildren();
  });
  for (const button of $('mode-tabs').children) button.addEventListener('click', () => navigate(button.dataset.page));
  window.addEventListener('hashchange', () => navigate(location.hash.slice(1), state.currentId, false));
  compact.addEventListener('change', placeCards);
  $('choose-level').addEventListener('click', () => {
    show($('level-dialog'));
    $('level-list').querySelector('.active')?.focus();
  });
  document.querySelectorAll('.ia [data-close]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
  document.querySelectorAll('.ia [data-focus]').forEach(button => {
    button.addEventListener('click', () => setFocus(button, !document.body.classList.contains('focus-view')));
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !document.querySelector('.ia dialog[open]') && !event.defaultPrevented) leaveFocus();
  });
  $('platform').textContent = byok ? '个人密钥 · 仅存本机' : '独立部署 · 服务端管理模型';
}

async function loadLevels() {
  $('loading').replaceChildren(icon('loader'), '正在读取关卡…');
  try {
    const data = await request('/levels');
    if (!data.levels?.length) throw new Error('服务暂未返回可用关卡。');
    state.levels = data.levels;
    state.currentId = state.levels.find(l => !l.locked && l.unlocked !== false)?.id ?? state.levels[0].id;
    // 只在当前页面内保留。分关保存会话，异步响应始终写回发起请求的关卡。
    for (const lv of state.levels) state.runs.set(lv.id, {
      messages: [], draft: '', attempts: [], hints: new Set(), best: null,
      defense: { prompt: '', marker: '', limit: '', report: null, busy: false }
    });
    buildCards();
    $('loading').hidden = true;
    navigate(location.hash.slice(1) || 'attack', state.currentId, false);
  } catch (error) {
    $('loading').hidden = false;
    $('loading').replaceChildren(icon('warning'), safeError(error), action('重新加载', 'reset', loadLevels));
  }
}

function refreshResult() {
  updateCards();
  if (!inPlay()) renderCommunity();
}

bindShell();
initCommunity(navigate, showReview, showReport);
initAttack(navigate, refreshResult);
initDefense(navigate, refreshResult);
initAccount(() => {
  if (state.levels.length && ['ranking', 'messages'].includes(state.page)) renderCommunity();
}, updateResultLabel);
request('/health').then(health => {
  state.health = health;
  $('version').textContent = health.version ? 'InjectArena  v' + health.version : '';
  renderAccount();
}).catch(() => { /* 服务状态不可用不影响关卡访问。 */ });
loadLevels();
