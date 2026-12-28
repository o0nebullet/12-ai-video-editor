// Browser-local face detection for Smart Frame. The MediaPipe worker and
// its model are bundled with the app, so frames never leave the device.
let worker = null;
let sequence = 0;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  if (typeof Worker === "undefined") return null;
  worker = new Worker(new URL("../workers/smart-frame-face.worker.js", import.meta.url), {
    type: "module",
  });
  worker.addEventListener("message", (event) => {
    const { id, faces, error } = event.data || {};
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    clearTimeout(entry.timer);
    if (error) entry.reject(new Error(error));
    else entry.resolve(Array.isArray(faces) ? faces : []);
  });
  worker.addEventListener("error", (event) => {
    const error = new Error(event.message || "Nhận diện khuôn mặt thất bại");
    pending.forEach((entry) => {
      clearTimeout(entry.timer);
      entry.reject(error);
    });
    pending.clear();
    worker?.terminate();
    worker = null;
  });
  return worker;
}

// Accepts an ImageBitmap (transferred to the worker) and resolves with
// normalized face boxes, largest/most central first. Resolves with an
// empty list when detection is unavailable so callers can fall back to
// subject-only framing instead of failing the whole analysis.
export async function detectSmartFrameFaces(bitmap, { timeoutMs = 30000 } = {}) {
  const target = getWorker();
  if (!target || !bitmap) {
    bitmap?.close?.();
    return [];
  }
  sequence += 1;
  const id = sequence;
  try {
    const faces = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("Nhận diện khuôn mặt quá thời gian chờ"));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      target.postMessage({ id, image: bitmap }, [bitmap]);
    });
    return faces
      .filter((face) => face?.box)
      .sort((left, right) => {
        const rank = (face) => {
          const { xMin, yMin, xMax, yMax } = face.box;
          const area = (xMax - xMin) * (yMax - yMin);
          const centerDistance = Math.hypot((xMin + xMax) / 2 - 0.5, (yMin + yMax) / 2 - 0.4);
          return area - centerDistance * 0.02;
        };
        return rank(right) - rank(left);
      });
  } catch {
    return [];
  }
}

export function disposeSmartFrameFaceDetection() {
  pending.forEach((entry) => clearTimeout(entry.timer));
  pending.clear();
  worker?.terminate();
  worker = null;
}
