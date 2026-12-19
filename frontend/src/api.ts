const BASE = import.meta.env.VITE_API_URL || "http://localhost:3000";

// Credentials and the ledger must keep the same identity when another tab signs in.
function storedSession():{token:string;username:string;learningKey?:string} {
  try {
    const saved=JSON.parse(localStorage.getItem('st-session') || 'null');
    if(typeof saved?.token==='string' && typeof saved?.username==='string') return saved;
  } catch { /* Fall back to credentials saved before atomic sessions were introduced. */ }
  return {token:localStorage.getItem('st-token') || '',username:localStorage.getItem('st-user') || ''};
}
let session=storedSession();
function token() { return session.token; }
function headers(): Record<string,string> {
  const h: Record<string,string> = { "Content-Type": "application/json" };
  const t = token();
  if (t) h["Authorization"] = `Bearer ${t}`;
  return h;
}
export class ApiError extends Error {
  readonly status: number
  readonly retryAt: number

  constructor(message: string, status: number, retryAt = 0) {
    super(message)
    this.status = status
    this.retryAt = retryAt
  }
}

const cooldowns = new Map<string, ApiError>()

function retryTime(value: string | null) {
  const now = Date.now()
  const time = value && /^\d+$/.test(value) ? now + Number(value) * 1000 : Date.parse(value ?? '')
  return Number.isFinite(time) ? Math.max(now + 1000, time) : now + 2000
}

async function req<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const route = path.split('?')[0].replace(/^\/api\/words\/\d+$/, '/api/words/:id')
  const key = `${opts.method ?? 'GET'} ${route}`
  const cooldown = cooldowns.get(key)
  if (cooldown && cooldown.retryAt > Date.now()) throw cooldown
  cooldowns.delete(key)
  const res = await fetch(`${BASE}${path}`, { ...opts, headers: { ...headers(), ...(opts.headers as any||{}) } });
  const data = await res.json().catch(()=>({}));
  if (!res.ok) {
    if (res.status === 429 || res.status === 503 && res.headers.has('Retry-After')) {
      const error = new ApiError(
        res.status === 429 ? 'Too many requests. Wait a moment and try again.' : 'Server is busy. Wait a moment and try again.',
        res.status,
        Math.max(retryTime(res.headers.get('Retry-After')), cooldowns.get(key)?.retryAt ?? 0),
      )
      cooldowns.set(key, error)
      throw error
    }
    throw new ApiError(typeof data?.error === 'string' ? data.error : `HTTP ${res.status}`, res.status)
  }
  return data as T;
}

export type PackMeta = { id: string; locale: string; name: string; count: number; minDifficulty: number | null; maxDifficulty: number | null };
export type PackEntry = { word: string; locale: string; syllables?: string[]; tags?: string[]; difficulty?: number; hint?: string; variants?:string[] };
export type Stats = { total:number; correct:number; accuracy:number; streak:number; best:number; dayStreak:number; bestDayStreak:number; activeDays:number; xp:number; level:number; xpPrev:number; xpNext:number };
export type LeaderEntry = { username:string; xp:number };
export type DayActivity = { date:string; total:number; correct:number };
export type Activity = { days: DayActivity[]; dayStreak:number; bestDayStreak:number; totalActiveDays:number };
export type HourActivity = { hour:number; total:number; correct:number };
export type Session = { token:string; username:string; learningKey:string };

export const api = {
  base: BASE,
 health: () => req<{ok:boolean}>("/health"),
  register: (u:string,p:string)=> req<Session>("/api/auth/register",{method:"POST",body:JSON.stringify({username:u,password:p})}),
  login: (u:string,p:string)=> req<Session>("/api/auth/login",{method:"POST",body:JSON.stringify({username:u,password:p})}),
  logout: ()=> req<{ok:boolean}>("/api/auth/logout",{method:"POST"}),
  me: ()=> req<{id:number,username:string,learningKey:string}>("/api/me"),
   getWords: ()=> req<{id:number,word:string,locale:string,timesSeen:number,timesCorrect:number,misspell?:boolean}[]>("/api/words"),
   addWord: (word:string,locale='en',confirmed=false,misspell=false)=> req<{id:number,word:string}>("/api/words",{method:"POST",body:JSON.stringify({word,locale,confirmed,...(misspell ? {misspell} : {})})}),
   spellingSuggestions: (word:string,locale:string)=> req<{suggestions:string[],correct:boolean}>("/api/spelling/suggestions",{method:"POST",body:JSON.stringify({word,locale})}),
   learning: ()=>req<{learningKey:string,attempts:Attempt[],tests:SavedTest[]}>('/api/learning'),
   syncLearning: (attempts:Attempt[],tests:SavedTest[],learningKey:string)=>req<{ok:boolean}>('/api/learning',{
     method:'POST',
     body:JSON.stringify({
       attempts, learningKey,
       tests:tests.map(({answers,...test})=>({...test,answers:answers?.map(({id})=>({id}))})),
     }),
   }),
  deleteWord: (id:number)=> req<{ok:boolean}>(`/api/words/${id}`,{method:"DELETE"}),
  stats: ()=> req<Stats>("/api/stats"),
  resetStats: ()=> req<{learningKey:string}>("/api/stats",{method:"DELETE"}),
  deleteAccountData: (password:string)=> req<Session>("/api/account/data",{method:"DELETE",body:JSON.stringify({password})}),
  deleteAccount: (password:string)=> req<{ok:boolean}>("/api/account",{method:"DELETE",body:JSON.stringify({password})}),
  leaderboardVisibility: ()=> req<{visible:boolean}>("/api/account/leaderboard"),
  setLeaderboardVisibility: (visible:boolean)=> req<{visible:boolean}>(
    "/api/account/leaderboard", {method:"POST",body:JSON.stringify({visible})}),
  practiceReminder: () => req<{publicKey:string|null,time:string|null,timezone:string|null}>("/api/practice-reminder"),
  saveReminder: (time:string, timezone:string, subscription:PushSubscriptionJSON) => req<{ok:boolean}>(
    "/api/practice-reminder", {method:"POST",body:JSON.stringify({time,timezone,subscription})}),
  deleteReminder: () => req<{ok:boolean}>("/api/practice-reminder",{method:"DELETE"}),
  activity: (days=182, today?:string)=> req<Activity>(`/api/activity?days=${days}${today ? `&today=${encodeURIComponent(today)}` : ''}`),
  activityHourly: (date:string)=> req<{date:string, hourly:HourActivity[]}>(`/api/activity?date=${encodeURIComponent(date)}`),
  leaderboard: (limit=10,days=30,today='')=> req<LeaderEntry[]>(`/api/leaderboard?limit=${limit}&days=${days}&today=${encodeURIComponent(today)}`),
  getPacks: ()=> req<PackMeta[]>("/api/packs"),
  curriculum: ()=>req<Curriculum>('/api/curriculum'),
  getPack: (locale:string, name:string)=> req<PackEntry[]>(`/api/packs/${encodeURIComponent(locale)}/${encodeURIComponent(name)}`),
   setToken(t:string,username='',learningKey=''){
     const previous=session.token,next={token:t,username,learningKey};
     if(t || storedSession().token===previous) localStorage.setItem('st-session',JSON.stringify(next));
     session=next;
     if(t) {localStorage.setItem('st-token',t);localStorage.setItem('st-user',username)}
     else if(localStorage.getItem('st-token')===previous) {localStorage.removeItem('st-token');localStorage.removeItem('st-user')}
   },
   getToken: token,
   getUsername: ()=>session.username,
   getLearningKey: ()=>session.learningKey || '',
};

export function isLoggedIn() { return !!token(); }
import type { Attempt, SavedTest, Curriculum } from './learning'
