# workspace · 作品与 Skill 备份

> 本目录是「AI 个人档案」仓库的**能力与作品扩展区**：除了 `profile/` 里写给 AI 看的个人设定，这里存放实际做出来的工具、使用的 Skill 与工作日志，换电脑后可整体恢复。
>
> 更新日期：2026-12-22

## 目录结构

| 路径 | 内容 | 说明 |
|---|---|---|
| `skills/character-awakening-pipeline/` | 个人 Skill「角色觉醒流水线」 | 含 `SKILL.md`、`references/`、`assets/`、`scripts/`（复制到 `~/.workbuddy/skills/` 使用） |
| `workspace/人物觉醒工作台/` | 「人物觉醒工作台」v8.5.4 单文件应用与源码 | 含 `src/`、`skills/`、`网络桥接.py`、`打包.py`、`生成启动端.py`、`启动工作台.bat`、`人物觉醒工作台.html`、`使用说明.md` |
| `workspace/v6演示/` | 早期 v6 人格演示（崔东山） | 虚拟角色示例，随时可删 |
| `workspace/元素提取模板_正文.txt` | 角色元素提取模板 | — |
| `workspace/工作日志/` | WorkBuddy 工作日志（2026-12-18 ~ 12-22） | 开发与修复记录 |

## 在新电脑上恢复使用

1. **恢复 Skill**：把 `skills/character-awakening-pipeline/` 整个复制到
   - Windows：`C:\Users\<用户名>\.workbuddy\skills\`
   - macOS/Linux：`~/.workbuddy/skills/`
2. **恢复工作台**：把 `workspace/人物觉醒工作台/` 复制到任意目录。
   - 直接双击 `人物觉醒工作台.html` 可**离线**打开界面；
   - 需要本地大模型 / 联网检索 / 出图时，双击 `启动工作台.bat`（需要 Python 3；本地模型可选 Ollama）。
3. **恢复工作日志（可选）**：把 `workspace/工作日志/*.md` 复制到当前项目的 `.workbuddy/memory/` 目录。

## 依赖说明

- 「人物觉醒工作台」桥接为零第三方依赖（仅 Python 3 标准库），端口 `8791`。
- 本地大模型走本机 Ollama（`127.0.0.1:11434`），未安装时不影响离线功能。
- 出图支持本地 Stable Diffusion WebUI（`127.0.0.1:7860`，工作台可自动拉起）或任意 OpenAI 兼容图像接口。
- 个人 Skill 的完整运行要求见 `skills/character-awakening-pipeline/SKILL.md`。

## 本目录刻意不包含的内容

- `封装发行/`（约 927MB 的 Android SDK / Gradle 等第三方打包工具链，且单文件超过 GitHub 100MB 限制）
- `人物觉醒工作台/data/`（角色档案等个人运行数据）
- `__pycache__/`、`*_backup_*`、历史备份与临时日志

> 如需把角色档案或个人工作数据也纳入，请另行备份（建议私有仓库）。
