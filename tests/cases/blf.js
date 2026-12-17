// BLF・ASC の読み込み（ブラウザなし、中核だけ）
// - gen/blf.py で作る BLF（圧縮・非圧縮・混在・途中で切れたもの・壊れたもの）を読み、件数や中身のハッシュを出す
// - 読み込みの区切りの大きさを変えても結果が同じか、進み具合が 0〜1 で増えていくかを見る
// - 同じフレームを書いた ASC と BLF で、読み込み結果が同じかを見る
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');

// 中身のハッシュ（使っている部分だけ。配列の確保の仕方が変わっても同じになる）
function dump(S) {
  const h = crypto.createHash('md5'), num = new Float64Array(5);
  for (let i = 0; i < S.n; i++) {
    num[0] = S.t[i]; num[1] = S.id[i]; num[2] = S.ch[i]; num[3] = S.fl[i]; num[4] = S.dlc[i];
    h.update(Buffer.from(num.buffer)); h.update(S.bytes(i));
  }
  return { n: S.n, meta: S.meta, t0: S.t0, t1: S.t1, hash: h.digest('hex').slice(0, 16) };
}
const fileOf = f => new File([fs.readFileSync(f)], path.basename(f));

module.exports = async t => {
  const C = t.core(), dir = path.join(t.tmp, 'blf');
  execFileSync('python3', [path.join(__dirname, '..', 'gen', 'blf.py'), dir]);
  for (const f of ['cont', 'mixed', 'raw', 'trunc', 'rawtrunc', 'notblf', 'hdronly', 'same'].map(n => n + '.blf')) {
    const file = fileOf(path.join(dir, f));
    let base = null, baseErr = null; const res = [];
    for (const ch of [0, 64, 997, 65536]) { // 0 = 既定の大きさ
      C.parseBLF.CHUNK = ch || undefined;
      const prog = []; let r = null, err = null;
      try { r = JSON.stringify(dump(await C.parseBLF(file, p => prog.push(p)))); } catch (e) { err = e.message; }
      if (!ch) { base = r; baseErr = err; }
      const ok = r === base && err === baseErr && prog.every((p, i) => p >= 0 && p <= 1 && (i === 0 || p >= prog[i - 1]));
      res.push(`${ch || 'default'}:${ok ? 'OK' : 'NG'}`);
    }
    delete C.parseBLF.CHUNK;
    t.log(f.padEnd(13), baseErr ? 'error=' + baseErr : base, res.join(' '));
  }
  // ASC と BLF の比較
  const A = await C.parseASC(fileOf(path.join(dir, 'same.asc'))), B = await C.parseBLF(fileOf(path.join(dir, 'same.blf')));
  let same = A.n === B.n, first = -1;
  for (let i = 0; same && i < A.n; i++) {
    const a = A.bytes(i), b = B.bytes(i);
    if (Math.abs(A.t[i] - B.t[i]) > 1e-6 || A.id[i] !== B.id[i] || A.ch[i] !== B.ch[i] || a.length !== b.length || a.some((x, j) => x !== b[j])) { same = false; first = i; }
  }
  t.log(`same.asc / same.blf: ${A.n} / ${B.n} frames, ${same ? 'identical' : 'DIFFERENT at ' + first}`);
};
