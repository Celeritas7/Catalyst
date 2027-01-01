const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount}=require('./app-fixture.cjs');
// Made-up example content only; no learner notes are used in this test.
const title={mr:'申し訳ございません की 失礼いたしました?',en:'申し訳ございません or 失礼いたしました?'};
const storage={catalyst_settings:JSON.stringify({targetLanguage:'ja',anchor:'mr',meaningLanguage:'mr',showEnglish:false,comparisonLanguages:[]})};
const reviewKey='catalyst_review_v1:u1:ja',task='activity:ja-work-apology:';
const records=app=>JSON.parse(app.w.localStorage.getItem(reviewKey)||'{"items":{}}').items;
const link=(app,language='mr')=>[...app.w.document.querySelectorAll('.lesson-link')].find(el=>el.querySelector('strong')?.textContent===title[language]);
async function step(app,label){[...app.w.document.querySelectorAll('.activity-steps button')].find(el=>el.textContent.endsWith(label)).click();await app.wait(()=>app.w.document.querySelector('.activity-body h3')?.textContent.includes(label));}

test('Japanese apologies open from the politeness lesson, show worked forms and grade trouble caused versus a small slip',async()=>{
  const app=await mount({storage});
  try{
    app.w.location.hash='#politeness';await app.wait(()=>!!app.w.document.querySelector('[aria-label="Lesson mode"]')&&!!link(app));
    link(app).click();await app.wait(()=>!!app.w.document.querySelector('.activity-panel'));
    assert.ok(app.has('Draft content'));
    const reading=app.w.document.querySelector('.activity-body .activity-reading');assert.equal(reading.lang,'ja');assert.equal(reading.textContent,'ほうこくしょ が おくれてしまい もうしわけございません');
    await step(app,'Notice');const guides=[...app.w.document.querySelectorAll('.activity-form-guide')];assert.equal(guides.length,2);
    assert.equal(guides[1].querySelector('.activity-form-path').textContent,'間違える → 間違えてしまい、失礼いたしました / 失礼いたしました');
    assert.equal(guides[0].querySelector('.activity-form-path').lang,'ja');
    await step(app,'Build');app.click('Reveal one answer');await app.wait(()=>app.has('One accepted answer · revealed'));
    app.click('Check order');await app.wait(()=>app.has('✓ Accepted order'));
    assert.equal(records(app)[task+'build'].lastAnswer,'ご連絡が遅くなり、大変申し訳ございません。');
    await step(app,'Choose');
    const choose=async(index,text)=>{const row=app.w.document.querySelectorAll('.activity-choice')[index];[...row.querySelectorAll('.answer-btn')].find(el=>el.textContent===text).click();await app.wait(()=>records(app)[task+'choice:'+index]?.lastResponse===text);};
    await choose(0,'失礼いたしました');assert.equal(records(app)[task+'choice:0'].lastOutcome,'incorrect');
    await choose(0,'申し訳ございません');assert.equal(records(app)[task+'choice:0'].lastOutcome,'correct');
    await choose(1,'失礼いたしました');assert.equal(records(app)[task+'choice:1'].lastOutcome,'correct');
    await choose(2,'申し訳ございません');assert.equal(records(app)[task+'choice:2'].lastOutcome,'correct');
    await choose(3,'失礼いたしました');assert.equal(records(app)[task+'choice:3'].lastOutcome,'correct');
    assert.equal(records(app)['activity:ja-work-reported:choice:0'],undefined);
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});
