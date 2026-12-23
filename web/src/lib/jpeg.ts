/** JPEG encoding, off the main thread where workers allow it. */

export interface FrameEncoder {
  /** Takes ownership of the bitmap. */
  encode(bitmap: ImageBitmap): Promise<ArrayBuffer>;
  close(): void;
}

export async function toJpeg(bitmap: ImageBitmap): Promise<ArrayBuffer> {
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.7 });
    return await blob.arrayBuffer();
  } finally {
    bitmap.close();
  }
}

/** One request at a time: the caller waits for each frame before the next. */
export function createEncoder(): FrameEncoder {
  let worker: Worker | null = null;
  let pending: { resolve(jpeg: ArrayBuffer): void; reject(error: Error): void } | null = null;
  const stop = () => {
    worker?.terminate();
    worker = null;
    pending?.reject(new Error("encoder stopped"));
    pending = null;
  };
  try {
    worker = new Worker(new URL("./jpeg.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<ArrayBuffer | null>) => {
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
      if (!worker) return toJpeg(bitmap);
      return new Promise((resolve, reject) => {
        pending = { resolve, reject };
        worker!.postMessage(bitmap, [bitmap]);
      });
    },
    close: stop,
  };
}
