import express from 'express';
import { createServer, type IncomingMessage, type Server as HttpServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { Socket } from 'socket.io';
import { Server } from 'socket.io';
import type { Role, ActionResult, ChatMessage, GardenMode, PropPose } from '../shared/types.js';
import { parsePropPoses, partnerOf } from '../shared/types.js';
import { createSession, encodeSession, equalSecret, isRole, readSession, requiresCode, roleGrant, sessionCookie } from './auth.js';
import { birthdayContent, birthdayLetter, goodnightNote, seedBirthday } from './birthday.js';
import { fetchMissing } from './cloud.js';
import type { Session } from './auth.js';
import type { ServerConfig } from './config.js';
import { WorldStore } from './store.js';
import { GardenWorld } from './world.js';
import { privateFilePatterns, privateFileRequest } from './private-files.js';

interface ActivePlayer { socket: Socket; session: Session; mode: GardenMode; }
interface Counter { count: number; until: number; }
type Ack = ((result: ActionResult) => void) | undefined;
const answer = (ack: unknown, result: ActionResult) => { if (typeof ack === 'function') (ack as NonNullable<Ack>)(result); };

export async function listenForGarden(http: HttpServer, config: ServerConfig): Promise<number> {
  http.listen(config.port, config.host);
  await once(http, 'listening');
  const address = http.address();
  if (!address || typeof address === 'string') throw new Error('The garden could not start.');
  return address.port;
}

export async function createAnniversaryServer(config: ServerConfig, http = createServer(), app = express()) {
  app.disable('x-powered-by');
  // Apply before either Vite or static serving; private data may live outside .data.
  app.use((request, response, next) => {
    if (privateFileRequest(request.url, config.dataDir)) { response.status(404).end(); return; }
    next();
  });
  http.on('request', app);
  const store = new WorldStore(config.dataDir);
  // With a bucket, missing files come from there. Sample or inline copies would hide them.
  if (!config.cloud) seedBirthday(config.dataDir);
  const world = new GardenWorld(store);
  const birthdayStore = new WorldStore(config.dataDir, 'birthday');
  const birthdayWorld = new GardenWorld(birthdayStore, 'birthday');
  const gardens = { anniversary: { world, store }, birthday: { world: birthdayWorld, store: birthdayStore } };
  const active = new Map<Role, ActivePlayer>();
  const loginLimits = new Map<string, Counter>();
  const allowedOrigin = (request: IncomingMessage): boolean => {
    const origin = request.headers.origin;
    if (!origin) return true;
    try {
      const forwarded = (name: string) => request.headers[name]?.toString().split(',')[0].trim();
      const protocol = forwarded('x-forwarded-proto') || 'http';
      const host = forwarded('x-forwarded-host') || request.headers.host;
      const expected = config.publicUrl ? new URL(config.publicUrl).origin : `${protocol}://${host}`;
      return new URL(origin).origin === expected;
    } catch { return false; }
  };
  const io = new Server(http, {
    maxHttpBufferSize: 16 * 1024,
    pingInterval: 10000,
    pingTimeout: 20000,
    serveClient: false,
    allowRequest: (request, callback) => callback(null, allowedOrigin(request)),
  });
  app.use((_request, response, next) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
    next();
  });
  app.use('/api', (_request, response, next) => { response.setHeader('Cache-Control', 'no-store'); next(); });
  app.use(express.json({ limit: '4kb' }));
  app.use('/api', (request, response, next) => {
    if (request.method !== 'GET' && !allowedOrigin(request)) {
      response.status(403).json({ ok: false, error: 'This request came from another website.' }); return;
    }
    next();
  });
  const verifiedSession = (request: IncomingMessage): Session | null => {
    const session = readSession(request.headers, config.sessionSecret);
    if (!session) return null;
    // Serverless instances keep their database in /tmp, so a signed session from
    // another (or a recycled) instance is trusted on its signature alone.
    if (!config.serverless && !store.sessionActive(session)) return null;
    if (requiresCode(request, config) && (!session.grant || session.grant !== roleGrant(session.role, config))) return null;
    return session;
  };
  app.get('/api/health', (_request, response) => response.json({ ok: true }));
  app.get('/api/session', (request, response) => {
    const session = verifiedSession(request);
    response.json({ ok: !!session, role: session?.role, requiresCode: requiresCode(request, config) });
  });
  app.post('/api/login', (request, response) => {
    const key = request.socket.remoteAddress ?? 'unknown';
    const now = Date.now();
    for (const [ip, limit] of loginLimits) if (limit.until < now) loginLimits.delete(ip);
    const limit = loginLimits.get(key) ?? { count: 0, until: now + 10 * 60 * 1000 };
    if (limit.count >= 12) { response.status(429).json({ ok: false, error: 'Too many attempts. Try again in a few minutes.' }); return; }
    const { role, code } = request.body ?? {};
    if (!isRole(role)) {
      limit.count++; loginLimits.set(key, limit);
      response.status(400).json({ ok: false, error: 'Choose Sanath or Shutrappan to enter the garden.' }); return;
    }
    const previous = verifiedSession(request);
    const remote = requiresCode(request, config);
    const grant = roleGrant(role, config);
    if (remote && previous?.role !== role) {
      if (!grant) {
        response.status(403).json({ ok: false, requiresCode: true, error: 'Remote entry needs a separate private access code for each character on the server.' }); return;
      }
      if (typeof code !== 'string' || !equalSecret(code, config.accessCodes![role]!)) {
        limit.count++; loginLimits.set(key, limit);
        response.status(403).json({ ok: false, requiresCode: true, error: 'Enter the private code for this character.' }); return;
      }
    }
    loginLimits.delete(key);
    const occupied = active.get(role);
    if (occupied && occupied.session.sid !== previous?.sid) {
      response.status(409).json({ ok: false, error: `${role} is already here on another device. Choose the other character.` }); return;
    }
    const session = createSession(role, previous);
    if (remote) session.grant = grant;
    if (previous && previous.role !== role) {
      store.revokeSession(previous.sid);
      const old = active.get(previous.role);
      if (old?.session.sid === previous.sid) old.socket.disconnect(true);
    }
    store.registerSession(session);
    response.setHeader('Set-Cookie', sessionCookie(encodeSession(session, config.sessionSecret), config.secureCookies));
    response.json({ ok: true, role });
  });
  app.post('/api/logout', (request, response) => {
    const session = verifiedSession(request);
    if (session) {
      store.revokeSession(session.sid);
      const current = active.get(session.role);
      if (current?.session.sid === session.sid) current.socket.disconnect(true);
    }
    response.setHeader('Set-Cookie', sessionCookie('', config.secureCookies, true));
    response.json({ ok: true });
  });
  app.get('/api/ice', (request, response) => {
    if (!verifiedSession(request)) { response.status(401).json({ ok: false, error: 'Choose your character first.' }); return; }
    const stun = { urls: 'stun:stun.l.google.com:19302' };
    response.json({ iceServers: config.turn ? [stun, config.turn] : [stun] });
  });
  app.get('/api/birthday', async (request, response) => {
    if (!verifiedSession(request)) { response.status(401).json({ ok: false, error: 'Choose your character first.' }); return; }
    await fetchMissing(config.cloud, config.dataDir, 'birthday.json');
    try { response.json(await birthdayContent(config.dataDir)); }
    catch { response.status(422).json({ ok: false, error: 'Please check birthday.json for 23 reasons, six garden notes and the gift and photo settings.' }); }
  });
  app.get('/api/birthday/goodnight', async (request, response) => {
    if (!verifiedSession(request)) { response.status(401).json({ ok: false, error: 'Choose your character first.' }); return; }
    await fetchMissing(config.cloud, config.dataDir, 'goodnight.json');
    try {
      const night = await goodnightNote(config.dataDir);
      // Without the song itself, the garden plays its own lullaby.
      if (night.music) await fetchMissing(config.cloud, config.dataDir, 'photos/' + night.music);
      if (!existsSync(resolve(config.dataDir, 'photos', night.music))) night.music = '';
      response.json(night);
    }
    catch { response.status(422).json({ ok: false, error: 'Please check goodnight.json for a list of notes and the song file name.' }); }
  });
  app.get(['/api/letter', '/api/birthday/letter'], async (request, response) => {
    const session = verifiedSession(request);
    if (!session) { response.status(401).json({ ok: false, error: 'Choose your character first.' }); return; }
    if (session.role !== 'Shutrappan') { response.status(403).json({ ok: false, error: 'This letter is for Shutrappan.' }); return; }
    if (request.path.toLowerCase().startsWith('/api/birthday/')) {
      await fetchMissing(config.cloud, config.dataDir, 'birthday-letter.json');
      try { response.json(await birthdayLetter(config.dataDir)); }
      catch { response.status(422).json({ ok: false, error: 'Please check the format of birthday-letter.json.' }); }
      return;
    }
    const placeholder = { salutation: 'My Shutrappan,', paragraphs: ['Some things deserve their own words.', 'Your personal letter will be waiting here.'], signature: 'With love, Sanath', ready: false };
    await fetchMissing(config.cloud, config.dataDir, 'letter.json');
    try {
      const raw = await readFile(resolve(config.dataDir, 'letter.json'), 'utf8');
      if (raw.length > 50000) { response.status(422).json({ ok: false, error: 'The letter is too long to open.' }); return; }
      const content = JSON.parse(raw) as Record<string, unknown>;
      if (typeof content.salutation !== 'string' || typeof content.signature !== 'string' || !Array.isArray(content.paragraphs) || !content.paragraphs.every(line => typeof line === 'string')) {
        response.status(422).json({ ok: false, error: 'The letter needs a salutation, paragraphs, and signature.' }); return;
      }
      response.json({ salutation: content.salutation, paragraphs: content.paragraphs, signature: content.signature, ready: content.ready === true });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') { response.json(placeholder); return; }
      response.status(422).json({ ok: false, error: 'The letter could not be opened. Please check its saved format.' });
    }
  });
  app.use('/api/photos', async (request, response, next) => {
    if (!verifiedSession(request)) { response.status(401).json({ ok: false, error: 'Choose your character to see this memory.' }); return; }
    response.setHeader('Content-Security-Policy', "default-src 'none'; media-src 'self'; img-src 'self'; sandbox");
    let name = '';
    try { name = decodeURIComponent(request.path.slice(1)); } catch { /* The static handler rejects it. */ }
    // The same plain filenames that birthday.json accepts.
    if (name && !/^[.]|[\\/:?\x00-\x1f]/.test(name)) await fetchMissing(config.cloud, config.dataDir, 'photos/' + name);
    next();
  }, express.static(resolve(config.dataDir, 'photos'), { cacheControl: false, dotfiles: 'deny', index: false, fallthrough: false, redirect: false }));
  // Loose props (gifts, balloons) are simulated in each browser; the last
  // player to touch one shares its pose. Kept in memory only.
  const propPoses: Record<GardenMode, Map<number, PropPose>> = { birthday: new Map(), anniversary: new Map() };
  const broadcast = (mode: GardenMode) => io.to(mode).emit('world', gardens[mode].world.snapshot());
  io.use((socket, next) => {
    try {
      const session = verifiedSession(socket.request);
      if (!session) { next(new Error('Choose your character to enter the garden.')); return; }
      const current = active.get(session.role);
      if (current && current.session.sid !== session.sid) { next(new Error(`${session.role} is already here on another device.`)); return; }
      socket.data.session = session;
      next();
    } catch { next(new Error('The garden is temporarily unavailable. Please try again.')); }
  });
  io.on('connection', socket => {
    const session = socket.data.session as Session;
    const mode: GardenMode = socket.handshake.auth?.mode === 'birthday' ? 'birthday' : 'anniversary';
    const { world, store } = gardens[mode];
    const role = session.role;
    const current = active.get(role);
    if (current && current.session.sid !== session.sid) { socket.emit('notice', `${role} is already here.`); socket.disconnect(true); return; }
    let history: ChatMessage[];
    try {
      history = store.history();
      world.connect(role);
    } catch {
      socket.emit('notice', 'Your saved garden is temporarily unavailable. Please reconnect in a moment.');
      socket.disconnect(true); return;
    }
    // Switching modes must take the player out of the previous garden.
    // Reconnecting to the same garden should preserve an ongoing interaction.
    if (current && current.mode !== mode) current.socket.disconnect(true);
    active.set(role, { socket, session, mode });
    socket.join(mode);
    // Replace only the same signed-in session. A stale socket must never mark its replacement offline.
    if (current && current.mode === mode && current.socket.id !== socket.id) current.socket.disconnect(true);
    socket.emit('history', history);
    if (propPoses[mode].size) socket.emit('props', [...propPoses[mode].values()]);
    broadcast(mode);
    const partner = () => {
      const peer = active.get(partnerOf(role));
      return peer?.mode === mode ? peer.socket : undefined;
    };
    const limits = new Map<string, Counter>();
    const withinLimit = (kind: string, max: number, milliseconds = 1000): boolean => {
      const now = Date.now();
      const previous = limits.get(kind);
      const limit = previous && previous.until > now ? previous : { count: 0, until: now + milliseconds };
      limit.count++; limits.set(kind, limit);
      return limit.count <= max;
    };
    const isCurrent = () => active.get(role)?.socket.id === socket.id && session.exp > Date.now();
    const safely = (operation: () => ActionResult, ack?: unknown, immediate = false) => {
      if (!isCurrent()) { answer(ack, { ok: false, error: 'Please reconnect.' }); return; }
      try {
        const result = operation();
        answer(ack, result);
        if (result.ok && immediate) broadcast(mode);
      } catch (error) {
        console.error('Garden operation could not be saved.', error instanceof Error ? error.message : 'Unknown storage error');
        socket.emit('notice', 'Your garden could not be saved just now. Please reconnect before continuing.');
        answer(ack, { ok: false, error: 'Saving is temporarily unavailable. Please reconnect.' });
      }
    };
    socket.on('move', (input: unknown, ack?: unknown) => {
      if (!withinLimit('move', 45)) return;
      safely(() => world.move(role, input), ack);
    });
    socket.on('action', (input: unknown, ack?: unknown) => {
      if (!withinLimit('action', 12)) { answer(ack, { ok: false, error: 'Take a little moment before trying again.' }); return; }
      safely(() => world.action(role, input), ack, true);
    });
    socket.on('chat', (input: unknown, ack?: unknown) => {
      if (!isCurrent()) return;
      if (!withinLimit('chat', 6, 10000)) { answer(ack, { ok: false, error: 'Please wait a moment before sending another message.' }); return; }
      if (typeof input !== 'string' || input.length > 600 || !input.trim()) { answer(ack, { ok: false, error: 'Write a message of 1–600 characters.' }); return; }
      const text = input.trim().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
      if (!text) { answer(ack, { ok: false, error: 'Please write a message.' }); return; }
      try {
        const message: ChatMessage = { id: randomUUID(), from: role, text, at: Date.now() };
        store.addChat(message); io.to(mode).emit('chat', message); answer(ack, { ok: true });
      } catch { answer(ack, { ok: false, error: 'Your message could not be saved. Please try again.' }); }
    });
    socket.on('signal', (input: unknown) => {
      if (!isCurrent() || !withinLimit('signal', 60) || !input || typeof input !== 'object') return;
      const value = input as Record<string, unknown>;
      if (JSON.stringify(value).length > 12000) return;
      let signal: Record<string, unknown> | null = null;
      if (value.type === 'voice-ready' || value.type === 'voice-off') signal = { type: value.type };
      else if (value.description && typeof value.description === 'object') {
        const desc = value.description as Record<string, unknown>;
        if (['offer', 'answer', 'rollback'].includes(String(desc.type)) && (desc.sdp === undefined || typeof desc.sdp === 'string')) signal = { description: { type: desc.type, sdp: desc.sdp } };
      } else if (value.candidate && typeof value.candidate === 'object') {
        const candidate = value.candidate as Record<string, unknown>;
        if (typeof candidate.candidate === 'string' && (candidate.sdpMid === null || candidate.sdpMid === undefined || typeof candidate.sdpMid === 'string') && (candidate.sdpMLineIndex === null || candidate.sdpMLineIndex === undefined || Number.isInteger(candidate.sdpMLineIndex))) signal = { candidate: { candidate: candidate.candidate, sdpMid: candidate.sdpMid, sdpMLineIndex: candidate.sdpMLineIndex, usernameFragment: candidate.usernameFragment } };
      }
      if (signal) partner()?.emit('signal', signal);
    });
    socket.on('props', (input: unknown) => {
      if (!isCurrent() || !withinLimit('props', 30)) return;
      const poses = parsePropPoses(input);
      if (!poses?.length) return;
      for (const pose of poses) propPoses[mode].set(pose.id, pose);
      partner()?.emit('props', poses);
    });
    socket.on('disconnect', () => {
      if (active.get(role)?.socket.id !== socket.id) return;
      active.delete(role);
      try { world.disconnect(role); }
      catch { io.to(mode).emit('notice', 'Your garden could not be saved just now. Please wait before continuing.'); }
      partner()?.emit('signal', { type: 'voice-off' });
      broadcast(mode);
    });
  });
  const timer = setInterval(() => {
    try {
      for (const current of active.values()) if (current.session.exp < Date.now()) current.socket.disconnect(true);
      for (const mode of ['anniversary', 'birthday'] as const) {
        gardens[mode].world.tick();
        if (io.sockets.adapter.rooms.has(mode)) broadcast(mode);
      }
    } catch (error) { console.error('Garden autosave failed.', error instanceof Error ? error.message : 'Unknown storage error'); }
  }, 50);
  timer.unref();
  app.use('/api', (_request, response) => response.status(404).json({ ok: false, error: 'Not found.' }));
  let vite: import('vite').ViteDevServer | undefined;
  if (config.dev) {
    const { createServer: createViteServer } = await import('vite');
    // The integration fixture loads real modules, but doesn't edit them. Avoid
    // leaving Windows file watchers open while the test runner shuts down.
    const testing = !!process.env.NODE_TEST_CONTEXT;
    vite = await createViteServer({
      server: {
        middlewareMode: true,
        watch: testing ? null : { ignored: ['**/.data/**', '**/.pnpm-store/**', '**/tmp/**'] },
        hmr: testing ? false : { server: http },
        fs: { strict: true, allow: [resolve('.')], deny: privateFilePatterns(config.dataDir) },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Keep this path literal. Vercel reads it to decide which files to bundle.
    const webRoot = resolve('public');
    const indexFile = resolve(webRoot, 'index.html');
    // Vercel gives every deployed file the same date, so date and size based ETags
    // match across releases. A returning browser would keep an old page whose
    // scripts no longer exist and show a blank screen. Always send the page in full.
    const sendPage: express.RequestHandler = async (_request, response, next) => {
      // On Vercel the function bundle may not include index.html; there the
      // rewrite in vercel.json handles the SPA route instead.
      if (!existsSync(indexFile)) { next(); return; }
      // sendFile and send would add an ETag and could answer 304, so write it directly.
      const page = await readFile(indexFile);
      response.setHeader('Cache-Control', 'no-store');
      response.type('html').end(page);
    };
    app.get(['/', '/index.html'], sendPage);
    app.use(express.static(webRoot, {
      index: false,
      // Built file names contain a content hash, so they never change.
      setHeaders: (response, path) => { if (/[\\/]assets[\\/]/.test(path)) response.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); },
    }));
    // A missing script is a 404, never the page.
    app.use('/assets', (_request, response) => { response.status(404).end(); });
    app.get('/{*path}', sendPage);
  }
  app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
    const status = error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' ? error.status : 500;
    response.status(status).json({ ok: false, error: status === 413 ? 'That request is too large.' : 'The garden could not complete that request.' });
  });
  let closed = false;
  return {
    app, http, io, world, store, birthdayWorld, birthdayStore,
    listen: () => listenForGarden(http, config),
    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      await new Promise<void>(resolveClose => io.close(() => resolveClose()));
      await vite?.close();
      world.flush(); store.close();
      birthdayWorld.flush(); birthdayStore.close();
    },
  };
}
