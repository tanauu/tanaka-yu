// バス負荷：フレームのビット数（別の参照実装 gen/canbits.py と比べる）、ビットレートの推定、ID統計タブの表、グラフ・検索・信号の条件での利用
// testdata/graph/many.asc（Ch1、500 kbit/s）の平均は、参照実装で計算すると 3.75 %（250 kbit/s なら 7.51 %）
const fs = require('fs');
const { TD, DATA, loadDb, loadLog, toggleLang } = require('../lib');

module.exports = async t => {
  const C = t.core();
  let bad = 0; const cs = JSON.parse(fs.readFileSync(DATA('canbits.json'), 'utf8'));
  for (const [id, ext, rtr, dlc, data, exp] of cs) {
    const r = C.canBits(id, (ext ? C.F_EXT : 0) | (rtr ? C.F_RTR : 0), dlc, Uint8Array.from(rtr ? [] : data))[0];
    if (r !== exp) { bad++; if (bad < 4) t.log('  mismatch', id, ext, rtr, dlc, data, r, exp); }
  }
  t.log(`canBits classic: ${cs.length} frames, ${bad ? bad + ' mismatches' : 'all match the reference'}`);
  t.log('canBits FD 64 B BRS:', C.canBits(0x100, C.F_FD | 8 /* BRS */, 15, new Uint8Array(64)), '| FD 8 B no BRS:', C.canBits(0x100, C.F_FD, 8, new Uint8Array(8)), '| error:', C.canBits(0, C.F_ERR, 0, new Uint8Array(0)));
  // ビットレートの推定（ASC の Length と BitCount から）
  const asc = ['date Sat Dec 12 10:00:00.000 am 2026', 'base hex  timestamps absolute', 'Begin Triggerblock Sat Dec 12 10:00:00.000 am 2026',
    ...[0, 1, 2].map(k => `   0.${k}00000 1  100             Rx   d 8 00 00 00 00 00 00 00 00  Length = 444000 BitCount = 111 ID = 256`),
    ...[0, 1, 2].map(k => `   0.${k}50000 2  200             Rx   d 2 00 00  Length = 130000 BitCount = 65 ID = 512`), 'End TriggerBlock'].join('\n');
  t.log('estimated bit rate:', (await C.parseASC(new File([asc], 'br.asc'))).meta.bitrate);

  const p = await t.page({ width: 1440, height: 860 });
  await loadDb(p, TD('graph', 'many.dbc')); await loadLog(p, TD('graph', 'many.asc'));
  await p.click('nav button[data-t=stats]'); await p.waitForTimeout(150);
  const row = () => p.$eval('#busload tbody tr', r => [...r.cells].map((c, i) => i === 1 ? c.querySelector('select').selectedOptions[0].textContent + ' ' + c.querySelector('.dim').textContent : c.innerText.trim()).join(' | '));
  t.log('100 ms:', await row());
  await p.selectOption('#busW', '1'); t.log('1 s:', await row());
  await p.selectOption('#busW', '0.01'); t.log('10 ms:', await row());
  await p.selectOption('#busload [data-br="1"]', '250000'); t.log('250 kbit/s:', await row());
  await p.click('#busload [data-bg="1"]'); await p.waitForTimeout(150);
  t.log('graph:', (await p.$eval('#gList', e => e.innerText)).replace(/\s+/g, ' '), '| tab', await p.$eval('nav button[aria-selected=true]', e => e.dataset.t));
  await p.click('#gFind'); await p.fill('#gFind', 'busload'); await p.waitForTimeout(100); t.log('search:', (await p.textContent('#gHits')));
  await p.keyboard.press('Escape');
  await p.click('nav button[data-t=trace]'); await p.fill('#fCond', 'BusLoad_Ch1 > 19'); await p.press('#fCond', 'Enter'); await p.waitForTimeout(100);
  t.log('condition:', await p.textContent('#fCondInfo'));
  await p.click('nav button[data-t=stats]'); await p.click('#busload [data-bt]'); await p.waitForTimeout(150);
  t.log('time of max link → trace:', await p.$eval('nav button[aria-selected=true]', e => e.dataset.t), await p.$eval('#trace .vrw.sel', e => e.children[1].innerText));
  await toggleLang(p); await p.click('nav button[data-t=stats]');
  t.log('EN head:', (await p.$eval('#busload .blh', e => e.innerText)).replace(/\s+/g, ' '));
};
