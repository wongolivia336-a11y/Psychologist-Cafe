import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

const source = "vosk-model-small-cn-0.22";
const digest = "3af8b0e7e0f835ae9d414ce5df580237a3cfb08d586c9fbbb0f7ff29ad5b14ba";
const zip = ".audit/vosk-cn.zip";
const target = "public/voice-cn-0.22.tar.gz";

// Vosk's browser worker expects a gzipped tar with one top-level directory.
async function prepare() {
  if (existsSync(target)) return;
  mkdirSync(".audit", { recursive: true });
  if (!existsSync(zip)) {
    const res = await fetch("https://alphacephei.com/vosk/models/" + source + ".zip", {
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw Error("Vosk HTTP " + res.status);
    const bytes = Buffer.from(await res.arrayBuffer());
    verify(bytes);
    writeFileSync(zip, bytes);
  } else verify(readFileSync(zip));

  const dir = mkdtempSync(".audit/speech-");
  try {
    if (process.platform === "win32") execFileSync("tar", ["-xf", zip, "-C", dir]);
    else execFileSync("unzip", ["-q", zip, "-d", dir]);
    renameSync(dir + "/" + source, dir + "/model");
    const out = dir + "/voice.tar.gz";
    execFileSync("tar", ["-czf", out, "-C", dir, "model"]);
    renameSync(out, target);
    console.log("Prepared", target);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function verify(data) {
  if (createHash("sha256").update(data).digest("hex") !== digest) throw Error("Invalid Vosk archive");
}

try {
  await prepare();
} catch (error) {
  if (!process.argv.includes("--optional")) throw error;
  console.warn("Local recognition unavailable. Will use browser speech recognition.", error.message);
}
