import { toJpeg } from "./jpeg";

onmessage = async ({ data }: MessageEvent<ImageBitmap>) => {
  try {
    const jpeg = await toJpeg(data);
    postMessage(jpeg, { transfer: [jpeg] });
  } catch {
    postMessage(null);
  }
};
