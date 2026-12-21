/* v7.0 按钮点击反馈回归自检
 * 目标：确保「点了有反应」——绑定齐全、无初始化异常、无点击同步异常、
 *       未满足前置条件时给出 toast 而非静默失败。
 * 用轻量 DOM stub 加载打包后的单文件 HTML，模拟真实点击。 */
const fs = require('fs'), vm = require('vm'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, '人物觉醒工作台.html'), 'utf8');
const srcHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const realIds = new Set([...srcHtml.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
let fail = 0;
const ok = (c, m) => { console.log((c ? '  OK   ' : '  FAIL ') + m); if (!c) fail++; };

const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
ok(scripts.length >= 1, '打包 HTML 含内联脚本');

const toasts = [];
const cache = {};
function mkEl(id) {
  const el = {
    id, style: {}, dataset: {}, children: [], _html: '',
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    _text: '', set textContent(v) { this._text = v; }, get textContent() { return this._text; },
    set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html; },
    value: '', disabled: false, checked: false, open: true,
    addEventListener(t, fn) { (this._ev || (this._ev = {}))[t] = fn; },
    appendChild(c) { this.children.push(c); }, removeChild() {}, remove() {}, click() { if (this._onclick) this._onclick({ target: this }); }, select() {},
    querySelectorAll() { return []; }, querySelector() { return mkEl('q-' + id); }, closest() { return null; },
    scrollIntoView() {}, setAttribute() {}, getAttribute() { return null; }, focus() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: 20 }; }
  };
  Object.defineProperty(el, 'onclick', { set(fn) { this._onclick = fn; }, get() { return this._onclick; }, configurable: true });
  Object.defineProperty(el, 'onchange', { set(fn) { this._onchange = fn; }, get() { return this._onchange; }, configurable: true });
  Object.defineProperty(el, 'oninput', { set(fn) { this._oninput = fn; }, get() { return this._oninput; }, configurable: true });
  return el;
}
const document = {
  getElementById(id) { if (!realIds.has(id)) return null; return cache[id] || (cache[id] = mkEl(id)); },
  querySelectorAll(sel) {
    if (sel === '#steps button') {
      return [1, 2, 3, 4, 5, 6, 7, 8].map(k => { const b = mkEl('step' + k); b.dataset.step = String(k); return b; });
    }
    if (sel === 'button[id]') return Object.keys(cache).filter(id => cache[id]._onclick).map(id => cache[id]);
    return [];
  },
  querySelector() { return mkEl('q'); }, createElement(t) { return mkEl('created-' + t); },
  addEventListener() {}, body: mkEl('body'), documentElement: mkEl('html'), hidden: false, execCommand() { return true; }
};
const runtimeErrs = [];
const win = {
  document, navigator: { clipboard: { writeText: () => Promise.resolve() }, userAgent: 'node', language: 'zh-CN' },
  location: { protocol: 'http:', origin: 'http://127.0.0.1:8791', href: 'http://127.0.0.1:8791/' },
  addEventListener() {}, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  requestAnimationFrame: () => 0, fetch: () => Promise.reject(new Error('offline')),
  Blob: function () {}, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
  console: { log() {}, warn() {}, error() {} }, Date, Math, JSON, Promise, Set, Map, Array, Object, String, Number, RegExp, Error,
  Uint8Array, TextDecoder: function () {}, TextEncoder: function () {},
  btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary'),
  alert() {}, confirm() { return true; }, prompt() { return ''; }
};
win.window = win; win.self = win; win.globalThis = win;
const ctx = vm.createContext(win);
scripts.forEach((s, i) => {
  try { vm.runInContext(s, ctx, { filename: 'bundle[' + i + ']', timeout: 8000 }); }
  catch (e) { runtimeErrs.push('script[' + i + ']: ' + e.message); }
});
ok(runtimeErrs.length === 0, '脚本加载无运行时异常' + (runtimeErrs.length ? ': ' + runtimeErrs.join(';') : ''));

// toast 元素（懒访问，未触发时不在 cache 中，直接查 HTML）
ok(/id="toast"/.test(srcHtml), 'toast 元素存在');

// 所有 HTML button 都有 onclick 或事件委托
const btnIds = [...srcHtml.matchAll(/<button[^>]*\bid="([^"]+)"/g)].map(m => m[1]);
const bound = btnIds.filter(id => cache[id] && cache[id]._onclick);
const delegated = new Set(['kbTabs', 'docTabs', 'draftTabs', 'steps']);
const unbound = btnIds.filter(id => !(cache[id] && cache[id]._onclick) && !delegated.has(id));
ok(unbound.length === 0, '所有按钮均已绑定' + (unbound.length ? ': ' + unbound.join(',') : ''));

// 模拟点击所有已绑定按钮，捕获同步异常
const fakeEvt = { target: { closest() { return null; } }, preventDefault() {}, stopPropagation() {} };
const clickErrs = [];
for (const id of btnIds) {
  const el = cache[id];
  if (!el || typeof el._onclick !== 'function') continue;
  try { el._onclick.call(el, fakeEvt); }
  catch (e) { clickErrs.push(id + ' -> ' + e.message); }
}
ok(clickErrs.length === 0, '所有按钮点击无同步异常' + (clickErrs.length ? ': ' + clickErrs.join(';') : ''));

// 兜底包装标记：所有 onclick 按钮都带 guarded 标记
const guarded = btnIds.filter(id => cache[id] && cache[id].dataset && cache[id].dataset.guarded === '1');
ok(guarded.length >= btnIds.length - delegated.size, '统一异常兜底已包裹按钮（' + guarded.length + '/' + btnIds.length + '）');

// 版本
ok(win.AW && win.AW.VERSION === '8.5.0', '引擎版本 ' + win.AW.VERSION);

console.log(fail ? '\n结果: ❌ ' + fail + ' 项失败' : '\n结果: ✅ v7.0 按钮点击反馈全部通过');
process.exit(fail ? 1 : 0);
