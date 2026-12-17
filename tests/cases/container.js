// Container PDU（ARXML）。トレースの詳細、グラフの各信号の値を、別に計算した正解（data/cont_exp.json）と比べる
// あわせて、PDU やフレームを別々の ARXML に分けたときの読み込み結果
const fs = require('fs');
const { TD, DATA, loadDb, loadLog } = require('../lib');

module.exports = async t => {
  const exp = JSON.parse(fs.readFileSync(DATA('cont_exp.json'), 'utf8'));
  const p = await t.page({ width: 1280, height: 800 });
  await p.addInitScript(() => {
    window.__rec = []; const o = Float64Array.from;
    Float64Array.from = function (a) { const r = o.call(Float64Array, a); window.__rec.push(Array.from(r)); return r; };
  });
  await p.reload();
  t.log('db:', await loadDb(p, TD('container', 'cont.arxml')));
  t.log('db list:', (await p.textContent('#dbList')).replace(/\s+/g, ' '));
  await loadLog(p, TD('container', 'cont.asc'));
  for (const r of [0, 3, 6, 9]) {
    await p.click(`#trace .vrw[data-i="${r}"]`);
    t.log('row', r, ':', await p.evaluate(() => {
      const det = document.querySelector('#detail'), h = det.querySelector('.hint.mono:nth-of-type(2)');
      return (h ? h.textContent : '') + ' || ' + [...det.querySelectorAll('table tr')].slice(1).map(tr => tr.cells[0].textContent + '=' + tr.cells[1].textContent.trim()).join(', ');
    }));
  }
  await p.click('nav button[data-t=graph]');
  let bad = 0;
  for (const [msg, sigs] of [['101', ['P1 › A', 'P1 › B', 'P2 › C', 'P3 › M1', 'P3 › M2', 'P3 › P3_selector']], ['102', ['PL › D']], ['103', ['PE › E']]]) {
    const mv = await p.evaluate(m => [...document.querySelectorAll('#gMsg option')].find(o => o.textContent.includes(' ' + m + ' ')).value, msg);
    await p.selectOption('#gMsg', mv);
    for (const sn of sigs) {
      const v = await p.evaluate(n => { const o = [...document.querySelectorAll('#gSig option')].find(o => o.textContent.startsWith(n)); return o && o.value; }, sn);
      if (v == null) { t.log('  missing option', sn); bad++; continue; }
      await p.evaluate(() => { window.__rec = []; }); await p.selectOption('#gSig', v); await p.click('#gAdd');
      const rec = await p.evaluate(() => window.__rec), key = sn.split(' › ')[1];
      if (key === 'P3_selector') { t.log(`  ${sn}: ${rec.length ? rec[0].length : 0} points`); continue; }
      const e = exp[key];
      const ok = rec.length >= 2 && rec[0].length === e.length && e.every((x, i) => Math.abs(rec[0][i] - x[0]) < 1e-9 && Math.abs(rec[1][i] - x[1]) < 1e-6);
      if (!ok) bad++;
      t.log(`  ${sn}: ${rec.length ? rec[0].length : 0} points (expected ${e.length}) ${ok ? 'MATCH' : 'MISMATCH'}`);
    }
  }
  t.log(bad ? 'FAIL ' + bad : 'ALL SIGNALS MATCH');
  // ARXML を分けたとき
  for (const f of ['one.arxml', 'split_frames.arxml', 'split_pdus.arxml', 'split_same_name.arxml']) {
    const r = await p.evaluate(x => {
      const r = parseARXML(x);
      return { st: r.st, frames: r.buses.flatMap(b => [...b.map.values()].map(m => `${m.name}(0x${(m.raw & 0x1FFFFFFF).toString(16)}): ${m.sigs.length ? m.sigs.map(s => s.name + '@' + s.start).join(',') : '-'}`)) };
    }, fs.readFileSync(DATA(f), 'utf8'));
    t.log('== ' + f + ' stats=' + JSON.stringify(r.st)); for (const l of r.frames) t.log('   ' + l);
  }
};
