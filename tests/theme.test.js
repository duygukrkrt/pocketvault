const test = require('node:test');
const assert = require('node:assert/strict');
const Theme = require('../theme.js');

const at = (h, m = 0, s = 0) => new Date(2026, 11, 15, h, m, s).getTime();
const HOUR = 60 * 60 * 1000;

test('otomatik görünüm: 07.00-19.00 arası gündüz, dışı akşam', () => {
  assert.equal(Theme.resolve('auto', at(6, 59, 59)), 'evening');
  assert.equal(Theme.resolve('auto', at(7)), 'day');
  assert.equal(Theme.resolve('auto', at(18, 59, 59)), 'day');
  assert.equal(Theme.resolve('auto', at(19)), 'evening');
  assert.equal(Theme.resolve('auto', at(0)), 'evening');
});

test('elle seçilen görünüm saate bakmaz', () => {
  assert.equal(Theme.resolve('day', at(23)), 'day');
  assert.equal(Theme.resolve('evening', at(12)), 'evening');
});

test('sıradaki değişime kalan süre', () => {
  assert.equal(Theme.untilSwitch(at(6)), HOUR);
  assert.equal(Theme.untilSwitch(at(7)), 12 * HOUR);
  assert.equal(Theme.untilSwitch(at(18, 30)), HOUR / 2);
  assert.equal(Theme.untilSwitch(at(19)), 12 * HOUR);
  assert.equal(Theme.untilSwitch(at(23)), 8 * HOUR);
});

test('tanınmayan kayıt otomatik sayılır', () => {
  for (const value of [null, undefined, '', 'mor', 'Day']) assert.equal(Theme.cleanChoice(value), 'auto');
  assert.equal(Theme.cleanChoice('evening'), 'evening');
});
