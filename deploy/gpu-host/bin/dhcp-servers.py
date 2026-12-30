#!/usr/bin/python3 -I
"""dhcp-servers.py <interface>   prints the address of every router that offers addresses on this cable. Only asks, never takes one."""
import os, socket, struct, sys, time
def checksum(b):
    t = sum(struct.unpack('!%dH' % (len(b) // 2), b)); t = (t >> 16) + (t & 65535); t += t >> 16; return ~t & 65535
s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(0x0800)); s.bind((sys.argv[1], 0)); s.settimeout(0.5); found = set()
for _ in range(2):
    mac = b'\x02' + os.urandom(5); xid = os.urandom(4)  # a made-up card, so our own lease is not touched
    ask = b'\1\1\6\0' + xid + b'\0\0\x80\0' + b'\0' * 16 + mac + b'\0' * 202 + b'\x63\x82\x53\x63\x35\1\1\x37\2\1\3\xff'; ask += b'\0' * (300 - len(ask))
    udp = struct.pack('!HHHH', 68, 67, 8 + len(ask), 0) + ask
    ip = struct.pack('!BBHHHBBH4s4s', 0x45, 0, 20 + len(udp), 0, 0, 64, 17, 0, b'\0' * 4, b'\xff' * 4); ip = ip[:10] + struct.pack('!H', checksum(ip)) + ip[12:]
    s.send(b'\xff' * 6 + mac + b'\x08\0' + ip + udp); end = time.monotonic() + 4
    while time.monotonic() < end:
        try: frame = s.recv(2048)
        except socket.timeout: continue
        at = 14 + (frame[14] & 15) * 4; reply = frame[at + 8:]
        if frame[23] != 17 or frame[at:at + 4] != struct.pack('!HH', 67, 68) or reply[4:8] != xid: continue
        i = 240
        while i + 1 < len(reply) and reply[i] != 255:
            if reply[i] == 0: i += 1; continue
            if reply[i] == 54 and reply[i + 1] == 4: found.add(socket.inet_ntoa(reply[i + 2:i + 6]))
            i += 2 + reply[i + 1]
print('\n'.join(sorted(found)))
