const KEY = 'pocketvault.cards';
const DAY = 24 * 60 * 60 * 1000;
const FADE_DAYS = 10;      // bu kadar gün açılmayan kart tamamen solar
const MAX_SNOOZE = 2;      // bir kart en fazla 2 kez ertelenir
const MAX_FILE = 5 * 1024 * 1024;  // karta en fazla 5 MB belge eklenir
// Yeni sekmede açılması güvenli türler. Diğerleri (örneğin .html) indirilir, çünkü
// açılırsa içindeki kod sitenin kendi verilerine erişebilir.
const OPENABLE = /^(application\/pdf|image\/(png|jpe?g|gif|webp)|text\/plain)$/;
// Web3Forms anahtarı herkese açık olacak şekilde tasarlanmıştır, repoda durabilir.
const WEB3FORMS_KEY = '1ca06e03-0379-4da6-ab5d-3c382188f2dd';

const $ = (selector) => document.querySelector(selector);
const form = $('#add-form');
const SPACES = ['Ders', 'Proje', 'Kişisel', 'İlham', 'Siber'];
let activeSpace = '';      // boşsa bütün alanlar
let view = 'cards';

let cards = load();

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(data) ? data : [];
  } catch {
    showStorageError('Kayıtlı kartlar okunamadı.');
    return [];
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(cards));
  } catch {
    showStorageError('Tarayıcı kaydetmeye izin vermiyor. Sayfayı kapatırsan kartlar silinir.');
  }
}

function showStorageError(message) {
  $('#storage-error').textContent = message;
  $('#storage-error').hidden = false;
}

// Bugünün tarihi, yerel saate göre YYYY-AA-GG
function today(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, onClick) {
  const b = el('button', text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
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

async function openFile(card) {
  try {
    const file = await getFile(card.id);
    if (!file) throw new Error('belge yok');
    const url = URL.createObjectURL(file);
    if (OPENABLE.test(file.type)) {
      if (!window.open(url, '_blank')) alert('Tarayıcı yeni sekmeyi engelledi. Adres çubuğundan izin ver.');
    } else {
      const a = el('a');
      a.href = url;
      a.download = card.fileName;
      a.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch {
    alert('Belge bulunamadı. Tarayıcı verisi silinmiş ya da kart başka bir tarayıcıdan gelmiş olabilir.');
  }
}

// SOLAN KART: açılmayan her gün rengi griye yaklaştırır
function fade(node, card) {
  const days = Math.floor((Date.now() - card.touchedAt) / DAY);
  const ratio = Math.min(days / FADE_DAYS, 1);
  node.style.filter = `grayscale(${ratio})`;
  node.style.background = `color-mix(in srgb, #dcdcd8 ${ratio * 100}%, #fff)`;
  return days;
}

function cardNode(card) {
  const li = el('li', '', 'card');
  const days = fade(li, card);
  const isDue = card.due <= today();

  li.append(el('h2', card.title));
  li.append(el('p', `Neden: ${card.reason}`));

  if (/^https?:\/\/\S+$/i.test(card.body)) {
    const a = el('a', card.body);
    a.href = card.body;
    a.target = '_blank';
    a.rel = 'noopener';
    a.addEventListener('click', () => { card.touchedAt = Date.now(); update(); });
    li.append(a);
  } else if (card.body) {
    li.append(el('p', card.body));
  }

  const age = days === 0 ? 'bugün açıldı' : `${days} gündür açılmadı`;
  li.append(el('p', `${card.space} · ${card.minutes} dk · ${age}`, 'meta'));
  li.append(el('p', isDue ? 'Dönme günün geldi' : `Dönüş: ${card.due}`, isDue ? 'due' : 'meta'));

  if (card.fileName) li.append(el('p', `Belge: ${card.fileName}`, 'meta'));

  const actions = el('div', '', 'actions');
  actions.append(button('Baktım', () => { card.touchedAt = Date.now(); update(); }));
  if (card.fileName) {
    actions.append(button('Belgeyi aç', () => { card.touchedAt = Date.now(); update(); openFile(card); }));
  }
  actions.append(button('Yaptım', () => finish(card)));
  if (isDue && card.snoozes < MAX_SNOOZE) {
    actions.append(button(`1 gün ertele (${MAX_SNOOZE - card.snoozes} hak)`, () => {
      card.snoozes += 1;
      card.due = today(1);
      update();
    }));
  }
  actions.append(button('Sil', () => {
    if (!confirm(`"${card.title}" silinsin mi?`)) return;
    cards = cards.filter((c) => c.id !== card.id);
    if (card.fileName) deleteFile(card.id).catch(() => {});
    update();
  }));
  li.append(actions);
  return li;
}

// NE ÇIKTI: kart ancak bir cümle yazınca kapanır
function finish(card) {
  const outcome = prompt('Bundan ne çıktı? Tek cümle yaz.');
  if (outcome === null) return;
  if (!outcome.trim()) return alert('Boş bırakma, kısa da olsa bir şey yaz.');
  card.outcome = outcome.trim();
  card.doneAt = Date.now();
  update();
}

// ÖZET: bütün sayılar kullanıcının kendi kartlarından hesaplanır
function renderSummary(open) {
  const due = open.filter((c) => c.due <= today()).length;
  const doneThisWeek = cards.filter((c) => c.doneAt && Date.now() - c.doneAt < 7 * DAY).length;
  const total = doneThisWeek + open.length;
  const percent = total ? Math.round((doneThisWeek / total) * 100) : 0;

  $('#summary-title').textContent = due ? `Bugün ${due} karta dönmen gerekiyor` : 'Bugün bekleyen kart yok';
  $('#summary-note').textContent = `Bu hafta ${doneThisWeek} kart bitirdin, ${open.length} kart bekliyor.`;
  $('#ring').style.setProperty('--percent', `${percent}%`);
  $('#ring').setAttribute('aria-label', `Bu haftaki ilerleme yüzde ${percent}`);
  $('#ring span').textContent = `%${percent}`;
}

function renderWeek(open) {
  $('#week').replaceChildren(...[0, 1, 2, 3, 4, 5, 6].map((i) => {
    const date = today(i);
    const count = open.filter((c) => c.due === date).length;
    const li = el('li', '', i === 0 ? 'now' : '');
    const name = new Date(`${date}T12:00`).toLocaleDateString('tr-TR', { weekday: 'short' });
    li.append(el('span', name), el('strong', date.slice(8)), el('small', count ? `${count} kart` : '–'));
    return li;
  }));
}

// ALANLAR: kutuya basınca o alan filtrelenir, tekrar basınca filtre kalkar
function renderSpaces(open) {
  $('#spaces').replaceChildren(...SPACES.map((name) => {
    const tile = button('', () => {
      activeSpace = activeSpace === name ? '' : name;
      render();
    });
    tile.setAttribute('aria-pressed', String(activeSpace === name));
    tile.append(el('strong', name), el('span', `${open.filter((c) => c.space === name).length} kart`));
    return tile;
  }));
}

function showForm(visible) {
  form.hidden = !visible;
  $('main').classList.toggle('adding', visible);
  if (visible) form.elements.title.focus();
}

function showView(name) {
  view = name;
  showForm(false);
  $('#cards-view').hidden = view !== 'cards';
  $('#timeline-view').hidden = view !== 'timeline';
  $('#message-view').hidden = view !== 'message';
  document.querySelectorAll('[data-view]').forEach((b) =>
    b.setAttribute('aria-pressed', String(b.dataset.view === view)));
}

// AKILLI ARAMA: "geçen hafta web proje" gibi bir cümleyi tarih ve kelimelere ayırır
const SKIP = ['kaydettiğim', 'eklediğim', 'bul', 'göster', 'kart', 'kartı', 'kartları'];
const lower = (text) => text.toLocaleLowerCase('tr');

function dateRange(query) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const todayStart = start.getTime();
  const monday = todayStart - ((start.getDay() + 6) % 7) * DAY;
  const ranges = {
    'geçen hafta': [monday - 7 * DAY, monday],
    'bu hafta': [monday, Infinity],
    'bugün': [todayStart, Infinity],
    'dün': [todayStart - DAY, todayStart],
  };
  const phrase = Object.keys(ranges).find((p) => ` ${query} `.includes(` ${p} `));
  if (!phrase) return { text: query, from: 0, to: Infinity };
  const [from, to] = ranges[phrase];
  return { text: query.replace(phrase, ''), from, to };
}

function search(query) {
  const { text, from, to } = dateRange(lower(query));
  // Türkçe ekler yüzünden her kelimenin yalnızca ilk 4 harfine bakılır
  const words = text.split(/\s+/).filter((w) => w && !SKIP.includes(w)).map((w) => w.slice(0, 4));
  return cards.filter((c) => {
    const added = c.createdAt || c.touchedAt;
    const haystack = lower([c.title, c.reason, c.body, c.space, c.outcome || ''].join(' '));
    return added >= from && added < to && words.every((w) => haystack.includes(w));
  });
}

function doneNode(card) {
  const li = el('li', '', 'card');
  li.append(el('p', `${new Date(card.doneAt).toLocaleDateString('tr-TR')} · bitti`, 'meta'));
  li.append(el('h2', card.title), el('p', card.outcome));
  return li;
}

function render() {
  const space = activeSpace;
  const limit = Number($('#time-filter').value) || Infinity;
  const open = cards.filter((c) => !c.doneAt);

  // BOŞ VAKİT: süreye sığanlar, günü gelen ve en uzun süredir açılmayan önce
  const visible = open
    .filter((c) => (!space || c.space === space) && c.minutes <= limit)
    .sort((a, b) => a.due.localeCompare(b.due) || a.touchedAt - b.touchedAt);

  renderSummary(open);
  renderWeek(open);
  renderSpaces(open);
  const query = $('#search').value.trim();
  const shown = query ? search(query) : visible;
  $('#cards-view').classList.toggle('searching', Boolean(query));
  $('#card-list').replaceChildren(...shown.map((c) => (c.doneAt ? doneNode(c) : cardNode(c))));
  $('#empty').textContent = shown.length ? ''
    : query ? 'Aramana uyan kart yok.'
    : open.length ? 'Bu filtreye uyan kart yok.'
    : 'Henüz kart yok. İlk kartını + ile ekle.';

  const done = cards.filter((c) => c.doneAt).sort((a, b) => b.doneAt - a.doneAt);
  $('#timeline').replaceChildren(...done.map(doneNode));
  $('#timeline-empty').hidden = done.length > 0;
}

function formError(message) {
  $('#form-error').textContent = message;
  $('#form-error').hidden = !message;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  const title = data.title.trim();
  const reason = data.reason.trim();
  const file = data.file && data.file.size ? data.file : null;
  if (!title || !reason) return formError('Başlık ve sebep boş olamaz.');
  if (file && file.size > MAX_FILE) return formError('Belge 5 MB sınırını aşıyor. Daha küçük bir dosya seç.');
  formError('');

  const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
  if (file) {
    try {
      await saveFile(id, file);
    } catch {
      return formError('Belge kaydedilemedi. Tarayıcın izin vermiyor olabilir; belgesiz eklemeyi dene.');
    }
  }
  cards.push({
    id,
    fileName: file ? file.name : '',
    title, reason,
    body: data.body.trim(),
    space: data.space,
    minutes: Number(data.minutes),
    due: data.due,
    createdAt: Date.now(),
    touchedAt: Date.now(),
    snoozes: 0,
  });
  form.reset();
  setDefaultDate();
  activeSpace = '';
  $('#time-filter').value = '';
  $('#search').value = '';
  showView('cards');
  update();
});

// ANONİM MESAJ: yalnızca yazılan metin Web3Forms'a gönderilir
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
        subject: 'PocketVault: anonim mesaj',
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

function setDefaultDate() {
  form.elements.due.min = today();
  form.elements.due.value = today(3);
}

document.querySelectorAll('[data-view]').forEach((b) =>
  b.addEventListener('click', () => showView(b.dataset.view)));
$('#add-button').addEventListener('click', () => {
  showView('cards');
  showForm(true);
});
$('#cancel').addEventListener('click', () => showForm(false));
$('#search').addEventListener('input', render);
$('#time-filter').addEventListener('change', render);

setDefaultDate();
render();
