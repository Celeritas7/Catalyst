// Phase 8A: sql/catalyst-notebook.sql in an isolated PostgreSQL (PGlite).
// No production credentials or Supabase writes. Made-up entries only.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
require('../js/catalyst-notebook.js');
const notebook=globalThis.CatalystNotebook;
const root=path.resolve(__dirname,'..');
const sql=fs.readFileSync(path.join(root,'sql','catalyst-notebook.sql'),'utf8');
const verify=fs.readFileSync(path.join(root,'sql','catalyst-notebook-verify.sql'),'utf8');
const me='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const note=(text,createdAt='2026-12-01T00:00:01Z')=>({text,createdAt,source:'user-entered'});
const entry=(over={})=>({id:'jcorr-phr-0001',original:'見てください',lesson:'',meaning:'',meaningLanguage:'en',createdAt:'2026-12-01T00:00:01Z',
  corrections:[note('自然な形: ご確認ください\n例文: 資料をご確認ください。')],...over});
// Device entry → row (the mapping 8B will use).
const row=e=>[e.id,e.original,e.lesson,e.meaning,e.meaningLanguage,e.createdAt,e.activityId??null,JSON.stringify(e.corrections)];
const INSERT=`insert into public.catalyst_notebook_entries(language,entry_id,original,lesson,meaning,meaning_language,created_at,activity_id,corrections)
  values ('ja',$1,$2,$3,$4,$5,$6,$7,$8::jsonb)`;

test('notebook table: own rows only, append-only, same limits as the device notebook',async(t)=>{
  const db=new PGlite();
  const as=async(uid,fn)=>{
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid||'']);
    await db.exec(uid?'set role authenticated':'set role anon');
    try{return await fn();}finally{await db.exec('reset role');}
  };
  const add=(e,uid=me)=>as(uid,()=>db.query(INSERT,row(e)));
  try{
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema public,auth to anon,authenticated,service_role;
      grant execute on function auth.uid() to anon,authenticated,service_role;
      alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
      insert into auth.users values ('${me}'),('${other}');`);
    await db.exec(sql);await db.exec(sql);

    await t.test('the verify script reports every check as ok',async()=>{
      const results=await db.exec(verify);
      assert.ok(results[0].rows.length>=7);
      for(const r of results[0].rows)assert.equal(r.ok,true,r.check);
    });

    await t.test('an owner adds and reads their own entries; user_id defaults to the signed-in account',async()=>{
      await add(entry());
      await add(entry({id:'jcorr-msg-0001',original:'〇〇さん\n図面、見ました。',corrections:[note('〇〇さん\n図面を拝見しました。')]}));
      await add(entry({id:'jcorr-phr-0001',original:'分かりました'}),other);
      const mine=await as(me,()=>db.query('select user_id,entry_id,corrections from public.catalyst_notebook_entries order by entry_id'));
      assert.deepEqual(mine.rows.map(r=>[r.user_id,r.entry_id]),[[me,'jcorr-msg-0001'],[me,'jcorr-phr-0001']]);
      assert.deepEqual(mine.rows[1].corrections,entry().corrections);
    });

    await t.test('no one reads, adds, changes or removes another account\'s rows',async()=>{
      await assert.rejects(()=>as(me,()=>db.query(`insert into public.catalyst_notebook_entries(user_id,language,entry_id,original,meaning_language,created_at)
        values ($1,'ja','x','x','en','2026-12-01T00:00:00Z')`,[other])),/row-level security/);
      assert.equal((await as(me,()=>db.query('update public.catalyst_notebook_entries set corrections=corrections where user_id=$1 returning 1',[other]))).rows.length,0);
      assert.equal((await as(me,()=>db.query('delete from public.catalyst_notebook_entries where user_id=$1 returning 1',[other]))).rows.length,0);
      assert.equal((await db.query('select count(*)::int n from public.catalyst_notebook_entries where user_id=$1',[other])).rows[0].n,1);
    });

    await t.test('anonymous visitors have no access',async()=>{
      await assert.rejects(()=>as(null,()=>db.query('select * from public.catalyst_notebook_entries')),/permission denied/);
      await assert.rejects(()=>as(null,()=>db.query(INSERT,row(entry({id:'anon'})))),/permission denied/);
    });

    await t.test('notes can be added; originals and existing notes cannot change',async()=>{
      const more=JSON.stringify([...entry().corrections,note('補足: 社外向け','2026-12-02T00:00:00Z')]);
      const updated=await as(me,()=>db.query("update public.catalyst_notebook_entries set corrections=$1::jsonb where entry_id='jcorr-phr-0001' returning corrections",[more]));
      assert.equal(updated.rows[0].corrections.length,2);
      await assert.rejects(()=>as(me,()=>db.query("update public.catalyst_notebook_entries set original='x' where entry_id='jcorr-phr-0001'")),/permission denied/);
      await assert.rejects(()=>as(me,()=>db.query("update public.catalyst_notebook_entries set created_at='2027-01-01T00:00:00Z' where entry_id='jcorr-phr-0001'")),/permission denied/);
      await assert.rejects(()=>as(me,()=>db.query("update public.catalyst_notebook_entries set corrections='[]' where entry_id='jcorr-phr-0001'")),/only be added/);
      await assert.rejects(()=>as(me,()=>db.query("update public.catalyst_notebook_entries set corrections=$1::jsonb where entry_id='jcorr-phr-0001'",
        [JSON.stringify([note('書き換え'),note('補足: 社外向け','2026-12-02T00:00:00Z')])])),/only be added/);
      // even the service role cannot rewrite an original
      await assert.rejects(()=>db.query("update public.catalyst_notebook_entries set original='x' where entry_id='jcorr-phr-0001'"),/cannot be changed/);
    });

    await t.test('the same sentence is stored once, even under another id',async()=>{
      await assert.rejects(()=>add(entry({id:'jcorr-phr-9999'})),/duplicate key/);
      const skipped=await as(me,()=>db.query(INSERT+' on conflict do nothing returning 1',row(entry({id:'jcorr-phr-9999'}))));
      assert.equal(skipped.rows.length,0);
      await add(entry({id:'jcorr-phr-0002',createdAt:'2026-12-01T00:00:02Z'}));
    });

    await t.test('the table accepts exactly the entries the device notebook accepts',async()=>{
      const cases={
        'note over 5,000':e=>{e.corrections[0].text='あ'.repeat(5001);},
        'note exactly 5,000':e=>{e.corrections[0].text='あ'.repeat(5000);},
        'blank note':e=>{e.corrections[0].text=' \n ';},
        'note source':e=>{e.corrections[0].source='extraction';},
        'extra note field':e=>{e.corrections[0].kind='phrase';},
        'missing note date':e=>{delete e.corrections[0].createdAt;},
        'note not an object':e=>{e.corrections[0]='text';},
        'note text not text':e=>{e.corrections[0].text=5;},
        'no notes':e=>{e.corrections=[];},
        '1,001 notes':e=>{e.corrections=Array.from({length:1001},(_,i)=>note('n'+i));},
        'blank original':e=>{e.original='  ';},
        'full-width blank original':e=>{e.original='\u3000\u3000';},
        'full-width blank note':e=>{e.corrections[0].text='\u3000\n';},
        'blank note date':e=>{e.corrections[0].createdAt='\t';},
        'original over 5,000':e=>{e.original='あ'.repeat(5001);},
        'lesson capitals':e=>{e.lesson='Business';},
        'lesson concept':e=>{e.lesson='politeness';},
        'lesson over 100':e=>{e.lesson='b'.repeat(101);},
        'meaning over 5,000':e=>{e.meaning='a'.repeat(5001);},
        'meaningLanguage bad':e=>{e.meaningLanguage='English';},
        'id over 255':e=>{e.id='x'.repeat(256);},
        'id exactly 255':e=>{e.id='y'.repeat(255);},
        'blank id':e=>{e.id=' ';},
        'createdAt over 40':e=>{e.createdAt='2026-12-01T00:00:00.0000000000000000000000Z';},
        'activityId underscore':e=>{e.activityId='jcorr_phr';},
        'activityId ok':e=>{e.activityId='jcorr-phr';},
      };
      let n=100;
      for(const [name,fn] of Object.entries(cases)){
        const e=entry({id:`case-${n}`,createdAt:`2026-12-01T00:01:${String(n++%60).padStart(2,'0')}Z`,original:`例 ${n}`});fn(e);
        let device=true;try{notebook.parse(JSON.stringify({version:1,entries:[e]}));}catch{device=false;}
        let table=true;try{await add(e);}catch(error){if(!/check constraint|violates/.test(error.message))throw error;table=false;}
        assert.equal(table,device,name);
      }
    });

    await t.test('an owner can remove their notebook; deleting the account removes its rows',async()=>{
      const removed=await as(me,()=>db.query("delete from public.catalyst_notebook_entries where language='ja' returning 1"));
      assert.ok(removed.rows.length>=3);
      assert.equal((await db.query('select count(*)::int n from public.catalyst_notebook_entries where user_id=$1',[other])).rows[0].n,1);
      await db.query('delete from auth.users where id=$1',[other]);
      assert.equal((await db.query('select count(*)::int n from public.catalyst_notebook_entries')).rows[0].n,0);
    });
  }finally{await db.close();}
});
