const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount}=require('./app-fixture.cjs');
// Made-up example content only; no learner notes are used in this test.
const title={mr:'〜ていただけますか की 〜いただけますと幸いです?',en:'〜ていただけますか or 〜いただけますと幸いです?'};
const storage={catalyst_settings:JSON.stringify({targetLanguage:'ja',anchor:'mr',meaningLanguage:'mr',showEnglish:false,comparisonLanguages:[]})};
const reviewKey='catalyst_review_v1:u1:ja',task='activity:ja-work-requests:';
const records=app=>JSON.parse(app.w.localStorage.getItem(reviewKey)||'{"items":{}}').items;
const link=(app,language='mr')=>[...app.w.document.querySelectorAll('.lesson-link')].find(el=>el.querySelector('strong')?.textContent===title[language]);
async function step(app,label){[...app.w.document.querySelectorAll('.activity-steps button')].find(el=>el.textContent.endsWith(label)).click();await app.wait(()=>app.w.document.querySelector('.activity-body h3')?.textContent.includes(label));}

test('Japanese work requests open from the politeness lesson, show worked forms and grade the four request situations',async()=>{
  const app=await mount({storage});
  try{
    app.w.location.hash='#politeness';await app.wait(()=>!!app.w.document.querySelector('[aria-label="Lesson mode"]')&&!!link(app));
    link(app).click();await app.wait(()=>!!app.w.document.querySelector('.activity-panel'));
    assert.ok(app.has('Draft content'));
    const reading=app.w.document.querySelector('.activity-body .activity-reading');assert.equal(reading.lang,'ja');assert.equal(reading.textContent,'おそれいりますが しりょう を きんようび までに おくって いただけますか');
    await step(app,'Notice');const guides=[...app.w.document.querySelectorAll('.activity-form-guide')];assert.equal(guides.length,3);
    assert.equal(guides[0].querySelector('.activity-form-path').textContent,'送る → 送って → 送っていただけますか');
    assert.equal(guides[2].querySelector('.activity-form-path').lang,'ja');
    await step(app,'Build');app.click('Reveal one answer');await app.wait(()=>app.has('One accepted answer · revealed'));
    app.click('Check order');await app.wait(()=>app.has('✓ Accepted order'));
    assert.equal(records(app)[task+'build'].lastAnswer,'恐れ入りますが、資料を金曜日までに送っていただけますか。');
    await step(app,'Choose');
    const choose=async(index,text)=>{const row=app.w.document.querySelectorAll('.activity-choice')[index];[...row.querySelectorAll('.answer-btn')].find(el=>el.textContent===text).click();await app.wait(()=>records(app)[task+'choice:'+index]?.lastResponse===text);};
    await choose(0,'いただけますと幸いです');assert.equal(records(app)[task+'choice:0'].lastOutcome,'incorrect');
    await choose(0,'いただけますか');assert.equal(records(app)[task+'choice:0'].lastOutcome,'correct');
    await choose(1,'いただけますと幸いです');assert.equal(records(app)[task+'choice:1'].lastOutcome,'correct');
    await choose(2,'いただけますか');assert.equal(records(app)[task+'choice:2'].lastOutcome,'correct');
    await choose(3,'いただけますと幸いです');assert.equal(records(app)[task+'choice:3'].lastOutcome,'correct');
    assert.equal(records(app)['activity:ja-hearing-possibility:choice:0'],undefined);
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});
