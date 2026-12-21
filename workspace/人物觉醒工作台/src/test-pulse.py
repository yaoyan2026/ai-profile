# -*- coding: utf-8 -*-
"""v8.4 桥接常驻逻辑自检：档案落盘/读取、自主进化事件追加、阶段推进、模型挑选排除大模型。"""
import importlib.util, json, os, shutil, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
BRIDGE = os.path.join(os.path.dirname(HERE), "网络桥接.py")
spec = importlib.util.spec_from_file_location("bridge", BRIDGE)
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

fail = 0
def ok(c, msg):
    global fail
    print(("  OK   " if c else "  FAIL ") + msg)
    if not c:
        fail += 1

tmp = tempfile.mkdtemp(prefix="aw_pulse_")
m.DATA_DIR = tmp
m.ROSTER_FILE = os.path.join(tmp, "roster.json")
m.PULSE_FILE = os.path.join(tmp, "pulse.json")
m.PULSE_LOG_FILE = os.path.join(tmp, "pulse.log")
m._pulse_cfg = None

print("=== 1. 档案落盘 / 读取 ===")
r = m.store_load()
ok(r["ok"] and r["roster"] is None and not r["exists"], "首次无档案时返回空而不报错")

item = {
    "id": "t1", "name": "沈砚",
    "shell": {"era": "民国", "world": "旧城", "role": "账房"},
    "core": {"cornerstone": "账要清", "priorities": ["先守住「分寸」，再谈别的"], "speech": "短句", "negative": ["赖账"]},
    "newlife": {"stage": "初醒", "events": [
        {"id": "e1", "at": "2026-12-21 01:00:00", "kind": "awaken", "impact": 3,
         "title": "醒过来", "detail": "x", "source": "觉醒"}],
        "stats": {"total": 1, "by_kind": {"awaken": 1}, "heavy": 1}, "milestones": []},
    "stats": {"uses": 0},
}
s = m.store_save({"roster": {"version": "8.4.0", "items": [item]}})
ok(s["ok"] and s["count"] == 1 and os.path.isfile(m.ROSTER_FILE), "保存写入 data/roster.json")
loaded = m.store_load()
ok(loaded["exists"] and loaded["roster"]["items"][0]["name"] == "沈砚", "读取回来内容一致")
bad = m.store_save({"roster": {"items": "not-a-list"}})
ok(not bad["ok"], "结构非法时拒绝写入")
big = {"roster": {"items": [{"id": str(i), "name": "x"} for i in range(501)]}}
ok(not m.store_save(big)["ok"], "超过 500 个角色拒绝写入")

print("=== 2. 自主进化事件与阶段推进 ===")
live = m.store_load()["roster"]["items"][0]
ev = m._auto_append(live, "欠与还都要说明白，我先记着。", "分寸", "2026-12-21 01:10:00")
ok(ev and ev["source"] == "自主进化" and ev["auto"] is True, "写入一条自主进化事件")
ok(ev["title"] == "独处 · 想到「分寸」", "标题带角色自己的价值关键词")
ok(live["newlife"]["stats"]["total"] == 2, "履历总件数 +1")
for i in range(10):
    m._auto_append(live, "第%d念" % i, "分寸", "2026-12-21 01:1%d:00" % i)
ok(m.store_save({"roster": {"items": [live]}})["ok"], "追加后重新落盘")
turns = [e for e in live["newlife"]["events"] if e["kind"] == "turn"]
ok(live["newlife"]["stage"] in ("行事", "自成一格"), "追加足量日子后阶段推进（当前 %s）" % live["newlife"]["stage"])
ok(len(turns) >= 1 and live["newlife"]["stats"]["total"] == len(live["newlife"]["events"]), "推进时自动记转折且统计一致")
ok(m._role_keyword({**live, "newlife": {"events": []}}) == "分寸", "关键词取自优先级引号内容")
ok(m._clean_thought("「我想：欠与还都要说明白。\"") == "欠与还都要说明白。", "清理模型输出里的引号与『我想』")

print("=== 3. 守护配置与状态 ===")
cfg = m._pulse_config()
ok(cfg["enabled"] is True and cfg["interval_min"] == 45, "默认开启、45 分钟一轮")
st = m.pulse_config_post({"interval_min": 30})
ok(st["interval_min"] == 30, "间隔可调（5~1440 分钟）")
st = m.pulse_config_post({"interval_min": 1})
ok(st["interval_min"] == 5, "低于下限自动夹到 5 分钟")
st = m.pulse_config_post({"enabled": False})
ok(st["enabled"] is False, "可暂停")
ok(os.path.isfile(m.PULSE_FILE), "配置写入 pulse.json")
st = m.pulse_status()
ok(st["roles"] == 1 and st["auto_total"] == 11, "状态统计角色数与自主记录条数（%d 条）" % st["auto_total"])
ok(len(st["last_auto"]) == 11 and st["last_auto"][-1]["role"] == "沈砚", "last_auto 汇总最近自主记录")
sys_t, user_t = m._pulse_prompt(live)
ok("你是沈砚" in sys_t and "不提任何原著书名" in sys_t and "信条" in sys_t, "自省提示词含人设与去标识化约束")
ok(60 <= len(user_t) <= 140, "自省要求为短句独白")

print("=== 4. 模型挑选（排除 35B/56B 大模型） ===")
orig_status = m.ollama_status
def fake_status():
    return {"ok": True, "models": [
        {"name": "qwen4:35b-a3b-uncensored", "size": 36 * 1024 ** 3, "params": "35B"},
        {"name": "big:56b", "size": 30 * 1024 ** 3, "params": "56B"},
        {"name": "qwen3.8-9b-abliterated", "size": 5600000000, "params": "9.5B"},
        {"name": "tiny:3b", "size": 2000000000, "params": "3B"},
    ]}
m.ollama_status = fake_status
mdl, err = m._pulse_pick_model()
ok(mdl == "qwen3.8-9b-abliterated" and err == "", "优先选 9B 轻量模型并避开 35B/56B（选中 %s）" % mdl)
m.ollama_status = lambda: {"ok": False, "note": "mock offline"}
m._pulse_cfg = None
mdl2, err2 = m._pulse_pick_model()
ok(mdl2 == "" and len(err2) > 0, "Ollama 离线时给出明确提示而不崩溃（%s）" % err2)
m.ollama_status = orig_status

shutil.rmtree(tmp, ignore_errors=True)
print("\n结果: " + ("✅ v8.4 桥接常驻逻辑全部通过" if not fail else "❌ %d 项失败" % fail))
sys.exit(1 if fail else 0)
