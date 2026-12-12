/* Fase 1 auto-clipper (5 Des 2026) — RINGAN, VPS murah, tanpa GPU.
   Bahan: subtitle ber-timestamp dari yt-dlp (pola --use-dlp-subs: pakai
   subtitle YouTube bila ada, jangan transkrip ulang) + Gemini gratis yang
   sudah ada di server (aiMod.complete, sama seperti terjemahan caption)
   + ffmpeg yang sudah ada.
   SENGAJA TIDAK ADA: Whisper lokal, face tracking/MediaPipe/YOLO, Docker,
   sidecar Python, B-roll, BGM, API berbayar baru.
   Modul ini self-contained: semua fungsi murni bisa diuji tanpa server. */
const fs=require('fs'),path=require('path');
const mm=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const tsec=x=>{const m=String(x).match(/(?:(\d+):)?(\d+):(\d+)[.,](\d+)/);return m?(+(m[1]||0))*3600+(+m[2])*60+(+m[3])+(+('0.'+m[4])):0};
const clampN=(x,a,b)=>Math.min(b,Math.max(a,x));

/*--- VTT -> kata ber-timestamp (port dari vttWords di server.js, diperbaiki:
      server.js melewatkan cue TANPA timestamp kata bila ada cue lain yang
      punya (flag timed global); di sini fallback per-cue supaya tidak ada
      kata yang hilang dari transkrip. ---*/
function parseVttWords(txt){
  const cues=[],out=[];
  for(const blk of String(txt||'').replace(/\r/g,'').split(/\n\n+/)){
    const L=blk.split('\n'),i=L.findIndex(l=>l.includes('-->'));if(i<0)continue;
    const m=L[i].match(/([\d:.]+)\s*-->\s*([\d:.]+)/);if(m)cues.push({a:tsec(m[1]),b:tsec(m[2]),L:L.slice(i+1)});
  }
  let lastTx='';
  for(const c of cues){
    const timedLines=c.L.filter(l=>/<\d+:\d+:\d+\.\d+>/.test(l));
    if(timedLines.length){
      for(const l of timedLines){
        const p=l.split(/<(\d+:\d+:\d+\.\d+)>/),seg=[{t:c.a,x:p[0]}];
        for(let k=1;k<p.length;k+=2)seg.push({t:tsec(p[k]),x:p[k+1]||''});
        seg.forEach((g,k)=>{const end=k+1<seg.length?seg[k+1].t:c.b,ws=g.x.replace(/<[^>]+>/g,'').trim().split(/\s+/).filter(Boolean);
          ws.forEach((w,q)=>{const d=(end-g.t)/ws.length;out.push({t0:g.t+q*d,t1:g.t+(q+1)*d,w})})});
      }
    }else{ /* cue tanpa timestamp kata: bagi rata ke seluruh kata */
      const tx=c.L.join(' ').replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();
      if(!tx||tx===lastTx)continue;lastTx=tx;
      const ws=tx.split(' '),d=(c.b-c.a)/ws.length;
      ws.forEach((w,q)=>out.push({t0:c.a+q*d,t1:c.a+(q+1)*d,w}));
    }
  }
  out.sort((a,b)=>a.t0-b.t0);
  const r=[];
  for(let w of out){const p=r[r.length-1];
    const m=p&&String(w.w).match(/^([?!.,;:…]+)(.*)$/);
    if(m){p.w+=m[1];p.t1=Math.max(p.t1,w.t0);if(!m[2])continue;w={...w,w:m[2]}}
    if(p&&p.w===w.w&&Math.abs(p.t0-w.t0)<.06)continue;
    if(p&&p.t1>w.t0)p.t1=Math.max(p.t0+.05,w.t0);
    r.push({...w})}
  return r;
}

/*--- kata -> kalimat (batas kalimat = akhir kata ber-tanda . ! ? …) ---*/
function sentencesFromWords(words){
  const out=[];let cur=[];
  const flush=()=>{if(cur.length){out.push({start:cur[0].t0,end:cur[cur.length-1].t1,text:cur.map(x=>x.w).join(' ')});cur=[]}};
  for(const w of words||[]){cur.push(w);if(/[.!?…]["')\]]*$/.test(w.w))flush()}
  flush();return out;
}

/*--- potong klip SELALU di batas kalimat (aturan VidClean) ---*/
function snapClip(start,end,sentences,opts){
  opts=opts||{};const minDur=opts.minDur||15,maxDur=opts.maxDur||90,videoDur=opts.videoDur||0;
  start=+start||0;end=+end||0;if(end<=start)end=start+minDur;
  if(!sentences||!sentences.length)return{start:Math.round(start*100)/100,end:Math.round(end*100)/100};
  /* awal: kalimat pertama yang masih berjalan/berikutnya setelah start */
  let si=sentences.findIndex(s=>s.end>start);if(si<0)si=sentences.length-1;
  /* akhir: kalimat terakhir yang sudah mulai sebelum end */
  let ei=sentences.length-1;for(let i=0;i<sentences.length;i++)if(sentences[i].start<end)ei=i;
  if(ei<=si){const mid=(start+end)/2;let bi=0,bd=1e9;
    sentences.forEach((s,i)=>{const d=Math.abs((s.start+s.end)/2-mid);if(d<bd){bd=d;bi=i}});
    si=ei=bi}
  let s0=sentences[si].start,e0=sentences[ei].end;
  /* terlalu panjang: pangkas dari akhir, kalimat demi kalimat */
  while(e0-s0>maxDur&&ei>si){e0=sentences[ei-1].end;ei--}
  if(e0-s0>maxDur)e0=s0+maxDur; /* darurat: tidak ada kalimat yang cukup pendek */
  /* terlalu pendek: tambah kalimat ke depan, kalau habis tambah ke belakang */
  while(e0-s0<minDur&&ei+1<sentences.length){ei++;e0=sentences[ei].end}
  while(e0-s0<minDur&&si>0){si--;s0=sentences[si].start}
  if(videoDur>0){s0=clampN(s0,0,videoDur);e0=clampN(e0,s0+1,videoDur)}
  return{start:Math.round(s0*100)/100,end:Math.round(e0*100)/100};
}

/*--- transkrip untuk prompt: "[mm:ss] kalimat" per baris ---*/
function transcriptLines(words,maxChars){
  maxChars=maxChars||120000;
  const lines=sentencesFromWords(words).map(s=>'['+mm(s.start)+'] '+s.text);
  let out=lines.join('\n');
  if(out.length<=maxChars)return out;
  /* video panjang: sampel MERATA di sepanjang transkrip, bukan hanya awal —
     momen di akhir video tetap bisa jadi kandidat (dulu: potong diam-diam
     di 120 ribu karakter, video >~2 jam hanya dinilai dari ~60% awal).
     Faktor 0,95 = margin aman supaya hasil sampel tetap di bawah batas. */
  const keep=Math.max(1,Math.floor(lines.length*maxChars*0.95/out.length));
  const step=lines.length/keep,picked=[];
  for(let i=0;i<keep;i++)picked.push(lines[Math.floor(i*step)]);
  if(keep>1&&picked[picked.length-1]!==lines[lines.length-1])picked[picked.length-1]=lines[lines.length-1];
  out=picked.join('\n');
  if(out.length>maxChars){out=out.slice(0,maxChars);const i=out.lastIndexOf('\n');out=out.slice(0,i>0?i:maxChars)}
  return out;
}

/*--- prompt penilaian momen untuk Gemini ---*/
function buildPrompt(o){
  return 'Kamu editor klip viral TikTok/Shorts/Reels. Video: "'+String(o.title||'').slice(0,200)+'" (durasi '+mm(o.duration||0)+').\n'
  +'Transkrip (format [menit:detik] kalimat):\n'+o.transcript+'\n\n'
  +'Pilih '+o.count+' momen terbaik untuk klip vertikal. Setiap momen:\n'
  +'- durasi '+o.minDur+'-'+o.maxDur+' detik\n'
  +'- WAJIB mulai tepat di awal kalimat dan berakhir tepat di akhir kalimat. Jangan pernah memotong pembicara di tengah kalimat atau tengah cerita.\n'
  +'- 3 detik pertama WAJIB punya hook kuat (pertanyaan, pernyataan mengejutkan, emosi, angka, atau pengakuan).\n'
  +'- satu topik utuh yang bisa dipahami tanpa menonton video lengkapnya.\n'
  +'- beri skor 0-100: hook 40%, kalimat lengkap dan cerita utuh 30%, emosi/nilai/kejutan 30%.\n'
  +(o.topic?'- FOKUS: utamakan momen tentang "'+String(o.topic).slice(0,200)+'". Kalau tidak ada yang benar-benar cocok, beri momen terbaik apa pun dan jelaskan di reason.\n':'')
  +'Balas HANYA JSON: {"candidates":[{"start":detik,"end":detik,"score":0-100,"reason":"alasan singkat","title":"judul singkat","title_en":"short title","reason_en":"short reason"}],"hashtags":["#tag1","#tag2"]}. '
  +'Isi hashtags dengan 5 hashtag yang cocok dengan niche channel dan isi video untuk TikTok/Shorts/Reels, campur yang luas dan spesifik, tanpa spasi. '
  +'WAJIB: title dan reason SELALU dalam Bahasa Indonesia, title_en dan reason_en SELALU dalam Bahasa Inggris, apa pun bahasa transkripnya.';
}

/*--- ambil objek JSON dari jawaban Gemini: JSON murni dulu, lalu objek
      berimbang pertama yang valid. Regex greedy lama (/\{[\s\S]*\}/) gagal
      total bila Gemini menambah teks berkURUNG kurawal setelah JSON. ---*/
function stripFences(t){
  t=String(t||'').trim();
  const m=t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m?m[1].trim():t;
}
function extractJsonObject(t){
  t=stripFences(t);
  try{return JSON.parse(t)}catch(e){}
  let i=0;
  while(i<t.length){
    const s=t.indexOf('{',i);if(s<0)break;
    let depth=0,inStr=false,esc=false,done=-1;
    for(let j=s;j<t.length;j++){
      const ch=t[j];
      if(inStr){if(esc)esc=false;else if(ch==='\\')esc=true;else if(ch==='"')inStr=false}
      else if(ch==='"')inStr=true;
      else if(ch==='{')depth++;
      else if(ch==='}'){depth--;if(depth===0){done=j;break}}
    }
    if(done>0){try{return JSON.parse(t.slice(s,done+1))}catch(e){}}
    i=s+1;
  }
  return null;
}

/*--- hashtag dari jawaban AI (Fase 2, pola web /api/candidates): normalisasi
      -> array bersih, awalan #, tanpa spasi, dedupe, maks 8. ---*/
function normalizeTags(a){
  const out=[],seen=new Set();
  for(const x of Array.isArray(a)?a:[]){
    let t=String(x||'').trim().replace(/\s+/g,'');
    if(!t)continue;
    if(!t.startsWith('#'))t='#'+t;
    if(t.length<2||t.length>60)continue;
    const k=t.toLowerCase();
    if(seen.has(k))continue;seen.add(k);out.push(t);
    if(out.length>=8)break;
  }
  return out;
}
function extractHashtags(text){
  const o=extractJsonObject(text);
  if(!o||typeof o!=='object')return[];
  return normalizeTags(o.hashtags);
}
/*--- cuplikan kata yang diucapkan pada rentang [start,end] (Fase 2, tanpa
      AI tambahan): kalimat yang tumpang tindih dengan rentang, digabung
      lalu dipotong di batas kata. ---*/
function captionExcerpt(sentences,start,end,maxLen){
  maxLen=maxLen||120;
  const parts=[];
  for(const s of sentences||[]){
    if(s&&s.end>start&&s.start<end&&String(s.text||'').trim())parts.push(String(s.text).trim());
  }
  let t=parts.join(' ').replace(/\s+/g,' ').trim();
  if(t.length>maxLen){t=t.slice(0,maxLen);const i=t.lastIndexOf(' ');t=(i>40?t.slice(0,i):t).trim()}
  return t;
}

/*--- validasi + snap hasil Gemini; buang yang tumpang tindih ---*/
function parseCandidates(text,sentences,videoDur,opts){
  opts=opts||{};const count=opts.count||8,minDur=opts.minDur||15,maxDur=opts.maxDur||90;
  const o=extractJsonObject(text);
  if(!o||typeof o!=='object')return[];
  const arr=Array.isArray(o.candidates)?o.candidates:Array.isArray(o.clips)?o.clips:[];
  const out=[];
  for(const c of arr){
    if(!c||typeof c!=='object')continue;
    let s=+c.start,e=+c.end;if(!isFinite(s)||!isFinite(e)||e<=s)continue;
    if(videoDur>0){s=clampN(s,0,videoDur);e=clampN(e,0,videoDur);if(e<=s)continue}
    const sn=snapClip(s,e,sentences,{minDur,maxDur,videoDur});
    if(sn.end-sn.start<Math.min(minDur,10))continue;
    const sc=clampN(Math.round(+c.score||50),1,100);
    out.push({start:sn.start,end:sn.end,score:sc,
      reason:String(c.reason||'').trim().slice(0,200),
      title:String(c.title||'').trim().slice(0,120),
      title_en:String(c.title_en||'').trim().slice(0,120),
      reason_en:String(c.reason_en||'').trim().slice(0,200)});
  }
  /* urutkan skor tertinggi dulu; buang yang tumpang tindih >50% dengan yang sudah dipilih */
  out.sort((a,b)=>b.score-a.score);
  const kept=[];
  for(const c of out){
    const ov=kept.some(k=>{const o=Math.max(0,Math.min(c.end,k.end)-Math.max(c.start,k.start));return o>0.5*Math.min(c.end-c.start,k.end-k.start)});
    if(!ov)kept.push(c);
    if(kept.length>=count)break;
  }
  kept.forEach((c,i)=>{if(!c.title)c.title='Momen '+(i+1);if(!c.title_en)c.title_en=c.title});
  return kept;
}

/*--- silencedetect: "silence_start: 12.3" / "silence_end: 14.5 | silence_duration: 2.2" ---*/
function parseSilence(stderrText){
  const out=[];let cur=null;
  for(const l of String(stderrText||'').split('\n')){
    let m=l.match(/silence_start:\s*([\d.]+)/);if(m){cur={start:+m[1]};continue}
    m=l.match(/silence_end:\s*([\d.]+)\s*\|\s*silence_duration:\s*([\d.]+)/);
    if(m&&cur){cur.end=+m[1];cur.dur=+m[2];out.push(cur);cur=null}
  }
  return out;
}
/* jeda -> segmen yang dipertahankan (sisakan 0,12 dtk napas di tiap sisi) */
function keepSegments(silences,duration){
  const pad=0.12,segs=[];let cur=0;
  for(const s of silences){
    const a=Math.min(duration,Math.max(0,s.start+pad)),b=Math.max(0,s.end-pad);
    if(a>cur)segs.push({start:cur,end:a});
    cur=Math.max(cur,b);
  }
  if(cur<duration)segs.push({start:cur,end:duration});
  /* gabung segmen yang jaraknya <0,3 dtk; buang yang <0,2 dtk */
  const merged=[];
  for(const s of segs){const p=merged[merged.length-1];
    if(p&&s.start-p.end<0.3)p.end=s.end;else merged.push({...s})}
  return merged.filter(s=>s.end-s.start>=0.2);
}
function silenceFilter(segments){
  const parts=[],maps=[];
  segments.forEach((s,i)=>{
    parts.push(`[0:v]trim=start=${s.start.toFixed(2)}:end=${s.end.toFixed(2)},setpts=PTS-STARTPTS[v${i}]`);
    parts.push(`[0:a]atrim=start=${s.start.toFixed(2)}:end=${s.end.toFixed(2)},asetpts=PTS-STARTPTS[a${i}]`);
    maps.push(`[v${i}][a${i}]`);
  });
  parts.push(maps.join('')+`concat=n=${segments.length}:v=1:a=1[v][a]`);
  return parts.join(';');
}

/*--- peringkat file subtitle yt-dlp: id manual dulu, lalu id, en manual,
      en, lalu bahasa lain (lebih baik ada subtitle daripada tidak ada),
      terakhir yang tidak dikenali. Kenali kode regional (en-US, id-ID,
      pt-BR, ...) — dulu hanya .id/.en persis yang dikenali. Prioritas
      -orig vs auto TIDAK diubah (belum terverifikasi terhadap yt-dlp). ---*/
function subRank(x){
  const m=String(x||'').match(/\.([a-z]{2})(-orig)?(-[a-z]+)?\./i);
  if(!m)return 9;
  const lang=m[1].toLowerCase();
  if(lang==='id')return m[2]?0:1;
  if(lang==='en')return m[2]?2:3;
  return 4;
}

module.exports=function(deps){
  deps=deps||{};
  const sh=deps.sh,runp=deps.runp,OUT=deps.OUT||path.join(__dirname,'out'),aiMod=deps.aiMod,
    id=deps.id||(()=>Math.random().toString(36).slice(2,9)),
    chatIp=deps.chatIp||(q=>String(q.headers['cf-connecting-ip']||String(q.headers['x-forwarded-for']||'').split(',')[0]||q.ip||'x').trim()),
    rlOk=deps.rlOk||(()=>true),
    RL429=deps.RL429||'Terlalu sering, tunggu sebentar.',
    BUSY429=deps.BUSY429||'Server sedang sibuk, coba lagi sebentar.';
  /* Whisper opsional (diinjeksikan server.js, pola sama seperti aiMod):
     whisperOk() = true bila whisper.cpp+model atau faster-whisper ada;
     transcribe(file,dur) = kata ber-timestamp dari file video/audio
     (antre serial WQ di server.js). Tanpa keduanya = tidak ada Whisper. */
  const whisperOkFn=deps.whisperOk,transcribeFn=deps.transcribe,
    whisperAvailable=()=>typeof whisperOkFn==='function'&&typeof transcribeFn==='function'&&!!whisperOkFn();
  let acRun=0; /* kandidat yang sedang jalan (batas global, pola prevRun) */

  /*--- ambil subtitle YouTube via yt-dlp (pola --use-dlp-subs) ---*/
  async function fetchSubtitles(url){
    const raw=await sh('yt-dlp',['-J','--no-playlist','--',url],120000);
    const info=JSON.parse(raw);
    const f='ac_'+id();
    try{
      try{await sh('yt-dlp',['--skip-download','--write-subs','--write-auto-subs','--sub-langs','id.*,en.*','--sub-format','vtt','--no-playlist','-o',path.join(OUT,f),'--',url],120000)}catch(e){}
      const files=fs.readdirSync(OUT).filter(x=>x.startsWith(f)&&x.endsWith('.vtt')).sort((a,b)=>subRank(a)-subRank(b));
      const sf=files.find(x=>subRank(x)<9);
      if(!sf)return{info,words:[],sentences:[],subLang:''};
      const words=parseVttWords(fs.readFileSync(path.join(OUT,sf),'utf8'));
      return{info,words,sentences:sentencesFromWords(words),subLang:(sf.match(/\.([a-z]{2}(?:-[a-z]+)?)\.vtt$/i)||[])[1]||''};
    }finally{
      try{fs.readdirSync(OUT).filter(x=>x.startsWith(f)).forEach(x=>{try{fs.unlinkSync(path.join(OUT,x))}catch(e){}})}catch(e){}
    }
  }

  /*--- unduh audio saja via yt-dlp untuk fallback Whisper (video tanpa
        subtitle). Mengembalikan path file di OUT, atau null bila gagal.
        Pemanggil WAJIB menghapus file (finally). ---*/
  async function fetchAudioFile(url){
    const base='acw_'+id(),prefix=path.join(OUT,base);
    try{await sh('yt-dlp',['--no-playlist','-f','ba/b','-o',prefix+'.%(ext)s','--',url],300000)}
    catch(e){return null}
    try{
      const f=fs.readdirSync(OUT).find(x=>x.startsWith(base+'.'));
      return f?path.join(OUT,f):null;
    }catch(e){return null}
  }

  /*--- Cari kandidat momen tanpa HTTP (dipakai web DAN bot Telegram).
        o = {url} untuk YouTube, atau {words,title,duration} untuk video upload
        (kata sudah ditranskrip Whisper). Mengembalikan hasil yang sama seperti
        handler /api/autoclip/candidates, atau throw Error (pesan ramah).
        Batas acRun maks 2 dipakai bersama web. ---*/
  async function getCandidates(o){
    o=o||{};
    const count=Math.min(10,Math.max(1,parseInt(o.count)||8));
    const minDur=15,maxDur=o.dur&&o.dur!=='auto'?Math.min(600,Math.max(30,+o.dur||90)):90;
    const topic=String(o.topic||'').slice(0,200).trim();
    if(!aiMod||!aiMod.hasFreeKeys())throw new Error('Mesin AI gratis belum tersedia di server.');
    if(acRun>=2)throw new Error(BUSY429);
    acRun++;
    try{
      let info,words,sentences,subLang='';
      if(o.words){
        words=o.words;sentences=sentencesFromWords(words);
        info={title:o.title||'',duration:o.duration||0,channel:''};
        if(words.length<20)throw new Error('Video ini tidak punya suara yang bisa ditranskrip, jadi auto-pilih momen tidak bisa jalan. Coba video lain atau kirim link YouTube.');
      }else{
        const r=await fetchSubtitles(o.url);
        info=r.info;words=r.words;sentences=r.sentences;subLang=r.subLang;
        if(words.length<20){
          /* Fallback Whisper (12 Des 2026): video tanpa subtitle — unduh
             audio, transkrip suara dulu, baru scoring seperti biasa.
             Tanpa Whisper di server: pesan jelas, bukan crash. */
          if(!whisperAvailable())throw new Error('Video ini tidak punya subtitle di YouTube, dan Whisper belum terpasang di server, jadi momen tidak bisa dicari. Coba video lain yang ada subtitlenya.');
          const onEvent=typeof o.onEvent==='function'?o.onEvent:null;
          if(onEvent)onEvent('whisper-start');
          const audio=await fetchAudioFile(o.url);
          if(!audio)throw new Error('Video ini tidak punya subtitle di YouTube, dan audionya gagal diunduh untuk ditranskrip. Coba video lain.');
          try{words=await transcribeFn(audio,info.duration||0)}
          finally{try{fs.unlinkSync(audio)}catch(e){}}
          if(onEvent)onEvent('whisper-done',words.length);
          if(words.length<20)throw new Error('Video ini tidak punya suara yang bisa ditranskrip, jadi auto-pilih momen tidak bisa jalan. Coba video lain atau pakai Cari klip biasa.');
          sentences=sentencesFromWords(words);
          subLang='';
        }
      }
      const transcript=transcriptLines(words,120000);
      const prompt=buildPrompt({title:info.title||'',duration:info.duration||0,transcript,count,topic,minDur,maxDur});
      const res=await aiMod.complete(prompt,true);
      const cands=parseCandidates(res.text,sentences,info.duration||0,{count,minDur,maxDur});
      if(!cands.length)throw new Error('AI tidak menemukan momen yang layak di video ini. Coba video lain atau pakai Cari klip biasa.');
      for(const cd of cands)cd.cap=captionExcerpt(sentences,cd.start,cd.end);
      return{title:info.title||'',channel:info.channel||info.uploader||'',duration:info.duration||0,subLang,clips:cands,hashtags:extractHashtags(res.text)};
    }finally{acRun--}
  }

  /*--- POST /api/autoclip/candidates {url, count?, dur?, topic?, lang?}
        Dijalankan lewat jobify di server.js (balas {id}, hasil di /api/job/:id),
        sama seperti /api/analyze. Pakai kunci Gemini gratis server (aiMod.complete),
        BUKAN kunci pengguna — jadi tidak butuh API key di client. ---*/
  async function candidates(q,r){
    try{
      if(!rlOk('rl:'+chatIp(q)+':ac',5,600e3))return r.status(429).json({error:RL429});
      if(acRun>=2)return r.status(429).json({error:BUSY429});
      const b=q.body||{},url=String(b.url||'').trim();
      let host='';try{host=new URL(url).hostname}catch(e){}
      if(!/^(www\.)?(youtube\.com|youtu\.be)$/.test(host))return r.status(400).json({error:'Auto-pilih momen hanya untuk link YouTube.'});
      if(!aiMod||!aiMod.hasFreeKeys())return r.status(503).json({error:'Mesin AI gratis belum tersedia di server.'});
      const res=await getCandidates({url,count:parseInt(b.count)||8,dur:String(b.dur||'auto'),topic:String(b.topic||'').slice(0,200).trim()});
      r.json(res);
    }catch(e){const m=String(e.message||e);r.status(m===BUSY429?429:500).json({error:m.slice(0,300)})}
  }

  /*--- hapus jeda sunyi dari klip yang SUDAH di-render (post-pass).
        Kenapa bukan -af silenceremove langsung: filter itu hanya memendekkan
        audio, video tetap jalan -> suara dan gambar jadi tidak sinkron.
        Cara benar: silencedetect -> potong segmen diam dari VIDEO dan AUDIO
        bersamaan (trim+concat), jadi sinkron tetap terjaga.
        Dipanggil dari /api/render setelah render utama; gagal -> klip asli
        tetap dipakai (return null), render TIDAK ikut gagal. ---*/
  async function removeSilence(j,J,file,duration,encOpt,log){
    const lines=[];
    try{
      await runp(j,'ffmpeg',['-v','info','-i',file,'-af','silencedetect=noise=-40dB:d=0.5','-f','null','-'],
        (l,isErr)=>{if(isErr)lines.push(l)});
    }catch(e){if(log)log('Hapus jeda sunyi dilewati (deteksi gagal)');return null}
    const sil=parseSilence(lines.join('\n'));
    if(!sil.length)return null;
    const segs=keepSegments(sil,duration);
    const removed=duration-segs.reduce((a,s)=>a+(s.end-s.start),0);
    if(segs.length<2||removed<0.5)return null;
    const tmp=file+'.sil.mp4';
    try{
      await runp(j,'ffmpeg',['-y','-v','error','-i',file,'-filter_complex',silenceFilter(segs),'-map','[v]','-map','[a]',
        '-c:v','libx264','-preset','veryfast',...(Array.isArray(encOpt)?encOpt:['-crf','23','-b:a','128k']),
        '-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',tmp],
        ()=>{if(J)J.last=Date.now()});
      fs.renameSync(tmp,file);
      return{removed,n:segs.length};
    }catch(e){try{fs.unlinkSync(tmp)}catch(_){}return null}
  }

  return{parseVttWords,sentencesFromWords,snapClip,transcriptLines,buildPrompt,parseCandidates,
    extractJsonObject,normalizeTags,extractHashtags,captionExcerpt,subRank,
    parseSilence,keepSegments,silenceFilter,fetchSubtitles,candidates,getCandidates,removeSilence};
};
