// Everyday talk: Start speaking can switch to everyday Burmese or Japanese lines; ratings go to the drill device record.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount}=require('./app-fixture.cjs');
test('Everyday talk choice starts a session of greetings lines and remembers the choice',async()=>{
  const app=await mount();
  try{
    const notebookBefore=app.w.localStorage.getItem('catalyst_notebook_v1:u1:my');
    app.click('Practise');await app.wait(()=>app.buttons('▶ Start speaking').length===1);
    assert.ok(app.has('Say 5 Burmese sentences out loud'));
    app.click('Everyday talk');await app.wait(()=>app.has('Say 5 everyday Burmese lines out loud'));
    assert.equal(app.w.document.querySelector('.start-set [aria-checked=true]').textContent,'Everyday talk');
    app.click('▶ Start speaking');await app.wait(()=>app.has('Say this in Burmese, out loud'));
    assert.ok(app.has('नमस्कार.'),'first greeting, Marathi prompt');
    app.click('Show a hint');await app.wait(()=>app.has('Topic: Greetings and small talk'));
    app.click('I said it · show the answer');await app.wait(()=>app.has('How did it go?'));
    assert.ok(app.has('မင်္ဂလာပါ။'));assert.ok(app.has('Everyday talk · Greetings and small talk.'));
    for(let i=0;i<5;i++){
      if(i===2){await app.wait(()=>app.has('3 / 5'));
        assert.ok(app.has('They say'),'the line it answers comes first');assert.ok(app.has('नेकाउंला'),'their line with its reading');
        assert.ok(app.has('Answer in Burmese, out loud'));assert.ok(app.has('मी बरा आहे. तुम्ही?'));
        assert.ok(!app.has('ကောင်းပါတယ်။ ခင်ဗျားရော။'),'answer hidden before checking');}
      if(i>0){await app.wait(()=>app.has(`${i+1} / 5`));app.click('I said it · show the answer');await app.wait(()=>app.has('How did it go?'));}
      if(i===2){assert.ok(app.has('ကောင်းပါတယ်။ ခင်ဗျားရော။'));assert.ok(app.has('They:'));}
      app.w.document.querySelector('.speak-rate').querySelectorAll('button').forEach(b=>{if(b.firstChild.textContent==='Got it')b.click();});
    }
    await app.wait(()=>app.has('5 lines spoken'));
    const drill=JSON.parse(app.w.localStorage.getItem('catalyst_drill_v1:u1:my'));
    const ids=Object.keys(drill.items);assert.equal(ids.length,5);assert.ok(ids.every(id=>id.startsWith('speak:talk:my:greetings:')));
    assert.equal(drill.items['speak:talk:my:greetings:1'].conceptId,'talk:greetings');
    assert.equal(app.w.localStorage.getItem('catalyst_notebook_v1:u1:my'),notebookBefore,'notebook unchanged');
    app.click('Done');await app.wait(()=>!!app.w.document.querySelector('.start-card'));
    assert.ok(app.has('Say 5 everyday Burmese lines out loud'),'choice remembered');
    app.click('Lesson sentences');await app.wait(()=>app.has('Say 5 Burmese sentences out loud'));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});
test('Japanese has everyday talk too: greetings with the other person\'s line first',async()=>{
  const storage={catalyst_settings:JSON.stringify({targetLanguage:'ja',anchor:'mr',meaningLanguage:'mr',showEnglish:false,comparisonLanguages:[],speakSet:'talk'})};
  const app=await mount({storage});
  try{
    app.click('Practise');await app.wait(()=>app.has('Say 5 everyday Japanese lines out loud'));
    app.click('▶ Start speaking');await app.wait(()=>app.has('Say this in Japanese, out loud'));
    assert.ok(app.has('सुप्रभात.'),'first greeting, Marathi prompt');
    app.click('I said it · show the answer');await app.wait(()=>app.has('How did it go?'));
    assert.ok(app.has('おはようございます。'));assert.ok(app.has('Everyday talk · Greetings and small talk.'));
    for(let i=0;i<5;i++){
      if(i>0){await app.wait(()=>app.has(`${i+1} / 5`));}
      if(i===3){assert.ok(app.has('They say'),'the line it answers comes first');assert.ok(app.has('今日、暑いですね。'));
        assert.ok(app.has('Answer in Japanese, out loud'));assert.ok(!app.has('ほんとですね。'),'answer hidden before checking');}
      if(i>0){app.click('I said it · show the answer');await app.wait(()=>app.has('How did it go?'));}
      if(i===3)assert.ok(app.has('ほんとですね。'));
      app.w.document.querySelector('.speak-rate').querySelectorAll('button').forEach(b=>{if(b.firstChild.textContent==='Got it')b.click();});
    }
    await app.wait(()=>app.has('5 lines spoken'));
    const drill=JSON.parse(app.w.localStorage.getItem('catalyst_drill_v1:u1:ja'));
    assert.ok(Object.keys(drill.items).every(id=>id.startsWith('speak:talk:ja:greetings:')));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});
