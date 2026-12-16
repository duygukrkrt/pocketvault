const test = require('node:test');
const assert = require('node:assert/strict');
const PV = require('../logic.js');

// Yerel saatle 15 Aralık 2026, öğlen. Testler saat dilimine bağlı değildir.
const NOW = new Date(2026, 11, 15, 12, 0, 0).getTime();
const DAY = PV.DAY;

function card(over = {}) {
  return PV.normalizeCard({
    id: 'a', title: 'Başlık', reason: 'Sebep', space: 'Ders', minutes: 10,
    due: PV.today(NOW, 3), createdAt: NOW, touchedAt: NOW, ...over,
  }, NOW);
}

test('today: yerel tarih ve gün kaydırma', () => {
  assert.equal(PV.today(NOW), '2026-12-15');
  assert.equal(PV.today(NOW, 1), '2026-12-16');
  assert.equal(PV.today(NOW, 20), '2027-01-04');
  assert.equal(PV.today(new Date(2026, 11, 15, 0, 5).getTime()), '2026-12-15');
  assert.equal(PV.today(new Date(2026, 11, 15, 23, 55).getTime()), '2026-12-15');
});

test('dayDiff: takvim günü farkı', () => {
  assert.equal(PV.dayDiff(NOW - 3 * DAY, NOW), 3);
  assert.equal(PV.dayDiff(new Date(2026, 11, 14, 23, 59).getTime(), new Date(2026, 11, 15, 0, 1).getTime()), 1);
});

test('solma: günler geçtikçe artar, 10 günde tavan', () => {
  assert.equal(PV.fadeRatio(card({ touchedAt: NOW }), NOW), 0);
  assert.equal(PV.fadeRatio(card({ touchedAt: NOW - 5 * DAY }), NOW), 0.5);
  assert.equal(PV.fadeRatio(card({ touchedAt: NOW - 40 * DAY }), NOW), 1);
});

test('Tozlu Raf: 10 gün sonra tozlanır, 30 gün sonra arşivlenir', () => {
  const fresh = card({ touchedAt: NOW - 9 * DAY });
  const dusty = card({ id: 'b', touchedAt: NOW - 10 * DAY });
  const old = card({ id: 'c', touchedAt: NOW - 30 * DAY });
  assert.equal(PV.isDusty(fresh, NOW), false);
  assert.equal(PV.isDusty(dusty, NOW), true);
  const cards = [fresh, dusty, old];
  assert.equal(PV.archiveStale(cards, NOW), 1);
  assert.equal(old.archived, true);
  assert.equal(dusty.archived, false);
});

test('Tozlu Raf: "Tozunu al" sayaçı sıfırlar, arşivden geri alınır', () => {
  const c = card({ touchedAt: NOW - 12 * DAY });
  PV.touch(c, NOW);
  assert.equal(PV.isDusty(c, NOW), false);
  const a = card({ id: 'x', touchedAt: NOW - 31 * DAY });
  PV.archiveStale([a], NOW);
  assert.equal(a.archived, true);
  PV.restore(a, NOW);
  assert.equal(a.archived, false);
  assert.equal(PV.isDusty(a, NOW), false);
});

test('zaman kapsülü: kilitliyken solmaz, aramada içeriği sızmaz', () => {
  const c = card({ unlockAt: PV.today(NOW, 5), touchedAt: NOW - 20 * DAY, body: 'gizli hedef' });
  assert.equal(PV.isLocked(c, NOW), true);
  assert.equal(PV.isDusty(c, NOW), false);
  assert.equal(PV.shouldArchive(c, NOW), false);
  assert.equal(PV.search([c], 'gizli', NOW).length, 0);
  assert.equal(PV.search([c], 'başl', NOW).length, 1);
  // Kilit açıldıktan sonra sayaç o günden başlar
  const later = NOW + 5 * DAY;
  assert.equal(PV.isLocked(c, later), false);
  assert.equal(PV.daysUntouched(c, later), 0);
  assert.equal(PV.search([c], 'gizli', later).length, 1);
});

test('aralıklı tekrar: 1-3-7-14 gün ve sonunda ustalaşma', () => {
  const c = card();
  PV.finishCard(c, { outcome: '  Bir cümle  ', repeat: true }, NOW);
  assert.equal(c.outcome, 'Bir cümle');
  assert.equal(PV.isReview(c), true);
  assert.equal(c.due, PV.today(NOW, 1));

  let t = NOW + 1 * DAY;
  PV.reviewCard(c, true, t);
  assert.equal(c.due, PV.today(t, 3));
  t += 3 * DAY;
  PV.reviewCard(c, true, t);
  assert.equal(c.due, PV.today(t, 7));
  t += 7 * DAY;
  PV.reviewCard(c, true, t);
  assert.equal(c.due, PV.today(t, 14));
  t += 14 * DAY;
  PV.reviewCard(c, true, t);
  assert.equal(c.mastered, true);
  assert.equal(PV.isReview(c), false);
  assert.equal(c.reviews.length, 4);
});

test('aralıklı tekrar: unutulursa başa döner', () => {
  const c = card();
  PV.finishCard(c, { outcome: 'x', repeat: true }, NOW);
  PV.reviewCard(c, true, NOW + DAY);
  PV.reviewCard(c, true, NOW + 4 * DAY);
  assert.equal(c.step, 2);
  PV.reviewCard(c, false, NOW + 11 * DAY);
  assert.equal(c.step, 0);
  assert.equal(c.due, PV.today(NOW + 11 * DAY, 1));
  assert.equal(c.mastered, false);
});

test('tekrarsız bitirme: kart tekrar listesine girmez', () => {
  const c = card();
  PV.finishCard(c, { outcome: 'x', repeat: false }, NOW);
  assert.equal(PV.isReview(c), false);
  assert.equal(PV.isActive(c), false);
});

test('erteleme: en fazla 2 hak, yalnızca günü gelince', () => {
  const c = card({ due: PV.today(NOW) });
  assert.equal(PV.snooze(c, NOW), true);
  assert.equal(c.due, PV.today(NOW, 1));
  assert.equal(PV.snooze(c, NOW), false); // artık günü gelmedi
  const t = NOW + DAY;
  assert.equal(PV.snooze(c, t), true);
  assert.equal(PV.snooze(c, t + DAY), false); // hak bitti
  assert.equal(c.snoozes, 2);
});

test('groups: bölümler, süre ve enerji filtresi', () => {
  const quick = card({ id: '1', minutes: 5, energy: 'low' });
  const long = card({ id: '2', minutes: 60, energy: 'focus' });
  const any = card({ id: '3', minutes: 5, energy: '' });
  const capsule = card({ id: '4', unlockAt: PV.today(NOW, 9) });
  const dusty = card({ id: '5', touchedAt: NOW - 11 * DAY });
  const archived = card({ id: '6', archived: true });
  const all = [quick, long, any, capsule, dusty, archived];

  const g = PV.groups(all, { now: NOW });
  assert.deepEqual(g.list.map((c) => c.id).sort(), ['1', '2', '3']);
  assert.deepEqual(g.capsules.map((c) => c.id), ['4']);
  assert.deepEqual(g.dusty.map((c) => c.id), ['5']);
  assert.deepEqual(g.archived.map((c) => c.id), ['6']);

  const short = PV.groups(all, { minutes: 10, now: NOW });
  assert.deepEqual(short.list.map((c) => c.id).sort(), ['1', '3']);

  const tired = PV.groups(all, { energy: 'low', now: NOW });
  assert.deepEqual(tired.list.map((c) => c.id).sort(), ['1', '3']); // enerjisiz kart her ruh haline uyar

  const focus = PV.groups(all, { space: 'Proje', now: NOW });
  assert.equal(focus.list.length, 0);
});

test('groups: günü gelen ve en uzun süredir açılmayan önce', () => {
  const a = card({ id: 'a', due: PV.today(NOW, 2) });
  const b = card({ id: 'b', due: PV.today(NOW, -1) });
  const c = card({ id: 'c', due: PV.today(NOW, -1), touchedAt: NOW - 3 * DAY });
  const order = PV.groups([a, b, c], { now: NOW }).list.map((x) => x.id);
  assert.deepEqual(order, ['c', 'b', 'a']);
});

test('tekrar kartı süre filtresinde 5 dakikalık sayılır', () => {
  const c = card({ minutes: 30 });
  PV.finishCard(c, { outcome: 'x', repeat: true }, NOW - DAY);
  c.due = PV.today(NOW);
  assert.equal(PV.groups([c], { minutes: 10, now: NOW }).list.length, 1);
});

test('summary: yüzde ve günü gelenler', () => {
  const open1 = card({ id: '1', due: PV.today(NOW) });
  const open2 = card({ id: '2', due: PV.today(NOW, 4) });
  const done = card({ id: '3' });
  PV.finishCard(done, { outcome: 'x', repeat: false }, NOW - DAY);
  const rev = card({ id: '4' });
  PV.finishCard(rev, { outcome: 'x', repeat: true }, NOW - 2 * DAY);
  rev.due = PV.today(NOW, -1);
  const s = PV.summary([open1, open2, done, rev], NOW);
  assert.equal(s.due, 2);            // open1 + gecikmiş tekrar
  assert.equal(s.reviewsDue, 1);
  assert.equal(s.doneRecently, 2);
  assert.equal(s.waiting, 2);
  assert.equal(s.percent, 50);
});

test('weekStrip: bugüne gecikmişler dahil, 7 gün', () => {
  const overdue = card({ id: '1', due: PV.today(NOW, -3) });
  const tomorrow = card({ id: '2', due: PV.today(NOW, 1) });
  const strip = PV.weekStrip([overdue, tomorrow], NOW);
  assert.equal(strip.length, 7);
  assert.equal(strip[0].count, 1);
  assert.equal(strip[1].count, 1);
});

test('dateRange: bu hafta, geçen hafta, dün', () => {
  // 15 Aralık 2026 Salı. Pazartesi = 14 Aralık.
  const monday = new Date(2026, 11, 14).getTime();
  assert.equal(PV.dateRange('web bu hafta', NOW).from, monday);
  const last = PV.dateRange('geçen hafta web', NOW);
  assert.equal(last.from, new Date(2026, 11, 7).getTime());
  assert.equal(last.to, monday);
  assert.equal(PV.dateRange('dün', NOW).from, new Date(2026, 11, 14).getTime());
  assert.equal(PV.dateRange('sadece kelime', NOW).from, 0);
});

test('search: tarih ve kelime, Türkçe ekler ve büyük/küçük harf', () => {
  const web = card({ id: '1', title: 'Web geliştirme', reason: 'Proje için', createdAt: NOW - 8 * DAY, touchedAt: NOW - 8 * DAY });
  const old = card({ id: '2', title: 'Web güvenliği', reason: 'Ders', createdAt: NOW - 30 * DAY, touchedAt: NOW - 30 * DAY });
  assert.deepEqual(PV.search([web, old], 'geçen hafta web', NOW).map((c) => c.id), ['1']);
  assert.equal(PV.search([web, old], 'WEB', NOW).length, 2);
  assert.equal(PV.search([web, old], 'geliştirmeler', NOW).length, 1);
  assert.equal(PV.search([web, old], 'kaydettiğim web kartları', NOW).length, 2);
  const done = card({ id: '3', title: 'Başka', reason: 'x' });
  PV.finishCard(done, { outcome: 'öğrendiğim şey kriptografi' }, NOW);
  assert.equal(PV.search([done], 'kriptografi', NOW).length, 1);
});

test('linkKind: rozet türleri', () => {
  assert.equal(PV.linkKind('https://github.com/a/b').label, 'GitHub');
  assert.equal(PV.linkKind('https://www.youtube.com/watch?v=1').label, 'Video');
  assert.equal(PV.linkKind('https://youtu.be/1').label, 'Video');
  assert.equal(PV.linkKind('https://x.org/dosya.pdf').label, 'Doküman');
  assert.equal(PV.linkKind('https://docs.python.org/3/').label, 'Doküman');
  assert.equal(PV.linkKind('https://medium.com/@a/b').label, 'Makale');
  assert.equal(PV.linkKind('https://ornek.com').label, 'Link');
  assert.equal(PV.linkKind('https://ornek.com').host, 'ornek.com');
  assert.equal(PV.isUrl('javascript:alert(1)'), false);
  assert.equal(PV.isUrl('https://a.b/c d'), false);
});

test('suggest: süre ve alan önerisi', () => {
  assert.deepEqual(PV.suggest({}), { minutes: null, space: null, kind: null });
  const note = PV.suggest({ body: 'kelime '.repeat(600) });
  assert.equal(note.minutes, 5);                       // 600 kelime ≈ 3 dk, en az 5
  assert.equal(PV.suggest({ body: 'kelime '.repeat(1500) }).minutes, 10);
  const link = PV.suggest({ body: 'https://youtu.be/abc' });
  assert.equal(link.minutes, 20);
  assert.equal(link.kind.label, 'Video');
  assert.equal(PV.suggest({ title: 'CVE-2024 ve SQL injection' }).space, 'Siber');
  assert.equal(PV.suggest({ reason: 'React projesi için' }).space, 'Proje');
  assert.equal(PV.suggest({ reason: 'Vize haftası' }).space, 'Ders');
  assert.equal(PV.suggest({ title: 'Rastgele bir şey' }).space, null);
  // "ui" kelime başı eşleşir ama "guide" içinde eşleşmemeli
  assert.equal(PV.suggest({ title: 'guide' }).space, null);
});

test('normalizeCard: bozuk kayıtları ayıklar, sınırlar uygular', () => {
  assert.equal(PV.normalizeCard(null, NOW), null);
  assert.equal(PV.normalizeCard({ title: 'x' }, NOW), null);
  const c = PV.normalizeCard({
    id: '../../x', title: 'T'.repeat(200), reason: 'r', space: 'Bilinmeyen', minutes: 99999,
    energy: 'hacker', due: 'yarın', snoozes: 99, body: 5,
  }, NOW);
  assert.equal(c.title.length, 80);
  assert.equal(c.space, 'Kişisel');
  assert.equal(c.minutes, 600);
  assert.equal(c.energy, '');
  assert.equal(c.due, PV.today(NOW, 3));
  assert.equal(c.snoozes, PV.MAX_SNOOZE);
  assert.equal(c.body, '');
  assert.match(c.id, /^[\w-]+$/);
  assert.notEqual(c.id, '../../x');
});

test('migrate: v1 dizisi ve v2 zarfı, yinelenen id elenir', () => {
  const v1 = [
    { id: 'a', title: 'Eski', reason: 'r', space: 'Ders', minutes: 10, due: '2026-12-20', touchedAt: NOW, snoozes: 0 },
    { id: 'a', title: 'Kopya', reason: 'r' },
    { title: '', reason: '' },
  ];
  const r1 = PV.migrate(v1, NOW);
  assert.equal(r1.cards.length, 1);
  assert.equal(r1.dropped, 2);
  assert.equal(r1.cards[0].energy, '');
  assert.equal(r1.cards[0].unlockAt, '');
  const r2 = PV.migrate({ version: 2, cards: r1.cards }, NOW);
  assert.equal(r2.cards.length, 1);
  assert.equal(PV.migrate('çöp', NOW).valid, false);
  assert.equal(PV.migrate({ cards: 'x' }, NOW).valid, false);
});

test('migrate: bitmiş kartın tekrar alanları korunur', () => {
  const c = card();
  PV.finishCard(c, { outcome: 'x', repeat: true }, NOW);
  PV.reviewCard(c, true, NOW + DAY);
  const back = PV.migrate(JSON.parse(JSON.stringify({ version: 2, cards: [c] })), NOW).cards[0];
  assert.equal(back.repeat, true);
  assert.equal(back.step, 1);
  assert.equal(back.reviews.length, 1);
  assert.equal(back.due, c.due);
});

test('mergeCards: aynı id içe aktarılan kazanır', () => {
  const a = card({ id: 'a', title: 'Eski' });
  const b = card({ id: 'b' });
  const a2 = card({ id: 'a', title: 'Yeni' });
  const merged = PV.mergeCards([a, b], [a2]);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((c) => c.id === 'a').title, 'Yeni');
});

test('örnek kartlar: geçerli ve her özelliği gösterir', () => {
  const s = PV.sampleCards(NOW);
  assert.equal(s.length, 5);
  assert.ok(s.every((c) => c.sample === true));
  const g = PV.groups(s, { now: NOW });
  assert.ok(g.list.length >= 3);       // normal + günü gelen + tekrar
  assert.equal(g.capsules.length, 1);
  assert.equal(g.dusty.length, 1);
  assert.ok(s.some((c) => PV.isReview(c)));
  assert.equal(PV.migrate(s, NOW).dropped, 0);
});

/* ---------- v2.1: sınav modu ---------- */

test('sınav modu: tekrar aralığı sınav yaklaştıkça kısalır', () => {
  const c = card({ examAt: PV.today(NOW, 10) });
  assert.equal(PV.daysToExam(c, NOW), 10);
  assert.equal(PV.nextInterval(c, 0, NOW), 1);   // taban zaten 1
  assert.equal(PV.nextInterval(c, 2, NOW), 5);   // 7 gün yerine kalanın yarısı
  assert.equal(PV.nextInterval(c, 3, NOW), 5);   // 14 gün yerine 5
  const near = card({ examAt: PV.today(NOW, 2) });
  assert.equal(PV.nextInterval(near, 3, NOW), 1);
  // Sınavsız kart ya da geçmiş sınav: normal aralık
  assert.equal(PV.nextInterval(card(), 3, NOW), 14);
  assert.equal(PV.nextInterval(card({ examAt: PV.today(NOW, -3) }), 3, NOW), 14);
  assert.equal(PV.daysToExam(card({ examAt: PV.today(NOW, -3) }), NOW), null);
});

test('sınav modu: hiçbir tekrar sınav gününden sonraya atılmaz', () => {
  const c = card({ examAt: PV.today(NOW, 9) });
  PV.finishCard(c, { outcome: 'x', repeat: true }, NOW);
  let t = NOW;
  for (let i = 0; i < 4 && !c.mastered; i += 1) {
    t = PV.dateKeyToMs(c.due) + 12 * 3600000;
    if (c.due > c.examAt) break;
    PV.reviewCard(c, true, t);
    if (!c.mastered) assert.ok(c.due <= c.examAt, `${c.due} sınav gününü aştı`);
  }
});

test('sınav modu: en yakın sınav ve sıralama', () => {
  const a = card({ id: 'a', examAt: PV.today(NOW, 5), due: PV.today(NOW, 1) });
  const b = card({ id: 'b', examAt: PV.today(NOW, 2), due: PV.today(NOW, 1) });
  const c = card({ id: 'c', due: PV.today(NOW, 1) });
  const d = card({ id: 'd', examAt: PV.today(NOW, 2) });
  const exam = PV.nextExam([a, b, c, d], NOW);
  assert.equal(exam.days, 2);
  assert.equal(exam.count, 2);
  assert.equal(PV.nextExam([c], NOW), null);
  const order = PV.groups([c, a, b], { now: NOW }).list.map((x) => x.id);
  assert.deepEqual(order, ['b', 'a', 'c']);
});

/* ---------- v2.1: etiketler ---------- */

test('parseTags: temizler, tekrarı eler, sınırlar', () => {
  assert.deepEqual(PV.parseTags('#Web, SİBER  react;web'), ['web', 'siber', 'react']);
  assert.deepEqual(PV.parseTags('a!b #c$d'), ['ab', 'cd']);
  assert.deepEqual(PV.parseTags(''), []);
  assert.deepEqual(PV.parseTags(undefined), []);
  assert.equal(PV.parseTags('a b c d e f g').length, 5);
  assert.equal(PV.parseTags('x'.repeat(60))[0].length, 24);
  assert.deepEqual(PV.parseTags('<script> öğrenme_notu'), ['script', 'öğrenme_notu']);
});

test('etiketle arama: #etiket ve düz kelime; kilitli kapsül sızmaz', () => {
  const a = card({ id: 'a', title: 'Bir', tags: ['react', 'web'] });
  const b = card({ id: 'b', title: 'İki', tags: ['sql'] });
  const locked = card({ id: 'c', title: 'Üç', tags: ['react'], unlockAt: PV.today(NOW, 3) });
  const all = [a, b, locked];
  assert.deepEqual(PV.search(all, '#react', NOW).map((c) => c.id), ['a']);
  assert.deepEqual(PV.search(all, '#re', NOW).map((c) => c.id), ['a']);       // önek
  assert.deepEqual(PV.search(all, 'sql', NOW).map((c) => c.id), ['b']);        // düz kelime etiketi de bulur
  assert.deepEqual(PV.search(all, '#web #react', NOW).map((c) => c.id), ['a']);
  assert.equal(PV.search(all, '#', NOW).length, 3);                            // tek başına # yoksayılır
});

test('allTags: sayıya göre sıralar, arşiv ve kilitliyi saymaz', () => {
  const cards = [
    card({ id: '1', tags: ['a', 'b'] }), card({ id: '2', tags: ['b'] }),
    card({ id: '3', tags: ['z'], archived: true }), card({ id: '4', tags: ['k'], unlockAt: PV.today(NOW, 2) }),
  ];
  assert.deepEqual(PV.allTags(cards, NOW), [{ tag: 'b', count: 2 }, { tag: 'a', count: 1 }]);
});

test('normalizeCard: etiket ve sınav tarihi geçerlenir', () => {
  const c = PV.normalizeCard({ title: 't', reason: 'r', tags: ['Web', 5, '#x y', 'a', 'b', 'c', 'd'], examAt: 'yarın' }, NOW);
  assert.deepEqual(c.tags, ['web', 'x', 'y', 'a', 'b']);
  assert.equal(c.examAt, '');
  assert.deepEqual(PV.normalizeCard({ title: 't', reason: 'r', tags: 'web' }, NOW).tags, []);
});

/* ---------- v2.1: haftalık özet ---------- */

test('weeklyReport: biten, tekrar, hatırlama oranı, en çok unutulan alan', () => {
  const a = card({ id: 'a', space: 'Siber', createdAt: NOW - 20 * DAY });
  PV.finishCard(a, { outcome: 'x', repeat: true }, NOW - 3 * DAY);
  PV.reviewCard(a, false, NOW - 2 * DAY);
  PV.reviewCard(a, false, NOW - 1 * DAY);
  PV.reviewCard(a, true, NOW);
  const b = card({ id: 'b', space: 'Ders', createdAt: NOW - 20 * DAY });
  PV.finishCard(b, { outcome: 'x', repeat: true }, NOW - 9 * DAY);      // geçen hafta
  const c = card({ id: 'c', createdAt: NOW - DAY });
  const sample = card({ id: 's', sample: true });
  PV.finishCard(sample, { outcome: 'x' }, NOW);
  const r = PV.weeklyReport([a, b, c, sample], NOW);
  assert.equal(r.finished, 1);
  assert.equal(r.prevFinished, 1);
  assert.equal(r.reviews, 3);
  assert.equal(r.remembered, 1);
  assert.equal(r.rate, 33);
  assert.equal(r.worstSpace, 'Siber');
  assert.equal(r.worstCount, 2);
  assert.equal(r.added, 1);
  assert.equal(r.hasData, true);
  assert.equal(PV.weeklyReport([], NOW).hasData, false);
  assert.equal(PV.weeklyReport([], NOW).rate, null);
});

/* ---------- v2.1: toplu işlem ---------- */

test('toplu işlem: alan, etiket, silme', () => {
  const cards = [card({ id: '1' }), card({ id: '2' }), card({ id: '3', tags: ['a', 'b', 'c', 'd', 'e'] })];
  assert.equal(PV.bulkSetSpace(cards, ['1', '3', 'yok'], 'Siber'), 2);
  assert.deepEqual(cards.map((c) => c.space), ['Siber', 'Ders', 'Siber']);
  assert.equal(PV.bulkSetSpace(cards, ['1'], 'Geçersiz'), 0);
  assert.equal(PV.bulkAddTags(cards, ['1', '3'], '#yeni, x'), 2);
  assert.deepEqual(cards[0].tags, ['yeni', 'x']);
  assert.equal(cards[2].tags.length, 5);                 // üst sınır
  assert.equal(PV.bulkAddTags(cards, ['1'], '  '), 0);
  const { cards: left, removed } = PV.removeByIds(cards, ['2', '3']);
  assert.deepEqual(left.map((c) => c.id), ['1']);
  assert.deepEqual(removed.map((c) => c.id), ['2', '3']);
});

/* ---------- v2.1: takvim ---------- */

function unfold(text) { return text.replace(/\r\n /g, ''); }

test('buildIcs: geçerli yapı, doğru günler, sınav günü', () => {
  const open = card({ id: 'o1', title: 'Açık; kart, virgüllü', reason: 'Neden', due: PV.today(NOW, 2), examAt: PV.today(NOW, 6) });
  const late = card({ id: 'o2', title: 'Gecikmiş', due: PV.today(NOW, -4) });
  const rev = card({ id: 'r1', title: 'Tekrar kartı' });
  PV.finishCard(rev, { outcome: 'x', repeat: true }, NOW);
  const cap = card({ id: 'c1', title: 'Kapsül', unlockAt: PV.today(NOW, 9), due: PV.today(NOW, 9) });
  const gone = card({ id: 'g1', archived: true });
  const { text, count } = PV.buildIcs([open, late, rev, cap, gone], NOW);
  assert.equal(count, 5);                                  // 4 kart + 1 sınav günü
  assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
  const flat = unfold(text);
  assert.match(flat, /SUMMARY:Saklıca: Açık\\; kart\\, virgüllü/);
  assert.match(flat, /DTSTART;VALUE=DATE:20261217/);         // due = bugün + 2
  assert.match(flat, /DTEND;VALUE=DATE:20261218/);
  assert.match(flat, /UID:o2@pocketvault[\s\S]*?DTSTART;VALUE=DATE:20261215/); // gecikmiş: bugüne çekilir
  assert.match(flat, /SUMMARY:Tekrar: Tekrar kartı/);
  assert.match(flat, /SUMMARY:Kapsül açılıyor: Kapsül/);
  assert.match(flat, /SUMMARY:Sınav günü/);
  assert.doesNotMatch(flat, /UID:g1@/);                   // arşivlenen yok
  assert.equal((text.match(/BEGIN:VEVENT/g) || []).length, 5);
  assert.equal((text.match(/END:VEVENT/g) || []).length, 5);
});

test('buildIcs: başlık gizleme', () => {
  const c = card({ id: 'x', title: 'Gizli başlık', reason: 'Gizli neden' });
  const { text } = PV.buildIcs([c], NOW, { hideTitles: true });
  assert.doesNotMatch(text, /Gizli/);
  assert.match(text, /SUMMARY:Saklıca kartı/);
});

test('buildIcs: 75 baytı aşan satırlar bölünür, Türkçe karakter ortadan kopmaz', () => {
  const c = card({ id: 'x', title: 'Çok uzun bir başlık: şğüöçı İ '.repeat(3), reason: 'ığüşöç '.repeat(30) });
  const long = c.title;
  const { text } = PV.buildIcs([c], NOW);
  for (const line of text.split('\r\n')) {
    assert.ok(Buffer.byteLength(line) <= 75, `satır ${Buffer.byteLength(line)} bayt`);
    assert.ok(!line.includes('�'));
  }
  assert.ok(unfold(text).includes(`SUMMARY:Saklıca: ${long}`));
});

/* ---------- v2.1: hızlı ekleme ---------- */

test('parseShare: yalnızca güvenli link ve temiz başlık', () => {
  assert.deepEqual(PV.parseShare('?url=https%3A%2F%2Fexample.com%2Fa&title=Merhaba%20D%C3%BCnya'),
    { title: 'Merhaba Dünya', body: 'https://example.com/a' });
  assert.equal(PV.parseShare('?url=javascript%3Aalert(1)'), null);   // geçersiz link, başlık da yok
  assert.deepEqual(PV.parseShare('?url=javascript%3Aalert(1)&title=Ba%C5%9Fl%C4%B1k'), { title: 'Başlık', body: '' });
  assert.deepEqual(PV.parseShare('?url=https%3A%2F%2Fwww.ornek.com%2Fx'), { title: 'ornek.com', body: 'https://www.ornek.com/x' });
  assert.equal(PV.parseShare(''), null);
  assert.equal(PV.parseShare('?baska=1'), null);
  assert.equal(PV.parseShare(`?title=${'a'.repeat(300)}`).title.length, 80);
  assert.equal(PV.parseShare(`?url=https%3A%2F%2Fa.com%2F${'x'.repeat(2100)}`), null); // çok uzun link
  assert.equal(PV.parseShare('?title=a%0Ab%09c').title, 'a b c');                     // satır sonu ve sekme temizlenir
});

test('bookmarklet: adresi ve başlığı kodlayarak yeni sekmede açar', () => {
  const code = PV.bookmarklet('https://ornek.github.io/pocketvault/');
  assert.ok(code.startsWith('javascript:'));
  assert.ok(code.includes('"https://ornek.github.io/pocketvault/"'));
  assert.ok(code.includes('encodeURIComponent(location.href)'));
  assert.ok(code.includes('encodeURIComponent(document.title)'));
  assert.doesNotThrow(() => new Function(code.slice('javascript:'.length)));          // sözdizimi geçerli
});

test('örnek kartlar: etiket ve sınav tarihi gösterir', () => {
  const s = PV.sampleCards(NOW);
  assert.ok(s.some((c) => c.tags.length));
  assert.ok(s.some((c) => c.examAt));
  assert.equal(PV.nextExam(s, NOW).days, 4);
});

/* ---------- v2.2: bugünün keşfi ---------- */

test('discover: aday yoksa null, kilitli kapsül ve taze kart aday olmaz', () => {
  assert.equal(PV.discover([], NOW), null);
  const fresh = card({ id: 'taze', touchedAt: NOW - 2 * DAY });
  const capsule = card({ id: 'kapsul', unlockAt: PV.today(NOW, 14), touchedAt: NOW - 40 * DAY });
  assert.equal(PV.discover([fresh, capsule], NOW), null);
});

test('discover: Tozlu Raf, arşiv ve eski bitmiş kartlardan seçer', () => {
  const dusty = card({ id: 'toz', touchedAt: NOW - 12 * DAY });
  const archived = card({ id: 'arsiv', archived: true, archivedAt: NOW - DAY });
  const old = PV.finishCard(card({ id: 'bitti' }), { outcome: 'Bir şey öğrendim', repeat: false }, NOW - 10 * DAY);
  const recent = PV.finishCard(card({ id: 'yeni-bitti' }), { outcome: 'Yeni', repeat: false }, NOW - 2 * DAY);
  assert.equal(PV.discover([dusty], NOW).kind, 'dusty');
  assert.equal(PV.discover([archived], NOW).kind, 'archived');
  assert.equal(PV.discover([old], NOW).kind, 'done');
  assert.equal(PV.discover([recent], NOW), null);               // son bir hafta içinde bitenler keşfe girmez
});

test('discover: aynı gün aynı kartı verir, farklı günlerde dağılır', () => {
  const pool = Array.from({ length: 12 }, (_, i) => card({ id: `k${i}`, touchedAt: NOW - 15 * DAY }));
  const first = PV.discover(pool, NOW).card.id;
  assert.equal(PV.discover(pool, NOW + 3 * 60 * 60 * 1000).card.id, first);   // aynı gün, saat farkı önemsiz
  const days = new Set();
  for (let d = 0; d < 10; d += 1) days.add(PV.discover(pool, NOW + d * DAY).card.id);
  assert.ok(days.size > 1);
});

/* ---------- Kart düzenleme (v2.3) ---------- */

const formData = (over = {}) => ({
  title: 'Yeni başlık', reason: 'Yeni sebep', body: 'Not', space: 'Proje', minutes: '25', energy: 'focus',
  due: PV.today(NOW, 5), tags: 'web, vize', examAt: '', unlockAt: '', ...over,
});

test('clampDue: kapsülden önceye ve sınavdan sonraya kalmaz', () => {
  assert.equal(PV.clampDue('2026-12-20'), '2026-12-20');
  assert.equal(PV.clampDue('2026-12-16', '2026-12-30'), '2026-12-30');
  assert.equal(PV.clampDue('2027-01-10', '', '2026-12-31'), '2026-12-31');
});

test('checkCardFields: boş alan, geçmiş sınav, kapsül ve sınav sırası', () => {
  assert.equal(PV.checkCardFields(formData(), NOW), '');
  assert.match(PV.checkCardFields(formData({ title: '   ' }), NOW), /boş olamaz/);
  assert.match(PV.checkCardFields(formData({ reason: '' }), NOW), /boş olamaz/);
  assert.match(PV.checkCardFields(formData({ examAt: PV.today(NOW, -1) }), NOW), /geçmişte/);
  assert.match(PV.checkCardFields(formData({ unlockAt: PV.today(NOW) }), NOW), /yarın ya da sonrası/);
  assert.match(PV.checkCardFields(formData({ unlockAt: PV.today(NOW, 9), examAt: PV.today(NOW, 8) }), NOW), /sınav gününden önce/);
});

test('checkCardFields: düzenlerken değişmeyen eski tarihler hata sayılmaz, değişirse sayılır', () => {
  const old = card({ examAt: PV.today(NOW, -2), unlockAt: PV.today(NOW, -4) });
  assert.equal(PV.checkCardFields(formData({ examAt: old.examAt, unlockAt: old.unlockAt }), NOW, old), '');
  assert.match(PV.checkCardFields(formData({ examAt: PV.today(NOW, -1), unlockAt: old.unlockAt }), NOW, old), /geçmişte/);
  assert.match(PV.checkCardFields(formData({ examAt: old.examAt, unlockAt: PV.today(NOW, -1) }), NOW, old), /yarın ya da sonrası/);
});

test('canEdit: açık kart düzenlenir; kilitli kapsül, arşiv ve bitmiş kart düzenlenmez', () => {
  assert.equal(PV.canEdit(card(), NOW), true);
  assert.equal(PV.canEdit(card({ unlockAt: PV.today(NOW, 7) }), NOW), false);
  assert.equal(PV.canEdit(card({ unlockAt: PV.today(NOW, -1) }), NOW), true);   // kapsül açılınca düzenlenir
  assert.equal(PV.canEdit(card({ archived: true }), NOW), false);
  assert.equal(PV.canEdit(PV.finishCard(card(), { outcome: 'x', repeat: true }, NOW), NOW), false);
});

test('editCard: alanlar güncellenir; kimlik, oluşturulma zamanı ve erteleme hakkı korunur', () => {
  const c = card({ createdAt: NOW - 20 * DAY, touchedAt: NOW - 12 * DAY, snoozes: 1, fileName: 'not.pdf', tags: ['eski'] });
  assert.equal(PV.isDusty(c, NOW), true);
  const out = PV.editCard(c, formData({ title: '  Düzeltilmiş  ' }), NOW);
  assert.equal(out, c);                                  // aynı nesne güncellenir
  assert.equal(c.id, 'a');
  assert.equal(c.title, 'Düzeltilmiş');
  assert.equal(c.reason, 'Yeni sebep');
  assert.equal(c.space, 'Proje');
  assert.equal(c.minutes, 25);
  assert.equal(c.energy, 'focus');
  assert.deepEqual(c.tags, ['web', 'vize']);
  assert.equal(c.createdAt, NOW - 20 * DAY);
  assert.equal(c.snoozes, 1);
  assert.equal(c.fileName, 'not.pdf');                    // belge alanı verilmezse korunur
  assert.equal(c.touchedAt, NOW);
  assert.equal(PV.isDusty(c, NOW), false);                // düzenlemek karta dokunmak sayılır
});

test('editCard: belge adı değişir ya da boşaltılır', () => {
  const c = card({ fileName: 'eski.pdf' });
  PV.editCard(c, formData({ fileName: 'yeni.pdf' }), NOW);
  assert.equal(c.fileName, 'yeni.pdf');
  PV.editCard(c, formData({ fileName: '' }), NOW);
  assert.equal(c.fileName, '');
});

test('editCard: dönüş günü kapsül ve sınav sınırlarına çekilir', () => {
  const c = card();
  PV.editCard(c, formData({ due: PV.today(NOW, 1), unlockAt: PV.today(NOW, 9) }), NOW);
  assert.equal(c.due, PV.today(NOW, 9));
  PV.editCard(c, formData({ due: PV.today(NOW, 20), unlockAt: '', examAt: PV.today(NOW, 10) }), NOW);
  assert.equal(c.due, PV.today(NOW, 10));
});

test('editCard: örnek kart kullanıcının kendi kartı olur', () => {
  const sample = PV.sampleCards(NOW)[0];
  assert.equal(sample.sample, true);
  PV.editCard(sample, formData(), NOW);
  assert.equal(sample.sample, false);
});

test('editCard: boş başlıkla kaydedilmez ve kart değişmez', () => {
  const c = card();
  const before = JSON.stringify(c);
  assert.equal(PV.editCard(c, formData({ title: ' ' }), NOW), null);
  assert.equal(JSON.stringify(c), before);
});

test('editCard: kapsül tarihi koyulan kart kilitlenir, tekrar kartının geçmişi bozulmaz', () => {
  const c = card();
  PV.editCard(c, formData({ unlockAt: PV.today(NOW, 7) }), NOW);
  assert.equal(PV.isLocked(c, NOW), true);
  const done = PV.finishCard(card({ id: 'b' }), { outcome: 'Çıktı', repeat: true }, NOW);
  const step = done.step;
  PV.editCard(done, formData(), NOW);
  assert.equal(done.outcome, 'Çıktı');
  assert.equal(done.repeat, true);
  assert.equal(done.step, step);
});
