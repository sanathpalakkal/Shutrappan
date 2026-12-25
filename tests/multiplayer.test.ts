import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { createAnniversaryServer } from '../server/app.ts';
import { goodnightNote } from '../server/birthday.ts';
import type { ServerConfig } from '../server/config.ts';
import type { Action, ActionResult, ChatMessage, Role, WorldState } from '../shared/types.ts';
import { privateFilePatterns, privateFileRequest } from '../server/private-files.ts';
import type { BirthdayContent, BirthdayLetter } from '../shared/birthday.ts';

async function fixture(dev = false) {
  const directory = await mkdtemp(join(tmpdir(), 'anniversary-test-'));
  const config: ServerConfig = {
    port: 0, host: '127.0.0.1', dataDir: directory,
    sessionSecret: randomBytes(48).toString('base64url'),
    secureCookies: false, dev,
  };
  let server = await createAnniversaryServer(config);
  let url = `http://127.0.0.1:${await server.listen()}`;
  const sockets: Socket[] = [];
  async function login(role: Role | 'Visitor', cookie = '', code?: string) {
    const response = await fetch(`${url}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ role, code }) });
    return { response, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
  }
  async function connect(cookie: string, mode?: 'birthday' | 'anniversary') {
    const socket = io(url, { auth: { mode }, transports: ['websocket'], extraHeaders: { Cookie: cookie }, autoConnect: false, reconnection: false, forceNew: true });
    sockets.push(socket);
    const promise = new Promise<Socket>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Socket connection timed out')), 3000);
      socket.once('connect', () => { clearTimeout(timeout); resolve(socket); });
      socket.once('connect_error', error => { clearTimeout(timeout); reject(error); });
    });
    socket.connect();
    return promise;
  }
  return {
    config, login, connect,
    get server() { return server; },
    get url() { return url; },
    async restart() {
      for (const socket of sockets) socket.disconnect();
      await server.close();
      server = await createAnniversaryServer(config);
      url = `http://127.0.0.1:${await server.listen()}`;
    },
    async cleanup() {
      for (const socket of sockets) socket.disconnect();
      await server.close();
      if (!basename(directory).startsWith('anniversary-test-')) throw new Error('Refusing to remove an unexpected test directory.');
      await rm(directory, { recursive: true, force: true });
    },
  };
}

function send(socket: Socket, type: string, value: unknown): Promise<ActionResult> {
  return new Promise((resolve, reject) => {
    socket.timeout(2000).emit(type, value, (error: Error | null, result: ActionResult) => error ? reject(error) : resolve(result));
  });
}
function action(socket: Socket, value: Action) { return send(socket, 'action', value); }
async function birthdayPair(f: Awaited<ReturnType<typeof fixture>>) {
  const a = await f.login('Sanath'), b = await f.login('Shutrappan');
  return {
    sanath: await f.connect(a.cookie, 'birthday'),
    shutrappan: await f.connect(b.cookie, 'birthday'),
    reconnectA: () => f.connect(a.cookie, 'birthday'),
    reconnectB: () => f.connect(b.cookie, 'birthday'),
  };
}
function next<T>(socket: Socket, event: string, predicate: (value: T) => boolean = () => true): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { socket.off(event, listener); reject(new Error(`No matching ${event} arrived`)); }, 2500);
    const listener = (value: T) => { if (predicate(value)) { clearTimeout(timeout); socket.off(event, listener); resolve(value); } };
    socket.on(event, listener);
  });
}

test('character-only entry, socket authorization, role exclusivity, and logout revocation', async () => {
  const f = await fixture();
  try {
    assert.equal((await f.login('Visitor')).response.status, 400);
    await assert.rejects(f.connect(''), /Choose your character/);
    const first = await f.login('Sanath');
    assert.equal(first.response.status, 200);
    assert.match(first.response.headers.get('set-cookie') ?? '', /HttpOnly; SameSite=Lax/);
    const racing = await f.login('Sanath');
    const a = await f.connect(first.cookie);
    await assert.rejects(f.connect(racing.cookie), /already here/);
    const second = await f.login('Sanath');
    assert.equal(second.response.status, 409);
    assert.equal(second.cookie, '');
    assert.equal((await f.login('Sanath', first.cookie)).response.status, 200);
    const partner = await f.login('Shutrappan');
    const b = await f.connect(partner.cookie);
    assert.equal((await f.login('Shutrappan', first.cookie)).response.status, 409);
    assert.equal(a.connected, true);
    assert.equal(b.connected, true);
    const replacement = await f.connect(first.cookie);
    assert.equal(replacement.connected, true);
    assert.equal(f.server.world.state.players.Sanath.online, true);
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(a.connected, false);
    const forbidden = await fetch(`${f.url}/api/logout`, { method: 'POST', headers: { Cookie: first.cookie, Origin: 'https://unrelated.example' } });
    assert.equal(forbidden.status, 403);
    const logout = await fetch(`${f.url}/api/logout`, { method: 'POST', headers: { Cookie: first.cookie } });
    assert.equal(logout.status, 200);
    await assert.rejects(f.connect(first.cookie), /Choose your character/);
    assert.equal(f.server.world.state.players.Sanath.online, false);
  } finally { await f.cleanup(); }
});

test('two genuine clients see movement and a single cooperative cake event, restored on restart', async () => {
  const f = await fixture();
  try {
    const loginA = await f.login('Sanath');
    const loginB = await f.login('Shutrappan');
    const a = await f.connect(loginA.cookie);
    const b = await f.connect(loginB.cookie);
    const movementSeen = next<WorldState>(b, 'world', state => Math.abs(state.players.Sanath.position[0] + 1.4) < .01);
    assert.equal((await send(a, 'move', { position: [-1.4, 0, 7], rotation: 0.3, animation: 'walk' })).ok, true);
    assert.equal((await movementSeen).players.Sanath.animation, 'walk');
    assert.equal((await send(a, 'move', { position: [15, 0, -16], rotation: 0, animation: 'walk' })).ok, false);
    assert.equal((await send(a, 'move', { position: [null, 0, 0], rotation: 0, animation: 'walk' })).ok, false);
    assert.equal((await action(a, { type: 'ready' })).ok, false);
    f.server.world.state.players.Sanath.position = [-.6, 0, 2];
    f.server.world.state.players.Shutrappan.position = [.6, 0, 2];
    const eventA = next<WorldState>(a, 'world', state => state.ceremony.phase === 'countdown');
    const eventB = next<WorldState>(b, 'world', state => state.ceremony.phase === 'countdown');
    const [readyA, readyB] = await Promise.all([action(a, { type: 'ready' }), action(b, { type: 'ready' })]);
    assert.equal(readyA.ok, true); assert.equal(readyB.ok, true);
    const [stateA, stateB] = await Promise.all([eventA, eventB]);
    assert.equal(stateA.ceremony.startAt, stateB.ceremony.startAt);
    assert.deepEqual(new Set(stateA.ceremony.ready), new Set(['Sanath', 'Shutrappan']));
    assert.equal((await action(a, { type: 'ready' })).ok, false);
    assert.equal(f.server.world.state.ceremony.startAt, stateA.ceremony.startAt);
    b.disconnect();
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(f.server.world.state.ceremony.phase, 'countdown');
    await f.restart();
    assert.equal(f.server.world.state.ceremony.startAt, stateA.ceremony.startAt);
    const restoredA = await f.connect(loginA.cookie);
    const restoredB = await f.connect(loginB.cookie);
    assert.equal(restoredA.connected && restoredB.connected, true);
    assert.equal(f.server.world.state.ceremony.phase, 'countdown');
    f.server.world.tick((stateA.ceremony.startAt ?? 0) + 4500);
    assert.equal(f.server.world.state.ceremony.phase, 'cut');
    f.server.world.tick((stateA.ceremony.startAt ?? 0) + 11000);
    assert.equal(f.server.world.state.ceremony.phase, 'complete');
    await f.restart();
    assert.equal(f.server.world.state.ceremony.phase, 'complete');
    assert.equal(f.server.world.state.ceremony.startAt, stateA.ceremony.startAt);
  } finally { await f.cleanup(); }
});

test('stale readiness clears on disconnect; mutual consent, memories, cake sharing, and surprise are authoritative', async () => {
  const f = await fixture();
  try {
    const a = await f.connect((await f.login('Sanath')).cookie);
    const loginB = await f.login('Shutrappan');
    let b = await f.connect(loginB.cookie);
    f.server.world.state.players.Sanath.position = [-.6, 0, 2];
    f.server.world.state.players.Shutrappan.position = [.6, 0, 2];
    assert.equal((await action(a, { type: 'ready' })).ok, true);
    b.disconnect();
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.deepEqual(f.server.world.state.ceremony.ready, []);
    assert.equal((await action(a, { type: 'ready' })).ok, false);
    b = await f.connect(loginB.cookie);
    f.server.world.state.ceremony.phase = 'complete';
    assert.equal((await action(a, { type: 'request', kind: 'hug' })).ok, true);
    assert.equal((await action(a, { type: 'respond', accept: true })).ok, false);
    assert.equal((await action(b, { type: 'respond', accept: false })).ok, true);
    assert.equal(f.server.world.state.interaction, null);
    assert.equal((await action(a, { type: 'request', kind: 'hug' })).ok, true);
    assert.equal((await action(b, { type: 'respond', accept: true })).ok, true);
    assert.equal((f.server.world.state.interaction as { kind: string } | null)?.kind, 'hug');
    assert.equal((await send(a, 'move', { position: [0, 0, 2], rotation: 0, animation: 'walk' })).ok, false);
    f.server.world.tick(Date.now() + 8000);
    assert.equal((await action(a, { type: 'feed' })).ok, true);
    f.server.world.tick(Date.now() + 6000);
    assert.equal((await action(a, { type: 'feed' })).ok, false);
    assert.equal((await action(b, { type: 'feed' })).ok, true);
    f.server.world.tick(Date.now() + 6000);
    assert.deepEqual(new Set(f.server.world.state.fed), new Set(['Sanath', 'Shutrappan']));
    assert.equal((await action(a, { type: 'memory', index: 0 })).ok, false);
    f.server.world.state.players.Sanath.position = [-7, 0, 4];
    assert.equal((await action(a, { type: 'memory', index: 0 })).ok, true);
    assert.equal((await action(a, { type: 'surprise' })).ok, false);
    f.server.world.state.players.Sanath.position = [-.5, 0, -12];
    f.server.world.state.players.Shutrappan.position = [.5, 0, -12];
    assert.equal((await action(b, { type: 'surprise' })).ok, true);
    const surprise = f.server.world.state.surpriseAt;
    assert.ok(surprise);
    await f.restart();
    assert.equal(f.server.world.state.surpriseAt, surprise);
    assert.deepEqual(f.server.world.state.players.Sanath.memories, [0]);
  } finally { await f.cleanup(); }
});

test('private chat persists bounded text and voice signaling reaches only the partner', async () => {
  const f = await fixture();
  try {
    const a = await f.connect((await f.login('Sanath')).cookie);
    const b = await f.connect((await f.login('Shutrappan')).cookie);
    const received = next<ChatMessage>(b, 'chat');
    assert.equal((await send(a, 'chat', '<script>alert("hello")</script>')).ok, true);
    const message = await received;
    assert.equal(message.text, '<script>alert("hello")</script>');
    assert.equal(message.from, 'Sanath');
    assert.equal((await send(a, 'chat', 'a'.repeat(601))).ok, false);
    const signal = next<{ type: string }>(b, 'signal');
    a.emit('signal', { type: 'voice-ready' });
    assert.deepEqual(await signal, { type: 'voice-ready' });
    await f.restart();
    assert.equal(f.server.store.history()[0].id, message.id);
  } finally { await f.cleanup(); }
});

test('personal letter and photographs stay behind authenticated routes', async () => {
  const f = await fixture();
  try {
    await mkdir(join(f.config.dataDir, 'photos'));
    await writeFile(join(f.config.dataDir, 'photos', 'memory.txt'), 'A private memory');
    await writeFile(join(f.config.dataDir, 'letter.json'), JSON.stringify({ salutation: 'Dear you,', paragraphs: ['Only you should read these words.'], signature: 'Me', ready: true }));
    const a = await f.login('Sanath');
    const b = await f.login('Shutrappan');
    assert.equal((await fetch(`${f.url}/api/photos/memory.txt`)).status, 401);
    assert.equal((await fetch(`${f.url}/api/letter`)).status, 401);
    assert.equal((await fetch(`${f.url}/api/letter`, { headers: { Cookie: a.cookie } })).status, 403);
    const letter = await fetch(`${f.url}/api/letter`, { headers: { Cookie: b.cookie } });
    assert.equal(letter.status, 200);
    assert.deepEqual((await letter.json() as { paragraphs: string[] }).paragraphs, ['Only you should read these words.']);
    const photo = await fetch(`${f.url}/api/photos/memory.txt`, { headers: { Cookie: a.cookie } });
    assert.equal(await photo.text(), 'A private memory');
    assert.equal((await fetch(`${f.url}/api/photos/../letter.json`, { headers: { Cookie: a.cookie } })).status, 404);
  } finally { await f.cleanup(); }
});

test('development server cannot reveal private data through Vite filesystem URLs', async () => {
  const f = await fixture(true);
  try {
    const secretPath = join(f.config.dataDir, 'private-invitations.txt');
    await writeFile(secretPath, 'PRIVATE_TEST_INVITATION_SENTINEL');
    const normalized = secretPath.replaceAll('\\', '/');
    const blocked = ['/.data/private-invitations.txt', '/.data/letter.json', '/%2edata/private-invitations.txt', `/@fs/${normalized}`, `/@fs/${encodeURIComponent(normalized)}?raw`, '/.env'];
    blocked.push('/.data/birthday.json', '/.data/birthday-letter.json?raw', '/server/templates/birthday.json?raw');
    for (const path of blocked) {
      const response = await fetch(`${f.url}${path}`);
      assert.ok(response.status === 403 || response.status === 404, `${path} must be denied`);
      assert.equal((await response.text()).includes('PRIVATE_TEST_INVITATION_SENTINEL'), false);
    }
    const entry = await fetch(`${f.url}/src/main.tsx`);
    assert.equal(entry.status, 200, 'Ordinary frontend modules remain available.');
    assert.equal((await fetch(`${f.url}/api/health`)).status, 200);
    assert.equal(privateFileRequest('/storage/private-invitations.txt', resolve('storage')), true);
    const patterns = privateFilePatterns(f.config.dataDir);
    for (const pattern of ['.env', '.env.*', '*.{crt,pem}', '**/.git/**']) assert.ok(patterns.includes(pattern));
  } finally { await f.cleanup(); }
});

test('a failed save cannot commit or broadcast an unsaved cake ceremony', async () => {
  const f = await fixture();
  const save = f.server.store.save.bind(f.server.store);
  try {
    const a = await f.connect((await f.login('Sanath')).cookie);
    const b = await f.connect((await f.login('Shutrappan')).cookie);
    f.server.world.state.players.Sanath.position = [-.6, 0, 2];
    f.server.world.state.players.Shutrappan.position = [.6, 0, 2];
    assert.equal((await action(a, { type: 'ready' })).ok, true);
    f.server.store.save = () => { throw new Error('Simulated unavailable storage'); };
    assert.equal((await action(b, { type: 'ready' })).ok, false);
    assert.equal(f.server.world.state.ceremony.phase, 'waiting');
    assert.equal(f.server.world.state.ceremony.startAt, null);
    assert.deepEqual(f.server.world.state.ceremony.ready, ['Sanath']);
    const observed = await next<WorldState>(a, 'world');
    assert.equal(observed.ceremony.phase, 'waiting');
    f.server.store.save = save;
    assert.equal((await action(b, { type: 'ready' })).ok, true);
    assert.equal(f.server.world.state.ceremony.phase, 'countdown');
  } finally { f.server.store.save = save; await f.cleanup(); }
});

test('birthday candles, wish, cooperative cut, cake sharing and seated finale synchronize and persist', async () => {
  const f = await fixture();
  try {
    const pair = await birthdayPair(f);
    const world = f.server.birthdayWorld;
    assert.equal((await action(pair.sanath, { type: 'light' })).ok, false);
    world.state.players.Sanath.position = [-.65, 0, 2];
    world.state.players.Shutrappan.position = [.65, 0, 2];
    assert.equal((await action(pair.sanath, { type: 'ready' })).ok, false);
    const lit = next<WorldState>(pair.shutrappan, 'world', snapshot => snapshot.ceremony.phase === 'lit');
    assert.equal((await action(pair.sanath, { type: 'light' })).ok, true);
    const sameStart = (await lit).ceremony.litAt;
    assert.ok(sameStart);
    assert.equal(world.state.ceremony.litAt, sameStart);
    assert.equal((await action(pair.sanath, { type: 'blow' })).ok, false);
    assert.equal((await action(pair.shutrappan, { type: 'ready' })).ok, false);
    await f.restart();
    assert.equal(f.server.birthdayWorld.state.ceremony.litAt, sameStart);
    let a = await pair.reconnectA();
    const b = await pair.reconnectB();
    const restored = f.server.birthdayWorld;
    assert.equal((await action(b, { type: 'blow' })).ok, true);
    assert.equal((await action(b, { type: 'light' })).ok, false);
    assert.equal((await action(a, { type: 'ready' })).ok, true);
    const cleared = next<WorldState>(b, 'world', state => !state.players.Sanath.online && !state.ceremony.ready.length);
    a.disconnect();
    await cleared;
    a = await pair.reconnectA();
    const countdown = next<WorldState>(a, 'world', s => s.ceremony.phase === 'countdown');
    assert.equal((await action(a, { type: 'ready' })).ok, true);
    assert.equal((await action(b, { type: 'ready' })).ok, true);
    const start = (await countdown).ceremony.startAt;
    assert.ok(start);
    restored.tick(start + 4500);
    assert.equal(restored.state.ceremony.phase, 'cut');
    restored.tick(start + 11000);
    assert.equal(restored.state.ceremony.phase, 'complete');
    assert.equal((await action(a, { type: 'feed' })).ok, true);
    restored.tick(Date.now() + 5500);
    assert.equal((await action(b, { type: 'feed' })).ok, true);
    restored.tick(Date.now() + 5500);
    restored.state.players.Sanath.position = [-.5, 0, -12];
    restored.state.players.Shutrappan.position = [.5, 0, -12];
    assert.equal((await action(a, { type: 'sit' })).ok, true);
    assert.equal((await action(a, { type: 'surprise' })).ok, false);
    assert.equal((await action(b, { type: 'sit' })).ok, true);
    const fireworks = next<WorldState>(b, 'world', s => !!s.surpriseAt);
    assert.equal((await action(a, { type: 'surprise' })).ok, true);
    const finale = (await fireworks).surpriseAt;
    assert.ok(finale);
    assert.equal((await action(a, { type: 'stand' })).ok, false);
    assert.equal((await action(b, { type: 'surprise' })).ok, false);
    restored.state.surpriseAt = Date.now() - 43000;
    assert.equal((await action(a, { type: 'surprise' })).ok, true);
    await f.restart();
    assert.ok(f.server.birthdayWorld.state.surpriseAt);
    assert.equal(f.server.world.state.surpriseAt, null);
    assert.equal(f.server.world.state.ceremony.phase, 'waiting');
    assert.deepEqual(f.server.birthdayWorld.state.fed, ['Sanath', 'Shutrappan']);
  } finally { await f.cleanup(); }
});

test('birthday dance and hand holding require consent, photo timing matches both players', async () => {
  const f = await fixture();
  try {
    const { sanath: a, shutrappan: b } = await birthdayPair(f);
    const world = f.server.birthdayWorld;
    assert.equal((await action(a, { type: 'request', kind: 'dance' })).ok, true);
    assert.equal((await action(a, { type: 'respond', accept: true })).ok, false);
    const dance = next<WorldState>(a, 'world', state => state.interaction?.kind === 'dance');
    assert.equal((await action(b, { type: 'respond', accept: true })).ok, true);
    const state = await dance;
    assert.equal(state.players.Sanath.animation, 'dance');
    assert.equal(state.players.Shutrappan.animation, 'dance');
    assert.ok(state.interaction?.endAt);
    assert.equal(state.interaction.endAt - state.interaction.startAt, 14000);
    const snapA = next<WorldState>(a, 'world', snapshot => !!snapshot.photoAt);
    const snapB = next<WorldState>(b, 'world', snapshot => !!snapshot.photoAt);
    assert.equal((await action(b, { type: 'photo' })).ok, true);
    assert.equal((await snapA).photoAt, (await snapB).photoAt);
    assert.equal((await action(a, { type: 'photo' })).ok, false);
    world.tick(state.interaction.endAt);
    assert.equal(world.state.interaction, null);
    assert.equal((await action(a, { type: 'request', kind: 'hold' })).ok, true);
    assert.equal((await action(b, { type: 'respond', accept: true })).ok, true);
    assert.match((await action(a, { type: 'light' })).error ?? '', /hands/);
    const move = { position: [-.42, 0, 6.7], rotation: Math.PI, animation: 'walk' };
    assert.equal((await send(b, 'move', move)).ok, false);
    assert.equal((await send(a, 'move', move)).ok, true);
    assert.equal(world.state.players.Shutrappan.position[2], 6.7);
    assert.equal((await action(b, { type: 'release' })).ok, true);
  } finally { await f.cleanup(); }
});

test('both routes share identities but isolate player state, voice signals and chat history', async () => {
  const f = await fixture();
  try {
    const loginA = await f.login('Sanath');
    const loginB = await f.login('Shutrappan');
    const a = await f.connect(loginA.cookie, 'birthday');
    const b = await f.connect(loginB.cookie, 'anniversary');
    const leaks: string[] = [];
    b.on('signal', () => leaks.push('signal'));
    b.on('chat', () => leaks.push('chat'));
    a.emit('signal', { type: 'voice-ready' });
    assert.equal((await send(a, 'chat', 'birthday only')).ok, true);
    assert.equal((await action(b, { type: 'light' })).ok, false);
    assert.equal(f.server.world.state.players.Sanath.online, false);
    assert.equal(f.server.birthdayWorld.state.players.Shutrappan.online, false);
    await next<WorldState>(b, 'world');
    assert.deepEqual(leaks, []);
    assert.deepEqual(f.server.store.history(), []);
    assert.equal(f.server.birthdayStore.history()[0].text, 'birthday only');
    const joined = next<WorldState>(a, 'world', snapshot => snapshot.players.Shutrappan.online);
    await f.connect(loginB.cookie, 'birthday');
    await joined;
    assert.equal(f.server.world.state.players.Shutrappan.online, false);
  } finally { await f.cleanup(); }
});

test('private birthday content and letter reload from disk, recordings accept range requests', async () => {
  const f = await fixture();
  try {
    const a = await f.login('Sanath'), b = await f.login('Shutrappan');
    for (const api of ['birthday', 'birthday/letter', 'ice']) {
      assert.equal((await fetch(f.url + '/api/' + api)).status, 401);
    }
    const content = async () => fetch(f.url + '/api/birthday', { headers: { Cookie: a.cookie } });
    const data = await (await content()).json() as BirthdayContent;
    assert.equal(data.reasons.length, 23);
    assert.equal(data.eggs.length, 6);
    const path = join(f.config.dataDir, 'birthday.json');
    data.reasons[5] = 'My favourite person';
    await writeFile(path, JSON.stringify({ ...data, omitThis: 'server only' }));
    assert.deepEqual(await (await content()).json(), data);
    assert.equal((await fetch(f.url + '/api/birthday/letter', { headers: { Cookie: a.cookie } })).status, 403);
    const letter = await fetch(f.url + '/api/birthday/letter', { headers: { Cookie: b.cookie } });
    assert.equal((await letter.json() as BirthdayLetter).signature, 'With endless love,\nYour Sanath.');
    await mkdir(join(f.config.dataDir, 'photos'), { recursive: true });
    await writeFile(join(f.config.dataDir, 'photos', 'hello.mp3'), 'private recording');
    const recording = await fetch(f.url + '/api/photos/hello.mp3', { headers: { Cookie: b.cookie, Range: 'bytes=0-6' } });
    assert.equal(recording.status, 206);
    assert.equal(recording.headers.get('cache-control'), 'no-store');
    assert.equal(await recording.text(), 'private');
    await f.restart();
    assert.deepEqual(await (await content()).json(), data);
    assert.ok((await readFile(path, 'utf8')).includes('server only'));
    await writeFile(path, JSON.stringify({ ...data, music: '../not-media' }));
    assert.equal((await content()).status, 422);
  } finally { await f.cleanup(); }
});

test('a new release reaches returning visitors even when file dates and sizes match', async () => {
  const site = await mkdtemp(join(tmpdir(), 'anniversary-site-'));
  const release = async (name: string) => {
    const page = join(site, 'public', 'index.html');
    await writeFile(page, `<script src="/assets/${name}.js"></script>`);
    await utimes(page, 1540000000, 1540000000);
  };
  await mkdir(join(site, 'public', 'assets'), { recursive: true });
  await writeFile(join(site, 'public', 'assets', 'bbbb.js'), 'ok');
  await release('aaaa');
  // The server serves public/ from the working directory.
  const directory = process.cwd();
  process.chdir(site);
  const f = await fixture().finally(() => process.chdir(directory));
  try {
    for (const path of ['/', '/index.html', '/anniversary']) {
      await release('aaaa');
      const first = await fetch(f.url + path);
      assert.equal(first.headers.get('etag'), null);
      assert.equal(first.headers.get('cache-control'), 'no-store');
      await release('bbbb');
      // A browser holding the page from before this fix still sends its old validators.
      const again = await fetch(f.url + path, { headers: { 'If-None-Match': 'W/"26-1668f272800"', 'If-Modified-Since': 'Sat, 20 Oct 2018 01:46:40 GMT' } });
      assert.equal(again.status, 200);
      assert.match(await again.text(), /bbbb/);
    }
    const script = await fetch(f.url + '/assets/bbbb.js');
    assert.match(script.headers.get('cache-control')!, /immutable/);
    assert.equal((await fetch(f.url + '/assets/aaaa.js')).status, 404);
  } finally { await f.cleanup(); await rm(site, { recursive: true, force: true }); }
});

test('missing private files load from the Supabase bucket only for signed-in players', async () => {
  const f = await fixture();
  const requests: string[] = [];
  const objects = new Map<string, string>([['photos/my photo.jpg', 'private photo']]);
  const storage = createServer((request, response) => {
    const file = decodeURIComponent(request.url!.replace('/storage/v1/object/authenticated/garden/', ''));
    requests.push(file);
    const body = request.headers.apikey === 'sb_secret_test' && !request.headers.authorization ? objects.get(file) : undefined;
    response.writeHead(body === undefined ? 400 : 200).end(body);
  }).listen(0, '127.0.0.1');
  try {
    await once(storage, 'listening');
    f.config.cloud = { url: 'http://127.0.0.1:' + (storage.address() as AddressInfo).port, key: 'sb_secret_test', bucket: 'garden' };
    const reasons = Array.from({ length: 23 }, (_, index) => 'Reason ' + index);
    const frame = { caption: 'Us', text: 'A day', photo: 'my photo.jpg' };
    const content = {
      music: '', reasons, gallery: [frame], eggs: Array.from({ length: 6 }, () => ({ title: 'Egg', text: 'Note' })),
      gifts: { lockFinal: true, memories: [frame], message: 'Hello', recording: '', secret: 'Secret' },
    };
    objects.set('birthday.json', JSON.stringify(content));
    objects.set('birthday-letter.json', JSON.stringify({ salutation: 'Dear', paragraphs: ['Hi'], signature: 'Me', ready: true }));
    for (const file of ['birthday.json', 'birthday-letter.json']) await rm(join(f.config.dataDir, file), { force: true });
    // A restart must not put sample content in front of the bucket.
    await f.restart();
    const a = await f.login('Sanath'), b = await f.login('Shutrappan');
    const get = (path: string, cookie = '') => fetch(f.url + '/api/' + path, { headers: { Cookie: cookie } });
    assert.equal((await get('birthday')).status, 401);
    assert.equal((await get('photos/my%20photo.jpg')).status, 401);
    assert.equal((await get('birthday/letter', a.cookie)).status, 403);
    assert.equal(requests.length, 0);
    assert.deepEqual(await (await get('birthday', a.cookie)).json(), content);
    assert.equal((await (await get('birthday/letter', b.cookie)).json() as BirthdayLetter).salutation, 'Dear');
    const photos = await Promise.all([1, 2, 3].map(() => get('photos/my%20photo.jpg', a.cookie)));
    for (const photo of photos) assert.equal(await photo.text(), 'private photo');
    assert.equal((await get('photos/my%20photo.jpg', a.cookie)).headers.get('content-type'), 'image/jpeg');
    assert.equal(requests.filter(file => file.startsWith('photos/')).length, 1);
    assert.equal((await get('photos/absent.jpg', a.cookie)).status, 404);
    const before = requests.length;
    assert.equal((await get('photos/..%2Fbirthday-letter.json', a.cookie)).ok, false);
    assert.equal(requests.length, before);
  } finally { storage.close(); await f.cleanup(); }
});

test('remote and proxied clients need the selected character code, including on existing signed sessions', async () => {
  const f = await fixture();
  try {
    const local = await f.login('Sanath');
    const forwarded = { 'X-Forwarded-For': '192.0.2.1', Cookie: local.cookie };
    const status = await fetch(f.url + '/api/session', { headers: forwarded });
    assert.deepEqual(await status.json(), { ok: false, requiresCode: true });
    assert.equal((await fetch(f.url + '/api/birthday', { headers: forwarded })).status, 401);
    f.config.publicUrl = 'https://garden.example';
    assert.equal((await f.login('Sanath')).response.status, 403);
    const codes = { Sanath: randomBytes(24).toString('hex'), Shutrappan: randomBytes(24).toString('hex') };
    f.config.accessCodes = codes;
    await assert.rejects(f.connect(local.cookie, 'birthday'), /Choose your character/);
    assert.equal((await f.login('Sanath', '', codes.Shutrappan)).response.status, 403);
    const a = await f.login('Sanath', '', codes.Sanath);
    assert.equal(a.response.status, 200);
    assert.equal((await f.login('Shutrappan', a.cookie)).response.status, 403);
    const b = await f.login('Shutrappan', '', codes.Shutrappan);
    assert.equal(b.response.status, 200);
    await f.connect(b.cookie, 'birthday');
    f.config.turn = { urls: ['turn:turn.example'], username: 'test', credential: 'temporary' };
    const ice = await fetch(f.url + '/api/ice', { headers: { Cookie: b.cookie } });
    assert.equal(ice.headers.get('cache-control'), 'no-store');
    assert.deepEqual((await ice.json() as { iceServers: unknown[] }).iceServers[1], f.config.turn);
    f.config.accessCodes.Sanath = randomBytes(24).toString('hex');
    assert.equal((await fetch(f.url + '/api/birthday', { headers: { Cookie: a.cookie } })).status, 401);
  } finally { await f.cleanup(); }
});

test('lunch seats both players, serves seconds only after an empty plate and blocks other moments', async () => {
  const f = await fixture();
  try {
    const { sanath: a, shutrappan: b, reconnectB } = await birthdayPair(f);
    let world = f.server.birthdayWorld;
    assert.equal((await action(b, { type: 'eat' })).ok, false, 'too far away');
    for (const role of ['Sanath', 'Shutrappan'] as const) world.state.players[role].position = [-6.4, 0, 1.5];
    assert.equal((await action(a, { type: 'request', kind: 'hug' })).ok, true);
    const seen = next<WorldState>(a, 'world', s => s.players.Shutrappan.animation === 'eat');
    assert.equal((await action(b, { type: 'eat' })).ok, true, 'she can eat on her own');
    const shared = await seen;
    assert.ok(shared.lunch?.Shutrappan);
    assert.equal(shared.invitation, null);
    assert.equal((await action(b, { type: 'eat' })).ok, false, 'plate is not empty yet');
    assert.equal((await send(b, 'move', { position: [-6.4, 0, 1.5], rotation: 0, animation: 'walk' })).ok, false);
    for (const value of [{ type: 'wave' }, { type: 'sit' }, { type: 'request', kind: 'hug' }] as Action[]) assert.equal((await action(b, value)).ok, false);
    assert.equal((await action(a, { type: 'request', kind: 'hold' })).ok, false);
    assert.equal((await action(a, { type: 'eat' })).ok, true);
    assert.notDeepEqual(world.state.players.Sanath.position, world.state.players.Shutrappan.position);
    world.state.lunch!.Shutrappan = Date.now() - 60000;
    assert.equal((await action(b, { type: 'eat' })).ok, true, 'seconds');
    assert.ok(world.state.lunch!.Shutrappan! > Date.now());
    const started = world.state.lunch!.Shutrappan;
    await f.restart();
    world = f.server.birthdayWorld;
    assert.equal(world.state.lunch!.Shutrappan, started);
    const again = await reconnectB();
    assert.equal((await action(again, { type: 'stand' })).ok, true);
    assert.equal(world.state.players.Shutrappan.animation, 'idle');
    assert.equal(world.state.lunch!.Shutrappan, undefined);
    const [x, , z] = world.state.players.Shutrappan.position;
    assert.equal((await send(again, 'move', { position: [x, 0, z + .3], rotation: 0, animation: 'walk' })).ok, true);
    // A garden saved before lunch existed still works.
    delete world.state.lunch;
    assert.equal((await action(again, { type: 'eat' })).ok, true);
    assert.equal((await action(again, { type: 'reset', createdAt: world.state.createdAt })).ok, true);
    assert.deepEqual(world.state.lunch, {});
    assert.equal(f.server.world.state.lunch?.Shutrappan, undefined);
  } finally { await f.cleanup(); }
});

test('the grass takes one or both, says good night together and wakes each player alone', async () => {
  const f = await fixture();
  try {
    const { sanath: a, shutrappan: b, reconnectB } = await birthdayPair(f);
    let world = f.server.birthdayWorld;
    assert.equal((await action(b, { type: 'rest' })).ok, false, 'too far away');
    assert.equal((await action(b, { type: 'goodnight' })).ok, false, 'not lying down');
    for (const role of ['Sanath', 'Shutrappan'] as const) world.state.players[role].position = [-5.6, 0, -8.8];
    assert.equal((await action(a, { type: 'request', kind: 'hug' })).ok, true);
    assert.equal((await action(b, { type: 'rest' })).ok, true, 'one player can lie down alone');
    assert.equal(world.state.invitation, null);
    assert.equal(world.state.songAt, null, 'the song waits for the second earbud');
    assert.equal((await send(b, 'move', { position: [-5.6, 0, -8.8], rotation: 0, animation: 'walk' })).ok, false);
    for (const value of [{ type: 'rest' }, { type: 'wave' }, { type: 'sit' }] as Action[]) assert.equal((await action(b, value)).ok, false);
    assert.equal((await action(a, { type: 'request', kind: 'hold' })).ok, false);
    assert.equal((await action(a, { type: 'goodnight' })).ok, false);
    assert.equal((await action(a, { type: 'rest' })).ok, true);
    assert.notDeepEqual(world.state.players.Sanath.position, world.state.players.Shutrappan.position);
    assert.ok(world.state.songAt! > Date.now(), 'both have an earbud');
    const seen = next<WorldState>(a, 'world', s => !!s.goodnight?.Sanath);
    assert.equal((await action(b, { type: 'goodnight' })).ok, true);
    const { goodnight } = await seen;
    assert.equal(goodnight!.Sanath, goodnight!.Shutrappan);
    assert.equal((await action(a, { type: 'goodnight' })).ok, false, 'already asleep');
    assert.equal((await action(a, { type: 'stand' })).ok, true);
    assert.equal(world.state.goodnight!.Sanath, undefined);
    assert.equal(world.state.songAt, null);
    assert.equal(world.state.goodnight!.Shutrappan, goodnight!.Shutrappan, 'the other one sleeps on');
    await f.restart();
    world = f.server.birthdayWorld;
    const again = await reconnectB();
    assert.equal(world.state.players.Shutrappan.animation, 'rest');
    assert.equal((await action(again, { type: 'stand' })).ok, true);
    const [x, , z] = world.state.players.Shutrappan.position;
    assert.equal((await send(again, 'move', { position: [x, 0, z + .3], rotation: 0, animation: 'walk' })).ok, true);
    // A garden saved before this existed still works.
    delete world.state.goodnight;
    assert.equal((await action(again, { type: 'rest' })).ok, true);
    assert.equal((await action(again, { type: 'goodnight' })).ok, true);
    assert.equal((await action(again, { type: 'reset', createdAt: world.state.createdAt })).ok, true);
    assert.deepEqual(world.state.goodnight, {});
  } finally { await f.cleanup(); }
});

test('only tonight’s note is sent, in turn, with plain notes until the private file exists', async () => {
  const f = await fixture();
  try {
    const { cookie } = await f.login('Shutrappan');
    const get = () => fetch(f.url + '/api/birthday/goodnight', { headers: { Cookie: cookie } });
    assert.equal((await fetch(f.url + '/api/birthday/goodnight')).status, 401);
    const path = join(f.config.dataDir, 'goodnight.json');
    await rm(path, { force: true });
    assert.ok((await (await get()).json() as { note: string }).note);
    await writeFile(path, JSON.stringify({ notes: ['one', 'two', 'three'] }));
    const day = 86400000, nights = [];
    for (let i = 0; i < 4; i++) nights.push((await goodnightNote(f.config.dataDir, day * (30 + i))).note);
    assert.deepEqual(nights, ['one', 'two', 'three', 'one']);
    assert.deepEqual(Object.keys(await (await get()).json() as object), ['note', 'music']);
    await writeFile(path, JSON.stringify({ notes: ['one'], music: 'our-song.mp3' }));
    assert.deepEqual(await (await get()).json(), { note: 'one', music: '' }, 'the song is not there yet');
    await mkdir(join(f.config.dataDir, 'photos'), { recursive: true });
    await writeFile(join(f.config.dataDir, 'photos', 'our-song.mp3'), 'song');
    assert.deepEqual(await (await get()).json(), { note: 'one', music: 'our-song.mp3' });
    for (const broken of ['{"notes":[]}', '{"notes":[4]}', '{"notes":["a"],"music":"../x"}', 'nonsense']) {
      await writeFile(path, broken);
      assert.equal((await get()).status, 422);
    }
  } finally { await f.cleanup(); }
});

test('balloons and gift boxes open once for both players, refill, persist and reset', async () => {
  const f = await fixture();
  try {
    const pair = await birthdayPair(f);
    const { sanath: a, shutrappan: b } = pair;
    const seen = next<WorldState>(b, 'world', state => !!state.popped?.includes(3));
    assert.equal((await action(a, { type: 'pop', index: 3 })).ok, true);
    await seen;
    assert.equal((await action(b, { type: 'pop', index: 3 })).ok, true);
    assert.equal((await action(b, { type: 'unwrap', index: 10 })).ok, true);
    for (const value of [{ type: 'pop', index: 24 }, { type: 'pop', index: -1 }, { type: 'unwrap', index: 11 }, { type: 'unwrap', index: 1.5 }] as Action[])
      assert.equal((await action(a, value)).ok, false);
    assert.deepEqual(f.server.birthdayWorld.state.popped, [3]);
    assert.deepEqual(f.server.birthdayWorld.state.unwrapped, [10]);
    await f.restart();
    assert.deepEqual(f.server.birthdayWorld.state.popped, [3]);
    // Gardens saved before this feature have neither list.
    delete f.server.birthdayWorld.state.popped; delete f.server.birthdayWorld.state.unwrapped;
    const again = await pair.reconnectA();
    assert.equal((await action(again, { type: 'pop', index: 0 })).ok, true);
    assert.equal((await action(again, { type: 'balloons' })).ok, true);
    assert.deepEqual(f.server.birthdayWorld.state.popped, []);
    assert.equal((await action(again, { type: 'unwrap', index: 0 })).ok, true);
    assert.equal((await action(again, { type: 'reset', createdAt: f.server.birthdayWorld.state.createdAt })).ok, true);
    assert.deepEqual(f.server.birthdayWorld.state.unwrapped, []);
  } finally { await f.cleanup(); }
});

test('restarting Chapter 23 resets both players once, preserves chat and leaves the anniversary garden intact', async () => {
  const { ROLES, SPAWNS } = await import('../shared/types.ts');
  const f = await fixture();
  try {
    const pair = await birthdayPair(f);
    const { sanath: a, shutrappan: b } = pair;
    assert.equal((await send(a, 'chat', 'Save me the first slice')).ok, true);
    const chat = f.server.birthdayStore.history();
    f.server.world.state.players.Sanath.memories = [1, 3];
    f.server.world.flush();
    const anniversary = structuredClone(f.server.world.state);
    const old = f.server.birthdayWorld.state;
    const createdAt = old.createdAt;
    old.ceremony = { phase: 'complete', ready: [...ROLES], litAt: Date.now() - 95000, startAt: Date.now() - 80000 };
    old.fed = [...ROLES];
    old.surpriseAt = Date.now() - 50000;
    for (const role of ROLES) {
      old.players[role].position = [role === 'Sanath' ? -.5 : .5, 0, -11.8];
      old.players[role].animation = 'sit';
      old.players[role].memories = [0, 4];
    }
    f.server.birthdayWorld.flush();
    const freshState = (socket: Socket) => next<WorldState>(socket, 'world', state => state.createdAt > createdAt);
    const forA = freshState(a), forB = freshState(b);
    assert.equal((await action(a, { type: 'reset', createdAt })).ok, true);
    const [first, second] = await Promise.all([forA, forB]);
    const checkFresh = (state: WorldState) => {
      assert.equal(state.createdAt, first.createdAt);
      assert.equal(state.ceremony.phase, 'waiting');
      assert.deepEqual(state.ceremony.ready, []);
      assert.equal(state.ceremony.startAt, null);
      assert.equal(state.ceremony.litAt ?? null, null);
      assert.deepEqual(state.fed, []);
      assert.equal(state.surpriseAt, null);
      for (const role of ROLES) {
        assert.equal(state.players[role].online, true);
        assert.deepEqual(state.players[role].position, SPAWNS[role]);
        assert.equal(state.players[role].animation, 'idle');
        assert.deepEqual(state.players[role].memories, []);
      }
    };
    checkFresh(first);
    checkFresh(second);
    assert.equal((await action(b, { type: 'reset', createdAt })).ok, false);
    checkFresh(f.server.birthdayWorld.state);
    assert.deepEqual(f.server.birthdayStore.history(), chat);
    assert.deepEqual(f.server.world.state, anniversary);
    await f.restart();
    const restoredA = await pair.reconnectA();
    const restoredB = await pair.reconnectB();
    checkFresh(f.server.birthdayWorld.state);
    assert.deepEqual(f.server.birthdayStore.history(), chat);
    assert.deepEqual(f.server.world.state.players, anniversary.players);
    assert.equal(f.server.world.state.createdAt, anniversary.createdAt);
    const left = next<WorldState>(restoredB, 'world', state => !state.players.Sanath.online);
    restoredA.disconnect();
    await left;
    const original = await f.connect((await f.login('Sanath')).cookie, 'anniversary');
    assert.equal((await action(original, { type: 'reset', createdAt: anniversary.createdAt })).ok, false);
  } finally { await f.cleanup(); }
});
