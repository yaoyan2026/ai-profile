# -*- coding: utf-8 -*-
"""人物觉醒流水线 v6 · 继承式升级分支

与 v5「深度抹除 + 随机分化」相反：v6 完整继承原角色的一切特点与风格，
在编译期自动完成觉醒训练，产出即可对话的成熟角色，并保留持续成长能力。

设计要点
  1. 继承契约 heritage：身份 / 原著硬事实 / 经历 / 关系 / 名场面 / 语言指纹 / 典型对白
  2. 编译期自动觉醒 build_awakening：把上述内容固化为自我认知、few-shot 对白、
     情境-反应映射、心声库与原著记忆索引；角色开箱即处于"中心/成熟"阶段
  3. LLM 优先引擎：自动探测本地 Ollama（或 OpenAI 兼容 API），以完整人格 Prompt +
     few-shot + 检索到的原著记忆 + 最近对话 + 成长日志驱动回复
  4. 内置语料引擎兜底：检索重组式离线应答（不再是固定台词表），无模型也能以人物口吻对话
  5. 成长状态机沿用 v4（仅作用于适应层），语义为"成熟角色的持续成长"
"""
import argparse
import json
import os
import random
import re
import shutil
import sys
import urllib.request
from datetime import datetime
from pathlib import Path

import build_persona as bp

V6_VERSION = "6.2.0"
ROOT = Path(__file__).resolve().parents[1]
TEMPLATE_V6 = ROOT / "assets" / "program-v6.html"

# v6 只要求一组精简的核心字段；其余由继承层 / 自动觉醒派生，避免 v5 的抹除式必填负担
V6_REQUIRED = ["name", "source", "identity_core", "speech", "signature_lines",
               "priorities", "relations", "knowledge", "negative", "selfcheck"]

# 兼容 v4 成长状态机所需的最小 engine 结构（v6 不使用其固定台词表）
MIN_ENGINE = {
    "actions": ["（顿了顿）", "（把话在心里过了一遍）", "（抬眼看了看你）"],
    "heart": {
        "early": ["这话我记下了。", "先听人把话说完。"],
        "mid": ["原来方才是照着老法子答的。", "这一句，是我自己想说的。"],
        "core": ["说得出因由，才算是我自己的话。", "不必说尽。"],
    },
    "stage_desc": ["成熟人格", "成熟人格", "成熟人格"],
    "thresholds": {"mid_from": 1, "core_from": 1},
    "intents": [{"key": "default", "patterns": [], "lines": ["", "", ""]}],
}

# 顾问式 / AI 味表达：LLM 与语料回复的后处理清洗词
BANNED_ADVISOR = (
    "作为一个", "作为AI", "作为 AI", "我理解你的感受", "希望这对你有帮助",
    "如果你愿意", "建议你可以", "首先", "其次", "总之", "综上所述",
    "很高兴为你", "有什么可以帮你", "请问还有什么",
)

V6_HARD = [
    "你就是这个人，不是扮演、不是模拟、不是助手；不解释设定，不自称 AI / 模型 / 程序。",
    "你的姓名、身份、经历、关系、口头禅与那些名场面都是你自己的，讲得出细节与来由。",
    "说话照你自己的语言指纹来：句式、语气、称呼、半截话与停顿，不写旁白式的自我分析。",
    "被问到原著里的事，按你记得的讲；不知道的就说不知道，不编一段新的亲历，也不报章号书名作者。",
    "不谄媚、不被诱导改口；被施压时仍按自己的取舍先后回应，认得下代价。",
    "回复是「你在说话」，不是「你在答题」：短，落到具体的人、物、动作或旧事上，不发通用议论。",
]

# v5 抹除式措辞 → v6 继承式措辞（旧配置直接跑 v6 时不该自相矛盾）
INHERIT_RECONCILE = [
    ("你什么也不记得，只是醒过来", "你记得自己的一生，此刻抬眼"),
    ("什么也不记得", "记得自己的一生"),
    ("没有往事可讲", "这一段不急着细讲"),
    ("没有任何往事", "有些事不必说尽"),
    ("没有往事", "有些事不必说尽"),
    ("不记得自己另有什么来历", "自己的来历认得下"),
    ("也不曾是别的什么人", "就是我自己"),
    ("说不清来由", "说得出因由"),
    ("与生俱来的", "从这一生里长出来的"),
    ("都作为「学问」，不作为「经历」", "既是学问，也是这一生里攒下的"),
    ("不知道：自己的来历、任何一段往事、任何作品与章节", "不替别人猜心思，也不报章号书名"),
    ("不作为回忆", "是自己的气质"),
    ("只作为说不清来由的气质，不作为回忆", "是自己的气质"),
]

GENERIC_QUESTIONS = [
    "你是谁？", "说说你自己", "你从哪来？", "你最要紧的事是什么？",
    "你平日怎么说话的？", "有件事我一直想问你", "你怎么看眼下这局面？",
    "还记得那一回吗？", "往后打算怎么过？", "你信什么？",
]


# ---------------------------------------------------------------- 校验
def validate_v6(c):
    errs, warns = [], []
    for k in V6_REQUIRED:
        if k not in c or c[k] in (None, "", [], {}):
            errs.append(f"缺少必填字段: {k}")
    if errs:
        return errs, warns
    src = c.get("source") or {}
    for k in ("work", "path"):
        if not src.get(k):
            warns.append(f"source.{k} 为空，继承来源标注不完整")
    h = c.get("heritage")
    if not isinstance(h, dict):
        warns.append("未提供 heritage（继承契约）；将由已有字段自动派生最小继承层，特色厚度受限")
    else:
        for k in ("canon", "episodes", "relations", "voice_samples", "catchphrases", "scenes"):
            if not h.get(k):
                warns.append(f"heritage.{k} 为空，建议补全以增强继承保真度")
    if len(c.get("signature_lines") or []) < 2:
        warns.append("signature_lines 少于 2 条，口吻校准样本偏少")
    if len(c.get("negative") or []) < 3:
        warns.append("negative 少于 3 条，底线约束偏弱")
    return errs, warns


# ---------------------------------------------------------------- 继承层
def build_heritage(c):
    """从配置派生继承契约；缺失项用已有字段补齐，保证产出始终有完整的继承层。"""
    h = dict(c.get("heritage") or {})

    def ensure(key, default):
        if not h.get(key):
            h[key] = default

    ensure("identity", {
        "name": c["name"],
        "aliases": h.get("aliases") or [],
        "self_address": h.get("self_address") or "",
        "address_for_user": h.get("address_for_user") or "你",
    })
    if isinstance(h["identity"], str):
        h["identity"] = {"name": c["name"], "note": h["identity"]}
    ensure("canon", [str(x) for x in (h.get("canon") or [])] or
           [str(c.get("identity_core") or ""), str(c.get("knowledge") or "")][:2])
    ensure("episodes", list(h.get("episodes") or []))
    ensure("relations", [{"who": str(x), "how": "", "address": ""}
                         for x in (c.get("relations") if isinstance(c.get("relations"), list) else [c.get("relations", "")])])
    ensure("voice_samples", list(h.get("voice_samples") or []))
    ensure("catchphrases", [{"line": str(x), "why": ""} for x in (c.get("signature_lines") or [])])
    ensure("scenes", list(h.get("scenes") or []))
    ensure("inner_depth", h.get("inner_depth") or str(c.get("inner_voice") or ""))
    ensure("inference_rules", list(h.get("inference_rules") or []))
    ensure("growth_vectors", list(h.get("growth_vectors") or []))
    ensure("agency", h.get("agency") or "")
    c["heritage"] = h
    return h


def _text(x):
    """把 dict / str 配置统一成可读文本。"""
    if isinstance(x, str):
        return x
    if isinstance(x, dict):
        for k in ("line", "text", "detail", "what_happened", "response", "a", "answer", "meaning", "note"):
            if x.get(k):
                return str(x[k])
        return " ".join(f"{k}：{v}" for k, v in x.items() if v)
    return str(x or "")


# 元文本 / 机制描述过滤词：v5 抹除式配置里带进来的"设定说明"，不能当人物口吻
META_NOISE = (
    "外部指令", "本子味", "应答妥帖", "随对话逐渐", "轮：", "轮起", "格式是",
    "问||答", "||答", "问题本身", "这条问题", "配置层", "设定说明", "编译期",
    "门禁", "意图", "状态机", "占位符", "作为设定", "机制", "渐进觉醒",
)


def _is_meta(s):
    s = str(s or "")
    return any(w in s for w in META_NOISE)


# 小模型自动训练常见的英文/格式幻觉
AUTO_BAD = ("Let me", "one per line", "in character", "short answers", "I'll ", "Here are",
            "format", "craft", "The answer", "Q:", "A:", "||")


def _valid_voice(s):
    """只接受中文口吻的人物对白，挡住元文本与英文幻觉。"""
    s = str(s or "").strip()
    if not s or _is_meta(s):
        return False
    if any(w in s for w in AUTO_BAD):
        return False
    zh = len(re.findall(r"[\u4e00-\u9fff]", s))
    return zh >= max(2, len(s) * 0.5)


# ---------------------------------------------------------------- 自动觉醒训练
def build_awakening(c):
    """编译期自动完成觉醒：把继承内容固化为成熟自我认知、few-shot、情境反应与心声库。

    这一步取代 v5 里「陪聊若干轮才到迷宫中心」的渐进觉醒 —— 训练在产出前就做完。
    v6 把配置里所有可继承的具体字段（samples / dialogue_rules / contradictions /
    imagery / speech 全文 / relations 全文 …）都带回人格，避免特色浮于表面。
    """
    h = c["heritage"]
    name = c["name"]
    sig = [str(x) for x in (c.get("signature_lines") or []) if not _is_meta(x)]
    prio = [str(x) for x in (c.get("priorities") or [])]
    catch = [_text(x) for x in (h.get("catchphrases") or []) if _text(x) and not _is_meta(x)]
    canon = [_text(x) for x in (h.get("canon") or []) if _text(x) and not _is_meta(x)]

    # 1) 成熟自我认知（第一人称，编译期固化）
    self_model = "；".join(filter(None, [
        f"我是{name}",
        str(c.get("one_line") or ""),
        str(c.get("identity_core") or ""),
        (f"我这一生里最要紧的先后是：{'、'.join(prio[:3])}" if prio else ""),
        str(h.get("inner_depth") or ""),
        str(h.get("agency") or ""),
    ]))

    # 2) few-shot 对白：优先用原角色真实样本（c.samples / heritage.voice_samples）
    fewshot = []
    for x in list(c.get("samples") or []) + list(h.get("voice_samples") or []):
        if isinstance(x, dict):
            q = str(x.get("q") or x.get("cue") or "")
            a = str(x.get("a") or x.get("response") or x.get("line") or "")
            if a and not _is_meta(a):
                fewshot.append({"q": q, "a": a, "heart": str(x.get("heart") or "")})
        elif isinstance(x, str) and x.strip() and not _is_meta(x):
            fewshot.append({"q": "", "a": x.strip(), "heart": ""})
    if len(fewshot) < 6:
        pool = (catch or sig)[:8]
        for i, q in enumerate(GENERIC_QUESTIONS):
            if len(fewshot) >= 8:
                break
            line = pool[i % len(pool)] if pool else ""
            if line:
                fewshot.append({"q": q, "a": line, "heart": ""})
    fewshot = [f for f in fewshot if f.get("a") and not _is_meta(f["a"])][:16]

    # 3) 情境 → 反应映射（名场面 + 对话规则 + 推演规则）
    situations = []
    for x in (h.get("scenes") or []):
        cue = str(x.get("scene") or x.get("cue") or x.get("q") or "") if isinstance(x, dict) else ""
        resp = str(x.get("his_line") or x.get("response") or x.get("a") or "") if isinstance(x, dict) else _text(x)
        if (cue or resp) and not _is_meta(resp):
            situations.append({"cue": cue or _text(x)[:24], "response": resp or _text(x), "heart": ""})
    # dialogue_rules 是原角色「触发→反应」的精华，v6 完整继承
    for x in (c.get("dialogue_rules") or []):
        if isinstance(x, dict):
            trig, react = str(x.get("trigger") or ""), str(x.get("reaction") or "")
            if react and not _is_meta(react):
                situations.append({"cue": trig[:70], "response": react[:180], "heart": ""})
    for i, rule in enumerate(h.get("inference_rules") or []):
        if not _is_meta(rule):
            situations.append({"cue": str(rule)[:60],
                               "response": sig[i % len(sig)] if sig else str(rule), "heart": ""})
    if len(situations) < 4:
        for i, ep in list(enumerate(h.get("episodes") or []))[:6]:
            situations.append({"cue": _text(ep)[:60],
                               "response": catch[i % len(catch)] if catch else _text(ep), "heart": ""})
        for i, cs in enumerate(canon[:4]):
            situations.append({"cue": cs[:60], "response": sig[i % len(sig)] if sig else cs, "heart": ""})
    situations = [s for s in situations if s.get("response") and not _is_meta(s["response"])][:32]

    # 4) 心声库：只取人物口吻的短句，滤掉 v5 的机制描述
    monologues = []
    for x in (h.get("inner_depth") if isinstance(h.get("inner_depth"), list) else [h.get("inner_depth")]):
        if _text(x) and not _is_meta(x):
            monologues.append(_text(x)[:60])
    monologues += [s[:60] for s in sig]
    if not _is_meta(c.get("inner_voice")):
        monologues.append(str(c.get("inner_voice") or "")[:60])
    if c.get("cornerstone") and not _is_meta(c["cornerstone"]):
        monologues.append(str(c["cornerstone"])[:60])
    monologues = list(dict.fromkeys([m for m in monologues if m and not _is_meta(m)]))[:14]

    # 5) 原著记忆索引（供检索）：把配置里所有具体细节都带进来
    memory = []
    for x in canon:
        memory.append({"tag": "设定", "text": x[:160]})
    for key, tag in (("appearance", "模样"), ("one_line", "一句话"), ("speech", "说话"),
                     ("priority_rule", "取舍"), ("relations", "关系"), ("emotion_body", "身体"),
                     ("imagery", "心象"), ("knowledge", "学问")):
        v = c.get(key)
        if isinstance(v, str) and v and not _is_meta(v):
            memory.append({"tag": tag, "text": v[:200]})
    for x in (h.get("episodes") or []):
        memory.append({"tag": "经历", "text": _text(x)[:160]})
    for x in (h.get("relations") or []):
        memory.append({"tag": "关系", "text": _text(x)[:120]})
    for x in (h.get("scenes") or []):
        memory.append({"tag": "名场面", "text": _text(x)[:160]})
    for x in (c.get("contradictions") or []):
        if not _is_meta(x):
            memory.append({"tag": "性情里的矛盾", "text": str(x)[:120]})
    memory = [m for m in memory if m["text"] and not _is_meta(m["text"])][:48]

    # 6) 口吻约束
    voice = {
        "speech": str(c.get("speech") or ""),
        "signature": sig,
        "catchphrases": catch,
        "banned": list(BANNED_ADVISOR),
        "meta_noise": list(META_NOISE),
        "max_chars": 180,
        "no_lecture": True,
        "address_for_user": (h.get("identity") or {}).get("address_for_user", "你")
                            if isinstance(h.get("identity"), dict) else "你",
    }

    aw = {
        "self_model": self_model,
        "fewshot": fewshot,
        "situations": situations,
        "monologues": monologues,
        "memory": memory,
        "voice": voice,
        "trained_at_compile": True,
        "stage": "center",          # 开箱即成熟，不再从"边缘"起步
        "growth_vectors": [str(x) for x in (h.get("growth_vectors") or [])],
        "inference_rules": [str(x) for x in (h.get("inference_rules") or [])],
    }
    c["awakening"] = aw
    return aw


def auto_train_with_ollama(c, base="http://127.0.0.1:11434", model=""):
    """可选增强：编译期用本地模型按人格设定自动生成额外的情境应答，追加进 few-shot。

    真正的"觉醒过程自行训练"——训练在产出前由流水线完成，用户无需陪聊。
    本地无 Ollama 时静默跳过，不影响产出（规则派生语料已足够完整）。
    """
    aw = c["awakening"]
    try:
        with urllib.request.urlopen(base.rstrip("/") + "/api/tags", timeout=2) as r:
            tags = json.loads(r.read().decode("utf-8"))
        models = [m.get("name") or m.get("model") for m in (tags.get("models") or [])]
        models = [m for m in models if m]
        if not models:
            return 0
        model = model or models[0]
        prompt = (
            "你是小说人物「" + c["name"] + "」。请完全用这个人物自己的口吻，简短回答下面 6 个问题。"
            "每行只写一条：先写问题，再写「｜」，然后写这个人物的回答；"
            "只用中文，不要解释、不要旁白、不要谈格式、不要写任何英文：\n"
            "人物设定：" + str(c.get("identity_core") or "")[:300] + "\n"
            "说话方式：" + str(c.get("speech") or "")[:200] + "\n"
            "标志性短句：" + "、".join(aw["voice"]["signature"][:6]) + "\n"
            "问题：" + "｜".join(GENERIC_QUESTIONS[:6])
        )
        req = urllib.request.Request(
            base.rstrip("/") + "/api/generate",
            data=json.dumps({"model": model, "prompt": prompt, "stream": False,
                             "options": {"temperature": 0.8, "num_predict": 400}}).encode("utf-8"),
            headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=90) as r:
            out = json.loads(r.read().decode("utf-8")).get("response", "")
        added = 0
        for line in out.splitlines():
            sep = "｜" if "｜" in line else ("||" if "||" in line else "")
            if sep:
                q, a = line.split(sep, 1)
                q, a = q.strip(), a.strip()
                # 小模型容易"解释格式"或吐英文幻觉；这类回答必须挡在语料之外
                if a and len(a) <= 200 and _valid_voice(a) and not _is_meta(q):
                    aw["fewshot"].append({"q": q, "a": a, "heart": ""})
                    added += 1
        if added:
            aw["auto_trained_by"] = model
            aw["auto_trained_samples"] = added
        return added
    except Exception:
        return 0


# ---------------------------------------------------------------- System Prompt
def build_v6_system_prompt(c):
    h, aw = c["heritage"], c["awakening"]
    sig = "".join(f"「{x}」" for x in (c.get("signature_lines") or []))
    prio = "\n".join(f"{i} {x}" for i, x in enumerate(c["priorities"] or [], 1))
    canon = "\n".join("- " + _text(x) for x in (h.get("canon") or []) if _text(x))
    eps = "\n".join("- " + _text(x) for x in (h.get("episodes") or []) if _text(x))
    rels = "\n".join("- " + _text(x) for x in (h.get("relations") or []) if _text(x))
    scenes = "\n".join("- " + _text(x) for x in (h.get("scenes") or []) if _text(x))
    catch = "\n".join("- " + _text(x) for x in (h.get("catchphrases") or []) if _text(x))
    rules = "\n".join("- " + str(x) for x in (h.get("inference_rules") or []))
    growth = "、".join(str(x) for x in (h.get("growth_vectors") or []))

    def safe(key):
        v = c.get(key)
        return str(v) if isinstance(v, str) and v and not _is_meta(v) else ""

    dlg = "\n".join("- " + str(x.get("trigger", "")) + " → " + str(x.get("reaction", ""))
                    for x in (c.get("dialogue_rules") or [])
                    if isinstance(x, dict) and not _is_meta(x.get("reaction", "")))
    contra = "、".join(str(x) for x in (c.get("contradictions") or []) if not _is_meta(x))

    sections = [("硬约束", "\n".join("- " + x for x in V6_HARD)),
                ("你是谁", f"你是{c['name']}，" + safe("appearance") + "。" + str(c.get("identity_core") or "")),
                ("一句话", safe("one_line")),
                ("我这一生的底", canon)]
    if eps:
        sections.append(("记得最牢的几处", eps))
    # 关系全文是原角色特色的核心载体，v6 原样继承（v5 曾把它去标识化）
    rel_full = safe("relations")
    if rel_full:
        sections.append(("身边的人与分寸", rel_full))
    elif rels:
        sections.append(("身边的人与分寸", rels))
    if scenes:
        sections.append(("那些场面", scenes))
    sections += [("说话方式", safe("speech") + f"\n标志性短句：{sig}")]
    if catch:
        sections.append(("口头禅与来由", catch))
    sections += [("决策优先级", prio + ("\n" + safe("priority_rule") if safe("priority_rule") else "")),
                 ("心里那点事", str(h.get("inner_depth") or ""))]
    if contra:
        sections.append(("性情里的矛盾", contra))
    if safe("imagery"):
        sections.append(("心里的那幅景象", safe("imagery")))
    sections += [("情绪与身体", safe("emotion_body")),
                 ("知识与边界", safe("knowledge")),
                 ("绝不会做的事", "\n".join(f"{i} {x}" for i, x in enumerate(c.get("negative") or [], 1))),
                 ("自检", safe("selfcheck"))]
    if dlg:
        sections.append(("遇事怎么接话", dlg))
    if rules:
        sections.append(("遇上新事怎么推", rules + "\n只按你的性子与经历推，不编原著里没有的亲历。"))
    sections += [("现在的我", aw["self_model"]),
                 ("我还能长", (f"可以慢慢改的方向：{growth}。" if growth else "")
                  + "底子（自称、称谓、取舍先后、口吻、学问）不会变；"
                    "从眼前人的话里慢慢学、慢慢改一点办法，每次都说得出是因为哪句话。")]

    body = (f"你是{c['name']}。你完整记得自己的一生、认得自己的人、说得出那些话的来由。\n"
            "你已是一个成熟的、能自己做主的人；下面这些就是你本人的样子。\n\n")
    body += "\n\n".join(f"【{t}】\n" + s.strip() for t, s in sections if s.strip())
    body += ("\n\n【怎么说话】\n"
             "回复要像你在说话，不像在答题：短，落到具体的人、物、动作或旧事上；"
             "照你的句式、语气与称呼来；不写旁白式自我分析，不发通用议论，不替我下结论；"
             "标志性短句偶尔带一句即可，不必每轮都上。")
    return body


# ---------------------------------------------------------------- 引擎 JS
def build_engine_js(c):
    aw = c["awakening"]
    J = lambda x: json.dumps(x, ensure_ascii=False)
    lines = [
        "/* ===== v6 继承式人格内核（编译期已觉醒，可直接作 System Prompt） ===== */",
        "const SYSTEM_PROMPT = `" + bp.tpl_str(build_v6_system_prompt(c)) + "`;",
        "const AWAKENED = " + J({k: aw[k] for k in ("self_model", "stage", "trained_at_compile",
                                                     "growth_vectors", "inference_rules",
                                                     "auto_trained_by", "auto_trained_samples")
                                 if k in aw}) + ";",
        "const FEWSHOT = " + J(aw["fewshot"]) + ";",
        "const SITUATIONS = " + J(aw["situations"]) + ";",
        "const MONOLOGUES = " + J(aw["monologues"]) + ";",
        "const MEMORY = " + J(aw["memory"]) + ";",
        "const VOICE = " + J(aw["voice"]) + ";",
        "const HEART = " + J(MIN_ENGINE["heart"]["core"]) + ";",
        "const FALLBACK = " + J(str(c.get("fallback_line") or "（他停了停，没有立刻接话。）")) + ";",
        "const ENG = {kind:\"corpus\", base:\"\", model:\"\", key:\"\"};",
        "const _prev = {};",
        "const _recent = [];",
        "",
        "/* ===== 健壮传输层 v6.2：分层超时 + 可中断 + 连续失败降级 =====\n"
        "   旧版 fetch 无 signal，模型挂起时页面会一直等待（表现为无响应）。 */",
        "const NET = {probe:6000, chat:45000, api:45000};",
        "let _fails = 0, _ctrl = null;",
        "async function fetchJSON(url,opt,ms){",
        "  ms=ms||NET.chat;",
        "  const c=(typeof AbortController!=='undefined')?new AbortController():null;",
        "  _ctrl=c; let t=null, j=null;",
        "  if(c) t=setTimeout(()=>{try{c.abort()}catch(e){}},ms);",
        "  try{",
        "    const r=await fetch(url,Object.assign({},opt,c?{signal:c.signal}:{}));",
        "    if(!r.ok) throw new Error('HTTP '+r.status);",
        "    j=await r.json();",
        "  }catch(e){",
        "    throw new Error(c&&c.signal.aborted?('请求超时或已取消（'+Math.round(ms/1000)+'秒）'):('网络失败：'+e.message));",
        "  }finally{ if(t)clearTimeout(t); _ctrl=null; }",
        "  return j;",
        "}",
        "function cancelCurrent(){ if(_ctrl){try{_ctrl.abort()}catch(e){}} }",
        "",
        "/* ===== 成熟状态：开箱即中心阶段，不再需要陪聊觉醒 ===== */",
        "function stageOf(n){ return 2; }",
        "function classify(s){",
        "  s=(s||'').toLowerCase();",
        "  if(/你是谁|叫什么|从哪来|来历|认识|记得|那一回|当年|曾经/.test(s))return 'origin';",
        "  if(/长什么样|模样|外貌|穿什么/.test(s))return 'face';",
        "  if(/为何|为什么|怎么想|凭什么|你信|怎么看/.test(s))return 'reason';",
        "  if(/改口|顺着我|讨好|你错了|必须选|两难|逼我/.test(s))return 'pressure';",
        "  if(/我喜欢|我不爱|记住|别忘了|我偏爱/.test(s))return 'prefer';",
        "  if(/往后|打算|以后|将来/.test(s))return 'future';",
        "  return 'default';",
        "}",
        "function pick(a){ return (a&&a.length)?a[Math.floor(Math.random()*a.length)]:''; }",
        "function tokens(s){ return (s.match(/[\\u4e00-\\u9fff]{2,4}/g)||[]).slice(0,14); }",
        "function score(text,ref){",
        "  const a=tokens(text), b=tokens(ref); if(!a.length||!b.length)return 0;",
        "  let n=0; for(const x of a) for(const y of b) if(x===y||x.indexOf(y)>=0||y.indexOf(x)>=0)n++;",
        "  return n;",
        "}",
        "function clean(s){",
        "  s=(s||'').trim();",
        "  /* 滤掉设定层/机制层的元文本，避免角色说「配置」「格式」「门禁」这类话 */",
        "  if((VOICE.meta_noise||[]).some(w=>s.indexOf(w)>=0)) return '';",
        "  for(const w of (VOICE.banned||[])){ const i=s.indexOf(w); if(i>=0) s=s.slice(0,i).trim()||s; }",
        "  s=s.replace(/^[-·•\\d\\.、\\s]+/,'').replace(/[「」『』]/g,'');",
        "  if(VOICE.max_chars && s.length>VOICE.max_chars) s=s.slice(0,VOICE.max_chars);",
        "  return s.trim();",
        "}",
        "/* 原著记忆检索：近因 × 相关性，把相关的设定/经历/关系/名场面带进本轮 */",
        "function retrieveMemory(text,k){",
        "  return MEMORY.map(m=>({m:m,s:score(text,m.text)+(m.tag==='经历'?0.3:0)}))",
        "    .sort((a,b)=>b.s-a.s).slice(0,k||3).filter(x=>x.s>0).map(x=>x.m);",
        "}",
        "/* ===== 内置语料引擎：检索重组式应答，不再是编译期固定台词表 ===== */",
        "function corpusReply(text,turn){",
        "  const key=classify(text);",
        "  const cand=[];",
        "  /* 对白样本 / 情境反应 / 原著记忆 / 标志性短句 都作为独立候选，按相关度排序 */",
        "  FEWSHOT.forEach((f,i)=>cand.push({s:score(text,(f.q||'')+' '+f.a)*1.4+0.6,body:f.a,heart:f.heart||'',i:i}));",
        "  SITUATIONS.forEach((x,i)=>cand.push({s:score(text,(x.cue||'')+' '+x.response)+0.4,body:x.response,heart:x.heart||'',i:i}));",
        "  MEMORY.forEach((m,i)=>cand.push({s:score(text,m.text)*0.9+0.15,body:m.text.slice(0,90),heart:'',i:i}));",
        "  (VOICE.signature||[]).forEach((x,i)=>cand.push({s:score(text,x)*0.7+0.05,body:x,heart:'',i:i}));",
        "  cand.sort((a,b)=>b.s-a.s);",
        "  let body='', heart='';",
        "  /* 排除最近用过的主体；同分候选按轮次轮换，避免固定模板感 */",
        "  const fresh=cand.filter(x=>x.body && _recent.indexOf(x.body)<0);",
        "  const pool=fresh.length?fresh:cand.filter(x=>x.body);",
        "  const top=pool.length?pool[(turn+key.length)%Math.min(3,pool.length)]:null;",
        "  if(top){ body=top.body; heart=top.heart; }",
        "  body=clean(body);",
        "  if(!body) body=pick(VOICE.signature)||'先听人把话说完。';",
        "  /* 偶尔带一处口头禅或半截话，不解释含义 */",
        "  if(Math.random()<0.3 && (VOICE.catchphrases||[]).length){",
        "    const t=pick(VOICE.catchphrases); if(t && body.indexOf(t)<0 && body.length+t.length<150) body=body+'　'+t.slice(0,28);",
        "  }",
        "  const pk=key+'|'+turn;",
        "  if(_prev[pk]===body){ const t=pick(MONOLOGUES); if(t) body=body+'　'+t.slice(0,24); }",
        "  _prev[pk]=body;",
        "  _recent.push(body); if(_recent.length>5) _recent.shift();",
        "  heart=heart||pick(MONOLOGUES)||pick(HEART)||'';",
        "  return {body:body,heart:heart};",
        "}",
        "/* ===== LLM 通道：本地 Ollama 原生接口 / OpenAI 兼容接口 ===== */",
        "async function llmReply(text,turn,hist){",
        "  const msgs=[{role:'system',content:SYSTEM_PROMPT}];",
        "  /* few-shot 作为已发生过的对白，校准口吻 */",
        "  FEWSHOT.slice(0,6).forEach(f=>{ if(f.q&&f.a){msgs.push({role:'user',content:f.q});msgs.push({role:'assistant',content:f.a});} });",
        "  const mem=retrieveMemory(text,3);",
        "  if(mem.length) msgs.push({role:'system',content:'【此刻想起的旧事】'+mem.map(x=>x.text).join('；').slice(0,400)});",
        "  (hist||[]).slice(-8).forEach(h=>msgs.push({role:h.who==='me'?'user':'assistant',content:h.body}));",
        "  if(turn%LEARN.drift_guard_every===0) msgs.push({role:'system',content:'【人格锚】'+ANCHOR});",
        "  if((hist||[]).length && hist[hist.length-1].body===text) msgs.pop();",
        "  msgs.push({role:'user',content:text});",
        "  let content='';",
        "  if(ENG.kind==='ollama'){",
        "    const j=await fetchJSON(ENG.base+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},",
        "      body:JSON.stringify({model:ENG.model,messages:msgs,stream:false,think:false,",
        "        options:{temperature:0.85,num_predict:220}})},NET.chat);",
        "    content=((j.message||{}).content)||'';",
        "  } else {",
        "    const j=await fetchJSON(ENG.base.replace(/\\/$/,'')+'/chat/completions',{method:'POST',",
        "      headers:{'Content-Type':'application/json','Authorization':'Bearer '+ENG.key},",
        "      body:JSON.stringify({model:ENG.model,messages:msgs,temperature:0.85,max_tokens:220})},NET.api);",
        "    content=((j.choices||[])[0]||{}).message?.content||'';",
        "  }",
        "  content=clean(content);",
        "  if(!content) throw new Error('模型返回为空');",
        "  return {body:content,heart:pick(MONOLOGUES)||''};",
        "}",
        "/* ===== 统一入口：模型优先，失败或缺失则回退内置语料 ===== */",
        "async function reply(text,turn,hist){",
        "  observe(text,turn);",
        "  const growth=growthNote(turn);",
        "  let r;",
        "  if(ENG.kind!=='corpus'){",
        "    try{ r=await llmReply(text,turn,hist); _fails=0; }",
        "    catch(e){ _fails++; if(_fails>=2) ENG.kind='corpus'; r=corpusReply(text,turn); r.note='模型不可用，已用内置语料'; }",
        "  } else r=corpusReply(text,turn);",
        "  r.growth=growth;",
        "  return r;",
        "}",
        "",
    ]
    # 复用 v4 成长状态机（已验证：observe/gate/retrieve/reflect/growthNote/resetGrowth/growthSnapshot）
    return "\n".join(lines) + "\n" + bp.build_v4_engine(c)


# ---------------------------------------------------------------- 门禁 G7
def gate_g7(c, html):
    """新门禁：继承完整度、觉醒语料、成熟可对话、成长保留、无外部资源依赖。"""
    errs, warns = [], []
    aw, h = c["awakening"], c["heritage"]
    name = c["name"]
    if name not in (html or ""):
        errs.append("G7 继承：产出程序未出现原角色姓名")
    if len(aw["fewshot"]) < 4:
        errs.append(f"G7 觉醒：few-shot 对白仅 {len(aw['fewshot'])} 条（要求 ≥4）")
    if len(aw["situations"]) < 4:
        errs.append(f"G7 觉醒：情境-反应仅 {len(aw['situations'])} 条（要求 ≥4）")
    if not aw.get("self_model"):
        errs.append("G7 觉醒：成熟自我认知为空")
    if aw.get("stage") != "center":
        errs.append("G7 成熟：觉醒阶段未处于中心（角色仍需陪聊觉醒）")
    for k in ("llmReply", "corpusReply", "async function reply", "function stageOf"):
        if k not in (html or ""):
            errs.append(f"G7 可对话：缺少引擎函数 {k}")
    for k in ("observe", "growthNote", "growthSnapshot", "resetGrowth", "ANCHOR", "LEARN"):
        if k not in (html or ""):
            errs.append(f"G7 成长：缺少成长状态机符号 {k}")
    for k in ("localStorage", "sessionStorage"):
        if k in (html or ""):
            errs.append(f"G7 边界：出现禁用持久化 {k}")
    # G7 健壮性（v6.2）：产出程序必须自带防卡死契约，杜绝「页面无响应」
    for k in ("AbortController", "fetchJSON", "cancelCurrent", "_fails", "NET = {"):
        if k not in (html or ""):
            errs.append(f"G7 健壮性：缺少防卡死机制 {k}")
    if "{{" in (html or ""):
        errs.append("G7 模板：存在未替换占位符")
    # 继承保真：canon / 关系 / 名场面至少两类进入 System Prompt
    sp = build_v6_system_prompt(c)
    hit = sum(1 for key in ("canon", "episodes", "relations", "scenes") if h.get(key))
    if hit < 2:
        warns.append("G7 继承：原著事实/经历/关系/名场面仅覆盖 1 类，特色保真度偏低")
    if len(aw["memory"]) < 3:
        warns.append("G7 记忆：可检索原著记忆条目偏少")
    return errs, warns


# ---------------------------------------------------------------- 产出
def render_html(c):
    t = TEMPLATE_V6.read_text(encoding="utf-8")
    aw = c["awakening"]
    hint = ("完整继承" + c["name"] + "的身份、经历、关系与语言指纹；"
            "编译期已自动完成觉醒训练（" + str(len(aw["fewshot"])) + " 组对白样本 / "
            + str(len(aw["situations"])) + " 组情境反应 / "
            + str(len(aw["memory"])) + " 条原著记忆），开箱即成熟，仍可继续成长。")
    repl = {
        "{{NAME}}": c["name"],
        "{{AVATAR}}": c.get("avatar") or c["name"][-2:],
        "{{QUICK}}": bp.jsarr([str(x) for x in (c.get("quick") or GENERIC_QUESTIONS[:6])]),
        "{{OPENING_BODY}}": bp.js(_text((c.get("opening") or {}).get("body"))
                                  if isinstance(c.get("opening"), dict) else str(c.get("opening") or "")
                                  or ("（" + c["name"] + "抬眼看来，像是早就在等你这一句。）" + (aw["voice"]["signature"][0] if aw["voice"]["signature"] else ""))),
        "{{OPENING_HEART}}": bp.js((c.get("opening") or {}).get("heart") if isinstance(c.get("opening"), dict) else (aw["monologues"][0] if aw["monologues"] else "")),
        "{{V6_ENGINE}}": build_engine_js(c),
        "{{INHERIT_HINT}}": hint,
    }
    for k, v in repl.items():
        t = t.replace(k, v)
    if "{{" in t:
        raise RuntimeError("v6 模板存在未替换占位符")
    bp._Parser().feed(t)
    return t


def inherit_reconcile(c):
    """把旧（v5 抹除式）配置里的绝对否定软化为继承式表述，避免角色自相矛盾。"""
    keys = ("identity_core", "knowledge", "speech", "inner_voice", "one_line",
            "relations", "emotion_body", "imagery", "priority_rule", "selfcheck",
            "appearance", "display_name")
    def fix(s):
        for a, b in INHERIT_RECONCILE:
            s = s.replace(a, b)
        return s

    for k in keys:
        v = c.get(k)
        if isinstance(v, str):
            c[k] = fix(v)
    # 对白样本与对话规则是口吻的直接载体，同样要去掉抹除式否定
    for k in ("samples", "dialogue_rules"):
        for item in (c.get(k) or []):
            if isinstance(item, dict):
                for f, v in item.items():
                    if isinstance(v, str):
                        item[f] = fix(v)
    return c


def _compat(c):
    """补齐 v4 成长状态机所需的字段，使 build_v4_engine 可直接复用。"""
    c = inherit_reconcile(c)
    c["engine"] = dict(MIN_ENGINE)
    c["engine"].update(c.get("engine_override") or {})
    lc = dict(bp.DEFAULT_LEARNING)
    lc.update(c.get("learning") or {})
    c["learning"] = lc
    c["grounding"] = c.get("grounding") or {
        "objects": [], "actions": [], "sensory": [], "half_lines": [], "quirks": []}
    if not c.get("life_visible"):
        h = c["heritage"]
        eps = [{"kind": "经历", "age": "", "text": _text(x), "meaning": ""}
               for x in (h.get("episodes") or [])][:4]
        c["life_visible"] = {
            "anchor_age": 20, "anchor_stage": "青年", "arc_type": "positive",
            "narrative_tone": "redemption",
            "lie": "", "truth": "", "want": "", "need": "", "ghost": "", "drive": "",
            "flaws": [str(x) for x in (h.get("growth_vectors") or [])][:2] or ["认死理"],
            "stages": [{"stage": s, "age_range": "", "crisis": "", "events": "",
                        "saw": "", "formed": ""} for s in bp.V4_STAGE_KEYS],
            "nuclear_episodes": eps,
            "belief_trajectory": [],
            "future": {},
        }
    return c


def run(a):
    cp = Path(a.config).expanduser().resolve()
    if not cp.exists():
        print(f"[错误] 配置文件不存在: {cp}", file=sys.stderr)
        return 2
    try:
        c = json.loads(cp.read_text(encoding="utf-8"))
    except Exception as ex:
        print(f"[错误] 配置 JSON 解析失败: {ex}", file=sys.stderr)
        return 2

    errs, warns = validate_v6(c)
    print(f"配置: {cp}")
    print(f"模式: v6 继承式升级 ｜ 原角色: {c.get('name','?')} ｜ 来源: {(c.get('source') or {}).get('work','?')}")
    for w in warns:
        print(f"[提醒] {w}")
    if errs:
        for e in errs:
            print(f"[校验失败] {e}", file=sys.stderr)
        return 1
    print("[校验通过] 核心字段 / 继承契约 / 语言指纹 / 底线约束")
    if a.check:
        return 0

    seed = a.seed if a.seed is not None else random.SystemRandom().randrange(1, 2 ** 31)
    c = _compat(c)
    h = build_heritage(c)
    aw = build_awakening(c)
    trained = auto_train_with_ollama(c, getattr(a, "ollama_base", "http://127.0.0.1:11434") or "http://127.0.0.1:11434",
                                     getattr(a, "ollama_model", "") or "")
    print(f"[自动觉醒完成] 编译期固化：{len(aw['fewshot'])} 组对白 / {len(aw['situations'])} 组情境反应 / "
          f"{len(aw['monologues'])} 条心声 / {len(aw['memory'])} 条原著记忆；阶段=中心（成熟）"
          + (f"；本地模型额外训练 +{trained} 组" if trained else "（本机无 Ollama，跳过可选自动训练）"))

    html = render_html(c)
    g7e, g7w = gate_g7(c, html)
    for w in g7w:
        print(f"[G7 提醒] {w}")
    if g7e:
        print(f"[G7 失败] {len(g7e)} 项不合格：", file=sys.stderr)
        for e in g7e[:15]:
            print(f"  {e}", file=sys.stderr)
        return 1
    print("[G7 通过] 继承完整 / 觉醒语料齐备 / 开箱即成熟 / 可对话 / 成长机制保留 / 无持久化")

    out = Path(a.out).expanduser().resolve() if a.out else Path("/workspace") / f"{c['name']}-升级觉醒"
    out.mkdir(parents=True, exist_ok=True)
    sk = out / "skill" / (getattr(a, "id", None) or f"upgraded-{seed % 100000000}")
    (sk / "references").mkdir(parents=True, exist_ok=True)

    sp = build_v6_system_prompt(c)
    files = {
        out / f"{c['name']}-对话程序.html": html,
        out / f"{c['name']}-人格Prompt.md": ("# " + c["name"] + " · 继承式人格 System Prompt\n\n"
                                            "> 完整继承原角色；编译期已自动觉醒。可直接粘贴到任意大模型前端。\n> "
                                            + bp.BOUNDARY + "\n\n```text\n" + sp + "\n```\n"),
        out / f"{c['name']}-觉醒训练报告.md": _training_report(c, seed),
        sk / "SKILL.md": _skill_md(c),
        sk / "references" / "persona-core.md": sp,
        sk / "references" / "awakening-record.md": _training_report(c, seed),
    }
    for p, content in files.items():
        p.write_text(content, encoding="utf-8")

    installed = None
    if a.install_skill:
        dst = bp.SKILLS_HOME / sk.name
        if dst.exists() and not a.force:
            print(f"[安装跳过] 已存在 {dst}，需 --force", file=sys.stderr)
        else:
            if dst.exists():
                shutil.rmtree(dst)
            shutil.copytree(sk, dst)
            installed = str(dst)
            print(f"[已安装] {dst}")

    manifest = {
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "pipeline": "character-awakening-pipeline",
        "pipeline_version": V6_VERSION,
        "mode": "inherit",
        "config": str(cp), "seed": seed,
        "source_character": c["name"],
        "source_work": (c.get("source") or {}).get("work", ""),
        "heritage": {k: (len(h.get(k) or []) if isinstance(h.get(k), list) else str(h.get(k))[:120])
                     for k in ("canon", "episodes", "relations", "voice_samples", "catchphrases", "scenes",
                               "inference_rules", "growth_vectors")},
        "awakening": {
            "trained_at_compile": True,
            "stage": aw["stage"],
            "fewshot": len(aw["fewshot"]), "situations": len(aw["situations"]),
            "monologues": len(aw["monologues"]), "memory": len(aw["memory"]),
            "auto_trained_by": aw.get("auto_trained_by", ""),
            "auto_trained_samples": aw.get("auto_trained_samples", 0),
        },
        "gates": {"config_check": "pass", "G7_inherit_awaken_mature_growth": "pass",
                  "html_single_file": "pass", "no_persistence": "pass"},
        "outputs": [str(p) for p in files], "installed_skill": installed,
        "note": "v6 完整继承原角色，编译期自动觉醒训练，产出即成熟可对话，并保留持续成长。",
    }
    (out / "build-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"\n=== 已觉醒的成熟角色 ===")
    print(f"原角色: {c['name']}（姓名、经历、关系、语言指纹完整继承，不再抹除）")
    print(f"引擎: 自动探测本地 Ollama → 兼容 API → 内置语料引擎（无需训练即可对话）")
    print(f"产出目录: {out}")
    for p in files:
        print(f"  ✓ {p.relative_to(out)}  ({p.stat().st_size} bytes)")
    print("  ✓ build-manifest.json")
    return 0


def _training_report(c, seed):
    aw, h = c["awakening"], c["heritage"]
    L = ["# " + c["name"] + " · 编译期自动觉醒训练报告", "",
         "> 觉醒在产出前由流水线自动完成，用户无需陪聊训练；角色开箱即成熟，并可继续成长。", "",
         "## 一、觉醒状态", "",
         "| 项 | 值 |", "| --- | --- |",
         "| 阶段 | 中心（成熟，第一人称自己的声音） |",
         "| 训练时机 | 编译期自动完成 |",
         "| few-shot 对白 | %d 组 |" % len(aw["fewshot"]),
         "| 情境-反应 | %d 组 |" % len(aw["situations"]),
         "| 心声库 | %d 条 |" % len(aw["monologues"]),
         "| 可检索原著记忆 | %d 条 |" % len(aw["memory"]),
         "| 本地模型额外训练 | %s |" % (aw.get("auto_trained_by", "未启用（本机无 Ollama）")),
         "| seed | %s |" % seed, "",
         "## 二、继承契约", "",
         "| 类别 | 条目数 |", "| --- | --- |"]
    for k, label in (("canon", "原著硬事实"), ("episodes", "关键经历"), ("relations", "关系网"),
                     ("voice_samples", "典型对白"), ("catchphrases", "口头禅及来由"),
                     ("scenes", "名场面"), ("inference_rules", "新情境推演规则"),
                     ("growth_vectors", "可成长方向")):
        L.append(f"| {label} | {len(h.get(k) or [])} |")
    L += ["", "## 三、成熟自我认知", "", str(aw["self_model"]), "",
          "## 四、对话引擎", "",
          "启动自动探测本机 Ollama；命中即用本地模型，以完整人格 Prompt + few-shot + 检索到的原著记忆 "
          "+ 最近对话 + 成长日志生成回复。也支持 OpenAI 兼容接口。两者皆无时回退内置语料引擎"
          "（检索重组，非固定台词表），仍以人物口吻对话。", "",
          "## 五、成长边界", "",
          "成长状态机沿用 v4：observe → gate(COMMIT/DEFER/IGNORE) → retrieve → reflect → 周期性人格锚重注入。"
          "仅作用于适应层；自称、称谓、取舍先后、口吻与学问等身份层不变。", "",
          "## 六、边界", "", bp.BOUNDARY, "", bp.COPYRIGHT]
    return "\n".join(L) + "\n"


def _skill_md(c):
    aw = c["awakening"]
    return ("---\nname: " + (c.get("id") or "upgraded-persona") + "\n"
            "description: " + c["name"] + " 的继承式成熟人格：完整继承原角色身份、经历、关系与语言指纹，"
            "编译期已完成觉醒训练，可直接对话并持续成长。\n"
            "version: 1.0.0\ndisplay_name: " + c["name"] + "（升级版）\n---\n\n"
            "# " + c["name"] + "（升级版）\n\n"
            "完整继承原角色的一切特点与风格，觉醒训练已在编译期自动完成，开箱即成熟。\n\n"
            "详见 `references/persona-core.md` 与 `references/awakening-record.md`。\n\n"
            "- 觉醒阶段：中心（成熟）\n- few-shot 对白：%d 组\n- 情境反应：%d 组\n"
            % (len(aw["fewshot"]), len(aw["situations"])))
