import { CAKE, BENCH, MEMORY_POINTS, ROLES, SPAWNS, distance, partnerOf } from '../shared/types.js';
import type { Action, ActionResult, GardenMode, Role, Vec3, WorldState } from '../shared/types.js';
import { BALLOON_COUNT, TREATS } from '../shared/treats.js';
import { LUNCH, lunchExit, lunchFacing, lunchFinished, lunchSeat } from '../shared/lunch.js';
import { restExit, restSpot, REST, SONG_DELAY } from '../shared/rest.js';
import type { WorldStore } from './store.js';

const okay: ActionResult = { ok: true };
const no = (error: string): ActionResult => ({ ok: false, error });

function freshWorld(now: number): WorldState {
  return {
    players: {
      Sanath: { role: 'Sanath', position: [...SPAWNS.Sanath], rotation: Math.PI, animation: 'idle', online: false, memories: [] },
      Shutrappan: { role: 'Shutrappan', position: [...SPAWNS.Shutrappan], rotation: Math.PI, animation: 'idle', online: false, memories: [] },
    },
    ceremony: { phase: 'waiting', ready: [], startAt: null, litAt: null },
    interaction: null, invitation: null, fed: [], surpriseAt: null, photoAt: null, popped: [], unwrapped: [], lunch: {}, goodnight: {}, songAt: null, createdAt: now, serverNow: now,
  };
}

export class GardenWorld {
  state: WorldState;
  private movement = new Map<Role, { at: number; credit: number }>();
  private waves = new Map<Role, number>();
  private dirty = false;
  private lastSave = 0;
  private withRollback<T>(operation: () => T): T {
    const previous = structuredClone(this.state);
    const previousWaves = new Map(this.waves);
    const previousDirty = this.dirty;
    const previousSave = this.lastSave;
    try { return operation(); }
    catch (error) {
      this.state = previous;
      this.waves = previousWaves;
      this.dirty = previousDirty;
      this.lastSave = previousSave;
      throw error;
    }
  }
  constructor(private store: WorldStore, private mode: GardenMode = 'anniversary') {
    const now = Date.now();
    this.state = store.load() ?? freshWorld(now);
    for (const role of ROLES) {
      this.state.players[role].online = false;
      if (['walk', 'wave', 'hold'].includes(this.state.players[role].animation)) this.state.players[role].animation = 'idle';
    }
    if (this.canReady()) this.state.ceremony.ready = [];
    this.state.invitation = null;
    if (this.state.interaction?.kind === 'hold') this.state.interaction = null;
    this.tick(now);
    this.save();
  }
  snapshot(): WorldState { return { ...this.state, serverNow: Date.now() }; }
  private save(): void {
    this.state.serverNow = Date.now();
    this.store.save(this.state);
    this.lastSave = Date.now();
    this.dirty = false;
  }
  flush(): void { this.save(); }
  connect(role: Role): void {
    this.withRollback(() => { this.state.players[role].online = true; this.save(); });
    this.movement.set(role, { at: Date.now(), credit: 0.8 });
  }
  disconnect(role: Role): void {
    this.state.players[role].online = false;
    if (this.canReady()) this.state.ceremony.ready = [];
    this.state.invitation = null;
    if (this.state.interaction?.kind === 'hold') this.endInteraction();
    if (['walk', 'wave'].includes(this.state.players[role].animation)) this.state.players[role].animation = 'idle';
    this.movement.delete(role);
    this.save();
  }
  private together(radius = 3.5): boolean {
    return ROLES.every(role => this.state.players[role].online) && distance(this.state.players.Sanath.position, this.state.players.Shutrappan.position) <= radius;
  }
  private bothAtCake(): boolean {
    return ROLES.every(r => this.state.players[r].online && distance(this.state.players[r].position, CAKE) <= 3.5);
  }
  private canReady(): boolean { return this.state.ceremony.phase === (this.mode === 'birthday' ? 'blown' : 'waiting'); }
  private inFinale(): boolean {
    return this.mode === 'birthday' && this.state.surpriseAt !== null && Date.now() < this.state.surpriseAt + 42000;
  }
  private cinematic(): boolean { return this.state.ceremony.phase === 'countdown' || this.state.ceremony.phase === 'cut' || this.inFinale(); }
  private busy(): boolean { return this.cinematic() || this.state.interaction !== null; }
  private posePair(separation: number): void {
    const a = this.state.players.Sanath;
    const b = this.state.players.Shutrappan;
    const x = (a.position[0] + b.position[0]) / 2;
    const z = (a.position[2] + b.position[2]) / 2;
    a.position = [x - separation / 2, 0, z];
    b.position = [x + separation / 2, 0, z];
    a.rotation = Math.PI / 2;
    b.rotation = -Math.PI / 2;
  }
  private someoneIs(animation: 'eat' | 'rest'): boolean { return ROLES.some(role => this.state.players[role].animation === animation); }
  private endInteraction(): void {
    this.state.interaction = null;
    for (const role of ROLES) this.state.players[role].animation = 'idle';
  }
  move(role: Role, input: unknown): ActionResult {
    if (!input || typeof input !== 'object') return no('Invalid movement.');
    const value = input as { position?: unknown; rotation?: unknown; animation?: unknown };
    if (!Array.isArray(value.position) || value.position.length !== 3 || !value.position.every(n => typeof n === 'number' && Number.isFinite(n))) return no('Invalid position.');
    if (typeof value.rotation !== 'number' || !Number.isFinite(value.rotation) || !['walk', 'idle'].includes(String(value.animation))) return no('Invalid movement.');
    const position = value.position as Vec3;
    if (Math.abs(position[0]) > 16 || position[2] < -17 || position[2] > 15 || Math.abs(position[1]) > 0.1) return no('Stay inside our garden.');
    const player = this.state.players[role];
    if (!player.online) return no('Reconnect before moving.');
    const interaction = this.state.interaction;
    if (this.cinematic() || player.animation === 'sit' || player.animation === 'eat' || player.animation === 'rest' || (interaction && (interaction.kind !== 'hold' || interaction.from !== role))) return no('Enjoy this moment together.');
    const now = Date.now();
    const tracker = this.movement.get(role) ?? { at: now, credit: 0.8 };
    const speed = interaction?.kind === 'hold' ? 2.4 : 5.5;
    tracker.credit = Math.min(1, tracker.credit + Math.max(0, now - tracker.at) / 1000 * speed);
    tracker.at = now;
    const traveled = distance(position, player.position);
    if (traveled > tracker.credit + 0.05) { this.movement.set(role, tracker); return no('Please move a little more slowly.'); }
    tracker.credit = Math.max(0, tracker.credit - traveled);
    this.movement.set(role, tracker);
    player.position = [position[0], 0, position[2]];
    player.rotation = ((value.rotation % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    player.animation = interaction?.kind === 'hold' ? 'hold' : value.animation as 'walk' | 'idle';
    this.waves.delete(role);
    if (interaction?.kind === 'hold') {
      const partner = this.state.players[partnerOf(role)];
      partner.position = [Math.max(-16, Math.min(16, position[0] + Math.cos(player.rotation) * 0.8)), 0, Math.max(-17, Math.min(15, position[2] - Math.sin(player.rotation) * 0.8))];
      partner.rotation = player.rotation;
      partner.animation = 'hold';
    }
    if (this.canReady() && distance(player.position, CAKE) > 3.5 && this.state.ceremony.ready.includes(role)) this.state.ceremony.ready = this.state.ceremony.ready.filter(r => r !== role);
    this.dirty = true;
    return okay;
  }
  action(role: Role, input: unknown): ActionResult {
    this.tick(Date.now());
    return this.withRollback(() => this.applyAction(role, input));
  }
  private applyAction(role: Role, input: unknown): ActionResult {
    if (!input || typeof input !== 'object' || typeof (input as Action).type !== 'string') return no('Unknown interaction.');
    const action = input as Action;
    const player = this.state.players[role];
    const now = Date.now();
    if (!player.online) return no('Reconnect to continue.');
    if (action.type === 'reset') {
      if (this.mode !== 'birthday') return no('Unknown interaction.');
      if (action.createdAt !== this.state.createdAt) return no('The birthday has already been reset.');
      const fresh = freshWorld(Math.max(now, this.state.createdAt + 1));
      fresh.resetAt = fresh.createdAt;
      for (const r of ROLES) fresh.players[r].online = this.state.players[r].online;
      this.state = fresh;
      this.save();
      this.waves.clear();
      this.movement.clear();
      return okay;
    }
    if (action.type === 'photo') {
      if (this.mode !== 'birthday') return no('Unknown interaction.');
      if (this.state.players[partnerOf(role)].online && !this.together()) return no('Come closer to fit in the same picture.');
      if (this.state.photoAt && now < this.state.photoAt + 2800) return no('Your picture is still developing.');
      this.state.photoAt = now + 1200;
      this.save(); return okay;
    }
    if (action.type === 'release') {
      if (this.state.interaction?.kind === 'hold' || this.state.interaction?.kind === 'dance') this.endInteraction();
      else if (this.state.invitation?.from === role) this.state.invitation = null;
      this.save(); return okay;
    }
    if (action.type === 'stand') {
      if (this.busy()) return no('Enjoy this moment together.');
      if (player.animation === 'sit') player.animation = 'idle';
      if (player.animation === 'eat') {
        player.animation = 'idle';
        player.position = lunchExit(role);
        delete this.state.lunch?.[role];
        this.movement.set(role, { at: now, credit: 0.8 });
      }
      if (player.animation === 'rest') {
        player.animation = 'idle';
        player.position = restExit(role);
        this.state.songAt = null;
        delete this.state.goodnight?.[role];
        this.movement.set(role, { at: now, credit: 0.8 });
      }
      this.save(); return okay;
    }
    if (action.type === 'memory') {
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= MEMORY_POINTS.length) return no('Unknown memory.');
      if (distance(player.position, MEMORY_POINTS[action.index]) > 2.8) return no('Come a little closer to this memory.');
      if (!player.memories.includes(action.index)) player.memories.push(action.index);
      this.save(); return okay;
    }
    // Balloons and gift boxes are shared: either player can open them, once.
    if (action.type === 'pop' || action.type === 'unwrap') {
      const popping = action.type === 'pop';
      if (this.mode !== 'birthday') return no('Unknown interaction.');
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= (popping ? BALLOON_COUNT : TREATS.length)) return no('Unknown surprise.');
      if (this.cinematic()) return no('Enjoy this moment together.');
      const done = popping ? (this.state.popped ??= []) : (this.state.unwrapped ??= []);
      if (!done.includes(action.index)) { done.push(action.index); this.save(); }
      return okay;
    }
    if (action.type === 'balloons') {
      if (this.mode !== 'birthday') return no('Unknown interaction.');
      this.state.popped = [];
      this.save(); return okay;
    }
    if (this.state.interaction?.kind === 'hold') return no('Let go of each other’s hands first.');
    if (this.busy()) return no('Enjoy this moment together.');
    if (['request', 'feed'].includes(action.type)) {
      if (this.someoneIs('eat')) return no('Finish your lunch first, then stand up.');
      if (this.someoneIs('rest')) return no('Get up from the grass first.');
    }
    if (player.animation === 'rest' && ['wave', 'sit', 'rest'].includes(action.type)) return no('You are already lying down.');
    if (player.animation === 'eat' && ['wave', 'sit'].includes(action.type)) return no('Stand up from lunch first.');
    switch (action.type) {
      case 'eat': {
        if (this.mode !== 'birthday') return no('Unknown interaction.');
        if (distance(player.position, LUNCH) > 3) return no('Come closer to the lunch table.');
        const lunch = this.state.lunch ??= {};
        const started = lunch[role];
        // Asking again only serves another plate once this one is empty.
        if (player.animation === 'eat' && started && !lunchFinished(started, now)) return no('There is still food on your plate.');
        this.state.invitation = null;
        this.waves.delete(role);
        player.animation = 'eat';
        player.position = lunchSeat(role);
        player.rotation = lunchFacing(role);
        lunch[role] = now + 900;
        break;
      }
      case 'rest':
        if (this.mode !== 'birthday') return no('Unknown interaction.');
        if (distance(player.position, REST) > 3) return no('Come closer to the flowers under the lanterns.');
        this.state.invitation = null;
        this.waves.delete(role);
        player.animation = 'rest';
        player.position = restSpot(role);
        player.rotation = Math.PI;
        delete this.state.goodnight?.[role];
        // The song waits until each of them has an earbud.
        this.state.songAt = ROLES.every(r => this.state.players[r].online && this.state.players[r].animation === 'rest') ? now + SONG_DELAY : null;
        break;
      case 'goodnight': {
        if (this.mode !== 'birthday') return no('Unknown interaction.');
        if (player.animation !== 'rest') return no('Lie down in the grass first.');
        const nights = this.state.goodnight ??= {};
        if (nights[role]) return no('You already said good night. Sweet dreams.');
        // Everyone lying here drifts off together.
        for (const r of ROLES) if (this.state.players[r].online && this.state.players[r].animation === 'rest') nights[r] ??= now + 400;
        break;
      }
      case 'light':
        if (this.mode !== 'birthday' || this.state.ceremony.phase !== 'waiting') return no('The candles have already been lit.');
        if (!this.bothAtCake()) return no('Both of you need to be beside the cake.');
        this.state.invitation = null;
        this.state.ceremony.phase = 'lit';
        this.state.ceremony.litAt = now + 600;
        break;
      case 'blow':
        if (this.mode !== 'birthday' || this.state.ceremony.phase !== 'lit') return no('Light the candles first.');
        if (role !== 'Shutrappan') return no('It’s Shutrappan’s turn to make a wish.');
        if (!this.bothAtCake()) return no('Both of you need to be beside the cake.');
        this.state.ceremony.phase = 'blown';
        break;
      case 'ready': {
        if (!this.canReady()) return no(this.state.ceremony.startAt ? 'Our cake has already been cut.' : 'Make a wish and blow out the candles first.');
        if (!this.bothAtCake()) return no('Both of you need to be beside the cake.');
        if (!this.state.ceremony.ready.includes(role)) this.state.ceremony.ready.push(role);
        if (this.state.ceremony.ready.length === 2) {
          this.state.ceremony.phase = 'countdown';
          this.state.ceremony.startAt = now + 1500;
          // Saved spots after the cut, clear of the tablecloth.
          this.state.players.Sanath.position = [-0.65, 0, 1.72];
          this.state.players.Shutrappan.position = [0.65, 0, 1.72];
          for (const r of ROLES) { this.state.players[r].rotation = Math.PI; this.state.players[r].animation = 'cut'; }
          this.state.invitation = null;
        }
        break;
      }
      case 'wave':
        if (this.mode === 'birthday' && player.animation === 'sit') return no('Stand up to wave.');
        player.animation = 'wave'; this.waves.set(role, now + 2300); break;
      case 'sit':
        if (distance(player.position, BENCH) > 3) return no('Come closer to the bench.');
        player.animation = 'sit';
        player.position = [(role === 'Sanath' ? -1 : 1) * (this.mode === 'birthday' ? .26 : .5), 0, -11.8];
        player.rotation = Math.PI; break;
      case 'request':
        if (action.kind !== 'hug' && action.kind !== 'hold' && !(this.mode === 'birthday' && action.kind === 'dance')) return no('Unknown invitation.');
        if (this.mode === 'anniversary' && this.state.ceremony.phase !== 'complete') return no('Let’s cut our cake together first.');
        if (!this.together()) return no('Come a little closer to each other.');
        if (this.state.invitation) return no('There is already an invitation waiting.');
        this.state.invitation = { kind: action.kind, from: role, expiresAt: now + 30000 }; break;
      case 'respond': {
        const invitation = this.state.invitation;
        if (typeof action.accept !== 'boolean' || !invitation || invitation.from === role || invitation.expiresAt < now) return no('There is no invitation to answer.');
        if (!action.accept) { this.state.invitation = null; break; }
        if (!this.together()) return no('Come a little closer to each other.');
        this.state.invitation = null;
        if (this.canReady()) this.state.ceremony.ready = [];
        this.state.interaction = { kind: invitation.kind, from: invitation.from, startAt: now + 300, endAt: invitation.kind === 'hug' ? now + 7300 : invitation.kind === 'dance' ? now + 14300 : null };
        if (invitation.kind === 'hug') this.posePair(0.45);
        else if (invitation.kind === 'dance') this.posePair(0.84);
        else {
          const leader = this.state.players[invitation.from];
          const partner = this.state.players[partnerOf(invitation.from)];
          partner.position = [Math.max(-16, Math.min(16, leader.position[0] + Math.cos(leader.rotation) * 0.8)), 0, Math.max(-17, Math.min(15, leader.position[2] - Math.sin(leader.rotation) * 0.8))];
          partner.rotation = leader.rotation;
        }
        for (const r of ROLES) this.state.players[r].animation = invitation.kind;
        break;
      }
      case 'feed':
        if (this.state.ceremony.phase !== 'complete') return no('Let’s cut our cake together first.');
        if (!this.together()) return no('Come a little closer to share your cake.');
        if (this.state.fed.includes(role)) return no('You have already shared your slice.');
        this.state.invitation = null;
        this.state.fed.push(role);
        this.posePair(0.9);
        this.state.interaction = { kind: 'feed', from: role, startAt: now + 300, endAt: now + 5300 };
        for (const r of ROLES) this.state.players[r].animation = 'feed';
        break;
      case 'surprise':
        if (this.state.ceremony.phase !== 'complete') return no('Your surprise will open after the cake.');
        if (!ROLES.every(r => this.state.players[r].online && distance(this.state.players[r].position, BENCH) <= 3)) return no('Come to the lakeside together.');
        if (this.mode === 'birthday') {
          if (!ROLES.every(r => this.state.players[r].animation === 'sit')) return no('Sit on the bench together to watch the fireworks.');
          this.state.invitation = null;
          this.state.surpriseAt = now + 1000;
        } else this.state.surpriseAt ??= now + 1000;
        break;
      default: return no('Unknown interaction.');
    }
    this.save();
    return okay;
  }
  tick(now = Date.now()): boolean {
    return this.withRollback(() => this.advance(now));
  }
  private advance(now: number): boolean {
    let changed = false;
    const ceremony = this.state.ceremony;
    if (ceremony.startAt && ceremony.phase !== 'complete') {
      if (now >= ceremony.startAt + 11000) {
        ceremony.phase = 'complete';
        for (const role of ROLES) this.state.players[role].animation = 'idle';
        changed = true;
      } else if (now >= ceremony.startAt + 4500 && ceremony.phase !== 'cut') { ceremony.phase = 'cut'; changed = true; }
    }
    if (this.state.invitation && now >= this.state.invitation.expiresAt) { this.state.invitation = null; changed = true; }
    if (this.state.interaction?.endAt && now >= this.state.interaction.endAt) { this.endInteraction(); changed = true; }
    for (const [role, ends] of this.waves) if (now >= ends) {
      if (this.state.players[role].animation === 'wave') this.state.players[role].animation = 'idle';
      this.waves.delete(role); changed = true;
    }
    if (changed || (this.dirty && now - this.lastSave >= 1000)) this.save();
    return changed;
  }
}
