// 組み立て：SOME/IP-TP（順不同・欠け）、TCP をまたぐ SOME/IP（再送・欠け）、IPv4・IPv6 のフラグメント（順不同・欠け）
// データは gen/eth_asm.py で作り、testdata/ethernet/reassembly.asc と同じであることも確かめる
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { TD, loadDb, loadLog, rows } = require('../lib');

module.exports = async t => {
  const dir = path.join(t.tmp, 'asm');
  execFileSync('python3', [path.join(__dirname, '..', 'gen', 'eth_asm.py'), dir]);
  t.log('generator = testdata:', fs.readFileSync(path.join(dir, 'reassembly.asc'), 'utf8') === fs.readFileSync(TD('ethernet', 'reassembly.asc'), 'utf8'));
  const p = await t.page({ width: 1440, height: 860 });
  const r = await p.evaluate(async ([asc, ax]) => {
    const defs = parseARXML(ax).eth, S = await parseASC(new File([asc], 'r.asc')), E = S.eth, A = ethAnalyze(E, defs), out = [];
    for (let i = 0; i < E.n; i++) out.push(`#${i + 1} ${EP[A.pc[i]]} part=${A.part[i]}${A.asmAt[i] >= 0 ? ' →#' + (A.asmAt[i] + 1) : ''}`);
    out.push('inc ' + JSON.stringify(A.inc));
    for (let k = 0; k < A.si.n; k++) {
      const m = siBytes(E, A, k), id = u32be(m, 0), d = defs.get(id), h = someipHdr(m, 0), v = A.si.via.get(k);
      const L = d && !(h.mt & 0x20) ? ethSignals(d, m, false) : [];
      const sg = L.length > 6 ? `${L.length} signals: ${L.slice(0, 3).map(x => x.sig.name + '=' + (x.text ?? x.phys)).join(', ')} … ${L[L.length - 1].sig.name}=${L[L.length - 1].text ?? L[L.length - 1].phys}` : L.map(x => x.sig.name + '=' + (x.text ?? +x.phys.toFixed(3))).join(', ');
      out.push(`si#${k} fr#${A.si.fr[k] + 1} kind=${A.si.kind[k]} ${id.toString(16)} ${mtName(h.mt)} ses=${h.ses} len=${m.length}${A.si.asm.has(k) ? ' (copy)' : ''}${v ? ' via=' + JSON.stringify(v) : ''}${isNaN(A.si.dt[k]) ? '' : ' dt=' + A.si.dt[k].toFixed(1)}${L.length ? ` end=${L.end}/${L.len} | ${sg}` : ''}`);
    }
    return out;
  }, [fs.readFileSync(TD('ethernet', 'reassembly.asc'), 'utf8'), fs.readFileSync(TD('ethernet', 'eth.arxml'), 'utf8')]);
  for (const l of r) t.log(l);

  // タブの表示
  await loadDb(p, TD('ethernet', 'eth.arxml')); await loadLog(p, TD('ethernet', 'reassembly.asc'));
  await p.click('nav button[data-t=eth]'); await p.waitForTimeout(200);
  t.log('frames:\n' + (await rows(p, '#xF', 30)).join('\n'));
  await p.click('#eMode button[data-m=s]'); await p.waitForTimeout(300); t.log('SOME/IP:', await p.textContent('#xCount'));
  t.log((await rows(p, '#xS', 30)).join('\n'));
  // 組み立てた TP のメッセージ（SetMode の応答）と、TP の途中のセグメントの詳細
  for (const q of ['si', 'seg']) {
    const k = await p.evaluate(q => [...document.querySelectorAll('#xS .vrw')].findIndex(e => q === 'si' ? /SetMode/.test(e.innerText) && /Response/.test(e.innerText) && !/\(TP\)/.test(e.innerText) : /\(TP\)/.test(e.innerText)), q);
    await p.click(`#xS .vrw >> nth=${k}`); await p.waitForTimeout(200);
    t.log(`detail ${q}:`, (await p.$eval('#xdet .xmsg.on', e => e.innerText)).slice(0, 420));
  }
  await p.click('#xRep'); await p.waitForTimeout(200);
  const rep = await p.$eval('#xdet', e => e.innerText);
  t.log('report 3:\n' + rep.slice(rep.indexOf('3.'), rep.indexOf('4.')));
};
