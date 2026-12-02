// Fictional caller, quota and model spies. No credentials/network/model charges.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { makeOL3LegacyHandler, legacyRevision } from '../supabase/functions/catalyst-sentence/ol3-legacy.ts';
const USER='10000000-0000-4000-8000-000000000001',OTHER='10000000-0000-4000-8000-000000000002',TOKEN='Bearer fictional';
const legacy=(revision=0)=>({contract:1,mode:'legacy',revision,server_enforced:false,languages:null,topics:null,features:null});
const managed={contract:1,mode:'restricted',revision:1,server_enforced:true,languages:['ja'],topics:[{language_code:'ja',topic_id:'food'}],features:['chart']};
const BODY={concept_id:'want_tai',target_language:'my',meaning_language:'mr'};
const W=['ရေ','သောက်','စာအုပ်','ဖတ်','ဂျပန်','သွား','ရေကူး','မနက်ဖြန်','လာ','ကြောင်'];
const GOOD={en:'I want to drink water.',my:{t:'ရေ သောက်ချင်တယ်။',h:['ချင်'],words:['ရေ','သောက်']},meanings:{mr:'मला पाणी प्यायचं आहे.'}};
const clone=(x:any)=>JSON.parse(JSON.stringify(x));
function setup(options:any={}){
 const state={uid:USER,snapshot:legacy(),rpcError:null,quota:{allowed:true,used:1,limit:30},wordCount:10,...options};
 const calls={auth:[] as any[],snapshots:[] as any[],admin:0,reads:[] as any[],reserves:[] as any[],provider:[] as any[],saves:[] as any[]};
 const userDb={
  auth:{async getUser(token:string){calls.auth.push(token);if(state.authThrow)throw Error('fictional auth');
   return {data:{user:state.uid?{id:state.uid}:null},error:state.authError??null};}},
  async rpc(name:string,args:any){calls.snapshots.push({name,args});assert.equal(name,'kg_chart_u3_my_access_snapshot');
   if(state.rpcThrow)throw Error('fictional RPC');state.onSnapshot?.(state,calls);
   return {data:clone(state.snapshot),error:state.rpcError};},
  from(name:string){return chain(name,'user');}
 };
 const adminDb={from(name:string){return chain(name,'admin');},async rpc(name:string,args:any){
  assert.equal(name,'catalyst_reserve_generation');calls.reserves.push(clone(args));state.onReserve?.(state,calls);
  return {data:clone(state.quota),error:state.quotaError??null};}};
 function chain(name:string,role:string){
  const filters:any[]= [];let insert:any=null;
  const result=()=>{
   calls.reads.push({name,role,filters:clone(filters)});
   state.onRead?.(name,state,calls);
   if(state.readError===name)return {data:null,error:{code:'XX000'}};
   let data:any[];
   if(name==='kg_chart_topic_completions')data=[{topic_id:'drinks'}];
   else if(name==='kg_chart_vocabulary')data=W.slice(0,state.wordCount).map((_,i)=>({id:'v'+i}));
   else if(name==='kg_chart_quiz_sessions')data=[];
   else if(name==='kg_chart_vocabulary_translations')data=W.slice(0,state.wordCount).map(w=>({native_text:w,vocabulary:{english_text:'word'}}));
   else if(name==='catalyst_concepts')data=[{id:BODY.concept_id,title:'Want',summary:'Desire'}];
   else if(name==='catalyst_entries')data=[{form:'ချင်',examples:[]}];
   else if(name==='catalyst_generated')data=[];
   else throw Error('Unexpected table '+name);
   return {data,error:null};
  };
  const c:any={
   select(){return c},eq(k:string,v:any){filters.push(['eq',k,v]);return c},
   in(k:string,v:any){filters.push(['in',k,v]);return c},not(k:string,...v:any[]){filters.push(['not',k,...v]);return c},
   order(){return c},range(){return Promise.resolve(result())},limit(){return c},
   then(ok:any,bad:any){return Promise.resolve(result()).then(ok,bad)},
   async maybeSingle(){const r=result();return {...r,data:r.data?.[0]??null}},
   insert(row:any){insert=clone(row);return c;},
   async single(){assert.equal(role,'admin');assert.equal(name,'catalyst_generated');calls.saves.push(insert);
    state.onSave?.(state,calls);return {data:state.wrongSave?{...insert,user_id:OTHER}:{...insert,id:'fictional-row'},error:state.saveError??null};}
  };return c;
 }
 const deps={env:(k:string)=>({ANTHROPIC_API_KEY:'fake-key',CATALYST_MODEL:'fake-model'} as Record<string,string>)[k],
  userClient(header:string){assert.equal(header,TOKEN);return userDb;},adminClient(){calls.admin++;return adminDb;},
  async fetch(url:any,init:any){calls.provider.push(JSON.parse(init.body));state.onProvider?.(state,calls);
   if(state.providerError)throw Error('private provider detail');
   const response=state.answers?.[Math.min(calls.provider.length-1,state.answers.length-1)]??GOOD;
   return new Response(JSON.stringify({content:[{type:'text',text:typeof response==='string'?response:JSON.stringify(response)}]}));}
 };
 return {handler:makeOL3LegacyHandler(deps),state,calls,userDb,adminDb,deps};
}
const send=(f:any,body:any=BODY,header=TOKEN)=>f.handler(new Request('https://fictional.invalid/catalyst-sentence',{
 method:'POST',headers:{Authorization:header,'Content-Type':'application/json'},body:JSON.stringify(body)}));
async function expect(res:Response,status:number,reason?:string){assert.equal(res.status,status);const b=await res.json();if(reason)assert.equal(b.reason,reason);return b;}
const noWork=(c:any)=>{assert.equal(c.admin,0);assert.deepEqual(c.reads,[]);assert.deepEqual(c.reserves,[]);assert.deepEqual(c.provider,[]);assert.deepEqual(c.saves,[])};
test('exact legacy proof, no alternate authority',()=>{
 assert.equal(legacyRevision(legacy()),0);assert.equal(legacyRevision(legacy(9)),9);
 for(const s of [managed,null,{}, {...legacy(),server_enforced:true},{...legacy(),features:[]},{...legacy(),revision:'0'},{...legacy(),revision:-1},{...legacy(),revision:9007199254740991},{...legacy(),extra:1}])assert.equal(legacyRevision(s),null);
});
for(const [name,options,status,reason] of [
 ['restricted Chart-only',{snapshot:managed},403,'not_allowed'],
 ['restricted historical progress and quiz',{snapshot:{...managed,features:['chart','progress','quiz.words']}},403,'not_allowed'],
 ['disabled/revoked or outsider',{snapshot:null,rpcError:{code:'42501'}},403,'not_allowed'],
 ['missing snapshot',{snapshot:null,rpcError:{code:'PGRST202'}},503,'unavailable'],
 ['unavailable RPC',{rpcThrow:true},503,'unavailable'],
 ['malformed snapshot',{snapshot:{...legacy(),server_enforced:true}},503,'unavailable'],
 ['unknown snapshot',{snapshot:null},503,'unavailable'],
 ['invalid Auth',{uid:null},401,'auth'],['Auth exception',{authThrow:true},401,'auth']
] as any[])test(name+' cannot read content/history, reserve or call model',async()=>{const f=setup(options);await expect(await send(f),status,reason);noWork(f.calls);});
test('missing bearer denies before Auth',async()=>{const f=setup();await expect(await send(f,BODY,''),401,'auth');noWork(f.calls);assert.equal(f.calls.auth.length,0);});
test('verified legacy workflow preserves selected target, vocabulary minimum, reservation and saved result',async()=>{
 const f=setup();const b=await expect(await send(f,{...BODY,user_id:OTHER,mode:'legacy',limit:999,model:'untrusted'}),200);
 assert.equal(b.ok,true);assert.deepEqual(b.known,{my:10});assert.equal(b.api_version,2);
 assert.deepEqual(f.calls.reserves,[{p_user_id:USER}]);assert.equal(f.calls.provider.length,1);assert.equal(f.calls.saves.length,1);
 assert.equal(f.calls.saves[0].user_id,USER);assert.equal(f.calls.saves[0].target_language,'my');assert.equal(f.calls.saves[0].meaning_language,'mr');
 assert.equal(f.calls.provider[0].model,'fake-model');
 for(const r of f.calls.reads.filter(r=>['kg_chart_topic_completions','kg_chart_quiz_sessions','kg_chart_vocabulary_translations'].includes(r.name))){
  assert.equal(r.role,'user');assert.ok(r.filters.some((x:any)=>x[1]==='language_code'&&x[2]==='my'));
 }
 assert.ok(f.calls.auth.every(t=>t==='fictional'));assert.ok(f.calls.snapshots.every(r=>r.name==='kg_chart_u3_my_access_snapshot'&&r.args===undefined));
});
test('few words remain a free, selected-language-only outcome',async()=>{
 const f=setup({wordCount:7});const b=await expect(await send(f),422,'few_words');assert.deepEqual(b.known,{my:7});assert.equal(f.calls.reserves.length,0);assert.equal(f.calls.provider.length,0);
});
for(const body of [{concept_id:'want_tai'},{...BODY,target_language:'en'},{...BODY,meaning_language:'xx'},{...BODY,concept_id:'x'.repeat(20000)}])
 test('invalid legacy body cannot start privileged work '+JSON.stringify(body).slice(0,90),async()=>{const f=setup();await expect(await send(f,body),400,'bad_request');noWork(f.calls);});
test('pause and quota errors cannot reach the paid provider',async()=>{
 for(const quota of [{allowed:false,used:0,limit:0},{allowed:false,used:31,limit:30},{allowed:true,used:0,limit:30},{allowed:true,used:2,limit:1},null]){
  const f=setup({quota});await expect(await send(f),quota?.allowed===false?429:503,quota?.allowed===false?'limit':'config');
  assert.equal(f.calls.provider.length,0);assert.equal(f.calls.saves.length,0);
 }
});
test('failed progress read consumes no reservation',async()=>{
 const f=setup({readError:'kg_chart_topic_completions'});await expect(await send(f),503,'vocabulary');assert.equal(f.calls.reserves.length,0);assert.equal(f.calls.provider.length,0);
});
test('identity changes before privileged construction',async()=>{
 const f=setup({onSnapshot(s:any,c:any){if(c.snapshots.length===2)s.snapshot=managed;}});await expect(await send(f),403,'not_allowed');noWork(f.calls);
});
test('authorization change after concept read stops before entry/progress',async()=>{
 const f=setup({onRead(name:string,s:any){if(name==='catalyst_concepts')s.snapshot=managed;}});await expect(await send(f),403,'not_allowed');
 assert.deepEqual(f.calls.reads.map(x=>x.name),['catalyst_concepts']);assert.equal(f.calls.reserves.length,0);
});
test('changed revision while loading progress stops before history and quota',async()=>{
 const f=setup({onRead(name:string,s:any){if(name==='kg_chart_vocabulary_translations')s.snapshot=legacy(2);}});
 await expect(await send(f),409,'reconcile');assert.equal(f.calls.reserves.length,0);assert.equal(f.calls.provider.length,0);
});
test('change during quota reservation blocks all paid calls; reservation is not falsely refunded',async()=>{
 const f=setup({onReserve(s:any){s.snapshot=managed;}});await expect(await send(f),403,'not_allowed');
 assert.equal(f.calls.reserves.length,1);assert.equal(f.calls.provider.length,0);assert.equal(f.calls.saves.length,0);
});
test('provider retry allowed only under same positive legacy authorization',async()=>{
 const f=setup({answers:['invalid JSON',GOOD]});await expect(await send(f),200);
 assert.equal(f.calls.reserves.length,1);assert.equal(f.calls.provider.length,2);assert.equal(f.calls.saves.length,1);
});
test('authorization changes after invalid first result prevent retry',async()=>{
 const f=setup({answers:['invalid JSON',GOOD],onProvider(s:any){s.snapshot=managed;}});
 await expect(await send(f),403,'not_allowed');assert.equal(f.calls.provider.length,1);assert.equal(f.calls.saves.length,0);
});
test('successful provider response cannot escape after revocation',async()=>{
 const f=setup({onProvider(s:any){s.rpcError={code:'42501'};s.snapshot=null;}});
 const b=await expect(await send(f),403,'not_allowed');assert.equal(b.row,undefined);assert.equal(f.calls.saves.length,0);
});
test('provider failure remains explicit and no internal details leak',async()=>{
 const f=setup({providerError:true});const b=await expect(await send(f),502,'claude');assert.doesNotMatch(JSON.stringify(b),/private provider detail/);assert.equal(f.calls.saves.length,0);
});
test('save error/mismatched identity and permission change suppress success',async()=>{
 for(const options of [{saveError:{}},{wrongSave:true},{onSave(s:any){s.uid=OTHER;}}]){
  const f=setup(options);const b=await expect(await send(f),options.onSave?403:503,options.onSave?'not_allowed':'save');
  assert.equal(b.row,undefined);assert.equal(f.calls.saves.length,1);assert.equal(f.calls.provider.length,1);
 }
});
test('health and preflight stay credential-free',async()=>{
 const f=setup();const r=await f.handler(new Request('https://fictional.invalid/'));assert.deepEqual(await r.json(),{ok:true,configured:true,api_version:2,targets:['ja','my','zh','mr']});
 assert.equal((await f.handler(new Request('https://fictional.invalid/',{method:'OPTIONS'}))).status,200);noWork(f.calls);assert.equal(f.calls.auth.length,0);
});
test('actual explicit Deno entrypoint wires pinned client separately from service role',async()=>{
 const f=setup(),created:any[]=[];let captured:any;
 const path=new URL('../supabase/functions/catalyst-sentence/ol3-entry.ts',import.meta.url);
 let source=await readFile(path,'utf8');
 source=source.replace("import { createClient } from 'npm:@supabase/supabase-js@2.119.2';",()=> 'const createClient=globalThis.__ol3CatalystCreate;')
 .replace("'./ol3-legacy.ts'",()=>JSON.stringify(new URL('../supabase/functions/catalyst-sentence/ol3-legacy.ts',import.meta.url).href));
 const g=globalThis as any,original={Deno:g.Deno,fetch:g.fetch,create:g.__ol3CatalystCreate};
 try{
  g.__ol3CatalystCreate=(url:string,key:string,options:any)=>{assert.equal(url,'https://fictional.invalid');created.push({key,options});return key==='fake-anon'?f.userDb:f.adminDb;};
  g.fetch=f.deps.fetch;g.Deno={env:{get:(k:string)=>({SUPABASE_URL:'https://fictional.invalid',SUPABASE_ANON_KEY:'fake-anon',SUPABASE_SERVICE_ROLE_KEY:'fake-service'} as Record<string,string>)[k]??f.deps.env(k)},serve:(h:any)=>{captured=h;}};
  await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
  assert.equal(typeof captured,'function');await expect(await send({handler:captured}),200);
  assert.deepEqual(created,[{key:'fake-anon',options:{global:{headers:{Authorization:TOKEN}},auth:{persistSession:false,autoRefreshToken:false}}},
   {key:'fake-service',options:{auth:{persistSession:false,autoRefreshToken:false}}}]);
 }finally{if(original.Deno===undefined)delete g.Deno;else g.Deno=original.Deno;g.fetch=original.fetch;
  if(original.create===undefined)delete g.__ol3CatalystCreate;else g.__ol3CatalystCreate=original.create;}
});
