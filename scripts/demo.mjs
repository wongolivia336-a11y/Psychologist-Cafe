// Production demo on loopback. A second start checks the existing session.
import { execFileSync, spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync } from "node:fs";
import { connect, createServer } from "node:net";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const self = fileURLToPath(import.meta.url);
process.chdir(resolve(import.meta.dirname, ".."));
const host = "127.0.0.1";
const base = "http://" + host + ":3237";
const control = process.platform === "win32" ? "\\\\.\\pipe\\philosopher-cafe-3237" : resolve(".audit/demo.sock");
const log = ".audit/demo.log";
const cast = JSON.parse(readFileSync("src/lib/voice/cast.json", "utf8"));
const env = {
  ...process.env, PYTHONUTF8: "1", UV_OFFLINE: "1", NODE_ENV: "production",
  CAFE_LLAMA_PORT: "18421", CAFE_TTS_PORT: "18338", NEXT_PUBLIC_CAFE_CAST: "1",
  NEXT_DIST_DIR: ".next-visual-demo", NEXT_TELEMETRY_DISABLED: "1", CAFE_SUPERVISED: "1",
  CAFE_RANKER: "local", CAFE_BACKEND: "", VERCEL: "", VOYAGE_API_KEY: "", ANTHROPIC_API_KEY: "",
};

function services() {
  const file = env.CAFE_LLAMA_FILE || resolve("../cafe-models/qwen3-4b-instruct-2507-q4.gguf");
  const bin = env.CAFE_LLAMA_BIN || resolve("../cafe-models/llama-vulkan/llama-server.exe");
  const cpu = resolve("../cafe-models/llama-cpu/llama-server.exe");
  const device = env.CAFE_LLAMA_DEVICE ?? (env.CAFE_LLAMA_BIN ? "" : "Vulkan1");
  const python = env.CAFE_PYTHON || execFileSync("uv", ["run", "--offline", "scripts/speak.py", "--python-path"],
    { env, encoding: "utf8", windowsHide: true, timeout: 20000 }).trim();
  for (const path of [file, bin, python, env.NEXT_DIST_DIR + "/BUILD_ID", "data/index.json",
    "public/voice-cn-0.22.tar.gz", "data/tts/cast/references.json", ...Object.keys(cast).map(id => "data/tts/cast/" + id + ".wav")]) {
    if (!existsSync(path)) throw new Error("Missing " + path);
  }
  const args = ["-m", file, "-c", "6144", "--parallel", "1", "--threads", "6", "--host", host,
    "--port", env.CAFE_LLAMA_PORT, "--reasoning", "off", "--no-webui", "--log-verbosity", "1"];
  return [
    { name: "chat", port: 18421, path: "/health", command: [bin, ...args, ...(device ? ["--device", device, "-ngl", "99"] : []),
      // Preflight already runs a real prompt. Accept requests while the GPU
      // compiles its first kernels rather than rejecting them during warm-up.
      ...(!env.CAFE_LLAMA_BIN ? ["--load-mode", "none", "--no-warmup", "--cache-ram", "0"] : [])],
      backup: !env.CAFE_LLAMA_BIN && existsSync(cpu) ? [cpu, ...args] : undefined },
    { name: "voice", port: 18338, path: "/health", command: [python, "scripts/speak.py"] },
    { name: "web", port: 3237, path: "/", command: [process.execPath, "node_modules/next/dist/bin/next", "start", "-H", host, "-p", "3237"] },
  ];
}

async function probe(service) {
  try {
    const r = await fetch("http://" + host + ":" + service.port + service.path, {
      redirect: "error", signal: AbortSignal.timeout(3500),
    });
    const body = await r.text();
    if (!r.ok) return false;
    if (service.name === "voice") return body === "cafe-voice-1";
    if (service.name === "chat") return JSON.parse(body).status === "ok";
    return body.includes("/_next/");
  } catch { return false; }
}

function watch(service) {
  let failures = 0;
  const start = () => {
    const backup = failures >= 2 && service.backup;
    const [bin, ...args] = backup || service.command;
    const child = spawn(bin, args, { env, windowsHide: true, stdio: ["ignore", "inherit", "inherit"] });
    service.child = child;
    console.log(new Date().toISOString(), service.name, child.pid, backup ? "CPU" : "started");
    child.once("error", error => console.warn(service.name, error.code));
    let misses = 0;
    const timer = setInterval(async () => {
      const ready = await probe(service);
      if (service.child !== child) return;
      if (ready) {
        service.ready = true;
        failures = misses = 0;
      } else if (++misses >= (service.ready ? 4 : 12)) {
        console.warn(service.name, "unresponsive");
        child.kill();
      }
    }, 4000);
    child.once("exit", () => clearInterval(timer));
    child.once("close", code => {
      clearInterval(timer);
      service.child = null;
      service.ready = false;
      failures++;
      console.warn(new Date().toISOString(), service.name, "exited", code);
      setTimeout(start, Math.min(10000, 350 * 2 ** Math.min(failures - 1, 5)));
    });
  };
  start();
}

async function serve() {
  const workers = [];
  const server = createServer(socket => {
    socket.setTimeout(1500, () => socket.destroy());
    socket.on("error", () => socket.destroy());
    socket.once("data", data => {
      const state = Object.fromEntries(workers.map(s => [s.name, { pid: s.child?.pid, ready: !!s.ready }]));
      if (data.toString() === "stop") socket.end("{}", () => process.exit(0));
      else socket.end(JSON.stringify(state));
    });
  });
  await new Promise((ok, fail) => server.once("error", fail).listen(control, ok));
  process.on("exit", () => { for (const s of workers) s.child?.kill(); });
  process.once("SIGINT", () => process.exit(0));
  process.once("SIGTERM", () => process.exit(0));
  const definitions = services();
  // Do not attach to, restart, or kill an unrelated process on a demo port.
  for (const { port } of definitions) {
    const test = createServer();
    await new Promise((ok, fail) => test.once("error", fail).listen(port, host, () => test.close(ok)));
  }
  for (const s of definitions) {
    workers.push(s);
    watch(s);
  }
}

function status(command = "status") {
  return new Promise(resolve => {
    const socket = connect(control, () => socket.write(command));
    let buffer = "";
    socket.setTimeout(3000, () => socket.destroy());
    socket.on("error", () => socket.destroy());
    socket.on("data", data => { buffer += data; });
    socket.on("close", () => {
      try { resolve(JSON.parse(buffer)); } catch { resolve(null); }
    });
  });
}

async function post(route, body) {
  const r = await fetch(base + "/api/" + route, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(55000), redirect: "error",
  });
  if (!r.ok) throw new Error(route + " returned " + r.status);
  return r;
}

async function checkChat() {
  const chat = await post("chat", { personaId: "beauvoir", language: "zh", voice: true,
    messages: [{ role: "user", content: "午休可以自由安排，我却总在等同事消息。你怎么看这种自由？" }] });
  const frames = (await chat.text()).split(/\r?\n/).filter(l => l.startsWith("data: ")).map(l => JSON.parse(l.slice(6)));
  const done = frames.at(-1);
  if (done?.mode !== "live" || done.provider !== "llama.cpp" || !frames.some(f => f.text?.trim())) {
    throw new Error("Chat did not return a live local reply");
  }
  console.log("OK  Qwen / llama.cpp");
}

async function warmVoices() {
  for (const [voice, { greeting }] of Object.entries(cast)) {
    const r = await post("voice", { voice, text: greeting });
    const wav = Buffer.from(await r.arrayBuffer());
    if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.length < 12000 || !wav.subarray(44).some(b => b)) {
      throw new Error("No audio for " + voice);
    }
    console.log("OK  " + voice);
  }
}

async function preflight() {
  console.log("Checking a live reply and five Mandarin voices...");
  await Promise.all([checkChat(), warmVoices()]);
  console.log(base + "/?lang=zh");
}

async function main() {
  mkdirSync(".audit", { recursive: true });
  const action = process.argv[2] ?? "start";
  if (action === "serve") return serve();
  if (action === "stop") {
    console.log(await status("stop") ? "Demo stopped." : "Demo is already stopped.");
    return;
  }
  let state = await status();
  if (action === "status") return console.log(state);
  if (!state && action === "start") {
    const fd = openSync(log, "a");
    const supervisor = spawn(process.execPath, [self, "serve"], {
      detached: true, windowsHide: true, stdio: ["ignore", fd, fd], env,
    });
    closeSync(fd);
    supervisor.unref();
    console.log("Starting the local cafe...");
    for (let tries = 0; tries < 20 && !state; tries++) {
      await delay(500);
      state = await status();
    }
  }
  for (let i = 0; i < 90 && state; i++) {
    if (state.chat?.ready && state.web?.ready && state.voice?.ready) return preflight();
    await delay(1000);
    state = await status();
  }
  throw new Error("Demo is not ready. Check " + log);
}

main().catch(error => { console.error(error.message); process.exit(1); });
