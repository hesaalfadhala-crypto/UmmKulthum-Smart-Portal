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
 const chosen=i=>i>=0&&(/^\d$/.test(choice)?i===Number(choice):choice==='both'||(i<4)===(choice==='basic'));
 let rows=snapshot.visits.filter(v=>v.status==='final').map(v=>({...v,
  index:subjectIndex(v.subject?.trim()||byTeacher.get(v.teacher_id))
 })).filter(v=>chosen(v.index));
 const total=rows.length;
 if(latest){
  rows.sort((a,b)=>a.visit_date.localeCompare(b.visit_date)||Number(a.visit_number||0)-Number(b.visit_number||0)||String(a.created_at).localeCompare(String(b.created_at))||String(a.id).localeCompare(String(b.id)));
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
 const tracking=f.scope==='tracking';
 const track=document.querySelector('#trackScope');
 const choice=tracking?track.value:document.querySelector('#category').value,latest=!tracking&&document.querySelector('#basis').value==='latest';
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
 if(tracking){
  cover.querySelector('.coverTitle').firstChild.textContent='تتبّع أداء المعلمات في الزيارات الصفية';
  cover.querySelector('strong').textContent=track.selectedOptions[0].textContent;
  const period=target.querySelector('.period'),permissions=target.querySelector('.permissions');
  const pages=trackingPages(overall,ctx.teachers,copySignatures);
  pages[0].querySelector('h3').after(period,permissions);
  target.replaceChildren(...pages);
 }
 target.prepend(cover);
 return overall.visitCount;
}

const trendNames={up:'تحسّن',down:'تراجع',same:'ثبات',single:'زيارة واحدة',missing:'حكم غير متاح'};
export function teacherProgress(a,teachers){
 const names=new Map(teachers.map(t=>[t.id,t.full_name]));
 const judgments=new Map(a.details.filter(d=>JUDGMENTS[d.final_judgment-1]).map(d=>[d.visit_id,d.final_judgment]));
 const ratings=new Map(a.ratings.filter(r=>LEVELS[r.level-1]).map(r=>[r.visit_id+':'+r.criterion_id,r.level]));
 const byTeacher=new Map();
 for(const visit of a.visits){
  if(!byTeacher.has(visit.teacher_id))byTeacher.set(visit.teacher_id,[]);
  byTeacher.get(visit.teacher_id).push({...visit,grade:judgments.get(visit.id)});
 }
 return Array.from(byTeacher,([id,visits])=>{
  visits.sort((a,b)=>a.visit_date.localeCompare(b.visit_date)||Number(a.visit_number||0)-Number(b.visit_number||0)||String(a.created_at).localeCompare(String(b.created_at))||String(a.id).localeCompare(String(b.id)));
  const first=visits[0],last=visits.at(-1);
  const status=visits.length===1?'single':!first.grade||!last.grade?'missing':last.grade>first.grade?'up':last.grade<first.grade?'down':'same';
  const changes=a.criteria.map(c=>{
   const start=ratings.get(first.id+':'+c.id),end=ratings.get(last.id+':'+c.id);
   return visits.length>1&&start&&end?end-start:null;
  });
  const comparable=changes.filter(x=>x!==null);
  return {name:names.get(id)||'اسم غير متاح',visits,status,changes,
   support:status==='down'||last.grade<=2,
   improved:pct(comparable.filter(x=>x>0).length,comparable.length)};
 }).sort((a,b)=>a.name.localeCompare(b.name,'ar'));
}
function trackingPages(a,teachers,signature){
 const rows=teacherProgress(a,teachers);
 const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const page=(title,content)=>{
  const section=document.createElement('section');
  section.className='tracking';
  section.innerHTML='<h3>'+title+'</h3>'+content;
  section.append(signature());
  return section;
 };
 const pages=[];
 const stats=Object.keys(trendNames).map(k=>trendNames[k]+' '+rows.filter(r=>r.status===k).length).join(' · ');
 const count=Math.max(2,...rows.map(r=>r.visits.length));
 const columns=Math.min(count,4);
 const visitCell=v=>v?(JUDGMENTS[v.grade-1]||'—')+'<small>'+escape(v.visit_date)+'</small>'+subjects[v.index]:'—';
 for(let i=0;i<Math.max(1,rows.length);i+=8){
  const batch=rows.slice(i,i+8);
  const body=batch.map(r=>{
   const visits=Array.from({length:columns},(_,j)=>r.visits.filter((v,k)=>Math.min(k,columns-1)===j).map(visitCell).join('<hr>')||'—');
   const graph='<div class="trend">'+r.visits.map(v=>'<i style="height:'+((v.grade||0)*25)+'%"></i>').join('')+'</div>';
   return [escape(r.name),...visits,graph+'<b class="'+r.status+'">'+trendNames[r.status]+'</b>',r.improved,r.support?'متابعة مقترحة':r.status==='single'?'زيارة ثانية':'—'];
  });
  pages.push(page('تتبّع أداء المعلمات · '+rows.length+' معلمة · '+a.visitCount+' زيارة',
   '<p>'+stats+' · متابعة مقترحة '+rows.filter(r=>r.support).length+'</p>'+
   table(['المعلمة',...Array.from({length:columns},(_,j)=>'زيارة '+(j+1)+(j===3&&count>4?' وما بعدها':'')),'التغيّر','نسبة المعايير المتحسّنة','المتابعة'],body)+
   '<p>تُعرض الزيارات المعتمدة من الأقدم يمينًا إلى الأحدث يسارًا. يبيّن ارتفاع العمود الحكم من غير ملائم إلى ممتاز. يقارن التغيّر حكم أول زيارة بآخر زيارة ضمن الاختيار.</p>'+
   '<p>تُقترح المتابعة عند تراجع الحكم أو إذا كان آخر حكم مرضيًا أو غير ملائم. تشير الشرطة إلى غياب القيمة أو عدم كفاية البيانات للمقارنة.</p>'));
 }
 const multi=rows.filter(r=>r.visits.length>1);
 for(let i=0;i<multi.length;i+=14){
  const batch=multi.slice(i,i+14);
  const grid=table(['المعلمة',...a.criteria.map(c=>c.id),'تحسّن'],batch.map(r=>[escape(r.name),...r.changes.map(x=>x===null?'—':x===0?'0':'<b dir="ltr" class="'+(x>0?'up':'down')+'">'+(x>0?'+':'')+x+'</b>'),r.improved]));
  pages.push(page('تغيّر مستويات الأداء في المعايير الـ١٨',
   '<p>الفرق بين مستوى آخر زيارة وأول زيارة لكل معيار. الموجب تحسّن والسالب تراجع والصفر ثبات. نسبة التحسّن هي عدد المعايير التي ارتفع مستواها مقسومًا على عدد المعايير المقيّمة في الزيارتين.</p>'+
   '<div class="criteriaGrid">'+grid+'</div><h4>دليل المعايير</h4><div class="key">'+a.criteria.map(c=>'<span>'+c.id+' · '+escape(c.text)+'</span>').join('')+'</div>'));
 }
 return pages;
}
