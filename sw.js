/* ソフトテニス 大会組み合わせ - Service Worker
   VERSION の末尾とファイルの一覧は、build-pwa-tournament.sh が自動で入れる（手で変えない） */
const VERSION = 'st-draw-app-v5-c68506c1';
const FONTS = 'st-draw-fonts';
const SHELL = ['./', './index.html', './i18n.js?v=c68506c1', './js/pwa-strings.js?v=c68506c1', './shared/rank.js?v=c68506c1', './js/rank-legacy.js?v=c68506c1', './js/core.js?v=c68506c1', './js/model.js?v=c68506c1', './js/draw.js?v=c68506c1', './js/schedule.js?v=c68506c1', './js/migrate.js?v=c68506c1', './js/store.js?v=c68506c1', './js/print.js?v=c68506c1', './js/ui.js?v=c68506c1', './js/pwa.js?v=c68506c1', './js/main.js?v=c68506c1', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];

// 1組の全ファイルがそろったときだけ、新しい版に切りかえる（新旧のファイルを混ぜない）
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

// 同じドメイン（github.io）のほかのアプリの保存分は消さない。消すのは自分の古い版（st-draw-app-）だけ
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('st-draw-app-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const saved = req => caches.open(VERSION).then(c => c.match(req));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 画面本体：ネット優先（GitHub Pages の10分間の一時保存は使わず、最新版を確かめる）、つながらなければ保存済みの1組を使う
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req, { cache: 'no-cache' }).catch(() => saved('./index.html').then(r => r || Response.error())));
    return;
  }
  // Google Fonts：保存済みを先に使い、裏で更新（オフラインでも同じ文字で表示）
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(c => c.match(req).then(hit => {
      const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }).catch(() => hit || Response.error());
      return hit || net;
    })));
    return;
  }
  // 同じサイトのファイル：保存済み優先。ファイル名に版（?v=）が付くので、古いものは混ざらない
  if (url.origin === self.location.origin) e.respondWith(saved(req).then(hit => hit || fetch(req)));
});
