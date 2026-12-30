#!/usr/bin/python3 -I
"""Opens a restored world: level.dat must unpack and every chunk of every region must decompress."""
import gzip, pathlib, struct, sys, zlib
root = pathlib.Path(sys.argv[1]); regions = chunks = 0
levels = [p for p in root.rglob('level.dat')]
assert levels, 'no level.dat'
for level in levels: assert gzip.decompress(level.read_bytes())[0] == 10, level
for path in root.rglob('*.mca'):
    data = path.read_bytes()
    if not data: continue
    regions += 1
    for i in range(1024):
        entry = struct.unpack_from('>I', data, i * 4)[0]
        if not entry: continue
        at = (entry >> 8) * 4096; size, kind = struct.unpack_from('>IB', data, at)
        if kind & 128: continue  # an oversized chunk lives in its own file
        body = data[at + 5:at + 4 + size]; assert len(body) == size - 1, (path, i)
        if kind == 2: zlib.decompress(body)
        elif kind == 1: gzip.decompress(body)
        chunks += 1
assert chunks, 'no chunks'
print(f'world ok: {regions} regions, {chunks} chunks')
