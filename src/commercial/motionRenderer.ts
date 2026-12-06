import type { AspectRatioMode, CommercialTimeline, TimelineSegment } from "./script";

export interface RenderOptions {
  aspectRatio: AspectRatioMode;
  showSubtitles: boolean;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const remap = (v: number, inMin: number, inMax: number) =>
  clamp01((v - inMin) / Math.max(0.0001, inMax - inMin));

function easeOutExpo(t: number): number {
  const x = clamp01(t);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function easeInOutQuart(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2;
}

function springOut(t: number): number {
  const x = clamp01(t);
  if (x === 0 || x === 1) return x;
  return 1 - Math.exp(-7 * x) * Math.cos(10 * x);
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawGlassCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  options?: {
    fill?: string;
    border?: string;
    shadowBlur?: number;
    shadowColor?: string;
    lineWidth?: number;
  }
) {
  ctx.save();
  if (options?.shadowBlur) {
    ctx.shadowBlur = options.shadowBlur;
    ctx.shadowColor = options.shadowColor || "rgba(2, 6, 23, 0.6)";
    ctx.shadowOffsetY = 12;
  }
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = options?.fill || "rgba(15, 23, 42, 0.88)";
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.lineWidth = options?.lineWidth ?? 1.5;
  ctx.strokeStyle = options?.border || "rgba(148, 163, 184, 0.18)";
  ctx.stroke();
  ctx.restore();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  startY: number,
  maxW: number,
  lineHeight: number,
  maxLines = 4
): number {
  const words = text.split(" ");
  let line = "";
  let y = startY;
  let count = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y);
      y += lineHeight;
      count++;
      if (count >= maxLines - 1) {
        line = word;
        break;
      }
      line = word;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

function drawCheckmark(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  progress: number,
  color: string,
  lineWidth = 2.8
) {
  const p = clamp01(progress);
  if (p <= 0) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const x1 = cx - size * 0.36;
  const y1 = cy + size * 0.02;
  const x2 = cx - size * 0.08;
  const y2 = cy + size * 0.32;
  const x3 = cx + size * 0.42;
  const y3 = cy - size * 0.28;

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  if (p < 0.45) {
    const t = p / 0.45;
    ctx.lineTo(lerp(x1, x2, t), lerp(y1, y2, t));
  } else {
    ctx.lineTo(x2, y2);
    const t = (p - 0.45) / 0.55;
    ctx.lineTo(lerp(x2, x3, t), lerp(y2, y3, t));
  }
  ctx.stroke();
  ctx.restore();
}

function drawKineticLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  progress: number,
  options: {
    font: string;
    color: string;
    align?: CanvasTextAlign;
    slideY?: number;
  }
) {
  const p = easeOutExpo(clamp01(progress));
  if (p <= 0.005) return;
  const slide = (options.slideY ?? 28) * (1 - p);

  ctx.save();
  ctx.font = options.font;
  ctx.textAlign = options.align ?? "center";
  ctx.textBaseline = "middle";
  ctx.globalAlpha *= p;
  ctx.fillStyle = options.color;
  ctx.fillText(text, x, y + slide);
  ctx.restore();
}

function drawHeader(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  p: number,
  kicker: string,
  headline: string,
  accent: string
) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const padX = (isPortrait ? 72 : 120) * scale;

  drawKineticLine(
    ctx,
    kicker,
    isPortrait ? w / 2 : padX,
    (isPortrait ? 128 : 88) * scale,
    remap(p, 0.02, 0.14),
    {
      font: `600 ${Math.round(22 * scale)}px "JetBrains Mono", monospace`,
      color: accent,
      align: isPortrait ? "center" : "left",
    }
  );
  drawKineticLine(
    ctx,
    headline,
    isPortrait ? w / 2 : padX,
    (isPortrait ? 186 : 144) * scale,
    remap(p, 0.05, 0.2),
    {
      font: `800 ${Math.round((isPortrait ? 44 : 54) * scale)}px "Plus Jakarta Sans", sans-serif`,
      color: "#ffffff",
      align: isPortrait ? "center" : "left",
    }
  );
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  tintRgb: string
) {
  ctx.fillStyle = "#090e1a";
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  const spacing = w > h ? 76 : 62;
  const dx = (t * 7) % spacing;
  const dy = (t * 4.5) % spacing;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.04)";
  ctx.lineWidth = 1;
  for (let gx = -spacing + dx; gx < w + spacing; gx += spacing) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = -spacing + dy; gy < h + spacing; gy += spacing) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }
  ctx.restore();

  const orbX = w * (0.28 + Math.sin(t * 0.22) * 0.08);
  const orbY = h * (0.3 + Math.cos(t * 0.19) * 0.06);
  const g1 = ctx.createRadialGradient(orbX, orbY, 0, orbX, orbY, Math.max(w, h) * 0.58);
  g1.addColorStop(0, `rgba(${tintRgb}, 0.15)`);
  g1.addColorStop(1, "rgba(9, 14, 26, 0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);
}

// --- 01: Standort & Leitung ---

function renderIntroScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: number, t: number) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const cx = w / 2;
  const cy = h / 2 - 40 * scale;

  const gridDraw = Math.max(0.35, easeOutExpo(remap(p, 0, 0.3)));
  ctx.save();
  ctx.globalAlpha = 0.28 * gridDraw;
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 2 * scale;
  const roads = [
    [0.08, 0.26, 0.92, 0.34],
    [0.1, 0.72, 0.9, 0.64],
    [0.24, 0.12, 0.3, 0.88],
    [0.72, 0.14, 0.66, 0.88],
    [0.45, 0.08, 0.52, 0.92],
  ];
  roads.forEach(([x1, y1, x2, y2]) => {
    ctx.beginPath();
    ctx.moveTo(w * x1, h * y1);
    ctx.lineTo(lerp(w * x1, w * x2, gridDraw), lerp(h * y1, h * y2, gridDraw));
    ctx.stroke();
  });
  ctx.restore();

  const pingY = cy - (isPortrait ? 230 : 185) * scale;
  for (let i = 0; i < 3; i++) {
    const wave = (t * 0.55 + i * 0.33) % 1;
    ctx.save();
    ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - wave) * 0.45})`;
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.arc(cx, pingY, lerp(16, 185, wave) * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.fillStyle = "#38bdf8";
  ctx.beginPath();
  ctx.arc(cx, pingY, 10 * scale * Math.max(0.65, easeOutExpo(remap(p, 0, 0.12))), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawKineticLine(ctx, "48°47′ N · 09°47′ O · PLZ 73525 SCHWÄBISCH GMÜND", cx, pingY + 60 * scale, Math.max(0.55, remap(p, 0, 0.14)), {
    font: `600 ${Math.round(21 * scale)}px "JetBrains Mono", monospace`,
    color: "#7dd3fc",
  });

  drawKineticLine(ctx, "Schiller-Realschule", cx, cy - 10 * scale, Math.max(0.65, remap(p, 0, 0.18)), {
    font: `800 ${Math.round((isPortrait ? 76 : 108) * scale)}px "Plus Jakarta Sans", sans-serif`,
    color: "#ffffff",
  });

  drawKineticLine(ctx, "mit Werkrealschule im Verbund · Rektor-Klaus-Straße 50", cx, cy + 74 * scale, Math.max(0.45, remap(p, 0.02, 0.24)), {
    font: `500 ${Math.round((isPortrait ? 28 : 34) * scale)}px "DM Sans", sans-serif`,
    color: "#cbd5e1",
  });

  // Two Leadership + Campus Profile Cards animate in cleanly
  const cardsIn = springOut(remap(p, 0.08, 0.34));
  if (cardsIn > 0.01) {
    const cw = (isPortrait ? 430 : 440) * scale;
    const ch = 128 * scale;
    const gap = 24 * scale;
    const startX = isPortrait ? cx - cw / 2 : cx - cw - gap / 2;
    const baseY = cy + 160 * scale;

    const infoCards = [
      { label: "SCHULLEITUNG", title: "Steffen Greiner & Jonathan Härtel", sub: "Rektor (seit Sept. 2020) · Konrektor" },
      { label: "STANDORT & KONTAKT", title: "Innenstadt-Campus · Tel. 07171 6034900", sub: "Öffentlicher Verbund · schiller-realschule-gmuend.de" },
    ];

    infoCards.forEach((c, idx) => {
      const ix = isPortrait ? startX : startX + idx * (cw + gap);
      const iy = isPortrait ? baseY + idx * (ch + 18 * scale) : baseY;
      ctx.save();
      ctx.globalAlpha = clamp01(cardsIn);
      drawGlassCard(ctx, ix, iy + (1 - cardsIn) * 24 * scale, cw, ch, 18 * scale, {
        fill: "rgba(15, 23, 42, 0.9)",
        border: "rgba(56, 189, 248, 0.28)",
      });
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#38bdf8";
      ctx.font = `600 ${Math.round(16 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(c.label, ix + 28 * scale, iy + 32 * scale);
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${Math.round(21 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(c.title, ix + 28 * scale, iy + 68 * scale);
      ctx.fillStyle = "#94a3b8";
      ctx.font = `400 ${Math.round(16 * scale)}px "DM Sans", sans-serif`;
      ctx.fillText(c.sub, ix + 28 * scale, iy + 100 * scale);
      ctx.restore();
    });
  }
}

// --- 02: Zahlen & Fakten ---

function renderNumbersScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: number, t: number) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const padX = (isPortrait ? 72 : 120) * scale;

  drawHeader(ctx, w, h, p, "01 · ZAHLEN & FAKTEN", "Überschaubare Größe im Innenstadt-Campus.", "#60a5fa");

  const countEase = easeOutExpo(remap(p, 0.1, 0.56));
  const stats = [
    { value: `~${Math.round(360 * countEase)}`, label: "Schülerinnen & Schüler", detail: "Realschule, Werkrealschule & VKL", ring: 0.78, color: "#38bdf8" },
    { value: `${Math.round(35 * countEase)}+`, label: "Lehrkräfte", detail: "Fach- & Klassenlehrkräfte im Verbund", ring: 0.72, color: "#60a5fa" },
    { value: `${Math.round(19 * countEase)}`, label: "Klassen", detail: "inkl. Sprachanfänger-Klassen (VKL)", ring: 0.66, color: "#818cf8" },
    { value: `${Math.round(20 * countEase)}`, label: "Klassenzimmer", detail: "verteilt auf Altbau & Neubau", ring: 0.85, color: "#34d399" },
  ];

  const areaW = w - padX * 2;
  const cols = isPortrait ? 1 : 2;
  const gap = 24 * scale;
  const cardW = (areaW - gap * (cols - 1)) / cols;
  const cardH = (isPortrait ? 210 : 225) * scale;
  const topY = (isPortrait ? 265 : 210) * scale;

  stats.forEach((st, idx) => {
    const enter = springOut(remap(p, 0.08 + idx * 0.06, 0.28 + idx * 0.06));
    if (enter <= 0.01) return;

    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = padX + col * (cardW + gap);
    const y = topY + row * (cardH + gap) + (1 - enter) * 36 * scale;

    ctx.save();
    ctx.globalAlpha = clamp01(enter * 1.3);
    drawGlassCard(ctx, x, y, cardW, cardH, 22 * scale, {
      fill: "rgba(15, 23, 42, 0.9)",
      border: "rgba(148, 163, 184, 0.2)",
      shadowBlur: 28 * scale,
    });

    const rx = x + cardW - 88 * scale;
    const ry = y + cardH / 2;
    const rr = 46 * scale;
    const pulse = 1 + Math.sin(t * 2 + idx) * 0.03;

    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 7 * scale;
    ctx.beginPath();
    ctx.arc(rx, ry, rr, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = st.color;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(rx, ry, rr * pulse, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * st.ring * countEase);
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round((isPortrait ? 60 : 70) * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(st.value, x + 36 * scale, y + 74 * scale);

    ctx.fillStyle = "#f1f5f9";
    ctx.font = `700 ${Math.round(23 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(st.label, x + 36 * scale, y + 138 * scale);

    ctx.fillStyle = "#94a3b8";
    ctx.font = `400 ${Math.round(17 * scale)}px "DM Sans", sans-serif`;
    ctx.fillText(st.detail, x + 36 * scale, y + 174 * scale);
    ctx.restore();
  });

  // Ratio visualization bar
  const barEnter = easeOutExpo(remap(p, 0.45, 0.7));
  if (barEnter > 0.01) {
    const barY = topY + (isPortrait ? 4 * (cardH + gap) + 22 * scale : 2 * (cardH + gap) + 24 * scale);
    const barH = (isPortrait ? 160 : 120) * scale;
    ctx.save();
    ctx.globalAlpha = barEnter;
    drawGlassCard(ctx, padX, barY, areaW, barH, 18 * scale, {
      fill: "rgba(30, 41, 59, 0.6)",
      border: "rgba(96, 165, 250, 0.28)",
    });

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#93c5fd";
    ctx.font = `600 ${Math.round(17 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText("BETREUUNGSVERHÄLTNIS & STRUKTUR", padX + 34 * scale, barY + 34 * scale);

    ctx.fillStyle = "#ffffff";
    ctx.font = `600 ${Math.round((isPortrait ? 22 : 25) * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(
      "Ø ~19 Lernende pro Klasse  ·  Verbund aus Realschule, Werkrealschule & VKL",
      padX + 34 * scale,
      barY + 76 * scale
    );
    ctx.restore();
  }
}

// --- 03: Tagesablauf & Ganztag ---

function renderScheduleScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: number) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const padX = (isPortrait ? 72 : 120) * scale;

  drawHeader(ctx, w, h, p, "02 · STUNDENPLAN & GANZTAG", "Der getaktete Schultag ab 07:40 Uhr.", "#2dd4bf");

  const slots = [
    { nr: "1. Std.", time: "07:40 – 08:25", note: "Unterrichtsbeginn am Morgen", kind: "class" },
    { nr: "2. Std.", time: "08:30 – 09:15", note: "Vormittagsblock I", kind: "class" },
    { nr: "3. Std.", time: "09:20 – 10:05", note: "Kernfächer & Fachunterricht", kind: "class" },
    { nr: "Pause", time: "10:05 – 10:25", note: "Große Pause (West- & Ost-Pausenhof)", kind: "break" },
    { nr: "4. Std.", time: "10:25 – 11:10", note: "Vormittagsblock II", kind: "class" },
    { nr: "5. Std.", time: "11:15 – 12:00", note: "Wahlpflicht- & Fachräume", kind: "class" },
    { nr: "6. Std.", time: "12:05 – 12:50", note: "Reguläres Vormittagsende", kind: "class" },
    { nr: "Ganztag", time: "12:05 – 14:00+", note: "Mittagspause Kl. 5–6 · Offene Betreuung Mo–Do", kind: "ganztag" },
  ];

  // Left: Animated Day Clock Dial
  const dialR = (isPortrait ? 150 : 210) * scale;
  const dialCx = isPortrait ? w / 2 : padX + dialR + 40 * scale;
  const dialCy = isPortrait ? 430 * scale : 540 * scale;

  const activeStep = Math.min(slots.length - 1, Math.floor(remap(p, 0.1, 0.88) * slots.length));
  const dialAngle = lerp(-Math.PI * 0.75, Math.PI * 0.75, remap(p, 0.08, 0.88));

  ctx.save();
  drawGlassCard(ctx, dialCx - dialR - 55 * scale, dialCy - dialR - 55 * scale, (dialR + 55 * scale) * 2, (dialR + 55 * scale) * 2, 28 * scale, {
    fill: "rgba(15, 23, 42, 0.9)",
    border: "rgba(45, 212, 191, 0.25)",
  });

  ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
  ctx.lineWidth = 14 * scale;
  ctx.beginPath();
  ctx.arc(dialCx, dialCy, dialR * 0.82, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "#2dd4bf";
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(dialCx, dialCy, dialR * 0.82, -Math.PI * 0.75, dialAngle);
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 ${Math.round((isPortrait ? 38 : 48) * scale)}px "JetBrains Mono", monospace`;
  ctx.fillText(slots[activeStep].time.split("–")[0].trim(), dialCx, dialCy - 14 * scale);
  ctx.fillStyle = "#2dd4bf";
  ctx.font = `600 ${Math.round(20 * scale)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(slots[activeStep].nr, dialCx, dialCy + 34 * scale);
  ctx.restore();

  // Right: Bell Schedule Table
  const listX = isPortrait ? padX : dialCx + dialR + 95 * scale;
  const listY = isPortrait ? dialCy + dialR + 80 * scale : 210 * scale;
  const listW = isPortrait ? w - padX * 2 : w - padX - listX;
  const rowH = (isPortrait ? 92 : 76) * scale;
  const rowGap = 12 * scale;

  slots.forEach((slot, idx) => {
    const enter = springOut(remap(p, 0.06 + idx * 0.06, 0.22 + idx * 0.06));
    if (enter <= 0.01) return;
    const isNow = idx === activeStep;
    const ry = listY + idx * (rowH + rowGap);

    ctx.save();
    ctx.globalAlpha = clamp01(enter);
    drawGlassCard(ctx, listX + (1 - enter) * 30 * scale, ry, listW, rowH, 14 * scale, {
      fill: isNow ? "rgba(20, 83, 75, 0.55)" : "rgba(15, 23, 42, 0.88)",
      border: isNow
        ? "#2dd4bf"
        : slot.kind === "break"
        ? "rgba(251, 191, 36, 0.35)"
        : slot.kind === "ganztag"
        ? "rgba(56, 189, 248, 0.35)"
        : "rgba(148, 163, 184, 0.16)",
      lineWidth: isNow ? 2.2 : 1.3,
    });

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = slot.kind === "break" ? "#fbbf24" : "#2dd4bf";
    ctx.font = `700 ${Math.round(19 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(slot.nr, listX + 26 * scale, ry + rowH / 2);

    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${Math.round(21 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(slot.time, listX + 140 * scale, ry + rowH / 2);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${Math.round(19 * scale)}px "DM Sans", sans-serif`;
    ctx.fillText(slot.note, listX + (isPortrait ? 340 : 350) * scale, ry + rowH / 2);
    ctx.restore();
  });
}

// --- 04: Drei Abschlüsse & Wahlpflichtfächer ---

function renderTracksScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: number) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const padX = (isPortrait ? 72 : 120) * scale;

  drawHeader(ctx, w, h, p, "03 · BILDUNGSWEGE IM VERBUND", "Drei Abschlüsse und drei Wahlpflichtprofile.", "#818cf8");

  const tracks = [
    {
      badge: "KLASSE 9",
      title: "Hauptschulabschluss",
      desc: "Praxisorientierte Grundlage für Handwerk, Betrieb und duale Ausbildung.",
      color: "#38bdf8",
    },
    {
      badge: "KLASSE 10 · WRS",
      title: "Werkrealschulabschluss",
      desc: "Vertiefte Berufsvorbereitung mit praxisstarker Förderung im Verbund.",
      color: "#818cf8",
    },
    {
      badge: "KLASSE 10 · RS",
      title: "Realschulabschluss (Mittlere Reife)",
      desc: "Anschluss an qualifizierte Berufe sowie Berufliche Gymnasien in Gmünd.",
      color: "#34d399",
    },
  ];

  const areaW = w - padX * 2;
  const cols = isPortrait ? 1 : 3;
  const gap = 24 * scale;
  const cardW = (areaW - gap * (cols - 1)) / cols;
  const cardH = (isPortrait ? 200 : 285) * scale;
  const topY = (isPortrait ? 265 : 225) * scale;

  tracks.forEach((tr, idx) => {
    const enter = springOut(remap(p, 0.08 + idx * 0.08, 0.3 + idx * 0.08));
    if (enter <= 0.01) return;
    const x = isPortrait ? padX : padX + idx * (cardW + gap);
    const y = isPortrait ? topY + idx * (cardH + 18 * scale) : topY;

    ctx.save();
    ctx.globalAlpha = clamp01(enter);
    drawGlassCard(ctx, x, y + (1 - enter) * 34 * scale, cardW, cardH, 22 * scale, {
      fill: "rgba(15, 23, 42, 0.9)",
      border: tr.color,
      shadowBlur: 24 * scale,
    });
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = tr.color;
    ctx.font = `700 ${Math.round(17 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(tr.badge, x + 32 * scale, y + 46 * scale);

    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round((isPortrait ? 26 : 27) * scale)}px "Plus Jakarta Sans", sans-serif`;
    drawWrappedText(ctx, tr.title, x + 32 * scale, y + 100 * scale, cardW - 64 * scale, 34 * scale, 2);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${Math.round(19 * scale)}px "DM Sans", sans-serif`;
    drawWrappedText(ctx, tr.desc, x + 32 * scale, y + (isPortrait ? 150 : 185) * scale, cardW - 64 * scale, 27 * scale, 3);
    ctx.restore();
  });

  // Animated Connector Bars down to Wahlpflichtfächer
  const lineProg = easeOutExpo(remap(p, 0.34, 0.56));
  const wpTop = isPortrait ? topY + 3 * (cardH + 18 * scale) + 65 * scale : topY + cardH + 85 * scale;

  if (!isPortrait && lineProg > 0.01) {
    ctx.save();
    ctx.strokeStyle = "rgba(129, 140, 248, 0.45)";
    ctx.lineWidth = 2.5 * scale;
    const midY = topY + cardH + 42 * scale;
    ctx.beginPath();
    ctx.moveTo(padX + cardW * 0.5, topY + cardH);
    ctx.lineTo(padX + cardW * 0.5, midY);
    ctx.lineTo(lerp(padX + cardW * 0.5, w - padX - cardW * 0.5, lineProg), midY);
    ctx.stroke();
    ctx.restore();
  }

  const wahl = [
    { code: "WP 01", name: "Technik", detail: "Werkstoffe, Konstruktion & 2 Technikräume im UG", accent: "#fbbf24" },
    { code: "WP 02", name: "AES", detail: "Alltagskultur, Ernährung & Soziales in der Schulküche", accent: "#fb923c" },
    { code: "WP 03", name: "Französisch", detail: "Zweite Fremdsprache samt Südfrankreich-Fahrten", accent: "#60a5fa" },
  ];

  const wpH = (isPortrait ? 165 : 220) * scale;
  wahl.forEach((wp, idx) => {
    const enter = springOut(remap(p, 0.4 + idx * 0.08, 0.64 + idx * 0.08));
    if (enter <= 0.01) return;
    const x = isPortrait ? padX : padX + idx * (cardW + gap);
    const y = isPortrait ? wpTop + idx * (wpH + 16 * scale) : wpTop;

    ctx.save();
    ctx.globalAlpha = clamp01(enter);
    drawGlassCard(ctx, x, y + (1 - enter) * 26 * scale, cardW, wpH, 20 * scale, {
      fill: "rgba(30, 41, 59, 0.72)",
      border: wp.accent,
    });
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = wp.accent;
    ctx.font = `700 ${Math.round(16 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(`WAHLPFLICHTFACH · ${wp.code}`, x + 30 * scale, y + 40 * scale);
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round(30 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(wp.name, x + 30 * scale, y + 88 * scale);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${Math.round(18 * scale)}px "DM Sans", sans-serif`;
    drawWrappedText(ctx, wp.detail, x + 30 * scale, y + 136 * scale, cardW - 60 * scale, 26 * scale, 2);
    ctx.restore();
  });
}

// --- 05: Altbau, Neubau & Sanierung ---

function renderBuildingsScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: number) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const padX = (isPortrait ? 72 : 120) * scale;

  drawHeader(ctx, w, h, p, "04 · ARCHITEKTUR & SANIERUNG", "Drei Baukörper und die Generalsanierung ab 2016.", "#38bdf8");

  const archW = (isPortrait ? w - padX * 2 : 760) * scale;
  const archH = (isPortrait ? 560 : 650) * scale;
  const archX = padX;
  const archY = (isPortrait ? 260 : 210) * scale;

  drawGlassCard(ctx, archX, archY, archW, archH, 24 * scale, {
    fill: "rgba(15, 23, 42, 0.9)",
    border: "rgba(56, 189, 248, 0.25)",
  });

  const floors = [
    { name: "Dach-Aufstockung Neubau", desc: "Moderner Holztafelbau · Ganztagesbetreuung", color: "#38bdf8" },
    { name: "3. OG · Historischer Altbau", desc: "Klassenzimmer · neue Elektrik & Medientechnik", color: "#60a5fa" },
    { name: "1. & 2. OG · Haupttrakt", desc: "20 Klassenzimmer · Lehrerzimmer · NaWi-Bereich", color: "#818cf8" },
    { name: "EG & Aufzugs-Kern", desc: "Sekretariat · barrierefreier Aufzug · Schiller-Bistro", color: "#34d399" },
    { name: "Untergeschoss & separates Ostgebäude", desc: "2 Technikräume · getrennter Ostbau · 2. Fluchttreppe", color: "#a78bfa" },
  ];

  const fStartY = archY + 72 * scale;
  const fH = (archH - 102 * scale) / floors.length;
  floors.forEach((fl, idx) => {
    const flIn = easeOutExpo(remap(p, 0.1 + idx * 0.08, 0.34 + idx * 0.08));
    const fy = fStartY + idx * fH;
    ctx.save();
    ctx.globalAlpha = flIn;
    roundRectPath(ctx, archX + 28 * scale, fy + 6 * scale, (archW - 56 * scale) * flIn, fH - 14 * scale, 12 * scale);
    ctx.fillStyle = "rgba(30, 41, 59, 0.72)";
    ctx.fill();
    ctx.strokeStyle = fl.color;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    if (flIn > 0.45) {
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${Math.round(20 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(fl.name, archX + 48 * scale, fy + fH * 0.35);
      ctx.fillStyle = "#94a3b8";
      ctx.font = `400 ${Math.round(16 * scale)}px "DM Sans", sans-serif`;
      ctx.fillText(fl.desc, archX + 48 * scale, fy + fH * 0.68);
    }
    ctx.restore();
  });

  // Right: Renovation milestones
  const rX = isPortrait ? padX : archX + archW + 34 * scale;
  const rY = isPortrait ? archY + archH + 28 * scale : archY;
  const rW = isPortrait ? w - padX * 2 : w - padX - rX;

  const milestones = [
    { year: "SCHRITT 1 · NAWI", title: "Sanierung Naturwissenschaften", desc: "Biologie-, Physik- und Chemiesaal wurden als Erstes auf den neuesten Stand gebracht." },
    { year: "AB 2016 · GENERAL", title: "Energetische Gebäudesanierung", desc: "Neue Fassade, komplett erneuerte Elektrik und moderne digitale Medientechnik in allen Räumen." },
    { year: "BARRIEREFREI", title: "Aufzug & 2. Rettungsweg", desc: "Neuer Personenaufzug macht Etagen barrierefrei zugänglich; erweitertes Treppenhaus für Brandschutz." },
    { year: "FÖRDERUNG", title: "Stadt & Land Ausgleichstock", desc: "Finanziert durch städtische Investitionen und Landesfördermittel für den Verbund-Standort." },
  ];

  const mH = (isPortrait ? 132 : 148) * scale;
  const mGap = 18 * scale;
  milestones.forEach((m, idx) => {
    const enter = springOut(remap(p, 0.2 + idx * 0.1, 0.45 + idx * 0.1));
    if (enter <= 0.01) return;
    const my = rY + idx * (mH + mGap);
    ctx.save();
    ctx.globalAlpha = clamp01(enter);
    drawGlassCard(ctx, rX, my + (1 - enter) * 24 * scale, rW, mH, 18 * scale, {
      fill: "rgba(15, 23, 42, 0.9)",
      border: "rgba(56, 189, 248, 0.25)",
    });
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#38bdf8";
    ctx.font = `700 ${Math.round(15 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(m.year, rX + 28 * scale, my + 30 * scale);
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${Math.round(22 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(m.title, rX + 28 * scale, my + 64 * scale);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${Math.round(17 * scale)}px "DM Sans", sans-serif`;
    drawWrappedText(ctx, m.desc, rX + 28 * scale, my + 102 * scale, rW - 56 * scale, 23 * scale, 2);
    ctx.restore();
  });
}

// --- 06: Alle Fachräume im Detail ---

function renderRoomsScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: number) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const padX = (isPortrait ? 72 : 120) * scale;

  drawHeader(ctx, w, h, p, "05 · FACHRÄUME IM DETAIL", "Über acht spezialisierte Fachräume zusätzlich zu 20 Zimmern.", "#60a5fa");

  const rooms = [
    { name: "Biologiesaal + Vorbereitungsraum", sub: "inkl. Kleintierhaltung (seit 2021) & direktem Zugang zum Biotop", color: "#34d399" },
    { name: "Physiksaal", sub: "zuerst sanierter Fachraum mit neuer Experimentier- und Stromtechnik", color: "#38bdf8" },
    { name: "Chemiesaal", sub: "modernisierte Laborausstattung mit aktuellen Sicherheitsstandards", color: "#60a5fa" },
    { name: "Computerraum & Mobil-Sets", sub: "vernetzte Rechner plus Laptop- und Tablet-Koffer fürs ComThink-Profil", color: "#818cf8" },
    { name: "2 Technikräume im Untergeschoss", sub: "Holz-, Metall- und Werktechnik-Ausstattung für das Wahlpflichtfach", color: "#fbbf24" },
    { name: "Großer Saal für Bildende Kunst", sub: "viel Platz und Licht für Gestaltung, Malerei und kreative Projekte", color: "#f472b6" },
    { name: "Eigene Schulküche", sub: "Lehrküche für AES (Alltagskultur, Ernährung, Soziales)", color: "#fb923c" },
    { name: "Schiller-Bistro & Sozialräume", sub: "Verpflegung donnerstags + vertrauliche Beratungsräume der Sozialarbeit", color: "#2dd4bf" },
  ];

  const areaW = w - padX * 2;
  const cols = isPortrait ? 1 : 2;
  const gap = 22 * scale;
  const cardW = (areaW - gap * (cols - 1)) / cols;
  const cardH = (isPortrait ? 128 : 148) * scale;
  const topY = (isPortrait ? 255 : 215) * scale;

  const activeIdx = Math.floor(remap(p, 0.12, 0.9) * rooms.length);

  rooms.forEach((rm, idx) => {
    const enter = springOut(remap(p, 0.06 + idx * 0.05, 0.25 + idx * 0.05));
    if (enter <= 0.01) return;
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = padX + col * (cardW + gap);
    const y = topY + row * (cardH + gap) + (1 - enter) * 28 * scale;
    const isFocused = idx === activeIdx;

    ctx.save();
    ctx.globalAlpha = clamp01(enter);
    drawGlassCard(ctx, x, y, cardW, cardH, 18 * scale, {
      fill: isFocused ? "rgba(30, 41, 59, 0.85)" : "rgba(15, 23, 42, 0.9)",
      border: rm.color,
      lineWidth: isFocused ? 2.4 : 1.3,
    });

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = rm.color;
    ctx.font = `700 ${Math.round(15 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(`FACHRAUM 0${idx + 1}`, x + 28 * scale, y + 32 * scale);

    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${Math.round((isPortrait ? 23 : 25) * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(rm.name, x + 28 * scale, y + 68 * scale);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${Math.round(17 * scale)}px "DM Sans", sans-serif`;
    drawWrappedText(ctx, rm.sub, x + 28 * scale, y + 106 * scale, cardW - 56 * scale, 22 * scale, 2);
    ctx.restore();
  });
}

// --- 07: Tierhaltung, Biotop & Schulgarten ---

function renderNatureAnimalsScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: number, t: number) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const padX = (isPortrait ? 72 : 120) * scale;

  drawHeader(ctx, w, h, p, "06 · TIERHALTUNG, BIOTOP & SCHULGARTEN", "Lebendiger Naturschutz direkt im Biologie-Trakt und am Osthof.", "#34d399");

  const areaW = w - padX * 2;
  const gap = 28 * scale;
  const leftW = isPortrait ? areaW : areaW * 0.54;
  const rightW = isPortrait ? areaW : areaW - leftW - gap;
  const topY = (isPortrait ? 260 : 215) * scale;
  const leftH = (isPortrait ? 520 : 640) * scale;

  // Left: Kleintierhaltung im Biologie-Vorbereitungsraum
  const lIn = springOut(remap(p, 0.08, 0.34));
  ctx.save();
  ctx.globalAlpha = clamp01(lIn);
  drawGlassCard(ctx, padX, topY + (1 - lIn) * 30 * scale, leftW, leftH, 24 * scale, {
    fill: "rgba(15, 23, 42, 0.92)",
    border: "rgba(52, 211, 153, 0.42)",
    shadowBlur: 32 * scale,
  });

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#34d399";
  ctx.font = `700 ${Math.round(18 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillText("AUFBAU 2021 · BIOLOGIE-VORBEREITUNGSRAUM", padX + 36 * scale, topY + 46 * scale);

  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${Math.round((isPortrait ? 32 : 36) * scale)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText("Eigene Kleintierhaltung", padX + 36 * scale, topY + 100 * scale);

  const bioBullets = [
    { tag: "WO?", txt: "Direkt im angrenzenden Biologie-Vorbereitungsraum – im Zuge der 2021er Modernisierung neu eingerichtet." },
    { tag: "WELCHE TIERE?", txt: "Verschiedene Kleintiere (ohne starre Online-Artenliste; Bestand & Pflege steuert pädagogisch das Bioteam)." },
    { tag: "WER PFLEGT?", txt: "Tierhaltungs-AG immer mittwochs unter Leitung von Biologie- & Mathelehrer Herrn Strobel." },
    { tag: "UNTERRICHT", txt: "Fester Bestandteil im regulären Biologieunterricht: Beobachten, Versorgen und Verantwortung lernen." },
  ];

  bioBullets.forEach((b, idx) => {
    const bIn = easeOutExpo(remap(p, 0.18 + idx * 0.11, 0.42 + idx * 0.11));
    const by = topY + 158 * scale + idx * (isPortrait ? 84 : 112) * scale;
    ctx.save();
    ctx.globalAlpha = bIn;
    roundRectPath(ctx, padX + 34 * scale, by, leftW - 68 * scale, (isPortrait ? 72 : 94) * scale, 14 * scale);
    ctx.fillStyle = "rgba(30, 41, 59, 0.72)";
    ctx.fill();
    ctx.strokeStyle = "rgba(52, 211, 153, 0.25)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = "#6ee7b7";
    ctx.font = `700 ${Math.round(15 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(b.tag, padX + 54 * scale, by + 24 * scale);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = `400 ${Math.round(17 * scale)}px "DM Sans", sans-serif`;
    drawWrappedText(ctx, b.txt, padX + 54 * scale, by + 52 * scale, leftW - 108 * scale, 23 * scale, 2);
    ctx.restore();
  });
  ctx.restore();

  // Right Top: Biotop am Osthof (Animated pond ripples)
  const rX = isPortrait ? padX : padX + leftW + gap;
  const rY1 = isPortrait ? topY + leftH + 24 * scale : topY;
  const rH1 = (isPortrait ? 280 : 306) * scale;

  const r1In = springOut(remap(p, 0.3, 0.56));
  if (r1In > 0.01) {
    ctx.save();
    ctx.globalAlpha = clamp01(r1In);
    drawGlassCard(ctx, rX, rY1, rightW, rH1, 24 * scale, {
      fill: "rgba(15, 23, 42, 0.92)",
      border: "rgba(45, 212, 191, 0.4)",
    });

    // Pond ripple animation
    const pondCx = rX + rightW - 110 * scale;
    const pondCy = rY1 + rH1 / 2;
    for (let i = 0; i < 3; i++) {
      const ripple = (t * 0.42 + i * 0.33) % 1;
      ctx.strokeStyle = `rgba(45, 212, 191, ${(1 - ripple) * 0.45})`;
      ctx.lineWidth = 2 * scale;
      ctx.beginPath();
      ctx.arc(pondCx, pondCy, lerp(16, 76, ripple) * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#2dd4bf";
    ctx.font = `700 ${Math.round(17 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText("ERNEUERT 2021 · ÖSTLICHER PAUSENHOF", rX + 34 * scale, rY1 + 48 * scale);
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round(30 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText("Schul-Biotop am Osthof", rX + 34 * scale, rY1 + 100 * scale);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${Math.round(19 * scale)}px "DM Sans", sans-serif`;
    drawWrappedText(
      ctx,
      "2021 komplett erneuertes Freiland-Biotop direkt am Pausenhof Ost: Schülerinnen und Schüler erleben heimische Flora & Fauna hautnah.",
      rX + 34 * scale,
      rY1 + 158 * scale,
      rightW - 210 * scale,
      27 * scale,
      4
    );
    ctx.restore();
  }

  // Right Bottom: Schulgarten-AG Frau Huber
  const rY2 = rY1 + rH1 + gap;
  const rH2 = (isPortrait ? 250 : 306) * scale;
  const r2In = springOut(remap(p, 0.48, 0.74));
  if (r2In > 0.01) {
    ctx.save();
    ctx.globalAlpha = clamp01(r2In);
    drawGlassCard(ctx, rX, rY2, rightW, rH2, 24 * scale, {
      fill: "rgba(15, 23, 42, 0.92)",
      border: "rgba(163, 230, 53, 0.38)",
    });

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#a3e635";
    ctx.font = `700 ${Math.round(17 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText("MONTAGS · LEITUNG FRAU HUBER", rX + 34 * scale, rY2 + 48 * scale);
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round(30 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText("Schulgarten-AG", rX + 34 * scale, rY2 + 100 * scale);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${Math.round(19 * scale)}px "DM Sans", sans-serif`;
    drawWrappedText(
      ctx,
      "Pflanzen, Säen, Ernten und ökologisches Arbeiten auf dem eigenen Schulgelände – eng verzahnt mit Biologie und Tierhaltung.",
      rX + 34 * scale,
      rY2 + 158 * scale,
      rightW - 68 * scale,
      27 * scale,
      4
    );
    ctx.restore();
  }
}

// --- 08: Digitalisierung & 3D-Druck ---

function renderDigitalScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: number, t: number) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const padX = (isPortrait ? 72 : 120) * scale;

  drawHeader(ctx, w, h, p, "07 · COMTHINK & 3D-DRUCK", "Ausgezeichnete Pilotschule für digitales Denken.", "#38bdf8");

  const areaW = w - padX * 2;
  const gap = 28 * scale;
  const leftW = isPortrait ? areaW : areaW * 0.56;
  const rightW = isPortrait ? areaW : areaW - leftW - gap;
  const topY = (isPortrait ? 260 : 215) * scale;
  const boxH = (isPortrait ? 520 : 620) * scale;

  // Left: ComThink Pilot School Card + Animated Network Nodes
  const lIn = springOut(remap(p, 0.08, 0.34));
  ctx.save();
  ctx.globalAlpha = clamp01(lIn);
  drawGlassCard(ctx, padX, topY, leftW, boxH, 24 * scale, {
    fill: "rgba(15, 23, 42, 0.92)",
    border: "rgba(56, 189, 248, 0.38)",
  });

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#38bdf8";
  ctx.font = `700 ${Math.round(18 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillText("LANDESPROGRAMM · DIGITALE SCHULE BW", padX + 36 * scale, topY + 46 * scale);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${Math.round((isPortrait ? 34 : 40) * scale)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText("ComThink-Pilotschule", padX + 36 * scale, topY + 102 * scale);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = `400 ${Math.round(20 * scale)}px "DM Sans", sans-serif`;
  drawWrappedText(
    ctx,
    "Computational Thinking im Fachunterricht: Probleme zerlegen, Muster erkennen und digitale Werkzeuge strukturiert anwenden – statt nur konsumieren.",
    padX + 36 * scale,
    topY + 162 * scale,
    leftW - 72 * scale,
    29 * scale,
    3
  );

  // Equipment blocks
  const techItems = [
    { label: "HARDWARE", val: "Laptop- & Tablet-Koffer", desc: "Flexibel in den 20 Klassenzimmern einsetzbar" },
    { label: "INFRASTRUKTUR", val: "Neue Elektrik & Medientechnik", desc: "Im Zuge der Generalsanierung komplett erneuert" },
    { label: "FACHRAUM", val: "Eigener Computerraum", desc: "Vernetzte Arbeitsplätze für IT- und Projektarbeit" },
  ];
  techItems.forEach((ti, idx) => {
    const tIn = easeOutExpo(remap(p, 0.24 + idx * 0.12, 0.5 + idx * 0.12));
    const ty = topY + 290 * scale + idx * 102 * scale;
    ctx.save();
    ctx.globalAlpha = tIn;
    roundRectPath(ctx, padX + 36 * scale, ty, leftW - 72 * scale, 84 * scale, 14 * scale);
    ctx.fillStyle = "rgba(30, 41, 59, 0.72)";
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.stroke();
    ctx.fillStyle = "#7dd3fc";
    ctx.font = `700 ${Math.round(14 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(ti.label, padX + 56 * scale, ty + 24 * scale);
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${Math.round(20 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(ti.val, padX + 56 * scale, ty + 54 * scale);
    ctx.fillStyle = "#94a3b8";
    ctx.font = `400 ${Math.round(16 * scale)}px "DM Sans", sans-serif`;
    ctx.fillText(ti.desc, padX + (isPortrait ? 330 : 380) * scale, ty + 54 * scale);
    ctx.restore();
  });
  ctx.restore();

  // Right: Animated 3D Wireframe Cube for 3D-Druck-AG
  const rX = isPortrait ? padX : padX + leftW + gap;
  const rY = isPortrait ? topY + boxH + 24 * scale : topY;
  const rH = isPortrait ? 520 * scale : boxH;
  const rIn = springOut(remap(p, 0.28, 0.54));

  if (rIn > 0.01) {
    ctx.save();
    ctx.globalAlpha = clamp01(rIn);
    drawGlassCard(ctx, rX, rY, rightW, rH, 24 * scale, {
      fill: "rgba(15, 23, 42, 0.92)",
      border: "rgba(129, 140, 248, 0.4)",
    });

    // Rotating 3D Cube projection
    const cubeCx = rX + rightW / 2;
    const cubeCy = rY + 235 * scale;
    const size = 95 * scale;
    const ax = t * 0.85;
    const ay = t * 0.62;
    const verts = [
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
    ].map(([vx, vy, vz]) => {
      const x1 = vx * Math.cos(ax) - vz * Math.sin(ax);
      const z1 = vx * Math.sin(ax) + vz * Math.cos(ax);
      const y2 = vy * Math.cos(ay) - z1 * Math.sin(ay);
      const z2 = vy * Math.sin(ay) + z1 * Math.cos(ay);
      const persp = 3.2 / (3.2 - z2 * 0.5);
      return [cubeCx + x1 * size * persp, cubeCy + y2 * size * persp];
    });
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    ctx.strokeStyle = "#818cf8";
    ctx.lineWidth = 2.6 * scale;
    edges.forEach(([a, b]) => {
      ctx.beginPath();
      ctx.moveTo(verts[a][0], verts[a][1]);
      ctx.lineTo(verts[b][0], verts[b][1]);
      ctx.stroke();
    });

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#a5b4fc";
    ctx.font = `700 ${Math.round(17 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText("MITTWOCHS · LEITUNG HERR ZYMARAS", cubeCx, rY + 420 * scale);
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round(34 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText("3D-Druck-AG", cubeCx, rY + 468 * scale);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${Math.round(18 * scale)}px "DM Sans", sans-serif`;
    ctx.fillText("Konstruieren am Bildschirm · Drucken im Klassenzimmer", cubeCx, rY + 516 * scale);
    ctx.restore();
  }
}

// --- 09: Schach, Mountainbike, Klettern & Musik ---

function renderAgsSportScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: number, t: number) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const padX = (isPortrait ? 72 : 120) * scale;

  drawHeader(ctx, w, h, p, "08 · ARBEITSGEMEINSCHAFTEN AM NACHMITTAG", "Deutsche Schachschule, Bike-Trails, Kletterwand & Musik.", "#a78bfa");

  const areaW = w - padX * 2;
  const cols = isPortrait ? 1 : 3;
  const gap = 24 * scale;
  const colW = (areaW - gap * (cols - 1)) / cols;
  const cardH = (isPortrait ? 330 : 630) * scale;
  const topY = (isPortrait ? 255 : 215) * scale;

  // Card 1: Schach-AG (with live animated chessboard grid)
  const c1 = springOut(remap(p, 0.06, 0.3));
  if (c1 > 0.01) {
    const x = padX;
    const y = topY;
    ctx.save();
    ctx.globalAlpha = clamp01(c1);
    drawGlassCard(ctx, x, y + (1 - c1) * 30 * scale, colW, cardH, 22 * scale, {
      fill: "rgba(15, 23, 42, 0.92)",
      border: "rgba(167, 139, 250, 0.4)",
    });

    // Draw 6x6 chessboard preview
    const boardSize = (isPortrait ? 160 : 220) * scale;
    const bx = isPortrait ? x + colW - boardSize - 32 * scale : x + (colW - boardSize) / 2;
    const by = isPortrait ? y + 85 * scale : y + 90 * scale;
    const cell = boardSize / 6;
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const activeCell = Math.floor(t * 2.2) % 36 === r * 6 + c;
        ctx.fillStyle = activeCell
          ? "#a78bfa"
          : (r + c) % 2 === 0
          ? "rgba(226, 232, 240, 0.18)"
          : "rgba(15, 23, 42, 0.8)";
        ctx.fillRect(bx + c * cell, by + r * cell, cell, cell);
      }
    }

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#c4b5fd";
    ctx.font = `700 ${Math.round(16 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText("DEUTSCHE SCHACHSCHULE (BRONZE)", x + 32 * scale, y + 44 * scale);

    const textY = isPortrait ? y + 100 * scale : y + 356 * scale;
    const textW = isPortrait ? colW - boardSize - 84 * scale : colW - 64 * scale;
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round(28 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText("Schach-AG · Herr Bajaly", x + 32 * scale, textY);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${Math.round(18 * scale)}px "DM Sans", sans-serif`;
    drawWrappedText(
      ctx,
      "Jeden Mittwoch 14:00 – 15:30 Uhr. Offiziell zertifizierte Deutsche Schachschule mit Turnier- und Strategietraining.",
      x + 32 * scale,
      textY + 48 * scale,
      textW,
      26 * scale,
      4
    );
    ctx.restore();
  }

  // Card 2: Mountainbike- & Kletter-AG (with elevation trail graph)
  const c2 = springOut(remap(p, 0.22, 0.48));
  if (c2 > 0.01) {
    const x = isPortrait ? padX : padX + colW + gap;
    const y = isPortrait ? topY + cardH + 20 * scale : topY;
    ctx.save();
    ctx.globalAlpha = clamp01(c2);
    drawGlassCard(ctx, x, y + (1 - c2) * 30 * scale, colW, cardH, 22 * scale, {
      fill: "rgba(15, 23, 42, 0.92)",
      border: "rgba(56, 189, 248, 0.4)",
    });

    // Elevation profile animation
    const gx = isPortrait ? x + colW - 220 * scale : x + 42 * scale;
    const gy = isPortrait ? y + 190 * scale : y + 260 * scale;
    const gw = isPortrait ? 185 * scale : colW - 84 * scale;
    const gh = 110 * scale;
    const pts = [
      [0, 0.85], [0.22, 0.35], [0.48, 0.62], [0.72, 0.14], [1.0, 0.45],
    ];
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3.5 * scale;
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      const rx = gx + px * gw;
      const ry = gy - (1 - py) * gh;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    });
    ctx.stroke();

    // Moving rider dot
    const riderT = (t * 0.28) % 1;
    const segIdx = Math.min(3, Math.floor(riderT * 4));
    const localT = (riderT * 4) % 1;
    const dotX = gx + lerp(pts[segIdx][0], pts[segIdx + 1][0], localT) * gw;
    const dotY = gy - (1 - lerp(pts[segIdx][1], pts[segIdx + 1][1], localT)) * gh;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(dotX, dotY, 6 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#7dd3fc";
    ctx.font = `700 ${Math.round(16 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText("SINA & MARKUS SCHNEIDER", x + 32 * scale, y + 44 * scale);

    const textY = isPortrait ? y + 100 * scale : y + 356 * scale;
    const textW = isPortrait ? colW - 250 * scale : colW - 64 * scale;
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round(28 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText("MTB- & Kletter-AG", x + 32 * scale, textY);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${Math.round(18 * scale)}px "DM Sans", sans-serif`;
    drawWrappedText(
      ctx,
      "Mit Schul-Mountainbikes durch Hölltal, Straßdorf & Schießtal inkl. Reifenflick-Training. Bei Regen: Kletterschmiede Nepperberg.",
      x + 32 * scale,
      textY + 48 * scale,
      textW,
      26 * scale,
      5
    );
    ctx.restore();
  }

  // Card 3: Chor, Fußball & Tanz
  const c3 = springOut(remap(p, 0.38, 0.64));
  if (c3 > 0.01) {
    const x = isPortrait ? padX : padX + 2 * (colW + gap);
    const y = isPortrait ? topY + 2 * (cardH + 20 * scale) : topY;
    ctx.save();
    ctx.globalAlpha = clamp01(c3);
    drawGlassCard(ctx, x, y + (1 - c3) * 30 * scale, colW, cardH, 22 * scale, {
      fill: "rgba(15, 23, 42, 0.92)",
      border: "rgba(52, 211, 153, 0.4)",
    });

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#34d399";
    ctx.font = `700 ${Math.round(16 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText("MUSIK, TEAMSPORT & BÜHNE", x + 32 * scale, y + 44 * scale);

    const subAgs = [
      { name: "Chor-AG (Kl. 5–10)", info: "Gemeinsame Auftritte & Schulfeiern quer durch alle Jahrgänge." },
      { name: "Fußball-AG (Kl. 5–9)", info: "Fairplay, Turniere und regelmäßiges Training am Nachmittag." },
      { name: "Tanz-AG", info: "Choreografien, Rhythmusgefühl und Bühnenpräsenz." },
    ];
    subAgs.forEach((sa, idx) => {
      const sy = y + (isPortrait ? 90 : 112) * scale + idx * (isPortrait ? 76 : 162) * scale;
      const sh = (isPortrait ? 64 : 134) * scale;
      roundRectPath(ctx, x + 28 * scale, sy, colW - 56 * scale, sh, 14 * scale);
      ctx.fillStyle = "rgba(30, 41, 59, 0.72)";
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${Math.round(21 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(sa.name, x + 46 * scale, sy + (isPortrait ? 22 : 38) * scale);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = `400 ${Math.round(16 * scale)}px "DM Sans", sans-serif`;
      drawWrappedText(ctx, sa.info, x + 46 * scale, sy + (isPortrait ? 46 : 78) * scale, colW - 92 * scale, 22 * scale, 2);
    });
    ctx.restore();
  }
}

// --- 10: Schiller-Bistro, Partner & Reisen ---

function renderCampusTripsScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: number, t: number) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const padX = (isPortrait ? 72 : 120) * scale;

  drawHeader(ctx, w, h, p, "09 · SCHILLER-BISTRO, UMICORE & STUDIENFAHRTEN", "Vom Donnerstags-Bistro bis nach Südengland und Südfrankreich.", "#fbbf24");

  const areaW = w - padX * 2;
  const gap = 26 * scale;
  const leftW = isPortrait ? areaW : areaW * 0.48;
  const rightW = isPortrait ? areaW : areaW - leftW - gap;
  const topY = (isPortrait ? 260 : 215) * scale;

  // Left: Schiller-Bistro + SMV + Umicore
  const leftCards = [
    {
      tag: "SEIT 2007/08 · DO 12:50 – 14:00 UHR",
      title: "Schiller-Bistro (~15 Eltern + Schüler)",
      desc: "Schiller-Burger, Pommes, selbstgemachte Pizza, Pasta, Salate, Fruchtspieße & Säfte zu fairen Preisen.",
      border: "#fbbf24",
    },
    {
      tag: "MITBESTIMMUNG",
      title: "Aktive SMV & Schulkultur",
      desc: "Motto-Tage wie „Schick“ mit Fotobox, Fingerfood, Fruchtcocktails & Weihnachts-Wettbewerben.",
      border: "#fb923c",
    },
    {
      tag: "BERUFSORIENTIERUNG",
      title: "Bildungspartner Umicore & „Zukunft neu“",
      desc: "Praktika & Ausbildungsperspektiven beim zweitgrößten Arbeitgeber in Schwäbisch Gmünd.",
      border: "#38bdf8",
    },
  ];

  const lcH = (isPortrait ? 168 : 196) * scale;
  leftCards.forEach((lc, idx) => {
    const enter = springOut(remap(p, 0.08 + idx * 0.1, 0.34 + idx * 0.1));
    if (enter <= 0.01) return;
    const ly = topY + idx * (lcH + 18 * scale);
    ctx.save();
    ctx.globalAlpha = clamp01(enter);
    drawGlassCard(ctx, padX, ly + (1 - enter) * 26 * scale, leftW, lcH, 20 * scale, {
      fill: "rgba(15, 23, 42, 0.92)",
      border: lc.border,
    });
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = lc.border;
    ctx.font = `700 ${Math.round(15 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(lc.tag, padX + 30 * scale, ly + 36 * scale);
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${Math.round(24 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(lc.title, padX + 30 * scale, ly + 74 * scale);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${Math.round(18 * scale)}px "DM Sans", sans-serif`;
    drawWrappedText(ctx, lc.desc, padX + 30 * scale, ly + 116 * scale, leftW - 60 * scale, 24 * scale, 3);
    ctx.restore();
  });

  // Right: Animated Route Arcs to Eastbourne & Antibes
  const rX = isPortrait ? padX : padX + leftW + gap;
  const rY = isPortrait ? topY + 3 * (lcH + 18 * scale) + 18 * scale : topY;
  const rH = (isPortrait ? 450 : 624) * scale;
  const rIn = springOut(remap(p, 0.24, 0.52));

  if (rIn > 0.01) {
    ctx.save();
    ctx.globalAlpha = clamp01(rIn);
    drawGlassCard(ctx, rX, rY, rightW, rH, 24 * scale, {
      fill: "rgba(15, 23, 42, 0.92)",
      border: "rgba(56, 189, 248, 0.36)",
    });

    const gmuend = { x: rX + rightW * 0.54, y: rY + rH * 0.44 };
    const eastbourne = { x: rX + rightW * 0.2, y: rY + rH * 0.24 };
    const antibes = { x: rX + rightW * 0.72, y: rY + rH * 0.68 };

    const arcDraw = easeOutExpo(remap(p, 0.34, 0.75));
    const drawRouteArc = (from: { x: number; y: number }, to: { x: number; y: number }, color: string) => {
      const midX = (from.x + to.x) / 2;
      const midY = Math.min(from.y, to.y) - 65 * scale;
      ctx.strokeStyle = color;
      ctx.lineWidth = 3 * scale;
      ctx.setLineDash([8 * scale, 6 * scale]);
      ctx.lineDashOffset = -t * 28;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(midX, midY, lerp(from.x, to.x, arcDraw), lerp(from.y, to.y, arcDraw));
      ctx.stroke();
      ctx.setLineDash([]);
    };

    drawRouteArc(gmuend, eastbourne, "#38bdf8");
    drawRouteArc(gmuend, antibes, "#fbbf24");

    const nodes = [
      { pt: gmuend, title: "Schwäbisch Gmünd", sub: "Start · PLZ 73525", color: "#ffffff" },
      { pt: eastbourne, title: "Eastbourne (Südengland)", sub: "Kl. 9 & 10 · Gastfamilien & EuroKom", color: "#38bdf8" },
      { pt: antibes, title: "Antibes / Nizza / Monaco", sub: "Partnerstadt & frühere Erasmus+ Projekte", color: "#fbbf24" },
    ];
    nodes.forEach((n) => {
      ctx.fillStyle = n.color;
      ctx.beginPath();
      ctx.arc(n.pt.x, n.pt.y, 9 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.font = `700 ${Math.round(19 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(n.title, n.pt.x, n.pt.y - 26 * scale);
      ctx.fillStyle = "#94a3b8";
      ctx.font = `400 ${Math.round(15 * scale)}px "DM Sans", sans-serif`;
      ctx.fillText(n.sub, n.pt.x, n.pt.y + 24 * scale);
    });
    ctx.restore();
  }
}

// --- 11: Förderung & Schulsozialarbeit ---

function renderSupportScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: number) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const padX = (isPortrait ? 72 : 120) * scale;

  drawHeader(ctx, w, h, p, "10 · FÖRDERUNG & SCHULSOZIALARBEIT", "Starkes Auffangnetz abseits reiner Noten.", "#2dd4bf");

  const items = [
    {
      tag: "FREIWILLIG & VERTRAULICH",
      title: "Schulsozialarbeit (RS & WRS)",
      desc: "Eigene Ansprechpartnerinnen für Realschule und Werkrealschule: kostenlose Beratung, Konfliktarbeit & Waldpädagogik.",
      color: "#2dd4bf",
    },
    {
      tag: "MATHEMATIK",
      title: "Mathe macht stark",
      desc: "Gezielte fachliche Förderbausteine zur Sicherung der Grundlagen und Prüfungsvorbereitung.",
      color: "#38bdf8",
    },
    {
      tag: "SOCIAL INCLUSION LAB",
      title: "SILKY4FUTURE (a.l.s.o. e.V.)",
      desc: "Regionale Lernbegleitung und Vernetzung für Jugendliche und Eltern in Schwäbisch Gmünd.",
      color: "#818cf8",
    },
    {
      tag: "SOZIALES LERNEN",
      title: "Lions Quest · Zukunft in Vielfalt",
      desc: "Stärkung von Klassengemeinschaft, Lebenskompetenzen und respektvollem Miteinander.",
      color: "#34d399",
    },
    {
      tag: "PRÄVENTION",
      title: "Workshops mit helden e.V.",
      desc: "Theater-, Jugend- und Antiradikalisierungs-Programme gegen Mobbing und Vorurteile.",
      color: "#fbbf24",
    },
    {
      tag: "SPRACHFÖRDERUNG",
      title: "Vorbereitungsklassen (VKL)",
      desc: "Intensive Deutsch- und Sprachförderung für neu zugewanderte Schülerinnen und Schüler.",
      color: "#f472b6",
    },
  ];

  const areaW = w - padX * 2;
  const cols = isPortrait ? 1 : 3;
  const gap = 22 * scale;
  const cardW = (areaW - gap * (cols - 1)) / cols;
  const cardH = (isPortrait ? 168 : 295) * scale;
  const topY = (isPortrait ? 255 : 220) * scale;

  items.forEach((it, idx) => {
    const enter = springOut(remap(p, 0.06 + idx * 0.08, 0.3 + idx * 0.08));
    if (enter <= 0.01) return;
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = padX + col * (cardW + gap);
    const y = topY + row * (cardH + gap) + (1 - enter) * 30 * scale;

    ctx.save();
    ctx.globalAlpha = clamp01(enter);
    drawGlassCard(ctx, x, y, cardW, cardH, 20 * scale, {
      fill: "rgba(15, 23, 42, 0.92)",
      border: it.color,
    });
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = it.color;
    ctx.font = `700 ${Math.round(15 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(it.tag, x + 28 * scale, y + 36 * scale);
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${Math.round(24 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(it.title, x + 28 * scale, y + 80 * scale);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${Math.round(18 * scale)}px "DM Sans", sans-serif`;
    drawWrappedText(ctx, it.desc, x + 28 * scale, y + 128 * scale, cardW - 56 * scale, 26 * scale, isPortrait ? 2 : 4);
    ctx.restore();
  });
}

// --- 12 & 13: Die besten Sachen & Die schlechtesten Sachen ---

function renderSixCardGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  p: number,
  config: {
    kicker: string;
    headline: string;
    accent: string;
    isPositive: boolean;
    items: Array<{ tag: string; title: string; desc: string; score: number }>;
  }
) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const padX = (isPortrait ? 72 : 120) * scale;

  drawHeader(ctx, w, h, p, config.kicker, config.headline, config.accent);

  const areaW = w - padX * 2;
  const cols = isPortrait ? 1 : 3;
  const gap = 22 * scale;
  const cardW = (areaW - gap * (cols - 1)) / cols;
  const cardH = (isPortrait ? 178 : 300) * scale;
  const topY = (isPortrait ? 255 : 220) * scale;

  config.items.forEach((item, idx) => {
    const enter = springOut(remap(p, 0.06 + idx * 0.08, 0.3 + idx * 0.08));
    if (enter <= 0.01) return;
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = padX + col * (cardW + gap);
    const y = topY + row * (cardH + gap) + (1 - enter) * 32 * scale;

    ctx.save();
    ctx.globalAlpha = clamp01(enter);
    drawGlassCard(ctx, x, y, cardW, cardH, 22 * scale, {
      fill: "rgba(15, 23, 42, 0.92)",
      border: config.isPositive ? "rgba(52, 211, 153, 0.38)" : "rgba(251, 113, 133, 0.4)",
      shadowBlur: 28 * scale,
    });

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = config.accent;
    ctx.font = `700 ${Math.round(15 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(item.tag.toUpperCase(), x + 28 * scale, y + 36 * scale);

    if (config.isPositive) {
      drawCheckmark(ctx, x + cardW - 38 * scale, y + 36 * scale, 26 * scale, remap(p, 0.2 + idx * 0.08, 0.4 + idx * 0.08), config.accent, 3 * scale);
    } else {
      ctx.fillStyle = config.accent;
      ctx.font = `800 ${Math.round(24 * scale)}px "JetBrains Mono", monospace`;
      ctx.textAlign = "right";
      ctx.fillText("!", x + cardW - 32 * scale, y + 36 * scale);
    }

    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round(24 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(item.title, x + 28 * scale, y + 80 * scale);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${Math.round(18 * scale)}px "DM Sans", sans-serif`;
    drawWrappedText(ctx, item.desc, x + 28 * scale, y + 124 * scale, cardW - 56 * scale, 25 * scale, isPortrait ? 2 : 4);

    const barY = y + cardH - 30 * scale;
    const barW = cardW - 56 * scale;
    const barFill = easeOutExpo(remap(p, 0.2 + idx * 0.08, 0.55 + idx * 0.08)) * item.score;
    roundRectPath(ctx, x + 28 * scale, barY, barW, 8 * scale, 4 * scale);
    ctx.fillStyle = "rgba(148, 163, 184, 0.14)";
    ctx.fill();
    roundRectPath(ctx, x + 28 * scale, barY, barW * barFill, 8 * scale, 4 * scale);
    ctx.fillStyle = config.accent;
    ctx.fill();
    ctx.restore();
  });
}

// --- 14: Gesamtfazit & Kennzahlen ---

function renderFinaleScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: number) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;
  const cx = w / 2;
  const cy = h / 2 - 20 * scale;

  const bloom = easeOutExpo(remap(p, 0.04, 0.55));
  const rad = ctx.createRadialGradient(cx, cy, 0, cx, cy, 640 * scale * (0.5 + 0.5 * bloom));
  rad.addColorStop(0, `rgba(56, 189, 248, ${0.28 * bloom})`);
  rad.addColorStop(0.5, `rgba(37, 99, 235, ${0.12 * bloom})`);
  rad.addColorStop(1, "rgba(9, 14, 26, 0)");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);

  const emblemP = springOut(remap(p, 0.05, 0.35));
  if (emblemP > 0.01) {
    ctx.save();
    ctx.translate(cx, cy - 190 * scale);
    ctx.scale(emblemP, emblemP);
    roundRectPath(ctx, -64 * scale, -64 * scale, 128 * scale, 128 * scale, 28 * scale);
    const g = ctx.createLinearGradient(-64 * scale, -64 * scale, 64 * scale, 64 * scale);
    g.addColorStop(0, "#1d4ed8");
    g.addColorStop(1, "#0ea5e9");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round(42 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SRS", 0, 2 * scale);
    ctx.restore();
  }

  drawKineticLine(ctx, "Schiller-Realschule", cx, cy - 45 * scale, remap(p, 0.14, 0.38), {
    font: `800 ${Math.round((isPortrait ? 76 : 102) * scale)}px "Plus Jakarta Sans", sans-serif`,
    color: "#ffffff",
  });

  drawKineticLine(ctx, "mit Werkrealschule im Verbund · Rektor-Klaus-Straße 50 · 73525 Schwäbisch Gmünd", cx, cy + 36 * scale, remap(p, 0.24, 0.48), {
    font: `500 ${Math.round((isPortrait ? 24 : 30) * scale)}px "DM Sans", sans-serif`,
    color: "#cbd5e1",
  });

  drawKineticLine(ctx, "~360 Schüler · 35+ Lehrer · 19 Klassen · 20 Zimmer · Start 07:40 · Tel. 07171 6034900", cx, cy + 96 * scale, remap(p, 0.34, 0.58), {
    font: `500 ${Math.round((isPortrait ? 20 : 23) * scale)}px "JetBrains Mono", monospace`,
    color: "#7dd3fc",
  });

  const ctaIn = springOut(remap(p, 0.46, 0.74));
  if (ctaIn > 0.01) {
    const bw = (isPortrait ? 560 : 520) * scale;
    const bh = 74 * scale;
    const bx = cx - bw / 2;
    const by = cy + 168 * scale + (1 - ctaIn) * 26 * scale;

    ctx.save();
    ctx.globalAlpha = clamp01(ctaIn * 1.3);
    roundRectPath(ctx, bx, by, bw, bh, 16 * scale);
    const btnGrad = ctx.createLinearGradient(bx, by, bx + bw, by);
    btnGrad.addColorStop(0, "#2563eb");
    btnGrad.addColorStop(1, "#0ea5e9");
    ctx.fillStyle = btnGrad;
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${Math.round(25 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("schiller-realschule-gmuend.de", cx, by + bh / 2);
    ctx.restore();
  }
}

// --- Sentence-Chunked Timed Subtitle Overlay (prevents tall multi-sentence blocks) ---

function splitTextIntoSubtitleChunks(text: string): string[] {
  const words = text.trim().split(/\s+/);
  const chunks: string[] = [];
  let current: string[] = [];
  for (const w of words) {
    current.push(w);
    const endsSentence = /[.!?–]$/.test(w);
    if ((current.length >= 13 && endsSentence) || current.length >= 16) {
      chunks.push(current.join(" "));
      current = [];
    }
  }
  if (current.length > 0) {
    if (chunks.length > 0 && current.length <= 4) {
      chunks[chunks.length - 1] += " " + current.join(" ");
    } else {
      chunks.push(current.join(" "));
    }
  }
  return chunks.length > 0 ? chunks : [text];
}

function drawSubtitleOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seg: TimelineSegment,
  timeSec: number
) {
  const isPortrait = h > w;
  const scale = isPortrait ? w / 1080 : w / 1920;

  const chunks = splitTextIntoSubtitleChunks(seg.scene.voiceText);
  const speakStart = seg.hasVoice ? seg.voiceStartSec : seg.startSec + 0.25;
  const speakEnd = seg.hasVoice ? Math.max(speakStart + 1, seg.voiceEndSec) : seg.endSec - 0.35;
  const totalSpeakDur = Math.max(0.5, speakEnd - speakStart);

  // Weight each chunk by character count so timing tracks natural speech
  const weights = chunks.map((c) => c.length + 6);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const rel = clamp01((timeSec - speakStart) / totalSpeakDur);

  let acc = 0;
  let activeChunk = chunks[0];
  let chunkRel = 0;
  for (let i = 0; i < chunks.length; i++) {
    const nextAcc = acc + weights[i] / totalWeight;
    if (rel <= nextAcc || i === chunks.length - 1) {
      activeChunk = chunks[i];
      chunkRel = clamp01((rel - acc) / Math.max(0.01, nextAcc - acc));
      break;
    }
    acc = nextAcc;
  }

  const alphaIn = remap(timeSec, seg.startSec + 0.12, seg.startSec + 0.38);
  const alphaOut = 1 - remap(timeSec, seg.endSec - 0.32, seg.endSec - 0.05);
  const chunkFade = Math.min(remap(chunkRel, 0, 0.08), 1 - remap(chunkRel, 0.94, 1));
  const alpha = clamp01(Math.min(alphaIn, alphaOut, chunkFade));
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  const fontSize = Math.round((isPortrait ? 26 : 24) * scale);
  ctx.font = `500 ${fontSize}px "DM Sans", sans-serif`;

  const maxW = w * 0.78;
  const words = activeChunk.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxW && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);

  const lineH = fontSize * 1.36;
  const boxH = lines.length * lineH + 22 * scale;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const boxW = widest + 48 * scale;
  const boxX = (w - boxW) / 2;
  const boxY = h - boxH - (isPortrait ? 58 : 28) * scale;

  roundRectPath(ctx, boxX, boxY, boxW, boxH, 12 * scale);
  ctx.fillStyle = "rgba(9, 14, 26, 0.84)";
  ctx.fill();
  ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = "#f8fafc";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, boxY + 11 * scale + (idx + 0.5) * lineH);
  });
  ctx.restore();
}

// --- Scene Dispatch ---

function drawSceneContent(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seg: TimelineSegment,
  p: number,
  t: number
) {
  switch (seg.scene.id) {
    case "intro":
      renderIntroScene(ctx, w, h, p, t);
      break;
    case "numbers":
      renderNumbersScene(ctx, w, h, p, t);
      break;
    case "schedule":
      renderScheduleScene(ctx, w, h, p);
      break;
    case "tracks":
      renderTracksScene(ctx, w, h, p);
      break;
    case "buildings":
      renderBuildingsScene(ctx, w, h, p);
      break;
    case "rooms":
      renderRoomsScene(ctx, w, h, p);
      break;
    case "nature_animals":
      renderNatureAnimalsScene(ctx, w, h, p, t);
      break;
    case "digital":
      renderDigitalScene(ctx, w, h, p, t);
      break;
    case "ags_sport":
      renderAgsSportScene(ctx, w, h, p, t);
      break;
    case "campus_trips":
      renderCampusTripsScene(ctx, w, h, p, t);
      break;
    case "support":
      renderSupportScene(ctx, w, h, p);
      break;
    case "best_summary":
      renderSixCardGrid(ctx, w, h, p, {
        kicker: "11 · DIE BESTEN SACHEN IM ÜBERBLICK",
        headline: "Was die Schiller-Realschule besonders stark macht.",
        accent: "#34d399",
        isPositive: true,
        items: [
          { tag: "Schulgröße", title: "Familiäre ~360 Lernende", desc: "Überschaubare 19 Klassen mit über 35 Lehrkräften – persönliche Nähe statt anonymer Großschule.", score: 0.92 },
          { tag: "Modernisierung", title: "Generalsanierung & Aufzug", desc: "Sanierte NaWi-Säle, neue Elektrik, Medientechnik, Holztafelbau-Aufstockung und Barrierefreiheit.", score: 0.9 },
          { tag: "Digitales Profil", title: "ComThink & 3D-Druck-AG", desc: "Pilotschule Digitale Schule BW mit Laptops, Tablets und praktischer 3D-Druck-Förderung.", score: 0.93 },
          { tag: "Natur & Tiere", title: "Kleintierhaltung & Biotop", desc: "Eigene Tierhaltung im Bio-Trakt (AG Strobel), Schulgarten-AG und 2021 erneuertes Osthof-Biotop.", score: 0.89 },
          { tag: "AGs & Gemeinschaft", title: "Schachschule, MTB & Bistro", desc: "Deutsche Schachschule Bronze, Bike/Kletter-AGs sowie das elterngetragene Schiller-Bistro.", score: 0.91 },
          { tag: "Durchlässigkeit", title: "Alle drei Abschlüsse", desc: "Hauptschule, Werkrealschule und Realschule unter einem Dach plus Fahrten nach England & Frankreich.", score: 0.94 },
        ],
      });
      break;
    case "worst_critiques":
      renderSixCardGrid(ctx, w, h, p, {
        kicker: "12 · DIE SCHLECHTESTEN SACHEN & KRITIK",
        headline: "Wo bauliche Grenzen, Enge und Kritikpunkte liegen.",
        accent: "#fb7185",
        isPositive: false,
        items: [
          { tag: "Bausubstanz", title: "Dreistöckiger Altbau-Kern", desc: "Trotz Sanierung bleiben historische Zuschnitte und knappe Raumreserven für weitere Expansion begrenzt.", score: 0.72 },
          { tag: "Campus-Aufteilung", title: "Getrenntes Ostgebäude", desc: "Das Ostgebäude liegt räumlich separat vom Haupttrakt – zusätzliche Wege zwischen den Schulstunden.", score: 0.65 },
          { tag: "Freifläche", title: "Geteilter Pausenhof West/Ost", desc: "Enge Innenstadtlage ohne große Grün- und Sportwiesen, wie sie Schulen in Außenbezirken bieten.", score: 0.68 },
          { tag: "Baujahre ab 2016", title: "Lange Sanierungsphase", desc: "Mehrjährige Umbauten parallel zum Schulbetrieb erforderten eng getaktete Ferien-Baustellen.", score: 0.58 },
          { tag: "Online-Bewertungen", title: "Gemischte anonyme Stimmen", desc: "Auf schulen.de kaum aggregierte Bewertungen (0,0); vereinzelt Kritik Ehemaliger zu Leistungsdruck im Netz.", score: 0.62 },
          { tag: "Schulpolitik", title: "Debatte um Werkrealschule", desc: "Landesweite Diskussionen rund um das Modell Werkrealschule verlangen aktiven Rückhalt vor Ort.", score: 0.55 },
        ],
      });
      break;
    case "finale":
      renderFinaleScene(ctx, w, h, p);
      break;
  }
}

export function renderCommercialFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  timeline: CommercialTimeline,
  options: RenderOptions
) {
  const t = Math.max(0, Math.min(timeline.totalDurationSec, timeSec));
  const segIndex = Math.max(
    0,
    timeline.segments.findIndex((s) => t >= s.startSec && t <= s.endSec)
  );
  const seg = timeline.segments[segIndex] ?? timeline.segments[timeline.segments.length - 1];
  const localTime = t - seg.startSec;
  const sceneProgress = clamp01(localTime / Math.max(0.01, seg.durationSec));

  const tintRgb =
    seg.scene.id === "worst_critiques"
      ? "244, 63, 94"
      : seg.scene.id === "best_summary" || seg.scene.id === "nature_animals"
      ? "16, 185, 129"
      : seg.scene.id === "campus_trips"
      ? "245, 158, 11"
      : "37, 99, 235";

  drawBackdrop(ctx, width, height, t, tintRgb);

  const transDur = 0.36;
  if (localTime < transDur && segIndex > 0) {
    const prevSeg = timeline.segments[segIndex - 1];
    const mix = easeInOutQuart(localTime / transDur);

    ctx.save();
    ctx.globalAlpha = 1 - mix;
    ctx.translate(width / 2, height / 2);
    ctx.scale(lerp(1, 1.04, mix), lerp(1, 1.04, mix));
    ctx.translate(-width / 2, -height / 2);
    drawSceneContent(ctx, width, height, prevSeg, 1, t);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = mix;
    ctx.translate(width / 2, height / 2);
    ctx.scale(lerp(0.96, 1, mix), lerp(0.96, 1, mix));
    ctx.translate(-width / 2, -height / 2);
    drawSceneContent(ctx, width, height, seg, sceneProgress, t);
    ctx.restore();
  } else {
    drawSceneContent(ctx, width, height, seg, sceneProgress, t);
  }

  if (options.showSubtitles) {
    drawSubtitleOverlay(ctx, width, height, seg, t);
  }
}
