# Ethernet テストデータ

CAN log analyzer の Ethernet タブ（フレーム一覧・SOME/IP・DoIP）を確かめるための、架空のデータです。IP アドレスや VIN はすべて作り物です。

| ファイル | 内容 |
|---|---|
| `eth.arxml` | DB。SOME/IP のサービス定義（イベント・メソッド・フィールド）と、ヘッダーID付きの SoAd PDU 3 つ |
| `eth.blf` | ログ（BLF）。Ethernet 157 フレームと CAN 60 フレーム、0〜9 秒。zlib 圧縮のコンテナ入りで、Ethernet は ETHERNET_FRAME (71) と ETHERNET_FRAME_EX (120) の両方を含む |
| `eth.asc` | ログ（ASC）。`eth.blf` と同じ中身を `<時刻> ETH <Ch> <Rx/Tx> <長さ>:<16進データ>` の行で書いたもの |

ASC の Ethernet 行の書式は、実機の CANoe / CANalyzer の出力で確かめていません。実際のログで読めない行があれば、その行の例を教えてください。

## 手順

1. `CAN_log_analyzer_v2.1.html` を開き、「DB管理」で `eth.arxml` を追加する。「9 件の Ethernet 定義」と出れば読めている。
2. 「ログを開く」で `eth.blf`（または `eth.asc`）を読み込む。
3. 「Ethernet」タブを開き、上の「フレーム / SOME/IP / DoIP」で表示を切り替える。

## 期待される結果

### フレーム（157 件）

| プロトコル | 件数 | 中身 |
|---|---|---|
| SOME/IP | 99 | イベント・メソッド・フィールド。偶数番目の VehicleSpeed は VLAN 10 付き |
| SOME/IP-SD | 10 | OfferService 0x1234.0x0001（1 秒ごと） |
| PDU | 20 | SoAd PDU。1 つの UDP に PDU 0x101 と 0x102 が並ぶ |
| DoIP | 22 | UDP の VehicleAnnouncement 3 件と、TCP の診断 |
| TCP | 3 | DoIP 接続の SYN / SYN-ACK / ACK |
| ARP | 2 | 要求と応答 |
| ICMP | 1 | Echo request |

### SOME/IP（149 件）

| ID | 名前 | 値の例 |
|---|---|---|
| 1234.8001 | VehicleInfo.VehicleSpeed（構造体） | speed 0〜122.5 km/h、gear P/R/N/D、valid |
| 1234.8003 | VehicleInfo.Temp（フィールドの通知） | -5.0 degC から 3.7 ずつ増える |
| 1234.0002 | VehicleInfo.Temp.get | 応答で Temp = 21.5 degC、応答時間 4.20 ms |
| 1234.0001 | VehicleInfo.SetMode（メソッド） | 要求 mode、応答 result と msg（文字列）。3 回目は Error (E_NOT_OK) |
| 1234.8004 | VehicleInfo.Wheels（固定長の配列） | Wheels[0]〜[3] rpm |
| 1234.8005 | VehicleInfo.Trace（可変長の配列） | 要素数が 1〜5 に増える |
| 5678.0001 | BodyStatus_PDU（信号ベースの SOME/IP） | DoorFL（Closed/Ajar/Open）、LampOn、BodyVolt 12.00 V〜 |
| PDU 0x101 | Batt_PDU | BattVolt 12.50 V〜、BattCount |
| PDU 0x102 | Chg_PDU | ChgState 0/1/2 |
| 7777.8001 | （定義なし） | 「定義なし」と生データを表示 |

### DoIP（22 件）

テスター 0x0E80 → ECU 0x1001（TCP 13400）。

| 時刻 s | 内容 | 応答ms |
|---|---|---|
| 5.010 / 5.012 | RoutingActivation 要求 / 応答（successful） | |
| 5.100 → 5.121 | 10 03 → 50 03（P2=50ms） | 21.4 |
| 5.200 → 5.215 | 22 F190 → 62 F190 VIN。応答は 2 つの TCP セグメントに分かれ、再送も 1 つある | 15.0 |
| 5.300 → 5.301 → 5.650 | 31 01 FF00 → NRC 78 → 71 01 FF00 | 350.0 |
| 5.800 | 3E 80（応答なし） | |
| 6.000 → 6.011 | 2E F190 → NRC 13 | 10.9 |
| 6.200 → 6.201 | 未知の TA 0x2002 宛て → DiagnosticMessageNACK 03 | |

診断メッセージには DiagnosticMessageACK も並びます。

## decode_report.asc（「未解読の内訳」の確認用）

`eth.arxml` と一緒に読み込み、Ethernet タブの「未解読の内訳」を押すと、次のように分類されます（各 3 件）。

| 内容 | 出る欄 | 札 |
|---|---|---|
| 読めない ETH 行（1 件） | 1. ログの読み込み | ログ |
| UDP 42000 の PDU ID 0x999 | 3. 分類できなかった UDP/TCP | ARXML |
| UDP 30509 の SOME/IP（長さフィールドより短い。TP の分割に相当） | 3 | ツール未対応 |
| TCP 3496（TLS） | 3 | ツール未対応 |
| UDP 5000（ほかのプロトコル） | 3 | ツール未対応 |
| IP フラグメント | 3 | ツール未対応 |
| 1234.0001 の通知（イベントIDの最上位ビットが 0） | 4. 定義のない SOME/IP・PDU | ARXML |
| 1234.8099（サービスはあるがイベントがない） | 4 | ARXML |
| 4321.8001（サービスがない） | 4 | ARXML |
| 1234.8001 にデータが 2 バイト多い | 5. 長さが合わない | ARXML |
| 1234.8003 のデータが 1 バイトしかない | 5 | ARXML |
| PDU 0x101 が 2 バイト（ARXML では 6 バイト） | 5 | ARXML |
