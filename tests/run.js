#!/usr/bin/env node
// 回帰テストの実行
//   node tests/run.js                 すべて実行し、tests/expected/*.txt と比べる
//   node tests/run.js graph eth       名前を指定して一部だけ
//   node tests/run.js --update        今の結果を正解として保存する（変更が正しいと確かめてから）
//   node tests/run.js --html 別の.html 対象の HTML を変える
const fs = require('fs'), path = require('path');
const { ROOT, chromium, T } = require('./lib');

const args = process.argv.slice(2);
const update = args.includes('--update');
const hi = args.indexOf('--html');
const html = path.resolve(hi >= 0 ? args[hi + 1] : path.join(ROOT, 'CAN_log_analyzer_v2.1.html'));
const pick = args.filter((a, i) => !a.startsWith('--') && (hi < 0 || i !== hi + 1));
const CASES = path.join(__dirname, 'cases'), EXP = path.join(__dirname, 'expected');

// 実行ごとに変わる値（読み込み時間など）をそろえる
const normalize = s => s
  .replace(/を [\d.]+ 秒で読込/g, 'を N 秒で読込')
  .replace(/ in [\d.]+ s\b/g, ' in N s')
  .replace(/\r/g, '');

function diff(a, b) {
  const A = a.split('\n'), B = b.split('\n'), out = [];
  for (let i = 0; i < Math.max(A.length, B.length) && out.length < 12; i++)
    if (A[i] !== B[i]) out.push(`  行 ${i + 1}\n    正解: ${A[i] ?? '（なし）'}\n    結果: ${B[i] ?? '（なし）'}`);
  return out.join('\n');
}

(async () => {
  const names = fs.readdirSync(CASES).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)).sort()
    .filter(n => !pick.length || pick.includes(n));
  if (!names.length) { console.error('テストがありません: ' + pick.join(' ')); process.exit(2); }
  console.log(`対象: ${path.relative(process.cwd(), html) || html}${update ? '（正解を更新）' : ''}`);
  const browser = await chromium().launch();
  let fail = 0;
  for (const n of names) {
    const t = new T(n, html, browser), t0 = Date.now();
    try { await require(path.join(CASES, n))(t); }
    catch (e) { t.log('例外: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' / ')); }
    await t.close();
    t.log('page errors: ' + (t.errors.length ? JSON.stringify(t.errors) : 'none'));
    const got = normalize(t.lines.join('\n') + '\n'), ef = path.join(EXP, n + '.txt');
    const sec = ((Date.now() - t0) / 1000).toFixed(1) + ' s';
    if (update) { fs.writeFileSync(ef, got); console.log(`保存  ${n} (${sec})`); continue; }
    const exp = fs.existsSync(ef) ? fs.readFileSync(ef, 'utf8') : null;
    if (exp === got) console.log(`OK    ${n} (${sec})`);
    else {
      fail++;
      fs.writeFileSync(path.join(t.tmp + '.txt'), got);
      console.log(`NG    ${n} (${sec})` + (exp == null ? '  正解ファイルがありません（--update で作成）' : '\n' + diff(exp, got)));
      console.log(`      結果の全文: ${t.tmp}.txt`);
    }
  }
  await browser.close();
  if (!update) console.log(fail ? `\n${fail} 件が正解と違います` : '\nすべて正解と一致');
  process.exit(fail ? 1 : 0);
})();
