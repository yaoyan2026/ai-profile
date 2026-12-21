// v8.5.2 回归：外部知识补全端点 + stdout 失效免疫（根因：log 的 print 抛 OSError 22 冒泡到路由层）
// 用法：node test-enrich.js
const http = require('http');
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  console.log((cond ? "  ✓ " : "  ✗ ") + name + (extra ? " — " + extra : ""));
  cond ? pass++ : fail++;
}

function post(path, body, timeoutMs) {
  return new Promise((resolve) => {
    const data = Buffer.from(JSON.stringify(body), 'utf8');
    const req = http.request({ host: '127.0.0.1', port: 8791, path, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': data.length } }, res => {
      let buf = '';
      res.on('data', d => buf += d);
      res.on('end', () => { try { resolve(JSON.parse(buf)); } catch (e) { resolve({ raw: buf }); } });
    });
    req.on('error', e => resolve({ netError: e.message }));
    req.setTimeout(timeoutMs || 130000, () => { req.destroy(); resolve({ timeout: true }); });
    req.write(data); req.end();
  });
}
function get(path) {
  return new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port: 8791, path }, res => {
      let buf = ''; res.on('data', d => buf += d);
      res.on('end', () => { try { resolve(JSON.parse(buf)); } catch (e) { resolve({ raw: buf }); } });
    }).on('error', e => resolve({ netError: e.message }));
  });
}

(async () => {
  console.log("=== 0. 桥接在线 ===");
  const health = await get('/api/health');
  const online = !!(health && health.ok);
  ok("桥接 health 返回 ok", online, health && health.version || (health && health.netError) || "");
  if (!online) {
    console.log("\n桥接未运行，跳过端点测试。请先启动：python 网络桥接.py --port 8791");
    console.log("结果: ⚠️ 桥接未运行（无法测端点）");
    process.exit(0);
  }

  console.log("\n=== 1. 关键回归：log 端点不再因 stdout 失效而失败 ===");
  // /api/ollama/chat 一定会 log；此前因 log 抛 OSError 22 直接返回该错误。
  // 现在即使 Ollama 未运行，也应返回正常的 Ollama 连接错误，而非 Errno 22。
  const chat = await post('/api/ollama/chat', {
    model: 'qwen3.8-9b-abliterated:fixed',
    messages: [{ role: 'user', content: '只回复OK' }], num_predict: 8
  }, 40000);
  const note = String(chat.note || '');
  ok("chat 端点不再返回 [Errno 22]", note.indexOf('Errno 22') < 0, "note=" + note.slice(0, 60));
  ok("chat 端点返回结构正常（ok 字段存在）", typeof chat.ok === 'boolean');

  console.log("\n=== 2. 外部知识补全端点 ===");
  const enrich = await post('/api/kb/enrich', {
    topics: [{ topic: '四书五经', query: '四书五经 简介 常识' }], character: '沈砚舟'
  }, 130000);
  ok("补全端点 ok=true", enrich.ok === true, "note=" + (enrich.note || '').slice(0, 50));
  ok("返回 items 非空", Array.isArray(enrich.items) && enrich.items.length > 0,
     enrich.items ? enrich.items.length + " 项" : "");
  if (enrich.items && enrich.items.length) {
    const it = enrich.items[0];
    ok("item 含 topic/text/source", !!(it.topic && it.text && it.source),
       "source=" + it.source);
    ok("正文够长（≥30 字）", String(it.text || '').length >= 30, String(it.text || '').length + " 字");
    ok("正文无乱码块", !/[\u00c0-\u00ff\u0080-\u009f]{3,}/.test(it.text || ''));
    ok("正文无「阅读更多」噪声", (it.text || '').indexOf('阅读更多') < 0);
  }

  console.log("\n=== 结果 ===");
  console.log(fail === 0 ? "✅ 补全端点与 stdout 免疫回归全部通过" : "❌ " + fail + " 项失败");
  console.log("（" + pass + "/" + (pass + fail) + "）");
  process.exit(fail === 0 ? 0 : 1);
})();
