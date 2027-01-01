/* 大会組み合わせ — sync.js（複数の端末・画面で入れた内容を、項目ごとに合わせる）
   大会を「項目」に分け、変えた項目に時刻（t.at[項目]）をつける。合わせるときは、項目ごとに新しい方を残す。
   だから、コートごとの端末が別々の試合の結果を同時に入れても、どれも消えない。同じ項目を同時に変えたときだけ、あとの方が残る。
     name・held・status・pub・target・text・cfg・sched・print … 大会の設定
     draw … 組み合わせ（作り直すと世代 gen が変わる。参加者・組分け・並びをまとめて1つ）
     dq:世代:リーグ／m:世代:リーグ … リーグの失格／抽選の並び　e:参加者ID … 参加者の状態　n:参加者ID … 参加者の名前と所属　b:対戦ID … 対戦の結果
   時刻は「今」と「前の時刻＋1」の大きい方。端末の時計がずれていても、見て直した方が必ず新しくなる。
   保存や通信はしない（store.js の仕事）。
   ※ classic script。index.html で決まった順に読みこみ、上の階層の名前を共有します。 */
const jsn=v=>JSON.stringify(v===undefined?null:v);
const ISO_MS=s=>s?Date.parse(s)||0:0;
const PLAIN={name:['name'],held:['held_on'],status:['status'],pub:['visibility','public_consent_at','public_consent_by'],target:['s','target'],text:['s','entry_text'],cfg:['s','cfg'],sched:['s','sched'],print:['s','print']};
const genOf=t=>(t.settings&&t.settings.gen)||'';
const splitUnit=u=>{const i=u.indexOf(':');if(i<0)return[u];const k=u.slice(0,i),r=u.slice(i+1);if(k!=='dq'&&k!=='m')return[k,r];const j=r.indexOf(':');return[k,r.slice(0,j),r.slice(j+1)]};
// 何も入っていないときの値（これと同じなら「変えていない」とみなす）
const emptySig=u=>u.startsWith('e:')?'"active"':'null';
// 参加者の名前と所属（送る形）
const nameVal=e=>[e.entry_name||'',e.affiliation||'',e.members||[],e.clubs||[]];
// 大会の全項目の、いまの内容（比べるための文字）
function sigsOf(t){const o={},s=t.settings||{},g=genOf(t);
  for(const u in PLAIN)o[u]=jsn(unitValue(t,u));
  o.draw=jsn(g||null);
  for(const k in s.dq||{})o['dq:'+g+':'+k]=jsn(s.dq[k]);
  for(const k of new Set([...Object.keys(s.manual||{}),...Object.keys(s.manual_log||{})]))o['m:'+g+':'+k]=jsn(unitValue(t,'m:'+g+':'+k));
  for(const e of t.entries||[]){o['e:'+e.id]=jsn(e.status||'active');o['n:'+e.id]=jsn(nameVal(e))}
  for(const b of t.bouts||[])if(b.score)o['b:'+b.id]=jsn([b.score,b.end_reason||null,b.played_at||null]);
  return o}
// 項目の内容（送る形）
function unitValue(t,u){const s=t.settings||{},[k,a,key]=splitUnit(u);
  if(PLAIN[k]){const p=PLAIN[k];return p[0]==='s'?s[p[1]]:p.length>1?p.map(f=>t[f]??null):t[p[0]]}
  if(k==='draw')return t.draw?{gen:s.gen,draw:t.draw,draw_cfg:s.draw_cfg,entries:t.entries}:null;
  if(k==='dq')return a===genOf(t)?(s.dq||{})[key]:null;
  if(k==='m'){const m=(s.manual||{})[key],l=(s.manual_log||{})[key];return a===genOf(t)&&(m||l)?[m||null,l||null]:null}
  if(k==='e'){const e=(t.entries||[]).find(x=>x.id===a);return e?e.status||'active':null}
  if(k==='n'){const e=(t.entries||[]).find(x=>x.id===a);return e?nameVal(e):null}
  if(k==='b'){const b=(t.bouts||[]).find(x=>x.id===a);return b?{key:b.key,gen:b.gen,score:b.score,score_v:b.score_v,winner:b.winner,end_reason:b.end_reason,played_at:b.played_at}:null}
  return null}
// 項目を最後に変えた時刻。時刻のない（前の版の）結果は、結果を入れた日時で見る
const unitTs=(t,u,b)=>{const a=(t.at&&t.at[u])||0;if(!u.startsWith('b:'))return a;const x=b||(t.bouts||[]).find(y=>'b:'+y.id===u);return Math.max(a,x?ISO_MS(x.played_at):0)};
// 時刻のついた項目の一覧 {項目:時刻}
function tsMap(t){const o={...(t.at||{})};for(const b of t.bouts||[])if(b.score||o['b:'+b.id])o['b:'+b.id]=unitTs(t,'b:'+b.id,b);return o}
// 前に保存したとき（base＝sigsOf）から変わった項目に時刻をつけ、その一覧を返す
function stampUnits(t,base){if(!base)return[];const now=sigsOf(t),at=t.at=t.at||{},g=genOf(t),ch=[],n=Date.now();
  for(const u of new Set([...Object.keys(now),...Object.keys(base)])){const e=emptySig(u);if((now[u]??e)===(base[u]??e))continue;
    const[k,a]=splitUnit(u);if((k==='dq'||k==='m')&&a!==g||k==='e'&&!(u in now)||k==='n'&&!(u in now&&u in base)||k==='b'&&!(t.bouts||[]).some(b=>b.id===a))continue;   // 前の組み合わせの分
    at[u]=Math.max(n,unitTs(t,u)+1);ch.push(u)}
  pruneAt(t);return ch}
function pruneAt(t){const g=genOf(t),E=new Set((t.entries||[]).map(e=>e.id));for(const u in t.at){const[k,a]=splitUnit(u);if((k==='dq'||k==='m')&&a!==g||(k==='e'||k==='n')&&!E.has(a))delete t.at[u]}}
// 1項目を書きこむ。書けたら true（前の組み合わせの失格など、いまの組み合わせに関係ないものは書かない）
function applyUnit(t,u,v){const s=t.settings,[k,a,key]=splitUnit(u),c=x=>x==null?null:JSON.parse(JSON.stringify(x));
  if(PLAIN[k]){const p=PLAIN[k];if(p[0]==='s')s[p[1]]=c(v);else if(p.length>1)p.forEach((f,i)=>{t[f]=(v||[])[i]??null});else t[p[0]]=c(v);if(k==='pub'&&t.visibility==='public')delete t.consent_reset;return true}
  if(k==='draw'){if(!v||!v.draw)return false;if(v.gen!==s.gen){s.dq={};s.manual={};s.manual_log={}}s.gen=v.gen;s.draw_cfg=c(v.draw_cfg);t.draw=c(v.draw);t.entries=c(v.entries);return true}
  if(k==='dq'||k==='m'){if(a!==genOf(t))return false;const put=(f,x)=>{s[f]=s[f]||{};if(x==null)delete s[f][key];else s[f][key]=c(x)};
    if(k==='dq')put('dq',v);else{put('manual',v&&v[0]);put('manual_log',v&&v[1])}return true}
  if(k==='e'){const e=t.entries.find(x=>x.id===a);if(!e||!v)return false;e.status=v;return true}
  if(k==='n'){const e=t.entries.find(x=>x.id===a);if(!e||!Array.isArray(v)||!v[0])return false;[e.entry_name,e.affiliation,e.members,e.clubs]=c(v);return true}
  if(k==='b'){if(!v)return false;let b=t.bouts.find(x=>x.id===a);if(!b){b=newBout(a,v.key,v.gen);t.bouts.push(b)}
    b.score=c(v.score);b.score_v=v.score_v||SCORE_V;b.winner=v.winner||null;b.end_reason=v.end_reason||null;b.played_at=v.played_at||null;return true}
  return false}
// 合わせたあとの整え：前の組み合わせの対戦に印をつけ、出場者・コートなどを計算し直す
function settle(t){const g=genOf(t),d=new Date((t.at&&t.at.draw)||t.updated||Date.now()).toISOString();
  for(const b of t.bouts){if(b.gen!==g){if(!b.deleted_at)b.deleted_at=d}else b.deleted_at=null}
  t.format=fmtOf(t);pruneAt(t);resMemo.delete(t);planMemo.delete(t);syncBouts(t)}
const setAt=(t,u,ts)=>{if(ts){t.at=t.at||{};t.at[u]=Math.max(t.at[u]||0,ts)}};
// 大会 x の内容を t に合わせる（t の入れ物は変えない）。t が変わったら true
function mergeInto(t,x){if(!x.settings)return false;const newer=(x.updated||0)>(t.updated||0),A=sigsOf(t);let ch=false;
  // 名前は、時刻が同じなら取りかえない（名前の項目を知らない前の版の画面が、古い名前のまま送ってくることがある）
  const take=u=>{const a=unitTs(t,u),b=unitTs(x,u);return b>a||b===a&&newer&&!u.startsWith('n:')};
  if(genOf(x)!==genOf(t)&&take('draw')&&applyUnit(t,'draw',unitValue(x,'draw')))ch=true;
  if(genOf(x)===genOf(t))setAt(t,'draw',unitTs(x,'draw'));
  const have=new Set(t.bouts.map(b=>b.id));for(const b of x.bouts||[])if(!have.has(b.id)){t.bouts.push(JSON.parse(JSON.stringify(b)));if(b.score)ch=true}
  const B=ch?sigsOf(t):A,X=sigsOf(x);
  for(const u of new Set([...Object.keys(B),...Object.keys(X),...Object.keys(x.at||{})])){if(u==='draw')continue;const e=emptySig(u);
    if((B[u]??e)===(X[u]??e)){setAt(t,u,(x.at||{})[u]);continue}
    if(take(u)&&applyUnit(t,u,unitValue(x,u))){setAt(t,u,unitTs(x,u));ch=true}}
  if(newer)t.updated=x.updated;if(!t.legacy_id&&x.legacy_id)t.legacy_id=x.legacy_id;
  if(ch)settle(t);else resMemo.delete(t);return ch}
// 共有の保存場所の項目（recs＝[{u,at,v}]。v は文字）を t に合わせる。変わったら true
function applyRecs(t,recs){let ch=false;const pick=r=>{const a=unitTs(t,r.u);if(!(r.at>=a))return;let v;try{v=JSON.parse(r.v)}catch(e){return}
    // 同じ世代の組み合わせは中身が変わらない。入れ直すと、まだ送っていない参加者の状態や名前が、送ったときの内容に戻ってしまう
    if(jsn(unitValue(t,r.u))===jsn(v)||r.u==='draw'&&v&&v.gen===genOf(t)){setAt(t,r.u,r.at);return}
    if(applyUnit(t,r.u,v)){setAt(t,r.u,r.at);t.updated=Math.max(t.updated||0,r.at);ch=true}};
  recs.filter(r=>r.u==='draw').forEach(pick);recs.filter(r=>r.u!=='draw').forEach(pick);if(ch)settle(t);return ch}
/* 1大会を1つの文書で送るときの文字。1文書の上限（256KB）をこえそうなら、前の組み合わせの対戦のうち結果のないもの→すべての順に省く（端末には残る） */
const PACK_MAX=240*1024;
const byteLen=s=>{let n=2;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);n+=c<0x80?(c===34||c===92?2:1):c<0x800?2:c>=0xD800&&c<0xE000?2:3}return n};
function packT(t){let s=JSON.stringify(t);if(byteLen(s)<PACK_MAX)return s;const g=genOf(t);
  for(const f of[b=>b.gen===g||b.score,b=>b.gen===g]){s=JSON.stringify({...t,bouts:t.bouts.filter(f)});if(byteLen(s)<PACK_MAX)break}return s}
