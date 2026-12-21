// 启动端自检：验证编码/换行/委托结构，并用真实 cmd 跑 dry-run。
// 用法：先在控制台 python 生成启动端.py，再 node test-launcher.js
const fs = require('fs');
const cp = require('child_process');
const path = require('path');

const ROOT = "C:\\Users\\Admin\\WorkBuddy\\2026-12-18-22-03-41\\人物觉醒工作台";
const PROJ_BAT = path.join(ROOT, "启动工作台.bat");
const DESK_BAT = "F:\\Users\\Admin\\Desktop\\人物觉醒工作台 v8.5.bat";
const FIX_BAT = "F:\\Users\\Admin\\Desktop\\人物觉醒工作台 一键修复.bat";
const DRYRUN = path.join(ROOT, "data", "_launcher_dryrun.bat");

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  console.log((cond ? "  ✓ " : "  ✗ ") + name + (extra ? " — " + extra : ""));
  cond ? pass++ : fail++;
}

function checkEncoding(file) {
  const raw = fs.readFileSync(file);
  ok(path.basename(file) + " 存在且非空", raw.length > 100, raw.length + " bytes");
  ok(path.basename(file) + " 无 UTF-8 BOM", !raw.slice(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])));
  const bare = raw.toString('binary').replace(/\r\n/g, '').indexOf('\n') >= 0;
  ok(path.basename(file) + " 全 CRLF 换行（无裸 LF）", !bare);
  return raw.toString('utf8');
}

console.log("=== 1. 编码与换行 ===");
[PROJ_BAT, DESK_BAT, FIX_BAT, DRYRUN].forEach(checkEncoding);

console.log("\n=== 2. 桌面端委托结构（逻辑单一来源）===");
const desk = fs.readFileSync(DESK_BAT, 'utf8');
ok("桌面端指向项目目录", /set "PROJ=/.test(desk));
ok("桌面端调用项目启动端", /call "%PROJ%\\启动工作台\.bat"/.test(desk));
ok("桌面端不含重复的 Python/守护逻辑", !/py -3|:loop|goto loop/.test(desk));
const fix = fs.readFileSync(FIX_BAT, 'utf8');
ok("一键修复端指向项目目录", /set "PROJ=/.test(fix));
ok("一键修复端调用 --selfheal 独立模式", /网络桥接\.py --selfheal/.test(fix));
const proj = fs.readFileSync(PROJ_BAT, 'utf8');
ok("项目端含 8791 端口检测", /:8791 .*LISTENING/.test(proj));
ok("项目端含 Python 定位", /where python/.test(proj) && /py -3/.test(proj));
ok("项目端含健康检查后再开浏览器", /api\/health/.test(proj) && /Start-Process/.test(proj));
ok("项目端含异常退出自动重拉", /:loop/.test(proj) && /goto loop/.test(proj));

console.log("\n=== 3. 真实 cmd 解析 dry-run（验证中文路径与编码）===");
const r = cp.spawnSync("cmd.exe", ["/c", DRYRUN], { encoding: "utf8", windowsHide: true, timeout: 15000 });
const out = (r.stdout || "").replace(/\r/g, "").trim();
ok("cmd 退出码为 0", r.status === 0, "status=" + r.status);
ok("cd 到中文项目目录成功", out.indexOf("RESULT=CDOK") >= 0);
ok("找到 网络桥接.py", out.indexOf("FILE=OK") >= 0);
ok("找到 启动工作台.bat", out.indexOf("LAUNCHER=OK") >= 0);
ok("找到 人物觉醒工作台.html", out.indexOf("HTML=OK") >= 0);

console.log("\n结果: " + (fail === 0 ? "✅ 启动端自检全部通过" : "❌ " + fail + " 项失败") + "（" + pass + "/" + (pass + fail) + "）");
process.exit(fail === 0 ? 0 : 1);
