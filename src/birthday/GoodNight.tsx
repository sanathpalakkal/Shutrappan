import { useEffect, useRef, useState } from 'react';
import { Sunrise } from 'lucide-react';
import { NIGHT } from '../../shared/rest';
import type { Role } from '../../shared/types';
import { readJson } from '../api';
import { audioManager } from '../audio';

// Asked for on lying down, so the words are ready when the star has passed.
export function useNight(resting:boolean,songAt:number|null|undefined,offset:React.MutableRefObject<number>) {
  const [{note,music,loaded},setNight]=useState({note:'',music:'',loaded:false});
  useEffect(()=>{
    if(!resting)return;
    const controller=new AbortController();
    void fetch('/api/birthday/goodnight',{signal:controller.signal})
      .then(async response=>response.ok?await readJson<{note:string;music:string}>(response):null)
      .catch(()=>null).then(night=>{if(!controller.signal.aborted)setNight({note:night?.note??'',music:night?.music??'',loaded:true})});
    return ()=>controller.abort();
  },[resting]);
  useEffect(()=>{
    if(!resting||!songAt||!music)return;
    const controller=new AbortController();
    void audioManager.playNight(music,songAt-offset.current,controller.signal).catch(()=>{/* The lullaby keeps playing. */});
    return ()=>{controller.abort();audioManager.stopNight()};
  },[resting,songAt,music,offset]);
  return {note,music,loaded};
}

export function GoodNight({role,note,elapsed,wake}:{role:Role;note:string;elapsed:number;wake:()=>void}) {
  const age=elapsed/1000,last=useRef(age);
  useEffect(()=>{
    if(last.current<NIGHT.star&&age>=NIGHT.star&&age<NIGHT.star+2)audioManager.chime();
    last.current=age;
  },[age]);
  const dark=age>=NIGHT.dark,end=age>=NIGHT.end;
  return <div className={`good-night ${dark?'is-dark':''}`}>
    <div aria-live="polite">
      {age>=NIGHT.note&&age<NIGHT.noteEnds+2&&note&&<p className={`night-note ${age>=NIGHT.noteEnds?'is-gone':''}`}>{note}</p>}
      {end&&<><h2>Good night, {role}.</h2><p className="night-end">See you in tonight’s dream.</p></>}
    </div>
    <button className={end?'is-ready':''} onClick={wake}><Sunrise size={17}/> Wake up in the garden</button>
  </div>;
}
