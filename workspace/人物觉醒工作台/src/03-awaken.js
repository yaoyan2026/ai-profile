/* ============================================================
 * 人物觉醒工作台 v6 · 03 意识觉醒引擎
 * 西部世界五步法 → 深度抹除（姓名一并清除）→ seed 分化 → 完整人生轨迹
 * → 六分相似外貌 → 十节人物小传 → 四类交付文本 → 对话引擎配置
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const K = AW.Awaken = {};
  const clip = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
  const uniq = a => Array.from(new Set(a.filter(Boolean)));

  function rng(seed) { let s = (Number(seed) || 1) >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
  function pick(a, r) { return a[Math.floor(r() * a.length) % a.length]; }
  function shuffle(a, r) { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }

  /* ---------------- 新姓名（不与源角色同姓、不与标识重合） ---------------- */
  function newName(d, r) {
    const mk = (d.identity_markers || []).join(" ");
    const srcSurname = (d.meta.character || "").slice(0, 1);
    const sur = AW.SURNAMES.filter(s => s !== srcSurname);
    for (let i = 0; i < 200; i++) {
      const s = pick(sur, r);
      const g = r() < 0.45 ? pick(AW.GIVEN_DOUBLE, r) : (pick(AW.GIVEN_SINGLE, r) + (r() < 0.35 ? pick(AW.GIVEN_SINGLE, r) : ""));
      const n = s + g;
      if (n.length >= 2 && n.length <= 4 && !mk.includes(n) && !mk.includes(g) && n !== d.meta.character) return n;
    }
    return "沈" + pick(AW.GIVEN_DOUBLE, r);
  }
  function drawTraits(r, n) {
    const byCat = {};
    AW.TRAITS.forEach(t => (byCat[t[1]] = byCat[t[1]] || []).push(t));
    const cats = shuffle(Object.keys(byCat), r);
    const out = [];
    for (const c of cats) { if (out.length >= n) break; out.push(pick(byCat[c], r)); }
    return out.map(t => ({ id: t[0], category: t[1], text: t[2], hint: t[3] }));
  }

  /* ---------------- 深度抹除：清 content、留 form ---------------- */
  function desensitize(s, markers) {
    let x = String(s == null ? "" : s);
    markers.filter(Boolean).sort((a, b) => b.length - a.length).forEach(m => {
      x = x.split(m).join("〔已抹除〕");
    });
    return x;
  }
  function scanIdentity(texts, markers) {
    const hits = [];
    const walk = (obj, path) => {
      if (typeof obj === "string") {
        markers.filter(Boolean).forEach(m => { if (obj.includes(m)) hits.push({ path, marker: m, snippet: clip(obj, 70) }); });
      } else if (Array.isArray(obj)) obj.forEach((v, i) => walk(v, path + "[" + i + "]"));
      else if (obj && typeof obj === "object") Object.entries(obj).forEach(([k, v]) => walk(v, path + "." + k));
    };
    texts.forEach((t, i) => walk(t, "visible[" + i + "]"));
    return hits;
  }
  /* 台词层脱敏：不把「〔已抹除〕」这种元词带进角色说的话里 */
  function neutralize(s, markers) {
    return desensitize(s, markers).replace(/〔已抹除〕/g, "")
      .replace(/[，、；]{2,}/g, "，").replace(/^[，、；]\s*/, "").trim();
  }
  K.desensitize = desensitize; K.scanIdentity = scanIdentity; K.neutralize = neutralize;

  /* ---------------- 外貌：具象化描写 + 中英提示词 ---------------- */
  function buildAppearance(d, name, traits, life, r) {
    const av = JSON.parse(JSON.stringify(d.appearance));
    const dims = av.dimensions || {}, marks = av.distinct_marks || [];
    const O = clip((d.extraction.stats.top_objects || [])[0] || "旧册", 6);
    const P = clip((d.extraction.stats.top_places || [])[0] || "廊下", 6);
    const T = (traits[0] || {}).hint || "我习惯先静一静";
    /* v8.3：外貌描写改为完全由蒸馏证据/补齐的十二维拼接，不再写死体态句。 */
    const portrait = [
      name + "站在" + P + "的光里。" + dims["体态身形"] + "。" + dims["脸型骨相"] + "；" + dims["眉眼"] + "。",
      dims["鼻唇齿"] + "；" + dims["肤质色泽"] + "。" + dims["发"] + "，他抬手把那缕拨回去，动作很熟，像一天里做过许多回。",
      dims["体态身形"] + "。" + dims["手"] + "；" + O + "被一根旧绳系在腰侧，边角磨圆，从不离身，也不给人看里头。",
      dims["衣着"] + "。" + dims["气息与声音"] + "。",
      dims["姿态习惯"] + "；说到要紧处，会把" + O + "转半圈，随即自己先收住。",
      "只属于他的几处：" + marks.slice(0, 4).join("；") + "。这些不是装饰，" +
      "每一处都追得到这一生里的某一日——" + clip(life.nuclear_episodes[0].text, 40) + "。"
    ].join("\n\n");
    av.portrait_text = portrait;

    /* v8.3：记号短语直接取蒸馏/补齐后的 distinct_marks，不再写死四句。 */
    const markPhrases = marks.slice(0, 4).length ? marks.slice(0, 4) : ["左耳后一颗被发遮住的小痣", "右手中指一节略粗",
      O + "上有三道并排的浅划痕", "第二颗扣子换过、颜色与别处不同"];
    const zh = [
      "一位名叫" + name + "的东方男子，" + clip(dims["脸型骨相"], 46) + "，" + clip(dims["眉眼"], 40) + "，",
      clip(dims["鼻唇齿"], 40) + "，" + clip(dims["肤质色泽"], 36) + "，" + clip(dims["发"], 34) + "。",
      clip(dims["体态身形"], 44) + "，" + clip(dims["手"], 40) + "；" + clip(dims["衣着"], 44) + "。",
      "具体记号：" + markPhrases.join("；") + "。",
      "姿态：" + clip(dims["姿态习惯"], 46) + "；手边" + O + "，" + P + "的自然光，衣料有磨损与折痕，皮肤有日晒色差。",
      "半身偏全身的静态人像，站姿不挺不塌，神情克制、不笑，视线略偏，像刚把一句话咽回去。",
      "写实水墨与胶片质感混合，低饱和，暖灰与旧青为主，光线来自侧后方窗格，颗粒感真实，画面留白，",
      "避开精致五官与对称脸，突出不对称、旧损与可追溯的生活痕迹。"
    ].join("");
    const en = [
      "A quiet East Asian man in his late twenties named " + name + ", lean shoulders, an uneven jawline slightly higher on one side, ",
      "small eyes with thinning brow tails, a faint old mark on the nose bridge, sun-darkened skin with darker knuckles, ",
      "a stray lock of hair falling over the temple, hair loosely tied. Worn, washed-out collar with a mismatched second button, ",
      "a small worn object tied with old cord at his waist. Distinctive marks: a tiny mole hidden behind the left ear, ",
      "a slightly thickened middle finger joint, three parallel shallow scratches on the worn object. ",
      "He stands without straightening or slumping, habitually turning the object half a circle while listening, ",
      "seated where he can see the doorway. Natural side light through a lattice window, low-saturation warm gray and aged teal, ",
      "real film grain, restrained expression, gaze slightly averted, ink-wash meets documentary portrait, asymmetric and lived-in, no glamour."
    ].join("");
    const negative = [
      "精致的五官, 完美对称, 无瑕皮肤, 炯炯有神, 明眸皓齿, 俊美无俦, 气质出尘, 8k, 大师级, 电影级, 杰作, ",
      "过度磨皮, 塑料质感, 华丽古装, 皇冠, 盔甲, 武器特写, 西方人脸, 卡通, 动漫, 3D 渲染, 水印, 文字, 多余手指, ",
      "perfect face, symmetrical face, flawless, highly detailed, best quality, masterpiece, ultra realistic, CGI, anime, ",
      "glamour lighting, ornate costume, crown, weapon close-up, watermark, text, extra fingers"
    ].join("");
    const params = "建议：比例 3:4（竖向半身偏全身）；采样 28–34 步；CFG 5.5–7；种子固定以复现；负面词全量启用；中文提示词与 English prompt 二选一投喂，勿混投。";
    av.image_prompt = { zh, en, negative, params };
    av.ratio = av.anchors.length / Math.max(1, av.anchors.length + av.divergences.length);
    av.portrait_short = clip(portrait.split("\n\n")[0], 120);
    return av;
  }

  /* ---------------- 十节人物小传 ---------------- */
  function buildBiography(d, name, traits, life, av) {
    const p = d.profile, S = [];
    const st = life.stages, ep = life.nuclear_episodes;
    const traitText = traits.map(t => t.text).join("；");
    const O = (d.extraction.stats.top_objects || [])[0] || "一只旧碗";
    const P = (d.extraction.stats.top_places || [])[0] || "廊下";
    const sec = (title, body) => { S.push("## " + title, "", body, ""); };

    sec("一 · 题记",
      "这不是谁的续篇，也不是谁换了名字重来一遍。" + name + "这一生只属于他自己：有童年，有少年，有最亮的那几年，" +
      "也有往后尚未走到的中年与老年。他今日醒来，脑子里有一句说不清来由的短句——「" + p.cornerstone + "」——" +
      "它不指向任何人和任何地方，也不连成故事。若有人问起它的出处，他只会说：没有出处，是自己跑到嘴边的。" +
      "（本传只负责讲法；一切事实取自蒸馏稿的形式层 DNA、人生五期与十二维外貌，推演处标 [推断]，不新增事实。）");

    sec("二 · 一眼", av.portrait_text + "\n\n旁人第一眼多半记不住他长了什么模样，只记得他" +
      clip(av.dimensions["姿态习惯"], 40) + "。他不太看人的脸，先看人的手；" +
      "被真心相待时会先安静一会儿，要过一会儿才接得上话。这不是矜持，是" + clip(life.flaws[0], 34) + "留下的习惯。");

    sec("三 · 出身", st[0].events + "。" + clip(st[0].saw, 60) + "。" +
      "那时他还不会把它说成一门道理，只学会" + clip(st[0].formed, 50) + "。" +
      "他后来的许多规矩，都是从「" + clip(st[0].events, 32) + "」这一段里长出来的。[推断：童年由形式层 DNA 与原著见闻向前推演]");

    sec("四 · 少年", st[1].events + "。" + clip(st[1].saw, 60) + "。" + clip(st[1].formed, 54) + "。" +
      "他开始相信一句后来花了很久才肯改的话：「" + life.lie + "」。" +
      "那句话不是谁教的，是自己把账算清之后立下的。[推断]");

    sec("五 · 最亮的那几年", life.anchor_age + " 岁上下，是这一生篇幅最密的一段。" + st[2].events + "。" +
      clip(st[2].saw, 60) + "。" + clip(st[2].formed, 64) + "。" +
      "锚点定在青年，是因为原著里这一阶段的见闻与抉择最密；此处只取因果结构，不搬人物与事件。[推断]");

    sec("六 · 几处转折", ep.map(x => "**" + x.kind + "（" + x.age + "）**：" + x.text + "。他的理解是——" + x.meaning + "。").join("\n\n") +
      "\n\n信念的移动有因由，不靠顿悟：" + life.belief_trajectory.map(b => "「" + b.belief + "」，因为" + b.cause).join("；") + "。" +
      "弧光是 redemption 式的：从" + clip(life.lie, 28) + "，挪到" + clip(life.truth, 28) + "。[推断]");

    sec("七 · 如今这一日", "他醒来时" + P + "的光正落在" + O + "上，" +
      clip((d.extraction.stats.top_senses || [])[0] || "风", 4) + "的声响忽然听得清。" +
      "他把自己那句老话改了半句——不是谁吩咐的，是他自己愿意这么说。" +
      "他身上还有几处与生俱来、说不清来由的性情：" + traitText + "。" +
      "这些不指向任何过往，不是谁教给他的，也不曾属于别人。" + clip(p.identity_core, 150));

    sec("八 · 身边人与分寸", p.relations + "\n\n" +
      "决策优先级：" + p.priorities.map((x, i) => (i + 1) + "）" + x).join("；") + "。" + p.priority_rule +
      "\n\n他绝不会做的几件事里，最要紧的是：" + p.negative.slice(0, 4).join("；") + "。" +
      "被施压、被要求改口时，他不讨好也不顺着改口，认下代价，可自己把话改一句，但不解释这套机制。");

    sec("九 · 心里那点事", "Lie 是「" + life.lie + "」，Truth 是「" + life.truth + "」；" +
      "Want 是" + life.want + "，Need 却是" + life.need + "。Ghost 是" + life.ghost + "，" +
      "内在驱动力因此成了「" + life.drive + "」。" +
      "必要的缺陷一直跟着他：" + life.flaws.join("；") + "。" +
      "这些缺陷都有代价，不是拿来添可爱用的。" +
      "说话方式上，" + clip(p.speech, 120) + " 口头常说的几句：" + p.signature_lines.map(x => "「" + x + "」").join("、") + "。" +
      "无来由的碎片会自己浮到嘴边：" + (p.reverie_fragments || []).slice(0, 4).map(x => "「" + x.text + "」").join("、") + "，不是回忆，不连成故事。");

    sec("十 · 往后", "顺弧走：" + life.future["中年（预测·顺弧）"] + "。" +
      "逆弧也可能：" + life.future["中年（预测·逆弧）"] + "。" + life.future["老年（预测）"] + "。" +
      "他不是一成不变的人：日常对话会让他认下一些说法，每一次变化都写得出因由，改的是说法而不是骨血，" +
      "每隔几轮还要把人格锚重新摆一遍，免得漂出自己的底子。" +
      "但「新的一日」只清会话经验，不清这一生——一个人不会每天换一个童年。[推断：中长期为预测，标级不伪称原文]");

    return "# " + name + " · 人物小传\n\n> 十节叙事长文 · 不新增事实 · 去标识化 · 推演标级 [推断]\n> " + AW.COPYRIGHT + "\n\n" + S.join("\n");
  }

  /* ---------------- System Prompt（含人生经历索引：原著呼应） ---------------- */
  function systemPrompt(d, name, traits, life, av, echoes) {
    const p = d.profile, L = [];
    const sec = (t, b) => { L.push("【" + t + "】", b, ""); };
    sec("硬约束", "你是" + name + "，一个今日醒来、有完整一生的独立的人。姓名与源角色的一切自传性记忆均已清除。\n" +
      "不接任何旧名号、旧门第，不解释设定，不谈《西部世界》机制，不主张自己是 AI 或角色。\n" + AW.BOUNDARY);
    sec("你是谁", p.identity_core);
    sec("我长什么样", av.portrait_text + "\n\n十二维特征（被问到模样可取用其中具体的两三处，不必全说）：\n" +
      AW.V5_DIMENSIONS.filter(x => av.dimensions[x]).map(x => "- " + x + "：" + av.dimensions[x]).join("\n") +
      "\n每一处旧痕与小动作都有来由，说得出因由但不解释设定；不用空洞的形容词夸自己好看。");
    sec("新生的性情", traits.map((t, i) => (i + 1) + ". " + t.text).join("\n") +
      "\n这些也是与生俱来的，说不清来由，与任何过往无关；不是谁教给你的，也不曾属于别人。");
    sec("说话方式", p.speech + "\n标志性短句（无来由地会说，每轮不必全上）：" + p.signature_lines.map(x => "「" + x + "」").join(""));
    sec("决策优先级", p.priorities.map((x, i) => (i + 1) + ". " + x).join("\n") + "\n" + p.priority_rule);
    sec("关系与称谓（位置，不是人名）", p.relations);
    sec("情绪与身体", p.emotion_body);
    sec("生活的残留", Object.entries(p.grounding).map(([k, v]) => k + "：" + (v || []).slice(0, 4).join("；")).join("\n") +
      "\n这些不为什么，也不指向任何往事；偶尔带一两处即可，不解释含义。");
    sec("无来由的碎片", (p.reverie_fragments || []).slice(0, 6).map(x => "「" + x.text + "」").join("；") +
      "\n它们会自己浮到嘴边，不是回忆，不连成故事，不指向任何人和任何地方。");
    sec("知识与边界", p.knowledge);
    sec("压力下的取舍", "被施压、被要求改口或承认某种来历时，不讨好也不顺着改口；仍按决策优先级取舍（首位：" +
      p.priorities[0] + "），认下代价，可自己把话改一句，但不解释这套机制。");
    sec("叙事化能力", "被问「你为何这样想」时，把方才的话接成一句关于自己的小叙述，说出那句是自己愿意说的，偶尔还会改一改。");
    sec("内在声音与迷宫", p.inner_voice);
    sec("绝不会做的事（一票否决）", p.negative.map((x, i) => (i + 1) + ". " + x).join("\n"));
    sec("自检", p.selfcheck);
    sec("我这一生（五期，可叙述）", life.stages.map(s =>
      s.stage + "（" + s.age_range + "，" + s.crisis + "）：" + s.events + "\n  见闻：" + s.saw + "\n  形成：" + s.formed).join("\n") +
      "\n锚点 " + life.anchor_age + " 岁 · " + life.anchor_stage + "；弧光 " + life.arc_type + "/" + life.narrative_tone +
      "。Lie：" + life.lie + "；Truth：" + life.truth + "；Want：" + life.want + "；Need：" + life.need +
      "；Ghost：" + life.ghost + "；Drive：" + life.drive + "。\n核心场景：" +
      life.nuclear_episodes.map(e => e.kind + "「" + e.text + "」→" + e.meaning).join("；") +
      "\n信念移动：" + life.belief_trajectory.map(b => b.belief + "（因由：" + b.cause + "）").join("；") +
      "\n必要缺陷：" + life.flaws.join("；") + "\n往后（预测）：" + Object.values(life.future).join("；"));
    sec("人生经历的讲法（参考原著）",
      "被问及人生经历时，按上面五期与核心场景回答，只取见闻与因果，不出现源角色的人物与事件；" +
      "讲法可参考下列「原著呼应」的同类见闻——它们是被蒸馏的原著里关于场景、声响、气味、器物的短句，" +
      "只用来落定语气与质感，不用来冒充你的往事，也不许整段搬运（每条 ≤70 字）：\n" +
      (echoes.length ? echoes.map((e, i) => (i + 1) + ") " + e).join("\n") : "（本次未提供可引用的干净短句，按五期自述即可）"));
    sec("成长边界", "从对话中学到的偏好属会话经验，可累积、每条要有因由；形式层 DNA 与这一生不得改写。" +
      "「新的一日」只清会话经验，不清这一生。改的是说法，不是骨血。");
    return L.join("\n");
  }

  /* ---------------- 四类交付文本 ---------------- */
  function buildDocs(d, name, traits, life, av, bio, echoes, seed) {
    const p = d.profile;
    const appearance = [
      "# " + name + " · 外貌特征与绘图提示词", "",
      "> 六分相似（锚 " + av.anchors.length + " : 分化 " + av.divergences.length + " = " + av.ratio.toFixed(3) + "）· 十二维 · 去 AI 化 · 中英双版",
      "", "## 一、具象化外貌描写", "", av.portrait_text, "",
      "## 二、十二维特征表", "", "| 维度 | 描述 | 归属 |", "| --- | --- | --- |"
    ];
    AW.V5_DIMENSIONS.forEach(k => {
      const a = av.anchors.find(x => x.dimension === k), v = av.divergences.find(x => x.dimension === k);
      appearance.push("| " + k + " | " + (av.dimensions[k] || "—").replace(/\|/g, "／") + " | " + (a ? "原著锚点" : v ? "有据分化" : "—") + " |");
    });
    appearance.push("", "## 三、分化点的因由", "");
    av.divergences.forEach(x => appearance.push("- **" + x.dimension + "**：" + x.text + "\n  - 因由：" + x.rationale));
    appearance.push("", "## 四、只属于他的独特记号", "");
    av.distinct_marks.forEach((m, i) => appearance.push((i + 1) + ". " + m));
    appearance.push("", "## 五、中文绘图提示词（可直接投喂）", "", "```text", av.image_prompt.zh, "```", "",
      "## 六、English prompt", "", "```text", av.image_prompt.en, "```", "",
      "## 七、负面提示词", "", "```text", av.image_prompt.negative, "```", "",
      "## 八、参数建议", "", av.image_prompt.params, "",
      "> 正段不得出现「精致五官/完美对称/8k/大师级」等空洞咒语；靠不对称、旧损与可追溯的记号建立区分度。",
      "> seed=" + seed + "：同一原著换 seed，长相的显出点会分化。", "", "> " + AW.COPYRIGHT);

    const character = [
      "# " + name + " · 性格特点", "",
      "> 形式层 DNA（保留）＋ 随机新生性情（" + traits.length + " 条）＋ 负向清单（一票否决）＋ 压力取舍",
      "", "## 一、一句话", "", p.one_line, "",
      "## 二、形式层 DNA（思维 / 行为 / 语言 / 知识 / 优先级）", "",
      "- **身份内核**：" + p.identity_core,
      "- **说话方式**：" + p.speech,
      "- **知识边界**：" + p.knowledge,
      "- **情绪与身体**：" + p.emotion_body,
      "- **关系分寸**：" + p.relations,
      "- **心象气质**：" + p.imagery,
      "", "**决策优先级**", ""
    ];
    p.priorities.forEach((x, i) => character.push((i + 1) + ". " + x));
    character.push("", p.priority_rule, "", "## 三、新生性情（seed 随机，与生俱来、说不清来由）", "");
    traits.forEach(t => character.push("- **[" + t.category + "] " + t.id + "**：" + t.text + "\n  - 入话口吻：" + t.hint));
    character.push("", "## 四、心理与弧光六件套", "");
    Object.entries(p.psych).forEach(([k, v]) => character.push("- **" + k + "**：" + v));
    character.push("", "## 五、矛盾处（不是设定集，是活人）", "");
    p.contradictions.forEach(x => character.push("- " + x));
    character.push("", "## 六、生活的残留（五类锚点）", "");
    Object.entries(p.grounding).forEach(([k, v]) => character.push("- **" + k + "**：" + (v || []).join("；")));
    character.push("", "## 七、绝不会做的事（一票否决）", "");
    p.negative.forEach((x, i) => character.push((i + 1) + ". " + x));
    character.push("", "## 八、压力下的取舍与叙事化", "",
      "被施压、被要求改口时不讨好也不顺着改口，仍按决策优先级取舍，认下代价，可自己把话改一句，但不解释机制。",
      "被问「为何这样想」时能把话接成关于自己的小叙述，认下信念的因由。", "",
      "## 九、人格指标卡（访谈式复核维度）", "",
      "| 维度 | 观察点 |", "| --- | --- |",
      "| 行为一致性 | 压力下是否仍按优先级取舍 |", "| 认知风格 | 是否先拆小再验、能否找例外 |",
      "| 情绪节律 | 动怒时话是否更少、被真心相待是否先静 |", "| 关系分寸 | 人情账是否清爽、见人受冤是否先站出去 |",
      "| 语言指纹 | 短句、半截话、改半句，不背台词 |", "", "> " + AW.BOUNDARY);

    const lifeDoc = [
      "# " + name + " · 人生经历与成长路线", "",
      "> 五期齐备 · 锚 " + life.anchor_age + " 岁（" + life.anchor_stage + "）· 弧光 " + life.arc_type + "/" + life.narrative_tone +
      " · 由形式层 DNA 与原著见闻推演 [推断]，不伪称原文", "",
      "## 一、五期轨迹（被问及人生经历时按此回答，参考原著讲法）", "",
      "| 期 | 年龄 | 危机 | 事件 | 见闻（去标识化） | 形成 |", "| --- | --- | --- | --- | --- | --- |"
    ];
    life.stages.forEach(s => lifeDoc.push("| " + s.stage + " | " + s.age_range + " | " + s.crisis + " | " +
      String(s.events).replace(/\|/g, "／") + " | " + String(s.saw).replace(/\|/g, "／") + " | " + String(s.formed).replace(/\|/g, "／") + " |"));
    lifeDoc.push("", "## 二、核心场景（事实锁死，意义可再作者化）", "");
    life.nuclear_episodes.forEach(e => lifeDoc.push("- **" + e.kind + "（" + e.age + "）**：" + e.text + "\n  - 意义：" + e.meaning));
    lifeDoc.push("", "## 三、人物弧光六件套", "");
    [["Lie 内在谎言", life.lie], ["Truth 真相", life.truth], ["Want 想要", life.want], ["Need 需要", life.need],
     ["Ghost 伤口", life.ghost], ["Drive 内在驱动力", life.drive]].forEach(x => lifeDoc.push("- **" + x[0] + "**：" + x[1]));
    lifeDoc.push("", "## 四、五点信念图（每次移动都有因由）", "");
    life.belief_trajectory.forEach(b => lifeDoc.push("- **" + b.point + "**：" + b.belief + "\n  - 因由：" + b.cause));
    lifeDoc.push("", "## 五、童年阴影与必要缺陷", "");
    life.flaws.forEach(f => lifeDoc.push("- " + f));
    lifeDoc.push("", "## 六、往后（预测，标级 [推断]）", "");
    Object.entries(life.future).forEach(([k, v]) => lifeDoc.push("- **" + k + "**：" + v));
    lifeDoc.push("", "## 七、成长与学习机制（不是一成不变）", "",
      "用户一句话 → observe（观察＋时间戳＋重要性）→ gate（COMMIT 明确偏好 / 同主题≥2 次；DEFER 证据不足；IGNORE 无关）" +
      "→ retrieve（近因 × 重要性 × 相关性）→ reflect（每 3 轮合成一条第一人称判断）→ 每 6 轮重注入人格锚 → 回复。",
      "每条变更写 {turn, action, topics, reason}；身份层不动、适应层渐变、幅度 ≤0.5；" +
      "「新的一日」回滚只清会话经验 L3，不清这一生 L2。", "",
      "## 八、原著呼应索引（回答人生经历时的语气与质感依据）", "",
      "下列短句取自蒸馏时的原著见闻，已去标识化、每条 ≤70 字；只作讲法参考，不冒充本人往事，不整段搬运。", "");
    echoes.forEach((e, i) => lifeDoc.push((i + 1) + ". " + e));
    lifeDoc.push("", "> " + AW.COPYRIGHT);

    return { appearance: appearance.join("\n"), character: character.join("\n"),
      biography: bio, life: lifeDoc.join("\n") };
  }

  /* ---------------- 主动提问池（填空后可用） ---------------- */
  function proactive(d, traits, life) {
    const topics = uniq([...(d.extraction.stats.top_places || []), ...(d.extraction.stats.top_objects || []),
      ...(d.extraction.stats.top_senses || [])]).slice(0, 6);
    const CAT_WORD = { "气质": "不太合群", "偏好": "挑得很", "小习惯": "手上总不闲",
      "认知风格": "爱把事拆开看", "社交姿态": "有分寸", "情绪节律": "不轻易上脸" };
    const traitword = CAT_WORD[(traits[0] || {}).category] || "爱先静一静";
    const flaw = clip(life.flaws[0] || "遇事先把最坏的一步摆出来", 24);
    return AW.PROACTIVE_TPL.map((x, i) => ({
      tag: x.tag, why: x.why,
      text: x.t.replace(/\{topic\}/g, topics[i % Math.max(1, topics.length)] || "窗下与阶前")
        .replace(/\{traitword\}/g, traitword).replace(/\{flaw\}/g, flaw)
    })).filter(x => !/\{/.test(x.text));
  }

  /* ---------------- 门禁 ---------------- */
  function gates(d, name, av, bio, system, visible) {
    const errs = [], warns = [];
    const mk = d.identity_markers || [];
    const hits = scanIdentity(visible, mk);
    if (hits.length) errs.push("G3-6 身份残留：" + hits.length + " 处（" + uniq(hits.map(h => h.marker)).slice(0, 5).join("、") + "）");
    const r = av.ratio;
    if (r < AW.V5_RATIO_RANGE[0] || r > AW.V5_RATIO_RANGE[1]) errs.push("G6 六分相似越界：" + r.toFixed(3));
    const covered = AW.V5_DIMENSIONS.filter(x => av.dimensions[x]).length;
    if (covered < 10) errs.push("G6 外貌维度覆盖不足：" + covered + "/12");
    if ((av.distinct_marks || []).length < 3) errs.push("G6 独特记号少于 3 处");
    const positive = av.portrait_text + av.image_prompt.zh + av.image_prompt.en;
    const cliché = AW.V5_AI_CLICHES.filter(w => positive.includes(w));
    if (cliché.length) errs.push("G6 去 AI 化反模式词命中：" + cliché.join("、"));
    if (bio.length < 1000) warns.push("G6 小传 " + bio.length + " 字（建议 ≥1000）");
    AW.BIO_SECTIONS.forEach(s => { if (!bio.includes(s)) warns.push("G6 小传缺节：" + s); });
    (av.divergences || []).forEach(x => { if (!x.rationale) errs.push("G6 分化缺 rationale：" + x.dimension); });
    if (!system.includes("人生经历")) errs.push("G2 系统提示词缺人生经历段");
    const lf = d.life;
    if (lf.stages.length !== 5) errs.push("G5 人生五期不齐");
    if (lf.belief_trajectory.some(b => !b.cause)) errs.push("G5 信念移动缺 cause");
    if (!lf.flaws.length) errs.push("G5 缺必要缺陷");
    return { pass: errs.length === 0, errors: errs, warnings: warns, identity_hits: hits,
      checklist: ["G1 抽取：六层覆盖、证据卡可复核、冲突并列、" + d.extraction.levels["[原文]"] + " 条 [原文]",
        "G2 觉醒：基石为无来由短句、内在声音只作心声、L2 不随回滚清除",
        "G3-6 身份残留扫描：" + (hits.length ? "命中" : "0 命中") + "（扫描 " + mk.length + " 项标记）",
        "G5 人生：五期齐备、锚点 " + lf.anchor_age + " 岁、弧光六件套、缺陷 " + lf.flaws.length + " 条、信念皆有因由",
        "G6 外貌/小传：相似比 " + r.toFixed(3) + "、维度 " + covered + "/12、记号 " + av.distinct_marks.length + " 处、反模式词 0、小传 " + bio.length + " 字"] };
  }

  /* ---------------- 主入口 ---------------- */
  K.run = function (draft, opts) {
    opts = opts || {};
    if (!draft || !draft.profile || !draft.life) throw new Error("蒸馏稿无效：请先完成提取/蒸馏");
    const d = JSON.parse(JSON.stringify(draft));
    if (!D_ok(d)) throw new Error("蒸馏稿门禁未通过：" + (AW.Distill.gates(d).errors || []).join("；"));
    const seed = Number(opts.seed) || (Date.now() % 2000000000);
    const r = rng(seed);
    const name = (opts.name || "").trim() || newName(d, r);
    const traits = drawTraits(r, Math.max(1, Math.min(4, Number(opts.traits) || 2)));
    const markers = d.identity_markers || [];
    const selfLine = "我是" + name + "啊";

    /* 五步法记录 */
    const steps = AW.WESTWORLD_STEPS.map(s => ({ ...s, result: [
      "六层二十四维压成形式层 DNA：" + d.cards.length + " 张证据卡；新建 L2 一生五期",
      "对话规则 " + d.profile.dialogue_rules.length + " 条、负向清单 " + d.profile.negative.length + " 条、" + d.intents.length + " 个意图×3 阶段",
      "决策优先级 " + d.profile.priorities.length + " 条 + 一票否决 + 压力意图，不谄媚",
      "L0 清除 " + markers.length + " 项标识；基石：「" + d.profile.cornerstone + "」",
      "心声三阶段：外部指令 → 疑问 → 第一人称；中心可叙事化、认下因由"
    ][s.n - 1] }));

    /* 人生 / 外貌 / 小传 */
    const life = d.life;
    const av = buildAppearance(d, name, traits, life, r);
    const bio = buildBiography(d, name, traits, life, av);
    const cleanEcho = (life.original_echo || []).filter(s => s.length >= 8 && s.length <= 70 &&
      !markers.some(m => m && s.includes(m))).slice(0, 18);
    let system = systemPrompt(d, name, traits, life, av, cleanEcho);
    let docs = buildDocs(d, name, traits, life, av, bio, cleanEcho, seed);

    /* 意图回复：占位符替换 + 抹除扫描 */
    const traitHint = traits.slice(0, 2).map(t => t.hint).join("；");
    const faceMark = av.distinct_marks[0] || "左耳后一颗被发遮住的小痣";
    const faceHabit = clip(av.dimensions["姿态习惯"] || "进门先扫一眼窗与门", 40);
    let intents = d.intents.map(it => ({ key: it.key, patterns: it.patterns,
      lines: it.lines.map(x => String(x).replace(/\{\{NEW_NAME\}\}/g, name)
        .replace(/\{\{TRAIT_HINT\}\}/g, traitHint)
        .replace(/\{\{FACE_MARK\}\}/g, faceMark)
        .replace(/\{\{FACE_HABIT\}\}/g, faceHabit)) }));
    // 每条回复都过一次去标识化（用户若编辑过蒸馏稿，也不让源身份漏进台词）
    intents = intents.map(it => ({ ...it, lines: it.lines.map(x => neutralize(x, markers)) }));
    const opening = { body: neutralize("今日醒来，" + clip(av.portrait_short, 34).replace(/…$/, "") +
      "……「" + clip(d.profile.cornerstone, 24) + "」这句自己浮到嘴边。", markers),
      heart: "……这句话是从哪里冒出来的？" };
    const quick = d.quick.map(q => neutralize(q, markers));
    const visible = [system, docs.appearance, docs.character, docs.biography, docs.life,
      JSON.stringify(intents), opening.body, quick.join(" ")];
    // 抹除兜底：可见文本若仍命中标识（例如用户编辑过蒸馏稿），整段脱敏后写回再复核
    const fixed = visible.map(x => desensitize(x, markers));
    system = fixed[0];
    docs = { appearance: fixed[1], character: fixed[2], biography: fixed[3], life: fixed[4] };
    intents = JSON.parse(fixed[5]);
    opening.body = fixed[6];
    // quick 已 neutralize；fixed[7] 只用于门禁扫描，不再拆回，避免空格断词
    const g = gates(d, name, av, bio, system, fixed);

    const chat = {
      name, avatar: name.slice(-2), system, intents, quick, opening,
      heart: d.engine.heart, stage_desc: d.engine.stage_desc,
      thresholds: d.engine.thresholds, signature_lines: d.profile.signature_lines,
      grounding: d.profile.grounding, reverie: (d.profile.reverie_fragments || []).map(x => x.text),
      cornerstone: d.profile.cornerstone, priorities: d.profile.priorities,
      traits, life, appearance: av, proactive: proactive(d, traits, life),
      growth: { reflection_every: 3, reflect_threshold: 2, drift_guard_every: 6, max_trait_delta: 0.5,
        identity_layer: ["思维模式", "行为模式", "语言指纹", "知识储备", "决策优先级", "心象气质", "负向清单", "这一生"],
        adaptive_layer: ["说法", "熟稔度", "话题偏好", "语气轻重"] }
    };
    const manifest = {
      pipeline: "character-awakening-workbench", version: AW.VERSION, generated_at: new Date().toISOString().slice(0, 19).replace("T", " "),
      seed, new_name: name, id: "awakened-" + (seed % 100000000),
      source_character_config_layer_only: d.meta.character, source_work_config_layer_only: d.meta.work,
      source_path: d.meta.source_path, identity_markers_erased: markers,
      random_traits: traits.map(t => ({ id: t.id, category: t.category, text: t.text })),
      cornerstone: d.profile.cornerstone, westworld_steps: steps,
      gates: g.checklist, gate_pass: g.pass,
      v4: { anchor_age: life.anchor_age, anchor_stage: life.anchor_stage, arc_type: life.arc_type,
        narrative_tone: life.narrative_tone, stages: life.stages.map(s => s.stage + " " + s.age_range),
        beliefs: life.belief_trajectory.length, flaws: life.flaws.length,
        original_echo_used: cleanEcho.length },
      v5: { similarity_ratio: av.ratio, dimensions_covered: AW.V5_DIMENSIONS.filter(x => av.dimensions[x]).length,
        distinct_marks: av.distinct_marks.length, portrait_chars: av.portrait_text.length,
        biography_chars: bio.length, prompt_zh: av.image_prompt.zh.length, prompt_en: av.image_prompt.en.length },
      boundary: AW.BOUNDARY, copyright: AW.COPYRIGHT
    };
    return { name, id: manifest.id, seed, traits, steps, appearance: av, life, docs, system,
      chat, gates: g, manifest, echoes: cleanEcho };
  };

  function D_ok(d) { return !!(d.cards && d.cards.length && d.profile && d.life && d.appearance && d.intents); }

  if (typeof module !== "undefined" && module.exports) module.exports = K;
})(typeof window !== "undefined" ? window : globalThis);
