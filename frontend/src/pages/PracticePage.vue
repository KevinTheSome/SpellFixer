<script setup lang="ts">
import { ref, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useSpellingApp } from '../appContext'
import { eligible } from '../learning'
import WordManager from '../components/WordManager.vue'
import MisspellEditor from '../components/MisspellEditor.vue'

const {
  t, locale, langName, contentLocale, dueCount, startLesson, displayWords, lesson, manualPractice,
  lessonFirsts, lessonAnswers, lessonNeedsReview, lessonDelayed, lessonTransfer, nextReview,
  drill, weakUnlocked, seenCount, speak, hintText, hintShown, current, covered, retrying,
  onSubmit, input, feedback, resetting, authLoading, continueWord, submitted, correctionSpans, practiceFocus,
  showList, savedWords, activePackId, packsLoading, packsError, packs, diffLabel, usePack, packApplying,
  curriculum, curriculumLoading, curriculumError, loadCurriculum, currentExercise, spellingExplanation,
  writingPractice, lessonSkill, finishTeaching, practiceSkill, practiceMisspells, authUser, view,
  showFirstLessonInvite, firstLessonRequested, firstLessonReady, firstLessonCount, startFirstLesson, skipFirstLesson, speechError,
  spellingLocale, openWordSpelling, openGrammar, startWordSpelling, canStartWordSpelling, currentRecall, studying, finishWordStudy,
} = useSpellingApp()
const practiceMain=ref<HTMLElement|null>(null)
const welcomeHeading=ref<HTMLElement|null>(null)
const spellingInput=ref<HTMLInputElement|null>(null)
const modeSelect=ref<HTMLSelectElement|null>(null)
const lessonButton=ref<HTMLButtonElement|null>(null)
const lessonSummary=ref<HTMLElement|null>(null)
const resourcePanel=ref<HTMLElement|null>(null)
const widePractice=window.matchMedia('(min-width: 760px)')
const resourcesOnPage=ref(widePractice.matches)
function updateResourcePlacement() { resourcesOnPage.value=widePractice.matches }
onMounted(() => widePractice.addEventListener('change', updateResourcePlacement))
onUnmounted(() => widePractice.removeEventListener('change', updateResourcePlacement))

const drillModes = ['seq','rand','weak','repeat'] as const
const drillLabels = { seq:'seqMode', rand:'randMode', weak:'weakMode', repeat:'repeatMode' } as const
const practiceModes = [
  { id: 'spell', label: 'wordSpelling', open: openWordSpelling },
  { id: 'grammar', label: 'grammarUsage', open: openGrammar },
  { id: 'correct', label: 'correctSpelling', open: writingPractice },
  { id: 'word-list', label: 'wordDrills', open: manualPractice },
  { id: 'misspells', label: 'yourMisspells', open: practiceMisspells },
] as const

function isWordDrill(mode: string): boolean {
  return drillModes.some(option => option === mode)
}

function changePracticeMode(event: Event) {
  const selected = (event.target as HTMLSelectElement).value
  practiceModes.find(option => option.id === selected)?.open()
}

function closeResources() {
  if (!resourcesOnPage.value) resourcePanel.value?.hidePopover()
}
watch(activePackId, id => { if (id) closeResources() })

function toggleWordList() {
  showList.value = !showList.value
  closeResources()
  if (showList.value) nextTick(() => document.getElementById('practice-word-list')?.scrollIntoView({ block: 'nearest' }))
}

watch([currentExercise, currentRecall, feedback, lessonSkill, studying, ()=>lesson.value?.position, ()=>lesson.value?.teaching],async()=>{
  await nextTick()
  if(lesson.value?.teaching) lessonButton.value?.focus()
  else if(feedback.value==='idle' && !studying.value && !showFirstLessonInvite.value && document.activeElement!==modeSelect.value) spellingInput.value?.focus({preventScroll:true})
})
watch(()=>lesson.value?.complete,async complete=>{if(complete){await nextTick();lessonSummary.value?.focus()}})
watch(()=>firstLessonRequested.value && showFirstLessonInvite.value,async requested=>{
  if(requested){await nextTick();welcomeHeading.value?.focus()}
},{immediate:true})

async function leaveFirstLesson() {
  skipFirstLesson()
  await nextTick()
  practiceMain.value?.focus({preventScroll:true})
}
async function seeFirstLessonProgress() {
  skipFirstLesson()
  view.value='stats'
  await nextTick()
  const heading=document.getElementById('skill-progress-heading')
  heading?.scrollIntoView({block:'center'})
  heading?.focus({preventScroll:true})
}
</script>

<template>
  <main id="center" ref="practiceMain" class="practice-view" :aria-label="t('practice')" tabindex="-1">
    <div class="panel practice-workspace" :class="{'practice-workspace-idle': !lesson}">
      <div class="practice-toolbar">
        <h1 class="page-title">{{ t('practice') }}</h1>
        <div class="practice-controls">
          <label v-if="!lesson">{{ t('choosePractice') }}
            <select ref="modeSelect" class="add-input" :value="isWordDrill(drill) ? 'word-list' : drill" @change="changePracticeMode">
              <option v-for="option in practiceModes" :key="option.id" :value="option.id">{{ t(option.label) }}</option>
            </select>
          </label>
          <button v-if="!resourcesOnPage && !lesson?.first && lesson?.kind!=='spelling'" class="small resources-trigger" popovertarget="practice-resources" aria-haspopup="dialog" :aria-label="t('practiceResources')">{{ t('resources') }}</button>
        </div>
      </div>
      <section v-if="showFirstLessonInvite" class="first-lesson-card" aria-labelledby="first-lesson-welcome">
        <p class="eyebrow">{{ t('firstLessonLabel') }}</p>
        <h2 id="first-lesson-welcome" ref="welcomeHeading" tabindex="-1">{{ t('firstLessonWelcome') }}</h2>
        <p>{{ t('firstLessonIntro') }}</p>
        <p class="first-lesson-note">{{ t('firstLessonLanguages') }}</p>
        <div class="lesson-actions">
          <button v-if="firstLessonReady || curriculumLoading" class="cta" :disabled="!firstLessonReady" @click="startFirstLesson">{{ t('tryFirstLesson') }}</button>
          <button v-else class="small" @click="loadCurriculum">{{ t('retry') }}</button>
          <button class="link" @click="leaveFirstLesson">{{ t('skipOnboarding') }}</button>
        </div>
        <p v-if="curriculumLoading && !firstLessonReady" role="status">{{ t('loadingPractice') }}</p>
        <p v-else-if="!firstLessonReady" role="alert">{{ curriculumError || t('firstLessonUnavailable') }}</p>
      </section>
      <section v-if="lesson?.first && !lesson.complete" class="first-lesson-bar" :aria-label="t('firstLesson')">
        <p role="status">{{ lesson.teaching ? t('firstLessonRuleStep') : retrying ? t('firstLessonReviewStep') : `${t('firstLessonQuestion')} ${lesson.position+1}/${firstLessonCount}` }}</p>
        <button class="link" @click="leaveFirstLesson">{{ t('skipOnboarding') }}</button>
      </section>
      <section v-if="drill==='spell' && !lesson && !showFirstLessonInvite" class="spelling-intro" aria-labelledby="word-spelling-heading">
        <h2 id="word-spelling-heading">{{ t('wordSpellingHeading') }}</h2>
        <p>{{ t('wordSpellingIntro') }}</p>
        <div class="lesson-actions">
          <label>{{ t('customLanguage') }}
            <select v-model="spellingLocale" class="add-input">
              <option v-for="lang in ['en','de','es']" :key="lang" :value="lang">{{ langName(lang) }}</option>
            </select>
          </label>
          <button class="cta" :disabled="!canStartWordSpelling || resetting || authLoading" @click="startWordSpelling()">{{ t('startWordSpelling') }}</button>
          <button class="small secondary" @click="practiceMisspells">{{ t('addTrickyWord') }}</button>
        </div>
        <p v-if="curriculumLoading" role="status">{{ t('loadingPractice') }}</p>
        <p v-else-if="!curriculum.recall?.length" class="muted">{{ t('spellingContentUnavailable') }} <button class="link" @click="loadCurriculum">{{ t('retry') }}</button></p>
      </section>
      <section v-if="lesson?.kind==='spelling' && !lesson.complete" class="learning-panel">
        <div class="lesson-heading">
          <div><h2>{{ t('wordSpelling') }}</h2><p class="muted" role="status">{{ langName(spellingLocale) }} · {{ lesson.position+1 }} / {{ lesson.items.length }}</p></div>
          <button class="link" @click="openWordSpelling">{{ t('leaveLesson') }}</button>
        </div>
      </section>
      <section v-else-if="lesson && !lesson.first && !lesson.complete" class="learning-panel">
        <div class="lesson-heading"><div><h2>{{ t('dailyLesson') }}</h2><p class="muted" role="status">{{ lesson.position+1 }} / {{ lesson.items.length }} · {{ langName(contentLocale) }}</p></div><button class="link" @click="manualPractice">{{ t('leaveLesson') }}</button></div>
        <p v-if="lesson.focus" class="muted">{{ t('practiceFocus') }}: {{ lesson.focus }} · {{ t('patternNote') }}</p>
      </section>
      <section v-if="lesson?.first && lesson.complete" ref="lessonSummary" class="lesson-summary first-lesson-card" aria-labelledby="first-lesson-recap" tabindex="-1">
        <p class="eyebrow">{{ t('firstLesson') }}</p>
        <h2 id="first-lesson-recap">{{ t('firstLessonFinished') }}</h2>
        <p role="status">{{ t('firstLessonPractised') }}: <strong>{{ firstLessonCount }}</strong> · {{ t('firstLessonUnassisted') }}: <strong>{{ lessonFirsts.filter(a=>a.correct).length }}/{{ firstLessonCount }}</strong></p>
        <p v-if="nextReview">{{ t('nextReview') }}: <strong>{{ Date.parse(nextReview)<=Date.now() ? t('firstLessonReviewDue') : new Date(nextReview).toLocaleString(locale) }}</strong></p>
        <p>{{ t('firstLessonRoutine') }}</p>
        <p>{{ t('firstLessonSelfCheck') }} <span v-if="lessonFirsts.some(a=>!a.correct)">{{ t('firstLessonMistakes') }}</span></p>
        <div class="lesson-actions">
          <button class="cta" @click="seeFirstLessonProgress">{{ t('firstLessonProgress') }}</button>
          <button class="link" @click="leaveFirstLesson">{{ t('skipOnboarding') }}</button>
        </div>
      </section>
      <section v-else-if="lesson?.kind==='spelling' && lesson.complete" ref="lessonSummary" class="lesson-summary" role="status" tabindex="-1">
        <h2>{{ t('lessonComplete') }}</h2>
        <p>{{ lessonFirsts.filter(a=>a.correct).length }}/{{ lessonFirsts.length }} {{ t('recallSummary') }} · {{ lessonAnswers.filter(a=>!eligible(a)).length }} {{ t('studySummary') }}</p>
        <div class="lesson-actions">
          <button class="small" @click="openWordSpelling">{{ t('wordSpelling') }}</button>
          <button class="small secondary" @click="view='stats'">{{ t('statistics') }}</button>
        </div>
      </section>
      <section v-else-if="lesson?.complete" ref="lessonSummary" class="lesson-summary" role="status" tabindex="-1">
        <h2>{{ t('lessonComplete') }}</h2>
        <p>{{ lesson.items.length }} {{ t('answered') }} · {{ lessonFirsts.filter(a=>a.correct).length }}/{{ lessonFirsts.length }} {{ t('recallSummary') }} · {{ lessonAnswers.filter(a=>!eligible(a)).length }} {{ t('studySummary') }}</p>
        <p>{{ t('reviewNeeded') }}: {{ lessonNeedsReview.map(r=>r.word).join(', ') || '—' }}</p>
        <p>{{ locale==='es' ? 'Recuerdo con retraso' : 'Delayed recall' }}: {{ lessonDelayed.map(a=>a.word).join(', ') || '—' }}</p>
        <p>{{ t('firstNewItems') }}: {{ lessonTransfer.map(a=>a.word).join(', ') || '—' }}</p>
        <p>{{ t('nextReview') }}: {{ nextReview ? new Date(nextReview).toLocaleString(locale) : '—' }}</p>
        <button class="small" @click="manualPractice">{{ t('manual') }}</button>
      </section>
      <div v-if="!showFirstLessonInvite && displayWords.length && !lesson && isWordDrill(drill)" class="nav drill-options" role="group" :aria-label="t('wordDrills')">
        <button v-for="option in drillModes" :key="option" :class="{active: drill===option}" :aria-pressed="drill===option" @click="drill=option" :disabled="option==='weak' && !weakUnlocked">{{ t(drillLabels[option]) }}</button>
      </div>
      <section v-if="!lesson?.complete && !showFirstLessonInvite && (drill!=='spell' || lesson)" :key="drill" class="practice-session">
        <template v-if="drill==='misspells' && !lesson">
          <MisspellEditor :key="authUser" />
          <button v-if="displayWords.length" class="small secondary" @click="openWordSpelling">{{ t('reviewInWordSpelling') }}</button>
        </template>
        <p v-if="(drill==='correct' || drill==='grammar') && !lesson" class="muted">{{ t('writingIntro') }}</p>
        <p v-if="!weakUnlocked && !lesson && isWordDrill(drill)" class="muted">{{ t('weakLocked') }} ({{ seenCount }}/{{ displayWords.length }})</p>
        <template v-if="(drill==='correct' || drill==='grammar') && curriculumLoading && !displayWords.length">
          <p v-if="!showFirstLessonInvite" role="status">{{ t('loadingPractice') }}</p>
        </template>
        <template v-else-if="(drill==='correct' || drill==='grammar') && curriculumError">
          <div v-if="!showFirstLessonInvite" role="alert"><p>{{ curriculumError }}</p><button class="small" @click="loadCurriculum">{{ t('retry') }}</button></div>
        </template>
        <div v-else-if="!displayWords.length" class="empty"><p>{{ t(drill==='misspells' ? 'misspellEmpty' : 'noWords') }}</p></div>
        <section v-else-if="lesson?.first && lesson.teaching" class="micro-lesson" aria-labelledby="first-lesson-rule">
          <h2 id="first-lesson-rule">{{ t('firstLessonRule') }}</h2>
          <p>{{ t('firstLessonCue') }}</p>
          <p class="first-lesson-example" lang="en">has not → <strong>hasn’t</strong></p>
          <p>{{ t('firstLessonHowToAnswer') }}</p>
          <button ref="lessonButton" class="cta" @click="finishTeaching">{{ t('applyRule') }}</button>
        </section>
        <section v-else-if="lessonSkill" class="micro-lesson" :aria-label="t('microLesson')">
          <p class="eyebrow">{{ t('microLesson') }}</p>
          <h2>{{ lessonSkill.name }}</h2>
          <p>{{ lessonSkill.rule }}</p>
          <ul><li v-for="example in lessonSkill.examples" :key="example">{{ example }}</li></ul>
          <button ref="lessonButton" class="cta" @click="finishTeaching">{{ t('applyRule') }}</button>
        </section>
        <section v-else-if="lesson?.kind==='spelling' && studying" class="micro-lesson" aria-labelledby="word-study-heading">
          <h3 id="word-study-heading">{{ t('studySpelling') }}</h3>
          <p class="repeat-word" :lang="spellingLocale">{{ current }}</p>
          <p v-if="currentRecall" :lang="spellingLocale">{{ currentRecall.sample }}</p>
          <p v-if="currentRecall" :lang="spellingLocale">{{ currentRecall.explanation }}</p>
          <p v-if="currentRecall?.comparison" :lang="spellingLocale">{{ currentRecall.comparison }}</p>
          <button class="small secondary" @click="() => speak()">{{ t('listen') }}</button>
          <p v-if="speechError" role="status">{{ t(speechError) }}</p>
          <button class="cta" @click="finishWordStudy">{{ t('hideAndContinue') }}</button>
        </section>
        <template v-else>
          <div v-if="currentExercise" class="writing-prompt">
            <p class="eyebrow">{{ practiceFocus }}</p>
            <p id="exercise-prompt" class="sentence-prompt" lang="en">{{ currentExercise.prompt }}</p>
            <p v-if="currentExercise.kind==='correct_word'" id="exercise-instruction">{{ t('fixWord') }} <mark lang="en">{{ currentExercise.incorrect }}</mark></p>
            <p v-else id="exercise-instruction">{{ t('fillWord') }}</p>
          </div>
          <div v-else-if="currentRecall">
            <p v-if="currentRecall.check" class="eyebrow">{{ t('newWordCheck') }}</p>
            <p id="recall-prompt" class="sentence-prompt" :lang="spellingLocale">{{ currentRecall.prompt }}</p>
          </div>
          <p v-else-if="lesson?.kind==='spelling'" id="recall-prompt" class="muted">{{ t('personalWordPrompt') }}</p>
           <button v-if="!currentExercise" class="speak" @click="() => speak()" :aria-label="lesson?.kind==='spelling' ? t('listen') : 'Speak word'"><span class="speak-icon">🔊</span> {{ t('listen') }}</button>
           <p v-if="!currentExercise && speechError" role="status">{{ t(speechError) }}</p>
           <button v-if="!currentExercise && lesson?.kind!=='spelling' && speechError==='speechUnavailable' && feedback==='idle'" type="button" class="small secondary" @click="continueWord">{{ t('skipWord') }}</button>
          <div v-if="lesson?.kind==='spelling' && feedback==='idle'" class="lesson-actions">
            <button v-if="!currentRecall?.check" class="small secondary" @click="studying=true">{{ t('studySpelling') }}</button>
            <button class="link" @click="continueWord">{{ t('skipWord') }}</button>
          </div>
          <button v-if="hintText && !hintShown && lesson?.kind!=='spelling'" class="small secondary" @click="hintShown = true">{{ t('showHint') }}</button>
          <p v-if="hintShown && hintText" style="font-size:15px">💡 {{ hintText }}</p>
          <p v-if="hintShown" class="muted" style="font-size:12px; margin-top:-8px">{{ t('hintUsedNote') }}</p>
          <p v-if="drill==='repeat' && current && !covered && !retrying && !lesson" class="repeat-word">{{ current }}</p>
          <template v-if="drill==='repeat' && !lesson && !covered && !retrying"><p class="muted">{{ t('studyNote') }}</p><button class="small" @click="covered=true; input=''">{{ t('cover') }}</button></template>
          <p v-if="retrying" class="muted">{{ t('recallNote') }}</p>
          <form @submit.prevent="onSubmit" class="form">
            <input
              ref="spellingInput"
              v-model="input"
              :placeholder="feedback==='idle' ? t('typeph') : feedback==='correct' ? t('correct') : `${t('was')}: ${current}`"
              :class="['spell', feedback]"
              :readonly="feedback!=='idle'" maxlength="200" :aria-label="t('yourSpelling')"
              :disabled="resetting"
              :aria-describedby="currentExercise ? 'exercise-prompt exercise-instruction' : lesson?.kind==='spelling' ? 'recall-prompt' : undefined"
              autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
              @paste="(e) => { if (drill === 'repeat') e.preventDefault() }"
              @keydown.meta.v="(e) => { if (drill === 'repeat') e.preventDefault() }"
              @keydown.ctrl.v="(e) => { if (drill === 'repeat') e.preventDefault() }"
            />
            <button :class="['cta', feedback]" type="submit" :disabled="resetting">{{ feedback==='idle' ? t('check') : feedback==='correct' || currentRecall?.check ? t('next') : t('retry') }}</button>
          </form>
          <button v-if="feedback==='wrong' && !currentRecall?.check" class="small secondary" @click="continueWord">{{ t('continueReview') }}</button>
          <div v-if="feedback==='wrong'" class="reveal correction" role="status">
            <p>{{ t('youWrote') }}: <s>{{ submitted }}</s> · {{ t('reveal') }} <strong>{{ current }}</strong> <button v-if="!lesson?.first" class="link" @click="() => speak()">{{ t('hearAgain') }}</button></p>
            <p class="changed-spans"><span v-for="(span,i) in correctionSpans" :key="i">{{ t(({missing:'errorMissing',extra:'errorExtra',substituted:'errorSubstituted',transposed:'errorTransposed'} as const)[span.kind]) }}: <mark>{{ span.expected || '∅' }}</mark> → <s>{{ span.typed || '∅' }}</s> <small>({{ span.position }})</small></span></p>
            <p v-if="hintText && !currentRecall"><strong>{{ t('remember') }}:</strong> {{ hintText }}</p>
            <p v-if="practiceFocus" class="muted"><strong>{{ t('practiceFocus') }}:</strong> {{ practiceFocus }}</p>
            <p v-if="!currentRecall?.check" class="muted">{{ t('reviewSoon') }}</p>
          </div>
          <p v-if="feedback==='correct'" class="ok">{{ t('correct') }}</p>
          <section v-if="feedback!=='idle' && spellingExplanation && !currentRecall" class="answer-explanation" role="status">
            <h3>{{ t('whyCorrect') }}</h3>
            <p lang="en">{{ spellingExplanation.explanation }}</p>
            <p class="contrast-example" lang="en">{{ spellingExplanation.contrast }}</p>
          </section>
          <section v-else-if="feedback!=='idle' && currentRecall" class="answer-explanation" :lang="spellingLocale" role="status">
            <h3 :lang="locale">{{ t('whyCorrect') }}</h3>
            <p>{{ currentRecall.explanation }}</p>
            <p v-if="currentRecall.comparison">{{ currentRecall.comparison }}</p>
          </section>
        </template>
      </section>
      <WordManager v-if="showList && !lesson?.first && lesson?.kind!=='spelling'" id="practice-word-list" />
    </div>
    <section v-if="!lesson?.first && lesson?.kind!=='spelling'" id="practice-resources" ref="resourcePanel"
      class="panel word-packs" :popover="resourcesOnPage ? undefined : 'auto'" :role="resourcesOnPage ? undefined : 'dialog'" aria-labelledby="resources-heading">
      <div class="resources-heading">
        <h2 id="resources-heading">{{ t('practiceResources') }}</h2>
        <button v-if="!resourcesOnPage" class="link" popovertarget="practice-resources" popovertargetaction="hide" :aria-label="t('close')">×</button>
      </div>
      <button class="link list-toggle" :aria-expanded="showList" @click="toggleWordList">{{ showList ? t('hide') : t('manage') }} {{ t('wordList') }} ({{ savedWords.length }})</button>
      <div class="skill-picker">
        <template v-if="curriculum.skills.length">
          <h3>{{ t('practiceSkill') }}</h3>
          <div class="skill-choices"><button v-for="skill in curriculum.skills" :key="skill.id" class="small" @click="closeResources(); practiceSkill(skill.id)" :disabled="!!lesson && !lesson.complete">{{ skill.name }}</button></div>
        </template>
      </div>
      <h3 id="word-packs-heading">{{ t('packs') }}</h3>
      <div class="pack-list" role="region" aria-labelledby="word-packs-heading" tabindex="0">
        <p v-if="packsLoading" class="muted">{{ t('loadingPacks') }}</p>
        <p v-else-if="packsError" class="muted">{{ packsError }}</p>
        <p v-else-if="!packs.length" class="muted">{{ t('packsEmpty') }}</p>
        <div v-for="p in packs" :key="p.id" class="pack-row" :class="{active: activePackId===p.id}">
          <div class="pack-title">
            <strong>{{ langName(p.locale) }} · {{ p.name }}</strong>
            <p class="muted">{{ p.count }} {{ t('wordsLabel') }} · {{ diffLabel(p) }}</p>
          </div>
          <button class="small" @click="usePack(p)" :disabled="packApplying===p.id || activePackId===p.id && !lesson">{{ packApplying===p.id ? t('loadingPack') : t('usePack') }}</button>
        </div>
      </div>
      <section v-if="!showFirstLessonInvite && drill!=='spell' && (drill!=='misspells' || lesson)" class="practice-daily">
        <h3>{{ t('dailyLesson') }}</h3>
        <p class="muted">{{ langName(contentLocale) }} · {{ dueCount }} {{ t('due') }}</p>
        <div class="lesson-actions">
          <button class="small" @click="closeResources(); startLesson()" :disabled="!displayWords.length || !!lesson && !lesson.complete">{{ t('startDaily') }}</button>
          <button class="small secondary" @click="closeResources(); startLesson(true)" :disabled="!displayWords.length || !!lesson && !lesson.complete">{{ t('weakSpots') }}</button>
          <button class="link" @click="closeResources(); manualPractice()">{{ t('manual') }}</button>
        </div>
      </section>
    </section>
  </main>
</template>

<style scoped>
.practice-workspace-idle { min-block-size:max(25rem, calc(100svh - 11rem)); }
.practice-workspace p { overflow-wrap:anywhere; }
.practice-toolbar { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:end; gap:12px; border-bottom:1px solid var(--border); padding-bottom:16px; }
.practice-controls { display:flex; align-items:end; gap:8px; max-width:100%; }
.practice-toolbar label { display:grid; gap:4px; width:15rem; min-width:0; color:var(--text); font-size:12px; font-weight:650; }
.practice-toolbar select { min-height:44px; font-size:16px; min-width:0; width:100%; }
.resources-trigger { flex:none; max-width:45%; min-height:44px; padding-inline:12px; overflow-wrap:anywhere; }
.resources-heading { display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px; }
.resources-heading h2 { margin:0; }
.resources-heading button { min-width:44px; min-height:44px; font-size:24px; }
.word-packs[popover] {
  position:fixed; inset:0; margin:auto; overflow:auto;
  width:min(34rem, calc(100% - 24px)); max-height:calc(100dvh - 24px);
  color:var(--text); background:var(--bg); box-shadow:var(--shadow-lg);
}
.word-packs::backdrop { background:rgb(0 0 0 / 0.3); }
.list-toggle { padding-inline:0; margin-bottom:8px; }
.pack-list { display:grid; align-content:start; gap:6px; min-width:0; overflow:auto; scrollbar-gutter:stable; }
.pack-list:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
.word-packs[popover] .pack-list { max-height:min(14rem, 42dvh); }
.pack-title { flex:1 1 7rem; min-width:0; }
.word-packs .pack-row strong { color:var(--text-h); }
.practice-session { padding-block:0; }
.drill-options { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); align-self:center; width:min(100%, 28rem); box-sizing:border-box; border-radius:var(--radius-md); }
.practice-session .form { width:min(100%, 32rem); }
.spelling-intro { display:grid; gap:10px; align-content:start; padding-block:clamp(12px, 4vw, 48px); }
.spelling-intro h2 { font-size:clamp(1.7rem, 3.4vw, 2.8rem); max-width:19ch; text-wrap:balance; }
.spelling-intro p { max-width:55ch; }
.spelling-intro .lesson-actions { align-items:end; }
.spelling-intro label { display:grid; gap:4px; font-size:13px; }
.spelling-intro .cta { white-space:normal; }
.practice-daily { border-top:1px solid var(--border); margin-top:14px; padding-top:14px; }
.practice-daily h3 { margin-bottom:4px; }
.practice-daily .lesson-actions { margin-top:8px; }
.practice-workspace .lesson-heading { flex-direction:row; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; }
@media (min-width:760px) {
  .practice-workspace-idle { min-block-size:clamp(29rem, 62svh, 37rem); }
  .skill-picker { min-block-size:11.5rem; }
  .pack-list { block-size:clamp(12rem, 31svh, 21rem); }
}
.first-lesson-card {
  display:flex;
  flex-direction:column;
  gap:12px;
  padding-inline-start:16px;
  border-inline-start:3px solid var(--accent);
}
.first-lesson-card > p, .first-lesson-bar > p { font-size:16px; }
.first-lesson-card > .eyebrow { font-size:12px; }
.first-lesson-note { color:var(--text); }
.first-lesson-card .lesson-actions { margin-top:4px; }
.first-lesson-card .cta { white-space:normal; }
.first-lesson-card .cta:disabled { opacity:0.5; cursor:not-allowed; }
.first-lesson-bar {
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:8px;
  flex-wrap:wrap;
  padding-block:6px;
}
.first-lesson-bar .link { min-height:44px; }
.first-lesson-example {
  align-self:start;
  padding:10px 16px;
  border-radius:var(--radius-sm);
  background:var(--fill);
  font-size:20px;
}
</style>
