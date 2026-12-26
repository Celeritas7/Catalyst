const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount}=require('./app-fixture.cjs');
const headerLink=app=>app.w.document.querySelector('header a[href="#sign-in"]');
async function open(app){app.w.location.hash='#sign-in';await app.wait(()=>app.w.document.querySelector('.signin-panel'));}
function type(app,label,value){const el=app.w.document.querySelector(`input[aria-label="${label}"]`);Object.getOwnPropertyDescriptor(app.w.HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new app.w.Event('input',{bubbles:true}));}

test('signed-in header opens the account page with sign out and offline study',async()=>{
  const app=await mount();
  try{
    assert.equal(headerLink(app).textContent,'T');
    await open(app);assert.ok(app.has('Signed in'));assert.ok(app.has('test@example.invalid'));assert.equal(headerLink(app),null);
    app.click('Open ›');await app.wait(()=>app.has('Your account and words'));app.click('Close');
    app.click('Sign out on this device');await app.wait(()=>app.has('Sign in to Catalyst'));
    assert.equal(app.buttons('Continue with Google').length,1);assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('guest sees a Sign in link and can sign in with email on the page',async()=>{
  const app=await mount({setup:w=>{w.__mockDb.auth.signInWithPassword=async({email,password})=>{w.__signInWith={email,password};w.__changeUser('u1');return {error:null};};}});
  try{
    app.w.__changeUser(null);await app.wait(()=>headerLink(app)?.textContent==='Sign in');
    headerLink(app).click();await app.wait(()=>app.has('Sign in to Catalyst'));
    assert.ok(app.has('Signing in adds'));assert.equal(app.buttons('Continue without signing in').length,1);
    type(app,'Email',' learner@example.invalid ');type(app,'Password','made-up-test');
    app.click('Sign in');await app.wait(()=>app.has('Account study records are open'));
    assert.deepEqual(app.w.__signInWith,{email:'learner@example.invalid',password:'made-up-test'});
    app.click('Back to studying');await app.wait(()=>!app.w.document.querySelector('.signin-panel'));assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('sign-in errors stay on the page and guest can continue without signing in',async()=>{
  const app=await mount({setup:w=>{w.__mockDb.auth.signInWithPassword=async()=>({error:{message:'Invalid login credentials'}});}});
  try{
    app.w.__changeUser(null);await open(app);app.click('Sign in');await app.wait(()=>app.has('Invalid login credentials'));
    app.click('Continue without signing in');await app.wait(()=>!app.w.document.querySelector('.signin-panel'));assert.equal(app.w.location.hash,'');assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('offline guest gets an explanation and disabled sign-in fields',async()=>{
  const app=await mount();
  try{
    app.w.__changeUser(null);Object.defineProperty(app.w.navigator,'onLine',{configurable:true,get:()=>false});app.w.dispatchEvent(new app.w.Event('offline'));
    await open(app);await app.wait(()=>app.has('You’re offline. Signing in needs a connection.'));
    assert.equal(app.w.document.querySelector('.signin-panel fieldset').disabled,true);assert.equal(app.buttons('Keep studying').length,1);assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('Settings shows one account line that opens the page',async()=>{
  const app=await mount();
  try{
    app.w.document.querySelector('[aria-label="Settings"]').click();await app.wait(()=>app.has('Signed in as'));
    app.click('Account ›');await app.wait(()=>app.w.document.querySelector('.signin-panel'));assert.equal(app.w.document.querySelector('[aria-label="Close settings"]'),null);assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});
