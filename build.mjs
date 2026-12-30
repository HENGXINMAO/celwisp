import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const read = (name) => readFileSync(name, "utf8");
mkdirSync("dist", { recursive: true });
execFileSync(
  "rustc",
  [
    "--edition=2024",
    "--target",
    "wasm32-unknown-unknown",
    "--crate-type",
    "cdylib",
    "-C",
    "opt-level=s",
    "-C",
    "panic=abort",
    "-C",
    "strip=symbols",
    "foot.rs",
    "-o",
    "dist/foot.wasm",
  ],
  { stdio: "inherit" },
);
const wasm = readFileSync("dist/foot.wasm").toString("base64");
const inline =
  read("engine.mjs").replace(/^export /gm, "") + "\n" + read("desk.js");
const html = read("desk.html")
  .replace("/*STYLE*/", () => read("desk.css"))
  .replace(
    "/*LOGIC*/",
    () =>
      'const kernel=Uint8Array.from(atob("' +
      wasm +
      '"),s=>s.charCodeAt(0));\n' +
      inline,
  );
const notices = "<!--\n" + read("LICENSE") + "\n" + read("NOTICES") + "\n-->\n";
writeFileSync("dist/celwisp.html", html + notices);
console.log("Built dist/foot.wasm and dist/celwisp.html");
