// Two-image optical-flow transition (Lab experiment).
//
// Pure pixel math on RGBA buffers so the same code runs in the browser
// panel and in Node checks. Design goals, learned from the first trial
// where a plain Farneback morph doubled the eyes/glasses/mouth:
//   1. Faces are aligned rigidly (translate + scale only) toward a shared
//      midpoint, never bent by the flow field.
//   2. Inside the face ellipse the transition is a short, smooth crossfade
//      instead of a warp, so facial features are not smeared sideways.
//   3. Optical flow is applied mainly to hair/body/background, with capped
//      magnitude and confidence weighting, so props that exist in only one
//      image fade in instead of dragging across the frame.

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const smoothstep = (edge0, edge1, value) => {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export function rgbaToGray(data, width, height) {
  const gray = new Float32Array(width * height);
  for (let pixel = 0, index = 0; pixel < gray.length; pixel += 1, index += 4) {
    gray[pixel] = data[index] * 0.299 + data[index + 1] * 0.587 + data[index + 2] * 0.114;
  }
  return gray;
}

function downscaleGray(gray, width, height, targetWidth) {
  const scale = targetWidth / width;
  const targetHeight = Math.max(2, Math.round(height * scale));
  const out = new Float32Array(targetWidth * targetHeight);
  for (let y = 0; y < targetHeight; y += 1) {
    const sourceY = (y + 0.5) / scale - 0.5;
    for (let x = 0; x < targetWidth; x += 1) {
      const sourceX = (x + 0.5) / scale - 0.5;
      out[y * targetWidth + x] = sampleGray(gray, width, height, sourceX, sourceY);
    }
  }
  return { gray: out, width: targetWidth, height: targetHeight, scale };
}

function sampleGray(gray, width, height, x, y) {
  const x0 = clamp(Math.floor(x), 0, width - 1);
  const y0 = clamp(Math.floor(y), 0, height - 1);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const fx = clamp(x - x0, 0, 1);
  const fy = clamp(y - y0, 0, 1);
  const top = gray[y0 * width + x0] * (1 - fx) + gray[y0 * width + x1] * fx;
  const bottom = gray[y1 * width + x0] * (1 - fx) + gray[y1 * width + x1] * fx;
  return top * (1 - fy) + bottom * fy;
}

// Block-matching flow on a coarse grid, smoothed and confidence weighted.
// Returns vectors in full-resolution pixel units on a grid.
export function computeGridFlow(grayFrom, grayTo, width, height, {
  flowWidth = 240,
  gridStep = 6,
  patchRadius = 4,
  searchRadius = 14,
} = {}) {
  const from = downscaleGray(grayFrom, width, height, flowWidth);
  const to = downscaleGray(grayTo, width, height, flowWidth);
  const fw = from.width;
  const fh = from.height;
  const cols = Math.ceil(fw / gridStep);
  const rows = Math.ceil(fh / gridStep);
  const vectors = new Float32Array(cols * rows * 3); // dx, dy, confidence
  const boundary = patchRadius + searchRadius + 1;
  const patchError = (cx, cy, dx, dy) => {
    let error = 0;
    let samples = 0;
    for (let oy = -patchRadius; oy <= patchRadius; oy += 2) {
      for (let ox = -patchRadius; ox <= patchRadius; ox += 2) {
        error += Math.abs(
          from.gray[(cy + oy) * fw + cx + ox]
          - to.gray[(cy + dy + oy) * fw + cx + dx + ox],
        );
        samples += 1;
      }
    }
    return error / samples;
  };
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const cx = clamp(col * gridStep + gridStep / 2, boundary, fw - boundary - 1);
      const cy = clamp(row * gridStep + gridStep / 2, boundary, fh - boundary - 1);
      const stillError = patchError(cx, cy, 0, 0);
      let bestError = stillError;
      let bestDx = 0;
      let bestDy = 0;
      for (let dy = -searchRadius; dy <= searchRadius; dy += 2) {
        for (let dx = -searchRadius; dx <= searchRadius; dx += 2) {
          if (!dx && !dy) continue;
          const error = patchError(cx, cy, dx, dy);
          // Prefer smaller shifts on near-ties: large jumps are usually
          // false matches on repeated texture (hair, clothing).
          const penalized = error + Math.hypot(dx, dy) * 0.35;
          if (penalized < bestError) {
            bestError = penalized;
            bestDx = dx;
            bestDy = dy;
          }
        }
      }
      const confidence = stillError > 1
        ? clamp((stillError - bestError) / stillError, 0, 1)
        : 0;
      // Weak matches become no-flow; a wrong vector tears the image far
      // worse than a plain crossfade at that spot.
      if (confidence < 0.12) {
        bestDx = 0;
        bestDy = 0;
      }
      const index = (row * cols + col) * 3;
      vectors[index] = bestDx / from.scale;
      vectors[index + 1] = bestDy / from.scale;
      vectors[index + 2] = confidence;
    }
  }
  // Smooth the grid so neighbouring cells do not tear the image apart.
  const smoothed = new Float32Array(vectors);
  for (let pass = 0; pass < 2; pass += 1) {
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        let sumX = 0;
        let sumY = 0;
        let sumW = 0;
        for (let oy = -1; oy <= 1; oy += 1) {
          for (let ox = -1; ox <= 1; ox += 1) {
            const nx = col + ox;
            const ny = row + oy;
            if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
            const nIndex = (ny * cols + nx) * 3;
            const weight = 0.25 + vectors[nIndex + 2];
            sumX += vectors[nIndex] * weight;
            sumY += vectors[nIndex + 1] * weight;
            sumW += weight;
          }
        }
        const index = (row * cols + col) * 3;
        smoothed[index] = sumX / sumW;
        smoothed[index + 1] = sumY / sumW;
      }
    }
    vectors.set(smoothed);
  }
  return { vectors, cols, rows, gridStep, scale: from.scale };
}

function sampleFlow(flow, x, y) {
  const gx = clamp((x * flow.scale) / flow.gridStep - 0.5, 0, flow.cols - 1);
  const gy = clamp((y * flow.scale) / flow.gridStep - 0.5, 0, flow.rows - 1);
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = Math.min(flow.cols - 1, x0 + 1);
  const y1 = Math.min(flow.rows - 1, y0 + 1);
  const fx = gx - x0;
  const fy = gy - y0;
  const read = (col, row, channel) => flow.vectors[(row * flow.cols + col) * 3 + channel];
  const mix = (channel) => {
    const top = read(x0, y0, channel) * (1 - fx) + read(x1, y0, channel) * fx;
    const bottom = read(x0, y1, channel) * (1 - fx) + read(x1, y1, channel) * fx;
    return top * (1 - fy) + bottom * fy;
  };
  return { dx: mix(0), dy: mix(1), confidence: mix(2) };
}

function sampleRgba(data, width, height, x, y, out) {
  const x0 = clamp(Math.floor(x), 0, width - 1);
  const y0 = clamp(Math.floor(y), 0, height - 1);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const fx = clamp(x - x0, 0, 1);
  const fy = clamp(y - y0, 0, 1);
  for (let channel = 0; channel < 3; channel += 1) {
    const top = data[(y0 * width + x0) * 4 + channel] * (1 - fx)
      + data[(y0 * width + x1) * 4 + channel] * fx;
    const bottom = data[(y1 * width + x0) * 4 + channel] * (1 - fx)
      + data[(y1 * width + x1) * 4 + channel] * fx;
    out[channel] = top * (1 - fy) + bottom * fy;
  }
}

function faceGeometry(face, width, height) {
  if (!face?.box) return null;
  const { xMin, yMin, xMax, yMax } = face.box;
  return {
    cx: ((xMin + xMax) / 2) * width,
    cy: ((yMin + yMax) / 2) * height,
    rx: Math.max(8, ((xMax - xMin) / 2) * width * 1.25),
    ry: Math.max(8, ((yMax - yMin) / 2) * height * 1.18),
  };
}

// How different the two faces sit; used for the honest quality warning.
export function faceMismatch(faceA, faceB) {
  if (!faceA?.box || !faceB?.box) return { level: "unknown", centerShift: 0, sizeRatio: 1 };
  const centerA = [(faceA.box.xMin + faceA.box.xMax) / 2, (faceA.box.yMin + faceA.box.yMax) / 2];
  const centerB = [(faceB.box.xMin + faceB.box.xMax) / 2, (faceB.box.yMin + faceB.box.yMax) / 2];
  const centerShift = Math.hypot(centerA[0] - centerB[0], centerA[1] - centerB[1]);
  const sizeA = Math.max(0.01, faceA.box.xMax - faceA.box.xMin);
  const sizeB = Math.max(0.01, faceB.box.xMax - faceB.box.xMin);
  const sizeRatio = Math.max(sizeA, sizeB) / Math.min(sizeA, sizeB);
  const level = centerShift > 0.16 || sizeRatio > 1.45
    ? "high"
    : centerShift > 0.07 || sizeRatio > 1.2
      ? "medium"
      : "low";
  return { level, centerShift, sizeRatio };
}

export function prepareTwoImageFlow(imageA, imageB, width, height, { faceA = null, faceB = null } = {}) {
  const grayA = rgbaToGray(imageA, width, height);
  const grayB = rgbaToGray(imageB, width, height);
  return {
    width,
    height,
    flowAB: computeGridFlow(grayA, grayB, width, height),
    flowBA: computeGridFlow(grayB, grayA, width, height),
    faceGeoA: faceGeometry(faceA, width, height),
    faceGeoB: faceGeometry(faceB, width, height),
    mismatch: faceMismatch(faceA, faceB),
  };
}

// Render one transition frame. t in [0, 1]. Returns a new RGBA buffer.
export function renderTwoImageFlowFrame(imageA, imageB, prepared, t, {
  faceProtect = 0.92,
  maxFlowRatio = 0.055,
} = {}) {
  const { width, height, flowAB, flowBA, faceGeoA, faceGeoB } = prepared;
  const out = new Uint8ClampedArray(width * height * 4);
  const eased = t * t * (3 - 2 * t);
  const maxFlow = Math.max(width, height) * maxFlowRatio;
  const hasFaces = Boolean(faceGeoA && faceGeoB);
  const faceCx = hasFaces ? faceGeoA.cx + (faceGeoB.cx - faceGeoA.cx) * eased : 0;
  const faceCy = hasFaces ? faceGeoA.cy + (faceGeoB.cy - faceGeoA.cy) * eased : 0;
  const faceRx = hasFaces ? faceGeoA.rx + (faceGeoB.rx - faceGeoA.rx) * eased : 1;
  const faceRy = hasFaces ? faceGeoA.ry + (faceGeoB.ry - faceGeoA.ry) * eased : 1;
  // Rigid face alignment: each face travels to the shared midpoint, so
  // eyes/glasses/mouth land on top of each other instead of doubling.
  const shiftAx = hasFaces ? (faceCx - faceGeoA.cx) : 0;
  const shiftAy = hasFaces ? (faceCy - faceGeoA.cy) : 0;
  const shiftBx = hasFaces ? (faceCx - faceGeoB.cx) : 0;
  const shiftBy = hasFaces ? (faceCy - faceGeoB.cy) : 0;
  const scaleA = hasFaces ? faceRx / faceGeoA.rx : 1;
  const scaleB = hasFaces ? faceRx / faceGeoB.rx : 1;
  // Face crossfade is concentrated around the middle so only one face is
  // dominant for most of the transition.
  const faceAlpha = smoothstep(0.32, 0.68, t);
  const colorA = [0, 0, 0];
  const colorB = [0, 0, 0];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let faceMask = 0;
      let shiftWeight = 0;
      if (hasFaces) {
        const nx = (x - faceCx) / faceRx;
        const ny = (y - faceCy) / faceRy;
        const distance = Math.sqrt(nx * nx + ny * ny);
        faceMask = 1 - smoothstep(0.82, 1.28, distance);
        // Rigid alignment fades out away from the face so the background
        // does not slide and expose bands at the frame edges.
        shiftWeight = 1 - smoothstep(1.1, 2.4, distance);
      }
      const flowStrength = 1 - faceMask * faceProtect;
      const flowA = sampleFlow(flowAB, x, y);
      const flowB = sampleFlow(flowBA, x, y);
      const capA = Math.min(1, maxFlow / Math.max(1, Math.hypot(flowA.dx, flowA.dy)));
      const capB = Math.min(1, maxFlow / Math.max(1, Math.hypot(flowB.dx, flowB.dy)));
      const weightA = flowStrength * (0.1 + 0.9 * flowA.confidence) * capA;
      const weightB = flowStrength * (0.1 + 0.9 * flowB.confidence) * capB;
      // Source coordinates: rigid face alignment blended with flow warp.
      const alignAx = faceGeoA ? faceGeoA.cx + (x - faceCx) / scaleA : x;
      const alignAy = faceGeoA ? faceGeoA.cy + (y - faceCy) / scaleA : y;
      const alignBx = faceGeoB ? faceGeoB.cx + (x - faceCx) / scaleB : x;
      const alignBy = faceGeoB ? faceGeoB.cy + (y - faceCy) / scaleB : y;
      const sourceAx = (x - shiftAx * shiftWeight - flowA.dx * eased * weightA) * (1 - faceMask)
        + alignAx * faceMask;
      const sourceAy = (y - shiftAy * shiftWeight - flowA.dy * eased * weightA) * (1 - faceMask)
        + alignAy * faceMask;
      const sourceBx = (x - shiftBx * shiftWeight + flowB.dx * (1 - eased) * weightB) * (1 - faceMask)
        + alignBx * faceMask;
      const sourceBy = (y - shiftBy * shiftWeight + flowB.dy * (1 - eased) * weightB) * (1 - faceMask)
        + alignBy * faceMask;
      sampleRgba(imageA, width, height, sourceAx, sourceAy, colorA);
      sampleRgba(imageB, width, height, sourceBx, sourceBy, colorB);
      const alpha = eased * (1 - faceMask) + faceAlpha * faceMask;
      const index = (y * width + x) * 4;
      out[index] = colorA[0] * (1 - alpha) + colorB[0] * alpha;
      out[index + 1] = colorA[1] * (1 - alpha) + colorB[1] * alpha;
      out[index + 2] = colorA[2] * (1 - alpha) + colorB[2] * alpha;
      out[index + 3] = 255;
    }
  }
  return out;
}
