import "server-only";

import type { MimeType } from "~/schemas/file";

/**
 * Removes what a camera adds to a picture: where it was taken, the device and the time (FILE-07).
 * The picture itself is copied as it is, not compressed again, so a scan loses no detail. Anything after
 * the end of the picture goes too, because phones hide a second picture there.
 *
 * Null if the file is damaged. A PDF is returned unchanged.
 */
export function stripMetadata(file: Buffer, mimeType: MimeType): Buffer | null {
  try {
    if (mimeType === "image/jpeg") return stripJpeg(file);
    if (mimeType === "image/png") return stripPng(file);
    if (mimeType === "image/webp") return stripWebp(file);
    return file;
  } catch (error) {
    // Reading past the end of the file.
    if (error instanceof RangeError) return null;
    throw error;
  }
}

/** Like `subarray`, which would quietly return less at the end of the file. */
function take(file: Buffer, start: number, length: number) {
  if (start + length > file.length) throw new RangeError("File ends too early");
  return file.subarray(start, start + length);
}

const JPEG = {
  START: 0xd8,
  END: 0xd9,
  SCAN: 0xda,
  APP0: 0xe0,
  APP1: 0xe1,
  APP2: 0xe2,
  APP14: 0xee,
  APP15: 0xef,
  COMMENT: 0xfe,
};
const isRestart = (marker: number) => marker >= 0xd0 && marker <= 0xd7;

function stripJpeg(file: Buffer) {
  const parts = [take(file, 0, 2)];
  let position = 2;
  for (;;) {
    if (file.readUInt8(position) !== 0xff) return null;
    const marker = file.readUInt8(position + 1);
    // Padding before a marker.
    if (marker === 0xff) {
      position += 1;
      continue;
    }
    if (marker === JPEG.END) {
      parts.push(take(file, position, 2));
      return Buffer.concat(parts);
    }
    const length = 2 + file.readUInt16BE(position + 2);
    const segment = take(file, position, length);
    position += length;

    if (marker === JPEG.APP1) {
      const orientation = readOrientation(segment);
      if (orientation) parts.push(createOrientation(orientation));
    } else if (isNeeded(marker, segment)) parts.push(segment);

    // The picture itself follows, up to the next marker.
    if (marker === JPEG.SCAN) {
      const start = position;
      while (
        file.readUInt8(position) !== 0xff ||
        file.readUInt8(position + 1) === 0 ||
        isRestart(file.readUInt8(position + 1))
      )
        position += 1;
      parts.push(file.subarray(start, position));
    }
  }
}

/** The "APP" segments hold extras. Only those that change how the picture looks stay. */
function isNeeded(marker: number, segment: Buffer) {
  if (marker === JPEG.COMMENT) return false;
  if (marker < JPEG.APP0 || marker > JPEG.APP15) return true;
  const content = segment.toString("latin1", 4, 16);
  return (
    (marker === JPEG.APP0 && content.startsWith("JFIF\0")) ||
    (marker === JPEG.APP2 && content.startsWith("ICC_PROFILE\0")) ||
    (marker === JPEG.APP14 && content.startsWith("Adobe"))
  );
}

const EXIF = Buffer.from("Exif\0\0", "latin1");
const ORIENTATION_TAG = 0x0112;

/** Which way up the camera was held, 2 to 8. Null if upright, unknown, or the details are damaged. */
function readOrientation(segment: Buffer) {
  if (!segment.subarray(4, 10).equals(EXIF)) return null;
  const tiff = segment.subarray(10);
  const isLittle = tiff.toString("latin1", 0, 2) === "II";
  const read16 = (at: number) =>
    isLittle ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at);
  try {
    const directory = isLittle ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
    const count = read16(directory);
    for (let index = 0; index < count; index++) {
      const entry = directory + 2 + index * 12;
      if (read16(entry) !== ORIENTATION_TAG) continue;
      const orientation = read16(entry + 8);
      return orientation >= 2 && orientation <= 8 ? orientation : null;
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  return null;
}

/** Without this, a photo taken on a phone would show sideways. It holds nothing else. */
const createOrientation = (orientation: number) =>
  Buffer.concat([
    Buffer.from([0xff, JPEG.APP1, 0, 34]),
    EXIF,
    Buffer.from("MM\0*\0\0\0\x08\0\x01", "latin1"),
    Buffer.from([0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0]),
    Buffer.alloc(4),
  ]);

/** The picture, its transparency and its colors. */
const PNG_CHUNKS = new Set(
  "IHDR PLTE IDAT IEND tRNS gAMA cHRM sRGB iCCP cICP sBIT pHYs bKGD".split(" "),
);

function stripPng(file: Buffer) {
  const parts = [take(file, 0, 8)];
  let position = 8;
  for (;;) {
    // Length, name, content and checksum.
    const length = 12 + file.readUInt32BE(position);
    const chunk = take(file, position, length);
    const name = chunk.toString("latin1", 4, 8);
    if (PNG_CHUNKS.has(name)) parts.push(chunk);
    if (name === "IEND") return Buffer.concat(parts);
    position += length;
  }
}

const WEBP_CHUNKS = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ICCP"]);
/** In VP8X: "this file has EXIF details" and "this file has XMP details". */
const WEBP_METADATA_FLAGS = 0x0c;

function stripWebp(file: Buffer) {
  const end = 8 + file.readUInt32LE(4);
  const parts: Buffer[] = [];
  let position = 12;
  while (position < end) {
    const size = file.readUInt32LE(position + 4);
    // Chunks have an even length.
    const chunk = Buffer.from(take(file, position, 8 + size + (size % 2)));
    const name = chunk.toString("latin1", 0, 4);
    // Moving pictures are not needed anywhere.
    if (name === "ANIM") return null;
    if (name === "VP8X")
      chunk.writeUInt8(chunk.readUInt8(8) & ~WEBP_METADATA_FLAGS, 8);
    if (WEBP_CHUNKS.has(name)) parts.push(chunk);
    position += chunk.length;
  }
  const content = Buffer.concat([Buffer.from("WEBP"), ...parts]);
  const header = Buffer.from("RIFF\0\0\0\0", "latin1");
  header.writeUInt32LE(content.length, 4);
  return parts.length ? Buffer.concat([header, content]) : null;
}
