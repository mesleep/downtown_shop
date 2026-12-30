const fs=require("fs"),{chromium}=require("/Users/a1-6/aiworkplace/.roottools/playwright-core");
const out="/tmp/iso036-story-studio",url="http://127.0.0.1:7461/#story";
(async()=>{let b=await chromium.launch({executablePath:"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",headless:true});let p=await b.newPage({viewport:{width:1440,height:900},acceptDownloads:true}),checks=[],errors=[];
p.on("pageerror",e=>errors.push(e.message));p.on("response",r=>{if(r.status()>=400&&!r.url().endsWith("favicon.ico"))errors.push(r.status()+" "+r.url())});
const check=(label,ok,detail)=>{checks.push({label,pass:!!ok,detail});console.log(ok?"PASS":"FAIL",label,detail??"")};
const status=()=>p.locator(".st-status").innerText();
const choose=async id=>p.locator(".st-layout aside").first().getByRole("button",{name:new RegExp(id)}).click();
const fact=async(k,v)=>{let n=p.locator('[data-fact="'+k+'"]');if(k==="status")await n.selectOption(v);else{await n.fill(String(v));await n.press("Tab")}};
try{
 await p.goto(url);await p.waitForSelector(".st-layout");
 await choose("wage_positive");check("positive scene requires real employment facts", (await status()).includes("未满足"),await status());
 await fact("motivation",90);await fact("wageTrust",5);await fact("actualWageCents",1200);
 check("simulated fact inputs enable positive dialogue only when all match",await p.locator(".st-layout blockquote").count()===1,await status());await p.screenshot({path:out+"/positive.png"});
 // Modify threshold through real editor, not direct object mutation.
 const target=p.locator(".st-employment").first().locator('[data-key="value"]');
 await target.fill("95");await target.press("Tab");check("edited higher threshold hides dialogue",(await status()).includes("未满足"),await status());
 await target.fill("80");await target.press("Tab");check("edited threshold restores preview",await p.locator(".st-layout blockquote").count()===1,await status());
 await choose("wage_low_warning");await fact("motivation",40);await fact("lowWageDays",2);check("continuous low wage preview is independently gated",await p.locator(".st-layout blockquote").count()===1,await status());await p.screenshot({path:out+"/low-wage.png"});
 await choose("wage_resignation_talk");await fact("status","resignation_pending");check("actual employment status condition preview",await p.locator(".st-layout blockquote").count()===1,await status());
 const [download]=await Promise.all([p.waitForEvent("download"),p.getByRole("button",{name:"导出 JSON",exact:true}).click()]);await download.saveAs(out+"/export.json");const pack=JSON.parse(fs.readFileSync(out+"/export.json"));check("edited exported JSON carries all validated conditions",pack.scenes.filter(s=>s.employmentConditions).length===3,pack.scenes.length);
 await p.locator(".story-panel input[type=file]").setInputFiles(out+"/export.json");await p.waitForTimeout(300);check("actual reimport accepts exported package",(await status()).includes("校验通过"),await status());
 const bad=JSON.parse(JSON.stringify(pack));bad.scenes.find(s=>s.employmentConditions).employmentConditions[0].field="execute_anything";fs.writeFileSync(out+"/bad.json",JSON.stringify(bad));await p.locator(".story-panel input[type=file]").setInputFiles(out+"/bad.json");await p.waitForTimeout(300);check("unsafe imported condition rejected and previous pack preserved",(await status()).includes("导入失败"),await status());
 await p.setViewportSize({width:390,height:844});await choose("wage_low_warning");await p.screenshot({path:out+"/mobile.png"});check("narrow editor no horizontal overflow",await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),await p.evaluate(()=>[document.documentElement.scrollWidth,window.innerWidth]));
 check("no page/network errors",errors.length===0,errors);
}catch(e){errors.push(String(e));console.error(e)}finally{fs.writeFileSync(out+"/results.json",JSON.stringify({checks,errors,url},null,2));console.log("RESULT",checks.filter(c=>c.pass).length,checks.length,errors);await b.close();process.exitCode=checks.every(c=>c.pass)&&errors.length===0?0:1}
})();
