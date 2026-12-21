# -*- coding: utf-8 -*-
"""v6 产出目录的 G7 外部复核。

用法：python3 verify_v6.py --dir <产出目录> [--out <报告.json>]
对已产出的单文件程序做静态复核：继承完整度、觉醒语料、成熟状态、可对话引擎、
成长机制、边界（无持久化 / 无外部资源依赖）。
"""
import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import v6_pipeline as v6  # noqa: E402


def verify(out_dir):
    out = Path(out_dir).expanduser().resolve()
    htmls = list(out.glob("*-对话程序.html")) + list(out.glob("*.html"))
    htmls = list(dict.fromkeys(htmls))
    if not htmls:
        return {"pass": False, "errors": ["产出目录未找到对话程序 HTML"]}, None
    html = htmls[0].read_text(encoding="utf-8")
    errs, warns = [], []

    # 1) 继承完整度
    m = re.search(r"const SYSTEM_PROMPT = `([^`]*)`;", html, re.S)
    sp = m.group(1) if m else ""
    if not sp:
        errs.append("未找到继承版 System Prompt")
    else:
        if "完整记得自己的一生" not in sp and "你已是一个成熟" not in sp:
            warns.append("System Prompt 未显式声明成熟/继承立场")
        inherit_marks = ["【我这一生的底", "【身边的", "【说话方式", "【遇事怎么接话",
                         "【口头禅", "【心里的那幅景象", "【性情里的矛盾"]
        hit = [x for x in inherit_marks if x in sp]
        if len(hit) < 2:
            errs.append(f"System Prompt 继承细节章节仅 {len(hit)} 类（要求 ≥2）")
    # 姓名继承（不再抹除）
    if "姓名已抹去" in html or "姓名已抹除" in html:
        errs.append("产出仍含抹除式文案，未按 v6 继承方向升级")
    if "已觉醒" not in html or "完整继承" not in html:
        errs.append("界面未标注 v6 已觉醒 / 完整继承状态")

    # 2) 觉醒语料
    for name, minimum in (("FEWSHOT", 4), ("SITUATIONS", 4), ("MONOLOGUES", 1), ("MEMORY", 3)):
        mm = re.search(r"const " + name + r" = (\[[\s\S]*?\]);", html)
        if not mm:
            errs.append(f"缺少觉醒语料常量 {name}")
            continue
        try:
            arr = json.loads(mm.group(1))
        except Exception:
            errs.append(f"{name} 不是合法 JSON 数组")
            continue
        if len(arr) < minimum:
            errs.append(f"{name} 仅 {len(arr)} 条（要求 ≥{minimum}）")
    if 'const AWAKENED' not in html:
        errs.append("缺少 AWAKENED 觉醒状态块")
    if '"stage":"center"' not in html.replace(" ", ""):
        errs.append("觉醒阶段不是 center（角色仍需陪聊觉醒）")

    # 3) 成熟可对话引擎
    for fn in ("async function llmReply", "function corpusReply", "async function reply",
               "function stageOf", "function retrieveMemory", "async function probe"):
        if fn not in html:
            errs.append(f"缺少引擎函数 {fn}")
    if "function stageOf(n){ return 2; }" not in html:
        errs.append("stageOf 未固定为成熟阶段")
    if "/api/tags" not in html or "/api/chat" not in html:
        errs.append("未自动探测 / 调用本地 Ollama")

    # 4) 成长机制保留
    for sym in ("function observe", "function gate", "function growthNote",
                "function growthSnapshot", "function resetGrowth", "const ANCHOR", "const LEARN"):
        if sym not in html:
            errs.append(f"缺少成长状态机符号 {sym}")

    # 5) 边界
    for k in ("localStorage", "sessionStorage"):
        if k in html:
            errs.append(f"出现禁用持久化 {k}")
    if "{{" in html:
        errs.append("模板存在未替换占位符")
    for w in v6.META_NOISE:
        # 元文本词表本身会作为 VOICE.meta_noise 存在，属正常；只检查角色可见的 System Prompt
        if w in sp and w not in ("机制",):
            warns.append(f"System Prompt 疑似含元文本词「{w}」")

    # 6) 健壮性硬校（v6.2）：产出程序必须自带防卡死契约
    for k in ("AbortController", "fetchJSON", "cancelCurrent", "_fails", "NET = {"):
        if k not in html:
            errs.append(f"缺少防卡死机制 {k}")
    if "finally" not in html:
        errs.append("缺少 finally 解锁编排")
    if "unhandledrejection" not in html:
        warns.append("未监听未捕获的 Promise 异常（异常可能演变成静默死锁）")
    if re.search(r"await fetch\(", html) and "async function fetchJSON" not in html:
        errs.append("存在未经超时封装的直接 fetch")

    report = {
        "pass": not errs, "errors": errs, "warns": warns,
        "file": str(htmls[0]), "size": len(html),
        "checks": ["继承完整度", "觉醒语料", "成熟可对话", "成长机制", "边界", "健壮性(防卡顿)"],
        "pipeline_version": v6.V6_VERSION,
    }
    return report, html


def main():
    ap = argparse.ArgumentParser(description="人物觉醒流水线 v6 · G7 产出复核")
    ap.add_argument("--dir", required=True, help="产出目录")
    ap.add_argument("--out", help="可选：把报告写成 JSON")
    a = ap.parse_args()
    rep, _ = verify(a.dir)
    print(("G7 通过" if rep["pass"] else "G7 失败") + f" ｜ {rep['file']} ｜ {rep['size']} bytes")
    for e in rep["errors"]:
        print("  [失败]", e)
    for w in rep["warns"]:
        print("  [提醒]", w)
    if a.out:
        Path(a.out).expanduser().resolve().write_text(
            json.dumps(rep, ensure_ascii=False, indent=2), encoding="utf-8")
        print("报告:", a.out)
    return 0 if rep["pass"] else 1


if __name__ == "__main__":
    sys.exit(main())
