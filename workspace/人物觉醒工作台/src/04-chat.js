/* ============================================================
 * 人物觉醒工作台 v6.1 · 04 对话引擎
 * 二分心智三阶段 + 离线意图回复 + 成长状态机 + 在线 API 可选
 * + 【本地大模型优先】：本地 Ollama > 在线兼容 API > 离线规则引擎
 * + 【自我训练语料】：作为 few-shot 校准口吻，并进入离线检索池
 * + 【主动提问】：新人物主动向用户发问，提问内容显示在对话栏
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const C = AW.Chat = {};

  function clip(s, n) { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; }
  function pick(a, r) { return a[Math.floor((r || Math.random)() * a.length) % a.length]; }

  C.create = function (cfg, hooks) {
    hooks = hooks || {};
    const emit = (who, body, heart) => { if (hooks.addMsg) hooks.addMsg(who, body, heart); };
    const sys = t => { if (hooks.addSys) hooks.addSys(t); };
    const ui = () => { if (hooks.updateUI) hooks.updateUI(); };
    const toast = t => { if (hooks.toast) hooks.toast(t); };

    const ST = {
      turn: 0, history: [], online: false, api: { base: "", key: "", model: "" }, busy: false,
      ollama: { ok: false, conn: null, model: "" }, trained: [], injectTrained: true,
      trainingMeta: {}, finalSystem: "", kb: null, ollamaCalls: 0, ollamaSeconds: 0,
      ollamaFails: 0, abortCtrl: null,
      /* v6.3：独立程序可继承「这段对话里认下的偏好」，一启动就是结业后的成熟角色 */
      learned: (cfg.learned_seed || []).slice(), change_log: [], commits: (cfg.learned_seed || []).length,
      drift_guards: 0, defer: {}, topics: {},
      asked: [], proactiveTimer: null, proactiveEvery: 3, autoAsk: true, lastAskTurn: -1,
      _prev: {}
    };
    const th = cfg.thresholds || { mid_from: 3, core_from: 6 };
    const gr = cfg.growth || {};
    function stageOf(n) { return n >= th.core_from ? 2 : (n >= th.mid_from ? 1 : 0); }
    function classify(s) {
      s = String(s || "").toLowerCase();
      for (const it of (cfg.intents || [])) {
        if (it.key === "default" || !it.patterns) continue;
        try { if (new RegExp(it.patterns).test(s)) return it.key; } catch (e) { /* 忽略非法正则 */ }
      }
      return "default";
    }
    function intent(key) { return (cfg.intents || []).find(x => x.key === key) || (cfg.intents || []).slice(-1)[0]; }

    /* ---------- 成长状态机（v4） ---------- */
    const TOPIC_WORDS = ["雨","风","窗","门","书","册","棋","茶","酒","账","钱","人情","旧物","童年","少年","青年","中年","老年",
      "分寸","答应","心事","名字","长相","模样","来处","取舍","怒","笑","欠","还","信","怕","先生","廊下","阶前","船","灯","碗"];
    function topicsOf(s) {
      return TOPIC_WORDS.filter(w => s.includes(w)).slice(0, 3);
    }
    function observe(text, turn) {
      const ts = topicsOf(text);
      ts.forEach(t => { ST.topics[t] = (ST.topics[t] || 0) + 1; });
      const strong = /我喜欢|我偏爱|我不爱|我最|我习惯|我讨厌|我信|我不信|记住|以后|每次|总是/.test(text);
      const repeated = ts.some(t => (ST.topics[t] || 0) >= (gr.reflect_threshold || 2));
      let action = "IGNORE", reason = "";
      if (!ts.length) { action = "IGNORE"; reason = "这句话里没有可认下的具体话题，不动适应层"; }
      else if (strong || repeated) {
        action = "COMMIT"; ST.commits++;
        reason = strong ? "你明说了偏好，我认下这个说法，往后遇上同类话题换个讲法"
          : "「" + ts[0] + "」这几轮里出现了不止一次，我认下它，往后不必你再提一遍";
        const item = { turn, topic: ts[0], text: clip(text, 60), importance: strong ? 2 : 1 };
        const old = ST.learned.findIndex(x => x.topic === item.topic);
        if (old >= 0) { ST.learned[old] = item; reason = "「" + ts[0] + "」又说了一回，我把先前那句改得更贴一点"; }
        else ST.learned.push(item);
      } else { action = "DEFER"; ST.defer[ts[0]] = (ST.defer[ts[0]] || 0) + 1; reason = "「" + ts[0] + "」只提了一次，先搁着，等再有佐证才认下"; }
      ST.change_log.push({ turn, action, topics: ts, reason });
      if (ST.change_log.length > 200) ST.change_log.shift();
      return { action, topics: ts, reason };
    }
    function growthNote(turn) {
      const g = gr.reflection_every || 3;
      if (turn % g !== 0) return "";
      const recent = ST.change_log.filter(x => x.action === "COMMIT").slice(-2);
      if (recent.length) return "第 " + turn + " 轮：把「" + recent.map(x => x.topics[0]).join("、") + "」认下了（因由：" + recent[0].reason + "）";
      if (turn % (gr.drift_guard_every || 6) === 0) {
        ST.drift_guards++;
        return "第 " + turn + " 轮：把人格锚重摆了一遍，说法可以长，骨血不动";
      }
      return "";
    }
    function anchorMsg() {
      return "【人格锚·周期性重注入】你是" + cfg.name + "；决策优先级：" +
        (cfg.priorities || []).slice(0, 3).join("；") + "；基石：" + cfg.cornerstone +
        "；形式层 DNA 与这一生不得改写，会话经验可累积但每条要有因由。";
    }
    function growthSnapshot() {
      return { name: cfg.name, turn: ST.turn, learned: ST.learned, change_log: ST.change_log,
        commits: ST.commits, drift_guards: ST.drift_guards, defer: ST.defer,
        identity_layer: gr.identity_layer, adaptive_layer: gr.adaptive_layer,
        life_stages: (cfg.life.stages || []).map(s => s.stage + " " + s.age_range) };
    }

    /* ---------- 离线回复（v3/v4/v5 增强） ---------- */
    function offlineReply(text, turn) {
      const ob = observe(text, turn);
      const growth = growthNote(turn);
      const st = stageOf(turn), key = classify(text);
      const it = intent(key);
      let body = (it.lines || ["……"])[Math.min(st, 2)] || "……";
      // 自我训练语料：命中相同时，用本人真实口吻的对白替换固定台词（离线兜底也带着训练成果）
      if (ST.injectTrained && ST.trained.length) {
        const chars = new Set(String(text || "").replace(/[，。？！、；：\s「」]/g, "").split(""));
        const scored = ST.trained.map((t, i) => {
          let n = 0; for (const ch of String((t.q || "") + (t.a || ""))) if (chars.has(ch)) n++;
          return { t, i, n };
        }).filter(x => x.n >= 2).sort((a, b) => b.n - a.n);
        if (scored.length) {
          const pickOne = scored[(turn + scored.length) % Math.min(3, scored.length)];
          if (pickOne && pickOne.t.a) body = pickOne.t.a;
        }
      }
      const ACT = (cfg.grounding && cfg.grounding.actions) || [];
      const GROUND = [...((cfg.grounding && cfg.grounding.half_lines) || []), ...(cfg.reverie || [])];
      // 生活的残留：闲聊时偶尔带一处，不解释含义
      if (st >= 1 && key === "default" && GROUND.length && Math.random() < 0.3) body += pick(GROUND);
      // 压力取舍不谄媚
      if (key === "pressure" && st === 0) body = "照规矩答就是，这个我不改口。";
      // 叙事化：中心阶段能接成小叙述、自我修订
      const narrKey = ["voice", "origin", "identity", "trait", "pressure", "reason", "seasons", "past"].includes(key);
      const narrAsk = /为何|为什么|怎么想|凭什么|你方才/.test(text);
      if (st === 2 && (narrKey || narrAsk) && (narrAsk || Math.random() < 0.7))
        body += AW.NARRATIVE_LINES[(turn + key.length) % AW.NARRATIVE_LINES.length];
      // 反重复：同意图同阶段连续命中时换一个尾巴
      const pk = key + "|" + st;
      if (ST._prev[pk] === body) body += AW.VARIANT_TAILS[(turn + body.length) % AW.VARIANT_TAILS.length];
      ST._prev[pk] = body;
      // 成长入话：说得清因由
      if (st === 2 && ["default", "grow", "past", "flaw", "reason", "trait", "seasons"].includes(key) &&
        ST.learned.length && Math.random() < 0.55) {
        const l = ST.learned[ST.learned.length - 1];
        body += AW.GROWTH_INSERT[(turn + l.topic.length) % AW.GROWTH_INSERT.length]
          .replace(/\{topic\}/g, l.topic).replace(/\{turn\}/g, l.turn);
      }
      /* v6.5：离线兜底也按需调取知识库，只带出一句短见识，不照抄整段、不冒充亲历
         v6.9：优先用 chatSearch（尊重三类注入开关），旧接口回退 search */
      if (ST.kb && typeof ST.kb.search === "function") {
        const searcher = (typeof ST.kb.chatSearch === "function") ? ST.kb.chatSearch : ST.kb.search;
        const hit = searcher.call(ST.kb, text, 1).filter(x => (x.score || 0) >= 2)[0];
        if (hit) {
          const seg = String(hit.text || "").replace(/\s+/g, " ").split(/[。！？；]/)
            .map(x => x.trim()).find(x => x.length >= 8 && x.length <= 34);
          if (seg) {
            body += "先前翻到一句，" + seg + "。也不必尽信。";
            if (typeof ST.kb.countChat === "function") ST.kb.countChat();
          }
        }
      }
      const h = st === 2 ? pick(cfg.heart.core) : st === 1 ? pick(cfg.heart.mid) : pick(cfg.heart.early);
      return { body, heart: st >= 1 ? h : null, growth, observe: ob, stage: st, intent: key };
    }

    /* ---------- 【本地大模型优先】Ollama 通道 ---------- */
    function cleanBody(s) {
      s = String(s || "").trim()
        .replace(/^```[\s\S]*?```/g, "")
        .replace(/^[-·•*\d\.、\s]+/, "")
        .replace(/^[「『"']|["'」』]$/g, "")
        .replace(/\n{3,}/g, "\n\n").trim();
      const first = s.split(/\n\n/)[0];       // 只取第一段，避免模型替用户续写多轮
      return (first || s).slice(0, 220).trim();
    }
    function overlapScore(text, t) {
      const chars = new Set(String(text || "").replace(/[，。？！、；：\s「」]/g, "").split(""));
      let n = 0;
      for (const ch of String((t.q || "") + (t.a || ""))) if (chars.has(ch)) n++;
      return n;
    }
    function relevantTrained(text, n) {
      if (!ST.injectTrained || !ST.trained.length) return [];
      return ST.trained.map(t => ({ t, n: overlapScore(text, t) }))
        .filter(x => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, n).map(x => x.t);
    }
    /* 【v6.3】对话栏直连本地大模型时的 System：
       觉醒人格 + 自我训练结业成果 + 这段对话认下的偏好，一起交给模型，
       让角色「结合觉醒和训练之后的情况」再作答，而不是只带一份静态设定。 */
    function ollamaSystem() {
      let s = String(ST.finalSystem || cfg.system || "");
      const tm = ST.trainingMeta || {};
      s += "\n\n【此刻的状态】你已觉醒、有这一生；刚完成 " + (tm.rounds || 0) +
        " 轮自我训练，正与来人说话。照你自己的性子与分寸答话，不必解释自己是怎么来的，也不要像第一次睁眼。";
      if (ST.injectTrained && ST.trained.length) {
        s += "\n\n【自我训练结业 · 我说过的话】本机模型按你的口吻扩写了 " + ST.trained.length + " 组对白" +
          (tm.model ? "（模型 " + tm.model + "）" : "") +
          "，下面是其中几组，照这个语气与分寸说话，不要照抄、不要当成新设定：\n" +
          ST.trained.slice(-8).map(t => "问：" + t.q + "\n答：" + t.a).join("\n");
      }
      if (ST.learned.length) {
        s += "\n\n【这段对话里我已认下的偏好】这些是自己认下、往后不必对方再提一遍的：\n" +
          ST.learned.map(x => "- 「" + x.topic + "」：" + clip(x.text, 60) + "（第 " + x.turn + " 轮）").join("\n");
      }
      /* 【v6.5】知识库概览进 System：让角色知道读过什么，但绝不整本塞进上下文 */
      const digest = (ST.kb && typeof ST.kb.digest === "function") ? ST.kb.digest() : String(cfg.kb_digest || "");
      if (digest) s += "\n\n【随身的知识库】" + digest;
      s += "\n\n【对话硬约束】用第一人称「我」当面说话，像真人闲谈，不是复述档案：" +
        "不复述、不引用上面的设定文字，不用第三人称讲述自己，不写旁白、舞台说明或小标题，" +
        "不替对方说话，不解释这些规则，不用现代书面腔与客服腔。" +
        "一次只说一两句到四五句，简短、有余地，句尾可往下沉，可带半截话或小动作。" +
        "被问到才答，答里可有具体的一处旧物、动作或气味，但不解释它的含义。";
      return s;
    }
    async function ollamaReply(userText, signal) {
      const msgs = [];
      // few-shot：把最相关的训练对白放在会话最前，让本地模型先「入戏」
      relevantTrained(userText, 3).forEach(t => {
        msgs.push({ role: "user", content: t.q });
        msgs.push({ role: "assistant", content: t.a });
      });
      (ST.history.slice(-8) || []).forEach(h =>
        msgs.push({ role: h.who === "me" ? "user" : "assistant", content: h.body }));
      /* v6.5：按本轮提问从知识库检索相关片段，只把命中的 1–2 段临时交给模型 */
      let kbBlock = "";
      if (ST.kb && typeof ST.kb.search === "function") {
        const stt = ST.kb.stats ? ST.kb.stats() : {};
        if (stt.injectChat !== false) {
          const searcher = (typeof ST.kb.chatSearch === "function") ? ST.kb.chatSearch : ST.kb.search;
          const hits = searcher.call(ST.kb, userText, 2).filter(x => (x.score || 0) >= 2);
          if (hits.length) {
            kbBlock = "\n\n【此刻可调用的资料 · 本轮问到才用】\n" +
              hits.map(h => "〔" + h.title + "〕" + String(h.text || "").replace(/\s+/g, " ").trim().slice(0, 220)).join("\n") +
              "\n化用其中一处见识即可，用自己的口气，不报书名、不照抄、不把资料里的故事说成亲身经历。";
            if (typeof ST.kb.countChat === "function") ST.kb.countChat(hits.length);
          }
        }
      }
      const sys = ollamaSystem() + kbBlock +
        (ST.turn % (gr.drift_guard_every || 6) === 0 ? "\n\n" + anchorMsg() : "");
      const res = await AW.Ollama.chat(ST.ollama.conn, {
        model: ST.ollama.model, system: sys, messages: msgs,
        num_predict: 300, options: { temperature: 0.85 }, signal
      });
      const body = cleanBody(res.content);
      if (!body) throw new Error("本地模型返回空内容");
      ST.ollamaCalls++; ST.ollamaSeconds += Number(res.seconds || 0);
      const st = stageOf(ST.turn);
      return { body, heart: st === 2 ? pick(cfg.heart.core) : st === 1 ? pick(cfg.heart.mid) : null,
        engine: "ollama", seconds: res.seconds, model: res.model };
    }
    function setOllama(conn, model, corpus) {
      if (!conn || !conn.ok) throw new Error("本地模型未连接");
      ST.ollama = { ok: true, conn, model: model || (conn.models[0] || {}).name };
      ST.ollamaFails = 0;
      if (corpus) ST.trained = corpus.slice();
      return ST.ollama.model;
    }
    function goOllama() { ST.ollama.ok = false; }
    function setTrained(corpus) { ST.trained = (corpus || []).slice(); return ST.trained.length; }
    function setInject(on) { ST.injectTrained = !!on; return ST.injectTrained; }
    function engineKind() { return ST.ollama.ok ? "ollama" : ST.online ? "online" : "offline"; }
    /* 【v6.3】把自我训练的结业元数据交给人格，让对话时的 System 明确「训练之后」的状态 */
    function setTrainingContext(meta) { ST.trainingMeta = Object.assign({}, meta || {}); return ST.trainingMeta; }
    /* 【v6.5】把知识库引擎交给对话：概览常驻 System，相关片段按每轮提问检索 */
    function setKnowledge(kb) { ST.kb = kb || null; return ST.kb; }
    /* 结业后把「由训练+对话定稿」的 System 交回人格，继续对话与导出 Prompt 都用它 */
    function setFinalSystem(s) { ST.finalSystem = String(s || ""); return ST.finalSystem; }
    /* 【v6.3】结构化导出对话结果：作为「暂时完成对话」后生成全新人物成果的依据之一 */
    function exportDialogue() {
      return {
        name: cfg.name, turn: ST.turn, stage: stageOf(ST.turn),
        engineKind: engineKind(),
        engineModel: ST.ollama.ok ? ST.ollama.model : (ST.online ? ST.api.model : ""),
        ollamaCalls: ST.ollamaCalls, ollamaSeconds: Math.round(ST.ollamaSeconds * 10) / 10,
        messages: ST.history.map(h => ({ who: h.who, body: h.body })),
        learned: ST.learned.map(x => Object.assign({}, x)),
        change_log: ST.change_log.slice(),
        commits: ST.commits, drift_guards: ST.drift_guards,
        topics: Object.assign({}, ST.topics), defer: Object.assign({}, ST.defer),
        growth: growthSnapshot(),
        trained_count: ST.trained.length, trainingMeta: Object.assign({}, ST.trainingMeta),
        kb: ST.kb && ST.kb.stats ? ST.kb.stats() : null
      };
    }

    async function onlineReply(userText) {
      const msgs = [{ role: "system", content: cfg.system }].concat(
        ST.history.map(h => ({ role: h.who === "me" ? "user" : "assistant", content: h.body })));
      if (ST.turn % (gr.drift_guard_every || 6) === 0) { msgs.push({ role: "system", content: anchorMsg() }); ST.drift_guards++; }
      msgs.push({ role: "user", content: userText });
      const opt = {
        method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + ST.api.key },
        body: JSON.stringify({ model: ST.api.model, messages: msgs, temperature: 0.9, max_tokens: 600 })
      };
      if (ST.abortCtrl) opt.signal = ST.abortCtrl.signal;
      let timer = null;
      if (ST.abortCtrl) timer = setTimeout(() => { try { ST.abortCtrl.abort(); } catch (e) {} }, 45000);
      let res;
      try { res = await fetch(ST.api.base.replace(/\/$/, "") + "/chat/completions", opt); }
      catch (e) { throw new Error("在线引擎请求失败或超时：" + e.message); }
      finally { if (timer) clearTimeout(timer); }
      if (!res.ok) throw new Error("HTTP " + res.status + " " + (await res.text()).slice(0, 120));
      const j = await res.json();
      const c = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (!c) throw new Error("返回内容为空");
      const st = stageOf(ST.turn);
      return { body: c.trim(), heart: st === 2 ? pick(cfg.heart.core) : st === 1 ? pick(cfg.heart.mid) : null };
    }

    /* ---------- 【主动提问】 ---------- */
    function nextQuestion() {
      const pool = cfg.proactive || [];
      if (!pool.length) return null;
      const unused = pool.filter(x => !ST.asked.includes(x.text));
      const q = unused.length ? unused[(ST.turn + ST.asked.length) % unused.length] : pool[ST.turn % pool.length];
      if (!q) return null;
      ST.asked.push(q.text);
      return q;
    }
    function askNow(explicit) {
      if (!cfg.proactive || !cfg.proactive.length) return null;
      if (!explicit && (ST.turn - ST.lastAskTurn) < 1 && ST.turn > 0) return null;
      const q = nextQuestion();
      if (!q) return null;
      ST.lastAskTurn = ST.turn;
      const st = stageOf(ST.turn);
      const heart = st === 2 ? pick(cfg.heart.core) : st === 1 ? pick(cfg.heart.mid) : null;
      sys("【" + cfg.name + "主动提问 · " + q.tag + "】" + (q.why ? "（依据：" + q.why + "）" : ""));
      emit("ds", q.text, heart);
      if (hooks.onProactive) hooks.onProactive(q);
      ui();
      return q;
    }
    function scheduleFirst() {
      clearTimeout(ST.proactiveTimer);
      ST.proactiveTimer = setTimeout(() => { if (ST.autoAsk) askNow(false); }, 6000);
    }
    function setAutoAsk(on) {
      ST.autoAsk = !!on;
      if (!on) clearTimeout(ST.proactiveTimer);
      return ST.autoAsk;
    }

    /* ---------- 发送 ---------- */
    async function send(text) {
      text = String(text || "").trim();
      if (ST.busy || !text) return null;
      ST.busy = true;
      ST.abortCtrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
      emit("me", text, null);
      ST.history.push({ who: "me", body: text });
      ST.turn++;
      const wasC = stageOf(ST.turn - 1) === 2, isC = stageOf(ST.turn) === 2;
      if (!wasC && isC) sys("【迷宫中心】听得清了：那原来是我自己的声音。");
      ui();
      let rep = null;
      try {
        if (ST.ollama.ok) {
          const ob = observe(text, ST.turn);
          const growth = growthNote(ST.turn);
          rep = await ollamaReply(text, ST.abortCtrl ? ST.abortCtrl.signal : undefined);
          rep.growth = growth; rep.observe = ob; rep.stage = stageOf(ST.turn);
          ST.ollamaFails = 0;
          if (ST.turn % (gr.drift_guard_every || 6) === 0) ST.drift_guards++;
        } else if (ST.online) {
          const ob = observe(text, ST.turn);
          const growth = growthNote(ST.turn);
          rep = await onlineReply(text);
          rep.growth = growth; rep.observe = ob; rep.stage = stageOf(ST.turn);
        } else rep = offlineReply(text, ST.turn);
      } catch (e) {
        // 连续失败自动降级，避免每轮都等一次超时（旧版会一直卡在 busy）
        if (ST.ollama.ok) {
          ST.ollamaFails++;
          if (ST.ollamaFails >= 2) {
            ST.ollama.ok = false;
            toast("本地大模型连续不可用，已临时切到离线引擎；点「连接为对话引擎」可恢复");
          }
        }
        try { rep = offlineReply(text, ST.turn); }
        catch (e2) { rep = { body: "先这样吧，方才那句我且记着。", heart: null }; }
        toast("大模型通道出错，已用离线应答兜底：" + e.message);
      } finally {
        // 无论走哪条分支，锁与控制器都必须释放，杜绝「点了没反应」
        ST.busy = false;
        ST.abortCtrl = null;
      }
      emit("ds", rep.body, rep.heart);
      if (rep.growth) sys("成长记 · " + rep.growth);
      ST.history.push({ who: "ds", body: rep.body });
      ui();
      // 每隔 proactiveEvery 轮主动问一次（显示在对话栏）
      if (ST.autoAsk && ST.turn > 0 && ST.turn % ST.proactiveEvery === 0 &&
        ST.lastAskTurn !== ST.turn) askNow(false);
      return rep;
    }
    /* 立即中断当前这一轮生成（UI 层的「强制恢复」用） */
    function cancel() {
      if (ST.abortCtrl) { try { ST.abortCtrl.abort(); } catch (e) {} }
      return true;
    }

    function reset() {
      ST.turn = 0; ST.history = []; ST.learned = []; ST.change_log = []; ST.commits = 0;
      ST.drift_guards = 0; ST.defer = {}; ST.topics = {}; ST.asked = []; ST._prev = {}; ST.lastAskTurn = -1;
      if (hooks.clearLog) hooks.clearLog();
      sys("新的一日 · 姓名已抹去 · 有这一生，也能长（会话经验清空，这一生不动）");
      emit("ds", cfg.opening.body, cfg.opening.heart);
      ui();
      scheduleFirst();
    }
    function connect(base, key, model) {
      if (!base || !model) throw new Error("请填写 API Base 与 Model");
      ST.api = { base, key, model }; ST.online = true;
      return true;
    }
    function goOffline() { ST.online = false; }

    return {
      state: ST, stageOf, classify, send, cancel, askNow, setAutoAsk, scheduleFirst, reset,
      connect, goOffline, setOllama, goOllama, setTrained, setInject, engineKind,
      setTrainingContext, setFinalSystem, setKnowledge, exportDialogue,
      growthSnapshot, anchorMsg, exportPrompt: () => ST.finalSystem || cfg.system,
      exportGrowth: () => JSON.stringify(growthSnapshot(), null, 2),
      exportPortrait: () => "【中文提示词】\n" + cfg.appearance.image_prompt.zh +
        "\n\n【English prompt】\n" + cfg.appearance.image_prompt.en +
        "\n\n【负面提示词】\n" + cfg.appearance.image_prompt.negative +
        "\n\n【参数建议】\n" + cfg.appearance.image_prompt.params,
      boot: function () {
        sys("新的一日 · 姓名已抹去 · 有这一生，也能长");
        emit("ds", cfg.opening.body, cfg.opening.heart);
        ui(); scheduleFirst();
      }
    };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = C;
})(typeof window !== "undefined" ? window : globalThis);
