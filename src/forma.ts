import { loadScene, parseScene, serializeScene } from 'open-industries/scene';
import { importOI, validateNative } from './runtime.ts';
import { SCENE_ID, STATION_DEFS, bindStations } from './scenario.ts';
import type { Vec3 } from './scenario.ts';
import type { World } from './world.ts';

/** Extra game-specific compatibility checks after forma-core validation. */
type NativeSnapshot = {
  schema_version:string; id:string; revision:number;
  coordinates:{units:string;up_axis:string;handedness:string};
  room_width_depth_height_m:Vec3;
  assets:{id:string;source_digest:string;dimensions_xyz_m:Vec3}[];
  instances:{id:string;name:string;asset_id:string;parent_id:null;asset_version?:number;cloud_version_id:null;visible:boolean;transform:{translation_m:Vec3;rotation_xyz_deg:Vec3}}[];
  regions:unknown[]; dependencies?:unknown[]; source_oi:unknown;
};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function bind(world:World,scene:ReturnType<typeof importOI>):World{
  if(scene.id!==SCENE_ID||world.workspace.items.length!==scene.instances.length)throw new Error('Invalid layout identity.');
  const native=new Map(scene.instances.map(i=>[i.id,i]));
  const items=world.workspace.items.map(i=>{
    const n=native.get(i.id);
    if(!n||n.asset_id!==i.asset.id)throw new Error('Missing native instance: '+i.id);
    if(STATION_DEFS.some(s=>s.id===i.id)&&n.transform.rotation_xyz_deg.some(v=>v!==0))
      throw new Error('Stations require axis-aligned footprints.');
    return {...i,position:n.transform.translation_m,rotation:n.transform.rotation_xyz_deg,visible:n.visible};
  });
  bindStations(new Map(items.map(i=>[i.id,i.position])));
  return {workspace:{...world.workspace,items}};
}
/** Every launch uses the upstream Rust importer or native validator. */
export async function fromOI(document:string):Promise<World>{
  const scene=importOI(SCENE_ID,document);
  return bind({workspace:await loadScene(document)},scene);
}
export async function fromFormaInitial(value:unknown, expected:World):Promise<World>{
  if(!value||typeof value!=='object')throw new Error('Missing FormaRust snapshot.');
  const scene=validateNative(value);
  const n=value as NativeSnapshot;
  if(n.schema_version!=='0.1.0'||n.id!==SCENE_ID||
    n.coordinates?.units!=='m'||n.coordinates.up_axis!=='Y'||n.coordinates.handedness!=='right'||
    !same(n.room_width_depth_height_m,expected.workspace.room)||
    !Array.isArray(n.assets)||!Array.isArray(n.instances)||!Array.isArray(n.regions)||n.regions.length||
    (n.dependencies!==undefined&&(!Array.isArray(n.dependencies)||n.dependencies.length)))throw new Error('Unsupported FormaRust initial layout.');
  const archive=parseScene(n.source_oi);
  const canonical=parseScene(serializeScene(expected.workspace));
  if(n.instances.length!==canonical.instances.length||n.assets.length!==canonical.assets.length)throw new Error('FormaRust layout entity count mismatch.');
  if(archive.assets.length!==canonical.assets.length||archive.bundledAssets?.length!==canonical.bundledAssets?.length)throw new Error('FormaRust source asset mismatch.');
  for(const reference of canonical.assets){
    const matches=n.assets.filter(a=>a.id===reference.id);
    const source=archive.assets.find(a=>a.id===reference.id);
    const original=canonical.bundledAssets?.find(a=>a.id===reference.id);
    const archived=archive.bundledAssets?.find(a=>a.id===reference.id);
    if(matches.length!==1||matches[0].source_digest!==reference.source.digest||
       !same(matches[0].dimensions_xyz_m,reference.dimensions)||source?.source.digest!==reference.source.digest||
       !original||!archived||!same(archived.parts,original.parts))throw new Error('FormaRust source pin or geometry mismatch: '+reference.id);
  }
  for(const item of canonical.instances){
    const matches=n.instances.filter(i=>i.id===item.id), native=matches[0];
    if(matches.length!==1||native.asset_id!==item.assetId||native.parent_id!==null||
      native.asset_version!==undefined||native.cloud_version_id!==null||native.name!==item.name||native.visible!==item.visible||
      (!STATION_DEFS.some(s=>s.id===item.id)&&!same(native.transform?.translation_m,item.position))||!same(native.transform?.rotation_xyz_deg,item.rotation)){
      throw new Error('This mission requires its pinned initial placements: '+item.id);
    }
  }
  // Expected geometry is pinned above. Take all placements from forma-core.
  return bind(expected,scene);
}
