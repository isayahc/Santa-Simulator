import { loadScene, parseScene, serializeScene } from 'open-industries/scene';
import type { SceneManifest } from 'open-industries/scene';
import { SCENE_ID } from './scenario.ts';
import type { Vec3 } from './scenario.ts';
import type { World } from './world.ts';

/** Narrow consumer of FormaRust's imported astra.scene v1/native snapshot 0.1.0.
 * Not a Rust validator: the upstream CLI performs full validation before publication.
 * This adapter checks the supported subset, pins identity/geometry, and reads current
 * native transforms, never archived source transforms as live state.
 */
type NativeSnapshot = {
  schema_version:string; id:string; revision:number;
  coordinates:{units:string;up_axis:string;handedness:string};
  room_width_depth_height_m:Vec3;
  assets:{id:string;source_digest:string;dimensions_xyz_m:Vec3}[];
  instances:{id:string;name:string;asset_id:string;parent_id:null;asset_version?:number;cloud_version_id:null;visible:boolean;transform:{translation_m:Vec3;rotation_xyz_deg:Vec3}}[];
  regions:unknown[]; dependencies?:unknown[]; source_oi:unknown;
};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
/** Only the exact mission's initial, flat, validated layout is supported in this MVP. */
export async function fromFormaInitial(value:unknown, expected:World):Promise<World>{
  if(!value||typeof value!=='object')throw new Error('Missing FormaRust snapshot.');
  const n=value as NativeSnapshot;
  if(n.schema_version!=='0.1.0'||n.id!==SCENE_ID||n.revision!==0||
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
  const instances:SceneManifest['instances']=canonical.instances.map(item=>{
    const matches=n.instances.filter(i=>i.id===item.id), native=matches[0];
    if(matches.length!==1||native.asset_id!==item.assetId||native.parent_id!==null||
      native.asset_version!==undefined||native.cloud_version_id!==null||native.name!==item.name||native.visible!==item.visible||
      !same(native.transform?.translation_m,item.position)||!same(native.transform?.rotation_xyz_deg,item.rotation)){
      throw new Error('This mission requires its pinned initial placements: '+item.id);
    }
    return {id:native.id,name:native.name,assetId:native.asset_id,position:native.transform.translation_m,rotation:native.transform.rotation_xyz_deg,visible:native.visible};
  });
  // Native transforms are authoritative; the original OI archive supplies only pinned geometry.
  return {workspace:await loadScene({...canonical,room:n.room_width_depth_height_m,instances,bundledAssets:archive.bundledAssets})};
}
