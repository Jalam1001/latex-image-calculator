"""Prints the SHA-256 of the signing certificate of each APK (v2/v3 scheme).

Android installs an update only when it is signed with the same certificate
as the installed app, so two APKs with different fingerprints cannot replace
each other. Usage: python3 scripts/apk-cert.py file.apk [...]
"""
import hashlib
import struct
import sys


def cert_sha256(path):
    d = open(path, 'rb').read()
    eocd = d.rfind(b'PK\x05\x06')
    cd_off = struct.unpack('<I', d[eocd + 16:eocd + 20])[0]
    if d[cd_off - 16:cd_off] != b'APK Sig Block 42':
        return 'no v2 signature'
    size = struct.unpack('<Q', d[cd_off - 24:cd_off - 16])[0]
    blk = d[cd_off - size - 8:cd_off - 24]
    p = 8
    while p < len(blk):
        ln, = struct.unpack('<Q', blk[p:p + 8])
        idv, = struct.unpack('<I', blk[p + 8:p + 12])
        val = blk[p + 12:p + 8 + ln]
        p += 8 + ln
        if idv in (0x7109871a, 0xf05368c0):
            s = val[8:]
            sdl, = struct.unpack('<I', s[0:4])
            sd = s[4:4 + sdl]
            dl, = struct.unpack('<I', sd[0:4])
            c = sd[4 + dl:]
            cs = c[4:]
            l1, = struct.unpack('<I', cs[0:4])
            return hashlib.sha256(cs[4:4 + l1]).hexdigest()
    return 'no v2 signature'


for f in sys.argv[1:]:
    print(f'CERT {f} {cert_sha256(f)}')
