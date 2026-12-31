/* 大会組み合わせ — pwa.js（PWA 版だけで使う：インストール・オフライン・ファイルへの保存） */
{
  if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1')){
    window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}))}
  let ev=null;const b=$('#install');
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();ev=e;b.hidden=false});
  b.addEventListener('click',async()=>{if(!ev)return;ev.prompt();try{await ev.userChoice}catch(e){}ev=null;b.hidden=true});
  window.addEventListener('appinstalled',()=>{b.hidden=true});
  const standalone=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone;
  if(/iPhone|iPad|iPod/.test(navigator.userAgent)&&!standalone)$('#ioshint').hidden=false;

  // バックアップの「ファイルに保存」：claude.ai の保存機能（dl）の代わりに、ブラウザのダウンロードを使う。ui.js の処理より先に受け取る
  document.addEventListener('click',e=>{
    if(dl||!e.target.closest||!e.target.closest('#bkAllFile'))return;
    e.stopPropagation();
    try{const s=bundle(),d=new Date();$('#bkTxt').value=s;
      const a=document.createElement('a'),url=URL.createObjectURL(new Blob([s],{type:'application/json'}));
      a.href=url;a.download=T('bk.fileName',{date:d.getFullYear()+pad2(d.getMonth()+1)+pad2(d.getDate())});
      document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);toast(T('toast.saved'))}
    catch(x){toast(T('toast.saveFail'))}},true);
}
