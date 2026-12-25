const test = require('node:test');
const assert = require('node:assert/strict');
const Theme = require('../theme.js');

const at = (h, m = 0, s = 0) => new Date(2026, 11, 15, h, m, s).getTime();
const HOUR = 60 * 60 * 1000;

test('otomatik görünüm: dört vaktin sınırları', () => {
  for (const [h, m, expected] of [
    [0, 0, 'evening'], [4, 59, 'evening'], [5, 0, 'dawn'], [6, 59, 'dawn'], [7, 0, 'day'],
    [16, 59, 'day'], [17, 0, 'sunset'], [18, 59, 'sunset'], [19, 0, 'evening'], [23, 59, 'evening'],
  ]) assert.equal(Theme.resolve('auto', at(h, m)), expected, `${h}:${m}`);
});

test('elle seçilen görünüm saate bakmaz', () => {
  for (const name of ['dawn', 'day', 'sunset', 'evening']) assert.equal(Theme.resolve(name, at(12)), name);
  assert.equal(Theme.resolve('day', at(23)), 'day');
});

test('sıradaki vakte kalan süre', () => {
  assert.equal(Theme.untilSwitch(at(4)), HOUR);
  assert.equal(Theme.untilSwitch(at(5)), 2 * HOUR);
  assert.equal(Theme.untilSwitch(at(7)), 10 * HOUR);
  assert.equal(Theme.untilSwitch(at(18, 30)), HOUR / 2);
  assert.equal(Theme.untilSwitch(at(19)), 10 * HOUR);
  assert.equal(Theme.untilSwitch(at(23)), 6 * HOUR);
});

test('önceki sürümde kaydedilen seçimler geçerli kalır', () => {
  for (const value of ['auto', 'day', 'evening']) assert.equal(Theme.cleanChoice(value), value);
});

test('tanınmayan kayıt otomatik sayılır', () => {
  for (const value of [null, undefined, '', 'mor', 'Day']) assert.equal(Theme.cleanChoice(value), 'auto');
  assert.equal(Theme.cleanChoice('evening'), 'evening');
});
