// CSS and browser script of the HTML report. Plain strings, so the report stays one file with no build step.

export const reportStyle = `
:root{color-scheme:light dark;--bg:light-dark(#fff,#1a1a19);--ink:light-dark(#1a1a19,#efefec);--soft:light-dark(#5f5f5b,#a9a9a3);--line:light-dark(#dededa,#3a3a37);--plane:light-dark(#efefec,#262624);--blue:light-dark(#257de0,#338ced);--red:light-dark(#c62f30,#d64a4b);--pale:light-dark(#fbe1e0,#4d2524);--paleink:light-dark(#8f1d1e,#ffc4c1)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 "Hanken Grotesk",system-ui,-apple-system,"Segoe UI",sans-serif}
header,.finds,main{padding-inline:max(16px,calc((100vw - 1400px)/2 + 24px))}
header{padding-block:32px 24px;background:var(--plane)}header p{margin:0;color:var(--soft)}
h1{font-size:clamp(26px,3.4vw,42px);line-height:1.1;font-weight:600;letter-spacing:-.015em;margin:8px 0 0;max-width:24em;text-wrap:balance}
header .alert{color:var(--ink);font-weight:600;margin-top:14px}
.assumptions{margin-top:16px}.assumptions li{margin-top:4px;max-width:80ch}summary{cursor:pointer}
.finds{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:12px 40px;background:var(--plane);padding-block:0 32px}
.find h2{font-size:17px;font-weight:600;margin:0 0 6px}.find p{color:var(--soft);margin:0}.find ul{list-style:none;margin:0;padding:0}.find li{border-top:1px solid var(--line)}
.find li>*{display:block;width:100%;padding:8px 0;text-align:start;background:none;border:0;color:inherit;font:inherit;overflow-wrap:anywhere}
.find b{display:block;font-weight:600}.find span{color:var(--soft);font-size:14px}.find button{cursor:pointer}.find button:hover b{text-decoration:underline}
.find summary{padding:8px 0;border-top:1px solid var(--line);color:var(--soft)}
main{padding-block:20px 72px}
.controls{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center;margin-bottom:14px}
[role=tablist]{display:flex;border:1px solid var(--ink);border-radius:8px;overflow:hidden}
[role=tab]{border:0;background:none;color:inherit;font:inherit;font-weight:600;padding:10px 18px;cursor:pointer}[role=tab][aria-selected=true]{background:var(--ink);color:var(--bg)}
#q{font:inherit;font-size:16px;flex:1 1 260px;max-width:420px;padding:9px 12px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:inherit}
.controls label{display:flex;gap:8px;align-items:center;cursor:pointer;min-height:40px}
.tools{display:flex;flex-wrap:wrap;gap:8px 10px;align-items:center;margin-bottom:10px}.tools p{margin:0 0 0 8px;color:var(--soft);font-size:14px;flex:1 1 320px;max-width:100ch}
.tools button,#clear{font:inherit;font-size:14px;padding:6px 12px;border:1px solid var(--line);border-radius:8px;background:none;color:inherit;cursor:pointer}
.tools button:hover{background:var(--plane)}
:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
.key{padding:1px 6px;border-radius:4px}.key.over,.key.away,.key.gap{background:var(--red);color:#fff}.key.gap.small{background:var(--pale);color:var(--paleink)}.key.asked{border-bottom:2px dashed var(--blue);border-radius:0;padding:0}
.scroll{overflow-x:auto}
table{border-collapse:separate;border-spacing:0;width:100%}
.grid th,.grid td{border-bottom:1px solid var(--line);text-align:start;vertical-align:top;padding:8px 6px}
.grid thead th{font-weight:500;color:var(--soft);font-size:13px;vertical-align:bottom;padding-block:4px}.grid thead .year{border-bottom:0;border-inline-start:1px solid var(--line);color:var(--ink);padding-inline-start:8px}.grid thead .m{text-align:center;min-width:52px}.grid thead .num{text-align:end;padding-inline-end:12px;white-space:nowrap}
.grid tr>:first-child:is(th){position:sticky;left:0;background:var(--bg);z-index:1;width:300px;min-width:240px;max-width:340px;padding-inline:0 12px}.grid thead .m:first-child{position:static!important;width:auto!important;min-width:52px!important}
.grid tbody th{font-weight:400;overflow-wrap:anywhere}.grid .d0>th{font-weight:600}.grid small{display:block;font-weight:400;font-size:13px;color:var(--soft);padding-inline-start:20px}
.grid .d1>th{padding-inline-start:20px!important}.grid .d2>th{padding-inline-start:40px!important}.grid .d3>th{padding-inline-start:60px!important}.grid .d4>th,.grid .d5>th{padding-inline-start:80px!important}
code{font:13px ui-monospace,Consolas,monospace;font-weight:400;color:var(--soft)}
.toggle{display:flex;gap:8px;align-items:baseline;border:0;background:none;color:inherit;font:inherit;padding:0;text-align:start;cursor:pointer}.toggle:hover span{text-decoration:underline}
.toggle i{flex:none;width:12px;height:8px;background:var(--soft);clip-path:polygon(25% 0,75% 50%,25% 100%)}.toggle[aria-expanded=true] i{clip-path:polygon(10% 15%,90% 15%,50% 95%)}
.leaf{display:block;padding-inline-start:20px}
td.n{text-align:center!important;font-variant-numeric:tabular-nums;font-size:14px;border-inline-start:2px solid var(--bg)}
td.total{text-align:end!important;padding-inline-end:12px!important;white-space:nowrap}td.short,b.short{color:var(--red);font-weight:600}.none{color:var(--soft);font-size:13px}
.d0 td.load{background-color:color-mix(in srgb,var(--blue) calc(var(--p)*.42),var(--bg))}
td.over,td.away,td.gap{background:var(--red);color:#fff;font-weight:600}td.away{background:repeating-linear-gradient(45deg,var(--red) 0 6px,color-mix(in srgb,var(--red) 82%,#000) 6px 12px)}
td.gap.small{background:var(--pale);color:var(--paleink);font-weight:400}td.fine{color:var(--soft)}
td.asked{background-image:repeating-linear-gradient(90deg,var(--blue) 0 6px,transparent 6px 10px);background-size:100% 2px;background-position:0 calc(100% - 3px);background-repeat:no-repeat}
td.when{white-space:nowrap;font-size:14px;color:var(--soft);padding-inline-end:12px!important}
td.lane{position:relative;padding:0!important}.bar{position:absolute;top:12px;height:14px;min-width:4px;border-radius:4px;background:var(--blue)}.bar.late{background:var(--red)}.dated .lane::after{content:"";position:absolute;inset-block:0;left:var(--now);width:2px;background:var(--ink);opacity:.45}.bar.group{top:15px;height:6px;border-radius:2px;background:var(--ink)}
.hit>*{animation:hit 2s}@keyframes hit{0%,60%{box-shadow:inset 0 0 0 99px color-mix(in srgb,var(--blue) 22%,transparent)}}
.messages{margin-top:32px}.messages summary{color:var(--soft)}.messages td{padding:6px 16px 6px 0;border-bottom:1px solid var(--line);vertical-align:top;font-size:14px}
#tip{position:fixed;z-index:9;max-width:340px;padding:8px 12px;border-radius:8px;background:var(--ink);color:var(--bg);font-size:13px;white-space:pre-line;pointer-events:none;overflow-wrap:anywhere}
@media(max-width:700px){.grid tr>:first-child:is(th){width:170px;min-width:150px;max-width:180px}.grid small,.leaf{padding-inline-start:0}.grid .d1>th{padding-inline-start:10px!important}.grid .d2>th,.grid .d3>th,.grid .d4>th,.grid .d5>th{padding-inline-start:18px!important}#q{max-width:none}}
@media(prefers-reduced-motion:reduce){.hit>*{animation:none}}
@media print{.controls,.tools button{display:none}[role=tabpanel][hidden]{display:block!important}.scroll{overflow:visible}*{print-color-adjust:exact}}
`;

export const reportScript = String.raw`
(function(){
var $=function(id){return document.getElementById(id);},all=function(s,r){return Array.from((r||document).querySelectorAll(s));};
var q=$("q"),problems=$("problems"),views={};
["people","projects","schedule"].forEach(function(name){
  var rows=all("tbody tr[data-key]",$(name)),index=new Map(rows.map(function(r){return [r.dataset.key,r];}));
  views[name]={rows:rows,index:index,open:new Set(),shut:new Set()};
});
var current="people",query="";
function ancestors(v,r){var out=[],k=r.dataset.parent;while(k){out.push(k);k=v.index.get(k).dataset.parent;}return out;}
function draw(){
  var t=q.value.trim().toLowerCase();if(t!==query){query=t;Object.values(views).forEach(function(v){v.shut.clear();});}
  Object.keys(views).forEach(function(name){
    var v=views[name],keep=null,forced=new Set();
    if(t||problems.checked){
      keep=new Set();
      var hit=new Set(v.rows.filter(function(r){return (!t||r.dataset.search.indexOf(t)>=0)&&(t||!problems.checked||r.hasAttribute("data-flag"));}).map(function(r){return r.dataset.key;}));
      v.rows.forEach(function(r){var up=ancestors(v,r);
        if(hit.has(r.dataset.key)){keep.add(r.dataset.key);up.forEach(function(k){keep.add(k);if(t)forced.add(k);});}
        else if(up.some(function(k){return hit.has(k);}))keep.add(r.dataset.key);});
      if(t&&problems.checked){var tops=new Set(v.rows.filter(function(r){return r.hasAttribute("data-flag");}).map(function(r){return ancestors(v,r).pop()||r.dataset.key;}));
        v.rows.forEach(function(r){if(!tops.has(ancestors(v,r).pop()||r.dataset.key))keep.delete(r.dataset.key);});}
    }
    var isOpen=function(k){return (v.open.has(k)||forced.has(k))&&!v.shut.has(k);},shown=0;
    v.rows.forEach(function(r){
      r.hidden=!!keep&&!keep.has(r.dataset.key)||!ancestors(v,r).every(isOpen);
      if(!r.hidden)shown++;
      var b=r.querySelector(".toggle");if(b)b.setAttribute("aria-expanded",String(isOpen(r.dataset.key)));
    });
    v.shown=shown;
  });
  $("empty").hidden=!(q.value.trim()||problems.checked)||views[current].shown>0;
}
function show(name){current=name;Object.keys(views).forEach(function(n){$("view-"+n).hidden=n!==name;var b=$("tab-"+n);b.setAttribute("aria-selected",String(n===name));b.tabIndex=n===name?0:-1;});draw();}
Object.keys(views).forEach(function(n,i,names){var b=$("tab-"+n);b.addEventListener("click",function(){show(n);});
  b.addEventListener("keydown",function(e){var d=e.key==="ArrowRight"?1:e.key==="ArrowLeft"?-1:0;if(d){var next=names[(i+d+names.length)%names.length];show(next);$("tab-"+next).focus();}});
  var v=views[n];$(n).addEventListener("click",function(e){var b=e.target.closest(".toggle");if(!b)return;var k=b.closest("tr").dataset.key;
    if(b.getAttribute("aria-expanded")==="true"){v.open.delete(k);v.shut.add(k);}else{v.open.add(k);v.shut.delete(k);}draw();});});
all("[data-expand]").forEach(function(b){b.addEventListener("click",function(){var v=views[b.dataset.expand];v.shut.clear();v.rows.forEach(function(r){v.open.add(r.dataset.key);});draw();});});
all("[data-collapse]").forEach(function(b){b.addEventListener("click",function(){var v=views[b.dataset.collapse];v.open.clear();v.rows.forEach(function(r){v.shut.add(r.dataset.key);});draw();});});
all("[data-goto]").forEach(function(b){b.addEventListener("click",function(){
  q.value="";problems.checked=false;var v=views[b.dataset.goto],r=v.index.get(b.dataset.target);
  ancestors(v,r).concat(r.dataset.key).forEach(function(k){v.open.add(k);v.shut.delete(k);});show(b.dataset.goto);
  r.scrollIntoView({block:"center"});r.classList.remove("hit");void r.offsetWidth;r.classList.add("hit");});});
q.addEventListener("input",draw);problems.addEventListener("change",draw);
$("clear").addEventListener("click",function(){q.value="";problems.checked=false;draw();q.focus();});
var tip=$("tip");
function hint(e){var c=e.target.closest&&e.target.closest("[data-tip]");tip.hidden=!c;if(!c)return;tip.textContent=c.dataset.tip;
  var x=Math.min(e.clientX+14,innerWidth-tip.offsetWidth-8),y=e.clientY+18;if(y+tip.offsetHeight>innerHeight)y=e.clientY-tip.offsetHeight-10;tip.style.left=Math.max(8,x)+"px";tip.style.top=Math.max(8,y)+"px";}
document.addEventListener("pointermove",hint);document.addEventListener("pointerdown",hint);document.addEventListener("scroll",function(){tip.hidden=true;},true);
show("people");
})();
`;
