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
  let formLinks = [];   // formda seçili bağlı kartların kimlikleri
  let linkOpen = false;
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
  function ask({ title, text = '', input = null, checkbox = null, checkbox2 = null, confirm = 'Tamam', cancel = 'Vazgeç', danger = false }) {
    return new Promise((resolve) => {
      const f = el('form');
      f.method = 'dialog';
      const heading = el('h2', title);
      heading.id = 'dialog-title';
      f.append(heading);
      if (text) f.append(el('p', text));

      let field = null;
      let box = null;
      let box2 = null;
      const error = el('p', '', 'error');
      error.hidden = true;
      if (input) {
        const label = el('label', input.label);
        field = document.createElement(input.multiline ? 'textarea' : 'input');
        field.maxLength = input.max || 200;
        field.value = input.value || '';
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
      if (checkbox2) {
        const label = el('label', '', 'check');
        box2 = document.createElement('input');
        box2.type = 'checkbox';
        box2.checked = Boolean(checkbox2.checked);
        label.append(box2, el('span', checkbox2.label));
        f.append(label);
        if (checkbox2.hint) f.append(el('small', checkbox2.hint, 'meta'));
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
          ? { text: field ? field.value.trim() : '', checked: box ? box.checked : false, checked2: box2 ? box2.checked : false }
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
    PV.unlinkCards(cards, [card.id]);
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
    li.dataset.id = card.id;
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
    // Her parça bölünmez; satır yalnızca parçalar arasında kırılır, "·" önceki parçada kalır
    parts.forEach((part, i) => {
      if (i) li.append(' ');
      li.append(el('span', i < parts.length - 1 ? `${part} ·` : part, 'part'));
    });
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
    return el('p', isDue ? 'Dönüş günü geldi' : `Dönüş: ${fmtDate(card.due)}`, isDue ? 'due' : 'meta');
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
    const related = relatedNode(card);
    if (related) li.append(related);
    const badges = badgesNode(card, now);
    if (badges) li.append(badges);
    li.append(metaLine(card, now), dueNode(card, now));
    if (card.fileName) li.append(el('p', `Belge: ${card.fileName}`, 'meta'));

    const actions = el('div', '', 'actions');
    if (card.archived) {
      actions.append(button('Geri al', () => { PV.restore(card); update(); }, 'primary'));
    } else if (PV.isDusty(card, now)) {
      actions.append(button('İncele', () => { PV.touch(card); update(); }, 'primary'));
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
    li.dataset.id = card.id;
    const days = PV.dayDiff(now, PV.dateKeyToMs(card.unlockAt));
    li.append(el('h2', card.title));
    li.append(el('p', `Kilitli · ${fmtDate(card.unlockAt)} tarihinde açılır (${days === 1 ? 'yarın' : `${days} gün sonra`})`, 'lock'));
    const bars = el('div', '', 'skeleton');
    bars.setAttribute('aria-hidden', 'true');
    bars.append(el('span'), el('span'), el('span'));
    li.append(bars, el('p', `${card.space} · ${card.minutes} dk`, 'meta'));
    li.append(actionRow(button('Başlığı düzenle', () => renameCapsule(card), 'ghost'), button('Sil', () => removeCard(card), 'ghost')));
    return li;
  }

  // TEKRAR KARTI: önce kullanıcı kendi hatırlamaya çalışır, sonra cevabı görür (aktif hatırlama).
  function reviewNode(card, now) {
    const li = baseNode(card, now);
    li.classList.add('review');
    const due = card.due <= PV.today(now);
    li.append(el('p', `Tekrar ${card.step + 1}/${INTERVALS.length}`, 'kicker'), el('h2', card.title));
    li.append(el('p', `Neden: ${card.reason}`));
    const related = relatedNode(card);
    if (related) li.append(related);

    const badges = badgesNode(card, now);
    if (badges) li.append(badges);
    const actions = el('div', '', 'actions');
    if (!due) {
      li.append(el('p', `Sonraki tekrar: ${fmtDate(card.due)}`, 'meta'));
    } else {
      const recall = el('div', '', 'recall');
      recall.append(el('p', 'Önce hatırlamaya çalış.', 'prompt'));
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
    actions.append(button('Düzenle', () => editFinishedCard(card), 'ghost'), button('Sil', () => removeCard(card), 'ghost'));
    li.append(metaLine(card, now), actions);
    return li;
  }

  function doneNode(card) {
    const li = tagSpace(el('li', '', 'card done'), card.space);
    li.dataset.id = card.id;
    li.append(el('p', `${new Date(card.doneAt).toLocaleDateString('tr-TR')} · bitti`, 'kicker'));
    li.append(el('h2', card.title), el('p', card.outcome, 'body'));
    const related = relatedNode(card);
    if (related) li.append(related);
    const tagRow = badgesNode(card, Date.now());
    if (tagRow) li.append(tagRow);
    if (card.repeat) {
      li.append(el('p', card.mastered
        ? `Ustalaştın · ${INTERVALS.length}/${INTERVALS.length} tekrar`
        : `Tekrar ${card.step}/${INTERVALS.length} · sonraki: ${fmtDate(card.due)}`, 'meta'));
    }
    li.append(actionRow(button('Düzenle', () => editFinishedCard(card), 'ghost'), button('Sil', () => removeCard(card), 'ghost')));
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
      title: 'Sonuç',
      text: card.title,
      input: { label: 'Tek cümle yeter', multiline: true, max: 500, required: 'Kısa bir not yaz.' },
      checkbox: {
        label: 'Tekrar hatırlat (1, 3, 7 ve 14 gün sonra)',
        checked: Boolean(card.examAt) || ['book', 'shield'].includes((spaces.find((s) => s.name === card.space) || {}).icon),
        hint: 'Önce kendin hatırlarsın, sonra cevaba bakarsın.',
      },
      checkbox2: {
        label: 'Bu bir soru doğurdu: bağlı yeni bir kart aç',
        checked: false,
        hint: 'Yeni kart bu karta bağlı açılır.',
      },
      confirm: 'Bitir',
    });
    if (!answer) return;
    PV.finishCard(card, { outcome: answer.text, repeat: answer.checked });
    update();
    if (answer.checked2) return startFollowUp(card);
    toast(answer.checked ? `İlk tekrar: ${fmtDate(card.due)}.` : 'Kart bitti.');
  }

  // Zincirleme kart: yeni kart formu, bitirilen karta bağlı açılır
  function startFollowUp(parent) {
    showView('cards');
    showForm(true);
    formLinks = [parent.id];
    linkOpen = false;
    renderLinkField();
    form.elements.reason.value = `"${parent.title}" kartından doğdu`.slice(0, 160);
    form.elements.title.focus();
    toast('Kart bitti. Yeni kartın bağlı açıldı, başlığını yaz.');
  }

  /* ---------- Ekranlar ---------- */

  function renderSummary(now) {
    const s = PV.summary(cards, now);
    const title = s.due
      ? `${s.due} kart bekliyor${s.reviewsDue ? ` · ${s.reviewsDue} tekrar` : ''}`
      : 'Bekleyen kart yok';
    $('#summary-title').textContent = title;
    $('#summary-note').textContent = `Son 7 gün: ${s.doneRecently} kart bitti, ${s.waiting} kart bekliyor.`;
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
      : `Rapor için ${r.events} / ${r.needed} işlem gerekli. Biten kart ve tekrar sayılır, örnek kartlar sayılmaz.`;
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
    $('#report-note').textContent = r.hasData ? notes.join(' ') : 'Bu hafta veri yok.';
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
      : 'Son 7 günde kayıt yok.';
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

  // Kartlar ekranındaki sıralama: önerilen (varsayılan), dönüş tarihine ya da eklenme zamanına göre
  function sortedList(list) {
    const order = $('#sort-order').value;
    if (order === 'due') return [...list].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.createdAt - b.createdAt);
    if (order === 'new') return [...list].sort((a, b) => b.createdAt - a.createdAt);
    return list;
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
    renderMapNote();
    if (view === 'map') renderMap(now);
    for (const id of selected) if (!cards.some((c) => c.id === id)) selected.delete(id);
    $('#cards-view').classList.toggle('searching', Boolean(query));
    $('#cards-view').classList.toggle('selecting', selecting);
    updateBulkBar();

    if (query) {
      const found = PV.search(cards, query, now);
      $('#list-title').textContent = `Arama sonuçları (${found.length})`;
      $('#card-list').replaceChildren(...found.map((c) => nodeFor(c, now)));
      $('#empty').textContent = found.length ? '' : 'Sonuç yok.';
    } else {
      $('#list-title').textContent = 'Sıradakiler';
      $('#card-list').replaceChildren(...sortedList(g.list).map((c) => nodeFor(c, now)));
      const hasAnything = cards.length > 0;
      $('#empty').textContent = g.list.length ? ''
        : !hasAnything ? 'Henüz kart yok. + ile ekle.'
        : g.dusty.length && !activeSpace && !limit && !energy ? 'Sıradaki kart yok. Tozlu Raf’a bak.'
        : 'Bu filtreye uyan kart yok.';
    }

    $('#empty-art').hidden = cards.length > 0;

    fill('#capsules', '#capsule-section', g.capsules, now);
    fill('#dusty', '#dusty-section', g.dusty, now);
    $('#dusty-count').textContent = g.dusty.length ? `(${g.dusty.length})` : '';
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
        $('#more-fields').open = true;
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
      dusty: 'Bir süredir açmadın.',
      archived: 'Arşivde duruyor. Lazımsa geri al.',
      done: 'Daha önce bitirdin. Hatırlıyor musun?',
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
      : button('İncele', () => { PV.touch(card); update(); }, 'primary'), moreButton(pick.total));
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
    const examLine = exam ? ` · ${exam.days === 0 ? 'Sınav bugün' : `Sınava ${exam.days} gün`}` : '';
    $('#home-lead').textContent = (s.due
      ? `${s.due} kart bekliyor${s.reviewsDue ? ` · ${s.reviewsDue} tekrar` : ''}`
      : cards.length ? 'Bekleyen kart yok' : 'Henüz kart yok') + examLine;

    const figures = [
      [cards.filter(PV.isActive).length, 'Rafta'],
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
    $('#home-view').classList.toggle('no-cards', !cards.length);
    const empty = $('#home-empty');
    if (next.length) {
      empty.replaceChildren();
    } else if (!cards.length) {
      const steps = el('ol', '', 'how-steps');
      for (const t of ['Kaydet: başlık ve neden yeter.', 'Dönüş tarihi seç.', 'Günü gelince burada çıkar (bildirim yok; telefon için Daha fazla → Takvim). Bitirince tek cümle not yaz.']) steps.append(el('li', t));
      empty.replaceChildren(el('h3', 'Saklıca nasıl çalışır?'), steps, actionRow(button('İlk kartını ekle', () => { showView('cards'); showForm(true); }, 'primary')));
    } else {
      empty.replaceChildren(el('p', 'Bekleyen kart yok.'));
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
    formLinks = card ? [...card.links] : [];
    linkOpen = false;
    $('#link-search').value = '';
    renderLinkField();
    $('#form-title').textContent = card ? 'Kartı düzenle' : 'Yeni kart';
    $('#form-hint').textContent = card ? '' : '';
    $('#form-submit').textContent = card ? 'Değişiklikleri kaydet' : 'Kartı ekle';
    // Gelişmiş alanlar: dolu bir kartı düzenlerken açık, yeni kartta kapalı gelir
    $('#more-fields').open = Boolean(card);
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
    $('#map-view').hidden = view !== 'map';
    if (name === 'map') renderMap(Date.now());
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

  // Kapalı "Daha fazla seçenek" içindeki bir alan geçersizse akordeon açılır, uyarı görünür
  form.addEventListener('invalid', () => { $('#more-fields').open = true; }, true);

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
    data.links = formLinks;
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
      links: formLinks,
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
    formLinks = [];
    linkOpen = false;
    renderLinkField();
    $('#suggest').hidden = true;
    setDefaultDates();
    activeSpace = '';
    $('#time-filter').value = '';
    $('#energy-filter').value = '';
    $('#search').value = '';
    showView('cards');
    update();
    toast(unlockAt ? `Kapsül ${fmtDate(unlockAt)} tarihine kadar kilitli.` : 'Kart eklendi.');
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
    PV.pruneLinks(cards);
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
    const sampleIds = cards.filter((c) => c.sample).map((c) => c.id);
    cards = cards.filter((c) => !c.sample);
    PV.unlinkCards(cards, sampleIds);
    update();
    toast('Örnek kartlar kaldırıldı.');
  });

  /* ---------- Anonim mesaj ---------- */

  // Yalnızca yazılan cevaplar Web3Forms'a gönderilir
  const FEEDBACK_FIELDS = [
    ['liked', 'Sevdiği'],
    ['change', 'Değiştireceği'],
    ['stuck', 'Takıldığı yer'],
  ];

  $('#message-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const messageForm = event.target;
    const status = $('#message-status');
    const send = messageForm.querySelector('button');
    const answers = FEEDBACK_FIELDS
      .map(([name, label]) => [label, messageForm.elements[name].value.trim()])
      .filter(([, value]) => value);
    const message = answers.map(([label, value]) => `${label}: ${value}`).join('\n\n');

    if (message.replace(/\s/g, '').length < 3) {
      status.textContent = 'En az bir soruya birkaç kelime yaz.';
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
          subject: 'Saklıca: geri bildirim',
          message,
          botcheck: messageForm.elements.botcheck.checked,
        }),
      });
      const result = await response.json();
      if (!result.success) throw new Error(result.message);
      messageForm.reset();
      status.textContent = 'Gönderildi, teşekkürler.';
    } catch {
      status.textContent = 'Gönderilemedi. İnternetini kontrol edip tekrar dene.';
    }
    send.disabled = false;
  });

  /* ---------- Kart bağlantıları ---------- */

  // Bağlı kartlar: kartın bağladıkları ve kartı bağlayanlar. Dokununca o karta gidilir.
  function relatedNode(card) {
    const related = PV.relatedCards(card, cards);
    if (!related.length) return null;
    const box = el('div', '', 'related');
    box.append(el('span', 'Bağlı kartlar', 'related-label'));
    const row = el('div', '', 'related-list');
    for (const r of related.slice(0, 12)) {
      const b = button(r.title, () => focusCard(r.id), 'link-chip');
      b.title = `${r.title} (${r.space})`;
      row.append(b);
    }
    if (related.length > 12) row.append(el('span', `+${related.length - 12}`, 'meta'));
    box.append(row);
    return box;
  }

  // Kartı bulup ekrana getirir: bitenler "Ne çıktı?" ekranında, diğerleri kartlar ekranında
  function focusCard(id) {
    const target = cards.find((c) => c.id === id);
    if (!target) return toast('Bu kart artık yok.');
    activeSpace = '';
    $('#time-filter').value = '';
    $('#energy-filter').value = '';
    $('#search').value = '';
    const screen = PV.isDone(target) ? 'timeline' : 'cards';
    showView(screen);
    render();
    const root = $(screen === 'timeline' ? '#timeline-view' : '#cards-view');
    const node = [...root.querySelectorAll('li[data-id]')].find((li) => li.dataset.id === id);
    if (!node) return toast('Bu kart şu an listede görünmüyor.');
    const shelf = node.closest('details');
    if (shelf) shelf.open = true;
    node.scrollIntoView({ block: 'center' });
    node.classList.add('flash');
    setTimeout(() => node.classList.remove('flash'), 1800);
  }

  // Formdaki bağlantı seçici: seçilenler çipler, arama sonuçları "Bağla" düğmeleri
  function renderLinkField() {
    const chosen = formLinks.map((id) => cards.find((c) => c.id === id)).filter(Boolean);
    formLinks = chosen.map((c) => c.id);
    $('#link-chosen').hidden = !chosen.length;
    $('#link-chosen').replaceChildren(...chosen.map((c) => {
      const li = el('li', '', 'link-chip chosen');
      li.append(el('span', c.title));
      const remove = button('×', () => { formLinks = formLinks.filter((id) => id !== c.id); renderLinkField(); }, 'chip-x');
      remove.setAttribute('aria-label', `${c.title} bağlantısını kaldır`);
      li.append(remove);
      return li;
    }));
    if (formLinks.length) $('#more-fields').open = true;
    const full = formLinks.length >= PV.MAX_LINKS;
    const search = $('#link-search');
    search.disabled = full;
    search.placeholder = full ? `En fazla ${PV.MAX_LINKS} kart bağlanır` : 'Kart adı ya da etiket ara';
    const found = !full && linkOpen
      ? PV.linkCandidates(cards, { selfId: editing ? editing.id : '', chosen: formLinks, query: search.value })
      : [];
    $('#link-results').hidden = !found.length;
    $('#link-results').replaceChildren(...found.map((c) => {
      const li = el('li');
      const pick = button('', () => {
        formLinks.push(c.id);
        search.value = '';
        linkOpen = false;
        renderLinkField();
      }, 'link-pick');
      pick.append(el('strong', c.title), el('span', `${c.space}${PV.isDone(c) ? ' · bitti' : ''}`));
      pick.setAttribute('aria-label', `${c.title} kartını bağla`);
      li.append(pick);
      return li;
    }));
  }

  $('#link-search').addEventListener('focus', () => { linkOpen = true; renderLinkField(); });
  $('#link-search').addEventListener('input', () => { linkOpen = true; renderLinkField(); });
  $('#link-search').addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { linkOpen = false; renderLinkField(); }
    if (event.key === 'Enter') event.preventDefault();   // aramada Enter formu göndermesin
  });

  // Biten ve tekrar bekleyen kartların düzenlenmesi: başlık, sebep, "ne çıktı", alan, etiket
  function editFinishedCard(card) {
    const f = el('form');
    f.method = 'dialog';
    const heading = el('h2', 'Kartı düzenle');
    heading.id = 'dialog-title';
    const field = (label, control, value) => {
      const wrap = el('label', label);
      control.value = value;
      wrap.append(control);
      return wrap;
    };
    const title = Object.assign(document.createElement('input'), { maxLength: 80, name: 'title', autocomplete: 'off' });
    const reason = Object.assign(document.createElement('input'), { maxLength: 160, name: 'reason', autocomplete: 'off' });
    const outcome = Object.assign(document.createElement('textarea'), { maxLength: 500, name: 'outcome', rows: 3 });
    const tags = Object.assign(document.createElement('input'), { maxLength: 120, name: 'tags', autocomplete: 'off' });
    const space = document.createElement('select');
    space.name = 'space';
    for (const s of spaces) { const o = el('option', s.name); o.value = s.name; space.append(o); }
    const error = el('p', '', 'error');
    error.hidden = true;
    error.setAttribute('role', 'alert');
    const ok = el('button', 'Kaydet', 'primary');
    ok.value = 'ok';
    f.append(heading,
      field('Başlık', title, card.title), field('Neden kaydetmiştin?', reason, card.reason),
      field('Bundan ne çıktı?', outcome, card.outcome), field('Alan', space, card.space),
      field('Etiketler', tags, card.tags.join(', ')), error,
      actionRow(button('Vazgeç', () => dialog.close('cancel')), ok));
    f.addEventListener('submit', (event) => {
      const problem = !title.value.trim() || !reason.value.trim() ? 'Başlık ve sebep boş olamaz.'
        : !outcome.value.trim() ? '"Ne çıktı" boş olamaz.' : '';
      if (problem) { event.preventDefault(); error.textContent = problem; error.hidden = false; }
    });
    dialog.returnValue = '';
    dialog.replaceChildren(f);
    dialog.addEventListener('close', () => {
      if (dialog.returnValue !== 'ok') return;
      const result = PV.editFinished(card, {
        title: title.value, reason: reason.value, outcome: outcome.value, space: space.value, tags: tags.value,
      });
      if (!result.ok) return toast(result.error);
      update();
      toast('Değişiklikler kaydedildi.');
    }, { once: true });
    dialog.showModal();
    title.focus();
  }

  // Kilitli kapsülde yalnızca başlık düzeltilir; içerik forma ya da ekrana hiç gelmez
  async function renameCapsule(card) {
    const answer = await ask({
      title: 'Başlığı düzenle',
      text: 'Kapsülün içeriği açılana kadar kilitli kalır, yalnızca başlık değişir.',
      input: { label: 'Başlık', max: 80, value: card.title, required: 'Başlık boş olamaz.' },
      confirm: 'Kaydet',
    });
    if (!answer) return;
    if (PV.renameCard(card, answer.text)) { update(); toast('Başlık güncellendi.'); }
  }

  /* ---------- Bilgi haritası ---------- */

  const SVG_NS = 'http://www.w3.org/2000/svg';
  let mapSelected = '';

  function svg(tag, attrs = {}, className = '') {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
    if (className) node.setAttribute('class', className);
    return node;
  }

  const shortTitle = (text, max = 14) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

  function renderMapNote() {
    const g = PV.buildGraph(cards);
    $('#home-map-note').textContent = g.nodes.length
      ? `${g.nodes.length} kart ${g.groups.length} grupta birbirine bağlı.`
      : 'Kartları birbirine bağlayınca harita dolar.';
  }

  function renderMap(now) {
    const g = PV.buildGraph(cards);
    const has = g.nodes.length > 0;
    $('#map-wrap').hidden = !has;
    $('#map-groups-wrap').hidden = !has;
    $('#map-lead').textContent = has
      ? `${g.nodes.length} kart, ${g.edges.length} bağlantı. Ayrıntı için bir karta dokun.${g.truncated ? ` En çok bağlantılı ${g.nodes.length} kart gösteriliyor.` : ''}`
      : 'Henüz bağlı kart yok. Kartı düzenlerken "Bağlı kartlar"dan seç ya da bitirirken "Bu bir soru doğurdu" işaretle.';
    if (!has) { $('#map-detail').hidden = true; return; }
    if (!g.nodes.some((n) => n.id === mapSelected)) mapSelected = '';

    // Harita kapsayıcının genişliğine göre çizilir: 1 birim = 1 piksel, yatay kaydırma gerekmez
    const width = Math.max(260, Math.floor($('#map-wrap').clientWidth) - 2);
    // Düzen kare alanda hesaplanır; telefonda etiketler çakışmasın diye dikey uzatılır (yazı boyu değişmez)
    const stretch = width < 520 ? 1.7 : 1;
    const placed = PV.layoutGraph(g.nodes, g.edges, width, 52).map((n) => ({ ...n, y: 52 + (n.y - 52) * stretch }));
    const at = new Map(placed.map((n) => [n.id, n]));
    const neighbours = (id) => new Set(g.edges.flatMap((e) => (e.from === id ? [e.to] : e.to === id ? [e.from] : [])));
    const near = mapSelected ? neighbours(mapSelected) : new Set();

    const root = $('#map-svg');
    // Boş dikey alanı kırp: yalnızca düğümlerin olduğu bölge görünür (etiketler için pay bırakılır)
    const top = Math.max(0, Math.min(...placed.map((n) => n.y)) - 40);
    const bottom = Math.max(...placed.map((n) => n.y)) + 50;
    root.setAttribute('viewBox', `0 ${top} ${width} ${bottom - top}`);
    const edges = g.edges.map((e) => {
      const a = at.get(e.from);
      const b = at.get(e.to);
      const lit = mapSelected && (e.from === mapSelected || e.to === mapSelected);
      return svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }, `edge${lit ? ' lit' : ''}`);
    });
    const nodes = placed.map((n) => {
      const r = 9 + Math.min(n.degree, 5) * 2;
      const state = [n.id === mapSelected ? 'selected' : '', near.has(n.id) ? 'near' : '', mapSelected && n.id !== mapSelected && !near.has(n.id) ? 'dim' : '', n.done ? 'done' : '']
        .filter(Boolean).join(' ');
      const group = svg('g', { tabindex: 0, role: 'button', 'aria-label': `${n.title}, ${n.degree} bağlantı`, 'data-id': n.id, 'data-space': n.space }, `node ${state}`.trim());
      const space = spaces.find((s) => s.name === n.space);
      if (space) group.setAttribute('data-color', space.color);
      group.append(svg('circle', { cx: n.x, cy: n.y, r }), svg('text', { x: n.x, y: n.y + r + 15, 'text-anchor': n.x < 46 ? 'start' : n.x > width - 46 ? 'end' : 'middle' }));
      group.lastChild.textContent = shortTitle(n.title);
      const pick = () => { mapSelected = mapSelected === n.id ? '' : n.id; renderMap(Date.now()); };
      group.addEventListener('click', pick);
      group.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick(); } });
      return group;
    });
    root.replaceChildren(...edges, ...nodes);

    // Seçili kartın ayrıntısı
    const detail = $('#map-detail');
    const card = cards.find((c) => c.id === mapSelected);
    detail.hidden = !card;
    if (card) {
      const locked = PV.isOpen(card) && PV.isLocked(card, now);
      detail.replaceChildren(el('h3', card.title), el('p', `${card.space}${PV.isDone(card) ? ' · bitti' : ''}`, 'meta'));
      if (locked) detail.append(el('p', 'Kilitli kapsül: içeriği açılana kadar gizli.', 'meta'));
      else detail.append(el('p', `Neden: ${card.reason}`));
      const list = PV.relatedCards(card, cards);
      if (list.length) {
        const row = el('div', '', 'related-list');
        for (const r of list) row.append(button(r.title, () => { mapSelected = r.id; renderMap(Date.now()); }, 'link-chip'));
        detail.append(row);
      }
      detail.append(actionRow(button('Kartı aç', () => focusCard(card.id), 'primary')));
    }

    // Aynı bilgi liste olarak: küçük ekranda ve ekran okuyucuda harita yerine bu kullanılabilir
    $('#map-groups').replaceChildren(...g.groups.map((group, i) => {
      const li = el('li');
      li.append(el('strong', `Grup ${i + 1} · ${group.length} kart`));
      const row = el('div', '', 'related-list');
      for (const n of group) row.append(button(n.title, () => focusCard(n.id), 'link-chip'));
      li.append(row);
      return li;
    }));
  }

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (view === 'map') renderMap(Date.now()); }, 150);
  });
  $('#open-map').addEventListener('click', () => { mapSelected = ''; showView('map'); });
  $('#map-back').addEventListener('click', () => showView('home'));

  // Dosya seçici: tarayıcının İngilizce "Choose File / No file chosen" yazısı yerine Türkçe etiket
  function syncFileName() {
    const file = form.elements.file.files[0];
    $('#file-name').textContent = file ? file.name : 'Dosya seçilmedi';
  }
  form.elements.file.addEventListener('change', syncFileName);
  form.addEventListener('reset', () => setTimeout(syncFileName));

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
    PV.unlinkCards(cards, removed.map((c) => c.id));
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
    toast('Link eklendi. Nedenini yaz.');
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
  $('#sort-order').addEventListener('change', render);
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
