const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount}=require('./app-fixture.cjs');
const norm=t=>t.normalize('NFC').trim().split(/\s+/).filter(Boolean).join(' ');
const hash=t=>{let h=0x811c9dc5;for(const b of Buffer.from(norm(t),'utf8')){h^=b;h=Math.imul(h,0x01000193)>>>0;}return h.toString(16).padStart(8,'0');};

test('Me page lists the Burmese sentences that have no stored recording',async()=>{
  let recorded='';
  const app=await mount({setup:w=>{
    const first=w.CatalystBank.my.concepts.verb_final[0].t;recorded=norm(first);
    const base=w.fetch;w.fetch=async(url,options)=>String(url).endsWith('/my/clips.json')?new Response(JSON.stringify({m:[],f:[hash(first)]}),{status:200,headers:{'Content-Type':'application/json'}}):base(url,options);
  }});
  try{
    app.click('Me');await app.wait(()=>app.has('Burmese sentences with a recording'));
    const card=app.w.document.querySelector('.audio-coverage');
    const [have,total]=card.querySelector('.me-value').textContent.split(' / ').map(Number);
    assert.equal(have,1);assert.ok(total>have);
    const gaps=card.querySelector('.audio-gaps');assert.ok(gaps&&!gaps.open,'list folded');
    assert.match(gaps.querySelector('summary').textContent,new RegExp(`Show ${total-1} without a recording`));
    const listed=[...gaps.querySelectorAll('li span')].map(s=>s.textContent);
    assert.equal(listed.length,total-1);assert.ok(!listed.includes(recorded),'recorded sentence not listed');
    assert.ok(gaps.querySelector('li small').textContent.length>0);
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('Me page says when the recording list cannot be read',async()=>{
  const app=await mount();
  try{
    app.click('Me');await app.wait(()=>app.has('The list of recordings could not be read'));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});
