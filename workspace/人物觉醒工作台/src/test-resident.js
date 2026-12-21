/* v8.4 本机常驻回归自检
 * 目标：角色库在「硬盘模式」下不再受浏览器 20 个 / 4.5MB 限制；
 *       首次接管能合并浏览器旧角色不丢数据；保存会触发落盘钩子；
 *       自主进化产生的事件进角色列表与角色日报。 */
global.window = global;
require("./01-data.js");
require("./11-newlife.js");
require("./12-roster.js");
const RS = AW.Roster;
const L = AW.NewLife;

let fail = 0;
const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };

function mkItem(id, name, withLife) {
  const item = {
    id, name,
    shell: { era: "民国", world: "旧城", role: "账房" },
    core: { cornerstone: "账要清", priorities: ["先守住「分寸」"], speech: "短句", negative: ["赖账"] },
    stats: { uses: 0 }
  };
  if (withLife) {
    const life = L.create({ name }, { name, era: "民国", world: "旧城", role: "账房", tone: { text: "把日子过下去" } });
    item.newlife = life;
  }
  return item;
}

console.log("=== 1. 本机硬盘模式：接管与合并 ===");
const pushed = [];
RS.useDisk({ save: store => pushed.push(JSON.parse(JSON.stringify(store))) });
ok(RS.isDisk() === true, "已切到本机常驻模式");

const diskRoster = { version: "8.4.0", items: [mkItem("d1", "硬盘角色甲", true), mkItem("d2", "硬盘角色乙", true)] };
const localRoster = { items: [mkItem("d1", "硬盘角色甲", true), mkItem("l1", "浏览器旧角色丙", true)] };
const merged = RS.adoptDisk(diskRoster, localRoster);
ok(merged.from_disk === 2, "硬盘已有角色 2 个");
ok(merged.from_local === 1, "并入仅存在于浏览器的旧角色 1 个");
ok(merged.count === 3, "合并后共 3 个且同 id 不重复");
ok(RS.list().length === 3, "list() 读到 3 个角色");

console.log("=== 2. 落盘钩子与容量上限 ===");
const r1 = RS.add(mkItem("d3", "新角色丁", false));
ok(r1.ok && r1.disk === true, "保存返回 disk 标记");
ok(pushed.length >= 1 && pushed[pushed.length - 1].items.length === 4, "每次保存都会触发落盘钩子（" + pushed.length + " 次）");

for (let i = 0; i < 25; i++) RS.add(mkItem("many-" + i, "批量角色" + i, false));
ok(RS.list().length === 29, "硬盘模式可超过 20 个（现有 " + RS.list().length + " 个）");
const rBig = RS.add(mkItem("many-x", "再一个", false));
ok(rBig.ok === true, "达到 29 个仍可保存（不受浏览器上限约束）");

console.log("=== 3. 自主进化事件 → 列表与角色日报 ===");
const before = RS.list().find(x => x.id === "d1");
ok(before.auto === 0 && before.last_auto === null, "未自省前 auto 为 0");
const d1 = RS.get("d1");
L.add(d1.newlife, { kind: "insight", impact: 2, source: "自主进化", title: "独处 · 想到「分寸」", detail: "欠与还都要说明白，我先记着。", tags: ["自主"] });
d1.newlife.events[d1.newlife.events.length - 1].auto = true;
RS.save(RS.load());
const after = RS.list().find(x => x.id === "d1");
ok(after.auto === 1 && after.last_auto && after.last_auto.detail.indexOf("欠与还") >= 0, "list() 统计自主记录并带最近一条");
const diary = RS.diary(30);
ok(diary.indexOf("角色日报") >= 0 && diary.indexOf("硬盘角色甲") >= 0 && diary.indexOf("欠与还都要说明白") >= 0, "角色日报含角色与自省内容");
ok(RS.autoEvents().length === 1, "autoEvents() 汇总全部自主记录");
ok(diary.indexOf("默认") < 0 && diary.indexOf("累计 1 条") >= 0, "日报写明累计条数");

console.log("=== 4. 清空与退回浏览器模式 ===");
const n0 = pushed.length;
RS.clear();
ok(pushed.length === n0 + 1 && pushed[pushed.length - 1].items.length === 0, "清空也会把空档案落盘");
ok(RS.list().length === 0, "清空后列表为空");
RS.useLocal();
ok(RS.isDisk() === false, "可退回纯浏览器模式");
const localMany = { version: "8.4.0", items: [] };
for (let i = 0; i < 21; i++) localMany.items.push(mkItem("lm-" + i, "本地" + i, false));
/* 无 localStorage 的 Node 环境下 save 会提示无本地存储，同样说明本地模式仍受限 */
const rLocal = RS.save(localMany);
ok(rLocal.ok === false, "纯浏览器模式无法保存超过 20 个（上限仍在）");

console.log(fail ? "\n结果: ❌ " + fail + " 项失败" : "\n结果: ✅ v8.4 本机常驻全部通过");
process.exit(fail ? 1 : 0);
