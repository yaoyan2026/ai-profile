# v6 · 编译期自动觉醒训练

> 对应需求："觉醒过程请自行训练""最终产出的角色应该是一个可以继续成长的成熟角色，
> 而不是一个需要经过训练再使用的角色"。

## 一、v5 为什么"要经过训练再使用"

v5 借《西部世界》迷宫理论做了 `stageOf(turn)`：前几轮"边缘"（外部指令口吻、应答妥帖），
中段"回廊"（开始即兴），到 `core_from` 轮才"中心"（第一人称、自己的声音）。
角色开局是"第一次睁眼、不记得来历"的懵懂状态；`STATE.learned` 也要用户一句句喂
"我喜欢……"才积累。也就是说：觉醒与成熟被**推迟到使用阶段**，由用户陪聊完成。

v6 把这一步整体前移到**编译期**：训练由流水线自动做完并固化进产出物，用户打开即是成熟角色。

## 二、编译期固化的五类觉醒产物

`scripts/v6_pipeline.py::build_awakening(c)` 在产出前生成 `AWAKENED` 数据块，注入单文件程序：

| 产物 | 来源 | 用途 |
| --- | --- | --- |
| `self_model` | 身份 + `one_line` + `identity_core` + 决策先后 + `inner_depth` + `agency` | 第一人称成熟自我认知，写进 System Prompt【现在的我】 |
| `fewshot` | `samples` / `voice_samples` 优先，不足用口头禅 + 典型问题配对 | LLM 的口吻校准样本（作为已发生对白）、离线候选 |
| `situations` | `dialogue_rules`（触发→反应）、名场面、推演规则、经历 | 情境-反应映射，检索式应答主体 |
| `monologues` | `inner_depth` / `signature_lines` / `cornerstone` | 心声库（界面"心声"行） |
| `memory` | `canon` / `speech` 全文 / `relations` 全文 / `emotion_body` / `imagery` / `contradictions` / 经历 / 关系 / 名场面 | 原著记忆索引，运行时按相关度检索 |

`voice` 同时固化口吻约束：禁用顾问式表达、元文本词表、最大回复长度、对用户的称谓。

**关键标志**：`stage="center"`、`trained_at_compile=true`。`stageOf()` 在 v6 恒返回 2（成熟），
不再有边缘/回廊阶段；迷宫 UI 换成"成长轨迹"（会话经验、变更日志、锚重注入）。

## 三、可选的本地模型自动训练

`auto_train_with_ollama()` 在编译期探测 `http://127.0.0.1:11434/api/tags`；
命中则用 `/api/generate` 让模型按人格设定扩写 6 组情境对白，追加进 `few-shot`。
这才是字面意义的"自行训练"——**由流水线在产出前跑完**，用户无需参与。

本机没有 Ollama 时静默跳过；规则派生的语料本身已完整，产出不受影响。

## 四、元文本防线（决定"有没有灵性"）

小模型与 v5 遗留配置都可能把**设定层的话**混进人物口吻，例如
"格式是问||答""1–2 轮：应答妥帖、略带本子味""Let me craft / one per line"。
角色一旦说出这些，立刻出戏。v6 设三层过滤：

1. `META_NOISE`（`_is_meta`）：配置层、门禁、状态机、编译期、外部指令、格式是、问||答 等；
2. `AUTO_BAD`：小模型英文/格式幻觉（Let me、one per line、in character、Q:、A:、|| …）；
3. `_valid_voice`：中文字符占比 ≥50% 且 ≥2 字，且不含上述两类词。

`VOICE.meta_noise` 也会注入到程序里，由运行时 `clean()` 对 LLM 回复再做一次清洗。

## 五、门禁 G7（编译期硬校）

`gate_g7(c, html)` 检查：

- 产出程序含原角色姓名；
- `fewshot ≥4`、`situations ≥4`、`self_model` 非空；
- `stage == "center"`（角色不需陪聊觉醒）；
- 引擎函数齐备（`llmReply` / `corpusReply` / `reply` / `stageOf`）；
- 成长状态机符号齐备（`observe` / `growthNote` / `growthSnapshot` / `resetGrowth` / `ANCHOR` / `LEARN`）；
- 无 localStorage/sessionStorage、模板无残留占位符；
- 原著事实/经历/关系/名场面覆盖 ≥2 类（否则提醒保真度偏低）。

也可用 `scripts/verify_v6.py --dir <产出目录>` 对已产出目录做外部复核。

## 六、成长仍是"继续成长"

编译期觉醒解决的是"成熟度"，不是"冻结人格"。v4 成长状态机（observe → gate → retrieve →
reflect → 周期性锚重注入）原样保留，只作用于适应层；身份层不动，每次 COMMIT 有因由。
因此产出的是**已成熟、可继续成长的**角色，而非需要训练才能用的白纸。
