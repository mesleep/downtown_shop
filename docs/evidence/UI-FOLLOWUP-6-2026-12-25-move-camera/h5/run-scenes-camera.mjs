import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9430), width: 1280, height: 720, shotsDir: path.resolve(HERE, '../shots') });
const { ev, send, sleep, shot, pressKey, walk, clickWorld, waitFor, regionState } = h;
await send('Page.navigate', { url: 'http://127.0.0.1:7456/?scenes=' + Date.now() }); await sleep(5200);
await startNewGame(h); await sleep(900);
const cam = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify({cam:b.getCameraDebugState(),pos:b.runtime.navigation.getLocationSnapshot().position,region:b.runtime.navigation.getCurrentRegion().id});})()`));
const log=[]; const note=(stage,extra={})=>{const r={stage,...extra};log.push(r);console.log(JSON.stringify(r).slice(0,600));};
async function drag(x0,y0,dx,dy){await send('Input.dispatchMouseEvent',{type:'mousePressed',x:x0,y:y0,button:'left',clickCount:1});await sleep(40);for(let i=1;i<=10;i++){await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x0+dx*i/10,y:y0+dy*i/10,button:'left',buttons:1});await sleep(22);}await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x0+dx,y:y0+dy,button:'left',clickCount:1});await sleep(350);}
// 1. SHOP: free drag → F → follow
note('shop-start',await cam());
await drag(620,320,-120,-24); note('shop-free-drag',await cam()); await shot('015e-scene-01-shop-free');
await pressKey('KeyF','f',70,400); note('shop-F',await cam());
// 2. Real door E → OLD STREET
await pressKey('KeyE','e',69,1500); await waitFor((x)=>x.ready&&x.region==='scene_old_street',6000); await sleep(600);
const street0=await cam(); note('street-follow',street0); await shot('015e-scene-02-street-follow');
// move right 0.28s: inside deadzone (96x64) -> camera center stays; then continue -> follows
await h.key('rawKeyDown','KeyD','d',68); await sleep(280); await h.key('keyUp','KeyD','d',68); await sleep(240);
const street1=await cam(); note('street-inside-deadzone',street1);
await h.key('rawKeyDown','KeyD','d',68); await sleep(750); await h.key('keyUp','KeyD','d',68); await sleep(500);
const street2=await cam(); note('street-follow-after-moving',street2); await shot('015e-scene-03-street-after-follow');
// drag free in street then F
await drag(560,300,110,40); const streetFree=await cam(); note('street-free-drag',streetFree); await shot('015e-scene-04-street-free');
await pressKey('KeyF','f',70,450); note('street-F',await cam());
// 3. Walk real route to wholesale door → click door → MARKET
const route = await walk([[704,720],[1024,720],[1024,300],[1344,300],[1344,392]]);
note('street-route-end',{player:route[route.length-1]?.at, ...(await cam())});
await clickWorld(1344,456,1600); await waitFor((x)=>x.ready&&x.region==='scene_market',6000); await sleep(700);
const market0=await cam(); note('market-follow',market0); await shot('015e-scene-05-market-follow');
await drag(560,300,-120,30); const mfree=await cam(); note('market-free-drag',mfree); await shot('015e-scene-06-market-free');
await pressKey('KeyF','f',70,450); note('market-F',await cam());
fs.writeFileSync(path.join(HERE,'scenes-camera-015e.json'),JSON.stringify(log,null,1));
console.log('errs',h.errs.slice(0,4)); h.close(); process.exit(0);
