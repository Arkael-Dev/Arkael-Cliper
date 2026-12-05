/* Token render "include" API key (5 Des 2026): pengguna cukup memegang SATU
   token render; server memakai API key milik order yang sama untuk panggilan
   AI — supaya tidak ada lagi salah tempel token render di kolom API key.
   Dipakai HANYA oleh handler Clipper (/api/analyze dan /api/chat di
   server.js). /v1 (arkael-ai.js) TIDAK diubah dan tetap hanya terima API
   key arkael-... (byApiKey/proKey); token render TIDAK PERNAH jadi Bearer
   /v1. byTok sendiri tidak cek exp, jadi cek exp DI SINI. Token render
   yang ditempel pemakai biasanya ber-dash (XXXX-XXXX-XXXX, seperti yang
   dikirim bot) sementara yang tersimpan tanpa dash — samakan dulu seperti
   aktivasi token di pay.js (huruf besar + buang non-alfanumerik). */
const KEY_KIND_ERR='Key ini bukan API key (arkael-...) dan bukan token render yang valid. Untuk Cari klip pakai kunci gratis ARKAEL-GRATIS atau API key dari Token Saya; token render hanya untuk Render klip.';
const normTok=k=>String(k||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const createKeyResolver=({byTok,isFreeKey})=>{
  if(typeof byTok!=='function'||typeof isFreeKey!=='function')throw new Error('createKeyResolver butuh byTok + isFreeKey');
  return k=>{
    k=String(k==null?'':k).trim();
    if(!k)return null;
    if(isFreeKey(k))return{free:true};
    if(k.startsWith('arkael-'))return{apiKey:k}; /* validasi (401/429/402) tetap di /v1 / proKey */
    const o=byTok(normTok(k));
    if(o){
      if(!o.apiKey)throw new Error('Token render ini tidak punya API key. Ambil API key dari Token Saya.');
      if(o.exp&&o.exp<=Date.now())throw new Error('Token render ini sudah kedaluwarsa. Beli paket baru atau pakai kunci gratis ARKAEL-GRATIS.');
      return{apiKey:o.apiKey,order:o};
    }
    throw new Error(KEY_KIND_ERR);
  };
};
module.exports={createKeyResolver,KEY_KIND_ERR};
