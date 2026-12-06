import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { audioBufferToWavArrayBuffer } from "./audioEngine";
import { renderCommercialFrame } from "./motionRenderer";
import type { AspectRatioMode, CommercialTimeline } from "./script";

export type ExportQuality = "1080p60" | "1080p30" | "720p30";

export const MAX_MP4_SIZE_MB = 180;
const SAFE_TARGET_BYTES = 166 * 1024 * 1024;
const AUDIO_BITRATE_BPS = 160_000;

export interface ExportProgress {
  phase: "preparing" | "rendering" | "encoding" | "finalizing";
  percent: number;
  label: string;
}

export interface ExportConfig {
  timeline: CommercialTimeline;
  masterAudioBuffer: AudioBuffer;
  aspectRatio: AspectRatioMode;
  showSubtitles: boolean;
  quality: ExportQuality;
  onProgress: (p: ExportProgress) => void;
  signal?: AbortSignal;
}

function getDimensions(aspectRatio: AspectRatioMode, quality: ExportQuality) {
  const is720 = quality === "720p30";
  const fps = quality === "1080p60" ? 60 : 30;
  if (aspectRatio === "9:16") {
    return is720 ? { width: 720, height: 1280, fps } : { width: 1080, height: 1920, fps };
  }
  return is720 ? { width: 1280, height: 720, fps } : { width: 1920, height: 1080, fps };
}

export function getCappedVideoBitrate(durationSec: number, quality: ExportQuality): number {
  const desiredBps =
    quality === "1080p60" ? 11_000_000 : quality === "1080p30" ? 8_000_000 : 4_800_000;
  const maxAllowedBps = Math.max(
    1_500_000,
    Math.floor((SAFE_TARGET_BYTES * 8) / Math.max(1, durationSec)) - AUDIO_BITRATE_BPS
  );
  return Math.min(desiredBps, maxAllowedBps);
}

export function estimateMp4SizeMb(durationSec: number, quality: ExportQuality): number {
  const videoBps = getCappedVideoBitrate(durationSec, quality);
  const totalBytes = ((videoBps + AUDIO_BITRATE_BPS) * Math.max(1, durationSec)) / 8;
  return Math.min(MAX_MP4_SIZE_MB, Math.round((totalBytes / (1024 * 1024)) * 10) / 10);
}

async function detectSupportedWebCodecsConfig(
  width: number,
  height: number,
  fps: number,
  sampleRate: number,
  bitrate: number
): Promise<{ videoCodec: string; audioCodec: string } | null> {
  if (typeof VideoEncoder === "undefined" || typeof AudioEncoder === "undefined") {
    return null;
  }

  const videoCandidates = [
    "avc1.640028",
    "avc1.4d002a",
    "avc1.42001f",
    "avc1.42E01E",
  ];

  let supportedVideo: string | null = null;
  for (const codec of videoCandidates) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (res.supported) {
        supportedVideo = codec;
        break;
      }
    } catch {
      // Try next codec candidate
    }
  }

  if (!supportedVideo) return null;

  try {
    const audioRes = await AudioEncoder.isConfigSupported({
      codec: "mp4a.40.2",
      sampleRate,
      numberOfChannels: 2,
      bitrate: AUDIO_BITRATE_BPS,
    });
    if (!audioRes.supported) return null;
  } catch {
    return null;
  }

  return { videoCodec: supportedVideo, audioCodec: "mp4a.40.2" };
}

async function exportViaWebCodecs(
  config: ExportConfig,
  dims: { width: number; height: number; fps: number },
  bitrate: number,
  codecs: { videoCodec: string; audioCodec: string }
): Promise<Blob> {
  const { timeline, masterAudioBuffer, aspectRatio, showSubtitles, onProgress, signal } = config;
  const { width, height, fps } = dims;

  await document.fonts.ready;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D Kontext konnte nicht initialisiert werden.");

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: "avc",
      width,
      height,
    },
    audio: {
      codec: "aac",
      sampleRate: masterAudioBuffer.sampleRate,
      numberOfChannels: 2,
    },
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });

  let encodeError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: codecs.videoCodec,
    width,
    height,
    bitrate,
    bitrateMode: "variable",
    framerate: fps,
    latencyMode: "quality",
  });

  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  audioEncoder.configure({
    codec: codecs.audioCodec,
    sampleRate: masterAudioBuffer.sampleRate,
    numberOfChannels: 2,
    bitrate: AUDIO_BITRATE_BPS,
  });

  onProgress({ phase: "encoding", percent: 4, label: "Tonspur wird kodiert…" });
  const totalSamples = masterAudioBuffer.length;
  const ch0 = masterAudioBuffer.getChannelData(0);
  const ch1 =
    masterAudioBuffer.numberOfChannels > 1
      ? masterAudioBuffer.getChannelData(1)
      : masterAudioBuffer.getChannelData(0);

  const chunkFrames = 1024;
  for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
    if (signal?.aborted) throw new Error("Export abgebrochen.");
    if (encodeError) throw encodeError;

    const count = Math.min(chunkFrames, totalSamples - offset);
    const planar = new Float32Array(count * 2);
    planar.set(ch0.subarray(offset, offset + count), 0);
    planar.set(ch1.subarray(offset, offset + count), count);

    const timestampUs = Math.round((offset / masterAudioBuffer.sampleRate) * 1_000_000);
    const audioData = new AudioData({
      format: "f32-planar",
      sampleRate: masterAudioBuffer.sampleRate,
      numberOfFrames: count,
      numberOfChannels: 2,
      timestamp: timestampUs,
      data: planar,
    });
    audioEncoder.encode(audioData);
    audioData.close();
  }

  const totalFrames = Math.ceil(timeline.totalDurationSec * fps);
  const frameDurationUs = Math.round(1_000_000 / fps);

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) throw new Error("Export abgebrochen.");
    if (encodeError) throw encodeError;

    const timeSec = i / fps;
    renderCommercialFrame(ctx, width, height, timeSec, timeline, {
      aspectRatio,
      showSubtitles,
    });

    const frame = new VideoFrame(canvas, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });
    const isKeyframe = i % (fps * 2) === 0;
    videoEncoder.encode(frame, { keyFrame: isKeyframe });
    frame.close();

    if (videoEncoder.encodeQueueSize > 12 || i % 15 === 0) {
      while (videoEncoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 8));
      }
      const pct = Math.min(94, 8 + Math.round((i / totalFrames) * 86));
      onProgress({
        phase: "rendering",
        percent: pct,
        label: `Rendere Frame ${i + 1} von ${totalFrames} (${fps} fps)…`,
      });
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  onProgress({ phase: "finalizing", percent: 96, label: "MP4-Container wird finalisiert…" });
  await videoEncoder.flush();
  await audioEncoder.flush();
  if (encodeError) throw encodeError;

  videoEncoder.close();
  audioEncoder.close();
  muxer.finalize();

  onProgress({ phase: "finalizing", percent: 100, label: "Fertig!" });
  return new Blob([target.buffer], { type: "video/mp4" });
}

async function exportViaServerFfmpeg(
  config: ExportConfig,
  dims: { width: number; height: number; fps: number }
): Promise<Blob> {
  const { timeline, masterAudioBuffer, aspectRatio, showSubtitles, onProgress, signal } = config;
  const { width, height, fps } = dims;

  await document.fonts.ready;

  onProgress({ phase: "preparing", percent: 3, label: "Master-Tonspur wird vorbereitet…" });
  const wavBuffer = audioBufferToWavArrayBuffer(masterAudioBuffer);

  const initRes = await fetch("/api/export/mp4-session", {
    method: "POST",
    headers: {
      "Content-Type": "audio/wav",
      "x-fps": String(fps),
      "x-width": String(width),
      "x-height": String(height),
      "x-duration": String(timeline.totalDurationSec),
    },
    body: wavBuffer,
    signal,
  });

  if (!initRes.ok) {
    const errJson = await initRes.json().catch(() => ({}));
    throw new Error(errJson.error || "MP4-Export-Session konnte nicht gestartet werden.");
  }

  const { sessionId } = (await initRes.json()) as { sessionId: string };

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D Kontext konnte nicht initialisiert werden.");

  const totalFrames = Math.ceil(timeline.totalDurationSec * fps);
  const batchSize = 40;
  let batchBuffers: Uint8Array[] = [];
  let batchByteLength = 0;

  const flushBatch = async () => {
    if (batchBuffers.length === 0) return;
    const combined = new Uint8Array(batchByteLength);
    let offset = 0;
    for (const part of batchBuffers) {
      combined.set(part, offset);
      offset += part.length;
    }
    batchBuffers = [];
    batchByteLength = 0;

    const uploadRes = await fetch(`/api/export/mp4-session/${sessionId}/frames`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: combined,
      signal,
    });
    if (!uploadRes.ok) {
      const errJson = await uploadRes.json().catch(() => ({}));
      throw new Error(errJson.error || "Frame-Upload fehlgeschlagen.");
    }
  };

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) throw new Error("Export abgebrochen.");

    const timeSec = i / fps;
    renderCommercialFrame(ctx, width, height, timeSec, timeline, {
      aspectRatio,
      showSubtitles,
    });

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Frame-Konvertierung fehlgeschlagen."))),
        "image/jpeg",
        0.92
      );
    });
    const arr = new Uint8Array(await blob.arrayBuffer());
    const packet = new Uint8Array(4 + arr.length);
    new DataView(packet.buffer).setUint32(0, arr.length, true);
    packet.set(arr, 4);

    batchBuffers.push(packet);
    batchByteLength += packet.length;

    if (batchBuffers.length >= batchSize || i === totalFrames - 1) {
      await flushBatch();
    }

    if (i % 10 === 0 || i === totalFrames - 1) {
      const pct = Math.min(88, 6 + Math.round((i / totalFrames) * 82));
      onProgress({
        phase: "rendering",
        percent: pct,
        label: `Rendere Frame ${i + 1} von ${totalFrames} (${fps} fps)…`,
      });
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  onProgress({ phase: "finalizing", percent: 92, label: "FFmpeg erzeugt H.264 MP4-Datei (max. 180 MB)…" });
  const finalRes = await fetch(`/api/export/mp4-session/${sessionId}/finalize`, {
    method: "POST",
    signal,
  });

  if (!finalRes.ok) {
    const errJson = await finalRes.json().catch(() => ({}));
    throw new Error(errJson.error || "MP4-Kodierung auf dem Server fehlgeschlagen.");
  }

  const mp4Blob = await finalRes.blob();
  onProgress({ phase: "finalizing", percent: 100, label: "Fertig!" });
  return mp4Blob;
}

export async function exportCommercialToMp4(config: ExportConfig): Promise<Blob> {
  const dims = getDimensions(config.aspectRatio, config.quality);
  const bitrate = getCappedVideoBitrate(config.timeline.totalDurationSec, config.quality);
  config.onProgress({ phase: "preparing", percent: 2, label: "Codec wird vorbereitet…" });

  const webCodecs = await detectSupportedWebCodecsConfig(
    dims.width,
    dims.height,
    dims.fps,
    config.masterAudioBuffer.sampleRate,
    bitrate
  );

  if (webCodecs) {
    try {
      const blob = await exportViaWebCodecs(config, dims, bitrate, webCodecs);
      if (blob.size <= MAX_MP4_SIZE_MB * 1024 * 1024) {
        return blob;
      }
      return await exportViaServerFfmpeg(config, dims);
    } catch (err) {
      if (config.signal?.aborted) throw err;
      console.warn("WebCodecs fallback to FFmpeg:", err);
      return await exportViaServerFfmpeg(config, dims);
    }
  }

  return await exportViaServerFfmpeg(config, dims);
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
