// Server-only: decides whether uploaded bytes really are a photo, and turns them into the one
// form receipts are stored in. Nothing is trusted from the file name or the declared type: the
// bytes are decoded in full and a fresh JPEG is written from the pixels, which also drops any
// location or camera details and anything hidden after the image.
import { Buffer } from "node:buffer";

import jpeg from "jpeg-js";

import { MAX_RECEIPT_BYTES, RECEIPT_MAX_EDGE, RECEIPT_QUALITY, type ReceiptProblem } from "./expenses";

/** The largest picture the server will decode; the app itself never sends more than 1600 px. */
const MAX_EDGE_IN = 4096;
const MAX_PIXELS_IN = 6_000_000;

export type ProcessedReceipt =
  | { ok: true; jpeg: Uint8Array; width: number; height: number }
  | { ok: false; problem: ReceiptProblem };

/** Width and height from the JPEG's own frame header, read without decoding the picture. */
function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xff) {
      offset += 1; // padding between segments
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // image data before any frame header
    const length = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
    if (length < 2) return null;
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      if (offset + 8 >= bytes.length) return null;
      const height = ((bytes[offset + 5] ?? 0) << 8) | (bytes[offset + 6] ?? 0);
      const width = ((bytes[offset + 7] ?? 0) << 8) | (bytes[offset + 8] ?? 0);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    offset += 2 + length;
  }
  return null;
}

/** Shrinks RGBA pixels by averaging each block of source pixels. */
function downscale(source: Uint8Array, width: number, height: number, toWidth: number, toHeight: number): Uint8Array {
  const out = new Uint8Array(toWidth * toHeight * 4);
  for (let y = 0; y < toHeight; y += 1) {
    const top = Math.floor((y * height) / toHeight);
    const bottom = Math.max(top + 1, Math.floor(((y + 1) * height) / toHeight));
    for (let x = 0; x < toWidth; x += 1) {
      const left = Math.floor((x * width) / toWidth);
      const right = Math.max(left + 1, Math.floor(((x + 1) * width) / toWidth));
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let sy = top; sy < bottom; sy += 1) {
        let index = (sy * width + left) * 4;
        for (let sx = left; sx < right; sx += 1) {
          red += source[index] ?? 0;
          green += source[index + 1] ?? 0;
          blue += source[index + 2] ?? 0;
          index += 4;
        }
      }
      const count = (bottom - top) * (right - left);
      const target = (y * toWidth + x) * 4;
      out[target] = Math.round(red / count);
      out[target + 1] = Math.round(green / count);
      out[target + 2] = Math.round(blue / count);
      out[target + 3] = 255;
    }
  }
  return out;
}

export function processReceiptImage(bytes: Uint8Array): ProcessedReceipt {
  if (bytes.byteLength === 0) return { ok: false, problem: "empty" };
  if (bytes.byteLength > MAX_RECEIPT_BYTES) return { ok: false, problem: "too_large" };
  // A JPEG starts with FF D8 FF. Anything else (PNG, WebP, HEIC, PDF, text) is not accepted
  // here: the app converts every photo to JPEG before sending it.
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { ok: false, problem: "unsupported" };
  // ...and ends with FF D9; a cut-off file does not.
  if (bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) return { ok: false, problem: "malformed" };

  const size = jpegSize(bytes);
  if (!size) return { ok: false, problem: "malformed" };
  if (size.width > MAX_EDGE_IN || size.height > MAX_EDGE_IN || size.width * size.height > MAX_PIXELS_IN) {
    return { ok: false, problem: "dimensions" };
  }

  // The image library expects Node's Buffer to exist.
  const scope = globalThis as { Buffer?: typeof Buffer };
  scope.Buffer ??= Buffer;

  let pixels: Uint8Array;
  let width: number;
  let height: number;
  try {
    const decoded = jpeg.decode(bytes, {
      useTArray: true,
      formatAsRGBA: true,
      tolerantDecoding: false,
      maxResolutionInMP: MAX_PIXELS_IN / 1_000_000,
      maxMemoryUsageInMB: 96,
    });
    ({ data: pixels, width, height } = decoded);
  } catch {
    return { ok: false, problem: "malformed" };
  }
  if (width !== size.width || height !== size.height || pixels.length !== width * height * 4) {
    return { ok: false, problem: "malformed" };
  }

  const longest = Math.max(width, height);
  if (longest > RECEIPT_MAX_EDGE) {
    const toWidth = Math.max(1, Math.round((width * RECEIPT_MAX_EDGE) / longest));
    const toHeight = Math.max(1, Math.round((height * RECEIPT_MAX_EDGE) / longest));
    pixels = downscale(pixels, width, height, toWidth, toHeight);
    width = toWidth;
    height = toHeight;
  }

  try {
    const encoded = jpeg.encode({ data: pixels, width, height }, RECEIPT_QUALITY);
    return { ok: true, jpeg: new Uint8Array(encoded.data), width, height };
  } catch {
    return { ok: false, problem: "malformed" };
  }
}
