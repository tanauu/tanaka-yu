// ID・名前のフィルタ（トレース・拡張ID・診断）。範囲、除外、上位桁の * 指定、J1939 の PGN、ID統計の並べ替え
const { DATA, loadDb, loadLog } = require('../lib');

module.exports = async t => {
  const p = await t.page();
  await loadDb(p, DATA('filter.dbc'));
  await loadLog(p, DATA('filter.asc'));
  const ids = sel => p.evaluate(s => [...document.querySelectorAll(s + ' .vrw')].map(r => r.children[4].innerText + (r.children[5] && r.children[5].innerText.trim() ? '(' + r.children[5].innerText.trim() + ')' : '')).join(' '), sel);
  const uniq = (sel, col) => p.evaluate(([s, c]) => [...new Set([...document.querySelectorAll(s + ' .vrw')].map(r => r.children[c].innerText))].join(' '), [sel, col]);
  const fill = async (sel, q) => { await p.fill(sel, q); await p.waitForTimeout(350); };

  t.log('all trace IDs:', await uniq('#trace', 4));
  for (const q of ['100', '100x', '100-1FF', '100-1FFx', '18DAF110', 'ACC', 'name:ACC', 'id:ACC', '!name:ACC', '!100', '300 !name:acc', 'engine']) {
    await fill('#fId', q); t.log('trace', JSON.stringify(q).padEnd(16), '→', await ids('#trace'));
  }
  for (const q of ['7E*', '7*', '18DA*', '18DA*x', '!18DA*', '18D*', '7E*-7F*', '18DA*-18DB*', '7E*x']) {
    await fill('#fId', q); t.log('trace', q.padEnd(16), '→', await uniq('#trace', 4));
  }
  await fill('#fId', '');
  await p.click('nav button[data-t=ext]');
  for (const q of ['100', '18DAF110', '!100', '18DA*', '18*', '7E*', '!18DA*']) {
    await fill('#eId', q); t.log('ext  ', q.padEnd(16), '→', await uniq('#ext', 4));
  }
  await fill('#eId', '');
  await p.click('nav button[data-t=diag]'); await p.waitForTimeout(300);
  const d = () => p.evaluate(() => document.querySelectorAll('#diag .vrw').length + ' rows: ' + [...new Set([...document.querySelectorAll('#diag .vrw')].map(r => r.children[2].innerText))].join(' '));
  t.log('diag default             →', await d());
  for (const q of ['7E0x-7EFx', '7DF,7E*,18DA*,18DB*']) {
    await p.fill('#dIds', q); await p.click('#dRun'); await p.waitForTimeout(300);
    t.log('diag', q.padEnd(20), '→', await d());
  }

  // 29bit の ID が多いログ：範囲・PGN・ID統計の並べ替え
  await loadLog(p, DATA('ext.asc'));
  await p.click('nav button[data-t=ext]');
  for (const q of ['18DA0000-18DAFFFF', '18DA0000-18DBFFFF', '!18DA0000-18DAFFFF']) { await fill('#eId', q); t.log('ext', q.padEnd(20), '|', await p.textContent('#eCount')); }
  await fill('#eId', ''); await fill('#ePgn', 'DA00'); t.log('ext PGN DA00'.padEnd(24), '|', await p.textContent('#eCount'));
  await fill('#ePgn', '');
  await p.click('nav button[data-t=stats]'); await p.waitForTimeout(200);
  await p.click('#stats thead th:nth-child(2)'); await p.waitForTimeout(200);
  t.log('ID stats sorted:', await p.evaluate(() => [...document.querySelectorAll('#stats tbody tr')].map(r => r.children[1].textContent + '/' + r.children[2].textContent).join(' ')));
};
