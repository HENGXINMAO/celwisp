// Shared by the Node CLI and the single-file workbench. No network or DOM.
function integer(v, min, max, what) {
  if (!Number.isInteger(v) || v < min || v > max)
    throw Error(what + " must be an integer in " + min + ".." + max);
  return v;
}
function fields(obj, allowed) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj))
    throw Error("Expected a JSON object");
  for (const k of Object.keys(obj))
    if (!allowed.includes(k)) throw Error("Unknown key: " + k);
}
export function engine(bytes) {
  const api = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  const ptr = api.pixels();
  return function plan({ width, height, data }, config = {}) {
    fields(config, ["columns", "rows", "threshold", "padding", "frames"]);
    const {
      columns,
      rows = 1,
      threshold = 96,
      padding = 2,
      frames = [],
    } = config;
    integer(width, 1, 8192, "width");
    integer(height, 1, 8192, "height");
    if (width * height > 8388608 || data.length !== width * height * 4)
      throw Error("Expected up to 8 Mi RGBA pixels");
    integer(columns, 1, 128, "columns");
    integer(rows, 1, 128, "rows");
    integer(threshold, 1, 255, "threshold");
    integer(padding, 0, 32, "padding");
    if (width % columns || height % rows)
      throw Error("The grid must divide the sheet exactly");
    const w = width / columns,
      h = height / rows;
    if (w * h > 1048576 || columns * rows > 128)
      throw Error("Use at most 128 frames and 1 Mi pixels per frame");
    if (!Array.isArray(frames) || frames.length > columns * rows)
      throw Error("frames must fit the grid");
    let left = 0,
      top = 0,
      right = 1,
      bottom = 0,
      time = 0;
    const records = [];
    for (let i = 0; i < columns * rows; i++) {
      const frame = i < frames.length ? frames[i] : {};
      fields(frame, ["dx", "dy", "ms", "event"]);
      const { dx = 0, dy = 0, ms = 110, event = "" } = frame;
      integer(dx, -w, w, "dx");
      integer(dy, -h, h, "dy");
      integer(ms, 10, 10000, "ms");
      if (typeof event !== "string" || !/^[\w.:-]{0,40}$/.test(event))
        throw Error("Event must be a short identifier");
      const x = (i % columns) * w,
        y = Math.floor(i / columns) * h;
      // A scan may grow the wasm heap, so never cache a typed view across calls.
      const mask = new Uint8Array(api.memory.buffer, ptr, w * h);
      for (let v = 0; v < h; v++)
        for (let u = 0; u < w; u++)
          mask[v * w + u] = data[((y + v) * width + x + u) * 4 + 3];
      const out = api.measure(w, h, threshold);
      if (!out)
        throw Error(
          "Frame " +
            (i + 1) +
            " has no pixels at alpha " +
            threshold +
            " or above",
        );
      const [x0, y0, x1, y1, px, py, area, foreground, parts, visible] =
        new Uint32Array(api.memory.buffer, out, 10);
      left = Math.min(left, x0 - px + dx);
      top = Math.min(top, y0 - py + dy);
      right = Math.max(right, x1 - px + dx);
      bottom = Math.max(bottom, y1 - py + dy);
      records.push({
        source: [x, y, w, h],
        ink: [x0, y0, x1 - x0, y1 - y0],
        contact: [px, py],
        area,
        foreground,
        parts,
        visible,
        start: time,
        ms,
        event,
        dx,
        dy,
      });
      time += ms;
    }
    const cw = right - left + padding * 2,
      ch = bottom - top + padding * 2;
    const pivot = [padding - left, padding - top];
    if (
      cw * columns > 16384 ||
      ch * rows > 16384 ||
      cw * ch * rows * columns > 16777216
    )
      throw Error("Padded atlas too large");
    records.forEach((r, i) => {
      r.shift = [
        pivot[0] - r.contact[0] + r.dx,
        pivot[1] - r.contact[1] + r.dy,
      ];
      r.rect = [(i % columns) * cw, Math.floor(i / columns) * ch, cw, ch];
    });
    return {
      format: "celwisp/1",
      columns,
      rows,
      threshold,
      padding,
      width: cw * columns,
      height: ch * rows,
      pivot,
      duration: time,
      frames: records,
    };
  };
}
export function pack(sheet, layout) {
  const { width, height } = layout;
  const data = new Uint8Array(width * height * 4);
  for (const {
    source: [x, y],
    ink: [u, v, w, h],
    rect: [tx, ty],
    shift: [dx, dy],
  } of layout.frames) {
    for (let k = 0; k < h; k++) {
      const from = ((y + v + k) * sheet.width + x + u) * 4,
        to = ((ty + dy + v + k) * width + tx + dx + u) * 4;
      data.set(sheet.data.subarray(from, from + w * 4), to);
    }
  }
  return { width, height, data };
}

export function recipe(layout) {
  const { columns, rows, threshold, padding } = layout;
  return {
    columns,
    rows,
    threshold,
    padding,
    frames: layout.frames.map(({ ms, dx, dy, event }) => ({
      ms,
      dx,
      dy,
      event,
    })),
  };
}

// A little original field robot. Each pose is drawn into the sheet at its own offset.
export function demo() {
  const width = 8 * 48,
    height = 48,
    data = new Uint8Array(width * height * 4);
  const ink = "151b28",
    shadow = "344053",
    mint = "7becad",
    dark = "23927b",
    light = "ecffe1",
    gold = "ffbe46",
    fire = "ef633c";
  for (let i = 0; i < 8; i++) {
    const ox = i * 48 + [20, 26, 22, 24, 28, 23, 21, 25][i],
      oy = [39, 44, 40, 37, 42, 44, 38, 41][i];
    function rect(x, y, w, h, c) {
      const n = parseInt(c, 16);
      for (let j = 0; j < h; j++)
        for (let k = 0; k < w; k++) {
          const u = ox + x + k,
            v = oy + y + j;
          if (u < i * 48 || u >= (i + 1) * 48 || v < 0 || v >= height)
            throw Error("Invalid demo coordinates");
          data.set(
            [n >> 16, (n >> 8) & 255, n & 255, 255],
            4 * (v * width + u),
          );
        }
    }
    function shell(x, y, w, h, c) {
      rect(x + 2, y, w - 4, h, ink);
      rect(x, y + 2, w, h - 4, ink);
      rect(x + 2, y + 2, w - 4, h - 4, c);
    }
    const b = [1, 0, -1, -2, -2, -1, 0, 1][i];
    // Paired treaded boots, compressing knees and a light on a hinged antenna.
    for (const x of [-6, 6]) {
      rect(x - 2, -11 + b, 5, 9 - b, ink);
      rect(x, -10 + b, 2, 6 - b, shadow);
      rect(x - 3, -4, 7, 4, ink);
      rect(x - 2, -4, 5, 2, dark);
      rect(x - 2, -4, 3, 1, mint);
    }
    shell(-10, -16 + b, 20, 11, mint);
    rect(-8, -10 + b, 16, 3, dark);
    rect(-3, -13 + b, 8, 5, ink);
    rect(-1, -12 + b, 4, 2, gold);
    for (const x of [-13, 9]) {
      rect(x, -13 + b, 5, 7, ink);
      rect(x + 1, -12 + b, 3, 3, gold);
    }
    const y = -28 + b;
    rect(-1, y - 4, 2, 6, ink);
    rect(-1, y - 5, 6, 2, ink);
    rect(3, y - 7, 5, 5, ink);
    rect(4, y - 6, 3, 3, i < 4 ? gold : fire);
    shell(-14, y, 28, 16, mint);
    rect(-12, y + 10, 24, 4, dark);
    rect(-9, y + 2, 16, 1, light);
    rect(-12, y + 4, 2, 4, light);
    rect(-8, y + 4, 19, 8, ink);
    rect(-9, y + 5, 21, 6, ink);
    rect(-6, y + 5, 15, 1, shadow);
    for (const x of [-4, 5])
      rect(x, y + (i === 5 ? 8 : 6), 3, i === 5 ? 1 : 4, light);
    rect(-15, y + 6, 4, 7, ink);
    rect(-14, y + 7, 2, 4, gold);
    const t = [0, 1, 2, 3, 4, 3, 2, 1][i];
    rect(-16, y + 1 - t, 1, 3, gold);
    rect(-17, y + 2 - t, 3, 1, gold);
    rect(14, -3 + t, 2, 1, fire);
  }
  return { width, height, data };
}
export const example = {
  columns: 8,
  rows: 1,
  frames: [130, 100, 110, 150, 120, 80, 90, 120].map((ms, i) => ({
    ms,
    event: i === 5 ? "blink" : "",
  })),
};
