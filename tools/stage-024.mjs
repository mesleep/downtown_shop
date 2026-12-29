import fs from "node:fs";
import ts from "typescript";
const src="tools/event-studio/", out="build/studio-024/";
fs.mkdirSync(out,{recursive:true});
for(const file of ["schema.js","styles.css","app.js","story-example.json","story.css","story.js"])
 if(fs.existsSync(src+file))fs.copyFileSync(src+file,out+file);
const js=ts.transpileModule(fs.readFileSync("assets/scripts/application/events/CharacterStory.ts","utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext}}).outputText;
const shared=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const sample=shared.validateStories(JSON.parse(fs.readFileSync(src+"story-example.json")));
fs.writeFileSync("assets/resources/events/character_stories.json",JSON.stringify(sample,null,2)+"\n");
fs.writeFileSync(out+"rules.js",js);
fs.writeFileSync(out+"index.html",fs.readFileSync(src+"index.html","utf8").replace("</head>",'<link rel="stylesheet" href="story.css"></head>').replace("</body>",'<script type="module" src="story.js"></script></body>'));
