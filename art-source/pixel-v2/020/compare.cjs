const fs=require('node:fs'),{PNG}=require('pngjs');
const out=new PNG({width:9*48*3,height:4*72*3});
for(const [i,name] of process.argv.slice(2).entries()){
 const a=PNG.sync.read(fs.readFileSync(name));
 for(let r=0;r<9;r++)for(let j=0;j<2;j++)for(let y=0;y<216;y++)for(let x=0;x<144;x++){
 const c=a.data.readUInt32BE(4*((r*72+Math.floor(y/3))*384+48*(3+j*2)+Math.floor(x/3)));
 out.data.writeUInt32BE(c,4*((216*(2*i+j)+y)*out.width+r*144+x))
 }}
fs.writeFileSync('/tmp/gait020.png',PNG.sync.write(out))
