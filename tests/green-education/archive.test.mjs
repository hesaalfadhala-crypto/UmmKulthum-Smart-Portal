import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import {JSDOM} from 'jsdom';
import * as model from '../../assets/js/green-education-model.js';
import {zip} from '../../assets/js/visit-excel.js';

test('monitor packages filtered evidence with its original bytes and enforces download errors', async () => {
  const dom = new JSDOM(await fs.readFile('green-education.html','utf8'), {runScripts:'outside-only'});
  const w = dom.window;
  const doc = w.document;
  try {
    const owner = 'owner';
    const code = 'GE-2-01';
    const records = [
      {id:'local',owner_id:owner,title:'حملة',department:'العلوم',kind:'activity'},
      {id:'prior',owner_id:owner,title:'سجل سابق',department:'العلوم',kind:'previous',source_id:31},
      {id:'excluded',owner_id:owner,title:'تقرير رياضيات',department:'الرياضيات',kind:'pdf'}
    ].map(record => ({participants:[],created_at:'2026-12-01T08:00:00Z',...record}));
    const tables = {
      green_activities:records,
      green_indicators:[{code,axis:2,short_name:'حملات الزراعة',measurement:'activity',plan_text:'الحملات'}],
      green_links:records.map(record => ({activity_id:record.id,indicator_code:code,numerator:1,sdgs:[]}))
    };
    const fileName = 'a'.repeat(64) + '-' + Buffer.from('تقرير.pdf').toString('base64url');
    const calls = [];
    let denied = false;
    let output;
    let downloaded;
    w.URL.createObjectURL = blob => { output = blob; return 'blob:green-test'; };
    w.HTMLAnchorElement.prototype.click = function () { downloaded = this.download; };
    const client = {
      rpc:async () => ({data:{id:owner,name:'إيمان',department:'العلوم',monitor:true,coordinator:true,staff:[
        {id:'math',name:'معلمة',department:'الرياضيات'}
      ]}}),
      from(table) {
        return {
          select(){return this;}, order(){return this;},eq(){return this;},is(){return this;},
          async single(){return {data:{
            photo_files:[{path:'owner/photo.jpg',name:'شاهد.jpg'}],
            attachment_files:[{path:'owner/original.pdf',name:'مرفق.pdf'}]
          }};},
          async range(){return {data:tables[table]};}
        };
      },
      storage:{from(bucket){
        return {
          async list(folder) {
            assert.equal(folder,'owner/local');
            return {data:[{id:'file',name:fileName}]};
          },
          async download(path) {
            calls.push(bucket + '/' + path);
            return denied ? {error:Error('Denied')} : {data:new Blob(['evidence'])};
          }
        };
      }}
    };
    w.deps = {
      ...model, zip, client, requireUser:async () => ({id:owner}), Blob, Uint8Array,
      element(tag,text){const node = doc.createElement(tag); if (text !== undefined) node.textContent = text; return node;}
    };
    const codeText = (await fs.readFile('assets/js/green-education.js','utf8')).replace(/^import .*;\n/gm,'');
    await w.eval('(async()=>{const {' + Object.keys(w.deps).join(',') + '}=window.deps;\n' + codeText + '})()');
    doc.querySelector('[data-view=monitor]').click();
    await new Promise(resolve => setImmediate(resolve));
    const department = [...doc.querySelectorAll('#filters label')].find(node => node.firstChild.textContent === 'القسم').querySelector('select');
    department.value = 'العلوم';
    department.dispatchEvent(new w.Event('change'));
    doc.querySelector('#indicator-list button').click();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(downloaded,'GE-2-01 - حملات الزراعة.zip');
    const bytes = Buffer.from(await output.arrayBuffer());
    assert.equal(bytes.readUInt32LE(0),0x04034b50);
    for (const entry of ['local - تقرير.pdf','عام-31 - شاهد.jpg','عام-31 - مرفق.pdf']) assert.ok(bytes.includes(Buffer.from(entry)));
    assert.deepEqual(calls,[
      'green-education/owner/local/' + fileName,
      'school-documentation-images/owner/photo.jpg',
      'school-report-files/owner/original.pdf'
    ]);
    denied = true;
    downloaded = null;
    doc.querySelector('#indicator-list button').click();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(downloaded,null);
    assert.match(doc.querySelector('#error').textContent,/تعذّر تنزيل/);
  } finally {
    w.close();
  }
});
