const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount}=require('./app-fixture.cjs');
const q=(app,s)=>app.w.document.querySelector(s),qa=(app,s)=>[...app.w.document.querySelectorAll(s)];
const tab=(app,text)=>qa(app,'[aria-label="Lesson mode"] button, [aria-label="Speak mode"] button').find(b=>b.textContent.includes(text));

test('lesson shows the pattern first; Burmese sentences, your words and the quiz sit under Speak',async()=>{
  const app=await mount();
  try{
    assert.deepEqual(qa(app,'[aria-label="Lesson mode"] button').map(b=>b.textContent),['Learn','Speak','Compare']);
    const teaser=q(app,'.bank-teaser');assert.ok(teaser,'pointer card in Learn');
    assert.ok(q(app,'.pattern-box').compareDocumentPosition(teaser)&app.w.Node.DOCUMENT_POSITION_FOLLOWING,'pattern before pointer card');
    assert.ok(!q(app,'[aria-label="More Burmese sentences"]'),'sentences not in Learn');
    teaser.click();await app.wait(()=>!!q(app,'[aria-label="More Burmese sentences"]'));
    assert.ok(app.has('Sentence 1 of 3'));assert.equal(tab(app,'Burmese sentences (3)').getAttribute('aria-current'),'page');
    assert.equal(tab(app,'Speak').getAttribute('aria-current'),'page');
    assert.deepEqual(qa(app,'[aria-label="Speak mode"] button').map(b=>b.textContent),['Burmese sentences (3)','Your words','Quiz']);
    assert.ok(q(app,'[aria-label="Previous lesson"]').disabled,'first lesson has no previous');
    q(app,'[aria-label="Next lesson"]').click();await app.wait(()=>app.has('Lesson 2 of 24'));
    assert.match(q(app,'.speak-sticky').textContent,/Speak this pattern · 3 sentences/);
    q(app,'.speak-sticky button').click();await app.wait(()=>app.has('Say this in Burmese, out loud'));
    assert.ok(app.has('1 / 3'),'a lesson session uses only that lesson\'s sentences');
    app.click('✕');await app.wait(()=>app.has('Lesson 2 of 24'));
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
    assert.match(first.textContent,/Lesson 1 · In progress/);
    assert.deepEqual(qa(app,'[aria-label="Show lessons"] button').map(b=>b.textContent),['All 24','Not started','Tricky matches']);
    qa(app,'.lessons-group .lesson-link')[0].click();await app.wait(()=>app.has('Lesson 1 of 24'));app.click('Lessons');await app.wait(()=>app.has('Tap any lesson to open it.'));
    qa(app,'[aria-label="Show lessons"] button')[1].click();await app.wait(()=>!qa(app,'.lessons-group .lesson-link').some(b=>b.textContent.includes('Verb at the end')));
    assert.ok(qa(app,'.lessons-group .lesson-link').length>0,'other lessons still listed');qa(app,'[aria-label="Show lessons"] button')[0].click();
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
    qa(app,'[aria-label="Text size"] [role="radio"]').find(b=>b.textContent==='Large').click();
    await app.wait(()=>app.w.document.documentElement.dataset.text==='large');
    assert.equal(JSON.parse(app.w.localStorage.getItem('catalyst_settings')).textSize,'large');
    app.select('Meaning language','en');await app.wait(()=>JSON.parse(app.w.localStorage.getItem('catalyst_settings')).meaningLanguage==='en');
    assert.ok(!app.has('Also show English meanings'),'no English switch when meanings are English');
    const ja=qa(app,'[aria-label="Also compare with"] button').find(b=>b.textContent==='Japanese');ja.click();
    await app.wait(()=>JSON.parse(app.w.localStorage.getItem('catalyst_settings')).comparisonLanguages.includes('ja'));
    app.click('More settings');await app.wait(()=>!!q(app,'[aria-label="Close settings"]'));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('the sentences tab follows the language being learned',async()=>{
  const app=await mount({storage:{catalyst_settings:JSON.stringify({targetLanguage:'ja',anchor:'mr',meaningLanguage:'mr',showEnglish:false,comparisonLanguages:[]})}});
  try{
    assert.match(q(app,'.bank-teaser').textContent,/3 more Japanese sentences/);
    await app.lessonMode('Japanese sentences (3)');
    assert.ok(!tab(app,'Burmese sentences'),'no Burmese tab while learning Japanese');
    await app.wait(()=>!!q(app,'[aria-label="More Japanese sentences"]'));
    assert.ok(app.has('私は魚を食べます。'),'first Japanese sentence');assert.ok(app.has('Sentence 1 of 3'));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('Notebook opens on saved sentences; the writing form is folded until used',async()=>{
  const app=await mount();
  try{
    app.click('Notebook');await app.wait(()=>app.has('My sentence notebook'));
    const add=q(app,'.notebook-add');assert.ok(add&&!add.open,'form folded');
    assert.ok(add.compareDocumentPosition(q(app,'.notebook-saved'))&app.w.Node.DOCUMENT_POSITION_FOLLOWING,'saved list after the add button');
    assert.ok(q(app,'.notebook-saved').compareDocumentPosition(q(app,'.notebook-backup'))&app.w.Node.DOCUMENT_POSITION_FOLLOWING,'backup last');
    assert.match(q(app,'.notebook-backup').textContent,/Export notebook/);
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('Quick questions: display options are folded and question types are one compact list',async()=>{
  const app=await mount();
  try{
    app.w.location.hash='practice';await app.wait(()=>app.has('Five quick questions'));
    const display=q(app,'.quiz-display');assert.ok(display&&!display.open,'display options folded');
    assert.match(display.textContent,/Show English/);
    const types=qa(app,'[aria-label="Question type"] .mode-card');assert.ok(types.length>=3);
    assert.equal(types.filter(b=>b.getAttribute('aria-pressed')==='true').length,1,'one type selected');
    assert.ok(q(app,'.quiz-start button').textContent.startsWith('Start'));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});
