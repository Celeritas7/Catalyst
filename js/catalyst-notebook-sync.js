// Phase 8B: sync the device notebook with the learner's own account copy
// (table public.catalyst_notebook_entries, sql/catalyst-notebook.sql).
//
// The device copy stays primary. One sync:
//   1. reads the account's rows for the language (own rows only, by RLS);
//   2. merges them into the device notebook with CatalystNotebook.merge, the same
//      matching as import, so nothing is duplicated and nothing on the device is lost;
//   3. uploads entries the account lacks, and notes the account lacks (as a longer
//      note list: the database refuses to change originals or drop notes).
// Running it again changes nothing. If another device wrote in between, the database
// refuses the stale write and sync starts again from step 1 (at most 3 attempts).
// Not loaded by the app until 8C. Requires js/catalyst-notebook.js.
(function(root){
  'use strict';
  const TABLE='catalyst_notebook_entries';
  const COLUMNS='entry_id,original,lesson,meaning,meaning_language,created_at,activity_id,corrections';
  const PAGE=1000,BATCH=200,ATTEMPTS=3;
  const nb=()=>{const api=root.CatalystNotebook;if(!api)throw new Error('Notebook module missing');return api;};
  const identity=e=>JSON.stringify([e.original,e.lesson,e.meaning,e.meaningLanguage,e.createdAt,e.activityId||'']);
  const noteIdentity=c=>JSON.stringify([c.text,c.createdAt,c.source]);
  // Stale-write errors that a fresh read resolves: another device added the same
  // entry (23505 unique) or more notes (23514 check, from the append-only trigger).
  const RETRY=new Set(['23505','23514']);
  class Retry extends Error{}

  function toRow(e,language){
    const row={language,entry_id:e.id,original:e.original,lesson:e.lesson,meaning:e.meaning,meaning_language:e.meaningLanguage,
      created_at:e.createdAt,corrections:e.corrections.map(c=>({text:c.text,createdAt:c.createdAt,source:c.source}))};
    if(e.activityId!==undefined)row.activity_id=e.activityId;
    return row;
  }
  function fromRow(r){
    const e={id:r.entry_id,original:r.original,lesson:r.lesson,meaning:r.meaning,meaningLanguage:r.meaning_language,
      createdAt:r.created_at,corrections:Array.isArray(r.corrections)?r.corrections.map(c=>({text:c?.text,createdAt:c?.createdAt,source:c?.source})):r.corrections};
    if(r.activity_id!==null&&r.activity_id!==undefined)e.activityId=r.activity_id;
    return e;
  }
  // What to upload so the account holds everything the device holds. Pure.
  function plan(local,remote){
    const byIdentity=new Map(remote.map(e=>[identity(e),e])),taken=new Set(remote.map(e=>e.id));
    const inserts=[],updates=[];
    for(const e of local.entries){
      const match=byIdentity.get(identity(e));
      if(!match){
        let id=e.id,n=1;
        // Same id already used in the account by a different sentence: upload under a new id.
        // The next sync pairs them by identity, so the device keeps its own id.
        while(taken.has(id))id=e.id.slice(0,230)+'-sync-'+n++;
        taken.add(id);inserts.push({...e,id});
        continue;
      }
      const have=new Set(match.corrections.map(noteIdentity));
      const missing=e.corrections.filter(c=>!have.has(noteIdentity(c)));
      if(missing.length)updates.push({id:match.id,corrections:[...match.corrections,...missing],added:missing.length});
    }
    return {inserts,updates};
  }
  async function readAll(client,language){
    const entries=[];
    for(let from=0;;from+=PAGE){
      const {data,error}=await client.from(TABLE).select(COLUMNS).eq('language',language).order('entry_id').range(from,from+PAGE-1);
      if(error)throw new Error('Could not read the notebook in your account: '+(error.message||error.code||'unknown error'));
      entries.push(...data.map(fromRow));
      if(data.length<PAGE)break;
    }
    // Same checks as the device notebook: never merge a row the device would reject.
    return nb().parse(JSON.stringify({version:1,entries})).entries;
  }
  function check(error,what){
    if(!error)return;
    if(RETRY.has(error.code))throw new Retry(what);
    throw new Error('Could not '+what+' your account notebook: '+(error.message||error.code||'unknown error'));
  }
  async function attempt({client,storage,scope,language}){
    const remote=await readAll(client,language);
    // Write the device notebook only when the account adds something, so a sync with nothing to
    // download never creates or rewrites the device record.
    const current=nb().parse(storage.getItem(nb().key(scope,language)));
    let merged=nb().merge(current,{entries:remote}).summary,local=current;
    if(merged.added||merged.notesAdded)local=nb().commit(storage,scope,language,latest=>{
      const result=nb().merge(latest,{entries:remote});
      merged=result.summary;
      return result.summary.added||result.summary.notesAdded?result.data:latest;
    });
    const {inserts,updates}=plan(local,remote);
    for(let i=0;i<inserts.length;i+=BATCH){
      const {error}=await client.from(TABLE).insert(inserts.slice(i,i+BATCH).map(e=>toRow(e,language)));
      check(error,'add entries to');
    }
    for(const u of updates){
      const {data,error}=await client.from(TABLE).update({corrections:u.corrections}).eq('language',language).eq('entry_id',u.id).select('entry_id');
      check(error,'add notes to');
      if(!data||data.length!==1)throw new Retry('add notes to');
    }
    return {downloaded:merged.added,notesDownloaded:merged.notesAdded,uploaded:inserts.length,
      notesUploaded:updates.reduce((n,u)=>n+u.added,0),
      accountEntries:remote.length+inserts.length};
  }
  // One full sync for the signed-in account and language. Guest notebooks are never uploaded.
  async function sync({client,storage,scope,userId,language}){
    if(!client||!storage)throw new Error('Sync is not available');
    if(!userId||scope!==userId)throw new Error('Sign in to keep your notebook in your account. Guest notebooks stay on this device.');
    if(!language)throw new Error('Choose a learning language first');
    for(let n=1;;n++){
      try{return {...await attempt({client,storage,scope,language}),attempts:n};}
      catch(error){if(!(error instanceof Retry)||n>=ATTEMPTS)throw error instanceof Retry?new Error('Your account notebook kept changing during sync. Try again.'):error;}
    }
  }
  // Removes the account copy for one language only. The device notebook is not touched.
  async function removeFromAccount({client,userId,language}){
    if(!client||!userId||!language)throw new Error('Sign in first');
    const {error}=await client.from(TABLE).delete().eq('language',language);
    if(error)throw new Error('Could not remove the notebook from your account: '+(error.message||error.code||'unknown error'));
  }
  root.CatalystNotebookSync={sync,removeFromAccount,plan,toRow,fromRow,TABLE};
})(typeof window==='undefined'?globalThis:window);
