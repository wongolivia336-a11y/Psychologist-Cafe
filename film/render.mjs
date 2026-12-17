// Run from the repository root with node --import tsx film/render.mjs.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import { turn, distance, wrap } from "../src/lib/turntable.ts";
import { score, length } from "./score.mjs";

const { createCanvas, loadImage, Path2D } = createRequire(import.meta.url)("@napi-rs/canvas");
const cache = ".audit/twelve";
mkdirSync(cache, {recursive:true});
const level = await score(cache);
const ink="#0a3832", pine="#00634e", jade="#10b48e", rose="#f775a9", blush="#feb7c9", cyan="#8fdbd8";
const paper="#f9edd1", ivory="#fff9e9", green="#b8dea4", mute="#476d60", tau=2*Math.PI;
const fps=30, W=1080,H=1920;
const proof=process.argv.includes("--proof");
const out=createCanvas(W,H), c=out.getContext("2d");
const asset=n=>loadImage("public/assets/cafe/"+n+".webp");
const [garden,cup,flower]=await Promise.all(["terrace","coffee","tulip"].map(asset));
const icons=Object.fromEntries([...readFileSync("src/components/Icon.tsx","utf8").matchAll(/  (\w+): "([^"]+)"/g)].map(([,key,path])=>[key,new Path2D(path)]));
const mark=new Path2D(readFileSync("src/app/icon.svg","utf8").match(/ d="([^"]+)"/)[1]);
const clamp=x=>Math.min(1,Math.max(0,x)), smooth=x=>clamp(x)**2*(3-2*clamp(x));
const cubic=x=>1-(1-clamp(x))**3;
const move=(t,a,b)=>smooth((t-a)/(b-a));
const span=(t,a,b,d=.32)=>move(t,a,a+d)*(1-move(t,b-d,b));
const roman=n=>n+'px Georgia', italic=n=>'italic '+n+'px Georgia';
const zh=n=>n+'px "STZhongsong", "SimSun"', ui=n=>n+'px "Microsoft YaHei", Arial', numeral=n=>n+'px "Bodoni MT", Georgia';
function local(x,y,draw,angle=0,s=1,opacity=1){
  if(opacity<=.001||s<=0)return;
  c.save();c.globalAlpha*=opacity;c.translate(x,y);c.rotate(angle);c.scale(s,s);draw();c.restore();
}
function text(str,x,y,font,col=ink,align="center",limit=W-100){
  c.font=font;c.fillStyle=col;c.textAlign=align;c.textBaseline="middle";
  c.fillText(str,x,y,limit);
}
function rect(x,y,w,h,fill,r=0,line=null) {
  c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}
  if(line){c.lineWidth=2;c.strokeStyle=line;c.stroke();}
}
function dot(x,y,r,col) {c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=col;c.fill()}
function stroke(d,col=ink,w=2){
  c.lineCap="round";c.lineJoin="round";c.strokeStyle=col;c.lineWidth=w;
  c.stroke(typeof d==="string"?new Path2D(d):d);
}
function paint(path,col) { c.fillStyle=col;c.fill(new Path2D(path)); }
function icon(id,x,y,size,color=ink){local(x-size/2,y-size/2,()=>stroke(icons[id],color,1.65),0,size/24)}
function logo(x,y,size,color=ink) {
  local(x-size/2,y-size/2,()=>{c.fillStyle=color;c.fill(mark,"evenodd");dot(47,10,5,rose)},0,size/64);
}
function copy(lines,x,y,font,leading,color=ink,width=932){
  lines.forEach((q,i)=>text(q,x,y+(i-(lines.length-1)/2)*leading,font,color,"center",width));
}
function burst(r,n,amount=.12){
  c.beginPath();
  for(let j=0;j<=240;j++){
    const a=tau*j/240,d=r*(1+amount*Math.cos(n*a));
    c.lineTo(Math.cos(a)*d,Math.sin(a)*d);
  }
  c.closePath();
}
let seed=450;
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const grain=createCanvas(404,404),g=grain.getContext("2d"), pixels=g.createImageData(404,404);
for(let i=0;i<pixels.data.length;i+=4){
  const p=random()>.51?252:43;
  pixels.data.set([p,p,Math.max(p-28,0),Math.round(random()*16)],i);
}
g.putImageData(pixels,0,0);
const stock=c.createPattern(grain,"repeat");
const seats=[
  ["Beauvoir","波伏瓦",blush,"Situated freedom","处境中的自由"],
  ["Merleau-Ponty","梅洛-庞蒂",cyan,"Body schema and habit","身体图式与习惯"],
  ["Husserl","胡塞尔",green],
  ["Lacan","拉康",blush],
  ["Žižek","齐泽克",green,"The injunction to enjoy","享受的命令"],
];

// Five abstract bookplates. Only the dial and lettering move across the table.
function bookplate(i,t){
  const bg=seats[i][2];
  c.save();
  c.shadowColor="#19392235";c.shadowBlur=18;c.shadowOffsetY=13;
  burst(178,12,.042);c.fillStyle=ivory;c.fill();c.restore();
  burst(168,12,.043);c.fillStyle=bg;c.fill();
  c.strokeStyle=ink;c.lineWidth=1.8;c.stroke();
  dot(0,0,143,paper);
  c.beginPath();c.arc(0,0,142,0,tau);c.stroke();
  local(0,0,()=>{
    if(i===0){
      dot(-45,0,68,rose);dot(45,0,68,jade);
      paint("M0 -51A68 68 0 0 1 0 51A68 68 0 0 1 0 -51",ink);
      stroke("M-95 5Q-24 -90 31 8T115 -13",ivory,4);
    }else if(i===1){
      for(let n=0;n<9;n++){
        local(0,0,()=>{
          c.beginPath();c.ellipse(0,-50,24,64,0,0,tau);c.fillStyle=n%3?jade:pine;c.fill();
        },tau*n/9+t*.12);
      }
      dot(0,0,31,blush);dot(0,0,15,ink);
    }else if(i===2){
      paint("M-80 -47L0 -89L80 -47L0 -7Z",blush);
      paint("M0 -7L80 -47L80 43L0 88Z",jade);
      stroke("M-80 -47L0 -89 80 -47 80 43 0 88 -80 43Z M-80 -47L0 -7 80 -47M0 -7V88",ink,5);
    }else if(i===3){
      local(0,0,()=>{text("“",-34,19,roman(211),ink);text("”",34,19,roman(211),jade)},-.18);
    }else{
      for(let n=0;n<7;n++)stroke("M-82 "+(-66+22*n)+"h164",pine,3);
      stroke("M-95 1L-36 65L95 -83",rose,36);
      stroke("M-100 -6L-41 58L90 -90",ink,5);
    }
  });
  for(const side of [-1,1])dot(155*side,0,4,ink);
}
function sky(t){
  const fill=930/garden.height;
  const pan=0.26+0.10*Math.sin(t*.17-.6)+.10*(1-move(t,0,2.82));
  c.drawImage(garden,-(garden.width*fill-W)*pan,0,garden.width*fill,930);
  local(0,0,()=>{
    rect(55,73,402,88,ivory,44);
    logo(107,117,58);
    text("Philosopher’s Café",155,119,italic(32),ink,"left");
    rect(843,73,182,88,ivory,44);
    dot(879,117,8,jade);
    text("12:48",955,117,roman(33));
  });
}
// Motion uses exactly the friction and spring in the app. A full flick passes
// all five index marks; each subsequent short gesture settles on the next idea.
const hops=[[9.27,0,5,5.8],[11.8,5,6,2.4],[15.48,6,5,-2.4],[19.1,5,4,-2.4]]
  .map(([start,from,to,v])=>({start,from,to,v,settle:turn(from+.72*(to-from),v,to)}));
function phase(t){
  let pos=0;
  for(const hop of hops){
    const dt=t-hop.start;
    if(dt<0)break;
    const len=hop.to-hop.from>2?1.35:.44;
    pos=dt<len ? hop.from+(hop.to-hop.from)*.72*(dt/len)**1.45 : hop.settle.position(dt-len);
  }
  return pos;
}
function rim(t,p){
  const y=775;
  c.save();c.translate(0,y);
  const arc="M-40 131 Q540 -130 1120 131";
  paint(arc+" L1120 1250 H-40 Z",paper);
  for(const dy of [0,6,13,18,23,29])local(0,dy,()=>stroke(arc,dy?"#37725b5e":ink,dy?1.1:2.8));
  const rot=.252;
  for(let j=-38;j<=38;j++){
    const a=(j/13-(p%1))*rot;
    const x=540+1440*Math.sin(a),h=1440*(1-Math.cos(a))*.98;
    if(x<-4||x>W+4)continue;
    local(x,h,()=>stroke(j%13?"M0 7v12":"M0 1v30",j%13?"#0d463e80":ink,j%13?1.4:3),a);
  }
  for(let i=0;i<5;i++){
    const d=distance(p,i,5),a=d*rot;
    const x=540+1440*Math.sin(a),h=1440*(1-Math.cos(a))*.98,active=1-smooth(Math.abs(d));
    dot(x,h+13,9+active*8,active>.7?rose:pine);
    if(Math.abs(d)>.61)local(x,h+66,()=>text(seats[i][0],0,0,italic(32),pine,"center",229),a,1,clamp((Math.abs(d)-.61)*3));
  }
  paint("M529 -24H551L540 -3Z",ink); c.restore();
}
function gardenTable(t,p){
  sky(t);
  const select=move(t,8.75,9.45)*(1-move(t,28.32,29.1));
  const pl=move(t,8.7,9.35)*(1-move(t,28.0,28.78));
  // Stationery cut-outs lie on the table, with no stretching or image morphs.
  const x=515-410*select;
  const edge="M-46 755 Q540 555 1126 755";
  paint(edge+"V968H-46Z","#e6d9ae");
  stroke(edge,ink,2.2);
  stroke("M-30 766 Q540 572 1110 766","#709b79",2);
  c.save();c.fillStyle="#4c774832";
  c.beginPath();c.ellipse(x,730+32*select,297-77*select,43,0,0,tau);c.fill();
  c.beginPath();c.ellipse(938,764,100,18,0,0,tau);c.fill();c.restore();
  local(943+18*(1-select),520,()=>c.drawImage(flower,-140,-280,280,560),.05,.96);
  local(x,554+69*select,()=>{
    c.drawImage(cup,-332,-221,664,443);
    for(let k=0;k<2;k++){
      const u=wrap(.49*t+k*.52,1);
      local(-86+k*52,-208-u*129,()=>stroke("M0 0C-48 -54 49 -64 7 -124",ivory,5),-.15,1,.85*Math.sin(Math.PI*u));
    }
  },-.045,1-.25*select+.16*(1-move(t,0,2.8)));
  if(pl>0)for(let i=0;i<5;i++){
    const d=distance(p,i,5);
    if(Math.abs(d)>1.58)continue;
    local(540+d*494,503+d*d*79+30*(1-pl),()=>bookplate(i,t),.19*d-.04,pl*(1-.23*Math.abs(d)),pl*(1-smooth(Math.abs(d)*.86)));
  }
  rim(t,p);
}
function label(t,p){
  const current=wrap(Math.round(p),5), delta=distance(p,current,5);
  const [name,cn]=seats[current];
  const a=span(t,9,28.6,.4);
  local(540,929,()=>{
    icon("back",-419,38,48);local(419,38,()=>icon("back",0,0,48),Math.PI);
    local(590*delta,0,()=>{
      text(name,0,-19,italic(78),ink,"center",726);
      text(cn,0,60,zh(38),pine);
    },delta*.18,1,1-smooth(Math.abs(delta)*2));
  },0,1,a);
}

function appear(t,start,end,draw,fade=.31) {
  const v=span(t,start,end,fade);
  if(v>0)local(540,0,()=>draw(cubic((t-start)/.6)),0,1,v);
}
function inkWave(t,x,y,width,height) {
  // Adjacent columns trail the narrator's volume by a few milliseconds.
  for(let n=-38;n<=38;n++){
    const d=n/38, a=level(t-.32*Math.abs(d));
    const contour=(1-d*d)**2*(.52+.22*Math.sin(10*d-t*6)+.5*a);
    const h=Math.round((.22+a*.78)*contour*height/11);
    for(let m=0;m<=h;m++){
      const v=m/(1+h);
      dot(x+d*width/2,y-11*m,2.6+(1-v)*1.46,v>.73?rose:n%5?pine:jade);
    }
  }
}
function voice(t){
  const a=span(t,3.015,6.46,.24);
  local(540,0,()=>{
    rect(-464,935,928,422,"#bce8d8",55);
    text("YOU   /   你",362,1006,ui(30),pine,"right");
    copy(["Why am I checking","work messages again?"],0,1149,roman(68),90);
    text("我怎么又点开工作群了？",0,1281,zh(49),ink);
    inkWave(t,0,1565,848,166);
    dot(0,1689,77,ink);icon("mic",0,1689,64,ivory);
    text("Voice", -152,1689,italic(40),pine,"right");
    text("语音",152,1689,zh(36),pine,"left");
  },0,1,a);
}
function opening(t){
  appear(t,-.36,3.04,u=>{
    text("L U N C H    B R E A K",0,953,ui(34),pine);
    local(0,1186,()=>{
      text("12",-78,2,numeral(363),ink,"center",470);
      text("min",195,70,italic(99),pine);
      local(274,-92,()=>{
        burst(29,7,.19);c.fillStyle=rose;c.fill();
      },t*.75,.7+.3*smooth(t/.4));
      local(-21,0,()=>{
        c.setLineDash([2330]);c.lineDashOffset=2330*(1-move(t,.5,1.84));
        stroke("M236 -153 C-34 -258 -433 -153 -369 39 C-306 241 300 219 353 40 C405 -136 104 -221 -99 -157",jade,5);
      },-.1,1,.88);
    },0,1-.08*(1-u));
    const count=1-move(t,2.56,3.24);
    local(0,1430,()=>{
      for(let i=0;i<12;i++){
        const x=-330+60*i;
        stroke("M"+x+" -11v22",i/12<move(t,-.1,2.4)?pine:"#26766149",6);
      }
      dot(-330+660*move(t,-.1,2.4),0,13,rose);
    },0,count);
    text("午休还剩十二分钟。",0,1586,zh(63));
    text("Twelve minutes left.",0,1696,italic(48),pine);
  });
  voice(t);
  appear(t,6.42,9.05,u=>{
    logo(0,966,115);
    copy(["Philosopher’s","Café"],0,1222,italic(124),137,ink);
    text("在  场",0,1450,zh(61));
    stroke("M-230 1448H-126 M126 1448H230",pine,2);
    text("带着问题，去趟咖啡馆。",0,1627,zh(45),pine);
    text("I take the question to a café.",0,1722,italic(42),pine);
  });
  appear(t,9.02,12.1,u=>{
    copy(["One swipe.","A different question."],0,1261,italic(77),105,ink);
    text("轻轻一拨，换个问法。",0,1471,zh(48),pine);
    const f=move(t,9.45,10.87);
    stroke("M-242 1665Q0 1600 242 1665",pine,2);
    stroke("M-207 1627L-242 1665L-187 1683",pine,3);
    dot(230-460*f,1663-32*4*f*(1-f),25,rose);
  });
}
const chapter=[
  {start:12.05,end:15.92,seat:1, en:["What did my thumb","know before I did?"],cn:"拇指比我先知道了什么？"},
  {start:15.9,end:19.55,seat:0, en:["Who gets to decide","when my break begins?"],cn:"谁能决定，我几时能休息？"},
  {start:19.54,end:24.46,seat:4, en:["When did relaxing","become another job?"],cn:"从什么时候起，休息也成了任务？"},
];
function chapters(t){
  for(const [i,part] of chapter.entries()){
    appear(t,part.start,part.end,u=>{
      const spec=seats[part.seat];
      local((1-u)*(i===0?110:-110),0,()=>{
        text("0"+(i+1)+"    /    03",0,1120,ui(34),pine);
        stroke("M-208 1121H-106 M106 1121H208","#6b8979",1.5);
        copy(part.en,0,1293,roman(72),101,ink,955);
        text(part.cn,0,1487,zh(51),ink);
      });
      const pop=cubic((t-part.start-.5)/.48);
      const tap=i===2?span(t,23.74,24.19,.2):0;
      local(0,1683+48*(1-pop),()=>{
        rect(-453,-74,906,148,tap>.4?spec[2]:ivory,62,"#0a382f54");
        icon("book",-352,0,59);
        text(spec[3],-275,-22,italic(41),pine,"left",579);
        text(spec[4],-274,31,zh(32),pine,"left");
        icon("next",359,0,40);
        if(i===2 && t>23.45){
          const v=move(t,23.45,24.32);
          local(-351,0,()=>{
            c.beginPath();c.arc(0,0,35+100*v,0,tau);c.lineWidth=5;c.strokeStyle=rose;c.stroke();
            dot(0,0,22,rose);
          },0,1,1-v);
        }
      },0,1-.035*tap,pop);
    });
  }
}
function sheet(t){
  const u=cubic((t-23.98)/.69),v=move(t,28.13,28.89);
  if(u===0||v===1)return;
  local(540,(1-u+v)*1480,()=>{
    rect(-540,564,1080,1450,ivory,88,ink);
    rect(-61,595,122,8,"#bbccba",5);
    text("Sources   /   参考资料",0,702,ui(38),pine);
    stroke("M-449 774H449","#46635365",2);
    text("Slavoj Žižek",0,895,roman(51));
    text("You May!",0,1050,italic(134));
    text("《你可以！》   ·   1999",0,1184,zh(43),pine);
    rect(-395,1273,790,4,green,2);
    text("Reading guide   /   章节导读",0,1369,ui(32),pine);
    copy(["Even permission to enjoy yourself","can start to sound like an order."],0,1498,roman(47),68);
    text("连「尽情享受」也可能听成一道命令。",0,1620,zh(40));
    icon("book",-345,1775,51,pine);
    text("轻点书本，读到出处。",18,1776,zh(37),pine);
    icon("next",345,1775,42,pine);
  });
}
function closing(t){
  if(t<28.52)return;
  const v=move(t,28.52,29.32);
  local(540,24*(1-v),()=>{
    logo(0,970,133);
    text("Philosopher’s Café",0,1141,italic(96));
    text("在  场",0,1264,zh(53),pine);
    text("Philosophy, on my coffee break.",0,1445,roman(52));
    text("给哲学一杯咖啡的时间。",0,1540,zh(51));
    rect(-388,1642,776,106,ink,53);
    text("psychologist-cafe.vercel.app",-16,1694,ui(40),ivory,"center",655);
    icon("next",317,1695,38,ivory);
  },0,1,v);
}
function frame(t){
  c.fillStyle=paper;c.fillRect(0,0,W,H);
  const p=phase(t);
  gardenTable(t,p);
  label(t,p);
  opening(t);
  chapters(t);
  sheet(t);
  closing(t);
  c.fillStyle=stock;c.fillRect(0,0,W,H);
}
const thumbs=createCanvas(4*270,2*480),contact=thumbs.getContext("2d");
for(const [i,t] of [1.9,4.65,7.9,11.49,13.98,17.9,21.85,26.5].entries()){
  frame(t);contact.drawImage(out,(i%4)*270,Math.floor(i/4)*480,270,480);
  if(i===4)writeFileSync(join(cache,"poster.png"),out.toBuffer("image/png"));
}
writeFileSync(join(cache,"proof.png"),thumbs.toBuffer("image/png"));
if(!proof){
  const encoder=spawn(process.env.FFMPEG_BIN||"ffmpeg",[
    "-hide_banner","-loglevel","error","-nostdin","-y",
    "-f","rawvideo","-s",W+"x"+H,"-pix_fmt","rgba","-r",String(fps),"-i","pipe:0",
    "-f","s16le","-ar","24000","-ac","1","-i",join(cache,"mix.pcm"),
    "-c:v","libx264","-preset","veryfast","-threads","5","-crf","18","-pix_fmt","yuv420p",
    "-af","volume=1.6dB","-c:a","aac","-b:a","160k","-ar","48000","-movflags","+faststart",join(cache,"Twelve-Minutes.mp4"),
  ],{stdio:["pipe","ignore","inherit"],windowsHide:true});
  const finished=once(encoder,"close");
  for(let j=0;j<length*fps;j++){
    frame(j/fps);
    if(!encoder.stdin.write(out.data()))await once(encoder.stdin,"drain");
    if(j%150===0)console.log(j,"of",length*fps);
  }
  encoder.stdin.end();
  if((await finished)[0]!==0)throw Error("Encoding failed");
}
