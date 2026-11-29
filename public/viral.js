(function(){
var L=function(){var h=document.documentElement.lang;if(h==="en"||h==="id")return h;try{return (JSON.parse(localStorage.getItem("cc")||"{}").lang)||(navigator.language.indexOf("en")==0?"en":"id")}catch(e){return "id"}};
var T={id:{h:"Cari channel viral",p:"Temukan channel dan video panjang yang lagi cepat naik, cocok dijadikan short.",now:"Trending",q:"Kata kunci (opsional)",go:"Cari",d1:"24 jam",d3:"3 hari",d7:"7 hari",d30:"30 hari",ld:"Mencari...",none:"Belum ada hasil. Coba kata kunci atau periode lain.",quota:"Kuota pencarian hari ini habis. Coba lagi besok.",fail:"Gagal mengambil data. Coba lagi.",use:"Pakai link",ch:"Channel",sub:"subs",hot:"Meledak",up:"Naik cepat",jam:"/jam",lalu:" jam lalu",hari:" hari lalu",ok:"Link dimasukkan"},
en:{h:"Find viral channels",p:"Find channels and long videos that are rising fast, great to cut into shorts.",now:"Trending",q:"Keyword (optional)",go:"Search",d1:"24h",d3:"3 days",d7:"7 days",d30:"30 days",ld:"Searching...",none:"No results. Try another keyword or period.",quota:"Today's search quota is used up. Try again tomorrow.",fail:"Could not fetch data. Try again.",use:"Use link",ch:"Channel",sub:"subs",hot:"Exploding",up:"Rising",jam:"/h",lalu:"h ago",hari:"d ago",ok:"Link filled"}};
var tx=function(){return T[L()==="en"?"en":"id"]};
var TOP=[["Podcast","podcast indonesia"],["Motivasi","motivasi"],["Bisnis","bisnis"],["Komedi","komedi"],["Gaming","gaming"],["Berita","berita"],["Edukasi","edukasi"],["Religi","ceramah"]];
var css=document.createElement("style");css.textContent="#viral-box .vp{color:var(--mu,#a6abd6);font-size:13px;margin:0 0 10px;line-height:1.5}#viral-box .vc{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}#viral-box .vc button,#viral-box .vd button{padding:7px 12px;border-radius:999px;border:1px solid #ffffff2e;background:#1b1f3d;color:#fff;font:inherit;font-size:13px;cursor:pointer}#viral-box .vc button.on,#viral-box .vd button.on{background:linear-gradient(135deg,#6d28d9,#3b82f6);border-color:transparent}#viral-box .vr{display:flex;gap:8px;margin-bottom:10px}#viral-box .vr input{flex:1;min-width:0}#viral-box .vd{display:flex;gap:6px;margin-bottom:12px;flex-wrap:wrap}#viral-box .vs{font-size:13px;color:#a6abd6;padding:8px 0}#viral-box .vi{display:flex;gap:10px;padding:10px;border:1px solid #ffffff1a;border-radius:14px;background:#0f1030a6;margin-bottom:8px}#viral-box .vi img{width:112px;aspect-ratio:16/9;object-fit:cover;border-radius:8px;flex:none;background:#000}#viral-box .vm{min-width:0;flex:1}#viral-box .vn{font-size:12px;color:#a6abd6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#viral-box .vt{font-size:13px;font-weight:600;line-height:1.3;margin:2px 0 4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}#viral-box .vx{font-size:12px;color:#c4c8ee;display:flex;gap:8px;flex-wrap:wrap;align-items:center}#viral-box .vb{display:flex;gap:6px;margin-top:6px}#viral-box .vb button,#viral-box .vb a{padding:6px 12px;border-radius:999px;border:1px solid #ffffff2e;background:#1b1f3d;color:#fff;font-size:12px;text-decoration:none;cursor:pointer}#viral-box .vb button{background:linear-gradient(135deg,#6d28d9,#3b82f6);border-color:transparent}#viral-box .hot{color:#fbbf24;font-weight:700}@media(max-width:480px){#viral-box .vi{flex-direction:column}#viral-box .vi img{width:100%}}";
document.head.appendChild(css);
var u=document.getElementById("url"),host=u&&u.closest("section");
var s=document.createElement("section");s.id="viral-box";
var h=document.createElement("h2"),p=document.createElement("p");p.className="vp";
var chips=document.createElement("div");chips.className="vc";
var row=document.createElement("div");row.className="vr";
var inp=document.createElement("input");var go=document.createElement("button");go.type="button";
row.append(inp,go);
var dd=document.createElement("div");dd.className="vd";
var out=document.createElement("div");
s.append(h,p,chips,row,dd,out);
var st={q:"",days:7,now:true,reg:"ID"},cur=null;
var D=[["d1",1],["d7",7],["d30",30]];
var paint=function(){var t=tx();h.textContent="🔥 "+t.h;p.textContent=t.p;inp.placeholder=t.q;go.textContent=t.go;
 chips.textContent="";var b=document.createElement("button");b.type="button";b.textContent="🔥 "+t.now;b.className=st.now&&!st.q?"on":"";b.onclick=function(){st.q="";st.now=true;inp.value="";paint();run()};chips.append(b);
 TOP.forEach(function(k){var x=document.createElement("button");x.type="button";x.textContent=k[0];x.className=st.q===k[1]?"on":"";x.onclick=function(){st.q=k[1];st.now=false;inp.value=k[1];paint();run()};chips.append(x)});
 dd.textContent="";D.forEach(function(a){var x=document.createElement("button");x.type="button";x.textContent=t[a[0]];x.className=st.days===a[1]?"on":"";x.onclick=function(){st.days=a[1];paint();run()};dd.append(x)});
 [["ID","🇮🇩 Indonesia"],["WW","🌍 "+(L()==="en"?"Worldwide":"Dunia")]].forEach(function(a){var x=document.createElement("button");x.type="button";x.textContent=a[1];x.className=st.reg===a[0]?"on":"";x.onclick=function(){st.reg=a[0];paint();run()};dd.append(x)});
 dd.style.display="flex";if(cur)show(cur)};
var fmt=function(n){return n>=1e9?(n/1e9).toFixed(1)+"B":n>=1e6?(n/1e6).toFixed(1)+(L()==="en"?"M":" jt"):n>=1e3?(n/1e3).toFixed(n>=1e4?0:1)+"K":""+n};
var age=function(h,ap){var t=tx();return (ap?"~":"")+(h<48?h+t.lalu:Math.round(h/24)+t.hari)};
var show=function(d){var t=tx();out.textContent="";
 if(d.error){var e=document.createElement("div");e.className="vs";e.textContent=t[d.error]||t.fail;out.append(e);return}
 if(!d.list.length){var n=document.createElement("div");n.className="vs";n.textContent=t.none+(d.dbg?" ("+d.dbg.raw+" mentah, "+d.dbg.nov+" tanpa views, "+d.dbg.short+" terlalu pendek)":"");out.append(n);return}
 d.list.forEach(function(x){var c=document.createElement("div");c.className="vi";
  var im=document.createElement("img");im.loading="lazy";im.alt="";im.src=x.v.th;
  var m=document.createElement("div");m.className="vm";
  var n=document.createElement("div");n.className="vn";n.textContent=x.ch.t+(x.ch.subs?" · "+fmt(x.ch.subs)+" "+t.sub:"");
  var ti=document.createElement("div");ti.className="vt";ti.textContent=x.v.t;
  var xs=document.createElement("div");xs.className="vx";
  var a=document.createElement("span");a.textContent="👁 "+fmt(x.v.views);
  var b=document.createElement("span");b.textContent="⚡ "+fmt(x.v.vph)+t.jam;
  var g=document.createElement("span");g.textContent="🕒 "+age(x.v.ageH,x.v.ap);
  xs.append(a,b,g);
  if((x.v.ratio>=2&&x.v.vph>=500)||x.v.vph>=10000){var hot=document.createElement("span");hot.className="hot";hot.textContent="🔥 "+t.hot+(x.v.ratio>=2?" ×"+x.v.ratio:"");xs.append(hot)}else if(x.v.vph>=2000){var up=document.createElement("span");up.className="hot";up.textContent="📈 "+t.up;xs.append(up)}
  var bt=document.createElement("div");bt.className="vb";
  var us=document.createElement("button");us.type="button";us.textContent=t.use;
  us.onclick=function(){if(u){u.value="https://www.youtube.com/watch?v="+x.v.id;u.dispatchEvent(new Event("input",{bubbles:true}));u.dispatchEvent(new Event("change",{bubbles:true}));u.scrollIntoView({behavior:"smooth",block:"center"});us.textContent="✓ "+t.ok;setTimeout(function(){us.textContent=tx().use},1800)}};
  var ca=document.createElement("a");ca.href=x.ch.id?"https://www.youtube.com/channel/"+x.ch.id:(x.ch.url||"https://www.youtube.com/results?search_query="+encodeURIComponent(x.ch.t));ca.target="_blank";ca.rel="noopener";ca.textContent=t.ch+" ↗";
  bt.append(us,ca);m.append(n,ti,xs,bt);c.append(im,m);out.append(c)})};
var run=function(){var t=tx();out.textContent="";var l=document.createElement("div");l.className="vs";l.textContent=t.ld;out.append(l);
 var q=new URLSearchParams({region:st.reg,q:st.q,days:st.days});
 fetch("/api/trend?"+q).then(function(r){return r.json()}).then(function(d){cur=d;show(d)}).catch(function(){cur={error:"fail"};show(cur)})};
inp.onkeydown=function(e){if(e.key==="Enter")go.click()};
go.onclick=function(){st.q=inp.value.trim();st.now=!st.q;paint();run()};
paint();
if(host)host.after(s);else document.body.append(s);
document.addEventListener("click",function(e){if(e.target.closest&&e.target.closest('.chips[data-k="lang"]'))setTimeout(paint,50)});
})();
