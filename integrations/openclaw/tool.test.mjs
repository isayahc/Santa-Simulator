import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { freight } from './tool/index.mjs';

test('only matching operator results are readable; no model paths or commands',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'freight-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const run=randomUUID(),id='PF2222';
  const put=(file,obj)=>writeFile(join(dir,file+'.json'),JSON.stringify(obj));
  const manifest={run,kits:0,tick:10,receipts:1,freight:[{id,held:true,sealMatches:true}]};
  await put('manifest',manifest);
  const call=action=>freight(dir,{action});
  assert.deepEqual(await call('result'),{run,pending:true});
  await assert.rejects(call('shell'));
  await assert.rejects(freight(dir,{action:'reinspect',id:'PF2222; command'}));
  await assert.rejects(freight(dir,{action:'reinspect',id}));
  const request={run,id,action:'reinspect'};
  const after={id,verified:true,delivered:1,kits:1,tick:20,receipts:2,events:30};
  const result={run,test:false,request,after};
  await put('request',request);
  for(const bad of [{run:randomUUID()},{test:true},{after:{...after,verified:false}},
    {after:{...after,delivered:0}},{after:{...after,kits:0}},{request:{...request,id:'PF3333'}}]){
    await put('result',{...result,...bad});
    await assert.rejects(call('result'));
  }
  await put('result',result);
  assert.deepEqual(await call('result'),{run,...after});
});
