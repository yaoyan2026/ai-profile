/* ============================================================
 * 人物觉醒工作台 v6.5 · 07 全新人物成果生成器
 * 只在「暂时完成对话」之后调用：把【觉醒成果】+【知识库】
 * +【50 轮自我训练成果】+【对话结果】合成为最后的全新人物成果，
 * 纯本地确定性合成，不发网络请求，因此不会带来任何卡顿或超时风险。
 * v6.5：新增七段式写实外貌与绘图提示词 F.portrait()，供成果页与出图共用。
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const F = AW.Final = {};
  F.VERSION = "8.0.0";

  const clip = (s, n) => { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
  const arr = x => Array.isArray(x) ? x : [];
  const zh = s => (String(s || "").match(/[\u4e00-\u9fa5]/g) || []).length;

  /* 代表性训练对白：优先覆盖不同情境 tag，再按长度与中文密度补齐 */
  function representative(corpus, n) {
    const out = [], seenTag = new Set(), seenA = new Set();
    const list = arr(corpus).filter(x => x && x.q && x.a);
    for (const x of list) {
      const tag = x.tag || "未分类";
      if (seenTag.has(tag) || seenA.has(x.a)) continue;
      seenTag.add(tag); seenA.add(x.a); out.push(x);
      if (out.length >= n) return out;
    }
    const rest = list.slice().sort((a, b) => zh(b.a) - zh(a.a));
    for (const x of rest) {
      if (seenA.has(x.a)) continue;
      seenA.add(x.a); out.push(x);
      if (out.length >= n) break;
    }
    return out;
  }

  function learnedLines(d) {
    const L = arr(d && d.learned);
    if (!L.length) return ["（这段对话里尚未认下新的偏好；成长状态机只认有因由、有佐证的说法）"];
    return L.map(x => "- 第 " + (x.turn || 0) + " 轮认下「" + clip(x.topic, 12) + "」：" + clip(x.text, 60) +
      "（重要度 " + (x.importance || 1) + "）");
  }

  function transcript(d, name, n) {
    const msgs = arr(d && d.messages).slice(-(n || 10));
    if (!msgs.length) return "（尚无对话记录）";
    return msgs.map(m => (m.who === "me" ? "我" : name) + "：" + clip(m.body, 90)).join("\n");
  }

  function commitLines(d) {
    const cs = arr(d && d.change_log).filter(x => x && x.action === "COMMIT").slice(-8);
    if (!cs.length) return "（本段对话没有触发 COMMIT：认下偏好需要明确表态或同类话题重复出现）";
    return cs.map(x => "- 第 " + x.turn + " 轮 · 「" + arr(x.topics).join("、") + "」：" + clip(x.reason, 80)).join("\n");
  }

  function situationTags(corpus) {
    const tags = [];
    arr(corpus).forEach(x => { const t = x.tag || "未分类"; if (tags.indexOf(t) < 0) tags.push(t); });
    return tags;
  }

  /* 训练与对话的「结业校准段」：同时用于成果 Prompt 与运行时对话 System */
  F.calibration = function (training, dialogue, opts) {
    opts = opts || {};
    const corpus = arr(training && training.corpus);
    const meta = (training && training.meta) || {};
    const d = dialogue || {};
    const rep = representative(corpus, opts.samples || 8);
    const L = [];
    L.push("【结业校准 · 由自我训练与这段对话共同沉淀】");
    L.push("你已经完成意识觉醒，并做过 " + (meta.rounds || 0) + " 轮自我训练" +
      (meta.model ? "（本地模型 " + meta.model + "）" : "") + "，积下 " + corpus.length + " 组本人说法；" +
      "又与人对话 " + (d.turn || 0) + " 轮。下面是一个成熟的人继续说话，不是第一次睁眼，也不是在背设定。");
    if (rep.length) {
      L.push("");
      L.push("【自我训练里你说过的话 · 口吻校准】照这个语气与分寸说话，不要照抄、不要当成新设定：");
      rep.forEach(x => L.push("问：" + clip(x.q, 40) + "\n答：" + clip(x.a, 80) + (x.tag ? "　〔" + x.tag + "〕" : "")));
    }
    if (arr(d.learned).length) {
      L.push("");
      L.push("【对话里认下的偏好】这些是你自己认下、往后不必对方再提一遍的：");
      arr(d.learned).forEach(x => L.push("- 「" + clip(x.topic, 12) + "」：" + clip(x.text, 60) + "（第 " + (x.turn || 0) + " 轮）"));
    }
    if (opts.kb && opts.kb.docs) {
      L.push("");
      L.push("【随身的知识库 · 读来的见识】你手边读过 " + opts.kb.docs + " 份资料、约 " + (opts.kb.chars || 0) +
        " 字。被问到相关见识时可化用一处，用自己的口气；不报书名、不背诵原文，也不把资料里的故事说成自己亲历的。" +
        "这一生不因读过什么而改写。");
    }
    L.push("");
    L.push("【说话硬约束】用第一人称「我」当面说话，像真人闲谈；不复述、不引用上面的设定文字，" +
      "不写旁白、舞台说明、小标题，不替对方说话，不解释这些规则，不用现代书面腔与客服腔；" +
      "一次只说一两句到四五句，简短有余地，可带半截话或小动作。被问到才答，答里可有一处具体的旧物、动作或气味，但不解释它的含义。");
    return L.join("\n");
  };

  /* 成果依据报告：右侧卡片 + 「成果依据」页签 */
  F.evidence = function (res, training, dialogue, kb) {
    const d = dialogue || {}, meta = (training && training.meta) || {}, corpus = arr(training && training.corpus);
    const kbs = kb || d.kb || (meta.kb) || null;
    const tags = situationTags(corpus);
    const L = [];
    L.push("# 成果依据 · " + (res.name || "") + "");
    L.push("");
    L.push("> 本成果只在点击「暂时完成对话」之后生成，由三段材料共同定稿：意识觉醒的人格底座、" +
      "自我训练的语料成果、与你的真实对话结果。任一环节缺席都会在下面如实标注。");
    L.push("");
    L.push("| 环节 | 结果 | 是否进入成果 |");
    L.push("| --- | --- | --- |");
    L.push("| ④ 意识觉醒 | " + (res.name || "") + " · seed " + (res.seed || "") +
      " · 六分相似 " + ((res.appearance || {}).ratio != null ? Number(res.appearance.ratio).toFixed(3) : "—") + " | 是（人格底座） |");
    L.push("| ⑤ 知识库 | " + (kbs ? kbs.docs + " 份资料 · " + kbs.chunks + " 段 · 约 " + kbs.chars + " 字 · 训练引用 " +
      (kbs.trainRefs || 0) + " 次 · 对话引用 " + (kbs.chatRefs || 0) + " 次" : "未投喂") + " | " +
      (kbs && kbs.docs ? "是（见识层）" : "否（未提供）") + " |");
    L.push("| ⑥ 自我训练 | " + (meta.rounds || 0) + " 轮 · " + corpus.length + " 组对白 · 模型 " +
      (meta.model || "—") + " · 覆盖 " + tags.length + " 类情境 | " + (corpus.length ? "是" : "否（语料为空）") + " |");
    L.push("| ⑦ 对话 | " + (d.turn || 0) + " 轮 · 引擎 " + (d.engineKind || "offline") +
      " · 认下偏好 " + arr(d.learned).length + " 条 · COMMIT " + (d.commits || 0) + " 次 | " +
      (d.turn ? "是" : "否（尚无对话）") + " |");
    L.push("");
    L.push("## 一、自我训练沉淀的说法");
    L.push("");
    if (tags.length) L.push("覆盖情境：" + tags.map(t => "「" + t + "」").join("、"));
    L.push("");
    if (corpus.length) representative(corpus, 12).forEach((x, i) =>
      L.push((i + 1) + ". 问：" + clip(x.q, 40) + "　→　答：" + clip(x.a, 90) + (x.tag ? "　〔" + x.tag + "〕" : "")));
    else L.push("（本轮训练未取到合格语料；成果仅按觉醒底座与对话结果定稿）");
    L.push("");
    L.push("## 二、对话里认下的偏好（成长状态机）");
    L.push("");
    learnedLines(d).forEach(x => L.push(x));
    L.push("");
    L.push("## 三、COMMIT 变更与因由");
    L.push("");
    L.push(commitLines(d));
    L.push("");
    L.push("## 四、对话摘录（最近 10 条）");
    L.push("");
    L.push("```"); L.push(transcript(d, res.name, 10)); L.push("```");
    L.push("");
    L.push("## 五、知识库调取记录");
    L.push("");
    if (kbs && kbs.docs) {
      arr(kbs.list).forEach(x => L.push("- 《" + x.title + "》：" + x.chars + " 字 · 切成 " + x.chunks + " 段"));
      L.push("");
      L.push("训练中按情境注入 " + (kbs.trainRefs || 0) + " 次、对话中按提问注入 " + (kbs.chatRefs || 0) +
        " 次。资料只作「读来的见识」层：可化用说法与见识，不报书名、不照抄、不冒充亲历，也不改写人生五期。");
    } else L.push("（本次未投喂知识库；成果仅按觉醒底座、训练与对话定稿）");
    L.push("");
    L.push("## 六、定稿口径");
    L.push("");
    L.push("- 身份层、人格锚、形式层 DNA 与这一生不因训练、对话或知识库改写；只增「说法」层、见识层与有因由的会话经验。");
    L.push("- 训练语料是口吻校准样本，不是新设定；对话里认下的偏好需明确表态或重复佐证才计入。");
    L.push("- 全文只在本机合成，不上传、不写入浏览器存储；API Key 仅存内存。");
    return L.join("\n");
  };

  /* ============================================================
   * v6.5 · 写实外貌与绘图提示词（七段结构）
   * 角色定位 → 整体轮廓 → 3-5 个身份锚点 → 外部记忆点
   * → 皮肤状态 → 克制瑕疵 → 光影风格
   * 全部从觉醒时的十二维、独特记号、人生五期与性情取值，
   * 强调真实肌理与颗粒质感，不美化、不对称、不 CG。
   * ============================================================ */
  F.portrait = function (res) {
    res = res || {};
    const av = res.appearance || {}, dims = av.dimensions || {}, marks = arr(av.distinct_marks);
    const life = res.life || {}, traits = arr(res.traits), chat = res.chat || {};
    const name = res.name || "此人", age = life.anchor_age || 27;
    const d = (k, n) => clip(dims[k] || "", n || 90);
    const pt = String(av.portrait_text || "");
    const mObj = pt.match(/([^，。；\n]{2,8})被一根旧绳系在腰侧/);
    const O = mObj ? mObj[1] : "那件随身旧物";
    const one = clip(chat.cornerstone || (traits[0] || {}).text || "说话留半句", 40);
    const tone = clip(life.narrative_tone || "沉静", 20);
    const stage = clip(life.anchor_stage || "中年以前", 20);
    const ep = clip((arr(life.nuclear_episodes)[0] || {}).text || "", 46);

    /* 3–5 个身份锚点：每一处都追得到这一生里的某一日 */
    const anchorList = marks.slice(0, 4).map((m, i) => ({
      text: clip(m, 60),
      why: (arr(av.divergences)[i] || {}).rationale || (ep ? "追到「" + ep + "」那一日" : "追到这一生里的某一日")
    }));
    while (anchorList.length < 3) anchorList.push({ text: d("手", 40) || "指腹有薄茧", why: "日常里磨出来的，不是装饰" });

    const S7 = [];
    S7.push({
      k: "一、角色定位",
      v: name + "，" + age + " 岁上下的东方男子，处在「" + stage + "」这一段，叙事口吻偏" + tone +
        "。不是被美化过的主角，是会把话咽回去、把" + O + "带在身边的那种人；一句立身的话是「" + one +
        "」。画像要拍出一个有这一生的人，而不是一张好看的脸。"
    });
    S7.push({
      k: "二、整体轮廓",
      v: d("体态身形", 100) + "；肩线收得利落，站姿不挺不塌，重心略偏。" + d("脸型骨相", 80) +
        "，左右不完全对称，下颌线一侧略高。" + d("眉眼", 70) + "；" + d("发", 60) +
        "，一缕垂在鬓边，抬手拨回去的动作很熟。中焦半身偏全身，比例按真人来，不拉长、不收窄。"
    });
    S7.push({
      k: "三、身份锚点（3–5 处，可追溯）",
      v: anchorList.map((a, i) => (i + 1) + ". **" + a.text + "** —— " + clip(a.why, 60) + "。").join("\n") +
        "\n这些不是装饰性符号，摆在哪一处、为什么在那儿，都说得出来。"
    });
    S7.push({
      k: "四、外部记忆点",
      v: "旁人第一眼多半记不住五官，只记得三件事：视线略偏、像刚把一句话咽回去；" +
        "听到要紧处会把" + O + "转半圈，随即自己先收住；落座总挑看得见来路的那一侧。" +
        d("姿态习惯", 60) + "。" + clip(String((chat.signature_lines || [])[0] || ""), 30) +
        (chat.signature_lines && chat.signature_lines.length ? " 是他常挂嘴边的半句话。" : "")
    });
    S7.push({
      k: "五、皮肤状态（真实肌理 / 颗粒质感）",
      v: d("肤质色泽", 90) + "。日晒与衣领遮挡造成色差：颧骨、鼻梁与手背深一档，领口以下浅一档，边界不整齐。" +
        "毛孔、细纹与干燥起皮都看得见，不做磨皮、不做柔光；" + d("手", 70) +
        "，指腹与虎口有薄茧，指节略粗。颗粒来自真实胶片的银盐噪点，颗粒落在暗部与过渡面，不覆盖五官。"
    });
    S7.push({
      k: "六、克制瑕疵",
      v: "只留几处、不堆砌：" + marks.slice(0, 3).map(m => clip(m, 34)).join("；") +
        "；" + d("衣着", 44) + "，领口洗到发白、有折痕与一处缝补。" +
        "眉尾稀疏、鼻梁一道旧痕、第二颗扣子换过颜色与别处不同——都不补齐、不修饰，也不要对称。" +
        "眼神不炯炯，嘴唇不点光，避免一切「精修感」。"
    });
    S7.push({
      k: "七、光影风格",
      v: "侧后方窗格进来的自然光，低饱和暖灰与旧青为主，光比小、不补反光板；" +
        "纪实肖像拍法，约 85mm 中焦，浅景深只压背景不磨皮肤。" +
        "真实胶片颗粒、轻微色偏与暗角，画面留白，神情克制、不笑，视线略偏。" +
        "明确排除 CG、3D 渲染、动漫、古装华丽与棚拍糖水光。"
    });

    const zh = [
      "写实纪实肖像，真实肌理与颗粒质感，" + name + "，" + age + " 岁上下的东方男子，" + tone + "、不笑、视线略偏。",
      d("体态身形", 60) + "，" + d("脸型骨相", 44) + "，左右略不对称，" + d("眉眼", 36) + "，" + d("发", 30) + "。",
      d("肤质色泽", 44) + "，日晒色差、毛孔细纹与干燥起皮清晰可见，不磨皮；" + d("手", 36) + "，薄茧与略粗指节。",
      "身份锚点：" + anchorList.map(a => a.text).join("；") + "。",
      "外部记忆点：" + O + "系在腰侧，听人说话时把它转半圈；落座挑看得见门的一侧；" + d("姿态习惯", 36) + "。",
      "克制瑕疵：眉尾稀疏、鼻梁旧痕、领口洗白与折痕、换过的第二颗扣子，" + d("衣着", 30) + "，不补齐不对称。",
      "光影：侧后方窗格自然光，低饱和暖灰与旧青，真实胶片颗粒落在暗部，85mm 中焦半身偏全身，画面留白，",
      "回避精致五官、完美对称、无瑕皮肤、炯炯有神、8k、大师级、电影级、CG、3D 渲染、动漫与华丽古装。",
      "photorealistic documentary portrait, visible skin texture, real film grain, lived-in asymmetric face, no retouching."
    ].join("");

    const en = String((av.image_prompt || {}).en || "A quiet East Asian man, lived-in asymmetric face, natural side light, documentary portrait.").trim() +
      " Photorealistic documentary portrait, visible skin texture and pores, uneven sun-darkened tone, fine lines and dry lips, " +
      "real film grain in the shadows, no retouching or airbrushing, 85mm lens, low-saturation warm gray and aged teal, " +
      "restrained expression, gaze slightly averted, asymmetric and lived-in, no glamour.";

    /* v6.6：四类负向词（附件 6.4 风格/画面/特效/内容），精准不堆砌 */
    const negGroups = {
      "风格负向": "airbrushed skin, plastic skin, beauty filter, CGI, 3d render, anime, low-res cartoon, 精修磨皮, 塑料皮肤, 动漫",
      "画面负向": "overexposed, fluorescent color, pure white background, large pure red/gold, high saturation, lens distortion, deformed body, extra person, 过曝, 荧光色, 多余角色",
      "特效负向": "glowing eyes, starry eyes, pupil effect, iris glow, strong light beam, over-flash, particle noise, 发光眼, 星河眼, 强光束, 爆闪",
      "内容负向": "blood, gore, dismemberment, low-brow expression, text subtitle, watermark, 血腥, 断肢, 文字字幕, 水印"
    };
    const negative = String((av.image_prompt || {}).negative || "").trim() +
      ", " + Object.values(negGroups).join(", ");

    const params = "建议：比例 3:4（竖向半身偏全身）；写实系模型；采样 28–34 步；CFG 5.5–7；固定 seed 以复现；" +
      "负面词按四类全量启用（风格/画面/特效/内容）；中文提示词与 English prompt 二选一投喂，勿混投。" +
      "提示词语法顺序：主体身份 → 不可变锚点 → 服饰与配色 → 姿态表情 → 环境构图 → 风格基底 → 画质词 → 负向词。" +
      "设定图只用持续性状态（垂落/静止/端坐），禁瞬时强动态词（飞舞/喷涌/流转）；视频分镜每镜单一动作。" +
      "本地 SD 出图时，本页「人物图片」卡片会先用本地大模型把中文提示词译成英文再生成，效果更好。";

    const L = [];
    L.push("# " + name + " · 写实外貌与绘图提示词（结业定稿）", "");
    L.push("> 结构：角色定位 → 整体轮廓 → 身份锚点（3–5 处）→ 外部记忆点 → 皮肤状态 → 克制瑕疵 → 光影风格。", "");
    L.push("> 真实肌理、颗粒质感优先；所有记号可追溯到这一生，不美化、不对称、不 CG。", "");
    S7.forEach(s => { L.push("## " + s.k, "", s.v, ""); });
    L.push("## 八、中文绘图提示词（可直接投喂）", "", "```text", zh, "```", "");
    L.push("## 九、English prompt", "", "```text", en, "```", "");
    L.push("## 十、负面提示词（四类）", "", "| 类别 | 负向词 |", "| --- | --- |");
    Object.keys(negGroups).forEach(k => L.push("| " + k + " | " + negGroups[k] + " |"));
    L.push("", "```text", negative, "```", "");
    L.push("## 十一、参数建议", "", params, "");
    L.push("## 十二、提示词语法顺序（附件模板法）", "",
      "主体身份 → 不可变锚点 → 服饰与配色 → 道具/纹样 → 姿态表情 → 环境/构图 → 风格基底 → 画质词 → 负向词。", "",
      "> 动静分离：设定图/三视图只用垂落、静止、端坐、凝视等持续性状态，禁开启、喷涌、飞舞、流转、闪烁等瞬时强动态词；视频分镜每镜只写一个主动作。", "");
    L.push("## 十三、觉醒定稿的十二维锚点（不改写）", "", "| 维度 | 描述 | 归属 |", "| --- | --- | --- |");
    const DIM = ["脸型骨相", "眉眼", "鼻唇齿", "肤质色泽", "发", "体态身形", "手", "衣着", "气息与声音", "姿态习惯"];
    DIM.forEach(k => {
      if (!dims[k]) return;
      const a = arr(av.anchors).find(x => x.dimension === k), v = arr(av.divergences).find(x => x.dimension === k);
      L.push("| " + k + " | " + String(dims[k]).replace(/\|/g, "／") + " | " + (a ? "原著锚点" : v ? "有据分化" : "—") + " |");
    });
    L.push("", "> 六分相似 " + (av.ratio != null ? Number(av.ratio).toFixed(3) : "—") +
      "；seed=" + (res.seed || "") + "。形貌在觉醒时定稿，训练、对话与知识库都不改写这一层。", "", "> " + (AW.COPYRIGHT || ""));
    return { text: L.join("\n"), zh, en, negative, params, sections: S7 };
  };

  /* 各页签成果：在原觉醒文档基础上追加「结业」章节 */
  function withHeader(title, res, body, note) {
    return "# " + title + " · " + (res.name || "") + "\n\n" +
      "> 由意识觉醒 → 自我训练 → 对话共同定稿（seed " + (res.seed || "") + "）。" + (note || "") + "\n\n" +
      String(body || "").trim() + "\n";
  }

  F.build = function (res, training, dialogue, draft, kb) {
    res = res || {}; training = training || {}; dialogue = dialogue || {};
    const docs = res.docs || {}, corpus = arr(training.corpus), d = dialogue;
    const meta = training.meta || {};
    const kbs = kb || d.kb || meta.kb || null;
    const ev = F.evidence(res, training, d, kbs);
    const cal = F.calibration(training, d, { samples: 8, kb: kbs });
    const rep = representative(corpus, 8);
    const spec = F.portrait(res);

    /* 结业章节（各页签共用素材） */
    const trainedBlock = [
      "## 结业 · 自我训练之后稳定下来的说法",
      "",
      "经过 " + (meta.rounds || 0) + " 轮自我训练，积下 " + corpus.length + " 组本人对白，" +
        "覆盖 " + situationTags(corpus).length + " 类情境。这些不是新设定，只是这个人的话越说越像自己：",
      ""
    ];
    if (rep.length) rep.forEach((x, i) => trainedBlock.push((i + 1) + ". 「" + clip(x.q, 40) + "」→「" + clip(x.a, 90) + "」" + (x.tag ? "　〔" + x.tag + "〕" : "")));
    else trainedBlock.push("（本次训练未取到合格语料，此处不虚构说法）");

    const dialogueBlock = [
      "## 结业 · 这段对话留下的痕迹",
      "",
      "与来人对话 " + (d.turn || 0) + " 轮，应答引擎为 " + (d.engineKind || "offline") +
        "，成长状态机 COMMIT " + (d.commits || 0) + " 次、人格锚重摆 " + (d.drift_guards || 0) + " 次。",
      "",
      "认下的偏好：", ""
    ];
    learnedLines(d).forEach(x => dialogueBlock.push(x));
    dialogueBlock.push("", "最近几轮对答（摘录）：", "", "```", transcript(d, res.name, 6), "```");

    /* 知识库沉淀：只作「读来的见识」层，明确不属于这一生 */
    const kbBlock = (kbs && kbs.docs) ? [
      "## 结业 · 读过的书（见识层，不属于这一生）", "",
      "手边有过 " + kbs.docs + " 份资料：" + arr(kbs.list).map(x => "《" + x.title + "》").join("、") +
        "，切作 " + kbs.chunks + " 段、约 " + (kbs.chars || 0) + " 字。",
      "自我训练里按情境调取 " + (kbs.trainRefs || 0) + " 次，对话里按提问调取 " + (kbs.chatRefs || 0) +
        " 次；只化用其中的见识与说法，不报书名、不照抄，也不把书里的故事说成亲历。",
      "", "这一层让谈吐更有来处，但骨血、形貌与人生五期都不因读过什么而改写。"
    ] : [];

    const tail = trainedBlock.concat([""]).concat(dialogueBlock)
      .concat(kbBlock.length ? [""].concat(kbBlock) : []).join("\n");

    /* ① 外貌：v6.5 七段式写实定稿 + 结业口径 */
    const appearance = spec.text + "\n---\n\n## 结业口径\n\n" +
      "形貌、六分相似比例与十二维锚点在觉醒时定稿；自我训练、对话与知识库只增「说法」层、见识层与会话经验，不改写外貌。" +
      (kbBlock.length ? "\n\n读过的资料不进入形貌描述——画像里每一处记号都要追得到这一生，而不是追到某本书。" : "") + "\n";

    /* ② 性格特点：追加训练说法与对话偏好 */
    const character = withHeader("性格特点", res, docs.character,
      "训练中的说法与对话中认下的偏好一并计入「性情如何落到话上」。") + "\n---\n\n" + tail + "\n";

    /* ③ 人物小传：追加结业记 */
    const bioTail = [
      "## 结业记 · 训练与对话之后",
      "",
      "后来有一段日子，他把该说的话在心里过了许多遍。" + (meta.rounds || 0) + " 轮自我训练里，" +
        "他遇上 " + situationTags(corpus).length + " 类情境，把 " + corpus.length + " 组对白说成了自己的口气；" +
        "说的仍是从前那些分寸，只是更不必先想一想。",
      ""
    ];
    rep.slice(0, 3).forEach(x => bioTail.push("有人问「" + clip(x.q, 36) + "」，他答「" + clip(x.a, 80) + "」。"));
    if (rep.length > 3) bioTail.push("诸如此类，都不必解释，句尾照旧往下沉。");
    bioTail.push("");
    bioTail.push("再往后，有人来同他说话，一来一往 " + (d.turn || 0) + " 轮。" +
      (arr(d.learned).length
        ? "他把「" + arr(d.learned).map(x => clip(x.topic, 10)).join("」「") + "」认了下来，往后遇上同类话题，换个讲法就是，不必对方再提一遍。"
        : "他没有轻易认下什么新说法——认下得有因由，或同类话题再说一回。"));
    bioTail.push("");
    if (kbs && kbs.docs) {
      bioTail.push("再往后手边多了 " + kbs.docs + " 份读本，翻过约 " + (kbs.chars || 0) + " 字。" +
        "里头的见识偶尔顺着话头带出来一句，从不报书名，也不把别人的故事挪成自己的日子——" +
        "读来的东西只落在说法上，落不进骨血里。");
      bioTail.push("");
    }
    bioTail.push("这一生没有因这些对话改写，骨血还是那副骨血；只是话更贴自己了，" +
      "像一个已经成年的人，往后的日子还能继续长。");
    const biography = withHeader("人物小传", res, docs.biography,
      "末章「结业记」由自我训练与本次对话结果写成，不新增原著事实。") + "\n---\n\n" + bioTail.join("\n") + "\n";

    /* ④ 人生经历：不新增事实，只标注会话经验层 */
    const life = withHeader("人生经历", res, docs.life,
      "五期经历与弧光为觉醒时定稿，不因训练或对话新增亲历。") +
      "\n---\n\n## 结业 · 会话经验层（不属于人生经历）\n\n" +
      "以下只是本次对话里认下的说法，记在适应层，不写进这一生：\n\n" +
      learnedLines(d).join("\n") + "\n";

    /* ⑤ 人格 System Prompt：觉醒 Prompt + 结业校准段 */
    const prompt = String(res.system || (res.chat && res.chat.system) || "").trim() + "\n\n" + cal + "\n";

    /* v6.6：六类视觉元素提取表（附件模板法），由蒸馏稿 + 觉醒结果派生 */
    let elementsDoc = "（元素提取引擎未加载）";
    let elementsData = null;
    try {
      if (AW.Elements && AW.Elements.build) {
        elementsData = AW.Elements.build(draft, res, null, { base: "realistic" });
        elementsDoc = elementsData.text;
      }
    } catch (e) { elementsDoc = "元素提取失败：" + (e && e.message || e); }

    return {
      docs: {
        appearance, character, biography, life, prompt,
        elements: elementsDoc,
        evidence: ev,
        draft: draft == null ? "" : (typeof draft === "string" ? draft : JSON.stringify(draft, null, 2))
      },
      elements: elementsData,
      evidence: ev,
      calibration: cal,
      system: prompt,
      portrait: spec,
      kb: kbs,
      meta: {
        name: res.name, seed: res.seed,
        train_rounds: meta.rounds || 0, train_corpus: corpus.length,
        train_model: meta.model || "", train_seconds: meta.seconds || 0,
        dialogue_turns: d.turn || 0, dialogue_engine: d.engineKind || "offline",
        learned: arr(d.learned).length, commits: d.commits || 0,
        kb_docs: kbs ? kbs.docs : 0, kb_chunks: kbs ? kbs.chunks : 0,
        kb_train_refs: kbs ? (kbs.trainRefs || 0) : 0, kb_chat_refs: kbs ? (kbs.chatRefs || 0) : 0,
        generated_at: new Date().toISOString().slice(0, 19)
      }
    };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = F;
})(typeof window !== "undefined" ? window : globalThis);
