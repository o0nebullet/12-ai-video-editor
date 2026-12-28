import { FaceLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url";

// Smart Frame face detection runs fully in the browser with the MediaPipe
// FaceLandmarker model already bundled with the app. No image leaves the
// device; the model file is served from the same origin as the app.
let runtime;
async function detector() {
  runtime ??= FaceLandmarker.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath },
    {
      baseOptions: {
        modelAssetPath: `${import.meta.env.BASE_URL}assets/effects/models/face-attachments/face_landmarker-v1.task`,
        delegate: "CPU",
      },
      runningMode: "IMAGE",
      numFaces: 5,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    },
  ).catch((error) => {
    runtime = null;
    throw error;
  });
  return runtime;
}

function faceBox(points) {
  let xMin = 1;
  let yMin = 1;
  let xMax = 0;
  let yMax = 0;
  for (const point of points) {
    xMin = Math.min(xMin, point.x);
    yMin = Math.min(yMin, point.y);
    xMax = Math.max(xMax, point.x);
    yMax = Math.max(yMax, point.y);
  }
  const width = xMax - xMin;
  const height = yMax - yMin;
  if (width < 0.01 || height < 0.01) return null;
  // Landmarks cover the face itself; expand upward/sideways so hair and
  // headwear stay inside the protected head box used for framing.
  return {
    xMin: Math.max(0, xMin - width * 0.18),
    yMin: Math.max(0, yMin - height * 0.42),
    xMax: Math.min(1, xMax + width * 0.18),
    yMax: Math.min(1, yMax + height * 0.12),
  };
}

let queue = Promise.resolve();
self.onmessage = ({ data }) => {
  queue = queue
    .catch(() => {})
    .then(async () => {
      try {
        const model = await detector();
        const result = model.detect(data.image);
        const faces = (result.faceLandmarks || [])
          .map((points) => faceBox(points))
          .filter(Boolean)
          .map((box) => ({ box, score: 1 }));
        self.postMessage({ id: data.id, faces });
      } catch (error) {
        self.postMessage({ id: data.id, error: String(error?.message || error) });
      } finally {
        data.image?.close?.();
      }
    });
};
