import { encodeFrame } from "./jpeg";

onmessage = async ({ data }: MessageEvent<ImageBitmap>) => {
  try {
    const frame = await encodeFrame(data);
    postMessage(frame, { transfer: [frame.jpeg, frame.overview] });
  } catch {
    postMessage(null);
  }
};
