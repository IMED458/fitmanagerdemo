/** Run: node scripts/test-coaching.mjs — offline smoke test of the coaching extension. */
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
const code=readFileSync(new URL('../assets/js/coaching.js',import.meta.url),'utf8');

let next=0;
const collections={
  coaching_meta:{demo_seed_v2:{}}, // keep the sample activity out of the counts below
  members:{
    member_demo:{firstName:'ლუკა',lastName:'მაისურაძე',memberCode:'1001',trainerId:'trainer_demo',trainerServiceEnabled:true},
    member_eka:{firstName:'ნინო',lastName:'ჯაფარიძე',memberCode:'1002',trainerId:'trainer_eka',trainerServiceEnabled:true},
    member_no:{firstName:'გიორგი',trainerId:null,trainerServiceEnabled:false}
  }
};
const listeners=[];
const store={
  list(name){return Object.entries(collections[name]||{}).map(([id,data])=>({id,data:JSON.parse(JSON.stringify(data))}));},
  get(name,id){const x=collections[name]?.[id];return x===undefined?null:JSON.parse(JSON.stringify(x));},
  set(name,id,doc){(collections[name]??={})[id]=JSON.parse(JSON.stringify(doc));for(const cb of listeners)cb(name);},
  add(name,doc){const id=`test_${++next}`;this.set(name,id,doc);return id;},
  remove(name,id){delete collections[name]?.[id];for(const cb of listeners)cb(name);},
  subscribe(fn){listeners.push(fn);return()=>listeners.splice(listeners.indexOf(fn),1);}
};
const events={};
let editorForm=null;
const document={
  addEventListener(name,fn){events[name]=fn;},
  getElementById(){return null;},
  querySelectorAll(){return [];},
  querySelector(selector){return selector==='[data-co-form="plan"]'||selector==='[data-co-form="food-plan"]'?editorForm:null;},
  createElement(){return {style:{},remove(){},textContent:'',addEventListener(){},querySelector(){return {focus(){}};}};},
  body:{appendChild() {}}
};
const window={FMStore:store};
runInNewContext(code,{window,document,console,Date,Math,JSON,Number,Array,Object,String,
  setTimeout(fn){fn();},confirm(){return true;},crypto:{},createImageBitmap:async()=>null});
const c=window.FMCoaching;
assert.ok(c,'Coaching module registered');
assert.equal(store.list('coaching_training_plans').length,1,'Example program seeded');
assert.equal(store.list('coaching_nutrition_plans').length,1,'Example meal plan seeded');
assert.equal(store.list('coaching_measurements').length,2,'Example weight history seeded');

let refreshCount=0;
c.setContext({role:'trainer',trainerId:'trainer_demo',clients:[{id:'member_demo',...store.get('members','member_demo')}],refresh(){refreshCount++;}});
for(const [tab,expected] of [
  ['coach-programs','ვარჯიშის პროგრამები'],['coach-nutrition','კვების პროგრამები'],
  ['coach-progress','პროგრესის კონტროლი'],['coach-checkins','კვირის შეფასებები'],
  ['coach-messages','პირადი მიმოწერა']]){
  const html=c.render(tab);assert.ok(html.includes(expected),`trainer ${tab} renders`);assert.ok(html.length>300);
}
assert.ok(c.overview('trainer',{trainerId:'trainer_demo',clients:[{id:'member_demo'}]}).includes('პერსონალური პროგრამები'));
assert.ok(c._debug.authorizedMember('member_demo'),'Assigned member permitted');
assert.ok(!c._debug.authorizedMember('member_eka'),'Other trainer member denied');

const input=value=>({value:String(value)});
const node=map=>({querySelector(s){return map[s]||null;},querySelectorAll(s){return map[s]||[];}});
function click(act,extra={}){
  const btn={dataset:{coAction:act,...extra}};
  events.click({target:{closest(){return btn;}},preventDefault(){}});
}
click('new-plan');
const exRow=node({'[data-ex-name]':input('ჩაჯდომა'), '[data-ex-sets]':input(3), '[data-ex-reps]':input('12'),
  '[data-ex-rest]':input(90),'[data-ex-rpe]':input(7)});
const dayRow=node({'[data-d-name]':input('ფეხის დღე'),'.co-ex-row':[exRow],'[data-ex-note]':[input('მსუბუქი დატვირთვა')]});
editorForm={dataset:{coForm:'plan'},elements:{planTitle:input('ახალი საბაზისო პროგრამა'),planGoal:input('ზოგადი ფიტნესი'),planWeeks:input(6)},
  querySelectorAll(s){return s==='.co-day-editor'?[dayRow]:[];},querySelector(){return null;},closest(){return editorForm;}};
events.submit({target:editorForm,preventDefault(){}});
await new Promise(resolve=>setImmediate(resolve));
assert.equal(store.list('coaching_training_plans').length,2,'Trainer can save a program');
assert.equal(c._debug.activePlan('member_demo','trainer_demo').title,'ახალი საბაზისო პროგრამა','New program becomes active');
assert.equal(c._debug.activePlan('member_demo','trainer_demo').days[0].exercises[0].sets,3,'Program exercise payload preserved');

click('new-food-plan');
const foodRow=node({'[data-food-name]':input('ლობიო მოხარშული'),'[data-food-grams]':input(200),
  '[data-food-calories]':input(254),'[data-food-protein]':input(17.4),'[data-food-carbs]':input(45.6),'[data-food-fats]':input(1)});
const mealRow=node({'[data-meal-name]':input('სადილი'),'[data-meal-time]':input('14:00'),'.co-food-row':[foodRow]});
editorForm={dataset:{coForm:'food-plan'},elements:{foodTitle:input('ქართული კვების გეგმა'),foodCalories:input(1900),
  foodProtein:input(100),foodCarbs:input(210),foodFats:input(60),foodWater:input(2300),foodNotes:input('მაგალითი')},
  querySelectorAll(s){return s==='.co-meal-editor'?[mealRow]:[];},querySelector(){return null;},closest(){return editorForm;}};
events.submit({target:editorForm,preventDefault(){}});
await new Promise(resolve=>setImmediate(resolve));
assert.equal(c._debug.records('foodPlans','member_demo','trainer_demo').length,2,'Trainer can save a meal plan');
assert.equal(c._debug.records('foodPlans','member_demo','trainer_demo')[0].meals[0].items[0].name,'ლობიო მოხარშული');
editorForm=null;

c.setContext({role:'member',memberId:'member_demo',trainerId:'trainer_demo',member:store.get('members','member_demo'),refresh(){refreshCount++;}});
for(const [tab,expected] of [
  ['coach-today','ჩემი დღე'],['coach-plan','ვარჯიშის გეგმა'],['coach-food','კვება და დღიური'],
  ['coach-progress','წონა და პროგრესი'],['coach-checkins','კვირის შეფასება'],['coach-messages','პირადი მიმოწერა']]){
  const html=c.render(tab);assert.ok(html.includes(expected),`member ${tab} renders`);assert.ok(html.length>300);
}
assert.ok(c.render('coach-today').includes('co-stat-value-text">შესასრულებელია'),'Long workout status gets compact responsive typography');

async function submit(name,values={},extra={}){
  const form={dataset:{coForm:name,...extra},elements:Object.fromEntries(Object.entries(values).map(([k,v])=>[k,{value:String(v)}])),
    querySelector(){return null;},reset(){},closest(selector){return selector==='form[data-co-form]'?form:null;}};
  events.submit({target:form,preventDefault(){}});
  await new Promise(resolve=>setImmediate(resolve));
}
await submit('habits',{waterMl:1900,sleepHours:7.5,steps:6500,activityMinutes:50});
assert.equal(store.list('coaching_habits')[0].data.waterMl,1900,'Member habit saving');
await submit('checkin',{energy:4,adherence:5,sleep:8,weight:82,note:'კარგად წავიდა'});
assert.equal(store.list('coaching_checkins').length,1,'Member submitted weekly check-in');
await submit('message',{text:'გამარჯობა ტრენერო'});
assert.equal(store.list('coaching_messages')[0].data.from,'member','Member chat saving');
await submit('food-log',{foodName:'ვაშლი',foodGrams:150,foodLogCalories:78,foodLogProtein:.5,foodLogCarbs:21,foodLogFats:.3,foodDate:new Date().toISOString().slice(0,10)});
assert.equal(store.list('coaching_food_logs')[0].data.name,'ვაშლი','Food diary saving');

c.setContext({role:'trainer',trainerId:'trainer_demo',clients:[{id:'member_demo',...store.get('members','member_demo')}],refresh(){refreshCount++;}});
assert.ok(c.render('coach-checkins').includes('კარგად წავიდა'),'Trainer sees member check-in');
assert.ok(c.render('coach-messages').includes('გამარჯობა ტრენერო'),'Trainer sees member message');
const check=store.list('coaching_checkins')[0];
await submit('reply',{reply:'შესანიშნავი პროგრესია'},{id:check.id});
assert.equal(store.get('coaching_checkins',check.id).reply,'შესანიშნავი პროგრესია','Trainer check-in response saved');

c.setContext({role:'trainer',trainerId:'trainer_eka',clients:[{id:'member_eka',...store.get('members','member_eka')}],refresh(){}});
assert.ok(!c._debug.authorizedMember('member_demo'),'Cross-trainer access remains closed');
assert.ok(!c.render('coach-messages').includes('გამარჯობა ტრენერო'),'Other trainer cannot read chat');

c.setContext({role:'member',memberId:'member_no',trainerId:null,member:store.get('members','member_no'),refresh(){}});
assert.ok(c.render('coach-plan').includes('ტრენერი ჯერ არ არის მინიჭებული'),'Unassigned member receives a helpful empty state');
console.log('PASS  Coaching extension: 11 screens, demo seed, both plan editors, cross-role updates, member access rules, 4 forms and trainer reply.');
