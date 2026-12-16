import { expect, test } from 'bun:test';
import { loadCurriculum, gradeExercise } from './curriculum.ts';

const {skills,exercises,recall}=loadCurriculum();

test('the writing pilot has unique, complete, word-sized exercises and explicit lessons',()=>{
  expect(exercises.length).toBeGreaterThanOrEqual(30);
  expect(new Set(exercises.map(e=>e.exerciseId)).size).toBe(exercises.length);
  expect(new Set(skills.map(s=>s.id)).size).toBe(skills.length);
  for(const skill of skills) {
    expect(skill.rule.length).toBeGreaterThan(30);
    expect(skill.examples).toHaveLength(2);
    expect(exercises.filter(e=>e.skill===skill.id).length).toBeGreaterThanOrEqual(10);
  }
  for(const e of exercises) {
    expect(skills.some(s=>s.id===e.skill)).toBe(true);
    expect(e.locale).toBe('en');
    expect(e.word.length).toBeLessThanOrEqual(50);
    expect(e.word).toMatch(/^[\p{L}’']+$/u);
    expect(e.difficulty).toBeGreaterThanOrEqual(1);
    expect(e.difficulty).toBeLessThanOrEqual(5);
    expect(e.explanation.length).toBeGreaterThan(30);
    expect(e.contrast.length).toBeGreaterThan(20);
    expect(e.hint.length).toBeGreaterThan(10);
    expect(gradeExercise(e,e.word)).toBe(true);
    for(const variant of e.variants??[]) expect(gradeExercise(e,variant)).toBe(true);
    if(e.kind==='correct_word') {
      expect(e.incorrect).toBeTruthy();
      expect(e.prompt).toContain(e.incorrect!);
      expect(gradeExercise(e,e.incorrect!)).toBe(false);
    } else expect(e.prompt).toContain('___');
  }
});

test('word-spelling cues hide answers and reserve new words for taught patterns',()=>{
  const ids=[...recall,...exercises].map(e=>e.exerciseId);
  expect(new Set(ids).size).toBe(ids.length);
  expect(new Set(recall.map(e=>e.locale+':'+e.word.toLowerCase())).size).toBe(recall.length);
  for(const locale of ['en','de','es']) expect(recall.filter(e=>e.locale===locale).length).toBeGreaterThanOrEqual(6);
  for(const e of recall) {
    expect(e.prompt.toLowerCase()).not.toContain(e.word.toLowerCase());
    expect(e.sample).toContain(e.word);
    expect(gradeExercise(e,e.word.normalize('NFD'))).toBe(true);
    if(e.check) expect(recall.filter(w=>w.locale===e.locale && w.skill===e.skill && !w.check).length).toBeGreaterThanOrEqual(2);
  }
  const cafe=recall.find(e=>e.word==='café')!;
  expect(gradeExercise(cafe,'cafe')).toBe(false);
});

test('exercise grading permits typography and regional spellings without discarding meaningful punctuation or case',()=>{
  const dont=exercises.find(e=>e.word==="don't")!;
  expect(gradeExercise(dont,'  DON’T  ')).toBe(true);
  expect(gradeExercise(dont,'dont')).toBe(false);
  expect(gradeExercise(dont,"don't.")).toBe(false);
  const im=exercises.find(e=>e.word==="I'm")!;
  expect(gradeExercise(im,'I’m')).toBe(true);
  expect(gradeExercise(im,"i'm")).toBe(false);
  const colour=exercises.find(e=>e.word==='colour')!;
  expect(gradeExercise(colour,'color')).toBe(true);
  expect(gradeExercise(colour,'colour')).toBe(true);
  expect(gradeExercise(colour,'colur')).toBe(false);
  expect(gradeExercise(dont,'<script>alert(1)</script>')).toBe(false);
});
