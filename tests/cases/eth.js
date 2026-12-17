// Ethernet：BLF（コンテナあり・なし）と ASC で同じ結果になること、SOME/IP の信号、DoIP の応答時間、
// タブの表示と検索、グラフへの追加、「未解読の内訳」
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { TD, loadDb, loadLog, rows } = require('../lib');

module.exports = async t => {
  // eth_raw.blf（コンテナなし）はリポジトリに置いていないので作る
  const dir = path.join(t.tmp, 'eth');
  execFileSync('python3', [path.join(__dirname, '..', 'gen', 'eth.py'), dir]);
  const p = await t.page({ width: 1440, height: 860 });
  const files = {};
  for (const [n, f] of [['eth.blf', TD('ethernet', 'eth.blf')], ['eth_raw.blf', path.join(dir, 'eth_raw.blf')], ['eth.asc', TD('ethernet', 'eth.asc')], ['eth.arxml', TD('ethernet', 'eth.arxml')]])
    files[n] = fs.readFileSync(f).toString('base64');
  const r = await p.evaluate(async files => {
    const mk = n => new File([Uint8Array.from(atob(files[n]), c => c.charCodeAt(0))], n);
    const ax = parseARXML(await mk('eth.arxml').text()), defs = ax.eth;
    const out = { st: ax.st, defs: [...defs].map(([k, v]) => k.toString(16) + ' ' + v.kind + ' ' + v.name) }, res = {};
    for (const n of ['eth.blf', 'eth_raw.blf', 'eth.asc']) {
      const S = n.endsWith('asc') ? await parseASC(mk(n)) : await parseBLF(mk(n)), E = S.eth, A = ethAnalyze(E, defs), pc = {};
      for (const c of A.pc) pc[EP[c]] = (pc[EP[c]] || 0) + 1;
      const sig = {};
      for (let k = 0; k < A.si.n; k++) {
        const msg = E.bytes(A.si.fr[k]).subarray(A.si.off[k], A.si.off[k] + A.si.len[k]), id = u32be(msg, 0), d = defs.get(id);
        if (!d) { sig['?' + id.toString(16)] = (sig['?' + id.toString(16)] || 0) + 1; continue; }
        const L = ethSignals(d, msg, A.si.kind[k] === 1);
        if (!sig[d.name]) sig[d.name] = [];
        if (sig[d.name].length < 3 || k === A.si.n - 1) sig[d.name].push(L.map(x => x.sig.name + '=' + (x.text ?? +x.phys.toFixed(3))).join(', ') + (isNaN(A.si.dt[k]) ? '' : ' dt=' + A.si.dt[k].toFixed(2)));
      }
      res[n] = JSON.stringify({ can: S.n, eth: E.n, t0: S.t0, t1: S.t1, meta: S.meta, pc, si: A.si.n, sig,
        doip: A.doip.map(m => `${m.t.toFixed(4)} ${m.tcp ? 'TCP' : 'UDP'} ${m.svc} ${m.kind} ${m.sa != null ? m.sa.toString(16) : ''}>${m.ta != null ? m.ta.toString(16) : ''} ${m.detail} ${m.dt != null ? 'dt=' + m.dt.toFixed(1) : ''}`) });
    }
    out.blf = res['eth.blf']; out.rawSame = res['eth_raw.blf'] === res['eth.blf'];
    out.ascSame = res['eth.asc'].replace(/"meta":\{[^}]*\},/, '') === res['eth.blf'].replace(/"meta":\{[^}]*\},/, '');
    return out;
  }, files);
  t.log('arxml stats:', r.st); t.log('defs:', r.defs);
  t.log('BLF without containers = BLF:', r.rawSame, '| ASC = BLF (except meta):', r.ascSame);
  for (const [k, v] of Object.entries(JSON.parse(r.blf))) t.log(k + ':', v);

  // タブ
  t.log('db:', await loadDb(p, TD('ethernet', 'eth.arxml')));
  t.log('log:', await loadLog(p, TD('ethernet', 'eth.blf')));
  await p.click('nav button[data-t=eth]'); await p.waitForTimeout(200);
  t.log('frames:', await p.textContent('#xCount')); t.log((await rows(p, '#t-eth .vt:not([hidden])', 8)).join('\n'));
  await p.fill('#xQ', 'F190'); await p.waitForTimeout(400); t.log('F190:\n' + (await rows(p, '#xF')).join('\n'));
  await p.click('#xF .vrw >> nth=1'); await p.waitForTimeout(200); t.log('detail:', (await p.$eval('#xdet', e => e.innerText)).slice(0, 600));
  await p.fill('#xQ', ''); await p.selectOption('#xProto', '4'); await p.waitForTimeout(300); t.log('UDP:', await p.textContent('#xCount')); await p.selectOption('#xProto', '');
  await p.click('#eMode button[data-m=s]'); await p.waitForTimeout(300); t.log('SOME/IP:', await p.textContent('#xCount'));
  await p.fill('#xQ', 'SetMode'); await p.waitForTimeout(400); t.log('SetMode:\n' + (await rows(p, '#xS')).join('\n'));
  await p.fill('#xQ', ''); await p.waitForTimeout(300);
  await p.click('#xS .vrw >> nth=3'); await p.waitForTimeout(200); t.log('si detail:', (await p.$eval('#xdet', e => e.innerText)).slice(0, 500));
  await p.selectOption('#xMt', 'pdu'); await p.waitForTimeout(300); t.log('PDU:', await p.textContent('#xCount')); await p.selectOption('#xMt', '');
  await p.click('#eMode button[data-m=d]'); await p.waitForTimeout(300); t.log('DoIP:', await p.textContent('#xCount')); t.log((await rows(p, '#xD')).join('\n'));
  // グラフ（選択と検索の両方から）
  await p.click('nav button[data-t=graph]');
  const opts = await p.$$eval('#gMsg option', o => o.map(x => x.value + '=' + x.textContent).filter(v => v.startsWith('e:')));
  t.log('graph eth options:', opts);
  await p.click('#gFind');
  for (const q of ['door', '1234 speed', 'battv', 'temp']) { await p.fill('#gFind', q); await p.waitForTimeout(150); await p.keyboard.press('Enter'); await p.waitForTimeout(200); }
  t.log('gList:', (await p.$eval('#gList', e => e.innerText)).replace(/\s+/g, ' '));

  // 未解読の内訳（正常なログ・ARXML なし・壊したログ）
  const report = async (label, db, log) => {
    const q = await t.page({ width: 1440, height: 860 });
    if (db) await loadDb(q, db);
    await loadLog(q, log); await q.click('nav button[data-t=eth]'); await q.click('#xRep'); await q.waitForTimeout(200);
    t.log(`--- report: ${label}\n` + await q.$eval('#xdet', e => e.innerText));
    const btn = await q.$$eval('#xdet [data-rq]', x => x.map(y => y.dataset.rq));
    for (let k = 0; k < btn.length; k++) {
      await q.click('#xRep'); await q.click(`#xdet [data-rq] >> nth=${k}`); await q.waitForTimeout(300);
      t.log(' show', btn[k], '→', await q.textContent('#xCount'));
    }
  };
  await report('eth.blf', TD('ethernet', 'eth.arxml'), TD('ethernet', 'eth.blf'));
  await report('no ARXML', null, TD('ethernet', 'eth.blf'));
  await report('decode_report.asc', TD('ethernet', 'eth.arxml'), TD('ethernet', 'decode_report.asc'));
};
