// 信号の条件：成り立つ区間の数と長さ（別に計算した値）、トレースの絞り込み、前後への移動、書き間違いの知らせ方、グラフの移動
const { TD, loadDb, loadLog, toggleLang } = require('../lib');

module.exports = async t => {
  const p = await t.page({ width: 1440, height: 860 });
  await loadDb(p, TD('graph', 'many.dbc')); await loadLog(p, TD('graph', 'many.asc'));
  const set = async q => { await p.fill('#fCond', q); await p.press('#fCond', 'Enter'); await p.waitForTimeout(100); return `${q.padEnd(44)} | ${await p.textContent('#fCondInfo')} | ${await p.textContent('#fCount')}`; };
  // 「VehSpeed > 100 and Brake == 0」は ASC から別に計算すると 4.640〜8.701 s と 11.001〜11.080 s（計 4.140 s）
  for (const q of ['VehSpeed > 100', 'VehSpeed > 100 and Brake == 0', 'VehSpeed>100 && Brake==OFF', 'Gear == D', 'gear = d', 'Gear != P and Gear != D',
    '(VehSpeed>50 or EngRpm<1000) and !AbsActive', 'not (VehSpeed <= 100)', 'DoorFL', 'Powertrain.VehSpeed >= 110', 'VehSpeed > 0x6E',
    'Gear == X', 'Foo > 1', 'Speed > 1', 'VehSpeed >', 'VehSpeed > 100 )', '(VehSpeed > 1', '> 3', ''])
    t.log(await set(q));
  await set('VehSpeed > 100 and Brake == 0');
  t.log('first rows:', await p.evaluate(() => [...document.querySelectorAll('#trace .vrw')].slice(0, 3).map(r => r.children[1].innerText).join(' ')));
  for (const b of ['#fcNext', '#fcNext', '#fcNext', '#fcPrev']) { await p.click(b); await p.waitForTimeout(100); t.log(b, await p.textContent('#toast'), '| 時刻へ', await p.inputValue('#fJump')); }
  // 他のフィルタと組み合わせ
  await p.fill('#fId', '210'); await p.waitForTimeout(400); t.log('with ID 210:', await p.textContent('#fCount'));
  await p.fill('#fId', ''); await p.waitForTimeout(400);
  // グラフ
  await p.click('nav button[data-t=graph]');
  t.log('graph nav shown:', await p.isVisible('#gCondNav'), '| title:', await p.getAttribute('#gCondNav', 'title'));
  await p.click('#gFind'); await p.fill('#gFind', 'VehSpeed'); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.keyboard.press('Escape');
  await p.click('.gpre button[data-w="1"]'); await p.fill('#gT0', '0'); await p.fill('#gT1', '1'); await p.press('#gT1', 'Enter');
  await p.evaluate(() => { document.querySelector('#fJump').value = ''; });
  await p.click('#gc', { position: { x: 100, y: 40 } });
  t.log('cursor A:', await p.inputValue('#fJump'), '| range', await p.inputValue('#gT0'), '〜', await p.inputValue('#gT1'));
  for (const b of ['#gcNext', '#gcNext', '#gcNext', '#gcPrev']) { await p.click(b); await p.waitForTimeout(100); t.log(b, await p.textContent('#toast'), '|', await p.inputValue('#gT0'), '〜', await p.inputValue('#gT1')); }
  // 英語
  await toggleLang(p); await p.click('nav button[data-t=trace]');
  t.log('EN:', await p.textContent('#fCondInfo')); t.log('EN', await set('Foo > 1')); t.log('EN', await set('Gear == X'));
  // ログを読み直しても条件は残り、計算し直す
  await set('VehSpeed > 100'); await loadLog(p, TD('graph', 'many.asc')); t.log('after reload:', await p.textContent('#fCondInfo'), '|', await p.textContent('#fCount'));
  // Ethernet の信号（SOME/IP・PDU）も使える
  await loadDb(p, TD('ethernet', 'eth.arxml')); await loadLog(p, TD('ethernet', 'eth.blf'));
  await toggleLang(p);
  for (const q of ['speed > 10', 'VehicleSpeed.speed > 10 and gear == D', 'DoorFL == Open', 'BattVolt >= 12.6', 'VehicleInfo.Temp.Temp > 20'])
    t.log(await set(q));
};
