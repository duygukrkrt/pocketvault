# Saklıca

**Kaydedip unuttuğu link ve notları geri bulmak isteyen öğrenciler için, her kartta "neden sakladım" diye sordurup zamanı gelince kartı önüne getiren kart kutusu.**

*Aklında kalanlar, burada.*

Kartı kaydederken nedenini yazarsın, bir dönüş tarihi seçersin. O gün kart ana sayfada seni bekler.

**Dene:** https://duygukrkrt.github.io/pocketvault/

<p>
  <img src="docs/ekran.png" alt="Saklıca ana ekranı" width="320">
</p>

## Önce ve sonra

Kullanıcı geri bildirimine göre tasarımı ve metinleri yeniledim. Soldaki ilk sürüm, sağdaki şimdiki hali.

| Önce | Sonra |
|------|-------|
| <img src="docs/img/once-ana.png" alt="Eski ana sayfa" width="260"> | <img src="docs/img/sonra-ana.png" alt="Yeni ana sayfa" width="260"> |

## Neler yapar?

- **Kart bırak:** başlık, neden, link ya da not, istersen belge. Alanlara göre (Ders, Proje, Kişisel…) ayır, kendi alanlarını yap.
- **Zamanı gelince hatırlatır:** "Ne zaman döneceksin?" dersin, o gün ana sayfada karşına çıkar. Bildirim göndermez; telefonda hatırlatma için takvim dosyasını indirip takvimine ekle. Sınav tarihi girersen tekrarlar sıklaşır.
- **Bitirince sorar:** tek cümlelik not. Yazdığın cevap "Tamamlananlar"da kalır, istersen 1, 3, 7 ve 14 gün sonra tekrar eder.
- **Unutulanı fark eder:** açmadığın kartlar soluklaşır, "Tozlu Raf"a düşer.
- **Yarım kalanlar:** kartlara "Son durum" ve "Sıradaki adım" yazarsın.
- **Kartları birbirine bağla:** bağlantılar "Bilgi haritası"nda ağ olarak görünür.
- **Zaman kapsülü:** bir kartı belirlediğin güne kadar kilitle.
- **Hafıza raporu:** neyi ne kadar hatırladığını gösterir.
- **Hızlı ekleme, takvime aktarma, yedek:** "Daha fazla" ekranında.

## Kullanmak

Kurulum yok, hesap yok. Siteyi aç, telefonda "Ana ekrana ekle" de, uygulama gibi kullan. Bir kez açtıktan sonra internetsiz de açılacak şekilde hazırlandı.

**Önemli:** kartların yalnızca bu tarayıcıda durur ve şifrelenmez. Tarayıcı verisini silersen kaybolur, bu yüzden arada **Daha fazla → Yedeği indir** de. Parola ya da kimlik bilgisi içeren belge ekleme.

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

`logic.js` saf mantığı, `app.js` arayüzü taşır. Testler üç farklı saat diliminde çalışır.

> Uygulama eskiden PocketVault adıyla geliştirildi. Eski kullanıcıların kartları kaybolmasın diye depolama anahtarları (`pocketvault.*`) bilerek değiştirilmedi.

## Notlar

- [Gelen geri bildirimler ve kararlarım](docs/feedback.md)
- [Slop denetimi](docs/slop-denetimi.md) ve [slop örnekleri](docs/slop-ornekleri.md)
- [Nasıl çalışıyor?](docs/nasil-calisiyor.md)

## Sırada ne var?

Kullanıcıların söylediklerine göre belirlenecek. Aklımdakiler: haritada yakınlaştırma, 5 dakikalık tekrar oturumu, başka cihazla eşitleme.

## Lisans

MIT. Ayrıntı için [LICENSE](LICENSE). Yazı tipi Inter'in lisansı `fonts` klasöründedir.
