// Browser-only: turns whatever the camera or photo library hands over into a small JPEG before
// it is sent, so a receipt uploads quickly on a phone connection. The server checks and
// re-encodes the result again; this step is for speed, not for security.
import { MAX_RECEIPT_BYTES, RECEIPT_MAX_EDGE, RECEIPT_QUALITY } from "@/lib/data/expenses";

export type PreparedPhoto = { ok: true; blob: Blob } | { ok: false; message: string };

const UNREADABLE = "That file isn't a photo we can read. Take a photo, or choose a JPEG or PNG picture.";
const TOO_LARGE = "That photo is too large to send. Take the photo again.";

interface Picture {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

async function readPicture(file: File): Promise<Picture> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch {
      // Some browsers can show a format in an image element that they cannot read this way.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("unreadable"));
      image.src = url;
    });
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch (problem) {
    URL.revokeObjectURL(url);
    throw problem;
  }
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

export async function prepareReceiptPhoto(file: File): Promise<PreparedPhoto> {
  if (file.size === 0) return { ok: false, message: "That photo is empty. Take the photo again." };
  if (file.type !== "" && !file.type.startsWith("image/")) return { ok: false, message: UNREADABLE };

  let picture: Picture;
  try {
    picture = await readPicture(file);
  } catch {
    return { ok: false, message: UNREADABLE };
  }
  try {
    if (picture.width < 1 || picture.height < 1) return { ok: false, message: UNREADABLE };
    const scale = Math.min(1, RECEIPT_MAX_EDGE / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return { ok: false, message: UNREADABLE };
    // A white sheet first, so see-through pictures do not turn black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture.source, 0, 0, canvas.width, canvas.height);

    for (const quality of [RECEIPT_QUALITY / 100, 0.6, 0.45]) {
      const blob = await toJpeg(canvas, quality);
      if (!blob) return { ok: false, message: UNREADABLE };
      if (blob.size <= MAX_RECEIPT_BYTES) return { ok: true, blob };
    }
    return { ok: false, message: TOO_LARGE };
  } finally {
    picture.release();
  }
}
