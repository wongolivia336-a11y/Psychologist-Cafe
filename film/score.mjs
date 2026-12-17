import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const length = 34;
const hz = 24000;
const lines = [
  [0.48, "Twelve minutes left on my lunch break."],
  [3.32, "So why am I checking work messages again?"],
  [6.68, "I take the question to a café."],
  [9.44, "One swipe, and the question changes."],
  [12.68, "What did my thumb know before I did?"],
  [16.46, "Who gets to decide when my break begins?"],
  [20.1, "And when did relaxing become another job?"],
  [24.25, "I tap the little book, and follow the idea back to the page."],
  [29.62, "Philosophy, on my coffee break."],
];

// One neutral narrator. The questions are the listener's own reflections.
export async function score(cache, options = {}) {
  const { duration: length, narration: lines, ticks, extraBars = [] } = { ...defaults, ...options };
  const samples = new Float32Array(length * hz);
  const speech = new Float32Array(samples.length);
  for (const [i, [at, text]] of lines.entries()) {
    const path = join(cache, i + ".wav");
    if (!existsSync(path)) {
      const res = await fetch("http://127.0.0.1:" + (process.env.CAFE_TTS_PORT || 18338) + "/speak", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, model: "kokoro", sid: 0, speed: 0.99 }),
      });
      if (!res.ok) throw Error("Voice " + i + " · " + res.status);
      writeFileSync(path, Buffer.from(await res.arrayBuffer()));
    }
    const data = readFileSync(path);
    if (data.readUInt32LE(24) !== hz || data.readUInt16LE(22) !== 1) throw Error("Expected mono 24 kHz PCM");
    const pcm = new Int16Array(data.buffer, data.byteOffset + 44, (data.length - 44) / 2);
    if (at + pcm.length / hz > (lines[i+1]?.[0] ?? length)) throw Error("Overlapping narration");
    const base = Math.round(hz * at);
    for (let j=0;j<pcm.length;j++) speech[base+j] = pcm[j]/32768;
  }
  // A quiet trio in 4/4. Bass, felt keys and a brush are synthesized here.
  let seed=634;
  const noise=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*2-1;
  function note(at,f,vol,d,attack=0.012,partials=[1,2.004,3.008,4.1]) {
    const p=Math.round(at*hz);
    for (let j=0;j<hz*d && j+p<samples.length;j++) {
      const t=j/hz;
      let a=0;
      for(let k=0;k<partials.length;k++) a+=Math.sin(t*2*Math.PI*f*partials[k])*Math.exp(-t*(4+2.3*k)/d)/(1+2.35*k);
      samples[j+p]+=vol*a*Math.min(1,t/attack,(d-t)*35);
    }
  }
  function brush(at,d,v) {
    let lp=0,hi=0;
    const p=Math.round(at*hz);
    for(let i=0;i<d*hz && i+p<samples.length;i++){
      lp+=0.26*(noise()-lp); hi+=0.14*(lp-hi);
      samples[i+p]+=(lp-hi)*v*Math.sin(Math.PI*i/(d*hz))**2;
    }
  }
  const pitch=n=>440*2**((n-69)/12);
  const beat=0.6;
  const changes=[
    [38,53,57,60,64],[43,53,59,62,69],[36,52,55,59,62],[41,52,57,60,67],
    [35,53,57,62,69],[40,50,56,60,65],[33,48,55,59,64],[45,55,61,65,70],
    [38,53,57,60,64],[43,53,59,62,69],[36,52,55,59,62],[41,52,57,60,67],
    ...extraBars,[38,53,57,60,64],[36,52,55,59,62,67],
  ];
  for (const [b,[bass,...chord]] of changes.entries()){
    const start=b*4*beat+0.04;
    const outro=b===changes.length-1;
    note(start,pitch(bass),0.052,1.55,0.008,[1,2.002,3.004]);
    chord.forEach((n,i)=>note(start+i*.028,pitch(n),.021,outro?3.6:1.75));
    if(outro) break;
    if(b>0 && b!==10){
      note(start+beat*2.03,pitch(bass+7),0.038,1.02,0.009);
      chord.slice(1,4).forEach((n,i)=>note(start+beat*2.66+.015*i,pitch(n),.011,.75));
      for(const j of [1,3])brush(start+j*beat,0.14,.021);
      brush(start+1.67*beat,0.06,.012);
    }
  }
  for(const [at,n] of [[2.34,76],[2.68,79],[5.96,74],[6.25,72],[11.94,71],[15.3,76],[18.9,69],[23.1,74],[27.96,71],[28.36,67],[31.3,79],[31.96,76]]) note(at,pitch(n),.022,1.5,.028);
  for(const t of ticks){
    brush(t-.09,.24,.043);
    note(t,1096,.025,.28,.001,[1,1.62,2.78,4.18]);
    note(t+.006,194,.036,.105,.002);
  }
  const out=Buffer.alloc(samples.length*2);
  for(let i=0;i<samples.length;i++){
    let s=speech[i]*1.06+samples[i];
    s+=.09*(speech[i-1702]||0)+.034*(speech[i-2580]||0);
    out.writeInt16LE(Math.round(32100*Math.tanh(s*1.12)*Math.min(1,i/500,(samples.length-i)/(hz*.32))),2*i);
  }
  writeFileSync(join(cache,"mix.pcm"),out);
  return t=>{
    const k=Math.round(t*hz); let amp=0;
    for(let i=-600;i<600;i+=6) amp+=(speech[k+i]||0)**2;
    return Math.min(1,Math.sqrt(amp/200)*5.8);
  };
}
const defaults = {
  duration: length, narration: lines,
  ticks: [0.09,2.9,6.22,9.55,10.06,10.31,10.57,10.84,11.15,11.53,12.28,15.94,19.6,23.98,28.66],
};
