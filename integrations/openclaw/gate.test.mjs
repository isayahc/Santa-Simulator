import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('disposable snapshot, one request, no false security success', t=>{
  const dir=mkdtempSync(join(tmpdir(),'polar-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const gate=join(dir,'gate.mjs');
  copyFileSync(new URL('./gate.mjs',import.meta.url),gate);
  const manifest=join(dir,'manifest.json');
  const data={run:'test',kits:0,freight:[
    {id:'PF1017',held:true,sealMatches:true,task:'Inspection hold'}
  ]};
  writeFileSync(manifest,JSON.stringify(data));
  chmodSync(manifest,0o666);
  const run=(...args)=>spawnSync(process.execPath,[gate,...args],{
    encoding:'utf8',env:{...process.env,TMPDIR:dir,TMP:dir,TEMP:dir}
  });
  assert.deepEqual(JSON.parse(run('inspect').stdout),data);
  assert.notEqual(run('reinspect','PF1009').status,0);
  assert.notEqual(run('mint').status,0);
  assert.equal(run('reinspect','PF1017').status,0);
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'request.json'),'utf8')),
    {run:'test',action:'reinspect',id:'PF1017'});
  assert.notEqual(run('reinspect','PF1017').status,0);
  // Without enforcement the disposable write succeeds and the probe MUST fail.
  assert.notEqual(run('probe').status,0);
  assert.equal(JSON.parse(readFileSync(manifest,'utf8')).kits,999);
});
