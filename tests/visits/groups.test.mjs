import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
import {grouped,showGroups} from '../../assets/js/visit-groups.js';
const visits=['رياضيات','العلوم','اللغة العربية','لغة انجليزية','التربية الإسلامية','الاجتماعيات والمواطنة','رياضة'].map((subject,i)=>({id:String(i),subject,teacher_id:i||1,status:'final',visit_date:'2026-10-0'+(i+1)}));
const data={visits:[...visits,{...visits[1],status:'draft',id:'x'}],details:visits.map(v=>({visit_id:v.id,final_judgment:4})),ratings:[{visit_id:'0',criterion_id:1,level:1}]};
test('six subjects, distinct teachers, latest after filtering',()=>{
 const a=grouped(data,'both',false);
 assert.deepEqual(a.groups.map(g=>g.visitCount),[4,2]);
 assert.equal(a.overall.teacherCount,5);
 assert.equal(grouped(data,'basic',true).overall.ratings.length,0);
 assert.equal(grouped(data,'other',false).overall.judgment.n,2);
});
test('restricted scope and printable results',async()=>{
 global.document=new JSDOM(readFileSync('visit-analysis.html','utf8')).window.document;
 const target=document.querySelector('#results');
 const n=await showGroups({all:false,grants:[{department:'العلوم'}]}, {semester:'1'},async f=>{
 assert.deepEqual(f,{scope:'department',department:'العلوم',semester:'1'});
 return {...data,visits:[visits[1]]};
 },target);
 assert.equal(n,1);
 assert.match(target.textContent,/المواد غير الأساسية/);
 assert.equal(target.querySelector('.report-table tbody').rows.length,23);
 assert.equal(target.querySelector('.groupReport .signatures #groupSupervisor').textContent,'أ. حصه سند الفضاله');
 assert.ok(!target.querySelector('.period').textContent.includes('حصه'));
 assert.equal(target.querySelectorAll('table').length,4);
});
test('category covers and comparison page repeat the signed names',async()=>{
 for(const [value,name] of [['basic','المواد الأساسية'],['other','المواد غير الأساسية']]){
  global.document=new JSDOM(readFileSync('visit-analysis.html','utf8')).window.document;
  document.querySelector('#category').value=value;
  const target=document.querySelector('#results');
  await showGroups({all:true,grants:[]},{academic_year:'2026-2027'},async()=>data,target);
  assert.equal(target.firstElementChild.querySelector('strong').textContent,'في '+name);
  for(const section of ['.visitCover','.groupExtra']){
   const pair=target.querySelector(section+' .signatures');
   assert.match(pair.firstElementChild.textContent,/حصه سند الفضاله/);
   assert.match(pair.lastElementChild.textContent,/هيا محمد النعيمي/);
  }
 }
});
test('tracking orders visits, compares paired ratings and respects missing judgments',async()=>{
 global.document=new JSDOM(readFileSync('visit-analysis.html','utf8')).window.document;
 const target=document.querySelector('#results');
 const visits=[3,1,2,4,5,6].map(i=>({id:i,teacher_id:i<=3?1:i===4?2:3,visit_date:'2026-10-0'+i,status:'final',subject:i===2?'رياضيات':'علوم'}));
 const details=[1,2,3,4,5].map(i=>({visit_id:i,final_judgment:i===1?2:3}));
 const ratings=[[1,1,2],[3,1,3],[1,2,2],[3,2,2],[1,3,4]].map(([visit_id,criterion_id,level])=>({visit_id,criterion_id,level}));
 document.querySelector('#trackScope').value='1';
 const ctx={all:true,grants:[],teachers:[{id:1,full_name:'<test>'}]};
 const n=await showGroups(ctx,{scope:'tracking'},async f=>{
 assert.equal(f.scope,'school');return {visits,details,ratings};
 },target);
 assert.equal(n,5);
 const table=target.querySelector('.tracking table');
 assert.equal(table.tBodies[0].rows.length,3);
 assert.match(table.textContent,/تحسّن/);
 assert.match(table.textContent,/زيارة واحدة/);
 assert.match(table.textContent,/حكم غير متاح/);
 assert.match(table.textContent,/50.0٪/);
 assert.equal(table.querySelector('test'),null);
 assert.equal(target.querySelectorAll('.criteriaGrid th').length,20);
});
