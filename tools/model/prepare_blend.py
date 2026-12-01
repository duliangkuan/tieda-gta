"""Remove private file-browser history from a Blender 4.x scene for publication."""
import argparse
import gzip
import io
import os
from pathlib import Path
import re
import struct
import tempfile

import zstandard


HOME = re.compile(rb"(?i)(?:[A-Z]:[\\/]Users[\\/]|/(?:home|Users)/)[^\x00\r\n]+")


def sanitize(source, destination):
    content = source.read_bytes()
    if content.startswith(b"\x28\xb5\x2f\xfd"):
        with zstandard.ZstdDecompressor().stream_reader(io.BytesIO(content), read_across_frames=True) as stream:
            content = stream.read()
    elif content.startswith(b"\x1f\x8b"):
        content = gzip.decompress(content)
    if not content.startswith(b"BLENDER-v4"):
        raise ValueError("Expected a 64-bit little-endian Blender 4.x scene.")
    raw = bytearray(content)
    header = struct.Struct("<4sIQII")
    blocks = []
    cursor = 12
    dna = None
    while cursor + header.size <= len(raw):
        code, length, _, schema, _ = header.unpack_from(raw, cursor)
        start = cursor + header.size
        end = start + length
        if end > len(raw):
            raise ValueError("Invalid Blender block length")
        blocks.append((code, schema, start, end))
        if code == b"DNA1":
            dna = raw[start:end]
        cursor = end
    if dna is None or cursor != len(raw) or blocks[-1][0] != b"ENDB":
        raise ValueError("Incomplete scene")
    cursor = dna.index(b"TYPE") + 4
    ntypes = struct.unpack_from("<I", dna, cursor)[0]
    types = dna[cursor+4:].split(b"\0", ntypes)[:ntypes]
    cursor = dna.index(b"STRC") + 4
    nstructs = struct.unpack_from("<I", dna, cursor)[0]
    cursor += 4
    names = []
    for _ in range(nstructs):
        itype, nfields = struct.unpack_from("<HH", dna, cursor)
        names.append(types[itype])
        cursor += 4 + nfields * 4

    count = 0
    for code, schema, start, end in blocks:
        for match in HOME.finditer(raw, start, end):
            if code not in (b"DATA", b"GLOB") or names[schema] not in (b"FileSelectParams", b"FileGlobal"):
                raise ValueError("Found a local path in asset metadata; inspect and relink the asset in Blender before publishing.")
            raw[match.start():match.end()] = bytes(match.end() - match.start())
            count += 1
    if HOME.search(raw):
        raise ValueError("Local path still present after cleaning")
    # Short independent frames also permit streaming reads in Blender.
    compressor = zstandard.ZstdCompressor(level=9)
    destination.parent.mkdir(parents=True, exist_ok=True)
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as f:
            tmp = Path(f.name)
            block_size = 4 * 1024 * 1024
            for i in range(0, len(raw), block_size):
                f.write(compressor.compress(memoryview(raw)[i:i+block_size]))
        os.replace(tmp, destination)
    finally:
        if tmp is not None and tmp.exists():
            tmp.unlink()
    print(f"Cleared {count} private path field(s). Wrote {destination.name}, {destination.stat().st_size} bytes.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    opts = parser.parse_args()
    sanitize(opts.source, opts.destination)
