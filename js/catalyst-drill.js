/* Phase 7C "Say it naturally" (phrase fixes) and 7D "Rewrite a work message" (messages) over the local
   notebook (docs/PHASE7_WORK_JAPANESE.md). The notebook is only read. Progress is a separate device record
   per study account (or guest) and learning language, scheduled with the Phase 4 review rules; it holds
   ids, dates and counts only. 7D also keeps the learner's latest rewrite of each message in its own
   device record (catalyst_rewrite_v1), never in the notebook. 7E links the natural forms to existing
   grammar lessons through a fixed pattern list; that part only reads and saves nothing. */
(function(root){
  'use strict';
  const Review=()=>root.CatalystReview,Notebook=()=>root.CatalystNotebook;
  const SET=10,MESSAGE_SET=5,REWRITE_MAX=5000,CONCEPT='work-japanese',SKILL='production';
  const LABELS={natural:'自然な形',alternatives:'言い換え',example:'例文'};
  function scoped(prefix,scope,language){
    if(typeof scope!=='string'||!scope||scope==='loading'||!['my','ja','zh','mr','en'].includes(language))throw Error('Wait for the study account before saving drill progress.');
    return prefix+encodeURIComponent(scope)+':'+language;
  }
  const key=(scope,language)=>scoped('catalyst_drill_v1:',scope,language);
  const rewriteKey=(scope,language)=>scoped('catalyst_rewrite_v1:',scope,language);
  // Same envelope and validation as Phase 4 review records.
  const empty=()=>Review().empty();
  const parse=raw=>Review().parse(raw);
  // Phrase fixes with at least one correction note, in notebook order.
  const ofKind=kind=>entries=>(entries||[]).filter(e=>Notebook().kind(e)===kind&&e.corrections.length>0);
  const phrases=ofKind('phrase');
  // Whole messages with at least one note (the note is the natural rewrite, without labels).
  const messages=ofKind('message');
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
  function countList(list,data,now){
    const result={total:list.length,due:0,unseen:0,later:0};
    for(const e of list)result[status(e,data,now)]++;
    return result;
  }
  // A set: due items (oldest due first), then unseen ones, at most size.
  function chooseList(list,data,now,size){
    const due=list.filter(e=>status(e,data,now)==='due').sort((a,b)=>data.items[a.id].dueAt-data.items[b.id].dueAt);
    const unseen=list.filter(e=>status(e,data,now)==='unseen');
    return [...due,...unseen].slice(0,size);
  }
  // Early practice: items not yet due, soonest first. These marks are not recorded.
  const earlyList=(list,data,now,size)=>list.filter(e=>status(e,data,now)==='later').sort((a,b)=>data.items[a.id].dueAt-data.items[b.id].dueAt).slice(0,size);
  const counts=(entries,data,now=Date.now())=>countList(phrases(entries),data,now);
  const choose=(entries,data,now=Date.now(),size=SET)=>chooseList(phrases(entries),data,now,size);
  const chooseEarly=(entries,data,now=Date.now(),size=SET)=>earlyList(phrases(entries),data,now,size);
  const messageCounts=(entries,data,now=Date.now())=>countList(messages(entries),data,now);
  const chooseMessages=(entries,data,now=Date.now(),size=MESSAGE_SET)=>chooseList(messages(entries),data,now,size);
  const chooseMessagesEarly=(entries,data,now=Date.now(),size=MESSAGE_SET)=>earlyList(messages(entries),data,now,size);
  // 7D: phrase fixes whose 自然な形 appears in a message's natural version, in order of appearance.
  // inYours says whether the learner's rewrite also contains it (same normalising as compare).
  function phrasesIn(naturalText,entries,rewrite){
    const target=normalise(naturalText),yours=normalise(rewrite),seen=new Set(),found=[];
    for(const e of phrases(entries)){
      const natural=parseNote(latestNote(e)).natural,needle=normalise(natural);
      if(needle.length<2||seen.has(needle))continue;
      const at=target.indexOf(needle);if(at<0)continue;
      seen.add(needle);found.push({id:e.id,natural,at,inYours:!!yours&&yours.includes(needle)});
    }
    return found.sort((a,b)=>a.at-b.at).map(({at,...rest})=>rest);
  }
  // Splits text into [{text,marked}] so each phrase found (compared as in normalise) can be highlighted.
  function highlight(text,needles){
    const chars=[...String(text||'')],map=[],marked=chars.map(()=>false);let flat='';
    chars.forEach((ch,i)=>{const n=normalise(ch);flat+=n;for(let k=0;k<n.length;k++)map.push(i);});
    for(const needle of needles||[]){
      const k=normalise(needle);if(k.length<2)continue;
      for(let at=flat.indexOf(k);at>=0;at=flat.indexOf(k,at+k.length))for(let j=map[at];j<=map[at+k.length-1];j++)marked[j]=true;
    }
    const parts=[];
    chars.forEach((ch,i)=>{const last=parts[parts.length-1];if(last&&last.marked===marked[i])last.text+=ch;else parts.push({text:ch,marked:marked[i]});});
    return parts;
  }
  // 7E: general grammar patterns (no personal data) for existing lessons. Short or ambiguous forms such as
  // から, か and particles are left out so they don't flood every lesson.
  const GRAMMAR_PATTERNS={
    politeness:['でしょうか','ございます','いたします'],
    because:['ので','ですから'],
    negation:['ません','ないで','なかった'],
    yes_no_ka:['ですか','ますか'],
    past:['ました','でした'],
    progressive:['ています','ております'],
    want_tai:['たいです','たいと'],
    ability:['できます','できる'],
    experience:['たことがあ'],
    future:['予定です','つもり'],
    from_until:['まで'],
    tag_ne:['ですね','ますね']
  };
  // The text matched is the natural form: the 自然な形 line of a phrase fix (the whole note when it has
  // no labels) or the natural version of a message. What the learner originally wrote is not matched.
  function naturalText(entry){
    const text=latestNote(entry);
    return Notebook().kind(entry)==='phrase'?(parseNote(text).natural||text):text;
  }
  // A short piece of a long text around the first highlighted pattern, with … where it was cut.
  function snippet(text,needles,before=20,after=30){
    const chars=[...String(text||'')];
    if(chars.length<=before+after+10)return chars.join('');
    let at=0,start=-1,end=-1;
    for(const part of highlight(text,needles)){const n=[...part.text].length;if(part.marked&&start<0){start=at;end=at+n;}at+=n;}
    if(start<0){start=0;end=0;}
    const from=Math.max(0,start-before),to=Math.min(chars.length,end+after);
    return (from>0?'…':'')+chars.slice(from,to).join('')+(to<chars.length?'…':'');
  }
  // Work corrections (phrase fixes and messages) whose natural form contains one of a lesson's patterns.
  function grammarLinks(entries,conceptId){
    const patterns=GRAMMAR_PATTERNS[conceptId]||[],counts=new Map(patterns.map(p=>[p,0])),items=[];
    if(!patterns.length)return {total:0,patterns:[],items:[]};
    for(const e of (entries||[]).filter(x=>['phrase','message'].includes(Notebook().kind(x))&&x.corrections.length>0)){
      const text=naturalText(e),flat=normalise(text),found=patterns.filter(p=>flat.includes(normalise(p)));
      if(!found.length)continue;
      found.forEach(p=>counts.set(p,counts.get(p)+1));
      const kind=Notebook().kind(e);
      const shown=kind==='message'?snippet(text,found):text;
      items.push({id:e.id,kind,text:shown,shortened:shown!==text,original:e.original,patterns:found});
    }
    return {total:items.length,patterns:patterns.filter(p=>counts.get(p)>0).map(p=>({pattern:p,count:counts.get(p)})),items};
  }
  // Good is a correct check, Again a miss. Only ids, dates and counts are kept.
  function mark(data,entry,good,now=Date.now()){
    return Review().record(data,{id:entry.id,conceptId:CONCEPT,skill:SKILL},{correct:!!good},now);
  }
  function save(storageKey,read,storage,change){
    if(root.CatalystSafety?.isLocked())throw Error('An app update is being checked. Wait a moment.');
    const before=storage.getItem(storageKey),next=change(read(before)),raw=JSON.stringify(next);
    read(raw);
    if(storage.getItem(storageKey)!==before)throw Error('Drill progress changed in another view. Try again.');
    storage.setItem(storageKey,raw);return next;
  }
  const commit=(storage,scope,language,change)=>save(key(scope,language),parse,storage,change);
  // 7D latest rewrites: { version: 1, items: { <entry id>: { text, savedAt } } }. Only the latest is kept.
  const emptyRewrites=()=>({version:1,items:{}});
  function parseRewrites(raw){
    if(!raw)return emptyRewrites();
    const data=JSON.parse(raw);
    if(!data||typeof data!=='object'||Array.isArray(data)||data.version!==1||Object.keys(data).some(k=>!['version','items'].includes(k))||!data.items||typeof data.items!=='object'||Array.isArray(data.items))throw Error('Unsupported or damaged rewrite data');
    for(const [id,r] of Object.entries(data.items)){
      if(!id||id.length>200||!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).some(k=>!['text','savedAt'].includes(k)))throw Error('Damaged rewrite');
      if(typeof r.text!=='string'||!r.text.trim()||r.text.length>REWRITE_MAX||!Number.isFinite(r.savedAt)||r.savedAt<0)throw Error('Damaged rewrite');
    }
    return data;
  }
  // A blank rewrite keeps the previous one.
  function keepRewrite(data,entry,text,now=Date.now()){
    const value=String(text||'').trim();
    if(!value)return data;
    if(value.length>REWRITE_MAX)throw Error('Rewrites can be up to 5,000 characters.');
    return {version:1,items:{...data.items,[entry.id]:{text:value,savedAt:now}}};
  }
  const commitRewrite=(storage,scope,language,change)=>save(rewriteKey(scope,language),parseRewrites,storage,change);
  root.CatalystDrill={SET,MESSAGE_SET,REWRITE_MAX,LABELS,key,rewriteKey,empty,parse,phrases,messages,latestNote,parseNote,normalise,compare,counts,choose,chooseEarly,messageCounts,chooseMessages,chooseMessagesEarly,phrasesIn,highlight,GRAMMAR_PATTERNS,naturalText,snippet,grammarLinks,mark,commit,emptyRewrites,parseRewrites,keepRewrite,commitRewrite};
})(typeof window==='undefined'?globalThis:window);
