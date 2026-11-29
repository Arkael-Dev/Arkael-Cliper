(function(){
var T={id:{b:"Contoh hasil",p:"Klip 9:16 dengan caption sorot kata, kotak judul, dan watermark otomatis."},
en:{b:"Sample result",p:"9:16 clip with word-highlight captions, title box and watermark, made automatically."}};
var lang=function(){try{return (JSON.parse(localStorage.getItem("cc")||"{}").lang)||(navigator.language.indexOf("en")==0?"en":"id")}catch(e){return "id"}};
var st=document.createElement("style");st.textContent="#contoh-box{margin:12px 0;text-align:center}#contoh-box .cb{display:inline-flex;align-items:center;gap:8px;padding:11px 20px;border-radius:999px;border:1px solid #ffffff2e;background:#1b1f3d;color:#fff;font:inherit;font-size:15px;font-weight:600;cursor:pointer}#contoh-box .cb[aria-expanded=true]{border-color:#a855f7;box-shadow:0 0 0 1px #a855f7 inset}#contoh-box .cp{margin-top:12px;padding:14px;border-radius:18px;border:1px solid #ffffff1f;background:#12132ad9}#contoh-box p{margin:0 0 12px;color:#a6abd6;font-size:14px;line-height:1.5}#contoh-box video{width:min(230px,70%);aspect-ratio:9/16;border-radius:16px;background:#000;display:block;margin:0 auto}";
document.head.appendChild(st);
var s=document.createElement("div");s.id="contoh-box";
var b=document.createElement("button");b.type="button";b.className="cb";b.setAttribute("aria-expanded","false");
var pn=document.createElement("div");pn.className="cp";pn.hidden=true;
var p=document.createElement("p"),v=null;
pn.append(p);s.append(b,pn);
var paint=function(){var t=T[lang()==="en"?"en":"id"];b.textContent="🎬 "+t.b+" "+(pn.hidden?"▾":"▴");p.textContent=t.p};
b.onclick=function(){
 if(pn.hidden){
  if(!v){v=document.createElement("video");v.controls=true;v.playsInline=true;v.preload="metadata";v.poster="contoh.jpg";v.src="contoh.mp4";pn.append(v)}
  pn.hidden=false;b.setAttribute("aria-expanded","true");try{v.play()}catch(e){}
 }else{
  pn.hidden=true;b.setAttribute("aria-expanded","false");if(v)v.pause();
 }
 paint()};
paint();
var hd=document.querySelector("header");if(hd&&hd.parentNode)hd.after(s);else document.body.prepend(s);
document.addEventListener("click",function(e){if(e.target.closest&&e.target.closest('.chips[data-k="lang"]'))setTimeout(paint,50)});
})();
