import { useEffect, useRef, useState } from 'react';
import { Sunrise } from 'lucide-react';
import { NIGHT } from '../../shared/rest';
import type { Role } from '../../shared/types';
import { readJson } from '../api';
import { audioManager } from '../audio';

// Asked for on lying down, so the words are ready when the star has passed.
export function useNightNote(resting:boolean) {
  const [note,setNote]=useState('');
  useEffect(()=>{
    if(!resting)return;
    const controller=new AbortController();
    void fetch('/api/birthday/goodnight',{signal:controller.signal})
      .then(async response=>response.ok?(await readJson<{note:string}>(response))?.note??'':'')
      .then(setNote).catch(()=>{/* The night goes on without a note. */});
    return ()=>controller.abort();
  },[resting]);
  return note;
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
      {age>=NIGHT.note&&!dark&&note&&<p className="night-note">{note}</p>}
      {end&&<><h2>Good night, {role}.</h2><p className="night-end">See you in tonight’s dream.</p></>}
    </div>
    <button className={end?'is-ready':''} onClick={wake}><Sunrise size={17}/> Wake up in the garden</button>
  </div>;
}
