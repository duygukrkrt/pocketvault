# Saklıca

**Kaydedip unuttuğu link ve notları geri bulmak isteyen öğrenciler için, her kartta "neden sakladım" diye sordurup zamanı gelince kartı önüne getiren kart kutusu.**

**Dene:** https://duygukrkrt.github.io/saklica/

<p>
  <img src="docs/ekran.png" alt="Ana ekran, gündüz" width="260">
  <img src="docs/ekran-aksam.png" alt="Ana ekran, akşam" width="260">
</p>

## Önce ve sonra

Kullanıcı geri bildirimine göre tasarımı ve metinleri yeniledim. Soldaki ilk sürüm, sağdaki şimdiki hali.

| Önce | Sonra |
|------|-------|
| <img src="docs/img/once-ana.png" alt="Eski ana sayfa" width="260"> | <img src="docs/img/sonra-ana.png" alt="Yeni ana sayfa" width="260"> |

## Neler yapar?

- **Nedenini sorar:** kartı kaydederken nedenini yazarsın. Günü gelince "Hâlâ lazım mı?" der; bakarsın, ertelersin ya da arşive kaldırırsın.
- **Zamanı gelince önüne getirir:** seçtiğin gün kart ana sayfada çıkar. Bildirim göndermez; istersen takvimine aktarırsın.
- **Tekrar ettirir:** bitirince tek cümle yazarsın, istersen 1, 3, 7 ve 14 gün sonra yeniden sorar.
- **Unutulanı fark eder:** açmadığın kartlar solar, 10 gün sonra "Tozlu Raf"a düşer.
- **Hesap istemez:** kartların yalnızca bu tarayıcıda durur ve şifrelenmez. Tarayıcı verisini silersen kaybolur, arada **Ayarlar → Yedeği indir** de.

## Nasıl çalıştırılır?

Kullanmak için siteyi aç, telefonda "Ana ekrana ekle" de. Kendi bilgisayarında denemek için (Node 20+):

```
npm install
npm run serve   # http://localhost:4173
npm test        # birim testleri
npm run e2e     # tarayıcı testleri (Playwright)
```

Derleme yok. `main` dalına giren değişiklik, testler geçerse GitHub Pages'te kendiliğinden yayınlanır.

## Notlar

- [Gelen geri bildirimler ve kararlarım](docs/feedback.md)
- [Slop denetimi](docs/slop-denetimi.md) ve [slop örnekleri](docs/slop-ornekleri.md)
- [Nasıl çalışıyor?](docs/nasil-calisiyor.md)
- [Benzer projelerle karşılaştırma](docs/karsilastirma.md)

## Lisans

MIT. Ayrıntı için [LICENSE](LICENSE). Yazı tiplerinin (Bricolage Grotesque ve Figtree) lisansları `fonts` klasöründedir.
