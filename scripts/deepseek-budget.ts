import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { costCny, peakTime, type DeepSeekMeter, type DeepSeekModel, type DeepSeekUsage } from "../src/lib/ai/deepseek";

export type Charge = {model:DeepSeekModel; reported:string; usage:DeepSeekUsage; at:string; cny:number; peakCny:number};

// Keep a conservative reservation until usage is known. An interrupted run
// must not get a new budget when resumed. All figures are in CNY.
export class Budget {
  spent = 0;
  private booked = 0;
  private seen = new Set<string>();
  private pending = new Map<string,number>();
  constructor(readonly limit:number, private journal?:string) {
    if (!Number.isFinite(limit) || limit <= 0) throw Error("Invalid limit");
    if (journal && existsSync(journal)) {
      for (const line of readFileSync(journal,"utf8").split("\n").filter(Boolean)) {
        const {id, reserve, charge} = JSON.parse(line);
        this.seen.add(id);
        if (charge) {
          this.pending.delete(id);
          this.spent += charge.cny;
          this.booked += charge.peakCny;
        } else this.pending.set(id,reserve);
      }
    }
  }
  get committed() {
    return this.booked + [...this.pending.values()].reduce((a,b)=>a+b,0);
  }
  private write(data:object) {
    if (this.journal) appendFileSync(this.journal,JSON.stringify(data)+"\n");
  }
  forTurn(id:string,onCharge:(cost:Charge)=>void):DeepSeekMeter {
    let at:Date;
    return {
      reserve:(model,bytes,maxOutput)=>{
        if (this.seen.has(id)) throw Error("Already reserved or settled. Check the journal before resuming.");
        // Upper estimate: one token per UTF-8 byte, plus framing allowance.
        const prompt = bytes + 512;
        const reserve = costCny(model,{prompt_tokens:prompt,prompt_cache_hit_tokens:0,
          prompt_cache_miss_tokens:prompt,completion_tokens:maxOutput},true);
        if (this.committed + reserve > this.limit) throw Error("Experiment budget reached");
        at=new Date();
        this.write({id,model,reserve,at:at.toISOString()});
        this.seen.add(id);
        this.pending.set(id,reserve);
      },
      settle:(model,usage,reported)=>{
        if (!this.pending.has(id)) throw Error("Unreserved usage");
        const charge = {model,reported,usage,at:at.toISOString(),cny:costCny(model,usage,peakTime(at)),
          peakCny:costCny(model,usage,true)};
        this.write({id,charge});
        this.pending.delete(id);
        this.spent += charge.cny;
        this.booked += charge.peakCny;
        onCharge(charge);
      },
    };
  }
}
