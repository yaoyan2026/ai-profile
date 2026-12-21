# -*- coding: utf-8 -*-
"""v8.5.3 自修复引擎回归：诊断项覆盖、修复能力、CRLF 自愈、端点可达。
用法：python src/test-selfheal.py （桥接可不运行；端点测试会自动跳过）"""
import importlib.util, os, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("bridge", os.path.join(ROOT, "网络桥接.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

pass_n = fail_n = 0
def ok(name, cond, extra=""):
    global pass_n, fail_n
    print(("  ✓ " if cond else "  ✗ ") + name + ((" — " + str(extra)) if extra else ""))
    if cond: pass_n += 1
    else: fail_n += 1

print("=== 1. 诊断结构完整 ===")
d = m.selfheal_diagnose()
ok("诊断返回 ok/healthy/items", isinstance(d.get("ok"), bool) and isinstance(d.get("items"), list))
keys = [x["key"] for x in d["items"]]
for k in ["bridge_stdout", "launcher", "desktop", "core_files", "html", "roster_data", "pulse_data", "ollama"]:
    ok("含诊断项 " + k, k in keys)
ok("每项含 name/ok/fixable/detail", all(all(f in x for f in ("name", "ok", "fixable", "detail")) for x in d["items"]))
ok("健康状态布尔化", isinstance(d.get("healthy"), bool))

print("\n=== 2. 关键项当前应为正常 ===")
by = {x["key"]: x for x in d["items"]}
ok("桥接日志免疫已启用", by["bridge_stdout"]["ok"], by["bridge_stdout"]["detail"])
ok("项目启动端 CRLF 正常", by["launcher"]["ok"], by["launcher"]["detail"])
ok("桌面启动端 CRLF 正常", by["desktop"]["ok"], by["desktop"]["detail"])
ok("核心文件齐全", by["core_files"]["ok"], by["core_files"]["detail"])
ok("主程序 HTML 存在且够大", by["html"]["ok"], by["html"]["detail"])

print("\n=== 3. CRLF 自愈能力（临时破坏项目 bat 后修复）===")
proj_bat = os.path.join(ROOT, "启动工作台.bat")
backup = open(proj_bat, "rb").read()
try:
    open(proj_bat, "wb").write(backup.replace(b"\r\n", b"\n"))
    dmg = m._bat_bytes_ok(proj_bat)
    ok("破坏后诊断判为异常", dmg[0] is False, dmg[1])
    r = m.selfheal_repair()
    fixed = m._bat_bytes_ok(proj_bat)
    ok("修复后 CRLF 恢复正常", fixed[0] is True, fixed[1])
    ok("修复动作含重建启动端", any("启动端" in a["name"] for a in r["actions"]),
       "；".join(a["name"] for a in r["actions"]))
finally:
    open(proj_bat, "wb").write(backup)  # 还原，避免影响真实文件

print("\n=== 4. 数据文件损坏 -> 从 .bak 恢复（隔离临时目录）===")
import json, shutil
tmpd = tempfile.mkdtemp(prefix="aw_heal_")
orig_roster, orig_pulse = m.ROSTER_FILE, m.PULSE_FILE
try:
    rp = os.path.join(tmpd, "roster.json")
    good = {"version": "8.4.0", "items": [{"id": "r1", "name": "测试角色"}]}
    with open(rp, "w", encoding="utf-8") as f: json.dump(good, f, ensure_ascii=False)
    shutil.copyfile(rp, rp + ".bak")
    m.ROSTER_FILE = rp
    # 校验辅助
    st, _ = m._json_file_state(rp)
    ok("完好档案判为 ok", st == "ok", st)
    # 破坏主文件（保留 .bak）
    with open(rp, "w", encoding="utf-8") as f: f.write("{ this is broken")
    st2, _ = m._json_file_state(rp)
    ok("损坏档案判为 corrupt", st2 == "corrupt", st2)
    # 诊断应标为可修复
    dd = m.selfheal_diagnose()
    roster_item = next((x for x in dd["items"] if x["key"] == "roster_data"), None)
    ok("损坏档案诊断 fixable", bool(roster_item and not roster_item["ok"] and roster_item["fixable"]))
    # 修复
    fixed, detail = m._restore_json_from_bak(rp)
    ok("从 .bak 恢复成功", fixed is True, detail)
    st3, _ = m._json_file_state(rp)
    ok("恢复后档案完整", st3 == "ok", st3)
    with open(rp, encoding="utf-8") as f: restored = json.load(f)
    ok("恢复内容正确", len(restored.get("items", [])) == 1 and restored["items"][0]["name"] == "测试角色")
    ok("损坏文件留 .corrupt 供排查", os.path.isfile(rp + ".corrupt"))
finally:
    m.ROSTER_FILE, m.PULSE_FILE = orig_roster, orig_pulse
    shutil.rmtree(tmpd, ignore_errors=True)

print("\n=== 5. 写盘节流（相同内容不重写）===")
tmpd2 = tempfile.mkdtemp(prefix="aw_throttle_")
orig_roster2 = m.ROSTER_FILE
try:
    rp = os.path.join(tmpd2, "roster.json")
    m.ROSTER_FILE = rp
    m._roster_write_sig["hash"] = None
    m._roster_write_sig["path"] = None
    store = {"version": "8.4.0", "items": [{"id": "x", "name": "节流测试"}]}
    r1 = m.store_save({"roster": dict(store)})
    ok("首次保存落盘", r1.get("ok") and not r1.get("skipped"), r1)
    mt1 = os.path.getmtime(rp)
    r2 = m.store_save({"roster": dict(store)})
    ok("相同内容二次保存被跳过", r2.get("ok") and r2.get("skipped") is True, r2)
    mt2 = os.path.getmtime(rp)
    ok("跳过时文件未重写", abs(mt2 - mt1) < 0.001)
    store2 = {"version": "8.4.0", "items": [{"id": "x", "name": "节流测试"}, {"id": "y", "name": "新角色"}]}
    r3 = m.store_save({"roster": store2})
    ok("内容变化后重新落盘", r3.get("ok") and not r3.get("skipped"), r3)
    with open(rp, encoding="utf-8") as f: saved = json.load(f)
    ok("变化内容正确写入", len(saved["items"]) == 2)
finally:
    m.ROSTER_FILE = orig_roster2
    m._roster_write_sig["hash"] = None
    shutil.rmtree(tmpd2, ignore_errors=True)

print("\n=== 6. 代理健壮性（失效回环代理自动降级）===")
import urllib.request as _ur
_orig_getproxies = _ur.getproxies
try:
    _ur.getproxies = lambda: {"http": "http://127.0.0.1:59999", "https": "http://127.0.0.1:59999"}
    ok("失效回环代理被判为不可用", m._proxy_alive() is False)
    _ur.getproxies = lambda: {}
    ok("无代理时判定为可用（直连）", m._proxy_alive() is True)
finally:
    _ur.getproxies = _orig_getproxies
ok("无代理 opener 已构建", m._no_proxy_opener is not None)

print("\n=== 7. 端点可达（桥接运行时）===")
import urllib.request, json
try:
    req = urllib.request.Request("http://127.0.0.1:8791/api/selfheal", method="GET")
    with urllib.request.urlopen(req, timeout=5) as resp:
        j = json.loads(resp.read().decode("utf-8"))
    ok("/api/selfheal 返回诊断", isinstance(j.get("items"), list), "items=" + str(len(j.get("items", []))))
except Exception as ex:
    print("  ⚠ 桥接未运行，端点测试跳过（" + str(ex)[:50] + "）")

print("\n=== 8. SD WebUI 自动拉起与启动端对齐 ===")
import inspect
ok("桥接默认 SD 后端为 cpu（稳定）", str(getattr(m, "SD_BACKEND", "")).lower() == "cpu")
_src_sd = inspect.getsource(m.sd_ensure_running)
ok("自动拉起映射 CPU torch 参数", "--use-cpu-torch" in _src_sd)
ok("自动拉起清除失效代理", all(k in _src_sd for k in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY")))
ok("自动拉起设置 HF 镜像兜底", "hf-mirror.com" in _src_sd)
ok("自动拉起不再带 --autolaunch", "--autolaunch" not in _src_sd)

print("\n结果: " + ("✅ 自修复引擎回归全部通过" if fail_n == 0 else "❌ %d 项失败" % fail_n)
      + "（%d/%d）" % (pass_n, pass_n + fail_n))
sys.exit(0 if fail_n == 0 else 1)
