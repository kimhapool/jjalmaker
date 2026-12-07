import { frames } from "./catalog.js";
export const byId = new Map(frames.map((f) => [f.id, f]));
export const templates = [
  { id: "burst", title: "터져서 없어짐 수고하세요", cuts: ["lead", "blast"] },
  ...frames
    .filter((f) => !["lead", "blast"].includes(f.id))
    .map((f) => ({ id: f.id, title: f.title, cuts: [f.id] })),
];
export const asset = (id, name) => "./assets/memes/" + id + "/" + name + ".png";
export function fresh(f) {
  return f.slots.map((s, i) => ({
    source: i,
    text: "",
    x: s.box[0] + s.box[2] / 2,
    y: s.box[1] + s.box[3] / 2,
    color: s.color,
    size: 100,
    angle: s.angle,
    font: "original",
    outline: false,
  }));
}
const cache = new Map();
function imageFile(url) {
  if (!cache.has(url)) {
    const img = new Image();
    img.src = url;
    cache.set(
      url,
      img
        .decode()
        .then(() => img)
        .catch((e) => {
          cache.delete(url);
          throw e;
        }),
    );
  }
  return cache.get(url);
}
export async function loadFrame(f) {
  const [base, ...inks] = await Promise.all([
    imageFile(asset(f.id, "blank")),
    ...f.slots.map((_, i) => imageFile(asset(f.id, "ink" + i))),
  ]);
  return { base, inks };
}
export function bounds(frame, layer) {
  const s = frame.slots[layer.source];
  const [, , w, h] = s?.box ?? [0, 0, 72, 18];
  return {
    x: layer.x,
    y: layer.y,
    w: (w * layer.size) / 100,
    h: (h * layer.size) / 100,
  };
}
function paintLayer(ctx, f, layer, images) {
  if (!layer.text.trim()) return;
  const s = f.slots[layer.source];
  const b = bounds(f, layer);
  const w = (b.w * f.w) / 100,
    h = (b.h * f.h) / 100;
  ctx.save();
  ctx.translate((b.x * f.w) / 100, (b.y * f.h) / 100);
  // The untouched original lettering reuses the exact source pixels, including its blur and shadows.
  if (
    s &&
    layer.text === s.text &&
    layer.font === "original" &&
    layer.color === s.color &&
    !layer.outline
  ) {
    ctx.rotate(((layer.angle - s.angle) * Math.PI) / 180);
    ctx.scale(layer.size / 100, layer.size / 100);
    ctx.drawImage(
      images.inks[layer.source],
      s.patch[0] - ((s.box[0] + s.box[2] / 2) * f.w) / 100,
      s.patch[1] - ((s.box[1] + s.box[3] / 2) * f.h) / 100,
    );
    ctx.restore();
    return;
  }
  ctx.rotate((layer.angle * Math.PI) / 180);
  const family = {
    heavy: "BlackHan",
    serif: "Batang, serif",
    sans: '"Malgun Gothic", sans-serif',
    original: '"Malgun Gothic", sans-serif',
  }[layer.font];
  ctx.font = (layer.font === "heavy" ? "" : "bold ") + "100px " + family;
  const lines = layer.text.split("\n");
  const lineHeight = h / lines.length;
  const reference = ctx.measureText(s?.text || "고양이 문구").width;
  const maxWidth = Math.max(
    1,
    ...lines.map((line) => ctx.measureText(line).width),
  );
  const sx = Math.min(w / maxWidth, w / Math.max(1, reference));
  ctx.fillStyle = layer.color;
  ctx.lineJoin = "round";
  ctx.textAlign = "center";
  if (layer.font === "original") {
    const scale = canvasScale(ctx);
    const softness =
      { lead: 0.0028, blast: 0.0044, yoi: 0.0036 }[f.id] ?? 0.0016;
    ctx.filter = "blur(" + Math.max(0.22, f.w * softness * scale) + "px)";
    if (["lead", "blast", "9", "26", "66", "71", "73", "74"].includes(f.id)) {
      ctx.shadowColor = "rgba(25,19,19,.42)";
      ctx.shadowBlur = f.w * 0.006 * scale;
      ctx.shadowOffsetY = f.w * 0.003 * scale;
    }
    const palettes = {
      12: ["#7ab845", "#df3344", "#79ae46"],
      14: ["#8ed8ed", "#e7eafb", "#58ce88"],
      13: ["#eff5db", "#78d4be", "#b8ee83"],
      26: ["#fff3ac", "#ffc933", "#ffe79a"],
    };
    if (s && layer.color === s.color && layer.source === 0 && palettes[f.id]) {
      const gradient = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      palettes[f.id].forEach((color, i) => gradient.addColorStop(i / 2, color));
      ctx.fillStyle = gradient;
    }
  }
  for (const [index, line] of lines.entries()) {
    if (!line) continue;
    const m = ctx.measureText(line),
      ascent = m.actualBoundingBoxAscent,
      descent = m.actualBoundingBoxDescent;
    const sy = (lineHeight * 0.89) / Math.max(ascent + descent, 70);
    ctx.save();
    ctx.translate(0, -h / 2 + lineHeight * (index + 0.5));
    ctx.scale(sx, sy);
    if (layer.outline) {
      ctx.strokeStyle = "#151515";
      ctx.lineWidth = 6;
      ctx.strokeText(line, 0, (ascent - descent) / 2);
    }
    ctx.fillText(line, 0, (ascent - descent) / 2);
    ctx.restore();
  }
  ctx.restore();
}
function canvasScale(ctx) {
  const m = ctx.getTransform();
  return Math.hypot(m.a, m.b);
}
export function paint(canvas, f, layers, images, scale = 1) {
  const w = f.w * scale,
    h = f.h * scale;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.drawImage(images.base, 0, 0);
  for (const layer of layers) paintLayer(ctx, f, layer, images);
}
export async function makeCanvas(f, layers, scale = 1) {
  const canvas = document.createElement("canvas");
  paint(canvas, f, layers, await loadFrame(f), scale);
  return canvas;
}
export async function pngBytes(canvas) {
  const blob = await new Promise((ok, fail) =>
    canvas.toBlob(
      (b) => (b ? ok(b) : fail(Error("PNG 변환 실패"))),
      "image/png",
    ),
  );
  return new Uint8Array(await blob.arrayBuffer());
}
