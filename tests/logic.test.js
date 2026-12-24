const test = require('node:test');
const assert = require('node:assert/strict');
const PV = require('../logic.js');

// Yerel saatle 15 Aralık 2026, öğlen. Testler saat dilimine bağlı değildir.
const NOW = new Date(2026, 11, 15, 12, 0, 0).getTime();
const DAY = PV.DAY;

function card(over = {}) {
  return PV.normalizeCard({
    id: 'a', title: 'Başlık', reason: 'Sebep', space: 'Ders',
    due: PV.today(NOW, 3), createdAt: NOW, touchedAt: NOW, ...over,
  }, NOW);
}

// Dönüş günü `days` gün önce geçmiş ve o günden beri açılmamış kart
const overdue = (days, over = {}) => card({ due: PV.today(NOW, -days), createdAt: NOW - days * DAY, touchedAt: NOW - days * DAY, ...over });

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

test('solma: dönüş gününden sonra günler geçtikçe artar, 10 günde tavan', () => {
  assert.equal(PV.fadeRatio(overdue(0), NOW), 0);
  assert.equal(PV.fadeRatio(overdue(5), NOW), 0.5);
  assert.equal(PV.fadeRatio(overdue(40), NOW), 1);
});

test('Tozlu Raf: dönüş gününden 10 gün sonra tozlanır, 30 gün sonra arşivlenir', () => {
  const fresh = overdue(9);
  const dusty = overdue(10, { id: 'b' });
  const old = overdue(30, { id: 'c' });
  assert.equal(PV.isDusty(fresh, NOW), false);
  assert.equal(PV.isDusty(dusty, NOW), true);
  const cards = [fresh, dusty, old];
  assert.equal(PV.archiveStale(cards, NOW), 1);
  assert.equal(old.archived, true);
  assert.equal(dusty.archived, false);
});

test('Tozlu Raf: "Tozunu al" sayaçı sıfırlar, arşivden geri alınır', () => {
  const c = overdue(12);
  PV.touch(c, NOW);
  assert.equal(PV.isDusty(c, NOW), false);
  const a = overdue(31, { id: 'x' });
  PV.archiveStale([a], NOW);
  assert.equal(a.archived, true);
  PV.restore(a, NOW);
  assert.equal(a.archived, false);
  assert.equal(PV.isDusty(a, NOW), false);
});

test('ileri tarihli kart günü gelene kadar tozlanmaz, arşivlenmez ve o gün bekleyenlerde çıkar', () => {
  for (const days of [7, 14, 40, 200]) {
    const c = card({ due: PV.today(NOW, days) });
    const before = NOW + (days - 1) * DAY;
    const that = NOW + days * DAY;
    assert.equal(PV.archiveStale([c], before), 0);
    assert.equal(PV.isDusty(c, before), false);
    assert.equal(PV.dueList([c], before).length, 0);
    assert.equal(PV.archiveStale([c], that), 0);
    assert.deepEqual(PV.dueList([c], that).map((x) => x.id), ['a'], `${days} gün sonrası`);
  }
});

test('rescueArchived: eski sürümün günü gelmeden arşivlediği kart açılışta geri gelir', () => {
  const early = { id: 'e', title: 't', reason: 'r', due: PV.today(NOW, 20), createdAt: NOW - 35 * DAY, touchedAt: NOW - 35 * DAY, archived: true, archivedAt: NOW - 5 * DAY };
  const stale = { ...early, id: 's', due: PV.today(NOW, -32) };
  const [a, b] = PV.migrate({ version: 2, cards: [early, stale] }, NOW).cards;
  assert.equal(a.archived, false);
  assert.equal('archivedAt' in a, false);
  assert.equal(b.archived, true);                          // gerçekten unutulmuş kart arşivde kalır
});

test('normalizeCard: kaldırılan alanlar atılır, zaman kapsülü açılış gününde dönen normal karta çevrilir', () => {
  const c = card({ minutes: 45, energy: 'focus', unlockAt: PV.today(NOW, 9), body: 'içerik', due: PV.today(NOW, 2) });
  assert.equal(c.due, PV.today(NOW, 9));
  assert.equal(c.body, 'içerik');
  for (const key of ['minutes', 'energy', 'unlockAt']) assert.equal(key in c, false, key);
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

test('erteleme: yalnızca günü gelince; seçilen gün kadar öteler, sayar, sınavı aşmaz', () => {
  const c = card({ due: PV.today(NOW) });
  assert.equal(PV.snooze(c, 3, NOW), true);
  assert.equal(c.due, PV.today(NOW, 3));
  assert.equal(PV.snooze(c, 1, NOW), false);               // artık günü gelmedi
  for (let i = 1; i <= 3; i += 1) assert.equal(PV.snooze(c, 1, NOW + (i + 2) * DAY), true);
  assert.equal(c.snoozes, 4);
  const exam = card({ due: PV.today(NOW), examAt: PV.today(NOW, 4) });
  PV.snooze(exam, 7, NOW);
  assert.equal(exam.due, PV.today(NOW, 4));
  const past = card({ due: PV.today(NOW), examAt: PV.today(NOW, -4) });
  PV.snooze(past, 7, NOW);
  assert.equal(past.due, PV.today(NOW, 7));                // geçmiş sınav sınır koymaz
});

test('needsAnswer: günü gelen açık kart sorar; bugün açılan, ileri tarihli, biten ve arşivdeki sormaz', () => {
  assert.equal(PV.needsAnswer(overdue(0, { touchedAt: NOW - 3 * DAY }), NOW), true);
  assert.equal(PV.needsAnswer(overdue(12), NOW), true);
  assert.equal(PV.needsAnswer(card({ touchedAt: NOW - 3 * DAY }), NOW), false);
  const looked = PV.touch(overdue(2), NOW);
  assert.equal(PV.needsAnswer(looked, NOW), false);
  assert.equal(PV.needsAnswer(looked, NOW + DAY), true);   // bitmediyse ertesi gün yeniden sorar
  assert.equal(PV.needsAnswer(overdue(2, { archived: true }), NOW), false);
  assert.equal(PV.needsAnswer(PV.finishCard(overdue(2), { outcome: 'x', repeat: true }, NOW - 2 * DAY), NOW), false);
});

test('dropCard: arşive kalkar, kayıt ve açılış sonrası orada kalır, önerilmez; geri alınabilir', () => {
  const c = PV.dropCard(overdue(1), NOW);
  const back = PV.migrate(JSON.parse(JSON.stringify({ version: 2, cards: [c] })), NOW).cards[0];
  assert.equal(back.archived, true);
  assert.equal(back.dropped, true);
  assert.equal(PV.discover([back], NOW), null);
  PV.restore(back, NOW);
  assert.equal(back.archived, false);
  assert.equal('dropped' in back, false);
});

test('groups: bölümler ve alan filtresi', () => {
  const all = [card({ id: '1' }), card({ id: '2', space: 'Proje' }), overdue(11, { id: '3' }), card({ id: '4', archived: true })];
  const g = PV.groups(all, { now: NOW });
  assert.deepEqual(g.list.map((c) => c.id).sort(), ['1', '2']);
  assert.deepEqual(g.dusty.map((c) => c.id), ['3']);
  assert.deepEqual(g.archived.map((c) => c.id), ['4']);
  assert.deepEqual(PV.groups(all, { space: 'Proje', now: NOW }).list.map((c) => c.id), ['2']);
});

test('groups: günü gelen ve en uzun süredir açılmayan önce', () => {
  const a = card({ id: 'a', due: PV.today(NOW, 2) });
  const b = card({ id: 'b', due: PV.today(NOW, -1) });
  const c = card({ id: 'c', due: PV.today(NOW, -1), touchedAt: NOW - 3 * DAY });
  const order = PV.groups([a, b, c], { now: NOW }).list.map((x) => x.id);
  assert.deepEqual(order, ['c', 'b', 'a']);
});

test('dueList: bugün, gecikmiş ve tekrar kartları; ileri tarihli, bitmiş ve tozlu kart girmez', () => {
  const done = PV.finishCard(card({ id: '3' }), { outcome: 'x', repeat: false }, NOW - DAY);
  const rev = PV.finishCard(card({ id: '4' }), { outcome: 'x', repeat: true }, NOW - 2 * DAY);   // dün tekrar günüydü
  const all = [card({ id: '1', due: PV.today(NOW) }), card({ id: '2', due: PV.today(NOW, 4) }), done, rev, overdue(12, { id: '5' })];
  assert.deepEqual(PV.dueList(all, NOW).map((c) => c.id), ['4', '1']);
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

test('suggest: alan önerisi', () => {
  assert.deepEqual(PV.suggest({}), { space: null });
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
    id: '../../x', title: 'T'.repeat(200), reason: 'r', space: 'Bilinmeyen', due: 'yarın', snoozes: 99999, body: 5,
  }, NOW);
  assert.equal(c.title.length, 80);
  assert.equal(c.space, 'Bilinmeyen');                   // özel alan adı geçerlidir; listede yoksa reconcileSpaces ekler
  assert.equal(PV.normalizeCard({ title: 't', reason: 'r', space: 5 }, NOW).space, '');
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
  assert.equal(r1.cards[0].due, '2026-12-20');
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
  assert.equal(s.length, 4);
  assert.ok(s.every((c) => c.sample === true));
  const g = PV.groups(s, { now: NOW });
  assert.ok(g.list.length === 3);       // normal + günü gelen + tekrar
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

test('etiketle arama: #etiket ve düz kelime', () => {
  const a = card({ id: 'a', title: 'Bir', tags: ['react', 'web'] });
  const b = card({ id: 'b', title: 'İki', tags: ['sql'] });
  const all = [a, b];
  assert.deepEqual(PV.search(all, '#react', NOW).map((c) => c.id), ['a']);
  assert.deepEqual(PV.search(all, '#re', NOW).map((c) => c.id), ['a']);       // önek
  assert.deepEqual(PV.search(all, 'sql', NOW).map((c) => c.id), ['b']);        // düz kelime etiketi de bulur
  assert.deepEqual(PV.search(all, '#web #react', NOW).map((c) => c.id), ['a']);
  assert.equal(PV.search(all, '#', NOW).length, 2);                            // tek başına # yoksayılır
});

test('allTags: sayıya göre sıralar, arşivi saymaz', () => {
  const cards = [
    card({ id: '1', tags: ['a', 'b'] }), card({ id: '2', tags: ['b'] }),
    card({ id: '3', tags: ['z'], archived: true }),
  ];
  assert.deepEqual(PV.allTags(cards), [{ tag: 'b', count: 2 }, { tag: 'a', count: 1 }]);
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
  const spaces = PV.defaultSpaces();
  assert.equal(PV.bulkSetSpace(cards, ['1', '3', 'yok'], 'Siber', spaces), 2);
  assert.deepEqual(cards.map((c) => c.space), ['Siber', 'Ders', 'Siber']);
  assert.equal(PV.bulkSetSpace(cards, ['1'], 'Geçersiz', spaces), 0);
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
  const gone = card({ id: 'g1', archived: true });
  const { text, count } = PV.buildIcs([open, late, rev, gone], NOW);
  assert.equal(count, 4);                                  // 3 kart + 1 sınav günü
  assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
  const flat = unfold(text);
  assert.match(flat, /SUMMARY:Saklıca: Açık\\; kart\\, virgüllü/);
  assert.match(flat, /DTSTART;VALUE=DATE:20261217/);         // due = bugün + 2
  assert.match(flat, /DTEND;VALUE=DATE:20261218/);
  assert.match(flat, /UID:o2@pocketvault[\s\S]*?DTSTART;VALUE=DATE:20261215/); // gecikmiş: bugüne çekilir
  assert.match(flat, /SUMMARY:Tekrar: Tekrar kartı/);
  assert.match(flat, /SUMMARY:Sınav günü/);
  assert.doesNotMatch(flat, /UID:g1@/);                   // arşivlenen yok
  assert.equal((text.match(/BEGIN:VEVENT/g) || []).length, 4);
  assert.equal((text.match(/END:VEVENT/g) || []).length, 4);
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
  // Paylaş menüsü: link çoğu zaman text içinde gelir
  assert.deepEqual(PV.parseShare('?title=Makale&text=https%3A%2F%2Fa.com%2Fx'), { title: 'Makale', body: 'https://a.com/x' });
  assert.deepEqual(PV.parseShare('?text=G%C3%BCzel%20yaz%C4%B1%20https%3A%2F%2Fa.com%2Fx'), { title: 'Güzel yazı', body: 'https://a.com/x' });
  assert.deepEqual(PV.parseShare('?text=Yaln%C4%B1zca%20bir%20not'), { title: 'Yalnızca bir not', body: 'Yalnızca bir not' });
  assert.equal(PV.parseShare(`?text=${'a'.repeat(6000)}`).body.length, 5000);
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

test('discover: aday yoksa null, ileri tarihli ve taze kart aday olmaz', () => {
  assert.equal(PV.discover([], NOW), null);
  const fresh = card({ id: 'taze', touchedAt: NOW - 2 * DAY });
  const future = card({ id: 'ileri', due: PV.today(NOW, 14), touchedAt: NOW - 40 * DAY });
  assert.equal(PV.discover([fresh, future], NOW), null);
});

test('discover: Tozlu Raf, arşiv ve eski bitmiş kartlardan seçer', () => {
  const dusty = overdue(12, { id: 'toz' });
  const archived = card({ id: 'arsiv', archived: true, archivedAt: NOW - DAY });
  const old = PV.finishCard(card({ id: 'bitti' }), { outcome: 'Bir şey öğrendim', repeat: false }, NOW - 10 * DAY);
  const recent = PV.finishCard(card({ id: 'yeni-bitti' }), { outcome: 'Yeni', repeat: false }, NOW - 2 * DAY);
  assert.equal(PV.discover([dusty], NOW).kind, 'dusty');
  assert.equal(PV.discover([archived], NOW).kind, 'archived');
  assert.equal(PV.discover([old], NOW).kind, 'done');
  assert.equal(PV.discover([recent], NOW), null);               // son bir hafta içinde bitenler keşfe girmez
});

test('discover: aynı gün aynı kartı verir, farklı günlerde dağılır', () => {
  const pool = Array.from({ length: 12 }, (_, i) => overdue(15, { id: `k${i}` }));
  const first = PV.discover(pool, NOW).card.id;
  assert.equal(PV.discover(pool, NOW + 3 * 60 * 60 * 1000).card.id, first);   // aynı gün, saat farkı önemsiz
  const days = new Set();
  for (let d = 0; d < 10; d += 1) days.add(PV.discover(pool, NOW + d * DAY).card.id);
  assert.ok(days.size > 1);
});

/* ---------- Kart düzenleme (v2.3) ---------- */

const formData = (over = {}) => ({
  title: 'Yeni başlık', reason: 'Yeni sebep', body: 'Not', space: 'Proje',
  due: PV.today(NOW, 5), tags: 'web, vize', examAt: '', ...over,
});

test('clampDue: dönüş günü sınavdan sonraya kalmaz', () => {
  assert.equal(PV.clampDue('2026-12-20'), '2026-12-20');
  assert.equal(PV.clampDue('2027-01-10', '2026-12-31'), '2026-12-31');
});

test('checkCardFields: boş alan ve geçmiş sınav', () => {
  assert.equal(PV.checkCardFields(formData(), NOW), '');
  assert.match(PV.checkCardFields(formData({ title: '   ' }), NOW), /boş olamaz/);
  assert.match(PV.checkCardFields(formData({ reason: '' }), NOW), /boş olamaz/);
  assert.match(PV.checkCardFields(formData({ examAt: PV.today(NOW, -1) }), NOW), /geçmişte/);
});

test('checkCardFields: düzenlerken değişmeyen eski sınav tarihi hata sayılmaz, değişirse sayılır', () => {
  const old = card({ examAt: PV.today(NOW, -2) });
  assert.equal(PV.checkCardFields(formData({ examAt: old.examAt }), NOW, old), '');
  assert.match(PV.checkCardFields(formData({ examAt: PV.today(NOW, -1) }), NOW, old), /geçmişte/);
});

test('canEdit: açık kart düzenlenir; arşiv ve bitmiş kart düzenlenmez', () => {
  assert.equal(PV.canEdit(card()), true);
  assert.equal(PV.canEdit(card({ archived: true })), false);
  assert.equal(PV.canEdit(PV.finishCard(card(), { outcome: 'x', repeat: true }, NOW)), false);
});

test('editCard: alanlar güncellenir; kimlik, oluşturulma zamanı ve erteleme hakkı korunur', () => {
  const c = card({ createdAt: NOW - 20 * DAY, touchedAt: NOW - 12 * DAY, due: PV.today(NOW, -12), snoozes: 1, fileName: 'not.pdf', tags: ['eski'] });
  assert.equal(PV.isDusty(c, NOW), true);
  const out = PV.editCard(c, formData({ title: '  Düzeltilmiş  ' }), NOW);
  assert.equal(out, c);                                  // aynı nesne güncellenir
  assert.equal(c.id, 'a');
  assert.equal(c.title, 'Düzeltilmiş');
  assert.equal(c.reason, 'Yeni sebep');
  assert.equal(c.space, 'Proje');
  assert.equal(c.due, PV.today(NOW, 5));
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

test('editCard: dönüş günü sınav gününe çekilir', () => {
  const c = card();
  PV.editCard(c, formData({ due: PV.today(NOW, 20), examAt: PV.today(NOW, 10) }), NOW);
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

test('editCard: tekrar kartının geçmişi bozulmaz', () => {
  const done = PV.finishCard(card({ id: 'b' }), { outcome: 'Çıktı', repeat: true }, NOW);
  const step = done.step;
  PV.editCard(done, formData(), NOW);
  assert.equal(done.outcome, 'Çıktı');
  assert.equal(done.repeat, true);
  assert.equal(done.step, step);
});

/* ---------- Kullanıcının kendi alanları (v2.3) ---------- */

test('defaultSpaces: beş başlangıç alanı, her çağrıda yeni kopya', () => {
  const a = PV.defaultSpaces();
  assert.deepEqual(a.map((s) => s.name), ['Ders', 'Proje', 'Kişisel', 'İlham', 'Siber']);
  a[0].name = 'Değişti';
  assert.equal(PV.defaultSpaces()[0].name, 'Ders');
  assert.ok(a.every((s) => PV.SPACE_COLORS.includes(s.color) && PV.SPACE_ICONS.includes(s.icon)));
  assert.equal(PV.MAX_SPACES, 8);
});

test('normalizeSpaces: bozuk listeyi düzeltir, ad tekrarını ve sınırı uygular', () => {
  assert.deepEqual(PV.normalizeSpaces(undefined).map((s) => s.name), ['Ders', 'Proje', 'Kişisel', 'İlham', 'Siber']);
  assert.deepEqual(PV.normalizeSpaces([]).map((s) => s.name).length, 5);          // boşsa varsayılanlar
  const out = PV.normalizeSpaces([
    { name: '  Okul   işleri ', color: 'blue', icon: 'book' },
    { name: 'okul işleri', color: 'green', icon: 'code' },                       // aynı ad (harf büyüklüğü önemsiz)
    { name: 'A'.repeat(50), color: 'pembe', icon: 'ejderha' },                   // geçersiz renk ve simge
    { name: '' }, null, 5,
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].name, 'Okul işleri');
  assert.equal(out[1].name.length, PV.MAX_SPACE_NAME);
  assert.ok(PV.SPACE_COLORS.includes(out[1].color));
  assert.equal(out[1].icon, 'star');
  const many = PV.normalizeSpaces(Array.from({ length: 20 }, (_, i) => ({ name: `Alan ${i}` })));
  assert.equal(many.length, PV.MAX_SPACES);
});

test('addSpace: ekler; boş ad, aynı ad ve sekizinci sınırı reddeder', () => {
  const spaces = PV.defaultSpaces();
  const r = PV.addSpace(spaces, { name: ' Spor ', color: 'teal', icon: 'dumbbell' });
  assert.equal(r.ok, true);
  assert.deepEqual(spaces[5], { name: 'Spor', color: 'teal', icon: 'dumbbell' });
  assert.match(PV.addSpace(spaces, { name: '   ' }).error, /boş olamaz/);
  assert.match(PV.addSpace(spaces, { name: 'spor' }).error, /zaten var/);
  assert.match(PV.addSpace(spaces, { name: 'İLHAM' }).error, /zaten var/);       // Türkçe büyük/küçük harf
  PV.addSpace(spaces, { name: 'Yedinci' });
  PV.addSpace(spaces, { name: 'Sekizinci' });
  assert.equal(spaces.length, 8);
  assert.match(PV.addSpace(spaces, { name: 'Dokuzuncu' }).error, /En fazla 8/);
  assert.equal(spaces.length, 8);
});

test('updateSpace: ad değişince bütün kartlar (bitenler ve arşivdekiler dahil) yeni adı alır', () => {
  const spaces = PV.defaultSpaces();
  const done = PV.finishCard(card({ id: 'b', space: 'Ders' }), { outcome: 'x', repeat: false }, NOW);
  const cards = [card({ id: 'a', space: 'Ders' }), done, card({ id: 'c', space: 'Ders', archived: true }), card({ id: 'd', space: 'Proje' })];
  const r = PV.updateSpace(spaces, cards, 'Ders', { name: 'Okul', color: 'teal', icon: 'briefcase' });
  assert.deepEqual(r, { ok: true, moved: 3 });
  assert.deepEqual(cards.map((c) => c.space), ['Okul', 'Okul', 'Okul', 'Proje']);
  assert.deepEqual(spaces[0], { name: 'Okul', color: 'teal', icon: 'briefcase' });
  // yalnızca renk ve simge değişirse kart sayısı değişmez
  assert.equal(PV.updateSpace(spaces, cards, 'Okul', { name: 'Okul', color: 'rose', icon: 'heart' }).moved, 0);
  assert.equal(spaces[0].color, 'rose');
});

test('updateSpace: başka alanın adını alamaz; kendi adını (büyük/küçük harf değişse bile) tutabilir', () => {
  const spaces = PV.defaultSpaces();
  const cards = [card({ space: 'Ders' })];
  assert.match(PV.updateSpace(spaces, cards, 'Ders', { name: 'proje' }).error, /zaten var/);
  assert.equal(spaces[0].name, 'Ders');
  assert.equal(cards[0].space, 'Ders');
  assert.equal(PV.updateSpace(spaces, cards, 'Ders', { name: 'DERS' }).ok, true);
  assert.equal(cards[0].space, 'DERS');
  assert.match(PV.updateSpace(spaces, cards, 'Yok', { name: 'x' }).error, /bulunamadı/);
});

test('removeSpace: kartlar seçilen alana taşınır, kart kaybolmaz; son alan silinemez', () => {
  const spaces = PV.defaultSpaces();
  const cards = [card({ id: 'a', space: 'Siber' }), card({ id: 'b', space: 'Siber' }), card({ id: 'c', space: 'Ders' })];
  assert.match(PV.removeSpace(spaces, cards, 'Siber', '').error, /taşınacağı/);   // kart varken hedef şart
  assert.match(PV.removeSpace(spaces, cards, 'Siber', 'Siber').error, /taşınacağı/);
  assert.equal(spaces.length, 5);
  assert.deepEqual(PV.removeSpace(spaces, cards, 'Siber', 'Proje'), { ok: true, moved: 2 });
  assert.deepEqual(cards.map((c) => c.space), ['Proje', 'Proje', 'Ders']);
  assert.equal(spaces.some((s) => s.name === 'Siber'), false);
  assert.equal(PV.removeSpace(spaces, cards, 'İlham').ok, true);                  // boş alan hedefsiz silinir
  const one = [{ name: 'Tek', color: 'blue', icon: 'star' }];
  assert.match(PV.removeSpace(one, [], 'Tek').error, /En az bir alan/);
});

test('moveSpace: sıra değişir, uçlarda durur', () => {
  const spaces = PV.defaultSpaces();
  assert.equal(PV.moveSpace(spaces, 'Proje', -1), true);
  assert.deepEqual(spaces.map((s) => s.name).slice(0, 2), ['Proje', 'Ders']);
  assert.equal(PV.moveSpace(spaces, 'Proje', -1), false);
  assert.equal(PV.moveSpace(spaces, 'Siber', 1), false);
  assert.equal(PV.moveSpace(spaces, 'Yok', 1), false);
});

test('suggest: alan listesi verilirse öneri kullanıcının alan adına çevrilir', () => {
  const spaces = PV.defaultSpaces();
  PV.updateSpace(spaces, [], 'Siber', { name: 'Güvenlik', color: 'purple', icon: 'shield' });
  assert.equal(PV.suggest({ title: 'CVE-2024 ve SQL injection' }, spaces).space, 'Güvenlik');
  PV.removeSpace(spaces, [], 'Güvenlik');
  assert.equal(PV.suggest({ title: 'CVE-2024 ve SQL injection' }, spaces).space, null);
  assert.equal(PV.suggest({ reason: 'Vize haftası' }, spaces).space, 'Ders');
});

test('resolveSpace: öneri adı değişmiş alana simgesiyle ulaşır, yoksa öneri yapılmaz', () => {
  const spaces = PV.defaultSpaces();
  assert.equal(PV.resolveSpace(spaces, 'Siber'), 'Siber');
  PV.updateSpace(spaces, [], 'Siber', { name: 'Güvenlik', color: 'purple', icon: 'shield' });
  assert.equal(PV.resolveSpace(spaces, 'Siber'), 'Güvenlik');                    // aynı simge
  PV.updateSpace(spaces, [], 'Güvenlik', { name: 'Güvenlik', color: 'purple', icon: 'heart' });
  assert.equal(PV.resolveSpace(spaces, 'Siber'), null);
  assert.equal(PV.resolveSpace(spaces, null), null);
});

test('reconcileSpaces: listede olmayan alan adı yer varsa eklenir, yoksa ilk alana düşer', () => {
  const spaces = PV.defaultSpaces();
  const cards = [card({ id: 'a', space: 'ders' }), card({ id: 'b', space: 'Spor' }), card({ id: 'c', space: '' })];
  const r = PV.reconcileSpaces(spaces, cards);
  assert.deepEqual(r, { added: 1, moved: 1 });
  assert.deepEqual(cards.map((c) => c.space), ['Ders', 'Spor', 'Ders']);
  assert.equal(spaces[5].name, 'Spor');
  const full = Array.from({ length: 8 }, (_, i) => ({ name: `A${i}`, color: 'blue', icon: 'star' }));
  const extra = [card({ space: 'Dokuzuncu' })];
  PV.reconcileSpaces(full, extra);
  assert.equal(full.length, 8);
  assert.equal(extra[0].space, 'A0');
});

test('reconcileSpaces: silinmiş varsayılan alan kendi simgesiyle geri gelir', () => {
  const spaces = PV.defaultSpaces().filter((s) => s.name !== 'Siber');
  const cards = [card({ space: 'siber' })];
  PV.reconcileSpaces(spaces, cards);
  assert.equal(cards[0].space, 'Siber');
  assert.deepEqual(spaces[spaces.length - 1], { name: 'Siber', color: 'purple', icon: 'shield' });
});

test('mergeSpaces: yedekten gelen alanlar yer varsa eklenir, aynı ad tekrarlanmaz', () => {
  const spaces = PV.defaultSpaces();
  const added = PV.mergeSpaces(spaces, [{ name: 'ders', color: 'rose', icon: 'star' }, { name: 'Spor', color: 'teal', icon: 'dumbbell' }]);
  assert.equal(added, 1);
  assert.equal(spaces.length, 6);
  assert.equal(spaces[5].name, 'Spor');
});

test('migrate: alan listesi okunur; eski biçimler varsayılan alanlarla gelir; bilinmeyen alan adı kurtarılır', () => {
  const plain = PV.migrate([{ id: 'a', title: 't', reason: 'r', space: 'Ders' }], NOW);
  assert.equal(plain.spaces.length, 5);
  const custom = PV.migrate({
    version: 2,
    spaces: [{ name: 'Okul', color: 'blue', icon: 'book' }, { name: 'Ev', color: 'green', icon: 'home' }],
    cards: [{ id: 'a', title: 't', reason: 'r', space: 'Okul' }, { id: 'b', title: 't2', reason: 'r', space: 'Eski alan' }],
  }, NOW);
  assert.deepEqual(custom.spaces.map((s) => s.name), ['Okul', 'Ev', 'Eski alan']);
  assert.deepEqual(custom.cards.map((c) => c.space), ['Okul', 'Eski alan']);
  assert.equal(PV.migrate('bozuk', NOW).spaces.length, 5);
});

/* ---------- Nerede Kalmıştım? (v2.4) ---------- */

test('normalizeCard: son durum ve sıradaki adım temizlenir, sınırlanır, yoksa boş kalır', () => {
  const base = { title: 't', reason: 'r' };
  const plain = PV.normalizeCard(base, NOW);
  assert.equal(plain.lastState, '');
  assert.equal(plain.nextStep, '');
  const c = PV.normalizeCard({ ...base, lastState: '  Giriş   bölümü\nbitti ', nextStep: 'x'.repeat(500) }, NOW);
  assert.equal(c.lastState, 'Giriş bölümü bitti');
  assert.equal(c.nextStep.length, PV.MAX_NOTE);
  assert.equal(PV.normalizeCard({ ...base, lastState: 5, nextStep: null }, NOW).lastState, '');
});

test('editCard: son durum ve sıradaki adım güncellenir; verilmezse eskisi korunur', () => {
  const c = card({ id: 'p', lastState: 'eski', nextStep: 'eski adım' });
  const data = { title: c.title, reason: c.reason, body: '', space: c.space, due: c.due, examAt: '', tags: '' };
  PV.editCard(c, data, NOW);
  assert.equal(c.lastState, 'eski');
  assert.equal(c.nextStep, 'eski adım');
  PV.editCard(c, { ...data, lastState: 'yeni durum', nextStep: '' }, NOW);
  assert.equal(c.lastState, 'yeni durum');
  assert.equal(c.nextStep, '');                       // boş yazılırsa temizlenir
});

test('resumeList: yalnızca notu olan açık kartlar, en son dokunulan başta; biten, arşivdeki girmez', () => {
  const cards = [
    card({ id: 'a', lastState: 'bir', touchedAt: NOW - 3 * DAY }),
    card({ id: 'b', nextStep: 'iki', touchedAt: NOW - DAY }),
    card({ id: 'c' }),                                                                   // notu yok
    card({ id: 'e', lastState: 'arşiv', archived: true }),
    PV.finishCard(card({ id: 'f', lastState: 'bitti' }), { outcome: 'x', repeat: true }, NOW),   // tekrar bekliyor
    card({ id: 'g', lastState: 'üç', touchedAt: NOW - 2 * DAY }),
    card({ id: 'h', lastState: 'dört', touchedAt: NOW - 9 * DAY }),
  ];
  assert.deepEqual(PV.resumeList(cards).map((c) => c.id), ['b', 'g', 'a']);
  assert.deepEqual(PV.resumeList(cards, 10).map((c) => c.id), ['b', 'g', 'a', 'h']);
  assert.deepEqual(PV.resumeList([]), []);
});

test('search: son durum ve sıradaki adım aranır', () => {
  const cards = [
    card({ id: 'a', title: 'Proje', lastState: 'giriş sayfası bitti', nextStep: 'form doğrulaması yaz' }),
    card({ id: 'b', title: 'Diğer', nextStep: 'başka' }),
  ];
  assert.deepEqual(PV.search(cards, 'doğrulaması', NOW).map((c) => c.id), ['a']);
  assert.deepEqual(PV.search(cards, 'sayfası', NOW).map((c) => c.id), ['a']);
});

test('discover: skip ile sıradaki aday gelir, sona gelince başa döner; total aday sayısıdır', () => {
  const pool = ['a', 'b', 'c'].map((id) => overdue(12, { id }));
  const ids = [0, 1, 2].map((n) => PV.discover(pool, NOW, n).card.id);
  assert.equal(new Set(ids).size, 3);                              // her basışta farklı kart
  assert.equal(PV.discover(pool, NOW, 3).card.id, ids[0]);         // döngü
  assert.equal(PV.discover(pool, NOW, 0).total, 3);
  assert.equal(PV.discover(pool, NOW, -1).card.id, ids[2]);        // bozuk değer bile geçerli karta düşer
  assert.equal(PV.discover([pool[0]], NOW, 5).total, 1);
});

/* ---------- Bağlantılar, biten kart düzenleme (v2.5) ---------- */

test('normalizeCard: bağlantılar temizlenir (biçim, tekrar, kendine bağlantı, üst sınır)', () => {
  const base = { id: 'a', title: 't', reason: 'r' };
  assert.deepEqual(PV.normalizeCard(base, NOW).links, []);
  const c = PV.normalizeCard({ ...base, links: ['b', 'b', 'a', '../x', 5, null, 'c-1'] }, NOW);
  assert.deepEqual(c.links, ['b', 'c-1']);
  const many = PV.normalizeCard({ ...base, links: Array.from({ length: 20 }, (_, i) => `k${i}`) }, NOW);
  assert.equal(many.links.length, PV.MAX_LINKS);
  assert.deepEqual(PV.normalizeCard({ ...base, links: 'b' }, NOW).links, []);
});

test('migrate: var olmayan karta giden bağlantılar atılır', () => {
  const r = PV.migrate({ version: 2, cards: [
    { id: 'a', title: 't', reason: 'r', links: ['b', 'yok'] },
    { id: 'b', title: 't2', reason: 'r' },
  ] }, NOW);
  assert.deepEqual(r.cards[0].links, ['b']);
});

test('pruneLinks ve unlinkCards: silinen kartın bağlantıları temizlenir', () => {
  const cards = [card({ id: 'a', links: ['b', 'c'] }), card({ id: 'b', links: ['c'] }), card({ id: 'c' })];
  assert.equal(PV.unlinkCards(cards, ['c']), 2);
  assert.deepEqual(cards.map((c) => c.links), [['b'], [], []]);
  const dangling = [card({ id: 'a', links: ['b', 'x'] }), card({ id: 'b' })];
  assert.equal(PV.pruneLinks(dangling), 1);
  assert.deepEqual(dangling[0].links, ['b']);
});

test('relatedCards: bağlantı iki yönlüdür, tekrar ve silinmiş kart yoktur', () => {
  const cards = [card({ id: 'a', links: ['b', 'ghost'] }), card({ id: 'b' }), card({ id: 'c', links: ['a', 'b'] })];
  assert.deepEqual(PV.relatedCards(cards[0], cards).map((c) => c.id), ['b', 'c']);       // a->b ve c->a
  assert.deepEqual(PV.relatedCards(cards[1], cards).map((c) => c.id), ['a', 'c']);       // b'yi a ve c bağlıyor
  assert.deepEqual(PV.relatedCards(card({ id: 'z' }), cards), []);
});

test('linkCandidates: kendisi, seçilenler çıkmaz; ada ve etikete göre aranır', () => {
  const cards = [
    card({ id: 'a', title: 'Türev kuralları', touchedAt: NOW - DAY }),
    card({ id: 'b', title: 'İntegral', tags: ['analiz'], touchedAt: NOW }),
    card({ id: 'd', title: 'Analiz notu', touchedAt: NOW - 2 * DAY }),
  ];
  assert.deepEqual(PV.linkCandidates(cards, { selfId: 'a' }).map((c) => c.id), ['b', 'd']);
  assert.deepEqual(PV.linkCandidates(cards, { selfId: 'a', chosen: ['b'] }).map((c) => c.id), ['d']);
  assert.deepEqual(PV.linkCandidates(cards, { query: 'ANALİZ' }).map((c) => c.id), ['b', 'd']);
});

test('editCard: bağlantılar kaydedilir; verilmezse korunur', () => {
  const c = card({ id: 'a', links: ['b'] });
  const data = { title: c.title, reason: c.reason, body: '', space: c.space, due: c.due, examAt: '', tags: '' };
  PV.editCard(c, data, NOW);
  assert.deepEqual(c.links, ['b']);
  PV.editCard(c, { ...data, links: ['x', 'y'] }, NOW);
  assert.deepEqual(c.links, ['x', 'y']);
  PV.editCard(c, { ...data, links: [] }, NOW);
  assert.deepEqual(c.links, []);
});

test('editFinished: biten kart düzenlenir, bitirme zamanı ve tekrar geçmişi korunur', () => {
  const c = PV.finishCard(card({ id: 'f', title: 'Eski başlık' }), { outcome: 'Eski çıktı', repeat: true }, NOW);
  PV.reviewCard(c, true, NOW + DAY);
  const before = { doneAt: c.doneAt, step: c.step, due: c.due, reviews: JSON.stringify(c.reviews), touchedAt: c.touchedAt, repeat: c.repeat };
  assert.equal(PV.canEditFinished(c), true);
  assert.equal(PV.canEditFinished(card()), false);
  const r = PV.editFinished(c, { title: ' Yeni başlık ', reason: 'Yeni sebep', outcome: 'Yeni çıktı', space: 'Proje', tags: '#a, b', links: ['x'] }, NOW + 2 * DAY);
  assert.deepEqual(r, { ok: true });
  assert.deepEqual([c.title, c.reason, c.outcome, c.space, c.tags, c.links], ['Yeni başlık', 'Yeni sebep', 'Yeni çıktı', 'Proje', ['a', 'b'], ['x']]);
  assert.deepEqual({ doneAt: c.doneAt, step: c.step, due: c.due, reviews: JSON.stringify(c.reviews), touchedAt: c.touchedAt, repeat: c.repeat }, before);
});

test('editFinished: boş alanlar reddedilir ve kart değişmez; örnek kart kullanıcının olur', () => {
  const c = PV.finishCard(card({ id: 'f', sample: true }), { outcome: 'çıktı' }, NOW);
  assert.match(PV.editFinished(c, { title: ' ', reason: 'r', outcome: 'o' }).error, /Başlık/);
  assert.match(PV.editFinished(c, { title: 't', reason: 'r', outcome: ' ' }).error, /Ne çıktı/);
  assert.equal(c.outcome, 'çıktı');
  assert.equal(c.sample, true);
  assert.equal(PV.editFinished(c, { title: 'yeni', reason: 'r', outcome: 'o' }).ok, true);
  assert.equal(c.sample, false);
});

