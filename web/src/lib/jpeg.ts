/** JPEG encoding, off the main thread where workers allow it. */

export interface EncodedFrame {
  jpeg: ArrayBuffer;
  /** The picture small and grey, a byte a pixel, for the server to compare. */
  overview: ArrayBuffer;
}

export interface FrameEncoder {
  /** Takes ownership of the bitmap. */
  encode(bitmap: ImageBitmap): Promise<EncodedFrame>;
  close(): void;
}

export const OVERVIEW: [number, number] = [384, 216]; // as in src/skyhand/frames.py

export function greys(rgba: Uint8ClampedArray): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) {
    const at = i * 4;
    out[i] = (rgba[at]! * 77 + rgba[at + 1]! * 150 + rgba[at + 2]! * 29) >> 8;
  }
  return out;
}

export async function encodeFrame(bitmap: ImageBitmap): Promise<EncodedFrame> {
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.7 });
    // Stretched to the same shape whatever the screen's: points on it are relative.
    const [width, height] = OVERVIEW;
    const small = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })!;
    small.imageSmoothingQuality = "medium"; // every pixel counts, not one in four
    small.drawImage(bitmap, 0, 0, width, height);
    const overview = greys(small.getImageData(0, 0, width, height).data).buffer;
    return { jpeg: await blob.arrayBuffer(), overview };
  } finally {
    bitmap.close();
  }
}

/** One request at a time: the caller waits for each frame before the next. */
export function createEncoder(): FrameEncoder {
  let worker: Worker | null = null;
  let pending: { resolve(frame: EncodedFrame): void; reject(error: Error): void } | null = null;
  const stop = () => {
    worker?.terminate();
    worker = null;
    pending?.reject(new Error("encoder stopped"));
    pending = null;
  };
  try {
    worker = new Worker(new URL("./jpeg.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<EncodedFrame | null>) => {
      if (data) pending?.resolve(data);
      else pending?.reject(new Error("encoding failed"));
      pending = null;
    };
    worker.onerror = stop; // later frames are encoded here instead
  } catch {
    // no workers: encode on this thread
  }
  return {
    encode(bitmap) {
      if (!worker) return encodeFrame(bitmap);
      return new Promise((resolve, reject) => {
        pending = { resolve, reject };
        worker!.postMessage(bitmap, [bitmap]);
      });
    },
    close: stop,
  };
}
