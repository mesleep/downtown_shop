// Records the pre-015A runtime from a git worktree at a9204fc (Creator 3.8.8 preview, same 1280x720 / map / assets / inputs).
// The fresh worktree's scene import dropped the GameBootstrap component; this script re-attaches the already-registered
// GameBootstrap class at runtime (old project code itself is untouched) so the old title/game can boot for the before clip.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.resolve(HERE, '../shots');
const FRAMES = path.join(HERE, 'screencast-before-frames');
fs.rmSync(FRAMES, { recursive: true, force: true }); fs.mkdirSync(FRAMES, { recursive: true });
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9402), width: 1280, height: 720, shotsDir: SHOTS });
const { ev, send, on, sleep, shot, key } = h;
await send('Page.navigate', { url: 'http://127.0.0.1:7456/?beforeClip=' + Date.now() }); await sleep(3500);
console.log('attach old component', await ev(`(()=>{const s=cc.director.getScene();const c=s.getChildByName('Canvas');const K=cc.js.getClassByName('GameBootstrap');const comp=c.getComponent(K)||c.addComponent(K);return JSON.stringify({attached:!!comp,hasRuntime:!!comp?.runtime});})()`));
await sleep(2400);
await startNewGame(h); await sleep(1000);
console.log('before state', await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify({pos:b.runtime?.navigation?.getLocationSnapshot?.().position,facing:b.runtime?.navigation?.getLocationSnapshot?.().facing,hasDebug:typeof b.getPlayerMotionDebugState,paused:b.runtime?.session?.isPaused?.()});})()`));
await shot('015e-before-start');
const frames = []; let seq = 0;
on('Page.screencastFrame', async (p) => {
  try {
    frames.push({ ts: p.metadata.timestamp, file: `frame-${String(seq++).padStart(4, '0')}.jpg` });
    fs.writeFileSync(path.join(FRAMES, frames[frames.length - 1].file), Buffer.from(p.data, 'base64'));
    await send('Page.screencastFrameAck', { sessionId: p.sessionId });
  } catch { /* ack race */ }
});
await send('Page.startScreencast', { format: 'jpeg', quality: 78, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
await sleep(300);
// EXACT same input timeline as run-screencast.mjs (after clip): D 600ms → release 420ms → A 560ms → release 420ms.
await key('rawKeyDown', 'KeyD', 'd', 68); await sleep(600); await key('keyUp', 'KeyD', 'd', 68); await sleep(420);
await key('rawKeyDown', 'KeyA', 'a', 65); await sleep(560); await key('keyUp', 'KeyA', 'a', 65); await sleep(420);
await sleep(250);
await send('Page.stopScreencast'); await sleep(300);
fs.writeFileSync(path.join(HERE, 'screencast-before.json'), JSON.stringify({ commit: 'a9204fc', frames }, null, 1));
console.log('frames', frames.length, 'span', frames.length ? (frames[frames.length-1].ts - frames[0].ts).toFixed(3) : 0);
console.log('errs', h.errs.slice(0, 4));
h.close(); process.exit(0);
