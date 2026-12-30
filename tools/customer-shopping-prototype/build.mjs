import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
import {buildSync} from "esbuild";
const source=dirname(fileURLToPath(import.meta.url)),out=resolve(process.argv[2]??resolve(source,"../../build/customer-shopping-prototype/index.html")),folder=dirname(out);
mkdirSync(folder,{recursive:true});
const bundle=resolve(folder,"catalog.cjs");
buildSync({entryPoints:[resolve(source,"../facility-prototype/catalog.ts")],bundle:true,platform:"node",format:"cjs",outfile:bundle,tsconfigRaw:{compilerOptions:{target:"ES2022"}}});
const original=createRequire(import.meta.url)(bundle).catalog;
const baseFridge=original.find(x=>x.id==="fridge");
const catalog=[...original.map(x=>x.id==="fridge"?{...x,name:"立式单面冷柜",displayName:"立式单面冷柜",capability:{kind:"display",temperatureModes:["chilled","frozen"],capacity:32,powerKwPlanned:.3,operatingEffect:"not-implemented"}}:x),
 {...baseFridge,id:"freezer",name:"卧式双面冷柜",displayName:"卧式双面冷柜",visualKey:"freezer",capability:{kind:"display",temperatureModes:["chilled","frozen"],capacity:40,powerKwPlanned:.45,operatingEffect:"not-implemented"}}];
const grid=readFileSync(resolve(source,"../facility-prototype/core.js"),"utf8").replace("/*__CATALOG__*/",JSON.stringify(catalog));
const core=readFileSync(resolve(source,"core.js"),"utf8");
writeFileSync(resolve(folder,"facility-core.cjs"),grid);writeFileSync(resolve(folder,"shopping-core.cjs"),core);
writeFileSync(out,readFileSync(resolve(source,"template.html"),"utf8").replace("/*__GRID__*/",()=>grid).replace("/*__CORE__*/",()=>core));
console.log(out);
