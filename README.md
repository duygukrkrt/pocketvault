# Saklıca

**Kaydedip unuttuğu link ve notları geri bulmak isteyen öğrenciler için, her kartta "neden sakladım" diye sordurup zamanı gelince kartı önüne getiren kart kutusu.**

*Aklında kalanlar, burada.*

Kartı kaydederken nedenini yazarsın, bir dönüş tarihi seçersin. O gün kart ana sayfada seni bekler.

**Dene:** https://duygukrkrt.github.io/saklica/

<p>
  <img src="docs/ekran-safak.png" alt="Ana ekran, şafak" width="200">
  <img src="docs/ekran.png" alt="Ana ekran, gündüz" width="200">
  <img src="docs/ekran-gun-batimi.png" alt="Ana ekran, gün batımı" width="200">
  <img src="docs/ekran-aksam.png" alt="Ana ekran, akşam" width="200">
  <img src="docs/ekran-yardim.png" alt="Nasıl kullanılır? ekranı" width="200">
</p>

## Önce ve sonra

Kullanıcı geri bildirimine göre tasarımı ve metinleri yeniledim. Soldaki ilk sürüm, sağdaki şimdiki hali.

| Önce | Sonra |
|------|-------|
| <img src="docs/img/once-ana.png" alt="Eski ana sayfa" width="260"> | <img src="docs/img/sonra-ana.png" alt="Yeni ana sayfa" width="260"> |

## Neler yapar?

- **Kart bırak:** başlık, neden, link ya da not ve ne zaman döneceğin. İstersen etiket, sınav tarihi, belge ekle. Alanlara göre (Ders, Proje, Kişisel…) ayır, kendi alanlarını yap.
- **Nedenini sorar:** günü gelince "Bunu şunun için saklamıştın. Hâlâ lazım mı?" der. Şimdi bakarsın, sonraya bırakırsın ya da arşive kaldırırsın.
- **Paylaş menüsünden kaydeder:** Android'de Saklıca'yı ana ekrana ekle, sonra herhangi bir sayfada Paylaş → Saklıca de.
- **Zamanı gelince hatırlatır:** "Ne zaman döneceksin?" dersin, o gün ana sayfada karşına çıkar. Bildirim göndermez; telefonda hatırlatma için takvim dosyasını indirip takvimine ekle. Sınav tarihi girersen tekrarlar sıklaşır.
- **Bitirince sorar:** tek cümlelik not. Yazdığın cevap "Tamamlananlar"da kalır, istersen 1, 3, 7 ve 14 gün sonra tekrar eder.
- **Unutulanı fark eder:** dönüş günü geçtiği hâlde açmadığın kartlar soluklaşır, 10 gün sonra "Tozlu Raf"a düşer.
- **Yarım kalanlar:** kartlara "Son durum" ve "Sıradaki adım" yazarsın.
- **Kartları birbirine bağla:** bağlı kartlar birbirinin ayrıntısında görünür.
- **Nasıl kullanılır?** Takılırsan sağ üstteki "?" düğmesi üç adımda anlatır.
- **Günün dört vakti:** renkler telefonun saatine göre şafak, gündüz, gün batımı ve akşam olur. İstersen Ayarlar → Görünüm'den birini sabitle.
- **Yedek, takvime aktarma, hızlı ekleme:** "Ayarlar" ekranında.

## Kullanmak

Kurulum yok, hesap yok. Siteyi aç, telefonda "Ana ekrana ekle" de, uygulama gibi kullan. Bir kez açtıktan sonra internetsiz de açılacak şekilde hazırlandı.

**Önemli:** kartların yalnızca bu tarayıcıda durur ve şifrelenmez. Tarayıcı verisini silersen kaybolur, bu yüzden arada **Ayarlar → Yedeği indir** de. Parola ya da kimlik bilgisi içeren belge ekleme.

Kartların hiçbir yere gönderilmez. Tek dış istek, isteğe bağlı geri bildirim formu: yazdığın cevaplar [Web3Forms](https://web3forms.com) üzerinden bana ulaşır, ad ve e-posta sorulmaz.

## Kendi sitende yayınlamak

1. GitHub'da **Settings → Pages → Source: GitHub Actions** seç.
2. `main` dalına yükle. Testler geçerse site kendiliğinden yayınlanır.

## Geliştirmek

Düz HTML, CSS ve JavaScript; derleme yok. Sayfayı denemek için `npm run serve`, sonra `http://localhost:4173`.

```
npm test      # birim testleri (Node 20+)
npm run e2e   # tarayıcı testleri (Playwright)
```

`logic.js` saf mantığı, `theme.js` günün dört vaktini, `app.js` arayüzü taşır. Testler üç farklı saat diliminde çalışır.

> Uygulama eskiden PocketVault adıyla geliştirildi. Eski kullanıcıların kartları kaybolmasın diye depolama anahtarları (`pocketvault.*`) bilerek değiştirilmedi.

## Notlar

- [Gelen geri bildirimler ve kararlarım](docs/feedback.md)
- [Slop denetimi](docs/slop-denetimi.md) ve [slop örnekleri](docs/slop-ornekleri.md)
- [Nasıl çalışıyor?](docs/nasil-calisiyor.md)

## Sırada ne var?

Kullanıcıların söylediklerine göre belirlenecek. Aklımdakiler: 5 dakikalık tekrar oturumu, başka cihazla eşitleme.

## Lisans

MIT. Ayrıntı için [LICENSE](LICENSE). Yazı tiplerinin (Bricolage Grotesque ve Figtree) lisansları `fonts` klasöründedir.
