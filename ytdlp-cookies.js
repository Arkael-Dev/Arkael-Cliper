/* Cookies YouTube untuk yt-dlp (13 Des 2026).
   YouTube memblokir IP VPS (bot-check "Sign in to confirm you're not a
   bot") bila yt-dlp dipanggil tanpa cookies login. File cookies.txt
   standar Netscape, diekspor dari browser user; path dari env
   YTDLP_COOKIES, default <home>/cookies.txt (di VPS: /home/clip/cookies.txt).
   cookiesArgs() mengembalikan ['--cookies', file] bila file ADA, []
   bila tidak ada — tanpa file, perilaku persis seperti dulu (tanpa
   --cookies), jadi tidak ada yang rusak. Dipakai server.js (ytJs),
   trend.js, dan voice-upload.js. JANGAN commit file cookies asli. */
const fs=require('fs'),path=require('path'),os=require('os');
const cookiesFile=()=>process.env.YTDLP_COOKIES||path.join(os.homedir(),'cookies.txt');
const cookiesArgs=()=>{try{const f=cookiesFile();return fs.existsSync(f)?['--cookies',f]:[]}catch(e){return[]}};
module.exports={cookiesFile,cookiesArgs};
