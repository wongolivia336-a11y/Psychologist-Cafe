// A cut of screen captures, the previous film's sign-off and a narrated score.
// Run from the app root after capture.mjs. Nothing here is mounted by the app.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { score } from "./score.mjs";
import * as soundtrack from "./narration.mjs";
const { duration, narration }=soundtrack;
const { createCanvas, loadImage, Path2D }=createRequire(import.meta.url)("@napi-rs/canvas");
const base=".audit/round", output=join(base,"exports");
mkdirSync(output,{recursive:true});
const size=1080,height=1920,fps=30;
const canvas=createCanvas(size,height), c=canvas.getContext("2d");
const file=f=>join(base,f);
const ffmpeg=process.env.FFMPEG_BIN||"ffmpeg";
const geometry=JSON.parse(readFileSync(file("geometry.json"),"utf8"));
const level=await score(base,soundtrack);
const outro=await loadImage(execFileSync(ffmpeg,["-nostdin","-loglevel","error","-ss","31.45","-i","docs/Twelve-Minutes.mp4","-frames:v","1","-f","image2pipe","-vcodec","png","pipe:1"],{maxBuffer:12e6,windowsHide:true}));
const article=await loadImage(file("article.png"));
const ink="#0a342e",green="#046957",jade="#10b48e",aqua="#8fdbd8",rose="#f775a9",paper="#f9edd1",pink="#feb7c9";
const ivory="#fff8e7", white="#fff",tau=Math.PI*2;
const serif=n=>n+"px Georgia", italic=n=>"italic "+serif(n);
const ui=n=>n+'px "Microsoft YaHei",Arial', ch=n=>n+'px "STZhongsong","SimSun"';
const clamp=v=>Math.max(0,Math.min(1,v));
const smooth=v=>clamp(v)**2*(3-2*clamp(v));
const ramp=(t,a,b)=>smooth((t-a)/(b-a));
const windowAt=(t,a,b,d=.16)=>ramp(t,a,a+d)*(1-ramp(t,b-d,b));
const translate=(x,y,draw,zoom=1,a=1,turn=0)=>{
  if(a<=0)return;
  c.save();c.translate(x,y);c.scale(zoom,zoom);c.rotate(turn);c.globalAlpha*=a;draw();c.restore();
};
function text(words,x,y,font,color=ink,align="center",max=1010){
  c.fillStyle=color;c.font=font;c.textAlign=align;c.textBaseline="middle";
  c.fillText(words,x,y,max);
}
function box(x,y,w,h,color,r=0){
  c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
}
function dot(x,y,r,color){
  c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
}
function pen(path,col,w){
  c.strokeStyle=col;c.lineWidth=w;c.lineCap="round";c.lineJoin="round";c.stroke(new Path2D(path));
}
function star(x,y,r,angle=0,col=rose){
  translate(x,y,()=>{
    for(let i=0;i<8;i++) {
      c.rotate(tau/8);box(-r*.145,-r,r*.29,r*2,col,r*.15);
    }
  },1,1,angle);
}
function stamp(t,x,y,a,b){
  const age=ramp(t,a,b);
  if(age<=0||age>=1)return;
  translate(x,y,()=>{
    c.beginPath();c.arc(0,0,19+age*53,0,tau);
    c.lineWidth=6*(1-age)+2;c.strokeStyle=rose;c.stroke();
    dot(0,0,21-age*5,ivory);dot(0,0,15-age*4,rose);
  },1,Math.sin(age*Math.PI)**.72);
}
function trace(x,y,w,f,col=rose){
  if(f<=0)return;
  c.save();c.translate(x,y);
  c.beginPath();c.rect(-8,-20,(w+16)*f,40);c.clip();
  pen("M0 3 Q"+w*.42+" -4 "+w+" 0",col,6);
  c.restore();
}
function swipe(t,start,reverse,y){
  const u=(t-start)/.867,k=reverse?-1:1;
  if(u<-.15||u>1.13)return;
  const a=windowAt(u,-.15,1.13,.17),x=540+178*k;
  translate(x,y,()=>{
    const d=-249*k;
    for(let i=21;i>=0;i--){
      const f=smooth(u-i/47);
      c.globalAlpha=a*(1-i/22)*.72;
      dot(d*f,-17*Math.sin(f*Math.PI),10-i*.3,rose);
    }
    c.globalAlpha=a;
    const f=smooth(u);
    dot(d*f,-17*Math.sin(f*Math.PI),26,ivory);
    dot(d*f,-17*Math.sin(f*Math.PI),19,rose);
  },1,a);
}

// Each photographed state is held for reading. Advance every original frame of
// the drag and sheet, removing server latency and the time between takes.
const shots=[
  [0,"beauvoir"], [.26,"intro",26], [1.13,"introend"],
  [2.58,"type",20,0,3], [4.58,"draft0"], [5.87,"asking0"], [6.58,"answer0"],
  [12.27,"turn1-",26], [13.14,"turn1-end"], [13.75,"asking1"], [14.54,"answer1"],
  [18.99,"turn2-",26], [19.86,"turn2-end"], [20.39,"asking2"], [21.02,"answer2"],
  [27.52,"open",15,0], [28.02,"sources"], [29.96,"scroll",23], [30.73,"guide"],
];
const cache=new Map();
async function get(name){
  if(!cache.has(name)){
    if(cache.size>=5)cache.delete(cache.keys().next().value);
    const img=await loadImage(file(name));
    if(img.width!==size||img.height!==height)throw Error("Check capture dimensions "+name);
    cache.set(name,img);
  }
  return cache.get(name);
}
async function shotAt(t){
  const [start,id,count,first=1,hold=1]=shots.findLast(([a])=>t>=a);
  const n=Math.min(count-1,Math.floor((t-start)*fps/hold+.0001));
  return get(count?id+(n+first)+".jpg":id+".png");
}
function intro(t,cn){
  // Keep the recorded platter in view above the editorial title strip.
  box(0,1280,1080,640,paper);
  box(0,1280,1080,2,"#0a342e55");
  const v=ramp(t,2.13,2.54);
  translate(0,-120*v,()=>{
    text("12",291,1508,'258px "Bodoni MT",Georgia');
    text("min",484,1558,italic(82),green);
    star(494,1427,33,t*.8);
    text(cn?"午休还剩":"LEFT ON MY",790,1469,cn?ch(51):ui(35),ink);
    text(cn?"十二分钟。":"LUNCH BREAK",790,1549,cn?ch(51):ui(35),ink);
    translate(338,1510,()=>{
      c.setLineDash([1770]);c.lineDashOffset=1770*(1-ramp(t,.08,1.34));
      pen("M240 -100 C-5 -212 -355 -117 -237 63 C-121 228 369 90 202 -79 Q165 -111 49 -121",jade,5);
    },1,1,-.085);
    text(cn?"同一个问题，换三个人聊。":"One question. Three minds.",540,1765,cn?ch(57):italic(69),ink);
    for(let i=0;i<12;i++)box(310+41*i,1850,5,21,i<12*ramp(t,0,2.1)?green:"#ced3b7",3);
  },1,1-v);
}
function question(t,cn,img){
  box(0,1280,1080,333,paper);
  box(0,1280,1080,2,"#0a342e55");
  const v=ramp(t,2.13,2.54);
  translate(540,1425+24*(1-v),()=>{
    text(cn?"明明能休息了，":"I’m free to relax.",0,-53,cn?ch(61):italic(65));
    text(cn?"手怎么又摸到了手机？":"So why is my hand on my phone?",0,36,cn?ch(61):serif(55),green,"center",990);
  },1,v);
  // The lower part of the original home capture contains the actual typing.
  const y=t<2.58?1600:t<3.51?1610:t<4.11?1593:1574;
  c.drawImage(img,0,y,size,height-y,0,y,size,height-y);
}
function underline(t){
  trace(90,1231,378,ramp(t,8.06,8.62));
  trace(562,1299,296,ramp(t,9.38,9.93));
  trace(90,1369,97,ramp(t,9.92,10.10));
}
function camera(t,img){
  const zoom=windowAt(t,11.82,13.64,.49)+windowAt(t,18.50,20.44,.5);
  const book=windowAt(t,25.96,27.62,.49);
  const link=windowAt(t,30.28,33.08,.73);
  const pivotX=540-450*book-400*link,pivotY=520+1190*book+1397*link;
  const mag=1+.20*zoom+.17*book+.13*link;
  translate(pivotX,pivotY,()=>{
    c.translate(-pivotX,-pivotY);
    c.drawImage(img,0,0);
    if(t>=6.58&&t<12.27)underline(t);
    if(t>=14.54&&t<18.99){
      trace(569,1351,220,ramp(t,15.52,16.09));
      trace(86,1420,463,ramp(t,16.25,17.04));
    }
    if(t>=21.02&&t<27.52){
      trace(90,1568,497,ramp(t,22.21,23.54));
      const f=ramp(t,26.02,26.93);
      translate(82,1656,()=>{
        c.setLineDash([460]);c.lineDashOffset=460*(1-f);
        pen("M32 -31 C-59 -80 -75 77 24 37 C65 23 62 -24 17 -30",jade,5);
      },1,f);
      stamp(t,76,1655,27.08,27.60);
    }
    if(t>=28.02&&t<29.96)trace(52,510,583,ramp(t,28.47,29.24));
    if(t>=30.73){
      const f=windowAt(t,30.79,32.8,.34);
      trace(49,1698,222,ramp(t,30.91,31.68));
      const z=1.1+f*.69;
      translate(380,1463+56*(1-f),()=>{
        c.shadowBlur=23;c.shadowColor="#17392f3d";c.shadowOffsetY=12;
        box(-179*z,-84*z,358*z,168*z,ivory,32);
        c.shadowColor="transparent";
        c.beginPath();c.roundRect(-179*z,-84*z,358*z,168*z,32);c.clip();
        c.drawImage(img,16,1640,358,168,-179*z,-84*z,358*z,168*z);
        trace(-144*z,-31*z,215*z,ramp(t,30.96,31.67));
        stamp(t,-33*z,34*z,32.01,32.53);
      },1,f);
    }
    swipe(t,.26,false,992);
    swipe(t,12.27,true,521);
    swipe(t,18.99,true,521);
    // Repeated sends are condensed. The same question remains in every take.
  },mag);
}

// Captions sit outside the conversation bubbles. Splitting on a spoken pause
// keeps each subtitle legible on a phone even with the sound off.
const ends=[2.35,5.82,7.85,11.82,14.56,18.54,20.56,24.35,26.13,28.37,32.31,35.67,39.57];
const breaks={
  3:[9.58,"The first notices my hand.","It moves before I even think.","第一位注意到我的手。","我还没想，它就动了。"],
  5:[16.37,"Now it’s about time.","Who’s waiting for me to reply?","这次聊到了时间。","谁在等我回复？"],
  10:[29.84,"A reading note.","Then a link to the essay.","先读一则札记。","再顺着链接去看原文。"]
};
function caption(t,cn){
  const n=narration.findIndex(([at],i)=>t>=at-.07&&t<ends[i]);
  if(n<2||n>=11)return;
  const [at,en,zh]=narration[n];
  const br=breaks[n],index=br?(t<br[0]?1:2):0;
  const copy=br?br[index+(cn?2:0)]:(cn?zh:en);
  const visible=windowAt(t,at-.07,ends[n],.12);
  const top=n===10&&t>=29.84||n===9;
  const y=top?193:1751;
  const lines=n===7&&!cn?["Am I checking to see if","I’m enjoying myself enough?"]:[copy];
  const font=cn?ch(51):italic(52);
  if(n<=8){
    translate(540,1760+12*(1-visible),()=>{
      lines.forEach((s,i)=>text(s,0,(i-(lines.length-1)*.5)*59,font,ivory,"center",917));
    },1,visible);
    return;
  }
  c.font=font;
  const w=Math.min(981,Math.max(...lines.map(s=>c.measureText(s).width))+122);
  const h=lines.length===2?159:110;
  translate(540,y+(1-visible)*14,()=>{
    box(-w/2,-h/2+6,w,h,"#0428272d",27);
    box(-w/2,-h/2,w,h,ink,27);
    star(-w/2+39,0,15,t*.47,n%2?pink:aqua);
    lines.forEach((s,i)=>text(s,17,(i-(lines.length-1)*.5)*59,font,ivory,"center",w-99));
  },1,visible);
}
function footer(t,cn){
  if(t<5.87||t>=26.34)return;
  const a=ramp(t,5.87,6.04)*(1-ramp(t,25.91,26.34));
  const which=t<12.7?0:t<19.42?1:2;
  const names=cn?["梅洛-庞蒂","波伏瓦","齐泽克"]:["Merleau-Ponty","Beauvoir","Žižek"];
  translate(0,(1-a)*302,()=>{
    box(0,1632,1080,310,ink);
    for(let i=0;i<3;i++){
      const x=39+338*i;
      box(x,1632,326,7,i<which?jade:i===which?rose:"#3c7666");
    }
    text("0"+(which+1)+"   /   03",72,1684,ui(29),pink,"left");
    for(let j=-13;j<=13;j++){
      const h=5+28*level(t-Math.abs(j)*.021)*(1-Math.abs(j)/14);
      box(538+11*j,1685-h/2,5,h,aqua,3);
    }
    text(names[which],1004,1684,cn?ch(34):serif(32),aqua,"right");
  });
}
function source(t,cn){
  const u=ramp(t,32.59,33.05);
  if(u===0)return;
  translate(0,1920*(1-u),()=>{
    box(0,0,1080,1920,paper);
    c.drawImage(outro,0,0,810,614,0,0,1080,818);
    box(-40,587,1160,1470,paper,102);
    text("F R O M    T H E    A R C H I V E",540,703,ui(30),green);
    box(74,773,932,515,white,15);
    // The source page itself, cropped to publication, date, title and byline.
    c.drawImage(article,664,108,652,266,87,839,906,370);
    box(160,1309,760,2,green);
    text("lacan.com  /  zizek-youmay.htm",540,1388,serif(41),green);
    const v=ramp(t,33.38,34.51);
    trace(394,1168,288,v,jade);
    text(cn?"《你可以！》":"You May!",540,1573,cn?ch(103):italic(111));
    text(cn?"一九九九年三月":"March 1999",540,1716,cn?ch(56):serif(62),green);
    star(873,1512,35,t*.62);
  });
}
function finish(t){
  const f=ramp(t,35.68,36.50);
  if(f===0)return;
  translate(0,0,()=>{
    c.drawImage(outro,0,0,size,height);
    const r=ramp(t,36.83,38.5);
    trace(452,1318,177,r,jade);
    for(let j=-18;j<=18;j++){
      const d=j/18,v=level(t-.21*Math.abs(d));
      const h=(1-d*d)*(13+v*38);
      box(540+13*j,1825-h/2,5,h,j%5?green:rose,3);
    }
  },1,f);
}
async function frame(t,cn){
  const img=await shotAt(t);
  if(t<5.87){
    c.drawImage(img,0,0);
    swipe(t,.26,false,992);
    if(t<2.54)intro(t,cn);
    if(t>=2.15)question(t,cn,img);
    stamp(t,...geometry[0].send,5.47,5.91);
  }else{
    if(t<33.06)camera(t,img);
    footer(t,cn);
    caption(t,cn);
    source(t,cn);
    finish(t);
  }
}
function srtStamp(seconds){
  return "00:00:"+seconds.toFixed(3).padStart(6,"0").replace(".",",");
}
function subtitles(cn){
  return narration.flatMap(([start,en,zh],i)=>{
    const b=breaks[i];
    return b?[[start,b[0],b[cn?3:1]],[b[0],ends[i],b[cn?4:2]]]:[[start,ends[i],cn?zh:en]];
  }).map(([a,b,line],i)=>(i+1)+"\n"+srtStamp(a)+" --> "+srtStamp(b)+"\n"+line+"\n").join("\n");
}
async function cover(cn,key){
  const H=cn?1440:1920,dy=cn?0:212;
  box(0,0,size,H,paper);
  const mark=new Path2D(readFileSync("src/app/icon.svg","utf8").match(/ d="([^"]+)"/)[1]);
  const band=112+dy;
  translate(50,band-92,()=>{ c.fillStyle=ink;c.fill(mark,"evenodd");dot(47,10,5,rose); },1.16);
  text("Philosopher’s Café",145,band-54,italic(55),ink,"left");
  text("12:48",1010,band-54,serif(45),ink,"right");
  dot(870,band-54,10,jade);
  for(let i=0;i<3;i++){
    const pic=await get("answer"+i+".png");
    c.drawImage(pic,360,100,360,532,360*i,band,360,532);
    if(i)box(360*i-3,band,6,532,paper);
  }
  translate(0,band+493,()=>{
    c.fillStyle=paper;
    c.fill(new Path2D("M-30 64 Q540 -84 1110 64 V890 H-30Z"));
    pen("M-30 70 Q540 -78 1110 70",green,2);
    for(let i=-14;i<=14;i++){
      const x=i*36,y=x*x*.000228-4;
      translate(x+540,y,()=>pen(i%5?"M0 0v9":"M0 0v20",green,2),1,1,x*.00043);
    }
    for(let i=0;i<3;i++) {
      dot(180+i*360,i===1?-4:25,i===1?18:10,i===1?rose:ink);
      text(cn?["梅洛-庞蒂","波伏瓦","齐泽克"][i]:["Merleau-Ponty","Beauvoir","Žižek"][i],180+360*i,85,cn?ch(42):italic(41),green);
    }
    pen("M80 154H1000",ink,1.6);
    text(cn?"午  休  十  二  分  钟":"A   L U N C H   B R E A K",540,225,cn?ch(45):ui(34),green);
    if(cn){
      text("同一个问题",540,391,ch(149));
      text("问三位哲学家",540,553,ch(144));
      translate(540,553,()=>pen("M-113 -75C-302 -118 -341 66 -234 90C-99 119 -39 1 -124 -65",jade,7),1,.94,-.07);
      star(965,302,45,.12);
    }else{
      text("One question.",540,379,serif(131));
      text("Three minds.",540,540,italic(140));
      trace(162,632,711,1,jade);
      star(972,425,40,.12);
    }
    box(120,695,840,100,ink,50);
    text(cn?"为什么一休息，手就摸向手机？":"Why do I reach for my phone?",540,745,cn?ch(46):serif(51),paper,"center",786);
  });
  const result=createCanvas(1080,H);
  result.getContext("2d").drawImage(canvas,0,0);
  writeFileSync(join(output,key+"-Cover.png"),result.toBuffer("image/png"));
}
async function proof(cn,key){
  const times=[.19,.99,3.05,4.97,6.29,8.43,10.49,12.75,13.75,15.82,17.46,19.67,21.67,23.78,26.86,27.67,28.94,31.86,34.55,38.67];
  const strip=createCanvas(244*5,434*4), ctx=strip.getContext("2d");
  for(const [i,t] of times.entries()){
    await frame(t,cn);
    ctx.drawImage(canvas,i%5*244,Math.floor(i/5)*434,244,434);
  }
  writeFileSync(file("proof-"+key+".png"),strip.toBuffer("image/png"));
}
async function encode(cn,key){
  const ff=spawn(ffmpeg,["-nostdin","-y","-loglevel","error","-f","rawvideo","-s","1080x1920","-pix_fmt","rgba","-r","30","-i","pipe:0",
    "-f","s16le","-ar","24000","-ac","1","-i",file("mix.pcm"),"-c:v","libx264","-threads","5","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-maxrate","8600k","-bufsize","17200k","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-vf","scale=out_color_matrix=bt709","-af","volume=1.4dB","-c:a","aac","-b:a","160k","-ar","48000","-movflags","+faststart",join(output,key+".mp4")],{windowsHide:true,stdio:["pipe","ignore","inherit"]});
  const done=once(ff,"close");
  for(let i=0;i<fps*duration;i++){
    await frame(i/fps,cn);
    if(!ff.stdin.write(canvas.data()))await once(ff.stdin,"drain");
    if(i%300===0)console.log(key,i);
  }
  ff.stdin.end();
  if((await done)[0])throw Error("FFmpeg failed");
}
for(const [key,cn] of [["X-EN",false],["XHS-ZH",true]]){
  if(process.argv.includes("--en")&&cn||process.argv.includes("--zh")&&!cn)continue;
  writeFileSync(join(output,key+".srt"),subtitles(cn));
  await cover(cn,key);
  if(process.argv.includes("--covers"))continue;
  if(process.argv.includes("--proof"))await proof(cn,key);
  else await encode(cn,key);
}
