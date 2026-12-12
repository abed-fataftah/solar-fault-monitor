"""Rebuilds data/cert/x509_crt_bundle.bin, the trusted root bundle the ESP32
uses for HTTPS (WiFiClientSecure::setCACertBundle, Arduino core 2.0.x).

It downloads the Mozilla root store (as published by curl) and writes it in
the format core 2.0.x reads (libraries/WiFiClientSecure/src/esp_crt_bundle.c):

    uint16 count (big endian)
    per root, sorted by subject bytes (the reader binary searches with memcmp):
        uint16 subject length, uint16 public key length,
        subject name (DER), SubjectPublicKeyInfo (DER)

No third party packages: the two DER fields are cut out of each certificate
directly. Moving to Arduino core 3 changes the bundle format: rebuild it then.

Roots in tools/extra_roots.pem are added on top of the Mozilla store; that file
says why each one is there.

Run from anywhere:  python firmware/esp32/tools/update_cert_bundle.py
"""

import base64
import pathlib
import re
import struct
import sys
import urllib.request

MOZILLA_ROOTS_URL = "https://curl.se/ca/cacert.pem"
OUTPUT = pathlib.Path(__file__).resolve().parent.parent / "data" / "cert" / "x509_crt_bundle.bin"
EXTRA_ROOTS = pathlib.Path(__file__).resolve().parent / "extra_roots.pem"
PEM_BLOCK = re.compile(rb"-----BEGIN CERTIFICATE-----(.+?)-----END CERTIFICATE-----", re.S)


def read_tlv(data: bytes, at: int) -> tuple[int, int, int]:
    """Returns (tag, start of value, end of value) for the DER element at `at`."""
    tag = data[at]
    length = data[at + 1]
    at += 2
    if length & 0x80:
        size = length & 0x7F
        length = int.from_bytes(data[at : at + size], "big")
        at += size
    return tag, at, at + length


def subject_and_key(der: bytes) -> tuple[bytes, bytes]:
    _, cert_start, _ = read_tlv(der, 0)          # Certificate
    _, tbs_start, _ = read_tlv(der, cert_start)  # TBSCertificate
    at = tbs_start
    elements = []
    while len(elements) < 7:
        tag, start, end = read_tlv(der, at)
        elements.append((tag, at, end))
        at = end
    if elements[0][0] == 0xA0:  # explicit version present
        elements = elements[1:]
    # serial, signature, issuer, validity, subject, subjectPublicKeyInfo
    _, subject_from, subject_to = elements[4]
    _, key_from, key_to = elements[5]
    return der[subject_from:subject_to], der[key_from:key_to]


def build_bundle(pem: bytes) -> bytes:
    roots = sorted(
        subject_and_key(base64.b64decode(b"".join(block.split())))
        for block in PEM_BLOCK.findall(pem)
    )
    out = bytearray(struct.pack(">H", len(roots)))
    for subject, key in roots:
        out += struct.pack(">HH", len(subject), len(key)) + subject + key
    return bytes(out)


def main() -> int:
    with urllib.request.urlopen(MOZILLA_ROOTS_URL, timeout=60) as response:
        pem = response.read()
    pem += b"\n" + EXTRA_ROOTS.read_bytes()
    bundle = build_bundle(pem)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_bytes(bundle)
    count = struct.unpack(">H", bundle[:2])[0]
    print(f"Wrote {OUTPUT}: {count} roots, {len(bundle)} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
