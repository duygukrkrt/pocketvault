/* Saklıca: saf mantık.
 * DOM'a ve tarayıcıya dokunmaz; hem tarayıcıda (window.PV) hem Node'da (testler) çalışır.
 * Zamana bağlı her fonksiyon `now` (ms) alır, böylece test edilebilir. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PV = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DAY = 24 * 60 * 60 * 1000;
  const SCHEMA_VERSION = 2;
  const FADE_DAYS = 10;        // dönüş günü geçtikten sonra bu kadar gün açılmayan kart Tozlu Raf'a düşer
  const ARCHIVE_DAYS = 30;     // dönüş günü geçtikten sonra bu kadar gün açılmayan kart arşivlenir
  const MAX_SNOOZE = 999;      // erteleme sayacının üst sınırı (yalnızca bozuk kayda karşı)
  const INTERVALS = [1, 3, 7, 14];   // aralıklı tekrar: gün cinsinden
  // Alanlar kullanıcıya aittir: ad, renk ve simge değiştirilebilir. Bunlar yalnızca başlangıç değerleri.
  const DEFAULT_SPACES = [
    { name: 'Ders', color: 'blue', icon: 'book' },
    { name: 'Proje', color: 'green', icon: 'code' },
    { name: 'Kişisel', color: 'terracotta', icon: 'user' },
    { name: 'İlham', color: 'ochre', icon: 'bulb' },
    { name: 'Siber', color: 'purple', icon: 'shield' },
  ];
  const SPACES = DEFAULT_SPACES.map((s) => s.name);   // otomatik öneri sözlüğü bu adlara bağlıdır
  const SPACE_COLORS = ['blue', 'green', 'terracotta', 'ochre', 'purple', 'teal', 'rose', 'slate'];
  const SPACE_ICONS = ['book', 'code', 'user', 'bulb', 'shield', 'briefcase', 'heart', 'star', 'home', 'music', 'camera', 'plane', 'dumbbell', 'wallet'];
  const MAX_SPACES = 8;
  const MAX_SPACE_NAME = 20;
  const MAX_LINKS = 8;    // bir karttan en fazla bu kadar kart bağlanır
  const MAX_NOTE = 160;   // son durum ve sıradaki adım uzunluğu
  const MAX_TAGS = 5;          // bir kartta en fazla 5 etiket
  const MAX_TAG_LENGTH = 24;
  const SKIP = ['kaydettiğim', 'eklediğim', 'bul', 'göster', 'kart', 'kartı', 'kartları'];

  const pad = (n) => String(n).padStart(2, '0');
  const lower = (text) => String(text).toLocaleLowerCase('tr');
  const isDateKey = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

  /* ---------- Tarih ---------- */

  // Yerel saate göre YYYY-AA-GG
  function today(now = Date.now(), offsetDays = 0) {
    const d = new Date(now);
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function startOfDay(ms) {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function dateKeyToMs(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
  }

  // Takvim günü farkı (yaz saati değişimine dayanıklı)
  function dayDiff(fromMs, toMs) {
    return Math.round((startOfDay(toMs) - startOfDay(fromMs)) / DAY);
  }

  /* ---------- Kart durumu ---------- */

  const isDone = (c) => Boolean(c.doneAt);
  const isOpen = (c) => !c.doneAt && !c.archived;
  const isReview = (c) => Boolean(c.doneAt) && c.repeat && !c.mastered;
  const isActive = (c) => !c.archived && (isOpen(c) || isReview(c));

  // Kartın kaç gündür ilgisiz kaldığı. Sayaç dönüş gününden önce başlamaz: ileri tarihli kart
  // günü gelene kadar solmaz, Tozlu Raf'a ya da arşive düşmez.
  function daysUntouched(c, now = Date.now()) {
    return Math.max(0, dayDiff(Math.max(c.touchedAt, dateKeyToMs(c.due)), now));
  }

  function fadeRatio(c, now = Date.now()) {
    if (c.doneAt) return 0;
    return Math.min(daysUntouched(c, now) / FADE_DAYS, 1);
  }

  const isDusty = (c, now = Date.now()) =>
    isOpen(c) && daysUntouched(c, now) >= FADE_DAYS;

  const shouldArchive = (c, now = Date.now()) =>
    isOpen(c) && daysUntouched(c, now) >= ARCHIVE_DAYS;

  // Dönüş gününden sonra 30 gün açılmayanları arşive taşır. Değişen kart sayısını döndürür.
  function archiveStale(cards, now = Date.now()) {
    let changed = 0;
    for (const c of cards) {
      if (shouldArchive(c, now)) { c.archived = true; c.archivedAt = now; changed += 1; }
    }
    return changed;
  }

  // 2.7 ve öncesi, ileri tarihli kartları günü gelmeden arşivliyordu. Bugünkü kurala göre arşivlik
  // olmayan kartlar listeye geri alınır; kullanıcının "Artık gerekmiyor" dedikleri (dropped) arşivde kalır.
  function rescueArchived(cards, now = Date.now()) {
    let changed = 0;
    for (const c of cards) {
      if (c.archived && !c.dropped && !c.doneAt && daysUntouched(c, now) < ARCHIVE_DAYS) {
        c.archived = false;
        delete c.archivedAt;
        changed += 1;
      }
    }
    return changed;
  }

  /* ---------- Sınav modu ---------- */

  // Sınava kalan gün. Sınav tarihi yoksa ya da geçmişse null.
  function daysToExam(c, now = Date.now()) {
    if (!c.examAt) return null;
    const d = dayDiff(now, dateKeyToMs(c.examAt));
    return d >= 0 ? d : null;
  }

  // Sınav yaklaştıkça tekrar aralığı kısalır: kalan sürenin yarısını aşmaz, hiçbir tekrar sınav gününden sonraya atılmaz.
  function nextInterval(c, step, now = Date.now()) {
    const base = INTERVALS[Math.min(step, INTERVALS.length - 1)];
    const left = daysToExam(c, now);
    if (left === null || left === 0) return base;
    return Math.min(base, Math.max(1, Math.floor(left / 2)));
  }

  // En yakın sınav günü ve ona bağlı aktif kart sayısı
  function nextExam(cards, now = Date.now()) {
    let best = null;
    for (const c of cards) {
      if (!isActive(c)) continue;
      const days = daysToExam(c, now);
      if (days !== null && (!best || days < best.days)) best = { date: c.examAt, days, count: 0 };
    }
    if (best) best.count = cards.filter((c) => isActive(c) && c.examAt === best.date).length;
    return best;
  }

  /* ---------- Etiketler ---------- */

  // "#web, Siber  react" -> ['web', 'siber', 'react']
  function parseTags(text) {
    const tags = [];
    for (const part of lower(text || '').split(/[\s,;]+/)) {
      const tag = part.replace(/^#+/, '').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, MAX_TAG_LENGTH);
      if (tag && !tags.includes(tag)) tags.push(tag);
    }
    return tags.slice(0, MAX_TAGS);
  }

  const mergeTags = (a, b) => [...new Set([...a, ...b])].slice(0, MAX_TAGS);

  // Kullanılan etiketler, sık olandan seyrek olana.
  function allTags(cards) {
    const counts = new Map();
    for (const c of cards) {
      if (c.archived) continue;
      for (const t of c.tags || []) counts.set(t, (counts.get(t) || 0) + 1);
    }
    return [...counts].map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'tr'));
  }

  /* ---------- Kart işlemleri ---------- */

  const touch = (c, now = Date.now()) => { c.touchedAt = now; return c; };

  function restore(c, now = Date.now()) {
    c.archived = false;
    delete c.archivedAt;
    delete c.dropped;
    c.touchedAt = now;
    return c;
  }

  // Günü gelen kart nedenini sorar: "Hâlâ lazım mı?" Bugün açılan kart yeniden sormaz, bitmezse ertesi gün sorar.
  const needsAnswer = (c, now = Date.now()) =>
    isOpen(c) && c.due <= today(now) && c.touchedAt < startOfDay(now);

  // "Artık gerekmiyor": kart silinmez, arşive kalkar; oradan geri alınabilir.
  function dropCard(c, now = Date.now()) {
    c.archived = true;
    c.archivedAt = now;
    c.dropped = true;
    return c;
  }

  // "Bitirdim": kart bir cümleyle kapanır. repeat=true ise tekrar döngüsü başlar.
  function finishCard(c, { outcome, repeat = false }, now = Date.now()) {
    c.outcome = String(outcome).trim();
    c.doneAt = now;
    c.touchedAt = now;
    c.repeat = Boolean(repeat);
    c.mastered = false;
    c.step = 0;
    c.reviews = [];
    if (c.repeat) c.due = today(now, nextInterval(c, 0, now));
    return c;
  }

  // Aktif hatırlama sonucu: hatırladıysa sıradaki aralık, unuttuysa başa dön.
  function reviewCard(c, remembered, now = Date.now()) {
    c.reviews = [...(c.reviews || []), { at: now, ok: Boolean(remembered) }].slice(-50);
    c.touchedAt = now;
    if (remembered) {
      c.step += 1;
      if (c.step >= INTERVALS.length) c.mastered = true;
      else c.due = today(now, nextInterval(c, c.step, now));
    } else {
      c.step = 0;
      c.due = today(now, nextInterval(c, 0, now));
    }
    return c;
  }

  // Ertelemek yalnızca günü gelmiş kart için. Kaç kez ertelendiği sayılır, soru sorulurken gösterilir.
  const canSnooze = (c, now = Date.now()) => isOpen(c) && c.due <= today(now);

  function snooze(c, days = 1, now = Date.now()) {
    if (!canSnooze(c, now)) return false;
    const left = daysToExam(c, now);
    const wait = left === null ? days : Math.max(1, Math.min(days, left));   // sınavdan sonraya kalmasın
    c.snoozes = Math.min(c.snoozes + 1, MAX_SNOOZE);
    c.due = today(now, wait);
    return true;
  }

  /* ---------- Kart formu: doğrulama ve düzenleme ---------- */

  // Dönüş günü sınavdan sonraya kalmasın.
  const clampDue = (due, examAt = '') => (examAt && due > examAt ? examAt : due);

  // Form alanlarını denetler: hata metni ya da boş metin döner.
  // original: düzenlenen kart. Değiştirilmemiş geçmiş sınav tarihi hata sayılmaz.
  function checkCardFields(data, now = Date.now(), original = null) {
    const title = String(data.title || '').trim();
    const reason = String(data.reason || '').trim();
    const examAt = data.examAt || '';
    if (!title || !reason) return 'Başlık ve sebep boş olamaz.';
    if (examAt && examAt < today(now) && !(original && original.examAt === examAt)) return 'Sınav tarihi geçmişte olamaz.';
    return '';
  }

  // Bitenler ayrı pencerede düzenlenir (editFinished); arşivdeki kart önce geri alınır.
  const canEdit = isOpen;

  // Kimlik, oluşturulma zamanı ve erteleme hakkı korunur. Düzenlemek karta dokunmak sayılır (solma sıfırlanır).
  // Örnek kart düzenlenince kullanıcının kendi kartı olur, "Örnekleri kaldır" onu silmez.
  function editCard(card, data, now = Date.now()) {
    const examAt = data.examAt || '';
    const next = normalizeCard({
      ...card,
      title: data.title, reason: data.reason, body: data.body,
      space: data.space,
      due: clampDue(data.due, examAt), examAt,
      tags: parseTags(data.tags),
      links: data.links === undefined ? card.links : data.links,
      lastState: data.lastState === undefined ? card.lastState : data.lastState,
      nextStep: data.nextStep === undefined ? card.nextStep : data.nextStep,
      fileName: data.fileName === undefined ? card.fileName : data.fileName,
      touchedAt: now, sample: false,
    }, now);
    if (!next) return null;
    Object.assign(card, next);
    return card;
  }

  /* ---------- Listeler ---------- */

  // Günü gelen önce; eşitse sınavı yakın olan; o da eşitse en uzun süredir açılmayan.
  const examRank = (c, now) => { const d = daysToExam(c, now); return d === null ? Infinity : d; };
  const byUrgency = (now) => (a, b) => {
    const ra = examRank(a, now);
    const rb = examRank(b, now);
    return a.due.localeCompare(b.due) || (ra === rb ? 0 : ra < rb ? -1 : 1) || a.touchedAt - b.touchedAt;
  };

  // Kartlar ekranının bölümleri; alan filtresi hepsine uygulanır.
  function groups(cards, { space = '', now = Date.now() } = {}) {
    const inSpace = cards.filter((c) => !space || c.space === space);
    return {
      list: inSpace.filter((c) => isActive(c) && !isDusty(c, now)).sort(byUrgency(now)),
      dusty: inSpace.filter((c) => isDusty(c, now)).sort((a, b) => a.touchedAt - b.touchedAt),
      archived: inSpace.filter((c) => c.archived).sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0)),
    };
  }

  // Ana sayfa: bugün bekleyenler (gecikmişler dahil).
  function dueList(cards, now = Date.now()) {
    const t = today(now);
    return groups(cards, { now }).list.filter((c) => c.due <= t);
  }

  function doneList(cards) {
    return cards.filter((c) => c.doneAt).sort((a, b) => b.doneAt - a.doneAt);
  }

  function hashText(text) {
    let h = 5381;
    for (const ch of text) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
    return h;
  }

  // BUGÜNÜN KEŞFİ: unutulmaya yüz tutmuş bir kartı seçer. Seçim günün tarihine bağlıdır, yani
  // sayfa yenilenince değişmez; ertesi gün başka bir kart gelir. Adaylar: Tozlu Raf'taki kartlar,
  // arşivdekiler ve bir haftadan eski bitmiş kartlar. Tekrar bekleyenler girmez.
  // skip: "Başka birini göster" her basışta bir sonraki adayı verir; sona gelince başa döner.
  function discover(cards, now = Date.now(), skip = 0) {
    const t = today(now);
    const pool = [];
    for (const c of cards) {
      let kind = '';
      if (c.dropped) continue;   // kullanıcı gerekmediğini söyledi, yeniden önerilmez
      if (c.archived) kind = 'archived';
      else if (isDusty(c, now)) kind = 'dusty';
      else if (isDone(c) && !isReview(c) && dayDiff(c.doneAt, now) >= 7) kind = 'done';
      if (kind) pool.push({ card: c, kind });
    }
    if (!pool.length) return null;
    const rank = (item) => hashText(`${t}|${item.card.id}`);
    pool.sort((a, b) => rank(a) - rank(b) || a.card.id.localeCompare(b.card.id));
    return { ...pool[((skip % pool.length) + pool.length) % pool.length], total: pool.length };
  }

  /* ---------- Bağlantılar ve zincirleme kart ---------- */

  // Kimliği olmayan kartlara giden bağlantıları siler (örneğin yedekten kısmen yükleme sonrası).
  function pruneLinks(cards) {
    const ids = new Set(cards.map((c) => c.id));
    let removed = 0;
    for (const c of cards) {
      const kept = c.links.filter((id) => ids.has(id) && id !== c.id);
      removed += c.links.length - kept.length;
      c.links = kept;
    }
    return removed;
  }

  // Kartlar silinince onlara giden bağlantılar da silinir, bozuk bağlantı kalmaz.
  function unlinkCards(cards, ids) {
    const gone = new Set(ids);
    let changed = 0;
    for (const c of cards) {
      if (c.links.some((id) => gone.has(id))) {
        c.links = c.links.filter((id) => !gone.has(id));
        changed += 1;
      }
    }
    return changed;
  }

  // Bağlantı iki yönlüdür: kartın bağladıkları ve kartı bağlayanlar. Silinmiş kartlar sayılmaz.
  function relatedCards(card, cards) {
    const byId = new Map(cards.map((c) => [c.id, c]));
    const out = [];
    const add = (c) => { if (c && c.id !== card.id && !out.includes(c)) out.push(c); };
    for (const id of card.links) add(byId.get(id));
    for (const c of cards) if (c.links.includes(card.id)) add(c);
    return out;
  }

  // Bağlantı seçicide aranan kart: kendisi ve zaten seçilenler çıkmaz.
  function linkCandidates(cards, { selfId = '', chosen = [], query = '', limit = 6 } = {}) {
    const q = lower(query.trim());
    return cards
      .filter((c) => c.id !== selfId && !chosen.includes(c.id))
      .filter((c) => !q || lower(`${c.title} ${(c.tags || []).join(' ')}`).includes(q))
      .sort((a, b) => b.touchedAt - a.touchedAt)
      .slice(0, limit);
  }

  // Biten ve tekrar bekleyen kartlar: başlık, sebep, "ne çıktı", alan, etiket ve bağlantı değişir.
  // Bitirme zamanı, tekrar sırası ve hatırlama geçmişi korunur, haftalık özet bozulmaz.
  const canEditFinished = (c) => Boolean(c.doneAt);
  function editFinished(card, data, now = Date.now()) {
    const title = str(data.title, 80).trim();
    const reason = str(data.reason, 160).trim();
    const outcome = str(data.outcome, 500).trim();
    if (!title || !reason) return { ok: false, error: 'Başlık ve sebep boş olamaz.' };
    if (!outcome) return { ok: false, error: '"Ne çıktı" boş olamaz.' };
    const next = normalizeCard({
      ...card, title, reason, outcome,
      space: data.space === undefined ? card.space : data.space,
      tags: data.tags === undefined ? card.tags : parseTags(data.tags),
      links: data.links === undefined ? card.links : data.links,
      sample: false,
    }, now);
    Object.assign(card, next);
    return { ok: true };
  }

  // NEREDE KALMIŞTIM?: son durumu ya da sıradaki adımı yazılmış açık kartlar, en son dokunulan başta.
  // Biten, arşivdeki ve tekrar bekleyen kart girmez.
  function resumeList(cards, limit = 3) {
    return cards
      .filter((c) => isOpen(c) && (c.lastState || c.nextStep))
      .sort((a, b) => b.touchedAt - a.touchedAt)
      .slice(0, limit);
  }

  /* ---------- Arama ---------- */

  // "geçen hafta web proje" gibi bir cümleyi tarih aralığı ve kelimelere ayırır.
  function dateRange(query, now = Date.now()) {
    const todayStart = startOfDay(now);
    const monday = new Date(todayStart);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const lastMonday = new Date(monday);
    lastMonday.setDate(lastMonday.getDate() - 7);
    const yesterday = new Date(todayStart);
    yesterday.setDate(yesterday.getDate() - 1);
    const ranges = {
      'geçen hafta': [lastMonday.getTime(), monday.getTime()],
      'bu hafta': [monday.getTime(), Infinity],
      'bugün': [todayStart, Infinity],
      'dün': [yesterday.getTime(), todayStart],
    };
    const phrase = Object.keys(ranges).find((p) => ` ${query} `.includes(` ${p} `));
    if (!phrase) return { text: query, from: 0, to: Infinity };
    const [from, to] = ranges[phrase];
    return { text: query.replace(phrase, ''), from, to };
  }

  // Türkçe ekler yüzünden her kelimenin yalnızca ilk 4 harfine bakılır.
  function search(cards, query, now = Date.now()) {
    const { text, from, to } = dateRange(lower(query), now);
    const tokens = text.split(/\s+/).filter((w) => w && !SKIP.includes(w));
    const tagWords = tokens.filter((w) => w.startsWith('#') && w.length > 1).map((w) => w.slice(1));
    const words = tokens.filter((w) => !w.startsWith('#')).map((w) => w.slice(0, 4));
    return cards.filter((c) => {
      const added = c.createdAt || c.touchedAt;
      const tags = c.tags || [];
      const parts = [c.title, c.reason, c.body, c.space, c.outcome || '', c.lastState || '', c.nextStep || '', tags.join(' ')];
      const haystack = lower(parts.join(' '));
      return added >= from && added < to
        && words.every((w) => haystack.includes(w))
        && tagWords.every((t) => tags.some((x) => x.startsWith(t)));
    });
  }

  /* ---------- Otomatik öneri ---------- */

  const KEYWORDS = {
    Siber: ['cve', 'sql', 'xss', 'csrf', 'exploit', 'pentest', 'owasp', 'ctf', 'zafiyet', 'güvenlik', 'şifre', 'parola', 'malware', 'phishing', 'firewall'],
    Proje: ['react', 'node', 'api', 'github', 'repo', 'framework', 'deploy', 'javascript', 'python', 'typescript', 'frontend', 'backend', 'veritabanı', 'docker'],
    Ders: ['vize', 'final', 'ödev', 'sınav', 'ders', 'konu', 'hoca', 'türev', 'integral', 'ünite', 'bütünleme'],
    İlham: ['ilham', 'tasarım', 'poster', 'ui', 'ux', 'sanat', 'fotoğraf', 'renk', 'tipografi'],
    Kişisel: ['hedef', 'alışkanlık', 'kitap', 'sağlık', 'spor', 'bütçe', 'günlük'],
  };

  function hasWordStart(text, keyword) {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}`, 'u').test(text);
  }

  const isUrl = (text) => /^https?:\/\/\S+$/i.test(String(text).trim());

  function linkKind(url) {
    let host = '';
    let path = '';
    try {
      const u = new URL(url);
      host = u.hostname.replace(/^www\./, '');
      path = u.pathname.toLowerCase();
    } catch { return { label: 'Link', host: '' }; }
    if (host === 'github.com' || host.endsWith('.github.io')) return { label: 'GitHub', host };
    if (/(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/.test(host)) return { label: 'Video', host };
    if (path.endsWith('.pdf') || /^docs\./.test(host) || /\/docs?(\/|$)/.test(path) || host.endsWith('readthedocs.io')) {
      return { label: 'Doküman', host };
    }
    if (/(medium\.com|dev\.to|substack\.com|wikipedia\.org)$/.test(host) || /(^|\.)blog\b/.test(host) || path.includes('/blog')) {
      return { label: 'Makale', host };
    }
    return { label: 'Link', host };
  }

  // Form doldurulurken alan önerir. Bir şeyi kendiliğinden değiştirmez; kullanıcı kabul eder.
  function suggest({ title = '', reason = '', body = '' } = {}, spaces = null) {
    const text = lower([title, reason, body].join(' '));
    let best = null;
    let bestScore = 0;
    for (const [space, words] of Object.entries(KEYWORDS)) {
      const score = words.filter((w) => hasWordStart(text, w)).length;
      if (score > bestScore) { best = space; bestScore = score; }
    }
    return { space: spaces && best ? resolveSpace(spaces, best) : best };
  }

  /* ---------- Veri: geçerleme ve sürüm geçişi ---------- */

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const num = (v) => (Number.isFinite(v) && v > 0 ? v : 0);

  // Bağlantı kimlikleri: geçerli biçimde, tekrarsız, kendine değil, en fazla MAX_LINKS tane.
  function cleanLinks(raw, ownId) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const id of raw) {
      if (typeof id === 'string' && /^[\w-]{1,64}$/.test(id) && id !== ownId && !out.includes(id)) out.push(id);
      if (out.length >= MAX_LINKS) break;
    }
    return out;
  }

  // Bilinmeyen ya da bozuk bir kaydı geçerli karta çevirir; kurtarılamazsa null döner.
  function normalizeCard(raw, now = Date.now()) {
    if (!raw || typeof raw !== 'object') return null;
    const title = str(raw.title, 80).trim();
    const reason = str(raw.reason, 160).trim();
    if (!title || !reason) return null;
    const touchedAt = num(raw.touchedAt) || num(raw.createdAt) || now;
    const id = typeof raw.id === 'string' && /^[\w-]{1,64}$/.test(raw.id) ? raw.id : newId();
    // 2.7 ve öncesinin zaman kapsülü normal karta döner; açılacağı gün dönüş günü olur.
    const plannedDue = isDateKey(raw.due) ? raw.due : today(now, 3);
    const due = !raw.doneAt && isDateKey(raw.unlockAt) && raw.unlockAt > plannedDue ? raw.unlockAt : plannedDue;
    const card = {
      id,
      title,
      reason,
      body: str(raw.body, 5000).trim(),
      space: cleanSpaceName(raw.space),   // boşsa ya da listede yoksa reconcileSpaces düzeltir
      due,
      examAt: isDateKey(raw.examAt) ? raw.examAt : '',
      tags: Array.isArray(raw.tags) ? parseTags(raw.tags.filter((t) => typeof t === 'string').join(' ')) : [],
      fileName: str(raw.fileName, 200),
      links: cleanLinks(raw.links, id),
      lastState: str(raw.lastState, MAX_NOTE).replace(/\s+/g, ' ').trim(),   // Nerede kalmıştım?
      nextStep: str(raw.nextStep, MAX_NOTE).replace(/\s+/g, ' ').trim(),
      createdAt: num(raw.createdAt) || touchedAt,
      touchedAt,
      snoozes: Number.isInteger(raw.snoozes) ? Math.min(Math.max(raw.snoozes, 0), MAX_SNOOZE) : 0,
      archived: raw.archived === true,
      sample: raw.sample === true,
    };
    if (card.archived && num(raw.archivedAt)) card.archivedAt = num(raw.archivedAt);
    if (card.archived && raw.dropped === true) card.dropped = true;
    if (num(raw.doneAt)) {
      card.doneAt = num(raw.doneAt);
      card.outcome = str(raw.outcome, 500).trim() || '(yazılmamış)';
      card.repeat = raw.repeat === true;
      card.mastered = raw.mastered === true;
      card.step = Number.isInteger(raw.step) ? Math.min(Math.max(raw.step, 0), INTERVALS.length) : 0;
      card.reviews = Array.isArray(raw.reviews)
        ? raw.reviews.filter((r) => r && Number.isFinite(r.at)).map((r) => ({ at: r.at, ok: r.ok === true })).slice(-50)
        : [];
    }
    return card;
  }

  // v1 (düz dizi) ve v2 ({version, cards}) kayıtlarını aynı biçime getirir.
  function migrate(data, now = Date.now()) {
    const list = Array.isArray(data) ? data : data && Array.isArray(data.cards) ? data.cards : null;
    if (!list) return { cards: [], spaces: defaultSpaces(), dropped: 0, valid: false };
    const cards = [];
    const seen = new Set();
    for (const raw of list) {
      const card = normalizeCard(raw, now);
      if (card && !seen.has(card.id)) { cards.push(card); seen.add(card.id); }
    }
    pruneLinks(cards);
    rescueArchived(cards, now);
    const spaces = !Array.isArray(data) && Array.isArray(data.spaces) ? normalizeSpaces(data.spaces) : defaultSpaces();
    reconcileSpaces(spaces, cards);
    return { cards, spaces, dropped: list.length - cards.length, valid: true };
  }

  // Aynı id'li kart varsa içe aktarılan kazanır.
  function mergeCards(existing, incoming) {
    const ids = new Set(incoming.map((c) => c.id));
    return [...existing.filter((c) => !ids.has(c.id)), ...incoming];
  }

  /* ---------- Alanlar (kullanıcının kendi kategorileri) ---------- */

  const defaultSpaces = () => DEFAULT_SPACES.map((s) => ({ ...s }));
  const cleanSpaceName = (v) => str(v, 60).replace(/\s+/g, ' ').trim().slice(0, MAX_SPACE_NAME);
  const sameName = (a, b) => lower(a) === lower(b);
  const nextColor = (spaces) =>
    SPACE_COLORS.find((c) => !spaces.some((s) => s.color === c)) || SPACE_COLORS[spaces.length % SPACE_COLORS.length];

  // Bozuk ya da eksik bir alan listesini geçerli hâle getirir; hiçbiri kurtarılamazsa varsayılanlar döner.
  function normalizeSpaces(raw) {
    if (!Array.isArray(raw)) return defaultSpaces();
    const out = [];
    for (const item of raw) {
      if (out.length >= MAX_SPACES) break;
      const name = cleanSpaceName(item && item.name);
      if (!name || out.some((s) => sameName(s.name, name))) continue;
      out.push({
        name,
        color: SPACE_COLORS.includes(item.color) ? item.color : nextColor(out),
        icon: SPACE_ICONS.includes(item.icon) ? item.icon : 'star',
      });
    }
    return out.length ? out : defaultSpaces();
  }

  // Form alanlarını denetler: hata metni ya da boş metin. original: düzenlenen alanın şimdiki adı.
  function checkSpaceFields(spaces, data, original = null) {
    const name = cleanSpaceName(data.name);
    if (!name) return 'Alan adı boş olamaz.';
    if (spaces.some((s) => s.name !== original && sameName(s.name, name))) return 'Bu adda bir alan zaten var.';
    if (original === null && spaces.length >= MAX_SPACES) return `En fazla ${MAX_SPACES} alan olabilir.`;
    return '';
  }

  const pickColor = (spaces, color) => (SPACE_COLORS.includes(color) ? color : nextColor(spaces));
  const pickIcon = (icon) => (SPACE_ICONS.includes(icon) ? icon : 'star');

  function addSpace(spaces, data) {
    const error = checkSpaceFields(spaces, data);
    if (error) return { ok: false, error };
    const space = { name: cleanSpaceName(data.name), color: pickColor(spaces, data.color), icon: pickIcon(data.icon) };
    spaces.push(space);
    return { ok: true, space };
  }

  // Ad değişirse o alandaki bütün kartlar (bitenler ve arşivdekiler dahil) yeni adı alır.
  function updateSpace(spaces, cards, oldName, data) {
    const space = spaces.find((s) => s.name === oldName);
    if (!space) return { ok: false, error: 'Alan bulunamadı.' };
    const error = checkSpaceFields(spaces, data, oldName);
    if (error) return { ok: false, error };
    const name = cleanSpaceName(data.name);
    let moved = 0;
    if (name !== oldName) {
      for (const c of cards) if (c.space === oldName) { c.space = name; moved += 1; }
    }
    space.name = name;
    space.color = pickColor(spaces, data.color);
    space.icon = pickIcon(data.icon);
    return { ok: true, moved };
  }

  // Silinen alandaki kartlar seçilen alana taşınır; kart hiçbir zaman kaybolmaz. En az bir alan kalır.
  function removeSpace(spaces, cards, name, moveTo = '') {
    const index = spaces.findIndex((s) => s.name === name);
    if (index < 0) return { ok: false, error: 'Alan bulunamadı.' };
    if (spaces.length <= 1) return { ok: false, error: 'En az bir alan kalmalı.' };
    const inside = cards.filter((c) => c.space === name);
    if (inside.length) {
      const target = spaces.find((s) => s.name === moveTo && s.name !== name);
      if (!target) return { ok: false, error: 'Kartların taşınacağı alanı seç.' };
      inside.forEach((c) => { c.space = target.name; });
    }
    spaces.splice(index, 1);
    return { ok: true, moved: inside.length };
  }

  function moveSpace(spaces, name, delta) {
    const from = spaces.findIndex((s) => s.name === name);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= spaces.length) return false;
    [spaces[from], spaces[to]] = [spaces[to], spaces[from]];
    return true;
  }

  // Otomatik öneri varsayılan adlarla ("Ders", "Siber"...) konuşur. Alanın adı değişmiş olsa bile
  // aynı simgeyi taşıyan alan bulunursa o önerilir; yoksa öneri yapılmaz.
  function resolveSpace(spaces, name) {
    if (!name) return null;
    const exact = spaces.find((s) => sameName(s.name, name));
    if (exact) return exact.name;
    const def = DEFAULT_SPACES.find((s) => sameName(s.name, name));
    const byIcon = def && spaces.find((s) => s.icon === def.icon);
    return byIcon ? byIcon.name : null;
  }

  // Her kartın alanı listede olmalı. Listede olmayan ad (yedekten gelen) yer varsa yeni alan olur,
  // yoksa ya da ad boşsa kart ilk alana düşer.
  function reconcileSpaces(spaces, cards) {
    let added = 0;
    let moved = 0;
    for (const c of cards) {
      const hit = spaces.find((s) => sameName(s.name, c.space));
      if (hit) { c.space = hit.name; continue; }
      if (c.space && spaces.length < MAX_SPACES) {
        // Varsayılan adlardan biriyse (silinmiş "Siber" gibi) kendi rengi ve simgesiyle geri gelir
        const def = DEFAULT_SPACES.find((d) => sameName(d.name, c.space));
        spaces.push(def
          ? { name: def.name, color: spaces.some((s) => s.color === def.color) ? nextColor(spaces) : def.color, icon: def.icon }
          : { name: c.space, color: nextColor(spaces), icon: 'star' });
        c.space = spaces[spaces.length - 1].name;
        added += 1;
      } else {
        c.space = spaces[0].name;
        moved += 1;
      }
    }
    return { added, moved };
  }

  // Yedekten gelen alanlar, yer varsa ve adı yoksa eklenir.
  function mergeSpaces(spaces, incoming) {
    let added = 0;
    for (const item of normalizeSpaces(incoming)) {
      if (spaces.length >= MAX_SPACES) break;
      if (spaces.some((s) => sameName(s.name, item.name))) continue;
      spaces.push({ ...item, color: pickColor(spaces, item.color) });
      added += 1;
    }
    return added;
  }

  /* ---------- Haftalık özet ---------- */

  // Son 7 gün. Örnek kartlar sayıya katılmaz.
  function weeklyReport(cards, now = Date.now()) {
    const real = cards.filter((c) => !c.sample);
    const week = 7 * DAY;
    const within = (ms, from, to) => ms && now - ms >= from && now - ms < to;
    const finished = real.filter((c) => within(c.doneAt, 0, week)).length;
    const prevFinished = real.filter((c) => within(c.doneAt, week, 2 * week)).length;
    const added = real.filter((c) => within(c.createdAt, 0, week)).length;
    const reviews = real.flatMap((c) => (c.reviews || []).map((r) => ({ ...r, space: c.space })))
      .filter((r) => within(r.at, 0, week));
    const remembered = reviews.filter((r) => r.ok).length;
    const forgot = {};
    for (const r of reviews) if (!r.ok) forgot[r.space] = (forgot[r.space] || 0) + 1;
    const worst = Object.keys(forgot).sort((a, b) => forgot[b] - forgot[a])[0] || null;
    const mastered = real.filter((c) => c.mastered && (c.reviews || []).length && within(c.reviews[c.reviews.length - 1].at, 0, week)).length;
    return {
      finished, prevFinished, added, mastered,
      reviews: reviews.length,
      remembered,
      rate: reviews.length ? Math.round((remembered / reviews.length) * 100) : null,
      worstSpace: worst,
      worstCount: worst ? forgot[worst] : 0,
      dusty: real.filter((c) => isDusty(c, now)).length,
      hasData: finished + added + reviews.length > 0,
    };
  }

  /* ---------- Toplu işlem ---------- */

  const pick = (cards, ids) => { const set = new Set(ids); return cards.filter((c) => set.has(c.id)); };

  function bulkSetSpace(cards, ids, space, spaces) {
    if (spaces ? !spaces.some((s) => s.name === space) : !space) return 0;
    const chosen = pick(cards, ids);
    chosen.forEach((c) => { c.space = space; });
    return chosen.length;
  }

  function bulkAddTags(cards, ids, text) {
    const tags = parseTags(text);
    if (!tags.length) return 0;
    const chosen = pick(cards, ids);
    chosen.forEach((c) => { c.tags = mergeTags(c.tags || [], tags); });
    return chosen.length;
  }

  function removeByIds(cards, ids) {
    const set = new Set(ids);
    return { cards: cards.filter((c) => !set.has(c.id)), removed: cards.filter((c) => set.has(c.id)) };
  }

  /* ---------- Takvim (.ics) ---------- */

  const escapeIcs = (text) => String(text).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

  // RFC 5545: satırlar en fazla 75 bayt; çok baytlı karakter ortadan bölünmez.
  function foldIcs(line) {
    const encoder = new TextEncoder();
    let out = '';
    let current = '';
    let bytes = 0;
    for (const ch of line) {
      const size = encoder.encode(ch).length;
      if (bytes + size > 75) { out += `${current}\r\n `; current = ''; bytes = 1; }
      current += ch;
      bytes += size;
    }
    return out + current;
  }

  // Dönüş ve tekrar günleri ile sınav günleri tam gün etkinliği olur; sabah 9'da hatırlatır.
  // hideTitles açıkken takvime kart başlığı yazılmaz.
  function buildIcs(cards, now = Date.now(), { hideTitles = false } = {}) {
    const t = today(now);
    const stamp = new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const ymd = (key) => key.replace(/-/g, '');
    const events = [];
    for (const c of cards) {
      if (c.archived) continue;
      if (isReview(c)) {
        events.push({ uid: c.id, date: c.due < t ? t : c.due, summary: hideTitles ? 'Tekrar zamanı' : `Tekrar: ${c.title}`, note: 'Önce kendin hatırla, sonra cevaba bak.' });
      } else if (isOpen(c)) {
        events.push({ uid: c.id, date: c.due < t ? t : c.due, summary: hideTitles ? 'Saklıca kartı' : `Saklıca: ${c.title}`, note: hideTitles ? 'Saklıca' : `Neden: ${c.reason}` });
      }
    }
    const exams = new Map();
    for (const c of cards) {
      if (isActive(c) && daysToExam(c, now) !== null) exams.set(c.examAt, (exams.get(c.examAt) || 0) + 1);
    }
    for (const [date, n] of exams) events.push({ uid: `sinav-${date}`, date, summary: 'Sınav günü', note: `${n} kart bu sınava bağlı.` });

    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PocketVault//TR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Saklıca'];
    for (const e of events) {
      lines.push(
        'BEGIN:VEVENT', `UID:${e.uid}@pocketvault`, `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${ymd(e.date)}`, `DTEND;VALUE=DATE:${ymd(today(dateKeyToMs(e.date), 1))}`,
        `SUMMARY:${escapeIcs(e.summary)}`, `DESCRIPTION:${escapeIcs(e.note)}`, 'TRANSP:TRANSPARENT',
        'BEGIN:VALARM', 'TRIGGER;RELATED=START:PT9H', 'ACTION:DISPLAY', `DESCRIPTION:${escapeIcs(e.summary)}`, 'END:VALARM',
        'END:VEVENT',
      );
    }
    lines.push('END:VCALENDAR');
    return { text: `${lines.map(foldIcs).join('\r\n')}\r\n`, count: events.length };
  }

  /* ---------- Hızlı ekleme (yer imi ve Paylaş menüsü) ---------- */

  // Yer imi düğmesinin kodu: açık sayfanın adresi ve başlığıyla Saklıca'yı yeni sekmede açar.
  function bookmarklet(base) {
    return `javascript:(function(){window.open(${JSON.stringify(base)}+'?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title),'_blank');})()`;
  }

  // Adres çubuğundan gelen parametreler güvenilmezdir: yalnızca http(s) linki ve düz metin kabul edilir.
  // Android'de çoğu uygulama paylaşılan linki "url" yerine "text" içinde, bazen açıklamayla birlikte yollar.
  function parseShare(search) {
    let params;
    try { params = new URLSearchParams(search); } catch { return null; }
    const clean = (v) => v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    const safe = (v) => (v.length <= 2000 && isUrl(v) ? v : '');
    const text = (params.get('text') || '').trim();
    const inText = (text.match(/https?:\/\/\S+/i) || [''])[0];
    const url = safe((params.get('url') || '').trim()) || safe(inText);
    const note = clean(inText ? text.replace(inText, ' ') : text);
    let title = clean(params.get('title') || '') || note;
    if (!title && url) {
      try { title = new URL(url).hostname.replace(/^www\./, ''); } catch { /* yoksay */ }
    }
    title = title.slice(0, 80).trim();
    return url || title ? { title, body: url || text.slice(0, 5000) } : null;
  }

  /* ---------- Örnek kartlar ---------- */

  // İlk açılışta gösterilir. Hepsi `sample: true` taşır ve tek tuşla temizlenir.
  function sampleCards(now = Date.now()) {
    const ago = (days) => now - days * DAY;
    return [
      { id: 'ornek-owasp', title: "OWASP Top 10'u oku", reason: 'Siber dersinde zafiyet türlerini bilmem lazım',
        body: 'https://owasp.org/www-project-top-ten/', space: 'Siber',
        due: today(now, 1), tags: ['owasp', 'web'], createdAt: ago(2), touchedAt: ago(2),
        lastState: 'A01 ve A02 bölümlerini okudum', nextStep: 'A03 Injection bölümünü oku' },
      { id: 'ornek-turev', title: 'Vize öncesi: türev kuralları', reason: 'Cuma günü vize var, formülleri tekrar etmeliyim',
        body: 'Zincir kuralı, çarpım kuralı, bölüm kuralı. Her biri için bir örnek çöz.', space: 'Ders',
        due: today(now), examAt: today(now, 4), tags: ['vize', 'matematik'], createdAt: ago(6), touchedAt: ago(3) },
      { id: 'ornek-react', title: 'React render mantığı', reason: 'Projedeki gereksiz render’ları anlamak için',
        body: 'https://react.dev/learn/render-and-commit', space: 'Proje',
        due: today(now, -12), tags: ['react'], createdAt: ago(15), touchedAt: ago(15) },
      { id: 'ornek-tekrar', title: 'Aralıklı tekrar nedir?', reason: 'Unuttuklarımı geri getirmek için',
        body: '', space: 'Ders', due: today(now), createdAt: ago(1), touchedAt: ago(1),
        doneAt: ago(1), outcome: 'Bir bilgiyi 1, 3, 7 ve 14 gün sonra tekrar edince çok daha uzun hatırlıyorum.',
        repeat: true, step: 0, mastered: false, reviews: [] },
    ].map((raw) => ({ ...normalizeCard({ ...raw, sample: true }, now) }));
  }

  return {
    DAY, SCHEMA_VERSION, FADE_DAYS, ARCHIVE_DAYS, MAX_SNOOZE, INTERVALS, SPACES,
    today, startOfDay, dayDiff, dateKeyToMs, lower,
    isDone, isOpen, isReview, isActive, isDusty, daysUntouched, fadeRatio, shouldArchive, archiveStale, rescueArchived,
    touch, restore, needsAnswer, dropCard, finishCard, reviewCard, canSnooze, snooze,
    daysToExam, nextInterval, nextExam, parseTags, mergeTags, allTags,
    weeklyReport, bulkSetSpace, bulkAddTags, removeByIds, buildIcs, bookmarklet, parseShare,
    groups, dueList, doneList, discover,
    dateRange, search, isUrl, linkKind, suggest,
    clampDue, checkCardFields, canEdit, editCard,
    MAX_LINKS, pruneLinks, unlinkCards, relatedCards, linkCandidates, canEditFinished, editFinished,
    resumeList, MAX_NOTE,
    SPACE_COLORS, SPACE_ICONS, MAX_SPACES, MAX_SPACE_NAME,
    defaultSpaces, normalizeSpaces, checkSpaceFields, addSpace, updateSpace, removeSpace, moveSpace, resolveSpace, reconcileSpaces, mergeSpaces,
    newId, normalizeCard, migrate, mergeCards, sampleCards,
  };
});
