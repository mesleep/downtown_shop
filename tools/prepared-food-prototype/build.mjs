import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import {dirname,resolve} from 'node:path';import {fileURLToPath} from 'node:url';
const dir=dirname(fileURLToPath(import.meta.url)),out=resolve(process.argv[2]??resolve(dir,'../../build/prepared-food-prototype/index.html'));mkdirSync(dirname(out),{recursive:true});
writeFileSync(out,readFileSync(resolve(dir,'template.html'),'utf8').replace('/*__CORE__*/',readFileSync(resolve(dir,'core.js'),'utf8')));console.log(out);
