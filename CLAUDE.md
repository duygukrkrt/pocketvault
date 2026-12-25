# Saklıca

Düz HTML, CSS ve JavaScript ile yazılmış bir kart kutusu. Derleme yok.

- `logic.js`: saf mantık. `theme.js`: günün dört vaktine göre görünüm. `app.js`: arayüz ve depolama.
- Testler: `npm test` (birim) ve `npm run e2e` (tarayıcı).
- `localStorage` anahtarları (`pocketvault.*`) değiştirilmez, yoksa kullanıcıların kartları kaybolur.
- Uygulamanın içindeki yazılar Türkçedir.

## Commit ve PR kuralı

Commit mesajları ve PR başlıkları İngilizce, [Conventional Commits](https://www.conventionalcommits.org/) biçiminde yazılır:

| Tür | Ne için |
|-----|---------|
| `feat:` | yeni özellik |
| `fix:` | hata düzeltme |
| `docs:` | dokümantasyon |
| `style:` | yalnızca kod biçimi (boşluk, girinti) |
| `refactor:` | davranışı değiştirmeyen kod düzenlemesi |
| `test:` | testler |
| `chore:` | bakım işleri |

Örnek: `feat: add day and evening drawer themes`

- Her commit tek bir işi anlatır. Mesaj kısa ve emir kipindedir ("add", "fix", "update").
- PR "Squash and merge" ile birleştirilirse son commit mesajı da bu biçimde olur.
- Eski commitler değiştirilmez.
