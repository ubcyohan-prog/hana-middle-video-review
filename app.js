'use strict';
(() => {
 const el=id=>document.getElementById(id);
 const clips=window.HANA_REVIEW_CLIPS;
 let generation=0,player=null,frame=0,active=-1,words=[],ytPromise=null;
 function youtube(){
  if(window.YT?.Player)return Promise.resolve(window.YT);
  if(ytPromise)return ytPromise;
  ytPromise=new Promise((resolve,reject)=>{
   let script=document.createElement('script');
   let timer=setTimeout(()=>reject(new Error('timeout')),12000);
   window.onYouTubeIframeAPIReady=()=>{clearTimeout(timer);resolve(window.YT);};
   script.src='https://www.youtube.com/iframe_api';script.onerror=()=>{clearTimeout(timer);reject(new Error('load'));};document.head.append(script);
  });
  return ytPromise;
 }
 function clean(){generation++;cancelAnimationFrame(frame); if(player){try{player.destroy();}catch{}player=null;}frame=0;active=-1;}
 function say(text){el('status').textContent=text;}
 function update(index){
  if(index===active)return;
  if(active>=0)words[active]?.classList.remove('speaking');
  active=index;
  if(active>=0)words[active]?.classList.add('speaking');
 }
 function pair(en,ko,target,start){
  let wrap=document.createElement('div');wrap.className='pair';
  let eng=document.createElement('p');eng.lang='en';
  let kor=document.createElement('p');kor.lang='ko';kor.textContent=ko;
  let last=0;
  for(const m of en.matchAll(/\S+/g)){
   eng.append(en.slice(last,m.index));
   let span=document.createElement('span');span.textContent=m[0];
   if(target&&m.index<start+target.length&&m.index+m[0].length>start){let b=document.createElement('span');b.className='target';b.textContent=m[0];span.replaceChildren(b);}
   eng.append(span); words.push(span); last=m.index+m[0].length;
  }
  eng.append(en.slice(last));wrap.append(eng,kor);return wrap;
 }
 const link=(c)=>c.provider==='pbs-native'?c.officialUrl:'https://www.youtube.com/watch?v='+encodeURIComponent(c.id)+'&t='+Math.floor(c.start)+'s';
 function draw(){
  clean();words=[];const id=el('clip').value,c=clips[id];
  el('term').textContent=c.term;el('meaning').textContent=c.meaning;el('source').textContent=c.source+' · '+c.title;
  el('original').href=link(c);el('repeat').disabled=true;say('영상 버튼을 누르면 해당 구간이 재생됩니다.');
  const play=document.createElement('button');play.textContent='▶ 이 구간 재생';play.addEventListener('click',()=>playClip(c));
  el('stage').replaceChildren(play);
  const withCaptions=rows=>(rows||[]).filter(x=>x.en&&x.ko).map(x=>pair(x.en,x.ko));
  const captions=el('captions');
  if(c.line&&c.koLine)captions.replaceChildren(...withCaptions(c.before),pair(c.line.join(''),c.koLine.join(''),c.line[1],c.line[0].length),...withCaptions(c.following));
  else captions.textContent='원본에 자막과 직독직해가 없습니다.';
  if(c.line&&!c.wordTimes)say('자막은 있지만 원본에 단어별 발화 시각이 없습니다.');
  const url=new URL(window.location.href);url.searchParams.set('word',id);history.replaceState(null,'',url);
 }
 async function playClip(c){
  const version=generation;
  if(c.provider==='pbs-native'){
   const embed=document.createElement('iframe');embed.src=c.embedUrl;embed.title=c.title;embed.allow='autoplay; fullscreen';embed.allowFullscreen=true;
   el('stage').replaceChildren(embed);say('PBS 플레이어에서 원본을 확인해 주세요. 구간 재생과 단어별 싱크는 이 화면에서 지원하지 않습니다.');
   return;
  }
  say('공식 YouTube 플레이어를 여는 중입니다.');
  try{
   const Y=await youtube();if(version!==generation)return;
   const host=document.createElement('div');host.id='player';el('stage').replaceChildren(host);
   player=new Y.Player(host,{width:'100%',height:'100%',videoId:c.id,host:'https://www.youtube-nocookie.com',
    playerVars:{autoplay:1,playsinline:1,start:Math.floor(c.start),end:Math.ceil(c.end),origin:location.origin,rel:0},
    events:{onReady:({target:p})=>{
     if(version!==generation)return;
     p.seekTo(c.start,true);p.playVideo();say(c.wordTimes?'':'단어별 발화 시각은 원본에 없습니다.');el('repeat').disabled=false;
     el('repeat').onclick=()=>{update(-1);p.seekTo(c.start,true);p.playVideo();};
     const track=()=>{
      if(version!==generation)return;
      const t=p.getCurrentTime(),s=p.getPlayerState();
      let i=-1;
      if(s===Y.PlayerState.PLAYING && t>=c.end){p.pauseVideo();}
      else if((s===Y.PlayerState.PLAYING||s===Y.PlayerState.PAUSED)&&t>=c.start&&t<c.end)
       for(let n=0;n<(c.wordTimes?.length??0);n++){if(c.wordTimes[n]>t+.035)break;i=n;}
      update(i);frame=requestAnimationFrame(track);
     }; track();
    },onError:()=>{if(version===generation)say('이 환경에서 퍼가기 재생을 확인하지 못했습니다. 원본 영상에서 확인해 주세요.');},
    onAutoplayBlocked:()=>{if(version===generation)say('자동 재생이 차단되면 영상의 재생 버튼을 눌러 주세요.');}}
   });
  }catch{if(version===generation)say('플레이어를 열지 못했습니다. 원본 영상에서 확인해 주세요.');}
 }
 const entries=Object.entries(clips);
 for(const [n,c] of entries){const o=document.createElement('option');o.value=n;o.textContent=Math.ceil(Number(n)/30)+'과 · '+c.term;el('clip').append(o);}
 const requested=new URLSearchParams(location.search).get('word');if(requested&&Object.hasOwn(clips,requested))el('clip').value=requested;else el('clip').value='81';
 el('clip').addEventListener('change',draw);draw();
})();
