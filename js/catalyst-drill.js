/* Phase 7C "Say it naturally": phrase-fix drill over the local notebook (docs/PHASE7_WORK_JAPANESE.md).
   The notebook is only read. Progress is a separate device record per study account (or guest) and
   learning language, scheduled with the Phase 4 review rules. Records hold ids, dates and counts only:
   no phrase text and no typed answers. */
(function(root){
  'use strict';
  const Review=()=>root.CatalystReview,Notebook=()=>root.CatalystNotebook;
  const SET=10,CONCEPT='work-japanese',SKILL='production';
  const LABELS={natural:'自然な形',alternatives:'言い換え',example:'例文'};
  function key(scope,language){
    if(typeof scope!=='string'||!scope||scope==='loading'||!['my','ja','zh','mr','en'].includes(language))throw Error('Wait for the study account before saving drill progress.');
    return 'catalyst_drill_v1:'+encodeURIComponent(scope)+':'+language;
  }
  // Same envelope and validation as Phase 4 review records.
  const empty=()=>Review().empty();
  const parse=raw=>Review().parse(raw);
  // Phrase fixes with at least one correction note, in notebook order.
  const phrases=entries=>(entries||[]).filter(e=>Notebook().kind(e)==='phrase'&&e.corrections.length>0);
  // The newest note is the one shown (a revised note is added, never replaced).
  function latestNote(entry){
    return entry.corrections.reduce((best,c)=>!best||c.createdAt>=best.createdAt?c:best,null)?.text||'';
  }
  function parseNote(text){
    const result={natural:'',alternatives:[],example:'',labelled:false,text:String(text||'')};
    for(const line of result.text.split(/\r?\n/)){
      const m=line.match(/^\s*(自然な形|言い換え|例文)\s*[:：]\s*(.*?)\s*$/);
      if(!m)continue;
      result.labelled=true;
      if(m[1]==='自然な形')result.natural=m[2];
      else if(m[1]==='例文')result.example=m[2];
      else result.alternatives=m[2].split(/[\/／]/).map(s=>s.trim()).filter(Boolean);
    }
    return result;
  }
  // Ignore spaces, punctuation and full-width/half-width differences. Not a grade.
  const normalise=value=>String(value||'').normalize('NFKC').replace(/[\p{P}\p{Z}\s]/gu,'');
  function compare(typed,note){
    const answer=normalise(typed);
    if(!answer)return null;
    if(!note.natural&&!note.alternatives.length)return {result:'none'};
    if(note.natural&&normalise(note.natural)===answer)return {result:'matches',label:LABELS.natural};
    if(note.alternatives.some(a=>normalise(a)===answer))return {result:'matches',label:LABELS.alternatives};
    return {result:'differs'};
  }
  function status(entry,data,now){
    const r=data.items[entry.id];
    return !r?'unseen':r.dueAt<=now?'due':'later';
  }
  function counts(entries,data,now=Date.now()){
    const list=phrases(entries),result={total:list.length,due:0,unseen:0,later:0};
    for(const e of list)result[status(e,data,now)]++;
    return result;
  }
  // A set: due phrases (oldest due first), then unseen ones, at most SET.
  function choose(entries,data,now=Date.now(),size=SET){
    const list=phrases(entries);
    const due=list.filter(e=>status(e,data,now)==='due').sort((a,b)=>data.items[a.id].dueAt-data.items[b.id].dueAt);
    const unseen=list.filter(e=>status(e,data,now)==='unseen');
    return [...due,...unseen].slice(0,size);
  }
  // Early practice: phrases not yet due, soonest first. These marks are not recorded.
  function chooseEarly(entries,data,now=Date.now(),size=SET){
    return phrases(entries).filter(e=>status(e,data,now)==='later').sort((a,b)=>data.items[a.id].dueAt-data.items[b.id].dueAt).slice(0,size);
  }
  // Good is a correct check, Again a miss. Only ids, dates and counts are kept.
  function mark(data,entry,good,now=Date.now()){
    return Review().record(data,{id:entry.id,conceptId:CONCEPT,skill:SKILL},{correct:!!good},now);
  }
  function commit(storage,scope,language,change){
    if(root.CatalystSafety?.isLocked())throw Error('An app update is being checked. Wait a moment.');
    const storageKey=key(scope,language),before=storage.getItem(storageKey),next=change(parse(before)),raw=JSON.stringify(next);
    parse(raw);
    if(storage.getItem(storageKey)!==before)throw Error('Drill progress changed in another view. Try again.');
    storage.setItem(storageKey,raw);return next;
  }
  root.CatalystDrill={SET,LABELS,key,empty,parse,phrases,latestNote,parseNote,normalise,compare,counts,choose,chooseEarly,mark,commit};
})(typeof window==='undefined'?globalThis:window);
