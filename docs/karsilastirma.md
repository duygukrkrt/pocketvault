# Benzer projelerle karşılaştırma

Saklıca'ya benzeyen üç GitHub projesini seçtim. Üçünün de canlı bir sürümü ya da demosu var. README'lerini ve sayfalarını Aralık 2026'da okudum.

**Saklıca tek cümleyle:** kaydedip unuttuğu link ve notları geri bulmak isteyen öğrenciler için, her kartta "neden sakladım" diye sordurup zamanı gelince kartı önüne getiren kart kutusu.

## Özet tablo

| | Saklıca | Recall | flashcards | Karakeep |
|---|---|---|---|---|
| Ne yapıyor | Link/not kartı, dönüş günü, tekrar | Kart tekrar uygulaması (FSRS) | Markdown destelerle tekrar | Link, not, resim biriktirme |
| Hesap | Yok | Yok | İsteğe bağlı (GitHub ile) | Self-host ya da bulut hesabı |
| Veri nerede | Tarayıcıda | Tarayıcıda (IndexedDB) | Tarayıcıda, girişte senkron | Kendi sunucunda |
| Hatırlatma | Takvim dosyası, bildirim yok | Sayfada belirtilmemiş | Giriş yapınca hatırlatıcı | Sayfada belirtilmemiş |
| Dil | Türkçe | İngilizce, Endonezce | İngilizce | Çok dilli |
| Kurulum | Yok, siteyi aç | Yok, PWA | Yok (kart yazmak için GitHub deposu) | Sunucu gerekir, demo salt okunur |

## 1. Recall

- **Repo:** https://github.com/Madlezz/Recall
- **Site:** https://madlezz.github.io/Recall

**Ne yapıyor:** FSRS tabanlı aralıklı tekrar uygulaması. Cevabı gösterdikten sonra Again, Hard, Good, Easy diye puan veriyorsun. Cloze, Markdown, LaTeX ve kod içeren kartlar var. Anki dosyası, CSV ve Markdown içe aktarılabiliyor.

**İyi yaptığı:**
- Hesap gerektirmiyor, veri tarayıcıda duruyor.
- İstatistik, ısı haritası, günlük hedef ve seri (streak) var. Alışkanlık oluşturmak için güçlü.
- Anki'den kart getirebilmek, mevcut kullanıcıyı kaybetmemek için akıllıca.
- Klavye kısayolları ve mobilde kaydırma hareketleri var.

**Takıldığı yer:**
- Dili İngilizce ve Endonezce, Türkçe yok.
- Ürün kart tekrarı üzerine kurulu. README'sinde link ya da makaleyi "sonra bakarım" diye kaydetmeye dair bir özellik geçmiyor.
- Cihazlar arası eşitleme için kendi sunucunu kurman gerekiyor.
- Mobilde yerel uygulama değil, yüklenebilir PWA.

**Saklıca'nın farkı:** Recall bildiğin şeyi ezberletiyor. Saklıca henüz öğrenmediğin ya da yarım bıraktığın şeyi (link, not, belge) kaydettiriyor ve nedenini yazdırıyor. Kartı "yaptım" ya da "unuttum" diye değerlendiriyorsun, puan vermiyorsun.

## 2. flashcards (thomasrribeiro)

- **Repo:** https://github.com/thomasrribeiro/flashcards
- **Site:** https://thomasrribeiro.com/flashcards/

**Ne yapıyor:** Tarayıcıda çalışan aralıklı tekrar sistemi. Kartlar Markdown dosyaları olarak bir GitHub deposunda duruyor. Deste üretmek için bir komut satırı aracı ve yapay zeka desteği var.

**İyi yaptığı:**
- Misafir olarak hesapsız başlıyor, ilerleme tarayıcıda kalıyor.
- Study, Curriculum ve Progress sekmeleri var, konu sırası ve ön koşul bağlantıları destekleniyor.
- Ayarlardan günlük yeni kart hedefi ve hatırlatıcı saati seçilebiliyor.
- iPhone'a yükle düğmesi var.

**Takıldığı yer:**
- Kart eklemek için GitHub deposu, klasör düzeni ve Markdown dosyası bilmek gerekiyor. Öğrenci için yüksek eşik.
- Sayfada kullanıcı hiç deste eklememişse ne yapacağını anlatan bir boş ekran görünmedi. Elde "Loading" ve 0/0 yazıları kalıyor.
- Yapay zeka ile deste üretmek için ayrı araç kurulumu ve hesap gerekiyor.
- Depoya baktığımda 0 yıldız ve 0 fork vardı, topluluk kullanımı sınırlı görünüyor.

**Saklıca'nın farkı:** Kart eklemek tek form, bilgisayar bilgisi gerekmiyor. Kart yokken ana sayfada "Saklıca nasıl çalışır?" ve **İlk kartını ekle** düğmesi çıkıyor.

## 3. Karakeep

- **Repo:** https://github.com/karakeep-app/karakeep
- **Demo:** https://try.karakeep.app (giriş bilgisi README'de, demo salt okunur)

**Ne yapıyor:** Link, not, resim ve PDF biriktiren, kendi sunucunda barındırılan bir "her şeyi kaydet" uygulaması. Eski adı Hoarder. Başlık ve görselleri otomatik çekiyor, yapay zeka ile etiketliyor, tam metin arama var.

**İyi yaptığı:**
- Kaydetmek çok kolay: tarayıcı eklentileri, iOS ve Android uygulaması, REST API.
- Sayfaları arşivliyor, site kapansa bile içerik duruyor.
- Listeler, paylaşım, OCR ve RSS'ten otomatik kaydetme gibi geniş özellik seti.

**Takıldığı yer:**
- Kurmak için sunucu ya da bulut aboneliği gerekiyor. Öğrencinin tek başına denemesi zor.
- Demo salt okunur, kendi içeriğini kaydedemiyorsun.
- Biriktiriyor ama geri getirmiyor. README'de hatırlatma ya da bildirimden söz edilmiyor. Kaydedilen şeylerin unutulma sorunu çözülmemiş görünüyor.
- README'de kaydederken "neden" diye bir şey sorulduğuna dair bir bilgi yok.

**Saklıca'nın farkı:** Saklıca biriktirmeye değil geri getirmeye odaklı. Her karta neden ve dönüş günü yazılıyor. Kurulum, hesap ve sunucu yok.

## Benim denemem

> Bu bölümü siteleri kendin telefonda ve bilgisayarda açıp denedikten sonra doldur. Kutuları işaretle, gözlemlerini yaz ve bu satırı sil.

Notlarım:

| | Recall | flashcards | Karakeep (demo) |
|---|---|---|---|
| Ana akış çalışıyor mu | [ ] | [ ] | [ ] |
| Telefonda düzgün mü | [ ] | [ ] | [ ] |
| Boş ya da hatalı girişte ne oluyor | [ ] | [ ] | [ ] |
| Metin ve tasarımda slop var mı | [ ] | [ ] | [ ] |

Gözlemlerim:

- (kendi notlarını buraya yaz)

## Saklıca bu üçünden ne farklı yapacak

- Kaydederken **nedenini** sorar. Üç projenin README'sinde böyle bir alan geçmiyor.
- Zamanı gelince kartı **önüne getirir**. Karakeep biriktiriyor, Recall ve flashcards bildiğini sınıyor.
- **Hesap, kurulum ve sunucu** yok.
- Türkçe ve öğrenciye göre: sınav tarihi, kapsül, "yarım kalanlar".

## Saklıca'nın zayıf kaldığı yerler

- Cihazlar arası eşitleme yok. Recall ve flashcards (girişle) bunu sunuyor.
- Gerçek bildirim yok. Sadece takvim dosyası.
- İçe aktarma yok. Recall Anki ve CSV alabiliyor.
- Tarayıcı eklentisi yok. Karakeep'te var.
