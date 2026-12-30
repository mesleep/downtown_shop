const assert=require('node:assert/strict'),{test}=require('node:test'),G=require('../../build/facility-prototype/core.cjs');
test('catalog is production-backed and status explicit; 17 distinct IDs',()=>{
 assert.equal(G.catalog.length,17);assert.equal(new Set(G.catalog.map(d=>d.id)).size,17);
 const categories=new Set(G.catalog.map(d=>d.category));assert.equal(categories.size,5);
 for(const d of G.catalog){assert.ok(d.w>=1&&d.h>=1);assert.ok(Number.isInteger(d.w)&&Number.isInteger(d.h));assert.equal(d.footprint.cols,d.w);assert.equal(d.footprint.rows,d.h);assert.equal(d.runtimeRef===null,d.prototypeStatus==='planned');assert.ok(d.visualKey&&d.capability&&d.collisionPolicy);assert.ok(d.rotations.includes(0));}
 assert.equal(G.types.small.capacity,24);assert.equal(G.types.large.capacity,60);assert.equal(G.types.special.capacity,40);assert.equal(G.types.special.capability.categoryRestricted,true);assert.equal(G.types.storage.capacity,200);
});
test('each catalog entry can be placed with explicit rotated ports and actual overlap checks',()=>{
 for(const d of G.catalog){
  const s={cols:8,rows:7,entry:{x:3,y:6},doorCells:[{x:3,y:6},{x:4,y:6}],objects:[]};
  for(const rot of [0,1,2,3]){
   if(!d.rotations.includes(rot*90))continue;
   const o={id:'obj',type:d.id,x:2,y:2,rot};const v=G.candidate(s,o);assert.equal(v.ok,true,d.id+' rot '+rot);assert.equal(G.cells(o).length,d.w*d.h);
   assert.equal(G.portCells(o).length,d.servicePorts.length);
   for(const p of G.portCells(o)){assert.ok(!G.cells(o).some(c=>G.equal(c,p)));assert.ok(G.path(v.next,v.next.entry,p));}
   assert.equal(G.candidate(v.next,{...o,id:'another'}).ok,false);
  }
 }
 const large={id:'a',type:'large',x:2,y:2,rot:1};assert.deepEqual(G.size(large),{w:1,h:3});
 const island={id:'b',type:'island',x:2,y:2,rot:0};assert.equal(G.cells(island).length,4);
 assert.deepEqual(G.portCells({id:'c',type:'small',x:2,y:2,rot:0}).map(({x,y})=>[x,y]),[[2,3],[3,3]]);
 assert.deepEqual(G.portCells({id:'c',type:'small',x:2,y:2,rot:1}).map(({x,y})=>[x,y]),[[1,2],[1,3]]);
});
test('actual route is valid, door/critical service block rejected, expansion opens north row',()=>{
 const s=G.initial();assert.ok(G.validate(s).ok);assert.equal(G.workRoute(s).length,3);
 for(const r of G.workRoute(s)){assert.equal(r.steps,r.path.length-1);for(let i=1;i<r.path.length;i++){const a=r.path[i-1],b=r.path[i];assert.equal(Math.abs(a.x-b.x)+Math.abs(a.y-b.y),1);assert.equal(G.blocked(s,b.x,b.y),false);}}
 assert.equal(G.candidate(s,{id:'x',type:'plant',x:4,y:5,rot:0}).ok,false);
 const n=G.expanded(s);assert.equal(n.rows,8);assert.equal(G.expanded(n),null);assert.ok(G.validate(n).ok);assert.equal(G.validate(n).free-G.validate(s).free,8);assert.ok(G.path(n,n.entry,{x:7,y:0}));
 const sealed={cols:5,rows:5,entry:{x:2,y:4},doorCells:[{x:2,y:4}],objects:[{id:'s',type:'small',x:1,y:1,rot:0},{id:'a',type:'plant',x:1,y:2,rot:0},{id:'b',type:'plant',x:2,y:2,rot:0}]};assert.equal(G.validate(sealed).ok,false);
});
