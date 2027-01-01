/* 大会組み合わせ — ui.js（画面）
   トーナメント表・星取表・成績まとめ・コート割りの表示、結果の入力、大会の設定、公開ページ、バックアップ。
   データは store.js、組み合わせは draw.js、順位は rank.js、予定は schedule.js に任せる。
   画面の文言はすべて i18n.js の辞書から T('キー') で取る（ここに文言を直接書かない）。
   ※ classic script。index.html で決まった順に読みこみ、上の階層の名前を共有します。 */
let armed=false,delArmed=false,S=null,courtView='all',schedOpen=true;
const bName=x=>T(x==='S'?'team.singles':'team.doubles');
const brkRow=(b,span)=>`<tr class="brk"><th>${hm(b.from)}</th><td colspan="${span}">${esc(T('sched.lunchRow',{from:hm(b.from),to:hm(b.to)}))}</td></tr>`;
const withClub=(name,club)=>club?T('misc.withClub',{name,club}):name;

/* ---------- 表示ヘルパー ---------- */
function tagOf(ref){if(!ref||ref===BYE||ref.t)return'';if(ref.g)return T('ref.rank',{sec:S[ref.g].title,r:ref.r});if(ref.w)return T('ref.winner',{no:S.M[ref.w].no});if(ref.l)return T('ref.loser',{no:S.M[ref.l].no});return''}
function info(ref){const id=S.res(ref),tag=tagOf(ref);if(id&&id!==BYE){const x=S.team[id];return{name:x.name,club:x.club,tag,ok:true}}return{name:tag||T('misc.tbd'),club:'',tag:'',ok:false}}
const plainName=id=>id&&id!==BYE&&S.team[id]?withClub(S.team[id].name,S.team[id].club):'—';

function svgKO(sec){
  const t=CUR(),rowH=32,top=30,colW=66;const leaves=sec.slots.filter(s=>s!==BYE).map(info);
  const longest=Math.max(...leaves.map(l=>(l.tag+withClub(l.name,l.club)).length));
  const nameW=Math.min(330,Math.max(150,longest*12.5+24));let yi=0;const Ls=[],Ws=[],Tx=[],Hs=[];
  const leaf=ref=>{const y=top+yi++*rowH+rowH/2,f=info(ref);
    Tx.push(`<text x="${nameW-8}" y="${y+4}" text-anchor="end">${f.tag?`<tspan class="tg">${esc(f.tag)} </tspan>`:''}<tspan${f.ok?'':' class="pd"'}>${esc(f.name)}</tspan>${f.club?`<tspan class="tg">${esc(T('misc.clubParen',{club:f.club}))}</tspan>`:''}</text>`);return{x:nameW,y}};
  const seg=(c,jx,jy,win)=>(win?Ws:Ls).push(`<path class="${win?'w':'l'}" d="M${c.x} ${c.y}H${jx}V${jy}"/>`);
  const node=(r,i)=>{const m=sec.rounds[r][i];let a,b;
    if(!r){a=m.a===BYE?null:leaf(m.a);b=m.b===BYE?null:leaf(m.b);if(!a)return b;if(!b)return a}else{a=node(r-1,2*i);b=node(r-1,2*i+1)}
    const jx=nameW+colW*(r+1),jy=(a.y+b.y)/2,o=S.outcome(m),rs=RES(t)[m.id];seg(a,jx,jy,o==='a');seg(b,jx,jy,o==='b');
    if(rs&&o){if(rs.wo){const lc=o==='a'?b:a;Tx.push(`<text class="sc" x="${jx-6}" y="${lc.y-5}" text-anchor="end">${esc(T('res.retired'))}</text>`)}
      else{Tx.push(`<text class="sc${o==='a'?' sw':''}" x="${jx-6}" y="${a.y-5}" text-anchor="end">${+rs.a}</text><text class="sc${o==='b'?' sw':''}" x="${jx-6}" y="${b.y-5}" text-anchor="end">${+rs.b}</text>`)}}
    Tx.push(`<text class="no" x="${jx+5}" y="${jy-5}">#${m.no}</text>`);
    Hs.push(`<rect class="hit" data-m="${m.id}" x="${jx-36}" y="${a.y-8}" width="50" height="${b.y-a.y+16}" rx="6"><title>${esc(T('ko.enter',{no:m.no}))}</title></rect>`);return{x:jx,y:jy}};
  const root=node(sec.R-1,0),ex=root.x+colW*.7,champ=S.winner(sec.rounds[sec.R-1][0].id);
  (champ?Ws:Ls).push(`<path class="${champ?'w':'l'}" d="M${root.x} ${root.y}H${ex}"/>`);
  const cl=T(sec.third?'place.third':sec.consol?'ko.consolChamp':'place.champ');
  Tx.push(`<text class="${champ?'ch':'pd'}" x="${ex+8}" y="${root.y+5}">${esc(champ?S.team[champ].name:cl)}</text>`);
  if(champ)Tx.push(`<text class="tg" x="${ex+8}" y="${root.y-14}">${esc(cl)}</text>`);
  if(sec.R>1)for(let r=0;r<sec.R;r++)Tx.push(`<text class="rd" x="${nameW+colW*(r+1)}" y="14" text-anchor="middle">${esc(roundName(sec,r))}</text>`);
  const W=ex+200,H=top+leaves.length*rowH+10;
  return`<div class="scroll"><svg class="br" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(sec.title)}">${Ls.join('')}${Ws.join('')}${Tx.join('')}${Hs.join('')}</svg></div>`}

/* ---------- 順位の決まった理由（第10条第何号）。文言は辞書の why.*・step.* に差し込む ---------- */
const critName=(k,mode)=>T('crit.'+(k==='md'&&mode==='team'?'mdTeam':k));
const sgn=v=>v>0?'+'+v:v<0?'−'+(-v):'±0';
const fmtW=w=>Number.isInteger(w)?String(w):w.toFixed(1);
const showV=x=>x.p!=null?`${fmtW(x.w)}／${x.p}`:sgn(x.v);
function whyText(st,p,nm){if(st.dq.has(p))return T('why.dq');const parts=st.why[p];if(!parts||!parts.length)return T('why.rate');
  return parts.map(x=>x.code==='crit'?T('why.crit',{n:x.n,crit:critName(x.crit,st.mode),val:showV(x),item:x.item}):
    x.code==='h2hWin'||x.code==='h2hLoss'?T('why.'+x.code,{name:nm(x.other)}):T('why.'+x.code)).join(' → ')}
function stepText(st,x,nm){const names=x.ids.map(nm).join(T('misc.sep'));
  if(x.code==='h2h')return[T('step.h2h',{names}),T('step.h2hD',{w:nm(x.w),l:nm(x.l)})];
  if(x.code==='crit')return[T('step.crit',{names,n:x.n,crit:critName(x.crit,st.mode),item:x.item}),x.vals.map(v=>`${nm(v.id)} ${showV(v)}`).join('　')];
  if(x.code==='missP')return[T('step.missP',{names,crit:critName('pd',st.mode)}),T('step.missPD')];
  return[T('step.'+x.code,{names}),T('step.'+x.code+'D')]}
/* 順位の決め方の説明（大会運営規則 第10条） */
function rulesText(t,print){const TM=teamOf(t),who=T(TM?'misc.teams':'misc.pairs');
  let x=T('rules.base',{who,diff:T(TM?'rules.diffTeam':'rules.diffInd')});
  if(print)return x;
  x+=T('rules.more');
  if(TM&&TM.bouts.length%2===0)x+=T(TM.tie==='games'?'rules.tieGames':'rules.tieRep');
  return x+T(TM?'rules.woTeam':'rules.woInd',{n:TM?need(TM):t.settings.target})}

function htmlRR(sec){
  const t=CUR(),TMx=teamOf(t),DR=drawOK(TMx)&&sec.kind==='rr',NS=TMx?(DR?8:6):5,st=S.standing(sec.key),ents=sec.ents.map(info),rk={};st.rows.forEach((r,i)=>rk[r.p]={i,r});
  const nm=p=>ents[p]?ents[p].name:'';
  const th=k=>`<th>${esc(T(k))}</th>`;
  const head=`<thead><tr><th></th>${ents.map((_,q)=>`<th>${q+1}</th>`).join('')}${TMx?(DR?th('rr.rate')+th('rr.w')+th('rr.d')+th('rr.l'):th('rr.w')+th('rr.l'))+th('rr.pf')+th('rr.pa')+th('rr.pdiff')+th('rr.gdiff'):th('rr.w')+th('rr.l')+th('rr.gf')+th('rr.ga')+th('rr.diff')}${th('rr.rank')}<th class="wy">${esc(T('rr.why'))}</th></tr></thead>`;
  const body=ents.map((e,p)=>{const R=rk[p].r,isDq=st.dq.has(p);
    const cells=ents.map((_,q)=>{if(p===q)return'<td class="dg"></td>';const i=Math.min(p,q),j=Math.max(p,q),id=sec.key+'-'+i+'-'+j,m=S.M[id],rs=RES(t)[id],o=S.outcome(m);
      const np=st.needP.some(x=>x.i===i&&x.j===j);
      if(!rs||!o)return`<td><button class="cb e" data-m="${id}" aria-label="${esc(T('rr.enterAria',{no:m.no}))}">·</button></td>`;
      const me=p===i?'a':'b',op=me==='a'?'b':'a',win=o===me,sc=`${+rs[me]}-${+rs[op]}`;
      const tx=rs.wo?T(rs.ret?(win?'res.retWin':'res.retLoss'):(win?'res.woWin':'res.woLoss')):o==='d'?`△ ${sc}`:`${win?'○':'●'} ${sc}${rs.rep?T('res.repMark'):rs.tg?'G':''}`;
      const pt=rs.pa!=null&&rs.pb!=null&&rs.pa!==''&&!rs.wo?`<small class="pt">P ${+rs[me==='a'?'pa':'pb']}-${+rs[me==='a'?'pb':'pa']}</small>`:np?`<small class="pt need">${esc(T('rr.pMissing'))}</small>`:'';
      return`<td><button class="cb${win?' w':''}${np?' np':''}" data-m="${id}">${esc(tx)}${pt}</button></td>`}).join('');
    const rnk=rk[p].i+1,ordIdx=st.order.indexOf(p);const bl=PRINT&&!R.n;
    const unsure=R.tie&&(st.why[p]||[]).some(x=>x.code==='missP'||x.code==='h2hMissing');const showUp=!PRINT&&!unsure&&st.done&&R.tie&&ordIdx>0&&st.rows[ordIdx-1].tie;
    const stats=isDq?'<td>－</td>'.repeat(NS):bl?'<td></td>'.repeat(NS):`${DR?`<td><b>${fmtW(R.w+R.dr/2)}／${R.n}</b></td><td>${R.w}</td><td>${R.dr}</td><td>${R.l}</td>`:`<td>${R.w}</td><td>${R.l}</td>`}<td>${R.gf}</td><td>${R.ga}</td><td>${R.d>0?'+':''}${R.d}</td>${TMx?`<td>${R.gg>0?'+':''}${R.gg}</td>`:''}`;
    const rkCell=isDq?`<td class="rk dqr">${esc(T('rr.vacant'))}</td>`:`<td class="rk${st.done&&rnk===1&&!R.tie?' top':''}">${st.done?rnk:PRINT?'':'<span class="note">'+rnk+'</span>'}${R.tie&&(st.done||unsure)?`<span class="tie">${esc(T(unsure?'rr.unsure':'rr.lot'))}</span>`:''}${showUp?`<button class="up" data-up="${sec.key}:${ordIdx}">${esc(T('rr.up'))}</button>`:''}</td>`;
    const wy=bl&&!isDq?'<td class="wy"></td>':`<td class="wy">${esc(whyText(st,p,nm))}</td>`;
    const dqc=PRINT?'':`<label class="dqc"><input type="checkbox" data-dq="${sec.key}:${p}"${isDq?' checked':''}>${esc(T('rr.dq'))}</label>`;
    return`<tr${isDq?' class="dqrow"':''}><th>${p+1}. ${e.tag?`<small>${esc(e.tag)}</small>`:''}${esc(e.name)}${e.club?`<small>${esc(e.club)}</small>`:''}${dqc}</th>${cells}${stats}${rkCell}${wy}</tr>`}).join('');
  const ord=sec.ms.map(m=>{const rs=RES(t)[m.id],o=S.outcome(m);
    const sc=rs&&o?(rs.wo?` <b>${esc(T(rs.ret?'res.retShort':'res.woShort'))}</b>`:` <b>${+rs.a}-${+rs.b}</b>`):'';return`<li><button class="${sc?'done':''}" data-m="${m.id}">#${m.no} ${m.i+1}-${m.j+1}${sc}</button></li>`}).join('');
  const stat=st.done?T(st.lot.size?'rr.statUnsure':'rr.statDone'):T('rr.statProg',{d:sec.ms.filter(m=>S.outcome(m)).length,n:sec.ms.length});
  const np=!PRINT&&st.needP.length?`<p class="needp">${esc(T('rr.needP'))}${st.needP.map(x=>{const m=S.M[sec.key+'-'+x.i+'-'+x.j];return`<button class="up" data-m="${m.id}">#${m.no} ${x.i+1}-${x.j+1}</button>`}).join(' ')}</p>`:'';
  const steps=PRINT?'':`<details class="steps"><summary>${esc(T('rr.steps'))}</summary>${st.steps.length?st.steps.map(x=>{const[a,b]=stepText(st,x,nm);return`<div class="step${x.lot?' lot':''}"><b>${esc(a)}</b><div>${esc(b)}</div></div>`}).join(''):`<p class="note">${esc(T('rr.noTie'))}</p>`}</details>`;
  return`<div class="scroll"><table class="xt">${head}<tbody>${body}</tbody></table></div>${np}<ul class="order" aria-label="${esc(T('rr.orderAria'))}">${ord}</ul><p class="note">${esc(T('rr.order'))}${PRINT?'':' · '+esc(stat)}${st.manual&&!PRINT?` · ${esc(T('rr.manual'))} <button class="up" data-reset="${sec.key}">${esc(T('rr.reset'))}</button>`:''}</p>${steps}`}

function summary(){
  const t=CUR(),cards=[],txt=[t.name];
  const push=(title,arr)=>{cards.push(`<div class="card"><h3>${esc(title)}</h3><ol>${arr.map(([k,id])=>`<li><i>${esc(k)}</i>${id&&id!==BYE?`<b>${esc(S.team[id].name)}</b><span class="note">${esc(S.team[id].club)}</span>`:`<span class="note">${esc(T('misc.tbd'))}</span>`}</li>`).join('')}</ol></div>`);txt.push(T('sum.head',{title}),...arr.map(([k,id])=>k+' '+plainName(id)))};
  S.secs.forEach(s=>{if(s.third||s.prelim&&!s.main)return;
    if(s.kind==='ko'){const root=s.rounds[s.R-1][0].id,arr=[[T('place.champ'),S.winner(root)],[T('place.runner'),S.loser(root)]];
      if(s.main){const th=S[s.key+'3'];if(th){const r3=th.rounds[0][0].id;arr.push([T('place.third'),S.winner(r3)],[T('place.fourth'),S.loser(r3)])}else if(s.R>=2)s.rounds[s.R-2].forEach(m=>arr.push([T('place.third'),S.loser(m.id)]))}
      push(s.title,arr)}
    else{const st=S.standing(s.key);push(s.title,st.rows.slice(0,s.main?3:1).map((r,i)=>[T('place.n',{n:i+1}),st.done?r.tid:null]))}});
  return{html:cards.join(''),text:txt.join('\n')}}

/* ---------- 描画 ---------- */
function renderHead(){const t=CUR(),sel=$('#tSel');$('#hTitle').textContent=t.name||T('app.title');document.title=t.name?T('app.titleWith',{name:t.name}):T('app.title');
  const h=Object.values(all).sort((a,b)=>b.updated-a.updated).map(x=>`<option value="${esc(x.id)}"${x.id===cur?' selected':''}>${esc(x.name||T('misc.untitled'))}</option>`).join('');
  if(!(incoming&&document.activeElement===sel&&sel.value===cur))sel.innerHTML=h}   // 選んでいる途中の一覧は、ほかの端末の変更で閉じない
// 参加者の状態（大会全体の棄権・失格。tournament_entries.status）
function renderEntStat(){const t=CUR(),box=$('#entStat');if(!box)return;if(!t.entries.length){box.hidden=true;box.innerHTML='';return}box.hidden=false;
  box.innerHTML=`<summary>${esc(T('ent.title'))}</summary><p class="hint">${esc(T('ent.hint'))}</p><div class="entl">${t.entries.map(e=>`<label><span>${e.entry_no}. ${esc(e.entry_name)}${e.group_no?` <small>${esc(T('sec.group',{g:e.group_no}))}</small>`:''}</span><select data-est="${esc(e.id)}">${['active','retired','disqualified'].map(v=>`<option value="${v}"${(e.status||'active')===v?' selected':''}>${esc(T('opt.estatus.'+v))}</option>`).join('')}</select></label>`).join('')}</div>`}
document.addEventListener('change',e=>{const id=e.target.dataset&&e.target.dataset.est;if(!id)return;const t=CUR(),en=t.entries.find(x=>x.id===id);if(!en)return;en.status=e.target.value;touch();render()});
// 利用状況（大会運営の処理件数。数え方は model.js の usageOf）
function renderUsage(){const u=usageOf(Object.values(all),Date.now()),box=$('#usage');if(!box)return;box.innerHTML=`<div class="wrap"><b>${esc(T('usage.title'))}</b> ${esc(T('usage.bouts',{n:u.n}))} <span class="note">${esc(T('usage.tournaments',{n:u.t}))}</span></div>`}
function fillSetup(){const t=CUR(),c=t.settings.cfg;renderEntStat();$('#fTitle').value=t.name;$('#fDate').value=t.held_on||'';$('#fStatus').value=t.status||'draft';$('#fTarget').value=t.settings.target;$('#fEntries').value=t.settings.entry_text;
  document.querySelectorAll('[name=fmt]').forEach(r=>r.checked=r.value===c.format);$('#fGs').value=c.groupSize;$('#fAdv').value=c.advance;$('#fFinal').value=c.finalFmt;
  $('#fR2').value=c.rankFmt[2];$('#fR3').value=c.rankFmt[3];$('#fR4').value=c.rankFmt[4];$('#fThird').checked=c.third;$('#fConsol').checked=c.consol;$('#fAvoid').checked=c.avoid!==false;$('#fDraw').value=c.draw;const tm=c.team||{on:false,bouts:['D','D','D']};document.querySelectorAll('[name=kind]').forEach(r=>r.checked=r.value===(tm.on?'team':'ind'));$('#fBouts').value=tm.bouts.length;$('#fTie').value=tm.tie||'rep';hints()}
function hints(){const t=CUR(),c=t.settings.cfg,n=parseEntries(t.settings.entry_text).length;
  if(!c.team)c.team={on:false,bouts:['D','D','D']};$('#teamOpts').style.display=c.team.on?'':'none';$('#tieRow').style.display=c.team.bouts.length%2?'none':'';
  $('#boutTypes').innerHTML=c.team.bouts.map((x,i)=>`<label class="chk" style="gap:4px">${esc(T('team.nth',{n:i+1}))}<select data-bt="${i}" aria-label="${esc(T('team.boutN',{n:i+1}))}"><option value="D"${x==='D'?' selected':''}>${esc(T('team.doubles'))}</option><option value="S"${x==='S'?' selected':''}>${esc(T('team.singles'))}</option></select></label>`).join('');$('#cnt').textContent=n;$('#form').dataset.f=c.format;$('#r2row').style.display=c.format==='lg'&&+c.advance===2?'none':'';
  let r='';if(n<2)r=esc(T('rec.few'));else if(n<=5)r=T('rec.small.html',{n,m:n*(n-1)/2});
  else{const g=groupCount(n,+c.groupSize),sz=makeGroups([...Array(n).keys()],+c.groupSize).map(x=>x.length);
    r=T('rec.many.html',{n,ko:n-1,g,sizes:sz.join(T('misc.sep')),rr:n*(n-1)/2})}
  renderNameFix();$('#rec').innerHTML=r;$('#gen').textContent=T(armed?'set.genAgain':'set.gen')}
function htmlSched(){
  const t=CUR(),{rows,C,sd,left}=schedule(S,CUR()),tm=slotTimes(rows.length,sd),dur=tm.dur;S.slot={};
  rows.forEach((r,s)=>r.forEach((m,c)=>{if(m)S.slot[m.id]={c,time:hm(tm.times[s])}}));
  const list=rows.flat().filter(Boolean),done=list.filter(m=>S.outcome(m)).length;
  if(courtView!=='all'&&+courtView>=C)courtView='all';const cols=[...Array(C).keys()].filter(c=>courtView==='all'||+courtView===c);
  const cell=m=>{if(!m)return'<td class="nx">—</td>';const A=info(m.a),B=info(m.b),o=S.outcome(m),rs=RES(t)[m.id];
    const nm=(f,w)=>`<span class="${f.ok?'':'pd'}${w?' wn':''}">${esc(f.name)}</span>`;
    const sc=o&&rs?(rs.wo?T(rs.ret?'res.retShort':'res.woShort'):`${+rs.a}-${+rs.b}`):'';
    return`<td><button class="sm${o?' fin':''}" data-m="${m.id}"><span class="mh"><b>#${m.no}</b> ${esc(matchLabel(S,m))}${sc?` <em>${esc(sc)}</em>`:''}</span>${nm(A,o==='a')}<i>vs</i>${nm(B,o==='b')}</button></td>`};
  const opts=[`<option value="all">${esc(T('sched.allCourts'))}</option>`,...[...Array(C).keys()].map(c=>`<option value="${c}"${courtView===''+c?' selected':''}>${esc(T('sched.onlyCourt',{c:c+1}))}</option>`)].join('');
  return`<details class="sec sched" id="schedBox"${schedOpen?' open':''}><summary><h2>${esc(T('sched.title'))}<small>${esc(T('sched.sub',{n:list.length,d:done,end:hm(tm.end)}))}</small></h2></summary>
  <div class="sctl"><label>${esc(T('sched.courts'))}<input id="sCourts" type="number" min="1" max="30" value="${C}"></label><label>${esc(T('sched.start'))}<input id="sStart" type="time" value="${esc(sd.start)}"></label><label>${esc(T('sched.dur'))}<span><input id="sDur" type="number" min="5" max="120" step="5" value="${dur}"> ${esc(T('misc.min'))}</span></label><label>${esc(T('sched.view'))}<select id="sView">${opts}</select></label></div>
  <div class="sctl" style="margin-top:8px"><label class="chk" style="color:var(--ink)"><input type="checkbox" id="sLunch"${sd.lunch?' checked':''}>${esc(T('sched.lunch'))}</label><label>${esc(T('sched.lStart'))}<input id="sLStart" type="time" value="${esc(sd.lStart)}"${sd.lunch?'':' disabled'}></label><label>${esc(T('sched.lDur'))}<span><input id="sLDur" type="number" min="5" max="180" step="5" value="${+sd.lDur||45}"${sd.lunch?'':' disabled'}> ${esc(T('misc.min'))}</span></label></div>
  <p class="note">${esc(T('sched.note'))}</p>
  ${left?`<p class="note" style="color:var(--red)">${esc(T('sched.left',{n:left}))}</p>`:''}
  <div class="scroll"><table class="st"><thead><tr><th>${esc(T('sched.time'))}</th>${cols.map(c=>`<th>${esc(T('sched.court',{c:c+1}))}</th>`).join('')}</tr></thead><tbody>${rows.map((r,s)=>(tm.brk&&tm.brk.idx===s?brkRow(tm.brk,cols.length):'')+(cols.some(c=>r[c])||courtView==='all'?`<tr><th>${hm(tm.times[s])}</th>${cols.map(c=>cell(r[c])).join('')}</tr>`:'')).join('')}</tbody></table></div></details>`}
// 試合の見出し（「決勝トーナメント 準決勝 Aブロック」など）
function matchLabel(X,m){const s=X[m.key];return s.kind==='ko'&&!s.third?T(m._blk?'sched.labelBlock':'sched.label',{sec:s.title,round:roundName(s,m.r),b:GL[m._bn]}):s.title}
document.addEventListener('change',e=>{const id=e.target.id;if(!['sCourts','sStart','sDur','sView','sLunch','sLStart','sLDur'].includes(id))return;
  if(id==='sView'){courtView=e.target.value;render();return}
  const t=CUR(),sd=SD(CUR());if(id==='sCourts')sd.courts=Math.max(1,Math.min(30,+e.target.value||1));if(id==='sStart')sd.start=e.target.value||'09:00';if(id==='sDur')sd.dur=Math.max(1,+e.target.value||20);
  if(id==='sLunch')sd.lunch=e.target.checked;if(id==='sLStart')sd.lStart=e.target.value||'12:00';if(id==='sLDur')sd.lDur=Math.max(0,+e.target.value||0);
  t.settings.sched=sd;touch();render()});
// 参加者の欄が、いまの組み合わせとちがうときの案内。名前・所属だけなら、結果を残したまま直せる
function renderNameFix(){const box=$('#nameFix'),d=nameDiff(CUR());box.hidden=!d;if(!d){box.innerHTML='';return}
  box.innerHTML=d.kind!=='names'?`<p>${esc(T('fix.'+d.kind))}</p>`:`<p>${esc(T('fix.names'))}</p><ul>${d.list.map(x=>`<li>${x.no}. ${esc(withClub(x.from.entry_name,x.from.affiliation))} → <b>${esc(withClub(x.to.name,x.to.club))}</b></li>`).join('')}</ul><button type="button" id="nameGo" class="pri">${esc(T('fix.go'))}</button><p class="hint">${esc(T('fix.hint'))}</p>`}
$('#nameFix').addEventListener('click',e=>{if(e.target.id!=='nameGo')return;const n=fixNames(CUR());if(!n)return;armed=false;$('#genWarn').hidden=true;touch();hints();keepView(render);toast(T('fix.done',{n}))});
document.addEventListener('toggle',e=>{if(e.target.id==='schedBox')schedOpen=e.target.open},true);
/* 失格：その参加者を順位の計算から外す（リーグ戦順位計算と同じ扱い） */
document.addEventListener('change',e=>{const d=e.target.dataset&&e.target.dataset.dq;if(!d)return;const[key,ps]=d.split(':'),p=+ps,t=CUR();t.settings.dq=t.settings.dq||{};const a=new Set(t.settings.dq[key]||[]);
  if(e.target.checked)a.add(p);else a.delete(p);t.settings.dq[key]=[...a].sort((x,y)=>x-y);delete t.settings.manual[key];touch();render()});

/* ---------- 順位の決め方を変えた（段階A）ことで順位が変わったリーグの一覧 ---------- */
const RC_SEEN=LS+'-rankchange-seen';
let rcMemo={k:null,v:[]};
function rankChanges(){const mk=Object.values(all).map(t=>t.id+':'+t.updated).join()+LANG;if(rcMemo.k===mk)return rcMemo.v;const out=[];rcMemo={k:mk,v:out};
  for(const t of Object.values(all)){if(!PLAN(t))continue;let X;try{X=build(t)}catch(e){continue}
    for(const sec of X.secs){if(sec.kind!=='rr')continue;const inp=X.rankInput(sec.key);if(!sec.ms.some(m=>X.outcome(m)))continue;
      const before=RankLegacy.legacyOrder(inp),after=X.standing(sec.key).order;
      if(before.join()!==after.join()){const nm=p=>{const id=X.res(sec.ents[p]);return id&&X.team[id]?X.team[id].name:(p+1)+''};
        out.push({id:t.id,t:t.name||'',key:sec.key,sec:sec.title,before:before.map(nm),after:after.map(nm)})}}}
  return out}
function renderRankNotice(){const box=$('#rcN');if(!box)return;let list=[];try{list=rankChanges()}catch(e){}
  const sig=JSON.stringify(list.map(x=>[x.id,x.key,x.after]));let seen='';try{seen=localStorage.getItem(RC_SEEN)||''}catch(e){}
  if(!list.length||seen===sig||PUB){box.hidden=true;box.innerHTML='';return}
  const ol=a=>a.map((n,i)=>`${i+1}.${esc(n)}`).join(' ');
  box.hidden=false;box.innerHTML=`<div class="wrap"><b>${esc(T('rc.title'))}</b>
  <ul>${list.map(x=>`<li>${esc(x.t)} · ${esc(x.sec)}：<span class="note">${esc(T('rc.before'))}</span> ${ol(x.before)} <span class="note">→ ${esc(T('rc.after'))}</span> ${ol(x.after)}</li>`).join('')}</ul>
  <button id="rcOk">${esc(T('rc.ok'))}</button></div>`;
  $('#rcOk').onclick=()=>{try{localStorage.setItem(RC_SEEN,sig)}catch(e){}box.hidden=true}}

/* ---------- 公開ページ（段階C） ----------
   visibility が public の大会だけを、ログインなしで見られる「組み合わせと結果」のページとして表示する。
   いまはクラウドにつながないので、この端末で表示の形を確かめるだけ（#public で開く）。 */
let PUB=false;
function route(){PUB=location.hash==='#public';document.body.classList.toggle('pub',PUB);if(PUB){closeModal();$('#setup').open=false}render()}
addEventListener('hashchange',route);
// ボタンを文字にする（公開ページでは結果を入力できない）
const readOnly=h=>h.replace(/<button\b([^>]*)>/g,'<span$1>').replace(/<\/button>/g,'</span>').replace(/<label class="dqc">[\s\S]*?<\/label>/g,'').replace(/<rect class="hit"[^>]*>[\s\S]*?<\/rect>/g,'');
function pubState(){const t=CUR(),on=t.visibility==='public';
  $('#pubState').textContent=T(on?'pub.on':'pub.off')+(t.public_consent_at?' '+T('pub.consentAt',{at:new Date(t.public_consent_at).toLocaleString(T('misc.locale'))}):'')+(t.consent_reset&&!on?' '+T('pub.reset'):'');
  $('#pubOn').hidden=on;$('#pubOff').hidden=!on}
function openPublish(){const t=CUR();mId='pub';
  $('#dlg').innerHTML=`<h3>${esc(T('pub.q'))}</h3><p class="warn">${T('pub.warn.html')}</p>
  <ul class="note"><li>${esc(T('pub.li1'))}</li><li>${esc(T('pub.li2'))}</li><li>${esc(T('pub.li3'))}</li></ul>
  <label class="chk"><input type="checkbox" id="pubAgree">${esc(T('pub.agree'))}</label>
  <div class="dr"><button id="pubNo">${esc(T('pub.no'))}</button><button class="pri" id="pubYes" disabled>${esc(T('pub.yes'))}</button></div>`;
  $('#ov').classList.add('on');$('#pubAgree').onchange=e=>{$('#pubYes').disabled=!e.target.checked};
  $('#pubNo').onclick=closeModal;$('#pubYes').onclick=()=>{if(!$('#pubAgree').checked)return;
    // 「公開の同意を取った」を確かめた日時。これがないと公開できない（schema.md TP-13。確かめた人はデータベースが入れる）
    t.public_consent_at=new Date().toISOString();delete t.consent_reset;t.visibility='public';touch();closeModal();pubState();render();toast(T('pub.done'))}}
$('#pubOn').addEventListener('click',openPublish);
$('#pubOff').addEventListener('click',()=>{CUR().visibility='private';touch();pubState();render();toast(T('pub.undone'))});

function render(){
  renderHead();renderRankNotice();renderUsage();renderEntStat();const t=CUR();pubState();
  if(PUB&&t.visibility!=='public'){$('#sumIn').innerHTML='';$('#out').innerHTML=`<p class="empty">${esc(T('pub.notPublic'))}</p>`;return}
  if(!PLAN(t)){S=null;$('#sumIn').innerHTML='';$('#out').innerHTML=`<p class="empty">${esc(T('out.empty'))}</p>`;if(!PUB)$('#setup').open=true;return}
  S=build(t);const sm=summary(),cr=clashReport(t);
  $('#sumIn').innerHTML=sm.html+`<div class="sumtools"><button id="prBtn" class="pri">${esc(T('sum.print'))}</button><button id="cpSum">${esc(T('sum.copy'))}</button>${cr?`<span class="note">${esc(cr)}${PLAN(t).cfg.avoid!==false&&PLAN(t).cfg.format!=='rr'?esc(T('sum.avoided')):''}</span>`:''}${t.sample?`<span class="note">${esc(T('sum.sample'))}</span>`:''}</div>`;
  const P=S.secs.filter(s=>s.prelim),rest=S.secs.filter(s=>!s.prelim);let h=htmlSched();
  if(P.length&&!(P.length===1&&P[0].main))h+=`<section class="sec"><h2>${esc(T('out.prelim'))}<small>${esc(T('out.groups',{n:P.length}))}${PUB?'':' · '+esc(T('out.hintRR'))}</small></h2><div class="groups">${P.map(s=>`<div class="grp"><h3>${esc(s.title)}<small>${esc(T('out.nTeams',{n:s.ents.length}))}</small></h3>${htmlRR(s)}</div>`).join('')}</div></section>`;
  rest.concat(P.length===1&&P[0].main?P:[]).forEach(s=>{h+=`<section class="sec"><h2>${esc(s.title)}<small>${esc(s.kind==='ko'?(PUB?T('out.redLine'):T('out.hintKO')+' · '+T('out.redLine')):(PUB?'':T('out.hintRR')))}</small></h2>${s.kind==='ko'?svgKO(s):htmlRR(s)}</section>`});
  if(S.secs.some(s=>s.kind==='rr'))h+=`<p class="rules">${esc(rulesText(t,false))}</p>`;
  $('#out').innerHTML=PUB?readOnly(h):h;if(PUB){$('#sumIn').innerHTML=readOnly($('#sumIn').innerHTML)}}
// 言語を切りかえたとき（core.js の setLang から呼ばれる）
function onLang(){fillSetup();render()}

/* ---------- ほかの端末・別の画面で変わったとき（store.js から呼ばれる） ----------
   入力中の欄、横にずらした表の位置、開いた「計算の過程」、開いている結果入力の窓を守りながら、表示を新しくする */
let incoming=false,staleForm=false,staleOut=false;
const focusIn=s=>{const a=document.activeElement;return !!(document.hasFocus()&&a&&a.closest&&a.closest(s)&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)&&!/^(checkbox|radio)$/.test(a.type))};
// 表を描き直しても、横の位置と開いた欄を元に戻す
function keepView(f){const q=s=>[...document.querySelectorAll('#out '+s)],x=q('.scroll').map(e=>e.scrollLeft),o=q('details.steps').map(e=>e.open);f();
  const X=q('.scroll'),O=q('details.steps');if(X.length===x.length)X.forEach((e,i)=>{if(x[i])e.scrollLeft=x[i]});if(O.length===o.length)O.forEach((e,i)=>{if(o[i])e.open=true})}
function refresh(){incoming=true;try{
  if(Store.lost!=null){toast(T('toast.goneOther',{name:Store.lost}));Store.lost=null;if(mId)closeModal()}
  if(focusIn('#form')||focusIn('#entStat'))staleForm=true;else{staleForm=false;fillSetup()}
  if(focusIn('#out')){staleOut=true;renderHead();return}
  staleOut=false;keepView(render);checkModal()}finally{incoming=false}}
document.addEventListener('focusout',()=>setTimeout(()=>{if((staleForm&&!focusIn('#form')&&!focusIn('#entStat'))||(staleOut&&!focusIn('#out')))refresh()},0));
// 結果を入れている途中に、ほかの端末がその試合を変えたら知らせる。対戦相手が変わったら窓を閉じる
let mSeen=null;
const modalKey=()=>{const t=CUR(),m=S&&S.M[mId];return m?[t.id,t.settings.gen,S.res(m.a),S.res(m.b)].join('|'):null};
const seeModal=()=>{mSeen={k:modalKey(),r:jsn(RES(CUR())[mId])}};
function checkModal(){if(!mId||mId==='pub'||!mSeen)return;if(modalKey()!==mSeen.k){closeModal();toast(T('toast.changedOther'));return}
  const r=RES(CUR())[mId];if(jsn(r)===mSeen.r)return;mSeen.r=jsn(r);let p=$('#mOther');if(!p){p=document.createElement('p');p.id='mOther';p.setAttribute('role','alert');$('#dlg h3').after(p)}
  p.textContent=!r?T('modal.otherClear'):T('modal.other',{s:r.wo?T(r.ret?'res.retShort':'res.woShort'):`${+r.a}-${+r.b}`})}

/* ---------- 結果入力 ---------- */
let mId=null;
const slotText=sl=>sl?' · '+T('modal.slot',{c:sl.c+1,time:sl.time}):'';
function openModal(id){const m=S.M[id];if(!m)return;const x=S.res(m.a),y=S.res(m.b);
  if(!x||!y||x===BYE||y===BYE){toast(T('toast.noOpp'));return}
  mId=id;const t=CUR(),rs=RES(t)[id]||{},A=S.team[x],B=S.team[y],g=t.settings.target,sec=S[m.key];
  seeModal();if(teamOf(t))return openTeam(m,A,B,rs,g,sec);
  const qk=[];for(let k=0;k<g;k++)qk.push(`<button data-q="${g}-${k}">${g}-${k}</button>`);for(let k=g-1;k>=0;k--)qk.push(`<button data-q="${k}-${g}">${k}-${g}</button>`);
  $('#dlg').innerHTML=`<h3>#${m.no} · ${esc(sec.title)}${esc(slotText(S.slot&&S.slot[id]))}</h3>
  <div class="pl"><b>${esc(A.name)}<small>${esc(A.club)}</small></b><input id="sa" type="number" inputmode="numeric" min="0" max="9" value="${rs.wo?'':rs.a??''}" aria-label="${esc(T('modal.gamesOf',{name:A.name}))}"></div>
  <div class="pl"><b>${esc(B.name)}<small>${esc(B.club)}</small></b><input id="sb" type="number" inputmode="numeric" min="0" max="9" value="${rs.wo?'':rs.b??''}" aria-label="${esc(T('modal.gamesOf',{name:B.name}))}"></div>
  <div class="qk">${qk.join('')}</div>${needsPoints(m,rs)?ptRow(A,B,rs):''}
  ${woRow(A,B)}
  <div class="dr"><button id="mClr">${esc(T('modal.clear'))}</button><span><button id="mX">${esc(T('modal.close'))}</button> <button class="pri" id="mOk">${esc(T('modal.save'))}</button></span></div>`;
  $('#ov').classList.add('on');setTimeout(()=>$('#sa').focus(),30)}
const woRow=(A,B)=>`<div class="qk"><button data-wo="a">${esc(T('modal.wo',{name:A.name}))}</button><button data-wo="b">${esc(T('modal.wo',{name:B.name}))}</button></div>
  <div class="qk"><button data-ret="a">${esc(T('modal.ret',{name:A.name}))}</button><button data-ret="b">${esc(T('modal.ret',{name:B.name}))}</button></div><p class="note">${esc(T('modal.retHint'))}</p>`;
/* 得失ポイント差まで比べる必要がある対戦（またはポイントを入れ済みの対戦）だけ、ポイントの欄を出す */
function needsPoints(m,rs){const sec=S[m.key];if(rs&&rs.pa!=null&&rs.pa!=='')return true;if(!sec||sec.kind!=='rr')return false;const st=S.standing(sec.key);return st.needP.some(x=>x.i===m.i&&x.j===m.j)}
const ptRow=(A,B,rs)=>`<div class="pp"><p>${esc(T('modal.points'))}</p><div class="pl"><b>${esc(A.name)}</b><input id="pa" type="number" inputmode="numeric" min="0" max="999" value="${rs.pa??''}" aria-label="${esc(T('modal.pointsOf',{name:A.name}))}"></div><div class="pl"><b>${esc(B.name)}</b><input id="pb" type="number" inputmode="numeric" min="0" max="999" value="${rs.pb??''}" aria-label="${esc(T('modal.pointsOf',{name:B.name}))}"></div></div>`;
const ptVal=()=>{const a=$('#pa'),b=$('#pb');if(!a||!b||a.value===''||b.value==='')return{};return{pa:+a.value,pb:+b.value}};
function openTeam(m,A,B,rs,g,sec){tLeague=sec.kind==='rr';const TM=teamOf(CUR()),even=TM.bouts.length%2===0;
  const sel=(k,v)=>{const o=['<option value="">—</option>'];for(let i=0;i<g;i++)o.push(g+'-'+i);for(let i=g-1;i>=0;i--)o.push(i+'-'+g);
    return`<select data-b="${k}">${o.map(x=>x.startsWith('<')?x:`<option${x===v?' selected':''}>${x}</option>`).join('')}</select>`};
  const repNote=T(TM.tie==='games'?(tLeague?'team.repLeague':'team.repKO'):'team.repTie');
  $('#dlg').innerHTML=`<h3>#${m.no} · ${esc(sec.title)} · ${esc(T('team.title'))}${esc(slotText(S.slot&&S.slot[m.id]))}</h3>
  <div class="tm"><b>${esc(A.name)}</b><i>vs</i><b>${esc(B.name)}</b></div>
  ${TM.bouts.map((x,i)=>`<div class="bt"><span>${esc(T('team.boutN',{n:i+1}))}<small>${esc(bName(x))}</small></span>${sel(i,(rs.bouts||[])[i]||'')}</div>`).join('')}
  ${even?`<div class="bt rp"><span>${esc(T('team.rep'))}<small>${esc(repNote)}</small></span>${sel('rep',rs.repS||'')}</div>`:''}
  <p class="tsum" id="tSum"></p>${needsPoints(m,rs)?ptRow(A,B,rs):''}
  ${woRow(A,B)}
  <div class="dr"><button id="mClr">${esc(T('modal.clear'))}</button><span><button id="mX">${esc(T('modal.close'))}</button> <button class="pri" id="mOkT">${esc(T('modal.save'))}</button></span></div>`;
  $('#ov').classList.add('on');teamCalc();setTimeout(()=>{const f=$('#dlg select');f&&f.focus()},30)}
let tLeague=false;
function teamCalc(){const TM=teamOf(CUR()),n=TM.bouts.length,nd=need(TM);let wa=0,wb=0,gA=0,gB=0,filled=0;const bouts=[];
  document.querySelectorAll('#dlg [data-b]').forEach(el=>{if(el.dataset.b==='rep')return;const v=el.value;bouts.push(v);if(!v)return;filled++;const[a,b]=v.split('-').map(Number);gA+=a;gB+=b;a>b?wa++:wb++});
  const rv=($('#dlg [data-b=rep]')||{}).value||'';let rep=null;if(rv){const[a,b]=rv.split('-').map(Number);rep=a>b?'a':'b'}
  const names=[...document.querySelectorAll('#dlg .tm b')].map(b=>b.textContent);let msg,ok=false,tg=null,draw=false;const v={a:wa,b:wb,ga:gA,gb:gB};
  if(wa>=nd||wb>=nd){ok=true;msg=T('team.win',{...v,name:wa>wb?names[0]:names[1]})}
  else if(filled===n&&wa===wb&&TM.tie==='games'&&gA!==gB){ok=true;tg=gA>gB?'a':'b';msg=T('team.winGames',{...v,name:gA>gB?names[0]:names[1]})}
  else if(filled===n&&wa===wb&&tLeague&&drawOK(TM)&&!rep){ok=true;draw=true;msg=T('team.draw',v)}
  else if(filled===n&&wa===wb){if(rep){ok=true;msg=T(TM.tie==='games'?'team.winRepG':'team.winRep',{...v,name:rep==='a'?names[0]:names[1]})}else msg=T(TM.tie==='games'?'team.needRepG':'team.needRep',v)}
  else msg=T('team.prog',{...v,k:nd-Math.max(wa,wb)});
  $('#tSum').textContent=msg;return{ok,r:{a:wa,b:wb,bouts,gA,gB,...(tg?{tg}:draw?{draw:true}:rep&&wa===wb?{rep,repS:rv}:{})}}}
$('#dlg').addEventListener('change',e=>{if(e.target.dataset.b!==undefined)teamCalc()});
function closeModal(){$('#ov').classList.remove('on');mId=mSeen=null}
function saveRes(r){const t=CUR();setRes(t,mId,r);touch();closeModal();keepView(render)}
$('#dlg').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.q){const[a,c]=b.dataset.q.split('-').map(Number);if($('#pa')){$('#sa').value=a;$('#sb').value=c;$('#pa').focus();return}saveRes({a,b:c})}
  else if(b.dataset.wo)saveRes({wo:b.dataset.wo});
  // 途中棄権：棄権した側の相手の勝ち（列の end_reason = retired）。入れてあったゲーム数は残す
  else if(b.dataset.ret){const w=b.dataset.ret==='a'?'b':'a',a=$('#sa')?$('#sa').value:'',c=$('#sb')?$('#sb').value:'';saveRes({wo:w,ret:true,...(a!==''&&c!==''?{a:+a,b:+c}:{})})}
  else if(b.id==='mOkT'){const c=teamCalc();if(!c.ok){toast(T('toast.undecided'));return}saveRes({...c.r,...ptVal()})}
  else if(b.id==='pX')closeModal();else if(b.id==='pGo')doPrint();
  else if(b.id==='mClr')saveRes(null);else if(b.id==='mX')closeModal();
  else if(b.id==='mOk'){const a=$('#sa').value,c=$('#sb').value;if(a===''||c===''){toast(T('toast.bothGames'));return}if(+a===+c){toast(T('toast.tie'));return}saveRes({a:+a,b:+c,...ptVal()})}});
$('#ov').addEventListener('click',e=>{if(e.target.id==='ov')closeModal()});
document.addEventListener('keydown',e=>{if(!mId)return;if(e.key==='Escape')closeModal();if(e.key==='Enter'&&e.target.tagName==='INPUT'&&$('#mOk'))$('#mOk').click()});

document.addEventListener('click',e=>{if(PUB)return;
  const m=e.target.closest('[data-m]');if(m&&!e.target.closest('#dlg')){openModal(m.dataset.m);return}
  const up=e.target.closest('[data-up]');if(up){const[key,i]=up.dataset.up.split(':');const st=S.standing(key);const o=[...st.order];const k=+i;[o[k-1],o[k]]=[o[k],o[k-1]];const ss=CUR().settings;ss.manual[key]=o;logManual(ss,key);touch();render();return}
  const rs=e.target.closest('[data-reset]');if(rs){const ss=CUR().settings;delete ss.manual[rs.dataset.reset];logManual(ss,rs.dataset.reset);touch();render();return}
  if(e.target.id==='prBtn'){openPrint();return}
  if(e.target.id==='cpSum'){const s=summary().text;navigator.clipboard?.writeText(s).then(()=>toast(T('toast.sumCopied')),()=>{$('#bkTxt').value=s;$('#bk').open=true;toast(T('toast.copyBelow'))})}});

// 抽選の結果を決めた人と日時（settings.manual_log。schema.md 付録D・TP-12）
function logManual(ss,key){ss.manual_log=ss.manual_log||{};ss.manual_log[key]={by:Store.userId(),at:new Date().toISOString()}}

/* ---------- 設定フォーム ---------- */
$('#form').addEventListener('input',e=>{const t=CUR(),c=t.settings.cfg,el=e.target;
  if(el.id==='fTitle'){t.name=el.value;renderHead()}else if(el.id==='fDate')t.held_on=el.value||null;else if(el.id==='fStatus')t.status=el.value;else if(el.id==='fTarget')t.settings.target=+el.value;else if(el.id==='fEntries')t.settings.entry_text=el.value;
  else if(el.name==='fmt')c.format=el.value;else if(el.id==='fGs')c.groupSize=+el.value;else if(el.id==='fAdv')c.advance=+el.value;else if(el.id==='fFinal')c.finalFmt=el.value;
  else if(el.id==='fR2')c.rankFmt[2]=el.value;else if(el.id==='fR3')c.rankFmt[3]=el.value;else if(el.id==='fR4')c.rankFmt[4]=el.value;
  else if(el.id==='fThird')c.third=el.checked;else if(el.id==='fConsol')c.consol=el.checked;else if(el.id==='fAvoid')c.avoid=el.checked;else if(el.id==='fDraw')c.draw=el.value;
  else if(el.name==='kind'){c.team=c.team||{on:false,bouts:['D','D','D']};c.team.on=el.value==='team'}
  else if(el.id==='fBouts'){const n=+el.value,b=c.team.bouts;c.team.bouts=Array.from({length:n},(_,i)=>b[i]||'D')}
  else if(el.dataset.bt!==undefined)c.team.bouts[+el.dataset.bt]=el.value;
  else if(el.id==='fTie')c.team.tie=el.value;
  else if(el.id==='lang')return;
  t.format=fmtOf(t);armed=false;$('#genWarn').hidden=true;hints();touch()});
$('#form').addEventListener('click',e=>{const b=e.target.closest('[data-pre]');if(!b)return;const c=CUR().settings.cfg;c.team.bouts=b.dataset.pre.split('');$('#fBouts').value=c.team.bouts.length;armed=false;hints();touch()});
$('#gen').addEventListener('click',()=>{const t=CUR();if(parseEntries(t.settings.entry_text).length<2){toast(T('rec.few'));return}
  if(t.draw&&Object.keys(RES(t)).length&&!armed){armed=true;hints();
    // 作り直す前に、この大会の対戦に結びついた試合（採点票など）の件数を知らせる（schema.md TP-10）
    const w=$('#genWarn');w.hidden=false;w.textContent=T('gen.checking');Store.linkedMatches(t.id).then(n=>{if(armed)w.textContent=n==null?T('gen.linkedUnknown'):T(n?'gen.linked':'gen.linkedNone',{n})});return}
  armed=false;$('#genWarn').hidden=true;generate(t);delete t.sample;touch();hints();render();$('#setup').open=false;$('#sum').scrollIntoView({behavior:'smooth'})});

/* ---------- 大会の切り替え ---------- */
const resetDel=()=>{delArmed=false;$('#tDel').textContent=T('hdr.del')};
$('#tSel').addEventListener('change',e=>{cur=e.target.value;armed=false;resetDel();fillSetup();render();Store.saveLocal()});
$('#tNew').addEventListener('click',()=>{const t=newTournament(T('misc.newName'));all[t.id]=t;cur=t.id;touch();fillSetup();render();$('#fTitle').focus()});
$('#tDel').addEventListener('click',async()=>{if(!delArmed){delArmed=true;$('#tDel').textContent=T('hdr.delSure');setTimeout(resetDel,4000);return}
  const t=CUR();resetDel();Store.remove(t);
  if(!Object.keys(all).length){const n=newTournament(T('misc.newName'));all[n.id]=n}cur=Object.values(all).sort((a,b)=>b.updated-a.updated)[0].id;Store.saveLocal();fillSetup();render();toast(T('toast.deleted'))});
$('#lang').addEventListener('change',e=>setLang(e.target.value));

/* ---------- バックアップ ---------- */
const copyText=(s,ok)=>{$('#bkTxt').value=s;navigator.clipboard?.writeText(s).then(()=>toast(T(ok)),()=>toast(T('toast.copyAbove')))};
$('#bkCopy').addEventListener('click',()=>copyText(JSON.stringify(CUR()),'toast.copied'));
// 端末にあるすべての大会（新しい形）。変換する前の古い形の控え（before）も一緒に書き出す
function bundle(){let before={};for(const k of[LS+'-before-v2',LS_BEFORE])try{Object.assign(before,JSON.parse(localStorage.getItem(k)||'{}'))}catch(e){}
  return JSON.stringify({app:'softtennis-draw',kind:'all',key:LS,sv:SCHEMA_V,exported_at:new Date().toISOString(),count:Object.keys(all).length,all,before})}
$('#bkAll').addEventListener('click',()=>copyText(bundle(),'toast.allCopied'));
$('#bkAllFile').addEventListener('click',async()=>{const s=bundle();$('#bkTxt').value=s;const d=new Date(),nm=T('bk.fileName',{date:d.getFullYear()+pad2(d.getMonth()+1)+pad2(d.getDate())});
  if(!dl){toast(T('toast.noFile'));return}
  try{await dl.save({filename:nm,data:s});toast(T('toast.saved'))}catch(e){toast(T(e&&e.code==='declined'?'toast.declined':'toast.saveFail'))}});
$('#bk').addEventListener('toggle',()=>{$('#bkN').textContent=Object.keys(all).length});
// 1大会を読みこむ（古い形も変換する）。同じ大会がすでにあれば、ID を新しくした写しとして足す
function importOne(x){const t=migrateTournament(x&&typeof x==='object'?JSON.parse(JSON.stringify(x)):null);if(!t||!t.settings)return null;
  if(!all[t.id]){syncBouts(t);all[t.id]=t;Store.enqueue(t.id,'put');return t.id}
  const c=cloneTournament(t);c.name=T('bk.copyName',{name:c.name||T('misc.untitled')});syncBouts(c);all[c.id]=c;Store.enqueue(c.id,'put');return c.id}
$('#bkLoad').addEventListener('click',()=>{let n=0,last=null;try{const x=JSON.parse($('#bkTxt').value);
  if(x&&x.kind==='all'&&x.all){for(const t of Object.values(x.all)){const id=importOne(t);if(id){last=id;n++}}}
  else{last=importOne(x);n=last?1:0}}catch(e){}
  if(!n){toast(T('toast.loadFail'));return}
  cur=last;Store.saveLocal();fillSetup();render();toast(T('toast.loaded',{n}))});
