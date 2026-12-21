/* v6.9 连接层回归自检：桥接优先 / 直连多候选 / file:// 403 诊断 / 排队超时 */
global.window = global;
global.location = { protocol: "file:", origin: "null", port: "", pathname: "/x.html", search: "" };
require("./01-data.js");
require("./06-ollama.js");
const O = global.AW.Ollama;

let fail = 0;
const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const jsonRes = obj => ({ ok: true, status: 200, text: async () => JSON.stringify(obj) });

(async () => {
  console.log("=== 1. 版本与候选 ===");
  ok(O.VERSION === "8.0.0", "版本号 8.0.0");
  ok(O.DEFAULT_HOSTS.length >= 2, "直连多候选地址 " + O.DEFAULT_HOSTS.length + " 个");

  const realFetch = global.fetch;

  console.log("=== 2. 桥接优先 ===");
  global.fetch = async (u) => {
    if (String(u).indexOf("/api/ollama/status") >= 0) return jsonRes({ ok: true, version: "8.0.0",
      host: "http://127.0.0.1:11434", models: [{ name: "qwen3:8b", params: "8.2B" }] });
    return { ok: false, status: 404, text: async () => "{}" };
  };
  let c = await O.detect("http://127.0.0.1:8791");
  ok(c.ok && c.via === "bridge" && c.models[0].name === "qwen3:8b", "桥接探测成功并排序模型");

  console.log("=== 3. 桥接失败 → 直连兜底 ===");
  global.fetch = async (u) => {
    u = String(u);
    if (u.indexOf("/api/ollama/status") >= 0) return { ok: false, status: 500, text: async () => "{}" };
    if (u.indexOf("/api/version") >= 0) return jsonRes({ version: "0.40.24" });
    if (u.indexOf("/api/tags") >= 0) return jsonRes({ models: [{ name: "qwen3:8b", details: { parameter_size: "8.2B" } }] });
    return { ok: false, status: 404, text: async () => "{}" };
  };
  c = await O.detect("http://127.0.0.1:8791", "http://10.0.0.9:11434");
  ok(c.ok && c.via === "direct", "桥接失败后直连兜底成功");

  console.log("=== 4. file:// 全 403 → 可操作诊断 ===");
  global.fetch = async () => ({ ok: false, status: 403, text: async () => "Forbidden" });
  c = await O.detect("");
  ok(!c.ok, "全部失败时返回未连接");
  ok(/网络桥接|OLLAMA_ORIGINS|本地文件打开/.test(c.note), "诊断含可操作提示：" + c.note.slice(0, 60));
  ok(/403/.test(c.note), "诊断点明 403 CORS 根因");

  console.log("=== 5. 排队超时保护 ===");
  global.fetch = realFetch;
  const info = O.netInfo();
  ok(info.timeouts && info.timeouts.chat > 0, "分层超时配置存在 " + JSON.stringify(info.timeouts));

  console.log(fail ? "\n结果: ❌ " + fail + " 项失败" : "\n结果: ✅ 连接层全部通过");
  process.exit(fail ? 1 : 0);
})();
