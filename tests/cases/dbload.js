// DB（ARXML・DBC）の読み込みの表示と中止：段階（ファイル → XML の解析 → 参照の整理 → 定義の取り出し）、取り出しの %、
// 複数ファイルの「n / m ファイル目」、中止すると何も追加しないこと、画面を止めずに読んだ結果が一気に読んだ結果と同じこと
const fs = require('fs'), path = require('path');
const { DATA, loadDb, waitToast } = require('../lib');

// フレーム N 個（各 1 PDU・信号 4 本）の ARXML
function bigArxml(N) {
  const ft = [], fr = [], pdu = [], sg = [];
  for (let k = 0; k < N; k++) {
    ft.push(`<CAN-FRAME-TRIGGERING><SHORT-NAME>FT${k}</SHORT-NAME><FRAME-REF DEST="CAN-FRAME">/Frames/F${k}</FRAME-REF><CAN-ADDRESSING-MODE>${k < 1500 ? 'STANDARD' : 'EXTENDED'}</CAN-ADDRESSING-MODE><IDENTIFIER>${k < 1500 ? 0x100 + k : 0x18000000 + k}</IDENTIFIER></CAN-FRAME-TRIGGERING>`);
    fr.push(`<CAN-FRAME><SHORT-NAME>F${k}</SHORT-NAME><FRAME-LENGTH>8</FRAME-LENGTH><PDU-TO-FRAME-MAPPINGS><PDU-TO-FRAME-MAPPING><SHORT-NAME>M${k}</SHORT-NAME><PACKING-BYTE-ORDER>MOST-SIGNIFICANT-BYTE-LAST</PACKING-BYTE-ORDER><PDU-REF DEST="I-SIGNAL-I-PDU">/PDUs/P${k}</PDU-REF><START-POSITION>0</START-POSITION></PDU-TO-FRAME-MAPPING></PDU-TO-FRAME-MAPPINGS></CAN-FRAME>`);
    const m = [];
    for (let j = 0; j < 4; j++) {
      m.push(`<I-SIGNAL-TO-I-PDU-MAPPING><SHORT-NAME>SM${k}_${j}</SHORT-NAME><I-SIGNAL-REF DEST="I-SIGNAL">/Signals/S${k}_${j}</I-SIGNAL-REF><PACKING-BYTE-ORDER>MOST-SIGNIFICANT-BYTE-LAST</PACKING-BYTE-ORDER><START-POSITION>${j * 16}</START-POSITION></I-SIGNAL-TO-I-PDU-MAPPING>`);
      sg.push(`<I-SIGNAL><SHORT-NAME>S${k}_${j}</SHORT-NAME><LENGTH>16</LENGTH></I-SIGNAL>`);
    }
    pdu.push(`<I-SIGNAL-I-PDU><SHORT-NAME>P${k}</SHORT-NAME><LENGTH>8</LENGTH><I-SIGNAL-TO-PDU-MAPPINGS>${m.join('')}</I-SIGNAL-TO-PDU-MAPPINGS></I-SIGNAL-I-PDU>`);
  }
  const pk = (n, e) => `<AR-PACKAGE><SHORT-NAME>${n}</SHORT-NAME><ELEMENTS>${e.join('\n')}</ELEMENTS></AR-PACKAGE>`;
  return `<?xml version="1.0" encoding="UTF-8"?><AUTOSAR xmlns="http://autosar.org/schema/r4.0"><AR-PACKAGES>${pk('Sys', [`<CAN-CLUSTER><SHORT-NAME>Body</SHORT-NAME><CAN-CLUSTER-VARIANTS><CAN-CLUSTER-CONDITIONAL><PHYSICAL-CHANNELS><CAN-PHYSICAL-CHANNEL><SHORT-NAME>CH</SHORT-NAME><FRAME-TRIGGERINGS>${ft.join('\n')}</FRAME-TRIGGERINGS></CAN-PHYSICAL-CHANNEL></PHYSICAL-CHANNELS></CAN-CLUSTER-CONDITIONAL></CAN-CLUSTER-VARIANTS></CAN-CLUSTER>`])}${pk('Frames', fr)}${pk('PDUs', pdu)}${pk('Signals', sg)}</AR-PACKAGES></AUTOSAR>\n`;
}

module.exports = async t => {
  const big = path.join(t.tmp, 'big.arxml'); fs.writeFileSync(big, bigArxml(4000));
  const p = await t.page();
  // 画面を止めずに読んだ結果 = 一気に読んだ結果
  t.log('async = sync:', await p.evaluate(async txt => {
    const j = r => JSON.stringify({ st: r.st, b: r.buses.map(b => [b.name, [...b.map].map(([k, v]) => [k, v.name, v.sigs.length])]) });
    const ph = new Set(); const a = await parseARXMLAsync(txt, v => ph.add(v.ph));
    return (j(a) === j(parseARXML(txt))) + ' | phases ' + [...ph].join(',') + ' | frames ' + a.st.frames;
  }, fs.readFileSync(big, 'utf8')));
  // 段階の表示を記録しながら読む（パネルの変化をページの中で見張る）
  const watch = (act) => p.evaluate(act => new Promise(res => {
    const seen = [], pcs = new Set(), el = document.querySelector('#ldp');
    const rec = () => {
      if (el.hidden) return;
      const st = document.querySelector('#ldInfo').textContent.replace(/[\d,.]+ (MB|KB)/, 'N MB').replace(/[\d,]+ \/ [\d,]+/, 'i / n');
      const s = `${document.querySelector('#ldName').textContent} | ${st}${document.querySelector('.ldbar').classList.contains('ind') ? ' | (moving bar)' : ''}`;
      if (seen[seen.length - 1] !== s) seen.push(s);
      const pc = parseInt(document.querySelector('#ldPct').textContent); if (!isNaN(pc)) pcs.add(pc);
      if (act === 'cancel' && /取り出し/.test(st) && pc >= 20 && !window._c) { window._c = 1; document.querySelector('#ldCancel').click(); }
    };
    const ob = new MutationObserver(rec); ob.observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
    window._done = () => { ob.disconnect(); const v = [...pcs]; seen.push(`% shown: ${v.length ? 'yes' : 'no'}, rising: ${v.every((x, k) => !k || x >= v[k - 1])}`); res(seen); };
  }), act);
  const run = async (act, files) => {
    const w = watch(act); const r = await waitToast(p, () => p.setInputFiles('#iDbc', files));
    await p.evaluate(() => { window._c = 0; window._done(); }); const seen = await w; await p.keyboard.press('Escape');
    return [r, seen, await p.textContent('#nDb'), await p.$eval('#ldp', e => e.hidden)];
  };
  let [r, seen, n, hid] = await run('cancel', [big]);
  t.log('cancel:', r, '| DB count:', n, '| panel hidden:', hid); t.log(' stages:\n  ' + seen.join('\n  '));
  [r, seen, n, hid] = await run('', [big, DATA('test.dbc')]);
  t.log('two files:', r, '| DB count:', n, '| panel hidden:', hid); t.log(' stages:\n  ' + seen.join('\n  '));
  t.log('db panel:', await p.evaluate(() => [...document.querySelectorAll('#dbList .dbr b')].map(e => e.textContent).join(', ')));
};
