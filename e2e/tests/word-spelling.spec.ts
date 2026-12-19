import {test,expect,type Page} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {spellingLesson,spellingOutcomes,type Attempt,type RecallExercise} from '../../frontend/src/learning';
import {readFileSync} from 'node:fs';

const catalog:RecallExercise[]=JSON.parse(readFileSync(new URL('../../backend/content/word-spelling.json',import.meta.url),'utf8'));
const known=Date.parse('2026-07-14T12:00:00Z');

function attempt(word:string,submitted:string,daysAgo:number,exerciseId?:string,assistance:Attempt['assistance']='none'):Attempt {
  const date=new Date(known-daysAgo*86400000).toISOString();
  return {
    id:randomUUID(),session:randomUUID(),date,day:date.slice(0,10),hour:12,locale:'en',word,submitted,exerciseId,
    exercise:'spelling',assistance,correct:word===submitted,standard:'default',
  };
}

test.use({storageState:{cookies:[],origins:[]}});

test('separates delayed spelling, recurring mistakes and new-word checks',()=>{
  const history=[
    attempt('photo','foto',10,'recall_en_photo'),
    attempt('photo','photo',2,'recall_en_photo','copy'),
    attempt('photo','foto',0,'recall_en_photo'),
    attempt('phone','phone',2,'recall_en_phone'),
    attempt('night','night',2,'recall_en_night'),
    attempt('light','light',2,'recall_en_light'),
  ];
  expect(spellingLesson(history,catalog,[],'en',known).at(-1)?.word).toBe('tight');
  const checked=[...history,attempt('tight','tight',0,'recall_en_tight')];
  const results=spellingOutcomes(checked,catalog,'2026-07-14');
  expect(results).toMatchObject({total:1,correct:0,recurring:1,checks:[{word:'tight',correct:true}]});
  expect(spellingLesson(checked,catalog,[],'en',known).map(w=>w.word)).not.toContain('tight');
});

async function submit(page:Page,word:string) {
  await page.getByLabel('Your spelling').fill(word);
  await page.getByRole('button',{name:'Check',exact:true}).click();
  await expect(page.locator('.save-status')).toContainText('Progress saved');
}

test('default practice hides studied words, returns them later and keeps grammar available',async({page})=>{
  await page.setViewportSize({width:375,height:812});
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Spell words you already know'})).toBeVisible();
  await page.getByRole('button',{name:'Start spelling practice'}).click();
  await expect(page.locator('#recall-prompt')).toContainText('needed or required');
  await page.getByRole('button',{name:'Study the spelling'}).click();
  await expect(page.getByText('It is necessary to show your ticket.')).toBeVisible();
  await expect(page.getByLabel('Your spelling')).toHaveCount(0);
  await page.getByRole('button',{name:'Hide the word and continue'}).click();
  await expect(page.locator('#recall-prompt')).toContainText('certainly');
  await page.getByRole('button',{name:'Skip this word'}).click();
  await page.getByRole('button',{name:'Skip this word'}).click();
  await expect(page.locator('#recall-prompt')).toContainText('needed or required');
  await submit(page,'necessary');
  const answers=await page.evaluate(()=>JSON.parse(localStorage.getItem('st-learning')!).guest.attempts);
  expect(answers).toMatchObject([{exercise:'spelling',exerciseId:'recall_en_necessary',correct:true,assistance:'copy'}]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(375);
  await page.getByRole('button',{name:'End lesson'}).click();
  await page.getByRole('combobox',{name:'Practice mode'}).selectOption('grammar');
  await expect(page.locator('#exercise-prompt')).toBeVisible();
});

test('saved misspellings come first and Spanish accents are scored',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('st-extra-words',JSON.stringify([{word:'café',locale:'es',misspell:true}])));
  await page.goto('/');
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('st-curriculum'))).not.toBeNull();
  await page.getByLabel('Word language').selectOption('es');
  await page.getByRole('button',{name:'Start spelling practice'}).click();
  await expect(page.locator('#recall-prompt')).toHaveAttribute('lang','es');
  await expect(page.locator('#recall-prompt')).toContainText('granos tostados');
  await submit(page,'cafe');
  await expect(page.locator('.answer-explanation')).toContainText('tilde');
  await expect(page.locator('.correction')).toContainText('café');
  await page.getByRole('button',{name:'Try again',exact:true}).click();
  await submit(page,'café');
  const answers=await page.evaluate(()=>JSON.parse(localStorage.getItem('st-learning')!).guest.attempts);
  expect(answers).toMatchObject([
    {locale:'es',word:'café',correct:false,assistance:'none'},
    {locale:'es',word:'café',correct:true,assistance:'retry'},
  ]);
});
