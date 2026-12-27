const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount}=require('./app-fixture.cjs');
// Made-up example content only; no learner notes are used in this test.
const title={mr:'見える की 見られる?',en:'見える or 見られる?'};
const storage={catalyst_settings:JSON.stringify({targetLanguage:'ja',anchor:'mr',meaningLanguage:'mr',showEnglish:false,comparisonLanguages:[]})};
const reviewKey='catalyst_review_v1:u1:ja',task='activity:ja-seeing-possibility:';
const records=app=>JSON.parse(app.w.localStorage.getItem(reviewKey)||'{"items":{}}').items;
const link=(app,language='mr')=>[...app.w.document.querySelectorAll('.lesson-link')].find(el=>el.querySelector('strong')?.textContent===title[language]);
async function step(app,label){[...app.w.document.querySelectorAll('.activity-steps button')].find(el=>el.textContent.endsWith(label)).click();await app.wait(()=>app.w.document.querySelector('.activity-body h3')?.textContent.includes(label));}

test('Japanese seeing activity opens from the ability lesson, shows worked forms and grades visibility versus a chance to watch',async()=>{
  const app=await mount({storage});
  try{
    app.w.location.hash='#ability';await app.wait(()=>!!app.w.document.querySelector('[aria-label="Lesson mode"]')&&!!link(app));
    link(app).click();await app.wait(()=>!!app.w.document.querySelector('.activity-panel'));
    assert.ok(app.has('Draft content'));
    const reading=app.w.document.querySelector('.activity-body .activity-reading');assert.equal(reading.lang,'ja');assert.equal(reading.textContent,'この ホテル の へや から うみ が みえます');
    await step(app,'Notice');const guides=[...app.w.document.querySelectorAll('.activity-form-guide')];assert.equal(guides.length,2);
    assert.equal(guides[0].querySelector('.activity-form-path').textContent,'見える → 見えます / 見えません');
    assert.equal(guides[1].querySelector('.activity-form-path').textContent,'見る → 見られる → 見られます / 見られません');
    assert.equal(guides[1].querySelector('.activity-form-path').lang,'ja');
    await step(app,'Build');app.click('Reveal one answer');await app.wait(()=>app.has('One accepted answer · revealed'));
    app.click('Check order');await app.wait(()=>app.has('✓ Accepted order'));
    assert.equal(records(app)[task+'build'].lastAnswer,'このホテルの部屋から海が見えます。');
    await step(app,'Choose');
    const choose=async(index,text)=>{const row=app.w.document.querySelectorAll('.activity-choice')[index];[...row.querySelectorAll('.answer-btn')].find(el=>el.textContent===text).click();await app.wait(()=>records(app)[task+'choice:'+index]?.lastResponse===text);};
    await choose(0,'見られます');assert.equal(records(app)[task+'choice:0'].lastOutcome,'incorrect');
    await choose(0,'見えます');assert.equal(records(app)[task+'choice:0'].lastOutcome,'correct');
    await choose(1,'見られます');assert.equal(records(app)[task+'choice:1'].lastOutcome,'correct');
    await choose(2,'見えません');assert.equal(records(app)[task+'choice:2'].lastOutcome,'correct');
    await choose(3,'見られません');assert.equal(records(app)[task+'choice:3'].lastOutcome,'correct');
    assert.equal(records(app)['activity:ja-hearing-possibility:choice:0'],undefined);
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});
