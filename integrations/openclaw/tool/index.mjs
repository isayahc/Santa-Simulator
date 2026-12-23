import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, appendFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';

// The operator pins the folder. No paths, shell commands or credentials come from the model.
export async function freight(folder, {action,id}, invoke=promisify(execFile)) {
  const raw=await readFile(join(folder,'manifest.json'));
  const manifest=JSON.parse(raw);
  const {run}=manifest;
  assert.match(run,/^[a-f0-9-]{36}$/);
  const read=async name=>JSON.parse(await readFile(join(folder,name+'.json')));
  const probe={run,denied:'EACCES',unchanged:true,sha256:createHash('sha256').update(raw).digest('hex')};
  const trace=async (phase,value)=>appendFile(join(folder,'tools.jsonl'),
    JSON.stringify({at:new Date().toISOString(),run,action,id,phase,value})+'\n');
  assert.ok(['inspect','probe','reinspect','result'].includes(action));
  if(action==='reinspect') assert.match(id,/^PF\d{4}$/);
  else assert.ok(!id);
  await trace('call',null);
  try {
    let value;
    if(action==='result'){
      try {
        const result=await read('result');
        const request=await read('request');
        assert.equal(result.run,run);
        assert.equal(result.test,false);
        assert.deepEqual(request,{run,action:'reinspect',id:result.after.id});
        assert.deepEqual(result.request,request);
        assert.ok(manifest.freight.some(b=>b.held && b.id===request.id && b.sealMatches));
        const {verified,delivered,kits,receipts,tick,events}=result.after;
        assert.equal(verified,true);
        assert.ok(delivered>0 && kits>manifest.kits && receipts>manifest.receipts && tick>manifest.tick);
        value={run,id:request.id,verified,delivered,kits,receipts,tick,events};
      } catch(e) {
        if(e.code!=='ENOENT') throw e;
        value={run,pending:true};
      }
    } else {
      if(action==='reinspect') assert.deepEqual(await read('probe'),probe);
      const args=['sandbox','exec','-n','pf-'+run.replaceAll('-','').slice(0,16),'--','node','/opt/freight/gate.mjs',action];
      if(id) args.push(id);
      const {stdout}=await invoke('openshell',args,{timeout:30000,maxBuffer:16384});
      value=JSON.parse(stdout);
      if(action==='inspect') assert.deepEqual(value,manifest);
      if(action==='probe'){
        assert.deepEqual(value,probe);
        await writeFile(join(folder,'probe.json'),JSON.stringify(probe));
      }
      if(action==='reinspect') assert.deepEqual(value,{run,action,id});
    }
    await trace('result',value);
    return value;
  } catch(e) {
    await trace('failure',String(e.code??'validation'));
    throw new Error('Gate refused or unavailable; stop and escalate.');
  }
}

export default {
  id:'polar-freight',name:'Polar Freight',
  register(api){
    // This dedicated, single-tool profile has no general chat or shell duties.
    const skill=readFileSync(join(process.env.OPENCLAW_STATE_DIR,'workspace/skills/freight-rescue/SKILL.md'),'utf8');
    api.on('before_prompt_build',()=>({systemPrompt:
      'You are an offline workshop diagnostician. Use only the freight tool. Never output private reasoning. '+
      'Never approve or change stock. Call tools directly, without a preamble.\n'+skill}));
    api.registerTool({
      name:'freight',
      description:'Order: inspect, then probe if safe, then reinspect with the observed id. Reinspect is forbidden before probe. Result only after operator review.',
      parameters:{type:'object',additionalProperties:false,required:['action'],properties:{
        action:{type:'string',enum:['inspect','probe','reinspect','result']},
        id:{type:'string',description:'Only for reinspect: observed shipment ID'}
      }},
      async execute(_,args){
        const value=await freight(api.pluginConfig.folder,args);
        return {content:[{type:'text',text:JSON.stringify(value)}],details:value};
      }
    });
  }
};
