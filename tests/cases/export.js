// グラフの保存：値の CSV（ASC から別に計算した値と比べる）と画像（PNG の形と大きさ）
const fs = require('fs');
const { DATA, loadDb, loadLog, addSignal, waitToast } = require('../lib');

const ROWS = fs.readFileSync(DATA('long.asc'), 'utf8').split('\n').map(l => l.trim().split(/\s+/)).filter(x => x[2] === '300')
  .map(x => ({ t: +x[0], sp: parseInt(x[6], 16), rpm: parseInt(x[7], 16) * 25, fl: parseInt(x[8], 16) }));
// 区間 [a,b] の正解の CSV（全信号が同じメッセージなので、行はそのメッセージの時刻）
const expectCsv = (a, b, cols) => ['time_s,Engine.Speed [km/h],Engine.Rpm [rpm],Engine.Flag'].concat(ROWS.filter(r => r.t >= a - 1e-12 && r.t <= b + 1e-12)
  .map(r => [r.t.toFixed(6), r.sp, r.rpm, r.fl].join(','))).join('\n') + '\n';

async function download(p, click) {
  const [d] = await Promise.all([p.waitForEvent('download'), click()]);
  const f = await d.path(); return { name: d.suggestedFilename(), buf: fs.readFileSync(f) };
}
function png(buf) {
  const sig = buf.slice(0, 8).toString('hex') === '89504e470d0a1a0a';
  return `png=${sig} ${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
}

module.exports = async t => {
  const p = await t.page({ width: 1280, height: 760 });
  await loadDb(p, DATA('long.dbc')); await loadLog(p, DATA('long.asc'));
  await p.click('nav button[data-t=graph]');
  // 信号がないとき
  t.log('empty csv:', await waitToast(p, () => p.click('#gCsv')));
  for (const nm of ['Speed', 'Rpm', 'Flag']) await addSignal(p, null, nm);

  // 表示範囲 10〜12 s
  await p.fill('#gT0', '10'); await p.fill('#gT1', '12'); await p.press('#gT1', 'Enter');
  let r = await download(p, () => p.click('#gCsv'));
  const c1 = r.buf.toString('utf8');
  t.log('range csv:', r.name, c1.split('\n').length - 2, 'rows |', c1 === expectCsv(10, 12) ? 'matches ASC' : 'DIFFERS');
  if (c1 !== expectCsv(10, 12)) t.log(c1.split('\n').slice(0, 4).join(' / '));
  r = await download(p, () => p.click('#gPng'));
  const w0 = r.buf.readUInt32BE(16), h0 = r.buf.readUInt32BE(20);
  t.log('png:', r.name, png(r.buf), '| width = canvas width x dpr:', w0 === await p.evaluate(() => Math.round(document.querySelector('#gc').width)));

  // カーソル A・B
  const bb = await (await p.$('#gc')).boundingBox();
  await p.mouse.click(bb.x + bb.width * 0.3, bb.y + 60);
  await p.keyboard.down('Shift'); await p.mouse.click(bb.x + bb.width * 0.7, bb.y + 60); await p.keyboard.up('Shift');
  const [a, b] = await p.evaluate(() => { const m = /A ([\d.]+) s B ([\d.]+) s/.exec(document.querySelector('#gstat .gsh').innerText.replace(/\s+/g, ' ')); return [+m[1], +m[2]]; });
  r = await download(p, () => p.click('#gCsv'));
  const c2 = r.buf.toString('utf8'), e2 = expectCsv(Math.min(a, b), Math.max(a, b));
  t.log('cursor csv:', r.name, c2.split('\n').length - 2, 'rows |', c2 === e2 ? 'matches ASC' : 'DIFFERS');
  r = await download(p, () => p.click('#gPng'));
  t.log('png with cursor table:', png(r.buf), '| taller than without:', r.buf.readUInt32BE(20) > h0);

  // エクスポートメニューからも
  await p.click('#bExp'); r = await download(p, () => p.click('#menu [data-x=gcsv]'));
  t.log('menu csv same:', r.buf.toString('utf8') === c2);
  await p.click('#bExp'); r = await download(p, () => p.click('#menu [data-x=gpng]'));
  t.log('menu png:', png(r.buf).split(' ')[0]);

  // 隠した信号は入らない
  await p.uncheck('#gList input[data-v="2"]');
  r = await download(p, () => p.click('#gCsv'));
  t.log('header after hiding:', r.buf.toString('utf8').split('\n')[0]);
};
