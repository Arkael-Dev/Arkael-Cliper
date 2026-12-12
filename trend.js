// Cari channel/video YouTube yang cepat viral. Tanpa API key (pakai yt-dlp). Kalau YT_API_KEY diisi di .env, pakai YouTube Data API.
const {execFile}=require('child_process');
/* Cookies YouTube untuk yt-dlp (13 Des 2026, lihat ytdlp-cookies.js):
   ditambahkan hanya bila file ada. */
const {cookiesArgs:ytDlCk}=require('./ytdlp-cookies');
const API='https://www.googleapis.com/youtube/v3/';
const cache=new Map(),hits=new Map();let day='',used=0;
const KEY=()=>process.env.YT_API_KEY||'';
const dur=s=>{const m=/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(s||'');return m?(+m[1]||0)*3600+(+m[2]||0)*60+(+m[3]||0):0};
const gj=async(ep,p,cost)=>{
 const d=new Date().toISOString().slice(0,10);if(d!==day){day=d;used=0}
 if(used+cost>9000){const e=new Error('quota');e.code='quota';throw e}
 used+=cost;const u=new URL(API+ep);
 for(const k in p)if(p[k]!==''&&p[k]!=null)u.searchParams.set(k,p[k]);
 u.searchParams.set('key',KEY());
 const r=await fetch(u,{signal:AbortSignal.timeout(15000)});
 const j=await r.json().catch(()=>({}));
 if(!r.ok){const er=j.error||{};const e=new Error(er.message||('HTTP '+r.status));e.code=(er.errors&&er.errors[0]&&er.errors[0].reason)||'api';throw e}
 return j};

const DC={1:2,3:3,7:3,30:4};
const SEED=['podcast indonesia','motivasi','bisnis','komedi'];
/*ww*/const spb=(d,v)=>Buffer.from([...(v?[8,3]:[]),0x12,6,8,d,0x10,1,0x18,2]).toString('base64');
const SEEDW=['podcast','motivation','business','comedy'];
let act=0;const wq=[];
const slot=()=>new Promise(ok=>{const go=()=>{act++;ok(()=>{act--;wq.length&&wq.shift()()})};act<2?go():wq.push(go)});
const dlp=async(q,d,v,rg)=>{
 const rel=await slot();
 try{
  const url='https://www.youtube.com/results?'+new URLSearchParams({search_query:q,sp:spb(d,v),...(rg&&rg!=='WW'?{hl:rg==='ID'?'id':'en',gl:rg}:{})});
  const o=await new Promise((ok,no)=>execFile('yt-dlp',[...ytDlCk(),'--flat-playlist','-J','--playlist-end','30','--no-warnings','--extractor-args','youtube:lang='+(rg==='ID'?'id':'en'),...(rg&&rg!=='WW'?['--geo-bypass-country',rg]:[]),'--',url],{maxBuffer:1<<26,timeout:60000},(e,so,se)=>e?no(new Error(String(se||e.message).slice(-300))):ok(so)));
  return (JSON.parse(o).entries||[]).filter(Boolean)
 }finally{rel()}};
const det=async id=>{
 const rel=await slot();
 try{
  const o=await new Promise((ok,no)=>execFile('yt-dlp',[...ytDlCk(),'-J','--no-playlist','--skip-download','--no-warnings',...(process.env.YTDLP_JS?['--js-runtimes','node']:[]),'--','https://www.youtube.com/watch?v='+id],{maxBuffer:1<<26,timeout:60000},(e,so,se)=>e?no(new Error(String(se||e.message).slice(-300))):ok(so)));
  return JSON.parse(o)
 }finally{rel()}};
/*rel*/const STOP=new Set(['terbaru','video','full','live','yang','dan','di','ke','dari','the','and','of','new','update','2024','2025','2026','dengan','untuk','episode','part']);
const IDW=new Set(['yang','dan','di','ke','ini','itu','aku','kamu','gue','lo','dengan','untuk','bisa','apa','kenapa','cara','sama','tidak','nggak','gak','ada','jadi','dari','kita','mereka','banget','lagi','udah','sudah','akan','harus','orang','hari','bikin','bareng','kapan','siapa','gimana','sampai','saja','aja','lebih','kalau','karena','tapi','atau','indonesia','jangan','pernah','punya','buat','podcast','motivasi','bisnis','komedi']);
const toks=x=>[...new Set(String(x||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').split(' ').filter(w=>w.length>=3&&!STOP.has(w)))];
const nonLatin=x=>/[\u0400-\u04FF\u0590-\u06FF\u0900-\u0DFF\u0E00-\u0E7F\u1000-\u109F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(x);
const relOK=(v,kw,rg)=>{const ti=String(v.title||''),tx=(ti+' '+(v.channel||v.uploader||'')).toLowerCase();
 if(rg==='ID'&&nonLatin(ti))return false;
 if(kw){const q=toks(kw);if(q.length){const m=q.filter(w=>tx.includes(w)).length,need=q.length<=2?q.length:Math.ceil(q.length*.6);if(m<need)return false}}
 else if(rg==='ID'){if(!toks(ti).some(w=>IDW.has(w)))return false}
 return true};
const FB={2:12,3:84,4:360};
const dlpList=async(kw,days,rg)=>{
 const d=DC[days]||3,qs=kw?[kw]:(rg==='ID'?SEED:SEEDW),now=Date.now();
 const rs=await Promise.all(qs.map(q=>dlp(q,d,!kw,rg).catch(e=>{console.log('[trend-ytdlp]',q,String(e.message).slice(0,200));return null})));
 if(rs.every(x=>x===null)){const e=new Error('fail');e.code='fail';throw e}
 const dbg={raw:0,nov:0,short:0,det:0};
 let all=[];const seen=new Set();
 rs.forEach(arr=>(arr||[]).forEach(v=>{if(!v||!v.id||seen.has(v.id))return;seen.add(v.id);all.push(v)}));
 dbg.raw=all.length;if(kw||rg==='ID'){const f=all.filter(v=>relOK(v,kw,rg));if(kw||f.length>=3)all=f}
 const miss=all.filter(v=>!(+v.view_count)).slice(0,8);
 if(miss.length&&miss.length>=all.length/2){
  const full=await Promise.all(miss.map(v=>det(v.id).catch(e=>{console.log('[trend-det]',v.id,String(e.message).slice(0,160));return null})));
  full.forEach((f,i)=>{if(f&&f.view_count){Object.assign(miss[i],{view_count:f.view_count,duration:f.duration||miss[i].duration,timestamp:f.timestamp||f.release_timestamp,upload_date:f.upload_date,channel:f.channel||miss[i].channel,channel_id:f.channel_id||miss[i].channel_id,channel_url:f.channel_url||miss[i].channel_url,title:f.title||miss[i].title,live_status:f.live_status,subs:f.channel_follower_count||0});dbg.det++}})}
 const by={};
 all.forEach(v=>{
  const views=+v.view_count||0;if(!views){dbg.nov++;return}
  const du=+v.duration||1200;if(du<480||v.live_status==='is_live'){dbg.short++;return}
  let ts=+v.timestamp||+v.release_timestamp||0;if(!ts&&v.upload_date&&/^\d{8}$/.test(v.upload_date))ts=Date.parse(v.upload_date.replace(/(\d{4})(\d{2})(\d{2})/,'$1-$2-$3'))/1e3;
  const ap=ts?0:1,ageH=Math.max(2,ts?(now-ts*1e3)/36e5:FB[d]),vph=Math.round(views/ageH),sb=+v.subs||0;
  const ck=v.channel_id||v.channel||v.uploader||'?',nm=v.channel||v.uploader||'?';
  const o={id:v.id,t:v.title||'',views,vph,ageH:Math.round(ageH),ap,d:du,th:'https://i.ytimg.com/vi/'+v.id+'/mqdefault.jpg',ratio:sb?+(views/sb).toFixed(1):0};
  const e=by[ck]||(by[ck]={ch:{id:v.channel_id||'',t:nm,subs:sb,url:v.channel_url||''},v:o,n:0});
  e.n++;if(vph>e.v.vph)e.v=o});
 console.log('[trend]',kw||'(trending)','d='+d,JSON.stringify(dbg));
 return {list:Object.values(by).sort((a,b)=>b.v.vph-a.v.vph).slice(0,20),dbg}};
const rate=ip=>{const n=Date.now(),a=(hits.get(ip)||[]).filter(t=>n-t<6e4);a.push(n);hits.set(ip,a);return a.length<=12};
module.exports=app=>{
 app.get('/api/trend',async(q,r)=>{
  r.setHeader('Cache-Control','no-store');
  const ip=String(q.headers['cf-connecting-ip']||q.ip||'x');
  if(!rate(ip))return r.status(429).json({error:'Terlalu sering, tunggu sebentar'});
  const region=/^[A-Za-z]{2}$/.test(q.query.region||'')?String(q.query.region).toUpperCase():'ID';
  const kw=String(q.query.q||'').trim().slice(0,60);
  const days=[1,3,7,30].includes(+q.query.days)?+q.query.days:7;
  const ck=[KEY()?'a':'d',region,kw.toLowerCase(),days].join('|'),c=cache.get(ck);
  if(c&&Date.now()-c.t<(kw||!KEY()?18e5:6e5))return r.json(c.d);
  try{
   if(!KEY()){const x=await dlpList(kw,days,region);const d={ok:1,region,q:kw,days,list:x.list,dbg:x.dbg};if(x.list.length)cache.set(ck,{t:Date.now(),d});if(cache.size>200)cache.delete(cache.keys().next().value);return r.json(d)}
   let items;
   if(kw){
    const s=await gj('search',{part:'id',type:'video',order:'relevance',maxResults:50,regionCode:region==='WW'?'':region,relevanceLanguage:region==='ID'?'id':'',publishedAfter:new Date(Date.now()-days*864e5).toISOString(),q:kw},100);
    const ids=(s.items||[]).map(i=>i.id&&i.id.videoId).filter(Boolean);
    items=ids.length?(await gj('videos',{part:'snippet,contentDetails,statistics',id:ids.join(','),maxResults:50},1)).items||[]:[];
   }else{
    items=(await gj('videos',{part:'snippet,contentDetails,statistics',chart:'mostPopular',regionCode:region==='WW'?'US':region,maxResults:50},1)).items||[];
   }
   const now=Date.now();
   const vids=items.filter(v=>v.snippet&&v.contentDetails&&v.statistics&&v.statistics.viewCount&&v.snippet.liveBroadcastContent==='none'&&dur(v.contentDetails.duration)>=480);
   const cids=[...new Set(vids.map(v=>v.snippet.channelId))].slice(0,50);
   const subs={};
   if(cids.length)((await gj('channels',{part:'statistics',id:cids.join(','),maxResults:50},1)).items||[]).forEach(x=>{subs[x.id]=x.statistics&&!x.statistics.hiddenSubscriberCount?+x.statistics.subscriberCount||0:0});
   const by={};
   vids.forEach(v=>{
    const views=+v.statistics.viewCount,ageH=Math.max(2,(now-Date.parse(v.snippet.publishedAt))/36e5),vph=Math.round(views/ageH),sc=subs[v.snippet.channelId]||0;
    const o={id:v.id,t:v.snippet.title,views,vph,ageH:Math.round(ageH),d:dur(v.contentDetails.duration),th:(v.snippet.thumbnails.medium||v.snippet.thumbnails.default||{}).url||'',ratio:sc?+(views/sc).toFixed(1):0};
    const k=v.snippet.channelId,e=by[k]||(by[k]={ch:{id:k,t:v.snippet.channelTitle,subs:sc},v:o,n:0});
    e.n++;if(vph>e.v.vph)e.v=o});
   const list=Object.values(by).sort((a,b)=>b.v.vph-a.v.vph).slice(0,20);
   const d={ok:1,region,q:kw,days,list};
   cache.set(ck,{t:Date.now(),d});if(cache.size>200)cache.delete(cache.keys().next().value);
   r.json(d);
  }catch(e){
   if(e.code==='quota'||e.code==='quotaExceeded'||e.code==='dailyLimitExceeded')return r.json({error:'quota'});
   if(e.code==='keyInvalid'||e.code==='API_KEY_INVALID'||/API key/i.test(e.message))return r.json({error:'badkey'});
   console.log('[trend]',e.code,e.message);r.json({error:'fail'})}
 })};
