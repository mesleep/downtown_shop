const {PNG}=require('pngjs'),fs=require('fs')
const read=f=>PNG.sync.read(fs.readFileSync(__dirname+'/'+f+'.png'))
const pixel=(p,x,y)=>p.data.readUInt32BE((y*p.width+x)*4)
const save=(p,f)=>fs.writeFileSync(__dirname+'/'+f+'.png',PNG.sync.write(p))
const zoom=(p,n)=>{const q=new PNG({width:p.width*n,height:p.height*n});for(let y=0;y<q.height;y++)for(let x=0;x<q.width;x++)q.data.writeUInt32BE(pixel(p,x/n|0,y/n|0),4*(y*q.width+x));return q}
module.exports={PNG,read,pixel,save,zoom}
if(require.main===module){
const a=read('../022/021'),b=read('022'),k=new PNG({width:384,height:108})
for(let [i,p] of [a,b,read('022-coarse')].entries())PNG.bitblt(p,k,0,0,384,36,0,36*i)
save(zoom(k,3),'baseline')
for(let y=1;y<=34;y++)console.log(y,[0,1,2,3,4,5,6,7,8].map(c=>{const xs=Array.from({length:48},(_,x)=>x).filter(x=>pixel(c===8?a:b,(c===8?3:c)*48+x,y)&255);return xs.length?xs.at(-1)-xs[0]+1:0}).join(' '))
}
