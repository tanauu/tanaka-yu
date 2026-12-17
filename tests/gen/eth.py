# Ethernet のテストデータ（testdata/ethernet の eth.blf・eth_raw.blf・eth.asc）を作る。使い方: python3 eth.py <出力フォルダ>
import struct, zlib, sys, os
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
def be16(v): return struct.pack('>H', v & 0xFFFF)
def be32(v): return struct.pack('>I', v & 0xFFFFFFFF)
MAC = {'A': bytes.fromhex('02000000000a'), 'B': bytes.fromhex('020000000014'), 'T': bytes.fromhex('020000000064'), 'MC': bytes.fromhex('01005e74e0f5'), 'BC': b'\xff' * 6}
IP = {'A': bytes([192, 168, 0, 10]), 'B': bytes([192, 168, 0, 20]), 'T': bytes([192, 168, 0, 100]), 'MC': bytes([224, 244, 224, 245]), 'BC': bytes([255] * 4)}
ipid = [0]
def csum(b):
    if len(b) % 2: b += b'\0'
    s = sum(struct.unpack('>%dH' % (len(b) // 2), b)); s = (s & 0xFFFF) + (s >> 16); s = (s & 0xFFFF) + (s >> 16)
    return (~s) & 0xFFFF
def ip4(src, dst, proto, pl):
    ipid[0] += 1
    h = bytearray(struct.pack('>BBHHHBBH4s4s', 0x45, 0, 20 + len(pl), ipid[0], 0x4000, 64, proto, 0, IP[src], IP[dst]))
    h[10:12] = be16(csum(bytes(h)))
    return bytes(h) + pl
def udp(src, dst, sp, dp, pl): return ip4(src, dst, 17, struct.pack('>HHHH', sp, dp, 8 + len(pl), 0) + pl)
def tcp(src, dst, sp, dp, seq, ack, fl, pl=b''): return ip4(src, dst, 6, struct.pack('>HHIIBBHHH', sp, dp, seq, ack, 5 << 4, fl, 64240, 0, 0) + pl)
def eth(src, dst, et, pl, vlan=None):
    f = MAC[dst] + MAC[src] + (be16(0x8100) + be16(vlan) if vlan is not None else b'') + be16(et) + pl
    return f + b'\0' * max(0, 60 - len(f))
FR = []  # (t, ch, dir, frame)
def add(t, src, dst, l3, et=0x0800, vlan=None, ch=1, d=None):
    FR.append((t, ch, (1 if src in ('A', 'T') else 0) if d is None else d, eth(src, dst, et, l3, vlan)))
def someip(svc, mid, cli, ses, mt, pl, rc=0): return be16(svc) + be16(mid) + be32(8 + len(pl)) + be16(cli) + be16(ses) + bytes([1, 1, mt, rc]) + pl
# --- SOME/IP-SD OfferService (service 0x1234 inst 1) every 1 s
for k in range(10):
    ent = bytes([1, 0, 0, 0x10]) + be16(0x1234) + be16(1) + bytes([1]) + bytes([0, 0, 3]) + be32(0)
    opt = be16(9) + bytes([4, 0]) + IP['A'] + bytes([0, 17]) + be16(30501)
    sd = bytes([0xC0, 0, 0, 0]) + be32(len(ent)) + ent + be32(len(opt)) + opt
    add(0.05 + k, 'A', 'MC', udp('A', 'MC', 30490, 30490, someip(0xFFFF, 0x8100, 0, k + 1, 0x02, sd)))
# --- event 0x8001 VehicleSpeed {speed u16 *0.01 km/h, gear u8 (VT), valid bool} every 100 ms, VLAN 10 on every other frame
for k in range(50):
    pl = be16(k * 250) + bytes([k // 10 % 5, 1 if k % 7 else 0])
    add(0.1 + k * 0.1, 'A', 'B', udp('A', 'B', 30501, 30502, someip(0x1234, 0x8001, 0, k + 1, 0x02, pl)), vlan=10 if k % 2 else None)
# --- field Temp (sint16 *0.1 degC): notifier 0x8003 every 500 ms, GET 0x0002 once
for k in range(10):
    add(0.3 + k * 0.5, 'A', 'B', udp('A', 'B', 30501, 30502, someip(0x1234, 0x8003, 0, k + 1, 0x02, be16(-50 + k * 37))))
add(2.0, 'B', 'A', udp('B', 'A', 30502, 30501, someip(0x1234, 0x0002, 0x22, 1, 0x00, b'')))
add(2.0042, 'A', 'B', udp('A', 'B', 30501, 30502, someip(0x1234, 0x0002, 0x22, 1, 0x80, be16(215))))
# --- array event 0x8004 Wheels uint16[4] rpm, vector event 0x8005 Trace (dynamic uint8 array), string in method response
for k in range(5):
    add(1.15 + k, 'A', 'B', udp('A', 'B', 30501, 30502, someip(0x1234, 0x8004, 0, k + 1, 0x02, b''.join(be16(1000 + 10 * k + w) for w in range(4)))))
    v = bytes(range(k + 1))
    add(1.16 + k, 'A', 'B', udp('A', 'B', 30501, 30502, someip(0x1234, 0x8005, 0, k + 1, 0x02, be32(len(v)) + v)))
# --- method 0x0001 SetMode: IN mode u8 / OUT result u8 + msg string
for k, mode in enumerate([1, 2, 9]):
    t = 3.0 + k
    add(t, 'B', 'A', udp('B', 'A', 30502, 30501, someip(0x1234, 0x0001, 0x22, 10 + k, 0x00, bytes([mode]))))
    if mode == 9:
        add(t + 0.0031, 'A', 'B', udp('A', 'B', 30501, 30502, someip(0x1234, 0x0001, 0x22, 10 + k, 0x81, b'', rc=1)))
    else:
        s = ('mode %d ok' % mode).encode()
        add(t + 0.0025 + k * 0.001, 'A', 'B', udp('A', 'B', 30501, 30502, someip(0x1234, 0x0001, 0x22, 10 + k, 0x80, bytes([0]) + be32(len(s) + 3) + b'\xef\xbb\xbf' + s)))
# --- signal-based SOME/IP (classic): header ID 0x56780001 -> BodyStatus_PDU (4 bytes after the 16-byte header)
for k in range(20):
    door = k % 4; lamp = (k // 4) % 2
    pl = bytes([(door << 6) | (lamp << 5), 0x00]) + be16(1200 + k * 5)
    add(0.2 + k * 0.25, 'B', 'A', udp('B', 'A', 30600, 30600, someip(0x5678, 0x0001, 0, k + 1, 0x02, pl)))
# --- SoAd PDU (not SOME/IP): ID 0x00000101 BattPdu 6 bytes + ID 0x00000102 in the same datagram
for k in range(20):
    p1 = be16(1250 + k) + be16(0) + bytes([k, 0x55])
    p2 = bytes([k % 3])
    add(0.25 + k * 0.25, 'B', 'A', udp('B', 'A', 42000, 42000, be32(0x101) + be32(len(p1)) + p1 + be32(0x102) + be32(len(p2)) + p2))
# --- unknown SOME/IP service (no ARXML), ARP, ICMP
add(0.07, 'B', 'A', udp('B', 'A', 30700, 30700, someip(0x7777, 0x8001, 0, 1, 0x02, b'\x01\x02\x03')))
add(0.01, 'T', 'BC', struct.pack('>HHBBH', 1, 0x0800, 6, 4, 1) + MAC['T'] + IP['T'] + b'\0' * 6 + IP['B'], et=0x0806)
add(0.0102, 'B', 'T', struct.pack('>HHBBH', 1, 0x0800, 6, 4, 2) + MAC['B'] + IP['B'] + MAC['T'] + IP['T'], et=0x0806)
icmp = bytearray(b'\x08\x00\x00\x00\x00\x01\x00\x01' + b'abcdefgh'); icmp[2:4] = be16(csum(bytes(icmp)))
add(0.02, 'T', 'B', ip4('T', 'B', 1, bytes(icmp)))
# --- DoIP over UDP: vehicle announcement x3
VIN = b'JTDKN3DU0A0123456'
for k in range(3):
    va = VIN + be16(0x1001) + bytes.fromhex('020000000014') + bytes.fromhex('000000000001') + b'\0'
    add(0.03 + k * 0.5, 'B', 'BC', udp('B', 'BC', 13400, 13400, bytes([2, 0xFD]) + be16(4) + be32(len(va)) + va))
# --- DoIP over TCP: tester 0x0E80 -> entity 0x1001
def dm(ty, body): return bytes([2, 0xFD]) + be16(ty) + be32(len(body)) + body
SA, TA = 0x0E80, 0x1001
def diag(sa, ta, u): return dm(0x8001, be16(sa) + be16(ta) + u)
def ack(sa, ta, u): return dm(0x8002, be16(sa) + be16(ta) + b'\x00' + u[:2])
st = {'T': 1000, 'B': 5000}
def seg(t, src, pl, fl=0x18):
    dst = 'B' if src == 'T' else 'T'
    sp, dp = (50000, 13400) if src == 'T' else (13400, 50000)
    add(t, src, dst, tcp(src, dst, sp, dp, st[src], st[dst], fl, pl))
    st[src] += len(pl) + (1 if fl & 2 else 0)
add(5.0, 'T', 'B', tcp('T', 'B', 50000, 13400, st['T'], 0, 0x02)); st['T'] += 1
add(5.0003, 'B', 'T', tcp('B', 'T', 13400, 50000, st['B'], st['T'], 0x12)); st['B'] += 1
seg(5.0005, 'T', b'', 0x10)
seg(5.01, 'T', dm(0x0005, be16(SA) + b'\x00' + b'\0' * 4))
seg(5.012, 'B', dm(0x0006, be16(SA) + be16(TA) + b'\x10' + b'\0' * 4))
u = bytes([0x10, 0x03]); seg(5.1, 'T', diag(SA, TA, u))
seg(5.1011, 'B', ack(TA, SA, u)); seg(5.1214, 'B', diag(TA, SA, bytes([0x50, 0x03, 0x00, 0x32, 0x01, 0xF4])))
u = bytes([0x22, 0xF1, 0x90]); seg(5.2, 'T', diag(SA, TA, u))
resp = diag(TA, SA, bytes([0x62, 0xF1, 0x90]) + VIN)
seg(5.2010, 'B', ack(TA, SA, u) + resp[:10])           # ACK and the start of the response in one segment
seg(5.2150, 'B', resp[10:])                             # rest of the response
st['B'] -= len(resp[10:]); seg(5.2160, 'B', resp[10:])  # retransmission: dropped by the reassembly
u = bytes([0x31, 0x01, 0xFF, 0x00]); seg(5.3, 'T', diag(SA, TA, u))
seg(5.301, 'B', ack(TA, SA, u) + diag(TA, SA, bytes([0x7F, 0x31, 0x78])))
seg(5.65, 'B', diag(TA, SA, bytes([0x71, 0x01, 0xFF, 0x00, 0x00])))
u = bytes([0x3E, 0x80]); seg(5.8, 'T', diag(SA, TA, u)); seg(5.8008, 'B', ack(TA, SA, u))
u = bytes([0x2E, 0xF1, 0x90, 0x00]); seg(6.0, 'T', diag(SA, TA, u)); seg(6.0011, 'B', ack(TA, SA, u)); seg(6.0109, 'B', diag(TA, SA, bytes([0x7F, 0x2E, 0x13])))
seg(6.2, 'T', diag(SA, 0x2002, bytes([0x10, 0x01]))); seg(6.2009, 'B', dm(0x8003, be16(TA) + be16(SA) + b'\x03' + b'\x10\x01'))
FR.sort(key=lambda r: r[0])
# --- CAN frames to mix in
CAN = [(0.005 + k * 0.1, 1, 0x100, bytes([k & 255, 0x11, 0x22, 0x33])) for k in range(60)]
# ---------- BLF ----------
def obj(ot, body, ts, pad=True):
    os_ = 32 + len(body)
    o = b'LOBJ' + struct.pack('<HHII', 32, 1, os_, ot) + struct.pack('<IHHQ', 2, 0, 0, int(round(ts * 1e9))) + body
    return o + (b'\0' * (os_ % 4) if pad else b'')
def blf_can(t, ch, i, d): return obj(1, struct.pack('<HBBI', ch, 0, len(d), i) + d + b'\0' * (8 - len(d)), t)
def blf_ex(t, ch, d, f):  # ETHERNET_FRAME_EX (120): no padding
    return obj(120, struct.pack('<HHHHQIHHII', 32, 0, ch, ch, 0, 0, d, len(f), 0, 0) + f, t, pad=False)
def blf_71(t, ch, d, f):  # ETHERNET_FRAME (71): MACs / VLAN / EtherType in separate fields
    dst, src = f[:6], f[6:12]; o = 12; tpid = tci = 0
    if f[12:14] == b'\x81\x00': tpid, tci = 0x8100, struct.unpack('>H', f[14:16])[0]; o = 16
    et = struct.unpack('>H', f[o:o + 2])[0]; pl = f[o + 2:]
    return obj(71, src + struct.pack('<H', ch) + dst + struct.pack('<HHHHH', d, et, tpid, tci, len(pl)) + b'\0' * 8 + pl, t)
def header(cnt):
    h = b'LOGG' + struct.pack('<I', 144) + b'\0' * 24 + struct.pack('<I', cnt) + b'\0' * 4
    h += struct.pack('<8H', 2026, 12, 3, 16, 9, 0, 0, 0) + struct.pack('<8H', 2026, 12, 3, 16, 9, 0, 10, 0)
    return h + b'\0' * (144 - len(h))
def container(data):
    p = zlib.compress(data); os_ = 32 + len(p)
    return b'LOBJ' + struct.pack('<HHII', 16, 1, os_, 10) + struct.pack('<HHII', 2, 0, len(data), 0) + b'\0' * 4 + p + b'\0' * (os_ % 4)
ev = [(t, 0, blf_can(t, ch, i, d)) for t, ch, i, d in CAN]
for n, (t, ch, d, f) in enumerate(FR):
    ev.append((t, 1, (blf_71 if n % 3 == 0 else blf_ex)(t, ch, d, f)))
ev.append((0.0001, 2, blf_ex(0.0001, 1, 2, FR[0][3])))  # TxRq: not counted as a frame
ev.sort(key=lambda r: r[0])
blob = b''.join(e[2] for e in ev)
# BLF 1: raw objects (no container); BLF 2: zlib log containers with object borders inside the containers
open(os.path.join(OUT, 'eth_raw.blf'), 'wb').write(header(len(ev)) + blob)
cs = b''; p = 0; k = 0
while p < len(blob):
    n = [700, 1500, 333, 4000][k % 4]; cs += container(blob[p:p + n]); p += n; k += 1
open(os.path.join(OUT, 'eth.blf'), 'wb').write(header(len(ev)) + cs)
# ---------- ASC ----------
L = ['date Thu Dec 3 04:09:00.000 pm 2026', 'base hex  timestamps absolute', 'internal events logged', 'Begin Triggerblock Thu Dec 3 04:09:00.000 pm 2026', '   0.000000 Start of measurement']
rows = [(t, '%11.6f %d  %X             Rx   d %d %s' % (t, ch, i, len(d), ' '.join('%02X' % v for v in d))) for t, ch, i, d in CAN]
for t, ch, d, f in FR:
    rows.append((t, '%11.6f ETH %d %s %d:%s' % (t, ch, 'Tx' if d else 'Rx', len(f), f.hex().upper())))
rows.sort(key=lambda r: r[0])
L += [r[1] for r in rows] + ['End TriggerBlock']
open(os.path.join(OUT, 'eth.asc'), 'w').write('\n'.join(L) + '\n')
print('eth frames', len(FR), 'can', len(CAN))
