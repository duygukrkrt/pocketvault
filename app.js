/* Saklıca: arayüz ve depolama. Saf mantık logic.js içinde (window.PV). */
(() => {
  'use strict';

  const KEY = 'pocketvault.v2';
  const OLD_KEY = 'pocketvault.cards';   // v1 kayıtları; göç sonrası silinmez, yedek olarak kalır
  const SEEDED_KEY = 'pocketvault.seeded';
  const MAX_FILE = 5 * 1024 * 1024;      // karta en fazla 5 MB belge eklenir
  const MAX_IMPORT = 60 * 1024 * 1024;   // içe aktarılan yedek dosyası üst sınırı
  // Yeni sekmede açılması güvenli türler. Diğerleri (örneğin .html, .svg) indirilir, çünkü
  // açılırsa içindeki kod sitenin kendi verilerine erişebilir.
  const OPENABLE = /^(application\/pdf|image\/(png|jpe?g|gif|webp)|text\/plain)$/;
  // Web3Forms anahtarı herkese açık olacak şekilde tasarlanmıştır, repoda durabilir.
  const WEB3FORMS_KEY = '1ca06e03-0379-4da6-ab5d-3c382188f2dd';

  const { ENERGIES, INTERVALS } = PV;
  const $ = (selector) => document.querySelector(selector);
  const form = $('#add-form');
  const dialog = $('#dialog');

  let activeSpace = '';   // boşsa bütün alanlar
  let view = 'home';
  let discoverSkip = 0;   // "Başka birini göster" sayacı; sayfa yenilenince sıfırlanır
  let editing = null; // düzenlenen kart (yoksa yeni kart formu)
  let needsSave = false;
  let selecting = false;   // toplu seçim modu
  const selected = new Set();
  let spaces = PV.defaultSpaces();   // kullanıcının alanları: ad, renk, simge
  let cards = load();
  if (needsSave) save();

  /* ---------- Depolama ---------- */

  function load() {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      showStorageError('Tarayıcı depolamaya erişimi engelliyor. Kartlar bu oturumdan sonra kaybolur.');
      return [];
    }
    try {
      if (raw !== null) {
        const result = PV.migrate(JSON.parse(raw));
        if (!result.valid) throw new Error('geçersiz kayıt');
        spaces = result.spaces;
        return result.cards;
      }
      const old = localStorage.getItem(OLD_KEY);
      if (old !== null) {
        const result = PV.migrate(JSON.parse(old));
        if (result.valid) { needsSave = true; spaces = result.spaces; return result.cards; }
      }
    } catch {
      try { if (raw !== null) localStorage.setItem(`${KEY}.broken`, raw); } catch { /* yer yok */ }
      showStorageError('Kayıtlı kartlar okunamadı. Bozuk kayıt "pocketvault.v2.broken" anahtarına yedeklendi.');
      return [];
    }
    // İlk açılış: yalnızca bir kez örnek kart ekle
    try {
      if (!localStorage.getItem(SEEDED_KEY)) {
        localStorage.setItem(SEEDED_KEY, '1');
        needsSave = true;
        return PV.sampleCards();
      }
    } catch { /* yoksay */ }
    return [];
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: PV.SCHEMA_VERSION, cards, spaces }));
    } catch {
      showStorageError('Tarayıcı kaydetmeye izin vermiyor. Sayfayı kapatırsan kartlar silinir.');
    }
  }

  function showStorageError(message) {
    $('#storage-error').textContent = message;
    $('#storage-error').hidden = false;
  }

  function update() {
    save();
    render();
  }

  // BELGE: localStorage yalnızca küçük metin tutar, dosya için IndexedDB kullanılır.
  // Kartta sadece dosya adı durur, dosyanın kendisi IndexedDB'de kartın id'siyle saklanır.
  function withStore(mode, action) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('pocketvault.files', 1);
      open.onerror = () => reject(open.error);
      open.onupgradeneeded = () => open.result.createObjectStore('files');
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('files', mode);
        const request = action(tx.objectStore('files'));
        tx.oncomplete = () => { db.close(); resolve(request.result); };
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  }
  const saveFile = (id, file) => withStore('readwrite', (store) => store.put(file, id));
  const getFile = (id) => withStore('readonly', (store) => store.get(id));
  const deleteFile = (id) => withStore('readwrite', (store) => store.delete(id));

  /* ---------- Küçük yardımcılar ---------- */

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(text, onClick, className) {
    const b = el('button', text, className);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function actionRow(...children) {
    const row = el('div', '', 'actions');
    row.append(...children);
    return row;
  }

  const fmtDate = (key) =>
    new Date(PV.dateKeyToMs(key)).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = el('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  let toastTimer = 0;
  function toast(message) {
    const node = $('#toast');
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.hidden = true; }, 4000);
  }

  // Tek bir <dialog> ile onay, metin girişi ve onay kutusu. İptalde null, onayda { text, checked } döner.
  function ask({ title, text = '', input = null, checkbox = null, confirm = 'Tamam', cancel = 'Vazgeç', danger = false }) {
    return new Promise((resolve) => {
      const f = el('form');
      f.method = 'dialog';
      const heading = el('h2', title);
      heading.id = 'dialog-title';
      f.append(heading);
      if (text) f.append(el('p', text));

      let field = null;
      let box = null;
      const error = el('p', '', 'error');
      error.hidden = true;
      if (input) {
        const label = el('label', input.label);
        field = document.createElement(input.multiline ? 'textarea' : 'input');
        field.maxLength = input.max || 200;
        if (input.multiline) field.rows = 3;
        label.append(field);
        f.append(label);
        field.addEventListener('input', () => { error.hidden = true; });
      }
      if (checkbox) {
        const label = el('label', '', 'check');
        box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = Boolean(checkbox.checked);
        label.append(box, el('span', checkbox.label));
        f.append(label);
        if (checkbox.hint) f.append(el('small', checkbox.hint, 'meta'));
      }
      f.append(error);

      const ok = el('button', confirm, danger ? 'danger' : 'primary');
      ok.value = 'ok';
      f.append(actionRow(button(cancel, () => dialog.close('cancel')), ok));
      f.addEventListener('submit', (event) => {
        if (field && input.required && !field.value.trim()) {
          event.preventDefault();
          error.textContent = input.required;
          error.hidden = false;
          field.focus();
        }
      });

      dialog.returnValue = '';
      dialog.replaceChildren(f);
      dialog.addEventListener('close', () => {
        resolve(dialog.returnValue === 'ok'
          ? { text: field ? field.value.trim() : '', checked: box ? box.checked : false }
          : null);
      }, { once: true });
      dialog.showModal();
      (field || ok).focus();
    });
  }

  async function removeCard(card) {
    const answer = await ask({
      title: 'Kart silinsin mi?',
      text: `"${card.title}" kalıcı olarak silinir.`,
      confirm: 'Sil',
      danger: true,
    });
    if (!answer) return;
    cards = cards.filter((c) => c.id !== card.id);
    if (card.fileName) deleteFile(card.id).catch(() => {});
    update();
  }

  async function openFile(card) {
    try {
      const file = await getFile(card.id);
      if (!file) throw new Error('belge yok');
      const url = URL.createObjectURL(file);
      if (OPENABLE.test(file.type)) {
        if (!window.open(url, '_blank')) toast('Tarayıcı yeni sekmeyi engelledi. Adres çubuğundan izin ver.');
      } else {
        const a = el('a');
        a.href = url;
        a.download = card.fileName;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      toast('Belge bulunamadı. Tarayıcı verisi silinmiş ya da kart başka bir tarayıcıdan gelmiş olabilir.');
    }
  }

  /* ---------- Kartlar ---------- */

  // Alan adı, rengi ve simgesi öğeye yazılır; görünümü CSS data-color / data-icon ile çizer.
  function tagSpace(node, name) {
    const space = spaces.find((s) => s.name === name);
    node.dataset.space = name;
    if (space) { node.dataset.color = space.color; node.dataset.icon = space.icon; }
    return node;
  }

  function baseNode(card, now) {
    const li = tagSpace(el('li', '', 'card'), card.space);
    // Solma: açılmayan her gün kartı griye ve soluk tona yaklaştırır (CSS --fade kullanır)
    li.style.setProperty('--fade', PV.fadeRatio(card, now).toFixed(3));
    return li;
  }

  function ageText(card, now) {
    const days = PV.daysUntouched(card, now);
    return days === 0 ? 'bugün açıldı' : `${days} gündür bekliyor`;
  }

  function metaLine(card, now) {
    const li = el('p', '', 'meta');
    const parts = [card.space, `${card.minutes} dk`];
    if (card.energy) parts.push(ENERGIES[card.energy]);
    parts.push(ageText(card, now));
    li.textContent = parts.join(' · ');
    return li;
  }

  function bodyNode(card) {
    if (PV.isUrl(card.body)) {
      const kind = PV.linkKind(card.body);
      const wrap = el('p', '', 'link');
      wrap.append(el('span', kind.label, 'chip'));
      const a = el('a', kind.host || card.body);
      a.href = card.body;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.title = card.body;
      // Tıklayınca kart "açıldı" sayılır; yeniden çizim, tarayıcının linki açmasından sonra yapılır
      a.addEventListener('click', () => { PV.touch(card); save(); setTimeout(render, 0); });
      wrap.append(a);
      return wrap;
    }
    return card.body ? el('p', card.body, 'body') : null;
  }

  function dueNode(card, now) {
    const isDue = card.due <= PV.today(now);
    return el('p', isDue ? 'Dönme günün geldi' : `Dönüş: ${fmtDate(card.due)}`, isDue ? 'due' : 'meta');
  }

  function searchTag(tag) {
    showView('cards');
    $('#search').value = `#${tag}`;
    render();
    window.scrollTo({ top: 0 });
  }

  // Sınava kalan gün ve etiketler. Etikete tıklayınca o etiketle arama yapılır.
  function badgesNode(card, now) {
    const left = PV.isActive(card) ? PV.daysToExam(card, now) : null;
    const tags = card.tags || [];
    if (left === null && !tags.length) return null;
    const row = el('p', '', 'badges');
    if (left !== null) {
      row.append(el('span', left === 0 ? 'Sınav bugün' : `Sınava ${left} gün`, left <= 3 ? 'chip exam urgent' : 'chip exam'));
    }
    for (const tag of tags) row.append(button(`#${tag}`, () => searchTag(tag), 'tag'));
    return row;
  }

  // Son durum ve sıradaki adım (Nerede kalmıştım?)
  function progressNode(card) {
    if (!card.lastState && !card.nextStep) return null;
    const box = el('div', '', 'progress');
    for (const [label, text] of [['Son durum', card.lastState], ['Sıradaki adım', card.nextStep]]) {
      if (!text) continue;
      const line = el('p');
      line.append(el('strong', `${label}: `), document.createTextNode(text));
      box.append(line);
    }
    return box;
  }

  function cardNode(card, now) {
    if (PV.isOpen(card) && PV.isLocked(card, now)) return capsuleNode(card, now);
    if (PV.isReview(card)) return reviewNode(card, now);

    const li = baseNode(card, now);
    if (card.archived) li.classList.add('archived');
    li.append(el('h2', card.title), el('p', `Neden: ${card.reason}`));
    const body = bodyNode(card);
    if (body) li.append(body);
    const progress = progressNode(card);
    if (progress) li.append(progress);
    const badges = badgesNode(card, now);
    if (badges) li.append(badges);
    li.append(metaLine(card, now), dueNode(card, now));
    if (card.fileName) li.append(el('p', `Belge: ${card.fileName}`, 'meta'));

    const actions = el('div', '', 'actions');
    if (card.archived) {
      actions.append(button('Geri al', () => { PV.restore(card); update(); }, 'primary'));
    } else if (PV.isDusty(card, now)) {
      actions.append(button('Tozunu al', () => { PV.touch(card); update(); }, 'primary'));
    } else {
      actions.append(button('Baktım', () => { PV.touch(card); update(); }));
    }
    if (card.fileName && !card.archived) {
      actions.append(button('Belgeyi aç', () => { PV.touch(card); update(); openFile(card); }));
    }
    if (!card.archived) actions.append(button('Yaptım', () => finish(card)));
    if (PV.canSnooze(card, now)) {
      actions.append(button(`1 gün ertele (${PV.MAX_SNOOZE - card.snoozes} hak)`, () => { PV.snooze(card); update(); }));
    }
    if (PV.canEdit(card, now)) actions.append(button('Düzenle', () => { showView('cards'); showForm(true, card); }, 'ghost'));
    actions.append(button('Sil', () => removeCard(card), 'ghost'));
    li.append(actions);
    return li;
  }

  // ZAMAN KAPSÜLÜ: içerik yerine gri çubuklar çizilir; gerçek metin DOM'a hiç konmaz.
  function capsuleNode(card, now) {
    const li = tagSpace(el('li', '', 'card capsule'), card.space);
    const days = PV.dayDiff(now, PV.dateKeyToMs(card.unlockAt));
    li.append(el('h2', card.title));
    li.append(el('p', `Kilitli · ${fmtDate(card.unlockAt)} tarihinde açılır (${days === 1 ? 'yarın' : `${days} gün sonra`})`, 'lock'));
    const bars = el('div', '', 'skeleton');
    bars.setAttribute('aria-hidden', 'true');
    bars.append(el('span'), el('span'), el('span'));
    li.append(bars, el('p', `${card.space} · ${card.minutes} dk`, 'meta'));
    li.append(actionRow(button('Sil', () => removeCard(card), 'ghost')));
    return li;
  }

  // TEKRAR KARTI: önce kullanıcı kendi hatırlamaya çalışır, sonra cevabı görür (aktif hatırlama).
  function reviewNode(card, now) {
    const li = baseNode(card, now);
    li.classList.add('review');
    const due = card.due <= PV.today(now);
    li.append(el('p', `Tekrar ${card.step + 1}/${INTERVALS.length}`, 'kicker'), el('h2', card.title));
    li.append(el('p', `Neden: ${card.reason}`));

    const badges = badgesNode(card, now);
    if (badges) li.append(badges);
    const actions = el('div', '', 'actions');
    if (!due) {
      li.append(el('p', `Sonraki tekrar: ${fmtDate(card.due)}`, 'meta'));
    } else {
      const recall = el('div', '', 'recall');
      recall.append(el('p', 'Önce kendin hatırla: bundan ne çıkmıştı?', 'prompt'));
      const reveal = button('Cevabı göster', () => {
        recall.replaceChildren(el('blockquote', card.outcome, 'quote'), el('p', 'Hatırladın mı?', 'prompt'));
        actions.replaceChildren(
          button('Hatırladım', () => { PV.reviewCard(card, true); update(); toast(card.mastered ? 'Bu kartta ustalaştın.' : `Sıradaki tekrar: ${fmtDate(card.due)}`); }, 'primary'),
          button('Unuttum', () => { PV.reviewCard(card, false); update(); toast('Sorun değil, yarın yeniden başlıyoruz.'); }),
        );
      }, 'primary');
      actions.append(reveal);
      li.append(recall);
    }
    actions.append(button('Sil', () => removeCard(card), 'ghost'));
    li.append(metaLine(card, now), actions);
    return li;
  }

  function doneNode(card) {
    const li = tagSpace(el('li', '', 'card done'), card.space);
    li.append(el('p', `${new Date(card.doneAt).toLocaleDateString('tr-TR')} · bitti`, 'kicker'));
    li.append(el('h2', card.title), el('p', card.outcome, 'body'));
    const tagRow = badgesNode(card, Date.now());
    if (tagRow) li.append(tagRow);
    if (card.repeat) {
      li.append(el('p', card.mastered
        ? `Ustalaştın · ${INTERVALS.length}/${INTERVALS.length} tekrar`
        : `Tekrar ${card.step}/${INTERVALS.length} · sonraki: ${fmtDate(card.due)}`, 'meta'));
    }
    li.append(actionRow(button('Sil', () => removeCard(card), 'ghost')));
    return li;
  }

  // TOPLU SEÇİM: seçim modunda her kartın başına bir onay kutusu konur; kartın boş yerine tıklamak da seçer.
  function makeSelectable(li, card) {
    li.classList.add('selectable');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.className = 'pick';
    box.checked = selected.has(card.id);
    box.setAttribute('aria-label', `Seç: ${card.title}`);
    li.classList.toggle('picked', box.checked);
    box.addEventListener('change', () => {
      if (box.checked) selected.add(card.id); else selected.delete(card.id);
      li.classList.toggle('picked', box.checked);
      updateBulkBar();
    });
    li.addEventListener('click', (event) => { if (!event.target.closest('a, button, input')) box.click(); });
    li.prepend(box);
  }

  function nodeFor(card, now) {
    if (PV.isDone(card) && !PV.isReview(card)) return doneNode(card);
    const li = cardNode(card, now);
    li.dataset.id = card.id;
    if (selecting) makeSelectable(li, card);
    return li;
  }

  function updateBulkBar() {
    $('#bulk-bar').hidden = !selecting;
    $('#bulk-count').textContent = `${selected.size} seçili`;
    document.body.classList.toggle('has-bulk', selecting);
  }

  function stopSelecting() {
    selecting = false;
    selected.clear();
    $('#select-toggle').setAttribute('aria-pressed', 'false');
    $('#select-toggle').textContent = 'Seç';
  }

  // NE ÇIKTI: kart ancak bir cümle yazınca kapanır; isteğe bağlı tekrar döngüsü başlar
  async function finish(card) {
    const answer = await ask({
      title: 'Bundan ne çıktı?',
      text: card.title,
      input: { label: 'Tek cümle yaz', multiline: true, max: 500, required: 'Boş bırakma, kısa da olsa bir şey yaz.' },
      checkbox: {
        label: 'Tekrar hatırlat (1, 3, 7 ve 14 gün sonra)',
        checked: Boolean(card.examAt) || ['book', 'shield'].includes((spaces.find((s) => s.name === card.space) || {}).icon),
        hint: 'Bir bilgiyi aralıklarla tekrar etmek unutmayı azaltır. Önce kendin hatırlarsın, sonra cevabı görürsün.',
      },
      confirm: 'Bitir',
    });
    if (!answer) return;
    PV.finishCard(card, { outcome: answer.text, repeat: answer.checked });
    update();
    toast(answer.checked ? `Yarın tekrar hatırlatacağım (${fmtDate(card.due)}).` : 'Güzel, bunu da yerine koyduk.');
  }

  /* ---------- Ekranlar ---------- */

  function renderSummary(now) {
    const s = PV.summary(cards, now);
    const title = s.due
      ? `Bugün ${s.due} karta dönmen gerekiyor${s.reviewsDue ? `, ${s.reviewsDue} tanesi tekrar` : ''}`
      : 'Bugün bekleyen kart yok';
    $('#summary-title').textContent = title;
    $('#summary-note').textContent = `Son 7 günde ${s.doneRecently} kart bitirdin, ${s.waiting} kart bekliyor.`;
    $('#ring').style.setProperty('--percent', `${s.percent}%`);
    $('#ring').setAttribute('aria-label', `Son 7 gündeki ilerleme yüzde ${s.percent}`);
    $('#ring span').textContent = `%${s.percent}`;

    const exam = PV.nextExam(cards, now);
    $('#exam-note').hidden = !exam;
    if (exam) {
      $('#exam-note').textContent = `${exam.days === 0 ? 'Sınav bugün' : `Sınava ${exam.days} gün kaldı`} · ${exam.count} kart bağlı`;
    }
  }

  // HAFTALIK ÖZET: son 7 günün sayıları, kullanıcının kendi kartlarından hesaplanır
  // KİŞİSEL HAFIZA RAPORU: yalnızca bu tarayıcıdaki kartlardan hesaplanır, hiçbir yere gönderilmez
  let memoryReport = null;

  function renderMemory(now) {
    const r = PV.memoryReport(cards, now);
    memoryReport = r;
    $('#memory-lead').textContent = r.enough
      ? 'Bitirdiğin kartlardan ve tekrar sonuçlarından hesaplandı. Hiçbir yere gönderilmez.'
      : `Rapor için biraz daha kullan: ${r.events} / ${r.needed} işlem. Bitirdiğin her kart ve yaptığın her tekrar bir işlem sayılır. Örnek kartlar sayılmaz.`;
    $('#memory-insights').replaceChildren(...r.insights.map((line) => el('li', line)));
    $('#memory-spaces').hidden = !r.enough || !r.bySpace.length;
    $('#memory-actions').hidden = !r.enough;
    $('#memory-bars').replaceChildren(...r.bySpace.map((s) => {
      const li = tagSpace(el('li', '', 'bar-row'), s.space);
      const track = el('span', '', 'track');
      const fill = el('i');
      fill.style.setProperty('--w', `${s.rate === null ? 0 : s.rate}%`);
      track.append(fill);
      track.setAttribute('aria-hidden', 'true');
      li.append(el('span', s.space, 'label'), track,
        el('span', s.rate === null ? 'veri az' : `%${s.rate}`, 'value'));
      li.setAttribute('aria-label', s.rate === null
        ? `${s.space}: henüz yeterli tekrar yok`
        : `${s.space}: %${s.rate} hatırlama, ${s.reviews} tekrar`);
      return li;
    }));
  }

  $('#memory-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(PV.memoryReportMarkdown(memoryReport, Date.now()));
      $('#memory-status').textContent = 'Rapor kopyalandı (Markdown). İstediğin yere yapıştırabilirsin.';
    } catch {
      $('#memory-status').textContent = 'Kopyalanamadı. Tarayıcı panoya erişimi engelliyor olabilir.';
    }
  });

  function renderReport(now) {
    const r = PV.weeklyReport(cards, now);
    const tiles = [
      [String(r.finished), 'kart bitti'],
      [r.rate === null ? '–' : `%${r.rate}`, 'hatırlama'],
      [String(r.added), 'kart eklendi'],
      [String(r.dusty), 'Tozlu Raf'],
    ];
    $('#report-stats').replaceChildren(...tiles.map(([value, label]) => {
      const li = el('li');
      li.append(el('strong', value), el('span', label));
      return li;
    }));
    const notes = [];
    if (r.hasData) {
      const diff = r.finished - r.prevFinished;
      if (r.finished || r.prevFinished) notes.push(`Geçen haftaya göre ${diff > 0 ? '+' : ''}${diff} bitirilen kart.`);
      if (r.reviews) notes.push(`${r.reviews} tekrarın ${r.remembered} tanesini hatırladın.`);
      if (r.worstSpace) notes.push(`En çok unuttuğun alan: ${r.worstSpace} (${r.worstCount} kez).`);
      if (r.mastered) notes.push(`${r.mastered} kartta ustalaştın.`);
    }
    $('#report-note').textContent = r.hasData ? notes.join(' ') : 'Bu hafta henüz veri yok. Kart bitirdikçe ve tekrar yaptıkça burada görünür.';
  }

  // Önümüzdeki 7 gün: kartlar ekranındaki ve ana sayfadaki şerit aynı veriyi gösterir.
  function renderWeek(now) {
    const days = PV.weekStrip(cards, now);
    for (const target of ['#week', '#home-week']) {
      $(target).replaceChildren(...days.map((day, i) => {
        const li = el('li', '', i === 0 ? 'now' : '');
        const name = new Date(PV.dateKeyToMs(day.date)).toLocaleDateString('tr-TR', { weekday: 'short' });
        li.append(el('span', name), el('strong', day.date.slice(8)), el('small', day.count ? String(day.count) : '–'));
        li.setAttribute('aria-label', `${fmtDate(day.date)}: ${day.count} kart`);
        return li;
      }));
    }
    const r = PV.weeklyReport(cards, now);
    const parts = [];
    if (r.finished) parts.push(`${r.finished} kart bitirdin`);
    if (r.rate !== null) parts.push(`tekrarların %${r.rate}'ini hatırladın`);
    if (r.added) parts.push(`${r.added} kart ekledin`);
    $('#home-week-note').textContent = parts.length
      ? `Son 7 günde ${parts.join(', ')}.`
      : 'Son 7 günde henüz bir şey yok. Kart bitirdikçe ve tekrar yaptıkça burada görünür.';
  }

  // ALANLAR: kutuya basınca o alan filtrelenir, tekrar basınca filtre kalkar
  function renderSpaces(now) {
    if (activeSpace && !spaces.some((s) => s.name === activeSpace)) activeSpace = '';
    $('#spaces').replaceChildren(...spaces.map(({ name }) => {
      const count = cards.filter((c) => c.space === name && PV.isActive(c)).length;
      const tile = button('', () => { activeSpace = activeSpace === name ? '' : name; render(); }, 'space');
      tagSpace(tile, name);
      tile.setAttribute('aria-pressed', String(activeSpace === name));
      tile.append(el('strong', name), el('span', `${count} kart`));
      return tile;
    }));
  }

  function fill(listSelector, sectionSelector, items, now) {
    $(listSelector).replaceChildren(...items.map((c) => nodeFor(c, now)));
    $(sectionSelector).hidden = items.length === 0;
  }

  function render() {
    const now = Date.now();
    if (PV.archiveStale(cards, now)) save();

    const limit = Number($('#time-filter').value) || Infinity;
    const energy = $('#energy-filter').value;
    const query = $('#search').value.trim();
    const g = PV.groups(cards, { space: activeSpace, minutes: limit, energy, now });

    $('#sample-banner').hidden = !cards.some((c) => c.sample);
    renderSummary(now);
    renderWeek(now);
    renderSpaces(now);
    renderSpaceManager();
    renderHome(now, g);
    renderReport(now);
    renderMemory(now);
    for (const id of selected) if (!cards.some((c) => c.id === id)) selected.delete(id);
    $('#cards-view').classList.toggle('searching', Boolean(query));
    $('#cards-view').classList.toggle('selecting', selecting);
    updateBulkBar();

    if (query) {
      const found = PV.search(cards, query, now);
      $('#list-title').textContent = `Arama sonuçları (${found.length})`;
      $('#card-list').replaceChildren(...found.map((c) => nodeFor(c, now)));
      $('#empty').textContent = found.length ? '' : 'Aramana uyan kart yok.';
    } else {
      $('#list-title').textContent = 'Sıradakiler';
      $('#card-list').replaceChildren(...g.list.map((c) => nodeFor(c, now)));
      const hasAnything = cards.length > 0;
      $('#empty').textContent = g.list.length ? ''
        : !hasAnything ? 'Şimdilik raflar boş. Aklına takılanları + ile buraya bırakabilirsin.'
        : g.dusty.length && !activeSpace && !limit && !energy ? 'Sıradaki kart yok. Tozlu Raf’taki kartlara göz at.'
        : 'Bu filtreye uyan kart yok.';
    }

    $('#empty-art').hidden = cards.length > 0;

    fill('#capsules', '#capsule-section', g.capsules, now);
    fill('#dusty', '#dusty-section', g.dusty, now);
    fill('#archive', '#archive-section', g.archived, now);
    $('#archive-count').textContent = `(${g.archived.length})`;

    const done = PV.doneList(cards);
    $('#timeline').replaceChildren(...done.map(doneNode));
    $('#timeline-empty').hidden = done.length > 0;
  }

  /* ---------- Ana sayfa ---------- */

  // BUGÜNÜN KEŞFİ: unutulmaya yüz tutmuş bir kart; seçim günün tarihine bağlı, yenilemeyle değişmez.
  // NEREDE KALMIŞTIM?: notu olan kartlar; dokununca düzenleme formu "Sıradaki adım" alanında açılır
  function renderResume(now) {
    const items = PV.resumeList(cards, now);
    const anyOpen = cards.some((c) => PV.isOpen(c) && !PV.isLocked(c, now));
    $('#resume').hidden = !items.length && !anyOpen;
    $('#resume-hint').hidden = items.length > 0;
    $('#resume-list').replaceChildren(...items.map((card) => {
      const li = tagSpace(el('li', '', 'resume-item'), card.space);
      li.append(el('h3', card.title));
      const progress = progressNode(card);
      if (progress) li.append(progress);
      li.append(el('p', `${card.space} · ${ageText(card, now)}`, 'meta'));
      li.append(actionRow(button('Durumu güncelle', () => {
        showView('cards');
        showForm(true, card);
        form.elements.nextStep.focus();
      }, 'primary small')));
      return li;
    }));
  }

  function renderDiscover(now) {
    const pick = PV.discover(cards, now, discoverSkip);
    $('#discover').hidden = !pick;
    if (!pick) return;
    const { card, kind } = pick;
    $('#discover-lead').textContent = {
      dusty: 'Bir ara bunun için vakit ayıracaktın. Şimdi göz atmanın tam zamanı.',
      archived: 'Arşive kaldırmıştık. Hâlâ işine yarıyorsa geri alabilirsin.',
      done: 'Bunu daha önce bitirmiştin. Hâlâ aklında mı?',
    }[kind];

    const body = $('#discover-card');
    const actions = $('#discover-actions');
    body.replaceChildren(el('p', card.title, 'discover-title'));
    if (kind === 'done') {
      body.append(el('blockquote', card.outcome, 'quote'));
      body.append(el('p', `${PV.dayDiff(card.doneAt, now)} gün önce bitirdin.`, 'meta'));
      actions.replaceChildren(button('Bitirdiklerime git', () => showView('timeline')), moreButton(pick.total));
      return;
    }
    body.append(el('p', `Neden: ${card.reason}`), el('span', ageText(card, now), 'chip'));
    actions.replaceChildren(kind === 'archived'
      ? button('Geri al', () => { PV.restore(card); update(); }, 'primary')
      : button('Tozunu al', () => { PV.touch(card); update(); }, 'primary'), moreButton(pick.total));
  }

  // Tek aday varsa gösterilecek başka kart yoktur
  function moreButton(total) {
    const b = button('Başka birini göster', () => { discoverSkip += 1; render(); }, 'ghost');
    b.hidden = total < 2;
    return b;
  }

  function renderHome(now, g) {
    const s = PV.summary(cards, now);
    $('#home-date').textContent = new Date(now).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
    const exam = PV.nextExam(cards, now);
    const examLine = exam ? ` ${exam.days === 0 ? 'Sınav bugün' : `Sınava ${exam.days} gün kaldı`}, ${exam.count} kart bağlı.` : '';
    $('#home-lead').textContent = (s.due
      ? `Bugün ${s.due} kart seni bekliyor${s.reviewsDue ? `, ${s.reviewsDue} tanesi tekrar` : ''}.`
      : cards.length ? 'Bugün seni bekleyen kart yok.' : 'Aklına takılanları buraya bırakabilirsin.') + examLine;

    const figures = [
      [cards.filter(PV.isActive).length, 'Rafındaki kartlar'],
      [s.due, 'Bugün'],
      [PV.doneList(cards).length, 'Tamamlanan'],
    ];
    $('#home-figures').replaceChildren(...figures.map(([value, label]) => {
      const li = el('li');
      li.append(el('strong', String(value)), el('span', label));
      return li;
    }));

    $('#home-spaces').replaceChildren(...spaces.map(({ name }) => {
      const count = cards.filter((c) => c.space === name && PV.isActive(c)).length;
      const row = button('', () => { activeSpace = name; showView('cards'); render(); }, 'space-row');
      tagSpace(row, name);
      row.append(el('span', name, 'name'), el('span', `${count} kart`, 'count'));
      return row;
    }).map((row) => { const li = el('li'); li.append(row); return li; }));

    renderResume(now);
    renderDiscover(now);

    const next = g.list.slice(0, 3);
    $('#home-list').replaceChildren(...next.map((c) => nodeFor(c, now)));
    $('#home-all').hidden = g.list.length <= next.length;
    const empty = $('#home-empty');
    if (next.length) {
      empty.replaceChildren();
    } else if (!cards.length) {
      empty.replaceChildren(el('p', 'Şimdilik raflar boş.'), actionRow(button('İlk kartını ekle', () => { showView('cards'); showForm(true); }, 'primary')));
    } else {
      empty.replaceChildren(el('p', 'Şu an sıra bekleyen kart yok.'));
    }
  }

  // Daha önce kullandığın etiketler tek tıkla eklenir
  function renderTagSuggest() {
    const known = PV.allTags(cards).slice(0, 8);
    const box = $('#tag-suggest');
    box.hidden = known.length === 0;
    box.replaceChildren(...known.map(({ tag }) => button(`#${tag}`, () => {
      form.elements.tags.value = PV.mergeTags(PV.parseTags(form.elements.tags.value), [tag]).join(', ');
    }, 'tag')));
  }

  // Aynı form hem yeni kart hem düzenleme için kullanılır. Düzenlemeden çıkınca form temizlenir.
  function showForm(visible, card = null) {
    if (visible && (card || editing)) setFormMode(card);
    if (!visible && editing) setFormMode(null);
    form.hidden = !visible;
    if (visible) renderTagSuggest();
    $('main').classList.toggle('adding', visible);
    if (visible) form.elements.title.focus();
  }

  function setFormMode(card) {
    const wasEditing = editing !== null;
    editing = card;
    if (wasEditing || card) form.reset();
    $('#suggest').hidden = true;
    formError('');
    $('#form-title').textContent = card ? 'Kartı düzenle' : 'Yeni kart';
    $('#form-hint').textContent = card ? 'Değiştirdiğin alanlar kaydedilince kart güncellenir.' : 'Kaybolmasın, buraya bırakalım.';
    $('#form-submit').textContent = card ? 'Değişiklikleri kaydet' : 'Kartı ekle';
    const hasFile = Boolean(card && card.fileName);
    $('#remove-file').hidden = !hasFile;
    $('#current-file').textContent = hasFile ? card.fileName : '';
    if (card) {
      const f = form.elements;
      f.title.value = card.title;
      f.reason.value = card.reason;
      f.body.value = card.body;
      f.lastState.value = card.lastState;
      f.nextStep.value = card.nextStep;
      f.space.value = card.space;
      f.minutes.value = card.minutes;
      f.energy.value = card.energy;
      f.tags.value = card.tags.join(', ');
      // Düzenlerken tarihlere "bugünden sonra" sınırı konmaz: geçmişte kalmış dönüş günü ve açılmış kapsül tarihi korunur.
      for (const name of ['due', 'unlockAt', 'examAt']) { f[name].min = ''; f[name].value = card[name]; }
    } else if (wasEditing) {
      setDefaultDates();
    }
  }

  function showView(name) {
    view = name;
    if (name !== 'cards' && selecting) { stopSelecting(); render(); }
    if (name === 'home') render();
    showForm(false);
    $('#home-view').hidden = view !== 'home';
    $('#cards-view').hidden = view !== 'cards';
    $('#timeline-view').hidden = view !== 'timeline';
    $('#more-view').hidden = view !== 'more';
    document.querySelectorAll('[data-view]').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    window.scrollTo({ top: 0 });
  }

  /* ---------- Yeni kart formu ---------- */

  function formError(message) {
    $('#form-error').textContent = message;
    $('#form-error').hidden = !message;
  }

  function setDefaultDates() {
    form.elements.due.min = PV.today();
    form.elements.due.value = PV.today(Date.now(), 3);
    form.elements.unlockAt.min = PV.today(Date.now(), 1);
    form.elements.examAt.min = PV.today();
  }

  // Otomatik öneri: kullanıcı yazarken süre ve alan önerilir, kullanıcı "Uygula" derse değişir.
  function updateSuggestion() {
    const box = $('#suggest');
    const s = PV.suggest({
      title: form.elements.title.value,
      reason: form.elements.reason.value,
      body: form.elements.body.value,
    }, spaces);
    const minutesDiffers = s.minutes !== null && s.minutes !== Number(form.elements.minutes.value);
    const spaceDiffers = s.space !== null && s.space !== form.elements.space.value;
    if (!minutesDiffers && !spaceDiffers) { box.hidden = true; return; }

    const parts = [];
    if (s.kind) parts.push(`${s.kind.label} gibi görünüyor`);
    if (minutesDiffers) parts.push(`yaklaşık ${s.minutes} dk`);
    if (spaceDiffers) parts.push(`alan: ${s.space}`);
    box.replaceChildren(
      el('span', `Öneri: ${parts.join(' · ')}`),
      button('Uygula', () => {
        if (minutesDiffers) form.elements.minutes.value = s.minutes;
        if (spaceDiffers) form.elements.space.value = s.space;
        box.hidden = true;
      }),
    );
    box.hidden = false;
  }

  form.addEventListener('input', (event) => {
    if (['title', 'reason', 'body', 'minutes', 'space'].includes(event.target.name)) updateSuggestion();
  });

  // Düzenlemeyi kaydeder: belge yenilenebilir ya da kaldırılabilir, kartın geri kalan geçmişi korunur.
  async function saveEdit(data, file) {
    const card = editing;
    let fileName = card.fileName;
    if (file) {
      try {
        await saveFile(card.id, file);
      } catch {
        return formError('Belge kaydedilemedi. Tarayıcın izin vermiyor olabilir; belgesiz kaydetmeyi dene.');
      }
      fileName = file.name;
    } else if (data.removeFile && card.fileName) {
      deleteFile(card.id).catch(() => {});
      fileName = '';
    }
    if (!PV.editCard(card, { ...data, fileName })) return formError('Başlık ve sebep boş olamaz.');
    showForm(false);
    update();
    toast(PV.isLocked(card) ? `Kapsül ${fmtDate(card.unlockAt)} tarihine kadar kilitli.` : 'Değişiklikler kaydedildi.');
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const title = data.title.trim();
    const reason = data.reason.trim();
    const file = data.file && data.file.size ? data.file : null;
    const problem = PV.checkCardFields(data, Date.now(), editing);
    if (problem) return formError(problem);
    if (file && file.size > MAX_FILE) return formError('Belge 5 MB sınırını aşıyor. Daha küçük bir dosya seç.');
    const examAt = data.examAt || '';
    formError('');
    if (editing) return saveEdit(data, file);

    const id = PV.newId();
    if (file) {
      try {
        await saveFile(id, file);
      } catch {
        return formError('Belge kaydedilemedi. Tarayıcın izin vermiyor olabilir; belgesiz eklemeyi dene.');
      }
    }
    const unlockAt = data.unlockAt || '';
    const now = Date.now();
    const card = PV.normalizeCard({
      id, title, reason,
      body: data.body.trim(),
      lastState: data.lastState,
      nextStep: data.nextStep,
      space: spaces.some((s) => s.name === data.space) ? data.space : spaces[0].name,
      minutes: Number(data.minutes),
      energy: data.energy,
      // Kapsül açılmadan dönüş günü gelmesin; dönüş günü de sınavdan sonraya kalmasın
      due: PV.clampDue(data.due, unlockAt, examAt),
      unlockAt,
      examAt,
      tags: PV.parseTags(data.tags),
      fileName: file ? file.name : '',
      createdAt: now,
      touchedAt: now,
      snoozes: 0,
    }, now);
    cards.push(card);
    form.reset();
    $('#suggest').hidden = true;
    setDefaultDates();
    activeSpace = '';
    $('#time-filter').value = '';
    $('#energy-filter').value = '';
    $('#search').value = '';
    showView('cards');
    update();
    toast(unlockAt ? `Kapsül ${fmtDate(unlockAt)} tarihine kadar kilitli.` : 'Tamamdır, artık burada.');
  });

  /* ---------- Yedek ---------- */

  const blobToBase64 = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

  function base64ToBlob(data, type) {
    const bytes = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0));
    return new Blob([bytes], { type });
  }

  function setBackupStatus(message) { $('#backup-status').textContent = message; }

  async function exportData() {
    setBackupStatus('Hazırlanıyor…');
    const mine = cards.filter((c) => !c.sample);
    const files = {};
    let missing = 0;
    for (const card of mine) {
      if (!card.fileName) continue;
      try {
        const blob = await getFile(card.id);
        if (blob) files[card.id] = { name: card.fileName, type: blob.type, data: await blobToBase64(blob) };
        else missing += 1;
      } catch { missing += 1; }
    }
    const json = JSON.stringify({
      app: 'pocketvault', version: PV.SCHEMA_VERSION, exportedAt: new Date().toISOString(), cards: mine, spaces, files,
    });
    downloadBlob(new Blob([json], { type: 'application/json' }), `saklica-yedek-${PV.today()}.json`);
    setBackupStatus(`${mine.length} kart yedeklendi${missing ? `, ${missing} belge bulunamadı` : ''}.`);
  }

  async function importData(file) {
    if (file.size > MAX_IMPORT) return setBackupStatus('Dosya çok büyük, yüklenmedi.');
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      return setBackupStatus('Bu dosya okunamadı. Saklıca yedeği (.json) seç.');
    }
    const result = PV.migrate(data);
    if (!result.valid || (data && data.app !== undefined && data.app !== 'pocketvault')) {
      return setBackupStatus('Bu bir Saklıca yedeği gibi görünmüyor.');
    }
    if (result.cards.length > 5000) return setBackupStatus('Yedekte çok fazla kart var (en fazla 5000).');
    const answer = await ask({
      title: 'Yedek yüklensin mi?',
      text: `${result.cards.length} kart içe aktarılacak${result.dropped ? ` (${result.dropped} bozuk kayıt atlanır)` : ''}. Aynı kimlikli kartların üzerine yazılır, diğer kartların kalır.`,
      confirm: 'Yükle',
    });
    if (!answer) return setBackupStatus('');

    let skipped = 0;
    for (const card of result.cards) {
      const stored = data.files && data.files[card.id];
      if (!card.fileName) continue;
      try {
        if (!stored || typeof stored.data !== 'string') throw new Error('belge yok');
        const blob = base64ToBlob(stored.data, typeof stored.type === 'string' ? stored.type : '');
        if (blob.size > MAX_FILE) throw new Error('büyük');
        await saveFile(card.id, blob);
      } catch { skipped += 1; }
    }
    cards = PV.mergeCards(cards, result.cards);
    // Eski yedekte alan listesi yoktur: yalnızca kartların ihtiyacı olan alanlar eklenir, silinmiş alanlar geri gelmez
    if (data && !Array.isArray(data) && Array.isArray(data.spaces)) PV.mergeSpaces(spaces, result.spaces);
    PV.reconcileSpaces(spaces, cards);
    syncSpaceOptions();
    update();
    setBackupStatus(`${result.cards.length} kart yüklendi${skipped ? `, ${skipped} belge yüklenemedi` : ''}.`);
  }

  $('#export-button').addEventListener('click', exportData);
  $('#import-button').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (file) importData(file);
  });

  $('#clear-samples').addEventListener('click', () => {
    cards = cards.filter((c) => !c.sample);
    update();
    toast('Örnek kartlar kaldırıldı.');
  });

  /* ---------- Anonim mesaj ---------- */

  // Yalnızca yazılan metin Web3Forms'a gönderilir
  $('#message-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const messageForm = event.target;
    const status = $('#message-status');
    const send = messageForm.querySelector('button');
    const message = messageForm.elements.message.value.trim();

    if (message.length < 3) {
      status.textContent = 'Mesaj en az 3 karakter olmalı.';
      return;
    }
    send.disabled = true;
    status.textContent = 'Gönderiliyor…';
    try {
      const response = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          access_key: WEB3FORMS_KEY,
          subject: 'Saklıca: anonim mesaj',
          message,
          botcheck: messageForm.elements.botcheck.checked,
        }),
      });
      const result = await response.json();
      if (!result.success) throw new Error(result.message);
      messageForm.reset();
      status.textContent = 'Mesajın gönderildi.';
    } catch {
      status.textContent = 'Gönderilemedi. İnternetini kontrol edip tekrar dene.';
    }
    send.disabled = false;
  });

  /* ---------- Alanlar ---------- */

  const COLOR_NAMES = {
    green: 'Yeşil', blue: 'Mavi', terracotta: 'Kiremit', ochre: 'Hardal', purple: 'Mor', teal: 'Turkuaz', rose: 'Gül', slate: 'Gri',
  };
  const ICON_NAMES = {
    book: 'Kitap', code: 'Kod', user: 'Kişi', bulb: 'Ampul', shield: 'Kalkan', briefcase: 'Çanta', heart: 'Kalp',
    star: 'Yıldız', home: 'Ev', music: 'Müzik', camera: 'Kamera', plane: 'Uçak', dumbbell: 'Dambıl', wallet: 'Cüzdan',
  };

  // Karta ve toplu işlem listesine alanları yazar; seçili değer korunur.
  function syncSpaceOptions() {
    const fill = (select, first) => {
      const current = select.value;
      const options = spaces.map((s) => { const o = el('option', s.name); o.value = s.name; return o; });
      select.replaceChildren(...(first ? [first] : []), ...options);
      select.value = spaces.some((s) => s.name === current) ? current : (first ? '' : spaces[0].name);
    };
    fill(form.elements.space);
    const placeholder = el('option', 'Alanı değiştir…');
    placeholder.value = '';
    fill($('#bulk-space'), placeholder);
  }

  function renderSpaceManager() {
    $('#space-manager').replaceChildren(...spaces.map((space, index) => {
      const count = cards.filter((c) => c.space === space.name && PV.isActive(c)).length;
      const li = tagSpace(el('li', '', 'space-item'), space.name);
      const chip = el('span', '', 'icon-chip');
      chip.setAttribute('aria-hidden', 'true');
      const info = el('div', '', 'info');
      info.append(el('strong', space.name), el('span', `${count} kart`));
      const ops = el('div', '', 'ops');
      const up = button('↑', () => moveSpaceBy(space.name, -1), 'ghost');
      up.setAttribute('aria-label', `${space.name} alanını yukarı taşı`);
      up.disabled = index === 0;
      const down = button('↓', () => moveSpaceBy(space.name, 1), 'ghost');
      down.setAttribute('aria-label', `${space.name} alanını aşağı taşı`);
      down.disabled = index === spaces.length - 1;
      const edit = button('Düzenle', () => editSpace(space), 'ghost');
      edit.setAttribute('aria-label', `${space.name} alanını düzenle`);
      ops.append(up, down, edit);
      li.append(chip, info, ops);
      return li;
    }));
    const full = spaces.length >= PV.MAX_SPACES;
    $('#add-space').disabled = full;
    $('#space-limit').textContent = full ? `En fazla ${PV.MAX_SPACES} alan olabilir.` : `${spaces.length} / ${PV.MAX_SPACES} alan`;
  }

  function moveSpaceBy(name, delta) {
    if (PV.moveSpace(spaces, name, delta)) update();
  }

  function pickerGroup(legend, group, values, labels, current) {
    const fieldset = el('fieldset', '', 'picker');
    fieldset.append(el('legend', legend));
    const box = el('div', '', 'options');
    for (const value of values) {
      const label = el('label', '', `swatch ${group}`);
      label.title = labels[value];
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = group;
      input.value = value;
      input.checked = value === current;
      input.setAttribute('aria-label', labels[value]);
      const face = el('span');
      face.dataset[group] = value;
      label.append(input, face);
      box.append(label);
    }
    fieldset.append(box);
    return fieldset;
  }

  // Ad, renk ve simge penceresi. Sonuç: { action: 'save', name, color, icon } | { action: 'delete' } | null
  function spaceDialog(existing) {
    return new Promise((resolve) => {
      const start = existing || {
        name: '',
        color: PV.SPACE_COLORS.find((c) => !spaces.some((s) => s.color === c)) || PV.SPACE_COLORS[0],
        icon: 'star',
      };
      const f = el('form');
      f.method = 'dialog';
      const heading = el('h2', existing ? 'Alanı düzenle' : 'Yeni alan');
      heading.id = 'dialog-title';

      const preview = el('div', '', 'preview');
      const previewName = el('span', '', 'preview-name');
      preview.append(el('span', '', 'icon-chip'), previewName);
      preview.setAttribute('aria-hidden', 'true');

      const nameLabel = el('label', 'Alanın adı');
      const name = document.createElement('input');
      name.name = 'name';
      name.maxLength = PV.MAX_SPACE_NAME;
      name.value = start.name;
      name.autocomplete = 'off';
      nameLabel.append(name);

      const error = el('p', '', 'error');
      error.hidden = true;
      error.setAttribute('role', 'alert');

      const colors = pickerGroup('Renk', 'color', PV.SPACE_COLORS, COLOR_NAMES, start.color);
      const icons = pickerGroup('Simge', 'icon', PV.SPACE_ICONS, ICON_NAMES, start.icon);

      const paint = () => {
        preview.dataset.color = f.elements.color.value;
        preview.dataset.icon = f.elements.icon.value;
        previewName.textContent = name.value.trim() || 'Alan adı';
      };

      const ok = el('button', 'Kaydet', 'primary');
      ok.value = 'ok';
      const buttons = [button('Vazgeç', () => dialog.close('cancel')), ok];
      if (existing && spaces.length > 1) {
        const remove = button('Sil', () => dialog.close('delete'), 'danger');
        buttons.unshift(remove);
      }
      const row = actionRow(...buttons);
      f.append(heading, preview, nameLabel, colors, icons, error, row);
      paint();

      f.addEventListener('input', () => { error.hidden = true; paint(); });
      f.addEventListener('submit', (event) => {
        const problem = PV.checkSpaceFields(spaces, { name: name.value }, existing ? existing.name : null);
        if (problem) {
          event.preventDefault();
          error.textContent = problem;
          error.hidden = false;
          name.focus();
        }
      });

      dialog.returnValue = '';
      dialog.replaceChildren(f);
      dialog.addEventListener('close', () => {
        if (dialog.returnValue === 'ok') {
          resolve({ action: 'save', name: name.value, color: f.elements.color.value, icon: f.elements.icon.value });
        } else {
          resolve(dialog.returnValue === 'delete' ? { action: 'delete' } : null);
        }
      }, { once: true });
      dialog.showModal();
      name.focus();
    });
  }

  // Silerken kartlar kaybolmaz: başka bir alana taşınır.
  function moveCardsDialog(space, count) {
    return new Promise((resolve) => {
      const f = el('form');
      f.method = 'dialog';
      const heading = el('h2', `"${space.name}" silinsin mi?`);
      heading.id = 'dialog-title';
      const label = el('label', `Bu alandaki ${count} kart silinmez. Nereye taşınsın?`);
      const select = document.createElement('select');
      select.name = 'moveTo';
      for (const s of spaces.filter((item) => item.name !== space.name)) {
        const option = el('option', s.name);
        option.value = s.name;
        select.append(option);
      }
      label.append(select);
      const ok = el('button', 'Alanı sil', 'danger');
      ok.value = 'ok';
      f.append(heading, label, actionRow(button('Vazgeç', () => dialog.close('cancel')), ok));
      dialog.returnValue = '';
      dialog.replaceChildren(f);
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok' ? select.value : null), { once: true });
      dialog.showModal();
      select.focus();
    });
  }

  async function deleteSpace(space) {
    const count = cards.filter((c) => c.space === space.name).length;
    let moveTo = '';
    if (count) {
      moveTo = await moveCardsDialog(space, count);
      if (moveTo === null) return;
    } else if (!(await ask({ title: `"${space.name}" silinsin mi?`, text: 'Bu alanda kart yok.', confirm: 'Alanı sil', danger: true }))) {
      return;
    }
    const result = PV.removeSpace(spaces, cards, space.name, moveTo);
    if (!result.ok) return toast(result.error);
    if (activeSpace === space.name) activeSpace = '';
    syncSpaceOptions();
    update();
    toast(result.moved ? `Alan silindi, ${result.moved} kart "${moveTo}" alanına taşındı.` : 'Alan silindi.');
  }

  async function editSpace(space) {
    const answer = await spaceDialog(space);
    if (!answer) return;
    if (answer.action === 'delete') return deleteSpace(space);
    const oldName = space.name;
    const result = PV.updateSpace(spaces, cards, oldName, answer);
    if (!result.ok) return toast(result.error);
    if (activeSpace === oldName) activeSpace = space.name;
    syncSpaceOptions();
    update();
    toast(result.moved ? `"${oldName}" alanı "${space.name}" oldu, ${result.moved} kart güncellendi.` : 'Alan kaydedildi.');
  }

  async function addNewSpace() {
    const answer = await spaceDialog(null);
    if (!answer || answer.action !== 'save') return;
    const result = PV.addSpace(spaces, answer);
    if (!result.ok) return toast(result.error);
    syncSpaceOptions();
    update();
    toast(`"${result.space.name}" alanı eklendi.`);
  }

  $('#add-space').addEventListener('click', addNewSpace);
  $('#home-report').addEventListener('click', () => showView('timeline'));
  $('#edit-spaces').addEventListener('click', () => { showView('more'); $('#spaces-panel').scrollIntoView(); });

  /* ---------- Toplu işlem ---------- */

  $('#select-toggle').addEventListener('click', () => {
    if (selecting) stopSelecting();
    else {
      selecting = true;
      $('#select-toggle').setAttribute('aria-pressed', 'true');
      $('#select-toggle').textContent = 'Bitti';
    }
    render();
  });

  $('#bulk-done').addEventListener('click', () => { stopSelecting(); render(); });

  $('#bulk-all').addEventListener('click', () => {
    document.querySelectorAll('#cards-view li.selectable').forEach((li) => selected.add(li.dataset.id));
    render();
  });

  $('#bulk-space').addEventListener('change', (event) => {
    const space = event.target.value;
    event.target.value = '';
    if (!space) return;
    if (!selected.size) return toast('Önce en az bir kart seç.');
    const count = PV.bulkSetSpace(cards, [...selected], space, spaces);
    update();
    toast(`${count} kartın alanı "${space}" oldu.`);
  });

  $('#bulk-tag').addEventListener('click', async () => {
    if (!selected.size) return toast('Önce en az bir kart seç.');
    const answer = await ask({
      title: `${selected.size} karta etiket ekle`,
      text: 'Boşluk ya da virgülle ayır. Bir kartta en fazla 5 etiket olur.',
      input: { label: 'Etiketler', max: 120, required: 'En az bir etiket yaz.' },
      confirm: 'Ekle',
    });
    if (!answer) return;
    const count = PV.bulkAddTags(cards, [...selected], answer.text);
    if (!count) return toast('Geçerli bir etiket bulunamadı.');
    update();
    toast(`${count} karta etiket eklendi.`);
  });

  $('#bulk-delete').addEventListener('click', async () => {
    if (!selected.size) return toast('Önce en az bir kart seç.');
    const answer = await ask({
      title: `${selected.size} kart silinsin mi?`,
      text: 'Seçili kartlar ve eklediğin belgeler kalıcı olarak silinir.',
      confirm: 'Sil',
      danger: true,
    });
    if (!answer) return;
    const { cards: left, removed } = PV.removeByIds(cards, [...selected]);
    cards = left;
    removed.filter((c) => c.fileName).forEach((c) => deleteFile(c.id).catch(() => {}));
    selected.clear();
    update();
    toast(`${removed.length} kart silindi.`);
  });

  /* ---------- Takvim ve hızlı ekleme ---------- */

  $('#ics-button').addEventListener('click', () => {
    const { text, count } = PV.buildIcs(cards.filter((c) => !c.sample), Date.now(), { hideTitles: $('#ics-hide').checked });
    if (!count) { $('#ics-status').textContent = 'Takvime eklenecek kart yok.'; return; }
    downloadBlob(new Blob([text], { type: 'text/calendar;charset=utf-8' }), 'saklica-takvim.ics');
    $('#ics-status').textContent = `${count} etkinlik hazırlandı. İndirilen dosyayı takvim uygulamanda aç.`;
  });

  // Yer imi: yalnızca bir web adresinden açılınca çalışır (file:// adresine başka sayfadan gidilemez)
  function setupBookmarklet() {
    if (location.protocol === 'file:') {
      $('#bookmarklet-tools').hidden = true;
      $('#bookmarklet-note').textContent = 'Yer imi, uygulamayı bir web adresinden (örneğin GitHub Pages) açınca çalışır. Şu an dosyadan açtığın için kapalı.';
      return;
    }
    const code = PV.bookmarklet(location.origin + location.pathname);
    const link = $('#bookmarklet');
    link.href = code;
    // Bu sayfadayken tıklamak işe yaramaz (CSP engeller); yer imleri çubuğuna sürüklenmeli
    link.addEventListener('click', (event) => { event.preventDefault(); toast('Bu düğmeye tıklama: yer imleri çubuğuna sürükle.'); });
    $('#copy-bookmarklet').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code);
        toast('Kod kopyalandı. Yeni bir yer imi oluşturup adres olarak yapıştır.');
      } catch {
        toast('Kopyalanamadı. Düğmeyi yer imleri çubuğuna sürüklemeyi dene.');
      }
    });
  }

  // Yer imiyle gelen link ve başlık forma hazır dolar; neden alanını kullanıcı yazar.
  function openShared() {
    const share = PV.parseShare(location.search);
    if (!share) return;
    history.replaceState(null, '', location.pathname);
    showView('cards');
    showForm(true);
    form.elements.title.value = share.title;
    form.elements.body.value = share.body;
    updateSuggestion();
    form.elements.reason.focus();
    toast('Sayfa hazır. Nedenini yaz ve kaydet.');
  }

  /* ---------- Bağlantılar ---------- */

  document.querySelectorAll('[data-view]').forEach((b) =>
    b.addEventListener('click', () => showView(b.dataset.view)));
  $('#add-button').addEventListener('click', () => { showView('cards'); showForm(true); });
  $('#cancel').addEventListener('click', () => showForm(false));
  $('#empty-add').addEventListener('click', () => showForm(true));
  $('#home-all').addEventListener('click', () => showView('cards'));

  // Klavye kısayolları: / arama, N yeni kart. Yazı yazarken ya da pencere açıkken çalışmaz.
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (dialog.open || event.target.closest('input, textarea, select, [contenteditable]')) return;
    if (event.key === '/') {
      event.preventDefault();
      showView('cards');
      $('#search').focus();
    } else if (event.key === 'n' || event.key === 'N') {
      event.preventDefault();
      showView('cards');
      showForm(true);
    }
  });
  $('#search').addEventListener('input', render);
  $('#time-filter').addEventListener('change', render);
  $('#energy-filter').addEventListener('change', render);
  // Uygulama arka plandayken gün değişmiş olabilir
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

  setDefaultDates();
  syncSpaceOptions();
  render();
  setupBookmarklet();
  openShared();

  // Çevrimdışı çalışma: yalnızca https ya da localhost'ta (file:// 'da service worker yoktur)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
