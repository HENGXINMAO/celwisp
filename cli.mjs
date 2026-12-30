import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import png from "pngjs";
import { engine, pack, recipe, demo, example } from "./engine.mjs";

function run(args) {
  const usage =
    "node cli.mjs (--demo | sheet.png recipe.json) [--out NEW_DIRECTORY]";
  if (args.length === 1 && args[0] === "--help") {
    console.log(usage);
    return;
  }
  const isDemo = args[0] === "--demo";
  const inputs = isDemo ? 1 : 2;
  const dir = args[inputs + 1];
  if (
    args.length !== inputs &&
    !(args.length === inputs + 2 && args[inputs] === "--out" && dir)
  )
    throw Error(usage);
  const plan = engine(read(new URL("./dist/foot.wasm", import.meta.url)));
  let sheet, config;
  if (isDemo) {
    sheet = demo();
    config = example;
  } else {
    if (
      statSync(args[0]).size > 32 * 1024 * 1024 ||
      statSync(args[1]).size > 65536
    )
      throw Error("File size limit exceeded");
    config = JSON.parse(read(args[1], "utf8"));
    const bytes = read(args[0]);
    if (
      bytes.length < 33 ||
      bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
      bytes.toString("ascii", 12, 16) !== "IHDR"
    )
      throw Error("Expected a PNG");
    const w = bytes.readUInt32BE(16),
      h = bytes.readUInt32BE(20);
    if (!w || !h || w > 8192 || h > 8192 || w * h > 8388608)
      throw Error("Image dimensions out of range");
    sheet = png.PNG.sync.read(bytes);
  }
  const layout = plan(sheet, config);
  if (dir) {
    const atlas = pack(sheet, layout);
    const encode = ({ width, height, data }) =>
      png.PNG.sync.write({ width, height, data: Buffer.from(data) });
    const pngData = encode(atlas);
    mkdirSync(dir);
    const save = (filename, data) =>
      write(join(dir, filename), data, { flag: "wx" });
    save("atlas.png", pngData);
    save("atlas.json", JSON.stringify(layout, null, 2) + "\n");
    save("recipe.json", JSON.stringify(recipe(layout), null, 2) + "\n");
    if (isDemo) save("sample.png", encode(sheet));
  }
  console.log(JSON.stringify(layout));
}
try {
  run(process.argv.slice(2));
} catch (error) {
  console.error(JSON.stringify({ error: error.message }));
  process.exitCode = 1;
}
