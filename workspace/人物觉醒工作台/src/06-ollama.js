/* ============================================================
 * 人物觉醒工作台 v6.1 · 06 本地 Ollama 通道 + 自我训练语料
 * 零第三方依赖。桥接优先（绕开 CORS），纯本地打开时尝试直连 11434。
 * 关键：本机多为 thinking 模型，一律传 think:false，否则 content 为空。
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const O = AW.Ollama = {};
  const HOST = "http://127.0.0.1:11434";

  O.DEFAULT_HOST = HOST;
  O.VERSION = "8.0.0";

  /* ============================================================
   * 传输层 v6.2：分层超时 + 可中断 + 串行化并发
   * 旧版 postJSON 默认 300 秒超时且无并发上限：模型冷启动/卡死时
   * 请求长期挂起，UI 一直等待，表现为「页面无响应」。
   * 现在：探测 6s / 对话 45s / 生成 60s；对话优先于训练；可随时取消。
   * ============================================================ */
  const NET = {
    timeouts: { probe: 6000, ping: 5000, chat: 45000, generate: 60000 },
    maxConcurrent: 1,          // 本机 Ollama 同时只跑一个生成请求，避免排队堆积
    active: 0, queue: [], controllers: new Set(), seq: 0
  };
  O.NET = NET;

  function abortable(ms, outer) {
    const c = new AbortController();
    let done = false, timer = null;
    const finish = () => {
      if (done) return; done = true;
      if (timer) clearTimeout(timer);
      NET.controllers.delete(c);
      if (outer) { try { outer.removeEventListener("abort", onOuter); } catch (e) {} }
    };
    const onOuter = () => { try { c.abort(); } catch (e) {} finish(); };
    timer = setTimeout(() => { try { c.abort(); } catch (e) {} finish(); }, ms);
    if (outer) {
      if (outer.aborted) onOuter();
      else outer.addEventListener("abort", onOuter, { once: true });
    }
    c.signal.addEventListener("abort", finish, { once: true });
    NET.controllers.add(c);
    return { signal: c.signal, done: finish };
  }
  function abortErr(a, ms, orig) {
    if (a.signal.aborted) return new Error("请求已取消或超时（上限 " + Math.round(ms / 1000) + " 秒）");
    return new Error("网络请求失败：" + String(orig || "").slice(0, 80));
  }
  async function request(url, opt, ms, outer) {
    ms = ms || NET.timeouts.probe;
    const a = abortable(ms, outer);
    let r, txt;
    try { r = await fetch(url, Object.assign({}, opt, { signal: a.signal })); }
    catch (e) { a.done(); throw abortErr(a, ms, e.message); }
    try { txt = await (r.ok ? r.text() : r.text().then(t => { throw new Error("HTTP " + r.status + " " + t.slice(0, 140)); })); }
    catch (e) { a.done(); if (/^HTTP /.test(e.message)) throw e; throw abortErr(a, ms, e.message); }
    a.done();
    if (txt.length > 4 * 1024 * 1024) throw new Error("响应体过大，已丢弃");
    try { return JSON.parse(txt); } catch (e) { throw new Error("响应不是合法 JSON"); }
  }
  /* 串行化：对话优先（0）于训练（1），外部 signal 可立刻取消排队中的任务。
     v6.8：新增「排队超时」——对话请求若因训练占用而排队超过 12s，主动拒绝并让上层
     降级到离线应答，避免用户点了发送后一直等待、页面看似「无响应」。 */
  const QUEUE_TIMEOUT = 12000;
  function withSlot(fn, priority, outer) {
    return new Promise((resolve, reject) => {
      const job = { fn, resolve, reject, priority: priority || 0, id: ++NET.seq, signal: outer,
        queuedAt: Date.now(), timer: null };
      job.timer = setTimeout(() => {
        const i = NET.queue.indexOf(job);
        if (i >= 0) {
          NET.queue.splice(i, 1);
          try { reject(new Error("本地模型正忙，排队超时，已用离线应答")); } catch (e) {}
        }
      }, QUEUE_TIMEOUT);
      NET.queue.push(job);
      NET.queue.sort((a, b) => a.priority - b.priority || a.id - b.id);
      pump();
    });
  }
  function pump() {
    while (NET.active < NET.maxConcurrent && NET.queue.length) {
      const job = NET.queue.shift();
      if (job.timer) clearTimeout(job.timer);   // v6.8：出队即取消排队计时
      if (job.signal && job.signal.aborted) { job.reject(new Error("请求已取消")); continue; }
      NET.active++;
      Promise.resolve().then(job.fn).then(job.resolve, job.reject).finally(() => { NET.active--; pump(); });
    }
  }
  O.cancelAll = function () {
    NET.queue.splice(0).forEach(j => { if (j.timer) clearTimeout(j.timer); try { j.reject(new Error("请求已取消")); } catch (e) {} });
    NET.controllers.forEach(c => { try { c.abort(); } catch (e) {} });
    NET.controllers.clear();
    return true;
  };
  O.netInfo = function () {
    return { active: NET.active, queued: NET.queue.length, timeouts: Object.assign({}, NET.timeouts) };
  };

  function getJSON(url, ms, outer) { return request(url, { method: "GET" }, ms || NET.timeouts.probe, outer); }
  function postJSON(url, body, ms, outer) {
    return request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
      ms || NET.timeouts.chat, outer);
  }

  /* ---------- 模型推荐：中文对白、体量适中、冷启动快 ---------- */
  O.rank = function (models) {
    const score = m => {
      const n = String(m.name || "").toLowerCase(), p = parseFloat(m.params || "") || 0;
      let s = 0;
      if (/qwen|gemma|glm|deepseek|yi|baichuan|llama/i.test(n)) s += 2;
      if (p >= 7 && p <= 14) s += 8;              // 7–14B：中文角色对白的最佳体量
      else if (p >= 3 && p < 7) s += 3;           // 3B 级快但复读多，作「快速训练」备选
      else if (p > 14 && p <= 36) s += 2;
      else if (p > 36) s -= 6;                    // 超大模型冷启动过慢
      if (!m.thinking) s += 1;                    // think:false 已能关思考，非 thinking 只是略快
      if (/instruct|chat|abliterated|uncensored/i.test(n)) s += 1;
      if (/embed|vision|audio|tts|coder|code|guard/i.test(n)) s -= 6;
      if (/studio-|shortvideo|编导/i.test(n)) s -= 3;  // 被定制成特定用途的模型不通用
      return s;
    };
    return (models || []).slice().sort((a, b) => score(b) - score(a));
  };

  /* ---------- 探测：桥接 → 直连（多候选 + CORS 诊断）v6.8 ---------- */
  /* 单文件 file:// 打开时，浏览器直连 127.0.0.1:11434 会被 Ollama 以
     Origin: null 拒绝（403），这是「本地模型连不上」的最常见原因。
     对策：① 桥接优先（桥接同源转发，无 CORS 问题）；
           ② 直连支持多个候选地址与自定义地址；
           ③ 403 时给出可操作的诊断，指引启动「网络桥接」。 */
  O.DEFAULT_HOSTS = [HOST, "http://localhost:11434"];
  const inPage = (typeof location !== "undefined") && /^https?:$/.test(location.protocol);

  function corsHint(e) {
    const m = String((e && e.message) || e || "");
    if (/403|Forbidden/i.test(m)) {
      return "浏览器直连被拒（403）：单文件双击打开时 Origin 为 null，Ollama 默认拒绝。请启动同目录「网络桥接」后改用 http://127.0.0.1:8791/ 打开，或在 Ollama 环境里设置 OLLAMA_ORIGINS=* 后重启。";
    }
    if (/Failed to fetch|NetworkError|Load failed|网络请求失败/i.test(m)) {
      return "浏览器无法连接该地址：可能是 Ollama 未启动、端口不同，或 file:// 跨域被拦截。请启动「网络桥接」，或在下方填写正确的 Ollama 地址后重试。";
    }
    return m || "连接失败";
  }

  O.detect = async function (bridge, host, signal) {
    const diag = [];
    // ① 桥接优先：同源转发，无 CORS 问题（最可靠）
    if (bridge) {
      try {
        const j = await getJSON(bridge + "/api/ollama/status", NET.timeouts.probe, signal);
        if (j && j.ok) return { ok: true, via: "bridge", base: bridge, host: j.host || host || HOST,
          version: j.version || "", models: O.rank(j.models || []),
          note: "经网络桥接连接本机 Ollama v" + (j.version || "?") };
        if (j && j.note) diag.push("桥接：" + j.note);
      } catch (e) { if (signal && signal.aborted) throw e; diag.push("桥接探测失败：" + e.message); }
    }
    // ② 直连候选：自定义地址优先，其次默认地址。http 页面直连本机通常可行；file:// 多为 403。
    const hosts = [];
    const add = h => { h = String(h || "").trim().replace(/\/$/, ""); if (/^https?:\/\//i.test(h) && hosts.indexOf(h) < 0) hosts.push(h); };
    add(host);
    O.DEFAULT_HOSTS.forEach(add);
    let lastErr = "";
    for (const h of hosts) {
      try {
        const v = await getJSON(h + "/api/version", NET.timeouts.probe, signal);
        const t = await getJSON(h + "/api/tags", NET.timeouts.probe, signal);
        const models = (t.models || []).map(m => ({
          name: m.name || m.model || "", size: m.size || 0,
          params: (m.details || {}).parameter_size || "", family: (m.details || {}).family || "",
          capabilities: m.capabilities || [], thinking: (m.capabilities || []).indexOf("thinking") >= 0
        }));
        return { ok: true, via: "direct", base: h, host: h, version: v.version || "",
          models: O.rank(models), note: "浏览器直连本机 Ollama v" + (v.version || "?") + "（" + h + "）" };
      } catch (e) {
        if (signal && signal.aborted) throw e;
        lastErr = e.message || "连接失败";
      }
    }
    const note = "未检测到本机 Ollama。" + corsHint(lastErr) +
      (diag.length ? "｜" + diag.join("；") : "") +
      (!inPage ? "｜当前为本地文件打开，推荐启动「网络桥接」后访问 http://127.0.0.1:8791/ 。" : "");
    return { ok: false, via: "", base: "", host: host || HOST, version: "", models: [], note, diag };
  };

  /* ---------- 多轮对话 ---------- */
  O.chat = async function (conn, args) {
    args = args || {};
    if (!conn || !conn.ok) throw new Error("本地模型未连接");
    const model = args.model || (conn.models[0] || {}).name;
    if (!model) throw new Error("没有可用模型");
    /* v8.5：长文（整场戏/完整角色/小说片段）允许单独指定更长的等待上限 */
    const chatMs = Math.max(1000, Number(args.timeout) || NET.timeouts.chat);
    return withSlot(async () => {
      if (conn.via === "bridge") {
        const j = await postJSON(conn.base + "/api/ollama/chat", {
          model, system: args.system || "", messages: args.messages || [],
          options: args.options || {}, num_predict: args.num_predict || 320
        }, chatMs, args.signal);
        if (!j.ok) throw new Error(j.note || "本地模型返回空内容");
        return j;
      }
      const msgs = [];
      if (args.system) msgs.push({ role: "system", content: args.system });
      (args.messages || []).forEach(m => { if (m && m.content) msgs.push({ role: m.role, content: m.content }); });
      const j = await postJSON(conn.host + "/api/chat", {
        model, stream: false, think: false, messages: msgs,
        options: Object.assign({ temperature: 0.85, num_predict: args.num_predict || 320 }, args.options || {})
      }, chatMs, args.signal);
      const c = String((j.message || {}).content || "").trim();
      if (!c) throw new Error("模型返回空内容（可换非 thinking 模型）");
      return { ok: true, content: c, model: j.model, eval_count: j.eval_count,
        seconds: Math.round((j.total_duration || 0) / 1e8) / 10 };
    }, 0, args.signal);   // 对话优先级最高，不被训练堵住
  };

  /* ---------- 单段生成（训练用） ---------- */
  O.generate = async function (conn, args) {
    args = args || {};
    if (!conn || !conn.ok) throw new Error("本地模型未连接");
    const model = args.model || (conn.models[0] || {}).name;
    if (!model) throw new Error("没有可用模型");
    return withSlot(async () => {
      let j;
      if (conn.via === "bridge") {
        j = await postJSON(conn.base + "/api/ollama/generate", {
          model, system: args.system || "", prompt: args.prompt || "",
          options: args.options || {}, num_predict: args.num_predict || 600
        }, NET.timeouts.generate, args.signal);
        if (!j.ok) throw new Error(j.note || "本地模型返回空内容");
        return j;
      }
      const payload = { model, stream: false, think: false, prompt: args.prompt || "",
        options: Object.assign({ temperature: 0.9, num_predict: args.num_predict || 600 }, args.options || {}) };
      if (args.system) payload.system = args.system;
      j = await postJSON(conn.host + "/api/generate", payload, NET.timeouts.generate, args.signal);
      const c = String(j.response || "").trim();
      return { ok: !!c, content: c, model: j.model, eval_count: j.eval_count,
        seconds: Math.round((j.total_duration || 0) / 1e8) / 10, note: c ? "" : "模型返回空内容" };
    }, 1, args.signal);   // 训练优先级低于对话
  };

  /* ============================================================
   * 自我训练：让本地大模型基于「觉醒后的人格」自动扩写对白语料
   * 语料用于：① 对话时的 few-shot 口吻校准；② 离线引擎的检索语料
   * 不改写人格锚、不改写这一生，只增「说法」层
   * ============================================================ */
  const META_NOISE = ["作为一", "根据设定", "根据以", "设定说明", "格式", "以下是", "下面是", "我明白了",
    "好的，", "明白了，", "首先", "其次", "总之", "需要注意的是", "示例", "样例", "输出如下",
    "Thinking", "Let me", "Answer:", "Question:", "Here is", "I will", "As an AI",
    "系统提示", "提示词", "角色设定", "扮演", "旁白", "解释", "注意：", "（注", "注：", "AI", "模型",
    "JSON", "```", "问：", "答：", "问=>", "答=>"];
  const ADVISOR = ["建议您", "希望这", "如有需要", "随时告诉我", "很高兴为您", "我可以帮", "请问还有",
    "让我们一起", "总体来说", "综上所述", "祝您", "感谢您的"];
  const EN_WORDS = /[A-Za-z]{4,}/;

  O.isMeta = function (s) {
    s = String(s || "");
    if (!s) return true;
    for (const w of META_NOISE) if (s.indexOf(w) >= 0) return true;
    for (const w of ADVISOR) if (s.indexOf(w) >= 0) return true;
    if (EN_WORDS.test(s)) return true;
    const zh = (s.match(/[\u4e00-\u9fa5]/g) || []).length;
    return zh < 3 && s.length > 6;   // 中文过少，多半是格式说明或英文幻觉
  };

  O.clean = function (s) {
    s = String(s || "").trim()
      .replace(/^[\s\-·•*\d\.、）)]+/, "")
      .replace(/^[「『"']|["'」』]$/g, "")
      .replace(/^\s*(问|答|Q|A|Q:|A:)\s*[:：=>]\s*/i, "")
      .replace(/\s+/g, " ").trim();
    if (s.length > 60) s = s.slice(0, 60).replace(/[，、；：]$/, "") + "…";
    return s;
  };

  const FILLER = /^(是|是的|对|嗯|好|好的|不知道|不清楚|没有|不是|可以|也许|大概|可能|随便|都行)[。！？，…\s]*$/;
  const zhCount = s => (String(s || "").match(/[\u4e00-\u9fa5]/g) || []).length;

  O.parsePairs = function (text) {
    const out = [], seen = new Set();
    const lines = String(text || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    const take = (q, a) => {
      q = O.clean(String(q).replace(/^问\s*[:：]\s*/, "").replace(/答\s*[:：].*$/, ""));
      a = O.clean(String(a).replace(/^答\s*[:：]\s*/, ""));
      if (!q || !a || q.length > 30 || a.length > 62) return;
      // 挡掉「问=>答」这类字面格式行、占位词与敷衍复读
      if (zhCount(q) < 3 || zhCount(a) < 4) return;
      if (FILLER.test(a) || FILLER.test(q)) return;
      if (O.isMeta(q) || O.isMeta(a)) return;
      if (q === a || seen.has(a)) return;
      seen.add(a);
      out.push({ q, a });
    };
    for (let i = 0; i < lines.length; i++) {
      // 兼容编号、列表符号、「问：」「答：」等常见前缀
      let L = lines[i].replace(/^\s*(?:\d+[.)、]|[-*·>])\s*/, "").trim();
      if (!L || L.length > 160) continue;
      let q = "", a = "";
      if (L.indexOf("=>") >= 0) { const p = L.split("=>"); q = p[0]; a = p.slice(1).join("=>"); }
      else if (L.indexOf("||") >= 0) { const p = L.split("||"); q = p[0]; a = p.slice(1).join("||"); }
      else if (/^问\s*[:：]/.test(L) && /答\s*[:：]/.test(L)) {
        const p = L.split(/答\s*[:：]/); q = p[0].replace(/^问\s*[:：]/, ""); a = p.slice(1).join("答：");
      }
      else if (/^问\s*[:：]/.test(L) && i + 1 < lines.length && /^答\s*[:：]/.test(lines[i + 1])) {
        q = L.replace(/^问\s*[:：]/, ""); a = lines[i + 1].replace(/^答\s*[:：]/, ""); i++;
      }
      else continue;
      take(q, a);
    }
    return out;
  };

  const SITUATIONS = [
    "有人问起你的来历", "被人随口夸了一句", "被人不客气地催", "雨夜里两个人闲坐",
    "谈起一件舍不得丢的旧物", "被问最怕什么", "有人要你改口", "说起一笔算不清的人情账",
    "被问这一生怎么过来的", "有人认真向你道谢", "遇上两件撞在一处的难事",
    "沉默了半晌之后开口", "被问为何不顺着人说话", "看见有人被冤枉",
    "被问平日是什么样的人", "说到往后打算怎么过", "被人问起名字", "听人说了一句客气过头的话"
  ];

  O.situations = SITUATIONS;

  O.trainingPrompts = function (cfg, rounds, kb) {
    const c = cfg || {};
    const p = [];
    const sig = (c.signature_lines || []).slice(0, 5).map(x => "「" + x + "」").join("");
    const prio = (c.priorities || []).slice(0, 3).join("；");
    const neg = (c.negative || []).slice(0, 3).join("；");
    const life = ((c.life && c.life.stages) || []).slice(0, 2)
      .map(s => s.stage + "：" + String(s.events || "").slice(0, 50)).join(" ");
    const sys = [
      "你是「" + (c.name || "此人") + "」，下面这些就是你本人，照着说话即可，不需要解释。",
      "【说话方式】" + String(c.speech || (c.system || "").slice(0, 160)),
      "【标志性短句】" + sig,
      "【决策优先级】" + prio,
      "【绝不会做的事】" + neg,
      "【我这一生】" + life,
      "【硬约束】只用中文；不解释设定；不提 AI、模型、提示词、格式；不用现代书面腔与客服腔；" +
        "答话简短，句尾可往下沉，可带半截话或小动作，不把话说满。"
    ].join("\n");
    /* v6.4：默认 50 轮自我训练（原 100 轮会让本机大模型长时间连续满载，
       易触发电源/散热保护而意外断电）。上限收紧到 50，仍用错步轮换情境顺序，
       让训练不至于反复只写同 18 个角度；每轮提示里带上轮次以鼓励换角度。 */
    const n = Math.max(1, Math.min(50, Number(rounds) || 50));
    for (let i = 0; i < n; i++) {
      const s = SITUATIONS[(i * 7 + Math.floor(i / SITUATIONS.length)) % SITUATIONS.length];
      /* v6.5：每轮从知识库检索与情境相关的片段，注入本轮 System；
         无命中则错步轮转，长程训练能覆盖不同资料而不反复只取同一段。 */
      let sysI = sys, kbHint = "", kbRef = null;
      if (kb && typeof kb.forSituation === "function") {
        const hit = kb.forSituation(s, i);
        if (hit) {
          const piece = String(hit.text || "").replace(/\s+/g, " ").trim().slice(0, 200);
          sysI += "\n【手边读过的资料 · 本轮可参考】" + piece +
            "\n【资料用法】这是读来的见识，不是你亲历的事；只在与情境相合时化用一处细节，用自己的口气，不报书名、不照抄、不解释出处。";
          kbHint = "可顺手化用资料里的一处见识，但别写成引经据典。\n";
          kbRef = { title: hit.title || "", score: hit.score || 0, id: hit.id || "" };
        }
      }
      p.push({
        tag: s,
        kb: kbRef,
        system: sysI,
        prompt: "第 " + (i + 1) + "/" + n + " 轮，情境：「" + s + "」。\n" +
          "用你自己的口吻写 3 组简短对白，每组一行，严格用「问=>答」格式，只写 3 行，不要编号、不要标题、不要引号。\n" +
          "问不超过 20 字，答不超过 40 字，只用中文。可带半截话、小动作或口头禅，但不解释含义；换一处旧物或换个角度，别把话说满。\n" +
          kbHint + "只输出这 3 行对白。"
      });
    }
    return p;
  };

  /* 训练报告（Markdown） */
  O.report = function (corpus, meta) {
    meta = meta || {};
    const L = [];
    L.push("# 自我训练报告 · " + (meta.name || ""));
    L.push("");
    L.push("> 训练在**觉醒之后**由本地大模型自动完成，只增「说法」层，不改写人格锚与这一生。");
    L.push("");
    L.push("| 项 | 值 |");
    L.push("| --- | --- |");
    L.push("| 引擎 | 本地 Ollama" + (meta.via ? "（" + meta.via + "）" : "") + " |");
    L.push("| 模型 | " + (meta.model || "—") + " |");
    L.push("| 轮次 | " + (meta.rounds || 0) + " 轮 |");
    L.push("| 新增语料 | " + corpus.length + " 组对白 |");
    L.push("| 过滤掉 | " + (meta.rejected || 0) + " 条（元文本／顾问腔／英文幻觉／重复） |");
    L.push("| 耗时 | " + (meta.seconds || 0) + " 秒 |");
    const kb = meta.kb;
    if (kb && kb.docs) L.push("| 知识库 | " + kb.docs + " 份资料 · " + kb.chunks + " 段 · 约 " + kb.chars +
      " 字 · 训练引用 " + (kb.trainRefs || 0) + " 次 |");
    L.push("");
    L.push("## 新增语料（已注入对话）");
    L.push("");
    if (corpus.length) corpus.forEach((x, i) => L.push((i + 1) + ". 问：" + x.q + "　→　答：" + x.a + (x.tag ? "　〔" + x.tag + "〕" : "")));
    else L.push("（本轮未取到合格语料，可换模型或增加轮次再试）");
    L.push("");
    L.push("## 说明");
    L.push("");
    L.push("- 语料作为 few-shot 注入对话的 System Prompt 之后，校准口吻；同时进入离线兜底引擎的检索池。");
    L.push("- 成长状态机照旧运作：会话中学到的偏好仍需因由与门控，训练语料不冒充会话经验。");
    L.push("- v6.5：每轮按情境从知识库检索一段资料注入提示词，只化用见识、不报书名、不冒充亲历；无知识库时本项为空。");
    L.push("- 语料只存于内存与本次导出的独立程序，不写入浏览器存储，不上传。");
    return L.join("\n");
  };

  if (typeof module !== "undefined" && module.exports) module.exports = O;
})(typeof window !== "undefined" ? window : globalThis);
