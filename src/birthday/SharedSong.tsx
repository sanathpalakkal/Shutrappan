import { useEffect, useRef, useState } from 'react';
import { NIGHT_SONG } from '../../shared/rest';

// The parts of YouTube's IFrame player API used here.
interface Player {
  playVideo():void; seekTo(seconds:number,allowSeekAhead:boolean):void; setVolume(volume:number):void; unMute():void;
  getCurrentTime():number; getDuration():number; getPlayerState():number; destroy():void;
}
interface YouTube { Player:new(frame:HTMLIFrameElement,options:{events:{onReady:()=>void;onError:()=>void}})=>Player }
declare global { interface Window { YT?:YouTube; onYouTubeIframeAPIReady?:()=>void } }
const PLAYING=1,ENDED=0;

let api:Promise<YouTube>|undefined;
function loadYouTube() {
  return api??=new Promise<YouTube>((resolve,reject)=>{
    if(window.YT?.Player){resolve(window.YT);return;}
    window.onYouTubeIframeAPIReady=()=>resolve(window.YT!);
    const script=document.createElement('script');
    script.src='https://www.youtube.com/iframe_api';
    script.onerror=()=>{api=undefined;script.remove();reject(new Error('YouTube is unavailable'))};
    document.head.append(script);
  });
}

// The song plays in the background. Its player appears only when the browser needs a tap to start it.
export function SharedSong({startAt:measured,volume,onPlaying}:{startAt:number;volume:number;onPlaying:(playing:boolean)=>void}) {
  const box=useRef<HTMLDivElement>(null),level=useRef(volume);level.current=volume;
  const [notice,setNotice]=useState<''|'tap'|'failed'>('');
  // The measured clock offset wavers with every update; one reading lasts the whole song.
  const [startAt]=useState(measured);
  useEffect(()=>{
    let player:Player|undefined,ready=false,gone=false,heard=0,began=0,silent=0,corrected=0,last=performance.now(),told=false,failed=false,sent=-1;
    // YouTube removes its own frame, so React never manages it.
    const frame=document.createElement('iframe');
    frame.title=NIGHT_SONG.title;frame.allow='autoplay; encrypted-media';frame.referrerPolicy='strict-origin-when-cross-origin';
    frame.src=`https://www.youtube.com/embed/${NIGHT_SONG.youtube}?${new URLSearchParams({enablejsapi:'1',playsinline:'1',controls:'1',rel:'0',origin:location.origin})}`;
    box.current!.append(frame);
    const place=()=>{const length=player!.getDuration(),elapsed=(Date.now()-startAt)/1000;return length>0?elapsed%length:elapsed;};
    const fail=()=>{failed=true;if(!gone)setNotice('failed');};
    void loadYouTube().then(YT=>{
      if(gone)return;
      player=new YT.Player(frame,{events:{onReady:()=>{ready=true;player!.setVolume(0);},onError:fail}});
    }).catch(fail);
    const timer=setInterval(()=>{
      const now=performance.now(),delta=(now-last)/1000;last=now;
      if(failed||!ready||!player||Date.now()<startAt)return;
      const state=player.getPlayerState();
      // Seeking before the first frame has loaded can stall the player: play, then catch up.
      if(!began){began=silent=now;player.playVideo();return;}
      if(state===ENDED){player.seekTo(place(),true);player.playVideo();return;}
      const playing=state===PLAYING;
      if(playing!==told){told=playing;onPlaying(playing);}
      if(!playing){if(now-silent>5000)setNotice('tap');return;}
      silent=now;setNotice('');
      // Fade in slowly, however late the video managed to start.
      heard+=delta;
      const volume=Math.round(100*level.current*Math.min(1,heard/NIGHT_SONG.fadeSeconds)**1.6);
      if(volume!==sent){if(!volume)player.setVolume(0);else{if(!sent)player.unMute();player.setVolume(volume);}sent=volume;}
      // Stay in step with the partner. An advert may delay one of them.
      // Give each jump time to load, or a slow connection would never settle.
      if(heard>3&&now-corrected>10000&&Math.abs(player.getCurrentTime()-place())>1){corrected=now;player.seekTo(place()+.4,true);}
    },250);
    return ()=>{gone=true;clearInterval(timer);if(told)onPlaying(false);try{player?.destroy()}catch{/* The frame is already gone. */}frame.remove();};
  },[startAt,onPlaying]);
  return <figure className={`shared-song ${notice}`}>
    <div ref={box} inert={notice!=='tap'}/>
    <figcaption role="status">{notice==='tap'?'Tap the video to start our song.':notice==='failed'?'The song can’t play right now. The lullaby is here instead.':''}</figcaption>
  </figure>;
}
