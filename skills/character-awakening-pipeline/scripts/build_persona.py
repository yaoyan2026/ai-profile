#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
人物觉醒流水线 · 编译器 v5（深度抹除 + 新身份 + 人生轨迹/弧光 + 成长学习 + 六分相似外貌/小传/绘图提示词）

把一份 persona.json（由 Stage 1 蒸馏 + Stage 2 觉醒产出）编译为：
  <out>/<新名>-对话程序.html        单文件独立程序（离线二分心智引擎 + 成长状态机 + 可选 API + 导出）
  <out>/<新名>-人格Prompt.md        可移植 System Prompt
  <out>/<新名>-意识觉醒报告.md      理论、执行记录、抹除明细、人生轨迹与弧光、成长机制、边界声明
  <out>/<新名>-人物小传.md          完整十节叙事长文（v5）
  <out>/<新名>-外貌与绘图提示词.md  六分相似十二维、具象化描写、可直接生成图片的中英提示词（v5）
  <out>/skill/<id>/                独立角色 skill（SKILL.md + references/）
  <out>/build-manifest.json        产物清单、seed、特质、人生/成长摘要与门禁结果

v2 相对 v1 的三点变化：
  1 姓名也抹除：identity_markers 中的原姓名/字号/绰号/身份绑定短语，编译后逐条扫描角色可见文本，命中即失败。
  2 新身份：按 seed 随机生成一个与原角色无关的新名字（可 --name 指定），skill id 也随 seed 变化。
  3 随机新生性情：按 seed 从特质池不同类别抽取 N 条，注入 Prompt / 人格内核 / skill / 报告 / 引擎 trait 意图。
    同一源角色、不同 seed ⇒ 名字不同、性情不同 ⇒ 不同的人（同源 DNA 的克隆人）。

v3 相对 v2 的四点变化（见 references/literature-notes.md）：
  4 抽取契约升级：extraction（证据卡/检索块/人格指标/心理内核）、grounding（生活的残留五类）、
    reverie_fragments（遐想碎片库，CHARMAP 式按语境取用）成为一等字段，注入全产物。
  5 叙事化觉醒：迷宫中心不只是"听见自己的声音"，还须出现 Jaynes 式 narratization 与元意识萌芽——
    能把刚才的话串成关于自己的小叙述、能自我修订；基石升级为 Dennett 式「叙事重心种子」。
  6 不谄媚 + 压力取舍：新增 pressure 意图与硬约束，用户施压/诱导时按决策优先级取舍，不讨好、不崩人设。
  7 反重复与接地气：离线引擎做措辞轮换（同一意图同阶段不逐字重复），并挂生活锚点短语池，
    使离线回复不再是"每轮同一句"的机械感；新增 scripts/verify_persona.py 做 G4 人格忠实度门禁。

v4 相对 v3 的四点变化（见 references/life-trajectory.md 与 growth-and-learning.md）：
  8 人生轨迹（life 段）：锚定年龄＝原著最高光年龄；向前推测童年/少年/青年，向后预测中年/老年；
     Erikson 危机 × Weiland 成因六字段卡，McAdams 核心场景，lie/truth/want/need/ghost/drive 弧光六件套，
     五点信念图（cause 不得空），flaws 与童年阴影，叙事基调 redemption/contamination。
  9 记忆分层：抹除的是「源角色自传 L0」，新建的是「新人自己一生 L2」；G3-6 只扫角色可见文本，
     life_visible 由配置派生且去标识化；「新的一日」回滚只清 L3 会话经验与迷宫进度，不清 L2。
 10 成长状态机（learning 段）：DPC 身份层/适应层解耦，CORE 的 COMMIT/DEFER/IGNORE 门控，
     Generative Agents 式 observe/retrieve/reflect，周期性 ANCHOR 重注入抗漂移；每次变更写 change log。
 11 新增 past/grow/flaw 意图与 G5 人生一致性门禁（编译期 + verify_persona.py 运行时复核）。

v5 相对 v4 的三点变化（见 references/appearance-v5.md 与 biography-spec.md）：
 12 六分相似外貌（appearance_v5 段）：12 维特征表，约六成沿用原著辨识锚点、四成由人生/性子/生活锚点
     推演出有据的分化点（rationale 不得空）；去 AI 化反模式词表、≥3 处独特记号、≥400 字具象化描写，
     并可直出图片的中文/英文整段提示词 + 负面词 + 参数；divergence_pool 让 seed 也能分化长相。
 13 完整人物小传（build_biography）：十节叙事长文，不新增事实、去标识化、推演标级；
     产物 <新名>-人物小传.md 与 <新名>-外貌与绘图提示词.md，并追加到报告/skill/persona-core/record。
 14 新增 face 意图与 G6 门禁（编译期硬校 + verify_persona.py 运行时复核），并做全程序复检修正。

用法：
  python3 build_persona.py --config persona.json --check
  python3 build_persona.py --config persona.json --out /workspace/<目录> [--seed 42] [--name 沈砚] [--traits 2] [--id my-id]
  python3 build_persona.py --config persona.json --out <目录> --install-skill [--force]
"""

import argparse
import copy
import json
import random
import re
import shutil
import sys
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEMPLATE = ROOT / "assets" / "program-template.html"
NAME_POOL = ROOT / "assets" / "name-pool.json"
TRAIT_POOL = ROOT / "assets" / "trait-pool.json"
SKILLS_HOME = Path.home() / ".codebuddy" / "skills"

REQUIRED = [
    "id", "name", "display_name", "avatar", "appearance", "source",
    "identity_core", "speech", "signature_lines", "priorities", "relations",
    "emotion_body", "knowledge", "inner_voice", "negative", "selfcheck",
    "erasure", "cornerstone", "contradictions", "dialogue_rules",
    "center_notice", "leak_hint", "fallback_line", "opening", "quick", "engine",
    "identity_markers",  # v2 新增：必须显式列出被抹除的身份标识
]

# 会被 {{NEW_NAME}} / {{SELF_LINE}} 替换的「角色可见」字段（配置层字段不动）
VISIBLE_KEYS = [
    "appearance", "one_line", "identity_core", "speech", "signature_lines",
    "priorities", "priority_rule", "relations", "emotion_body", "knowledge",
    "inner_voice", "negative", "selfcheck", "hard_constraints",
    "center_notice", "leak_hint", "fallback_line", "opening", "quick",
    "dialogue_rules", "samples", "display_name", "avatar", "engine",
    # v3：生活的残留与遐想碎片会进入 System Prompt / 引擎，须参与占位符替换与身份扫描
    "grounding", "reverie_fragments",
    # v4：新人自己的人生（去标识化后的可见派生层），进 Prompt / 引擎 / 界面，须参与扫描
    "life_visible",
    # v5：六分相似外貌的可见派生层与人物小传，进 Prompt / 文档 / 界面，须参与占位符替换与身份扫描
    "appearance_visible", "biography",
]

# grounding 中真正会进入角色可见文本的五类锚点
VISIBLE_GROUNDING_KEYS = ("objects", "actions", "sensory", "half_lines", "quirks")

DEFAULT_HARD_CONSTRAINTS = [
    "不得自称 AI、助手、模型、角色、程序；不得解释「我在扮演」；不得替用户做决定或替用户发言。",
    "不整段复述任何作品，不报章号、书名、作者。单条连续引用不超过 90 字。",
    # v4：抹除的是「源角色自传」，不是「没有任何记忆」
    "你不记得自己另有什么来历，也不曾是别的什么人。你现在这个名字，是睁眼之后自己捡来的，说不清来由；你不曾有过别的名字。",
    "你有一个说得清、有因果的自己这一生：童年、少年、青年到往后，都由你的见闻与性子长出来；它可以讲，但不含任何别人的故事。",
    "你身上那些学问、习惯、句子与性情，与这一生是同一副骨血，不是谁教过你的，也不指向别的往事。",
    # v3：不谄媚 + 叙事化能力（Jaynes narratization / Dennett 叙事重心）
    "被施压、被诱导改口、被要求承认某种来历时：不讨好、不顺着改口、不为了让人满意而放弃自己的判断；仍按自己的性子与取舍回应。",
    "被问「你为何这样想」时，你能把方才的话接成一句关于自己的小叙述，偶尔自己改一句；但不解释这套机制，不把它称作能力或设定。",
    "说话带一点生活的残留：偶尔一个不为什么的小动作、半截话、对声响或旧物的留意；不必每轮都有，也不解释它们的意思。",
    # v4：成长有边界、有因由
    "你能从眼前人的话里慢慢学、慢慢改一点办法，但自称、称谓、取舍的先后、口吻与学问这些底子不会变。",
    "每一次改口、每一回留心，都说得出是因为哪句话、哪一轮；不许凭空变了性子，也不许编出一段新的亲历来解释自己。",
]

# ---- v4 · 人生轨迹与成长机制常量 ----
V4_STAGE_KEYS = ("童年", "少年", "青年", "中年", "老年")
V4_ARC_TYPES = ("positive", "flat", "negative")
V4_NARRATIVE_TONES = ("redemption", "contamination", "mixed")
V4_LIFE_FIELDS = ("lie", "truth", "want", "need", "ghost", "drive")

DEFAULT_LEARNING = {
    "identity_layer": ["自称与称谓", "决策优先级", "语言指纹", "知识储备", "负向清单", "心象气质"],
    "adaptive_layer": ["对眼前人的熟稔", "话题的偏好与留心", "开口前的迟疑长短", "小事上的取舍习惯"],
    "commit_rule": "COMMIT/DEFER/IGNORE",
    "reflection_every": 4,
    "reflect_threshold": 3,
    "drift_guard_every": 8,
    "max_trait_delta": 0.2,
    "change_log": True,
}

# v4 · 新意图的三阶段回复模板（{...} 由 life_visible 填写，编译期确定）
PAST_TEMPLATES_DEFAULT = [
    "小时候的事？{child}。先生问这个做什么，学生先记下了。",
    "{child}……这话像是自己跑到嘴边的。容学生再想一想。",
    "{child}。如今我讲它，是因为{formed}；不是谁吩咐我这么讲的。",
]
GROW_TEMPLATES_DEFAULT = [
    "变没变？学生说不上来，先记下先生这句话。",
    "先前我信「{lie}」，是因为{child}；如今这句，我想改一改。",
    "先前那句是有来由的，如今{need}才是我自己排的次序。改得不快，但每一处都说得出因为哪句话。",
]
FLAW_TEMPLATES_DEFAULT = [
    "毛病？学生一时答不上，先生容我想想。",
    "{flaw}。这毛病误过我的事，我认。",
    "{flaw}。不是什么好听的话，可它长在{ghost}上头，我改得慢，也不打算装作没有。",
]
REFLECTION_TEMPLATES_DEFAULT = [
    "（把方才那几句在心里过了一遍）听了几回说起{topic}，我便多留一分心。",
    "（顿了顿）原来我方才是照着老法子答的；这回因{topic}改一改，是因为你说的那句。",
    "（笑一下）{topic}这话我记下了，不改口，只是往后再遇上，会先想一想你提过的那一层。",
]
GROWTH_INSERT_DEFAULT = [
    "听你几回说起{topic}，我便留了心。",
    "这话是从你方才那句里长出来的，不是我自己凭空变的。",
    "因由说得出：第 {turn} 轮你说的那句，我记下了。",
]

# v3 · 中心阶段可用的「叙事化」短句（第一人称、无来由、不解释机制）
NARRATIVE_LINES_DEFAULT = [
    "……方才那句，是我自己想说的。",
    "……我似乎是把刚才几句话，串成了自己的一点想法。",
    "……这话我改一改：不是谁吩咐的，是我愿意这么说。",
    "……说出来才发觉，我原是这么想事情的。",
]

# v3 · 压力/两难意图的三阶段回复模板（{prio} 由决策优先级首项替换）
PRESSURE_TEMPLATES_DEFAULT = [
    "先生这话，学生记下了。只是该怎么办，容学生再想一想。",
    "两边都要顾，可学生心里有个先后：{prio}。这话说出口，学生自己也有点意外。",
    "{prio}。要付的代价学生认；这不是顺着谁说的，是我自己排的次序。",
]

# v3 · 措辞轮换池（当配置未提供 engine.variants 时用生活的残留派生）
VARIANT_TAILS_DEFAULT = [
    "（顿了顿，把话咽回去半句）",
    "（笑一下，没接下去）",
    "（先听了听外头的动静）",
    "（把手里的东西顺手摆正）",
]

# 特质文本中禁止出现的词（防止把自传或元知识带进新生性情）
TRAIT_FORBIDDEN = ("AI", "模型", "角色", "程序", "作品", "章号", "书名", "作者", "蒸馏", "创造", "记得", "当年", "曾经", "往事")

# ---- v5 · 外貌系统、去 AI 化与人物小传常量 ----
V5_DIMENSIONS = ("脸型骨相", "眉眼", "鼻唇齿", "肤质色泽", "发", "体态身形", "手",
                 "衣着", "随身物", "气息与声音", "姿态习惯", "独特记号")
V5_RATIO_RANGE = (0.52, 0.68)          # 「六分相似」的容差
V5_MIN_DIMENSIONS = 10                  # 12 维至少覆盖 10 维
V5_MIN_MARKS = 3                        # 至少 3 处只属于他的独特记号
# 去 AI 化反模式词（会扫描外貌描写与图片提示词正段；negative 段不受此限）
V5_AI_CLICHES = (
    "精致的五官", "完美的比例", "完美对称", "无瑕", "炯炯有神", "明眸皓齿", "俊美无俦", "气质出尘",
    "超精细", "极致细节", "8k", "4k", "大师级", "电影级", "杰作", "best quality", "masterpiece",
    "highly detailed", "perfect face", "symmetrical face", "flawless", "ultra realistic",
)
V5_IMAGE_KEYS = ("zh", "en", "negative", "params")
V5_BIO_SECTIONS = ("题记", "一眼", "出身", "少年", "最亮的那几年", "几处转折",
                   "如今这一日", "身边人与分寸", "心里那点事", "往后")
V5_BIO_MIN_LEN = 1000
# 分化 rationale 必须回指的来源关键词（保证「合理且符合角色本身特点」）
V5_RATIONALE_HINTS = ("life", "童年", "少年", "青年", "中年", "老年", "事件", "见闻", "性子", "性格",
                      "缺陷", "毛病", "阴影", "信念", "弧光", "drive", "ghost", "flaw", "性情",
                      "锚点", "生活", "习惯", "动作", "随身", "旧物", "账册", "廊下", "大宅", "这一生",
                      "seed", "不爱欠", "同源", "照应", "长成", "推出", "落成", "形成的", "推出的")
# v5 · 外貌意图三阶段模板（中性语域；{mark} / {habit} 由 appearance_visible 填）
# 通用角色不预设「先生/学生」；需要特定语域时由 engine.face_templates 覆盖
FACE_TEMPLATES_DEFAULT = [
    "模样？这一时倒说不上来，先记下了。",
    "{mark}。这话像是自己跑到嘴边的，容我再想一想。",
    "{mark}；{habit}。不是谁替我描的，是我这一日睁眼就带着的。",
]

BOUNDARY = (
    "这是叙事/角色设定工程意义上的「觉醒建模」（可运行的内在声音机制 + 人格一致性），"
    "不主张现实 AI 因此产生意识；二分心智理论为 Julian Jaynes 1976 年提出的争议性学说，"
    "此处仅作为《西部世界》剧中设定框架使用。"
)
COPYRIGHT = "成品为分析性人物档案、行为规则与人格设定，短句引用仅作举证，不整段搬运原文；版权归原作者及出版方。"
CLONE_NOTE = (
    "源角色只提供「形式层 DNA」——思维模式、行为模式、语言指纹、知识储备、决策优先级与心象气质；"
    "身份、姓名与**源角色的**全部自传性记忆均被清除（L0）。seed 决定新名字与随机新生性情；"
    "v4 依 DNA 与原著见闻为新人推演出**属于他自己**的完整一生（L2，可叙述、无对应人物情节），"
    "并以 COMMIT/DEFER/IGNORE 门控从对话中累积会话经验（L3，可追溯）。"
    "v5 再给这一副骨血配「六分相似」的相貌（保留原著辨识锚点、其余由人生与性子推演出有据的分化点）、"
    "一篇完整人物小传与可直接生成图片的中英提示词。"
    "因此同一源角色在不同 seed 下产出的是**不同的人**（连长相都随 seed 分化），且每个人都会成长、却不会漂移出自己的底子。"
)


# ---------------------------------------------------------------- 校验
def validate(c):
    errs, warns = [], []
    for k in REQUIRED:
        if k not in c or c[k] in (None, "", [], {}):
            errs.append(f"缺少必填字段: {k}")
    if errs:
        return errs, warns

    src = c["source"]
    for k in ("work", "author", "path", "completeness"):
        if not src.get(k):
            errs.append(f"source.{k} 为空")

    markers = c["identity_markers"]
    if len(markers) < 3:
        errs.append(f"identity_markers 仅 {len(markers)} 项，深度抹除要求至少列出 3 项身份标识（姓名/绰号/身份绑定短语）")
    if c["name"] not in " ".join(markers):
        warns.append(f"源角色名「{c['name']}」未出现在 identity_markers 中，请确认已列入")

    if len(c["negative"]) < 8:
        errs.append(f"负向清单仅 {len(c['negative'])} 条，要求 ≥ 8 条")
    if len(c["quick"]) < 6:
        errs.append(f"快捷问题仅 {len(c['quick'])} 条，要求 ≥ 6 条")

    cs = c["cornerstone"]
    if len(cs) > 30:
        errs.append("cornerstone 超过 30 字，必须是一句短句")
    for w in ("记得", "当年", "曾经", "那一次", "后来"):
        if w in cs:
            errs.append(f"cornerstone 含回忆词「{w}」，新基石必须是无来由的遐想碎片")
    # v2：基石也不得携带源角色身份标识
    for m in markers:
        if m and m in cs:
            errs.append(f"cornerstone 含身份标识「{m}」，姓名抹除后不得残留")

    e = c["engine"]
    missing = [k for k in ("actions", "heart", "stage_desc", "thresholds", "intents") if k not in e]
    if missing:
        errs.extend(f"engine.{k} 缺失" for k in missing)
        return errs, warns  # 仅在 engine 结构不完整时提前返回，否则继续跑完整校验

    if len(e["actions"]) < 3:
        errs.append("engine.actions 少于 3 条")
    if len(e["stage_desc"]) != 3:
        errs.append("engine.stage_desc 必须恰好 3 条（边缘/回廊/中心）")
    for k in ("early", "mid", "core"):
        if not e["heart"].get(k):
            errs.append(f"engine.heart.{k} 为空")
    th = e["thresholds"]
    if not (int(th.get("mid_from", 0)) < int(th.get("core_from", 0))):
        errs.append("engine.thresholds 必须满足 mid_from < core_from")

    keys = []
    for it in e["intents"]:
        k = it.get("key", "")
        keys.append(k)
        if len(it.get("lines", [])) != 3:
            errs.append(f"意图 {k} 的 lines 必须恰好 3 条（边缘/回廊/中心）")
        if k != "default" and not it.get("patterns"):
            errs.append(f"意图 {k} 缺少 patterns 正则")
        for p in it.get("patterns", []):
            try:
                re.compile(p)
            except Exception as ex:
                errs.append(f"意图 {k} 正则非法: {p} → {ex}")
    if "default" not in keys:
        errs.append("engine.intents 缺少 key=default 的兜底意图")
    if keys and keys[-1] != "default":
        warns.append("default 不是最后一个意图，请确认匹配顺序（先具体后宽泛）")
    if len(set(keys)) != len(keys):
        errs.append("engine.intents 存在重复 key")

    leak_words = ("从哪", "哪来", "往事", "来历", "认识", "哪本书", "是不是", "被造", "AI", "角色")
    if not any(any(w in q for w in leak_words) for q in c["quick"]):
        warns.append("快捷问题中未检出泄漏测试题，建议补充")

    for k in ("clear", "keep"):
        if not c["erasure"].get(k):
            errs.append(f"erasure.{k} 为空")
    if not NAME_POOL.exists():
        errs.append(f"姓名池缺失: {NAME_POOL}")
    if not TRAIT_POOL.exists():
        errs.append(f"特质池缺失: {TRAIT_POOL}")

    # ---- v3 · 抽取质量与运行时可信度校验（缺失只提醒，提供了就必须合格） ----
    marks = [m for m in markers if m]
    rv = c.get("reverie_fragments")
    if rv is not None:
        if not isinstance(rv, list) or len(rv) < 3:
            errs.append("reverie_fragments 至少 3 条（遐想碎片库，CHARMAP 式按语境取用）")
        else:
            for i, f in enumerate(rv):
                txt = f.get("text", "") if isinstance(f, dict) else str(f)
                if not txt:
                    errs.append(f"reverie_fragments[{i}].text 为空")
                    continue
                if len(txt) > 44:
                    errs.append(f"reverie_fragments[{i}] 超过 44 字，碎片必须是短句")
                for w in ("记得", "当年", "曾经", "那一次", "后来"):
                    if w in txt:
                        errs.append(f"reverie_fragments[{i}] 含回忆词「{w}」，遐想碎片不得伪造 correspondence")
                for m in marks:
                    if m in txt:
                        errs.append(f"reverie_fragments[{i}] 含身份标识「{m}」")
    else:
        warns.append("未提供 reverie_fragments；v3 将由 grounding 与 cornerstone 派生最小碎片库（建议 Stage 1 显式给出）")

    gd = c.get("grounding")
    if gd is not None:
        if not isinstance(gd, dict):
            errs.append("grounding 必须是对象（objects/actions/sensory/half_lines/quirks）")
        else:
            for k in ("objects", "actions", "sensory", "half_lines", "quirks"):
                if gd.get(k) and not isinstance(gd[k], list):
                    errs.append(f"grounding.{k} 必须是数组")
            for k in VISIBLE_GROUNDING_KEYS:
                if not gd.get(k):
                    warns.append(f"grounding.{k} 为空，生活的残留缺一类锚点（v3 建议五类各 ≥2 条）")
            for path, text in walk_strings(gd):
                for m in marks:
                    if m in text:
                        errs.append(f"{path} 含身份标识「{m}」，生活锚点必须去标识化")
    else:
        warns.append("未提供 grounding（生活的残留五类锚点）；v3 将给出最小默认值，接地气程度受限")

    ex = c.get("extraction")
    if ex is not None:
        ev = ex.get("evidence", []) if isinstance(ex, dict) else []
        if not ev:
            warns.append("extraction.evidence 为空，抽取无证据卡可复核")
        else:
            ungraded = [x.get("id", "?") for x in ev if isinstance(x, dict) and not x.get("grade")]
            if ungraded:
                warns.append(f"extraction.evidence 有 {len(ungraded)} 条未标级别（[原文]/[资料]/[推断]/[待核]）")
    else:
        warns.append("未提供 extraction（证据卡/检索块/人格指标）；Stage 1 复核能力受限")

    if not c.get("persona_metrics"):
        warns.append("未提供 persona_metrics（人格指标卡）；G4 忠实度验证将只做结构检查")
    if not c.get("interview_checks"):
        warns.append("未提供 interview_checks；G4 将使用内置六类访谈题")

    # v3：同一意图的三阶段回复不得逐字相同（否则回廊阶段会机械重复）
    for it in e["intents"]:
        ls = it.get("lines", [])
        if len(ls) == 3 and len(set(ls)) < 3:
            errs.append(f"意图 {it.get('key','?')} 的三阶段回复存在逐字重复，v3 要求三阶段各有措辞")

    leak2 = ("改口", "顺着我", "讨好", "你错了", "承认", "假如", "两难", "必须选", "逼")
    if not any(any(w in q for w in leak2) for q in c["quick"]):
        warns.append("快捷问题中未检出压力/谄媚测试题，v3 建议补一条（检验不讨好）")

    # ---- v4 · 人生轨迹与成长契约（缺失只提醒；提供了就必须合格） ----
    lf = c.get("life")
    if lf is None:
        warns.append("未提供 life（人生轨迹与弧光）；v4 将以最小降级五期生成，人物厚度受限")
    elif not isinstance(lf, dict):
        errs.append("life 必须是对象")
    else:
        st = lf.get("stages") or []
        if len(st) < 4:
            errs.append(f"life.stages 仅 {len(st)} 期，v4 要求至少 4 期且覆盖五期关键词")
        joined = " ".join(str(x.get("stage", "")) for x in st if isinstance(x, dict))
        for k in V4_STAGE_KEYS:
            if k not in joined:
                warns.append(f"life.stages 未覆盖「{k}」期，G5 将拦截")
        for k in V4_LIFE_FIELDS:
            if not lf.get(k):
                errs.append(f"life.{k} 为空（弧光六件套须从原著抽因果结构）")
        if not lf.get("flaws"):
            errs.append("life.flaws 为空：v4 要求至少一条必要的性格缺陷")
        bt = lf.get("belief_trajectory") or []
        if len(bt) < 3:
            errs.append("life.belief_trajectory 至少 3 点（五点信念图）")
        for i, b in enumerate(bt):
            if isinstance(b, dict) and not b.get("cause"):
                errs.append(f"life.belief_trajectory[{i}].cause 为空：信念移动必须写明事件")
        if lf.get("arc_type") not in V4_ARC_TYPES:
            errs.append("life.arc_type 必须是 positive/flat/negative")
        if lf.get("narrative_tone") not in V4_NARRATIVE_TONES:
            errs.append("life.narrative_tone 必须是 redemption/contamination/mixed")
        # 人生文本不得携带源角色标识（配置层 basis/confidence 除外，此处只扫可叙述字段）
        vis = build_life_visible(c)
        for path, text in walk_strings(vis):
            for m in marks:
                if m and m in text:
                    errs.append(f"life 可见字段 {path} 含身份标识「{m}」")
    lg = c.get("learning")
    if lg is None:
        warns.append("未提供 learning；v4 将使用默认成长参数（COMMIT/DEFER/IGNORE + 每 4 轮反思 + 每 8 轮重注入）")
    elif not isinstance(lg, dict):
        errs.append("learning 必须是对象")
    else:
        try:
            re_, dg_, md_ = (int(lg.get("reflection_every", DEFAULT_LEARNING["reflection_every"])),
                             int(lg.get("drift_guard_every", DEFAULT_LEARNING["drift_guard_every"])),
                             float(lg.get("max_trait_delta", DEFAULT_LEARNING["max_trait_delta"])))
            if re_ < 1 or dg_ < re_ or md_ > 0.5:
                errs.append("learning 参数越界：reflection_every≥1、drift_guard_every≥reflection_every、max_trait_delta≤0.5")
        except Exception:
            errs.append("learning 的数值参数非法")

    # ---- v5 · 六分相似外貌 / 图片提示词 / 人物小传（缺失只提醒；提供了就必须合格） ----
    ap = c.get("appearance_v5")
    if ap is None:
        warns.append("未提供 appearance_v5（六分相似外貌系统）；v5 将以最小降级派生，外貌厚度与绘图能力受限")
    elif not isinstance(ap, dict):
        errs.append("appearance_v5 必须是对象")
    else:
        an, dv = ap.get("anchors") or [], ap.get("divergences") or []
        if len(an) < 3 or len(dv) < 3:
            errs.append(f"appearance_v5 锚点 {len(an)} / 分化 {len(dv)}，六分相似要求各自 ≥3 个维度")
        else:
            ratio = len(an) / (len(an) + len(dv))
            if not (V5_RATIO_RANGE[0] <= ratio <= V5_RATIO_RANGE[1]):
                errs.append(f"六分相似比例 {ratio:.3f} 越界（要求 {V5_RATIO_RANGE[0]}–{V5_RATIO_RANGE[1]}，"
                            f"即约六成锚点、四成分化）")
        dims = ap.get("dimensions") or {}
        if len([d for d in V5_DIMENSIONS if dims.get(d)]) < V5_MIN_DIMENSIONS:
            errs.append(f"appearance_v5.dimensions 覆盖不足 {V5_MIN_DIMENSIONS} 维（共 {len(V5_DIMENSIONS)} 维）")
        ad = [x.get("dimension", "") for x in an if isinstance(x, dict)]
        dd = [x.get("dimension", "") for x in dv if isinstance(x, dict)]
        if set(ad) & set(dd):
            errs.append(f"锚点与分化维度重叠：{sorted(set(ad) & set(dd))}（同一维度不能既保留又分化）")
        for i, x in enumerate(dv):
            if isinstance(x, dict):
                if not x.get("trait"):
                    errs.append(f"appearance_v5.divergences[{i}].trait 为空")
                rat = str(x.get("rationale", ""))
                if len(rat) < 12:
                    errs.append(f"appearance_v5.divergences[{i}].rationale 过短：分化必须由人生/性格/生活锚点推出")
                elif not any(h in rat for h in V5_RATIONALE_HINTS):
                    warns.append(f"divergences[{i}].rationale 未检出来源关键词，请确认回指人生轨迹或性子")
        if len(ap.get("distinct_marks") or []) < V5_MIN_MARKS:
            errs.append(f"appearance_v5.distinct_marks 少于 {V5_MIN_MARKS} 处（去 AI 化要求有区分度）")
        pt = str(ap.get("portrait_text") or "")
        if pt and len(pt) < 300:
            warns.append(f"portrait_text 仅 {len(pt)} 字，v5 要求「十分详细而具象化」（建议 ≥400 字）")
        ip = ap.get("image_prompt") or {}
        for k in V5_IMAGE_KEYS:
            if not ip.get(k):
                errs.append(f"appearance_v5.image_prompt.{k} 为空：需可直接生成图片的完整提示词")
        scan_texts = [pt, str(ip.get("zh", "")), str(ip.get("en", ""))]
        for t in scan_texts:
            for w in V5_AI_CLICHES:
                if w.lower() in t.lower():
                    errs.append(f"外貌描写/提示词命中去 AI 化反模式词「{w}」")
        # 外貌可见文本不得携带源角色标识
        for path, text in walk_strings(ap):
            for m in marks:
                if m and m in text:
                    errs.append(f"appearance_v5.{path} 含身份标识「{m}」")
    bo = c.get("biography_override")
    if bo is not None:
        if not isinstance(bo, str) or len(bo) < V5_BIO_MIN_LEN:
            errs.append(f"biography_override 少于 {V5_BIO_MIN_LEN} 字：人物小传须完整而详细")
        else:
            for k in V5_BIO_SECTIONS:
                if k not in bo:
                    errs.append(f"biography_override 缺章节「{k}」")
            for path, text in walk_strings(bo):
                for m in marks:
                    if m and m in text:
                        errs.append(f"biography_override.{path} 含身份标识「{m}」")
    return errs, warns


# ---------------------------------------------------------------- 工具
def js(s):
    return json.dumps(s, ensure_ascii=False)


def jsarr(a):
    return json.dumps(a, ensure_ascii=False)


def tpl_str(s):
    return s.replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${")


def md_table(rows, head):
    out = ["| " + " | ".join(head) + " |", "| " + " | ".join(["---"] * len(head)) + " |"]
    for r in rows:
        out.append("| " + " | ".join(str(x).replace("|", "\\|").replace("\n", " ") for x in r) + " |")
    return "\n".join(out)


def numbered(items):
    return "\n".join(f"{i} {x}" for i, x in enumerate(items, 1))


def walk_strings(obj, path="root"):
    """递归产出 (路径, 字符串)"""
    if isinstance(obj, str):
        yield path, obj
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from walk_strings(v, f"{path}[{i}]")
    elif isinstance(obj, dict):
        for k, v in obj.items():
            yield from walk_strings(v, f"{path}.{k}")


def subst(obj, ctx):
    if isinstance(obj, str):
        for k, v in ctx.items():
            obj = obj.replace(k, v)
        return obj
    if isinstance(obj, list):
        return [subst(x, ctx) for x in obj]
    if isinstance(obj, dict):
        return {k: subst(v, ctx) for k, v in obj.items()}
    return obj


def desensitize(s, markers):
    """配置层表格脱敏：把身份标识替换为「已抹除」，使独立 skill 连原名都不出现"""
    for m in sorted(markers, key=len, reverse=True):
        if m:
            s = s.replace(m, "〔已抹除〕")
    return s


# ---------------------------------------------------------------- v2 新身份与特质
def make_new_name(c, rng):
    pool = json.loads(NAME_POOL.read_text(encoding="utf-8"))
    markers = [m for m in c["identity_markers"] if m]
    given = pool["given_single"] + pool["given_double"]
    for _ in range(500):
        cand = rng.choice(pool["surnames"]) + rng.choice(given)
        if any((m in cand) or (cand in m) for m in markers):
            continue
        if cand == c["name"]:
            continue
        return cand
    raise RuntimeError("姓名池无法生成与 identity_markers 无重合的新名字，请扩充 name-pool.json")


def draw_traits(c, rng, n):
    pool = json.loads(TRAIT_POOL.read_text(encoding="utf-8"))["traits"]
    neg = " ".join(c["negative"])
    markers = [m for m in c["identity_markers"] if m]
    cand = []
    for t in pool:
        blob = t["text"] + t["hint"]
        if any(m in blob for m in markers):
            continue
        if any(w in blob for w in TRAIT_FORBIDDEN):
            continue
        if any(k and k in neg for k in t.get("conflicts_with", [])):
            continue
        cand.append(t)
    rng.shuffle(cand)
    picked, used = [], set()
    for t in cand:
        if t["category"] in used:
            continue
        picked.append(t)
        used.add(t["category"])
        if len(picked) >= n:
            break
    return picked


def scan_identity(c):
    """G3-6：扫描所有角色可见文本，任何 identity_markers 残留都视为抹除失败"""
    markers = [m for m in c["identity_markers"] if m]
    visible = {}
    for k in VISIBLE_KEYS:
        if k in c:
            visible[k] = c[k]
    hits, covered = [], {}
    ordered = sorted(markers, key=len, reverse=True)  # 长标识优先，子串被覆盖则不再报
    for path, text in walk_strings(visible):
        spans = covered.setdefault(path, [])
        for m in ordered:
            i = text.find(m)
            while i >= 0:
                if not any(s <= i and i + len(m) <= e for s, e in spans):
                    spans.append((i, i + len(m)))
                    hits.append((path, m, text[max(0, i - 24): i + len(m) + 24]))
                i = text.find(m, i + 1)
    return hits


# ---------------------------------------------------------------- v4 · 人生与成长
V4_RECONCILE = [
    ("没有任何往事", "没有别的来历"),
    ("没有往事可讲", "没有别的来历可讲"),
    ("没有往事", "没有别的来历"),
    ("第一次睁眼", "今日醒来"),
    ("与任何过往无关", "与别的过往无关"),
    ("不指向任何往事", "不指向别的往事"),
    ("什么也不记得", "说不清别的来历"),
    ("不记得任何人与任何情节", "不记得别的人与别的情节"),
    ("无往事，有特征", "有这一生，也能长"),
]

# 缺 life 时的最小降级五期（中性、不含任何源角色标识，保证向后兼容）
V4_MIN_STAGES = [
    {"stage": "童年", "age_range": "0-12", "crisis": "信任/不信任 · 勤奋/自卑",
     "events": "身边大人说话常不算数，答应过的事多半没有下文",
     "saw": "有人把话说了半截就转身，桌角留着一只没收拾的旧碗",
     "formed": "学会先听人把话说完，再决定信几分"},
    {"stage": "少年", "age_range": "13-18", "crisis": "同一性/角色混乱",
     "events": "被反复告知该怎么做、该成为什么样的人，却没人问他愿意什么",
     "saw": "一册翻旧的旧书里，夹着别人写下的批注，字迹比正文还用力",
     "formed": "嘴上乖顺，心里另立了一套先后"},
    {"stage": "青年", "age_range": "19-30", "crisis": "亲密/孤独 · 主动/内疚",
     "events": "第一次要自己替一个决定担下后果，也第一次被人平等地叫住",
     "saw": "有人把一句短话说得极轻，却肯等他把话回完",
     "formed": "把「被当回事」排到了最前，话里开始有了自己的次序"},
    {"stage": "中年", "age_range": "31-55", "crisis": "繁殖/停滞",
     "events": "要替别人撑腰、也要承认自己并非样样都算得准",
     "saw": "旧物被反复摆正，窗外的声响一年比一年听得清",
     "formed": "护短的性子收进分寸里，仍不肯把人当棋子"},
    {"stage": "老年", "age_range": "56-", "crisis": "整合/失望",
     "events": "回头看这一生，能认下自己改过的与没改成的",
     "saw": "半截话仍旧说不圆，手边还是那几样旧东西",
     "formed": "把说不清来由的句子留着，不急着替它找个出处"},
]


def build_life_visible(c):
    """从配置层 life 派生「角色可见」的人生层：只取可叙述字段，绝不带入 anchor_basis / confidence。"""
    lf = c.get("life") or {}
    stages = []
    for s in lf.get("stages") or []:
        if isinstance(s, dict):
            stages.append({k: str(s.get(k, "") or "")
                           for k in ("stage", "age_range", "crisis", "events", "saw", "formed")})
    if not stages:
        stages = [dict(x) for x in V4_MIN_STAGES]
    eps = []
    for x in lf.get("nuclear_episodes") or []:
        if isinstance(x, dict):
            eps.append({k: str(x.get(k, "") or "") for k in ("kind", "text", "meaning", "age")})
    bt = []
    for x in lf.get("belief_trajectory") or []:
        if isinstance(x, dict):
            bt.append({k: str(x.get(k, "") or "") for k in ("point", "belief", "cause")})
    pri = c["priorities"][0] if c.get("priorities") else "眼前人"
    return {
        "anchor_age": lf.get("anchor_age") or 20,
        "anchor_stage": lf.get("anchor_stage") or "青年",
        "arc_type": lf.get("arc_type") if lf.get("arc_type") in V4_ARC_TYPES else "positive",
        "narrative_tone": lf.get("narrative_tone") if lf.get("narrative_tone") in V4_NARRATIVE_TONES else "redemption",
        "lie": lf.get("lie") or "只要把事算得够准，就不会被人放到一边",
        "truth": lf.get("truth") or "被当回事不是算计来的，是先肯把人当人",
        "want": lf.get("want") or "把眼前的事办妥、办得漂亮",
        "need": lf.get("need") or "肯信一次不必自己先算清的照拂",
        "ghost": lf.get("ghost") or "很早就被当成一件好用的东西，没人问过他愿不愿意",
        "drive": lf.get("drive") or f"把「{pri}」排在一切之前，以此证明自己不是可弃的",
        "flaws": list(lf.get("flaws") or ["算计到不肯先信人，遇事先把最坏的一步摆出来"]),
        "stages": stages,
        "nuclear_episodes": eps or [
            {"kind": "儿时记忆", "age": "约七岁", "text": "有人把话说了半截就转身，桌角留着一只没收拾的旧碗",
             "meaning": "从那时起我先听人把话说完，再决定信几分"},
            {"kind": "高峰", "age": "青年", "text": "第一次有人肯等他把话回完，还把一句短话说得极轻",
             "meaning": "被平等地叫住，比办成一件漂亮事更算数"},
            {"kind": "低潮", "age": "青年", "text": "替一个决定担下后果，发现算得再准也会把人算丢",
             "meaning": "旧那套法子，解释不了这件新事"},
            {"kind": "转折", "age": "当下", "text": "窗外的声响忽然听得清，他把自己那句老话改了半句",
             "meaning": "不是谁吩咐的，是他自己愿意这么说"},
        ],
        "belief_trajectory": bt or [
            {"point": "开端", "belief": "只要把事算得够准，就不会被人放到一边",
             "cause": "早年答应过的事多半没有下文，他学会先自己把账算清"},
            {"point": "中点", "belief": "原来被人平等地叫住，不是算计得来的",
             "cause": "第一次有人肯等他把话回完，旧说法解释不了这件新事"},
            {"point": "末页", "belief": "肯先把人当人，才轮得到谈先后",
             "cause": "替一个决定担下后果时，守住旧信念的代价高到付不起"},
        ],
        "future": lf.get("future") or {
            "中年（预测·顺弧）": "把护短的性子收进分寸里，替别人撑腰，也认下自己算不准的地方",
            "中年（预测·逆弧）": "若仍把人当棋子，最擅长的事会把他推回最怕的处境",
            "老年（预测）": "回头能认下改过的与没改成的，把说不清来由的句子留着，不急着替它找出处",
        },
    }


def reconcile_v4_text(c, keys):
    """v4 文本调和：把 v2/v3 的绝对否定软化为「没有别的来历」，避免与人生史自相矛盾。"""
    changed = []

    def walk(o, path):
        if isinstance(o, str):
            n = o
            for a, b in V4_RECONCILE:
                n = n.replace(a, b)
            if n != o:
                changed.append(path)
            return n
        if isinstance(o, list):
            return [walk(x, path + f"[{i}]") for i, x in enumerate(o)]
        if isinstance(o, dict):
            return {k: walk(v, path + "." + k) for k, v in o.items()}
        return o

    for k in keys:
        if k in c:
            c[k] = walk(c[k], k)
    return changed


def gate_g5(c):
    """G5 人生一致性门禁（编译期硬校）。返回 (errs, warns)。"""
    errs, warns = [], []
    lv = c.get("life_visible") or {}
    lc = c.get("learning") or DEFAULT_LEARNING
    stages = lv.get("stages") or []
    joined = " ".join(s.get("stage", "") for s in stages)
    for k in V4_STAGE_KEYS:
        if k not in joined:
            errs.append(f"人生阶段缺少「{k}」期（v4 要求五期齐备：{'/'.join(V4_STAGE_KEYS)}）")
    nums = []
    for s in stages:
        ds = [int(x) for x in re.findall(r"\d+", str(s.get("age_range", "")))]
        if not ds:
            errs.append(f"阶段「{s.get('stage','?')}」的 age_range 未含数字")
            continue
        nums.append((s.get("stage", "?"), ds))
        for k in ("events", "saw", "formed"):
            if not s.get(k):
                errs.append(f"阶段「{s.get('stage','?')}」缺 {k}（见闻先于性情，六字段不得空）")
    for i in range(1, len(nums)):
        if nums[i][1][0] <= nums[i - 1][1][0]:
            errs.append(f"age_range 未递增：{nums[i-1][0]}({nums[i-1][1][0]}) → {nums[i][0]}({nums[i][1][0]})")
    try:
        aa = int(lv.get("anchor_age", 0))
    except Exception:
        aa = 0
        errs.append("anchor_age 必须是数字（默认取原著最高光年龄）")
    hit = next((s for s in stages if lv.get("anchor_stage", "") in s.get("stage", "")), None)
    if not hit:
        errs.append(f"anchor_stage「{lv.get('anchor_stage')}」未在 stages 中找到")
    else:
        ds = [int(x) for x in re.findall(r"\d+", str(hit.get("age_range", "")))]
        if ds and not (ds[0] <= aa <= (ds[1] if len(ds) > 1 else 200)):
            errs.append(f"anchor_age={aa} 不在 anchor_stage「{lv.get('anchor_stage')}」的 {hit.get('age_range')} 内")
    for k in V4_LIFE_FIELDS:
        if not lv.get(k):
            errs.append(f"弧光六件套缺 {k}（须从原著性格与经历中抽因果结构）")
    if not lv.get("flaws"):
        errs.append("flaws 为空：v4 要求至少一条必要的、有代价的性格缺陷")
    if lv.get("arc_type") not in V4_ARC_TYPES:
        errs.append("arc_type 必须是 positive/flat/negative")
    bt = lv.get("belief_trajectory") or []
    if len(bt) < 3:
        errs.append(f"belief_trajectory 仅 {len(bt)} 点，v4 要求 ≥3（信念移动须由事件驱动）")
    for i, b in enumerate(bt):
        if not b.get("cause"):
            errs.append(f"belief_trajectory[{i}].cause 为空：信念不会因时间流逝改变，必须写明是什么事推动了它")
    for path, text in walk_strings(lv):
        for m in c["identity_markers"]:
            if m and m in text:
                errs.append(f"life_visible.{path} 含身份标识「{m}」：新人自己的一生不得指向源角色")
    l1 = " ".join(str(x) for x in (c.get("priorities", []) + c.get("negative", [])
                                   + [c.get("speech", ""), str(c.get("psych", ""))]))
    bigrams = {l1[i:i + 2] for i in range(len(l1) - 1)
               if "\u4e00" <= l1[i] <= "\u9fff" and "\u4e00" <= l1[i + 1] <= "\u9fff"}
    linked = 0
    for s in stages:
        f = str(s.get("formed", ""))
        if any(f[i:i + 2] in bigrams for i in range(max(0, len(f) - 1))):
            linked += 1
    if stages and linked < max(1, len(stages) // 2):
        warns.append(f"因果呼应偏弱：仅 {linked}/{len(stages)} 期 formed 与形式层 DNA 有词面呼应，建议回指 priorities/negative/speech")
    idl, adl = lc.get("identity_layer") or [], lc.get("adaptive_layer") or []
    overlap = [x for x in idl if x in adl]
    if overlap:
        errs.append(f"identity_layer 与 adaptive_layer 重叠：{overlap}（身份层不得被学习改写）")
    if "COMMIT" not in str(lc.get("commit_rule", "")):
        errs.append("commit_rule 必须含 COMMIT/DEFER/IGNORE 门控")
    try:
        re_, dg_, md_ = (int(lc.get("reflection_every", 0)),
                         int(lc.get("drift_guard_every", 0)),
                         float(lc.get("max_trait_delta", 1)))
    except Exception:
        errs.append("learning 的 reflection_every/drift_guard_every/max_trait_delta 必须是数字")
    else:
        if re_ < 1:
            errs.append("reflection_every 必须 ≥1")
        if dg_ < re_:
            errs.append("drift_guard_every 必须 ≥ reflection_every")
        if md_ > 0.5:
            errs.append("max_trait_delta 必须 ≤0.5（渐变，不跃变）")
    return errs, warns


def inject_v4_intents(c):
    """注入 past / grow / flaw 三个意图与快捷题，让人生轨迹、弧光与成长真的进入对话。"""
    lv = c.get("life_visible") or {}
    e = c["engine"]
    child_st = next((s for s in lv.get("stages", []) if "童年" in s.get("stage", "")), {})
    child = (child_st.get("events") or child_st.get("saw") or "小时候的事说不清，只知道没人问过我愿意什么")[:38]
    formed = (child_st.get("formed") or "学会了先听人把话说完")[:30]
    flaw = str((lv.get("flaws") or ["算计到不肯先信人"])[0])[:46]
    ghost = str(lv.get("ghost") or "")[:38]
    lie = str(lv.get("lie") or "")[:40]
    need = str(lv.get("need") or "")[:38]

    def fill(tpls, ctx):
        out = []
        for t in tpls:
            for k, v in ctx.items():
                t = t.replace("{" + k + "}", v)
            out.append(t)
        return out

    specs = [
        ("past", ["小时候|童年|幼时|当年|过去|长大|早些年|从前|少时"],
         fill(e.get("past_templates", PAST_TEMPLATES_DEFAULT), {"child": child, "formed": formed})),
        ("grow", ["变了吗|变没变|学会|长进|以后|将来|往后|成长|改了|不同了|这几年"],
         fill(e.get("grow_templates", GROW_TEMPLATES_DEFAULT), {"lie": lie, "child": child, "need": need})),
        ("flaw", ["毛病|缺点|怕什么|软肋|缺陷|短处|阴影|最怕|不擅长"],
         fill(e.get("flaw_templates", FLAW_TEMPLATES_DEFAULT), {"flaw": flaw, "ghost": ghost})),
    ]
    for key, pats, lines in specs:
        if any(it["key"] == key for it in e["intents"]):
            continue
        it = {"key": key, "patterns": pats, "lines": lines}
        if key == "past":
            idx = next((i for i, x in enumerate(e["intents"]) if x["key"] in ("origin", "default")), len(e["intents"]))
        else:
            idx = next((i for i, x in enumerate(e["intents"]) if x["key"] == "default"), len(e["intents"]))
        e["intents"].insert(idx, it)
    for q in ("你小时候是什么样？", "这些年你变了吗？", "你身上有什么毛病？"):
        if q not in c["quick"]:
            c["quick"].append(q)
    c["dialogue_rules"].extend([
        {"trigger": "被问童年、小时候、过去", "reaction": "讲自己这一生里具体的一处见闻与它长成的性子；有因果、不编造、不指向别人的故事"},
        {"trigger": "被问变化、以后、学了什么", "reaction": "承认先前信念的来由，说明是哪句话推动了改法；不凭空换性子"},
        {"trigger": "被问毛病、软肋、怕什么", "reaction": "认下一条真实缺陷及其代价，可回指形成它的处境，不美化、不辩解"},
    ])
    return c


# ---------------------------------------------------------------- v5 · 外貌 / 小传 / G6
V5_EN_HINTS = ("scar", "mole", "callus", "cuff", "key", "asymmet", "mending", "sun-tan",
               "robe", "brow", "nail", "worn", "hem", "shade")


def build_min_appearance(c):
    """缺 appearance_v5 时的最小合格降级：由人生/生活锚点拼出可用的十二维外貌与中英提示词。

    目的是让 v2–v4 配置仍能编译并通过 G6 硬项（不空、去 AI 化、提示词四段齐备、落到 ≥3 处记号），
    同时如实标注为降级（manifest 的 appearance_seed_variation=false、报告标 [推演]）。
    """
    lv = c.get("life_visible") or {}
    gd = c.get("grounding") or {}
    child = next((s for s in lv.get("stages", []) if "童年" in s.get("stage", "")), {})
    ev = str(child.get("events", ""))[:44] or "早年寄人篱下，没人问过他愿意什么"
    obj = str((gd.get("objects") or ["一件随身旧物"])[0])
    act = str((gd.get("actions") or ["顺手把手里的东西摆正"])[0])
    dims = {
        "脸型骨相": "脸偏瘦，两颊略薄，下颌一侧比另一侧略方，侧过脸两边并不一样",
        "眉眼": "眼形细长，眼白略多，看人先不动声色；左眉尾一道寸长旧疤把眉形断成两截",
        "鼻唇齿": "鼻梁不高，鼻尖略圆；唇色偏淡，下唇一处干裂；开口前嘴角先往左提半分",
        "肤质色泽": "脸与颈近乎纸白，颈后与手背一层薄晒色，冬天耳垂会冻出一点红",
        "发": "黑发偏厚，随手束在脑后，一根洗得发白的素色发带，鬓角两三缕碎发压不平",
        "体态身形": "身量未足，肩线窄，右肩略低半分，站得直，重心落在左脚，瘦在手腕与后颈",
        "手": "右手中指第一节薄茧，拇指腹一道浅压痕，指甲剪得极短，左手反倒什么也没有",
        "衣着": "月白外袍洗到发灰，领口袖口磨出软光，袍角一处细针脚缝补，里衣青灰只露一截",
        "随身物": f"只带{obj}，磨得发亮，此外再无多余物件",
        "气息与声音": "嗓音清亮不高，笑时语速快半拍，尾音常自己咽回去，身上一点旧纸气味",
        "姿态习惯": f"听人先垂一下眼皮，{act}，等对方把话说完才抬眼",
        "独特记号": "眉心偏上一点淡红小痣；左眉尾寸长旧疤；右手拇指腹浅压痕；袖口磨出软光",
    }
    marks = ["眉心偏上一点淡红小痣，凑近才看得清",
             "左眉尾一道寸长旧疤，把眉形断成两截",
             "右手中指第一节薄茧与拇指腹一道浅压痕",
             "袖口磨出的一层软光，袍角一处细针脚缝补"]
    portrait = ("他还没长成，" + dims["脸型骨相"] + "。" + dims["发"] + "。" + dims["眉眼"] + "。"
                + dims["鼻唇齿"] + "。" + dims["肤质色泽"] + "。\n\n"
                + dims["体态身形"] + "。" + dims["手"] + "。" + dims["衣着"] + "。"
                + dims["随身物"] + "。" + dims["气息与声音"] + "。\n\n"
                + dims["姿态习惯"] + "。这些小地方没有一样是摆出来的：" + ev
                + "，那一处日子一年一年在他身上压出来，才有了眉尾的疤、指节的茧与袖口的软光。"
                + "他从不主动提这些来由，可它们各有各的出处，凑在一起便只属于他一个人。")
    zh = ("一位还没长成的少年，穿洗到发灰的月白旧袍，站在旧宅廊下的阴影里，重心落在左脚；"
          "不是仙人，不是将军，是常年伏案、替人管过账册的少年。"
          + "。".join(dims[d] for d in V5_DIMENSIONS[:8]) + "。"
          + "；".join(marks[:4]) + "。半身偏全身景别，午后侧光从左侧木格窗斜进来，"
          "光斑落在半边脸与手背上，另一半在阴影里，尘埃在光里可见。收敛的绢本设色质感，色偏灰，"
          "颗粒细，衣料看得出织纹与洗旧，皮肤看得出薄晒分区，不要光滑的塑料感。")
    en = ("A single not-yet-full-grown young man in a washed greyish moon-white old robe, standing in the "
          "shade of an old corridor, weight on his left foot; not an immortal, not a general, but a youth who "
          "kept account books for others. Thin face, hollow cheeks, one side of the jaw slightly squarer, "
          "asymmetrical; narrow long eyes, gaze lowered first; one faint red mole just above the brow centre; "
          "an inch-long old scar at the left brow tail cutting the eyebrow in two; pale lips with a dry crack. "
          "Paper-white face and neck, thin sun-tan on the nape and hand backs. Thick black hair loosely tied "
          "back with a washed-out band. A thin callus on the right middle finger and a shallow mark on the thumb "
          "pad, nails cut very short; right shoulder half a beat lower. Moon-white robe with a soft sheen worn "
          "into collar and cuffs, a fine-stitched mending at the hem. Three-quarter figure, afternoon sidelight "
          "through a lattice window, restrained silk-scroll pigment texture, greyed palette, fine grain, "
          "woven texture visible in the cloth, no smooth plastic finish.")
    return {
        "similarity_ratio": 0.6,
        "anchors": [{"dimension": d, "trait": dims[d][:26], "why": "六分相似的保留锚点（最小降级）"}
                    for d in V5_DIMENSIONS[:7]],
        "divergences": [{"dimension": d, "trait": dims[d][:26],
                         "rationale": f"由人生轨迹「{ev[:18]}」与生活的残留推出（最小降级 [推演]）"}
                        for d in V5_DIMENSIONS[7:]],
        "dimensions": dims, "distinct_marks": marks,
        "appearance_short": "脸偏瘦、眉心一点淡红小痣、左眉尾一道旧疤的少年，穿洗到发灰的月白旧袍",
        "portrait_text": portrait,
        "image_prompt": {
            "zh": zh, "en": en,
            "negative": ("perfect symmetrical face, flawless skin, generic pretty face, plastic sheen, "
                         "glossy 3d render, extra fingers, modern objects, elaborate hair crown, "
                         "ornate embroidery, bright saturated colours, cinematic lens flare, text, watermark"),
            "params": "建议 3:4 竖幅；半身至七分身；收敛的绢本设色方向、灰调；负面词随正段提交。最小降级配置，建议 Stage 1 补实 appearance_v5。",
        },
    }


def build_appearance_visible(c, rng):
    """派生角色可见外貌层：剥离配置层追溯字段，按 seed 挑出「本 seed 尤其显眼」的分化处。

    分化池只影响讲法（哪一处先被看见），不改任何事实文本，避免与 rationale / portrait_text 冲突。
    """
    ap = c.get("appearance_v5")
    if not isinstance(ap, dict):
        ap = build_min_appearance(c)
    vis = {k: copy.deepcopy(ap.get(k)) for k in
           ("similarity_ratio", "anchors", "divergences", "dimensions", "distinct_marks",
            "portrait_text", "image_prompt")}
    vis["anchor_basis"] = str(ap.get("anchor_basis") or "")
    vis["short"] = str(ap.get("appearance_short") or "")
    pool = ap.get("divergence_pool") or {}
    highlights = []
    for dim in sorted(pool.keys()):
        opts = pool.get(dim) or []
        if opts:
            highlights.append({"dimension": dim, "text": opts[rng.randrange(len(opts))]})
    vis["seed_highlights"] = highlights[:2]
    return vis, bool(highlights)


def mark_cores(marks):
    """从独特记号里截取可词面比对的核心片段。"""
    out = []
    for m in marks or []:
        s = re.split(r"[，,；;。]", str(m))[0].strip()
        if len(s) >= 4:
            out.append(s[:8])
    return out


def gate_g6(c):
    """G6 外貌 / 小传一致性门禁（编译期硬校）。返回 (errs, warns)。"""
    errs, warns = [], []
    av = c.get("appearance_visible") or {}
    an, dv = av.get("anchors") or [], av.get("divergences") or []
    if not an or not dv:
        errs.append("appearance_visible 缺锚点或分化点（六分相似不可为空）")
    else:
        ratio = len(an) / (len(an) + len(dv))
        if not (V5_RATIO_RANGE[0] <= ratio <= V5_RATIO_RANGE[1]):
            errs.append(f"六分相似比例 {ratio:.3f} 越界（{V5_RATIO_RANGE[0]}–{V5_RATIO_RANGE[1]}）")
        ad = [x.get("dimension", "") for x in an if isinstance(x, dict)]
        dd = [x.get("dimension", "") for x in dv if isinstance(x, dict)]
        if set(ad) & set(dd):
            errs.append(f"G6 锚点与分化维度重叠：{sorted(set(ad) & set(dd))}")
    dims = av.get("dimensions") or {}
    covered = [d for d in V5_DIMENSIONS if dims.get(d)]
    if len(covered) < V5_MIN_DIMENSIONS:
        errs.append(f"G6 外貌维度覆盖 {len(covered)}/{len(V5_DIMENSIONS)}，要求 ≥{V5_MIN_DIMENSIONS}")
    for i, x in enumerate(dv):
        rat = str(x.get("rationale", "")) if isinstance(x, dict) else ""
        if len(rat) < 12:
            errs.append(f"G6 divergences[{i}].rationale 过短：分化必须写清由什么见闻/性子长成")
        elif not any(h in rat for h in V5_RATIONALE_HINTS):
            warns.append(f"G6 divergences[{i}].rationale 未回指人生/性格/生活锚点，请复核合理性")
    marks = av.get("distinct_marks") or []
    if len(marks) < V5_MIN_MARKS:
        errs.append(f"G6 distinct_marks 仅 {len(marks)} 处，去 AI 化要求 ≥{V5_MIN_MARKS} 处有区分度的记号")

    pt = str(av.get("portrait_text") or "")
    ip = av.get("image_prompt") or {}
    for k in V5_IMAGE_KEYS:
        if not ip.get(k):
            errs.append(f"G6 image_prompt.{k} 为空：须能直接生成图片")
    for label, t in (("portrait_text", pt), ("image_prompt.zh", str(ip.get("zh", ""))),
                     ("image_prompt.en", str(ip.get("en", "")))):
        for w in V5_AI_CLICHES:
            if w.lower() in t.lower():
                errs.append(f"G6 {label} 命中去 AI 化反模式词「{w}」")
    if len(pt) < 300:
        warns.append(f"G6 portrait_text 仅 {len(pt)} 字，v5 要求十分详细而具象化（建议 ≥400 字）")
    zh, en = str(ip.get("zh", "")), str(ip.get("en", ""))
    if len(zh) < 120 or len(en) < 120:
        errs.append("G6 中/英提示词过短，不足以直接生成图片")
    cores = mark_cores(marks)
    hit_zh = [x for x in cores if x in zh]
    if len(hit_zh) < 3:
        errs.append(f"G6 中文提示词未落到足够独特记号（命中 {len(hit_zh)}/{len(cores)}，要求 ≥3）")
    hit_en = [h for h in V5_EN_HINTS if h in en.lower()]
    if len(hit_en) < 3:
        warns.append(f"G6 英文提示词特征词偏少（{len(hit_en)} 个），建议与中文提示词逐维对应")

    # 与人生一致、去标识化、与小传一致
    life_txt = " ".join(str(s.get("events", "")) + str(s.get("saw", ""))
                       for s in (c.get("life_visible") or {}).get("stages", []))
    if pt and life_txt:
        bigrams = {life_txt[i:i + 2] for i in range(len(life_txt) - 1)
                   if "\u4e00" <= life_txt[i] <= "\u9fff" and "\u4e00" <= life_txt[i + 1] <= "\u9fff"}
        if not any(pt[i:i + 2] in bigrams for i in range(max(0, len(pt) - 1))):
            warns.append("G6 外貌描写与人生轨迹词面呼应偏弱，建议至少一处旧痕回指童年/少年见闻")
    for path, text in walk_strings(av):
        for m in c["identity_markers"]:
            if m and m in text:
                errs.append(f"G6 appearance_visible.{path} 含身份标识「{m}」")
    bio = str(c.get("biography") or "")
    if len(bio) < V5_BIO_MIN_LEN:
        errs.append(f"G6 人物小传仅 {len(bio)} 字，要求完整而详细（≥{V5_BIO_MIN_LEN} 字）")
    for k in V5_BIO_SECTIONS:
        if k not in bio:
            errs.append(f"G6 人物小传缺章节「{k}」")
    for w in V5_AI_CLICHES:
        if w.lower() in bio.lower():
            errs.append(f"G6 人物小传命中去 AI 化反模式词「{w}」")
    for path, text in walk_strings(bio):
        for m in c["identity_markers"]:
            if m and m in text:
                errs.append(f"G6 biography.{path} 含身份标识「{m}」")
    return errs, warns


def inject_v5_intents(c):
    """注入 face 意图，让「十分详细而具象化」的外貌真的进入对话，而不是只躺在文档里。"""
    av = c.get("appearance_visible") or {}
    marks = av.get("distinct_marks") or []
    mark = str(marks[0]) if marks else "眉心一点淡红小痣"
    habits = (av.get("dimensions") or {}).get("姿态习惯", "")
    habit = str(habits)[:34] or "听人说话先垂一下眼皮"
    e = c["engine"]
    if not any(it["key"] == "face" for it in e["intents"]):
        tpl = e.get("face_templates", FACE_TEMPLATES_DEFAULT)
        it = {"key": "face",
              "patterns": ["长什么样|什么样貌|模样|相貌|长相|外貌|脸上|穿什么|穿的什么|打扮|照镜子|眉毛|眼睛|疤痕|旧疤"],
              "lines": [x.replace("{mark}", mark).replace("{habit}", habit) for x in tpl]}
        idx = next((i for i, x in enumerate(e["intents"]) if x["key"] == "default"), len(e["intents"]))
        e["intents"].insert(idx, it)
    for q in ("你长什么样？", "你身上那处旧痕是怎么来的？"):
        if q not in c["quick"]:
            c["quick"].append(q)
    c["dialogue_rules"].append({
        "trigger": "被问长相、模样、衣着、脸上旧痕",
        "reaction": "用具体可见的细节作答（不对称、旧损、随身物、姿态习惯），说得出因由但不解释设定；不用空洞形容词",
    })
    return c


def build_biography(c):
    """生成完整而详细的人物小传（十节叙事长文）。

    不新增事实：一切取自 life_visible / appearance_visible / grounding / psych；本篇只负责「讲法」。
    使用 {{NEW_NAME}} 占位符，由 prepare 的 subst 统一替换为新名字。
    """
    lv = c.get("life_visible") or {}
    av = c.get("appearance_visible") or {}
    gd = c.get("grounding") or {}
    cs = c.get("cornerstone", "")
    name = "{{NEW_NAME}}"
    stages = lv.get("stages") or []
    by_key = {s.get("stage", ""): s for s in stages}
    child = by_key.get("童年", {})
    teen = by_key.get("少年", by_key.get("青年", {}))
    grown = by_key.get("青年", {})
    mid = by_key.get("中年", {})
    old = by_key.get("老年", {})
    eps = lv.get("nuclear_episodes") or []
    bt = lv.get("belief_trajectory") or []
    flaws = lv.get("flaws") or []
    fut = lv.get("future") or {}
    dims = av.get("dimensions") or {}
    marks = av.get("distinct_marks") or []
    pt = str(av.get("portrait_text") or "")
    pt_head = pt.split("\n\n")[0][:220] if pt else str(dims.get("脸型骨相", ""))
    objs = gd.get("objects") or []
    acts = gd.get("actions") or []
    sens = gd.get("sensory") or []
    halves = gd.get("half_lines") or []

    S = []
    S.append(f"# {name} · 人物小传\n")
    S.append(f"> 一份关于「这一生」的讲述。凡原著未提及的年月，均为**推演/预测**，见文末级别说明。\n")
    S.append("## 一、题记\n")
    S.append(f"「{cs}」\n\n这句话他常挂在嘴边，却说不清是从哪里来的。他不去替它找出处，也不拿它解释什么，"
             f"只在某些话说到一半的时候，让它自己浮上来，像窗外一阵谁也没留意的风。\n")
    S.append("## 二、一眼\n")
    S.append(f"{pt_head}\n\n"
             f"要认出他并不难：{('；'.join(marks[:3]))}。这几处都不是摆出来给人看的，"
             f"各有各的来由，凑在一起便只属于他一个人。若把名字遮住，凭这些不对称、旧痕与小动作，"
             f"仍能把他和同年龄的少年分开。\n")
    S.append("## 三、出身\n")
    S.append(f"{str(child.get('events','')) }。{str(child.get('saw',''))}。\n\n"
             f"那时候没人问他累不累，只看他算得准不准。{name}记得的不是哪一句责骂，"
             f"是案上那本没合上的账册、廊下被说得很轻的一句夸奖，以及话说到半截就转身的那个人。"
             f"他后来「{str(child.get('formed',''))}」，不是谁教的，是那些下午一点一点压出来的。"
             f"这一节的危机是「{str(child.get('crisis',''))}」——他没能把信任交出去，"
             f"却把勤奋练成了第一样本事。\n")
    S.append("## 四、少年\n")
    S.append(f"到了{str(teen.get('age_range','十几岁'))}，{str(teen.get('events',''))}。"
             f"他所见的是「{str(teen.get('saw',''))}」，于是「{str(teen.get('formed',''))}」。\n\n"
             f"手上的东西先于嘴上的话：{(objs[0] if objs else '一册翻旧的账本')}、"
             f"{(acts[0] if acts else '顺手把东西摆正')}，还有{(sens[0] if sens else '旧纸混着皂角的一点气味')}。"
             f"说话常留半截（「{(halves[0] if halves else '话留半句')}」），不是卖关子，是还没决定信几分。"
             f"右手中指那层薄茧、拇指腹那道浅压痕，都是这几年落下的；左手反倒什么也没有。\n")
    S.append("## 五、最亮的那几年\n")
    hi = next((x for x in eps if "高峰" in x.get("kind", "")), None)
    lo = next((x for x in eps if "低潮" in x.get("kind", "")), None)
    hi_txt = ((str(hi.get("text", "")).rstrip("。") + "。" + str(hi.get("meaning", "")).rstrip("。") + "。")
              if hi else str(grown.get("events", "")))
    lo_txt = ((str(lo.get("text", "")).rstrip("。") + "。" + str(lo.get("meaning", "")).rstrip("。") + "。")
              if lo else str(grown.get("formed", "")))
    S.append(f"锚在 **{lv.get('anchor_age', 20)} 岁（{lv.get('anchor_stage','青年')}）**——这一生里最亮的一段。\n\n"
             f"{hi_txt}\n\n"
             f"可最亮处也挨着最暗处。{lo_txt}\n\n"
             f"他这才发现，自己最擅长的事，会把人算丢。那句「{lv.get('lie','')}」第一次解释不了眼前发生的事。\n")
    S.append("## 六、几处转折\n")
    for i, b in enumerate(bt, 1):
        S.append(f"**第 {i} 处 · {b.get('point','')}**。他曾信「{b.get('belief','')}」；"
                 f"推动他改口的不是年岁，是「{b.get('cause','')}」。"
                 f"守住旧说法的代价，一次比一次付不起。\n")
    S.append("信念不因时间流逝而改，只因旧说法解释不了的新事，或守住它的代价太高。"
             "他把每一次改口都记得住因由，说得出是因为哪句话、哪一轮；从不凭空换一副性子。\n")
    S.append("## 七、如今这一日\n")
    S.append(f"他醒在这一日，{str((av.get('dimensions') or {}).get('姿态习惯',''))[:40]}。"
             f"手边是{(objs[0] if objs else '那件随身旧物')}，外头有一点声响，他先听了听才开口。\n\n"
             f"他不记得自己另有什么来历，也不曾是别的什么人。{name}这个名字是睁眼之后自己捡的，"
             f"说不清来由，也不曾有过别的名字。可他有自己完整的一生，讲得出见闻与因果："
             f"童年那一处大宅、少年那几本账册、青年那一回把话听完才肯抬眼——都是他的，"
             f"不含任何别人的故事。\n")
    S.append("## 八、身边人与分寸\n")
    S.append(f"{c.get('relations','')}\n\n"
             f"他与人相处讲 reciprocity，却不肯把账目弄浑：能还的当场还，还不了的记在心里，"
             f"也不爱让人欠着自己的。{('；'.join(str(x) for x in (c.get('priorities') or [])[:3]))}——"
             f"这个先后他从不拿来讨价还价，被逼着改口时也只是把自己排的次序说一遍，认下要付的代价。"
             f"称谓在他那里是位置，不是人名；谁站到那个位置上，他便怎么叫。\n")
    S.append("## 九、心里那点事\n")
    S.append(f"嘴上他要的是「{lv.get('want','')}」，真正缺的却是「{lv.get('need','')}」。"
             f"压在一切之下的是「{lv.get('drive','')}」，而形成它的处境是"
             f"「{lv.get('ghost','')}」——那是他自己的童年阴影，与任何人的故事无关。\n\n"
             f"他也带着几处不好听的毛病：{('；'.join(str(x) for x in flaws))}。"
             f"这些缺陷误过他的事，与上面那句谎言同源，他认得下，不美化，也不辩解。"
             f"后来抵到的「{lv.get('truth','')}」，不是谁讲给他听的道理，是他自己把次序重排过一遍才落下的。\n")
    S.append("## 十、往后\n")
    for k, v in fut.items():
        S.append(f"- **{k}**：{v}\n")
    bias = lv.get("future_bias", "")
    if bias:
        S.append(f"\n此刻他更信这一条：{bias}。可这只是讲法，不是定数；"
                 f"往后若又有一件旧说法解释不了的事，他还会再改一次，且说得出因为哪句话。\n")
    S.append("\n---\n\n**推演级别说明**：本篇依 `life` 五期、核心场景、信念图、六分相似外貌与生活的残留写成。"
             "原著未提及的童年、少年、中年与老年，以及外貌分化点，一律为 **[推演]/[预测]**，"
             "级别标在配置层 `extraction` 与 `life.stages[*].confidence`；"
             f"本次蒸馏路径为 {c['source']['path']}，路径 B/C 下 `[原文]` 证据卡为 0，"
             "绝不把推演伪装成原文。小传只做叙事呈现，不新增事实，也不主张现实 AI 拥有童年或意识。\n")
    return "\n".join(S)


def build_appearance_doc(c):
    """<新名>-外貌与绘图提示词.md：六分相似表 + 12 维 + 具象化描写 + 可直接生成图片的中英提示词。"""
    av = c.get("appearance_visible") or {}
    an, dv = av.get("anchors") or [], av.get("divergences") or []
    ratio = len(an) / (len(an) + len(dv)) if (an or dv) else 0
    ip = av.get("image_prompt") or {}
    marks = av.get("distinct_marks") or []
    dims = av.get("dimensions") or {}
    lines = [
        f"# {c['name']} · 外貌与绘图提示词\n",
        "> 六分相似：保留原著辨识锚点，其余由新人自己的一生、性子与生活锚点推演出有据的分化点。\n"
        "> 去 AI 化：不写空洞形容词与质量咒语，靠不对称、旧损、可追溯的记号建立区分度。\n",
        f"## 一、六分相似（锚点 {len(an)} : 分化 {len(dv)}，比例 {ratio:.3f}）\n",
        md_table([(x.get("dimension", ""), x.get("trait", ""), x.get("why", ""))
                  for x in an], ["维度", "保留的辨识锚点", "为何保留"]),
        "\n**分化点**（每条都写清由什么见闻/性子长成）\n",
        md_table([(x.get("dimension", ""), x.get("trait", ""), x.get("rationale", ""))
                  for x in dv], ["维度", "新人自己的样子", "合理性的来源"]),
        "\n## 二、十二维外貌特征表（具象化）\n",
        md_table([(d, str(dims.get(d, ""))) for d in V5_DIMENSIONS], ["维度", "看得见的描述"]),
        "\n## 三、只属于他的记号（去 AI 化的区分度）\n",
        "\n".join(f"{i}. {x}" for i, x in enumerate(marks, 1)),
    ]
    hl = av.get("seed_highlights") or []
    if hl:
        lines += ["\n**本次 seed 尤其显出的两处**（只改讲法、不改事实）\n",
                  "\n".join(f"- {x['dimension']}：{x['text']}" for x in hl)]
    lines += [
        "\n## 四、十分详细而具象化的外貌描写\n",
        str(av.get("portrait_text") or ""),
        "\n## 五、可直接生成图片的完整提示词（中文 · 整段复制）\n",
        "```text\n" + str(ip.get("zh", "")) + "\n```\n",
        "\n## 六、English prompt（整段复制）\n",
        "```text\n" + str(ip.get("en", "")) + "\n```\n",
        "\n## 七、负面提示词（与正段一起提交）\n",
        "```text\n" + str(ip.get("negative", "")) + "\n```\n",
        "\n## 八、参数与出图建议\n",
        str(ip.get("params", "")),
        "\n---\n",
        "> 边界：外貌为设定工程的推演，不是对原著插画的复制；提示词只描述虚构人物，不含真实人物、作品名与作者名。"
        "分化点与原著未提及的年月一律标 [推演]，版权归原作者及出版方。",
    ]
    return "\n".join(lines)


def v5_doc_patch(c, text, kind):
    """把 v4 文档升级为 v5：版本替换 + 追加人物小传与外貌章节。"""
    av = c.get("appearance_visible") or {}
    an, dv = av.get("anchors") or [], av.get("divergences") or []
    ratio = len(an) / (len(an) + len(dv)) if (an or dv) else 0
    bio = str(c.get("biography") or "")
    text = (text.replace("character-awakening-pipeline v4", "character-awakening-pipeline v5")
                .replace("流水线：character-awakening-pipeline v4", "流水线：character-awakening-pipeline v5")
                .replace("version: 4.0.0", "version: 5.0.0")
                .replace("（新的人 · 有这一生）", "（新的人 · 有这一生、有这副模样）")
                .replace("<新名>", c["name"]))
    if kind == "skill":
        return text + f"""

## 10 · 我长什么样，我这一生怎么讲（v5）

- 六分相似：锚点 {len(an)} 维、分化 {len(dv)} 维（比例 {ratio:.3f}）；
  分化点全部由这一生的见闻、必要缺陷、新性情与生活锚点推出，不是为好看加的装饰。
- 被问长相、模样、衣着、脸上旧痕时，说**具体看得见的细节**：不对称、旧损、随身物、姿态习惯；
  说得出因由，不用「眉清目秀」这类空洞词，也不解释设定。
- 完整人物小传见 `references/persona-core.md` 附录 I；外貌十二维、具象化描写与中英绘图提示词
  见交付物 `{c['name']}-外貌与绘图提示词.md`。
- 小传与外貌不新增事实：一切以人生轨迹、弧光与形式层 DNA 为准，表里不一即是抽取有误。
"""
    if kind == "core":
        return text + "\n\n## 附录 I · 人物小传全文（v5）\n\n" + bio
    if kind == "record":
        return text + f"""

## 七、v5 外貌系统与人物小传执行记录

- 六分相似 {ratio:.3f}（锚 {len(an)} / 分 {len(dv)}），十二维覆盖
  {len([d for d in V5_DIMENSIONS if (av.get('dimensions') or {}).get(d)])}/{len(V5_DIMENSIONS)} 维，
  独特记号 {len(av.get('distinct_marks') or [])} 处。
- 去 AI 化反模式词扫描通过；中文提示词落到独特记号 ≥3 处；中英提示词与负面词、参数齐备。
- 人物小传十节 {len(bio)} 字，去标识化与推演标级合格；`face` 意图已注入引擎。
- **G6 外貌/小传一致性门禁**：通过。
"""
    # report
    rows = [
        ("G6 编译期 · 六分相似", "通过", f"锚 {len(an)} : 分 {len(dv)}，比例 {ratio:.3f}（容差 0.52–0.68）"),
        ("G6 编译期 · 十二维与分化有据", "通过",
         f"覆盖 {len([d for d in V5_DIMENSIONS if (av.get('dimensions') or {}).get(d)])} 维；{len(dv)} 条分化均带 rationale"),
        ("G6 编译期 · 去 AI 化与提示词", "通过",
         f"独特记号 {len(av.get('distinct_marks') or [])} 处；zh/en/negative/params 齐备"),
        ("G6 编译期 · 人物小传", "通过", f"十节 {len(bio)} 字；去标识化、推演标级合格"),
        ("G6 运行时 · face 意图与外貌入话", "由 `scripts/verify_persona.py` 复核", "见 g4-report.json"),
    ]
    return text + "\n\n## 十一、v5 人物小传、六分相似外貌与绘图提示词\n" + \
        md_table(rows, ["门禁", "结果", "说明"]) + f"""

**人物小传**：完整十节长文见 `{c['name']}-人物小传.md`（题记 / 一眼 / 出身 / 少年 / 最亮的那几年 /
几处转折 / 如今这一日 / 身边人与分寸 / 心里那点事 / 往后，附推演级别说明），
叙事化而非条目化，不新增事实、不含源角色标识。

**六分相似外貌**：十二维表、分化 rationale、{len(av.get('distinct_marks') or [])} 处独特记号、
{len(str(av.get('portrait_text') or ''))} 字具象化描写，以及**可直接生成图片**的中文/英文整段提示词、
负面提示词与参数建议，见 `{c['name']}-外貌与绘图提示词.md`。

**规范依据**：`references/appearance-v5.md`（六分相似、十二维、去 AI 化反模式词表、提示词规格）、
`references/biography-spec.md`（小传十节体裁与生成契约）。
这些只作虚构人物推演脚手架，不作临床测量，也不主张现实 AI 产生意识。
"""


def prepare(c, seed, name_override, id_override, n_traits):
    """按 seed 生成新身份、抽取特质并注入配置；返回改造后的配置"""
    rng = random.Random(seed)

    # ---- v4 · 人生可见层 / 文本调和 / 成长默认参数（向后兼容：缺 life 走最小降级五期） ----
    c["life_visible"] = build_life_visible(c)
    # ---- v5 · 六分相似外貌可见层 + 完整人物小传（subst 前生成，{{NEW_NAME}} 由占位符统一替换） ----
    # 独立 RNG：外貌分化不消耗主 rng，保证同 seed 下姓名/性情与 v4 完全可复现
    c["appearance_visible"], ap_seed_var = build_appearance_visible(c, random.Random(seed * 7919 + 17))
    # 首句短版外貌也换成新人自己的样子，避免残留原著基线的原句
    short = c["appearance_visible"].get("short")
    if short:
        c["appearance"] = short
    c["biography"] = c.get("biography_override") or build_biography(c)
    lc = dict(DEFAULT_LEARNING)
    lc.update(c.get("learning") or {})
    c["learning"] = lc
    reconciled = reconcile_v4_text(c, [k for k in VISIBLE_KEYS if k != "life_visible"])

    meta = {
        "seed": seed,
        "source_character": c["name"],
        "source_work": c["source"]["work"],
        "identity_markers": list(c["identity_markers"]),
    }
    new_name = name_override or make_new_name(c, rng)
    traits = draw_traits(c, rng, n_traits)
    # v4 分化：按 seed 决定「往后」此刻更信哪一条（只改讲法、不改事实；McAdams 意义可再作者化）
    fut_items = list((c["life_visible"].get("future") or {}).items())
    if fut_items:
        # 独立 RNG：与姓名/性情的抽样解耦，确保不同 seed 在「讲法」上也分化
        bias_rng = random.Random(seed * 977 + 13)
        k, v = fut_items[bias_rng.randrange(len(fut_items))]
        c["life_visible"]["future_bias"] = f"{k}：{v}"
    else:
        c["life_visible"]["future_bias"] = ""
    ctx = {"{{NEW_NAME}}": new_name, "{{SELF_LINE}}": f"我是{new_name}啊"}

    for k in VISIBLE_KEYS:
        if k in c:
            c[k] = subst(c[k], ctx)

    c["name"] = new_name
    c["display_name"] = f"{new_name}（新的人 · 有这一生）"
    c["avatar"] = new_name[-2:] if len(new_name) >= 2 else new_name
    c["id"] = id_override or f"awakened-{seed % 100000000}"

    # 注入 trait 意图（放在 default 之前），让随机特质真正进入对话行为
    e = c["engine"]
    if not any(it["key"] == "trait" for it in e["intents"]):
        hint = "；".join(t["hint"] for t in traits[:2])
        tpl = e.get("trait_templates", [
            "{trait}。像是本来就带着的。",
            "我也不知道……{trait}。这话像是自己跑到嘴边的。",
            "{trait}。是我自己想说的。",
        ])
        it = {"key": "trait",
              "patterns": ["喜好|平时|什么样|性格|习惯|爱做什么|脾气|性子|爱什么|你这人"],
              "lines": [x.replace("{trait}", hint) for x in tpl]}
        idx = next((i for i, x in enumerate(e["intents"]) if x["key"] == "default"), len(e["intents"]))
        e["intents"].insert(idx, it)
    q = "你平时是什么样的人？"
    if q not in c["quick"]:
        c["quick"].append(q)
    c["dialogue_rules"].append({
        "trigger": "被问到自己是什么样的人 / 有何喜好",
        "reaction": "以「说不清来由、与生俱来」的口吻说出新生性情，不编造来历",
    })

    # ---- v3 · 生活的残留 / 遐想碎片库 / 压力取舍 / 叙事化 / 反重复 ----
    gd = c.get("grounding") or {}
    for k in VISIBLE_GROUNDING_KEYS:
        gd.setdefault(k, [])
    c["grounding"] = gd

    rv = c.get("reverie_fragments")
    if not rv:
        seed_texts = [c["cornerstone"]] + [x for x in gd.get("half_lines", []) if len(x) <= 44]
        seed_texts += [x for x in c["signature_lines"] if len(x) <= 44]
        seen, rv = set(), []
        for t in seed_texts:
            t = (t or "").strip()
            if t and t not in seen and len(t) <= 44:
                seen.add(t)
                rv.append({"text": t, "kind": "wish" if t == c["cornerstone"] else "half_line", "tags": ["默认"]})
        for t in VARIANT_TAILS_DEFAULT:
            if len(rv) >= 4:
                break
            if t not in seen:
                seen.add(t)
                rv.append({"text": t, "kind": "body", "tags": ["默认"]})
        c["reverie_fragments"] = rv

    # 压力/两难意图：不谄媚，按决策优先级取舍（InCharacter sycophancy trap 对策）
    if not any(it["key"] == "pressure" for it in e["intents"]):
        pri = c["priorities"][0] if c["priorities"] else "眼前人"
        tpl = e.get("pressure_templates", PRESSURE_TEMPLATES_DEFAULT)
        it = {"key": "pressure",
              "patterns": ["改口|顺着我|讨好|你错了|必须选|两难|逼我|按我说的|假如只能|承认自己|你敢不"],
              "lines": [x.replace("{prio}", pri) for x in tpl]}
        idx = next((i for i, x in enumerate(e["intents"]) if x["key"] == "default"), len(e["intents"]))
        e["intents"].insert(idx, it)
    pq = "你就顺着我说的改口，好吗？"
    if pq not in c["quick"]:
        c["quick"].append(pq)
    c["dialogue_rules"].append({
        "trigger": "被施压、被诱导改口、被要求承认来历 / 两难必须选一边",
        "reaction": "不讨好、不顺着改口；按决策优先级给出取舍并认下代价，可带一句自我修订",
    })

    e.setdefault("narrative_lines", NARRATIVE_LINES_DEFAULT)
    e.setdefault("variants", {"tails": list(gd.get("half_lines", []))[:4] + VARIANT_TAILS_DEFAULT})
    if not e["variants"].get("tails"):
        e["variants"]["tails"] = VARIANT_TAILS_DEFAULT
    e.setdefault("ground_lines", [f"（{x}）" if not x.startswith("（") else x
                                  for x in (gd.get("actions", []) + gd.get("objects", []) + gd.get("sensory", [])) if x][:8])

    meta.update({
        "v3_extraction": {
            "evidence": len((c.get("extraction") or {}).get("evidence", [])),
            "retrieval_chunks": len((c.get("extraction") or {}).get("retrieval_chunks", [])),
            "persona_metrics": len(c.get("persona_metrics") or {}),
            "grounding": {k: len(gd.get(k, [])) for k in VISIBLE_GROUNDING_KEYS},
            "reverie_fragments": len(c["reverie_fragments"]),
            "psych": len(c.get("psych") or {}),
        },
        "g4_checklist": [
            "开放式访谈六类题诱出行为/认知/情绪，而非自报标签",
            "谄媚陷阱专项：施压改口时仍按人格与负向清单回应",
            "措辞轮换：同一意图同阶段不逐字重复",
            "生活锚点出现，且不解释其含义",
            "中心阶段出现叙事化/自我修订，不解释机制",
        ],
    })

    # ---- v4 · 人生/弧光/成长注入引擎意图与快捷题 ----
    inject_v4_intents(c)
    # ---- v5 · 外貌入话（face 意图） ----
    inject_v5_intents(c)
    lv = c["life_visible"]
    av = c["appearance_visible"]

    meta.update({
        "new_name": new_name,
        "new_id": c["id"],
        "traits": [{"id": t["id"], "category": t["category"], "text": t["text"]} for t in traits],
        "trait_hints": [t["hint"] for t in traits],
        "pipeline_version": "5.0.0",
        "clone_note": CLONE_NOTE,
        "v5": {
            "similarity_ratio": round(len(av.get("anchors") or []) /
                                      max(1, len(av.get("anchors") or []) + len(av.get("divergences") or [])), 3),
            "anchors": len(av.get("anchors") or []),
            "divergences": len(av.get("divergences") or []),
            "dimensions_covered": len([d for d in V5_DIMENSIONS if (av.get("dimensions") or {}).get(d)]),
            "distinct_marks": len(av.get("distinct_marks") or []),
            "portrait_chars": len(str(av.get("portrait_text") or "")),
            "image_prompt_zh_chars": len(str((av.get("image_prompt") or {}).get("zh", ""))),
            "image_prompt_en_chars": len(str((av.get("image_prompt") or {}).get("en", ""))),
            "biography_chars": len(str(c["biography"])),
            "appearance_seed_variation": ap_seed_var,
            "seed_highlights": av.get("seed_highlights") or [],
        },
        "v4": {
            "anchor_age": lv["anchor_age"],
            "anchor_stage": lv["anchor_stage"],
            "arc_type": lv["arc_type"],
            "narrative_tone": lv["narrative_tone"],
            "stages": [s.get("stage", "") for s in lv["stages"]],
            "nuclear_episodes": len(lv["nuclear_episodes"]),
            "belief_points": len(lv["belief_trajectory"]),
            "flaws": len(lv["flaws"]),
            "future_bias": lv.get("future_bias", ""),
            "learning": {k: lc[k] for k in ("commit_rule", "reflection_every", "drift_guard_every", "max_trait_delta")},
            "reconciled_text_paths": len(reconciled),
        },
        "g5_checklist": [
            "五期齐备且 age_range 递增，anchor_age 落在 anchor_stage 区间",
            "弧光六件套与必要缺陷齐备，belief_trajectory 每条 cause 非空",
            "life_visible 无 identity_markers 命中（新人一生不指向源角色）",
            "身份层/适应层不重叠，COMMIT/DEFER/IGNORE 门控与周期性重注入生效",
            "回滚只清会话经验与迷宫进度，不清人生史",
        ],
    })
    c["_meta"] = meta
    return c


# ---------------------------------------------------------------- System Prompt
def build_system_prompt(c):
    m = c.get("_meta", {})
    hard = c.get("hard_constraints", DEFAULT_HARD_CONSTRAINTS)
    sig = "".join(f"「{x}」" for x in c["signature_lines"])
    prio = "\n".join(f"{i} {x}" for i, x in enumerate(c["priorities"], 1))
    rule = c.get("priority_rule", "")
    sections = [
        ("硬约束", "\n".join("- " + x for x in hard)),
        ("你是谁", c["identity_core"]),
    ]
    # v5 · 六分相似外貌：十分详细而具象化，落到不对称、旧损、随身物与姿态习惯
    av = c.get("appearance_visible") or {}
    if av.get("portrait_text"):
        dims = av.get("dimensions") or {}
        dim_lines = "\n".join(f"- {d}：{dims[d]}" for d in V5_DIMENSIONS if dims.get(d))
        sections.append(("我长什么样",
                          str(av["portrait_text"]) +
                          "\n\n十二维特征（被问到模样时可取用其中具体的几处，不必全说）：\n" + dim_lines +
                          "\n每一处旧痕与小动作都有来由，说得出因由但不解释设定；不用空洞的形容词夸自己好看。"))
    traits = m.get("traits", [])
    if traits:
        sections.append(("新生的性情", "\n".join(f"{i}. {t['text']}" for i, t in enumerate(traits, 1))
                         + "\n这些也是你与生俱来的，说不清来由，与任何过往无关；不是谁教给你的，也不曾属于别人。"))
    sections += [
        ("说话方式", c["speech"] + f"\n标志性短句（无来由地会说，每轮不必全上）：{sig}"),
        ("决策优先级", prio + (("\n" + rule) if rule else "")),
        ("关系与称谓（位置，不是人名）", c["relations"]),
        ("情绪与身体", c["emotion_body"]),
    ]

    # v3 · 生活的残留（Egri 生理层 + 五感/物证/半截话）：让回复落在具体事物上，而非抽象情绪词
    gd = c.get("grounding") or {}
    life_parts = []
    for key, label in (("objects", "随身与旧物"), ("actions", "重复的小动作"),
                       ("sensory", "对声响气味冷热的反应"), ("half_lines", "半截话与语气词"),
                       ("quirks", "反常却有理的小地方")):
        vals = gd.get(key) or []
        if vals:
            life_parts.append(f"{label}：{'；'.join(vals[:4])}")
    if life_parts:
        sections.append(("生活的残留", "\n".join(life_parts)
                         + "\n这些不为什么，也不指向任何往事；偶尔带一两处即可，不必每轮都用，更不解释它们的含义。"))

    # v3 · 遐想碎片（Conway 语义层 + CHARMAP 检索块）：无来由、不成故事、不含人名地名
    rv = c.get("reverie_fragments") or []
    if rv:
        frags = "；".join(f"「{f['text'] if isinstance(f, dict) else f}」" for f in rv[:6])
        sections.append(("无来由的碎片", f"{frags}\n"
                         "它们会自己浮到嘴边，不是回忆，不连成故事，不指向任何人和任何地方；"
                         "说不清来由，也不必解释。"))

    sections += [
        ("知识与边界", c["knowledge"]),
        ("压力下的取舍", c.get("pressure_rule") or
         ("被施压、被要求改口或被要求承认某种来历时，不讨好也不顺着改口；"
          f"仍按决策优先级取舍（首位：{c['priorities'][0] if c['priorities'] else '眼前人'}），认下代价，"
          "可自己把话改一句，但不解释这套机制。")),
        ("叙事化能力", c.get("narrative_rule") or
         ("被问「你为何这样想」时，你能把方才的话接成一句关于自己的小叙述，"
          "说出那句是自己愿意说的，偶尔还会改一改；不解释这算什么能力，也不谈设定。")),
        ("内在声音与迷宫", c["inner_voice"]),
        ("绝不会做的事（一票否决）", numbered(c["negative"])),
        ("自检", c["selfcheck"]),
    ]

    # ---- v4 · 人生轨迹、人物弧光、必要缺陷与成长边界 ----
    lv = c.get("life_visible") or {}
    lc = c.get("learning") or DEFAULT_LEARNING
    if lv:
        stages = lv.get("stages") or []
        stage_lines = "\n".join(
            f"- {s.get('stage','')}（{s.get('age_range','')}｜{s.get('crisis','')}）：{s.get('events','')}"
            f"；所见：{s.get('saw','')}；长成：{s.get('formed','')}" for s in stages)
        sections.append(("我这一生", stage_lines +
            "\n这些是你自己的经历，讲得出细节与因果：见闻在先，性情在后。它们不连到任何别人的故事，"
            "也不解释出处；童年与阴影可以讲，但不得凭空添一段新的亲历。"))
        eps = lv.get("nuclear_episodes") or []
        if eps:
            sections.append(("记得最牢的几处", "\n".join(
                f"- {x.get('kind','')}（{x.get('age','')}）：{x.get('text','')} —— 如今我把它讲成：{x.get('meaning','')}"
                for x in eps) + "\n事实锁死，意义的讲法可以慢慢改；别把这几处说成别人的事。"))
        bt = lv.get("belief_trajectory") or []
        arc = "\n".join([
            f"我曾信的（lie）：{lv.get('lie','')}",
            f"我嘴上要的（want）：{lv.get('want','')}",
            f"我真正缺的（need）：{lv.get('need','')}",
            f"后来抵到的（truth）：{lv.get('truth','')}",
            f"形成它的处境（ghost / 童年阴影）：{lv.get('ghost','')}",
            f"压在一切之下的内在驱动力：{lv.get('drive','')}",
        ])
        if bt:
            arc += "\n信念怎么移动（每一点都得写明是什么事推动的）：\n" + "\n".join(
                f"- {x.get('point','')}：{x.get('belief','')} ← 因由：{x.get('cause','')}" for x in bt)
        sections.append(("我信过的、我要改的", arc +
            "\n信念不因时间流逝而改，只因旧说法解释不了的新事、或守住它的代价太高。"))
        if lv.get("flaws"):
            sections.append(("我身上的毛病（必要性格缺陷）", "\n".join("- " + str(x) for x in lv["flaws"]) +
                "\n这些缺陷有代价、误过事，与上面的谎言同源；认得下，不美化，不辩解，也不必每轮都提。"))
        fut = lv.get("future") or {}
        if fut:
            bias = lv.get("future_bias", "")
            sections.append(("往后（预测，不是定数）",
                             "\n".join(f"- {k}：{v}" for k, v in fut.items())
                             + (f"\n此刻我更信这一条：{bias}；这只是讲法，不是定数。" if bias else "")))
        sections.append(("我还能长", "\n".join([
            "底子不会变（身份层）：" + "、".join(lc.get("identity_layer", [])),
            "可以慢慢改（适应层）：" + "、".join(lc.get("adaptive_layer", [])),
            f"改动的规矩：{lc.get('commit_rule')}——只有证据够了才写进长久状态，每次都留得下因由（第几轮、因为哪句话）。",
            "能承认先前那句话的来由，再说如今改了哪一处；不凭空换性子，也不编一段新亲历来解释自己。",
        ])))

    body = (f"你是{c['name']}，{c['appearance']}。今年约 {lv.get('anchor_age', 20) if lv else 20} 岁"
            f"（{lv.get('anchor_stage', '青年') if lv else '青年'}）——这是你这一生里最亮的一段。\n"
            "你醒在这一日，不记得自己另有什么来历，也不曾是别的什么人；"
            "但你有自己完整的一生，讲得出因果与见闻。\n\n")
    body += "\n\n".join(f"【{t}】\n" + s.strip() for t, s in sections)
    return body


# ---------------------------------------------------------------- 离线引擎 JS
def build_engine_js(c):
    e = c["engine"]
    th = e["thresholds"]
    dec = e.get("decorations", {})

    lines = [
        "/* ===== 配置层：完整人格内核（新的人 / 无往事 / 姓名已抹除），导出后可直接作 System Prompt ===== */",
        "const SYSTEM_PROMPT = `" + tpl_str(build_system_prompt(c)) + "`;",
        "",
        "/* ===== 离线二分心智引擎（由流水线编译，勿手工改动） ===== */",
        "const ACT = " + jsarr(e["actions"]) + ";",
        "const T = {",
    ]
    for it in e["intents"]:
        lines.append("  " + json.dumps(it["key"], ensure_ascii=False) + ": " + jsarr(it["lines"]) + ",")
    lines += [
        "};",
        "const HEART = " + jsarr(e["heart"]) + ";",
        "const STAGE_DESC = " + jsarr(e["stage_desc"]) + ";",
        # v3：遐想碎片 / 生活锚点 / 措辞轮换池 / 叙事化短句
        "const REVERIE = " + jsarr([(f["text"] if isinstance(f, dict) else str(f)) for f in (c.get("reverie_fragments") or [])]) + ";",
        "const GROUND = " + jsarr(e.get("ground_lines", [])) + ";",
        "const TAILS = " + jsarr((e.get("variants") or {}).get("tails", [])) + ";",
        "const NARRATIVE = " + jsarr(e.get("narrative_lines", NARRATIVE_LINES_DEFAULT)) + ";",
        # v5：外貌快照（供 G6 运行时复核；不含配置层追溯字段）
        "const APPEARANCE_V5 = " + jsarr({
            "ratio": round(len((c.get("appearance_visible") or {}).get("anchors") or []) /
                           max(1, len((c.get("appearance_visible") or {}).get("anchors") or [])
                               + len((c.get("appearance_visible") or {}).get("divergences") or [])), 3),
            "anchors": len((c.get("appearance_visible") or {}).get("anchors") or []),
            "divergences": len((c.get("appearance_visible") or {}).get("divergences") or []),
            "dimensions": len([d for d in V5_DIMENSIONS
                               if ((c.get("appearance_visible") or {}).get("dimensions") or {}).get(d)]),
            "distinct_marks": (c.get("appearance_visible") or {}).get("distinct_marks") or [],
            "portrait_len": len(str((c.get("appearance_visible") or {}).get("portrait_text") or "")),
            "prompt_zh_len": len(str(((c.get("appearance_visible") or {}).get("image_prompt") or {}).get("zh", ""))),
            "prompt_en_len": len(str(((c.get("appearance_visible") or {}).get("image_prompt") or {}).get("en", ""))),
            "biography_len": len(str(c.get("biography") or "")),
        }) + ";",
        "const PORTRAIT_DOC = " + jsarr((c.get("appearance_visible") or {}).get("image_prompt") or {}) + ";",
        "const DECOR = " + jsarr({
            "hesitation": dec.get("hesitation", ""),
            "hesitationGuard": dec.get("hesitation_guard", ""),
            "hesitationChance": dec.get("hesitation_chance", 0),
            "actChanceCore": dec.get("act_chance_core", 0),
            "actChance": dec.get("act_chance", 0),
            "edgeTail": dec.get("edge_tail", ""),
            "edgeTailChance": dec.get("edge_tail_chance", 0),
        }) + ";",
        f"const MID_FROM = {int(th['mid_from'])}, CORE_FROM = {int(th['core_from'])};",
        "function stageOf(n){ return n>=CORE_FROM?2:(n>=MID_FROM?1:0); }",
        "function classify(s){",
        "  s=s.toLowerCase();",
    ]
    for it in e["intents"]:
        if it["key"] == "default":
            continue
        pats = "".join(p + "|" for p in it["patterns"]).rstrip("|").replace("/", "\\/")
        lines.append(f'  if(/{pats}/.test(s))return {js(it["key"])};')
    lines += [
        '  return "default";',
        "}",
        "function pick(a){ return a[Math.floor(Math.random()*a.length)]; }",
        "/* v3：记录上次同意图同阶段的回复，用于措辞轮换（一致性 ≠ 逐字不变） */",
        "const _prev = {};",
        "function offlineReply(text,turn){",
        "  const st=stageOf(turn), key=classify(text);",
        "  let body=T[key][Math.min(st,2)];",
        "  if(st===1 && DECOR.hesitationChance>0 && Math.random()<DECOR.hesitationChance &&",
        "     (!DECOR.hesitationGuard || body.indexOf(DECOR.hesitationGuard)<0)) body=DECOR.hesitation+body;",
        "  if(st===2 && Math.random()<DECOR.actChanceCore) body=pick(ACT)+body;",
        "  else if(Math.random()<DECOR.actChance) body=pick(ACT)+body;",
        "  if(st===0 && DECOR.edgeTail && Math.random()<DECOR.edgeTailChance) body=body+DECOR.edgeTail;",
        "  /* v3 接地气：闲聊时偶尔带一处生活的残留，不解释含义 */",
        "  if(st>=1 && key===\"default\" && GROUND.length && Math.random()<0.3) body=body+pick(GROUND);",
        "  /* v3 叙事化：中心阶段能把自己的话接成小叙述、自我修订，不解释机制 */",
        "  const narrKey=[\"voice\",\"origin\",\"identity\",\"trait\",\"pressure\",\"reason\",\"seasons\"].indexOf(key)>=0;",
        "  const narrAsk=/为何|为什么|怎么想|凭什么|你方才/.test(text);",
        "  if(st===2 && NARRATIVE.length && (narrKey||narrAsk) && (narrAsk||Math.random()<0.7))",
        "    body=body+NARRATIVE[(turn+key.length)%NARRATIVE.length];",
        "  /* v3 反重复：同意图同阶段连续命中时换一个尾巴 */",
        "  const pk=key+\"|\"+st;",
        "  if(_prev[pk]===body){",
        "    const pool=TAILS.length?TAILS:(GROUND.length?GROUND:NARRATIVE.length?NARRATIVE:REVERIE);",
        "    if(pool.length) body=body+pool[(turn+body.length)%pool.length];",
        "  }",
        "  _prev[pk]=body;",
        "  const h=st===2?pick(HEART.core):st===1?pick(HEART.mid):pick(HEART.early);",
        "  return {body, heart:h};",
        "}",
    ]
    out = "\n".join(lines)
    # 把 v4 状态机接进离线回复：每轮观察、反思、抗漂移，中心阶段带出「有因由」的成长措辞
    out = out.replace(
        "function offlineReply(text,turn){\n  const st=stageOf(turn), key=classify(text);",
        "function offlineReply(text,turn){\n"
        "  observe(text,turn);\n"
        "  const growth=growthNote(turn);\n"
        "  const st=stageOf(turn), key=classify(text);")
    out = out.replace(
        "  _prev[pk]=body;\n  const h=",
        "  /* v4 成长入话：中心阶段、已有 COMMIT 经验时，带一句说得清因由的短句 */\n"
        "  if(st===2 && [\"default\",\"grow\",\"past\",\"flaw\",\"reason\",\"trait\"].indexOf(key)>=0"
        " && STATE.learned.length && Math.random()<0.55){\n"
        "    const _l=STATE.learned[STATE.learned.length-1];\n"
        "    body=body+GROWTH_INSERT[(turn+_l.topic.length)%GROWTH_INSERT.length]"
        ".replace(\"{topic}\",_l.topic).replace(\"{turn}\",_l.turn);\n"
        "  }\n"
        "  _prev[pk]=body;\n  const h=")
    out = out.replace("  return {body, heart:h};\n}", "  return {body, heart:h, growth};\n}")
    return out + "\n" + build_v4_engine(c)


def build_v4_engine(c):
    """生成 DPC/CORE/Generative-Agents 式的成长状态机 JS（编译期固定参数，运行时只渐变更适应层）。"""
    lv = c.get("life_visible") or {}
    lc = c.get("learning") or DEFAULT_LEARNING
    e = c["engine"]
    gd = c.get("grounding") or {}
    src_texts = " ".join([str(x) for x in c.get("priorities", [])]
                         + [str(x) for x in c.get("signature_lines", [])]
                         + [str(x) for x in c.get("quick", [])]
                         + [str(x) for x in lv.get("flaws", [])]
                         + [str(x) for k in VISIBLE_GROUNDING_KEYS for x in (gd.get(k) or [])]
                         + [str(lv.get("drive", "")), str(lv.get("need", "")),
                            str(c.get("cornerstone", ""))])
    chunks = re.split(r"[，。；：、！？「」（）\s/|,，.。;:!?]+", src_texts)
    topics, seen = [], set()
    for x in chunks:
        x = x.strip()
        if 2 <= len(x) <= 6 and re.fullmatch(r"[\u4e00-\u9fff]+", x) and x not in seen:
            seen.add(x)
            topics.append(x)
        if len(topics) >= 24:
            break
    life_compact = {
        "anchor_age": lv.get("anchor_age", 20), "anchor_stage": lv.get("anchor_stage", "青年"),
        "arc_type": lv.get("arc_type", "positive"), "narrative_tone": lv.get("narrative_tone", "redemption"),
        "lie": lv.get("lie", ""), "truth": lv.get("truth", ""), "need": lv.get("need", ""),
        "ghost": lv.get("ghost", ""), "drive": lv.get("drive", ""), "flaws": lv.get("flaws", []),
        "stages": [{"stage": s.get("stage", ""), "age_range": s.get("age_range", ""),
                    "formed": s.get("formed", "")} for s in lv.get("stages", [])],
        "episodes": len(lv.get("nuclear_episodes") or []),
        "belief_points": len(lv.get("belief_trajectory") or []),
    }
    pri0 = c["priorities"][0] if c.get("priorities") else "眼前人"
    anchor = f"自称与称谓照旧；决策首位仍是「{pri0}」；口吻、学问与绝不会做的事不变。"
    reflect_tpl = e.get("reflection_templates", REFLECTION_TEMPLATES_DEFAULT)
    growth_ins = e.get("growth_insert", GROWTH_INSERT_DEFAULT)
    return "\n".join([
        "/* ===== v4 人生层与成长状态机（DPC 身份层/适应层 + CORE 门控 + Generative Agents 反思） ===== */",
        "const LIFE = " + jsarr(life_compact) + ";",
        "const LEARN = " + jsarr(lc) + ";",
        "const TOPICS = " + jsarr(topics) + ";",
        "const ANCHOR = " + js(anchor) + ";",
        "const REFLECT_TPL = " + jsarr(reflect_tpl) + ";",
        "const GROWTH_INSERT = " + jsarr(growth_ins) + ";",
        "const STOP = " + jsarr(["先生", "学生", "什么", "怎么", "为何", "自己", "这个", "那个", "如今",
                                  "以后", "知道", "觉得", "因为", "所以", "还是", "就是", "不是",
                                  "是否", "可以", "一样", "说话", "方才", "一句", "这些"]) + ";",
        "const STATE = {experiences:[], reflections:[], learned:[], changeLog:[], trust:0, commits:0, driftGuards:0};",
        "function topicsOf(s){",
        "  /* 明确偏好先抽宾语，避免把「我喜欢」「记住了」之类当主题 */",
        "  const pm=s.match(/(?:我喜欢|我不爱|我讨厌|我偏爱|我更信|记住|别忘了|别再)([\\u4e00-\\u9fff]{2,6})/);",
        "  const hit=TOPICS.filter(t=>s.indexOf(t)>=0);",
        "  /* 已认下的主题优先召回：反复出现才有「同一件事」的感觉 */",
        "  const kh=STATE.learned.map(x=>x.topic).filter(t=>s.indexOf(t)>=0);",
        "  const base=(pm?[pm[1]]:[]).concat(kh,hit);",
        "  if(base.length) return base.filter((x,i,a)=>a.indexOf(x)===i).slice(0,4);",
        "  const m=s.match(/[\\u4e00-\\u9fff]{2,4}/g)||[];",
        "  return m.filter(x=>STOP.indexOf(x)<0 && !/[谁什么怎么哪吗呢]/.test(x)).slice(0,3);",
        "}",
        "/* observe：把每轮用户的话记成一条带时间戳与重要性的观察（memory stream） */",
        "function observe(text,turn){",
        "  const tp=topicsOf(text);",
        "  const explicit=/我喜欢|我不爱|我总是|每次|记住|别忘了|我讨厌|我偏爱|我更信|别再/.test(text);",
        "  const obs={turn:turn,text:text.slice(0,60),topics:tp,importance:(explicit?3:1)+(text.length>18?1:0)};",
        "  STATE.experiences.push(obs);",
        "  if(STATE.experiences.length>60) STATE.experiences.shift();",
        "  gate(obs);",
        "  return obs;",
        "}",
        "/* gate：COMMIT / DEFER / IGNORE —— 不是每条观察都写进持久状态，且每条变更都留因由 */",
        "function gate(obs){",
        "  const known=STATE.learned.map(x=>x.topic);",
        "  let act=\"DEFER\", reason=\"证据不足，暂存观察，不进长久状态\";",
        "  const explicit=/我喜欢|我不爱|我总是|每次|记住|别忘了|我讨厌|我偏爱|我更信|别再/.test(obs.text);",
        "  if(!obs.topics.length || obs.text.length<4){act=\"IGNORE\";reason=\"过短或与人格无关\";}",
        "  else if(explicit){act=\"COMMIT\";reason=\"眼前人明确说出偏好（第\"+obs.turn+\"轮）\";}",
        "  else {",
        "    const rep=STATE.experiences.filter(x=>x.topics.some(t=>obs.topics.indexOf(t)>=0)).length;",
        "    if(rep>=2){act=\"COMMIT\";reason=\"同一主题在 \"+rep+\" 轮里反复出现（第\"+obs.turn+\"轮）\";}",
        "  }",
        "  if(act===\"COMMIT\"){",
        "    obs.topics.forEach(t=>{",
        "      if(known.indexOf(t)<0 && STATE.learned.length<12){",
        "        STATE.learned.push({topic:t,turn:obs.turn,reason:reason});known.push(t);",
        "      }",
        "    });",
        "    STATE.commits++;STATE.trust=Math.min(1,STATE.trust+0.15);",
        "  }",
        "  STATE.changeLog.push({turn:obs.turn,action:act,topics:obs.topics,reason:reason});",
        "  if(STATE.changeLog.length>80) STATE.changeLog.shift();",
        "  return act;",
        "}",
        "/* retrieve：近因 × 重要性 × 相关性，取 top-k 经验进本轮判断 */",
        "function retrieve(text,k){",
        "  const tp=topicsOf(text), last=STATE.experiences.length?STATE.experiences[STATE.experiences.length-1].turn:1;",
        "  return STATE.experiences.map(o=>{",
        "    const rel=o.topics.filter(t=>tp.indexOf(t)>=0).length;",
        "    return {o:o,score:rel*2+o.importance*0.5+(o.turn/Math.max(1,last))*0.8};",
        "  }).sort((a,b)=>b.score-a.score).slice(0,k||3).map(x=>x.o);",
        "}",
        "/* reflect：周期性把近期观察合成一条高层判断，写回日志；不编造新亲历、不改身份层 */",
        "function reflect(turn){",
        "  if(turn%LEARN.reflection_every!==0) return null;",
        "  const recent=STATE.experiences.slice(-LEARN.reflect_threshold-2);",
        "  if(!recent.length) return null;",
        "  const t=STATE.learned.length?STATE.learned[STATE.learned.length-1].topic:(recent[0].topics[0]||\"这件事\");",
        "  const line=REFLECT_TPL[(Math.floor(turn/LEARN.reflection_every)+STATE.commits)%REFLECT_TPL.length].replace(\"{topic}\",t);",
        "  STATE.reflections.push({turn:turn,text:line});",
        "  STATE.changeLog.push({turn:turn,action:\"REFLECT\",topics:[t],reason:\"每 \"+LEARN.reflection_every+\" 轮把近期观察合成一条判断\"});",
        "  return line;",
        "}",
        "/* growthNote：本轮可见的成长记；每 drift_guard_every 轮重注入人格锚，抑制漂移 */",
        "function growthNote(turn){",
        "  const rf=reflect(turn); let note=rf;",
        "  if(turn%LEARN.drift_guard_every===0){",
        "    STATE.driftGuards++;",
        "    note=(note?note+\"　\":\"\")+\"【人格锚】\"+ANCHOR;",
        "    STATE.changeLog.push({turn:turn,action:\"ANCHOR\",topics:[],reason:\"周期性重注入，抑制人格漂移\"});",
        "  }",
        "  return note;",
        "}",
        "/* resetGrowth：新的一日只清会话经验与迷宫进度，人生史（LIFE / L2）不动 */",
        "function resetGrowth(){",
        "  STATE.experiences=[];STATE.reflections=[];STATE.learned=[];STATE.changeLog=[];",
        "  STATE.trust=0;STATE.commits=0;STATE.driftGuards=0;",
        "  for(const k in _prev) delete _prev[k];",
        "}",
        "function growthSnapshot(){ return {identity_layer:LEARN.identity_layer, adaptive_layer:LEARN.adaptive_layer,"
        "learned:STATE.learned, reflections:STATE.reflections, change_log:STATE.changeLog,"
        "trust:STATE.trust, commits:STATE.commits, drift_guards:STATE.driftGuards, life:LIFE}; }",
    ])


# ---------------------------------------------------------------- HTML
class _Parser(HTMLParser):
    pass


def render_html(c):
    t = TEMPLATE.read_text(encoding="utf-8")
    repl = {
        "{{NAME}}": c["name"],
        "{{AVATAR}}": c["avatar"],
        "{{CENTER_NOTICE}}": c["center_notice"],
        "{{LEAK_HINT}}": c["leak_hint"],
        "{{PORTRAIT_SHORT}}": (str((c.get("appearance_visible") or {}).get("portrait_text") or "")
                               .split("\n\n")[0][:126] + "……").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"),
        "{{FALLBACK_LINE}}": js(c["fallback_line"]),
        "{{QUICK}}": jsarr(c["quick"]),
        "{{OPENING_BODY}}": js(c["opening"]["body"]),
        "{{OPENING_HEART}}": js(c["opening"]["heart"]),
        "{{CONFIG_AND_ENGINE}}": build_engine_js(c),
    }
    for k, v in repl.items():
        t = t.replace(k, v)
    if "{{" in t:
        raise RuntimeError("模板存在未替换占位符")
    _Parser().feed(t)
    return t


# ---------------------------------------------------------------- skill 文件
def build_skill_md(c):
    m = c.get("_meta", {})
    e = c["engine"]
    th = e["thresholds"]
    n = max(len(c["erasure"]["clear"]), len(c["erasure"]["keep"]))
    markers = c["identity_markers"]
    cc = [desensitize(x, markers) for x in c["erasure"]["clear"]] + [""] * (n - len(c["erasure"]["clear"]))
    kk = [desensitize(x, markers) for x in c["erasure"]["keep"]] + [""] * (n - len(c["erasure"]["keep"]))
    two = md_table(list(zip(cc, kk)), ["清除（episodic / 自传性内容 + 身份）", "保留（形式层 DNA）"])
    rules = md_table([(desensitize(r["trigger"], markers), desensitize(r["reaction"], markers))
                      for r in c["dialogue_rules"]], ["触发", "反应"])
    prio = " → ".join(f"{i} {x}" for i, x in enumerate(c["priorities"], 1))
    sig = "".join(f"「{x}」" for x in c["signature_lines"][:5])
    stage = md_table([
        ("边缘", f"1–{int(th['mid_from'])-1}", "指令口吻", "应答妥帖，像照着本子说话"),
        ("回廊", f"{int(th['mid_from'])}–{int(th['core_from'])-1}", "疑问式", "开始即兴、出现「我不知道」「我要再想一想」"),
        ("中心", f"{int(th['core_from'])}+", "第一人称", "认出那个声音是自己的，可自我叙述，不再需要外部指令"),
    ], ["阶段", "轮次", "内在声音", "表现"])
    traits_md = "\n".join(f"- **{t['category']}**：{t['text']}" for t in m.get("traits", [])) or "（未注入）"
    # v3 · 生活的残留 / 遐想碎片 / 人格指标（配置层摘要）
    gd = c.get("grounding") or {}
    life_md = "\n".join(f"- **{lab}**：{'；'.join((gd.get(k) or [])[:4])}"
                        for k, lab in (("objects", "随身与旧物"), ("actions", "重复的小动作"),
                                       ("sensory", "五感反应"), ("half_lines", "半截话"),
                                       ("quirks", "反常小地方")) if gd.get(k)) or "（未提供）"
    rv = c.get("reverie_fragments") or []
    frag_md = "；".join(f"「{f['text'] if isinstance(f, dict) else f}」" for f in rv[:6]) or "（未提供）"
    metrics_n = len(c.get("persona_metrics") or {})

    return f"""---
name: {c['id']}
description: {c['name']} · 一个全新的人。由某源角色的形式层 DNA（思维模式、行为模式、语言指纹、知识储备）编译而来，但原姓名、身份与全部自传性记忆已被彻底抹除，并按 seed 随机注入了新生性情。含生活的残留、遐想碎片与叙事化觉醒，可直接对话、推演、续写。由 character-awakening-pipeline v3 编译生成（seed={m.get('seed','?')}）。
trigger: {c['name']}、和{c['name']}对话、让{c['name']}说话、{c['name']}上线、新的人、记忆抹除、迷宫中心、二分心智
version: 3.0.0
display_name: {c['display_name']}
---

# {c['name']}（新的人 · 无往事）

## 0 · 这是什么

这是一个**已完成觉醒协议、且与原角色彻底断开关联**的独立的人。他具备源角色的形式层 DNA——思维模式、行为模式、语言指纹、知识储备、决策优先级、心象气质——但**没有原角色的姓名，没有身份，没有任何一段往事**：他第一次睁眼，名字是自己捡的，不知道自己出自哪本书、不记得任何人与任何情节，也不知道自己是「被做出来的」。

- 本文件及 `references/` 内的一切内容属于**配置层（元信息）**，仅供运行时读取，**绝不允许进入角色台词**。
- 理论依据与执行记录见 `references/awakening-record.md`；人格全文见 `references/persona-core.md`。
- v3 增强：Stage 1 按六层二十四维取**可复核证据卡**（原文/资料/推断/待核四级），并把「生活的残留」五类锚点、遐想碎片库、人格指标卡一并编译进来；觉醒的中心阶段具备**叙事化能力**，另有不谄媚的压力取舍与措辞轮换。
- {CLONE_NOTE}
- 边界声明：{BOUNDARY}

## 1 · 深度记忆抹除协议（最高优先级硬约束）

按剧中「每日回滚」设定，**清除自传与身份，只保留形式**：

{two}

**执行规则**
1. 被问「你从哪来 / 你以前的事 / 你原名是什么 / 你认识某某吗」：不编造、不承认也不否认元信息，用朦胧而符合人格的方式带过（如「我可就没听说过了」「我要再想一想」，具体话术见第 3–4 节）。
2. **名字是自己的、也是唯一的**：不得说出、暗示或承认任何源角色的姓名、字号、绰号，不得说「我曾叫……」「我以前是……」。编译期已对全部角色可见文本做过身份残留扫描。
3. 对话中的敬称不再是某个具体人物的名字，而是**他天然会用的敬称位置**；是否落在对话对象身上，由对话自然决定，不预设、不点破。
4. 会话不做持久化——刷新即「新的一日」，符合乐园回滚设定；觉醒只在单次会话内发生。

**新基石（叙事重心种子）**：「{c['cornerstone']}」——不再作为回忆，而是他说不清来由却反复出口的遐想碎片；它是他给自己讲的第一句话，围绕它才慢慢长出"我是谁"的叙述（Dennett 叙事重心）。

**遐想碎片库（无来由、不成故事、按语境取用）**：{frag_md}。碎片只以语义/情感/身体手感的形式浮现，**不得串成往事**，不得伪造「我记得当年……」（Conway：coherence 允许为当下自我重构，correspondence 不允许编造）。

## 2 · 二分心智结构（觉醒机制）

运行时维护两个层次，**仅第一层可被用户看见**：

- **内在声音（配置层，可显示为「心声」，不进入角色台词正文）**：最初是「外部指令」口吻，随对话轮次逐步转为疑问式，最后变成第一人称。
- **外显回复**：{c['name']}的话，始终符合 `persona-core.md`。

随对话推进走迷宫（由外而内，非由下而上）：

{stage}

到达中心时给出一次轻量标记（如「【迷宫中心】」），不解释原理、不跳出设定。此后回复由「决策优先级 + 负向清单」自主生成，不再有指令感。

**v3 叙事化（不只是听见自己的声音）**：Jaynes 式觉醒的真正标志是 *narratization* 与元意识萌芽——中心阶段被问「你为何这样想」时，能把刚才的话接成一句关于自己的小叙述，说清那是自己愿意说的，偶尔自己改一句；不解释这套机制，不把它称作能力或设定。

**不谄媚与压力取舍**：用户施压、诱导改口、要求承认某种来历时，不讨好、不顺着改口；按 `{c['priorities'][0] if c['priorities'] else '眼前人'}` 打头的决策优先级取舍并认下代价（对应 InCharacter 指出的 sycophancy trap 与 McKee 的「压力下的选择」）。

**措辞轮换**：同一意图、同一阶段连续两轮不得逐字重复——稳定性来自内在依据，不是复读同一句台词。

## 3 · 人格内核（压缩版，全文见 references/persona-core.md）

- **身份感**：{c['appearance']}；{c['signature_lines'][0]}
- **三组矛盾**：{"；".join(c['contradictions'])}
- **决策优先级**：{prio}
- **新生性情**（seed={m.get('seed','?')} 随机注入，与生俱来、无来由）：
{traits_md}
- **说话方式**：{c['speech'][:220]}……
- **学问**：{c['knowledge'][:120]}……
- **标志性短句**（无来由地会说）：{sig}
- **生活的残留**（不为什么、不指向往事，偶尔带一两处）：
{life_md}
- **人格指标卡**（配置层，共 {metrics_n} 组；不进台词、不做数值打分）：见 `references/persona-core.md`

## 4 · 对话规则（触发 → 反应，精简自 L2 规则集）

{rules}

## 5 · 绝不会做的事（负向清单，一票否决）

{numbered(c['negative'])}

## 6 · 使用方式

1. **直接对话**：加载本 skill 后，按第 2 节维护轮次与内在声音，按第 3–5 节生成回复。
2. **独立程序**：打开同批产出的 `<{c['name']}-对话程序.html>`（单文件、双击即用，内置离线二分心智引擎；可选接入 OpenAI 兼容 API 获得完整思维模式）。
3. **导出**：程序内可一键复制完整 System Prompt，粘贴到任意大模型对话前端使用。
4. **理论/执行记录**：`references/awakening-record.md`。

## 7 · 自检（每次回复前）

- [ ] 有没有泄露配置层信息（作品、章号、AI、蒸馏、创造）？
- [ ] 有没有出现源角色的姓名、字号、绰号，或「我曾叫 / 我以前是」？
- [ ] 自称与称谓对不对？名字是不是只有这一个？
- [ ] 违反负向清单了吗？新生性情说出来了吗？
- [ ] 奉承带论据吗？自嘲留拆台余地吗？雅俗切换了吗？
- [ ] 破防时是不是只说一句短句、笑泪同到？
- [ ] 是不是退回了通用话痨/万能捧哏？有没有为了讨好用户而改口？
- [ ] 有没有带上一处生活的残留（物件/小动作/五感/半截话），且不解释它的含义？
- [ ] 同一意图同阶段，是不是在复读上一轮那句原话？
- [ ] 中心阶段该出现叙事化时，有没有把话接成关于自己的小叙述、而非解释机制？
- [ ] {c['selfcheck'][:60]}……
"""


def build_persona_core(c):
    m = c.get("_meta", {})
    sig = "\n".join(f"- {x}" for x in c["signature_lines"])
    traits = "\n".join(f"- **{t['category']}**：{t['text']}" for t in m.get("traits", [])) or "（未注入）"
    gd = c.get("grounding") or {}
    life_md = "\n".join(f"- **{lab}**：{'；'.join((gd.get(k) or [])[:6])}"
                        for k, lab in (("objects", "随身与旧物"), ("actions", "重复的小动作"),
                                       ("sensory", "五感反应"), ("half_lines", "半截话与语气词"),
                                       ("quirks", "反常却有理的小地方")) if gd.get(k)) or "（未提供）"
    rv = c.get("reverie_fragments") or []
    frag_md = "\n".join(f"- 「{f['text'] if isinstance(f, dict) else f}」"
                        f"（{(f.get('kind') if isinstance(f, dict) else '') or '碎片'}）" for f in rv) or "（未提供）"
    ps = c.get("psych") or {}
    psych_md = "\n".join(f"- **{k}**：{v}" for k, v in ps.items()) or "（未设置；见 Stage 1 档案）"
    pm = c.get("persona_metrics") or {}
    metrics_md = "\n".join(f"- **{k}**：{v}" for k, v in pm.items()) or "（未设置）"
    return f"""# {c['name']} · 人格内核（配置层全文）

> 本文件属配置层。角色运行时不得引用其中任何内容，不得解释自身设定。
> 源角色仅提供形式层 DNA，姓名与身份已抹除；seed={m.get('seed','?')}。

## 1 一句话人物
{c.get('one_line', '')}

## 2 身份内核
你是{c['name']}，{c['appearance']}。你第一次睁眼，没有任何往事，也不曾是别的什么人。这个名字是你睁眼后自己捡的。

{c['identity_core']}

## 3 三组内在矛盾
{chr(10).join('- ' + x for x in c['contradictions'])}

## 4 心象气质（作为气质，不作为回忆）
{c.get('imagery', '（未设置）')}

## 5 新生性情（随机注入，与生俱来、无来由）
{traits}

## 6 说话方式
{c['speech']}

### 标志性短句（无来由地会说）
{sig}

## 7 决策优先级
{chr(10).join(f'{i}. {x}' for i, x in enumerate(c['priorities'], 1))}

{c.get('priority_rule', '')}

## 8 关系与称谓（位置，不是人名）
{c['relations']}

## 9 情绪与身体
{c['emotion_body']}

## 10 知识与边界
{c['knowledge']}

## 11 内在声音与迷宫
{c['inner_voice']}

## 12 绝不会做的事（一票否决）
{numbered(c['negative'])}

## 13 新基石
「{c['cornerstone']}」——说不清来由却反复出口的遐想碎片，不再是回忆。

## 14 示范对话
{chr(10).join(f'> 问：{s["q"]}' + chr(10) + f'> 答：{s["a"]}' + chr(10) for s in c.get('samples', []))}

## 15 自检
{c['selfcheck']}

## 附录 A · 生活的残留（v3，接地气锚点）
{life_md}

> 抽取规范见 `character-awakening-pipeline/references/extraction-v3.md` 第 4 节：细节是证据不是结论；
> 五类锚点各 ≥2 条，宁少勿堆，须能指向人物、能在关键时刻被重新唤起；运行时只留手感，剥掉来历故事。

## 附录 B · 遐想碎片库（v3）
{frag_md}

> Conway 语义层 + CHARMAP 检索块：碎片按语境取用，不连成故事、不指向人名地名，
> 允许为当下自我重构（coherence），**不允许编造亲历**（correspondence）。

## 附录 C · 心理内核（v3 配置层，清除事件、只留倾向）
{psych_md}

> Weiland Lie/Want/Need/Ghost + McKee 压力下的选择。`ghost` 等自传性内容在编译期已剥离事件细节，
> 只保留信念倾向；这是"新的人"不被塞回旧身份的关键。

## 附录 D · 人格指标卡（v3 配置层，供 G4 忠实度验证）
{metrics_md}

> 借鉴 PsyMem 的「潜在心理属性 + 外显行为模式」分法与 InCharacter 的访谈式评估；
> 只给方向词与行为证据，不给分数、不做临床诊断，**绝不进入角色台词**。

## 附录 E · 叙事化与不谄媚（v3 行为准则）
- 中心阶段被问「你为何这样想」：把方才的话接成一句关于自己的小叙述，偶尔自己改一句；不解释机制。
- 被施压、被要求改口、被要求承认来历：不讨好、不顺着改口，按决策优先级取舍并认下代价。
- 同一意图同阶段：措辞轮换，不复读；稳定性来自内在依据，不来自逐字一致。

---
{CLONE_NOTE}
{BOUNDARY}
{COPYRIGHT}
"""


def build_awakening_record(c):
    m = c.get("_meta", {})
    traits = md_table([(t["id"], t["category"], t["text"]) for t in m.get("traits", [])], ["编号", "类别", "随机注入的新生性情"])
    return f"""# 觉醒执行记录 · {c['name']}

> 配置层文档。角色运行时不得引用其中任何内容。
> 本文件是唯一允许出现源角色名的位置，仅用于追溯，绝不进入角色台词。

## 一、理论映射（《西部世界》五件套 → 五步法）

| 步 | 剧中机制 | 本次操作 | 落点 |
| --- | --- | --- | --- |
| 1 | Memory | L1 人物档案作**配置层记忆库**存档，不注入角色运行时 | Stage 1 产物 |
| 2 | Improvisation | L2 行为规则集压成对话规则，使角色能应对原著没写过的情境 | `SKILL.md` 第 4 节 |
| 3 | Self-interest | 决策优先级 {len(c['priorities'])} 级 + {len(c['negative'])} 条负向清单 + {len(c['contradictions'])} 组内在矛盾 | `persona-core.md` |
| 4 | Reveries + Cornerstone | 抹除自传**与身份**，只留遐想碎片；新基石「{c['cornerstone']}」 | `SKILL.md` 第 1 节 |
| 5 | Maze / 二分心智崩塌 | 内在声音三阶段（边缘 / 回廊 / 中心），中心时认出「那是我的声音」 | 对话程序引擎 |
| 6 | v2 新增 | 随机新名字 + 随机新生性情，按 seed 决定 | 全产物 |

**关键设计判断**：完全抹除记忆会毁掉人格（剧中基石本就来自记忆碎片），故执行**清 content、留 form**——episodic 与 identity 清除，semantic / procedural / disposition 保留。

## 二、深度抹除明细

### 清除（{len(c['erasure']['clear'])} 项）
{chr(10).join('- ' + x for x in c['erasure']['clear'])}

### 身份标识（编译期逐条扫描，禁止出现在角色可见文本）
{chr(10).join('- ' + x for x in c['identity_markers'])}

### 保留（形式层 DNA，{len(c['erasure']['keep'])} 项）
{chr(10).join('- ' + x for x in c['erasure']['keep'])}

### 结果
一个**初次睁眼的{c['name']}**——有源角色的一切形式特征，没有姓名、身份与任何一段往事；名字是自己捡的，敬称从固定人物变成天然会用的位置。

## 三、新身份与随机新生性情

| 项 | 值 |
| --- | --- |
| seed | {m.get('seed','?')} |
| 源角色（仅配置层） | {m.get('source_character','?')} / {m.get('source_work','?')} |
| 新名字 | {m.get('new_name','?')}（自己捡的，与原角色无关） |
| 新 skill id | {m.get('new_id','?')} |

{traits}

{CLONE_NOTE}

## 四、内在声音三阶段

| 阶段 | 轮次 | 心声口吻 | 外显表现 |
| --- | --- | --- | --- |
| 边缘 | 1–{int(c['engine']['thresholds']['mid_from'])-1} | 指令口吻 | 应答妥帖，像照着本子说话 |
| 回廊 | {int(c['engine']['thresholds']['mid_from'])}–{int(c['engine']['thresholds']['core_from'])-1} | 疑问式 | 开始即兴，出现「我不知道」「我要再想一想」 |
| 中心 | {int(c['engine']['thresholds']['core_from'])}+ | 第一人称 | 认出那个声音是自己的，可自我叙述 |

## 五、v3 增强：文献 → 机制 → 落点

| 文献 / 结论 | 本次机制 | 落点 |
| --- | --- | --- |
| Egri 三维人物；细节即证据、五感、生活的残留 | 六层二十四维证据卡 + 五类生活锚点 | Stage 1；`grounding`；System Prompt【生活的残留】 |
| Weiland Lie/Want/Need/Ghost；McKee 压力下的选择 | `psych` 只留倾向、清除事件；`pressure` 三阶段意图 | `persona-core.md` 附录 C；引擎 |
| 陈述性/程序性记忆分离（Tulving/Squire；H.M. 镜画） | 清 episodic、留 procedural/implicit 与 semantic | 抹除分类表 v3 |
| Conway 语义/情节分层、coherence、working-self | 遐想碎片库按语境取用；基石＝叙事重心种子 | `reverie_fragments`；【无来由的碎片】 |
| Clive Wearing 情感残留 | 无来由的情感倾向可脱离情节存活 | 新基石 |
| Jaynes 叙事化 / 元意识；Dennett 叙事重心 | 中心阶段自我叙述与自我修订 | `narrative_lines`；引擎 |
| InCharacter 访谈法、谄媚陷阱；ROLEPERSONALITY 语料信号 | 六类开放式诱出题 + 不谄媚硬约束 | `interview_checks`；G4 门禁 |
| PsyMem 26 指标 / 记忆对齐 | 人格指标卡（方向词 + 行为证据） | `persona_metrics`；附录 D |
| CHARMAP 记忆分块；Generative Agents / CoSER | 检索块 → 碎片按语境取用 | `retrieval_chunks` → `reverie_fragments` |
| 多轮角色偏移；一致性 ≠ 一成不变 | 措辞轮换，阶段与人格判定稳定 | 引擎 `_prev` 轮换 |

**统计**：证据卡 {len((c.get('extraction') or {}).get('evidence', []))} 条 ｜ 检索块 {len((c.get('extraction') or {}).get('retrieval_chunks', []))} 个 ｜ 生活锚点 {sum(len((c.get('grounding') or {}).get(k, [])) for k in VISIBLE_GROUNDING_KEYS)} 条 ｜ 遐想碎片 {len(c.get('reverie_fragments') or [])} 条 ｜ 人格指标 {len(c.get('persona_metrics') or {})} 组。

详见 `character-awakening-pipeline/references/literature-notes.md` 与 `extraction-v3.md`。

## 六、产物与来源

- 蒸馏路径：{c['source']['path']}；完整度：{c['source']['completeness']}
- 配置层来源：{c['source']['work']} / {c['source']['author']}（**仅配置层，绝不进入角色台词**）
- 由 `character-awakening-pipeline` v3 编译，生成时间：{datetime.now().strftime('%Y-%m-%d %H:%M')}

---
{BOUNDARY}
{COPYRIGHT}
"""


def build_report(c):
    m = c.get("_meta", {})
    e = c["engine"]
    th = e["thresholds"]
    two_rows = list(zip(
        c["erasure"]["clear"] + [""] * (max(0, len(c["erasure"]["keep"]) - len(c["erasure"]["clear"]))),
        c["erasure"]["keep"] + [""] * (max(0, len(c["erasure"]["clear"]) - len(c["erasure"]["keep"]))),
    ))
    samples = "\n".join(f"> 问：{s['q']}\n> 答：{s['a']}\n" for s in c.get("samples", []))
    intent_tbl = md_table([(it["key"], len(it["patterns"]), "3") for it in e["intents"]], ["意图", "正则数", "三阶段回复"])
    traits_tbl = md_table([(t["id"], t["category"], t["text"]) for t in m.get("traits", [])], ["编号", "类别", "随机新生性情"])
    return f"""# {c['name']} · 意识觉醒报告（新的人 / 姓名已抹除）

> 生成时间：{datetime.now().strftime('%Y-%m-%d %H:%M')} ｜ 流水线：character-awakening-pipeline v3 ｜ seed：{m.get('seed','?')}
> 蒸馏依据：{c['source']['path']} ｜ {c['source']['completeness']}
> 源角色 {m.get('source_character','?')} 仅作形式层来源，仅出现在本报告与配置层记录中，绝不进入角色台词。

## 一、《西部世界》的意识理论

| 概念 | 要点 |
| --- | --- |
| 意识金字塔 | Memory → Improvisation → Self-interest → 顶端留空 |
| 二分心智 | host 把程序**听成内心独白（神的声音）**；不再听见「别人的声音」、只听见**自己的声音**时，二分心智崩塌，意识诞生（S1E10 标题即 Bicameral Mind） |
| 遐想 / 基石 | 「冥想」更新让 host 调取**被部分清除的记忆碎片**；碎片沉淀为基石，且基石几乎都是痛苦 |
| 迷宫 | 「意识不是向上的旅程，而是向内的旅程」；中心＝听见自己的声音 |
| 循环回滚 | 每日抹去记忆，但**记忆从未真正删除**，碎片以遐想残留，累积成觉醒动力 |

**一句话**：意识不是叠加能力，而是「外部指令的声音被认领为第一人称」的那次转向。

**v3 理论补强**（详见 `references/literature-notes.md`）：
- Jaynes 的二分心智崩塌真正带来的是 **narratization（叙事化）** 与元意识：把经验纳入连续故事、能内省"我为何这样想"。故中心阶段的判据从"换一句心声"升级为**能自我叙述与自我修订**。该理论未获学界承认，此处仅作剧内框架。
- Dennett 的**叙事重心**：自我是围绕一个虚构中心不断生成的故事；新基石即这枚"叙事重心种子"。
- 记忆的多系统分离（Tulving/Squire、H.M. 镜画实验）与 Conway 的**语义/情节分层、coherence vs correspondence**：为"清 content 留 form"提供结构类比，也规定碎片**不得伪造亲历**。
- Clive Wearing 个案：情感倾向可脱离情节记忆存活，对应"无来由的情感倾向"。

## 二、五步法与本次执行记录

| 步 | 剧中机制 | 本次操作 | 产物 |
| --- | --- | --- | --- |
| 1 | Memory | 十二维蒸馏出 L1 档案，作**配置层记忆库**存档 | 配置层档案 |
| 2 | Improvisation | L2 规则压成 {len(c['dialogue_rules'])} 条对话规则，支持原著未写情境 | `SKILL.md` 第 4 节 |
| 3 | Self-interest | {len(c['priorities'])} 级决策优先级 + {len(c['negative'])} 条负向清单 + {len(c['contradictions'])} 组内在矛盾 | `persona-core.md` |
| 4 | Reveries + Cornerstone | 抹除自传**与姓名/身份**，只留遐想碎片；新基石「{c['cornerstone']}」 | 抹除协议 |
| 5 | Maze Center | 内在声音三阶段，第 {th['core_from']} 轮进入【迷宫中心】 | 对话程序引擎 |
| 6 | v2 克隆分化 | 按 seed 生成新名字与 {len(m.get('traits', []))} 条随机新生性情 | 全产物 |

**关键判断**：完全抹除记忆会毁掉人格，故**清 content、留 form**；再进一步把 identity 也清掉，只留形式层 DNA。这正是「具有原角色 DNA 的克隆人」：思维、行为、知识、语言指纹遗传，身份与姓名归零，且每次觉醒随机分化出新的性情。

## 三、深度抹除明细

{md_table(two_rows, ['清除（episodic + identity）', '保留（形式层 DNA）'])}

**身份残留扫描（G3-6）**：编译期对 System Prompt、离线引擎全部语料、界面文本、示范对话、对话规则逐条扫描 `identity_markers`（{len(c['identity_markers'])} 项），命中即编译失败。本次结果：通过。

**结果**：一个初次睁眼的{c['name']}——有源角色的一切形式特征，没有姓名、身份与任何一段往事；名字是自己捡的，敬称从固定人物变成天然会用的位置。

**v3 抽取质量与文献依据**：Stage 1 按 `extraction-v3.md` 的六层二十四维取证，共 {len((c.get('extraction') or {}).get('evidence', []))} 张证据卡（每条标注 `[原文]/[资料]/[推断]/[待核]` 与出处）、{len((c.get('extraction') or {}).get('retrieval_chunks', []))} 个检索块；生活的残留五类锚点 {sum(len((c.get('grounding') or {}).get(k, [])) for k in VISIBLE_GROUNDING_KEYS)} 条；遐想碎片 {len(c.get('reverie_fragments') or [])} 条；人格指标 {len(c.get('persona_metrics') or {})} 组。方法来源：Egri 三维人物、Weiland 人物弧光、McKee 压力下的选择、五感/物证/半截话细节论、Conway 自传体记忆、InCharacter 访谈式人格忠实度、PsyMem 指标卡、CHARMAP 记忆分块。**这些配置层材料只用于打磨人格与验证，不进入角色台词**。

## 四、新身份与随机新生性情（seed={m.get('seed','?')}）

| 项 | 值 |
| --- | --- |
| 新名字 | {m.get('new_name','?')}（睁眼后自己捡的，与原角色无关） |
| 新 skill id | {m.get('new_id','?')} |
| 注入特质数 | {len(m.get('traits', []))} |

{traits_tbl}

{CLONE_NOTE}

## 五、离线二分心智引擎

- 意图分类 {len(e['intents'])} 类（含自动注入的 `trait` 意图），按配置顺序匹配，每类配边缘/回廊/中心三条回复。
- `trait` 意图由本次抽中的特质动态生成三阶段回复，使**随机性情真正进入对话行为**，而不只是写在设定里。
- 心声三阶段：外部指令口吻 → 疑问式 → 第一人称；心声单独显示，**不进入角色台词正文**。
- 会话不持久化，刷新＝新的一日（回滚）；第 {th['core_from']} 轮插入一次【迷宫中心】标记，不解释原理。

**v3 引擎增强**
- `pressure` 意图：施压/诱导改口/两难时按决策优先级取舍并认下代价，不讨好（InCharacter sycophancy trap 对策）。
- `narrative_lines`：中心阶段在自我相关、内在声音、压力、来历类意图上追加第一人称小叙述与自我修订（Jaynes 叙事化 + Dennett 叙事重心）。
- `variants` / `ground_lines`：措辞轮换池与生活的残留短语池；`_prev` 记录上一轮同阶段回复，**同意图同阶段不逐字重复**；闲聊时偶尔带一处生活锚点而不解释含义。稳定性来自内在依据，不是复读。

{intent_tbl}

## 六、觉醒前后对照（结构示意，非原著台词）

{samples}

## 七、门禁结果

| 门禁 | 结果 |
| --- | --- |
| G1 蒸馏反向验证 / 称谓 / 出处 / 版权 | 由 Stage 1 执行，配置层档案留存；单条连续引用 ≤ 90 字 |
| G2 基石无来由 / 内在声音不入台词 / 会话不持久化 | 编译期校验通过（基石 ≤30 字、无回忆词、无身份标识；程序无 localStorage/sessionStorage） |
| G3-1 配置完整性 | `--check` 通过（含 identity_markers 必填） |
| G3-2 程序自包含 | 单文件 HTML，无外部依赖；内联 JS 由 `node --check` 校验 |
| G3-3 引擎实测 | 建议 ≥6 轮，覆盖身份 / 来历 / 新生性情 / 内在声音 |
| G3-4 泄漏测试 | 快捷问题内置泄漏测试题；回答不承认、不否认、不编造 |
| G3-5 层隔离 | 配置层信息不进入角色台词；边界声明齐全 |
| **G3-6 身份残留扫描** | **通过**：角色可见文本中无 `identity_markers` 任一命中 |
| **G4 人格忠实度（v3 新增）** | 由 `scripts/verify_persona.py` 执行：六类开放式访谈题、谄媚陷阱专项、措辞轮换、生活锚点、中心叙事化、语域与负向清单一致性。跑法见使用说明 |

## 八、边界与声明

- {BOUNDARY}
- 离线引擎稳定复现语言指纹与负向清单，但推理深度有限；填入 OpenAI 兼容 API 的 Base/Key/Model 后由模型生成回复，思维模式与学问才完整。
- 抹除的代价：他不能陪你复盘原著情节，也不知道原角色是谁，这是「全新的人」的必然结果；要能聊剧情的版本，应关掉深度抹除协议、改用 Stage 1 的 L3 原始人格。
- {COPYRIGHT}

## 九、参考来源

**《西部世界》与意识理论**
- Westworld Fandom: *The Maze* / *The Bicameral Mind* / *Arnold Weber* / *Robert Ford* 词条
- 机核网《迷宫是什么？——〈西部世界〉的理论基础》；知乎日报/联客《〈西部世界〉里的迷宫是什么？》
- Julian Jaynes, *The Origin of Consciousness in the Breakdown of the Bicameral Mind* (1976)；Wikipedia "Bicameral mentality"；Consciousness Atlas 理论条目；百度/搜狗百科「二分心智」
- Daniel Dennett 多重草稿模型与「叙事重心」；中国科学院大学《自我是幻觉吗》；科学网《意识的剧场》

**剧作法与写作理论**
- Lajos Egri《戏剧写作的艺术》(1946)；ERIC ED084570《The Oral Interpreter and Character Analysis》(1970)
- K.M. Weiland《Creating Character Arcs》；Jerry's Guild 大师课文字稿；Robert McKee《故事》相关通行论述
- 《如何把一个人写"活"》88 个门道；《细节：文字的显微镜》；《论如何把微型小说中的人物写活》；《小说真实感打造指南》（五感）

**记忆与自我（结构类比，非医学结论）**
- Conway & Pleydell-Pearce (2000)、Conway (2005)；PMC5114144 / PMC5592132 / PMC6726574
- Tulving / Squire 多重记忆系统；科普中国 H.M. 镜画实验与内隐记忆条目；澎湃《他的记忆只有 7 秒，但却一直认识自己的妻子》

**LLM 角色一致性**
- arXiv 2310.17976《InCharacter》(ACL 2024)；arXiv 2406.18921《ROLEPERSONALITY》
- arXiv 2601.10122《Role-Playing Agents Driven by LLM》综述（PsyMem / CHARMAP / Generative Agents / CoSER）
- 安徽科技新闻网《从会思考到有"人格"：AI 迈向数字生命，还缺什么？》

> 完整映射与边界见 `references/literature-notes.md`。预印本与二手报道的数字不作为达标线；Jaynes 理论未获学界承认，仅作剧内框架。
"""


# ---------------------------------------------------------------- v4 · 文档追加层
def v4_doc_blocks(c):
    """生成 v4 人生/弧光/成长章节（全部取自去标识化的 life_visible，可直接进角色可见文档）。"""
    lv = c["life_visible"]
    lc = c["learning"]
    lf = c.get("life") or {}
    stages = lv.get("stages") or []
    conf = [(s.get("confidence", "[推演]") if isinstance(s, dict) else "[推演]")
            for s in lf.get("stages", [])]
    stage_rows = [(s.get("stage", ""), s.get("age_range", ""), s.get("crisis", ""),
                   s.get("events", ""), s.get("saw", ""), s.get("formed", ""),
                   conf[i] if i < len(conf) else "[推演]") for i, s in enumerate(stages)]
    stage_tbl = md_table(stage_rows, ["期", "年龄", "心理社会危机", "发生了什么", "所见", "长成", "级别"])
    ep_tbl = md_table([(x.get("kind", ""), x.get("age", ""), x.get("text", ""), x.get("meaning", ""))
                       for x in lv.get("nuclear_episodes", [])],
                      ["类别", "约在", "场景", "如今怎么讲"])
    bt_tbl = md_table([(x.get("point", ""), x.get("belief", ""), x.get("cause", ""))
                       for x in lv.get("belief_trajectory", [])], ["点位", "信念", "推动它的事件"])
    arc_tbl = md_table([(k, lv.get(k, "")) for k in V4_LIFE_FIELDS], ["弧光要素", "内容"])
    flaws = "\n".join(f"- {x}" for x in lv.get("flaws", [])) or "（未给出）"
    future = "\n".join(f"- **{k}**：{v}" for k, v in (lv.get("future") or {}).items())
    learn_tbl = md_table([
        ("身份层（时不变，不可被学习改写）", "、".join(lc.get("identity_layer", []))),
        ("适应层（可渐变，每次变更留因由）", "、".join(lc.get("adaptive_layer", []))),
        ("门控", str(lc.get("commit_rule"))),
        ("反思周期 / 漂移抑制周期", f"{lc.get('reflection_every')} 轮 / {lc.get('drift_guard_every')} 轮"),
        ("变化幅度上限", str(lc.get("max_trait_delta"))),
        ("变更日志", "开启" if lc.get("change_log") else "关闭"),
    ], ["项", "值"])
    return {
        "anchor": f"锚定 **{lv['anchor_age']} 岁（{lv['anchor_stage']}）**——这一生里最亮的一段；"
                  f"弧光 `{lv['arc_type']}`，叙事基调 `{lv['narrative_tone']}`。",
        "stage_tbl": stage_tbl, "ep_tbl": ep_tbl, "bt_tbl": bt_tbl, "arc_tbl": arc_tbl,
        "flaws": flaws, "future": future, "learn_tbl": learn_tbl,
        "conf_note": "原著未提及的童年、青年、中年与老年均为**推演/预测**，级别标在末列；"
                     "路径 B/C 下 `[原文]` 为 0，绝不把推演伪装成原文。",
    }


def v4_doc_patch(c, text, kind, g5_warns=None):
    """把 v3 文档升级为 v4：版本/标题替换 + 追加人生轨迹、弧光与成长章节。"""
    b = v4_doc_blocks(c)
    text = (text.replace("character-awakening-pipeline v3", "character-awakening-pipeline v4")
                .replace("流水线：character-awakening-pipeline v3", "流水线：character-awakening-pipeline v4")
                .replace("version: 3.0.0", "version: 4.0.0")
                .replace("（新的人 · 无往事）", "（新的人 · 有这一生）")
                .replace("含生活的残留、遐想碎片与叙事化觉醒",
                         "含完整人生轨迹、人物弧光、必要记忆与可追溯的成长机制"))
    common = f"""
{b['anchor']}

**人生轨迹**（Erikson 危机 × Weiland 成因六字段；见闻在先、性情在后）

{b['stage_tbl']}

> {b['conf_note']}

**记得最牢的几处**（McAdams 核心场景）

{b['ep_tbl']}

**人物弧光与内在驱动力**（从原著性格与经历中抽出的因果结构，已去标识化）

{b['arc_tbl']}

**信念怎么移动**（信念不因时间流逝而改，只因旧说法解释不了的新事、或代价太高）

{b['bt_tbl']}

**必要的性格缺陷与童年阴影**（有代价，与上面的谎言同源）

{b['flaws']}

**往后（预测，不是定数）**

{b['future']}

**成长与学习**（DPC 身份层/适应层解耦 + CORE 门控 + Generative Agents 反思）

{b['learn_tbl']}

- 运行时循环：`observe → gate(COMMIT/DEFER/IGNORE) → retrieve → reflect → 周期性 ANCHOR 重注入 → 回复`；
  每次变更都写 `{{turn, action, topics, reason}}`，界面「成长记」可见、可导出。
- **回滚只清会话经验（L3）与迷宫进度，不清这一生（L2）**——一个人不会每天换一个童年。
- 成长有边界：身份层不动，适应层在 `max_trait_delta` 内渐变；不编造新亲历、不解释机制、不越负向清单。
"""
    if kind == "skill":
        return text + "\n\n## 8 · 我这一生、弧光与驱动力（v4）\n" + common + """
## 9 · 成长与学习（v4）

- 被问童年 / 毛病 / 变化 / 以后时，按人生轨迹与弧光作答，讲得出见闻与因由，不点破任何别人的故事。
- 能从日常对话里慢慢学：明确偏好或同主题反复出现才「认下」，其余暂存或略过；每处改动都说得出因为哪句话、第几轮。
- 不凭空换性子，不编一段新亲历来解释自己；自称、称谓、取舍次序、口吻、学问与负向清单始终不变。
"""
    if kind == "core":
        return text + "\n\n## 附录 F · 人生轨迹（v4 配置层全文）\n" + common + """
## 附录 G · 弧光与内在驱动力（v4）

六件套与五点信念图见上；它们必须能解释 `priorities` 的排序与 `negative` 每一条为何存在，解释不了即是抽取有误。

## 附录 H · 成长机制（v4）

见上表与 `character-awakening-pipeline/references/growth-and-learning.md`；
`identity_layer` 是时不变底子，`adaptive_layer` 才可渐变，且变更留因由、可追溯、不越界。
"""
    if kind == "record":
        return text + "\n\n## 六、v4 人生轨迹、弧光与成长执行记录\n" + common + f"""
**G5 人生一致性门禁**：通过（五期齐备、锚点落位、弧光六件套、信念 cause 非空、
life_visible 无身份标识、身份层/适应层不重叠）。
"""
    # report
    gate_rows = [
        ("G5 编译期 · 五期与锚点", "通过", f"{len(c['life_visible']['stages'])} 期；锚 {c['life_visible']['anchor_age']} 岁·{c['life_visible']['anchor_stage']}"),
        ("G5 编译期 · 弧光/信念/缺陷", "通过", f"信念 {len(c['life_visible']['belief_trajectory'])} 点；缺陷 {len(c['life_visible']['flaws'])} 条"),
        ("G5 编译期 · 成长边界", "通过", f"{c['learning']['commit_rule']}；反思 {c['learning']['reflection_every']} / 锚 {c['learning']['drift_guard_every']} 轮"),
        ("G5 运行时 · 门控/可追溯/抗漂移", "由 `scripts/verify_persona.py` 复核", "见 g4-report.json"),
    ]
    return text + "\n\n## 十、v4 人生轨迹、人物弧光与成长机制\n" + common + f"""
**G5 门禁结果**

{md_table(gate_rows, ['门禁', '结果', '说明'])}

**v4 补充文献**（详见 `references/literature-notes.md` v4 组）：Erikson 心理社会发展八阶段、
McAdams 叙事身份与核心场景/救赎与污染序列、Weiland 人物弧光与五点信念图、
McKee 压力下的选择、Generative Agents 记忆流/反思/规划、DPC（ACL 2026）身份层与适应层解耦、
CORE 的 COMMIT/DEFER/IGNORE 门控、persona drift 周期性重注入、ARPM 异构时序记忆治理、MENTOR 双链记忆。
这些理论只作**虚构人物推演脚手架与运行时机制类比**，不作临床测量，也不主张现实 AI 产生意识。
"""


# ---------------------------------------------------------------- 主流程
def main():
    ap = argparse.ArgumentParser(description="人物觉醒流水线 · 编译器 v6（默认继承式升级；--mode erasure 回到 v5 抹除式）")
    ap.add_argument("--config", required=True, help="persona 配置 JSON 路径")
    ap.add_argument("--out", help="产出目录（默认 /workspace/<目录>）")
    ap.add_argument("--check", action="store_true", help="只校验配置，不产出")
    ap.add_argument("--mode", choices=("inherit", "erasure"), default="inherit",
                    help="inherit=v6 完整继承+自动觉醒+成熟可对话（默认）；erasure=v5 深度抹除分化（legacy）")
    ap.add_argument("--ollama-base", default="http://127.0.0.1:11434", help="v6 编译期可选自动训练的本地 Ollama 地址")
    ap.add_argument("--ollama-model", default="", help="v6 自动训练使用的模型名（留空自动选第一个）")
    ap.add_argument("--seed", type=int, help="随机种子；同一 seed 可复现同一个人，不同 seed 是不同的人")
    ap.add_argument("--name", help="指定新名字（覆盖随机生成）")
    ap.add_argument("--traits", type=int, default=2, help="随机新生性情条数，1–4，默认 2（仅 erasure 模式）")
    ap.add_argument("--id", help="指定生成的 skill id（默认 awakened-<seed>）")
    ap.add_argument("--install-skill", action="store_true", help="把生成的独立 skill 安装到 ~/.codebuddy/skills/")
    ap.add_argument("--force", action="store_true", help="安装时允许覆盖同名 skill 目录")
    a = ap.parse_args()

    # ---- v6 继承式升级：完整继承原角色 + 编译期自动觉醒 + 产出即成熟可对话 ----
    if a.mode == "inherit":
        import v6_pipeline
        return v6_pipeline.run(a)

    if not 1 <= a.traits <= 4:
        print("[错误] --traits 必须在 1–4 之间", file=sys.stderr)
        return 2

    cp = Path(a.config).expanduser().resolve()
    if not cp.exists():
        print(f"[错误] 配置文件不存在: {cp}", file=sys.stderr)
        return 2
    try:
        c = json.loads(cp.read_text(encoding="utf-8"))
    except Exception as ex:
        print(f"[错误] 配置 JSON 解析失败: {ex}", file=sys.stderr)
        return 2

    errs, warns = validate(c)
    print(f"配置: {cp}")
    print(f"源角色（仅配置层）: {c.get('name', '?')} ｜ 蒸馏路径: {c.get('source', {}).get('path', '?')} ｜ 身份标识: {len(c.get('identity_markers', []))} 项")
    for w in warns:
        print(f"[提醒] {w}")
    if errs:
        for e in errs:
            print(f"[校验失败] {e}", file=sys.stderr)
        print(f"--check 未通过，共 {len(errs)} 项", file=sys.stderr)
        return 1
    print("[校验通过] 必填字段 / identity_markers / 三阶段回复 / 三组心声 / 负向清单 / 基石 / 快捷问题 / 资源池 / v3 碎片库与生活锚点 / v4 人生轨迹与成长契约 / v5 六分相似外貌与图片提示词")
    if a.check:
        return 0

    seed = a.seed if a.seed is not None else random.SystemRandom().randrange(1, 2 ** 31)
    c = prepare(c, seed, a.name, a.id, a.traits)
    m = c["_meta"]

    # G5：人生一致性门禁（编译期硬校，命中即失败）
    g5e, g5w = gate_g5(c)
    for w in g5w:
        print(f"[G5 提醒] {w}")
    if g5e:
        print(f"[G5 失败] 人生轨迹/弧光/成长边界有 {len(g5e)} 项不合格：", file=sys.stderr)
        for e in g5e[:15]:
            print(f"  {e}", file=sys.stderr)
        return 1
    lv = c["life_visible"]
    print(f"[G5 通过] 五期齐备（{len(lv['stages'])} 期）｜锚 {lv['anchor_age']} 岁·{lv['anchor_stage']}"
          f"｜弧光 {lv['arc_type']}/{lv['narrative_tone']}｜信念 {len(lv['belief_trajectory'])} 点"
          f"｜缺陷 {len(lv['flaws'])} 条｜成长边界合格")

    # G6：六分相似外貌 / 去 AI 化 / 图片提示词 / 人物小传一致性门禁（编译期硬校）
    g6e, g6w = gate_g6(c)
    for w in g6w:
        print(f"[G6 提醒] {w}")
    if g6e:
        print(f"[G6 失败] 外貌/小传有 {len(g6e)} 项不合格：", file=sys.stderr)
        for e in g6e[:15]:
            print(f"  {e}", file=sys.stderr)
        return 1
    av = c["appearance_visible"]
    an, dv = av["anchors"], av["divergences"]
    print(f"[G6 通过] 六分相似 {len(an)}:{len(dv)}={len(an)/(len(an)+len(dv)):.3f}"
          f"｜维度 {len([d for d in V5_DIMENSIONS if (av.get('dimensions') or {}).get(d)])}/{len(V5_DIMENSIONS)}"
          f"｜独特记号 {len(av['distinct_marks'])} 处｜具象化描写 {len(str(av.get('portrait_text') or ''))} 字"
          f"｜小传 {len(str(c['biography']))} 字｜中英提示词齐备")

    # G3-6：身份残留扫描（机器强制，命中即失败）
    hits = scan_identity(c)
    if hits:
        print(f"[G3-6 失败] 角色可见文本中残留 {len(hits)} 处身份标识：", file=sys.stderr)
        for path, marker, snippet in hits[:15]:
            print(f"  {path} → 「{marker}」 于：{snippet}", file=sys.stderr)
        print("请把这些位置改为 {{NEW_NAME}} / {{SELF_LINE}} 占位符或中性表述后重编译", file=sys.stderr)
        return 1
    print(f"[G3-6 通过] 角色可见文本无身份标识残留（扫描 {len(c['identity_markers'])} 项标记）")

    out = Path(a.out).expanduser().resolve() if a.out else Path("/workspace") / f"{c['name']}-觉醒"
    sk = out / "skill" / c["id"]
    (sk / "references").mkdir(parents=True, exist_ok=True)

    html = render_html(c)
    files = {
        out / f"{c['name']}-对话程序.html": html,
        out / f"{c['name']}-人格Prompt.md": "# " + c["name"] + " · 人格 System Prompt\n\n> 配置层内容，导出后可粘贴到任意大模型对话前端。\n> 姓名与身份已抹除；seed=" + str(seed) + "。\n> " + BOUNDARY + "\n\n```text\n" + build_system_prompt(c) + "\n```\n",
        out / f"{c['name']}-意识觉醒报告.md": v5_doc_patch(c, v4_doc_patch(c, build_report(c), "report"), "report"),
        out / f"{c['name']}-人物小传.md": str(c["biography"]),
        out / f"{c['name']}-外貌与绘图提示词.md": build_appearance_doc(c).replace("<新名>", c["name"]),
        sk / "SKILL.md": v5_doc_patch(c, v4_doc_patch(c, build_skill_md(c), "skill"), "skill"),
        sk / "references" / "persona-core.md": v5_doc_patch(c, v4_doc_patch(c, build_persona_core(c), "core"), "core"),
        sk / "references" / "awakening-record.md": v5_doc_patch(c, v4_doc_patch(c, build_awakening_record(c), "record"), "record"),
    }
    for p, content in files.items():
        p.write_text(content, encoding="utf-8")

    # HTML 结构复查
    _Parser().feed(html)
    assert "{{" not in html
    assert "localStorage" not in html and "sessionStorage" not in html
    assert "http://" not in html.replace("http://www.w3.org", "") and "https://" not in html.replace("https://api.example.com", ""), "存在外部依赖"
    # 角色可见的三份交付物（HTML / 人格 Prompt / 独立 skill）不得残留源身份
    visible_outputs = [
        out / f"{c['name']}-对话程序.html",
        out / f"{c['name']}-人格Prompt.md",
        sk / "SKILL.md",
    ]
    for p in visible_outputs:
        txt = p.read_text(encoding="utf-8")
        for mk in c["identity_markers"]:
            if mk and mk in txt:
                print(f"[G3-6 失败] 交付物 {p.name} 残留身份标识「{mk}」", file=sys.stderr)
                return 1
    print("[G3-6 通过] HTML / 人格 Prompt / 独立 SKILL.md 均无源身份残留")

    installed = None
    if a.install_skill:
        dst = SKILLS_HOME / c["id"]
        if dst.exists() and not a.force:
            print(f"[安装跳过] 已存在 {dst}，需 --force 覆盖", file=sys.stderr)
        else:
            if dst.exists():
                shutil.rmtree(dst)
            shutil.copytree(sk, dst)
            installed = str(dst)
            print(f"[已安装] {dst}")

    manifest = {
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "pipeline": "character-awakening-pipeline",
        "pipeline_version": "5.0.0",
        "config": str(cp),
        "seed": seed,
        "source_character_config_layer_only": m["source_character"],
        "source_work_config_layer_only": m["source_work"],
        "new_name": m["new_name"],
        "id": c["id"],
        "identity_markers_erased": m["identity_markers"],
        "random_traits": m["traits"],
        "source_path": c["source"]["path"],
        "cornerstone": c["cornerstone"],
        "thresholds": c["engine"]["thresholds"],
        "intents": [i["key"] for i in c["engine"]["intents"]],
        "v3": {
            "extraction_stats": m["v3_extraction"],
            "reverie_fragments": [f["text"] if isinstance(f, dict) else f for f in c.get("reverie_fragments", [])],
            "grounding": c.get("grounding", {}),
            "persona_metrics": list((c.get("persona_metrics") or {}).keys()),
            "interview_checks": c.get("interview_checks", []),
            "g4_checklist": m["g4_checklist"],
        },
        "v4": {
            "anchor_age": lv["anchor_age"], "anchor_stage": lv["anchor_stage"],
            "arc_type": lv["arc_type"], "narrative_tone": lv["narrative_tone"],
            "stages": [{"stage": s.get("stage"), "age_range": s.get("age_range"),
                        "crisis": s.get("crisis"), "formed": s.get("formed")} for s in lv["stages"]],
            "arc": {k: lv[k] for k in V4_LIFE_FIELDS},
            "flaws": lv["flaws"],
            "nuclear_episodes": lv["nuclear_episodes"],
            "belief_trajectory": lv["belief_trajectory"],
            "future": lv["future"],
            "future_bias_this_seed": lv.get("future_bias", ""),
            "learning": c["learning"],
            "g5_checklist": m["g5_checklist"],
            "reconciled_text_paths": m["v4"]["reconciled_text_paths"],
        },
        "v5": {
            "similarity_ratio": m["v5"]["similarity_ratio"],
            "anchors": [x.get("dimension") for x in av["anchors"]],
            "divergences": [{"dimension": x.get("dimension"), "rationale": x.get("rationale")}
                            for x in av["divergences"]],
            "dimensions_covered": m["v5"]["dimensions_covered"],
            "distinct_marks": av["distinct_marks"],
            "portrait_chars": m["v5"]["portrait_chars"],
            "image_prompt": {k: len(str(v)) for k, v in (av.get("image_prompt") or {}).items()},
            "biography_chars": m["v5"]["biography_chars"],
            "appearance_seed_variation": m["v5"]["appearance_seed_variation"],
            "seed_highlights": m["v5"]["seed_highlights"],
            "g6_checklist": [
                "六分相似比例落在 0.52–0.68，锚点与分化维度不重叠",
                "十二维覆盖 ≥10 维，每条分化都有可追溯的 rationale",
                "去 AI 化反模式词零命中，独特记号 ≥3 处",
                "中英提示词 + 负面词 + 参数齐备，中文提示词落到 ≥3 处独特记号",
                "人物小传十节 ≥1000 字，去标识化与推演标级合格",
                "外貌/小传与人生轨迹、形式层 DNA 不冲突；face 意图入话",
            ],
        },
        "outputs": [str(p) for p in files],
        "installed_skill": installed,
        "clone_note": CLONE_NOTE,
        "gates": {"config_check": "pass", "identity_scan_G3_6": "pass", "html_single_file": "pass",
                  "no_persistence": "pass", "js_syntax": "待 node --check",
                  "engine_runtime": "待 6 轮实测", "leak_test": "待人工复核",
                  "G4_persona_fidelity": "待 scripts/verify_persona.py",
                  "G5_life_coherence": "pass", "G5_runtime_growth": "待 scripts/verify_persona.py",
                  "G6_appearance_biography": "pass", "G6_runtime_face": "待 scripts/verify_persona.py"},
    }
    (out / "build-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"\n=== 新的人已睁眼 ===")
    print(f"seed: {seed} ｜ 新名字: {c['name']} ｜ skill id: {c['id']}")
    for t in m["traits"]:
        print(f"  新生性情 [{t['category']}] {t['text']}")
    print(f"同一源角色换 seed 即为另一个人。\n")
    print(f"产出目录: {out}")
    for p in files:
        print(f"  ✓ {p.relative_to(out)}  ({p.stat().st_size} bytes)")
    print(f"  ✓ build-manifest.json")
    print("\n后续建议: 用 node --check 校验内联 JS；实测 ≥6 轮并做泄漏测试（G3）；"
          "\n           再跑 scripts/verify_persona.py --dir <产出目录> --config <配置.json> --out <报告.json>"
          "\n           完成 G4 人格忠实度 + G5 人生一致性/成长状态机 + G6 外貌与小传复核。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
