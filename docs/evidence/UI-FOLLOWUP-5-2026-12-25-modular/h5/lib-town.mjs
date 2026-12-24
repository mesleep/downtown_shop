import fs from 'node:fs';
import { connect, sleep } from '/tmp/cdp-lib.mjs';


export async function openTownHarness({ port = 9223, url = 'http://127.0.0.1:7456/', width = 1280, height = 720, shotsDir }) {
  const cdp = await connect(port, url);
  const { send, on, close } = cdp;
  const errs = [];
  await send('Runtime.enable');
  await send('Page.enable');
  on('Runtime.exceptionThrown', (p) => errs.push((p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || '').slice(0, 700)));
  await send('Emulation.clearDeviceMetricsOverride');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text || '').slice(0, 1800));
    return r.result.value;
  };
  const shot = async (name) => {
    const rect = JSON.parse(await ev(`(()=>{const c=document.querySelector('canvas').getBoundingClientRect();return JSON.stringify({x:c.x,y:c.y,w:c.width,h:c.height});})()`));
    const res = await send('Page.captureScreenshot', { format: 'png', clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h, scale: 1 } });
    const file = `${shotsDir}/${name}.png`;
    fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
    return file;
  };
  const mouseClick = async (x, y, wait = 420) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(70);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(wait);
  };
  const findLabelPoint = async (text, exact = true) => {
    const q = JSON.stringify(text);
    return JSON.parse(await ev(`(()=>{const s=cc.director.getScene();const c=document.querySelector('canvas').getBoundingClientRect();const vs=cc.view.getVisibleSize();const W=vs.width,H=vs.height;const ls=s.getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy&&${exact ? `l.string===${q}` : `l.string.includes(${q})`});if(!ls.length)return 'null';const l=ls[0];const b=l.node.getComponent('cc.UITransform').getBoundingBoxToWorld();return JSON.stringify({x:c.x+(b.x+b.width/2)*(c.width/W),y:c.y+c.height-(b.y+b.height/2)*(c.height/H),text:l.string});})()`));
  };
  const clickLabel = async (text, wait = 600, exact = true) => {
    const p = await findLabelPoint(text, exact);
    if (p === null) throw new Error(`missing label ${text}`);
    await mouseClick(p.x, p.y, wait);
    return p;
  };
  const clickNode = async (name, wait = 420) => {
    const q = JSON.stringify(name);
    const p = JSON.parse(await ev(`(()=>{const s=cc.director.getScene();const c=document.querySelector('canvas').getBoundingClientRect();const vs=cc.view.getVisibleSize();const W=vs.width,H=vs.height;let found=null;const walk=(n)=>{if(found)return;if(n.name===${q}&&n.activeInHierarchy)found=n;for(const ch of n.children||[])walk(ch);};walk(s);if(!found)return 'null';const b=found.getComponent('cc.UITransform').getBoundingBoxToWorld();return JSON.stringify({x:c.x+(b.x+b.width/2)*(c.width/W),y:c.y+c.height-(b.y+b.height/2)*(c.height/H),w:b.width,h:b.height});})()`));
    if (p === null) throw new Error(`missing node ${name}`);
    await mouseClick(p.x, p.y, wait);
    return p;
  };
  const clickWorld = async (wx, wy, wait = 500) => {
    const p = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const root=b.worldRoot?{x:b.worldRoot.position.x,y:b.worldRoot.position.y}:{x:0,y:0};const vp=b.getViewportSize();const c=document.querySelector('canvas').getBoundingClientRect();const ux=vp.width/2+root.x+${wx},uy=vp.height/2+root.y+${wy};return JSON.stringify({x:c.x+ux/vp.width*c.width,y:c.y+c.height-uy/vp.height*c.height});})()`));
    await mouseClick(p.x, p.y, wait);
    return p;
  };
  const key = async (type, code, keyName, vk) => send('Input.dispatchKeyEvent', { type, code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  const pressKey = async (code, keyName, vk, wait = 130) => {
    await key('rawKeyDown', code, keyName, vk);
    await sleep(40);
    await key('keyUp', code, keyName, vk);
    await sleep(wait);
  };
  const pressEsc = async (wait = 300) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(wait);
  };
  const regionState = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene()?.getChildByName('Canvas')?.getComponent('GameBootstrap');const rt=b?.runtime;if(!b||!rt)return JSON.stringify({ready:false});const reg=rt.navigation.getCurrentRegion();const p=rt.navigation.getLocationSnapshot();const prompt=b.debugView?.interactionPromptLabel?.string??null;const tv=b.townView;const names=tv?tv.nodes.map(n=>n.name):[];const sprites=names.filter(n=>n.startsWith('TownBase_')||n.startsWith('TownProp_')||n.startsWith('TownUpper_Interior')).map(n=>{const node=b.worldRoot?.getChildByName(n)||b.worldRoot?.getChildByName(n)?.getChildByName('Sprite');return {n,art:!!(node?.getComponent('cc.Sprite')?.spriteFrame)};});const labels=tv?b.worldRoot.getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy&&(l.string.includes('E ')||l.string.includes('回到老街')||l.string.includes('进入'))).map(l=>l.string):[];return JSON.stringify({ready:true,region:reg.id,regionName:reg.displayName,scene:cc.director.getScene()?.name??'',player:p.position,facing:p.facing,paused:rt.session.isPaused(),prompt,HudPrompt:b.debugView?.interactionPromptLabel?.string??null,doorId:tv?tv.nearbyDoorId:null,dragged:!!b.worldRoot,labels,sprites,nodeCount:names.length,worldChildren:b.worldRoot?b.worldRoot.children.map(c=>c.name):[],editor:b.exteriorEditor?.getDebugState?.()??null,menuOpen:b.saveMenuView?.isOpen?.()??false,shopOpen:b.shopUi?.isOpen?.()??false,shopModal:b.shopUi?.getActiveModal?.()??null,saveDiag:b.getLastSaveDiagnostic?.()?.status??null,layout:b.runtime.storeLayout?.exportSnapshot?.()??null,layoutDiag:rt.getStoreLayoutDiagnostics?.()??null});})()`));
  const waitFor = async (predicate, timeoutMs = 6000, interval = 120) => {
    const start = Date.now();
    let last = null;
    while (Date.now() - start < timeoutMs) {
      last = await regionState();
      if (predicate(last)) return last;
      await sleep(interval);
    }
    throw new Error(`waitFor timeout after ${timeoutMs}ms; last=${JSON.stringify(last)?.slice(0, 700)}`);
  };
  const moveTo = async (tx, ty, { tol = 7, maxMs = 9000 } = {}) => {
    const start = Date.now();
    let held = null;
    let state = await regionState();
    const stop = async () => { if (held) { await key('keyUp', held.code, held.key, held.vk); held = null; } };
    try {
      while (Date.now() - start < maxMs) {
        state = await regionState();
        if (!state.ready) break;
        const dx = tx - state.player.x;
        const dy = ty - state.player.y;
        if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) { await stop(); await sleep(120); return await regionState(); }
        let want;
        if (Math.abs(dx) > tol) want = dx > 0 ? { code: 'KeyD', key: 'd', vk: 68 } : { code: 'KeyA', key: 'a', vk: 65 };
        else want = dy > 0 ? { code: 'KeyW', key: 'w', vk: 87 } : { code: 'KeyS', key: 's', vk: 83 };
        // If one axis reached tolerance, drop it; don't move diagonally.
        if (held && (held.code !== want.code)) { await stop(); }
        if (!held) { await key('rawKeyDown', want.code, want.key, want.vk); held = want; }
        await sleep(55);
      }
      await stop();
      const last = await regionState();
      throw new Error(`moveTo(${tx},${ty}) timeout; last=${JSON.stringify(last.player)} region=${last.region}`);
    } finally { await stop(); }
  };
  const walk = async (waypoints, opts) => {
    const path = [];
    for (const [tx, ty] of waypoints) {
      const s = await moveTo(tx, ty, opts);
      path.push({ target: [tx, ty], at: s.player, region: s.region });
    }
    return path;
  };
  return { send, on, close, ev, shot, mouseClick, clickLabel, clickNode, clickWorld, key, pressKey, pressEsc, regionState, waitFor, moveTo, walk, errs, url, width, height, shotsDir, sleep };
}

export async function startNewGame(h) {
  const { ev, mouseClick, sleep, waitFor } = h;
  const activeLabels = () => ev(`JSON.stringify((cc.director.getScene()?.getComponentsInChildren('cc.Label')||[]).filter(l=>l.node.activeInHierarchy).map(l=>l.string))`);
  const clickExact = async (text, wait) => {
    const p = JSON.parse(await ev(`(()=>{const s=cc.director.getScene();const c=document.querySelector('canvas').getBoundingClientRect();const vs=cc.view.getVisibleSize();const l=s.getComponentsInChildren('cc.Label').find(l=>l.node.activeInHierarchy&&l.string===${JSON.stringify(text)});if(!l)return 'null';const b=l.node.getComponent('cc.UITransform').getBoundingBoxToWorld();return JSON.stringify({x:c.x+(b.x+b.width/2)*(c.width/vs.width),y:c.y+c.height-(b.y+b.height/2)*(c.height/vs.height)});})()`));
    if (p === null) return false;
    await mouseClick(p.x, p.y, wait);
    return true;
  };
  const hasRuntime = () => ev(`!!cc.director.getScene()?.getChildByName('Canvas')?.getComponent('GameBootstrap')?.runtime`);
  for (let a = 0; a < 8; a += 1) {
    if (await hasRuntime()) break;
    const labels = JSON.parse(await activeLabels());
    if (labels.includes('确认开始新游戏')) { await clickExact('确认开始新游戏', 1700); await sleep(300); continue; }
    if (labels.includes('开始新游戏')) { await clickExact('开始新游戏', 900); await sleep(500); continue; }
    if (labels.includes('继续游戏')) { await clickExact('继续游戏', 1400); await sleep(400); continue; }
    await sleep(350);
  }
  const state = await waitFor((s) => s.ready === true, 14000);
  await sleep(500);
  return state;
}
