const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount}=require('./app-fixture.cjs');
const q=(app,s)=>app.w.document.querySelector(s),qa=(app,s)=>[...app.w.document.querySelectorAll(s)];
const tab=(app,text)=>qa(app,'[aria-label="Lesson mode"] button').find(b=>b.textContent.includes(text));
const span=(app,text)=>qa(app,'.wc').find(el=>el.textContent===text);
const wide=w=>{w.matchMedia=query=>({matches:query.includes('1024'),media:query,addEventListener(){},removeEventListener(){}});};

test('words and their meanings share colours, the grammar word is dark red, and a tap lights the matches',async()=>{
  const app=await mount({storage:{catalyst_settings:JSON.stringify({targetLanguage:'my',anchor:'mr',meaningLanguage:'mr',showEnglish:true,dev:true,comparisonLanguages:[]})}});
  try{
    assert.equal(span(app,'စားတယ်').className.includes('wc-g'),true,'grammar word dark red');
    assert.ok(!q(app,'.study-panel mark.gc'),'colours replace the yellow highlight');
    assert.ok(span(app,'च्वंतो'),'Devanagari line coloured');
    app.click('Think of the meaning, then tap to reveal');
    await app.wait(()=>!!span(app,'सफरचंद'));
    assert.equal(span(app,'खातो').className.includes('wc-g'),true,'Marathi grammar word');
    const apple=span(app,'ပန်းသီး'),colour=[...apple.classList].find(c=>/^wc-\d$/.test(c));
    assert.ok(span(app,'सफरचंद').classList.contains(colour),'Marathi word has the same colour');
    assert.ok(span(app,'apple').classList.contains(colour),'English word has the same colour');
    apple.click();
    await app.wait(()=>span(app,'सफरचंद').classList.contains('wc-lit'));
    assert.ok(span(app,'apple').classList.contains('wc-lit'));assert.ok(span(app,'खातो').classList.contains('wc-dim'));
    assert.equal(apple.getAttribute('aria-pressed'),'true');
    apple.click();
    await app.wait(()=>!q(app,'.wc-dim'));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('Colour words switch turns the colours off and back to the yellow highlight',async()=>{
  const app=await mount();
  try{
    const box=[...app.w.document.querySelectorAll('label')].find(l=>l.textContent==='Colour words').querySelector('input');
    assert.equal(box.checked,true);
    box.click();
    await app.wait(()=>!q(app,'.study-panel .wc'));
    assert.ok(q(app,'.study-panel mark.gc'));
    assert.equal(JSON.parse(app.w.localStorage.getItem('catalyst_settings')).colourWords,false);
    assert.ok(!q(app,'.lesson-sidebar'),'phone layout keeps no sidebar');
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('desktop shows the lesson list beside the lesson and every example beside the pattern',async()=>{
  const app=await mount({setup:wide});
  try{
    const lessons=qa(app,'.lesson-sidebar .sidebar-lesson');
    assert.equal(lessons.length,24);
    assert.equal(lessons.filter(b=>b.getAttribute('aria-current')==='page').length,1);
    assert.ok(q(app,'.lesson-headrow .lesson-options [aria-label="My learning state"]'),'options in the title row');
    const cards=qa(app,'.lesson-examples-col .example-card');
    assert.ok(cards.length>1,'all examples shown');
    assert.ok(q(app,'.lesson-pattern-col .pattern-box'));
    assert.ok(!app.has('Next example →'));
    cards[0].querySelector('.reveal-btn').click();
    await app.wait(()=>cards[0].textContent.includes('सफरचंद'));
    assert.ok(!cards[1].querySelector('[lang="mr"]'),'each example reveals on its own');
    await app.lessonMode('Burmese sentences');
    await app.wait(()=>!!q(app,'.bank-grid'));
    assert.equal(qa(app,'.bank-grid .example-card').length,3);
    lessons[1].click();
    await app.wait(()=>qa(app,'.sidebar-lesson')[1].getAttribute('aria-current')==='page');
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});
