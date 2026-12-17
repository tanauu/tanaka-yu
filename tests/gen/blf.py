# BLF の読み込みテスト用のファイルを作る（乱数の種を固定しているので毎回同じ中身）
# 使い方: python3 blf.py <出力フォルダ>
import struct, zlib, random, sys, os
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
random.seed(7)
def obj(ot, body, hv=1, flags=2, ts=0):
    hs = 32
    os_ = hs + len(body)
    h = b'LOBJ' + struct.pack('<HHII', hs, hv, os_, ot) + struct.pack('<IHHQ', flags, 0, 0, ts)
    o = h + body
    if ot != 101: o += b'\0' * (os_ % 4)
    return o
def can(t, ch, id_, data, ext=False, tx=False):
    raw = id_ | (0x80000000 if ext else 0)
    d = bytes(data) + b'\0' * (8 - len(data))
    return obj(1, struct.pack('<HBBI', ch, 1 if tx else 0, len(data), raw) + d, ts=int(t * 1e9))
def fd64(t, ch, id_, data):
    vb = len(data)
    body = struct.pack('<BBBBIII', ch, 13, vb, 0, id_, 0, 0x3000) + b'\0' * 18 + bytes([1]) + b'\0' * 5 + bytes(data)
    assert len(body) == 40 + vb
    return obj(101, body, ts=int(t * 1e9))
def err(t, ch): return obj(2, struct.pack('<HH', ch, 0), ts=int(t * 1e9))
def unk(t, n): return obj(65, bytes(range(n % 256))[:n] + b'\0' * max(0, n - 256), ts=int(t * 1e9))
def header(cnt):
    h = b'LOGG' + struct.pack('<I', 144) + b'\0' * 24 + struct.pack('<I', cnt) + b'\0' * 4
    h += struct.pack('<8H', 2026, 12, 6, 12, 10, 20, 30, 456) + struct.pack('<8H', 2026, 12, 6, 12, 11, 0, 0, 0)
    return h + b'\0' * (144 - len(h))
CNT=[]
def stream(n):
    out = []; t = 0.0; c = 0
    for i in range(n):
        t += random.uniform(0.0001, 0.002)
        r = random.random()
        if r < 0.75: out.append(can(t, random.randint(1, 2), random.choice([0x100, 0x7E8, 0x18DAF110]), [random.randrange(256) for _ in range(random.randint(0, 8))], ext=random.random() < 0.3, tx=random.random() < 0.2))
        elif r < 0.9: out.append(fd64(t, 1, 0x200 + i % 5, [random.randrange(256) for _ in range(random.choice([12, 13, 16, 64]))]))
        elif r < 0.95: out.append(err(t, 1))
        else: out.append(unk(t, random.randint(1, 30))); c -= 1
        c += 1
    CNT.append(c)
    return out
def container(data, cm):
    payload = zlib.compress(data) if cm == 2 else data
    os_ = 32 + len(payload)
    h = b'LOBJ' + struct.pack('<HHII', 16, 1, os_, 10) + struct.pack('<HHII', cm, 0, len(data), 0) + b'\0' * 4
    return h + payload + b'\0' * (os_ % 4)
def containers(objs, modes):
    blob = b''.join(objs); out = []; p = 0
    while p < len(blob):
        n = random.randint(500, 20000); out.append(container(blob[p:p + n], random.choice(modes))); p += n
    return b''.join(out)
objs = stream(30000)
open(OUT + '/cont.blf', 'wb').write(header(len(objs)) + containers(objs, [2]))
open(OUT + '/mixed.blf', 'wb').write(header(len(objs)) + containers(objs, [0, 2]))
raw = b''
for o in stream(8000):
    raw += o
    if random.random() < 0.02: raw += b'junkLO'  # resync test
open(OUT + '/raw.blf', 'wb').write(header(8000) + raw)
d = open(OUT + '/mixed.blf', 'rb').read(); open(OUT + '/trunc.blf', 'wb').write(d[:len(d) * 2 // 3 + 13])
d = open(OUT + '/raw.blf', 'rb').read(); open(OUT + '/rawtrunc.blf', 'wb').write(d[:len(d) - 37])
open(OUT + '/notblf.blf', 'wb').write(b'HELLO world')
open(OUT + '/hdronly.blf', 'wb').write(header(0))


# 同じフレームを ASC と BLF の両方で書く（両方の読み込み結果が同じになるかを見る）
random.seed(1)
N=20000
ids=[(0x100+i*7, random.choice([0.01,0.02,0.05,0.1,0.5,1.0])) for i in range(150)]
# merge periodic schedules
import heapq
h=[(random.random()*p, i) for i,(_,p) in enumerate(ids)];heapq.heapify(h)
state=[[random.randrange(256) for _ in range(8)] for _ in ids];cnt=[0]*len(ids)
blob=bytearray();asc=[]
asc.append('date Sat Dec 12 10:00:00.000 am 2026\nbase hex  timestamps absolute\ninternal events logged\nBegin Triggerblock Sat Dec 12 10:00:00.000 am 2026\n')
for k in range(N):
    t,i=heapq.heappop(h);heapq.heappush(h,(t+ids[i][1]*(1+random.uniform(-0.01,0.01)),i))
    s=state[i];cnt[i]+=1;s[0]=cnt[i]&255
    if random.random()<0.2: s[2]=(s[2]+random.choice([-1,1]))&255
    if random.random()<0.05: s[4]=random.randrange(256)
    d=bytes(s);ch=1
    blob+=b'LOBJ'+struct.pack('<HHII',32,1,48,1)+struct.pack('<IHHQ',2,0,0,int(t*1e9))+struct.pack('<HBBI',ch,0,8,ids[i][0])+d
    asc.append(f"{t:11.6f} {ch}  {ids[i][0]:X}             Rx   d 8 {' '.join(f'{b:02X}' for b in d)}  Length = 236000 BitCount = 122 ID = {ids[i][0]}\n")
asc.append('End TriggerBlock\n')
out=bytearray(b'LOGG'+struct.pack('<I',144)+b'\0'*24+struct.pack('<I',N)+b'\0'*4+struct.pack('<8H',2026,12,6,12,10,0,0,0)+b'\0'*16)
out+=b'\0'*(144-len(out))
for p in range(0,len(blob),131072):
    c=blob[p:p+131072];z=zlib.compress(bytes(c),6);os_=32+len(z)
    out+=b'LOBJ'+struct.pack('<HHII',16,1,os_,10)+struct.pack('<HHII',2,0,len(c),0)+b'\0'*4+z+b'\0'*(os_%4)
open(OUT + '/same.blf','wb').write(out);open(OUT + '/same.asc','w').write(''.join(asc))
