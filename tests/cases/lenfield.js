// SOME/IP の長さフィールドの大きさを ARXML の変換設定（SIZE-OF-*-LENGTH-FIELD）から読む
// 3 つの ARXML（設定なし・1 種類だけ・2 種類＋要素ごとの割り当て）で、その設定どおりに作ったデータを読めること
const fs = require('fs');
const { DATA, loadDb, toggleLang } = require('../lib');

// 期待する長さフィールドの大きさ（バイト）。arr 配列、str 文字列、st 構造体（0 = なし）、un 共用体、sel 型選択
const DEF = { arr: 4, str: 4, st: 0, un: 4, sel: 4 }, SMALL = { arr: 2, str: 1, st: 2, un: 1, sel: 1 }, WIDE = { arr: 4, str: 4, st: 0, un: 4, sel: 4 };
const CASES = {
  'lf_none.arxml': { Pos: DEF, List: DEF, Name: DEF, Choice: DEF, Raw: DEF },
  'lf_global.arxml': { Pos: SMALL, List: SMALL, Name: SMALL, Choice: SMALL, Raw: SMALL },
  'lf_map.arxml': { Pos: DEF, List: SMALL, Name: SMALL, Choice: DEF, Raw: WIDE },
};
const be = (v, n) => { const a = []; for (let k = n - 1; k >= 0; k--) a.push(Math.floor(v / 256 ** k) % 256); return a; };
const withLen = (n, body) => n ? [...be(body.length, n), ...body] : body;
// イベントごとのデータ（設定 lf のとき送られる形）
const BODY = {
  Pos: lf => withLen(lf.st, [0x01, 0x02, 0x07]),                                  // x=258 y=7
  List: lf => withLen(lf.arr, [0, 1, 0, 2, 0, 3]),                                 // [1,2,3]
  Name: lf => withLen(lf.str, [...Buffer.from('héllo')]),
  Choice: lf => withLen(lf.un, [...be(2, lf.sel), 0x12, 0x34]),                    // big=4660
  Raw: lf => withLen(lf.arr, [0, 9, 0, 8]),                                        // [9,8]
};
const someip = (eid, pl) => [0x20, 0x00, 0x80, eid, ...be(8 + pl.length, 4), 0, 1, 0, 1, 1, 1, 2, 0, ...pl];

module.exports = async t => {
  const p = await t.page();
  for (const [file, ev] of Object.entries(CASES)) {
    const msgs = Object.entries(ev).map(([e, lf], k) => [e, someip(k + 1, BODY[e](lf))]);
    const r = await p.evaluate(([txt, msgs]) => {
      const ax = parseARXML(txt), lf = ax.st.eth;
      return { lf: JSON.stringify({ lf: lf.lf, map: lf.lfMap, kinds: lf.lfKinds }), out: msgs.map(([e, m]) => {
        const msg = Uint8Array.from(m), d = ax.eth.get(u32be(msg, 0)); if (!d) return e + ': no def';
        const L = ethSignals(d, msg, false);
        return `${e}: ${L.map(x => x.sig.name + '=' + (x.text ?? x.phys)).join(', ')} | end ${L.end}/${L.len}`;
      }) };
    }, [fs.readFileSync(DATA(file), 'utf8'), msgs]);
    t.log(`--- ${file} ${r.lf}`); for (const l of r.out) t.log(l);
  }
  // 構造体の長さフィールドがあれば、定義より長い・短いデータも範囲で読み飛ばす（版の違い）
  const r = await p.evaluate(txt => {
    const ax = parseARXML(txt), d = ax.eth.get(0x20008001), f = pl => { const m = Uint8Array.from([0x20, 0, 0x80, 1, 0, 0, 0, 8 + pl.length, 0, 1, 0, 1, 1, 1, 2, 0, ...pl]); const L = ethSignals(d, m, false); return L.map(x => x.sig.name + '=' + x.phys).join(', ') + ` | end ${L.end}/${L.len}`; };
    return ['longer: ' + f([0, 5, 1, 2, 7, 0xAA, 0xBB]), 'shorter: ' + f([0, 2, 1, 2])];
  }, fs.readFileSync(DATA('lf_global.arxml'), 'utf8'));
  for (const l of r) t.log(l);
  // DB管理の表示
  await loadDb(p, DATA('lf_map.arxml'));
  await loadDb(p, DATA('lf_global.arxml'));
  const panel = () => p.evaluate(() => [...document.querySelectorAll('#dbList .dbr > div .hint')].map(e => e.textContent).join('\n'));
  t.log('db panel:\n' + await panel());
  await toggleLang(p); await p.evaluate(() => openDbPanel()); t.log('db panel (EN):\n' + await panel());
};
