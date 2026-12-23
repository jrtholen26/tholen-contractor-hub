import jpeg from "jpeg-js";

/** A real JPEG of the given size: a colour gradient with a red corner. */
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
