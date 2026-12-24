// Markup and style of the interactive page. Plain strings, so the page stays one file with no build step.
export const workBody = `<header><div class="wide">
<h1 id="goal"></h1>
<div class="figures" aria-live="polite">
<p><span>Can promise</span><b id="promise"></b><small id="promise-was"></small></p>
<p><span>Needed by</span><b id="needed"></b><small id="margin"></small></p>
<p><span>Chance to be on time</span><b id="chance"></b><small id="chance-was"></small></p>
<p><span>Cost of changes</span><b id="cost"></b><small id="budget"></small></p>
</div></div></header>
<main class="wide">
<section class="map" aria-label="Plan from the goal back to the first action">
<div class="bar"><div role="group" aria-label="View"><button data-view="rocks">Big rocks</button><button data-view="all">Every step</button><button data-view="pert">PERT network</button><button data-view="money">P10-P50-P90</button></div>
<button id="back">Walk back from the goal</button></div>
<p id="about"></p>
<div id="canvas"></div>
<section id="prices" hidden><h2>Rates and prices</h2><p>Change a figure and leave the field. The curves are calculated again.</p><div id="figures" class="fields"></div>
<details><summary>Add a purchase</summary><form id="buy"><label for="buy-title">What is bought<input id="buy-title" required maxlength="120"></label><div class="fields">
<label for="buy-price">Price<input id="buy-price" type="number" min="0" step="any" required></label>
<label for="buy-pay">Paid, days after the step<input id="buy-pay" type="number" min="0" max="9999" required value="0"></label>
<label for="buy-step">Ordered or done in<select id="buy-step"></select></label></div><button class="go">Add the purchase</button></form></details></section>
</section>
<aside>
<div id="error" role="alert" hidden></div>
<section id="panel" hidden></section>
<section><h2 id="rocks-title"></h2><ol id="rocks"></ol><h3 id="other-title">Other changes</h3><div id="other"></div></section>
<section><h2>Your changes</h2><p id="saved"></p><pre id="lines" hidden></pre>
<div class="bar"><button id="undo">Undo</button><button id="reset">Start over</button><button id="copy">Copy changes</button></div></section>
</aside></main>`;

export const workStyle = `
:root{color-scheme:light dark;--bg:light-dark(#fff,#1a1a19);--ink:light-dark(#1a1a19,#efefec);--soft:light-dark(#f4f4f2,#262624);--muted:light-dark(#5f5f5b,#a9a9a3);--line:light-dark(#dededa,#3a3a37);--rock:light-dark(#1f62b8,#5ba3f0);--wait:light-dark(#c9ddf5,#25476d);--small:light-dark(#dededa,#454541);--taken:light-dark(#e8f0fa,#1f3247);--bad:light-dark(#c62f30,#ff8582);--on:light-dark(#fff,#10233a)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}[hidden]{display:none!important}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 "Libre Franklin",system-ui,sans-serif;overflow-x:clip}
.wide{max-width:1240px;margin:auto;padding-inline:16px}
header{border-bottom:1px solid var(--line);padding-block:24px 20px}
h1{font-size:clamp(26px,3.6vw,44px);line-height:1.08;font-weight:800;margin:0 0 18px;max-width:24em;text-wrap:balance}
.figures{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px 24px}.figures p{margin:0;border-top:2px solid var(--ink);padding-top:6px}.figures span,.figures small{display:block;font-size:14px}.figures b{display:block;font-size:clamp(20px,2.2vw,28px);line-height:1.2;font-weight:800}.figures small{min-height:1.5em}.late{color:var(--bad)}
main{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:32px;padding-block:20px 64px;align-items:start}
h2{font-size:20px;line-height:1.2;margin:0 0 8px}h3{font-size:16px;margin:16px 0 4px}p{margin:0 0 10px}
aside{display:grid;gap:28px}
button,input,select{font:inherit;color:inherit}button{min-height:44px;padding:8px 14px;background:none;border:1px solid var(--muted);border-radius:6px;cursor:pointer}button:hover{background:var(--soft)}button:disabled{opacity:.45;cursor:default}
:focus-visible{outline:3px solid var(--rock);outline-offset:2px}
.bar{display:flex;flex-wrap:wrap;gap:8px 16px;margin-bottom:12px}.bar [role=group]{display:flex;flex-wrap:wrap;row-gap:4px}.bar [role=group] button{border-radius:0;margin-left:-1px}.bar [role=group] button:first-child{border-radius:6px 0 0 6px;margin:0}.bar [role=group] button:last-child{border-radius:0 6px 6px 0}button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
#back,.go{background:var(--rock);border-color:var(--rock);color:var(--on);font-weight:600}#back:hover,.go:hover{background:var(--rock);filter:brightness(1.1)}
#canvas{overflow-x:auto}.time{position:relative}
.time .axis{position:absolute;left:0;right:0;border-top:1px solid var(--line);font-size:13px;color:var(--muted);line-height:1.2;padding-top:2px;pointer-events:none}
.time .mark{position:absolute;left:0;right:0;border-top:2px solid var(--ink);font-size:14px;font-weight:600;line-height:1.2;pointer-events:none;z-index:1}.time .mark span{position:absolute;left:62px;bottom:3px;background:var(--bg);padding:0 6px 0 0}.reserve{position:absolute;border:2px dashed var(--muted);border-radius:4px;overflow:hidden}.reserve span{position:absolute;inset:auto 8px 6px;font-size:14px;line-height:1.25;color:var(--muted)}.time .mark.under span{bottom:auto;top:3px}.time .mark.late{border-color:var(--bad)}
.block{position:absolute;display:block;min-height:0;padding:0;border:0;border-radius:4px;text-align:left;overflow:hidden;background:var(--small);box-shadow:inset 0 0 0 1px var(--bg)}
.block:hover{background:var(--small);filter:brightness(1.06)}.block i{position:absolute;left:0;right:0;top:0;background:repeating-linear-gradient(135deg,transparent 0 6px,color-mix(in srgb,var(--bg) 55%,transparent) 6px 9px)}
.block span{position:absolute;inset:3px 8px auto;font-size:14px;line-height:1.2;display:flex;gap:8px}.block.tiny span{inset:0 8px auto;font-size:13px;line-height:1.05;white-space:nowrap}.block b{font-weight:800}
.block.big{background:var(--rock);color:var(--on)}.block.big:hover{background:var(--rock)}.block.big i{background:var(--wait)}.block.big span{color:var(--on)}.block.big.waits span{color:var(--ink);font-weight:600}
.block.side{background:var(--soft);box-shadow:inset 0 0 0 1px var(--muted)}.slip{position:absolute;border-left:2px dotted var(--muted)}
.walk .block:not(.near):not(.sel){opacity:.35}.block.sel{outline:3px solid var(--ink);outline-offset:-3px;z-index:2}
#rocks{margin:0;padding:0;list-style:none}#rocks>li{padding:10px 0;border-top:1px solid var(--line)}.name{display:grid;grid-template-columns:28px 1fr auto;gap:8px;width:100%;border:0;padding:4px 0;text-align:left;align-items:baseline}.name b{font-weight:800}.size{display:block;height:8px;background:var(--rock);border-radius:0 4px 4px 0;margin:2px 0 4px 36px}
.lever{display:grid;grid-template-columns:1fr auto;gap:2px 12px;width:100%;margin:6px 0;text-align:left;font-size:15px;line-height:1.3}.lever small{font-size:14px;grid-column:1;color:var(--muted)}.lever strong{grid-row:span 2;align-self:center;white-space:nowrap}.lever[aria-pressed=true]{background:var(--taken);border-color:var(--rock);color:var(--ink)}.lever[aria-pressed=true] strong{color:var(--rock)}
#panel{background:var(--soft);padding:16px;border-radius:6px}#panel h2 button{float:right;min-height:32px;padding:2px 10px;margin-left:8px;font-weight:400;font-size:15px}
.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:8px 12px;margin:8px 0;align-items:end}label{display:block;font-size:14px}input,select{display:block;width:100%;min-height:44px;padding:8px;border:1px solid var(--muted);border-radius:6px;background:var(--bg);font-size:16px}
.links button{display:block;width:100%;text-align:left;margin:4px 0;background:var(--bg);line-height:1.3}
details{margin-top:10px}summary{cursor:pointer;min-height:32px}
.pvalues{margin-bottom:12px}.pvalues td{font-weight:600}#prices{margin-top:28px}#prices .fields{grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}
#error{border:2px solid var(--bad);color:var(--bad);padding:12px;border-radius:6px}
pre{margin:0 0 12px;padding:12px;background:var(--soft);font:13px/1.5 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:320px;overflow-y:auto}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px}th,td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}tbody th{font-weight:500}
@media(min-width:1000px){aside{position:sticky;top:12px;max-height:calc(100vh - 24px);overflow-y:auto;padding-right:6px}}
@media(max-width:999px){main{grid-template-columns:minmax(0,1fr)}}
`;
