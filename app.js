(function () {
  'use strict';

  const SAP = (window.SAP = window.SAP || {});

  let expandedStudentId = null;
  let photoUploadTargetId = null;

  function toast(msg, type) {
    const host = document.getElementById('toast-container');
    if (!host) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 2700);
  }

  function openModal(title, bodyEl, buttons) {
    const backdrop = document.getElementById('modal-backdrop');
    document.getElementById('modal-title').textContent = title;
    const body = document.getElementById('modal-body');
    const footer = document.getElementById('modal-footer');
    body.innerHTML = '';
    footer.innerHTML = '';
    body.appendChild(bodyEl);
    buttons.forEach(b => {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (b.primary ? 'btn-primary' : 'btn-ghost');
      btn.textContent = b.label;
      btn.addEventListener('click', () => {
        const res = b.onClick ? b.onClick() : true;
        if (res !== false) closeModal();
      });
      footer.appendChild(btn);
    });
    backdrop.classList.remove('hidden');
  }

  function closeModal() {
    document.getElementById('modal-backdrop').classList.add('hidden');
  }

  function promptModal(title, placeholder, initialVal, onConfirm) {
    const wrap = document.createElement('div');
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = placeholder || '';
    input.value = initialVal || '';
    wrap.appendChild(input);
    openModal(title, wrap, [
      { label: 'Abbrechen' },
      {
        label: 'Speichern',
        primary: true,
        onClick() {
          const val = input.value.trim();
          if (!val) return false;
          onConfirm(val);
        }
      }
    ]);
    setTimeout(() => { input.focus(); input.select(); }, 30);
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const val = input.value.trim();
        if (val) { onConfirm(val); closeModal(); }
      }
    });
  }

  function renderClassSelect() {
    const sel = document.getElementById('class-select');
    sel.innerHTML = '';
    SAP.state.classes.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name;
      if (c.id === SAP.state.activeClassId) opt.selected = true;
      sel.appendChild(opt);
    });
    document.getElementById('btn-class-del').disabled = SAP.state.classes.length <= 1;
  }

  function renderStudentList() {
    const cls = SAP.store.getActiveClass();
    const listEl = document.getElementById('student-list');
    const query = (document.getElementById('input-student-search').value || '').trim().toLowerCase();
    const conflicts = SAP.store.evaluateConflicts(cls);

    const seatedSet = new Set();
    cls.desks.forEach(d => d.seats.forEach(id => { if (id) seatedSet.add(id); }));

    document.getElementById('student-count-badge').textContent = seatedSet.size + '/' + cls.students.length;

    const conflictCount = Object.keys(conflicts).length;
    const banner = document.getElementById('conflict-banner');
    if (conflictCount > 0) {
      banner.textContent = '⚠️ ' + conflictCount + ' Regel-Konflikt(e) markiert';
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }

    listEl.innerHTML = '';
    const filtered = cls.students.filter(s => !query || s.name.toLowerCase().includes(query));

    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'text-align:center;color:#66707f;padding:18px 8px;font-size:12px;';
      empty.textContent = cls.students.length ? 'Kein Kind gefunden.' : 'Noch keine Schüler:innen angelegt.';
      listEl.appendChild(empty);
      return;
    }

    filtered.forEach(st => {
      const isSeated = seatedSet.has(st.id);
      const hasConf = !!conflicts[st.id];
      const isExpanded = expandedStudentId === st.id;

      const card = document.createElement('div');
      card.className = 'student-card' + (!isSeated ? ' is-unseated' : '') + (hasConf ? ' has-conflict' : '');

      const row = document.createElement('div');
      row.className = 'student-row';
      row.draggable = true;
      row.addEventListener('dragstart', e => {
        e.dataTransfer.setData('text/plain', JSON.stringify({ studentId: st.id }));
        e.dataTransfer.effectAllowed = 'move';
      });

      // Klick auf Avatar = Einzelfoto hochladen
      const av = document.createElement('div');
      av.className = 'avatar-circle';
      av.style.background = st.color || '#2563eb';
      av.title = 'Klicken für eigenes Foto';
      if (st.photo) {
        const img = document.createElement('img');
        img.crossOrigin = 'anonymous';
        img.alt = st.name;
        img.src = st.photo;
        img.onerror = function () { av.innerHTML = ''; av.textContent = SAP.util.initials(st.name); };
        av.appendChild(img);
      } else {
        av.textContent = SAP.util.initials(st.name);
      }
      av.addEventListener('click', e => {
        e.stopPropagation();
        photoUploadTargetId = st.id;
        document.getElementById('file-photo-single').click();
      });

      const meta = document.createElement('div');
      meta.className = 'student-meta';
      const nm = document.createElement('div');
      nm.className = 'student-name';
      nm.textContent = st.name;
      nm.title = st.name;

      const sub = document.createElement('div');
      sub.className = 'student-sub';
      const dot = document.createElement('span');
      dot.className = 'status-dot' + (isSeated ? ' seated' : '');
      sub.appendChild(dot);

      const flags = [];
      if (st.posRule === 'front') flags.push('⭐');
      if (st.posRule === 'back') flags.push('🔽');
      if (st.partnerId) flags.push('💚');
      if (st.avoidId) flags.push('🚫');
      const txt = document.createElement('span');
      txt.textContent = (isSeated ? 'Platziert' : 'Frei') + (flags.length ? ' · ' + flags.join('') : '');
      sub.appendChild(txt);

      meta.appendChild(nm);
      meta.appendChild(sub);

      const acts = document.createElement('div');
      acts.className = 'student-actions';

      const btnPin = document.createElement('button');
      btnPin.className = 'tiny-btn' + (st.pinned ? ' pinned' : '');
      btnPin.textContent = '📌';
      btnPin.title = st.pinned ? 'Fixierung aufheben' : 'Platz fixieren';
      btnPin.addEventListener('click', e => {
        e.stopPropagation();
        SAP.store.pushUndo();
        st.pinned = !st.pinned;
        SAP.store.save();
        refreshAll();
      });

      const btnExp = document.createElement('button');
      btnExp.className = 'tiny-btn';
      btnExp.textContent = isExpanded ? '▴' : '▾';
      btnExp.title = 'Regeln bearbeiten';
      btnExp.addEventListener('click', e => {
        e.stopPropagation();
        expandedStudentId = isExpanded ? null : st.id;
        renderStudentList();
      });

      const btnDel = document.createElement('button');
      btnDel.className = 'tiny-btn';
      btnDel.textContent = '×';
      btnDel.title = 'Kind löschen';
      btnDel.addEventListener('click', e => {
        e.stopPropagation();
        SAP.store.deleteStudent(st.id);
        refreshAll();
      });

      acts.appendChild(btnPin);
      acts.appendChild(btnExp);
      acts.appendChild(btnDel);

      row.appendChild(av);
      row.appendChild(meta);
      row.appendChild(acts);
      card.appendChild(row);

      if (isExpanded) {
        const rules = document.createElement('div');
        rules.className = 'student-rules';

        const selPos = document.createElement('select');
        selPos.className = 'rule-select';
        [
          ['any', 'Position: Egal'],
          ['front', 'Position: ⭐ Vorne'],
          ['back', 'Position: 🔽 Ganz hinten']
        ].forEach(([val, lbl]) => {
          const o = document.createElement('option');
          o.value = val; o.textContent = lbl;
          if (st.posRule === val) o.selected = true;
          selPos.appendChild(o);
        });
        selPos.addEventListener('change', () => {
          SAP.store.pushUndo();
          st.posRule = selPos.value;
          SAP.store.save();
          refreshAll();
        });

        const selPartner = document.createElement('select');
        selPartner.className = 'rule-select';
        selPartner.appendChild(new Option('💚 Partnerwunsch: Keiner', ''));
        cls.students.forEach(other => {
          if (other.id === st.id) return;
          const o = new Option('💚 ' + other.name, other.id);
          if (st.partnerId === other.id) o.selected = true;
          selPartner.appendChild(o);
        });
        selPartner.addEventListener('change', () => {
          SAP.store.pushUndo();
          st.partnerId = selPartner.value;
          if (st.avoidId === st.partnerId) st.avoidId = '';
          SAP.store.save();
          refreshAll();
        });

        const selAvoid = document.createElement('select');
        selAvoid.className = 'rule-select';
        selAvoid.appendChild(new Option('🚫 Trennen von: Niemandem', ''));
        cls.students.forEach(other => {
          if (other.id === st.id) return;
          const o = new Option('🚫 ' + other.name, other.id);
          if (st.avoidId === other.id) o.selected = true;
          selAvoid.appendChild(o);
        });
        selAvoid.addEventListener('change', () => {
          SAP.store.pushUndo();
          st.avoidId = selAvoid.value;
          if (st.partnerId === st.avoidId) st.partnerId = '';
          SAP.store.save();
          refreshAll();
        });

        rules.appendChild(selPos);
        rules.appendChild(selPartner);
        rules.appendChild(selAvoid);
        card.appendChild(rules);
      }

      listEl.appendChild(card);
    });
  }

  function syncUiState() {
    const cls = SAP.store.getActiveClass();
    const ui = SAP.state.ui;

    document.getElementById('app-shell').classList.toggle('sidebar-collapsed', !ui.sidebarOpen);

    const is3d = ui.mode === '3d';
    document.getElementById('view-2d').classList.toggle('hidden', is3d);
    document.getElementById('view-3d').classList.toggle('hidden', !is3d);
    document.getElementById('btn-mode-2d').classList.toggle('active', !is3d);
    document.getElementById('btn-mode-3d').classList.toggle('active', is3d);

    document.getElementById('btn-drag-desk').classList.toggle('active', ui.dragMode !== 'student');
    document.getElementById('btn-drag-student').classList.toggle('active', ui.dragMode === 'student');

    const perspBtn = document.getElementById('btn-view-perspective');
    perspBtn.textContent = ui.perspective === 'back' ? '👁 Lehrerblick' : '👁 Schülerblick';

    const tBtn = document.getElementById('btn-toggle-teacher');
    tBtn.style.borderColor = cls.teacherDesk.visible ? 'var(--primary)' : '';
    tBtn.style.color = cls.teacherDesk.visible ? 'var(--primary)' : '';

    document.getElementById('btn-undo').disabled = !SAP.store.canUndo();
    document.getElementById('btn-redo').disabled = !SAP.store.canRedo();

    // 3D Theme & Gaze Buttons
    ['warm', 'sage', 'scandi'].forEach(t => {
      const b = document.getElementById('btn-theme-' + t);
      if (b) b.classList.toggle('active', ui.theme3d === t);
    });
    const gazeBtn = document.getElementById('btn-gaze-toggle');
    if (gazeBtn) {
      gazeBtn.textContent = ui.gazeTarget === 'board' ? '👀 Blick: Tafel' : '👀 Blick: Lehrertisch';
    }
  }

  function refreshAll() {
    renderClassSelect();
    renderStudentList();
    syncUiState();
    if (SAP.planner2d) SAP.planner2d.render();
    if (SAP.scene3d && SAP.state.ui.mode === '3d') SAP.scene3d.rebuild();
  }

  function setupDropdowns() {
    const wraps = ['export-wrap', 'backup-wrap'].map(id => document.getElementById(id));
    wraps.forEach(wrap => {
      const btn = wrap.querySelector('button');
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const wasOpen = wrap.classList.contains('open');
        wraps.forEach(w => w.classList.remove('open'));
        if (!wasOpen) wrap.classList.add('open');
      });
    });
    document.addEventListener('click', () => wraps.forEach(w => w.classList.remove('open')));
  }

  function bindEvents() {
    setupDropdowns();
    document.getElementById('modal-close').addEventListener('click', closeModal);
    document.getElementById('modal-backdrop').addEventListener('click', e => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });

    // Sidebar Toggle
    document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
      SAP.state.ui.sidebarOpen = !SAP.state.ui.sidebarOpen;
      SAP.store.save();
      syncUiState();
      setTimeout(() => {
        if (SAP.state.ui.mode === '2d') SAP.planner2d.fitRoomToViewport();
        if (SAP.scene3d && SAP.state.ui.mode === '3d') SAP.scene3d.handleResize();
      }, 210);
    });

    // Klassen-Verwaltung
    document.getElementById('class-select').addEventListener('change', e => {
      SAP.state.activeClassId = e.target.value;
      SAP.store.save();
      SAP.planner2d.cancelSwap();
      refreshAll();
      if (SAP.state.ui.mode === '2d') SAP.planner2d.fitRoomToViewport();
      if (SAP.scene3d && SAP.state.ui.mode === '3d') SAP.scene3d.setCameraPreset('overview');
    });

    document.getElementById('btn-class-add').addEventListener('click', () => {
      promptModal('Neue Klasse anlegen', 'z. B. Klasse 3b', 'Klasse ' + (SAP.state.classes.length + 1), name => {
        SAP.store.pushUndo();
        const nc = SAP.store.createDefaultClass(name, false);
        SAP.state.classes.push(nc);
        SAP.state.activeClassId = nc.id;
        SAP.store.save();
        refreshAll();
        SAP.planner2d.fitRoomToViewport();
        toast('Klasse „' + name + '“ angelegt', 'success');
      });
    });

    document.getElementById('btn-class-dup').addEventListener('click', () => {
      const cur = SAP.store.getActiveClass();
      SAP.store.pushUndo();
      const copy = SAP.util.deepClone(cur);
      copy.id = SAP.util.uid('cls');
      copy.name = cur.name + ' (Kopie)';
      SAP.state.classes.push(copy);
      SAP.state.activeClassId = copy.id;
      SAP.store.save();
      refreshAll();
      toast('Klasse dupliziert', 'success');
    });

    document.getElementById('btn-class-rename').addEventListener('click', () => {
      const cur = SAP.store.getActiveClass();
      promptModal('Klasse umbenennen', 'Klassenname', cur.name, name => {
        SAP.store.pushUndo();
        cur.name = name;
        SAP.store.save();
        refreshAll();
      });
    });

    document.getElementById('btn-class-del').addEventListener('click', () => {
      if (SAP.state.classes.length <= 1) return;
      const cur = SAP.store.getActiveClass();
      const p = document.createElement('p');
      p.style.margin = '0';
      p.textContent = 'Soll „' + cur.name + '“ wirklich gelöscht werden?';
      openModal('Klasse löschen', p, [
        { label: 'Abbrechen' },
        {
          label: 'Löschen',
          primary: true,
          onClick() {
            SAP.store.pushUndo();
            SAP.state.classes = SAP.state.classes.filter(c => c.id !== cur.id);
            SAP.state.activeClassId = SAP.state.classes[0].id;
            SAP.store.save();
            refreshAll();
            toast('Klasse gelöscht');
          }
        }
      ]);
    });

    // 2D / 3D Umschalter
    document.getElementById('btn-mode-2d').addEventListener('click', () => {
      SAP.state.ui.mode = '2d';
      if (SAP.scene3d && SAP.scene3d.deactivate) SAP.scene3d.deactivate();
      SAP.store.save();
      syncUiState();
      SAP.planner2d.render();
      requestAnimationFrame(() => SAP.planner2d.fitRoomToViewport());
    });

    document.getElementById('btn-mode-3d').addEventListener('click', () => {
      SAP.state.ui.mode = '3d';
      SAP.store.save();
      syncUiState();
      if (SAP.scene3d) {
        SAP.scene3d.activate();
      }
    });

    // Undo / Redo
    document.getElementById('btn-undo').addEventListener('click', () => {
      if (SAP.store.undo()) { refreshAll(); toast('Rückgängig gemacht'); }
    });
    document.getElementById('btn-redo').addEventListener('click', () => {
      if (SAP.store.redo()) { refreshAll(); toast('Wiederhergestellt'); }
    });

    // Schüler hinzufügen & suchen
    document.getElementById('add-student-form').addEventListener('submit', e => {
      e.preventDefault();
      const inp = document.getElementById('input-student-name');
      if (SAP.store.addStudent(inp.value)) {
        inp.value = '';
        refreshAll();
      }
    });
    document.getElementById('input-student-search').addEventListener('input', renderStudentList);

    // Smart verteilen & Plätze leeren
    document.getElementById('btn-smart-distribute').addEventListener('click', () => {
      const conflicts = SAP.store.smartDistribute();
      SAP.planner2d.cancelSwap();
      refreshAll();
      toast(
        conflicts === 0 ? '✨ Optimal verteilt – 0 Konflikte!' : '✨ Verteilt (' + conflicts + ' Regel-Hinweis(e))',
        conflicts === 0 ? 'success' : 'warn'
      );
    });
    document.getElementById('btn-clear-seats').addEventListener('click', () => {
      SAP.store.clearAllSeats();
      SAP.planner2d.cancelSwap();
      refreshAll();
      toast('Alle nicht fixierten Plätze geleert');
    });

    // 2D Werkzeuge
    document.getElementById('btn-drag-desk').addEventListener('click', () => {
      SAP.state.ui.dragMode = 'desk';
      SAP.store.save();
      refreshAll();
    });
    document.getElementById('btn-drag-student').addEventListener('click', () => {
      SAP.state.ui.dragMode = 'student';
      SAP.store.save();
      SAP.planner2d.cancelSwap();
      refreshAll();
    });

    document.getElementById('btn-add-single').addEventListener('click', () => { SAP.store.addDesk('single'); refreshAll(); });
    document.getElementById('btn-add-double').addEventListener('click', () => { SAP.store.addDesk('double'); refreshAll(); });
    document.getElementById('btn-add-row3').addEventListener('click', () => { SAP.store.addDesk('row3'); refreshAll(); });

    document.getElementById('select-template').addEventListener('change', e => {
      if (!e.target.value) return;
      SAP.store.applyTemplate(e.target.value);
      e.target.value = '';
      refreshAll();
      toast('Vorlage angewendet', 'success');
    });

    document.getElementById('btn-toggle-teacher').addEventListener('click', () => {
      const cls = SAP.store.getActiveClass();
      SAP.store.pushUndo();
      cls.teacherDesk.visible = !cls.teacherDesk.visible;
      SAP.store.save();
      refreshAll();
    });

    document.getElementById('btn-view-perspective').addEventListener('click', () => {
      SAP.state.ui.perspective = SAP.state.ui.perspective === 'back' ? 'front' : 'back';
      SAP.store.save();
      refreshAll();
    });

    document.getElementById('select-room-preset').addEventListener('change', e => {
      if (!e.target.value) return;
      const [w, d] = e.target.value.split('x').map(Number);
      const cls = SAP.store.getActiveClass();
      SAP.store.pushUndo();
      cls.room.widthM = w;
      cls.room.depthM = d;
      SAP.store.save();
      e.target.value = '';
      refreshAll();
      SAP.planner2d.fitRoomToViewport();
    });

    document.getElementById('btn-room-reset').addEventListener('click', () => {
      const cls = SAP.store.getActiveClass();
      SAP.store.pushUndo();
      cls.room.widthM = 9.0;
      cls.room.depthM = 7.0;
      SAP.store.save();
      refreshAll();
      SAP.planner2d.fitRoomToViewport();
    });

    // Zoom
    document.getElementById('zoom-slider').addEventListener('input', e => SAP.planner2d.setZoom(Number(e.target.value) / 100));
    document.getElementById('btn-zoom-in').addEventListener('click', () => SAP.planner2d.setZoom(SAP.planner2d.getZoom() + 0.1));
    document.getElementById('btn-zoom-out').addEventListener('click', () => SAP.planner2d.setZoom(SAP.planner2d.getZoom() - 0.1));
    document.getElementById('btn-zoom-fit').addEventListener('click', () => SAP.planner2d.fitRoomToViewport());

    // CSV & Fotos
    document.getElementById('btn-csv-import').addEventListener('click', () => document.getElementById('file-csv-import').click());
    document.getElementById('file-csv-import').addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const count = SAP.store.importCSV(reader.result);
        refreshAll();
        toast(count + ' Schüler:innen importiert', 'success');
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.getElementById('file-photo-single').addEventListener('change', async e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file || !photoUploadTargetId) return;
      const cls = SAP.store.getActiveClass();
      const st = cls.students.find(s => s.id === photoUploadTargetId);
      if (!st) return;
      try {
        const dataUrl = await SAP.store.compressImageFile(file);
        SAP.store.pushUndo();
        st.photo = dataUrl;
        SAP.store.save();
        refreshAll();
        toast('Foto für ' + st.name + ' gespeichert', 'success');
      } catch (err) {
        toast('Foto konnte nicht verarbeitet werden', 'error');
      }
    });

    document.getElementById('btn-photos-batch').addEventListener('click', () => document.getElementById('file-photos-batch').click());
    document.getElementById('file-photos-batch').addEventListener('change', async e => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (!files.length) return;
      const cls = SAP.store.getActiveClass();
      let matched = 0;
      SAP.store.pushUndo();
      for (const f of files) {
        const base = f.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[_-]+/g, ' ').trim();
        const target = cls.students.find(s => {
          const full = s.name.toLowerCase();
          const first = SAP.util.firstName(s.name).toLowerCase();
          return base === full || base === first || full.includes(base) || base.includes(first);
        });
        if (target) {
          try {
            target.photo = await SAP.store.compressImageFile(f);
            matched++;
          } catch (_) {}
        }
      }
      SAP.store.save();
      refreshAll();
      toast(matched + ' Foto(s) automatisch zugeordnet', matched ? 'success' : 'warn');
    });

    // Export & Backup
    document.getElementById('btn-exp-pdf').addEventListener('click', () => SAP.exporter.exportPDF());
    document.getElementById('btn-exp-png').addEventListener('click', () => SAP.exporter.exportPNG());
    document.getElementById('btn-exp-print').addEventListener('click', () => SAP.exporter.printDirect());

    document.getElementById('btn-json-export').addEventListener('click', () => {
      const blob = new Blob([SAP.store.exportJSON()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sitzplatz_atelier_backup.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('JSON-Backup gespeichert', 'success');
    });

    document.getElementById('btn-json-import').addEventListener('click', () => document.getElementById('file-json-import').click());
    document.getElementById('file-json-import').addEventListener('change', e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          SAP.store.importJSON(reader.result);
          refreshAll();
          toast('JSON-Backup erfolgreich geladen', 'success');
        } catch (_) {
          toast('Ungültige JSON-Datei', 'error');
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('btn-demo-photos').addEventListener('click', () => {
      SAP.store.applyDemoPortraits();
      refreshAll();
      toast('CORS Demo-Porträts geladen', 'success');
    });

    document.getElementById('btn-clear-photos').addEventListener('click', () => {
      SAP.store.clearAllPhotos();
      refreshAll();
      toast('Alle Fotos entfernt');
    });

    document.getElementById('btn-reset-demo').addEventListener('click', () => {
      SAP.store.resetToDemo();
      SAP.planner2d.cancelSwap();
      refreshAll();
      SAP.planner2d.fitRoomToViewport();
      toast('Demo-Klasse mit Porträts wiederhergestellt', 'success');
    });

    // Tastenkürzel
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        closeModal();
        SAP.planner2d.cancelSwap();
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
        e.preventDefault();
        if (SAP.store.undo()) { refreshAll(); toast('Rückgängig'); }
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
        e.preventDefault();
        if (SAP.store.redo()) { refreshAll(); toast('Wiederhergestellt'); }
      }
    });

    // Automatisches Einklappen der Seitenleiste < 1050px
    window.addEventListener('resize', () => {
      if (window.innerWidth < 1050 && SAP.state.ui.sidebarOpen) {
        SAP.state.ui.sidebarOpen = false;
        syncUiState();
      }
    });
  }

  function boot() {
    try {
      bindEvents();
      SAP.planner2d.init();
      if (SAP.scene3d) SAP.scene3d.init();
      refreshAll();
      if (SAP.state.ui.mode === '3d' && SAP.scene3d) {
        SAP.scene3d.activate();
      }
      SAP.app.booted = true;
    } catch (err) {
      var b = document.getElementById('boot-error-banner');
      if (b) {
        b.textContent = '⚠️ Startfehler: ' + (err && err.message ? err.message : String(err));
        b.classList.remove('hidden');
      }
    }
  }

  SAP.app = { refreshAll, toast, openModal, closeModal, syncUiState, booted: false };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
