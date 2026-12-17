// Record the running web app. The local transport replays only the selected
// recorded replies. The table, chat, scrolling, citations and links are the site.
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import { browser } from "./browser.mjs";

const out = ".audit/round";
const proof = process.argv.includes("--proof");
const edition = process.argv.includes("--edition");
const base = process.env.CAFE_URL || "http://127.0.0.1:3237";
const {question,replies} = JSON.parse(readFileSync("film/takes.json","utf8"));
const width = 450, height = 800, scale = 1080 / width;
const p = await browser(out,width,height,scale);
const { call, evaluate, capture, wait } = p;
const info = {};
const at = selector => 'Array.from(document.querySelectorAll('+JSON.stringify(selector)+')).at(-1)';
const rect = selector => evaluate('('+at(selector)+').getBoundingClientRect().toJSON()');
const mouse = (type,x,y) => call("Input.dispatchMouseEvent", {
  type,x,y,button:"left",buttons:type==="mouseReleased"?0:1,clickCount:1,
});
async function click(selector) {
  const r = await rect(selector);
  const x=r.x+r.width/2,y=r.y+r.height/2;
  await mouse("mousePressed",x,y);
  await mouse("mouseReleased",x,y);
  return [x*scale,y*scale];
}
const ease=t=>t*t*(3-2*t);
async function swipe(name,step,home=false) {
  const x0=width*(step>0?.665:.335);
  const y=height*(home?.45:.233);
  const end=width*(step>0?.335:.665);
  const count=proof?5:26;
  await mouse("mousePressed",x0,y);
  // Move one seat. Pause at detents to allow the native spring to take over.
  for(let i=1;i<=count;i++){
    const x=x0-step*108*.96*ease(i/count);
    await mouse("mouseMoved",x,y);
    await evaluate("new Promise(r=>requestAnimationFrame(()=>r(true)))");
    if(!proof) await capture(name+i,"jpeg");
  }
  await sleep(110);
  await mouse("mouseReleased",end,y);
  await wait('document.querySelector(".round-table").dataset.moving==="false"');
  await sleep(300);
  await capture(name+"end");
  console.log(name,await evaluate('document.querySelector(".seat-name select").value'));
}
const first = css=>evaluate('('+at(css)+')?.innerText');
const event = (name,data)=>"event: "+name+"\ndata: "+JSON.stringify(data)+"\n\n";

async function shoot(){
  await call("Fetch.enable",{patterns:[{urlPattern:base+"/api/chat",requestStage:"Request"}]});
  let paused;
  p.on("Fetch.requestPaused",data=>{paused=data});
  await p.goto(base+"/en");
  await capture("beauvoir");
  // A quick browse and then the deliberate three-seat conversation.
  await swipe("intro",1,true);
  for(const [i,take] of replies.entries()){
    const id=take.id;
    if(i) await swipe("turn"+i+"-",-1);
    assert.equal(await evaluate('document.querySelector(".seat-name select").value'),id);
    await click("textarea");
    const parts=i||proof ? [question] : question.match(/.{1,3}/gu);
    for(const [j,text] of parts.entries()){
      await call("Input.insertText",{text});
      if(!i && !proof) await capture("type"+j,"jpeg");
    }
    await sleep(180);
    await capture("draft"+i);
    const send=await click(".send");
    for(let j=0;j<100&&!paused;j++) await sleep(30);
    assert(paused,"The app did not send a request");
    const msg=JSON.parse(paused.request.postData);
    assert.equal(msg.personaId,id);
    assert.deepEqual(msg.messages.map(({role,content})=>({role,content})),[{role:"user",content:question}]);
    assert.equal(msg.language,"en");
    await sleep(500);
    await capture("asking"+i);
    const sse=event("text",{text:take.answer})+
      (take.sources.length?event("sources",take.sources):"")+event("done",{mode:take.mode,provider:"llama.cpp"});
    await call("Fetch.fulfillRequest",{requestId:paused.requestId,responseCode:200,
      responseHeaders:[{name:"Content-Type",value:"text/event-stream; charset=utf-8"}],
      body:Buffer.from(sse).toString("base64")});
    paused=null;
    await wait('document.querySelector(".thread").getAttribute("aria-busy")==="false"');
    await sleep(440);
    assert.equal(await first(".answer .theirs"),take.answer);
    const thread=await rect(".thread"),mine=await rect(".mine"),bubble=await rect(".answer .theirs");
    info[i]={send,thread,mine,bubble};
    console.log(id,"question",Math.round(mine.top),"reply",Math.round(bubble.y),Math.round(bubble.bottom),"range",Math.round(thread.top),Math.round(thread.bottom));
    await capture("answer"+i);
  }
  const book=await rect(".source-link");
  info.book=book;
  console.log("book",book);
  if (!proof) await call("Animation.setPlaybackRate",{playbackRate:0.01});
  await click(".source-link");
  await wait('!!document.querySelector("dialog[open]")');
  if (!proof){
    for(let i=0;i<15;i++){
      await evaluate('document.getAnimations().forEach(a=>{a.pause();a.currentTime='+i*21+'})');
      await capture("open"+i,"jpeg");
    }
    await evaluate('document.getAnimations().forEach(a=>{if(a.effect.getTiming().iterations===1)a.finish()})');
    await call("Animation.setPlaybackRate",{playbackRate:1});
  }
  await sleep(400);
  await capture("sources");
  const max=await evaluate('document.querySelector("dialog").scrollHeight-innerHeight');
  console.log("scroll range",max);
  const n=proof?1:23;
  for(let i=1;i<=n;i++){
    await evaluate('document.querySelector("dialog").scrollTop='+max*ease(i/n));
    if(!proof)await capture("scroll"+i,"jpeg");
  }
  info.link=await rect("a.small-link");
  info.guide=await rect("article.reading");
  console.log("link",info.link);
  writeFileSync(out+"/geometry.json",JSON.stringify(info,null,2));
  await capture("guide");
  const url=await evaluate('('+at("a.small-link")+').href');
  assert.equal(url,"https://www.lacan.com/zizek-youmay.htm");
  if(edition){
    await click("a.small-link");
    await p.follow(url);
    await wait('document.body && /You May/i.test(document.body.innerText) && document.readyState === "complete"');
    console.log("edition",await evaluate("[document.title,location.href]"));
    await capture("article");
  }
}
try {await shoot()} finally {await p.close()}
