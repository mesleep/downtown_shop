import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9410), width: 1280, height: 720, shotsDir: path.resolve(HERE, '../shots') });
const { ev, send, on, sleep, shot, key } = h;
await send('Page.navigate', { url: 'http://127.0.0.1:7456/?joy=' + Date.now() }); await sleep(5200);
await startNewGame(h); await sleep(900);
const sample = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const d=b.getPlayerMotionDebugState();return JSON.stringify({...d, joystickVector:b.debugView.joystick?.state ? undefined : undefined});})()`));
const joyInfo = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const n=b.debugView.joystick.node;const bb=n.getComponent('cc.UITransform').getBoundingBoxToWorld();const c=document.querySelector('canvas').getBoundingClientRect();const vs=cc.view.getVisibleSize();const cx=c.x+(bb.x+bb.width/2)*(c.width/vs.width);const cy=c.y+c.height-(bb.y+bb.height/2)*(c.height/vs.height);return JSON.stringify({cx,cy,w:bb.width,h:bb.height,sx:c.width/vs.width,sy:c.height/vs.height,canvas:{x:c.x,y:c.y,w:c.width,h:c.height}});})()`));
console.log('joy', JSON.stringify(joyInfo));
const frames=[]; let seq=0;
on('Page.screencastFrame', async (p) => { try { frames.push({ts:p.metadata.timestamp,file:`frame-${String(seq++).padStart(4,'0')}.jpg`}); fs.writeFileSync(path.join(HERE,'screencast-joystick-frames',frames[frames.length-1].file),Buffer.from(p.data,'base64')); await send('Page.screencastFrameAck',{sessionId:p.sessionId}); } catch {} });
fs.rmSync(path.join(HERE,'screencast-joystick-frames'),{recursive:true,force:true}); fs.mkdirSync(path.join(HERE,'screencast-joystick-frames'),{recursive:true});
await send('Page.startScreencast',{format:'jpeg',quality:78,maxWidth:1280,maxHeight:720,everyNthFrame:1});
const out=[]; const R=68;
async function push(label, angleDeg, fraction, holdMs=650) {
  const rad=angleDeg*Math.PI/180; const dx=Math.cos(rad)*R*fraction*joyInfo.sx; const dy=Math.sin(rad)*R*fraction*joyInfo.sy;
  const x0=joyInfo.cx, y0=joyInfo.cy; const x1=x0+dx, y1=y0-dy; // UI y-up → page y-down
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x0,y:y0});
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:x0,y:y0,button:'left',clickCount:1}); await sleep(40);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x1,y:y1,button:'left',buttons:1}); await sleep(60);
  const tr=[]; const t0=Date.now(); while(Date.now()-t0<holdMs){ tr.push(await sample()); await sleep(16); }
  await shot('015e-joy-'+label);
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x1,y:y1,button:'left',clickCount:1}); await sleep(350);
  await key('rawKeyDown','KeyA','a',65); await sleep(10); await key('keyUp','KeyA','a',65); // no-op key to flush? not needed
  await sleep(120);
  const row={label,angleDeg,fraction,holdMs, samples:tr.length, maxInput:Math.max(...tr.map(s=>s.inputMagnitude)), maxSpeed:Math.max(...tr.map(s=>Math.hypot(s.actualVelocity.x,s.actualVelocity.y))), firstInput:tr[0]?.inputMagnitude, firstSpeed:Math.hypot(tr[0]?.actualVelocity.x??0,tr[0]?.actualVelocity.y??0), lastInput:tr[tr.length-1]?.inputMagnitude, facing:tr[tr.length-1]?.facing, dx:tr[tr.length-1]?.playerPosition.x-tr[0]?.playerPosition.x, dy:tr[tr.length-1]?.playerPosition.y-tr[0]?.playerPosition.y};
  out.push({...row,trace:tr}); console.log(JSON.stringify(row));
}
await push('light-right',180,0.30,700);
await push('half-right',180,0.60,700);
await push('full-right',180,1.0,700);
await push('continuous-15deg',195,1.0,800); // UI angle 195° = left + 15° up
await send('Page.stopScreencast'); await sleep(300);
fs.writeFileSync(path.join(HERE,'joystick-015e.json'),JSON.stringify({joyInfo,pushes:out,frames},null,1));
console.log('frames',frames.length,'errs',h.errs.slice(0,4));
h.close(); process.exit(0);
