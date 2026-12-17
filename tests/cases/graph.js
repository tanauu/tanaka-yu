// グラフ：範囲バー、2本カーソルと区間統計（ASC から別に計算した値と比べる）、段の高さ、表示中リストの操作、信号の検索
const fs = require('fs');
const { DATA, TD, loadDb, loadLog, addSignal } = require('../lib');

// long.asc の ID 300 から、区間統計の正解を計算する
const ROWS = fs.readFileSync(DATA('long.asc'), 'utf8').split('\n').map(l => l.trim().split(/\s+/)).filter(x => x[2] === '300')
  .map(x => ({ t: +x[0], sp: parseInt(x[6], 16), rpm: parseInt(x[7], 16) * 25 }));
function expect(a, b, k) {
  const at = t => { let v = null; for (const r of ROWS) if (r.t <= t + 1e-12) v = r[k]; return v; };
  const lo = Math.min(a, b), hi = Math.max(a, b), R = ROWS.filter(r => r.t >= lo && r.t <= hi + 1e-12).map(r => r[k]);
  return `A=${at(a)} B=${at(b)} n=${R.length} min=${Math.min(...R)} max=${Math.max(...R)} avg=${(R.reduce((x, y) => x + y, 0) / R.length).toFixed(3)}`;
}

module.exports = async t => {
  const p = await t.page({ width: 1280, height: 760 });
  await loadDb(p, DATA('long.dbc')); await loadLog(p, DATA('long.asc'));
  await p.click('nav button[data-t=graph]');
  for (const nm of ['Speed', 'Rpm', 'Flag']) await addSignal(p, null, nm);
  const st = async l => t.log(l.padEnd(26), '|', await p.inputValue('#gT0'), '〜', await p.inputValue('#gT1'), '|', await p.textContent('#gWid'));

  // 範囲バー
  await st('initial');
  await p.fill('#gT0', '10'); await p.fill('#gT1', '12'); await p.press('#gT1', 'Enter'); await st('enter 10-12');
  await p.click('#gNext'); await st('next'); await p.click('#gPrev'); await p.click('#gPrev'); await st('prev x2');
  await p.click('#gZin'); await st('zoom in'); await p.click('#gZout'); await p.click('#gZout'); await st('zoom out x2');
  for (const w of ['0.1', '1', '60', 'all', '10']) { await p.click(`.gpre button[data-w="${w}"]`); await st('preset ' + w); }
  const ob = await (await p.$('#gov')).boundingBox();
  await p.mouse.click(ob.x + ob.width * 0.9, ob.y + 15); await st('overview click 90%');
  await p.mouse.move(ob.x + ob.width * 0.9, ob.y + 15); await p.mouse.down(); await p.mouse.move(ob.x + ob.width * 0.6, ob.y + 15, { steps: 5 }); await p.mouse.up(); await st('overview drag to 60%');

  // 2本カーソル
  await p.fill('#gT0', '10'); await p.fill('#gT1', '12'); await p.press('#gT1', 'Enter');
  const bb = await (await p.$('#gc')).boundingBox();
  const tbl = () => p.evaluate(() => {
    const el = document.querySelector('#gstat'); if (el.hidden) return 'hidden';
    return el.querySelector('.gsh').innerText.replace(/\s+/g, ' ') + '\n' + [...el.querySelectorAll('tbody tr')].map(r => [...r.cells].map(c => c.innerText).join(' | ')).join('\n');
  });
  await p.mouse.click(bb.x + bb.width * 0.3, bb.y + 60); t.log('A only:', await tbl());
  await p.keyboard.down('Shift'); await p.mouse.click(bb.x + bb.width * 0.7, bb.y + 60); await p.keyboard.up('Shift');
  const s = await tbl(); t.log('A+B:\n' + s);
  const m = /A ([\d.]+) s B ([\d.]+) s/.exec(s);
  t.log('expected Speed', expect(+m[1], +m[2], 'sp')); t.log('expected Rpm  ', expect(+m[1], +m[2], 'rpm'));
  await p.click('#gCurClr'); t.log('clear:', await tbl());
  await p.click('#gCurB'); t.log('B button:', (await tbl()).split('\n')[0]);
  await p.click('#gsClr'); t.log('clear B:', await tbl());

  // 段の高さ（信号 4 本、続けて 20 本まで足して）
  const p2 = await t.page({ width: 1366, height: 900 });
  await loadDb(p2, TD('graph', 'many.dbc')); await loadLog(p2, TD('graph', 'many.asc')); await p2.click('nav button[data-t=graph]');
  const all = [];
  for (const mv of await p2.evaluate(() => [...document.querySelectorAll('#gMsg option')].map(o => o.value))) {
    await p2.selectOption('#gMsg', mv);
    for (const v of await p2.evaluate(() => [...document.querySelectorAll('#gSig option')].filter(o => o.value !== 'c').map(o => o.value))) all.push([mv, v]);
  }
  const lane = async l => { await p2.waitForTimeout(150); t.log(l.padEnd(22), '|', await p2.evaluate(() => `canvas ${document.querySelector('#gc').clientHeight} | on: ${[...document.querySelectorAll('#gLane .on')].map(b => b.textContent).join('') || '-'} | stored ${localStorage.getItem('canla-lane')}`)); };
  const wheel = (n, dy) => p2.evaluate(([n, dy]) => { const c = document.querySelector('#gc'); for (let k = 0; k < n; k++) c.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, ctrlKey: true, clientX: 700, clientY: 300, bubbles: true, cancelable: true })); }, [n, dy]);
  let added = 0;
  for (const N of [4, 20]) {
    for (; added < N; added++) { await p2.selectOption('#gMsg', all[added][0]); await p2.selectOption('#gSig', all[added][1]); await p2.click('#gAdd'); }
    t.log(`--- ${N} signals`);
    await lane('start');
    for (const [h, nm] of [['0', 'fit'], ['120', 'L'], ['76', 'M'], ['48', 'S'], ['0', 'fit']]) { await p2.click(`#gLane button[data-h="${h}"]`); await lane(nm); }
    await wheel(3, 100); await lane('Ctrl+wheel down x3'); await wheel(1, -100); await lane('Ctrl+wheel up x1');
    await p2.click('#gLane button[data-h="120"]');
  }
  t.log('series:', await p2.evaluate(() => document.querySelectorAll('#gList .ser').length));
  // 表示中リスト：隠す・並べ替え
  for (const j of [0, 1, 2]) await p2.click(`#gList input[data-v="${j}"]`);
  t.log('after hide 3:', await p2.evaluate(() => document.querySelectorAll('#gList .ser.off').length), '|', await p2.textContent('#gVis'));
  const order = () => p2.evaluate(() => [...document.querySelectorAll('#gList .lb')].map(e => e.textContent.split('.').pop()).join(','));
  t.log('order:', await order());
  await (await p2.$$('#gList .hd'))[0].focus(); await p2.keyboard.press('ArrowDown'); t.log('after ArrowDown on 1st:', await order());
  await p2.click('#gVis'); t.log('after show all:', await p2.evaluate(() => document.querySelectorAll('#gList .ser.off').length), '|', await p2.textContent('#gVis'));

  // 信号の検索
  await p2.click('#gList .ser >> nth=0').catch(() => {});
  const hits = () => p2.$$eval('#gHits .gh, #gHits .gx', x => x.map(y => (y.classList.contains('on') ? '>' : ' ') + (y.classList.contains('done') ? '✓' : ' ') + y.innerText.replace(/\n/g, ' | ')));
  await p2.click('#gFind'); await p2.fill('#gFind', 'spe'); await p2.waitForTimeout(150); t.log('search spe:', await hits());
  await p2.fill('#gFind', 'eng rpm'); await p2.waitForTimeout(150); t.log('search eng rpm:', await hits());
  await p2.fill('#gFind', 'zzz'); await p2.waitForTimeout(150); t.log('search zzz:', await hits());
  await p2.fill('#gFind', 'a'); await p2.waitForTimeout(150); t.log('search a:', (await hits()).length, 'hits');
  await p2.keyboard.press('ArrowDown'); await p2.keyboard.press('ArrowDown');
  const before = await p2.evaluate(() => document.querySelectorAll('#gList .ser').length);
  await p2.keyboard.press('Enter'); await p2.waitForTimeout(200);
  t.log('Enter on 3rd hit:', before, '→', await p2.evaluate(() => document.querySelectorAll('#gList .ser').length), '| toast', await p2.textContent('#toast'));
  await p2.keyboard.press('Escape'); t.log('Esc hides:', await p2.$eval('#gHits', e => e.hidden));
};
