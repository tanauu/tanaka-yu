# 組み立ての確認用ログ（testdata/ethernet/reassembly.asc）を作る。使い方: python3 eth_asm.py <出力フォルダ>
# SOME/IP-TP（順不同・欠けあり）、TCP をまたぐ SOME/IP（欠けあり）、IPv4・IPv6 のフラグメント（順不同・欠けあり）
import struct, sys, os
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
def be16(v): return struct.pack('>H', v & 0xFFFF)
def be32(v): return struct.pack('>I', v & 0xFFFFFFFF)
MAC = {'A': bytes.fromhex('02000000000a'), 'B': bytes.fromhex('020000000014')}
IP = {'A': bytes([192, 168, 0, 10]), 'B': bytes([192, 168, 0, 20])}
IP6 = {'A': bytes.fromhex('fd000000000000000000000000000a0a'), 'B': bytes.fromhex('fd000000000000000000000000001414')}
FR = []
def add(t, src, l3, et=0x0800):
    dst = 'B' if src == 'A' else 'A'
    f = MAC[dst] + MAC[src] + be16(et) + l3
    FR.append((t, 1 if src == 'A' else 0, f + b'\0' * max(0, 60 - len(f))))
def ip4(src, proto, pl, ident=1, off=0, mf=False):
    dst = 'B' if src == 'A' else 'A'
    return struct.pack('>BBHHHBBH4s4s', 0x45, 0, 20 + len(pl), ident, (0x2000 if mf else 0) | (off // 8), 64, proto, 0, IP[src], IP[dst]) + pl
def ip6(src, nh, pl):
    dst = 'B' if src == 'A' else 'A'
    return struct.pack('>IHBB16s16s', 6 << 28, len(pl), nh, 64, IP6[src], IP6[dst]) + pl
def udph(sp, dp, pl): return struct.pack('>HHHH', sp, dp, 8 + len(pl), 0) + pl
def tcph(sp, dp, seq, pl, fl=0x18): return struct.pack('>HHIIBBHHH', sp, dp, seq, 1, 5 << 4, fl, 64240, 0, 0) + pl
def someip(mid, ses, mt, pl, cli=0): return be16(0x1234) + be16(mid) + be32(8 + len(pl)) + be16(cli) + be16(ses) + bytes([1, 1, mt, 0]) + pl
def tpseg(mid, ses, mt, off, more, seg, cli=0): return someip(mid, ses, mt | 0x20, be32(off | (1 if more else 0)) + seg, cli)
def vs(k): return be16(k * 1000) + bytes([k % 5, 1])  # VehicleSpeed: speed u16 (×0.01 km/h), gear, valid
def trace(n, s=0): return be32(n) + bytes((s + j) & 255 for j in range(n))  # Trace: 可変長配列（長さ 4 バイト）
t = 1.0
# --- 1. SOME/IP-TP: Trace（44 バイト）を 16・16・12 に分け、2 番目と 3 番目を入れ替えて送る
pl = trace(40)
for off, more in [(0, 1), (32, 0), (16, 1)]:
    add(t, 'A', ip4('A', 17, udph(30501, 30502, tpseg(0x8005, 1, 0x02, off, more, pl[off:off + 16])))); t += 0.001
# --- 2. SOME/IP-TP: SetMode の応答（result + 長い文字列）を 3 つに分けて順に。要求は普通の 1 フレーム
add(t, 'B', ip4('B', 17, udph(30502, 30501, someip(0x0001, 7, 0x00, bytes([3]), cli=0x10)))); t += 0.002
msg = 'TP response '.encode() + bytes(range(65, 65 + 26)) * 2
pl = bytes([0]) + be32(len(msg)) + msg
segs = [pl[o:o + 32] for o in range(0, len(pl), 32)]
for j, sg in enumerate(segs):
    add(t, 'A', ip4('A', 17, udph(30501, 30502, tpseg(0x0001, 7, 0x80, 32 * j, j < len(segs) - 1, sg, cli=0x10)))); t += 0.001
# --- 3. SOME/IP-TP の欠け: 3 つのうち真ん中がない
pl = trace(40, 100)
for off, more in [(0, 1), (32, 0)]:
    add(t, 'A', ip4('A', 17, udph(30501, 30502, tpseg(0x8005, 2, 0x02, off, more, pl[off:off + 16])))); t += 0.001
# --- 4. TCP をまたぐ SOME/IP: m1 を 2 つに分け、2 つ目に m1 の残り＋m2＋m3 の先頭、3 つ目に m3 の残り。3 つ目は再送も
m = [someip(0x8001, 10 + k, 0x02, vs(k + 1)) for k in range(3)]
seq = 1000
def seg(pl, again=False):
    global seq, t
    add(t, 'A', ip4('A', 6, tcph(30601, 30602, seq - (len(pl) if again else 0), pl))); t += 0.001
    if not again: seq += len(pl)
seg(m[0][:10]); seg(m[0][10:] + m[1] + m[2][:5]); seg(m[2][5:]); seg(m[2][5:], True)
# 中身のない ACK
add(t, 'B', ip4('B', 6, tcph(30602, 30601, 1, b'', 0x10))); t += 0.001
# --- 5. TCP の欠け: m4 の先頭だけ送って、次のセグメント（m4 の残り）を落とす。その次から m5 を読み直す
m4, m5 = someip(0x8001, 20, 0x02, vs(9)), someip(0x8001, 21, 0x02, vs(10))
seg(m4[:12]); seq += len(m4) - 12; seg(m5)
# --- 6. IPv4 フラグメント: Trace（1200 バイト）の UDP を 600 バイトずつ 3 つに分け、2・0・1 の順に
pl = udph(30501, 30502, someip(0x8005, 3, 0x02, trace(1200, 7)))
fr = [(o, pl[o:o + 600]) for o in range(0, len(pl), 600)]
for j in [2, 0, 1]:
    o, d = fr[j]; add(t, 'A', ip4('A', 17, d, ident=500, off=o, mf=j < len(fr) - 1)); t += 0.001
# --- 7. IPv6 フラグメント: Trace（300 バイト）を 2 つに
pl = udph(30501, 30502, someip(0x8005, 4, 0x02, trace(300, 9)))
for o, d, more in [(0, pl[:200], 1), (200, pl[200:], 0)]:
    add(t, 'A', ip6('A', 44, bytes([17, 0]) + be16(o | more) + be32(0x77) + d), et=0x86DD); t += 0.001
# --- 8. IPv4 フラグメントの欠け: 2 つのうち後ろがない
pl = udph(30501, 30502, someip(0x8005, 5, 0x02, trace(800, 1)))
add(t, 'A', ip4('A', 17, pl[:600], ident=501, off=0, mf=True)); t += 0.001
L = ['date Thu Dec 17 04:09:00.000 pm 2026', 'base hex  timestamps absolute', 'internal events logged', 'Begin Triggerblock Thu Dec 17 04:09:00.000 pm 2026', '   0.000000 Start of measurement']
for tt, d, f in FR: L.append('%11.6f ETH 1 %s %d:%s' % (tt, 'Tx' if d else 'Rx', len(f), f.hex().upper()))
L.append('End TriggerBlock')
open(os.path.join(OUT, 'reassembly.asc'), 'w').write('\n'.join(L) + '\n')
print('frames', len(FR))
