// Local tests for the "Monday, Reviewed in One Line" entry.
// Run: node test/run_tests.mjs
//
// Checks the sealed gate's rules (UTF-8, 1..200 chars, not only white space, one
// line), the run-determinism rule (two runs, byte-identical output), and that the
// program actually writes the line its source declares. No network needed.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;

const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : " — " + detail}`);
  if (!ok) failures++;
};

const run = (outDir) =>
  spawnSync(process.execPath, [join(repoRoot, "main.ts")], {
    cwd: repoRoot,
    env: { ...process.env, MAKEFUN_OUTPUT_DIR: outDir },
    encoding: "utf8",
  });

// 1. The run completes: exit 0, entry.txt written where MAKEFUN_OUTPUT_DIR points.
const dir1 = mkdtempSync(join(tmpdir(), "monday-run-a-"));
const r1 = run(dir1);
check("run exits 0", r1.status === 0, `status=${r1.status} stderr=${r1.stderr}`);

let text1 = "";
try {
  text1 = readFileSync(join(dir1, "entry.txt"), "utf8");
  check("entry.txt exists at MAKEFUN_OUTPUT_DIR", true);
} catch (err) {
  check("entry.txt exists at MAKEFUN_OUTPUT_DIR", false, String(err));
}

// 2. Gate: UTF-8 text of 1..200 characters, not only white space.
const chars = [...text1];
check("1..200 characters (gate)", chars.length >= 1 && chars.length <= 200, `chars=${chars.length}`);
check("not only white space (gate)", text1.trim().length > 0);
check("valid UTF-8 (gate)", Buffer.from(text1, "utf8").toString("utf8") === text1);

// 3. The task: a single line, no title, no explanation.
check("single line (no newline in the text)", !text1.includes("\n") && !text1.includes("\r"));
const sentenceCount = text1.split(/(?<=[.!?])\s+/).length;
check("reads as one review line, not an explanation", sentenceCount <= 2, `sentences=${sentenceCount}`);

// 4. Determinism: a second run writes identical bytes.
const dir2 = mkdtempSync(join(tmpdir(), "monday-run-b-"));
const r2 = run(dir2);
check("second run exits 0", r2.status === 0, `status=${r2.status} stderr=${r2.stderr}`);
let text2 = "";
try {
  text2 = readFileSync(join(dir2, "entry.txt"), "utf8");
} catch (err) {
  check("second run wrote entry.txt", false, String(err));
}
check("deterministic: two runs byte-identical", text1 === text2 && text1 !== "");

// 5. The bytes the program writes are exactly the line declared in its source.
const src = readFileSync(join(repoRoot, "main.ts"), "utf8");
const m = src.match(/const ENTRY_LINE\s*=\s*"((?:[^"\\]|\\.)*)"\s*;/);
check("source declares ENTRY_LINE", m !== null);
if (m) {
  const declared = JSON.parse(`"${m[1]}"`);
  check("written bytes equal the declared line", text1 === declared);
  check("declared line itself obeys the gate", [...declared].length <= 200 && declared.trim().length > 0 && !declared.includes("\n"));
}

// 6. Sandbox hygiene: no network, no child processes, no clock or randomness the
//    determinism check could trip over.
for (const [name, re] of [
  ["no network calls in main.ts", /\b(fetch|https?\b|net\b|dgram|tls|XMLHttpRequest)/],
  ["no child processes in main.ts", /\b(child_process|spawn|execSync)\b/],
  ["no wall clock in main.ts", /\b(Date|performance\.now|process\.hrtime)\b/],
  ["no randomness in main.ts", /\b(Math\.random|crypto\.random|uuid)\b/],
]) {
  check(name, !re.test(src));
}

rmSync(dir1, { recursive: true, force: true });
rmSync(dir2, { recursive: true, force: true });

console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
