import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openTownHarness } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9388), width: 1280, height: 720, shotsDir: path.resolve(HERE, '../shots') });
const { ev, sleep, shot } = h;
const info = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;const stats=rt.customerSimulation.getOperatingStatistics();const cv=rt.checkoutService.getView();return JSON.stringify({time:rt.session.getTime(),op:rt.shopOperation.getState(),drain:rt.getShopDrainState(),stats,completed:cv.completedCount,completedCount:cv.completedCount,active:cv.active?{customerId:cv.active.customerId,orderId:cv.active.orderId}:null,paused:rt.session.isPaused(),pauseCount:rt.session.getPauseCount(),operator:rt.checkoutService.getOperatorId(),wallet:rt.economy.getWalletBalanceCents(),orders:rt.economy.getOrders().map(o=>({id:o.orderId,status:o.status})),editorOpen:b.exteriorEditor?.isOpen===true});})()`));
const log=[]; const note=(stage,extra={})=>{const row={stage,...extra};log.push(row);console.log(JSON.stringify(row).slice(0,1200));};
const before = await info(); note('before-closing', before);
// Same code path as the 营业管理 → “打烊（仅停止营业）” button.
const req = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const ok=b.requestShopClosing(false);return JSON.stringify({ok, op:b.getShopOperationDebugState(), paused:b.runtime.session.isPaused()});})()`));
note('closing-requested-with-active-checkout', { req, ...(await info()) });
let st = await info(); let waited=0;
while (st.op !== 'closed' && waited < 90000) {
  await sleep(1000); waited += 1000; st = await info();
  if (waited % 5000 === 0) console.log('poll', waited, JSON.stringify({op:st.op,drain:st.drain,served:st.stats.served,completed:st.completed,active:st.active,paused:st.paused}));
}
note('closed-after-inflight', { waitedMs: waited, ...st });
await shot('015e-03-closed-after-inflight');
fs.writeFileSync(path.join(HERE, 'closing-inflight-015e.json'), JSON.stringify(log, null, 1));
console.log('errs', h.errs.slice(0, 4));
h.close(); process.exit(0);
