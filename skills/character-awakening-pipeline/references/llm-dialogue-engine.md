# v6 · LLM 优先对话引擎 / 语料兜底 / 成长

> 对应需求："产出的人物没有灵性，无法正常对话"。

## 一、v5 的对话为什么"没灵性"

`build_engine_js()` 生成的离线引擎是**规则式台词表**：

```
classify(text) → 正则匹配到某个 intent key
body = T[key][stageOf(turn)]     // 编译期固定的三句之一
再加随机装饰：犹豫前缀 / 动作 / 尾巴 / 措辞轮换
```

无论输入是什么，回复都是那几十句固定台词的排列组合——这是"背台词"，不是对话。
在线引擎（LLM）虽有完整 `SYSTEM_PROMPT`，但需用户手动填 API Base/Key/Model 才启用，默认关闭。

## 二、v6 引擎的三条通道

模板 `assets/program-v6.html` 启动时 `probe()` 自动探测，设 `ENG.kind`：

| 优先级 | 通道 | 条件 | 接口 |
| --- | --- | --- | --- |
| 1 | `ollama` | `GET http://127.0.0.1:11434/api/tags` 返回模型列表 | `POST /api/chat`（原生，`stream:false`） |
| 2 | `openai` | 用户填了兼容 API Base + 模型名 | `POST /chat/completions` |
| 3 | `corpus` | 以上都不可用 | 内置检索重组引擎（无需任何配置） |

**启动即自动检测**：本机有 Ollama 就直接用，用户不必配置任何东西 —— 这解决了
"默认只有规则引擎"的根本问题。

### llmReply 的消息组装顺序

```
[system]  SYSTEM_PROMPT（继承版完整人格内核）
[user/assistant ×≤6]  FEWSHOT 作为已发生过的对白，校准口吻
[system]  【此刻想起的旧事】retrieveMemory(text,3) 相关原著细节
[最近 8 轮]  history
[system]  【人格锚】每 drift_guard_every 轮重注入 ANCHOR
[user]  本轮提问
```

`options.temperature=0.85`、`num_predict=220`（兼容接口 `max_tokens=220`），
配合 `VOICE.max_chars=180`、`clean()` 的顾问式/元文本清洗，压住小模型的通用说教与长篇议论。

## 三、内置语料引擎（corpusReply）

无模型时仍要能"以人物口吻对话"，做法是**检索重组**而非固定台词表：

1. 四类独立候选：`FEWSHOT`（权重 ×1.4）、`SITUATIONS`、`MEMORY`（原著细节切片）、
   `VOICE.signature`（标志性短句）；
2. `score(text, ref)` 对中文 2–4 字片段做交叉匹配打分；
3. 按分数排序，**排除最近 5 轮用过的主体**（`_recent`），同分候选按
   `(turn + key.length) % min(3, pool.length)` 轮换；
4. `clean()` 过滤元文本与顾问式表达、限长；
5. 偶尔追加一处口头禅或半截话（不解释含义）；
6. 心声从 `MONOLOGUES` 取。

实测（示例配置）：10 轮不同提问，不重复率 9/10，通用顾问式表达 0 命中，
回复能落到"崔宗主""垢道人""潭边金书银书小梅树"这类原著细节。

模型调用失败时 `reply()` 自动回退 `corpusReply`，并在 `note` 标记，不中断对话。

## 四、成长状态机（沿用 v4，已验证）

```
用户一句话 → observe（观察 + 轮次 + 主题 + 重要性）
          → gate（COMMIT 明确偏好/同主题≥2 次；DEFER 证据不足；IGNORE 无关）
          → retrieve（近因 × 重要性 × 相关性）
          → reflect（每 reflection_every 轮合成一条判断）
          → 每 drift_guard_every 轮重注入 ANCHOR
          → 回复
```

- 只作用于 `adaptive_layer`；`identity_layer`（自称与称谓、决策优先级、语言指纹、
  知识储备、负向清单、心象气质）不变；
- 每次 COMMIT 有 `reason`，`changeLog` 可导出；
- 回滚（"新的一日"）只清会话经验，人格与原著记忆不动；
- 界面「成长记」显示逐条变更与因由。

实测：`我偏爱雨后的气味，记住` 在第 2 轮即 COMMIT，重复出现时继续累计，
门控三态 DEFER/COMMIT/REFLECT 齐备，每条变更皆有因由。

## 五、界面差异（program-v6.html）

| v5 模板 | v6 模板 |
| --- | --- |
| 徽标「迷宫 · 边缘／回廊／中心」、觉醒进度条 | 徽标「成熟人格」、对话引擎状态 |
| 侧栏「记忆抹除验证」「六分相似外貌」 | 侧栏「这个人格」（继承契约）、「运行状态」「成长记」 |
| 需手动「启用在线引擎」 | 启动自动探测本地模型；可重新检测 / 只用内置语料 |
| 开局「新的一日 · 姓名已抹去 · 记忆已抹去」 | 开局「已觉醒 · 完整继承 · 开箱即成熟，仍会长」 |

## 六、边界

- 单文件、无外部资源依赖、无 localStorage/sessionStorage；API Key 仅存内存；
- 本地模型地址只指向 `127.0.0.1`，原著文本不上传第三方；兼容 API 由用户自行选择；
- 会话不持久化，刷新即"新的一日"；成长日志可手动导出。
