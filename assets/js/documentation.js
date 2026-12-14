import {installSession,loadSession,collectSession,restoreSession,updateSession,lockSession,resetSession} from './professional-session-form.js?v=20261103-session';
import {validateSession} from './professional-session-model.js?v=20261103-session';
import {installPostDialogue,loadPostDialogue,collectPostDialogue,restorePostDialogue,updatePostDialogue,lockPostDialogue,resetPostDialogue} from './post-dialogue-form.js?v=20261103-dialogue';
import {validatePostDialogue} from './post-dialogue-model.js?v=20261103-dialogue';
import {installHappiness,loadHappiness,collectHappiness,restoreHappiness,updateHappiness,renderHappinessPreview,lockHappiness} from './happiness-form.js?v=20261102-happiness';
import {validateHappiness,isHappiness} from './happiness-model.js?v=20261102-happiness';
import {canonicalProject} from './values-project-model.js?v=20261101-values';
import {installValuesProject,collectValuesProject,restoreValuesProject,updateValuesProject,renderValuesPhotos,lockValuesProject,validateValuesForm} from './values-project-form.js?v=20261101-values';
import {recoverDocumentationDraft,recoveredSubmissionMatches} from './documentation-recovery.js?v=20261101-unlock';
import {installExchange,loadExchange,collectExchange,restoreExchange,updateExchange,lockExchange} from './exchange-visit-form.js?v=20261101';
import {validateExchange,isExchange,EXCHANGE_TYPE} from './exchange-visit-model.js';
import {localFileKey,uniqueFiles,attachmentKeys,syncAttachmentOrder} from './report-media.js?v=20261025-flow';
if(new URLSearchParams(location.search).get('meeting')==='1')location.replace('meeting.html');
import {TEACHING_AREA,TEACHING_CONTENTS,teachingContentIds,teachingContentLabels} from './teaching-contents.js';
import {appendReportText} from './report-text.js?v=20261021-spacing';
import {suggestDepartment} from './staff-display.js?v=20261019-staff';
import {agendaEvent} from './agenda-data.js';
import {renderSignatures,selectedSupervisors} from './report-signatures.js?v=20261102-happiness';
import {editContext,editableData,saveReportEdit} from './edit-documentation.js?v=20261109-teaching';
import {installOtherChoices,displayChoices,validateOtherChoices} from './documentation-choices.js?v=20261101-values';
import {installExtensions,loadExtensionAccess,collectExtensions,updateExtensions,restoreExtensions} from './documentation-extensions.js?v=20261021-spacing';
import {isRecognition,validateNewDetails} from './recognition-model.js?v=20261021-unified';
import { client, requireUser, element, fetchRecord, normalize, loadPhotos } from './portal-data.js?v=20261101-values';
import { checkSaveSchema, saveSubmission, databaseRecord } from './save-documentation.js?v=20261109-teaching';
import { readDraft, writeDraft, removeDraft } from './draft-store.js';

installExtensions();
installSession({state:()=>({author:profile?.full_name||'',originalAuthor:originalReport?normalize(originalReport).data.reportPreparedBy:'',locked:!ready||saving||!!pending})});
installExchange();
installValuesProject({state:()=>({files,retainedPhotos,existingPhotos,author:originalReport?normalize(originalReport).data.reportPreparedBy:profile?.full_name,department:profile?.department,locked:!ready||saving||!!pending}),add:picked=>{files=uniqueFiles(files,picked);},remove:f=>{if(f.path)retainedPhotos=retainedPhotos.filter(p=>p.path!==f.path);else files=files.filter(p=>localFileKey(p)!==localFileKey(f));},changed:()=>{previewPhotos();preview();void autosave();},message:(...args)=>message(...args)});
installHappiness({state:()=>({author:profile?.full_name||'',department:profile?.department||'',photos:()=>[...document.querySelectorAll('#reportImages img')].map(img=>({url:img.src}))})});
installPostDialogue({state:()=>({author:profile?.full_name||'',jobTitle:profile?.job_title||'',originalAuthor:originalReport?normalize(originalReport).data.reportPreparedBy:'',locked:!ready||saving||!!pending})});
for(const label of ['مسابقة','إنجاز'])document.getElementById('type').add(new Option(label,label));
const form = document.querySelector('.form');
const otherChoices=installOtherChoices(form);
const teachingContentsField = document.getElementById('teachingContentsField');
const teachingChecks = teachingContentsField.querySelector('.teaching-content-checks');
for (const item of TEACHING_CONTENTS) {
    const label = element('label',undefined,'check');
    const input = element('input');
    input.type = 'checkbox';
    input.value = item.id;
    label.append(input,document.createTextNode(item.label));
    teachingChecks.append(label);
}
const fields = [...form.querySelectorAll('input:not([type=file]),select,textarea')];
const images = document.getElementById('images');
const saveButton = document.getElementById('save');
const clearButton = document.getElementById('clear');
const editButton = document.getElementById('editDraft');
const status = document.getElementById('saveStatus');
const newDraftButton=element('button','بدء توثيق جديد مع الاحتفاظ بالمسودة السابقة');
newDraftButton.type='button';newDraftButton.className='secondary';
document.getElementById('pendingRecovery').append(newDraftButton);
const parkedDraftsBox=element('section');parkedDraftsBox.setAttribute('aria-label','المسودات السابقة المحفوظة');
document.getElementById('pendingRecovery').after(parkedDraftsBox);
let parkedDrafts=[];
async function renderParkedDrafts(){
 parkedDraftsBox.replaceChildren();
 if(editId||agendaId)return;
 parkedDrafts=await readDraft(user.id+':parked-documentation')||[];
 for(const [index,snapshot] of parkedDrafts.entries()){
  const button=element('button','استكمال المسودة السابقة: '+(snapshot.data?.activity||'توثيق'));
  button.type='button';button.className='secondary';button.disabled=saving;
  button.onclick=async()=>{
   if(saving||!ready)return;
   saving=true;freeze();
   try{
    await writeQueue.catch(()=>{});
    const current=draft();
    // Keep both drafts recoverable even if a later write or navigation fails.
    const next=parkedDrafts.filter((_,i)=>i!==index);
    if(current.pending||current.data.activity||current.files.length||current.attachments.length)next.push(current);
    await writeDraft(user.id+':parked-documentation',[...next,snapshot]);
    await writeDraft(draftKey,snapshot);
    await writeDraft(user.id+':parked-documentation',next);
    location.assign('documentation.html');
   }catch(e){message(e.message,true);}
   finally{saving=false;freeze();}
  };
  parkedDraftsBox.append(button);
 }
}
newDraftButton.addEventListener('click',async()=>{
 if(!ready||saving||editId||agendaId)return;
 saving=true;freeze();
 try{
  await writeQueue.catch(()=>{});
  const snapshot=draft(),key=user.id+':parked-documentation';
  const previous=await readDraft(key)||[];
  const next=previous.filter(s=>s.requestId!==snapshot.requestId);
  next.push(snapshot);
  await writeDraft(key,next);
  await removeDraft(draftKey);
  location.assign('documentation.html');
 }catch(e){message('تعذر الاحتفاظ بالمسودة السابقة؛ لم يتم مسحها. '+e.message,true);}
 finally{saving=false;freeze();}
});
const groups = { areas: 'areas', teachingContents: 'teaching-content', projects: 'project', committees: 'committee', targets: 'target', reportSupervisors:'supervisor' };
const editId=new URLSearchParams(location.search).get('edit');
if(editId){saveButton.classList.add('save-edits');document.body.classList.add('editing-report');}
let originalReport=null, retainedPhotos=[], retainedAttachments=[], existingPhotos=[], attachmentOrder=[], draftKey;
let profile, user, attachments = [], files = [], pending = null, saving = false, ready = false, previewUrls = [], attachmentPreviewUrls=[];
let verifyOriginalOnSave=false;
let requestId = crypto.randomUUID(), writeQueue = Promise.resolve();
let centerPrograms=[];let agendaSource=null;const agendaId=new URLSearchParams(location.search).get('agenda_event');

function message(text, error = false) {
    status.textContent = text;
    status.classList.toggle('error', error);status.classList.toggle('success',!error&&text==='تم حفظ التعديلات بنجاح');
}
function freeze() {
    lockHappiness(!ready||saving||!!pending);
    lockValuesProject(!ready||saving||!!pending);
    fields.forEach(el => { el.disabled = !ready || saving || !!pending; });
    document.querySelectorAll('#recognitionStaff input,#recipientDetails input,#recipientDetails textarea').forEach(el=>el.disabled=!ready||saving||!!pending);
    lockExchange();
    images.disabled = !ready || saving || !!pending;document.getElementById('attachments').disabled=images.disabled;
    saveButton.disabled = !ready || saving;
    clearButton.disabled = !ready || saving || !!pending?.sent;
    newDraftButton.hidden=!!editId||!!agendaId;newDraftButton.disabled=!ready||saving;
    parkedDraftsBox.querySelectorAll('button').forEach(b=>b.disabled=!ready||saving);
    document.querySelectorAll('#retainedFiles button').forEach(b=>b.disabled=!ready||saving||!!pending);
    editButton.hidden = !pending;
    editButton.disabled=!ready||saving;
    editButton.textContent=pending?.sent?'التحقق من الحفظ واستكمال التعديل':'استكمال تعديل المسودة';
    document.getElementById('pendingRecovery').hidden=!ready||!pending;
    document.getElementById('retryPendingSave').disabled=!ready||saving;
    saveButton.textContent = saving ? 'جار الحفظ…' : pending ? 'إعادة محاولة الحفظ' : editId ? 'حفظ التعديلات' : 'حفظ في الأرشيف وعرض التقرير';
    lockPostDialogue(!ready||saving||!!pending);lockSession(!ready||saving||!!pending);
}
function collect() {
    const data = editId?{...originalReport?.details,academicYear:originalReport?.academic_year}:{};data.assistants ||= [];
    fields.filter(el => el.id && el.type !== 'checkbox').forEach(el => { data[el.id] = el.value.trim(); });
    for (const [key, cls] of Object.entries(groups))
        data[key] = [...form.querySelectorAll('.' + cls + '-checks input:checked')].map(el => el.value);
    data.teachingContents = teachingContentIds(data);
    const result=otherChoices.collect(collectExchange(collectExtensions(data)));if(agendaSource)result.agendaEventId=agendaSource.id;return collectSession(collectPostDialogue(collectHappiness(collectValuesProject(result))));
}
function output(id, value) {
    const el = document.getElementById(id);
    if (!el) return;
    const text = Array.isArray(value) ? value.join(' • ') : value;
    appendReportText(el,text||'—');
    el.classList.toggle('empty', !text);
}
function preview() {
    const raw = collect(),d=displayChoices(raw);document.getElementById('motivationFields').hidden=!raw.projects.includes('تحفيز المعلمات');otherChoices.update();renderSignatures(document.getElementById('previewSignatures'),d);
    for (const [key, id] of Object.entries({ activity: 'pActivity', semester: 'pSemester', type: 'pType',
        department: 'pDepartment', executor: 'pExecutor', date: 'pDate', location: 'pLocation',
        goal: 'pGoal', implementation: 'pImplementation', impact: 'pImpact', recommendations: 'pRecommendations',
        areas: 'pAreas', projects: 'pProjects', committees: 'pCommittees', assistants: 'pAssistants',
        docCompetitionName: 'pCompetitionName', docCompetitionType: 'pCompetitionType',
        docCompetitionOrganizer: 'pCompetitionOrganizer', docCompetitionHost: 'pCompetitionHost',
        docCompetitionLevel: 'pCompetitionLevel', docCompetitionStudents: 'pCompetitionStudents',
        docCompetitionResult: 'pCompetitionResult', docCompetitionDetails: 'pCompetitionDetails',
        reserveClass: 'pReserveClass', reservePeriod: 'pReservePeriod', originalTeacher: 'pOriginalTeacher',
        reserveImplementation: 'pReserveImplementation' })) output(id, d[key]);
    teachingContentsField.hidden = !raw.areas?.includes(TEACHING_AREA);
    output('pTeachingContents',teachingContentLabels(d));
    document.getElementById('pTeachingContents').closest('.report-section').hidden = !teachingContentIds(d).length;
    output('pTarget', [...d.targets, d.target].filter(Boolean).join(' • '));
    const competition = !isRecognition(d)&&d.type === 'مسابقة وإنجاز طلابي', reserve = !isRecognition(d)&&d.type === 'حصة احتياط';
    document.getElementById('trainingDocumentationFields').hidden=d.type!=='ورشة تدريبية';updateExtensions(raw);
    document.getElementById('competitionDocumentationFields').style.display = competition ? 'block' : 'none';
    document.getElementById('competitionReport').style.display = competition ? 'block' : 'none';
    document.getElementById('reserveClassFields').style.display = reserve ? 'block' : 'none';
    document.getElementById('reserveClassReport').style.display = reserve ? 'block' : 'none';
    document.getElementById('assistantsReport').style.display = 'none';
    for(const el of document.querySelectorAll('article.report .report-section>p[id]'))if(['pAreas','pProjects','pCommittees','pGoal','pImplementation','pImpact','pRecommendations','pTarget'].includes(el.id))el.closest('.report-section').hidden=el.classList.contains('empty')||(isRecognition(d)&&['pAreas','pProjects','pCommittees','pGoal','pImplementation','pImpact','pRecommendations','pTarget'].includes(el.id));
    updateExchange(raw);
    document.querySelector('.report-title').textContent = isRecognition(d)?d.recognition?.title||d.activity:'معاينة تقرير ' + d.type;
    updateValuesProject(raw);updateHappiness(raw);updatePostDialogue(raw);updateSession(raw);
}
function previewPhotos() {
    previewUrls.forEach(url => URL.revokeObjectURL(url));
    previewUrls = [];
    const box = document.getElementById('reportImages');
    box.replaceChildren();
    document.getElementById('photosReport').style.display = files.length+retainedPhotos.length ? 'block' : 'none';
    for(const [i,p] of retainedPhotos.entries()){const photo=existingPhotos.find(x=>x.path===p.path);if(!photo)continue;const figure=element('figure'),img=element('img');img.src=photo.url;img.alt='صورة محفوظة '+(i+1);figure.append(img,element('figcaption','الصورة المحفوظة '+(i+1)));box.append(figure);}
    files.forEach((file, i) => {
        const figure = element('figure'), img = element('img');
        const url = URL.createObjectURL(file);
        previewUrls.push(url);
        img.src = url;
        img.alt = 'صورة التوثيق ' + (i + 1);
        figure.append(img, element('figcaption', 'الصورة ' + (i + 1)));
        box.append(figure);
    });
    document.getElementById('imageCount').textContent = (retainedPhotos.length+files.length) ? (retainedPhotos.length+files.length) + ' / 10 صور مرفقة' : '0 / 10 صور مرفقة';
    previewExisting();
    renderValuesPhotos(collect());renderHappinessPreview(collect());
}
function restore(data) {
    data={...data,type:canonicalProject(data.type),projects:(data.projects||[]).map(canonicalProject)};
    if(isExchange(data))data={...data,type:EXCHANGE_TYPE};
    data={...data,executingEntity:data.executingEntity??data.executingAgency??'',reportSupervisors:selectedSupervisors(data)};
    data.teachingContents = teachingContentIds(data);
    if(editId){for(const el of fields.filter(el=>el.tagName==='SELECT'))if(data[el.id]&&!Array.from(el.options).some(o=>o.value===String(data[el.id]))){const o=element('option',String(data[el.id]));o.value=String(data[el.id]);el.append(o);}
    for(const [key,cls]of Object.entries(groups))for(const value of data[key]||[])if(!Array.from(form.querySelectorAll('.'+cls+'-checks input')).some(i=>i.value===value)){const label=element('label'),input=element('input');input.type='checkbox';input.value=value;label.append(input,document.createTextNode(value));form.querySelector('.'+cls+'-checks')?.append(label);}}
    fields.filter(el => el.id && el.type !== 'checkbox').forEach(el => {
        if (data[el.id] !== undefined) el.value = data[el.id];
    });
    for (const [key, cls] of Object.entries(groups))
        form.querySelectorAll('.' + cls + '-checks input').forEach(el => { el.checked = data[key]?.includes(el.value) || false; });
    restoreExtensions(data);restoreExchange(data);restoreValuesProject(data);restoreHappiness(data);restorePostDialogue(data);restoreSession(data);otherChoices.restore(data);preview();
}
function persist(snapshot) {
    const copy = structuredClone(snapshot);
    const job = writeQueue.catch(() => {}).then(() => writeDraft(draftKey, copy));
    writeQueue = job;
    return job;
}
function draft() { return { requestId, data: collect(), files, attachments, attachmentOrder, pending, verifyOriginalOnSave, retainedPhotos, retainedAttachments, version:originalReport?.edit_version }; }
async function autosave() {
    if (!ready || saving || pending || document.getElementById('type').value === 'اجتماع') return;
    try {
        await persist(draft());
        message(editId?'مسودة التعديلات محفوظة على هذا الجهاز. اضغطي «حفظ التعديلات» لتحديث التقرير الأصلي.':'المسودة محفوظة على هذا الجهاز. اضغطي «حفظ في الأرشيف» لإتمام التوثيق.');
    } catch (e) { message(e.message + ' أبقي الصفحة مفتوحة حتى تحفظي في الأرشيف.', true); }
}
document.getElementById('type').addEventListener('change',async()=>{
 const choice=document.getElementById('type').value;
 if(choice==='اجتماع'&&ready&&!saving&&!pending){location.assign('meeting.html');return;}
 if(!ready||saving||pending||!['مسابقة','إنجاز','مسابقة وإنجاز طلابي'].includes(choice))return;
 try{await writeDraft(user.id+':competition-entry',{data:collect(),files,attachments,sourceRequestId:requestId});location.assign('competitions.html?entry=documentation&kind='+(choice==='إنجاز'?'achievement':'competition'));}catch(e){message('تعذر نقل المسودة إلى النموذج الموحد: '+e.message,true);}
});
form.addEventListener('input', () => { preview(); void autosave(); });
form.addEventListener('change', () => { preview(); void autosave(); });
images.addEventListener('change', () => {
    const selected = [...images.files];
    if (selected.length+retainedPhotos.length+files.length > 10 || selected.some(file => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 15 * 1024 * 1024)) {
        message('اختاري حتى 10 صور JPG أو PNG أو WebP، بحجم لا يتجاوز 15 ميجابايت للصورة. الصور السابقة باقية.', true);
        images.value = '';
        return;
    }
    files = uniqueFiles(files,selected);
    images.value='';
    previewPhotos();
    void autosave();
});
saveButton.addEventListener('click', async () => {
    if (!ready || saving) return;
    const details = collect();
    if (!editId && (pending?.data.type ?? details.type) === 'اجتماع') {
        if (pending) await resumePendingDraft();
        else showMeetingDraftHelp();
        return;
    }
    try{validateSession(details);validatePostDialogue(details);validateHappiness(details);validateValuesForm(details);validateExchange(details);validateOtherChoices(details);validateNewDetails(details);}catch(e){message(e.message,true);return;}if(details.type==='ورشة تدريبية'&&details.trainingBeneficiaries!==''&&(!Number.isInteger(Number(details.trainingBeneficiaries))||Number(details.trainingBeneficiaries)<0||Number(details.trainingBeneficiaries)>10000)){message('عدد المستفيدات غير صالح.',true);return;}
    if (!collect().activity) {
        message('اكتبي اسم الفعالية أو النشاط.', true);
        document.getElementById('activity').focus();
        return;
    }
    saving = true;
    freeze();
    try {
        const currentUser = await requireUser();
        if (currentUser.id !== user.id) throw new Error('تغيّر حساب الدخول. أعيدي تحميل الصفحة قبل الحفظ.');
        if(agendaSource){const latest=await agendaEvent(agendaSource.id);if(latest.report_id){location.assign('report.html?id='+encodeURIComponent(latest.report_id));return;}}
        await checkSaveSchema(client);
        pending ||= { requestId, data: collect(), files, attachments, attachmentOrder, uploaded: [], uploadedAttachments:[], sent: false, ...(editId?{id:originalReport.id,version:originalReport.edit_version,retainedPhotos,retainedAttachments}:{} ) };
        await persist(draft());
        const row = await (editId?saveReportEdit:saveSubmission)(client, user.id, pending, () => persist(draft()), message);
        if(!editId&&verifyOriginalOnSave){const actual=await fetchRecord(row.id);if(!recoveredSubmissionMatches(databaseRecord(user.id,pending),actual))throw Object.assign(new Error('تأكد وجود تقرير لهذه المحاولة، لكن بيانات المسودة تختلف. لم تُحذف المسودة أو تُنشأ نسخة أخرى؛ افتحي التقرير الأصلي لاستكمال التعديل.'),{recoveredReportId:row.id});}
        message(editId?'تم حفظ التعديلات بنجاح':'تم تأكيد الحفظ في الأرشيف. جار فتح التقرير النهائي…');
        // If local cleanup fails, request_id still recovers the saved server record on retry.
        try { await removeDraft(draftKey); } catch { /* server record is already confirmed */ }
        location.assign('report.html?id=' + encodeURIComponent(String(row.id))+(editId?'&saved_edit='+encodeURIComponent(pending.requestId):''));
    } catch (e) { if(agendaSource){try{const latest=await agendaEvent(agendaSource.id);if(latest.report_id){location.assign('report.html?id='+encodeURIComponent(latest.report_id));return;}}catch{}}message(e.message, true);if(e.recoveredReportId)recoveredReportLinks(e.recoveredReportId); }
    finally { saving = false; freeze(); }
});
function recoveredReportLinks(id){
 for(const [label,url]of [['عرض التقرير الأصلي','report.html?id='],['تعديل التقرير الأصلي','documentation.html?edit=']]){const a=element('a',label);a.href=url+encodeURIComponent(id);a.style.marginInlineStart='12px';status.append(a);}
}
function showMeetingDraftHelp() {
    message('إذا كانت المسودة لورشة، غيّري «نوع الفعالية» إلى «ورشة تدريبية» ثم احفظيها. إذا كانت لاجتماع، استخدمي نموذج محاضر الاجتماعات. بيانات المسودة ومرفقاتها محفوظة.', true);
    const link = element('a', 'فتح نموذج محضر اجتماع');
    link.href = 'meeting.html';
    link.target = '_blank';
    link.rel = 'noopener';
    status.append(' ', link);
    document.getElementById('type').focus();
}
async function resumePendingDraft(){
 if(!pending||saving||!ready)return;
 saving=true;freeze();message('جار التحقق من محاولة الحفظ السابقة…');
 try{
  const signedIn=await requireUser();if(signedIn.id!==user.id)throw Error('تغير حساب الدخول. أعيدي تحميل الصفحة.');
  const result=await recoverDocumentationDraft(client,user.id,pending,{editId});
  if(result.kind==='saved'){
   // A confirmed original is edited by its original ID. Keep any differing local data.
   const expected=databaseRecord(user.id,{...pending,uploaded:[...(pending.retainedPhotos||[]),...(pending.uploaded||[])]});
   if(!recoveredSubmissionMatches(expected,result.row)){message('يوجد تقرير محفوظ لهذه المحاولة وتختلف عنه بيانات المسودة. احتُفظ بالمسودة وصورها؛ افتحي التقرير الأصلي لاستكمال التعديل.',true);recoveredReportLinks(result.row.id);return;}
   await writeQueue.catch(()=>{});await removeDraft(draftKey);
   location.assign('documentation.html?edit='+encodeURIComponent(result.row.id));return;
  }
  requestId=result.requestId||requestId;verifyOriginalOnSave=!!result.verifyOriginalOnSave;pending=null;
  freeze();await persist(draft());
  if (!editId && document.getElementById('type').value === 'اجتماع') showMeetingDraftHelp();
  else message('تم استرجاع المسودة للتعديل. يمكنكِ تغيير البيانات وإضافة الصور، ثم الحفظ.');
 }catch(e){message(e.message,true);if(e.recoveredReportId)recoveredReportLinks(e.recoveredReportId);}
 finally{saving=false;freeze();}
}
editButton.addEventListener('click',()=>void resumePendingDraft());
document.getElementById('retryPendingSave').addEventListener('click',()=>saveButton.click());
clearButton.addEventListener('click', async () => {
    if (saving || pending?.sent || !confirm(editId?'إلغاء مسودة التعديل والعودة للتقرير دون تغيير النسخة المحفوظة؟':'مسح هذه المسودة وبدء توثيق جديد؟')) return;
    saving = true;
    freeze();
    try {
        await writeQueue.catch(() => {});
        await removeDraft(draftKey);
        if(editId){location.assign('report.html?id='+encodeURIComponent(editId));return;}
        fields.forEach(el => {
            if (el.type === 'checkbox') el.checked = false;
            else if (el.tagName === 'SELECT') el.selectedIndex = 0;
            else el.value = '';
        });
        document.querySelectorAll('#recognitionStaff input,#recipientDetails input,#recipientDetails textarea').forEach(i=>i.checked=false);
        files = [];attachments=[];document.getElementById('attachments').value=''; pending = null; verifyOriginalOnSave=false; requestId = crypto.randomUUID(); images.value = '';
        document.getElementById('reportPreparedBy').value=profile?.full_name||user.user_metadata?.full_name||'';
        restoreHappiness({});resetPostDialogue();resetSession();suggestDepartment(document.getElementById('department'),profile);preview(); previewPhotos(); message('ابدئي توثيقًا جديدًا.');
    } catch (e) { message(e.message, true); }
    finally { saving = false; freeze(); }
});
window.addEventListener('beforeunload', event => {
    if (saving) { event.preventDefault(); event.returnValue = ''; }
});
document.getElementById('centerProgramId').addEventListener('change',()=>{const p=centerPrograms.find(p=>p.id===document.getElementById('centerProgramId').value);if(p){document.getElementById('executionScope').value=p.workshop_type||'';document.getElementById('organizingEntity').value=p.executing_agency||'';document.getElementById('hostingEntity').value=p.hosting_entity||'';preview();void autosave();}});
freeze();
try {
    user = await requireUser();
    const {data:loadedProfile,error:profileError}=await client.from('profiles').select('full_name,job_title,department,departments').eq('id',user.id).single();
    profile=loadedProfile;
    document.querySelector('.supervisor-checks input[value=assistant]').checked=true;
    if(profileError)throw new Error('تعذر تحميل اسم المستخدمة. أعيدي المحاولة.');
    document.getElementById('reportPreparedBy').value=profile?.full_name||user.user_metadata?.full_name||'';
    if(agendaId&&!editId){agendaSource=await agendaEvent(agendaId);if(agendaSource.report_id){location.replace('report.html?id='+encodeURIComponent(agendaSource.report_id));throw new Error('جار فتح التقرير الأصلي.');}}
    draftKey=editId?user.id+':report:'+editId:agendaSource?user.id+':agenda:'+agendaSource.id:user.id;
    await loadExtensionAccess();
    await loadHappiness(client);
    await loadExchange(client,user);
    await loadPostDialogue(client,user);
    await loadSession(client,user);
    const {data:programs,error:programError}=await client.from('support_programs').select('id,title,starts_at,status,workshop_type,executing_agency,hosting_entity').order('starts_at',{ascending:false});
    if(!programError){centerPrograms=(programs||[]).filter(p=>p.status!=='cancelled');for(const p of centerPrograms){const option=element('option',p.title);option.value=p.id;document.getElementById('centerProgramId').append(option);}}
    if(editId){
        const link=await client.rpc('competition_document_link',{document_id:editId});if(link.error)throw Error('تعذر التحقق من رابط التقرير الموحد.');if(link.data?.id){location.replace('competitions.html?edit='+encodeURIComponent(link.data.id));throw {redirect:true};}
        originalReport=await fetchRecord(editId);if(originalReport.activity_type==='اجتماع'){location.replace('meeting.html?id='+encodeURIComponent(editId)+'&edit=1');throw {redirect:true};}
        if(!(await editContext(client,editId)).can_edit)throw new Error('ليست لديكِ صلاحية تعديل هذا التقرير.');
        retainedPhotos=structuredClone(originalReport.photo_files||[]);retainedAttachments=structuredClone(originalReport.attachment_files||[]);
        existingPhotos=await loadPhotos(originalReport);
        const data=editableData(originalReport,normalize(originalReport));data.reportPreparedBy ||= data.executor||'';restore(data);
        document.querySelector('h1').textContent='تعديل التقرير';clearButton.textContent='إلغاء مسودة التعديل';
        message('تعديل التقرير رقم '+originalReport.id+'؛ الحفظ يحدّث النسخة الأصلية. إزالة صورة تفصلها عن التقرير ولا تحذف الملف المخزن.');
    }
    let saved;
    try { saved = await readDraft(draftKey); }
    catch (e) { message(e.message, true); }
    if(saved&&editId&&saved.version!==originalReport.edit_version&&!saved.pending?.sent)throw new Error('توجد مسودة لتعديل نسخة سابقة. افتحي التقرير الأحدث؛ المسودة محفوظة.');
    if (saved) {
        attachmentOrder=saved.attachmentOrder||[];if(editId){retainedPhotos=saved.retainedPhotos||[];retainedAttachments=saved.retainedAttachments||[];}
        requestId = saved.requestId; files = saved.files || [];attachments=saved.attachments||[];document.getElementById('attachmentCount').textContent=attachments.length+' ملفات PDF مرفقة'; pending = saved.pending || null;verifyOriginalOnSave=!!saved.verifyOriginalOnSave;
        restore(saved.data || {});
        message(pending ? 'استُعيدت محاولة الحفظ السابقة. أعيدي الحفظ للتحقق من الأرشيف دون إنشاء نسخة مكررة.' : 'استُعيدت المسودة وصورها من هذا الجهاز.');
    } else if(!editId){const params=new URLSearchParams(location.search),program=centerPrograms.find(p=>p.id===params.get('center_program'));if(program||params.get('type')==='workshop'){document.getElementById('type').value='ورشة تدريبية';if(program){document.getElementById('centerProgramId').value=program.id;document.getElementById('activity').value=program.title;document.getElementById('executionScope').value=program.workshop_type||'';document.getElementById('organizingEntity').value=program.executing_agency||'';document.getElementById('hostingEntity').value=program.hosting_entity||'';const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bahrain',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(program.starts_at));const d=Object.fromEntries(parts.map(p=>[p.type,p.value]));document.getElementById('date').value=d.year+'-'+d.month+'-'+d.day;}}preview();}
    if(!saved&&agendaSource){const e=agendaSource;for(const [id,value]of Object.entries({activity:e.title,date:e.event_date,executor:e.responsible_names.join(' • '),location:e.location,type:e.kind==='workshop'?'ورشة تدريبية':'فعالية',executionScope:'internal'}))document.getElementById(id).value=value;const dep=document.getElementById('department');if(![...dep.options].some(o=>o.value===e.department)){dep.add(new Option(e.department,e.department));}dep.value=e.department;preview();}
    if(!saved&&!editId&&new URLSearchParams(location.search).get('type')==='professional_session'){document.getElementById('type').value='جلسة التطوير المهني';preview();}
    if(!saved&&!editId&&new URLSearchParams(location.search).get('type')==='post_dialogue'){document.getElementById('type').value='الحوارات البعدية للزيارات الصفية';preview();}
    if(!saved&&new URLSearchParams(location.search).get('project')==='recognition'){document.querySelector('#recognitionProjectOption input').checked=true;document.getElementById('type').value='فعالية';preview();}
    if(!saved&&!editId&&!agendaSource){suggestDepartment(document.getElementById('department'),profile);preview();}
    previewPhotos(); ready = true; freeze();
    await renderParkedDrafts();
    if(pending)await resumePendingDraft();
    else if(!editId && document.getElementById('type').value === 'اجتماع') showMeetingDraftHelp();
} catch (e) {
    if(e.redirect){}else{message(e.message, true);
    const login = element('a', 'تسجيل الدخول');
    login.href = 'login.html';
    status.append(document.createTextNode(' '), login);}
}

document.getElementById('attachments').addEventListener('change',()=>{const input=document.getElementById('attachments'),picked=[...input.files],next=uniqueFiles(attachments,picked);if(next.length+retainedAttachments.length>5||picked.some(f=>f.size<1||f.size>8388608||!f.name.toLowerCase().endsWith('.pdf'))){message('اختاري حتى 5 ملفات PDF، بحجم 8 ميغابايت لكل ملف.',true);input.value='';return;}attachments=next;input.value='';previewExisting();void autosave();});
function chooseReplacement(accept,apply){const input=element('input');input.type='file';input.accept=accept;input.addEventListener('change',()=>{const file=input.files[0];if(file)apply(file);},{once:true});input.click();}
function replacementButton(label,accept,apply){const b=element('button','استبدال '+label);b.type='button';b.disabled=saving||!!pending;b.onclick=()=>chooseReplacement(accept,apply);return b;}
function replacePhoto(retained,index,file){if(!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>15*1024*1024){message('اختاري صورة صالحة حتى 15 ميغابايت.',true);return;}if(retained){retainedPhotos.splice(index,1);files.push(file);}else files[index]=file;previewPhotos();void autosave();}
function replacePDF(key,file){if(!file.name.toLowerCase().endsWith('.pdf')||!file.size||file.size>8388608){message('اختاري PDF صالحًا حتى 8 ميغابايت.',true);return;}const index=attachments.findIndex(f=>'new:'+localFileKey(f)===key);if(index>=0)attachments[index]=file;else{retainedAttachments=retainedAttachments.filter(f=>f.path!==key);attachments.push(file);}attachmentOrder=attachmentOrder.map(k=>k===key?'new:'+localFileKey(file):k);previewExisting();void autosave();}


function previewExisting(){
 attachmentPreviewUrls.forEach(u=>URL.revokeObjectURL(u));attachmentPreviewUrls=[];
 let box=document.getElementById('retainedFiles');if(!box){box=element('section');box.id='retainedFiles';images.parentElement.after(box);}box.replaceChildren();
 const item=(label,remove)=>{const b=element('button','إزالة '+label);b.type='button';b.disabled=saving||!!pending;b.addEventListener('click',()=>{remove();previewPhotos();void autosave();});return b;};
 retainedPhotos.forEach((p,i)=>{const f=element('figure'),photo=existingPhotos.find(x=>x.path===p.path);if(photo){const img=element('img');img.src=photo.url;img.alt='صورة محفوظة '+(i+1);img.style.maxWidth='160px';f.append(img);}f.append(item('الصورة المحفوظة '+(i+1),()=>retainedPhotos=retainedPhotos.filter(x=>x.path!==p.path)),replacementButton('الصورة المحفوظة '+(i+1),'image/jpeg,image/png,image/webp',file=>replacePhoto(true,i,file)));box.append(f);});
 files.forEach((f,i)=>{const row=element('div');row.className='photo-actions';row.append(item('الصورة الجديدة '+(i+1),()=>files.splice(i,1)),replacementButton('الصورة الجديدة '+(i+1),'image/jpeg,image/png,image/webp',file=>replacePhoto(false,i,file)));box.append(row);});
 attachmentOrder=syncAttachmentOrder(attachmentOrder,retainedAttachments,attachments);
 attachmentOrder.forEach((key,index)=>{const old=retainedAttachments.find(f=>f.path===key),file=old||attachments.find(f=>'new:'+localFileKey(f)===key);if(!file)return;const row=element('div'),a=element('a','معاينة '+file.name);row.className='photo-actions';let url;if(old){a.href='#';a.onclick=async ev=>{ev.preventDefault();try{const {data,error}=await client.storage.from(old.bucket||'school-report-files').download(old.path);if(error)throw error;const u=URL.createObjectURL(data);attachmentPreviewUrls.push(u);let frame=row.querySelector('iframe');if(!frame){frame=element('iframe');frame.title='معاينة '+file.name;frame.style.cssText='width:100%;height:420px;border:1px solid #d2ded8';row.append(frame);}frame.src=u;}catch(e){message(e.message,true);}};}else{url=URL.createObjectURL(file);attachmentPreviewUrls.push(url);a.href=url;}a.target='_blank';a.rel='noopener';row.append(element('span','المرفق '+(index+1)+': '),a,item('المرفق '+file.name,()=>{if(old)retainedAttachments=retainedAttachments.filter(f=>f.path!==key);else attachments=attachments.filter(f=>'new:'+localFileKey(f)!==key);}),replacementButton('المرفق '+file.name,'.pdf',f=>replacePDF(key,f)));for(const [label,delta]of [['تقديم المرفق',-1],['تأخير المرفق',1]]){const button=element('button',label);button.type='button';button.disabled=saving||!!pending||index+delta<0||index+delta>=attachmentOrder.length;button.onclick=()=>{[attachmentOrder[index],attachmentOrder[index+delta]]=[attachmentOrder[index+delta],attachmentOrder[index]];previewExisting();void autosave();};row.append(button);}box.append(row);});
 document.getElementById('attachmentCount').textContent=(retainedAttachments.length+attachments.length)+' ملفات PDF مرفقة';
}



