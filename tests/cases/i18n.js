// 日本語 / 英語の切り替え。英語表示で日本語が残らないこと（ログの中身は除く）、選んだ言語が次回も使われること
const { DATA, TD, loadDb, loadLog, jpLeft, toggleLang, addSignal } = require('../lib');

module.exports = async t => {
  const p = await t.page({ width: 1280, height: 760 });
  const lang = () => p.evaluate(() => document.documentElement.lang);
  t.log('initial lang:', await lang());
  await toggleLang(p); t.log('after click:', await lang());
  t.log('JP left (empty):', await jpLeft(p));
  t.log('db toast:', await loadDb(p, DATA('test.dbc')));
  t.log('log toast:', await loadLog(p, DATA('test.asc')));
  await p.click('#trace .vrw[data-i="3"]');
  for (const tab of ['ext', 'stats', 'diag']) { await p.click(`nav button[data-t=${tab}]`); await p.waitForTimeout(150); if (tab === 'diag') await p.click('#diag .vrw[data-i="0"]'); }
  t.log('JP left (log):', (await jpLeft(p)).filter(x => !/^\(?[0-9A-F ]+$/.test(x)));
  await loadDb(p, DATA('long.dbc')); await loadLog(p, DATA('long.asc'));
  await p.click('nav button[data-t=graph]');
  for (const nm of ['Speed', 'Rpm']) await addSignal(p, null, nm);
  await p.fill('#gT0', '10'); await p.fill('#gT1', '12'); await p.press('#gT1', 'Enter');
  const bb = await (await p.$('#gc')).boundingBox();
  await p.mouse.click(bb.x + bb.width * 0.3, bb.y + 60); await p.keyboard.down('Shift'); await p.mouse.click(bb.x + bb.width * 0.7, bb.y + 60); await p.keyboard.up('Shift');
  t.log('gWid:', await p.textContent('#gWid'), '| gstat head:', await p.evaluate(() => [...document.querySelectorAll('#gstat th')].map(x => x.textContent).join(',')));
  await p.click('#gFind'); await p.fill('#gFind', 'qqq'); await p.waitForTimeout(150); t.log('search none:', await p.textContent('#gHits'));
  await p.fill('#gFind', ''); await p.keyboard.press('Escape');
  t.log('JP left (graph):', await jpLeft(p));
  // Ethernet
  await loadDb(p, TD('ethernet', 'eth.arxml')); await loadLog(p, TD('ethernet', 'eth.blf'));
  for (const m of ['f', 's', 'd']) { await p.click('nav button[data-t=eth]'); await p.click(`#eMode button[data-m=${m}]`); await p.click(`#x${m.toUpperCase()} .vrw >> nth=3`); }
  t.log('eth bar:', (await p.$eval('#t-eth .bar', e => e.innerText)).replace(/\s+/g, ' '));
  await p.click('#xRep'); await p.waitForTimeout(150);
  t.log('JP left (eth):', (await jpLeft(p)).filter(x => !/^(DoorFL|Ajar)/.test(x)));
  // 日本語に戻す・次回も同じ言語
  await toggleLang(p);
  t.log('back:', await lang(), '| gWid:', await p.textContent('#gWid'), '| series kept:', await p.evaluate(() => document.querySelectorAll('#gList .ser').length));
  await toggleLang(p); await p.reload(); await p.waitForTimeout(300); t.log('reload (EN chosen):', await lang(), '|', await p.textContent('nav button[data-t=stats]'));
  await toggleLang(p); await p.reload(); await p.waitForTimeout(300); t.log('reload (JA chosen):', await lang(), '|', await p.textContent('nav button[data-t=stats]'));
};
