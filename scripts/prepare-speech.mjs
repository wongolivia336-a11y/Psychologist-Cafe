import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

// Existing public Vosk packages are a fallback if the upstream download
// times out on a clean Vercel builder. Never accept unverified archive bytes.
const published = new Map([
  ["public/voice-cn-0.22.tar.gz", "88504312d9789ea3ddb67a78c39ffe5c2a40ccbf71207966029cee482bd5602a"],
  ["public/voice-en-0.15.tar.gz", "93ea8830beaf0607372e95218eda803976b4c6b90ae1f29284d41ab26dbc165b"],
]);

const packages = [
  ["vosk-model-small-cn-0.22", "3af8b0e7e0f835ae9d414ce5df580237a3cfb08d586c9fbbb0f7ff29ad5b14ba", ".audit/vosk-cn.zip", "public/voice-cn-0.22.tar.gz"],
  ["vosk-model-small-en-us-0.15", "30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498", ".audit/vosk-en.zip", "public/voice-en-0.15.tar.gz"],
];

// Vosk's browser worker expects a gzipped tar with one top-level directory.
async function prepare(source, digest, zip, target) {
  if (existsSync(target)) return;
  mkdirSync(".audit", { recursive: true });
  if (!existsSync(zip)) {
    const res = await fetch("https://alphacephei.com/vosk/models/" + source + ".zip", {
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw Error("Vosk HTTP " + res.status);
    const bytes = Buffer.from(await res.arrayBuffer());
    verify(bytes, digest);
    writeFileSync(zip, bytes);
  } else verify(readFileSync(zip), digest);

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

function verify(data, digest) {
  if (createHash("sha256").update(data).digest("hex") !== digest) throw Error("Invalid Vosk archive");
}

for (const entry of packages) {
  try {
    const target = entry[3];
    if (process.env.VERCEL === "1" && !existsSync(target) && published.has(target)) {
      try {
        const res = await fetch("https://psychologist-cafe.vercel.app/" + target.slice("public/".length), {
          signal: AbortSignal.timeout(20000), redirect: "error",
        });
        if (!res.ok) throw Error("HTTP " + res.status);
        const archive = Buffer.from(await res.arrayBuffer());
        verify(archive, published.get(target));
        writeFileSync(target, archive);
        console.log("Reused verified", target);
        continue;
      } catch (error) {
        console.warn("Fetching upstream Vosk package instead:", error.message);
      }
    }
    await prepare(...entry);
  } catch (error) {
    if (!process.argv.includes("--optional")) throw error;
    console.warn(entry[0], "unavailable. Will use browser speech recognition.", error.message);
  }
}
