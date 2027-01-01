// Renders the app icon to PNG without any image library (iOS needs PNG home-screen icons).
// Run: npm run icons -w web
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const MOSS = [0x3e, 0x6b, 0x4f];
const MARIGOLD = [0xf2, 0xb2, 0x33];
const WHITE = [0xff, 0xff, 0xff];

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)));
}

/** Color of the icon at (x, y) in a 100x100 design space. Full-bleed (no rounded corners: iOS rounds them). */
function colorAt(x: number, y: number): number[] {
  const r = Math.hypot(x - 50, y - 50);
  if (distToSegment(x, y, 38, 51, 46, 59) < 3.5 || distToSegment(x, y, 46, 59, 62, 41) < 3.5) return WHITE;
  if (Math.abs(r - 31) < 3) return MARIGOLD;
  if (Math.abs(r - 23) < 1) {
    const angle = Math.atan2(y - 50, x - 50) * 23; // arc length along the ring
    if (((angle % 6.4) + 6.4) % 6.4 < 3) return MARIGOLD;
  }
  return MOSS;
}

function png(size: number): Buffer {
  const samples = 3; // 3x3 supersampling for smooth edges
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let py = 0; py < size; py++) {
    raw[py * (size * 3 + 1)] = 0; // filter: none
    for (let px = 0; px < size; px++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < samples; sy++)
        for (let sx = 0; sx < samples; sx++) {
          const c = colorAt(((px + (sx + 0.5) / samples) / size) * 100, ((py + (sy + 0.5) / samples) / size) * 100);
          for (let i = 0; i < 3; i++) acc[i] += c[i];
        }
      for (let i = 0; i < 3; i++) raw[py * (size * 3 + 1) + 1 + px * 3 + i] = Math.round(acc[i] / samples ** 2);
    }
  }

  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const outputs = [
  ['../public/apple-touch-icon.png', 180],
  ['../public/icon-192.png', 192],
  ['../public/icon-512.png', 512],
  ['../../ha-app/icon.png', 128], // Home Assistant app store icon
] as const;
for (const [path, size] of outputs) {
  writeFileSync(new URL(path, import.meta.url), png(size));
  console.log(`wrote ${path}`);
}
