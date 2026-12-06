const assert = require('node:assert/strict');
const { test } = require('node:test');
const { dates, valid, proposals, calendar } = require('../src/core.js');

const day = '2026-12-08';
const range = (from, to, date = day) => ({ date, from, to });
const person = (name, required, ...windows) => ({ name, required, windows });
const plan = (members, extras = {}) => ({ version: 1, id: 'f'.repeat(24), title: 'Reviu tugas', start: day,
  duration: 30, zone: 'WITA', members, ...extras });

test('jumlah peserta lalu waktu menentukan urutan, dan bentrok wajib terpisah', () => {
  const data = plan([person('A', true, range(540, 720)), person('B', true, range(570, 630)),
    person('C', false, range(600, 715))]);
  const { fits, misses } = proposals(data);
  assert.deepEqual(fits.map(x => x.from), [600, 570, 585]);
  assert.deepEqual(fits[0].available, ['A', 'B', 'C']);
  assert.ok(misses.every(x => x.missingRequired.includes('B')));
  assert.deepEqual(proposals(data), proposals(valid(data)));
});

test('rentang tumpang tindih dan bersebelahan digabung, tetapi celah satu menit tetap ditolak', () => {
  const collection = intervals => proposals(plan([person('A', true, ...intervals)])).fits.map(s => s.from);
  assert.deepEqual(collection([range(558, 570), range(570, 587), range(540, 560)]), [540, 555]);
  assert.deepEqual(collection([range(540, 554), range(555, 570)]), []);
});

test('tanggal lintas bulan valid, tanggal mustahil dan rentang terbalik ditolak', () => {
  assert.deepEqual(dates('2028-02-27').slice(0, 5),
    ['2028-02-27', '2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02']);
  assert.throws(() => dates('2026-02-29'), /Tanggal/);
  assert.throws(() => valid(plan([person('A', true, range(60, 45))])), /jam akhir/);
  assert.throws(() => valid(plan([person('A', true), person('a', false)])), /berbeda/);
  assert.throws(() => valid(plan([], { zone: [] })), /WIB/);
});

test('iCalendar menggeser tanggal ke UTC, melipat Unicode tanpa potong byte, dan meloloskan koma', () => {
  const title = '💻'.repeat(40) + ', sesi;1';
  const data = plan([person('A', true, range(30, 60))], { title });
  const stamp = Date.UTC(2026, 11, 7, 18);
  const first = calendar(data, { date: day, from: 30 }, stamp);
  assert.match(first, /DTSTART:20261207T163000Z\r\nDTEND:20261207T170000Z/);
  assert.match(first, /DTSTAMP:20261207T180000Z/);
  assert.ok(first.split('\r\n').every(x => Buffer.byteLength(x) <= 75));
  assert.ok(first.replaceAll('\r\n ', '').includes('SUMMARY:' + title.replace(',', '\\,').replace(';', '\\;')));
  assert.equal(first, calendar(data, { date: day, from: 30 }, stamp));
});

test('waktu yang kehilangan peserta wajib tidak bisa diekspor', () => {
  const data = plan([person('A', true, range(540, 600)), person('B', true)]);
  assert.equal(proposals(data).fits.length, 0);
  assert.throws(() => calendar(data, { date: day, from: 540 }, 0), /kehadiran wajib/);
});

test('40 pola rentang cocok dengan pencarian independen per menit', () => {
  let seed = 193;
  const rand = n => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 9) % n;
  for (let trial = 0; trial < 40; trial++) {
    const members = ['A', 'B', 'C'].map((name, i) => person(name, i < 2, ...Array.from({ length: 7 }, () => {
      const from = 480 + rand(145);
      return range(from, from + 1 + rand(130));
    })));
    const data = plan(members, { duration: 15 * (1 + rand(6)) });
    const { fits, misses } = proposals(data);
    const byStart = new Map(fits.concat(misses).map(slot => [slot.from, slot]));
    for (let start = 0; start + data.duration <= 1439; start += 15) {
      const presence = members.filter(member => Array.from({ length: data.duration }, (_, i) => start + i).every(
        min => member.windows.some(w => w.from <= min && min < w.to)));
      assert.deepEqual(byStart.get(start)?.available ?? [], presence.map(member => member.name));
    }
  }
});
