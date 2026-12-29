// Stage a separate preview. Do not change the files served by port 7459.
import {copyFileSync,appendFileSync,mkdirSync} from "node:fs";
const out=new URL("../build/studio-021/",import.meta.url);
mkdirSync(out,{recursive:true});
for (const file of ["app.js","schema.js","index.html","styles.css"])
  copyFileSync(new URL("./event-studio/"+file,import.meta.url),new URL(file,out));
appendFileSync(new URL("app.js",out),`
document.addEventListener("wheel", function(event) {
  const field = document.activeElement;
  if (field instanceof HTMLInputElement && field.type === "number" && field === event.target) {
    event.preventDefault();
  }
}, {capture:true, passive:false});
`);
