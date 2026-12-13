import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import {admin, as, database, id} from '../meetings/fixture.mjs';
import {achieved} from '../../assets/js/green-education-model.js';
import {rpc} from '../support/fixture.mjs';

test('green records publish immediately, share within scope, and keep one link for each indicator', async () => {
  const db = await database();
  try {
    await db.exec(`
      create or replace function storage.foldername(path text) returns text[] language sql immutable
      as $$select parts[1:cardinality(parts)-1] from (select string_to_array(path,'/') parts) s$$;
      grant delete on storage.objects to authenticated;
    `);
    await db.exec(await fs.readFile('supabase/migrations/20261208210000_green_education.sql', 'utf8'));
    await db.exec(`insert into green_indicators(code,axis,plan_text,short_name,measurement,responsible,plan_locations,evidence_example)
      values ('ACT',1,'Test activity','Activities','activity','Test',array['test'],'Evidence'),
             ('QTY',2,'Test quantity','Quantity','quantity','Test',array['test'],'Evidence'),
             ('PDF',1,'Test witness','Witness','requirement','Test',array['test'],'Evidence');`);
    await db.query('insert into green_private.coordinators values($1)', [id(7)]);
    const doc = (await db.query("insert into documentations(created_by,activity,status,activity_date) values($1,'سجل سابق','published','2026-12-01') returning id", [id(3)])).rows[0];
    const campaign = id(100);
    const pdf = id(101);
    const previous = id(102);
    await as(db, 3);
    for (const record of [campaign, pdf]) {
      await db.query("insert into storage.objects(name,bucket_id) values($1,'green-education')", [id(3) + '/' + record + '/report.pdf']);
    }
    const campaignData = {kind:'activity', title:'حملة تشجير', event_date:'2026-12-01', description:'حملة', participants:[id(4),id(5)]};
    const campaignLinks = [{code:'ACT'},{code:'QTY',numerator:12}];
    await rpc(db, 'green_save', {campaign, campaignData, campaignLinks});
    const pdfData = {kind:'pdf', title:'تقرير.pdf'};
    await rpc(db, 'green_save', {pdf, pdfData, selections:[{code:'ACT',covered_ids:[campaign],numerator:2},{code:'PDF',verified:true}]});
    const sourceData = {kind:'previous',source_id:doc.id};
    await rpc(db, 'green_save', {previous, sourceData, selections:[{code:'QTY'}]});
    await rpc(db, 'green_save', {record:id(103), sourceData, selections:[{code:'QTY',numerator:999}]});

    const data = (await db.query('select * from green_links')).rows;
    assert.equal(data.length, 5);
    assert.equal(achieved('activity',data.filter(link => link.indicator_code === 'ACT')), '٣');
    assert.equal(achieved('quantity',data.filter(link => link.indicator_code === 'QTY')), '١٢');
    assert.equal(achieved('requirement',data.filter(link => link.indicator_code === 'PDF')), 'متحقق');
    for (const participant of [4,5]) {
      await as(db, participant);
      assert.deepEqual((await db.query('select id from green_activities')).rows, [{id:campaign}]);
      assert.equal((await db.query("select name from storage.objects where bucket_id='green-education'")).rows.length, 1);
      await assert.rejects(rpc(db, 'green_save', {campaign, payload:{}, selections:[{code:'QTY',numerator:100}]}), /صلاحية/);
    }
    await as(db, 6);
    assert.equal((await db.query('select id from green_activities')).rows.length, 0);
    assert.equal((await db.query("select name from storage.objects where bucket_id='green-education'")).rows.length, 0);

    await as(db, 7);
    await rpc(db, 'green_reclassify', {campaign, code:'QTY', selection:{code:'PDF',verified:true}});
    await admin(db);
    assert.equal((await db.query("select count(*)::int n from green_private.archive_removals where indicator_code='QTY'")).rows[0].n, 1);
    assert.equal((await db.query('select count(*)::int n from green_private.link_history where actor_id=$1',[id(7)])).rows[0].n, 2);
  } finally {
    await db.close();
  }
});

test('only one annual report contributes, with roster codes deduplicated on save', async () => {
  const db = await database();
  try {
    await db.exec(`
      create or replace function storage.foldername(path text) returns text[] language sql immutable
      as $$select parts[1:cardinality(parts)-1] from (select string_to_array(path,'/') parts) s$$;
    `);
    for (const file of ['20261208210000_green_education.sql','20261210100000_green_annual_summary.sql']) {
      await db.exec(await fs.readFile('supabase/migrations/' + file, 'utf8'));
    }
    await db.exec(`insert into green_indicators(code,axis,plan_text,short_name,measurement,responsible,plan_locations,evidence_example)
      values ('ANNUAL',1,'Participation','Participation','annual_percent','Test',array['test'],'Annual report');`);
    await db.query('insert into green_private.coordinators values($1)', [id(7)]);
    await as(db, 7);
    const first = id(120);
    const second = id(121);
    for (const record of [first, second]) {
      await db.query("insert into storage.objects(name,bucket_id) values($1,'green-education')", [id(7) + '/' + record + '/report.pdf']);
    }
    const payload = {kind:'pdf', title:'حصر سنوي.pdf'};
    const witness = {code:'ANNUAL'};
    await rpc(db,'green_save',{first,payload,selections:[witness]});
    const annual = {...witness, annual_participants:['F-١','f-1','F-۲','f-2','T-3'], denominator:12};
    await rpc(db,'green_save',{first,payload:{},selections:[annual]});
    await assert.rejects(rpc(db,'green_save',{second,payload,selections:[annual]}), /يوجد حصر سنوي/);
    await rpc(db,'green_save',{second,payload,selections:[witness]});
    const {rows} = await db.query('select numerator,denominator,annual_summary from green_links order by activity_id');
    assert.deepEqual(rows,[
      {numerator:3,denominator:12,annual_summary:true},
      {numerator:null,denominator:null,annual_summary:false}
    ]);
    assert.match(achieved('annual_percent',rows), /٢٥/);
    await assert.rejects(rpc(db,'green_save',{first,payload:{},selections:[{...witness,numerator:4,denominator:12}]}), /رموز/);
    await as(db, 1);
    await rpc(db,'green_save',{first,payload:{},selections:[{...annual,annual_participants:['A','a']}]});
    assert.equal((await db.query('select numerator from green_links where activity_id=$1',[first])).rows[0].numerator, 1);
    await admin(db);
    const history = await db.query('select previous_values from green_private.link_history');
    assert.ok(!JSON.stringify(history.rows).includes('annual_participants'));
  } finally {
    await db.close();
  }
});
