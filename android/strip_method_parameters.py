#!/usr/bin/env python3
"""Retire l'attribut MethodParameters (noms absents) qui fait planter d8 avec le JDK 21."""
import struct
import sys

def u2(data, i):
    return struct.unpack_from(">H", data, i)[0], i + 2

def u4(data, i):
    return struct.unpack_from(">I", data, i)[0], i + 4

def parse_pool(data, i, count):
    utf8 = {}
    n = 1
    while n < count:
        tag = data[i]
        i += 1
        if tag == 1:
            ln, i = u2(data, i)
            utf8[n] = data[i:i + ln].decode("utf-8", "replace")
            i += ln
        elif tag in (7, 8, 16, 19, 20):
            i += 2
        elif tag == 15:
            i += 3
        elif tag in (3, 4, 9, 10, 11, 12, 17, 18):
            i += 4
        elif tag in (5, 6):
            i += 8
            n += 1
        else:
            raise SystemExit(f"constante inconnue {tag}")
        n += 1
    return i, utf8

def skip_attrs(data, i):
    n, i = u2(data, i)
    for _ in range(n):
        _, i = u2(data, i)
        ln, i = u4(data, i)
        i += ln
    return i

def strip(path):
    data = open(path, "rb").read()
    if data[:4] != b"\xca\xfe\xba\xbe":
        raise SystemExit(path + " n'est pas une classe")
    i = 8
    count, i = u2(data, i)
    i, utf8 = parse_pool(data, i, count)
    i += 2 + 2 + 2
    ic, i = u2(data, i)
    i += 2 * ic
    fc, i = u2(data, i)
    for _ in range(fc):
        i += 6
        i = skip_attrs(data, i)
    mc, i = u2(data, i)
    out = bytearray(data[:i])
    methods = bytearray()
    for _ in range(mc):
        start = i
        i += 6
        ac, i = u2(data, i)
        kept = bytearray()
        kept_n = 0
        for _a in range(ac):
            name_i, j = u2(data, i)
            ln, j = u4(data, j)
            end = j + ln
            if utf8.get(name_i) != "MethodParameters":
                kept += data[i:end]
                kept_n += 1
            i = end
        methods += data[start:start + 6]
        methods += struct.pack(">H", kept_n)
        methods += kept
    out += methods
    out += data[i:]
    open(path, "wb").write(out)

if __name__ == "__main__":
    for p in sys.argv[1:]:
        strip(p)
