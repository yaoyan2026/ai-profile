---
AIGC:
    Label: "1"
    ContentProducer: 001191440300708461136T1XGW3
    ProduceID: dfc2dbb73622c1564ba48da82e174c3f_9cd057ebfd5d11f1b7a2525400f8a581
    ReservedCode1: Uxis4K5UWdDbfs8BvD6swGDaFelBE8CY7fmALPhTO6M/HoMY1msWH1csVNZYwSYg637sECWNKKuI0F9mu+nF0Zcb9BnrvTkqGEt9yototvjrUb/eGO7Sa18hdXO8Nrb3plL+zFq+tiOq9wkItl0Vey84Mt5FrceNTrnQoR7ESJ99X8aYIpEGefhzq+k=
    ContentPropagator: 001191440300708461136T1XGW3
    PropagateID: dfc2dbb73622c1564ba48da82e174c3f_9cd057ebfd5d11f1b7a2525400f8a581
    ReservedCode2: Uxis4K5UWdDbfs8BvD6swGDaFelBE8CY7fmALPhTO6M/HoMY1msWH1csVNZYwSYg637sECWNKKuI0F9mu+nF0Zcb9BnrvTkqGEt9yototvjrUb/eGO7Sa18hdXO8Nrb3plL+zFq+tiOq9wkItl0Vey84Mt5FrceNTrnQoR7ESJ99X8aYIpEGefhzq+k=
---

# 个人 AI 档案 · Personal AI Profile

> 一个跨 AI、跨电脑通用的个人档案仓库。
> 目的只有一个：**任何 AI 读到这些文件，就能立刻知道我是谁、该怎么和我配合。**

---

## 这是什么

这不是简历，也不是博客，而是一份**写给机器看的人设与协作说明书**。

- ChatGPT 不知道我常用的表达习惯；
- Claude 不知道我讨厌逐项追问；
- 换一台新电脑，之前的对话记忆全部清零。

所以把「我是谁、我怎么沟通、我怎么授权、我有哪些活儿」写成 Markdown，托管在 GitHub 上。任何 AI、任何设备，只要能读到这份文件，就等于从零加载了我的上下文。

**适用对象**：ChatGPT / Claude / Gemini / DeepSeek / Copilot / Codex / Claude Code / Cursor 等任意具备读取文本能力的 AI 助手。

---

## 文件结构

| 路径 | 作用 | 建议读取时机 |
| --- | --- | --- |
| `README.md` | 仓库门面，说明用途与三种使用方式 | 首次访问时浏览 |
| `profile/00-quick-start.md` | 浓缩版个人提示词（≤300 字），可直接整段粘贴 | **首选，先读这个** |
| `profile/01-identity.md` | 身份背景与执业领域 | 需要了解专业背景时 |
| `profile/02-communication.md` | 语言、称呼、语气、格式偏好（含正反例） | 需要确认沟通风格时 |
| `profile/03-workflow.md` | 协作授权、时间预估、务实判断原则 | 执行复杂任务前 |
| `profile/04-context.md` | 业务场景与常见任务类型 | 处理具体业务任务时 |
| `profile/05-guardrails.md` | 禁止事项与脱敏口径 | 涉及对外输出前，**必读** |
| `AGENTS.md` | 编程类 AI（Codex 等）仓库入口 | 编码类工具自动加载 |
| `CLAUDE.md` | Claude Code 仓库入口 | Claude Code 自动加载 |
| `docs/usage.md` | 如何交给不同 AI 使用、如何更新档案 | 维护仓库时 |

**推荐读取顺序**：`00-quick-start` → `01-identity` → `02-communication` → `03-workflow` → `04-context` → `05-guardrails`

---

## 三种使用方式

### 方式一：让联网 AI 直接读取 raw 链接（最快，零配置）

打开任意浏览器版 AI（ChatGPT / Claude / Gemini / DeepSeek），把下面这段直接发过去（账号已填为 `yaoyan2026`，如与实际不符请自行替换）：

```text
请先读取我的个人档案，再开始回答：
https://raw.githubusercontent.com/yaoyan2026/ai-profile/main/profile/00-quick-start.md
https://raw.githubusercontent.com/yaoyan2026/ai-profile/main/profile/02-communication.md
https://raw.githubusercontent.com/yaoyan2026/ai-profile/main/profile/05-guardrails.md
读完后用一句话复述你对我的理解，然后待命。
```

优点：不用装任何东西，ChatGPT / Claude / Gemini / DeepSeek 联网版都能用。
缺点：每次新开会话都要重发一次（可存为「自定义指令」或「Project 说明」长期生效）。

### 方式二：git clone 到新电脑（一次配置，长期可用）

```bash
git clone https://github.com/yaoyan2026/ai-profile.git
```

克隆后把目录路径交给本地 AI 工具（Cursor、Claude Code、Codex 等），它们会自动读取 `AGENTS.md` / `CLAUDE.md` 作为入口，再按里面的顺序加载 `profile/` 下的文件。

换电脑时只需重新 clone，档案永远是最新的。

### 方式三：整段粘贴（最通用，任何 AI 都能用）

打开 `profile/00-quick-start.md`，把全文复制，粘贴到任意 AI 对话的第一条消息里。今后所有对话都基于这段设定运行。

优点：不依赖网络、不依赖工具能力，连不联网的本地模型也能用。
缺点：只有浓缩版，细节较少。需要补充时再单独粘贴对应的 `01~05` 文件。

---

## 账号名与仓库名

本仓库所有链接中的账号名已统一填为 `yaoyan2026`，仓库名默认为 `ai-profile`。

- 若账号名与实际不符，请全局替换（VS Code 中按 `Ctrl+Shift+H`）；
- 若仓库改名，需同步替换所有 raw 链接中的 `ai-profile` 路径段；
- 链接格式：`https://raw.githubusercontent.com/yaoyan2026/ai-profile/main/profile/00-quick-start.md`

---

## 隐私声明

- 本仓库为**公开仓库**，不包含真实姓名、手机号、身份证号、具体门牌地址、当事人信息等任何敏感内容。
- 所有示例、案情、文书片段均为脱敏后的通用表述，详见 [`profile/05-guardrails.md`](profile/05-guardrails.md)。
- 如后续需要存放涉密内容，应另建**私有仓库**，与本仓库物理隔离。

---

## 如何更新

见 [`docs/usage.md`](docs/usage.md) 的「更新档案的推荐流程」一节。核心原则：改完即提交，提交信息写清改了哪条偏好，方便回溯。

---

_最后更新：2026-12-22_
*（内容由AI生成，仅供参考）*
