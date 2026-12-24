import { memo, useEffect, useState } from 'react';
import { ArrowRight, Gift, Heart, Maximize, Minimize } from 'lucide-react';

export function CoverMark() {
  return <div className="cover-mark"><img src="/birthday-cake.svg" width="43" height="43" alt=""/>Chapter 23</div>;
}

export function ChapterMark() {
  return <div className="chapter-mark">
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="M31 5a19 19 0 1 0 11.5 27A17.8 17.8 0 0 1 31 5Z" stroke="currentColor" strokeWidth="1.6"/>
      <path fill="currentColor" d="M32 10q.9 9 8 10-7.1 1-8 10-1-9-8-10 7-1 8-10ZM41 3q.4 4.5 4 5-3.6.5-4 5-.5-4.5-4-5 3.5-.5 4-5Z"/>
      <circle cx="20" cy="27" r="1.5" fill="currentColor"/>
    </svg>Chapter 23
  </div>;
}

export function Fullscreen({notice}:{notice:(s:string)=>void}) {
  const [full,setFull] = useState(!!document.fullscreenElement);
  useEffect(()=>{
    const sync = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange',sync);
    return () => document.removeEventListener('fullscreenchange',sync);
  },[]);
  if (!document.fullscreenEnabled) return null;
  return <button className="icon-button" aria-label={full ? 'Exit fullscreen' : 'Enter fullscreen'} onClick={async()=>{
    try { if(full) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { notice('This browser could not change the screen size.'); }
  }}>{full?<Minimize size={18}/>:<Maximize size={18}/>}</button>;
}

const Dust = memo(function Dust(){
  return <div className="dust" aria-hidden="true">{Array.from({length:48},(_,i)=>
    <i key={i} style={{left:(i*67%97)+'%',top:(i*31%93+4)+'%', animationDuration:6+i%8+'s',animationDelay:-i%11+'s'}}>
      {i%13===3?<Heart size={12} strokeWidth={1.25}/>:i%6===2?'✦':'•'}
    </i>)}</div>;
});
export const Opening = memo(function Opening({onEnter}:{onEnter:()=>void}) {
  return <section className="birthday-cover" aria-labelledby="greeting">
    <div className="wish-art">
      <img src="/shutrappan-wish.webp" width="1536" height="1024" alt="Shutrappan making a wish over her strawberry cake with glowing 23 candles." fetchPriority="high"/>
      <i className="candle-light" aria-hidden="true"/><i className="candle-light" aria-hidden="true"/>
    </div>
    <div className="paper-sprinkles" aria-hidden="true">
      {Array.from({length:14}, (_,i)=><i key={i}/>)}
    </div>
    <div className="birthday-greeting">
      <h1 id="greeting">
        <span className="birthday-title">
          <svg className="wish-rays" viewBox="0 0 44 48" aria-hidden="true">
            <path d="M5 31Q16 33 22 37M13 11 29 27M34 5l3 13" stroke="currentColor" fill="none" strokeWidth="5" strokeLinecap="round"/>
          </svg>
          Happy 23<sup>rd</sup> <span>Birthday,</span>
        </span>{' '}
        <em>Shutrappan!
          <svg className="wish-stroke" viewBox="0 0 350 23" aria-hidden="true">
            <path d="M4 20C62 1 284-9 347 14Q244 3 119 12Q60 15 4 20Z" fill="currentColor"/>
          </svg>
        </em>
      </h1>
      <p>I couldn’t fit my love in a card.<br/>So I built you a little world.</p>
      <button className="enter-world" onClick={onEnter}>
        <Gift size={20} strokeWidth={1.9}/> Enter Your Little World <ArrowRight size={19} strokeWidth={2}/>
      </button>
    </div>
  </section>;
});

const loadingLines = ['Stringing fairy lights for Shutrappan…', 'Setting out all 23 candles…', 'Saving you a seat by the lake…'];
export function Preparing() {
  const [step,setStep] = useState(0);
  useEffect(()=>{
    const timer=setInterval(()=>setStep(i=>(i+1)%loadingLines.length),3200);
    return ()=>clearInterval(timer);
  },[]);
  return <section className="preparing" role="status"><Dust/><span>23</span><p key={step}>{loadingLines[step]}</p></section>;
}
