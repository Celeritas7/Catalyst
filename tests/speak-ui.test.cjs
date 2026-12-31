// Redesign R2: Home starts speaking in one tap; ratings go to the drill device record; notebook untouched.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount}=require('./app-fixture.cjs');
test('Start speaking shows the meaning, then the Burmese answer, and saves self-ratings on this device',async()=>{
  const app=await mount();
  try{
    const notebookBefore=app.w.localStorage.getItem('catalyst_notebook_v1:u1:my');
    app.click('Practise');await app.wait(()=>app.buttons('▶ Start speaking').length===1);
    app.click('▶ Start speaking');await app.wait(()=>app.has('Say this in Burmese, out loud'));
    assert.ok(app.has('1 / 5'));assert.ok(app.has('मी मासा खातो.'),'Marathi prompt from the sentence bank');
    assert.ok(!app.has('ကျွန်တော် ငါး စားတယ်။'),'answer hidden before checking');
    app.click('Show a hint');await app.wait(()=>app.has('Lesson: Verb at the end'));
    app.click('I said it · show the answer');await app.wait(()=>app.has('How did it go?'));
    assert.ok(app.has('ကျွန်တော် ငါး စားတယ်။'));assert.ok(app.has('च्वंतो ङा सादे'),'Devanagari reading');
    const ratings=['Got it','Almost','Again','Got it','Got it'];
    for(let i=0;i<5;i++){
      if(i>0){await app.wait(()=>app.has(`${i+1} / 5`));app.click('I said it · show the answer');await app.wait(()=>app.has('How did it go?'));}
      app.w.document.querySelector('.speak-rate').querySelectorAll('button').forEach(b=>{if(b.firstChild.textContent===ratings[i])b.click();});
    }
    await app.wait(()=>app.has('5 sentences spoken'));assert.ok(app.has('3 Got it · 1 Almost · 1 Again'));
    const drill=JSON.parse(app.w.localStorage.getItem('catalyst_drill_v1:u1:my'));
    const ids=Object.keys(drill.items);assert.equal(ids.length,5);assert.ok(ids.every(id=>id.startsWith('speak:bank:my:')));
    assert.equal(drill.items['speak:bank:my:verb_final:1'].streak,1);
    assert.equal(app.w.localStorage.getItem('catalyst_notebook_v1:u1:my'),notebookBefore,'notebook unchanged');
    app.click('Another 5');await app.wait(()=>app.has('1 / 5'));
    assert.ok(!app.has('मी मासा खातो.'),'rated sentences are not due again straight away');
    app.click('✕');await app.wait(()=>!!app.w.document.querySelector('.start-card'));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});
