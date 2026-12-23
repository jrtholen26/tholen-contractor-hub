// @vitest-environment node
import jpeg from "jpeg-js";
import { describe, expect, it } from "vitest";

import { processReceiptImage } from "@/lib/data/receipt-image.server";

/** A real JPEG of the given size: a grey gradient with a red corner. */
export function makeJpeg(width: number, height: number, quality = 90): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const corner = x < width / 4 && y < height / 4;
      data[index] = corner ? 220 : (x * 255) / width;
      data[index + 1] = corner ? 20 : (y * 255) / height;
      data[index + 2] = corner ? 20 : 128;
      data[index + 3] = 255;
    }
  }
  return new Uint8Array(jpeg.encode({ data, width, height }, quality).data);
}

const ascii = (text: string) => new TextEncoder().encode(text);

describe("receipt photo check", () => {
  it("accepts a real JPEG and writes a fresh one of the same size when it is small enough", () => {
    const original = makeJpeg(800, 600);
    const result = processReceiptImage(original);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect([result.width, result.height]).toEqual([800, 600]);
    expect(Array.from(result.jpeg.slice(0, 3))).toEqual([0xff, 0xd8, 0xff]);
    expect(Buffer.from(result.jpeg).equals(Buffer.from(original))).toBe(false);
    const again = jpeg.decode(result.jpeg, { useTArray: true });
    expect([again.width, again.height]).toEqual([800, 600]);
    // The red corner is still red: the picture survived, not just the header.
    expect(again.data[0]).toBeGreaterThan(180);
    expect(again.data[1]).toBeLessThan(80);
  });

  it("shrinks larger photos to 1600 pixels on the longest edge, either way round", () => {
    const wide = processReceiptImage(makeJpeg(2400, 1200));
    expect(wide).toMatchObject({ ok: true, width: 1600, height: 800 });
    const tall = processReceiptImage(makeJpeg(900, 2700));
    expect(tall).toMatchObject({ ok: true, width: 533, height: 1600 });
    if (wide.ok) expect(wide.jpeg.byteLength).toBeLessThan(5 * 1024 * 1024);
  });

  it("drops anything hidden in the file besides the picture", () => {
    const original = makeJpeg(64, 64);
    // A comment segment carrying text, inserted right after the start marker.
    const secret = ascii("SECRET-LOCATION-51.5,-0.12");
    const segment = new Uint8Array([0xff, 0xfe, 0, secret.length + 2, ...secret]);
    const tagged = new Uint8Array([...original.slice(0, 2), ...segment, ...original.slice(2)]);
    const result = processReceiptImage(tagged);
    expect(result.ok).toBe(true);
    if (result.ok) expect(Buffer.from(result.jpeg).includes("SECRET-LOCATION")).toBe(false);
  });

  it("refuses files that are not JPEG photos, whatever they are called", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    const webp = ascii("RIFF\u0000\u0000\u0000\u0000WEBPVP8 ");
    const pdf = ascii("%PDF-1.7\n1 0 obj\n");
    const html = ascii("<html><script>alert(1)</script></html>");
    for (const file of [png, webp, pdf, html, ascii("just some text")]) {
      expect(processReceiptImage(file)).toEqual({ ok: false, problem: "unsupported" });
    }
    expect(processReceiptImage(new Uint8Array())).toEqual({ ok: false, problem: "empty" });
  });

  it("refuses damaged JPEGs", () => {
    const good = makeJpeg(200, 200);
    // Cut off half way.
    expect(processReceiptImage(good.slice(0, good.length / 2))).toEqual({ ok: false, problem: "malformed" });
    // The right first and last bytes with rubbish between them.
    const shell = new Uint8Array(400).fill(0x41);
    shell.set([0xff, 0xd8, 0xff, 0xe0], 0);
    shell.set([0xff, 0xd9], 398);
    expect(processReceiptImage(shell)).toEqual({ ok: false, problem: "malformed" });
    // A script with JPEG markers wrapped round it.
    const wrapped = new Uint8Array([0xff, 0xd8, 0xff, ...ascii("<script>alert(1)</script>"), 0xff, 0xd9]);
    expect(processReceiptImage(wrapped)).toEqual({ ok: false, problem: "malformed" });
    // Real header, picture data destroyed.
    const broken = good.slice();
    broken.fill(0, 700, broken.length - 2);
    const result = processReceiptImage(broken);
    expect(result.ok).toBe(false);
  });

  it("refuses pictures that claim enormous dimensions, without decoding them", () => {
    const small = makeJpeg(32, 32);
    const frame = small.findIndex((byte, index) => byte === 0xff && small[index + 1] === 0xc0);
    expect(frame).toBeGreaterThan(0);
    const bomb = small.slice();
    bomb.set([0x4e, 0x20, 0x4e, 0x20], frame + 5); // 20000 x 20000
    expect(processReceiptImage(bomb)).toEqual({ ok: false, problem: "dimensions" });
  });

  it("refuses files over 5 MB", () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set([0xff, 0xd8, 0xff], 0);
    expect(processReceiptImage(big)).toEqual({ ok: false, problem: "too_large" });
  });
});
