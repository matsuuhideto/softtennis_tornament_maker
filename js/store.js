/* 大会組み合わせ — store.js（保存の窓口）
   データの読み書きは、すべてここを通す（選手ノート・スコアノートと同じ形）。
   保存先は「端末（いつも）」＋「クラウド（使えるときだけ）」。クラウドは差しかえられる：
     ・ClaudeDb：claude.ai 上の共有の保存場所（tournaments。今までと同じ場所）
     ・SupabaseDb：公開版で将来使う。いまは SUPABASE=null の未接続
   電波がないときは「送信待ち」にためて、つながったら送る（端末を閉じても待ちは残る）。
   複数の端末で同時に入れてもよいように、変えた項目だけを1つずつ別の文書で送り、受け取った側で項目ごとに合わせる（sync.js）。
   古い形の大会は読みこむときに版2へ変換し、変換前のデータは端末に残す（migrate.js）。
   ※ classic script。index.html で決まった順に読みこみ、上の階層の名前を共有します。 */

// 端末の保存場所（キー名は core.js の LS＝softtennis-draw-v1 のまま）。中身は {sv, all:{大会ID:大会}, cur}
const LSQ=LS+'-queue',LS_BEFORE=LS+'-before-v'+SCHEMA_V;
let all={},cur=null;
const CUR=()=>all[cur];
const withTimeout=(p,ms)=>{let to;return Promise.race([p,new Promise(r=>to=setTimeout(()=>r(null),ms))]).finally(()=>clearTimeout(to))};
async function claudeUse(name){for(let i=0;i<20&&!(window.claude&&window.claude.use);i++)await new Promise(r=>setTimeout(r,300));
  if(!(window.claude&&window.claude.use))return null;try{return await withTimeout(window.claude.use(name),10000)}catch(e){return null}}

/* ---- クラウドの保存先（アダプター） ----
   どのアダプターも同じ関数を持つ：init() → 使えれば true / list() → {docs:[大会…], gone:[{id,gone}], complete} / put(大会) / del(大会ID,消した時刻)
   listen(届いたら呼ぶ関数)（あれば。ほかの端末の変更をすぐ受け取る）
   putUnit(大会ID,項目,{at,v})・units(大会ID)・listenUnits(大会ID,届いたら呼ぶ関数)（あれば。項目ごとの保存。ro＝見るだけの人なら true） */

// claude.ai の共有の保存場所。1大会＝1文書（tournaments/<大会ID>）。中身は json に入れる（今までと同じ形の入れ物）
// 変えた項目は tournaments/<大会ID>/units/<項目>。消した大会は {gone:時刻} を残す（ほかの端末から戻ってこないように）
const ClaudeDb={
  async init(){if(!IS_ART)return false;const d=await claudeUse('db');if(!d)return false;this.d=d;
    try{const u=await claudeUse('user');if(u){this.uid=await u.id();if(u.can)this.ro=await u.can('data.write')===false}}catch(e){}return true},
  // 結びついた試合の件数（試合の表がないので確かめられない）
  async linkedMatches(){return null},
  col(){return this.d.collection('tournaments')},
  memo:new WeakMap(),   // 変わっていない文書は読み直さない
  read(s){const docs=[],gone=[];for(const x of s.docs){try{const v=x.data();if(!v)continue;if(v.gone){gone.push({id:x.id,gone:v.gone});continue}if(!v.json)continue;let d=this.memo.get(v);if(!d){d=JSON.parse(v.json);this.memo.set(v,d)}docs.push(d)}catch(e){}}
    return{docs,gone,complete:!(s.metadata&&s.metadata.fromCache)}},
  async list(){return this.read(await this.col().get())},
  async put(t){await this.col().doc(t.id).set({name:t.name||'',title:t.name||'',sv:t.sv,updated:t.updated,json:packT(t)})},
  async del(id,ts){if(!isUUID(id)){await this.col().doc(id).delete();return}
    await this.col().doc(id).set({name:'',title:'',gone:ts,updated:ts});const s=await this.ucol(id).get();for(const x of s.docs)await this.ucol(id).doc(x.id).delete()},
  listen(cb,err){return this.col().onSnapshot(s=>{const r=this.read(s);cb(r.docs,r.complete,r.gone)},err)},
  ucol(id){return this.col().doc(id).collection('units')},
  readU(s){return{recs:s.docs.map(x=>{const v=x.data();return v&&v.at?{u:x.id,at:v.at,v:v.v}:null}).filter(Boolean),complete:!(s.metadata&&s.metadata.fromCache)}},
  async units(id){return this.readU(await this.ucol(id).get())},
  async putUnit(id,u,rec){await this.ucol(id).doc(u).set(rec)},
  listenUnits(id,cb,err){return this.ucol(id).onSnapshot(s=>{const r=this.readU(s);cb(r.recs,r.complete)},err)}};

// Supabase（公開版で将来使う）。いまは未接続。
// つなぐときは SUPABASE に URL と「公開用キー（anon key）」を入れ、ログイン（auth）を用意する。
// ※ service_role キーは絶対にここに書かない。表は schema.md 版5.4 の tournaments・tournament_entries・tournament_bouts（toRows で行を作る）。
const SUPABASE=null; // 例：{url:'https://xxxx.supabase.co',anonKey:'…',teamId:'主催チームのID'}
const SupabaseDb={
  async init(){if(IS_ART||!SUPABASE||!this.token)return false;return true},   // token はログイン後に入れる
  h(){return{apikey:SUPABASE.anonKey,Authorization:'Bearer '+this.token,'Content-Type':'application/json',Prefer:'resolution=merge-duplicates'}},
  async list(){throw new Error('not implemented: read tournaments + tournament_entries + tournament_bouts and build v3 tournaments')},
  // 組み合わせを作り直す前に、結びついた試合の件数を確かめる（schema.md 6章 tournament_linked_matches）
  async linkedMatches(tid){const x=await fetch(SUPABASE.url+'/rest/v1/rpc/tournament_linked_matches',{method:'POST',headers:this.h(),body:JSON.stringify({tid})});if(!x.ok)throw new Error(x.status);return +(await x.json())},
  async put(t){const r=toRows(t,SUPABASE.teamId);
    for(const[tb,b]of[['tournaments',[r.tournament]],['tournament_entries',r.entries],['tournament_bouts',r.bouts]])if(b.length){const x=await fetch(SUPABASE.url+'/rest/v1/'+tb,{method:'POST',headers:this.h(),body:JSON.stringify(b)});if(!x.ok)throw new Error(x.status)}},
  async del(id){const x=await fetch(SUPABASE.url+'/rest/v1/tournaments?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:this.h(),body:JSON.stringify({deleted_at:new Date().toISOString()})});if(!x.ok)throw new Error(x.status)}};

const Store={mode:'loading',remote:null,queue:new Map(),busy:false,timer:null,onChange:null,last:null,
  base:new Map(),     // 大会ID → 最後に保存・取りこみした内容（sigsOf）。何を変えたかを見分ける
  uq:new Map(),       // 送信待ちの項目（'大会ID|項目'）
  have:new Map(),     // 共有にある大会の文書 → その項目の時刻
  seenU:new Map(),    // 共有にある項目の文書 → 時刻（大会ID → {項目:時刻}）
  lastU:new Map(),lastP:new Map(),watching:null,unwatch:null,lost:null,
  note(t){this.base.set(t.id,sigsOf(t))},
  loadLocal(){let s=null;try{s=localStorage.getItem(LS);const d=JSON.parse(s||'null');if(d&&d.all&&typeof d.all==='object'){all=d.all;cur=d.all[d.cur]?d.cur:Object.keys(d.all)[0]||null}}catch(e){all={};if(s)try{localStorage.setItem(LS+'-broken',s)}catch(e2){}}this.last=s;   // 読めないデータは、上書きする前に控えを残す
    Object.values(all).forEach(t=>{if(!isOldTournament(t))this.note(t)});
    try{JSON.parse(localStorage.getItem(LSQ)||'[]').forEach(e=>{if(Array.isArray(e))this.queue.set(e[0],e[1])})}catch(e){}},
  // 同じ端末の別の画面（タブ）が保存した大会を取りこむ（項目ごとに新しい方を残す。last＝この画面が最後に読んだ・書いた内容）。変わったら true
  pull(){let s,o,b,ch=false;try{s=localStorage.getItem(LS);if(!s||s===this.last)return false;o=JSON.parse(s).all}catch(e){return false}if(!o||!Object.keys(o).length)return false;
    try{b=JSON.parse(this.last).all}catch(e){}b=b||{};this.last=s;const up=x=>x&&x.updated||0;
    for(const id in o){const x=isOldTournament(o[id])?migrateTournament(o[id]):o[id];if(!x||!x.id)continue;const t=all[x.id];if(!t&&b[id]&&up(x)<=up(b[id]))continue;
      if(!t)all[x.id]=x;else if(!mergeInto(t,x))continue;this.note(all[x.id]);ch=true}
    for(const id in all)if(!o[id]&&b[id]&&up(all[id])<=up(b[id])){delete all[id];ch=true}   // 別の画面で消した大会（こちらで続きを入れていれば残す）
    // 触っていないサンプルを表示中なら、別の画面で作った大会に切りかえる
    const real=Object.values(all).filter(t=>!t.sample).sort((x,y)=>up(y)-up(x));if(real.length&&all[cur]&&all[cur].sample&&!o[cur]){delete all[cur];ch=true}
    if(!all[cur])cur=real.length?real[0].id:Object.keys(all)[0]||null;return ch},
  saveLocal(){this.pull();try{const s=JSON.stringify({sv:SCHEMA_V,all,cur});localStorage.setItem(LS,s);this.last=s}catch(e){toast(T('st.noLocal'))}this.watch()},
  saveQueue(){try{localStorage.setItem(LSQ,JSON.stringify([...this.queue]))}catch(e){}},
  // 古い形を版2に変換（何度実行しても同じ結果）。変換前のデータは LS_BEFORE に残す
  migrate(){const old=Object.values(all).filter(isOldTournament);if(!old.length)return[];
    try{const prev=JSON.parse(localStorage.getItem(LS_BEFORE)||'{}');old.forEach(x=>{const k=String(x.id);if(k&&!prev[k])prev[k]=JSON.parse(JSON.stringify(x))});localStorage.setItem(LS_BEFORE,JSON.stringify(prev))}catch(e){}
    const ch=[];for(const x of old){const y=migrateTournament(x);if(!y)continue;if(y.id!==x.id){delete all[x.id];this.queue.delete(x.id);if(cur===x.id)cur=y.id}
      syncBouts(y);all[y.id]=y;this.note(y);ch.push(y.id)}
    this.saveLocal();ch.forEach(id=>this.enqueue(id,'put'));return ch},
  // 大会を保存（端末にすぐ、クラウドには送信待ちを経由して）
  // 試合の結果だけを変えたときは、その項目だけを送る。設定などを変えたときは大会の文書も新しくする
  put(t){const ch=stampUnits(t,this.base.get(t.id));t.updated=Math.max(Date.now(),(t.updated||0)+1);t.sv=SCHEMA_V;delete t.sample;syncBouts(t);all[t.id]=t;this.note(t);this.saveLocal();
    const known=this.have.has(t.id);if(known)ch.forEach(u=>this.uq.set(t.id+'|'+u,1));
    if(!known||ch.some(u=>!u.startsWith('b:')))this.enqueue(t.id,'put');else if(ch.length)this.kick()},
  remove(t){const ts=Math.max(Date.now(),(t.updated||0)+1);delete all[t.id];this.forget(t.id);this.saveLocal();this.enqueue(t.id,'del@'+ts);if(t.legacy_id)this.enqueue(t.legacy_id,'del@'+ts)},
  forget(id){this.base.delete(id);for(const k of[...this.uq.keys()])if(k.startsWith(id+'|'))this.uq.delete(k)},
  enqueue(id,op){if(this.mode==='local')return;if(op==='put'&&all[id]&&!this.base.has(id))this.note(all[id]);this.queue.set(id,op||'put');this.saveQueue();this.kick()},
  kick(ms){if(this.mode==='local')return;if(this.mode==='cloud')this.status();clearTimeout(this.timer);this.timer=setTimeout(()=>this.flush(),ms||700)},
  status(){if(this.mode!=='cloud'){setStatus(T('st.local'));return}if(this.remote&&this.remote.ro){setStatus(T('st.readonly'));return}
    setStatus(T(this.queue.size||this.uq.size?(navigator.onLine===false?'st.queueOffline':'st.saving'):this.bad?'st.cloudFail':'st.saved'))},
  async flush(){if(this.mode==='loading')return;if(this.mode!=='cloud'||!this.remote){this.status();return}if(this.busy)return;this.busy=true;
    if(this.remote.ro){this.uq.clear();this.queue.clear();this.saveQueue();this.busy=false;this.status();return}   // 見るだけの人の変更は、この端末にだけ残る
    this.bad=false;let again=0;
    // 1つずつ順に送る。送る間に同じ項目がまた変わったら、もう一度送信待ちに入る（だから先に待ちから外す）
    try{for(;;){let send,back;
      if(this.uq.size){const k=this.uq.keys().next().value,i=k.indexOf('|'),id=k.slice(0,i),u=k.slice(i+1),t=all[id];this.uq.delete(k);if(!t)continue;
        const rec={at:unitTs(t,u),v:jsn(unitValue(t,u))};if(!rec.at)continue;
        send=async()=>{await this.remote.putUnit(id,u,rec);const s=this.seenU.get(id);if(s)s[u]=Math.max(s[u]||0,rec.at)};back=()=>this.uq.set(k,1)}
      else if(this.queue.size){const[id,op]=this.queue.entries().next().value,t=all[id];this.queue.delete(id);
        if(op.startsWith('del'))send=()=>this.remote.del(id,+op.slice(4)||Date.now());else if(t){const m=tsMap(t);send=async()=>{await this.remote.put(t);this.have.set(id,m)}}else{this.saveQueue();continue}
        back=()=>{if(!this.queue.has(id))this.queue.set(id,op)}}
      else break;
      try{await send()}catch(e){if(e&&(e.code==='invalid_argument'||e.code==='quota_exceeded'))this.bad=true;else{back();again=e&&e.code==='resource_exhausted'?10000:3000;throw e}}   // 何度送っても通らないものは飛ばして、ほかを送る
      this.saveQueue()}}
    catch(e){this.saveQueue();setStatus(T('st.cloudFail'));clearTimeout(this.timer);this.timer=setTimeout(()=>this.flush(),navigator.onLine===false?30000:again+Math.random()*1000)}
    this.busy=false;if(!this.queue.size&&!this.uq.size)this.status()},
  // クラウドから届いた大会を端末に取りこむ（項目ごとに新しい方を残す。古い形は変換して送り直す）
  merge(list,complete,gone){let ch=false,newest=null;const G=new Map((gone||[]).map(g=>[g.id,g.gone]));
    // ほかの端末で消した大会（消したあとにこちらで続きを入れていれば残し、送り直す）
    for(const[id,ts]of G){const t=all[id];if(!t)continue;if((t.updated||0)>ts){this.have.delete(id);this.queue.set(id,'put');continue}
      try{const k=LS+'-gone';localStorage.setItem(k,JSON.stringify([t,...JSON.parse(localStorage.getItem(k)||'[]')].slice(0,3)))}catch(e){}
      if(id===cur)this.lost=t.name||T('misc.untitled');delete all[id];this.forget(id);this.queue.delete(id);ch=true}
    for(const r of list){const same=this.lastP.get(r.id)===r;this.lastP.set(r.id,r);const old=isOldTournament(r),x=same&&!old&&all[r.id]?r:migrateTournament(JSON.parse(JSON.stringify(r)));
      if(!x||!x.id||String(this.queue.get(x.id)||'').startsWith('del')||G.get(x.id)>=(x.updated||0))continue;
      if(!newest||x.updated>newest.updated)newest=x;const t=all[x.id];if(same&&t)continue;
      if(!t){if(old)syncBouts(x);all[x.id]=x;ch=true}else if(mergeInto(t,x))ch=true;
      const u=this.lastU.get(x.id);if(u&&applyRecs(all[x.id],u))ch=true;
      this.note(all[x.id]);this.have.set(x.id,old?{}:tsMap(x));if(old)this.queue.set(x.id,'put');else if(complete)this.heal(x.id)}
    // サンプルの大会を表示中に、共有の大会が届いたら、そちらに切りかえる
    if(complete&&newest&&all[cur]&&all[cur].sample&&newest.id!==cur){delete all[cur];cur=newest.id;ch=true}
    // 開いていた大会がなくなったら、別の大会へ。1つもなければ空の大会を出す（触るまでは共有に送らない）
    if(cur&&!all[cur]){if(!Object.keys(all).length){const n=newTournament(T('misc.newName'));n.sample=true;all[n.id]=n}cur=Object.values(all).sort((x,y)=>(y.updated||0)-(x.updated||0))[0].id;ch=true}
    return ch},
  // 共有にない（この端末の方が新しい）項目を送信待ちに入れる。送る前に閉じた分や、ほかの端末に上書きされた分もここで戻る
  heal(id){const t=all[id],P=this.have.get(id),U=this.seenU.get(id);if(!t||t.sample||!P||!U)return;const m=tsMap(t);for(const u in m)if(m[u]>Math.max(P[u]||0,U[u]||0))this.uq.set(id+'|'+u,1)},
  // 共有の項目を取りこむ
  takeUnits(id,recs,complete){this.lastU.set(id,recs);const t=all[id];if(complete){const s={};recs.forEach(r=>{s[r.u]=r.at});this.seenU.set(id,s)}
    if(!t)return false;const ch=applyRecs(t,recs);if(ch)this.note(t);if(complete)this.heal(id);return ch},
  got(ch){if(ch){this.saveLocal();if(this.onChange)this.onChange()}this.saveQueue();if(this.uq.size||this.queue.size)this.kick();else this.status()},
  // 開いている大会の項目を、すぐ受け取れるようにする（大会を切りかえたら付けかえる）
  watch(){if(this.mode!=='cloud'||!this.remote||!this.remote.listenUnits||this.watching===cur||!this.have.has(cur))return;if(this.unwatch)try{this.unwatch()}catch(e){}
    const id=this.watching=cur;this.unwatch=this.remote.listenUnits(id,(recs,complete)=>{if(this.watching===id)this.got(this.takeUnits(id,recs,complete))},e=>{if(this.watching===id){this.watching=this.unwatch=null;this.retry(e,()=>this.watch())}})},
  // 受け取りが止まったとき、しばらくしてつなぎ直す（権限がなくなったときはつなぎ直さない）
  retry(e,f){setStatus(T('st.loadFail'));if(!(e&&/^(revoked|not_granted|capability_)/.test(e.code||'')))setTimeout(f,15000)},
  async start(){
    try{for(const a of[ClaudeDb,SupabaseDb])if(await a.init()){this.remote=a;break}}catch(e){}
    if(!this.remote){this.mode='local';this.queue.clear();this.saveQueue();this.status();return}
    this.mode='cloud';setStatus(T('st.syncing'));
    const tm=setTimeout(()=>setStatus(T('st.loadFail')),10000);
    try{const{docs,complete,gone}=await this.remote.list();clearTimeout(tm);const have=new Set(docs.map(x=>migrateTournament(x)?.id).concat((gone||[]).map(g=>g.id)));
      const ch=this.merge(docs,complete,gone);
      for(const d of docs){const t=all[migrateTournament(d)?.id];if(t&&!t.sample&&(t.updated||0)>(d.updated||0))this.queue.set(t.id,'put')}   // 端末の方が新しい大会も送る
      if(complete)for(const t of Object.values(all))if(!have.has(t.id)&&!t.sample)this.queue.set(t.id,'put');   // 端末だけにある大会も送る
      this.saveLocal();this.saveQueue();if(ch&&this.onChange)this.onChange();
      const sub=()=>this.remote.listen((list,complete,gone)=>{this.got(this.merge(list,complete,gone));this.watch()},e=>this.retry(e,sub));if(this.remote.listen)sub();
      this.watch();this.flush();
      // 開いていない大会の結果も1回ずつ読む（利用状況の件数のため）
      if(this.remote.units)for(const t of Object.values(all).sort((x,y)=>(y.updated||0)-(x.updated||0)).slice(0,60))if(t.id!==cur&&this.have.has(t.id)&&!this.seenU.has(t.id))
        try{const r=await this.remote.units(t.id);this.got(this.takeUnits(t.id,r.recs,r.complete))}catch(e){}}
    catch(e){clearTimeout(tm);setStatus(T('st.loadFail'));clearTimeout(this.timer);this.timer=setTimeout(()=>this.flush(),30000)}}
};
// 結びついた試合の件数（分からなければ null）／ログインしている人の ID（分からなければ null）
Store.linkedMatches=async function(tid){try{return this.remote&&this.remote.linkedMatches?await this.remote.linkedMatches(tid):null}catch(e){return null}};
Store.userId=function(){return(this.remote&&(this.remote.uid||this.remote.userId))||null};
// 今の大会を保存する（画面の操作のあとに呼ぶ）
function touch(){const t=CUR();if(t)Store.put(t)}
// 別の画面で変わったとき・この画面に戻ったとき（入力中の欄を守るのは、画面側の refresh）
function syncTabs(){if(Store.pull()&&Store.onChange)Store.onChange()}
addEventListener('storage',e=>{if(e.key===LS)syncTabs()});addEventListener('focus',syncTabs);addEventListener('pageshow',syncTabs);
addEventListener('online',()=>{Store.status();Store.flush()});addEventListener('offline',()=>Store.status());
