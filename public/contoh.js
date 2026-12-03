(function(){
var V=[{v:"contoh.mp4",p:"contoh.jpg"},{v:"contoh2.mp4",p:"contoh2.jpg"},{v:"contoh3.mp4",p:"contoh3.jpg"}];
var T={id:{b:"Lihat Contoh",p:"Hasil klip 9:16 dengan caption sorot kata, kotak judul, dan watermark otomatis. Geser untuk melihat contoh lain."},
en:{b:"See Examples",p:"9:16 clip results with word-highlight captions, title box and watermark, made automatically. Swipe for more."}};
var lang=function(){var h=document.documentElement.lang;if(h==="en"||h==="id")return h;try{return (JSON.parse(localStorage.getItem("cc")||"{}").lang)||(navigator.language.indexOf("en")==0?"en":"id")}catch(e){return "id"}};
var st=document.createElement("style");st.textContent="#contoh-box{margin:12px 0;text-align:center}#contoh-box .cp{text-align:center}#contoh-box .cb{display:inline-flex;align-items:center;gap:8px;padding:11px 20px;border-radius:999px;border:1px solid #ffffff2e;background:#1b1f3d;color:#fff;font:inherit;font-size:15px;font-weight:600;cursor:pointer}#contoh-box .cb[aria-expanded=true]{border-color:#a855f7;box-shadow:0 0 0 1px #a855f7 inset}#contoh-box .cp{margin-top:12px;padding:14px 0 12px;border-radius:18px;border:1px solid #ffffff1f;background:#12132ad9;overflow:hidden}#contoh-box p{margin:0 14px 12px;color:#a6abd6;font-size:14px;line-height:1.5}#contoh-box .cs{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;scrollbar-width:none;overscroll-behavior-x:contain}#contoh-box .cs::-webkit-scrollbar{display:none}#contoh-box .ci{flex:0 0 100%;scroll-snap-align:center;scroll-snap-stop:always;display:flex;justify-content:center}#contoh-box video{width:min(230px,70%);aspect-ratio:9/16;border-radius:16px;background:#000;display:block}#contoh-box .cd{display:flex;gap:8px;justify-content:center;margin-top:12px}#contoh-box .cd i{width:8px;height:8px;border-radius:50%;background:#ffffff40;transition:.2s}#contoh-box .cd i.on{background:#a855f7;width:22px;border-radius:8px}";
document.head.appendChild(st);
var s=document.createElement("div");s.id="contoh-box";
var b=document.createElement("button");b.type="button";b.className="cb";b.setAttribute("aria-expanded","false");
var pn=document.createElement("div");pn.className="cp";pn.hidden=true;
var p=document.createElement("p"),sl=null,vs=[],ds=[];
pn.append(p);s.append(b,pn);
var paint=function(){var t=T[lang()==="en"?"en":"id"];b.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z"/><path d="m6.2 5.3 3.1 3.9"/><path d="m12.4 3.4 3.1 3.9"/><path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg> '+t.b+' '+(pn.hidden?'▾':'▴');p.textContent=t.p};
var cur=function(){return sl?Math.max(0,Math.min(V.length-1,Math.round(sl.scrollLeft/sl.clientWidth))):0};
var build=function(){
 sl=document.createElement("div");sl.className="cs";
 var dt=document.createElement("div");dt.className="cd";
 V.forEach(function(x,i){
  var it=document.createElement("div");it.className="ci";
  var v=document.createElement("video");v.controls=true;v.playsInline=true;v.preload="none";v.poster=x.p;v.src=x.v;
  v.addEventListener("play",function(){vs.forEach(function(o){if(o!==v)o.pause()})});
  it.append(v);sl.append(it);vs.push(v);
  var d=document.createElement("i");dt.append(d);ds.push(d)});
 var mark=function(){var c=cur();ds.forEach(function(d,i){d.className=i===c?"on":""})};
 var tm;sl.addEventListener("scroll",function(){mark();clearTimeout(tm);tm=setTimeout(function(){var c=cur();vs.forEach(function(o,i){if(i!==c)o.pause()})},150)},{passive:true});
 mark();pn.append(sl,dt)};
b.onclick=function(){
 if(pn.hidden){
  if(!sl)build();
  pn.hidden=false;b.setAttribute("aria-expanded","true");try{vs[cur()].play()}catch(e){}
 }else{
  pn.hidden=true;b.setAttribute("aria-expanded","false");vs.forEach(function(o){o.pause()});
 }
 paint()};
paint();
var hd=document.querySelector("header");if(hd)hd.append(s);else document.body.prepend(s);
document.addEventListener("click",function(e){if(e.target.closest&&e.target.closest('.chips[data-k="lang"]'))setTimeout(paint,50)});
})();
