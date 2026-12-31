/* 大会組み合わせ — draw.js（組み合わせ）
   シード・組分け・同じ所属を避ける微調整・リーグの試合順、そしてトーナメントとリーグの組み立て（build）。
   リーグの順位は shared/rank.js に任せる。画面の組み立てはしない。
   ※ classic script。index.html で決まった順に読みこみ、上の階層の名前を共有します。 */
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function groupCount(n,s){if(s===4){let g=Math.ceil(n/4);while(g>1&&n<3*g)g--;return g}return Math.max(1,Math.floor(n/3))}
function makeGroups(order,s,C){const n=order.length,g=groupCount(n,s),gs=Array.from({length:g},()=>[]);order.forEach((id,k)=>{const row=Math.floor(k/g),c=row%2?g-1-k%g:k%g;gs[c].push(id)});
  if(C)avoidGroups(gs,C);
  /* 組内の番号：1番＝最上位、2番＝最下位、以降は上位から */
  return gs.map(rankPos)}
const rankPos=x=>x.length>2?[x[0],x[x.length-1],...x.slice(1,-1)]:x;
/* リーグの試合順：最初は1-2（最上位と最下位）、最後は1-3（上位2ペア）。間はなるべく連戦なし */
function groupOrder(n){if(n===3)return[[0,1],[1,2],[0,2]];if(n===4)return[[0,1],[2,3],[0,3],[1,2],[1,3],[0,2]];if(n<3)return rrOrder(n);
  const first=[0,1],last=[0,2],mid=[];for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(!(i===0&&j<3))mid.push([i,j]);
  const ov=(a,b)=>a[0]===b[0]||a[0]===b[1]||a[1]===b[0]||a[1]===b[1];
  for(let k=0;k<=mid.length;k++){let steps=0;const used=mid.map(()=>false),seq=[];
    const dfs=(prev,cost)=>{if(++steps>100000)return false;if(seq.length===mid.length)return cost+(ov(prev,last)?1:0)<=k;
      for(let x=0;x<mid.length;x++){if(used[x])continue;const c=cost+(ov(prev,mid[x])?1:0);if(c>k)continue;used[x]=true;seq.push(mid[x]);if(dfs(mid[x],c))return true;seq.pop();used[x]=false}return false};
    if(dfs(first,0))return[first,...seq,last]}
  return[first,...mid,last]}
/* ---------- 同じ所属を避ける微調整（同じシード帯の中だけで入れ替え） ---------- */
const clubsOf=x=>x?(x.clubs&&x.clubs.length?x.clubs:(x.club?x.club.split('・'):[])).filter(Boolean):[];
function clash(a,b){return a.some(c=>b.includes(c))}
function avoidGroups(gs,C){const cost=g=>{let c=0;for(let i=0;i<g.length;i++)for(let j=i+1;j<g.length;j++)if(clash(C[g[i]],C[g[j]]))c++;return c};
  for(let pass=0,imp=true;imp&&pass<40;pass++){imp=false;const rows=Math.max(...gs.map(g=>g.length));
    for(let r=1;r<rows;r++)for(let a=0;a<gs.length;a++)for(let b=a+1;b<gs.length;b++){if(gs[a].length<=r||gs[b].length<=r)continue;
      const before=cost(gs[a])+cost(gs[b]);[gs[a][r],gs[b][r]]=[gs[b][r],gs[a][r]];if(cost(gs[a])+cost(gs[b])<before)imp=true;else[gs[a][r],gs[b][r]]=[gs[b][r],gs[a][r]]}}
  return gs}
function avoidKO(order,C){const n=order.length,N=pow2(n),R=Math.log2(N),so=seedOrder(N),pos=[];so.forEach((s,i)=>pos[s]=i);
  const cost=()=>{let c=0;for(let s=1;s<=n;s++)for(let u=s+1;u<=n;u++)if(clash(C[order[s-1]],C[order[u-1]])){const r=Math.floor(Math.log2(pos[s]^pos[u]));c+=4**(R-1-r)}return c};
  const cls=s=>Math.ceil(Math.log2(s))+':'+(N+1-s>n);
  let best=cost();for(let pass=0,imp=true;imp&&pass<30;pass++){imp=false;
    for(let s=3;s<=n;s++)for(let u=s+1;u<=n;u++){if(cls(s)!==cls(u))continue;[order[s-1],order[u-1]]=[order[u-1],order[s-1]];const c=cost();if(c<best){best=c;imp=true}else[order[s-1],order[u-1]]=[order[u-1],order[s-1]]}}
  return order}
function clashReport(t){const P=PLAN(t),C={};P.teams.forEach(x=>C[x.id]=clubsOf(x));if(!P.teams.some(x=>C[x.id].length))return'';
  if(P.cfg.format==='lg'){let c=0;P.groups.forEach(g=>{for(let i=0;i<g.length;i++)for(let j=i+1;j<g.length;j++)if(clash(C[g[i]],C[g[j]]))c++});return T('clash.lg',{n:c})}
  if(P.cfg.format==='ko'){const sl=seeded(P.order);let c=0;for(let i=0;i<sl.length;i+=2)if(sl[i]!==BYE&&sl[i+1]!==BYE&&clash(C[sl[i]],C[sl[i+1]]))c++;return T('clash.ko',{n:c})}
  return''}
/* 組み合わせを作る：参加者の入力を tournament_entries の形に分け、並び順（シード）と組分けを決める。
   作り直すたびに gen（世代）が変わり、対戦の ID も新しくなる（採点票と結びつけるため、作り直さない限り変わらない） */
function generate(t){const st=t.settings,cfg=JSON.parse(JSON.stringify(st.cfg)),team=!!(cfg.team&&cfg.team.on);
  const ents=entryRows(st.entry_text,team);let order=ents.map(x=>x.id);if(cfg.draw==='random')shuffle(order);
  const C={};ents.forEach(x=>C[x.id]=x.clubs||[]);const av=cfg.avoid!==false;
  if(av&&cfg.format==='ko')order=avoidKO(order,C);
  order.forEach((id,i)=>{ents.find(e=>e.id===id).seed=i+1});
  t.entries=ents;st.draw_cfg=cfg;st.gen=newId();st.manual={};st.manual_log={};st.dq={};
  t.draw={order,groups:cfg.format==='lg'?makeGroups(order,+cfg.groupSize,av?C:null):[],rr:cfg.format==='rr'?rankPos(order):null};
  t.draw.groups.forEach((g,gi)=>g.forEach(id=>{ents.find(e=>e.id===id).group_no=GL[gi]}));   // 予選リーグの組（tournament_entries.group_no）
  // 前の組み合わせの対戦は消さずに deleted_at を入れて残す（採点票などの試合との結びつきを残すため。schema.md TP-10）
  const now=new Date().toISOString();t.bouts.forEach(b=>{if(!b.deleted_at)b.deleted_at=now});
  t.format=cfg.format;if(t.status==='draft')t.status='open';syncBouts(t)}

/* ---------- 組み合わせ構造 ---------- */
function seedOrder(N){let o=[1];while(o.length<N){const m=o.length*2;o=o.flatMap(s=>[s,m+1-s])}return o}
function pow2(n){let N=1;while(N<n)N*=2;return N}
const seeded=e=>seedOrder(pow2(e.length)).map(s=>s<=e.length?e[s-1]:BYE);
const natural=e=>{let k=0;return seedOrder(pow2(e.length)).map(s=>s<=e.length?e[k++]:BYE)};
function rrOrder(n){const a=[...Array(n).keys()];if(n%2)a.push(-1);const m=a.length,out=[];for(let r=0;r<m-1;r++){for(let k=0;k<m/2;k++){const x=a[k],y=a[m-1-k];if(x>=0&&y>=0)out.push(x<y?[x,y]:[y,x])}a.splice(1,0,a.pop())}return out}
function fixSame(s){for(let i=0;i<s.length;i+=2){const a=s[i],b=s[i+1];if(a===BYE||b===BYE||!a.g||a.g!==b.g)continue;let done=false;
  for(let j=0;j<s.length&&!done;j+=2){if(j===i)continue;for(const k of[j,j+1]){const c=s[k],o=s[k^1];if(c!==BYE&&c.r===b.r&&c.g!==a.g&&(o===BYE||o.g!==b.g)){s[i+1]=c;s[k]=b;done=true;break}}}}return s}

function build(t){
  const P=PLAN(t),C=P.cfg,RS=RES(t),ST=t.settings,secs=[],M={},team={},cache={};let no=0;P.teams.forEach(x=>team[x.id]=x);
  const X={secs,M,team,t};
  const addRR=(key,title,ents,o={})=>{const ms=(o.prelim||o.ranked?groupOrder:rrOrder)(ents.length).map(([i,j])=>{const m={id:key+'-'+i+'-'+j,key,a:ents[i],b:ents[j],i,j,no:++no};M[m.id]=m;return m});const s={kind:'rr',key,title,ents,ms,...o};secs.push(s);X[key]=s;return s};
  const addKO=(key,title,slots,o={})=>{const N=slots.length,R=Math.log2(N),rounds=[];if(R<1)return null;
    for(let r=0;r<R;r++){const arr=[];for(let i=0;i<N>>(r+1);i++){const id=key+'-'+r+'-'+i;const a=r?{w:key+'-'+(r-1)+'-'+2*i}:slots[2*i],b=r?{w:key+'-'+(r-1)+'-'+(2*i+1)}:slots[2*i+1];const m={id,key,r,i,a,b,bye:!r&&(a===BYE||b===BYE)};M[id]=m;arr.push(m)}rounds.push(arr)}
    rounds.forEach(arr=>arr.forEach(m=>{if(!m.bye)m.no=++no}));const s={kind:'ko',key,title,slots,rounds,R,...o};secs.push(s);X[key]=s;return s};
  const firstLosers=s=>{const out=[],r0=s.rounds[0];if(s.R===1)return r0.filter(m=>!m.bye).map(m=>({l:m.id}));
    s.rounds[1].forEach((m,i)=>{const c=[r0[2*i],r0[2*i+1]];if(c[0].bye&&c[1].bye)out.push({l:m.id});else c.forEach(x=>{if(!x.bye)out.push({l:x.id})})});return out};
  const third=(s,key)=>{if(C.third&&s&&s.R>=2)addKO(key,T('sec.third'),[{l:s.key+'-'+(s.R-2)+'-0'},{l:s.key+'-'+(s.R-2)+'-1'}],{third:true,of:s.key})};
  const tRefs=P.order.map(id=>({t:id}));
  if(C.format==='ko'){const k=addKO('K',T('sec.ko'),seeded(tRefs),{main:true});third(k,'K3');if(C.consol&&k){const ls=firstLosers(k);if(ls.length>=2)addKO('C',T('sec.consol'),natural(ls),{consol:true})}}
  else if(C.format==='rr'){addRR('L',T('sec.rr'),P.rr?P.rr.map(id=>({t:id})):tRefs,{main:true,ranked:!!P.rr})}
  else{const G=P.groups;G.forEach((g,gi)=>addRR('P'+gi,T('sec.group',{g:GL[gi]}),g.map(id=>({t:id})),{prelim:true,gl:GL[gi]}));
    const adv=+C.advance,fe=[];for(let r=1;r<=adv;r++)G.forEach((g,gi)=>{if(g.length>=r)fe.push({g:'P'+gi,r})});
    if(G.length>1&&fe.length>=2){if(C.finalFmt==='rr')addRR('F',T('sec.finalRR'),fe,{main:true});else{const f=addKO('F',T('sec.finalKO'),fixSame(seeded(fe)),{main:true});third(f,'F3')}}
    else if(secs[0])secs[0].main=true;
    for(let r=adv+1;r<=4;r++){const f=C.rankFmt[r];if(!f||f==='none')continue;const e=[];G.forEach((g,gi)=>{if(g.length>=r)e.push({g:'P'+gi,r})});if(e.length<2)continue;
      if(f==='rr')addRR('R'+r,T('sec.rankRR',{r}),e,{rank:r});else addKO('R'+r,T('sec.rankKO',{r}),seeded(e),{rank:r})}}
  /* 解決 */
  function res(ref){if(ref===BYE)return BYE;if(ref.t)return ref.t;if(ref.w)return winner(ref.w);if(ref.l)return loser(ref.l);if(ref.g){const st=standing(ref.g);return st.ready(ref.r)?(st.rows[ref.r-1]?.tid??null):null}return null}
  function outcome(m){const x=res(m.a),y=res(m.b);if(x===BYE)return y?'b':null;if(y===BYE)return x?'a':null;if(!x||!y)return null;const r=RS[m.id];if(!r)return null;if(r.wo)return r.wo;if(r.draw)return'd';if(r.a===r.b&&(r.rep||r.tg))return r.rep||r.tg;return r.a>r.b?'a':r.b>r.a?'b':null}
  function winner(id){const m=M[id];if(!m)return null;const o=outcome(m);return o?res(o==='a'?m.a:m.b):null}
  function loser(id){const m=M[id];if(!m||m.bye)return null;const o=outcome(m);return o?res(o==='a'?m.b:m.a):null}
  /* リーグの順位：shared/rank.js（大会運営規則 第10条。リーグ戦順位計算と同じ手順）で計算する */
  function rankInput(key){const s=X[key],TM=teamOf(t),byPair={};s.ms.forEach(m=>byPair[m.i+'-'+m.j]=m);
    const result=(i,j)=>{const m=byPair[i+'-'+j];if(!m)return null;const o=outcome(m),r=RS[m.id];if(!o||!r)return null;
      if(r.wo)return{wo:r.wo};const x={a:+r.a,b:+r.b};if(TM){x.ga=+r.gA||0;x.gb=+r.gB||0}
      if(r.pa!=null&&r.pb!=null&&r.pa!==''&&r.pb!==''){x.pa=+r.pa;x.pb=+r.pb}
      if(o==='d')x.draw=true;else if(x.a===x.b)x.win=o;return x};
    // 失格：そのリーグだけの失格（settings.dq）と、大会全体の失格（参加者の status = disqualified。こちらを優先）
    const ent={};t.entries.forEach(e=>ent[e.id]=e);const dq=new Set(((ST.dq||{})[key]||[]).filter(p=>p<s.ents.length));
    s.ents.forEach((e,p)=>{const id=res(e);if(id&&ent[id]&&ent[id].status==='disqualified')dq.add(p)});
    return{n:s.ents.length,mode:TM?'team':'ind',need:TM?need(TM):ST.target,dq:[...dq],result}}
  function standing(key){if(cache[key])return cache[key];const s=X[key];cache[key]={rows:[],order:[],done:false,lot:new Set(),why:{},steps:[],needP:[],ready:()=>false};
    const out=Rank.compute(rankInput(key)),dq=new Set(out.dq);
    let order=out.order;const man=(ST.manual||{})[key];
    const manual=!!(out.done&&man&&man.length===order.length&&[...man].sort().join()===[...order].sort().join());if(manual)order=man.slice();
    const row=p=>{const z=out.st[p];return z?{p,tid:res(s.ents[p]),w:z.w,l:z.l,dr:z.d,gf:z.f,ga:z.a,d:z.f-z.a,gg:z.gf-z.ga,n:z.p,rate:z.rate,tie:!manual&&out.lot.has(p)}:{p,tid:res(s.ents[p]),dq:true,w:0,l:0,dr:0,gf:0,ga:0,d:0,gg:0,n:0,rate:0,tie:false}};
    const rows=order.map(row).concat([...dq].sort((x,y)=>x-y).map(row));
    // 順位 r の参加者が決まったか：全対戦が終わり、その順位が未確定（抽選・ポイント待ち）でないこと
    const ready=r=>out.done&&r>=1&&r<=order.length&&(manual||!out.lot.has(order[r-1]));
    cache[key]={rows,order,done:out.done,manual,lot:manual?new Set():out.lot,why:out.why,steps:out.steps,needP:out.needP,dq,ready,mode:out.mode};return cache[key]}
  Object.assign(X,{res,outcome,winner,loser,standing,rankInput});return X}

