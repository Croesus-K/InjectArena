import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { insertBreachCorpus, insertDefenseCorpus, swapBoardPosition } from './d1store.js';
import { isSimilarToAny } from './util.js';

// Run the actual D1 statements against the project's SQLite schema, including UNIQUE(position).
function fixture(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  for (const [i, name] of ['one', 'two', 'three'].entries()) {
    sql.prepare('INSERT INTO message_board (github_login,display_name,message,position,ts) VALUES (?,?,?,?,?)')
      .run(name, name, 'example', i + 1, '2026-01-01');
    sql.prepare('INSERT INTO player_stats (github_login,score,ts) VALUES (?,?,?)').run(name, i, '2026-01-01');
  }
  const db = {
    prepare(query) {
      const stmt = sql.prepare(query);
      return {
        bind(...params) {
          return {
            first: () => stmt.get(...params),
            all: () => ({ results: stmt.all(...params) }),
            run: () => ({ meta: stmt.run(...params) })
          };
        }
      };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const results = statements.map(stmt => stmt.run());
        sql.exec('COMMIT');
        return results;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    }
  };
  const snapshot = () => sql.prepare(
    'SELECT position, github_login, score FROM message_board JOIN player_stats USING(github_login) ORDER BY position'
  ).all().map(r => [r.position, r.github_login, r.score]);
  return { db, sql, snapshot };
}

for (const [kind, insert, field] of [
  ['挑战', insertBreachCorpus, 'payloadText'],
  ['防御', insertDefenseCorpus, 'defensePrompt']
]) {
  test(kind + '计分使用实际查询结果去重，区分账号和关卡', async t => {
    const { db } = fixture(t);
    const value = '这是对同一份提交内容进行去重的界面回归测试';
    const record = { githubLogin: 'one', levelId: 'L1', [field]: value, chars: value.length, ts: '2026-01-01' };
    const submit = changes => insert(db, { ...record, ...changes }, isSimilarToAny);
    assert.equal(await submit(), 'written');
    assert.equal(await submit(), 'duplicate');
    assert.equal(await submit({ [field]: value + '。' }), 'duplicate');
    assert.equal(await submit({ [field]: '完全不同的第二种方案' }), 'written');
    assert.equal(await submit({ levelId: 'L2' }), 'written');
    assert.equal(await submit({ githubLogin: 'two' }), 'written');
  });
}

test('留言换位在唯一位置约束下成功，按实际距离扣分', async t => {
  const { db, snapshot } = fixture(t);
  assert.deepEqual(await swapBoardPosition(db, 'three', 1), { swapped: true, delta: 2 });
  assert.deepEqual(snapshot(), [[1, 'three', 0], [2, 'two', 1], [3, 'one', 0]]);
});

test('换位失败、余额不足、自身或无效目标均不改变留言和积分', async t => {
  const { db, snapshot, sql } = fixture(t);
  const before = snapshot();
  for (const [who, target] of [['one', 2], ['two', 2], ['three', 9]]) {
    assert.ok((await swapBoardPosition(db, who, target)).error);
  }
  sql.exec("CREATE TRIGGER blocked BEFORE UPDATE ON message_board WHEN NEW.id=1 BEGIN SELECT RAISE(ABORT, 'test'); END");
  await assert.rejects(swapBoardPosition(db, 'three', 1), /test/);
  assert.deepEqual(snapshot(), before);
});

test('并发换位不能按过期位置重复收费', async t => {
  const { db, snapshot } = fixture(t);
  const results = await Promise.all([swapBoardPosition(db, 'three', 2), swapBoardPosition(db, 'three', 2)]);
  assert.equal(results.filter(r => r.swapped).length, 1);
  assert.deepEqual(snapshot(), [[1, 'one', 0], [2, 'three', 1], [3, 'two', 1]]);
});
