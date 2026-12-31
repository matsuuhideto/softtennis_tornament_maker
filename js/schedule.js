/* 大会組み合わせ — schedule.js（コート割り・試合予定）
   コート数・開始時刻・1試合の予想時間・昼休憩から、各コートの試合の順番と開始予定を決める。
   リーグは並行して進め、トーナメントはコート数に合わせてブロック（山）ごとに1面で進める。
   ※ classic script。index.html で決まった順に読みこみ、上の階層の名前を共有します。 */
const roundName=(sec,r)=>r===sec.R-1?T('round.final'):r===sec.R-2?T('round.semi'):r===sec.R-3&&sec.R>=4?T('round.quarter'):T('round.n',{n:r+1});
const SD=t=>Object.assign({courts:4,start:'09:00',dur:20,lunch:false,lStart:'12:00',lDur:45},t.settings.sched||{});
/* 各回の開始時刻。昼休憩にかかる回は休憩明けに回す */
function slotTimes(n,sd){const dur=Math.max(1,+sd.dur||20),bs=toMin(sd.lStart),be=bs+Math.max(0,+sd.lDur||0);let cur=toMin(sd.start),brk=null;const times=[];
  for(let s=0;s<n;s++){if(sd.lunch&&!brk&&cur<be&&cur+dur>bs){brk={idx:s,from:Math.max(cur,bs),to:be};cur=be}times.push(cur);cur+=dur}
  return{times,brk,end:cur,dur}}
function schedule(X,t){
  const sd=SD(t),C=Math.max(1,Math.min(30,Math.round(+sd.courts)||1));
  const list=Object.values(X.M).filter(m=>m.no).sort((a,b)=>a.no-b.no);
  /* まだ決まっていない出場者は「#5勝者」「A組2位」などを1つの仮のペアとして扱う */
  const poss=ref=>{if(ref===BYE)return[];const id=X.res(ref);if(id&&id!==BYE)return[id];
    if(ref.w||ref.l){const m=X.M[ref.w||ref.l];if(m.bye)return[m.a,m.b].flatMap(poss);return[(ref.w?'w:':'l:')+m.id]}
    if(ref.g)return['g:'+ref.g+':'+ref.r];return[]};
  const depOf=id=>{const m=X.M[id];return m.bye?[m.a,m.b].flatMap(refDeps):[id]};
  const refDeps=ref=>!ref||ref===BYE||ref.t?[]:ref.w||ref.l?depOf(ref.w||ref.l):ref.g?X[ref.g].ms.map(m=>m.id):[];
  list.forEach(m=>{m._d=[...refDeps(m.a),...refDeps(m.b)];m._p=[...new Set([...poss(m.a),...poss(m.b)])];
    const s=X[m.key];m._st=s.kind==='rr'?s.ms.indexOf(m)/s.ms.length:m.r/s.R;m._blk=null});
  /* トーナメントはコート数に合わせてブロック（山）に分け、ブロックごとに1面で並行して進める */
  X.secs.filter(s=>s.kind==='ko').forEach(s=>{const h=s.rounds[0].length;let B=1;while(B<C&&B*2<=h)B*=2;if(B<2)return;const bs=h/B,byB={};
    s.rounds.forEach(arr=>arr.forEach(m=>{if(!m.no||2**m.r>bs)return;const b=Math.floor(m.i*2**m.r/bs);m._blk=s.key+':'+b;m._bn=b;(byB[b]=byB[b]||[]).push(m)}));
    Object.values(byB).forEach(ms=>ms.forEach((m,k)=>m._st=k/ms.length));
    s.rounds.forEach(arr=>arr.forEach(m=>{if(m.no&&!m._blk)m._st=1+m.r/s.R}));s.blocks=B});
  const at={},last=Array(C).fill(null),played={},rows=[],own={};let left=list.length;
  for(let s=0;left>0&&s<list.length*3+10;s++){const row=Array(C).fill(null),busy=new Set();
    for(let c=0;c<C;c++){let best=null,bk=null;
      for(const m of list){if(at[m.id]!==undefined||!m._d.every(d=>at[d]!==undefined&&at[d]<s)||m._p.some(p=>busy.has(p)))continue;
        /* 優先順：各リーグ・各トーナメントの進み具合が遅いもの → 連戦にならないもの → 同じコートで続けて → 試合番号 */
        const rested=m._p.every(p=>played[p]===undefined||played[p]<s-1)&&m._d.every(d=>at[d]<s-1);
        const g=m._blk||m.key,ow=m._blk&&own[m._blk]!==undefined&&own[m._blk]!==c;
        const k=(X[m.key].prelim?0:1e12)+(ow?1e11:0)+Math.round(m._st*1000)*1e7+(rested?0:1e6)+(g===last[c]?0:1e5)+m.no;if(bk===null||k<bk){best=m;bk=k}}
      if(best){at[best.id]=s;row[c]=best;best._p.forEach(p=>{busy.add(p);played[p]=s});last[c]=best._blk||best.key;if(best._blk&&own[best._blk]===undefined)own[best._blk]=c;left--}}
    rows.push(row)}
  while(rows.length&&rows[rows.length-1].every(x=>!x))rows.pop();
  return{rows,C,sd,left}}
// 対戦ごとの予定のコート（0から）と開始時刻
function scheduleSlots(X,t){const{rows,sd}=schedule(X,t),tm=slotTimes(rows.length,sd),o={};
  rows.forEach((r,s)=>r.forEach((m,c)=>{if(m)o[m.id]={c,time:hm(tm.times[s])}}));return o}
