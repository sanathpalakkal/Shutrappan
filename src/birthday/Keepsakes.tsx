import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Baby, CakeSlice, Check, ChevronLeft, ChevronRight, Flower2, Heart, LockKeyhole, Mail, Mic, Moon, Sparkles, Stars, Sun } from 'lucide-react';
import type { BirthdayContent, BirthdayFrame, BirthdayLetter } from '../../shared/birthday';
import { ROLES, type Role } from '../../shared/types';
import { readJson } from '../api';
import { audioManager } from '../audio';
import { Dialog } from '../components';
import './keepsakes.css';

export type Keepsake = 'reasons' | 'gallery' | 'gifts' | 'letter' | 'egg';
interface Props {
  section: Keepsake;
  index: number;
  role: Role;
  onClose: () => void;
  onLetter: (open: boolean) => void;
}

const titles = {
  reasons: '23 reasons why I love you',
  gallery: 'Little Shutrappan to Big Shutrappan',
  gifts: 'The birthday gift room',
  letter: 'A letter from Sanath',
  egg: 'A little secret',
};

const number = (n: number) => String(n).padStart(2, '0');
const media = (name: string) => '/api/photos/' + encodeURIComponent(name);

function PrivateFile<T>({ url, children }: { url: string; children: (data: T) => ReactNode }) {
  const [content, setContent] = useState<T | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    let active = true;
    setFailed(false);
    fetch(url, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data = await readJson<T>(response);
        if (!data) throw new Error();
        return data;
      })
      .then(data => { if (active) setContent(data); })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [url, attempt]);
  if (failed) return <div className="ks-status" role="alert">
    <p>This keepsake couldn’t be opened.</p>
    <button className="ks-action" onClick={() => setAttempt(count => count + 1)}>Try again</button>
  </div>;
  if (!content) return <div className="ks-status" role="status">Unwrapping your surprise…</div>;
  return children(content);
}

// A device that was offline during a reset catches up the next time it joins.
export function syncKeepsakeReset(resetAt: number) {
  try {
    if (localStorage.getItem('chapter23.resetAt') === String(resetAt)) return;
    for (const role of ROLES) {
      localStorage.removeItem('chapter23.reasons.' + role);
      localStorage.removeItem('chapter23.gifts.' + role);
    }
    localStorage.setItem('chapter23.resetAt', String(resetAt));
  } catch { /* The open panel is closed on reset even without storage. */ }
}

// Save only the opened numbers on this device, never personal text or media.
function useOpened(key: string, count: number) {
  const [opened, setOpened] = useState<number[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(saved)) return [...new Set<number>(saved.filter(n => Number.isInteger(n) && n >= 0 && n < count))];
    } catch { /* Storage can be unavailable in a private window. */ }
    return [];
  });
  function mark(index: number) {
    audioManager.chime();
    if (opened.includes(index)) return;
    const next = [...opened, index];
    setOpened(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep progress in the open panel. */ }
  }
  return { opened, mark };
}

// Keep focus on the selected object when returning to the collection.
function useSelection(key: string, count: number) {
  const { opened, mark } = useOpened(key, count);
  const [active, setActive] = useState<number | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const previous = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (active === null && previous.current !== null) {
      grid.current?.querySelector<HTMLButtonElement>('[data-item="' + previous.current + '"]')?.focus();
    } else if (active !== null && previous.current === null) {
      back.current?.focus();
    }
    previous.current = active;
  }, [active]);
  function select(index: number | null) {
    setActive(index);
    if (index !== null) mark(index);
  }
  return { opened, active, select, grid, back };
}

function Reasons({ reasons, role }: { reasons: string[]; role: Role }) {
  const { opened, active, select, grid, back } = useSelection('chapter23.reasons.' + role, reasons.length);
  if (active !== null) return <div className="ks-detail">
    <button ref={back} className="ks-back" onClick={() => select(null)}><ArrowLeft size={16}/> All 23 reasons</button>
    <div aria-live="polite" aria-atomic="true">
      <div className="ks-paper ks-card" key={active}>
        <div className="ks-kicker"><Heart size={14}/> Reason {number(active + 1)} <Heart size={14}/></div>
        <p>{reasons[active]}</p>
        <span>Sanath</span>
      </div>
    </div>
    <div className="ks-nav">
      <button aria-label="Previous reason" onClick={() => select((active + reasons.length - 1) % reasons.length)}><ChevronLeft/></button>
      <span>{opened.length} of {reasons.length} opened</span>
      <button aria-label="Next reason" onClick={() => select((active + 1) % reasons.length)}><ChevronRight/></button>
    </div>
  </div>;
  return <>
    <p className="ks-hint">{opened.length === reasons.length ? 'The best part? I could keep going.' : 'Choose an envelope, in any order.'}</p>
    <div className="ks-notes" ref={grid}>
      {reasons.map((_, i) => <button key={i} data-item={i} className={opened.includes(i) ? 'ks-open' : ''}
        aria-label={'Reason ' + (i + 1) + (opened.includes(i) ? ', opened' : '')} onClick={() => select(i)}>
        <span>{number(i + 1)}</span>
        {opened.includes(i) && <Check size={14} strokeWidth={2.5}/>}
      </button>)}
      <div className="ks-count" aria-label={opened.length + ' of 23 opened'}><Heart size={15}/> {opened.length}/23</div>
    </div>
  </>;
}

const drawings = [Baby, Sun, Flower2, Moon, Heart, CakeSlice];
function Photo({ frame, index }: { frame: BirthdayFrame; index: number }) {
  const [missing, setMissing] = useState(false);
  const Drawing = drawings[index % drawings.length];
  if (frame.photo && !missing) return <img src={media(frame.photo)} alt={frame.caption} onError={() => setMissing(true)}/>;
  return <div className={'ks-placeholder ks-tint-' + index % 5}>
    <div aria-hidden="true"><Stars/><Drawing size={54} strokeWidth={1.1}/><Sparkles/></div>
    <span>{missing ? 'Photo unavailable' : 'Photo placeholder'} · {number(index + 1)}</span>
  </div>;
}

function Album({ frames }: { frames: BirthdayFrame[] }) {
  const [page, setPage] = useState(0);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const current = frames[page];
  const advance = (by: number) => setPage(previous => (previous + by + frames.length) % frames.length);
  return <div className="ks-album" onKeyDown={event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      advance(event.key === 'ArrowLeft' ? -1 : 1);
    }
  }}>
    <div className="ks-scene" aria-live="polite" aria-atomic="true" onTouchStart={event => {
      const point = event.touches[0];
      touch.current = { x: point.clientX, y: point.clientY };
    }} onTouchEnd={event => {
      if (!touch.current) return;
      const dx = event.changedTouches[0].clientX - touch.current.x;
      const dy = event.changedTouches[0].clientY - touch.current.y;
      if (Math.abs(dx) > Math.max(50, Math.abs(dy) * 1.7)) advance(dx < 0 ? 1 : -1);
      touch.current = null;
    }}>
      <figure key={page}>
        <div className="ks-print ks-paper"><Photo frame={current} index={page}/></div>
        <figcaption><h3>{current.caption}</h3><p>{current.text}</p></figcaption>
      </figure>
    </div>
    <div className="ks-nav">
      <button aria-label="Previous photo" onClick={() => advance(-1)}><ChevronLeft/></button>
      <div className="ks-timeline" role="group" aria-label="Photo timeline">
        {frames.map((frame, i) => <button key={i} aria-label={'Photo ' + (i + 1) + ', ' + frame.caption}
          aria-current={i === page ? 'step' : undefined} onClick={() => setPage(i)}>{number(i + 1)}</button>)}
      </div>
      <button aria-label="Next photo" onClick={() => advance(1)}><ChevronRight/></button>
    </div>
  </div>;
}

function Letter({ role, onLetter }: Pick<Props, 'role' | 'onLetter'>) {
  const [unsealed, setUnsealed] = useState(false);
  const callback = useRef(onLetter);
  callback.current = onLetter;
  const paper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!unsealed) return;
    callback.current(true);
    paper.current?.focus({ preventScroll: true });
    return () => callback.current(false);
  }, [unsealed]);
  if (role !== 'Shutrappan') return <div className="ks-status">
    <Mail size={42} strokeWidth={1.1}/><h3>For Shutrappan’s eyes only</h3>
    <p>She can break the seal on her own device.</p>
  </div>;
  if (!unsealed) return <div className="ks-letter">
    <button className="ks-envelope" aria-label="Break the seal and open your birthday letter" onClick={() => { audioManager.chime(); setUnsealed(true); }}>
      <span className="ks-seal"><Heart size={25} strokeWidth={1.3}/></span>
      <span>To my Shutrappan</span>
    </button>
    <p className="ks-hint">Break the seal to read your letter.</p>
  </div>;
  return <div ref={paper} tabIndex={-1} className="ks-unsealed">
    <PrivateFile<BirthdayLetter> url="/api/birthday/letter">{letter => <article className="ks-paper ks-page">
      <div className="ks-kicker">S <Heart size={13}/> S</div>
      <h3>{letter.salutation}</h3>
      {letter.paragraphs.map((paragraph, i) => <p key={i}>{paragraph}</p>)}
      <p className="ks-signature">{letter.signature}</p>
      {!letter.ready && <small>Sample letter · Ready for Sanath’s own words</small>}
    </article>}</PrivateFile>
  </div>;
}

function Recording({ file }: { file: string }) {
  const [missing, setMissing] = useState(false);
  const isVideo = /\.(mp4|webm|mov|m4v)$/i.test(file);
  return <div className="ks-status">
    <Mic size={32} strokeWidth={1.3}/>
    <h3>For your ears, with love</h3>
    {!file || missing ? <>
      <div className="ks-wave" aria-hidden="true">{Array.from({ length: 45 }, (_, i) => <i key={i} style={{ height: 4 + 40 * Math.abs(Math.sin(i / 14) * Math.cos(i * 2.7)) }}/>)}</div>
      <p>{missing ? 'Recording unavailable on this device.' : 'Voice recording placeholder'}</p>
    </> : isVideo
      ? <video controls playsInline preload="metadata" src={media(file)} onError={() => setMissing(true)} aria-label="Birthday video"/>
      : <audio controls preload="metadata" src={media(file)} onError={() => setMissing(true)} aria-label="Birthday voice message"/>}
  </div>;
}

// Ids are saved on each device, so they stay fixed. 0 was a second copy of the letter.
const presents = [
  { id: 1, name: 'Our memories' }, { id: 2, name: 'A little mischief' },
  { id: 3, name: 'My voice' }, { id: 4, name: 'A secret' },
];
function Parcel({ index }: { index: number }) {
  return <span className={'ks-box ks-box-' + index} aria-hidden="true"><i/><b><i/></b></span>;
}

function Gifts({ gifts, role }: Pick<Props, 'role'> & { gifts: BirthdayContent['gifts'] }) {
  const { opened, active, select, grid, back } = useSelection('chapter23.gifts.' + role, 5);
  const remaining = presents.slice(0, -1).filter(({ id }) => !opened.includes(id)).length;
  const locked = gifts.lockFinal && remaining > 0;
  if (active !== null) return <div className={'ks-detail ks-present-' + active}>
    <button ref={back} className="ks-back" onClick={() => select(null)}><ArrowLeft size={16}/> All gifts</button>
    <div className="ks-unwrapping"><Parcel index={active}/></div>
    <div className="ks-reveal">
      {active === 1 && <Album frames={gifts.memories}/>}
      {active === 2 && <div className="ks-paper ks-card ks-mischief">
        <div className="ks-kicker"><Sparkles size={15}/> Birthday decree <Sparkles size={15}/></div>
        <p>{gifts.message}</p><span>Signed, Sanath</span>
      </div>}
      {active === 3 && <Recording file={gifts.recording}/>}
      {active === 4 && <div className="ks-ticket ks-paper">
        <div className="ks-kicker"><Stars size={17}/> Chapter 23 <Stars size={17}/></div>
        <h3>Admit two</h3><p>{gifts.secret}</p>
        <div><span>Sanath &amp; Shutrappan</span><Heart size={18}/><span>No expiry</span></div>
      </div>}
    </div>
  </div>;
  return <>
    <p className="ks-hint" aria-live="polite">{locked
      ? 'Open ' + remaining + (remaining === 1 ? ' more gift' : ' more gifts') + ' to unlock the secret.'
      : gifts.lockFinal ? 'The secret is yours to open.' : 'Pick any ribbon to unwrap your gift.'}</p>
    <div className="ks-gifts" ref={grid}>
      {presents.map(({ id: i, name }) => <button key={i} data-item={i} disabled={i === 4 && locked} onClick={() => select(i)}
        aria-label={name + (opened.includes(i) ? ', opened' : '')}>
        <Parcel index={i}/>
        <span>{i === 4 && locked ? <LockKeyhole size={13}/> : opened.includes(i) && <Check size={14}/>} {name}</span>
      </button>)}
    </div>
  </>;
}

const symbols = [Heart, Moon, CakeSlice, Sun, Flower2, Stars];
function Egg({ egg, index }: { egg: BirthdayContent['eggs'][number]; index: number }) {
  const Symbol = symbols[index % symbols.length];
  return <article className="ks-egg ks-paper">
    <div className="ks-kicker"><Symbol size={22} strokeWidth={1.3}/> Secret {number(index + 1)} of 06</div>
    <h3>{egg.title}</h3>
    <p>{egg.text}</p>
    {egg.text.includes('[') && <small>Sample message · Personal detail placeholder</small>}
  </article>;
}

export function Keepsakes({ section, index, role, onClose, onLetter }: Props) {
  return <Dialog className={'keepsakes ks-' + section + '-panel'} title={titles[section]} onClose={onClose}>
    {section === 'letter' ? <Letter role={role} onLetter={onLetter}/> :
      <PrivateFile<BirthdayContent> key={section + role} url="/api/birthday">{data => {
        if (section === 'reasons') return <Reasons reasons={data.reasons} role={role}/>;
        if (section === 'gallery') return <Album frames={data.gallery}/>;
        if (section === 'gifts') return <Gifts gifts={data.gifts} role={role}/>;
        return <Egg index={index} egg={data.eggs[index]}/>;
      }}</PrivateFile>}
  </Dialog>;
}
