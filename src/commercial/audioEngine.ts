import type { CommercialTimeline, SceneId } from "./script";

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function decodeWavBase64(
  ctx: BaseAudioContext,
  base64: string
): Promise<AudioBuffer> {
  const arrayBuffer = base64ToArrayBuffer(base64);
  return ctx.decodeAudioData(arrayBuffer.slice(0));
}

function createNoiseBuffer(ctx: BaseAudioContext, durationSec: number): AudioBuffer {
  const length = Math.ceil(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }
  return buffer;
}

function scheduleWhoosh(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  centerTime: number,
  noiseBuffer: AudioBuffer,
  gainAmount: number
) {
  const start = Math.max(0, centerTime - 0.3);
  const dur = 0.6;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.setValueAtTime(2.2, start);
  filter.frequency.setValueAtTime(200, start);
  filter.frequency.exponentialRampToValueAtTime(1500, centerTime);
  filter.frequency.exponentialRampToValueAtTime(320, start + dur);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(gainAmount, centerTime);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

  src.connect(filter);
  filter.connect(g);
  g.connect(dest);
  src.start(start);
  src.stop(start + dur);
}

function scheduleUiPing(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  time: number,
  freq: number,
  gainAmount: number
) {
  if (time < 0) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, time);
  osc.frequency.exponentialRampToValueAtTime(freq * 1.1, time + 0.09);

  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(gainAmount, time + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);

  osc.connect(g);
  g.connect(dest);
  osc.start(time);
  osc.stop(time + 0.2);
}

function schedulePadChord(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  start: number,
  duration: number,
  freqs: number[],
  filterCutoff: number
) {
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.setValueAtTime(0.8, start);
  filter.frequency.setValueAtTime(filterCutoff * 0.65, start);
  filter.frequency.linearRampToValueAtTime(filterCutoff, start + duration * 0.45);
  filter.frequency.linearRampToValueAtTime(filterCutoff * 0.72, start + duration);

  const chordGain = ctx.createGain();
  const fade = Math.min(0.9, duration * 0.25);
  chordGain.gain.setValueAtTime(0.0001, start);
  chordGain.gain.linearRampToValueAtTime(0.14, start + fade);
  chordGain.gain.setValueAtTime(0.14, Math.max(start + fade, start + duration - fade));
  chordGain.gain.linearRampToValueAtTime(0.0001, start + duration);

  filter.connect(chordGain);
  chordGain.connect(dest);

  freqs.forEach((f, idx) => {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = idx === 0 ? "sine" : "triangle";
    osc2.type = "sine";
    osc1.frequency.setValueAtTime(f, start);
    osc2.frequency.setValueAtTime(f * 1.0032, start);

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(idx === 0 ? 0.34 : 0.17, start);

    osc1.connect(voiceGain);
    osc2.connect(voiceGain);
    voiceGain.connect(filter);

    osc1.start(start);
    osc2.start(start);
    osc1.stop(start + duration + 0.06);
    osc2.stop(start + duration + 0.06);
  });
}

function schedulePulseNote(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  time: number,
  freq: number,
  gainAmount: number
) {
  const osc = ctx.createOscillator();
  const sub = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const g = ctx.createGain();

  osc.type = "triangle";
  sub.type = "sine";
  osc.frequency.setValueAtTime(freq, time);
  sub.frequency.setValueAtTime(freq * 2, time);

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(1800, time);
  filter.frequency.exponentialRampToValueAtTime(420, time + 0.22);

  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(gainAmount, time + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.26);

  osc.connect(filter);
  sub.connect(filter);
  filter.connect(g);
  g.connect(dest);

  osc.start(time);
  sub.start(time);
  osc.stop(time + 0.28);
  sub.stop(time + 0.28);
}

export interface MixOptions {
  musicVolume: number;
  sfxVolume: number;
  voiceVolume: number;
}

export async function renderMasterAudioMix(
  timeline: CommercialTimeline,
  voiceBuffers: Partial<Record<SceneId, AudioBuffer>>,
  options: MixOptions
): Promise<AudioBuffer> {
  const sampleRate = 48000;
  const totalSamples = Math.max(1, Math.ceil(timeline.totalDurationSec * sampleRate));
  const ctx = new OfflineAudioContext(2, totalSamples, sampleRate);

  const masterCompressor = ctx.createDynamicsCompressor();
  masterCompressor.threshold.setValueAtTime(-10, 0);
  masterCompressor.knee.setValueAtTime(12, 0);
  masterCompressor.ratio.setValueAtTime(4, 0);
  masterCompressor.attack.setValueAtTime(0.005, 0);
  masterCompressor.release.setValueAtTime(0.18, 0);
  masterCompressor.connect(ctx.destination);

  const musicDuckGain = ctx.createGain();
  musicDuckGain.gain.setValueAtTime(options.musicVolume, 0);
  musicDuckGain.connect(masterCompressor);

  const sfxBus = ctx.createGain();
  sfxBus.gain.setValueAtTime(options.sfxVolume, 0);
  sfxBus.connect(masterCompressor);

  const voiceBus = ctx.createGain();
  voiceBus.gain.setValueAtTime(options.voiceVolume * 1.25, 0);
  voiceBus.connect(masterCompressor);

  const noiseBuffer = createNoiseBuffer(ctx, 1.0);

  // Documentary progression shifting mood gently across 14 chapters (bright for nature/best, tense minor for critiques)
  const sceneChords: Record<SceneId, { freqs: number[]; cutoff: number; arp: number[] }> = {
    intro: {
      freqs: [130.81, 196.0, 293.66, 329.63, 493.88], // Cmaj9
      cutoff: 880,
      arp: [261.63, 329.63, 392.0, 493.88],
    },
    numbers: {
      freqs: [110.0, 220.0, 261.63, 329.63, 392.0], // Am7
      cutoff: 1050,
      arp: [329.63, 392.0, 440.0, 523.25],
    },
    schedule: {
      freqs: [146.83, 220.0, 261.63, 349.23, 440.0], // Dm9
      cutoff: 980,
      arp: [293.66, 349.23, 440.0, 523.25],
    },
    tracks: {
      freqs: [98.0, 196.0, 246.94, 329.63, 440.0], // G6
      cutoff: 1120,
      arp: [293.66, 392.0, 493.88, 587.33],
    },
    buildings: {
      freqs: [87.31, 174.61, 261.63, 329.63, 440.0], // Fmaj7
      cutoff: 1160,
      arp: [349.23, 440.0, 523.25, 659.25],
    },
    rooms: {
      freqs: [110.0, 196.0, 261.63, 329.63, 440.0], // Am11
      cutoff: 1200,
      arp: [329.63, 392.0, 440.0, 659.25],
    },
    nature_animals: {
      freqs: [98.0, 196.0, 293.66, 392.0, 493.88], // Warm Gmaj9
      cutoff: 1360,
      arp: [392.0, 493.88, 587.33, 783.99],
    },
    digital: {
      freqs: [130.81, 196.0, 246.94, 329.63, 493.88], // Cmaj7 crisp
      cutoff: 1280,
      arp: [261.63, 392.0, 493.88, 659.25],
    },
    ags_sport: {
      freqs: [146.83, 220.0, 293.66, 392.0, 523.25], // Dsus4/9 energetic
      cutoff: 1340,
      arp: [293.66, 440.0, 523.25, 659.25],
    },
    campus_trips: {
      freqs: [87.31, 174.61, 261.63, 392.0, 440.0], // Fmaj9
      cutoff: 1380,
      arp: [349.23, 440.0, 523.25, 783.99],
    },
    support: {
      freqs: [110.0, 196.0, 261.63, 349.23, 440.0], // Am/F warm
      cutoff: 1080,
      arp: [261.63, 349.23, 440.0, 523.25],
    },
    best_summary: {
      freqs: [98.0, 196.0, 293.66, 392.0, 493.88], // Bright G6
      cutoff: 1460,
      arp: [392.0, 493.88, 587.33, 783.99],
    },
    worst_critiques: {
      freqs: [110.0, 164.81, 261.63, 311.13, 392.0], // Tense Am(b5) contrast
      cutoff: 640,
      arp: [220.0, 261.63, 329.63, 392.0],
    },
    finale: {
      freqs: [130.81, 196.0, 261.63, 392.0, 523.25], // Pure C resolve
      cutoff: 1560,
      arp: [523.25, 659.25, 783.99, 1046.5],
    },
  };

  const beatStep = 60 / 108 / 2;

  timeline.segments.forEach((seg, idx) => {
    const chord = sceneChords[seg.scene.id];
    schedulePadChord(
      ctx,
      musicDuckGain,
      seg.startSec,
      seg.durationSec + (idx < timeline.segments.length - 1 ? 0.35 : 0),
      chord.freqs,
      chord.cutoff
    );

    const endArp =
      seg.scene.id === "finale" ? seg.startSec + seg.durationSec * 0.5 : seg.endSec;
    let stepIdx = 0;
    for (let t = seg.startSec + 0.12; t < endArp - 0.15; t += beatStep) {
      const note = chord.arp[stepIdx % chord.arp.length];
      const accent = stepIdx % 4 === 0 ? 0.048 : 0.025;
      schedulePulseNote(ctx, musicDuckGain, t, note, accent);
      stepIdx++;
    }

    if (idx > 0) {
      scheduleWhoosh(ctx, sfxBus, seg.startSec, noiseBuffer, 0.12);
    }

    if (
      seg.scene.id === "numbers" ||
      seg.scene.id === "rooms" ||
      seg.scene.id === "best_summary" ||
      seg.scene.id === "digital"
    ) {
      [0.15, 0.35, 0.55, 0.75].forEach((f, i) =>
        scheduleUiPing(ctx, sfxBus, seg.startSec + seg.durationSec * f, 540 + i * 75, 0.05)
      );
    } else if (seg.scene.id === "worst_critiques") {
      [0.18, 0.4, 0.65].forEach((f, i) =>
        scheduleUiPing(ctx, sfxBus, seg.startSec + seg.durationSec * f, 360 - i * 30, 0.05)
      );
    } else if (seg.scene.id === "finale") {
      scheduleUiPing(ctx, sfxBus, seg.startSec + 0.45, 523.25, 0.085);
      scheduleUiPing(ctx, sfxBus, seg.startSec + 0.57, 783.99, 0.075);
      scheduleUiPing(ctx, sfxBus, seg.startSec + 0.69, 1046.5, 0.065);
    }

    const vBuf = voiceBuffers[seg.scene.id];
    if (vBuf) {
      const vSrc = ctx.createBufferSource();
      vSrc.buffer = vBuf;
      vSrc.connect(voiceBus);
      vSrc.start(seg.voiceStartSec);

      const duckStart = Math.max(0, seg.voiceStartSec - 0.16);
      const duckHoldEnd = seg.voiceEndSec;
      const duckRelease = Math.min(timeline.totalDurationSec, seg.voiceEndSec + 0.35);

      musicDuckGain.gain.setValueAtTime(options.musicVolume, duckStart);
      musicDuckGain.gain.linearRampToValueAtTime(
        options.musicVolume * 0.22,
        seg.voiceStartSec + 0.07
      );
      musicDuckGain.gain.setValueAtTime(options.musicVolume * 0.22, duckHoldEnd);
      musicDuckGain.gain.linearRampToValueAtTime(options.musicVolume, duckRelease);
    }
  });

  const fadeOutStart = Math.max(0, timeline.totalDurationSec - 0.65);
  musicDuckGain.gain.setValueAtTime(options.musicVolume, fadeOutStart);
  musicDuckGain.gain.linearRampToValueAtTime(0.0001, timeline.totalDurationSec);

  return ctx.startRendering();
}

export function audioBufferToWavArrayBuffer(buffer: AudioBuffer): ArrayBuffer {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;
  const outBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(outBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return outBuffer;
}
