(function () {
  'use strict';

  const SAP = (window.SAP = window.SAP || {});
  const STORAGE_KEY = 'sitzplatz_atelier_pro_v2';

  SAP.PX_PER_M = 100;

  SAP.DESK_SPECS = {
    single:  { label: 'Einzeltisch', widthM: 0.86, depthM: 0.64, seats: 1 },
    double:  { label: 'Doppeltisch', widthM: 1.56, depthM: 0.64, seats: 2 },
    row3:    { label: '3er-Bank',    widthM: 2.26, depthM: 0.64, seats: 3 },
    teacher: { label: 'Lehrertisch', widthM: 1.56, depthM: 0.78, seats: 0 }
  };

  const AVATAR_COLORS = [
    '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#059669',
    '#0284c7', '#4f46e5', '#d97706', '#0d9488', '#e11d48'
  ];

  // CORS-fähige Demo-Porträts (randomuser.me sendet Access-Control-Allow-Origin: *)
  const DEMO_STUDENTS = [
    { name: 'Lukas Bauer',    photo: 'https://randomuser.me/api/portraits/med/men/32.jpg' },
    { name: 'Mia Gruber',     photo: 'https://randomuser.me/api/portraits/med/women/44.jpg' },
    { name: 'Hannah Huber',   photo: 'https://randomuser.me/api/portraits/med/women/65.jpg' },
    { name: 'Leon Wagner',    photo: 'https://randomuser.me/api/portraits/med/men/22.jpg' },
    { name: 'Emma Pichler',   photo: 'https://randomuser.me/api/portraits/med/women/17.jpg' },
    { name: 'Jonas Moser',    photo: 'https://randomuser.me/api/portraits/med/men/46.jpg' },
    { name: 'Noah Steiner',   photo: 'https://randomuser.me/api/portraits/med/men/54.jpg' },
    { name: 'Sophia Mayer',   photo: 'https://randomuser.me/api/portraits/med/women/31.jpg' },
    { name: 'Elias Berger',   photo: 'https://randomuser.me/api/portraits/med/men/11.jpg' },
    { name: 'Anna Hofer',     photo: 'https://randomuser.me/api/portraits/med/women/26.jpg' },
    { name: 'Felix Leitner',  photo: 'https://randomuser.me/api/portraits/med/men/61.jpg' },
    { name: 'Marie Fuchs',    photo: 'https://randomuser.me/api/portraits/med/women/52.jpg' },
    { name: 'Paul Fischer',   photo: 'https://randomuser.me/api/portraits/med/men/75.jpg' },
    { name: 'Laura Schmid',   photo: 'https://randomuser.me/api/portraits/med/women/68.jpg' },
    { name: 'David Weber',    photo: 'https://randomuser.me/api/portraits/med/men/36.jpg' },
    { name: 'Clara Eder',     photo: 'https://randomuser.me/api/portraits/med/women/12.jpg' },
    { name: 'Tobias Auer',    photo: 'https://randomuser.me/api/portraits/med/men/18.jpg' },
    { name: 'Lena Schwarz',   photo: 'https://randomuser.me/api/portraits/med/women/81.jpg' }
  ];

  const DEMO_POOL = DEMO_STUDENTS.map(s => s.photo);

  let memoryFallback = null;
  const undoStack = [];
  const redoStack = [];
  const MAX_HISTORY = 45;

  function uid(prefix) {
    return prefix + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function initials(name) {
    const parts = (name || '?').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function firstName(name) {
    return (name || '').trim().split(/\s+/)[0] || '';
  }

  function pickColor(idx) {
    return AVATAR_COLORS[Math.abs(idx) % AVATAR_COLORS.length];
  }

  function buildTemplateDesks(template, widthM, depthM) {
    const desks = [];
    if (template === 'empty') return desks;

    if (template === 'islands') {
      const cols = widthM >= 9.5 ? 3 : 2;
      const rows = depthM >= 7.5 ? 3 : 2;
      const startX = widthM / (cols + 1);
      const startY = 2.4;
      const stepY = Math.min(2.15, (depthM - 3.1) / Math.max(1, rows - 1));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = startX * (c + 1);
          const cy = startY + r * stepY;
          desks.push({ id: uid('d'), type: 'double', x: +cx.toFixed(2), y: +(cy - 0.34).toFixed(2), rot: 0, seats: [null, null] });
          desks.push({ id: uid('d'), type: 'double', x: +cx.toFixed(2), y: +(cy + 0.34).toFixed(2), rot: 180, seats: [null, null] });
        }
      }
      return desks;
    }

    if (template === 'ushape') {
      const leftX = 1.45;
      const rightX = +(widthM - 1.45).toFixed(2);
      const backY = +(depthM - 1.2).toFixed(2);
      [2.4, 4.1].forEach(y => {
        if (y < backY - 0.9) {
          desks.push({ id: uid('d'), type: 'double', x: leftX, y, rot: 90, seats: [null, null] });
          desks.push({ id: uid('d'), type: 'double', x: rightX, y, rot: 270, seats: [null, null] });
        }
      });
      const backCols = widthM >= 9 ? 3 : 2;
      for (let i = 0; i < backCols; i++) {
        const bx = (widthM / (backCols + 1)) * (i + 1);
        desks.push({ id: uid('d'), type: 'double', x: +bx.toFixed(2), y: backY, rot: 0, seats: [null, null] });
      }
      return desks;
    }

    const cols = 3;
    const rows = 3;
    const marginX = Math.max(1.35, widthM * 0.17);
    const usableW = Math.max(3.5, widthM - marginX * 2);
    const startY = 2.45;
    const usableD = Math.max(2.6, depthM - 3.35);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = marginX + (usableW / (cols - 1)) * c;
        const y = startY + (usableD / (rows - 1)) * r;
        desks.push({ id: uid('d'), type: 'double', x: +x.toFixed(2), y: +y.toFixed(2), rot: 0, seats: [null, null] });
      }
    }
    return desks;
  }

  function createDefaultClass(name, withDemoData) {
    const room = { widthM: 9.0, depthM: 7.0 };
    const desks = buildTemplateDesks('rows', room.widthM, room.depthM);
    const students = [];

    if (withDemoData) {
      DEMO_STUDENTS.forEach((item, idx) => {
        students.push({
          id: uid('s'),
          name: item.name,
          color: pickColor(idx),
          photo: item.photo,
          pinned: false,
          posRule: idx === 0 ? 'front' : (idx === 16 ? 'back' : 'any'),
          partnerId: '',
          avoidId: ''
        });
      });
      if (students.length >= 4) {
        students[0].partnerId = students[1].id;
        students[2].avoidId = students[3].id;
      }
      let sIdx = 0;
      desks.forEach(d => {
        for (let i = 0; i < d.seats.length; i++) {
          if (sIdx < students.length) d.seats[i] = students[sIdx++].id;
        }
      });
    }

    return {
      id: uid('cls'),
      name: name || 'Klasse 4a',
      room,
      teacherDesk: { visible: true, x: 7.55, y: 1.05, rot: 0 },
      desks,
      students
    };
  }

  function createInitialState() {
    const cls = createDefaultClass('Klasse 4a', true);
    return {
      activeClassId: cls.id,
      ui: {
        mode: '2d',
        dragMode: 'desk',
        perspective: 'front',
        theme3d: 'warm',
        gazeTarget: 'teacher',
        sidebarOpen: window.innerWidth >= 1050
      },
      classes: [cls]
    };
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.classes)) {
      return createInitialState();
    }
    const validClasses = raw.classes.filter(c => c && typeof c === 'object');
    if (validClasses.length === 0) {
      return createInitialState();
    }
    const clean = {
      activeClassId: raw.activeClassId || validClasses[0].id,
      ui: Object.assign({
        mode: '2d',
        dragMode: 'desk',
        perspective: 'front',
        theme3d: 'warm',
        gazeTarget: 'teacher',
        sidebarOpen: window.innerWidth >= 1050
      }, (raw.ui && typeof raw.ui === 'object') ? raw.ui : {}),
      classes: validClasses.map((c, idx) => {
        // Alte Pixel-Schemata (z.B. width: 900) automatisch in Meter umrechnen
        let rawW = Number(c.room && (c.room.widthM || c.room.width || c.room.w)) || 9.0;
        let rawD = Number(c.room && (c.room.depthM || c.room.depth || c.room.height || c.room.h)) || 7.0;
        if (rawW > 30) rawW = rawW / 100;
        if (rawD > 30) rawD = rawD / 100;
        const w = +Math.min(16, Math.max(5, rawW)).toFixed(2);
        const d = +Math.min(14, Math.max(4.5, rawD)).toFixed(2);

        const td = (c.teacherDesk && typeof c.teacherDesk === 'object') ? c.teacherDesk : {};
        let tdX = typeof td.x === 'number' ? td.x : (w - 1.45);
        let tdY = typeof td.y === 'number' ? td.y : 1.05;
        if (tdX > 25) tdX = tdX / 100;
        if (tdY > 25) tdY = tdY / 100;
        tdX = +Math.min(w - 0.5, Math.max(0.5, tdX)).toFixed(2);
        tdY = +Math.min(d - 0.5, Math.max(0.5, tdY)).toFixed(2);

        const students = Array.isArray(c.students)
          ? c.students.filter(st => st && typeof st === 'object').map((st, sIdx) => ({
              id: st.id || uid('s'),
              name: String(st.name || 'Kind ' + (sIdx + 1)),
              color: st.color || pickColor(sIdx),
              photo: typeof st.photo === 'string' ? st.photo : '',
              pinned: !!st.pinned,
              posRule: ['any', 'front', 'back'].includes(st.posRule) ? st.posRule : 'any',
              partnerId: typeof st.partnerId === 'string' ? st.partnerId : '',
              avoidId: typeof st.avoidId === 'string' ? st.avoidId : ''
            }))
          : [];
        const validStudentIds = new Set(students.map(s => s.id));

        const desks = Array.isArray(c.desks)
          ? c.desks.filter(dk => dk && typeof dk === 'object').map(dk => {
              const type = SAP.DESK_SPECS[dk.type] ? dk.type : 'double';
              const seatCount = SAP.DESK_SPECS[type].seats;
              const rawSeats = Array.isArray(dk.seats) ? dk.seats.slice(0, seatCount) : [];
              const seats = rawSeats.map(item => {
                let sid = null;
                if (typeof item === 'string') sid = item;
                else if (item && typeof item === 'object') sid = item.studentId || item.id || null;
                return sid && validStudentIds.has(sid) ? sid : null;
              });
              while (seats.length < seatCount) seats.push(null);

              let dx = typeof dk.x === 'number' ? dk.x : w / 2;
              let dy = typeof dk.y === 'number' ? dk.y : d / 2;
              if (dx > 25) dx = dx / 100;
              if (dy > 25) dy = dy / 100;
              dx = +Math.min(w - 0.45, Math.max(0.45, dx)).toFixed(2);
              dy = +Math.min(d - 0.45, Math.max(0.55, dy)).toFixed(2);

              return {
                id: dk.id || uid('d'),
                type,
                x: dx,
                y: dy,
                rot: ((Number(dk.rot) || 0) % 360 + 360) % 360,
                seats
              };
            })
          : [];

        return {
          id: c.id || uid('cls'),
          name: String(c.name || ('Klasse ' + (idx + 1))),
          room: { widthM: w, depthM: d },
          teacherDesk: {
            visible: td.visible !== false,
            x: tdX,
            y: tdY,
            rot: ((Number(td.rot) || 0) % 360 + 360) % 360
          },
          desks,
          students
        };
      })
    };
    if (!clean.classes.some(c => c.id === clean.activeClassId)) {
      clean.activeClassId = clean.classes[0].id;
    }
    return clean;
  }

  function loadFromStorage() {
    try {
      const str = window.localStorage.getItem(STORAGE_KEY);
      if (str) return normalizeState(JSON.parse(str));
    } catch (_) {
      if (memoryFallback) return normalizeState(memoryFallback);
    }
    return createInitialState();
  }

  function saveToStorage(state) {
    memoryFallback = deepClone(state);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  SAP.state = loadFromStorage();

  SAP.util = {
    uid,
    deepClone,
    initials,
    firstName,
    pickColor,
    clamp: (v, min, max) => Math.min(max, Math.max(min, v)),
    deskSize(type, rot) {
      const spec = SAP.DESK_SPECS[type] || SAP.DESK_SPECS.double;
      const r = ((rot % 360) + 360) % 360;
      const swapped = r === 90 || r === 270;
      return {
        w: swapped ? spec.depthM : spec.widthM,
        d: swapped ? spec.widthM : spec.depthM
      };
    }
  };

  SAP.store = {
    save() { saveToStorage(SAP.state); },
    getActiveClass() {
      return SAP.state.classes.find(c => c.id === SAP.state.activeClassId) || SAP.state.classes[0];
    },
    pushUndo() {
      undoStack.push(deepClone({ activeClassId: SAP.state.activeClassId, classes: SAP.state.classes }));
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
      redoStack.length = 0;
    },
    canUndo() { return undoStack.length > 0; },
    canRedo() { return redoStack.length > 0; },
    undo() {
      if (!undoStack.length) return false;
      redoStack.push(deepClone({ activeClassId: SAP.state.activeClassId, classes: SAP.state.classes }));
      const snap = undoStack.pop();
      SAP.state.activeClassId = snap.activeClassId;
      SAP.state.classes = snap.classes;
      this.save();
      return true;
    },
    redo() {
      if (!redoStack.length) return false;
      undoStack.push(deepClone({ activeClassId: SAP.state.activeClassId, classes: SAP.state.classes }));
      const snap = redoStack.pop();
      SAP.state.activeClassId = snap.activeClassId;
      SAP.state.classes = snap.classes;
      this.save();
      return true;
    },
    findStudentSeat(cls, studentId) {
      for (let i = 0; i < cls.desks.length; i++) {
        const idx = cls.desks[i].seats.indexOf(studentId);
        if (idx !== -1) return { desk: cls.desks[i], seatIdx: idx };
      }
      return null;
    },
    unassignStudent(cls, studentId) {
      cls.desks.forEach(d => {
        for (let i = 0; i < d.seats.length; i++) {
          if (d.seats[i] === studentId) d.seats[i] = null;
        }
      });
    },
    assignStudentToSeat(studentId, deskId, seatIdx) {
      const cls = this.getActiveClass();
      const targetDesk = cls.desks.find(d => d.id === deskId);
      if (!targetDesk || seatIdx < 0 || seatIdx >= targetDesk.seats.length) return;
      const prevLoc = this.findStudentSeat(cls, studentId);
      const occupant = targetDesk.seats[seatIdx];
      if (occupant === studentId) return;
      this.pushUndo();
      this.unassignStudent(cls, studentId);
      targetDesk.seats[seatIdx] = studentId;
      if (occupant && prevLoc) {
        prevLoc.desk.seats[prevLoc.seatIdx] = occupant;
      }
      this.save();
    },
    addDesk(type) {
      const cls = this.getActiveClass();
      const spec = SAP.DESK_SPECS[type];
      if (!spec) return null;
      this.pushUndo();
      const jitter = (cls.desks.length % 5) * 0.22;
      const desk = {
        id: uid('d'),
        type,
        x: +SAP.util.clamp(cls.room.widthM / 2 + jitter - 0.4, 0.8, cls.room.widthM - 0.8).toFixed(2),
        y: +SAP.util.clamp(cls.room.depthM / 2 + jitter - 0.4, 1.0, cls.room.depthM - 0.8).toFixed(2),
        rot: 0,
        seats: new Array(spec.seats).fill(null)
      };
      cls.desks.push(desk);
      this.save();
      return desk;
    },
    duplicateDesk(deskId) {
      const cls = this.getActiveClass();
      const orig = cls.desks.find(d => d.id === deskId);
      if (!orig) return;
      this.pushUndo();
      const copy = {
        id: uid('d'),
        type: orig.type,
        x: +SAP.util.clamp(orig.x + 0.45, 0.7, cls.room.widthM - 0.7).toFixed(2),
        y: +SAP.util.clamp(orig.y + 0.45, 0.9, cls.room.depthM - 0.7).toFixed(2),
        rot: orig.rot,
        seats: new Array(orig.seats.length).fill(null)
      };
      cls.desks.push(copy);
      this.save();
    },
    rotateDesk(deskId) {
      const cls = this.getActiveClass();
      const d = cls.desks.find(item => item.id === deskId);
      if (!d) return;
      this.pushUndo();
      d.rot = (d.rot + 90) % 360;
      this.save();
    },
    deleteDesk(deskId) {
      const cls = this.getActiveClass();
      this.pushUndo();
      cls.desks = cls.desks.filter(d => d.id !== deskId);
      this.save();
    },
    applyTemplate(template) {
      const cls = this.getActiveClass();
      this.pushUndo();
      const seatedIds = [];
      cls.desks.forEach(d => d.seats.forEach(id => { if (id) seatedIds.push(id); }));
      cls.desks = buildTemplateDesks(template, cls.room.widthM, cls.room.depthM);
      if (template !== 'empty') {
        let idx = 0;
        cls.desks.forEach(d => {
          for (let i = 0; i < d.seats.length; i++) {
            if (idx < seatedIds.length) d.seats[i] = seatedIds[idx++];
          }
        });
      }
      this.save();
    },
    addStudent(name) {
      const cleanName = (name || '').trim();
      if (!cleanName) return null;
      const cls = this.getActiveClass();
      this.pushUndo();
      const st = {
        id: uid('s'),
        name: cleanName,
        color: pickColor(cls.students.length),
        photo: '',
        pinned: false,
        posRule: 'any',
        partnerId: '',
        avoidId: ''
      };
      cls.students.push(st);
      this.save();
      return st;
    },
    deleteStudent(studentId) {
      const cls = this.getActiveClass();
      this.pushUndo();
      this.unassignStudent(cls, studentId);
      cls.students = cls.students.filter(s => s.id !== studentId);
      cls.students.forEach(s => {
        if (s.partnerId === studentId) s.partnerId = '';
        if (s.avoidId === studentId) s.avoidId = '';
      });
      this.save();
    },
    clearAllSeats() {
      const cls = this.getActiveClass();
      this.pushUndo();
      cls.desks.forEach(d => {
        for (let i = 0; i < d.seats.length; i++) {
          const sid = d.seats[i];
          const st = cls.students.find(s => s.id === sid);
          if (!st || !st.pinned) d.seats[i] = null;
        }
      });
      this.save();
    },
    applyDemoPortraits() {
      const cls = this.getActiveClass();
      this.pushUndo();
      cls.students.forEach((st, idx) => {
        st.photo = DEMO_POOL[idx % DEMO_POOL.length];
      });
      this.save();
    },
    clearAllPhotos() {
      const cls = this.getActiveClass();
      this.pushUndo();
      cls.students.forEach(st => { st.photo = ''; });
      this.save();
    },
    evaluateConflicts(cls) {
      const conflicts = {};
      const addConflict = (sid, msg) => {
        if (!conflicts[sid]) conflicts[sid] = [];
        conflicts[sid].push(msg);
      };
      const locMap = {};
      const yValues = [];
      cls.desks.forEach(d => {
        yValues.push(d.y);
        d.seats.forEach((sid, idx) => {
          if (sid) locMap[sid] = { desk: d, seatIdx: idx };
        });
      });
      const minY = yValues.length ? Math.min(...yValues) : 2;
      const maxY = yValues.length ? Math.max(...yValues) : 6;
      const spanY = Math.max(0.5, maxY - minY);

      cls.students.forEach(st => {
        const loc = locMap[st.id];
        if (!loc) return;
        const normY = (loc.desk.y - minY) / spanY;
        if (st.posRule === 'front' && normY > 0.38) addConflict(st.id, 'Regel „⭐ Vorne“ nicht erfüllt');
        if (st.posRule === 'back' && normY < 0.62) addConflict(st.id, 'Regel „🔽 Ganz hinten“ nicht erfüllt');
        if (st.partnerId && locMap[st.partnerId]) {
          const pLoc = locMap[st.partnerId];
          const sameDesk = pLoc.desk.id === loc.desk.id && Math.abs(pLoc.seatIdx - loc.seatIdx) === 1;
          const dist = Math.hypot(pLoc.desk.x - loc.desk.x, pLoc.desk.y - loc.desk.y);
          if (!sameDesk && dist > 1.75) {
            const partner = cls.students.find(x => x.id === st.partnerId);
            addConflict(st.id, 'Partnerwunsch 💚 (' + (partner ? firstName(partner.name) : '?') + ') zu weit weg');
          }
        }
        if (st.avoidId && locMap[st.avoidId]) {
          const aLoc = locMap[st.avoidId];
          const sameDesk = aLoc.desk.id === loc.desk.id;
          const dist = Math.hypot(aLoc.desk.x - loc.desk.x, aLoc.desk.y - loc.desk.y);
          if (sameDesk || dist < 1.9) {
            const other = cls.students.find(x => x.id === st.avoidId);
            addConflict(st.id, 'Trennen-Regel 🚫 (' + (other ? firstName(other.name) : '?') + ') verletzt');
          }
        }
      });
      return conflicts;
    },
    smartDistribute() {
      const cls = this.getActiveClass();
      const slots = [];
      cls.desks.forEach((d, dIdx) => {
        d.seats.forEach((sid, sIdx) => {
          slots.push({ dIdx, deskId: d.id, sIdx, x: d.x, y: d.y, current: sid });
        });
      });
      if (!slots.length || !cls.students.length) return 0;

      this.pushUndo();
      const studentMap = {};
      cls.students.forEach(s => { studentMap[s.id] = s; });

      const pinnedSlots = new Set();
      const pinnedStudents = new Set();
      slots.forEach((sl, idx) => {
        if (sl.current && studentMap[sl.current] && studentMap[sl.current].pinned) {
          pinnedSlots.add(idx);
          pinnedStudents.add(sl.current);
        }
      });

      const freeSlotIndices = slots.map((_, i) => i).filter(i => !pinnedSlots.has(i));
      const freeStudents = cls.students.filter(s => !pinnedStudents.has(s.id)).map(s => s.id);
      const ys = slots.map(s => s.y);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const spanY = Math.max(0.5, maxY - minY);

      function scoreAssignment(assign) {
        const posOf = {};
        for (let i = 0; i < assign.length; i++) {
          if (assign[i]) posOf[assign[i]] = slots[i];
        }
        let penalty = 0;
        for (let i = 0; i < cls.students.length; i++) {
          const st = cls.students[i];
          const sl = posOf[st.id];
          if (!sl) { penalty += 25; continue; }
          const normY = (sl.y - minY) / spanY;
          if (st.posRule === 'front') penalty += normY * 65;
          if (st.posRule === 'back') penalty += (1 - normY) * 65;
          if (st.partnerId && posOf[st.partnerId]) {
            const p = posOf[st.partnerId];
            const sameDeskAdj = p.deskId === sl.deskId && Math.abs(p.sIdx - sl.sIdx) === 1;
            if (!sameDeskAdj) {
              penalty += 30 + Math.hypot(p.x - sl.x, p.y - sl.y) * 16;
            }
          }
          if (st.avoidId && posOf[st.avoidId]) {
            const a = posOf[st.avoidId];
            if (a.deskId === sl.deskId) penalty += 140;
            else {
              const dist = Math.hypot(a.x - sl.x, a.y - sl.y);
              if (dist < 2.1) penalty += (2.1 - dist) * 55;
            }
          }
        }
        return penalty;
      }

      let bestAssign = null;
      let bestScore = Infinity;
      for (let r = 0; r < 110; r++) {
        const assign = slots.map((sl, idx) => (pinnedSlots.has(idx) ? sl.current : null));
        const shuffled = freeStudents.slice();
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        for (let i = 0; i < freeSlotIndices.length; i++) {
          assign[freeSlotIndices[i]] = shuffled[i] || null;
        }
        let currentScore = scoreAssignment(assign);
        for (let pass = 0; pass < 3; pass++) {
          let improved = false;
          for (let a = 0; a < freeSlotIndices.length; a++) {
            for (let b = a + 1; b < freeSlotIndices.length; b++) {
              const ia = freeSlotIndices[a];
              const ib = freeSlotIndices[b];
              if (assign[ia] === assign[ib]) continue;
              [assign[ia], assign[ib]] = [assign[ib], assign[ia]];
              const sc = scoreAssignment(assign);
              if (sc < currentScore - 0.01) {
                currentScore = sc;
                improved = true;
              } else {
                [assign[ia], assign[ib]] = [assign[ib], assign[ia]];
              }
            }
          }
          if (!improved) break;
        }
        if (currentScore < bestScore) {
          bestScore = currentScore;
          bestAssign = assign.slice();
          if (bestScore === 0) break;
        }
      }

      if (bestAssign) {
        slots.forEach((sl, idx) => { cls.desks[sl.dIdx].seats[sl.sIdx] = bestAssign[idx] || null; });
      }
      this.save();
      return Object.keys(this.evaluateConflicts(cls)).length;
    },
    importCSV(text) {
      const lines = String(text || '')
        .split(/\r?\n/)
        .map(l => l.split(/[;,\t]/)[0].replace(/^["']|["']$/g, '').trim())
        .filter(l => l && !/^name$/i.test(l));
      if (!lines.length) return 0;
      const cls = this.getActiveClass();
      this.pushUndo();
      let added = 0;
      lines.forEach(name => {
        if (!cls.students.some(s => s.name.toLowerCase() === name.toLowerCase())) {
          cls.students.push({
            id: uid('s'), name, color: pickColor(cls.students.length),
            photo: '', pinned: false, posRule: 'any', partnerId: '', avoidId: ''
          });
          added++;
        }
      });
      this.save();
      return added;
    },
    exportJSON() { return JSON.stringify(SAP.state, null, 2); },
    importJSON(text) {
      const parsed = JSON.parse(text);
      this.pushUndo();
      SAP.state = normalizeState(parsed);
      this.save();
    },
    compressImageFile(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden'));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error('Ungültiges Bildformat'));
          img.onload = () => {
            const size = 160;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            const minSide = Math.min(img.width, img.height);
            const sx = (img.width - minSide) / 2;
            const sy = (img.height - minSide) / 2;
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
            resolve(canvas.toDataURL('image/jpeg', 0.82));
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    },
    resetToDemo() {
      this.pushUndo();
      SAP.state = createInitialState();
      this.save();
    },
    createDefaultClass
  };
})();
