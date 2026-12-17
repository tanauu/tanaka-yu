// テストの共通部品。ブラウザ（Playwright の Chromium）でツールを開く関数と、
// ツールの中核（最初の <script>：パーサーとデコーダー）を Node で読み込む関数。
const fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os');

const ROOT = path.resolve(__dirname, '..');
const TD = (...p) => path.join(ROOT, 'testdata', ...p);   // リポジトリの testdata/
const DATA = (...p) => path.join(__dirname, 'data', ...p); // tests/data/
const JP = /[\u3040-\u30ff\u4e00-\u9fff]/;                 // ひらがな・カタカナ・漢字

let playwright = null;
function chromium() {
  if (!playwright) {
    try { playwright = require('playwright'); }
    catch (e) { throw new Error('Playwright が見つかりません。tests/README.md の準備を見てください。'); }
  }
  return playwright.chromium;
}

// 最初の <script>（中核）を Node の中で動かし、module.exports を返す
function loadCore(html) {
  const s = fs.readFileSync(html, 'utf8');
  const a = s.indexOf('<script>') + 8, b = s.indexOf('</script>', a);
  const m = { exports: {} };
  const ctx = vm.createContext({
    module: m, console, setTimeout, DecompressionStream, Response, Blob, TextDecoder, TextEncoder, BigInt, DataView,
    Uint8Array, Uint16Array, Uint32Array, Int8Array, Int32Array, Float32Array, Float64Array,
    Math, Number, String, Array, Map, Set, Object, Error, Promise, parseInt, isNaN, isFinite, JSON, Symbol, RegExp, Date, Infinity, NaN,
  });
  vm.runInContext(s.slice(a, b), ctx);
  return m.exports;
}

// テストごとの道具。t.log に書いた行が結果になり、tests/expected/<名前>.txt と比べる
class T {
  constructor(name, html, browser) {
    this.name = name; this.html = html; this.browser = browser; this.lines = []; this.errors = []; this.pages = [];
    this.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canla-' + name + '-'));
  }
  log(...a) { this.lines.push(a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')); }
  core() { return this._core || (this._core = loadCore(this.html)); }

  // ツールを開いたページ。ページ内のエラーは集めて、結果の最後に書く
  async page({ width = 1366, height = 860, clearStorage = true } = {}) {
    const ctx = await this.browser.newContext({ viewport: { width, height } });
    const p = await ctx.newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', e => this.errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error') this.errors.push(m.text()); });
    await p.goto('file://' + this.html);
    if (clearStorage) { await p.evaluate(() => localStorage.clear()); await p.reload(); }
    this.pages.push(ctx);
    return p;
  }
  async close() { for (const c of this.pages) await c.close().catch(() => {}); fs.rmSync(this.tmp, { recursive: true, force: true }); }
}

// トーストに何か出るまで待つ（読み込みの終わりを知るため）
async function waitToast(p, fn) {
  await p.evaluate(() => { document.querySelector('#toast').textContent = ''; });
  await fn();
  await p.waitForFunction(() => document.querySelector('#toast').textContent !== '', null, { timeout: 60000 });
  return p.textContent('#toast');
}
// DB を読み込む（DB管理の画面は閉じる）
async function loadDb(p, ...files) {
  const t = await waitToast(p, () => p.setInputFiles('#iDbc', files));
  await p.keyboard.press('Escape');
  return t;
}
// ログを読み込む
const loadLog = (p, file) => waitToast(p, () => p.setInputFiles('#iLog', file));

// 表示中のページに残っている日本語（英語表示の確認用）。言語ボタンは除く
const jpLeft = p => p.evaluate(src => {
  const JP = new RegExp(src), r = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) {
    const t = n.nodeValue.trim();
    if (JP.test(t) && !n.parentElement.closest('script,style,#bLang')) r.push(t.slice(0, 50));
  }
  for (const el of document.querySelectorAll('[placeholder],[title],[aria-label]'))
    for (const a of ['placeholder', 'title', 'aria-label']) {
      const v = el.getAttribute(a);
      if (v && JP.test(v) && el.id !== 'bLang') r.push('@' + a + ': ' + v.slice(0, 40));
    }
  return r;
}, JP.source);

// 言語を切り替え、表の描き直し（次の描画フレーム）まで待つ
async function toggleLang(p) {
  await p.click('#bLang');
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

// グラフの「メッセージ」「信号」を、表示名の一部で選んで追加する
async function addSignal(p, msgText, sigName) {
  if (msgText != null) {
    const mv = await p.evaluate(m => { const o = [...document.querySelectorAll('#gMsg option')].find(o => o.textContent.includes(m)); return o && o.value; }, msgText);
    if (mv == null) throw new Error('メッセージが見つからない: ' + msgText);
    await p.selectOption('#gMsg', mv);
  }
  const sv = await p.evaluate(n => { const o = [...document.querySelectorAll('#gSig option')].find(o => o.textContent.split(' [')[0] === n || o.textContent.startsWith(n + ' ')); return o && o.value; }, sigName);
  if (sv == null) throw new Error('信号が見つからない: ' + sigName);
  await p.selectOption('#gSig', sv);
  await p.click('#gAdd');
}

// 仮想スクロール表の見えている行を、列を | でつないだ文字列で返す
const rows = (p, sel, max = 1e9) => p.evaluate(([s, m]) =>
  [...document.querySelectorAll(s + ' .vrw')].filter(r => r.offsetParent).slice(0, m).map(r => [...r.children].map(c => c.innerText.trim()).join(' | ')), [sel, max]);

module.exports = { ROOT, TD, DATA, JP, chromium, loadCore, T, loadDb, loadLog, waitToast, jpLeft, toggleLang, addSignal, rows };
