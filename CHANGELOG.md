# Değişiklik günlüğü

## 3.5.1
- Hiçbir yerde kullanılmayan kod ve ekran görüntüleri silindi. Uygulamanın görünümü ve davranışı aynı.
- README kısaldı.

## 3.5.0
- **"Nasıl kullanılır?" ekranı:** üç adım ve açılıp kapanan üç soru. Her ekranın sağ üstündeki "?" düğmesinden ve Ayarlar'ın en üstünden açılır, kendiliğinden açılmaz.
- Kapatınca kaldığın ekrana dönersin, yarım yazdığın kart durur. İnternetsiz de açılır.
- Uygulamayı ilk kez açanlar ana sayfada küçük bir "Nasıl kullanılır?" bağlantısı görür.
- Sitenin yeni adresi: https://duygukrkrt.github.io/saklica/. Paylaşım görseli ve 404 sayfası bu adresi kullanır.
- Tarayıcı testleri 95.

## 3.4.0
- Yeni uygulama simgesi: telefon ana ekranında, iPhone'da ve paylaşım görselinde dört vaktin çekmecesi.
- Tarayıcı sekmesinde ve uygulamanın içinde sade "Dört vakit" logosu.

## 3.3.0
- **Günün dört vakti:** yeşil tema kalktı. Renkler telefonun saatine göre değişir: şafak (05.00), gündüz (07.00), gün batımı (17.00), akşam (19.00).
- Zemin yukarıdan aşağı geçişlidir ve sayfa kayınca kaymaz.
- Uygulama açıkken vakit değişirse renkler 2 saniyede geçer; hareketi azaltma ayarı açıksa hemen değişir.
- Ayarlar → Görünüm'de beş seçenek var. Daha önce yapılan seçim korunur.
- Solan kartlar saydamlaşmıyor, yazıları okunaklı kalıyor.
- Birim testleri 85, tarayıcı testleri 89.

## 3.2.1
- Örnek türev kartındaki "Cuma günü vize var" yazısı düzeltildi, sınav tarihiyle çelişmiyor.
- "Örnek kartlar yüklü" kutusu yalnızca ana sayfada görünür.
- Telefondaki alt menüde + düğmesinin altında "Yeni kart" yazar.
- Tarayıcı testleri 84.

## 3.2.0
- **Çekmece teması:** kartların üstünde alan etiketi, altta kulplu çekmece menü. Sıradaki iki kart ana sayfada çekmeceden görünür.
- **Gündüz ve akşam görünümü:** 07.00-19.00 arası gündüz, sonrası akşam. Ayarlar → Görünüm'den Otomatik, Gündüz ya da Akşam seçilir.
- Kaydet düğmesinde "Çekmeceye koy" yazar. Kart kaydedilince çekmece açılıp kapanır; hareketi azaltma ayarı açıksa oynamaz.
- Yeni kart formunda alan, formun üstündeki etiketten seçilir.
- Başlıklarda Bricolage Grotesque, diğer yerlerde Figtree. Uygulama ikonu yenilendi.
- Birim testleri 84, tarayıcı testleri 82.

## 3.1.0
- **Günü gelen kart nedenini sorar:** "Bunu şunun için saklamıştın. Hâlâ lazım mı?" Cevaplar: Şimdi bakıyorum (link varsa açar), Sonra (yarın, 3 gün, 1 hafta), Artık gerekmiyor (arşive kalkar, silinmez).
- İki kez erteleme sınırı kalktı; kart kaç kez ertelendiğini söyler.
- **Paylaş menüsünden kaydetme:** Android'de ana ekrana eklenen Saklıca, Paylaş menüsünde görünür. Paylaşılan içerik sunucuya gönderilmez.
- Birim testleri 80, tarayıcı testleri 77.

## 3.0.0
**Düzeltme**
- Dönüş tarihi 10 günden ileride olan kartlar, günü gelmeden Tozlu Raf'a ya da arşive düşüyordu ve o gün ana sayfada çıkmıyordu. Sayaç artık dönüş gününden sonra başlıyor. Erken arşivlenen kartlar açılışta geri geliyor.

**Kaldırılanlar**
- Ruh hali, süre, zaman kapsülü, bilgi haritası ve hafıza raporu. Eski kartlar ve yedekler çalışır: kapsüller, açılacakları gün dönen normal karta çevrilir.
- "Baktım" düğmesi, ana sayfadaki sayaçlar ve hafta şeridi.

**Sadeleşenler**
- Ana sayfa bugünün kartlarıyla başlar.
- Kartta başlık, neden ve tarih görünür; gerisi başlığa dokununca açılır. "Düzenle" ve "Sil" ⋯ menüsünde.
- Yeni kart formunda link/not ve "Ne zaman döneceksin?" (yarın, 3 gün, 1 hafta, tarih seç) öne alındı.
- Kartlar ekranında yarım kalan kart iki kez görünmez, süzgeçler alan ve sıralamaya indi.
- "Daha fazla" ekranı "Ayarlar" oldu, bölümler açılır kapanır.
- Birim testleri 78, tarayıcı testleri 74.

## 2.7.4
- Başlıklar dengeli kırılıyor, paragraf sonunda tek kelime kalmıyor.
- Tozlu Raf, Arşiv ve harita ayrıntısı iç içe kutu olmaktan çıktı.
- Kart yokken tekrar eden metin ve boş "Bekleyenler" başlığı kaldırıldı.

## 2.7.3
Slop denetiminden sonra:
- Kartlardaki renkli yan şeritler kalktı, alan rengi meta satırındaki noktada.
- Harita arkasındaki noktalı ızgara ve pencere arkası bulanıklık kaldırıldı.
- 12 pikselden küçük yazılar büyütüldü.
- README'nin ilk satırı tek cümlelik tanım oldu, "Unuttum" bildirimi sadeleşti.
- Paylaşım önizlemesi (`og.png`) ve 404 sayfası eklendi.
- `docs/` altına slop denetimi, slop örnekleri, geri bildirimler ve "nasıl çalışıyor" notları eklendi.

## 2.7.2
Bir kullanıcının geri bildirimine göre:
- **Geniş ekranda menü üste alındı:** yatay sekmeler ve "Yeni kart" düğmesi; içerik tüm genişliği kullanır. Telefonda alt menü kaldı.
- **Bildirim durumu açıklandı:** Saklıca bildirim göndermez; "Daha fazla" ekranındaki bölüm "Telefonda hatırlatma" adını aldı ve takvim dosyasını anlatıyor.
- Birim testleri 88, tarayıcı testleri 88.

## 2.7.1
Gerçek kullanıcıların geri bildirimlerine göre:
- **Yeni kart formu iki alanla açılır:** Başlık ve Neden. Link/not, alan, süre, dönüş tarihi, ruh hali, etiket ve diğerleri "+ Daha fazla seçenek" içinde. Boş bırakılan alanlar varsayılanla dolar.
- **Kart yokken ana sayfa** boş kutular yerine "Saklıca nasıl çalışır?" adımlarını ve "İlk kartını ekle" düğmesini gösterir.
- **Kartlar ekranında sıralama:** Önerilen, Dönüş tarihi ya da En yeni. Ana sayfa değişmedi.
- Birim testleri 88, tarayıcı testleri 88.

## 2.7.0
- **Yeni tasarım:** sıcak krem zemin, beyaz kartlar, ince kenarlıklar, espresso kahve düğmeler. Her zaman açık tema. Logo ve ikonlar kahveye boyandı.
- **Sade ana sayfa:** "Bugün" başlığı, üç küçük sayaç, 7 günlük şerit, günün kartı ve bekleyenler. Alan kutuları ana sayfadan kalktı; alanlar "Daha fazla → Alanlarım"da.
- **Yeni kart formu kısaldı:** Başlık, Neden, Link/not, Alan, Süre, Dönüş tarihi, Ruh hali, Etiketler. Gerisi "+ Daha fazla detay" içinde.
- **Kartlar:** yuvarlak arama çubuğu, alan çipleri, "Yarım kalanlar" burada. Tozlu Raf ve Arşiv açılır-kapanır çekmece oldu.
- **"Ne çıktı?" → "Tamamlananlar"**, "Tozunu al" → "İncele". Duygusal ve süslü metinler sadeleştirildi.
- **Bilgi haritası** artık "Daha fazla" ekranından açılır; telefonda yana taşmaz, ekrana göre ölçeklenir.
- Depolama biçimi ve `logic.js` değişmedi; kartlar ve yedekler aynen çalışır.
- Birim testleri 88, tarayıcı testleri 86.

## 2.6.0
- **Geri bildirim formu üç soruya ayrıldı:** "Neyi sevdin?", "Neyi değiştirirdin?", "Nerede takıldın?". İstediğine cevap vermek yeterli; cevaplar tek mesajda birleşip gönderilir. Gönderilemezse yazdıkların silinmez.
- **"Saklıca nedir?"** bölümü ("Daha fazla" ekranı): uygulamanın ne için yapıldığı iki üç cümleyle.
- **Yeni görünüm:** pudra pembesi zemin, gül rengi düğmeler, alanlar için pastel kutular. Logo ve uygulama ikonları gül tonlarına boyandı.
- Bir iki kalıp metin sadeleştirildi. README kısaltıldı.
- Depolama biçimi değişmedi.
- Birim testleri 88, tarayıcı testleri 85.

## 2.5.0
- **Kart bağlantıları:** kartlara en fazla 8 kart bağlanır; bağlantı iki yönlüdür ve kartta "Bağlı kartlar" olarak görünür. Silinen kartın bağlantıları temizlenir; yedek bağlantıları taşır.
- **Zincirleme kart:** kartı bitirirken "Bu bir soru doğurdu" ile bağlı yeni kart açılır.
- **Bilgi haritası:** bağlı kartlar ağ olarak, alan rengiyle; dokununca ayrıntı ve komşular. Bağlı gruplar listesi eşlik eder.
- **Biten ve tekrar bekleyen kartlar düzenlenir;** bitirme zamanı ve tekrar geçmişi korunur.
- **Kilitli kapsülün başlığı** düzeltilebilir (içerik gizli kalır).
- Küçük düzeltmeler: dosya seçici Türkçe ("Dosya seç / Dosya seçilmedi"), kart satırındaki ayrıntılar parça parça sarılır.
- Depolama biçimi değişmedi; eski kartlar ve yedekler bağlantısız açılır.
- Birim testleri 88, tarayıcı testleri 83.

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
