/* ============================================================
 * 人物觉醒工作台 v6.9 · 08 知识库引擎（三类知识库）
 * ① 手动知识库 manual：用户导入电子书/文字资料（v6.5 原功能）
 * ② 人物自有知识库 own：蒸馏时从原著提取「角色知道的信息与掌握的知识」自动入库
 * ③ 外部知识库 external：按人物设定线索联网补全的典籍/常识，供对话按需调取
 * 切片 + 中文 bigram 索引，供 ⑥ 自我训练与 ⑦ 对话按需检索调取。
 * 纯本地、零依赖、不写浏览器存储、不发网络请求（导入/补全由桥接完成后把文本交给本模块）。
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const K = AW.KB = {};
  K.VERSION = "8.0.0";

  const MAX_CHUNKS = 500, CHUNK = 520, OVERLAP = 60;
  /* v6.9：三类桶名。manual=手动添加，own=人物自有，external=外部联网补全。 */
  K.BUCKETS = { manual: "手动添加", own: "人物自有", external: "外部知识" };
  const DB = { docs: [], chunks: [], trainRefs: 0, chatRefs: 0, injectTrain: true, injectChat: true,
    injectBuckets: { manual: true, own: true, external: true } };

  const clip = (s, n) => { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
  function norm(t) {
    return String(t || "").replace(/\r\n?/g, "\n").replace(/\u3000/g, " ")
      .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  }
  const bucketOf = b => (K.BUCKETS[b] ? b : "manual");
  /* 中文 2-gram + 英文/数字词：无需分词器，本地即可建索引 */
  function grams(s) {
    const out = new Set(), t = String(s || "").toLowerCase();
    for (const seg of (t.match(/[\u4e00-\u9fa5]{2,}/g) || []))
      for (let i = 0; i < seg.length - 1; i++) out.add(seg.slice(i, i + 2));
    (t.match(/[a-z0-9]{2,}/g) || []).forEach(w => out.add(w));
    return out;
  }
  function chunkText(text) {
    const paras = norm(text).split(/\n+/).map(s => s.trim()).filter(Boolean);
    const parts = [];
    for (const p of paras) {
      if (p.length <= CHUNK) parts.push(p);
      else for (let i = 0; i < p.length; i += CHUNK - OVERLAP) parts.push(p.slice(i, i + CHUNK));
    }
    const out = []; let buf = "";
    for (const p of parts) {
      if (buf && buf.length + p.length + 1 > CHUNK) {
        out.push(buf);
        buf = (buf.slice(-OVERLAP) + "\n" + p).slice(-CHUNK);
      } else buf = buf ? buf + "\n" + p : p;
    }
    if (buf.trim()) out.push(buf);
    return out;
  }

  /* v6.9：第三参 bucket，默认 manual，保持旧调用兼容。 */
  K.ingest = function (text, title, bucket) {
    text = norm(text);
    if (text.length < 20) return { ok: false, note: "内容不足 20 字，未加入" };
    const bk = bucketOf(bucket);
    const parts = chunkText(text);
    const doc = {
      id: "kb" + (DB.docs.length + 1) + "-" + Date.now().toString(36),
      title: clip(String(title || ("资料 " + (DB.docs.length + 1))), 60),
      chars: text.length, chunks: 0, bucket: bk
    };
    DB.docs.push(doc);
    for (const p of parts) {
      if (DB.chunks.length >= MAX_CHUNKS) break;
      DB.chunks.push({ id: "c" + (DB.chunks.length + 1), doc: doc.id, title: doc.title, text: p, g: grams(p), bucket: bk });
      doc.chunks++;
    }
    return { ok: true, doc, added: doc.chunks, total: DB.chunks.length, capped: DB.chunks.length >= MAX_CHUNKS, bucket: bk };
  };
  K.remove = function (id) {
    const i = DB.docs.findIndex(d => d.id === id);
    if (i < 0) return false;
    DB.docs.splice(i, 1);
    DB.chunks = DB.chunks.filter(c => c.doc !== id);
    return true;
  };
  /* v6.9：clear(bucket) 只清某一类；clear() 清全部（旧行为）。 */
  K.clear = function (bucket) {
    if (bucket && K.BUCKETS[bucket]) {
      DB.docs = DB.docs.filter(d => d.bucket !== bucket);
      DB.chunks = DB.chunks.filter(c => c.bucket !== bucket);
    } else {
      DB.docs = []; DB.chunks = [];
    }
    DB.trainRefs = 0; DB.chatRefs = 0;
    return true;
  };
  K.setInject = function (train, chat) {
    if (train != null) DB.injectTrain = !!train;
    if (chat != null) DB.injectChat = !!chat;
    return { injectTrain: DB.injectTrain, injectChat: DB.injectChat };
  };
  /* v6.9：分桶注入开关，控制某一类是否进入 ⑥ 训练 / ⑦ 对话。 */
  K.setBucketInject = function (bucket, on) {
    const bk = bucketOf(bucket);
    DB.injectBuckets[bk] = !!on;
    return { bucket: bk, on: DB.injectBuckets[bk] };
  };
  K.bucketInject = function () { return Object.assign({}, DB.injectBuckets); };

  function pool(bucket) {
    if (!bucket || !K.BUCKETS[bucket]) return DB.chunks;
    return DB.chunks.filter(c => c.bucket === bucket);
  }
  /* 相关度检索：query 的 gram 命中数打分，返回 top-k 片段。
     v6.9：第四参 buckets 可为数组（只在这些桶内检索），默认全部。 */
  K.search = function (query, k, buckets) {
    const q = grams(query);
    const scope = (Array.isArray(buckets) && buckets.length)
      ? DB.chunks.filter(c => buckets.indexOf(c.bucket) >= 0) : pool(buckets);
    if (!q.size || !scope.length) return [];
    return scope.map(c => {
      let n = 0; for (const g of q) if (c.g.has(g)) n++;
      return { c, n };
    }).filter(x => x.n > 0).sort((a, b) => b.n - a.n || a.c.id.localeCompare(b.c.id))
      .slice(0, Math.max(1, k || 3))
      .map(x => ({ id: x.c.id, doc: x.c.doc, title: x.c.title, text: x.c.text, score: x.n, bucket: x.c.bucket }));
  };
  K.rotate = function (i, bucket) {
    const sc = pool(bucket);
    if (!sc.length) return null;
    const c = sc[(Number(i) || 0) % sc.length];
    return { id: c.id, doc: c.doc, title: c.title, text: c.text, score: 0, bucket: c.bucket };
  };
  /* 训练用：只取「允许注入训练」的桶；优先相关片段，无命中则错步轮转。 */
  K.forSituation = function (tag, i) {
    const allow = Object.keys(DB.injectBuckets).filter(b => DB.injectBuckets[b]);
    if (!allow.length || !DB.injectTrain) return null;
    const hit = K.search(String(tag || ""), 1, allow)[0];
    return hit || K.rotate((Number(i) || 0) * 7 + Math.floor((Number(i) || 0) / 3), allow);
  };
  K.stats = function () {
    const byBucket = {};
    Object.keys(K.BUCKETS).forEach(b => {
      const ds = DB.docs.filter(d => d.bucket === b);
      byBucket[b] = { docs: ds.length, chunks: DB.chunks.filter(c => c.bucket === b).length,
        chars: ds.reduce((n, d) => n + d.chars, 0), titles: ds.map(d => d.title) };
    });
    return {
      docs: DB.docs.length, chunks: DB.chunks.length,
      chars: DB.docs.reduce((n, d) => n + d.chars, 0),
      trainRefs: DB.trainRefs, chatRefs: DB.chatRefs,
      injectTrain: DB.injectTrain, injectChat: DB.injectChat,
      injectBuckets: Object.assign({}, DB.injectBuckets),
      byBucket,
      titles: DB.docs.map(d => d.title), list: DB.docs.map(d => ({ id: d.id, title: d.title, chars: d.chars, chunks: d.chunks, bucket: d.bucket }))
    };
  };
  K.countTrain = function (n) { DB.trainRefs += (n || 1); return DB.trainRefs; };
  K.countChat = function (n) { DB.chatRefs += (n || 1); return DB.chatRefs; };
  /* 对话检索：只取「允许注入对话」的桶。 */
  K.chatSearch = function (query, k) {
    const allow = Object.keys(DB.injectBuckets).filter(b => DB.injectBuckets[b]);
    if (!allow.length || !DB.injectChat) return [];
    return K.search(query, k, allow);
  };
  /* 注入 System 的概览：只报「读过什么」，不把整本书塞进上下文。
     v6.9：三类分开表述——自有知识是「你本就知道的」，外部知识是「你查来的」。 */
  K.digest = function () {
    const st = K.stats();
    if (!st.docs) return "";
    const parts = [];
    const own = st.byBucket.own, ext = st.byBucket.external, man = st.byBucket.manual;
    if (own.chunks) parts.push("你本来就记得 " + own.chunks + " 段从原著里带来的学问与本事（" +
      own.titles.map(t => "《" + t + "》").join("、") + "），那是你熟悉的，可随时取用，不必说是从书上读来的");
    if (ext.chunks) parts.push("你还查证过 " + ext.chunks + " 段外部资料（" +
      ext.titles.map(t => "《" + t + "》").join("、") + "），被问到相关学问可据此作答，但那是查来的，别当成亲历");
    if (man.chunks) parts.push("你手边读过 " + man.docs + " 份读者给的资料（" +
      man.titles.map(t => "《" + t + "》").join("、") + "），共 " + man.chunks + " 段；里头的见识可以化进你的说法，但那是读来的，不是你亲历的");
    if (!parts.length) return "";
    return parts.join("；") + "。被问到才提，不报书名、不背诵原文、不把资料里的故事说成自己的经历。";
  };
  /* 兼容旧接口：04-chat.js 调 kb.search，v6.9 起改调 chatSearch；这里 search 默认仍全桶，
     但为尊重对话注入开关，chat.js 内部会优先用 chatSearch。 */
  K.export = function () {
    return { version: K.VERSION, stats: K.stats(),
      chunks: DB.chunks.map(c => ({ id: c.id, doc: c.doc, title: c.title, text: c.text, bucket: c.bucket })) };
  };
  K.lite = function (n) {
    return { version: K.VERSION, stats: K.stats(), digest: K.digest(),
      chunks: DB.chunks.slice(0, n || 24).map(c => ({ title: c.title, text: clip(c.text, 260), bucket: c.bucket })) };
  };
  /* ---------------- v6.9 三类知识库的自动写入 ---------------- */

  /* ② 人物自有知识库：从蒸馏稿里挑出「角色在原著中知道的信息与掌握的知识」。
     只取可复核字段（知识边界、师承线索、教育词、原句细节、随身物），不编造。 */
  K.seedOwn = function (draft) {
    if (!draft) return { ok: false, note: "缺蒸馏稿" };
    const d = draft, p = d.profile || {}, ex = d.extraction || {}, stats = ex.stats || {};
    const uniqA = arr => Array.from(new Set((arr || []).filter(x => typeof x === "string" && x.trim())));
    const edu = uniqA(stats.top_edu || stats.edu || []);
    const cards = (d.cards || []).filter(c => /B2|F4|D5/.test(c.dim || ""));
    const lines = [];
    const push = (tag, arr) => {
      const xs = uniqA(arr).slice(0, 8);
      if (xs.length) lines.push("【" + tag + "】" + xs.join("；") + "。");
    };
    lines.push("【知识边界】" + String(p.knowledge || "读过的书、账目与规矩一类学问").replace(/\s+/g, " ").slice(0, 300));
    push("师承与教育线索", cards.map(c => c.conclusion).filter(Boolean));
    push("原著中的学问词", edu);
    push("随身物件与书卷", stats.top_objects || stats.objects);
    push("反复出现的说法", p.signature_lines || p.cornerstone ? [p.cornerstone].concat(p.signature_lines || []) : []);
    cards.forEach(c => { if (c.evidence) lines.push("【" + (c.dim || "证据") + "】" + String(c.evidence).replace(/\s+/g, " ").slice(0, 120)); });
    const detail = ex.detail || {};
    ["voice", "action", "relation", "appearance"].forEach(k => push("原句·" + k, detail[k] || []));
    const text = lines.filter(Boolean).join("\n");
    if (text.length < 20) return { ok: false, note: "自有知识信息不足" };
    K.clear("own");
    const out = K.ingest(text, (d.meta && d.meta.character || "角色") + "·原著所知", "own");
    return Object.assign({ ok: true }, out);
  };

  /* 从蒸馏稿 + 原著文本里识别知识线索（如熟知四书五经），返回去重后的检索词列表。
     纯本地匹配 AW.KNOWLEDGE_SEEDS，不联网。 */
  K.detectSeeds = function (draft, rawText) {
    const seeds = AW.KNOWLEDGE_SEEDS || [];
    const hay = [String(rawText || "").slice(0, 400000),
      ((draft && draft.profile && draft.profile.knowledge) || ""),
      ((draft && draft.meta && draft.meta.work) || ""),
      ((draft && draft.meta && draft.meta.character) || "")].join("\n");
    const found = [];
    seeds.forEach(s => {
      const hit = (s[1] || []).some(w => hay.indexOf(w) >= 0);
      if (hit) found.push({ topic: s[0], query: s[2] || s[0] });
    });
    return found.slice(0, 10);
  };

  /* ③ 外部知识库：把联网补全结果（[{topic,title,text,source}]）写入 external 桶。
     去重：同 topic 已入库则跳过，避免重复补全堆叠。 */
  K.seedExternal = function (items) {
    const list = Array.isArray(items) ? items : [];
    const exist = new Set(DB.docs.filter(d => d.bucket === "external").map(d => d.title));
    let added = 0, skipped = 0;
    list.forEach(it => {
      if (!it || !it.text || it.text.length < 20) return;
      const title = clip(String(it.topic || it.title || "外部资料"), 60);
      if (exist.has(title)) { skipped++; return; }
      const out = K.ingest(String(it.text), title, "external");
      if (out.ok) { added += out.added; exist.add(title); }
    });
    return { ok: added > 0 || skipped > 0, added, skipped, total: DB.chunks.length };
  };

  /* 纯前端读本地文件：utf-8 优先，中文乱码自动回退 gb18030 */
  K.readLocal = function (file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onerror = () => reject(new Error("读取文件失败：" + file.name));
      fr.onload = () => {
        const buf = fr.result;
        let text = "";
        try { text = new TextDecoder("utf-8").decode(buf); } catch (e) { text = String(buf); }
        if ((text.match(/\uFFFD/g) || []).length > 3) {
          try { text = new TextDecoder("gb18030").decode(buf); } catch (e) { /* 保留 utf-8 结果 */ }
        }
        resolve({ title: String(file.name || "资料").replace(/\.[^.]+$/, ""), text: text.replace(/^\uFEFF/, "") });
      };
      fr.readAsArrayBuffer(file);
    });
  };

  if (typeof module !== "undefined" && module.exports) module.exports = K;
})(typeof window !== "undefined" ? window : globalThis);
