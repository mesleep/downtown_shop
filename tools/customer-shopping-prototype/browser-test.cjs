/* No user profile. Run with PLAYWRIGHT_CORE and CHROME_PATH set if outside the author's test machine. */
const {chromium}=require(process.env.PLAYWRIGHT_CORE??require("node:path").join(process.env.HOME,"aiworkplace/.roottools/playwright-core"));
const {pathToFileURL}=require("node:url");const {resolve}=require("node:path");const assert=require("node:assert/strict");
const output=resolve(process.argv[2]??"build/customer-shopping-prototype"),entry=pathToFileURL(resolve(output,"index.html")).href;
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",headless:true,args:["--no-sandbox"]});
for(const [name,viewport] of [["desktop",{width:1440,height:950}],["narrow",{width:844,height:390}]]){
 const context=await browser.newContext({viewport,hasTouch:name==="narrow"});const page=await context.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));const failures=[];page.on("requestfailed",r=>failures.push(r.url()));
 await page.goto(entry);await page.waitForFunction(()=>window.shoppingPrototype);const snap=()=>page.evaluate(()=>shoppingPrototype.snapshot());assert.equal((await snap()).state.tick,0);assert.equal(await page.locator("#slots").textContent(),"18");
 await page.screenshot({path:resolve(output,name+"-initial.png"),fullPage:true});
 await page.locator("#step").click();assert.equal((await snap()).state.tick,1);
 await page.locator("#play").click();await page.waitForFunction(()=>shoppingPrototype.snapshot().state.tick>=3);await page.locator("#play").click();const stopped=(await snap()).state.tick;await page.waitForTimeout(650);assert.equal((await snap()).state.tick,stopped);
 await page.locator("#reset").click();assert.equal((await snap()).state.tick,0);
 await page.locator("#compare").click();const comparison=await page.locator("#comparison").innerText();assert.match(comparison,/21\s+9\s+28.9\s+866\s+18\s+49.9/);assert.match(comparison,/13\s+17\s+50.1\s+1504\s+20\s+46.5/);
 await page.locator("#tight").click();assert.equal((await snap()).presetName,"tight");for(let i=0;i<17;i++)await page.locator("#step").click();const live=await snap();assert.ok(live.metrics.active>0);assert.ok(live.metrics.congestion>0);assert.ok(live.metrics.shoppingNow>=2);
 await page.screenshot({path:resolve(output,name+"-live-tight.png"),fullPage:true});
 await page.locator("#finish").click();const final=await snap();assert.equal(final.state.tick,180);assert.equal(final.metrics.complete,13);assert.equal(final.metrics.abandoned,17);assert.equal(final.metrics.congestion,1504);assert.equal(final.metrics.satisfaction,46.5);assert.equal(final.metrics.satisfactionSamples,20);assert.equal(final.metrics.experienceTotal,30);
 await page.screenshot({path:resolve(output,name+"-compare.png"),fullPage:true});
 await page.locator("#open").click();
 for(let i=0;i<93;i++)await page.locator("#step").click();
 const island=(await snap()).state.customers.filter(c=>c.state==="shopping"&&c.reservation.fixtureId==="island");
 assert.ok(new Set(island.map(c=>c.reservation.face)).size>=2);
 await page.screenshot({path:resolve(output,name+"-island-different-faces.png"),fullPage:true});
 await page.locator("#selectFixture").selectOption("island");assert.match(await page.locator("#selection").innerText(),/N\/E\/S\/W/);await page.locator("#rotate").click();assert.equal((await snap()).layout.objects.find(o=>o.id==="island").rot,1);assert.equal((await snap()).state.tick,0);
 await page.locator("#selectFixture").selectOption("cold");await page.locator("#coldMode").selectOption("frozen");assert.equal((await snap()).layout.objects.find(o=>o.id==="cold").coldMode,"frozen");await page.locator("#remove").click();assert.equal((await snap()).layout.objects.some(o=>o.id==="cold"),false);
 await page.locator("#addType").selectOption("fridge");await page.locator("#add").click();assert.equal((await snap()).pending.type,"fridge");
 // Real canvas click at empty ground cell (0,4); use actual element bounding box and same isometric projection.
 await page.locator("#room").scrollIntoViewIfNeeded();const box=await page.locator("#room").boundingBox();const sx=391+(0.5-4.5)*40,sy=102+(0.5+4.5)*20;
 if(name==="narrow")await page.touchscreen.tap(box.x+sx*box.width/820,box.y+sy*box.height/490);else await page.mouse.click(box.x+sx*box.width/820,box.y+sy*box.height/490);
 assert.equal((await snap()).layout.objects.filter(o=>o.type==="fridge").length,1);
 assert.equal((await snap()).state.tick,0);await page.locator("#finish").click();assert.equal((await snap()).state.tick,180);
 assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);console.log(name,JSON.stringify({live:live.metrics,tight:final.metrics,comparison,simultaneousIslandFaces:island.map(c=>[c.id,c.reservation.face]),edited:(await snap()).metrics,pageErrors:errors,requestFailures:failures}));
 await context.close();
}
await browser.close();})().catch(e=>{console.error(e);process.exit(1)})
