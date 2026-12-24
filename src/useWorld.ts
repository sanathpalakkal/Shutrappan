import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Action, ActionResult, AuthResult, ChatMessage, Role, Vec3, WorldState } from '../shared/types';
import { readJson, unavailableMessage } from './api';

export function useWorld(birthday = true) {
  const [requiresCode, setRequiresCode] = useState(false);
  const [returning, setReturning] = useState<Role | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/session', { signal: controller.signal }).then(response => readJson<AuthResult>(response)).then(data => {
      if (!data) return;
      setRequiresCode(!!data.requiresCode);
      if(data.ok && data.role) setReturning(data.role);
    }).catch(()=>{}); // Login can request a code even if this check fails.
    return () => controller.abort();
  }, []);
  const [role, setRole] = useState<Role | null>(null);
  const [world, setWorld] = useState<WorldState | null>(null);
  const [connection, setConnection] = useState<'idle' | 'connecting' | 'online' | 'reconnecting' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [socket, setSocket] = useState<Socket | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const offset = useRef(0);
  const [notice, setNotice] = useState('');
  const attach = useCallback((as: Role) => {
    socketRef.current?.disconnect();
    setRole(as); setError(null); setConnection('connecting');
    const next = io({ auth: { mode: birthday ? 'birthday' : 'anniversary' }, autoConnect: false, transports: ['websocket'], reconnection: true, reconnectionDelay: 800, reconnectionDelayMax: 4000 });
    socketRef.current = next; setSocket(next);
    next.on('connect', () => { setConnection('online'); setError(null); });
    next.on('world', (state: WorldState) => { offset.current = state.serverNow - Date.now(); setWorld(state); });
    next.on('history', (history: ChatMessage[]) => setMessages(history));
    next.on('chat', (message: ChatMessage) => setMessages(old => [...old.filter(m => m.id !== message.id), message].slice(-80)));
    next.on('notice', (message: string) => setNotice(message));
    next.on('disconnect', (reason: string) => { setConnection(reason === 'io server disconnect' ? 'error' : 'reconnecting'); if (reason === 'io server disconnect') setError('This character’s connection has closed. Choose your character to reconnect.'); });
    next.on('connect_error', (err: Error) => { setError(err.message || 'The garden is temporarily unreachable.'); setConnection(next.active ? 'reconnecting' : 'error'); });
    next.connect();
  }, [birthday]);
  useEffect(() => () => { socketRef.current?.disconnect(); }, []);
  const resume = useCallback(async (): Promise<boolean> => {
    try { const response = await fetch('/api/session', { signal: AbortSignal.timeout(8000) }); const result = await readJson<AuthResult>(response); if (result?.ok && result.role) { attach(result.role); return true; } } catch { /* Login form remains available. */ }
    return false;
  }, [attach]);
  const login = useCallback(async (as: Role, code?: string) => {
    setError(null);
    try {
      const response = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: as, code }), signal: AbortSignal.timeout(8000) });
      const result = await readJson<AuthResult>(response);
      if (!result) throw new Error(unavailableMessage(response, 'Could not select this character. Please try again.'));
      if(result.requiresCode) { setRequiresCode(true); setReturning(null); }
      if (!response.ok || !result.ok || !result.role) throw new Error(result.error || 'Could not select this character. Please try again.');
      attach(result.role); return true;
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not enter the garden.'); return false; }
  }, [attach]);
  const logout = useCallback(async () => {
    setReturning(null);
    socketRef.current?.disconnect(); socketRef.current = null; setSocket(null); setRole(null); setWorld(null); setMessages([]); setConnection('idle'); setError(null);
    try { await fetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); } catch { setError('Your connection closed. Reload to check your session.'); }
  }, []);
  const action = useCallback((value: Action) => new Promise<ActionResult>(resolve => {
    if (!socketRef.current?.connected) { const result = { ok: false, error: 'Wait a moment while we reconnect.' }; setNotice(result.error); resolve(result); return; }
    socketRef.current.timeout(5000).emit('action', value, (err: Error | null, result: ActionResult) => {
      const answer = err ? { ok: false, error: 'The connection is taking a moment. Please try again.' } : result;
      if (!answer?.ok) setNotice(answer?.error || 'That moment is not available yet.');
      resolve(answer || { ok: false });
    });
  }), []);
  const move = useCallback((position: Vec3, rotation: number, animation: 'walk' | 'idle') => { if (socketRef.current?.connected) socketRef.current.emit('move', { position, rotation, animation }); }, []);
  const chat = useCallback((text: string) => new Promise<boolean>(resolve => {
    if (!socketRef.current?.connected) { setNotice('Your message will need a connection.'); resolve(false); return; }
    socketRef.current.timeout(5000).emit('chat', text, (err: Error | null, result: ActionResult) => { if (err || !result?.ok) setNotice(result?.error || 'Your message could not be sent.'); resolve(!err && !!result?.ok); });
  }), []);
  return { role, world, connection, error, messages, socket, offset, notice, setNotice, login, resume, logout, action, move, chat, requiresCode, returning };
}
