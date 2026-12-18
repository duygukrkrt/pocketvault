# Gelen geri bildirimler

Hepsi uygulamadaki anonim mesaj kutusundan geldi. Ad ve e-posta sorulmadığı için kimden geldiklerini bilmiyorum. Mesajları kısaltıp kendi cümlelerimle yazdım.

| # | Ne dediler | Karar | Neden / ne yaptım |
|---|-----------|-------|-------------------|
| 1 | Tasarım kötü, metinler yapay zekaya yazdırılmış gibi, özgün değil. | Yaptım | Ekranlardaki süslü cümleleri kısalttım ("Kaybolmasın, buraya bırakalım" gibi). Tasarımı baştan yeniledim. Ayrıntısı [slop-denetimi.md](slop-denetimi.md) içinde. |
| 2 | Her yer yeşil, neyin önemli olduğu seçilmiyor. | Yaptım | Zemin krem, kartlar beyaz oldu. Vurgu rengi tek: kahverengi. |
| 3 | Ana butonlara farklı bir renk ver. | Yaptım | Ana düğmeler koyu kahverengi, diğer her şey açık renk. |
| 4 | Üstteki üç sayı kutusu küçülsün, kartlar öne çıksın. | Yaptım | Sayılar tek satırda küçük etiketler oldu. Ana sayfadaki alan kutuları da kalktı, böylece kartlar daha yukarıda başlıyor. |
| 5 | Uygulamanın ne işe yaradığını anlatan bir demo ya da prototip olsa. | Kısmen | Kart yokken ana sayfada "Saklıca nasıl çalışır?" diye 3 adım çıkıyor. Ayrı bir demo modu yapmadım. Örnek kartlar zaten hazır geliyor. |
| 6 | Yeni karta basınca çok alan çıkıyor, korkutuyor. İlk alanı alıp "ileri" deyince sonrakini göstersek. | Kısmen | Form artık iki alanla açılıyor (Başlık, Neden). Gerisi "Daha fazla seçenek" altında. Adım adım ilerleyen ekranı yapmadım. Önce bu sadeleşme yeterli mi diye bakacağım. |
| 7 | Daha çok niş fikir ekle. | Yapmadım | Hangi niş fikir olacağını bilmiyorum. Önce çekirdeği (kart, dönüş günü, tekrar) oturtmak istiyorum. Hangi öğrencilere ne lazım diye sormam gerek. |
| 8 | İlk açtığımda üç bölüm boştu, ne yapacağımı anlamadım. "İlk kartını ekle" düğmesi koy. | Yaptım | Kart yokken ana sayfa açıklama ve **İlk kartını ekle** düğmesi gösteriyor. Boş sayaçlar gizleniyor. |
| 9 | Son tarihe göre sıralansa, takvim gibi. Ana ekranda olmasına gerek yok. | Yaptım | Kartlar ekranında "Sıralama" seçeneği var: Önerilen, Dönüş tarihi, En yeni. Ana sayfa aynı kaldı. |
| 10 | Tarih yaklaşınca telefona bildirim geliyor mu, anlamadım. | Açıkladım | Bildirim göndermiyor. Bunun için sunucu gerekir, uygulamada sunucu yok. "Daha fazla" ekranında "Telefonda hatırlatma" var: takvim dosyasını indirip telefonun takvimine ekleyince hatırlatma geliyor. Bunu metinlere yazdım. |
| 11 | Ana sayfa, kartlar, ne çıktı menüsü solda değil üstte olsa. | Yaptım | Geniş ekranda menü üstte. Telefonda alt çubuk kaldı, baş parmakla ulaşmak daha kolay. |
| 12 | Kullanırken sorun görmedim. Güzel olmuş. | Not aldım | Teşekkürler. |

## Beğenilenler

- "Günün kartı" önerisi fikri.
- "Yarım kalanlar" fikri.

İki kişi başlıklar için ters şeyler söyledi: biri metinleri çok süslü buldu, biri samimi buldu. Kısa ve sade olanı seçtim.

## Sonraki adım

- Adım adım kart ekleme ekranı (madde 6).
- Gerçek bildirim için ne yapılabileceğine bakmak (madde 10).
