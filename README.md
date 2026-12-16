# Saklıca

*Aklında kalanlar, burada.*

Kaydettiğini unutan öğrenciler için bir kart kutusu. Unutulan kartları soluklaştırır, her kartta ne çıktığını sorar, bilgiyi aralıklarla tekrar ettirir ve boş vaktine uyan kartı öne çıkarır.

**Canlı demo:** https://duygukrkrt.github.io/pocketvault/ (GitHub Pages açıldıktan sonra, aşağıdaki "Yayınlama" bölümüne bak)

<p>
  <img src="docs/ekran.png" alt="Saklıca ana ekranı" width="320">
</p>

## Özellikler

**Ana sayfa**
- **Bugün nereden devam ediyoruz?:** Bugün bekleyen kart sayısı, sınava kalan gün, raftaki ve biten kartların sayacı, alanlara göre kutular (bir kutuya dokununca o alanın kartları açılır).
- **Bugün sana bunu hatırlatalım:** Her gün tek bir eski kart seçilir: tozlanmış, arşive kalkmış ya da uzun zaman önce bitirilmiş. Gün içinde aynı kart kalır.
- **Kaldığın yerden devam et:** Kartlara isteğe bağlı "Son durum" ve "Sıradaki adım" yazabilirsin (örneğin "Giriş sayfası bitti" / "Form doğrulamasını yaz"). Notu olan açık kartlar, en son dokunduğun başta olmak üzere ana sayfada listelenir; "Durumu güncelle" düzenleme formunu sıradaki adım alanında açar. Not kartta da görünür ve aramada bulunur. Kilitli kapsülün notu açılana kadar hiçbir yerde görünmez.
- **Bu hafta:** Ana sayfada son 7 günün tek cümlelik özeti ve önümüzdeki 7 günün şeridi (telefonda da). "Haftanın özeti" ayrıntıya götürür.
- **Başka birini göster:** Günün keşif kartında birden çok aday varsa her basışta bir sonrakine geçilir, sona gelince başa dönülür.
- **Klavye kısayolları:** `/` aramaya, `N` yeni karta götürür.
- **Kendi alanların:** "Biriktirdiklerin" yanındaki "Alanları düzenle" ile (ya da Daha fazla > Alanlarım) alan ekler, adını, rengini ve simgesini değiştirir, sıralar ya da silersin. En fazla 8 alan olur; 8 renk ve 14 simge seçilir. Adı değişen alanın bütün kartları yeni adı alır; alan silinirken kartlar seçtiğin başka alana taşınır, hiçbir kart kaybolmaz. Otomatik alan önerisi, adı değişmiş alana simgesi üzerinden ulaşır (örneğin kalkan simgeli alan "Siber" önerilerini alır). Alanlar yedeğe girer.

**Kişisel hafıza raporu** (Ne çıktı? ekranı)
- Bitirdiğin kartlardan ve tekrar sonuçlarından hesaplanır: genel hatırlama oranı, en çok unuttuğun ve en iyi hatırladığın alan, en çok çalıştığın gün, bir kartı kaç günde bitirdiğin, kartlarının ne kadarının tozlandığı, son 4 hafta. Ayrı bir kayıt tutulmaz, eski kullanıcılarda da hemen çalışır.
- En az 10 işlem (bitirilen kart + yapılan tekrar) gerekir; azsa "biraz daha kullan" der. Örnek kartlar sayılmaz. Bir alanda oran için en az 3 tekrar aranır.
- "Raporu kopyala" Markdown verir; yalnızca toplamlar içerir, kart başlığı ya da içeriği içermez. Hiçbir şey sunucuya gönderilmez.
- Sınır: silinen kartlar ve kart başına son 50 tekrar dışında kalır.

**Unutmaya karşı**
- **Solan kartlar:** Açılmayan her gün kart biraz daha gri olur. 10 günü geçen kart **Tozlu Raf**'a düşer, "Tozunu al" ile geri döner, 30 günde arşivlenir.
- **Aralıklı tekrar:** Bir kartı bitirirken "tekrar hatırlat" seçersen 1, 3, 7 ve 14 gün sonra karşına çıkar. Önce kendin hatırlarsın, sonra cevabı görür, "Hatırladım" ya da "Unuttum" dersin. Unutursan döngü başa döner.
- **Sınav modu:** Karta sınav tarihi girersen tekrarlar sınava yaklaştıkça sıklaşır ve hiçbiri sınav gününden sonraya kalmaz. Ana ekranda "Sınava N gün kaldı" görünür.
- **Ne çıktı?:** Kart ancak tek bir cümle yazınca kapanır. Bitirdiklerin ayrı bir sekmede toplanır.
- **Zaman kapsülü:** Karta açılış tarihi koyarsan içerik o güne kadar gizli kalır. Gizli içerik ekrana hiç çizilmez, aramada da çıkmaz. Bu bir motivasyon özelliğidir, güvenlik değil: veri tarayıcıda şifrelenmeden durur.

**Bulma ve düzenleme**
- **Kart düzenleme:** Karttaki "Düzenle" ile başlık, sebep, not, alan, süre, dönüş günü, etiket, sınav ve kapsül tarihi ya da belge değiştirilir. Düzenlemek karta dokunmak sayılır, soluk kart canlanır. Kilitli kapsül, açılana kadar düzenlenmez (içeriği forma konmasın diye).
- **Boş vakit ve ruh hali filtresi:** 10 dk, 30 dk ya da 1 saate sığanlar; yorgunum, odaklıyım, meraklıyım.
- **Etiketler:** Karta etiket ekle, `#etiket` yazarak ara, karttaki etikete tıklayarak o etiketle süz.
- **Doğal dil arama:** "geçen hafta web proje" gibi cümleler.
- **Toplu işlem:** "Seç" ile birden çok kart seçip alanı değiştir, etiket ekle ya da sil.
- **Haftalık özet:** Biten kart, tekrarlarda hatırlama oranı, en çok unuttuğun alan, geçen haftayla fark.
- **Otomatik öneri ve link rozeti:** Link ya da not yazarken tahmini süre ve alan önerilir (sen onaylamadan değişmez). Linkler GitHub, Video, Makale, Doküman rozetiyle görünür.

**Ekleme ve dışarı aktarma**
- **Hızlı ekleme:** "Daha fazla" ekranındaki düğmeyi yer imleri çubuğuna sürükle. Gezdiğin sayfada tıklayınca Saklıca açılır, link ve başlık hazır gelir, sen yalnızca nedenini yazarsın. (Uygulama bir web adresinden açıldığında çalışır.)
- **Takvime aktar (.ics):** Dönüş, tekrar ve sınav günlerini takvim uygulamana ekle. Her etkinlik sabah 9'da hatırlatır. Kart başlıklarını gizleme seçeneği var.
- **Yedek:** Kartlar ve belgeler tek bir JSON dosyası olarak indirilir, başka tarayıcıya yüklenebilir.
- **Çevrimdışı ve kurulabilir (PWA):** https üzerinden yayınlanınca telefona kurulabilir.
- **Açık, fıstık yeşili tasarım** (sistem koyu moddayken de açık kalır), klavye ve ekran okuyucu desteği. Yazı tipi (Inter) projeyle gelir, dışarıdan yüklenmez.

## Çalıştırma

Kurulum gerekmez. `index.html` dosyasını tarayıcıda aç.

Hızlı ekleme (yer imi), çevrimdışı çalışma ve telefona kurma için sayfanın bir web adresinden sunulması gerekir (`file://` ile çalışmazlar).

Yerelde denemek için: `npm run serve` ve `http://localhost:4173`.

## Yayınlama (GitHub Pages)

Depo bir kez ayarlanır, sonrası otomatiktir:

1. GitHub'da **Settings → Pages → Build and deployment → Source: GitHub Actions** seç.
2. `main` dalına push et. `.github/workflows/pages.yml` testleri çalıştırır, geçerse siteyi yayınlar.
3. Adres: `https://<kullanıcı-adı>.github.io/pocketvault/`

## Geliştirme

```
index.html            sayfa iskeleti ve içerik güvenlik politikası (CSP)
style.css             tasarım
logic.js              saf mantık: tarih, tekrar ve sınav aralıkları, Tozlu Raf, arama, etiket,
                      özet, takvim (.ics), toplu işlem, veri geçişi
app.js                arayüz, depolama (localStorage + IndexedDB), yedek
sw.js, manifest.*     çevrimdışı çalışma ve kurulum
tests/                birim testleri (logic.js)
e2e/                  tarayıcı testleri (Playwright) ve küçük statik sunucu
.github/workflows/    CI (birim + tarayıcı testleri) ve GitHub Pages yayını
```

```
npm test              # birim testleri (Node 20+, bağımlılık gerekmez)
npm run check         # sözdizimi denetimi
npm ci && npx playwright install chromium
npm run e2e           # tarayıcı testleri (sistemdeki Chrome için: CHROME_PATH=/usr/bin/google-chrome npm run e2e)
```

Mantık, arayüzden ayrı tutuldu ki zamana bağlı kurallar (solma, tekrar, sınav, kapsül) saat dilimine bağlı olmadan test edilebilsin. CI birim testlerini üç farklı saat diliminde çalıştırır. Tarayıcı testleri ayrıca konsolda hata ya da CSP ihlali çıkmadığını denetler.

## Veri ve gizlilik

> Uygulama önceden PocketVault adıyla geliştirildi. Mevcut kullanıcıların kartları kaybolmasın diye depolama anahtarları (`pocketvault.*`), yedek dosyasındaki `app` alanı ve takvim kimlikleri bilerek eski adıyla bırakıldı.

- Kartlar tarayıcının localStorage alanında, belgeler IndexedDB'de durur. **Şifrelenmez.** Parola ya da kimlik bilgisi içeren belge ekleme.
- Tarayıcı verisini silersen kartlar kaybolur. Düzenli olarak **Daha fazla → Yedeği indir** kullan.
- Uygulama kartlarını hiçbir sunucuya göndermez. Tek dış istek, isteğe bağlı **anonim mesaj** formudur: yalnızca yazdığın metin [Web3Forms](https://web3forms.com) servisine gider, servis IP adresini görebilir.
- **Takvime aktarırsan** kart başlıkları takvim servisine (örneğin Google Takvim) de yazılır. İstemezsen "başlıkları gizle" seçeneğini kullan.
- Yer imiyle gelen adres parametreleri güvenilmez sayılır: yalnızca http(s) linki ve kısa bir başlık kabul edilir, form kendiliğinden kaydedilmez.
- Sayfa, CSP ile yalnızca kendi dosyalarını ve Web3Forms'u çağırabilir. Belgeler yalnızca güvenli türlerde (PDF, resim, düz metin) yeni sekmede açılır, diğerleri indirilir.

## Yol haritası

Sıradaki sürümde (2.5):
- [ ] Kartlar arası bağlantı ve "bu bir soru doğurdu mu?" zincirleme kart
- [ ] Bilgi haritası: kartların ve bağlantıların ağ görünümü
- [ ] Biten ve tekrar bekleyen kartları düzenleme

Daha sonra:
- [ ] PDF ve görsellerden metin çıkarma (OCR) ile aramaya katma
- [ ] Parola korumalı, şifreli kartlar (WebCrypto)
- [ ] Telefonda "Paylaş → Saklıca" (Web Share Target)

## Lisans

MIT. Ayrıntı için [LICENSE](LICENSE).
