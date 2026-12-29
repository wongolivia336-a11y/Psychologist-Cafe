// Offline, two-phase listening test. Never send a grading key to the model.
import { randomInt } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { cases } from "./free-cases";
import { PERSONAS } from "../src/lib/personas";

const letters: Record<string,string> = {
  husserl:"H", "merleau-ponty":"M", lacan:"L", beauvoir:"B", zizek:"Z",
};
type Row = {case:number; guest:string; content:string; answer:string; round:number; mode:string;
  provider:string; charge:{model:string; reported:string}};
type Key = {version:number; guest:string; topic:number; round:number};
const read = (file:string) => readFileSync(file,"utf8").trim();
const [action, folder, ...paths] = process.argv.slice(2);
const save = (file:string, data:unknown) =>
  writeFileSync(folder + "/" + file, JSON.stringify(data,null,2) + "\n",{flag:"wx"});

function prepare(path:string, version:number) {
  const rows:Row[] = read(path).split(/\r?\n/).map(s=>JSON.parse(s));
  const ids = new Set(cases.flatMap((_, i) => PERSONAS.flatMap(g =>
    [1,2,3].map(n => [i+1,g.id,n].join("/")))));
  const deck = rows.map(r=>{
    if(!ids.delete([r.case,r.guest,r.round].join("/")) || r.content !== cases[r.case-1][r.round-1]
      || !r.answer.trim() || r.mode !== "live" || r.provider !== "deepseek"
      || r.charge.model !== "deepseek-flash" || r.charge.reported !== "deepseek-flash")
      throw Error("Incomplete or mismatched experiment");
    const answer = r.answer.replace(/(?:西蒙娜[· ]?)?波伏[瓦娃]|(?:莫里斯[· ]?)?梅洛[-· ]?庞蒂|胡塞尔|拉康|齐泽克|(?:Edmund |Maurice |Simone de |Jacques |Slavoj )?(?:Husserl|Merleau[- ]Ponty|Beauvoir|Lacan|[ZŽ]i[zž]ek)/gi,"…")
      .replace(/\[\d+\]/g,"").replace(/《[^》]+》/g,"《…》").replace(/\s+/g," ").trim();
    const key:Key = {version,guest:letters[r.guest],topic:r.case,round:r.round};
    return {answer,key};
  });
  if(ids.size) throw Error("Missing replies");
  return deck;
}

if (action === "prepare" && paths.length === 2) {
  const all = paths.flatMap(prepare);
  mkdirSync(folder,{recursive:true});
  for (const round of [1,2,3]) {
    const deck = all.filter(r=>r.key.round===round);
    for(let i=deck.length-1;i>0;i--){
      const j=randomInt(i+1);
      [deck[i],deck[j]]=[deck[j],deck[i]];
    }
    save("round-"+round+".json",deck.map(({answer,key},i)=>({id:i+1,topic:key.topic,answer})));
    save("key-"+round+".json",deck.map(r=>r.key));
  }
} else if(action === "grade" && /^[123]$/.test(paths[0])) {
  const round=paths[0];
  const guesses=read(folder+"/guesses-"+round+".txt").replace(/\s/g,"");
  const key:Key[]=JSON.parse(read(folder+"/key-"+round+".json"));
  if (key.length!==guesses.length || /[^HMLBZ]/.test(guesses)) throw Error("One independent choice per reply required");
  const scores=key.map((k,i)=>({...k,id:i+1,guess:guesses[i],correct:k.guest===guesses[i]}));
  save("scores-"+round+".json",scores);
  for(const version of [0,1]){
    const group=scores.filter(s=>s.version===version);
    console.log({version,correct:group.filter(s=>s.correct).length,total:group.length});
    const names=Object.values(letters);
    console.table(Object.fromEntries(names.map(g=>[g,Object.fromEntries(names.map(h=>
      [h,group.filter(x=>x.guest===g && x.guess===h).length]))])));
  }
} else throw Error("prepare <new folder> <baseline.jsonl> <candidate.jsonl> or grade <folder> <round>");
