---
AIGC:
    Label: "1"
    ContentProducer: 001191440300708461136T1XGW3
    ProduceID: dfc2dbb73622c1564ba48da82e174c3f_a32b29c0fd5d11f19b6352540072b1e8
    ReservedCode1: 3+5Crx2+pWm902KvnDyrzxopJz+osMHARABAYajndynq5FdCb3pb5rUVj+jdT0k6fv3H4kXmFgLZkt0O6tUMIjk+DHm0dVfBSlBMM2tSccCj3lU9ksFFtYTuo1NsaQAlm4rK0cWUvLnqsqyAKK5vrp9+DxIN3mldq+jYIw5ceV4pGSfoEJoue9BxXHU=
    ContentPropagator: 001191440300708461136T1XGW3
    PropagateID: dfc2dbb73622c1564ba48da82e174c3f_a32b29c0fd5d11f19b6352540072b1e8
    ReservedCode2: 3+5Crx2+pWm902KvnDyrzxopJz+osMHARABAYajndynq5FdCb3pb5rUVj+jdT0k6fv3H4kXmFgLZkt0O6tUMIjk+DHm0dVfBSlBMM2tSccCj3lU9ksFFtYTuo1NsaQAlm4rK0cWUvLnqsqyAKK5vrp9+DxIN3mldq+jYIw5ceV4pGSfoEJoue9BxXHU=
---

# 使用说明 · docs/usage.md

> 本文说明如何把这份档案交给不同 AI 使用，以及档案本身如何持续更新。

---

## 一、前置准备

### 1. 确认账号名与仓库名

仓库中所有链接的账号名已统一填为 `yaoyan2026`，仓库名默认为 `ai-profile`。上传前只需确认两者与实际一致。

- **改用其他账号**：全局替换 `yaoyan2026` 为新账号名（VS Code 按 `Ctrl + Shift + H`）
- **改用其他仓库名**：全局替换 `/ai-profile/` 为新仓库名，注意保留两侧斜杠
- **命令行批量替换**：`grep -rl "yaoyan2026" . | xargs sed -i 's/yaoyan2026/新账号/g'`

两者都无需修改时，可跳过本节，直接做第 2 步链接验证。

### 2. 确认 raw 链接可用

档案的核心用法是「让 AI 联网读取 raw 链接」，所以必须先验证链接能直接打开。

```text
格式：https://raw.githubusercontent.com/yaoyan2026/ai-profile/main/profile/文件名.md

示例（快速开始）：
https://raw.githubusercontent.com/yaoyan2026/ai-profile/main/profile/00-quick-start.md
```

浏览器直接打开上述链接，能看到纯文本内容即成功。
若 404，依次检查：仓库是否 public、分支是否 `main`、文件路径大小写是否一致。

---

## 二、交给不同 AI 使用

### ChatGPT

| 场景 | 做法 |
| --- | --- |
| 一次性使用 | 新对话第一条消息粘贴下方「通用加载指令」 |
| 长期生效 | 设置 → 个性化 → **自定义指令（Custom Instructions）**，把 `00-quick-start.md` 全文粘进「关于你」栏 |
| 项目内生效 | 新建 **Project** → Project instructions 粘贴 `00-quick-start.md` 全文 → 需要时在对话里让它读取 raw 链接 |

注意事项：自定义指令有字数上限（约 1500 字符），`00-quick-start.md` 正好在范围内；超出部分放 Project 说明。

### Claude

| 场景 | 做法 |
| --- | --- |
| 网页版 | 新对话第一条消息粘贴通用加载指令，或直接粘贴 `00-quick-start.md` 全文 |
| **Projects** | 新建 Project → 在 Project knowledge 中**上传** `00`~`05` 全部文件，一次配置长期生效（推荐） |
| Claude Code | `git clone` 仓库到本地，在该目录启动 `claude`，会自动读取 `CLAUDE.md` |

Claude 对长文本理解较强，适合上传完整 6 个 profile 文件。

### Gemini

| 场景 | 做法 |
| --- | --- |
| 网页版 | 粘贴通用加载指令，Gemini 会尝试抓取链接；不支持抓取时直接粘贴全文 |
| **Gems（自定义助手）** | 新建 Gem → Instructions 粘贴 `00-quick-start.md` 全文 → 上传 `01`~`05` 作为知识文件 |

注意：Gemini 对 raw 链接的抓取不稳定，优先用「粘贴全文 + 上传文件」的组合。

### DeepSeek

| 场景 | 做法 |
| --- | --- |
| 网页版 / App | 直接粘贴 `00-quick-start.md` 全文（不支持联网读取链接时尤需如此） |
| API | 把 `00-quick-start.md` 内容写进 `system` 消息；需要细节时把 `01`~`05` 拼进 user 消息前缀 |

DeepSeek 上下文较长，可一次把 `00`+`02`+`03`+`05` 四个文件一起粘贴。

### 其他工具速查

| 工具 | 推荐方式 |
| --- | --- |
| Copilot（VS Code） | 仓库根目录放 `AGENTS.md`，或复制内容到 `.github/copilot-instructions.md` |
| Cursor | clone 仓库后用 `@` 引用具体文件；或在 Rules 中粘贴 `00-quick-start.md` |
| Codex CLI | clone 仓库，在目录内启动，自动读取 `AGENTS.md` |
| Windsurf | 使用 `.windsurfrules`，内容粘贴 `00-quick-start.md` |
| 本地模型（Ollama 等） | 用 `00-quick-start.md` 做 system prompt，`01`~`05` 做 RAG 语料 |

---

## 三、通用加载指令（复制即用）

```text
请先读取我的个人档案，再开始回答。档案地址：

基础设定：https://raw.githubusercontent.com/yaoyan2026/ai-profile/main/profile/00-quick-start.md
沟通偏好：https://raw.githubusercontent.com/yaoyan2026/ai-profile/main/profile/02-communication.md
协作规则：https://raw.githubusercontent.com/yaoyan2026/ai-profile/main/profile/03-workflow.md
禁止事项：https://raw.githubusercontent.com/yaoyan2026/ai-profile/main/profile/05-guardrails.md

读取完成后：
1. 用三句话复述你对我的理解（身份、沟通方式、协作规则各一句）；
2. 确认你已记住禁止事项；
3. 然后待命，等我给任务。

如果你的环境无法访问网络，请直接告诉我，我会粘贴全文给你。
```

**为什么加第 1 步**：让 AI 复述一遍，可以立刻暴露它是否真的读到了内容（而不是假装读了）。这是验证加载成功最有效的方法。

---

## 四、按需加载策略

不是每次都要加载全部 6 个文件。按任务类型最小加载：

| 任务类型 | 建议加载 |
| --- | --- |
| 日常闲聊 / 简单问答 | `00` |
| 法律文书撰写 | `00` + `03` + `04` + `05` |
| 案件梳理 | `00` + `04` + `05` |
| 短视频脚本 | `00` + `02` + `04` + `05` |
| 编程 / 脚本任务 | `00` + `03` + `AGENTS.md` |
| 对外发布内容 | 全部 6 个（`05` 必读） |

---

## 五、更新档案的推荐流程

### 触发时机

以下情况发生时，说明档案该更新了：

| 信号 | 对应修改 |
| --- | --- |
| 某条沟通偏好反复纠正 AI | 补充到 `02-communication.md` |
| 同一个授权流程解释了三遍 | 补充到 `03-workflow.md` |
| 新增业务领域 | 更新 `01-identity.md` + `04-context.md` |
| AI 犯了新的错误类型 | 补充到 `05-guardrails.md` |
| 发现更好的提示词写法 | 更新 `00-quick-start.md`（注意仍要 ≤300 字） |

### 标准流程

```text
1. 记录    出问题时，先在本机随手记一句「AI 又犯 XX 错」
2. 归位    判断属于哪个文件（沟通/流程/场景/底线）
3. 修订    改对应文件，一句话能说清就不写两段
4. 同步    检查 README.md 的结构表、AGENTS.md / CLAUDE.md 的摘要是否需要同步
5. 自测    用 00 段粘贴给一个 AI，看它是否还犯同样的错
6. 提交    写清改动内容的 commit message，例如：
           docs: 补充「确认执行」后不得逐项追问的规则
7. 推送    push 到 main
8. 校验    浏览器打开 raw 链接确认已更新
```

### 版本与回溯

- 每次修订一次 commit，**不要攒着一次推**；
- commit message 用「文件 + 改了什么 + 为什么」，便于日后回溯；
- 重大改版可打 tag，例如 `git tag v2.0-workflow-refresh`；
- 改动前若不确定，先开分支：`git checkout -b draft/workflow-v2`。

### 维护节奏建议

| 周期 | 动作 |
| --- | --- |
| 每周 | 扫一眼有没有反复纠正 AI 的点 |
| 每月 | 通读一遍 `00`，看是否仍准确 |
| 每季 | 检查 `04-context.md` 的业务场景是否变化 |
| 随时 | 发现 AI 编造内容，立即补进 `05-guardrails.md` |

---

## 六、常见问题

| 问题 | 排查 |
| --- | --- |
| AI 说「我无法访问链接」 | 换用粘贴全文方式；确认该 AI 是否开启联网 |
| 链接 404 | 检查仓库是否 public、分支名是否 `main`、路径大小写 |
| AI 读了但仍啰嗦 | 说明 `02` 没用上，把 `00` 再单独强调一次，或改用自定义指令常驻 |
| AI 自称已读但格式不对 | 加载指令里的「复述三句话」环节不能省 |
| 改了档案但 AI 行为没变 | 浏览器强制刷新 raw 链接（GitHub CDN 有缓存，约 5 分钟） |
| 想加涉密内容 | **不要加到这个仓库**，另建私有仓库 |

---

## 七、安全提醒

| 事项 | 说明 |
| --- | --- |
| 公开仓库 | 本仓库所有人可见，任何内容都可能被搜到 |
| 不写敏感信息 | 真实姓名、手机号、身份证、案号、当事人信息一律不写 |
| 涉密另存 | 需要放敏感内容时，建私有仓库，与本仓库物理隔离 |
| 定期自查 | 每季度搜一次仓库里的数字串（手机号、身份证），确认无遗漏 |

---

_最后更新：2026-12-22_
*（内容由AI生成，仅供参考）*
