import type { StoreEnvironmentView } from "../../application/environment/StoreEnvironmentService";
export interface StoreAudioOverridePort { setStoreMusicOverride(factor:number|null):void }
import { STORE_TRACKS } from "../../domain/environment/StoreEnvironment";
/** Actual legal project soundtrack shares existing channel; unsupported tracks never pretend to play.
 * Outside the store/coverage or speaker off, restore user's global BGM; preserve global mute.
 */
export function storeEnvironmentMusicFactor(view:StoreEnvironmentView|null,position:{readonly x:number;readonly y:number}|null,inShop:boolean):number|null{
  if(!inShop||view===null||position===null)return null;
  const s=view.snapshot.speaker,a=view.speaker;
  if(s===null||a===null||!s.enabled||!STORE_TRACKS[s.trackId].isAvailable||a.radiusPx<=0)return null;
  if(Math.hypot(position.x-a.position.point.x,position.y-a.position.point.y)>a.radiusPx)return null;
  return s.volume/100;
}
export function syncStoreEnvironmentAudio(manager:StoreAudioOverridePort,view:StoreEnvironmentView|null,position:{readonly x:number;readonly y:number}|null,inShop:boolean):void{
  manager.setStoreMusicOverride(storeEnvironmentMusicFactor(view,position,inShop));
}
