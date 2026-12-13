import {showGroups} from './visit-groups.js?v=20261213-track';
let revision=0;
import {context,readAll,capture,saveReport,option,status,showIdentity,handleError} from './visit-data.js';
import {ANALYSES,TYPES} from './visit-criteria.js';
import {analyze,compare} from './visit-analysis.js';
import {renderAnalysis,renderComparison} from './visit-view.js';
const form=document.getElementById('filters'),results=document.getElementById('results'),field=n=>form.elements.namedItem(n),mode=document.getElementById('compareMode'),make=document.getElementById('makeReport');let ctx,visits=[],currentFilters=null,compareFilters=null;
function scopeChanged(){
 const tracking=field('scope').value==='tracking';
 const grouped=tracking||field('scope').value==='groups';
 document.getElementById('trackScope').parentElement.hidden=!tracking;
 document.body.classList.toggle('groups',grouped);
 for(const id of ['category','basis'])document.getElementById(id).parentElement.hidden=!grouped||tracking;
 document.getElementById('analysisType').parentElement.hidden=grouped;
 mode.closest('details').hidden=grouped;
 make.textContent=grouped?'طباعة / حفظ PDF':'حفظ وعرض التقرير';
document.getElementById('teacherLabel').hidden=field('scope').value!=='teacher';document.getElementById('departmentLabel').hidden=field('scope').value!=='department';if(field('scope').value!=='teacher'&&mode.value==='visits')mode.value='';compareChanged();}
function compareChanged(){document.getElementById('compareDates').hidden=mode.value!=='periods';document.getElementById('compareVisits').hidden=mode.value!=='visits';}
function fillVisits(){for(const id of ['visitA','visitB']){const s=document.getElementById(id);s.replaceChildren();visits.filter(v=>v.teacher_id===field('teacher_id').value&&v.status==='final').forEach(v=>option(s,v.id,v.visit_date+' — '+v.lesson_title));}}
function filters(){const f=Object.fromEntries(new FormData(form));if(f.scope!=='teacher')delete f.teacher_id;if(f.scope!=='department')delete f.department;return f;}
function comparison(f){let b=null;if(mode.value==='periods'){if(!document.getElementById('fromB').value||!document.getElementById('toB').value)throw new Error('حددي بداية ونهاية الفترة الثانية.');b={...f,from:document.getElementById('fromB').value,to:document.getElementById('toB').value};}if(mode.value==='semesters'){delete f.from;delete f.to;f.semester='1';b={...f,semester:'2'};}if(mode.value==='visits'){if(f.scope!=='teacher')throw new Error('مقارنة الزيارتين تتطلب اختيار معلمة.');const a=document.getElementById('visitA').value,bid=document.getElementById('visitB').value;if(!a||!bid||a===bid)throw new Error('اختاري زيارتين مختلفتين.');const va=visits.find(v=>v.id===a),vb=visits.find(v=>v.id===bid);f.visit_id=a;f.from=va.visit_date;f.to=va.visit_date;f.academic_year=va.academic_year;delete f.semester;delete f.visit_type;b={...f,visit_id:bid,from:vb.visit_date,to:vb.visit_date,academic_year:vb.academic_year};}return b;}
async function init(){try{ctx=await context();showIdentity(ctx);if(!ctx.teachers.length)throw new Error('لم يربط حسابكِ بعد بسجل المعلمات أو بالقسم المسموح. تواصلي مع إدارة المدرسة.');option(field('scope'),'teacher','المعلمات');if(ctx.all||ctx.grants.length)option(field('scope'),'department','الأقسام');if(ctx.all)option(field('scope'),'school','المدرسة');if(ctx.all||ctx.grants.length)option(field('scope'),'groups','التحليل حسب فئة المواد');if(ctx.all||ctx.grants.length)option(field('scope'),'tracking','تتبّع أداء المعلمات');ctx.teachers.forEach(t=>option(field('teacher_id'),t.id,t.full_name+' — '+t.department));[...new Set(ctx.teachers.map(t=>t.department))].sort().forEach(d=>option(field('department'),d,d));[...new Set(ctx.teachers.map(t=>t.academic_year))].sort().reverse().forEach(y=>option(field('academic_year'),y,y));TYPES.forEach(t=>option(field('visit_type'),t,t));ANALYSES.forEach(([v,t])=>option(document.getElementById('analysisType'),v,t));document.getElementById('analysisType').value='unified-percent';visits=await readAll('classroom_visits','visit_date');const params=new URLSearchParams(location.search);if(ctx.teachers.some(t=>t.id===params.get('teacher')))field('teacher_id').value=params.get('teacher');if(['groups','tracking'].includes(params.get('scope'))&&(ctx.all||ctx.grants.length))field('scope').value=params.get('scope');fillVisits();scopeChanged();form.hidden=false;status('اختاري النطاق والفترة ثم اعرضي التحليل. النتائج تأتي من الزيارات المعتمدة المحفوظة.');if(params.get('visit')&&visits.some(v=>v.id===params.get('visit')&&v.teacher_id===field('teacher_id').value)){currentFilters={...filters(),visit_id:params.get('visit')};const a=analyze(await capture(currentFilters));renderAnalysis(results,a,'visit-form');results.hidden=false;document.getElementById('analysisType').value='visit-form';make.disabled=false;}}catch(e){handleError(e);}}
form.addEventListener('input',()=>{revision++;make.disabled=true;currentFilters=null;results.hidden=true;});field('scope').addEventListener('change',scopeChanged);field('teacher_id').addEventListener('change',fillVisits);mode.addEventListener('change',compareChanged);
form.addEventListener('submit',async e=>{e.preventDefault();make.disabled=true;const run=document.getElementById('run');run.disabled=true;try{currentFilters=filters();if(currentFilters.from&&currentFilters.to&&currentFilters.from>currentFilters.to)throw new Error('تاريخ البداية يجب أن يسبق النهاية.');if(['groups','tracking'].includes(currentFilters.scope)){
 const token=revision;
 results.hidden=true;
 status('جار تحليل المواد…');
 const count=await showGroups(ctx,currentFilters,capture,results);
 if(token!==revision)return;
 results.hidden=false;
 make.disabled=!count;
 status(count?'اختاري طباعة ثم حفظ بتنسيق PDF لتنزيل التقرير.':'لا توجد زيارات معتمدة متاحة ضمن الاختيار.');
 return;
}
compareFilters=comparison(currentFilters);status('جار احتساب الزيارات الفعلية…');const a=analyze(await capture(currentFilters)),b=compareFilters?analyze(await capture(compareFilters)):null;renderAnalysis(results,a,document.getElementById('analysisType').value);if(b)renderComparison(results,compare(a,b));results.hidden=false;make.disabled=false;status(a.visitCount?'تم حساب التحليل. يمكن حفظ التقرير للقراءة والتصدير.':'لا توجد زيارات في هذا النطاق والفترة. لا تظهر نسب أداء دون تقييمات.');}catch(e){handleError(e);}finally{run.disabled=false;}});
make.addEventListener('click',async()=>{if(['groups','tracking'].includes(currentFilters?.scope)){window.print();return;}make.disabled=true;try{if(!currentFilters)throw new Error('اعرضي التحليل أولًا.');const id=await saveReport(currentFilters,compareFilters,document.getElementById('analysisType').value,document.getElementById('supervisor').value.trim());location.assign('visit-report.html?id='+encodeURIComponent(id));}catch(e){handleError(e);make.disabled=false;}});void init();
