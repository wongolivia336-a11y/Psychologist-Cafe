// One local command for Next, offline speech and an optional llama.cpp model.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const production = process.argv.includes("--production");
const host = "127.0.0.1";
const env = { ...process.env, NODE_USE_ENV_PROXY: "1", PYTHONUTF8: "1" };
const port = env.PORT || "3237";
const speech = env.CAFE_TTS_PORT || "18338";
const llama = env.CAFE_LLAMA_PORT || "18337";
const runner = env.CAFE_LLAMA_BIN;
const file = env.CAFE_LLAMA_FILE;

const children = new Set();
function run(cmd, args) {
  const child = spawn(cmd, args, { env, stdio: "inherit", windowsHide: true });
  children.add(child);
  child.once("error", error => { console.warn(error.message); children.delete(child); });
  child.once("exit", () => children.delete(child));
  return child;
}
process.on("exit", () => { for (const child of children) child.kill(); });
process.once("SIGINT", () => process.exit(0));
process.once("SIGTERM", () => process.exit(0));

async function probe(port, resource = "/health") {
  try {
    const result = await fetch("http://" + host + ":" + port + resource, {
      redirect: "error", signal: AbortSignal.timeout(1500),
    });
    return result.ok ? await result.text() : "";
  } catch { return ""; }
}

// The first full prompt on Vulkan can spend seconds compiling GPU kernels.
// Warm only a server we launched, before the first caller is waiting.
async function warmModel() {
  try {
    const result = await fetch("http://" + host + ":" + llama + "/v1/completions", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(25000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "local", prompt: "在花园里喝一杯咖啡。".repeat(14), max_tokens: 1 }),
    });
    await result.text();
    if (!result.ok) console.warn("Skipped GPU warm-up:", result.status);
  } catch { console.warn("The first model response may take longer."); }
}

if (await probe(port, "/")) {
  console.log("Already listening on http://" + host + ":" + port);
  process.exit(0);
}
if (!existsSync("public/voice-cn-0.22.tar.gz") || !existsSync("public/voice-en-0.15.tar.gz")) {
  const setup = run(process.execPath, ["scripts/prepare-speech.mjs", "--optional"]);
  await new Promise(resolve => setup.once("close", resolve));
}

env.CAFE_TTS_PORT = speech;
let worker;
if ((await probe(speech)) !== "cafe-voice-1") {
  worker = run("uv", ["run", "scripts/speak.py"]);
}
if (await probe(llama)) env.CAFE_LLAMA_PORT = llama;
else if (runner && file && existsSync(runner) && existsSync(file)) {
  env.CAFE_LLAMA_PORT = llama;
  const device = env.CAFE_LLAMA_DEVICE ? ["--device", env.CAFE_LLAMA_DEVICE, "-ngl", "99"] : [];
  const model = run(runner, ["-m", file, ...device, "-c", "6144", "--parallel", "1", "--threads", "6",
    "--host", host, "--port", llama, "--reasoning", "off", "--no-webui"]);
  while (children.has(model) && !await probe(llama)) await delay(500);
  if (!children.has(model)) delete env.CAFE_LLAMA_PORT;
  else if (device.length) await warmModel();
}

if (worker) {
  while (children.has(worker) && (await probe(speech)) !== "cafe-voice-1") await delay(600);
  if (!children.has(worker)) console.warn("Voice service unavailable. Using device voice.");
}
const app = run(process.execPath, ["node_modules/next/dist/bin/next", production ? "start" : "dev", "-H", host, "-p", port]);
app.once("close", code => process.exit(code ?? 1));
