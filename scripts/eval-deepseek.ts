// Local experiment. No user-supplied conversation data is accepted for paid runs.
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync } from "node:fs";
import { Tokenizer } from "@huggingface/tokenizers";
import { PERSONAS } from "../src/lib/personas";
import { runTurn } from "../src/lib/ai/agent";
import { requestSchema, type ChatMessage, type StreamEvent } from "../src/lib/ai/contract";
import { costCny, flash, pro, type DeepSeekModel } from "../src/lib/ai/deepseek";
import { tableHistory } from "../src/lib/ai/perspective";
import { cases } from "./free-cases";
import { Budget, type Charge } from "./deepseek-budget";

const live = process.argv.includes("--live");
const comparePro = process.argv.includes("--pro");
const label = process.argv.find(x=>x.startsWith("--id="))?.slice(5) || "comparison";
if (!/^[a-z0-9-]{1,32}$/i.test(label)) throw Error("Invalid experiment ID");
if (process.env.VERCEL) throw Error("Run locally only");
const base = ".audit/" + label;
mkdirSync(".audit",{recursive:true});
const limit = Number(process.argv.find(x=>x.startsWith("--budget="))?.slice(9));
if (live && (!process.env.DEEPSEEK_API_KEY?.trim() || !Number.isFinite(limit) || limit <= 0 || limit > 2))
  throw Error("Set DEEPSEEK_API_KEY and a positive --budget in CNY (at most 2)");
process.env.CAFE_BACKEND = "deepseek";
process.env.CAFE_RANKER = "local";
process.env.VOYAGE_API_KEY = "";
// Two copies must not spend against the same journal at once.
if (live) {
  const lock = base + ".lock";
  closeSync(openSync(lock, "wx"));
  process.on("exit", () => unlinkSync(lock));
}
const budget = new Budget(live ? limit : 2, live ? base + "-charges.jsonl" : undefined);
const hard = [1,11,14]; // agency correction, missing evidence, duration correction
type Row = {case:number; guest:string; round:number; content:string; answer:string;
  provider?:string; mode:string; ms:number; firstMs?:number; used?:string[]; charge?:Charge};
type Guest = (typeof PERSONAS)[number];
const load = (path:string):Row[] => readFileSync(path,"utf8").trim().split("\n").filter(Boolean).map(line=>JSON.parse(line));
const key = (c:number,g:string,r:number)=>[c,g,r].join("-");
const estimates:{case:number;input:number;output:number}[]=[];
let replay:Row|undefined;
let prior:Row[]=[];
if (!live) {
  // Replay only against a local in-process SSE adapter. Never send previous
  // outputs to DeepSeek or count estimated turns as live model answers.
  process.env.DEEPSEEK_API_KEY = "local-cost-estimate";
  prior = load(process.argv.find(x=>x.startsWith("--baseline="))?.slice(11) || ".audit/deepseek-paired-qwen.jsonl");
  const json=(file:string)=>JSON.parse(readFileSync(".audit/deepseek_"+file+".json","utf8"));
  const tok=new Tokenizer(json("tokenizer"),json("tokenizer_config"));
  const count=(s:string)=>tok.encode(s,{add_special_tokens:false}).ids.length;
  globalThis.fetch=async (url,init) => {
    if (!replay || String(url)!=="https://api.deepseek.com/chat/completions") throw Error("No network during estimates");
    const {messages}=JSON.parse(String(init!.body)) as {messages:ChatMessage[]};
    const input=1+messages.reduce((n,m)=>n+count(m.content)+(m.role==="assistant"?2:1),0);
    const output=count(replay.answer)+1;
    estimates.push({case:replay.case,input,output});
    return new Response("data: "+JSON.stringify({choices:[{delta:{content:replay.answer},finish_reason:"stop"}]})+"\n\ndata: [DONE]\n\n");
  };
}
async function conversation(model:DeepSeekModel,c:number,guest:Guest,output:string) {
  const lines: (ChatMessage & {view:Guest["id"]; mode?:string})[]=[];
  for (const [n,question] of cases[c-1].entries()) {
    const turn = key(c,guest.id,n+1);
    if (!live) {
      replay=prior.find(r=>key(r.case,r.guest,r.round)===turn);
      if (!replay || replay.content!==question || !replay.answer) throw Error("Baseline mismatch: "+turn);
    }
    const user={role:"user" as const,view:guest.id,content:question};
    const input=requestSchema.parse({personaId:guest.id,language:/^[A-Z]/.test(cases[c-1][0])?"en":"zh",
      showOpening:!n,messages:[...tableHistory(lines,guest.id,question),user]});
    let charge:Charge|undefined, firstMs:number|undefined;
    const events:StreamEvent[]=[];
    const meter=live ? budget.forTurn(model+"-"+turn, usage=>{charge=usage}) : undefined;
    const start=Date.now();
    await runTurn(guest,input,AbortSignal.timeout(40000),event=>{
      events.push(event);
      if (event.event==="text" && firstMs===undefined) firstMs=Date.now()-start;
    },{meter});
    const done=events.find(e=>e.event==="done")?.data;
    const answer=events.filter(e=>e.event==="text").map(e=>e.data.text).join("");
    const used=events.find(e=>e.event==="sources")?.data.filter(s=>s.used).map(s=>s.section);
    const row:Row={case:c,guest:guest.id,round:n+1,content:question,answer,used,ms:Date.now()-start,
      firstMs,provider:done?.provider,mode:done?.mode||"error",charge};
    if (live) appendFileSync(output,JSON.stringify(row)+"\n");
    if (!done || done.mode!=="live" || done.provider!=="deepseek" || !answer.trim() || (live && !charge))
      throw Error("Incomplete generation or missing usage at "+turn+"; stopping");
    lines.push(user,{role:"assistant",content:answer,view:guest.id,mode:done.mode,receipt:done.receipt});
  }
}

async function run(model:DeepSeekModel, ids:number[]) {
  process.env.CAFE_DEEPSEEK_MODEL=model;
  const output=base+"-"+model+".jsonl";
  const previous=live && existsSync(output)?load(output):[];
  const jobs=ids.flatMap(c=>PERSONAS.map(guest=>({c,guest}))).filter(({c,guest})=>{
    const logged=previous.filter(r=>r.case===c&&r.guest===guest.id);
    if (!logged.length) return true;
    if (logged.length!==3 || logged.some((r,i)=>r.round!==i+1 || r.content!==cases[c-1][i] ||
      !r.charge || r.mode!=="live")) throw Error("Partial conversation. Review the journal first.");
    return false;
  });
  // One canary before any parallel requests. No automatic retries.
  const first=jobs.shift();
  if (first) await conversation(model,first.c,first.guest,output);
  let stopped=false;
  async function worker(){
    while(!stopped){
      const job=jobs.shift();
      if (!job) return;
      try { await conversation(model,job.c,job.guest,output); }
      catch (error) {stopped=true;throw error;}
      if(live && jobs.length%10===0) console.log(model,jobs.length,"queued",budget.spent.toFixed(5),"estimated CNY");
    }
  }
  const results=await Promise.allSettled(Array.from({length:live ? 4 : 1},worker));
  for(const r of results) if(r.status==="rejected") throw r.reason;
}

await run(flash,cases.map((_,i)=>i+1));
if(live && comparePro) await run(pro,hard);
if(live) console.log("Total from usage",budget.spent.toFixed(6),"CNY. Peak equivalent",budget.committed.toFixed(6));
else {
  if(estimates.length!==225) throw Error("Missing model inputs");
  for(const [model,group] of [[flash,estimates],[pro,estimates],[pro,estimates.filter(e=>hard.includes(e.case))]] as const){
    const input=group.reduce((n,r)=>n+r.input,0);
    const out=group.reduce((n,r)=>n+r.output,0);
    const usage={prompt_tokens:input,prompt_cache_hit_tokens:0,prompt_cache_miss_tokens:input,completion_tokens:out};
    console.log({model,turns:group.length,input,out,offPeak:costCny(model,usage,false),peak:costCny(model,usage,true)});
  }
}
