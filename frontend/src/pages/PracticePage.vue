<script setup lang="ts">
import { ref, watch, nextTick } from 'vue'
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
  showFirstLessonInvite, firstLessonRequested, firstLessonReady, firstLessonCount, startFirstLesson, skipFirstLesson,
  spellingLocale, openWordSpelling, openGrammar, startWordSpelling, canStartWordSpelling, currentRecall, studying, finishWordStudy,
} = useSpellingApp()
const practiceMain=ref<HTMLElement|null>(null)
const welcomeHeading=ref<HTMLElement|null>(null)
const spellingInput=ref<HTMLInputElement|null>(null)
const lessonButton=ref<HTMLButtonElement|null>(null)
const lessonSummary=ref<HTMLElement|null>(null)
watch([currentExercise, currentRecall, feedback, lessonSkill, studying, ()=>lesson.value?.position, ()=>lesson.value?.teaching],async()=>{
  await nextTick()
  if(lesson.value?.teaching) lessonButton.value?.focus()
  else if(feedback.value==='idle' && !studying.value && !showFirstLessonInvite.value) spellingInput.value?.focus({preventScroll:true})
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
  <main id="center" ref="practiceMain" class="practice-view" :class="{'first-lesson-active':lesson?.first}" :aria-label="t('practice')" tabindex="-1">
    <div class="practice-workspace">
      <section v-if="showFirstLessonInvite" class="panel first-lesson-card" aria-labelledby="first-lesson-welcome">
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
      <section v-if="lesson?.first && !lesson.complete" class="panel first-lesson-bar" :aria-label="t('firstLesson')">
        <p role="status">{{ lesson.teaching ? t('firstLessonRuleStep') : retrying ? t('firstLessonReviewStep') : `${t('firstLessonQuestion')} ${lesson.position+1}/${firstLessonCount}` }}</p>
        <button class="link" @click="leaveFirstLesson">{{ t('skipOnboarding') }}</button>
      </section>
      <section v-if="drill==='spell' && !lesson && !showFirstLessonInvite" class="panel learning-panel" aria-labelledby="word-spelling-heading">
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
      <section v-if="lesson?.kind==='spelling' && !lesson.complete" class="panel learning-panel">
        <div class="lesson-heading">
          <div><h2>{{ t('wordSpelling') }}</h2><p class="muted">{{ langName(spellingLocale) }}</p></div>
          <button class="link" @click="openWordSpelling">{{ t('leaveLesson') }}</button>
        </div>
        <p role="status">{{ lesson.position+1 }} / {{ lesson.items.length }}</p>
      </section>
      <section v-else-if="!lesson?.first && lesson?.kind!=='spelling' && drill!=='spell' && (drill!=='misspells' || lesson)" class="panel learning-panel">
        <div class="lesson-heading"><div><h2>{{ t('dailyLesson') }}</h2><p class="muted">{{ langName(contentLocale) }} · {{ t('lessonNote') }}</p></div><strong>{{ dueCount }} {{ t('due') }}</strong></div>
        <div class="lesson-actions"><button class="small" @click="startLesson()" :disabled="!displayWords.length || !!lesson && !lesson.complete">{{ t('startDaily') }}</button><button class="small secondary" @click="startLesson(true)" :disabled="!displayWords.length || !!lesson && !lesson.complete">{{ t('weakSpots') }}</button><button class="link" @click="manualPractice">{{ t('manual') }}</button></div>
        <p v-if="lesson && !lesson.complete" class="lesson-progress" role="status">{{ lesson.position+1 }} / {{ lesson.items.length }} <button class="link" @click="manualPractice">{{ t('leaveLesson') }}</button></p>
        <p v-if="lesson?.focus && !lesson.complete" class="muted">{{ t('practiceFocus') }}: {{ lesson.focus }} · {{ t('patternNote') }}</p>
      </section>
      <section v-if="lesson?.first && lesson.complete" ref="lessonSummary" class="panel lesson-summary first-lesson-card" aria-labelledby="first-lesson-recap" tabindex="-1">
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
      <section v-else-if="lesson?.kind==='spelling' && lesson.complete" ref="lessonSummary" class="panel lesson-summary" role="status" tabindex="-1">
        <h2>{{ t('lessonComplete') }}</h2>
        <p>{{ lessonFirsts.filter(a=>a.correct).length }}/{{ lessonFirsts.length }} {{ t('recallSummary') }} · {{ lessonAnswers.filter(a=>!eligible(a)).length }} {{ t('studySummary') }}</p>
        <div class="lesson-actions">
          <button class="small" @click="openWordSpelling">{{ t('wordSpelling') }}</button>
          <button class="small secondary" @click="view='stats'">{{ t('statistics') }}</button>
        </div>
      </section>
      <section v-else-if="lesson?.complete" ref="lessonSummary" class="panel lesson-summary" role="status" tabindex="-1">
        <h2>{{ t('lessonComplete') }}</h2>
        <p>{{ lesson.items.length }} {{ t('answered') }} · {{ lessonFirsts.filter(a=>a.correct).length }}/{{ lessonFirsts.length }} {{ t('recallSummary') }} · {{ lessonAnswers.filter(a=>!eligible(a)).length }} {{ t('studySummary') }}</p>
        <p>{{ t('reviewNeeded') }}: {{ lessonNeedsReview.map(r=>r.word).join(', ') || '—' }}</p>
        <p>{{ locale==='es' ? 'Recuerdo con retraso' : 'Delayed recall' }}: {{ lessonDelayed.map(a=>a.word).join(', ') || '—' }}</p>
        <p>{{ t('firstNewItems') }}: {{ lessonTransfer.map(a=>a.word).join(', ') || '—' }}</p>
        <p>{{ t('nextReview') }}: {{ nextReview ? new Date(nextReview).toLocaleString(locale) : '—' }}</p>
        <button class="small" @click="manualPractice">{{ t('manual') }}</button>
      </section>
      <section v-if="!lesson?.complete" class="panel practice-session">
        <div v-if="!lesson" class="nav" :aria-label="t('mode')">
          <button :class="{active:drill==='spell'}" :aria-pressed="drill==='spell'" @click="openWordSpelling">{{ t('wordSpelling') }}</button>
          <button v-if="drill==='correct'" class="active" aria-pressed="true" @click="writingPractice">{{ t('correctSpelling') }}</button>
          <button :class="{active:drill==='grammar'}" :aria-pressed="drill==='grammar'" @click="openGrammar">{{ t('grammarUsage') }}</button>
          <button :class="{active:['seq','rand','weak','repeat'].includes(drill)}" :aria-pressed="['seq','rand','weak','repeat'].includes(drill)" @click="!['seq','rand','weak','repeat'].includes(drill) && manualPractice()">{{ t('wordDrills') }}</button>
          <button :class="{active:drill==='misspells'}" :aria-pressed="drill==='misspells'" @click="practiceMisspells">{{ t('yourMisspells') }}</button>
        </div>
        <template v-if="drill==='misspells' && !lesson">
          <MisspellEditor :key="authUser" />
          <button v-if="displayWords.length" class="small secondary" @click="openWordSpelling">{{ t('reviewInWordSpelling') }}</button>
        </template>
        <div v-if="displayWords.length && !lesson && ['seq','rand','weak','repeat'].includes(drill)" class="nav" :aria-label="t('wordDrills')">
          <button :class="{active: drill==='seq'}" @click="drill='seq'">{{ t('seqMode') }}</button>
          <button :class="{active: drill==='rand'}" @click="drill='rand'">{{ t('randMode') }}</button>
          <button :class="{active: drill==='weak'}" @click="drill='weak'" :disabled="!weakUnlocked" :title="weakUnlocked ? '' : t('weakLocked')">{{ t('weakMode') }}</button>
          <button :class="{active: drill==='repeat'}" @click="drill='repeat'">{{ t('repeatMode') }}</button>
        </div>
        <p v-if="(drill==='correct' || drill==='grammar') && !lesson" class="muted">{{ t('writingIntro') }}</p>
        <p v-if="!weakUnlocked && !lesson && ['seq','rand','weak','repeat'].includes(drill)" class="muted" style="font-size:13px">{{ t('weakLocked') }} ({{ seenCount }}/{{ displayWords.length }})</p>
        <template v-if="drill==='spell' && !lesson"></template>
        <template v-else-if="(drill==='correct' || drill==='grammar') && curriculumLoading && !displayWords.length">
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
    </div>
    <div v-if="!lesson?.first && lesson?.kind!=='spelling'" class="list-toggle">
      <button class="link" @click="showList = !showList">{{ showList ? t('hide') : t('manage') }} {{ t('wordList') }} ({{ savedWords.length }})</button>
    </div>
    <WordManager v-if="showList && !lesson?.first && lesson?.kind!=='spelling'" />
    <section v-if="!lesson?.first && lesson?.kind!=='spelling'" class="panel word-packs">
      <template v-if="curriculum.skills.length">
        <h3>{{ t('practiceSkill') }}</h3>
        <p class="muted">{{ t('pilotNote') }}</p>
        <div class="skill-choices"><button v-for="skill in curriculum.skills" :key="skill.id" class="small" @click="practiceSkill(skill.id)" :disabled="!!lesson && !lesson.complete">{{ skill.name }}</button></div>
      </template>
      <h3>{{ t('packs') }}</h3>
      <p v-if="activePackId" class="muted" style="margin:0 0 12px">{{ t('using') }}: <strong>{{ activePackId }}</strong></p>
      <p v-if="packsLoading" class="muted">{{ t('loadingPacks') }}</p>
      <p v-else-if="packsError" class="muted">{{ packsError }}</p>
      <p v-else-if="!packs.length" class="muted">{{ t('packsEmpty') }}</p>
      <div v-else style="display:flex; flex-direction:column; gap:8px">
        <div v-for="p in packs" :key="p.id" class="pack-row" :class="{active: activePackId===p.id}">
          <div style="flex:1; min-width:0">
            <strong>{{ langName(p.locale) }}</strong>
            <span class="muted"> · {{ p.name }} · {{ p.count }} {{ t('wordsLabel') }} · {{ t('difficulty') }} {{ diffLabel(p) }}</span>
          </div>
          <button class="small" @click="usePack(p)" :disabled="packApplying===p.id || activePackId===p.id && !lesson">{{ packApplying===p.id ? t('loadingPack') : t('usePack') }}</button>
        </div>
      </div>
    </section>
  </main>
</template>

<style scoped>
#center.practice-view.first-lesson-active { grid-template-columns:minmax(0,720px); justify-content:center; }
.first-lesson-card {
  display:flex;
  flex-direction:column;
  gap:12px;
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
