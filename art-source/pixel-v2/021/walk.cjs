// Node + pngjs. Same orthographic skeleton for the six original costumes.
const fs=require('fs'),{PNG}=require('pngjs')
const outfits={
 player:['d09363','ffe0ad','674134','824431',34],
 employee:['f3e4ca','fff3db','254a57','724832',36],
 customer_student:['4d88b5','74aed0','375577','cedddb',35],
 customer_resident:['c26f42','ef9760','714632','613621',35],
 customer_frugal_resident:['aabb98','cfdbbb','645342','664432',36],
 customer_office_worker:['444768','656d95','39364c','6d4429',35]
}
const tint=(hex,v)=>hex.match(/../g).map(c=>Math.min(255,Math.round(parseInt(c,16)*v)).toString(16).padStart(2,'0')).join('')
const preview=new PNG({width:768,height:432})
for(const [index,[key,[sleeve,light,pants,shoe,neck]]] of Object.entries(outfits).entries()){
 const src=PNG.sync.read(fs.readFileSync(__dirname+'/base/'+key+'.png'))
 const out=new PNG({width:384,height:648})
 for(let col=0;col<8;col++)for(let row=0;row<=8;row++){
  const a=col*Math.PI/4,C=Math.cos(a),S=Math.sin(a)
  const beat=(row-1)*Math.PI/4, stride=row?Math.cos(beat):0,bob=row?[0,1,0,-1][(row-1)%4]:0
  const p=(l,f,y)=>[23.5+C*l-S*f,y+.31*(S*l+C*f)]
  const write=(x,y,v)=>out.data.writeUInt32BE(v,4*((row*72+y)*384+48*col+x))
  function stroke(color,r,...pts){
   for(let i=1;i<pts.length;i++){
    let [x,y]=pts[i-1],dx=pts[i][0]-x,dy=pts[i][1]-y,n=Math.ceil(Math.hypot(dx,dy))+1
    for(let j=0;j<=n;j++)for(let u=-r;u<=r;u++)for(let v=-r;v<=r;v++){
     if(u*u+v*v<=r*r+1)write(Math.round(x+j*dx/n)+u,Math.round(y+j*dy/n)+v,parseInt(color+'ff',16))
    }
   }
  }
  const dark='30201e'
  function leg(side){
   const t=side*stride,l=side*4, lift=row?Math.max(0,-side*Math.sin(beat)):0
   const foot=8*t,hip=p(l,t,50+bob),knee=p(l,4*t+4*lift,56+bob-2*lift)
   const ankle=p(l,foot,62-4*lift)
   stroke(dark,4,hip,knee,ankle);stroke(side===near?pants:tint(pants,.78),3,hip,knee,ankle)
   stroke(key==='player'?'8c5b42':pants,1,hip,knee)
   const boot=(f,y)=>p(l,foot+f,y-4*lift)
   stroke(dark,3,boot(-1,63),boot(2,63));stroke(shoe,2,boot(-1,62),boot(2,62))
   stroke(key==='customer_student'?'ffffff':'ac7750',1,boot(1,61),boot(2,61))
  }
  function arm(side){
   // Relaxed elbow outside the rib cage. On the forward swing, forearm
   // flexion brings the hand toward the centre line rather than up at the shoulder.
   const swing=-stride*side, flex=Math.max(0,swing)
   const shoulder=p(side*7.5,1.3*swing,neck+2+bob)
   const elbow=p(side*9.5,2.6*swing-1.6,neck+7.5+bob-Math.abs(swing))
   const hand=p(side*(8.9-1.2*flex),6.3*swing+1.4,neck+13.5+bob-2.3*flex-Math.abs(swing))
   const tone=side===near||Math.abs(S)<.1?1:.78
   const offset=([x,y],a,b)=>[x+a,y+b]
   stroke(dark,3,shoulder,elbow,hand)
   stroke(dark,4,shoulder,offset(elbow,0,-1))
   stroke(tint(sleeve,tone*.87),3,shoulder,offset(elbow,0,-1))
   stroke(tint(sleeve,tone),2,elbow,hand)
   stroke(tint(light,tone),2,offset(shoulder,-.5,0),offset(elbow,-.5,-2))
   stroke(tint(light,tone*.92),1,offset(elbow,0,0),offset(hand,0,-1))
   stroke(dark,3,hand,hand);stroke(tint('ce8359',tone),2,hand,hand)
   stroke(tint('ffce96',tone),1,offset(hand,-.5,-1),offset(hand,.5,0))
  }
  const near=S<0?-1:1
  const first=(S*4+C*stride*8)>0?-1:1
  leg(first);leg(-first)
  if(Math.abs(S)>.1)arm(-near)
  // Bind head, collar and original apron/backpack together at the spine.
  function copy(y0,y1){
   for(let y=y0;y<y1;y++)for(let x=0;x<48;x++){
    const v=src.data.readUInt32BE((y*384+48*col+x)*4)
    if(!(v&255))continue
    if(y>=neck && Math.abs(S)>.1 && (x-23.5)*S < -5 && y>42)continue
    if(y>=neck && (Math.abs(x-23.5)>8.5 || (y>49&&Math.abs(x-23.5)>7)))continue
    write(x,y+bob,v)
   }
  }
  copy(neck,53)
  if(Math.abs(S)<.1)arm(-near)
  arm(near);copy(0,neck)
  if(row===1||col===3&&row)PNG.bitblt(out,preview,48*col,72*row,48,72,48*(row===1?col:7+row),72*index)
 }
 fs.writeFileSync('assets/resources/art/characters/'+key+'/sheet.png',PNG.sync.write(out))
}
fs.writeFileSync(__dirname+'/poses.png',PNG.sync.write(preview))
