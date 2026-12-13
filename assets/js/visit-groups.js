import {analyze} from './visit-analysis.js';
import {JUDGMENTS,LEVELS,SCHOOL} from './visit-criteria.js';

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
function detail(a){
 if(!a.visitCount)return '<h3>'+a.name+' · لا توجد زيارات متاحة</h3>';
 const ranked=a.criteria.filter(c=>c.n).map(c=>({...c,score:(c.counts[2]+c.counts[3])/c.n})).sort((a,b)=>b.score-a.score);
 const list=items=>items.map(c=>c.text+' ('+pct(c.score,1)+')').join('، ')||'لا توجد معايير ضمن هذا النطاق';
 return '<h3>'+a.name+'</h3>'+JUDGMENTS.map((name,i)=>'<div class="groupBar"><span>'+name+'</span><span><i style="width:'+(a.judgment.percent?.[i]||0)+'%"></i></span>'+rates(a.judgment)[i]+'</div>').join('')+
 '<p><b>نقاط القوة</b> · أعلى المعايير التي تجاوز فيها الأداء التوقعات في نصف التقييمات على الأقل</p><p>'+list(ranked.filter(c=>c.score>=.5).slice(0,3))+'</p>'+
 '<p><b>أولويات التطوير</b> · أعلى نسب الوفاء الجزئي بالتوقعات</p><p>'+list(ranked.map(c=>({...c,score:c.counts[0]/c.n})).filter(c=>c.score>0).sort((a,b)=>b.score-a.score).slice(0,3))+'</p>'+
 table(['المعيار','التقييمات',...LEVELS],a.criteria.map(c=>[c.text,c.n,...rates(c)]));
}
export async function showGroups(ctx,f,capture,target){
 const choice=document.querySelector('#category').value,latest=document.querySelector('#basis').value==='latest';
 const deps=[...new Set(ctx.grants.map(g=>g.department).filter(d=>subjectIndex(d)>=0))];
 const snapshots=ctx.all?[await capture({...f,scope:'school'})]:await Promise.all(deps.map(department=>capture({...f,scope:'department',department})));
 const data=Object.fromEntries(['visits','teachers','ratings','details'].map(k=>[k,snapshots.flatMap(s=>s[k]||[])]));
 const {overall,groups,departments,total}=grouped(data,choice,latest);
 const heading=groups.length===2?'جميع المواد · مقارنة الفئتين':groups[0].name;
 target.innerHTML='<h2>'+SCHOOL+' | '+heading+'</h2><p class="period"></p><p class="permissions"></p>'+
 '<p>الزيارات المعتمدة في النطاق '+total+' · الزيارات المحتسبة '+overall.visitCount+' · المعلمات اللاتي تمت زيارتهن '+overall.teacherCount+'</p>'+
 breakdown(groups.length===2?[...groups,{name:'الإجمالي',...overall}]:groups)+
 '<h3>المقارنة بين الأقسام</h3>'+breakdown(departments)+
 '<p>تُحسب النسب من الأحكام والتقييمات المتاحة فقط. تشير الشرطة إلى غياب البيانات. تُحسب المعلمة مرة واحدة في الإجمالي ولو زِيرت في مادتين.</p>'+groups.map(detail).join('');
 target.querySelector('.period').textContent=[f.academic_year,f.semester?'الفصل '+f.semester:'الفصلان',f.from?'من '+f.from:'',f.to?'إلى '+f.to:'',f.visit_type,latest?'آخر زيارة لكل معلمة ضمن النطاق المختار':'جميع الزيارات',document.querySelector('#supervisor').value].filter(Boolean).join(' · ');
 target.querySelector('.permissions').textContent=ctx.all?'يشمل التحليل المواد الست وفق الفئة المختارة.':'النتائج محدودة بصلاحيات الحساب في '+deps.join('، ')+' وقد لا تشمل جميع المعايير.';
 return overall.visitCount;
}
