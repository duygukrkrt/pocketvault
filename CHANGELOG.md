# Değişiklik günlüğü

## 2.4.0
- **Nerede kalmıştım?:** kartta "Son durum" ve "Sıradaki adım". Ana sayfada "Kaldığın yerden devam et" listesi, kartta not bloğu, aramada bulunur. Kilitli kapsülün notu gizli kalır.
- **Başka birini göster:** günün keşif kartında sıradaki aday.
- **Ana sayfada haftalık özet:** son 7 günün cümlesi ve 7 günlük şerit (telefonda da görünür).
- **Kişisel hafıza raporu:** alana göre hatırlama, en çok çalışılan gün, ortanca bitirme süresi, tozlanma payı, son 4 hafta; Markdown olarak kopyalanır. Mevcut kart geçmişinden hesaplanır, yeni depolama yok.
- Depolama biçimi ve yedekler değişmedi; eski kartlar notsuz açılır.
- Birim testleri 75, tarayıcı testleri 66.

## 2.3.0
- **Kendi alanların:** alan adı, rengi ve simgesi kullanıcıya ait. Ekle, düzenle, sırala, sil (en fazla 8 alan, 8 renk, 14 simge). Ana sayfadaki kutular alanın rengini taşır.
- Alan adı değişince kartlar yeni adı alır; alan silinirken kartlar seçilen alana taşınır.
- Otomatik alan önerisi ve "tekrar hatırlat" varsayılanı, adı değişmiş alanlarda da simge üzerinden çalışır.
- Alanlar yedeğe girer. Alan listesi olmayan eski yedekler ve kayıtlar olduğu gibi yüklenir; kartların ihtiyacı olan alanlar kendiliğinden oluşur. Depolama anahtarları değişmedi.
- Birim testleri 65, tarayıcı testleri 51.

## 2.2.0
- **Yeni ad ve yüz: Saklıca.** Fıstık yeşili tasarım sistemi (limon zemin, adaçayı vurgu, zeytin düğme), yeni logo (lastikli ajanda), uygulama ikonları (PNG, maskable ve iOS dahil), daha sıcak bir dil ("Aklında kalanlar, burada.").
- **Ana sayfa:** bugün nereden devam edileceği, sayaçlar, alanlara göre pastel kutular.
- **Bugün sana bunu hatırlatalım:** günlük tek kartlık keşif (tozlu, arşivlenmiş ya da eski bitmiş kart).
- **Masaüstü düzeni:** sol menü ve iki sütunlu ana sayfa ile kartlar.
- **Klavye kısayolları:** `/` ara, `N` yeni kart. Boş durumlar yönlendiriyor.
- **Yazı tipi (Inter) projeyle birlikte gelir**, dışarıya istek gitmez; çevrimdışı çalışır.
- **Kart düzenleme:** açık kartlar düzenlenebilir (belge değiştirilir ya da kaldırılır). Kimlik, oluşturulma zamanı ve erteleme hakkı korunur. Örnek kart düzenlenince kullanıcının kartı olur. Kilitli kapsül açılana kadar düzenlenmez.
- Depolama anahtarları, yedek biçimi ve takvim kimlikleri değişmedi: mevcut kartlar ve yedekler olduğu gibi çalışır.
- Birim testleri 52, tarayıcı testleri 41.

## 2.1.0
- **Sınav modu:** karta sınav tarihi; tekrarlar sınava yaklaştıkça sıklaşır, sınav gününden sonraya kalmaz. Ana ekranda en yakın sınav sayacı.
- **Etiketler:** karta etiket, `#etiket` ile arama, karttaki etikete tıklayarak süzme, form içinde sık kullanılan etiket önerileri.
- **Toplu işlem:** seçim modu; alan değiştir, etiket ekle, sil.
- **Haftalık özet:** biten kart, hatırlama oranı, en çok unutulan alan, geçen haftayla fark.
- **Hızlı ekleme:** yer imi düğmesi; link ve başlık forma hazır dolar.
- **Takvime aktar (.ics):** dönüş, tekrar, kapsül ve sınav günleri; başlık gizleme seçeneği.
- **Tarayıcı testleri (Playwright)** ve **GitHub Pages ile otomatik yayın**.
- Birim testleri 24'ten 39'a çıktı.

## 2.0.0
- Aralıklı tekrar (1, 3, 7, 14 gün), Tozlu Raf ve arşiv, zaman kapsülü, enerji filtresi.
- Link rozeti ve otomatik süre/alan önerisi, örnek kartlar.
- JSON yedek (kartlar ve belgeler), eski kayıtların otomatik taşınması.
- Yeni tasarım (açık tema), PWA, içerik güvenlik politikası (CSP), saf mantık + birim testleri + CI.
