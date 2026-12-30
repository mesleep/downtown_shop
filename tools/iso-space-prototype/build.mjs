import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const src=dirname(fileURLToPath(import.meta.url));
const out=resolve(process.argv[2]??resolve(src,'../../build/iso-space-prototype/index.html'));
mkdirSync(dirname(out),{recursive:true});
writeFileSync(out,readFileSync(resolve(src,'template.html'),'utf8').replace('/*__CORE__*/',readFileSync(resolve(src,'core.js'),'utf8')));
console.log(out);
