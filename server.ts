import "dotenv/config";
import express from "express";
import http from "http";
import fs from "fs";
import fsp from "fs/promises";
import os from "os";
import path from "path";
import crypto from "crypto";
import { spawn } from "child_process";
import { GoogleGenAI } from "@google/genai";

function getCliArg(name: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${name}` && args[i + 1]) return args[i + 1];
    if (args[i].startsWith(`--${name}=`)) return args[i].slice(name.length + 3);
  }
  return undefined;
}

const PORT = Number(getCliArg("port") || process.env.PORT || 3000);
const HOST = getCliArg("host") || process.env.HOST || "0.0.0.0";
const ALLOWED_VOICES = new Set(["Charon", "Kore", "Fenrir", "Zephyr", "Puck"]);

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

interface TtsSceneInput {
  id: string;
  text: string;
}

interface TtsClipResult {
  sceneId: string;
  mimeType: string;
  audioBase64: string;
}

// Cache & in-flight deduplication (memory + disk) so identical requests never burn extra quota across restarts
const TTS_CACHE_DIR = path.join(os.tmpdir(), "schiller-tts-cache-v4");
const TTS_LEGACY_V3_DIR = path.join(os.tmpdir(), "schiller-tts-cache-v3");
const TTS_JOBS_DIR = path.join(TTS_CACHE_DIR, "jobs");
const ttsCache = new Map<string, TtsClipResult[]>();
const ttsInFlight = new Map<string, Promise<TtsClipResult[]>>();

interface TtsJobState {
  status: "pending" | "ready" | "error";
  clips?: TtsClipResult[];
  error?: string;
  retryAfterSec?: number;
  createdAt: number;
}
const ttsJobs = new Map<string, TtsJobState>();

function getSafeJobPath(jobId: string): string | null {
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(jobId)) return null;
  return path.join(TTS_JOBS_DIR, `${jobId}.json`);
}

async function writeTtsJob(jobId: string, job: TtsJobState): Promise<void> {
  ttsJobs.set(jobId, job);
  const jobPath = getSafeJobPath(jobId);
  if (!jobPath) return;
  try {
    await fsp.mkdir(TTS_JOBS_DIR, { recursive: true });
    const tmpPath = `${jobPath}.tmp`;
    await fsp.writeFile(tmpPath, JSON.stringify(job), "utf8");
    await fsp.rename(tmpPath, jobPath);
  } catch {
    // Ignore disk write failure
  }
}

async function readTtsJob(jobId: string): Promise<TtsJobState | null> {
  const mem = ttsJobs.get(jobId);
  if (mem) return mem;
  const jobPath = getSafeJobPath(jobId);
  if (!jobPath) return null;
  try {
    const raw = await fsp.readFile(jobPath, "utf8");
    const parsed = JSON.parse(raw) as TtsJobState;
    if (parsed && parsed.status) {
      ttsJobs.set(jobId, parsed);
      return parsed;
    }
  } catch {
    // Not found
  }
  return null;
}

setInterval(() => {
  const cutoff = Date.now() - 15 * 60 * 1000;
  for (const [id, job] of ttsJobs.entries()) {
    if (job.createdAt < cutoff) {
      ttsJobs.delete(id);
      const jobPath = getSafeJobPath(id);
      if (jobPath) fsp.rm(jobPath, { force: true }).catch(() => {});
    }
  }
}, 60 * 1000);

function getTtsDiskCachePath(cacheKey: string, dir = TTS_CACHE_DIR): string {
  const hash = crypto.createHash("sha256").update(cacheKey).digest("hex");
  return path.join(dir, `${hash}.json`);
}

async function readTtsCache(cacheKey: string, dir = TTS_CACHE_DIR): Promise<TtsClipResult[] | null> {
  if (dir === TTS_CACHE_DIR) {
    const mem = ttsCache.get(cacheKey);
    if (mem) return mem;
  }
  try {
    const raw = await fsp.readFile(getTtsDiskCachePath(cacheKey, dir), "utf8");
    const parsed = JSON.parse(raw) as TtsClipResult[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      if (dir === TTS_CACHE_DIR) ttsCache.set(cacheKey, parsed);
      return parsed;
    }
  } catch {
    // Cache miss
  }
  return null;
}

async function writeTtsCache(cacheKey: string, clips: TtsClipResult[]): Promise<void> {
  if (ttsCache.size > 40) {
    const firstKey = ttsCache.keys().next().value;
    if (firstKey) ttsCache.delete(firstKey);
  }
  ttsCache.set(cacheKey, clips);
  try {
    await fsp.mkdir(TTS_CACHE_DIR, { recursive: true });
    await fsp.writeFile(getTtsDiskCachePath(cacheKey), JSON.stringify(clips), "utf8");
  } catch {
    // Ignore disk cache write errors
  }
}

function parseWavPcm(wavBuffer: Buffer): {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcmSamples: Int16Array;
} {
  if (wavBuffer.length < 44 || wavBuffer.toString("ascii", 0, 4) !== "RIFF") {
    throw new Error("Ungültiges WAV-Format vom Sprachmodell.");
  }

  let sampleRate = 24000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let dataOffset = 44;
  let dataSize = wavBuffer.length - 44;

  let offset = 12;
  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString("ascii", offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    if (chunkId === "fmt ") {
      numChannels = wavBuffer.readUInt16LE(offset + 10);
      sampleRate = wavBuffer.readUInt32LE(offset + 12);
      bitsPerSample = wavBuffer.readUInt16LE(offset + 22);
    } else if (chunkId === "data") {
      dataOffset = offset + 8;
      dataSize = Math.min(chunkSize, wavBuffer.length - dataOffset);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  const numSamples = Math.floor(dataSize / 2);
  const pcmSamples = new Int16Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    pcmSamples[i] = wavBuffer.readInt16LE(dataOffset + i * 2);
  }

  return { sampleRate, numChannels, bitsPerSample, pcmSamples };
}

function encodePcmToWavBuffer(
  samples: Int16Array,
  sampleRate: number,
  numChannels = 1
): Buffer {
  const dataSize = samples.length * 2;
  const out = Buffer.alloc(44 + dataSize);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + dataSize, 4);
  out.write("WAVE", 8);
  out.write("fmt ", 12);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(numChannels, 22);
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * numChannels * 2, 28);
  out.writeUInt16LE(numChannels * 2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < samples.length; i++) {
    out.writeInt16LE(samples[i], 44 + i * 2);
  }
  return out;
}

function splitWavByScenePauses(
  wavBuffer: Buffer,
  scenes: TtsSceneInput[]
): TtsClipResult[] {
  if (scenes.length === 1) {
    return [
      {
        sceneId: scenes[0].id,
        mimeType: "audio/wav",
        audioBase64: wavBuffer.toString("base64"),
      },
    ];
  }

  const { sampleRate, numChannels, pcmSamples } = parseWavPcm(wavBuffer);
  const totalSamples = pcmSamples.length;

  // Compute short-term RMS energy in 10ms steps (20ms window)
  const stepSamples = Math.max(1, Math.round(sampleRate * 0.01));
  const winSamples = Math.max(1, Math.round(sampleRate * 0.02));
  const numFrames = Math.max(1, Math.floor((totalSamples - winSamples) / stepSamples));
  const rmsFrames = new Float32Array(numFrames);
  let maxRms = 1;

  for (let f = 0; f < numFrames; f++) {
    const start = f * stepSamples;
    let sumSq = 0;
    for (let j = 0; j < winSamples; j++) {
      const s = pcmSamples[start + j];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / winSamples);
    rmsFrames[f] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  // Find quiet pauses (>= 120ms below threshold)
  const silenceThreshold = Math.max(85, Math.min(950, maxRms * 0.055));
  const minPauseFrames = 10; // ~100ms
  interface PauseInterval {
    midSample: number;
    durationFrames: number;
    avgRms: number;
  }
  const pauses: PauseInterval[] = [];

  let inPause = false;
  let pauseStart = 0;
  let pauseRmsSum = 0;
  for (let f = 0; f < numFrames; f++) {
    if (rmsFrames[f] < silenceThreshold) {
      if (!inPause) {
        inPause = true;
        pauseStart = f;
        pauseRmsSum = 0;
      }
      pauseRmsSum += rmsFrames[f];
    } else if (inPause) {
      const len = f - pauseStart;
      if (len >= minPauseFrames) {
        const midFrame = pauseStart + len / 2;
        pauses.push({
          midSample: Math.round(midFrame * stepSamples),
          durationFrames: len,
          avgRms: pauseRmsSum / len,
        });
      }
      inPause = false;
    }
  }

  // Expected cumulative split ratios based on character length of each scene's text
  const weights = scenes.map((s) => Math.max(12, s.text.length + 10));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const expectedBoundaries: number[] = [];
  let acc = 0;
  for (let i = 0; i < scenes.length - 1; i++) {
    acc += weights[i];
    expectedBoundaries.push(Math.round((acc / totalWeight) * totalSamples));
  }

  const splitSamples: number[] = [0];
  const minSegmentSamples = Math.round(sampleRate * 0.75);

  for (let i = 0; i < expectedBoundaries.length; i++) {
    const target = expectedBoundaries[i];
    const prevBound = splitSamples[splitSamples.length - 1];
    const remainingScenes = expectedBoundaries.length - i;
    const minAllowed = prevBound + minSegmentSamples;
    const maxAllowed = totalSamples - remainingScenes * minSegmentSamples;

    const searchRadius = Math.round(totalSamples * 0.14);
    const candidates = pauses.filter(
      (p) =>
        p.midSample >= Math.max(minAllowed, target - searchRadius) &&
        p.midSample <= Math.min(maxAllowed, target + searchRadius)
    );

    let chosenSample = Math.max(minAllowed, Math.min(maxAllowed, target));

    if (candidates.length > 0) {
      // Score candidates by pause duration vs proximity to expected character boundary
      let bestScore = -Infinity;
      for (const c of candidates) {
        const distNorm = Math.abs(c.midSample - target) / Math.max(1, searchRadius);
        const durScore = Math.min(3.5, c.durationFrames / 18);
        const score = durScore - distNorm * 1.6;
        if (score > bestScore) {
          bestScore = score;
          chosenSample = c.midSample;
        }
      }
    } else {
      // Fallback: pick quietest 10ms frame within +/- 6% of expected position
      const narrowRadius = Math.round(totalSamples * 0.06);
      const startFrame = Math.max(
        Math.floor(minAllowed / stepSamples),
        Math.floor((target - narrowRadius) / stepSamples)
      );
      const endFrame = Math.min(
        Math.floor(maxAllowed / stepSamples),
        Math.floor((target + narrowRadius) / stepSamples)
      );
      let lowestRms = Infinity;
      for (let f = startFrame; f <= endFrame; f++) {
        if (f >= 0 && f < numFrames && rmsFrames[f] < lowestRms) {
          lowestRms = rmsFrames[f];
          chosenSample = f * stepSamples;
        }
      }
    }

    // Snap to nearest zero crossing to eliminate any click at boundary
    let zeroSample = chosenSample;
    const searchZC = Math.min(400, Math.floor(sampleRate * 0.015));
    for (let offset = 0; offset < searchZC; offset++) {
      const idx = chosenSample + offset;
      if (idx > minAllowed && idx < maxAllowed - 1) {
        if ((pcmSamples[idx] >= 0 && pcmSamples[idx + 1] <= 0) || (pcmSamples[idx] <= 0 && pcmSamples[idx + 1] >= 0)) {
          zeroSample = idx;
          break;
        }
      }
    }

    splitSamples.push(zeroSample);
  }
  splitSamples.push(totalSamples);

  return scenes.map((scene, idx) => {
    const start = splitSamples[idx];
    const end = splitSamples[idx + 1];
    const slice = pcmSamples.subarray(start, end);
    const sliceWav = encodePcmToWavBuffer(slice, sampleRate, numChannels);
    return {
      sceneId: scene.id,
      mimeType: "audio/wav",
      audioBase64: sliceWav.toString("base64"),
    };
  });
}

function encodeWavToMp3Buffer(wavBuf: Buffer): Promise<Buffer> {
  return new Promise((resolve) => {
    const proc = spawn(
      "ffmpeg",
      ["-y", "-f", "wav", "-i", "pipe:0", "-ac", "1", "-ar", "24000", "-b:a", "64k", "-f", "mp3", "pipe:1"],
      { stdio: ["pipe", "pipe", "ignore"] }
    );
    const chunks: Buffer[] = [];
    let settled = false;
    const finish = (buf: Buffer) => {
      if (settled) return;
      settled = true;
      resolve(buf);
    };
    proc.stdout.on("data", (d: Buffer) => chunks.push(d));
    proc.stdin.on("error", () => {});
    proc.on("error", () => finish(wavBuf));
    proc.on("close", (code) => {
      if (code === 0 && chunks.length > 0) {
        finish(Buffer.concat(chunks));
      } else {
        finish(wavBuf);
      }
    });
    try {
      proc.stdin.end(wavBuf);
    } catch {
      finish(wavBuf);
    }
  });
}

async function compressClipsToMp3(clips: TtsClipResult[]): Promise<TtsClipResult[]> {
  return Promise.all(
    clips.map(async (c) => {
      if (c.mimeType === "audio/mpeg") return c;
      const wavBuf = Buffer.from(c.audioBase64, "base64");
      const mp3Buf = await encodeWavToMp3Buffer(wavBuf);
      const isMp3 = mp3Buf !== wavBuf && mp3Buf.length > 100 && mp3Buf.length < wavBuf.length;
      return {
        sceneId: c.sceneId,
        mimeType: isMp3 ? "audio/mpeg" : "audio/wav",
        audioBase64: mp3Buf.toString("base64"),
      };
    })
  );
}

async function generateBatchTts(
  scenes: TtsSceneInput[],
  voiceName: string,
  stylePrompt: string,
  preferredModel = "gemini-3.8-flash-lite-tts",
  attempt = 0
): Promise<TtsClipResult[]> {
  const batchKey = JSON.stringify({ model: "batch-v4-mp3", voiceName, stylePrompt, scenes });
  const cached = await readTtsCache(batchKey);
  if (cached) return cached;

  // Reuse pre-existing v3 WAV disk cache if available and compress to MP3 without calling Gemini
  const legacyKey = JSON.stringify({ model: "batch-v3", voiceName, stylePrompt, scenes });
  const legacyCached = await readTtsCache(legacyKey, TTS_LEGACY_V3_DIR);
  if (legacyCached) {
    const clips = await compressClipsToMp3(legacyCached);
    await writeTtsCache(batchKey, clips);
    return clips;
  }

  const combinedScript = scenes.map((s) => s.text.trim()).join("\n...\n");

  const runModel = async (model: string) => {
    const response = await ttsAi.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: combinedScript,
              speechMetadata: {
                style: stylePrompt,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error("Das Sprachmodell hat keine Audiodaten zurückgegeben.");
    }
    return Buffer.from(base64Audio, "base64");
  };

  try {
    const wavBuffer = await runModel(preferredModel);
    const rawClips = splitWavByScenePauses(wavBuffer, scenes);
    const clips = await compressClipsToMp3(rawClips);
    await writeTtsCache(batchKey, clips);
    return clips;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const isRateLimit = msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED");
    const isTransient = msg.includes("503") || msg.includes("UNAVAILABLE");
    const retryMatch = msg.match(/retry in (\d+(?:\.\d+)?)s/i);
    const retrySec = retryMatch ? Number(retryMatch[1]) : 0;

    // 1) If primary lite-tts hits 429 RPM limit, immediately try separate gemini-3.8-flash-tts quota bucket
    if ((isRateLimit || isTransient) && preferredModel === "gemini-3.8-flash-lite-tts" && attempt === 0) {
      try {
        return await generateBatchTts(scenes, voiceName, stylePrompt, "gemini-3.8-flash-tts", 1);
      } catch {
        // Fall through to short retry or clean client-side retry signal
      }
    }

    // 2) Only wait inline on the HTTP socket if delay is short (<= 5s); longer delays are handled by client auto-retry
    if ((isTransient || (isRateLimit && retrySec > 0 && retrySec <= 5)) && attempt < 2) {
      const waitMs = retrySec > 0 ? Math.ceil(retrySec * 1000) + 350 : 1200;
      await new Promise((r) => setTimeout(r, waitMs));
      return generateBatchTts(scenes, voiceName, stylePrompt, "gemini-3.8-flash-lite-tts", attempt + 1);
    }

    if (isRateLimit) {
      const safeWaitSec = retrySec > 0 ? Math.min(60, Math.ceil(retrySec) + 1) : 20;
      const errObj = new Error(
        `API-Anfragelimit für die Sprachausgabe vorübergehend erreicht. Automatischer Neuversuch in ${safeWaitSec}s.`
      ) as Error & { retryAfterSec?: number };
      errObj.retryAfterSec = safeWaitSec;
      throw errObj;
    }
    throw err;
  }
}

async function generateSingleCallTts(
  scenes: TtsSceneInput[],
  voiceName: string,
  stylePrompt: string
): Promise<TtsClipResult[]> {
  // Split long multi-minute documentaries into chunks of up to 7 scenes so each Gemini TTS
  // response stays comfortably within output duration bounds.
  if (scenes.length > 7) {
    const mid = Math.ceil(scenes.length / Math.ceil(scenes.length / 7));
    const batches: TtsSceneInput[][] = [];
    for (let i = 0; i < scenes.length; i += mid) {
      batches.push(scenes.slice(i, i + mid));
    }
    const allClips: TtsClipResult[] = [];
    for (let b = 0; b < batches.length; b++) {
      if (b > 0) {
        await new Promise((r) => setTimeout(r, 400));
      }
      const batchClips = await generateBatchTts(batches[b], voiceName, stylePrompt);
      allClips.push(...batchClips);
    }
    return allClips;
  }

  return generateBatchTts(scenes, voiceName, stylePrompt);
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    proc.on("error", (err) => reject(err));
    proc.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-800)}`));
      }
    });
  });
}

async function startServer() {
  const app = express();

  app.use(express.json({ limit: "10mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"),
    });
  });

  function validateTtsRequest(req: express.Request):
    | { error: string; status: number }
    | { cleanScenes: TtsSceneInput[]; safeVoice: string; safeStyle: string; cacheKey: string } {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      return {
        status: 400,
        error: "Kein gültiger GEMINI_API_KEY konfiguriert. Bitte hinterlege deinen API-Key in den Einstellungen.",
      };
    }

    const { scenes, voiceName, stylePrompt } = req.body as {
      scenes?: TtsSceneInput[];
      voiceName?: string;
      stylePrompt?: string;
    };

    if (!Array.isArray(scenes) || scenes.length === 0 || scenes.length > 24) {
      return { status: 400, error: "Ungültige Szenenliste für die Sprachgenerierung." };
    }

    const safeVoice = voiceName && ALLOWED_VOICES.has(voiceName) ? voiceName : "Charon";
    const safeStyle =
      typeof stylePrompt === "string" && stylePrompt.trim().length > 0
        ? stylePrompt.trim().slice(0, 300)
        : "Souveräne, warme deutsche Kino-Werbestimme, ruhig, präzise und modern betont, klare Sprechpausen.";

    const cleanScenes = scenes.map((s) => ({
      id: String(s.id || "").trim(),
      text: String(s.text || "").trim().slice(0, 900),
    }));

    if (cleanScenes.some((s) => !s.id || !s.text)) {
      return { status: 400, error: "Jede Szene benötigt eine ID und einen gesprochenen Text." };
    }

    const cacheKey = JSON.stringify({ v: 4, voice: safeVoice, style: safeStyle, scenes: cleanScenes });
    return { cleanScenes, safeVoice, safeStyle, cacheKey };
  }

  function runOrJoinTts(
    cleanScenes: TtsSceneInput[],
    safeVoice: string,
    safeStyle: string,
    cacheKey: string
  ): Promise<TtsClipResult[]> {
    let pending = ttsInFlight.get(cacheKey);
    if (!pending) {
      pending = generateSingleCallTts(cleanScenes, safeVoice, safeStyle)
        .then(async (clips) => {
          await writeTtsCache(cacheKey, clips);
          ttsInFlight.delete(cacheKey);
          return clips;
        })
        .catch((err) => {
          ttsInFlight.delete(cacheKey);
          throw err;
        });
      ttsInFlight.set(cacheKey, pending);
    }
    return pending;
  }

  // Non-blocking async job endpoints (prevent reverse-proxy 30s timeouts on cold TTS generation)
  app.post("/api/tts/commercial/start", async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    const parsed = validateTtsRequest(req);
    if ("error" in parsed) {
      res.status(parsed.status).json({ status: "error", error: parsed.error });
      return;
    }

    const cached = await readTtsCache(parsed.cacheKey);
    if (cached) {
      res.json({ status: "ready", clips: cached, cached: true });
      return;
    }

    const jobId = crypto.randomUUID();
    const job: TtsJobState = { status: "pending", createdAt: Date.now() };
    await writeTtsJob(jobId, job);

    runOrJoinTts(parsed.cleanScenes, parsed.safeVoice, parsed.safeStyle, parsed.cacheKey)
      .then(async (clips) => {
        await writeTtsJob(jobId, {
          status: "ready",
          clips,
          createdAt: job.createdAt,
        });
      })
      .catch(async (err: unknown) => {
        const msg = err instanceof Error ? err.message : "Fehler bei der Sprachgenerierung.";
        const retryAfterSec = (err as { retryAfterSec?: number })?.retryAfterSec;
        if (!retryAfterSec) {
          console.error("[TTS Async Job Error]", msg);
        }
        await writeTtsJob(jobId, {
          status: "error",
          error: msg,
          retryAfterSec,
          createdAt: job.createdAt,
        });
      });

    res.json({ status: "pending", jobId });
  });

  app.get("/api/tts/commercial/status/:jobId", async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    const job = await readTtsJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ status: "error", error: "Sprach-Auftrag nicht gefunden." });
      return;
    }
    if (job.status === "ready") {
      res.json({ status: "ready", clips: job.clips });
      return;
    }
    if (job.status === "error") {
      res.json({
        status: "error",
        error: job.error || "Sprachausgabe fehlgeschlagen.",
        ...(job.retryAfterSec ? { retryAfterSec: job.retryAfterSec } : {}),
      });
      return;
    }
    res.json({ status: "pending" });
  });

  app.post("/api/tts/commercial", async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const parsed = validateTtsRequest(req);
      if ("error" in parsed) {
        res.status(parsed.status).json({ error: parsed.error });
        return;
      }

      const cached = await readTtsCache(parsed.cacheKey);
      if (cached) {
        res.json({ clips: cached, cached: true });
        return;
      }

      const clips = await runOrJoinTts(parsed.cleanScenes, parsed.safeVoice, parsed.safeStyle, parsed.cacheKey);
      res.json({ clips });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Fehler bei der Sprachgenerierung.";
      const retryAfterSec = (err as { retryAfterSec?: number })?.retryAfterSec;
      const status = msg.includes("API_KEY_INVALID") || msg.includes("403") ? 403 : msg.includes("429") || msg.includes("Anfragelimit") ? 429 : 500;
      if (status >= 500) {
        console.error("[TTS Error]", msg);
      }
      res.status(status).json({ error: msg, ...(retryAfterSec ? { retryAfterSec } : {}) });
    }
  });

  // Fallback MP4 Export Sessions (for browsers without native H.264/AAC WebCodecs)
  const activeSessions = new Map<
    string,
    { dir: string; frameIndex: number; fps: number; durationSec: number; createdAt: number }
  >();

  setInterval(() => {
    const cutoff = Date.now() - 15 * 60 * 1000;
    for (const [id, session] of activeSessions.entries()) {
      if (session.createdAt < cutoff) {
        activeSessions.delete(id);
        fsp.rm(session.dir, { recursive: true, force: true }).catch(() => {});
      }
    }
  }, 60 * 1000);

  app.post(
    "/api/export/mp4-session",
    express.raw({ type: "audio/wav", limit: "120mb" }),
    async (req, res) => {
      try {
        const fpsRaw = Number(req.headers["x-fps"] || 30);
        const fps = Number.isFinite(fpsRaw) && fpsRaw >= 24 && fpsRaw <= 60 ? Math.round(fpsRaw) : 30;
        const durRaw = Number(req.headers["x-duration"] || 45);
        const durationSec = Number.isFinite(durRaw) && durRaw > 1 ? durRaw : 45;
        const sessionId = crypto.randomUUID();
        const dir = path.join(os.tmpdir(), `traumziele-mp4-${sessionId}`);
        await fsp.mkdir(dir, { recursive: true });

        if (!Buffer.isBuffer(req.body) || req.body.length < 44) {
          res.status(400).json({ error: "Ungültige Audiodaten für MP4-Export." });
          return;
        }

        await fsp.writeFile(path.join(dir, "audio.wav"), req.body);
        activeSessions.set(sessionId, {
          dir,
          frameIndex: 0,
          fps,
          durationSec,
          createdAt: Date.now(),
        });

        res.json({ sessionId });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Export-Session konnte nicht gestartet werden.";
        res.status(500).json({ error: msg });
      }
    }
  );

  app.post(
    "/api/export/mp4-session/:id/frames",
    express.raw({ type: "application/octet-stream", limit: "120mb" }),
    async (req, res) => {
      const session = activeSessions.get(req.params.id);
      if (!session) {
        res.status(404).json({ error: "Export-Session nicht gefunden." });
        return;
      }

      try {
        const buf = req.body as Buffer;
        if (!Buffer.isBuffer(buf)) {
          res.status(400).json({ error: "Ungültiger Frame-Buffer." });
          return;
        }

        let offset = 0;
        while (offset + 4 <= buf.length) {
          const frameLen = buf.readUInt32LE(offset);
          offset += 4;
          if (frameLen <= 0 || offset + frameLen > buf.length) {
            throw new Error("Beschädigter Frame-Block im Upload.");
          }
          const frameBytes = buf.subarray(offset, offset + frameLen);
          offset += frameLen;
          session.frameIndex += 1;
          const filename = `frame_${String(session.frameIndex).padStart(6, "0")}.jpg`;
          await fsp.writeFile(path.join(session.dir, filename), frameBytes);
        }

        res.json({ receivedFrames: session.frameIndex });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Fehler beim Verarbeiten der Video-Frames.";
        res.status(500).json({ error: msg });
      }
    }
  );

  app.post("/api/export/mp4-session/:id/finalize", async (req, res) => {
    const session = activeSessions.get(req.params.id);
    if (!session) {
      res.status(404).json({ error: "Export-Session nicht gefunden." });
      return;
    }
    activeSessions.delete(req.params.id);

    const outputPath = path.join(session.dir, "output.mp4");
    const maxVideoKbps = Math.max(
      1400,
      Math.min(10500, Math.floor((166 * 1024 * 8) / Math.max(1, session.durationSec)) - 160)
    );
    try {
      await runFfmpeg([
        "-y",
        "-framerate",
        String(session.fps),
        "-i",
        path.join(session.dir, "frame_%06d.jpg"),
        "-i",
        path.join(session.dir, "audio.wav"),
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "20",
        "-maxrate",
        `${maxVideoKbps}k`,
        "-bufsize",
        `${maxVideoKbps * 2}k`,
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-shortest",
        "-fs",
        "183500800",
        "-movflags",
        "+faststart",
        outputPath,
      ]);

      const stat = await fsp.stat(outputPath);
      res.setHeader("Content-Type", "video/mp4");
      res.setHeader("Content-Length", String(stat.size));
      res.setHeader("Content-Disposition", 'attachment; filename="schiller-realschule-gmuend.mp4"');

      const stream = fs.createReadStream(outputPath);
      stream.pipe(res);
      stream.on("close", () => {
        fsp.rm(session.dir, { recursive: true, force: true }).catch(() => {});
      });
    } catch (err: unknown) {
      await fsp.rm(session.dir, { recursive: true, force: true }).catch(() => {});
      const msg = err instanceof Error ? err.message : "MP4-Kodierung fehlgeschlagen.";
      console.error("[FFmpeg Error]", msg);
      if (!res.headersSent) {
        res.status(500).json({ error: msg });
      }
    }
  });

  // Ensure /api/* always returns JSON even on unmatched endpoints or body-parser errors
  app.use("/api", (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!err) {
      next();
      return;
    }
    const msg = err instanceof Error ? err.message : "Ungültige API-Anfrage.";
    res.status(400).json({ status: "error", error: msg });
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ status: "error", error: "API-Endpunkt nicht gefunden." });
  });

  const httpServer = http.createServer(app);
  let viteServer: { close: () => Promise<void>; middlewares: express.RequestHandler } | null = null;

  if (process.env.NODE_ENV !== "production") {
    const viteReady = (async () => {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
        },
        appType: "spa",
      });
      viteServer = vite;
      return vite;
    })();

    viteReady.catch((err) => {
      console.error("Vite middleware failed to initialize:", err);
    });

    app.use(async (req, res, next) => {
      try {
        const vite = viteServer ?? (await viteReady);
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  await new Promise<void>((resolve) => {
    httpServer.listen(PORT, HOST, () => {
      console.log(`Nexora Studio Server listening on http://${HOST}:${PORT}`);
      resolve();
    });
  });

  const shutdown = async () => {
    if (viteServer) {
      await viteServer.close().catch(() => {});
    }
    httpServer.closeAllConnections?.();
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 1500).unref();
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
  process.on("unhandledRejection", (reason) => {
    console.error("[Unhandled Rejection]", reason);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
