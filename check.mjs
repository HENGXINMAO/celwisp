import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readFileSync as read,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { engine, pack, recipe, demo, example } from "./engine.mjs";
import png from "pngjs";
const plan = engine(read("dist/foot.wasm"));
function image(w, h, alpha) {
  const data = new Uint8Array(w * h * 4);
  alpha.forEach((v, i) => data.set([i % 256, 5, 8, v], 4 * i));
  return { width: w, height: h, data };
}
function checkPixels(sheet, layout) {
  const atlas = pack(sheet, layout);
  let seen = 0;
  for (const f of layout.frames) {
    const [x, y, w, h] = f.source,
      [tx, ty, cw, ch] = f.rect;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const p = 4 * ((y + j) * sheet.width + x + i);
        if (!sheet.data[p + 3]) continue;
        seen++;
        const u = i + f.shift[0],
          v = j + f.shift[1];
        assert.ok(
          u >= layout.padding &&
            u < cw - layout.padding &&
            v >= layout.padding &&
            v < ch - layout.padding,
        );
        const q = 4 * ((ty + v) * atlas.width + tx + u);
        assert.deepEqual(
          sheet.data.slice(p, p + 4),
          atlas.data.slice(q, q + 4),
        );
      }
  }
  assert.equal(seen, atlas.data.filter((v, i) => i % 4 === 3 && v).length);
}
test("demo lands on a shared line without shifting particles out of view", () => {
  const s = demo(),
    a = plan(s, example);
  assert.equal(a.duration, 900);
  assert.deepEqual(a.pivot, [19, 39]);
  assert.deepEqual(
    a.frames.map((f) => f.contact[1]),
    [39, 44, 40, 37, 42, 44, 38, 41],
  );
  assert.deepEqual(
    a.frames.map((f) => f.start),
    [0, 130, 230, 340, 490, 610, 690, 780],
  );
  assert.equal(a.frames[5].event, "blink");
  for (const r of a.frames)
    assert.deepEqual(
      r.contact.map((x, i) => x + r.shift[i]),
      a.pivot,
    );
  assert.deepEqual(plan(s, recipe(a)), a);
  checkPixels(s, a);
});
test("faint particles are packed even below the alpha threshold", () => {
  const s = image(4, 3, [0, 255, 255, 0, 0, 0, 0, 0, 1, 0, 0, 255]);
  const a = plan(s, { columns: 1, threshold: 255 });
  assert.deepEqual(a.frames[0].contact, [2, 1]);
  assert.equal(a.frames[0].visible, 4);
  assert.equal(a.frames[0].parts, 2);
  checkPixels(s, a);
});
test("multirow sheets support authored offsets and a floor on the lower edge", () => {
  const s = image(6, 4, Array(24).fill(255));
  const a = plan(s, {
    columns: 2,
    rows: 2,
    padding: 0,
    frames: [{ dx: -3, dy: -2 }, { dy: 2 }, { dx: 3, ms: 22 }],
  });
  assert.deepEqual(a.frames[2].source, [0, 2, 3, 2]);
  assert.equal(a.duration, 352);
  checkPixels(s, a);
});
test("invalid recipes fail before packing", () => {
  for (const cfg of [
    { columns: 7 },
    { columns: 0 },
    { columns: 8, rows: 0 },
    { columns: 8, frames: [null] },
    { columns: 8, frames: [{ dx: 49 }] },
    { columns: 8, frames: [{ ms: 0 }] },
    { columns: 8, threshold: 0 },
    { columns: 8, padding: 33 },
    { columns: 8, frames: [{ event: "on click" }] },
    { columns: 8, frames: Array(9).fill({}) },
    { columns: 8, file: "x" },
  ]) {
    assert.throws(() => plan(demo(), cfg));
  }
  assert.throws(() => plan(image(2, 1, [124, 0]), { columns: 2 }), /Frame 2/);
  assert.throws(
    () => plan({ width: 16, height: 16, data: [] }, { columns: 1 }),
    /RGBA/,
  );
});
test("wasm heap growth cannot invalidate subsequent alpha planes", () => {
  const full = image(1024, 1024, new Uint8Array(1024 * 1024).fill(255));
  const a = plan(full, { columns: 2, rows: 2 });
  assert.ok(a.frames.every((f) => f.area === 262144));
  assert.equal(plan(demo(), example).frames[0].area, 721);
});
// Independent, intentionally simple 4-neighbor flood fill for all 3×3 masks.
test("all 511 nonempty 3x3 masks agree with the reference contact and area", () => {
  for (let bits = 1; bits < 512; bits++) {
    const grid = Array.from({ length: 9 }, (_, i) =>
      (bits >> i) & 1 ? 255 : 0,
    );
    const remaining = new Set(grid.flatMap((v, i) => (v ? [i] : [])));
    const groups = [];
    while (remaining.size) {
      const group = [remaining.values().next().value];
      remaining.delete(group[0]);
      for (const i of group)
        for (const j of remaining) {
          if (
            Math.abs((i % 3) - (j % 3)) +
              Math.abs(Math.floor(i / 3) - Math.floor(j / 3)) ===
            1
          ) {
            group.push(j);
            remaining.delete(j);
          }
        }
      groups.push(group);
    }
    const main = groups.sort((a, b) => b.length - a.length)[0];
    const ground = Math.floor(Math.max(...main) / 3);
    const feet = main.filter((i) => Math.floor(i / 3) === ground);
    const pivot = Math.round(
      feet.reduce((sum, i) => sum + (i % 3), 0) / feet.length,
    );
    const sheet = image(3, 3, grid),
      a = plan(sheet, {
        columns: 1,
        frames: [{ dx: (bits % 7) - 3, dy: (bits % 5) - 2 }],
      });
    assert.deepEqual(a.frames[0].contact, [pivot, ground + 1]);
    assert.equal(a.frames[0].area, main.length);
    assert.equal(a.frames[0].parts, groups.length);
    checkPixels(sheet, a);
  }
});
test("CLI round trip, dry run, malformed file and overwrite refusal", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "celwisp-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const one = join(dir, "one"),
    two = join(dir, "two");
  const cli = (...args) =>
    spawnSync(process.execPath, ["cli.mjs", ...args], { encoding: "utf8" });
  const demoRun = cli("--demo", "--out", one);
  assert.equal(demoRun.status, 0, demoRun.stderr);
  const input = [join(one, "sample.png"), join(one, "recipe.json")];
  assert.equal(cli(...input).stdout, demoRun.stdout);
  assert.equal(cli(...input, "--out", two).status, 0);
  for (const file of ["atlas.json", "atlas.png", "recipe.json"])
    assert.deepEqual(read(join(one, file)), read(join(two, file)));
  assert.equal(png.PNG.sync.read(read(join(two, "atlas.png"))).width, 296);
  assert.equal(cli("--demo", "--out", two).status, 1);
  const invalid = join(dir, "empty.png");
  writeFileSync(invalid, "invalid");
  assert.match(JSON.parse(cli(invalid, input[1]).stderr).error, /PNG/);
});
