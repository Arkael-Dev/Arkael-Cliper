# Pantau notifikasi uang masuk (GoBiz/GoPay Merchant) di HP lalu lapor ke server -> lunas otomatis.
# Butuh: pkg install termux-api + aplikasi Termux:API + izin "Akses notifikasi" untuk Termux:API.
# Jalankan: python3 notif_watcher.py [alamat_server]   (default http://127.0.0.1:3000)
import json,os,re,subprocess,sys,time,urllib.request
d=os.path.dirname(os.path.abspath(__file__));env={}
try:
    for l in open(os.path.join(d,'.env')):
        m=re.match(r'\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$',l)
        if m:env[m[1]]=m[2].strip('\'"')
except OSError:pass
KEY=os.environ.get('PAY_HOOK_KEY') or env.get('PAY_HOOK_KEY','')
URL=(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3000').rstrip('/')+'/api/pay/hook'
if not KEY:sys.exit('PAY_HOOK_KEY belum diisi di .env')
def notifs():
    try:return json.loads(subprocess.run(['termux-notification-list'],capture_output=True,text=True,timeout=20).stdout or '[]')
    except Exception:return []
seen={(n.get('key'),n.get('when')) for n in notifs()}
print('Memantau notifikasi ... (Ctrl+C untuk berhenti)')
while True:
    for n in notifs():
        k=(n.get('key'),n.get('when'))
        if k in seen:continue
        seen.add(k);t=((n.get('title') or '')+' '+(n.get('content') or '')).strip()
        if 'Rp' not in t:continue
        try:
            r=urllib.request.Request(URL,json.dumps({'text':t}).encode(),{'Content-Type':'application/json','x-pay-key':KEY})
            print(time.strftime('%H:%M:%S'),t[:80],'->',urllib.request.urlopen(r,timeout=15).read().decode())
        except Exception as e:print('gagal kirim:',e)
    time.sleep(3)
