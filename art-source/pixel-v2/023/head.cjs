const {PNG,read,pixel,save,zoom}=require('./inspect.cjs'),fs=require('fs')
const original=read('../022/021'),before=read('022')
const bob=r=>r?[0,1,0,-1][(r-1)%4]:0
function measure(p,newHead){
 const rows=['column,row,hairLeft,hairRight,crown,chin,width,height,bodyHeight,headPercent,skinLeft,skinRight,soleY,soleCenter']
 for(let c=0;c<8;c++)for(let r=0;r<=8;r++){
  const chin=([30,32,31,newHead?28:26,29,newHead?28:26,31,32][c])+bob(r)
  let xs=[],ys=[],skin=[],sole=[]
  for(let y=0;y<72;y++)for(let x=0;x<48;x++){
   const a=pixel(p,48*c+x,72*r+y);if(!(a&255))continue
   if(ys.at(-1)!==y)sole=[]
   sole.push(x);ys.push(y)
   if(y<=chin){xs.push(x);if(y>=18+bob(r)&&y<=25+bob(r)&&a>>>24>180)skin.push(x)}
  }
  let h=chin-ys[0]+1,H=ys.at(-1)-ys[0]+1
  rows.push([c,r,Math.min(...xs),Math.max(...xs),ys[0],chin,Math.max(...xs)-Math.min(...xs)+1,h,H,(100*h/H).toFixed(1),skin.length?Math.min(...skin):'',skin.length?Math.max(...skin):'',ys.at(-1),(sole[0]+sole.at(-1))/2].join(','))
 }
 fs.writeFileSync(__dirname+'/'+(newHead?'023':'022')+'.csv',rows.join('\n')+'\n')
}
measure(before,false)
const out=read('022')
for(let c of [3,5])for(let r=0;r<=8;r++){
 const dx=c===3?2:-2
 // Lock to 022 shoulder phase. Keep the old collar outside the jawline.
 for(let y=0;y<=28+bob(r);y++)for(let x=0;x<48;x++){
  const sy=y-bob(r)+1,sx=x-dx
  let ink=sy<0||sx<0||sx>=48?0:pixel(original,48*c+sx,sy)
  if(sy===29&&(c===3?sx>28:sx<19))ink=0
  if(sy>=28&&!ink)continue
  out.data.writeUInt32BE(ink,4*((72*r+y)*384+48*c+x))
 }
}
measure(out,true);save(out,'023')
let strip=new PNG({width:240,height:144}),all=new PNG({width:432,height:144})
for(let i=0;i<2;i++){
 PNG.bitblt(i?out:before,strip,96,0,240,72,0,i*72)
 for(let r=0;r<=8;r++)PNG.bitblt(out,all,(3+i*2)*48,r*72,48,72,r*48,i*72)
}
save(zoom(strip,4),'compare');save(zoom(all,2),'poses')
