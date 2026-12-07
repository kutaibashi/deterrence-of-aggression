"""A QR code (ISO/IEC 18004, byte mode, error correction M) written as an SVG of square modules, for the end card.
No library: none is installed and none may be fetched. Follows the standard construction (after Nayuki's reference
implementation): data codewords, Reed-Solomon blocks, interleave, function patterns, the mask with the lowest penalty.
Usage: python3 qr.py <text> <out.svg> [dark] [light]"""
import sys

# version -> (ec codewords per block, num blocks) for level M
EC_M = [None, (10, 1), (16, 1), (26, 1), (18, 2), (24, 2), (16, 4), (18, 4), (22, 4), (22, 5), (26, 5)]
FORMAT_M = 0  # level M format bits value


def raw_modules(ver):
    r = (16 * ver + 128) * ver + 64
    if ver >= 2:
        n = ver // 7 + 2
        r -= (25 * n - 10) * n - 55
        if ver >= 7:
            r -= 36
    return r


def data_codewords(ver):
    ec, blocks = EC_M[ver]
    return raw_modules(ver) // 8 - ec * blocks


def rs_divisor(degree):
    res = [0] * (degree - 1) + [1]
    root = 1
    for _ in range(degree):
        for j in range(degree):
            res[j] = gf_mul(res[j], root)
            if j + 1 < degree:
                res[j] ^= res[j + 1]
        root = gf_mul(root, 2)
    return res


def gf_mul(x, y):
    z = 0
    for i in range(7, -1, -1):
        z = (z << 1) ^ ((z >> 7) * 0x11D)
        z ^= ((y >> i) & 1) * x
    return z & 0xFF


def rs_remainder(data, div):
    res = [0] * len(div)
    for b in data:
        factor = b ^ res.pop(0)
        res.append(0)
        for i, c in enumerate(div):
            res[i] ^= gf_mul(c, factor)
    return res


def alignment_positions(ver):
    if ver == 1:
        return []
    n = ver // 7 + 2
    step = (ver * 8 + n * 3 + 5) // (n * 4 - 4) * 2
    size = ver * 4 + 17
    return sorted([size - 7 - i * step for i in range(n - 1)] + [6])


def encode(text):
    data = text.encode('utf-8')
    for ver in range(1, len(EC_M)):
        cap = data_codewords(ver) * 8
        need = 4 + (8 if ver < 10 else 16) + len(data) * 8
        if need <= cap:
            break
    else:
        raise ValueError('too long')
    bits = []
    put = lambda v, n: bits.extend((v >> i) & 1 for i in range(n - 1, -1, -1))
    put(0b0100, 4)
    put(len(data), 8 if ver < 10 else 16)
    for b in data:
        put(b, 8)
    put(0, min(4, cap - len(bits)))
    put(0, (-len(bits)) % 8)
    pad = 0xEC
    while len(bits) < cap:
        put(pad, 8)
        pad ^= 0xEC ^ 0x11
    words = [int(''.join(map(str, bits[i:i + 8])), 2) for i in range(0, len(bits), 8)]
    # blocks
    ec, nblocks = EC_M[ver]
    raw = raw_modules(ver) // 8
    short = nblocks - raw % nblocks
    short_len = raw // nblocks
    div = rs_divisor(ec)
    blocks, k = [], 0
    for i in range(nblocks):
        dl = short_len - ec + (0 if i < short else 1)
        d = words[k:k + dl]
        k += dl
        e = rs_remainder(d, div)
        if i < short:
            d = d + [None]
        blocks.append(d + e)
    final = []
    for i in range(len(blocks[0])):
        for j, b in enumerate(blocks):
            if i != short_len - ec or j >= short:
                final.append(b[i])
    return ver, final


def build(text):
    ver, cw = encode(text)
    size = ver * 4 + 17
    m = [[False] * size for _ in range(size)]
    fn = [[False] * size for _ in range(size)]

    def setf(x, y, dark):
        m[y][x] = dark
        fn[y][x] = True

    for i in range(size):
        setf(6, i, i % 2 == 0)
        setf(i, 6, i % 2 == 0)
    for cx, cy in ((3, 3), (size - 4, 3), (3, size - 4)):
        for dy in range(-4, 5):
            for dx in range(-4, 5):
                x, y = cx + dx, cy + dy
                if 0 <= x < size and 0 <= y < size:
                    d = max(abs(dx), abs(dy))
                    setf(x, y, d not in (2, 4))
    al = alignment_positions(ver)
    for i, a in enumerate(al):
        for j, b in enumerate(al):
            if (i == 0 and j == 0) or (i == 0 and j == len(al) - 1) or (i == len(al) - 1 and j == 0):
                continue
            for dy in range(-2, 3):
                for dx in range(-2, 3):
                    setf(a + dx, b + dy, max(abs(dx), abs(dy)) != 1)

    def draw_format(mask):
        data = FORMAT_M << 3 | mask
        rem = data
        for _ in range(10):
            rem = (rem << 1) ^ ((rem >> 9) * 0x537)
        bits = (data << 10 | rem) ^ 0x5412
        g = lambda i: (bits >> i) & 1 == 1
        for i in range(6):
            setf(8, i, g(i))
        setf(8, 7, g(6))
        setf(8, 8, g(7))
        setf(7, 8, g(8))
        for i in range(9, 15):
            setf(14 - i, 8, g(i))
        for i in range(8):
            setf(size - 1 - i, 8, g(i))
        for i in range(8, 15):
            setf(8, size - 15 + i, g(i))
        setf(8, size - 8, True)

    draw_format(0)  # reserve
    if ver >= 7:
        rem = ver
        for _ in range(12):
            rem = (rem << 1) ^ ((rem >> 11) * 0x1F25)
        bits = ver << 12 | rem
        for i in range(18):
            b = (bits >> i) & 1 == 1
            a, c = size - 11 + i % 3, i // 3
            setf(a, c, b)
            setf(c, a, b)
    # data
    i = 0
    allbits = [(w >> (7 - j)) & 1 for w in cw for j in range(8)]
    right = size - 1
    while right >= 1:
        if right == 6:
            right = 5
        for vert in range(size):
            for j in range(2):
                x = right - j
                upward = ((right + 1) & 2) == 0
                y = size - 1 - vert if upward else vert
                if not fn[y][x] and i < len(allbits):
                    m[y][x] = allbits[i] == 1
                    i += 1
        right -= 2

    masks = [
        lambda x, y: (x + y) % 2 == 0, lambda x, y: y % 2 == 0, lambda x, y: x % 3 == 0, lambda x, y: (x + y) % 3 == 0,
        lambda x, y: (x // 3 + y // 2) % 2 == 0, lambda x, y: x * y % 2 + x * y % 3 == 0,
        lambda x, y: (x * y % 2 + x * y % 3) % 2 == 0, lambda x, y: ((x + y) % 2 + x * y % 3) % 2 == 0,
    ]

    def apply(k):
        for y in range(size):
            for x in range(size):
                if not fn[y][x] and masks[k](x, y):
                    m[y][x] = not m[y][x]

    def penalty():
        p = 0
        for grid in (m, [list(r) for r in zip(*m)]):
            for row in grid:
                run, prev = 0, None
                for v in row:
                    if v == prev:
                        run += 1
                    else:
                        if run >= 5:
                            p += run - 2
                        run, prev = 1, v
                if run >= 5:
                    p += run - 2
                s = ''.join('1' if v else '0' for v in row)
                p += 40 * (s.count('10111010000') + s.count('00001011101'))
        for y in range(size - 1):
            for x in range(size - 1):
                if m[y][x] == m[y][x + 1] == m[y + 1][x] == m[y + 1][x + 1]:
                    p += 3
        dark = sum(v for r in m for v in r)
        total = size * size
        k = (abs(dark * 20 - total * 10) + total - 1) // total - 1
        return p + k * 10

    best, bestp = 0, None
    for k in range(8):
        apply(k)
        draw_format(k)
        pen = penalty()
        if bestp is None or pen < bestp:
            best, bestp = k, pen
        apply(k)
    apply(best)
    draw_format(best)
    return m


def svg(m, dark='#1A1A1A', light='#F3EBDC', quiet=4):
    n = len(m) + quiet * 2
    rects = ''.join(f'<rect x="{x + quiet}" y="{y + quiet}" width="1" height="1"/>' for y, r in enumerate(m) for x, v in enumerate(r) if v)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n} {n}" shape-rendering="crispEdges"><rect width="{n}" height="{n}" fill="{light}"/><g fill="{dark}">{rects}</g></svg>'


if __name__ == '__main__':
    text, out = sys.argv[1], sys.argv[2]
    dark = sys.argv[3] if len(sys.argv) > 3 else '#1A1A1A'
    light = sys.argv[4] if len(sys.argv) > 4 else '#F3EBDC'
    mat = build(text)
    open(out, 'w').write(svg(mat, dark, light))
    print(out, f'{len(mat)}x{len(mat)} modules')
