/** An original, continuously composed score. No recordings or external audio assets. */
import { NIGHT_SONG } from '../shared/rest';
export type MusicMood = 'intro' | 'waiting' | 'together' | 'memory' | 'cake' | 'countdown' | 'celebration' | 'feeding' | 'hug' | 'holding' | 'sitting' | 'letter' | 'surprise' | 'ending' | 'lullaby' | 'earphones';
type Layer = 'piano' | 'strings' | 'acoustic' | 'bells' | 'pad';
type Mix = Record<Layer, number> & { ambience: number };
export interface AudioSettings { volume: number; muted: boolean; paused: boolean }

const MIXES: Record<MusicMood, Mix> = {
  intro:       { piano: .55, strings: 0,   acoustic: 0,   bells: 0,   pad: .10, ambience: .15 },
  waiting:     { piano: .55, strings: .08, acoustic: 0,   bells: 0,   pad: .13, ambience: .60 },
  together:    { piano: .60, strings: .35, acoustic: .38, bells: .08, pad: .18, ambience: .55 },
  memory:      { piano: .61, strings: .32, acoustic: .08, bells: .08, pad: .32, ambience: .32 },
  cake:        { piano: .63, strings: .40, acoustic: .12, bells: .13, pad: .24, ambience: .35 },
  countdown:   { piano: .43, strings: .48, acoustic: .10, bells: .12, pad: .35, ambience: .20 },
  celebration: { piano: .78, strings: .62, acoustic: .30, bells: .26, pad: .40, ambience: .32 },
  feeding:     { piano: .50, strings: .12, acoustic: .51, bells: 0,   pad: .13, ambience: .30 },
  hug:         { piano: .42, strings: .22, acoustic: 0,   bells: 0,   pad: .10, ambience: .12 },
  holding:     { piano: .48, strings: .29, acoustic: .25, bells: .05, pad: .20, ambience: .30 },
  sitting:     { piano: .37, strings: .15, acoustic: .22, bells: 0,   pad: .18, ambience: .60 },
  letter:      { piano: .43, strings: 0,   acoustic: 0,   bells: 0,   pad: 0,   ambience: .06 },
  surprise:    { piano: .71, strings: .58, acoustic: .28, bells: .25, pad: .40, ambience: .28 },
  lullaby:     { piano: .30, strings: 0,   acoustic: 0,   bells: .55, pad: .12, ambience: .80 },
  // The shared song plays through YouTube; only the night air stays.
  earphones:   { piano: 0,   strings: 0,   acoustic: 0,   bells: 0,   pad: 0,   ambience: .30 },
  ending:      { piano: .37, strings: .12, acoustic: .08, bells: 0,   pad: .15, ambience: .35 },
};
const LAYERS: Layer[] = ['piano', 'strings', 'acoustic', 'bells', 'pad'];
const STORAGE_KEY = 'anniversary.audio';
const CHORDS = [
  [48, 52, 55, 59, 62], [45, 48, 52, 55, 59], [41, 45, 48, 52, 55],
  [43, 47, 50, 55, 57], [50, 53, 57, 60, 64], [40, 43, 47, 50, 55],
];
const PROGRESSIONS = [[0, 1, 2, 3], [0, 5, 4, 3], [1, 2, 0, 3], [2, 0, 4, 3], [0, 4, 1, 2, 5, 3]];
const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
// Each pair gives the pitch and beat length of a music-box note.
const birthdayTune = [
  [67,.75],[67,.25],[69,1],[67,1],[72,1],[71,2],
  [67,.75],[67,.25],[69,1],[67,1],[74,1],[72,2],
  [67,.75],[67,.25],[79,1],[76,1],[72,1],[71,1],[69,1],
  [77,.75],[77,.25],[76,1],[72,1],[74,1],[72,2],
];
// Brahms' cradle song: pitch and beats, in three, starting on the third beat.
const cradleTune: [number | null, number][] = [
  [64,.5],[64,.5],[67,1.5],[64,.5],[64,1],[67,2],[64,.5],[67,.5],[72,1],[71,1.5],[69,.5],[69,1],[67,1],
  [62,.5],[64,.5],[65,1],[62,1],[62,.5],[64,.5],[65,2],[62,.5],[65,.5],[71,.5],[69,.5],[67,1],[71,1],[72,2],
  [60,.5],[60,.5],[72,2],[69,.5],[65,.5],[67,2],[64,.5],[60,.5],[65,1],[67,1],[69,1],[67,2],
  [60,.5],[60,.5],[72,2],[69,.5],[65,.5],[67,2],[64,.5],[60,.5],[65,1],[64,1],[62,1],[60,2],[null,4],
];
const cradleBass = [48,48,48,43,43,43,43,48,41,48,43,48,41,48,43,48,48];
const cradleNotes = cradleTune.reduce<{ pitch: number; at: number; beats: number }[]>((notes, [pitch, beats]) => {
  const previous = notes.at(-1), at = previous ? previous.at + previous.beats : 0;
  return [...notes, { pitch: pitch ?? 0, at, beats }];
}, []);
const cradleLength = cradleTune.reduce((sum, [, beats]) => sum + beats, 0);
const clamp = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));

function readSettings(): AudioSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return { volume: typeof saved.volume === 'number' ? clamp(saved.volume) : .28, muted: saved.muted === true, paused: saved.paused === true };
  } catch { return { volume: .28, muted: false, paused: false }; }
}

class AnniversaryAudio {
  private context: AudioContext | null = null;
  private settings = readSettings();
  private mood: MusicMood = 'intro';
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private ambience: GainNode | null = null;
  private wet: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private buses = {} as Record<Layer, GainNode>;
  private wind: GainNode | null = null;
  private water: GainNode | null = null;
  private ambientSources: AudioScheduledSourceNode[] = [];
  private activeNodes = new Set<AudioNode>();
  private scheduler: ReturnType<typeof setInterval> | null = null;
  private chimeTimer: ReturnType<typeof setTimeout> | null = null;
  private resumeTimer: ReturnType<typeof setTimeout> | null = null;
  private nextBeat = 0;
  private beat = 0;
  private cradleBeat = 0;
  private measure = 0;
  private progression = 0;
  private progressionPosition = 0;
  private chord = CHORDS[0];
  private lastMelody = 72;
  private voiceActive = false;
  private arrivalDuck = false;
  private listening = false;
  private environment = { lake: 0, night: 0, walking: false };
  private lastStep = 0;
  private lastCricket = 0;
  private noiseBuffer: AudioBuffer | null = null;
  private crackle: AudioBuffer | null = null;
  private enabled = false;
  private song: { since: number; next: number; beat: number; track?: AudioBuffer; source?: AudioBufferSourceNode } | null = null;
  private recording?: AudioBuffer;
  private night?: { track: AudioBuffer; since: number; source?: AudioBufferSourceNode; gain?: GainNode; origin: number };

  /** The song in the shared earphones. It repeats, at the same moment on both devices. */
  async playNight(file: string, since: number, signal: AbortSignal) {
    if (!this.context || !file) return;
    const response = await fetch('/api/photos/' + encodeURIComponent(file), { signal });
    if (!response.ok) throw new Error('Missing good night song');
    const track = await this.context.decodeAudioData(await response.arrayBuffer());
    if (!signal.aborted) { this.stopNight(); this.night = { track, since, origin: 0 }; }
  }

  stopNight(): void {
    const night = this.night, ctx = this.context;
    this.night = undefined;
    if (!night?.source || !night.gain || !ctx) return;
    this.ramp(night.gain.gain, 0, 1.2);
    try { night.source.stop(ctx.currentTime + 1.3); } catch { /* Already ended. */ }
  }

  private nightSong(ctx: AudioContext): void {
    const night = this.night!, elapsed = (Date.now() - night.since) / 1000;
    if (elapsed < 0) return;
    if (night.source && Math.abs(night.origin + elapsed - ctx.currentTime) < .4) return;
    night.source?.stop();
    const gain = night.gain = ctx.createGain(), source = night.source = ctx.createBufferSource();
    gain.gain.setValueAtTime(0, ctx.currentTime); gain.gain.linearRampToValueAtTime(1, ctx.currentTime + NIGHT_SONG.fadeSeconds);
    source.buffer = night.track; source.loop = true;
    source.connect(gain).connect(this.music!);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start(ctx.currentTime, elapsed % night.track.duration);
    night.origin = ctx.currentTime - elapsed;
  }

  async loadRecording(file: string, signal: AbortSignal) {
    this.recording = undefined;
    if (!this.context || !file) return;
    const response = await fetch('/api/photos/' + encodeURIComponent(file), { signal });
    if (!response.ok) throw new Error('Missing birthday song');
    const track = await this.context.decodeAudioData(await response.arrayBuffer());
    if (!signal.aborted) this.recording = track;
  }

  playBirthday(since: number | null) {
    this.song?.source?.stop();
    this.song = since ? { since, next: 0, beat: 0, track: this.recording } : null;
    this.updateMix(.5);
  }

  private birthdayNotes(ctx: AudioContext) {
    const song = this.song!;
    // Wall clock position restores the correct phrase on a late join or tab resume.
    const elapsed = (Date.now() - song.since) / 1000;
    if (song.track) {
      if (elapsed >= song.track.duration) return this.playBirthday(null);
      if (!song.source || Math.abs(song.beat + elapsed - ctx.currentTime) > .4) {
        song.source?.stop();
        song.source = ctx.createBufferSource();
        song.source.buffer = song.track;
        song.source.connect(this.music!);
        song.source.start(ctx.currentTime + Math.max(0, -elapsed), Math.max(0, elapsed));
        song.beat = ctx.currentTime - elapsed;
      }
      return;
    }
    while (song.next < birthdayTune.length && song.beat - elapsed < .28) {
      const [pitch, duration] = birthdayTune[song.next++];
      const at = ctx.currentTime + Math.max(0, song.beat - elapsed);
      if (song.beat - elapsed > -.2) {
        this.strike(pitch, at, duration * .65 + .7, 'bells', .23, .09, true);
        this.strike(pitch-12, at, duration * .7 + .9, 'piano', .15, -.12, true);
      }
      song.beat += .59 * duration;
    }
    if (song.next === birthdayTune.length && elapsed > song.beat) this.playBirthday(null);
  }

  getSettings(): AudioSettings { return { ...this.settings }; }

  /** Must be called from a click or other explicit user gesture. */
  async start(): Promise<void> {
    if (!this.context || this.context.state === 'closed') this.buildGraph();
    this.enabled = true;
    if (!this.listening) {
      document.addEventListener('visibilitychange', this.onVisibility);
      window.addEventListener('focus', this.onFocus);
      window.addEventListener('pagehide', this.onPageHide);
      this.listening = true;
    }
    if (!this.settings.paused && !document.hidden) {
      await this.context!.resume();
      this.updateMaster(2.5);
      this.beginScheduler();
    }
  }

  setMood(mood: MusicMood): void {
    if (this.mood === mood) return;
    const previous = MIXES[this.mood];
    this.mood = mood;
    this.cradleBeat = 0;
    this.updateMix(3);
    // A newly introduced sustained layer can enter between bar lines.
    if (this.context?.state === 'running' && !this.settings.paused) {
      for (const layer of ['strings', 'pad'] as const) {
        if (!previous[layer] && MIXES[mood][layer]) this.sustain(this.chord, this.context.currentTime + .04, layer);
      }
    }
  }

  setVolume(volume: number): void { this.settings.volume = clamp(volume); this.save(); this.updateMaster(.3); }
  setMuted(muted: boolean): void { this.settings.muted = muted; this.save(); this.updateMaster(.4); }

  setPaused(paused: boolean): void {
    this.settings.paused = paused;
    this.save();
    if (!this.context || !this.enabled) return;
    if (this.resumeTimer) clearTimeout(this.resumeTimer);
    this.updateMaster(.4);
    if (paused) {
      this.resumeTimer = setTimeout(() => {
        if (this.settings.paused) void this.context?.suspend().catch(() => {});
      }, 460);
    } else if (!document.hidden) {
      void this.context.resume().then(() => { this.updateMaster(1.5); this.beginScheduler(); }).catch(() => {});
    }
  }

  setVoiceActive(active: boolean): void {
    if (this.voiceActive === active) return;
    this.voiceActive = active;
    this.updateDucking(active ? .45 : 1.4);
  }

  setEnvironment(environment: { lake: number; night: number; walking: boolean }): void {
    this.environment = { lake: clamp(environment.lake), night: clamp(environment.night), walking: environment.walking };
    if (this.context) {
      this.ramp(this.water!.gain, .004 + this.environment.lake * .026, 1.8);
      this.ramp(this.wind!.gain, .015 + this.environment.night * .008, 2);
    }
  }

  chime(): void {
    if (!this.context || this.context.state !== 'running' || this.settings.paused) return;
    this.arrivalDuck = true;
    this.updateDucking(.2);
    if (this.chimeTimer) clearTimeout(this.chimeTimer);
    this.chimeTimer = setTimeout(() => { this.arrivalDuck = false; this.updateDucking(1.5); }, 1000);
    const now = this.context.currentTime + .04;
    [79, 83, 86].forEach((note, index) => this.strike(note, now + index * .18, 3.6, 'bells', .14, index * .22 - .22, true));
  }

  // A balloon pop: a sharp burst of noise over a quick falling thump.
  pop(): void {
    if (!this.context || this.context.state !== 'running' || this.settings.paused) return;
    const ctx = this.context, at = ctx.currentTime + .01;
    const burst = ctx.createBuffer(1, Math.floor(ctx.sampleRate * .09), ctx.sampleRate), data = burst.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 5;
    const source = ctx.createBufferSource(); source.buffer = burst;
    const thump = ctx.createOscillator();
    thump.frequency.setValueAtTime(460, at); thump.frequency.exponentialRampToValueAtTime(85, at + .08);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(.34, at); gain.gain.exponentialRampToValueAtTime(.0001, at + .13);
    source.connect(gain); thump.connect(gain); gain.connect(this.master!);
    source.start(at); thump.start(at); thump.stop(at + .14);
    thump.onended = () => { source.disconnect(); thump.disconnect(); gain.disconnect(); };
  }

  // Two quick snips of the ribbon scissors.
  snip(): void {
    if (!this.context || this.context.state !== 'running' || this.settings.paused) return;
    const now = this.context.currentTime + .02;
    [0, .24].forEach(delay => this.strike(103, now + delay, .09, 'bells', .07, 0, true));
  }

  // A thin rising whistle as a rocket climbs.
  fireworkLaunch(pan: number): void {
    if (!this.context || this.context.state !== 'running' || this.settings.paused) return;
    const ctx = this.context, at = ctx.currentTime + .01;
    const whistle = ctx.createOscillator();
    whistle.frequency.setValueAtTime(620 + Math.random() * 160, at); whistle.frequency.exponentialRampToValueAtTime(1500 + Math.random() * 400, at + .7);
    const gain = ctx.createGain(), stereo = ctx.createStereoPanner(); stereo.pan.value = Math.max(-.8, Math.min(.8, pan));
    gain.gain.setValueAtTime(.0001, at); gain.gain.exponentialRampToValueAtTime(this.voiceActive ? .012 : .025, at + .25); gain.gain.exponentialRampToValueAtTime(.0001, at + .74);
    whistle.connect(gain).connect(stereo).connect(this.master!);
    whistle.start(at); whistle.stop(at + .76);
    whistle.onended = () => { whistle.disconnect(); gain.disconnect(); stereo.disconnect(); };
  }

  // A low thump and a rush of air, then a trail of crackles. The big one is the glowing 23.
  fireworkBurst(pan: number, big = false): void {
    if (!this.context || this.context.state !== 'running' || this.settings.paused) return;
    const ctx = this.context, at = ctx.currentTime + .01, length = big ? 2.6 : 1.7;
    this.crackle ??= this.makeCrackle(ctx);
    const out = ctx.createGain(), stereo = ctx.createStereoPanner(); stereo.pan.value = Math.max(-.8, Math.min(.8, pan));
    // Quieter during a voice call.
    out.gain.value = (big ? 1 : .5 + Math.random() * .2) * (this.voiceActive ? .4 : 1);
    out.connect(stereo).connect(this.master!);
    const fade = (level: number, start: number, seconds: number) => {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(.0001, start); gain.gain.exponentialRampToValueAtTime(level, start + .012); gain.gain.exponentialRampToValueAtTime(.0001, start + seconds);
      gain.connect(out); return gain;
    };
    const thump = ctx.createOscillator(), thumpGain = fade(.55, at, big ? 1.1 : .6);
    thump.frequency.setValueAtTime(big ? 120 : 165, at); thump.frequency.exponentialRampToValueAtTime(big ? 34 : 48, at + .4);
    thump.connect(thumpGain); thump.start(at); thump.stop(at + 1.2);
    const air = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), airGain = fade(1.1, at, length * .75);
    air.buffer = this.noiseBuffer; filter.type = 'lowpass';
    filter.frequency.setValueAtTime(big ? 2600 : 3200, at); filter.frequency.exponentialRampToValueAtTime(160, at + length * .7);
    air.connect(filter).connect(airGain); air.start(at, Math.random() * 2, length);
    const crackle = ctx.createBufferSource(), crackleGain = fade(big ? .3 : .22, at + .22, length - .25);
    crackle.buffer = this.crackle; crackle.playbackRate.value = .85 + Math.random() * .35;
    crackle.connect(crackleGain); crackle.start(at + .22, 0, length - .25);
    let ended = 0;
    const parts = [thump, air, crackle];
    for (const part of parts) part.onended = () => {
      part.disconnect();
      if (++ended === parts.length) for (const node of [thumpGain, filter, airGain, crackleGain, out, stereo]) node.disconnect();
    };
  }

  // Three seconds of sparse, tiny pops, reused by every burst.
  private makeCrackle(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let pop = 0; pop < 130; pop++) {
      const start = Math.floor(Math.random() * data.length), size = Math.floor(ctx.sampleRate * (.002 + Math.random() * .005)), level = .3 + Math.random() * .7;
      for (let i = 0; i < size && start + i < data.length; i++) data[start + i] += (Math.random() * 2 - 1) * level * (1 - i / size) ** 3;
    }
    return buffer;
  }

  private buildGraph(): void {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) throw new Error('This browser does not support audio. Try a recent Safari, Chrome, or Firefox.');
    const ctx = new AudioCtor();
    this.context = ctx; this.crackle = null;
    this.master = ctx.createGain(); this.master.gain.value = 0;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18; compressor.knee.value = 20; compressor.ratio.value = 3;
    compressor.attack.value = .025; compressor.release.value = .4;
    this.master.connect(compressor).connect(ctx.destination);
    this.music = ctx.createGain(); this.music.connect(this.master);
    this.ambience = ctx.createGain(); this.ambience.connect(this.master);
    this.reverb = ctx.createConvolver();
    const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 3.3), ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      let smooth = 0;
      for (let i = 0; i < data.length; i++) { smooth = (smooth + (Math.random() * 2 - 1) * .35) / 1.35; data[i] = smooth * (1 - i / data.length) ** 3; }
    }
    this.reverb.buffer = impulse;
    this.wet = ctx.createGain(); this.wet.gain.value = .24;
    this.reverb.connect(this.wet).connect(this.music);
    for (const layer of LAYERS) {
      const gain = ctx.createGain(); gain.gain.value = 0;
      gain.connect(this.music); gain.connect(this.reverb);
      this.buses[layer] = gain;
    }
    this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
    const noise = this.noiseBuffer.getChannelData(0);
    let smooth = 0;
    for (let i = 0; i < noise.length; i++) { smooth = (smooth + (Math.random() * 2 - 1) * .08) / 1.08; noise[i] = smooth; }
    this.wind = this.makeAmbient(600, -.65, .015);
    this.water = this.makeAmbient(1250, .65, .004);
    this.nextBeat = ctx.currentTime + .18;
    this.updateMix(3);
    this.setEnvironment(this.environment);
    this.updateDucking(0);
  }

  private makeAmbient(cutoff: number, pan: number, level: number): GainNode {
    const ctx = this.context!;
    const source = ctx.createBufferSource(); source.buffer = this.noiseBuffer; source.loop = true;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = cutoff;
    const gain = ctx.createGain(); gain.gain.value = level;
    const stereo = ctx.createStereoPanner(); stereo.pan.value = pan;
    source.connect(filter).connect(gain).connect(stereo).connect(this.ambience!);
    source.start(0, Math.random() * 3);
    this.ambientSources.push(source);
    return gain;
  }

  private beginScheduler(): void {
    if (this.scheduler) return;
    this.scheduler = setInterval(() => this.schedule(), 120);
    this.schedule();
  }

  private schedule(): void {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running' || this.settings.paused || document.hidden) return;
    const now = ctx.currentTime;
    if (this.song) { this.birthdayNotes(ctx); return; }
    if (this.night) { this.nightSong(ctx); return; }
    // A suspended tab resumes on the same phrase without scheduling a burst of missed notes.
    if (this.nextBeat < now - .2) this.nextBeat = now + .08;
    while (this.nextBeat < now + .3) { this.compose(this.nextBeat); this.nextBeat += 60 / 72; this.beat++; }
    if (this.environment.walking && now - this.lastStep > .52 && this.mood !== 'letter') {
      this.lastStep = now; this.footstep(now);
    }
    if (this.environment.night > .1 && now - this.lastCricket > 2.8 + Math.random() * 4) {
      this.lastCricket = now;
      for (let i = 0; i < 3; i++) this.cricket(now + i * .13, this.environment.night);
    }
  }

  // One beat of the lullaby on the music box, over a slow bass note each bar.
  private cradle(at: number): void {
    const beat = this.cradleBeat++ % cradleLength, length = 60 / 72;
    for (const note of cradleNotes) if (note.pitch && note.at >= beat && note.at < beat + 1) {
      this.strike(note.pitch + 12, at + (note.at - beat) * length, note.beats * length + 1.6, 'bells', .13, .08);
    }
    if (beat % 3 === 1) {
      const root = cradleBass[(beat - 1) / 3] ?? 48;
      this.strike(root, at, 3.6, 'piano', .2, -.2);
      this.strike(root + 7, at + length, 2.8, 'piano', .09, -.1);
      this.strike(root + 12, at + length * 2, 2.4, 'piano', .09, 0);
    }
  }

  private compose(at: number): void {
    if (this.mood === 'earphones') return;
    if (this.mood === 'lullaby') { this.cradle(at); return; }
    const beatInBar = this.beat % 8;
    const mix = MIXES[this.mood];
    const quiet = ['intro', 'waiting', 'letter', 'hug', 'sitting', 'ending'].includes(this.mood);
    if (beatInBar === 0) {
      if (this.measure > 0) {
        this.progressionPosition++;
        if (this.progressionPosition >= PROGRESSIONS[this.progression].length) {
          this.progressionPosition = 0;
          this.progression = (this.progression + 1 + Math.floor(Math.random() * 3)) % PROGRESSIONS.length;
        }
      }
      this.chord = CHORDS[PROGRESSIONS[this.progression][this.progressionPosition]];
      this.measure++;
      this.strike(this.chord[0], at, 5.4, 'piano', .22, -.3);
      if (mix.strings > 0) this.sustain(this.chord, at, 'strings');
      if (mix.pad > 0) this.sustain(this.chord, at, 'pad');
    }
    if (beatInBar % 2 === 0 || (!quiet && Math.random() > .72)) {
      const candidates = this.chord.slice(1).map(note => note + 12);
      candidates.sort((a, b) => Math.abs(a - this.lastMelody) - Math.abs(b - this.lastMelody));
      const note = candidates[Math.random() > .65 ? Math.min(2, candidates.length - 1) : Math.random() > .5 ? 1 : 0];
      this.lastMelody = note;
      if (beatInBar !== 6 || Math.random() > .25) this.strike(note, at + Math.random() * .025, 4.4, 'piano', .15 + Math.random() * .035, (note - 69) * .045);
    }
    if (mix.acoustic > 0 && (beatInBar % 2 === 1 || beatInBar === 4)) {
      const index = (this.beat + this.measure) % this.chord.length;
      this.strike(this.chord[index] + 12, at + .04, 2.3, 'acoustic', .15, -.35);
      if (!quiet && beatInBar === 3) this.strike(this.chord[(index + 2) % this.chord.length] + 12, at + .43, 2.2, 'acoustic', .10, .30);
    }
    if (mix.bells > 0 && beatInBar === 0 && this.measure % 3 === 0) this.strike(this.chord[3] + 24, at + .08, 5, 'bells', .08, .4);
  }

  private strike(midi: number, at: number, duration: number, layer: Layer, level: number, pan: number, direct = false): void {
    const ctx = this.context!;
    const stereo = ctx.createStereoPanner(); stereo.pan.value = Math.max(-.7, Math.min(.7, pan));
    stereo.connect(direct ? this.music! : this.buses[layer]);
    const envelope = ctx.createGain(); envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(level, at + .012);
    envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
    envelope.connect(stereo);
    this.activeNodes.add(envelope); this.activeNodes.add(stereo);
    const harmonics = layer === 'bells' ? [1, 2.01, 3.98] : [1, 2, 3];
    const strengths = layer === 'acoustic' ? [.68, .22, .10] : layer === 'bells' ? [.72, .19, .09] : [.80, .15, .05];
    let ended = 0;
    harmonics.forEach((harmonic, index) => {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = frequency(midi) * harmonic;
      const gain = ctx.createGain(); gain.gain.value = strengths[index];
      osc.connect(gain).connect(envelope); osc.start(at); osc.stop(at + duration + .02);
      this.activeNodes.add(osc); this.activeNodes.add(gain);
      osc.onended = () => {
        osc.disconnect(); gain.disconnect(); this.activeNodes.delete(osc); this.activeNodes.delete(gain);
        if (++ended === harmonics.length) { envelope.disconnect(); stereo.disconnect(); this.activeNodes.delete(envelope); this.activeNodes.delete(stereo); }
      };
    });
  }

  private sustain(chord: number[], at: number, layer: 'strings' | 'pad'): void {
    const ctx = this.context!;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = layer === 'strings' ? 950 : 480;
    const envelope = ctx.createGain(); envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(layer === 'strings' ? .028 : .026, at + 1.8);
    envelope.gain.setValueAtTime(layer === 'strings' ? .028 : .026, at + 4.9);
    envelope.gain.linearRampToValueAtTime(0, at + 7.6);
    const stereo = ctx.createStereoPanner(); stereo.pan.value = layer === 'strings' ? .25 : -.25;
    filter.connect(envelope).connect(stereo).connect(this.buses[layer]);
    this.activeNodes.add(filter); this.activeNodes.add(envelope); this.activeNodes.add(stereo);
    let ended = 0;
    const notes = [chord[0], chord[2], chord[3]];
    notes.forEach((note, i) => {
      const osc = ctx.createOscillator(); osc.type = layer === 'strings' ? 'triangle' : 'sine';
      osc.frequency.value = frequency(note + (layer === 'strings' ? 12 : 0)); osc.detune.value = i % 2 ? -5 : 5;
      osc.connect(filter); osc.start(at); osc.stop(at + 7.7); this.activeNodes.add(osc);
      osc.onended = () => {
        osc.disconnect(); this.activeNodes.delete(osc);
        if (++ended === notes.length) { filter.disconnect(); envelope.disconnect(); stereo.disconnect(); this.activeNodes.delete(filter); this.activeNodes.delete(envelope); this.activeNodes.delete(stereo); }
      };
    });
  }

  private footstep(at: number): void {
    const ctx = this.context!;
    const source = ctx.createBufferSource(); source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 320;
    const gain = ctx.createGain(); gain.gain.setValueAtTime(.024, at); gain.gain.exponentialRampToValueAtTime(.0001, at + .13);
    source.connect(filter).connect(gain).connect(this.ambience!); source.start(at, Math.random() * 3, .15);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  }

  private cricket(at: number, level: number): void {
    const ctx = this.context!;
    const osc = ctx.createOscillator(); osc.frequency.value = 3700 + Math.random() * 700;
    const gain = ctx.createGain(); gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(.003 * level, at + .025); gain.gain.linearRampToValueAtTime(0, at + .07);
    const pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - .8;
    osc.connect(gain).connect(pan).connect(this.ambience!); osc.start(at); osc.stop(at + .08);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); pan.disconnect(); };
  }

  private updateMix(duration: number): void {
    if (!this.context) return;
    for (const layer of LAYERS) this.ramp(this.buses[layer].gain, this.song ? 0 : MIXES[this.mood][layer], duration);
    this.ramp(this.ambience!.gain, MIXES[this.mood].ambience, duration);
  }

  private updateMaster(duration: number): void {
    if (this.master) this.ramp(this.master.gain, this.settings.muted || this.settings.paused ? 0 : this.settings.volume, duration);
  }

  private updateDucking(duration: number): void {
    if (this.music) this.ramp(this.music.gain, (this.voiceActive ? .58 : 1) * (this.arrivalDuck ? .52 : 1), duration);
  }

  private ramp(param: AudioParam, value: number, duration: number): void {
    const now = this.context!.currentTime;
    if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
    else { const current = param.value; param.cancelScheduledValues(now); param.setValueAtTime(current, now); }
    param.linearRampToValueAtTime(value, now + Math.max(.01, duration));
  }

  private save(): void { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings)); } catch { /* Storage is optional in private browsing. */ } }
  private onVisibility = (): void => {
    if (document.hidden) { void this.context?.suspend().catch(() => {}); }
    else this.onFocus();
  };
  private onPageHide = (): void => { void this.context?.suspend().catch(() => {}); };
  private onFocus = (): void => {
    if (this.enabled && !this.settings.paused && !document.hidden) {
      void this.context?.resume().then(() => { this.updateMaster(1.5); this.beginScheduler(); }).catch(() => {});
    }
  };

  dispose(): void {
    if (this.scheduler) clearInterval(this.scheduler);
    if (this.chimeTimer) clearTimeout(this.chimeTimer);
    if (this.resumeTimer) clearTimeout(this.resumeTimer);
    this.scheduler = null; this.chimeTimer = null; this.resumeTimer = null;
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('focus', this.onFocus); window.removeEventListener('pagehide', this.onPageHide);
    for (const source of this.ambientSources) { try { source.stop(); source.disconnect(); } catch { /* Already closed. */ } }
    for (const node of this.activeNodes) node.disconnect();
    this.activeNodes.clear(); this.ambientSources = [];
    void this.context?.close().catch(() => {});
    this.context = null; this.master = null; this.music = null; this.ambience = null;
    this.enabled = false; this.listening = false; this.voiceActive = false; this.arrivalDuck = false;
  }
}

export const audioManager = new AnniversaryAudio();
