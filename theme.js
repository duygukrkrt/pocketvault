/* Saklıca: günün dört vaktine göre görünüm.
 * <head> içinde yüklenir ki sayfa ilk çizimde doğru renkte açılsın.
 * Hesaplar `now` (ms) alır ve Node'da test edilir; sayfaya dokunan kısım en alttadır. */
(function (root, factory) {
  const Theme = factory();
  if (typeof module === 'object' && module.exports) { module.exports = Theme; return; }
  root.Theme = Theme;
  Theme.start();
})(typeof self !== 'undefined' ? self : this, function () {
  const KEY = 'pocketvault.theme';   // kartlardan ayrı durur
  // Vakitlerin başladığı saatler; ilk başlangıçtan önce akşam sürer
  const TIMES = [[5, 'dawn'], [7, 'day'], [17, 'sunset'], [19, 'evening']];
  const CHOICES = ['auto', ...TIMES.map(([, name]) => name)];
  const BAR_COLORS = { dawn: '#B9D0EA', day: '#8FCDF6', sunset: '#FFD693', evening: '#121A33' };   // telefonun durum çubuğu
  const SHIFT_MS = 2000;   // uygulama açıkken bir vakitten ötekine geçiş süresi

  const cleanChoice = (value) => (CHOICES.includes(value) ? value : 'auto');

  // Seçim "auto" ise cihazın saati karar verir.
  function resolve(choice, now) {
    if (choice !== 'auto') return choice;
    const hour = new Date(now).getHours();
    return TIMES.reduce((name, [start, next]) => (hour >= start ? next : name), 'evening');
  }

  // Bir sonraki vakte kalan süre (ms)
  function untilSwitch(now) {
    const next = new Date(now);
    const [start] = TIMES.find(([hour]) => hour > next.getHours()) || [];
    if (start === undefined) next.setDate(next.getDate() + 1);
    next.setHours(start === undefined ? TIMES[0][0] : start, 0, 0, 0);
    return next.getTime() - now;
  }

  /* ---------- Sayfa ---------- */

  let choice = 'auto';
  let timer = 0;
  let shiftTimer = 0;

  // Renk değişkenleri tarayıcıya renk olarak tanıtılınca bir vakitten ötekine yumuşakça geçebilir.
  // Desteklemeyen tarayıcıda renkler hemen değişir.
  const COLORS = [
    'ground-1', 'ground-2', 'ground-3', 'ground-4', 'ground-ink', 'ground-muted', 'ground-link', 'ground-line', 'ground-control',
    'surface', 'field', 'sand', 'mist', 'accent', 'accent-deep', 'accent-ink', 'highlight', 'highlight-ink', 'ink',
    'card-muted', 'card-line', 'card-control', 'card-control-ink', 'field-line', 'dust', 'warn', 'danger',
    'exam-bg', 'exam-ink', 'exam-urgent-ink', 'drawer', 'drawer-ink', 'drawer-on', 'drawer-on-ink', 'drawer-inside', 'peek', 'peek-back',
  ];
  function registerColors() {
    if (!window.CSS || !CSS.registerProperty) return;
    for (const name of COLORS) {
      try {
        CSS.registerProperty({ name: `--${name}`, syntax: '<color>', inherits: true, initialValue: 'transparent' });
      } catch { /* zaten tanıtılmış */ }
    }
  }

  function shift(root) {
    root.classList.add('theme-shift');
    root.style.transition = COLORS.map((name) => `--${name} ${SHIFT_MS}ms ease-in-out`).join();
    clearTimeout(shiftTimer);
    shiftTimer = setTimeout(() => endShift(root), SHIFT_MS + 100);
  }

  function endShift(root) {
    clearTimeout(shiftTimer);
    root.classList.remove('theme-shift');
    root.style.transition = '';
  }

  // soft: vakit uygulama açıkken değişti. Hareketi azaltma açıksa renkler hemen değişir.
  function apply({ soft = false } = {}) {
    const now = Date.now();
    const theme = resolve(choice, now);
    const root = document.documentElement;
    if (root.dataset.theme !== theme) {
      if (soft && !matchMedia('(prefers-reduced-motion: reduce)').matches) shift(root); else endShift(root);
    }
    root.dataset.theme = theme;
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.content = BAR_COLORS[theme];
    clearTimeout(timer);
    if (choice === 'auto') timer = setTimeout(() => apply({ soft: true }), untilSwitch(now) + 500);
  }

  // Seçimi kaydeder ve hemen uygular. Depolama kapalıysa yalnızca bu oturumda geçerli olur.
  function set(value) {
    choice = cleanChoice(value);
    try { localStorage.setItem(KEY, choice); } catch { /* yoksay */ }
    apply();
  }

  function start() {
    try { choice = cleanChoice(localStorage.getItem(KEY)); } catch { /* yoksay */ }
    registerColors();
    apply();
    // Telefon uykudayken zamanlayıcı durur; uygulamaya dönünce saate yeniden bakılır
    document.addEventListener('visibilitychange', () => { if (!document.hidden) apply({ soft: true }); });
  }

  return { resolve, untilSwitch, cleanChoice, set, start, get choice() { return choice; } };
});
