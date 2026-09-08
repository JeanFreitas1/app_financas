// scripts/gen-icons.mjs
// Generates minimal valid PNG placeholder icons for the PWA manifest.
// Uses only built-in Node.js modules (zlib, crypto, fs).
// Color: #0B2A4A (marinho do trilho — R=11, G=42, B=74)

import { createWriteStream, mkdirSync, readFileSync } from "fs";
import { deflateSync } from "zlib";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// Standard CRC32 table (polynomial 0xEDB88320)
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcVal = Buffer.alloc(4);
  crcVal.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBytes, data, crcVal]);
}

function makeIHDR(width, height) {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data[8] = 8;  // bit depth
  data[9] = 2;  // color type: RGB
  data[10] = 0; // compression method
  data[11] = 0; // filter method
  data[12] = 0; // interlace method
  return chunk("IHDR", data);
}

function makeIDAT(width, height, r, g, b) {
  // One filter byte (0x00 = None) + width*3 RGB bytes per row
  const rowBytes = Buffer.alloc(1 + width * 3);
  rowBytes[0] = 0x00; // filter type None
  for (let x = 0; x < width; x++) {
    rowBytes[1 + x * 3 + 0] = r;
    rowBytes[1 + x * 3 + 1] = g;
    rowBytes[1 + x * 3 + 2] = b;
  }
  const rawData = Buffer.concat(Array(height).fill(rowBytes));
  const compressed = deflateSync(rawData);
  return chunk("IDAT", compressed);
}

function makeIEND() {
  return chunk("IEND", Buffer.alloc(0));
}

function generatePNG(width, height, r, g, b) {
  return Buffer.concat([
    PNG_SIGNATURE,
    makeIHDR(width, height),
    makeIDAT(width, height, r, g, b),
    makeIEND(),
  ]);
}

// #0B2A4A => R=11, G=42, B=74
const R = 0x0b;
const G = 0x2a;
const B = 0x4a;

const outDirUrl = new URL("../public/icons/", import.meta.url);
const outDir = outDirUrl.pathname.replace(/^\/([A-Za-z]:)/, "$1");
mkdirSync(outDir, { recursive: true });

const sizes = [192, 512];
const writtenPaths = [];
for (const size of sizes) {
  const png = generatePNG(size, size, R, G, B);
  const fileUrl = new URL(`../public/icons/icon-${size}.png`, import.meta.url);
  const outPath = fileUrl.pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const ws = createWriteStream(outPath);
  ws.write(png);
  ws.end();
  writtenPaths.push(outPath);
  console.log(`Written: ${outPath} (${png.length} bytes)`);
}

// Small delay to ensure streams have flushed before reading back
await new Promise((r) => setTimeout(r, 500));

// Self-verify: read back and assert signature + IHDR dimensions
console.log("\n--- Self-verification ---");
for (let i = 0; i < sizes.length; i++) {
  const size = sizes[i];
  const filePath = writtenPaths[i];
  const buf = readFileSync(filePath);

  // Check PNG signature (bytes 0-7)
  const expectedSig = [137, 80, 78, 71, 13, 10, 26, 10];
  const sigOk = expectedSig.every((b, i) => buf[i] === b);
  if (!sigOk) throw new Error(`${filePath}: PNG signature mismatch!`);

  // IHDR starts at offset 8: 4 (length) + 4 (type) = data at offset 16
  // width at 16, height at 20 (big-endian uint32)
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  if (w !== size || h !== size)
    throw new Error(`${filePath}: Expected ${size}x${size}, got ${w}x${h}`);

  console.log(`icon-${size}.png: signature OK, dimensions verified ${w}x${h}`);
}
console.log("All icons verified OK.");
