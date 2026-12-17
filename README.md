# Saklıca

Saklıca, kaydettiğin şeyleri unutmanı engellemek için yapılmış küçük bir uygulama. Her karta neden kaydettiğini yazarsın. Belirlediğin tarihte o kart ana sayfada görünür.

Canlı sürüm: https://duygukrkrt.github.io/pocketvault/

<p>
  <img src="docs/ekran.png" alt="Saklıca ana ekranı" width="320">
</p>

## Özellikler

- Kart ekleme: başlık, neden, link veya not. İstersen belge de ekleyebilirsin. Kartları Ders, Proje, Kişisel gibi alanlara ayırabilir, kendi alanlarını oluşturabilirsin.
- Hatırlatma: bir kart için "ne zaman döneceğim" tarihi seçersin ve o gün kart ana sayfada çıkar. Uygulama bildirim göndermez. Telefonda hatırlatma istersen kartın takvim dosyasını indirip takvimine ekleyebilirsin. Sınav tarihi girersen tekrarlar sınava yaklaştıkça sıklaşır.
- Tekrar: bir kartı bitirdiğinde tek cümlelik bir not yazarsın. Bu not "Tamamlananlar" listesinde durur. İstersen 1, 3, 7 ve 14 gün sonra yeniden sorulur.
- Unutulan kartlar: uzun süre açmadığın kartlar soluk görünür ve "Tozlu Raf" listesine geçer.
- Yarım kalan işler: kartlara "Son durum" ve "Sıradaki adım" yazabilirsin.
- Bağlantılar: kartları birbirine bağlayabilirsin. Bağlantılar "Bilgi haritası" ekranında görünür.
- Zaman kapsülü: bir kartı seçtiğin tarihe kadar kilitleyebilirsin.
- Hafıza raporu: hangi kartları ne kadar hatırladığını gösterir.
- Hızlı ekleme, takvime aktarma ve yedekleme: "Daha fazla" ekranında.

## Kullanım

Kurulum ya da hesap gerekmez. Siteyi aç. Telefonda "Ana ekrana ekle" seçeneğiyle uygulama gibi kullanabilirsin. Siteyi bir kez açtıktan sonra internet bağlantısı olmadan da açılır.

Kartlar yalnızca kullandığın tarayıcıda saklanır ve şifrelenmez. Tarayıcının site verilerini silersen kartlar da silinir. Bu yüzden düzenli olarak "Daha fazla" ekranından "Yedeği indir" seçeneğini kullan. Parola ya da kimlik bilgisi içeren bir belgeyi karta ekleme.

Kartlar hiçbir sunucuya gönderilmez. Tek dış bağlantı isteğe bağlı geri bildirim formudur. Formda yazdığın cevaplar [Web3Forms](https://web3forms.com) üzerinden iletilir.

## Kendi sitende yayınlamak

1. GitHub'da repo ayarlarından **Settings → Pages** bölümünü aç ve **Source** olarak **GitHub Actions** seç.
2. Değişiklikleri `main` dalına gönder. Testler geçerse site otomatik olarak yayınlanır.

## Geliştirme

Proje HTML, CSS ve JavaScript ile yazıldı. Derleme adımı yok.

Siteyi yerelde çalıştırmak için:

```
npm run serve
```

Ardından tarayıcıda `http://localhost:4173` adresini aç.

Testler için:

```
npm test      # birim testleri (Node 20 ve üzeri)
npm run e2e   # tarayıcı testleri (Playwright)
```

`logic.js` içinde uygulamanın hesaplama kısmı, `app.js` içinde ekran kodu bulunur. Birim testleri CI'da üç farklı saat diliminde çalışır.

Uygulama önceden PocketVault adıyla geliştirildi. Eski kullanıcıların kartlarını kaybetmemesi için tarayıcıdaki depolama anahtarları (`pocketvault.*`) bilerek değiştirilmedi.

## Yol haritası

Öncelik, kullanıcılardan gelen geri bildirimlere göre belirlenecek. Şu an planlanan konular: haritada yakınlaştırma, 5 dakikalık tekrar oturumu ve cihazlar arası eşitleme.

## Lisans

MIT lisanslıdır. Ayrıntılar için [LICENSE](LICENSE) dosyasına bak. Inter yazı tipinin lisansı `fonts` klasöründedir.
