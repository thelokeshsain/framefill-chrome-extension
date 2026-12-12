import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crc ^ buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const combined = Buffer.concat([typeBuf, data]);
  const crc = crc32(combined);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc, 0);

  return Buffer.concat([lenBuf, combined, crcBuf]);
}

function generatePng(size) {
  const width = size;
  const height = size;

  // Raw pixel scanlines
  const rowLength = 1 + width * 4;
  const rawData = Buffer.alloc(height * rowLength);

  // Background color #0a84ff (10, 132, 255)
  // Foreground white (255, 255, 255)
  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowLength;
    rawData[rowOffset] = 0; // Filter: None

    for (let x = 0; x < width; x++) {
      const pxOffset = rowOffset + 1 + x * 4;

      // Distance from center for rounded rect
      const cx = width / 2;
      const cy = height / 2;
      const rx = (x - cx) / (width * 0.46);
      const ry = (y - cy) / (height * 0.46);
      const dist = Math.sqrt(rx * rx * rx * rx + ry * ry * ry * ry);

      if (dist <= 1.0) {
        // Inside rounded badge
        // Border of screen outline
        const normX = x / width;
        const normY = y / height;
        const isScreenFrame =
          (normX >= 0.18 && normX <= 0.82 && (Math.abs(normY - 0.24) < 0.05 || Math.abs(normY - 0.76) < 0.05)) ||
          (normY >= 0.24 && normY <= 0.76 && (Math.abs(normX - 0.18) < 0.05 || Math.abs(normX - 0.82) < 0.05));

        // Center play / content symbol
        const isCenter = normX >= 0.44 && normX <= 0.58 && normY >= 0.42 && normY <= 0.58;

        if (isScreenFrame || isCenter) {
          rawData[pxOffset] = 255;     // R
          rawData[pxOffset + 1] = 255; // G
          rawData[pxOffset + 2] = 255; // B
          rawData[pxOffset + 3] = 255; // A
        } else {
          rawData[pxOffset] = 10;      // R
          rawData[pxOffset + 1] = 132; // G
          rawData[pxOffset + 2] = 255; // B
          rawData[pxOffset + 3] = 255; // A
        }
      } else {
        // Transparent
        rawData[pxOffset] = 0;
        rawData[pxOffset + 1] = 0;
        rawData[pxOffset + 2] = 0;
        rawData[pxOffset + 3] = 0;
      }
    }
  }

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  // IHDR
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // Bit depth: 8
  ihdrData[9] = 6; // Color type: RGBA
  ihdrData[10] = 0; // Compression
  ihdrData[11] = 0; // Filter
  ihdrData[12] = 0; // Interlace
  const ihdrChunk = createChunk('IHDR', ihdrData);

  // IDAT
  const compressed = zlib.deflateSync(rawData);
  const idatChunk = createChunk('IDAT', compressed);

  // IEND
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

const iconsDir = path.resolve('icons');
if (!fs.existsSync(iconsDir)) {
  fs.mkdirSync(iconsDir, { recursive: true });
}

const sizes = [16, 32, 48, 128];
for (const size of sizes) {
  const pngBuf = generatePng(size);
  fs.writeFileSync(path.join(iconsDir, `icon${size}.png`), pngBuf);
  console.log(`Generated icon${size}.png (${pngBuf.length} bytes)`);
}
