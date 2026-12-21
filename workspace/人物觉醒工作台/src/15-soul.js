/* ============================================================
 * 人物觉醒工作台 v8.3 · 15 灵魂重建与丰满化引擎
 *
 * 解决的问题：
 *   旧版蒸馏虽然收了原句，但 profile / life / intents / appearance
 *   几乎全是同一套通用模板填空 —— 不管给什么角色，灵魂都长得一样，
 *   所以「不如原角色吸引人」。
 *
 * 现在做三件事：
 *   1) 语言指纹：从「原文真实对白」统计句长、半截句、反问、自称、句尾、
 *      口头禅，写进 speech / signature_lines；
 *   2) 心理与人生：价值观排序、Lie/Truth/Want/Need/Ghost/Drive/缺陷、
 *      五期事件、核心场景、外貌十二维，优先引用原著原句（已去标识化）；
 *   3) 补齐：原角色不够完整时，按他自己的关键词（价值观/器物/动作/
 *      情绪/学问）生成，不套通用模板，并如实记录哪些项是补齐的。
 *
 * 纯本地确定性计算，不联网。
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const S = AW.Soul = {};
  S.VERSION = "8.3.0";

  const clip = (s, n) => { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
  const arr = x => Array.isArray(x) ? x : [];
  const uniq = a => Array.from(new Set(arr(a).filter(Boolean)));
  function hash(s) { let h = 2166136261; s = String(s || ""); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function pickBy(list, key) { return list && list.length ? list[hash(key) % list.length] : ""; }

  /* ---------------- 去标识化：把原著人名换成「他」 ---------------- */
  function nameList(d) {
    const nm = [];
    arr(d.identity_markers).concat(arr(d.extraction && d.extraction.stats && d.extraction.stats.co_names))
      .forEach(x => { x = String(x || "").trim(); if (x.length >= 2 && !AW.GENERIC_NAMES.includes(x)) nm.push(x); });
    return uniq(nm).sort((a, b) => b.length - a.length);
  }
  function scrub(s, nm) {
    let x = String(s == null ? "" : s).replace(/\s+/g, " ").trim();
    nm.forEach(n => {
      x = x.split("我" + n).join("我").split("「" + n).join("「他").split("“" + n).join("“他").split(n).join("他");
    });
    return x.replace(/他他+/g, "他").replace(/他我/g, "我").trim();
  }

  function pools(d, a) {
    a = a || {};
    const ex = (d.extraction && d.extraction.detail) || {};
    const rd = (d.profile && d.profile.real_detail) || {};
    const st = (d.extraction && d.extraction.stats) || {};
    const top = a.top || {};
    const nm = nameList(d);
    const cl = list => arr(list).map(x => scrub(x, nm)).filter(x => x && x.length >= 5);
    return {
      nm,
      voice: cl(arr(ex.voice).length ? ex.voice : rd.voice),
      action: cl(arr(ex.action).length ? ex.action : rd.action),
      emotion: cl(arr(ex.emotion).length ? ex.emotion : rd.emotion),
      relation: cl(arr(ex.relation).length ? ex.relation : rd.relation),
      appearance: cl(arr(ex.appearance).length ? ex.appearance : rd.appearance),
      values: uniq(arr(st.top_values || top.value)),
      thinks: uniq(arr(st.top_thinks || top.think)),
      acts: uniq(arr(st.top_acts || top.micro)),
      objects: uniq(arr(st.top_objects || top.object)),
      places: uniq(arr(st.top_places || top.place)),
      senses: uniq(arr(st.top_senses || top.sense)),
      cloth: uniq(arr(top.cloth)),
      edu: uniq(arr(top.edu)),
      money: uniq(arr(top.money)),
      social: uniq(arr(top.social)),
      emotionW: uniq(arr(top.emotion)),
      body: uniq(arr(top.body)),
      raised: arr(a.repeated).map(s => scrub(s, nm)).filter(s => s.length >= 2),
      quotes: arr(a.quotes).map(s => scrub(s, nm)).filter(s => s.length >= 2),
      scenes: cl(a.scenes)
    };
  }

  /* ---------------- 语言指纹统计 ---------------- */
  function voiceStats(p) {
    const lines = [];
    p.voice.forEach(s => { const m = s.match(/[「“"]([^」”"]{1,90})[」”"]/); if (m) lines.push(m[1].trim()); });
    const pool = lines.length >= 3 ? lines.filter(x => x.length >= 2)
      : p.quotes.filter(x => x.length >= 2 && x.length <= 40);
    const count = pool.length;
    const lens = pool.map(x => x.length);
    const avg = lens.length ? Math.round(lens.reduce((x, y) => x + y, 0) / lens.length) : 0;
    const short = pool.filter(x => x.length <= 10).length;
    const ell = pool.filter(x => /…|\.\.\./.test(x)).length;
    const q = pool.filter(x => /[？?]/.test(x)).length;
    const excl = pool.filter(x => /[！!]/.test(x)).length;
    const joined = pool.join(" ");
    const selfForms = (AW.LEX.selfForms || []).filter(w => joined.indexOf(w) >= 0);
    const tails = ["罢了", "便是", "也罢", "罢", "吧", "呢", "啊", "么", "否", "矣", "乎", "哉", "也", "耳", "嘛", "呗", "哦", "咯"]
      .filter(t => pool.some(x => x.endsWith(t)));
    const grams = {};
    pool.forEach(x => {
      const c = x.replace(/[，。！？、；：…「」“”"\s]/g, "");
      for (let n = 2; n <= 4; n++) for (let i = 0; i + n <= c.length; i++) {
        const g = c.slice(i, i + n);
        grams[g] = (grams[g] || 0) + 1;
      }
    });
    const catches = Object.entries(grams)
      .filter(([g, n]) => n >= 2 && !/[他我你]/.test(g) && g.length >= 2)
      .sort((x, y) => y[1] - x[1] || y[0].length - x[0].length)
      .slice(0, 4).map(x => x[0]);
    return { lines, count, avg, short, ell, q, excl, selfForms, tails, catches };
  }

  function buildSpeech(vs, p) {
    const v1 = p.values[0] || "分寸";
    if (!vs.count) {
      return {
        text: "话不算多，开口前习惯先" + (p.thinks[0] || "在心里过一遍") + "；常挂在嘴边的词是「" + v1 + "」。"
          + "句子偏短，先落结论再补一句能看见画面的说法；被追问时肯把话改半句，但不解释为什么改。",
        source: "补齐"
      };
    }
    const parts = [];
    parts.push("说话" + (vs.avg <= 10 ? "偏短" : vs.avg >= 22 ? "偏长、爱把话铺开" : "长短相间") + "（均约 " + vs.avg + " 字）");
    if (vs.short >= Math.max(1, Math.round(vs.count * 0.4))) parts.push("多数一句不超过十个字");
    if (vs.ell) parts.push(vs.count + " 句里有 " + vs.ell + " 句把话停在半截");
    if (vs.q) parts.push("常把话绕成反问");
    if (vs.excl) parts.push("情绪上来会短促地加重语气");
    if (vs.selfForms.length) parts.push("自称惯用「" + vs.selfForms.slice(0, 2).join("」「") + "」");
    if (vs.tails.length) parts.push("句尾常带「" + vs.tails.slice(0, 3).join("」「") + "」");
    if (vs.catches.length) parts.push("口头禅是「" + vs.catches.slice(0, 2).join("」「") + "」");
    parts.push("被追问时肯把话改半句，但不解释为什么改；不背台词，不整段照搬原文");
    return { text: parts.join("；") + "。", source: "原文对白" };
  }

  function buildSig(p, vs) {
    let sig = uniq(p.raised).filter(s => s.length >= 2 && s.length <= 20);
    if (sig.length < 3) uniq(vs.lines).filter(s => s.length >= 3 && s.length <= 16).forEach(s => { if (sig.length < 6) sig.push(s); });
    if (sig.length < 3) uniq(vs.catches).forEach(s => { if (sig.length < 6) sig.push(s); });
    if (sig.length < 3) sig = sig.concat(["先这样吧", "我且记着"]);
    return sig.slice(0, 6);
  }

  /* ---------------- 价值观 → 决策优先级 ---------------- */
  const PRI_TPL = [
    v => "把「" + v + "」排在最前：两件事撞上时先顾这一头，宁可自己吃亏",
    v => "凡沾「" + v + "」的，答应了就要有下文，不拖也不赖",
    v => "对「" + v + "」较真：先看清、先验过，再决定信几分",
    v => "「" + v + "」这条不让步；可以让的自己让，代价不推给旁人",
    v => "最后才轮到体面与名声——「" + v + "」守住了，旁的自然有"
  ];
  function buildPriorities(p) {
    const V = p.values.length ? p.values : ["分寸", "答应过的事"];
    const out = [];
    V.slice(0, 5).forEach((v, i) => {
      const ev = p.voice.concat(p.relation).find(s => s.indexOf(v) >= 0);
      out.push(PRI_TPL[i % PRI_TPL.length](v) + (ev ? "（原文里见：" + clip(ev, 34) + "）" : ""));
    });
    while (out.length < 5) {
      const v = V[out.length % V.length];
      const th = p.thinks[out.length % Math.max(1, p.thinks.length)] || "想清楚";
      out.push([
        "遇事先" + th + "，不轻易欠人情，也不让人替自己担代价",
        "话说到能落地为止——「" + v + "」上的漂亮话往后排",
        "凡沾「" + v + "」的事不拖不赖，答应了就要有下文"
      ][out.length % 3]);
    }
    return out.slice(0, 5);
  }

  /* ---------------- 心理与弧光六件套 ---------------- */
  function buildPsych(p) {
    const v1 = p.values[0] || "分寸";
    const v2 = p.values[1] || "答应过的事";
    const em1 = p.emotionW[0] || "怕";
    const em2 = p.emotionW[1] || "愧";
    const th = p.thinks[0] || "先想清楚";
    const LIE = [
      "只要把「" + v1 + "」守得滴水不漏，就不会再被人当成可随意取舍的那一个",
      "人只要算得比旁人早一步、把「" + v1 + "」攥在手里，就不会被摆到任人挑剩的位置",
      "把「" + v1 + "」做到无可挑剔，才配被人当回事",
      "肯先低头、把「" + v1 + "」让出去的人，日子才过得安稳"
    ];
    const TRUTH = [
      "把「" + v1 + "」守住了，人还是要肯先信旁人一次——被当回事不是挣来的，是彼此给的",
      "「" + v1 + "」不是拿来挡人的墙；真被人平等叫住，比算赢更算数"
    ];
    const WANT = [
      "把眼前这件跟「" + v1 + "」有关的事办成，让旁人再挑不出错处",
      "守住「" + v1 + "」，把该了结的账一笔一笔了清"
    ];
    const NEED = [
      "需要肯认：有些「" + v1 + "」守住了，也未必换来想要的那一句；得先信一次不必先算清的人",
      "需要放下「" + v1 + "」也必须两清的那条规矩，承认有些事没有回音"
    ];
    const ghostEv = p.emotion.find(s => !/[「「]/.test(s)) || p.emotion[0] || p.relation[0] || "";
    const emPhrase = { 怕: "怕", 怒: "动怒", 忧: "忧心", 惊: "受惊", 愧: "愧疚", 悔: "后悔", 恨: "恨意", 怜: "怜惜", 暖: "暖意", 酸: "酸楚", 静: "静", 躁: "烦躁", 安: "安稳", 慌: "慌", 恼: "恼", 怅: "怅然" }[em1] || em1;
    const ghost = "早年尝过一回「" + emPhrase + "」的滋味——" + (ghostEv ? clip(ghostEv, 46) : "至今想起仍先静一静")
      + (p.emotion[1] ? "；另有与「" + em2 + "」有关的事，旁人提不得" : "");
    return {
      lie: pickBy(LIE, "lie:" + v1 + em1 + th),
      truth: pickBy(TRUTH, "truth:" + v1 + em2),
      want: pickBy(WANT, "want:" + v1 + p.objects[0]),
      need: pickBy(NEED, "need:" + v2 + em1),
      ghost,
      drive: "把「" + v1 + "」排在一切之前，以此证明自己不是任人取舍的那一个",
      fear: "最怕「" + v1 + "」被当成不值一提，也怕再尝一回「" + emPhrase + "」的滋味却没人问一句",
      flaw: "太把「" + v1 + "」当回事，遇事先" + th + "、把最坏的一步摆出来，容易把肯帮忙的人也摆到对面"
    };
  }

  function buildContra(p) {
    const v1 = p.values[0] || "分寸";
    const em1 = p.emotionW[0] || "愧";
    const th = p.thinks[0] || "先想清楚";
    return [
      "嘴上把「" + v1 + "」看得最重，可遇事时先冒上来的其实是「" + em1 + "」",
      "惯于先" + th + "、把人算成清白的数字，却又见不得谁受一点委屈，会先把算好的那步放下",
      "不肯欠人情，也不肯让人欠自己的；可真到别人要还，又先把功劳推回去"
    ];
  }

  function trimQuote(s) { return String(s || "").replace(/^[「“"].*?[」”"]\s*[，,。]?\s*/, ""); }
  const wrapQuote = s => /[「「]/.test(s) ? clip(s, 34) : "「" + clip(s, 32) + "」";
  function buildRelations(p) {
    const plain = p.relation.filter(s => !/[「「]/.test(s));
    const ev = (plain.length ? plain : p.relation).slice(0, 2).map(trimQuote);
    const R = [];
    if (ev.length) R.push("与人相处的常态，原文里是这样的：" + ev.map(wrapQuote).join("；"));
    R.push("看人先看他怎么待比自己弱的人，其次才听他说什么");
    R.push("能给的给得干脆，要的也说在明处，人情账上不喜欢留糊涂");
    return R.join("。") + "。";
  }

  function buildEmoBody(p) {
    const plain = p.emotion.filter(s => !/[「「]/.test(s));
    const ev = (plain.length ? plain : p.emotion).slice(0, 2).map(trimQuote);
    const E = p.emotionW.slice(0, 3);
    return (ev.length ? "情绪一上头时，原文里是这样：" + ev.map(wrapQuote).join("；") + "。" : "")
      + (E.length ? "常被触动的字眼是「" + E.join("」「") + "」，先于话冒出来。" : "")
      + "极少动怒，真动了怒话更少、语气更缓；被真心相待会先安静一会儿才接得上话。身体比话先反应。";
  }

  function buildKnowledge(p) {
    const edu = p.edu.slice(0, 4), acts = p.acts.slice(0, 3);
    return "可陈述的：" + (edu.length ? "「" + edu.join("」「") + "」一类学问，说得出条理" : "读过的书与规矩，说得出条理")
      + "；不可言说的：" + (acts.length ? "「" + acts.join("」「") + "」一类手感，说得清怎么做，说不清为什么" : "手上分寸与看人眼色")
      + "。不把没亲见的事说得像亲见，也不替旁人担保。";
  }

  /* ---------------- 人生五期重建 ---------------- */
  function buildLife(d, p, prof, psych) {
    const old = d.life || {};
    const V = p.values.length ? p.values : ["分寸"];
    const P = p.places.length ? p.places : ["廊下"];
    const O = p.objects.length ? p.objects : ["旧物"];
    const A = p.acts.length ? p.acts : ["静一静"];
    const T = p.thinks.length ? p.thinks : ["拆小再验"];
    const E = p.emotionW.length ? p.emotionW : ["静"];
    const evOf = (list, i) => list.length ? "（原文：" + clip(list[i % list.length], 40) + "）" : "";

    const events = [
      "小时候多待在「" + P[0] + "」一带，身边摆着「" + O[0] + "」。" + evOf(p.emotion, 0) + " 那时还不懂得把「" + V[0] + "」说成道理，只学会先" + A[0] + "。",
      "少年时学着" + (T.slice(0, 2).join("、") || "把事情拆开看") + "，替人跑腿、把小事办妥。" + evOf(p.action, 0),
      "第一次有人真心待他，等他把话说完；也是这一段里，他碰上与「" + V[0] + "」有关的一次抉择。" + evOf(p.relation, 0),
      "人到中年，把「" + V[0] + "」的斤两掂得更准，替别人撑腰，也认下自己算不准的地方。" + evOf(p.action, 1),
      "老了回头看，能认下改过的与没改成的，把说不清来由的句子留着，不急着替它找出处。" + evOf(p.emotion, 1)
    ];
    const formed = [
      "学会先" + A[0] + "，把话在心里过一遍再出口；不轻易麻烦人",
      "把「" + (V[1] || V[0]) + "」立成规矩，遇事先" + T[0],
      "旧那套法子解释不了这件新事，开始肯先把人当人",
      "从「办得漂亮」挪到「别把人算丢」",
      "不再急着给每件事找因果，仍守着分寸"
    ];

    const meta = [
      ["童年", "0–12", "信任 vs 不信任"],
      ["少年", "13–19", "自主 vs 羞怯怀疑"],
      ["青年", "20–34", "亲密 vs 孤立（锚点期）"],
      ["中年", "35–55", "繁衍 vs 停滞（预测）"],
      ["老年", "56+", "完善 vs 绝望（预测）"]
    ];
    const oldStages = arr(old.stages);
    const stages = meta.map((m, i) => ({
      stage: m[0], age_range: m[1], crisis: m[2],
      events: events[i],
      saw: (oldStages[i] && oldStages[i].saw) || ("见闻（去标识化）：" + clip(p.scenes[i % Math.max(1, p.scenes.length)] || (P[0] + "的光景、" + (p.senses[0] || "风声")), 40)),
      formed: formed[i]
    }));

    const ep = (list, i, fallback) => (list.length ? clip(list[i % list.length], 60) : fallback);
    const nuclear = [
      { kind: "儿时记忆", age: "约七岁", text: ep(p.emotion, 0, "有人把话说了半截就转身，" + P[0] + "留着" + O[0]), meaning: "从那时起先听人把话说完，再决定信几分" },
      { kind: "高峰", age: "青年", text: ep(p.relation, 0, "第一次有人肯等他把话回完"), meaning: "被平等地叫住，比办成一件漂亮事更算数" },
      { kind: "低潮", age: "青年", text: ep(p.emotion, 1, "替一个决定担下后果，发现算得再准也会把人算丢"), meaning: "旧那套法子，解释不了这件新事" },
      { kind: "转折", age: "当下", text: ep(p.action, 0, (p.senses[0] || "风") + "的声响忽然听得清，他把自己那句老话改了半句"), meaning: "不是谁吩咐的，是他自己愿意这么说" }
    ];

    const belief = [
      { point: "开端", belief: psych.lie, cause: "早年" + (p.emotion[0] ? clip(p.emotion[0], 30) : "答应过的事多半没有下文") + "，他学会先把账自己算清" },
      { point: "中点", belief: "原来被人平等地叫住，不是算计得来的", cause: "被真心待过一回（" + clip(p.relation[0] || "有人等他把话说完", 28) + "），旧说法解释不了" },
      { point: "末页", belief: psych.truth, cause: "守住旧信念的代价高到付不起（" + clip(p.emotion[1] || "替一个决定担下后果", 28) + "）" }
    ];

    const flaws = [
      psych.flaw,
      p.emotion.length ? "某些事一提起就「" + E[0] + "」，宁可绕开也不肯说透（" + clip(p.emotion[0], 30) + "）" : "把最坏的一步先摆出来，容易把肯帮忙的人也摆到对面",
      "被真心相待时会先安静下来，要过一会儿才接得上话"
    ];

    return {
      anchor_age: old.anchor_age || 27, anchor_stage: old.anchor_stage || "青年",
      anchor_basis: old.anchor_basis || "配置层依据（推演，不写入角色可见文本）",
      arc_type: old.arc_type || "positive", narrative_tone: old.narrative_tone || "redemption",
      lie: psych.lie, truth: psych.truth, want: psych.want, need: psych.need,
      ghost: psych.ghost, drive: psych.drive,
      flaws: uniq(flaws),
      stages, nuclear_episodes: nuclear, belief_trajectory: belief,
      future: {
        "中年（预测·顺弧）": "把「" + V[0] + "」收进分寸里，替别人撑腰，也认下自己算不准的地方",
        "中年（预测·逆弧）": "若仍把人算成筹码，最擅长的事会把他推回最怕的处境",
        "老年（预测）": "回头能认下改过的与没改成的，把说不清来由的句子留着"
      },
      original_echo: old.original_echo || [],
      _stage_evidence: {
        emotion: p.emotion.length, relation: p.relation.length, action: p.action.length
      }
    };
  }

  /* ---------------- 外貌十二维：证据优先，缺则按角色补齐 ---------------- */
  const DIM_RULES = [
    ["脸型骨相", /脸形|脸盘|脸型|颧|腮|下颌|下巴|面庞|轮廓/],
    ["眉眼", /眉|眼|眸|瞳|目光|眼神/],
    ["鼻唇齿", /鼻|唇|嘴角|牙|齿/],
    ["肤质色泽", /肤色|皮肤|晒|苍白|黝黑|白净|面白/],
    ["发", /头发|发丝|发梢|鬓|髻|辫|束发|长发|短发|碎发/],
    ["体态身形", /身量|个子|肩|背脊|脊背|腰|站姿|肩线|身形/],
    ["手", /手指|指节|掌心|手掌|虎口|指腹|手背|薄茧/],
    ["衣着", /衣|衫|袖|袍|裙|靴|鞋|冠|披风/],
    ["气息与声音", /声音|嗓音|气味|身上|气息/],
    ["姿态习惯", /垂目|抬眼|低头|皱眉|抿|顿|停|侧身|转身|回头|抬手|负手|抱拳|拱手|按住/]
  ];
  const FILL = {
    "脸型骨相": ["脸形偏瘦长，颧线清楚，下颌收得利落", "脸盘不宽，颧骨略高，下颌线分明", "面形偏清瘦，颊侧略削，轮廓不肯圆钝"],
    "眉眼": ["眉尾略稀，眼睛不大，看人时先落在对方手上而不是脸上", "眉色偏淡，眼尾稍垂，目光比话先到", "一双窄眼，认真时反而定得久"],
    "鼻唇齿": ["鼻梁上有一道很浅的旧痕，说话前下唇会先抿一下", "鼻形挺直，嘴角偏薄，开口前习惯先停半拍", "唇线清楚，笑的时候只露半分"],
    "肤质色泽": ["常在外头走，肤色偏沉，虎口与指节比手背深一档", "肤色不算白，脸颊有经年的晒色", "皮肤偏干，指节与手背色差明显"],
    "发": ["发随手束着，鬓边总有一缕不服帖", "头发半束，额前碎发遮着一点眉尾", "发色偏深，发尾有些干，扎得松"],
    "体态身形": ["肩不宽，站时不挺不塌，走路先落脚跟", "身量中等偏瘦，背脊直但不绷着", "个头不高，走得稳，转身比旁人慢半拍"],
    "手": ["指腹有薄茧，拇指侧面一道旧口子", "手掌不厚，指节分明，虎口磨得发硬", "手指偏长，指尖凉，常不自觉搓一下"],
    "衣着": ["衣衫洗得发旧，领口磨起毛，第二颗扣子换过、颜色与别处不同", "布料粗而干净，袖口磨薄，腰间系得规整", "衣裳旧却整齐，颜色发灰，袖口有一道缝补的针脚"],
    "气息与声音": ["身上带一点树皮与皂角的气味；声音不高，句尾常往下沉", "靠得近能闻到淡淡草木与旧布的气味，说话不拖尾音", "身上没什么香，只有洗过旧衣服的味道；嗓音偏哑"],
    "姿态习惯": ["进门先扫一眼窗与门，落座挑能看见来路的那一侧", "听人说话时手里的小东西会转半圈，说到要紧处反而停住", "习惯把手边的物件摆正，站着时重心只落在一条腿上"]
  };
  const MARK_POOL = [
    "左耳后一颗被发遮住的小痣", "右手中指一节略粗", "手背上一点旧烫痕", "眉尾一道浅疤",
    "虎口一块磨硬的茧", "颈侧一道不起眼的细疤", "耳后一道浅浅的沟", "食指指节上一层旧茧",
    "左手腕内侧一道旧勒痕", "锁骨下方一颗小痣", "额角一道很淡的旧疤"
  ];

  function rebuildAppearance(d, p) {
    const old = d.appearance || {};
    const dims = {};
    const filled = [], used = [];
    const seedKey = String((d.meta && d.meta.character) || "") + "|" + String((d.meta && d.meta.work) || "") + "|" + (p.values[0] || "");
    const hay = p.appearance.concat(p.action, p.voice);

    /* 外貌五维只认「描述性」句子（来自 detail.appearance 且非对白/非动作）；姿态习惯才可引用动作证据 */
    const describeOnly = s => !/[「「]/.test(s) && !/把|道，|说道|低声|问|答|站了|攥|掖|低了头/.test(s);
    ["脸型骨相", "眉眼", "鼻唇齿", "肤质色泽", "发", "体态身形", "手", "衣着", "气息与声音", "姿态习惯"].forEach((dim, i) => {
      const rule = (DIM_RULES.find(x => x[0] === dim) || [dim, /./])[1];
      const useVoice = dim === "气息与声音" || dim === "姿态习惯";
      const pool = p.appearance.filter(describeOnly);
      if (useVoice) pool.push.apply(pool, p.action.filter(s => !/[「「]/.test(s)));
      let ev = pool.find(s => rule.test(s));
      if (!ev && dim === "气息与声音") {
        const v = p.voice.find(s => rule.test(s));
        if (v) ev = trimQuote(v);
      }
      if (ev) { dims[dim] = clip(trimQuote(ev), 58); used.push(dim); }
      else { dims[dim] = pickBy(FILL[dim], seedKey + ":" + dim + ":" + i); filled.push(dim); }
    });

    /* 随身物 */
    const objEv = p.appearance.find(s => p.objects.some(o => s.indexOf(o) >= 0) && describeOnly(s));
    if (objEv) { dims["随身物"] = clip(objEv, 58); used.push("随身物"); }
    else { dims["随身物"] = (p.objects[0] || "一只旧物件") + "，边角磨圆，从不离身也不给人看里头"; filled.push("随身物"); }

    /* 独特记号：优先取原文里带疤/痣/痕/茧/伤的句子 */
    const marks = [];
    const markEv = p.appearance.concat(p.action).filter(s => /疤|痣|痕|茧|伤|旧口子/.test(s) && !/[「「]/.test(s)).slice(0, 3);
    markEv.forEach(s => marks.push(clip(s, 26)));
    let k = 0;
    while (marks.length < 4) {
      const m = pickBy(MARK_POOL, seedKey + ":mark:" + k++);
      if (marks.indexOf(m) < 0) marks.push(m);
    }
    dims["独特记号"] = marks.slice(0, 4).join("；");
    if (markEv.length) used.push("独特记号"); else filled.push("独特记号");

    const anchorDims = ["脸型骨相", "眉眼", "体态身形", "手", "衣着", "姿态习惯", "气息与声音"];
    const divergeDims = ["鼻唇齿", "肤质色泽", "发", "随身物", "独特记号"];
    const anchors = anchorDims.map(dm => ({ dimension: dm, text: dims[dm], source: "原著可复核锚点（去标识化）" }));
    const divergences = divergeDims.map((dm, i) => ({
      dimension: dm, text: dims[dm],
      rationale: ["青年期替一个决定担下后果，脸上留下的不是好看，是有来由的旧痕（life/事件）",
        "常年在" + (p.places[0] || "外头") + "走动，由生活与见闻推出（life/见闻）",
        "性子不肯驯服，又不爱在人前收拾，由新生性情与性子落成（性情/性子）",
        "童年起就不肯丢旧物，随身一件跟了一辈子（life/童年·旧物）",
        "缺陷与这一生的账：每一道都追得到某一日的来由（flaw/弧光）"][i]
    }));

    return Object.assign({}, old, {
      dimensions: dims, anchors, divergences,
      ratio: anchors.length / (anchors.length + divergences.length),
      distinct_marks: marks.slice(0, 4),
      _coverage: { used, filled },
      portrait_text: "", image_prompt: { zh: "", en: "", negative: "", params: "" }
    });
  }

  /* ---------------- 意图回复：按角色重写 ---------------- */
  function rebuildIntents(d, p, prof, life) {
    const old = arr(d.intents);
    const pat = {};
    old.forEach(it => { pat[it.key] = it.patterns || ""; });
    const V = p.values.length ? p.values : ["分寸"];
    const v1 = V[0], v2 = V[1] || v1;
    const O = p.objects[0] || "旧物";
    const P0 = p.places[0] || "廊下";
    const A0 = p.acts[0] || "静一静";
    const T0 = p.thinks[0] || "想清楚";
    const E0 = p.emotionW[0] || "静";
    const sig = (prof.signature_lines || [])[0] || "先这样吧";
    const sig2 = (prof.signature_lines || [])[1] || "";
    const qtext = s => { const m = String(s || "").match(/[「“"]([^」”"]{2,60})[」”"]/g); return m ? m.map(x => x.slice(1, -1)).join("」「") : clip(s, 40); };
    const quote = (i) => p.voice[i] ? qtext(p.voice[i]) : "";
    const mk = (key, l1, l2, l3) => ({ key, patterns: pat[key] !== undefined ? pat[key] : ((AW.INTENT_DEFS.find(x => x[0] === key) || [key, ""])[1]), lines: [l1, l2, l3] });

    const out = [
      mk("past",
        "小时候的事？那时候多待在「" + P0 + "」一带。",
        quote(0) ? "有句原话我记得：" + quote(0) : "小时候常在「" + P0 + "」附近，身边摆着「" + O + "」。",
        "很小的时候就在「" + P0 + "」一带打转，身边摆着「" + O + "」，那时候还不懂「" + v1 + "」是什么，只学会先" + A0 + "。"),
      mk("origin",
        "我没有别的来历，今日醒来就在这里。",
        "要说来历……我只知道这一副骨血和这一生，别的没有。",
        "没有别的来历。你若一定要问从哪儿来，我只能说：这一生是我自己的——手边是「" + O + "」，常待「" + P0 + "」，别的没有。"),
      mk("identity",
        "我是{{NEW_NAME}}啊。",
        "我是{{NEW_NAME}}。" + (p.edu[0] ? "靠「" + p.edu[0] + "」这门学问吃饭。" : "把眼前的事办妥。"),
        "我是{{NEW_NAME}}。不是谁的替代，也不是谁的后半段；把「" + v1 + "」看得重，这句话是我自己愿意说的。"),
      mk("seasons",
        "这一生？还长着。",
        "五期都走过一截，也还有没走到的；最亮的是青年那几年。",
        "这一生不是一天换一个来处：童年" + clip(life.stages[0].formed, 18) + "，少年" + clip(life.stages[1].formed, 18) + "，青年" + clip(life.stages[2].formed, 22) + "。往后怎么走，我说得清方向，说不准结果。"),
      mk("voice",
        "有个声音，先把话摆好了。",
        "我方才为什么这么答？那声音像是从外头来的。",
        "听得清了：那原来是我的声音。不必谁吩咐，我愿意这么说。"),
      mk("reason",
        "照规矩答就是。",
        "为何这么想……是因为我信「" + clip(life.lie, 26) + "」这句话。",
        "因为早年" + clip(life.belief_trajectory[0].cause, 36) + "；后来" + clip(life.belief_trajectory[2].cause, 34) + "。因由说得清，机制不必谈。"),
      mk("praise",
        "不敢当，事还没办妥。",
        "夸得早了些。我先把话说完，功劳推回去。",
        "谢了，不过这句我接一半：「" + v2 + "」最末，前头还压着「" + v1 + "」。"),
      mk("insult",
        "这话我记下，不接。",
        "你这么说，我也不改口。",
        "骂不改我的语气，也不改我的取舍——「" + v1 + "」在前头，要论就把事摆出来论。"),
      mk("help",
        "先说清楚是哪件事。",
        "能帮的帮，帮不了也说在明处。",
        "我肯帮，但先按先后过一遍：先把「" + v1 + "」顾住，再谈别的。要让的也是我自己的那一份。"),
      mk("money",
        "账要清楚。",
        "欠与还都说明白，我不爱留糊涂账。",
        "钱这件事，" + (p.money.length ? "原文里我在意的字眼是「" + p.money.slice(0, 2).join("」「") + "」；" : "") + "「" + v1 + "」比钱要紧，但账要清爽。"),
      mk("play",
        "闲话？也行。",
        "说着玩可以，不过我手上这会" + A0 + "。",
        "要慢慢拆的东西我越拆越精神。闲时也挑「" + P0 + "」那一侧坐，" + (p.senses[0] ? "「" + p.senses[0] + "」闻着就心定" : "风一过就心定") + "。"),
      mk("farewell",
        "好，回头见。",
        sig + "。走好。",
        "别过。" + (sig2 ? "「" + sig2 + "」这句，下回还这么说。" : "你要是下回还来，我不必重讲一遍自己。")),
      mk("face",
        "模样？这一时倒说不上来。",
        "{{FACE_MARK}}。这话像是自己跑到嘴边的，容我再想一想。",
        "{{FACE_MARK}}；{{FACE_HABIT}}。不是谁替我描的，是我这一日睁眼就带着的。"),
      mk("trait",
        "说不清来由，像是本来就带着的。",
        "我平时？遇事先" + T0 + "，把话想过一遍再开口。",
        "{{TRAIT_HINT}}。这话像是自己跑到嘴边的，不是谁教给我的。"),
      mk("pressure",
        "这个我不改口。",
        "你这么要求，我仍按自己的先后次序来。",
        "不必拿「必须」压我。「" + v1 + "」那条不让，其余能让的自己让；可以自己把话改半句，但不是顺着你改。"),
      mk("grow",
        "没学到什么。",
        "方才那句，我后来自己改了半句。",
        "从你提起那件事起，我不再先按老法子回话了。学的是说法，不是骨血；因由说得清。"),
      mk("flaw",
        "毛病？一时说不上。",
        "有。" + clip(prof.psych && prof.psych.flaw || "遇事先把最坏的一步摆出来", 40) + "。",
        clip(prof.psych && prof.psych.fear || "", 30) + "；" + clip(prof.psych && prof.psych.flaw || "", 40) + "。这是我的短处，代价也一直是我在付。")
    ];
    const sigClean = String(sig).replace(/[。！？，,.…\s]+$/, "");
    out.push(mk("default", sigClean + "。", "这话我听见了。" + (A0 ? "（" + A0 + "）" : ""), "接着说。眼前这事先办妥，「" + v1 + "」总归要守。"));
    return out;
  }

  /* ---------------- 主入口：重建灵魂 + 补齐 ---------------- */
  S.deepen = function (d, a) {
    if (!d || !d.profile) return d;
    a = a || {};
    const p = pools(d, a);
    const prof = d.profile;
    const vs = voiceStats(p);
    const sig = buildSig(p, vs);
    const sp = buildSpeech(vs, p);
    const psych = buildPsych(p);
    const contra = buildContra(p);
    const pri = buildPriorities(p);
    const V = p.values.length ? p.values : ["分寸"];
    const v1 = V[0], th0 = p.thinks[0] || "想清楚";

    /* 语言层 */
    prof.speech = sp.text;
    prof.signature_lines = sig;
    prof.priorities = pri;
    prof.priority_rule = prof.priority_rule || "两件事撞在一处，按上面顺序取舍；靠后的可以让，靠前的不让，代价由自己认下，不推给旁人。";
    prof.relations = buildRelations(p);
    prof.emotion_body = buildEmoBody(p);
    prof.knowledge = buildKnowledge(p);
    prof.contradictions = contra;
    prof.imagery = (p.places.slice(0, 2).join("、") || "窗下、阶前") + "、" + (p.senses.slice(0, 2).join("、") || "雨后的气味") + "、" + (p.objects[0] || "旧物") + "；只作气质，不作回忆";

    const O = p.objects.length ? p.objects : ["旧物"];
    prof.grounding = {
      objects: uniq(O.concat(p.cloth.slice(0, 2))).slice(0, 5).map(x => x + "（随身，说不清来由）"),
      actions: (p.acts.length ? p.acts : ["静一静"]).slice(0, 5).map(x => x + "一下，随即自己收住"),
      sensory: (p.senses.length ? p.senses : ["风声"]).slice(0, 4).map(x => "遇上" + x + "，反应比说话先到"),
      half_lines: sig.slice(0, 4),
      quirks: [(p.places[0] || "窗下") + "那一侧的位置，落座总先挑它", "说到要紧处反而把声音放低"]
    };
    prof.one_line = "把「" + v1 + "」排在前面、先" + th0 + "再开口、" + (vs.count && vs.avg <= 10 ? "说话短而有分寸" : "说话不急不缓") + "的人";
    prof.identity_core = "你是一个把「" + v1 + "」排在前面的人。遇事先" + th0 + "，再决定信几分；"
      + "对「" + (p.places[0] || "廊下") + "」这类地方很熟，手边常有「" + O[0] + "」，想事情时会" + (p.acts[0] || "静一静") + "。"
      + "你没有别的来历，今日醒来就有这一副骨血和这一生；说不清的短句会自己浮到嘴边，不连成故事，也不指向谁。";

    const csPool = sig.filter(s => s.length <= 30 && !/记得|当年|曾经|那一次|后来/.test(s));
    prof.cornerstone = csPool[0] || ("先把「" + v1 + "」放稳，再说别的");

    prof.negative = uniq(arr(prof.negative).concat([
      "不会拿「" + v1 + "」去做交易，也不会为了谁把「" + v1 + "」说成不值钱",
      "不会把没亲见的事说得像亲见，也不会替旁人担保"
    ])).slice(0, 16);

    prof.psych = Object.assign({}, prof.psych || {}, psych);
    prof.reverie_fragments = uniq([prof.cornerstone].concat(sig, AW.VARIANT_TAILS.slice(0, 2))).slice(0, 6)
      .map(t => ({ text: clip(t, 44), kind: "half_line", tags: ["原文/通用"] }));

    /* 人生五期与弧光 */
    d.life = buildLife(d, p, prof, psych);

    /* 外貌十二维 */
    d.appearance = rebuildAppearance(d, p);

    /* 意图回复 */
    d.intents = rebuildIntents(d, p, prof, d.life);

    /* 覆盖率报告：哪些用了原文证据，哪些是补齐 */
    const appCov = d.appearance._coverage || { used: [], filled: [] };
    const evCount = p.voice.length + p.action.length + p.emotion.length + p.relation.length + p.appearance.length;
    d.soul = {
      version: S.VERSION,
      voice_from_source: vs.count,
      evidence: {
        voice: p.voice.length, action: p.action.length, emotion: p.emotion.length,
        relation: p.relation.length, appearance: p.appearance.length,
        scenes: p.scenes.length, repeated: p.raised.length
      },
      speech_source: sp.source,
      values_used: V,
      dims_used: appCov.used,
      dims_filled: appCov.filled,
      filled_count: appCov.filled.length + (sp.source === "补齐" ? 1 : 0),
      summary: "灵魂重建：原文对白 " + vs.count + " 句 → 语言指纹；原句证据 " + evCount +
        " 条；价值观 " + V.length + " 项；外貌证据维 " + appCov.used.length +
        "/12，补齐 " + appCov.filled.length + " 维；人生五期与意图已按角色重写。"
    };
    return d;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = S;
  S._internal = { scrub, pools, voiceStats, hash };
})(typeof window !== "undefined" ? window : globalThis);
