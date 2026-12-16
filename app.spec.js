const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const base = require('@playwright/test');

const { expect } = base;

// Her test sonunda konsolda hata ya da uyarı (CSP ihlalleri dahil) olmamalı.
const test = base.test.extend({
  page: async ({ page }, use) => {
    const problems = [];
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
    page.on('pageerror', (e) => problems.push(String(e)));
    await use(page);
    expect(problems, 'konsol hataları').toEqual([]);
  },
});

const readCards = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pocketvault.v2')).cards);
const day = (page, offset) => page.evaluate((n) => PV.today(Date.now(), n), offset);

// Uygulama ana sayfada açılır; çoğu test kartlar ekranından başlar.
async function openHome(page) {
  await page.goto('/');
  await expect(page.locator('#home-lead')).not.toBeEmpty();
}

async function open(page) {
  await openHome(page);
  await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
  await expect(page.locator('#summary-title')).not.toBeEmpty();
}

async function clearSamples(page) {
  await page.getByRole('button', { name: 'Örnekleri kaldır' }).click();
  await expect(page.locator('#sample-banner')).toBeHidden();
}

async function addCard(page, { title, reason = 'Deneme için', body = '', space = 'Ders', tags = '', exam = '' }) {
  await page.getByRole('button', { name: 'Kart ekle' }).click();
  await page.fill('input[name=title]', title);
  await page.fill('input[name=reason]', reason);
  if (body) await page.fill('textarea[name=body]', body);
  await page.selectOption('select[name=space]', space);
  if (tags) await page.fill('input[name=tags]', tags);
  if (exam) await page.fill('input[name=examAt]', exam);
  await page.getByRole('button', { name: 'Kartı ekle' }).click();
  await expect(page.locator('#card-list > li', { hasText: title })).toBeVisible();
}

test.describe('ilk açılış ve örnek kartlar', () => {
  test('örnek kartlar gelir, kapsülün içeriği ekrana çizilmez', async ({ page }) => {
    await open(page);
    await expect(page.locator('#sample-banner')).toBeVisible();
    await expect(page.locator('#capsules > li')).toHaveCount(1);
    await expect(page.locator('#dusty > li')).toHaveCount(1);
    await expect(page.locator('#card-list > li.review')).toHaveCount(1);
    expect(await page.locator('body').innerText()).not.toContain('Bu dönem her hafta');
  });

  test('örnekleri temizleyince geri gelmez', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await expect(page.locator('#empty')).toContainText('Şimdilik raflar boş');
    await page.reload();
    await expect(page.locator('#sample-banner')).toBeHidden();
    await expect(page.locator('#empty')).toContainText('Şimdilik raflar boş');
  });

  test('sistem koyu moddayken de uygulama açık temada kalır', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'dark' });
    const page = await context.newPage();
    await page.goto('/');
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe('rgb(242, 250, 205)');
    await context.close();
  });
});

test.describe('kart akışı', () => {
  test('tekrar kartı: önce cevap gizli, "Hatırladım" aralığı uzatır', async ({ page }) => {
    await open(page);
    const review = page.locator('#card-list > li.review');
    await expect(review).not.toContainText('Bir bilgiyi 1, 3, 7');
    await review.getByRole('button', { name: 'Cevabı göster' }).click();
    await expect(review).toContainText('Bir bilgiyi 1, 3, 7');
    await review.getByRole('button', { name: 'Hatırladım' }).click();
    const card = (await readCards(page)).find((c) => c.id === 'ornek-tekrar');
    expect(card.step).toBe(1);
    expect(card.due).toBe(await day(page, 3));
  });

  test('"Unuttum" döngüyü başa alır', async ({ page }) => {
    await open(page);
    const review = page.locator('#card-list > li.review');
    await review.getByRole('button', { name: 'Cevabı göster' }).click();
    await review.getByRole('button', { name: 'Unuttum' }).click();
    const card = (await readCards(page)).find((c) => c.id === 'ornek-tekrar');
    expect(card.step).toBe(0);
    expect(card.due).toBe(await day(page, 1));
  });

  test('yeni kart: öneri, etiket, sınav tarihi ve rozetler', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Kart ekle' }).click();
    await page.fill('input[name=title]', 'SQL injection notları');
    await page.fill('input[name=reason]', 'Siber ödevi için');
    await page.fill('textarea[name=body]', 'https://www.youtube.com/watch?v=abc');
    await expect(page.locator('#suggest')).toContainText('Video');
    await page.locator('#suggest').getByRole('button', { name: 'Uygula' }).click();
    await expect(page.locator('input[name=minutes]')).toHaveValue('20');
    await expect(page.locator('select[name=space]')).toHaveValue('Siber');
    await page.fill('input[name=tags]', '#SQL, web');
    await page.fill('input[name=examAt]', await day(page, 10));
    await page.getByRole('button', { name: 'Kartı ekle' }).click();

    const card = page.locator('#card-list > li', { hasText: 'SQL injection' });
    await expect(card.locator('.link .chip')).toHaveText('Video');
    await expect(card.locator('.chip.exam')).toHaveText('Sınava 10 gün');
    await expect(card.getByRole('button', { name: '#sql' })).toBeVisible();
    await card.getByRole('button', { name: '#sql' }).click();
    await expect(page.locator('#list-title')).toContainText('Arama sonuçları (1)');
  });

  test('sınav tarihi geçmişte olamaz, kapsül sınavdan önce açılmalı', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Kart ekle' }).click();
    await page.fill('input[name=title]', 'x');
    await page.fill('input[name=reason]', 'y');
    await page.evaluate(() => { document.querySelector('input[name=examAt]').removeAttribute('min'); });
    await page.fill('input[name=examAt]', await day(page, -2));
    await page.getByRole('button', { name: 'Kartı ekle' }).click();
    await expect(page.locator('#form-error')).toContainText('geçmişte');
    await page.fill('input[name=examAt]', await day(page, 5));
    await page.fill('input[name=unlockAt]', await day(page, 8));
    await page.getByRole('button', { name: 'Kartı ekle' }).click();
    await expect(page.locator('#form-error')).toContainText('sınav gününden önce');
  });

  test('"Yaptım": boş cümle engellenir, tekrar işaretliyse döngü başlar', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Siber kartı', space: 'Siber' });
    await page.locator('#card-list > li', { hasText: 'Siber kartı' }).getByRole('button', { name: 'Yaptım' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.locator('input[type=checkbox]')).toBeChecked();
    await dialog.getByRole('button', { name: 'Bitir' }).click();
    await expect(dialog.locator('.error')).toBeVisible();
    await dialog.locator('textarea').fill('Parametreli sorgu injection’ı engeller.');
    await expect(dialog.locator('.error')).toBeHidden();
    await dialog.getByRole('button', { name: 'Bitir' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    // Dialog kapandıktan sonra kayıt bir sonraki görevde yazılır; bu yüzden sonucu bekleyerek okuyoruz
    await expect.poll(async () => (await readCards(page)).find((c) => c.title === 'Siber kartı').repeat).toBe(true);
    const card = (await readCards(page)).find((c) => c.title === 'Siber kartı');
    expect(card.due).toBe(await day(page, 1));
  });

  test('sınav modu: sınavı olan kart varsayılan olarak tekrara girer ve sınavdan sonrasına kalmaz', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    const exam = await day(page, 6);
    await addCard(page, { title: 'Vize konusu', space: 'Kişisel', exam });
    await page.locator('#card-list > li', { hasText: 'Vize konusu' }).getByRole('button', { name: 'Yaptım' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.locator('input[type=checkbox]')).toBeChecked();   // Kişisel alanı ama sınavı var
    await dialog.locator('textarea').fill('Konu özeti');
    await dialog.getByRole('button', { name: 'Bitir' }).click();
    await expect.poll(async () => (await readCards(page)).find((c) => c.title === 'Vize konusu').repeat).toBe(true);
    const card = (await readCards(page)).find((c) => c.title === 'Vize konusu');
    expect(card.due).toBe(await day(page, 1));
    expect(card.due <= exam).toBe(true);
  });

  test('Tozlu Raf: "Tozunu al" kartı geri getirir', async ({ page }) => {
    await open(page);
    await page.locator('#dusty > li').getByRole('button', { name: 'Tozunu al' }).click();
    await expect(page.locator('#dusty-section')).toBeHidden();
  });

  test('arama: tarih ve kelime', async ({ page }) => {
    await open(page);
    await page.fill('#search', 'owasp');
    await expect(page.locator('#card-list > li')).toHaveCount(1);
    await page.fill('#search', '#vize');
    await expect(page.locator('#card-list > li')).toHaveCount(1);
    await page.fill('#search', 'kapsül');       // kilitli kartın başlığı bulunur
    await expect(page.locator('#card-list > li')).toHaveCount(0);
    await page.fill('#search', 'her hafta 3 kartı');  // kilitli kartın içeriği aramada sızmaz
    await expect(page.locator('#empty')).toContainText('uyan kart yok');
  });
});

test.describe('toplu işlem', () => {
  test('alan değiştir, etiket ekle, sil', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    for (const title of ['Birinci', 'İkinci', 'Üçüncü']) await addCard(page, { title });

    await page.locator('#select-toggle').click();
    await expect(page.locator('#bulk-bar')).toBeVisible();
    await page.locator('#card-list > li', { hasText: 'Birinci' }).locator('.pick').check();
    await page.locator('#card-list > li', { hasText: 'İkinci' }).locator('.pick').check();
    await expect(page.locator('#bulk-count')).toHaveText('2 seçili');

    await page.selectOption('#bulk-space', 'Siber');
    await expect(page.locator('#card-list > li', { hasText: 'Birinci' })).toContainText('Siber');
    await expect(page.locator('#card-list > li', { hasText: 'Üçüncü' })).not.toContainText('Siber');

    await page.locator('#bulk-tag').click();
    await page.locator('dialog[open] input').fill('toplu, deneme');
    await page.locator('dialog[open]').getByRole('button', { name: 'Ekle' }).click();
    await expect(page.locator('#card-list > li', { hasText: 'Birinci' }).getByRole('button', { name: '#toplu' })).toBeVisible();

    await page.locator('#bulk-delete').click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Sil' }).click();
    await expect(page.locator('#card-list > li')).toHaveCount(1);
    await expect(page.locator('#card-list > li')).toContainText('Üçüncü');
  });

  test('"Tümünü seç" ve "Bitti"', async ({ page }) => {
    await open(page);
    await page.locator('#select-toggle').click();
    await page.locator('#bulk-all').click();
    await expect(page.locator('#bulk-count')).not.toHaveText('0 seçili');
    await page.locator('#bulk-done').click();
    await expect(page.locator('#bulk-bar')).toBeHidden();
    await expect(page.locator('.pick')).toHaveCount(0);
  });
});

test.describe('hızlı ekleme (yer imi)', () => {
  test('adresteki link ve başlık forma hazır dolar, adres temizlenir', async ({ page }) => {
    await page.goto('/?url=https%3A%2F%2Fexample.com%2Fmakale&title=Harika%20makale');
    await expect(page.locator('#add-form')).toBeVisible();
    await expect(page.locator('input[name=title]')).toHaveValue('Harika makale');
    await expect(page.locator('textarea[name=body]')).toHaveValue('https://example.com/makale');
    await expect(page.locator('input[name=reason]')).toBeFocused();
    expect(new URL(page.url()).search).toBe('');
  });

  test('güvenli olmayan link kabul edilmez', async ({ page }) => {
    await page.goto('/?url=javascript%3Aalert(1)');
    await expect(page.locator('#summary-title')).not.toBeEmpty();
    await expect(page.locator('#add-form')).toBeHidden();
  });

  test('yer imi kodu "Daha fazla" ekranında hazır', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    const href = await page.locator('#bookmarklet').getAttribute('href');
    expect(href.startsWith('javascript:')).toBe(true);
    expect(href).toContain('localhost:4173');
    await page.locator('#bookmarklet').click();                    // bu sayfada tıklamak işe yaramaz, uyarır
    await expect(page.locator('#toast')).toContainText('yer imleri çubuğuna');
  });

  test('dosyadan açılınca (file://) yer imi kapalı ve nedeni yazılı', async ({ page }) => {
    await page.goto(pathToFileURL(path.join(__dirname, '..', 'index.html')).href);
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    await expect(page.locator('#bookmarklet-tools')).toBeHidden();
    await expect(page.locator('#bookmarklet-note')).toContainText('web adresinden');
  });
});

test.describe('takvim ve yedek', () => {
  test('örnek kartlar takvime girmez; kendi kartın girer, başlık gizlenebilir', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    await page.click('#ics-button');
    await expect(page.locator('#ics-status')).toContainText('eklenecek kart yok');

    await page.getByRole('button', { name: 'Kartlar' }).click();
    await clearSamples(page);
    await addCard(page, { title: 'Takvim kartı', exam: await day(page, 7) });
    await page.getByRole('button', { name: 'Daha fazla' }).click();

    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#ics-button')]);
    expect(download.suggestedFilename()).toBe('saklica-takvim.ics');
    const text = fs.readFileSync(await download.path(), 'utf8');
    expect(text).toContain('BEGIN:VCALENDAR');
    expect(text).toContain('SUMMARY:Saklıca: Takvim kartı');
    expect(text).toContain('SUMMARY:Sınav günü');

    await page.check('#ics-hide');
    const [hidden] = await Promise.all([page.waitForEvent('download'), page.click('#ics-button')]);
    const hiddenText = fs.readFileSync(await hidden.path(), 'utf8');
    expect(hiddenText).not.toContain('Takvim kartı');
    expect(hiddenText).toContain('SUMMARY:Saklıca kartı');
  });

  test('yedek: indir, sil, geri yükle (etiket ve sınav tarihi korunur)', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Yedek kartı', tags: 'yedek', exam: await day(page, 9) });
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export-button')]);
    const file = await download.path();
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(data.cards).toHaveLength(1);
    expect(data.cards.some((c) => c.sample)).toBe(false);

    await page.evaluate(() => localStorage.removeItem('pocketvault.v2'));
    await page.reload();
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    await page.setInputFiles('#import-file', file);
    await page.locator('dialog[open]').getByRole('button', { name: 'Yükle' }).click();
    await expect(page.locator('#backup-status')).toContainText('1 kart yüklendi');
    await page.getByRole('button', { name: 'Kartlar' }).click();
    const card = page.locator('#card-list > li', { hasText: 'Yedek kartı' });
    await expect(card.locator('.chip.exam')).toHaveText('Sınava 9 gün');
    await expect(card.getByRole('button', { name: '#yedek' })).toBeVisible();
  });

  test('bozuk yedek dosyası reddedilir', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    await page.setInputFiles('#import-file', { name: 'bozuk.json', mimeType: 'application/json', buffer: Buffer.from('{ bu json değil') });
    await expect(page.locator('#backup-status')).toContainText('okunamadı');
  });

  test('eski (v1) kayıtlar yeni biçime taşınır, eski kayıt silinmez', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('pocketvault.cards', JSON.stringify([
        { id: 'v1a', fileName: '', title: 'Eski kart', reason: 'v1 verisi', body: '', space: 'Ders', minutes: 15, due: '2030-01-01', createdAt: 1, touchedAt: Date.now(), snoozes: 1 },
      ]));
    });
    await page.reload();
    await expect(page.locator('#home-list > li', { hasText: 'Eski kart' })).toHaveCount(1);
    await expect(page.locator('#sample-banner')).toBeHidden();
    const kept = await page.evaluate(() => localStorage.getItem('pocketvault.cards') !== null);
    expect(kept).toBe(true);
    const card = (await readCards(page)).find((c) => c.id === 'v1a');
    expect(card.tags).toEqual([]);
    expect(card.examAt).toBe('');
  });
});

test.describe('haftalık özet', () => {
  test('bitirilen kart ve tekrar sayılır', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Özet kartı', space: 'Siber' });
    await page.locator('#card-list > li', { hasText: 'Özet kartı' }).getByRole('button', { name: 'Yaptım' }).click();
    await page.locator('dialog[open] textarea').fill('Öğrendim');
    await page.locator('dialog[open]').getByRole('button', { name: 'Bitir' }).click();
    await page.getByRole('button', { name: 'Ne çıktı?' }).click();
    await expect(page.locator('#report-stats li').first()).toContainText('1');
    await expect(page.locator('#report-note')).toContainText('Geçen haftaya göre +1');
  });
});

test.describe('ana sayfa ve yeni arayüz', () => {
  test('uygulama ana sayfada açılır: başlık, sayılar, keşif ve alan satırları', async ({ page }) => {
    await openHome(page);
    await expect(page.locator('.hero-title')).toHaveText('Bugün nereden devam ediyoruz?');
    await expect(page.locator('#home-figures li')).toHaveCount(3);
    await expect(page.locator('#home-spaces li')).toHaveCount(5);
    await expect(page.locator('#discover')).toBeVisible();
    await expect(page.locator('#discover-card')).toContainText('React render mantığı');   // örneklerde tek aday: Tozlu Raf kartı
    await expect(page.locator('#home-list > li').first()).toBeVisible();
    await expect(page.locator('#cards-view')).toBeHidden();
  });

  test('keşif kartında "Tozunu al" kartı Tozlu Raf\'tan çıkarır', async ({ page }) => {
    await openHome(page);
    await page.locator('#discover').getByRole('button', { name: 'Tozunu al' }).click();
    await expect(page.locator('#discover')).toBeHidden();
    const react = (await readCards(page)).find((c) => c.id === 'ornek-react');
    expect(Date.now() - react.touchedAt).toBeLessThan(60000);
  });

  test('alan satırı kartlar ekranını o alan süzülmüş açar', async ({ page }) => {
    await openHome(page);
    await page.locator('#home-spaces button', { hasText: 'Siber' }).click();
    await expect(page.locator('#cards-view')).toBeVisible();
    await expect(page.locator('#spaces .space[data-space="Siber"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#card-list > li')).toHaveCount(1);
  });

  test('kısayollar: / aramaya, N yeni karta götürür; yazarken tetiklenmez', async ({ page }) => {
    await openHome(page);
    await page.keyboard.press('/');
    await expect(page.locator('#cards-view')).toBeVisible();
    await expect(page.locator('#search')).toBeFocused();
    await page.keyboard.type('n/n');                           // arama kutusuna yazılan harfler kısayol sayılmaz
    await expect(page.locator('#search')).toHaveValue('n/n');
    await expect(page.locator('#add-form')).toBeHidden();
    await page.locator('#search').blur();
    await page.keyboard.press('n');
    await expect(page.locator('#add-form')).toBeVisible();
    await expect(page.locator('input[name=title]')).toBeFocused();
  });

  test('kart yokken ana sayfada ve kartlarda boş durum yönlendirir', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await expect(page.locator('#empty-art')).toBeVisible();
    await page.getByRole('button', { name: 'Ana sayfa' }).click();
    await expect(page.locator('#discover')).toBeHidden();
    await page.locator('#home-empty').getByRole('button', { name: 'İlk kartını ekle' }).click();
    await expect(page.locator('#add-form')).toBeVisible();
  });

  test('yazı tipleri projeden yüklenir (Türkçe karakterler dahil), dışarıya istek gitmez', async ({ page }) => {
    const external = [];
    page.on('request', (r) => { if (!r.url().startsWith('http://localhost')) external.push(r.url()); });
    await openHome(page);
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}`);
    });
    expect(loaded.some((f) => f.includes('Inter'))).toBe(true);
    expect(external).toEqual([]);
  });

  test('uygulama ikonları: manifest ve apple-touch-icon dosyalarının hepsi açılır', async ({ page, request }) => {
    await openHome(page);
    const manifest = await (await request.get('/manifest.webmanifest')).json();
    const hrefs = manifest.icons.map((i) => i.src);
    hrefs.push(await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'));
    expect(hrefs.length).toBeGreaterThanOrEqual(4);
    for (const h of hrefs) {
      const res = await request.get('/' + h);
      expect(res.status(), h).toBe(200);
    }
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  });

  test('geniş ekranda menü sol kenarda, kartlar iki sütunlu', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('#home-lead')).not.toBeEmpty();
    const nav = await page.locator('nav').boundingBox();
    expect(nav.x).toBeLessThan(300);
    expect(nav.height).toBeGreaterThan(150);                    // dikey menü
    await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
    const side = await page.locator('.side').boundingBox();
    const flow = await page.locator('.flow').boundingBox();
    expect(flow.x).toBeGreaterThan(side.x + side.width);        // yan yana
    await context.close();
  });
});

test.describe('kart düzenleme', () => {
  // Kartı sil/ertele gibi eylemlerle karışmasın diye kartı başlığıyla bulup "Düzenle"ye basar.
  const editButton = (page, title) =>
    page.locator('#card-list > li', { hasText: title }).getByRole('button', { name: 'Düzenle' });

  test('yazım hatası düzeltilir; kart aynı kalır, kimlik ve oluşturulma zamanı değişmez', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Kuantum fzik', reason: 'Vize için', tags: 'vize', space: 'Ders' });
    const before = (await readCards(page))[0];

    await editButton(page, 'Kuantum fzik').click();
    await expect(page.locator('#form-title')).toHaveText('Kartı düzenle');
    await expect(page.locator('#form-submit')).toHaveText('Değişiklikleri kaydet');
    await expect(page.locator('input[name=title]')).toHaveValue('Kuantum fzik');
    await expect(page.locator('input[name=tags]')).toHaveValue('vize');
    await page.fill('input[name=title]', 'Kuantum fizik');
    await page.selectOption('select[name=space]', 'Proje');
    await page.fill('input[name=tags]', 'vize, lab');
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();

    await expect(page.locator('#add-form')).toBeHidden();
    await expect(page.locator('#toast')).toContainText('Değişiklikler kaydedildi');
    await expect(page.locator('#card-list > li', { hasText: 'Kuantum fizik' })).toBeVisible();
    const cards = await readCards(page);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ id: before.id, createdAt: before.createdAt, title: 'Kuantum fizik', space: 'Proje', tags: ['vize', 'lab'] });
    await page.reload();
    await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
    await expect(page.locator('#card-list > li', { hasText: 'Kuantum fizik' })).toBeVisible();
  });

  test('vazgeçince kart değişmez ve yeni kart formu temiz açılır', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Sabit kart' });
    await editButton(page, 'Sabit kart').click();
    await page.fill('input[name=title]', 'Bunu kaydetme');
    await page.getByRole('button', { name: 'Vazgeç' }).click();
    await expect(page.locator('#card-list > li', { hasText: 'Sabit kart' })).toBeVisible();
    expect((await readCards(page))[0].title).toBe('Sabit kart');

    await page.getByRole('button', { name: 'Kart ekle' }).click();
    await expect(page.locator('#form-title')).toHaveText('Yeni kart');
    await expect(page.locator('#form-submit')).toHaveText('Kartı ekle');
    await expect(page.locator('input[name=title]')).toHaveValue('');
  });

  test('boş başlık kaydedilmez, hata yazılır', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Dolu kart' });
    await editButton(page, 'Dolu kart').click();
    await page.fill('input[name=title]', '   ');
    await page.fill('input[name=reason]', 'x');
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await expect(page.locator('#form-error')).toContainText('boş olamaz');
    expect((await readCards(page))[0].title).toBe('Dolu kart');
  });

  test('ana sayfadaki karttan da düzenlenir ve düzenleme sonrası kartlar ekranı açılır', async ({ page }) => {
    await openHome(page);
    await clearSamples(page);
    await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
    await addCard(page, { title: 'Ana sayfa kartı' });
    await page.getByRole('button', { name: 'Ana sayfa', exact: true }).click();
    await page.locator('#home-list > li', { hasText: 'Ana sayfa kartı' }).getByRole('button', { name: 'Düzenle' }).click();
    await expect(page.locator('#add-form')).toBeVisible();
    await page.fill('input[name=title]', 'Ana sayfa kartı (düzeltildi)');
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await expect(page.locator('#card-list > li', { hasText: 'düzeltildi' })).toBeVisible();
  });

  test('örnek kart düzenlenince kullanıcının kartı olur, "Örnekleri kaldır" onu silmez', async ({ page }) => {
    await open(page);
    await editButton(page, 'Vize öncesi: türev kuralları').click();
    await page.fill('input[name=title]', 'Türev: kendi notum');
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await clearSamples(page);
    await expect(page.locator('#card-list > li', { hasText: 'Türev: kendi notum' })).toBeVisible();
    const cards = await readCards(page);
    expect(cards.filter((c) => c.sample)).toHaveLength(0);
    expect(cards.some((c) => c.title === 'Türev: kendi notum')).toBe(true);
  });

  test('tozlanmış kart düzenlenince Tozlu Raf\'tan çıkar', async ({ page }) => {
    await open(page);
    await expect(page.locator('#dusty > li')).toHaveCount(1);
    await page.locator('#dusty > li').getByRole('button', { name: 'Düzenle' }).click();
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await expect(page.locator('#dusty > li')).toHaveCount(0);
  });

  test('kilitli kapsülde Düzenle yoktur; içerik forma hiç konmaz', async ({ page }) => {
    await open(page);
    const capsule = page.locator('#capsules > li');
    await expect(capsule).toHaveCount(1);
    await expect(capsule.getByRole('button', { name: 'Düzenle' })).toHaveCount(0);
    expect(await page.locator('body').innerText()).not.toContain('Bu dönem her hafta');
  });

  test('belge kaldırılır; belge adı karttan silinir', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await page.getByRole('button', { name: 'Kart ekle' }).click();
    await page.fill('input[name=title]', 'Belgeli kart');
    await page.fill('input[name=reason]', 'Deneme');
    await page.setInputFiles('input[name=file]', { name: 'ders-notu.txt', mimeType: 'text/plain', buffer: Buffer.from('merhaba') });
    await page.getByRole('button', { name: 'Kartı ekle' }).click();
    await expect(page.locator('#card-list > li', { hasText: 'Belge: ders-notu.txt' })).toBeVisible();

    await editButton(page, 'Belgeli kart').click();
    await expect(page.locator('#remove-file')).toBeVisible();
    await expect(page.locator('#current-file')).toHaveText('ders-notu.txt');
    await page.locator('#remove-file input').check();
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await expect(page.locator('#card-list > li', { hasText: 'Belgeli kart' })).not.toContainText('Belge:');
    expect((await readCards(page))[0].fileName).toBe('');
    // Belgesiz kartta "kaldır" kutusu görünmez
    await editButton(page, 'Belgeli kart').click();
    await expect(page.locator('#remove-file')).toBeHidden();
  });

  test('yeni belge seçilirse belge değişir', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await page.getByRole('button', { name: 'Kart ekle' }).click();
    await page.fill('input[name=title]', 'Değişen belge');
    await page.fill('input[name=reason]', 'Deneme');
    await page.setInputFiles('input[name=file]', { name: 'eski.txt', mimeType: 'text/plain', buffer: Buffer.from('eski') });
    await page.getByRole('button', { name: 'Kartı ekle' }).click();
    await editButton(page, 'Değişen belge').click();
    await page.setInputFiles('input[name=file]', { name: 'yeni.txt', mimeType: 'text/plain', buffer: Buffer.from('yeni') });
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await expect(page.locator('#card-list > li', { hasText: 'Belge: yeni.txt' })).toBeVisible();
    const stored = await page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('pocketvault.files');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const stores = [...db.objectStoreNames];
        const req = db.transaction(stores[0]).objectStore(stores[0]).getAll();
        req.onsuccess = async () => resolve(await Promise.all(req.result.map((f) => f.text())));
      };
    }));
    expect(stored).toEqual(['yeni']);
  });

  test('dönüş günü geçmişte kalmış kart düzenlenebilir (tarih sınırı takılmaz)', async ({ page }) => {
    await open(page);
    // Örnek "React render mantığı" kartı Tozlu Raf'ta ve dönüş günü 5 gün önce
    await page.locator('#dusty > li', { hasText: 'React render mantığı' }).getByRole('button', { name: 'Düzenle' }).click();
    const due = await page.inputValue('input[name=due]');
    expect(due < (await day(page, 0))).toBe(true);
    await page.fill('input[name=reason]', 'Gereksiz render\'ları azaltmak için');
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await expect(page.locator('#add-form')).toBeHidden();
    const card = (await readCards(page)).find((c) => c.title === 'React render mantığı');
    expect(card.reason).toContain('azaltmak');
    expect(card.due).toBe(due);
  });

  test('masaüstünde ve dar ekranda düzenleme formu taşmadan açılır', async ({ browser }) => {
    for (const [w, h] of [[1280, 860], [360, 740]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      await open(page);
      await editButton(page, 'Vize öncesi: türev kuralları').click();
      await expect(page.locator('#add-form')).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await ctx.close();
    }
  });
});

test.describe('kendi alanların', () => {
  const readSpaces = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pocketvault.v2')).spaces);

  async function openSpaces(page) {
    await openHome(page);
    await page.getByRole('button', { name: 'Alanları düzenle' }).click();
    await expect(page.locator('#spaces-panel')).toBeVisible();
  }

  test('ana sayfadaki düğme Alanlarım bölümünü açar; beş varsayılan alan renkli ve simgeli', async ({ page }) => {
    await openSpaces(page);
    await expect(page.locator('#space-manager > li')).toHaveCount(5);
    await expect(page.locator('#space-limit')).toHaveText('5 / 8 alan');
    await expect(page.locator('#space-manager > li[data-space="Siber"]')).toHaveAttribute('data-icon', 'shield');
    await expect(page.locator('#space-manager > li[data-space="Siber"]')).toHaveAttribute('data-color', 'purple');
  });

  test('alan eklenir: ad, renk ve simge seçilir; formda, ana sayfada ve toplu işlemde görünür', async ({ page }) => {
    await openSpaces(page);
    await page.getByRole('button', { name: 'Alan ekle' }).click();
    const d = page.locator('dialog[open]');
    await d.getByLabel('Alanın adı').fill('Spor');
    await d.getByLabel('Turkuaz').check();
    await d.getByLabel('Dambıl').check();
    await expect(d.locator('.preview-name')).toHaveText('Spor');
    await d.getByRole('button', { name: 'Kaydet' }).click();
    await expect(page.locator('#space-manager > li')).toHaveCount(6);
    expect((await readSpaces(page))[5]).toEqual({ name: 'Spor', color: 'teal', icon: 'dumbbell' });
    await expect(page.locator('select[name=space] option')).toHaveText(['Ders', 'Proje', 'Kişisel', 'İlham', 'Siber', 'Spor']);
    await expect(page.locator('#bulk-space option')).toHaveCount(7);
    await page.getByRole('button', { name: 'Ana sayfa' }).click();
    await expect(page.locator('#home-spaces li')).toHaveCount(6);
    await expect(page.locator('#home-spaces [data-space="Spor"]')).toHaveAttribute('data-icon', 'dumbbell');
  });

  test('boş ad ve aynı ad reddedilir, hata yazılır', async ({ page }) => {
    await openSpaces(page);
    await page.getByRole('button', { name: 'Alan ekle' }).click();
    const d = page.locator('dialog[open]');
    await d.getByRole('button', { name: 'Kaydet' }).click();
    await expect(d.locator('.error')).toHaveText('Alan adı boş olamaz.');
    await d.getByLabel('Alanın adı').fill('ders');
    await d.getByRole('button', { name: 'Kaydet' }).click();
    await expect(d.locator('.error')).toHaveText('Bu adda bir alan zaten var.');
    await d.getByRole('button', { name: 'Vazgeç' }).click();
    await expect(page.locator('#space-manager > li')).toHaveCount(5);
  });

  test('en fazla 8 alan: sekizinci eklenince düğme kapanır', async ({ page }) => {
    await openSpaces(page);
    for (const name of ['Spor', 'Müzik', 'Seyahat']) {
      await page.getByRole('button', { name: 'Alan ekle' }).click();
      await page.locator('dialog[open]').getByLabel('Alanın adı').fill(name);
      await page.locator('dialog[open]').getByRole('button', { name: 'Kaydet' }).click();
    }
    await expect(page.locator('#space-manager > li')).toHaveCount(8);
    await expect(page.getByRole('button', { name: 'Alan ekle' })).toBeDisabled();
    await expect(page.locator('#space-limit')).toHaveText('En fazla 8 alan olabilir.');
  });

  test('alanın adı değişince kartları yeni adı alır; kayıt ve yenileme sonrası korunur', async ({ page }) => {
    await openSpaces(page);
    await page.getByRole('button', { name: 'Siber alanını düzenle' }).click();
    const d = page.locator('dialog[open]');
    await d.getByLabel('Alanın adı').fill('Güvenlik');
    await d.getByLabel('Gül').check();
    await d.getByRole('button', { name: 'Kaydet' }).click();
    await expect(page.locator('.toast')).toContainText('"Siber" alanı "Güvenlik" oldu, 1 kart güncellendi');
    const cards = await readCards(page);
    expect(cards.filter((c) => c.space === 'Siber')).toHaveLength(0);
    expect(cards.filter((c) => c.space === 'Güvenlik')).toHaveLength(1);
    await page.reload();
    await expect(page.locator('#home-spaces [data-space="Güvenlik"]')).toHaveAttribute('data-color', 'rose');
    await expect(page.locator('#home-spaces [data-space="Siber"]')).toHaveCount(0);
  });

  test('yeniden adlandırılmış alana öneri simgesiyle ulaşır', async ({ page }) => {
    await openSpaces(page);
    await page.getByRole('button', { name: 'Siber alanını düzenle' }).click();
    await page.locator('dialog[open]').getByLabel('Alanın adı').fill('Güvenlik');
    await page.locator('dialog[open]').getByRole('button', { name: 'Kaydet' }).click();
    await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
    await page.getByRole('button', { name: 'Kart ekle' }).click();
    await page.fill('input[name=title]', 'CVE-2024 incelemesi');
    await expect(page.locator('#suggest')).toContainText('alan: Güvenlik');
    await page.locator('#suggest').getByRole('button', { name: 'Uygula' }).click();
    await expect(page.locator('select[name=space]')).toHaveValue('Güvenlik');
  });

  test('alan silinir: kartlar seçilen alana taşınır, kart kaybolmaz', async ({ page }) => {
    await openSpaces(page);
    const before = (await readCards(page)).length;
    await page.getByRole('button', { name: 'Siber alanını düzenle' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Sil' }).click();
    const d = page.locator('dialog[open]');
    await expect(d).toContainText('1 kart silinmez');
    await d.getByLabel('Nereye taşınsın').selectOption('Proje');
    await d.getByRole('button', { name: 'Alanı sil' }).click();
    await expect(page.locator('#space-manager > li')).toHaveCount(4);
    const cards = await readCards(page);
    expect(cards).toHaveLength(before);
    expect(cards.some((c) => c.space === 'Siber')).toBe(false);
    expect((await readSpaces(page)).map((s) => s.name)).not.toContain('Siber');
  });

  test('sıra değişir: aşağı ve yukarı oklar', async ({ page }) => {
    await openSpaces(page);
    await expect(page.getByRole('button', { name: 'Ders alanını yukarı taşı' })).toBeDisabled();
    await page.getByRole('button', { name: 'Ders alanını aşağı taşı' }).click();
    await expect(page.locator('#space-manager > li').first()).toHaveAttribute('data-space', 'Proje');
    expect((await readSpaces(page)).slice(0, 2).map((s) => s.name)).toEqual(['Proje', 'Ders']);
  });

  test('yedek özel alanları taşır; eski yedekteki kartlar için alan yeniden oluşur', async ({ page }) => {
    await openSpaces(page);
    await page.getByRole('button', { name: 'Alan ekle' }).click();
    await page.locator('dialog[open]').getByLabel('Alanın adı').fill('Spor');
    await page.locator('dialog[open]').getByLabel('Dambıl').check();
    await page.locator('dialog[open]').getByRole('button', { name: 'Kaydet' }).click();
    await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
    await clearSamples(page);
    await addCard(page, { title: 'Koşu planı', space: 'Spor' });
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export-button')]);
    const file = await download.path();
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(data.spaces.map((s) => s.name)).toContain('Spor');

    await page.evaluate(() => localStorage.removeItem('pocketvault.v2'));
    await page.reload();
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    await page.setInputFiles('#import-file', file);
    await page.locator('dialog[open]').getByRole('button', { name: 'Yükle' }).click();
    await expect(page.locator('#backup-status')).toContainText('1 kart yüklendi');
    expect((await readSpaces(page)).find((s) => s.name === 'Spor').icon).toBe('dumbbell');

    // alan listesi olmayan (eski) yedek: kartın alanı varsayılan simgesiyle geri gelir
    const old = { app: 'pocketvault', version: 2, cards: [{ id: 'eski1', title: 'Eski kart', reason: 'r', space: 'Siber', createdAt: 1, touchedAt: 1 }] };
    fs.writeFileSync(`${file}.old.json`, JSON.stringify(old));
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('pocketvault.v2'));
      raw.spaces = raw.spaces.filter((s) => s.name !== 'Siber');
      raw.cards = raw.cards.map((c) => (c.space === 'Siber' ? { ...c, space: 'Proje' } : c));
      localStorage.setItem('pocketvault.v2', JSON.stringify(raw));
    });
    await page.reload();
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    await page.setInputFiles('#import-file', `${file}.old.json`);
    await page.locator('dialog[open]').getByRole('button', { name: 'Yükle' }).click();
    await expect(page.locator('#backup-status')).toContainText('1 kart yüklendi');
    const siber = (await readSpaces(page)).find((s) => s.name === 'Siber');
    expect(siber).toEqual({ name: 'Siber', color: 'purple', icon: 'shield' });
  });

  test('dar ekranda alan penceresi ve liste taşmadan açılır', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openSpaces(page);
    await page.getByRole('button', { name: 'Ders alanını düzenle' }).click();
    const box = await page.locator('dialog[open]').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    await expect(page.locator('dialog[open]').getByRole('button', { name: 'Kaydet' })).toBeVisible();
    await page.locator('dialog[open]').getByRole('button', { name: 'Vazgeç' }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe('nerede kalmıştım', () => {
  test('örnek kartta not görünür; ana sayfada "Kaldığın yerden devam et" listesi çıkar', async ({ page }) => {
    await openHome(page);
    const item = page.locator('#resume-list > li', { hasText: 'OWASP' });
    await expect(item).toContainText('Son durum: A01 ve A02 bölümlerini okudum');
    await expect(item).toContainText('Sıradaki adım: A03 Injection bölümünü oku');
    await expect(page.locator('#resume-hint')).toBeHidden();
  });

  test('"Durumu güncelle" düzenleme formunu sıradaki adım alanında açar; kayıt kartta ve listede görünür', async ({ page }) => {
    await openHome(page);
    await page.locator('#resume-list > li', { hasText: 'OWASP' }).getByRole('button', { name: 'Durumu güncelle' }).click();
    await expect(page.locator('#add-form')).toBeVisible();
    await expect(page.locator('input[name=nextStep]')).toBeFocused();
    await expect(page.locator('input[name=lastState]')).toHaveValue('A01 ve A02 bölümlerini okudum');
    await page.fill('input[name=lastState]', 'A03 de bitti');
    await page.fill('input[name=nextStep]', 'A04 bölümüne geç');
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    const cards = await readCards(page);
    const owasp = cards.find((c) => c.id === 'ornek-owasp' || c.title.includes('OWASP'));
    expect(owasp.lastState).toBe('A03 de bitti');
    expect(owasp.nextStep).toBe('A04 bölümüne geç');
    expect(owasp.sample).toBe(false);
    await expect(page.locator('#card-list > li', { hasText: 'OWASP' })).toContainText('Sıradaki adım: A04 bölümüne geç');
    await page.getByRole('button', { name: 'Ana sayfa' }).click();
    await expect(page.locator('#resume-list > li', { hasText: 'OWASP' })).toContainText('A04 bölümüne geç');
  });

  test('yeni kartta not yazılır; notu silince kart listeden çıkar; kart yoksa bölüm gizli', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await page.getByRole('button', { name: 'Ana sayfa' }).click();
    await expect(page.locator('#resume')).toBeHidden();       // hiç kart yok
    await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
    await page.getByRole('button', { name: 'Kart ekle' }).click();
    await page.fill('input[name=title]', 'Bitirme projesi');
    await page.fill('input[name=reason]', 'Teslim var');
    await page.fill('input[name=lastState]', '  Giriş   sayfası bitti ');
    await page.fill('input[name=nextStep]', 'Formu yaz');
    await page.getByRole('button', { name: 'Kartı ekle' }).click();
    expect((await readCards(page))[0].lastState).toBe('Giriş sayfası bitti');
    await page.getByRole('button', { name: 'Ana sayfa' }).click();
    await expect(page.locator('#resume-list > li')).toHaveCount(1);

    await page.locator('#resume-list > li').getByRole('button', { name: 'Durumu güncelle' }).click();
    await page.fill('input[name=lastState]', '');
    await page.fill('input[name=nextStep]', '');
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await page.getByRole('button', { name: 'Ana sayfa' }).click();
    await expect(page.locator('#resume-list > li')).toHaveCount(0);
    await expect(page.locator('#resume-hint')).toBeVisible();   // kart var, not yok: ipucu
  });

  test('kilitli kapsülün notu hiçbir yerde görünmez', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('pocketvault.v2'));
      raw.cards.push({ id: 'k1', title: 'Gizli kapsül', reason: 'r', space: 'Ders', unlockAt: PV.today(Date.now(), 9), lastState: 'GİZLİ-DURUM', nextStep: 'GİZLİ-ADIM', createdAt: 1, touchedAt: Date.now() });
      localStorage.setItem('pocketvault.v2', JSON.stringify(raw));
    });
    await page.reload();
    await expect(page.locator('body')).not.toContainText('GİZLİ-DURUM');
    await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
    await expect(page.locator('body')).not.toContainText('GİZLİ-ADIM');
    await page.fill('#search', 'adım');
    await expect(page.locator('#card-list > li')).toHaveCount(0);
  });

  test('dar ekranda ana sayfa ve not bloğu taşmaz', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openHome(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe('keşif ve haftalık özet (ana sayfa)', () => {
  const dustyCards = (page) => page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('pocketvault.v2'));
    const old = Date.now() - 20 * 86400000;
    for (const [id, title] of [['t1', 'Birinci tozlu'], ['t2', 'İkinci tozlu'], ['t3', 'Üçüncü tozlu']]) {
      raw.cards.push({ id, title, reason: 'r', space: 'Ders', createdAt: old, touchedAt: old, due: PV.today(Date.now(), -5) });
    }
    localStorage.setItem('pocketvault.v2', JSON.stringify(raw));
  });

  test('tek aday varsa "Başka birini göster" görünmez', async ({ page }) => {
    await openHome(page);
    await expect(page.locator('#discover-card')).toContainText('React render mantığı');
    await expect(page.getByRole('button', { name: 'Başka birini göster' })).toBeHidden();
  });

  test('birden çok aday varsa her basışta başka kart gelir, döngü başa döner', async ({ page }) => {
    await openHome(page);
    await dustyCards(page);
    await page.reload();
    const button = page.getByRole('button', { name: 'Başka birini göster' });
    await expect(button).toBeVisible();
    const seen = [await page.locator('.discover-title').textContent()];
    for (let i = 0; i < 3; i += 1) {
      await button.click();
      seen.push(await page.locator('.discover-title').textContent());
    }
    expect(new Set(seen.slice(0, 4)).size).toBe(4);       // React + üç yeni tozlu kart
    await button.click();
    expect(await page.locator('.discover-title').textContent()).toBe(seen[0]);
  });

  test('ana sayfada haftalık özet cümlesi ve 7 günlük şerit var; "Haftanın özeti" Ne çıktı? ekranını açar', async ({ page }) => {
    await openHome(page);
    await expect(page.locator('#home-week > li')).toHaveCount(7);
    await expect(page.locator('#home-week-note')).toContainText('Son 7 günde');
    await page.getByRole('button', { name: 'Haftanın özeti' }).click();
    await expect(page.locator('#report')).toBeVisible();
  });

  test('bitirilen kart haftalık özet cümlesine yansır', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Özet kartı' });
    await page.locator('#card-list > li', { hasText: 'Özet kartı' }).getByRole('button', { name: 'Yaptım' }).click();
    await page.locator('dialog[open] textarea').fill('Öğrendim');
    await page.locator('dialog[open]').getByRole('button', { name: 'Bitir' }).click();
    await page.getByRole('button', { name: 'Ana sayfa' }).click();
    await expect(page.locator('#home-week-note')).toContainText('1 kart bitirdin');
  });

  test('dar ekranda ana sayfa taşmaz ve hafta şeridi görünür', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openHome(page);
    await expect(page.locator('#home-week')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe('hafıza raporu', () => {
  // Ders: 5 tekrarın 2'si; Proje: 4 tekrarın 4'ü; toplam 4 biten kart + 9 tekrar
  async function seedReport(page) {
    await page.evaluate(() => {
      const now = Date.now();
      const day = 86400000;
      const mk = (id, space, doneDaysAgo, reviews, extra = {}) => ({
        id, title: `Gizli başlık ${id}`, reason: 'r', space, createdAt: now - (doneDaysAgo + 3) * day, touchedAt: now - doneDaysAgo * day,
        doneAt: now - doneDaysAgo * day, outcome: 'çıktı', repeat: true, due: PV.today(now, 3),
        reviews: reviews.map(([ago, ok]) => ({ at: now - ago * day, ok })), ...extra,
      });
      localStorage.setItem('pocketvault.v2', JSON.stringify({
        version: 2,
        cards: [
          mk('d1', 'Ders', 9, [[8, false], [6, true], [2, false]]),
          mk('d2', 'Ders', 9, [[8, false], [6, true]]),
          mk('p1', 'Proje', 9, [[8, true], [7, true]]),
          mk('p2', 'Proje', 9, [[3, true], [2, true]], { mastered: true }),
        ],
      }));
      localStorage.setItem('pocketvault.seeded', '1');
    });
    await page.reload();
    await page.getByRole('button', { name: 'Ne çıktı?' }).click();
  }

  test('veri azken "biraz daha kullan" yazar; kopyala düğmesi ve çubuklar gizli', async ({ page }) => {
    await openHome(page);
    await page.getByRole('button', { name: 'Ne çıktı?' }).click();
    await expect(page.locator('#memory-lead')).toContainText('biraz daha kullan');
    await expect(page.locator('#memory-lead')).toContainText('/ 10 işlem');
    await expect(page.locator('#memory-insights > li')).toHaveCount(0);
    await expect(page.locator('#memory-spaces')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Raporu kopyala' })).toBeHidden();
  });

  test('yeterli veriyle özet cümleler, alan çubukları ve en zayıf alan görünür', async ({ page }) => {
    await openHome(page);
    await seedReport(page);
    await expect(page.locator('#memory-insights')).toContainText('Toplam 4 kart bitirdin, 9 tekrar yaptın.');
    await expect(page.locator('#memory-insights')).toContainText('En çok unuttuğun alan: Ders');
    await expect(page.locator('#memory-insights')).toContainText('En iyi hatırladığın alan: Proje');
    await expect(page.locator('#memory-bars > li')).toHaveCount(2);
    await expect(page.locator('#memory-bars > li[data-space="Ders"] .value')).toHaveText('%40');
    await expect(page.locator('#memory-bars > li[data-space="Proje"] .value')).toHaveText('%100');
    const width = await page.locator('#memory-bars > li[data-space="Ders"] .track i').evaluate((n) => n.getBoundingClientRect().width / n.parentElement.getBoundingClientRect().width);
    expect(width).toBeGreaterThan(0.35);
    expect(width).toBeLessThan(0.45);
  });

  test('"Raporu kopyala" Markdown verir; kart başlığı ve içeriği sızmaz', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openHome(page);
    await seedReport(page);
    await page.getByRole('button', { name: 'Raporu kopyala' }).click();
    await expect(page.locator('#memory-status')).toContainText('kopyalandı');
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toMatch(/^# Saklıca hafıza raporu/);
    expect(text).toContain('| Ders | 2 | 5 | %40 |');
    expect(text).not.toContain('Gizli başlık');
    expect(text).not.toContain('çıktı');
  });

  test('örnek kartlar rapora girmez; yeni kullanıcıda 0 işlem yazar', async ({ page }) => {
    await openHome(page);
    await page.getByRole('button', { name: 'Ne çıktı?' }).click();
    await expect(page.locator('#memory-lead')).toContainText('0 / 10 işlem');
  });

  test('dar ekranda rapor taşmaz', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openHome(page);
    await seedReport(page);
    await expect(page.locator('#memory-bars > li')).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
