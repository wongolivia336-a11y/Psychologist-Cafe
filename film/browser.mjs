// Minimal CDP transport for the isolated local shoot. No debugging port or user profile.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

export async function browser(out, width = 432, height = 768, dpr = 2.5) {
  mkdirSync(out, { recursive: true });
  const profile = mkdtempSync(resolve(out, "profile-"));
  const exe = process.env.CHROME_BIN || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
  const proc = spawn(exe, [
    "--headless=new", "--remote-debugging-pipe", "--user-data-dir=" + profile,
    "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
    "--disable-component-update", "--disable-sync", "--force-color-profile=srgb",
    "--hide-scrollbars", "--disable-extensions", "--disable-features=msEdgeSidebarV2",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "about:blank",
  ], { windowsHide: true, stdio: ["ignore","ignore","pipe","pipe","pipe"] });
  proc.stderr.setEncoding("utf8");
  let errors = "";
  proc.stderr.on("data", chunk => { errors = (errors+chunk).slice(-900); });
  let sequence = 0, buffer = "", sessionId;
  const queue = new Map(), events = new Map();
  proc.stdio[4].setEncoding("utf8").on("data", chunk => {
    const parts = (buffer + chunk).split("\0");
    buffer = parts.pop();
    for (const part of parts) {
      const frame = JSON.parse(part);
      if (!frame.id) {
        if (frame.sessionId === sessionId) events.get(frame.method)?.(frame.params);
        continue;
      }
      const item = queue.get(frame.id);
      if (item) {
        queue.delete(frame.id);
        if (frame.error) item.reject(Error(JSON.stringify(frame.error)));
        else item.resolve(frame.result);
      }
    }
  });
  proc.on("exit", code => {
    if (code) console.error("Browser exit", code,errors);
    for (const item of queue.values()) item.reject(Error("Browser exited " + code + errors));
  });
  const call = (method, params = {}, session = sessionId) => new Promise((resolve,reject) => {
    const id = ++sequence;
    queue.set(id,{resolve,reject});
    proc.stdio[3].write(JSON.stringify({ id, method, params, sessionId: session || undefined }) + "\0");
  });
  const close = async () => {
    if(proc.exitCode!==null) return;
    const exited = once(proc, "exit");
    await call("Browser.close",{},null).catch(()=>{});
    await exited;
  };
  const evaluate = async expression => {
    const { result, exceptionDetails } = await call("Runtime.evaluate", {expression, awaitPromise:true,returnByValue:true});
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const wait = async (expression, ms=18000) => {
    for(let t=Date.now();Date.now()-t<ms;){
      if(await evaluate(expression)) return;
      await sleep(32);
    }
    throw Error("Timed out: " + expression);
  };
  const capture = async (path,format="png") => {
    const {data} = await call("Page.captureScreenshot",{format,quality:96,fromSurface:true,optimizeForSpeed:true});
    writeFileSync(out+"/"+path+"."+(format==="jpeg"?"jpg":format),Buffer.from(data,"base64"));
  };
  await once(proc,"spawn");
  try {
    const {targetId}=await call("Target.createTarget",{url:"about:blank"});
    ({sessionId}=await call("Target.attachToTarget",{targetId,flatten:true}));
    await call("Page.enable");
    await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:dpr,mobile:true});
    await call("Emulation.setTouchEmulationEnabled",{enabled:true});
    const goto = async url => {
      await call("Page.navigate",{url});
      await wait('document.readyState === "complete" && !!document.querySelector("textarea")');
      await evaluate('Promise.all([document.fonts.ready,...[...document.images].map(i=>i.decode())]).then(()=>true)');
      await sleep(600);
    };
    const follow = async url => {
      for (let i=0; i<40; i++) {
        const {targetInfos}=await call("Target.getTargets",{},null);
        const next=targetInfos.find(t=>t.type==="page" && t.url===url);
        if (next) {
          ({sessionId}=await call("Target.attachToTarget",{targetId:next.targetId,flatten:true},null));
          await call("Page.enable");
          await call("Emulation.setDeviceMetricsOverride",{width:990,height:560,deviceScaleFactor:2,mobile:false});
          await wait('document.readyState!=="loading"');
          return;
        }
        await sleep(300);
      }
      throw Error("Could not open " + url);
    };
    return {call, wait, evaluate, capture, goto, close, follow, on:(event,cb)=>events.set(event,cb)};
  } catch(err) {
    await close();
    throw err;
  }
}
