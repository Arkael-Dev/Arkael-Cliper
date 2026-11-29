# Pantau notifikasi uang masuk (GoBiz/GoPay Merchant) di HP lalu lapor ke server -> lunas otomatis.
# Butuh: pkg install termux-api + aplikasi Termux:API + izin "Akses notifikasi" untuk Termux:API.
# Pakai : python3 notif_watcher.py https://ALAMAT-WEB-KAMU [KUNCI]
#   ALAMAT = alamat web yang dibuka pembeli (trycloudflare / domain)
#   KUNCI  = isi PAY_HOOK_KEY di .env SERVER (VPS). Kalau kosong dibaca dari .env / env PAY_HOOK_KEY.
import json,os,re,subprocess,sys,time,urllib.request,urllib.error
d=os.path.dirname(os.path.abspath(__file__));env={}
try:
    for l in open(os.path.join(d,'.env')):
        m=re.match(r'\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$',l)
        if m:env[m[1]]=m[2].strip('\'"')
except OSError:pass
args=[a for a in sys.argv[1:] if not a.startswith('-')]
BASE=(args[0] if args else os.environ.get('PAY_URL') or env.get('PAY_URL') or 'http://127.0.0.1:3000').rstrip('/')
KEY=(args[1] if len(args)>1 else os.environ.get('PAY_HOOK_KEY') or env.get('PAY_HOOK_KEY',''))
URL=BASE+'/api/pay/hook'
if not KEY:sys.exit('KUNCI kosong. Pakai: python3 notif_watcher.py https://alamat KUNCI_DARI_.env_VPS')
def kirim(text):
    r=urllib.request.Request(URL,json.dumps({'text':text}).encode(),{'Content-Type':'application/json','x-pay-key':KEY,'User-Agent':'arkael-watcher'})
    return urllib.request.urlopen(r,timeout=15).read().decode()
def cek():
    try:print('Tes koneksi ke',URL,'->',kirim(''));return True
    except urllib.error.HTTPError as e:
        print('GAGAL: HTTP',e.code,'-> KUNCI SALAH (harus sama dengan PAY_HOOK_KEY di .env VPS)' if e.code==403 else '-> alamat/route salah (cek ALAMAT)' if e.code==404 else '');return False
    except Exception as e:print('GAGAL terhubung:',e,'\n-> alamat trycloudflare berubah? ambil yang terbaru di VPS.');return False
def notifs():
    try:
        o=subprocess.run(['termux-notification-list'],capture_output=True,text=True,timeout=20)
        return json.loads(o.stdout or '[]')
    except FileNotFoundError:sys.exit('termux-notification-list tidak ada. Jalankan: pkg install termux-api')
    except Exception:return []
cek()
first=notifs()
if not first:print('PERINGATAN: daftar notifikasi kosong. Pastikan aplikasi Termux:API terpasang dan izin "Akses notifikasi" untuk Termux:API aktif.')
seen={(n.get('key'),n.get('when')) for n in first}
print('Memantau notifikasi ... (Ctrl+C untuk berhenti)')
ping=time.time()
while True:
    if time.time()-ping>60:
        ping=time.time()
        try:kirim('')
        except Exception:pass
    for n in notifs():
        k=(n.get('key'),n.get('when'))
        if k in seen:continue
        seen.add(k);t=((n.get('title') or '')+' '+(n.get('content') or '')).strip()
        if 'Rp' not in t:continue
        ok=False
        for i in range(4):
            try:print(time.strftime('%H:%M:%S'),t[:80],'->',kirim(t));ok=True;break
            except Exception as e:print('gagal kirim:',e);time.sleep(1+i)
        if not ok:seen.discard(k)
    time.sleep(3)
