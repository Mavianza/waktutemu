'use strict';

const Schedule = (() => {
  const offsets = Object.freeze({ WIB: 420, WITA: 480, WIT: 540 });
  const dayMs = 86400000;
  const encoder = new TextEncoder();

  function dateValue(date) {
    if (typeof date !== 'string' || !/^(20\d{2}|2100)-\d\d-\d\d$/.test(date)) {
      throw new Error('Tanggal harus berada pada tahun 2000–2100.');
    }
    const ms = Date.parse(date + 'T00:00:00Z');
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== date) {
      throw new Error('Tanggal awal tidak valid.');
    }
    return ms;
  }

  function dates(start) {
    const first = dateValue(start);
    return Array.from({ length: 7 }, (_, i) => new Date(first + i * dayMs).toISOString().slice(0, 10));
  }

  function word(value, limit, label) {
    if (typeof value !== 'string' || !value.trim() || [...value.trim()].length > limit ||
        /[\u0000-\u001f\u007f-\u009f\uD800-\uDFFF]/u.test(value)) {
      throw new Error(label + ' harus berupa teks satu baris, maksimal ' + limit + ' karakter.');
    }
    return value.trim();
  }

  function valid(data) {
    if (!data || data.version !== 1 || !Array.isArray(data.members) || data.members.length > 12 ||
        typeof data.id !== 'string' || !/^[0-9a-f]{24}$/.test(data.id)) {
      throw new Error('Format rencana tidak dikenal, atau peserta melebihi 12 orang.');
    }
    const title = word(data.title, 80, 'Judul rapat');
    const week = dates(data.start);
    if (data.start > "2100-12-25") throw new Error("Periode harus selesai sebelum 2101.");
    if (typeof data.zone !== 'string' || !Object.hasOwn(offsets, data.zone)) throw new Error('Pilih WIB, WITA, atau WIT.');
    if (!Number.isInteger(data.duration) || data.duration < 15 || data.duration > 180 || data.duration % 15) {
      throw new Error('Pilih durasi 15–180 menit dalam kelipatan 15.');
    }
    const names = new Set();
    const members = [];
    for (const row of data.members) {
      if (!row || typeof row.required !== 'boolean' || !Array.isArray(row.windows) || row.windows.length > 16) {
        throw new Error('Setiap peserta memerlukan jenis kehadiran dan maksimal 16 rentang.');
      }
      const name = word(row.name, 36, 'Nama peserta');
      const key = name.toLocaleLowerCase('id-ID');
      if (names.has(key)) throw new Error('Nama peserta harus berbeda.');
      names.add(key);
      const windows = [];
      for (const w of row.windows) {
        if (!w || !week.includes(w.date) || !Number.isInteger(w.from) || !Number.isInteger(w.to) ||
            w.from < 0 || w.to > 1439 || w.from >= w.to) {
          throw new Error('Jadwal ' + name + ' harus berada dalam periode ini, dengan jam akhir lebih besar dari jam mulai.');
        }
        windows.push({ date: w.date, from: w.from, to: w.to });
      }
      windows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || a.from - b.from || a.to - b.to);
      members.push({ name, required: row.required, windows });
    }
    return { version: 1, id: data.id, title, start: data.start, duration: data.duration, zone: data.zone, members };
  }

  function merge(windows) {
    const grouped = new Map();
    for (const range of windows) {
      if (!grouped.has(range.date)) grouped.set(range.date, []);
      const day = grouped.get(range.date);
      const tail = day.at(-1);
      if (tail && tail.to >= range.from) tail.to = Math.max(tail.to, range.to);
      else day.push({ from: range.from, to: range.to });
    }
    return grouped;
  }

  function proposals(input) {
    const data = valid(input);
    const indexes = data.members.map(m => merge(m.windows));
    const fits = [], misses = [];
    for (const date of dates(data.start)) {
      for (let from = 0; from + data.duration <= 1439; from += 15) {
        const to = from + data.duration;
        const available = [], absent = [], missingRequired = [];
        // A meeting must fit entirely inside the union of a person's windows.
        indexes.forEach((index, i) => {
          const row = data.members[i];
          if (index.get(date)?.some(w => w.from <= from && to <= w.to)) available.push(row.name);
          else {
            absent.push(row.name);
            if (row.required) missingRequired.push(row.name);
          }
        });
        if (!available.length) continue;
        const slot = { date, from, to, available, absent, missingRequired };
        (missingRequired.length ? misses : fits).push(slot);
      }
    }
    const compare = (a, b) => a.missingRequired.length - b.missingRequired.length ||
      b.available.length - a.available.length || (a.date < b.date ? -1 : a.date > b.date ? 1 : a.from - b.from);
    return { fits: fits.sort(compare), misses: misses.sort(compare) };
  }

  function icalDate(ms) {
    return new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
  }

  function fold(line) {
    const out = [];
    let part = '', bytes = 0;
    for (const char of line) {
      const size = encoder.encode(char).length;
      if (bytes + size > 75) {
        out.push(part);
        part = ' ';
        bytes = 1;
      }
      part += char;
      bytes += size;
    }
    return out.concat(part).join('\r\n');
  }

  function calendar(input, selection, generatedAt) {
    const data = valid(input);
    const found = proposals(data).fits.find(slot => slot.date === selection.date && slot.from === selection.from);
    if (!found) throw new Error('Pilihan sudah tidak memenuhi kehadiran wajib.');
    const unix = minute => dateValue(found.date) + (minute - offsets[data.zone]) * 60000;
    const safe = data.title.replace(/[\\,;]/g, char => '\\' + char);
    const id = [data.id, found.date, found.from, data.duration, data.zone].join('-');
    return [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//WaktuTemu//Rapat Kelompok//ID', 'BEGIN:VEVENT',
      'UID:' + id + '@waktutemu.local', 'DTSTAMP:' + icalDate(generatedAt), 'SUMMARY:' + safe,
      'DTSTART:' + icalDate(unix(found.from)), 'DTEND:' + icalDate(unix(found.to)),
      'END:VEVENT', 'END:VCALENDAR'
    ].map(fold).join('\r\n') + '\r\n';
  }

  return Object.freeze({ dates, valid, proposals, calendar });
})();
if (typeof module !== 'undefined') module.exports = Schedule;
