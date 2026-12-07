import {
  byId,
  templates,
  asset,
  fresh,
  bounds,
  loadFrame,
  paint,
  makeCanvas,
  pngBytes,
} from "./drawing.js";
import { icons } from "./icons.js";
const $ = (id) => document.getElementById(id);
const dataKey = "jjalmaker.workspace.v1";
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const make = (tag, cls, txt) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt !== undefined) e.textContent = txt;
  return e;
};
function initial() {
  return { project: "burst", active: { burst: 1 }, drafts: {} };
}
function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(dataKey));
    if (!saved || !templates.some((t) => t.id === saved.project))
      return initial();
    const out = initial();
    out.project = saved.project;
    for (const t of templates)
      out.active[t.id] = clamp(
        Math.trunc(Number(saved.active?.[t.id])) || 0,
        0,
        t.cuts.length - 1,
      );
    for (const [id, items] of Object.entries(saved.drafts ?? {})) {
      const frame = byId.get(id);
      if (!frame || !Array.isArray(items)) continue;
      out.drafts[id] = items
        .slice(0, 24)
        .filter(
          (a) =>
            a &&
            typeof a.text === "string" &&
            (a.source === -1 ||
              (Number.isInteger(a.source) && frame.slots[a.source])) &&
            [a.x, a.y, a.size, a.angle].every(Number.isFinite) &&
            /^#[a-f0-9]{6}$/i.test(a.color) &&
            ["original", "heavy", "sans", "serif"].includes(a.font),
        )
        .map((a) => ({
          ...a,
          align: ["left", "center", "right"].includes(a.align)
            ? a.align
            : "center",
          tracking: clamp(Number(a.tracking) || 0, -8, 25),
          leading: clamp(Number(a.leading) || 110, 80, 170),
          text: a.text.slice(0, 300),
          size: clamp(a.size, 35, 220),
          angle: clamp(a.angle, -90, 90),
          x: clamp(a.x, 0, 100),
          y: clamp(a.y, 0, 100),
        }));
    }
    return out;
  } catch {
    return initial();
  }
}
let state = restore(),
  selected = 0,
  compareOriginal = false,
  showGuide = false,
  frameAssets = null,
  loadSerial = 0,
  previewTimer = null,
  previewStart = 0,
  toastTimer;
const past = [],
  future = [];
const project = () => templates.find((t) => t.id === state.project);
const cutIndex = () => state.active[state.project] ?? 0;
const frame = () => byId.get(project().cuts[cutIndex()]);
const layers = (f = frame()) =>
  state.drafts[f.id] ?? (state.drafts[f.id] = fresh(f));
const current = () => layers()[selected];
function notify(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2400);
}
function persist() {
  try {
    localStorage.setItem(dataKey, JSON.stringify(state));
  } catch {
    notify("기기에 편집 내용을 저장할 수 없습니다.");
  }
}
function syncHistory() {
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
}
function snapshot() {
  const field = document.activeElement?.closest("#fields textarea");
  return {
    json: JSON.stringify(state),
    selected,
    selection: field
      ? [field.selectionStart, field.selectionEnd, field.selectionDirection]
      : null,
  };
}
function checkpoint(entry = snapshot()) {
  compareOriginal = false;
  if (past.at(-1)?.json === entry.json) past.pop();
  past.push(entry);
  if (past.length > 75) past.shift();
  future.length = 0;
  syncHistory();
}
function history(from, to) {
  if (!from.length) return;
  stopPreview();
  const wasTyping = document.activeElement.matches("#fields textarea");
  to.push(snapshot());
  const entry = from.pop();
  state = JSON.parse(entry.json);
  selected = entry.selected;
  persist();
  refresh();
  if (wasTyping) {
    const box = $("fields").querySelectorAll("textarea")[selected];
    if (box) {
      box.focus();
      if (entry.selection) box.setSelectionRange(...entry.selection);
    }
  }
  syncHistory();
}
function gallery() {
  const term = $("search").value.trim().replaceAll(" ", "").toLowerCase();
  const list = templates.filter((t) =>
    [t.title, ...t.cuts.flatMap((id) => byId.get(id).slots.map((s) => s.text))]
      .join(" ")
      .replaceAll(" ", "")
      .toLowerCase()
      .includes(term),
  );
  $("count").textContent = String(list.length);
  $("gallery").replaceChildren();
  for (const t of list) {
    const b = make("button", "card");
    b.type = "button";
    b.dataset.template = t.id;
    b.title = t.title;
    b.setAttribute("aria-pressed", t.id === state.project);
    const img = make("img");
    img.src = asset(t.cuts.at(-1), "original");
    img.alt = "";
    img.loading = "lazy";
    b.append(img, make("span", "name", t.title));
    b.onclick = () => {
      const keyboardFocus = b.matches(":focus-visible");
      stopPreview();
      state.project = t.id;
      selected = 0;
      persist();
      refresh();
      if (keyboardFocus)
        $("gallery")
          .querySelector('[aria-pressed="true"]')
          ?.focus({ preventScroll: true });
    };
    $("gallery").append(b);
  }
  if (!list.length)
    $("gallery").append(make("p", "empty", "검색 결과가 없습니다."));
}
function drawThumb(canvas, image) {
  if (!canvas) return;
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
}
function draw() {
  if (!frameAssets || frameAssets.id !== frame().id) return;
  paint($("art"), frame(), layers(), frameAssets);
  drawThumb($("cuts").querySelector('[aria-pressed="true"] canvas'), $("art"));
  if (compareOriginal)
    $("art").getContext("2d").drawImage(frameAssets.original, 0, 0);
  $("compareOrig").setAttribute("aria-pressed", compareOriginal);
  $("compareEdit").setAttribute("aria-pressed", !compareOriginal);
  const guide = $("guide"),
    a = current();
  guide.hidden = compareOriginal || !a || !showGuide || previewTimer !== null;
  if (!guide.hidden) {
    const b = bounds(frame(), a);
    Object.assign(guide.style, {
      left: b.x + "%",
      top: b.y + "%",
      width: b.w + "%",
      height: b.h + "%",
      transform: "translate(-50%,-50%) rotate(" + a.angle + "deg)",
    });
  }
  $("guideBtn").setAttribute("aria-pressed", showGuide);
}
$("compareOrig").onclick = () => {
  stopPreview();
  compareOriginal = true;
  draw();
};
$("compareEdit").onclick = () => {
  compareOriginal = false;
  draw();
};
async function loadArt() {
  const f = frame(),
    seq = ++loadSerial;
  try {
    const images = await loadFrame(f);
    if (seq !== loadSerial) return;
    frameAssets = { id: f.id, ...images };
    $("sheet").style.setProperty("--ratio", f.w / f.h);
    $("dimensions").textContent = f.w + " × " + f.h + " px";
    draw();
  } catch {
    notify("템플릿 그림을 열 수 없습니다.");
  }
}
function syncFormat() {
  const a = current();
  for (const el of document.querySelectorAll(
    ".format input,.format select,#remove",
  ))
    el.disabled = !a;
  if (!a) return;
  $("font").value = a.font;
  $("color").value = a.color;
  $("hex").textContent = a.color.toUpperCase();
  $("size").value = a.size;
  $("sizeValue").value = a.size + "%";
  $("angle").value = a.angle;
  $("angleValue").value = a.angle + "°";
  $("outline").checked = a.outline;
  $("align").value = a.align ?? "center";
  for (const [id, unit, fallback] of [
    ["tracking", "%", 0],
    ["leading", "%", 110],
  ]) {
    $(id).value = a[id] ?? fallback;
    $(id + "Value").value = $(id).value + unit;
  }
  for (const [i, e] of [...$("fields").children].entries())
    e.classList.toggle("selected", i === selected);
}
function fields() {
  $("fields").replaceChildren();
  selected = clamp(selected, 0, Math.max(0, layers().length - 1));
  for (const [i, a] of layers().entries()) {
    const label = make("label", "field");
    const name =
      a.source < 0
        ? "추가 문구"
        : frame().id === "lead"
          ? ["제목", "말풍선", "화살표"][a.source]
          : "문구 " + (i + 1);
    const input = make("textarea");
    input.rows = 1;
    input.maxLength = 300;
    input.value = a.text;
    input.placeholder = frame().slots[a.source]?.text || "새 문구 입력";
    input.spellcheck = false;
    input.onfocus = () => {
      selected = i;
      compareOriginal = false;
      showGuide = true;
      syncFormat();
      draw();
    };
    let composing = false;
    input.oncompositionstart = () => {
      checkpoint();
      composing = true;
    };
    input.oncompositionend = () => {
      composing = false;
    };
    input.onbeforeinput = () => {
      if (!composing) checkpoint();
    };
    input.oninput = () => {
      a.text = input.value;
      persist();
      draw();
    };
    label.append(make("span", "", name), input);
    $("fields").append(label);
  }
  $("add").disabled = layers().length >= 24;
  syncFormat();
}
function cutbar() {
  $("cuts").replaceChildren();
  document.querySelector(".sequence").hidden = project().cuts.length === 1;
  project().cuts.forEach((id, i) => {
    const b = make("button", "cut");
    b.setAttribute("aria-pressed", i === cutIndex());
    const img = make("canvas");
    const f = byId.get(id);
    img.width = 50;
    img.height = Math.round((50 * f.h) / f.w);
    img.setAttribute("aria-hidden", "true");
    loadFrame(f)
      .then((images) => {
        if (!img.isConnected) return;
        const full = document.createElement("canvas");
        paint(full, f, layers(f), images);
        drawThumb(img, full);
      })
      .catch(() => notify("컷 미리보기를 불러오지 못했습니다."));
    b.append(
      img,
      make(
        "span",
        "",
        project().cuts.length > 1
          ? i === 0
            ? "도입 컷"
            : "반전 컷"
          : "단일 컷",
      ),
    );
    b.onclick = () => {
      const keyboardFocus = b.matches(":focus-visible");
      stopPreview();
      const focus = b.matches(":focus-visible");
      selectCut(i);
      if (focus) $("cuts").children[i]?.focus();
    };
    $("cuts").append(b);
  });
  $("play").hidden = project().cuts.length === 1;
  $("play").style.display = project().cuts.length === 1 ? "none" : "";
}
function selectCut(i) {
  compareOriginal = false;
  state.active[state.project] = i;
  selected = 0;
  fields();
  cutbar();
  loadArt();
  if (previewTimer === null) persist();
}
function refresh() {
  compareOriginal = false;
  gallery();
  $("projectTitle").textContent = project().title;
  cutbar();
  fields();
  loadArt();
  syncHistory();
}
function stopPreview() {
  if (previewTimer === null) return;
  clearInterval(previewTimer);
  previewTimer = null;
  $("play").lastElementChild.textContent = "미리보기";
  $("play").firstElementChild.dataset.icon = "play";
  icons($("play"));
  document.querySelector(".inspectscroll").inert = false;
  $("original").disabled = false;
  selectCut(previewStart);
}
$("play").onclick = () => {
  if (previewTimer !== null) {
    stopPreview();
    return;
  }
  previewStart = cutIndex();
  $("play").lastElementChild.textContent = "정지";
  $("play").firstElementChild.dataset.icon = "stop";
  icons($("play"));
  document.querySelector(".inspectscroll").inert = true;
  $("original").disabled = true;
  previewTimer = setInterval(
    () => selectCut((cutIndex() + 1) % project().cuts.length),
    Number($("speed").value),
  );
  selectCut(0);
};
$("search").oninput = gallery;
$("undo").onclick = () => history(past, future);
$("redo").onclick = () => history(future, past);
$("original").onclick = () => {
  checkpoint();
  state.drafts[frame().id] = fresh(frame()).map((a) => ({
    ...a,
    text: frame().slots[a.source].text,
  }));
  selected = 0;
  fields();
  draw();
  persist();
};
$("add").onclick = () => {
  checkpoint();
  layers().push({
    source: -1,
    text: "",
    x: 50,
    y: 50,
    size: 100,
    color: "#ffffff",
    angle: 0,
    font: "heavy",
    outline: true,
  });
  selected = layers().length - 1;
  fields();
  $("fields").lastElementChild.querySelector("textarea").focus();
  draw();
  persist();
};
$("remove").onclick = () => {
  if (!current()) return;
  checkpoint();
  layers().splice(selected, 1);
  fields();
  draw();
  persist();
};
for (const id of [
  "font",
  "color",
  "size",
  "angle",
  "outline",
  "align",
  "tracking",
  "leading",
]) {
  const e = $(id);
  let before = null;
  const begin = () => {
    before = snapshot();
  };
  e.onpointerdown = begin;
  e.onkeydown = begin;
  e.onfocus = begin;
  e.oninput = () => {
    if (!current()) return;
    if (before) {
      checkpoint(before);
      before = null;
      syncHistory();
    }
    compareOriginal = false;
    current()[id] =
      id === "outline"
        ? e.checked
        : ["size", "angle", "tracking", "leading"].includes(id)
          ? Number(e.value)
          : e.value;
    syncFormat();
    draw();
    persist();
  };
  e.onchange = () => {
    before = snapshot();
  };
}
$("guideBtn").onclick = () => {
  showGuide = !showGuide;
  draw();
};
let drag = null;
$("art").onpointerdown = (e) => {
  if (previewTimer !== null || compareOriginal) return;
  const rect = $("art").getBoundingClientRect(),
    x = ((e.clientX - rect.left) * 100) / rect.width,
    y = ((e.clientY - rect.top) * 100) / rect.height;
  const i = layers().findLastIndex((a) => {
    const b = bounds(frame(), a),
      rad = (-a.angle * Math.PI) / 180,
      dx = ((x - b.x) * rect.width) / 100,
      dy = ((y - b.y) * rect.height) / 100;
    return (
      Math.abs(dx * Math.cos(rad) - dy * Math.sin(rad)) <=
        (b.w * rect.width) / 200 &&
      Math.abs(dx * Math.sin(rad) + dy * Math.cos(rad)) <=
        (b.h * rect.height) / 200
    );
  });
  if (i < 0) return;
  selected = i;
  showGuide = true;
  syncFormat();
  draw();
  drag = {
    rect,
    x: e.clientX,
    y: e.clientY,
    startX: current().x,
    startY: current().y,
    changed: false,
  };
  $("art").setPointerCapture(e.pointerId);
};
$("art").onpointermove = (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (!drag.changed && Math.hypot(dx, dy) < 2) return;
  if (!drag.changed) {
    checkpoint();
    drag.changed = true;
  }
  current().x = clamp(drag.startX + (100 * dx) / drag.rect.width, 0, 100);
  current().y = clamp(drag.startY + (100 * dy) / drag.rect.height, 0, 100);
  draw();
};
$("art").onlostpointercapture = () => {
  if (drag?.changed) persist();
  drag = null;
};
$("art").onkeydown = (e) => {
  const delta = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }[e.key];
  if (compareOriginal || !delta || !current() || previewTimer !== null) return;
  e.preventDefault();
  checkpoint();
  const step = e.shiftKey ? 5 : 0.5;
  current().x = clamp(current().x + delta[0] * step, 0, 100);
  current().y = clamp(current().y + delta[1] * step, 0, 100);
  showGuide = true;
  draw();
  persist();
};
function busy(on) {
  for (const id of ["save", "export", "copy"]) $(id).disabled = on;
}
$("copy").onclick = async () => {
  stopPreview();
  busy(true);
  try {
    await window.studio.copy(
      await pngBytes(await makeCanvas(frame(), layers())),
    );
    notify("이미지를 클립보드에 복사했습니다.");
  } catch {
    notify("이미지를 복사할 수 없습니다.");
  } finally {
    busy(false);
  }
};
function exportInfo() {
  const f = frame(),
    s = Number($("scale").value),
    kind = $("kind").value;
  $("speedRow").hidden = kind !== "gif";
  $("exportInfo").textContent =
    s * f.w +
    " × " +
    s * f.h * (kind === "strip" ? project().cuts.length : 1) +
    " px · " +
    (kind === "gif" ? "GIF" : "PNG");
}
$("export").onclick = () => {
  stopPreview();
  $("kind").replaceChildren();
  for (const [value, label] of [
    ["png", "PNG · 현재 컷"],
    ...(project().cuts.length > 1
      ? [
          ["strip", "PNG · 두 컷 세로로 이어붙이기"],
          ["gif", "GIF · 두 컷 반복"],
        ]
      : []),
  ]) {
    const o = make("option", "", label);
    o.value = value;
    $("kind").append(o);
  }
  exportInfo();
  $("exportDialog").showModal();
};
$("kind").onchange = exportInfo;
$("scale").onchange = exportInfo;
async function gifBytes(canvases) {
  const frames = canvases.map((c) => ({
    w: c.width,
    h: c.height,
    pixels: c.getContext("2d").getImageData(0, 0, c.width, c.height).data,
  }));
  const worker = new Worker("./gif-worker.js", { type: "module" });
  try {
    return await new Promise((ok, fail) => {
      worker.onmessage = (e) =>
        e.data.error ? fail(Error(e.data.error)) : ok(e.data.bytes);
      worker.onerror = (e) => fail(Error(e.message));
      worker.postMessage(
        { frames, delay: Number($("speed").value) },
        frames.map((f) => f.pixels.buffer),
      );
    });
  } finally {
    worker.terminate();
  }
}
$("save").onclick = async () => {
  busy(true);
  $("save").lastChild.textContent = " 저장 중…";
  try {
    const kind = $("kind").value,
      scale = Number($("scale").value),
      ids = kind === "png" ? [frame().id] : project().cuts;
    const canvases = await Promise.all(
      ids.map((id) => makeCanvas(byId.get(id), layers(byId.get(id)), scale)),
    );
    let bytes;
    if (kind === "gif") bytes = await gifBytes(canvases);
    else if (kind === "strip") {
      const strip = make("canvas");
      strip.width = canvases[0].width;
      strip.height = canvases.reduce((a, c) => a + c.height, 0);
      let y = 0;
      for (const c of canvases) {
        strip.getContext("2d").drawImage(c, 0, y);
        y += c.height;
      }
      bytes = await pngBytes(strip);
    } else bytes = await pngBytes(canvases[0]);
    const name =
      project().title +
      (kind === "png" && project().cuts.length > 1
        ? " " + (cutIndex() + 1) + "컷"
        : "");
    if (await window.studio.save(bytes, kind === "gif" ? "gif" : "png", name)) {
      $("exportDialog").close();
      notify("짤을 저장했습니다.");
    }
  } catch (e) {
    notify("저장 실패 · " + e.message);
  } finally {
    busy(false);
    $("save").lastChild.textContent = "파일로 저장";
  }
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && previewTimer !== null) stopPreview();
  if ($("exportDialog").open || !e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === "s") {
    e.preventDefault();
    $("export").click();
  }
  if (k === "z" || k === "y") {
    if (e.target === $("search") || e.isComposing) return;
    e.preventDefault();
    (k === "y" || e.shiftKey ? $("redo") : $("undo")).click();
  }
});
icons();
refresh();
document.fonts.load("100px BlackHan").then(draw);
