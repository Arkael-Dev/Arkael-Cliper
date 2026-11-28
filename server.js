const express=require('express'),{execFile}=require('child_process'),fs=require('fs'),path=require('path');
const app=express(),OUT=path.join(__dirname,'out'),jobs={};
fs.mkdirSync(OUT,{recursive:true});
app.use(express.json({limit:'1mb'}));/*jobify*/const _post=app.post.bind(app);app.post=(p,h)=>{if(p!=='/api/analyze'&&p!=='/api/frame')return _post(p,h);return _post(p,(q,r)=>{const j=id();jobs[j]={status:'run'};r.json({id:j});const f={c:200,status(c){this.c=c;return this},json(o){jobs[j]=this.c>=400?{status:'error',error:o.error}:{status:'done',result:o}}};h(q,f)})};app.use(express.static('public'));app.use('/out',express.static(OUT));
const sh=(c,a)=>new Promise((ok,no)=>execFile(c,c==='yt-dlp'&&process.env.YTDLP_JS?['--js-runtimes','node',...a]:a,{maxBuffer:1<<28,timeout:600000},(e,o,s)=>e?no(new Error((s||e.message).slice(-400))):ok(o)));
const okUrl=u=>{try{const x=new URL(u);return /^https?:$/.test(x.protocol)&&/(^|\.)(youtube\.com|youtu\.be|twitch\.tv|drive\.google\.com)$/.test(x.hostname)}catch(e){return false}},id=()=>Math.random().toString(36).slice(2,9);
const mm=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const n=(x,d)=>{x=+x;return isFinite(x)?Math.min(1,Math.max(0,x)):d};
const R=r=>({x:n(r.x,0),y:n(r.y,0),w:Math.max(.02,n(r.w,1)),h:Math.max(.02,n(r.h,1))});
setInterval(()=>{for(const f of fs.readdirSync(OUT)){const p=path.join(OUT,f);if(Date.now()-fs.statSync(p).mtimeMs>3600e3)fs.unlinkSync(p)}},600e3);
app.get('/api/health',(q,r)=>r.json({ok:true}));
async function customUrl(base){let x;try{x=new URL(String(base||'').trim().replace(/\/+$/,'').replace(/\/chat\/completions$/,'')+'/chat/completions')}catch(e){throw new Error('Base URL tidak valid')}
 if(x.protocol!=='https:'||x.port)throw new Error('Base URL harus https tanpa port khusus');
 const ips=await require('dns').promises.lookup(x.hostname,{all:true});
 if(ips.some(({address:a})=>!/^(\d+\.){3}\d+$/.test(a)?!/^[23]/.test(a):/^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|2[345]\d)\./.test(a)))throw new Error('Base URL mengarah ke jaringan internal, ditolak');
 return x.href}
async function ai(p,key,model,prompt,base){
 let u,h={'Content-Type':'application/json'},b,pick;
 if(p==='gemini'){u=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;h['x-goog-api-key']=key;b={contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json'}};pick=j=>j.candidates[0].content.parts.filter(p=>!p.thought).map(p=>p.text||'').join('')}
 else if(p==='anthropic'){u='https://api.anthropic.com/v1/messages';h['x-api-key']=key;h['anthropic-version']='2023-06-01';b={model,max_tokens:8000,messages:[{role:'user',content:prompt}]};pick=j=>j.content.filter(p=>p.type==='text').map(p=>p.text).join('')}
 else{u=p==='openai'?'https://api.openai.com/v1/chat/completions':p==='deepseek'?'https://api.deepseek.com/chat/completions':p==='custom'?await customUrl(base):'https://openrouter.ai/api/v1/chat/completions';h.Authorization='Bearer '+key;b={model,messages:[{role:'user',content:prompt}]};pick=j=>j.choices[0].message.content}
 const r=await fetch(u,{method:'POST',redirect:'error',headers:h,body:JSON.stringify(b)}),j=await r.json();
 if(!r.ok)throw new Error(JSON.stringify(j.error||j).slice(0,300));return pick(j)}
function vtt(t){const o=[];let last='';for(const blk of t.split(/\n\n+/)){const m=blk.match(/(\d+):(\d+):(\d+)\.\d+ -->/);if(!m)continue;const s=(+m[1])*3600+(+m[2])*60+(+m[3]);const tx=blk.split('\n').filter(l=>!l.includes('-->')).join(' ').replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();if(tx&&tx!==last){o.push(`[${mm(s)}] ${tx}`);last=tx}}return o.join('\n')}
app.post('/api/analyze',async(q,r)=>{try{
 const{url,provider,key,model,dur,query,lang}=q.body;
 if(!okUrl(url))throw new Error('URL tidak valid');if(!key)throw new Error('API key kosong');
 const info=JSON.parse(await sh('yt-dlp',['-J','--no-playlist','--',url]));
 const f='s_'+id();
 try{await sh('yt-dlp',['--skip-download','--write-subs','--write-auto-subs','--sub-langs','id.*,en.*','--sub-format','vtt','--no-playlist','-o',path.join(OUT,f),'--',url])}catch(e){}
 const fs_=fs.readdirSync(OUT).filter(x=>x.startsWith(f)),sf=fs_.find(x=>x.endsWith('.vtt'));
 const tr=sf?vtt(fs.readFileSync(path.join(OUT,sf),'utf8')):'';fs_.forEach(x=>fs.unlinkSync(path.join(OUT,x)));
 const hm=(info.heatmap||[]).slice().sort((a,b)=>b.value-a.value).slice(0,8).map(x=>`${mm(x.start_time)}-${mm(x.end_time)}`).join(', ');
 const d=dur==='auto'?'15-60 detik':dur+' detik';
 const{plat,mode}=q.body,long=plat==='long',vd=info.duration||0;
 const jumlah=long?'maksimal 5 klip PANJANG yang utuh alurnya':'minimal 10 klip terbaik, tersebar di seluruh video';
 const aturan=`\n\nPlatform: ${({tiktok:'TikTok (hook kuat di 3 detik pertama)',reels:'Instagram Reels',shorts:'YouTube Shorts',long:'video YouTube durasi panjang'})[plat]||'video pendek'}. Jenis konten: ${mode==='nocam'?'bukan gaming (bisa olahraga, podcast, vlog, berita, dll); kenali jenisnya dari judul dan transkrip':'gaming dengan webcam'}. Waktu transkrip berformat [menit:detik]; start dan end WAJIB dalam total detik. Potong di awal dan akhir kalimat.${long?' Setiap klip WAJIB berdurasi sekitar '+dur+' detik.':''}${query?'\nPERINTAH PENGGUNA (prioritas tertinggi, mengalahkan aturan jumlah, durasi, dan jenis momen di atas): "'+String(query).slice(0,500)+'". Pahami maksudnya, termasuk bahasa santai, singkatan, dan salah ketik. Pilih hanya momen yang benar-benar cocok dan jelaskan kecocokannya di reason. Jika yang cocok lebih sedikit, berikan lebih sedikit; jangan mengarang.':''}`;
 const fix=a=>a.map(k=>{let x=Math.max(0,+k.start||0),y=+k.end||0;const min=long?(+dur||420):+dur>=60?Math.max(65,+dur):0;if(y-x<min){y=x+min;if(vd&&y>vd){y=vd;x=Math.max(0,y-min)}}return{...k,start:x,end:y}}).filter(k=>k.end>k.start);
 const wajib=+dur>=60&&!long?` Setiap klip WAJIB berdurasi minimal ${Math.max(65,+dur)} detik.`:'';
 const prompt=`Kamu editor klip viral TikTok/Shorts. Video: "${info.title}" (durasi ${mm(info.duration||0)}).\nBagian paling sering diputar ulang: ${hm||'tidak ada data'}.\n${query?'Cari momen: '+query+'\n':''}Transkrip:\n${tr.slice(0,200000)||'(tidak ada transkrip)'}\n\nPilih ${jumlah}, tiap klip sekitar ${d}, tanpa tumpang tindih. Info channel: ${info.channel||info.uploader||'-'}. Tag video: ${(info.tags||[]).slice(0,15).join(', ')||'-'}.\nBalas HANYA JSON: {"clips":[{"start":detik,"end":detik,"title":"judul singkat","reason":"alasan singkat","title_en":"short title","reason_en":"short reason","score":1-10}],"hashtags":["#tag1","#tag2"]}. Isi hashtags dengan 12 hashtag yang cocok dengan niche channel dan isi video untuk TikTok/Shorts/Reels, campur yang luas dan spesifik, tanpa spasi. WAJIB: title dan reason SELALU dalam bahasa Indonesia, title_en dan reason_en SELALU dalam bahasa Inggris, apa pun bahasa transkripnya.`;
 const txt=await ai(provider,key,model,prompt+aturan+wajib,q.body.base);
 /*tags*/{const o=JSON.parse(txt.match(/\{[\s\S]*\}/)[0]);r.json({title:info.title,channel:info.channel||info.uploader||'',clips:fix(o.clips||[]),hashtags:o.hashtags||[]})}}catch(e){r.status(500).json({error:e.message})}});
app.post('/api/frame',async(q,r)=>{try{const{url,t}=q.body;if(!okUrl(url))throw new Error('URL tidak valid');
 const nm='f_'+id(),v=path.join(OUT,nm+'.mp4'),s=Math.max(0,Math.floor(+t||0));
 await sh('yt-dlp',['--no-playlist','--download-sections',`*${s}-${s+3}`,'-f','b[height<=720]/bv*[height<=720]+ba/b','--merge-output-format','mp4','-o',v,'--',url]);
 await sh('ffmpeg',['-y','-ss','1','-i',v,'-frames:v','1','-q:v','3',path.join(OUT,nm+'.jpg')]);fs.unlinkSync(v);
 r.json({img:'/out/'+nm+'.jpg'})}catch(e){r.status(500).json({error:e.message})}});
const crop=r=>`crop=iw*${r.w}:ih*${r.h}:iw*${r.x}:ih*${r.y}`;
const fill=(W,H,a=.5)=>`scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}:(iw-ow)*${a}:(ih-oh)/2`;
const whole=(W,H)=>`scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2`;
function graph(c){if(c.out==='wide')return '[0:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1[v]';const g=R(c.game||{}),m=R(c.cam||{}),a=n(c.crop,.5),cam=c.wc==='draw';
 const G=(W,H)=>`${crop(g)},${c.fit==='whole'?whole(W,H):fill(W,H,a)}`,C=(W,H)=>`${crop(m)},${fill(W,H)}`;
 const st={split:.38,half:.5,basecam:.3}[c.layout];
 if(st&&cam){const ch=Math.round(st*1920/2)*2,gh=1920-ch,first=c.layout==='basecam'?false:c.top==='cam';return `[0:v]${C(1080,ch)}[c];[0:v]${G(1080,gh)}[g];${first?'[c][g]':'[g][c]'}vstack[v]`}
 /*circle*/if(c.layout==='circle'&&cam){const D={s:340,m:460,l:580}[c.size]||460,B=D+16,Y=120;
  const mask=(z,l)=>`color=c=black:s=${z}x${z}:r=1:d=1,format=gray,geq=lum='clip((${z/2}-hypot(X-${z/2}+0.5,Y-${z/2}+0.5))*255,0,255)',trim=end_frame=1[${l}]`;
  return [`[0:v]${G(1080,1920)}[g]`,`[0:v]${C(D,D)},format=rgba[c0]`,mask(D,'cm'),mask(B,'rm'),`color=c=white:s=${B}x${B}:r=1:d=1,format=rgba,trim=end_frame=1[w]`,`[w][rm]alphamerge[ring]`,`[c0][cm]alphamerge[c]`,`[g][ring]overlay=(W-w)/2:${Y-8}[gr]`,`[gr][c]overlay=(W-w)/2:${Y}[v]`].join(';')}
 if(c.layout==='blur')return `[0:v]${crop(g)},${fill(1080,1920)},boxblur=30[b];[0:v]${crop(g)},scale=1080:-2[f];[b][f]overlay=0:(H-h)/2[v]`;
 if(c.layout==='small'&&cam)return `[0:v]${G(1080,1920)}[g];[0:v]${C(400,300)}[c];[g][c]overlay=40:60[v]`;
 return `[0:v]${G(1080,1920)}[v]`}
app.post('/api/render_old',(q,r)=>{const{url,start,end,cfg}=q.body;if(!okUrl(url))return r.status(400).json({error:'URL tidak valid'});
 const j=id();jobs[j]={status:'run'};r.json({id:j});
 (async()=>{try{const s=Math.floor(+start),e=Math.ceil(+end),v=path.join(OUT,'v_'+j+'.mp4'),o=path.join(OUT,'clip_'+j+'.mp4');
  await sh('yt-dlp',['--no-playlist','--download-sections',`*${s}-${e}`,'-f','bv*[height<=1080]+ba/b','--merge-output-format','mp4','--force-keyframes-at-cuts','-o',v,'--',url]);
  await sh('ffmpeg',['-y','-i',v,'-filter_complex',graph(cfg),'-map','[v]','-map','0:a?','-c:v','libx264','-preset','veryfast','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',o]);
  fs.unlinkSync(v);jobs[j]={status:'done',file:'/out/clip_'+j+'.mp4'}}catch(x){jobs[j]={status:'error',error:x.message}}})()});
app.get('/api/job/:id',(q,r)=>r.json(jobs[q.params.id]||{status:'error',error:'job tidak ada'}));
/*prog*/const{spawn}=require('child_process');
const mkjob=()=>({status:'run',stage:'',pct:0,log:[],line:'',last:Date.now(),t0:Date.now()});
function jlog(j,t){const J=jobs[j];if(!J)return;t=String(t).replace(/\s+/g,' ').trim().slice(0,150);if(!t)return;J.log.push(t);if(J.log.length>60)J.log.shift();J.last=Date.now()}
const splitL=cb=>{let b='';return d=>{b+=d;const a=b.split(/[\r\n]+/);b=a.pop();a.forEach(cb)}};
function runp(j,cmd,args,onLine){return new Promise((ok,no)=>{
 const A=cmd==='yt-dlp'&&process.env.YTDLP_JS?['--js-runtimes','node',...args]:args;
 let err='',p;try{p=spawn(cmd,A)}catch(x){return no(x)}
 const kill=setTimeout(()=>{jlog(j,'Batas waktu 60 menit, proses dihentikan');p.kill('SIGKILL')},3600000);
 p.stdout.on('data',splitL(l=>onLine(l,0)));
 p.stderr.on('data',splitL(l=>{if(!/^\s*(frame|size)=|\d+(\.\d+)?%/.test(l))err=(err+'\n'+l).slice(-500);onLine(l,1)}));
 p.on('error',x=>{clearTimeout(kill);no(x)});
 p.on('close',c=>{clearTimeout(kill);c===0?ok():no(new Error((err||('exit '+c)).trim().slice(-300)))})})}
const dlh=(j,lo,hi,T)=>l=>{const J=jobs[j];if(!J)return;let f=null,m;
 if(m=l.match(/(\d+(?:\.\d+)?)%/))f=+m[1]/100;
 else if(m=l.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/))f=((+m[1])*3600+(+m[2])*60+(+m[3]))/T;
 if(f!==null){J.pct=Math.max(J.pct,Math.round(lo+(hi-lo)*Math.min(1,f)));J.line=l.trim().replace(/\s+/g,' ').slice(0,120);J.last=Date.now()}else jlog(j,l)};
app.post('/api/render',(q,r)=>{const{url,start,end,cfg}=q.body;if(!okUrl(url))return r.status(400).json({error:'URL tidak valid'});
 const j=id();jobs[j]=mkjob();r.json({id:j});
 (async()=>{const J=jobs[j],v=path.join(OUT,'v_'+j+'.mp4'),o=path.join(OUT,'clip_'+j+'.mp4');try{
  const s=Math.floor(+start),e=Math.max(s+2,Math.ceil(+end)),T=e-s;
  J.stage='download';jlog(j,'Mengunduh bagian video '+mm(s)+' - '+mm(e)+' ...');
  await runp(j,'yt-dlp',['--no-playlist','--newline','--download-sections',`*${s}-${e}`,'-f','bv*[height<=1080]+ba/b','--merge-output-format','mp4','--force-keyframes-at-cuts','-o',v,'--',url],dlh(j,0,45,T));
  J.stage='render';J.pct=Math.max(J.pct,45);J.line='';jlog(j,'Unduh selesai. Merender ke 9:16 (layout: '+((cfg||{}).layout||'-')+') ...');
  await runp(j,'ffmpeg',['-y','-nostats','-progress','pipe:1','-i',v,'-filter_complex',graph(cfg||{}),'-map','[v]','-map','0:a?','-c:v','libx264','-preset','veryfast','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',o],(l,isErr)=>{
   if(isErr)return;let m;
   if(m=l.match(/^out_time_(?:us|ms)=(\d+)/)){const sec=+m[1]/1e6;J.pct=Math.max(J.pct,Math.min(99,Math.round(45+55*Math.min(1,sec/T))));J.line='Render '+sec.toFixed(1)+'s / '+T+'s'+(J.speed?' - kecepatan '+J.speed:'');J.last=Date.now()}
   else if(m=l.match(/^speed=\s*(\S+)/)){J.speed=m[1];J.last=Date.now()}});
  try{fs.unlinkSync(v)}catch(x){}
  J.status='done';J.pct=100;J.line='';J.file='/out/clip_'+j+'.mp4';jlog(j,'Selesai. File siap diunduh.')
 }catch(x){try{fs.unlinkSync(v)}catch(y){}J.status='error';J.error=x.message;jlog(j,'GAGAL: '+x.message)}})()});
app.post('/api/preview',(q,r)=>{const{url,start,end}=q.body;if(!okUrl(url))return r.status(400).json({error:'URL tidak valid'});
 const j=id();jobs[j]=mkjob();r.json({id:j});
 (async()=>{const J=jobs[j],v=path.join(OUT,'p_'+j+'.mp4');try{
  const s=Math.max(0,Math.floor(+start)),e=Math.max(s+3,Math.ceil(+end)),T=e-s;J.ps=s;
  J.stage='preview';jlog(j,'Mengambil pratinjau '+mm(s)+' - '+mm(e)+' (kualitas rendah) ...');
  await runp(j,'yt-dlp',['--no-playlist','--newline','--download-sections',`*${s}-${e}`,'-f','b[height<=480]/bv*[height<=480]+ba/b','--merge-output-format','mp4','--force-keyframes-at-cuts','-o',v,'--',url],dlh(j,0,99,T));
  J.status='done';J.pct=100;J.file='/out/p_'+j+'.mp4';jlog(j,'Pratinjau siap.')
 }catch(x){J.status='error';J.error=x.message;jlog(j,'GAGAL: '+x.message)}})()});
app.get('/api/jobx/:id',(q,r)=>{const J=jobs[q.params.id];if(!J)return r.json({status:'error',error:'job tidak ada'});
 r.json({status:J.status,stage:J.stage,pct:J.pct,line:J.line,log:(J.log||[]).slice(-14),idle:Math.round((Date.now()-J.last)/1000),el:Math.round((Date.now()-J.t0)/1000),file:J.file,error:J.error,ps:J.ps})});
/*vps*/const VPSF=path.join(__dirname,'vps.json');
const vload=()=>{try{return JSON.parse(fs.readFileSync(VPSF,'utf8'))}catch(x){return[]}};
const vsave=a=>{fs.writeFileSync(VPSF,JSON.stringify(a,null,1));try{fs.chmodSync(VPSF,0o600)}catch(x){}};
const vs=(v,n)=>String(v==null?'':v).trim().slice(0,n);
app.get('/api/vps',(q,r)=>r.json(vload().map(v=>{const o={...v,hasPass:!!v.pass};delete o.pass;return o})));
app.get('/api/vps/:id/pass',(q,r)=>{const v=vload().find(x=>x.k===q.params.id);r.json({pass:v?v.pass:''})});
app.post('/api/vps',(q,r)=>{const b=q.body||{},a=vload(),i=a.findIndex(x=>x.k===String(b.k)),old=i>=0?a[i]:{};
 const v={k:String(old.k||id()),vid:vs(b.vid,40),prov:vs(b.prov,60),ip:vs(b.ip,80),port:vs(b.port,6),user:vs(b.user,60),pass:vs(b.pass,120)||old.pass||'',exp:vs(b.exp,20),note:vs(b.note,120)};
 if(!v.ip)return r.status(400).json({error:'IP wajib diisi'});
 if(i>=0)a[i]=v;else a.push(v);vsave(a);r.json({ok:1,k:v.k})});
app.post('/api/vps/del',(q,r)=>{const k=String((q.body||{}).k);vsave(vload().filter(x=>x.k!==k));r.json({ok:1})});
app.listen(3000,'127.0.0.1',()=>console.log('Web jalan di port 3000'));
