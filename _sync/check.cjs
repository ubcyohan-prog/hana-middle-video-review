const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
let now=0,frame,receive,t,iframe;
const read=f=>fs.readFileSync(f,'utf8'),inline=read('index.html').split('<script>').at(-1).split('</script>')[0].split('\n');
const ctx={URL,URLSearchParams,location:{origin:"https://ubcyohan-prog.github.io"},window:{addEventListener:(k,f)=>{if(k==='message')receive=f},YT:{PlayerState:{PLAYING:1,PAUSED:2,BUFFERING:3,ENDED:0},Player:class{constructor(f,{events}){queueMicrotask(()=>events.onReady({target:this}))}getCurrentTime(){return t}getPlayerState(){return 2}loadVideoById(){}cueVideoById(){}}}},document:{createElement:()=>({isConnected:true,dataset:{},contentWindow:{}})},setInterval(){},performance:{now:()=>now},requestAnimationFrame:f=>frame=f,wordTitle:w=>w.w};
vm.createContext(ctx);
const run=s=>vm.runInContext(s,ctx);
run(read('clips.js'));run(read('app.js'));run(inline.filter(l=>/^(const (middleRows|esc|middleYoutubeClips)=|function (emphasis|clipTime|sourceLink)\()/.test(l)).join('\n'));
let d=ctx.window.HANA_REVIEW_CLIPS,tot=0,checks=0;
assert.equal(Object.keys(d).length,1200);
(async()=>{
 for(let [key,c] of Object.entries(d)){
  const n=Number(key);let html=run('officialMiddleClip({w:middleRows['+(n-1)+'][1],n:'+n+'},middleYoutubeClips['+n+'])');
  const words=Array.from(html.matchAll(/class="sync-word" data-sync-t="([^"]+)">([^<]*|<mark>)/g),m=>({dataset:{syncT:m[1]},classList:{toggle(k,b){if(k==='is-speaking')this.active=b},remove(){this.active=false}}}));
  assert.deepEqual(words.map(w=>+w.dataset.syncT),Array.from(c.wordTimes));assert(words.length&&html.includes('lang="ko"')&&html.includes('<mark>'));tot+=words.length;
  const repeat={getAttribute(){return 'true'},setAttribute(){}},replay={};
  const stage={dataset:{},isConnected:true,querySelector:()=>null,replaceChildren(f){iframe=f}};
  const box={querySelectorAll(){return words},querySelector(k){return k==='.clip-stage'?stage:k==='[data-middle-repeat]'?repeat:k==='[data-middle-restart]'?replay:this}};
  now=0;ctx.renderPlayer(c,box);await new Promise(r=>setImmediate(r));
  if(c.provider==='pbs-native'){receive({origin:'https://player.pbs.org',source:iframe.contentWindow,data:'video::playing'})}
  else assert(iframe.src.includes('/'+c.id+'?'));
  for(let i=0;i<words.length;i++){
   t=c.wordTimes[i];now=(t-c.start+(c.pbsClockDelay||0))*1000;frame();
   let j=c.wordTimes.findLastIndex(x=>x<=t+.05);
   const gap=c.wordPause&&t+(c.provider==='pbs-native'?0:.05)>=c.wordPause[0]&&t+(c.provider==='pbs-native'?0:.05)<c.wordPause[1];
   if(gap||t>=(c.wordTailEnd??Infinity))j=-1;
   assert.equal(words.findIndex(w=>w.classList.active),j,n+'@'+t);checks++;
  }
  assert(replay.onclick&&repeat.onclick);
 }
 console.log('OK',Object.keys(d).length,'clips,',tot,'timestamps,',checks,'simulated checks')
})()
