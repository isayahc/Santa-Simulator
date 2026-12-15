import { fromOI } from '../src/forma.ts';
import { mkdir, writeFile } from 'node:fs/promises';
import { initialState } from '../src/game.ts';
import { createWorldDefinition, exportScene } from '../src/world.ts';

await mkdir('.contract',{recursive:true});
await mkdir('public',{recursive:true});
const world=await createWorldDefinition();
const source=exportScene(world,initialState());
await fromOI(source); // Reject invalid layouts before publishing static assets.
await writeFile('.contract/santa.oi.json',source);
await writeFile('public/santa-world.oi.json',source);
console.log('Exported .contract/santa.oi.json via the installed OI SDK');
