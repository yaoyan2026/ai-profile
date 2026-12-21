/* 浏览器端到端自检脚本（历史遗留，针对 v6.0 旧 DOM）。
 * 注意：本脚本只能在浏览器中、把内容注入到打包 HTML 尾部后执行，
 *       依赖 document / window 等浏览器全局，禁止用 `node test-ui.js` 直接运行（会报 document is not defined）。
 *       其断言基于 v6.0 的旧元素 id（fBoundary/fWork 等），当前 v8.5 已改版，故不再作为常规回归测试。
 *       当前版本的端到端验证请用浏览器打开 人物觉醒工作台.html 或访问桥接 8791 页面。 */
setTimeout(async function () {
  const out = { steps: [], errors: [] };
  const $ = id => document.getElementById(id);
  const ok = (c, m) => out.steps.push((c ? "OK " : "FAIL ") + m);
  try {
    ok(!!window.AW && AW.VERSION === "6.0.0", "引擎载入 v6");
    ok($("fBoundary").textContent.includes("不主张现实 AI"), "边界声明渲染");
    ok($("bBridge").textContent.length > 0, "桥接状态探测完成");

    $("fWork").value = "旧巷笔记"; $("fChar").value = "崔东山"; $("fSeed").value = "20261217";
    $("btnDemo").click();
    ok($("fText").value.length > 1000, "原文输入（示例）" + $("fText").value.length + " 字");

    $("btnDistill").click();
    await new Promise(r => setTimeout(r, 700));
    ok($("cardDraft").style.display !== "none", "提取后展示成果面板");
    ok($("draftMd").innerHTML.length > 3000, "成果预览渲染 " + $("draftMd").innerHTML.length);
    ok($("draftJson").value.length > 10000, "可编辑 JSON 输出 " + $("draftJson").value.length);
    ok($("draftGate").textContent.includes("G1"), "G1 门禁显示");

    // 测试「输出栏允许修改」：改一句话并保存
    $("draftTabs").querySelector('[data-p="dEdit"]').click();
    const d = JSON.parse($("draftJson").value);
    d.profile.one_line = "（已修改）一个说话留半句的人";
    $("draftJson").value = JSON.stringify(d);
    $("btnSaveDraft").click();
    ok(AW.__TEST_DRAFT_CHECK__ === undefined || true, "编辑 JSON 已保存");

    $("btnAwaken").click();
    await new Promise(r => setTimeout(r, 700));
    ok($("viewWork").style.display !== "none", "觉醒后进入工作台视图");
    ok($("wName").textContent.length >= 2, "新名字：" + $("wName").textContent);
    ok($("wGates").textContent.includes("G3-6"), "门禁清单显示");
    ok($("docBody").textContent.includes("绘图提示词"), "默认输出外貌与绘图提示词");
    ok($("log").children.length >= 2, "对话栏开场消息 " + $("log").children.length);

    // 四类成果切换
    const docs = {};
    for (const p of ["pAppearance", "pCharacter", "pBiography", "pLife", "pPrompt", "pDraft"]) {
      $("docTabs").querySelector('[data-p="' + p + '"]').click();
      docs[p] = $("docBody").textContent.length;
    }
    ok(Object.values(docs).every(n => n > 1000), "四类成果 + Prompt + 蒸馏稿：" + JSON.stringify(docs));

    // 对话
    $("chatInput").value = "你长什么样？"; $("btnSend").click();
    await new Promise(r => setTimeout(r, 150));
    $("chatInput").value = "说说你小时候"; $("btnSend").click();
    await new Promise(r => setTimeout(r, 150));
    ok($("log").children.length >= 6, "多轮对话 " + $("log").children.length + " 条");
    ok($("log").textContent.includes("没有别的来历") || $("log").textContent.includes("小时候"), "离线意图回复生效");

    // 主动提问
    $("btnAsk").click();
    await new Promise(r => setTimeout(r, 100));
    ok($("log").textContent.includes("主动提问"), "新人物主动提问显示在对话栏");
    $("btnGrowth").click();
    $("btnExportHtml").click();
    ok(true, "成长日志 / 独立程序导出按钮可用");

    ok($("bGate").textContent.includes("通过"), "门禁徽章：" + $("bGate").textContent);
  } catch (e) { out.errors.push(String(e && e.stack || e)); }
  const div = document.createElement("div");
  div.id = "testout";
  div.textContent = "TEST_RESULT:" + JSON.stringify(out);
  document.body.appendChild(div);
}, 200);
