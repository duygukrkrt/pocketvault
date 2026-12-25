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
  await expect(page.locator('#list-title')).not.toBeEmpty();
  await openDusty(page);
}

// Tozlu Raf kapalı çekmecedir; içindeki kartlarla çalışan testler önce açar.
async function openDusty(page) {
  await page.evaluate(() => { const d = document.querySelector('#dusty-section'); if (d) d.open = true; });
}

// "+ Daha fazla detay" akordeonu kapalı başlar; gelişmiş alanlar için açılır.
async function openMore(page) {
  await page.evaluate(() => { document.querySelector('#more-fields').open = true; });
}

async function goMore(page) {
  await page.getByRole('button', { name: 'Ayarlar', exact: true }).click();
  await expect(page.locator('#more-view')).toBeVisible();
  await page.evaluate(() => document.querySelectorAll('.setting').forEach((d) => { d.open = true; }));   // hepsi kapalı başlar, yalnızca Yedek açıktır
}

// Kartın ayrıntısı başlığa dokununca açılır.
async function expand(card) {
  await card.locator('.card-toggle').click();
}

// Düzenle ve Sil kartın "⋯" menüsündedir.
async function menuItem(card, name) {
  await card.locator('.menu summary').click();
  await card.locator('.menu').getByRole('button', { name, exact: true }).click();
}
const edit = (card) => menuItem(card, 'Düzenle');

// "Örnekleri kaldır" yalnızca ana sayfadadır; iş bitince testin kaldığı ekrana dönülür.
async function clearSamples(page) {
  const view = await page.locator('nav [aria-pressed=true]').getAttribute('data-view');
  await page.locator('nav [data-view=home]').click();
  await page.getByRole('button', { name: 'Örnekleri kaldır' }).click();
  await expect(page.locator('#sample-banner')).toBeHidden();
  await page.locator(`nav [data-view=${view}]`).click();
}

async function addCard(page, { title, reason = 'Deneme için', body = '', space = 'Ders', tags = '', exam = '', when = null }) {
  await page.getByRole('button', { name: 'Yeni kart' }).click();
  await page.fill('input[name=title]', title);
  await page.fill('input[name=reason]', reason);
  await openMore(page);
  if (body) await page.fill('textarea[name=body]', body);
  await openMore(page);
  await page.selectOption('select[name=space]', space);
  await openMore(page);
  if (tags) await page.fill('input[name=tags]', tags);
  if (exam) await page.fill('input[name=examAt]', exam);
  if (when !== null) {
    await page.getByLabel('Tarih seç').check();
    await page.fill('input[name=due]', await day(page, when));
  }
  await page.getByRole('button', { name: 'Çekmeceye koy' }).click();
  await expect(page.locator('#card-list > li', { hasText: title })).toBeVisible();
}

test.describe('ilk açılış ve örnek kartlar', () => {
  test('örnek kartlar gelir; yarım kalan, bekleyen ve tozlu kart ayrı durur', async ({ page }) => {
    await open(page);
    await expect(page.locator('#resume-list > li')).toHaveCount(1);
    await expect(page.locator('#card-list > li')).toHaveCount(2);
    await expect(page.locator('#dusty > li')).toHaveCount(1);
    await expect(page.locator('#card-list > li.review')).toHaveCount(1);
  });

  test('"Örnek kartlar yüklü" kutusu yalnızca ana sayfada görünür', async ({ page }) => {
    await openHome(page);
    const banner = page.locator('#sample-banner');
    await expect(banner).toBeVisible();
    for (const view of ['cards', 'timeline', 'more']) {
      await page.locator(`nav [data-view=${view}]`).click();
      await expect(banner).toBeHidden();
    }
    await page.locator('#add-button').click();
    await expect(banner).toBeHidden();
  });

  test('örnekleri temizleyince geri gelmez', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await expect(page.locator('#empty')).toContainText('Henüz kart yok');
    await page.reload();
    await expect(page.locator('#sample-banner')).toBeHidden();
    await expect(page.locator('#empty')).toContainText('Henüz kart yok');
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
    await page.getByRole('button', { name: 'Yeni kart' }).click();
    await page.fill('input[name=title]', 'SQL injection notları');
    await page.fill('input[name=reason]', 'Siber ödevi için');
    await page.fill('textarea[name=body]', 'https://www.youtube.com/watch?v=abc');
    await expect(page.locator('#suggest')).toContainText('Siber');
    await page.locator('#suggest').getByRole('button', { name: 'Uygula' }).click();
    await expect(page.locator('select[name=space]')).toHaveValue('Siber');
    await openMore(page);
    await page.fill('input[name=tags]', '#SQL, web');
    await openMore(page);
    await page.fill('input[name=examAt]', await day(page, 10));
    await page.getByRole('button', { name: 'Çekmeceye koy' }).click();

    const card = page.locator('#card-list > li', { hasText: 'SQL injection' });
    await expect(card.locator('.link')).toBeHidden();                // ayrıntı başlığa dokununca açılır
    await expand(card);
    await expect(card.locator('.link .chip')).toHaveText('Video');
    await expect(card.locator('.chip.exam')).toHaveText('Sınava 10 gün');
    await expect(card.getByRole('button', { name: '#sql' })).toBeVisible();
    await card.getByRole('button', { name: '#sql' }).click();
    await expect(page.locator('#list-title')).toContainText('Arama sonuçları (1)');
  });

  test('sınav tarihi geçmişte olamaz', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Yeni kart' }).click();
    await page.fill('input[name=title]', 'x');
    await page.fill('input[name=reason]', 'y');
    await openMore(page);
    await page.evaluate(() => { document.querySelector('input[name=examAt]').removeAttribute('min'); });
    await openMore(page);
    await page.fill('input[name=examAt]', await day(page, -2));
    await page.getByRole('button', { name: 'Çekmeceye koy' }).click();
    await expect(page.locator('#form-error')).toContainText('geçmişte');
  });

  test('"Bitirdim": boş cümle engellenir, tekrar işaretliyse döngü başlar', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Siber kartı', space: 'Siber' });
    await page.locator('#card-list > li', { hasText: 'Siber kartı' }).getByRole('button', { name: 'Bitirdim' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByLabel('Tekrar hatırlat')).toBeChecked();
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
    await page.locator('#card-list > li', { hasText: 'Vize konusu' }).getByRole('button', { name: 'Bitirdim' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByLabel('Tekrar hatırlat')).toBeChecked();   // Kişisel alanı ama sınavı var
    await dialog.locator('textarea').fill('Konu özeti');
    await dialog.getByRole('button', { name: 'Bitir' }).click();
    await expect.poll(async () => (await readCards(page)).find((c) => c.title === 'Vize konusu').repeat).toBe(true);
    const card = (await readCards(page)).find((c) => c.title === 'Vize konusu');
    expect(card.due).toBe(await day(page, 1));
    expect(card.due <= exam).toBe(true);
  });

  test('Tozlu Raf: "Şimdi bakıyorum" kartı geri getirir', async ({ page }) => {
    await open(page);
    await page.locator('#dusty > li').getByRole('button', { name: 'Şimdi bakıyorum' }).click();
    await expect(page.locator('#dusty-section')).toBeHidden();
  });

  test('arama: tarih ve kelime', async ({ page }) => {
    await open(page);
    await page.fill('#search', 'owasp');
    await expect(page.locator('#card-list > li')).toHaveCount(1);
    await page.fill('#search', '#vize');
    await expect(page.locator('#card-list > li')).toHaveCount(1);
    await page.fill('#search', 'bulunmayan kelime');
    await expect(page.locator('#empty')).toContainText('Sonuç yok');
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
    await expect.poll(async () => (await readCards(page)).find((c) => c.title === 'Birinci').tags).toEqual(['toplu', 'deneme']);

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

  test('Paylaş menüsü: manifest hedefi çalışır, text içindeki link forma dolar, içerik sunucuya gitmez', async ({ page, request, context }) => {
    const { share_target: target } = await (await request.get('/manifest.webmanifest')).json();
    expect(target.method).toBe('GET');
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();                                         // sayfa artık service worker'ın denetiminde
    const urls = [];
    context.on('request', (r) => { if (r.serviceWorker()) urls.push(r.url()); });
    const query = new URLSearchParams({ [target.params.title]: '', [target.params.text]: 'Güzel yazı https://example.com/yazi' });
    await page.goto(`/${target.action.replace('./', '')}?${query}`);
    await expect(page.locator('input[name=title]')).toHaveValue('Güzel yazı');
    await expect(page.locator('textarea[name=body]')).toHaveValue('https://example.com/yazi');
    await expect(page.locator('input[name=reason]')).toBeFocused();
    expect(urls.some((u) => u.endsWith('/index.html'))).toBe(true);
    expect(urls.filter((u) => u.includes('example.com'))).toEqual([]);
  });

  test('güvenli olmayan link kabul edilmez', async ({ page }) => {
    await page.goto('/?url=javascript%3Aalert(1)');
    await expect(page.locator('#home-lead')).not.toBeEmpty();
    await expect(page.locator('#add-form')).toBeHidden();
  });

  test('yer imi kodu "Ayarlar" ekranında hazır', async ({ page }) => {
    await open(page);
    await goMore(page);
    const href = await page.locator('#bookmarklet').getAttribute('href');
    expect(href.startsWith('javascript:')).toBe(true);
    expect(href).toContain('localhost:4173');
    await page.locator('#bookmarklet').click();                    // bu sayfada tıklamak işe yaramaz, uyarır
    await expect(page.locator('#toast')).toContainText('yer imleri çubuğuna');
  });

  test('dosyadan açılınca (file://) yer imi kapalı ve nedeni yazılı', async ({ page }) => {
    await page.goto(pathToFileURL(path.join(__dirname, '..', 'index.html')).href);
    await goMore(page);
    await expect(page.locator('#bookmarklet-tools')).toBeHidden();
    await expect(page.locator('#bookmarklet-note')).toContainText('web adresinden');
  });
});

test.describe('takvim ve yedek', () => {
  test('örnek kartlar takvime girmez; kendi kartın girer, başlık gizlenebilir', async ({ page }) => {
    await open(page);
    await goMore(page);
    await page.click('#ics-button');
    await expect(page.locator('#ics-status')).toContainText('eklenecek kart yok');

    await page.getByRole('button', { name: 'Kartlar' }).click();
    await clearSamples(page);
    await addCard(page, { title: 'Takvim kartı', exam: await day(page, 7) });
    await goMore(page);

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
    await goMore(page);
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export-button')]);
    const file = await download.path();
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(data.cards).toHaveLength(1);
    expect(data.cards.some((c) => c.sample)).toBe(false);

    await page.evaluate(() => localStorage.removeItem('pocketvault.v2'));
    await page.reload();
    await goMore(page);
    await page.setInputFiles('#import-file', file);
    await page.locator('dialog[open]').getByRole('button', { name: 'Yükle' }).click();
    await expect(page.locator('#backup-status')).toContainText('1 kart yüklendi');
    await page.getByRole('button', { name: 'Kartlar' }).click();
    const card = page.locator('#card-list > li', { hasText: 'Yedek kartı' });
    await expect(card.locator('.chip.exam')).toHaveText('Sınava 9 gün');
    await expand(card);
    await expect(card.getByRole('button', { name: '#yedek' })).toBeVisible();
  });

  test('bozuk yedek dosyası reddedilir', async ({ page }) => {
    await open(page);
    await goMore(page);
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
    await expect(page.locator('#home-empty')).toBeHidden();
    await expect(page.locator('#home-peek')).toContainText('Eski kart');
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
    await page.locator('#card-list > li', { hasText: 'Özet kartı' }).getByRole('button', { name: 'Bitirdim' }).click();
    await page.locator('dialog[open] textarea').fill('Öğrendim');
    await page.locator('dialog[open]').getByRole('button', { name: 'Bitir' }).click();
    await page.getByRole('button', { name: 'Tamamlananlar', exact: true }).click();
    await expect(page.locator('#report-stats li').first()).toContainText('1');
    await expect(page.locator('#report-note')).toContainText('Geçen haftaya göre +1');
  });
});

test.describe('ana sayfa ve yeni arayüz', () => {
  test('uygulama ana sayfada açılır: bugünün kartları en üstte, sonra günün kartı', async ({ page }) => {
    await openHome(page);
    await expect(page.locator('.hero-title')).toHaveText('Bugün');
    await expect(page.locator('#home-lead')).toHaveText('Çekmecende 2 kart seni bekliyor · Sınava 4 gün');
    await expect(page.locator('#home-list > li')).toHaveCount(2);
    const first = await page.locator('#home-list > li').first().boundingBox();
    const discover = await page.locator('#discover').boundingBox();
    expect(first.y + first.height).toBeLessThan(900);            // kaydırmadan görünür
    expect(discover.y).toBeGreaterThan(first.y);
    await expect(page.locator('#discover-card')).toContainText('React render mantığı');   // örneklerde tek aday: Tozlu Raf kartı
    await page.getByRole('button', { name: 'Tüm kartlar' }).click();
    await expect(page.locator('#cards-view')).toBeVisible();
  });

  test('kart sade gelir: ayrıntı başlığa dokununca açılır, Düzenle ve Sil menüde', async ({ page }) => {
    await openHome(page);
    const card = page.locator('#home-list > li', { hasText: 'türev kuralları' });
    await expect(card.locator('.reason')).toBeVisible();
    await expect(card.locator('.tab')).toHaveText('Ders');
    await expect(card.locator('.meta')).toContainText('Bugün');
    await expect(card.locator('.body')).toBeHidden();
    await expect(card.getByRole('button', { name: 'Sil' })).toBeHidden();
    await card.locator('.reason').click({ force: true });          // başlık düğmesi bütün üst bölümü kaplar
    await expect(card.locator('.body')).toBeVisible();
    await card.locator('.menu summary').click();
    await expect(card.getByRole('button', { name: 'Sil' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card.getByRole('button', { name: 'Sil' })).toBeHidden();
    await card.locator('.menu summary').click();
    await page.locator('.hero-title').click();
    await expect(card.getByRole('button', { name: 'Sil' })).toBeHidden();
  });

  test('günü gelen kart nedenini sorar: "Sonra" seçilen güne atar', async ({ page }) => {
    await openHome(page);
    const card = page.locator('#home-list > li', { hasText: 'türev kuralları' });
    await expect(card).toContainText('Bunu şunun için saklamıştın:');
    await expect(card).toContainText('Hâlâ lazım mı?');
    await expect(card.getByRole('button', { name: 'Bitirdim' })).toBeHidden();
    await card.getByRole('button', { name: 'Sonra' }).click();
    await card.getByRole('button', { name: 'Vazgeç' }).click();
    await expect(card.getByRole('button', { name: 'Şimdi bakıyorum' })).toBeVisible();
    await card.getByRole('button', { name: 'Sonra' }).click();
    await card.getByRole('button', { name: '3 gün' }).click();
    await expect(page.locator('#toast')).toContainText('yeniden sorarım');
    await expect(page.locator('#home-list > li')).toHaveCount(1);
    expect((await readCards(page)).find((c) => c.id === 'ornek-turev').due).toBe(await day(page, 3));
  });

  test('"Şimdi bakıyorum" ayrıntıyı açar, linki yeni sekmede getirir, sonra "Bitirdim" çıkar', async ({ page, context }) => {
    await context.route('https://ornek.test/**', (route) => route.fulfill({ contentType: 'text/html', body: 'sayfa' }));
    await openHome(page);
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('pocketvault.v2'));
      raw.cards.find((c) => c.id === 'ornek-turev').body = 'https://ornek.test/yazi';
      localStorage.setItem('pocketvault.v2', JSON.stringify(raw));
    });
    await page.reload();
    const card = page.locator('#home-list > li', { hasText: 'türev kuralları' });
    const [popup] = await Promise.all([context.waitForEvent('page'), card.getByRole('button', { name: 'Şimdi bakıyorum' }).click()]);
    expect(popup.url()).toBe('https://ornek.test/yazi');
    await expect(card.locator('.link')).toBeVisible();
    await expect(card).not.toContainText('Hâlâ lazım mı?');
    await expect(card.getByRole('button', { name: 'Bitirdim' })).toBeVisible();
    await page.reload();
    await expect(card.getByRole('button', { name: 'Bitirdim' })).toBeVisible();   // aynı gün yeniden sormaz
  });

  test('"Artık gerekmiyor" kartı silmez, arşive kaldırır; geri alınır', async ({ page }) => {
    await openHome(page);
    await page.locator('#home-list > li', { hasText: 'türev kuralları' }).getByRole('button', { name: 'Artık gerekmiyor' }).click();
    await expect(page.locator('#toast')).toContainText('arşive kalktı');
    await page.reload();
    await expect(page.locator('#home-list > li')).toHaveCount(1);
    await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
    await page.locator('#archive-section summary').first().click();
    await page.locator('#archive > li', { hasText: 'türev kuralları' }).getByRole('button', { name: 'Geri al' }).click();
    await expect(page.locator('#card-list > li', { hasText: 'türev kuralları' })).toBeVisible();
  });

  test('yeni kart formu: dört alan görünür, "Ne zaman?" seçenekleri tarihi yazar', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Yeni kart' }).click();
    await expect(page.locator('textarea[name=body]')).toBeVisible();
    await expect(page.locator('input[name=examAt]')).toBeHidden();
    await expect(page.locator('input[name=due]')).toBeHidden();
    await expect(page.locator('input[name=due]')).toHaveValue(await day(page, 3));
    await page.getByLabel('1 hafta').check();
    await expect(page.locator('input[name=due]')).toHaveValue(await day(page, 7));
    await page.getByLabel('Tarih seç').check();
    await expect(page.locator('input[name=due]')).toBeVisible();
    await page.getByText('+ Daha fazla seçenek').click();
    await expect(page.locator('input[name=examAt]')).toBeVisible();
    await page.getByLabel('Yarın').check();
    await page.fill('input[name=title]', 'Yarınki kart');
    await page.fill('input[name=reason]', 'r');
    await page.getByRole('button', { name: 'Çekmeceye koy' }).click();
    const card = (await readCards(page)).find((c) => c.title === 'Yarınki kart');
    expect(card.due).toBe(await day(page, 1));
  });

  test('uzak tarihli kart günü gelince ana sayfada çıkar; eski kapsül normal karta döner', async ({ page }) => {
    await openHome(page);
    await page.evaluate(() => {
      const old = Date.now() - 40 * 86400000;
      const mk = (id, title, extra) => ({ id, title, reason: 'r', space: 'Ders', createdAt: old, touchedAt: old, minutes: 10, energy: 'low', ...extra });
      localStorage.setItem('pocketvault.v2', JSON.stringify({ version: 2, cards: [
        mk('uzak', 'Kırk gün önce kaydedildi', { due: PV.today() }),
        mk('arsiv', 'Erken arşivlenmişti', { due: PV.today(), archived: true, archivedAt: old + 30 * 86400000 }),
        mk('kapsul', 'Eski kapsül', { due: PV.today(Date.now(), 5), unlockAt: PV.today(Date.now(), 5), body: 'kapsül içeriği' }),
      ] }));
    });
    await page.reload();
    await expect(page.locator('#home-list > li')).toHaveCount(2);
    await expect(page.locator('#home-list')).toContainText('Kırk gün önce kaydedildi');
    await expect(page.locator('#home-list')).toContainText('Erken arşivlenmişti');
    await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
    const capsule = page.locator('#card-list > li', { hasText: 'Eski kapsül' });
    await expand(capsule);
    await expect(capsule.locator('.body')).toHaveText('kapsül içeriği');
  });

  test('kart yokken ana sayfa kısa açıklama ve "İlk kartını ekle" gösterir', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await page.getByRole('button', { name: 'Ana sayfa' }).click();
    await expect(page.locator('#home-empty')).toContainText('Saklıca nasıl çalışır?');
    await page.locator('#home-empty').getByRole('button', { name: 'İlk kartını ekle' }).click();
    await expect(page.locator('#add-form')).toBeVisible();
  });

  test('Kartlar ekranında dönüş tarihine göre sıralanır', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Sonra bakılacak' });
    await page.getByRole('button', { name: 'Yeni kart' }).click();
    await page.fill('input[name=title]', 'Erken dönülecek');
    await page.fill('input[name=reason]', 'Önce');
    await page.getByLabel('Tarih seç').check();
    await page.fill('input[name=due]', await day(page, 1));
    await page.getByRole('button', { name: 'Çekmeceye koy' }).click();
    await page.selectOption('#sort-order', 'due');
    await expect(page.locator('#card-list > li h2').first()).toHaveText('Erken dönülecek');
  });

  test('keşif kartında "İncele" kartı Tozlu Raf\'tan çıkarır', async ({ page }) => {
    await openHome(page);
    await page.locator('#discover').getByRole('button', { name: 'İncele' }).click();
    await expect(page.locator('#discover')).toBeHidden();
    const react = (await readCards(page)).find((c) => c.id === 'ornek-react');
    expect(Date.now() - react.touchedAt).toBeLessThan(60000);
  });

  test('alan satırı kartlar ekranını o alan süzülmüş açar', async ({ page }) => {
    await open(page);
    await page.locator('#spaces .space[data-space="Siber"]').click();
    await expect(page.locator('#cards-view')).toBeVisible();
    await expect(page.locator('#spaces .space[data-space="Siber"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#resume-list > li')).toHaveCount(1);
    await expect(page.locator('#card-list > li')).toHaveCount(0);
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
    for (const family of ['Bricolage Grotesque', 'Figtree']) expect(loaded.some((f) => f.includes(family)), family).toBe(true);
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
    // Boyutlar bildirilenle aynı, dosyalar küçük olmalı
    for (const { src, sizes } of [...manifest.icons, { src: 'icons/apple-touch-icon.png', sizes: '180x180' }]) {
      const size = await page.evaluate(async (url) => {
        const img = new Image();
        img.src = url;
        await img.decode();
        return `${img.naturalWidth}x${img.naturalHeight}`;
      }, src);
      expect(size, src).toBe(sizes);
      expect((await (await request.get('/' + src)).body()).length, src).toBeLessThan(100 * 1024);
    }
  });

  test('alt menüde "Yeni kart" yazar ve dar ekranda taşmaz', async ({ page }) => {
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 700 });
      await openHome(page);
      await expect(page.locator('#add-button')).toHaveText('Yeni kart');
      const fit = await page.evaluate(() => {
        const boxes = [...document.querySelectorAll('nav button')].map((b) => b.getBoundingClientRect());
        return boxes.every((b, i) => b.left >= 0 && b.right <= innerWidth && (!i || b.left >= boxes[i - 1].right))
          && [...document.querySelectorAll('nav button')].every((b) => b.scrollWidth <= b.clientWidth)
          && document.documentElement.scrollWidth <= innerWidth;
      });
      expect(fit, `${width}px`).toBe(true);
    }
  });

  test('geniş ekranda menü üstte yatay, içerik ortada tek sütun', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('#home-lead')).not.toBeEmpty();
    const nav = await page.locator('nav').boundingBox();
    expect(nav.y).toBeLessThan(120);
    expect(nav.height).toBeLessThan(100);                       // yatay üst menü
    const main = await page.locator('main').boundingBox();
    expect(main.y).toBeGreaterThan(nav.y);                      // içerik menünün altında, ortada
    expect(main.width).toBeLessThanOrEqual(680);                // satırlar okunur uzunlukta
    expect(Math.abs(main.x + main.width / 2 - 640)).toBeLessThan(12);
    await context.close();
  });
});

test.describe('kart düzenleme', () => {
  // Kartı sil/ertele gibi eylemlerle karışmasın diye kartı başlığıyla bulup "Düzenle"ye basar.
  const editCard = (page, title) => edit(page.locator('#card-list > li', { hasText: title }));

  test('yazım hatası düzeltilir; kart aynı kalır, kimlik ve oluşturulma zamanı değişmez', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Kuantum fzik', reason: 'Vize için', tags: 'vize', space: 'Ders' });
    const before = (await readCards(page))[0];

    await editCard(page, 'Kuantum fzik');
    await expect(page.locator('#form-title')).toHaveText('Kartı düzenle');
    await expect(page.locator('#form-submit')).toHaveText('Değişiklikleri kaydet');
    await expect(page.locator('input[name=title]')).toHaveValue('Kuantum fzik');
    await expect(page.locator('input[name=tags]')).toHaveValue('vize');
    await page.fill('input[name=title]', 'Kuantum fizik');
    await openMore(page);
    await page.selectOption('select[name=space]', 'Proje');
    await openMore(page);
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
    await editCard(page, 'Sabit kart');
    await page.fill('input[name=title]', 'Bunu kaydetme');
    await page.getByRole('button', { name: 'Vazgeç' }).click();
    await expect(page.locator('#card-list > li', { hasText: 'Sabit kart' })).toBeVisible();
    expect((await readCards(page))[0].title).toBe('Sabit kart');

    await page.getByRole('button', { name: 'Yeni kart' }).click();
    await expect(page.locator('#form-title')).toHaveText('Yeni kart');
    await expect(page.locator('#form-submit')).toHaveText('Çekmeceye koy');
    await expect(page.locator('input[name=title]')).toHaveValue('');
  });

  test('boş başlık kaydedilmez, hata yazılır', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Dolu kart' });
    await editCard(page, 'Dolu kart');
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
    await addCard(page, { title: 'Ana sayfa kartı', when: 0 });
    await page.getByRole('button', { name: 'Ana sayfa', exact: true }).click();
    await edit(page.locator('#home-list > li', { hasText: 'Ana sayfa kartı' }));
    await expect(page.locator('#add-form')).toBeVisible();
    await page.fill('input[name=title]', 'Ana sayfa kartı (düzeltildi)');
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await expect(page.locator('#card-list > li', { hasText: 'düzeltildi' })).toBeVisible();
  });

  test('örnek kart düzenlenince kullanıcının kartı olur, "Örnekleri kaldır" onu silmez', async ({ page }) => {
    await open(page);
    await editCard(page, 'Vize öncesi: türev kuralları');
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
    await edit(page.locator('#dusty > li'));
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await expect(page.locator('#dusty > li')).toHaveCount(0);
  });

  test('belge kaldırılır; belge adı karttan silinir', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await page.getByRole('button', { name: 'Yeni kart' }).click();
    await page.fill('input[name=title]', 'Belgeli kart');
    await page.fill('input[name=reason]', 'Deneme');
    await page.setInputFiles('input[name=file]', { name: 'ders-notu.txt', mimeType: 'text/plain', buffer: Buffer.from('merhaba') });
    await page.getByRole('button', { name: 'Çekmeceye koy' }).click();
    await expect(page.locator('#card-list > li', { hasText: 'Belge: ders-notu.txt' })).toHaveCount(1);

    await editCard(page, 'Belgeli kart');
    await expect(page.locator('#remove-file')).toBeVisible();
    await expect(page.locator('#current-file')).toHaveText('ders-notu.txt');
    await page.locator('#remove-file input').check();
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await expect(page.locator('#card-list > li', { hasText: 'Belgeli kart' })).not.toContainText('Belge:');
    expect((await readCards(page))[0].fileName).toBe('');
    // Belgesiz kartta "kaldır" kutusu görünmez
    await editCard(page, 'Belgeli kart');
    await expect(page.locator('#remove-file')).toBeHidden();
  });

  test('yeni belge seçilirse belge değişir', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await page.getByRole('button', { name: 'Yeni kart' }).click();
    await page.fill('input[name=title]', 'Değişen belge');
    await page.fill('input[name=reason]', 'Deneme');
    await page.setInputFiles('input[name=file]', { name: 'eski.txt', mimeType: 'text/plain', buffer: Buffer.from('eski') });
    await page.getByRole('button', { name: 'Çekmeceye koy' }).click();
    await editCard(page, 'Değişen belge');
    await page.setInputFiles('input[name=file]', { name: 'yeni.txt', mimeType: 'text/plain', buffer: Buffer.from('yeni') });
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await expect(page.locator('#card-list > li', { hasText: 'Belge: yeni.txt' })).toHaveCount(1);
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
    // Örnek "React render mantığı" kartı Tozlu Raf'ta ve dönüş günü 12 gün önce
    await edit(page.locator('#dusty > li', { hasText: 'React render mantığı' }));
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
      await editCard(page, 'Vize öncesi: türev kuralları');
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
    await goMore(page);
    await expect(page.locator('#spaces-panel')).toBeVisible();
  }

  test('Ayarlar\'da Alanlarım: beş varsayılan alan renkli ve simgeli', async ({ page }) => {
    await openSpaces(page);
    await expect(page.locator('#space-manager > li')).toHaveCount(5);
    await expect(page.locator('#space-limit')).toHaveText('5 / 8 alan');
    await expect(page.locator('#space-manager > li[data-space="Siber"]')).toHaveAttribute('data-icon', 'shield');
    await expect(page.locator('#space-manager > li[data-space="Siber"]')).toHaveAttribute('data-color', 'purple');
  });

  test('alan eklenir: ad, renk ve simge seçilir; formda, kartlarda ve toplu işlemde görünür', async ({ page }) => {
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
    await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
    await expect(page.locator('#spaces .space')).toHaveCount(6);
    await expect(page.locator('#spaces [data-space="Spor"]')).toHaveAttribute('data-icon', 'dumbbell');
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
    await expect(page.locator('#spaces [data-space="Güvenlik"]')).toHaveAttribute('data-color', 'rose');
    await expect(page.locator('#spaces [data-space="Siber"]')).toHaveCount(0);
  });

  test('yeniden adlandırılmış alana öneri simgesiyle ulaşır', async ({ page }) => {
    await openSpaces(page);
    await page.getByRole('button', { name: 'Siber alanını düzenle' }).click();
    await page.locator('dialog[open]').getByLabel('Alanın adı').fill('Güvenlik');
    await page.locator('dialog[open]').getByRole('button', { name: 'Kaydet' }).click();
    await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
    await page.getByRole('button', { name: 'Yeni kart' }).click();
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
    await goMore(page);
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export-button')]);
    const file = await download.path();
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(data.spaces.map((s) => s.name)).toContain('Spor');

    await page.evaluate(() => localStorage.removeItem('pocketvault.v2'));
    await page.reload();
    await goMore(page);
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
    await goMore(page);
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
  test('örnek kartta not görünür; Kartlar ekranında "Yarım kalanlar" listesi çıkar', async ({ page }) => {
    await open(page);
    const item = page.locator('#resume-list > li', { hasText: 'OWASP' });
    await expand(item);
    await expect(item.locator('.progress')).toBeVisible();
    await expect(item).toContainText('Son durum: A01 ve A02 bölümlerini okudum');
    await expect(item).toContainText('Sıradaki adım: A03 Injection bölümünü oku');
    await expect(page.locator('#card-list > li', { hasText: 'OWASP' })).toHaveCount(0);   // aynı kart iki kez görünmez
    await page.selectOption('#sort-order', 'due');               // başka sıralamada tek liste
    await expect(page.locator('#resume')).toBeHidden();
    await expect(page.locator('#card-list > li', { hasText: 'OWASP' })).toHaveCount(1);
  });

  test('yarım kalan kartın durumu düzenlemeden güncellenir; notu olan kartta ek alanlar açık gelir', async ({ page }) => {
    await open(page);
    await edit(page.locator('#resume-list > li', { hasText: 'OWASP' }));
    await expect(page.locator('#add-form')).toBeVisible();
    await expect(page.locator('input[name=nextStep]')).toBeVisible();
    await expect(page.locator('input[name=lastState]')).toHaveValue('A01 ve A02 bölümlerini okudum');
    await openMore(page);
    await page.fill('input[name=lastState]', 'A03 de bitti');
    await openMore(page);
    await page.fill('input[name=nextStep]', 'A04 bölümüne geç');
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    const cards = await readCards(page);
    const owasp = cards.find((c) => c.id === 'ornek-owasp' || c.title.includes('OWASP'));
    expect(owasp.lastState).toBe('A03 de bitti');
    expect(owasp.nextStep).toBe('A04 bölümüne geç');
    expect(owasp.sample).toBe(false);
    await expect(page.locator('#resume-list > li', { hasText: 'OWASP' })).toContainText('Sıradaki adım: A04 bölümüne geç');
  });

  test('yeni kartta not yazılır; notu silince kart listeden çıkar; kart yoksa bölüm gizli', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await expect(page.locator('#resume')).toBeHidden();       // hiç kart yok
    await page.getByRole('button', { name: 'Yeni kart' }).click();
    await page.fill('input[name=title]', 'Bitirme projesi');
    await page.fill('input[name=reason]', 'Teslim var');
    await openMore(page);
    await page.fill('input[name=lastState]', '  Giriş   sayfası bitti ');
    await openMore(page);
    await page.fill('input[name=nextStep]', 'Formu yaz');
    await page.getByRole('button', { name: 'Çekmeceye koy' }).click();
    expect((await readCards(page))[0].lastState).toBe('Giriş sayfası bitti');
    await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
    await expect(page.locator('#resume-list > li')).toHaveCount(1);

    await edit(page.locator('#resume-list > li'));
    await openMore(page);
    await page.fill('input[name=lastState]', '');
    await openMore(page);
    await page.fill('input[name=nextStep]', '');
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await page.getByRole('button', { name: 'Kartlar', exact: true }).click();
    await expect(page.locator('#resume-list > li')).toHaveCount(0);
    await expect(page.locator('#card-list > li')).toHaveCount(1);
  });

  test('dar ekranda ana sayfa ve not bloğu taşmaz', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page);
    await expand(page.locator('#resume-list > li'));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe('günün kartı', () => {
  const dustyCards = (page) => page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('pocketvault.v2'));
    const old = Date.now() - 20 * 86400000;
    for (const [id, title] of [['t1', 'Birinci tozlu'], ['t2', 'İkinci tozlu'], ['t3', 'Üçüncü tozlu']]) {
      raw.cards.push({ id, title, reason: 'r', space: 'Ders', createdAt: old, touchedAt: old, due: PV.today(Date.now(), -15) });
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

});

test.describe('bağlantılar ve zincirleme kart', () => {
  // Bağlı kartın başlığı başka kartın içinde de geçtiği için kartı başlığına (h2) göre seçeriz
  const byTitle = (page, title) => page.locator('#card-list > li').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
  async function twoCards(page) {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Türev kuralları' });
    await addCard(page, { title: 'İntegral girişi' });
  }

  test('forma kart bağlanır; bağlı kart her iki kartta da görünür; çip bağlanan karta götürür', async ({ page }) => {
    await twoCards(page);
    await edit(byTitle(page, 'İntegral girişi'));
    await openMore(page);
    await page.fill('#link-search', 'türev');
    await page.getByRole('button', { name: 'Türev kuralları kartını bağla' }).click();
    await expect(page.locator('#link-chosen')).toContainText('Türev kuralları');
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    const cards = await readCards(page);
    expect(cards.find((c) => c.title === 'İntegral girişi').links).toEqual([cards.find((c) => c.title === 'Türev kuralları').id]);
    const a = byTitle(page, 'İntegral girişi');
    await expect(a.locator('.related')).toContainText('Türev kuralları');
    // bağlantı iki yönlüdür: türev kartında da görünür
    const b = byTitle(page, 'Türev kuralları');
    await expect(b.locator('.related')).toContainText('İntegral girişi');
    await expand(b);
    await b.locator('.link-chip', { hasText: 'İntegral girişi' }).click();
    await expect(page.locator('#card-list > li.flash')).toContainText('İntegral girişi');
  });

  test('bağlı kart silinince bağlantı kalmaz', async ({ page }) => {
    await twoCards(page);
    await edit(byTitle(page, 'İntegral girişi'));
    await openMore(page);
    await page.fill('#link-search', 'türev');
    await page.getByRole('button', { name: 'Türev kuralları kartını bağla' }).click();
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await menuItem(byTitle(page, 'Türev kuralları'), 'Sil');
    await page.locator('dialog[open]').getByRole('button', { name: 'Sil' }).click();
    await expect(byTitle(page, 'İntegral girişi').locator('.related')).toHaveCount(0);
    expect((await readCards(page))[0].links).toEqual([]);
  });

  test('yeni kartta kendisi ve seçilenler aramada çıkmaz; çip × ile kaldırılır', async ({ page }) => {
    await twoCards(page);
    await page.getByRole('button', { name: 'Yeni kart' }).click();
    await page.fill('input[name=title]', 'Üçüncü');
    await page.fill('input[name=reason]', 'r');
    await openMore(page);
    await page.fill('#link-search', 'türev');
    await page.getByRole('button', { name: 'Türev kuralları kartını bağla' }).click();
    await openMore(page);
    await page.fill('#link-search', 'türev');
    await expect(page.locator('#link-results')).toBeHidden();                    // seçilen tekrar önerilmez
    await page.getByRole('button', { name: 'Türev kuralları bağlantısını kaldır' }).click();
    await expect(page.locator('#link-chosen')).toBeHidden();
    await openMore(page);
    await page.fill('#link-search', 'türev');
    await expect(page.locator('#link-results')).toBeVisible();
  });

  test('Bitirdim: "bu bir soru doğurdu" yeni kartı bitirilen karta bağlı açar', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Ana konu' });
    await page.locator('#card-list > li', { hasText: 'Ana konu' }).getByRole('button', { name: 'Bitirdim' }).click();
    const d = page.locator('dialog[open]');
    await d.locator('textarea').fill('Şunu öğrendim');
    await d.getByLabel('Bu bir soru doğurdu').check();
    await d.getByRole('button', { name: 'Bitir' }).click();
    await expect(page.locator('#add-form')).toBeVisible();
    await expect(page.locator('#link-chosen')).toContainText('Ana konu');
    await expect(page.locator('input[name=reason]')).toHaveValue('"Ana konu" kartından doğdu');
    await page.fill('input[name=title]', 'Devam sorusu');
    await page.getByRole('button', { name: 'Çekmeceye koy' }).click();
    const cards = await readCards(page);
    const parent = cards.find((c) => c.title === 'Ana konu');
    const child = cards.find((c) => c.title === 'Devam sorusu');
    expect(child.links).toEqual([parent.id]);
    // biten ebeveynde de görünür ve oraya gidilebilir
    await page.getByRole('button', { name: 'Tamamlananlar', exact: true }).click();
    await expect(page.locator('#timeline > li', { hasText: 'Ana konu' }).locator('.related')).toContainText('Devam sorusu');
  });

  test('yedek bağlantıları taşır', async ({ page }) => {
    await twoCards(page);
    await edit(byTitle(page, 'İntegral girişi'));
    await openMore(page);
    await page.fill('#link-search', 'türev');
    await page.getByRole('button', { name: 'Türev kuralları kartını bağla' }).click();
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await goMore(page);
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export-button')]);
    const file = await download.path();
    await page.evaluate(() => localStorage.removeItem('pocketvault.v2'));
    await page.reload();
    await goMore(page);
    await page.setInputFiles('#import-file', file);
    await page.locator('dialog[open]').getByRole('button', { name: 'Yükle' }).click();
    await expect(page.locator('#backup-status')).toContainText('2 kart yüklendi');
    const cards = await readCards(page);
    expect(cards.find((c) => c.title === 'İntegral girişi').links).toHaveLength(1);
  });
});

test.describe('biten kartı düzenleme', () => {
  async function finishOne(page, title = 'Bitecek kart') {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title });
    await page.locator('#card-list > li', { hasText: title }).getByRole('button', { name: 'Bitirdim' }).click();
    const d = page.locator('dialog[open]');
    await d.locator('textarea').fill('Eski çıktı');
    await d.getByLabel('Tekrar hatırlat').check();
    await d.getByRole('button', { name: 'Bitir' }).click();
    await page.getByRole('button', { name: 'Tamamlananlar', exact: true }).click();
  }

  test('biten kart düzenlenir; bitirme zamanı ve tekrar döngüsü korunur', async ({ page }) => {
    await finishOne(page);
    const before = (await readCards(page))[0];
    await edit(page.locator('#timeline > li', { hasText: 'Bitecek kart' }));
    const d = page.locator('dialog[open]');
    await d.getByLabel('Başlık').fill('Düzeltilmiş başlık');
    await d.getByLabel('Bundan ne çıktı?').fill('Yeni çıktı');
    await d.getByLabel('Etiketler').fill('vize, analiz');
    await d.getByRole('button', { name: 'Kaydet' }).click();
    await expect.poll(async () => (await readCards(page))[0].title).toBe('Düzeltilmiş başlık');
    const after = (await readCards(page))[0];
    expect(after.outcome).toBe('Yeni çıktı');
    expect(after.tags).toEqual(['vize', 'analiz']);
    expect([after.doneAt, after.step, after.due, after.repeat]).toEqual([before.doneAt, before.step, before.due, before.repeat]);
    await expect(page.locator('#timeline > li', { hasText: 'Düzeltilmiş başlık' })).toContainText('Yeni çıktı');
  });

  test('boş "ne çıktı" kaydedilmez, hata yazılır', async ({ page }) => {
    await finishOne(page);
    await edit(page.locator('#timeline > li', { hasText: 'Bitecek kart' }));
    const d = page.locator('dialog[open]');
    await d.getByLabel('Bundan ne çıktı?').fill('   ');
    await d.getByRole('button', { name: 'Kaydet' }).click();
    await expect(d.locator('.error')).toHaveText('"Ne çıktı" boş olamaz.');
    await d.getByRole('button', { name: 'Vazgeç' }).click();
    expect((await readCards(page))[0].outcome).toBe('Eski çıktı');
  });

  test('tekrar bekleyen kart kartlar ekranından da düzenlenir', async ({ page }) => {
    await open(page);
    const review = page.locator('#card-list > li.review').first();
    await expect(review).toBeVisible();
    await edit(review);
    const d = page.locator('dialog[open]');
    await d.getByLabel('Başlık').fill('Tekrar başlığı düzeltildi');
    await d.getByRole('button', { name: 'Kaydet' }).click();
    await expect(page.locator('#card-list > li.review', { hasText: 'Tekrar başlığı düzeltildi' })).toBeVisible();
  });

});

test.describe('küçük düzeltmeler', () => {
  test('dosya seçici Türkçe: seçilen dosyanın adı görünür, form sıfırlanınca geri döner', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Yeni kart' }).click();
    await expect(page.locator('#file-name')).toHaveText('Dosya seçilmedi');
    await page.setInputFiles('input[name=file]', { name: 'ders-notu.txt', mimeType: 'text/plain', buffer: Buffer.from('merhaba') });
    await expect(page.locator('#file-name')).toHaveText('ders-notu.txt');
    await page.fill('input[name=title]', 'Dosyalı');
    await page.fill('input[name=reason]', 'r');
    await page.getByRole('button', { name: 'Çekmeceye koy' }).click();
    await page.getByRole('button', { name: 'Yeni kart' }).click();
    await expect(page.locator('#file-name')).toHaveText('Dosya seçilmedi');
  });

  test('kart satırındaki ayrıntılar parçalara bölünür ve metni aynı kalır', async ({ page }) => {
    await open(page);
    const meta = page.locator('#card-list > li .meta').first();
    await expect(meta.locator('.part').first()).toBeVisible();
    await expect(page.locator('#resume-list > li', { hasText: 'OWASP' })).toContainText(/Siber.*Yarın/);
  });
});

test.describe('geri bildirim formu', () => {
  test('üç soru tek mesaja birleşir, boş form gönderilmez', async ({ page }) => {
    const sent = [];
    await page.route('https://api.web3forms.com/submit', async (route) => {
      sent.push(JSON.parse(route.request().postData()));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
    });
    await openHome(page);
    await goMore(page);
    await expect(page.getByRole('heading', { name: 'Saklıca nedir?' })).toBeVisible();

    const form = page.locator('#message-form');
    await form.getByRole('button', { name: 'Gönder' }).click();
    await expect(page.locator('#message-status')).toContainText('En az bir soruya');
    expect(sent).toHaveLength(0);

    await form.getByLabel('Neyi sevdin?').fill('Kartların sade olması');
    await form.getByLabel('Nerede takıldın?').fill('Yedeği nereden indireceğimi bulamadım');
    await form.getByRole('button', { name: 'Gönder' }).click();
    await expect(page.locator('#message-status')).toContainText('teşekkürler');
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe('Saklıca: geri bildirim');
    expect(sent[0].message).toBe('Sevdiği: Kartların sade olması\n\nTakıldığı yer: Yedeği nereden indireceğimi bulamadım');
    await expect(form.getByLabel('Neyi sevdin?')).toHaveValue('');
  });

  test('gönderilemezse hata mesajı görünür ve yazılanlar silinmez', async ({ page }) => {
    await page.route('https://api.web3forms.com/submit', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'hata' }) }));
    await openHome(page);
    await goMore(page);
    const form = page.locator('#message-form');
    await form.getByLabel('Neyi değiştirirdin?').fill('Renkleri');
    await form.getByRole('button', { name: 'Gönder' }).click();
    await expect(page.locator('#message-status')).toContainText('Gönderilemedi');
    await expect(form.getByLabel('Neyi değiştirirdin?')).toHaveValue('Renkleri');
  });
});

test.describe('çekmece teması', () => {
  const TOP = { dawn: 'rgb(185, 208, 234)', day: 'rgb(143, 205, 246)', sunset: 'rgb(255, 214, 147)', evening: 'rgb(18, 26, 51)' };
  const top = (page) => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  const barColor = (page) => page.locator('meta[name="theme-color"]').getAttribute('content');
  const pick = (page, name) => page.getByRole('radio', { name, exact: true }).check();
  const setClock = (page, time) => page.clock.install({ time: new Date(`2026-12-25T${time}+03:00`) });

  test('otomatik: uygulama açıkken dört vakit sırayla gelir, durum çubuğu da uyar', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await setClock(page, '04:58:00');
    await openHome(page);
    expect(await top(page)).toBe(TOP.evening);
    for (const [wait, name, bar] of [
      ['03:00', 'dawn', '#B9D0EA'], ['02:00:00', 'day', '#8FCDF6'], ['10:00:00', 'sunset', '#FFD693'], ['02:00:00', 'evening', '#121A33'],
    ]) {
      await page.clock.fastForward(wait);
      expect(await top(page), name).toBe(TOP[name]);
      expect(await barColor(page)).toBe(bar);
    }
  });

  test('vakit değişince renkler yaklaşık 2 saniyede geçer', async ({ page }) => {
    await setClock(page, '16:59:00');
    await openHome(page);
    await page.clock.fastForward('01:01');
    const shift = await page.evaluate(() => document.documentElement.getAnimations()
      .filter((a) => a.transitionProperty === '--ground-1').map((a) => a.effect.getTiming().duration));
    expect(shift).toEqual([2000]);
    await expect.poll(() => top(page)).toBe(TOP.sunset);
    await page.clock.fastForward('00:03');
    await expect(page.locator('html')).not.toHaveClass(/theme-shift/);
  });

  test('hareketi azaltma açıksa renkler hemen değişir', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await setClock(page, '16:59:00');
    await openHome(page);
    await page.clock.fastForward('01:01');
    expect(await top(page)).toBe(TOP.sunset);
    expect(await page.evaluate(() => document.documentElement.getAnimations().length)).toBe(0);
  });

  test('görünüm ayarı: beş seçenek, seçim hatırlanır, kartlara dokunmaz', async ({ page }) => {
    await setClock(page, '12:00:00');
    await openHome(page);
    const before = await page.evaluate(() => localStorage.getItem('pocketvault.v2'));
    await goMore(page);
    await expect(page.locator('#theme-options label')).toHaveText(['Otomatik', 'Şafak', 'Gündüz', 'Gün batımı', 'Akşam']);
    await expect(page.locator('#theme-options input').first()).toBeChecked();
    for (const [label, name] of [['Şafak', 'dawn'], ['Gün batımı', 'sunset'], ['Akşam', 'evening']]) {
      await pick(page, label);
      expect(await top(page)).toBe(TOP[name]);
      await page.reload();
      expect(await top(page)).toBe(TOP[name]);
      await goMore(page);
      await expect(page.getByRole('radio', { name: label, exact: true })).toBeChecked();
    }
    await pick(page, 'Otomatik');
    expect(await top(page)).toBe(TOP.day);
    expect(await page.evaluate(() => localStorage.getItem('pocketvault.v2'))).toBe(before);
  });

  test('önceki sürümde yapılan seçim korunur', async ({ page }) => {
    await setClock(page, '12:00:00');
    await page.addInitScript(() => localStorage.setItem('pocketvault.theme', 'evening'));
    await openHome(page);
    expect(await top(page)).toBe(TOP.evening);
  });

  test('zemin sabittir, sayfa kayınca kaymaz; dar ekranda taşma olmaz', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openHome(page);
    expect(await page.evaluate(() => getComputedStyle(document.body, '::before').position)).toBe('fixed');
    await goMore(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    expect(await page.evaluate(() => [...document.querySelectorAll('#theme-options span')].every((n) => n.scrollWidth <= n.clientWidth))).toBe(true);
  });

  test('zeminin üstündeki yazılar dört vakitte de okunaklıdır (kontrast en az 4,5)', async ({ page }) => {
    await openHome(page);
    for (const name of Object.keys(TOP)) {
      const worst = await page.evaluate((theme) => {
        Theme.set(theme);
        const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const root = getComputedStyle(document.documentElement);
        const light = (token) => {
          ctx.fillStyle = root.getPropertyValue(token).trim();
          ctx.fillRect(0, 0, 1, 1);
          const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
        return Math.min(...['--ink', '--ground-ink', '--ground-muted', '--ground-link']
          .flatMap((text) => [1, 2, 3, 4].map((n) => ratio(text, `--ground-${n}`))));
      }, name);
      expect(worst, name).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('dört vakitte düzen aynıdır; öne çıkan kart akşam sarıdır', async ({ page }) => {
    await openHome(page);
    const layout = () => page.evaluate(() => [...document.querySelectorAll('#home-view *, nav *')].map((n) => {
      const b = n.getBoundingClientRect();
      return [b.x, b.y, b.width, b.height].map(Math.round).join();
    }));
    await page.evaluate(() => Theme.set('day'));
    const day = await layout();
    for (const name of ['dawn', 'sunset', 'evening']) {
      await page.evaluate((theme) => Theme.set(theme), name);
      expect(await layout(), name).toEqual(day);
    }
    await expect(page.locator('#home-list > li').first()).toHaveCSS('background-color', 'rgb(255, 210, 122)');
  });

  test('kart kaydedilince çekmece açılıp kapanır', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await page.evaluate(() => {
      const box = document.querySelector('#drawer-play');
      window.seen = [];
      new MutationObserver(() => window.seen.push(box.hidden)).observe(box, { attributeFilter: ['hidden'] });
    });
    await addCard(page, { title: 'Çekmecelik' });
    await expect(page.locator('#toast')).toContainText('Kart çekmecede');
    await expect(page.locator('#drawer-play')).toBeHidden();
    expect(await page.evaluate(() => window.seen)).toEqual([false, true]);
  });

  test('hareketi azaltma açıksa animasyon oynamaz', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await page.evaluate(() => {
      window.played = false;
      new MutationObserver(() => { window.played = true; }).observe(document.querySelector('#drawer-play'), { attributeFilter: ['hidden'] });
    });
    await addCard(page, { title: 'Sessiz kart' });
    await expect(page.locator('#toast')).toContainText('Kart çekmecede');
    expect(await page.evaluate(() => window.played)).toBe(false);
  });

  test('sıradaki kartlar çekmeceden görünür, dokununca karta gider', async ({ page }) => {
    await open(page);
    await clearSamples(page);
    await addCard(page, { title: 'Uzak kart', when: 9 });
    await addCard(page, { title: 'Yakın kart', when: 1 });
    await page.getByRole('button', { name: 'Ana sayfa' }).click();
    const peek = page.locator('#home-peek .peek-card');
    await expect(peek).toHaveText(['Yakın kart Yarın', /Uzak kart/]);
    await peek.first().click();
    await expect(page.locator('#card-list > li', { hasText: 'Yakın kart' })).toBeInViewport();
  });
});

test.describe('"Nasıl kullanılır?" ekranı', () => {
  const help = (page) => page.locator('#help');

  test('her ekrandaki "?" ve Ayarlar satırı aynı ekranı açar; kapatınca kalınan ekrana dönülür', async ({ page }) => {
    await openHome(page);
    for (const view of ['home', 'cards', 'timeline', 'more']) {
      await page.locator(`nav [data-view=${view}]`).click();
      await expect(help(page)).toBeHidden();
      await page.locator('.help-button').click();
      await expect(help(page).getByRole('heading', { level: 3 })).toHaveText([
        '1. Sakla', '2. Gününü seç', '3. Günü gelince bak',
        'Düğmeler ne işe yarar?', 'Başka uygulamadan nasıl eklerim?', 'Kartlarım nerede duruyor?',
      ]);
      await page.getByRole('button', { name: 'Kapat', exact: true }).click();
      await expect(help(page)).toBeHidden();
      await expect(page.locator(`#${view}-view`)).toBeVisible();
    }
    const first = page.locator('#more-view > :is(button, details)').first();
    await expect(first).toHaveText('Nasıl kullanılır?');
    await first.click();
    await expect(help(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#more-view')).toBeVisible();
  });

  test('yarım yazılan kart yardım açılıp kapanınca silinmez', async ({ page }) => {
    await openHome(page);
    await page.locator('#add-button').click();
    await page.fill('input[name=title]', 'Yarım kart');
    await page.fill('input[name=reason]', 'Bitmedi');
    await page.getByRole('radio', { name: '1 hafta' }).check();
    await page.locator('.help-button').click();
    await page.keyboard.press('n');   // kısayollar arkadaki formu sıfırlamamalı
    await page.getByRole('button', { name: 'Kapat', exact: true }).click();
    await expect(page.locator('#add-form')).toBeVisible();
    await expect(page.locator('input[name=title]')).toHaveValue('Yarım kart');
    await expect(page.locator('input[name=reason]')).toHaveValue('Bitmedi');
    await expect(page.getByRole('radio', { name: '1 hafta' })).toBeChecked();
  });

  test('kendiliğinden açılmaz; ana sayfadaki bağlantı yalnızca ilk kez açanlara, yardıma bakana kadar görünür', async ({ page }) => {
    await openHome(page);
    await expect(help(page)).toBeHidden();
    const link = page.locator('#help-link');
    await expect(link).toBeVisible();
    await page.reload();
    await expect(link).toBeVisible();
    await link.click();
    await expect(help(page)).toBeVisible();
    await page.getByRole('button', { name: 'Kapat', exact: true }).click();
    await expect(link).toBeHidden();
    await page.reload();
    await expect(link).toBeHidden();
  });

  test('uygulamayı önceden kullananlara ana sayfada bağlantı çıkmaz', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('pocketvault.seeded', '1'));
    await openHome(page);
    await expect(page.locator('#help-link')).toBeHidden();
    await expect(page.locator('.help-button')).toBeVisible();
  });

  test('dar ekranda taşmaz, sorular açılıp kapanır', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openHome(page);
    await page.locator('.help-button').click();
    const questions = help(page).locator('details');
    await questions.evaluateAll((all) => all.forEach((d) => { d.open = true; }));
    expect(await help(page).evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true);
    const last = questions.last();
    await last.locator('summary').click();
    await expect(last.locator('p')).toBeHidden();
  });

  test('internetsiz de açılır', async ({ page, context }) => {
    await openHome(page);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise((done) => { navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }); });
    });
    await context.setOffline(true);
    await page.reload();
    await page.locator('.help-button').click();
    await expect(help(page).getByRole('heading', { name: '1. Sakla' })).toBeVisible();
    await context.setOffline(false);
  });
});
