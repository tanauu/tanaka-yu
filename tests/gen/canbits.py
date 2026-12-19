# CAN（クラシック）のフレームのビット数（スタッフビット込み）を、ツールとは別に計算する参照実装。
# tests/data/canbits.json（busload テストの正解）を作る。使い方: python3 canbits.py <出力ファイル>
import random, json, sys
def crc15(bits):
    crc = 0
    for b in bits:
        nxt = b ^ ((crc >> 14) & 1); crc = (crc << 1) & 0x7FFF
        if nxt: crc ^= 0x4599
    return crc
def tobits(v, n): return [(v >> (n - 1 - i)) & 1 for i in range(n)]
def frame_bits(id_, ext, rtr, dlc, data):
    b = [0]  # SOF
    if ext: b += tobits(id_ >> 18, 11) + [1, 1] + tobits(id_ & 0x3FFFF, 18) + [int(rtr), 0, 0]  # SRR IDE / RTR r1 r0
    else: b += tobits(id_, 11) + [int(rtr), 0, 0]  # RTR IDE r0
    b += tobits(dlc, 4)
    if not rtr:
        for x in data: b += tobits(x, 8)
    b += tobits(crc15(b), 15)
    run = 0; last = None; st = 0
    for x in b:
        if x == last: run += 1
        else: last = x; run = 1
        if run == 5: st += 1; last = 1 - x; run = 1
    return len(b) + st + 13  # CRC デリミタ・ACK 2・EOF 7・フレーム間 3
random.seed(3); cases = []
for k in range(120):
    ext = random.random() < 0.4; id_ = random.getrandbits(29 if ext else 11); dlc = random.randint(0, 8); rtr = random.random() < 0.05
    data = [random.choice([0, 0xFF, random.getrandbits(8)]) for _ in range(dlc)]
    cases.append([id_, ext, rtr, dlc, data, frame_bits(id_, ext, rtr, dlc, data)])
json.dump(cases, open(sys.argv[1], 'w'))
