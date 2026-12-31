/* 大会組み合わせ — migrate.js（古い形からの変換）
   版1（softtennis-draw-v1 に入っていた、title・cfg・plan・res を持つ形）→ 版2（schema.md 版5.4 に合わせた形）
   → 版3（schema.md 版5.5 に合わせた形：引き分けは winner = draw、参加者の group_no・status、公開の同意 など）。
   ・大会の ID：8文字の古い ID は legacy_id に残し、detUUID('st-draw|古いID') の決まった UUID にする（選手ノートと同じ考え方）
   ・参加者：plan.teams を tournament_entries の形に（ID は detUUID('st-draw-entry|古い大会ID|t0') など）
   ・結果：res（対戦のキー → 結果）を tournament_bouts の形に（ID は detUUID('st-draw-bout|大会UUID|世代|キー')）
   何度実行しても同じ結果になる。変換前のデータは store.js が端末（softtennis-draw-v1-before-v2）に残す。
   ※ classic script。index.html で決まった順に読みこみ、上の階層の名前を共有します。 */
function toV2(x){
  const old=String(x.id||''),id=isUUID(old)?old:detUUID('st-draw|'+old);
  const cfg=x.cfg&&typeof x.cfg==='object'?x.cfg:defCfg(),P=x.plan&&Array.isArray(x.plan.teams)?x.plan:null;
  const gen=P?detUUID('st-draw-gen|'+old):null;
  const t={sv:2,id,team_id:null,name:x.title||'',format:((P&&P.cfg)||cfg).format||'lg',held_on:null,visibility:'private',status:P?'open':'draft',
    settings:{target:+x.target||4,entry_text:x.entries||'',cfg,draw_cfg:P?P.cfg:null,gen,sched:x.sched||null,print:x.print||null,manual:x.manual||{},dq:x.dq||{}},
    entries:[],draw:null,bouts:[],created:x.created||x.updated||0,updated:x.updated||0,deleted_at:null};
  if(!isUUID(old))t.legacy_id=old;
  if(x.sample)t.sample=true;
  if(P){const map={},seed={},team=!!(P.cfg&&P.cfg.team&&P.cfg.team.on);
    P.teams.forEach(e=>{map[e.id]=detUUID('st-draw-entry|'+old+'|'+e.id)});(P.order||[]).forEach((e,i)=>{seed[e]=i+1});
    const m=e=>map[e]||e;
    t.entries=P.teams.map((e,i)=>({id:map[e.id],entry_no:i+1,entry_name:e.name||'',affiliation:e.club||'',
      members:team?[]:String(e.name||'').split(SEP).map(s=>s.trim()).filter(Boolean),clubs:e.clubs||[],seed:seed[e.id]||null,linked_team_id:null,legacy_id:e.id}));
    t.draw={order:(P.order||[]).map(m),groups:(P.groups||[]).map(g=>g.map(m)),rr:P.rr?P.rr.map(m):null};
    for(const[key,r]of Object.entries(x.res||{})){if(!r)continue;
      t.bouts.push({id:detUUID('st-draw-bout|'+id+'|'+gen+'|'+key),key,gen,stage:null,round:null,slot:null,no:null,entry_a:null,entry_b:null,
        score:scoreOf(r,team),winner:winnerOf(r),end_reason:r.wo?'default':'normal',court:null,played_at:null})}}
  return t}
// 版2 → 版3（schema.md 版5.5）
//  ・引き分けの対戦は winner = 'draw'（版2は winner = null と score.draw）
//  ・不戦勝の end_reason は default のまま。対戦に score_v・scheduled_at・deleted_at を足す
//  ・参加者に group_no（予選リーグの組）・status（active）を足す
//  ・settings に manual_log、大会に settings_v・public_consent_at・public_consent_by を足す
//  ・公開の同意の確認（public_consent_at）がない公開の大会は、非公開に戻す（データベースの決まりと同じ）
function toV3(x){const t=JSON.parse(JSON.stringify(x));
  t.settings=t.settings||{};if(!t.settings.manual_log)t.settings.manual_log={};
  if(t.settings_v==null)t.settings_v=1;if(t.public_consent_at===undefined)t.public_consent_at=null;if(t.public_consent_by===undefined)t.public_consent_by=null;
  if(t.visibility==='public'&&!t.public_consent_at){t.visibility='private';t.consent_reset=true}
  const grp={};((t.draw&&t.draw.groups)||[]).forEach((g,gi)=>g.forEach(id=>{grp[id]=GL[gi]}));
  (t.entries||[]).forEach(e=>{if(e.group_no===undefined)e.group_no=grp[e.id]||null;if(!e.status)e.status='active';if(e.legacy_id===undefined)e.legacy_id=null});
  (t.bouts||[]).forEach(b=>{if(b.score&&b.score.draw&&!b.winner)b.winner='draw';if(b.score_v==null)b.score_v=1;if(b.scheduled_at===undefined)b.scheduled_at=null;if(b.deleted_at===undefined)b.deleted_at=null;
    if(b.score&&b.score.wo&&!b.end_reason)b.end_reason='default'});
  t.sv=3;return t}
// どの版の大会でも、いまの版にする（いまの版ならそのまま返す）
function migrateTournament(x){if(!x||typeof x!=='object')return null;if((x.sv||1)>=SCHEMA_V)return x;let y=x;if((y.sv||1)<2)y=toV2(y);if((y.sv||1)<3)y=toV3(y);return y}
// 古い形の大会か
const isOldTournament=x=>!!(x&&typeof x==='object'&&(x.sv||1)<SCHEMA_V);
