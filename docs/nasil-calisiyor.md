# Saklıca nasıl çalışıyor?

## Ana akış

1. **Kart eklenir.** `index.html` içindeki form başlığı ve nedeni alır. Gerisi isteğe bağlı. `app.js` formu okur, `logic.js` içindeki fonksiyonla kartı oluşturur.
2. **Kart kaydedilir.** Kartlar tarayıcının `localStorage` alanına yazılır. Eklenen belgeler (en fazla 5 MB) `IndexedDB`'ye gider. Sunucu yok.
3. **Dönüş günü gelince** kart ana sayfada "Bugün" başlığının altında çıkar ve kaydetme nedenini gösterip "Hâlâ lazım mı?" diye sorar. Cevaplar: Şimdi bakıyorum, Sonra (yarın, 3 gün, 1 hafta), Artık gerekmiyor (arşive kalkar, silinmez). Hangi kartın bugün çıkacağını `logic.js` hesaplar.
4. **Kart bitirilir.** "Bitirdim" deyince tek cümlelik not istenir. Kart "Tamamlananlar"a gider ve 1, 3, 7, 14 gün sonra tekrar sorulur (aralıklı tekrar).
5. **Unutulan kart soluklaşır.** Dönüş günü geçtikten sonra 10 gün açılmayan kart Tozlu Raf'a düşer, 30 günde arşive gider. Sayaç dönüş gününden önce başlamaz.
6. **Çevrimdışı çalışır.** `sw.js` uygulama dosyalarını önbelleğe alır, internet olmasa da site açılır.

## Hangi dosya ne yapıyor

| Dosya | Görevi |
|-------|--------|
| `index.html` | Sayfanın iskeleti: ekranlar, form, pencereler. |
| `style.css` | Görünüm. Renkler ve yazı boyutları en üstteki değişkenlerde. |
| `logic.js` | Saf mantık: tekrar aralıkları, hangi kart bugün çıkar, Tozlu Raf, haftalık özet, yedek. Ekrana dokunmaz. |
| `theme.js` | Gündüz ve akşam görünümü: saate ya da seçime göre renkleri değiştirir. |
| `app.js` | Arayüz: düğmeler, form, listeler, kayıt. `logic.js`'i çağırır. |
| `sw.js` | Çevrimdışı önbellek. |
| `manifest.webmanifest` | "Ana ekrana ekle" için ad, renk ve ikonlar. |
| `tests/` ve `e2e/` | Birim testleri (84) ve tarayıcıda çalışan testler (84). |

## Verdiğim iki teknik karar

**1. Mantık ile arayüzü ayırdım.**
Tarih hesapları `logic.js` içinde ve "şimdi" bilgisi dışarıdan veriliyor. Bu sayede testler farklı saat dilimlerinde (İstanbul dışında Los Angeles ve Auckland) aynı sonucu veriyor mu diye kontrol edebiliyor.

**2. Veriyi sunucuya göndermedim.**
Hesap ve giriş olmadığı için kurmak kolay, kartlar da kimseye gitmiyor. Bedeli şu: tarayıcı verisi silinirse kartlar gider ve uygulama bildirim gönderemez. Bu yüzden "Ayarlar" ekranında yedek indirme ve takvim dosyası var. Gerçek bildirim istenirse sunucu gerekir, o zaman bu karar yeniden düşünülmeli.

## Yapay zekanın yazdığı, benim düzelttirdiğim yer

Bilgi haritasının ilk hali telefonda kenara taşıyordu ve etiketler kesiliyordu. Telefon ekran görüntüsüne bakınca fark edildi. Haritayı ekranın genişliğine göre yeniden çizdirdim, telefonda dikeyde uzattırdım ve yatay kaydırmayı kaldırdım. Harita, 3.0'da uygulamayı sadeleştirirken tamamen kaldırıldı.

## Pazar günü soru gelirse

- Veri nerede duruyor? Tarayıcıda, şifrelenmeden.
- Neden sunucu yok? Hesap gerektirmesin ve bedava kalsın diye. Bedeli bildirim.
- Hangi dosya neyi yapıyor? Yukarıdaki tablo.
