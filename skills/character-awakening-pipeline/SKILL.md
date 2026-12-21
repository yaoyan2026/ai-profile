---
name: character-awakening-pipeline
description: 小说人物「完整继承 → 编译期自动觉醒训练 → 封装为开箱即成熟、可对话、能继续成长的独立人格程序与独立 skill」的一体化流水线 v6。与 v5「抹除身份 + 随机分化」相反：v6 完整继承原角色的一切特点与风格（姓名、身份、经历、关系、名场面、口头禅、语言指纹、性子里的矛盾、心象），并在此基础上升级为立体、能推演新情境的成熟角色。Stage 1 按继承契约 heritage 取全量人物细节；Stage 2 由流水线在**编译期自动完成觉醒训练**（生成成熟自我认知、few-shot 对白、情境-反应映射、心声库、原著记忆索引，本地有 Ollama 时还会自动扩写训练样本），无需用户陪聊训练；Stage 3 封装为 LLM 优先的单文件对话程序（自动探测本地 Ollama / 兼容 API，失败回退检索重组式内置语料引擎），产出即可正常对话，并保留 v4 成长状态机作为持续成长。触发词：人物升级、继承角色、人物蒸馏、角色提取、有血有肉、原角色升级版、让人物活过来、意识觉醒、自动训练、可对话人格、成熟角色、继续成长、persona pipeline、character awakening、character distillation。
trigger: 人物升级、继承原角色、蒸馏人物、提取小说人物、人物卡、角色卡、人设提取、有血有肉、让人物活过来、意识觉醒、觉醒训练、自动训练、可对话人格、成熟角色、继续成长、角色封装、做成独立程序、persona pipeline、character awakening
version: 8.0.0
display_name: 人物觉醒流水线 v8.0（完整继承→编译期自动觉醒→成熟可对话→持续成长→剧团工坊：原创化改造＋独立人生＋角色库＋派工台）
---

# 人物觉醒流水线 v6（character-awakening-pipeline）

## 0 · 这是什么，以及为什么改

把「从小说中**完整继承**一个角色的一切特点与风格 → 在编译期**自动完成觉醒训练** → 产出一个**开箱即成熟、能正常对话、还能继续成长**的独立人格程序与独立 skill」固化为可执行流水线。

**v6 是对 v5 的方向性修正**，起因是 v5 实际不好用，有三个根因：

| 症状 | v5 根因 | v6 做法 |
| --- | --- | --- |
| 产出人物**没灵性、无法正常对话** | 默认走离线**规则引擎**：`classify()` 用正则分意图，从编译期固定的台词表 `T[key][stage]` 取一句，加随机装饰。无论如何打磨都是"背台词"；LLM 要手动填 API 才启用 | **LLM 优先引擎**：启动自动探测本机 Ollama，命中即用完整人格 Prompt + few-shot + 检索记忆驱动；也支持兼容 API；都不可用时回退**检索重组式语料引擎**（不再是固定台词表） |
| **原角色特色浮于表面** | G3-6 强制把姓名、绰号、作品名、人物名、地名、名场面全部当 `identity_markers` 清除；`erasure` 清掉自传性记忆与关系；只剩抽象的"形式层 DNA"（语言指纹、决策优先级） | **完整继承**：身份、经历、关系、名场面、口头禅及来由、`speech` 全文、`dialogue_rules`、`contradictions`、`imagery`、`priority_rule` 等全部带回人格与记忆索引 |
| **要陪它聊若干轮才觉醒、像"需要训练再使用"** | 迷宫 `stageOf(turn)` 渐进（边缘→回廊→中心），开局是"第一次睁眼、不记得来历"的懵懂状态；成长状态机也要用户一句句喂经验才显现 | **编译期自动觉醒**：训练在产出前完成并固化（自我认知 / few-shot / 情境反应 / 心声 / 原著记忆），`stageOf` 恒为"中心（成熟）"；成长状态机只作**成熟角色的持续成长**，不是使用前提 |

**v1→v6 演进**

| 版本 | 关键能力 |
| --- | --- |
| v1–v3 | 三阶段编排 + 门禁；姓名抹除、seed 新身份、随机新生性情；六层二十四维抽取、生活的残留、遐想碎片、G4 人格忠实度 |
| v4 | 完整人生轨迹与弧光、五层记忆、COMMIT/DEFER/IGNORE 成长状态机、G5 |
| v5 | 人物小传、六分相似外貌与绘图提示词、G6 |
| **v6** | **方向反转**：完整继承原角色 + 编译期自动觉醒训练 + LLM 优先对话引擎 + 产出即成熟 + 继承化改写（旧配置平滑升级）+ G7 门禁 |
| **v6.2** | **健壮性加固**：全链路分层超时、可中断、并发上限、try/finally 解锁、连续失败自动降级、存活看门狗；G7 增「健壮性硬校」，杜绝产出程序「页面无响应」 |
| **v6.3** | 配套交互工作台改为不可跳步顺序路径；自我训练成果与对话结果共同定稿「全新人物成果」，对话栏直连本地 Ollama |
| **v6.4** | 自我训练 100→50 轮 + 四重负载削峰（轮间让出 / `num_predict` 收紧 / 8 分钟上限 / 服务端最小间隔），守护式启动脚本 |
| **v6.5** | 配套工作台扩为 8 步：觉醒后新增**知识库**（电子书切片检索，按情境/按提问注入训练与对话）；成果栏改用**七段式写实外貌与绘图提示词**（真实肌理、颗粒质感），并新增**按提示词生成人物图片** |
| **v6.6** | 修复「页面无响应」（禁缓存防新旧版本混用、看门狗仅在真无在途任务时判卡死、大文件分块让出主线程、超时对齐）；按附件模板新增**六类视觉元素提取表**（归一表/置信度/证据/静态+视频提示词/四类负向词/动静分离）；**本地出图先译英文**再生成；三端封装（Windows EXE / 安卓 APK / 苹果 PWA） |
| **v6.7** | 全流程 BUG 修复（页签高亮、版本自检去 sessionStorage、独立程序复制兜底、外链协议校验、图片 MIME、版本统一）；界面整体美化（吸顶毛玻璃头、8 步网格进度、三级按钮、移动端适配与暗色重写，三端共用）；安卓壳补文件选择器与示例图，三端产物同步重建 |
| **v6.8** | 修复本地大模型连不上（桥接优先 + 直连多候选 + 自定义地址 + file:// 403 CORS 诊断）；根治页面无响应（版本自检改软提示不强制刷新、对话排队 12s 超时降级、模型排序避开 56B 大模型）；原著输入上限 90 万→300 万字（首尾+32段采样）；蒸馏精细还原（修复引号内断句 bug 使对白提取 0→40 条、角色原句细节池、证据卡引用真实台词） |
| **v6.9** | 知识库拆为**三类**：① 手动添加、② 人物自有（蒸馏时自动从原著提取「角色知道的信息与掌握的本事」入库）、③ 外部知识（按人物设定线索如「熟知四书五经」**自行联网检索**典籍常识补全）；三类独立控制注入训练/对话，各自在 System 概览里区分来源。新增桥接 `/api/kb/enrich`（联网抓摘要 + 本地模型整理通识，95s 时间盒 + 逐主题降级 + 去重）。⑧ 人物图片栏**默认本地大模型一键出图**（本地 SD WebUI + 本地大模型译英文提示词），参数预置、无需填写，高级项折叠 |
| **v7.0** | **全按钮点击反馈修复**（"点了没反应"根治）：根因不是绑定丢失而是状态守卫静默失败。修复步骤条 ②③④ 未蒸馏时 `cardDraft` 隐藏导致点击无反应（改为先显示正确卡片 + 明确提示）；蒸馏稿写回/恢复/下载、导出类、对话栏、训练停止、图片下载等所有 `if(S.xxx)` 静默 return 补 toast；末尾统一兜底包裹所有按钮 onclick，异常时 toast「操作未完成」并解锁按钮，保证"点了必有反馈"。新增 `test-buttons.js` DOM stub 回归 |
| **v8.0** | **剧团工坊**（让角色真正"活过来"并能上工），在 ⑧ 成果之后新增四个区块，方向是**灵魂保留＋外壳全换**：⑨ **原创化改造**（外壳置换：姓名/时代/世界观/身份职业/身边关系/器物地点全部原创，支持女性角色；记忆分四层：清晰/模糊/似曾相识/已抹除；**原创度检测**从姓名标识、专有名词、台词原句、关系结构、情节结构五维量化与原著重合，给 0–100 分与可发表性判断）；⑩ **独立人生**（觉醒之后的训练、对话、上工、想通都作为**亲历事件**写入新生履历，阶段 初醒→立足→行事→自成一格 自动推进，履历进对话 System，角色自己记得）；⑪ **角色库**（多角色保存/调用/对比/迭代，同角色复用时履历继续累积，可导出导入 JSON，角色卡可直接贴进作品）；⑫ **派工台**（写台词/写场景/演对手戏/入戏反应，走本地大模型，未连接时规则骨架兜底，每次上工记进履历）。新增 `10-reborn.js`/`11-newlife.js`/`12-roster.js`/`13-studio.js` 与 `test-v8.js` |

> v5 抹除式能力**完整保留为 legacy**：`--mode erasure` 走原有 v5.0.0 全流程（默认已是 `inherit`）。两套互不干扰。

## 1 · 输入契约

核心必填（v6 精简）：`name`、`source`、`identity_core`、`speech`、`signature_lines`、`priorities`、`relations`、`knowledge`、`negative`、`selfcheck`。

**`heritage`（继承契约）是 v6 的关键输入**，越完整，继承保真度越高（缺失项由已有字段自动派生，但厚度受限）：

| 字段 | 内容 |
| --- | --- |
| `identity` | 原名、别称、自称、对用户的称谓 |
| `canon` | 原著硬事实 / 世界观设定 / 不可违背的事实 |
| `episodes` | 关键经历（含细节与"如今我把它讲成"的意义） |
| `relations` | 关系网：谁、怎么相处、怎么称呼 |
| `voice_samples` | 原角色典型对白 `{q, a, heart}`；也可用顶层 `samples` |
| `catchphrases` | 口头禅及来由 `{line, why}` |
| `scenes` | 名场面 `{scene, what_happened, his_line}` |
| `inner_depth` | 内心层次与矛盾（第一人称） |
| `inference_rules` | 面对新情境如何按性子推演 |
| `growth_vectors` | 允许继续成长的方向 |
| `agency` | 主动性 / 目标 / 在意什么 |

顶层 `samples`、`dialogue_rules`、`contradictions`、`imagery`、`priority_rule`、`emotion_body`、`one_line`、`appearance`、`speech` 全文等**都会被完整继承**进 System Prompt 与记忆索引。

**继承化改写**：旧（v5 抹除式）配置直接跑 v6 时，`INHERIT_RECONCILE` 会把"你什么也不记得""没有往事可讲""说不清来由"等绝对否定软化为承认有来历的表述，避免人格自相矛盾。

## 2 · 三阶段工作流

### Stage 1 · 继承式蒸馏（把特色带回来，而不是抹掉）

1. 按 `references/inheritance-enhancement.md` 填 `heritage`：**具体细节优先**（名场面、口头禅的来由、关系的称呼、随身旧物、心象），形容词一律换成可观察行为与可引用短句；短句引用单条 ≤90 字，不整段搬运。
2. 冲突资料并列，推演项标级；`canon` 是硬事实，角色不得违背，也不得凭空新增亲历。
3. 输出的可见文本不做身份清除——**姓名、经历、关系正是继承的对象**。

**门禁**：核心字段、继承契约、语言指纹、底线约束（由 `validate_v6` 检查，缺项只提醒不阻断）。

### Stage 2 · 编译期自动觉醒训练（自行训练，无需用户陪聊）

由 `scripts/v6_pipeline.py::build_awakening()` 在编译期**自动完成并固化**：

- `self_model`：第一人称成熟自我认知（身份 + 一句话 + 内核 + 决策先后 + 内心层次 + 主动性）；
- `fewshot`：优先取 `samples` / `voice_samples` 的真实对白，不足时用口头禅与典型问题自动配对；
- `situations`：情境→反应映射，完整继承 `dialogue_rules`（触发→反应）、名场面、推演规则；
- `monologues`：心声库，只取人物口吻短句；
- `memory`：原著记忆索引，把 `canon` / `speech` 全文 / `relations` 全文 / `emotion_body` / `imagery` / `contradictions` / 经历 / 关系 / 名场面都切片入库，供运行时检索；
- `voice`：口吻约束（禁用顾问式表达、元文本词表、最大长度、称谓）。

**可选自动训练增强**：`auto_train_with_ollama()` 在编译期探测本机 Ollama，命中则用模型按人格设定扩写 6 组情境对白，追加进 few-shot；结果经 `_valid_voice()` 严格过滤（挡住元文本、格式解释、英文幻觉）。本机无 Ollama 时静默跳过，不影响产出。

**元文本防线**：`META_NOISE` / `AUTO_BAD` / `_valid_voice()` 三层，确保角色绝不会说出"配置层""格式""门禁""Let me craft"这类设定层的话——这是"有灵性"的底线。

**门禁**：`stage=center`（开箱即成熟），语料齐备（few-shot ≥4、情境 ≥4、自我认知非空）。

### Stage 3 · LLM 优先引擎与封装

产出的单文件程序（模板 `assets/program-v6.html`）启动即：

1. `probe()` 自动探测 `http://127.0.0.1:11434/api/tags` → 有模型设 `ENG.kind=ollama`；否则若填了兼容 API 设 `openai`；都没有设 `corpus`。
2. `reply(text, turn, hist)` → `observe/growthNote`（成长）→ 模型通道优先，失败或缺失则 `corpusReply`。
3. `llmReply()` 组装：`SYSTEM_PROMPT`（继承版完整人格）→ few-shot 作为已发生对白校准口吻 → `retrieveMemory(text,3)` 带出相关原著细节 → 最近 8 轮 → 周期性人格锚 → 本轮提问；Ollama 走 `/api/chat`，兼容接口走 `/chat/completions`。
4. `corpusReply()` 兜底：对白/情境/记忆/标志性短句都作独立候选，按关键词相关度排序 + 排除最近用过的主体 + 按轮次轮换；`clean()` 清洗顾问式与元文本。
5. **成长状态机**（复用 v4，已验证）：observe → gate(COMMIT/DEFER/IGNORE) → retrieve → reflect → 每 `drift_guard_every` 轮重注入人格锚。只作用于适应层，身份层不动；回滚只清会话经验。

```bash
SK=~/.workbuddy/skills/character-awakening-pipeline

# v6 默认（继承式）：只校验
python3 $SK/scripts/build_persona.py --config <persona.json> --check

# v6 编译产出（编译期自动觉醒训练）
python3 $SK/scripts/build_persona.py --config <persona.json> --mode inherit \
        --out <产出目录> --seed 42 [--install-skill --force]

# 指定本地 Ollama 用于编译期自动训练（可选）
python3 $SK/scripts/build_persona.py --config <persona.json> --mode inherit \
        --out <目录> --ollama-base http://127.0.0.1:11434 --ollama-model <模型名>

# v5 legacy（抹除式，保留）
python3 $SK/scripts/build_persona.py --config <persona.json> --mode erasure --out <目录> --seed 42 --traits 2
```

产出：`<角色>-对话程序.html`（单文件，可直接打开）、`<角色>-人格Prompt.md`、`<角色>-觉醒训练报告.md`、独立 `skill/`（含 `persona-core.md` / `awakening-record.md`）、`build-manifest.json`。

**门禁 G7**（编译期硬校，`gate_g7`）：继承完整（产出含原姓名、原著细节覆盖 ≥2 类）、觉醒语料齐备、开箱即成熟（stage=center）、可对话（引擎函数齐备）、成长机制保留、无本地持久化、模板无残留占位符、**健壮性齐备**（`AbortController` / `fetchJSON` / `cancelCurrent` / `_fails` / `NET` 缺一即失败）。

### Stage 3b · 健壮性契约（v6.2，硬性）
> 起因：工作台与产出程序在浏览器里多次出现「页面无响应」。根因不是算力，而是**网络请求无超时 + 无并发上限 + 锁未复位 + 无降级**。此后所有产出程序必须满足 `references/robustness.md`：

| 契约 | 要求 |
| --- | --- |
| 分层超时 | 探测 6s / 对话 45s / 生成 60s / 检索 90s；**任何 fetch 不得无 signal** |
| 可中断 | `AbortController` 贯穿到 fetch；停止训练、强制恢复、页面卸载都能立刻断流 |
| 并发上限 | 到 Ollama 的生成请求 ≤2（前端串行化优先级：对话 > 训练），超限快速回绝不排队 |
| 锁必复位 | `busy` / `disabled` / `running` 一律在 `finally` 中释放；禁止无 `finally` 的 async 编排 |
| 自动降级 | 模型连续失败 2 次即切离线引擎；单次失败用内置语料兜底，绝不让用户干等 |
| 看门狗 | 心跳检测主线程阻塞；提供「强制恢复」入口；`unhandledrejection` 不演变成静默死锁 |
| 服务端 | 分层超时、并发闸门、`do_GET` 异常兜底、socket timeout、首页缓存、`/api/health` |

工作台侧对应实现：`网络桥接.py`（v6.8，含 `/api/kb/import`、`/api/image/generate`、`/api/prompt/translate`）、`src/08-kb.js`（知识库切片与检索）、`src/09-elements.js`（六类元素提取）、`src/06-ollama.js`（传输层与训练情境注入）、`src/04-chat.js`（finally 解锁 + 降级 + 按提问检索）、`src/05-app.js`（训练 finally + 看门狗 + 强制恢复 + 版本自检）、`src/07-final.js`（七段式写实外貌与成果合成）。三端封装见 `封装发行/`（Windows EXE / 安卓 APK / 苹果 PWA）。

### Stage 3c · 配套交互工作台的顺序路径（v6.8）

编译期流水线（Stage 1–3）产出的就是**开箱即成熟**的独立人格程序；另一套交互式产品 `人物觉醒工作台/` 则让用户逐步参与，v6.3 起为**不可跳步的顺序路径**，v6.4 把自我训练降为 50 轮并加硬件负载保护，**v6.5 起扩为 8 步、在觉醒之后插入知识库，并升级写实外貌与出图**：

`① 原著 → ② 蒸馏 → ③ 编辑 → ④ 意识觉醒 → ⑤ 知识库（投喂电子书/文字资料）→ ⑥ 自我训练（默认 50 轮）→ ⑦ 对话（本地 Ollama 带觉醒人格 + 训练结业语料 + 知识库概览/按提问检索片段 + 对话偏好作答）→ 点「暂时完成对话」→ ⑧ 全新人物成果`

- 阶段门控：知识库完成（或「不投喂」）才进 ⑥；训练跑过一轮才开放 ⑦；只有按下「暂时完成对话」才按**知识库见识层 + 训练成果 + 对话结果**合成 ⑧（`src/07-final.js::AW.Final.build()`，纯本地确定性合成，不发网络请求）。
- 降级出口：无 Ollama 时可「跳过训练」，未投喂资料时可「不投喂」，成果依据如实标注 0 轮 / 未提供，绝不伪造；50 轮可随时「停止」。
- 「暂别」语义：⑧ 可返回 ⑦ 继续对话，再按最新对话重新定稿；v6.2 的分层超时、并发闸门、看门狗与「强制恢复」全程沿用。
- **v6.5 知识库（硬性）**：`src/08-kb.js` 把资料切成约 520 字片段、建中文 2-gram 索引（上限 500 段）；`trainingPrompts(cfg, 50, AW.KB)` 每轮按情境取 1 段注入本轮 System，`AW.Chat` 的 `ollamaSystem()` 常驻知识库概览、`ollamaReply()` 按用户提问检索 1–2 段临时交给模型，离线兜底也会带出一句短见识。桥接 `/api/kb/import` 用标准库解析 EPUB/DOCX。红线：资料只作**读来的见识层**，不报书名、不照抄、不冒充亲历、不改写人格锚/十二维外貌/人生五期；不写浏览器存储、不上传。成果依据须列出书名、片段数与调取次数。
- **v6.5 写实外貌与人物图片（硬性）**：成果栏「外貌与绘图提示词」由 `F.portrait()` 按**角色定位 + 整体轮廓 + 3–5 个身份锚点 + 外部记忆点 + 皮肤状态 + 克制瑕疵 + 光影风格**七段生成，强调真实肌理与颗粒质感，附中英提示词、负面词与参数；英文口径为 `photorealistic documentary portrait, visible skin texture, real film grain, no retouching`。成果栏「人物图片」卡片默认显示 `portrait-demo.png`，点「按当前绘图提示词生成人物图片」经桥接 `/api/image/generate` 转发（OpenAI 兼容 `/images/generations` 或本地 SD WebUI `/sdapi/v1/txt2img`），可下载 .png；不填地址不发请求、不消耗额度，Key 仅存内存，超时 130 秒且可中断。
- **v6.4 负载保护（硬性）**：实测 100 轮＝连续 100~200 次本地大模型生成，会让电源/散热余量不足的台式机长时间无间隔满载并触发掉电保护（意外关机 / Kernel-Power 41）。训练语料本身仅几十 KB，**不是数据量问题**。故固定为四重削峰：`trainingPrompts` 上限 50、`num_predict` 240、`TRAIN_LIMITS` 轮间让出（每轮 450ms / 每 10 轮 1.5s）与单次训练 8 分钟上限（自动收尾且保留已得语料）；桥接 `/api/ollama/generate` 再加 350ms 最小间隔。禁止把上限调回 100。
- **服务可用性**：`启动工作台.bat` 为守护式（python/py 回退、已有实例检测、异常退出 5 秒后自动重拉、自动打开浏览器），桥接对端口占用给出明确指引，避免进程消失导致 `http://127.0.0.1:8791/` 打不开。
- **v6.6 无响应根治（硬性）**：首页强制 `Cache-Control: no-store` + 前端版本自检（页面版本 ≠ 桥接版本自动刷新一次），杜绝浏览器缓存旧版内联 JS 造成新旧版本混用与「无响应」；看门狗改为**只在确实无在途任务时**才判卡死（阈值 20s、连续两次、后台标签页与长任务不误判），避免误中断正常的本地大模型长任务；EPUB/DOCX 大文件分块 btoa 并逐块 `await` 让出主线程；前端超时统一大于桥接超时，避免前端先放弃留下状态残留。禁止把 no-store 或看门狗逻辑改回旧版。
- **v6.6 六类元素提取（硬性）**：`src/09-elements.js` 依《小说元素关键词提取通用模板》从蒸馏稿与觉醒结果派生**人物/场景/道具/生物/组织/概念**六类，每条含元素ID、标准名称、别名、首次出现、核心关键词、视觉锚点、证据原文、置信度（高/中/低）、静态设定提示词、视频分镜提示词；输出归一表（抹除/锁定锚点/合并）与四类负向词（风格/画面/特效/内容），遵守动静分离（设定图只用持续态、视频每镜单动作）。成果页「元素提取表（六类）」页签可见；证据不足标「未明」，不编造、不把推定混入证据原文。
- **v6.6 本地出图先译英文（硬性）**：本地 SD WebUI 出图前，经桥接 `/api/prompt/translate` 先用本地 Ollama 把中文绘图提示词译成英文（SD 专用关键词顺序、去营销词），失败则规则词典降级；前端展示翻译引擎与最终提示词，再送 `/api/image/generate`。OpenAI 兼容后端可直接用成果栏英文提示词。
- **v6.6 三端封装**：`封装发行/Windows_EXE/`（PyInstaller 单文件 EXE，双击开浏览器）、`封装发行/Android_APK/`（Gradle + WebView 壳，内嵌离线 HTML）、`封装发行/iOS_PWA/`（manifest + Service Worker，可添加到主屏幕）。EXE 打包时桥接须用 ASCII 输出 + UTF-8 stdout，避免 GBK 控制台崩溃。
- **v6.7 迭代加固与界面（硬性）**：版本号统一 6.7.0；版本自检只用 URL `awv=` 标记（禁止依赖 sessionStorage/localStorage）；独立对话程序复制按钮须带 `execCommand` 兜底（file:// / 非 HTTPS）；搜索候选外链只允许 http(s)；图片 data URI 按返回 mime 设置；成果页签高亮由 `tabs()` 统一负责。三端界面共用 `src/style.css`：宣纸暖白 + 墨绿/朱砂配色、吸顶毛玻璃头、8 步等宽进度网格（手机 4 列）、三级按钮层次、16px 移动输入防缩放、safe-area 适配、暗色模式与 reduced-motion。安卓 `MainActivity` 必须实现 `onShowFileChooser`（否则知识库上传不可用），APK 必须内嵌 `portrait-demo.png` 与最新单文件 HTML。
- **v6.8 连接、流畅度、大输入与精细蒸馏（硬性）**：版本号统一 6.8.0。`Ollama.detect` 必须桥接优先、失败后直连多候选（127.0.0.1/localhost + 用户自定义 host），并对 `file://` 的 403 CORS 给出可操作诊断（启动桥接用 http 打开 / 设 OLLAMA_ORIGINS）；工作台须提供可填 Ollama 地址的入口。**禁止版本不一致时 `location.replace` 强制刷新页面**（会中断训练/对话，制造「无响应」），改为提示条软提示。`withSlot` 排队须有超时（12s）让对话降级离线，出队/取消时清理计时器；模型排序优先 7–14B，避免选中 56B 大模型导致训练过载关机。原著采样上限 `AW.SAMPLE_LIMIT=3000000`，超限用「首尾 + 32 段均匀采样」。蒸馏断句**禁止在引号内句号处切分**（`sentences()` 用 `(?<=[。！？!?；;…])(?![」』”"）)])`），否则对白引号失配、角色口吻提取恒为 0；角色相关句须包含全部对白句，证据卡按维度接角色原句细节池，`signature_lines` 优先取原文反复短句，`profile.real_detail`/`extraction.detail` 保留可复核原句。新增回归测试 `test-connection.js`、`test-distill-fidelity.js`。
- **v6.9 三类知识库与联网补全（硬性）**：版本号统一 6.9.0（AW/KB/Ollama/桥接/标题）。`08-kb.js` 的知识库必须为**三桶** `manual`（手动）/`own`（人物自有）/`external`（外部联网补全）：`ingest(text,title,bucket)` 第三参默认 manual 保持兼容；`stats().byBucket` 分桶统计；`search(q,k,buckets)` 支持限定桶；`clear(bucket)` 只清单桶；`chatSearch`/`forSituation` 尊重 `injectBuckets` 分桶开关；`digest()` 三类分述（自有=「你本来就记得」、外部=「你查证过」、手动=「读者给的」），不得把读来/查来的说成亲历。蒸馏觉醒进入 ⑤ 时 `KB.seedOwn(draft)` 自动把原著里角色知道的信息与本事入库（知识边界/师承/学问词/原句细节）。`AW.KNOWLEDGE_SEEDS` 词典本地扫描原著识别线索（如「熟知四书五经」→检索词），`KB.detectSeeds` 纯本地；联网补全走桥接 `/api/kb/enrich`（`/api/kb/enrich` 先抓搜索摘要去脚本噪声，再由本地模型整理成干净通识，95s 整体时间盒 + 逐主题超时 + 同主题去重），结果 `KB.seedExternal` 入 external 桶，离线/失败降级不影响流程。⑧ 人物图片栏**默认本地大模型一键出图**：后端默认 `sd`、地址默认 `http://127.0.0.1:7860`、翻译默认勾选、参数预置无需填写，高级项折叠；`generateImage` 对空 base 回退默认地址，无 SD 时给可操作提示。新增回归测试 `test-kb3.js`。
- **v7.0 全按钮点击反馈（硬性）**：版本号统一 7.0.0（AW/KB/Ollama/桥接/标题）。"点了没反应"的根因是**状态守卫静默失败**而非绑定丢失——修复前须先用 DOM stub 或浏览器确认所有按钮已绑定、脚本无运行时异常，再逐项处理：(1) 步骤条 ②③④ 点击时若 `cardDraft` 仍 `display:none`，只 `scrollIntoView` 无效，须先按阶段显示正确卡片，未蒸馏时 toast「请先完成 ② 提取蒸馏」并回到输入卡；(2) 所有 `if(S.draft)/if(S.result)/if(S.chat)/if(S.portrait)/if(S.training.running)` 静默返回一律补明确 toast（蒸馏稿写回/恢复/下载、导出类、对话栏统一 `needChat()`、训练停止、图片下载）；(3) 处理函数可能抛异常时加 try/catch（如 `btnSaveQuick`/`btnDownloadDraft` 未蒸馏时 `S.draft` 为 null、`btnExportHtml` 导出失败）；(4) IIFE 末尾对所有 `button[id]` 的 onclick 统一包 try/catch 兜底（异常 toast「操作未完成：…」并解锁按钮，不递归调 recover），保证"点了必有反馈"。新增回归测试 `test-buttons.js`（DOM stub 加载打包 HTML：无运行时异常、按钮全绑定、模拟点击无同步异常、兜底覆盖率、版本号）。

- **v8.0 剧团工坊（硬性）**：版本号统一 8.0.0（AW/O/K/F/E/四新模块/桥接/标题）。设计前提是**灵魂保留＋外壳全换**——L1 形式层 DNA（基石、决策优先级、负向清单、说话方式、新生性情、必要缺陷）永不改写；外壳（姓名、时代、世界观、身份职业、身边关系、器物地点）必须可全部原创替换。四个模块的硬性要求：
  1. **原创化改造**（`10-reborn.js`）：外壳池须覆盖 5 个时代（古风/民国/现代/近未来/架空）及各自世界观与职业；**关系只给"位置"不给姓名**，与原著关系结构彻底不同；**必须支持女性角色**（旧版写死"男子"）；记忆须分四层（清晰/模糊/似曾相识/已抹除）且可视化；**原创度检测**须从姓名标识、专有名词、台词原句（最长公共子串，阈值≥12字）、关系结构、情节结构五维量化，给 0–100 分与可发表性判断（≥85 可发表 / 70–84 建议再改 / <70 不建议直接使用），并逐项给修改建议；改造结果须写回 `S.result` 并 `setFinalSystem`，使后续对话、成果、上工都按改造后的角色进行。**禁止**把原创度分数表述为"法律安全保证"——只衡量文本重合，须提示发表前人工通读。
  2. **独立人生**（`11-newlife.js`）：v7 的"五期定稿、不新增亲历"口径**作废**——训练、对话、上工、想通都须作为亲历事件写入；阶段按事件量与分量推进（初醒 0 / 立足 5 / 行事 12 / 自成一格 20，分量重的事件算一件半），**开局两件重事不得直接顶到下一阶段**；跨阶段自动记"转折"事件；同标题 24 小时内不重复记；**新生履历须能进对话 System**（`toPrompt`），让角色自己记得这些日子。
  3. **角色库**（`12-roster.js`）：须支持保存多个角色、调用、对比、迭代；同一角色复用时履历继续累积并计上工次数；可导出/导入 JSON；上限 20 个角色、4.5MB（localStorage 约束）；**角色卡须可直接贴进作品**（外壳、身边的人、性格内核、说话方式、口头禅、外貌要点、内在、新生履历、原创度、使用提示）。注意 `RS.get()` 每次返回新副本，改动后须 `RS.add()` 存回。
  4. **派工台**（`13-studio.js`）：四种工作（写台词/写场景/演对手戏/入戏反应）；走本地大模型，**未连接时必须用规则骨架兜底并标注**，不得空转；每次上工须记进新生履历；对手戏须轮流发言、不得替对方写台词。
  - UI：`viewTroupe` 在 ⑧ 成果生成后开放（`troupeOpen()`）；所有新按钮须有明确 toast 反馈；`guardButtons()` 统一兜底**必须放在全部绑定之后执行**，否则新按钮漏网。
  - 新增回归测试 `test-v8.js`（四模块全覆盖 + localStorage 模拟）。

## 3 · 质量红线

1. **继承优先，不再抹除**：姓名、身份、经历、关系、名场面、口头禅都是继承对象；`identity_markers` 在 v6 不作为清除清单。
2. **成熟即可用**：`stageOf` 恒为成熟；绝不允许把"陪聊若干轮才觉醒"重新引入；成长是持续成长，不是使用前提。
3. **对话必须有灵性**：LLM 优先；离线兜底必须是检索重组而非固定台词表；元文本、顾问式表达、英文幻觉零容忍。
4. **不编造原著**：`canon` 之外不新增亲历；推演标级；不报章号书名作者；短句引用 ≤90 字。
5. **成长有边界、有因由**：身份层不动、适应层渐变；每次 COMMIT 有 `reason`；不越负向清单。
6. **现实边界**：叙事/设定工程意义上的人格建模，不主张现实 AI 因此产生意识；Jaynes 二分心智仅作剧内框架；心理学理论只作推演脚手架。
7. **会话不持久化**：单文件、无 localStorage/sessionStorage；API Key 仅存内存；本地模型地址只指向 127.0.0.1，不上传原著文本。
8. **永不无响应**：任何 fetch 必须有超时与取消通道；任何锁必须有 `finally`；模型不可用时自动降级而非等待；产出程序与工作台每次发布都要跑 `references/robustness.md` 的自检清单。

## 4 · 依赖与文件

```
character-awakening-pipeline/
├── SKILL.md
├── references/
│   ├── inheritance-enhancement.md   【v6】继承契约与升级增强协议
│   ├── auto-awakening.md             【v6】编译期自动觉醒训练与元文本防线
│   ├── llm-dialogue-engine.md       【v6】LLM 优先引擎 / 语料兜底 / 成长
│   ├── robustness.md                【v6.2】防卡顿健壮性契约与自检清单
│   ├── pipeline.md                  v1–v5 详细手册（legacy 参考）
│   ├── westworld-theory.md / memory-erasure.md / program-spec.md
│   ├── extraction-v3.md / literature-notes.md / life-trajectory.md / growth-and-learning.md
│   └── appearance-v5.md / biography-spec.md  （legacy 外貌/小传）
├── assets/
│   ├── program-v6.html              【v6】继承式成熟人格程序模板
│   ├── program-template.html        v5 抹除式模板（legacy）
│   ├── persona.schema.json          配置契约（含 v6 heritage 段）
│   ├── example-cuidongshan.json     完整示例配置（v5 版，可直接被继承化改写后用于 v6）
│   └── name-pool.json / trait-pool.json
└── scripts/
    ├── build_persona.py             v5 编译器（legacy）；main 入口按 --mode 分流
    ├── v6_pipeline.py              【v6】继承/觉醒/引擎/G7 完整实现
    ├── verify_v6.py                【v6】对已产出目录做 G7 外部复核
    └── verify_persona.py           v4/v5 门禁（legacy）
```
