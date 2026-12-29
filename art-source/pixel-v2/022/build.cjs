// Run with node + pngjs. Game atlas coordinates use the sole, not the centre of the hair.
const fs=require('fs'),{PNG}=require('pngjs')
const read=f=>PNG.sync.read(fs.readFileSync(__dirname+'/'+f))
const save=(f,p)=>fs.writeFileSync(__dirname+'/'+f,PNG.sync.write(p))
const ref=read('小城有间店-斜向姿态参考.png'), sheet=read('021.png')
const pix=(p,x,y)=>x>=0&&x<p.width&&y>=0&&y<p.height?p.data.readUInt32BE(4*(p.width*y+x)):0
const put=(p,x,y,v)=>p.data.writeUInt32BE(v,4*(p.width*y+x))
function crop(cx,top){
 const p=new PNG({width:48,height:72})
 for(let y=0;y<72;y++)for(let x=0;x<48;x++){
  const rgb=[0,0,0];let n=0
  for(let i=0;i<6;i++)for(let j=0;j<6;j++){
   let v=pix(ref,cx+(x-24)*6+i,top+(y-3)*6+j)
   const r=v>>>24,g=v>>>16&255,b=v>>>8&255
   if(r>202&&g>190&&b>170&&r-b<60)continue
   n++;rgb[0]+=r;rgb[1]+=g;rgb[2]+=b
  }
  if(n>=16)put(p,x,y,rgb.reduce((s,c)=>s*256+Math.round(c/n),0)*256+255)
 }
 return p
}
const keys=[[348,766,1182],[350,762,1176]].map((centres,d)=>centres.map(cx=>crop(cx,d?545:47)))
function zoom(p,z){let a=new PNG({width:p.width*z,height:p.height*z});for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++)put(a,x,y,pix(p,Math.floor(x/z),Math.floor(y/z)));return a}
const k=new PNG({width:144,height:144});keys.forEach((a,d)=>a.forEach((p,i)=>PNG.bitblt(p,k,0,0,48,72,i*48,d*72)))
save('keys.png',zoom(k,4))
// Work in a forward-left coordinate system. Body, collar and head stay bound.
// The near leg leads on phase 0. Swap the near limb on the opposite view.
const poses=new PNG({width:432,height:144})
for(let d=0;d<2;d++)for(let r=0;r<=8;r++){
 const phase=(r-1+4*d)%8, flip=x=>d?47-x:x
 const sample=(i,x,y)=>pix(keys[d][i],flip(x),y)
 const f=new PNG({width:48,height:72})
 const dot=(x,y,v)=>{if(v)put(f,flip(x),y,v)}
 if(!r)PNG.bitblt(keys[d][0],f,0,0,48,72,0,0)
 else {
  const bob=[0,1,0,-1][phase%4]
  const stride=[1,.65,0,-.65,-1,-.65,0,.65][phase]
  const line=(a,b,w,color)=>{
   for(let n=0;n<=16;n++)for(let dx=-w;dx<=w;dx++)for(let dy=-w;dy<=w;dy++)
    if(dx*dx+dy*dy<=w*w+1)dot(Math.round(a[0]+(b[0]-a[0])*n/16)+dx,Math.round(a[1]+(b[1]-a[1])*n/16)+dy,color)
  }
  // Re-use the approved leading, trailing and standing boot pixels on two
  // perspective tracks. The passing foot clears the ground by four pixels.
  function leg(near){
   const t=(phase+(near?0:4))%8
   const along=[5,3,0,-3,-5,-4,0,4][t], lift=[0,0,0,0,0,3,4,2][t]
   const x=(near?22:26)-along,y=(near?66:64)-Math.round(along*.33)-lift
   const hip=[near?22:26,50+bob],knee=[Math.round((hip[0]+x)/2)-Math.round(lift/2),56+bob-lift],ankle=[x,y-6]
   for(const [w,c] of [[4,0x361e1aff],[3,near?0x774c3bff:0x593931ff],[1,near?0x93604aff:0x704537ff]]){
    line(hip,knee,w,c);line(knee,ankle,w,c)
   }
   const leading=t===0||t===1||t===7, back=t>=3&&t<=5
   const i=leading?1:back?(t===5?2:1):0
   const cx=leading?(d?18:17):back?(i===2?26:27):(near?20:27)
   const bottom=leading?(d?61:63):back?67:66
   line([x-2,y-3],[x+2,y-3],2,0x422920ff)
   for(let v=-6;v<=0;v++)for(let u=-5;u<=5;u++){
    if(leading&&u>=4&&v<-3||back&&u<=-4&&v<-3||!i&&Math.abs(u)>3)continue
    dot(x+u,y+v,sample(i,cx+u,bottom+v))
   }
  }
  leg(false);leg(true)
  // Second reference has the longer apron silhouette, third shows the
  // heel lift. Use the neutral arm as it crosses the body on the back swing.
  const key=[2,2,0,1,1,1,0,2][phase]
  for(let y=0;y<=52;y++)for(let x=0;x<48;x++){
   let v=sample(key,x,y)
   if(y>=41&&y<=50&&x<19&&stride>0){
    const bend=Math.round(stride*Math.min(2,(y-41)*.3))
    v=sample(0,x-bend,y+Math.round(stride*1.5))
   }
   if(y>=40&&y<50&&x>=19&&x<=21&&stride>0){
    const a=sample(0,x-Math.round(stride*2),y+1)
    if(a&&x<19+Math.round(stride*2))v=a
   }
   dot(x,y+bob,v)
  }
 }
 PNG.bitblt(f,poses,0,0,48,72,r*48,d*72)
 PNG.bitblt(f,sheet,0,0,48,72,(3+2*d)*48,r*72)
}
save('poses.png',zoom(poses,3));save('candidate.png',sheet)
