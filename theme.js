/* Saklıca: gündüz ve akşam görünümü.
 * <head> içinde yüklenir ki sayfa ilk çizimde doğru renkte açılsın.
 * Hesaplar `now` (ms) alır ve Node'da test edilir; sayfaya dokunan kısım en alttadır. */
(function (root, factory) {
  const Theme = factory();
  if (typeof module === 'object' && module.exports) { module.exports = Theme; return; }
  root.Theme = Theme;
  Theme.start();
})(typeof self !== 'undefined' ? self : this, function () {
  const KEY = 'pocketvault.theme';   // kartlardan ayrı durur
  const CHOICES = ['auto', 'day', 'evening'];
  const DAY_START = 7;       // 07.00'de gündüz
  const EVENING_START = 19;  // 19.00'da akşam
  const BAR_COLORS = { day: '#F6F0E2', evening: '#121A33' };   // telefonun durum çubuğu

  const cleanChoice = (value) => (CHOICES.includes(value) ? value : 'auto');

  // Seçim "auto" ise cihazın saati karar verir.
  function resolve(choice, now) {
    if (choice === 'day' || choice === 'evening') return choice;
    const hour = new Date(now).getHours();
    return hour >= DAY_START && hour < EVENING_START ? 'day' : 'evening';
  }

  // Bir sonraki 07.00 ya da 19.00'a kalan süre (ms)
  function untilSwitch(now) {
    const next = new Date(now);
    const hour = next.getHours();
    if (hour >= EVENING_START) next.setDate(next.getDate() + 1);
    next.setHours(hour >= DAY_START && hour < EVENING_START ? EVENING_START : DAY_START, 0, 0, 0);
    return next.getTime() - now;
  }

  /* ---------- Sayfa ---------- */

  let choice = 'auto';
  let timer = 0;

  function apply() {
    const now = Date.now();
    const theme = resolve(choice, now);
    document.documentElement.dataset.theme = theme;
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.content = BAR_COLORS[theme];
    clearTimeout(timer);
    if (choice === 'auto') timer = setTimeout(apply, untilSwitch(now) + 500);
  }

  // Seçimi kaydeder ve hemen uygular. Depolama kapalıysa yalnızca bu oturumda geçerli olur.
  function set(value) {
    choice = cleanChoice(value);
    try { localStorage.setItem(KEY, choice); } catch { /* yoksay */ }
    apply();
  }

  function start() {
    try { choice = cleanChoice(localStorage.getItem(KEY)); } catch { /* yoksay */ }
    apply();
    // Telefon uykudayken zamanlayıcı durur; uygulamaya dönünce saate yeniden bakılır
    document.addEventListener('visibilitychange', () => { if (!document.hidden) apply(); });
  }

  return { resolve, untilSwitch, cleanChoice, set, start, get choice() { return choice; } };
});
