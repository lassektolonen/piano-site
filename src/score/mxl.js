/**
 * From the bytes of a file to the text of a MusicXML score: a compressed `.mxl` file is a ZIP
 * archive that holds the score and a note of where it is; a `.musicxml` file is the text itself.
 *
 * The unpacking is written out here (DEFLATE as in RFC 1951, the ZIP directory as in PKWARE's
 * note), small and unhurried: a browser's own DecompressionStream reads this format only
 * from Safari 16.4 on, and the app is to open a file on an older tablet too. Every file
 * unpacked is held against its checksum.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { childrenOf, descendants, parseXml } from './xml.js';

// ── DEFLATE ──────────────────────────────────────────────────────────────────

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTANCE_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DISTANCE_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
/** The order in which a block lists the lengths of its code-length codes. */
const CODE_LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/**
 * @typedef {Object} Huffman   a canonical code: how many codes there are of each length, and the symbols in the order of their codes
 * @property {Uint16Array} count
 * @property {Uint16Array} symbol
 */

/**
 * @param {ArrayLike<number>} lengths   the code length of every symbol, 0 for a symbol not used
 * @returns {Huffman}
 */
function huffman(lengths) {
  const count = new Uint16Array(16);
  for (let i = 0; i < lengths.length; i += 1) count[/** @type {number} */ (lengths[i])] += 1;
  const offset = new Uint16Array(16);
  for (let length = 1; length < 15; length += 1) offset[length + 1] = /** @type {number} */ (offset[length]) + /** @type {number} */ (count[length]);
  const symbol = new Uint16Array(lengths.length);
  for (let i = 0; i < lengths.length; i += 1) {
    const length = /** @type {number} */ (lengths[i]);
    if (length !== 0) {
      symbol[/** @type {number} */ (offset[length])] = i;
      offset[length] += 1;
    }
  }
  count[0] = 0;
  return { count, symbol };
}

const FIXED_LITERALS = huffman(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)));
const FIXED_DISTANCES = huffman(Array.from({ length: 30 }, () => 5));

/**
 * Unpacks a raw DEFLATE stream.
 * @param {Uint8Array} data
 * @param {number} [size]   how long the result is, when the archive says so
 * @returns {Uint8Array}
 * @throws {Error} when the stream is damaged
 */
export function inflate(data, size) {
  let out = new Uint8Array(size ?? Math.max(1024, data.length * 4));
  let filled = 0;
  let at = 0;
  let held = 0; // bits read from the data and not yet used
  let holding = 0;

  /** @param {number} more */
  const room = (more) => {
    if (filled + more <= out.length) return;
    if (size !== undefined) throw new Error('compressed data: longer than the archive says');
    const larger = new Uint8Array(Math.max(out.length * 2, filled + more));
    larger.set(out.subarray(0, filled));
    out = larger;
  };
  /** @param {number} n at most 16 */
  const bits = (n) => {
    while (holding < n) {
      if (at >= data.length) throw new Error('compressed data: ends too early');
      held |= /** @type {number} */ (data[at]) << holding;
      at += 1;
      holding += 8;
    }
    const value = held & ((1 << n) - 1);
    held >>>= n;
    holding -= n;
    return value;
  };
  /** @param {Huffman} code */
  const decode = (code) => {
    let value = 0;
    let first = 0;
    let index = 0;
    for (let length = 1; length <= 15; length += 1) {
      value |= bits(1);
      const count = /** @type {number} */ (code.count[length]);
      if (value - count < first) return /** @type {number} */ (code.symbol[index + (value - first)]);
      index += count;
      first = (first + count) << 1;
      value <<= 1;
    }
    throw new Error('compressed data: a code that is in no table');
  };

  for (let last = false; !last; ) {
    last = bits(1) === 1;
    const type = bits(2);
    if (type === 0) {
      held = 0;
      holding = 0;
      if (at + 4 > data.length) throw new Error('compressed data: ends too early');
      const length = /** @type {number} */ (data[at]) | (/** @type {number} */ (data[at + 1]) << 8);
      const check = /** @type {number} */ (data[at + 2]) | (/** @type {number} */ (data[at + 3]) << 8);
      if ((length ^ check) !== 0xffff) throw new Error('compressed data: a stored block with a wrong length');
      at += 4;
      if (at + length > data.length) throw new Error('compressed data: ends too early');
      room(length);
      out.set(data.subarray(at, at + length), filled);
      filled += length;
      at += length;
      continue;
    }
    if (type === 3) throw new Error('compressed data: a block of no known kind');

    let literals = FIXED_LITERALS;
    let distances = FIXED_DISTANCES;
    if (type === 2) {
      const literalCount = bits(5) + 257;
      const distanceCount = bits(5) + 1;
      const lengthCount = bits(4) + 4;
      const codeLengths = new Uint8Array(19);
      for (let i = 0; i < lengthCount; i += 1) codeLengths[/** @type {number} */ (CODE_LENGTH_ORDER[i])] = bits(3);
      const lengthCode = huffman(codeLengths);
      const lengths = new Uint8Array(literalCount + distanceCount);
      for (let i = 0; i < lengths.length; ) {
        const symbol = decode(lengthCode);
        if (symbol < 16) {
          lengths[i] = symbol;
          i += 1;
          continue;
        }
        if (symbol === 16 && i === 0) throw new Error('compressed data: a repeat with nothing before it');
        const value = symbol === 16 ? /** @type {number} */ (lengths[i - 1]) : 0;
        const times = symbol === 16 ? 3 + bits(2) : symbol === 17 ? 3 + bits(3) : 11 + bits(7);
        if (i + times > lengths.length) throw new Error('compressed data: more code lengths than codes');
        lengths.fill(value, i, i + times);
        i += times;
      }
      literals = huffman(lengths.subarray(0, literalCount));
      distances = huffman(lengths.subarray(literalCount));
    }

    for (;;) {
      const symbol = decode(literals);
      if (symbol < 256) {
        room(1);
        out[filled] = symbol;
        filled += 1;
      } else if (symbol === 256) {
        break;
      } else {
        const l = symbol - 257;
        if (l >= LENGTH_BASE.length) throw new Error('compressed data: a length that is in no table');
        const length = /** @type {number} */ (LENGTH_BASE[l]) + bits(/** @type {number} */ (LENGTH_EXTRA[l]));
        const d = decode(distances);
        if (d >= DISTANCE_BASE.length) throw new Error('compressed data: a distance that is in no table');
        const distance = /** @type {number} */ (DISTANCE_BASE[d]) + bits(/** @type {number} */ (DISTANCE_EXTRA[d]));
        if (distance > filled) throw new Error('compressed data: a copy from before the beginning');
        room(length);
        // Byte by byte: a copy may run into what it is itself writing.
        for (let i = 0; i < length; i += 1) out[filled + i] = /** @type {number} */ (out[filled + i - distance]);
        filled += length;
      }
    }
  }
  if (size !== undefined && filled !== size) throw new Error('compressed data: shorter than the archive says');
  return out.subarray(0, filled);
}

// ── ZIP ──────────────────────────────────────────────────────────────────────

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

/** @param {Uint8Array} data */
export function crc32(data) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) c = /** @type {number} */ (CRC_TABLE[(c ^ /** @type {number} */ (data[i])) & 0xff]) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** @param {Uint8Array} b @param {number} at */
const u16 = (b, at) => /** @type {number} */ (b[at]) | (/** @type {number} */ (b[at + 1]) << 8);
/** @param {Uint8Array} b @param {number} at */
const u32 = (b, at) => (u16(b, at) | (u16(b, at + 2) << 16)) >>> 0;

/**
 * The files of a ZIP archive, each unpacked when it is asked for.
 * @param {Uint8Array} bytes
 * @returns {Map<string, () => Uint8Array>} by name, in the order of the archive's directory
 * @throws {Error} when the bytes are no archive this reader knows
 */
export function unzip(bytes) {
  // The directory's end is the last thing in the file, before a comment of at most 65 535 bytes.
  let end = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - 0xffff); at -= 1) {
    if (u32(bytes, at) === 0x06054b50) {
      end = at;
      break;
    }
  }
  if (end === -1) throw new Error('not a ZIP archive: its directory is not found');
  const entries = u16(bytes, end + 10);
  let at = u32(bytes, end + 16);
  /** @type {Map<string, () => Uint8Array>} */
  const files = new Map();
  for (let i = 0; i < entries; i += 1) {
    if (at + 46 > bytes.length || u32(bytes, at) !== 0x02014b50) throw new Error('a damaged ZIP archive: its directory breaks off');
    const flags = u16(bytes, at + 8);
    const method = u16(bytes, at + 10);
    const crc = u32(bytes, at + 16);
    const packed = u32(bytes, at + 20);
    const size = u32(bytes, at + 24);
    const nameLength = u16(bytes, at + 28);
    const local = u32(bytes, at + 42);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + u16(bytes, at + 30) + u16(bytes, at + 32);
    files.set(name, () => {
      if (flags & 1) throw new Error(`"${name}" in the archive is encrypted`);
      if (local + 30 > bytes.length || u32(bytes, local) !== 0x04034b50) throw new Error(`a damaged ZIP archive: "${name}" is not where the directory says`);
      const from = local + 30 + u16(bytes, local + 26) + u16(bytes, local + 28);
      if (from + packed > bytes.length) throw new Error(`a damaged ZIP archive: "${name}" breaks off`);
      const data = bytes.subarray(from, from + packed);
      if (method !== 0 && method !== 8) throw new Error(`"${name}" in the archive is packed in a way this app does not read (method ${method})`);
      const content = method === 0 ? data : inflate(data, size);
      if (crc32(content) !== crc) throw new Error(`a damaged ZIP archive: "${name}" does not match its checksum`);
      return content;
    });
  }
  return files;
}

// ── MusicXML, compressed or not ──────────────────────────────────────────────

/**
 * Text from bytes: UTF-8, or UTF-16 where the file begins with its mark.
 * @param {Uint8Array} bytes
 */
function textOfBytes(bytes) {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(encoding).decode(bytes);
}

/**
 * The MusicXML text of a file as it comes from disk.
 * @param {Uint8Array} bytes   a `.mxl` archive or an uncompressed `.musicxml` / `.xml` file
 * @returns {string}
 * @throws {Error} when the archive is damaged or holds no score
 */
export function musicXmlText(bytes) {
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"
  if (!zipped) return textOfBytes(bytes);
  const files = unzip(bytes);
  // The archive says where its score is; one that does not is searched for the first score-like file.
  let path;
  const container = files.get('META-INF/container.xml');
  if (container) {
    const rootfiles = descendants(parseXml(textOfBytes(container())), 'rootfiles').flatMap((list) => childrenOf(list, 'rootfile'));
    path = (rootfiles.find((file) => (file.attrs['media-type'] ?? '').includes('musicxml')) ?? rootfiles[0])?.attrs['full-path'];
  }
  path ??= [...files.keys()].find((name) => !name.startsWith('META-INF/') && /\.(musicxml|xml)$/i.test(name));
  const score = path === undefined ? undefined : files.get(path);
  if (!score) throw new Error('the archive holds no MusicXML score');
  return textOfBytes(score());
}
