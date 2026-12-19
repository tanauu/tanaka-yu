# 回帰テスト

`CAN_log_analyzer_v2.2.html` を実際にブラウザ（Chromium）で開いてログや DB を読み込み、表示や計算の結果を
`tests/expected/*.txt`（正解）と比べます。ツールを直したあとに実行して、ほかの機能が壊れていないかを確かめます。

## 準備（初回だけ）

Node.js 18 以降と Python 3 が必要です。リポジトリのフォルダで次を実行します。

```bash
npm install
```

```bash
npx playwright install chromium
```

## 実行

```bash
npm test
```

（`node tests/run.js` と同じです。）すべて一致すれば「すべて正解と一致」と出ます。違うところがあると、
テスト名と違う行（正解と結果）を表示し、結果の全文を保存した場所を示します。全部で 1 分ほどかかります。

| 使い方 | 内容 |
|---|---|
| `node tests/run.js graph eth` | 名前を指定して一部だけ実行 |
| `node tests/run.js --html 別の.html` | 別のファイル（古い版など）を対象にする |
| `node tests/run.js --update` | 今の結果を正解として保存する |

**`--update` は、結果の違いが意図どおり（機能を変えた・直した）と確かめてから使ってください。**
保存した `tests/expected/*.txt` の差分は、git で確認してからコミットします。

## テストの中身

| 名前 | 確かめること | 使うデータ |
|---|---|---|
| `blf` | BLF の読み込み（圧縮・非圧縮・混在・途中で切れたもの・BLF でないもの）。読み込みの区切りの大きさを変えても同じ結果か、進み具合が正しく増えるか。同じフレームを書いた ASC と BLF が同じ結果になるか | `gen/blf.py` で実行時に作る |
| `trace` | マルチプレクス信号、ID統計、診断の解読と応答時間 | `data/test.*` |
| `filters` | トレース・拡張ID・診断の ID フィルタ（範囲・除外・名前・上位桁の `*`）、PGN、ID統計の並べ替え | `data/filter.*`、`data/ext.asc` |
| `busload` | バス負荷：フレームのビット数（参照実装 `gen/canbits.py` の結果 `data/canbits.json` と比べる）、ログからのビットレート推定、ID統計タブの表（平均は参照実装の値と一致することを確認済み）、グラフ・検索・信号の条件での利用 | `testdata/graph`、`data/canbits.json` |
| `export` | グラフの保存：値の CSV（表示範囲・カーソル A〜B の区間とも、ASC から計算した値と完全一致）、PNG（形式と大きさ、カーソル表のぶん高くなること）、エクスポートメニューから、隠した信号を含めないこと | `data/long.*` |
| `lenfield` | SOME/IP の長さフィールドの大きさ：ARXML の変換設定（設定なし・1 種類だけ・2 種類＋要素ごとの割り当て）どおりに作ったデータを読めること、構造体の長さフィールドによる読み飛ばし、共用体、DB管理の表示（日本語・英語） | `data/lf_*.arxml` |
| `reassembly` | 組み立て：SOME/IP-TP（順不同・欠け、TP の応答の応答時間）、TCP をまたぐ SOME/IP（再送・欠けのあとの読み直し）、IPv4・IPv6 のフラグメント（順不同・欠け）。タブの表示、詳細、「未解読の内訳」 | `gen/eth_asm.py` → `testdata/ethernet/reassembly.asc` |
| `loading` | 読み込みの進み具合と中止：約 30 MB の ASC を作り、途中で「中止」・Esc・別のファイルを開く。中止したら前のログのまま、最後まで読めば件数が合うこと | テスト内で作る |
| `dbload` | DB（ARXML・DBC）の読み込みの表示と中止：フレーム 4,000 個の ARXML を作り、段階（ファイル → XML の解析 → 参照の整理 → 定義の取り出し）と % が出ること、複数ファイルの「n / m ファイル目」、中止すると何も追加しないこと、画面を止めずに読んだ結果が一気に読んだ結果と同じこと | テスト内で作る |
| `workspace` | 作業の保存と復元：DB 2 件（Ch と順番を変更）・フィルタ・グラフ 4 信号（非表示・バス負荷を含む）・表示範囲・カーソル・タブを作り、開き直して「復元」→ ログを開くと同じ画面に戻るか。英語の案内、別のログでの信号の引き継ぎ。「破棄」・DB の全削除・「ブラウザの保存を消す」で DB の中身までブラウザから消えるか。作業ファイルの保存（確認画面、DB の中身を入れる・入れない）と読み込み（ログの前・後どちらでも。中身なしのときは足りない DB の案内と、そろったら復元、「DB なしで続ける」）、ほかの JSON を断ること、ARXML の Ethernet 信号 | `data/long.*`、`testdata/graph/many.*`、`testdata/ethernet/eth.*` |
| `cond` | 信号の条件：成り立つ区間の数と長さ（ASC から別に計算した値と一致することを確認済み）、トレースの絞り込み、前後への移動、書き間違いの知らせ方、Ethernet の信号 | `testdata/graph`、`testdata/ethernet` |
| `container` | Container PDU の詳細表示と、グラフの各信号の値（別に計算した正解 `data/cont_exp.json` と比べる）。ARXML を分けたときの読み込み | `testdata/container`、`data/*.arxml` |
| `graph` | 範囲バー、2本カーソルと区間統計（ASC から計算した値も並べて出す）、段の高さ、表示中リストの操作、信号の検索 | `data/long.*`、`testdata/graph` |
| `i18n` | 英語表示で日本語が残らないか（ログの中身は除く）、言語の記憶 | 上のデータ、`testdata/ethernet` |
| `eth` | Ethernet：コンテナあり・なしの BLF と ASC で同じ結果か、SOME/IP の信号、DoIP、タブの表示と検索、グラフへの追加、「未解読の内訳」 | `testdata/ethernet`、`gen/eth.py` |

## ファイル

- `run.js`：実行と比較。読み込み時間のように毎回変わる値は、比べる前にそろえます。
- `lib.js`：共通の部品（ページを開く、DB・ログを読み込む、残っている日本語を探す など）。
- `cases/*.js`：テスト本体。`t.log(...)` で書いた行が結果になります。テストを足すときは、ここにファイルを作り、`--update` で正解を作ります。
- `data/`：テスト用の小さなログと DB。
- `gen/`：テストデータを作るスクリプト。
  - `blf.py`：`blf` テストの BLF と ASC（実行時に一時フォルダへ作ります）
  - `eth.py`：`testdata/ethernet` の `eth.blf`・`eth.asc` と、コンテナを使わない `eth_raw.blf`
  - `eth_report.py`：`testdata/ethernet/decode_report.asc`
  - `canbits.py`：CAN フレームのビット数の参照実装と、その結果 `data/canbits.json`
- `expected/`：正解。
