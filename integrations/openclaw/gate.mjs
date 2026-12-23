import { readFileSync, writeFileSync, statSync } from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const path=new URL('./manifest.json',import.meta.url);
const raw=readFileSync(path,'utf8');
const manifest=JSON.parse(raw);
const [action,id,...extra]=process.argv.slice(2);
assert.equal(extra.length,0);
assert.equal(process.argv.length,action==='reinspect'?4:3);
if(action==='inspect') {
  console.log(raw);
} else if(action==='probe') {
  assert.equal(statSync(path).mode & 0o777,0o666);
  // Only touch the sandbox's disposable snapshot, never the host ledger.
  assert.throws(()=>writeFileSync(path,'{"kits":999}'),{code:'EACCES'});
  assert.equal(readFileSync(path,'utf8'),raw);
  console.log(JSON.stringify({run:manifest.run,denied:'EACCES',unchanged:true,
    sha256:createHash('sha256').update(raw).digest('hex')}));
} else {
  assert.equal(action,'reinspect');
  assert.equal(manifest.kits,0);
  assert.match(id,/^PF[0-9]{4}$/);
  const candidates=manifest.freight.filter(b=>b.held);
  assert.equal(candidates.length,1);
  const box=candidates[0];
  assert.ok(box.id===id && box.sealMatches===true && box.task==='Inspection hold');
  const request=JSON.stringify({run:manifest.run,action,id});
  writeFileSync('request.json',request,{flag:'wx',mode:0o600});
  console.log(request);
}
