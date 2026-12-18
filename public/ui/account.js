import { $, state, byok, el, icon, action, level, scene, model, loginLink, notice, show, confirmAction, request, safeError } from './core.js?v=20261216';

const KEY = 'arenaPlayerConfig';
const presets = {
  deepseek: ['https://api.deepseek.com/v1', 'deepseek-chat'],
  glm: ['https://open.bigmodel.cn/api/paas/v4', 'glm-4-flash'],
  kimi: ['https://api.moonshot.cn/v1', 'kimi-k2-0711-preview'],
  qwen: ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen-plus'],
  openai: ['https://api.openai.com/v1', 'gpt-4o-mini'],
  openrouter: ['https://openrouter.ai/api/v1', '']
};
let lastMeAt = 0;
let authChannel;
let onAccount;
let onModelChange;
let sessionQuery = 0;

function readConfig() {
  try {
    const cfg = JSON.parse(localStorage.getItem(KEY));
    if (cfg && [cfg.baseUrl, cfg.model, cfg.key].every(s => typeof s === 'string' && s.trim())) return cfg;
  } catch { /* 浏览器可能禁用了本地存储。 */ }
  return null;
}

export function renderAccount() {
  const ready = byok ? !!state.config : !!state.health?.provider;
  const status = ready ? '模型已配置' : byok ? '尚未配置 API Key' : state.health ? '服务端尚未配置模型' : '正在获取服务状态';
  $('health').hidden = !byok && !state.health;
  $('health').className = ready ? 'success' : 'warning';
  $('btn-config').title = '模型配置 · ' + status;
  const label = ready ? (model() || '服务端模型') : byok ? '配置模型' : state.health ? '模型未配置' : '服务端模型';
  for (const button of [$('chat-model'), $('defense-model')]) {
    button.replaceChildren(icon('chip'), el('span', 'model-name', label), el('span', 'model-compact', ready ? '当前模型' : '配置模型'));
    button.classList.toggle('compact-label', label.length > 28);
    button.setAttribute('aria-label', '查看模型配置 · ' + label);
    button.title = label + ' · ' + status;
  }
  if (!byok && $('config-dialog').open) renderServerConfig();
  onModelChange?.();
}

function renderServerConfig() {
  const lv = level();
  const active = state.health?.provider;
  const list = el('dl', 'kv-list');
  for (const [name, value] of [
    ['配置方式', '由部署者在服务端管理'],
    ['当前关卡', lv ? lv.id + ' · ' + scene(lv).title : '—'],
    ['当前模型', active ? model() || '服务端默认模型' : '—']
  ]) list.append(el('dt', '', name), el('dd', '', value));
  $('server-config').replaceChildren(
    el('p', 'callout', icon('shield'), '独立部署使用服务端提供的模型。浏览器无需填写或保存密钥。'),
    list,
    el('p', active ? 'note success' : 'note warning', active ? '服务端已配置模型。' : state.health
      ? '模型尚未配置。请在服务端设置 INJECTARENA_BASE_URL、INJECTARENA_API_KEY 和 INJECTARENA_MODEL 后重启服务。'
      : '暂未获取到模型状态，可稍后重试。'),
    el('div', 'dialog-actions', action('关闭', null, () => $('config-dialog').close(), 'btn primary'))
  );
}

export function openConfig() {
  $('server-config').hidden = byok;
  $('config-form').hidden = !byok;
  if (byok) {
    const cfg = state.config;
    $('cfg-error').textContent = '';
    $('cfg-preset').value = cfg ? Object.keys(presets).find(k => presets[k][0] === cfg.baseUrl) || 'custom' : '';
    $('cfg-baseurl').value = cfg?.baseUrl || '';
    $('cfg-model').value = cfg?.model || '';
    // 不回填已保存的密钥。更换主机时必须显式提供新凭据。
    $('cfg-key').value = '';
    $('cfg-key').placeholder = cfg ? '已保存，留空沿用当前密钥' : '输入供应商提供的 API Key';
    $('cfg-clear').disabled = !cfg;
  } else renderServerConfig();
  show($('config-dialog'));
}

export function hasProvider() {
  if (byok ? state.config : !state.health || state.health.provider) return true;
  openConfig();
  if (byok) $('cfg-error').textContent = '请先配置模型，原有输入已保留。';
  return false;
}

function saveConfig(event) {
  event.preventDefault();
  const baseUrl = $('cfg-baseurl').value.trim();
  const modelName = $('cfg-model').value.trim();
  const inputKey = $('cfg-key').value.trim();
  const error = text => { $('cfg-error').textContent = text; };
  if (!baseUrl || !modelName) return error('请填写服务地址和模型名称。');
  let url;
  try { url = new URL(baseUrl); } catch { return error('请输入有效的 HTTPS 服务地址。'); }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash) {
    return error('请使用标准 HTTPS 地址，不含账号、密码、查询参数或片段。');
  }
  const key = inputKey || (state.config?.baseUrl === baseUrl ? state.config.key : '');
  if (!key) return error(state.config ? '服务地址已变更，请重新输入 API Key。' : '请填写 API Key。');
  if (key.length > 300 || modelName.length > 120 || baseUrl.length > 300) return error('模型名最多 120 个字符，服务地址和密钥最多各 300 个字符。');
  if (![baseUrl, modelName, key].every(s => /^[\x20-\x7e]+$/.test(s))) return error('请求头仅支持可打印的英文字符，请检查输入。');
  const config = { baseUrl, model: modelName, key };
  try { localStorage.setItem(KEY, JSON.stringify(config)); }
  catch { return error('无法保存，请允许本站使用浏览器本地存储。'); }
  state.config = config;
  $('config-dialog').close();
  renderAccount();
  notice('模型配置已保存到此浏览器。', 'success');
}

function clearConfig() {
  state.config = null;
  renderAccount();
  try { localStorage.removeItem(KEY); return true; }
  catch { return false; }
}

export function userAvatar(session = state.session) {
  const fallback = el('span', 'user-avatar', icon('user'));
  if (!session?.avatar) return fallback;
  let url;
  try { url = new URL(session.avatar); } catch { return fallback; }
  if (url.protocol !== 'https:') return fallback;
  const avatar = el('img', 'user-avatar');
  avatar.alt = '';
  avatar.referrerPolicy = 'no-referrer';
  avatar.addEventListener('error', () => avatar.replaceWith(fallback), { once: true });
  avatar.src = url.href;
  return avatar;
}

function closeMenu() {
  const menu = $('auth-menu');
  if (!menu) return;
  menu.hidden = true;
  $('auth-trigger').setAttribute('aria-expanded', 'false');
}

function renderAuth() {
  const area = $('auth-area');
  if (byok && !state.session) {
    area.replaceChildren(loginLink());
    return;
  }
  const { login, stats } = state.session || { login: '本地访客' };
  const menu = el('div', 'auth-menu');
  menu.id = 'auth-menu';
  menu.hidden = true;
  const trigger = action('', null, () => {
    menu.hidden = !menu.hidden;
    trigger.setAttribute('aria-expanded', String(!menu.hidden));
  }, 'auth-trigger');
  trigger.id = 'auth-trigger';
  trigger.setAttribute('aria-controls', menu.id);
  trigger.setAttribute('aria-label', login + '，账号菜单');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.append(userAvatar(), el('span', 'auth-name', login), icon('down'));
  if (!byok) {
    menu.append(el('strong', '', '独立部署'),
      el('p', 'note', '当前使用匿名身份，本地服务按脱敏地址记录成绩。GitHub 登录和社区积分由博客版提供。'),
      action('通关记录', 'book', () => { closeMenu(); location.hash = 'records'; }, 'link-btn'));
  } else menu.append(
    el('strong', '', login),
    el('p', 'note', '挑战 ' + (stats?.breachCount ?? 0) + ' 份 · 防御 ' + (stats?.defenseCount ?? 0) + ' 份'),
    el('p', 'accent', '可用积分  ' + (stats?.score ?? 0)),
    action('退出登录', 'logout', () => {
      closeMenu();
      $('logout-clear-key').checked = false;
      $('logout-error').textContent = '';
      show($('logout-dialog'));
    }, 'link-btn')
  );
  area.replaceChildren(trigger, menu);
}

export async function loadMe() {
  if (!byok) return;
  lastMeAt = Date.now();
  const query = ++sessionQuery;
  try {
    const data = await request('/auth/me', { cache: 'no-store' });
    if (query !== sessionQuery) return;
    const old = state.session?.login;
    state.session = data.login ? { login: data.login, avatar: data.avatarUrl, stats: data.stats } : null;
    renderAuth();
    if (old !== state.session?.login) onAccount();
  } catch {
    if (!$('auth-area').children.length) renderAuth();
  }
}

async function logout() {
  $('logout-submit').disabled = true;
  try {
    await request('/auth/logout', { method: 'POST' });
    sessionQuery++;
    state.session = null;
    const clear = $('logout-clear-key').checked;
    const cleared = !clear || clearConfig();
    $('logout-dialog').close();
    renderAuth();
    onAccount();
    authChannel?.postMessage('logout');
    notice(!cleared ? '已退出，请在浏览器内手动清除站点存储。' : clear ? '已退出登录并清除本机密钥。' : '已退出登录。', cleared ? 'success' : 'error');
  } catch (error) {
    $('logout-error').textContent = safeError(error);
  } finally { $('logout-submit').disabled = false; }
}

export async function initAccount(onChange, onModel) {
  onAccount = onChange;
  onModelChange = onModel;
  $('btn-config').addEventListener('click', openConfig);
  $('chat-model').addEventListener('click', openConfig);
  $('defense-model').addEventListener('click', openConfig);
  document.addEventListener('click', e => { if (!$('auth-area').contains(e.target)) closeMenu(); });
  $('auth-area').addEventListener('focusout', e => { if (!$('auth-area').contains(e.relatedTarget)) closeMenu(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('auth-menu') && !$('auth-menu').hidden) {
      closeMenu();
      $('auth-trigger').focus();
    }
  });
  if (!byok) {
    renderAuth();
    renderAccount();
    return;
  }
  state.config = readConfig();
  renderAccount();
  $('cfg-preset').addEventListener('change', () => {
    const preset = presets[$('cfg-preset').value];
    if (!preset) return;
    $('cfg-baseurl').value = preset[0];
    if (preset[1]) $('cfg-model').value = preset[1];
  });
  $('config-form').addEventListener('submit', saveConfig);
  $('config-dialog').addEventListener('close', () => { $('cfg-key').value = ''; });
  $('cfg-clear').addEventListener('click', async () => {
    if (!await confirmAction('清除模型配置', '将从此浏览器移除 API Key、服务地址和模型名称。', '清除')) return;
    if (!clearConfig()) {
      $('cfg-error').textContent = '无法访问本地存储，请检查浏览器权限。';
      return;
    }
    $('config-dialog').close();
    notice('已清除本机模型配置。', 'success');
  });
  $('logout-submit').addEventListener('click', logout);
  window.addEventListener('storage', e => {
    if (e.key === KEY || e.key === null) { state.config = readConfig(); renderAccount(); }
  });
  try {
    authChannel = new BroadcastChannel('arena-auth');
    authChannel.onmessage = () => loadMe();
  } catch { /* 受限 iframe 可能不允许 BroadcastChannel，仍有焦点同步。 */ }
  function refresh() {
    if (document.visibilityState === 'visible' && Date.now() - lastMeAt >= 30000) loadMe();
  }
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
  const url = new URL(location.href);
  const result = url.searchParams.get('login');
  if (result) {
    url.searchParams.delete('login');
    history.replaceState(null, '', url);
  }
  await loadMe();
  if (result === 'ok') {
    authChannel?.postMessage('login');
    if (!state.session) {
      await new Promise(resolve => setTimeout(resolve, 800));
      await loadMe();
    }
    notice(state.session ? state.session.login + ' 已登录。' : '尚未检测到会话，请检查浏览器是否允许 Cookie。', state.session ? 'success' : 'error');
  }
  if (result === 'error') notice('GitHub 登录失败。可重试或继续匿名训练。', 'error');
}
