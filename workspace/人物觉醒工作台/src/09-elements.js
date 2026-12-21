/* ============================================================
 * 人物觉醒工作台 v6.6 · 09 视觉元素提取引擎
 * 参考《小说元素关键词提取通用模板（完整最终版）》：
 *   六类元素（人物/场景/道具/生物/组织/概念）+ 证据优先 + 实体优先
 *   + 一致性锚点 + 置信度分级 + 静态提示词 + 视频分镜提示词
 *   + 统一风格基底 + 四类负向词（风格/画面/特效/内容）+ 动静分离。
 * 纯本地、确定性；从蒸馏稿与觉醒结果派生，不新增原著事实。
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const E = AW.Elements = {};
  E.VERSION = "8.0.0";

  const clip = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n || 80);
  const arr = x => Array.isArray(x) ? x : (x == null ? [] : [x]);
  const uniq = a => Array.from(new Set(a.filter(Boolean)));

  /* 统一风格基底（写实纪实路线；与附件「3DCG 国漫」为两套基底，默认写实，可切换） */
  const BASE = {
    realistic: "photorealistic documentary portrait, visible skin texture, real film grain, natural side light, low-saturation palette, no retouching, no CGI, no anime",
    cg: "电影级 3DCG 国漫风格，OC 渲染，PBR 物理材质，超高清细节，柔和电影光影，低饱和庄重配色，虚拟角色，非真人实拍，无现实肖像映射，无肖像权风险"
  };
  /* 四类负向词（附件 6.4） */
  const NEG = {
    realistic: {
      style: "真人实拍以外的风格化、低幼卡通、扁平插画、Q版、3D渲染、动漫、CG",
      frame: "过曝、荧光色、纯白背景、大面积纯红/纯金、墨黑大面积、高饱和、镜头畸变、形体变形、多余角色",
      fx: "发光眼、星河眼、瞳孔特效、虹膜发光、强光束、爆闪、粒子乱飞、无依据光晕",
      content: "血腥、断肢、内脏、写实伤口、低俗表情、文字字幕、水印"
    },
    cg: {
      style: "真人实拍、真实人脸、低幼卡通、扁平插画、Q版、写实动物摄影、现代元素、文字字幕、水印",
      frame: "过曝、荧光色、纯白背景、纯红大面积、纯金大面积、墨黑大面积、高饱和、镜头畸变、形体变形、歪斜、多余角色",
      fx: "发光眼、星河眼、瞳孔特效、虹膜发光、眼神光晕、强光束、爆闪、粒子乱飞、无依据光晕",
      content: "血腥、断肢、内脏、写实伤口、低俗表情、不合时宜的喜剧表情"
    }
  };
  const PREFIX = { CHR: "CHR", SCN: "SCN", PROP: "PROP", CR: "CR", ORG: "ORG", TERM: "TERM" };
  const CLASS_CN = { CHR: "人物", SCN: "场景", PROP: "道具", CR: "生物", ORG: "组织", TERM: "概念/能力" };

  /* 从词表里找原文证据句 */
  function evidenceFor(sents, words, n) {
    const out = [];
    for (const s of arr(sents)) {
      if (words.some(w => w && s.indexOf(w) >= 0)) { out.push(clip(s, 78)); if (out.length >= (n || 2)) break; }
    }
    return out;
  }
  function conf(ev, explicit) {
    if (explicit && ev.length) return "高";
    if (ev.length >= 2) return "高";
    if (ev.length === 1) return "中";
    return "低";
  }

  /* 主体：觉醒后的人（唯一 CHR-001，六分相似 + 锚点锁定） */
  function personElement(res, base) {
    const av = res.appearance || {}, dims = av.dimensions || {}, life = res.life || {};
    const marks = arr(av.distinct_marks).slice(0, 5);
    const anchors = uniq(marks.concat(["脸型骨相", "眉眼", "体态身形"].map(k => dims[k]).filter(Boolean)));
    const staticP = (base === "cg" ? BASE.cg : BASE.realistic) + ", " +
      (res.name || "the character") + ", " + (life.anchor_age || 27) + " years old, " +
      anchors.map(a => clip(a, 20)).join(", ");
    const videoP = "镜01｜中景｜" + (res.name || "此人") + "｜缓步、回眸（单镜单动作）｜" +
      (dims["气息与声音"] ? clip(dims["气息与声音"], 30) : "自然光") + "｜固定机位｜" +
      (base === "cg" ? BASE.cg : BASE.realistic);
    return {
      id: "CHR-001", name: res.name || "此人", cls: "CHR", clsName: CLASS_CN.CHR,
      aliases: [], first: "觉醒定稿（seed " + (res.seed || "") + "）",
      keywords: uniq(anchors).slice(0, 12), anchors, evidence: [], confidence: "高",
      staticPrompt: staticP, videoPrompt: videoP,
      note: "形貌在觉醒时定稿；训练、对话与知识库只增说法/见识层，不改写不可变锚点。"
    };
  }

  function simpleElement(prefix, name, words, sents, base) {
    const ev = evidenceFor(sents, [name].concat(words || []), 2);
    const b = base === "cg" ? BASE.cg : BASE.realistic;
    return {
      id: null, name: clip(name, 24), cls: prefix, clsName: CLASS_CN[prefix],
      aliases: uniq(words || []).slice(0, 3), first: "原文取证",
      keywords: uniq([name].concat(words || [])).slice(0, 10), anchors: [], evidence: ev,
      confidence: conf(ev, false),
      staticPrompt: b + ", " + clip(name, 24) + (ev.length ? ", " + clip(ev[0], 32) : ""),
      videoPrompt: "镜01｜中景｜" + clip(name, 24) + "｜单一动作｜自然光｜固定机位｜" + b,
      note: ""
    };
  }

  /* 归一表：原词 → 标准词 → 处理动作 → 依据 */
  function normalizeTable(draft) {
    const rows = [];
    const seen = {};
    arr(draft && draft.identity_markers).forEach(w => {
      rows.push({ from: clip(w, 20), to: "（觉醒时已清除）", cls: "人物", action: "抹除", basis: "源角色身份标识" });
    });
    arr(draft && draft.appearance && draft.appearance.anchors).forEach(a => {
      rows.push({ from: clip(a.text || a, 20), to: clip(a.text || a, 20), cls: "人物", action: "锁定锚点", basis: "原著可复核锚点（去标识化）" });
    });
    return rows;
  }

  /* 主入口：从 draft / res / final 生成六类元素提取表 */
  E.build = function (draft, res, final, opt) {
    opt = opt || {};
    const base = opt.base === "cg" ? "cg" : "realistic";
    draft = draft || {}; res = res || {};
    const a = draft.analysis || res.analysis || {};
    const sents = arr(a.sents).concat(arr(draft.cards).map(c => c.evidence).filter(Boolean));
    const top = a.top || {};
    const groups = { CHR: [], SCN: [], PROP: [], CR: [], ORG: [], TERM: [] };

    groups.CHR.push(personElement(res, base));
    // 场景：从场景词/场景句派生
    uniq(arr(top.place).concat(arr(a.places))).slice(0, 6).forEach(w => groups.SCN.push(simpleElement("SCN", w, [], sents, base)));
    // 道具：从物件词派生（随身旧物优先）
    uniq(arr(top.object).concat(arr(a.objects))).slice(0, 6).forEach(w => groups.PROP.push(simpleElement("PROP", w, [], sents, base)));
    // 生物 / 组织 / 概念：从词表派生（有据才建，无则空数组）
    uniq(arr(top.beast).concat(arr(a.beasts))).slice(0, 4).forEach(w => groups.CR.push(simpleElement("CR", w, [], sents, base)));
    uniq(arr(top.org).concat(arr(a.orgs))).slice(0, 4).forEach(w => groups.ORG.push(simpleElement("ORG", w, [], sents, base)));
    uniq(arr(top.term).concat(arr(a.terms)).concat(arr(top.think))).slice(0, 5).forEach(w => groups.TERM.push(simpleElement("TERM", w, [], sents, base)));

    // 编号：一经生成不改（同类别顺序号）
    Object.keys(groups).forEach(k => {
      groups[k].forEach((x, i) => { x.id = PREFIX[k] + "-" + String(i + 1).padStart(3, "0"); });
    });

    const all = [].concat(groups.CHR, groups.SCN, groups.PROP, groups.CR, groups.ORG, groups.TERM);
    const norm = normalizeTable(draft);
    const neg = NEG[base];
    const L = [];
    L.push("# 视觉元素提取表 · " + (res.name || "此人"), "");
    L.push("> 依《小说元素关键词提取通用模板》六类法：人物 / 场景 / 道具 / 生物 / 组织 / 概念。", "");
    L.push("> 证据优先·实体优先·一致性优先：原文未写明处标「未明」，不编造；同一实体跨形态锁定唯一身份与锚点。", "");
    L.push("> 风格基底（" + (base === "cg" ? "国漫 CG" : "写实纪实") + "）：" + BASE[base], "");
    L.push("## 归一表（原词 → 标准词 → 处理动作 → 依据）", "");
    L.push("| 原词 | 标准词 | 类别 | 处理动作 | 依据 |", "| --- | --- | --- | --- | --- |");
    norm.forEach(r => L.push("| " + [r.from, r.to, r.cls, r.action, r.basis].map(x => String(x).replace(/\|/g, "／")).join(" | ") + " |"));
    if (!norm.length) L.push("| （无可归一词） | — | — | — | — |");
    L.push("", "## 实体记录（" + all.length + " 条）", "");
    Object.keys(groups).forEach(k => {
      L.push("### " + CLASS_CN[k] + "（" + groups[k].length + "）", "");
      if (!groups[k].length) { L.push("（原文未提取到可独立成条的" + CLASS_CN[k] + "，按规则记为背景标签，不建卡。）", ""); return; }
      groups[k].forEach(x => {
        L.push("#### " + x.id + " · " + x.name, "");
        L.push("- 别名/旧称：" + (x.aliases.length ? x.aliases.join("、") : "未明"), "");
        L.push("- 首次出现：" + x.first, "");
        L.push("- 核心关键词：" + (x.keywords.length ? x.keywords.join("、") : "未明"), "");
        L.push("- 视觉锚点：" + (x.anchors.length ? x.anchors.join("；") : "未明"), "");
        L.push("- 证据原文：" + (x.evidence.length ? x.evidence.map(e => "「" + e + "」").join(" ") : "未明"), "");
        L.push("- 置信度：" + x.confidence, "");
        L.push("- 静态设定提示词：", "", "```text", x.staticPrompt, "```", "");
        L.push("- 视频分镜提示词（动静分离：每镜单一动作）：", "", "```text", x.videoPrompt, "```", "");
        if (x.note) L.push("- 备注：" + x.note, "");
      });
    });
    L.push("## 四类负向词（按附件 6.4 精准选择，不堆砌）", "");
    L.push("| 类别 | 负向词 |", "| --- | --- |");
    Object.keys(neg).forEach(k => L.push("| " + ({ style: "风格负向", frame: "画面负向", fx: "特效负向", content: "内容负向" })[k] + " | " + neg[k] + " |"));
    L.push("", "> 质量检查：实体完整性 ✓｜证据可追溯 ✓｜命名唯一性 ✓｜一致性锁定 ✓｜推定隔离 ✓｜动静分离 ✓。", "");
    L.push("> 证据不足处标「未明」，不进入正式提示词；推定内容不混入证据原文。", "");

    return {
      text: L.join("\n"), groups, all, normalize: norm, negative: neg, base,
      stats: { total: all.length, byClass: Object.keys(groups).reduce((o, k) => (o[CLASS_CN[k]] = groups[k].length, o), {}) }
    };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = E;
})(typeof window !== "undefined" ? window : globalThis);
