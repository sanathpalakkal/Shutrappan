import { useEffect, useRef, useState } from 'react';
import { CakeSlice, Camera, ChevronRight, Download, Flame, Gift, Heart, Images, Mail, Moon, MoonStar, PartyPopper, Scissors, Sparkles, Utensils, Wind } from 'lucide-react';
import { CAKE, distance, partnerOf, type Action, type Role, type WorldState } from '../../shared/types';
import { lunchFinished } from '../../shared/lunch';
import { BALLOON_COUNT, TREATS } from '../../shared/treats';
import { readJson } from '../api';
import { Dialog } from '../components';
import type { NearProp } from '../world/PhysicsWorld';
import type { Keepsake } from './Keepsakes';
import { audioManager } from '../audio';

export type Zone = 'cake'|'bench'|'lunch'|'rest'|'memory'|'letter'|'gifts'|'reasons'|'gallery'|null;
export type BirthdayPanel = Keepsake|'explore'|'together'|'snapshot';

export function useBirthdaySong(active:boolean, litAt:number|null|undefined, offset:React.MutableRefObject<number>, notice:(v:string)=>void) {
  const [fileReady,setReady] = useState(false);
  useEffect(()=>{
    if (!active) return;
    const controller = new AbortController();
    void fetch('/api/birthday',{signal:controller.signal})
      .then(async response => {
        if (!response.ok) throw new Error();
        const content = await readJson<{ music: string }>(response);
        if (!content) throw new Error();
        return content;
      })
      .then(({music})=>audioManager.loadRecording(music,controller.signal))
      .catch(()=>{if(!controller.signal.aborted) notice('Playing the music box instead of the missing song.')})
      .finally(()=>{if(!controller.signal.aborted) setReady(true)});
    return ()=>{controller.abort();setReady(false);void audioManager.loadRecording('',controller.signal)};
  },[active,notice]);
  useEffect(()=>{
    if(!active || !litAt || !fileReady) return;
    audioManager.playBirthday(litAt-offset.current);
    return ()=>audioManager.playBirthday(null);
  },[litAt,active,fileReady,offset]);
}

const places = [
  ['reasons', Heart, '23 reasons why I love you', 'Beyond the letter table'],
  ['gallery', Images, 'Little to big Shutrappan', 'To the left of the entrance'],
  ['gifts', Gift, 'The gift room', 'To the right of the entrance'],
  ['letter', Mail, 'A letter from Sanath', 'On the table to the right of the cake'],
] as const;

export function Explore({role, world, act, open, close}:{role:Role;world:WorldState;act:(a:Action)=>void;open:(s:Keepsake)=>void;close:()=>void}) {
  const found=world.unwrapped??[],popped=world.popped?.length??0;
  return <Dialog title="Your little world" onClose={close} className="destinations">
    <p className="panel-intro">Walk to each spot or open it here. Lunch is ready on the table to the left of the cake. Meet by the cake for a wish, then sit together by the lake for the fireworks. When the day is over, lie down in the flowers under the lanterns, to the left of the bench, and share your earphones.</p>
    {places.map(([key,Icon,title,hint])=>
      <button key={key} disabled={key==='letter' && role!=='Shutrappan'} onClick={()=>open(key)}>
        <Icon size={22}/><span>{title}<small>{key==='letter' && role!=='Shutrappan'?'Sealed for Shutrappan':hint}</small></span><ChevronRight size={16}/>
      </button>)}
    <p className="treat-count">Little gifts · {found.length}/{TREATS.length}</p>
    <p className="panel-intro">Walk up to any gift box and cut its ribbon. Each one hides something small.</p>
    <ul className="treat-shelf">{TREATS.map(({icon,name},i)=><li key={name} className={found.includes(i)?'found':''} title={found.includes(i)?name:undefined}
      aria-label={found.includes(i)?name:'Still wrapped'}>{found.includes(i)?icon:<Gift size={17} strokeWidth={1.4}/>}</li>)}</ul>
    <p className="treat-count">Balloons popped · {popped}/{BALLOON_COUNT}</p>
    <p className="panel-intro">Tap a balloon to pop it.</p>
    {popped>0&&<button className="refill" onClick={()=>{act({type:'balloons'});close()}}><PartyPopper size={17}/> Blow up new balloons</button>}
  </Dialog>;
}

// A short card on both screens whenever either player opens a gift box.
export function TreatReveal({world}:{world:WorldState}) {
  const [shown,setShown]=useState<number|null>(null);
  const seen=useRef<{round:number;list:number[]}|null>(null);
  useEffect(()=>{
    const list=world.unwrapped??[],before=seen.current;
    seen.current={round:world.createdAt,list};
    if(!before||before.round!==world.createdAt){setShown(null);return;}
    const fresh=list.filter(i=>!before.list.includes(i));
    if(!fresh.length)return;
    const i=fresh[fresh.length-1];
    // Wait for the lid to lift. Later gifts simply take over the card.
    setTimeout(()=>{if(seen.current?.round===world.createdAt)setShown(i)},1100);
  },[world.unwrapped,world.createdAt]);
  useEffect(()=>{
    if(shown===null)return;
    const timer=setTimeout(()=>setShown(null),5000);
    return ()=>clearTimeout(timer);
  },[shown]);
  if(shown===null||!TREATS[shown])return null;
  const {icon,name,line}=TREATS[shown];
  return <div className="treat-card" role="status" key={shown}><span aria-hidden="true">{icon}</span><div><strong>{name}</strong><p>{line}</p></div></div>;
}

interface Shared { role: Role; world: WorldState; act:(a:Action)=>void }
export function Together({role,world,act,close}:Shared & {close:()=>void}) {
  const partner=partnerOf(role);
  const bothClose=distance(world.players[role].position,world.players[partner].position)<=3.5;
  const seated = Object.values(world.players).some(p=>['sit','eat','rest'].includes(p.animation));
  const send=(a:Action)=>{close();act(a)};
  return <Dialog title="Just the two of us" onClose={close}>
    <p className="panel-intro">{!bothClose?'Walk closer to each other to share a moment.':seated?'Stand up to dance or hold hands.':'Send a little invitation to '+partner+'.'}</p>
    <div className="pair-actions">
      <button onClick={()=>send({type:'wave'})} disabled={['sit','eat','rest'].includes(world.players[role].animation)}>Wave hello</button>
      {(['hug','hold','dance'] as const).map((kind,i)=><button key={kind} disabled={!bothClose||seated} onClick={()=>send({type:'request',kind})}>{['Hug','Hold hands','Dance together'][i]}</button>)}
      {world.ceremony.phase==='complete'&&!world.fed.includes(role)&&<button disabled={!bothClose||seated} onClick={()=>send({type:'feed'})}>Share cake</button>}
    </div>
  </Dialog>
}

export function cakeAction(role:Role,world:WorldState):Action|null {
  const {phase,ready}=world.ceremony;
  if (phase==='waiting') return {type:'light'};
  if (phase==='lit'&&role==='Shutrappan') return {type:'blow'};
  if (phase==='blown'&&!ready.includes(role)) return {type:'ready'};
  return null;
}

export function BirthdayActions({role,world,act,zone,interact,near,play,now,open,photo,muted}:Shared & {
  zone:Zone;interact:()=>void; near:NearProp|null; play:()=>void; now:number;
  open:(panel:BirthdayPanel|'music')=>void; photo:string; muted:boolean;
}) {
  const {ceremony,interaction,invitation,players}=world;
  const {phase,ready}=ceremony;
  const partner=partnerOf(role);
  const online=players[partner].online;
  const dining=players[role].animation==='eat';
  const seated=players[role].animation==='sit'||dining||players[role].animation==='rest';
  const lying=players[role].animation==='rest';
  const mealAt=world.lunch?.[role];
  const plateEmpty=dining&&(!mealAt||lunchFinished(mealAt,now));
  const complete=phase==='complete';
  const partnerByCake=online&&distance(players[partner].position,CAKE)<=3.5;
  const place=places.find(([id])=>id===zone);
  const prompt=cakeAction(role,world);
  const waitForWish=phase==='lit' && (now < (ceremony.litAt??0)+1500 || !prompt);
  const atCake=zone==='cake'&&!complete;
  const taking=!!world.photoAt && now>=world.photoAt-1200 && now<world.photoAt+350;
  const canShare=online&&complete&&!world.fed.includes(role)&&!seated&&!['sit','eat','rest'].includes(players[partner].animation)&&distance(players[role].position,players[partner].position)<=3.5;
  return <>
    <div className="birthday-actions" aria-live="polite">
      {near&&!seated&&(!interaction||interaction.kind==='hold')&&!(atCake&&phase==='lit')&&<button className="primary" onClick={play}>
        {near.kind==='gift'?<><Scissors size={17}/> Cut the ribbon</>:<><PartyPopper size={17}/> Pop a balloon</>} <span className="keycap">F</span>
      </button>}
      {interaction ? <>
        <p>{interaction.kind==='dance'?'One birthday dance, just us.':interaction.kind==='hug'?'Right here. With you.':interaction.kind==='feed'?'The sweetest bite is yours.':interaction.from===role?'Lead the way, hand in hand.':partner+' is leading the way.'}</p>
        {(interaction.kind==='hold'||interaction.kind==='dance')&&<button onClick={()=>act({type:'release'})}>{interaction.kind==='hold'?'Let go gently':'End dance'}</button>}
      </> : invitation?.from===role ? <button onClick={()=>act({type:'release'})}>Waiting for {partner} · Cancel</button>
      : dining ? <>
        <p>{plateEmpty?'All finished. Room for a little more?':'Mandi rice and chicken curry, made with love.'}</p>
        {plateEmpty&&<button className="primary" onClick={()=>act({type:'eat'})}><Utensils size={17}/> Have some more</button>}
        <button onClick={interact}>Stand up <span className="keycap">E</span></button>
      </>
      : lying ? <>
        <p>{players[partner].animation==='rest'&&online?'One song, one pair of earphones, just us.':'One earphone is yours. The other is waiting for '+partner+'.'}</p>
        <button className="primary" onClick={()=>act({type:'goodnight'})}><MoonStar size={17}/> Say good night</button>
        <button onClick={interact}>Get up <span className="keycap">E</span></button>
      </>
      : zone==='rest' ? <button className="primary" onClick={interact}><MoonStar size={17}/> Lie down in the grass <span className="keycap">E</span></button>
      : zone==='lunch' ? <button className="primary" onClick={interact}><Utensils size={17}/> Sit down for lunch <span className="keycap">E</span></button>
      : atCake ? <div className="wish-prompt">
        <p>{!partnerByCake?'Waiting for '+partner+' by the cake':phase==='waiting'?'A candle for every year':phase==='lit'?'Make a wish, Shutrappan…':ready.includes(role)?'Waiting for '+partner+' to cut together…':ready.includes(partner)?partner+' is ready. Your turn!':'Your wish is safe with the stars.'}</p>
        {prompt && <button className="primary" onClick={interact} disabled={!partnerByCake || waitForWish}>
          {phase==='waiting'?<><Flame size={18}/>Light 23 candles</>:phase==='lit'?<><Wind size={18}/>Blow out the candles</>:<><CakeSlice size={18}/>Cut together</>}<span className="keycap">E</span>
        </button>}
        {muted&&<button onClick={()=>open('music')}>Music off · Sound settings</button>}
      </div> : zone==='bench' ? <>
        {seated&&complete&&online&&players[partner].animation==='sit' ? <button className="primary" onClick={()=>act({type:'surprise'})}><Sparkles size={17}/>{world.surpriseAt?'Replay fireworks':'Watch fireworks together'}</button> : seated?<p>{complete?'Waiting for '+partner+' to sit beside you.':'Cut the cake together to unlock fireworks.'}</p>:null}
        <button onClick={interact}><Moon size={16}/>{seated?'Stand up':'Sit by the lake'}</button>
      </>
      : place ? <button onClick={interact}><Heart size={16}/>{place[2]} <span className="keycap">E</span></button>
      : canShare ? <button onClick={()=>act({type:'feed'})}><CakeSlice size={17}/> Give cake to {partner}</button>
      : <p>{complete?'Sit together by the lake for fireworks.':online?'Meet by the birthday cake.':'Explore the garden while you wait.'}</p>}
    </div>
    <div className="birthday-tools">
      {photo&&<button className="photo-mini" aria-label="View latest photo" onClick={()=>open('snapshot')}><img src={photo} alt=""/></button>}
      <button className="icon-button" aria-label="Take a virtual photo" disabled={taking} onClick={()=>act({type:'photo'})}><Camera size={19}/></button>
      {online&&!interaction&&!invitation&&<button className="icon-button" aria-label="Together" title="Together" onClick={()=>open('together')}><Heart size={19}/></button>}
    </div>
    {taking&&<div className="photo-cue">Smile!</div>}
  </>
}

export function Snapshot({photo,close}:{photo:string;close:()=>void}) {
  return <Dialog title="A moment to keep" onClose={close} className="snapshot">
    <figure><img src={photo} alt="A photograph from the birthday garden"/><figcaption>Chapter 23 ♡</figcaption></figure>
    <a download="chapter-23.png" className="primary" href={photo}><Download size={16}/> Save photo</a>
    <p className="privacy-note">Only the latest photo stays here until you leave.</p>
  </Dialog>;
}

const lines = [
  'Today is about celebrating you.',
  'Your smile, your kindness, your little tantrums, your endless conversations, and every beautiful thing that makes you who you are.',
  'Happy 23rd Birthday, my favourite human.',
  'I love you endlessly.',
  'Chapter 23: Let the beautiful story continue.',
];
export function Finale({elapsed}:{elapsed:number}) {
  const i=elapsed<6500?0:elapsed<19500?1:elapsed<27500?2:elapsed<34000?3:4;
  return <div className="birthday-finale">
    <div className="sky-wishes" aria-hidden="true">{['More laughter','Sweet dreams','Big adventures','All my love','Little joys','Always us'].map((s,n)=><span key={s} style={{animationDelay:n*5+'s'}}>{s}</span>)}</div>
    <div aria-live="polite"><p className={'line-'+i} key={i}>{lines[i]}</p></div>
  </div>;
}
