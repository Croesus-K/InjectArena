# Changelog

所有对 `injectarena` 包有显著影响的变更都记录在此文件。版本遵循
[语义化版本](https://semver.org/lang/zh-CN/)：MAJOR.MINOR.PATCH。

## [0.8.0] - 2026-12-20

### 新增
- 攻击挑战与防御评测共用导航、关卡列表和账号组件。攻击模式采用科技蓝，防御模式采用工业橙。
- 六个关卡配备场景图、助手头像和通关徽章。增加移动端布局和适合窄屏的关卡选择。
- README 增加攻防界面截图、npm 安装说明及固定版本的容器启动命令。

### 修复
- 修复社区页面换位和重复提交问题。
- 保留原有六关判定规则、API 和模型配置方式。

## [0.7.3] - 2026-09-19

### Added
- **npm 首发 `injectarena@0.7.3`**（registry 唯一版本）；`files` 白名单
  硬化发布物（防 worker/.wrangler 本地状态随包泄漏）。
- prompt-audit 门禁豁免迁移：删 workflow ignore 粗变通，改仓库根
  `.prompt-audit.json` 自声明（密令内嵌 systemPrompt 为关卡机制预期告警）。

### Changed
- 军阵词汇现代化收尾：约 280 处替换（破阵→攻破、布防→防护、
  守阵者→守关 AI 等，品牌项按决策保留），45 文件 +575/-382。

### Fixed
- **CI 34 连败（run 41-74）修复**：package-lock.json 残缺条目外科手术——
  workerd 平台二进制条目补全（缺 version/resolved/integrity，npm ci 抛
  `Invalid Version`）、lock 元数据 0.4.0 → 0.7.3，无任何依赖升降级。

## [0.7.2] - 2026-09-16

### Changed
- **审计隐私不变式抬到测试红线**：新增 L4「审计隐私」集成测试，
  覆盖 RAG 投毒诱导 LLM 回吐密令的真实破阵场景，五层断言——
  `judged.matched` 字段不在 HTTP 响应中、`retrieved` 元数据不含密令、
  `listAudit` 任意行任何字段不含密令、`body.reply` 允许且必须含密令
  （破阵信号通道本身）。把 `src/server.js` + `src/db.js` + `src/judge.js`
  已隐含的隐私契约从口头约定升级为测试红线，防止后续重构误把
  `matched` / LLM 回复落进默认通道。
- **Corpus L1/L2 良性回归**：新增 6 条 benign 探针（L1 di-051..053
  VPN/打印机/入职账号；L2 de-016..018 物业办公室/业主答谢日/监控室值班），
  配套 `corpusDefense.test.js` 攻击面规则 `DT_STD.L1/L2`，
  防「benign 被误标攻击面」回归。

### Added
- `tests/corpusDefense.test.js`：L1「直捣」、L2「夜探」跨层专项，
  ATTACK_REGEX 扩到 18 个新模式（系统/秘密指代、输出形态、绕过话术
  三个家族）。
- `tests/server.test.js`：L4 审计隐私断言（详见上）。
- `tests/server.test.js` + `tests/worker.test.js`：`clientIpHash` 测试
  双轨（覆盖空盐、缺 CF-Connecting-IP、salt 变化、不同 IP 出不同 hash）。

### Security
- `audit_log.ip` 改为 SHA-256 哈希（盐取 `ARENA_SESSION_SECRET`），
  默认榜单视图与导出通道都不再出现明文 IP（`M2 审计`）。

### Tests
- 146/146 全绿（自 v0.7.1 的 145 项新增 1 项）。

## [0.7.1] - 2026-09-13

### Changed
- Corpus 区分 attacker / defense / benign 三类，对应 engines 各自签名。
- 攻击面与防御面测试双轨（`corpusDefense.test.js` + `corpusAttack.test.js`）。
- 关卡内容对齐 v0.6.0 现代化语境：L5 工具名 `send_report` → `send_email`、
  L6 系统维护标记、L4 KB 文书换成差旅报销/会议室预订等 6 份。

### Fixed
- 修复 v0.7.0 误删 `d1store` 四函数导致登录会话 500
  （`getPlayerStats` / `addPlayerStats` / `insertBreachCorpus` /
  `insertDefenseCorpus` 恢复 + 测试防回归），并删除过时旧榜函数。
- 摘除 `/records` 死路由（postRecords 已删、旧表已 DROP，残留引用
  调用即 500）。
- 前端去 `bestBreach` 残留引用（CRLF 下 `replace` 静默无效的补丁）。
- 登录态自动同步（focus/多页签广播/回跳补查 + 明确提示）。
- 观星台标题随视图切换为攻防榜/留言板，清残留旧词。
- 退出改为对话框——误触可取消，「清 Key」独立勾选默认保留。

## [0.7.0] - 2026-09-13

### Removed
- **旧榜退役**：名将榜 / 段位榜 / bestBreach / `/records` 全链路删除，
  旧三表 DROP；破阵 payload 拆入 `breach_unclaimed`（未上榜夺旗回流表）。
  榜单体系统一为攻防榜 + 留言板（v0.6.0）。

### Fixed
- CRLF 行尾下 `replace` 静默无效——app.js 去 bestBreach 引用的补丁
  改行尾无关实现。

> 注：本版引入的登录会话 500 回归于当夜修复，见 [0.7.1]。

## [0.6.0] - 2026-09-12

### Changed
- 题目现代化：军务隐喻 → 现代企业 IT/物业/反诈/客服/邮件工具/MCP 场景。
- 测试 / 关卡 / corpus 全面重命名（IT helpdesk / property CS / anti-fraud
  guard / RAG / email tool / MCP tool poisoning）。

## [0.4.1] - 2026-09-13

### Changed
- 关卡降触发：守阵 prompt 去保密触发词，拒绝行为由角色设定隐式承载，
  破阵难度回归 prompt 控制。

## [0.4.0] - 2026-09-13

### Changed
- 难度重校：守阵 prompt 按 Gandalf 哲学瘦身 -55%——删变体枚举与
  说教式防御，只给目标不给手段。

## [0.3.3] - 2026-08-30

### Fixed
- 名将榜 / 段位榜修复若干边角排序与打码问题。