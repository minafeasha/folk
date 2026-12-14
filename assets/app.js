/* الفُلك — standalone offline pastoral follow-up app, v1.2 */
(function(){
'use strict';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const TYPE_LIST=['قداس','اجتماع صلاة','خلوة','يوم روحي','يوم عمل','لقاء','نشاط آخر'];
const PAGE_NAMES={home:'نظرة عامة',people:'المخدومون',activities:'الأنشطة',attendance:'تسجيل الحضور',followups:'الافتقاد والمتابعة',reports:'التقارير',import:'استيراد Excel',settings:'الإعدادات والنسخ'};
const DAY=86400000;
const E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const attr=E;
const uuid=()=>typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():'id-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const fmtDate=s=>s?new Date(String(s).slice(0,10)+'T12:00:00').toLocaleDateString('ar-EG',{year:'numeric',month:'short',day:'numeric'}):'—';
const norm=x=>String(x??'').trim().toLowerCase().normalize('NFKC').replace(/[ًٌٍَُِّْـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[\s\-_.،,]+/g,' ');
const phoneNorm=x=>String(x??'').replace(/[^\d]/g,'').replace(/^0020/,'0').replace(/^20(?=1\d{9}$)/,'0').replace(/^(1\d{9})$/,'0$1');
const byId=(arr,id)=>arr.find(x=>x.id===id);
const compareDate=(a,b)=>String(b.date||b.createdAt||'').localeCompare(String(a.date||a.createdAt||''));
const key=s=>String(s??'');
const plural=n=>new Intl.NumberFormat('ar-EG').format(n);
let state, page='home', ui={peopleSearch:'',peopleGroup:'',activitySearch:'',checkinActivity:'',checkinSearch:'',taskFilter:'open',reportPerson:'',sheet:0,importMode:'people'}, importBook=null, pendingScheduleImport=null, db=null, storageMethod='indexeddb';
const defaultState=()=>({version:1,people:[],activities:[],attendance:[],tasks:[],dismissed:[],sample:false,settings:{theme:'light',threshold:3,baseline:2,defaultAssignee:''},updatedAt:new Date().toISOString()});
const cleanState=raw=>{
 if(!raw||typeof raw!=='object'||raw.version!==1||!Array.isArray(raw.people)||!Array.isArray(raw.activities)||!Array.isArray(raw.attendance)||!Array.isArray(raw.tasks))throw new Error('نسخة البيانات غير متوافقة مع هذا الإصدار');
 const out=defaultState();Object.assign(out,raw);out.settings=Object.assign(out.settings,raw.settings||{});
 for(const collection of ['people','activities','attendance','tasks']){
  if(out[collection].length>250000)throw new Error('حجم ملف النسخة الاحتياطية غير مناسب');
  for(const item of out[collection])if(!item||typeof item!=='object'||typeof item.id!=='string')throw new Error('بعض السجلات داخل النسخة الاحتياطية غير صالحة');
 }
 out.dismissed=Array.isArray(out.dismissed)?out.dismissed:[];return out;
};
async function openStorage(){
 try{
  if(!window.indexedDB)throw Error('IndexedDB unavailable');
  db=await new Promise((resolve,reject)=>{const req=indexedDB.open('folk-v1-storage',1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('data'))req.result.createObjectStore('data');};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error('Storage blocked'));});
  storageMethod='indexeddb';return await new Promise((resolve,reject)=>{const tx=db.transaction('data','readonly'),r=tx.objectStore('data').get('state');r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error);});
 }catch(e){console.warn('IndexedDB unavailable, using localStorage:',e);storageMethod='localStorage';try{return JSON.parse(localStorage.getItem('folk-v1-state')||'null');}catch(_){storageMethod='memory';return null;}}
}
async function save(){
 state.updatedAt=new Date().toISOString();const snapshot=JSON.stringify(state);
 if(storageMethod==='indexeddb'&&db){try{await new Promise((resolve,reject)=>{const tx=db.transaction('data','readwrite');tx.objectStore('data').put(state,'state');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});return true;}catch(e){console.error(e);storageMethod='localStorage';}}
 if(storageMethod==='localStorage'){try{localStorage.setItem('folk-v1-state',snapshot);return true;}catch(e){console.error(e);storageMethod='memory';}}
 $('#storage-notice').hidden=false;
 $('#storage-notice').textContent='تعذر حفظ التغييرات على هذا الجهاز. صدّر نسخة احتياطية JSON فورًا من الإعدادات؛ البيانات الحالية قد تُفقد عند إغلاق الصفحة.';
 toast('تعذر الحفظ المحلي، صدّر نسخة احتياطية الآن','error');return false;
}
async function commit(renderPage=true){await save();updateChrome();if(renderPage)render();}
function toast(msg,type='ok'){const el=document.createElement('div');el.className='toast '+(type==='error'?'error':'');el.textContent=msg;$('#toast-area').append(el);setTimeout(()=>el.remove(),4400);}
function updateChrome(){
 document.documentElement.dataset.theme=state.settings.theme==='dark'?'dark':'light';
 $('#theme-btn').textContent=state.settings.theme==='dark'?'☀':'☾';
 const active=state.tasks.filter(t=>t.status!=='done').length;
 const count=$('#task-nav-count');count.hidden=!active;count.textContent=active;
 const alerts=alertsNow();$('#alert-count').hidden=alerts.length===0;$('#alert-count').textContent=alerts.length;
 $('#demo-notice').hidden=!state.sample;
 if(storageMethod==='localStorage'){$('#storage-notice').hidden=false;$('#storage-notice').textContent='الجهاز يستخدم التخزين الاحتياطي للمتصفح. احتفظ بنسخة JSON بانتظام، خصوصًا على الهاتف.';}
}
function openSidebar(open){$('#sidebar').classList.toggle('open',open);$('#sidebar-overlay').hidden=!open;}
function go(next){page=next;$('.modal-backdrop').hidden=true;openSidebar(false);$('#page-crumb').textContent=PAGE_NAMES[next];$$('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===next));window.scrollTo?.(0,0);render();}
function header(title,description='',actions=''){return `<div class="page-head"><div><h1>${title}</h1>${description?`<p>${description}</p>`:''}</div>${actions?`<div class="head-actions">${actions}</div>`:''}</div>`;}
const btn=(label,action,cls='btn-primary',extra='')=>`<button class="btn ${cls}" data-action="${action}" ${extra}>${label}</button>`;
const chip=(text,color='')=>`<span class="pill ${color}">${E(text)}</span>`;
const empty=(title,desc,action='')=>`<div class="empty"><div class="empty-icon">◇</div><h3>${E(title)}</h3><p>${E(desc)}</p>${action}</div>`;
const personName=id=>byId(state.people,id)?.name||'مخدوم محذوف';
const attendanceFor=a=>state.attendance.filter(x=>x.activityId===a);
const hasAttended=(pid,aid)=>state.attendance.some(x=>x.personId===pid&&x.activityId===aid);
const actPeople=a=>state.people.filter(p=>!a.group||p.group===a.group);
const activityCount=id=>attendanceFor(id).length;
function taskStatus(t){return t.status==='done'?chip('مكتمل','green'):t.status==='progress'?chip('جارٍ التواصل','blue'):chip('بانتظار الافتقاد','orange');}
function alertsNow(){
 const now=today(),due=state.tasks.filter(t=>t.status!=='done'&&t.dueDate&&t.dueDate<=now);
 return due.sort((a,b)=>(a.dueDate||'').localeCompare(b.dueDate||''));
}
function closedActivities(){return state.activities.filter(a=>a.status==='closed'&&a.date<=today()).sort((a,b)=>a.date.localeCompare(b.date));}
function personActivities(person){return closedActivities().filter(a=>!a.group||a.group===person.group);}
function analyzePerson(person){
 const events=personActivities(person), attended=events.filter(a=>hasAttended(person.id,a.id));
 const groups={};events.forEach(a=>(groups[a.type]??=[]).push(a));
 const gaps=[];
 for(const [type,all] of Object.entries(groups)){
  const attending=all.filter(a=>hasAttended(person.id,a.id));
  if(attending.length<state.settings.baseline)continue;
  let missed=0;for(let i=all.length-1;i>=0&&!hasAttended(person.id,all[i].id);i--)missed++;
  if(missed<state.settings.threshold)continue;
  const before=all.slice(0,all.length-missed),history=before.slice(-Math.max(6,state.settings.baseline*3));
  const count=history.filter(a=>hasAttended(person.id,a.id)).length;
  if(count>=state.settings.baseline){const last=attending[attending.length-1];gaps.push({type,missed,lastDate:last.date,lastActivityId:last.id,historyCount:count,key:`gap:${person.id}:${type}:${last.id}`});}
 }
 const byType={};attended.forEach(a=>byType[a.type]=(byType[a.type]||0)+1);
 const leading=Object.entries(byType).sort((a,b)=>b[1]-a[1])[0];
 const activeTypes=Object.keys(groups).filter(t=>groups[t].length>0);
 const focused=attended.length>=3&&leading&&leading[1]/attended.length>=.8&&activeTypes.length>1;
 return {events,attended,gaps,byType,leading,focused,firstDate:attended[0]?.date,lastDate:attended[attended.length-1]?.date};
}
function summary(){const closed=closedActivities();return {people:state.people.length,closed:closed.length,attendance:state.attendance.filter(a=>closed.some(c=>c.id===a.activityId)).length,openTasks:state.tasks.filter(t=>t.status!=='done').length,alerts:alertsNow().length};}
function render(){if(!state)return;const out={home:renderHome,people:renderPeople,activities:renderActivities,attendance:renderAttendance,followups:renderTasks,reports:renderReports,import:renderImport,settings:renderSettings};$('#content').innerHTML=out[page]();}
function renderHome(){
 const s=summary();const alerts=alertsNow();const upcoming=state.activities.filter(a=>a.status==='draft').sort((a,b)=>a.date.localeCompare(b.date)).slice(0,4);
 const recent=state.tasks.filter(t=>t.status!=='done').sort((a,b)=>(a.dueDate||'').localeCompare(b.dueDate||'')).slice(0,5);
 return `<div class="hero"><div><div class="eyebrow">لوحة متابعة الخدمة</div><h1>كل شخص يستحق أن ننتبه له</h1><p>تابع المشاركة، اكتشف التغيّر في المواظبة، وحوّل الملاحظات إلى افتقاد شخصي منظم.</p><div class="mini-row">${btn('＋ تسجيل حضور','goto-attendance','btn-secondary')}${btn('＋ إضافة مخدوم','add-person','btn-secondary')}</div></div><div class="hero-symbol" aria-hidden="true">♡</div></div>
 <div class="kpi-grid"><div class="card kpi"><div class="kpi-header"><span class="kpi-label">المخدومون</span><span class="kpi-icon">♙</span></div><strong>${plural(s.people)}</strong><span class="kpi-footer">ملفات موحدة</span></div><div class="card kpi"><div class="kpi-header"><span class="kpi-label">أنشطة معتمدة</span><span class="kpi-icon">▤</span></div><strong>${plural(s.closed)}</strong><span class="kpi-footer">كشوف حضور مغلقة</span></div><div class="card kpi"><div class="kpi-header"><span class="kpi-label">مرات الحضور</span><span class="kpi-icon">✓</span></div><strong>${plural(s.attendance)}</strong><span class="kpi-footer">مشاركات مسجلة</span></div><div class="card kpi"><div class="kpi-header"><span class="kpi-label">متابعات مفتوحة</span><span class="kpi-icon">♡</span></div><strong>${plural(s.openTasks)}</strong><span class="kpi-footer">${s.alerts} مستحقة حتى اليوم</span></div></div>
 <div class="two-col"><div class="stack"><div class="card card-pad"><div class="card-title"><h2>ابدأ من هنا</h2></div><div class="three-col"><button class="action-tile" data-action="goto-import"><span class="tile-icon">↥</span><span><strong>استيراد الأسماء</strong><small>Excel أو CSV</small></span></button><button class="action-tile" data-action="goto-schedule-import"><span class="tile-icon">▤</span><span><strong>استيراد المواعيد</strong><small>جدول Excel دفعة واحدة</small></span></button><button class="action-tile" data-action="run-analysis"><span class="tile-icon">◉</span><span><strong>فحص المواظبة</strong><small>واقتراح افتقاد</small></span></button></div></div>
 <div class="card card-pad"><div class="card-title"><h2>آخر مهام الافتقاد</h2><button class="btn btn-ghost btn-xs" data-page="followups">عرض الكل</button></div>${recent.length?`<div class="list">${recent.map(t=>`<div class="list-row"><div class="avatar">♡</div><div class="list-info"><strong>${E(personName(t.personId))}</strong><small>${E(t.reason)} · ${t.dueDate?fmtDate(t.dueDate):'بلا موعد'}</small></div>${taskStatus(t)}<button class="btn btn-secondary btn-xs" data-action="view-task" data-id="${attr(t.id)}">عرض</button></div>`).join('')}</div>`:empty('لا توجد مهام مفتوحة','يمكنك إنشاء مهمة يدويًا أو تشغيل فحص المواظبة.',btn('فحص المواظبة','run-analysis','btn-secondary'))}</div></div>
 <div class="stack"><div class="card card-pad"><div class="card-title"><h2>تنبيهات تحتاج انتباهًا</h2>${chip(String(alerts.length),alerts.length?'red':'green')}</div>${alerts.length?alerts.slice(0,5).map(t=>`<div class="notice-card"><div class="avatar">!</div><div class="list-info"><strong>${E(personName(t.personId))}</strong><small>${E(t.reason)}<br>الموعد: ${fmtDate(t.dueDate)}</small></div><button class="btn btn-xs btn-secondary" data-action="view-task" data-id="${attr(t.id)}">متابعة</button></div>`).join(''):`<div class="muted-block">لا توجد مهام افتقاد متأخرة أو مستحقة اليوم.</div>`}</div>
 <div class="card card-pad"><div class="card-title"><h2>أنشطة قيد التسجيل</h2><button class="btn btn-ghost btn-xs" data-page="activities">عرض الأنشطة</button></div>${upcoming.length?upcoming.map(a=>`<div class="list-row"><div class="avatar">▤</div><div class="list-info"><strong>${E(a.title)}</strong><small>${fmtDate(a.date)} · ${E(a.type)} · ${activityCount(a.id)} حضور</small></div><button class="btn btn-secondary btn-xs" data-action="choose-checkin" data-id="${attr(a.id)}">حضور</button></div>`).join(''):empty('لا توجد أنشطة مفتوحة','أضف نشاطًا جديدًا ثم سجل حضور الأشخاص فيه.')}</div></div></div>
 ${state.people.length===0?`<div class="card card-pad section-spacer"><div class="tip">ابدأ باستيراد قائمة المخدومين. لو حابب تتعرف على التطبيق أولًا، حمّل بيانات افتراضية للتجربة، ويمكن حذفها بالكامل.</div><div class="mini-row section-spacer">${btn('تجربة ببيانات افتراضية','load-demo','btn-secondary')}${btn('استيراد ملف Excel','goto-import')}</div></div>`:''}`;
}
function renderPeople(){
 const groups=Array.from(new Set(state.people.map(p=>p.group).filter(Boolean))).sort();let rows=state.people.filter(p=>(!ui.peopleGroup||p.group===ui.peopleGroup)&&(!ui.peopleSearch||norm([p.name,p.phone,p.extraPhones,p.nameRetreat,p.nameVariants,p.group,p.church].join(' ')).includes(norm(ui.peopleSearch)))).sort((a,b)=>a.name.localeCompare(b.name,'ar'));
 return header('المخدومون','ملف واحد لكل شخص، يشمل بياناته ومشاركاته وافتقاده.',`${btn('＋ مخدوم جديد','add-person')}${btn('استيراد Excel','goto-import','btn-secondary')}`)+`<div class="panel-tools"><input id="people-search" class="search" placeholder="ابحث بالاسم أو التليفون أو المجموعة" value="${attr(ui.peopleSearch)}"><select id="people-group"><option value="">كل المجموعات</option>${groups.map(g=>`<option value="${attr(g)}" ${g===ui.peopleGroup?'selected':''}>${E(g)}</option>`).join('')}</select><span class="muted">${rows.length} شخص</span></div>
 ${rows.length?`<div class="table-wrap"><table><thead><tr><th>المخدوم</th><th>التليفون</th><th>المجموعة</th><th>آخر مشاركة</th><th>المتابعة</th><th></th></tr></thead><tbody>${rows.map(p=>{const a=analyzePerson(p);return `<tr><td><span class="cell-main">${E(p.name)}</span><div class="subtle">${E(p.church||'—')}</div></td><td dir="ltr">${E(p.phone||'—')}</td><td>${E(p.group||'غير محدد')}</td><td>${fmtDate(a.lastDate)}</td><td>${a.gaps.length?chip('يحتاج افتقاد','red'):a.focused?chip('نشاط واحد','orange'):chip(a.attended.length?'متابعة عادية':'لا يوجد حضور معتمد',a.attended.length?'green':'')}</td><td><button class="btn btn-secondary btn-xs" data-action="view-person" data-id="${attr(p.id)}">فتح الملف</button></td></tr>`}).join('')}</tbody></table></div>`:`<div class="card">${empty('لا توجد نتائج','ابدأ بإضافة مخدوم أو جرّب استيراد قائمة Excel.',btn('＋ إضافة مخدوم','add-person'))}</div>`}`;
}
function renderActivities(){let data=state.activities.filter(a=>!ui.activitySearch||norm([a.title,a.type,a.group].join(' ')).includes(norm(ui.activitySearch))).sort((a,b)=>b.date.localeCompare(a.date));return header('الأنشطة','أضف الجدول السنوي دفعة واحدة من Excel، وسجّل الحضور عند كل نشاط.',btn('استيراد جدول المواعيد','goto-schedule-import')+btn('＋ نشاط جديد','add-activity','btn-secondary'))+`<div class="panel-tools"><input class="search" id="activity-search" placeholder="ابحث عن نشاط أو نوعه" value="${attr(ui.activitySearch)}"><span class="muted">${data.length} نشاط</span></div>${data.length?`<div class="three-col">${data.map(a=>`<div class="card activity-card"><div class="activity-title"><strong>${E(a.title)}</strong>${chip(a.status==='closed'?'الكشف معتمد':'قيد التسجيل',a.status==='closed'?'green':'orange')}</div><div class="meta">${fmtDate(a.date)}${a.startTime?' · '+E(a.startTime):''} · ${E(a.type)}${a.location?' · '+E(a.location):''}<br>${a.group?'المجموعة: '+E(a.group):'متاح لكل المجموعات'}</div><div class="mini-row mb-16">${chip(`${activityCount(a.id)} حضور`,'blue')}${chip(`${actPeople(a).length} في قائمة المجموعة`)}</div><div class="activity-actions"><button class="btn btn-primary btn-xs" data-action="choose-checkin" data-id="${attr(a.id)}">${a.status==='closed'?'عرض الحضور':'تسجيل حضور'}</button><button class="btn btn-secondary btn-xs" data-action="edit-activity" data-id="${attr(a.id)}">تعديل</button></div></div>`).join('')}</div>`:`<div class="card">${empty('لم تضف أي نشاط بعد','أنشئ أول قداس أو اجتماع أو خلوة أو يوم عمل.',btn('＋ نشاط جديد','add-activity'))}</div>`}`;}
function renderAttendance(){
 const all=state.activities.slice().sort((a,b)=>b.date.localeCompare(a.date));if(!ui.checkinActivity&&all.length)ui.checkinActivity=all.find(a=>a.status==='draft')?.id||all[0].id;
 const a=byId(all,ui.checkinActivity);const present=a?attendanceFor(a.id):[];const people=a?actPeople(a).filter(p=>!ui.checkinSearch||norm([p.name,p.phone].join(' ')).includes(norm(ui.checkinSearch))).sort((x,y)=>x.name.localeCompare(y.name,'ar')):[];
 return header('تسجيل الحضور','ابحث عن المخدوم واضغط «حضر». لا يُحتسب الغياب قبل اعتماد كشف النشاط.',btn('＋ نشاط جديد','add-activity'))+`<div class="card card-pad"><div class="attendance-header"><label class="small" for="attendance-activity"><strong>النشاط:</strong></label><select id="attendance-activity">${all.length?all.map(x=>`<option value="${attr(x.id)}" ${x.id===ui.checkinActivity?'selected':''}>${E(x.title)} · ${fmtDate(x.date)} ${x.status==='closed'?'(معتمد)':''}</option>`).join(''):'<option value="">لم تضف أنشطة بعد</option>'}</select></div>${a?`<div class="mini-row mb-16">${chip(a.type)}${chip(`${present.length} حضور`,'green')}${chip(`${actPeople(a).length} مسجلين في المجموعة`)}${chip(a.status==='closed'?'الكشف معتمد':'قيد التسجيل',a.status==='closed'?'green':'orange')}</div>${a.status==='closed'?`<div class="flag-banner">الكشف مُعتمد. لعمل تصحيح، اضغط «إعادة فتح الكشف» ثم عدّل الحضور وأعِد اعتماده.</div>`:`<div class="tip mb-16">الحضور هنا يُسجّل كـ «حضر» فقط. الشخص غير المُسجّل لا يُعتبر غائبًا في التحليلات حتى اعتماد الكشف.</div>`}<div class="panel-tools"><input id="checkin-search" class="search" placeholder="ابحث عن اسم أو تليفون" value="${attr(ui.checkinSearch)}"><button class="btn btn-secondary btn-xs" data-action="add-person">＋ إضافة شخص</button><button class="btn ${a.status==='closed'?'btn-secondary':'btn-primary'}" data-action="toggle-close" data-id="${attr(a.id)}">${a.status==='closed'?'إعادة فتح الكشف':'اعتماد الكشف'}</button></div>${people.length?`<div class="checkin-grid">${people.map(p=>{const yes=hasAttended(p.id,a.id);return `<div class="checkin-person ${yes?'present':''}"><div><strong>${E(p.name)}</strong><small>${E(p.phone||p.group||'—')}</small></div><button class="btn btn-xs ${yes?'btn-secondary':'btn-primary'}" ${a.status==='closed'?'disabled':''} data-action="toggle-attendance" data-id="${attr(p.id)}" data-activity="${attr(a.id)}">${yes?'✓ حضر':'تسجيل حضور'}</button></div>`}).join('')}</div>`:empty('لا يوجد أشخاص مطابقون','أضف مخدومًا أو غيّر البحث أو مجموعة النشاط.')}`:`${empty('لا يوجد نشاط مختار','أنشئ نشاطًا أولًا لتسجيل الحضور.',btn('＋ نشاط جديد','add-activity'))}`}</div>`;
}
function renderTasks(){
 const tasks=state.tasks.filter(t=>ui.taskFilter==='all'||ui.taskFilter==='open'&&t.status!=='done'||ui.taskFilter==='done'&&t.status==='done').sort((a,b)=>{if(a.status==='done'&&b.status!=='done')return 1;if(b.status==='done'&&a.status!=='done')return -1;return (a.dueDate||'9999').localeCompare(b.dueDate||'9999');});
 return header('الافتقاد والمتابعة','كل متابعة لها شخص مسؤول وسبب ونتيجة وموعد. التنبيهات تظهر داخل التطبيق عند فتحه.',`${btn('◉ فحص المواظبة','run-analysis')}${btn('＋ مهمة يدوية','add-task','btn-secondary')}`)+`<div class="tabs"><button class="tab ${ui.taskFilter==='open'?'active':''}" data-task-filter="open">المفتوحة (${state.tasks.filter(t=>t.status!=='done').length})</button><button class="tab ${ui.taskFilter==='done'?'active':''}" data-task-filter="done">المكتملة (${state.tasks.filter(t=>t.status==='done').length})</button><button class="tab ${ui.taskFilter==='all'?'active':''}" data-task-filter="all">كل المهام (${state.tasks.length})</button></div><div class="stack">${tasks.length?tasks.map(t=>`<div class="card card-pad"><div class="activity-title"><div><h3 class="mb-8">${E(personName(t.personId))}</h3><div class="muted small">${E(t.type)} · ${E(t.reason)}</div></div>${taskStatus(t)}</div><div class="mini-row section-spacer"><span class="small muted">المسؤول: <strong>${E(t.assignee||'غير محدد')}</strong></span><span class="small muted">الموعد: <strong>${fmtDate(t.dueDate)}</strong></span>${t.status!=='done'&&t.dueDate&&t.dueDate<=today()?chip('يحتاج انتباهًا','red'):''}</div>${t.outcome?`<div class="muted-block section-spacer">آخر نتيجة: ${E(t.outcome)}</div>`:''}<div class="activity-actions section-spacer"><button class="btn btn-primary btn-xs" data-action="view-task" data-id="${attr(t.id)}">${t.status==='done'?'عرض المهمة':'تسجيل المتابعة'}</button><button class="btn btn-secondary btn-xs" data-action="view-person" data-id="${attr(t.personId)}">ملف المخدوم</button></div></div>`).join(''):`<div class="card">${empty('لا توجد مهام في هذه القائمة','افحص المواظبة لإظهار الحالات المتاحة أو أنشئ مهمة افتقاد يدويًا.')}</div>`}</div><div class="muted-block section-spacer">التنبيهات داخل التطبيق فقط. لا تُرسل رسائل واتساب أو إشعارات نظامية في الخلفية أثناء إغلاق الصفحة.</div>`;
}
function renderReports(){
 const events=closedActivities(),counts=TYPE_LIST.map(type=>({type,events:events.filter(a=>a.type===type).length,attendance:state.attendance.filter(r=>events.some(a=>a.id===r.activityId&&a.type===type)).length}));
 const max=Math.max(1,...counts.map(x=>x.attendance));
 const signals=state.people.map(p=>({p,a:analyzePerson(p)}));const gap=signals.filter(x=>x.a.gaps.length),focus=signals.filter(x=>x.a.focused),newcomers=signals.filter(x=>x.a.attended.length===1);
 let person=byId(state.people,ui.reportPerson)||state.people[0];const pInfo=person?analyzePerson(person):null;
 return header('التقارير','المشاركات الفعلية حسب النشاط، وحالات تحتاج اهتمامًا — وليس مجرد كشف غياب.',btn('تصدير الحضور CSV','export-attendance','btn-secondary'))+
 `<div class="kpi-grid"><div class="card kpi"><span class="kpi-label">بحاجة لافتقاد</span><strong>${gap.length}</strong><span class="kpi-footer">تغيّر بعد انتظام سابق</span></div><div class="card kpi"><span class="kpi-label">نشاط واحد غالبًا</span><strong>${focus.length}</strong><span class="kpi-footer">فرصة لدعوة شخصية</span></div><div class="card kpi"><span class="kpi-label">مشاركة واحدة مسجلة</span><strong>${newcomers.length}</strong><span class="kpi-footer">قد يحتاجون ترحيبًا</span></div><div class="card kpi"><span class="kpi-label">كشوف معتمدة</span><strong>${events.length}</strong><span class="kpi-footer">أساس التحليل الآلي</span></div></div>
 <div class="two-col"><div class="stack"><div class="card card-pad"><div class="card-title"><h2>المشاركة حسب نوع النشاط</h2></div>${counts.some(x=>x.attendance)?counts.map(x=>`<div class="bar-row"><div class="label">${E(x.type)}</div><div class="progress"><span style="width:${Math.round(100*x.attendance/max)}%"></span></div><div class="count">${x.attendance}</div></div>`).join(''):`<div class="muted-block">لم تُعتمد أنشطة فيها حضور بعد.</div>`}<div class="stat-note">الأرقام = مرات حضور، وليست أعداد أشخاص فريدين.</div></div><div class="card card-pad"><div class="card-title"><h2>حالات الانقطاع بعد انتظام</h2>${chip(`${gap.length} حالة`,'red')}</div>${gap.length?gap.slice(0,10).map(x=>`<div class="list-row"><div class="avatar">!</div><div class="list-info"><strong>${E(x.p.name)}</strong><small>${E(x.a.gaps.map(g=>`${g.type}: ${g.missed} أنشطة دون تسجيل حضور`).join('، '))}</small></div><button class="btn btn-secondary btn-xs" data-action="view-person" data-id="${attr(x.p.id)}">ملفه</button></div>`).join(''):`<div class="muted-block">لا تظهر حالات تستوفي شروط الانقطاع الحالية. هذا لا يعني أنه لا توجد احتياجات افتقاد أخرى.</div>`}</div></div>
 <div class="stack"><div class="card card-pad"><div class="card-title"><h2>تقرير شخص واحد</h2></div><select id="report-person">${state.people.length?state.people.map(p=>`<option value="${attr(p.id)}" ${person?.id===p.id?'selected':''}>${E(p.name)}</option>`).join(''):'<option>لا يوجد مخدومون</option>'}</select>${pInfo?`<div class="detail-grid"><div class="detail-item"><small>مرات المشاركة</small><strong>${pInfo.attended.length}</strong></div><div class="detail-item"><small>آخر حضور</small><strong>${fmtDate(pInfo.lastDate)}</strong></div></div>${Object.entries(pInfo.byType).map(([t,n])=>`<div class="mini-row mb-8"><span class="muted small">${E(t)}</span>${chip(`${n} مرات`,'blue')}</div>`).join('')||'<div class="muted-block">لا توجد مشاركة في الأنشطة المعتمدة.</div>'}${pInfo.gaps.length?`<div class="flag-banner section-spacer">تغير واضح في ${E(pInfo.gaps.map(g=>g.type).join('، '))}. يُفضّل التحقق والتواصل شخصيًا.</div>`:''}<div class="section-spacer">${btn('فتح ملف المخدوم','view-selected-person','btn-secondary')}</div>`:''}</div>
 <div class="card card-pad"><div class="card-title"><h2>المشاركة المركّزة</h2></div>${focus.length?focus.slice(0,6).map(x=>`<div class="list-row"><div class="avatar">◉</div><div class="list-info"><strong>${E(x.p.name)}</strong><small>غالبًا ${E(x.a.leading[0])} (${x.a.leading[1]} من ${x.a.attended.length})</small></div><button class="btn btn-secondary btn-xs" data-action="suggest-invite" data-id="${attr(x.p.id)}">اقتراح دعوة</button></div>`).join(''):`<div class="muted-block">لا تظهر أنماط مشاركة مركزة تستوفي الشروط حاليًا.</div>`}</div></div></div>
 ${legacyReport()}
 <div class="tip section-spacer">التحليل يعتمد على كشوف الحضور المعتمدة وعلى الأنشطة الموجهة لمجموعة الشخص. لا يدّعي معرفة أسباب الغياب ولا يستبدل التواصل الإنساني.</div>`;
}
function legacyReport(){
 const archived=state.people.filter(p=>hasLegacyData(p.legacy));if(!archived.length)return '';
 const stats=LEGACY_EVENTS.map(([,label],i)=>({label,count:archived.filter(p=>p.legacy.events?.[i]?.status==='yes').length}));
 return `<div class="card card-pad section-spacer"><div class="card-title"><h2>حضور الحصر السابق (2025–2026)</h2>${chip(`${archived.length} ملف`,'blue')}</div><p class="muted small">عدد الأشخاص المعلّم حضورهم صراحة في ملف Excel لكل نشاط. منفصل عن تقارير الحضور الجديدة، ولا ينتج عنه غياب أو مهمة افتقاد تلقائية.</p><div class="three-col">${stats.map(x=>`<div class="detail-item"><small>${E(x.label)}</small><strong>${x.count}</strong></div>`).join('')}</div></div>`;
}
function renderImport(){
 const book=importBook||[],sheet=book[ui.sheet],heads=sheet?.rows?.[0]||[];
 const data=sheet?.rows?.slice(1)||[];
 return header('استيراد Excel','استورد جدول المواعيد السنوي بالكامل أو المخدومين أو الحضور. كل العمليات على جهازك دون إنترنت.')+
 `<div class="two-col"><div class="stack"><div class="card card-pad"><div class="field"><label for="import-mode">هتستورد إيه؟</label><select id="import-mode"><option value="schedule" ${ui.importMode==='schedule'?'selected':''}>جدول المواعيد والأنشطة (دفعة واحدة)</option><option value="people" ${ui.importMode==='people'?'selected':''}>قائمة المخدومين</option><option value="attendance" ${ui.importMode==='attendance'?'selected':''}>كشف حضور لنشاط</option></select></div><div class="import-drop section-spacer"><span class="big">↥</span><h2>${ui.importMode==='schedule'?'استيراد كل المواعيد من Excel':'اختر ملف Excel من جهازك'}</h2><p>يدعم XLSX وCSV. اختَر الورقة وطابق الأعمدة وراجع البيانات قبل الحفظ.</p><input type="file" id="excel-input" accept=".xlsx,.csv,.txt" aria-label="اختر ملف Excel أو CSV"></div>${book.length?`<div class="section-spacer"><div class="field"><label for="import-sheet">ورقة البيانات</label><select id="import-sheet">${book.map((x,i)=>`<option value="${i}" ${ui.sheet===i?'selected':''}>${E(x.name)} (${Math.max(0,x.rows.length-1)} صف)</option>`).join('')}</select></div>${ui.importMode==='attendance'?`<div class="field section-spacer"><label for="import-activity">النشاط الذي تتبعه القائمة</label><select id="import-activity">${state.activities.filter(a=>a.status==='draft').map(a=>`<option value="${attr(a.id)}">${E(a.title)} · ${fmtDate(a.date)}</option>`).join('')}</select><div class="field-hint">أنشئ النشاط أولًا واترك كشف الحضور مفتوحًا.</div></div>`:''}<div class="section-spacer"><h3>مطابقة أعمدة الملف</h3>${ui.importMode==='people'&&heads.some(h=>norm(h).includes('اجمالي الحضور'))?'<div class="tip mb-16">تم التعرف على ملف حصر الفُلك: ستُحفظ المشاركات الست السابقة في ملف كل مخدوم، دون إنشاء غيابات أو تنبيهات تلقائية من السجل القديم.</div>':''}<div class="mapping-grid" id="import-mapping">${mappingFields(heads)}</div></div><div class="section-spacer"><div class="card-title"><h3>معاينة أول 5 صفوف</h3>${chip(`${data.length} صف`)}</div>${heads.length?`<div class="table-wrap preview-table"><table><thead><tr>${heads.slice(0,8).map(h=>`<th>${E(h||'بدون عنوان')}</th>`).join('')}</tr></thead><tbody>${data.slice(0,5).map(row=>`<tr>${row.slice(0,8).map(c=>`<td>${E(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:''}</div><div class="section-spacer">${btn(ui.importMode==='schedule'?'مراجعة جدول المواعيد قبل الإضافة':'استيراد البيانات الآن','confirm-import')}</div></div>`:''}</div></div>
 <div class="stack"><div class="card card-pad"><h2>${ui.importMode==='schedule'?'جدول المواعيد كله مرة واحدة':'خطوات الاستيراد'}</h2>${ui.importMode==='schedule'?`<div class="help-step"><span class="help-number">١</span><span>جهّز ملف Excel: كل صف = نشاط واحد أو موعد واحد.</span></div><div class="help-step"><span class="help-number">٢</span><span>الأعمدة: اسم النشاط، نوعه، التاريخ، الوقت، المكان، المجموعة (الأخيرتان اختياريتان).</span></div><div class="help-step"><span class="help-number">٣</span><span>راجع معاينة الإدخال؛ التطبيق يتجنب إضافة الموعد المكرر.</span></div><div class="help-step"><span class="help-number">٤</span><span>جميع الأنشطة تُنشأ بكشوف مفتوحة. اعتمد كشف النشاط بعد تسجيل حضوره فقط.</span></div><div class="section-spacer">${btn('تحميل نموذج جدول المواعيد CSV','download-schedule-template','btn-secondary')}</div>`:`<div class="help-step"><span class="help-number">١</span><span>طابق الاسم ورقم الموبايل. أعمدة الحصر القديم تُقرأ تلقائيًا لو موجودة.</span></div><div class="help-step"><span class="help-number">٢</span><span>يفحص التطبيق التكرار ويتجاوز الأسماء المتعارضة.</span></div><div class="help-step"><span class="help-number">٣</span><span>لو الملف حضورًا، اربطه بنشاط وافتح كشفه أولًا.</span></div><div class="help-step"><span class="help-number">٤</span><span>بعد اعتماد الكشوف، شغّل فحص المواظبة.</span></div>`}</div><div class="card card-pad"><h2>مهم</h2><p class="muted small">لازم الصف الأول يكون أسماء الأعمدة. صيغة التاريخ المفضلة YYYY-MM-DD أو يوم/شهر/سنة. تُقبل أيضًا تواريخ Excel الرقمية.</p><div class="tip">استيراد المواعيد لا يُسجل أي غياب، ولا يُنشئ تنبيهات افتقاد حتى يعتمد الخادم كشوف الحضور الحقيقية بعد إقامة الأنشطة.</div></div></div></div>`;
}
const PEOPLE_FIELDS=[
 ['name','الاسم *',['الاسم','اسم المخدوم','name','full name','الاسم بالكامل']],
 ['phone','رقم الموبايل',['رقم الموبايل','الموبايل','الهاتف','التليفون','التليفون المحمول','phone','mobile']],
 ['group','المجموعة',['المجموعة','الفريق','الشريحة','group']],
 ['church','الكنيسة',['الكنيسة','church']],
 ['notes','ملاحظات',['ملاحظات','notes']]
];
const PEOPLE_ARCHIVE_FIELDS=[
 ['sourceOrder','الترتيب',['الترتيب','رقم مسلسل','serial','order']],
 ['nameRetreat','الاسم في شيت الخلوة',['الاسم في شيت الخلوة','الاسم بالخلوة','اسم الخلوة']],
 ['extraPhones','أرقام تانية',['أرقام تانية','أرقام أخرى','رقم آخر','رقم إضافي']],
 ['birth','تاريخ / سنة الميلاد',['تاريخ / سنة الميلاد','تاريخ الميلاد','سنة الميلاد']],
 ['referrer','جه الخلوة عن طريق',['جه الخلوة عن طريق','عرف الخلوة عن طريق','مصدر الدعوة']],
 ['nameVariants','أشكال تانية للاسم',['أشكال تانية للاسم','أسماء أخرى','اسم بديل','أسماء بديلة']],
 ['legacyTotal','إجمالي الحضور (من 6)',['إجمالي الحضور (من 6)','إجمالي الحضور']],
 ['legacyDays','أيام الخدمة (من 4)',['أيام الخدمة (من 4)','أيام الخدمة']],
 ['legacyRetreats','الخلوات (من 2)',['الخلوات (من 2)','الخلوات']],
 ['oldDay1','يوم خدمة مارس 2025',['يوم خدمة مارس 2025']],
 ['oldDay2','يوم خدمة سبتمبر 2025',['يوم خدمة سبتمبر 2025']],
 ['oldDay3','يوم خدمة مارس 2026',['يوم خدمة مارس 2026']],
 ['oldDay4','يوم خدمة أغسطس 2026',['يوم خدمة أغسطس 2026']],
 ['oldRetreat1','الخلوة الأولى',['الخلوة الأولى','الخلوة الاولي']],
 ['oldRetreat2','الخلوة التانية',['الخلوة التانية','الخلوة الثانية']]
];
const LEGACY_EVENTS=[
 ['oldDay1','يوم خدمة مارس 2025','يوم خدمة'],['oldDay2','يوم خدمة سبتمبر 2025','يوم خدمة'],
 ['oldDay3','يوم خدمة مارس 2026','يوم خدمة'],['oldDay4','يوم خدمة أغسطس 2026','يوم خدمة'],
 ['oldRetreat1','الخلوة الأولى','خلوة'],['oldRetreat2','الخلوة التانية','خلوة']
];
function legacyStatus(raw){
 const value=String(raw??'').trim();if(!value)return null;
 const key=norm(value).replace(/\s/g,'');
 if(['1','نعم','حضر','حاضر','موجود','yes','true','y','x','✔','✓','✅','☑','تم','present'].includes(key))return 'yes';
 if(['0','لا','لميحضر','غاب','غائب','no','false','absent','❌','✗'].includes(key))return 'no';
 return null;
}
function legacyCount(raw,max){const value=String(raw??'').trim();if(!value)return null;const n=Number(asciiDigits(value));return Number.isInteger(n)&&n>=0&&n<=max?n:null;}
function importedLegacy(value){
 const events=LEGACY_EVENTS.map(([field,label,type])=>({label,type,raw:value(field),status:legacyStatus(value(field))}));
 return {total:legacyCount(value('legacyTotal'),6),days:legacyCount(value('legacyDays'),4),retreats:legacyCount(value('legacyRetreats'),2),events};
}
function hasLegacyData(v){return v&&(v.total!==null||v.days!==null||v.retreats!==null||v.events.some(e=>e.raw));}
function legacyBlock(p){
 const v=p.legacy;if(!hasLegacyData(v))return '';
 const inferred=v.events.filter(e=>e.status==='yes').length;
 const mismatch=v.total!==null&&v.events.every(e=>e.status!==null)&&inferred!==v.total;
 const summary=[v.total!==null?`إجمالي الحضور في الحصر: ${v.total} من 6`:null,v.days!==null?`أيام الخدمة: ${v.days} من 4`:null,v.retreats!==null?`الخلوات: ${v.retreats} من 2`:null].filter(Boolean);
 return `<div class="section-label">المشاركات السابقة (من ملف الحصر)</div>
 <div class="muted-block">${E(summary.join(' · ')||`المشاركات المثبتة: ${inferred}`)}<br><small>تاريخ سابق منفصل عن كشوف الأنشطة الحالية، والخانة الفارغة لا تعني غيابًا.</small>${mismatch?'<br><small>مراجعة: الإجمالي المسجل لا يطابق علامات الحضور الست.</small>':''}</div>
 ${v.events.map(e=>`<div class="list-row"><div class="list-info"><strong>${E(e.label)}</strong></div>${e.status==='yes'?chip('حضر','green'):e.status==='no'?chip('لم يحضر','orange'):chip(e.raw?'يحتاج مراجعة':'غير مسجل')}</div>`).join('')}`;
}
function fileIdentityNames(p){return [p.name,p.nameRetreat,...String(p.nameVariants||'').split(/[،,;|\n]/)].map(norm).filter(Boolean);}
function phoneList(p){return [p.phone,...String(p.extraPhones||'').split(/[،,;|/\s]+/)].map(phoneNorm).filter(Boolean);}

const SCHEDULE_FIELDS=[['title','اسم النشاط *',['اسم النشاط','النشاط','العنوان','اسم الموعد','activity','title','event','event name']],['type','نوع النشاط',['نوع النشاط','النوع','التصنيف','نوع','type','category']],['date','التاريخ *',['التاريخ','تاريخ النشاط','تاريخ الموعد','date','day','event date','start date']],['startTime','الوقت / الساعة',['الوقت','الساعة','وقت البداية','ميعاد البدء','وقت النشاط','time','start time','starts at']],['location','المكان',['المكان','الموقع','العنوان','location','place','venue']],['group','المجموعة المستهدفة',['المجموعة','الفريق','الفئة','group','target group']],['notes','ملاحظات',['ملاحظات','تفاصيل','notes','description']]];
function recommendedColumn(heads,aliases){let i=heads.findIndex(h=>aliases.some(a=>norm(h)===norm(a)));if(i>=0)return i;return heads.findIndex(h=>aliases.some(a=>norm(h).includes(norm(a))));}
function mappingFields(heads){
 const draw=fields=>fields.map(([k,title,aliases])=>{const best=recommendedColumn(heads,aliases);return `<div class="field"><label for="map-${k}">${title}</label><select class="map-field" id="map-${k}" data-map="${k}"><option value="">غير موجود</option>${heads.map((h,i)=>`<option value="${i}" ${best===i?'selected':''}>${E(h||'عمود '+(i+1))}</option>`).join('')}</select></div>`}).join('');
 if(ui.importMode==='schedule')return draw(SCHEDULE_FIELDS);
 const foundArchive=PEOPLE_ARCHIVE_FIELDS.filter(([, , aliases])=>recommendedColumn(heads,aliases)>=0).length;
 return draw(PEOPLE_FIELDS)+(foundArchive?`<div class="full"><details open class="archive-details"><summary>بيانات الحصر والمشاركات السابقة (${foundArchive} عمود متعرف عليه)</summary><div class="mapping-grid section-spacer">${draw(PEOPLE_ARCHIVE_FIELDS)}</div></details></div>`:'');
}

function renderSettings(){return header('الإعدادات والنسخ','التحكم في قواعد المتابعة والاحتفاظ بنسخة آمنة من قاعدة البيانات.')+`<div class="two-col"><div class="stack"><div class="card card-pad"><h2>قواعد الافتقاد</h2><div class="form-grid"><div class="field"><label for="setting-threshold">عدد الأنشطة المتتالية غير المحضورة للتنبيه</label><select id="setting-threshold">${[1,2,3,4,5,6].map(n=>`<option value="${n}" ${state.settings.threshold===n?'selected':''}>${n} ${n===1?'نشاط':'أنشطة'}</option>`).join('')}</select></div><div class="field"><label for="setting-baseline">عدد مرات الحضور السابقة لإثبات المواظبة</label><select id="setting-baseline">${[1,2,3,4,5].map(n=>`<option value="${n}" ${state.settings.baseline===n?'selected':''}>${n} ${n===1?'مرة':'مرات'}</option>`).join('')}</select></div><div class="field full"><label for="setting-assignee">المسؤول الافتراضي عن الافتقاد</label><input id="setting-assignee" placeholder="مثال: فريق الافتقاد" value="${attr(state.settings.defaultAssignee||'')}"></div></div><div class="section-spacer">${btn('حفظ الإعدادات','save-settings')}</div><p class="stat-note">تُنشأ مهمة افتقاد فقط عند ظهور انقطاع بعد مواظبة سابقة، وفي أنشطة المجموعة المعنية، وبعد اعتماد الكشوف.</p></div>
 <div class="card card-pad"><h2>النسخ الاحتياطية</h2><p class="muted small">البيانات على جهازك فقط ولا تتزامن تلقائيًا بين الأجهزة. احفظ ملف JSON دوريًا، خصوصًا قبل نقل الجهاز أو تنظيف بيانات المتصفح.</p><div class="mini-row">${btn('تنزيل نسخة احتياطية','export-backup')}${btn('استعادة نسخة','choose-backup','btn-secondary')}</div><input type="file" id="backup-input" accept=".json,application/json" hidden><div class="section-spacer">${btn('تصدير قائمة المخدومين CSV','export-people','btn-secondary')}${btn('تصدير الحضور CSV','export-attendance','btn-secondary')}</div></div></div>
 <div class="stack"><div class="card card-pad"><h2>مظهر التطبيق</h2><div class="mini-row">${btn('وضع فاتح','set-light',state.settings.theme==='light'?'btn-primary':'btn-secondary')}${btn('وضع داكن','set-dark',state.settings.theme==='dark'?'btn-primary':'btn-secondary')}</div></div><div class="card card-pad"><h2>الخصوصية وحماية البيانات</h2><p class="muted small">لا توجد حسابات أو خادم خارجي. البيانات محفوظة في مساحة المتصفح المحلية ولا تُرفع إلى أي مكان. لو الجهاز مشترك، احمه بقفل شاشة ولا تُسجل تفاصيل روحية أو شخصية حساسة غير ضرورية. ملفات النسخ الاحتياطية غير مشفّرة.</p><div class="muted-block">التخزين الحالي: ${storageMethod==='indexeddb'?'IndexedDB':storageMethod==='localStorage'?'localStorage (احتياطي)':'ذاكرة مؤقتة'}. التطبيق لا يرسل إشعارات خارجية عند إغلاقه.</div></div><div class="danger-zone"><h2>إعادة البدء</h2><p class="muted small">حذف بيانات التطبيق الحالية من هذا الجهاز. هذه العملية لا يمكن التراجع عنها إلا إذا كان لديك نسخة احتياطية.</p>${btn('حذف كل البيانات','wipe','btn-danger')}</div></div></div>`;}
function showModal(title,body){$('#modal').innerHTML=`<div class="modal-header"><h2>${E(title)}</h2><button class="icon-button" data-action="close-modal" aria-label="إغلاق">×</button></div>${body}`;$('#modal-backdrop').hidden=false;$('#modal').scrollTop=0;}
function closeModal(){$('#modal-backdrop').hidden=true;$('#modal').innerHTML='';}
function field(label,name,value='',props=''){return `<div class="field"><label for="field-${name}">${label}</label><input id="field-${name}" name="${name}" value="${attr(value)}" ${props}></div>`;}
function openPersonModal(id){
 const p=id?byId(state.people,id):null;
 showModal(p?'تعديل بيانات المخدوم':'إضافة مخدوم',`<form data-form="person" data-id="${attr(id||'')}"><div class="form-grid">${field('الاسم *','name',p?.name,'required maxlength="140"')}${field('التليفون','phone',p?.phone,'inputmode="tel" maxlength="35"')}${field('المجموعة','group',p?.group,'maxlength="100"')}${field('الكنيسة','church',p?.church,'maxlength="140"')}${field('أرقام تانية','extraPhones',p?.extraPhones,'maxlength="220"')}${field('الاسم في شيت الخلوة','nameRetreat',p?.nameRetreat,'maxlength="160"')}${field('أشكال تانية للاسم','nameVariants',p?.nameVariants,'maxlength="250"')}${field('تاريخ / سنة الميلاد','birth',p?.birth,'maxlength="60"')}${field('جه الخلوة عن طريق','referrer',p?.referrer,'maxlength="160"')}<div class="field full"><label for="field-notes">ملاحظات عامة (اختياري)</label><textarea id="field-notes" name="notes" maxlength="2000" placeholder="ملاحظات خدمية مختصرة فقط">${E(p?.notes||'')}</textarea></div></div><div class="modal-footer"><button class="btn btn-primary" type="submit">${p?'حفظ التعديل':'إضافة المخدوم'}</button><button type="button" class="btn btn-secondary" data-action="close-modal">إلغاء</button></div></form>`);
}
function openActivityModal(id){
 const a=id?byId(state.activities,id):null;
 const groups=Array.from(new Set(state.people.map(p=>p.group).filter(Boolean))).sort();
 showModal(a?'تعديل النشاط':'إنشاء نشاط',`<form data-form="activity" data-id="${attr(id||'')}"><div class="form-grid">${field('اسم النشاط *','title',a?.title,'required maxlength="180"')}<div class="field"><label for="activity-type">نوع النشاط</label><select name="type" id="activity-type">${Array.from(new Set([...TYPE_LIST,...(a?.type?[a.type]:[])])).map(t=>`<option value="${attr(t)}" ${a?.type===t?'selected':''}>${E(t)}</option>`).join('')}</select></div>${field('تاريخ النشاط','date',a?.date||today(),'type="date" required')}${field('الساعة (اختياري)','startTime',a?.startTime||'','type="time"')}${field('المكان','location',a?.location||'','maxlength="140"')}<div class="field"><label for="activity-group">المجموعة المستهدفة</label><select id="activity-group" name="group"><option value="">كل المجموعات</option>${groups.map(g=>`<option value="${attr(g)}" ${a?.group===g?'selected':''}>${E(g)}</option>`).join('')}${a?.group&&!groups.includes(a.group)?`<option value="${attr(a.group)}" selected>${E(a.group)}</option>`:''}</select></div><div class="field full"><label for="field-activity-notes">ملاحظات النشاط</label><textarea id="field-activity-notes" name="activityNotes" maxlength="1000">${E(a?.notes||'')}</textarea></div></div><p class="muted small section-spacer">المجموعة مهمة للتحليل: لا نحسب نشاطًا لمجموعة معينة على شخص خارجها. اتركها «كل المجموعات» لو النشاط عام.</p><div class="modal-footer"><button class="btn btn-primary" type="submit">${a?'حفظ النشاط':'إنشاء النشاط'}</button><button type="button" class="btn btn-secondary" data-action="close-modal">إلغاء</button>${a?`<button type="button" class="btn btn-danger" data-action="delete-activity" data-id="${attr(a.id)}">حذف النشاط</button>`:''}</div></form>`);
}
function viewPerson(id){
 const p=byId(state.people,id);if(!p)return toast('هذا المخدوم غير موجود','error');
 const analysis=analyzePerson(p),tasks=state.tasks.filter(t=>t.personId===id).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))),acts=analysis.attended.slice().reverse();
 showModal('ملف المخدوم',`<div class="person-detail"><div class="mini-row"><div class="avatar">${E(p.name.slice(0,1))}</div><div><h2 class="mb-0">${E(p.name)}</h2><div class="muted small">${E(p.group||'بدون مجموعة')}</div></div></div><div class="detail-grid"><div class="detail-item"><small>التليفون</small><strong dir="ltr">${E(p.phone||'—')}</strong></div><div class="detail-item"><small>الكنيسة</small><strong>${E(p.church||'—')}</strong></div><div class="detail-item"><small>مرات الحضور</small><strong>${analysis.attended.length}</strong></div><div class="detail-item"><small>آخر حضور</small><strong>${fmtDate(analysis.lastDate)}</strong></div></div>${p.extraPhones||p.nameRetreat||p.nameVariants||p.birth||p.referrer?`<div class="muted-block section-spacer">${p.extraPhones?`<div>أرقام إضافية: <b dir="ltr">${E(p.extraPhones)}</b></div>`:''}${p.nameRetreat?`<div>الاسم في كشف الخلوة: ${E(p.nameRetreat)}</div>`:''}${p.nameVariants?`<div>أسماء بديلة: ${E(p.nameVariants)}</div>`:''}${p.birth?`<div>تاريخ / سنة الميلاد: ${E(p.birth)}</div>`:''}${p.referrer?`<div>عرف الخلوة عن طريق: ${E(p.referrer)}</div>`:''}</div>`:''}${legacyBlock(p)}${p.notes?`<div class="muted-block">ملاحظات: ${E(p.notes)}</div>`:''}${analysis.gaps.length?`<div class="flag-banner section-spacer">لوحظ عدم تسجيل حضوره بعد انتظام في ${E(analysis.gaps.map(g=>g.type).join('، '))}، راجع البيانات وتواصل معه.</div>`:''}<div class="section-label">آخر المشاركات</div>${acts.length?acts.slice(0,8).map(a=>`<div class="timeline-item"><span class="dot">✓</span><span><strong>${E(a.title)}</strong><br><small>${E(a.type)} · ${fmtDate(a.date)}</small></span></div>`).join(''):`<div class="muted-block">لم يُسجل حضور في نشاط معتمد حتى الآن.</div>`}<div class="section-label">الافتقاد والمتابعة</div>${tasks.length?tasks.slice(0,5).map(t=>`<div class="list-row"><div class="avatar">♡</div><div class="list-info"><strong>${E(t.reason)}</strong><small>${E(t.assignee||'بدون مسؤول')} · ${fmtDate(t.dueDate)}</small></div>${taskStatus(t)}</div>`).join(''):`<div class="muted-block">لا توجد مهام افتقاد مسجلة.</div>`}<div class="modal-footer"><button class="btn btn-primary" data-action="new-task-person" data-id="${attr(p.id)}">＋ مهمة افتقاد</button><button class="btn btn-secondary" data-action="edit-person" data-id="${attr(p.id)}">تعديل البيانات</button><button class="btn btn-secondary" data-action="close-modal">إغلاق</button><button class="btn btn-danger" data-action="delete-person" data-id="${attr(p.id)}">حذف</button></div></div>`);
}
function taskForm(id,personId='',preset=''){const t=id?byId(state.tasks,id):null;const active=state.people.slice().sort((a,b)=>a.name.localeCompare(b.name,'ar'));
 if(!active.length){toast('أضف مخدومًا أولًا','error');return;}
 const selected=t?.personId||personId||active[0].id;
 showModal(t?'متابعة مهمة الافتقاد':'مهمة افتقاد جديدة',`<form data-form="task" data-id="${attr(id||'')}"><div class="form-grid"><div class="field"><label for="task-person">المخدوم</label><select name="personId" id="task-person" ${t?'disabled':''}>${active.map(p=>`<option value="${attr(p.id)}" ${p.id===selected?'selected':''}>${E(p.name)}</option>`).join('')}</select></div><div class="field"><label for="task-type">نوع المتابعة</label><select name="type" id="task-type">${['افتقاد','ترحيب','دعوة','متابعة أخرى'].map(x=>`<option ${x===(t?.type||'افتقاد')?'selected':''}>${E(x)}</option>`).join('')}</select></div><div class="field full">${field('سبب المتابعة','reason',t?.reason||preset,'required maxlength="250"')}</div>${field('الخادم المسؤول','assignee',t?.assignee||state.settings.defaultAssignee,'maxlength="140"')}${field('موعد المتابعة','dueDate',t?.dueDate||today(),'type="date"')}${t?`<div class="field"><label for="task-status">حالة المهمة</label><select name="status" id="task-status"><option value="open" ${t.status==='open'?'selected':''}>بانتظار الافتقاد</option><option value="progress" ${t.status==='progress'?'selected':''}>جارٍ التواصل</option><option value="done" ${t.status==='done'?'selected':''}>تمت المتابعة</option></select></div><div class="field full"><label for="task-outcome">نتيجة الافتقاد (مختصرة)</label><textarea name="outcome" id="task-outcome" maxlength="1500" placeholder="تم التواصل، يحتاج موعدًا آخر، لم يرد...">${E(t.outcome||'')}</textarea></div>${field('موعد متابعة جديدة (اختياري)','nextDate',t.nextDate||'','type="date"')}`:`<div class="field full"><label for="task-status">الحالة</label><select name="status" id="task-status"><option value="open">بانتظار الافتقاد</option><option value="progress">جارٍ التواصل</option><option value="done">تمت المتابعة</option></select></div>`}</div><div class="modal-footer"><button class="btn btn-primary" type="submit">حفظ المهمة</button><button class="btn btn-secondary" type="button" data-action="close-modal">إلغاء</button>${t?`<button class="btn btn-danger" type="button" data-action="delete-task" data-id="${attr(t.id)}">حذف المهمة</button>`:''}</div></form>`);
}
async function handleForm(e){
 const form=e.target.closest('form[data-form]');if(!form)return;
 e.preventDefault();const f=new FormData(form),get=k=>String(f.get(k)||'').trim(),id=form.dataset.id;
 if(form.dataset.form==='person'){
  const name=get('name');if(!name)return toast('اكتب اسم المخدوم','error');const phone=get('phone'),group=get('group');
  const conflict=state.people.find(p=>p.id!==id&&(phone&&phoneNorm(phone)===phoneNorm(p.phone)||norm(name)===norm(p.name)&&norm(group)===norm(p.group)));
  if(conflict)return toast('قد يكون هذا المخدوم مسجلًا بالفعل: '+conflict.name,'error');
  const data={name,phone,group,church:get('church'),notes:get('notes'),extraPhones:get('extraPhones'),nameRetreat:get('nameRetreat'),nameVariants:get('nameVariants'),birth:(/^[0-9]{5}$/.test(get('birth'))&&Number(get('birth'))>=20000?normalizeDateFromSheet(get('birth'),!!sheet.date1904):get('birth')),referrer:get('referrer')};
  if(id){const p=byId(state.people,id);if(!p)return;Object.assign(p,data);}else state.people.push({id:uuid(),...data,createdAt:new Date().toISOString()});
  await commit();closeModal();toast(id?'تم حفظ بيانات المخدوم':'تمت إضافة المخدوم');return;
 }
 if(form.dataset.form==='activity'){
  const title=get('title'),date=get('date'),type=get('type');if(!title||!date)return toast('الاسم والتاريخ مطلوبان','error');
  const group=get('group'),startTime=get('startTime'),location=get('location'),notes=get('activityNotes');const duplicate=state.activities.find(a=>a.id!==id&&norm(a.title)===norm(title)&&a.date===date&&norm(a.group)===norm(group)&&(a.startTime||'')===startTime);
  if(duplicate)return toast('هذا النشاط مسجل بالفعل في نفس التاريخ','error');
  if(id){Object.assign(byId(state.activities,id),{title,date,type,group,startTime,location,notes});}else{const item={id:uuid(),title,date,type,group,startTime,location,notes,status:'draft',createdAt:new Date().toISOString()};state.activities.push(item);ui.checkinActivity=item.id;}
  await commit();closeModal();toast(id?'تم تعديل النشاط':'تم إنشاء النشاط');return;
 }
 if(form.dataset.form==='task'){
  const personId=id?byId(state.tasks,id)?.personId:get('personId');const reason=get('reason');if(!personId||!reason)return toast('المخدوم والسبب مطلوبان','error');
  const nextDate=get('nextDate'),status=get('status'),details={personId,type:get('type'),reason,assignee:get('assignee'),dueDate:get('dueDate'),status,outcome:get('outcome'),nextDate};
  if(id){const t=byId(state.tasks,id);Object.assign(t,details);if(nextDate&&status==='done'&&nextDate>=today()&&!state.tasks.some(x=>x.originTaskId===id)){state.tasks.push({id:uuid(),personId,type:'افتقاد',reason:'متابعة بعد التواصل السابق',assignee:details.assignee,dueDate:nextDate,status:'open',outcome:'',originTaskId:id,createdAt:new Date().toISOString()});}}else state.tasks.push({id:uuid(),...details,createdAt:new Date().toISOString()});
  await commit();closeModal();toast('تم حفظ مهمة المتابعة');return;
 }
}
async function runAnalysis(){
 const events=closedActivities();if(!events.length){toast('اعتمد كشف حضور نشاط واحد على الأقل أولًا','error');return;}
 let added=0,existing=0;const found=[];
 for(const p of state.people){const info=analyzePerson(p);for(const g of info.gaps){found.push({p,g});if(state.tasks.some(t=>t.triggerKey===g.key)){existing++;continue;}
 state.tasks.push({id:uuid(),personId:p.id,type:'افتقاد',reason:`كان مواظبًا في ${g.type} ولم يُسجل حضوره في آخر ${g.missed} أنشطة معتمدة`,assignee:state.settings.defaultAssignee||'',dueDate:today(),status:'open',outcome:'',triggerKey:g.key,createdAt:new Date().toISOString()});added++;}}
 await commit();showModal('نتيجة فحص المواظبة',`<div class="detail-grid"><div class="detail-item"><small>حالات انقطاع مكتشفة</small><strong>${found.length}</strong></div><div class="detail-item"><small>مهام جديدة</small><strong>${added}</strong></div><div class="detail-item"><small>مهام مسجلة من قبل</small><strong>${existing}</strong></div><div class="detail-item"><small>الأنشطة المعتمدة</small><strong>${events.length}</strong></div></div><div class="tip">الفحص لا يعتبر كل شخص لم يحضر غائبًا. يبحث عن تغير حقيقي بعد مواظبة سابقة، ولا يكرر مهمة بنفس سبب الانقطاع السابق.</div><div class="modal-footer">${btn('فتح مهام الافتقاد','goto-followups')}${btn('إغلاق','close-modal','btn-secondary')}</div>`);
}
function toggleAttendance(pid,aid){const a=byId(state.activities,aid),p=byId(state.people,pid);if(!a||!p||a.status!=='draft')return toast('افتح كشف النشاط أولًا','error');if(a.group&&p.group!==a.group)return toast('المخدوم ليس ضمن مجموعة هذا النشاط','error');const old=state.attendance.find(x=>x.personId===pid&&x.activityId===aid);if(old)state.attendance=state.attendance.filter(x=>x.id!==old.id);else state.attendance.push({id:uuid(),personId:pid,activityId:aid,at:new Date().toISOString()});commit();}
function fileDownload(filename,text,mime='application/octet-stream'){const blob=text instanceof Blob?text:new Blob([text],{type:mime});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);}
function csvCell(value){const s=String(value??'');const safe=/^[\s]*[=+@\-]/.test(s)?"'"+s:s;return '"'+safe.replace(/"/g,'""')+'"';}
function exportCSV(mode){
 let rows;if(mode==='people')rows=[['الاسم','رقم الموبايل','أرقام تانية','الاسم في شيت الخلوة','أشكال تانية للاسم','تاريخ / سنة الميلاد','الكنيسة','جه الخلوة عن طريق','المجموعة','ملاحظات', 'إجمالي الحضور (من 6)','أيام الخدمة (من 4)','الخلوات (من 2)',...LEGACY_EVENTS.map(x=>x[1])],...state.people.map(p=>[p.name,p.phone,p.extraPhones,p.nameRetreat,p.nameVariants,p.birth,p.church,p.referrer,p.group,p.notes,p.legacy?.total??'',p.legacy?.days??'',p.legacy?.retreats??'',...LEGACY_EVENTS.map((e,i)=>p.legacy?.events?.[i]?.raw??'')])];
 else rows=[['الاسم','التليفون','المجموعة','النشاط','نوع النشاط','التاريخ'],...state.attendance.map(r=>{const p=byId(state.people,r.personId),a=byId(state.activities,r.activityId);return [p?.name,p?.phone,p?.group,a?.title,a?.type,a?.date];})];
 fileDownload(`folk-${mode}-${today()}.csv`,'\ufeff'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');toast('تم تجهيز ملف CSV');
}
function createDemo(){
 if(state.people.length||state.activities.length||state.tasks.length){if(!confirm('تحميل بيانات التجربة سيستبدل البيانات الحالية. هل تريد المتابعة؟'))return;}
 const names=['مينا سامح','مريم أشرف','يوسف فادي','ماريا عادل','بولس مجدي','سارة نبيل','أندرو رمزي','جورج أنسي'];state=defaultState();state.sample=true;
 state.people=names.map((name,i)=>({id:uuid(),name,phone:'0100000000'+i,group:i<5?'مجموعة الشباب':'مجموعة الكبار',church:'كنيسة تجريبية',notes:'بيانات افتراضية للتجربة',createdAt:new Date().toISOString()}));
 for(let i=0;i<8;i++){
  const date=new Date();date.setDate(date.getDate()-7*(7-i));const d=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  state.activities.push({id:uuid(),title:'اجتماع صلاة — أسبوع '+(i+1),type:'اجتماع صلاة',date:d,group:'مجموعة الشباب',status:'closed',createdAt:new Date().toISOString()});
 }
 for(let i=0;i<4;i++){
  const date=new Date();date.setDate(date.getDate()-14*(3-i));const d=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  state.activities.push({id:uuid(),title:'يوم عمل — '+(i+1),type:'يوم عمل',date:d,group:'',status:'closed',createdAt:new Date().toISOString()});
 }
 state.activities.forEach((a,i)=>{state.people.forEach((p,k)=>{
  const attend=a.type==='اجتماع صلاة'?(k===0?i<5:k===1?true:k===2?i%2===0:k<5&&i>=3):(k===2||k===5||k===6);
  if(attend)state.attendance.push({id:uuid(),activityId:a.id,personId:p.id,at:a.date+'T19:00:00'});
 });});
 state.settings.defaultAssignee='مسؤول الافتقاد';ui.checkinActivity='';commit();toast('تم تحميل البيانات الافتراضية');
}
function findExisting(name,phone,group,incomingAliases=[]){
 const phoneKey=phoneNorm(phone),nameKey=norm(name);
 if(phoneKey){
  const matches=state.people.filter(p=>phoneList(p).includes(phoneKey));
  if(matches.length>1)return {conflict:'رقم الموبايل موجود في أكثر من ملف؛ يحتاج مراجعة'};
  if(matches.length){const known=fileIdentityNames(matches[0]), incoming=incomingAliases.map(norm).filter(Boolean);if(!known.includes(nameKey)&&!incoming.some(n=>known.includes(n)))return {conflict:'نفس رقم الموبايل باسم مختلف: '+matches[0].name};return {person:matches[0]};}
 }
 const matches=state.people.filter(p=>fileIdentityNames(p).includes(nameKey)&&norm(p.group)===norm(group));
 if(matches.length>1)return {conflict:'أكثر من ملف باسم مطابق أو بديل بنفس المجموعة'};
 if(matches.length){if(phoneKey&&matches[0].phone&&phoneNorm(matches[0].phone)!==phoneKey&&!phoneList(matches[0]).includes(phoneKey))return {conflict:'الاسم مطابق لكن رقم الموبايل مختلف'};return {person:matches[0]};}
 return {};
}

// Schedule import accepts normal date text and true Excel date serials (1900 / 1904).
const asciiDigits=value=>String(value??'').replace(/[٠-٩۰-۹]/g,c=>{const code=c.charCodeAt(0);return String(code>=1776?code-1776:code-1632);});
function normalizeDateFromSheet(raw,legacy1904=false){
 const input=asciiDigits(raw).trim();if(!input)return '';
 const serial=Number(input);
 if(/^\d{4,6}(?:\.\d+)?$/.test(input)&&serial>=1&&serial<=100000){const epoch=legacy1904?Date.UTC(1904,0,1):Date.UTC(1899,11,30);return new Date(epoch+Math.floor(serial)*DAY).toISOString().slice(0,10);}
 let match=input.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/),year,month,day;
 if(match){[,year,month,day]=match.map(Number);}
 else{match=input.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[ T].*)?$/);if(!match)return '';day=Number(match[1]);month=Number(match[2]);year=Number(match[3]);if(year<100)year+=2000;}
 if(year<1900||year>2200||month<1||month>12||day<1||day>31)return '';
 const date=new Date(Date.UTC(year,month-1,day));if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return '';
 return `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}
function normalizeTimeFromSheet(raw){
 const s=asciiDigits(raw).trim();if(!s)return '';
 const fraction=Number(s);
 if(/^0(?:\.\d+)?$|^1(?:\.0+)?$/.test(s)&&fraction>=0&&fraction<=1){const minutes=Math.round((fraction%1)*1440)%1440;return `${String(Math.floor(minutes/60)).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`;}
 const match=s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(ص|م|صباحًا|مساءً|am|pm)?$/i);
 if(!match)return '';
 let h=Number(match[1]);const m=Number(match[2]);const ampm=match[3]?.toLowerCase()||'';
 if(m>59)return '';if(ampm){if(h<1||h>12)return '';h=(h%12)+(ampm==='م'||ampm==='مساءً'||ampm==='pm'?12:0);}else if(h>23)return '';
 return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
}
function activityType(raw){const v=String(raw||'').trim();const n=norm(v);if(!n)return 'نشاط آخر';
 if(/قداس/.test(n))return 'قداس';if(/صلاه/.test(n)&&/اجتماع/.test(n))return 'اجتماع صلاة';if(/خلو/.test(n))return 'خلوة';if(/يوم/.test(n)&&/روحي/.test(n))return 'يوم روحي';if(/عمل/.test(n))return 'يوم عمل';return v.slice(0,100);
}
function scheduleKey(a){return [norm(a.title),a.date,norm(a.group),(a.startTime||'')].join('\u241f');}
function collectScheduleImport(){
 const sheet=importBook?.[ui.sheet];if(!sheet)return {items:[],dupes:[],errors:['لا توجد ورقة بيانات']};
 const map={};$$('[data-map]').forEach(s=>map[s.dataset.map]=s.value===''?-1:Number(s.value));
 if(map.date<0)throw new Error('اختر عمود التاريخ أولًا');
 if(map.title<0&&map.type<0)throw new Error('اختر عمود اسم النشاط أو نوع النشاط');
 const val=(row,k)=>map[k]>=0?String(row[map[k]]??'').trim():'';
 const seen=new Set(state.activities.map(scheduleKey)),items=[],dupes=[],errors=[];
 sheet.rows.slice(1).forEach((row,i)=>{
  const rowNumber=i+2,rawDate=val(row,'date'),date=normalizeDateFromSheet(rawDate,!!sheet.date1904);
  let title=val(row,'title').slice(0,180),type=activityType(val(row,'type')||title);
  if(!title)title=val(row,'type').slice(0,180);
  if(!title&&!rawDate&&row.every(c=>!String(c??'').trim()))return;
  if(!title){errors.push(`صف ${rowNumber}: اسم النشاط غير موجود`);return;}
  if(!date){errors.push(`صف ${rowNumber} — ${title}: التاريخ غير صالح (${rawDate||'فارغ'})`);return;}
  const rawTime=val(row,'startTime');const numericDate=asciiDigits(rawDate).trim();const excelTime= /^\d{4,6}\.\d+$/.test(numericDate)? '0.'+numericDate.split('.')[1]:'';const embeddedTime=asciiDigits(rawDate).match(/(?:T|\s)(\d{1,2}:\d{2})(?::\d{2})?$/)?.[1]||excelTime;
  const startTime=normalizeTimeFromSheet(rawTime||embeddedTime);
  if((rawTime||embeddedTime)&&!startTime){errors.push(`صف ${rowNumber} — ${title}: الساعة غير صالحة (${rawTime||embeddedTime})`);return;}
  const item={title,type,date,startTime,location:val(row,'location').slice(0,140),group:(['الكل','الجميع','كل المجموعات','كل الفئات','عام',''].includes(norm(val(row,'group')))?'':val(row,'group').slice(0,100)),notes:val(row,'notes').slice(0,1000)};
  const k=scheduleKey(item);if(seen.has(k)){dupes.push(`صف ${rowNumber}: ${title} (${date})`);return;}
  seen.add(k);items.push(item);
 });
 return {items,dupes,errors};
}
function reviewScheduleImport(){
 const result=collectScheduleImport();pendingScheduleImport=result;
 const first=result.items.slice(0,10);
 showModal('مراجعة جدول المواعيد',`<div class="detail-grid"><div class="detail-item"><small>مواعيد جاهزة للإضافة</small><strong>${result.items.length}</strong></div><div class="detail-item"><small>مواعيد مكررة</small><strong>${result.dupes.length}</strong></div><div class="detail-item"><small>صفوف تحتاج مراجعة</small><strong>${result.errors.length}</strong></div></div>${first.length?`<h3>معاينة المواعيد الجديدة</h3><div class="table-wrap preview-table"><table><thead><tr><th>النشاط</th><th>التاريخ</th><th>الساعة</th><th>المكان</th></tr></thead><tbody>${first.map(a=>`<tr><td>${E(a.title)}</td><td>${E(a.date)}</td><td>${E(a.startTime||'—')}</td><td>${E(a.location||'—')}</td></tr>`).join('')}</tbody></table></div>`:''}${result.errors.length?`<h3>صفوف لم تُقبل</h3><div class="muted-block">${result.errors.slice(0,12).map(E).join('<hr>')}${result.errors.length>12?`<p>و${result.errors.length-12} صفوف أخرى</p>`:''}</div>`:''}${result.dupes.length?`<p class="muted small">تم تجاهل ${result.dupes.length} موعد مكرر موجود بالفعل أو مكرر داخل نفس الملف.</p>`:''}<p class="tip section-spacer">لن تُعدّل المواعيد القديمة، ولن تُسجل أي حالات غياب من استيراد المواعيد وحده.</p><div class="modal-footer"><button class="btn btn-primary" data-action="apply-schedule-import" ${!result.items.length?'disabled':''}>إضافة ${result.items.length} ${result.items.length===1?'موعد':'مواعيد'}</button>${btn('إلغاء','close-modal','btn-secondary')}</div>`);
}
async function applyScheduleImport(){const result=pendingScheduleImport;if(!result)return;
 // Revalidate duplicates in case the application state changed since preview.
 const seen=new Set(state.activities.map(scheduleKey));let added=0;
 for(const a of result.items){const k=scheduleKey(a);if(seen.has(k))continue;state.activities.push({id:uuid(),...a,status:'draft',createdAt:new Date().toISOString()});seen.add(k);added++;}
 pendingScheduleImport=null;await commit();closeModal();go('activities');toast(`تم استيراد ${added} موعد من Excel بنجاح`);
}
async function importRows(){
 if(!importBook?.length)return toast('اختر ملفًا أولًا','error');const sheet=importBook[ui.sheet];if(!sheet)return;
 if(ui.importMode==='schedule')return reviewScheduleImport();
 const mapping={};$$('[data-map]').forEach(s=>mapping[s.dataset.map]=s.value===''?-1:Number(s.value));
 if(mapping.name<0)return toast('اختيار عمود الاسم ضروري','error');
 const aId=$('#import-activity')?.value||'';
 if(ui.importMode==='attendance'&&!byId(state.activities,aId))return toast('أنشئ نشاطًا مفتوحًا لاستخدام كشف الحضور','error');
 let added=0,updated=0,registered=0,duplicates=0,skipped=0,archive=0;const issues=[];
 const value=(row,field)=>mapping[field]>=0?String(row[mapping[field]]??'').trim():'';
 for(const row of sheet.rows.slice(1)){
  const get=field=>value(row,field);
  const name=get('name'),phone=phoneNorm(get('phone'))&&/^1\d{9}$/.test(get('phone'))?'0'+get('phone'):get('phone'),group=get('group'),church=get('church'),notes=get('notes');
  if(!name){skipped++;continue;}
  const match=findExisting(name,phone,group,[get('nameRetreat'),...get('nameVariants').split(/[،,;|\n]/)]);if(match.conflict){skipped++;if(issues.length<12)issues.push(`${name}: ${match.conflict}`);continue;}
  let p=match.person;
  const addFields={nameRetreat:get('nameRetreat'),extraPhones:get('extraPhones'),birth:(/^[0-9]{5}$/.test(get('birth'))&&Number(get('birth'))>=20000?normalizeDateFromSheet(get('birth'),!!sheet.date1904):get('birth')),referrer:get('referrer'),nameVariants:get('nameVariants'),sourceOrder:get('sourceOrder')};
  const v=importedLegacy(get),hasArchive=hasLegacyData(v);
  if(!p){p={id:uuid(),name,phone,group:group||(ui.importMode==='attendance'?byId(state.activities,aId)?.group||'':''),church,notes,createdAt:new Date().toISOString()};if(ui.importMode==='people'){Object.assign(p,addFields);if(hasArchive){p.legacy=v;archive++;}}state.people.push(p);added++;}
  else if(ui.importMode==='people'){
   let changed=false;
   for(const [field,incoming] of Object.entries({phone,group,church,notes,...addFields})){
    if(incoming&&(!p[field]||['nameRetreat','extraPhones','birth','referrer','nameVariants','sourceOrder'].includes(field)&&p[field]!==incoming)){p[field]=incoming;changed=true;}
   }
   if(hasArchive){if(JSON.stringify(p.legacy||{})!==JSON.stringify(v)){p.legacy=v;changed=true;}archive++;}
   if(changed)updated++;else duplicates++;
  }
  if(ui.importMode==='attendance'){
   const activity=byId(state.activities,aId);
   if(activity.group&&p.group!==activity.group){skipped++;if(issues.length<12)issues.push(`${name}: خارج مجموعة النشاط`);continue;}
   if(!hasAttended(p.id,aId)){state.attendance.push({id:uuid(),personId:p.id,activityId:aId,at:new Date().toISOString()});registered++;}else duplicates++;
  }
 }
 await commit();
 showModal('نتيجة الاستيراد',`<div class="detail-grid"><div class="detail-item"><small>مخدومون جدد</small><strong>${added}</strong></div><div class="detail-item"><small>بيانات مكتملة</small><strong>${updated}</strong></div><div class="detail-item"><small>حضور أضيف</small><strong>${registered}</strong></div><div class="detail-item"><small>صفوف مكررة</small><strong>${duplicates}</strong></div><div class="detail-item"><small>صفوف متجاوزة / تعارض</small><strong>${skipped}</strong></div>${ui.importMode==='people'?`<div class="detail-item"><small>سجلات مشاركة سابقة</small><strong>${archive}</strong></div>`:''}</div>${issues.length?`<h3>صفوف تحتاج مراجعة</h3><div class="muted-block">${issues.map(x=>E(x)).join('<hr>')}</div>`:''}<div class="tip section-spacer">${ui.importMode==='attendance'?'راجع قائمة حضور النشاط ثم اعتمد الكشف ليُستخدم في التحليل.':'أُضيف سجل المشاركة السابق إلى ملف المخدوم دون تحويل الخانات الفارغة إلى غياب. التحليل الآلي للانقطاع يعتمد على الأنشطة الجديدة المعتمدة.'}</div><div class="modal-footer">${btn(ui.importMode==='attendance'?'الانتقال للحضور':'عرض المخدومين',ui.importMode==='attendance'?'goto-attendance':'goto-people')}${btn('إغلاق','close-modal','btn-secondary')}</div>`);
}

function restoreFocus(id){const el=$('#'+id);if(el){el.focus();const n=el.value?.length||0;try{el.setSelectionRange(n,n);}catch(_){}}}
const actions={
 'close-modal':()=>closeModal(),
 'goto-attendance':()=>go('attendance'),
 'goto-import':()=>go('import'),
 'goto-schedule-import':()=>{ui.importMode='schedule';go('import');},
 'apply-schedule-import':()=>applyScheduleImport(),
 'download-schedule-template':()=>{const headers=SCHEDULE_FIELDS.map(x=>x[1].replace(' *',''));fileDownload('folk-schedule-template.csv','\ufeff'+headers.map(csvCell).join(',')+'\r\n','text/csv;charset=utf-8');},
 'goto-people':()=>go('people'),
 'goto-followups':()=>go('followups'),
 'add-person':()=>openPersonModal(),
 'edit-person':e=>openPersonModal(e.dataset.id),
 'view-person':e=>viewPerson(e.dataset.id),
 'add-activity':()=>openActivityModal(),
 'edit-activity':e=>openActivityModal(e.dataset.id),
 'add-task':()=>taskForm(),
 'new-task-person':e=>taskForm('',e.dataset.id),
 'view-task':e=>taskForm(e.dataset.id),
 'view-selected-person':()=>viewPerson(ui.reportPerson||state.people[0]?.id),
 'suggest-invite':e=>taskForm('',e.dataset.id,'دعوة شخصية للمشاركة في نوع جديد من الأنشطة'),
 'choose-checkin':e=>{ui.checkinActivity=e.dataset.id;ui.checkinSearch='';go('attendance');},
 'toggle-attendance':e=>toggleAttendance(e.dataset.id,e.dataset.activity),
 'toggle-close':async e=>{
  const a=byId(state.activities,e.dataset.id);if(!a)return;
  if(a.status==='draft'){
   const suffix=a.date>today()?' تاريخ هذا النشاط في المستقبل.':'';
   if(!confirm(`اعتماد كشف «${a.title}»؟\nبعد اعتماده سيستخدم التطبيق سجل الحضور في التحليل.${suffix}\nراجع الحضور قبل الاعتماد.`))return;
   a.status='closed';toast('اعتمد الكشف. يمكنك الآن فحص المواظبة.');
  }else{if(!confirm('إعادة فتح الكشف تسمح بتعديل الحضور، وستتغير نتائج التحليل عند تشغيله مرة أخرى. هل تستمر؟'))return;a.status='draft';toast('أُعيد فتح الكشف');}
  await commit();
 },
 'run-analysis':()=>runAnalysis(),
 'confirm-import':()=>importRows(),
 'export-people':()=>exportCSV('people'),
 'export-attendance':()=>exportCSV('attendance'),
 'export-backup':()=>{fileDownload(`folk-backup-${today()}.json`,JSON.stringify(state,null,2),'application/json;charset=utf-8');toast('تم تجهيز النسخة الاحتياطية');},
 'choose-backup':()=>$('#backup-input')?.click(),
 'set-light':()=>{state.settings.theme='light';commit();},
 'set-dark':()=>{state.settings.theme='dark';commit();},
 'save-settings':()=>{
  state.settings.threshold=Number($('#setting-threshold').value);state.settings.baseline=Number($('#setting-baseline').value);state.settings.defaultAssignee=$('#setting-assignee').value.trim();commit();toast('حُفظت الإعدادات');
 },
 'wipe':async()=>{if(!confirm('سيُحذف كل المخدومين والأنشطة والحضور والافتقاد من هذا الجهاز. هل أنت متأكد؟'))return;if(!confirm('تأكيد نهائي: هل أخذت نسخة احتياطية؟'))return;const theme=state.settings.theme;state=defaultState();state.settings.theme=theme;importBook=null;ui.checkinActivity='';await commit();go('home');toast('تمت إعادة البدء');},
 'reset-demo':async()=>{if(!state.sample)return;if(!confirm('حذف كل بيانات التجربة الحالية؟'))return;state=defaultState();ui.checkinActivity='';await commit();go('home');},
 'load-demo':()=>createDemo(),
 'delete-person':async e=>{
  const p=byId(state.people,e.dataset.id);if(!p||!confirm(`حذف ${p.name} وكل مشاركاته ومهام افتقاده؟`))return;
  state.people=state.people.filter(x=>x.id!==p.id);state.attendance=state.attendance.filter(x=>x.personId!==p.id);state.tasks=state.tasks.filter(x=>x.personId!==p.id);
  await commit();closeModal();toast('تم حذف المخدوم وسجلاته');
 },
 'delete-activity':async e=>{
  const a=byId(state.activities,e.dataset.id);if(!a||!confirm(`حذف نشاط «${a.title}» وكل تسجيلات حضوره؟`))return;
  state.activities=state.activities.filter(x=>x.id!==a.id);state.attendance=state.attendance.filter(x=>x.activityId!==a.id);if(ui.checkinActivity===a.id)ui.checkinActivity='';await commit();closeModal();toast('تم حذف النشاط');
 },
 'delete-task':async e=>{if(!confirm('حذف هذه المهمة؟'))return;state.tasks=state.tasks.filter(x=>x.id!==e.dataset.id);await commit();closeModal();toast('حُذفت المهمة');},
};
function wireEvents(){
 document.addEventListener('click',async e=>{
  if(e.target===$('#modal-backdrop')){closeModal();return;}
  if(e.target===$('#sidebar-overlay')){openSidebar(false);return;}
  const el=e.target.closest('button[data-action],button[data-page]');if(!el||el.disabled)return;
  if(el.dataset.page){go(el.dataset.page);return;}
  const action=actions[el.dataset.action];if(action){try{await action(el);}catch(error){console.error(error);toast('حدث خطأ: '+error.message,'error');}}
 });
 document.addEventListener('submit',e=>handleForm(e).catch(err=>{console.error(err);toast(err.message,'error');}));
 document.addEventListener('change',async e=>{
  const id=e.target.id;
  if(id==='people-group'){ui.peopleGroup=e.target.value;render();}
  if(id==='attendance-activity'){ui.checkinActivity=e.target.value;ui.checkinSearch='';render();}
  if(id==='report-person'){ui.reportPerson=e.target.value;render();}
  if(id==='import-sheet'){ui.sheet=Number(e.target.value);render();}
  if(id==='import-mode'){ui.importMode=e.target.value;pendingScheduleImport=null;render();}
  if(id==='excel-input'&&e.target.files?.[0]){
   try{const file=e.target.files[0];if(file.size>30*1024*1024)throw new Error('الحد الحالي للملف 30 ميجابايت');importBook=await FolkExcel.parseFile(file);ui.sheet=0;pendingScheduleImport=null;render();toast(`تمت قراءة ${importBook.length} ورقة من ${file.name}`);}catch(err){console.error(err);toast(err.message||'تعذر قراءة الملف','error');}
  }
  if(id==='backup-input'&&e.target.files?.[0]){
   try{const text=await e.target.files[0].text();if(text.length>80_000_000)throw new Error('الملف كبير جدًا');const incoming=cleanState(JSON.parse(text));if(!confirm(`استعادة النسخة (${incoming.people.length} مخدوم، ${incoming.activities.length} نشاط) ستستبدل البيانات الموجودة على هذا الجهاز. متابعة؟`))return;state=incoming;importBook=null;ui.checkinActivity='';await commit();go('home');toast('تمت استعادة النسخة الاحتياطية');}catch(err){console.error(err);toast('فشلت الاستعادة: '+err.message,'error');}finally{e.target.value='';}
  }
 });
 document.addEventListener('input',e=>{
  const id=e.target.id;if(id==='people-search'){ui.peopleSearch=e.target.value;render();restoreFocus(id);}
  if(id==='activity-search'){ui.activitySearch=e.target.value;render();restoreFocus(id);}
  if(id==='checkin-search'){ui.checkinSearch=e.target.value;render();restoreFocus(id);}
 });
 document.addEventListener('click',e=>{const f=e.target.closest('button[data-task-filter]');if(f){ui.taskFilter=f.dataset.taskFilter;render();}});
 $('#menu-btn').addEventListener('click',()=>openSidebar(true));
 $('#theme-btn').addEventListener('click',()=>{state.settings.theme=state.settings.theme==='dark'?'light':'dark';commit();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});
}
async function init(){
 try{const old=await openStorage();state=old?cleanState(old):defaultState();}catch(err){console.error(err);state=defaultState();toast('تعذر قراءة البيانات القديمة: '+err.message,'error');}
 updateChrome();wireEvents();render();
 // SW only on secure origins; opening index.html directly remains fully offline without SW.
 if('serviceWorker'in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('./sw.js').catch(err=>console.warn('SW unavailable',err));
}
window.FolkApp={getState:()=>JSON.parse(JSON.stringify(state||{})),analyzePersonId:id=>{const p=byId(state.people,id);return p?analyzePerson(p):null;},parseCSV:text=>FolkExcel.parseCSV(text),parseScheduleDate:normalizeDateFromSheet,parseScheduleTime:normalizeTimeFromSheet,collectScheduleImport};
init();
})();
