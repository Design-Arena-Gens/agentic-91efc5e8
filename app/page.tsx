"use client";

import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

type MotionStyle =
  | "zoom-in"
  | "zoom-out"
  | "pan-left"
  | "pan-right"
  | "pan-up"
  | "pan-down"
  | "zoom-pan";

const motionOptions: { value: MotionStyle; label: string; description: string }[] = [
  { value: "zoom-in", label: "Zoom In", description: "Slow cinematic push toward the subject." },
  { value: "zoom-out", label: "Zoom Out", description: "Pull away to reveal more of the frame." },
  { value: "pan-left", label: "Pan Left", description: "Smooth horizontal movement toward the left." },
  { value: "pan-right", label: "Pan Right", description: "Smooth horizontal movement toward the right." },
  { value: "pan-up", label: "Pan Up", description: "Elegant vertical motion toward the top." },
  { value: "pan-down", label: "Pan Down", description: "Relaxed downward glide across the scene." },
  { value: "zoom-pan", label: "Zoom & Drift", description: "Balanced zoom with gentle diagonal drift." }
];

const MAX_EXPORT_DIMENSION = 1080;

export default function HomePage() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState<number>(6);
  const [fps, setFps] = useState<number>(30);
  const [motion, setMotion] = useState<MotionStyle>("zoom-pan");
  const [intensity, setIntensity] = useState<number>(60);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const dropRef = useRef<HTMLLabelElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }
    };
  }, [previewUrl, videoUrl]);

  const handleFile = useCallback((file: File | null) => {
    if (!file) {
      setSelectedFile(null);
      setPreviewUrl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl((prev) => {
      if (prev) {
        URL.revokeObjectURL(prev);
      }
      return objectUrl;
    });
    setVideoUrl((prev) => {
      if (prev) {
        URL.revokeObjectURL(prev);
      }
      return null;
    });
  }, []);

  const onFileChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const files = event.target.files;
      if (files && files[0]) {
        handleFile(files[0]);
      }
    },
    [handleFile]
  );

  const onDrop = useCallback(
    (event: React.DragEvent<HTMLLabelElement>) => {
      event.preventDefault();
      if (event.dataTransfer.files && event.dataTransfer.files[0]) {
        handleFile(event.dataTransfer.files[0]);
      }
      dropRef.current?.classList.remove("dragging");
    },
    [handleFile]
  );

  const onDragOver = useCallback((event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    dropRef.current?.classList.add("dragging");
  }, []);

  const onDragLeave = useCallback((event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    dropRef.current?.classList.remove("dragging");
  }, []);

  const estimatedSize = useMemo(() => {
    const bitrate = 6_000_000; // 6 Mbps
    const bytes = (bitrate / 8) * duration;
    if (bytes < 1_000_000) {
      return `${(bytes / 1_024).toFixed(0)} KB`;
    }
    if (bytes < 1_000_000_000) {
      return `${(bytes / 1_048_576).toFixed(1)} MB`;
    }
    return `${(bytes / 1_073_741_824).toFixed(2)} GB`;
  }, [duration]);

  const generateVideo = useCallback(async () => {
    if (!selectedFile) {
      return;
    }

    try {
      setIsGenerating(true);
      setStatusMessage("Preparing your cinematic canvas...");

      const bitmap = await createImageBitmap(selectedFile);
      const scale = Math.min(MAX_EXPORT_DIMENSION / bitmap.width, MAX_EXPORT_DIMENSION / bitmap.height, 1);
      const canvasWidth = Math.round(bitmap.width * scale);
      const canvasHeight = Math.round(bitmap.height * scale);

      const canvas = document.createElement("canvas");
      canvas.width = canvasWidth;
      canvas.height = canvasHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Canvas context unavailable");
      }

      const stream = canvas.captureStream(fps);
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
        ? "video/webm;codecs=vp8"
        : "video/webm";

      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 6_000_000
      });

      const totalFrames = Math.max(1, Math.round(duration * fps));
      let frameIndex = 0;
      let stopResolve: (() => void) | null = null;
      const stopPromise = new Promise<void>((resolve) => {
        stopResolve = resolve;
      });

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunks.push(event.data);
        }
      };
      recorder.onstop = () => {
        stopResolve?.();
      };
      recorder.start();

      const motionAmount = intensity / 100;
      const maxZoom = 1 + 0.22 * motionAmount;
      const panDelta = 0.22 * motionAmount;

      const drawFrame = () => {
        const progress = frameIndex / totalFrames;
        const easedProgress = 1 - Math.pow(1 - progress, 3);

        let scaleFactor = 1;
        let offsetX = 0;
        let offsetY = 0;

        switch (motion) {
          case "zoom-in":
            scaleFactor = 1 + (maxZoom - 1) * easedProgress;
            break;
          case "zoom-out":
            scaleFactor = maxZoom - (maxZoom - 1) * easedProgress;
            break;
          case "pan-left":
            offsetX = canvasWidth * panDelta * easedProgress;
            break;
          case "pan-right":
            offsetX = -canvasWidth * panDelta * easedProgress;
            break;
          case "pan-up":
            offsetY = canvasHeight * panDelta * easedProgress;
            break;
          case "pan-down":
            offsetY = -canvasHeight * panDelta * easedProgress;
            break;
          case "zoom-pan":
            scaleFactor = 1 + (maxZoom - 1) * easedProgress;
            offsetX = -canvasWidth * panDelta * easedProgress * 0.6;
            offsetY = canvasHeight * panDelta * easedProgress * 0.6;
            break;
        }

        ctx.save();
        ctx.clearRect(0, 0, canvasWidth, canvasHeight);

        const drawWidth = canvasWidth * scaleFactor;
        const drawHeight = canvasHeight * scaleFactor;
        const drawX = (canvasWidth - drawWidth) / 2 + offsetX;
        const drawY = (canvasHeight - drawHeight) / 2 + offsetY;

        ctx.drawImage(bitmap, drawX, drawY, drawWidth, drawHeight);
        ctx.restore();

        frameIndex += 1;
      };

      let lastTime = performance.now();
      const frameInterval = 1000 / fps;

      const renderLoop = (timestamp: number) => {
        const delta = timestamp - lastTime;
        if (delta >= frameInterval) {
          lastTime = timestamp - (delta % frameInterval);
          drawFrame();
          setStatusMessage(`Rendering frame ${Math.min(frameIndex, totalFrames)} of ${totalFrames}...`);
        }
        if (frameIndex <= totalFrames) {
          requestAnimationFrame(renderLoop);
        } else {
          setStatusMessage("Finalizing video...");
          recorder.stop();
        }
      };

      requestAnimationFrame(renderLoop);

      await stopPromise;
      stream.getTracks().forEach((track) => track.stop());

      const blob = new Blob(chunks, { type: mimeType });
      const url = URL.createObjectURL(blob);

      setVideoUrl((prev) => {
        if (prev) {
          URL.revokeObjectURL(prev);
        }
        return url;
      });
      setStatusMessage("Video ready! Download or preview below.");
    } catch (error) {
      console.error(error);
      setStatusMessage("Something went wrong while generating the video.");
    } finally {
      setIsGenerating(false);
    }
  }, [duration, fps, intensity, motion, selectedFile]);

  return (
    <main>
      <div className="content-wrapper">
        <div className="card">
          <h1 className="title">Transform Images into Cinematic Motion</h1>
          <p className="subtitle">
            Upload a still image and craft a smooth Ken Burns style animation in seconds. Fine-tune the
            motion, length, and output quality to create scroll-stopping reels, hero videos, or highlight clips.
          </p>
          <div className="grid">
            <div className="panel">
              <h2>1. Choose an image</h2>
              <p>PNG, JPEG, HEIC supported. Files stay in the browser — nothing ever leaves your device.</p>
              <label
                ref={dropRef}
                className="dropzone"
                onDrop={onDrop}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
              >
                <input type="file" accept="image/*" onChange={onFileChange} />
                <span>Drag & drop or click to upload</span>
                <small className="status">High-resolution photos work best.</small>
              </label>
              {previewUrl && (
                <div className="image-preview">
                  <img src={previewUrl} alt="Selected preview" />
                </div>
              )}
            </div>

            <div className="panel">
              <h2>2. Customize the motion</h2>
              <p>Set the vibe for your animation — all effects render in high-quality 1080p straight in your browser.</p>
              <div className="controls">
                <div className="control-group">
                  <label htmlFor="duration">Duration: {duration.toFixed(1)}s</label>
                  <input
                    id="duration"
                    className="slider-input"
                    type="range"
                    min={2}
                    max={15}
                    step={0.5}
                    value={duration}
                    onChange={(event) => setDuration(parseFloat(event.target.value))}
                  />
                </div>
                <div className="control-group">
                  <label htmlFor="fps">Frame Rate: {fps} fps</label>
                  <input
                    id="fps"
                    className="slider-input"
                    type="range"
                    min={12}
                    max={60}
                    step={6}
                    value={fps}
                    onChange={(event) => setFps(parseInt(event.target.value, 10))}
                  />
                </div>
                <div className="control-group">
                  <label htmlFor="motion">Motion Style</label>
                  <select
                    id="motion"
                    className="control-input"
                    value={motion}
                    onChange={(event) => setMotion(event.target.value as MotionStyle)}
                  >
                    {motionOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <small className="status">
                    {motionOptions.find((option) => option.value === motion)?.description}
                  </small>
                </div>
                <div className="control-group">
                  <label htmlFor="intensity">Motion Intensity: {intensity}%</label>
                  <input
                    id="intensity"
                    className="slider-input"
                    type="range"
                    min={10}
                    max={100}
                    step={5}
                    value={intensity}
                    onChange={(event) => setIntensity(parseInt(event.target.value, 10))}
                  />
                </div>
                <div className="control-group">
                  <label>Estimated Output Size</label>
                  <div className="status">{estimatedSize}</div>
                </div>
                <button className="button-primary" disabled={!selectedFile || isGenerating} onClick={generateVideo}>
                  {isGenerating ? "Rendering..." : "Generate Motion Video"}
                </button>
                {statusMessage && <div className="status">{statusMessage}</div>}
              </div>
            </div>

            <div className="panel">
              <h2>3. Preview & export</h2>
              <p>Download your animation in WebM format ready for editing, sharing, or immediate upload.</p>
              <div className="results">
                {videoUrl ? (
                  <>
                    <video className="result-video" src={videoUrl} controls playsInline loop />
                    <a className="download-link" href={videoUrl} download="image-to-video.webm">
                      Download WebM
                    </a>
                  </>
                ) : (
                  <div className="status">
                    Your exported video will appear here. Generate once you&apos;re happy with the settings.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
