// 作業状態の保存と復元：ブラウザへの自動保存 → 開き直して「復元」、破棄、作業ファイルへの保存と読み込み、別のログを開いたときの信号の引き継ぎ
const fs = require('fs'), path = require('path');
const { DATA, TD, loadDb, loadLog, waitToast, addSignal, toggleLang } = require('../lib');

// 画面から見える作業の状態（DB・フィルタ・グラフ・表示範囲・カーソル・タブ）
const snap = p => p.evaluate(() => {
  const v = id => { const e = document.getElementById(id); return e.type === 'checkbox' ? e.checked : e.value; };
  const f = ['fId', 'fCh', 'fDir', 'fTyp', 'fData', 'fCond', 'eId', 'ePgn', 'dIds', 'dFc', 'dKind', 'xQ', 'xProto'].map(id => id + '=' + v(id)).join(' ');
  const db = [...document.querySelectorAll('#dbList .dbr')].map(r => r.querySelector('b').textContent + (r.querySelector('select') ? ' ch' + r.querySelector('select').value : '')).join(' / ');
  const ser = [...document.querySelectorAll('#gList .ser')].map(r => (r.classList.contains('off') ? '(hidden) ' : '') + r.innerText.replace(/\s+/g, ' ').trim()).join(' / ');
  const st = document.querySelector('#gstat'), cur = st.hidden ? 'none' : st.querySelector('.gsh').innerText.replace(/\s+/g, ' ');
  return [`tab: ${document.querySelector('nav button[aria-selected=true]').dataset.t}`, `db: ${db}`, `filters: ${f}`,
    `count: ${document.querySelector('#fCount').textContent}`, `graph: ${ser}`, `range: ${v('gT0')} 〜 ${v('gT1')}`, `cursors: ${cur}`].join('\n');
});
const banner = p => p.evaluate(() => { const b = document.querySelector('#wsb'); return b.hidden ? '(no banner)' : b.innerText.replace(/\s+/g, ' ').replace(/\([^()]*\d:\d\d[^()]*\)/, '(date)'); });
const saved = p => p.waitForTimeout(2000); // 自動保存は 1.5 秒ごと
const openDbPanel = async p => { await p.click('#bDbc'); await p.waitForTimeout(50); };

module.exports = async t => {
  // 1) 作業を作る：DB 2 件（Ch と順番を変える）、フィルタ、グラフ 4 信号（1 本は非表示）、表示範囲とカーソル
  const p = await t.page({ width: 1280, height: 760 });
  t.log('first start:', await banner(p));
  await loadDb(p, DATA('long.dbc')); await loadDb(p, TD('graph', 'many.dbc'));
  await openDbPanel(p);
  await p.selectOption('#dbList select[data-c="0"]', '1');      // long.dbc → Ch1
  await p.click('#dbList button[data-u="1"]');                  // many.dbc を上へ
  await p.keyboard.press('Escape');
  await loadLog(p, DATA('long.asc'));
  await p.fill('#fId', '300'); await p.fill('#fCond', 'Speed > 150'); await p.press('#fCond', 'Enter');
  await p.click('nav button[data-t=diag]'); await p.fill('#dIds', '7E0'); await p.check('#dFc');
  await p.click('nav button[data-t=graph]');
  for (const nm of ['Speed', 'Rpm']) await addSignal(p, 'Engine', nm);
  await p.selectOption('#gMsg', 'b:1'); await p.click('#gAdd');
  await addSignal(p, 'Engine', 'Flag');
  await p.click('#gList input[data-v="1"]');                    // Rpm を非表示
  await p.fill('#gT0', '10'); await p.fill('#gT1', '12'); await p.press('#gT1', 'Enter');
  const bb = await (await p.$('#gc')).boundingBox();
  await p.mouse.click(bb.x + bb.width * 0.3, bb.y + 60);
  await p.keyboard.down('Shift'); await p.mouse.click(bb.x + bb.width * 0.6, bb.y + 60); await p.keyboard.up('Shift');
  await openDbPanel(p); const before = await snap(p); await p.keyboard.press('Escape');
  t.log('--- work\n' + before);
  await saved(p);

  // 作業ファイルにも保存しておく
  const dl = p.waitForEvent('download');
  await p.click('#bExp'); await p.click('#menu button[data-x=wsave]');
  const d = await dl, wf = path.join(t.tmp, d.suggestedFilename()); await d.saveAs(wf);
  const W = JSON.parse(fs.readFileSync(wf, 'utf8'));
  t.log('work file:', d.suggestedFilename(), '| log', W.log, '| files', W.files.map(x => x.name + ' ' + x.txt.length).join(', '),
    '| dbs', W.dbs.map(x => x.name + ' ch' + x.ch).join(', '), '| signals', W.g.ser.length);

  // 2) 開き直す → 案内 → 復元（ログはまだ）→ ログを開く
  await p.reload(); await p.waitForTimeout(300);
  t.log('reopen:', await banner(p));
  await toggleLang(p); t.log('reopen (en):', await banner(p)); await toggleLang(p);
  t.log('restore:', await waitToast(p, () => p.click('#wsYes')));
  t.log('after restore:', await banner(p));
  await openDbPanel(p); t.log('--- restored before the log\n' + await snap(p)); await p.keyboard.press('Escape');
  t.log('log:', await loadLog(p, DATA('long.asc')));
  await openDbPanel(p); const after = await snap(p); await p.keyboard.press('Escape');
  t.log('--- restored\n' + after);
  t.log('same as before:', after === before ? 'yes' : 'NO');
  t.log('banner:', await banner(p));

  // 3) 別のログを開いても、同じ信号を引き継ぐ（無い信号は数だけ伝える）
  t.log('other log:', await loadLog(p, TD('graph', 'many.asc')));
  t.log('signals:', await p.evaluate(() => [...document.querySelectorAll('#gList .ser')].map(r => r.innerText.replace(/\s+/g, ' ').trim()).join(' / ')));

  // 4) 破棄すると、次は案内が出ない
  await saved(p); await p.reload(); await p.waitForTimeout(300);
  t.log('reopen 2:', await banner(p));
  t.log('discard:', await waitToast(p, () => p.click('#wsNo')));
  await saved(p); await p.reload(); await p.waitForTimeout(300);
  t.log('reopen 3:', await banner(p), '| DB', await p.textContent('#nDb'));

  // 5) 別のブラウザ（保存なし）で作業ファイルを開く：ログを開いてから読み込んでも、先に読み込んでも同じになる
  const q = await t.page({ width: 1280, height: 760 });
  t.log('file first:', await waitToast(q, () => q.setInputFiles('#iWs', wf)));
  t.log('log:', await loadLog(q, DATA('long.asc')));
  await openDbPanel(q); const a2 = await snap(q); await q.keyboard.press('Escape');
  t.log('same as before:', a2 === before ? 'yes' : 'NO\n' + a2);
  const r = await t.page({ width: 1280, height: 760 });
  await loadLog(r, DATA('long.asc'));
  t.log('log first, then file:', await waitToast(r, () => r.setInputFiles('#iWs', wf)));
  await openDbPanel(r); const a3 = await snap(r); await r.keyboard.press('Escape');
  t.log('same as before:', a3 === before ? 'yes' : 'NO\n' + a3);
  // ほかの JSON は読み込まない
  const bad = path.join(t.tmp, 'other.json'); fs.writeFileSync(bad, '{"a":1}');
  t.log('other json:', await waitToast(r, () => r.setInputFiles('#iWs', bad)));

  // 6) ARXML（CAN のバスと Ethernet の定義が 1 ファイル）：Ethernet の信号も作業ファイルで戻る
  const e = await t.page({ width: 1280, height: 760 });
  await loadDb(e, TD('ethernet', 'eth.arxml')); await loadLog(e, TD('ethernet', 'eth.asc'));
  await e.click('nav button[data-t=graph]');
  const ev = await e.evaluate(() => [...document.querySelectorAll('#gMsg option')].filter(o => o.value.startsWith('e:')).map(o => o.value));
  for (const v of ev.slice(0, 2)) { await e.selectOption('#gMsg', v); await e.click('#gAdd'); }
  await openDbPanel(e); const eb = await snap(e); await e.keyboard.press('Escape');
  t.log('--- ethernet work\n' + eb);
  const dl2 = e.waitForEvent('download'); await e.click('#bExp'); await e.click('#menu button[data-x=wsave]');
  const d2 = await dl2, wf2 = path.join(t.tmp, 'eth_work.json'); await d2.saveAs(wf2);
  const e2 = await t.page({ width: 1280, height: 760 });
  await waitToast(e2, () => e2.setInputFiles('#iWs', wf2)); await loadLog(e2, TD('ethernet', 'eth.asc'));
  await openDbPanel(e2); const ea = await snap(e2); await e2.keyboard.press('Escape');
  t.log('same as before:', ea === eb ? 'yes' : 'NO\n' + ea);
};
