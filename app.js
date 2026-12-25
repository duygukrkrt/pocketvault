/* Saklıca: arayüz ve depolama. Saf mantık logic.js içinde (window.PV). */
(() => {
  'use strict';

  const KEY = 'pocketvault.v2';
  const OLD_KEY = 'pocketvault.cards';   // v1 kayıtları; göç sonrası silinmez, yedek olarak kalır
  const SEEDED_KEY = 'pocketvault.seeded';
  const HELP_KEY = 'pocketvault.help';   // 'new': ilk kez açan, yardımı görmemiş; 'seen': yardımı açmış
  const MAX_FILE = 5 * 1024 * 1024;      // karta en fazla 5 MB belge eklenir
  const MAX_IMPORT = 60 * 1024 * 1024;   // içe aktarılan yedek dosyası üst sınırı
  // Yeni sekmede açılması güvenli türler. Diğerleri (örneğin .html, .svg) indirilir, çünkü
  // açılırsa içindeki kod sitenin kendi verilerine erişebilir.
  const OPENABLE = /^(application\/pdf|image\/(png|jpe?g|gif|webp)|text\/plain)$/;
  // Web3Forms anahtarı herkese açık olacak şekilde tasarlanmıştır, repoda durabilir.
  const WEB3FORMS_KEY = '1ca06e03-0379-4da6-ab5d-3c382188f2dd';

  const { INTERVALS } = PV;
  const HOME_LIMIT = 5;   // ana sayfada en fazla bu kadar kart görünür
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
  const expanded = new Set();   // ayrıntısı açık kartlar; yeniden çizimde açık kalsınlar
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
        localStorage.setItem(HELP_KEY, 'new');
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

  const waitText = (card, now) => {
    const days = PV.dayDiff(card.touchedAt, now);
    return days === 0 ? 'bugün açıldı' : `${days} gündür açılmadı`;
  };

  function dueText(card, now) {
    const days = PV.dayDiff(now, PV.dateKeyToMs(card.due));
    if (days < 0) return `${-days} gün gecikti`;
    if (days === 0) return 'Bugün';
    return days === 1 ? 'Yarın' : fmtDate(card.due);
  }

  // Kartın üstündeki etiket: alanın adı, dosya ayracı gibi kartın tepesinde durur
  function tabNode(card) {
    const tab = el('p', '', 'tab');
    tab.append(el('span', card.space));
    return tab;
  }

  // Kartın ayrıntı satırı: tarih, varsa sınava kalan gün. Parçalar bölünmez.
  function metaLine(card, text, now) {
    const line = el('p', '', 'meta');
    line.append(el('span', text, 'part'));
    const left = PV.isActive(card) ? PV.daysToExam(card, now) : null;
    if (left !== null) {
      line.append(' ', el('span', left === 0 ? 'Sınav bugün' : `Sınava ${left} gün`, left <= 3 ? 'chip exam urgent' : 'chip exam'));
    }
    return line;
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

  function searchTag(tag) {
    showView('cards');
    $('#search').value = `#${tag}`;
    render();
    window.scrollTo({ top: 0 });
  }

  // Etikete tıklayınca o etiketle arama yapılır.
  function tagsNode(card) {
    if (!card.tags.length) return null;
    const row = el('p', '', 'badges');
    for (const tag of card.tags) row.append(button(`#${tag}`, () => searchTag(tag), 'tag'));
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

  // Kartın yüzünde yalnızca başlık, neden ve tarih durur; gerisi başlığa dokununca açılır.
  function addFace(li, card, face, details) {
    const extra = details.filter(Boolean);
    const heading = el('h2');
    const head = el('div', '', 'card-head');
    head.append(heading, ...face.filter(Boolean));
    li.prepend(tabNode(card));
    li.append(head);
    if (!extra.length || selecting) { heading.textContent = card.title; return; }

    const box = el('div', '', 'card-details');
    box.id = `ayrinti-${card.id}`;
    box.append(...extra);
    const toggle = button(card.title, () => {
      if (expanded.has(card.id)) expanded.delete(card.id); else expanded.add(card.id);
      paint();
    }, 'card-toggle');
    toggle.setAttribute('aria-controls', box.id);
    const paint = () => {
      toggle.setAttribute('aria-expanded', String(expanded.has(card.id)));
      box.hidden = !expanded.has(card.id);
    };
    paint();
    heading.append(toggle);
    li.append(box);
  }

  // Seyrek kullanılan işlemler "⋯" menüsünde durur.
  function moreMenu(card, onEdit, onFinish = null) {
    const menu = el('details', '', 'menu');
    const summary = el('summary', '⋯');
    summary.setAttribute('aria-label', `Diğer işlemler: ${card.title}`);
    const list = el('div', '', 'menu-list');
    const item = (text, action) => button(text, () => { menu.open = false; action(); });
    if (onFinish) list.append(item('Bitirdim', onFinish));
    if (onEdit) list.append(item('Düzenle', onEdit));
    list.append(item('Sil', () => removeCard(card)));
    menu.append(summary, list);
    // Aşağıda yer yoksa (sayfa sonu, telefondaki alt çubuk) menü yukarı açılır
    summary.addEventListener('click', () => {
      const nav = $('nav').getBoundingClientRect();
      const floor = nav.top > window.innerHeight / 2 ? nav.top : window.innerHeight;
      menu.classList.toggle('up', summary.getBoundingClientRect().bottom + 12 + list.childElementCount * 42 + 12 > floor);
    });
    return menu;
  }

  function cardNode(card, now) {
    if (PV.isReview(card)) return reviewNode(card, now);

    const li = baseNode(card, now);
    if (card.archived) li.classList.add('archived');
    if (card.due <= PV.today(now)) li.classList.add('is-due');
    const asking = PV.needsAnswer(card, now);
    li.classList.toggle('asking', asking);
    addFace(li, card, [asking ? el('p', 'Bunu şunun için saklamıştın:', 'why') : null, el('p', card.reason, 'reason'), metaLine(card, dueText(card, now), now)],
      [bodyNode(card), progressNode(card), card.fileName ? fileNode(card) : null, tagsNode(card), relatedNode(card)]);

    const actions = el('div', '', 'actions');
    if (card.archived) {
      actions.append(button('Geri al', () => { PV.restore(card); update(); }, 'primary'));
    } else if (asking) {
      li.append(el('p', card.snoozes > 1 ? `${card.snoozes} kez erteledin. Hâlâ lazım mı?` : 'Hâlâ lazım mı?', 'ask'));
      actions.append(
        button('Şimdi bakıyorum', () => lookNow(card), 'primary'),
        button('Sonra', () => askLater(card, actions)),
        button('Artık gerekmiyor', () => {
          PV.dropCard(card);
          update();
          toast('Kart arşive kalktı. Kartlar → Arşiv\'den geri alabilirsin.');
        }),
      );
    } else {
      actions.append(button('Bitirdim', () => finish(card), card.due <= PV.today(now) ? 'primary' : ''));
      if (PV.canSnooze(card, now)) actions.append(button('Sonra', () => askLater(card, actions), 'ghost'));
    }
    actions.append(moreMenu(card, PV.canEdit(card) ? () => { showView('cards'); showForm(true, card); } : null, asking ? () => finish(card) : null));
    li.append(actions);
    return li;
  }

  // "Şimdi bakıyorum": ayrıntı açılır, link varsa yeni sekmede gelir. Dönünce kartta "Bitirdim" durur.
  function lookNow(card) {
    PV.touch(card);
    expanded.add(card.id);
    if (PV.isUrl(card.body)) window.open(card.body, '_blank', 'noopener');
    update();
  }

  // "Sonra": düğmelerin yerine ne zaman sorulacağı gelir.
  function askLater(card, actions) {
    const choice = (label, days) => button(label, () => {
      PV.snooze(card, days);
      update();
      toast(`Tamam, ${fmtDate(card.due)} günü yeniden sorarım.`);
    });
    actions.replaceChildren(choice('Yarın', 1), choice('3 gün', 3), choice('1 hafta', 7), button('Vazgeç', render, 'ghost'));
    actions.querySelector('button').focus();
  }

  function fileNode(card) {
    const row = el('p', `Belge: ${card.fileName} `, 'file-row');
    if (!card.archived) row.append(button('Belgeyi aç', () => { PV.touch(card); update(); openFile(card); }, 'small'));
    return row;
  }

  // TEKRAR KARTI: önce kullanıcı kendi hatırlamaya çalışır, sonra cevabı görür (aktif hatırlama).
  function reviewNode(card, now) {
    const li = baseNode(card, now);
    li.classList.add('review');
    const due = card.due <= PV.today(now);
    li.append(el('p', `Tekrar ${card.step + 1}/${INTERVALS.length}`, 'kicker'));
    addFace(li, card, [el('p', card.reason, 'reason'), metaLine(card, dueText(card, now), now)],
      [tagsNode(card), relatedNode(card)]);
    const actions = el('div', '', 'actions');
    if (due) {
      const recall = el('div', '', 'recall');
      recall.append(el('p', 'Önce hatırlamaya çalış.', 'prompt'));
      actions.append(button('Cevabı göster', () => {
        recall.replaceChildren(el('blockquote', card.outcome, 'quote'), el('p', 'Hatırladın mı?', 'prompt'));
        actions.replaceChildren(
          button('Hatırladım', () => { PV.reviewCard(card, true); update(); toast(card.mastered ? 'Bu kartta ustalaştın.' : `Sıradaki tekrar: ${fmtDate(card.due)}`); }, 'primary'),
          button('Unuttum', () => { PV.reviewCard(card, false); update(); toast('Yarın yeniden sorulacak.'); }),
        );
      }, 'primary'));
      li.append(recall);
    }
    actions.append(moreMenu(card, () => editFinishedCard(card)));
    li.append(actions);
    return li;
  }

  function doneNode(card) {
    const li = tagSpace(el('li', '', 'card done'), card.space);
    li.dataset.id = card.id;
    const repeat = !card.repeat ? null : el('p', card.mastered
      ? `Ustalaştın · ${INTERVALS.length}/${INTERVALS.length} tekrar`
      : `Tekrar ${card.step}/${INTERVALS.length} · sonraki: ${fmtDate(card.due)}`, 'meta');
    addFace(li, card, [el('p', card.outcome, 'body'), metaLine(card, new Date(card.doneAt).toLocaleDateString('tr-TR'), Date.now())],
      [el('p', `Neden: ${card.reason}`), bodyNode(card), repeat, tagsNode(card), relatedNode(card)]);
    const menu = moreMenu(card, () => editFinishedCard(card));
    menu.classList.add('corner');
    li.append(menu);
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
    li.addEventListener('click', (event) => { if (!event.target.closest('a, button, input, summary')) box.click(); });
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

  // HAFTALIK ÖZET: son 7 günün sayıları, kullanıcının kendi kartlarından hesaplanır
  function renderReport(now) {
    const r = PV.weeklyReport(cards, now);
    $('#report').hidden = !r.hasData;
    if (!r.hasData) return;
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
    const diff = r.finished - r.prevFinished;
    if (r.finished || r.prevFinished) notes.push(`Geçen haftaya göre ${diff > 0 ? '+' : ''}${diff} bitirilen kart.`);
    if (r.reviews) notes.push(`${r.reviews} tekrarın ${r.remembered} tanesini hatırladın.`);
    if (r.worstSpace) notes.push(`En çok unuttuğun alan: ${r.worstSpace} (${r.worstCount} kez).`);
    if (r.mastered) notes.push(`${r.mastered} kartta ustalaştın.`);
    $('#report-note').textContent = notes.join(' ');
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

    const query = $('#search').value.trim();
    const g = PV.groups(cards, { space: activeSpace, now });

    $('#sample-banner').hidden = !cards.some((c) => c.sample);
    renderSpaces(now);
    renderSpaceManager();
    renderHome(now);
    renderReport(now);
    for (const id of selected) if (!cards.some((c) => c.id === id)) selected.delete(id);
    $('#cards-view').classList.toggle('searching', Boolean(query));
    $('#cards-view').classList.toggle('selecting', selecting);
    updateBulkBar();

    // NEREDE KALMIŞTIM?: notu olan kartlar önerilen sırada üstte ayrı durur, altta tekrar edilmez
    const resume = query || $('#sort-order').value ? [] : PV.resumeList(g.list);
    fill('#resume-list', '#resume', resume, now);

    if (query) {
      const found = PV.search(cards, query, now);
      $('#list-title').textContent = `Arama sonuçları (${found.length})`;
      $('#card-list').replaceChildren(...found.map((c) => nodeFor(c, now)));
      $('#empty').textContent = found.length ? '' : 'Sonuç yok.';
    } else {
      $('#list-title').textContent = 'Sıradakiler';
      $('#card-list').replaceChildren(...sortedList(g.list.filter((c) => !resume.includes(c))).map((c) => nodeFor(c, now)));
      $('#empty').textContent = g.list.length ? ''
        : !cards.length ? 'Henüz kart yok.'
        : activeSpace ? 'Bu alanda bekleyen kart yok.'
        : g.dusty.length ? 'Sıradaki kart yok. Tozlu Raf’a bak.'
        : 'Sıradaki kart yok.';
    }

    $('#empty-art').hidden = cards.length > 0;

    fill('#dusty', '#dusty-section', g.dusty, now);
    $('#dusty-count').textContent = g.dusty.length ? `(${g.dusty.length})` : '';
    fill('#archive', '#archive-section', g.archived, now);
    $('#archive-count').textContent = `(${g.archived.length})`;

    const done = PV.doneList(cards);
    $('#timeline').replaceChildren(...done.map(doneNode));
    $('#timeline-empty').hidden = done.length > 0;
  }

  /* ---------- Çekmece animasyonu ---------- */

  // Kart kaydedilince çekmece açılır, kart içine iner, çekmece kapanır. Hareket azaltılmışsa oynamaz.
  function playDrawer(card) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
    const box = $('#drawer-play');
    $('#toast').hidden = true;   // önceki bildirim çekmecenin üstünü kapatmasın
    box.querySelector('.tab').textContent = card.space;
    box.querySelector('.drawer-title').textContent = card.title;
    box.hidden = false;
    return Promise.allSettled(box.getAnimations({ subtree: true }).map((a) => a.finished))
      .then(() => { box.hidden = true; });
  }

  /* ---------- Ana sayfa ---------- */

  // BUGÜNÜN KEŞFİ: unutulmaya yüz tutmuş bir kart; seçim günün tarihine bağlı, yenilemeyle değişmez.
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
    body.append(el('p', card.reason), el('span', waitText(card, now), 'chip'));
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

  function renderHome(now) {
    const due = PV.dueList(cards, now);
    const exam = PV.nextExam(cards, now);
    const examLine = exam ? ` · ${exam.days === 0 ? 'Sınav bugün' : `Sınava ${exam.days} gün`}` : '';
    $('#home-date').textContent = new Date(now).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
    $('#home-lead').textContent = (due.length ? `Çekmecende ${due.length} kart seni bekliyor` : cards.length ? 'Bekleyen kart yok' : 'Henüz kart yok') + examLine;

    renderDiscover(now);

    const active = PV.groups(cards, { now }).list;
    $('#home-list').replaceChildren(...due.slice(0, HOME_LIMIT).map((c) => nodeFor(c, now)));
    if (due.length) $('#home-list').firstElementChild.classList.add('lead');   // günün ilk kartı öne çıkar
    renderPeek(active.filter((c) => !due.includes(c)), now);
    $('#home-all').hidden = !active.length;
    $('#home-view').classList.toggle('no-cards', !cards.length);
    const empty = $('#home-empty');
    empty.hidden = due.length > 0;
    if (!cards.length) {
      const steps = el('ol', '', 'how-steps');
      for (const t of ['Kaydet: başlık ve neden yeter.', 'Ne zaman döneceğini seç.', 'Günü gelince burada çıkar (bildirim yok; telefon için Ayarlar → Telefonda hatırlatma). Bitirince tek cümle not yaz.']) steps.append(el('li', t));
      empty.replaceChildren(el('h3', 'Saklıca nasıl çalışır?'), steps, actionRow(button('İlk kartını ekle', () => { showView('cards'); showForm(true); }, 'primary')));
    } else if (!due.length) {
      empty.hidden = active.length > 0;   // sıradaki kartlar çekmeceden görünür
      empty.replaceChildren(el('p', 'Yeni bir kart ekleyebilirsin.'));
    }
  }

  // Çekmeceden görünen kartlar: günü henüz gelmemiş ilk iki kart, en yakını önde. Dokununca karta gidilir.
  function renderPeek(next, now) {
    const soon = [...next].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 2);
    $('#home-peek').hidden = !soon.length;
    $('#home-peek').replaceChildren(...soon.map((card) => {
      const li = el('li');
      const open = button('', () => focusCard(card.id), 'peek-card');
      open.append(el('span', card.title, 'peek-title'), ' ', el('span', dueText(card, now), 'peek-due'));
      li.append(open);
      return li;
    }));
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
    // Sayfa dünden açık kalmış olabilir: yeni kartın tarihi form açılırken yeniden hesaplanır
    if (visible && !editing) { form.elements.due.min = PV.today(); syncWhen(); }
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
    $('#form-submit').textContent = card ? 'Değişiklikleri kaydet' : 'Çekmeceye koy';
    // Ek alanlar: yalnızca düzenlenen kartta doluysa açık gelir
    $('#more-fields').open = Boolean(card && (card.tags.length || card.examAt || card.lastState || card.nextStep || card.fileName || card.links.length));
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
      f.tags.value = card.tags.join(', ');
      // Düzenlerken tarihlere "bugünden sonra" sınırı konmaz: geçmişte kalmış dönüş günü korunur.
      for (const name of ['due', 'examAt']) { f[name].min = ''; f[name].value = card[name]; }
      f.when.value = 'date';
      syncWhen();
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
    if (message) $('#form-error').scrollIntoView({ block: 'nearest' });
  }

  // Hazır seçenekler (yarın, 3 gün, 1 hafta) tarihi kendisi yazar; "Tarih seç" takvimi açar.
  function syncWhen() {
    const choice = form.elements.when.value;
    $('#due-field').hidden = choice !== 'date';
    if (choice !== 'date') form.elements.due.value = PV.today(Date.now(), Number(choice));
  }

  function setDefaultDates() {
    form.elements.due.min = PV.today();
    form.elements.examAt.min = PV.today();
    form.elements.when.value = '3';
    syncWhen();
  }

  // Otomatik öneri: kullanıcı yazarken alan önerilir, "Uygula" derse değişir.
  function updateSuggestion() {
    const box = $('#suggest');
    const { space } = PV.suggest({
      title: form.elements.title.value,
      reason: form.elements.reason.value,
      body: form.elements.body.value,
    }, spaces);
    box.hidden = space === null || space === form.elements.space.value;
    if (box.hidden) return;
    box.replaceChildren(
      el('span', `Önerilen alan: ${space}`),
      button('Uygula', () => { form.elements.space.value = space; box.hidden = true; }),
    );
  }

  form.addEventListener('input', (event) => {
    if (['title', 'reason', 'body', 'space'].includes(event.target.name)) updateSuggestion();
    if (event.target.name === 'when') syncWhen();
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
    toast('Değişiklikler kaydedildi.');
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
    const now = Date.now();
    const card = PV.normalizeCard({
      id, title, reason,
      body: data.body.trim(),
      lastState: data.lastState,
      nextStep: data.nextStep,
      links: formLinks,
      space: spaces.some((s) => s.name === data.space) ? data.space : spaces[0].name,
      due: PV.clampDue(data.due, examAt),   // dönüş günü sınavdan sonraya kalmasın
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
    $('#search').value = '';
    showView('cards');
    update();
    await playDrawer(card);
    toast(`Kart çekmecede. Dönüş: ${fmtDate(card.due)}.`);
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

  // Kartı bulup ekrana getirir: bitenler "Tamamlananlar" ekranında, diğerleri kartlar ekranında
  function focusCard(id) {
    const target = cards.find((c) => c.id === id);
    if (!target) return toast('Bu kart artık yok.');
    activeSpace = '';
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

  // Yer imiyle ya da telefonun Paylaş menüsüyle gelen link ve başlık forma hazır dolar; neden alanını kullanıcı yazar.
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
    toast('Kaydedilmeye hazır. Nedenini yaz.');
  }

  /* ---------- Görünüm ---------- */

  // Otomatik ya da dört vakitten biri: seçimi theme.js saklar ve uygular
  $('#theme-options').querySelectorAll('input').forEach((input) => {
    input.checked = input.value === Theme.choice;
    input.addEventListener('change', () => Theme.set(input.value));
  });

  /* ---------- Nasıl kullanılır? ---------- */

  // Yardım, açık ekranın üstünde ayrı bir pencerede açılır: alttaki ekran ve yarım form değişmez.
  const help = $('#help');
  function showHelpLink() {
    let state = null;
    try { state = localStorage.getItem(HELP_KEY); } catch { /* yoksay */ }
    $('#help-link').hidden = state !== 'new';
  }
  document.querySelectorAll('[data-help]').forEach((b) => b.addEventListener('click', () => {
    help.showModal();
    help.scrollTop = 0;
  }));
  $('#help-close').addEventListener('click', () => help.close());
  // Bağlantı kapanınca gizlenir ki odak, açan düğmeye dönebilsin
  help.addEventListener('close', () => {
    try { localStorage.setItem(HELP_KEY, 'seen'); } catch { /* yoksay */ }
    showHelpLink();
  });
  showHelpLink();

  /* ---------- Bağlantılar ---------- */

  document.querySelectorAll('[data-view]').forEach((b) =>
    b.addEventListener('click', () => showView(b.dataset.view)));
  $('#add-button').addEventListener('click', () => { showView('cards'); showForm(true); });
  $('#cancel').addEventListener('click', () => showForm(false));
  $('#empty-add').addEventListener('click', () => showForm(true));
  $('#home-all').addEventListener('click', () => showView('cards'));

  // Açık "⋯" menüsü dışarı tıklayınca ya da Escape ile kapanır.
  function closeMenus(except = null) {
    document.querySelectorAll('details.menu[open]').forEach((m) => { if (m !== except) m.open = false; });
  }
  document.addEventListener('click', (event) => closeMenus(event.target.closest('details.menu')));
  document.addEventListener('keydown', (event) => {
    const open = event.key === 'Escape' && document.querySelector('details.menu[open]');
    if (open) { open.open = false; open.querySelector('summary').focus(); }
  });

  // Klavye kısayolları: / arama, N yeni kart. Yazı yazarken ya da pencere açıkken çalışmaz.
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.querySelector('dialog[open]') || event.target.closest('input, textarea, select, [contenteditable]')) return;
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
