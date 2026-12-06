'use strict';

(() => {
  const by = id => document.getElementById(id);
  const storage = 'waktutemu.plan.v1';
  const uid = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
  const pretty = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
  const prettyDate = date => pretty.format(Date.parse(date + 'T00:00:00Z'));
  const clock = n => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  const minutes = value => {
    if (!/^\d\d:\d\d$/.test(value)) return Number.NaN;
    const [hour, min] = value.split(':').map(Number);
    return hour * 60 + min;
  };
  const titleOf = { WIB: 'WIB · UTC+7', WITA: 'WITA · UTC+8', WIT: 'WIT · UTC+9' };
  const base = { version: 1, id: uid(), title: 'Rapat kelompok',
    start: new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10), duration: 30, zone: 'WITA', members: [] };
  let state = Schedule.valid(base), result, personIndex = -1, limit = 8, dirty = false;
  let generation = 0;

  function el(tag, content, className) {
    const item = document.createElement(tag);
    if (content !== undefined) item.textContent = content;
    if (className) item.className = className;
    return item;
  }

  function option(value, label) {
    const node = el('option', label);
    node.value = value;
    return node;
  }

  function notice(message = '', error = false) {
    by('notice').textContent = message;
    by('notice').dataset.error = String(error);
  }

  function updateDirty() {
    const fields = ['title', 'start', 'duration', 'zone'];
    dirty = fields.some(f => by(f).value !== String(state[f]));
    by('pending').hidden = !dirty;
    by('add').disabled = dirty || state.members.length >= 12;
    for (const button of by('member-list').querySelectorAll('button')) button.disabled = dirty;
    for (const button of by("slots").querySelectorAll("button")) button.disabled = dirty;
  }

  function commit(candidate, message) {
    const checked = Schedule.valid(candidate);
    state = checked;
    generation++;
    try {
      localStorage.setItem(storage, JSON.stringify(checked));
      notice(message);
    } catch {
      notice(message + ' Browser tidak dapat menyimpan. Unduh JSON sebelum menutup halaman.', true);
    }
    limit = 8;
    render();
  }

  function render() {
    const week = Schedule.dates(state.start);
    const oldFilter = by('filter').value;
    for (const id of ['title', 'start', 'duration', 'zone']) by(id).value = state[id];
    by('filter').replaceChildren(option('', 'Semua tanggal'), ...week.map(date => option(date, prettyDate(date))));
    if (week.includes(oldFilter)) by('filter').value = oldFilter;
    by('member-count').textContent = '· ' + state.members.length;
    by('member-empty').hidden = state.members.length > 0;
    by('member-list').replaceChildren(...state.members.map((person, index) => {
      const row = el('li');
      const button = el('button', undefined, 'member');
      button.type = 'button';
      button.append(el('span', person.name), el('small', (person.required ? 'Wajib' : 'Opsional') + ' · ' + person.windows.length + ' rentang'));
      button.addEventListener('click', () => openPerson(index));
      row.append(button);
      return row;
    }));
    updateDirty();
    result = Schedule.proposals(state);
    by('result-zone').textContent = titleOf[state.zone];
    by('result-meta').textContent = state.duration + ' menit · awal tiap 15 menit · ' + prettyDate(week[0]) + ' – ' + prettyDate(week.at(-1)) +
      ' · ' + result.fits.length + ' pilihan cocok';
    by('filters').hidden = !state.members.length;
    renderResults();
  }

  function renderResults() {
    const date = by('filter').value;
    const candidates = by('near').checked ? result.fits.concat(result.misses) : result.fits;
    const filtered = date ? candidates.filter(slot => slot.date === date) : candidates;
    by('empty').hidden = filtered.length !== 0;
    by('empty-title').textContent = state.members.length ? 'Belum ada waktu yang cocok' : 'Belum ada peserta';
    by('empty-detail').textContent = state.members.length
      ? 'Tambah jam kosong, kurangi durasi, atau tinjau opsi bentrok.'
      : 'Tambahkan jam kosong peserta atau muat contoh fiktif.';
    by('slots').replaceChildren(...filtered.slice(0, limit).map(slot => {
      const row = el('li', undefined, 'slot');
      const conflict = slot.missingRequired.length > 0;
      row.dataset.conflict = String(conflict);
      const info = el('div');
      info.append(el('small', prettyDate(slot.date)), el('div', clock(slot.from) + '–' + clock(slot.to), 'slot-time'));
      const summary = el('div');
      summary.append(el('strong', slot.available.length + '/' + state.members.length + ' tersedia'),
        el('p', 'Bisa hadir: ' + slot.available.join(', ')));
      if (conflict) summary.append(el('p', 'Wajib bentrok: ' + slot.missingRequired.join(', '), 'conflict'));
      else if (slot.absent.length) summary.append(el('p', 'Opsional bentrok: ' + slot.absent.join(', ')));
      row.append(info, summary);
      if (!conflict) {
        const action = el('button', 'Unduh .ics', 'primary');
        action.type = 'button';
        action.disabled = dirty;
        action.addEventListener('click', () => {
          try {
            download(Schedule.calendar(state, slot, Date.now()), 'waktutemu.ics', 'text/calendar;charset=utf-8');
            notice('Opsi ' + prettyDate(slot.date) + ' pukul ' + clock(slot.from) + ' ' + state.zone + ' diekspor.');
          } catch (error) {
            notice(error.message, true);
          }
        });
        row.append(action);
      }
      return row;
    }));
    by('pager').hidden = filtered.length <= limit;
  }

  function download(text, name, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const anchor = el('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function windowRow(entry) {
    const row = el('div', undefined, 'range');
    const date = el('select');
    const planDates = Schedule.dates(state.start);
    date.replaceChildren(...planDates.map(day => option(day, prettyDate(day))));
    date.value = entry?.date ?? state.start;
    const from = el('input'), to = el('input');
    from.type = to.type = 'time';
    from.value = entry ? clock(entry.from) : '09:00';
    to.value = entry ? clock(entry.to) : '10:00';
    for (const [text, field] of [['Tanggal', date], ['Mulai', from], ['Sampai', to]]) {
      const label = el('label', text);
      label.append(field);
      row.append(label);
    }
    const remove = el('button', 'Hapus', 'quiet warn');
    remove.type = 'button';
    remove.setAttribute('aria-label', 'Hapus rentang ini');
    remove.addEventListener('click', () => { row.remove(); updateWindows(); by('add-window').focus(); });
    row.append(remove);
    return row;
  }

  function updateWindows() {
    const count = by('windows').children.length;
    by('add-window').disabled = count >= 16;
    by('window-help').textContent = !count ? 'Tanpa rentang, peserta dianggap belum tersedia.' :
      count + ' dari 16 rentang · semua jam mengikuti ' + state.zone + '.';
  }

  function openPerson(index) {
    if (dirty) return;
    personIndex = index;
    const person = state.members[index];
    by('person-title').textContent = person ? 'Ubah peserta' : 'Tambah peserta';
    by('person-name').value = person?.name ?? '';
    by('required').checked = person?.required ?? true;
    by('form-error').hidden = true;
    by('remove-person').hidden = !person;
    by('windows').replaceChildren(...(person ? person.windows.map(windowRow) : [windowRow()]));
    updateWindows();
    by('person').showModal();
    by('person-name').focus();
  }

  by('duration').replaceChildren(...Array.from({ length: 12 }, (_, i) => option(15 * (i + 1), 15 * (i + 1) + ' menit')));
  by('plan').addEventListener('input', updateDirty);
  by('plan').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const start = by('start').value;
      const dates = Schedule.dates(start);
      const updated = { ...state, title: by('title').value, start, duration: Number(by('duration').value), zone: by('zone').value,
        members: state.members.map(m => ({ ...m, windows: m.windows.filter(w => dates.includes(w.date)) })) };
      const removed = state.members.reduce((sum, m, i) => sum + m.windows.length - updated.members[i].windows.length, 0);
      const validated = Schedule.valid(updated);
      if (removed && !confirm('Tanggal baru akan membuang ' + removed + ' rentang di luar periode. Lanjutkan?')) return;
      commit(validated, 'Rencana diterapkan.');
    } catch (error) {
      notice(error.message, true);
    }
  });
  by('add').addEventListener('click', () => openPerson(-1));
  by('add-window').addEventListener('click', () => {
    const row = windowRow();
    by('windows').append(row);
    updateWindows();
    row.querySelector('select').focus();
  });
  by('cancel').addEventListener('click', () => by('person').close());
  by('person-form').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const windows = [...by('windows').children].map(row => {
        const [from, to] = row.querySelectorAll('input');
        return { date: row.querySelector('select').value, from: minutes(from.value), to: minutes(to.value) };
      });
      const member = { name: by('person-name').value, required: by('required').checked, windows };
      const members = state.members.slice();
      if (personIndex < 0) members.push(member);
      else members[personIndex] = member;
      commit({ ...state, members }, 'Jam tersedia disimpan.');
      by('person').close();
      by('add').focus();
    } catch (error) {
      by('form-error').textContent = error.message;
      by('form-error').hidden = false;
    }
  });
  by('remove-person').addEventListener('click', () => {
    if (personIndex < 0 || !confirm('Hapus peserta ini dan ketersediaannya?')) return;
    const members = state.members.filter((_, i) => i !== personIndex);
    commit({ ...state, members }, 'Peserta dihapus.');
    by('person').close();
    by('add').focus();
  });

  by('example').addEventListener('click', () => {
    if ((dirty || state.members.length) && !confirm('Ganti rencana saat ini dengan contoh fiktif?')) return;
    const start = '2026-12-08', next = '2026-12-09';
    const span = (date, from, to) => ({ date, from, to });
    commit({ ...state, id: uid(), title: 'Reviu tugas kelompok', start, duration: 30, zone: 'WITA', members: [
      { name: 'Rani', required: true, windows: [span(start, 540, 660), span(next, 960, 1020)] },
      { name: 'Dimas', required: true, windows: [span(start, 570, 630), span(next, 990, 1080)] },
      { name: 'Sari', required: false, windows: [span(start, 600, 660)] }
    ] }, 'Contoh fiktif dimuat. Semua jam memakai WITA.');
  });
  by('restore').addEventListener('click', () => by('file').click());
  by('backup').addEventListener('click', () => download(JSON.stringify(state, null, 2) + '\n', 'waktutemu.json', 'application/json'));
  by('file').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const expected = generation;
    try {
      if (file.size > 64 * 1024) throw new Error('Cadangan melebihi 64 KiB.');
      const next = Schedule.valid(JSON.parse(await file.text()));
      if (expected !== generation) throw new Error('Rencana berubah selama pembacaan. Pilih ulang cadangan.');
      if ((dirty || state.members.length) && !confirm('Ganti rencana saat ini dengan isi cadangan?')) return;
      commit(next, 'Cadangan dipulihkan.');
    } catch (error) {
      notice('Cadangan ditolak. ' + (error instanceof SyntaxError ? 'Berkas bukan JSON yang valid.' : error.message), true);
    }
  });
  for (const id of ['filter', 'near']) by(id).addEventListener('change', () => { limit = 8; renderResults(); });
  by('more').addEventListener('click', () => { limit += 8; renderResults(); });

  try {
    const saved = localStorage.getItem(storage);
    if (saved) state = Schedule.valid(JSON.parse(saved));
  } catch {
    notice('Simpanan tidak terbaca. Muat cadangan JSON atau buat rencana baru.', true);
  }
  render();
})();
