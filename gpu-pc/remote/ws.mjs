// The small part of the WebSocket protocol the relay needs (Node has no server built in).
import { createHash } from 'node:crypto';

export function accept(request, socket, onMessage, onClose) {
  const key = createHash('sha1').update(request.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
  socket.setNoDelay(true);
  let buffer = Buffer.alloc(0), parts = [], type = 0, size = 0;
  socket.on('data', data => {
    buffer = Buffer.concat([buffer, data]);
    while (buffer.length >= 2) {
      let length = buffer[1] & 127, at = 2;
      if (length === 126) { if (buffer.length < 4) return; length = buffer.readUInt16BE(2); at = 4; }
      else if (length === 127) { if (buffer.length < 10) return; length = Number(buffer.readBigUInt64BE(2)); at = 10; }
      // Browsers always mask. Anything unmasked or huge is not a browser we want.
      if (!(buffer[1] & 128) || length > 8_000_000 || size + length > 8_000_000) return socket.destroy();
      if (buffer.length < at + 4 + length) return;
      const mask = buffer.subarray(at, at + 4), payload = Buffer.from(buffer.subarray(at + 4, at + 4 + length));
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      const fin = buffer[0] & 128, opcode = buffer[0] & 15;
      buffer = buffer.subarray(at + 4 + length);
      if (opcode === 8) return socket.end();
      if (opcode > 8) continue;
      if (opcode) type = opcode;
      parts.push(payload); size += payload.length;
      if (!fin) continue;
      const whole = Buffer.concat(parts);
      parts = []; size = 0;
      onMessage(type === 1 ? whole.toString() : whole);
    }
  });
  socket.on('error', () => {});
  socket.on('close', onClose);
  return {
    send(message) {
      if (socket.destroyed) return;
      const payload = Buffer.from(message), length = payload.length;
      const head = Buffer.alloc(length < 126 ? 2 : length < 65536 ? 4 : 10);
      head[0] = 128 | (typeof message === 'string' ? 1 : 2);
      if (length < 126) head[1] = length;
      else if (length < 65536) { head[1] = 126; head.writeUInt16BE(length, 2); }
      else { head[1] = 127; head.writeBigUInt64BE(BigInt(length), 2); }
      socket.write(head); socket.write(payload);
    },
    close: () => socket.destroy(),
  };
}
