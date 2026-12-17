# 「未解読の内訳」の確認用ログ（testdata/ethernet/decode_report.asc）を作る。使い方: python3 eth_report.py <出力フォルダ>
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
def ipfrag(src, dst, pl):
    h = bytearray(struct.pack('>BBHHHBBH4s4s', 0x45, 0, 20 + len(pl), 99, 0x0010, 64, 17, 0, IP[src], IP[dst]))  # offset 16*8
    return bytes(h) + pl
t = [0.1]
def A(l3):
    t[0] += 0.01; add(t[0], 'A', 'B', l3)
for k in range(3):
    A(udp('A', 'B', 30501, 30502, someip(0x1234, 0x0001, 0, k, 0x02, b'\x10\x00\x02\x01')))       # MSB missing -> bit
    A(udp('A', 'B', 30501, 30502, someip(0x1234, 0x8099, 0, k, 0x02, b'\x00')))                   # method missing
    A(udp('A', 'B', 30501, 30502, someip(0x1234, 0x8001, 0, k, 0x02, b'\x10\x00\x02\x01\xAA\xBB'))) # extra bytes
    A(udp('A', 'B', 30501, 30502, someip(0x1234, 0x8003, 0, k, 0x02, b'\x01')))                   # short
    A(udp('A', 'B', 30501, 30502, someip(0x4321, 0x8001, 0, k, 0x02, b'\x01')))                   # service missing
    A(udp('B', 'A', 42000, 42000, be32(0x999) + be32(4) + b'\1\2\3\4'))                          # pdu id missing
    A(udp('B', 'A', 42000, 42000, be32(0x101) + be32(2) + b'\1\2' + be32(0x102)+be32(1)+b'\0'))   # Batt_PDU wrong length
    A(udp('A', 'B', 30509, 30510, someip(0x1234, 0x8001, 0, k, 0x02, b'\x10\x00\x02\x01' * 100)[:200]))  # truncated (TP)
    A(tcp('T', 'B', 50000, 3496, 1, 1, 0x18, b'\x17\x03\x03\x00\x10' + b'\x55' * 16))            # TLS
    A(udp('A', 'B', 5000, 5001, b'hello world!'))                                                 # other
    A(ipfrag('A', 'B', b'\x77' * 40))                                                             # fragment
L = ['date Thu Dec 3 04:09:00.000 pm 2026', 'base hex  timestamps absolute', 'internal events logged', 'Begin Triggerblock Thu Dec 3 04:09:00.000 pm 2026', '   0.000000 Start of measurement']
for (tt, ch, d, f) in FR: L.append('%11.6f ETH %d %s %d:%s' % (tt, ch, 'Tx' if d else 'Rx', len(f), f.hex().upper()))
L.append('   0.900000 ETH 1 Rx FrameLen=60 Data: 00 11 22')
L.append('End TriggerBlock')
open(os.path.join(OUT, 'decode_report.asc'), 'w').write('\n'.join(L) + '\n')
