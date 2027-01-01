/* Redesign R2 "Speak": say a sentence out loud from its meaning, check it, rate yourself.
   Sentences come from the bundled sentence bank (Burmese, Japanese) or, where a language has no bank,
   from the lesson examples. Ratings are kept in the existing drill device record (catalyst_drill_v1,
   already part of recovery files) under ids that start with "speak:", scheduled with the Phase 4
   review rules. Nothing is sent anywhere and the notebook is not read or changed.
   "Everyday talk" uses the bank's conversation topics instead of lessons (talkPool); its ratings use
   the same record, under "speak:talk:" ids, with the topic as the concept. */
(function(root){
  'use strict';
  const Review=()=>root.CatalystReview;
  const SET=5,PREFIX='speak:',SKILL='production';
  const RATINGS={again:false,almost:null,good:true};
  // Every sentence for a language, in lesson order. Bank sentences first in each lesson.
  function pool(language,concepts,bank){
    const items=[];
    for(const concept of concepts||[]){
      const fromBank=bank?.[language]?.concepts?.[concept.id]||[];
      const list=fromBank.length?fromBank.map(x=>({key:x.id,t:x.t,r:x.r,h:x.h,dev:x.dev,e:x.e,mr:x.mr})):(concept.entries?.[language]?.ex||[]).map((x,i)=>({key:`lesson:${language}:${concept.id}:${i+1}`,t:x.t,r:x.r,h:x.h,dev:x.dev,e:x.e}));
      for(const x of list)if(x.t&&(x.e||x.mr))items.push({...x,id:PREFIX+x.key,conceptId:concept.id,title:concept.title,form:concept.entries?.[language]?.form||''});
    }
    return items;
  }
  // Everyday conversation lines for a language, in topic order (bank[language].topics).
  // A line that answers another (re) carries that line as "they": the session shows and plays it first.
  function talkPool(language,bank){
    const items=[];
    for(const topic of bank?.[language]?.topics||[]){
      const byId=new Map((topic.lines||[]).map(x=>[x.id,x]));
      for(const x of topic.lines||[]){
        if(!x.t||!(x.e||x.mr))continue;
        const other=x.re&&byId.get(x.re),they=other?.t?{t:other.t,r:other.r,dev:other.dev,e:other.e,mr:other.mr}:null;
        items.push({key:x.id,t:x.t,r:x.r,h:[],dev:x.dev,e:x.e,mr:x.mr,id:PREFIX+x.id,conceptId:'talk:'+topic.id,title:topic.title,form:'',talk:true,they});
      }
    }
    return items;
  }
  const hasTalk=(language,bank)=>talkPool(language,bank).length>0;
  const status=(item,data,now)=>{const r=data.items[item.id];return !r?'unseen':r.dueAt<=now?'due':'later';};
  // Due sentences (oldest first), then new ones in lesson order, then the soonest upcoming ones.
  function choose(items,data,now=Date.now(),size=SET){
    const by=s=>items.filter(x=>status(x,data,now)===s);
    const due=by('due').sort((a,b)=>data.items[a.id].dueAt-data.items[b.id].dueAt);
    const later=by('later').sort((a,b)=>data.items[a.id].dueAt-data.items[b.id].dueAt);
    return [...due,...by('unseen'),...later].slice(0,size);
  }
  function counts(items,data,now=Date.now()){
    const result={total:items.length,due:0,unseen:0,later:0};
    for(const x of items)result[status(x,data,now)]++;
    return result;
  }
  // Again: back tomorrow and counted as a miss. Almost: back tomorrow, no change to the gap.
  // Got it: the gap grows 1 → 3 → 7 → 14 → 30 days.
  function rate(data,item,rating,now=Date.now()){
    if(!(rating in RATINGS)||!item?.id?.startsWith(PREFIX))return data;
    return Review().record(data,{id:item.id,conceptId:item.conceptId,skill:SKILL,answer:item.t},{correct:RATINGS[rating]},now);
  }
  root.CatalystSpeak={SET,PREFIX,RATINGS,pool,talkPool,hasTalk,choose,counts,rate};
})(typeof window==='undefined'?globalThis:window);
