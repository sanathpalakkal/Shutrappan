import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AudioLines, Check, CheckCheck, ChevronRight, Heart, Leaf, MessageCircle, Mic, MicOff, Moon, Pause, Play, RotateCcw, Send, Settings2, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { BENCH, distance, partnerOf, type Quality, type Role } from '../shared/types';
import { readJson, unavailableMessage } from './api';
import { audioManager, type MusicMood } from './audio';
import { Brand, Dialog, Joystick } from './components';
import { memories } from './content';
import { useVoice } from './useVoice';
import { useWorld } from './useWorld';
import { ChapterMark, CoverMark, Fullscreen, Opening, Preparing } from './birthday/Opening';
import type { NearProp } from './world/PhysicsWorld';
import { BirthdayActions, cakeAction, Explore, Finale, Snapshot, Together, TreatReveal, useBirthdaySong, type BirthdayPanel, type Zone } from './birthday/Celebration';
import { GoodNight, useNight } from './birthday/GoodNight';
import { SharedSong } from './birthday/SharedSong';
import { Keepsakes, syncKeepsakeReset, type Keepsake } from './birthday/Keepsakes';
const birthday = !/^\/anniversary\/?$/.test(location.pathname);
const entryRoles: Role[] = birthday ? ['Shutrappan', 'Sanath'] : ['Sanath', 'Shutrappan'];
if (!birthday) {
  document.title = 'Two Years. One Story. — Sanath & Shutrappan';
  document.querySelector('link[rel="icon"]')?.setAttribute('href', '/favicon.svg');
}
const Garden = lazy(() => import('./world/Garden'));
type Panel = BirthdayPanel | 'login' | 'settings' | 'reset' | 'music' | 'story' | 'memory' | 'letter' | 'chat' | 'ending' | null;
const introLines = ['Two years. One story.', 'No matter how far we are…', 'Tonight, we’re together.', 'Happy 2nd Anniversary.'];
const readPreference = (key: string, fallback: string) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const savePreference = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Preferences are optional. */ } };
class SceneBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? <div className="scene-error"><Leaf size={30}/><h2>The garden needs a little more light.</h2><p>3D graphics could not start. Try a current browser with hardware acceleration enabled.</p><button onClick={() => location.reload()}>Try again</button></div> : this.props.children; }
}
function EntryChoice({ person }: { person: Role }) {
  return <>
    <span className={`portrait ${person.toLowerCase()}`}>{person[0]}</span><strong>{person}</strong>
    <small>{person === 'Sanath' ? 'Here for my favourite person.' : 'Right where I belong.'}</small>
  </>;
}

export default function App() {
  const room = useWorld(birthday);
  const [code,setCode] = useState('');
  const [unsealed,setUnsealed] = useState(false);
  const [photo,setPhoto] = useState('');
  const [nearProp,setNearProp] = useState<NearProp | null>(null);
  const [playing,setPlaying] = useState(false);
  const { role, world, connection } = room;
  const [panel, setPanel] = useState<Panel>(null);
  const [resetting, setResetting] = useState(false);
  const previousRound = useRef<number | undefined>(undefined);
  const [loaded, setLoaded] = useState(false);
  const [graphicsFailed, setGraphicsFailed] = useState(false);
  const [entered, setEntered] = useState(false);
  const [intro, setIntro] = useState(() => readPreference('anniversary.intro', '') ? 4 : 0);
  const [now, setNow] = useState(Date.now());
  const [selectedRole, setSelectedRole] = useState<Role>(birthday ? 'Shutrappan' : 'Sanath');

  const [joining, setJoining] = useState(false);
  const [quality, setQuality] = useState<Quality>(() => readPreference('anniversary.quality', (navigator.hardwareConcurrency || 4) <= 4 || /Mobi|Android/i.test(navigator.userAgent) ? 'medium' : 'high') as Quality);
  const [reducedMotion, setReducedMotion] = useState(() => readPreference('anniversary.motion', matchMedia('(prefers-reduced-motion: reduce)').matches ? 'true' : 'false') === 'true');
  const [audio, setAudio] = useState(audioManager.getSettings());
  const [zone, setZone] = useState<Zone>(null);
  const [nearMemory, setNearMemory] = useState(0);
  const [openMemory, setOpenMemory] = useState(0);
  const [chatDraft, setChatDraft] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [seenMessages, setSeenMessages] = useState(0);
  const [welcome, setWelcome] = useState('');
  const [showTips, setShowTips] = useState(true);
  const [letter, setLetter] = useState<{ salutation: string; paragraphs: string[]; signature: string; ready: boolean } | null>(null);
  const [letterError, setLetterError] = useState('');
  const input = useRef({ x: 0, y: 0 });
  const previousPartner = useRef(false);
  const chatBottom = useRef<HTMLDivElement>(null);
  const partner = role ? partnerOf(role) : 'Shutrappan';
  const partnerOnline = !!world?.players[partner].online;
  const voice = useVoice(room.socket, role, partnerOnline);
  const mine = role ? world?.players[role] : null;
  const cakeComplete = world?.ceremony.phase === 'complete';
  const busy = !!world && (['countdown', 'cut'].includes(world.ceremony.phase) || !!world.interaction && world.interaction.kind !== 'hold');
  const consent = world?.invitation && world.invitation.from !== role && world.invitation.expiresAt > now + room.offset.current ? world.invitation : null;
  const elapsed = world?.ceremony.startAt ? now + room.offset.current - world.ceremony.startAt : -1;
  const surpriseElapsed = world?.surpriseAt ? now + room.offset.current - world.surpriseAt : -1;
  const inFinale = surpriseElapsed >= 0 && surpriseElapsed < 42000;
  const nightAt = role && mine?.animation === 'rest' ? world?.goodnight?.[role] : undefined;
  const nightElapsed = nightAt ? now + room.offset.current - nightAt : -1;
  const [songPlaying, setSongPlaying] = useState(false);
  const night = useNight(birthday && mine?.animation === 'rest', world?.songAt, room.offset);
  const close = () => { setCode(''); setPanel(null); };
  const resetBirthday = async () => {
    if (!world || resetting) return;
    setResetting(true);
    const result = await room.action({ type: 'reset', createdAt: world.createdAt });
    setResetting(false);
    if (!result.ok) close(); // Reveal the connection or server error.
  };
  useEffect(() => {
    const previous = previousRound.current;
    previousRound.current = world?.createdAt;
    if (!birthday || !world?.resetAt) return;
    syncKeepsakeReset(world.resetAt);
    if (!previous || previous === world.createdAt) return;
    input.current = { x: 0, y: 0 };
    setPanel(null);
    setZone(null);
    setNearMemory(0);
    setOpenMemory(0);
    setUnsealed(false);
    setShowTips(true);
    room.setNotice('Birthday reset. You’re both back at the entrance.');
  }, [world?.createdAt, world?.resetAt, room.setNotice]);
  const onCover = birthday && !entered;
  const sceneActive = entered && (!birthday || loaded);
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', birthday && !entered ? '#ffebcc' : '#17112e');
  }, [entered]);
  const codeNeeded = room.requiresCode && room.returning !== selectedRole;
  const savePhoto = useCallback((url:string)=>{
    setPhoto(url);
    room.setNotice(url?'Your photo is ready. Tap the thumbnail to save it.':'The photo could not be taken. Try again.');
  },[room.setNotice]);
  useBirthdaySong(entered && birthday, cakeComplete ? null : world?.ceremony.litAt, room.offset, room.setNotice);
  useEffect(()=>{
    if(birthday && (inFinale || world?.ceremony.phase==='countdown' || world?.ceremony.phase==='cut')) setPanel(null);
  },[inFinale,world?.ceremony.phase]);

  useEffect(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    const invitedRole = params.get('role');
    if (invitedRole === 'Sanath' || invitedRole === 'Shutrappan') setSelectedRole(invitedRole);
    if (params.has('code')) history.replaceState(null, '', location.pathname + location.search);
    const timer = setInterval(() => setNow(Date.now()), 150);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (birthday || !loaded || entered) return;
    const timer = setInterval(() => setIntro(line => Math.min(line + 1, 4)), reducedMotion ? 1800 : 3000);
    return () => clearInterval(timer);
  }, [loaded, entered, reducedMotion]);
  useEffect(() => {
    if (connection === 'online' && world && role) { setEntered(true); setPanel(old => old === 'login' ? null : old); if(!birthday) savePreference('anniversary.intro', 'true'); }
  }, [connection, !!world, role]);
  useEffect(() => {
    if (!entered) return;
    if (partnerOnline && !previousPartner.current) {
      audioManager.chime(); setWelcome('Together again.');
      const timeout = setTimeout(() => setWelcome(''), 6500);
      previousPartner.current = true;
      return () => clearTimeout(timeout);
    }
    previousPartner.current = partnerOnline;
  }, [partnerOnline, entered]);
  useEffect(() => { if (!room.notice) return; const timeout = setTimeout(() => room.setNotice(''), 6000); return () => clearTimeout(timeout); }, [room.notice]);
  useEffect(() => { if (!entered) return; const timeout = setTimeout(() => setShowTips(false), 22000); return () => clearTimeout(timeout); }, [entered, world?.resetAt]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && entered && !panel && !consent) setPanel('settings'); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [entered, panel, consent]);
  useEffect(() => { if (panel === 'chat') { setSeenMessages(room.messages.length); chatBottom.current?.scrollIntoView({ behavior: 'smooth' }); } }, [room.messages.length, panel]);
  useEffect(() => {
    if (birthday || panel !== 'letter') return;
    const controller = new AbortController();
    setLetter(null); setLetterError('');
    void fetch('/api/letter', { signal: controller.signal }).then(async response => {
      const content = await readJson<{ error?: string; salutation: string; paragraphs: string[]; signature: string; ready: boolean }>(response);
      if (!content) throw new Error(unavailableMessage(response, 'Your letter could not be opened.'));
      if (!response.ok) throw new Error(content.error || 'Your letter could not be opened.');
      setLetter(content);
    }).catch(error => { if (!controller.signal.aborted) setLetterError(error instanceof Error ? error.message : 'Your letter could not be opened.'); });
    return () => controller.abort();
  }, [panel]);
  useEffect(() => {
    let mood: MusicMood = !entered ? 'intro' : partnerOnline ? 'together' : 'waiting';
    if (zone === 'cake' && partnerOnline) mood = 'cake';
    if (zone === 'memory' || panel === 'memory') mood = 'memory';
    if (mine?.animation === 'sit' || mine?.animation === 'eat') mood = 'sitting';
    if (mine?.animation === 'rest') mood = songPlaying ? 'earphones' : 'lullaby';
    if (world?.interaction?.kind === 'hold') mood = 'holding';
    if (world?.interaction?.kind === 'hug') mood = 'hug';
    if (world?.interaction?.kind === 'feed') mood = 'feeding';
    if (world?.ceremony.phase === 'countdown') mood = 'countdown';
    if (world?.ceremony.phase === 'cut' || cakeComplete && elapsed < 20000 && elapsed > 0) mood = 'celebration';
    if (inFinale) mood = 'surprise';
    if (panel === 'ending' || world?.surpriseAt && mine?.animation === 'sit') mood = 'ending';
    if (panel === 'letter'||unsealed) mood = 'letter';
    audioManager.setMood(mood);
  }, [entered, partnerOnline, zone, panel, unsealed, mine?.animation, world?.interaction?.kind, world?.ceremony.phase, cakeComplete, elapsed < 20000, inFinale, !!world?.surpriseAt, songPlaying]);
  useEffect(() => {
    audioManager.setEnvironment({ lake: mine ? Math.max(0, Math.min(1, (-mine.position[2] - 3) / 11)) : .1, night: .6, walking: mine?.animation === 'walk' });
  }, [mine?.position[2], mine?.animation]);
  useEffect(() => {
    if (birthday || !role || !world || !cakeComplete || world.surpriseAt || !partnerOnline || distance(world.players[role].position, BENCH) > 3 || distance(world.players[partner].position, BENCH) > 3) return;
    void room.action({ type: 'surprise' });
  }, [zone, cakeComplete, partnerOnline, !!world?.surpriseAt, world ? distance(world.players[partner].position, BENCH) < 3 : false]);

  const startAudio = async () => { try { await audioManager.start(); setPlaying(true); } catch { room.setNotice('Music is unavailable in this browser. You can still explore together.'); } };
  const enter = () => { setPanel('login'); void startAudio(); };
  const chooseCharacter = async (person: Role) => { if (joining || connection === 'connecting') return; setSelectedRole(person); setJoining(true); void startAudio(); await room.login(person,code.trim()); setCode(''); setJoining(false); };
  const onNear = useCallback((next: Zone, index?: number) => { setZone(next); if (index !== undefined) setNearMemory(index); }, []);
  const inspectMemory = async (index: number) => { const result = await room.action({ type: 'memory', index }); if (result.ok) { setOpenMemory(index); setPanel('memory'); } };
  const interact = () => {
    if (panel || busy || connection !== 'online') return;
    if (birthday && zone==='cake' && mine?.animation!=='eat' && role && world) {
      const next=cakeAction(role,world);
      if (next && (next.type!=='blow'|| Date.now()+room.offset.current >= (world.ceremony.litAt??0)+1500)) void room.action(next);
    }
    else if (birthday && (zone==='rest' || mine?.animation==='rest')) void room.action({ type: mine?.animation==='rest' ? 'stand' : 'rest' });
    else if (birthday && (zone==='lunch' || mine?.animation==='eat')) void room.action({ type: mine?.animation==='eat' ? 'stand' : 'eat' });
    else if (birthday && (zone==='gifts'||zone==='gallery'||zone==='reasons')) setPanel(zone);
    else if (zone === 'cake' && !cakeComplete) void room.action({ type: 'ready' });
    else if (zone === 'memory') void inspectMemory(nearMemory);
    else if (zone === 'letter') { if (role === 'Shutrappan') setPanel('letter'); else room.setNotice('This letter is waiting for Shutrappan.'); }
    else if (zone === 'bench') void room.action({ type: mine?.animation === 'sit' ? 'stand' : 'sit' });
  };
  const play = (prop: NearProp | null = nearProp) => {
    if (!prop || panel || connection !== 'online') return;
    void room.action({ type: prop.kind === 'gift' ? 'unwrap' : 'pop', index: prop.index });
  };
  const tapProp = (prop: NearProp, close: boolean) => {
    if (close) play(prop); else room.setNotice('Walk a little closer to open this gift.');
  };
  const updateAudio = (key: 'volume' | 'muted' | 'paused', value: number | boolean) => {
    if (key === 'volume') audioManager.setVolume(value as number);
    if (key === 'muted') audioManager.setMuted(value as boolean);
    if (key === 'paused') { void startAudio(); audioManager.setPaused(value as boolean); }
    setAudio(audioManager.getSettings());
  };
  const leave = async () => { await room.logout(); setEntered(false); if(birthday) setLoaded(false); setPhoto(''); setZone(null); setChatDraft(''); setSeenMessages(0); setShowTips(true); setWelcome(''); close(); input.current = { x: 0, y: 0 }; };
  const controlsEnabled = sceneActive && connection === 'online' && !panel && !consent && !inFinale;
  const hasUnread = room.messages.length > seenMessages && panel !== 'chat';
  const memory = memories[openMemory];

  return <main className={`experience ${birthday?'birthday':''} ${entered ? 'is-entered' : 'is-welcome'} ${reducedMotion ? 'reduce-motion' : ''} ${graphicsFailed ? 'graphics-failed' : ''} ${mine?.animation === 'sit' ? 'is-seated' : ''}`}>
    {(!birthday || entered) && <div className={`world-view ${loaded ? 'is-loaded' : ''}`}><SceneBoundary onError={() => { setLoaded(true); setGraphicsFailed(true); }}><Suspense fallback={null}><Garden birthday={birthday} onPhoto={savePhoto} world={world} role={role} entered={entered} quality={quality} reducedMotion={reducedMotion} input={input} onMove={room.move} socket={room.socket} onInteract={interact} onPlay={() => play()} onNearProp={setNearProp} onTapProp={tapProp} onNear={onNear} onReady={() => setLoaded(true)} controlsEnabled={controlsEnabled} /></Suspense></SceneBoundary></div>}
    {birthday && entered && !loaded && <Preparing/>}
    <div className="vignette" aria-hidden="true" />
    <header className={birthday && (world?.ceremony.phase==='cut'||world?.ceremony.phase==='countdown')?'topbar cake-shot':'topbar'}>{birthday ? (entered ? <ChapterMark/> : <CoverMark/>) : <Brand />}
      {entered && <div className={`presence ${connection !== 'online' ? 'is-reconnecting' : ''}`}><span className={`presence-dot ${partnerOnline && connection === 'online' ? 'together' : ''}`} />{connection !== 'online' ? 'Reconnecting…' : partnerOnline ? 'Here, together' : `Waiting for ${partner}…`}<span className="presence-count">{partnerOnline ? '2' : '1'} / 2</span></div>}
      <nav className="top-actions" aria-label="Experience controls">
        {birthday && entered && <button className="icon-button explore-button" onClick={()=>setPanel('explore')}><Sparkles size={17}/> Explore</button>}
        {!birthday && entered && <button className="text-button story-button" onClick={() => setPanel('story')}>Our story <span>{mine?.memories.length || 0}/6</span></button>}
        {birthday && !entered ? <button className="icon-button music-toggle" aria-label="Music controls" onClick={()=>{void startAudio();setPanel('music')}}>
          {playing&&!audio.muted&&!audio.paused ? <AudioLines size={17}/>:<VolumeX size={17}/>} Music {playing&&!audio.muted&&!audio.paused?'on':'off'}
        </button> : <button className={`icon-button ${audio.muted || audio.paused ? 'is-muted' : ''}`} aria-label="Music controls" onClick={() => { void startAudio(); setPanel('music'); }}>{audio.muted || audio.paused ? <VolumeX size={19} /> : <AudioLines size={19} />}</button>}
        {(!birthday||entered) && <button className="icon-button" aria-label="Settings" onClick={() => setPanel('settings')}><Settings2 size={19} /></button>}
        {birthday&&!entered&&<Fullscreen notice={room.setNotice}/>}
      </nav>
    </header>

    {!entered && birthday && <Opening onEnter={enter}/>}
    {!entered && !birthday && <>
      <section className={`welcome-screen ${loaded ? 'ready' : ''}`} aria-label="Welcome to our anniversary">
        <div className="eyebrow"><span /> A PLACE FOR OUR SECOND CHAPTER <span /></div>
        <div className="intro-caption" aria-live="polite" key={intro}>{intro < 4 && loaded ? introLines[intro] : 'Some places are made for just two.'}</div>
        <h1>Two years.<br /><em>One story.</em></h1>
        <p className="welcome-subtitle">No matter how far we are,<br className="mobile-break" /> tonight, we’re together.</p>
        <button className="primary enter-button" onClick={() => void enter()} disabled={!loaded || joining}><span>{!loaded ? 'Preparing our little world…' : joining ? 'Opening the garden…' : 'Enter our world'}</span><Sparkles size={17} strokeWidth={1.4}/></button>
        <span className="welcome-note"><HeadphoneIcon /> Best with headphones. Better with you.</span>
      </section>
      <footer className="welcome-footer"><span>A LITTLE PLACE IN THE WORLD, JUST FOR US.</span><div className="names">Sanath <span>×</span> Shutrappan</div><span><Heart size={12}/> MADE FOR TWO</span></footer>
      {!loaded && <div className="loading-cover"><span className="loading-ring"/><p>Making room for a little magic.</p></div>}
    </>}

    {sceneActive && <>
      {!birthday && <div className="chapter-label"><span>CHAPTER 02</span><p>{world?.surpriseAt ? 'Under the same stars' : cakeComplete ? 'The rest of our story' : 'An evening for us'}</p></div>}
      {!birthday && !!welcome && !busy && <div className="arrival" aria-live="polite"><span className="eyebrow">NO MORE DISTANCE, FOR A WHILE</span><h2>{welcome}</h2></div>}
      {connection !== 'online' && <div className="connection-banner" role="status"><span className="loading-ring small"/><div><strong>Finding our way back…</strong><p>Your place and our story are safe.</p>{room.error && <small>{room.error}</small>}{connection === 'error' && <button className="text-button" onClick={async () => { await leave(); setPanel('login'); }}>Choose your character</button>}</div></div>}
      {birthday && world?.ceremony.phase === 'countdown' && elapsed<3000 && <div className="cake-count" aria-live="polite">{elapsed<0?'Together':3-Math.floor(elapsed/1000)}</div>}
      {!birthday && world?.ceremony.phase === 'countdown' && <div className="cinematic-overlay"><span className="eyebrow">ONE MOMENT. BOTH OF US.</span><h2 className="countdown">{elapsed < 0 ? 'Together' : elapsed < 3000 ? Math.max(1, 3 - Math.floor(elapsed / 1000)) : birthday?'Together!':'Make a wish'}</h2><p>{birthday?'Time to cut the cake.':'Ready for another beautiful year?'}</p></div>}
      {world?.ceremony.phase === 'cut' && (!birthday||elapsed>=9090) && <div className="cinematic-overlay celebration"><span className="eyebrow">SANATH × SHUTRAPPAN</span><h2>{birthday?'Happy 23rd Birthday, Shutrappan!':'Happy Anniversary.'}</h2><p>{birthday?'A whole sky full of wishes for you.':'Two years. And I’d choose you all over again.'}</p></div>}
      {!birthday && world?.interaction?.kind === 'feed' && <div className="moment-caption">Distance can’t stop us from sharing this moment.</div>}
      {!birthday && world?.interaction?.kind === 'hug' && <div className="moment-caption">Right here. With you.</div>}
      {birthday && world && <TreatReveal world={world}/>}
      {birthday && inFinale && <Finale elapsed={surpriseElapsed}/>}
      {!birthday && inFinale && <div className="cinematic-overlay finale" key={Math.floor(surpriseElapsed / 6500)}><span className="eyebrow">A NEW CHAPTER, THE SAME US</span>{surpriseElapsed >= 19500 && surpriseElapsed < 29000 ? <><div className="ending-lines"><p>730+ days.</p><p>Thousands of conversations.</p><p>Countless memories.</p></div><h2 className="final-thought">And somehow, this still feels<br/>like the beginning.</h2></> : <><h2>{surpriseElapsed < 6500 ? 'Chapter 2 Complete.' : surpriseElapsed < 13000 ? 'Ready for Chapter 3?' : surpriseElapsed < 19500 ? 'I choose you. Again.' : surpriseElapsed < 36000 ? 'Happy 2nd Anniversary.' : 'See you in Chapter 3.'}</h2><p>{surpriseElapsed >= 29000 ? 'Sanath × Shutrappan' : 'Under the same sky. Always.'}</p></>}</div>}
      {birthday && mine?.animation === 'rest' && world?.songAt && night.loaded && !night.music && <SharedSong key={world.songAt} startAt={world.songAt - room.offset.current} volume={audio.muted || audio.paused ? 0 : Math.min(1, audio.volume * 2.5)} onPlaying={setSongPlaying}/>}
      {birthday && role && nightAt && <GoodNight role={role} note={night.note} elapsed={nightElapsed} wake={() => void room.action({ type: 'stand' })}/>}
      {(!busy || birthday && !!world?.interaction) && !inFinale && !nightAt && <>
        {birthday && world && role ? <BirthdayActions role={role} world={world} act={room.action} zone={zone} interact={interact} near={nearProp} play={() => play()} now={now+room.offset.current} open={setPanel} photo={photo} muted={audio.muted||audio.paused||!audio.volume}/> : <>
        <div className="place-label"><span className="tiny-line"/><span>{zone === 'bench' ? 'THE LAKESIDE' : zone === 'memory' ? 'OUR STORY' : zone === 'letter' ? 'FOR YOU' : 'THE ANNIVERSARY GARDEN'}</span><small><Moon size={12}/> {world && now - world.createdAt > 240000 ? 'Beneath the stars' : 'A little after sunset'}</small></div>
        <div className="bottom-center">
          {zone === 'cake' && !cakeComplete ? <div className="interaction-card"><span className="eyebrow">A MOMENT MADE FOR TWO</span><h3>Ready to cut our anniversary cake?</h3><p>{partnerOnline ? world?.ceremony.ready.includes(partner) ? `${partner} is ready. Just waiting for you.` : 'Both of us. One little wish.' : `Let’s wait for ${partner}. There’s no hurry.`}</p><button className="primary" disabled={!partnerOnline || world?.ceremony.ready.includes(role!)} onClick={() => void room.action({ type: 'ready' })}>{world?.ceremony.ready.includes(role!) ? <><Check size={17}/> Waiting for your love…</> : <>I’m Ready <span className="keycap">E</span></>}</button><div className="readiness"><span className={world?.ceremony.ready.includes('Sanath') ? 'ready' : ''}>Sanath {world?.ceremony.ready.includes('Sanath') ? <Check size={12}/> : <i/>}</span><span className={world?.ceremony.ready.includes('Shutrappan') ? 'ready' : ''}>Shutrappan {world?.ceremony.ready.includes('Shutrappan') ? <Check size={12}/> : <i/>}</span></div></div>
          : zone === 'memory' ? <button className="context-pill" onClick={() => void inspectMemory(nearMemory)}><span className="context-icon"><Sparkles size={19}/></span><span><small>OUR STORY · {String(nearMemory + 1).padStart(2, '0')}</small>{memories[nearMemory].title}</span><span className="keycap">E</span></button>
          : zone === 'letter' ? <button className="context-pill" onClick={interact}><span className="context-icon"><Heart size={19}/></span><span><small>A FEW WORDS, JUST FOR YOU</small>{role === 'Shutrappan' ? 'Open your letter' : 'For Shutrappan'}</span><span className="keycap">E</span></button>
          : zone === 'bench' ? <div className="bench-actions"><button className="context-pill" onClick={interact}><span className="context-icon"><Moon size={19}/></span><span><small>STAY A LITTLE LONGER</small>{mine?.animation === 'sit' ? 'Stand up' : 'Sit beneath the stars'}</span><span className="keycap">E</span></button>{world?.surpriseAt && <button className="text-button" onClick={() => setPanel('ending')}>Our next chapter <ChevronRight size={14}/></button>}{!cakeComplete && <small>The path beyond the lights will open after our celebration.</small>}</div>
          : !partnerOnline ? <div className="gentle-hint"><span className="small-star">✧</span><p>Someone special is on the way.</p><span>The garden is yours to wander.</span></div>
          : cakeComplete ? <div className="gentle-hint"><span className="small-star">✧</span><p>There’s a little more magic by the lake.</p><span>Follow the golden lights, together.</span></div>
          : <div className="gentle-hint"><span className="small-star">✧</span><p>Meet me by the candlelight.</p><span>Walk toward our anniversary table.</span></div>}
          {partnerOnline && <div className="social-actions"><button onClick={() => void room.action({ type: 'wave' })}>Wave <span>♡</span></button>{cakeComplete && !world?.fed.includes(role!) && <button onClick={() => void room.action({ type: 'feed' })}>Give cake to {partner}</button>}{cakeComplete && <button onClick={() => void room.action({ type: 'request', kind: 'hug' })}><Heart size={14}/> Hug</button>}{!birthday && world?.interaction?.kind === 'hold' ? <button onClick={() => void room.action({ type: 'release' })}>Let go gently</button> : cakeComplete && <button onClick={() => void room.action({ type: 'request', kind: 'hold' })}>Hold hands</button>}</div>}
        </div>
        </>}
        {showTips && <div className="movement-hint"><div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>to wander</span></div><p>Drag to look around · Scroll to get closer</p></div>}
        {controlsEnabled && !busy && <Joystick key={world?.createdAt} input={input}/>}
        <div className="communication"><button className={`icon-button ${voice.state === 'on' ? 'active' : ''}`} onClick={() => void voice.toggle()} disabled={!partnerOnline} aria-label={voice.state === 'off' || voice.state === 'error' ? 'Enable voice chat' : 'Turn off microphone'}>{voice.state === 'on' || voice.state === 'connecting' ? <Mic size={19}/> : <MicOff size={19}/>}</button><button className="icon-button chat-button" onClick={() => setPanel('chat')} aria-label="Open our conversation"><MessageCircle size={20}/>{hasUnread && <span className="unread-dot"/>}</button></div>
      </>}
      {voice.state === 'connecting' && <div className="voice-note">Waiting for both microphones…</div>}
      {voice.error && <div className="voice-note" role="status">{voice.error}</div>}
    </>}
    {room.notice && <div className="toast" role="status">{room.notice}<button onClick={() => room.setNotice('')} aria-label="Dismiss"><X size={15}/></button></div>}

    {birthday && role && panel && ['letter','gallery','gifts','reasons'].includes(panel) && <Keepsakes role={role} section={panel as Keepsake} onClose={close} onLetter={setUnsealed}/>}
    {panel==='explore' && role && world && <Explore role={role} world={world} act={room.action} open={setPanel} close={close}/>}
    {panel==='together' && role && world && <Together role={role} world={world} act={room.action} close={close}/>}
    {panel==='snapshot' && <Snapshot photo={photo} close={close}/>}
    {panel === 'login' && <Dialog title="Choose your character." onClose={close} className="login-panel">
      {!birthday && <p className="panel-intro">The world can wait. Pick your character and come into our garden.</p>}
      <div className="role-options" aria-busy={joining || connection === 'connecting'}>
        {entryRoles.map(person => <button type="button" key={person} className={`role-option ${selectedRole === person ? 'selected' : ''}`} disabled={joining || connection === 'connecting'} onClick={() => { if(room.requiresCode) { setSelectedRole(person); setCode(''); } else void chooseCharacter(person); }}>
          <EntryChoice person={person}/>
          <span className="selection-dot"><ChevronRight size={12}/></span>
        </button>)}
      </div>
      {room.requiresCode && <form onSubmit={e=>{e.preventDefault(); void chooseCharacter(selectedRole)}}>
        {codeNeeded && <><label htmlFor="entry-code" className="field-label">Private code for {selectedRole}</label>
          <div className="invitation-input"><input id="entry-code" type="password" required autoComplete="current-password" value={code} onChange={e=>setCode(e.target.value)}/></div></>}
        <button className="primary full" disabled={joining||connection==='connecting'}>Enter as {selectedRole}</button>
      </form>}
      {(joining || connection === 'connecting') && <p className="panel-intro" role="status">Opening the garden for {selectedRole}…</p>}
      {room.error && <p className="error-text" role="alert">{room.error}</p>}
      {!birthday && <p className="privacy-note"><Heart size={12}/> Two characters. One shared story.</p>}
    </Dialog>}
    {panel === 'settings' && <Dialog title="Make yourself at home." onClose={close}><p className="panel-intro">A few little comforts for your evening.</p>{birthday&&document.fullscreenEnabled&&<div className="screen-option">Fullscreen <Fullscreen notice={room.setNotice}/></div>}<div className="setting-block"><label>Garden detail</label><p>Choose a lighter garden if movement feels slow.</p><div className="segmented">{(['low', 'medium', 'high'] as Quality[]).map(q => <button key={q} aria-pressed={quality === q} className={quality === q ? 'selected' : ''} onClick={() => { setQuality(q); savePreference('anniversary.quality', q); }}>{q}</button>)}</div></div><label className="setting-row"><span>Gentler motion<small>Still skies and quieter camera movements.</small></span><input type="checkbox" checked={reducedMotion} onChange={e => { setReducedMotion(e.target.checked); savePreference('anniversary.motion', String(e.target.checked)); }}/></label>
      {birthday && entered && world && <button className="reset-birthday" disabled={connection !== 'online'} onClick={() => setPanel('reset')}>
        <RotateCcw size={17}/> Reset birthday <ChevronRight size={16}/>
      </button>}
      <div className="controls-guide"><h3>Find your way</h3><p><kbd>W A S D</kbd> or <kbd>↑ ↓ ← →</kbd> Walk</p><p><kbd>Shift</kbd> Walk a little faster <kbd>E</kbd> Interact</p><p>Drag to turn your view. Scroll to zoom.</p><p className="mobile-copy">On a phone: left thumb to walk, drag the garden to look.</p></div>{entered && <div className="settings-footer"><span><CheckCheck size={16}/> Your story saves itself.</span><button className="text-button" onClick={() => void leave()}>Leave the garden</button></div>}</Dialog>}
    {birthday && world && panel === 'reset' && <Dialog title="Reset the birthday?" onClose={close} className="reset-panel">
      <p className="panel-intro">Both players will return to the entrance. The cake, balloons, gifts, 23 reasons and fireworks will start over.</p>
      <p className="panel-intro">You’ll keep your chat, photos, settings and anniversary progress. This reset can’t be undone.</p>
      <button className="primary full" disabled={resetting || connection !== 'online'} onClick={() => void resetBirthday()}>
        <RotateCcw size={17}/> {resetting ? 'Resetting…' : 'Reset for both'}
      </button>
      <button className="text-button full" disabled={resetting} onClick={() => setPanel('settings')}>Cancel</button>
    </Dialog>}
    {panel === 'music' && <Dialog title={onCover ? 'Birthday music' : 'A little atmosphere.'} onClose={close} className="music-panel">
      <div className="record-art"><AudioLines size={42} strokeWidth={.8}/></div>
      {onCover ? <h3>For Shutrappan</h3> : <>
        <span className="eyebrow">OUR EVENING SOUNDTRACK</span>
        <h3>Notes for the two of us</h3>
        <p className="panel-intro">Soft piano, warm strings, and a little night air.<br/>The music follows our story.</p>
      </>}
      <div className="playback"><button className="icon-button large" aria-label={audio.paused ? 'Play music' : 'Pause music'} onClick={() => updateAudio('paused', !audio.paused)}>{audio.paused ? <Play size={22}/> : <Pause size={22}/>}</button><button className="icon-button" aria-label={audio.muted ? 'Unmute' : 'Mute'} onClick={() => updateAudio('muted', !audio.muted)}>{audio.muted ? <VolumeX size={20}/> : <Volume2 size={20}/>}</button></div><label className="volume-label" htmlFor="volume">Volume<span>{Math.round(audio.volume * 100)}%</span></label><input id="volume" type="range" min="0" max="1" step="0.01" value={audio.volume} onChange={e => updateAudio('volume', Number(e.target.value))}/>
      {!onCover && <p className="privacy-note">Quiet enough to hear each other.</p>}
    </Dialog>}
    {panel === 'story' && <Dialog title="Our story." onClose={close} className="story-panel"><p className="panel-intro">Follow the glowing frames through the garden.<br/>Every chapter brings us a little closer.</p><div className="chapter-list">{memories.map((item, index) => { const viewed = mine?.memories.includes(index); return <button key={item.title} className={viewed ? 'viewed' : ''} onClick={() => { if (viewed) { setOpenMemory(index); setPanel('memory'); } else { close(); room.setNotice('Find this glowing frame along the path to the left of the table.'); } }}><span className="chapter-number">{String(index + 1).padStart(2, '0')}</span><span><strong>{item.title}</strong><small>{item.subtitle}</small></span>{viewed ? <Check size={17}/> : <Sparkles size={17}/>}</button>; })}</div></Dialog>}
    {panel === 'memory' && <Dialog title="A moment in our story" onClose={close} className="memory-panel">{memory.photo ? <img className="memory-photo" src={memory.photo} alt={memory.title}/> : <div className={`memory-art memory-art-${openMemory}`}><span>{String(openMemory + 1).padStart(2, '0')}</span><Sparkles size={26} strokeWidth={1}/></div>}<span className="eyebrow">CHAPTER {String(openMemory + 1).padStart(2, '0')}{memory.date && ` · ${memory.date}`}</span><h3>{memory.title}</h3><p>{memory.text}</p><span className="memory-signature">Sanath & Shutrappan</span></Dialog>}
    {!birthday && panel === 'letter' && <Dialog title="For you. Always." onClose={close} className="letter-panel">{letter ? <div className="letter-paper"><span className="letter-mark">S <Heart size={14}/> S</span><h3>{letter.salutation}</h3>{letter.paragraphs.map((paragraph, i) => <p key={i}>{paragraph}</p>)}<div className="letter-signature">{letter.signature}</div>{!letter.ready && <small className="letter-placeholder">A space saved for your personal love letter.</small>}</div> : <p className={letterError ? 'error-text' : 'panel-intro'} role="status">{letterError || 'Opening your letter…'}</p>}</Dialog>}
    {panel === 'chat' && <Dialog title="Just between us." onClose={close} className="chat-panel"><div className="chat-presence"><span className={`presence-dot ${partnerOnline ? 'together' : ''}`}/>{partnerOnline ? `${partner} is here.` : `${partner} will be here soon.`}</div><div className="messages" aria-live="polite">{room.messages.length === 0 && <div className="chat-empty"><MessageCircle size={26}/><p>A little closer, one word at a time.</p></div>}{room.messages.map(message => <div className={`message ${message.from === role ? 'mine' : ''}`} key={message.id}><small>{message.from} <time>{new Date(message.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></small><p>{message.text}</p></div>)}<div ref={chatBottom}/></div><form className="chat-compose" onSubmit={async e => { e.preventDefault(); if (!chatDraft.trim()) return; setChatSending(true); if (await room.chat(chatDraft.trim())) setChatDraft(''); setChatSending(false); }}><input aria-label="Message" placeholder="Say something lovely…" maxLength={500} value={chatDraft} onChange={e => setChatDraft(e.target.value)} autoComplete="off"/><button className="icon-button" type="submit" disabled={chatSending || !chatDraft.trim() || connection !== 'online'} aria-label="Send message"><Send size={18}/></button></form></Dialog>}
    {panel === 'ending' && <Dialog title="Our next chapter." onClose={close} className="ending-panel"><span className="eyebrow">AND SO OUR STORY CONTINUES</span><div className="ending-lines"><p>730+ days.</p><p>Thousands of conversations.</p><p>Countless memories.</p></div><p className="ending-thought">And somehow, this still feels<br/>like the beginning.</p><h3>Happy 2nd Anniversary</h3><div className="names">Sanath <span>×</span> Shutrappan</div><p className="ending-next">See you in Chapter 3.</p></Dialog>}
    {consent && !panel && <Dialog title={consent.kind==='dance'?`${consent.from} wants to dance.`:consent.kind === 'hug' ? `${consent.from} wants a hug.` : `${consent.from} wants to hold your hand.`} onClose={() => void room.action({ type: 'respond', accept: false })} className="consent-panel"><div className="consent-heart"><Heart size={32} strokeWidth={1}/></div><p className="panel-intro">A little less distance between us.</p><button className="primary full" onClick={() => void room.action({ type: 'respond', accept: true })}>{consent.kind==='dance'?'Dance together':consent.kind === 'hug' ? consent.from === 'Sanath' ? 'Hug him' : 'Hug her' : 'Take my hand'}</button><button className="text-button full" onClick={() => void room.action({ type: 'respond', accept: false })}>Not now</button></Dialog>}
  </main>;
}
function HeadphoneIcon() { return <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3 14v-3a9 9 0 0 1 18 0v3M3 13h3v8H3zM18 13h3v8h-3z"/></svg>; }
