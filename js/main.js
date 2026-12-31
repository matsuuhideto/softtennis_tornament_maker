/* 大会組み合わせ — main.js（起動）
   端末のデータを読みこみ（古い形は変換）、画面を表示してから、共有の保存場所につなぐ。 */
// 初めて開いたときのサンプル大会（触ると普通の大会として保存される）
function sample(){const t=newTournament(T('sample.title'));t.sample=true;const st=t.settings;
  st.entry_text=T('sample.entries');
  st.cfg.rankFmt={2:'ko',3:'rr',4:'none'};st.cfg.third=true;generate(t);
  let s=7;const rnd=()=>(s=(s*9301+49297)%233280)/233280;const X=build(t);
  X.secs.filter(x=>x.prelim).forEach(sec=>sec.ms.forEach(m=>{const l=Math.floor(rnd()*4);setRes(t,m.id,rnd()<.62?{a:4,b:l}:{a:l,b:4})}));
  syncBouts(t);return t}
Store.loadLocal();Store.migrate();
if(!cur||!all[cur]){const t=sample();all[t.id]=t;cur=t.id}
Store.onChange=()=>{if(!mId){fillSetup();render()}};
applyStatic();fillSetup();route();
Store.start();
