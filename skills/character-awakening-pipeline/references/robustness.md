# 防卡顿健壮性契约（v6.2）

> 本文件是**硬性规范**：流水线产出的每一个单文件人格程序、以及配套工作台/桥接端，都必须满足。
> 目的：杜绝浏览器「页面无响应」。这类故障几乎从不来自算力，而来自**请求挂起与状态锁未复位**。

## 1 · 真实故障复盘（2026-12-18）

用户在浏览器使用接通本地 Ollama 的工作台时多次遇到页面无响应。逐层排查结论：

| 现象 | 根因 | 为什么表现为「无响应」 |
| --- | --- | --- |
| 点发送/训练后长时间转圈 | 传输层 `postJSON` 默认 **300 秒**超时；服务端 `OLLAMA_TIMEOUT=300` | 模型冷启动、被占用或卡死时，UI 要等满 5 分钟才报错 |
| 搜索/下载点一次就不动 | 前端 `api()` 的 `fetch` **完全没有 signal**；服务端多引擎检索最坏可串行到 300 秒 | 按钮一直 disabled，页面看起来死掉 |
| 后续点击全部失效 | `send()` 的 `busy` 只在正常路径复位；训练编排 `runTraining()` **没有 finally** | 一次异常后锁永久残留，「点了没反应」 |
| 越用越卡 | `ThreadingHTTPServer` 无并发上限，Ollama 自身会串行排队 | 请求堆积，连 `/api/ping` 与首页静态资源都变慢 |
| 偶发白屏/断连异常 | `do_GET` 无异常兜底；socket 无超时 | 客户端断开时 BrokenPipe 打穿线程，半开连接长期占线程 |

**排除项**：90 万字原文的两阶段同步计算仅 0.34 秒，蒸馏/觉醒的 CPU 开销不是瓶颈。不要为此盲目引入 Web Worker，真正的病在 I/O。

## 2 · 七条硬契约

### 2.1 分层超时，任何 fetch 不得无 signal
| 场景 | 上限 |
| --- | --- |
| 引擎探测 / `api/tags` / `api/ping` | 6 s（ping 1.5 s） |
| 对话生成 `api/ollama/chat` | 45 s（前端）/ 90 s（服务端） |
| 训练生成 `api/ollama/generate` | 60 s（前端）/ 120 s（服务端） |
| 联网检索与下载 | 90 s 整体时间盒 |
| 在线兼容 API | 45 s |

用 `AbortController` + `setTimeout` 实现，不依赖 `AbortSignal.timeout`（兼容性）。超时必须覆盖到**读响应体**：`await r.json()` 也要在 try 内，否则只给首字节、body 一直不结束仍会挂住。

### 2.2 可中断贯穿到底
`AbortController` 的 signal 要从 UI 事件一直传到 `fetch`：停止训练、强制恢复、页面卸载、对话取消都调用 `abort()`。排队中的任务在被取出时先检查 `signal.aborted` 再决定要不要发请求。

### 2.3 并发上限与优先级
- 前端：生成请求串行化（`maxConcurrent=1`），队列按优先级排序，**对话优先于训练**，避免训练把对话堵住。
- 服务端：到 Ollama 的生成请求并发 ≤2（`BoundedSemaphore`），超限 `acquire(timeout=6)` 失败即**快速回绝**，不排队等待。
- 探测类轻量 GET 不占生成槽位，保证 `/api/ping`、`/api/health` 永远秒回。

### 2.4 锁必须在 finally 复位
所有 async 编排（发送、训练、搜索、下载、探测）一律：
```
busy = true; disable(按钮);
try { ... } finally { busy = false; enable(按钮); controller = null; }
```
catch 分支里的兜底代码本身也要再包一层 try，防止「兜底也抛错」导致锁不释放。

### 2.5 自动降级，不让用户干等
- 单次模型失败 → 内置检索重组语料兜底，并 toast 说明。
- **连续失败 2 次** → 自动把引擎切到 `corpus`（离线），后续不再每次等满超时；用户可手动重新连接。
- 服务端超并发 → 返回 `ok:false` 与可读 note，前端按失败处理走降级。

### 2.6 存活看门狗与强制恢复
- 2 秒心跳：显示通道忙闲（在途数/排队数）；若距上次心跳 >8 秒，说明主线程曾被阻塞，自动清理在途任务并提示。
- 顶部常驻「强制恢复」按钮：中断全部在途请求、解除所有按钮禁用、复位 `busy`。
- 监听 `unhandledrejection`：不让未捕获的 Promise 异常演变成静默死锁。

### 2.7 服务端兜底
`do_GET` / `do_POST` 外层异常兜底（忽略 BrokenPipe/ConnectionReset）；`setup()` 里 `connection.settimeout(30)`；首页读盘缓存 + mtime 失效；`/api/health` 暴露在途数、槽位、各超时值；`/api/ping` 始终轻量。

## 3 · 代码范式（产出程序必须内嵌）

```js
const NET = {probe:6000, chat:45000, api:45000};
let _fails = 0, _ctrl = null;
async function fetchJSON(url, opt, ms){
  ms = ms || NET.chat;
  const c = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  _ctrl = c; let t = null, j = null;
  if (c) t = setTimeout(() => { try { c.abort(); } catch(e){} }, ms);
  try {
    const r = await fetch(url, Object.assign({}, opt, c ? {signal: c.signal} : {}));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    j = await r.json();                       // 超时覆盖到读 body
  } catch(e) {
    throw new Error(c && c.signal.aborted
      ? '请求超时或已取消（' + Math.round(ms/1000) + '秒）'
      : '网络失败：' + e.message);
  } finally { if (t) clearTimeout(t); _ctrl = null; }
  return j;
}
function cancelCurrent(){ if (_ctrl) { try { _ctrl.abort(); } catch(e){} } }
// 连续失败降级
if (ENG.kind !== 'corpus') {
  try { r = await llmReply(...); _fails = 0; }
  catch(e) { _fails++; if (_fails >= 2) ENG.kind = 'corpus'; r = corpusReply(...); }
}
```

## 4 · 发布前自检清单

- [ ] 全文搜索 `fetch(`，逐个确认带 `signal` 或有等价超时封装。
- [ ] 全文搜索 `busy` / `disabled` / `running`，逐个确认在 `finally` 复位。
- [ ] 用「接受连接但不响应」的假服务测一次：确认在设定上限内报错并解锁（而非等到 300 秒）。
- [ ] 并发打 4 个生成请求：确认在途数封顶、`/api/ping` 仍 <10 ms、超限请求快速回绝。
- [ ] 训练中点「停止」：确认当前请求立即中断、按钮立即可用、已得语料保留。
- [ ] 触发一次模型不可用（停掉 Ollama）：确认连续 2 次后自动降级、后续对话不等待。
- [ ] `node --check` 产出内联 JS；`python3 -m py_compile` 桥接端；`verify_v6.py` 的 G7 健壮性项全过。
- [ ] 浏览器实测完整流程：探测 → 蒸馏 → 觉醒 → 自我训练 → 对话 → 强制恢复。

## 5 · 与既有门禁的关系

`gate_g7` 在 v6.2 增加健壮性硬校：产出 HTML 中必须出现 `AbortController`、`fetchJSON`、`cancelCurrent`、`_fails`、`NET = {`，缺任一项**编译失败**。外部复核脚本 `scripts/verify_v6.py` 同步检查。这样"防卡顿"不再依赖发布者记忆，而是流水线的一部分。
