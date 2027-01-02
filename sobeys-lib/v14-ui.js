/* PLU IGA V14.0 — Refonte visuelle 5 onglets, 8 correctifs, clavier uniforme */
(function () {
  'use strict';
  if (window.__v14UiLoaded) return;
  window.__v14UiLoaded = true;

  var $ = function (id) { return document.getElementById(id); };
  var lastEtiqSub = 'fins'; // 'fins' | 'reg' | 'speciaux' | 'tags'
  var kbdOpen = false;
  var kbdTimer = null;

  /* =========================================================================
     1. DESIGN SYSTEM CSS V14.0 (pro, léger, contrasté, zones >= 44px)
     ========================================================================= */
  var css = [
    ':root{--v14-bg:#0d1117;--v14-card:#151b23;--v14-card2:#1b222c;--v14-border:#26303d;--v14-text:#f0f6fc;--v14-muted:#8b949e;--v14-green:#22c55e;--v14-green-dk:#16a34a;--v14-blue:#2563eb;--v14-amber:#f59e0b;--v14-red:#ef4444;--v113h:48px;--v14-navh:62px;--v14-vh:100dvh}',
    'html,body{background:var(--v14-bg)!important;color:var(--v14-text)!important;-webkit-tap-highlight-color:transparent;overflow-x:hidden;max-width:100vw}',
    'body{padding-top:var(--v113h)!important;padding-bottom:calc(var(--v14-navh) + env(safe-area-inset-bottom,0px))!important;transition:padding-bottom .15s ease}',
    'body.v14-kbd-open{padding-bottom:0!important}',
    '.screen{min-height:calc(var(--v14-vh) - var(--v113h) - var(--v14-navh))!important;background:var(--v14-bg)!important}',
    '.screen.active{animation:v14Fade .14s ease-out}',
    '@keyframes v14Fade{from{opacity:.65}to{opacity:1}}',
    '.sob-flex.screen.active{height:calc(var(--v14-vh) - var(--v113h) - var(--v14-navh) - env(safe-area-inset-bottom,0px))!important;max-height:calc(var(--v14-vh) - var(--v113h) - var(--v14-navh) - env(safe-area-inset-bottom,0px))!important}',
    'body.v14-kbd-open .sob-flex.screen.active{height:calc(var(--v14-vh) - var(--v113h))!important;max-height:calc(var(--v14-vh) - var(--v113h))!important}',

    /* Cacher les anciens éléments redondants / flottants */
    '#micBar,.v112-fab,#v112Ov,#sobSem,.screen > .mode-tabs,#s .home-sticky > .mode-tabs,#s #setB,.sob-scan-aide{display:none!important}',
    '#s .results,#perte.screen.active{padding-bottom:20px!important}',
    '.sob-scroll{padding-bottom:24px!important}',
    '.btn{min-height:44px;border-radius:10px;font-weight:600;transition:transform .08s ease,background-color .12s ease,opacity .12s ease}',
    '.btn:active{transform:scale(.97);opacity:.9}',
    'input,textarea,select{scroll-margin-top:68px}',

    /* Barre du haut fixe + pilule de semaine fixe à droite */
    '#v113Top{height:var(--v113h)!important;background:#0f141a!important;border-bottom:1px solid var(--v14-border)!important;padding:0 12px!important;gap:8px!important}',
    '#v113Nom{font-size:17px!important;font-weight:700!important;letter-spacing:-.01em!important;color:#fff!important}',
    '#v113Ver{font-size:11px!important;font-weight:600!important;color:#93c5fd!important;background:#172554;border:1px solid #1e3a8a;padding:2px 7px;border-radius:999px;margin-left:6px!important}',
    '#v14SemPill{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 11px;border-radius:999px;border:1px solid #1f4d2e;background:#102618;color:#bbf7d0;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap;max-width:190px;overflow:hidden;text-overflow:ellipsis;transition:transform .08s ease,background .15s ease}',
    '#v14SemPill:active{transform:scale(.96)}',
    '#v14SemPill.autre{background:#3b2606;border-color:#b45309;color:#fde68a}',
    '#v14SemPill .v14-dot{width:8px;height:8px;border-radius:50%;background:var(--v14-green);flex-shrink:0}',
    '#v14SemPill.autre .v14-dot{background:var(--v14-amber)}',
    '#sobSemListe{position:fixed!important;top:var(--v113h)!important;left:10px!important;right:10px!important;z-index:10030!important;background:#151b23!important;border:1px solid var(--v14-border)!important;border-radius:14px!important;box-shadow:0 12px 32px rgba(0,0,0,.65)!important;padding:8px!important;max-height:65vh;overflow-y:auto}',

    /* Barre de navigation basse à 5 onglets nommés */
    '#v14Nav{position:fixed;left:0;right:0;bottom:0;z-index:10020;display:grid;grid-template-columns:repeat(5,1fr);height:calc(var(--v14-navh) + env(safe-area-inset-bottom,0px));padding:4px 4px env(safe-area-inset-bottom,0px);background:rgba(15,20,26,.96);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-top:1px solid var(--v14-border);transition:transform .16s ease,opacity .16s ease}',
    'body.v14-kbd-open #v14Nav{transform:translateY(100%);opacity:0;pointer-events:none}',
    '#v14Nav{transition:transform .38s ease,opacity .32s ease}',
    'body.v14-nav-replie #v14Nav{transform:translateY(110%);opacity:0;pointer-events:none}',
    'body.v14-nav-replie{padding-bottom:calc(28px + env(safe-area-inset-bottom,0px))!important}',
    'body.v14-nav-replie .sob-flex.screen.active{height:calc(var(--v14-vh) - var(--v113h) - 28px - env(safe-area-inset-bottom,0px))!important;max-height:calc(var(--v14-vh) - var(--v113h) - 28px - env(safe-area-inset-bottom,0px))!important}',
    '#v14NavHandle{position:fixed;left:50%;bottom:calc(0px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:10025;width:72px;height:28px;border:0;background:transparent;display:none;align-items:center;justify-content:center;padding:0;cursor:pointer}',
    'body.v14-nav-replie #v14NavHandle{display:flex}',
    'body.v14-nav-replie::after{content:"";position:fixed;left:0;right:0;bottom:0;height:calc(28px + env(safe-area-inset-bottom,0px));background:#0d1117;z-index:10024;pointer-events:none}',
    'body.v14-kbd-open::after{display:none!important}',
    'body.v14-kbd-open #v14NavHandle{display:none!important}',
    '#v14NavHandle svg{width:46px;height:18px;display:block}',
    '#v14NavHandle path{fill:none;stroke:#dbe4ee;stroke-width:3.2;stroke-linecap:round;stroke-linejoin:round}',
    '.v14-tab{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:48px;border:none;background:transparent;color:var(--v14-muted);font-family:inherit;font-size:11px;font-weight:600;cursor:pointer;padding:4px 2px;border-radius:10px;transition:color .12s ease,background .12s ease,transform .08s ease}',
    '.v14-tab:active{transform:scale(.94);background:rgba(255,255,255,.05)}',
    '.v14-tab svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}',
    '.v14-tab.on{color:var(--v14-green)}',
    '.v14-tab.on::before{content:"";position:absolute;top:0;left:22%;right:22%;height:2.5px;border-radius:2px;background:var(--v14-green)}',
    '#v14EtiqBadge{position:absolute;top:2px;right:calc(50% - 22px);min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--v14-red);color:#fff;font-size:10px;font-weight:800;line-height:18px;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.45)}',
    '#v14EtiqBadge:empty,#v14EtiqBadge[hidden]{display:none!important}',

    /* Barre de recherche unifiée (partagée Aujourd'hui + Chercher) */
    '#v14SearchSlot{padding:10px 12px 6px;background:var(--v14-bg)}',
    '#s .home-sticky{background:var(--v14-bg)!important;border-bottom:1px solid var(--v14-border)}',
    '#s .home-sticky .header{display:flex!important;align-items:center!important;gap:6px!important;padding:8px 12px!important;background:var(--v14-bg)!important;border-bottom:none!important;flex-wrap:wrap!important;max-width:100%!important;box-sizing:border-box!important}',
    '#s .home-sticky .header.v63-replie{flex-wrap:nowrap!important}',
    '#s .home-sticky .header #q{order:0;flex:1 1 130px!important;min-width:110px!important}',
    '#s .home-sticky .header #scanB,#s .home-sticky .header #v14MicBtn,#s .home-sticky .header > .v63-filtres-b{order:0;flex:0 0 auto!important}',
    '#s .home-sticky .header:not(.v63-replie) #catF,#s .home-sticky .header:not(.v63-replie) #v12FournF,#s .home-sticky .header:not(.v63-replie) #tagF{order:2;flex:1 1 140px!important;min-width:120px!important;max-width:100%!important;width:auto!important;min-height:40px!important;box-sizing:border-box!important}',
    '#s .home-sticky .header:not(.v63-replie) #v12QuickPills{order:3;flex:1 0 100%!important;display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:6px!important;margin:0!important;max-width:100%!important}',
    '#s .home-sticky .header:not(.v63-replie) #multiB,#s .home-sticky .header:not(.v63-replie) #githubLoadB,#s .home-sticky .header:not(.v63-replie) #githubSaveB,#s .home-sticky .header:not(.v63-replie) #addB{order:4;flex:0 1 auto!important;min-height:40px!important;max-width:100%!important}',
    '#sobprix .sob-prix-filtres,#sobspe > .header,#sobtags .sob-tags-filtres,#sobinv .sob-inv-filtres{display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:6px!important;max-width:100%!important;box-sizing:border-box!important}',
    '#sobprix .sob-prix-filtres.v63-replie,#sobspe > .header.v63-replie,#sobtags .sob-tags-filtres.v63-replie,#sobinv .sob-inv-filtres.v63-replie{flex-wrap:nowrap!important}',
    '#sobprix .sob-prix-filtres > input,#sobspe > .header > input,#sobtags .sob-tags-filtres > input,#sobinv .sob-inv-filtres > input{order:0;flex:1 1 calc(100% - 190px)!important;min-width:130px!important}',
    '#s .home-sticky .header:not(.v63-replie) #q{flex:1 1 calc(100% - 210px)!important;min-width:120px!important}',
    '#v12QuickPills .v12-pill,#v12QuickPills .v12-reset{min-height:36px!important;padding:6px 12px!important;display:inline-flex!important;align-items:center!important}',
    '.v141-surv-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap}',
    '.v141-surv-tri{min-height:36px;padding:4px 10px;border-radius:10px;border:1px solid var(--v14-border);background:var(--v14-card2);color:var(--v14-text);font-size:13px}',
    '.v141-surv-cat{font-size:12px;font-weight:800;color:#93c5fd;text-transform:uppercase;letter-spacing:.03em;margin:10px 0 4px}',
    '.v141-surv-note{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:700;background:#3b2606;color:#fde68a;margin-top:3px}',
    '.v141-surv-note.filles{background:#3b1331;color:#f9a8d4}',
    '.v141-surv-inv{font-size:12px;color:#cbd5e1;margin-top:2px}',
    '#sobprix .sob-prix-filtres > .v63-garde:not(input),#sobspe > .header > .v63-garde:not(input),#sobtags .sob-tags-filtres > .v63-garde:not(input),#sobinv .sob-inv-filtres > .v63-garde:not(input){order:0;flex:0 0 auto!important}',
    '#sobprix .sob-prix-filtres:not(.v63-replie) > :not(.v63-garde),#sobspe > .header:not(.v63-replie) > :not(.v63-garde),#sobtags .sob-tags-filtres:not(.v63-replie) > :not(.v63-garde),#sobinv .sob-inv-filtres:not(.v63-replie) > :not(.v63-garde){order:2;flex:1 1 140px!important;min-width:120px!important;max-width:100%!important;box-sizing:border-box!important}',
    '#sobtags .sob-tags-filtres:not(.v63-replie) #sobTagsChips{flex:1 0 100%!important;display:flex!important;flex-wrap:wrap!important;gap:6px!important}',
    '.v63-resume{display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:6px!important;padding:6px 12px!important;background:var(--v14-bg)!important;border-bottom:1px solid var(--v14-border)!important;white-space:normal!important}',
    '.v63-resume[hidden]{display:none!important}',
    '.v14-chip-x{display:inline-flex;align-items:center;gap:5px;min-height:30px;padding:4px 10px;border-radius:999px;border:1px solid #475569;background:#1e293b;color:#fde68a;font-size:12.5px;font-weight:700;cursor:pointer;max-width:100%}',
    '.v14-chip-x:active{transform:scale(.96)}',
    '.v14-chip-x.all{background:#3f1d1d;border-color:#991b1b;color:#fecaca}',
    '#s .home-sticky .header,#sobprix .sob-prix-filtres,#sobspe > .header,#sobtags .sob-tags-filtres,#sobinv .sob-inv-filtres{transition:transform .18s ease,opacity .16s ease;opacity:1}',
    'body.v14-scroll-hide #s .home-sticky .header.v63-replie,body.v14-scroll-hide #sobprix .sob-prix-filtres.v63-replie,body.v14-scroll-hide #sobspe > .header.v63-replie,body.v14-scroll-hide #sobtags .sob-tags-filtres.v63-replie,body.v14-scroll-hide #sobinv .sob-inv-filtres.v63-replie{transform:translateY(-110%)!important;opacity:0!important;pointer-events:none!important}',
    'body.v14-scroll-hide #s .v63-resume,body.v14-scroll-hide #sobprix .v63-resume,body.v14-scroll-hide #sobspe .v63-resume,body.v14-scroll-hide #sobtags .v63-resume,body.v14-scroll-hide #sobinv .v63-resume{transform:translateY(calc(-1 * var(--v14-hide-h, 0px)));transition:transform .18s ease}',
    'body.v14-scroll-hide #res,body.v14-scroll-hide #sobPrixList,body.v14-scroll-hide #sobSpeList,body.v14-scroll-hide #sobTagsList,body.v14-scroll-hide #sobInvList{transform:translateY(calc(-1 * var(--v14-hide-h, 0px)));transition:transform .18s ease}',
    'body.v14-scroll-hide #s .home-sticky{background:transparent!important;border-bottom-color:transparent!important;pointer-events:none!important}',
    'body.v14-scroll-hide #s .v63-resume,body.v14-scroll-hide #s .v63-resume *{pointer-events:auto!important}',
    '#q{flex:1 1 auto!important;min-width:0!important;min-height:44px!important;padding:10px 12px!important;border-radius:12px!important;border:1px solid var(--v14-border)!important;background:var(--v14-card)!important;color:var(--v14-text)!important;font-size:15.5px!important}',
    '#q:focus{outline:none;border-color:var(--v14-green)!important;box-shadow:0 0 0 2px rgba(34,197,94,.2)}',
    '#scanB,#v14MicBtn{flex:0 0 auto!important;width:44px!important;height:44px!important;min-height:44px!important;padding:0!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;border-radius:12px!important;font-size:19px!important}',
    '#scanB{background:var(--v14-card2)!important;border:1px solid var(--v14-border)!important}',
    '#v14MicBtn{background:var(--v14-blue)!important;border:none!important;color:#fff!important}',
    '#v14MicBtn.listening{background:#dc2626!important}',
    '#sobFiltresBtn,#s #addB{min-height:44px!important;border-radius:12px!important}',

    /* Tiroir Filtres compact dans Chercher */
    '#s .sob-filtres-panel,#s .filters{background:var(--v14-card)!important;border:1px solid var(--v14-border)!important;border-radius:12px!important;margin:0 12px 8px!important;padding:8px!important;gap:6px!important}',
    '#s .sob-filtres-panel #scanB,#s .sob-filtres-panel #setB{display:none!important}',

    /* Onglet 1 : Aujourd'hui (#sobprop) */
    '#sobprop{overflow-y:auto!important;-webkit-overflow-scrolling:touch}',
    '#v14TodayHeader{padding:10px 12px 0;display:flex;flex-direction:column;gap:10px}',
    '#v14TodaySearchFake{display:flex;align-items:center;gap:8px;padding:6px 6px 6px 14px;border-radius:14px;border:1px solid var(--v14-border);background:var(--v14-card);min-height:52px}',
    '#v14TodaySearchFake input{flex:1;min-width:0;border:none;background:transparent;color:var(--v14-text);font-size:15.5px;outline:none;padding:6px 0}',
    '#v14TodaySearchFake input::placeholder{color:var(--v14-muted)}',
    '.v14-ico-btn{width:40px;height:40px;border-radius:10px;border:1px solid var(--v14-border);background:var(--v14-card2);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:18px;cursor:pointer;flex-shrink:0}',
    '.v14-ico-btn.mic{background:var(--v14-blue);border-color:transparent}',
    '.v14-ico-btn:active{transform:scale(.95)}',
    '#v14InvAlert{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:12px;background:#2b1b06;border:1px solid #92400e;color:#fde68a;font-size:13px;line-height:1.35}',
    '#v14InvAlert[hidden]{display:none!important}',
    '#v14InvAlert .v14-imp-b{flex-shrink:0;min-height:36px;padding:6px 12px;border-radius:9px;border:none;background:#d97706;color:#fff;font-weight:700;font-size:12.5px;cursor:pointer}',
    '.v14-card{background:var(--v14-card);border:1px solid var(--v14-border);border-radius:14px;padding:12px}',
    '.v14-card-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}',
    '.v14-card-title{font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--v14-muted);display:flex;align-items:center;gap:6px}',
    '.v14-card-stat{font-size:12px;font-weight:800;color:var(--v14-amber)}',
    '.v14-card-stat.ok{color:var(--v14-green)}',
    '.v14-stats-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}',
    '.v14-stat-box{background:var(--v14-bg);border:1px solid var(--v14-border);border-radius:11px;padding:10px 6px;text-align:center;cursor:pointer;min-height:66px;display:flex;flex-direction:column;justify-content:center;gap:3px;transition:transform .08s ease,border-color .12s ease}',
    '.v14-stat-box:active{transform:scale(.96);border-color:var(--v14-green)}',
    '.v14-stat-n{font-size:21px;font-weight:800;color:#fff;line-height:1.1}',
    '.v14-stat-n.warn{color:var(--v14-amber)}',
    '.v14-stat-n.ok{color:var(--v14-green)}',
    '.v14-stat-l{font-size:11.5px;color:var(--v14-muted);font-weight:600}',
    '.v14-cta-green{width:100%;min-height:46px;border:none;border-radius:12px;background:var(--v14-green-dk);color:#fff;font-size:15px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;transition:transform .08s ease,background .12s ease}',
    '.v14-cta-green:active{transform:scale(.98);background:#15803d}',

    /* Checklist Commandes 7 étapes dans Aujourd'hui */
    '#sobPropBody .v10-cmd-wrap{padding:10px 12px 24px!important}',
    '#sobPropBody .v10-cmd-head{background:var(--v14-card)!important;border:1px solid var(--v14-border)!important;border-radius:14px!important;padding:12px!important;margin-bottom:10px!important}',
    '#sobPropBody .v10-step{background:var(--v14-card)!important;border:1px solid var(--v14-border)!important;border-radius:12px!important;padding:10px 12px!important;margin-bottom:8px!important}',
    '#sobPropBody .v10-step-lbl{min-height:40px}',

    /* Onglet 2 : Fiche produit (#d) compacte & lisible */
    '#d{padding-bottom:24px!important}',
    '#d .d-topbar{display:flex!important;align-items:center!important;gap:8px!important;padding:10px 12px 6px!important;background:var(--v14-bg)!important}',
    '#d .d-topbar .back{margin:0!important;background:var(--v14-card2)!important;border:1px solid var(--v14-border)!important;padding:0 14px!important}',
    '#v14FicheSearchB,#v14FicheMicB{margin-left:auto;min-height:44px;min-width:44px;border-radius:10px;border:1px solid var(--v14-border);background:var(--v14-card2);color:#fff;font-size:15px;font-weight:600;padding:0 12px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px}',
    '#v14FicheMicB{margin-left:0;background:var(--v14-blue);border-color:transparent}',
    '#d .detail{padding:6px 12px 24px!important;gap:8px}',
    '#d .dname{font-size:19px!important;font-weight:800!important;line-height:1.2!important;margin:2px 0!important;text-align:center}',
    '#d #dPrix{margin:2px 0 4px!important}',
    '#d #dCodes{display:flex;flex-direction:column;gap:8px;margin:2px 0 6px!important}',
    '#d .sob-code{background:#fff!important;color:#111!important;border-radius:14px!important;padding:10px 12px!important;margin:0!important;box-shadow:0 2px 10px rgba(0,0,0,.28)}',
    '#d .sob-code-t{font-size:11.5px!important;font-weight:800!important;letter-spacing:.03em;text-transform:uppercase;color:#475569!important;margin-bottom:4px!important}',
    '#d .sob-scan{font-size:13px!important;color:#0f172a!important;margin-top:2px!important}',
    '#d .sob-code .sob-muted{font-size:11px!important;color:#64748b!important}',
    '#d #pluBox{background:#fff!important;border-radius:12px!important;padding:6px 10px!important;margin:0 auto!important;max-width:260px}',
    '#d .plubig{font-size:26px!important;margin:0!important;line-height:1.1!important}',
    '#d .sob-fiche{background:var(--v14-card)!important;border:1px solid var(--v14-border)!important;border-radius:14px!important;padding:10px 12px!important;margin-top:4px!important}',
    '#d .sob-t td{padding:6px 4px!important;border-bottom:1px solid rgba(255,255,255,.06)!important;font-size:13.5px!important}',

    /* Onglet 3 : Étiquettes (#sobprix, #sobspe, #sobtags) */
    '.v14-etq-bar{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:6px;margin:8px 10px 6px;background:var(--v14-card);border:1px solid var(--v14-border);border-radius:12px}',
    '.v14-etq-tab{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:46px;padding:6px 4px;border:none;border-radius:9px;background:transparent;color:var(--v14-muted);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer;transition:background .12s ease,color .12s ease}',
    '.v14-etq-tab.on{background:var(--v14-blue);color:#fff}',
    '.v14-etq-tab .v14-etq-c{font-size:13px;font-weight:800;line-height:1}',
    '#sobprix .sob-prix-modes,#sobprix .sob-prix-mode-bar{display:none!important}',
    '#sobTagsInfo{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;line-height:1.4!important;padding:6px 12px!important}',
    '.sob-card{background:var(--v14-card)!important;border:1px solid var(--v14-border)!important;border-radius:14px!important;padding:12px!important;margin:6px 10px!important}',
    '#res .item{background:var(--v14-card)!important;border:1px solid var(--v14-border)!important;border-radius:12px!important;margin:6px 10px!important;padding:10px!important}',
    '.sob-etq-pill{min-height:36px!important;padding:5px 12px!important;border-radius:999px!important;font-weight:700!important}',

    /* Onglet 4 : Inventaire (#sobinv) */
    '#sobinv .sob-inv-c{background:var(--v14-card)!important;border:1px solid var(--v14-border)!important;border-radius:14px!important;margin:6px 10px!important}',
    '#v14InvEmptyBox{margin:12px;padding:16px;border-radius:14px;background:var(--v14-card);border:1px solid var(--v14-border);text-align:center}',
    '#v14InvEmptyBox p{color:var(--v14-muted);font-size:14px;line-height:1.45;margin:0 0 12px}',

    /* Onglet 5 : Plus (#set) — fini le grand vide noir ! */
    '#set{min-height:auto!important;height:auto!important}',
    '#set > #setBackB{display:none!important}',
    '#set .setp{padding:12px 12px 28px!important;display:flex;flex-direction:column;gap:8px;max-width:680px;width:100%;margin:0 auto}',
    '#set .setp h3{margin:12px 0 4px!important;padding-top:10px;border-top:1px solid var(--v14-border);font-size:13px!important;font-weight:800!important;letter-spacing:.04em;text-transform:uppercase;color:var(--v14-muted)!important}',
    '#set .setp h3:first-of-type{margin-top:0!important;padding-top:0;border-top:none}',
    '#set .setp .btn{width:100%;justify-content:center;text-align:center;margin:0!important}',
    '#set .setp input[type="text"]{min-height:44px;border-radius:10px;border:1px solid var(--v14-border);background:var(--v14-card);color:#fff;padding:10px 12px;font-size:15px}',
    '#v13PdfCard{margin:6px 0!important;background:var(--v14-card)!important;border:1px solid var(--v14-border)!important;border-radius:14px!important;padding:12px!important}',
    '#v14SyncBox{margin-top:8px;padding:10px 12px;border-radius:12px;background:var(--v14-card);border:1px solid var(--v14-border);font-size:12.5px;color:var(--v14-muted);display:flex;align-items:center;justify-content:space-between;gap:8px}',

    /* Tournée 1 par 1 polie */
    '#v12TourneeOverlay{background:var(--v14-bg)!important}',
    '#v12TourneeOverlay .v12-t-card{background:var(--v14-card)!important;border:1px solid var(--v14-border)!important;border-radius:18px!important}',
    '#v12TourneeOverlay .v12-t-code{background:#fff!important;border-radius:14px!important;padding:10px!important}',
    '#v14TourProg{height:3px;width:100%;background:#1e293b;overflow:hidden}',
    '#v14TourProg > i{display:block;height:100%;background:var(--v14-green);transition:width .2s ease}',
    "/* Finition V14.0 build 52 */",
    ":root{--v14-muted:#a3adba}",
    "#v14TourProg{flex-shrink:0}",
    "#v12TourneeOverlay .v12-t-stage{flex:0 1 auto!important;min-height:0!important;margin-top:auto;padding:12px 12px 0!important;justify-content:flex-start;overscroll-behavior:contain}",
    "#v12TourneeOverlay .v12-t-stage>.v12-t-card,#v12TourneeOverlay .v12-t-stage>.v12-t-empty{flex-shrink:0}",
    "#v12TourneeOverlay .v12-t-card{border-color:var(--v14-border)!important;box-shadow:0 4px 16px rgba(0,0,0,.2);overflow-wrap:anywhere}",
    "#v12TourneeOverlay .v12-t-foot{flex:0 0 auto!important;width:100%;max-width:484px;align-self:center;box-sizing:border-box;margin:0 0 auto!important;padding:10px 12px calc(12px + env(safe-area-inset-bottom,0px))!important;background:transparent!important;border:0!important;gap:8px!important}",
    "#v12TourneeOverlay .v12-t-top{background:var(--v14-bg)!important;border-bottom:0!important;padding:8px 12px 4px!important}",
    "#v12TourneeOverlay .v12-t-tabs{background:var(--v14-bg)!important;border-bottom:1px solid var(--v14-border)!important;padding:4px 12px 8px!important}",
    "#v12TourneeOverlay .v12-t-close,#v12TourneeOverlay .v12-t-tab,#v12TourneeOverlay .v12-t-reset{min-height:44px;min-width:44px}",
    "#v12TourneeOverlay .v12-t-close{background:var(--v14-card2);border-color:var(--v14-border);border-radius:10px;padding:0 12px}",
    "#v12TourneeOverlay .v12-t-tab{background:var(--v14-card)!important;border-color:var(--v14-border)!important;color:var(--v14-muted)!important;border-radius:10px;padding:6px 4px}",
    "#v12TourneeOverlay .v12-t-tab.on{background:#193326!important;border-color:#2d6043!important;color:#bbf7d0!important}",
    "#v12TourneeOverlay .v12-t-prog{background:var(--v14-card2);color:#d1d5db;border-color:var(--v14-border)}",
    "#v12TourneeOverlay .v12-t-reset{background:var(--v14-card);border-color:var(--v14-border);padding:0 10px}",
    "#v12TourneeOverlay .v12-t-banner{margin-bottom:8px;padding:8px 12px;border-color:transparent;min-height:44px}",
    "#v12TourneeOverlay .v12-t-blab{font-size:17px}",
    "#v12TourneeOverlay .v12-t-nom{margin-bottom:6px;font-size:19px}",
    "#v12TourneeOverlay .v12-t-meta{margin-bottom:8px}",
    "#v12TourneeOverlay .v12-t-prix{margin-bottom:8px;background:var(--v14-bg);border-color:var(--v14-border)}",
    "#v12TourneeOverlay .v12-t-hint{color:var(--v14-muted);font-size:12px;margin-top:8px}",
    "#v12TourneeOverlay .v12-t-sec{min-height:44px;padding:8px;background:var(--v14-card2);border-color:var(--v14-border);color:var(--v14-text)}",
    "#v12TourneeOverlay .v12-t-done{min-height:48px;background:var(--v14-green-dk);box-shadow:none;font-size:16px}",
    "#v12TourneeOverlay button:active:not(:disabled){opacity:.82}",
    "@media(max-height:700px){#v12TourneeOverlay .v12-t-stage{padding-top:8px!important}#v12TourneeOverlay .v12-t-foot{gap:6px!important;padding-top:8px!important}#v12TourneeOverlay .v12-t-hint{margin-top:6px}}",
    ".v14-etq-bar{margin:8px 12px 6px!important;padding:4px!important;gap:3px;border-color:transparent!important;flex-shrink:0}",
    ".v14-etq-tab{color:var(--v14-muted)!important;font-size:12px!important;white-space:nowrap;min-width:0;padding:5px 2px!important;font-variant-numeric:tabular-nums}",
    ".v14-etq-tab.on{background:#1e3a5f!important;color:#fff!important;box-shadow:inset 0 0 0 1px #365f91}",
    ".v14-etq-c{min-height:13px;line-height:13px!important}",
    "#sobprix .header,#sobspe .header,#sobtags .header,#sobinv .header{background:var(--v14-bg)!important;border:0!important;padding:8px 12px!important;gap:6px}",
    "#sobprix .header input[type=text],#sobprix .header input[type=search],#sobspe .header input[type=text],#sobspe .header input[type=search],#sobtags .header input[type=text],#sobtags .header input[type=search],#sobinv .header input[type=text],#sobinv .header input[type=search]{min-height:44px;min-width:0;border-radius:12px;background:var(--v14-card)!important;border:1px solid var(--v14-border)!important;color:var(--v14-text)!important;font-size:16px!important}",
    "#sobprix .header .btn,#sobspe .header .btn,#sobtags .header .btn,#sobinv .header .btn{min-height:44px;min-width:44px}",
    "#sobPrixInfo,#sobSpeInfo,#sobInvResume{padding:4px 12px 6px!important;margin:0!important;color:#b0bac6!important;font-size:13px!important;line-height:1.55!important}",
    "#sobPrixSpecInfo{display:inline!important;color:#e8c78e!important}",
    "#sobPrixVoirSpecBtn{display:inline-flex!important;align-items:center;justify-content:center;vertical-align:middle;margin:2px 0 2px 6px!important;min-height:44px!important;padding:6px 12px!important}",
    ".v12-t-launch-wrap{padding:4px 12px 8px!important}",
    ".v12-t-launch{min-height:44px!important;background:#172b22!important;border:1px solid #2c503d!important;color:#bbf7d0!important;box-shadow:none!important;border-radius:12px!important}",
    "#sobtags .sob-tags-ligne{display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:6px!important;padding:2px 12px 8px!important}",
    "#sobtags #sobTagsInfo{flex:1 0 100%!important;padding:0!important;color:#b0bac6!important;font-size:13px!important}",
    "#sobtags #sobTagsAideB{width:44px!important;height:44px!important;flex:0 0 44px}",
    "#sobtags #sobTagsGererB,#sobtags #sobTagsCopierB{flex:1 1 0!important;min-width:0;min-height:44px!important;white-space:nowrap}",
    ".sob-card{margin:6px 12px!important;border-color:transparent!important;padding:12px!important;overflow-wrap:anywhere}",
    ".sob-card h4{font-size:15px!important;line-height:1.35!important;margin:0 0 5px!important;color:var(--v14-text)!important}",
    ".sob-card .sob-muted,#sobPrixList .sob-muted,#sobTagsList .sob-muted{color:#aab4c0!important;font-size:12.5px!important;line-height:1.4}",
    ".sob-card .sob-prod-actions,.sob-card .sob-etq-row{margin-top:6px}",
    ".sob-etq-pill,[data-etq-toggle]{min-height:44px!important}",
    "#sobTagsList label{min-height:44px}",
    "#sobTagsList label:has(input[type=checkbox]){display:flex;align-items:center;gap:8px}",
    "#res .item{margin:6px 12px!important;border-color:transparent!important;padding:12px!important}",
    "#res .item:active,.sob-card:active{background:var(--v14-card2)!important}",
    "#res .item .meta{font-size:12.5px!important;color:#aab4c0!important}",
    "#res .item .info{min-width:0;overflow-wrap:anywhere}",
    ".v14-ico-btn{width:44px!important;height:44px!important}",
    "#v14MicBtn,#v14FicheMicB,.v14-ico-btn.mic{background:var(--v14-card2)!important;border:1px solid var(--v14-border)!important}",
    "#v14MicBtn.listening{background:#b91c1c!important}",
    "#v14TodaySearchFake input,#q,#sobprix input::placeholder{font-size:16px!important}",
    "#v14TodaySearchFake{padding:5px 5px 5px 12px}",
    "#v14SemPill{min-height:44px;border-color:transparent!important;background:var(--v14-card2)!important;color:#dbe5df!important}",
    "#v14SemPill.autre{background:#3b2606!important;color:#fde68a!important;border-color:#92400e!important}",
    "#v113Ver{background:transparent!important;border:0!important;color:var(--v14-muted)!important;padding:2px 0!important}",
    "#v14InvAlert{background:#211d15;border-color:#4b3c24;color:#e8d5b0;padding:8px 10px 8px 12px;gap:10px}",
    "#v14InvAlertTxt{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}",
    "#v14InvAlertTxt strong{font-size:13.5px;font-weight:700;color:#f3dfb8}",
    "#v14InvAlertTxt small{font-size:12px;line-height:1.35;color:#c9b99e}",
    "#v14InvAlert .v14-imp-b{min-height:44px;background:#3d3020;color:#fde8c2;padding:6px 10px;font-family:inherit}",
    "#v14TodayHeader,#sobprop{box-sizing:border-box}",
    ".v14-card-title{font-size:15px;letter-spacing:0;text-transform:none;color:var(--v14-text);font-weight:700}",
    ".v14-card-stat{font-weight:600;font-size:12px}",
    ".v14-stat-box{border-color:transparent;background:var(--v14-bg)}",
    ".v14-stat-l{font-size:12px;color:var(--v14-muted)}",
    "#sobPropBody .v10-cmd-head,#sobPropBody .v10-step{border-color:transparent!important}",
    "#v14InvEmptyBox,.v14-empty-prix{margin:12px;padding:24px 16px;border-radius:14px;background:var(--v14-card);border:0;text-align:center}",
    "#v14InvEmptyBox h3,.v14-empty-prix strong{display:block;margin:0 0 8px;font-size:17px;line-height:1.35;color:var(--v14-text)}",
    ".v14-empty-prix p{font-size:14px;line-height:1.5;color:var(--v14-muted);margin:0 0 16px}",
    ".v14-empty-check{width:44px;height:44px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#193326;color:#86efac;font-size:23px;margin:0 auto 12px}",
    "#sobinv .sob-inv-c{margin:6px 12px!important}",
    "#set .setp{gap:10px!important;padding-top:16px!important}",
    "#set .setp h3:first-of-type{font-size:20px!important;text-transform:none!important;letter-spacing:0!important;color:var(--v14-text)!important;margin-bottom:8px!important}",
    "#set .setp .btn{min-height:46px;background:var(--v14-card)!important;border:1px solid var(--v14-border);color:var(--v14-text)}",
    "#set .setp .btn.p{background:var(--v14-green-dk)!important;border-color:transparent!important;color:#fff}",
    "#set .setp label{font-size:14px;color:#d1d8e0}",
    "#setMasquesInfo{font-size:14px;line-height:1.5;color:var(--v14-muted)}",
    "#v14SyncBox{border-color:transparent!important;padding:12px!important;font-size:14px!important;color:var(--v14-text)!important}",
    "#v14SyncBox #v63Sync{position:static!important;max-width:65%;white-space:normal!important;text-align:right;color:#b0bac6!important;font-size:12px!important}",
    "#d .sob-scan{line-height:1.4}",
    "#d .sob-code .sob-muted{color:#475569!important;font-size:12px!important}",
    "#d #demoji:empty,#d #dphoto:empty,#d #dt:empty{display:none!important}",
    "@media(max-width:365px){.v14-etq-tab{font-size:11.5px!important}#v14Nav .v14-tab{font-size:10.5px}#s .home-sticky .header{padding-left:8px!important;padding-right:8px!important;gap:4px!important}}",
    "@media(prefers-reduced-motion:reduce){.screen.active{animation:none!important}button,body,#v14Nav{transition:none!important}}",
    ":root{--v113h:48px!important}",
    "html,body{overflow-x:clip!important;overflow-y:visible!important}",
    "#s .home-sticky{position:sticky!important;top:var(--v113h)!important;flex-shrink:0}",
    "#s #res.results{padding-top:2px!important;padding-left:0!important;padding-right:0!important}",
    "#res .item{margin:6px 12px!important}",
    "#s #syncStatus{padding:4px 12px!important;font-size:12px!important;color:var(--v14-muted)}",
    "#sobtags #sobTagsAideB{width:44px!important;height:44px!important;background:var(--v14-card2)!important;border:1px solid var(--v14-border)!important;border-radius:10px!important;color:#d1d8e0!important;font-size:15px}",
  ].join('\n');

  var stEl = document.createElement('style');
  stEl.id = 'v14UiCss';
  stEl.textContent = css;
  document.head.appendChild(stEl);

  /* =========================================================================
     2. BARRE BASSE 5 ONGLETS + PILULE SEMAINE FIXE EN HAUT À DROITE
     ========================================================================= */
  var NAV_ICONS = {
    today: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>',
    etiquettes: '<svg viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.5" fill="currentColor" stroke="none"/></svg>',
    inventaire: '<svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>'
  };

  function construireNavBasse() {
    if ($('v14Nav')) return;
    var nav = document.createElement('nav');
    nav.id = 'v14Nav';
    nav.setAttribute('aria-label', 'Navigation principale');
    nav.innerHTML =
      '<button type="button" class="v14-tab" data-v14="today" data-mode="prop">' + NAV_ICONS.today + '<span>Aujourd\'hui</span></button>' +
      '<button type="button" class="v14-tab" data-v14="search" data-mode="search">' + NAV_ICONS.search + '<span>Chercher</span></button>' +
      '<button type="button" class="v14-tab" data-v14="etiquettes" data-mode="prix">' + NAV_ICONS.etiquettes + '<span id="v14EtiqBadge" hidden></span><span>Étiquettes</span></button>' +
      '<button type="button" class="v14-tab" data-v14="inventaire" data-mode="inventaire">' + NAV_ICONS.inventaire + '<span>Inventaire</span></button>' +
      '<button type="button" class="v14-tab" data-v14="plus" data-mode="plus">' + NAV_ICONS.plus + '<span>Plus</span></button>';
    document.body.appendChild(nav);

    nav.addEventListener('click', function (e) {
      var b = e.target.closest('.v14-tab');
      if (!b) return;
      ouvrirOngletV14(b.dataset.v14);
    });
  }

  function cliquerModeAncien(mode) {
    var b = document.querySelector('#s .mode-tab[data-mode="' + mode + '"]') || document.querySelector('.mode-tab[data-mode="' + mode + '"]');
    if (b) b.click();
  }

  function ouvrirOngletV14(tab, sub) {
    if (typeof montrerMenuBas === 'function') { montrerMenuBas(); relancerDelaiMenuBas(); }
    document.body.classList.remove('v14-scroll-hide'); if (window.__v14ResetScrollY) window.__v14ResetScrollY();
    if (tab === 'today') {
      cliquerModeAncien('prop');
      window.scrollTo(0, 0);
    } else if (tab === 'search') {
      if (typeof window.goRecherche === 'function') window.goRecherche();
      else if (typeof window.resetToRoot === 'function') window.resetToRoot();
      else cliquerModeAncien('search');
      window.scrollTo(0, 0);
    } else if (tab === 'etiquettes') {
      var target = sub || lastEtiqSub || 'fins';
      lastEtiqSub = target;
      if (target === 'speciaux') {
        cliquerModeAncien('speciaux');
      } else if (target === 'tags') {
        cliquerModeAncien('tags');
      } else {
        if (!$('sobprix') || !$('sobprix').classList.contains('active')) cliquerModeAncien('prix');
        var btn = $(target === 'reg' ? 'sobPrixModeReg' : 'sobPrixModeFin');
        if (btn) btn.click();
        majBarreEtiquettes();
      }
    } else if (tab === 'inventaire') {
      cliquerModeAncien('inventaire');
    } else if (tab === 'plus') {
      var setB = $('setB');
      if (setB) setB.click();
      else if (typeof window.pushNav === 'function') window.pushNav({ screen: 'set' });
      window.scrollTo(0, 0);
    }
    setTimeout(majEtatV14, 40);
  }
  window.V14UI = { ouvrir: ouvrirOngletV14 };

  function construirePiluleSemaine() {
    var droite = $('v113Droite');
    if (!droite || $('v14SemPill')) return;
    // Déplacer #v63Sync dans Plus (#set) pour alléger la barre du haut
    var sync = $('v63Sync');
    var setp = document.querySelector('#set .setp');
    if (sync && setp && !$('v14SyncBox')) {
      var box = document.createElement('div');
      box.id = 'v14SyncBox';
      box.innerHTML = '<span>Synchronisation</span>';
      box.appendChild(sync);
      setp.appendChild(box);
    }
    var pill = document.createElement('button');
    pill.type = 'button';
    pill.id = 'v14SemPill';
    pill.setAttribute('aria-label', 'Semaine affichée');
    pill.innerHTML = '<span class="v14-dot"></span><span id="v14SemTxt">Cette sem.</span><span aria-hidden="true">▾</span>';
    pill.onclick = function (e) {
      e.preventDefault();
      e.stopPropagation();
      var liste = $('sobSemListe');
      if (liste && liste.parentNode !== document.body) document.body.appendChild(liste);
      var btn = $('sobSemB');
      if (btn) btn.click();
      else if (window.SobeysUI && typeof window.SobeysUI.basculerListeSemaines === 'function') {
        window.SobeysUI.basculerListeSemaines();
      }
      setTimeout(function () {
        var l2 = $('sobSemListe');
        if (l2 && l2.parentNode !== document.body) document.body.appendChild(l2);
      }, 0);
    };
    droite.appendChild(pill);
    majPiluleSemaine();
  }

  function deplacerSyncDansPlus() {
    var sync = $('v63Sync'), setp = document.querySelector('#set .setp');
    if (!sync || !setp) return;
    var box = $('v14SyncBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'v14SyncBox';
      box.innerHTML = '<span>Synchronisation</span>';
      setp.appendChild(box);
    }
    if (sync.parentNode !== box) box.appendChild(sync);
  }
  function majPiluleSemaine() { deplacerSyncDansPlus();
    var pill = $('v14SemPill'), txt = $('v14SemTxt');
    if (!pill || !txt) return;
    var bar = $('sobSem');
    var autre = !!(bar && bar.classList.contains('sob-sem-autre'));
    pill.classList.toggle('autre', autre);
    var st = $('sobSemStatut');
    var lib = $('sobSemLib');
    var label = '';
    if (st && st.textContent) {
      var m = st.textContent.match(/(\d{1,2}\s+[a-zéûîôàç]+\.?)/i);
      if (m) label = m[1];
    }
    if (!label && lib && lib.textContent) label = lib.textContent.replace(/^Semaine du\s+/i, '');
    txt.textContent = label || 'Cette sem.';
  }

  /* =========================================================================
     3. BARRE DE RECHERCHE UNIFIÉE (Chercher + Aujourd'hui + Fiche)
     ========================================================================= */
  function brancherRechercheUnifiee() {
    var header = document.querySelector('#s .home-sticky .header');
    if (header && !$('v14MicBtn')) {
      var mic = document.createElement('button');
      mic.type = 'button';
      mic.id = 'v14MicBtn';
      mic.className = 'btn v63-garde';
      mic.setAttribute('aria-label', 'Recherche vocale');
      mic.title = 'Recherche vocale';
      mic.textContent = '🎤';
      mic.onclick = function (e) {
        if (typeof window.handleMicClick === 'function') window.handleMicClick(e);
      };
      var scan = $('scanB');
      if (scan && scan.nextSibling) header.insertBefore(mic, scan.nextSibling);
      else header.appendChild(mic);
    }

    // Fiche produit : boutons Chercher + Micro propres dans la barre du haut (sans boutons flottants)
    var topBar = $('dTopBar');
    if (topBar && !$('v14FicheSearchB')) {
      var sb = document.createElement('button');
      sb.type = 'button';
      sb.id = 'v14FicheSearchB';
      sb.innerHTML = '🔍 Chercher';
      sb.onclick = function () {
        ouvrirOngletV14('search');
        setTimeout(function () {
          var qEl = $('q');
          if (qEl) { qEl.focus(); if (qEl.value) try { qEl.select(); qEl.setSelectionRange(0, qEl.value.length); } catch (e) {} }
        }, 60);
      };
      var mb = document.createElement('button');
      mb.type = 'button';
      mb.id = 'v14FicheMicB';
      mb.setAttribute('aria-label', 'Recherche vocale');
      mb.textContent = '🎤';
      mb.onclick = function (e) {
        ouvrirOngletV14('search');
        setTimeout(function () {
          if (typeof window.handleMicClick === 'function') window.handleMicClick(e);
        }, 80);
      };
      topBar.appendChild(sb);
      topBar.appendChild(mb);
    }
  }

  /* =========================================================================
     4. ONGLET AUJOURD'HUI (#sobprop) — HUB CONSOLIDÉ
     ========================================================================= */
  var speTimer = null;
  var speEssais = 0;
  function chargerCompteurSpeciaux() {
    if (speTimer) return;
    speTimer = setTimeout(function () {
      speTimer = null;
      try {
        if (window.SobeysUI && typeof SobeysUI.compterSpeciauxV14 === 'function') {
          var n = SobeysUI.compterSpeciauxV14(true);
          if (n !== null) { majBarreEtiquettes(); return; }
        }
      } catch (e) { console.warn(e); return; }
      speEssais++;
      if (speEssais < 12) chargerCompteurSpeciaux();
    }, speEssais ? 1000 : 900);
  }

  function lireCompteursEtiquettes() {
    var fins = 0, reg = 0, spe = null, tags = 0;
    try {
      var mFin = ($('sobPrixModeFin') && $('sobPrixModeFin').textContent || '').match(/\((\d+)\)/);
      if (mFin) fins = Number(mFin[1]) || 0;
      var mReg = ($('sobPrixModeReg') && $('sobPrixModeReg').textContent || '').match(/\((\d+)\)/);
      if (mReg) reg = Number(mReg[1]) || 0;
      if (window.SobeysUI && typeof SobeysUI.compterSpeciauxV14 === 'function') {
        var nombreSpe = SobeysUI.compterSpeciauxV14(false);
        spe = typeof nombreSpe === 'number' ? nombreSpe : null;
      } else spe = null;
      var mTag = ($('sobTagsInfo') && $('sobTagsInfo').textContent || '').match(/(\d+)\s+à faire/);
      if (mTag) tags = Number(mTag[1]) || 0;
    } catch (e) {}
    return { fins: fins, reg: reg, spe: spe, tags: tags, total: fins + tags };
  }

  function construireAujourdHui() {
    var prop = $('sobprop');
    var body = $('sobPropBody');
    if (!prop || !body || $('v14TodayHeader')) return;

    var head = document.createElement('div');
    head.id = 'v14TodayHeader';
    head.innerHTML =
      '<div id="v14TodaySearchFake">' +
        '<span aria-hidden="true">🔍</span>' +
        '<input type="text" id="v14TodayQ" placeholder="Nom, PLU, CUP ou # commande…" enterkeyhint="search">' +
        '<button type="button" class="v14-ico-btn" id="v14TodayScanB" aria-label="Scanner">📷</button>' +
        '<button type="button" class="v14-ico-btn mic" id="v14TodayMicB" aria-label="Recherche vocale">🎤</button>' +
      '</div>' +
      '<div id="v14InvAlert" hidden>' +
        '<span id="v14InvAlertTxt">⚠️ Inventaire vide — négatifs à 0</span>' +
        '<button type="button" class="v14-imp-b" id="v14InvImpB">Importer PDF</button>' +
      '</div>' +
      '<div class="v14-card" id="v14EtiqSummary">' +
        '<div class="v14-card-head">' +
          '<span class="v14-card-title">🏷️ Étiquettes à faire</span>' +
          '<span class="v14-card-stat" id="v14EtiqRest">—</span>' +
        '</div>' +
        '<div class="v14-stats-grid">' +
          '<button type="button" class="v14-stat-box" data-go-etq="fins"><span class="v14-stat-n warn" id="v14CntFins">—</span><span class="v14-stat-l">Fins spéciaux</span></button>' +
          '<button type="button" class="v14-stat-box" data-go-etq="reg"><span class="v14-stat-n ok" id="v14CntReg">—</span><span class="v14-stat-l">Prix rég.</span></button>' +
          '<button type="button" class="v14-stat-box" data-go-etq="tags"><span class="v14-stat-n" id="v14CntTags">—</span><span class="v14-stat-l">Tags à faire</span></button>' +
        '</div>' +
        '<button type="button" class="v14-cta-green" id="v14LaunchTourB">▶ Lancer la tournée 1 par 1</button>' +
      '</div>';

    prop.insertBefore(head, body);

    var tq = $('v14TodayQ');
    if (tq) {
      tq.addEventListener('input', function () {
        var v = tq.value;
        tq.value = '';
        ouvrirOngletV14('search');
        var qEl = $('q');
        if (qEl) {
          qEl.value = v;
          qEl.dispatchEvent(new Event('input', { bubbles: true }));
          qEl.focus();
        }
      });
      tq.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          ouvrirOngletV14('search');
          var qEl = $('q');
          if (qEl) qEl.focus();
        }
      });
    }
    $('v14TodayScanB').onclick = function () {
      if (window.SobeysUI && typeof SobeysUI.ouvrirScanneur === 'function') SobeysUI.ouvrirScanneur();
      else { var sb = $('scanB'); if (sb) sb.click(); }
    };
    $('v14TodayMicB').onclick = function (e) {
      ouvrirOngletV14('search');
      setTimeout(function () { if (typeof window.handleMicClick === 'function') window.handleMicClick(e); }, 80);
    };
    $('v14InvImpB').onclick = function () {
      if (window.SobeysUI && typeof SobeysUI.demanderImportInventaire === 'function') SobeysUI.demanderImportInventaire();
      else { var ib = $('sobInvImportB'); if (ib) ib.click(); }
    };
    head.querySelectorAll('[data-go-etq]').forEach(function (b) {
      b.onclick = function () { ouvrirOngletV14('etiquettes', b.dataset.goEtq); };
    });
    $('v14LaunchTourB').onclick = function () {
      var c = lireCompteursEtiquettes();
      var mode = c.fins > 0 ? 'fins' : (c.tags > 0 ? 'tags' : (c.reg > 0 ? 'prix' : 'speciaux'));
      if (window.V12Tournee && typeof V12Tournee.ouvrir === 'function') V12Tournee.ouvrir(mode);
      else ouvrirOngletV14('etiquettes', 'fins');
    };
  }

  /* =========================================================================
     5. SOUS-ONGLETS UNIFIÉS ÉTIQUETTES (#sobprix, #sobspe, #sobtags)
     ========================================================================= */
  function construireBarresEtiquettes() {
    ['sobprix', 'sobspe', 'sobtags'].forEach(function (sid) {
      var scr = $(sid);
      if (!scr || scr.querySelector('.v14-etq-bar')) return;
      var bar = document.createElement('div');
      bar.className = 'v14-etq-bar';
      bar.setAttribute('role', 'tablist');
      bar.innerHTML =
        '<button type="button" class="v14-etq-tab mode-tab" data-sub="fins" data-mode="prix"><span>Fins spéc.</span><span class="v14-etq-c" data-c="fins"></span></button>' +
        '<button type="button" class="v14-etq-tab mode-tab" data-sub="reg" data-mode="prix"><span>Prix rég.</span><span class="v14-etq-c" data-c="reg"></span></button>' +
        '<button type="button" class="v14-etq-tab mode-tab" data-sub="speciaux" data-mode="speciaux"><span>Spéciaux</span><span class="v14-etq-c" data-c="spe"></span></button>' +
        '<button type="button" class="v14-etq-tab mode-tab" data-sub="tags" data-mode="tags"><span>Tags</span><span class="v14-etq-c" data-c="tags"></span></button>';
      bar.addEventListener('click', function (e) {
        var b = e.target.closest('.v14-etq-tab');
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        ouvrirOngletV14('etiquettes', b.dataset.sub);
      });
      scr.insertBefore(bar, scr.firstChild);
    });
  }

  function majBarreEtiquettes() {
    var c = lireCompteursEtiquettes();
    if (c.spe === null && window.SobeysUI && typeof SobeysUI.compterSpeciauxV14 === 'function') {
      try { c.spe = SobeysUI.compterSpeciauxV14(true); } catch (e) {}
    }
    // Mettre à jour badge rouge sur onglet Étiquettes
    var badge = $('v14EtiqBadge');
    if (badge) {
      if (c.total > 0) { badge.textContent = String(c.total); badge.hidden = false; }
      else { badge.textContent = ''; badge.hidden = true; }
    }
    // Mettre à jour tuiles Aujourd'hui
    if ($('v14CntFins')) $('v14CntFins').textContent = String(c.fins);
    if ($('v14CntReg')) $('v14CntReg').textContent = String(c.reg);
    if ($('v14CntTags')) $('v14CntTags').textContent = String(c.tags);
    if ($('v14EtiqRest')) {
      var prets = !!($('sobPrixModeFin') && /\(\d+\)/.test($('sobPrixModeFin').textContent || '')) &&
                  !!($('sobTagsInfo') && /\d+\s+à faire/.test($('sobTagsInfo').textContent || ''));
      $('v14EtiqRest').textContent = !prets && c.total === 0 ? '' : (c.total > 0 ? (c.total + (c.total > 1 ? ' restantes' : ' restante')) : 'Tout est fait ✓');
      $('v14EtiqRest').classList.toggle('ok', prets && c.total === 0);
    }
    // Mettre à jour alerte inventaire vide
    var invRes = $('sobInvResume');
    var alertBox = $('v14InvAlert');
    if (alertBox && invRes) {
      var t = (invRes.textContent || '').trim();
      var vide = /supprimé|aucun PDF|Aucun inventaire/i.test(t) || !document.querySelector('#sobInvList .sob-inv-c');
      alertBox.hidden = !vide;
      if (vide && $('v14InvAlertTxt')) {
        var m = t.match(/le\s+(\d{4}-\d{2}-\d{2})/);
        var detail = 'Les négatifs sont comptés à 0';
        if (m) {
          var date = new Date(m[1] + 'T12:00:00');
          var mois = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
          detail = 'Supprimé le ' + date.getDate() + ' ' + mois[date.getMonth()] + ' · négatifs à 0';
        }
        var invTxt = $('v14InvAlertTxt');
        if (invTxt.getAttribute('data-detail') !== detail) {
          invTxt.setAttribute('data-detail', detail);
          invTxt.textContent = '';
          var titreInv = document.createElement('strong');
          titreInv.textContent = 'Aucun inventaire chargé';
          var sousInv = document.createElement('small');
          sousInv.textContent = detail;
          invTxt.appendChild(titreInv);
          invTxt.appendChild(sousInv);
        }
      }
    }
    // Mettre à jour sous-onglets actifs + compteurs
    var actif = document.querySelector('.screen.active');
    var curSub = lastEtiqSub;
    if (actif) {
      if (actif.id === 'sobspe') curSub = 'speciaux';
      else if (actif.id === 'sobtags') curSub = 'tags';
      else if (actif.id === 'sobprix') {
        var finBtn = $('sobPrixModeFin');
        curSub = (finBtn && finBtn.classList.contains('on')) ? 'fins' : 'reg';
      }
    }
    if (actif && (actif.id === 'sobspe' || actif.id === 'sobtags' || actif.id === 'sobprix')) lastEtiqSub = curSub;
    document.querySelectorAll('.v14-etq-bar').forEach(function (bar) {
      bar.querySelectorAll('.v14-etq-tab').forEach(function (b) {
        b.classList.toggle('on', b.dataset.sub === curSub);
      });
      var cf = bar.querySelector('[data-c="fins"]'); if (cf) cf.textContent = String(c.fins);
      var cr = bar.querySelector('[data-c="reg"]'); if (cr) cr.textContent = String(c.reg);
      var cs = bar.querySelector('[data-c="spe"]'); if (cs) cs.textContent = c.spe === null ? '' : String(c.spe);
      var ct = bar.querySelector('[data-c="tags"]'); if (ct) ct.textContent = String(c.tags);
    });
  }

  function majEtatV14() {
    var actif = document.querySelector('.screen.active');
    var id = actif ? actif.id : 's';
    var map = {
      sobprop: 'today',
      perte: 'today',
      s: 'search',
      d: 'search',
      f: 'search',
      sobprix: 'etiquettes',
      sobspe: 'etiquettes',
      sobtags: 'etiquettes',
      sobinv: 'inventaire',
      inv: 'inventaire',
      set: 'plus',
      logs: 'plus',
      sobhist: 'plus',
      sobrap: 'plus'
    };
    var tab = map[id] || 'search';
    document.querySelectorAll('#v14Nav .v14-tab').forEach(function (b) {
      b.classList.toggle('on', b.dataset.v14 === tab);
    });
    majPiluleSemaine();
    majBarreEtiquettes();
    // État vide clair dans Inventaire
    if (id === 'sobinv') {
      var list = $('sobInvList');
      if (list && !list.querySelector('.sob-inv-c') && !list.querySelector('#v14InvEmptyBox') && !($('sobInvQ') && $('sobInvQ').value.trim())) {
        var box = document.createElement('div');
        box.id = 'v14InvEmptyBox';
        box.innerHTML = '<h3>Inventaire vide</h3><p>Importe un PDF d\'inventaire Sobeys pour voir les négatifs et faire le décompte.</p><button type="button" class="v14-cta-green" id="v14InvEmptyBtn">Importer un PDF d\'inventaire</button>';
        list.innerHTML = '';
        list.appendChild(box);
        $('v14InvEmptyBtn').onclick = function () {
          if (window.SobeysUI && typeof SobeysUI.demanderImportInventaire === 'function') SobeysUI.demanderImportInventaire();
        };
      }
    }
  }

  /* =========================================================================
     6. CLAVIER UNIFORME DANS TOUS LES CHAMPS DE SAISIE
     ========================================================================= */
  function estChampTexte(el) {
    if (!el || el.disabled || el.readOnly) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName !== 'INPUT') return false;
    var t = (el.type || 'text').toLowerCase();
    return /^(text|search|number|tel|url|email)$/.test(t);
  }

  function selectionnerTout(el) {
    if (!estChampTexte(el) || !el.value) return;
    try {
      el.select();
      if (typeof el.setSelectionRange === 'function') el.setSelectionRange(0, el.value.length);
    } catch (e) {}
  }

  function amenerChampEnHaut(el) {
    if (!estChampTexte(el)) return;
    try {
      var rect = el.getBoundingClientRect();
      var topBarH = 56;
      // Chercher un conteneur .sob-scroll parent si présent
      var scroller = el.closest('.sob-scroll');
      if (scroller && scroller.scrollHeight > scroller.clientHeight + 4) {
        var sr = scroller.getBoundingClientRect();
        var delta = rect.top - sr.top - 12;
        if (Math.abs(delta) > 8) scroller.scrollBy({ top: delta, behavior: 'smooth' });
      } else {
        // Pour #f (Modifier) et les écrans plein document : faire défiler la page sans détacher le champ
        var targetY = Math.max(0, window.scrollY + rect.top - topBarH - 8);
        if (Math.abs(window.scrollY - targetY) > 10 && rect.top > 120) {
          window.scrollTo({ top: targetY, behavior: 'smooth' });
        }
      }
    } catch (e) {}
  }

  var clavierRefH = 0;
  var clavierRefW = 0;
  var clavierAvaitRetreci = false;
  var clavierFermeGardeFocus = false;

  function hauteurViewport() {
    var vv = window.visualViewport;
    return vv ? vv.height : window.innerHeight;
  }

  function majViewportClavier() {
    var vv = window.visualViewport;
    var h = hauteurViewport();
    document.documentElement.style.setProperty('--v14-vh', Math.round(h) + 'px');
    var activeText = estChampTexte(document.activeElement);
    var largeur = window.innerWidth;
    if (clavierRefW && Math.abs(largeur - clavierRefW) > 100) {
      clavierRefH = h;
      clavierAvaitRetreci = false;
    }
    clavierRefW = largeur;
    if (!clavierRefH || h > clavierRefH + 2) clavierRefH = h;
    var shrink = clavierRefH ? (h < clavierRefH - 120) : false;
    if (shrink) {
      clavierAvaitRetreci = true;
      clavierFermeGardeFocus = false;
    } else if (clavierAvaitRetreci && activeText) {
      clavierFermeGardeFocus = true;
      clavierAvaitRetreci = false;
    }
    if (!activeText) {
      clavierAvaitRetreci = false;
      clavierFermeGardeFocus = false;
    }
    var open = shrink || (activeText && !clavierFermeGardeFocus);
    if (open !== kbdOpen) {
      kbdOpen = open;
      document.body.classList.toggle('v14-kbd-open', open);
      if (open) document.body.classList.remove('v14-scroll-hide');
      if (typeof montrerMenuBas === 'function') {
        montrerMenuBas();
        if (!open && typeof relancerDelaiMenuBas === 'function') relancerDelaiMenuBas();
      }
    }
    if (open && activeText) {
      clearTimeout(kbdTimer);
      kbdTimer = setTimeout(function () { amenerChampEnHaut(document.activeElement); }, 80);
    }
  }

  function installerClavierUniforme() {
    var tapFlags = new WeakMap();
    document.addEventListener('focusin', function (e) {
      var el = e.target;
      if (!estChampTexte(el)) return;
      if (el.value) {
        tapFlags.set(el, true);
        selectionnerTout(el);
        setTimeout(function () { selectionnerTout(el); }, 0);
      }
      clavierFermeGardeFocus = false;
      majViewportClavier();
      setTimeout(function () { amenerChampEnHaut(el); }, 60);
    }, true);

    document.addEventListener('pointerdown', function (e) {
      var el = e.target;
      if (estChampTexte(el) && document.activeElement !== el && el.value) tapFlags.set(el, true);
    }, true);

    document.addEventListener('mouseup', function (e) {
      var el = e.target;
      if (estChampTexte(el) && tapFlags.get(el)) {
        e.preventDefault();
        selectionnerTout(el);
        tapFlags.set(el, false);
      }
    }, true);

    document.addEventListener('touchend', function (e) {
      var el = e.target;
      if (estChampTexte(el) && tapFlags.get(el)) {
        setTimeout(function () { selectionnerTout(el); tapFlags.set(el, false); }, 0);
      }
    }, true);

    document.addEventListener('focusout', function (e) {
      if (estChampTexte(e.target)) tapFlags.set(e.target, false);
      setTimeout(majViewportClavier, 90);
    }, true);

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', majViewportClavier);
      window.visualViewport.addEventListener('scroll', majViewportClavier);
    }
    window.addEventListener('resize', majViewportClavier);
    majViewportClavier();
  }

  /* =========================================================================
     7. INITIALISATION & OBSERVATION LÉGÈRE
     ========================================================================= */

  function mesurerHauteurFiltresV141() {
    var sels = ['#s .home-sticky > .header', '#sobprix .sob-prix-filtres', '#sobspe > .header', '#sobtags .sob-tags-filtres', '#sobinv .sob-inv-filtres'];
    var h = 0;
    for (var i = 0; i < sels.length; i++) {
      var el = document.querySelector(sels[i]);
      if (!el || !el.classList.contains('v63-replie')) continue;
      var scr = el.closest('.screen');
      if (scr && !scr.classList.contains('active')) continue;
      h = Math.round(el.getBoundingClientRect().height);
      if (h > 0) break;
    }
    document.body.style.setProperty('--v14-hide-h', (h || 0) + 'px');
  }

  function installerAutoHideDefilement() {
    var lastY = 0, lockUntil = 0; window.__v14ResetScrollY = function(){ lastY = 0; lockUntil = 0; };
    function onScroll(ev) {
      if (estChampTexte(document.activeElement)) { document.body.classList.remove('v14-scroll-hide'); return; }
      var t = ev && ev.target && ev.target !== document && ev.target !== window ? ev.target : null;
      var y = (t && typeof t.scrollTop === 'number' && t.scrollTop > 0) ? t.scrollTop : (window.scrollY || document.documentElement.scrollTop || 0);
      var openDrawer = document.querySelector('.screen.active .v63-filtrable:not(.v63-replie)');
      if (openDrawer) { document.body.classList.remove('v14-scroll-hide'); lastY = y; return; }
      var now = Date.now();
      if (y <= 24) {
        document.body.classList.remove('v14-scroll-hide');
        lastY = y;
        return;
      }
      if (now < lockUntil) { lastY = y; return; }
      var dy = y - lastY;
      if (y > 48 && dy > 10) {
        if (!document.body.classList.contains('v14-scroll-hide')) {
          mesurerHauteurFiltresV141();
          document.body.classList.add('v14-scroll-hide');
          lockUntil = now + 280;
        }
      } else if (dy < -18) {
        if (document.body.classList.contains('v14-scroll-hide')) {
          document.body.classList.remove('v14-scroll-hide');
          lockUntil = now + 280;
        }
      }
      lastY = y;
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
  }

  var navRepliTimer = null;
  var navReplie = false;

  function fenetreNavOuverte(el) {
    if (!el || el.hidden) return false;
    var cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }
  function contexteMenuBas() {
    var actif = document.querySelector('.screen.active');
    var ouverts = [];
    document.querySelectorAll('#sobScan, #v12TourneeOverlay, #catPick, #v112Ov, .sob-part, dialog[open], [role="dialog"]').forEach(function (el, i) {
      if (el.id === 'v112Ov') return;
      if (el.classList.contains('cat-pick-card')) return;
      if (fenetreNavOuverte(el)) ouverts.push(el.id || String(i));
    });
    return { ecran: actif ? actif.id : '', ouverts: ouverts };
  }
  function overlayBloqueNav() {
    var c = contexteMenuBas();
    return c.ouverts.length > 0 || c.ecran === 'd' || c.ecran === 'f';
  }

  function montrerMenuBas() {
    navReplie = false;
    document.body.classList.remove('v14-nav-replie');
    var h = document.getElementById('v14NavHandle');
    if (h) {
      h.setAttribute('aria-expanded', 'true');
      h.setAttribute('aria-label', 'Replier le menu');
      h.innerHTML = '<svg viewBox="0 0 48 18" aria-hidden="true"><path d="M6 5 L24 14 L42 5"/></svg>';
    }
  }

  function replierMenuBas() {
    if (document.body.classList.contains('v14-kbd-open')) return;
    if (overlayBloqueNav()) return;
    navReplie = true;
    document.body.classList.add('v14-nav-replie');
    var h = document.getElementById('v14NavHandle');
    if (h) {
      h.setAttribute('aria-expanded', 'false');
      h.setAttribute('aria-label', 'Afficher le menu');
      h.innerHTML = '<svg viewBox="0 0 48 18" aria-hidden="true"><path d="M6 13 L24 4 L42 13"/></svg>';
    }
  }

  function relancerDelaiMenuBas() {
    clearTimeout(navRepliTimer);
    if (navReplie) return;
    navRepliTimer = setTimeout(function () {
      if (document.body.classList.contains('v14-kbd-open') || overlayBloqueNav()) {
        relancerDelaiMenuBas();
        return;
      }
      replierMenuBas();
    }, 5000);
  }

  function installerRepliMenuBas() {
    if (document.getElementById('v14NavHandle')) return;
    var h = document.createElement('button');
    h.type = 'button';
    h.id = 'v14NavHandle';
    h.setAttribute('aria-controls', 'v14Nav');
    h.setAttribute('aria-expanded', 'true');
    h.setAttribute('aria-label', 'Replier le menu');
    h.innerHTML = '<svg viewBox="0 0 48 18" aria-hidden="true"><path d="M6 13 L24 4 L42 13"/></svg>';
    document.body.appendChild(h);
    h.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (navReplie) {
        montrerMenuBas();
        relancerDelaiMenuBas();
      } else {
        replierMenuBas();
      }
    });
    var relancer = function () {
      if (document.body.classList.contains('v14-kbd-open')) {
        montrerMenuBas();
        clearTimeout(navRepliTimer);
        return;
      }
      if (navReplie) return;
      relancerDelaiMenuBas();
    };
    ['pointerdown', 'touchstart', 'keydown', 'scroll', 'wheel'].forEach(function (ev) {
      window.addEventListener(ev, relancer, { passive: true, capture: true });
    });
    document.addEventListener('scroll', relancer, { passive: true, capture: true });
    // Restaurer le menu lors d'un changement d'écran ou de fenêtre, même par le bouton Retour.
    if (window.MutationObserver) {
      var precedent = JSON.stringify(contexteMenuBas());
      var attente = null;
      var verifierContexte = function () {
        attente = null;
        var actuel = JSON.stringify(contexteMenuBas());
        if (actuel === precedent) return;
        precedent = actuel;
        montrerMenuBas();
        relancerDelaiMenuBas();
      };
      new MutationObserver(function (mutations) {
        if (attente) return;
        var pertinent = mutations.some(function (m) {
          if (m.type === 'childList') {
            return Array.prototype.some.call(m.addedNodes, function (n) { return n.nodeType === 1 && (n.id === 'v12TourneeOverlay' || n.getAttribute('role') === 'dialog' || n.tagName === 'DIALOG'); }) ||
                   Array.prototype.some.call(m.removedNodes, function (n) { return n.nodeType === 1 && (n.id === 'v12TourneeOverlay' || n.getAttribute('role') === 'dialog' || n.tagName === 'DIALOG'); });
          }
          var t = m.target;
          if (t.nodeType !== 1 || t === document.body || t === h) return false;
          return t.classList.contains('screen') || t.matches('#sobScan, #v12TourneeOverlay, #catPick, .sob-part, dialog, [role="dialog"]');
        });
        if (pertinent) attente = setTimeout(verifierContexte, 30);
      }).observe(document.body, { attributes: true, subtree: true, childList: true, attributeFilter: ['class', 'hidden', 'style', 'open'] });
    }
    relancerDelaiMenuBas();
  }

  function initV14() {
    if (window.__v14InitDone) return;
    window.__v14InitDone = true;
    construireNavBasse();
    construirePiluleSemaine();
    brancherRechercheUnifiee();
    construireAujourdHui();
    construireBarresEtiquettes();
    installerClavierUniforme();
    installerAutoHideDefilement();
    installerRepliMenuBas();

    // Observer les changements d'écran et de compteurs (léger, debounced)
    var tMaj = null;
    var planifierMaj = function () {
      if (tMaj) return;
      tMaj = setTimeout(function () { tMaj = null; majEtatV14(); }, 60);
    };
    if (window.MutationObserver) {
      document.querySelectorAll('.screen').forEach(function (scr) {
        new MutationObserver(planifierMaj).observe(scr, { attributes: true, attributeFilter: ['class'] });
      });
      ['sobSem', 'sobPrixModeFin', 'sobPrixModeReg', 'sobSpeInfo', 'sobTagsInfo', 'sobInvResume'].forEach(function (id) {
        var el = $(id);
        if (el) new MutationObserver(planifierMaj).observe(el, { childList: true, subtree: true, characterData: true, attributes: true });
      });
    }
    document.addEventListener('click', function () { setTimeout(planifierMaj, 50); }, true);
    window.addEventListener('popstate', planifierMaj);

    // Pré-charger les compteurs en arrière-plan pour Aujourd'hui & badge Étiquettes
    setTimeout(function () {
      try { if (window.SobeysUI && typeof SobeysUI.renderPrixChanges === 'function') SobeysUI.renderPrixChanges(); } catch (e) {}
      try { if (window.SobeysUI && typeof SobeysUI.renderTags === 'function') SobeysUI.renderTags(); } catch (e) {}
      majEtatV14();
    }, 350);
    chargerCompteurSpeciaux();

    majEtatV14();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initV14);
  else initV14();
  window.addEventListener('load', function () { setTimeout(initV14, 50); });
})();
