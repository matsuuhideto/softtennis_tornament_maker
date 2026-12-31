/* 大会組み合わせ — print.js（配布用の印刷）
   A4縦の印刷用ファイル（.html）を作る。claude.ai 上ではファイルとして保存し、公開版（PWA）ではその場で印刷画面を開く。
   ※ classic script。index.html で決まった順に読みこみ、上の階層の名前を共有します。 */
let PRINT=false,dl=null;

/* ---------- 配布用資料（A4印刷用ファイル） ---------- */
const PCSS=`@page{size:A4;margin:12mm}*{box-sizing:border-box}
body{margin:0;font:12px/1.45 'Zen Kaku Gothic New','Hiragino Sans','Yu Gothic',sans-serif;color:#000;background:#fff;--ink:#000;--mut:#555;--red:#d7261e;--line:#222;--bd:#999;--panel:#eee}
.bar{position:sticky;top:0;background:#1b4f8a;color:#fff;padding:10px 14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.bar button{font:inherit;font-size:16px;font-weight:700;padding:8px 18px;border:0;border-radius:8px;background:#fff;color:#1b4f8a;cursor:pointer}
@media print{.bar{display:none}}
.doc{max-width:186mm;margin:0 auto;padding:6mm 0}
h1{font-size:22px;margin:0 0 2px;font-weight:900}.meta{color:#555;margin:0 0 10px}
h2{font-size:16px;font-weight:900;border-bottom:2px solid #000;padding-bottom:3px;margin:14px 0 8px}
h3{font-size:14px;margin:8px 0 4px}
.pg{break-before:page}.keep{break-inside:avoid}
.groups{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:3px 4px;text-align:center}
.xt thead th,.st thead th,.pl thead th{background:#eee;font-size:10px}
.xt tbody th{text-align:left;font-size:11px;white-space:nowrap;min-width:7.5em}.xt th small{display:block;color:#555;font-weight:400;font-size:9px}
.xt td{height:30px;min-width:26px;font-size:10px;padding:2px}.xt .dg{background:#ddd}.xt .rk{font-weight:900;font-size:14px}.xt .rk.top{background:#d7261e;color:#fff}
.w{color:#d7261e;font-weight:700}.tie{font-size:9px;color:#d7261e}
.order{list-style:none;margin:4px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:3px 10px;font-size:10px;color:#333}.order b{color:#d7261e}
.note{font-size:10px;color:#555;margin:2px 0}
.br{max-width:100%;height:auto;display:block}.br text{font:13px sans-serif;fill:#000}.br .tg,.br .pd,.br .sc,.br .no,.br .rd{fill:#555}.br .tg{font-size:11px}.br .sc{font-size:12px}.br .no{font-size:10px}.br .rd{font-size:11px}
.br .l{stroke:#222;stroke-width:1.3;fill:none}.br .w{stroke:#d7261e;stroke-width:3.4;fill:none}.br .sw{fill:#d7261e;font-weight:700}.br .ch{font-weight:900;fill:#d7261e;font-size:16px}.br .hit{fill:none}
.st td{text-align:left;vertical-align:top;font-size:10px;line-height:1.3}.st tbody th{font-size:12px;white-space:nowrap}
.st b{font-size:11px}.st i{font-style:normal;color:#555}.st em{font-style:normal;color:#d7261e;font-weight:700}
.pl td:nth-child(2){text-align:left}.st tr.brk td,.st tr.brk th{background:#f2f2f2;text-align:center;font-weight:700;padding:5px}`;
function printDoc(o){
  const t0=CUR(),keepS=S;let t=t0;if(o.blank){t={...t0,bouts:[],settings:{...t0.settings,manual:{},dq:{}}};all[cur]=t}PRINT=true;
  try{S=build(t);const parts=[],P=S.secs.filter(s=>s.prelim);
    const strip=h=>h.replace(/<button\b[^>]*>/g,'<span>').replace(/<\/button>/g,'</span>').replace(/<div class="scroll">/g,'<div>');
    if(o.league){const rr=S.secs.filter(s=>s.kind==='rr');if(rr.length){let h='';
      if(P.length)h+=`<h2>${esc(T('out.prelim'))}</h2><div class="groups">${P.map(s=>`<div class="keep"><h3>${esc(s.title)}</h3>${strip(htmlRR(s))}</div>`).join('')}</div>`;
      rr.filter(s=>!s.prelim).forEach(s=>h+=`<div class="keep"><h2>${esc(s.title)}</h2>${strip(htmlRR(s))}</div>`);
      h+=`<p class="note">${esc(rulesText(t,true))}</p>`;parts.push(h)}}
    if(o.ko){const ks=S.secs.filter(s=>s.kind==='ko');if(ks.length)parts.push(ks.map(s=>`<div class="keep"><h2>${esc(s.title)}</h2>${strip(svgKO(s))}</div>`).join(''))}
    if(o.sched){const{rows,C,sd}=schedule(S,t),tm=slotTimes(rows.length,sd),dur=tm.dur;
      const cell=m=>{if(!m)return'<td></td>';const A=info(m.a),B=info(m.b),o2=S.outcome(m),rs=RES(t)[m.id];const sc=o2&&rs?(rs.wo?` <em>${esc(T('res.woShort'))}</em>`:` <em>${+rs.a}-${+rs.b}</em>`):'';
        return`<td><b>#${m.no}</b> ${esc(matchLabel(S,m))}${sc}<br>${esc(A.name)}<br><i>vs</i> ${esc(B.name)}</td>`};
      const chunks=[];for(let c=0;c<C;c+=6)chunks.push([...Array(Math.min(6,C-c)).keys()].map(k=>c+k));
      parts.push(chunks.map((cols,ci)=>`<h2>${esc(T('sched.title'))}${chunks.length>1?` (${ci+1}/${chunks.length})`:''}</h2><p class="note">${esc(T('print.schedNote',{dur}))}</p><table class="st"><thead><tr><th>${esc(T('sched.time'))}</th>${cols.map(c=>`<th>${esc(T('sched.court',{c:c+1}))}</th>`).join('')}</tr></thead><tbody>${rows.map((r,s)=>(tm.brk&&tm.brk.idx===s?brkRow(tm.brk,cols.length):'')+(cols.some(c=>r[c])?`<tr><th>${hm(tm.times[s])}</th>${cols.map(c=>cell(r[c])).join('')}</tr>`:'')).join('')}</tbody></table>`).join('<div class="pg"></div>'))}
    const meta=[o.date&&(()=>{const d=new Date(o.date+'T00:00');return isNaN(d)?o.date:d.toLocaleDateString(T('misc.locale'),{year:'numeric',month:'long',day:'numeric',weekday:'short'})})(),o.place&&T('print.venueIs',{place:o.place})].filter(Boolean).map(esc).join('　');
    const title=esc(t.name||T('misc.untitled'));
    return`<!DOCTYPE html><html lang="${LANG}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;700;900&display=swap"><style>${PCSS}</style></head><body>
<div class="bar"><button onclick="window.print()">${esc(T('print.btn'))}</button><span>${esc(T('print.barNote'))}</span></div>
<div class="doc"><h1>${title}</h1>${meta?`<p class="meta">${meta}</p>`:''}${parts.map((p,i)=>i?`<section class="pg">${p}</section>`:`<section>${p}</section>`).join('')}</div>
<script>window.addEventListener('load',function(){setTimeout(function(){window.print()},600)})<\/script></body></html>`}
  finally{S=keepS;all[cur]=t0;PRINT=false}}
function openPrint(){const t=CUR(),o=Object.assign({league:true,ko:true,sched:true,blank:true,date:t.held_on||today(),place:''},t.settings.print||{});
  const hasRR=S.secs.some(s=>s.kind==='rr'),hasKO=S.secs.some(s=>s.kind==='ko');
  const ck=(k,l,show=true)=>show?`<label class="chk"><input type="checkbox" data-p="${k}"${o[k]?' checked':''}>${esc(T(l))}</label>`:'';
  $('#dlg').innerHTML=`<h3>${esc(T('print.title'))}</h3>
  <div class="pf"><label>${esc(T('print.date'))}<input type="date" id="pDate" value="${esc(o.date)}"></label><label>${esc(T('print.venue'))}<input type="text" id="pPlace" value="${esc(o.place)}" placeholder="${esc(T('print.venuePh'))}"></label></div>
  <p class="pk">${esc(T('print.include'))}</p>${ck('league','print.league',hasRR)}${ck('ko','print.ko',hasKO)}${ck('sched','print.sched')}
  <p class="pk">${esc(T('print.results'))}</p><label class="chk"><input type="radio" name="pBlank" value="1"${o.blank?' checked':''}>${esc(T('print.blank'))}</label><label class="chk"><input type="radio" name="pBlank" value="0"${o.blank?'':' checked'}>${esc(T('print.filled'))}</label>
  <p class="note">${esc(T(dl?'print.noteFile':'print.noteDirect'))}</p>
  <div class="dr"><button id="pX">${esc(T('modal.close'))}</button><button class="pri" id="pGo">${esc(T(dl?'print.goFile':'print.goDirect'))}</button></div>`;
  $('#ov').classList.add('on');mId='print'}
async function doPrint(){const t=CUR(),o={date:$('#pDate').value,place:$('#pPlace').value.trim(),blank:document.querySelector('[name=pBlank]:checked').value==='1'};
  document.querySelectorAll('[data-p]').forEach(c=>o[c.dataset.p]=c.checked);t.settings.print=o;touch();
  if(!o.league&&!o.ko&&!o.sched){toast(T('print.pickOne'));return}
  const html=printDoc(o),base=(t.name||T('misc.untitled')).replace(/[^\p{L}\p{N} ._-]/gu,'').trim()||'tournament',name=T('print.fileName',{name:base});
  // 公開版（PWA など）：その場で印刷画面を開く
  if(!dl){try{const f=document.createElement('iframe');f.setAttribute('aria-hidden','true');f.style.cssText='position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';f.srcdoc=html;document.body.appendChild(f);setTimeout(()=>f.remove(),120000);closeModal();toast(T('print.opening'))}catch(e){toast(T('print.fail'))}return}
  try{await dl.save({filename:name,data:html});closeModal();toast(T('print.savedFile'))}
  catch(e){const c=e&&e.code;toast(T(c==='declined'?'toast.declined':c==='rate_limited'?'print.wait':c==='host_unavailable'?'print.noHost':'print.fail'))}}
(async()=>{dl=await claudeUse('downloads')})();
