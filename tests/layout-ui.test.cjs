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

test('Lessons tab lists lessons first and the language chip opens a short list',async()=>{
  const app=await mount();
  try{
    qa(app,'nav[aria-label="Main navigation"] button').find(b=>b.textContent.includes('Lessons')).click();
    await app.wait(()=>app.has('Tap any lesson to open it.'));
    const first=qa(app,'.course-card .lesson-link')[0],coverage=q(app,'[aria-labelledby="coverage-title"]');
    assert.ok(first.compareDocumentPosition(coverage)&app.w.Node.DOCUMENT_POSITION_FOLLOWING,'lessons before coverage');
    assert.match(first.textContent,/Lesson 1/);assert.match(first.textContent,/Open ›/);
    const chip=q(app,'.lang-chip');assert.match(chip.textContent,/Burmese/);assert.ok(!q(app,'.lang-menu'));
    chip.click();await app.wait(()=>!!q(app,'.lang-menu'));
    const options=qa(app,'.lang-menu [role="option"]');assert.equal(options.length,3);
    options.find(o=>o.textContent.includes('Japanese')).click();
    await app.wait(()=>JSON.parse(app.w.localStorage.getItem('catalyst_settings')).targetLanguage==='ja');
    await app.wait(()=>q(app,'.lang-chip')?.textContent.includes('Japanese')&&!q(app,'.lang-menu'));
    q(app,'.header-language').click();await app.wait(()=>!!q(app,'[aria-label="Close settings"]'));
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
