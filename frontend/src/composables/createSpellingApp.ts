import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { api, ApiError, isLoggedIn, type PackMeta, type PackEntry, type Stats, type Session } from '../api'
import { xpProgress } from '../xp'
import { normalize, wordKey, spellingKey, isCorrect, eligible, mergeAttempts, reviews, patterns, align, buildLesson, queueLessonRetry, validAnswer, learningBatch, spellingLesson, type LearningStore, type Attempt, type LearningWord, type SavedTest, type Curriculum } from '../learning'
import { useI18n } from '../i18n'
import { localDay, shuffled } from '../utils'
import { useTheme } from './useTheme'
import { useAudio } from './useAudio'
import { useSelfTest, LS_TEST_RESULTS } from './useSelfTest'
import { useStatistics, type DayStat, type WordMeta } from './useStatistics'
import { emptyLearning, readLearning, mergeLearning, guestProgress, learningLock, saveLearning } from '../learningStorage'

const DEFAULT_WORDS = ['because','beautiful','friend','necessary','accommodate','rhythm','definitely','separate','occasion','embarrass']
const LS_WORDS = 'st-words'
const LS_PACK = 'st-pack'
const LS_CONTENT_LOCALE = 'st-content-locale'
const LS_STATS = 'st-stats'
const LS_DAYS = 'st-days'
const LS_HOURS = 'st-hours'
const LS_WSTATS = 'st-wstats'
const LS_XP = 'st-xp'
const LS_DRILL = 'st-drill'
const LS_FIRST_LESSON = 'st-first-lesson'
const FIRST_LESSON_IDS = ['apostrophe_dont_01', 'apostrophe_were_01', 'apostrophe_doesnt_01']

type WStat = { seen:number, correct:number }
type LessonItem = LearningWord & {retry?:boolean; studied?:boolean}
type Lesson = {kind:'daily'|'weak'|'spelling';first?:boolean;items:LessonItem[];position:number;session:string;complete:boolean;focus:string;teaching:boolean;taught:string[]}
function migrateStats(raw: any): Stats {
  return { total:0, correct:0, streak:0, best:0, dayStreak:0, bestDayStreak:0, activeDays:0, xp:0, level:0, xpPrev:0, xpNext:100, ...raw }
}

// Created once by App: page changes must not reset practice, tests, or in-flight account sync.
export function createSpellingApp() {
  const i18n = useI18n()
  const { locale, t, langName } = i18n
  const appearance = useTheme()
  function resetAll(){ appearance.resetTheme(); locale.value='en' }

  const words = ref<string[]>(JSON.parse(localStorage.getItem(LS_WORDS) || 'null') ?? [...DEFAULT_WORDS])
  const stats = ref<Stats>(migrateStats(JSON.parse(localStorage.getItem(LS_STATS) || 'null')))
  const guestXp = ref(Number(localStorage.getItem(LS_XP) || '0') || 0)
  const currentXp = computed(() => mode.value === 'auth' ? (stats.value.xp ?? 0) : guestXp.value)
  const levelInfo = computed(() => xpProgress(currentXp.value))
  const xpPct = computed(() => {
    const { prev, next } = levelInfo.value
    return next > prev ? Math.min(100, Math.round((currentXp.value - prev) / (next - prev) * 100)) : 100
  })

  const dayStats = ref<Record<string,DayStat>>(JSON.parse(localStorage.getItem(LS_DAYS) || 'null') ?? {})
  const hourStats = ref<Record<string, number[]>>(JSON.parse(localStorage.getItem(LS_HOURS) || 'null') ?? {})
  const wstats = ref<Record<string,WStat>>(JSON.parse(localStorage.getItem(LS_WSTATS) || 'null') ?? {})
  function ensureWStats(list:string[]){
    for(const w of list) if(!wstats.value[w]) wstats.value[w] = { seen:0, correct:0 }
  }
  ensureWStats(words.value)

  const backendWords = ref<Awaited<ReturnType<typeof api.getWords>>>([])
  const mode = ref<'guest'|'auth'>(isLoggedIn() ? 'auth' : 'guest')
  const authUser = ref<string>(api.getUsername())
  const learningKey = ref(api.getLearningKey())
  const authForm = ref({ username: '', password: '', error: '' })
  const authLoading = ref(false)
  const view = ref<'practice'|'words'|'test'|'stats'|'settings'>('practice')

  const guestLanguages = ref<Record<string,string>>(JSON.parse(localStorage.getItem('st-word-languages') || '{}'))
  const guestExtraWords = ref<LearningWord[]>(JSON.parse(localStorage.getItem('st-extra-words') || '[]'))
  watch(guestLanguages,v=>localStorage.setItem('st-word-languages',JSON.stringify(v)),{deep:true})
  watch(guestExtraWords,v=>localStorage.setItem('st-extra-words',JSON.stringify(v)),{deep:true})
  const savedWords = computed<LearningWord[]>(() => {
    if (mode.value==='auth') return backendWords.value
    const extras = new Set(guestExtraWords.value.map(wordKey))
    const defaults = words.value.map(word=>({word,locale:guestLanguages.value[word]??'en'}))
    return [...defaults.filter(w=>!extras.has(wordKey(w))), ...guestExtraWords.value]
  })
  const misspells = computed(() => savedWords.value.filter(w=>w.misspell))
  const personalSpellingWords = computed(()=>savedWords.value.filter(w=>w.misspell || w.locale!=='en' || !DEFAULT_WORDS.includes(normalize(w.word))))
  const activeWords = ref<LearningWord[]|null>(JSON.parse(localStorage.getItem('st-active-words') || 'null'))
  const savedDrill=localStorage.getItem(LS_DRILL)
  const drill = ref<'spell'|'grammar'|'correct'|'seq'|'rand'|'weak'|'repeat'|'misspells'>((savedDrill as any) || 'spell')
  const contentLocale = ref(drill.value==='correct' || drill.value==='grammar' ? 'en' : localStorage.getItem(LS_CONTENT_LOCALE) || 'en')
  const spellingLocale = ref(localStorage.getItem('st-spelling-locale') || 'en')
  watch(spellingLocale,v=>localStorage.setItem('st-spelling-locale',v))
  const curriculum = ref<Curriculum>({skills:[],exercises:[]})
  try {
    const cached=JSON.parse(localStorage.getItem('st-curriculum') || 'null')
    if(Array.isArray(cached?.skills) && Array.isArray(cached?.exercises)) curriculum.value=cached
  } catch { /* Public practice content can be downloaded again. */ }
  const curriculumLoading=ref(false), curriculumError=ref('')
  const lesson=ref<Lesson|null>(null)
  const studying=ref(false)
  const firstLessonItems=computed(()=>FIRST_LESSON_IDS
    .map(id=>curriculum.value.exercises.find(item=>item.exerciseId===id))
    .filter(item=>item!==undefined))
  const firstLessonCount=FIRST_LESSON_IDS.length
  const firstLessonReady=computed(()=>firstLessonItems.value.length===firstLessonCount)
  watch(activeWords,v=>localStorage.setItem('st-active-words',JSON.stringify(v)),{deep:true})
  const practiceWords = computed(() => {
    if (lesson.value) return [lesson.value.items[lesson.value.position] ?? lesson.value.items.at(-1)!]
    if (drill.value==='spell') return []
    if (drill.value==='grammar') return curriculum.value.exercises.filter(e=>e.skill!=='common_spelling')
    if (drill.value==='correct') return curriculum.value.exercises
    if (drill.value==='misspells') return misspells.value
    return activeWords.value ?? savedWords.value
  })
  const displayWords = computed(() => practiceWords.value.map(w=>w.word))
  const idx = ref(0)
  const input = ref('')
  const feedback = ref<'idle'|'correct'|'wrong'>('idle')
  const newWord = ref('')
  const showList = ref(false)
  const wordError = ref('')
  const wordMessage = ref('')
  const wordSaving = ref(false)

  // Word packs are served by the backend, never hardcoded.
  const packs = ref<PackMeta[]>([])
  const packsLoading = ref(false)
  const packsError = ref('')
  const packApplying = ref('')
  const packEntries = ref<Record<string, PackEntry[]>>({})
  const activePackId = ref(localStorage.getItem(LS_PACK) || '')
  watch(contentLocale, v => localStorage.setItem(LS_CONTENT_LOCALE, v))
  watch(activePackId, v => localStorage.setItem(LS_PACK, v))
  function diffLabel(p: PackMeta): string {
    if (p.minDifficulty == null || p.maxDifficulty == null) return '—'
    return p.minDifficulty === p.maxDifficulty ? `★ ${p.minDifficulty}` : `★ ${p.minDifficulty}–${p.maxDifficulty}`
  }
  async function loadCurriculum() {
    curriculumLoading.value=true;curriculumError.value=''
    try {
      const content=await api.curriculum()
      if(!Array.isArray(content.skills) || !Array.isArray(content.exercises)) throw new Error('invalid curriculum')
      curriculum.value=content
      try { localStorage.setItem('st-curriculum',JSON.stringify(content)) } catch { /* Practice remains available in this session. */ }
    } catch { if(!curriculum.value.exercises.length) curriculumError.value=t('curriculumFailed') }
    finally { curriculumLoading.value=false }
  }
  async function loadPacks() {
    packsLoading.value = true; packsError.value = ''
    try { packs.value = await api.getPacks() }
    catch { packsError.value = t('packsLoadFail') }
    finally { packsLoading.value = false }
    // ponytail: one fetch per pack, cached for stats grouping + hints
    for (const p of packs.value) {
      try {
        const entries: PackEntry[] = await api.getPack(p.locale, p.name)
        packEntries.value[p.id] = entries
        for (const e of entries) {
          const k = wordKey(e)
          if (!wordMeta.value[k]) wordMeta.value[k] = { locale: e.locale, difficulty: e.difficulty ?? null, hint: e.hint, tags: e.tags }
        }
      } catch {}
    }
  }
  async function usePack(p: PackMeta) {
    packApplying.value = p.id
    try {
      const entries = packEntries.value[p.id] ?? await api.getPack(p.locale, p.name)
      const list = entries.map(e => e.word)
      if (!list.length) return
      dismissFirstLessonOffer()
      contentLocale.value = p.locale
      if (['correct','grammar','spell','misspells'].includes(drill.value)) drill.value='rand'
      await nextTick()
      activePackId.value = p.id
      lesson.value=null; reviewQueue.value=[]
      sessionId.value=crypto.randomUUID()
      activeWords.value = entries
      covered.value=false; retrying.value=false
      idx.value = Math.floor(Math.random() * list.length); input.value = ''; feedback.value = 'idle'; hintShown.value = false
      speak(true)
    } finally { packApplying.value = '' }
  }

  watch(words, v => { if(mode.value==='guest'){ localStorage.setItem(LS_WORDS, JSON.stringify(v)); ensureWStats(v) } }, { deep:true })
  const current = computed(() => displayWords.value[idx.value] ?? '')
  const currentWord = computed<LearningWord>(()=>practiceWords.value[idx.value] ?? {word:'',locale:contentLocale.value})
  const accuracy = computed(() => stats.value.total ? Math.round(stats.value.correct / stats.value.total * 100) : 0)
  const speech = useAudio(current, currentWord)
  const { speak, stopSpeech, speechError } = speech
  watch([view, current, () => currentWord.value.locale], stopSpeech, { flush: 'sync' })

  function getWStat(word:string,lang=contentLocale.value): WStat {
    if(mode.value==='auth'){
      const b = backendWords.value.find(x=>x.word===word && x.locale===lang)
      if(b) return { seen:b.timesSeen, correct:b.timesCorrect }
      const local=attempts.value.filter(a=>a.locale===lang && normalize(a.word)===normalize(word) && eligible(a) && a.exercise!=='test')
      return {seen:local.length,correct:local.filter(a=>a.correct).length}
    }
    return wstats.value[`${lang}:${normalize(word)}`] ?? (lang==='en' ? wstats.value[word] : null) ?? { seen:0, correct:0 }
  }
  const wordMeta = ref<Record<string, WordMeta>>({})
  const hintShown = ref(false)
  const retrying = ref(false)
  const covered = ref(false)
  const submitted = ref('')
  const currentMeta = computed(() => wordMeta.value[wordKey(currentWord.value)])
  const currentExercise = computed(()=>curriculum.value.exercises.find(e=>e.exerciseId===currentWord.value.exerciseId))
  const currentRecall = computed(()=>curriculum.value.recall?.find(e=>e.exerciseId===currentWord.value.exerciseId))
  const recallStudied = computed(()=>!!lesson.value?.items[lesson.value.position]?.studied)
  const spellingExplanation = computed(()=>currentExercise.value ?? curriculum.value.exercises.find(e=>e.skill==='common_spelling' && spellingKey(e)===spellingKey(currentWord.value)))
  const hintText = computed(() => currentExercise.value?.hint ?? currentMeta.value?.hint ?? '')
  const practiceFocus = computed(() => currentExercise.value ? curriculum.value.skills.find(s=>s.id===currentExercise.value!.skill)?.name ?? '' : currentMeta.value?.tags?.filter(tag=>!['expert','hardest','longest'].includes(tag)).map(tag => tag.replaceAll('-', ' ').trim()).join(', ') ?? '')
  watch(drill, (v,old) => {
    dismissFirstLessonOffer()
    localStorage.setItem(LS_DRILL,v);covered.value=false
    if(v==='correct' || v==='grammar') contentLocale.value='en'
    if(!lesson.value && [v,old].some(mode=>mode==='spell' || mode==='grammar' || mode==='correct' || mode==='misspells')) {idx.value=0;feedback.value='idle';hintShown.value=false;retrying.value=false;reviewQueue.value=[];sessionId.value=crypto.randomUUID()}
    if(feedback.value==='idle') input.value=''
  })
  const seenCount = computed(() => practiceWords.value.filter(w => getWStat(w.word,w.locale).seen > 0).length)
  const weakUnlocked = computed(() => displayWords.value.length > 0 && seenCount.value > displayWords.value.length / 2)
  const reviewQueue = ref<(LearningWord & {wait:number})[]>([])
  function scheduleReview(word: string) {
    const queued = reviewQueue.value.find(item => wordKey(item)===wordKey(currentWord.value))
    if (queued) queued.wait = 2
    else reviewQueue.value.push({ ...currentWord.value, word, wait:2 })
  }
  function weightedPick(){
    const list = displayWords.value
    if(!list.length) return 0
    // weighted by difficulty: misses + low accuracy get higher weight (ponytail: simple linear weight)
    const weights = practiceWords.value.map(w=>{
      const r=reviewRows.value.find(r=>r.key===wordKey(w))
      return 1 + (r?.rate??0)*4 + Number(!!r && Date.parse(r.due)<=Date.now())*3
    })
    const total = weights.reduce((a,b)=>a+b,0)
    let r = Math.random()*total
    for(let i=0;i<weights.length;i++){ r-=weights[i]; if(r<=0) return i }
    return weights.length-1
  }
  function pickNext() {
    if(lesson.value) { advanceLesson(); return }
    const list = displayWords.value
    retrying.value=false; covered.value=false
    if (list.length <= 1) { input.value=''; feedback.value='idle'; hintShown.value=false; retrying.value=true; return }
    const due = reviewQueue.value.findIndex(item => item.wait === 0 && practiceWords.value.some(w=>wordKey(w)===wordKey(item)))
    if (due >= 0) {const item=reviewQueue.value.splice(due, 1)[0]; idx.value = practiceWords.value.findIndex(w=>wordKey(w)===wordKey(item));retrying.value=true}
    else if (drill.value==='seq') idx.value = (idx.value + 1) % list.length
    else if (drill.value==='weak' && weakUnlocked.value) idx.value = weightedPick()
    else { let n = idx.value; while (n === idx.value) n = Math.floor(Math.random() * list.length); idx.value = n }
    for (const item of reviewQueue.value) item.wait = Math.max(0, item.wait - 1)
    input.value = ''; feedback.value = 'idle'; hintShown.value = false
  }

  // The guest ledger is independent of account caches; logging out always restores guest progress.
  const learningStores = ref<Record<string,LearningStore>>(readLearning())
  const owner = computed(()=>mode.value==='auth'?`account:${learningKey.value || 'unresolved'}`:'guest')
  watch(owner,key=>{if(!learningStores.value[key])learningStores.value[key]=emptyLearning()},{immediate:true,flush:'sync'})
  const guestFirstLessonDismissed=ref(localStorage.getItem(LS_FIRST_LESSON)==='dismissed')
  const newAccountOwner=ref('')
  const firstLessonRequested=ref(false)
  watch(owner,()=>{newAccountOwner.value='';firstLessonRequested.value=false},{flush:'sync'})
  const store = computed(()=>learningStores.value[owner.value]!)
  const attempts = computed(()=>store.value.attempts)
  const reviewRows = computed(()=>reviews(attempts.value))
  const supportedPatterns = computed(()=>patterns(attempts.value).filter(p=>p.locale===contentLocale.value))
  const dueCount = computed(()=>reviewRows.value.filter(r=>r.locale===contentLocale.value && (drill.value==='correct' ? !!r.exerciseId : !r.exerciseId) && Date.parse(r.due)<=Date.now()).length)
  const importGuest = ref(false)
  const confirmCustom = ref(false)
  const customLocale = ref('en')
  const saveState = ref<'saved'|'pending'|'saving'|'failed'>('saved')
  const localSaveFailures = ref<Record<string,boolean>>({})
  const localWrites = ref<Record<string,number>>({})
  const localSaveFailed = computed(()=>!!localSaveFailures.value[owner.value])
  const syncError = ref('')
  const historyNotice = ref('')
  const resetting = ref(false)
  const sessionId = ref(crypto.randomUUID())
  const pendingCount = computed(()=>store.value.pending.length+store.value.pendingTests.length)
  function refreshGuest() {
    const data=learningStores.value.guest
    if(mode.value!=='guest' || !data?.legacy) return
    const totals=guestProgress(data)
    stats.value=migrateStats(totals.stats);guestXp.value=totals.xp
    dayStats.value=totals.days;hourStats.value=totals.hours;wstats.value=totals.words
  }
  function discardPracticeSession() {
    lesson.value=null;reviewQueue.value=[];sessionId.value=crypto.randomUUID();idx.value=0
    input.value='';feedback.value='idle';hintShown.value=false;retrying.value=false;covered.value=false
    resetSelfTest()
  }
  function acceptStored(key:string, data:LearningStore, stale=false) {
    if(stale) {
      learningStores.value[key]=data
      if(owner.value===key) {
        discardPracticeSession()
        historyNotice.value=t('historyReset')
      }
    }
    if(key==='guest') refreshGuest()
  }
  async function persistLearning(key=owner.value, ack:string[]=[], ackTests:string[]=[]) {
    const data=learningStores.value[key]
    if(key==='account:unresolved') return false
    localWrites.value[key]=(localWrites.value[key]??0)+1
    updateSaveState()
    try {
      const result=await saveLearning(key,data,ack,ackTests)
      if(learningStores.value[key]!==data) return false
      localSaveFailures.value[key]=false
      acceptStored(key,result.data,result.stale)
      return !result.stale
    }
    catch(error) {
      localSaveFailures.value[key]=true
      if(owner.value===key) saveState.value='failed'
      if(!navigator.locks && owner.value===key) syncError.value=error instanceof Error?error.message:String(error)
      return false
    }
    finally {localWrites.value[key]--;updateSaveState()}
  }
  let syncing:Promise<void>|null = null
  let syncRetryTimer: number | undefined
  let syncRetryCount = 0
  function clearSyncRetry() {
    window.clearTimeout(syncRetryTimer)
    syncRetryTimer = undefined
    syncRetryCount = 0
  }
  function scheduleSyncRetry(error: ApiError, retry: () => void) {
    syncError.value = t('syncThrottled')
    const delay = Math.max(error.retryAt - Date.now(), 1000 * 2 ** Math.min(syncRetryCount++, 6))
    syncRetryTimer = window.setTimeout(() => {
      syncRetryTimer = undefined
      if (navigator.onLine && !resetting.value && mode.value === 'auth') retry()
    }, Math.min(delay + Math.random() * 250, 2_147_483_647))
  }
  watch([owner, mode], clearSyncRetry, { flush: 'sync' })
  function updateSaveState() {
    saveState.value=localSaveFailed.value?'failed':syncing || localWrites.value[owner.value]>0?'saving':mode.value==='auth' && pendingCount.value?'pending':'saved'
  }
  function syncLearning():Promise<void> {
    if(syncing) return syncing
    if(resetting.value) return Promise.resolve()
    if(mode.value!=='auth') return persistLearning().then(()=>{})
    if(!authUser.value) return Promise.resolve()
    if(syncRetryTimer !== undefined) return persistLearning().then(()=>{})
    const key=owner.value, data=store.value, token=api.getToken()
    const current=()=>owner.value===key && api.getToken()===token && store.value===data
    saveState.value='saving';syncError.value=''
    let success=false
    syncing=(async()=>{try {
      await persistLearning(key)
      if(!current()) return
      // Resolve the server's current namespace before uploading any offline history.
      const identity=await api.me()
      if(!current()) return
      if(typeof identity.learningKey!=='string' || !identity.learningKey) throw new Error('Server upgrade required before syncing')
      if(identity.learningKey!==learningKey.value) {
        const hadIdentity=!!learningKey.value
        api.setToken(token,identity.username,identity.learningKey)
        authUser.value=identity.username;learningKey.value=identity.learningKey
        if(hadIdentity) {discardPracticeSession();historyNotice.value=t('historyReset')}
        return
      }
      const legacy=learningStores.value[`account:${authUser.value}`]
      if(legacy?.attempts.length || legacy?.tests.length || testResults.value.some(r=>r.owner===authUser.value)) syncError.value=t('legacyAccountCache')
      while(data.pending.length || data.pendingTests.length) {
        if(!current()) return
        const batch=learningBatch(data)
        if(!batch.attempts.length && !batch.tests.length) break
        await api.syncLearning(batch.attempts,batch.tests,learningKey.value)
        if(!current()) return
        const ids=new Set(batch.attempts.map(a=>a.id)), tests=new Set(batch.tests.map(r=>r.id))
        data.pending=data.pending.filter(id=>!ids.has(id));data.pendingTests=data.pendingTests.filter(id=>!tests.has(id))
        await persistLearning(key,[...ids],[...tests])
      }
      if(!current()) return
      const remote=await api.learning()
      if(!current()) return
      if(remote.learningKey!==learningKey.value) return
      data.attempts=mergeAttempts(data.attempts,remote.attempts)
      data.tests=[...new Map([...data.tests,...remote.tests].map(r=>[r.id,r])).values()].sort((a,b)=>b.date.localeCompare(a.date))
      await persistLearning(key)
      if(!current()) return
      const [s,w]=await Promise.all([api.stats(),api.getWords()])
      if(!current()) return
      stats.value=s;backendWords.value=w;await refreshActivity()
      const remaining=learningBatch(data)
      if(current() && pendingCount.value && !remaining.attempts.length && !remaining.tests.length) syncError.value=locale.value==='es'?'Algunas respuestas antiguas no se pueden sincronizar. Permanecen en este dispositivo; el resto del progreso está guardado.':'Some older answers cannot sync. They remain on this device; other progress is saved.'
      if(current()) clearSyncRetry()
      success=true
    } catch(error) {
      if(current()) {
        saveState.value='pending'
        if(error instanceof ApiError && error.retryAt) scheduleSyncRetry(error, syncLearning)
      }
    }
    })().finally(()=>{
      syncing=null
      updateSaveState()
      const remaining=learningBatch(store.value)
      if(!resetting.value && mode.value==='auth' && (!current() || success && (remaining.attempts.length || remaining.tests.length))) return syncLearning()
    })
    return syncing
  }
  const onOnline = () => {
    if (mode.value === 'auth' && !learningKey.value) void refreshAuthData()
    else void syncLearning()
  }
  const onStorage = (event:StorageEvent) => {
    if(event.key===LS_FIRST_LESSON && event.newValue==='dismissed') guestFirstLessonDismissed.value=true
    if(event.key!=='st-learning') return
    try {
      const saved=readLearning()[owner.value], data=store.value
      if(!saved) return
      const stale=saved.generation!==data.generation
      if(!stale) Object.assign(data,mergeLearning(saved,data))
      acceptStored(owner.value,saved,stale)
    } catch { /* Keep in-memory work if another browser write failed. */ }
  }
  window.addEventListener('online', onOnline)
  window.addEventListener('storage', onStorage)
  onUnmounted(() => {
    clearSyncRetry()
    window.removeEventListener('online', onOnline)
    window.removeEventListener('storage', onStorage)
  })
  function recordAnswer(w:LearningWord,answer:string,exercise:Attempt['exercise'],assistance:Attempt['assistance'],session:string=sessionId.value):Attempt|null {
    if(resetting.value || mode.value==='auth' && (!authUser.value || !learningKey.value)) return null
    if(!validAnswer(answer)) {syncError.value=locale.value==='es'?'Usa entre 1 y 200 caracteres para tu respuesta.':'Use 1–200 characters for your answer.';return null}
    const a:Attempt={id:crypto.randomUUID(),word:w.word,locale:w.locale,...(w.exerciseId?{exerciseId:w.exerciseId,skill:w.skill,variants:w.variants,caseSensitive:w.caseSensitive}:{}),submitted:answer.normalize('NFC').trim(),date:new Date().toISOString(),day:localDay(),hour:new Date().getHours(),session,exercise,assistance,correct:isCorrect(w,answer),standard:'default'}
    dismissFirstLessonOffer()
    store.value.attempts.push(a)
    if(mode.value==='auth') store.value.pending.push(a.id)
    else refreshGuest()
    void persistLearning().then(()=>{if(mode.value==='auth') return syncLearning()})
    return a
  }

  const statistics = useStatistics({ mode, owner, store, stats, view, dayStats, hourStats, attempts, reviewRows, savedWords, wordMeta, curriculum, t, langName })
  const { serverDays, serverHourly, refreshActivity, refreshHourly, refreshBoard } = statistics
  const selfTest = useSelfTest({ contentLocale, mode, authUser, packs, packEntries, store, resetting, recordAnswer, persistLearning, syncLearning, speak })
  watch(selfTest.testCurrent, stopSpeech, { flush: 'sync' })
  const { testResults, testOwner, resetSelfTest } = selfTest

  const guestHasPractised=computed(()=>{
    const guest=learningStores.value.guest
    const legacy=guest?.legacy
    return !!(guest?.attempts.length || guest?.tests.length || guest?.generation || testResults.value.some(r=>r.owner==='guest') ||
      legacy?.stats.total || legacy?.xp || Object.values(legacy?.days ?? {}).some(day=>day.total>0) ||
      savedDrill || stats.value.total || guestXp.value || Object.values(dayStats.value).some(day=>day.total>0) ||
      Object.values(wstats.value).some(word=>word.seen>0) || guestExtraWords.value.length ||
      words.value.length!==DEFAULT_WORDS.length || words.value.some((word,index)=>word!==DEFAULT_WORDS[index]))
  })
  const canOpenFirstLesson=computed(()=>!resetting.value && !authLoading.value && (mode.value==='guest' || !!learningKey.value) &&
    (!lesson.value || lesson.value.complete || !!lesson.value.first))
  const showFirstLessonInvite=computed(()=>canOpenFirstLesson.value && !lesson.value?.first &&
    (firstLessonRequested.value || drill.value!=='spell' && (mode.value==='guest' ? !guestFirstLessonDismissed.value && !guestHasPractised.value : newAccountOwner.value===owner.value)))
  function dismissFirstLessonOffer() {
    newAccountOwner.value=''
    firstLessonRequested.value=false
    if(mode.value!=='guest' || guestFirstLessonDismissed.value) return
    guestFirstLessonDismissed.value=true
    try { localStorage.setItem(LS_FIRST_LESSON,'dismissed') } catch { /* Keep the decision for this visit. */ }
  }
  function openFirstLesson() {
    if(!canOpenFirstLesson.value) return
    firstLessonRequested.value=!lesson.value?.first
    view.value='practice'
  }
  function startFirstLesson() {
    if(!showFirstLessonInvite.value || !firstLessonReady.value) return
    dismissFirstLessonOffer()
    beginLesson('daily',firstLessonItems.value.slice(),'',true)
  }
  function skipFirstLesson() {
    dismissFirstLessonOffer()
    if(!lesson.value?.first) return
    lesson.value=null;reviewQueue.value=[];sessionId.value=crypto.randomUUID();idx.value=0
    input.value='';feedback.value='idle';hintShown.value=false;retrying.value=false;covered.value=false
  }

  // Lessons and practice share the same answer ledger and scoring rules.
  const lessonAnswers=computed(()=>lesson.value?attempts.value.filter(a=>a.session===lesson.value!.session):[])
  const lessonFirsts=computed(()=>lessonAnswers.value.filter(eligible))
  const lessonTransfer=computed(()=>lessonFirsts.value.filter(a=>a.correct && !attempts.value.some(old=>old.session!==a.session && wordKey(old)===wordKey(a))))
  const lessonDelayed=computed(()=>lessonFirsts.value.filter(a=>a.correct && reviewRows.value.some(r=>r.key===wordKey(a) && r.stage>=2 && r.last===a.date)))
  const lessonNeedsReview=computed(()=>reviewRows.value.filter(r=>lessonAnswers.value.some(a=>wordKey(a)===r.key) && !r.recent.at(-1)?.correct))
  const nextReview=computed(()=>reviewRows.value.filter(r=>!lesson.value || lessonAnswers.value.some(a=>wordKey(a)===r.key)).map(r=>r.due).sort()[0])
  const canStartWordSpelling=computed(()=>spellingLesson(attempts.value,curriculum.value.recall??[],personalSpellingWords.value,spellingLocale.value).length>0)
  const lessonSkill=computed(()=>lesson.value?.teaching ? curriculum.value.skills.find(s=>s.id===currentWord.value.skill) : undefined)
  function finishTeaching() {
    if(!lesson.value) return
    if(currentWord.value.skill) lesson.value.taught.push(currentWord.value.skill)
    lesson.value.teaching=false
  }
  function writingPractice() {
    if(drill.value==='correct' && !lesson.value) return
    manualPractice();drill.value='correct';contentLocale.value='en'
  }
  function manualPractice() {
    dismissFirstLessonOffer()
    if(drill.value==='spell' || drill.value==='grammar' || drill.value==='correct' || drill.value==='misspells') drill.value='rand'
    sessionId.value=crypto.randomUUID()
    lesson.value=null;activeWords.value=null;activePackId.value='';reviewQueue.value=[];idx.value=0;input.value='';feedback.value='idle';hintShown.value=false;retrying.value=false;covered.value=false
  }
  function practiceMisspells() {
    if (drill.value==='misspells' && !lesson.value) return
    manualPractice()
    showList.value=false
    wordError.value='';wordMessage.value=''
    drill.value='misspells'
  }
  function startLesson(weak=false,list?:(LearningWord & {retry?:boolean})[]) {
    const selected=activeWords.value??savedWords.value.filter(w=>w.locale===contentLocale.value)
    const ceiling=activeWords.value?Math.max(...activeWords.value.map(w=>w.difficulty??3)):3
    const bundled=Object.values(packEntries.value).flat().filter(w=>w.locale===contentLocale.value && (w.difficulty??3)<=ceiling)
    const textPractice=drill.value==='correct' || drill.value==='grammar'
    const pool=textPractice ? curriculum.value.exercises.filter(e=>drill.value==='correct' || e.skill!=='common_spelling') : [...new Map([...selected,...bundled].map(w=>[wordKey(w),w])).values()]
    const items=shuffled(list?.slice(0,8)??buildLesson(attempts.value,pool,contentLocale.value,weak))
    if(!items.length) return
    const p=textPractice ? undefined : supportedPatterns.value[0]
    const focus=p?(locale.value==='es'?`Has escrito «${p.typed || '∅'}» en lugar de «${p.expected}» (${p.position}). Repasaremos esa diferencia.`:`You have sometimes typed “${p.typed || '∅'}” instead of “${p.expected}” (${p.position}). Let's review this spelling difference.`)+` ${p.failures}/${p.opportunities}.`:''
    dismissFirstLessonOffer()
    beginLesson(weak?'weak':'daily',items,focus)
  }
  function beginLesson(kind:Lesson['kind'],items:Lesson['items'],focus:string,first=false) {
    lesson.value={kind,first,items,position:0,session:crypto.randomUUID(),complete:false,focus,teaching:kind!=='spelling' && !!items[0]?.skill,taught:[]}
    studying.value=false
    view.value='practice';idx.value=0;input.value='';feedback.value='idle';hintShown.value=false;retrying.value=!!(items[0] as {retry?:boolean})?.retry;covered.value=false;reviewQueue.value=[]
    if(kind!=='spelling' && !currentExercise.value) speak(true)
  }
  function openWordSpelling() {
    manualPractice()
    drill.value='spell'
  }
  function openGrammar() {
    manualPractice()
    drill.value='grammar'
  }
  function startWordSpelling(revealed?:LearningWord) {
    if (resetting.value || authLoading.value || lesson.value && !lesson.value.complete) return
    const catalog=curriculum.value.recall??[]
    const packWords=new Map(Object.values(packEntries.value).flat().map(w=>[spellingKey(w),w]))
    let items:LessonItem[]=spellingLesson(attempts.value,catalog,personalSpellingWords.value,spellingLocale.value)
      .map(w=>w.exerciseId ? w : packWords.get(spellingKey(w))??{word:w.word,locale:w.locale})
    if(revealed) items=[{...revealed,studied:true},...items.filter(w=>spellingKey(w)!==spellingKey(revealed))]
    if (!items.length) return
    dismissFirstLessonOffer()
    contentLocale.value=spellingLocale.value
    showList.value=false
    beginLesson('spelling',items,'')
  }
  function finishWordStudy() {
    const l=lesson.value
    if(l?.kind!=='spelling' || !studying.value) return
    const [item]=l.items.splice(l.position,1)
    if(!item) return
    l.items.splice(Math.min(l.position+2,l.items.length),0,{...item,studied:true})
    studying.value=false
    input.value=''
    hintShown.value=false
  }
  function practiceSkill(skill:string) {
    writingPractice()
    startLesson(true,buildLesson(attempts.value,curriculum.value.exercises.filter(e=>e.skill===skill),'en',true))
  }
  function practiceMistake(w:LearningWord) {
    const recall=curriculum.value.recall?.find(e=>e.exerciseId===w.exerciseId)
    if(recall) {
      openWordSpelling()
      spellingLocale.value=w.locale
      startWordSpelling(recall)
      return
    }
    if(w.exerciseId) {
      const item=curriculum.value.exercises.find(e=>e.exerciseId===w.exerciseId)
      if(!item) return
      writingPractice()
      const related=buildLesson(attempts.value,curriculum.value.exercises.filter(e=>e.skill===item.skill),'en',true).filter(e=>wordKey(e)!==wordKey(item)).slice(0,7)
      startLesson(true,[{...item,retry:true},...related])
    } else {
      manualPractice();contentLocale.value=w.locale
      startLesson(true,[{...w,retry:true}])
    }
  }
  function advanceLesson() {
    const l=lesson.value
    if(!l) return
    l.position++
    if(l.position>=l.items.length) {l.complete=true;return}
    studying.value=false
    idx.value=0;input.value='';feedback.value='idle';hintShown.value=false;covered.value=false;retrying.value=!!l.items[l.position].retry
    l.teaching=l.kind!=='spelling' && !!l.items[l.position].skill && !l.taught.includes(l.items[l.position].skill!)
  }
  function retryWord() {retrying.value=true;covered.value=true;input.value='';feedback.value='idle';hintShown.value=false;if(lesson.value?.kind!=='spelling' && !currentExercise.value)speak(true)}
  function continueWord() {pickNext();if(lesson.value?.kind!=='spelling' && !lesson.value?.complete && !currentExercise.value)speak(true)}
  function practiceTestMistakes(result:SavedTest) {
    const missed=result.answers?.filter(a=>!a.correct)??[]
    manualPractice()
    contentLocale.value=result.locale
    startLesson(true,[...new Map(missed.map(a=>[wordKey(a),{word:a.word,locale:a.locale,retry:true}])).values()])
  }
  const correctionSpans=computed(()=>align(current.value,submitted.value).spans)
  async function check() {
    if (feedback.value!=='idle' || lesson.value?.teaching || lesson.value?.kind==='spelling' && studying.value || !input.value.trim() || !current.value) return
    submitted.value=input.value.trim()
    const repeated=attempts.value.some(a=>a.session===(lesson.value?.session??sessionId.value) && wordKey(a)===wordKey(currentWord.value))
    const visible=!lesson.value?.first && showList.value && savedWords.value.some(w=>spellingKey(w)===spellingKey(currentWord.value))
    const assistance=hintShown.value?'hint':retrying.value || repeated?'retry':recallStudied.value || visible || drill.value==='repeat' && !covered.value && !lesson.value?'copy':'none'
    const a=recordAnswer(currentWord.value,input.value,lesson.value?.kind??'practice',assistance,lesson.value?.session??sessionId.value)
    if(!a) return
    feedback.value=a.correct?'correct':'wrong'
    if(!a.correct) {
      if(lesson.value) {
        if(!currentRecall.value?.check) queueLessonRetry(lesson.value.items,lesson.value.position)
      } else scheduleReview(current.value)
    }
  }
  async function onSubmit() {
    if(feedback.value==='wrong' && currentRecall.value?.check) continueWord()
    else if(feedback.value==='wrong') retryWord()
    else if(feedback.value==='correct') continueWord()
    else check()
  }

  // Personal words: preserve account identity across requests and keep guest data local.
  async function addWord() {
    if (await saveWord(newWord.value,customLocale.value,confirmCustom.value)) {
      newWord.value='';confirmCustom.value=false
    }
  }
  async function saveWord(typed:string, lang:string, confirmed:boolean, misspell=false) {
    if (wordSaving.value || resetting.value) return
    const key=owner.value, token=api.getToken()
    const current=()=>owner.value===key && api.getToken()===token
    wordError.value='';wordMessage.value=''
    const w = normalize(typed)
    if (!w) return
    if(w.length>50 || !/^[\p{L}\p{M}’'\- ]+$/u.test(w)) {wordError.value=t('invalidWord');return}
    const word = {word:w,locale:lang}
    if (!misspell && savedWords.value.some(x=>wordKey(x)===wordKey(word))) {wordError.value=t('duplicateWord');return}
    if(!wordMeta.value[wordKey(word)] && !confirmed) {wordError.value=t('confirmWord');return}
    wordSaving.value=true
    try {
      if (mode.value==='auth') {
        await api.addWord(w,lang,confirmed,misspell)
        if(!current()) return
        const words=await api.getWords()
        if(!current()) return
        backendWords.value = words
      } else {
        const list=misspell
          ? [...guestExtraWords.value.filter(x=>wordKey(x)!==wordKey(word)), {...word,misspell:true}]
          : [...guestExtraWords.value,word]
        localStorage.setItem('st-extra-words',JSON.stringify(list))
        guestExtraWords.value=list
      }
      wordMessage.value=t('wordSaved')
      if (misspell && drill.value==='misspells' && !lesson.value) {
        idx.value=practiceWords.value.findIndex(w=>wordKey(w)===wordKey(word))
        if (idx.value<0) idx.value=0
        feedback.value='idle';input.value='';hintShown.value=false;retrying.value=false
      } else if (displayWords.value.length===1) idx.value=0
      return true
    } catch(e:any) {
      if(current()) wordError.value=e.message
    } finally {
      wordSaving.value=false
    }
  }
  async function removeWord(w: LearningWord) {
    if (resetting.value) return
    const key=owner.value, token=api.getToken()
    const current=()=>owner.value===key && api.getToken()===token
    wordError.value='';wordMessage.value=''
    try {
      if (mode.value==='auth') {
        const found = backendWords.value.find(x=>wordKey(x)===wordKey(w))
        if(found) { await api.deleteWord(found.id); if(!current())return; backendWords.value = backendWords.value.filter(x=>x.id!==found.id) }
      } else {
        words.value = words.value.filter(x => x !== w.word || (guestLanguages.value[x]??'en')!==w.locale)
        guestExtraWords.value=guestExtraWords.value.filter(x=>wordKey(x)!==wordKey(w))
      }
      if (idx.value >= displayWords.value.length) idx.value = 0
      feedback.value = 'idle'; input.value = ''
      wordMessage.value=t('wordRemoved')
    } catch(e:any) {if(current())wordError.value=e.message}
  }

  async function resetStats() {
    if(resetting.value || mode.value==='auth' && !authUser.value) return
    const key=owner.value, token=api.getToken(), user=testOwner.value
    resetting.value=true
    try {
      await syncing
      if(owner.value!==key || api.getToken()!==token) return
      if(mode.value==='auth') {
        const result=await api.resetStats()
        if(owner.value!==key || api.getToken()!==token) return
        await learningLock(()=>{
          const saved=readLearning();delete saved[key]
          localStorage.setItem('st-learning',JSON.stringify(saved))
        })
        api.setToken(token,authUser.value,result.learningKey);learningKey.value=result.learningKey
        delete learningStores.value[key]
        await persistLearning()
      } else {
        const next:LearningStore={...emptyLearning(),generation:crypto.randomUUID(),legacy:{ids:[],stats:{total:0,correct:0,streak:0,best:0},xp:0,days:{},hours:{},words:{}}}
        await saveLearning(key,next,[],[],true)
        learningStores.value[key]=next
        localSaveFailures.value[key]=false
      }
      testResults.value=testResults.value.filter(r=>r.owner!==user)
      stats.value=migrateStats({});syncError.value='';historyNotice.value='';reviewQueue.value=[];lesson.value=null;resetSelfTest()
      if(mode.value==='guest') {
        guestXp.value=0;dayStats.value={};hourStats.value={}
        for(const k of Object.keys(wstats.value)) wstats.value[k]={seen:0,correct:0}
      } else {
        backendWords.value=backendWords.value.map(w=>({...w,timesSeen:0,timesCorrect:0}))
        serverDays.value=[];serverHourly.value=Array(24).fill(0)
        await Promise.all([refreshActivity(),refreshHourly(),refreshBoard()])
      }
    } catch(e:any) {if(owner.value===key) syncError.value=e.message}
    finally {resetting.value=false}
  }
  async function logout() {
    if (resetting.value) return
    const token=api.getToken()
    authForm.value.error=''
    try { await api.logout() } catch(error) {
      if(api.getToken()===token && error instanceof ApiError && error.retryAt) {
        authForm.value.error=error.message
        return
      }
    }
    if(api.getToken()!==token) return
    restoreGuest()
  }
  function restoreGuest() {
    api.setToken(''); authUser.value='';learningKey.value=''; mode.value='guest'; authForm.value={username:'',password:'',error:''}
    backendWords.value=[];serverDays.value=[];serverHourly.value=Array(24).fill(0);syncError.value='';historyNotice.value=''
    words.value = JSON.parse(localStorage.getItem(LS_WORDS) || 'null') ?? [...DEFAULT_WORDS]
    stats.value = migrateStats(JSON.parse(localStorage.getItem(LS_STATS) || 'null'))
    guestXp.value = Number(localStorage.getItem(LS_XP) || '0') || 0
    wstats.value = JSON.parse(localStorage.getItem(LS_WSTATS) || 'null') ?? {}
    hourStats.value = JSON.parse(localStorage.getItem(LS_HOURS) || 'null') ?? {}
    const guest=readLearning().guest
    if(guest) learningStores.value.guest=guest
    refreshGuest()
    ensureWStats(words.value)
    idx.value=0
    lesson.value=null; reviewQueue.value=[]; retrying.value=false; covered.value=false; feedback.value='idle';input.value='';resetSelfTest()
  }
  async function deleteAccountData(password: string, removeAccount = false) {
    if (mode.value!=='auth' || !authUser.value || resetting.value || authLoading.value || wordSaving.value) return false
    const key=owner.value, token=api.getToken(), user=authUser.value
    const current=()=>owner.value===key && api.getToken()===token
    resetting.value=true
    try {
      await syncing
      if (!current()) return false
      let session: Session|undefined
      if (removeAccount) await api.deleteAccount(password)
      else session=await api.deleteAccountData(password)
      if (!current()) return false

      // Clear the device cache before accepting a fresh session, so a reload cannot upload erased answers.
      const remainingTests=testResults.value.filter(r=>r.owner!==user)
      try {
        await learningLock(()=>{
          const cached=readLearning()
          delete cached[key]
          delete cached[`account:${user}`]
          localStorage.setItem('st-learning',JSON.stringify(cached))
        })
        localStorage.setItem(LS_TEST_RESULTS,JSON.stringify(remainingTests))
      } catch {
        saveState.value='failed'
        throw new Error(t('localDeleteFailed'))
      }
      learningStores.value[key]=emptyLearning()
      testResults.value=remainingTests
      backendWords.value=[]; stats.value=migrateStats({}); serverDays.value=[]; serverHourly.value=Array(24).fill(0)
      newWord.value='';wordError.value='';wordMessage.value='';submitted.value='';confirmCustom.value=false
      manualPractice();resetSelfTest();syncError.value='';historyNotice.value='';saveState.value='saved'
      if (session) {api.setToken(session.token,session.username,session.learningKey);learningKey.value=session.learningKey}
      else restoreGuest()
      delete learningStores.value[key]
      delete learningStores.value[`account:${user}`]
      await refreshBoard()
      return true
    } finally {
      resetting.value=false
    }
  }
  async function refreshAuthData() {
    if (mode.value !== 'auth' || syncRetryTimer !== undefined) return
    const token=api.getToken()
    try {
      if(!authUser.value || !learningKey.value) {
        const user=await api.me()
        if(api.getToken()!==token || mode.value!=='auth') return
        api.setToken(token,user.username,user.learningKey);authUser.value=user.username;learningKey.value=user.learningKey
      }
      const key=owner.value, data=store.value
      const current=()=>owner.value===key && api.getToken()===token && store.value===data && !resetting.value
      await syncLearning()
      if(!current() || syncRetryTimer !== undefined) return
      const [w, s] = await Promise.all([api.getWords(), api.stats()])
      if(!current()) return
      backendWords.value = w
      stats.value = s
      await refreshActivity()
      if(!current()) return
      idx.value = 0
      feedback.value='idle'
      input.value=''
    } catch(error) {
      if(api.getToken()!==token || !(error instanceof ApiError)) return
      if(error.status===401) void logout()
      else if(error.retryAt) scheduleSyncRetry(error, refreshAuthData)
    }
  }
  function startSession(r:Session) {
    if(typeof r.learningKey!=='string' || !r.learningKey) throw new Error('Server upgrade required before signing in')
    clearSyncRetry()
    api.setToken(r.token,r.username,r.learningKey);authUser.value=r.username;learningKey.value=r.learningKey;mode.value='auth'
    importGuest.value = false
    backendWords.value=[];stats.value=migrateStats({});serverDays.value=[];serverHourly.value=Array(24).fill(0)
    resetSelfTest();lesson.value=null;reviewQueue.value=[];feedback.value='idle';input.value='';sessionId.value=crypto.randomUUID();syncError.value='';historyNotice.value=''
  }
  async function login() {
    authForm.value.error=''; authLoading.value=true
    try{
      const r = await api.login(authForm.value.username, authForm.value.password)
      startSession(r); await refreshAuthData(); await refreshBoard()
    } catch(e:any){ authForm.value.error=e.message } finally{ authLoading.value=false }
  }
  async function register() {
    authForm.value.error=''; authLoading.value=true
    try{
      await persistLearning()
      const guest=learningStores.value.guest, guestWords=[...savedWords.value]
      const shouldImport = importGuest.value
      const r = await api.register(authForm.value.username, authForm.value.password)
      const offerFirstLesson=!guestFirstLessonDismissed.value && !guestHasPractised.value
      startSession(r)
      if(offerFirstLesson) newAccountOwner.value=owner.value
      if(shouldImport) {
        if(guest) {store.value.attempts=mergeAttempts(store.value.attempts,guest.attempts);store.value.pending=[...new Set([...store.value.pending,...guest.attempts.map(a=>a.id)])];const tests=guest.tests.map(t=>({...t,owner:r.username}));store.value.tests=[...store.value.tests,...tests];store.value.pendingTests.push(...tests.map(t=>t.id));await persistLearning()}
        // Start syncing answers even if a large saved-word import needs to wait.
        void syncLearning()
        for(const w of guestWords) {
          if(api.getToken()!==r.token) return
          const add = () => api.addWord(w.word,w.locale,true,w.misspell)
          try {
            try { await add() } catch(error) {
              if(!(error instanceof ApiError) || !error.retryAt) throw error
              const delay = Math.max(0, error.retryAt - Date.now())
              if(delay > 60_000) throw error
              await new Promise(resolve=>window.setTimeout(resolve,delay))
              if(api.getToken()!==r.token) return
              await add()
            }
          } catch(error) {
            if(api.getToken()!==r.token) return
            if(!(error instanceof ApiError) || error.status!==409) {
              authForm.value.error=error instanceof Error ? error.message : String(error)
              if(error instanceof ApiError && error.retryAt) break
            }
          }
        }
      } else for(const word of DEFAULT_WORDS) await api.addWord(word)
      await refreshAuthData(); await refreshBoard()
    } catch(e:any){ authForm.value.error=e.message } finally{ authLoading.value=false }
  }

  onMounted(async () => {
    loadCurriculum()
    loadPacks()
    if(mode.value==='guest' && !store.value.generation) for(const old of testResults.value.filter(r=>r.owner==='guest')) {if(!old.id)old.id=crypto.randomUUID();if(!store.value.tests.some(r=>r.id===old.id))store.value.tests.push(old)}
    await persistLearning()
    if(mode.value==='auth') await refreshAuthData()
  })
  return {
    ...i18n, ...appearance, ...statistics, ...selfTest, resetAll,
    view, mode, stats, currentXp, levelInfo, xpPct, accuracy, authUser, authForm, authLoading,
    importGuest, login, register, logout, resetStats, deleteAccountData, resetting, saveState, localSaveFailed, pendingCount, syncLearning, syncError, historyNotice,
    savedWords, newWord, showList, customLocale, confirmCustom, wordError, wordMessage, wordSaving, addWord, saveWord, removeWord,
    packs, packsLoading, packsError, activePackId, packApplying, diffLabel, usePack, contentLocale,
    curriculum, curriculumLoading, curriculumError, loadCurriculum, currentExercise, spellingExplanation, writingPractice, lessonSkill, finishTeaching, practiceSkill, practiceMistake,
    spellingLocale, openWordSpelling, openGrammar, startWordSpelling, canStartWordSpelling, currentRecall, studying, finishWordStudy,
    canOpenFirstLesson, showFirstLessonInvite, firstLessonRequested, firstLessonReady, firstLessonCount, openFirstLesson, startFirstLesson, skipFirstLesson,
    lesson, dueCount, displayWords, startLesson, manualPractice, practiceMisspells, lessonFirsts, lessonAnswers, lessonNeedsReview,
    lessonDelayed, lessonTransfer, nextReview, drill, weakUnlocked, seenCount, speak, speech, speechError, hintText, hintShown,
    current, covered, retrying, input, feedback, onSubmit, continueWord, submitted, correctionSpans, practiceFocus, practiceTestMistakes, store,
  }
}
