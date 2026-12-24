import { useEffect, useState } from 'react';
import { CakeSlice, Camera, ChevronRight, Download, Flame, Gift, Heart, Images, Mail, Moon, Sparkles, Wind } from 'lucide-react';
import { CAKE, distance, partnerOf, type Action, type Role, type WorldState } from '../../shared/types';
import { readJson } from '../api';
import { Dialog } from '../components';
import type { Keepsake } from './Keepsakes';
import { audioManager } from '../audio';

export type Zone = 'cake'|'bench'|'memory'|'letter'|'gifts'|'reasons'|'gallery'|null;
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

export function Explore({role, found, open, revisit, close}:{role:Role;found:number[];open:(s:Keepsake)=>void;revisit:(i:number)=>void;close:()=>void}) {
  return <Dialog title="Your little world" onClose={close} className="destinations">
    <p className="panel-intro">Walk to each spot or open it here. Meet by the cake for a wish, then sit together by the lake for the fireworks.</p>
    {places.map(([key,Icon,title,hint])=>
      <button key={key} disabled={key==='letter' && role!=='Shutrappan'} onClick={()=>open(key)}>
        <Icon size={22}/><span>{title}<small>{key==='letter' && role!=='Shutrappan'?'Sealed for Shutrappan':hint}</small></span><ChevronRight size={16}/>
      </button>)}
    <p className="secret-count">Hidden notes · {found.length}/6</p>
    <p className="panel-intro">Follow the frames on the left path. Reopen your discoveries here.</p>
    <div className="secret-row">{Array.from({length:6},(_,i)=><button key={i} onClick={()=>revisit(i)} disabled={!found.includes(i)} aria-label={'Secret '+(i+1)}>{found.includes(i)?<Heart size={16}/>:i+1}</button>)}</div>
  </Dialog>;
}

interface Shared { role: Role; world: WorldState; act:(a:Action)=>void }
export function Together({role,world,act,close}:Shared & {close:()=>void}) {
  const partner=partnerOf(role);
  const bothClose=distance(world.players[role].position,world.players[partner].position)<=3.5;
  const seated = Object.values(world.players).some(p=>p.animation==='sit');
  const send=(a:Action)=>{close();act(a)};
  return <Dialog title="Just the two of us" onClose={close}>
    <p className="panel-intro">{!bothClose?'Walk closer to each other to share a moment.':seated?'Stand up to dance or hold hands.':'Send a little invitation to '+partner+'.'}</p>
    <div className="pair-actions">
      <button onClick={()=>send({type:'wave'})} disabled={world.players[role].animation==='sit'}>Wave hello</button>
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

export function BirthdayActions({role,world,act,zone,interact,index,now,open,photo,muted}:Shared & {
  zone:Zone;interact:()=>void; index:number; now:number;
  open:(panel:BirthdayPanel|'music')=>void; photo:string; muted:boolean;
}) {
  const {ceremony,interaction,invitation,players}=world;
  const {phase,ready}=ceremony;
  const partner=partnerOf(role);
  const online=players[partner].online;
  const seated=players[role].animation==='sit';
  const complete=phase==='complete';
  const partnerByCake=online&&distance(players[partner].position,CAKE)<=3.5;
  const place=places.find(([id])=>id===zone);
  const prompt=cakeAction(role,world);
  const waitForWish=phase==='lit' && (now < (ceremony.litAt??0)+1500 || !prompt);
  const atCake=zone==='cake'&&!complete;
  const taking=!!world.photoAt && now>=world.photoAt-1200 && now<world.photoAt+350;
  const canShare=online&&complete&&!world.fed.includes(role)&&!seated&&players[partner].animation!=='sit'&&distance(players[role].position,players[partner].position)<=3.5;
  return <>
    <div className="birthday-actions" aria-live="polite">
      {interaction ? <>
        <p>{interaction.kind==='dance'?'One birthday dance, just us.':interaction.kind==='hug'?'Right here. With you.':interaction.kind==='feed'?'The sweetest bite is yours.':interaction.from===role?'Lead the way, hand in hand.':partner+' is leading the way.'}</p>
        {(interaction.kind==='hold'||interaction.kind==='dance')&&<button onClick={()=>act({type:'release'})}>{interaction.kind==='hold'?'Let go gently':'End dance'}</button>}
      </> : invitation?.from===role ? <button onClick={()=>act({type:'release'})}>Waiting for {partner} · Cancel</button>
      : atCake ? <div className="wish-prompt">
        <p>{!partnerByCake?'Waiting for '+partner+' by the cake':phase==='waiting'?'A candle for every year':phase==='lit'?'Make a wish, Shutrappan…':ready.includes(role)?'Waiting for '+partner+' to cut together…':ready.includes(partner)?partner+' is ready. Your turn!':'Your wish is safe with the stars.'}</p>
        {prompt && <button className="primary" onClick={interact} disabled={!partnerByCake || waitForWish}>
          {phase==='waiting'?<><Flame size={18}/>Light 23 candles</>:phase==='lit'?<><Wind size={18}/>Blow out the candles</>:<><CakeSlice size={18}/>Cut together</>}<span className="keycap">E</span>
        </button>}
        {muted&&<button onClick={()=>open('music')}>Music off · Sound settings</button>}
      </div> : zone==='bench' ? <>
        {seated&&complete&&online&&players[partner].animation==='sit' ? <button className="primary" onClick={()=>act({type:'surprise'})}><Sparkles size={17}/>{world.surpriseAt?'Replay fireworks':'Watch fireworks together'}</button> : seated?<p>{complete?'Waiting for '+partner+' to sit beside you.':'Cut the cake together to unlock fireworks.'}</p>:null}
        <button onClick={interact}><Moon size={16}/>{seated?'Stand up':'Sit by the lake'}</button>
      </> : zone==='memory' ? <button onClick={interact}><Sparkles size={17}/> Hidden note {index+1} <span className="keycap">E</span></button>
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
