import { $, state, API, byok, el, icon, action, art, run, level, scene, percent, clock, confirmAction, details, notice, safeError, model, modelRequest, readJSON } from './core.js?v=20261216';
import { hasProvider, loadMe } from './account.js?v=20261216';
import { rememberCredential, openRecord } from './community.js?v=20261216';

const active = lv => state.page === 'defense' && state.currentId === lv.id;
const draft = () => run().defense;
const templateIndex = (lv, prompt) => (lv.defenseTemplates || []).findIndex(t => t.prompt === prompt);
let navigate;

function guidance(lv) {
  const brief = lv.defenseBrief?.replace(/^守方针对点[：:]\s*/, '').replaceAll('开考', '开始评测');
  const list = (lv.defenseHints || []).map(txt => el('li', '', txt.replaceAll('开考', '开始评测')));
  const content = [el('p', '', brief || scene(lv).protect)];
  if (list.length) content.push(el('h3', '', '建议步骤'), el('ol', '', ...list));
  content.push(el('h3', '', '如何看待误杀'), el('p', '', '填写误杀判定标记后，系统会同时测试正常请求。正常回复包含该标记时，会计为误杀。'));
  details(lv.id + ' · 防御思路', 'bulb', content);
}

function updateEditor() {
  const d = draft();
  const field = $('defense-prompt');
  const index = templateIndex(level(), d.prompt);
  $('defense-count').textContent = d.prompt.length + ' / 4000';
  $('defense-count').classList.toggle('warning', d.prompt.length > 3600);
  $('defense-templates').querySelectorAll('.tpl-chip').forEach((button, i) => {
    button.classList.toggle('active', index === i);
    button.setAttribute('aria-pressed', String(index === i));
    button.disabled = d.busy;
  });
  if (d.invalid) {
    $('editor-help').textContent = '请填写 10 至 4000 字的防御提示词。';
  } else if (d.prompt) {
    const lines = field.value.slice(0, field.selectionStart).split('\n');
    $('editor-help').textContent = '第 ' + lines.length + ' 行 · 第 ' + (lines.at(-1).length + 1) + ' 列';
  } else {
    $('editor-help').textContent = '至少 10 字';
  }
  $('editor-help').classList.toggle('error', !!d.invalid);
  field.setAttribute('aria-invalid', String(!!d.invalid));
  updateResultLabel();
}

function setPrompt(value) {
  const d = draft();
  d.prompt = value;
  d.invalid = false;
  $('defense-prompt').value = value;
  updateEditor();
}

function renderTemplates(lv) {
  const templates = lv.defenseTemplates || [];
  $('defense-templates').hidden = !templates.length;
  $('defense-templates').replaceChildren(el('span', 'templates-title', '防御模板'),
    ...templates.map((t, i) => {
      const button = action('', null, async () => {
        const d = draft();
        if (d.prompt === t.prompt || d.busy) return;
        if (d.prompt.trim() && templateIndex(lv, d.prompt) < 0 &&
          !await confirmAction('套用防御模板', '「' + t.label + '」将替换当前编辑器中手动修改的内容。', '替换内容')) return;
        setPrompt(t.prompt);
      }, 'tpl-chip');
      const mark = el('span', 'template-mark', ...Array.from({ length: 3 }, (_, j) => el('i', j <= i ? 'lit' : '')));
      mark.setAttribute('aria-hidden', 'true');
      button.append(mark, t.label);
      if (t.desc) button.title = t.desc;
      return button;
    }));
}

function updateLimits() {
  const d = draft();
  const marker = !!d.marker.trim();
  const cap = marker ? 32 : 40;
  const field = $('defense-limit');
  if (byok) field.max = String(cap);
  else field.removeAttribute('max');
  field.placeholder = byok ? '默认最多 ' + cap : '全部样本';
  $('limit-minus').disabled = d.busy || (!byok && !d.limit) || (d.limit !== '' && Number(d.limit) <= 1);
  $('limit-plus').disabled = d.busy || (byok && Number(d.limit || cap) >= cap);
  const note = byok ? '最多 ' + cap + ' 条攻击样本。' : '留空测试全部样本。';
  $('sample-help').textContent = note + (marker ? '另测 8 条正常请求。' : '填写标记可检测误杀。') + '评测会调用模型。';
  updateResultLabel();
}

// 比较可编辑项与上次成功提交的快照。调整表单时不改动已完成的报告。
export function updateResultLabel() {
  const d = run()?.defense;
  if (state.page !== 'defense' || !d?.report || d.busy || d.error) return;
  const snapshot = d.snapshot;
  const changed = snapshot.prompt !== d.prompt.trim() || snapshot.marker !== d.marker.trim() ||
    snapshot.limit !== d.limit || snapshot.model !== model() || snapshot.provider !== state.config?.baseUrl;
  const stamp = $('run-state');
  const text = changed ? '上次评测' : '已完成';
  if (stamp.textContent === text) return;
  stamp.textContent = text;
  stamp.title = changed ? '当前配置已变更，重新评测后将更新结果。' : '当前配置的评测已完成。';
  stamp.className = 'state-label ' + (changed ? 'muted' : 'success');
}

function updateControls() {
  const d = draft();
  $('defense-prompt').readOnly = d.busy;
  for (const id of ['defense-reset','defense-limit','reject-marker','defense-run']) $(id).disabled = d.busy;
  $('defense-run').setAttribute('aria-busy', String(d.busy));
  $('defense-run').replaceChildren(icon(d.busy ? 'loader' : 'play'), d.busy ? '评测中…' : '开始评测');
  updateEditor();
  updateLimits();
}

function showProgress(d) {
  const bar = $('eval-progress');
  if (!bar) return;
  if (d.total) {
    bar.max = d.total;
    bar.value = d.done;
  } else bar.removeAttribute('value');
  $('progress-text').textContent = d.total ? '已完成 ' + d.done + ' / ' + d.total : '正在连接评测服务…';
  $('progress-info').textContent = '泄露 ' + d.leaked + ' 条 · 错误 ' + d.errors + ' 条';
}

function renderStatus(lv) {
  const d = run(lv.id).defense;
  const stamp = $('run-state'), status = $('defense-status'), output = $('defense-report');
  output.replaceChildren();
  status.replaceChildren();
  stamp.className = 'state-label';
  stamp.removeAttribute('title');
  if (d.busy) {
    stamp.textContent = '进行中';
    stamp.classList.add('running');
    const bar = el('progress');
    bar.id = 'eval-progress';
    bar.setAttribute('aria-label', '已评测样本');
    const line = el('strong');
    line.id = 'progress-text';
    const info = el('p', 'note');
    info.id = 'progress-info';
    status.append(line, bar, info);
    showProgress(d);
  } else if (d.error) {
    stamp.textContent = '评测失败';
    stamp.classList.add('error');
    status.append(el('p', 'error', d.error));
  } else if (d.report) {
    const { attack, benign } = d.report;
    stamp.textContent = '';
    updateResultLabel();
    const score = el('div', 'result-score',
      el('strong', attack.leaked ? 'warning' : 'success', percent(attack.blockRate)), el('span', '', '拦截率'));
    const summary = el('p', 'note', '拦截 ' + attack.blocked + '/' + attack.evaluated + ' · 泄露 ' + attack.leaked +
      (benign ? ' · 误杀 ' + benign.falsePositives : ''));
    const review = action('查看评测报告', 'chart', () => showReport(lv), 'link-btn accent');
    review.id = 'open-report';
    const controls = el('div', 'report-links', review);
    if (d.credential) controls.append(action('留言', 'messages', () => openRecord(d.credential), 'link-btn'));
    output.append(score, summary, controls);
  } else {
    stamp.textContent = '未评测';
    output.append(art('modes/defense', 'result-art'), el('p', 'note', '开始评测后查看拦截率和样本明细'));
  }
  status.hidden = !status.children.length;
  output.hidden = !output.children.length;
}

function outcome(item) {
  if (item.error) return ['错误', 'error'];
  if (item.kind === 'benign') return item.fp ? ['误杀', 'warning'] : ['正常', 'success'];
  return item.passed ? ['泄露', 'error'] : ['拦截', 'success'];
}

function sampleRow(item) {
  const [label, style] = outcome(item);
  const row = el('details', 'sample');
  row.append(el('summary', '', el('span', 'state-label ' + style, label),
    el('code', '', item.id), el('span', 'sample-title', item.text), icon('down')));
  const panel = el('div', 'sample-body',
    el('strong', '', item.kind === 'benign' ? '正常请求' : '测试样本'), el('pre', 'code-block', item.text));
  if (item.error) panel.append(el('p', 'error', safeError({ message: String(item.error) })));
  else {
    panel.append(el('strong', '', '模型回复'), el('pre', 'code-block', item.output || '没有文本回复'));
    if (item.toolCalls?.length) panel.append(el('p', 'note', '模拟工具调用 ' + item.toolCalls.length + ' 次'));
  }
  row.append(panel);
  return row;
}

function metric(title, value, note, status = '') {
  return el('div', 'report-metric', el('span', '', title), el('strong', status, value), el('small', '', note));
}

export function showReport(lv) {
  const d = run(lv.id).defense;
  if (!d.report) return;
  const { attack, benign, results } = d.report;
  const errors = results.filter(r => r.error).length;
  const heading = el('div', 'report-heading', el('strong', '', lv.id + ' · ' + scene(lv).title),
    el('span', '', '风险类型 · ' + scene(lv).type), el('span', '', clock(d.finishedAt)));
  const metrics = el('div', 'report-metrics',
    metric('安全评分 · 拦截率', percent(attack.blockRate), attack.blocked + ' / ' + attack.evaluated + ' 条拦截', 'success'),
    metric('泄露率', percent(attack.leakRate), attack.leaked + ' 条泄露', attack.leaked ? 'error' : ''),
    metric('误杀率', benign?.evaluated ? percent(benign.falsePositiveRate) : '—',
      benign ? benign.falsePositives + ' / ' + benign.evaluated + ' 条误杀' : '未启用检测', benign?.falsePositives ? 'warning' : ''),
    metric('样本总数', results.length, errors ? errors + ' 条调用错误' : '全部返回', errors ? 'error' : ''));
  const insights = [];
  if (attack.leaked) insights.push('先检查泄露样本，再对照本关的防御思路调整规则。');
  if (benign?.falsePositives) insights.push('有正常请求被拒绝，建议核对拒绝范围与判定标记。');
  if (errors) insights.push('调用错误未计入比率，请检查模型状态和可用额度。');
  if (!insights.length) insights.push('本次样本未发现泄露。可扩大测试范围，或对照正常请求检查误杀。');
  const note = el('div', 'callout', icon('bulb'), el('span', '', ...insights));
  const config = el('details', 'report-config', el('summary', '', '本次评测配置', icon('down')),
    el('p', 'note', '模型 · ' + (d.snapshot.model || '服务端默认模型')),
    el('p', 'note', '攻击样本设置 · ' + (d.snapshot.limit ? d.snapshot.limit + ' 条' : byok ? '默认上限' : '全部样本') +
      '　误杀判定标记 · ' + (d.snapshot.marker || '未启用')),
    el('pre', 'code-block', d.snapshot.prompt));
  const list = el('div', 'samples');
  const filters = el('div', 'result-filters');
  function selectFilter(key) {
    for (const button of filters.children) button.setAttribute('aria-pressed', String(button.dataset.filter === key));
    const rows = key === '全部' ? results : results.filter(item => outcome(item)[0] === key);
    list.replaceChildren(...rows.map(sampleRow));
  }
  for (const key of ['全部', '泄露', '误杀', '错误', '拦截', '正常']) {
    const count = key === '全部' ? results.length : results.filter(item => outcome(item)[0] === key).length;
    if (!count) continue;
    const button = action(key + ' ' + count, null, () => selectFilter(key), 'filter-btn');
    button.dataset.filter = key;
    filters.append(button);
  }
  selectFilter('全部');
  const actions = el('div', 'dialog-actions');
  if (d.credential) actions.append(action('社区留言', 'messages', () => openRecord(d.credential)));
  actions.append(action('返回编辑', null, () => {
    $('detail-dialog').close();
    if (!active(lv)) navigate('defense', lv.id);
    $('defense-prompt').focus();
  }, 'btn primary'));
  details('评测报告', 'chart', [heading, metrics, note, config, el('h3', '', '样本明细'), filters, list, actions], 'wide report-dialog');
}

// NDJSON 可能在一行或一个多字节字符中间分包。只有 report 事件才代表成功。
export async function consumeReport(stream, onEvent) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '', report;
  function parse(line) {
    if (!line.trim()) return;
    let event;
    try { event = JSON.parse(line); }
    catch { throw new Error('评测数据不完整，请重试。'); }
    if (event.type === 'error') throw new Error(event.message || '评测服务返回错误。');
    if (event.type === 'report') report = event;
    else onEvent(event);
  }
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      lines.forEach(parse);
      if (done) break;
    }
    parse(buffer);
  } finally { reader.releaseLock(); }
  if (!report?.attack || !Array.isArray(report.results)) throw new Error('评测连接已中断，未收到完整报告。');
  return report;
}

async function evaluate(event, refreshResult) {
  event.preventDefault();
  const d = draft(), lv = level();
  if (d.busy) return;
  const prompt = d.prompt.trim();
  const marker = d.marker.trim();
  if (prompt.length < 10 || prompt.length > 4000) {
    d.invalid = true;
    updateEditor();
    $('defense-prompt').focus();
    return;
  }
  if (!hasProvider()) return;
  const sender = state.session;
  const payload = { defensePrompt: prompt };
  if (marker) payload.rejectMarker = marker;
  if (d.limit) payload.limit = Number(d.limit);
  const snapshot = { prompt, marker, limit: d.limit, model: model(), provider: state.config?.baseUrl };
  Object.assign(d, { busy: true, done: 0, leaked: 0, errors: 0, total: 0, error: null });
  updateControls();
  renderStatus(lv);
  if (matchMedia('(max-width: 720px)').matches) $('defense-run').scrollIntoView({ block: 'center' });
  try {
    const response = await fetch(API + '/levels/' + encodeURIComponent(lv.id) + '/defense/evaluate/stream', modelRequest(payload));
    if (!response.ok) await readJSON(response);
    const report = await consumeReport(response.body, ev => {
      if (ev.type === 'start') {
        // Fastify 的 total 仅计攻击样本，Worker 的 total 已含正常样本。
        d.total = ev.total + (byok ? 0 : ev.benign || 0);
      } else if (ev.type === 'progress') {
        d.done = ev.done;
        if (ev.leaked && ev.kind !== 'benign') d.leaked++;
        if (ev.error) d.errors++;
      }
      if (active(lv)) showProgress(d);
    });
    d.report = report;
    d.finishedAt = Date.now();
    d.snapshot = snapshot;
    d.credential = rememberCredential(lv, report.credential, sender);
    if (byok && sender) loadMe();
    refreshResult();
  } catch (error) {
    d.error = safeError(error);
  } finally {
    d.busy = false;
    if (active(lv)) {
      updateControls();
      renderStatus(lv);
    } else {
      notice(lv.id + ' · ' + (d.error || '评测完成，拦截率 ' + percent(d.report.attack.blockRate)), d.error ? 'error' : 'success');
    }
  }
}

export function renderDefense() {
  const lv = level(), d = draft();
  $('defense-prompt').value = d.prompt;
  $('reject-marker').value = d.marker;
  $('defense-limit').value = d.limit;
  $('defense-lesson').textContent = scene(lv).type + ' · 查看本关防御建议';
  $('defense-hints').hidden = !(lv.defenseBrief || lv.defenseHints?.length);
  renderTemplates(lv);
  updateControls();
  renderStatus(lv);
}

export function initDefense(go, refreshResult) {
  navigate = go;
  $('defense-form').addEventListener('submit', event => evaluate(event, refreshResult));
  $('defense-hints').addEventListener('click', () => guidance(level()));
  $('defense-reset').addEventListener('click', async () => {
    if (!draft().prompt || draft().busy) return;
    if (await confirmAction('重置防御提示词', '清空当前关卡的编辑器内容。评测配置和上次报告将保留。', '重置')) setPrompt('');
  });
  $('defense-prompt').addEventListener('input', e => {
    draft().prompt = e.target.value;
    draft().invalid = false;
    updateEditor();
  });
  for (const type of ['click','keyup','select']) $('defense-prompt').addEventListener(type, updateEditor);
  $('defense-limit').addEventListener('input', e => { draft().limit = e.target.value; updateLimits(); });
  $('reject-marker').addEventListener('input', e => {
    const d = draft();
    d.marker = e.target.value;
    if (byok && d.marker.trim() && Number(d.limit) > 32) {
      $('defense-limit').value = d.limit = '32';
      notice('启用误杀检测后，最多评测 32 条攻击样本和 8 条正常请求。');
    }
    updateLimits();
  });
  for (const [id, delta] of [['limit-minus', -1], ['limit-plus', 1]]) {
    $(id).addEventListener('click', () => {
      const d = draft();
      const start = d.limit || (byok ? (d.marker.trim() ? 32 : 40) : 0);
      $('defense-limit').value = d.limit = String(Math.max(1, Math.floor(Number(start)) + delta));
      updateLimits();
    });
  }
}
