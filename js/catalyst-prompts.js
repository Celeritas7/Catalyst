// My practice prompts: starter messages the learner keeps for practice chats
// (for example a conversation partner in another app). Editable and removable,
// unlike notebook entries. Per account (or guest) on this device, in recovery files,
// and synced with the account copy (public.catalyst_practice_prompts,
// sql/catalyst-prompts.sql) while "Keep my notebook in my account" is on.
//
// Each prompt: { id, title, body, progress, language, createdAt, updatedAt, deleted }.
// A removed prompt is kept as an empty tombstone (deleted: true) so the removal
// reaches other devices. Two copies of a prompt: the later updatedAt wins.
(function(root){
  'use strict';
  const TABLE='catalyst_practice_prompts';
  const COLUMNS='prompt_id,title,body,progress,language,created_at,updated_at,deleted';
  const MAX_PROMPTS=500,MAX_TITLE=120,MAX_BODY=10000,MAX_PROGRESS=200;
  const FIELDS=['id','title','body','progress','language','createdAt','updatedAt','deleted'];
  const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const blank=v=>!v.trim();
  const str=(v,max)=>typeof v==='string'&&v.length<=max;
  const date=v=>str(v,40)&&!blank(v)&&Number.isFinite(Date.parse(v));
  const language=v=>v===''||(str(v,35)&&/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(v));
  const time=v=>Date.parse(v);

  function key(scope){
    if(!scope||scope==='loading')throw new Error('Account not ready');
    return 'catalyst_prompts_v1:'+encodeURIComponent(scope);
  }
  const empty=()=>({version:1,prompts:[]});
  function validate(p){
    if(!object(p)||Object.keys(p).some(k=>!FIELDS.includes(k))||FIELDS.some(k=>!(k in p)))throw new Error('Invalid practice prompt.');
    if(!str(p.id,100)||!/^[a-z0-9-]+$/.test(p.id)||typeof p.deleted!=='boolean'||!str(p.title,MAX_TITLE)||!str(p.body,MAX_BODY)||!str(p.progress,MAX_PROGRESS)||
       !language(p.language)||!date(p.createdAt)||!date(p.updatedAt))throw new Error('Invalid practice prompt.');
    if(p.deleted?(p.title||p.body||p.progress):(blank(p.title)||blank(p.body)))throw new Error('Invalid practice prompt.');
  }
  function parse(raw){
    if(raw===null||raw===undefined)return empty();
    const data=typeof raw==='string'?JSON.parse(raw):raw;
    if(!object(data)||data.version!==1||Object.keys(data).some(k=>!['version','prompts'].includes(k))||!Array.isArray(data.prompts)||data.prompts.length>MAX_PROMPTS)
      throw new Error('Unreadable practice prompts.');
    const ids=new Set();
    for(const p of data.prompts){validate(p);if(ids.has(p.id))throw new Error('Duplicate practice prompts.');ids.add(p.id);}
    return {version:1,prompts:data.prompts.map(p=>({...p}))};
  }
  // Later updatedAt wins; on a tie the first copy stays. Pure.
  function merge(data,incoming){
    const byId=new Map(data.prompts.map(p=>[p.id,p]));let taken=0;
    for(const p of incoming.prompts){
      const have=byId.get(p.id);
      if(!have||time(p.updatedAt)>time(have.updatedAt)){byId.set(p.id,{...p});taken++;}
    }
    return {data:{version:1,prompts:[...byId.values()]},taken};
  }
  const visible=(data,lang)=>data.prompts.filter(p=>!p.deleted&&(!lang||!p.language||p.language===lang))
    .sort((a,b)=>time(b.updatedAt)-time(a.updatedAt));
  // Strictly increasing per prompt, so an edit always beats the copy it replaces.
  const stamp=(previous,now)=>{const t=Math.max(time(now),previous?time(previous)+1:0);return new Date(t).toISOString();};
  function save(data,{id,title,body,progress='',language:lang=''},now){
    const existing=id&&data.prompts.find(p=>p.id===id);
    if(id&&!existing)throw new Error('This prompt no longer exists.');
    const p={id:existing?existing.id:(root.crypto?.randomUUID?.()||'p-'+Date.now().toString(36)+Math.random().toString(36).slice(2)).toLowerCase(),
      title:String(title||'').trim(),body:String(body||''),progress:String(progress||'').trim(),language:lang,
      createdAt:existing&&!existing.deleted?existing.createdAt:now,updatedAt:stamp(existing?.updatedAt,now),deleted:false};
    validate(p);
    if(!existing&&data.prompts.length>=MAX_PROMPTS)throw new Error('You have reached '+MAX_PROMPTS+' prompts.');
    return {version:1,prompts:existing?data.prompts.map(x=>x.id===p.id?p:x):[p,...data.prompts]};
  }
  function remove(data,id,now){
    const existing=data.prompts.find(p=>p.id===id);
    if(!existing||existing.deleted)return data;
    const p={...existing,title:'',body:'',progress:'',updatedAt:stamp(existing.updatedAt,now),deleted:true};
    return {version:1,prompts:data.prompts.map(x=>x.id===id?p:x)};
  }
  // What a copy pastes: the prompt, then the "where I am" line.
  const copyText=p=>p.progress?p.body.replace(/\s+$/,'')+'\n\n'+p.progress:p.body;
  // Read the latest storage immediately before one atomic write.
  function commit(storage,scope,change){
    if(root.CatalystSafety?.isLocked())throw new Error('An update is being checked. Retry after it finishes.');
    const k=key(scope),next=change(parse(storage.getItem(k)));
    const serialized=JSON.stringify(next);parse(serialized);storage.setItem(k,serialized);
    return next;
  }

  const toRow=(p,userId)=>({user_id:userId,prompt_id:p.id,title:p.title,body:p.body,progress:p.progress,language:p.language,created_at:p.createdAt,updated_at:p.updatedAt,deleted:p.deleted});
  const fromRow=r=>({id:r.prompt_id,title:r.title,body:r.body,progress:r.progress,language:r.language,createdAt:r.created_at,updatedAt:r.updated_at,deleted:r.deleted});
  // The account table is missing until sql/catalyst-prompts.sql is run.
  const missingTable=e=>e&&(e.code==='42P01'||e.code==='PGRST205'||/does not exist|could not find the table/i.test(e.message||''));
  async function sync({client,storage,scope,userId}){
    if(!client||!storage)throw new Error('Sync is not available');
    if(!userId||scope!==userId)throw new Error('Sign in to keep your prompts in your account. Guest prompts stay on this device.');
    const {data:rows,error}=await client.from(TABLE).select(COLUMNS).order('prompt_id').range(0,MAX_PROMPTS-1);
    if(missingTable(error))return {setup:false,downloaded:0,uploaded:0};
    if(error)throw new Error('Could not read your prompts in your account: '+(error.message||error.code||'unknown error'));
    const remote=parse({version:1,prompts:rows.map(fromRow)});
    let downloaded=0;
    const local=commit(storage,scope,current=>{const r=merge(current,remote);downloaded=r.taken;return r.taken?r.data:current;});
    const byId=new Map(remote.prompts.map(p=>[p.id,p]));
    const upload=local.prompts.filter(p=>{const r=byId.get(p.id);return !r||time(p.updatedAt)>time(r.updatedAt);});
    if(upload.length){
      const {error:writeError}=await client.from(TABLE).upsert(upload.map(p=>toRow(p,userId)),{onConflict:'user_id,prompt_id'});
      if(writeError)throw new Error('Could not save your prompts to your account: '+(writeError.message||writeError.code||'unknown error'));
    }
    return {setup:true,downloaded,uploaded:upload.length,accountPrompts:new Set([...byId.keys(),...upload.map(p=>p.id)]).size};
  }
  root.CatalystPrompts={key,empty,parse,merge,visible,save,remove,copyText,commit,sync,toRow,fromRow,TABLE,MAX_TITLE,MAX_BODY,MAX_PROGRESS};
})(typeof window==='undefined'?globalThis:window);
