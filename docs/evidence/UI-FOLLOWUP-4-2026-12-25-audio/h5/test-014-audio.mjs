import fs from 'node:fs';
import { sleep } from '/tmp/cdp-lib.mjs';
import { openTownHarness, startNewGame } from './lib-town.mjs';

const OUT = process.cwd();
const SHOTS = `${OUT}/docs/evidence/UI-FOLLOWUP-4-2026-12-25-audio/h5/shots`;
const LOG = `${OUT}/docs/evidence/UI-FOLLOWUP-4-2026-12-25-audio/h5/audio-run.json`;
const h = await openTownHarness({ width: 1280, height: 720, shotsDir: SHOTS });
const { ev, shot, clickNode, pressKey, regionState, waitFor, walk, send, errs } = h;
const result = { startedAt: new Date().toISOString(), steps: [], errors: [], eventsSeen: [] };
const step = async (name, data) => { const entry = { name, at: new Date().toISOString(), ...data }; result.steps.push(entry); console.log('STEP', name, JSON.stringify(data).slice(0, 900)); };
const audioState = async () => { const st = JSON.parse(await ev(`(()=>{const b=cc.director.getScene()?.getChildByName('Canvas')?.getComponent('GameBootstrap');const root=cc.director.getScene()?.getChildByName('PersistentAudioRoot');return JSON.stringify({ready:!!b?.runtime,scene:cc.director.getScene()?.name,region:b?.runtime?.navigation.getCurrentRegion().id??null,player:b?.runtime?.navigation.getLocationSnapshot().position??null,paused:b?.runtime?.session.isPaused()??null,audio:b?.getAudioDebugState?.()??b?.audioManager?.getDebugState?.()??null,rootInScene:!!root,rootChildCount:root?.children?.length??0,localStorageAudio:localStorage.getItem('xiaocheng_audio_settings_v1'),saves:Object.keys(localStorage).filter(k=>k.startsWith('town_shop.save')).length});})()`)); noteEvents(st.audio); return st; };
const noteEvents = (a) => { for (const e of a?.recentEvents ?? []) { if (!result.eventsSeen.some((x) => x.event === e.event && x.atMs === e.atMs)) result.eventsSeen.push(e); } };
const checkAudio = async (label) => { const st = await audioState(); noteEvents(st.audio); if (st.audio) for (const e of st.audio.recentEvents ?? []) if (!result.eventsSeen.some((x) => x.event === e.event && x.atMs === e.atMs)) result.eventsSeen.push(e); await step(label, { region: st.region, player: st.player, paused: st.paused, rootInScene: st.rootInScene, rootChildCount: st.rootChildCount, localStorageAudio: st.localStorageAudio, audio: { ready: st.audio?.ready, unlocked: st.audio?.unlocked, enabled: st.audio?.enabled, bgmIntendedPlaying: st.audio?.bgmIntendedPlaying, bgmActualPlaying: st.audio?.bgmActualPlaying, bgmCurrentTime: Number((st.audio?.bgmCurrentTime ?? 0).toFixed(3)), bgmStartCount: st.audio?.bgmStartCount, bgmResumeCount: st.audio?.bgmResumeCount, bgmPauseCount: st.audio?.bgmPauseCount, sfxPlayCount: st.audio?.sfxPlayCount, loadedClipCount: st.audio?.loadedClipCount, missingClipPaths: st.audio?.missingClipPaths, runtimePaused: st.audio?.runtimePaused, documentHidden: st.audio?.documentHidden, lastEvent: st.audio?.lastEvent } }); return st; };
const hudBBoxes = async () => JSON.parse(await ev(`(()=>{const s=cc.director.getScene();const b=s?.getChildByName('Canvas')?.getComponent('GameBootstrap');const vp=b?.getViewportSize?.()??{width:1280,height:720};const find=(n)=>{let f=null;const w=(x)=>{if(f)return;if(x.name===n&&x.activeInHierarchy)f=x;for(const c of x.children||[])w(c);};w(s);if(!f)return null;const bb=f.getComponent('cc.UITransform')?.getBoundingBoxToWorld();return bb?{x:bb.x,y:bb.y,w:bb.width,h:bb.height}:null;};const sound=find('HudSoundToggle'),pause=find('PauseButton');return JSON.stringify({vp,sound,pause,label:s?.getComponentsInChildren('cc.Label').find(l=>l.node.activeInHierarchy&&l.node.name==='HudSoundToggle')?.string??null});})()`));

try {
  await send('Emulation.clearDeviceMetricsOverride');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:7456/' });
  await sleep(5000);
  await send('Page.bringToFront');
  await sleep(400);
  // 1. Title before any gesture: loaded but NOT auto-playing (H5 autoplay policy)
  let st = await audioState();
  await shot('audio-01-title-no-autoplay-before-gesture');
  await step('title-before-gesture', { audio: st.audio ? { ready: st.audio.ready, unlocked: st.audio.unlocked, enabled: st.audio.enabled, bgmIntendedPlaying: st.audio.bgmIntendedPlaying, bgmActualPlaying: st.audio.bgmActualPlaying, bgmCurrentTime: st.audio.bgmCurrentTime, bgmStartCount: st.audio.bgmStartCount, loadedClipCount: st.audio.loadedClipCount, missingClipPaths: st.audio.missingClipPaths, rootInScene: st.rootInScene, rootChildCount: st.rootChildCount } : null });
  if (st.audio?.unlocked !== false || st.audio?.bgmActualPlaying !== false || st.audio?.loadedClipCount !== 9) throw new Error('title state must be loaded=9, unlocked=false, bgmActualPlaying=false before gesture');
  // 2. Start new game via real click → unlock + BGM starts and advances
  st = await startNewGame(h);
  await sleep(1400);
  const playing1 = await checkAudio('after-start-new-game');
  if (playing1.audio?.bgmActualPlaying !== true || playing1.audio?.bgmStartCount !== 1 || playing1.audio?.unlocked !== true) throw new Error('BGM did not start after start-game gesture');
  if (playing1.audio?.loadedClipCount !== 9 || playing1.audio?.missingClipPaths?.length !== 0) throw new Error('audio clips missing');
  const t1 = playing1.audio.bgmCurrentTime;
  await sleep(750);
  const playing2 = await checkAudio('bgm-advancing-1');
  const t2 = playing2.audio.bgmCurrentTime;
  if (!(t2 - t1 > 0.35)) throw new Error(`BGM time did not advance: ${t1} -> ${t2}`);
  await shot('audio-02-shop-playing-hud-sound-on');
  const hud720 = await hudBBoxes();
  await step('hud-sound-button-720', hud720);

  // 3. Real HUD clicks: 店面 open → ui.click; cancel → ui.cancel; blocked remove → ui.blocked
  const beforeClicks = (await audioState()).audio;
  await clickNode('HudShopExteriorToggle', 750);
  let ed = await audioState();
  await shot('audio-03-editor-open-with-sound-hud');
  await step('hud-editor-open-ui-click', { lastEvent: ed.audio.lastEvent, sfxPlayCount: ed.audio.sfxPlayCount, bgmActualPlaying: ed.audio.bgmActualPlaying, paused: ed.paused }); // editor pauses runtime → BGM pauses
  await clickNode('ExteriorRemove', 450);
  let errSt = await audioState();
  await step('editor-remove-none-ui-blocked', { lastEvent: errSt.audio.lastEvent, pawn: errSt.player });
  await clickNode('ExteriorCancel', 650);
  let afterCancel = await audioState();
  await step('hud-editor-cancel-ui-cancel', { lastEvent: afterCancel.audio.lastEvent, paused: afterCancel.paused, bgmActualPlaying: afterCancel.audio.bgmActualPlaying });
  if (!afterCancel.audio.recentEvents.some((e) => e.event === 'ui.click' && e.accepted && e.sfxId === 'ui_click')) throw new Error('ui.click event not observed');
  if (!afterCancel.audio.recentEvents.some((e) => e.event === 'ui.blocked' && e.sfxId === 'ui_error')) throw new Error('ui.blocked event not observed');
  if (!afterCancel.audio.recentEvents.some((e) => e.event === 'ui.cancel' && e.sfxId === 'ui_cancel')) throw new Error('ui.cancel event not observed');

  // 4. Real door E → door.enter + BGM continuous across scene (no restart)
  // Walk next to shop interior return door then press E.
  await walk([[480, 122]], { tol: 5, maxMs: 5000 });
  const beforeDoor = await audioState();
  await pressKey('KeyE', 'e', 69, 1700);
  st = await waitFor((x) => x.ready && x.region === 'scene_old_street', 6500);
  await sleep(800);
  const afterDoor = await audioState();
  await shot('audio-04-street-bgm-continuous-after-door');
  await step('door-enter-and-scene-continuity', { region: afterDoor.region, player: afterDoor.player, rootInScene: afterDoor.rootInScene, rootChildCount: afterDoor.rootChildCount, beforeStartCount: beforeDoor.audio.bgmStartCount, startCount: afterDoor.audio.bgmStartCount, beforeTime: Number(beforeDoor.audio.bgmCurrentTime.toFixed(3)), afterTime: Number(afterDoor.audio.bgmCurrentTime.toFixed(3)), bgmActualPlaying: afterDoor.audio.bgmActualPlaying, lastEvent: afterDoor.audio.lastEvent });
  if (afterDoor.audio.bgmStartCount !== 1) throw new Error('BGM restarted on scene switch');
  if (afterDoor.audio.bgmActualPlaying !== true || afterDoor.audio.bgmCurrentTime <= beforeDoor.audio.bgmCurrentTime) throw new Error('BGM not continuing across scene switch');
  if (!afterDoor.audio.recentEvents.some((e) => e.event === 'door.enter' && e.accepted)) throw new Error('door.enter SFX not observed');

  // 5. Walk to wholesale door → enter market; verify BGM continuity + door.enter
  await walk([[704, 720], [1024, 720], [1024, 300], [1344, 300], [1344, 392]], { tol: 7, maxMs: 11000 });
  const beforeMarket = await audioState();
  await h.clickWorld(1344, 456, 1700);
  await waitFor((x) => x.ready && x.region === 'scene_market', 6500);
  await sleep(850);
  const marketSt = await audioState();
  await shot('audio-05-market-bgm-continuous');
  await step('market-continuity', { region: marketSt.region, player: marketSt.player, startCount: marketSt.audio.bgmStartCount, beforeTime: Number(beforeMarket.audio.bgmCurrentTime.toFixed(3)), afterTime: Number(marketSt.audio.bgmCurrentTime.toFixed(3)), bgmActualPlaying: marketSt.audio.bgmActualPlaying, rootInScene: marketSt.rootInScene, rootChildCount: marketSt.rootChildCount, recentEvents: marketSt.audio.recentEvents.slice(-3) });
  if (marketSt.audio.bgmStartCount !== 1 || marketSt.audio.bgmActualPlaying !== true) throw new Error('BGM should stay same instance in market');

  // 6. Procurement modal via controller (same path as counter click) → BGM pauses with modal; purchase.complete SFX; close → resumes without restart
  const purchase = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const ui=b.shopUi;const opened=ui.openPurchase('supplier_market');const selected=ui.selectPurchaseItem('item_bottled_water');const qty=ui.setPurchaseQuantity('item_bottled_water',1);const submitted=ui.submitPurchase();return JSON.stringify({opened,selected,qty,submitted,feedback:ui.getFeedback()?.message,paused:b.runtime.session.isPaused()});})()`));
  await sleep(250);
  const modalAudio = await audioState();
  await step('purchase-modal-paused-bgm', { purchase, paused: modalAudio.paused, bgmActualPlaying: modalAudio.audio.bgmActualPlaying, bgmStartCount: modalAudio.audio.bgmStartCount, bgmPauseCount: modalAudio.audio.bgmPauseCount, lastEvent: modalAudio.audio.lastEvent });
  await shot('audio-06-purchase-modal-sfx');
  if (!purchase.submitted) throw new Error('purchase submit failed: ' + JSON.stringify(purchase));
  if (modalAudio.audio.bgmActualPlaying !== false) throw new Error('BGM should pause while modal/session paused');
  if (!modalAudio.audio.recentEvents.some((e) => e.event === 'purchase.complete' && e.accepted && e.sfxId === 'purchase_done')) throw new Error('purchase.complete SFX missing');
  // Close via Esc key (real key path) → closeShopModal → controller cancel sound, BGM resumes
  await pressKey('Escape', 'Escape', 27, 850);
  const afterModal = await audioState();
  await step('purchase-modal-close-resumed', { paused: afterModal.paused, bgmActualPlaying: afterModal.audio.bgmActualPlaying, bgmStartCount: afterModal.audio.bgmStartCount, bgmPauseCount: afterModal.audio.bgmPauseCount, currentTime: Number(afterModal.audio.bgmCurrentTime.toFixed(3)), lastEvent: afterModal.audio.lastEvent });
  if (afterModal.audio.bgmStartCount !== 1 || afterModal.audio.bgmActualPlaying !== true) throw new Error('BGM should resume (not restart) after modal close');

  // 7. Restock via controller (shelf modal) → restock.complete
  const restock = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const ui=b.shopUi;const opened=ui.openShelf('shop_shelf_snacks');const selected=ui.selectShelfItem('item_bottled_water');const qty=ui.setShelfQuantity(1);const submitted=ui.restockSelected();const fb=ui.getFeedback()?.message;ui.closeModal();return JSON.stringify({opened,selected,qty,submitted,fb,paused:b.runtime.session.isPaused()});})()`));
  await sleep(700);
  const restockSt = await audioState();
  await shot('audio-07-market-sfx-restocked');
  await step('restock-complete-sfx', { restock, bgmActualPlaying: restockSt.audio.bgmActualPlaying, startCount: restockSt.audio.bgmStartCount, lastEvent: restockSt.audio.lastEvent, recentEvents: restockSt.audio.recentEvents.slice(-4) });
  if (!restock.submitted) throw new Error('restock failed: ' + JSON.stringify(restock));
  if (!restockSt.audio.recentEvents.some((e) => e.event === 'restock.complete' && e.accepted)) throw new Error('restock.complete SFX missing');

  // 8. checkout.complete SFX path smoke (same GameBootstrap emitter used by real checkout completion observer; full checkout flow is covered by existing checkout H5 suite)
  const coinResp = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const before=b.getAudioDebugState().sfxPlayCount;b.emitSpecialAudio('checkout.complete');const a=b.getAudioDebugState();const playing=a.sfxSourceStates.filter(s=>s.playing).map(s=>s.clip);return JSON.stringify({before,after:a.sfxPlayCount,lastEvent:a.lastEvent,playing});})()`));
  await sleep(150);
  const coinSt = await audioState();
  await step('checkout-complete-cash-coin', { coinResp, lastEvent: coinSt.audio.lastEvent });
  if (coinResp.after <= coinResp.before) throw new Error('checkout.complete cash_coin did not play');
  if (coinSt.audio.lastEvent?.event !== 'checkout.complete' || coinSt.audio.lastEvent?.sfxId !== 'cash_coin') throw new Error('checkout.complete event mapping mismatch');

  // 9. Manual pause/resume via Space: BGM pauses without reset and resumes from position; HUD/UI SFX still allowed
  const beforePause = await audioState();
  await pressKey('Space', ' ', 32, 450);
  const pausedSt = await audioState();
  await sleep(550);
  const pausedLater = await audioState();
  await step('manual-pause-bgm', { paused: pausedSt.paused, bgmActualPlaying: pausedSt.audio.bgmActualPlaying, t1: Number(pausedSt.audio.bgmCurrentTime.toFixed(3)), t2: Number(pausedLater.audio.bgmCurrentTime.toFixed(3)), startCount: pausedSt.audio.bgmStartCount });
  if (pausedSt.paused !== true || pausedSt.audio.bgmActualPlaying !== false) throw new Error('BGM did not pause with Space');
  if (Math.abs(pausedLater.audio.bgmCurrentTime - pausedSt.audio.bgmCurrentTime) > 0.12) throw new Error('BGM time moved while paused');
  await pressKey('Space', ' ', 32, 650);
  const resumedSt = await audioState();
  await step('manual-resume-bgm', { paused: resumedSt.paused, bgmActualPlaying: resumedSt.audio.bgmActualPlaying, beforePauseTime: Number(beforePause.audio.bgmCurrentTime.toFixed(3)), resumedTime: Number(resumedSt.audio.bgmCurrentTime.toFixed(3)), startCount: resumedSt.audio.bgmStartCount });
  if (resumedSt.paused !== false || resumedSt.audio.bgmActualPlaying !== true || resumedSt.audio.bgmStartCount !== 1) throw new Error('BGM did not resume without restart');

  // 10. Page hidden/visible simulation via document.visibilityState override + visibilitychange
  const hiddenSt = JSON.parse(await ev(`(async()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});document.dispatchEvent(new Event('visibilitychange'));await new Promise(r=>setTimeout(r,450));const a=b.getAudioDebugState();return JSON.stringify({documentHidden:a.documentHidden,bgmActualPlaying:a.bgmActualPlaying,pauseCount:a.bgmPauseCount});})()`));
  const visibleSt = JSON.parse(await ev(`(async()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));await new Promise(r=>setTimeout(r,650));const a=b.getAudioDebugState();return JSON.stringify({documentHidden:a.documentHidden,bgmActualPlaying:a.bgmActualPlaying,currentTime:Number(a.bgmCurrentTime.toFixed(3)),startCount:a.bgmStartCount});})()`));
  await step('page-hidden-visible', { hiddenSt, visibleSt });
  if (hiddenSt.documentHidden !== true || hiddenSt.bgmActualPlaying !== false) throw new Error('BGM did not pause when document hidden');
  if (visibleSt.documentHidden !== false || visibleSt.bgmActualPlaying !== true) throw new Error('BGM did not resume when visible');

  // 11. HUD sound toggle: mute pauses BGM + saves localStorage + blocks SFX; reload → still muted; click again unmute + resume
  const beforeMute = await audioState();
  await clickNode('HudSoundToggle', 600);
  const muted = await audioState();
  await shot('audio-08-hud-muted-sound-off');
  const hudMuted = await hudBBoxes();
  await step('hud-toggle-mute', { before: { enabled: beforeMute.audio.enabled, bgmActualPlaying: beforeMute.audio.bgmActualPlaying, sfxPlayCount: beforeMute.audio.sfxPlayCount }, after: { enabled: muted.audio.enabled, bgmActualPlaying: muted.audio.bgmActualPlaying, bgmPauseCount: muted.audio.bgmPauseCount, sfxPlayCount: muted.audio.sfxPlayCount, lastEvent: muted.audio.lastEvent, localStorageAudio: muted.localStorageAudio, label: hudMuted.label } });
  if (muted.audio.enabled !== false || muted.audio.bgmActualPlaying !== false) throw new Error('mute did not stop BGM');
  if (!muted.localStorageAudio?.includes('"enabled":false')) throw new Error('audio settings not persisted: ' + muted.localStorageAudio);
  if (hudMuted.label !== '♪ 关') throw new Error('HUD label not updated to muted: ' + hudMuted.label);
  const mutedSfxBefore = muted.audio.sfxPlayCount;
  await clickNode('HudShopExteriorToggle', 650);
  await clickNode('ExteriorCancel', 550);
  const mutedAfterUi = await audioState();
  await step('muted-blocks-sfx', { sfxBefore: mutedSfxBefore, sfxAfter: mutedAfterUi.audio.sfxPlayCount, enabled: mutedAfterUi.audio.enabled, localStorageAudio: mutedAfterUi.localStorageAudio });
  if (mutedAfterUi.audio.sfxPlayCount !== mutedSfxBefore) throw new Error('SFX should not play while muted');

  // Reload page → continue → muted state persists
  await send('Page.navigate', { url: 'http://127.0.0.1:7456/' });
  await sleep(5000);
  await send('Page.bringToFront');
  await sleep(400);
  await h.clickLabel('继续游戏', 1900);
  await waitFor((x) => x.ready === true, 10000);
  await sleep(900);
  const afterReloadMuted = await audioState();
  const hudReloadMuted = await hudBBoxes();
  await shot('audio-09-after-reload-muted-persisted');
  await step('reload-muted-persisted', { region: afterReloadMuted.region, player: afterReloadMuted.player, enabled: afterReloadMuted.audio.enabled, bgmActualPlaying: afterReloadMuted.audio.bgmActualPlaying, bgmIntendedPlaying: afterReloadMuted.audio.bgmIntendedPlaying, unlocked: afterReloadMuted.audio.unlocked, loadedClipCount: afterReloadMuted.audio.loadedClipCount, label: hudReloadMuted.label, localStorageAudio: afterReloadMuted.localStorageAudio, startCount: afterReloadMuted.audio.bgmStartCount });
  if (afterReloadMuted.audio.enabled !== false || afterReloadMuted.audio.bgmActualPlaying !== false || hudReloadMuted.label !== '♪ 关') throw new Error('muted setting did not persist after reload');

  // Click sound HUD → enabled, svg confirm, BGM starts; then verify BGM advancing
  await clickNode('HudSoundToggle', 800);
  const unmuted = await audioState();
  const hudUnmuted = await hudBBoxes();
  await shot('audio-10-unmuted-resumed-sound-on');
  await sleep(700);
  const unmuted2 = await audioState();
  await step('unmute-resumes', { enabled: unmuted.audio.enabled, bgmActualPlaying: unmuted.audio.bgmActualPlaying, bgmStartCount: unmuted.audio.bgmStartCount, t1: Number(unmuted.audio.bgmCurrentTime.toFixed(3)), t2: Number(unmuted2.audio.bgmCurrentTime.toFixed(3)), label: hudUnmuted.label, localStorageAudio: unmuted.localStorageAudio, lastEvent: unmuted.audio.lastEvent });
  if (unmuted.audio.enabled !== true || unmuted.audio.bgmActualPlaying !== true || hudUnmuted.label !== '♪ 开') throw new Error('unmute did not resume BGM/label');
  if (!(unmuted2.audio.bgmCurrentTime - unmuted.audio.bgmCurrentTime > 0.25)) throw new Error('BGM not advancing after unmute');

  // 12. Compact 1280x559: reload → continue; HUD sound button visible/inside and not overlapping pause box; screenshot
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 559, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:7456/' });
  await sleep(5000);
  await send('Page.bringToFront');
  await sleep(350);
  await h.clickLabel('继续游戏', 1900);
  await waitFor((x) => x.ready === true, 10000);
  await sleep(1000);
  const compact = await audioState();
  const hudCompact = await hudBBoxes();
  await shot('audio-11-compact-559-hud-sound');
  await step('compact-559-hud', { viewport: hudCompact.vp, sound: hudCompact.sound, pause: hudCompact.pause, label: hudCompact.label, enabled: compact.audio.enabled, bgmActualPlaying: compact.audio.bgmActualPlaying, region: compact.region });
  if (hudCompact.sound === null) throw new Error('HUD sound button missing in compact');
  if (hudCompact.sound.x < 0 || hudCompact.sound.x + hudCompact.sound.w > hudCompact.vp.width) throw new Error('HUD sound button outside viewport');
  if (hudCompact.pause && hudCompact.sound.x < hudCompact.pause.x + hudCompact.pause.w) throw new Error('HUD sound button overlaps pause box');

  // 13. Ensure all 8 audio events were exercised in H5 (checkout.complete via GameBootstrap emitter smoke)
  for (const e of ['ui.click', 'ui.confirm', 'ui.cancel', 'ui.blocked', 'door.enter', 'purchase.complete', 'restock.complete', 'checkout.complete']) {
    if (!result.eventsSeen.some((x) => x.event === e && x.accepted)) throw new Error('missing H5 event coverage: ' + e);
  }
  await step('all-events-covered', { events: [...new Set(result.eventsSeen.filter((e) => e.accepted).map((e) => e.event))] });
  result.ok = true;
} catch (e) {
  result.ok = false;
  result.error = String(e?.stack ?? e).slice(0, 3000);
  console.error('FAILED', result.error);
  try { await shot('audio-failure'); } catch { /* ignore */ }
} finally {
  result.eventsSeen = result.eventsSeen.filter((e) => e.accepted).map((e) => ({ event: e.event, sfxId: e.sfxId, atMs: e.atMs, slot: e.slot }));
  result.errors = errs.slice(0, 20);
  result.finishedAt = new Date().toISOString();
  fs.writeFileSync(LOG, JSON.stringify(result, null, 2));
  h.close();
  process.exit(result.ok ? 0 : 1);
}
