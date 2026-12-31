const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount}=require('./app-fixture.cjs');
const q=(app,s)=>app.w.document.querySelector(s),qa=(app,s)=>[...app.w.document.querySelectorAll(s)];
const tab=(app,text)=>qa(app,'[aria-label="Lesson mode"] button').find(b=>b.textContent.includes(text));

test('lesson shows the pattern first and gives the Burmese sentences their own tab',async()=>{
  const app=await mount();
  try{
    assert.ok(tab(app,'Burmese sentences (3)'),'Burmese sentences tab');
    const teaser=q(app,'.bank-teaser');assert.ok(teaser,'pointer card in Learn');
    assert.ok(q(app,'.pattern-box').compareDocumentPosition(teaser)&app.w.Node.DOCUMENT_POSITION_FOLLOWING,'pattern before pointer card');
    assert.ok(!q(app,'[aria-label="More Burmese sentences"]'),'sentences not in Learn');
    teaser.click();await app.wait(()=>!!q(app,'[aria-label="More Burmese sentences"]'));
    assert.ok(app.has('Sentence 1 of 3'));assert.equal(tab(app,'Burmese sentences').getAttribute('aria-current'),'page');
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('Lessons tab lists lessons first and one tap switches the learning language',async()=>{
  const app=await mount();
  try{
    qa(app,'nav[aria-label="Main navigation"] button').find(b=>b.textContent.includes('Lessons')).click();
    await app.wait(()=>app.has('Tap any lesson to open it.'));
    const first=qa(app,'.course-card .lesson-link')[0],coverage=q(app,'[aria-labelledby="coverage-title"]');
    assert.ok(first.compareDocumentPosition(coverage)&app.w.Node.DOCUMENT_POSITION_FOLLOWING,'lessons before coverage');
    assert.match(first.textContent,/Lesson 1/);assert.match(first.textContent,/Open ›/);
    const tabs=qa(app,'.lang-tabs .lang-tab');assert.equal(tabs.length,3);
    assert.equal(tabs.find(t=>t.textContent.includes('Burmese')).getAttribute('aria-pressed'),'true');
    tabs.find(t=>t.textContent.includes('Japanese')).click();
    await app.wait(()=>JSON.parse(app.w.localStorage.getItem('catalyst_settings')).targetLanguage==='ja');
    await app.wait(()=>q(app,'.lang-tab.lang-ja')?.getAttribute('aria-pressed')==='true');
    assert.ok(app.has('24 grammar lessons in Japanese')||app.has('grammar lessons in Japanese'));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('Home starts practice in one tap and Me holds theme and Study offline',async()=>{
  const app=await mount();
  try{
    app.click('Practise');await app.wait(()=>!!q(app,'.start-card'));
    assert.match(q(app,'.start-card').textContent,/Say 5 Burmese sentences out loud/);
    assert.ok(!q(app,'.offline-launch'),'Study offline is not in the header');
    app.click('Me');await app.wait(()=>app.buttons('Study offline').length===1);
    const dark=qa(app,'[aria-label="Theme"] [role="radio"]').find(b=>b.textContent==='Dark');dark.click();
    await app.wait(()=>JSON.parse(app.w.localStorage.getItem('catalyst_settings')).theme==='dark');
    await app.wait(()=>app.w.document.documentElement.dataset.theme==='dark');
    qa(app,'[aria-label="Theme"] [role="radio"]').find(b=>b.textContent==='Auto').click();
    await app.wait(()=>!app.w.document.documentElement.dataset.theme);
    app.click('Languages and display');await app.wait(()=>!!q(app,'[aria-label="Close settings"]'));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('the sentences tab follows the language being learned',async()=>{
  const app=await mount({storage:{catalyst_settings:JSON.stringify({targetLanguage:'ja',anchor:'mr',meaningLanguage:'mr',showEnglish:false,comparisonLanguages:[]})}});
  try{
    assert.ok(tab(app,'Japanese sentences (3)'),'Japanese sentences tab');
    assert.ok(!tab(app,'Burmese sentences'),'no Burmese tab while learning Japanese');
    assert.match(q(app,'.bank-teaser').textContent,/3 more Japanese sentences/);
    tab(app,'Japanese sentences').click();await app.wait(()=>!!q(app,'[aria-label="More Japanese sentences"]'));
    assert.ok(app.has('私は魚を食べます。'),'first Japanese sentence');assert.ok(app.has('Sentence 1 of 3'));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});
