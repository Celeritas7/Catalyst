// Redesign R2 speaking session: sentence choice and ratings (made-up data only).
const {test}=require('node:test'),assert=require('node:assert/strict');
require('../js/catalyst-review.js');require('../js/catalyst-speak.js');
const Speak=globalThis.CatalystSpeak,Review=globalThis.CatalystReview,DAY=Review.DAY;
const concepts=[
  {id:'c1',title:'First',entries:{my:{form:'S O V',ex:[{t:'lesson one',e:'Lesson one'}]},zh:{form:'S V O',ex:[{t:'甲',e:'A'},{t:'乙',e:'B'}]}}},
  {id:'c2',title:'Second',entries:{my:{form:'',ex:[]},zh:{form:'',ex:[{t:'丙',e:'C'}]}}},
];
const bank={my:{concepts:{c1:[{id:'bank:my:c1:1',t:'one',e:'One',mr:'एक',h:['one']},{id:'bank:my:c1:2',t:'two',e:'Two',mr:'दोन'}],c2:[{id:'bank:my:c2:1',t:'three',e:'Three',mr:'तीन'}]}}};

test('bank sentences come first; languages without a bank use lesson examples',()=>{
  const my=Speak.pool('my',concepts,bank);
  assert.deepEqual(my.map(x=>x.id),['speak:bank:my:c1:1','speak:bank:my:c1:2','speak:bank:my:c2:1']);
  assert.equal(my[0].conceptId,'c1');assert.equal(my[0].form,'S O V');assert.equal(my[0].mr,'एक');
  const zh=Speak.pool('zh',concepts,bank);
  assert.deepEqual(zh.map(x=>x.id),['speak:lesson:zh:c1:1','speak:lesson:zh:c1:2','speak:lesson:zh:c2:1']);
});

test('a set takes due sentences first, then new ones, then the soonest upcoming',()=>{
  const items=Speak.pool('my',concepts,bank),now=10*DAY;
  let data=Review.empty();
  data=Speak.rate(data,items[2],'again',now-2*DAY);   // due now
  data=Speak.rate(data,items[0],'good',now);          // later
  assert.deepEqual(Speak.choose(items,data,now,5).map(x=>x.id),[items[2].id,items[1].id,items[0].id]);
  assert.deepEqual(Speak.counts(items,data,now),{total:3,due:1,unseen:1,later:1});
});

test('Again is a miss, Almost comes back without a miss, Got it grows the gap',()=>{
  const [a,b,c]=Speak.pool('my',concepts,bank),now=5*DAY;
  let data=Review.empty();
  data=Speak.rate(data,a,'again',now);data=Speak.rate(data,b,'almost',now);data=Speak.rate(data,c,'good',now);
  assert.equal(data.items[a.id].mistake,true);assert.equal(data.items[a.id].dueAt,now+DAY);
  assert.equal(data.items[b.id].mistake,false);assert.equal(data.items[b.id].dueAt,now+DAY);assert.equal(data.items[b.id].lastOutcome,'revealed');
  assert.equal(data.items[c.id].streak,1);assert.equal(data.items[c.id].skill,'production');
  const later=Speak.rate(data,c,'good',now+DAY);assert.equal(later.items[c.id].streak,2);assert.equal(later.items[c.id].dueAt,now+4*DAY);
  assert.equal(Speak.rate(data,{id:'other',conceptId:'c1'},'good',now),data,'only speak: ids');
  assert.equal(Speak.rate(data,a,'maybe',now),data,'unknown rating ignored');
  Review.parse(JSON.stringify(data));
});

test('Everyday talk lines come in topic order with topic ids as concepts',()=>{
  const withTalk={my:{...bank.my,topics:[{id:'greet',title:'Greetings',lines:[{id:'talk:my:greet:1',t:'hi',e:'Hello.',mr:'नमस्कार.'},{id:'talk:my:greet:2',t:'bye',e:'Bye.',mr:'निरोप.'}]},{id:'shop',title:'Shopping',lines:[{id:'talk:my:shop:1',t:'how much',e:'How much?',mr:'किती?'}]}]}};
  const items=Speak.talkPool('my',withTalk);
  assert.deepEqual(items.map(x=>x.id),['speak:talk:my:greet:1','speak:talk:my:greet:2','speak:talk:my:shop:1']);
  assert.equal(items[0].conceptId,'talk:greet');assert.equal(items[0].title,'Greetings');assert.equal(items[0].talk,true);
  assert.equal(Speak.hasTalk('my',withTalk),true);assert.equal(Speak.hasTalk('zh',withTalk),false);assert.equal(Speak.hasTalk('my',bank),false);
  const data=Speak.rate(Review.empty(),items[0],'again',5*DAY);
  assert.equal(data.items[items[0].id].conceptId,'talk:greet');Review.parse(JSON.stringify(data));
});

test('a talk line that answers another carries that line as "they"',()=>{
  const b={my:{topics:[{id:'greet',title:'Greetings',lines:[{id:'talk:my:greet:1',t:'how are you',e:'How are you?',mr:'कसे आहात?'},{id:'talk:my:greet:2',t:'fine',e:'Fine.',mr:'बरा.',re:'talk:my:greet:1'},{id:'talk:my:greet:3',t:'odd',e:'Odd.',mr:'x',re:'talk:my:other:9'}]}]}};
  const [a,r,odd]=Speak.talkPool('my',b);
  assert.equal(a.they,null);assert.deepEqual(r.they,{t:'how are you',r:undefined,dev:undefined,e:'How are you?',mr:'कसे आहात?'});
  assert.equal(odd.they,null,'unknown line ignored');
});
