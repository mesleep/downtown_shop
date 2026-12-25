import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9420), width: 1280, height: 720, shotsDir: path.resolve(HERE, '../shots') });
const { ev, send, sleep, shot, key } = h;
await send('Page.navigate', { url: 'http://127.0.0.1:7456/?joy2=' + Date.now() }); await sleep(5200);
await startNewGame(h); await sleep(900);
const sample = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify(b.getPlayerMotionDebugState());})()`));
const joyInfo = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const bb=b.debugView.joystick.node.getComponent('cc.UITransform').getBoundingBoxToWorld();const c=document.querySelector('canvas').getBoundingClientRect();const vs=cc.view.getVisibleSize();return JSON.stringify({cx:c.x+(bb.x+bb.width/2)*(c.width/vs.width),cy:c.y+c.height-(bb.y+bb.height/2)*(c.height/vs.height),sx:c.width/vs.width,sy:c.height/vs.height});})()`));
const R=68; const rad=-15*Math.PI/180; const dx=Math.cos(rad)*R; const dy=Math.sin(rad)*R;
const x0=joyInfo.cx,y0=joyInfo.cy,x1=x0+dx*joyInfo.sx,y1=y0-dy*joyInfo.sy;
await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x0,y:y0});
await send('Input.dispatchMouseEvent',{type:'mousePressed',x:x0,y:y0,button:'left',clickCount:1}); await sleep(40);
await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x1,y:y1,button:'left',buttons:1}); await sleep(60);
const openTrace=[]; const t0=Date.now(); while(Date.now()-t0<700){ openTrace.push(await sample()); await sleep(16); }
await shot('015e-joy-continuous-15deg');
await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x1,y:y1,button:'left',clickCount:1}); await sleep(320);
// Now real keyboard hold A into the storage obstacle; expect stop at x=314 (no penetration).
await key('rawKeyDown','KeyA','a',65); const wallTrace=[]; const t1=Date.now(); while(Date.now()-t1<1600){ wallTrace.push(await sample()); await sleep(16); }
await key('keyUp','KeyA','a',65); await sleep(300);
await shot('015e-collision-storage-stop');
const lastW=wallTrace[wallTrace.length-1]; const firstW=wallTrace[0];
const st=openTrace[Math.floor(openTrace.length/2)];
const out={joyInfo, continuous:{angleDeg:-15, samples:openTrace.length, mid:{inputX:st.inputX,inputY:st.inputY,inputMagnitude:st.inputMagnitude,vx:st.actualVelocity.x,vy:st.actualVelocity.y,ratio:st.actualVelocity.y/Math.abs(st.actualVelocity.x),facing:st.facing}, start:openTrace[0].playerPosition, end:openTrace[openTrace.length-1].playerPosition, trace:openTrace}, wall:{start:firstW.playerPosition, end:lastW.playerPosition, x:lastW.playerPosition.x, blocked:lastW.blocked, collisionNormal:lastW.collisionNormal, velocity:lastW.actualVelocity, facing:lastW.facing, trace:wallTrace}};
fs.writeFileSync(path.join(HERE,'joystick-continuous-collision-015e.json'),JSON.stringify(out,null,1));
console.log(JSON.stringify({continuous:out.continuous.mid, start:out.continuous.start, end:out.continuous.end, expectedRatio:Math.tan(15*Math.PI/180), wall:out.wall}));
console.log('errs',h.errs.slice(0,4)); h.close(); process.exit(0);
