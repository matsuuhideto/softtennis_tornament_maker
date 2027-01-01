/* 大会組み合わせ — model.js（データの形）
   大会1つ＝1つのまとまり（schema.md 版5.4 の tournaments ＋ tournament_entries ＋ tournament_bouts を1つにまとめた形）。
   データ形式の版は SCHEMA_V（大会ごとに sv）。古い形は migrate.js が読みこむときに変換する。
   項目と schema.md の対応は docs/data-mapping.md。
   ※ classic script。index.html で決まった順に読みこみ、上の階層の名前を共有します。 */
// データ形式の版（大会ごとに sv）。版3＝schema.md 版5.5 に合わせた形
const SCHEMA_V=3;
// schema.md 付録D の版（settings_v・score_v）
const SETTINGS_V=1,SCORE_V=1;
const defCfg=()=>({format:'lg',groupSize:3,advance:1,finalFmt:'ko',rankFmt:{2:'ko',3:'none',4:'none'},consol:false,third:false,draw:'order',avoid:true,team:{on:false,bouts:['D','D','D']}});
const defSettings=()=>({target:4,entry_text:'',cfg:defCfg(),draw_cfg:null,gen:null,sched:null,print:null,manual:{},manual_log:{},dq:{}});
// 新しい大会（tournaments の1行に相当。参加者と対戦は entries・bouts に持つ）
function newTournament(name){const now=Date.now();
  return{sv:SCHEMA_V,id:newId(),team_id:null,name:name||'',format:'lg',held_on:null,visibility:'private',public_consent_at:null,public_consent_by:null,status:'draft',
    settings:defSettings(),settings_v:SETTINGS_V,entries:[],draw:null,bouts:[],created:now,updated:now,deleted_at:null}}

/* ---- 設定まわり ---- */
// 団体戦の設定。組み合わせを作ったあとは、作ったときの設定（draw_cfg）を使う
const teamOf=t=>{const c=t.settings.draw_cfg||t.settings.cfg;return c.team&&c.team.on?c.team:null};
const need=tm=>Math.floor(tm.bouts.length/2)+1;
const drawOK=tm=>!!(tm&&tm.bouts.length%2===0&&tm.tie==='games');
const fmtOf=t=>(t.settings.draw_cfg||t.settings.cfg).format;

/* ---- 参加者の入力（1行に「名前, 所属」）を1件ずつに分ける ---- */
const SEP=/[・･\/／]/;
function parseLine(l){const p=l.split(/[,\t，、]/).map(s=>s.trim()).filter(Boolean);let names,clubs;
  if(p.length===1){const m=[...p[0].matchAll(/([^・･\/／（(]+)[（(]([^）)]+)[）)]/g)];if(!m.length)return{name:p[0],club:'',clubs:[],names:[p[0]]};names=m.map(x=>x[1].trim());clubs=m.map(x=>x[2].trim())}
  else{names=p[0].split(SEP).map(s=>s.trim()).filter(Boolean);clubs=p.slice(1).flatMap(s=>s.split(SEP)).map(s=>s.trim()).filter(Boolean)}
  if(names.length>=2&&clubs.length===names.length&&new Set(clubs).size>1)return{name:names.join('・'),club:clubs.join('・'),clubs,names};
  return{name:names.join('・'),club:[...new Set(clubs)].join('・'),clubs,names}}
function parseEntries(txt){return String(txt||'').split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(parseLine)}
// tournament_entries の形にする。entry_no＝入力した順の番号、seed＝組み合わせの並び順（generate で入る）
function entryRows(txt,team){return parseEntries(txt).map((x,i)=>({id:newId(),entry_no:i+1,entry_name:x.name,affiliation:x.club,
  members:team?[]:x.names,clubs:x.clubs,seed:null,group_no:null,status:'active',legacy_id:null,linked_team_id:null}))}

/* ---- 名前と所属だけを直す（参加者の欄と、いまの組み合わせを見くらべる。参加者の ID・並び・結果は変えない） ----
   返すもの：null＝同じ／{kind:'count'}＝組の数がちがう／{kind:'order'}＝並びがちがう（行を入れかえた・途中に足した）／{kind:'names',list:[{id,no,from,to}]}＝名前だけ直せる */
const nameKey=(n,c)=>n+'|'+c;
function nameDiff(t){if(!t.draw||!t.entries.length)return null;const P=parseEntries(t.settings.entry_text),E=[...t.entries].sort((a,b)=>a.entry_no-b.entry_no);
  const ks=E.map(e=>nameKey(e.entry_name,e.affiliation||'')),kp=P.map(x=>nameKey(x.name,x.club));
  if(P.length!==E.length)return{kind:'count'};const at=P.map((x,i)=>i).filter(i=>kp[i]!==ks[i]);if(!at.length)return null;
  // 直した行が、ほかの行にいる組と同じ名前になったら、並びを変えたとみなす（別の組の結果に付くのを防ぐ）
  const names=new Set(E.map(e=>e.entry_name));if(at.some(i=>ks.includes(kp[i])||P[i].name!==E[i].entry_name&&names.has(P[i].name)))return{kind:'order'};
  return{kind:'names',list:at.map(i=>({id:E[i].id,no:i+1,from:E[i],to:P[i]}))}}
function fixNames(t){const d=nameDiff(t);if(!d||d.kind!=='names')return 0;const team=!!teamOf(t);
  for(const x of d.list){const e=t.entries.find(y=>y.id===x.id);e.entry_name=x.to.name;e.affiliation=x.to.club;e.members=team?[]:x.to.names;e.clubs=x.to.clubs}
  planMemo.delete(t);return d.list.length}

/* ---- 組み合わせ（画面の計算が使う形）。entries と draw から作る ---- */
const planMemo=new WeakMap();
function PLAN(t){if(!t.draw)return null;const k=t.settings.gen+'|'+t.entries.length;const c=planMemo.get(t);if(c&&c.k===k)return c.v;
  const v={teams:t.entries.map(e=>({id:e.id,name:e.entry_name,club:e.affiliation,clubs:e.clubs||[],no:e.entry_no})),
    order:t.draw.order,groups:t.draw.groups||[],rr:t.draw.rr||null,cfg:t.settings.draw_cfg};
  planMemo.set(t,{k,v});return v}

/* ---- 対戦の結果。保存は tournament_bouts の形（score・winner）。画面の計算は従来の形（a・b など）で読む ---- */
// 画面の形 → score（個人戦 games、団体戦 matches・games・bouts、ポイント points、不戦勝 wo）
function scoreOf(r,team){if(!r)return null;
  // 不戦勝 {wo}、途中棄権 {wo, retired:true, games}（列の end_reason は default／retired）
  if(r.wo){const s={wo:r.wo};if(r.ret){s.retired=true;if(r.a!=null&&r.b!=null&&r.a!==''&&r.b!=='')s.games=[+r.a,+r.b]}return s}
  const s=team?{matches:[+r.a,+r.b],games:[+r.gA||0,+r.gB||0],bouts:r.bouts||[]}:{games:[+r.a,+r.b]};
  if(team&&r.repS)s.rep=r.repS;if(r.rep)s.decided='rep';if(r.tg)s.decided='games';if(r.draw)s.draw=true;
  if(r.pa!=null&&r.pb!=null&&r.pa!==''&&r.pb!=='')s.points=[+r.pa,+r.pb];return s}
// 列の winner：a / b / draw（引き分け）／ null（まだ結果がない）
const winnerOf=r=>!r?null:r.wo?r.wo:r.draw?'draw':r.a>r.b?'a':r.b>r.a?'b':(r.rep||r.tg||null);
// score → 画面の形
function resOfBout(b){const s=b&&b.score;if(!s)return null;if(s.wo){const w={wo:s.wo};if(s.retired||b.end_reason==='retired'){w.ret=true;if(s.games){w.a=s.games[0];w.b=s.games[1]}}return w}let r;
  if(s.matches){r={a:s.matches[0],b:s.matches[1],gA:(s.games||[])[0]||0,gB:(s.games||[])[1]||0,bouts:s.bouts||[]};if(s.rep)r.repS=s.rep}
  else r={a:(s.games||[])[0],b:(s.games||[])[1]};
  if(s.decided==='rep'&&(b.winner==='a'||b.winner==='b'))r.rep=b.winner;if(s.decided==='games'&&(b.winner==='a'||b.winner==='b'))r.tg=b.winner;if(s.draw||b.winner==='draw')r.draw=true;
  if(s.points){r.pa=s.points[0];r.pb=s.points[1]}return r}
const resMemo=new WeakMap();
// 対戦のキー（'P0-0-1' など）→ 結果 の表
function RES(t){const k=t.updated+'|'+t.bouts.length+'|'+t.settings.gen;const c=resMemo.get(t);if(c&&c.k===k)return c.v;
  const v={};for(const b of t.bouts)if(b.gen===t.settings.gen&&!b.deleted_at){const r=resOfBout(b);if(r)v[b.key]=r}resMemo.set(t,{k,v});return v}
const boutId=(t,key)=>detUUID('st-draw-bout|'+t.id+'|'+t.settings.gen+'|'+key);
const newBout=(id,key,gen)=>({id,key,gen,stage:null,round:null,slot:null,no:null,entry_a:null,entry_b:null,score:null,score_v:SCORE_V,winner:null,end_reason:null,court:null,scheduled_at:null,played_at:null,deleted_at:null});
function boutOf(t,key){let b=t.bouts.find(x=>x.key===key&&x.gen===t.settings.gen&&!x.deleted_at);
  if(!b){b=newBout(boutId(t,key),key,t.settings.gen);t.bouts.push(b)}return b}
// 結果を書く（r が null なら消す）。対戦の ID は組み合わせを作り直すまで変わらない
function setRes(t,key,r){const b=boutOf(t,key),team=!!teamOf(t);b.score=scoreOf(r,team);b.score_v=SCORE_V;b.winner=winnerOf(r);b.end_reason=r?(r.wo?(r.ret?'retired':'default'):'normal'):null;
  b.played_at=r?new Date().toISOString():null;resMemo.delete(t)}

/* 利用状況：今月の対戦数（schema.md 7-2 の定義）。月は日本時間で区切る（played_at は世界標準時の文字なので、そのまま比べると月初の朝9時までが前の月になる） */
const jstMonth=ms=>new Date(ms+9*3600000).toISOString().slice(0,7);
function usageOf(list,now){const ym=jstMonth(now);let n=0;const ts=new Set();
  for(const t of list){if(t.sample||t.deleted_at)continue;for(const b of t.bouts){const at=ISO_MS(b.played_at);
    if(at&&!b.deleted_at&&b.winner&&b.entry_a&&b.entry_b&&(b.end_reason||'normal')!=='default'&&jstMonth(at)===ym){n++;ts.add(t.id)}}}
  return{n,t:ts.size}}

/* 対戦の段階（stage）の名前。sec.key から決める（docs/data-mapping.md 3章） */
function stageOf(sec){const k=sec.key;if(sec.prelim)return'prelim:'+sec.gl;if(k==='L')return'league';if(k==='K')return'main';if(k==='F')return sec.kind==='rr'?'final_league':'final';
  if(sec.third)return'third';if(k==='C')return'consolation';if(/^R\d/.test(k))return(sec.kind==='rr'?'rank_league:':'rank:')+k.slice(1);return k}
/* 組み合わせのすべての対戦を tournament_bouts の行にそろえる（出場者・勝者・予定のコートを入れる）。保存のたびに呼ぶ */
function syncBouts(t){if(!t.draw)return;let X;try{X=build(t)}catch(e){return}
  let slots={};try{slots=scheduleSlots(X,t)}catch(e){}
  // 予定時刻（大会の日＋開始予定。日本時間）。大会の日がなければ空
  const at=time=>t.held_on&&/^\d{4}-\d{2}-\d{2}$/.test(t.held_on)&&time?t.held_on+'T'+time.padStart(5,'0')+':00+09:00':null;
  const keep=new Set();
  for(const m of Object.values(X.M)){if(!m.no)continue;const sec=X[m.key],b=boutOf(t,m.id);keep.add(b);
    b.stage=stageOf(sec);b.no=m.no;if(sec.kind==='ko'){b.round=m.r+1;b.slot=m.i+1}else{b.round=null;b.slot=sec.ms.indexOf(m)+1}
    const x=X.res(m.a),y=X.res(m.b);b.entry_a=x&&x!==BYE?x:null;b.entry_b=y&&y!==BYE?y:null;
    if(b.score){const o=X.outcome(m);b.winner=o==='a'||o==='b'?o:o==='d'?'draw':null}
    b.court=slots[m.id]?slots[m.id].c+1:null;b.scheduled_at=slots[m.id]?at(slots[m.id].time):null;if(b.score_v==null)b.score_v=SCORE_V}
  // 作り直しで消した対戦（deleted_at あり）は残す（schema.md TP-10）
  t.bouts=t.bouts.filter(b=>keep.has(b)||b.deleted_at||(b.gen===t.settings.gen&&b.score));resMemo.delete(t)}

/* ---- Supabase の行（schema.md 4-4）。いまは未接続。store.js の SupabaseDb が使う ---- */
function toRows(t,teamId){const s=JSON.parse(JSON.stringify(t.settings));const iso=v=>v?new Date(v).toISOString():null;
  return{tournament:{id:t.id,team_id:teamId,name:t.name,held_on:t.held_on||null,format:fmtOf(t),settings:s,settings_v:t.settings_v||SETTINGS_V,visibility:t.visibility,
      public_consent_at:t.public_consent_at||null,legacy_id:t.legacy_id||null,status:t.status,deleted_at:iso(t.deleted_at)},   // public_consent_by はデータベースが自動で入れる
    entries:t.entries.map(e=>({id:e.id,tournament_id:t.id,team_id:teamId,entry_no:e.entry_no,entry_name:e.entry_name,affiliation:e.affiliation,members:e.members,
      group_no:e.group_no||null,seed:e.seed,status:e.status||'active',legacy_id:e.legacy_id||null,linked_team_id:e.linked_team_id||null})),
    bouts:t.bouts.filter(b=>b.gen===t.settings.gen||b.deleted_at).map(b=>({id:b.id,tournament_id:t.id,team_id:teamId,stage:b.stage,round:b.round,slot:b.slot,entry_a:b.entry_a,entry_b:b.entry_b,
      score:b.score||{},score_v:b.score_v||SCORE_V,winner:b.winner,end_reason:b.end_reason||null,court:b.court!=null?String(b.court):null,scheduled_at:b.scheduled_at||null,played_at:b.played_at,deleted_at:b.deleted_at||null}))}}

// 大会の写し（読みこみで同じ大会がすでにあるとき）。大会・参加者・対戦の ID をすべて新しくする
function cloneTournament(t){const c=JSON.parse(JSON.stringify(t)),map={};c.id=newId();delete c.legacy_id;delete c.sample;delete c.at;c.visibility='private';c.public_consent_at=null;c.public_consent_by=null;
  c.entries.forEach(e=>{const n=newId();map[e.id]=n;e.id=n});const m=x=>x&&map[x]||x;
  if(c.draw){c.draw.order=c.draw.order.map(m);c.draw.groups=(c.draw.groups||[]).map(g=>g.map(m));if(c.draw.rr)c.draw.rr=c.draw.rr.map(m)}
  c.bouts.forEach(b=>{b.entry_a=m(b.entry_a);b.entry_b=m(b.entry_b);b.id=detUUID('st-draw-bout|'+c.id+'|'+b.gen+'|'+b.key)});return c}
