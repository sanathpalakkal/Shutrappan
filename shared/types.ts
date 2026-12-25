export const ROLES = ['Sanath', 'Shutrappan'] as const;
export type Role = typeof ROLES[number];
export type Vec3 = [number, number, number];
export type GardenMode = 'birthday' | 'anniversary';
export type PairAction = 'hug' | 'hold' | 'dance';
export type Animation = 'idle' | 'walk' | 'wave' | 'sit' | 'eat' | 'rest' | PairAction | 'cut' | 'feed';
export interface Player { role: Role; position: Vec3; rotation: number; animation: Animation; online: boolean; memories: number[]; }
export interface Ceremony { phase: 'waiting' | 'lit' | 'blown' | 'countdown' | 'cut' | 'complete'; ready: Role[]; litAt?: number | null; startAt: number | null; }
export interface Interaction { kind: PairAction | 'feed'; from: Role; startAt: number; endAt: number | null; }
export interface Invitation { kind: PairAction; from: Role; expiresAt: number; }
export interface ChatMessage { id: string; from: Role; text: string; at: number; }
export interface WorldState {
  players: Record<Role, Player>; ceremony: Ceremony; interaction: Interaction | null;
  invitation: Invitation | null; fed: Role[]; surpriseAt: number | null; photoAt?: number | null; popped?: number[]; unwrapped?: number[]; lunch?: Partial<Record<Role, number>>; goodnight?: Partial<Record<Role, number>>; songAt?: number | null; createdAt: number; resetAt?: number; serverNow: number;
}
export type Action = { type: 'ready' | 'wave' | 'sit' | 'eat' | 'rest' | 'goodnight' | 'stand' | 'release' | 'feed' | 'surprise' | 'light' | 'blow' | 'photo' | 'balloons' }
  | { type: 'request'; kind: PairAction }
  | { type: 'respond'; accept: boolean }
  | { type: 'reset'; createdAt: number }
  | { type: 'memory' | 'pop' | 'unwrap'; index: number };
export interface ActionResult { ok: boolean; error?: string; }
export interface AuthResult { ok: boolean; role?: Role; error?: string; requiresCode?: boolean; }
export type Quality = 'low' | 'medium' | 'high';
export const CAKE: Vec3 = [0, 0, 0];
export const BENCH: Vec3 = [0, 0, -12];
export const LETTER: Vec3 = [6, 0, 0];
export const MEMORY_POINTS: Vec3[] = [[-7,0,4],[-9,0,0],[-8,0,-4],[-6,0,-7],[-3,0,-10],[3,0,-10]];
export const SPAWNS: Record<Role, Vec3> = { Sanath: [-1.6,0,7], Shutrappan: [1.6,0,7] };
export const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0]-b[0], a[2]-b[2]);
export function partnerOf(role: Role): Role { return role === 'Sanath' ? 'Shutrappan' : 'Sanath'; }
// A loose prop's resting or moving pose, shared so both gardens agree.
export interface PropPose { id: number; p: [number, number, number]; q: [number, number, number, number]; }
export const PROP_LIMIT = 32;
export function parsePropPoses(input: unknown): PropPose[] | null {
  if (!Array.isArray(input) || input.length > PROP_LIMIT) return null;
  const poses: PropPose[] = [];
  for (const value of input) {
    if (!value || typeof value !== 'object') return null;
    const { id, p, q } = value as Record<string, unknown>;
    if (!Number.isInteger(id) || (id as number) < 0 || (id as number) >= PROP_LIMIT) return null;
    if (!Array.isArray(p) || p.length !== 3 || !Array.isArray(q) || q.length !== 4) return null;
    if (![...p, ...q].every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 60)) return null;
    poses.push({ id: id as number, p: p as PropPose['p'], q: q as PropPose['q'] });
  }
  return poses;
}
