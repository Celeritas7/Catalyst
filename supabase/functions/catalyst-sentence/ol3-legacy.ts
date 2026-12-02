// OL-3A2B: paid generation with the actual KG Chart OL1B access contract.
// This is a separate, explicit deployment candidate for the existing slug.
// Existing default handler and public/local pattern practice stay unchanged.
import { API_VERSION, TARGETS, MEANINGS, MIN_WORDS, CORS,
  learnedWords, buildPrompt, check, parseAnswer, askClaude } from './core.ts';
import type { makeHandler } from './core.ts';
type Deps = Parameters<typeof makeHandler>[0];

const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const object=(v:any)=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:any,keys:string[])=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const nfc=(v:unknown)=>typeof v==='string'?v.normalize('NFC').trim():'';
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...CORS,
 'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(status:number,reason:string,message:string)=>json(status,{ok:false,reason,message});
const MAX_BODY=16384;
const NAMES:Record<string,string>={ja:'Japanese',my:'Burmese',zh:'Chinese (Mandarin, simplified)',mr:'Marathi'};
class AuthorizationError extends Error {
 code:string;
 constructor(code='unconfirmed'){super('Current KG authorization denied or unconfirmed');this.code=code;}
}
function denied(error:unknown){
 const code=error instanceof AuthorizationError?error.code:'unconfirmed';
 if(code==='42501')return fail(403,'not_allowed','Sentence generation is not available for this account.');
 if(code==='40001')return fail(409,'reconcile','KG Chart access changed. Check your current permissions.');
 return fail(503,'unavailable','Sentence generation authorization could not be confirmed. Check your current access before retrying.');
}
export function legacyRevision(s:any):number|null{
 return exact(s,['contract','mode','revision','server_enforced','languages','topics','features'])&&
  s.contract===1&&s.mode==='legacy'&&s.server_enforced===false&&Number.isSafeInteger(s.revision)&&
  s.revision>=0&&s.revision<=9007199254740990&&s.languages===null&&s.topics===null&&s.features===null?s.revision:null;
}
async function boundedBody(req:Request){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||'')||!req.body)throw Error('json required');
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
 try{
  while(true){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;
   if(n>MAX_BODY)throw Error('body too large');s+=decoder.decode(value,{stream:true});}
  return JSON.parse(s+decoder.decode());
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export function makeOL3LegacyHandler(deps:Deps){
 return async(req:Request):Promise<Response>=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:{...CORS,'Cache-Control':'no-store'}});
  const configured=!!nfc(deps.env('ANTHROPIC_API_KEY'))&&!!nfc(deps.env('CATALYST_MODEL'));
  if(req.method==='GET')return json(200,{ok:true,configured,api_version:API_VERSION,targets:TARGETS});
  if(req.method!=='POST')return fail(405,'bad_request','POST only.');
  const auth=req.headers.get('Authorization')||'';
  if(!/^Bearer \S+$/.test(auth))return fail(401,'auth','Please sign in.');
  const bearer=auth.slice(7);let db:any,owner:string;
  try{
   db=deps.userClient(auth);
   const {data,error}=await db.auth.getUser(bearer);
   if(error||!uuid(data?.user?.id))return fail(401,'auth','Please sign in again.');
   owner=data.user.id;
  }catch{return fail(401,'auth','Please sign in again.');}
  let revision:number|null=null;
  const verify=async()=>{
   try{
    const u=await db.auth.getUser(bearer);
    if(u.error||u.data?.user?.id!==owner)throw new AuthorizationError('42501');
    const {data,error}=await db.rpc('kg_chart_u3_my_access_snapshot');
    if(error)throw new AuthorizationError(error.code);
    if(data?.mode==='restricted')throw new AuthorizationError('42501');
    const r=legacyRevision(data);
    if(r===null)throw new AuthorizationError();
    if(revision!==null&&revision!==r)throw new AuthorizationError('40001');
    revision=r;
   }catch(e){if(e instanceof AuthorizationError)throw e;throw new AuthorizationError();}
  };
  // No body, content or progress read, service client or quota operation until
  // the current identity has a positive legacy-only proof. Never fall back.
  try{await verify();}catch(e){return denied(e);}
  let body:any;
  try{body=await boundedBody(req);}catch{return fail(400,'bad_request','Invalid or oversized JSON request.');}
  if(!object(body))return fail(400,'bad_request','Send JSON.');
  const conceptId=typeof body.concept_id==='string'?body.concept_id:'';
  if(!/^[a-z0-9_]{1,100}$/.test(conceptId))return fail(400,'bad_request','Unknown concept.');
  if(!TARGETS.includes(body.target_language))return fail(400,'bad_request','Select a supported learning language. Refresh Catalyst if necessary.');
  if(!MEANINGS.includes(body.meaning_language))return fail(400,'bad_request','Select Marathi or English for meanings.');
  // Preserve old client compatibility: additional caller fields are ignored.
  // UID, permissions, quota, model and trusted content never come from body.
  const selection={target:body.target_language,meaning:body.meaning_language};
  if(!configured)return fail(503,'config','Sentence generation is not configured yet. Your saved work is unchanged.');
  try{
   await verify();
   const admin=deps.adminClient();
   const {data:concept,error:conceptError}=await admin.from('catalyst_concepts').select('*').eq('id',conceptId).maybeSingle();
   await verify();
   if(conceptError)return fail(503,'config','Sentence lessons are unavailable. Please try again later.');
   if(!concept)return fail(404,'bad_request','Unknown concept.');
   const {data:entry,error:entryError}=await admin.from('catalyst_entries')
    .select('*, examples:catalyst_examples(native_text, reading, english_text, sort_order)')
    .eq('concept_id',conceptId).eq('language_code',selection.target).maybeSingle();
   await verify();
   if(entryError)return fail(503,'config','Sentence lessons are unavailable. Please try again later.');
   if(!entry)return fail(422,'content','This lesson has no sentence-generation entry for your learning language yet.');
   entry.examples=(entry.examples||[]).sort((a:any,b:any)=>a.sort_order-b.sort_order);
   let words;
   try{words=await learnedWords(db,owner,selection.target);}
   catch{return fail(503,'vocabulary','Could not read your KG Chart progress. No generation request was used.');}
   await verify();
   const known={[selection.target]:words.length};
   if(words.length<MIN_WORDS)return json(422,{ok:false,reason:'few_words',known,
    message:'Learn a few more '+NAMES[selection.target]+' words in KG Chart first: '+words.length+'/'+MIN_WORDS+'. Only this language is required.'});
   const {data:previousRows,error:previousError}=await db.from('catalyst_generated').select('sentences')
    .eq('user_id',owner).eq('concept_id',conceptId).not('sentences->'+selection.target,'is',null)
    .order('created_at',{ascending:false}).limit(20);
   await verify();
   if(previousError||!Array.isArray(previousRows))return fail(503,'config','Saved sentences are unavailable. No generation request was used.');
   const previous=previousRows.map((p:any)=>nfc(p.sentences?.en)).filter(Boolean);
   // Existing service-only reservation is atomic for the daily quota, but
   // not with an external HTTP request or the KG authorization transaction.
   const {data:quota,error:quotaError}=await admin.rpc('catalyst_reserve_generation',{p_user_id:owner});
   await verify();
   if(quotaError||!object(quota)||typeof quota.allowed!=='boolean'||!Number.isSafeInteger(quota.used)||quota.used<0||
     !Number.isSafeInteger(quota.limit)||quota.limit<0||quota.limit>1000||
     (quota.allowed&&(quota.used<1||quota.used>quota.limit)))
    return fail(503,'config','Generation limits are unavailable. No sentence was requested. Please try again later.');
   if(!quota.allowed)return fail(429,'limit',"Today's limit of "+quota.limit+' generation requests has been reached. It resets at midnight UTC.');
   let result:any=null,fix:string[]|undefined,model='';
   for(let attempt=0;attempt<2&&!result;attempt++){
    // Recheck immediately before EACH provider dispatch, including retry.
    // Never catch a denial as a provider failure eligible for another attempt.
    await verify();
    let text='';
    try{({text,model}=await askClaude(deps,buildPrompt(concept,entry,words,previous,selection,fix)));}
    catch{await verify();return fail(502,'claude','The sentence service did not answer. This generation request counts toward today’s limit. Saved work is unchanged.');}
    await verify();
    try{const checked=check(parseAnswer(text),words,selection);
     if(!checked.problems.length)result=checked.sentences;else fix=checked.problems;}
    catch{fix=['Return valid JSON in the requested shape.'];}
   }
   if(!result)return fail(422,'invalid','The generated example did not pass the checks and was not saved. This request counts toward today’s limit.');
   await verify();
   const {data:row,error:saveError}=await admin.from('catalyst_generated').insert({
    user_id:owner,concept_id:conceptId,target_language:selection.target,meaning_language:selection.meaning,sentences:result,model
   }).select('*').single();
   await verify();
   if(saveError||!object(row)||row.user_id!==owner||row.concept_id!==conceptId||row.target_language!==selection.target||
      row.meaning_language!==selection.meaning||row.model!==model)
    return fail(503,'save','A sentence was generated, but saving could not be confirmed. Reload saved sentences before making another request. This request counts toward today’s limit.');
   return json(200,{ok:true,api_version:API_VERSION,row,known,used:quota.used,limit:quota.limit});
  }catch(e){
   if(e instanceof AuthorizationError)return denied(e);
   return fail(503,'unavailable','Sentence generation is unavailable. Reload saved sentences before retrying.');
  }
 };
}
