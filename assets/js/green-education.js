import {client, element, requireUser} from './portal-data.js?v=20261021-unified';
import {zip} from './visit-excel.js';
import {achieved, axes, goals} from './green-education-model.js';

const byId = id => document.getElementById(id);
const bucket = 'green-education';
const form = byId('entry-form');
let readParticipants;
let account;
let indicators = [];
let activities = [];
let links = [];
let records = [];
let view = 'entry';
let submission = null;

function check(result) {
  if (result.error) throw Error(result.error.message);
  return result.data;
}

async function list(query) {
  const rows = [];
  for (let start = 0;; start += 200) {
    const page = check(await query().range(start, start + 199));
    rows.push(...page);
    if (page.length < 200) return rows;
  }
}

function action(fn) {
  return async event => {
    byId('error').textContent = '';
    try {
      await fn(event);
    } catch (error) {
      byId('error').textContent = error.message;
    }
  };
}

function options(select, choices, blank) {
  select.replaceChildren();
  if (blank !== undefined) select.add(new Option(blank, ''));
  choices.forEach(([value, label]) => select.add(new Option(label, value)));
}

function checklist(title, items, selected = [], searchable = false) {
  const group = element('fieldset');
  group.append(element('legend', title));
  const grid = element('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:.4rem';
  const boxes = items.map(([value, name]) => {
    const box = element('input');
    box.type = 'checkbox';
    box.value = String(value);
    box.defaultChecked = box.checked = selected.includes(value);
    box.style.cssText = 'width:1.2rem;height:1.2rem;flex:none;accent-color:#12634b;cursor:pointer';
    const row = element('label');
    row.style.cssText = 'display:flex;align-items:center;gap:.5rem;margin:0;padding:.6rem;border-radius:8px;background:#f1f8f5;cursor:pointer;overflow-wrap:anywhere';
    row.append(box, name);
    grid.append(row);
    return box;
  });
  const values = () => boxes.filter(box => box.checked).map(box => box.value);
  if (searchable) {
    grid.style.maxHeight = '16rem';
    grid.style.overflowY = 'auto';
    const search = element('input');
    search.type = 'search';
    search.placeholder = 'بحث باسم المعلمة';
    search.setAttribute('aria-label', search.placeholder);
    search.onkeydown = event => { if (event.key === 'Enter') event.preventDefault(); };
    const count = element('div');
    const normalize = text => text.trim().toLowerCase().replace(/[أإآ]/g, 'ا');
    const filter = () => {
      const query = normalize(search.value);
      for (const row of grid.children) row.hidden = !normalize(row.textContent).includes(query);
      grid.scrollTop = 0;
    };
    const update = () => { count.textContent = 'عدد المعلمات المحددات: ' + values().length; };
    search.oninput = filter;
    grid.onchange = update;
    update();
    group.append(search, count);
  }
  group.append(grid);
  return {group, values};
}

function setupParticipants() {
  const field = byId('participants-field');
  const picker = checklist('المعلمات المشاركات', account.staff.map(person => [person.id, person.name]), [], true);
  picker.group.id = field.id;
  picker.group.hidden = field.hidden;
  field.replaceWith(picker.group);
  readParticipants = picker.values;
}

function label(text, input) {
  const wrapper = element('label', text);
  wrapper.append(input);
  return wrapper;
}

function button(text, fn) {
  const control = element('button', text);
  control.type = 'button';
  control.addEventListener('click', action(fn));
  return control;
}

function numeric(text, value, min = 0) {
  const input = element('input');
  input.type = 'number';
  input.min = min;
  input.max = 2147483647;
  input.value = value ?? '';
  return label(text, input);
}

// Internal roster codes are used only to count distinct participants in one annual summary.
function annualFields(container, indicator, existing, mode) {
  const readers = {};
  if (!account.annual_manager || mode === 'activity') {
    container.append(element('p', 'يمكن حفظ الشاهد الآن. يُستكمل الحصر السنوي من تقرير PDF أو توثيق سابق لدى المنسقة أو الإدارة المخوّلة.'));
    return readers;
  }
  const enter = element('input');
  enter.type = 'checkbox';
  const details = element('div');
  details.hidden = true;
  const codes = element('textarea');
  codes.rows = 5;
  codes.spellcheck = false;
  const denominator = numeric(indicator.denominator_label || 'إجمالي الفئة', existing?.denominator, 1);
  const total = denominator.querySelector('input');
  const calculated = element('output');
  const identifiers = () => codes.value.split(/\r?\n/).map(code => code.trim()).filter(Boolean);
  const normalized = code => code.toLowerCase().replace(/[٠-٩۰-۹]/g,ch => '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(ch) % 10);
  function showTotal() {
    const count = new Set(identifiers().map(normalized)).size;
    const display = new Intl.NumberFormat('ar-BH-u-nu-arab');
    const result = total.valueAsNumber >= count ? ' — ' + achieved('percent',[{numerator:count,denominator:total.valueAsNumber}]) : '';
    calculated.textContent = (indicator.value_label || 'عدد المشاركات') + ' بعد إزالة التكرار · ' + display.format(count) + result;
  }
  enter.onchange = () => {
    details.hidden = !enter.checked;
    total.required = enter.checked;
    total.disabled = !enter.checked;
    showTotal();
  };
  total.disabled = true;
  details.oninput = showTotal;
  details.append(element('p', 'استخدمي الرمز الداخلي نفسه للشخص في كل مشاركة. ضعي رمزًا واحدًا في كل سطر. تحفظ البوابة العدد بعد إزالة التكرار.'),
    label('رموز المشاركات في الحصر السنوي',codes),denominator,calculated);
  container.append(label(existing?.annual_summary ? 'استبدال بيانات الحصر السنوي ' : 'إدخال حصر سنوي موحّد ',enter),details);
  readers.annual_participants = () => enter.checked ? identifiers() : undefined;
  readers.denominator = () => enter.checked ? total.valueAsNumber : undefined;
  return readers;
}

function makeMeasurement(container, indicator, existing, mode) {
  container.replaceChildren();
  if (!indicator) return () => ({});
  const readers = {};
  const fields = [
    ['numerator', indicator.value_label || 'القيمة', 0],
    ['denominator', indicator.denominator_label || 'الإجمالي', 1]
  ];
  const percent = indicator.measurement === 'percent';
  container.oninput = null;
  if (indicator.measurement === 'annual_percent') {
    Object.assign(readers, annualFields(container, indicator, existing, mode));
  } else if (indicator.measurement === 'requirement') {
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.checked = existing?.verified ?? false;
    container.append(label('الشاهد يثبت تحقق المتطلب ', checkbox));
    readers.verified = () => checkbox.checked;
  } else if (indicator.measurement !== 'activity' || mode !== 'activity') {
    const measuredFields = percent ? fields : fields.slice(0, 1);
    if (indicator.measurement === 'activity') measuredFields[0][1] = 'عدد الأنشطة الإضافية';
    for (const [key, name, min] of measuredFields) {
      const field = numeric(name, existing?.[key], min);
      const input = field.querySelector('input');
      container.append(field);
      readers[key] = () => input.value === '' ? null : Number(input.value);
    }
    if (indicator.measurement === 'activity') {
      const covered = element('select');
      covered.multiple = true;
      covered.size = 4;
      options(covered, activities.filter(item => item.kind === 'activity' &&
        links.some(link => link.activity_id === item.id && link.indicator_code === indicator.code))
        .map(item => [item.id, item.title]));
      for (const option of covered.options) option.selected = (existing?.covered_ids || []).includes(option.value);
      readers.covered_ids = () => [...covered.selectedOptions].map(option => option.value);
      container.append(label('الأنشطة الموثقة التي يغطيها التقرير', covered));
    }
  }
  if (percent) {
    const calculated = element('output');
    const refresh = () => {
      const numerator = readers.numerator();
      const denominator = readers.denominator();
      calculated.textContent = numerator !== null && denominator > 0 && numerator <= denominator
        ? achieved(indicator.measurement, [{numerator,denominator,updated_at:''}])
        : 'القيمة غير مدخلة';
    };
    container.oninput = refresh;
    refresh();
    container.append(calculated);
  } else {
    container.oninput = null;
  }
  if (indicator.sdg_enabled) {
    const picker = checklist('أهداف التنمية المستدامة المرتبطة بالنشاط (يمكن اختيار أكثر من هدف)',
      goals.map((name, i) => [i + 1, (i + 1) + ' — ' + name]), existing?.sdgs || []);
    container.append(picker.group);
    readers.sdgs = () => picker.values().map(Number);
  }
  return () => Object.fromEntries(Object.entries(readers).map(([key, read]) => [key, read()]));
}

function addSelection() {
  const field = element('fieldset');
  const axis = element('select');
  const code = element('select');
  axis.required = code.required = true;
  const example = element('p');
  const measurements = element('div');
  let read = () => ({});
  options(axis, axes.map((name, i) => [i + 1, name]), 'اختاري المحور');
  function refresh() {
    const indicator = indicators.find(item => item.code === code.value);
    example.textContent = indicator?.evidence_example || '';
    read = makeMeasurement(measurements, indicator, null, byId('mode').value);
    byId('audience-field').hidden = ![...byId('selections').querySelectorAll('.indicator')].some(
      select => indicators.some(item => item.code === select.value && item.audience_enabled)
    );
  }
  axis.onchange = () => {
    options(code, indicators.filter(item => String(item.axis) === axis.value).map(item => [item.code, item.short_name]), 'اختاري المؤشر');
    refresh();
    showPreview();
  };
  code.className = 'indicator';
  code.onchange = () => { refresh(); showPreview(); };
  field.refresh = refresh;
  field.selection = () => ({code: code.value, ...read()});
  field.append(element('legend', 'المؤشر'), label('المحور', axis), label('المؤشر', code), example, measurements);
  if (byId('selections').children.length) {
    field.append(button('إزالة المؤشر الإضافي', () => { field.remove(); refresh(); showPreview(); }));
  }
  byId('selections').append(field);
  axis.onchange();
}

async function refreshData() {
  [activities, links] = await Promise.all([
    list(() => client.from('green_activities').select('*').order('id')),
    list(() => client.from('green_links').select('*').order('activity_id').order('indicator_code'))
  ]);
}

function selectedRecord() {
  return records.find(record => record.key === byId('source').value);
}

function linkTo(text, url) {
  const anchor = element('a', text);
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.href = url;
  return anchor;
}

function showPreview() {
  const preview = byId('preview');
  preview.replaceChildren();
  const record = selectedRecord();
  if (!record) return;
  const linked = links.filter(item => item.activity_id === record.greenId);
  preview.append(element('p', [record.title, record.date, record.kind === 'general' ? 'التوثيق العام' : 'التعليم الأخضر'].filter(Boolean).join(' · ')));
  if (linked.length) preview.append(element('p', linked.map(link => indicators.find(item => item.code === link.indicator_code)?.short_name).filter(Boolean).join('، ')));
  if (record.sourceId) preview.append(linkTo('عرض التوثيق ومرفقاته', 'report.html?id=' + encodeURIComponent(record.sourceId)));
  else preview.append(button('عرض المرفقات', event => showFiles(record.greenId, event.currentTarget.parentElement)));
  const chosen = [...byId('selections').querySelectorAll('.indicator')].map(input => input.value);
  if (linked.some(link => chosen.includes(link.indicator_code))) {
    preview.append(element('p', 'مرتبط بهذا المؤشر مسبقًا'), button('عرض التوثيق', () => setView('mine')));
  }
}

function filterSources() {
  const old = byId('source').value;
  const search = byId('source-search').value.trim().toLocaleLowerCase('ar');
  const start = byId('source-start').value;
  const end = byId('source-end').value;
  const kind = byId('source-kind').value;
  options(byId('source'), records.filter(item => item.title.toLocaleLowerCase('ar').includes(search) &&
    (!start || item.date >= start) && (!end || item.date && item.date <= end) && (!kind || item.kind === kind)
  ).map(item => [item.key, item.title]), 'اختاري توثيقًا');
  if ([...byId('source').options].some(option => option.value === old)) byId('source').value = old;
  showPreview();
}

async function loadSources() {
  const general = await list(() => client.from('documentations').select('id,activity,activity_date')
    .eq('created_by', account.id).eq('status', 'published').is('deleted_at', null).order('id'));
  records = [
    ...general.map(item => ({key: 'general:' + item.id, sourceId: item.id, title: item.activity || 'توثيق سابق',
      date: item.activity_date || '', kind: 'general', greenId: activities.find(activity => activity.source_id === item.id)?.id})),
    ...activities.filter(item => item.owner_id === account.id && !item.source_id).map(item => ({
      key: 'green:' + item.id, greenId: item.id, title: item.title, date: item.event_date || '', kind: 'green'
    }))
  ];
  filterSources();
}

async function modeChanged() {
  const mode = byId('mode').value;
  byId('new-fields').hidden = mode !== 'activity';
  byId('previous-fields').hidden = mode !== 'previous';
  byId('participants-field').hidden = byId('files-field').hidden = mode === 'previous';
  byId('files').accept = mode === 'pdf' ? 'application/pdf' : 'image/jpeg,image/png,image/webp,application/pdf';
  byId('files').multiple = mode === 'activity';
  for (const id of ['title','event-date','description']) byId(id).required = mode === 'activity';
  byId('files').required = mode !== 'previous';
  byId('source').required = mode === 'previous';
  byId('save').textContent = mode === 'previous' ? 'ربط بالمؤشر' : 'حفظ التوثيق';
  for (const field of byId('selections').children) field.refresh();
  if (mode === 'previous') await loadSources();
}

async function evidence(file, mode) {
  const pdf = file.type === 'application/pdf';
  const allowed = ['image/jpeg','image/png','image/webp'].includes(file.type);
  if ((!pdf && (mode === 'pdf' || !allowed)) || !file.size || file.size > (pdf ? 8 : 15) * 1024 * 1024) {
    throw Error('تعذر رفع «' + file.name + '». الحد الأقصى ٨ ميغابايت لملفات PDF و١٥ ميغابايت للصور JPEG وPNG وWebP.');
  }
  if (pdf && await file.slice(0,5).text() !== '%PDF-') throw Error('الملف «' + file.name + '» ليس PDF صالحًا.');
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const hash = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
  return {file, hash};
}

function encodeFileName(name) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(name))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '');
}

function decodeFileName(path) {
  const encoded = path.slice(65).replaceAll('-','+').replaceAll('_','/');
  return new TextDecoder().decode(Uint8Array.from(atob(encoded), value => value.charCodeAt(0)));
}

async function localEvidence(row) {
  const folder = row.owner_id + '/' + row.id;
  const files = await list(() => {
    // Storage pagination uses an offset rather than the database range API.
    return {range: (start, end) => client.storage.from(bucket).list(folder, {
      offset:start, limit:end - start + 1, sortBy:{column:'name',order:'asc'}
    })};
  });
  return files.filter(file => file.id).map(file => ({
    bucket, path:folder + '/' + file.name, name:decodeFileName(file.name)
  }));
}

async function recordEvidence(row) {
  if (!row.source_id) return localEvidence(row);
  const original = check(await client.from('documentations').select('photo_files,attachment_files')
    .eq('id', row.source_id).eq('status','published').is('deleted_at',null).single());
  return [
    ...(original.photo_files || []).map(file => ({...file,bucket:'school-documentation-images'})),
    ...(original.attachment_files || []).map(file => ({...file,bucket:'school-report-files'}))
  ];
}

function archiveName(name) {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '') || 'مرفق';
}

async function downloadEvidence(indicator, records, control) {
  const entries = Object.create(null);
  let total = 0;
  control.disabled = true;
  byId('notice').textContent = 'جارٍ تجهيز شواهد المؤشر…';
  try {
    for (const row of records) {
      const refs = await recordEvidence(row);
      const seen = new Set();
      for (const ref of refs) {
        if (!ref.path) throw Error('بيانات أحد مرفقات «' + row.title + '» غير مكتملة.');
        const key = ref.bucket + '/' + ref.path;
        if (seen.has(key)) continue;
        seen.add(key);
        const name = archiveName(ref.name || ref.path.split('/').at(-1));
        const recordNumber = row.source_id ? 'عام-' + row.source_id : row.id;
        let entry = recordNumber + ' - ' + name;
        for (let suffix = 2; Object.hasOwn(entries,entry); suffix++) {
          entry = recordNumber + ' - ' + suffix + ' - ' + name;
        }
        const file = await client.storage.from(ref.bucket).download(ref.path);
        if (file.error || !file.data) throw Error('تعذّر تنزيل «' + name + '» من «' + row.title + '».');
        total += file.data.size;
        if (total > 100 * 1024 * 1024) throw Error('حجم الشواهد يتجاوز ١٠٠ ميغابايت. حددي فترة أقصر ونزّلي الشواهد على دفعات.');
        entries[entry] = new Uint8Array(await file.data.arrayBuffer());
      }
    }
    const count = Object.keys(entries).length;
    if (!count) throw Error('لا توجد مرفقات للشواهد المطابقة للفلاتر.');
    const url = URL.createObjectURL(new Blob([zip(entries)], {type:'application/zip'}));
    const anchor = element('a');
    anchor.href = url;
    anchor.download = archiveName(indicator.code + ' - ' + indicator.short_name) + '.zip';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url),30000);
    byId('notice').textContent = 'تم تجهيز ' + count + ' مرفقًا للتحميل.';
  } finally {
    control.disabled = false;
    if (byId('notice').textContent === 'جارٍ تجهيز شواهد المؤشر…') byId('notice').textContent = '';
  }
}

async function showFiles(id, parent) {
  const files = await localEvidence(activities.find(item => item.id === id));
  const result = element('ul');
  for (const file of files) {
    const signed = check(await client.storage.from(bucket).createSignedUrl(file.path, 300));
    const item = element('li');
    item.append(linkTo(file.name, signed.signedUrl));
    result.append(item);
  }
  parent.querySelector('ul')?.remove();
  parent.append(result);
}

async function saveRecord(event) {
  event.preventDefault();
  const mode = byId('mode').value;
  const selections = [...byId('selections').children].map(field => field.selection());
  if (new Set(selections.map(item => item.code)).size !== selections.length) throw Error('اختاري كل مؤشر مرة واحدة.');
  const source = selectedRecord();
  const save = byId('save');
  save.disabled = true;
  try {
    let id = (mode === 'previous' && source?.greenId) || crypto.randomUUID();
    const payload = {kind: mode};
    if (mode === 'previous') {
      payload.source_id = source?.sourceId;
      payload.linking_only = true;
    } else {
      const checked = await Promise.all([...byId('files').files].map(file => evidence(file, mode)));
      payload.title = mode === 'pdf' ? checked[0].file.name : byId('title').value.trim();
      payload.event_date = mode === 'activity' ? byId('event-date').value : null;
      payload.description = mode === 'activity' ? byId('description').value.trim() : null;
      payload.audience = !byId('audience-field').hidden && mode === 'activity' ? byId('audience').value.trim() : null;
      payload.participants = readParticipants();
      const candidates = activities.filter(item => item.kind === mode &&
        links.some(link => link.activity_id === item.id && selections.some(selection => selection.code === link.indicator_code)));
      let potential;
      if (mode === 'pdf') {
        for (const item of candidates) {
          const files = check(await client.storage.from(bucket).list(item.owner_id + '/' + item.id, {limit: 1}));
          if (files.some(file => file.name.startsWith(checked[0].hash + '-'))) {
            potential = item;
            break;
          }
        }
      } else {
        potential = candidates.find(item => item.title.trim() === payload.title && item.event_date === payload.event_date);
      }
      if (potential && !submission && !form.dataset.independent) {
        const choices = byId('duplicate');
        choices.replaceChildren(element('p', 'يوجد توثيق مشابه: ' + potential.title));
        choices.append(button('عرض التوثيق', async () => {
          await setView('mine');
          document.getElementById('green-' + potential.id)?.scrollIntoView({block:'start'});
        }));
        if (potential.owner_id === account.id) choices.append(button('إرفاق توثيق سابق', async () => {
          byId('mode').value = 'previous';
          await modeChanged();
          byId('source').value = 'green:' + potential.id;
          showPreview();
          choices.replaceChildren();
        }));
        choices.append(button('متابعة حفظ نشاط مستقل', () => {
          form.dataset.independent = 'true';
          form.requestSubmit();
        }));
        return;
      }
      const fingerprint = JSON.stringify([payload, selections, checked.map(item => item.hash)]);
      if (submission?.fingerprint !== fingerprint) submission = {id, fingerprint, uploaded: new Set()};
      id = submission.id;
      for (const {file, hash} of checked) {
        const path = account.id + '/' + id + '/' + hash + '-' + encodeFileName(file.name);
        if (submission.uploaded.has(path)) continue;
        const uploaded = await client.storage.from(bucket).upload(path, file, {contentType: file.type});
        if (uploaded.error) throw Error('تعذر رفع «' + file.name + '». ' + uploaded.error.message);
        submission.uploaded.add(path);
      }
    }
    check(await client.rpc('green_save', {record_id: id, payload, selections}));
    submission = null;
    delete form.dataset.independent;
    byId('duplicate').replaceChildren();
    form.reset();
    setupParticipants();
    byId('selections').replaceChildren();
    addSelection();
    await modeChanged();
    byId('notice').textContent = 'تم حفظ التوثيق واعتماده.';
    await setView('mine');
  } finally {
    save.disabled = false;
  }
}

function renderRecord(record, shownLinks) {
  const card = element('article');
  if (view === 'mine') card.id = 'green-' + record.id;
  card.append(element('h3', record.title), element('p', [record.owner_name, record.department, record.event_date, 'معتمد'].filter(Boolean).join(' · ')));
  if (record.description) card.append(element('p', record.description));
  if (record.owner_id === account.id && !record.source_id) card.append(button('تعديل التوثيق', () => editActivity(card, record)));
  if (record.source_id) card.append(linkTo('عرض التوثيق الأصلي', 'report.html?id=' + encodeURIComponent(record.source_id)));
  else card.append(button('عرض المرفقات', () => showFiles(record.id, card)));
  for (const link of shownLinks) {
    const indicator = indicators.find(item => item.code === link.indicator_code);
    const detail = element('fieldset');
    detail.append(element('legend', indicator.short_name), element('p', achieved(indicator.measurement, [link])));
    if (link.updated_by_name) detail.append(element('p', 'آخر تعديل · ' + link.updated_by_name + ' · ' + new Date(link.updated_at).toLocaleString('ar-BH')));
    if (record.owner_id === account.id || account.coordinator || (link.annual_summary && account.annual_manager)) {
      detail.append(button('تعديل قيمة المؤشر', () => editLink(detail, record, indicator, link, false)));
    }
    if (record.owner_id === account.id || account.coordinator) {
      detail.append(button('تصحيح المؤشر', () => editLink(detail, record, indicator, link, true)));
      detail.append(button('إزالة الربط', async () => {
        if (!confirm('إزالة ربط التوثيق بهذا المؤشر؟')) return;
        check(await client.rpc('green_unlink', {record_id:record.id,code:indicator.code}));
        await setView(view);
      }));
    }
    card.append(detail);
  }
  return card;
}

function editActivity(card, record) {
  card.querySelector('.activity-editor')?.remove();
  const editor = element('form');
  editor.className = 'activity-editor';
  const fields = new Map();
  if (record.kind === 'activity') {
    for (const [key, name, type] of [['title','عنوان النشاط','text'],['event_date','تاريخ التنفيذ','date'],
      ['description','الوصف','textarea'],['audience','الصف أو الفئة المستهدفة','text']]) {
      const input = element(type === 'textarea' ? 'textarea' : 'input');
      if (type !== 'textarea') input.type = type;
      if (key === 'title') input.maxLength = 300;
      if (key !== 'audience') input.required = true;
      input.value = record[key] || '';
      fields.set(key, input);
      editor.append(label(name, input));
    }
  }
  const people = checklist('المعلمات المشاركات', account.staff.map(person => [person.id, person.name]), record.participants, true);
  const save = element('button', 'حفظ التعديلات');
  save.type = 'submit';
  editor.append(people.group, save);
  editor.onsubmit = action(async event => {
    event.preventDefault();
    save.disabled = true;
    try {
      const payload = Object.fromEntries([...fields].map(([key, input]) => [key, input.value.trim()]));
      payload.participants = people.values();
      check(await client.rpc('green_edit_activity', {record_id:record.id,payload}));
      await setView(view);
    } finally {
      save.disabled = false;
    }
  });
  card.append(editor);
}

function editLink(detail, record, indicator, link, reclassify) {
  detail.querySelector('form')?.remove();
  const editor = element('form');
  const fields = element('div');
  const select = element('select');
  let read;
  if (reclassify) {
    options(select, indicators.filter(item => item.code !== indicator.code).map(item => [item.code, axes[item.axis - 1] + ' — ' + item.short_name]), 'اختاري المؤشر');
    select.required = true;
    select.onchange = () => {
      read = makeMeasurement(fields, indicators.find(item => item.code === select.value), null, record.kind);
    };
    editor.append(label('المؤشر المصحح', select));
    select.onchange();
  } else {
    read = makeMeasurement(fields, indicator, link, record.kind);
  }
  const save = element('button', 'حفظ');
  save.type = 'submit';
  editor.append(fields, save);
  editor.onsubmit = action(async event => {
    event.preventDefault();
    save.disabled = true;
    try {
      const selection = {code: reclassify ? select.value : indicator.code, ...read()};
      const params = reclassify ? {record_id: record.id, old_code: indicator.code, selection} :
        {record_id: record.id, payload:{}, selections:[selection]};
      check(await client.rpc(reclassify ? 'green_reclassify' : 'green_save', params));
      await setView(view);
    } finally {
      save.disabled = false;
    }
  });
  detail.append(editor);
}

function filter(name, choices) {
  const select = element('select');
  options(select, choices, 'الكل');
  select.onchange = renderMonitor;
  byId('filters').append(label(name, select));
  return select;
}
let filters;
function renderMonitor() {
  const root = byId('indicator-list');
  root.replaceChildren();
  for (const indicator of indicators) {
    if ((filters.axis.value && Number(filters.axis.value) !== indicator.axis) ||
        (filters.code.value && filters.code.value !== indicator.code)) continue;
    const visible = links.filter(link => {
      if (link.indicator_code !== indicator.code || (filters.sdg.value && !link.sdgs.includes(Number(filters.sdg.value)))) return false;
      const record = activities.find(item => item.id === link.activity_id);
      if (!record) return false;
      const date = record.event_date || record.created_at.slice(0,10);
      return (!filters.department.value || record.department === filters.department.value) &&
        (!filters.teacher.value || record.owner_id === filters.teacher.value || record.participants.includes(filters.teacher.value)) &&
        (!filters.start.value || date >= filters.start.value) && (!filters.end.value || date <= filters.end.value);
    });
    const block = element('article');
    block.append(element('h3', indicator.code + ' — ' + indicator.short_name), element('p', indicator.plan_text));
    const summary = element('dl');
    for (const [title,value] of [['مستهدف الخطة',indicator.target || 'غير محدد في الخطة'],
      ['القيمة المحققة',achieved(indicator.measurement, visible)], ['عدد التوثيقات',visible.length],
      ['الجهة المسؤولة',indicator.responsible]]) {
      summary.append(element('dt',title), element('dd',value));
    }
    block.append(summary);
    const matching = visible.map(link => activities.find(item => item.id === link.activity_id));
    if (matching.length) block.append(button('تنزيل شواهد المؤشر (ZIP)',
      event => downloadEvidence(indicator, matching, event.currentTarget)));
    for (const [index, link] of visible.entries()) block.append(renderRecord(matching[index], [link]));
    root.append(block);
  }
  if (!root.children.length) root.append(element('p', 'لا توجد مؤشرات مطابقة.'));
}

async function setView(next) {
  view = next;
  for (const control of document.querySelectorAll('[data-view]')) {
    control.setAttribute('aria-current', String(control.dataset.view === next));
    byId(control.dataset.view).hidden = control.dataset.view !== next;
  }
  if (next === 'entry') return;
  await refreshData();
  if (next === 'monitor') return renderMonitor();
  const result = byId('mine-list');
  result.replaceChildren();
  for (const item of activities.filter(record => record.owner_id === account.id || record.participants.includes(account.id))) {
    const associated = links.filter(link => link.activity_id === item.id);
    if (associated.length) result.append(renderRecord(item, associated));
  }
  if (!result.children.length) result.append(element('p', 'لا توجد توثيقات بعد.'));
}

await action(async () => {
  await requireUser();
  account = check(await client.rpc('green_context'));
  if (!account) throw Error('حسابك غير مسجل في البوابة.');
  indicators = await list(() => client.from('green_indicators').select('*').order('code'));
  await refreshData();
  byId('identity').textContent = [account.name, account.department].filter(Boolean).join(' · ');
  setupParticipants();
  byId('add-indicator').onclick = addSelection;
  byId('mode').onchange = action(modeChanged);
  form.onsubmit = action(saveRecord);
  for (const id of ['source-search','source-start','source-end','source-kind']) byId(id).oninput = filterSources;
  byId('source').onchange = showPreview;
  for (const control of document.querySelectorAll('[data-view]')) control.onclick = action(() => setView(control.dataset.view));
  if (account.monitor) {
    document.querySelector('[data-view=monitor]').hidden = false;
    const allStaff = [account, ...account.staff];
    const departments = [...new Set(allStaff.map(person => person.department).filter(Boolean))].sort();
    filters = {
      axis:filter('المحور', axes.map((name,i) => [i+1,name])), code:filter('المؤشر', indicators.map(item => [item.code,item.short_name])),
      department:filter('القسم', departments.map(name => [name,name])), teacher:filter('المعلمة', allStaff.map(person => [person.id,person.name])),
      sdg:filter('هدف التنمية المستدامة', goals.map((name,i) => [i+1,name]))
    };
    for (const [key,text] of [['start','من تاريخ'],['end','إلى تاريخ']]) {
      const date = element('input');
      date.type = 'date';
      date.onchange = renderMonitor;
      byId('filters').append(label(text,date));
      filters[key] = date;
    }
  }
  addSelection();
  await modeChanged();
  if (!indicators.length) {
    byId('notice').textContent = 'سيظهر نموذج التوثيق بعد إدخال مؤشرات خطة التعليم الأخضر.';
    form.hidden = true;
  }
})();
