import {analyze,reportRows} from './visit-analysis.js';
import {JUDGMENTS,LEVELS,SCHOOL,REPORT_TITLE,PRINCIPAL} from './visit-criteria.js';

const subjects=['الرياضيات','العلوم','اللغة العربية','اللغة الإنجليزية','التربية الإسلامية','الاجتماعيات والمواطنة'];
const categories=['المواد الأساسية','المواد غير الأساسية'];
const patterns=[/^(ال)?رياضيات$/,/^(ال)?علوم$/,/^(ال)?عربيه?$/,/^(ال)?انجليزيه?$/,/^(التربيه)?(ال)?اسلاميه$|^(ال)?دين$/,/^(ال)?اجتماعيات(والمواطنه)?$/];
function subjectIndex(name){
 const key=(name||'').replace(/[إأآ]/g,'ا').replace(/ة/g,'ه').replace(/[\sـً-ْ]/g,'').replace(/^(ال)?لغه/,'');
 return patterns.findIndex(p=>p.test(key));
}
export function grouped(snapshot,choice,latest){
 const byTeacher=new Map((snapshot.teachers||[]).map(t=>[t.id,t.department]));
 const chosen=i=>i>=0&&(choice==='both'||(i<4)===(choice==='basic'));
 let rows=snapshot.visits.filter(v=>v.status==='final').map(v=>({...v,
  index:subjectIndex(v.subject?.trim()||byTeacher.get(v.teacher_id))
 })).filter(v=>chosen(v.index));
 const total=rows.length;
 if(latest){
  rows.sort((a,b)=>a.visit_date.localeCompare(b.visit_date)||Number(a.visit_number||0)-Number(b.visit_number||0)||String(a.created_at).localeCompare(String(b.created_at))||a.id.localeCompare(b.id));
  rows=[...new Map(rows.map(v=>[v.teacher_id,v])).values()];
 }
 const summary=visits=>analyze({...snapshot,visits});
 const groups=categories.map((name,i)=>({name,...summary(rows.filter(v=>Number(v.index>=4)===i))}));
 const departments=subjects.map((name,i)=>({name,...summary(rows.filter(v=>v.index===i))})).filter((_,i)=>chosen(i));
 return {total,overall:summary(rows),groups:choice==='both'?groups:[groups[Number(choice!=='basic')]],departments};
}
const pct=(n,d)=>d?(100*n/d).toFixed(1)+'٪':'—';
function table(head,rows){
 return '<div class="table-scroll"><table><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function rates(d){
 return d.counts.map(n=>pct(n,d.n));
}
function breakdown(items){
 return table(['النطاق','المعلمات','الزيارات','الأحكام',...JUDGMENTS],items.map(a=>[a.name,a.teacherCount,a.visitCount,a.judgment.n,...rates(a.judgment)]));
}
function matrix(a){
 const colors=['#f8adad','#f9deb0','#c0d9ed','#b4e3bb'];
 const rows=reportRows(a).map(r=>{
  const domain=r.kind==='domain';
  const cells=r.counts.map((n,i)=>{
   const ratio=r.n?100*n/r.n:0;
   const fill=domain?'':'background-image:linear-gradient(to left,'+colors[i]+' '+ratio+'%,transparent '+ratio+'%)';
   return '<td dir="ltr" style="'+fill+'">'+(r.n?ratio.toFixed(2)+'%':'—')+'</td>';
  });
  return '<tr class="'+(domain?'domain':'')+'"><td>'+(domain?'':r.id)+'</td><td>'+r.text+' (ن = '+r.n+')</td>'+cells.join('')+'</tr>';
 });
 return '<div class="table-scroll"><table class="report-table"><thead><tr><th>الرقم</th><th>المعايير</th>'+LEVELS.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
}
function detail(a){
 if(!a.visitCount)return '<h3>'+a.name+' · لا توجد زيارات متاحة</h3>';
 const ranked=a.criteria.filter(c=>c.n).map(c=>({...c,score:(c.counts[2]+c.counts[3])/c.n})).sort((a,b)=>b.score-a.score);
 const list=items=>items.map(c=>c.text+' ('+pct(c.score,1)+')').join('، ')||'لا توجد معايير ضمن هذا النطاق';
 return '<h3>'+a.name+'</h3>'+JUDGMENTS.map((name,i)=>'<div class="groupBar"><span>'+name+'</span><span><i style="width:'+(a.judgment.percent?.[i]||0)+'%"></i></span>'+rates(a.judgment)[i]+'</div>').join('')+
 '<p><b>نقاط القوة</b> · أعلى المعايير التي تجاوز فيها الأداء التوقعات في نصف التقييمات على الأقل</p><p>'+list(ranked.filter(c=>c.score>=.5).slice(0,3))+'</p>'+
 '<p><b>أولويات التطوير</b> · أعلى نسب الوفاء الجزئي بالتوقعات</p><p>'+list(ranked.map(c=>({...c,score:c.counts[0]/c.n})).filter(c=>c.score>0).sort((a,b)=>b.score-a.score).slice(0,3))+'</p>';
}
export async function showGroups(ctx,f,capture,target){
 const choice=document.querySelector('#category').value,latest=document.querySelector('#basis').value==='latest';
 const deps=[...new Set(ctx.grants.map(g=>g.department).filter(d=>subjectIndex(d)>=0))];
 const snapshots=ctx.all?[await capture({...f,scope:'school'})]:await Promise.all(deps.map(department=>capture({...f,scope:'department',department})));
 const data=Object.fromEntries(['visits','teachers','ratings','details'].map(k=>[k,snapshots.flatMap(s=>s[k]||[])]));
 const {overall,groups,departments,total}=grouped(data,choice,latest);
 const heading=groups.length===2?'جميع المواد · مقارنة الفئتين':groups[0].name;
 const roster=new Set(ctx.teachers?.filter(t=>t.active!==false&&(!f.academic_year||t.academic_year===f.academic_year)&&[t.department,...(t.departments||[])].some(d=>departments.some(a=>subjectIndex(d)===subjects.indexOf(a.name)))).map(t=>t.id));
 const covered=new Set(overall.visits.filter(v=>roster.has(v.teacher_id)).map(v=>v.teacher_id));
 target.innerHTML='<section class="groupReport"><div class="report-head"><img src="school-logo.png" alt="شعارات المدرسة"><b>'+SCHOOL+'<br>'+REPORT_TITLE+'</b><div class="period"></div><b>'+heading+'</b></div>'+
 '<div class="groupStats"><span>عدد الزيارات<br>'+overall.visitCount+'</span><span>المعلمات اللاتي تمت زيارتهن<br>'+overall.teacherCount+'</span><span>المعلمات في سجل الفئة<br>'+roster.size+'</span><span>نسبة التغطية<br>'+pct(covered.size,roster.size)+'</span></div>'+
 matrix(overall)+'<div>ن = عدد التقييمات الصالحة. تُحتسب نسب المجال من المعايير المقيّمة فقط. التغطية تخص المعلمات النشطات في سجل الفئة.</div><div class="permissions"></div><div class="signatures"><div>المديرة المساعدة<br><span id="groupSupervisor"></span></div><div>للاعتماد، مديرة المدرسة<br>'+PRINCIPAL+'</div></div></section>'+
 '<section class="groupExtra"><h3>'+heading+' · توزيع الأحكام النهائية</h3><div>الزيارات المعتمدة في النطاق '+total+' · الزيارات المحتسبة '+overall.visitCount+'</div>'+
 breakdown(groups.length===2?[...groups,{name:'الإجمالي',...overall}]:groups)+
 '<h3>المقارنة بين الأقسام</h3>'+breakdown(departments)+
 '<p>تُحسب النسب من الأحكام والتقييمات المتاحة فقط. تشير الشرطة إلى غياب البيانات. تُحسب المعلمة مرة واحدة في الإجمالي ولو زِيرت في مادتين.</p>'+groups.map(detail).join('')+
 '</section>'+
 (groups.length===2?groups.filter(a=>a.visitCount).map(a=>'<section class="groupReport"><h3>تفصيل المعايير · '+a.name+'</h3>'+matrix(a)+'</section>').join(''):'');
 target.querySelector('#groupSupervisor').textContent=document.querySelector('#supervisor').value.trim()||'أ. حصه سند الفضاله';
 target.querySelector('.period').textContent=[f.academic_year,f.semester?'الفصل '+f.semester:'الفصلان',f.from?'من '+f.from:'',f.to?'إلى '+f.to:'',f.visit_type,latest?'آخر زيارة لكل معلمة ضمن النطاق المختار':'جميع الزيارات'].filter(Boolean).join(' · ');
 target.querySelector('.permissions').textContent=ctx.all?'':'النتائج محدودة بصلاحيات الحساب في '+deps.join('، ')+' وقد لا تشمل جميع المعايير.';
 const signatures=target.querySelector('.signatures');
 function copySignatures(){
  const copy=signatures.cloneNode(true);
  copy.querySelector('span').removeAttribute('id');
  return copy;
 }
 target.querySelector('.groupExtra').append(copySignatures());
 const cover=document.createElement('section');
 cover.className='visitCover';
 cover.innerHTML='<div><img src="school-logo.png" alt="شعار المدرسة"><div>'+SCHOOL+'</div></div>'+
 '<div class="coverTitle">نتائج تحليل الزيارات الصفية<br><strong>في '+(groups.length===2?'المواد الأساسية وغير الأساسية':heading)+'</strong><div class="coverYear"></div></div>';
 cover.querySelector('.coverYear').textContent=[f.academic_year?'العام الدراسي '+String.fromCharCode(8294)+f.academic_year+String.fromCharCode(8297):'',f.semester?('الفصل الدراسي '+(String(f.semester)==='1'?'الأول':'الثاني')):''].filter(Boolean).join(' · ');
 cover.append(copySignatures());
 target.prepend(cover);
 return overall.visitCount;
}
