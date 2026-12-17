// トレース・ID統計・診断の基本（tests/data/test.asc と test.dbc）
// マルチプレクス信号がセレクタ値ごとに分かれること、ID統計の周期、診断の解読と応答時間
const { DATA, loadDb, loadLog, addSignal } = require('../lib');

module.exports = async t => {
  const p = await t.page();
  // グラフに渡した値を横取りして記録する
  await p.addInitScript(() => {
    window.__rec = []; const o = Float64Array.from;
    Float64Array.from = function (a) { const r = o.call(Float64Array, a); window.__rec.push(Array.from(r)); return r; };
  });
  await p.reload();
  t.log('db:', await loadDb(p, DATA('test.dbc')));
  t.log('log:', await loadLog(p, DATA('test.asc')));
  t.log('info:', (await p.textContent('#info')).replace(/\s+/g, ' '));
  await p.click('nav button[data-t=stats]');
  t.log('stats 123:', await p.evaluate(() => [...document.querySelectorAll('#stats tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ')).filter(x => / 123 /.test(x))));
  await p.click('nav button[data-t=graph]');
  for (const nm of ['ValA', 'ValB']) {
    await p.evaluate(() => { window.__rec = []; });
    await addSignal(p, ' 200 ', nm);
    const r = await p.evaluate(() => window.__rec);
    t.log(nm, 't=', r[0], 'v=', r[1]);
  }
  await p.click('nav button[data-t=diag]');
  await p.fill('#dIds', '7DF,700-7EF,18DA0000-18DBFFFF'); await p.click('#dRun'); await p.waitForTimeout(300);
  const rows = await p.evaluate(() => [...document.querySelectorAll('#diag .vrw')].map(r => [...r.children].map(c => c.innerText).filter((_, i) => [0, 2, 4, 8].includes(i)).join(' | ')));
  t.log('diag:\n' + rows.join('\n'));
};
