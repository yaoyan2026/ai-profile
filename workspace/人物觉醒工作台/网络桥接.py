# -*- coding: utf-8 -*-
"""
人物觉醒工作台 v6.2 · 网络桥接（可选，零第三方依赖，Python 3.8+）

作用：
  1) 托管「人物觉醒工作台.html」，手机与台式机/笔记本在同一 WiFi 下用浏览器打开即可；
  2) /api/search          多引擎联网检索指定小说的 TXT，自动下载、识别编码、回填原著输入栏；
  3) /api/fetch           给定 TXT 直链，服务端下载并识别编码，绕开浏览器跨域；
  4) /api/llm             可选：转发 OpenAI 兼容请求（便于手机端使用在线引擎）；
  5) /api/ollama/status   探测本机 Ollama，返回版本与可用模型（含参数量/能力）；
  6) /api/ollama/chat     把「人格 System Prompt + few-shot + 会话历史」转发给本地大模型；
  7) /api/ollama/generate 单段生成，供工作台「自我训练」自动扩写角色语料；
  8) /api/kb/enrich     v6.9 按人物设定线索联网补全外部知识库（抓摘要 + 本地模型补充，带时间盒）。

启动： python3 网络桥接.py   （或双击「启动工作台.bat」）
原文只在本地浏览器内处理；小说文本与角色语料不经过第三方、不上传。
"""
import argparse, base64, html as htmlmod, io, ipaddress, json, os, re, socket, ssl, subprocess, sys, threading, time, urllib.parse, urllib.request, zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# Windows 下后台拉起 SD WebUI 时不弹黑框；非 Windows 平台该值为 0
_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0

def _resource_dir():
    """PyInstaller 打包后从 _MEIPASS 读内嵌资源；源码运行用脚本目录。"""
    meipass = getattr(sys, "_MEIPASS", None)
    return meipass if meipass else os.path.dirname(os.path.abspath(__file__))


ROOT = _resource_dir()
PAGE = os.path.join(ROOT, "人物觉醒工作台.html")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36"
CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE
MAX_BYTES = 24 * 1024 * 1024
TIMEOUT = 14
SEARCH_DEADLINE = 90   # 联网检索整体时间上限，避免多引擎串行下载把请求拖到几分钟

# 本机 Ollama；可用 OLLAMA_HOST 环境变量改端口/地址
OLLAMA_HOST = os.environ.get("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")
# v6.2：分层超时（旧版统一 300 秒，模型卡死时页面要等 5 分钟才恢复）
OLLAMA_TIMEOUT_CHAT = 180
OLLAMA_TIMEOUT_GENERATE = 120
OLLAMA_SLOTS = 2       # 同时转发给 Ollama 的生成请求上限，防止排队堆积拖垮整站
_ollama_sem = threading.BoundedSemaphore(OLLAMA_SLOTS)
_inflight_lock = threading.Lock()
_inflight = 0
# v6.4：连续训练生成之间强制留间隙，避免本机大模型长时间无间隔满载触发掉电保护
GEN_MIN_GAP = 0.35
_gen_gap_lock = threading.Lock()
_gen_last_start = 0.0

ENGINES = [
    ("Bing", lambda q: "https://www.bing.com/search?q=" + urllib.parse.quote(q) + "&count=30"),
    ("DuckDuckGo", lambda q: "https://html.duckduckgo.com/html/?q=" + urllib.parse.quote(q)),
    ("搜狗", lambda q: "https://www.sogou.com/web?query=" + urllib.parse.quote(q)),
    ("360", lambda q: "https://www.so.com/s?q=" + urllib.parse.quote(q)),
]


# v8.5.2：日志安全化。后台任务/守护方式启动时 stdout 管道可能已关闭，
# 此时 print(flush=True) 会抛 OSError [Errno 22] Invalid argument；此前它冒泡到
# 路由层统一 except，把「日志打印失败」误判成业务失败，导致所有会 log 的端点
# （知识库补全 / 对话 / 导入 / 搜索）全部返回错误。日志现在永不抛异常，并落盘兜底。
LOG_FILE = os.path.join(ROOT, "data", "bridge.log")
_log_lock = threading.Lock()


def _log_to_file(line):
    try:
        d = os.path.dirname(LOG_FILE)
        if d and not os.path.isdir(d):
            os.makedirs(d, exist_ok=True)
        with _log_lock:
            with open(LOG_FILE, "a", encoding="utf-8") as f:
                f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + line + "\n")
    except Exception:
        pass


def log(*a):
    line = "[桥接] " + " ".join(str(x) for x in a)
    try:
        print(line, flush=True)
    except Exception:
        pass  # stdout 不可写（后台管道关闭）时静默降级，绝不影响业务
    _log_to_file(line)


# ---------------------------------------------------------------- v8.5.4 一键自修复引擎（含数据文件自愈）
# 单一来源：前端「一键修复」按钮与桌面独立「一键修复.bat」都调用这里的逻辑。
# 覆盖今天两类真实故障：启动端 LF 换行（sed 破坏）、桥接 stdout 失效（端点误报失败）。
DESKTOP_BAT_CANDIDATES = [
    os.path.join(r"F:\Users\Admin\Desktop", "人物觉醒工作台 v8.5.bat"),
    os.path.join(os.path.expanduser("~"), "Desktop", "人物觉醒工作台 v8.5.bat"),
]


def _bat_bytes_ok(path):
    """bat 是否 UTF-8 无 BOM + 全 CRLF。返回 (ok, detail)。"""
    try:
        raw = open(path, "rb").read()
    except Exception as ex:
        return False, "读取失败：" + str(ex)[:60]
    if raw.startswith(b"\xef\xbb\xbf"):
        return False, "含 UTF-8 BOM"
    if b"\n" in raw.replace(b"\r\n", b""):
        return False, "含裸 LF 换行（cmd 会解析错位，导致启动失败）"
    return True, "UTF-8 无 BOM + CRLF，正常"


def _newest_src_mtime():
    try:
        sd = os.path.join(ROOT, "src")
        fs = [os.path.join(sd, f) for f in os.listdir(sd) if f.endswith(".js")]
        return max(os.path.getmtime(f) for f in fs) if fs else 0
    except Exception:
        return 0


def _json_file_state(path):
    """校验 JSON 数据文件完整性。返回 (state, detail)。
    state: 'ok' 正常 / 'missing' 不存在 / 'corrupt' 损坏 / 'empty' 结构无效。"""
    if not os.path.isfile(path):
        return "missing", "文件不存在"
    try:
        with io.open(path, "r", encoding="utf-8") as f:
            obj = json.load(f)
    except Exception as ex:
        return "corrupt", "JSON 解析失败：" + str(ex)[:70]
    if not isinstance(obj, dict):
        return "empty", "结构无效（非对象）"
    # 角色档案必须有 items 数组
    if os.path.basename(path).lower().startswith("roster") and not isinstance(obj.get("items"), list):
        return "empty", "缺少 items 数组"
    return "ok", "完整（%d 字节）" % os.path.getsize(path)


def _restore_json_from_bak(path):
    """数据文件损坏时从 .bak 恢复。返回 (ok, detail)。"""
    bak = path + ".bak"
    if not os.path.isfile(bak):
        return False, "无 .bak 备份可恢复"
    st, detail = _json_file_state(bak)
    if st != "ok":
        return False, "备份也不可用（" + detail + "）"
    try:
        # 先备份损坏文件，便于人工排查
        if os.path.isfile(path):
            try:
                os.replace(path, path + ".corrupt")
            except Exception:
                pass
        with io.open(bak, "r", encoding="utf-8") as f:
            obj = json.load(f)
        with _roster_write_lock:
            _safe_json_write(path, obj)
        return True, "已从 .bak 恢复"
    except Exception as ex:
        return False, "恢复失败：" + str(ex)[:100]


def selfheal_diagnose():
    """只读诊断：返回 {ok, healthy, items:[{key,name,ok,fixable,detail}]}。"""
    items = []
    def add(key, name, good, detail, fixable=False):
        items.append({"key": key, "name": name, "ok": bool(good), "fixable": bool(fixable), "detail": str(detail)})

    # 1) 桥接日志免疫（当前源码是否含 v8.5.2 修复标记）
    try:
        src = open(os.path.join(ROOT, "网络桥接.py"), encoding="utf-8").read()
        immune = "_safe_stdout" in src and "stdout 不可写" in src
    except Exception:
        immune = False
    add("bridge_stdout", "桥接日志免疫 stdout 失效", immune,
        "已修复（后台/守护启动不再误报端点失败）" if immune else "缺少日志保护：后台管道关闭会让端点误报失败", False)

    # 2) 项目启动端编码/换行
    proj_bat = os.path.join(ROOT, "启动工作台.bat")
    ok, detail = _bat_bytes_ok(proj_bat)
    add("launcher", "项目启动端（启动工作台.bat）", ok, detail, True)

    # 3) 桌面启动端编码 + 委托结构
    desk = next((p for p in DESKTOP_BAT_CANDIDATES if os.path.isfile(p)), None)
    if desk:
        ok, detail = _bat_bytes_ok(desk)
        try:
            dtext = open(desk, encoding="utf-8").read()
            delegate = ("call" in dtext.lower() and "启动工作台.bat" in dtext)
        except Exception:
            delegate = False
        add("desktop", "桌面启动端", ok and delegate,
            detail + ("；委托结构正常" if delegate else "；缺少对项目启动端的委托"), True)
    else:
        add("desktop", "桌面启动端", False, "未找到桌面启动端 bat（可自动重建）", True)

    # 4) 核心文件齐全
    need = ["网络桥接.py", "打包.py", "生成启动端.py", "人物觉醒工作台.html",
            os.path.join("src", "16-craft.js"), os.path.join("src", "17-fullrole.js")]
    miss = [f for f in need if not os.path.isfile(os.path.join(ROOT, f))]
    add("core_files", "核心文件齐全", not miss,
        "齐全" if not miss else "缺失：" + "、".join(miss), False)

    # 5) 主程序 HTML 产物
    html = os.path.join(ROOT, "人物觉醒工作台.html")
    if os.path.isfile(html):
        size = os.path.getsize(html)
        fresh = size > 200000 and os.path.getmtime(html) >= _newest_src_mtime() - 2
        add("html", "主程序 HTML 产物", fresh,
            "%d 字节%s" % (size, "" if fresh else "，源码比产物新，建议重新打包"), True)
    else:
        add("html", "主程序 HTML 产物", False, "文件不存在", True)

    # 6) 角色档案 roster.json（可修复：从 .bak 恢复）
    rst, rdetail = _json_file_state(ROSTER_FILE)
    add("roster_data", "角色档案 roster.json", rst == "ok",
        ("完整" if rst == "ok" else rdetail + "（可从 .bak 恢复）" if rst in ("corrupt", "empty")
         else "尚未创建（首次存入角色后生成）" if rst == "missing" else rdetail),
        rst in ("corrupt", "empty"))

    # 7) 守护配置 pulse.json（可修复：从 .bak 恢复）
    pst, pdetail = _json_file_state(PULSE_FILE)
    add("pulse_data", "守护配置 pulse.json", pst in ("ok", "missing"),
        ("完整" if pst == "ok" else "尚未创建（使用默认值）" if pst == "missing"
         else pdetail + "（可从 .bak 恢复）"), pst in ("corrupt", "empty"))

    # 8) 本机 Ollama（信息项，不算故障）
    st = ollama_status()
    add("ollama", "本机 Ollama", bool(st.get("ok")),
        ("已连接 v%s，%d 个模型" % (st.get("version"), len(st.get("models", [])))) if st.get("ok")
        else "未连接（本地模型功能暂不可用，联网补全不受影响）", False)

    healthy = all(x["ok"] for x in items if x["key"] != "ollama")
    return {"ok": healthy, "healthy": healthy, "items": items,
            "note": "全部正常" if healthy else "发现可修复或需关注的问题"}


def selfheal_repair():
    """执行自动修复：重建启动端、必要时重新打包 HTML。返回完整前后对比。"""
    before = selfheal_diagnose()
    actions = []
    py = sys.executable or "python"

    def run_script(name, label):
        path = os.path.join(ROOT, name)
        if not os.path.isfile(path):
            actions.append({"name": label, "ok": False, "detail": "找不到 " + name})
            return
        try:
            r = subprocess.run([py, name], cwd=ROOT, capture_output=True, timeout=90)
            out = (r.stdout or b"").decode("utf-8", "replace").strip()
            err = (r.stderr or b"").decode("utf-8", "replace").strip()
            actions.append({"name": label, "ok": (r.returncode == 0), "detail": (out or err)[:400]})
        except Exception as ex:
            actions.append({"name": label, "ok": False, "detail": str(ex)[:200]})

    bad_launcher = [x for x in before["items"] if x["key"] in ("launcher", "desktop") and not x["ok"]]
    if bad_launcher:
        run_script("生成启动端.py", "重建桌面与项目启动端")
    else:
        actions.append({"name": "启动端", "ok": True, "detail": "无需修复"})

    bad_html = [x for x in before["items"] if x["key"] == "html" and not x["ok"]]
    if bad_html:
        run_script("打包.py", "重新打包主程序 HTML")
    else:
        actions.append({"name": "主程序 HTML", "ok": True, "detail": "无需修复"})

    # 数据文件损坏 -> 从 .bak 恢复（角色档案是最高价值数据）
    for key, path, label in (("roster_data", ROSTER_FILE, "角色档案 roster.json"),
                             ("pulse_data", PULSE_FILE, "守护配置 pulse.json")):
        bad = [x for x in before["items"] if x["key"] == key and not x["ok"]]
        if bad:
            ok, detail = _restore_json_from_bak(path)
            actions.append({"name": label, "ok": ok, "detail": detail})
        else:
            actions.append({"name": label, "ok": True, "detail": "无需修复"})

    after = selfheal_diagnose()
    return {"ok": after["healthy"], "actions": actions, "before": before, "after": after,
            "note": "全部可修复项已处理" if after["healthy"] else "仍有项目未通过，请查看诊断详情"}


# ---------------------------------------------------------------- Ollama 通道
def ollama_call(path, payload=None, timeout=90):
    """转发到本机 Ollama；不经 http_get，避免 SSRF 规则误拦 127.0.0.1。"""
    url = OLLAMA_HOST + path
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data,
                                 headers={"Content-Type": "application/json"} if data else {},
                                 method="POST" if data is not None else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def ollama_status():
    try:
        ver = ollama_call("/api/version", timeout=5).get("version", "?")
        tags = ollama_call("/api/tags", timeout=10)
        models = []
        for m in tags.get("models", []):
            de = m.get("details") or {}
            models.append({
                "name": m.get("name") or m.get("model") or "",
                "size": m.get("size") or 0,
                "params": de.get("parameter_size", ""),
                "family": de.get("family", ""),
                "capabilities": m.get("capabilities") or [],
                "thinking": "thinking" in (m.get("capabilities") or []),
            })
        return {"ok": True, "version": ver, "host": OLLAMA_HOST, "models": models}
    except Exception as ex:
        return {"ok": False, "host": OLLAMA_HOST, "note": "无法连接本机 Ollama：" + str(ex)[:180],
                "models": []}


def _ollama_options(b):
    o = dict(b.get("options") or {})
    o.setdefault("temperature", 0.85)
    o.setdefault("num_predict", int(b.get("num_predict") or 320))
    return o


def ollama_chat(b):
    model = (b.get("model") or "").strip()
    if not model:
        return {"ok": False, "note": "缺 model"}
    msgs = []
    if b.get("system"):
        msgs.append({"role": "system", "content": b["system"]})
    for m in (b.get("messages") or []):
        if isinstance(m, dict) and m.get("role") in ("user", "assistant") and m.get("content"):
            msgs.append({"role": m["role"], "content": str(m["content"])})
    if not msgs or msgs[-1]["role"] != "user":
        return {"ok": False, "note": "messages 为空或末条不是用户消息"}
    payload = {"model": model, "stream": False, "think": False,
               "messages": msgs, "options": _ollama_options(b)}
    r = ollama_call("/api/chat", payload, timeout=OLLAMA_TIMEOUT_CHAT)
    content = ((r.get("message") or {}).get("content") or "").strip()
    if not content:
        return {"ok": False, "note": "模型返回空内容（可尝试关闭 thinking 或换模型）", "raw": r}
    return {"ok": True, "content": content, "model": r.get("model", model),
            "eval_count": r.get("eval_count", 0),
            "seconds": round(r.get("total_duration", 0) / 1e9, 1)}


def ollama_generate(b):
    # v6.4 服务端削峰：两次训练生成至少间隔 GEN_MIN_GAP，给 GPU/CPU 降温窗口
    global _gen_last_start
    with _gen_gap_lock:
        wait = GEN_MIN_GAP - (time.time() - _gen_last_start)
        if wait > 0:
            time.sleep(wait)
        _gen_last_start = time.time()
    model = (b.get("model") or "").strip()
    prompt = (b.get("prompt") or "").strip()
    if not model or not prompt:
        return {"ok": False, "note": "缺 model 或 prompt"}
    payload = {"model": model, "stream": False, "think": False,
               "prompt": prompt, "options": _ollama_options(b)}
    if b.get("system"):
        payload["system"] = b["system"]
    r = ollama_call("/api/generate", payload, timeout=OLLAMA_TIMEOUT_GENERATE)
    content = (r.get("response") or "").strip()
    return {"ok": bool(content), "content": content, "model": r.get("model", model),
            "eval_count": r.get("eval_count", 0),
            "seconds": round(r.get("total_duration", 0) / 1e9, 1),
            "note": "" if content else "模型返回空内容"}


def ollama_guard(fn, b):
    """并发闸门：Ollama 自己会串行排队，若前端重复点击/训练与对话并发，
    无上限的转发会让后面所有请求（含 /api/ping 与首页）一起变慢。
    超限不排队等待，直接快速回绝，由前端降级到离线引擎。"""
    global _inflight
    if not _ollama_sem.acquire(timeout=6):
        return {"ok": False, "note": "本地模型正忙（并发上限 %d，当前 %d），已跳过本次请求；稍后重试或先停止自我训练"
                % (OLLAMA_SLOTS, _inflight)}
    with _inflight_lock:
        _inflight += 1
    try:
        return fn(b)
    finally:
        with _inflight_lock:
            _inflight -= 1
        _ollama_sem.release()


def inflight():
    with _inflight_lock:
        return _inflight


# ---------------------------------------------------------------- v6.5 知识库导入
def _decode_text(raw):
    for enc in ("utf-8-sig", "gb18030", "big5", "utf-16"):
        try:
            s = raw.decode(enc)
            if s.count("\ufffd") < 5:
                return s
        except Exception:
            pass
    return raw.decode("utf-8", "replace")


def _html_to_text(s):
    s = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", s)
    s = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</h[1-6]>|</li>", "\n", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    s = htmlmod.unescape(s)
    s = re.sub(r"[ \t\u3000]+", " ", s)
    return re.sub(r"\n{3,}", "\n\n", s).strip()


def kb_import(b):
    """电子书/文字资料 → 纯文本。支持 TXT/MD/CSV/JSON、EPUB、DOCX，全部只用标准库。"""
    try:
        raw = base64.b64decode(b.get("b64") or "")
    except Exception:
        return {"ok": False, "note": "文件编码不是合法 base64"}
    if not raw or len(raw) > 24 * 1024 * 1024:
        return {"ok": False, "note": "文件为空或超过 24MB，请先拆分"}
    name = str(b.get("name") or "资料")
    low = name.lower()
    if raw[:2] == b"PK" or low.endswith((".epub", ".docx")):
        try:
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                names = z.namelist()
                if low.endswith(".docx") or "word/document.xml" in names:
                    xml = z.read("word/document.xml").decode("utf-8", "replace")
                    xml = re.sub(r"(?i)</w:p>", "\n", xml)
                    text = _html_to_text(xml)
                else:
                    fs = sorted(n for n in names if re.search(r"(?i)\.(x?html?|htm)$", n))
                    text = "\n\n".join(_html_to_text(z.read(n).decode("utf-8", "replace")) for n in fs[:400])
        except Exception as ex:
            return {"ok": False, "note": "电子书解析失败：" + str(ex)[:160]}
    else:
        text = _decode_text(raw)
    text = text[:2000000]
    if len(text.strip()) < 20:
        return {"ok": False, "note": "没读到有效文字（可能是扫描版 PDF 或纯图片）"}
    return {"ok": True, "title": re.sub(r"\.[^.]+$", "", name), "text": text, "chars": len(text)}


# ---------------------------------------------------------------- v6.5 人物图片生成
IMAGE_TIMEOUT = 120

# ---------------------------------------------------------------- v8.1 本地 SD WebUI 自动拉起
# 出图报 WinError 10061（连接被拒）的根因是 SD WebUI 没在跑。这里负责「按需自动启动 + 等待就绪」，
# 免去用户手动开 SD 的步骤。找不到 SD 时仍给出清晰的安装指引，而不是抛底层异常。
SD_DIR = os.environ.get("SD_WEBUI_DIR", r"F:\AI\sd-webui")
SD_PORT = int(os.environ.get("SD_WEBUI_PORT", "7860"))
SD_BACKEND = os.environ.get("SD_WEBUI_BACKEND", "cpu")   # cpu(稳定默认) | zluda | directml | rocm
SD_START_TIMEOUT = int(os.environ.get("SD_START_TIMEOUT", "420"))
_sd_proc = None
_sd_lock = threading.Lock()


def _sd_alive(port=None, timeout=3):
    """SD WebUI 的 /sdapi/v1/sd-models 是否可访问。"""
    port = port or SD_PORT
    try:
        with urllib.request.urlopen("http://127.0.0.1:%d/sdapi/v1/sd-models" % port,
                                     timeout=timeout, context=CTX) as r:
            return r.status == 200
    except Exception:
        return False


def _sd_local(base):
    """判断出图地址是否指向本机 SD（只有本机才值得自动拉起）。"""
    m = re.match(r"(?i)^https?://([^/:]+)(?::(\d+))?", base or "")
    if not m:
        return False
    host, port = m.group(1).lower(), m.group(2)
    return host in ("127.0.0.1", "localhost", "0.0.0.0", "::1") and (not port or int(port) == SD_PORT)


def _sd_find_python():
    """SD 目录内的 venv 解释器；没有则返回 None（交由 webui.bat 自建环境）。"""
    for rel in ("venv\\Scripts\\python.exe", "venv/bin/python"):
        p = os.path.join(SD_DIR, rel)
        if os.path.exists(p):
            return p
    return None


def sd_ensure_running(base=""):
    """确保本机 SD WebUI 已就绪；未就绪则拉起并等待。

    返回 (ready, note)。ready=False 时 note 给出可读原因。
    """
    global _sd_proc
    if _sd_alive():
        return True, "already"
    if base and not _sd_local(base):
        return False, "远程 SD 接口未响应，请确认该地址可用"
    with _sd_lock:
        if _sd_alive():
            return True, "already"
        if not os.path.isdir(SD_DIR):
            return False, ("未找到本地 SD WebUI（%s）。请先安装，或用环境变量 SD_WEBUI_DIR 指向安装目录。"
                           % SD_DIR)
        py = _sd_find_python()
        if not py:
            return False, "SD 目录缺少 venv 虚拟环境：%s" % SD_DIR
        if _sd_proc is not None and _sd_proc.poll() is None:
            pass  # 已在启动中，继续等
        else:
            backend = {"zluda": "--use-zluda", "directml": "--use-directml",
                       "rocm": "--use-rocm"}.get(SD_BACKEND, "--use-cpu-torch")
            args = [py, "launch.py", "--api", "--port", str(SD_PORT), backend,
                    "--skip-torch-cuda-test", "--no-half", "--precision", "full",
                    "--medvram", "--opt-sub-quad-attention", "--disable-nan-check"]
            # 与启动端对齐：清除失效代理、镜像兜底，避免模型加载被代理阻断或卡在 AMD 联网探测
            env = dict(os.environ)
            for k in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"):
                env.pop(k, None)
            env["HF_ENDPOINT"] = "https://hf-mirror.com"
            env["HF_HUB_DISABLE_TELEMETRY"] = "1"
            env["PYTHONUNBUFFERED"] = "1"
            log = os.path.join(SD_DIR, "sd-webui-auto.log")
            try:
                lf = open(log, "ab")
                _sd_proc = subprocess.Popen(
                    args, cwd=SD_DIR, env=env, stdout=lf, stderr=subprocess.STDOUT,
                    stdin=subprocess.DEVNULL, creationflags=_NO_WINDOW)
            except Exception as ex:
                return False, "启动 SD WebUI 失败：" + str(ex)[:160]
        # 等待就绪（首次启动要装依赖/编译内核，可能数分钟）
        deadline = time.time() + SD_START_TIMEOUT
        while time.time() < deadline:
            if _sd_alive(timeout=2):
                return True, "started"
            if _sd_proc is not None and _sd_proc.poll() is not None:
                return False, ("SD WebUI 启动后退出（代码 %s），详见 %s\\sd-webui-auto.log"
                               % (_sd_proc.returncode, SD_DIR))
            time.sleep(2)
        return False, ("SD WebUI 启动超时（超过 %d 秒）。首次启动需编译内核，可稍后重试；"
                       "日志见 %s\\sd-webui-auto.log" % (SD_START_TIMEOUT, SD_DIR))


def image_generate(b):
    """按外貌与绘图提示词出图。两种后端：OpenAI 兼容 /images/generations，或本地 SD WebUI txt2img。"""
    mode = (b.get("mode") or "openai")
    base = (b.get("base") or "").rstrip("/")
    prompt = str(b.get("prompt") or "").strip()
    if not prompt:
        return {"ok": False, "note": "缺绘图提示词"}
    if not re.match(r"(?i)^https?://", base):
        return {"ok": False, "note": "请先填图像 API 地址（http:// 或 https:// 开头）"}
    headers = {"Content-Type": "application/json"}
    if mode == "sd":
        # v8.1：先确保 SD WebUI 在跑，未启动则自动拉起并等待就绪
        ready, note = sd_ensure_running(base)
        if not ready:
            return {"ok": False, "note": note}
        # 首次出图要编译着色器/内核，比后续慢得多，放宽超时
        timeout = max(IMAGE_TIMEOUT, 300)
        payload = {"prompt": prompt, "negative_prompt": str(b.get("negative") or ""),
                   "steps": 28, "cfg_scale": 6.5, "width": 768, "height": 1024}
        url = base + "/sdapi/v1/txt2img"
        if b.get("key"):
            headers["Authorization"] = "Bearer " + str(b["key"])
    else:
        timeout = IMAGE_TIMEOUT
        payload = {"model": b.get("model") or "dall-e-3", "prompt": prompt, "n": 1,
                   "size": b.get("size") or "1024x1536", "response_format": "b64_json"}
        url = base + "/images/generations"
        headers["Authorization"] = "Bearer " + str(b.get("key") or "")
    req = urllib.request.Request(url, data=json.dumps(payload, ensure_ascii=False).encode("utf-8"), headers=headers)
    try:
        with urlopen_robust(req, timeout=timeout, context=CTX) as r:
            j = json.loads(r.read().decode("utf-8"))
    except Exception as ex:
        hint = ""
        if mode == "sd" and _sd_local(base):
            hint = ("本地 SD WebUI 已启动但出图失败：可能是显存不足或模型未加载。"
                    "可降低分辨率重试，或查看 %s\\sd-webui-auto.log" % SD_DIR)
        return {"ok": False, "note": ("图像接口请求失败：" + str(ex)[:120] + ("；" + hint if hint else ""))}
    if mode == "sd":
        imgs = j.get("images") or []
        b64 = (imgs[0] if imgs else "").split(",")[-1]
    else:
        d = (j.get("data") or [{}])[0]
        b64 = d.get("b64_json") or ""
        if not b64 and d.get("url"):
            try:
                raw, _, _ = http_get(d["url"], limit=8 * 1024 * 1024, timeout=60)
                b64 = base64.b64encode(raw).decode("ascii")
            except Exception as ex:
                return {"ok": False, "note": "图片下载失败：" + str(ex)[:160]}
    if not b64:
        return {"ok": False, "note": "接口未返回图片数据"}
    if len(b64) > 12 * 1024 * 1024:
        return {"ok": False, "note": "图片过大，已丢弃"}
    return {"ok": True, "b64": b64, "mime": "image/png", "bytes": len(b64) * 3 // 4}


# ---------------------------------------------------------------- v6.6 绘图提示词翻译（本地大模型优先）
PROMPT_TRANSLATE_SYS = (
    "You are a professional prompt translator for text-to-image models (Stable Diffusion / DALL-E). "
    "Translate the given Chinese portrait prompt into ONE concise, high-quality English image prompt. "
    "Rules: output ONLY the English prompt, no explanations, no quotes, no Chinese. "
    "Preserve every visual detail (age, ethnicity, face asymmetry, skin texture, film grain, "
    "lighting, lens, color palette, composition, negative traits). Use standard SD keyword order: "
    "subject first, then appearance, then lighting/color, then style, then quality tags. "
    "Favor photorealistic documentary wording: 'photorealistic, visible skin texture, real film grain, "
    "no retouching'. Keep it under 120 words. Do not add marketing fluff like '8k masterpiece'."
)


def prompt_translate(b):
    """把中文绘图提示词译成英文（本地 Ollama 优先，失败降级为规则词典）。"""
    text = str(b.get("text") or "").strip()
    if not text:
        return {"ok": False, "note": "缺待翻译文本"}
    model = (b.get("model") or "").strip()
    # 若已给英文提示词且明确要求跳过，直接返回
    if b.get("already_en"):
        return {"ok": True, "text": text, "engine": "passthrough"}
    if model:
        try:
            payload = {"model": model, "stream": False, "think": False,
                       "system": PROMPT_TRANSLATE_SYS,
                       "prompt": text,
                       "options": {"temperature": 0.35, "num_predict": 300}}
            r = ollama_call("/api/generate", payload, timeout=OLLAMA_TIMEOUT_CHAT)
            out = (r.get("response") or "").strip()
            # 去掉模型可能包裹的引号与 "Here is..." 前缀
            out = re.sub(r"^(here is|translated prompt|prompt)\s*[:：]\s*", "", out, flags=re.I)
            out = out.strip().strip('"').strip("'").strip()
            if len(out) >= 20 and re.search(r"[A-Za-z]", out):
                return {"ok": True, "text": out, "engine": "ollama:" + model}
        except Exception as ex:
            log("翻译降级（本地模型失败）:", str(ex)[:120])
    # 规则降级：中英关键词映射，至少让本地 SD 有可用的英文锚点
    en = _fallback_translate(text)
    return {"ok": True, "text": en, "engine": "fallback"}


_FALLBACK_DICT = {
    "写实": "photorealistic", "纪实": "documentary", "肖像": "portrait", "真实肌理": "visible skin texture",
    "颗粒质感": "real film grain", "胶片": "film", "不笑": "restrained expression", "视线略偏": "gaze slightly averted",
    "东方男子": "East Asian man", "东方女子": "East Asian woman", "不对称": "asymmetric", "自然光": "natural light",
    "侧光": "side light", "暖灰": "warm gray", "旧青": "aged teal", "中焦": "85mm lens", "半身": "medium shot",
    "全身": "full body", "留白": "negative space", "低饱和": "low saturation", " pores": "pores",
    "毛孔": "visible pores", "细纹": "fine lines", "薄茧": "calluses", "磨皮": "retouching",
    "旧痕": "old scar", "手": "hands", "侧后方": "backlit from window", "窗格": "lattice window",
}


def _fallback_translate(text):
    parts = []
    for k, v in _FALLBACK_DICT.items():
        if k in text:
            parts.append(v)
    base = "photorealistic documentary portrait, visible skin texture, real film grain, no retouching"
    if not parts:
        return base + ", " + text[:200]
    return ", ".join(dict.fromkeys([base] + parts))


# ---------------------------------------------------------------- 检索与下载
# v8.5.4：代理健壮性。会话/系统可能注入一个已失效的代理（如 127.0.0.1:2168），
# 让所有联网请求抛 ProxyError。这里检测代理端口不可达时自动改用直连，
# 根治「知识库外部补全失败」同类故障，无需用户手动改环境变量。
_no_proxy_opener = urllib.request.build_opener(
    urllib.request.ProxyHandler({}),
    urllib.request.HTTPSHandler(context=CTX))


def _proxy_alive():
    """环境代理是否可用；无代理或代理是回环端口时，探测端口是否 LISTENING。"""
    proxies = urllib.request.getproxies()
    px = proxies.get("https") or proxies.get("http")
    if not px:
        return True  # 没有代理，无需处理
    m = re.match(r"https?://([^:/]+):(\d+)", px)
    if not m:
        return True
    host, port = m.group(1), m.group(2)
    # 仅对回环代理做端口探测（最常见失效场景）；非回环代理交给 urllib 自身
    if host not in ("127.0.0.1", "localhost", "::1"):
        return True
    try:
        s = socket.create_connection((host, int(port)), timeout=0.6)
        s.close()
        return True
    except Exception:
        return False


def urlopen_robust(req, timeout=TIMEOUT, context=None):
    """带代理降级的 urlopen：代理不可达时直接用无代理 opener。"""
    if _proxy_alive():
        kw = {"timeout": timeout}
        if context is not None:
            kw["context"] = context
        return urllib.request.urlopen(req, **kw)
    return _no_proxy_opener.open(req, timeout=timeout)


def http_get(url, limit=MAX_BYTES, timeout=TIMEOUT, headers=None):
    if not re.match(r"^https?://", url, re.I):
        raise ValueError("仅支持 http/https 链接")
    host = urllib.parse.urlparse(url).hostname or ""
    # 简易 SSRF 防护：拒绝本机/私网地址
    try:
        ip = ipaddress.ip_address(socket.gethostbyname(host))
        if ip.is_private or ip.is_loopback or ip.is_link_local:
            raise ValueError("拒绝访问内网地址")
    except (socket.gaierror, ValueError) as ex:
        if "拒绝访问" in str(ex):
            raise
    h = {"User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9", "Accept": "*/*"}
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, headers=h)
    with urlopen_robust(req, timeout=timeout, context=CTX) as r:
        data = r.read(limit + 1)
        ctype = r.headers.get("Content-Type", "")
        return data[:limit], ctype, r.geturl()


def guess_text(data):
    """按中文可读性挑最佳编码。返回 (text, encoding)"""
    best, name, score = "", "utf-8", -1
    for enc in ("utf-8-sig", "utf-8", "gb18030", "big5"):
        try:
            s = data.decode(enc)
        except UnicodeDecodeError:
            continue
        probe = s[:200000]
        if not probe:
            continue
        zh = len(re.findall(r"[\u4e00-\u9fa5]", probe))
        bad = len(re.findall(r"[\ufffd\u0000-\u0008\u000e-\u001f]", probe))
        sc = zh / max(1, len(probe)) - bad / max(1, len(probe)) * 3
        if sc > score:
            best, name, score = s, enc, sc
    return best, name


def text_score(s):
    probe = s[:200000]
    if not probe:
        return 0.0
    zh = len(re.findall(r"[\u4e00-\u9fa5]", probe))
    punct = len(re.findall(r"[，。！？；：「」『』、\n]", probe))
    bad = len(re.findall(r"[\ufffd\u0000-\u0008]", probe))
    return (zh + punct * 0.5) / max(1, len(probe)) - bad / max(1, len(probe)) * 4


def strip_tags(s):
    return htmlmod.unescape(re.sub(r"<[^>]+>", " ", s))


NOISE_HOST = ("bing.net", "bing.com", "microsoft.com", "msn.com", "duckduckgo.com", "sogou.com", "so.com",
              "beian.miit.gov.cn", "google.com", "gstatic.com", "baidu.com", "w3.org", "qq.com/weixin",
              "javascript:", "doubleclick.net", "google-analytics.com", "cnzz.com", "umeng.com")

def extract_links(page, base):
    """从搜索结果页/落地页中提取候选链接，优先 .txt 与含下载字样的链接。"""
    out, seen = [], set()
    for m in re.finditer(r'(?:href|data-url|url)=["\']([^"\']{6,400})["\']', page, re.I):
        u = htmlmod.unescape(m.group(1))
        if u.startswith("//"):
            u = "https:" + u
        elif u.startswith("/"):
            u = urllib.parse.urljoin(base, u)
        if not re.match(r"^https?://", u, re.I) or u in seen:
            continue
        if any(n in u.lower() for n in NOISE_HOST):
            continue
        if u.startswith("https://www.bing.com/ck/") or "/search?q=" in u:
            continue
        seen.add(u)
        low = u.lower()
        is_txt = ".txt" in low or "txt下载" in low or "download" in low and ".txt" in low
        out.append((u, is_txt))
    # h2 标题作为展示名
    titles = {}
    for m in re.finditer(r"<h2[^>]*>\s*<a[^>]+href=[\"']([^\"']+)[\"'][^>]*>(.*?)</a>", page, re.S | re.I):
        titles[htmlmod.unescape(m.group(1))] = re.sub(r"\s+", " ", strip_tags(m.group(2))).strip()
    return out, titles


def search(query, work, character):
    """多引擎检索 → 提取候选 → 优先下载 .txt → 返回正文。
    v6.2：整体时间盒，避免多个 14 秒超时串行叠加到几分钟。"""
    t0 = time.monotonic()
    def expired(): return (time.monotonic() - t0) > SEARCH_DEADLINE
    q = query or " ".join(x for x in [work, "全文", "txt", "下载"] if x)
    # 搜索框里直接贴了 TXT 直链时，立即下载，不必再检索
    if re.match(r"^https?://\S+\.txt(\?\S*)?$", q.strip(), re.I):
        r = fetch(q.strip())
        if r.get("ok"):
            return {"ok": True, "text": r["text"], "url": r["url"], "encoding": r["encoding"],
                    "hits": len(re.findall(re.escape(character), r["text"])) if character else 0,
                    "engine": "直链", "candidates": [], "note": "已按直链下载 TXT 并回填"}
    all_links, titles, engines_ok = [], {}, []
    for name, tpl in ENGINES:
        if expired(): break
        try:
            data, ctype, real = http_get(tpl(q), limit=1200000)
            page, _ = guess_text(data)
            links, ts = extract_links(page, real)
            titles.update(ts)
            for u, is_txt in links:
                if any(s in u.lower() for s in ("bing.com", "duckduckgo.com", "sogou.com", "so.com", "baidu.com/link", "javascript:")):
                    continue
                all_links.append((u, is_txt))
            engines_ok.append(name)
        except Exception as ex:
            log(name, "检索失败:", str(ex)[:80])
    # 去重，txt 直链优先
    seen, ordered = set(), []
    for u, is_txt in sorted(all_links, key=lambda x: (not x[1], len(x[0]))):
        if u not in seen:
            seen.add(u); ordered.append(u)

    cands = [{"url": u, "title": titles.get(u, urllib.parse.urlparse(u).netloc)} for u in ordered[:40]]
    txt_urls = [u for u in ordered if ".txt" in u.lower()][:12]
    # 从候选落地页里再挖一层 txt 直链（最多 6 个页面）
    for u in ordered[:6]:
        if expired(): break
        if ".txt" in u.lower():
            continue
        try:
            data, _, real = http_get(u, limit=700000)
            page, _ = guess_text(data)
            links, ts = extract_links(page, real)
            titles.update(ts)
            for v, is_txt in links:
                if ".txt" in v.lower() and v not in seen:
                    seen.add(v); txt_urls.append(v)
        except Exception:
            pass

    best = None
    for u in txt_urls[:16]:
        if expired(): break
        try:
            data, ctype, real = http_get(u, limit=MAX_BYTES)
            s, enc = guess_text(data)
            sc = text_score(s)
            if len(s) < 4000 or sc < 0.28:
                continue
            hits = len(re.findall(re.escape(character), s)) if character else 0
            bonus = 0.12 if (work and work in s[:20000]) else 0
            bonus += 0.05 if hits else 0
            rank = sc + bonus + min(len(s), 3000000) / 3000000 * 0.05
            log("TXT 候选", u[:110], "字数", len(s), "编码", enc, "评分", round(rank, 3))
            if best is None or rank > best[0]:
                best = (rank, s[:3000000], real or u, enc, hits)
        except Exception as ex:
            log("下载失败", u[:110], str(ex)[:80])

    if best:
        return {"ok": True, "text": best[1], "url": best[2], "encoding": best[3],
                "hits": best[4], "engine": "/".join(engines_ok) or "多引擎",
                "candidates": cands[:18], "note": "已自动下载 TXT 并回填输入栏"}
    # 降级：给出搜索入口与候选页
    entries = [{"url": tpl(q), "title": name + " 搜索：" + q} for name, tpl in ENGINES]
    return {"ok": False, "note": "未找到可直接下载的 TXT 全文（可能受站点反爬或版权限制）。可点开下列搜索页手动复制全文，或把 TXT 直链填入「下载直链」；原文不经过本服务存储。",
            "candidates": entries + cands[:18]}


# ---------------------------------------------------------------- v6.9 外部知识库联网补全
ENRICH_DEADLINE = 95   # 多个主题联网补全的整体时间盒（秒），避免前端长时间无响应
ENRICH_SYSTEM = (
    "你是一位中国古典学问的讲解者。请用简洁、准确的中文，分条介绍下面这个主题的核心内容："
    "它是什么、包含哪些部分、核心思想或要点、常见出处。只讲事实与通识，不要编造人物经历，"
    "不要写成小说情节。控制在 300 字以内，条目之间用分号或换行分隔。"
)


def _snippets_from_page(page, topic):
    """从搜索结果页里提取可读的中文摘要段落（去标签、去脚本噪声）。"""
    out = []
    # 先把 script/style/noscript 整块剔除，避免 JS 代码被 <p> 正则误抓
    page = re.sub(r"<(script|style|noscript)[^>]*>.*?</\1>", " ", page, flags=re.S | re.I)
    # 常见搜索摘要容器：<p>、b_caption、result__snippet、c-abstract 等
    for pat in (r"<p[^>]*>(.*?)</p>", r"class=[\"'][^\"']*(?:snippet|abstract|caption|desc|content)[^\"']*[\"'][^>]*>(.*?)</(?:div|span|p)>",
                r"<meta[^>]+name=[\"']description[\"'][^>]+content=[\"']([^\"']+)[\"']"):
        for m in re.finditer(pat, page, re.S | re.I):
            s = strip_tags(m.group(1))
            s = re.sub(r"\s+", " ", s).strip()
            # v8.5.2 去噪：去掉「阅读更多/展开/{{}}」、搜索结果日期前缀（2026年6月11日 ·）、
            # URL 片段与乱码块（连续 Latin-1 误解码字符），否则会污染外部知识库。
            s = re.sub(r"\s*(阅读更多|展开全文|查看详情|查看更多|阅读全文|Advertisement|广告)\s*$", "", s)
            s = re.sub(r"^\s*\d{4}年\d{1,2}月\d{1,2}日\s*[·•|]\s*", "", s)
            s = re.sub(r"^\s*\d{1,2}\s*(小时|天|分钟)前\s*[·•|]?\s*", "", s)
            s = re.sub(r"https?://\S+", "", s)
            s = re.sub(r"[\u00c0-\u00ff\u0080-\u009f]{3,}", "", s)  # 乱码块（如 ä¸­æ–‡）
            s = re.sub(r"\s{2,}", " ", s).strip()
            if len(s) < 30 or len(re.findall(r"[\u4e00-\u9fa5]", s)) < 18:
                continue
            # 噪声特征：JS 代码、变量符号、转义序列、跳转/导航文本
            if re.search(r"[{}()]=>|function\s*\(|var\s+\w|\.hasOwnProperty|=>|\\u[0-9a-f]{4}|s\.hasOwnProperty|跳至内容|辅助功能反馈|^\s*//", s, re.I):
                continue
            sym = len(re.findall(r"[{}=<>|\\]", s))
            if sym > max(3, len(s) * 0.02):
                continue
            out.append(s)
    # 去重保序
    seen, uniq = set(), []
    for s in out:
        key = s[:40]
        if key in seen:
            continue
        seen.add(key)
        uniq.append(s)
    return uniq[:8]


def _enrich_one(topic, query, model):
    """单个主题：联网抓摘要 → 不足则本地模型补全。返回 {topic,text,source}。"""
    text, source = "", ""
    # 1) 联网：优先 Bing，其次 DDG
    for name, tpl in ENGINES[:2]:
        try:
            data, _, real = http_get(tpl(query), limit=900000, timeout=12)
            page, _ = guess_text(data)
            snips = _snippets_from_page(page, topic)
            if snips:
                text = "\n".join(snips)
                source = name + "摘要"
                break
        except Exception as ex:
            log("补全主题联网失败", topic, str(ex)[:70])
    # 2) 本地大模型整理成干净通识（典籍/常识类主题，本地模型的通识比搜索页摘要更可靠）
    if model:
        try:
            payload = {"model": model, "stream": False, "think": False,
                       "system": ENRICH_SYSTEM, "prompt": "主题：" + topic,
                       "options": {"temperature": 0.4, "num_predict": 420}}
            r = ollama_call("/api/generate", payload, timeout=OLLAMA_TIMEOUT_CHAT)
            gen = (r.get("response") or "").strip()
            if len(gen) >= 60:
                # 本地模型输出为主，联网摘要作为「网络补充」附在后面（若干净）
                text = gen + ("\n【网络补充】" + text[:1200] if text else "")
                source = (source + "+" if source else "") + "本地模型"
        except Exception as ex:
            log("补全主题本地模型失败", topic, str(ex)[:70])
    if not source:
        return None
    return {"topic": topic, "title": topic, "text": text[:6000], "source": source}


def kb_enrich(b):
    """v6.9：按人物设定线索联网补全外部知识库。
    入参 topics=[{topic,query}], character, model。带整体时间盒与逐主题降级。"""
    topics = b.get("topics") or []
    if not isinstance(topics, list) or not topics:
        return {"ok": False, "note": "缺检索主题"}
    topics = topics[:10]
    model = (b.get("model") or "").strip()
    t0 = time.monotonic()
    items, degraded = [], False
    for t in topics:
        if (time.monotonic() - t0) > ENRICH_DEADLINE:
            degraded = True
            break
        topic = str(t.get("topic") or "").strip()
        query = str(t.get("query") or (topic + " 简介 常识")).strip()
        if not topic:
            continue
        try:
            item = _enrich_one(topic, query, model)
        except Exception as ex:
            log("补全主题异常", topic, str(ex)[:80])
            item = None
        if item:
            items.append(item)
            if "本地模型" in item.get("source", ""):
                degraded = True
        else:
            degraded = True
    if not items:
        return {"ok": False, "note": "联网与本地模型均未取得可用内容；可跳过外部知识库", "degraded": True}
    return {"ok": True, "items": items, "degraded": degraded,
            "note": "已补全 " + str(len(items)) + " 个主题"}


def fetch(url):
    data, ctype, real = http_get(url, limit=MAX_BYTES)
    s, enc = guess_text(data)
    if len(s) < 100:
        return {"ok": False, "note": "内容过短或不是文本"}
    return {"ok": True, "text": s, "url": real or url, "encoding": enc, "chars": len(s),
            "score": round(text_score(s), 3)}


# ---------------------------------------------------------------- v8.4 角色常驻：档案落盘 + 自主进化守护
# 角色库不再只活在浏览器 localStorage：主档案落盘为 data/roster.json；
# 守护线程按间隔挑一个角色，让本机模型独自想通一件事，写进他的新生履历。
_DATA_SRC = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else ROOT
DATA_DIR = os.environ.get("AW_DATA_DIR") or os.path.join(
    os.path.dirname(sys.executable) if getattr(sys, "frozen", False) else _DATA_SRC, "data")
ROSTER_FILE = os.path.join(DATA_DIR, "roster.json")
PULSE_FILE = os.path.join(DATA_DIR, "pulse.json")
PULSE_LOG_FILE = os.path.join(DATA_DIR, "pulse.log")

NL_STAGES = [
    ("初醒", 0, "刚睁眼，一切都是新的，说话还带着分寸的壳"),
    ("立足", 5, "开始认得身边的人与手上的活，说话不再全靠规矩"),
    ("行事", 12, "有自己的做法与判断，能担事，也能替人拿主意"),
    ("自成一格", 20, "这一段日子已经长成他自己的，不再是谁的影子"),
]
PULSE_DEFAULT = {"enabled": True, "interval_min": 45, "model": "", "last_tick": "", "next_tick": ""}
_pulse_lock = threading.Lock()
_pulse_cfg = None
_pulse_state = {"busy": False, "last_note": "", "last_error": ""}
_roster_write_lock = threading.Lock()


def _now_str():
    return time.strftime("%Y-%m-%d %H:%M:%S")


def _ts_parse(s):
    try:
        return time.mktime(time.strptime(str(s).strip()[:19], "%Y-%m-%d %H:%M:%S"))
    except Exception:
        return 0.0


def _safe_json_write(path, obj):
    d = os.path.dirname(path)
    if d and not os.path.isdir(d):
        os.makedirs(d, exist_ok=True)
    tmp = path + ".tmp"
    with io.open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    if os.path.isfile(path):
        try:
            import shutil
            shutil.copyfile(path, path + ".bak")
        except Exception:
            pass
    os.replace(tmp, path)


def _read_json(path, default=None):
    try:
        if os.path.isfile(path):
            with io.open(path, "r", encoding="utf-8") as f:
                return json.load(f)
    except Exception:
        pass
    return default


def _pulse_log(*a):
    try:
        if not os.path.isdir(DATA_DIR):
            os.makedirs(DATA_DIR, exist_ok=True)
        with io.open(PULSE_LOG_FILE, "a", encoding="utf-8") as f:
            f.write(time.strftime("%m-%d %H:%M:%S") + " " + " ".join(str(x) for x in a) + "\n")
    except Exception:
        pass


def store_load():
    r = _read_json(ROSTER_FILE, None)
    if not isinstance(r, dict) or not isinstance(r.get("items"), list):
        return {"ok": True, "roster": None, "path": ROSTER_FILE, "exists": False}
    return {"ok": True, "roster": r, "path": ROSTER_FILE, "exists": True}


# v8.5.4：写盘节流。高频保存（前端 save 钩子）时，若档案内容未真正变化，
# 跳过磁盘写入与 .bak 复制，减少无谓 IO（此前 23:57 出现过短时间内 10+ 次落盘）。
import hashlib as _hashlib
_roster_write_sig = {"hash": None, "path": None}


def store_save(b):
    roster = b.get("roster")
    if not isinstance(roster, dict) or not isinstance(roster.get("items"), list):
        return {"ok": False, "note": "roster 结构无效（需 {items: [...]}）"}
    if len(roster["items"]) > 500:
        return {"ok": False, "note": "角色数超过 500 上限"}
    roster["version"] = roster.get("version") or "8.4.0"
    # 用「去掉 updated_at 的内容」算签名：只有角色数据真变了才算变化，
    # 避免前端每次 save 都因时间戳不同而重写整盘。
    payload = {k: v for k, v in roster.items() if k != "updated_at"}
    try:
        sig = _hashlib.sha1(json.dumps(payload, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()
    except Exception:
        sig = None
    with _roster_write_lock:
        if (sig is not None and _roster_write_sig["hash"] == sig
                and _roster_write_sig["path"] == ROSTER_FILE and os.path.isfile(ROSTER_FILE)):
            # 内容没变：仅更新时间戳在内存，不落盘
            return {"ok": True, "count": len(roster["items"]), "path": ROSTER_FILE,
                    "updated_at": roster.get("updated_at") or _now_str(), "skipped": True}
        roster["updated_at"] = _now_str()
        try:
            _safe_json_write(ROSTER_FILE, roster)
            if sig is not None:
                _roster_write_sig["hash"] = sig
                _roster_write_sig["path"] = ROSTER_FILE
        except Exception as ex:
            return {"ok": False, "note": "写入本机档案失败：" + str(ex)[:160]}
    return {"ok": True, "count": len(roster["items"]), "path": ROSTER_FILE,
            "updated_at": roster["updated_at"]}


def _pulse_config():
    global _pulse_cfg
    if _pulse_cfg is None:
        cfg = dict(PULSE_DEFAULT)
        loaded = _read_json(PULSE_FILE, None)
        if isinstance(loaded, dict):
            for k in PULSE_DEFAULT:
                if k in loaded:
                    cfg[k] = loaded[k]
        try:
            cfg["interval_min"] = max(5, min(1440, int(cfg.get("interval_min") or 45)))
        except Exception:
            cfg["interval_min"] = 45
        cfg["enabled"] = bool(cfg.get("enabled", True))
        _pulse_cfg = cfg
    return _pulse_cfg


def _pulse_save_cfg():
    try:
        _safe_json_write(PULSE_FILE, _pulse_config())
    except Exception as ex:
        return str(ex)[:120]
    return ""


def _pulse_set_next(after_sec):
    cfg = _pulse_config()
    cfg["next_tick"] = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(time.time() + after_sec))
    _pulse_save_cfg()


def _nl_refresh(life, at):
    """与前端 11-newlife.js 的阶段推进保持一致：总件数 + 重事数/2 计分。"""
    evs = life.get("events") if isinstance(life.get("events"), list) else []
    by = {}
    heavy = 0
    for e in evs:
        k = e.get("kind") or "talk"
        by[k] = by.get(k, 0) + 1
        try:
            if int(e.get("impact") or 1) >= 3:
                heavy += 1
        except Exception:
            pass
    life["stats"] = {"total": len(evs), "by_kind": by, "heavy": heavy}
    score = len(evs) + heavy // 2
    stage_key, stage_desc = NL_STAGES[0][0], NL_STAGES[0][2]
    for key, fr, desc in NL_STAGES:
        if score >= fr:
            stage_key, stage_desc = key, desc
    prev = life.get("stage") or NL_STAGES[0][0]
    if stage_key != prev:
        life["stage"] = stage_key
        evs.append({
            "id": "turn-" + str(int(time.time())), "at": at, "kind": "turn", "impact": 3,
            "title": "从「%s」走到「%s」" % (prev, stage_key),
            "detail": stage_desc, "tags": ["转折", stage_key], "source": "阶段推进"
        })
        life["events"] = evs
        life["stats"]["total"] = len(evs)
        ms = life.get("milestones")
        if not isinstance(ms, list):
            ms = []
            life["milestones"] = ms
        ms.append({"at": at, "stage": stage_key, "desc": stage_desc})
    return life


def _auto_append(item, detail, kw, at):
    life = item.get("newlife")
    if not isinstance(life, dict):
        return None
    evs = life.get("events")
    if not isinstance(evs, list):
        evs = []
        life["events"] = evs
    kw = (kw or "分寸").strip()[:12]
    ev = {
        "id": "auto-%d-%d" % (int(time.time()), len(evs)),
        "at": at, "kind": "insight", "impact": 2,
        "title": "独处 · 想到「" + kw + "」",
        "detail": (detail or "").strip()[:200],
        "tags": ["自主", "独处"], "source": "自主进化", "auto": True
    }
    evs.append(ev)
    _nl_refresh(life, at)
    return ev


def _role_keyword(item):
    core = item.get("core") or {}
    cands = []
    for p in (core.get("priorities") or []):
        s = str(p or "")
        m = re.search(r"[「『《“\"]([^」』》”\"]{1,10})[」』》”\"]", s)
        if m:
            cands.append(m.group(1))
        elif s:
            cands.append(re.split(r"[，。；,.;：:]", s)[0][:10])
    cs = str(core.get("cornerstone") or "")
    m = re.search(r"[「『《“\"]([^」』》”\"]{1,10})[」』》”\"]", cs)
    if m:
        cands.append(m.group(1))
    elif cs:
        cands.append(cs[:10])
    cands = [c.strip() for c in cands if c and c.strip()]
    if not cands:
        return "分寸"
    n = len(((item.get("newlife") or {}).get("events")) or [])
    return cands[n % len(cands)]


def _pulse_pick_model():
    cfg = _pulse_config()
    st = ollama_status()
    if not st.get("ok"):
        return "", st.get("note") or "本机 Ollama 未连接"
    models = st.get("models") or []
    names = [m.get("name") for m in models if m.get("name")]
    want = (cfg.get("model") or "").strip()
    if want and want in names:
        return want, ""
    ok = []
    for m in models:
        size = m.get("size") or 0
        params = str(m.get("params") or "")
        name = m.get("name") or ""
        if not name:
            continue
        low = name.lower()
        if size > 12 * 1024 ** 3 or "56b" in low or "35b" in low or params.startswith("56"):
            continue
        score = 0
        if "9b" in low:
            score += 2
        if "qwen" in low:
            score += 1
        ok.append((score, -size, name))
    if not ok:
        return "", "没有适合后台自省的轻量模型（已排除 35B/56B 大模型）"
    ok.sort(reverse=True)
    return ok[0][2], ""


PULSE_SYS_TPL = (
    "你是{name}，生活在「{era}」的「{world}」，做{role}。\n"
    "{extra}"
    "你不提任何原著书名、作者或原角色名；只用第一人称在心里想，不作答、不解释。"
)
PULSE_USER = (
    "此刻没人同你说话，你独自待着。回想刚过的这阵子，想通一件与你信条有关的小事。"
    "只写这一念（30~60字），口语，符合你的说话方式；不要引号，不要分行，不要写「我想」。"
)


def _pulse_prompt(item):
    sh = item.get("shell") or {}
    core = item.get("core") or {}
    name = item.get("name") or "他"
    extra = ""
    if core.get("one_line"):
        extra += "一句话：" + str(core["one_line"])[:80] + "\n"
    if core.get("cornerstone"):
        extra += "信条：「" + str(core["cornerstone"])[:60] + "」\n"
    pr = core.get("priorities") or []
    if pr:
        extra += "取舍顺序：" + "；".join(str(x)[:40] for x in pr[:3]) + "\n"
    if core.get("speech"):
        extra += "说话方式：" + str(core["speech"])[:140] + "\n"
    neg = core.get("negative") or []
    if neg:
        extra += "绝不会做：" + "；".join(str(x)[:30] for x in neg[:3]) + "\n"
    life = item.get("newlife") or {}
    evs = life.get("events") if isinstance(life.get("events"), list) else []
    recent = [str(e.get("title") or "") + ("：" + str(e.get("detail") or "")[:30] if e.get("detail") else "")
              for e in evs[-4:]]
    if recent:
        extra += "最近的日子：" + "；".join(recent) + "\n"
    sys_txt = PULSE_SYS_TPL.format(name=name, era=sh.get("era") or "寻常年代",
                                   world=sh.get("world") or "一方小镇",
                                   role=sh.get("role") or "普通人", extra=extra)
    return sys_txt, PULSE_USER


def _clean_thought(s):
    s = re.sub(r"\s+", "", str(s or ""))
    s = s.strip("「」『』“”\"'‘’ ")
    s = re.sub(r"^(我想|他想|心里想|独白)", "", s)
    s = s.lstrip("：:，,、-— ")
    s = s.strip("「」『』“”\"'‘’ ")
    return s[:120]


def pulse_tick():
    """自主进化一轮：选一个角色，让本机模型独自想通一件事，写进新生履历并落盘。"""
    global _inflight
    cfg = _pulse_config()
    if not _pulse_lock.acquire(blocking=False):
        return {"ok": False, "busy": True, "note": "上一轮自主进化还在进行"}
    try:
        _pulse_state["busy"] = True
        at = _now_str()
        if inflight() > 0:
            return {"ok": False, "skipped": True, "note": "本地模型正被对话/训练占用，本轮让路"}
        data = store_load()
        roster = data.get("roster")
        items = (roster or {}).get("items") or []
        if not items:
            _pulse_state["last_note"] = "角色库还是空的（先把角色存入角色库并同步到本机硬盘）"
            return {"ok": False, "note": _pulse_state["last_note"]}
        eligible = [x for x in items if isinstance(x.get("newlife"), dict)]
        if not eligible:
            _pulse_state["last_note"] = "角色还没有新生履历（先在页面 ⑩ 点「开始新生履历」）"
            return {"ok": False, "note": _pulse_state["last_note"]}

        def _last_auto(it):
            evs = (it.get("newlife") or {}).get("events") or []
            ts = [str(e.get("at") or "") for e in evs if e.get("source") == "自主进化"]
            return max(ts) if ts else ""

        eligible.sort(key=_last_auto)
        item = eligible[0]
        model, err = _pulse_pick_model()
        if not model:
            _pulse_state["last_error"] = err
            _pulse_state["last_note"] = "未执行：" + err
            return {"ok": False, "note": _pulse_state["last_note"]}
        sys_txt, user_txt = _pulse_prompt(item)
        if not _ollama_sem.acquire(timeout=1):
            return {"ok": False, "skipped": True, "note": "本地模型正忙，本轮让路"}
        try:
            with _inflight_lock:
                _inflight += 1
            payload = {"model": model, "stream": False, "think": False, "system": sys_txt,
                       "prompt": user_txt, "options": {"temperature": 0.9, "num_predict": 120}}
            r = ollama_call("/api/generate", payload, timeout=150)
        finally:
            with _inflight_lock:
                _inflight = max(0, _inflight - 1)
            _ollama_sem.release()
        thought = _clean_thought(r.get("response") or "")
        if not thought:
            _pulse_state["last_error"] = "模型返回空内容"
            return {"ok": False, "note": "模型没有给出内容，本轮跳过"}
        kw = _role_keyword(item)
        ev = _auto_append(item, thought, kw, at)
        if not ev:
            return {"ok": False, "note": "新生履历结构无效"}
        roster["updated_at"] = at
        with _roster_write_lock:
            _safe_json_write(ROSTER_FILE, roster)
        cfg["last_tick"] = at
        _pulse_state["last_error"] = ""
        _pulse_state["last_note"] = "「%s」独自想通：%s" % (item.get("name") or "", thought)
        _pulse_log("tick", model, item.get("name"), "→", thought)
        _pulse_set_next(int(cfg.get("interval_min") or 45) * 60)
        return {"ok": True, "role": item.get("name") or "", "role_id": item.get("id") or "",
                "title": ev["title"], "detail": thought, "model": model, "at": at,
                "stage": (item.get("newlife") or {}).get("stage") or ""}
    except Exception as ex:
        _pulse_state["last_error"] = str(ex)[:200]
        _pulse_log("tick error", str(ex)[:200])
        return {"ok": False, "note": "自主进化失败：" + str(ex)[:160]}
    finally:
        _pulse_state["busy"] = False
        _pulse_lock.release()


def pulse_status():
    cfg = _pulse_config()
    data = store_load()
    roster = data.get("roster") or {}
    items = roster.get("items") or []
    autos = []
    for it in items:
        nl = it.get("newlife")
        evs = (nl.get("events") or []) if isinstance(nl, dict) else []
        for e in evs:
            if e.get("source") == "自主进化" or e.get("auto"):
                autos.append({"role": it.get("name") or "", "role_id": it.get("id") or "",
                              "at": e.get("at") or "", "title": e.get("title") or "",
                              "detail": e.get("detail") or ""})
    autos.sort(key=lambda x: x.get("at") or "")
    st = ollama_status()
    return {"ok": True, "data_dir": DATA_DIR, "roster_file": ROSTER_FILE,
            "enabled": bool(cfg.get("enabled")), "interval_min": cfg.get("interval_min") or 45,
            "model": cfg.get("model") or "", "last_tick": cfg.get("last_tick") or "",
            "next_tick": cfg.get("next_tick") or "", "busy": bool(_pulse_state.get("busy")),
            "last_note": _pulse_state.get("last_note") or "",
            "last_error": _pulse_state.get("last_error") or "",
            "roles": len(items),
            "roles_with_life": sum(1 for x in items if isinstance(x.get("newlife"), dict)),
            "auto_total": len(autos), "last_auto": autos[-12:],
            "roster_updated_at": roster.get("updated_at") or "",
            "roster_exists": bool(data.get("exists")), "ollama_ok": bool(st.get("ok"))}


def pulse_config_post(b):
    cfg = _pulse_config()
    if "enabled" in b:
        cfg["enabled"] = bool(b.get("enabled"))
    if "interval_min" in b:
        try:
            cfg["interval_min"] = max(5, min(1440, int(b.get("interval_min"))))
        except Exception:
            pass
    if "model" in b:
        cfg["model"] = str(b.get("model") or "").strip()[:80]
    if cfg.get("enabled"):
        nt = _ts_parse(cfg.get("next_tick"))
        if not nt or nt < time.time() - 60:
            _pulse_set_next(60)
    _pulse_save_cfg()
    return pulse_status()


def pulse_loop():
    """守护线程：按间隔自动推进自主进化；用户正在用模型时让路。"""
    time.sleep(15)
    while True:
        try:
            cfg = _pulse_config()
            if cfg.get("enabled"):
                now = time.time()
                nt = _ts_parse(cfg.get("next_tick"))
                if not nt:
                    _pulse_set_next(120)
                elif nt <= now:
                    if inflight() > 0:
                        _pulse_set_next(180)
                    else:
                        res = pulse_tick()
                        if not res.get("ok"):
                            if res.get("note"):
                                _pulse_log("skip", res.get("note"))
                            _pulse_set_next(300)
        except Exception as ex:
            _pulse_log("loop error", str(ex)[:160])
        time.sleep(20)


_PAGE_CACHE = {"mtime": None, "data": b""}

def page_bytes():
    """首页读盘缓存：避免每次请求都读 300KB；文件改了自动刷新。"""
    try:
        mt = os.stat(PAGE).st_mtime
        if _PAGE_CACHE["mtime"] != mt or not _PAGE_CACHE["data"]:
            _PAGE_CACHE["data"] = open(PAGE, "rb").read()
            _PAGE_CACHE["mtime"] = mt
    except Exception:
        return b""
    return _PAGE_CACHE["data"]


class Handler(BaseHTTPRequestHandler):
    server_version = "AwakeningBridge/8.0"

    def setup(self):
        super().setup()
        try:
            self.connection.settimeout(30)   # 半开连接不再长期占住一个线程
        except Exception:
            pass

    def log_message(self, fmt, *args):
        if os.environ.get("BRIDGE_VERBOSE"):
            super().log_message(fmt, *args)

    def _json(self, obj, code=200):
        b = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(b)

    def _body(self):
        n = int(self.headers.get("Content-Length", "0") or 0)
        if not n:
            return {}
        try:
            # v6.5：知识库导入与图片生成走 base64，放宽到 24MB（与 MAX_BYTES 一致）
            return json.loads(self.rfile.read(min(n, 24 * 1024 * 1024)).decode("utf-8"))
        except Exception:
            return {}

    def do_OPTIONS(self):
        self._json({})

    def do_GET(self):
        # 旧版 do_GET 无异常兜底：客户端断开时 BrokenPipe 会打穿线程
        try:
            return self._do_get()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        except Exception as ex:
            try: self._json({"ok": False, "note": str(ex)[:200]}, 200)
            except Exception: pass

    def _do_get(self):
        p = urllib.parse.urlparse(self.path).path
        if p == "/api/ping":
            return self._json({"ok": True, "bridge": True, "version": "8.5.4",
                               "ollama": OLLAMA_HOST, "page": os.path.basename(PAGE),
                               "inflight": inflight(), "slots": OLLAMA_SLOTS,
                               "data_dir": DATA_DIR, "resident": True})
        if p == "/api/health":
            return self._json({"ok": True, "version": "8.5.4", "inflight": inflight(),
                               "slots": OLLAMA_SLOTS,
                               "timeouts": {"chat": OLLAMA_TIMEOUT_CHAT, "generate": OLLAMA_TIMEOUT_GENERATE,
                                            "search": SEARCH_DEADLINE}})
        if p == "/api/selfheal":
            return self._json(selfheal_diagnose())
        if p == "/api/store/load":
            return self._json(store_load())
        if p == "/api/pulse/status":
            return self._json(pulse_status())
        if p == "/api/sd/status":
            # v8.1：本地 SD WebUI 是否可用（不触发启动，仅探测），供页面显示状态与安装引导
            installed = os.path.isdir(SD_DIR) and _sd_find_python() is not None
            return self._json({"ok": True, "installed": installed, "running": _sd_alive(timeout=2),
                               "dir": SD_DIR, "port": SD_PORT, "backend": SD_BACKEND,
                               "note": "" if installed else "未找到本地 SD WebUI（%s）" % SD_DIR})
        if p == "/api/ollama/status":
            return self._json(ollama_status())
        if p == "/portrait-demo.png":
            fp = os.path.join(ROOT, "portrait-demo.png")
            if not os.path.isfile(fp):
                return self._json({"ok": False, "note": "示例图片不存在"}, 404)
            b = open(fp, "rb").read()
            self.send_response(200)
            self.send_header("Content-Type", "image/png")
            self.send_header("Content-Length", str(len(b)))
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            self.wfile.write(b)
            return
        if p in ("/", "/index.html", "/人物觉醒工作台.html"):
            b = page_bytes()
            if not b:
                return self._json({"ok": False, "note": "未找到 人物觉醒工作台.html"}, 404)
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(b)))
            # v6.6：彻底禁用缓存，杜绝浏览器用旧版内联 JS 造成「页面无响应 / 新旧版本混用」
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
            self.end_headers()
            self.wfile.write(b)
            return
        return self._json({"ok": False, "note": "未知路径"}, 404)

    def do_POST(self):
        p = urllib.parse.urlparse(self.path).path
        b = self._body()
        try:
            if p == "/api/selfheal":
                if b.get("mode") == "fix":
                    log("一键自修复: 执行修复")
                    return self._json(selfheal_repair())
                return self._json(selfheal_diagnose())
            if p == "/api/store/save":
                r = store_save(b)
                if r.get("ok"):
                    log("本机档案落盘:", r.get("count"), "个角色 →", r.get("path"))
                return self._json(r)
            if p == "/api/pulse/config":
                return self._json(pulse_config_post(b))
            if p == "/api/pulse/tick":
                log("自主进化（手动触发）")
                return self._json(pulse_tick())
            if p == "/api/search":
                log("搜索:", b.get("query") or b.get("work"), "角色:", b.get("character"))
                return self._json(search(b.get("query", ""), b.get("work", ""), b.get("character", "")))
            if p == "/api/fetch":
                return self._json(fetch(b.get("url", "")))
            if p == "/api/llm":
                # 可选：OpenAI 兼容代理，便于手机端绕开跨域
                base = (b.get("base") or "").rstrip("/")
                if not base:
                    return self._json({"ok": False, "note": "缺 base"}, 400)
                payload = json.dumps(b.get("payload") or {}, ensure_ascii=False).encode("utf-8")
                req = urllib.request.Request(base + "/chat/completions", data=payload,
                    headers={"Content-Type": "application/json", "Authorization": "Bearer " + (b.get("key") or "")})
                with urlopen_robust(req, timeout=60, context=CTX) as r:
                    return self._json(json.loads(r.read().decode("utf-8")))
            if p == "/api/ollama/status":
                return self._json(ollama_status())
            if p == "/api/ollama/chat":
                log("本地模型对话:", b.get("model"), "在途", inflight())
                return self._json(ollama_guard(ollama_chat, b))
            if p == "/api/ollama/generate":
                log("本地模型生成(训练):", b.get("model"), "在途", inflight())
                return self._json(ollama_guard(ollama_generate, b))
            if p == "/api/kb/import":
                log("知识库导入:", b.get("name"))
                return self._json(kb_import(b))
            if p == "/api/kb/enrich":
                mdl = (b.get("model") or "").strip()
                if not mdl:
                    try:
                        st = ollama_status()
                        for m in st.get("models", []):
                            if m.get("thinking") and "35b" not in m.get("name", "") and "56" not in str(m.get("params", "")):
                                mdl = m.get("name", "")
                                break
                        if not mdl and st.get("models"):
                            mdl = st["models"][0].get("name", "")
                    except Exception:
                        pass
                bb = dict(b); bb["model"] = mdl
                log("外部知识补全:", len(b.get("topics") or []), "主题, 模型", mdl or "无")
                return self._json(kb_enrich(bb))
            if p == "/api/image/generate":
                log("人物图片生成:", b.get("mode"), b.get("model"))
                return self._json(image_generate(b))
            if p == "/api/prompt/translate":
                log("绘图提示词翻译:", b.get("model") or "fallback")
                return self._json(ollama_guard(prompt_translate, b))
            return self._json({"ok": False, "note": "未知接口"}, 404)
        except Exception as ex:
            return self._json({"ok": False, "note": str(ex)[:300]}, 200)


def local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]; s.close(); return ip
    except Exception:
        return "127.0.0.1"


def _safe_stdout():
    """v8.5.2：后台/守护方式拉起时 stdout 管道可能已关闭，print 会抛
    OSError [Errno 22]。启动即探测，不可写就把 stdout/stderr 重定向到日志文件，
    保证启动横幅与所有 print 永不崩溃。"""
    try:
        sys.stdout.write(" "); sys.stdout.flush()
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
        return
    except Exception:
        pass
    class _FileSink:
        def __init__(self, path):
            self.path = path
        def write(self, s):
            try:
                d = os.path.dirname(self.path)
                if d and not os.path.isdir(d):
                    os.makedirs(d, exist_ok=True)
                with open(self.path, "a", encoding="utf-8") as f:
                    f.write(str(s))
            except Exception:
                pass
        def flush(self):
            pass
        def reconfigure(self, *a, **k):
            pass
        def isatty(self):
            return False
    sink = _FileSink(LOG_FILE)
    try:
        sys.stdout = sink
        sys.stderr = sink
    except Exception:
        pass


def main():
    global OLLAMA_HOST
    _safe_stdout()
    # EXE 控制台默认 GBK，强制 UTF-8 避免中文/符号输出崩溃
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    ap = argparse.ArgumentParser(description="人物觉醒工作台 · 网络桥接")
    ap.add_argument("--port", type=int, default=8791)
    ap.add_argument("--ollama", default=OLLAMA_HOST, help="本机 Ollama 地址，默认 http://127.0.0.1:11434")
    ap.add_argument("--open", action="store_true", help="启动后自动打开浏览器（EXE 双击模式）")
    ap.add_argument("--selfheal", action="store_true", help="一键自修复：诊断并修复启动端/主程序，然后退出（不需启动服务）")
    a = ap.parse_args()
    OLLAMA_HOST = a.ollama.rstrip("/")
    if a.selfheal:
        # 独立修复模式：页面打不开、桥接起不来时也能用（双击桌面「一键修复.bat」）
        print("=" * 66)
        print(" 人物觉醒工作台 · 一键自修复（独立模式）")
        print("=" * 66)
        r = selfheal_repair()
        for it in r["before"]["items"]:
            print("  %s %s：%s" % ("[OK]" if it["ok"] else "[!!]", it["name"], it["detail"]))
        print("-" * 66)
        for ac in r["actions"]:
            print("  修复动作 %s：%s — %s" % (ac["name"], "成功" if ac["ok"] else "失败", ac["detail"][:120]))
        print("-" * 66)
        print("  结果：%s" % ("全部正常 / 已修复" if r["ok"] else "仍有项目需关注（见上）"))
        print("=" * 66)
        return
    ip = local_ip()
    st = ollama_status()
    print("=" * 66)
    print(" 人物觉醒工作台 v8.5.4 · 网络桥接已启动（零第三方依赖，超时保护 + 守护自启）")
    print("  v8.5.4 新增：数据文件自愈 + 代理降级 + 写盘节流；v8.5.3: 一键自修复（页面「一键修复」按钮 / 桌面「一键修复.bat」）；/api/selfheal 诊断端点。")
    print("  v8.5.2 修复：日志 stdout 失效免疫（后台/守护启动不再让补全/对话/导入误报失败）；联网摘要去噪。")
    print("=" * 66)
    print("  本机：      http://127.0.0.1:%d" % a.port)
    print("  手机/其他设备（同一 WiFi）：http://%s:%d" % (ip, a.port))
    print("  本地 Ollama：" + OLLAMA_HOST + ("  [OK] 已连接 v" + st["version"] + "，" + str(len(st["models"])) + " 个模型"
                                          if st.get("ok") else "  [--] 未连接（" + st.get("note", "")[:60] + "）"))
    if st.get("ok") and st["models"]:
        print("  可用模型：" + "、".join(m["name"] for m in st["models"][:8]))
    print("  桥接已开放 /api/ollama/chat 与 /api/ollama/generate：对话与自我训练走本地大模型。")
    print("  v7.0 迭代：全按钮点击反馈修复（静默守卫补全 + 异常兜底 + 步骤条显示切换）。")
    print("  v6.9 迭代：三类知识库（手动/自有/外部）+ 按人物设定线索联网补全外部知识 + 本地大模型一键出图。")
    print("  防卡顿：对话 %ds / 生成 %ds / 检索 %ds 超时；模型并发上限 %d；/api/health 可查在途数。"
          % (OLLAMA_TIMEOUT_CHAT, OLLAMA_TIMEOUT_GENERATE, SEARCH_DEADLINE, OLLAMA_SLOTS))
    print("  负载保护：自我训练默认 50 轮；连续生成至少间隔 %.2fs，前端另有轮间让出与 8 分钟上限。" % GEN_MIN_GAP)
    print("  也可直接双击「人物觉醒工作台.html」离线使用（搜索/下载/本地模型需本桥接）。")
    print("  原文与角色语料只在本地处理，不上传。Ctrl+C 退出。")
    print("=" * 66)
    try:
        srv = ThreadingHTTPServer(("0.0.0.0", a.port), Handler)
    except OSError as ex:
        print("[错误] 无法监听端口 %d：%s" % (a.port, ex))
        print("       多半是已有另一个工作台实例在运行，或端口被其他程序占用。")
        print("       若服务已存在，直接打开 http://127.0.0.1:%d/ ；否则改用 --port 8792。" % a.port)
        return
    srv.daemon_threads = True
    threading.Thread(target=pulse_loop, daemon=True).start()
    print("  角色常驻：档案落盘 " + ROSTER_FILE + "；自主进化守护已启动（默认每 %d 分钟让一个角色独自想通一件事，可暂停）。"
          % _pulse_config().get("interval_min", 45))
    # EXE 打包环境默认自动开浏览器（双击即用）；源码运行需显式 --open
    if a.open or getattr(sys, "frozen", False) or getattr(sys, "_MEIPASS", None):
        def _open_later():
            time.sleep(1.0)
            try:
                import webbrowser
                webbrowser.open("http://127.0.0.1:%d/" % a.port)
            except Exception:
                pass
        threading.Thread(target=_open_later, daemon=True).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n已退出")
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
