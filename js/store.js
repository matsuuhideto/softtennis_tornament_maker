/* 大会組み合わせ — store.js（保存の窓口）
   データの読み書きは、すべてここを通す（選手ノート・スコアノートと同じ形）。
   保存先は「端末（いつも）」＋「クラウド（使えるときだけ）」。クラウドは差しかえられる：
     ・ClaudeDb：claude.ai 上の共有の保存場所（tournaments。今までと同じ場所）
     ・SupabaseDb：公開版で将来使う。いまは SUPABASE=null の未接続
   電波がないときは「送信待ち」にためて、つながったら送る（端末を閉じても待ちは残る）。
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
   どのアダプターも同じ関数を持つ：init() → 使えれば true / list() → {docs:[大会…], complete} / put(大会) / del(大会ID)
   listen(届いたら呼ぶ関数)（あれば。ほかの端末の変更をすぐ受け取る） */

// claude.ai の共有の保存場所。1大会＝1文書（tournaments/<大会ID>）。中身は json に入れる（今までと同じ形の入れ物）
const ClaudeDb={
  async init(){if(!IS_ART)return false;const d=await claudeUse('db');if(!d)return false;this.d=d;
    try{const u=await claudeUse('user');if(u)this.uid=await u.id()}catch(e){}return true},
  // 結びついた試合の件数（試合の表がないので確かめられない）
  async linkedMatches(){return null},
  col(){return this.d.collection('tournaments')},
  read(s){return s.docs.map(x=>{try{const v=x.data();return v&&v.json?JSON.parse(v.json):null}catch(e){return null}}).filter(Boolean)},
  async list(){const s=await this.col().get();return{docs:this.read(s),complete:!(s.metadata&&s.metadata.fromCache)}},
  async put(t){await this.col().doc(t.id).set({name:t.name||'',title:t.name||'',sv:t.sv,updated:t.updated,json:JSON.stringify(t)})},
  async del(id){await this.col().doc(id).delete()},
  listen(cb){return this.col().onSnapshot(s=>cb(this.read(s),!(s.metadata&&s.metadata.fromCache)),()=>setStatus(T('st.local')))}};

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
  loadLocal(){let s=null;try{s=localStorage.getItem(LS);const d=JSON.parse(s||'null');if(d&&d.all&&typeof d.all==='object'){all=d.all;cur=d.all[d.cur]?d.cur:Object.keys(d.all)[0]||null}}catch(e){all={};if(s)try{localStorage.setItem(LS+'-broken',s)}catch(e2){}}this.last=s;   // 読めないデータは、上書きする前に控えを残す
    try{JSON.parse(localStorage.getItem(LSQ)||'[]').forEach(e=>{if(Array.isArray(e))this.queue.set(e[0],e[1])})}catch(e){}},
  // 同じ端末の別の画面（タブ）が保存した大会を取りこむ（大会ごとに新しい方を残す。last＝この画面が最後に読んだ・書いた内容）。変わったら true
  pull(){let s,o,b,ch=false;try{s=localStorage.getItem(LS);if(!s||s===this.last)return false;o=JSON.parse(s).all}catch(e){return false}if(!o||!Object.keys(o).length)return false;
    try{b=JSON.parse(this.last).all}catch(e){}b=b||{};this.last=s;const up=x=>x&&x.updated||0;
    for(const id in o){const x=isOldTournament(o[id])?migrateTournament(o[id]):o[id];if(!x||!x.id)continue;const t=all[x.id];if(t?up(x)<=up(t):b[id]&&up(x)<=up(b[id]))continue;
      if(t){Object.keys(t).forEach(k=>delete t[k]);Object.assign(t,x)}else all[x.id]=x;ch=true}   // 画面がつかんでいる大会は、入れ物を変えずに中身だけ変える
    for(const id in all)if(!o[id]&&b[id]&&up(all[id])<=up(b[id])){delete all[id];ch=true}   // 別の画面で消した大会（こちらで続きを入れていれば残す）
    // 触っていないサンプルを表示中なら、別の画面で作った大会に切りかえる
    const real=Object.values(all).filter(t=>!t.sample).sort((x,y)=>up(y)-up(x));if(real.length&&all[cur]&&all[cur].sample&&!o[cur]){delete all[cur];ch=true}
    if(!all[cur])cur=real.length?real[0].id:Object.keys(all)[0]||null;return ch},
  saveLocal(){this.pull();try{const s=JSON.stringify({sv:SCHEMA_V,all,cur});localStorage.setItem(LS,s);this.last=s}catch(e){toast(T('st.noLocal'))}},
  saveQueue(){try{localStorage.setItem(LSQ,JSON.stringify([...this.queue]))}catch(e){}},
  // 古い形を版2に変換（何度実行しても同じ結果）。変換前のデータは LS_BEFORE に残す
  migrate(){const old=Object.values(all).filter(isOldTournament);if(!old.length)return[];
    try{const prev=JSON.parse(localStorage.getItem(LS_BEFORE)||'{}');old.forEach(x=>{const k=String(x.id);if(k&&!prev[k])prev[k]=JSON.parse(JSON.stringify(x))});localStorage.setItem(LS_BEFORE,JSON.stringify(prev))}catch(e){}
    const ch=[];for(const x of old){const y=migrateTournament(x);if(!y)continue;if(y.id!==x.id){delete all[x.id];this.queue.delete(x.id);if(cur===x.id)cur=y.id}
      syncBouts(y);all[y.id]=y;ch.push(y.id)}
    this.saveLocal();ch.forEach(id=>this.enqueue(id,'put'));return ch},
  // 大会を保存（端末にすぐ、クラウドには送信待ちを経由して）
  put(t){t.updated=Date.now();t.sv=SCHEMA_V;delete t.sample;syncBouts(t);all[t.id]=t;this.saveLocal();this.enqueue(t.id,'put')},
  remove(t){delete all[t.id];this.saveLocal();this.enqueue(t.id,'del');if(t.legacy_id)this.enqueue(t.legacy_id,'del')},
  enqueue(id,op){if(this.mode==='local')return;this.queue.set(id,op||'put');this.saveQueue();if(this.mode==='cloud')setStatus(T('st.saving'));clearTimeout(this.timer);this.timer=setTimeout(()=>this.flush(),700)},
  status(){if(this.mode!=='cloud'){setStatus(T('st.local'));return}setStatus(T(this.queue.size?(navigator.onLine===false?'st.queueOffline':'st.saving'):'st.saved'))},
  async flush(){if(this.mode==='loading')return;if(this.mode!=='cloud'||!this.remote){this.status();return}if(this.busy)return;this.busy=true;
    try{while(this.queue.size){const[id,op]=this.queue.entries().next().value;
      if(op==='del')await this.remote.del(id);else if(all[id])await this.remote.put(all[id]);
      if(this.queue.get(id)===op)this.queue.delete(id);this.saveQueue()}}
    catch(e){setStatus(T('st.cloudFail'));clearTimeout(this.timer);this.timer=setTimeout(()=>this.flush(),navigator.onLine===false?30000:3000)}
    this.busy=false;if(!this.queue.size)this.status()},
  // クラウドから届いた大会を端末に取りこむ（新しい方を残す。古い形は変換して送り直す）
  merge(list,complete){let ch=false,newest=null;
    for(const r of list){const old=isOldTournament(r),x=migrateTournament(JSON.parse(JSON.stringify(r)));if(!x||!x.id||this.queue.has(x.id))continue;
      if(!newest||x.updated>newest.updated)newest=x;
      if(!all[x.id]||(x.updated||0)>(all[x.id].updated||0)){if(old)syncBouts(x);all[x.id]=x;ch=true;if(old)this.queue.set(x.id,'put')}}
    // サンプルの大会を表示中に、共有の大会が届いたら、そちらに切りかえる
    if(complete&&newest&&all[cur]&&all[cur].sample&&newest.id!==cur){delete all[cur];cur=newest.id;ch=true}
    return ch},
  async start(){
    try{for(const a of[ClaudeDb,SupabaseDb])if(await a.init()){this.remote=a;break}}catch(e){}
    if(!this.remote){this.mode='local';this.queue.clear();this.saveQueue();this.status();return}
    this.mode='cloud';setStatus(T('st.syncing'));
    const tm=setTimeout(()=>setStatus(T('st.loadFail')),10000);
    try{const{docs,complete}=await this.remote.list();clearTimeout(tm);const have=new Set(docs.map(x=>migrateTournament(x)?.id));
      const ch=this.merge(docs,complete);
      for(const d of docs){const t=all[migrateTournament(d)?.id];if(t&&!t.sample&&(t.updated||0)>(d.updated||0))this.queue.set(t.id,'put')}   // 端末の方が新しい大会も送る
      if(complete)for(const t of Object.values(all))if(!have.has(t.id)&&!t.sample)this.queue.set(t.id,'put');   // 端末だけにある大会も送る
      this.saveLocal();this.saveQueue();if(ch&&this.onChange)this.onChange();
      if(this.remote.listen)this.remote.listen((list,complete)=>{if(this.merge(list,complete)){this.saveLocal();this.saveQueue();if(this.onChange)this.onChange()}if(!this.queue.size)this.status()});
      this.flush()}
    catch(e){clearTimeout(tm);setStatus(T('st.loadFail'));clearTimeout(this.timer);this.timer=setTimeout(()=>this.flush(),30000)}}
};
// 結びついた試合の件数（分からなければ null）／ログインしている人の ID（分からなければ null）
Store.linkedMatches=async function(tid){try{return this.remote&&this.remote.linkedMatches?await this.remote.linkedMatches(tid):null}catch(e){return null}};
Store.userId=function(){return(this.remote&&(this.remote.uid||this.remote.userId))||null};
// 今の大会を保存する（画面の操作のあとに呼ぶ）
function touch(){const t=CUR();if(t)Store.put(t)}
// 別の画面で変わったとき・この画面に戻ったとき（文字の入力中は、大会の一覧だけ新しくする）
function syncTabs(){if(!Store.pull()||!Store.onChange)return;const a=document.activeElement;if(document.hasFocus()&&a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)){if(a.tagName!=='SELECT')renderHead();return}Store.onChange()}
addEventListener('storage',e=>{if(e.key===LS)syncTabs()});addEventListener('focus',syncTabs);addEventListener('pageshow',syncTabs);
addEventListener('online',()=>{Store.status();Store.flush()});addEventListener('offline',()=>Store.status());
