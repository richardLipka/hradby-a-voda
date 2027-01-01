/**
 * Zkušební model střelby k docs/jednotky.md: 500 bojů pro každou dvojici, výsledek je pokaždé stejný. Hra ho nepoužívá.
 * Spuštění: node docs/jednotky-model.mjs
 */
let seed=1; const rnd=()=>{ seed=Math.imul(seed^(seed>>>15),0x2c1b3c6d)+0x9e3779b9|0; let t=seed; t^=t>>>12; t=Math.imul(t,0x297a2d39); t^=t>>>15; return (t>>>0)/4294967296; };
const cl=(a,b,x)=>Math.max(a,Math.min(b,x));
const K={
 luk:{hp:[50,53,56,59,62],zbroj:[0,0,1,2,3],mir:[.50,.54,.58,.62,.66],dosah:[7,7.25,7.5,7.75,8],dava:[12,12,12,13,13],pruraz:[0,0,1,1,2],nab:[2.0,1.95,1.9,1.8,1.7],mireni:.6},
 kuse:{hp:[50,53,56,59,62],zbroj:[2,3,3,4,5],mir:[.62,.65,.68,.71,.74],dosah:[7,7.25,7.5,7.75,8],dava:[24,24,25,26,27],pruraz:[4,4,5,5,6],nab:[6.0,5.8,5.6,5.3,5.0],mireni:.8}};
const H=.38;
// kryt: hm = vyska zubu, hs = vyska parapetu, s = odstup od nej
const kryt=(k,slope,mir)=>k?cl(0,k.max??.9,((mir?k.hs:k.hm)-k.s*slope)/H):0;
const TYP={nic:null,ted:{hm:.12,hs:.0,s:.14},zub:{hm:.30,hs:.10,s:.14},zadni:{hm:.32,hs:.17,s:.14},zabradli:{hm:.10,hs:.10,s:.14,max:.3},strecha:{hm:.13,hs:.13,s:.2},strilna:{hm:.38,hs:.33,s:.1}};
const sance=(a,b,d,mir)=>{ const dh=a.y-b.y; const r=a.k.dosah[a.u]+(dh>0?Math.min(2.5,dh*.4):Math.max(-.6,dh*.2)); if(d>r) return 0; const slope=(a.y+.27-(b.y+.2))/d; return cl(.03,.95,a.k.mir[a.u]*(1-.5*(d/r)**2)*(1-kryt(TYP[b.t],slope,mir))); };
const mk=(o)=>Array.from({length:o.n??9},()=>({k:K[o.j??'luk'],u:(o.u??1)-1,y:o.y??0,t:o.t??'nic',hp:K[o.j??'luk'].hp[(o.u??1)-1],faze:0,cas:rnd()*2}));
function boj(A,B,d,max=240){ const [a,b]=[mk(A),mk(B)]; let t=0; const dt=.1;
 for(;t<max;t+=dt){ for(const [x,z] of [[a,b],[b,a]]) for(const u of x){ if(u.hp<=0) continue; u.cas-=dt; if(u.cas>0) continue; if(u.faze===0){u.faze=1;u.cas=u.k.mireni;continue;} u.faze=0;u.cas=u.k.nab[u.u]; const c=z.filter(q=>q.hp>0); if(!c.length) continue; const q=c[Math.floor(rnd()*Math.min(c.length,5))]; if(rnd()<sance(u,q,d,q.faze===1)) q.hp-=Math.max(2,u.k.dava[u.u]-Math.max(0,q.k.zbroj[q.u]-u.k.pruraz[u.u])*1.5); }
  const [n,m]=[a.filter(u=>u.hp>0).length,b.filter(u=>u.hp>0).length]; if(!n||!m) return [n>0?1:0,n,m,t]; }
 return [.5,a.filter(u=>u.hp>0).length,b.filter(u=>u.hp>0).length,t]; }
const P=(jm,A,B,d)=>{ const r=[0,0,0,0]; const N=500; for(let i=0;i<N;i++) boj(A,B,d).forEach((v,k)=>r[k]+=v/N); console.log(`${jm.padEnd(52)} výhra ${(r[0]*100).toFixed(0).padStart(3)} %  zbude ${r[1].toFixed(1)}:${r[2].toFixed(1)}  ${r[3].toFixed(0)} s`); };
P('9 lučištníků : 9 na rovině, 5 čtverců',{},{},5);
for(const t of ['ted','zub','zadni','strilna']) P(`9 na hradbě (1,0; ${t}) : 9 dole`,{y:1,t},{},5);
P('9 na hradbě zub : 14 dole',{y:1,t:'zub'},{n:14},5);
P('9 na hradbě zub : 18 dole',{y:1,t:'zub'},{n:18},5);
P('9 na hradbě zub : 27 dole',{y:1,t:'zub'},{n:27},5);
P('9 na kopci 1,5 bez krytu : 9 dole',{y:1.5},{},5);
P('9 na kopci 3 bez krytu : 9 dole',{y:3},{},7);
P('4 na věži 2,5 zub : 9 dole',{n:4,y:2.5,t:'zub'},{},6);
P('9 na hradbě zub : 9 na kopci 3',{y:1,t:'zub'},{y:3},5);
P('9 na střeše 1,3 : 9 dole',{y:1.3,t:'strecha'},{},5);
P('9 kušičníků : 9 lučištníků rovina',{j:'kuse'},{},5);
P('9 kuš. dole : 9 luč. na hradbě zub',{j:'kuse'},{y:1,t:'zub'},5);
P('9 kuš. na hradbě zub : 9 luč. dole',{j:'kuse',y:1,t:'zub'},{},5);
P('9 kuš. : 9 luč. úr. 5',{j:'kuse',u:5},{u:5},5);
for(const u of [2,3,4,5]) P(`9 luč. úr. ${u} : 9 luč. úr. 1`,{u},{},5);
for(const n of [12,14,16]) P(`9 luč. úr. 5 : ${n} luč. úr. 1`,{u:5},{n},5); P('9 kuš. úr. 1 : 9 luč. úr. 3',{j:'kuse'},{u:3},5); P('9 luč. úr. 5 : 9 kuš. úr. 5',{u:5},{j:'kuse',u:5},5); for(const n of [12,15,18]) P(`9 na hradbě ted : ${n}`,{y:1,t:'ted'},{n},5); for(const n of [12,16,20]) P(`9 kuš. na hradbě zub : ${n} luč. dole`,{j:'kuse',y:1,t:'zub'},{n},5); P('9 na střeše 1,3 : 12 dole',{y:1.3,t:'strecha'},{n:12},5); P('9 ve střílnách 0 : 18 dole',{t:'strilna'},{n:18},5);P('9 na kopci 1.5 : 11 dole',{y:1.5},{n:11},5);
for(const d of [2,4,6,7]) console.log('sance rovina d',d,sance({k:K.luk,u:0,y:0,t:'nic'},{y:0,t:'nic'},d).toFixed(2), 'z hradby', sance({k:K.luk,u:0,y:1,t:'nic'},{y:0,t:'nic'},d).toFixed(2),'na zub míří/nabíjí', sance({k:K.luk,u:0,y:0,t:'nic'},{y:1,t:'zub'},d,true).toFixed(2), sance({k:K.luk,u:0,y:0,t:'nic'},{y:1,t:'zub'},d,false).toFixed(2));
for(const dh of [0,1,2,3]) console.log('kryt zub, strelec o',dh,'výš, d=4: míří',kryt(TYP.zub,(dh+.07)/4,true).toFixed(2),'nabíjí',kryt(TYP.zub,(dh+.07)/4,false).toFixed(2));
