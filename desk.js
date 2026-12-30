const el = (id) => document.getElementById(id);
const plan = engine(kernel);
const number = (id) => el(id).valueAsNumber;
const image = ({ width, height, data }) => {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  c.getContext("2d").putImageData(
    new ImageData(new Uint8ClampedArray(data), width, height),
    0,
    0,
  );
  return c;
};
let sheet,
  layout,
  source,
  atlas,
  index = 0,
  playing = false,
  started = 0,
  pending = null;
function problem(message = "") {
  el("notice").textContent = message;
  el("notice").hidden = !message;
}
function play(yes) {
  playing = yes;
  el("play").textContent = yes ? "Ⅱ Pause" : "▶ Play";
  if (yes) started = performance.now() - layout.frames[index].start;
}
function grid() {
  return {
    columns: number("columns"),
    rows: number("rows"),
    threshold: number("threshold"),
    padding: number("padding"),
  };
}
function install(input, cfg, name, selection = 0) {
  const next = plan(input, cfg);
  const nextSource = image(input),
    nextAtlas = image(pack(input, next));
  play(false);
  sheet = input;
  layout = next;
  source = nextSource;
  atlas = nextAtlas;
  index = selection;
  problem();
  if (name) el("name").textContent = name;
  for (const id of ["columns", "rows", "threshold", "padding"])
    el(id).value = layout[id];
  const [, , w, h] = layout.frames[0].rect;
  const xs = layout.frames.map((r) => r.contact[0]),
    ys = layout.frames.map((r) => r.contact[1]);
  const range = (a) => Math.max(...a) - Math.min(...a);
  el("drift").textContent = "Drift " + range(xs) + " × " + range(ys) + " px";
  el("dims").textContent = w + " × " + h + " px / cell";
  el("duration").textContent = layout.duration + " ms loop";
  const track = el("track");
  track.replaceChildren();
  layout.frames.forEach((frame, i) => {
    const btn = document.createElement("button");
    btn.className = "thumb";
    btn.textContent = tag(i);
    btn.setAttribute(
      "aria-label",
      "Frame " + (i + 1) + (frame.event ? " · " + frame.event : ""),
    );
    const thumb = document.createElement("canvas");
    thumb.width = w;
    thumb.height = h;
    thumb.getContext("2d").drawImage(atlas, ...frame.rect, 0, 0, w, h);
    const ms = document.createElement("span");
    ms.textContent = frame.ms + " ms";
    btn.append(thumb, ms);
    if (frame.event) {
      const diamond = document.createElement("em");
      diamond.title = frame.event;
      btn.append(diamond);
    }
    btn.onclick = () => go(i);
    track.append(btn);
  });
  draw();
}
function tag(n) {
  return String(n + 1).padStart(2, "0");
}
function go(i) {
  play(false);
  index = (i + layout.frames.length) % layout.frames.length;
  draw();
}
function draw() {
  const r = layout.frames[index];
  const fields = ["ms", "dx", "dy", "event"];
  for (const key of fields) el(key).value = r[key];
  el("current").textContent = "FRAME " + tag(index);
  el("info").textContent =
    r.parts +
    " islands · " +
    r.visible +
    " visible px\nMain body " +
    Math.round((r.area / r.foreground) * 100) +
    "% of mask";
  el("counter").textContent =
    tag(index) + " / " + tag(layout.frames.length - 1);
  el("origin").textContent = "Contact " + r.contact.join(", ");
  el("anchor").textContent =
    "Pivot " + layout.pivot.join(", ") + " · shift " + r.shift.join(", ");
  Array.from(el("track").children).forEach((b, i) =>
    b.setAttribute("aria-pressed", String(i === index)),
  );
  paint();
}
function paint() {
  const r = layout.frames[index],
    frames = layout.frames;
  const mean = (k) =>
    Math.round(frames.reduce((n, f) => n + f.contact[k], 0) / frames.length);
  const origin = [mean(0), mean(1)];
  const [, , sw, sh] = r.source,
    [, , aw, ah] = r.rect;
  const l = Math.max(origin[0], layout.pivot[0]),
    t = Math.max(origin[1], layout.pivot[1]);
  const b = Math.max(sh - origin[1], ah - layout.pivot[1]),
    right = Math.max(sw - origin[0], aw - layout.pivot[0]);
  const scale = Math.min(552 / (2 * Math.max(l, right)), 224 / (t + b));
  const floor = 35 + t * scale;
  for (const aligned of [false, true]) {
    const view = el(aligned ? "fixed" : "raw"),
      ctx = view.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#1b2026";
    ctx.fillRect(0, 0, 620, 290);
    ctx.fillStyle = "#373d43";
    for (let x = 10; x < 620; x += 15)
      for (let y = 0; y < 290; y += 15) ctx.fillRect(x, y, 1.6, 1.6);
    const anchor = aligned ? layout.pivot : origin;
    const [, , w, h] = aligned ? r.rect : r.source;
    const x = 310 - anchor[0] * scale,
      y = floor - anchor[1] * scale;
    const c = aligned ? "#d1ff75" : "#ff966f";
    if (el("guides").checked) {
      ctx.fillStyle = c + "80";
      ctx.fillRect(310, 20, 1, 250);
      ctx.fillRect(30, Math.round(floor), 560, 1);
    }
    ctx.drawImage(
      aligned ? atlas : source,
      ...(aligned ? r.rect : r.source),
      x,
      y,
      w * scale,
      h * scale,
    );
    if (el("guides").checked) {
      const px = Math.round(
        x + (r.contact[0] + (aligned ? r.shift[0] : 0)) * scale,
      );
      const py = Math.round(
        y + (r.contact[1] + (aligned ? r.shift[1] : 0)) * scale,
      );
      ctx.fillStyle = c;
      ctx.fillRect(px - 5, py - 1, 11, 3);
      ctx.fillRect(px - 1, py - 5, 3, 11);
    }
  }
}
function tick(now) {
  if (playing) {
    const time = Math.max(0, now - started) % layout.duration;
    const next = layout.frames.findIndex((f) => time < f.start + f.ms);
    if (index !== next) {
      index = next;
      draw();
    }
  }
  requestAnimationFrame(tick);
}
function download(name, blob) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function json(name, value) {
  download(
    name,
    new Blob([JSON.stringify(value, null, 2) + "\n"], {
      type: "application/json",
    }),
  );
}
function guard(fn) {
  return async () => {
    try {
      await fn();
    } catch (e) {
      play(false);
      problem(e.message + ". Keeping the last valid sheet.");
    }
  };
}
function reset() {
  pending = null;
  install(demo(), example, "Field bot / Demo", 4);
}
el("reset").onclick = reset;
el("play").onclick = () => play(!playing);
el("prev").onclick = () => go(index - 1);
el("next").onclick = () => go(index + 1);
el("guides").onchange = paint;
for (const key of ["ms", "dx", "dy", "event"])
  el(key).onfocus = () => play(false);
el("save").onclick = guard(() => {
  if (pending) throw Error("Choose a compatible grid for the new image first");
  const cfg = recipe(layout);
  cfg.frames[index] = {
    ms: number("ms"),
    dx: number("dx"),
    dy: number("dy"),
    event: el("event").value,
  };
  install(sheet, cfg, null, index);
});
el("apply").onclick = guard(() => {
  const cfg = grid();
  if (!pending && cfg.columns === layout.columns && cfg.rows === layout.rows)
    cfg.frames = recipe(layout).frames;
  install(pending?.input ?? sheet, cfg, pending?.name);
  pending = null;
});
el("open").onclick = () => el("file").click();
el("file").onchange = guard(async () => {
  const f = el("file").files[0];
  el("file").value = "";
  if (!f) return;
  pending = null;
  if (f.size > 33554432) throw Error("Use a PNG under 32 MiB");
  const bytes = new DataView(await f.slice(0, 24).arrayBuffer());
  if (
    bytes.byteLength < 24 ||
    bytes.getUint32(0) !== 0x89504e47 ||
    bytes.getUint32(4) !== 0x0d0a1a0a
  )
    throw Error("Expected PNG");
  const w = bytes.getUint32(16),
    h = bytes.getUint32(20);
  if (!w || !h || w > 8192 || h > 8192 || w * h > 8388608)
    throw Error("Sheet dimensions out of range");
  const bitmap = await createImageBitmap(f);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const input = ctx.getImageData(0, 0, w, h);
  pending = { input, name: f.name };
  try {
    install(input, grid(), f.name);
    pending = null;
  } catch (e) {
    throw Error(
      f.name + " pending. Adjust the grid or load its recipe. " + e.message,
    );
  }
});
el("load").onclick = () => el("json").click();
el("json").onchange = guard(async () => {
  const f = el("json").files[0];
  el("json").value = "";
  if (!f) return;
  if (f.size > 65536) throw Error("Recipe too large");
  install(pending?.input ?? sheet, JSON.parse(await f.text()), pending?.name);
  pending = null;
});
el("recipe").onclick = () => json("recipe.json", recipe(layout));
el("meta").onclick = () => json("atlas.json", layout);
el("png").onclick = () =>
  atlas.toBlob((blob) =>
    blob ? download("atlas.png", blob) : problem("Could not encode PNG"),
  );
reset();
requestAnimationFrame(tick);
