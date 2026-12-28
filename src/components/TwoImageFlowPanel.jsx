import { CheckCircle, CircleNotch, DownloadSimple, Flask, Images, Pause, Play, Warning } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";

import { encodeAvatarFrames } from "../lib/editorRuntime.js";
import { createVideoTrackFramesFromBlobs } from "../lib/media.js";
import { detectSmartFrameFaces } from "../lib/smartFrameFace.js";
import { prepareTwoImageFlow, renderTwoImageFlowFrame } from "../lib/twoImageOpticalFlow.js";

async function loadImageElement(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

function coverCropData(image, width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: false });
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  context.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
  return { canvas, data: context.getImageData(0, 0, width, height).data };
}

export function TwoImageFlowPanel({ t, segment, onAssetReady }) {
  const [firstImage, setFirstImage] = useState(null);
  const [lastImage, setLastImage] = useState(null);
  const [duration, setDuration] = useState(3);
  const [status, setStatus] = useState("idle");
  const [progress, setProgress] = useState(0);
  const [warning, setWarning] = useState("");
  const [error, setError] = useState("");
  const [previewFrames, setPreviewFrames] = useState([]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState("");
  const objectUrlsRef = useRef([]);

  useEffect(() => {
    if (segment?.type === "image" && segment?.src) {
      setFirstImage((current) => current || { url: segment.src, name: segment.name || "Ảnh đầu" });
    }
  }, [segment?.id, segment?.src, segment?.type, segment?.name]);

  useEffect(() => () => {
    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    if (!playing || previewFrames.length < 2) return undefined;
    const interval = window.setInterval(() => {
      setFrameIndex((current) => (current + 1) % previewFrames.length);
    }, 1000 / 30);
    return () => window.clearInterval(interval);
  }, [playing, previewFrames]);

  const pickImage = (setter) => (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.push(url);
    setter({ url, name: file.name });
    setStatus("idle");
    setWarning("");
    setError("");
  };

  const generate = async () => {
    if (!firstImage || !lastImage || status === "running") return;
    setStatus("running");
    setProgress(0);
    setWarning("");
    setError("");
    setPreviewFrames([]);
    setDownloadUrl("");
    try {
      const [imageA, imageB] = await Promise.all([
        loadImageElement(firstImage.url),
        loadImageElement(lastImage.url),
      ]);
      const aspect = imageA.naturalWidth / Math.max(1, imageA.naturalHeight);
      let width = Math.min(720, imageA.naturalWidth);
      let height = Math.round(width / aspect);
      if (height > 1280) {
        height = 1280;
        width = Math.round(height * aspect);
      }
      width = Math.max(2, width - (width % 2));
      height = Math.max(2, height - (height % 2));
      const cropA = coverCropData(imageA, width, height);
      const cropB = coverCropData(imageB, width, height);
      const [facesA, facesB] = await Promise.all([
        createImageBitmap(cropA.canvas).then((bitmap) => detectSmartFrameFaces(bitmap)),
        createImageBitmap(cropB.canvas).then((bitmap) => detectSmartFrameFaces(bitmap)),
      ]);
      const faceA = facesA[0] || null;
      const faceB = facesB[0] || null;
      const prepared = prepareTwoImageFlow(cropA.data, cropB.data, width, height, { faceA, faceB });
      if (!faceA || !faceB) setWarning(t("effectFlowTwoNoFace"));
      else if (prepared.mismatch.level === "high") setWarning(t("effectFlowTwoWarningHigh"));
      else if (prepared.mismatch.level === "medium") setWarning(t("effectFlowTwoWarningMedium"));
      const fps = 30;
      const totalFrames = Math.max(2, Math.round(duration * fps));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { alpha: false });
      const frameBlobs = [];
      const previews = [];
      for (let index = 0; index < totalFrames; index += 1) {
        const rawT = index / (totalFrames - 1);
        // Hold each still briefly at both ends, morph in between.
        const morphT = Math.max(0, Math.min(1, (rawT - 0.15) / 0.7));
        const frame = renderTwoImageFlowFrame(cropA.data, cropB.data, prepared, morphT);
        context.putImageData(new ImageData(frame, width, height), 0, 0);
        const blob = await new Promise((resolve, reject) => canvas.toBlob(
          (next) => (next ? resolve(next) : reject(new Error(t("effectFlowTwoFailed")))),
          "image/jpeg",
          0.9,
        ));
        frameBlobs.push(blob);
        if (index % 3 === 0 || index === totalFrames - 1) {
          const previewUrl = URL.createObjectURL(blob);
          objectUrlsRef.current.push(previewUrl);
          previews.push(previewUrl);
        }
        setProgress(Math.round(((index + 1) / totalFrames) * 80));
        if (index % 4 === 3) await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      const keyframeTimes = frameBlobs.map((_, index) => (index / (totalFrames - 1)) * duration);
      const [blob, trackFrames] = await Promise.all([
        encodeAvatarFrames(frameBlobs, width, height, fps, keyframeTimes, duration, {
          onProgress: (value) => setProgress(80 + Math.round(value * 20)),
        }),
        createVideoTrackFramesFromBlobs(frameBlobs, { duration, width, height }),
      ]);
      const resultUrl = URL.createObjectURL(blob);
      objectUrlsRef.current.push(resultUrl);
      setDownloadUrl(resultUrl);
      setPreviewFrames(previews);
      setFrameIndex(0);
      setPlaying(true);
      await onAssetReady?.({
        type: "video",
        name: `lab-2-anh-${new Date().toISOString().replaceAll(":", "-").replace(/\..+$/, "")}.webm`,
        meta: `${width} x ${height} · Lab 2 ảnh optical flow · ${duration}s`,
        blob,
        duration,
        width,
        height,
        trackFrames,
        trackFrameDuration: duration,
        generatedBy: "two-image-optical-flow",
        diagnostics: {
          faceDetected: Boolean(faceA && faceB),
          mismatchLevel: prepared.mismatch.level,
          centerShift: prepared.mismatch.centerShift,
          sizeRatio: prepared.mismatch.sizeRatio,
        },
      });
      setProgress(100);
      setStatus("complete");
    } catch (generateError) {
      setStatus("error");
      setError(generateError?.message || t("effectFlowTwoFailed"));
    }
  };

  const imagePicker = (label, value, setter) => (
    <label className="two-image-picker">
      <span>{label}</span>
      {value ? <img src={value.url} alt="" /> : <Images size={26} />}
      <strong>{value?.name || t("effectFlowTwoChoose")}</strong>
      <input type="file" accept="image/*" onChange={pickImage(setter)} />
    </label>
  );

  return (
    <div className="two-image-flow">
      <section className="optical-flow-lab-heading">
        <span><Flask size={18} weight="duotone" /></span>
        <div>
          <small>{t("effectFlowLabKicker")}</small>
          <strong>{t("effectFlowTwoTitle")}</strong>
          <p>{t("effectFlowTwoHint")}</p>
        </div>
        <em>{t("effectFlowExperimental")}</em>
      </section>

      <div className="two-image-pickers">
        {imagePicker(t("effectFlowTwoFirst"), firstImage, setFirstImage)}
        {imagePicker(t("effectFlowTwoLast"), lastImage, setLastImage)}
      </div>

      <div className="optical-flow-note">
        <Warning size={18} />
        <span><strong>{t("effectFlowTwoWarningTitle")}</strong>{t("effectFlowTwoWarningHint")}</span>
      </div>
      {warning ? <div className="optical-flow-note is-warning" role="status"><Warning size={18} /><span>{warning}</span></div> : null}
      {error ? <div className="optical-flow-error" role="alert"><span>{error}</span></div> : null}

      <label className="two-image-duration">
        <span>{t("effectFlowTwoDuration")}<output>{duration}s</output></span>
        <input type="range" min="1" max="5" step="0.5" value={duration} disabled={status === "running"} onChange={(event) => setDuration(Number(event.target.value))} />
      </label>

      {previewFrames.length ? (
        <section className="two-image-preview">
          <img src={previewFrames[frameIndex]} alt="" />
          <div className="optical-flow-stage-controls">
            <button type="button" onClick={() => setPlaying((value) => !value)}>{playing ? <Pause size={13} weight="fill" /> : <Play size={13} weight="fill" />}</button>
            <input type="range" min="0" max={previewFrames.length - 1} value={frameIndex} onChange={(event) => { setPlaying(false); setFrameIndex(Number(event.target.value)); }} />
          </div>
        </section>
      ) : null}

      <div className="optical-flow-actions">
        <button className="optical-flow-run" type="button" disabled={!firstImage || !lastImage || status === "running"} onClick={generate}>
          {status === "running" ? <CircleNotch size={17} className="spin" /> : <Flask size={17} weight="fill" />}
          {status === "running" ? `${t("effectFlowTwoGenerating")} ${progress}%` : t("effectFlowTwoGenerate")}
        </button>
        {status === "complete" ? <span><CheckCircle size={15} weight="fill" />{t("effectFlowTwoDone")}</span> : null}
        {downloadUrl ? <a className="panel-secondary two-image-download" href={downloadUrl} download="lab-2-anh.webm"><DownloadSimple size={15} />{t("effectFlowTwoDownload")}</a> : null}
      </div>
    </div>
  );
}
