// 読み込みの進み具合と中止：中止すると前のログのまま、Esc でも中止、読み込み中に別のファイルを開くと前のほうは中止
const fs = require('fs'), path = require('path');
const { DATA, loadLog, waitToast } = require('../lib');

module.exports = async t => {
  // 大きめの ASC（約 30 MB）
  const big = path.join(t.tmp, 'big.asc'), L = ['date Thu Dec 17 04:09:00.000 pm 2026', 'base hex  timestamps absolute', 'Begin Triggerblock'];
  for (let k = 0; k < 500000; k++) L.push(`${(k * 0.001).toFixed(6).padStart(11)} 1  ${(0x100 + k % 16).toString(16)}             Rx   d 8 ${[k & 255, 1, 2, 3, 4, 5, 6, 7].map(v => v.toString(16).padStart(2, '0')).join(' ')}`);
  fs.writeFileSync(big, L.join('\n') + '\nEnd TriggerBlock\n');
  const p = await t.page();
  const count = () => p.textContent('#fCount').catch(() => '');
  t.log('small:', await loadLog(p, DATA('test.asc')), '|', await count());
  // 途中（5% 以上）で act を実行する。ページの中で見張るので、読み込みが速くても取り逃がさない
  const midway = (act, txt) => p.evaluate(([act, txt]) => new Promise((res, rej) => {
    const go = () => {
      const e = document.querySelector('#ldp'), pc = parseInt(document.querySelector('#ldPct').textContent);
      if (e.hidden || !(pc >= 5)) return false;
      const m = { pct: pc, info: document.querySelector('#ldInfo').textContent, name: document.querySelector('#ldName').textContent, btn: !document.querySelector('#ldCancel').hidden };
      if (act === 'cancel') document.querySelector('#ldCancel').click();
      else if (act === 'esc') dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      else { const dt = new DataTransfer(); dt.items.add(new File([txt], 'filter.asc')); const inp = document.querySelector('#iLog'); inp.files = dt.files; inp.dispatchEvent(new Event('change')); }
      res(m); return true;
    };
    const ob = new MutationObserver(() => { if (go()) ob.disconnect(); });
    ob.observe(document.querySelector('#ldp'), { subtree: true, childList: true, characterData: true, attributes: true });
    setTimeout(() => { ob.disconnect(); rej(new Error('panel not seen')); }, 30000);
  }), [act, txt || '']);
  const run = async (act, txt) => { let m; const r = await waitToast(p, async () => { const w = midway(act, txt); await p.setInputFiles('#iLog', big); m = await w; }); return [m, r]; };
  let [m, r] = await run('cancel');
  t.log('panel:', m.name, '| % in 5..99:', m.pct >= 5 && m.pct < 100, '| cancel shown:', m.btn, '| info shape:', /MB \/ [\d.]+ MB · [\d,]+ 件/.test(m.info));
  t.log('cancel button:', r, '|', await count(), '| panel hidden:', await p.$eval('#ldp', e => e.hidden));
  [m, r] = await run('esc'); t.log('escape:', r, '|', await count());
  [m, r] = await run('other', fs.readFileSync(DATA('filter.asc'), 'utf8')); t.log('other file:', r.replace(/[\d.]+ 秒/, 'N 秒'), '|', await count());
  // 最後まで
  t.log('full:', (await loadLog(p, big)).replace(/[\d.]+ 秒/, 'N 秒'), '|', await count(), '| panel hidden:', await p.$eval('#ldp', e => e.hidden));
};
