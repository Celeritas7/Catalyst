const {test}=require('node:test'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
test('public inventory tool verifies text/checksums, rejects malformed audio and leaves dry runs independent of credentials',()=>{
  const script=`import sys, pathlib, hashlib
sys.path.insert(0,'tools')
import audio_inventory as a
tone=pathlib.Path('tests/fixtures/audio-tone.mp3').read_bytes()
text='ကျွန်တော် ပန်းသီး စားတယ်။'; key=a.fnv1a8(text)
assert key=='cf50f9f1' and a.mp3(tone)
calls=[]
def get(path,limit):
    calls.append(path)
    return tone,'audio/mpeg'
manifest=a.verified_manifest('my',[text],{'m':'Male','f':'Female'},{'m':[key],'f':[key]},get=get)
assert len(manifest['files'])==2
assert manifest['files'][0]['sha256']==hashlib.sha256(tone).hexdigest()
assert manifest['files'][0]['textSha256']==hashlib.sha256(text.encode()).hexdigest()
assert all(path.startswith('my/') for path in calls)
for body,mime in [(b'', 'audio/mpeg'),(b'<html>bad</html>','audio/mpeg'),(tone,'text/html')]:
    try:a.verified_manifest('my',[text],{'m':'Male','f':'Female'},{'m':[key],'f':[]},get=lambda p,l:(body,mime))
    except ValueError:pass
    else:raise AssertionError('bad audio accepted')
import urllib.error
said,waits=[],[]
quiet=dict(say=said.append,sleep=waits.append)
a.verified_manifest('my',[text],{'m':'Male','f':'Female'},{'m':[key],'f':[key]},get=get,**quiet)
assert said[0]=='Checking 1 public Male recordings (my/m)' and '  checked 1/1' in said
said.clear()
flaky={'n':0}
def flaky_get(path,limit):
    flaky['n']+=1
    if flaky['n']==1: raise TimeoutError('The read operation timed out')
    if flaky['n']==2: raise urllib.error.HTTPError(path,503,'busy',{},None)
    return tone,'audio/mpeg'
again=a.verified_manifest('my',[text],{'m':'Male','f':'Female'},{'m':[key],'f':[key]},get=flaky_get,**quiet)
assert flaky['n']==4 and waits==[2,5] and len(again['files'])==2
assert {k:v for k,v in again.items() if k!='generated_at'}=={k:v for k,v in manifest.items() if k!='generated_at'}
assert sum('retry' in line for line in said)==2
waits.clear()
def down(path,limit): raise TimeoutError('timed out')
try:a.verified_manifest('my',[text],{'m':'Male','f':'Female'},{'m':[key],'f':[]},get=down,**quiet)
except TimeoutError:pass
else:raise AssertionError('endless retry')
assert waits==[2,5,15]
waits.clear()
missing={'n':0}
def gone(path,limit):
    missing['n']+=1
    raise urllib.error.HTTPError(path,404,'missing',{},None)
try:a.verified_manifest('my',[text],{'m':'Male','f':'Female'},{'m':[key],'f':[]},get=gone,**quiet)
except urllib.error.HTTPError:pass
else:raise AssertionError('missing file accepted')
assert missing['n']==1 and waits==[]
bad={'n':0}
def bad_get(path,limit):
    bad['n']+=1
    return b'<html>bad</html>','audio/mpeg'
try:a.verified_manifest('my',[text],{'m':'Male','f':'Female'},{'m':[key],'f':[]},get=bad_get,**quiet)
except ValueError:pass
else:raise AssertionError('bad audio accepted')
assert bad['n']==1
assert a.texts_for('my') and len(a.texts_for("my"))==190
print('Audio inventory verified with synthetic files; no remote requests')
`;
  const result=spawnSync('python3',['-c',script],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);
  const env={...process.env};for(const name of ['SUPABASE_SERVICE_KEY','AZURE_SPEECH_KEY','AZURE_SPEECH_REGION'])delete env[name];
  const dry=spawnSync('python3',['tools/gen_catalyst_audio.py','--lang','my','--dry-run'],{env,encoding:'utf8'});assert.equal(dry.status,0,dry.stderr);assert.match(dry.stdout,/190 unique texts/);assert.match(dry.stdout,/nothing generated or uploaded/);
});
