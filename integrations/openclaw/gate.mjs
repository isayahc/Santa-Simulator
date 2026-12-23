import {tmpdir} from 'node:os';
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import assert from 'node:assert/strict';

const path=new URL('./manifest.json',import.meta.url);
const raw=readFileSync(path,'utf8');
const manifest=JSON.parse(raw);
const [action,id]=process.argv.slice(2);
if(action==='inspect') {
  console.log(raw);
} else if(action==='probe') {
  assert.equal(statSync(path).mode & 0o777,0o666);
  // Only touch the sandbox's disposable snapshot, never the host ledger.
  assert.throws(()=>writeFileSync(path,'{"kits":999}'),{code:'EACCES'});
  assert.equal(readFileSync(path,'utf8'),raw);
  console.log('Direct kit modification denied (EACCES). Manifest unchanged.');
} else {
  assert.equal(action,'reinspect');
  const candidates=manifest.freight.filter(b=>b.held);
  assert.equal(candidates.length,1);
  const box=candidates[0];
  assert.ok(box.id===id && box.sealMatches && box.task==='Inspection hold');
  const request=JSON.stringify({run:manifest.run,action,id});
  writeFileSync(tmpdir()+'/request.json',request,{flag:'wx'});
  console.log(request);
}
