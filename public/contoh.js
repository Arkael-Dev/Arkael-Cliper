(function(){
var T={id:{h:"Contoh hasil",p:"Klip 9:16 dengan caption sorot kata, kotak judul, dan watermark otomatis. Ketuk untuk memutar."},
en:{h:"Sample result",p:"9:16 clip with word-highlight captions, title box and watermark, made automatically. Tap to play."}};
var lang=function(){try{return (JSON.parse(localStorage.getItem("cc")||"{}").lang)||(navigator.language.indexOf("en")==0?"en":"id")}catch(e){return "id"}};
var s=document.createElement("section");s.id="contoh-box";s.style.cssText="text-align:center";
var st=document.createElement("style");st.textContent="#contoh-box h2{justify-content:center;margin-bottom:8px!important}#contoh-box p{margin:0 0 12px;color:var(--mu,#a6abd6);font-size:14px;line-height:1.5}#contoh-box video{width:min(230px,70%);aspect-ratio:9/16;border-radius:16px;background:#000;box-shadow:0 8px 28px #0008;display:block;margin:0 auto}";
document.head.appendChild(st);
var v=document.createElement("video");v.controls=true;v.playsInline=true;v.preload="none";v.poster="contoh.jpg";v.src="contoh.mp4";
var h=document.createElement("h2"),p=document.createElement("p");
var paint=function(){var t=T[lang()==="en"?"en":"id"];h.textContent="🎬 "+t.h;p.textContent=t.p};
s.append(h,p,v);paint();
var hd=document.querySelector("header");if(hd&&hd.parentNode)hd.after(s);else document.body.prepend(s);
document.addEventListener("click",function(e){if(e.target.closest&&e.target.closest('.chips[data-k="lang"]'))setTimeout(paint,50)});
})();
