# Slop denetimi

[impeccable.style/slop](https://impeccable.style/slop/) sayfasındaki kalıpları uygulamanın CSS'inde, HTML'inde ve metinlerinde taradım. Aşağıda düzelttiklerim, bilerek bıraktıklarım ve taramada temiz çıkanlar var.

## Düzelttiklerim

Her düzeltme ayrı commit.

| # | Kalıp | Sorun | Çözüm | Commit |
|---|-------|-------|-------|--------|
| 1 | Yan sekmeli vurgu kenarlığı | Her kartın solunda alan rengini gösteren kalın şerit vardı. "Son durum" kutusunda da vardı. | Şeritleri kaldırdım. Alan rengi artık meta satırının başındaki küçük noktada. | `fix(tasarım): kartlardaki renkli yan şeritler kaldırıldı…` |
| 2 | Dekoratif ızgara arka planı | Bilgi haritasının arkasında süs olarak noktalı ızgara vardı. Pencerelerin arkası da bulanıktı. | Izgarayı ve bulanıklığı kaldırdım. Harita düz beyaz zeminde. | `fix(tasarım): harita arkasındaki dekoratif nokta ızgarası…` |
| 3 | Çok küçük arayüz metni | Alt menü, hafta şeridi, rozetler ve istatistikler 11 piksel civarındaydı. | En küçük yazı 12 piksel oldu. Alt menüde sığması için sütun genişliklerini ayarladım, 360 piksel genişlikte denedim. | `fix(erişilebilirlik): 12 pikselden küçük yazılar büyütüldü…` |
| 4 | Kesik dramatik cümle | README "Ben de." diye başlıyordu. | İlk satır tek cümlelik tanım oldu. | `docs: README'nin ilk satırı tek cümlelik tanıma çevrildi…` |
| 5 | Süslü metin | "Unuttum" deyince "Sorun değil, yarın yeniden başlıyoruz." çıkıyordu. | "Yarın yeniden sorulacak." | `fix(metin): 'Unuttum' sonrası bildirim sade yazıldı` |

### Önce ve sonra

| Önce | Sonra |
|------|-------|
| ![Önce](img/denetim-once.png) | ![Sonra](img/denetim-sonra.png) |

Soldaki kartta yan şerit, "Son durum" kutusunda kalın kenarlık ve küçük alt menü yazıları görünüyor. Sağda hepsi sadeleşti, alan rengi noktaya taşındı.

## Bilerek bıraktıklarım

- **Inter yazı tipi.** Sayfa çok kullanılan bir font olduğunu söylüyor. Tek font kullanıyorum ve dosyası uygulamanın içinde, internetsiz de aynı görünüyor. Başlık için ikinci bir font eklemedim.
- **Krem zemin.** Refleksle seçilen palet sayılıyor. Zemin rengini kullanıcı geri bildirimine göre yeşilden krem-kahveye çevirdim, tek vurgu rengi kahverengi. Alan renkleri kartları birbirinden ayırmaya yarıyor.
- **Haritadaki ve ilerleme halkasındaki gradyan.** Halka yüzdeyi çiziyor, süs olarak durmuyor.

## Taramada temiz çıkanlar

- Başlık seviyeleri atlamıyor. Dört ekranda da h1, h2, h3 sırasıyla.
- İki yana yaslı metin, gradyan metin, neon, cam efekti, otomatik kayan şerit ve zıplayan geçiş yok.
- Uzun tire (em dash) kullanımı yok. README, CHANGELOG ve ekran metinlerinde saydım.
- Hareket olarak yalnızca kısa renk geçişleri ve pencerenin aşağıdan açılması var. İkisi de "hareketi azalt" ayarı açıksa kapanıyor.

## Baktığım ama emin olamadığım

- Metinlerdeki "aynı şeye farklı ad" kalıbını elle taradım. Yarım kalanlar ve Tamamlananlar tek adla geçiyor ama bu kontrol sayıyla değil gözle yapıldı.
