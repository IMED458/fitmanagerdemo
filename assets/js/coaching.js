/*
 * Fit Manager Coaching — staff-trainer / assigned-member extension.
 * The existing demo database is browser-local. This module intentionally uses
 * the same FMStore rather than establishing a second, incompatible store.
 * Existing membership, payment, QR and calendar flows are left untouched.
 */
(function () {
  'use strict';
  const store = window.FMStore;
  if (!store) return;

  const DB = {
    plans:'coaching_training_plans', foodPlans:'coaching_nutrition_plans',
    profiles:'coaching_profiles', workouts:'coaching_workout_logs', foods:'coaching_food_logs',
    habits:'coaching_habits', measures:'coaching_measurements', checkins:'coaching_checkins',
    photos:'coaching_photos', messages:'coaching_messages', templates:'coaching_templates'
  };
  const GOALS = ['წონის კლება','კუნთოვანი მასის ზრდა','ფორმის შენარჩუნება','გამძლეობა','ძალის განვითარება','ზოგადი ფიტნესი'];
  const EXERCISES = [
    'ჩაჯდომა შტანგით','გობლეტ ჩაჯდომა','ფეხის პრესი','ლანჯი','რუმინული ამოწევა','კლასიკური ამოწევა',
    'წვივის აწევა','ბარძაყის მოხრა ტრენაჟორზე','ბარძაყის გაშლა ტრენაჟორზე','ჟიმი შტანგით','ჰანტელებით ჟიმი',
    'ზედა ბლოკის ჩამოქაჩვა','ჰორიზონტალური მოქაჩვა','ერთი ხელით ჰანტელის მოქაჩვა','აზიდვა','მხრების ჟიმი',
    'გვერდითი აწევა ჰანტელებით','ბიცეფსის მოხრა','ტრიცეფსის გაშლა','პლანკა','მუცლის პრესი','ველოსიპედი',
    'სარბენი ბილიკი','ნიჩბოსნობის ტრენაჟორი','ელიფსური ტრენაჟორი','ბარპი','გაჭიმვა','ფერმერის სიარული'
  ];
  const FOOD_CATALOG = [
    ['ქათმის ფილე',165,31,0,3.6],['საქონლის ხორცი',217,26,0,12],['ინდაურის ფილე',135,29,0,1.5],
    ['კვერცხი',143,13,1.1,9.5],['სიომგა',208,20,0,13],['თინუსი',116,26,0,1],
    ['ბრინჯი მოხარშული',130,2.7,28,0.3],['წიწიბურა მოხარშული',92,3.4,20,0.6],
    ['შვრია',389,17,66,7],['კარტოფილი მოხარშული',87,1.9,20,0.1],
    ['პური',265,9,49,3.2],['ხაჭო',98,11,3.4,4.3],['იოგურტი უშაქრო',61,3.5,4.7,3.3],
    ['მაწონი',62,3.4,4.6,3.4],['სულგუნი',286,20,1,23],['ლობიო მოხარშული',127,8.7,22.8,0.5],
    ['ბანანი',89,1.1,23,0.3],['ვაშლი',52,0.3,14,0.2],['კიტრი',15,0.7,3.6,0.1],
    ['პომიდორი',18,0.9,3.9,0.2],['ავოკადო',160,2,8.5,14.7],['ნიგოზი',654,15,14,65],
    ['ზეითუნის ზეთი',884,0,0,100],['ხაჭაპური',300,12,30,15],['აჯაფსანდალი',75,2,9,4]
  ];
  let ctx = { role:'trainer', trainerId:null, memberId:null, clients:[], member:null, refresh:null };
  let ui = { clientId:null, messageClientId:null, templateMode:false };
  let planDraft = null;
  let foodDraft = null;
  let rerenderQueued = false;
  const deep = obj => JSON.parse(JSON.stringify(obj));
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = (v, fallback=0) => Number.isFinite(Number(v)) && v!=='' && v!=null ? Number(v) : fallback;
  // Formatted by hand: several browsers ship without Georgian (ka-GE) locale data.
  const MONTHS = ['იან','თებ','მარ','აპრ','მაი','ივნ','ივლ','აგვ','სექ','ოქტ','ნოე','დეკ'];
  const fixed = (v, places=0) => { const [i,d]=String(Number(num(v).toFixed(places))).split('.'); return i.replace(/\B(?=(\d{3})+$)/g,' ')+(d?'.'+d:''); };
  const signed = v => `${v>0?'+':''}${fixed(v,1)}`;
  const today = () => ymd(new Date());
  function ymd(date) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; }
  function shortDate(v) { if (!v) return '—'; const d = new Date(`${String(v).slice(0,10)}T12:00:00`); return Number.isNaN(+d) ? '—' : `${d.getDate()} ${MONTHS[d.getMonth()]}`; }
  function dateTime(v) { if(!v)return '—'; const d=new Date(v); return `${shortDate(ymd(d))} · ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; }
  const daysSince = v => v ? Math.round((new Date(`${today()}T12:00:00`)-new Date(`${String(v).slice(0,10)}T12:00:00`))/86400000) : Infinity;
  const stamp=()=>new Date().toISOString();
  const rows = (key) => store.list(DB[key]).map(r=>({id:r.id,...r.data}));
  function records(key, memberId, trainerId) {
    return rows(key).filter(r=>(!memberId || r.memberId===memberId) && (!trainerId || r.trainerId===trainerId))
      .sort((a,b)=>sortKey(b).localeCompare(sortKey(a)));
  }
  function sortKey(r){return `${r.date||r.updatedAt||r.createdAt||''}|${r.createdAt||''}`;}
  const latest=(key,m,t)=>records(key,m,t)[0];
  const activePlan=(m,t)=>records('plans',m,t).find(r=>r.active!==false);
  const activeFoodPlan=(m,t)=>records('foodPlans',m,t).find(r=>r.active!==false);
  const clientName=(m)=>[m?.firstName,m?.lastName].filter(Boolean).join(' ')||'წევრი';
  function authorizedMember(memberId) {
    if (!memberId) return false;
    const member = store.get('members',memberId);
    if (!member?.trainerServiceEnabled || !member.trainerId) return false;
    if (ctx.role==='member') return ctx.memberId===memberId && member.trainerId===ctx.trainerId;
    return member.trainerId===ctx.trainerId && (ctx.clients||[]).some(c=>c.id===memberId);
  }
  function selectedClient() {
    const candidates=ctx.clients||[];
    if (!candidates.some(c=>c.id===ui.clientId)) ui.clientId=candidates[0]?.id||null;
    return candidates.find(c=>c.id===ui.clientId)||null;
  }
  function currentMemberId() { return ctx.role==='member'?ctx.memberId:selectedClient()?.id; }
  function memberTrainer() { return ctx.role==='member'?ctx.trainerId:ctx.trainerId; }
  function linked() { return authorizedMember(currentMemberId()); }
  function requireAuthorized(memberId) {if (!authorizedMember(memberId)) throw Error('ამ წევრის მონაცემებზე წვდომა არ გაქვთ');}
  function assertTrainer() {if(ctx.role!=='trainer'||!ctx.trainerId) throw Error('ოპერაცია მხოლოდ კლუბის ტრენერს შეუძლია');}
  function assertMember() {if(ctx.role!=='member'||!ctx.memberId) throw Error('ოპერაცია მხოლოდ წევრს შეუძლია');}
  function safeCall(fn) {try {fn();} catch(e) {console.error('[coaching]',e);toast(e.message||'ოპერაცია ვერ შესრულდა',true);}}
  function toast(message,error=false) {
    $('co-toast')?.remove();
    const n=document.createElement('div');n.id='co-toast';n.className='co-toast';n.textContent=message;
    n.setAttribute?.('role',error?'alert':'status');
    n.style.cssText=`position:fixed;bottom:26px;left:50%;transform:translateX(-50%);z-index:10001;background:${error?'#9f1239':'#155e47'};color:#fff;padding:13px 20px;border-radius:12px;box-shadow:0 15px 40px #0008;font-size:14px;max-width:90vw;`;
    document.body.appendChild(n);setTimeout(()=>n.remove(),3600);
  }
  function put(key,doc,id) {if(id) store.set(DB[key],id,doc);else store.add(DB[key],doc);}
  function remove(key,id) {store.remove(DB[key],id);}
  function field(label,name,value='',type='text',attrs='') {
    return `<div class="co-field"><label for="co-${esc(name)}">${label}</label><input id="co-${esc(name)}" name="${esc(name)}" type="${type}" value="${esc(value)}" ${attrs}></div>`;
  }
  function selectField(label,name,options,value='',attrs='') {
    return `<div class="co-field"><label for="co-${esc(name)}">${label}</label><select id="co-${esc(name)}" name="${esc(name)}" ${attrs}>${options.map(o=>{const v=Array.isArray(o)?o[0]:o;const text=Array.isArray(o)?o[1]:o;return `<option value="${esc(v)}" ${String(v)===String(value)?'selected':''}>${esc(text)}</option>`}).join('')}</select></div>`;
  }
  function textArea(label,name,value='',placeholder='') {return `<div class="co-field"><label for="co-${esc(name)}">${label}</label><textarea id="co-${esc(name)}" name="${esc(name)}" placeholder="${esc(placeholder)}">${esc(value)}</textarea></div>`;}
  function action(label,act,cls='co-btn',attrs='') {return `<button type="button" class="${cls}" data-co-action="${act}" ${attrs}>${label}</button>`;}
  function heading(title,subtitle,buttons='',kicker='პერსონალური ვარჯიში') {return `<div class="co-head"><div><span class="co-kicker">${kicker}</span><h2>${title}</h2><p>${subtitle}</p></div>${buttons?`<div class="co-actions">${buttons}</div>`:''}</div>`;}
  function empty(title,detail='',icon='fa-clipboard-list') {return `<div class="co-empty"><i class="fas ${icon}"></i><strong style="color:#e7edf6">${title}</strong>${detail?`<div style="margin-top:5px;font-size:13px;">${detail}</div>`:''}</div>`;}
  function section(title,content) {return `<div class="co-section"><div class="co-section-title">${title}</div>${content}</div>`;}
  function stat(label,value,foot='') {
    const textValue=/[ა-ჰ]/u.test(String(value));
    return `<div class="co-card co-card-compact"><div class="co-stat-label">${label}</div><div class="co-stat-value${textValue?' co-stat-value-text':''}">${value}</div>${foot?`<div class="co-stat-foot">${foot}</div>`:''}</div>`;
  }
  function badge(text,kind='') {return `<span class="co-tag ${kind?'co-tag-'+kind:''}">${text}</span>`;}
  function clientSelector() {
    const chosen=selectedClient();
    if(!chosen) return empty('ტრენერზე მიბმული წევრები არ არის','წევრის მინიჭება ხდება Fit Manager-ის ადმინისტრაციულ პანელში.','fa-users');
    return `<div class="co-toolbar"><div class="co-field"><label for="co-client-picker">აირჩიეთ წევრი</label><select id="co-client-picker" data-co-change="client"><option value="">— აირჩიეთ —</option>${ctx.clients.map(c=>`<option value="${esc(c.id)}" ${c.id===chosen.id?'selected':''}>${esc(clientName(c))} · ${esc(c.memberCode||'')}${unread(c.id)?` · ${unread(c.id)} ახალი`:''}</option>`).join('')}</select></div>${badge('მხოლოდ ჩემი წევრები','green')}</div>`;
  }
  function memberGuard() {
    if(linked()) return '';
    return empty('ტრენერი ჯერ არ არის მინიჭებული','პერსონალური ვარჯიშისა და კვების გეგმის მისაღებად მიმართეთ კლუბის ადმინისტრაციას.','fa-user-tie');
  }
  function page(body) {return `<div class="co-shell anim-in">${body}</div>`;}
  // Measurements belong to the member, so reassigning a trainer must not wipe
  // the member's long-term weight history; access still uses current assignment.
  function weightPoints(m,t){return records('measures',m).filter(r=>num(r.weight)>0).sort((a,b)=>a.date.localeCompare(b.date));}
  function chart(points){
    if(!points.length) return empty('წონის მონაცემები ჯერ არ არის');
    if(points.length===1) return `<div class="co-note">პირველი მონაცემი: ${fixed(points[0].weight,1)} კგ (${shortDate(points[0].date)}). მეორე ჩანაწერის შემდეგ გრაფიკიც გამოჩნდება.</div>`;
    const values=points.slice(-12).map(p=>num(p.weight));let lo=Math.min(...values),hi=Math.max(...values);
    if(hi-lo<2){lo-=1;hi+=1}else{lo-=.7;hi+=.7;}
    const coords=values.map((v,i)=>({x:45+i*325/(values.length-1),y:160-(v-lo)/(hi-lo)*124}));
    const path=coords.map((p,i)=>`${i?'L':'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    return `<svg class="co-chart" viewBox="0 0 400 205" role="img" aria-label="წონის ისტორია კილოგრამებში">
      <path d="M45 36 H375 M45 98 H375 M45 160 H375" stroke="#30435b" stroke-dasharray="4 5" fill="none"/>
      <text x="4" y="40">${fixed(hi,1)}</text><text x="4" y="102">${fixed((hi+lo)/2,1)}</text><text x="4" y="164">${fixed(lo,1)}</text>
      <path d="${path}" fill="none" stroke="#12b981" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      ${coords.map(p=>`<circle cx="${p.x}" cy="${p.y}" r="4" fill="#34d399" stroke="#17283b" stroke-width="2"/>`).join('')}
      <text x="45" y="192">${esc(shortDate(points[Math.max(0,points.length-values.length)].date))}</text><text x="375" y="192" text-anchor="end">${esc(shortDate(points[points.length-1].date))}</text></svg>`;
  }
  function goalBar(profile,now){
    const start=num(profile?.startingWeight),target=num(profile?.targetWeight),current=num(now?.weight);
    if(!start||!target||!current||start===target)return '';
    const percent=Math.max(0,Math.min(100,Math.round((start-current)/(start-target)*100)));
    return `<div class="co-card"><div class="co-row-between"><div><h3>მიზნამდე პროგრესი</h3><div class="co-muted">საწყისი ${fixed(start,1)} კგ · ახლა ${fixed(current,1)} კგ · მიზანი ${fixed(target,1)} კგ</div></div><strong style="font-size:25px;color:#fff">${percent}%</strong></div><div class="co-progress-track" style="margin-top:16px;height:10px"><div class="co-progress-fill" style="width:${percent}%"></div></div></div>`;
  }

  // Carefully limited example content; never overwrites edits or creates a
  // coach/client relationship that the existing gym records did not assign.
  function seedExample() {
    if(store.get('coaching_meta','demo_seed_v1')) return;
    const m=store.get('members','member_demo');
    if(m?.trainerId==='trainer_demo'&&m.trainerServiceEnabled){
      const t='trainer_demo',id='member_demo',d=today();
      put('profiles',{memberId:id,trainerId:t,goal:'წონის კლება',height:178,targetWeight:76,startingWeight:83,activity:'საშუალო',limitations:'',notes:'საწყისი მონაცემები — სადემონსტრაციო',updatedAt:stamp()});
      put('plans',{memberId:id,trainerId:t,title:'საბაზისო ძალისა და კონდიციის გეგმა',goal:'ზოგადი ფიტნესი',weeks:4,active:true,
        days:[{name:'ორშაბათი · ზედა ტანი',exercises:[{name:'ჰანტელებით ჟიმი',sets:3,reps:'10–12',rest:90,rpe:7,note:''},{name:'ჰორიზონტალური მოქაჩვა',sets:3,reps:'10–12',rest:90,rpe:7,note:''},{name:'პლანკა',sets:3,reps:'30 წმ',rest:60,rpe:6,note:''}]},
        {name:'ოთხშაბათი · ქვედა ტანი',exercises:[{name:'გობლეტ ჩაჯდომა',sets:3,reps:'12',rest:90,rpe:7,note:''},{name:'რუმინული ამოწევა',sets:3,reps:'10',rest:90,rpe:7,note:''},{name:'ველოსიპედი',sets:1,reps:'15 წთ',rest:0,rpe:5,note:''}]}],createdAt:stamp(),updatedAt:stamp()});
      put('foodPlans',{memberId:id,trainerId:t,title:'მაგალითის კვების გეგმა',calories:2100,protein:145,carbs:220,fats:70,waterGoal:2200,active:true,
        meals:[{name:'საუზმე',time:'09:00',items:[{name:'შვრია',grams:70,calories:272,protein:12,carbs:46,fats:5}]},
          {name:'სადილი',time:'14:00',items:[{name:'ქათმის ფილე',grams:180,calories:297,protein:56,carbs:0,fats:6.5},{name:'ბრინჯი მოხარშული',grams:180,calories:234,protein:5,carbs:50,fats:.5}]},
          {name:'ვახშამი',time:'19:00',items:[{name:'სიომგა',grams:160,calories:333,protein:32,carbs:0,fats:21}]}],notes:'სადემონსტრაციო მენიუ. ინდივიდუალური კვებითი საჭიროებები ტრენერმა უნდა გადაამოწმოს.',createdAt:stamp(),updatedAt:stamp()});
      const prev=new Date();prev.setDate(prev.getDate()-14);
      put('measures',{memberId:id,trainerId:t,date:ymd(prev),weight:83,waist:88,hip:99,chest:100,createdAt:stamp()});
      prev.setDate(prev.getDate()+7);
      put('measures',{memberId:id,trainerId:t,date:ymd(prev),weight:82.3,waist:87,hip:99,chest:100,createdAt:stamp()});
    }
    store.set('coaching_meta','demo_seed_v1',{initializedAt:stamp()});
  }
  function seedActivity(){
    if(store.get('coaching_meta','demo_seed_v2'))return;
    const m=store.get('members','member_demo'),id='member_demo',t='trainer_demo';
    if(m?.trainerId===t&&m.trainerServiceEnabled&&!rows('messages').length&&!rows('checkins').length){
      const ago=n=>{const d=new Date();d.setDate(d.getDate()-n);return d;},at=n=>ago(n).toISOString();
      put('checkins',{memberId:id,trainerId:t,date:ymd(ago(7)),energy:4,adherence:4,sleep:7,weight:82.3,note:'კარგად ვგრძნობ თავს, ერთი ვარჯიში გამომრჩა.',reply:'შესანიშნავია! ამ კვირაში დავამატოთ 10 წუთი კარდიო.',createdAt:at(7),updatedAt:at(7),reviewedAt:at(6)});
      put('workouts',{memberId:id,trainerId:t,dayName:'ორშაბათი · ზედა ტანი',date:ymd(ago(2)),exercises:[{name:'ჰანტელებით ჟიმი',sets:3,reps:'10',weight:18},{name:'ჰორიზონტალური მოქაჩვა',sets:3,reps:'12',weight:40},{name:'პლანკა',sets:3,reps:'30 წმ',weight:0}],note:'',createdAt:at(2)});
      [[1,1900,7.5,8200,45],[2,2100,7,9400,60],[3,1600,6.5,6100,20]].forEach(([n,waterMl,sleepHours,steps,activityMinutes])=>put('habits',{memberId:id,trainerId:t,date:ymd(ago(n)),waterMl,sleepHours,steps,activityMinutes,updatedAt:at(n)}));
      put('messages',{memberId:id,trainerId:t,from:'member',text:'გამარჯობა! ხვალ 18:00-ზე ვარჯიში ძალაშია?',createdAt:at(1),readAt:at(1)});
      put('messages',{memberId:id,trainerId:t,from:'trainer',text:'გამარჯობა! დიახ, გელოდებით. წყალი არ დაგავიწყდეთ 💪',createdAt:new Date(Date.now()-3600000).toISOString()});
    }
    store.set('coaching_meta','demo_seed_v2',{initializedAt:stamp()});
  }
  try{seedExample();seedActivity();}catch(e){console.warn('[coaching seed]',e);}

  // Coach panels refresh on any coaching change, including changes made in another
  // tab (the store reports those as '*'). Text being typed survives the repaint.
  store.subscribe((name)=>{
    if((name!=='*'&&!String(name).startsWith('coaching_'))||rerenderQueued)return;
    rerenderQueued=true;
    setTimeout(()=>{rerenderQueued=false;try{syncNav();if(ctx.refresh&&document.querySelector('#tab-content .co-shell, #tab-content .co-dash-insert'))refreshKeepingDrafts();}catch(e){console.warn(e);}},30);
  });
  function refreshKeepingDrafts(){
    const host=$('tab-content'),key=el=>`${el.closest('form[data-co-form]').dataset.coForm}/${el.name}`;
    const fields=()=>[...host.querySelectorAll('form[data-co-form] [name]')];
    const dirty=el=>el.tagName==='SELECT'?[...el.options].some(o=>o.selected!==o.defaultSelected):el.value!==el.defaultValue;
    const drafts=new Map(fields().filter(dirty).map(el=>[key(el),el.value]));
    const act=document.activeElement,focus=act&&host.contains(act)&&act.name&&act.closest('form[data-co-form]')?key(act):null;
    const caret=focus&&typeof act.selectionStart==='number'?act.selectionStart:null;
    ctx.refresh();
    fields().forEach(el=>{
      if(drafts.has(key(el)))el.value=drafts.get(key(el));
      if(focus===key(el)){el.focus({preventScroll:true});if(caret!=null)try{el.setSelectionRange(caret,caret);}catch(_){}}
    });
  }
  function unreadList(memberId){
    return memberId&&ctx.trainerId?records('messages',memberId,ctx.trainerId).filter(x=>x.from!==ctx.role&&!x.readAt):[];
  }
  const unread=memberId=>unreadList(memberId).length;
  const reviewed=c=>!!c.reply&&(!c.updatedAt||!c.reviewedAt||c.reviewedAt>=c.updatedAt);
  function markRead(memberId){
    if(document.visibilityState==='hidden'||!authorizedMember(memberId))return;
    unreadList(memberId).forEach(({id,...x})=>store.set(DB.messages,id,{...x,readAt:stamp()}));
  }
  // Counters in the side navigation: unread messages and check-ins to handle.
  function syncNav(){
    const set=(tab,n)=>document.querySelectorAll(`[data-tab="${tab}"]`).forEach(btn=>{
      if(!btn.classList.contains('tab-btn'))return;
      let b=btn.querySelector('.co-nav-badge');
      if(!n){b?.remove();return;}
      if(!b){b=document.createElement('span');b.className='co-nav-badge';btn.appendChild(b);}
      b.textContent=n>99?'99+':n;
    });
    const t=ctx.trainerId;
    if(ctx.role==='trainer'){
      const cs=(ctx.clients||[]).filter(c=>authorizedMember(c.id));
      set('coach-messages',cs.reduce((n,c)=>n+unread(c.id),0));
      set('coach-checkins',cs.reduce((n,c)=>n+records('checkins',c.id,t).filter(x=>!reviewed(x)).length,0));
    }else{
      const ok=authorizedMember(ctx.memberId);
      set('coach-messages',ok?unread(ctx.memberId):0);
      set('coach-checkins',ok&&!weekDone(ctx.memberId,t)?1:0);
    }
  }
  const weekDone=(m,t)=>records('checkins',m,t).some(c=>weekKey(c.date)===weekKey(today()));
  function setContext(data) {
    ctx={...ctx,...data};
    if(ctx.role==='trainer')selectedClient();
    syncNav();
  }
  function overview(role,context) {
    if(role==='trainer') {
      const cs=context.clients||[];const t=context.trainerId;
      const withPlan=cs.filter(m=>!!activePlan(m.id,t)).length;
      const needing=cs.filter(m=>!weekDone(m.id,t)).length;
      return `<div class="co-dash-insert co-hero"><div><div class="co-hero-tag">პერსონალური მწვრთნელობა</div><h2 style="margin-top:6px">პერსონალური პროგრამები</h2><p>${cs.length} წევრიდან ${withPlan}-ს აქვს ვარჯიშის გეგმა · ${needing} წევრს სჭირდება კვირის შეფასება</p></div><button class="co-btn co-btn-primary" type="button" onclick="document.querySelector('[data-tab=&quot;coach-programs&quot;]')?.click()">პროგრამების გახსნა</button></div>`;
    }
    return '';
  }
  function render(tab) {
    if(ctx.role==='trainer'){
      if(tab==='coach-programs')return trainerPrograms();
      if(tab==='coach-nutrition')return trainerNutrition();
      if(tab==='coach-progress')return trainerProgress();
      if(tab==='coach-checkins')return trainerCheckins();
      if(tab==='coach-messages')return trainerMessages();
    }else{
      if(tab==='coach-today')return memberToday();
      if(tab==='coach-plan')return memberPlan();
      if(tab==='coach-food')return memberNutrition();
      if(tab==='coach-progress')return memberProgress();
      if(tab==='coach-checkins')return memberCheckins();
      if(tab==='coach-messages')return memberMessages();
    }
    return page(empty('გვერდი ვერ მოიძებნა'));
  }

  function planPreview(plan) {
    return `<div class="co-stack">${(plan.days||[]).map((day,i)=>`<div class="co-day-card"><div class="co-row-between"><h4>${esc(day.name||`დღე ${i+1}`)}</h4>${badge(`${(day.exercises||[]).length} ვარჯიში`)}</div>${(day.exercises||[]).map(ex=>`<div class="co-ex-line"><span>${esc(ex.name)} ${ex.note?`<small class="co-muted">· ${esc(ex.note)}</small>`:''}</span><span style="white-space:nowrap">${esc(ex.sets)} × ${esc(ex.reps)} · ${esc(ex.rest)} წმ</span></div>`).join('')}</div>`).join('')}</div>`;
  }
  function trainerPrograms() {
    const m=selectedClient();
    const tabs=`<div class="co-pills">${action('წევრის პროგრამები','show-member-plans',`co-pill ${!ui.templateMode?'is-current':''}`)}${action('ჩემი შაბლონები','show-templates',`co-pill ${ui.templateMode?'is-current':''}`)}</div>`;
    if(ui.templateMode){const templates=rows('templates').filter(r=>r.trainerId===ctx.trainerId);
      return page(heading('ვარჯიშის შაბლონები','შეინახეთ ხშირად გამოყენებული პროგრამები და გამოიყენეთ სხვა წევრთან.')+tabs+clientSelector()+
        (templates.length?`<div class="co-stack">${templates.map(t=>`<div class="co-card"><div class="co-row-between"><div><h3>${esc(t.title)}</h3><div class="co-muted">${t.days.length} სავარჯიშო დღე</div></div><div class="co-actions">${action('ნახვა','view-template','co-btn co-btn-small',`data-id="${t.id}"`)}${m?action('მინიჭება','assign-template','co-btn co-btn-primary co-btn-small',`data-id="${t.id}"`):''}${action('წაშლა','delete-template','co-btn co-btn-danger co-btn-small',`data-id="${t.id}"`)}</div></div></div>`).join('')}</div>`:empty('შაბლონები ჯერ არ გაქვთ','პროგრამის შექმნის შემდეგ შეინახეთ ის შაბლონად.')));
    }
    const p=m?activePlan(m.id,ctx.trainerId):null;const history=m?records('plans',m.id,ctx.trainerId).filter(x=>x.id!==p?.id):[];
    const historyHtml=history.length?section('წინა პროგრამები',`<div class="co-card">${history.map(x=>`<div class="co-list-row"><div><div class="co-item-title">${esc(x.title)}</div><div class="co-muted">${shortDate(x.updatedAt)} · ${esc(x.goal)}</div></div><div class="co-actions">${action('აქტიურად დაყენება','activate-plan','co-btn co-btn-small',`data-id="${x.id}"`)}${action('წაშლა','delete-plan','co-btn co-btn-danger co-btn-small',`data-id="${x.id}"`)}</div></div>`).join('')}</div>`):'';
    const currentHtml=p?`<div class="co-hero"><div><div class="co-hero-tag">აქტიური პროგრამა · ${esc(clientName(m))}</div><h2 style="margin:6px 0">${esc(p.title)}</h2><p>${esc(p.goal)} · ${num(p.weeks)} კვირა · ${p.days.length} სავარჯიშო დღე</p></div><div class="co-actions">${action('რედაქტირება','edit-plan','co-btn',`data-id="${p.id}"`)}${action('შაბლონად შენახვა','save-template','co-btn',`data-id="${p.id}"`)}${action('არქივში','archive-plan','co-btn',`data-id="${p.id}"`)}</div></div>${planPreview(p)}`:empty('ვარჯიშის პროგრამა ჯერ არ არის','დაამატეთ ახალი პროგრამა ან გამოიყენეთ თქვენი შაბლონი.','fa-dumbbell');
    return page(heading('ვარჯიშის პროგრამები','შეადგინეთ ინდივიდუალური გეგმა, მართეთ დატვირთვა და შეინახეთ შაბლონები.',m?action('<i class="fas fa-plus"></i> ახალი პროგრამა','new-plan','co-btn co-btn-primary'):'')+tabs+clientSelector()+(m?currentHtml+historyHtml:''));
  }

  function trainerNutrition() {
    const m=selectedClient(),p=m?activeFoodPlan(m.id,ctx.trainerId):null;
    const old=m?records('foodPlans',m.id,ctx.trainerId).filter(x=>x.id!==p?.id):[];
    const historyHtml=old.length?section('წინა კვების გეგმები',`<div class="co-card">${old.map(x=>`<div class="co-list-row"><div><div class="co-item-title">${esc(x.title)}</div><div class="co-muted">${shortDate(x.updatedAt)} · ${fixed(x.calories)} კკალ</div></div><div class="co-actions">${action('აქტიურად დაყენება','activate-food-plan','co-btn co-btn-small',`data-id="${x.id}"`)}${action('წაშლა','delete-food-plan','co-btn co-btn-danger co-btn-small',`data-id="${x.id}"`)}</div></div>`).join('')}</div>`):'';
    return page(heading('კვების პროგრამები','შეადგინეთ კვების განრიგი, ულუფები, კალორიები და მაკროების მიზნები.',m?action('<i class="fas fa-plus"></i> ახალი კვების გეგმა','new-food-plan','co-btn co-btn-primary'):'')+clientSelector()+(m?(
      p?`<div class="co-hero"><div><div class="co-hero-tag">აქტიური კვების გეგმა · ${esc(clientName(m))}</div><h2 style="margin:6px 0">${esc(p.title)}</h2><p>${fixed(p.calories)} კკალ · ცილა ${fixed(p.protein)} გ · ნახშირწყლები ${fixed(p.carbs)} გ · ცხიმები ${fixed(p.fats)} გ</p></div><div class="co-actions">${action('რედაქტირება','edit-food-plan','co-btn',`data-id="${p.id}"`)}${action('არქივში','archive-food-plan','co-btn',`data-id="${p.id}"`)}</div></div>${foodPreview(p)}`:
      empty('კვების გეგმა ჯერ არ არის','შექმენით გეგმა სასურველი კალორიებით, მაკროებითა და კვების განრიგით.','fa-utensils')):'')+historyHtml+
      `<div class="co-note">ქართული პროდუქტების კვებითი მაჩვენებლები საორიენტაციოა. კონკრეტული პროდუქტის ეტიკეტი და ულუფა შეგიძლიათ ხელით შეცვალოთ. სამედიცინო დიეტა საჭიროებს შესაბამის სპეციალისტს.</div>`);
  }
  function foodTotals(items){return (items||[]).reduce((a,x)=>{for(const k of ['calories','protein','carbs','fats'])a[k]+=num(x[k]);return a;},{calories:0,protein:0,carbs:0,fats:0});}
  function foodPreview(p){
    const all=(p.meals||[]).flatMap(m=>m.items||[]),total=foodTotals(all);
    return `<div class="co-grid co-grid-4">${stat('მენიუს ჯამი',`${fixed(total.calories)} კკალ`)}${stat('ცილა',`${fixed(total.protein)} გ`)}${stat('ნახშირწყლები',`${fixed(total.carbs)} გ`)}${stat('ცხიმები',`${fixed(total.fats)} გ`)}</div><div class="co-stack">${(p.meals||[]).map(meal=>`<div class="co-card"><div class="co-row-between"><h3>${esc(meal.name)}</h3>${badge(esc(meal.time||''))}</div><div class="co-table-wrap"><table class="co-table"><thead><tr><th>პროდუქტი</th><th>ულუფა</th><th>კკალ</th><th>ცილა</th><th>ნახშ.</th><th>ცხიმი</th></tr></thead><tbody>${(meal.items||[]).map(x=>`<tr><td>${esc(x.name)}</td><td>${fixed(x.grams)} გ</td><td>${fixed(x.calories)}</td><td>${fixed(x.protein,1)} გ</td><td>${fixed(x.carbs,1)} გ</td><td>${fixed(x.fats,1)} გ</td></tr>`).join('')}</tbody></table></div></div>`).join('')}</div>${p.notes?`<div class="co-note">${esc(p.notes)}</div>`:''}`;
  }

  function trainerProgress() {
    const m=selectedClient();if(!m)return page(heading('პროგრესის კონტროლი','მონაცემები და მიზნები')+clientSelector());
    const p=latest('profiles',m.id,ctx.trainerId),weights=weightPoints(m.id,ctx.trainerId);
    const last=weights.at(-1),first=weights[0];const workouts=records('workouts',m.id);
    return page(heading('პროგრესის კონტროლი','წონის, სხეულის ზომებისა და შესრულებული ვარჯიშების სრული ისტორია.',action('მიზნებისა და პროფილის რედაქტირება','edit-profile','co-btn co-btn-primary'))+clientSelector()+
      `<div class="co-grid co-grid-4">${stat('მიმდინარე წონა',last?`${fixed(last.weight,1)} კგ`:'—')}${stat('სამიზნე წონა',p?.targetWeight?`${fixed(p.targetWeight,1)} კგ`:'—')}${stat('ცვლილება',first&&last?`${signed(last.weight-first.weight)} კგ`:'—')}${stat('შესრულებული ვარჯიში',workouts.length)}</div>`+
      goalBar(p,last)+`<div class="co-grid"><div class="co-card"><h3>წონის დინამიკა</h3>${chart(weights)}</div><div class="co-card"><h3>წევრის პროფილი</h3><div class="co-stack"><div class="co-row-between"><span class="co-muted">მიზანი</span><strong>${esc(p?.goal||'არ არის მითითებული')}</strong></div><div class="co-row-between"><span class="co-muted">სიმაღლე</span><strong>${p?.height?`${p.height} სმ`:'—'}</strong></div><div class="co-row-between"><span class="co-muted">აქტივობა</span><strong>${esc(p?.activity||'—')}</strong></div><div class="co-note">შეზღუდვები: ${esc(p?.limitations||'არ არის მითითებული')}</div>${p?.notes?`<div class="co-note">ტრენერის ჩანაწერი: ${esc(p.notes)}</div>`:''}</div></div></div>`+
      section('ბოლო გაზომვები',measureTable(weights))+
      section('ბოლო 7 დღის ჩვევები და კვება',weekLog(m.id))+
      section('სავარჯიშო აქტივობა',workouts.length?`<div class="co-card">${workouts.slice(0,7).map(w=>`<div class="co-list-row"><div><div class="co-item-title">${esc(w.dayName||'ვარჯიში')}</div><div class="co-muted">${shortDate(w.date)} · ${(w.exercises||[]).length} ვარჯიში</div></div>${badge('შესრულებულია','green')}</div>`).join('')}</div>`:empty('შესრულებული პროგრამები ჯერ არ არის'))+
      section('პროგრესის ფოტოები',photoList(m.id,ctx.trainerId))+
      section('ყველა წევრის მიმოხილვა',`<div class="co-card co-table-wrap"><table class="co-table"><thead><tr><th>წევრი</th><th>ბოლო წონა</th><th>ვარჯიშის გეგმა</th><th>ბოლო შეფასება</th></tr></thead><tbody>${ctx.clients.map(c=>{const w=weightPoints(c.id,ctx.trainerId).at(-1),plan=activePlan(c.id,ctx.trainerId),check=latest('checkins',c.id,ctx.trainerId);return `<tr><td>${esc(clientName(c))}</td><td>${w?`${fixed(w.weight,1)} კგ`:'—'}</td><td>${plan?badge('დანიშნულია','green'):badge('არ არის','amber')}</td><td>${check?shortDate(check.date):'—'}</td></tr>`;}).join('')}</tbody></table></div>`));
  }
  function weekLog(memberId){
    const habits=records('habits',memberId),foods=records('foods',memberId);
    const rowsHtml=[...Array(7)].map((_,i)=>{const d=new Date();d.setDate(d.getDate()-i);const day=ymd(d),h=habits.find(x=>x.date===day),f=foods.filter(x=>x.date===day);
      return h||f.length?`<tr><td>${shortDate(day)}</td><td>${h?.waterMl?`${fixed(h.waterMl)} მლ`:'—'}</td><td>${h?.sleepHours?`${fixed(h.sleepHours,1)} სთ`:'—'}</td><td>${h?.steps?fixed(h.steps):'—'}</td><td>${h?.activityMinutes?`${fixed(h.activityMinutes)} წთ`:'—'}</td><td>${f.length?`${fixed(foodTotals(f).calories)} კკალ`:'—'}</td></tr>`:'';}).join('');
    return rowsHtml?`<div class="co-card co-table-wrap"><table class="co-table"><thead><tr><th>დღე</th><th>წყალი</th><th>ძილი</th><th>ნაბიჯები</th><th>აქტივობა</th><th>კვება</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>`:empty('ბოლო 7 დღეში ჩანაწერი არ არის');
  }
  function measureTable(points){const editable=ctx.role==='member';return points.length?`<div class="co-card co-table-wrap"><table class="co-table"><thead><tr><th>თარიღი</th><th>წონა</th><th>წელი</th><th>თეძო</th><th>მკერდი</th>${editable?'<th></th>':''}</tr></thead><tbody>${points.slice().reverse().slice(0,10).map(x=>`<tr><td>${esc(shortDate(x.date))}</td><td>${fixed(x.weight,1)} კგ</td><td>${x.waist?`${fixed(x.waist,1)} სმ`:'—'}</td><td>${x.hip?`${fixed(x.hip,1)} სმ`:'—'}</td><td>${x.chest?`${fixed(x.chest,1)} სმ`:'—'}</td>${editable?`<td>${action('წაშლა','delete-measure','co-btn co-btn-danger co-btn-small',`data-id="${x.id}"`)}</td>`:''}</tr>`).join('')}</tbody></table></div>`:empty('გაზომვები ჯერ არ არის');}
  function photoList(memberId,trainerId){const arr=records('photos',memberId).slice(0,8);return arr.length?`<div class="co-grid co-grid-4">${arr.map(p=>`<div class="co-card co-card-compact"><img class="co-photo" src="${esc(p.image)}" alt="პროგრესის ფოტო ${esc(p.date)}"><div class="co-muted" style="margin-top:7px">${shortDate(p.date)} · ${esc(p.caption||'')}</div>${ctx.role==='member'?`<div style="margin-top:9px">${action('ფოტოს წაშლა','delete-photo','co-btn co-btn-danger co-btn-small',`data-id="${p.id}"`)}</div>`:''}</div>`).join('')}</div>`:empty('პროგრესის ფოტო ჯერ არ დამატებულა');}

  function trainerCheckins() {
    const m=selectedClient();if(!m)return page(heading('კვირის შეფასებები','წევრების უკუკავშირი')+clientSelector());
    const checks=records('checkins',m.id,ctx.trainerId);
    return page(heading('კვირის შეფასებები','წევრის ენერგია, ძილი, პროგრამის შესრულება და თქვენი უკუკავშირი.')+clientSelector()+
      `<div class="co-grid co-grid-3">${stat('სულ შეფასება',checks.length)}${stat('პასუხს ელოდება',checks.filter(x=>!reviewed(x)).length)}${stat('ბოლო შეფასება',checks[0]?shortDate(checks[0].date):'—')}</div>`+
      (checks.length?`<div class="co-stack">${checks.map(c=>`<div class="co-card"><div class="co-row-between"><h3>${shortDate(c.date)} · კვირის ანგარიში</h3>${reviewed(c)?badge('განხილულია','green'):badge(c.reply?'განახლებულია':'ახალია','amber')}</div><div class="co-grid co-grid-4" style="margin:13px 0">${stat('ენერგია',`${num(c.energy)}/5`)}${stat('პროგრამის შესრულება',`${num(c.adherence)}/5`)}${stat('ძილი',`${fixed(c.sleep,1)} სთ`)}${stat('წონა',c.weight?`${fixed(c.weight,1)} კგ`:'—')}</div><div class="co-note">${esc(c.note||'წევრს კომენტარი არ დაუტოვებია.')}</div>${c.reply?`<div class="co-note" style="margin-top:9px;border-color:#34604b">თქვენი პასუხი: ${esc(c.reply)}</div>`:''}<div class="co-actions" style="margin-top:12px">${action(c.reply?'პასუხის შეცვლა':'პასუხის გაგზავნა','reply-checkin','co-btn co-btn-small',`data-id="${c.id}"`)}</div></div>`).join('')}</div>`:empty('შეფასება ჯერ არ მოსულა','წევრი ყოველკვირეულ ანგარიშს საკუთარ პორტალში ავსებს.')));
  }
  function trainerMessages() {return page(heading('შეტყობინებები','მოკლე, პირადი მიმოწერა მხოლოდ კლუბში თქვენზე მიბმულ წევრთან.')+clientSelector()+messagesPanel());}

  // ── Member experience ────────────────────────────────────────────────
  function memberToday() {
    if(!linked())return page(heading('ჩემი დღე','თქვენი ვარჯიში, კვება და ყოველდღიური პროგრესი')+memberGuard());
    const mid=ctx.memberId,t=ctx.trainerId,d=today();
    const p=activePlan(mid,t),fp=activeFoodPlan(mid,t),h=records('habits',mid).find(x=>x.date===d)||{};
    const food=records('foods',mid).filter(x=>x.date===d),total=foodTotals(food);
    const workouts=records('workouts',mid).filter(x=>x.date===d);
    const upcoming=store.list('training_sessions').map(x=>({id:x.id,...x.data})).filter(x=>x.clientId===mid&&x.trainerId===t&&x.sessionDate>=d).sort((a,b)=>(a.sessionDate+a.startTime).localeCompare(b.sessionDate+b.startTime)).slice(0,3);
    const w=weightPoints(mid,t).at(-1);
    const needCheck=!weekDone(mid,t);
    const percent=(v,target)=>target?Math.min(100,Math.round(num(v)/num(target)*100)):0;
    return page(heading('ჩემი დღე','დღევანდელი ვარჯიში, კვება და ყოველდღიური ჩვევები')+`<div class="co-hero"><div><div class="co-hero-tag">დღეს · ${esc(shortDate(d))}</div><h2 style="margin:7px 0">გამარჯობა, ${esc(ctx.member?.firstName||'')}</h2><p>ყველა მიზანი და დღევანდელი დავალება ერთ ადგილას.</p></div>${badge(needCheck?'კვირის შეფასება შესავსებია':'შეფასება შევსებულია',needCheck?'amber':'green')}</div>`+
      `<div class="co-grid co-grid-4">${stat('ბოლო წონა',w?`${fixed(w.weight,1)} კგ`:'—')}${stat('დღეს მიღებული კალორია',`${fixed(total.calories)} / ${fp?.calories?fixed(fp.calories):'—'}`)}${stat('წყალი',fp?.waterGoal?`${fixed(h.waterMl)} / ${fixed(fp.waterGoal)} მლ`:`${fixed(h.waterMl)} მლ`)}${stat('დღის ვარჯიში',workouts.length?'შესრულდა':p?'შესასრულებელია':'გეგმა არ არის')}</div>`+
      `<div class="co-grid"><div class="co-card co-day-highlight"><h3>ვარჯიში</h3>${p?`<div class="co-muted">${esc(p.title)} · ${p.days.length} სავარჯიშო დღე</div><div class="co-stack" style="margin:13px 0">${p.days.map((day,i)=>`<div class="co-row-between"><span>${esc(day.name)}</span>${action('შესრულება','log-workout','co-btn co-btn-small',`data-day="${i}"`)}</div>`).join('')}</div>`:empty('ვარჯიშის გეგმა ჯერ არ არის','ტრენერი მალე დაგინიშნავთ პროგრამას.')} </div>
      <div class="co-card"><h3>კვება დღეს</h3><div class="co-muted" style="margin-bottom:9px">${fp?`დღის მიზანი: ${fixed(fp.calories)} კკალ`:'კვების გეგმა ჯერ არ არის'}</div><div class="co-progress-track"><div class="co-progress-fill" style="width:${percent(total.calories,fp?.calories)}%"></div></div><div class="co-grid co-grid-3" style="margin:16px 0">${stat('ცილა',`${fixed(total.protein)} / ${fp?.protein?fixed(fp.protein):'—'} გ`)}${stat('ნახშირ.',`${fixed(total.carbs)} / ${fp?.carbs?fixed(fp.carbs):'—'} გ`)}${stat('ცხიმი',`${fixed(total.fats)} / ${fp?.fats?fixed(fp.fats):'—'} გ`)}</div>${action('კვების დღიურის გახსნა','go-tab','co-btn co-btn-primary',`data-tab="coach-food"`)}</div></div>`+
      `<div class="co-card"><div class="co-row-between"><h3>დღიური ჩვევები</h3>${badge('ხელით აღრიცხვა')}</div><form class="co-grid co-grid-4" data-co-form="habits" style="margin-top:13px">${field('წყალი (მლ)','waterMl',h.waterMl||'', 'number','min="0" max="10000" step="50"')}${field('ძილი (საათი)','sleepHours',h.sleepHours||'','number','min="0" max="24" step="0.5"')}${field('ნაბიჯები','steps',h.steps||'','number','min="0" max="100000"')}${field('აქტივობა (წთ)','activityMinutes',h.activityMinutes||'','number','min="0" max="1440"')}<div><button class="co-btn co-btn-primary" type="submit">დღის მონაცემების შენახვა</button></div></form></div>`+
      `${needCheck?`<div class="co-note co-note-warn"><i class="fas fa-bell" aria-hidden="true"></i> შეხსენება: ამ კვირის შეფასება ჯერ არ შეგივსიათ.</div>`:''}`+
      `${!w||daysSince(w.date)>7?`<div class="co-note"><i class="fas fa-weight-scale" aria-hidden="true"></i> ${w?'თქვენი ბოლო აწონვიდან ერთ კვირაზე მეტი გავიდა.':'წონა ჯერ არ დაგიფიქსირებიათ.'} ${action('წონის დამატება','new-measure','co-btn co-btn-small')}</div>`:''}`+
      (upcoming.length?section('დაგეგმილი სეანსები',`<div class="co-card">${upcoming.map(s=>`<div class="co-list-row"><div><div class="co-item-title">${esc(s.sessionType||'პერსონალური სეანსი')}</div><div class="co-muted">${shortDate(s.sessionDate)} · ${esc(s.startTime||'')}–${esc(s.endTime||'')}</div></div>${badge('კალენდარშია')}</div>`).join('')}</div>`):'')+
      `<div class="co-grid"><div class="co-card"><h3>კვირის შეფასება</h3><p class="co-muted">${needCheck?'ტრენერს ელოდება თქვენი ახალი შეფასება.':'ამ კვირის შეფასება მიღებულია.'}</p><div style="margin-top:14px">${action('შეფასების გახსნა','go-tab','co-btn',`data-tab="coach-checkins"`)}</div></div><div class="co-card"><h3>ჩემი ტრენერი</h3><p class="co-muted">დაწერეთ კითხვა ან გაუზიარეთ პროგრესი.</p><div style="margin-top:14px">${action('შეტყობინებების გახსნა','go-tab','co-btn',`data-tab="coach-messages"`)}</div></div></div>`);
  }

  function memberPlan() {
    if(!linked())return page(heading('ვარჯიშის გეგმა','პერსონალური გეგმა და შესრულება')+memberGuard());
    const mid=ctx.memberId,t=ctx.trainerId,p=activePlan(mid,t),workouts=records('workouts',mid);
    return page(heading('ვარჯიშის გეგმა','ტრენერის მიერ შედგენილი სავარჯიშო დღეები და თქვენი შესრულების ისტორია.')+
      (p?`<div class="co-hero"><div><div class="co-hero-tag">მოქმედი გეგმა</div><h2 style="margin:6px 0">${esc(p.title)}</h2><p>${esc(p.goal)} · ${num(p.weeks)} კვირა · ${p.days.length} სავარჯიშო დღე</p></div>${badge('ტრენერის პროგრამა','green')}</div>`+
        `<div class="co-stack">${p.days.map((day,i)=>`<div class="co-card"><div class="co-row-between"><div><h3>${esc(day.name)}</h3><div class="co-muted">${day.exercises.length} ვარჯიში · დააფიქსირეთ შესრულებული დატვირთვა</div></div>${action('<i class="fas fa-check"></i> შესრულების ჩაწერა','log-workout','co-btn co-btn-primary',`data-day="${i}"`)}</div><div class="co-table-wrap" style="margin-top:13px"><table class="co-table"><thead><tr><th>ვარჯიში</th><th>სეტები × გამეორება</th><th>დასვენება</th><th>RPE</th></tr></thead><tbody>${day.exercises.map(ex=>`<tr><td><strong>${esc(ex.name)}</strong>${ex.note?`<div class="co-muted">${esc(ex.note)}</div>`:''}</td><td>${esc(ex.sets)} × ${esc(ex.reps)}</td><td>${esc(ex.rest)} წმ</td><td>${ex.rpe||'—'}</td></tr>`).join('')}</tbody></table></div></div>`).join('')}</div>`:
      empty('ტრენერს ვარჯიშის პროგრამა ჯერ არ დაუნიშნავს','თქვენი წევრობა და ძველი კალენდარული სეანსები ხელმისაწვდომია.','fa-dumbbell'))+
      section('შესრულებული ვარჯიშები',workouts.length?`<div class="co-card">${workouts.slice(0,15).map(w=>`<div class="co-list-row"><div><div class="co-item-title">${esc(w.dayName||'ვარჯიში')}</div><div class="co-muted">${shortDate(w.date)} · ${w.exercises?.length||0} მოძრაობა</div></div><div class="co-actions">${action('დეტალები','view-workout','co-btn co-btn-small',`data-id="${w.id}"`)}${action('წაშლა','delete-workout','co-btn co-btn-danger co-btn-small',`data-id="${w.id}"`)}</div></div>`).join('')}</div>`:empty('შესრულების ისტორია ჯერ არ არის','პირველი შესრულების შემდეგ აქ ჩაიწერება დატვირთვა.')));
  }

  function memberNutrition() {
    if(!linked())return page(heading('კვება და დღიური','კვების გეგმა და აღრიცხვა')+memberGuard());
    const m=ctx.memberId,t=ctx.trainerId,p=activeFoodPlan(m,t),day=ui.foodDate||today();
    const logs=records('foods',m).filter(x=>x.date===day),total=foodTotals(logs);
    return page(heading('კვება და დღიური','ნახეთ ტრენერის რეკომენდებული მენიუ და აღრიცხეთ რეალურად მიღებული საკვები.',action('<i class="fas fa-plus"></i> საკვების დამატება','new-food-log','co-btn co-btn-primary'))+
      (p?`<div class="co-hero"><div><div class="co-hero-tag">ჩემი კვების გეგმა</div><h2 style="margin:6px 0">${esc(p.title)}</h2><p>მიზანი: ${fixed(p.calories)} კკალ · ${fixed(p.protein)} გ ცილა · ${fixed(p.carbs)} გ ნახშირწყლები · ${fixed(p.fats)} გ ცხიმი</p></div>${badge('ტრენერის გეგმა','green')}</div>`+foodPreview(p):empty('კვების გეგმა ჯერ არ არის','ტრენერი აქ დაგინიშნავთ თქვენს პროგრამას.','fa-utensils'))+
      `<div class="co-card"><div class="co-row-between"><h3>ჩემი კვების დღიური</h3><div class="co-field"><label for="co-food-day">თარიღი</label><input type="date" id="co-food-day" value="${esc(day)}" data-co-change="food-date" max="${today()}"></div></div><div class="co-grid co-grid-4" style="margin:14px 0">${stat('დღის კალორია',fixed(total.calories))}${stat('ცილა',`${fixed(total.protein)} გ`)}${stat('ნახშირწყლები',`${fixed(total.carbs)} გ`)}${stat('ცხიმები',`${fixed(total.fats)} გ`)}</div>`+
      (logs.length?`<div class="co-table-wrap"><table class="co-table"><thead><tr><th>საკვები</th><th>ულუფა</th><th>კკალ</th><th>მოქმედება</th></tr></thead><tbody>${logs.map(l=>`<tr><td>${esc(l.name)}</td><td>${fixed(l.grams)} გ</td><td>${fixed(l.calories)}</td><td>${action('წაშლა','delete-food-log','co-btn co-btn-danger co-btn-small',`data-id="${l.id}"`)}</td></tr>`).join('')}</tbody></table></div>`:empty('ამ დღეს საკვები არ დაგიმატებიათ'))+`</div>`);
  }

  function memberProgress() {
    if(!linked())return page(heading('წონა და პროგრესი','თქვენი ფიზიკური მონაცემები')+memberGuard());
    const mid=ctx.memberId,t=ctx.trainerId,points=weightPoints(mid,t),p=latest('profiles',mid,t),last=points.at(-1),first=points[0];
    return page(heading('წონა და პროგრესი','დააფიქსირეთ წონა, სხეულის ზომები და ცვლილებები დროთა განმავლობაში.',action('<i class="fas fa-plus"></i> ახალი გაზომვა','new-measure','co-btn co-btn-primary')+action('<i class="fas fa-camera"></i> ფოტო','new-photo','co-btn'))+
      `<div class="co-grid co-grid-4">${stat('ბოლო წონა',last?`${fixed(last.weight,1)} კგ`:'—')}${stat('სამიზნე',p?.targetWeight?`${fixed(p.targetWeight,1)} კგ`:'—')}${stat('ცვლილება',first&&last?`${signed(num(last.weight)-num(first.weight))} კგ`:'—')}${stat('ბოლო ჩანაწერი',last?shortDate(last.date):'—')}</div>`+
      goalBar(p,last)+`<div class="co-card"><div class="co-row-between"><h3>წონის გრაფიკი</h3>${badge(esc(p?.goal||'ჩემი მიზანი'))}</div>${chart(points)}</div>`+
      section('გაზომვების ისტორია',measureTable(points))+
      section('ჩემი პროგრესის ფოტოები',photoList(mid,t))+
      `<div class="co-note">მონაცემები თქვენი და თქვენზე მინიჭებული ტრენერისთვისაა განკუთვნილი. ფოტოებისა და სხვა ჯანმრთელობის მონაცემების გამოყენებისას გაითვალისწინეთ, რომ ეს ვერსია ბრაუზერის ლოკალური დემოა.</div>`);
  }

  function memberCheckins() {
    if(!linked())return page(heading('კვირის შეფასება','პროგრესის გაზიარება')+memberGuard());
    const checks=records('checkins',ctx.memberId,ctx.trainerId),last=checks[0];
    const thisWeek=last&&weekKey(last.date)===weekKey(today());
    return page(heading('კვირის შეფასება','მოკლედ შეაფასეთ თქვენი კვირა, რათა ტრენერმა დროულად შეცვალოს პროგრამა.')+
      `<div class="co-card"><div class="co-row-between"><h3>${thisWeek?'ამ კვირის ანგარიშის განახლება':'ამ კვირის ანგარიში'}</h3>${thisWeek?badge('შევსებულია','green'):badge('შესავსებია','amber')}</div>
        <form class="co-stack" style="margin-top:15px" data-co-form="checkin"><div class="co-grid co-grid-4">${selectField('ენერგიის დონე','energy',[[1,'1 · დაბალი'],[2,'2'],[3,'3 · საშუალო'],[4,'4'],[5,'5 · მაღალი']],thisWeek?last.energy:3)}${selectField('გეგმის შესრულება','adherence',[[1,'1 · ძალიან ცოტა'],[2,'2'],[3,'3 · საშუალოდ'],[4,'4'],[5,'5 · სრულად']],thisWeek?last.adherence:3)}${field('ძილი (სთ)','sleep',thisWeek?last.sleep:'','number','min="0" max="24" step="0.5"')}${field('წონა (კგ), სურვილისამებრ','weight',thisWeek?last.weight:'','number','min="20" max="400" step="0.1"')}</div>${textArea('როგორ ჩაიარა კვირამ?','note',thisWeek?last.note:'','განწყობა, სირთულეები, კითხვები ტრენერისთვის...')}<div><button class="co-btn co-btn-primary" type="submit">${thisWeek?'განახლება':'შეფასების გაგზავნა'}</button></div></form></div>`+
      section('წინა ანგარიშები',checks.length?`<div class="co-stack">${checks.slice(0,15).map(c=>`<div class="co-card"><div class="co-row-between"><h3>${shortDate(c.date)} · ანგარიში</h3>${reviewed(c)?badge('ტრენერმა უპასუხა','green'):badge('პასუხის მოლოდინი','amber')}</div><div class="co-muted">ენერგია ${c.energy}/5 · შესრულება ${c.adherence}/5 · ძილი ${fixed(c.sleep,1)} სთ</div>${c.note?`<p style="margin:10px 0">${esc(c.note)}</p>`:''}${c.reply?`<div class="co-note">ტრენერის პასუხი: ${esc(c.reply)}</div>`:''}</div>`).join('')}</div>`:empty('ანგარიში ჯერ არ არის')));
  }
  function weekKey(v) {const d=new Date(`${String(v).slice(0,10)}T12:00:00`);d.setDate(d.getDate()-((d.getDay()+6)%7));return ymd(d);}
  function memberMessages() {if(!linked())return page(heading('ჩემი ტრენერი','შეტყობინებები')+memberGuard());return page(heading('ჩემი ტრენერი','გაუგზავნეთ კითხვა მხოლოდ კლუბში თქვენზე მინიჭებულ ტრენერს.')+messagesPanel());}

  function messagesPanel() {
    const m=currentMemberId();
    if(!m)return empty('აირჩიეთ წევრი');
    if(!authorizedMember(m))return memberGuard();
    const items=records('messages',m,ctx.trainerId).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
    if(unread(m))setTimeout(()=>safeCall(()=>markRead(m)),0);
    setTimeout(()=>{const box=$('co-messages');if(box)box.scrollTop=box.scrollHeight;},0);
    return `<div class="co-card"><div class="co-row-between"><div><h3>პირადი მიმოწერა</h3><p class="co-muted">${ctx.role==='trainer'?esc(clientName(selectedClient())):'თქვენი კლუბის ტრენერი'} · მხოლოდ ამ ორი პროფილისთვის</p></div>${badge(`${items.length} შეტყობინება`)}</div>
      <div class="co-messages" id="co-messages" style="margin:15px 0" aria-label="მიმოწერა">${items.length?items.slice(-80).map(x=>`<div class="co-bubble ${x.from===ctx.role?'is-mine':''}"><div>${esc(x.text)}</div><small>${x.from===ctx.role?'თქვენ':ctx.role==='trainer'?'წევრი':'ტრენერი'} · ${dateTime(x.createdAt)}${x.from===ctx.role&&x.readAt?' · წაკითხულია':''}</small></div>`).join(''):'<div class="co-empty">მიმოწერა ჯერ არ დაწყებულა</div>'}</div>
      <form class="co-inline-form" data-co-form="message"><div class="co-field" style="flex:1"><label for="co-message-text">შეტყობინება</label><textarea id="co-message-text" name="text" rows="2" required maxlength="1600" placeholder="დაწერეთ შეტყობინება... (Enter — გაგზავნა)"></textarea></div><button class="co-btn co-btn-primary" type="submit"><i class="fas fa-paper-plane"></i> გაგზავნა</button></form></div>`;
  }

  // ── Form editors ──────────────────────────────────────────────────────
  let modalOpener=null,modalTouched=false;
  function modal(title,body,wide=false) {
    const old=$('co-modal-overlay'),keepScroll=old?old.scrollTop:0,repaint=!!old;
    old?.remove();
    if(!repaint){modalOpener=document.activeElement;modalTouched=false;}
    const wrap=document.createElement('div');wrap.className='co-modal-overlay';wrap.id='co-modal-overlay';
    wrap.innerHTML=`<div class="co-modal" ${wide?'style="max-width:930px"':''} role="dialog" aria-modal="true" aria-labelledby="co-modal-title"><div class="co-row-between"><h3 id="co-modal-title">${title}</h3>${action('<i class="fas fa-xmark"></i> დახურვა','close-modal','co-btn co-btn-small')}</div>${body}</div>`;
    // A drag that merely ends on the backdrop must not discard the form.
    let downOnBackdrop=false;
    wrap.addEventListener('mousedown',e=>{downOnBackdrop=e.target===wrap;});
    wrap.addEventListener('click',e=>{if(e.target===wrap&&downOnBackdrop)dismissModal();});
    wrap.addEventListener('input',()=>{modalTouched=true;});
    wrap.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.stopPropagation();dismissModal();return;}
      if(e.key!=='Tab')return;
      const f=[...wrap.querySelectorAll('button,input,select,textarea')].filter(x=>!x.disabled&&x.offsetParent);
      if(!f.length)return;
      if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f.at(-1).focus();}
      else if(!e.shiftKey&&document.activeElement===f.at(-1)){e.preventDefault();f[0].focus();}
    });
    document.body.appendChild(wrap);
    document.body.classList?.add('co-modal-open');
    let n=0;
    wrap.querySelectorAll?.('.co-field').forEach(x=>{const l=x.querySelector('label'),c=x.querySelector('input,select,textarea');if(l&&c){c.id=c.id||`co-auto-${++n}`;l.htmlFor=c.id;}});
    if(repaint)wrap.scrollTop=keepScroll;
    wrap.querySelector('form input:not([type="hidden"]),form select,form textarea,button')?.focus({preventScroll:true});
  }
  function closeModal(){
    $('co-modal-overlay')?.remove();document.body.classList?.remove('co-modal-open');
    if(modalOpener?.isConnected)modalOpener.focus({preventScroll:true});
    modalOpener=null;modalTouched=false;
  }
  function dismissModal(){if(!modalTouched||confirm('შეუნახავი ცვლილებები დაიკარგება. დაიხუროს?'))closeModal();}
  function planEditor(plan,memberId) {
    assertTrainer();requireAuthorized(memberId);
    planDraft=plan?deep(plan):{memberId,trainerId:ctx.trainerId,title:'',goal:GOALS[0],weeks:4,days:[{name:'დღე 1',exercises:[{name:'',sets:3,reps:'10–12',rest:90,rpe:7,note:''}]}]};
    paintPlanEditor();
  }
  function paintPlanEditor(){
    if(!planDraft)return;
    const form=`<form data-co-form="plan" class="co-stack"><datalist id="co-exercise-catalog">${EXERCISES.map(x=>`<option value="${esc(x)}"></option>`).join('')}</datalist><div class="co-grid co-grid-3">${field('პროგრამის სახელი','planTitle',planDraft.title,'text','required maxlength="100"')}${selectField('მიზანი','planGoal',GOALS,planDraft.goal)}${field('ხანგრძლივობა (კვირა)','planWeeks',planDraft.weeks,'number','min="1" max="52" required')}</div>
      <div class="co-section-title">სავარჯიშო დღეები</div><div class="co-stack" id="co-plan-days">${planDraft.days.map((day,i)=>`<div class="co-repeat co-day-editor" data-index="${i}"><div class="co-row-between"><strong style="font-size:14px">დღე ${i+1}</strong>${planDraft.days.length>1?action('დღის წაშლა','remove-plan-day','co-btn co-btn-danger co-btn-small',`data-index="${i}"`):''}</div><div class="co-field"><label>დღის დასახელება</label><input data-d-name value="${esc(day.name)}" required maxlength="80"></div>
      <div class="co-stack">${(day.exercises||[]).map((ex,j)=>`<div class="co-exercise-grid co-ex-row"><div class="co-field"><label>ვარჯიში</label><input data-ex-name list="co-exercise-catalog" value="${esc(ex.name)}" placeholder="ვარჯიშის დასახელება" required maxlength="120"></div><div class="co-field"><label>სეტები</label><input data-ex-sets type="number" min="1" max="30" value="${esc(ex.sets)}" required></div><div class="co-field"><label>გამეორება</label><input data-ex-reps value="${esc(ex.reps)}" required maxlength="24"></div><div class="co-field"><label>დასვენება (წმ)</label><input data-ex-rest type="number" min="0" max="900" value="${esc(ex.rest)}"></div><div class="co-field"><label>RPE</label><input data-ex-rpe type="number" min="1" max="10" value="${esc(ex.rpe||'')}"></div><button type="button" class="co-remove" title="ვარჯიშის წაშლა" aria-label="ვარჯიშის წაშლა" data-co-action="remove-exercise" data-index="${i}" data-subindex="${j}"><i class="fas fa-xmark"></i></button></div><div class="co-field"><label>შენიშვნა · ${j+1} ვარჯიში</label><input data-ex-note value="${esc(ex.note||'')}" placeholder="ტექნიკა, ტემპი, ალტერნატივა"></div>`).join('')}</div>${action('<i class="fas fa-plus"></i> ვარჯიშის დამატება','add-exercise','co-btn co-btn-small',`data-index="${i}"`)}</div>`).join('')}</div>
      <div>${action('<i class="fas fa-plus"></i> სავარჯიშო დღის დამატება','add-plan-day','co-btn')}</div><div class="co-row-between"><div class="co-muted">პროგრამა გამოუჩნდება მხოლოდ არჩეულ წევრს.</div><button class="co-btn co-btn-primary" type="submit">პროგრამის შენახვა</button></div></form>`;
    modal(planDraft.id?'პროგრამის რედაქტირება':'ახალი ვარჯიშის პროგრამა',form,true);
  }
  function gatherPlan(){
    const form=document.querySelector('[data-co-form="plan"]');if(!form||!planDraft)return;
    planDraft.title=form.elements.planTitle.value.trim();planDraft.goal=form.elements.planGoal.value;planDraft.weeks=num(form.elements.planWeeks.value,4);
    planDraft.days=[...form.querySelectorAll('.co-day-editor')].map(day=>{
      const exerciseRows=[...day.querySelectorAll('.co-ex-row')];const notes=[...day.querySelectorAll('[data-ex-note]')];
      return {name:day.querySelector('[data-d-name]').value.trim(),exercises:exerciseRows.map((x,j)=>({
        name:x.querySelector('[data-ex-name]').value.trim(),sets:num(x.querySelector('[data-ex-sets]').value),reps:x.querySelector('[data-ex-reps]').value.trim(),
        rest:num(x.querySelector('[data-ex-rest]').value),rpe:num(x.querySelector('[data-ex-rpe]').value),note:notes[j]?.value.trim()||''}))};
    });
  }
  function foodEditor(doc,memberId){
    assertTrainer();requireAuthorized(memberId);
    foodDraft=doc?deep(doc):{memberId,trainerId:ctx.trainerId,title:'',calories:0,protein:0,carbs:0,fats:0,waterGoal:2000,notes:'',
      meals:[{name:'საუზმე',time:'09:00',items:[{name:'',grams:100,calories:0,protein:0,carbs:0,fats:0}]},{name:'სადილი',time:'14:00',items:[{name:'',grams:100,calories:0,protein:0,carbs:0,fats:0}]},{name:'ვახშამი',time:'19:00',items:[{name:'',grams:100,calories:0,protein:0,carbs:0,fats:0}]}]};
    paintFoodEditor();
  }
  const catalogList=()=>`<datalist id="co-food-catalog">${FOOD_CATALOG.map(f=>`<option value="${esc(f[0])}"></option>`).join('')}</datalist>`;
  function foodInputs(x){return `<div class="co-food-grid co-food-row"><div class="co-field"><label>პროდუქტი</label><input data-food-name list="co-food-catalog" value="${esc(x.name)}" placeholder="მაგ. ქათმის ფილე" data-co-change="catalog-food" required maxlength="100"></div><div class="co-field"><label>გრამი</label><input type="number" data-food-grams min="1" max="5000" value="${esc(x.grams)}" data-co-change="catalog-grams"></div><div class="co-field"><label>კკალ</label><input type="number" data-food-calories min="0" max="10000" step="any" value="${esc(x.calories)}"></div><div class="co-field"><label>ცილა</label><input type="number" data-food-protein min="0" max="1000" step="any" value="${esc(x.protein)}"></div><div class="co-field"><label>ნახშ.</label><input type="number" data-food-carbs min="0" max="1000" step="any" value="${esc(x.carbs)}"></div><div class="co-field"><label>ცხიმი</label><input type="number" data-food-fats min="0" max="1000" step="any" value="${esc(x.fats)}"></div><button type="button" class="co-remove" title="პროდუქტის წაშლა" aria-label="პროდუქტის წაშლა" data-co-action="remove-food-item"><i class="fas fa-xmark"></i></button></div>`;}
  function paintFoodEditor(){
    if(!foodDraft)return;
    const form=`<form data-co-form="food-plan" class="co-stack">${catalogList()}<div class="co-grid co-grid-3">${field('გეგმის დასახელება','foodTitle',foodDraft.title,'text','required maxlength="100"')}${field('დღიური კალორია','foodCalories',foodDraft.calories,'number','min="0" max="10000" required')}${field('წყლის მიზანი (მლ)','foodWater',foodDraft.waterGoal,'number','min="0" max="10000"')}</div><div class="co-grid co-grid-3">${field('ცილა (გ)','foodProtein',foodDraft.protein,'number','min="0" max="1000" step="any"')}${field('ნახშირწყლები (გ)','foodCarbs',foodDraft.carbs,'number','min="0" max="1000" step="any"')}${field('ცხიმი (გ)','foodFats',foodDraft.fats,'number','min="0" max="1000" step="any"')}</div>
      <div class="co-section-title">კვების განრიგი</div><div class="co-stack">${foodDraft.meals.map((meal,i)=>`<div class="co-repeat co-meal-editor" data-index="${i}"><div class="co-grid co-grid-3"><div class="co-field"><label>კვების სახელი</label><input data-meal-name value="${esc(meal.name)}" required></div><div class="co-field"><label>დრო</label><input data-meal-time type="time" value="${esc(meal.time||'')}" required></div><div style="align-self:end">${action('კვების წაშლა','remove-meal','co-btn co-btn-danger co-btn-small',`data-index="${i}"`)}</div></div><div class="co-stack">${meal.items.map(foodInputs).join('')}</div>${action('<i class="fas fa-plus"></i> პროდუქტის დამატება','add-food-item','co-btn co-btn-small',`data-index="${i}"`)}</div>`).join('')}</div><div>${action('<i class="fas fa-plus"></i> კვების დამატება','add-meal','co-btn')}</div>${textArea('დამატებითი მითითებები','foodNotes',foodDraft.notes||'')}<div class="co-row-between"><span class="co-muted">პროდუქტის არჩევისას კალორია და მაკროები გამოითვლება 100 გ-ზე.</span><button class="co-btn co-btn-primary" type="submit">კვების გეგმის შენახვა</button></div></form>`;
    modal(foodDraft.id?'კვების გეგმის რედაქტირება':'ახალი კვების გეგმა',form,true);
  }
  function gatherFood(){
    const form=document.querySelector('[data-co-form="food-plan"]');if(!form||!foodDraft)return;
    foodDraft.title=form.elements.foodTitle.value.trim();foodDraft.calories=num(form.elements.foodCalories.value);
    foodDraft.protein=num(form.elements.foodProtein.value);foodDraft.carbs=num(form.elements.foodCarbs.value);
    foodDraft.fats=num(form.elements.foodFats.value);foodDraft.waterGoal=num(form.elements.foodWater.value);
    foodDraft.notes=form.elements.foodNotes.value.trim();
    foodDraft.meals=[...form.querySelectorAll('.co-meal-editor')].map(day=>({
      name:day.querySelector('[data-meal-name]').value.trim(),time:day.querySelector('[data-meal-time]').value,
      items:[...day.querySelectorAll('.co-food-row')].map(x=>({name:x.querySelector('[data-food-name]').value.trim(),
        grams:num(x.querySelector('[data-food-grams]').value),calories:num(x.querySelector('[data-food-calories]').value),
        protein:num(x.querySelector('[data-food-protein]').value),carbs:num(x.querySelector('[data-food-carbs]').value),fats:num(x.querySelector('[data-food-fats]').value)}))}));
  }
  function autofillFood(row,force=false){
    if(!row)return;
    const name=row.querySelector('[data-food-name]')?.value.trim().toLowerCase();const found=FOOD_CATALOG.find(x=>x[0].toLowerCase()===name);if(!found)return;
    const grams=num(row.querySelector('[data-food-grams]')?.value,100);
    ['calories','protein','carbs','fats'].forEach((key,i)=>{const input=row.querySelector(`[data-food-${key}]`);if(input&&(force||input.value==='0'||!input.value))input.value=Number((found[i+1]*grams/100).toFixed(key==='calories'?0:1));});
  }
  function profileEditor(){
    assertTrainer();const m=selectedClient();requireAuthorized(m?.id);
    const p=latest('profiles',m.id,ctx.trainerId)||{};
    modal(`წევრის პროფილი · ${esc(clientName(m))}`,`<form data-co-form="profile" class="co-stack"><div class="co-grid">${selectField('მიზანი','goal',GOALS,p.goal||GOALS[0])}${selectField('აქტივობა','activity',['დაბალი','საშუალო','მაღალი'],p.activity||'საშუალო')}${field('სიმაღლე (სმ)','height',p.height||'','number','min="100" max="250"')}${field('საწყისი წონა (კგ)','startingWeight',p.startingWeight||'','number','min="20" max="400" step="0.1"')}${field('სამიზნე წონა (კგ)','targetWeight',p.targetWeight||'','number','min="20" max="400" step="0.1"')}</div>${textArea('ფიზიკური შეზღუდვები / განსაკუთრებული ყურადღება','limitations',p.limitations||'')}${textArea('ტრენერის ჩანაწერი','notes',p.notes||'')}<div class="co-row-between"><span class="co-muted">მხოლოდ მინიჭებული ტრენერი და წევრი.</span><button type="submit" class="co-btn co-btn-primary">შენახვა</button></div></form>`);
  }
  function measurementEditor(){
    assertMember();requireAuthorized(ctx.memberId);
    const last=weightPoints(ctx.memberId,ctx.trainerId).at(-1)||{};
    modal('ახალი გაზომვა',`<form class="co-stack" data-co-form="measure"><div class="co-grid">${field('თარიღი','date',today(),'date',`required max="${today()}"`)}${field('წონა (კგ)','weight',last.weight||'','number','required min="20" max="400" step="0.1"')}${field('წელის გარშემოწერილობა (სმ)','waist',last.waist||'','number','min="20" max="250" step="0.1"')}${field('თეძოს გარშემოწერილობა (სმ)','hip',last.hip||'','number','min="20" max="250" step="0.1"')}${field('მკერდის გარშემოწერილობა (სმ)','chest',last.chest||'','number','min="20" max="250" step="0.1"')}</div><div class="co-note">გაზომვები შეინახება თქვენს პროფილში და ხელმისაწვდომი იქნება თქვენს ტრენერთანაც.</div><button type="submit" class="co-btn co-btn-primary">გაზომვის შენახვა</button></form>`);
  }
  function photoEditor(){assertMember();requireAuthorized(ctx.memberId);modal('პროგრესის ფოტო',`<form data-co-form="photo" class="co-stack"><div class="co-field"><label for="co-photo-input">აირჩიეთ ფოტო</label><input type="file" id="co-photo-input" accept="image/jpeg,image/png,image/webp" required></div>${field('თარიღი','photoDate',today(),'date',`required max="${today()}"`)}${field('აღწერა','caption','','text','maxlength="140"')}<div class="co-note co-note-warn">ფოტო შემცირდება და შეინახება მხოლოდ ამ ბრაუზერის დემო მონაცემებში. სხვა მოწყობილობაზე ავტომატურად არ გადავა.</div><button type="submit" class="co-btn co-btn-primary">ფოტოს დამატება</button></form>`);}
  function workoutEditor(dayIndex){
    assertMember();requireAuthorized(ctx.memberId);const plan=activePlan(ctx.memberId,ctx.trainerId),day=plan?.days[dayIndex];if(!day)throw Error('სავარჯიშო დღე ვერ მოიძებნა');
    const past=records('workouts',ctx.memberId);
    modal(`შესრულება · ${esc(day.name)}`,`<form class="co-stack" data-co-form="workout" data-day="${dayIndex}" data-plan="${plan.id}"><div class="co-note">თითოეული ვარჯიშისთვის ჩაიწერეთ რეალური შესრულება და გამოყენებული წონა. წინა მონაცემები გამოჩნდება შედარებისთვის.</div>${field('თარიღი','workoutDate',today(),'date',`required max="${today()}"`)}<div class="co-stack">${day.exercises.map((ex,i)=>{const prev=past.flatMap(w=>w.exercises||[]).find(x=>x.name===ex.name);return `<div class="co-repeat co-log-row" data-ex="${esc(ex.name)}"><div class="co-row-between"><strong>${esc(ex.name)}</strong>${badge(`მიზანი: ${esc(ex.sets)} × ${esc(ex.reps)}`)}</div>${prev?`<div class="co-muted">ბოლო შესრულება: ${fixed(prev.weight,1)} კგ × ${esc(prev.reps)} · ${esc(prev.sets)} სეტი</div>`:''}<div class="co-grid co-grid-3"><div class="co-field"><label>სეტები</label><input data-log-sets type="number" min="1" max="30" value="${num(ex.sets)}" required></div><div class="co-field"><label>გამეორება</label><input data-log-reps value="${esc(ex.reps)}" required maxlength="24"></div><div class="co-field"><label>წონა (კგ)</label><input data-log-weight type="number" min="0" max="1000" step="0.5" value="${prev?.weight||0}"></div></div></div>`;}).join('')}</div>${textArea('დღის შენიშვნა','workoutNote','','როგორ ჩაიარა ვარჯიშმა?')}<button class="co-btn co-btn-primary" type="submit">შესრულების შენახვა</button></form>`,true);
  }
  function logFoodEditor(){assertMember();requireAuthorized(ctx.memberId);modal('საკვების დამატება',`<form class="co-stack" data-co-form="food-log">${catalogList()}${field('თარიღი','foodDate',ui.foodDate||today(),'date',`required max="${today()}"`)}<div class="co-food-row co-stack">${field('პროდუქტი','foodName','','text','required list="co-food-catalog" data-food-name data-co-change="catalog-food" maxlength="100"')}${field('რაოდენობა (გრამი)','foodGrams',100,'number','required min="1" max="5000" data-food-grams data-co-change="catalog-grams"')}<div class="co-grid">${field('კკალ','foodLogCalories',0,'number','min="0" max="10000" step="any" data-food-calories')}${field('ცილა (გ)','foodLogProtein',0,'number','min="0" max="1000" step="0.1" data-food-protein')}${field('ნახშირწყლები (გ)','foodLogCarbs',0,'number','min="0" max="1000" step="0.1" data-food-carbs')}${field('ცხიმი (გ)','foodLogFats',0,'number','min="0" max="1000" step="0.1" data-food-fats')}</div></div><div class="co-note">საინფორმაციო მონაცემები შეიძლება განსხვავდებოდეს პროდუქტის ეტიკეტისგან; საჭიროების შემთხვევაში შეასწორეთ.</div><button type="submit" class="co-btn co-btn-primary">დღიურში შენახვა</button></form>`);}
  function replyEditor(id){assertTrainer();const c=rows('checkins').find(x=>x.id===id);if(!c)return;requireAuthorized(c.memberId);modal('პასუხი კვირის შეფასებაზე',`<form data-co-form="reply" data-id="${esc(id)}" class="co-stack"><div class="co-note">${esc(c.note||'წევრს კომენტარი არ დაუტოვებია.')}</div>${textArea('თქვენი რეკომენდაცია და კომენტარი','reply',c.reply||'','დაწერეთ წევრისთვის უკუკავშირი...')}<button type="submit" class="co-btn co-btn-primary">პასუხის შენახვა</button></form>`);}
  function workoutDetails(id){const w=rows('workouts').find(x=>x.id===id);if(!w)return;requireAuthorized(w.memberId);modal('შესრულებული ვარჯიში',`<div class="co-note">${esc(w.dayName)} · ${shortDate(w.date)}</div><div class="co-table-wrap"><table class="co-table"><thead><tr><th>ვარჯიში</th><th>სეტები</th><th>გამეორება</th><th>წონა</th></tr></thead><tbody>${(w.exercises||[]).map(ex=>`<tr><td>${esc(ex.name)}</td><td>${esc(ex.sets)}</td><td>${esc(ex.reps)}</td><td>${fixed(ex.weight,1)} კგ</td></tr>`).join('')}</tbody></table></div>${w.note?`<div class="co-note">${esc(w.note)}</div>`:''}`);}

  function handleAction(act,el) {
    const id=el.dataset.id,index=num(el.dataset.index),subindex=num(el.dataset.subindex);
    const memberId=currentMemberId();
    switch(act) {
      case 'close-modal': dismissModal();break;
      case 'go-tab': document.querySelector(`[data-tab="${el.dataset.tab}"]`)?.click();break;
      case 'show-member-plans': ui.templateMode=false;ctx.refresh?.();break;
      case 'show-templates': ui.templateMode=true;ctx.refresh?.();break;
      case 'new-plan': planEditor(null,memberId);break;
      case 'edit-plan': {assertTrainer();const p=rows('plans').find(x=>x.id===id);if(!p)throw Error('პროგრამა ვერ მოიძებნა');requireAuthorized(p.memberId);planEditor(p,p.memberId);break;}
      case 'add-plan-day': gatherPlan();planDraft.days.push({name:`დღე ${planDraft.days.length+1}`,exercises:[{name:'',sets:3,reps:'10–12',rest:90,rpe:7,note:''}]});paintPlanEditor();break;
      case 'remove-plan-day': gatherPlan();if(planDraft.days.length>1)planDraft.days.splice(index,1);paintPlanEditor();break;
      case 'add-exercise': gatherPlan();planDraft.days[index]?.exercises.push({name:'',sets:3,reps:'10–12',rest:90,rpe:7,note:''});paintPlanEditor();break;
      case 'remove-exercise': gatherPlan();if(planDraft.days[index]?.exercises.length>1)planDraft.days[index].exercises.splice(subindex,1);else toast('დღეში მინიმუმ ერთი ვარჯიში უნდა იყოს',true);paintPlanEditor();break;
      case 'save-template': {
        assertTrainer();const p=rows('plans').find(x=>x.id===id);if(!p)throw Error('პროგრამა ვერ მოიძებნა');requireAuthorized(p.memberId);
        put('templates',{trainerId:ctx.trainerId,title:p.title,goal:p.goal,weeks:p.weeks,days:deep(p.days),createdAt:stamp()});toast('შაბლონი შენახულია');break;}
      case 'view-template': {
        assertTrainer();const p=rows('templates').find(x=>x.id===id&&x.trainerId===ctx.trainerId);if(!p)throw Error('შაბლონი არ არსებობს');
        modal(esc(p.title),planPreview(p));break;}
      case 'assign-template': {
        assertTrainer();requireAuthorized(memberId);const p=rows('templates').find(x=>x.id===id&&x.trainerId===ctx.trainerId);if(!p)throw Error('შაბლონი არ არსებობს');
        planEditor({title:p.title,goal:p.goal,weeks:p.weeks,days:deep(p.days),memberId,trainerId:ctx.trainerId,active:true},memberId);break;}
      case 'delete-template': {
        assertTrainer();const p=rows('templates').find(x=>x.id===id&&x.trainerId===ctx.trainerId);if(!p)throw Error('შაბლონი არ არსებობს');
        if(confirm('წაიშალოს ეს შაბლონი?')){remove('templates',id);toast('შაბლონი წაიშალა');}break;}
      case 'activate-plan': {
        assertTrainer();const p=rows('plans').find(x=>x.id===id);if(!p)throw Error('პროგრამა ვერ მოიძებნა');requireAuthorized(p.memberId);
        records('plans',p.memberId,ctx.trainerId).filter(x=>x.active!==false).forEach(x=>store.set(DB.plans,x.id,{...x,active:false}));
        store.set(DB.plans,id,{...p,active:true,updatedAt:stamp()});toast('პროგრამა გააქტიურდა');break;}
      case 'archive-plan': case 'archive-food-plan': {
        assertTrainer();const key=act==='archive-plan'?'plans':'foodPlans',p=rows(key).find(x=>x.id===id);if(!p)throw Error('გეგმა ვერ მოიძებნა');requireAuthorized(p.memberId);
        if(confirm('გადავიდეს გეგმა არქივში? წევრი მას ვეღარ დაინახავს.')){const {id:_,...doc}=p;store.set(DB[key],id,{...doc,active:false,updatedAt:stamp()});toast('გეგმა არქივშია');}break;}
      case 'delete-plan': case 'delete-food-plan': {
        assertTrainer();const key=act==='delete-plan'?'plans':'foodPlans',p=rows(key).find(x=>x.id===id);if(!p)throw Error('გეგმა ვერ მოიძებნა');requireAuthorized(p.memberId);
        if(confirm('სამუდამოდ წაიშალოს ეს გეგმა?')){remove(key,id);toast('გეგმა წაიშალა');}break;}
      case 'activate-food-plan': {
        assertTrainer();const p=rows('foodPlans').find(x=>x.id===id);if(!p)throw Error('გეგმა ვერ მოიძებნა');requireAuthorized(p.memberId);
        records('foodPlans',p.memberId,ctx.trainerId).filter(x=>x.active!==false).forEach(x=>store.set(DB.foodPlans,x.id,{...x,active:false}));
        store.set(DB.foodPlans,id,{...p,active:true,updatedAt:stamp()});toast('კვების გეგმა გააქტიურდა');break;}
      case 'delete-workout': {
        assertMember();const w=rows('workouts').find(x=>x.id===id);if(!w)return;requireAuthorized(w.memberId);
        if(confirm('წაიშალოს ვარჯიშის ჩანაწერი?')){remove('workouts',id);toast('ჩანაწერი წაიშალა');}break;}
      case 'new-food-plan': foodEditor(null,memberId);break;
      case 'edit-food-plan': {assertTrainer();const p=rows('foodPlans').find(x=>x.id===id);if(!p)throw Error('კვების გეგმა ვერ მოიძებნა');requireAuthorized(p.memberId);foodEditor(p,p.memberId);break;}
      case 'add-meal': gatherFood();foodDraft.meals.push({name:'ახალი კვება',time:'16:00',items:[{name:'',grams:100,calories:0,protein:0,carbs:0,fats:0}]});paintFoodEditor();break;
      case 'remove-meal': gatherFood();if(foodDraft.meals.length>1)foodDraft.meals.splice(index,1);else toast('ერთ კვებას მაინც უნდა შეიცავდეს',true);paintFoodEditor();break;
      case 'add-food-item': gatherFood();foodDraft.meals[index]?.items.push({name:'',grams:100,calories:0,protein:0,carbs:0,fats:0});paintFoodEditor();break;
      case 'remove-food-item': {
        const row=el.closest('.co-food-row'),meal=el.closest('.co-meal-editor');
        if(meal?.querySelectorAll('.co-food-row').length<=1){toast('კვებაში ერთი პროდუქტი მაინც უნდა დარჩეს',true);break;}
        row?.remove();break;}
      case 'edit-profile': profileEditor();break;
      case 'new-measure': measurementEditor();break;
      case 'new-photo': photoEditor();break;
      case 'log-workout': workoutEditor(num(el.dataset.day));break;
      case 'view-workout': workoutDetails(id);break;
      case 'new-food-log': logFoodEditor();break;
      case 'delete-food-log': {
        assertMember();const log=rows('foods').find(x=>x.id===id);if(!log)return;requireAuthorized(log.memberId);
        if(confirm('ამოიშალოს ეს საკვები დღიურიდან?')){remove('foods',id);toast('საკვები წაიშალა');}break;}
      case 'delete-photo': {
        assertMember();const photo=rows('photos').find(x=>x.id===id);if(!photo)return;requireAuthorized(photo.memberId);
        if(confirm('ნამდვილად წაიშალოს ფოტო?')){remove('photos',id);toast('ფოტო წაიშალა');}break;}
      case 'delete-measure': {
        assertMember();const measure=rows('measures').find(x=>x.id===id);if(!measure)return;requireAuthorized(measure.memberId);
        if(confirm('ნამდვილად წაიშალოს გაზომვა?')){remove('measures',id);toast('გაზომვა წაიშალა');}break;}
      case 'reply-checkin': replyEditor(id);break;
    }
  }
  function updatePlan(e) {
    assertTrainer();gatherPlan();requireAuthorized(planDraft.memberId);
    if(!planDraft.title||!planDraft.days.length||planDraft.days.some(d=>!d.name||!d.exercises.length||d.exercises.some(x=>!x.name||!x.reps||x.sets<1)))throw Error('შეავსეთ პროგრამის ყველა დღე და ვარჯიში');
    const doc={...planDraft,trainerId:ctx.trainerId,active:true,updatedAt:stamp(),createdAt:planDraft.createdAt||stamp()};
    if(!planDraft.id)records('plans',planDraft.memberId,ctx.trainerId).filter(x=>x.active!==false).forEach(x=>store.set(DB.plans,x.id,{...x,active:false}));
    put('plans',doc,planDraft.id);ui.templateMode=false;closeModal();toast('ვარჯიშის პროგრამა შენახულია');
  }
  function updateFoodPlan() {
    assertTrainer();gatherFood();requireAuthorized(foodDraft.memberId);
    if(!foodDraft.title||!foodDraft.meals.length||foodDraft.meals.some(m=>!m.name||!m.items.length||m.items.some(x=>!x.name||x.grams<=0)))throw Error('შეავსეთ კვების ყველა განყოფილება და პროდუქტი');
    // Targets left empty follow the menu itself.
    const sum=foodTotals(foodDraft.meals.flatMap(m=>m.items));
    for(const k of ['calories','protein','carbs','fats'])if(!foodDraft[k])foodDraft[k]=Math.round(sum[k]);
    const doc={...foodDraft,trainerId:ctx.trainerId,active:true,updatedAt:stamp(),createdAt:foodDraft.createdAt||stamp()};
    if(!foodDraft.id)records('foodPlans',foodDraft.memberId,ctx.trainerId).filter(x=>x.active!==false).forEach(x=>store.set(DB.foodPlans,x.id,{...x,active:false}));
    put('foodPlans',doc,foodDraft.id);closeModal();toast('კვების გეგმა შენახულია');
  }
  function formValue(form,key){return form.elements[key]?.value.trim()||'';}
  async function savePhoto(form){
    assertMember();requireAuthorized(ctx.memberId);
    if(records('photos',ctx.memberId).length>=6)throw Error('დემოში მაქსიმუმ 6 ფოტო ინახება. ახალი ფოტოს დასამატებლად წაშალეთ ძველი.');
    const file=$('co-photo-input')?.files?.[0];if(!file)throw Error('აირჩიეთ ფოტო');
    if(!file.type.startsWith('image/'))throw Error('ფაილი უნდა იყოს სურათი');
    if(file.size>12*1024*1024)throw Error('აირჩიეთ 12 მბ-ზე პატარა ფოტო');
    if(formValue(form,'photoDate')>today())throw Error('მომავალი თარიღი დაუშვებელია');
    let bitmap;try{bitmap=await createImageBitmap(file);}catch(_){throw Error('ფოტო ვერ წაიკითხა. სცადეთ JPG ან PNG ფაილი.');}
    const scale=Math.min(1,680/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const dc=canvas.getContext('2d');dc.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
    const image=canvas.toDataURL('image/jpeg',.56);
    if(image.length>320000)throw Error('სურათი მეტისმეტად დიდია. სცადეთ უფრო მცირე ფოტო.');
    put('photos',{memberId:ctx.memberId,trainerId:ctx.trainerId,date:formValue(form,'photoDate'),caption:formValue(form,'caption'),image,createdAt:stamp()});
    closeModal();toast('პროგრესის ფოტო დაემატა');
  }
  async function handleForm(form) {
    const name=form.dataset.coForm,m=currentMemberId(),t=ctx.trainerId;
    if(name==='plan'){updatePlan();return;}
    if(name==='food-plan'){updateFoodPlan();return;}
    if(name==='profile'){
      assertTrainer();requireAuthorized(m);const old=latest('profiles',m,t);
      put('profiles',{memberId:m,trainerId:t,goal:formValue(form,'goal'),activity:formValue(form,'activity'),height:num(formValue(form,'height')),
        startingWeight:num(formValue(form,'startingWeight')),targetWeight:num(formValue(form,'targetWeight')),
        limitations:formValue(form,'limitations'),notes:formValue(form,'notes'),updatedAt:stamp()},old?.id);
      closeModal();toast('წევრის პროფილი შენახულია');return;
    }
    if(name==='measure'){
      assertMember();requireAuthorized(m);const date=formValue(form,'date');if(date>today())throw Error('მომავალი თარიღი დაუშვებელია');
      const existing=records('measures',m).find(x=>x.date===date);
      put('measures',{memberId:m,trainerId:t,date,weight:num(formValue(form,'weight')),
        waist:num(formValue(form,'waist')),hip:num(formValue(form,'hip')),chest:num(formValue(form,'chest')),
        createdAt:existing?.createdAt||stamp(),updatedAt:stamp()},existing?.id);
      closeModal();toast('გაზომვა შენახულია');return;
    }
    if(name==='photo'){await savePhoto(form);return;}
    if(name==='workout'){
      assertMember();requireAuthorized(m);const p=activePlan(m,t),day=p?.days[num(form.dataset.day)];
      if(!p||!day||p.id!==form.dataset.plan)throw Error('ვარჯიშის გეგმა შეიცვალა. გახსენით ხელახლა.');
      if(formValue(form,'workoutDate')>today())throw Error('მომავალი თარიღი დაუშვებელია');
      const exercises=[...form.querySelectorAll('.co-log-row')].map(x=>({name:x.dataset.ex,sets:num(x.querySelector('[data-log-sets]').value),
        reps:x.querySelector('[data-log-reps]').value.trim(),weight:num(x.querySelector('[data-log-weight]').value)}));
      put('workouts',{memberId:m,trainerId:t,planId:p.id,dayName:day.name,date:formValue(form,'workoutDate'),exercises,
        note:formValue(form,'workoutNote'),createdAt:stamp()});closeModal();toast('ვარჯიში აღირიცხა');return;
    }
    if(name==='food-log'){
      assertMember();requireAuthorized(m);
      const nameValue=formValue(form,'foodName');if(!nameValue)throw Error('შეიყვანეთ პროდუქტის დასახელება');
      const day=formValue(form,'foodDate');if(day>today())throw Error('მომავალი თარიღი დაუშვებელია');
      put('foods',{memberId:m,trainerId:t,date:day,name:nameValue,grams:num(formValue(form,'foodGrams')),
        calories:num(formValue(form,'foodLogCalories')),protein:num(formValue(form,'foodLogProtein')),
        carbs:num(formValue(form,'foodLogCarbs')),fats:num(formValue(form,'foodLogFats')),createdAt:stamp()});
      ui.foodDate=day;closeModal();toast('საკვები დაემატა');return;
    }
    if(name==='habits'){
      assertMember();requireAuthorized(m);const day=today(),old=records('habits',m).find(x=>x.date===day);
      put('habits',{memberId:m,trainerId:t,date:day,waterMl:num(formValue(form,'waterMl')),sleepHours:num(formValue(form,'sleepHours')),
        steps:num(formValue(form,'steps')),activityMinutes:num(formValue(form,'activityMinutes')),updatedAt:stamp()},old?.id);
      toast('დღიური ჩვევები შენახულია');return;
    }
    if(name==='checkin'){
      assertMember();requireAuthorized(m);const day=today(),prev=records('checkins',m,t).find(x=>weekKey(x.date)===weekKey(day));
      const doc={...prev,memberId:m,trainerId:t,date:day,energy:num(formValue(form,'energy')),adherence:num(formValue(form,'adherence')),
        sleep:num(formValue(form,'sleep')),weight:num(formValue(form,'weight')),note:formValue(form,'note'),updatedAt:stamp(),createdAt:prev?.createdAt||stamp()};
      put('checkins',doc,prev?.id);
      if(doc.weight){
        const old=records('measures',m).find(x=>x.date===day);
        put('measures',{...old,memberId:m,trainerId:t,date:day,weight:doc.weight,createdAt:old?.createdAt||stamp(),updatedAt:stamp()},old?.id);
      }
      toast('კვირის შეფასება გაგზავნილია');return;
    }
    if(name==='reply'){
      assertTrainer();const old=rows('checkins').find(x=>x.id===form.dataset.id);if(!old)throw Error('შეფასება ვერ მოიძებნა');requireAuthorized(old.memberId);
      if(!formValue(form,'reply'))throw Error('დაწერეთ პასუხი');
      put('checkins',{...old,reply:formValue(form,'reply'),reviewedAt:stamp()},old.id);
      closeModal();toast('პასუხი გაგზავნილია');return;
    }
    if(name==='message'){
      requireAuthorized(m);const message=formValue(form,'text');if(!message)return;if(message.length>1600)throw Error('შეტყობინება მეტისმეტად გრძელია');
      put('messages',{memberId:m,trainerId:t,from:ctx.role,text:message,createdAt:stamp()});
      form.reset();toast('შეტყობინება გაიგზავნა');return;
    }
  }

  document.addEventListener('click',e=>{
    const btn=e.target.closest('[data-co-action]');if(!btn)return;
    e.preventDefault();safeCall(()=>handleAction(btn.dataset.coAction,btn));
  });
  document.addEventListener('change',e=>{
    const el=e.target;
    if(el.dataset.coChange==='client'){ui.clientId=el.value;ctx.refresh?.();return;}
    if(el.dataset.coChange==='food-date'){ui.foodDate=el.value;ctx.refresh?.();return;}
    if(['catalog-food','catalog-grams'].includes(el.dataset.coChange))autofillFood(el.closest('.co-food-row'),true);
  });
  document.addEventListener('keydown',e=>{
    if(e.target.id==='co-message-text'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();e.target.form.requestSubmit();}
  });
  document.addEventListener('submit',e=>{
    const form=e.target.closest('form[data-co-form]');if(!form)return;
    e.preventDefault();const btn=form.querySelector('button[type="submit"]');if(btn)btn.disabled=true;
    Promise.resolve().then(()=>handleForm(form)).catch(error=>{console.error('[coaching save]',error);toast(error.message||'შენახვა ვერ მოხერხდა',true);})
      .finally(()=>{if(btn?.isConnected)btn.disabled=false;});
  });

  window.FMCoaching={setContext,syncNav,render,overview,_debug:{rows,records,activePlan,authorizedMember,FOOD_CATALOG}};
})();
