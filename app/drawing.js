import { profiles } from "./type-profiles.js";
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
    color: profiles[f.id][i].fill,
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
  const [base, original, ...inks] = await Promise.all([
    imageFile(asset(f.id, "blank")),
    imageFile(asset(f.id, "original")),
    ...f.slots.map((_, i) => imageFile(asset(f.id, "ink" + i))),
  ]);
  await Promise.all([
    document.fonts.load("100px BlackHan"),
    document.fonts.load("600 100px Studio", "편집"),
  ]);
  return { base, original, inks };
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
const faces = {
  studio400: "400 100px Studio",
  studio500: "500 100px Studio",
  studio600: "600 100px Studio",
  studio700: "700 100px Studio",
  studio800: "800 100px Studio",
  studio900: "900 100px Studio",
  bold: 'bold 100px "Malgun Gothic",sans-serif',
  malgun: '100px "Malgun Gothic",sans-serif',
  gulim: "100px Gulim,sans-serif",
  dotum: "100px Dotum,sans-serif",
  batang: "100px Batang,serif",
  heavy: "100px BlackHan,sans-serif",
};
const segmenter = new Intl.Segmenter("ko", { granularity: "grapheme" });
function wrap(ctx, para, width) {
  if (!para || ctx.measureText(para).width <= width) return [para];
  const result = [];
  let line = "";
  for (const { segment: g } of segmenter.segment(para)) {
    if (line && ctx.measureText(line + g).width > width) {
      const space = line.lastIndexOf(" ");
      if (space > line.length * 0.45) {
        result.push(line.slice(0, space));
        line = line.slice(space + 1);
      } else {
        result.push(line.trimEnd());
        line = "";
      }
    }
    if (line || g !== " ") line += g;
  }
  result.push(line);
  return result;
}
function layout(ctx, text, w, h, sx, sy, leading) {
  // Preserve the headline on one baseline for ordinary phrase substitutions.
  if (!text.includes("\n") && [...segmenter.segment(text)].length <= 12) {
    const m = ctx.measureText(text),
      width = Math.max(1, m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
    const span = Math.max(
      1,
      m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
    );
    if (width * sx <= w * 3.8) {
      const squeeze = Math.max(0.8, Math.min(1, w / (width * sx)));
      return {
        lines: [text],
        metrics: [m],
        top: m.actualBoundingBoxAscent,
        span,
        step: span,
        k: Math.min(1, w / (width * sx * squeeze), h / (span * sy)),
        squeeze,
      };
    }
  }
  const paras = text.split("\n"),
    sample = ctx.measureText("한Ag");
  const step =
    (sample.actualBoundingBoxAscent + sample.actualBoundingBoxDescent) *
    leading;
  function at(k) {
    const lines = paras.flatMap((p) => wrap(ctx, p, w / (sx * k)));
    const metrics = lines.map((t) => ctx.measureText(t));
    const top = Math.max(0, metrics[0].actualBoundingBoxAscent);
    const span = Math.max(
      1,
      top +
        Math.max(0, metrics.at(-1).actualBoundingBoxDescent) +
        (lines.length - 1) * step,
    );
    const max = Math.max(
      1,
      ...metrics.map((v) => v.actualBoundingBoxLeft + v.actualBoundingBoxRight),
    );
    return {
      lines,
      metrics,
      top,
      span,
      step,
      k,
      ok: max * sx * k <= w + 0.05 && span * sy * k <= h + 0.05,
    };
  }
  let best = at(1);
  if (best.ok) return best;
  let lo = 0.0001,
    hi = 1;
  best = at(lo);
  for (let i = 0; i < 11; i++) {
    const mid = (lo + hi) / 2;
    const v = at(mid);
    if (v.ok) {
      lo = mid;
      best = v;
    } else hi = mid;
  }
  return best;
}
const palettes = {
  12: ["#76b64b", "#78b84f", "#d92e47", "#dc2746", "#65aa43", "#70aa42"],
  13: ["#eff5df", "#98e0c8", "#69cc9c", "#d5e78f"],
  14: ["#a8d9ee", "#e6edee", "#92e7b7", "#47bf80"],
  15: ["#fff0c3", "#ffe679", "#f4bc49"],
  26: ["#fff9cc", "#ffce3b", "#ffd547"],
  yoi: ["#5ab335", "#73ba3a"],
};
function sourceFill(ctx, id, slot, layer, profile, m, line) {
  if (layer.color !== profile.fill && layer.color !== slot.color)
    return layer.color;
  const colors = palettes[id];
  if (colors && layer.source === 0) {
    const across = id === "12" || id === "14";
    const g = ctx.createLinearGradient(
      across ? -m.width / 2 : 0,
      -m.actualBoundingBoxAscent,
      across ? m.width / 2 : 0,
      m.actualBoundingBoxDescent,
    );
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    return g;
  }
  if ((id === "41" || id === "42") && /[!?！？]+$/.test(line)) {
    const suffix = line.match(/[!?！？]+$/)[0],
      w = Math.max(1, m.width);
    const at = Math.max(0, 1 - ctx.measureText(suffix).width / w),
      g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    g.addColorStop(0, "#faf8ed");
    g.addColorStop(at, "#faf8ed");
    g.addColorStop(at, "#ed422f");
    g.addColorStop(1, "#ed422f");
    return g;
  }
  return profile.fill;
}
// Some memes arrange individual characters at different heights and sizes.
function paintRuns(ctx, line, id, layer, slot, profile) {
  const chars = [...segmenter.segment(line)].map((g) => g.segment);
  const base = ctx.measureText(line);
  let x = -base.width / 2;
  const sourceInk = layer.color === slot.color || layer.color === profile.fill;
  chars.forEach((ch, i) => {
    const width = ctx.measureText(ch).width,
      t = i / Math.max(1, chars.length - 1);
    const lift = id === "14" ? (t < 0.6 ? -0.12 : 0.22) : 0;
    const factor =
      id === "12"
        ? i === Math.min(1, chars.length - 1)
          ? 1
          : 0.65
        : id === "13"
          ? 1 - 0.34 * t
          : 0.77;
    ctx.save();
    ctx.translate(
      x + width / 2,
      base.actualBoundingBoxAscent * (lift - (1 - factor) * 0.48),
    );
    ctx.scale(1, factor);
    if (sourceInk) {
      const inks =
        id === "12"
          ? ["#78b24a", "#db3049", "#78ad47"]
          : id === "13"
            ? ["#e8f6df", "#99d6bd", "#63c99a"]
            : ["#abddf4", "#e4efed", "#60c992"];
      ctx.fillStyle =
        inks[
          id === "12"
            ? i === 1
              ? 1
              : i
                ? 2
                : 0
            : Math.min(2, Math.floor(t * 3))
        ];
    }
    if (layer.outline) {
      ctx.strokeStyle = "#151415";
      ctx.lineWidth = 6;
      ctx.strokeText(ch, 0, 0);
    }
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    x += width;
  });
}
function paintLayer(ctx, f, layer) {
  if (!layer.text.trim()) return;
  const s = f.slots[layer.source],
    profile = s ? profiles[f.id][layer.source] : null,
    scale = layer.size / 100;
  const original = Boolean(s && layer.font === "original"),
    align = layer.align ?? "center",
    tracking = layer.tracking ?? 0,
    leading = (layer.leading ?? 110) / 100;
  const b = bounds(f, layer);
  let w = (b.w * f.w) / 100,
    h = (b.h * f.h) / 100;
  const face = original
    ? profile.face
    : ({ sans: "malgun", serif: "batang", heavy: "heavy" }[layer.font] ??
      "bold");
  ctx.save();
  ctx.translate((layer.x * f.w) / 100, (layer.y * f.h) / 100);
  ctx.rotate((layer.angle * Math.PI) / 180);
  if (original) {
    const [x, y, ww, hh] = profile.fit;
    ctx.translate(x * scale, y * scale);
    w = ww * scale;
    h = hh * scale;
  }
  ctx.font = faces[face];
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  const ref = ctx.measureText(s?.text || "고양이 문구");
  const sx =
      w / Math.max(1, ref.actualBoundingBoxLeft + ref.actualBoundingBoxRight),
    sy =
      h /
      Math.max(1, ref.actualBoundingBoxAscent + ref.actualBoundingBoxDescent);
  ctx.letterSpacing = tracking + "px";
  const plan = layout(ctx, layer.text, w, h, sx, sy, leading);
  const device = Math.hypot(ctx.getTransform().a, ctx.getTransform().b) * scale;
  if (original) {
    const [blur, edge, shadowX, shadowY] = profile.fx;
    ctx.filter = "blur(" + Math.max(0.1, blur * device) + "px)";
    ctx.shadowOffsetX = shadowX * device;
    ctx.shadowOffsetY = shadowY * device;
    ctx.shadowBlur = edge * device;
    ctx.shadowColor = "rgba(24,16,20,.55)";
  }
  ctx.scale(sx * plan.k * (plan.squeeze ?? 1), sy * plan.k);
  const available = w / (sx * plan.k * (plan.squeeze ?? 1));
  plan.lines.forEach((line, i) => {
    if (!line) return;
    const m = plan.metrics[i];
    const pos =
      align === "left"
        ? -available / 2 + m.actualBoundingBoxLeft
        : align === "right"
          ? available / 2 - m.actualBoundingBoxRight
          : (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2;
    ctx.save();
    ctx.translate(pos, -plan.span / 2 + plan.top + i * plan.step);
    ctx.fillStyle = original
      ? sourceFill(ctx, f.id, s, layer, profile, m, line)
      : layer.color;
    if (original && !layer.source && ["12", "13", "14"].includes(f.id)) {
      paintRuns(ctx, line, f.id, layer, s, profile);
      ctx.restore();
      return;
    }
    if (layer.outline) {
      ctx.strokeStyle = "#151415";
      ctx.lineWidth = 6;
      ctx.strokeText(line, 0, 0);
    }
    ctx.fillText(line, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

// Composite registered patches at native resolution first. Scaling each mask separately
// would introduce seams, and a patch's background must never cover a moved caption.
const backgroundCache = new WeakMap();
function isRegistered(f, layer) {
  const s = f.slots[layer.source];
  return (
    s &&
    layer.font === "original" &&
    layer.text === s.text &&
    [s.color, profiles[f.id][layer.source].fill].includes(layer.color) &&
    layer.x === s.box[0] + s.box[2] / 2 &&
    layer.y === s.box[1] + s.box[3] / 2 &&
    layer.angle === s.angle &&
    layer.size === 100 &&
    !layer.outline &&
    (!layer.align || layer.align === "center") &&
    !layer.tracking &&
    (layer.leading ?? 110) === 110
  );
}
function background(f, images, indices) {
  if (!indices.length) return images.base;
  if (
    indices.length === f.slots.length &&
    new Set(indices).size === f.slots.length
  )
    return images.original;
  const key = indices.join(",");
  const cached = backgroundCache.get(images.base);
  if (cached?.key === key) return cached.canvas;
  const canvas = document.createElement("canvas");
  canvas.width = f.w;
  canvas.height = f.h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(images.base, 0, 0);
  for (const i of indices) ctx.drawImage(images.inks[i], ...f.slots[i].patch);
  backgroundCache.set(images.base, { key, canvas });
  return canvas;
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
  const indices = [],
    editable = [];
  for (const layer of layers) {
    if (isRegistered(f, layer)) indices.push(layer.source);
    else if (layer.text.trim()) editable.push(layer);
  }
  ctx.drawImage(background(f, images, indices), 0, 0);
  for (const layer of editable) paintLayer(ctx, f, layer);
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
