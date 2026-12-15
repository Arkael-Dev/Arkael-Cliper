'use strict';
/* Tes statistik per domain: node test-stats.js */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStats, statsPage, wibDay } = require('./stats');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arkael-stats-'));
const file = path.join(dir, 'stats.json');
const s = createStats({ file, domains: ['arkaelcliper.us.ci', 'arkaelai.us.ci'] });

t('per domain terpisah, unik per IP', () => {
  s.hit('arkaelcliper.us.ci', '1.2.3.4', '/');
  s.hit('arkaelcliper.us.ci', '1.2.3.4', '/api/me');
  s.hit('arkaelcliper.us.ci', '5.6.7.8', '/');
  s.hit('arkaelai.us.ci', '1.2.3.4', '/');
  s.hit('www.arkaelai.us.ci:443', '9.9.9.9', '/v1/models');
  const snap = s.snapshot();
  assert.equal(snap.tanggal, wibDay());
  assert.deepEqual(snap.perDomain['arkaelcliper.us.ci'], { pengunjung: 2, request: 3 });
  assert.deepEqual(snap.perDomain['arkaelai.us.ci'], { pengunjung: 2, request: 2 });
});

t('aset statis dan halaman stats tidak dihitung', () => {
  s.hit('arkaelcliper.us.ci', '1.2.3.4', '/app.js');
  s.hit('arkaelcliper.us.ci', '1.2.3.4', '/stats');
  s.hit('arkaelcliper.us.ci', '1.2.3.4', '/api/admin/stats');
  assert.equal(s.snapshot().perDomain['arkaelcliper.us.ci'].request, 3);
});

t('host asing masuk lainnya, IP mentah tidak disimpan', () => {
  s.hit('localhost:3000', '1.2.3.4', '/');
  assert.equal(s.snapshot().perDomain.lainnya.request, 1);
  s.saveNow();
  const raw = fs.readFileSync(file, 'utf8');
  assert.ok(!raw.includes('1.2.3.4') && !raw.includes('5.6.7.8'));
});

t('retensi 30 hari: hari lama dibuang saat muat', () => {
  const lama = wibDay(Date.now() - 40 * 864e5);
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  j.days[lama] = { 'arkaelcliper.us.ci': { req: 99, ips: ['abc'] } };
  fs.writeFileSync(file, JSON.stringify(j));
  const s2 = createStats({ file, domains: ['arkaelcliper.us.ci'] });
  assert.ok(!s2.snapshot().riwayat.some((r) => r.tanggal === lama));
  assert.equal(s2.snapshot().perDomain['arkaelcliper.us.ci'].request, 3);
});

t('halaman tanpa emoji, ada form token', () => {
  const html = statsPage('Arkael Clipper + AI');
  assert.ok(html.includes('/api/admin/stats'));
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html));
});

fs.rmSync(dir, { recursive: true, force: true });
console.log(n + '/' + n + ' lolos');
