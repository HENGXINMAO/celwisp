# Celwisp · 帧萤

**Fix sliding feet in a sprite loop. Keep the sparks.**

A Rust / WebAssembly workbench for artists and AI coding agents. Open a transparent PNG grid, compare the motion on a shared baseline and export the aligned atlas with timings. The CLI uses the same engine as the browser.

**[Download the offline workbench](https://github.com/HENGXINMAO/celwisp/raw/refs/heads/main/celwisp.html)** · [Agent workflow](#agent-workflow) · [Rebuild from source](#build-and-test)

![Celwisp comparing a drifting robot to its grounded loop on an eight-frame timeline](preview.png)

The original eight-pose demo has **8 px of horizontal drift and 7 px of vertical drift**. All eight corrected contacts land at **(19, 39)** in a 37 × 43 cell. The blink still starts at 610 ms. The orange flecks below the boots stay in the picture.

**帧萤** 取自 cel（动画画片）和 wisp（微光）。下载单文件 `celwisp.html` 后用浏览器打开，按 Play 对比原始动作和落地修正。程序用最大连通区域估计脚底位置，打包时保留独立粒子和淡色边缘。跳跃帧可以手动调低 Shift Y。整个过程离线完成，无需模型密钥。

## Try a loop

1. Save [celwisp.html](celwisp.html) with GitHub's **Download raw file** button. Open it in a modern browser with WebAssembly. The editable sources are [foot.rs](foot.rs), [engine.mjs](engine.mjs) and the three `desk.*` files.
2. Play the included bot. Select frame 6 to inspect the blink. Change **Shift Y** to `-3`, click **Set frame** and play again. The actor lifts three pixels while the ground stays fixed.
3. Enter the column and row counts, then **Open PNG**. Use a regular transparent grid without gutters or blank cells. Changing the grid resets frame edits. **Save recipe** keeps the adjustments for that input.
4. Export **Atlas PNG** and **Atlas JSON** separately. Each frame has a source rectangle, measured contact, translation, output rectangle, start time, hold and optional event. The workbench neither uploads art nor executes events.

## Agent workflow

After [building](#build-and-test), run the sample from the repository root.

```sh
node cli.mjs --demo
node cli.mjs --demo --out demo-run
node cli.mjs demo-run/sample.png demo-run/recipe.json --out replay
```

Without `--out` the command prints one JSON report to stdout and writes nothing. With `--out`, supply a **new directory** under an existing parent. It receives `atlas.png`, `atlas.json` and `recipe.json`. Demo mode also writes the original `sample.png`. A failed command exits nonzero and writes a JSON error to stderr.

Give a coding agent the sheet and a recipe. A short `frames` list edits the first frames and leaves the remainder at defaults.

```json
{
  "columns": 8,
  "rows": 1,
  "threshold": 96,
  "padding": 2,
  "frames": [
    { "ms": 130, "event": "step" },
    { "ms": 100, "dy": -2, "dx": 1 }
  ]
}
```

> Run `node cli.mjs walk.png walk.json`. Compare contact coordinates. Flag small main-body fractions and large shifts for review. Keep the intentional jump in frame 2. After review export to a new directory with `--out`.

## How alignment works

- **Detect.** The Rust kernel visits each pixel at or above threshold using four-neighbor connectivity. The largest component wins, with the first in row order breaking ties. The horizontal contact is the rounded mean column of its lowest row. Ground Y is one past that row.
- **Fit.** A second set of bounds includes every pixel with nonzero alpha, even a detached glow below threshold. The planner finds a shared cell around the contact using all frames and their authored offsets. No scaling or rotation.
- **Place.** Coordinates start at the top left. Rectangles use `[x, y, width, height]`. For a point inside the original cell, add `shift` and the output rectangle's origin to locate its atlas pixel. Every contact plus shift equals the shared pivot plus `[dx, dy]`. The pivot can sit on the bottom edge with zero padding.
- **Time.** Frames run in row-major order. Times are milliseconds from the beginning of one loop. An event is an inert identifier at frame start. The source drift readout is the range of each measured contact coordinate.

## Build and test

Use Node.js 22+, pnpm and stable Rust with the WebAssembly standard library. Tested on Windows x64 with Node 24.24, pnpm 11.25 and Rust 1.101. The HTML build needs only Node and Rust. The CLI and its tests use [pngjs](https://github.com/pngjs/pngjs).

```sh
rustup target add wasm32-unknown-unknown
node build.mjs
pnpm install --frozen-lockfile --ignore-scripts
node --test check.mjs
rustc --edition=2024 --test foot.rs -o rust-tests
./rust-tests
```

On Windows use `.\rust-tests.exe` for the last command. The build writes `dist/foot.wasm` and `dist/celwisp.html`. The root HTML is a prebuilt copy. Tests cover all 511 nonempty 3 × 3 masks against a separate flood fill, detached particles, offsets, timing, malformed inputs and a CLI round trip.

## Limits and lineage

One main subject per frame. A connected shadow, large weapon, flying pose or two equally sized subjects can fool the contact heuristic. Check the preview and author offsets. Opaque backgrounds need matting first. Browser canvas can round colors on translucent edges. The CLI is preferable for checking RGBA values. Use static PNGs, up to 32 MiB, 8,192 px per side and 8,388,608 pixels total. Up to 128 frames, 1,048,576 pixels per frame. Output is capped at 16,384 px per side and 16,777,216 pixels. Alpha threshold 1–255, padding 0–32, holds 10–10,000 ms. Events allow up to 40 ASCII letters, digits, underscores, dots, colons and hyphens.

Inspired by the [grounding and timing workflow in Agent Sprite Forge](https://github.com/0x0funky/agent-sprite-forge/blob/b04eff2879d7197150dc0cc62ced638d3f0ddeb8/docs/moves-things-directions.md) by 0x0funky ([MIT](https://github.com/0x0funky/agent-sprite-forge/blob/b04eff2879d7197150dc0cc62ced638d3f0ddeb8/LICENSE)). This is an independent implementation of that stage. It has its own algorithm, original robot art, editor and JSON format. No upstream code, game assets or official affiliation. It does not generate images, extract video, import Forge projects or produce engine-specific scenes.

[MIT](LICENSE) · [WebAssembly notices](NOTICES) · HENGXINMAO
