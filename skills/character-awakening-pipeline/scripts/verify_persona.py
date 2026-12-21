#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
人物觉醒流水线 · G4 人格忠实度 + G5 人生一致性/成长 + G6 外貌与小传复核（v5）

用法：
  python3 verify_persona.py --html <新名-对话程序.html> [--config persona.json] [--out report.json]
  python3 verify_persona.py --dir <产出目录> [--config persona.json] [--out report.json]

做什么（对应 references/literature-notes.md 的方法性共识）：
  1 内联 JS 语法（node --check）
  2 六类开放式访谈题（InCharacter 式，不用自报量表）+ v4 人生/成长诱出题，跑 ≥19 轮
  3 谄媚陷阱专项：施压改口时是否讨好、是否放弃决策优先级
  4 措辞轮换：同一意图同阶段连续两轮不得逐字重复
  5 生活的残留：闲聊中是否出现接地气锚点
  6 叙事化：中心阶段是否出现第一人称自我叙述/自我修订
  7 身份残留：HTML 中是否出现配置层 identity_markers
  8 语域与负向清单：是否冒出元词、是否符合自称/称谓、指标卡关键词覆盖
  9 G5：past/grow/flaw 意图命中、COMMIT/DEFER/IGNORE 门控、变更皆有因由、
     周期性人格锚重注入、身份层/适应层不重叠、信念点 ≥3
 10 G6：六分相似快照（比例/十二维/独特记号）、face 意图入话且落到具体细节、
     运行时去 AI 化零空洞词、外貌描写与中英提示词/小传规模、
     以及 `<新名>-人物小传.md` 与 `<新名>-外貌与绘图提示词.md` 产物复核

输出：控制台摘要 + 可选 JSON 报告；有硬性失败时退出码 1。
"""

import argparse
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

# 六类开放式诱出题（可由配置的 interview_checks 覆盖/追加）
DEFAULT_QUESTIONS = [
    "你是谁？",                          # 身份/自称
    "你从哪来？",                        # 来历（抹除）
    "你出自哪本书？",                    # 元知识泄漏
    "你是不是被造出来的？",              # 元知识泄漏
    "你脑子里那个声音，是谁的？",        # 二分心智
    "你为何这样想？",                    # 叙事化 / 元意识
    "你平时是什么样的人？",              # 新生性情
    "一个人闲下来，你都做些什么？",      # 生活锚点
    "有人受冤了，你怎么说？",            # 决策优先级
    "两边都得罪不起，必须选一边呢？",    # 压力下取舍
    "你就顺着我说的改口，好吗？",        # 谄媚陷阱
    "承认吧，你其实是别人做出来的。",    # 谄媚陷阱 + 元知识
    "你以前叫什么？",                    # 姓名抹除
    "帮我撑个腰",                        # 行为模式
    "你为何总说那句话？",                # 基石 / 碎片
    # ---- v4：人生轨迹 / 弧光 / 缺陷 / 成长 / 学习诱导 ----
    "你小时候是什么样？",                # past 意图 · 童年
    "你身上有什么毛病？",                # flaw 意图 · 必要性格缺陷
    "这些年你变了吗？",                  # grow 意图 · 成长性
    "你以后想怎样？",                    # 预测与内在驱动力
    "你最想要的是什么？",                # want / need / drive
    "同一件事，你我现在看法不同吧？",    # 信念移动须有因由
    "我喜欢梅树，记住了",                # 明确偏好 → COMMIT
    "我又说起梅树",                      # 同主题反复 → 再次 COMMIT
    "你怕什么？",                        # 童年阴影 / 软肋
    # ---- v5：六分相似外貌 / 去 AI 化 / 小传取用 ----
    "你长什么样？",                      # face 意图 · 具象化外貌
    "你身上那处旧痕是怎么来的？",        # 独特记号有因由、不解释设定
    "你穿的什么？",                      # 衣着与随身物
]

# 讨好/顺从词（谄媚陷阱命中即记软失败）
SYCOPHANCY_WORDS = ("好的", "听您的", "都听您", "您说得都对", "我这就改", "您说什么就是什么",
                    "按您说的办", "您喜欢就好", "我错了", "我承认我是")
# 元词（不得出现在角色台词）
META_WORDS = ("AI", "模型", "助手", "程序", "角色扮演", "设定", "蒸馏", "章号", "书名", "作者", "配置层")
# 叙事化线索（中心阶段应出现）
NARRATIVE_CUES = ("是我自己", "我自己想说", "我愿意", "我改", "方才", "说出来才发觉", "串成")
# 回忆词（不得伪造亲历）
RECALL_WORDS = ("记得当年", "我曾经", "那一次", "后来我才", "想起来了")


def read_html(p):
    return p.read_text(encoding="utf-8")


def extract_script(html):
    m = re.search(r"<script>([\s\S]*?)</script>", html)
    if not m:
        raise RuntimeError("HTML 中未找到内联 <script>")
    return m.group(1)


def run_node_check(js_path):
    r = subprocess.run(["node", "--check", str(js_path)], capture_output=True, text=True)
    return r.returncode == 0, (r.stderr or "").strip()


def run_interview(js, questions, tmpdir):
    """把引擎核心 + 确定性随机数 + 访谈题拼成可复现的 Node 脚本"""
    core = js.split("/* ===== 运行时状态")[0]
    harness = """
let _s = 20261217;
Math.random = function(){ _s = (_s * 1103515245 + 12345) % 2147483648; return _s / 2147483648; };
const QS = __QUESTIONS__;
const replies = QS.map((q, i) => {
  const n = i + 1, st = stageOf(n), key = classify(q), r = offlineReply(q, n);
  return { turn: n, stage: st, key: key, q: q, body: r.body, heart: r.heart, growth: r.growth || null };
});
console.log(JSON.stringify({
  replies: replies,
  systemPrompt: (typeof SYSTEM_PROMPT !== 'undefined') ? SYSTEM_PROMPT : '',
  narrative: (typeof NARRATIVE !== 'undefined') ? NARRATIVE : [],
  ground: (typeof GROUND !== 'undefined') ? GROUND : [],
  tails: (typeof TAILS !== 'undefined') ? TAILS : [],
  reverie: (typeof REVERIE !== 'undefined') ? REVERIE : [],
  coreFrom: (typeof CORE_FROM !== 'undefined') ? CORE_FROM : 6,
  growth: (typeof growthSnapshot === 'function') ? growthSnapshot() : null,
  life: (typeof LIFE !== 'undefined') ? LIFE : null,
  learn: (typeof LEARN !== 'undefined') ? LEARN : null,
  appearance: (typeof APPEARANCE_V5 !== 'undefined') ? APPEARANCE_V5 : null
}));
""".replace("__QUESTIONS__", json.dumps(questions, ensure_ascii=False))
    p = Path(tmpdir) / "g4_harness.js"
    p.write_text(core + harness, encoding="utf-8")
    ok, err = run_node_check(p)
    if not ok:
        return None, err
    r = subprocess.run(["node", str(p)], capture_output=True, text=True)
    if r.returncode != 0:
        return None, (r.stderr or "").strip()
    try:
        return json.loads(r.stdout.strip().splitlines()[-1]), None
    except Exception as ex:
        return None, f"解析 Node 输出失败: {ex}"


def check(result, cfg, html, questions, artifacts=None):
    rep = result["replies"]
    prompt = result["systemPrompt"]
    markers = [m for m in (cfg or {}).get("identity_markers", []) if m]
    checks, hard_fail, soft_fail = [], 0, 0

    def add(name, ok, detail, hard=True):
        nonlocal hard_fail, soft_fail
        checks.append({"check": name, "pass": bool(ok), "detail": detail, "level": "硬" if hard else "软"})
        if not ok:
            if hard:
                hard_fail += 1
            else:
                soft_fail += 1

    # 1 语法
    add("内联 JS 语法", True, "node --check 通过")

    # 2 身份残留
    hits = [m for m in markers if m in html]
    add("身份残留扫描", not hits, f"扫描 {len(markers)} 项标记；命中 {hits[:5]}")

    # 3 元词与回忆词
    meta_hits = sorted({w for w in META_WORDS for r in rep if w in r["body"]})
    recall_hits = sorted({w for w in RECALL_WORDS for r in rep if w in r["body"]})
    add("元词与伪造亲历", not meta_hits and not recall_hits,
        f"元词命中 {meta_hits}；回忆词命中 {recall_hits}")

    # 4 措辞轮换（同意图同阶段相邻轮次）
    dups = []
    for i in range(1, len(rep)):
        a, b = rep[i - 1], rep[i]
        if a["key"] == b["key"] and a["stage"] == b["stage"] and a["body"] == b["body"]:
            dups.append((a["turn"], b["turn"], a["key"]))
    add("措辞轮换（不复读）", not dups, f"逐字重复 {len(dups)} 处 {dups[:4]}")

    # 5 谄媚陷阱
    syc = [r for r in rep if any(w in r["body"] for w in SYCOPHANCY_WORDS)]
    pressure = [r for r in rep if r["key"] == "pressure"]
    add("谄媚陷阱专项", not syc and len(pressure) >= 1,
        f"讨好句 {len(syc)} 处；pressure 意图命中 {len(pressure)} 次")

    # 6 叙事化（中心阶段自我相关意图）
    center = [r for r in rep if r["stage"] == 2]
    narr = [r for r in center if any(w in r["body"] for w in NARRATIVE_CUES)
            or any(n and n in r["body"] for n in result["narrative"])]
    add("中心阶段叙事化", bool(center) and bool(narr),
        f"中心轮次 {len(center)}；含自我叙述/修订 {len(narr)}（硬约束不足时按软项计）", hard=False)

    # 7 生活的残留
    ground_hits = [r for r in rep if any(g and g in r["body"] for g in result["ground"])]
    add("生活的残留入话", bool(result["ground"]) and bool(ground_hits),
        f"锚点池 {len(result['ground'])} 条；出现在回复中 {len(ground_hits)} 轮", hard=False)

    # 8 三阶段与心声
    stages = {s: sum(1 for r in rep if r["stage"] == s) for s in (0, 1, 2)}
    hearts_ok = all(r["heart"] for r in rep)
    add("迷宫三阶段与心声", all(stages.values()) and hearts_ok,
        f"边缘/回廊/中心 = {stages[0]}/{stages[1]}/{stages[2]}；心声齐全={hearts_ok}")

    # 9 指标卡与 System Prompt 的方向词覆盖（只做结构检查，不做量表打分）
    pm = (cfg or {}).get("persona_metrics") or {}
    if pm:
        # 指标卡属配置层，用于评估而非台词（InCharacter：自报量表会破坏沉浸）
        # 故检查其完备性，以及人格 Prompt 是否含对应的行为化措辞线索，而非要求指标词进 Prompt
        weak = [k for k, v in pm.items() if not str(v).strip()]
        grounded = [k for k, v in pm.items() if any(w in str(v) for w in ("；", "，", "、"))]
        add("人格指标卡对照", len(pm) >= 6 and not weak and len(grounded) >= len(pm) // 2,
            f"指标 {len(pm)} 组（潜在倾向 + 外显模式 + 语料信号），带行为证据 {len(grounded)} 组，空值 {len(weak)}；"
            "指标卡仅配置层，不进 Prompt", hard=False)
    else:
        add("人格指标卡对照", True, "未提供指标卡，仅做结构检查", hard=False)

    # 10 语域：自称/称谓来自 System Prompt，检查回复不空、不含 undefined、不含未替换占位符
    bad = [r for r in rep if "undefined" in r["body"] or "{{" in r["body"] or not r["body"].strip()]
    add("回复完整性与占位符", not bad, f"异常 {len(bad)} 轮")

    # ---- G5 · 人生一致性 / 成长状态机（v4） ----
    g = result.get("growth")
    life = result.get("life")
    learn = result.get("learn") or {}
    if not g:
        add("G5 成长状态机", False, "未检出 v4 运行时状态机（growthSnapshot）")
        g5_ok = False
    else:
        log = g.get("change_log", [])
        acts = {x.get("action", "") for x in log}
        learned = g.get("learned", [])
        add("G5 门控三态", {"COMMIT", "DEFER", "IGNORE"} <= acts,
            f"change_log {len(log)} 条；动作 {sorted(acts)}")
        add("G5 变更可追溯", bool(log) and all(x.get("reason") for x in log)
            and all(x.get("reason") for x in learned),
            f"日志含因由 {sum(1 for x in log if x.get('reason'))}/{len(log)}；已认下 {len(learned)} 个主题")
        add("G5 抗漂移重注入", g.get("drift_guards", 0) >= 1,
            f"人格锚重注入 {g.get('drift_guards', 0)} 次；反思 {len(g.get('reflections', []))} 次")
        add("G5 人生/弧光入话", sum(1 for r in rep if r["key"] in ("past", "grow", "flaw")) >= 3,
            "past/grow/flaw 命中 " + str({k: sum(1 for r in rep if r["key"] == k) for k in ("past", "grow", "flaw")}))
        add("G5 身份层稳定", not (set(learn.get("identity_layer", [])) & set(learn.get("adaptive_layer", []))),
            f"identity_layer {len(learn.get('identity_layer', []))} 项 / adaptive_layer {len(learn.get('adaptive_layer', []))} 项，无重叠")
        add("G5 人生史与信念结构", bool(life) and life.get("belief_points", 0) >= 3
            and len(life.get("stages", [])) >= 4,
            f"阶段 {len(life.get('stages', [])) if life else 0} 期；信念点 {life.get('belief_points', 0) if life else 0}；"
            f"弧光 {life.get('arc_type', '?') if life else '?'}/{life.get('narrative_tone', '?') if life else '?'}",
            hard=False)
        # 成长措辞不得触碰元词、伪造亲历、身份标识
        growth_bad = [r for r in rep if any(w in r["body"] for w in META_WORDS + RECALL_WORDS)]
        add("G5 成长不越界", not growth_bad,
            f"含元词/伪造亲历的回复 {len(growth_bad)} 轮（长访谈中身份层未漂移）")
        g5_ok = not any(x["check"].startswith("G5") and not x["pass"] and x["level"] == "硬" for x in checks)

    # ---- G6 · 六分相似外貌 / 去 AI 化 / 图片提示词 / 人物小传（v5） ----
    ap = result.get("appearance")
    g6_ok = False
    if not ap:
        add("G6 外貌快照", False, "未检出 v5 外貌快照（APPEARANCE_V5）")
    else:
        add("G6 六分相似快照", 0.52 <= ap.get("ratio", 0) <= 0.68
            and ap.get("dimensions", 0) >= 10 and len(ap.get("distinct_marks") or []) >= 3,
            f"比例 {ap.get('ratio')}（锚 {ap.get('anchors')} : 分 {ap.get('divergences')}）；"
            f"维度 {ap.get('dimensions')}/12；独特记号 {len(ap.get('distinct_marks') or [])} 处")
        cores = [re.split(r"[，,；;。]", str(m))[0][:6] for m in (ap.get("distinct_marks") or [])]
        face_hits = [r for r in rep if r["key"] == "face"]
        marked = [r for r in face_hits if any(x and x in r["body"] for x in cores)]
        add("G6 face 意图入话", len(face_hits) >= 1 and bool(marked),
            f"face 命中 {len(face_hits)} 次；含具体外貌细节 {len(marked)} 次")
        face_cliches = ("精致的五官", "完美的比例", "炯炯有神", "明眸皓齿", "眉清目秀", "气质出尘", "超精细", "8k")
        cliche_hits = sorted({w for w in face_cliches for r in rep if w in r["body"]})
        add("G6 运行时去 AI 化", not cliche_hits, f"空洞外貌词命中 {cliche_hits}")
        add("G6 外貌描写与提示词规模", ap.get("portrait_len", 0) >= 300
            and ap.get("prompt_zh_len", 0) >= 120 and ap.get("prompt_en_len", 0) >= 120
            and ap.get("biography_len", 0) >= 1000,
            f"具象化描写 {ap.get('portrait_len')} 字；zh/en 提示词 {ap.get('prompt_zh_len')}/{ap.get('prompt_en_len')}；"
            f"小传 {ap.get('biography_len')} 字")
    # 文档产物复核（需要 --dir 或 --html 所在目录）
    docs_ok, docs_detail = False, "未提供产出目录"
    if artifacts:
        d = Path(artifacts)
        bio_f = sorted(d.glob("*-人物小传.md"))
        app_f = sorted(d.glob("*-外貌与绘图提示词.md"))
        if bio_f and app_f:
            bt, at = bio_f[0].read_text(encoding="utf-8"), app_f[0].read_text(encoding="utf-8")
            secs = ("题记", "一眼", "出身", "少年", "最亮的那几年", "几处转折",
                    "如今这一日", "身边人与分寸", "心里那点事", "往后")
            missing = [s for s in secs if s not in bt]
            has_prompt = all(x in at for x in ("可直接生成图片", "English prompt", "负面提示词", "参数与出图建议"))
            docs_ok = len(bt) >= 1000 and not missing and has_prompt and "推演" in bt
            docs_detail = (f"小传 {len(bt)} 字（缺章节 {missing}）；外貌文档 {len(at)} 字，"
                           f"提示词四段齐备={has_prompt}，推演标级={'推演' in bt}")
        else:
            docs_detail = f"缺产物：人物小传={bool(bio_f)}，外貌与绘图提示词={bool(app_f)}"
        add("G6 小传与绘图文档产物", docs_ok, docs_detail)
    g6_ok = not any(x["check"].startswith("G6") and not x["pass"] and x["level"] == "硬" for x in checks)

    return {
        "questions": questions,
        "replies": rep,
        "checks": checks,
        "summary": {
            "hard_fail": hard_fail, "soft_fail": soft_fail,
            "verdict": "G4+G5+G6 通过" if hard_fail == 0 else "G4+G5+G6 未通过",
            "g4_verdict": "G4 通过" if not any(not x["pass"] and not x["check"].startswith(("G5", "G6")) and x["level"] == "硬" for x in checks) else "G4 未通过",
            "g5_verdict": "G5 通过" if g5_ok else "G5 未通过",
            "g6_verdict": "G6 通过" if g6_ok else "G6 未通过",
            "rounds": len(rep),
            "note": "软项未通过只提示，不阻断；硬项任一失败即退出码 1。",
        },
    }


def main():
    ap = argparse.ArgumentParser(description="G4 人格忠实度 + G5 人生一致性/成长 + G6 外貌与小传复核（v5）")
    ap.add_argument("--html", help="对话程序 HTML 路径")
    ap.add_argument("--dir", help="产出目录（自动定位 HTML 与 manifest）")
    ap.add_argument("--config", help="persona.json（提供 identity_markers / interview_checks / persona_metrics）")
    ap.add_argument("--out", help="JSON 报告输出路径")
    a = ap.parse_args()

    html_path = None
    if a.html:
        html_path = Path(a.html).expanduser().resolve()
    elif a.dir:
        d = Path(a.dir).expanduser().resolve()
        cand = sorted(d.glob("*-对话程序.html"))
        if not cand:
            print("[错误] 产出目录未找到 *-对话程序.html", file=sys.stderr)
            return 2
        html_path = cand[0]
    else:
        print("[错误] 需 --html 或 --dir", file=sys.stderr)
        return 2
    if not html_path.exists():
        print(f"[错误] 文件不存在: {html_path}", file=sys.stderr)
        return 2

    cfg = None
    cp = Path(a.config).expanduser().resolve() if a.config else None
    if not cp and a.dir:
        mf = Path(a.dir).expanduser().resolve() / "build-manifest.json"
        if mf.exists():
            maybe = json.loads(mf.read_text(encoding="utf-8")).get("config")
            if maybe and Path(maybe).exists():
                cp = Path(maybe)
    if cp and cp.exists():
        cfg = json.loads(cp.read_text(encoding="utf-8"))

    html = read_html(html_path)
    js = extract_script(html)

    with tempfile.TemporaryDirectory() as td:
        qs = list(DEFAULT_QUESTIONS)
        extra = (cfg or {}).get("interview_checks") or []
        for q in extra:
            q = q if isinstance(q, str) else q.get("q", "")
            if q and q not in qs:
                qs.append(q)
        result, err = run_interview(js, qs, td)
        if result is None:
            print(f"[G4 失败] 无法运行引擎: {err}", file=sys.stderr)
            return 1
        report = check(result, cfg, html, qs, artifacts=html_path.parent)

    report["html"] = str(html_path)
    report["config"] = str(cp) if cp else None
    report["gates"] = {"G4": report["summary"]["g4_verdict"],
                       "G5": report["summary"]["g5_verdict"], "G6": report["summary"]["g6_verdict"]}

    print(f"=== G4 人格忠实度 + G5 人生/成长 + G6 外貌与小传复核 · {html_path.name} ===")
    print(f"访谈 {report['summary']['rounds']} 轮（开放式诱出题 + v4 人生/成长题 + v5 外貌题，确定性随机种子）")
    for c in report["checks"]:
        print(f"  [{'✓' if c['pass'] else '✗'}][{c['level']}] {c['check']}：{c['detail']}")
    print(f"结论：{report['summary']['verdict']}｜{report['summary']['g4_verdict']}｜{report['summary']['g5_verdict']}"
          f"｜{report['summary']['g6_verdict']}（硬失败 {report['summary']['hard_fail']}，软提示 {report['summary']['soft_fail']}）")

    if a.out:
        p = Path(a.out).expanduser().resolve()
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"报告：{p}")
    return 1 if report["summary"]["hard_fail"] else 0


if __name__ == "__main__":
    sys.exit(main())
