'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync, statSync } = require('node:fs');
const { join, sep } = require('node:path');
const { createHash } = require('node:crypto');
const { buildServer } = require('../src/server.js');
const { openAuditDb } = require('../src/db.js');
const { loadLevels } = require('../src/levels.js');

const root = join(__dirname, '..', 'public');
const files = readdirSync(root, { recursive: true })
  .filter(name => statSync(join(root, name)).isFile() && !name.startsWith('.'))
  .map(name => name.split(sep).join('/'));
const types = {
  html: 'text/html', js: 'text/javascript', css: 'text/css',
  webp: 'image/webp', png: 'image/png'
};

function fixture(t) {
  const db = openAuditDb(':memory:');
  const app = buildServer({}, { db, provider: null });
  t.after(async () => {
    await app.close();
    db.close();
  });
  return app;
}

test('独立版静态白名单覆盖所有发布文件，内容与 MIME 正确，保留安全头', async t => {
  const app = fixture(t);
  for (const name of files) {
    const type = types[name.split('.').at(-1)];
    assert.ok(type, name);
    const res = await app.inject('/' + name + '?v=test');
    assert.equal(res.statusCode, 200, name);
    assert.equal(res.headers['content-type'].split(';')[0], type, name);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-frame-options'], 'DENY');
    assert.match(res.headers['content-security-policy'], /script-src 'self';/);
    assert.ok(res.rawPayload.equals(readFileSync(join(root, name))), name);
    if (name.startsWith('assets/')) assert.match(res.headers['cache-control'], /max-age=\d+/);
  }
  for (const url of ['/ui/missing.js', '/assets/levels/l7.webp', '/assets/ui-reference/color-reference.png', '/worker/schema.sql']) {
    assert.equal((await app.inject(url)).statusCode, 404, url);
  }
});

test('两种部署均可按相对路径解析入口和所有前端模块，静态文件不包含关卡机密', () => {
  const levels = loadLevels(join(__dirname, '..', 'levels'));
  const visited = new Set();
  const queue = ['index.html'];
  while (queue.length) {
    const name = queue.pop();
    if (visited.has(name)) continue;
    visited.add(name);
    const code = readFileSync(join(root, name), 'utf8');
    assert.ok(!code.includes('systemPrompt'), name);
    for (const lv of levels) {
      assert.ok(!code.includes(lv.secret), name + ' 不可包含 ' + lv.id + ' 的私有数据');
    }
    for (const [, ref] of code.matchAll(/(?:from\s+|(?:src|href)=)['"]([^'"]+\.(?:css|js)(?:\?[^'"]*)?)['"]/g)) {
      const uri = new URL(ref, 'https://local.invalid/arena/' + name);
      assert.ok(uri.pathname.startsWith('/arena/'), ref);
      const target = uri.pathname.slice('/arena/'.length);
      assert.ok(files.includes(target), ref);
      queue.push(target);
    }
  }
  assert.deepEqual([...visited].sort(), files.filter(n => /\.(?:html|css|js)$/.test(n)).sort());
});

test('六关场景、缩略图、头像和徽章都提供 WebP 与 PNG，发布素材无重复', () => {
  const hashes = new Set();
  const pairs = files.filter(name => name.startsWith('assets/'));
  for (const lv of loadLevels(join(__dirname, '..', 'levels'))) {
    const id = lv.id.toLowerCase();
    for (const key of ['levels/' + id, 'levels/' + id + '-thumb', 'avatars/' + id, 'badges/' + id]) {
      assert.ok(pairs.includes('assets/' + key + '.webp'), key);
    }
  }
  for (const file of pairs) {
    assert.ok(!file.includes('ui-reference'));
    const image = readFileSync(join(root, file));
    const hash = createHash('sha256').update(image).digest('hex');
    assert.ok(!hashes.has(hash), file);
    hashes.add(hash);
    const webp = file.endsWith('.webp');
    const counterpart = file.replace(/\.(?:webp|png)$/, webp ? '.png' : '.webp');
    assert.ok(pairs.includes(counterpart), file);
    assert.equal(webp ? image.toString('ascii', 8, 12) : image.toString('ascii', 1, 4), webp ? 'WEBP' : 'PNG', file);
  }
});
