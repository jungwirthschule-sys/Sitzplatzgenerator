(function () {
  'use strict';

  const SAP = (window.SAP = window.SAP || {});

  let zoom = 1.0;
  let selectedId = null;
  let swapSource = null; // { studentId, fromDeskId, fromSeatIdx }

  const els = {};

  function cacheDom() {
    els.viewport = document.getElementById('stage-viewport');
    els.sizer = document.getElementById('stage-sizer');
    els.roomShell = document.getElementById('room-shell');
    els.roomFloor = document.getElementById('room-floor');
    els.boardLabel = document.getElementById('board-2d-label');
    els.desksLayer = document.getElementById('desks-layer');
    els.teacherLayer = document.getElementById('teacher-desk-layer');
    els.dimWidth = document.getElementById('dim-width');
    els.dimDepth = document.getElementById('dim-depth');
    els.dimArea = document.getElementById('dim-area');
    els.snapX = document.getElementById('snap-guide-x');
    els.snapY = document.getElementById('snap-guide-y');
    els.trashZone = document.getElementById('trash-zone');
    els.swapBanner = document.getElementById('swap-banner');
    els.swapBannerText = document.getElementById('swap-banner-text');
    els.zoomSlider = document.getElementById('zoom-slider');
    els.zoomLabel = document.getElementById('zoom-label');
    els.handleRight = document.getElementById('handle-right');
    els.handleBottom = document.getElementById('handle-bottom');
    els.handleCorner = document.getElementById('handle-corner');
  }

  function formatMeters(val) {
    return val.toFixed(1).replace('.', ',') + ' m';
  }

  function setZoom(newZoom) {
    zoom = SAP.util.clamp(Math.round(newZoom * 100) / 100, 0.4, 1.7);
    if (els.zoomSlider) els.zoomSlider.value = String(Math.round(zoom * 100));
    if (els.zoomLabel) els.zoomLabel.textContent = Math.round(zoom * 100) + '%';
    updateRoomGeometry();
  }

  function fitRoomToViewport() {
    if (!els.viewport) return;
    const cls = SAP.store.getActiveClass();
    const vw = els.viewport.clientWidth;
    const vh = els.viewport.clientHeight;
    if (vw <= 40 || vh <= 40) return;
    const availW = Math.max(240, vw - 116);
    const availH = Math.max(200, vh - 116);
    const rawW = cls.room.widthM * SAP.PX_PER_M;
    const rawH = cls.room.depthM * SAP.PX_PER_M;
    const fit = Math.min(availW / rawW, availH / rawH);
    setZoom(SAP.util.clamp(fit, 0.45, 1.45));
  }

  function updateRoomGeometry() {
    const cls = SAP.store.getActiveClass();
    const rawW = cls.room.widthM * SAP.PX_PER_M;
    const rawH = cls.room.depthM * SAP.PX_PER_M;
    const isFlipped = SAP.state.ui.perspective === 'back';

    els.roomShell.style.width = rawW + 'px';
    els.roomShell.style.height = rawH + 'px';
    els.roomShell.classList.toggle('flipped', isFlipped);
    els.roomShell.style.transform = isFlipped
      ? 'scale(' + zoom + ') rotate(180deg)'
      : 'scale(' + zoom + ')';

    const scaledW = Math.ceil(rawW * zoom) + 130;
    const scaledH = Math.ceil(rawH * zoom) + 130;
    const vw = els.viewport ? els.viewport.clientWidth : 800;
    const vh = els.viewport ? els.viewport.clientHeight : 600;
    els.sizer.style.width = Math.max(vw, scaledW) + 'px';
    els.sizer.style.height = Math.max(vh, scaledH) + 'px';

    els.dimWidth.textContent = formatMeters(cls.room.widthM);
    els.dimDepth.textContent = formatMeters(cls.room.depthM);
    els.dimArea.textContent = (cls.room.widthM * cls.room.depthM).toFixed(1).replace('.', ',') + ' m²';
    els.boardLabel.textContent = 'Tafel · ' + cls.name;
  }

  function cancelSwap() {
    swapSource = null;
    if (els.swapBanner) els.swapBanner.classList.add('hidden');
    document.querySelectorAll('.seat-slot.swap-selected').forEach(el => el.classList.remove('swap-selected'));
  }

  function startSwap(studentId, fromDeskId, fromSeatIdx) {
    const cls = SAP.store.getActiveClass();
    const st = cls.students.find(s => s.id === studentId);
    if (!st) return;
    swapSource = { studentId, fromDeskId: fromDeskId || null, fromSeatIdx: fromSeatIdx != null ? fromSeatIdx : null };
    els.swapBannerText.textContent = '🔄 ' + st.name + ' ausgewählt – klicke auf einen beliebigen Platz zum Umsetzen oder Tauschen.';
    els.swapBanner.classList.remove('hidden');
    render();
  }

  function handleSeatClick(deskId, seatIdx) {
    const cls = SAP.store.getActiveClass();
    const desk = cls.desks.find(d => d.id === deskId);
    if (!desk) return;
    const occupantId = desk.seats[seatIdx];

    if (swapSource) {
      if (swapSource.fromDeskId === deskId && swapSource.fromSeatIdx === seatIdx) {
        cancelSwap();
        return;
      }
      SAP.store.assignStudentToSeat(swapSource.studentId, deskId, seatIdx);
      cancelSwap();
      SAP.app.refreshAll();
      return;
    }

    if (occupantId) {
      startSwap(occupantId, deskId, seatIdx);
    }
  }

  function createAvatarNode(student, className) {
    const wrap = document.createElement('div');
    wrap.className = className;
    wrap.style.background = student.color || '#2563eb';
    const ini = SAP.util.initials(student.name);

    if (student.photo) {
      const img = document.createElement('img');
      img.crossOrigin = 'anonymous';
      img.alt = student.name;
      img.src = student.photo;
      img.onerror = function () {
        wrap.innerHTML = '';
        wrap.textContent = ini;
      };
      wrap.appendChild(img);
    } else {
      wrap.textContent = ini;
    }
    return wrap;
  }

  function renderTeacherDesk(cls) {
    els.teacherLayer.innerHTML = '';
    const td = cls.teacherDesk;
    if (!td || !td.visible) return;

    const spec = SAP.DESK_SPECS.teacher;
    const wPx = spec.widthM * SAP.PX_PER_M;
    const dPx = spec.depthM * SAP.PX_PER_M;
    const isFlipped = SAP.state.ui.perspective === 'back';

    const el = document.createElement('div');
    el.className = 'teacher-desk-2d' + (selectedId === '__teacher__' ? ' selected' : '');
    el.style.width = wPx + 'px';
    el.style.height = dPx + 'px';
    el.style.left = (td.x * SAP.PX_PER_M - wPx / 2) + 'px';
    el.style.top = (td.y * SAP.PX_PER_M - dPx / 2) + 'px';
    el.style.transform = 'rotate(' + (td.rot || 0) + 'deg)';

    const chair = document.createElement('div');
    chair.className = 'teacher-chair-dot';
    el.appendChild(chair);

    const cone = document.createElement('div');
    cone.className = 'teacher-cone';
    el.appendChild(cone);

    const lbl = document.createElement('span');
    lbl.textContent = '🎓 Lehrertisch';
    const counterRot = -(td.rot || 0) - (isFlipped ? 180 : 0);
    lbl.style.transform = 'rotate(' + counterRot + 'deg)';
    lbl.style.display = 'inline-block';
    lbl.style.pointerEvents = 'none';
    el.appendChild(lbl);

    const actions = document.createElement('div');
    actions.className = 'desk-actions';
    actions.style.transform = 'rotate(' + (-(td.rot || 0)) + 'deg)';

    const btnRot = document.createElement('button');
    btnRot.className = 'desk-act-btn';
    btnRot.title = 'Lehrertisch 90° drehen';
    btnRot.textContent = '↻';
    btnRot.addEventListener('pointerdown', e => e.stopPropagation());
    btnRot.addEventListener('click', e => {
      e.stopPropagation();
      SAP.store.pushUndo();
      td.rot = ((td.rot || 0) + 90) % 360;
      SAP.store.save();
      SAP.app.refreshAll();
    });

    const btnHide = document.createElement('button');
    btnHide.className = 'desk-act-btn danger';
    btnHide.title = 'Lehrertisch ausblenden';
    btnHide.textContent = '✕';
    btnHide.addEventListener('pointerdown', e => e.stopPropagation());
    btnHide.addEventListener('click', e => {
      e.stopPropagation();
      SAP.store.pushUndo();
      td.visible = false;
      SAP.store.save();
      SAP.app.refreshAll();
    });

    actions.appendChild(btnRot);
    actions.appendChild(btnHide);
    el.appendChild(actions);

    el.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.stopPropagation();
      selectedId = '__teacher__';
      startTeacherDrag(e, el, td);
    });

    els.teacherLayer.appendChild(el);
  }

  function startTeacherDrag(downEvent, el, td) {
    const cls = SAP.store.getActiveClass();
    const isFlipped = SAP.state.ui.perspective === 'back';
    const sign = isFlipped ? -1 : 1;
    const startClientX = downEvent.clientX;
    const startClientY = downEvent.clientY;
    const origX = td.x;
    const origY = td.y;
    const size = SAP.util.deskSize('teacher', td.rot || 0);
    let moved = false;

    try { el.setPointerCapture(downEvent.pointerId); } catch (_) {}

    function onMove(ev) {
      const dxPx = (ev.clientX - startClientX) * sign;
      const dyPx = (ev.clientY - startClientY) * sign;
      if (!moved && Math.hypot(dxPx, dyPx) < 4) return;
      if (!moved) {
        moved = true;
        SAP.store.pushUndo();
      }
      const nx = origX + (dxPx / zoom) / SAP.PX_PER_M;
      const ny = origY + (dyPx / zoom) / SAP.PX_PER_M;
      td.x = +SAP.util.clamp(nx, size.w / 2 + 0.12, cls.room.widthM - size.w / 2 - 0.12).toFixed(2);
      td.y = +SAP.util.clamp(ny, size.d / 2 + 0.35, cls.room.depthM - size.d / 2 - 0.12).toFixed(2);

      const spec = SAP.DESK_SPECS.teacher;
      el.style.left = (td.x * SAP.PX_PER_M - (spec.widthM * SAP.PX_PER_M) / 2) + 'px';
      el.style.top = (td.y * SAP.PX_PER_M - (spec.depthM * SAP.PX_PER_M) / 2) + 'px';
    }

    function onUp(ev) {
      try { el.releasePointerCapture(ev.pointerId); } catch (_) {}
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) {
        SAP.store.save();
        SAP.app.refreshAll();
      } else {
        render();
      }
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function renderDesks(cls, conflicts) {
    els.desksLayer.innerHTML = '';
    const isFlipped = SAP.state.ui.perspective === 'back';
    const isStudentDrag = SAP.state.ui.dragMode === 'student';
    els.roomFloor.classList.toggle('drag-mode-student', isStudentDrag);

    const studentMap = {};
    cls.students.forEach(s => { studentMap[s.id] = s; });

    cls.desks.forEach(desk => {
      const spec = SAP.DESK_SPECS[desk.type] || SAP.DESK_SPECS.double;
      const wPx = spec.widthM * SAP.PX_PER_M;
      const dPx = spec.depthM * SAP.PX_PER_M;

      const el = document.createElement('div');
      el.className = 'desk-2d' + (selectedId === desk.id ? ' selected' : '');
      el.dataset.deskId = desk.id;
      el.style.width = wPx + 'px';
      el.style.height = dPx + 'px';
      el.style.left = (desk.x * SAP.PX_PER_M - wPx / 2) + 'px';
      el.style.top = (desk.y * SAP.PX_PER_M - dPx / 2) + 'px';
      el.style.transform = 'rotate(' + (desk.rot || 0) + 'deg)';

      // Griffleiste für Modus "Kinder direkt ziehen"
      const handle = document.createElement('div');
      handle.className = 'desk-drag-handle';
      handle.textContent = '⋮⋮';
      handle.title = 'Tisch verschieben';
      handle.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.stopPropagation();
        selectedId = desk.id;
        startDeskDrag(e, el, desk, false);
      });
      el.appendChild(handle);

      // Tisch-Aktionsbuttons
      const actions = document.createElement('div');
      actions.className = 'desk-actions';
      actions.style.transform = 'rotate(' + (-(desk.rot || 0)) + 'deg)';

      const btnRot = document.createElement('button');
      btnRot.className = 'desk-act-btn';
      btnRot.title = '90° drehen';
      btnRot.textContent = '↻';
      btnRot.addEventListener('pointerdown', e => e.stopPropagation());
      btnRot.addEventListener('click', e => {
        e.stopPropagation();
        SAP.store.rotateDesk(desk.id);
        SAP.app.refreshAll();
      });

      const btnDup = document.createElement('button');
      btnDup.className = 'desk-act-btn';
      btnDup.title = 'Tisch duplizieren';
      btnDup.textContent = '⧉';
      btnDup.addEventListener('pointerdown', e => e.stopPropagation());
      btnDup.addEventListener('click', e => {
        e.stopPropagation();
        SAP.store.duplicateDesk(desk.id);
        SAP.app.refreshAll();
      });

      const btnDel = document.createElement('button');
      btnDel.className = 'desk-act-btn danger';
      btnDel.title = 'Tisch löschen';
      btnDel.textContent = '🗑';
      btnDel.addEventListener('pointerdown', e => e.stopPropagation());
      btnDel.addEventListener('click', e => {
        e.stopPropagation();
        SAP.store.deleteDesk(desk.id);
        SAP.app.refreshAll();
      });

      actions.appendChild(btnRot);
      actions.appendChild(btnDup);
      actions.appendChild(btnDel);
      el.appendChild(actions);

      // Sitzplätze
      desk.seats.forEach((studentId, seatIdx) => {
        const st = studentId ? studentMap[studentId] : null;
        const slot = document.createElement('div');
        slot.className = 'seat-slot' + (st ? ' occupied' : '');
        slot.dataset.deskId = desk.id;
        slot.dataset.seatIdx = String(seatIdx);

        if (st && st.pinned) slot.classList.add('is-pinned');
        if (st && conflicts[st.id]) slot.classList.add('has-conflict');
        if (swapSource && swapSource.fromDeskId === desk.id && swapSource.fromSeatIdx === seatIdx) {
          slot.classList.add('swap-selected');
        }

        const chair = document.createElement('div');
        chair.className = 'seat-chair-dot';
        slot.appendChild(chair);

        const inner = document.createElement('div');
        inner.className = 'seat-inner';
        const counterRot = -(desk.rot || 0) - (isFlipped ? 180 : 0);
        inner.style.transform = 'rotate(' + counterRot + 'deg)';

        if (st) {
          inner.appendChild(createAvatarNode(st, 'seat-avatar'));
          const nm = document.createElement('div');
          nm.className = 'seat-name';
          nm.textContent = SAP.util.firstName(st.name);
          nm.title = st.name;
          inner.appendChild(nm);

          if (conflicts[st.id]) {
            const badge = document.createElement('div');
            badge.className = 'seat-conflict-badge';
            badge.textContent = '!';
            badge.title = conflicts[st.id].join(' · ');
            slot.appendChild(badge);
          }

          const miniTools = document.createElement('div');
          miniTools.className = 'seat-mini-tools';
          miniTools.style.transform = 'rotate(' + counterRot + 'deg)';

          const btnPin = document.createElement('button');
          btnPin.className = 'seat-mini-btn';
          btnPin.textContent = '📌';
          btnPin.title = st.pinned ? 'Fixierung aufheben' : 'Platz fixieren';
          btnPin.style.opacity = st.pinned ? '1' : '0.65';
          btnPin.addEventListener('pointerdown', e => e.stopPropagation());
          btnPin.addEventListener('click', e => {
            e.stopPropagation();
            SAP.store.pushUndo();
            st.pinned = !st.pinned;
            SAP.store.save();
            SAP.app.refreshAll();
          });

          const btnUnassign = document.createElement('button');
          btnUnassign.className = 'seat-mini-btn';
          btnUnassign.textContent = '×';
          btnUnassign.title = 'Vom Platz entfernen';
          btnUnassign.addEventListener('pointerdown', e => e.stopPropagation());
          btnUnassign.addEventListener('click', e => {
            e.stopPropagation();
            SAP.store.pushUndo();
            desk.seats[seatIdx] = null;
            SAP.store.save();
            if (swapSource && swapSource.studentId === st.id) cancelSwap();
            SAP.app.refreshAll();
          });

          miniTools.appendChild(btnPin);
          miniTools.appendChild(btnUnassign);
          slot.appendChild(miniTools);

          if (isStudentDrag) {
            slot.draggable = true;
            slot.style.cursor = 'grab';
            slot.addEventListener('dragstart', e => {
              e.stopPropagation();
              e.dataTransfer.setData('text/plain', JSON.stringify({ studentId: st.id }));
              e.dataTransfer.effectAllowed = 'move';
            });
          }
        } else {
          const emptyLbl = document.createElement('div');
          emptyLbl.className = 'seat-empty-label';
          emptyLbl.textContent = 'Frei';
          inner.appendChild(emptyLbl);
        }

        slot.appendChild(inner);

        // Drop-Ziel für Kinder aus Seitenleiste oder Ziehen-Modus
        slot.addEventListener('dragover', e => {
          e.preventDefault();
          slot.classList.add('drop-over');
        });
        slot.addEventListener('dragleave', () => slot.classList.remove('drop-over'));
        slot.addEventListener('drop', e => {
          e.preventDefault();
          slot.classList.remove('drop-over');
          try {
            const payload = JSON.parse(e.dataTransfer.getData('text/plain'));
            if (payload && payload.studentId) {
              SAP.store.assignStudentToSeat(payload.studentId, desk.id, seatIdx);
              cancelSwap();
              SAP.app.refreshAll();
            }
          } catch (_) {}
        });

        if (isStudentDrag) {
          slot.addEventListener('click', e => {
            e.stopPropagation();
            handleSeatClick(desk.id, seatIdx);
          });
        }

        el.appendChild(slot);
      });

      // Im Standard-Modus ("Tische"): Gesamter Tisch jederzeit verschiebbar, kurzer Klick = Tausch
      if (!isStudentDrag) {
        el.addEventListener('pointerdown', e => {
          if (e.button !== 0) return;
          if (e.target.closest('.desk-act-btn') || e.target.closest('.seat-mini-btn')) return;
          e.stopPropagation();
          selectedId = desk.id;
          const seatEl = e.target.closest('.seat-slot');
          startDeskDrag(e, el, desk, true, seatEl ? Number(seatEl.dataset.seatIdx) : null);
        });
      }

      els.desksLayer.appendChild(el);
    });
  }

  function startDeskDrag(downEvent, el, desk, allowSeatClick, clickedSeatIdx) {
    const cls = SAP.store.getActiveClass();
    const isFlipped = SAP.state.ui.perspective === 'back';
    const sign = isFlipped ? -1 : 1;
    const startClientX = downEvent.clientX;
    const startClientY = downEvent.clientY;
    const origX = desk.x;
    const origY = desk.y;
    const spec = SAP.DESK_SPECS[desk.type] || SAP.DESK_SPECS.double;
    const size = SAP.util.deskSize(desk.type, desk.rot || 0);
    let moved = false;

    try { el.setPointerCapture(downEvent.pointerId); } catch (_) {}

    function onMove(ev) {
      const dxPx = (ev.clientX - startClientX) * sign;
      const dyPx = (ev.clientY - startClientY) * sign;
      if (!moved && Math.hypot(dxPx, dyPx) < 5) return;
      if (!moved) {
        moved = true;
        SAP.store.pushUndo();
        el.classList.add('dragging');
        els.trashZone.classList.add('visible');
      }

      let nx = origX + (dxPx / zoom) / SAP.PX_PER_M;
      let ny = origY + (dyPx / zoom) / SAP.PX_PER_M;

      // Magnetisches Einrasten an anderen Tischen & Raum-Mitte
      const SNAP_THRESH = 0.13;
      let snappedX = null;
      let snappedY = null;

      if (Math.abs(nx - cls.room.widthM / 2) < SNAP_THRESH) {
        nx = cls.room.widthM / 2;
        snappedX = nx;
      }
      for (let i = 0; i < cls.desks.length; i++) {
        const other = cls.desks[i];
        if (other.id === desk.id) continue;
        if (snappedX === null && Math.abs(nx - other.x) < SNAP_THRESH) {
          nx = other.x;
          snappedX = nx;
        }
        if (snappedY === null && Math.abs(ny - other.y) < SNAP_THRESH) {
          ny = other.y;
          snappedY = ny;
        }
      }

      desk.x = +SAP.util.clamp(nx, size.w / 2 + 0.08, cls.room.widthM - size.w / 2 - 0.08).toFixed(2);
      desk.y = +SAP.util.clamp(ny, size.d / 2 + 0.34, cls.room.depthM - size.d / 2 - 0.08).toFixed(2);

      el.style.left = (desk.x * SAP.PX_PER_M - (spec.widthM * SAP.PX_PER_M) / 2) + 'px';
      el.style.top = (desk.y * SAP.PX_PER_M - (spec.depthM * SAP.PX_PER_M) / 2) + 'px';

      if (snappedX !== null) {
        els.snapX.style.left = (snappedX * SAP.PX_PER_M) + 'px';
        els.snapX.classList.remove('hidden');
      } else {
        els.snapX.classList.add('hidden');
      }
      if (snappedY !== null) {
        els.snapY.style.top = (snappedY * SAP.PX_PER_M) + 'px';
        els.snapY.classList.remove('hidden');
      } else {
        els.snapY.classList.add('hidden');
      }

      const trashRect = els.trashZone.getBoundingClientRect();
      const overTrash = ev.clientX >= trashRect.left - 12 && ev.clientX <= trashRect.right + 12 &&
                        ev.clientY >= trashRect.top - 12 && ev.clientY <= trashRect.bottom + 12;
      els.trashZone.classList.toggle('active', overTrash);
    }

    function onUp(ev) {
      try { el.releasePointerCapture(ev.pointerId); } catch (_) {}
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      el.classList.remove('dragging');
      els.snapX.classList.add('hidden');
      els.snapY.classList.add('hidden');

      const overTrash = moved && els.trashZone.classList.contains('active');
      els.trashZone.classList.remove('visible', 'active');

      if (overTrash) {
        cls.desks = cls.desks.filter(d => d.id !== desk.id);
        SAP.store.save();
        SAP.app.toast('Tisch entfernt');
        SAP.app.refreshAll();
        return;
      }

      if (moved) {
        SAP.store.save();
        SAP.app.refreshAll();
      } else if (allowSeatClick && clickedSeatIdx !== null) {
        handleSeatClick(desk.id, clickedSeatIdx);
      } else {
        render();
      }
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function setupResizeHandles() {
    function bindHandle(handleEl, mode) {
      handleEl.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.stopPropagation();
        const cls = SAP.store.getActiveClass();
        const isFlipped = SAP.state.ui.perspective === 'back';
        const sign = isFlipped ? -1 : 1;
        const startX = e.clientX;
        const startY = e.clientY;
        const startW = cls.room.widthM;
        const startD = cls.room.depthM;
        let pushed = false;

        handleEl.classList.add('active');
        try { handleEl.setPointerCapture(e.pointerId); } catch (_) {}

        function onMove(ev) {
          if (!pushed) {
            SAP.store.pushUndo();
            pushed = true;
          }
          const dxM = ((ev.clientX - startX) * sign / zoom) / SAP.PX_PER_M;
          const dyM = ((ev.clientY - startY) * sign / zoom) / SAP.PX_PER_M;

          if (mode === 'right' || mode === 'corner') {
            cls.room.widthM = +SAP.util.clamp(Math.round((startW + dxM) * 4) / 4, 5.0, 16.0).toFixed(2);
          }
          if (mode === 'bottom' || mode === 'corner') {
            cls.room.depthM = +SAP.util.clamp(Math.round((startD + dyM) * 4) / 4, 4.5, 14.0).toFixed(2);
          }

          // Möbel sanft innerhalb der neuen Raumgrenzen halten
          cls.desks.forEach(d => {
            const sz = SAP.util.deskSize(d.type, d.rot || 0);
            d.x = +SAP.util.clamp(d.x, sz.w / 2 + 0.08, cls.room.widthM - sz.w / 2 - 0.08).toFixed(2);
            d.y = +SAP.util.clamp(d.y, sz.d / 2 + 0.34, cls.room.depthM - sz.d / 2 - 0.08).toFixed(2);
          });
          if (cls.teacherDesk) {
            const tsz = SAP.util.deskSize('teacher', cls.teacherDesk.rot || 0);
            cls.teacherDesk.x = +SAP.util.clamp(cls.teacherDesk.x, tsz.w / 2 + 0.12, cls.room.widthM - tsz.w / 2 - 0.12).toFixed(2);
            cls.teacherDesk.y = +SAP.util.clamp(cls.teacherDesk.y, tsz.d / 2 + 0.35, cls.room.depthM - tsz.d / 2 - 0.12).toFixed(2);
          }

          // Zoom bleibt absichtlich stabil -> Raum wächst 1:1 unter dem Mauszeiger!
          updateRoomGeometry();
          renderDesks(cls, SAP.store.evaluateConflicts(cls));
          renderTeacherDesk(cls);
        }

        function onUp(ev) {
          handleEl.classList.remove('active');
          try { handleEl.releasePointerCapture(ev.pointerId); } catch (_) {}
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          if (pushed) {
            SAP.store.save();
            SAP.app.refreshAll();
          }
        }

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
    }

    bindHandle(els.handleRight, 'right');
    bindHandle(els.handleBottom, 'bottom');
    bindHandle(els.handleCorner, 'corner');
  }

  function setupViewportPanAndZoom() {
    els.viewport.addEventListener('wheel', e => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.08 : -0.08;
        setZoom(zoom + delta);
      }
    }, { passive: false });

    els.viewport.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      if (e.target.closest('.desk-2d') || e.target.closest('.teacher-desk-2d') || e.target.closest('.resize-handle')) return;
      selectedId = null;
      render();
      const startX = e.clientX;
      const startY = e.clientY;
      const startScrollL = els.viewport.scrollLeft;
      const startScrollT = els.viewport.scrollTop;
      els.viewport.classList.add('is-panning');

      function onMove(ev) {
        els.viewport.scrollLeft = startScrollL - (ev.clientX - startX);
        els.viewport.scrollTop = startScrollT - (ev.clientY - startY);
      }
      function onUp() {
        els.viewport.classList.remove('is-panning');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  function render() {
    const cls = SAP.store.getActiveClass();
    const conflicts = SAP.store.evaluateConflicts(cls);
    updateRoomGeometry();
    renderTeacherDesk(cls);
    renderDesks(cls, conflicts);
  }

  function init() {
    cacheDom();
    setupResizeHandles();
    setupViewportPanAndZoom();
    document.getElementById('btn-cancel-swap').addEventListener('click', cancelSwap);
    render();
    requestAnimationFrame(fitRoomToViewport);
  }

  SAP.planner2d = {
    init,
    render,
    setZoom,
    getZoom: () => zoom,
    fitRoomToViewport,
    cancelSwap,
    startSwap
  };
})();
