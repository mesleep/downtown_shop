// Run from project root using Node and pngjs in the art toolchain.
// Coordinates are in the original 48 x 72 cell. +x right, +y down.
const fs = require('node:fs');
const { PNG } = require('pngjs');
const src = PNG.sync.read(fs.readFileSync(__dirname+'/before-detail.png'));
const sheet = new PNG({width:384,height:648});
src.data.copy(sheet.data);
const outline='2c1a19', hair='4a2b25', skin='f8bc8c', shade='bf7754';
const ink = hex => parseInt(hex+'ff',16);
function pose(r){
  const frame=new PNG({width:48,height:72});
  const dot=(x,y,c)=>frame.data.writeUInt32BE(ink(c),4*(y*48+x));
  const path=(c,w,...points)=>{
    for(let i=1;i<points.length;i++){
      const [x,y]=points[i-1],dx=points[i][0]-x,dy=points[i][1]-y;
      const n=Math.max(Math.abs(dx),Math.abs(dy),1);
      for(let j=0;j<=n;j++)for(let u=-w;u<=w;u++)for(let v=-w;v<=w;v++){
        if(u*u+v*v<=w*w+1)dot(Math.round(x+dx*j/n)+u,Math.round(y+dy*j/n)+v,c);
      }
    }
  };
  // heel strike, loading, passing, rise. Near leg runs on a separate track.
  const far=[[19,66],[28,61],[23,63],[20,66],[18,68],[13,68],[14,63],[19,59],[24,58]][r];
  const near=[[28,69],[17,69],[18,64],[25,61],[31,60],[32,61],[29,63],[26,67],[22,69]][r];
  const swing=[0,8,6,1,-5,-8,-6,-1,5][r];
  const lift=[0,0,1,0,-1,0,1,0,-1][r];
  const twist=Math.round(swing/4);
  const body=(x,y)=>[x,y+lift];
  function leg(front,[x,y],kneeX){
    const hip=body(front?27:20,front?51:49),k=[kneeX,Math.round((hip[1]+y-4)/2)],a=[x-1,y-5];
    path(outline,4,hip,k,a);
    path(front?'604337':'493129',3,hip,k,a);
    path(front?'825c45':'644535',1,[hip[0]+1,hip[1]],[k[0]+2,k[1]],a);
    path(outline,3,[x-2,y-3],[x+3,y-4]);
    path(front?'794534':'543229',2,[x-2,y-4],[x+3,y-5]);
    path(front?'ae6947':'854c36',1,[x+1,y-6],[x+3,y-6]);
    path('3c2522',1,[x-2,y-1],[x+4,y-2]);
  }
  function arm(front,s){
    const shoulder=body(front?29+twist:17-twist,front?36:33);
    const elbow=body(shoulder[0]+Math.round(s*.5),shoulder[1]+6-Math.round(Math.abs(s)*.25));
    const hand=body(shoulder[0]+s+2,shoulder[1]+14-Math.round(Math.abs(s)*.47)-Math.round(s*.18));
    path(outline,3,elbow,hand);
    path(shade,2,elbow,hand);
    path(skin,2,[elbow[0]+1,elbow[1]],hand);
    path(outline,4,shoulder,elbow);
    path(front?'cc936d':'986445',3,shoulder,elbow);
    path(front?'ffe0ad':'ddb182',2,[shoulder[0]+1,shoulder[1]],[elbow[0]+1,elbow[1]-1]);
    path('f9d9b7',1,[shoulder[0],shoulder[1]-1],[elbow[0],elbow[1]-2]);
  }
  arm(false,-swing);
  leg(false,far,[20,25,23,21,20,18,20,24,26][r]);
  leg(true,near,[28,25,26,30,33,32,30,28,26][r]);
  // Receding shoulder, foreshortened back and apron ties wrapping the waist.
  const line=(c,w,...p)=>path(c,w,...p.map(([x,y])=>body(x,y)));
  line(outline,8,[23,36],[23,46]);
  line('b87952',7,[23,36],[23,46]);
  line('edbb8d',6,[23,35],[23,41]);
  line('ffe1b4',3,[19,34],[26+twist,36]);
  line(outline,2,[18-twist,32],[25,44]);
  line(outline,2,[26+twist,33],[17,42]);
  line('955435',1,[18-twist,32],[25,44]);
  line('ae683d',1,[26+twist,33],[17,42]);
  line(outline,2,[16,42],[24,45],[30,44]);
  line('b1693e',1,[16,42],[24,45],[30,44]);
  line('5a3021',1,[20,44],[19-twist,51]);
  line('d18a50',0,[20,44],[19-twist,50]);
  line('713820',1,[21,45],[24-twist,52]);
  line('b36737',0,[21,45],[24-twist,51]);
  arm(true,swing);
  // One attached neck/head unit. Keep original spiky silhouette and hair shading.
  line(outline,4,[25,26],[25,30]);
  line(shade,3,[25,26],[25,30]);
  for(let y=0;y<30;y++)for(let x=0;x<46;x++){
    const c=src.data.readUInt32BE(4*(y*384+240+x));
    if(c&255)frame.data.writeUInt32BE(c,4*((y+lift)*48+x+2));
  }
  line(outline,2,[35,20],[37,22],[36,25],[32,27]);
  line(skin,1,[35,20],[37,22],[36,25],[32,27]);
  line(shade,1,[33,20],[33,25]);
  line(hair,1,[34,17],[34,22]);
  line('784630',1,[32,17],[35,19]);
  line(outline,0,[37,19],[38,21]);
  line('ffe0ac',0,[37,23],[36,24]);
  dot(35,26+lift,'dd9269');
  line(outline,2,[30,22],[31,24]);
  line(skin,1,[30,22],[30,24]);
  dot(30,23+lift,shade);
  dot(31,24+lift,shade);
  return frame;
}
for(let r=0;r<9;r++){
  const frame=pose(r);
  for(let y=0;y<72;y++)for(let x=0;x<48;x++){
    const c=frame.data.readUInt32BE(4*(y*48+x));
    sheet.data.writeUInt32BE(c,4*((72*r+y)*384+240+x));
    const leftRow=r===0?0:1+(r+3)%8;
    sheet.data.writeUInt32BE(c,4*((72*leftRow+y)*384+144+47-x));
  }
}
fs.writeFileSync(__dirname+'/candidate.png',PNG.sync.write(sheet));
