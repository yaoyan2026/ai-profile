/* ============================================================
 * 人物觉醒工作台 v6 · 05 UI 编排
 * ============================================================ */
(function () {
  "use strict";
  const AW = window.AW, $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  let toastTimer;
  function toast(m) { const t = $("toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2100); }
  function download(name, text, mime) {
    const b = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast("已复制到剪贴板"); }
    catch (e) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast("已复制（兼容模式）"); }
  }

  /* ---------------- 极简 Markdown ---------------- */
  function inline(s) {
    return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }
  function md2html(md) {
    const lines = String(md || "").split("\n"), out = [];
    let inCode = false, inTable = false, inList = false;
    const closeList = () => { if (inList) { out.push("</ul>"); inList = false; } };
    const closeTable = () => { if (inTable) { out.push("</tbody></table>"); inTable = false; } };
    for (let i = 0; i < lines.length; i++) {
      const L = lines[i];
      if (/^```/.test(L)) { closeTable(); closeList(); out.push(inCode ? "</pre>" : '<pre><code>'); inCode = !inCode; continue; }
      if (inCode) { out.push(esc(L) + "\n"); continue; }
      if (/^\|/.test(L) && /\|/.test(lines[i + 1] || "") && /^\|[\s:|-]+\|/.test(lines[i + 1] || "")) {
        closeList(); closeTable(); inTable = true;
        const head = L.split("|").slice(1, -1).map(x => x.trim());
        out.push('<table><thead><tr>' + head.map(h => "<th>" + inline(h) + "</th>").join("") + "</tr></thead><tbody>");
        i++; continue;
      }
      if (inTable && /^\|/.test(L)) { out.push("<tr>" + L.split("|").slice(1, -1).map(x => "<td>" + inline(x.trim()) + "</td>").join("") + "</tr>"); continue; }
      closeTable();
      if (/^#{1,4}\s/.test(L)) { closeList(); const n = L.match(/^#+/)[0].length; out.push("<h" + n + ">" + inline(L.replace(/^#+\s*/, "")) + "</h" + n + ">"); continue; }
      if (/^>\s?/.test(L)) { closeList(); out.push("<blockquote>" + inline(L.replace(/^>\s?/, "")) + "</blockquote>"); continue; }
      if (/^\s*[-*]\s+/.test(L) || /^\s*\d+[.)、]\s+/.test(L)) {
        if (!inList) { out.push("<ul>"); inList = true; }
        out.push("<li>" + inline(L.replace(/^\s*(?:[-*]|\d+[.)、])\s+/, "")) + "</li>"); continue;
      }
      closeList();
      if (!L.trim()) { out.push("<p></p>"); continue; }
      out.push("<p>" + inline(L) + "</p>");
    }
    closeList(); closeTable(); if (inCode) out.push("</pre>");
    return out.join("\n").replace(/<p><\/p>/g, "").replace(/<pre><code>/g, "<pre>").replace(/<\/code><\/pre>/g, "</pre>");
  }

  /* ---------------- 全局状态 ---------------- */
  const S = { draft: null, original: null, result: null, chat: null, bridge: "", docTab: "appearance", draftTab: "preview",
    ollama: null, final: null, phase: "kb", maxPhase: 0, kbSkipped: false,
    portrait: null, portraitSpec: null, imgBusy: false, imgCtrl: null,
    training: { corpus: [], report: "", running: false, abort: false, controller: null, meta: {} } };
  const DOC = { appearance: "外貌与绘图提示词", character: "性格特点", biography: "人物小传",
    life: "人生经历", prompt: "人格 System Prompt", elements: "元素提取表（六类）",
    evidence: "成果依据（知识库 + 训练 + 对话）", draft: "蒸馏稿" };
  /* v6.5 严格顺序路径：觉醒 → ⑤ 知识库(1) → ⑥ 自我训练(2) → ⑦ 对话(3) → ⑧ 全新人物成果(4) */
  const PHASE = { kb: 1, train: 2, chat: 3, final: 4 };
  const PHASE_NAME = { kb: "⑤ 知识库", train: "⑥ 自我训练", chat: "⑦ 对话", final: "⑧ 全新人物成果" };

  function setStep(n) {
    document.querySelectorAll("#steps button").forEach(b => {
      const k = Number(b.dataset.step);
      b.classList.toggle("cur", k === n);
      b.classList.toggle("done", k < n);
    });
  }
  /* 阶段门控：未解锁的区块一律不显示，杜绝「跳过训练直接看成果」 */
  function setPhase(p) {
    const lv = PHASE[p]; if (!lv) return;
    if (lv > S.maxPhase) return;
    S.phase = p;
    $("cardKB").style.display = lv === 1 ? "block" : "none";
    $("cardTrain").style.display = lv === 2 ? "block" : "none";
    $("phaseChat").style.display = lv === 3 ? "block" : "none";
    $("phaseFinal").style.display = lv === 4 ? "block" : "none";
    const b = $("bPhase");
    b.textContent = "阶段：" + PHASE_NAME[p];
    b.className = "badge " + (lv === 1 ? "warn" : "on");
    setStep(lv + 4);
  }
  function tabs(container, cb) {
    $(container).addEventListener("click", e => {
      const b = e.target.closest("button[data-p]"); if (!b) return;
      $(container).querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
      cb(b.dataset.p);
    });
  }

  /* ---------------- 桥接探测 ---------------- */
  /* 所有桥接请求一律带超时与可取消信号：旧版 api() 无超时，
     搜索/下载一旦挂起，按钮会一直禁用，页面表现为「无响应」。 */
  async function api(path, body, method, timeoutMs, signal) {
    if (!S.bridge) throw new Error("桥接未启动（请用同目录的「网络桥接」启动，或手动粘贴原文）");
    const opt = { method: method || (body ? "POST" : "GET"), headers: {} };
    if (body) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
    const ms = timeoutMs || 60000;
    const ac = (typeof AbortController !== "undefined") ? new AbortController() : null;
    let timer = null;
    if (ac) {
      timer = setTimeout(() => { try { ac.abort(); } catch (e) {} }, ms);
      if (signal) {
        if (signal.aborted) ac.abort();
        else signal.addEventListener("abort", () => { try { ac.abort(); } catch (e) {} }, { once: true });
      }
      opt.signal = ac.signal;
    }
    let r;
    try { r = await fetch(S.bridge + path, opt); }
    catch (e) {
      throw new Error(ac && ac.signal.aborted
        ? "请求已取消或超时（上限 " + Math.round(ms / 1000) + " 秒）"
        : "网络请求失败：" + e.message);
    }
    finally { if (timer) clearTimeout(timer); }
    if (!r.ok) throw new Error("HTTP " + r.status + " " + (await r.text()).slice(0, 160));
    return r.json();
  }
  async function probe() {
    const cands = [];
    if (location.protocol.startsWith("http") && location.port) cands.push(location.origin);
    cands.push("http://127.0.0.1:8791", "http://localhost:8791",
      "http://127.0.0.1:8765", "http://localhost:8765");
    for (const base of cands) {
      let timer = null;
      try {
        const ac = (typeof AbortController !== "undefined") ? new AbortController() : null;
        if (ac) timer = setTimeout(() => { try { ac.abort(); } catch (e) {} }, 1500);
        const r = await fetch(base + "/api/ping", { signal: ac ? ac.signal : undefined, cache: "no-store" });
        const j = await r.json();
        if (j && j.ok) {
          // v6.8：版本自检改为「软提示」，不再 location.replace 强制刷新。
          // 旧版在版本不一致时强制刷新页面，若发生在训练/对话中途会丢失状态、表现为「无响应」。
          // 现在单文件自带全部 JS，桥接只做转发，版本差异不影响功能，仅在提示条里告知即可。
          const pageV = (document.title.match(/v(\d+\.\d+)/) || [])[1] || "";
          const bridgeV = String(j.version || "").match(/(\d+\.\d+)/);
          const bv = bridgeV ? bridgeV[1] : "";
          S.bridge = base; $("bBridge").textContent = "桥接：已连接 v" + bv; $("bBridge").className = "badge on";
          const vNote = (pageV && bv && pageV !== bv)
            ? "（页面 " + pageV + " / 桥接 " + bv + " 版本不同，功能不受影响；如需一致可重开本文件）" : "";
          $("searchNote").textContent = "桥接已连接：「自行搜索」会联网检索 TXT、下载并回填输入栏；本地 Ollama 通道也已就绪，对话与自我训练走本机大模型。" + vNote;
          initOllama(true);
          initResident();
          return true;
        }
      } catch (e) { /* 继续下一个 */ }
      finally { if (timer) clearTimeout(timer); }
    }
    $("bBridge").textContent = "桥接：未连接（纯本地模式）";
    $("bBridge").className = "badge warn";
    initOllama(true);   // 无桥接时再尝试浏览器直连 11434
    initResident();
    return false;
  }

  /* ---------------- ⑤ 知识库（v6.9 · 三类） ---------------- */
  function kbNote(msg, cls) {
    const n = $("kbProg"); n.style.display = "block";
    n.className = "notice" + (cls ? " " + cls : ""); n.textContent = msg;
  }
  const BN = { manual: "kbNManual", own: "kbNOwn", external: "kbNExt" };
  function renderKB() {
    const st = AW.KB.stats();
    $("bKB").textContent = st.docs + " 份 / " + st.chunks + " 段";
    $("bKB").className = "badge " + (st.docs ? "on" : "");
    Object.keys(BN).forEach(b => { const el = $(BN[b]); if (el) el.textContent = st.byBucket[b].chunks + " 段"; });
    const tag = { manual: "手动", own: "自有", external: "外部" };
    $("kbList").textContent = st.docs
      ? st.list.map((x, i) => (i + 1) + ". 〔" + (tag[x.bucket] || x.bucket) + "〕《" + x.title + "》 " +
        x.chars + " 字 · " + x.chunks + " 段").join("\n") +
        "\n\n合计 " + st.chunks + " 段 · 手动 " + st.byBucket.manual.chunks + " / 自有 " + st.byBucket.own.chunks +
        " / 外部 " + st.byBucket.external.chunks + " · 训练引用 " + st.trainRefs + " 次 · 对话引用 " + st.chatRefs + " 次"
      : "（尚未投喂资料）";
  }
  /* 三类分栏切换 */
  (function initKbTabs() {
    const box = $("kbTabs"); if (!box) return;
    box.addEventListener("click", e => {
      const b = e.target.closest("button[data-b]"); if (!b) return;
      box.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
      ["manual", "own", "external"].forEach(k => {
        const p = $("kbPane" + k.charAt(0).toUpperCase() + k.slice(1));
        if (p) p.classList.toggle("on", k === b.dataset.b);
      });
    });
  })();
  async function kbImportFiles(files) {
    if (!files || !files.length) return;
    for (const f of Array.from(files)) {
      const zip = /\.(epub|docx)$/i.test(f.name);
      try {
        let title = f.name.replace(/\.[^.]+$/, ""), text = "";
        if (zip) {
          if (!S.bridge) throw new Error("EPUB / DOCX 需先启动同目录的「网络桥接」协助解析");
          kbNote("正在读取 " + f.name + " …");
          const u8 = new Uint8Array(await f.arrayBuffer());
          // v6.6：分块转 base64 并逐块 await 让出主线程，避免大电子书把页面卡死
          let s = "", CH = 0x4000;
          for (let i = 0; i < u8.length; i += CH) {
            s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
            if (i % (CH * 16) === 0) await new Promise(r => setTimeout(r, 0));
          }
          kbNote("正在解析 " + f.name + "（" + Math.round(u8.length / 1024) + " KB）…");
          let b64 = "";
          for (let i = 0; i < s.length; i += 0x6000) {
            b64 += btoa(s.slice(i, i + 0x6000));
            if (i % (0x6000 * 8) === 0) await new Promise(r => setTimeout(r, 0));
          }
          const r = await api("/api/kb/import", { name: f.name, b64: b64 }, "POST", 90000);
          if (!r.ok) throw new Error(r.note || "解析失败");
          title = r.title || title; text = r.text || "";
        } else {
          const r = await AW.KB.readLocal(f);
          title = r.title; text = r.text;
        }
        const out = AW.KB.ingest(text, title, "manual");
        if (!out.ok) throw new Error(out.note);
        renderKB();
        kbNote("已入库《" + out.doc.title + "》：" + out.added + " 段（累计 " + out.total + " 段）" +
          (out.capped ? "，已达 500 段上限" : ""), "ok");
      } catch (e) { kbNote("《" + f.name + "》导入失败：" + e.message); }
    }
    $("kbFile").value = "";
  }
  $("kbFile").onchange = e => kbImportFiles(e.target.files);
  $("btnKBPaste").onclick = () => {
    const out = AW.KB.ingest($("kbPaste").value, "粘贴资料 " + (AW.KB.stats().docs + 1), "manual");
    if (!out.ok) { toast(out.note); return; }
    $("kbPaste").value = ""; renderKB(); kbNote("已加入粘贴文字：" + out.added + " 段", "ok"); toast("已加入手动知识库");
  };
  $("btnKBClear").onclick = () => { AW.KB.clear("manual"); renderKB(); $("kbHits").textContent = "（可先试检索）"; kbNote("手动知识库已清空（自有 / 外部不受影响）"); };
  $("btnOwnClear").onclick = () => { AW.KB.clear("own"); renderKB(); kbNote("人物自有知识库已清空"); };
  $("btnExtClear").onclick = () => { AW.KB.clear("external"); renderKB(); $("extSeeds").textContent = "（已清空外部知识；可重新补全）"; kbNote("外部知识库已清空"); };
  $("btnOwnReseed").onclick = () => {
    if (!S.draft) { toast("请先完成蒸馏"); return; }
    const out = AW.KB.seedOwn(S.draft);
    renderKB();
    kbNote(out.ok ? "已从蒸馏稿重新提取人物自有知识：" + out.added + " 段" : ("提取失败：" + (out.note || "")), out.ok ? "ok" : "");
  };
  $("btnKBExport").onclick = () => download("知识库索引.json", JSON.stringify(AW.KB.export(), null, 2), "application/json");
  $("btnKBSearch").onclick = () => {
    const q = $("kbQuery").value.trim(); if (!q) { toast("先输入一个词"); return; }
    const hits = AW.KB.search(q, 3);
    const tag = { manual: "手动", own: "自有", external: "外部" };
    $("kbHits").textContent = hits.length
      ? "检索「" + q + "」命中：\n\n" + hits.map((h, i) =>
        (i + 1) + ". 〔" + (tag[h.bucket] || h.bucket) + "·" + h.title + "〕相关度 " + h.score + "\n" + String(h.text || "").slice(0, 220)).join("\n\n")
      : "检索「" + q + "」：知识库里暂无相关片段";
  };
  $("kbInjectTrain").onchange = e => { AW.KB.setInject(e.target.checked, $("kbInjectChat").checked); toast("知识库注入 ⑥ 训练已" + (e.target.checked ? "开" : "关")); };
  $("kbInjectChat").onchange = e => { AW.KB.setInject($("kbInjectTrain").checked, e.target.checked); toast("知识库注入 ⑦ 对话已" + (e.target.checked ? "开" : "关")); };

  /* v6.9：识别人物设定中的知识线索（联网补全的检索词） */
  function detectSeeds() {
    const seeds = AW.KB.detectSeeds(S.draft, ($("fText") || {}).value || "");
    S.extSeeds = seeds;
    const el = $("extSeeds");
    if (el) el.textContent = seeds.length
      ? "已识别 " + seeds.length + " 个知识线索：" + seeds.map(s => s.topic).join("、") + "（将据此联网检索典籍常识）"
      : "未识别到明确的知识线索；可在上方手动填检索词后点「联网补全外部知识」。";
    $("extQuery").value = seeds.map(s => s.query).join("、");
    return seeds;
  }
  $("btnExtDetect").onclick = () => { detectSeeds(); toast("已识别设定线索"); };

  /* v6.9：联网补全外部知识库（调桥接 /api/kb/enrich，带超时与降级） */
  async function enrichExternal() {
    if (S.extBusy) return;
    if (!S.bridge) { kbNote("联网补全需先启动同目录的「网络桥接」。可跳过，不影响后续训练与对话。"); return; }
    let seeds = Array.isArray(S.extSeeds) ? S.extSeeds.slice() : [];
    if (!seeds.length) seeds = detectSeeds();
    const manual = ($("extQuery") || {}).value || "";
    if (manual.trim()) {
      const extra = manual.split(/[、,，;；\n]+/).map(s => s.trim()).filter(Boolean).slice(0, 8);
      const have = new Set(seeds.map(s => s.topic));
      extra.forEach(q => { if (!have.has(q)) seeds.push({ topic: q, query: q + " 简介 常识" }); });
    }
    if (!seeds.length) { kbNote("请先识别设定线索，或填写检索词。"); return; }
    S.extBusy = true;
    const btn = $("btnExtEnrich"); if (btn) btn.disabled = true;
    kbNote("正在联网补全外部知识（" + seeds.length + " 个主题），每个主题有超时保护，可随时点顶部「强制恢复」中断…");
    try {
      const r = await api("/api/kb/enrich", { topics: seeds, character: (S.draft && S.draft.meta && S.draft.meta.character) || "", model: ollModel() },
        "POST", 120000);
      if (!r || !r.ok) throw new Error((r && r.note) || "补全失败");
      const out = AW.KB.seedExternal(r.items || []);
      renderKB();
      const src = (r.items || []).map(x => x.source).filter(Boolean);
      kbNote("外部知识补全完成：新增 " + out.added + " 段" + (out.skipped ? "，跳过重复 " + out.skipped + " 项" : "") +
        (src.length ? "；来源 " + Array.from(new Set(src)).join("、") : "") +
        (r.degraded ? "（部分主题本地模型补充）" : ""), "ok");
      toast("外部知识库已补全");
    } catch (e) { kbNote("联网补全失败：" + e.message + "。可跳过，或稍后重试。"); }
    finally { S.extBusy = false; if (btn) btn.disabled = false; }
  }
  $("btnExtEnrich").onclick = enrichExternal;

  /* 意识觉醒之后立刻进入知识库环节；人物自有知识自动入库 */
  function startKB() {
    setPhase("kb");
    if (S.draft) { const own = AW.KB.seedOwn(S.draft); S.ownSeeded = !!(own && own.ok); }
    renderKB();
    const st = AW.KB.stats();
    kbNote("新的人已睁眼。<b>人物自有知识</b>已从原著自动入库 " + st.byBucket.own.chunks + " 段；你可再投喂手动资料、联网补全外部知识，或直接进入 ⑥ 自我训练。", "ok");
    $("cardKB").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  /* 知识库完成后才进入 ⑥ 自我训练，并自动开 50 轮 */
  function enterTraining(skip) {
    S.kbSkipped = !!skip;
    S.maxPhase = Math.max(S.maxPhase, 2);
    setPhase("train");
    $("cardTrain").scrollIntoView({ behavior: "smooth", block: "start" });
    startAutoTraining();
  }
  $("btnFinishKB").onclick = () => enterTraining(false);
  $("btnSkipKB").onclick = () => { kbNote("按现有知识库进入 ⑥ 自我训练；成果依据会如实标注。", ""); enterTraining(true); };
  $("btnBackKB").onclick = () => { setPhase("kb"); renderKB(); $("cardKB").scrollIntoView({ behavior: "smooth", block: "start" }); };

  /* ---------------- 本地 Ollama 通道 + 自我训练 ---------------- */
  function modelLabel(m) {
    if (!m || !m.name) return "（无）";
    return m.name + (m.params ? " · " + m.params : "") + (m.thinking ? " · 思考型" : "");
  }
  function renderModelSelects(conn) {
    const list = (conn && conn.models) || [];
    ["ollamaModel", "trainModel"].forEach(id => {
      const el = $(id), keep = el.value;
      el.innerHTML = list.length ? list.map(m => '<option value="' + esc(m.name) + '">' + esc(modelLabel(m)) + "</option>").join("")
        : '<option value="">（未检测到本地模型）</option>';
      if (list.some(m => m.name === keep)) el.value = keep;
    });
  }
  let ollamaProbing = false;
  async function initOllama(auto) {
    if (ollamaProbing) return;                 // 防重入：避免多个探测并发叠加
    ollamaProbing = true;
    $("bOllama").textContent = "探测中…"; $("bOllama").className = "badge";
    try {
      // v6.8：把用户填写的 Ollama 地址传给探测，支持自定义主机/端口
      const hostEl = $("ollamaHost");
      const host = hostEl && hostEl.value.trim() ? hostEl.value.trim() : "";
      const conn = await AW.Ollama.detect(S.bridge, host);
      S.ollama = conn;
      renderModelSelects(conn);
      if (!conn.ok) {
        $("bOllama").textContent = "本地模型：未连接"; $("bOllama").className = "badge warn";
        const hint = $("ollamaHint");
        if (hint) hint.innerHTML = "<b style='color:#9c3d2e'>未连接本地大模型</b>：" + esc(conn.note) +
          " ｜ 双击「启动工作台.bat」后用 <b>http://127.0.0.1:8791/</b> 打开最稳妥。";
        if (!auto) toast(conn.note);
        return;
      }
      const hint2 = $("ollamaHint");
      if (hint2) hint2.innerHTML = "已连接（" + esc(conn.via === "bridge" ? "网络桥接" : "直连") +
        "）：" + esc(conn.note) + "。可换模型、重训或继续对话。";
      $("bOllama").textContent = "Ollama v" + conn.version + " · " + conn.models.length + " 个模型";
      $("bOllama").className = "badge on";
      // 尚未觉醒时先显示「已就绪」，觉醒后 applyEngine 会改成「本地大模型 · 模型名」
      if (!S.chat) {
        $("bEngine").textContent = "本地模型就绪 · " + ((conn.models[0] || {}).name || "");
        $("bEngine").className = "badge on";
      }
      applyEngine(true);           // 探测到就自动接上，作为对话引擎
    } catch (e) {
      $("bOllama").textContent = "本地模型：探测异常"; $("bOllama").className = "badge warn";
      if (!auto) toast("探测失败：" + e.message);
    } finally { ollamaProbing = false; }
  }
  /* 对话栏里的引擎徽章：让用户明确看到「角色此刻接的是本地 Ollama」 */
  function syncEngineBadge() {
    const el = $("bChatEngine"); if (!el) return;
    const st = S.chat ? S.chat.state : null;
    const k = S.chat ? S.chat.engineKind() : "offline";
    const m = st && st.ollama.ok ? st.ollama.model : (st && st.online ? st.api.model : "");
    el.textContent = k === "ollama" ? "本地大模型 · " + m : k === "online" ? "在线引擎 · " + m : "离线引擎（本地模型未接）";
    el.className = "badge " + (k === "ollama" ? "on" : "warn");
  }
  function applyEngine(auto, quiet) {
    if (!S.chat || !S.ollama || !S.ollama.ok) { syncEngineBadge(); if (!auto) toast("本地模型未连接"); return; }
    const m = $("ollamaModel").value || (S.ollama.models[0] || {}).name;
    if (!m) { toast("没有可用模型"); return; }
    S.chat.setOllama(S.ollama, m, S.training.corpus);
    $("bEngine").textContent = "本地大模型 · " + m;
    $("bEngine").className = "badge on";
    syncEngineBadge();
    if (quiet) return;
    if (auto) toast("已自动连接本地 Ollama：" + m);
    else toast("对话引擎已切到本地大模型：" + m);
  }
  function renderTraining() {
    const c = S.training.corpus;
    $("trainReport").textContent = S.training.report || "（尚未训练）";
    // 50 轮训练时语料可达上百组，预览只渲染前 200 条，避免每轮重绘拖慢页面
    $("trainCorpus").textContent = c.length
      ? c.slice(0, 200).map((x, i) => (i + 1) + ". 问：" + x.q + "\n   答：" + x.a + (x.tag ? "　〔" + x.tag + "〕" : "")).join("\n") +
        (c.length > 200 ? "\n…（另有 " + (c.length - 200) + " 组，下载语料 .json 查看全部）" : "")
      : "（尚无合格语料；可换更大的模型或增加轮次）";
  }
  /* v6.4 负载保护：原 100 轮 = 连续 100~200 次本地大模型生成，长时间无间隔满载
     会让电源/散热余量不足的台式机触发掉电保护（意外关机 / Kernel-Power）。
     现默认 50 轮，并做「轮间让出 + 单次生成量收紧 + 总时长上限」三重削峰。 */
  const TRAIN_LIMITS = {
    maxSeconds: 8 * 60,        // 单次训练最长 8 分钟，到点自动收尾
    breatheMs: 450,            // 每轮之间让出 450ms，给 GPU/CPU 降温间隙
    longBreatheEvery: 10,      // 每 10 轮额外长歇
    longBreatheMs: 1500
  };
  const breath = ms => new Promise(r => setTimeout(r, ms));
  async function runTraining(auto) {
    if (S.training.running) return;
    if (!S.ollama || !S.ollama.ok) { toast("请先启动桥接或本机 Ollama，再点「重新探测」"); return; }
    if (!S.result || !S.result.chat) { toast("请先觉醒一个人物"); return; }
    const model = $("trainModel").value || (S.ollama.models[0] || {}).name;
    if (!model) { toast("没有可用模型"); return; }
    const rounds = Number($("trainRounds").value) || 50;   // v6.4 默认 50 轮
    const prompts = AW.Ollama.trainingPrompts(S.result.chat, rounds, AW.KB);   // v6.5：按情境调取知识库
    S.training.running = true; S.training.abort = false;
    S.training.controller = (typeof AbortController !== "undefined") ? new AbortController() : null;
    const t0 = Date.now();
    let rejected = 0, done = 0, added = 0, timedOut = false;
    $("btnTrain").disabled = true; $("trainProg").style.display = "block";
    try {
      for (let i = 0; i < prompts.length; i++) {
        if (S.training.abort) break;
        $("trainProg").className = "notice";
        $("trainProg").innerHTML = "<span class='spin'></span>自我训练 第 " + (i + 1) + "/" + prompts.length +
          " 轮 · 情境「" + esc(prompts[i].tag) + "」 · 已得 " + S.training.corpus.length + " 组对白（本地模型 " + esc(model) + "）" +
          "<br><small>轮间让出与时长上限已开启，避免本机大模型长时间满载</small>";
        try {
          // 小模型偶发只吐格式说明或跑偏：空白轮自动重试一次，温度调低再要一遍
          let pairs = [];
          for (let attempt = 0; attempt < 2 && !S.training.abort; attempt++) {
            const res = await AW.Ollama.generate(S.ollama, {
              model, system: prompts[i].system, prompt: prompts[i].prompt, num_predict: 240,
              options: { temperature: attempt ? 0.7 : 0.9 },
              signal: S.training.controller ? S.training.controller.signal : undefined
            });
            const rawLines = String(res.content || "").split(/\r?\n/).filter(x => x.trim()).length;
            pairs = AW.Ollama.parsePairs(res.content);
            rejected += Math.max(0, rawLines - pairs.length);
            if (pairs.length) break;
          }
          pairs.forEach(p => {
            if (S.training.corpus.some(x => x.a === p.a)) return;
            S.training.corpus.push({ q: p.q, a: p.a, tag: prompts[i].tag, model });
            added++;
          });
        } catch (e) {
          $("trainProg").className = "notice";
          $("trainProg").textContent = "第 " + (i + 1) + " 轮出错：" + e.message + "（继续下一轮）";
        }
        if (prompts[i].kb) AW.KB.countTrain();   // 本轮真正调取过资料才计数
        done = i + 1; renderTraining();
        // 削峰 1：轮间让出，每轮短歇、每 10 轮长歇，避免连续无间隔满载
        if (!S.training.abort && i < prompts.length - 1) {
          await breath(done % TRAIN_LIMITS.longBreatheEvery === 0 ? TRAIN_LIMITS.longBreatheMs : TRAIN_LIMITS.breatheMs);
        }
        // 削峰 2：总时长上限，到点自动收尾；已得语料全保留，仍按完成进入 ⑦ 对话
        if (Date.now() - t0 > TRAIN_LIMITS.maxSeconds * 1000) { timedOut = true; break; }
      }
      const meta = { name: S.result.name, model, rounds: done, via: S.ollama.via,
        rejected, seconds: Math.round((Date.now() - t0) / 1000), kb: AW.KB.stats() };
      S.training.meta = meta;
      S.training.report = AW.Ollama.report(S.training.corpus, meta);
      if (S.chat) {
        S.chat.setTrained(S.training.corpus);
        S.chat.setTrainingContext(meta);      // v6.4：对话 System 明确「训练之后」的状态
        if (S.chat.state.ollama.ok) S.chat.setOllama(S.ollama, S.chat.state.ollama.model, S.training.corpus);
      }
      renderTraining();
      if (!S.training.abort) {
        $("trainProg").className = "notice ok";
        $("trainProg").innerHTML = "<b>自我训练完成</b>：" + done + " 轮 · 新增 " + added + " 组对白（累计 " +
          S.training.corpus.length + " 组）· 过滤 " + rejected + " 条 · 耗时 " + meta.seconds +
          " 秒。语料已注入对话" + (S.chat && S.chat.state.ollama.ok ? "与本地大模型通道" : "（离线兜底池）") +
          (timedOut ? "（已达本机负载保护时长上限，自动收尾，已得语料全部保留）" : "") +
          "。<b>下一步：⑦ 与训练完成的角色对话。</b>";
        toast("自我训练完成，新增 " + added + " 组对白");
      }
    } finally {
      // 关键：任何异常都不会让「训练中」锁与按钮禁用残留（旧版无 finally，会永久卡住）
      S.training.running = false;
      S.training.controller = null;
      $("btnTrain").disabled = false;
      if (S.training.abort) {
        $("trainProg").className = "notice";
        $("trainProg").innerHTML = "已停止自我训练：当前请求已立即中断，已得 " + S.training.corpus.length +
          " 组语料保留。<b>仍可进入 ⑦ 对话</b>（成果会按实际训练轮次如实标注）。";
      }
      // v6.4：只要跑过一轮，就解锁「⑦ 对话」；正常完成则自动推进到下一步
      if (done > 0) {
        S.maxPhase = Math.max(S.maxPhase, 3);
        $("btnEnterChat").disabled = false;
      }
      if (!S.training.abort && done > 0 && S.maxPhase >= 3) {
        setTimeout(() => { if (S.phase === "train" && !S.training.running) enterChat(true); }, 900);
      }
    }
  }
  /* 觉醒后紧跟本步骤：默认自动开 50 轮；本机无模型时给出降级出口，绝不死锁 */
  function startAutoTraining() {
    if (S.ollama && S.ollama.ok) {
      $("trainRounds").value = "50";
      toast("知识库环节完成：自动开始 50 轮自我训练（每轮会调取知识库）");
      setTimeout(() => runTraining(true), 350);
    } else {
      $("trainProg").style.display = "block";
      $("trainProg").className = "notice";
      $("trainProg").innerHTML = "<b>本机 Ollama 未连接，50 轮自我训练暂不能自动开始。</b>" +
        "可点「重新探测」后「开始自我训练」；或点「跳过训练，直接进入 ⑦ 对话」——" +
        "最终成果会如实标注训练轮次为 0，不会伪造训练成果。";
      S.maxPhase = Math.max(S.maxPhase, 3);
      $("btnEnterChat").disabled = false;
    }
  }
  $("btnOllamaProbe").onclick = () => initOllama(false);
  $("btnOllamaHost").onclick = () => {
    // 按自定义地址探测：先清掉桥接绑定（可能是别的机器），强制走直连候选
    const h = ($("ollamaHost") || {}).value || "";
    if (!/^https?:\/\//i.test(h.trim())) { toast("请填完整的 http:// 或 https:// 地址"); return; }
    toast("正按 " + h.trim() + " 探测…");
    initOllama(false);
  };
  $("btnOllamaConnect").onclick = () => applyEngine(false);
  $("btnOllamaOffline").onclick = () => {
    if (S.chat) { S.chat.goOllama(); S.chat.goOffline(); }
    $("bEngine").textContent = "离线引擎"; $("bEngine").className = "badge on";
    syncEngineBadge(); toast("已回到离线引擎（训练语料仍在兜底池）");
  };
  $("btnTrain").onclick = () => runTraining(false);
  $("btnTrainStop").onclick = () => {
    if (!S.training.running) { toast("当前没有正在进行的训练"); return; }
    S.training.abort = true;
    if (S.training.controller) { try { S.training.controller.abort(); } catch (e) {} }
    toast("已停止：当前生成请求立即中断");
  };
  $("btnTrainClear").onclick = () => {
    S.training.corpus = []; S.training.report = ""; S.training.meta = {};
    if (S.chat) S.chat.setTrained([]);
    renderTraining(); $("trainProg").style.display = "none"; toast("训练语料已清空");
  };
  $("btnTrainDownload").onclick = () => {
    const payload = { name: S.result ? S.result.name : "", generated_at: new Date().toISOString().slice(0, 19),
      meta: S.training.meta, corpus: S.training.corpus, report: S.training.report };
    download((S.result ? S.result.name + "-" : "") + "自我训练语料.json", JSON.stringify(payload, null, 2), "application/json");
  };
  $("trainInject").onchange = e => { if (S.chat) S.chat.setInject(e.target.checked); toast("训练语料注入对话已" + (e.target.checked ? "开启" : "关闭")); };

  /* ---------------- v6.5 顺序路径：⑦ 对话 与 ⑧ 全新人物成果 ---------------- */
  function enterChat(auto) {
    if (!S.result || !S.chat) { toast("请先完成意识觉醒"); return; }
    if (S.maxPhase < 3) { toast("请先完成自我训练，或点「跳过训练」"); return; }
    setPhase("chat");
    const meta = S.training.meta || {}, c = S.training.corpus || [];
    $("chatName").textContent = S.result.name;
    S.chat.setTrainingContext(meta);
    S.chat.setKnowledge(AW.KB);       // v6.5：对话栏常驻知识库概览，每轮按提问检索
    S.chat.setTrained(c);
    S.chat.setInject($("trainInject").checked);
    applyEngine(true, true);          // 强制把本地 Ollama 接进对话栏
    syncEngineBadge();
    const kbs = AW.KB.stats();
    $("chatLead").innerHTML = "<b>自我训练完成</b>：" + (meta.rounds || 0) + " 轮 · " + c.length + " 组对白" +
      (meta.model ? " · 本地模型 " + esc(meta.model) : "") +
      (kbs.docs ? " · 知识库 " + kbs.docs + " 份 / " + kbs.chunks + " 段" : " · 未投喂知识库") +
      "。现在与你对话的是<b>训练完成的 " + esc(S.result.name) + "</b>：本地大模型带着觉醒人格、" +
      "自我训练结业语料、知识库概览，以及这段对话里认下的偏好一起作答；每轮还会按你的提问检索知识库片段。" +
      "聊够了点下方「暂时完成对话」，才会生成 ⑧ 全新人物成果。";
    if (!auto) toast("已进入 ⑦ 对话 · 本地大模型与知识库已接入");
    $("phaseChat").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  /* 只有按下「暂时完成对话」才能到达最后一环：按训练成果 + 对话结果合成成果 */
  function finalize(auto) {
    if (!S.chat || !S.result) { toast("请先完成觉醒、训练与对话"); return false; }
    const d = S.chat.exportDialogue();
    if (!d.turn) {
      if (!auto) { toast("先和 TA 说句话，再点「暂时完成对话」"); $("phaseChat").scrollIntoView({ behavior: "smooth", block: "start" }); }
      return false;
    }
    if (S.training.running) { S.training.abort = true; if (S.training.controller) { try { S.training.controller.abort(); } catch (e) {} } }
    S.final = AW.Final.build(S.result, S.training, d, S.draft, AW.KB.stats());
    S.chat.setFinalSystem(S.final.system);   // 继续对话 / 导出 Prompt 都用结业人格
    S.portraitSpec = S.final.portrait;       // v6.5：成果栏写实绘图提示词，供出图使用
    S.maxPhase = 4;
    setPhase("final");
    $("finalEvidence").textContent = S.final.evidence;
    renderDoc("appearance");
    renderPortrait();
    /* v8.0：成果定稿后开放剧团工坊（原创化 / 独立人生 / 角色库 / 派工台） */
    try { troupeOpen(); } catch (e) { /* 不影响成果展示 */ }
    if (!auto) toast("已按知识库、训练与对话结果生成 ⑧ 全新人物成果");
    $("phaseFinal").scrollIntoView({ behavior: "smooth", block: "start" });
    return true;
  }
  $("btnEnterChat").onclick = () => enterChat(false);
  $("btnSkipTrain").onclick = () => {
    if (S.training.running) $("btnTrainStop").click();
    S.maxPhase = Math.max(S.maxPhase, 3);
    $("btnEnterChat").disabled = false;
    $("trainProg").style.display = "block";
    $("trainProg").className = "notice";
    $("trainProg").innerHTML = "已跳过剩余训练（当前 " + (S.training.meta.rounds || 0) + " 轮 · " +
      S.training.corpus.length + " 组语料）。成果依据会如实标注实际轮次。";
    enterChat(false);
  };
  $("btnBackTrain").onclick = () => { setPhase("train"); $("cardTrain").scrollIntoView({ behavior: "smooth", block: "start" }); };
  $("btnFinishChat").onclick = () => finalize(false);
  $("btnBackChat").onclick = () => { setPhase("chat"); $("phaseChat").scrollIntoView({ behavior: "smooth", block: "start" }); };
  $("btnReFinalize").onclick = () => finalize(false);
  $("btnExportHtml2").onclick = () => $("btnExportHtml").click();

  /* ---------------- 输入 ---------------- */
  function statText() {
    const n = $("fText").value.length;
    // v6.8：输入上限提高到 300 万字；超过 150 万字时抽取会均匀采样（首尾+分块）以保流畅。
    const cap = AW.SAMPLE_LIMIT || 3000000;
    const soft = 1500000;
    $("textStat").textContent = n.toLocaleString() + " 字" +
      (n > cap ? "（已达 " + (cap / 10000) + " 万字上限，超出部分抽取时忽略）"
        : n > soft ? "（超长，抽取时均匀采样约 150 万字，保留首尾）" : "");
  }
  $("fText").addEventListener("input", statText);
  $("fFile").addEventListener("change", e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => { $("fText").value = String(rd.result || ""); statText(); toast("已导入 " + f.name); };
    rd.readAsText(f, "utf-8"); e.target.value = "";
  });
  $("btnClearText").onclick = () => { $("fText").value = ""; statText(); };
  $("btnDemo").onclick = () => {
    $("fWork").value = $("fWork").value || "示例·旧巷笔记";
    $("fChar").value = $("fChar").value || "崔东山";
    $("fText").value = DEMO_TEXT; statText();
    toast("已填入示例原文：可直接点「提取 / 蒸馏」试跑全流程");
  };

  const DEMO_TEXT = [
    "旧巷的雨下到第三日，廊下的青石被洗得发亮。少年把一只旧碗收进袖中，抬头看了看窗，又低下眼去。",
    "「先这样吧。」他道，声音不高，句尾往下沉。",
    "先生说过，读书要先拆开再合上，他记了许多年。案上摊着一册旧书，边角磨圆，用一根旧绳系着。",
    "「我且记着。」他笑了一下，把书页抚平，指腹有薄茧，右手拇指侧面一道旧口子。",
    "有人问起他的来历，他垂目，把手里的小物件转半圈，半晌才答：「没有别的，从廊下过来的。」",
    "雨后的气味从窗缝里进来，他先静一静，把话在心里过一遍再出口。",
    "巷口有人被冤枉，他先站了出去，事后却不肯让人道谢，只把账目重新记了一遍，写得清清楚楚。",
    "「人情账上，我喜欢清爽。」他低声道，「欠与还都要说明白，不让人替我担代价。」",
    "那年替一个决定担下后果，他才发现算得再准也会把人算丢。「这话接不上我自己了。」他说，随后把那句老话改了半句。",
    "风过檐角，灯影一晃。他落座总挑看得见来路的那一侧，进门先扫一眼窗与门。",
    "「答应过的事要有下文。」他对那少年说，说完又补一句，「不过也别把人算成棋子。」",
    "后来许多年，他仍把那只旧碗带着，谁问也不说里头是什么。雨声里，他偶尔会说：「愿这光景，长久一点。」",
    "「先这样吧。」「我且记着。」「不必说尽。」这几句他常说，像是自己跑到嘴边的。",
    "他极少动怒，真动了怒话更少、语气更缓；被真心相待时，会先安静一会儿才接得上话。",
    "阶前的雪化了又冻，账册换过三本。他把第二颗扣子换过一回，颜色与别处不同，也没打算换回去。"
  ].join("\n").repeat(6);

  /* ---------------- 自行搜索 / 直链下载 ---------------- */
  function showCands(list, note) {
    const el = $("cand");
    el.innerHTML = note ? "<div class='hint'>" + esc(note) + "</div>" : "";
    (list || []).forEach(x => {
      if (!x || !/^https?:\/\//i.test(String(x.url || ""))) return;   // v6.7：只允许 http(s) 外链
      const row = document.createElement("div");
      const a = document.createElement("a"); a.href = x.url; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.textContent = "· " + (x.title || x.url); row.appendChild(a);
      const b = document.createElement("button"); b.className = "btn sm"; b.textContent = "下载/填入";
      b.style.margin = "2px 0 6px";
      b.onclick = () => { $("fUrl").value = x.url; $("btnFetch").click(); };
      row.appendChild(b); el.appendChild(row);
    });
  }
  function fillText(txt, url) {
    $("fText").value = txt; statText();
    $("fUrl").value = url || $("fUrl").value;
    $("searchNote").innerHTML = "<b>已下载 TXT 并填入原著输入栏</b>：" + esc(url || "直链") + " ｜ " + txt.length.toLocaleString() + " 字";
  }
  async function doSearch() {
    const work = $("fWork").value.trim(), ch = $("fChar").value.trim();
    const q = ($("fQuery").value.trim() || [work, "全文", "txt", "下载"].filter(Boolean).join(" "));
    $("btnSearch").disabled = true; $("btnSearch").innerHTML = "<span class='spin'></span>搜索中";
    $("searchNote").textContent = "正在联网检索 TXT 资源并下载…（长文下载可能需要十几秒）";
    try {
      if (!S.bridge) await probe();
      if (!S.bridge) throw new Error("BRIDGE_OFF");
      const j = await api("/api/search", { query: q, work, character: ch }, undefined, 90000);
      if (j.ok && j.text) {
        fillText(j.text, j.url);
        showCands(j.candidates, "来源：" + esc(j.engine || "联网检索") + " ｜ 编码：" + esc(j.encoding || "自动识别") + " ｜ 命中角色名 " + (j.hits || 0) + " 次");
      } else {
        showCands(j.candidates, j.note || "未找到可直接下载的 TXT：可点开下列候选页手动复制全文，或把 TXT 直链填到上方再点「下载直链」。");
        $("searchNote").textContent = j.note || "自动下载未成功，已列出候选资源。";
      }
    } catch (e) {
      const openLinks = AW.SEARCH_ENGINES.map(x => ({ url: x.tpl(q), title: x.name + " 搜索：" + q }));
      showCands(openLinks, e.message === "BRIDGE_OFF" || !S.bridge
        ? "桥接未启动：浏览器直连受跨域限制。请启动同目录「网络桥接」，或点开下列搜索页手动复制全文粘贴到输入栏（也可用「导入 .txt 文件」）。"
        : "搜索失败：" + esc(e.message) + "。可改用直链下载或手动粘贴。");
      $("searchNote").textContent = "自动搜索未成功，已给出降级入口。";
    } finally { $("btnSearch").disabled = false; $("btnSearch").textContent = "🔎 自行搜索并下载 TXT"; }
  }
  $("btnSearch").onclick = doSearch;
  $("btnFetch").onclick = async () => {
    const url = $("fUrl").value.trim(); if (!url) { toast("请先填 TXT 直链"); return; }
    $("btnFetch").disabled = true; $("btnFetch").innerHTML = "<span class='spin'></span>下载中";
    try {
      if (!S.bridge) await probe();
      let txt = "";
      if (S.bridge) { const j = await api("/api/fetch", { url }, undefined, 60000); if (!j.ok) throw new Error(j.note || "下载失败"); txt = j.text; }
      else { const r = await fetch(url); txt = await r.text(); }
      fillText(txt, url); toast("直链 TXT 已下载并填入");
    } catch (e) { $("searchNote").textContent = "直链下载失败：" + e.message + "（浏览器跨域限制时请启动网络桥接）"; }
    finally { $("btnFetch").disabled = false; $("btnFetch").textContent = "下载直链"; }
  };

  /* ---------------- ② 提取 / 蒸馏 ---------------- */
  $("btnDistill").onclick = () => {
    const text = $("fText").value;
    if (!text.trim()) { toast("请先粘贴原著，或点「自行搜索」下载 TXT"); return; }
    const n = $("distillNotice"); n.style.display = "block"; n.className = "notice";
    n.innerHTML = "<span class='spin'></span>正在做六层二十四维取证：句子切分 → 对话行 → 重复短句 → 动作/物件/场景/价值词频 → 共现人名与别称 → 证据卡…";
    $("btnDistill").disabled = true;
    setTimeout(() => {
      try {
        const d = AW.Distill.distill(text, { work: $("fWork").value.trim(), author: $("fAuthor").value.trim(),
          character: $("fChar").value.trim(), sourcePath: $("fUrl").value.trim()
            ? "A · 联网下载 TXT（" + $("fUrl").value.trim().slice(0, 60) + "）" : "A · 用户粘贴 / 导入 TXT 全文" });
        S.draft = d; S.original = JSON.parse(JSON.stringify(d)); S.result = null;
        renderDraft();
        $("cardDraft").style.display = "block";
        n.className = "notice ok"; n.innerHTML = "<b>提取完成</b>：证据卡 " + d.cards.length + " 张（[原文] " + d.extraction.levels["[原文]"] +
          " / [推断] " + d.extraction.levels["[推断]"] + " / [待核] " + d.extraction.levels["[待核]"] +
          "）｜六层全覆盖｜人生五期素材｜六分相似锚点 " + d.appearance.anchors.length + " 项。" +
          (d.soul ? "<br><b>灵魂重建</b>：" + esc(d.soul.summary) + "</b>" : "") + "<b>请先在下方修改蒸馏稿，再点意识觉醒。</b>";
        setStep(3);
        $("cardDraft").scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (e) { n.className = "notice"; n.innerHTML = "提取失败：" + esc(e.message); }
      finally { $("btnDistill").disabled = false; }
    }, 40);
  };

  function renderDraft() {
    const d = S.draft; if (!d) return;
    $("draftMd").innerHTML = md2html(AW.Distill.render(d));
    $("draftJson").value = JSON.stringify(d, null, 2);
    renderQuick(); renderEcho(); renderSteps();
    const g = AW.Distill.gates(d);
    $("draftGate").className = "notice " + (g.pass ? "ok" : "");
    $("draftGate").innerHTML = "<b>G1 抽取门禁：" + (g.pass ? "通过" : "不通过") + "</b>\n" +
      (g.errors.length ? "<span class='bad'>" + esc(g.errors.join("\n")) + "</span>\n" : "") +
      (g.warnings.length ? esc(g.warnings.join("\n")) + "\n" : "") +
      "证据引用 ≤90 字；路径 A 的 [原文] 级如实计数；推演一律标 [推断]，不伪称原文；身份标识 " + d.identity_markers.length + " 项将在觉醒时进入清除栏。";
    $("bGate").textContent = "门禁：G1 " + (g.pass ? "通过" : "不通过");
    $("bGate").className = "badge " + (g.pass ? "on" : "warn");
  }
  function renderSteps() {
    $("stepsMd").innerHTML = md2html(
      "| 步 | 理论 | 这一步在本程序里做了什么 |\n| --- | --- | --- |\n" +
      AW.WESTWORLD_STEPS.map(s => "| " + s.n + " " + s.key + " | " + s.theory + " | " + s.do + " |").join("\n") +
      "\n\n**五层记忆**：\n" + AW.MEMORY_LAYERS.map(x => "- **" + x[0] + "** " + x[1] + " → " + x[2]).join("\n")
    );
  }
  function renderEcho() {
    const e = (S.draft.life.original_echo || []);
    $("echoMd").innerHTML = md2html("# 原著呼应索引（回答人生经历时的讲法依据）\n\n" +
      "> 已去标识化、每条 ≤70 字；只用来落定语气与质感，不冒充本人往事，不整段搬运。\n\n" +
      (e.length ? e.map((x, i) => (i + 1) + ". " + x).join("\n") : "（未取到干净短句）") +
      "\n\n> 被问及人生经历时，程序按五期与核心场景作答，并参考上述同类见闻的讲法；可在「编辑 JSON」里改 `life.original_echo`。");
  }
  const QUICK_FIELDS = [
    ["meta.work", "作品名"], ["meta.character", "角色名"], ["profile.one_line", "一句话"],
    ["profile.cornerstone", "基石短句（≤30字，无回忆词）"], ["life.anchor_age", "锚点年龄"],
    ["life.anchor_stage", "锚点期"], ["life.lie", "Lie 内在谎言"], ["life.truth", "Truth"],
    ["life.want", "Want"], ["life.need", "Need"], ["profile.speech", "说话方式"]
  ];
  function getPath(o, p) { return p.split(".").reduce((x, k) => (x || {})[k], o); }
  function setPath(o, p, v) { const a = p.split("."); let x = o; for (let i = 0; i < a.length - 1; i++) x = x[a[i]]; x[a[a.length - 1]] = v; }
  function renderQuick() {
    $("quickFields").innerHTML = QUICK_FIELDS.map(([p, label]) => {
      const v = getPath(S.draft, p);
      const long = String(v || "").length > 60;
      return '<div class="field"><label>' + esc(label) + ' <span class="hint">' + esc(p) + '</span></label>' +
        (long ? '<textarea rows="3">' + esc(v) + '</textarea>' : '<input value="' + esc(v) + '">') +
        '<input type="hidden" data-p="' + esc(p) + '"></div>';
    }).join("");
    $("quickFields").querySelectorAll(".field").forEach((f, i) => { f.dataset.p = QUICK_FIELDS[i][0]; });
  }
  $("btnSaveQuick").onclick = () => {
    if (!S.draft) { toast("请先完成提取蒸馏，再编辑蒸馏稿"); return; }
    $("quickFields").querySelectorAll(".field").forEach(f => {
      const el = f.querySelector("input:not([type=hidden]),textarea");
      let v = el.value; if (f.dataset.p === "life.anchor_age") v = Number(v) || 27;
      setPath(S.draft, f.dataset.p, v);
    });
    S.draft.gates = AW.Distill.gates(S.draft); renderDraft(); toast("已写回蒸馏稿");
  };
  $("btnSaveDraft").onclick = () => {
    try { const d = JSON.parse($("draftJson").value); S.draft = d; S.draft.gates = AW.Distill.gates(d); renderDraft(); toast("修改已保存，可点意识觉醒"); }
    catch (e) { toast("JSON 解析失败：" + e.message); }
  };
  $("btnCheckDraft").onclick = () => {
    try { const d = JSON.parse($("draftJson").value); const g = AW.Distill.gates(d);
      toast(g.pass ? "校验通过：" + (g.warnings.length ? g.warnings.length + " 条提醒" : "无提醒") : "不通过：" + g.errors[0]); }
    catch (e) { toast("JSON 解析失败：" + e.message); }
  };
  $("btnRestoreDraft").onclick = () => { if (!S.original) { toast("请先完成提取蒸馏"); return; } S.draft = JSON.parse(JSON.stringify(S.original)); renderDraft(); toast("已恢复原始蒸馏稿"); };
  $("btnDownloadDraft").onclick = () => { if (!S.draft) { toast("请先完成提取蒸馏，再下载蒸馏稿"); return; } download((S.draft.meta.character || "角色") + "-蒸馏稿.json", JSON.stringify(S.draft, null, 2), "application/json"); };

  /* ---------------- ④ 意识觉醒 ---------------- */
  $("btnAwaken").onclick = () => {
    if (!S.draft) { toast("请先提取 / 蒸馏"); return; }
    const n = $("distillNotice"); n.style.display = "block"; n.className = "notice";
    n.innerHTML = "<span class='spin'></span>正在执行西部世界五步法：配置层记忆库 → 即兴 → 自利 → 遐想/基石 → 迷宫；并抹除姓名与源角色自传、生成完整人生与六分相似外貌…";
    $("btnAwaken").disabled = true;
    setTimeout(() => {
      try {
        const seed = Number($("fSeed").value.trim()) || undefined;
        const res = AW.Awaken.run(S.draft, { seed, traits: Number($("fTraits").value) });
        S.result = res;
        renderWork(res);
        n.className = "notice ok"; n.innerHTML = "<b>新的人已睁眼：" + esc(res.name) + "</b>（seed " + res.seed +
          "）｜姓名与 " + res.manifest.identity_markers_erased.length + " 项身份标识已清除｜人生五期与弧光齐备｜" +
          "六分相似 " + res.appearance.ratio.toFixed(3) + "｜小传 " + res.docs.biography.length + " 字｜门禁 " +
          (res.gates.pass ? "全部通过" : "有 " + res.gates.errors.length + " 项失败") + "。";
        $("viewWork").scrollIntoView({ behavior: "smooth", block: "start" });
        startKB();   // v6.5：觉醒之后紧跟 ⑤ 知识库，随后才进 ⑥ 自我训练
      } catch (e) { n.className = "notice"; n.innerHTML = "觉醒失败：" + esc(e.message); }
      finally { $("btnAwaken").disabled = false; }
    }, 40);
  };

  function renderWork(res) {
    $("viewInput").style.display = "none"; $("viewWork").style.display = "block";
    $("wName").textContent = res.name; $("wSeed").textContent = "seed " + res.seed;
    $("chatTitle").textContent = "和 " + res.name + " 说话";
    const m = res.manifest;
    $("wStatus").innerHTML = [
      ["新的人", res.name + "（源角色已抹除）"], ["seed / id", String(res.seed) + " / " + m.id],
      ["新生性情", res.traits.map(t => "[" + t.category + "] " + t.text).join("；")],
      ["基石短句", "「" + res.chat.cornerstone + "」"],
      ["锚点 / 弧光", res.life.anchor_age + " 岁·" + res.life.anchor_stage + " / " + res.life.arc_type + "·" + res.life.narrative_tone],
      ["六分相似 / 小传", res.appearance.ratio.toFixed(3) + " / " + res.docs.biography.length + " 字"],
      ["原著呼应", "已用 " + m.v4.original_echo_used + " 条干净短句（回答人生经历时参考）"],
      ["证据卡", S.draft.cards.length + " 张（[原文] " + S.draft.extraction.levels["[原文]"] + "）"]
    ].map(x => '<div class="kv"><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + "</span></div>").join("");
    $("wGates").innerHTML = "<b>门禁与五步法</b>\n" + res.gates.checklist.map(x => '<span class="ok">✓ ' + esc(x) + "</span>").join("\n") +
      (res.gates.errors.length ? "\n" + res.gates.errors.map(x => '<span class="bad">✗ ' + esc(x) + "</span>").join("\n") : "") +
      (res.gates.warnings.length ? "\n" + res.gates.warnings.map(x => "· " + esc(x)).join("\n") : "") +
      "\n\n" + res.steps.map(s => "步 " + s.n + " " + s.key + "：" + s.result).join("\n");
    $("bGate").textContent = "门禁：" + (res.gates.pass ? "G1–G6 通过" : "有失败项");
    $("bGate").className = "badge " + (res.gates.pass ? "on" : "warn");
    /* v6.5：每次觉醒重置阶段门控与成果，回到 ⑤ 知识库；已投喂的资料保留，不必重传 */
    S.final = null; S.portrait = null; S.portraitSpec = null; S.kbSkipped = false; S.maxPhase = 1;
    $("btnEnterChat").disabled = true;
    $("trainProg").style.display = "none"; $("kbProg").style.display = "none";
    $("phaseChat").style.display = "none"; $("phaseFinal").style.display = "none";
    $("cardTrain").style.display = "none";
    bootChat(res);
    renderKB();
    setPhase("kb");
    $("cardKB").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  $("btnBackInput").onclick = () => {
    $("viewWork").style.display = "none"; $("viewInput").style.display = "block";
    setStep(2); $("cardInput").scrollIntoView({ behavior: "smooth", block: "start" });
  };
  $("btnReawaken").onclick = () => { $("fSeed").value = String((Date.now() % 99999999) + 1); $("btnBackInput").click(); toast("seed 已更新：可重新蒸馏或直接在原稿上再觉醒"); };
  $("btnManifest").onclick = () => { if (!S.result) { toast("请先完成 ④ 意识觉醒"); return; } download(S.result.name + "-觉醒记录.json", JSON.stringify(S.result.manifest, null, 2), "application/json"); };
  $("btnExportHtml").onclick = () => { if (!S.result) { toast("请先完成 ④ 意识觉醒，再导出独立程序"); return; } try { download(S.result.name + "-独立对话程序.html", buildStandalone(S.result), "text/html;charset=utf-8"); } catch (e) { toast("导出失败：" + e.message); } };

  /* ---------------- ⑥ 成果文档 ---------------- */
  function currentDoc() {
    if (!S.result) return { name: "", text: "" };
    if (S.docTab === "draft") return { name: "蒸馏稿", text: JSON.stringify(S.draft, null, 2) };
    if (S.docTab === "evidence") return { name: DOC.evidence, text: S.final ? S.final.evidence : "（尚未点击「暂时完成对话」）" };
    if (S.docTab === "prompt") return { name: DOC.prompt, text: S.final ? S.final.docs.prompt : S.result.system };
    if (S.docTab === "elements") return { name: DOC.elements, text: S.final ? (S.final.docs.elements || "") : "（元素提取表在「暂时完成对话」生成成果后可用）" };
    if (S.final) return { name: DOC[S.docTab], text: S.final.docs[S.docTab] || "" };
    return { name: DOC[S.docTab], text: S.result.docs[S.docTab] };
  }
  function allDocs() {
    if (!S.result) return "";
    const keys = ["appearance", "character", "biography", "life", "prompt", "elements", "evidence"];
    const L = ["# 全新人物成果合集 · " + S.result.name, "",
      "> 由意识觉醒 → 知识库 → 自我训练 → 对话共同定稿；seed " + S.result.seed + "；生成于 " + new Date().toISOString().slice(0, 19), ""];
    keys.forEach(k => { L.push("\n\n---\n\n" + (S.final ? S.final.docs[k] : (k === "prompt" ? S.result.system : S.result.docs[k] || ""))); });
    return L.join("\n");
  }
  function renderDoc(k) {
    S.docTab = k;
    const d = currentDoc();
    $("docBody").textContent = d.text;
    $("docStat").textContent = d.name + " ｜ " + d.text.length.toLocaleString() + " 字";
  }
  tabs("docTabs", p => {
    // v6.7：移除多余的错误 class 切换（tabs() 已负责高亮），此前会把所有页签的 .on 清掉
    const map = { pAppearance: "appearance", pCharacter: "character", pBiography: "biography", pLife: "life",
      pPrompt: "prompt", pElements: "elements", pEvidence: "evidence", pDraft: "draft" };
    renderDoc(map[p]);
  });
  tabs("draftTabs", p => {
    document.querySelectorAll("#draftTabs button").forEach(b => b.classList.toggle("on", b.dataset.p === p));
    ["dPreview", "dEdit", "dQuick", "dEcho"].forEach(x => $(x).classList.toggle("on", x === p));
  });
  $("btnCopyDoc").onclick = () => { if (!S.result) { toast("请先完成 ④ 意识觉醒，生成成果后可复制"); return; } copy(currentDoc().text); };
  $("btnDownDoc").onclick = () => { if (!S.result) { toast("请先完成 ④ 意识觉醒，生成成果后可下载"); return; } const d = currentDoc(); download((S.result ? S.result.name + "-" : "") + d.name + ".md", d.text, "text/markdown;charset=utf-8"); };
  $("btnDownAllDoc").onclick = () => { if (!S.result) { toast("请先完成 ④ 意识觉醒"); return; } download((S.result.name || "角色") + "-全新人物成果合集.md", allDocs(), "text/markdown;charset=utf-8"); };

  /* ---------------- ⑤ 对话栏 ---------------- */
  function bootChat(res) {
    const log = $("log"); log.innerHTML = "";
    S.chat = AW.Chat.create(res.chat, {
      addMsg: (who, body, heart) => {
        const dv = document.createElement("div"); dv.className = "msg" + (who === "me" ? " me" : "");
        const av = document.createElement("div"); av.className = "av"; av.textContent = who === "me" ? "我" : res.chat.avatar;
        const b = document.createElement("div"), bub = document.createElement("div");
        bub.className = "bubble"; bub.textContent = body; b.appendChild(bub);
        if (heart) { const h = document.createElement("div"); h.className = "heart"; h.textContent = heart; b.appendChild(h); }
        dv.appendChild(av); dv.appendChild(b); log.appendChild(dv); log.scrollTop = log.scrollHeight;
      },
      addSys: text => { const d = document.createElement("div"); d.className = "sysline"; d.textContent = text; log.appendChild(d); log.scrollTop = log.scrollHeight; },
      clearLog: () => { log.innerHTML = ""; },
      toast,
      updateUI: () => {
        const st = S.chat.state;
        $("bStage").textContent = "迷宫 · " + ["边缘", "回廊", "中心"][S.chat.stageOf(st.turn)];
        $("bStage").className = "badge" + (S.chat.stageOf(st.turn) === 2 ? " warn" : "");
        $("bTurn").textContent = "第 " + st.turn + " 轮";
      },
      onProactive: q => { toast(res.name + " 主动问了你一个问题（" + q.tag + "）"); }
    });
    $("quick").innerHTML = "";
    res.chat.quick.forEach(q => { const b = document.createElement("button"); b.textContent = q; b.onclick = () => S.chat.send(q); $("quick").appendChild(b); });
    S.chat.setInject($("trainInject").checked);
    S.chat.setKnowledge(AW.KB);
    if (S.training.corpus.length) S.chat.setTrained(S.training.corpus);
    S.chat.boot();
    if (S.ollama && S.ollama.ok) applyEngine(true);   // 觉醒完成即接上本地大模型
  }
  const needChat = () => { if (!S.chat) { toast("请先完成 ④ 意识觉醒，进入 ⑦ 对话后才能使用"); return false; } return true; };
  $("btnSend").onclick = () => { if (!needChat()) return; S.chat.send($("chatInput").value); $("chatInput").value = ""; };
  $("chatInput").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("btnSend").click(); } };
  $("btnAsk").onclick = () => { if (!needChat()) return; const q = S.chat.askNow(true); if (!q) toast("提问池已轮完一轮，仍可继续对话"); };
  $("btnToggleAsk").onclick = () => { if (!needChat()) return; const on = S.chat.setAutoAsk(!S.chat.state.autoAsk); $("bAsk").textContent = "主动提问：" + (on ? "开" : "关"); $("bAsk").className = "badge " + (on ? "on" : ""); toast("自动主动提问已" + (on ? "开启" : "关闭")); };
  $("btnReset").onclick = () => { if (!needChat()) return; S.chat.reset(); toast("已开启新的一日"); };
  $("btnGrowth").onclick = () => { if (!needChat()) return; copy(S.chat.exportGrowth()); };
  $("btnExportPrompt").onclick = () => { if (!needChat()) return; copy(S.chat.exportPrompt()); };
  $("btnConnect").onclick = () => {
    if (!needChat()) return;
    try { S.chat.goOllama();
      S.chat.connect($("apiBase").value.trim(), $("apiKey").value.trim(), $("apiModel").value.trim());
      $("bEngine").textContent = "在线引擎"; $("bEngine").className = "badge warn";
      syncEngineBadge(); toast("已启用在线引擎（人格锚每 6 轮重注入）"); }
    catch (e) { toast(e.message); }
  };
  $("btnOffline").onclick = () => { if (!needChat()) return; S.chat.goOllama(); S.chat.goOffline();
    $("bEngine").textContent = "离线引擎"; $("bEngine").className = "badge on";
    syncEngineBadge(); toast("已回到离线引擎"); };

  /* ---------------- ⑧ 人物图片（v6.5） ---------------- */
  function imgNote(msg, ok) {
    const n = $("portraitProg"); n.style.display = "block";
    n.className = "notice" + (ok ? " ok" : ""); n.textContent = msg;
  }
  function renderPortrait() {
    const img = $("finalPortrait");
    if (S.portrait && S.portrait.b64) {
      img.src = "data:" + (S.portrait.mime || "image/png") + ";base64," + S.portrait.b64;
      $("bPortrait").textContent = "已按提示词生成"; $("bPortrait").className = "badge on";
      $("btnDownImage").disabled = false;
    } else {
      img.src = "portrait-demo.png";
      $("bPortrait").textContent = "写实示例图"; $("bPortrait").className = "badge";
      $("btnDownImage").disabled = true;
    }
  }
  $("finalPortrait").onerror = () => { $("finalPortrait").style.display = "none"; $("portraitEmpty").style.display = "block"; };
  $("finalPortrait").onload = () => { $("finalPortrait").style.display = "block"; $("portraitEmpty").style.display = "none"; };
  async function generateImage() {
    if (S.imgBusy) return;
    const spec = S.portraitSpec || (S.result ? AW.Final.portrait(S.result) : null);
    if (!spec) { toast("请先生成 ⑧ 全新人物成果"); return; }
    if (!S.bridge) { imgNote("出图需先启动同目录的「网络桥接」转发图像接口（双击「启动工作台.bat」）。"); return; }
    /* v6.9：默认本地 SD WebUI，参数全部预置，无需填写。 */
    const base = ($("imgBase") && $("imgBase").value.trim()) || "http://127.0.0.1:7860";
    S.imgBusy = true;
    const btn = $("btnGenImage"); btn.disabled = true;
    S.imgCtrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
    const sig = S.imgCtrl ? S.imgCtrl.signal : undefined;
    let finalPrompt = spec.en, tr = null;
    try {
      // v6.6：本地大模型出图（SD WebUI）先译中文提示词为英文，SD 对英文理解更好、出图更准
      const mode = $("imgBackend").value;
      const doTranslate = $("imgTranslate") ? $("imgTranslate").checked : (mode === "sd");
      if (doTranslate && spec.zh) {
        imgNote("正在用本地大模型把绘图提示词翻译成英文（SD 专用）……");
        tr = await api("/api/prompt/translate", {
          text: spec.zh, model: (S.ollama && S.ollama.model) || (($("ollamaModel") || {}).value || "")
        }, "POST", 90000, sig);
        if (tr && tr.ok && tr.text) {
          finalPrompt = tr.text;
          if ($("imgPromptPreview")) $("imgPromptPreview").textContent = "【" + (tr.engine || "en") + "】" + finalPrompt;
        } else {
          imgNote("翻译失败，改用成果栏自带英文提示词出图：" + ((tr && tr.note) || ""));
          finalPrompt = spec.en;
        }
      }
      /* v8.1：本地 SD 首次出图要拉起 WebUI（装依赖/编译内核），可能数分钟；
         先探测 SD 状态，未运行则放宽超时并明确告知用户，避免 150 秒被前端掐断。 */
      let imgTimeout = 150000;
      if (mode === "sd") {
        try {
          const st = await api("/api/sd/status", null, "GET", 8000);
          if (st && st.ok && st.installed && !st.running) {
            imgTimeout = 600000;
            imgNote("本地 SD WebUI 未运行，正在自动启动（首次启动需编译内核，可能 3-8 分钟，请耐心等待）……");
          } else if (st && st.ok && !st.installed) {
            imgNote("未检测到本地 SD WebUI（" + (st.dir || "未配置") + "），请先安装或改用在线图像接口。");
            throw new Error("未安装本地 SD WebUI：" + (st.dir || ""));
          }
        } catch (e) {
          if (/未安装本地 SD/.test(e.message)) throw e;
          /* 探测失败不阻断出图，按未知状态放宽超时 */
          imgTimeout = 420000;
        }
      }
      if (imgTimeout === 150000) imgNote("正在出图……（本地模型先译英文后生成；上限 150 秒，随时可点顶部「强制恢复」中断）");
      const r = await api("/api/image/generate", {
        mode: mode, base, key: $("imgKey").value.trim(),
        model: $("imgModel").value.trim(), prompt: finalPrompt, negative: spec.negative, size: "1024x1536"
      }, "POST", imgTimeout, sig);      if (!r.ok) throw new Error(r.note || "未返回图片");
      S.portrait = { b64: r.b64, mime: r.mime || "image/png", prompt: finalPrompt, engine: tr ? tr.engine : "en" };
      renderPortrait();
      imgNote("人物图片已生成（约 " + Math.round((r.bytes || 0) / 1024) + " KB，提示词引擎 " + (tr ? tr.engine : "en") + "），可下载 .png。", true);
      toast("人物图片已生成");
    } catch (e) { imgNote("出图失败：" + e.message); }
    finally { S.imgBusy = false; S.imgCtrl = null; btn.disabled = false; }
  }
  $("btnGenImage").onclick = generateImage;
  $("btnDownImage").onclick = () => {
    if (!S.portrait) { toast("请先点「生成人物图片」"); return; }
    const ext = /jpe?g/i.test(S.portrait.mime || "") ? ".jpg" : ".png";
    const a = document.createElement("a"); a.href = "data:" + (S.portrait.mime || "image/png") + ";base64," + S.portrait.b64;
    a.download = (S.result ? S.result.name + "-" : "") + "人物图片" + ext;
    document.body.appendChild(a); a.click(); a.remove();
  };
  $("btnResetImage").onclick = () => { S.portrait = null; renderPortrait(); imgNote("已切回随程序附带的写实示例图。"); };
  $("btnCopyPrompt").onclick = () => {
    const spec = S.portraitSpec || (S.result ? AW.Final.portrait(S.result) : null);
    if (spec) copy(spec.en); else toast("请先生成成果");
  };
  /* v6.9：高级设置折叠开关（默认收起，界面更简洁） */
  const imgAdv = $("imgAdvanced"); if (imgAdv) imgAdv.open = false;
  const btnImgSettings = $("btnImgSettings");
  if (btnImgSettings && imgAdv) btnImgSettings.onclick = () => {
    imgAdv.open = !imgAdv.open;
    btnImgSettings.textContent = imgAdv.open ? "⚙ 收起高级设置" : "⚙ 高级设置";
  };

  /* ---------------- 导出独立对话程序 ---------------- */
  function buildStandalone(res) {
    // v6.5：把自我训练语料、训练结业元信息、知识库摘要、结业写实提示词与对话偏好一并固化
    const dlg = S.chat ? S.chat.exportDialogue() : null;
    const sp = S.portraitSpec;
    const chatCfg = Object.assign({}, res.chat, {
      trained: (S.training.corpus || []).slice(),
      training_meta: S.training.meta || {},
      learned_seed: dlg ? dlg.learned : [],
      kb_digest: AW.KB.digest(),
      appearance: Object.assign({}, (res.chat && res.chat.appearance) || res.appearance || {},
        sp ? { image_prompt: { zh: sp.zh, en: sp.en, negative: sp.negative, params: sp.params } } : {})
    });
    const cfg = JSON.stringify(chatCfg).replace(/<\/script/gi, "<\\/script");
    const engine = (AW.__ENGINE_SRC__ || "").replace(/<\/script/gi, "<\\/script");
    return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(res.name) + ' · 独立对话程序</title>' +
      '<style>' + (AW.__CSS__ || "body{font-family:serif;max-width:820px;margin:auto;padding:16px;background:#f4f2eb;color:#22302f}") + '</style></head><body>' +
      '<div class="wrap"><header><div class="brand"><span class="dot"></span><div><h1>' + esc(res.name) + '</h1>' +
      '<small>新的一日 · 姓名已抹去 · 有这一生，也能长</small></div></div>' +
      '<span class="badge" id="bEngine">离线引擎</span><span class="badge" id="bStage">迷宫 · 边缘</span><span class="badge" id="bTurn">第 0 轮</span></header>' +
      '<div class="card"><div class="chat" style="position:static"><div class="log" id="log"></div>' +
      '<div class="composer"><div class="quick" id="quick"></div><div class="row"><input id="chatInput" placeholder="说句话……">' +
      '<button class="btn primary" id="btnSend">发送</button></div><div class="toolbar">' +
      '<button class="btn sm" id="btnAsk">让 TA 问我</button><button class="btn sm" id="btnReset">新的一日</button>' +
      '<button class="btn sm" id="btnGrowth">成长日志</button><button class="btn sm" id="btnExportPrompt">导出 Prompt</button>' +
      '<button class="btn sm" id="btnPortrait">绘图提示词</button></div></div></div></div>' +
      '<footer>姓名与源角色自传已抹除；会话不持久化；单文件无外部依赖。</footer></div><div class="toast" id="toast"></div>' +
      '<script>' + engine + '\nwindow.__CHAT_CFG__=' + cfg + ';\n' + STANDALONE_BOOT + '<\/script></body></html>';
  }
  const STANDALONE_BOOT = [
    '(function(){var A=window.AW,c=window.__CHAT_CFG__,$=function(i){return document.getElementById(i)};',
    'function toast(m){var t=$("toast");t.textContent=m;t.classList.add("show");setTimeout(function(){t.classList.remove("show")},2000)}',
    'var log=$("log");var ch=A.Chat.create(c,{',
    'addMsg:function(w,b,h){var d=document.createElement("div");d.className="msg"+(w==="me"?" me":"");',
    'var av=document.createElement("div");av.className="av";av.textContent=w==="me"?"我":c.avatar;',
    'var x=document.createElement("div"),q=document.createElement("div");q.className="bubble";q.textContent=b;x.appendChild(q);',
    'if(h){var y=document.createElement("div");y.className="heart";y.textContent=h;x.appendChild(y)}',
    'd.appendChild(av);d.appendChild(x);log.appendChild(d);log.scrollTop=log.scrollHeight},',
    'addSys:function(t){var d=document.createElement("div");d.className="sysline";d.textContent=t;log.appendChild(d);log.scrollTop=log.scrollHeight},',
    'clearLog:function(){log.innerHTML=""},toast:toast,',
    'updateUI:function(){var n=ch.state.turn;$("bStage").textContent="迷宫 · "+["边缘","回廊","中心"][ch.stageOf(n)];$("bTurn").textContent="第 "+n+" 轮"},',
    'onProactive:function(){toast(c.name+" 主动问了你一个问题")}});',
    'c.quick.forEach(function(q){var b=document.createElement("button");b.textContent=q;b.onclick=function(){ch.send(q)};$("quick").appendChild(b)});',
    '$("btnSend").onclick=function(){ch.send($("chatInput").value);$("chatInput").value=""};',
    '$("chatInput").onkeydown=function(e){if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();$("btnSend").click()}};',
    '$("btnAsk").onclick=function(){ch.askNow(true)};$("btnReset").onclick=function(){ch.reset()};',
    // v6.7：复制兜底——file:// 或非 HTTPS 下 navigator.clipboard 不可用，退回 execCommand
    'function copy(t,m){function fb(){var e=document.createElement("textarea");e.value=t;e.setAttribute("readonly","");e.style.position="fixed";e.style.top="-1000px";document.body.appendChild(e);e.select();try{document.execCommand("copy")}catch(x){}document.body.removeChild(e);toast(m)}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(function(){toast(m)},fb)}else{fb()}}',
    '$("btnGrowth").onclick=function(){copy(ch.exportGrowth(),"成长日志已复制")};',
    '$("btnExportPrompt").onclick=function(){copy(ch.exportPrompt(),"人格 Prompt 已复制")};',
    '$("btnPortrait").onclick=function(){copy(ch.exportPortrait(),"中英绘图提示词已复制")};',
    'ch.setTrained(c.trained||[]);',
    'ch.setTrainingContext(c.training_meta||{});',
    'if(A.Ollama){A.Ollama.detect(location.protocol.indexOf("http")===0?location.origin:"").then(function(conn){',
    '  if(!conn.ok)return;var m=(conn.models[0]||{}).name;if(!m)return;',
    '  ch.setOllama(conn,m,c.trained||[]);',
    '  var b=$("bEngine");if(b){b.textContent="本地大模型 · "+m;b.className="badge on";}',
    '  toast("已连接本地 Ollama："+m);',
    '}).catch(function(){});}',
    'ch.boot()})();'
  ].join("\n");

  /* ---------------- 杂项 ---------------- */
  $("btnHelp").onclick = () => {
    toast("顺序路径：①原著 → ②蒸馏 → ③编辑 → ④意识觉醒 → ⑤三类知识库（手动/自有/外部） → ⑥默认 50 轮自我训练 → ⑦本地大模型对话 → 点「暂时完成对话」→ ⑧全新人物成果");
    $("searchNote").scrollIntoView({ behavior: "smooth", block: "center" });
  };
  /* 步骤条按解锁状态门控：未完成的环节点不进去，也不会露出最后的成果 */
  document.querySelectorAll("#steps button").forEach(b => b.onclick = () => {
    const k = Number(b.dataset.step);
    if (k <= 4) {
      $("viewWork").style.display = "none"; $("viewInput").style.display = "block";
      // v7.0 修复：②③④ 指向蒸馏稿卡片；若尚未蒸馏，cardDraft 仍是 display:none，
      // 只 scrollIntoView 会「点了没反应」。先按阶段显示正确卡片，并给出明确提示。
      if (k === 1) {
        $("cardInput").style.display = "block";
        $("cardInput").scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        if (!S.draft) {
          toast("请先完成 ② 提取蒸馏：粘贴原著后点「提取蒸馏」，才能进入 ③ 编辑 / ④ 觉醒");
          $("cardInput").style.display = "block";
          $("cardInput").scrollIntoView({ behavior: "smooth", block: "start" });
          setStep(1); return;
        }
        $("cardDraft").style.display = "block";
        $("cardDraft").scrollIntoView({ behavior: "smooth", block: "start" });
      }
      setStep(k); return;
    }
    if (!S.result) { toast("请先完成 ④ 意识觉醒"); return; }
    const need = k - 4;
    const key = ["kb", "train", "chat", "final"][need - 1];
    if (need > S.maxPhase) { toast("尚未解锁「" + PHASE_NAME[key] + "」：请先完成上一步"); return; }
    $("viewInput").style.display = "none"; $("viewWork").style.display = "block";
    setPhase(key);
    if (key === "kb") renderKB();
    ({ kb: $("cardKB"), train: $("cardTrain"), chat: $("phaseChat"), final: $("phaseFinal") }[key])
      .scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("fBoundary").textContent = AW.BOUNDARY + " " + AW.COPYRIGHT;
  /* 便于自检与二次开发：只读状态 + 独立程序导出函数 */
  AW.__state = S; AW.__buildStandalone = buildStandalone; AW.__md = md2html;

  /* ---------------- 存活看门狗与强制恢复（v6.2） ----------------
   * 目的：任何情况下都不让 UI 停留在「点了没反应」的状态。
   * ① 2 秒心跳：显示通道忙闲；若主线程曾被阻塞 >8 秒，自动清理在途任务；
   * ② 未捕获的 Promise 异常不再静默变成死锁；
   * ③ 顶部「强制恢复」按钮随时中断所有请求并解除按钮锁定。
   * -------------------------------------------------------------- */
  const WATCH = { beat: Date.now(), cooling: false };
  function recover(silent) {
    try { if (AW.Ollama && AW.Ollama.cancelAll) AW.Ollama.cancelAll(); } catch (e) {}
    try { if (S.chat && S.chat.cancel) S.chat.cancel(); } catch (e) {}
    if (S.training.running) {
      S.training.abort = true;
      if (S.training.controller) { try { S.training.controller.abort(); } catch (e) {} }
    }
    if (S.imgCtrl) { try { S.imgCtrl.abort(); } catch (e) {} }
    S.imgBusy = false;
    ["btnTrain", "btnSearch", "btnFetch", "btnDistill", "btnAwaken", "btnSend",
      "btnEnterChat", "btnSkipTrain", "btnFinishChat", "btnGenImage", "btnFinishKB", "btnSkipKB", "btnKBPaste",
      "btnExtEnrich", "btnExtDetect", "btnOwnReseed"].forEach(id => {
      const el = $(id); if (el) el.disabled = false;
    });
    if (S.chat) S.chat.state.busy = false;
    const b = $("bNet"); if (b) { b.textContent = "通道：已重置"; b.className = "badge on"; }
    if (!silent) toast("已强制恢复：中断全部在途请求并解除按钮锁定");
  }
  AW.__recover = recover;
  const rb = $("btnRecover"); if (rb) rb.onclick = () => recover(false);

  /* ---------------- v8.5.3 一键自修复 ---------------- */
  /* 诊断/修复走桥接 /api/selfheal；不依赖 S.bridge（桥接未探测到也能自行探测）。 */
  function shBase() {
    const c = [];
    if (location.protocol.startsWith("http") && location.port) c.push(location.origin);
    c.push("http://127.0.0.1:8791", "http://localhost:8791");
    return c;
  }
  async function shCall(path, body, timeoutMs) {
    let last = "";
    for (const base of shBase()) {
      try {
        const ac = (typeof AbortController !== "undefined") ? new AbortController() : null;
        const timer = ac ? setTimeout(() => { try { ac.abort(); } catch (e) {} }, timeoutMs || 20000) : null;
        const opt = { method: body ? "POST" : "GET", headers: {}, cache: "no-store" };
        if (body) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
        if (ac) opt.signal = ac.signal;
        const r = await fetch(base + path, opt);
        if (timer) clearTimeout(timer);
        if (r.ok) return await r.json();
        last = "HTTP " + r.status;
      } catch (e) { last = e.message; }
    }
    throw new Error(last || "无法连接桥接");
  }
  function shRender(d) {
    const box = $("shReport"); if (!box) return;
    if (!d || !Array.isArray(d.items)) { box.innerHTML = "<div class='notice'>诊断返回异常：" + esc(String((d && d.note) || "无数据")) + "</div>"; return; }
    const rows = d.items.map(it => {
      const cls = it.ok ? "ok" : "";
      const mark = it.ok ? "✓" : (it.fixable ? "⚠ 可修复" : "✗");
      return "<div class='notice " + cls + "' style='margin:5px 0'><b>" + mark + " " + esc(it.name) + "</b> — " + esc(it.detail) + "</div>";
    }).join("");
    box.innerHTML = rows + (d.note ? "<div style='margin-top:8px;color:var(--muted)'>" + esc(d.note) + "</div>" : "");
  }
  function shNote(msg, cls) {
    const el = $("selfHealNote"); if (!el) return;
    el.className = "notice" + (cls ? " " + cls : ""); el.textContent = msg;
  }
  const shBtn = $("btnSelfHeal");
  if (shBtn) shBtn.onclick = () => {
    const c = $("cardSelfHeal");
    c.style.display = (c.style.display === "none") ? "block" : "none";
    if (c.style.display === "block") { c.scrollIntoView({ behavior: "smooth", block: "start" }); shDiag(); }
  };
  const shClose = $("btnShClose");
  if (shClose) shClose.onclick = () => { const c = $("cardSelfHeal"); if (c) c.style.display = "none"; };
  async function shDiag() {
    shNote("正在诊断启动端、主程序与桥接…");
    try {
      const d = await shCall("/api/selfheal", null, 25000);
      shRender(d);
      shNote(d.healthy ? "诊断完成：全部正常。" : "诊断完成：发现 " + d.items.filter(x => !x.ok).length + " 项问题，可修复项请点「自动修复」。", d.healthy ? "ok" : "");
    } catch (e) { shNote("诊断失败：" + e.message + "。若桥接未启动，请用桌面「一键修复.bat」独立修复。"); }
  }
  async function shFix() {
    shNote("正在自动修复（重建启动端 / 必要时重新打包主程序）…");
    try {
      const d = await shCall("/api/selfheal", { mode: "fix" }, 120000);
      shRender(d.after || d);
      const acts = (d.actions || []).map(a => a.name + "：" + (a.ok ? "成功" : "失败")).join("；");
      shNote("修复完成：" + acts + (d.ok ? "，全部正常。" : "，仍有项目需关注（见上）。"), d.ok ? "ok" : "");
      toast(d.ok ? "一键修复完成" : "修复完成，仍有项目需关注");
    } catch (e) { shNote("修复失败：" + e.message + "。请用桌面「一键修复.bat」独立修复。"); }
  }
  const shDiagBtn = $("btnShDiag"); if (shDiagBtn) shDiagBtn.onclick = shDiag;
  const shFixBtn = $("btnShFix"); if (shFixBtn) shFixBtn.onclick = shFix;
  const shReload = $("btnShReload"); if (shReload) shReload.onclick = () => { try { location.reload(true); } catch (e) { location.href = location.href; } };
  window.addEventListener("unhandledrejection", e => {
    try {
      const m = String((e.reason && e.reason.message) || e.reason || "").slice(0, 80);
      recover(true); toast("后台任务异常已自动恢复：" + m);
    } catch (x) {}
  });
  /* v6.6 看门狗重构：
   * 旧版用「主线程 gap>8s」判定卡死，会在本地大模型长任务（训练/出图/翻译）
   * 正常占用主线程时误判并 recover，把在途请求全部中断——反而制造「无响应」。
   * 新版：① 只在「确实有在途任务」时把 gap 记为正常忙碌，延后判定；
   *       ② 用 document.hidden 感知后台标签页，切回时不误判；
   *       ③ 阈值提高到 20s，且必须连续两次超阈值才恢复，避免偶发 GC 抖动。 */
  const TASK_BUSY = () => !!(S.training.running || S.imgBusy || (S.chat && S.chat.state && S.chat.state.busy));
  setInterval(() => {
    const now = Date.now(), gap = now - WATCH.beat;
    WATCH.beat = now;
    let net = { active: 0, queued: 0 };
    try { net = AW.Ollama.netInfo(); } catch (e) {}
    const b = $("bNet");
    if (b) {
      const busy = net.active || net.queued || TASK_BUSY();
      b.textContent = busy ? "通道：忙 " + (net.active || 0) + "/" + (net.queued || 0) : "通道：空闲";
      b.className = "badge" + (busy ? " warn" : " on");
    }
    // 后台标签页、正在跑长任务时，主线程延迟属于正常，不判卡死
    if (document.hidden || TASK_BUSY() || net.active || net.queued) { WATCH.strikes = 0; return; }
    if (gap > 20000) {
      WATCH.strikes = (WATCH.strikes || 0) + 1;
      if (WATCH.strikes >= 2 && !WATCH.cooling) {
        WATCH.cooling = true; WATCH.strikes = 0;
        recover(true);
        toast("检测到页面曾短暂无响应，已自动清理在途任务");
        setTimeout(() => { WATCH.cooling = false; }, 15000);
      }
    } else WATCH.strikes = 0;
  }, 2000);

  /* ================= v8.0 剧团工坊：原创化 → 独立人生 → 角色库 → 派工台 ================= */
  const TR = { shell: null, memory: null, orig: null, applied: null, jobs: [], report: "" };

  function rbNote(msg, cls) {
    const n = $("rbProg"); if (!n) return;
    n.style.display = "block"; n.className = "notice" + (cls ? " " + cls : ""); n.textContent = msg;
  }
  function stNote(msg, cls) {
    const n = $("stProg"); if (!n) return;
    n.style.display = "block"; n.className = "notice" + (cls ? " " + cls : ""); n.textContent = msg;
  }

  /* 成果生成后开放剧团工坊 */
  function troupeOpen() {
    const v = $("viewTroupe"); if (!v) return;
    v.style.display = "block";
    rbFillEras(); renderRoster(); renderStudioActors();
  }

  /* ---------- ⑨ 原创化改造 ---------- */
  function rbFillEras() {
    const e = $("rbEra"); if (!e || !AW.Reborn) return;
    const cur = e.value;
    e.innerHTML = AW.Reborn.ERAS_LIST.map(x => '<option value="' + esc(x) + '">' + esc(x) + "</option>").join("");
    if (cur && AW.Reborn.ERAS_LIST.indexOf(cur) >= 0) e.value = cur;
    rbFillWorlds();
  }
  function rbFillWorlds() {
    const w = $("rbWorld"), e = $("rbEra"); if (!w || !e || !AW.Reborn) return;
    const cur = w.value;
    w.innerHTML = AW.Reborn.worldsOf(e.value).map(x => '<option value="' + esc(x) + '">' + esc(x) + "</option>").join("");
    if (cur && w.querySelector('option[value="' + cur + '"]')) w.value = cur;
  }
  function rbOpts() {
    return {
      era: $("rbEra").value, world: $("rbWorld").value,
      role: ($("rbRole").value || "").trim(), name: ($("rbName").value || "").trim(),
      gender: $("rbGender").value, age: Number($("rbAge").value) || 26,
      sourceCharacter: (S.draft && S.draft.meta && S.draft.meta.character) || (S.result && S.result.name) || ""
    };
  }
  function rbRenderShell() {
    const s = TR.shell; if (!s) { $("rbShell").textContent = "（尚未生成外壳）"; return; }
    const L = [];
    L.push("姓名：" + s.name + "　性别：" + s.gender + "　年龄：" + s.age);
    L.push("时代：" + s.era + "　世界观：" + s.world);
    L.push("身份职业：" + s.role);
    L.push("这一生的基调：" + s.tone.text);
    L.push("  想要：" + s.tone.want);
    L.push("  真正缺的：" + s.tone.need);
    L.push("常待的地方：" + s.places.join("、"));
    L.push("手边旧物：" + s.objects.join("、"));
    L.push("");
    L.push("身边的关系（只给位置，不给姓名）：");
    s.relations.forEach((x, i) => L.push("  " + (i + 1) + ". " + x.place + " —— " + x.note));
    $("rbShell").textContent = L.join("\n");
  }
  function rbRenderOrig(o) {
    if (!o) { $("rbOrig").textContent = "（尚未检测）"; return; }
    const L = [];
    L.push("原创度 " + o.score + " 分 · " + o.level + " · 风险" + o.risk);
    L.push("");
    o.items.forEach(it => {
      L.push("· " + it.kind + "：" + it.detail);
      if (it.fix) L.push("    → " + it.fix);
    });
    $("rbOrig").textContent = L.join("\n");
    const b = $("bReborn");
    b.textContent = "原创度 " + o.score + " 分 · " + o.level;
    b.className = "badge " + (o.score >= 85 ? "on" : (o.score >= 70 ? "warn" : ""));
  }
  function rbRenderMemory(m) {
    if (!m) { $("rbMemory").textContent = "（尚未分层）"; return; }
    const L = [];
    L.push("【清晰 · 属于他自己的新人生】" + m.counts.clear + " 条");
    m.clear.forEach(x => L.push("  - " + x));
    L.push("");
    L.push("【模糊 · 只剩影子，说不清细节】" + m.counts.vague + " 条");
    m.vague.forEach(x => L.push("  - " + x));
    L.push("");
    L.push("【似曾相识 · 听着耳熟，但不属于自己】" + m.counts.deja + " 条");
    m.deja.forEach(x => L.push("  - " + x));
    L.push("");
    L.push("【已抹除 · 原著自传】" + m.counts.erased + " 条");
    m.erased.forEach(x => L.push("  - " + x));
    $("rbMemory").textContent = L.join("\n");
  }

  if ($("rbEra")) $("rbEra").onchange = rbFillWorlds;
  if ($("btnRbRandom")) $("btnRbRandom").onclick = () => {
    if (!S.result) { toast("请先完成 ⑧ 全新人物成果"); return; }
    TR.shell = AW.Reborn.shell(Object.assign(rbOpts(), { seed: Date.now() % 2000000000 }));
    $("rbName").value = TR.shell.name; $("rbRole").value = TR.shell.role;
    rbRenderShell();
    rbNote("已随机一套外壳：「" + TR.shell.name + "」· " + TR.shell.era + "·" + TR.shell.world + " · " +
      TR.shell.role + "。可改姓名与职业，再点「生成外壳并改造」。", "ok");
  };
  if ($("btnRbRun")) $("btnRbRun").onclick = () => {
    if (!S.result || !S.draft) { toast("请先完成 ⑧ 全新人物成果"); return; }
    const b = $("btnRbRun"); b.disabled = true;
    try {
      const opt = rbOpts();
      opt.seed = opt.seed || (Date.now() % 2000000000);
      const shell = AW.Reborn.shell(opt);
      const memory = AW.Reborn.memory(S.result, S.draft, shell);
      const applied = AW.Reborn.apply(S.result, S.draft, shell);
      const orig = AW.Reborn.detect(applied, S.draft, shell);
      TR.shell = shell; TR.memory = memory; TR.orig = orig; TR.applied = applied;
      TR.report = AW.Reborn.render(shell, memory, orig);
      /* 改造后让后续对话、成果、上工都按改造后的角色走 */
      S.result = applied;
      if (S.chat) { try { S.chat.setFinalSystem(applied.system); } catch (e) {} }
      if ($("chatName")) $("chatName").textContent = shell.name;
      if ($("wName")) $("wName").textContent = shell.name;
      rbRenderShell(); rbRenderOrig(orig); rbRenderMemory(memory);
      rbNote("已改造为「" + shell.name + "」：外壳全换，灵魂层未动。原创度 " + orig.score + " 分（" + orig.level +
        "）。后续对话、成果与上工都按改造后的角色进行。", orig.score >= 85 ? "ok" : "");
      toast("原创化改造完成：" + shell.name);
    } catch (e) { rbNote("改造失败：" + e.message); }
    finally { b.disabled = false; }
  };
  if ($("btnRbDetect")) $("btnRbDetect").onclick = () => {
    if (!S.result || !S.draft) { toast("请先完成 ⑧ 全新人物成果"); return; }
    const o = AW.Reborn.detect(S.result, S.draft, TR.shell);
    TR.orig = o; rbRenderOrig(o);
    rbNote("已检测当前角色（含已改造部分）的原创度：" + o.score + " 分 · " + o.level + " · 风险" + o.risk + "。", o.score >= 85 ? "ok" : "");
  };
  if ($("btnRbDownload")) $("btnRbDownload").onclick = () => {
    if (!TR.report) { toast("先点「生成外壳并改造」，再下载报告"); return; }
    download(((TR.shell && TR.shell.name) || "角色") + "-原创化改造报告.md", TR.report, "text/markdown;charset=utf-8");
  };

  /* ---------- ⑩ 独立人生 ---------- */
  function nlRender() {
    const el = $("nlBody"); if (!el) return;
    if (!S.newlife) { el.textContent = "（尚未开始新生履历）"; return; }
    el.textContent = AW.NewLife.render(S.newlife);
    const b = $("bNewLife");
    b.textContent = S.newlife.stage + " · " + S.newlife.stats.total + " 件日子";
    b.className = "badge on";
  }
  if ($("btnNlInit")) $("btnNlInit").onclick = () => {
    if (!S.result) { toast("请先完成 ⑧ 全新人物成果"); return; }
    if (S.newlife) { toast("新生履历已在进行中"); nlRender(); return; }
    S.newlife = AW.NewLife.create(S.result, TR.shell);
    nlRender();
    toast("已开始新生履历：" + S.newlife.stage);
  };
  if ($("btnNlSync")) $("btnNlSync").onclick = () => {
    if (!S.newlife) { toast("先点「开始新生履历」"); return; }
    const before = S.newlife.events.length;
    AW.NewLife.fromTraining(S.newlife, S.training);
    if (S.chat) AW.NewLife.fromDialogue(S.newlife, S.chat.exportDialogue());
    if (S.newlife.events.length === before) { toast("训练与对话里暂时没有新的日子可记"); nlRender(); return; }
    /* 新生履历要进对话 System，角色自己记得这些日子 */
    if (S.chat) {
      try {
        const block = AW.NewLife.toPrompt(S.newlife);
        if (block && S.final) { S.final.system = String(S.final.system || "") + "\n\n" + block; S.chat.setFinalSystem(S.final.system); }
      } catch (e) {}
    }
    nlRender();
    toast("已记入 " + (S.newlife.events.length - before) + " 件新日子");
  };
  if ($("btnNlAdd")) $("btnNlAdd").onclick = () => {
    if (!S.newlife) { toast("先点「开始新生履历」"); return; }
    const t = ($("nlTitle").value || "").trim();
    if (!t) { toast("先写标题"); return; }
    AW.NewLife.add(S.newlife, { kind: $("nlKind").value, title: t, detail: ($("nlDetail").value || "").trim(), impact: 2, source: "手动" });
    $("nlTitle").value = ""; $("nlDetail").value = "";
    nlRender(); toast("已添上一件事");
  };
  if ($("btnNlDownload")) $("btnNlDownload").onclick = () => {
    if (!S.newlife) { toast("先点「开始新生履历」"); return; }
    download((S.newlife.name || "角色") + "-新生履历.md", AW.NewLife.render(S.newlife), "text/markdown;charset=utf-8");
  };

  /* ---------- ⑪ 角色库 ---------- */
  function rsFillPick(sel, list, keep) {
    if (!sel) return;
    const cur = keep !== undefined ? keep : sel.value;
    sel.innerHTML = list.length
      ? list.map(x => '<option value="' + esc(x.id) + '">' + esc(x.name) +
        (x.era ? " · " + esc(x.era) + (x.world ? "·" + esc(x.world) : "") : "") + "</option>").join("")
      : '<option value="">（角色库为空）</option>';
    if (cur && sel.querySelector('option[value="' + cur + '"]')) sel.value = cur;
  }
  function renderRoster() {
    if (!AW.Roster) return;
    const list = AW.Roster.list();
    const b = $("bRoster");
    if (b) { b.textContent = list.length + " 个角色"; b.className = "badge " + (list.length ? "on" : ""); }
    const el = $("rsList");
    if (el) {
      el.textContent = list.length
        ? list.map((x, i) => (i + 1) + ". " + x.name +
          (x.era ? "　" + x.era + (x.world ? "·" + x.world : "") : "") +
          (x.role ? "　" + x.role : "") +
          (x.stage ? "　「" + x.stage + "」" : "") +
          (x.auto ? "　自主 " + x.auto + " 条" : "") +
          (x.score != null ? "　原创度 " + x.score : "") +
          (x.uses ? "　上工 " + x.uses + " 次" : "") +
          "\n    更新于 " + (x.updated_at || "").slice(0, 16) + (x.notes ? "　备注：" + x.notes : "") +
          (x.last_auto ? "\n    最近自省 " + String(x.last_auto.at || "").slice(5, 16) + "：" + x.last_auto.detail : "")).join("\n")
        : "（角色库为空）";
    }
    rsFillPick($("rsPick"), list);
    rsFillPick($("rsPickB"), list);
    if ($("rsDiary")) $("rsDiary").textContent = AW.Roster.diary(30);
    renderStudioActors();
  }
  function rsCurrent() {
    const id = ($("rsPick") || {}).value;
    if (!id) { toast("先在角色库里选一个角色"); return null; }
    const it = AW.Roster.get(id);
    if (!it) { toast("角色库里没有这个角色"); return null; }
    return it;
  }
  if ($("btnRsSave")) $("btnRsSave").onclick = () => {
    if (!S.result) { toast("请先完成 ⑧ 全新人物成果"); return; }
    const item = AW.Roster.fromResult(S.result, S.draft, {
      shell: TR.shell, memory: TR.memory, originality: TR.orig, newlife: S.newlife,
      trained: (S.training.meta || {}).rounds || 0, talks: S.chat ? S.chat.exportDialogue().turn : 0,
      jobs: TR.jobs.length, notes: ($("rsNote") || {}).value || ""
    });
    const r = AW.Roster.add(item);
    if (!r.ok) { toast(r.note || "存入失败"); return; }
    renderRoster(); toast("已存入角色库：" + item.name);
  };
  if ($("btnRsRefresh")) $("btnRsRefresh").onclick = () => { renderRoster(); toast("已刷新角色库"); };
  if ($("btnRsExport")) $("btnRsExport").onclick = () => {
    const list = AW.Roster.list();
    if (!list.length) { toast("角色库是空的"); return; }
    download("人物觉醒角色库.json", AW.Roster.exportJSON(), "application/json");
  };
  if ($("rsFile")) $("rsFile").onchange = e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const r = AW.Roster.importJSON(String(rd.result || ""));
      if (!r.ok) { toast(r.note || "导入失败"); return; }
      renderRoster(); toast("已导入 " + (r.imported || 0) + " 个角色，共 " + (r.total || 0) + " 个");
    };
    rd.readAsText(f, "utf-8"); e.target.value = "";
  };
  if ($("btnRsClear")) $("btnRsClear").onclick = () => {
    if (!AW.Roster.list().length) { toast("角色库已经是空的"); return; }
    AW.Roster.clear(); renderRoster(); toast("角色库已清空（建议先导出备份）");
  };
  if ($("btnRsCard")) $("btnRsCard").onclick = () => {
    const it = rsCurrent(); if (!it) return;
    $("rsCard").textContent = AW.Roster.card(it);
  };
  if ($("btnRsCopyCard")) $("btnRsCopyCard").onclick = () => {
    const it = rsCurrent(); if (!it) return;
    copy(AW.Roster.card(it));
  };
  if ($("btnRsDownCard")) $("btnRsDownCard").onclick = () => {
    const it = rsCurrent(); if (!it) return;
    download(it.name + "-角色卡.md", AW.Roster.card(it), "text/markdown;charset=utf-8");
  };
  if ($("btnRsDelete")) $("btnRsDelete").onclick = () => {
    const it = rsCurrent(); if (!it) return;
    const r = AW.Roster.remove(it.id);
    if (!r.ok) { toast(r.note || "删除失败"); return; }
    renderRoster(); toast("已删除：" + it.name);
  };
  if ($("btnRsCompare")) $("btnRsCompare").onclick = () => {
    const a = rsCurrent(); if (!a) return;
    const idB = ($("rsPickB") || {}).value;
    if (!idB) { toast("先在第二栏选一个要对比的角色"); return; }
    const b = AW.Roster.get(idB);
    if (!b) { toast("没找到第二个角色"); return; }
    if (b.id === a.id) { toast("选两个不同的角色再对比"); return; }
    $("rsCard").textContent = AW.Roster.compare(a, b);
  };
  if ($("btnRsLoad")) $("btnRsLoad").onclick = () => {
    const it = rsCurrent(); if (!it) return;
    TR.loaded = it;
    renderStudioActors();
    const st = $("stActor");
    if (st) st.value = "lib:" + it.id;
    const c = $("cardStudio"); if (c) c.scrollIntoView({ behavior: "smooth", block: "start" });
    toast("已载入派工台：" + it.name);
  };

  /* ---------- v8.4 本机常驻 · 自主进化守护 ---------- */
  S.resident = S.resident || { on: false, pending: false, busy: false, dir: "", status: null, sig: "", lastSyncErr: "" };
  let rosterSyncChain = Promise.resolve();
  function rosterDiskPush(store) {
    rosterSyncChain = rosterSyncChain
      .then(() => api("/api/store/save", { roster: store }, "POST", 20000))
      .then(r => { S.resident.lastSyncErr = (r && r.ok) ? "" : ((r && r.note) || "落盘失败"); })
      .catch(e => { S.resident.lastSyncErr = (e && e.message) || String(e); });
    return rosterSyncChain;
  }
  function residentNote(html, cls) {
    const n = $("residentNote"); if (!n) return;
    n.className = "notice" + (cls ? " " + cls : "");
    n.innerHTML = html;
  }
  function pulseText(st) {
    const g = [];
    g.push("本机常驻：" + (st.enabled ? "<b>守护中</b>" : "<b>已暂停</b>"));
    g.push("档案 " + (st.roles || 0) + " 个角色（" + (st.roles_with_life || 0) + " 个有新生履历）");
    g.push("自主记录 " + (st.auto_total || 0) + " 条");
    if (st.interval_min) g.push("每 " + st.interval_min + " 分钟让一个角色独自想通一件事");
    if (st.enabled && st.next_tick) g.push("下一轮约 " + String(st.next_tick).slice(5, 16));
    if (st.last_tick) g.push("上次 " + String(st.last_tick).slice(5, 16));
    if (st.busy) g.push("正在自省…");
    if (!st.ollama_ok) g.push("本机 Ollama 未连接（守护会等待，连接后自动继续）");
    if (st.last_error) g.push("提示：" + esc(st.last_error));
    g.push("文件：" + esc(st.roster_file || S.resident.dir || ""));
    return g.join(" ｜ ");
  }
  function renderResident() {
    const st = S.resident.status;
    const toggle = $("btnPulseToggle");
    if (toggle) toggle.textContent = (st && st.enabled) ? "暂停自主进化" : "开启自主进化";
    if ($("rsDiary") && AW.Roster) $("rsDiary").textContent = AW.Roster.diary(30);
    if (st && S.resident.on) residentNote(pulseText(st), st.enabled ? "ok" : "");
  }
  function setResidentOff(note) {
    S.resident.on = false;
    residentNote(note || "本机常驻：未连接桥接，当前只在浏览器本地保存角色。");
    if ($("rsDiary") && AW.Roster) $("rsDiary").textContent = AW.Roster.diary(30);
    const toggle = $("btnPulseToggle"); if (toggle) toggle.textContent = "开启自主进化";
  }
  async function refreshPulse() {
    if (!S.resident.on) return null;
    try {
      const st = await api("/api/pulse/status", null, "GET", 10000);
      if (st && st.ok) { S.resident.status = st; renderResident(); return st; }
    } catch (e) { /* 保持上次状态 */ }
    return S.resident.status;
  }
  async function pullRosterFromDisk(silent) {
    if (!S.resident.on) return false;
    try {
      const r = await api("/api/store/load", null, "GET", 10000);
      if (!r || !r.ok) throw new Error((r && r.note) || "读取失败");
      const disk = r.roster || { items: [] };
      if (!disk.items.length && AW.Roster.list().length) return false; /* 不拿空档案覆盖内存里的角色 */
      AW.Roster.adoptDisk(disk, { items: [] });
      renderRoster();
      S.resident.sig = (S.resident.status && S.resident.status.roster_updated_at) || disk.updated_at || "";
      return true;
    } catch (e) {
      if (!silent) toast("读取本机档案失败：" + e.message);
      return false;
    }
  }
  async function initResident() {
    if (!AW.Roster || S.resident.on || S.resident.pending) return;
    if (!S.bridge) {
      setResidentOff("本机常驻：未连接桥接，当前只在浏览器本地保存角色（上限 20 个）。用「启动工作台.bat」或 <b>python 网络桥接.py</b> 启动后，档案可落盘本机硬盘并开启自主进化。");
      return;
    }
    S.resident.pending = true;
    try {
      const r = await api("/api/store/load", null, "GET", 10000);
      if (!r || !r.ok) throw new Error((r && r.note) || "读取本机档案失败");
      const local = AW.Roster.peekLocal();
      AW.Roster.useDisk({ save: rosterDiskPush });
      const merged = AW.Roster.adoptDisk(r.roster || { items: [] }, local);
      S.resident.on = true;
      S.resident.dir = r.path || "";
      renderRoster();
      if (merged.count) AW.Roster.save(AW.Roster.load());  /* 把合并结果（含浏览器旧角色）立刻推回硬盘 */
      await rosterSyncChain;
      const st = await refreshPulse();
      S.resident.sig = (st && st.roster_updated_at) || "";
      toast("本机常驻已连接：" + merged.count + " 个角色已落盘" +
        (merged.from_local ? "（并入浏览器旧角色 " + merged.from_local + " 个）" : ""));
    } catch (e) {
      try { AW.Roster.useLocal(); } catch (_) {}
      setResidentOff("本机常驻连接失败：" + esc((e && e.message) || String(e)) + "。已退回浏览器本地保存。");
    } finally {
      S.resident.pending = false;
    }
  }

  if ($("btnResidentSync")) $("btnResidentSync").onclick = async () => {
    if (!S.resident.on) { toast("桥接未连接：请先启动「启动工作台.bat」或 网络桥接.py"); return; }
    const store = AW.Roster.load();
    rosterDiskPush(store);
    await rosterSyncChain;
    if (S.resident.lastSyncErr) { toast("同步失败：" + S.resident.lastSyncErr); return; }
    const st = await refreshPulse();
    toast("已同步 " + store.items.length + " 个角色到本机硬盘" + (st && st.roster_file ? "：" + st.roster_file : ""));
  };
  if ($("btnPulseNow")) $("btnPulseNow").onclick = async () => {
    if (!S.resident.on) { toast("先启动桥接，角色才能常驻本机并自主进化"); return; }
    if (S.resident.busy) { toast("上一轮还在进行，稍等"); return; }
    if (!AW.Roster.list().some(x => x.stage)) { toast("角色库里还没有带新生履历的角色：先在 ⑩ 点「开始新生履历」，再存入角色库"); return; }
    S.resident.busy = true;
    const btn = $("btnPulseNow"); btn.disabled = true;
    residentNote("正在让一个角色独自想一件事（本地模型生成约 20~90 秒，可继续做别的；期间别断开桥接）……", "");
    try {
      await rosterSyncChain;
      const r = await api("/api/pulse/tick", {}, "POST", 190000);
      if (r && r.ok) {
        const st = await refreshPulse();
        await pullRosterFromDisk(true);
        S.resident.sig = (st && st.roster_updated_at) || "";
        renderResident();
        toast("「" + r.role + "」独自想到：" + String(r.detail || "").slice(0, 28) + (String(r.detail || "").length > 28 ? "…" : ""));
      } else {
        toast("本轮未执行：" + ((r && r.note) || "未知原因"));
        await refreshPulse();
      }
    } catch (e) { toast("自主进化失败：" + e.message); await refreshPulse(); }
    finally { S.resident.busy = false; btn.disabled = false; }
  };
  if ($("btnPulseToggle")) $("btnPulseToggle").onclick = async () => {
    if (!S.resident.on) { toast("先启动桥接，才能开启或暂停自主进化"); return; }
    const cur = S.resident.status || {};
    try {
      const st = await api("/api/pulse/config", { enabled: !cur.enabled }, "POST", 10000);
      if (st && st.ok) {
        S.resident.status = st; renderResident();
        toast(st.enabled ? "自主进化已开启（每 " + st.interval_min + " 分钟让一个角色独自想通一件事）" : "自主进化已暂停（角色档案仍保存在本机硬盘）");
      } else toast("设置失败：" + ((st && st.note) || "未知原因"));
    } catch (e) { toast("设置失败：" + e.message); }
  };
  if ($("btnPulseRefresh")) $("btnPulseRefresh").onclick = async () => {
    if (!S.resident.on) { toast("桥接未连接，当前为浏览器本地模式"); return; }
    const st = await refreshPulse();
    const ok = await pullRosterFromDisk(false);
    if (st) S.resident.sig = st.roster_updated_at || S.resident.sig;
    renderResident();
    toast((ok ? "本机档案已刷新：" : "已刷新状态：") + AW.Roster.list().length + " 个角色" +
      (st && st.auto_total ? "，自主记录 " + st.auto_total + " 条" : ""));
  };
  if ($("btnRsDiary")) $("btnRsDiary").onclick = () => {
    const txt = AW.Roster.diary(30);
    const el = $("rsDiary"); if (el) { el.textContent = txt; try { el.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (e) {} }
    const card = $("rsCard"); if (card) card.textContent = txt;
    toast("角色日报已生成（累计 " + AW.Roster.autoEvents().length + " 条自主记录）");
  };
  /* 每 60 秒同步一次守护状态；本机档案有变（角色自己想过事）就自动拉回刷新 */
  setInterval(async () => {
    if (!S.resident.on) return;
    const st = await refreshPulse();
    if (!st) return;
    if (st.roster_updated_at && st.roster_updated_at !== S.resident.sig) {
      const ok = await pullRosterFromDisk(true);
      if (ok) { S.resident.sig = st.roster_updated_at; toast("本机档案有更新（角色自己想过事），角色库已刷新"); }
    }
  }, 60000);

  /* ---------- ⑫ 派工台 · 剧团制作（v8.2） ---------- */
  /* TR.cast   剧团角色（当前成果 / 角色库导入 / 手工添加）
   * TR.bg     背景设计（整部戏共用）
   * TR.costume / TR.scene  服化道
   * TR.shots  每场戏的分镜（按 job.id 存） */
  TR.cast = TR.cast || [];
  TR.bg = TR.bg || AW.Produce.emptyBg();
  TR.costume = TR.costume || null;
  TR.scene = TR.scene || null;
  TR.shots = TR.shots || {};
  TR.castSel = TR.castSel || "";

  function prNote(msg, cls) {
    const el = $("prProg"); if (!el) return;
    if (!msg) { el.style.display = "none"; return; }
    el.style.display = "block"; el.className = "notice" + (cls ? " " + cls : ""); el.textContent = msg;
  }
  function ollConn() { return (S.ollama && S.ollama.ok) ? S.ollama : null; }
  function ollModel() { return (S.ollama && S.ollama.model) || (($("ollamaModel") || {}).value || ""); }

  /* ---- 剧团角色列表 ---- */
  function renderCast() {
    const el = $("castList"); if (!el) return;
    if (!TR.cast.length) {
      el.innerHTML = '<div class="hint">（剧团里还没有角色：可「把当前成果加进来」「从角色库导入」或「＋ 添加角色」）</div>';
      return;
    }
    if (!TR.castSel || !TR.cast.some(a => a.id === TR.castSel)) TR.castSel = TR.cast[0].id;
    el.innerHTML = TR.cast.map(a => {
      const s = AW.Produce.summary(a);
      const tags = s.traits.length
        ? s.traits.map(t => '<span class="tag">' + esc(t) + "</span>").join("")
        : '<span class="tag">（未填特点）</span>';
      const meta = [s.role, s.age, s.era].filter(Boolean).join(" · ");
      return '<div class="castcard' + (a.id === TR.castSel ? " sel" : "") + '" data-id="' + esc(a.id) + '">' +
        '<button class="del" data-del="' + esc(a.id) + '" title="删除这个角色">×</button>' +
        '<div class="cn">' + esc(s.name) + (s.manual ? ' <span class="mk">手动</span>' : "") + "</div>" +
        (meta ? '<div class="cr">' + esc(meta) + "</div>" : "") +
        '<div class="cb">' + esc(s.bio || "（未填简介）") + "</div>" +
        '<div class="ct">' + tags + "</div>" +
        (s.costume ? '<div class="cc">服装：' + esc(String(s.costume).replace(/\s+/g, " ").slice(0, 60)) + "</div>" : "") +
        "</div>";
    }).join("");
    /* 卡片点击：选中；× 删除 */
    el.querySelectorAll(".castcard").forEach(c => {
      c.onclick = ev => {
        const del = ev.target.getAttribute && ev.target.getAttribute("data-del");
        if (del) { ev.stopPropagation(); castRemove(del); return; }
        TR.castSel = c.getAttribute("data-id");
        renderCast(); renderStudioActors();
      };
    });
  }
  function castAdd(actor, quiet) {
    const a = AW.Produce.actor(actor);
    if (!a) { if (!quiet) toast("这个角色不可用"); return false; }
    if (TR.cast.some(x => x.name === a.name)) {
      if (!quiet) toast("剧团里已经有「" + a.name + "」了");
      return false;
    }
    TR.cast.push(a); TR.castSel = a.id;
    renderCast(); renderStudioActors();
    if (!quiet) toast("已加入剧团：" + a.name);
    return true;
  }
  function castRemove(id) {
    const i = TR.cast.findIndex(a => a.id === id);
    if (i < 0) { toast("没找到这个角色"); return; }
    const name = TR.cast[i].name;
    TR.cast.splice(i, 1);
    if (TR.castSel === id) TR.castSel = TR.cast.length ? TR.cast[0].id : "";
    renderCast(); renderStudioActors();
    toast("已从剧团删除：" + name);
  }
  function castCur() { return TR.cast.find(a => a.id === TR.castSel) || null; }

  /* 上工下拉：改用剧团角色 */
  function studioActors() {
    const out = [];
    if (S.result) out.push({ id: "cur", name: (TR.shell && TR.shell.name) || S.result.name + "（当前角色）", src: S.result });
    if (AW.Roster) AW.Roster.list().forEach(x => out.push({ id: "lib:" + x.id, name: x.name + "（角色库）", src: null, libId: x.id }));
    return out;
  }
  function renderStudioActors() {
    const a = $("stActor"), b = $("stActorB");
    if (!a) return;
    /* 优先用剧团角色；剧团为空时退回旧来源 */
    const list = TR.cast.length
      ? TR.cast.map(x => ({ id: "cast:" + x.id, name: x.name + (x.manual ? "（手动）" : "") }))
      : studioActors();
    const curA = a.value, curB = b ? b.value : "";
    const html = list.length
      ? list.map(x => '<option value="' + esc(x.id) + '">' + esc(x.name) + "</option>").join("")
      : '<option value="">（先添加角色到剧团）</option>';
    a.innerHTML = html; if (b) b.innerHTML = html;
    if (curA && a.querySelector('option[value="' + curA + '"]')) a.value = curA;
    else if (TR.castSel && a.querySelector('option[value="cast:' + TR.castSel + '"]')) a.value = "cast:" + TR.castSel;
    if (b && curB && b.querySelector('option[value="' + curB + '"]')) b.value = curB;
    else if (b && TR.cast.length > 1) b.value = "cast:" + TR.cast[1].id;
    const duo = $("stKind") && $("stKind").value === "duo";
    if (b) b.style.display = duo ? "" : "none";
  }
  function stPick(id) {
    if (id && id.indexOf("cast:") === 0) {
      const c = TR.cast.find(a => a.id === id.slice(5)) || null;
      return c ? (c.src || c) : null;
    }
    if (id === "cur") return S.result;
    if (id && id.indexOf("lib:") === 0) return AW.Roster.get(id.slice(4));
    return null;
  }
  function stActorOf(id) {
    if (id && id.indexOf("cast:") === 0) return TR.cast.find(a => a.id === id.slice(5)) || null;
    const src = stPick(id);
    return src ? AW.Produce.actor(src) : null;
  }

  /* ---- 背景 ---- */
  function bgRead() {
    const g = k => (($(k) || {}).value || "").trim();
    TR.bg = {
      era: g("bgEra"), place: g("bgPlace"), society: g("bgSociety"),
      mood: g("bgMood"), detail: g("bgDetail"), props: g("bgProps"), lighting: ""
    };
    return TR.bg;
  }
  function bgWrite(bg) {
    const s = (k, v) => { const el = $(k); if (el) el.value = v || ""; };
    s("bgEra", bg.era); s("bgPlace", bg.place); s("bgSociety", bg.society);
    s("bgMood", bg.mood); s("bgDetail", bg.detail); s("bgProps", bg.props);
  }
  function bgForBrief(brief) {
    /* 把背景拼进情境，让上工时角色知道自己在什么环境里 */
    const t = AW.Produce.bgText(bgRead());
    return t ? brief + "\n\n【背景】\n" + t : brief;
  }

  /* ---- 服化道渲染 ---- */
  function renderCostume() {
    const el = $("costumeBody"); if (!el) return;
    el.textContent = TR.costume ? AW.Produce.costumeText(TR.costume) : "（尚未设计服装）";
  }
  function renderSceneDesign() {
    const el = $("sceneBody"); if (!el) return;
    el.textContent = TR.scene ? AW.Produce.sceneText(TR.scene) : "（尚未设计场景）";
  }
  function renderBoard(job) {
    const el = $("boardBody"); if (!el) return;
    const j = job || TR.jobs[TR.jobs.length - 1];
    const shots = j ? TR.shots[j.id] : null;
    el.textContent = shots ? AW.Produce.renderShots(shots) : "（演完一场后自动分镜）";
  }
  function renderScript(text) {
    const el = $("scriptBody"); if (!el) return;
    el.textContent = text || "（点「输出本场剧本」生成）";
  }

  function stRender() {
    const el = $("stBody"); if (!el) return;
    el.textContent = TR.jobs.length ? AW.Studio.renderAll(TR.jobs) : "（尚未上工）";
    const b = $("bStudio");
    if (b) { b.textContent = TR.jobs.length ? "已上工 " + TR.jobs.length + " 次" : "未上工"; b.className = "badge " + (TR.jobs.length ? "on" : ""); }
  }
  if ($("stKind")) $("stKind").onchange = renderStudioActors;

  /* ---- 角色管理按钮 ---- */
  if ($("btnCastAdd")) $("btnCastAdd").onclick = () => {
    const f = $("castForm"); if (f) f.style.display = f.style.display === "none" ? "block" : "none";
  };
  if ($("btnCfCancel")) $("btnCfCancel").onclick = () => { const f = $("castForm"); if (f) f.style.display = "none"; };
  if ($("btnCfSave")) $("btnCfSave").onclick = () => {
    const name = ($("cfName").value || "").trim();
    if (!name) { toast("先填姓名"); return; }
    const a = AW.Produce.manual({
      name, role: $("cfRole").value, era: $("cfEra").value, age: $("cfAge").value,
      traits: $("cfTraits").value, bio: $("cfBio").value,
      speech: $("cfSpeech").value, cornerstone: $("cfCorner").value
    });
    if (castAdd(a, true)) {
      toast("已添加角色：" + a.name);
      ["cfName", "cfRole", "cfEra", "cfAge", "cfTraits", "cfBio", "cfSpeech", "cfCorner"].forEach(k => { const el = $(k); if (el) el.value = ""; });
      const f = $("castForm"); if (f) f.style.display = "none";
    }
  };
  if ($("btnCastFromCur")) $("btnCastFromCur").onclick = () => {
    if (!S.result) { toast("先完成 ⑧ 全新人物成果"); return; }
    castAdd(S.result);
  };
  if ($("btnCastFromLib")) $("btnCastFromLib").onclick = () => {
    const list = AW.Roster ? AW.Roster.list() : [];
    if (!list.length) { toast("角色库是空的，先在 ⑪ 存入角色"); return; }
    let added = 0;
    list.forEach(x => { const it = AW.Roster.get(x.id); if (it && castAdd(it, true)) added++; });
    toast(added ? "已从角色库导入 " + added + " 个角色" : "角色库里的角色都已在剧团中");
  };
  if ($("btnCastDel")) $("btnCastDel").onclick = () => {
    if (!TR.castSel) { toast("先点一个角色卡片选中它"); return; }
    castRemove(TR.castSel);
  };
  if ($("btnCastClear")) $("btnCastClear").onclick = () => {
    if (!TR.cast.length) { toast("剧团已经是空的"); return; }
    TR.cast = []; TR.castSel = "";
    renderCast(); renderStudioActors(); toast("剧团已清空");
  };

  /* ---- 背景设计 ---- */
  if ($("btnBgAuto")) $("btnBgAuto").onclick = async () => {
    const btn = $("btnBgAuto"); btn.disabled = true;
    prNote("正在设计背景……");
    try {
      const r = await AW.Produce.designBg(ollConn(), {
        brief: ($("stBrief").value || "").trim(),
        cast: TR.cast, era: ($("bgEra").value || "").trim(), bg: bgRead(), model: ollModel()
      });
      TR.bg = r.bg; bgWrite(r.bg);
      prNote("背景已设计（" + (r.engine === "ollama" ? "本地模型 " + (r.model || "") : "规则骨架") + "）" +
        (r.era ? " · 时代考据：" + r.era : "") +
        (r.note ? " · " + r.note : ""), r.engine === "ollama" ? "ok" : "");
    } catch (e) { prNote("背景设计失败：" + e.message); }
    finally { btn.disabled = false; }
  };
  if ($("btnBgClear")) $("btnBgClear").onclick = () => {
    TR.bg = AW.Produce.emptyBg(); bgWrite(TR.bg); prNote("背景已清空");
  };

  /* ---- 服装 / 场景自动设计 ---- */
  if ($("btnCostumeAuto")) $("btnCostumeAuto").onclick = async () => {
    const a = castCur() || stActorOf($("stActor") ? $("stActor").value : "");
    if (!a) { toast("先在剧团里选一个角色"); return; }
    const btn = $("btnCostumeAuto"); btn.disabled = true;
    prNote("正在读取「" + a.name + "」的时代与身份，设计服装……");
    try {
      const r = await AW.Produce.designCostume(ollConn(), {
        actor: a, cast: TR.cast, bg: bgRead(), brief: ($("stBrief").value || "").trim(), model: ollModel()
      });
      TR.costume = r.costume; a.costume = AW.Produce.costumeText(r.costume);
      renderCostume(); renderCast();
      prNote("服装已设计（" + (r.engine === "ollama" ? "本地模型 " + (r.model || "") : "规则骨架") + "）" +
        (r.era ? " · 时代考据：" + r.era : "") +
        (r.note ? " · " + r.note : ""), r.engine === "ollama" ? "ok" : "");
    } catch (e) { prNote("服装设计失败：" + e.message); }
    finally { btn.disabled = false; }
  };
  if ($("btnSceneAuto")) $("btnSceneAuto").onclick = async () => {
    const btn = $("btnSceneAuto"); btn.disabled = true;
    prNote("正在读取剧团角色的时代与身份，设计场景……");
    try {
      const r = await AW.Produce.designScene(ollConn(), {
        brief: ($("stBrief").value || "").trim(), bg: bgRead(), cast: TR.cast, actor: castCur(), model: ollModel()
      });
      TR.scene = r.scene; renderSceneDesign();
      prNote("场景已设计（" + (r.engine === "ollama" ? "本地模型 " + (r.model || "") : "规则骨架") + "）" +
        (r.era ? " · 时代考据：" + r.era : "") +
        (r.note ? " · " + r.note : ""), r.engine === "ollama" ? "ok" : "");
    } catch (e) { prNote("场景设计失败：" + e.message); }
    finally { btn.disabled = false; }
  };

  /* ---- 上工 ---- */
  if ($("btnStRun")) $("btnStRun").onclick = async () => {
    if (!S.result && !AW.Roster.list().length && !TR.cast.length) {
      toast("先添加角色到剧团，或完成 ⑧ 成果"); return;
    }
    const kind = $("stKind").value;
    const idA = $("stActor").value;
    const a = stPick(idA);
    if (!a) { toast("先选一个要上工的角色"); return; }
    const briefRaw = ($("stBrief").value || "").trim();
    if (!briefRaw) { toast("先写清情境"); return; }
    let b2 = null;
    if (kind === "duo") {
      b2 = stPick($("stActorB").value);
      if (!b2) { toast("对手戏要选第二个角色"); return; }
    }
    const brief = bgForBrief(briefRaw);     /* 背景带进情境 */
    const btn = $("btnStRun"); btn.disabled = true;
    stNote(kind === "duo" ? "正在先立戏核与节拍，再让两人对戏，可能需要两三分钟……"
      : (kind === "full" ? "正在按创作技法写整场戏（会自检冲突与格式，不合格自动重写，约一两分钟）……" : "正在上工……"));
    let job = null;
    try {
      const conn = ollConn();
      job = kind === "duo"
        ? await AW.Studio.duo(a, b2, conn, { brief, turns: 6, model: ollModel(), bg: bgRead(), scene: TR.scene, cast: TR.cast })
        : await AW.Studio.run(a, conn, { kind, brief, model: ollModel(), bg: bgRead(), scene: TR.scene, cast: TR.cast });
      TR.jobs.push(job);
      /* 上工记进新生履历（当前角色直接写，角色库角色走 touch 持久化） */
      try {
        if (idA === "cur" && S.newlife) AW.NewLife.fromJob(S.newlife, job);
        else if (idA.indexOf("lib:") === 0) AW.Roster.touch(idA.slice(4), {
          kind: "job", title: "上工 · " + (AW.Studio.KINDS[kind] || {}).label, detail: briefRaw, impact: kind === "duo" ? 3 : 2
        });
      } catch (e) {}
      stRender(); nlRender(); renderRoster();
      stNote("上工完成：" + job.character + "（" + (job.engine === "ollama" ? "本地模型 " + (job.model || "") : "规则骨架") + "）" +
        (job.note ? " · " + job.note : ""), job.engine === "ollama" ? "ok" : "");
      /* 演完自动分镜 */
      if ($("stAutoBoard") && $("stAutoBoard").checked) await autoBoard(job);
    } catch (e) { stNote("上工失败：" + e.message); }
    finally { btn.disabled = false; }
  };

  async function autoBoard(job) {
    stNote("正在为这场戏自动分镜……");
    try {
      const r = await AW.Produce.storyboard(ollConn(), { job, scene: TR.scene, bg: bgRead(), cast: TR.cast, model: ollModel() });
      TR.shots[job.id] = r.shots; renderBoard(job);
      stNote("分镜完成（" + r.shots.length + " 个镜头，" +
        (r.engine === "ollama" ? "本地模型" : "规则骨架") + "）", r.engine === "ollama" ? "ok" : "");
    } catch (e) { stNote("自动分镜失败：" + e.message); }
  }
  if ($("btnStBoard")) $("btnStBoard").onclick = async () => {
    const job = TR.jobs[TR.jobs.length - 1];
    if (!job) { toast("先演一场戏，再补分镜"); return; }
    await autoBoard(job);
  };

  /* ---- 剧本输出 ---- */
  function scriptCtx(job, title) {
    const idA = $("stActor") ? $("stActor").value : "";
    const cast = [];
    const a = stActorOf(idA); if (a) cast.push(a);
    if (job.kind === "duo" && $("stActorB")) {
      const b = stActorOf($("stActorB").value);
      if (b && !cast.some(x => x.name === b.name)) cast.push(b);
    }
    return {
      job, title, cast,
      bg: bgRead(), scene: TR.scene,
      shots: TR.shots[job.id] || []
    };
  }
  if ($("btnStScript")) $("btnStScript").onclick = () => {
    const job = TR.jobs[TR.jobs.length - 1];
    if (!job) { toast("先演一场戏，再输出剧本"); return; }
    const text = AW.Produce.script(scriptCtx(job));
    renderScript(text);
    const el = $("scriptBody"); if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    toast("本场剧本已生成（含本场戏卡·人物·背景·场景·对白·分镜）");
  };
  if ($("btnStScriptAll")) $("btnStScriptAll").onclick = () => {
    if (!TR.jobs.length) { toast("还没有上工记录"); return; }
    const text = AW.Produce.scriptAll(TR.jobs, (j, i) => scriptCtx(j, "第 " + (i + 1) + " 场"));
    renderScript(text); toast("剧本集已生成：" + TR.jobs.length + " 场");
  };
  if ($("btnStDownload")) $("btnStDownload").onclick = () => {
    if (!TR.jobs.length) { toast("还没有上工记录"); return; }
    download("工坊稿-" + new Date().toISOString().slice(0, 10) + ".md", AW.Studio.renderAll(TR.jobs), "text/markdown;charset=utf-8");
  };
  if ($("btnStClear")) $("btnStClear").onclick = () => {
    if (!TR.jobs.length) { toast("没有可清空的记录"); return; }
    TR.jobs = []; TR.shots = {}; TR.novel = ""; stRender(); renderBoard(); renderScript(""); renderNovel(""); toast("上工记录已清空");
  };

  /* ---------- 小说片段（v8.5） ---------- */
  TR.novel = TR.novel || "";
  function renderNovel(text) {
    const el = $("novelBody"); if (!el) return;
    el.textContent = text || "（点「输出小说片段」：以当前选中的剧团角色为视角人物，把上工这场戏或上面的情境写成小说片段）";
  }
  if ($("btnStNovel")) $("btnStNovel").onclick = async () => {
    const a = castCur();
    if (!a) { toast("先在剧团里选一个角色"); return; }
    const job = TR.jobs[TR.jobs.length - 1] || null;
    const briefRaw = ($("stBrief").value || "").trim();
    if (!job && !briefRaw) { toast("先写情境或先上工一场，再输出小说片段"); return; }
    const btn = $("btnStNovel"); btn.disabled = true;
    stNote("正在写小说片段（感官细节 · 冲突 · 转折 · 钩子 · 去 AI 味）……");
    try {
      const r = await AW.Studio.novel(a, ollConn(), {
        cast: TR.cast.length ? TR.cast : [a], job: job, brief: briefRaw,
        bg: bgRead(), scene: TR.scene, model: ollModel()
      });
      TR.novel = r.text; renderNovel(r.text);
      stNote("小说片段已生成（" + r.text.replace(/\s/g, "").length + " 字，" +
        (r.engine === "ollama" ? "本地模型 " + (r.model || "") : "规则骨架") + "）" +
        (r.note ? " · " + r.note : ""), r.engine === "ollama" ? "ok" : "");
      const el = $("novelBody"); if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      toast("小说片段已生成");
    } catch (e) { stNote("小说片段生成失败：" + e.message); }
    finally { btn.disabled = false; }
  };
  if ($("btnNovelDownload")) $("btnNovelDownload").onclick = () => {
    if (!TR.novel) { toast("先生成小说片段"); return; }
    const a = castCur();
    download("小说片段-" + ((a && a.name) || "角色") + "-" + new Date().toISOString().slice(0, 10) + ".md", TR.novel, "text/markdown;charset=utf-8");
  };

  /* ---------- 完整角色 · 从生到死（v8.5） ---------- */
  TR.fullRole = TR.fullRole || "";
  function renderFullRole(text) {
    const el = $("fullRoleBody"); if (!el) return;
    el.textContent = text || "（点「预测完整角色」：按角色特点与经历，输出出生→幼年→少年→青年→中年→暮年→死亡、主线、支线、感情线、人物弧光与关键场次）";
  }
  function fullRoleNote(msg, cls) {
    const el = $("fullRoleProg"); if (!el) return;
    if (!msg) { el.style.display = "none"; return; }
    el.style.display = "block"; el.className = "notice" + (cls ? " " + cls : ""); el.textContent = msg;
  }
  if ($("btnFullRole")) $("btnFullRole").onclick = async () => {
    const a = castCur();
    if (!a) { toast("先在剧团里点选一个角色"); return; }
    const btn = $("btnFullRole"); btn.disabled = true;
    fullRoleNote("正在结合「" + a.name + "」的特点、信条与经历推演一生（生→死 · 主线 / 支线 / 感情线），可能需要一两分钟……");
    try {
      const r = await AW.FullRole.run(ollConn(), {
        actor: a, cast: TR.cast, bg: bgRead(),
        brief: ($("stBrief").value || "").trim(), model: ollModel()
      });
      TR.fullRole = r.text; renderFullRole(r.text);
      fullRoleNote("完整角色已生成（" + r.text.replace(/\s/g, "").length + " 字，" +
        (r.engine === "ollama" ? "本地模型 " + (r.model || "") : "规则骨架") + "）" +
        (r.note ? " · " + r.note : ""), r.engine === "ollama" ? "ok" : "");
      const el = $("fullRoleBody"); if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      toast("完整角色已生成：" + a.name);
    } catch (e) { fullRoleNote("完整角色推演失败：" + e.message); }
    finally { btn.disabled = false; }
  };
  if ($("btnFullRoleDownload")) $("btnFullRoleDownload").onclick = () => {
    if (!TR.fullRole) { toast("先点「预测完整角色」"); return; }
    const a = castCur();
    download("完整角色-" + ((a && a.name) || "角色") + "-一生.md", TR.fullRole, "text/markdown;charset=utf-8");
  };

  /* 初始化渲染 */
  renderCast(); renderStudioActors(); renderCostume(); renderSceneDesign(); renderBoard(); stRender(); renderNovel(TR.novel); renderFullRole(TR.fullRole);

  /* v7.0 治本：给所有按钮的点击加统一异常兜底。
   * 任何处理函数若抛出同步异常，旧版会静默失败，用户只看到「点了没反应」。
   * 这里在不改变原有行为的前提下包一层 try/catch：异常时明确提示并解除按钮锁定，
   * 保证「点了一定有反馈」。addEventListener 委托的容器不重复包装。
   * v8.0：必须放在全部绑定（含剧团工坊）之后执行，否则新按钮漏网。 */
  (function guardButtons() {
    document.querySelectorAll("button[id]").forEach(b => {
      const h = b.onclick;
      if (typeof h !== "function" || b.dataset.guarded) return;
      b.dataset.guarded = "1";
      b.onclick = function (ev) {
        try { return h.call(this, ev); }
        catch (err) {
          const msg = (err && err.message) ? err.message : String(err);
          try { toast("操作未完成：" + msg); } catch (_) {}
          try { if (this) this.disabled = false; } catch (_) {}
        }
      };
    });
  })();

  statText(); setStep(1); probe();
})();
